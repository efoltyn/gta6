/* ============================================================
   core/fxwarm.js — SHADER PROGRAMS: link them early, never wait for one.

   three r187 builds a material's GLSL program the first time something asks
   for it (renderer.compile, or the first draw) and the driver links it on its
   own threads (KHR_parallel_shader_compile). Nothing waits UNTIL the first
   draw that uses it asks for its uniforms: that question blocks until the
   link is done, and the frame with it. Measured in the phone profile on an
   M1 (an iPhone's driver is slower): 0.3 to 0.8 s on the frame a tank, a
   blast, a collapse or a car first shows; in a 15.9 s CPU profile,
   getProgramParameter 625 ms and getUniforms 646 ms inside render.

   Everything about WHEN a program is built lives here. Four jobs, one walker
   (queue) and one ledger (the list of every program and who asked for it):

   1. BUILD-TIME QUEUE (CBZ.shaderQueue, CBZ.shaderQueueWorld). The city
      calls these after every landmass builder, after the batch pass, when a
      stream job settles and when a rig is spawned: the programs link on the
      GPU while the main thread keeps building.

   2. PLAY-START PREWARM. On the first playing frames every material in the
      ACTIVE world, the effect pools parked hidden in the scene included, is
      queued (six a frame on a phone). BEHIND THE LOADING CARD (CBZ.cardUp,
      core/loop.js and systems/state.js) it goes as fast as the driver takes
      them, and the card waits until it holds nothing of them any more
      (CBZ.programsReady): six a frame meant that whatever stood in the first
      twenty frames was drawn before it was asked for, and on a phone, where a
      program takes a third of a second, left out of the picture until it came:
      a face without a head (owner, 2026-12-22).

   3. THE DECLARED WARM SETS (CBZ.warmSets, flag CBZ.CONFIG.SHADER_WARM).
      Jobs 1 and 2 only see what is IN THE SCENE. What an effect builds on
      its first use (debris, glass teeth, the glare sprite, a tank, a
      bomber) was linked on the frame it first drew. A module that builds
      something late DECLARES it:

        (CBZ.warmSets || (CBZ.warmSets = [])).push({
          id: "debris",                 // unique; one owner per effect
          order: 20,                    // lower is sooner (default 50)
          make: function () { return [object3d, ...]; },   // what it will draw
          ready: function () { return true; },             // optional: not yet
          live: function () { return n; },                 // optional: make again when this changes
          upload: true });              // also send its buffers and textures (default true)

      make() returns the real pool objects (then their buffers are uploaded
      ahead too) or stand-ins that carry the real materials on geometry with
      the same attributes (a program is keyed by material, object kind and
      which attributes the geometry has, never by the object itself). Once
      the world's own programs are queued and the player is standing in the
      first second of play, the pump works through the sets in the
      background: a bounded number of programs a frame, a bounded number in
      flight on the driver, each one asked for its uniforms only after the
      driver reports it linked (so the first real draw finds everything
      there), then the set's buffers and textures in slices (CBZ.uploadSteps).
      Nothing is ever waited for; nothing runs before the first frame.

   4. NEVER WAIT FOR A LINK (flag CBZ.CONFIG.SHADER_DEFER). Whatever job 3
      does not know about still must not freeze the game: with
      renderer.cbzDeferUnlinked (a patch in tools/three/build.mjs) an object
      drawn to the screen whose program is still linking is left out of that
      pass and drawn the first frame the driver is done. A streamed block or
      an undeclared effect appears a few frames late; no frame stalls. The
      first playing frames, CBZ.renderFrame (a photograph) and every render
      target still wait, so a picture or a bake is always complete.

   CBZ.shaderWarmAudit() is the ratchet: programs at boot, programs warmed,
   and every program first built by a DRAW during play (a miss), with its
   material type and name, the frame, and an object that uses it. The goal
   is an empty miss list after the bombing, tank and plane scenarios.

   WHAT GETS WALKED. Not `renderer.compile(scene, camera)`:
     • it walks the whole scene, so a CITY start would compile the hidden
       prison's and island's programs too and put them AHEAD of the city's
       in the GPU's line;
     • it keys nothing, so every call re-derives a program key for all
       ~160k meshes.
   The walker skips the roots of worlds the current mode is not showing,
   visits each (material, object kind, geometry layout) once per material
   version, and hands compile() a stand-in scene that carries the real fog,
   environment and lights but "contains" only the new representatives.

   ANTIFRAGILE, KEPT. `renderer.compile` looks every material up in a
   WeakMap; a mesh whose `.material` is a raw colour integer throws and used
   to abort the walk for everything after it. The walker never hands such a
   mesh to three; it counts it and says so once.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const LAZY = !!THREE.CBZ_LAZY_PROGRAMS;

  // ---- the clock every job here reads ------------------------------------
  // frameNo: loop frames since load. playFrames: playing frames begun in
  // this stretch of play (1 while the first one is being drawn). asking: the
  // walker is inside its compile call (a program built now is not a draw's).
  let frameNo = 0, playFrames = 0, asking = 0;
  CBZ.onAlways(1.19, function () {
    frameNo++;
    const g = CBZ.game;
    if (g && g.state === "playing") playFrames++; else playFrames = 0;
  });

  let warmed = "";                 // mode we last compiled for ("" = never)
  let warmMobileKey = "", warmMobileFrames = 0;
  CBZ.onAlways(1.2, function () {
    const g = CBZ.game;
    if (!g || g.state !== "playing") return;
    const key = g.mode || "?";
    if (key === warmed && !CBZ.cardUp) return;
    /* A PAGE THAT IS NOT DRAWING HAS NOTHING TO PRE-COMPILE (?cfg_RENDER_FRAMES=0,
       tools only): every program would be dead work, minutes of it on a
       software rasterizer. */
    if (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false) { warmed = key; return; }
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera;
    if (!r || typeof r.compile !== "function" || !sc || !cam) { warmed = key; return; }
    if (CBZ.cardUp) { cardPrewarm(sc); return; }
    // Even compileAsync walks the full city and submits every hidden variant
    // synchronously. Use the bounded queue on desktop solo as well, so the
    // first live frame doesn't pay for everything left behind the card.
    if (CBZ.isMobileDevice || (key === "city" && !intoRoom())) {
      if (warmMobileKey !== key) { warmMobileKey = key; warmMobileFrames = 0; }
      // (never a line the next thing one meets has to stand behind: four with the
      // driver, and the cars' sets before what is hidden)
      // (the whole world is walked for it: one picture in three)
      if (OPEN.length >= 4 || carsFirst() || frameNo % 3) return;
      const rep = queue(sc, { depth: true, limit: Math.min(6, 4 - OPEN.length) });
      lastReport = rep;
      if (!rep || (!rep.objects && !rep.depth) || ++warmMobileFrames > 60) {
        warmed = key; warmMobileFrames = 0;
      }
      return;
    }
    warmed = key;                  // one attempt per mode entry, success or not
    lastReport = queue(sc, { depth: true, async: typeof r.compileAsync === "function" });
  });

  /* BEHIND THE CARD, IN THIS ORDER: what is in view (the draws themselves ask for it),
     then whatever else is shown anywhere in the active world, for the first look
     round; what is hidden (effect pools, the originals behind merged walls) only when
     the driver has nothing else to do. Never more than CARD_FLIGHT programs with it at
     once: a storm of them is what a phone tab does not survive. The town is still
     filling up meanwhile, so the scene is walked again: every frame while there is
     something to ask for, every tenth once there was not. */
  const CARD_FLIGHT = 24;
  let cardClean = false, cardAll = false, cardWalk = 0, nextDepth = 0;
  function cardPrewarm(sc) {
    const room = CARD_FLIGHT - OPEN.length;
    if (room > 0 && (!cardClean || frameNo >= cardWalk)) {
      const rep = queue(sc, { limit: room, shown: true });
      lastReport = rep;
      cardClean = !!rep && !rep.objects;
      if (!cardClean) cardAll = false;
      cardWalk = frameNo + 10;
    }
    if (cardClean && !OPEN.length) cardAll = true;
    if (cardAll && OPEN.length < 6) {
      // While the world is paused frameNo cannot advance. A modulo check
      // there either floods the driver or never submits a single shadow.
      if (CBZ.cardStill) {
        if (CBZ.isMobileDevice || intoRoom() || performance.now() < nextDepth) return;
        nextDepth = performance.now() + 150;
      } else if (frameNo % 3) return;
      lastReport = queue(sc, { depth: true, limit: 6 - OPEN.length });
    }
  }
  /* WHAT THE DRIVER STILL HOLDS: every program is put on this list as it is built (THE
     LEDGER) and leaves it when the driver says it is linked. The question never
     waits, but it is a round trip, so only so many of the oldest are asked a frame.
     Behind the card a linked one is asked for its uniforms at once: its first draw
     has that behind it. */
  const OPEN = [];
  /* LINKED IS NOT FREE TO ASK. The first question for a program's uniforms goes through the same door as the
     compiling: with others still in the driver's hand it waited for them, though its own program was done: the
     speedway's far form and three roads met in one picture, 183 ms of 270 (looks/r161, city, 22.0 s). So in play a
     picture never asks it. Whoever is new is left out (or drawn as he was, tools/three/build.mjs) until it has been
     asked here: one a frame, when the driver has no other in hand, or after two thirds of a second. */
  const WAIT = 40;
  if (CBZ.renderer && CBZ.renderer.isWebGLRenderer) CBZ.renderer.cbzFreshMay = function (p) { return !!CBZ.cardUp || p.cbzLinked === true || !KHR || OPEN.indexOf(p) < 0; };
  function pollOpen(most, touch, until) {
    let waiting;
    for (let i = 0, asked = 0; i < OPEN.length && asked < most;) {
      const p = OPEN[i];
      let done = !p.program || p.cbzLinked === true;                       // (taken down, or drawn with already)
      if (!done) {
        // In play a completed link can be waiting for its first uniform query.
        // Counting it again blocked every later poll behind the same eight
        // programs, even as those eight waited for the later links to finish.
        if (p.cbzDone !== true || CBZ.cardUp) { asked++; waiting = undefined; }
        else if (!touch) { i++; continue; }
        try { done = p.isReady() === true; } catch (e) { done = true; }
      }
      if (!done) { i++; continue; }
      if (p.program && p.cbzLinked !== true) {
        if (!CBZ.cardUp && touch > 0) {            // (alone with the driver, or after its wait)
          p.cbzSince = p.cbzSince || frameNo;
          if (frameNo - p.cbzSince < WAIT) {
            // Reuse the answer until another driver check can change it.
            if (waiting === undefined) waiting = OPEN.some(function (q) { return q !== p && q.program && q.cbzDone === false; });
            if (waiting) { i++; continue; }
          }
        }
        if (touch > 0 && !(until && performance.now() > until)) { touch--; try { p.getUniforms(); if (p.getAttributes) p.getAttributes(); p.cbzLinked = true; } catch (e) {} }
        else { i++; continue; }                                              // (linked; its turn is next frame)
      }
      OPEN.splice(i, 1);
    }
    return OPEN.length;
  }
  /* THE MENU HAS THE WORLD BUILT (systems/state.js): what is shown in it is asked for while
     he still reads, few at a time, and linked before there is a card. true: not yet done. */
  CBZ.programsAhead = function (root) {
    if (!LAZY || !CBZ.scene || !root) return false;
    if (CBZ.renderer) CBZ.renderer.cbzDeferUnlinked = true;
    pollOpen(24, 1);
    let more = OPEN.length > 0;
    if (OPEN.length < 6) {
      const was = root.visible; root.visible = true;               // (its lights and its shapes as in play; nothing is drawn)
      try { const rep = queue(CBZ.scene, { limit: 6 - OPEN.length, shown: true }); if (rep && rep.objects) more = true; }
      catch (e) { more = false; console.error("[fxwarm]", e); }
      finally { root.visible = was; }
    }
    return more || !!(CBZ.peopleLinked && !CBZ.peopleLinked());
  };
  /* THE CARD ASKS: CAN IT GO? (systems/state.js; ms: since the first whole frame.) Not
     while anything in view is left out of the picture: with the people first and a
     limit of ten seconds a slow driver had the card go up over Nell, whole, in a white
     void (2026-12-22, looks/r50/nell). So: two frames in a row in which nothing was
     left out, and the people's programs; a minute and a half of that at most. Then
     what else is shown in this world, for the first look round: twenty-five seconds at
     most. (A driver that takes several at once is through long before.) */
  let heldAt = 0, whole = 0, bookAt = -1;
  function intoRoom() { return !!(CBZ.net && CBZ.net.active && CBZ.net.players.size); }
  CBZ.programsReady = function (ms) {
    if (!LAZY || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) return true;
    if (CBZ.losGridAhead) CBZ.losGridAhead(4);                          // (the walls are filed meanwhile: core/losgrid.js)
    if (whole < 2 || (CBZ.peopleLinked && !CBZ.peopleLinked())) return ms > 90000;
    if (CBZ.farStand && CBZ.farStand.queue.length && ms < 8000) return false;      // (the mountains five kilometres off: world/far_stand.js)
    // (into a room too: with only what was ahead of him ready, a guest who turned round saw drivers and no cars for three seconds. Twelve at the most there)
    if (!cardAll && ms < (intoRoom() ? 12000 : 25000)) return false;
    // (and what he has in his hands: the jacket on his own arm came a second after the gun it holds)
    if (!aheadDone && ms <= (intoRoom() ? 14000 : 32000)) return false;
    if (intoRoom()) return true;
    // (all is there; what the first minute will ask for may take two seconds more: core/programbook.js)
    if (!CBZ.programBook || !CBZ.programBook.busy()) return true;
    if (!(bookAt >= 0) || bookAt > ms) bookAt = ms;
    return ms - bookAt > 2000;
  };
  function countHeld() {
    const d = CBZ.renderer ? CBZ.renderer.cbzDeferred | 0 : 0, n = d - heldAt;
    heldAt = d;
    whole = CBZ.cardUp !== 2 || n ? 0 : whole + 1;
  }
  CBZ.onAlways(1.21, function () {
    countHeld();
    if (CBZ.cardUp) { pollOpen(64, 24, performance.now() + 20); drawAhead(); }
    else { cardClean = cardAll = false; if (aheadSet) { for (const q of aheadSet.L) CBZ.scene.remove(q); aheadSet = null; aheadDone = true; } if (OPEN.length) pollOpen(8, 1); }
  });
  // the picture stands still and only the driver works (core/loop.js, CBZ.cardStill)
  /* (Three programs a picture were taken over here, as in play, and between two times three
     the whole city was drawn again as it was: a fifth to a third of a second each. Ninety
     programs were seven seconds of standing still. Behind the card a question may wait, so
     as many are taken over as fit into a twentieth of a second, and the picture is drawn
     when there is nothing left to take, or three times a second.) -> true: draw it */
  let stillDrawn = -1e9, looked = true;
  // The far-scene queue and the shader queue are independent. While the
  // first picture is still current, consume available work in the same
  // bounded turns as portraits and map setup, without a redundant draw.
  CBZ.warmCitySlice = function () {
    if (!CBZ.cardWarming || !CBZ.scene || !LAZY) return;
    pollOpen(96, 64, performance.now() + 12);
    if (!cardClean && OPEN.length < CARD_FLIGHT) cardPrewarm(CBZ.scene);
    if (CBZ.farStand?.queue.length) CBZ.farStand.tick(0);
  };
  CBZ.programsTick = function () {
    frameNo++;
    const t = performance.now();
    if (looked) countHeld();                       // (only a picture that was drawn says what is left out of it)
    pollOpen(200, 200, t + 50);
    if (CBZ.scene) { try { cardPrewarm(CBZ.scene); } catch (e) { console.error("[fxwarm]", e); } drawAhead(); }
    // Repeating an already complete, static view cannot finish a driver
    // job. Only count frames actually drawn and always render ahead props.
    looked = (!OPEN.length && (whole < 2 || !!aheadSet || !cardClean)) || t - stillDrawn > 330;
    if (looked) stillDrawn = t;
    return looked;
  };

  /* LINKED IS NOT DRAWN. The first draw with a program, in the blend and over the picture it is used with, has the graphics
     process build its pipeline, and the page's next frame waits for that: the first gun he drew stood three frames, 161, 189
     and 124 ms of nothing but waiting (looks/tour/gc, 24 Dec 2026), with every program linked long before. So what he has in
     his hands within the first minutes is drawn once behind the card: the thing's own shape and material, as large as nothing
     (its matrix is a point), so not a pixel of it.
       CBZ.drawBehindCard.push(function () { return [roots]; })      called once, when the card has all else
     One of each kind is taken, without what it does as it is drawn (a lens that is placed then, the triangle that clears the depth). It
     is begun when all that is in view has been asked for, not when the driver is through with everything: in Gang City it never was
     before the card went, and the first gun there still stood 445 ms (looks/tour/gc2). */
  const HAND_IN = CBZ.drawBehindCard = CBZ.drawBehindCard || [];
  let aheadDone = false, aheadSet = null;
  function aheadKinds() {
    const out = [], had = new Set();
    for (const f of HAND_IN) {
      let L = null; try { L = f(); } catch (e) { console.error("[fxwarm ahead]", e); }
      for (const root of L || []) if (root && root.traverse) root.traverse(function (o) {
        const m = o.material; if (!m || !m.isMaterial || !(o.isMesh || o.isSprite) || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position) return;
        const k = progSig(m, variantOf(o)) + "|" + m.depthTest + m.depthWrite + m.colorWrite; if (had.has(k)) return; had.add(k);
        const q = o.isSprite ? new THREE.Sprite(m) : new THREE.Mesh(o.geometry, m);
        q.name = "drawn ahead"; q.frustumCulled = q.matrixAutoUpdate = q.castShadow = false; q.receiveShadow = o.receiveShadow; q.renderOrder = o.renderOrder; q.userData.packAll = true; q.raycast = function () {};
        out.push(q);
      });
    }
    return out;
  }
  function drawAhead() {
    if (aheadDone || !aheadSet && !cardClean && !cardAll || !CBZ.scene || !CBZ.camera) return;
    if (!aheadSet) {
      const L = aheadKinds(); if (!L.length) { aheadDone = true; return; }
      aheadSet = { L: L, T: L.map(function (q) { return CBZ.programTicket ? CBZ.programTicket(q) : null; }), n: 0 };
      for (const q of L) CBZ.scene.add(q);
    }
    const e = CBZ.camera.matrixWorld.elements;
    for (const q of aheadSet.L) q.matrix.makeScale(0, 0, 0).setPosition(e[12] - e[8] * 2, e[13] - e[9] * 2, e[14] - e[10] * 2);
    if (aheadSet.n === 0 && !aheadSet.T.every(function (t) { return CBZ.programLinked(t, true); })) return;
    if (++aheadSet.n < 3) return;                                  // (two pictures with all of them in it)
    for (const q of aheadSet.L) CBZ.scene.remove(q);
    aheadSet = null; aheadDone = true;
  }

  // ---- the walker ---------------------------------------------------------
  // material -> { v: material.version, l: light signature, f: the variant
  // queued, more: a Set of further variants (made only for a material drawn
  // by more than one kind of object) }. A program key carries the light
  // COUNTS, so a material queued under a different light set is queued again.
  const seen = new WeakMap();
  let lightSig = "";
  /* THE VARIANT: everything about the OBJECT that picks a program. three keys
     a program on the material, on the object's kind, and on which attributes
     its geometry has: no normals is another program (and a flat-shaded one on
     a lit material), a four-component colour is another, tangents, a point
     cloud with uvs, a morph count. Two objects that share a material but not
     this number draw with two programs. The walker used to key on the kind
     alone, so the second layout of a material was never queued and linked on
     its first draw (the bomber's inlet, positions only, beside every other
     unlit mesh in the world). */
  function variantOf(o) {
    let v = (o.isInstancedMesh ? 1 : 0) | (o.isSkinnedMesh ? 2 : 0) | (o.isPoints ? 4 : 0) |
      (o.isLine ? 8 : 0) | (o.isSprite ? 16 : 0) |
      (o.isInstancedMesh && o.instanceColor ? 64 : 0) |    // instancingColor is its own program
      (o.isBatchedMesh ? 128 : 0);
    const g = o.geometry, a = g && g.attributes;
    if (a) {
      const c = a.color, ma = g.morphAttributes;
      v |= (a.normal ? 0 : 256) | (c ? (c.itemSize === 4 ? 1024 : 512) : 0) | (a.tangent ? 2048 : 0) |
        (a.uv ? 4096 : 0) | (a.position ? 0 : 8192);
      if (ma) {
        const mp = ma.position || ma.normal || ma.color;
        if (mp) v |= 32 | (ma.normal ? 16384 : 0) | (ma.color ? 32768 : 0) | ((mp.length & 255) << 16);
      }
    }
    return v;
  }
  /* ONE REPRESENTATIVE PER PROGRAM, NOT PER MATERIAL. The city has ~17k
     materials (a colour each) behind a few hundred programs, and compile()
     builds the renderer's per-material state (uniforms, properties) for every
     one it is handed, drawn or not: the hidden LOS originals the batch pass
     keeps were most of them, ~27 MB of heap and a good share of the build's
     compile time. A material whose program-shaping signature was already
     compiled under this light set is skipped; the renderer makes its own
     small state the first time it is really drawn (the program exists). The
     signature is the fields that pick a program (type, the object's variant,
     maps and their encodings and uv channels, vertex colours, fog, side,
     blending, alpha test / alpha hash (pedinstance.js's fade-in variants
     differ from their base by that alone), flat shading, defines, a custom
     cache key / onBeforeCompile). */
  // (a list for every light set: two callers under two of them used to empty the one
  // list for each other)
  const SIGS = new Map();
  function texSig(t) { return t ? "T" + (t.colorSpace || "") + (t.isCubeTexture ? "c" : "") + (t.mapping | 0) + (t.channel ? "u" + t.channel : "") : "-"; }
  function progSig(m, bits) {
    // (one side or both: one program, tools/three/build.mjs)
    let k = m.type + "|" + bits + "|" + (m.vertexColors ? 1 : 0) + (m.fog ? 1 : 0) + (m.flatShading ? 1 : 0) + (m.transparent ? 1 : 0) +
      (m.alphaTest > 0 ? 1 : 0) + (m.alphaHash ? 1 : 0) + (m.dithering ? 1 : 0) + (m.premultipliedAlpha ? 1 : 0) + (m.toneMapped === false ? 0 : 1) +
      (m.skinning ? 1 : 0) + (m.morphTargets ? 1 : 0) + (m.morphNormals ? 1 : 0) + (m.wireframe ? 1 : 0) + "|" + (m.side === 1 ? 1 : 0) + "|" + m.blending + "|" + (m.precision || "") +
      "|" + texSig(m.map) + texSig(m.alphaMap) + texSig(m.emissiveMap) + texSig(m.normalMap) + texSig(m.bumpMap) + texSig(m.envMap) +
      texSig(m.lightMap) + texSig(m.aoMap) + texSig(m.specularMap) + texSig(m.displacementMap) + texSig(m.roughnessMap) + texSig(m.metalnessMap) +
      texSig(m.clearcoatMap) + texSig(m.clearcoatNormalMap) + texSig(m.clearcoatRoughnessMap) + texSig(m.transmissionMap) + texSig(m.gradientMap) +
      "|" + (m.normalMapType | 0) + (m.combine | 0) + (m.depthPacking | 0) + (m.sizeAttenuation ? 1 : 0) + (m.clearcoat > 0 ? 1 : 0) + (m.transmission > 0 ? 1 : 0) + (m.sheen ? 1 : 0);
    if (m.defines) { try { k += "|D" + JSON.stringify(m.defines); } catch (e) { k += "|D?"; } }
    if (m.isShaderMaterial || m.isRawShaderMaterial) k += "|S" + m.uuid;                  // custom shaders: always their own
    if (m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) { try { k += "|K" + m.customProgramCacheKey(); } catch (e) { k += "|K" + m.uuid; } }
    if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) k += "|B" + String(m.onBeforeCompile).length + ":" + String(m.onBeforeCompile).slice(0, 64);
    return k;
  }
  // which program this draws with, in a word (systems/weather.js: who shares one wears the coat together)
  CBZ.programKind = (m, o) => progSig(m, variantOf(o));
  /* WHAT THE WEATHER LIES ON SAYS SO FIRST. Its program has the weather in it from the start (systems/weather.js), and so has
     that of whoever shares it: the large things of a walk are told before the first of any kind is linked. The whole world is
     gone through like that only behind the card (eight thousandths of a second); in play what streams in is, by its roots, and
     whoever is missed says so when he is first drawn. */
  let toldAt = 0;
  function tellWeather(list) {
    if (!CBZ.weatherSees) return;
    for (const o of list) { if (!o) continue; if (o === CBZ.scene) { if (!CBZ.cardUp || frameNo < toldAt) continue; toldAt = frameNo + 30; } o.traverse(CBZ.weatherSees); }
  }
  function freshProgram(m, variant) {
    let sigSeen = SIGS.get(lightSig);
    if (!sigSeen) SIGS.set(lightSig, sigSeen = new Set());
    let k = progSig(m, variant);
    if (CBZ.weatherKind && CBZ.weatherKind(k)) k += "|coat";
    if (sigSeen.has(k)) return false;
    sigSeen.add(k);
    return true;
  }
  function fresh(m, variant) {
    const s = seen.get(m);
    if (!s || s.v !== m.version || s.l !== lightSig) { seen.set(m, { v: m.version, l: lightSig, f: variant, more: null }); return true; }
    if (s.f === variant || (s.more && s.more.has(variant))) return false;
    (s.more || (s.more = new Set())).add(variant);
    return true;
  }

  // The worlds this mode is NOT showing: never compile them for it.
  function hiddenRoots() {
    const out = new Set();
    const add = function (root) { if (root && root.visible === false) out.add(root); };
    add(CBZ.prisonRoot);
    add(CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.root);
    add(CBZ.city && CBZ.city.arena && CBZ.city.arena.root);
    return out;
  }

  // A stand-in scene: the real fog/environment/lights, but compile() only
  // "finds" the representatives we give it. isScene keeps three from
  // swapping in its empty default scene (which has no fog → wrong program).
  const STAND_IN = {
    isScene: true, fog: null, environment: null, background: null, overrideMaterial: null,
    _lights: null, _objs: null, _from: 0, _at: 0,
    traverseVisible: function (cb) { const l = this._lights; for (let i = 0; i < l.length; i++) cb(l[i]); },
    traverse: function (cb) { const o = this._objs; for (let i = this._from; i < o.length; i++) { this._at = i; cb(o[i]); } },
  };
  /* ONE BAD OBJECT MUST NOT END THE WARM. r128's compile() keeps its light
     state in `currentRenderState`, which it never pushes: a material whose
     environment map has to be converted first (an equirect turned into a cube
     or a PMREM on its first use) RENDERS inside getProgram, and that nested
     render pops the state to null on its way out, so the very next lookup
     throws "Cannot read properties of null (reading 'state')". On the Isles
     that ended the play-start warm after ~6 of ~170 programs (shaderQueueStats
     threw: true), and every other program, the explosions' and the missiles'
     among them, compiled at its first draw in the middle of play: the burst
     the first F-35 missile set off on a phone. compile() is simply called
     again from the object that threw (its map is converted now); an object
     that throws twice is skipped. */
  function compileFrom(r, cam, objs, rep) {
    // the stand-in scene is a WebGLRenderer.compile trick; a WebGPURenderer
    // (?gpu=webgpu) builds its node pipelines at first draw (phase B: compileAsync)
    if (!r.isWebGLRenderer) return;
    let from = 0, failedAt = -1, guard = 0;
    while (from < objs.length && guard++ < 64) {
      STAND_IN._objs = objs; STAND_IN._from = from; STAND_IN._at = from;
      try { r.compile(STAND_IN, cam); from = objs.length; }
      catch (e) {
        rep.threw = true; rep.retried = (rep.retried || 0) + 1; rep.error = String(e && e.message);
        const at = STAND_IN._at;
        from = at === failedAt ? at + 1 : at;
        if (at === failedAt) { rep.skipped = (rep.skipped || 0) + 1; try { console.warn("[fxwarm] compile threw twice on one object, skipped:", e && e.message); } catch (e2) {} }
        failedAt = at;
      }
    }
    STAND_IN._from = 0;
  }

  let lastReport = null;

  /* SHADOW-DEPTH PROGRAMS. compile() never builds them: WebGLShadowMap picks
     its own depth material per caster (MeshDepthMaterial, one
     per morph/skin/instancing combo, side mirrored to the shadow side; or the
     caster's customDepthMaterial) and compiles it inside the first shadow
     render, i.e. in the first frame. Programs are cached by KEY, not by
     material object, so compiling an identical stand-in here, against a
     linear render target like the shadow map's, leaves the shadow pass a
     cache hit. The side mirror is r128's (Front→Back, Back→Front, Double). */
  const SHADOW_SIDE = [1, 0, 2];
  const depthMats = new Map();              // "m|s|side" -> stand-in MeshDepthMaterial
  const depthSeen = new Set();              // variant keys already queued
  let depthRT = null;
  function depthVariant(o, m) {
    const side = m.shadowSide != null ? m.shadowSide : SHADOW_SIDE[m.side || 0];
    const inst = o.isInstancedMesh ? 1 : 0;
    const custom = o.customDepthMaterial;
    if (custom) {
      const key = custom.uuid + "|" + side + "|" + inst;
      if (depthSeen.has(key)) return null;
      depthSeen.add(key);
      custom.side = side;                     // the shadow pass writes the same before every draw
      return custom;
    }
    const g = o.geometry;
    // three r187 derives morphing/skinning from the OBJECT (the material flags are gone)
    const morph = !!(g && g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length);
    const skin = !!o.isSkinnedMesh;
    const key = (morph ? 1 : 0) + "|" + (skin ? 1 : 0) + "|" + side + "|" + inst;
    if (depthSeen.has(key)) return null;
    depthSeen.add(key);
    const mk = (morph ? 1 : 0) + "|" + (skin ? 1 : 0) + "|" + side;
    let d = depthMats.get(mk);
    if (!d) {
      d = new THREE.MeshDepthMaterial();                 // (r187's shadow map keeps a depth texture: no packing; packed, it was a program nobody drew with)
      d.side = side;
      depthMats.set(mk, d);
    }
    return d;
  }
  // `lights` are the frame's pinned lights: the shadow pass draws with the
  // frame's light state, so its program keys carry the same counts and
  // shadowMapEnabled (true only when some light casts).
  let cachedLights = null, pinnedLights = null;
  /* THE LAMPS OF THE LIST ARE NOBODY'S. It named the three street lamps nearest when it was made, and three asks each
     of them, at every question that uses the list, whether it is lit (its layers): he walks on, the pin (core/lightpin.js)
     lights three others and puts those out, and from then on every program was asked for with two lamps in its key,
     or one, or none. In Frontier the sun's switch had a whole town linked for it like that, half a minute long, for a
     picture nobody ever drew (`3 -> 0` from 13.6 to 41 s), and then the 53 of the real one came in one frame (looks/r111/
     v60/frontier.programs.json). A key holds only how many there are: so there are as many, and they are always lit. */
  const LAMPS = { point: [], spot: [] };
  function steady(lights) {
    let p = 0, s = 0;
    return lights.map(function (l) {
      if (l.castShadow || !(l.isPointLight || l.isSpotLight)) return l;
      const L = l.isPointLight ? LAMPS.point : LAMPS.spot, i = l.isPointLight ? p++ : s++;
      return L[i] || (L[i] = l.isPointLight ? new THREE.PointLight(0, 0, 0.001) : new THREE.SpotLight(0, 0, 0.001));
    });
  }
  function subtreeHasLight(roots) {
    const list = Array.isArray(roots) ? roots : [roots];
    let hit = false;
    for (let i = 0; i < list.length && !hit; i++) {
      if (!list[i]) continue;
      list[i].traverse(function (o) { if (o.isLight && (o.castShadow || o.map || (!o.isPointLight && !o.isSpotLight))) hit = true; });
    }
    return hit;
  }
  function queueDepth(r, cam, casters, lights) {
    if (!casters.length) return;
    if (!depthRT) {
      depthRT = new THREE.WebGLRenderTarget(1, 1);
      depthRT.texture.name = "fxwarm-depth-standin";
    }
    const prev = r.getRenderTarget();
    const objs = [];
    for (let i = 0; i < casters.length; i++) {
      const o = casters[i][0], d = casters[i][1];
      const px = Object.create(o);           // same geometry and object flags, depth material
      px.material = d;
      objs.push(px);
    }
    STAND_IN.fog = null; STAND_IN.environment = null; STAND_IN._lights = lights; STAND_IN._objs = objs;
    const drep = {};
    try { r.setRenderTarget(depthRT); compileFrom(r, cam, objs, drep); }
    finally { r.setRenderTarget(prev); STAND_IN._lights = null; STAND_IN._objs = null; }
  }

  // Walk `roots` (an Object3D or an array of them; default the whole scene),
  // pick one object per not-yet-queued (material, kind), and compile those.
  // opts.skip(o) → true prunes o's subtree for this call (it will be picked
  // up by a later call once it is ready).
  function queue(roots, opts) {
    // (the ledger files every program built inside this call as queued, not
    // as a draw's: see THE LEDGER)
    asking++;
    try { return queueNow(roots, opts); } finally { asking--; }
  }
  function queueNow(roots, opts) {
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera;
    const rep = { objects: 0, programsBefore: 0, programs: 0, badMaterials: 0, threw: false };
    if (!r || typeof r.compile !== "function" || !sc || !cam) return rep;
    const skip = opts && opts.skip;
    const limit = (opts && opts.limit) | 0, visOnly = !!(opts && opts.visibleOnly), shown = !!(opts && opts.shown);
    const hidden = hiddenRoots();
    // THE LIGHT SET. A program key carries light COUNTS only, and lightpin
    // makes the point/spot counts a constant; so the per-builder calls reuse
    // the last full gather (a traverseVisible of a 160k-node scene per builder
    // was ~0.5 s of the build) unless the caller asks for a full pass or the
    // new subtree brings a light of another kind.
    // full on a new parcel means "all its children", not "all lights in
    // the world again". On a pinned WebGL view a street's ordinary lamps
    // just replace dummy lights. Unpinned lights, new budgets, shadows and
    // changes of view still need a complete gather.
    let lights = cachedLights;
    const cfg = CBZ.CONFIG, pin = r.isWebGLRenderer && cfg?.LIGHT_COUNT_PIN && CBZ.lightPinApply && !CBZ.clusterLights?.on;
    const reuse = opts?.streamed && pin && pinnedLights && pinnedLights.list === lights &&
      pinnedLights.scene === sc && pinnedLights.layers === cam.layers.mask &&
      pinnedLights.point === cfg.LIGHT_BUDGET_POINT && pinnedLights.spot === cfg.LIGHT_BUDGET_SPOT;
    if (!lights || !opts || (opts.full && !reuse) || opts.depth || opts.target || subtreeHasLight(roots)) {
      if (CBZ.lightPinApply) { try { CBZ.lightPinApply(); } catch (e) {} }   // the frame's light counts, now
      lights = [];
      sc.traverseVisible(function (o) { if (o.isLight && o.layers.test(cam.layers)) lights.push(o); });
      cachedLights = lights = steady(lights);
      pinnedLights = pin ? { list: lights, scene: sc, layers: cam.layers.mask,
        point: cfg.LIGHT_BUDGET_POINT, spot: cfg.LIGHT_BUDGET_SPOT } : null;
    }
    const n = { D: 0, P: 0, S: 0, H: 0, A: 0, R: 0, s: 0 };
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (L.isDirectionalLight) n.D++; else if (L.isPointLight) n.P++; else if (L.isSpotLight) n.S++;
      else if (L.isHemisphereLight) n.H++; else if (L.isRectAreaLight) n.R++; else n.A++;
      if (L.castShadow) n.s++;
    }
    lightSig = n.D + "|" + n.P + "|" + n.S + "|" + n.H + "|" + n.R + "|" + n.s + "|" + (r.shadowMap.enabled ? 1 : 0) + "|" + (sc.fog ? (sc.fog.isFogExp2 ? 2 : 1) : 0) +
      (opts && opts.target ? "|t" + (opts.target.texture ? opts.target.texture.colorSpace : 0) : "");
    const reps = [];
    // no light casts (the phone tier turns the sun's shadow off): the shadow
    // pass never runs, so its depth programs would be compiled for nothing
    const casters = (opts && opts.depth && r.shadowMap && r.shadowMap.enabled && n.s > 0) ? [] : null;
    let bad = 0;
    // A settling parcel already walks its objects here. Include the crater
    // variants even if an ordinary program was seen in a different parcel.
    const streamMasks = MASK_WARM.list && MASK_WARM.scene === sc && MASK_WARM.lightSig === lightSig &&
      CBZ.player?._aircraft && CBZ.game?.mode === "city" && !CBZ.cardUp && !opts?.target &&
      CBZ.CONFIG?.AIR_MASK_WARM !== false && KHR && globalThis.__cbzIsCutSurface;
    function visit(o) {
      if (limit && reps.length >= limit) return;   // (the rest stay fresh for the next call)
      // (what is drawn now, and the effect pools parked hidden at the top of
      // the scene for the next shot; the rest compile at their first draw, as ever)
      if (visOnly && o.visible === false && !(o.parent === sc && (!o.children.length || /prewarm/.test(o.name || "")))) return;
      if (shown && o.visible === false) return;      // (what is drawn if one looks at it, and nothing else)
      if (hidden.has(o)) return;
      if (skip && skip(o)) return;
      const m = o.material;
      if (casters && o.castShadow && o.visible !== false && (o.isMesh || o.isPoints || o.isLine) && m && m.isMaterial) {
        const d = depthVariant(o, m);
        if (d) casters.push([o, d]);
      }
      if (m) {
        const variant = variantOf(o);
        if (streamMasks) offerCutSurface(o, m, streamMasks);
        if (Array.isArray(m)) {
          let ok = true, want = false;
          for (let i = 0; i < m.length; i++) { if (!m[i] || !m[i].isMaterial) { ok = false; break; } }
          if (!ok) bad++;
          else for (let i = 0; i < m.length; i++) if (fresh(m[i], variant)) want = true;
          if (want) reps.push(o);
        } else if (!m.isMaterial) bad++;
        else if (fresh(m, variant) && freshProgram(m, variant)) reps.push(o);
      }
      const k = o.children;
      for (let i = 0; i < k.length; i++) visit(k[i]);
    }
    const list = Array.isArray(roots) ? roots : [roots || sc];
    tellWeather(list);
    for (let i = 0; i < list.length; i++) if (list[i]) visit(list[i]);
    rep.objects = reps.length;
    rep.badMaterials = bad;
    if (opts && opts.only) { rep.list = reps; rep.casters = casters; rep.lights = lights; return rep; }      // (what is missing; the caller asks for it)
    rep.programsBefore = (r.info && r.info.programs && r.info.programs.length) || 0;
    if (reps.length) {
      // opts.target: compile for a render target (a render-to-texture pass keys
      // its programs on the target's encoding, e.g. the cctv feed)
      const tgt = opts && opts.target, prevT = tgt ? r.getRenderTarget() : null;
      if (!CBZ.isMobileDevice && opts && opts.async && !tgt && typeof r.compileAsync === "function") {
        // Use a dedicated stand-in scene for compileAsync so concurrent/later
        // queue calls never clobber its _lights/_objs while polling readiness.
        const asyncStandIn = {
          isScene: true, fog: sc.fog, environment: sc.environment, background: sc.background, overrideMaterial: null,
          _lights: lights.slice(), _objs: reps.slice(),
          traverseVisible: function (cb) { const l = this._lights; for (let i = 0; i < l.length; i++) cb(l[i]); },
          traverse: function (cb) { const o = this._objs; for (let i = 0; i < o.length; i++) cb(o[i]); },
        };
        try {
          Promise.resolve(r.compileAsync(asyncStandIn, cam)).catch(function () {});
        } catch (e) {
          STAND_IN.fog = sc.fog; STAND_IN.environment = sc.environment; STAND_IN.background = sc.background;
          STAND_IN._lights = lights; STAND_IN._objs = reps;
          compileFrom(r, cam, reps, rep);
          STAND_IN._lights = null; STAND_IN._objs = null;
        }
      } else {
        STAND_IN.fog = sc.fog; STAND_IN.environment = sc.environment; STAND_IN.background = sc.background;
        STAND_IN._lights = lights; STAND_IN._objs = reps;
        try { if (tgt) r.setRenderTarget(tgt); compileFrom(r, cam, reps, rep); }
        finally { if (tgt) r.setRenderTarget(prevT); }
        STAND_IN._lights = null; STAND_IN._objs = null;
      }
    }
    if (casters && casters.length) { rep.depth = casters.length; queueDepth(r, cam, casters, lights); }
    // push the queued compile/link commands to the GPU process NOW; left in
    // the command buffer they would wait for this long task to end.
    if (reps.length || (casters && casters.length)) { try { const gl = r.getContext(); if (gl && gl.flush) gl.flush(); } catch (e) {} }
    rep.programs = (r.info && r.info.programs && r.info.programs.length) || 0;
    if (bad) {
      try { console.warn("[fxwarm] " + bad + " object(s) carry a non-Material `.material` (a raw colour?) · skipped"); } catch (e) {}
    }
    return rep;
  }

  // BUILD-TIME QUEUE. Only when the compile does not block (vendor patch) and
  // frames are actually drawn. `root` is walked from child index `from`
  // (cursor per root) so a builder's new children are visited once; call
  // with {full:true} to rewalk everything (after the batch pass).
  // opts: full (rewalk the whole root), depth (also the shadow pass's depth
  // programs), target (compile for that render target: a render-to-texture
  // pass keys programs on its encoding), skip(o) (prune for this call).
  // Anything that is about to draw a new root (a spawned rig, a streamed
  // chunk, a feed camera) can call it a frame early and never hitch.
  const cursors = new WeakMap();
  CBZ.shaderQueue = function (root, opts) {
    if (!LAZY) return null;
    if (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false) return null;
    if (!root) return null;
    let objs = root;
    if (!(opts && opts.full)) {
      const from = cursors.get(root) || 0;
      objs = root.children.slice(from);
      cursors.set(root, root.children.length);
      if (!objs.length) return null;
    }
    return queue(objs, opts);
  };
  CBZ.shaderQueueStats = function () { return lastReport; };

  /* IS WHAT THIS WILL DRAW WITH LINKED YET? Job 4 leaves an object out for as long
     as its program is with the driver. For a wall or a spark that is a few frames
     late; for a PERSON it is a face with no head behind it: his eyes, lips and hands
     come in sets the whole street shares, his own head and hair do not, and a phone
     needs a third of a second and more for a program. So whoever puts a person
     together asks first (entities/pedinstance.js, systems/facial.js):
       t = CBZ.programTicket(mesh)   the program that mesh draws with, asked for here
                                     and now if nobody had (null: nothing to wait for)
       CBZ.programLinked(t)          true: the frame that draws it will draw it.
       CBZ.programLinked(t, true)    true: the driver has it, whoever draws or waits (a
                                     loading card asks this).
     One ticket a program, not a mesh; an answer is asked of the driver once a frame. */
  const TICKETS = new Map();
  CBZ.programTicketsEnabled = () => LAZY && KHR && CBZ.CONFIG?.RENDER_FRAMES !== false && CBZ.CONFIG?.SHADER_DEFER !== false;
  CBZ.programTicket = function (o) {
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera, m = o && o.material;
    if (!LAZY || !KHR || !r || !r.isWebGLRenderer || !r.properties || !sc || !cam || !m || !m.isMaterial || !o.geometry) return null;
    if (CBZ.CONFIG && (CBZ.CONFIG.RENDER_FRAMES === false || CBZ.CONFIG.SHADER_DEFER === false)) return null;
    if (!cachedLights) queue([], { full: true });
    if (CBZ.weatherSees) CBZ.weatherSees(o);
    const s = progSig(m, variantOf(o)), k = lightSig + "#" + s + (CBZ.weatherKind && CBZ.weatherKind(s) ? "|coat" : "");
    let t = TICKETS.get(k);
    if (t && (!t.p || t.p.program)) return t;                // (a program nobody wore any more was taken down: asked for again)
    t = { p: null, ok: false, at: -1 }; TICKETS.set(k, t);
    asking++;
    try {
      STAND_IN.fog = sc.fog; STAND_IN.environment = sc.environment; STAND_IN.background = sc.background;
      STAND_IN._lights = cachedLights; STAND_IN._objs = [o];
      compileFrom(r, cam, STAND_IN._objs, {});
      const q = r.properties.get(m); t.p = q && q.currentProgram || null;
    } catch (e) { t.p = null; }
    finally { STAND_IN._lights = null; STAND_IN._objs = null; asking--; }
    if (!t.p) t.ok = true;                                   // (it could not be asked for: its first draw will)
    return t;
  };
  CBZ.programLinked = function (t, really) {
    if (!t || t.ok || !t.p || !t.p.program) return true;
    if (!really) {
      if (CBZ.renderer.cbzDeferUnlinked !== true) return true;      // (when nothing is left out, whoever draws it waits for it)
      if (t.at === frameNo) return false;
    }
    t.at = frameNo;
    // (linked, and three may take it: a program whose uniforms were not asked for yet is left out of the picture too, up to
    // WAIT frames more. "Linked" said at once had the old one step aside for one who was not drawn)
    try { if (t.p.cbzLinked === true || t.p.isReady() === true && (really || !CBZ.renderer.cbzFreshMay || CBZ.renderer.cbzFreshMay(t.p))) t.ok = true; } catch (e) { t.ok = true; }
    return t.ok;
  };

  /* ALL THAT HANGS IN THIS GROUP: is every program of it linked? (A room whose glass clears before is a room with its shelves
     left out of the picture.) Asked for by CBZ.readySteps; here each is only asked after, until the last one is there. */
  const GROUPS = new WeakMap();
  CBZ.groupLinked = function (root) {
    if (!root || !root.traverse || !CBZ.programTicketsEnabled()) return true;
    let L = GROUPS.get(root);
    if (!L) {
      const had = new Set(); GROUPS.set(root, L = []);
      root.traverse(function (o) {
        const m = o.material; if (!o.isMesh || !m || !m.isMaterial) return;
        const k = progSig(m, variantOf(o)); if (had.has(k)) return; had.add(k);
        const t = CBZ.programTicket(o); if (t) L.push(t);
      });
    }
    while (L.length && CBZ.programLinked(L[L.length - 1])) L.pop();
    return !L.length;
  };

  /* THE SUN'S SHADOW, SWITCHED WITHOUT A STANDSTILL (core/quality.js). Whether the
     sun casts is in EVERY program's key (numDirLightShadows, shadowMapEnabled), and a
     phone that runs well switches it on by itself some seconds into play (tier 0 to 1).
     The programs of what was in view were asked for six a frame and then the sun
     switched, linked or not: the driver had 150 programs in hand, and the first shadow
     map, a render target, waited for all of them. 10.4 s in one frame and 3.8 in the
     next, twelve seconds into a life (2026-12-22, looks/r49/progF, frame 759).
     Now nothing switches before everything the scene holds, seen or hidden, and
     everything people wear (CBZ.peopleWarmObjects) is LINKED under the other sun; and
     never more than FLIP_FLIGHT of them are with the driver, so that whatever play
     needs meanwhile waits behind two and not behind a hundred. It takes a phone half a
     minute; the light is the same without. The sun casts (or not) only for the length
     of each question.
     A MATERIAL THAT CHANGES WITH THE TIER goes the same way: the asphalt's finer grain
     is another program, and changed at once the road was left out of the picture until
     it was linked. CBZ.shaderSwitchWith(to, from, set): set(value) puts it on. */
  const FLIP_FLIGHT = 2;
  let flip = null;
  CBZ.shadowFlipWarm = function (sun, want) {
    if (!sun) return false;
    if (!LAZY || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) { sun.castShadow = want; return true; }
    // (one that is under way and overtaken: what hung on it changes now, with the next one's)
    const was = flip ? flip.also : [];
    flip = { sun: sun, want: !!want, list: [], casters: [], lights: null, i: 0, walkAt: 0, walks: 0, also: was };
    return true;
  };
  CBZ.shaderSwitchWith = function (to, from, set) {
    if (!flip) { set(to); return; }
    const had = flip.also.find(function (a) { return a.set === set; });
    if (had) had.to = to; else flip.also.push({ to: to, from: from, set: set });
  };
  CBZ.shadowFlipPending = function () { return flip ? flip.want : null; };
  // `fn` with the world as it will be; what this file knows of the lights stays as it is
  function asItWillBe(f, fn) {
    const sun = f.sun, was = sun.castShadow, sig = lightSig, lights = cachedLights;
    try { sun.castShadow = f.want; for (const a of f.also) if (a.to !== a.from) a.set(a.to); return fn(); }
    finally { for (const a of f.also) if (a.to !== a.from) a.set(a.from); sun.castShadow = was; lightSig = sig; cachedLights = lights; }
  }
  function flipNow(f) {
    f.sun.castShadow = f.want;
    for (const a of f.also) if (a.to !== a.from) a.set(a.to);
    flip = null;
    cachedLights = null; pinnedLights = null; MASK_WARM.scene = null; PUMP.lit = false;
    // (the declared sets were linked for the other sun: again, behind what is in view)
    for (const s of PUMP.sets) if (s.state === "done") { s.state = "wait"; s.runs = 0; s.checkAt = 0; }
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true); else CBZ.renderer.shadowMap.needsUpdate = true;
  }
  let flipWait = 0;
  CBZ.onAlways(1.25, function (dt) {
    const f = flip, r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera;
    if (!f) { flipWait = 0; return; }
    if (!r || !sc || !cam) { flip = null; flipWait = 0; return; }
    const g = CBZ.game;
    // (behind the card nobody sees it, and the card asks for everything itself)
    if (CBZ.cardUp || !g || g.state !== "playing") { flipNow(f); flipWait = 0; return; }
    if (f.sun.castShadow === f.want && f.also.every(function (a) { return a.to === a.from; })) { flip = null; flipWait = 0; return; }
    if (OPEN.length >= FLIP_FLIGHT) return;
    const netActive = !!(CBZ.net && CBZ.net.active);
    if (netActive && dt > 0.020 && ++flipWait < 120) return;
    flipWait = 0;
    if (f.i < f.list.length) {
      const cap = netActive ? 1 : (FLIP_FLIGHT - OPEN.length);
      const part = f.list.slice(f.i, f.i += Math.max(1, cap));
      asItWillBe(f, function () { askFor(r, sc, cam, part, f.lights); });
      return;
    }
    if (f.casters.length) { const c = f.casters.splice(0, 1); asItWillBe(f, function () { asking++; try { queueDepth(r, cam, c, f.lights); } finally { asking--; } }); return; }
    if (OPEN.length || frameNo < f.walkAt) return;
    // what is there now and was not asked for under this sun: nothing left, and it switches
    f.walkAt = frameNo + 15;
    const rep = asItWillBe(f, function () { return queue([sc].concat(CBZ.peopleWarmObjects ? CBZ.peopleWarmObjects() : []), { full: true, depth: f.want, only: true }); });
    f.list = rep.list || []; f.casters = rep.casters || []; f.lights = rep.lights; f.i = 0;
    if ((!f.list.length && !f.casters.length) || ++f.walks > 8) flipNow(f);
  });
  // (three leaves a material on the program it was last asked for. A lit one finds back by
  // itself at its next draw, its lights are not those; an unlit one would stay on it and
  // be left out of the picture until it is linked: it is put back)
  function askFor(r, sc, cam, objs, lights) {
    const back = [];
    for (const o of objs) for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const q = r.properties.get(m); if (q && q.currentProgram) back.push([q, q.currentProgram]); }
    asking++;
    STAND_IN.fog = sc.fog; STAND_IN.environment = sc.environment; STAND_IN.background = sc.background;
    STAND_IN._lights = lights; STAND_IN._objs = objs;
    try { compileFrom(r, cam, objs, {}); }
    finally { STAND_IN._lights = null; STAND_IN._objs = null; asking--; }
    for (const [q, p] of back) if (q.currentProgram !== p && q.needsLights === false) { q.currentProgram = p; q.uniformsList = null; }
    try { const gl = r.getContext(); if (gl && gl.flush) gl.flush(); } catch (e) {}
  }

  /* A SCENE OF ITS OWN, DRAWN INTO A TEXTURE (the news studio on a television). A render
     target waits for every link, so whoever is about to draw one asks first:
       ready = CBZ.shaderAskScene(scene, camera, target);  later: if (ready()) draw    */
  CBZ.shaderAskScene = function (scene, cam, target) {
    const r = CBZ.renderer;
    if (!LAZY || !r || !r.isWebGLRenderer || typeof r.compile !== "function") return function () { return true; };
    const n = OPEN.length, prev = r.getRenderTarget();
    asking++;
    try { r.setRenderTarget(target || null); r.compile(scene, cam); } catch (e) {}
    finally { r.setRenderTarget(prev); asking--; }
    const mine = OPEN.slice(n);
    try { const gl = r.getContext(); if (gl && gl.flush) gl.flush(); } catch (e) {}
    return function () {
      while (mine.length) {
        const p = mine[mine.length - 1];
        let done = !p.program || p.cbzLinked === true;
        if (!done) { try { done = p.isReady() === true; } catch (e) { done = true; } }
        if (!done) return false;
        mine.pop();
      }
      return true;
    };
  };

  /* THE BUFFERS, BEFORE THE FIRST DRAW. r128 uploads a geometry's vertex
     buffers (gl.bufferData, every attribute, then the index) the first time
     anything draws it, and a texture the first time a material samples it.
     A streamed island (world/archipelago.js) is built hidden and shown in
     one frame: that frame uploaded the whole island, hundreds of MB of
     vertices on a downtown, which is a hitch no build slicing can hide.
     CBZ.uploadSteps(root, {bytes}) is a generator that uploads them ahead,
     a few MB a step, while the root is still hidden: each batch of the
     root's geometries is drawn once by stand-in meshes (one shared colour-
     write-off material, its one program compiled once) into a 1x1 target
     with an empty draw range, which is what makes three upload them and
     draw nothing; its textures go through
     renderer.initTexture. The real meshes then find their buffers there
     (three keys them by attribute and version), so the frame the island
     appears uploads nothing. Nothing about the pixels changes: the stand-
     ins write no colour and no depth, into a target nobody reads.
     ONLY WHAT THE ISLAND WILL DRAW WHEN IT APPEARS. A subtree hidden on its
     own (below the hidden root) is not drawn when the root is shown: the
     originals a baked shell keeps hidden for raycasts and collider refs
     (world/disaster_arena.js bakeShell, ~1,600 meshes an island, drawn
     never), the interiors and venue fit-outs asleep until you come near,
     the parked pools. Uploading them ahead put a whole second island on
     the GPU the moment it arrived (memscope --isles --travel: GL buffers
     24 -> 359 MB at Highgate, 197 MB of it hidden), which is what killed
     the tab on a phone a few seconds into the first flight. They upload
     on their own first draw, exactly as the spawn island's do. */
  const UP = { scene: null, cam: null, rt: null, pool: [], mat: null, done: new WeakSet() };
  function upRig() {
    if (UP.scene) return UP;
    UP.mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
    UP.mat.name = "upload-stand-in";
    UP.mat._shared = true;
    UP.scene = new THREE.Scene();
    UP.scene.matrixWorldAutoUpdate = false;
    UP.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    UP.cam.updateMatrixWorld();
    UP.rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    return UP;
  }
  /* THE RIG'S OWN PROGRAMS. Its stand-in material draws geometry that has
     normals and geometry that has none: two programs, keyed for a render
     target, and a render target always waits for a link. The pump asks for
     both ahead and sends its first slice only once they are linked, and so does
     whoever uploads before the pump got here: he stood 0.7 s behind everything
     else the driver had in hand (the speedway, driving out of Gang City). */
  function upAsk() {
    const r = CBZ.renderer, U = upRig();
    if (U.asked) return false;
    U.asked = true;
    const g0 = new THREE.BufferGeometry(), g1 = new THREE.BufferGeometry();
    g0.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    g1.setAttribute("position", g0.attributes.position);
    g1.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(9), 3));
    const a = new THREE.Mesh(g0, U.mat), b = new THREE.Mesh(g1, U.mat);
    const prev = r.getRenderTarget();
    U.scene.add(a, b);
    asking++;
    try { r.setRenderTarget(U.rt); r.compile(U.scene, U.cam); }
    catch (e) {}
    finally { asking--; r.setRenderTarget(prev); U.scene.remove(a, b); }
    return true;
  }
  function upLinked() {
    const q = CBZ.renderer.properties && CBZ.renderer.properties.get(UP.mat), P = q && q.programs;
    if (KHR && P) for (const p of P.values()) if (p.cbzLinked !== true && p.isReady() !== true) return false;
    return true;
  }
  function geoBytes(g) {
    let n = 0;
    // (a GPU-only attribute, core/batch.js gpuOnlyAttrs, is sized by its count: reading .array would read it back)
    // and so is a packed one, core/heldpack.js: to be asked its size is no reason to open it)
    const of = (a) => (!a || a.isInterleavedBufferAttribute ? 0 : a._cbzGO || a._cbzHeld ? a._cbzBytes || a.count * a.itemSize * (a === g.index ? 2 : 4) : a.array ? a.array.byteLength : 0);
    for (const k in g.attributes) n += of(g.attributes[k]);
    return n + of(g.index);
  }
  /* A ROOM IS READY FOR THE CARD BEFORE ITS GLASS CLEARS: its programs are asked for, its pictures painted and sent up, a pass
     at a time. Each poster was painted, and each new kind of thing linked, in the frame it was first seen in: on the threshold
     (looks/shopw). For whoever builds a room in pieces, as its last ones. Its corners it leaves to the draw (a phone packs them). */
  CBZ.readySteps = function* (group, perStep) {
    if (!group || CBZ.hurry || !CBZ.isMobileDevice) return;
    if (CBZ.shaderQueue) {
      // Rooms stream just like parcels. Reuse the pinned light set when
      // valid. Without pinning a second pass would walk the whole city again.
      const limit = perStep && CBZ.renderer?.isWebGLRenderer && CBZ.CONFIG?.LIGHT_COUNT_PIN &&
        CBZ.lightPinApply && !CBZ.clusterLights?.on && !subtreeHasLight(group) ? perStep : 0;
      try {
        let more;
        do {
          const rep = CBZ.shaderQueue(group, { full: true, streamed: true, limit });
          more = limit && rep?.objects >= limit;
          yield 0;
        } while (more && !CBZ.hurry);
      } catch (e) { console.error("[room programs]", e); }
    }
    if (CBZ.hurry || !CBZ.uploadSteps) return;
    const it = CBZ.uploadSteps(group, { bytes: 5e5, all: true, pics: true });
    while (!CBZ.hurry && !it.next().done) yield 0;
  };
  CBZ.uploadSteps = function* (root, opts) {
    const r = CBZ.renderer;
    if (!r || !root || !r.render || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) return 0;
    const limit = (opts && opts.bytes) || 4e6, BATCH = 48;
    const late = CBZ.sliceLate || function () { return false; };
    const U = upRig();
    // what the root draws (the shared ones were drawn long ago)
    const geos = [], texs = [], seenT = new Set();
    const stack = Array.isArray(root) ? root.slice().reverse() : [root];
    let walked = 0;
    // opts.all: a parked effect pool IS hidden until its first shot, and is
    // exactly what must be uploaded ahead (the warm sets); opts.shared: a
    // geometry flagged _shared is skipped for a streamed island because the
    // spawn island already drew it, but an effect's shared template has never
    // been drawn by anyone.
    const all = !!(opts && opts.all), shared = !!(opts && opts.shared);
    // (opts.later: whose pictures are larger than opts.large may wait until he is near: core/heldpack.js)
    const late0 = opts && opts.later, large = opts && opts.large || Infinity;
    const waits = function (o, t) { if (!late0 || !t || !t.isTexture || t.isRenderTargetTexture || UP.done.has(t)) return false; const im = t._cbzLazyW > 0 ? null : t.image; if (!((t._cbzLazyW > 0 ? t._cbzLazyW * t._cbzLazyH : im ? im.width * im.height : 0) * 4 > large)) return false; if (late0[late0.length - 1] !== o) late0.push(o); return true; };
    const takeT = function (t) { if (t && t.isTexture && !t.isRenderTargetTexture && !seenT.has(t) && !UP.done.has(t)) { seenT.add(t); UP.done.add(t); texs.push(t); } };
    while (stack.length) {
      const o = stack.pop();
      if (o !== root && !o.visible && !all) continue;
      for (let c = o.children.length - 1; c >= 0; c--) stack.push(o.children[c]);
      const g = o.geometry;
      if (g && !(opts && opts.pics) && g.isBufferGeometry && g.attributes && g.attributes.position && !g._cbzNoDraw && (shared || !g._shared) && !UP.done.has(g)) { UP.done.add(g); geos.push(g); }
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (ms) for (const m of ms) {
        if (!m) continue;
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !waits(o, t)) takeT(t); }
        // (a ShaderMaterial samples what its uniforms hold: the noise atlas
        // every explosion volume marches, a glare's gradient)
        const U = m.uniforms;
        if (U) for (const k in U) { const u = U[k]; if (u) takeT(u.value); }
      }
      if ((++walked & 1023) === 1023 && late()) yield 0;
    }
    upAsk();
    for (const t0 = performance.now(); geos.length && !CBZ.hurry && !upLinked() && performance.now() - t0 < 15000;) yield 0;
    let sent = 0, total = 0;
    const draw = function (list) {
      while (U.pool.length < list.length) {
        const m = new THREE.Mesh(undefined, U.mat);
        m.frustumCulled = false; m.matrixAutoUpdate = false;
        U.pool.push(m); U.scene.add(m);
      }
      for (let i = 0; i < U.pool.length; i++) { const m = U.pool[i]; m.visible = i < list.length; if (i < list.length) m.geometry = list[i]; }
      // (an empty draw range: three files the buffers and the index, then
      // finds nothing to draw; the stand-ins cost no vertex work at all)
      const counts = list.map(function (g) { const c = g.drawRange.count; g.drawRange.count = 0; return c; });
      const prev = r.getRenderTarget(), ac = r.autoClear, sm = r.shadowMap ? r.shadowMap.autoUpdate : false;
      try {
        r.autoClear = false;
        if (r.shadowMap) r.shadowMap.autoUpdate = false;
        r.setRenderTarget(U.rt);
        r.render(U.scene, U.cam);
      } catch (e) { /* a geometry three cannot draw: it uploads on its own first draw, as before */ }
      finally {
        r.setRenderTarget(prev); r.autoClear = ac;
        if (r.shadowMap) r.shadowMap.autoUpdate = sm;
        for (let i = 0; i < list.length; i++) list[i].drawRange.count = counts[i];
        // (the stand-ins let go: a disposed island's buffers are not kept alive here)
        for (let i = 0; i < U.pool.length; i++) { U.pool[i].geometry = undefined; U.pool[i].visible = false; }
      }
    };
    let batch = [];
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      if (g.attributes.position.count < 1) continue;
      batch.push(g);
      const b = geoBytes(g);
      sent += b; total += b;
      if (batch.length >= BATCH || sent >= limit || late()) { draw(batch); batch = []; if (sent >= limit || late()) { sent = 0; yield 0; } }
    }
    if (batch.length) { draw(batch); batch = []; }
    for (let i = 0; i < texs.length; i++) {
      const t = texs[i];
      if (!r.initTexture) break;
      // a lazy canvas is painted first, a pass at a time on the slice clock
      // (core/texfree.js: a generator painter yields between passes), so its
      // upload below is only the upload
      const tp = t._cbzPaintSteps && r.properties ? r.properties.get(t) : null;
      if (t._cbzPaintSteps && !(tp && tp.__webglInit && tp.__version === t.version)) {
        const pit = t._cbzPaintSteps();
        for (let s = pit.next(); !s.done; s = pit.next()) if (late() || opts && opts.pics) yield 0;
        if (opts && opts.pics) yield 0;                        // (painted; sent in the next)
      }
      try { r.initTexture(t); } catch (e) {}
      // (a lazy canvas texture, core/texfree.js, is sized by its numbers:
      // reading .image after the upload gave its canvas back PAINTS IT AGAIN,
      // which was the forecourt slab baked twice in one step and a second
      // canvas kept alive for nothing)
      const im = t._cbzLazyW > 0 ? null : t.image;
      const b = t._cbzLazyW > 0 ? t._cbzLazyW * t._cbzLazyH * 4 : im && im.width && im.height ? im.width * im.height * 4 : 65536;
      sent += b; total += b;
      if (sent >= limit || late() || opts && opts.pics) { sent = 0; yield 0; }
    }
    return total;
  };
  /* THE WHOLE ACTIVE WORLD, NOW. What the play-start prewarm above walks on
     the first playing frame (hidden FX pools, the viewmodel, jewellery, the
     ped instancing pools...) was compiled in that frame's render, a few
     dozen programs the first draw then waited for. city/mode.js calls this
     as the build starts (the pools all exist by then, so their programs link
     on the GPU while the city is built) and again once the run is spawned
     and the first streamed tick has run (peds, traffic, streamed jobs), so
     the first frame finds them linked. Already-queued materials are skipped
     (one walk of the scene graph). */
  CBZ.shaderQueueWorld = function () {
    if (!LAZY) return null;
    if (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false) return null;
    if (!CBZ.scene) return null;
    // (behind the loading card: what is shown, the sky first of all; the effect pools have time)
    if (CBZ.isMobileDevice) return queue(CBZ.scene, CBZ.bootMeter && CBZ.bootMeter.active && CBZ.bootMeter.active() ? { shown: true, limit: CARD_FLIGHT } : { depth: true, limit: 6 });
    const r = CBZ.renderer;
    return queue(CBZ.scene, { depth: true, async: !!(r && typeof r.compileAsync === "function") });
  };

  /* ====================================================================
     THE LEDGER: every program, when it was built and who asked.

     three pushes each new program onto renderer.info.programs; that push is
     the one place every build passes, whoever asked. A program is filed as
       boot  built before the first playing frame was drawn;
       warm  built during play by the walker (a stream job settling, a rig
             queued a frame early, a declared warm set), so no draw waited;
       draw  built during play by a DRAW: a miss. With SHADER_DEFER and the
             driver's parallel link the frame did not stall for it (held:
             the object was left out until the link was done); otherwise
             that frame waited for the whole link.
     Kept: the program (for "what draws with it"), the frame, the time and
     the warm set that asked. ?cfg_PROGRAM_LOG=1 also keeps who called (a
     stack per program: the tool for "why did this material compile twice").
     ==================================================================== */
  const LEDGER = { list: [], boot: 0, warm: 0, draw: 0, other: 0 };
  let pumpSet = null;             // the declared set the pump is compiling for
  let everPlayed = false;
  const KHR = (function () {
    const r = CBZ.renderer;
    try { return !!(r && r.extensions && r.extensions.has && r.extensions.has("KHR_parallel_shader_compile")); } catch (e) { return false; }
  })();
  /* "IS IT LINKED?" IS A ROUND TRIP: on an iPhone the page's words to the card go through
     another process, and a question waits for all that was said before it. Six lists here
     and every draw that is held back asked each for themselves: 10,300 questions in the
     first eighty seconds of Frontier (looks/r84), two to five a frame, most of them about
     the same few programs that take the driver a second each. Now a program is asked about
     once in four frames, whoever wants to know, and the answer serves all of them; behind
     the loading card, where nothing else is done, every frame. */
  function askSeldom(p) {
    const ask = p.isReady; if (typeof ask !== "function" || !KHR) return;
    let ok = false, at = -99, t = 0; const born = performance.now();
    p.cbzAsk = ask; p.cbzDone = false;
    p.isReady = function () {
      if (ok) return ok;
      const now = performance.now();
      if (frameNo - at < (CBZ.cardUp ? 1 : 4) && now - t < 150) return ok;      // (the clock: where no frames go by, he who waits still hears it)
      at = frameNo; t = now;
      if (!p.cbzDone && ask.call(p) !== true) return false;
      p.cbzDone = true;
      if (now - born < 6000 && driverBusy()) return false;
      return (ok = true);
    };
  }
  /* READY IS NOT THE SAME AS FREE. Whoever draws with a new program for the first time asks it what it wants to know (its
     uniforms), and that answer comes when the driver has gone through all that was said to it before, the linking of
     others too: one program that was ready had the page wait 4.2 s in Frontier, forty-seven more stood behind it
     (looks/r111/v61, frontier, 52.7 s). So in play nobody is ready while more than two are in hand; the newest of them
     says when the driver is through. Six seconds of that at most. (Behind the card everybody waits anyway.) */
  const FEW = 2; let busyAt = -1, busy = false;
  function driverBusy() {
    if (CBZ.cardUp) return false;
    if (frameNo - busyAt < 4) return busy;
    busyAt = frameNo; busy = false; let n = 0;
    for (let i = OPEN.length - 1; i >= 0 && n <= FEW; i--) if (OPEN[i].cbzDone === false && OPEN[i].program) n++;
    if (n > FEW) { const p = OPEN[OPEN.length - 1]; if (p.cbzDone === false && p.program) { try { p.cbzDone = p.cbzAsk.call(p) === true; } catch (e) { p.cbzDone = true; } busy = !p.cbzDone; } }
    return busy;
  }
  function watchPrograms() {
    const r = CBZ.renderer, arr = r && r.info && r.info.programs;
    if (!arr || arr._cbzLedger) return;
    arr._cbzLedger = true;
    const push = arr.push, stacks = !!(CBZ.CONFIG && CBZ.CONFIG.PROGRAM_LOG);
    if (stacks) CBZ.programLog = LEDGER.list;
    arr.push = function (p) {
      try {
        // (the first playing frame is the boot's: it draws complete and waits
        // for what it needs, as it always has)
        const g = CBZ.game, playing = !!(g && g.state === "playing"), inPlay = playing && playFrames > 1;
        const ph = inPlay ? (asking ? "warm" : "draw") : playing || !everPlayed ? "boot" : "other";
        if (inPlay) everPlayed = true;
        LEDGER[ph]++;
        askSeldom(p);
        OPEN.push(p);
        /* IT STAYS FOR AS LONG AS THE PAGE DOES. three takes a program down with the
           last material that wears it, and materials go with every parcel the
           streamer frees; the walker, which asks once a kind, still believed it
           was there, and the next parcel's was built by a draw. (One wearer more:
           a few hundred programs is what a run holds anyway.) */
        p.usedTimes++; p.cbzHeld = true;
        const e = { p: p, ph: ph, frame: frameNo, t: Math.round(performance.now()), set: asking && pumpSet ? pumpSet.id : "",
          held: ph === "draw" && KHR && r.cbzDeferUnlinked === true && (r.getRenderTarget() === null || r.getRenderTarget().cityOpticsMain === true) };
        if (stacks) {
          e.by = String(new Error().stack || "").split("\n").slice(2, 9)
            .map(function (l) { const m = l.match(/(src\/[^:?)]+\.js)(?:\?[^:)]*)?:(\d+)/); return m ? m[1].replace("src/", "") + ":" + m[2] : ""; })
            .filter(Boolean).filter(function (x) { return x.indexOf("vendor/") < 0; }).slice(0, 3).join(" < ");
        }
        LEDGER.list.push(e);
        if (pumpSet && asking) { pumpSet.programs++; PUMP.flight.push({ p: p, at: frameNo }); }
      } catch (e) {}
      return push.apply(this, arguments);
    };
  }
  watchPrograms();

  /* ...but not when it has been replaced: of a kind that wears the weather now (systems/weather.js) nobody will ask for the dry
     program again. It is let go of when it is linked or nobody's, and ends with the last who draws with it. */
  CBZ.letPrograms = function (gone) {
    const r = CBZ.renderer, arr = r && r.info && r.info.programs; let left = 0; if (!arr || !r.cbzLetGo) return 0;
    for (const p of arr.slice()) if (p.cbzHeld && gone(p)) { if (p.cbzLinked === true || p.usedTimes === 1) { p.cbzHeld = false; r.cbzLetGo(p); } else left++; }
    return left;
  };

  // A restored renderer owns a new program list. Discard pending GPU queries
  // before polling resumes, including tickets still held by streaming clients.
  // Their objects are intact and can acquire a fresh program on the next draw.
  CBZ.resetWarmPrograms = function () {
    for (const e of LEDGER.list) e.p.program = undefined;
    LEDGER.list.length = OPEN.length = PUMP.flight.length = PUMP.touch.length = 0;
    for (const t of TICKETS.values()) { t.ok = true; t.p = null; }
    TICKETS.clear();
    SIGS.clear();
    depthSeen.clear();
    MASK_WARM.inFlight = null;
    MASK_WARM.scene = null;
    busy = false; busyAt = frameNo - 4;
    watchPrograms();
  };
  /* What a program's key says about the object that needed it (the two flag
     words three ends its key with): the short way to tell two programs of
     one material apart in the audit. Diagnostic only. */
  const KEY_M1 = ["inst", "instColor", "instMorph", "matcap", "env", "nmObj", "nmTan", "clearcoat", "irid", "alphaTest", "vColor", "vAlpha", "uv1", "uv2", "uv3", "tangent", "aniso", "alphaHash", "batch", "disp", "batchColor", "gradient", "packedNm", "normals"];
  const KEY_M2 = ["", "fog", "flat", "", "", "skin", "morph", "morphN", "morphC", "premult", "shadows", "double", "back", "", "dither", "transmission", "sheen", "opaque", "pointUv"];
  function keyNote(p) {
    try {
      const a = String(p.cacheKey || "").split(",");
      let i = -1;
      for (let k = 0; k < a.length && k < 64; k++) if (a[k] === "highp" || a[k] === "mediump" || a[k] === "lowp") { i = k; break; }
      if (i < 0) return "raw";
      const m1 = +a[i + 53], m2 = +a[i + 54], out = [];
      for (let b = 0; b < KEY_M1.length; b++) if (m1 & (1 << b)) out.push(KEY_M1[b]);
      for (let b = 0; b < KEY_M2.length; b++) if (KEY_M2[b] && (m2 & (1 << b))) out.push(KEY_M2[b]);
      return out.join("+") + " L" + a[i + 35] + a[i + 36] + a[i + 37] + a[i + 39] + (a[i + 49] === "0" ? " noTone" : "");
    } catch (e) { return "?"; }
  }

  /* ====================================================================
     THE DECLARED WARM SETS (job 3 in the header): the pump.

     One step a frame, every number bounded, nothing waited for:
       poll   every program in flight is asked (without blocking) whether
              the driver has linked it; never more than `flight` of them;
       touch  a linked program is asked for its uniforms and attributes, the
              question its first draw would otherwise ask (free on a linked
              program in Chrome; a round trip per uniform on WebKit), at most
              `touch` a frame;
       issue  the current set's next `issue` programs are handed to the
              walker, as long as fewer than `flight` are still linking;
       send   when the set has nothing left to issue, its geometry and
              textures go up in slices of `bytes` (CBZ.uploadSteps);
       draw   then one of each of its kinds is drawn, unseen, one a frame;
       make   with no set in hand, the next ready set's make() is called:
              one a frame, never in a frame that issued.
     A frame that ran long (dt over 50 ms: the streamer or a builder is busy)
     only polls and touches; every fourth such frame works anyway, so a
     device that is always slow still finishes.

     Without KHR_parallel_shader_compile the driver cannot be asked: a
     program counts as linked `wait` frames after it was issued, one is
     issued every `every` frames, and the touch then costs what is left of
     its link, off the frame that needed it. */
  if (CBZ.CONFIG) {
    if (CBZ.CONFIG.SHADER_WARM == null) CBZ.CONFIG.SHADER_WARM = true;
    if (CBZ.CONFIG.SHADER_DEFER == null) CBZ.CONFIG.SHADER_DEFER = true;
  }
  const PUMP = {
    sets: [], byId: new Map(), dupes: [], adopted: 0,
    cur: null, flight: [], touch: [], slowRun: 0, drawWait: 0, startAt: -1, lastIssue: -99, lit: false,
    cost: { make: 0, compile: 0, poll: 0, touch: 0, upload: 0, frames: 0, steps: 0 },
    peak: { issue: 0, flight: 0, touch: 0, make: 0 },
  };
  function pumpLimits() {
    const mobile = !!CBZ.isMobileDevice;
    if (CBZ.net && CBZ.net.active) {
      return KHR
        ? { issue: 1, flight: mobile ? 2 : 4, touch: 1, every: 1, wait: 0, bytes: mobile ? 256e3 : 512e3 }
        : { issue: 1, flight: 2, touch: 1, every: mobile ? 4 : 2, wait: 45, bytes: mobile ? 256e3 : 512e3 };
    }
    return KHR
      ? { issue: mobile ? 2 : 4, flight: mobile ? 4 : 8, touch: mobile ? 2 : 2, every: 1, wait: 0, bytes: mobile ? 1e6 : 4e6 }
      : { issue: 1, flight: 4, touch: 1, every: mobile ? 4 : 2, wait: 45, bytes: mobile ? 1e6 : 4e6 };
  }
  CBZ.shaderWarmLimits = pumpLimits;
  const START_FRAMES = 10;        // playing frames between the world's own prewarm and the first set
  function adoptSets() {
    const list = CBZ.warmSets;
    if (!list || PUMP.adopted >= list.length) return;
    for (; PUMP.adopted < list.length; PUMP.adopted++) {
      const d = list[PUMP.adopted];
      if (!d || !d.id || typeof d.make !== "function") continue;
      if (PUMP.byId.has(d.id)) { PUMP.dupes.push(d.id); continue; }   // one owner per effect
      const s = { id: String(d.id), def: d, order: d.order == null ? 50 : +d.order, seq: PUMP.sets.length,
        state: "wait", objs: null, objects: 0, reps: 0, programs: 0, bytes: 0, liveKey: undefined, up: null,
        from: -1, to: -1, ms: { make: 0, compile: 0, upload: 0 }, error: "", checkAt: 0, runs: 0 };
      PUMP.byId.set(s.id, s);
      PUMP.sets.push(s);
    }
    PUMP.sets.sort(function (a, b) { return a.order - b.order || a.seq - b.seq; });
  }
  // a set of the first order (the cars) that is still to be linked, for ten seconds of play at most
  function carsFirst() {
    if (CBZ.cardUp || !CBZ.isMobileDevice || playFrames > 600 || (CBZ.CONFIG && CBZ.CONFIG.SHADER_WARM === false)) return false;
    adoptSets();
    for (const s of PUMP.sets) {
      if (s.order > 9) break;                                  // (they are kept in order)
      if (s.state === "compile" || s.state === "upload" || s.state === "draw" || (s.state === "wait" && s.runs === 0 && setReady(s))) return true;
    }
    return false;
  }
  function setReady(s) {
    if (s.checkAt > frameNo) return false;
    // A full mobile city can already be over the memory target before the
    // first step. Avoid constructing unrelated scenes just to warm shaders.
    // Real spawns and visible objects bypass this speculative queue entirely.
    if (CBZ.isMobileDevice && CBZ.game?.mode === "city" && CBZ.memory?.tight) {
      const p = CBZ.player;
      if (!p?._aircraft && !p?.driving && /^(unit:|airbreak|airfire|flak-tracers|launcher-skins|fort-nets|armour-plate|coolant-film|airbag|fuel-spill|crash-parts|car-flame|engine-bay)/.test(s.id)) return false;
      if (!p?._boat && !p?.swimming && /^(water-fx|sea-bottom)$/.test(s.id)) return false;
      if (CBZ.memory.tight > 1 && /^(collapse|ruins|blizzard|snowpack)$/.test(s.id)) return false;
    }
    const d = s.def;
    let ok = true;
    if (typeof d.ready === "function") { try { ok = !!d.ready(); } catch (e) { ok = false; } }
    if (!ok) s.checkAt = frameNo + 30;      // asked again half a second on, not every frame
    return ok;
  }
  // A 30 Hz phone never meets the 28 ms trial-draw threshold. Keep trial
  // draws budgeted, but let the driver link the other driving programs
  // first. Resume the exact sample cursor without rebuilding the set.
  function drivingLinks() {
    if (!KHR || CBZ.game?.mode !== "city") return null;
    for (const s of PUMP.sets) {
      if (s.order > 6) break;
      if (s.state === "wait" && !s.runs && s.def.upload === false && setReady(s)) return s;
    }
    return null;
  }
  function nextSet() {
    const link = drivingLinks();
    if (link) return link;
    for (const s of PUMP.sets) if (s.state === "draw") return s;
    for (let i = 0; i < PUMP.sets.length; i++) {
      const s = PUMP.sets[i];
      if (s.state === "wait" && s.runs === 0 && setReady(s)) return s;
    }
    for (let i = 0; i < PUMP.sets.length; i++) {
      const s = PUMP.sets[i];
      if (s.state === "done" && typeof s.def.live === "function" && s.checkAt <= frameNo) {
        // (a set that grows: the car bodies built so far, a unit file that arrived)
        let k; try { k = s.def.live(); } catch (e) { k = s.liveKey; }
        s.checkAt = frameNo + 120;
        if (k !== s.liveKey) s.state = "wait";
      }
      if (s.state === "wait" && setReady(s)) return s;
    }
    return null;
  }
  function makeSet(s) {
    const t0 = performance.now();
    let out = null;
    try {
      if (typeof s.def.live === "function") s.liveKey = s.def.live();
      out = s.def.make();
    } catch (e) { s.error = String(e && e.message || e); out = null; }
    const objs = [];
    (Array.isArray(out) ? out : out ? [out] : []).forEach(function (o) { if (o && o.isObject3D) objs.push(o); });
    s.objs = objs; s.objects = objs.length; s.runs++;
    s.from = frameNo; s.up = null;
    s.state = objs.length ? "compile" : s.error ? "error" : "done";
    if (s.state !== "compile") s.to = frameNo;
    const ms = performance.now() - t0;
    s.ms.make += ms; PUMP.cost.make += ms;
  }
  /* AND DRAWN ONCE (LINKED IS NOT DRAWN, above): of each kind in a set one corner, three times the same, with the thing's own
     material and the same kinds of numbers a corner, behind the lens: nothing of it can be seen, nothing is sent up for it,
     and the pipeline is there when the thing is. Not what still has a picture to send: that would be its cost now. */
  const MINI = new Map(); let miniG = null;
  function miniGeo(g) {
    const A = g.attributes, inst = !!g.isInstancedBufferGeometry; let k = inst ? "i" : "";
    for (const n in A) { const a = A[n]; if (a.isInterleavedBufferAttribute || !a.itemSize) return null; k += "|" + n + a.itemSize + (a.normalized ? "n" : "") + (a.isInstancedBufferAttribute ? "i" : "") + (a._cbzGO || a._cbzHeld || !a.array ? "" : a.array.constructor.name); }
    let q = MINI.get(k); if (q) return q;
    q = inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    for (const n in A) { const a = A[n], T = a._cbzGO || a._cbzHeld || !a.array ? Float32Array : a.array.constructor, C = a.isInstancedBufferAttribute ? THREE.InstancedBufferAttribute : THREE.BufferAttribute; q.setAttribute(n, new C(new T(3 * a.itemSize), a.itemSize, a.normalized)); }
    if (inst) q.instanceCount = 1;
    q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); MINI.set(k, q); return q;
  }
  function picturesSent(m) {
    const P = CBZ.renderer.properties, there = function (t) { return !t || !t.isTexture || t.isRenderTargetTexture || !!P.get(t).__webglInit; };
    for (const k in m) if (!there(m[k])) return false;
    if (m.uniforms) for (const k in m.uniforms) if (m.uniforms[k] && !there(m.uniforms[k].value)) return false;
    return true;
  }
  function miniOf(o) {
    const m = o.material, g = o.geometry;
    if (!m || !m.isMaterial || m.visible === false || !g || !g.attributes || !g.attributes.position || o.isBatchedMesh || (g.morphAttributes && g.morphAttributes.position) || !picturesSent(m)) return null;
    let q = null;
    if (o.isSprite) q = new THREE.Sprite(m);
    else {
      const mg = miniGeo(g); if (!mg) return null;
      if (o.isInstancedMesh) { q = new THREE.InstancedMesh(mg, m, 1); if (o.instanceColor) q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); q.instanceMatrix.array.fill(0); }
      else if (o.isSkinnedMesh) { if (!o.skeleton) return null; q = new THREE.SkinnedMesh(mg, m); q.bind(o.skeleton, new THREE.Matrix4()); }
      else if (o.isPoints) q = new THREE.Points(mg, m); else if (o.isLineSegments) q = new THREE.LineSegments(mg, m); else if (o.isMesh) q = new THREE.Mesh(mg, m); else return null;
    }
    q.name = "drawn ahead"; q.frustumCulled = q.matrixAutoUpdate = q.castShadow = false; q.receiveShadow = o.receiveShadow; q.renderOrder = o.renderOrder; q.userData.packAll = true; q.userData.noBatch = true; q.raycast = function () {};
    return q;
  }
  // one more of them; false: all of the set have been in a picture
  function drawOne(s) {
    if (!miniG) { miniG = new THREE.Group(); miniG.name = "drawn ahead"; miniG.matrixAutoUpdate = false; miniG.userData.dynamic = true; miniG.userData.noBatch = true; }
    if (miniG.parent !== CBZ.scene) CBZ.scene.add(miniG);
    const mc = miniG.children;
    while (mc.length) { const q = mc[mc.length - 1]; miniG.remove(q); if (q.isInstancedMesh) q.dispose(); }
    if (!s.kinds) {
      s.kinds = []; s.at = 0; const had = new Set();
      for (const root of s.objs || []) root.traverse(function (o) { const m = o.material; if (!m || !m.isMaterial) return; const k = progSig(m, variantOf(o)) + "|" + m.depthTest + m.depthWrite + m.colorWrite; if (!had.has(k)) { had.add(k); s.kinds.push(o); } });
    }
    while (s.at < s.kinds.length) {
      let q = null; try { q = miniOf(s.kinds[s.at++]); } catch (e) { q = null; }
      if (!q) continue;
      const e = CBZ.camera.matrixWorld.elements; q.matrix.makeScale(0, 0, 0).setPosition(e[12] + e[8] * 3, e[13] + e[9] * 3, e[14] + e[10] * 3);
      miniG.add(q); s.drawn = (s.drawn | 0) + 1;
      return true;
    }
    s.kinds = null;
    return false;
  }
  function pumpStep(dt) {
    const r = CBZ.renderer, L = pumpLimits(), C = PUMP.cost;
    const netActive = !!(CBZ.net && CBZ.net.active);
    const budgetStart = performance.now(), budgetMs = 2.5;
    let t0 = budgetStart, n = 0, didItem = false;
    // poll: what the driver has finished
    for (let i = PUMP.flight.length - 1; i >= 0; i--) {
      const f = PUMP.flight[i];
      let done = false;
      if (!f.p.program) { PUMP.flight.splice(i, 1); continue; }      // (let go of)
      if (KHR) { try { done = f.p.isReady() === true; } catch (e) { done = true; } }
      else done = frameNo - f.at >= L.wait;
      if (done) { PUMP.flight.splice(i, 1); PUMP.touch.push(f.p); }
    }
    let t1 = performance.now(); C.poll += t1 - t0;
    if (netActive && t1 - budgetStart >= budgetMs) return;
    // touch: the first-use questions, asked of a program that is already linked
    for (n = 0; n < L.touch && PUMP.touch.length; n++) {
      const p = PUMP.touch.shift(); if (!p.program) continue;
      try { p.getUniforms(); if (p.getAttributes) p.getAttributes(); p.cbzLinked = true; } catch (e) {}
      if (netActive && performance.now() - budgetStart >= budgetMs) break;
    }
    if (n > PUMP.peak.touch) PUMP.peak.touch = n;
    t0 = performance.now(); C.touch += t0 - t1;
    if (netActive && t0 - budgetStart >= budgetMs) return;
    // a long frame is somebody else's: stay out of it (but never for ever)
    if (dt > 0.035 && ++PUMP.slowRun % 4) return;
    let s = PUMP.cur;
    if (s && s.state === "draw" && s.order <= 6 && drivingLinks()) s = PUMP.cur = null;
    if (!s) {
      s = nextSet();
      if (!s) return;
      PUMP.cur = s;
      if (s.state === "draw") return;
      makeSet(s);
      if (PUMP.peak.make < 1) PUMP.peak.make = 1;
      if (s.state !== "compile") PUMP.cur = null;
      C.steps++;
      return;                                  // (one make a frame, and never beside an issue)
    }
    if (s.state === "compile") {
      if (PUMP.flight.length >= L.flight || frameNo - PUMP.lastIssue < L.every) return;
      pumpSet = s;
      let rep = null;
      // (the frame's lights are gathered once per stretch of play, not per
      // set or per step: a program key carries their counts, lightpin holds
      // those steady, and the walk that counts them is a walk of the scene)
      const first = !PUMP.lit; PUMP.lit = true;
      try { rep = queue(s.objs, { full: first, limit: Math.min(L.issue, L.flight - PUMP.flight.length) }); }
      catch (e) { s.error = String(e && e.message || e); }
      finally { pumpSet = null; }
      const got = rep ? rep.objects | 0 : 0;
      s.reps += got;
      if (got > PUMP.peak.issue) PUMP.peak.issue = got;
      if (PUMP.flight.length > PUMP.peak.flight) PUMP.peak.flight = PUMP.flight.length;
      if (got) { PUMP.lastIssue = frameNo; didItem = true; }
      else s.state = s.def.upload === false || !CBZ.uploadSteps ? "draw" : "upload";
      t1 = performance.now(); s.ms.compile += t1 - t0; C.compile += t1 - t0; C.steps++;
    } else if (s.state === "upload") {
      // (a slice draws to a render target, which waits for a link: the rig's
      // own two programs are asked for first, and a slice goes only when the
      // driver holds nothing of ours)
      pumpSet = s;
      let asked = false;
      try { asked = upAsk(); } finally { pumpSet = null; }
      if (asked || PUMP.flight.length || PUMP.touch.length) return;
      let step = null;
      try {
        if (!s.up) s.up = CBZ.uploadSteps(s.objs, { bytes: L.bytes, all: true, shared: true });
        step = s.up.next();
      } catch (e) { s.error = String(e && e.message || e); step = { done: true, value: 0 }; }
      didItem = true;
      if (step.done) { s.bytes += step.value | 0; s.up = null; s.state = "draw"; }
      t1 = performance.now(); s.ms.upload += t1 - t0; C.upload += t1 - t0; C.steps++;
    }
    if (s.state === "draw") {
      if (netActive && (didItem || performance.now() - budgetStart >= budgetMs)) return;
      const drawDtCap = netActive ? 0.020 : 0.028;
      if (PUMP.flight.length || PUMP.touch.length || dt > drawDtCap && ++PUMP.drawWait < 120) return;      // (a new pipeline costs its frame something: a quiet one)
      PUMP.drawWait = 0;
      let more = false; try { more = drawOne(s); } catch (e) { s.error = String(e && e.message || e); }
      if (!more) s.state = "done";
    }
    if (s.state === "done" || s.state === "error") {
      s.to = frameNo;
      // (a stand-in list is the set's to keep or drop: the materials stay
      // alive with their module, and with them their programs)
      if (s.def.keep !== true) s.objs = null;
      s.checkAt = frameNo + 120;
      PUMP.cur = null;
    }
  }
  /* ---- BACKGROUND PRE-LINK FOR CBZ_MASK_ACTIVE=1 CUT SURFACES -------------
     When the first crater or bomb opens a hole, groundmask.js flips
     globalThis.__cbzFragFlags |= 1. Only cut surfaces compile a masked variant,
     but a single snapshot at takeoff misses parcels built on the way
     and surfaces coming out of distance culling. Keep one queue for the
     current scene and light set. Do no GL work in the stream callback. */
  const MASK_WARM = { mode: "", scene: null, lightSig: "", list: null, i: 0, slowRun: 0,
    inFlight: null, pollTick: 0, seen: null, shapes: null, walk: null, cursor: 0 };
  function offerCutSurface(o, m, isCut) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || !o.geometry || !m) return;
    if (Array.isArray(m)) {
      for (let j = 0; j < m.length; j++) offerCutSurface(o, m[j], isCut);
      return;
    }
    if (!m.isMaterial || m.fog !== true || m.isMeshDepthMaterial || m.isMeshDistanceMaterial ||
        (m.defines && m.defines.CBZ_NOMASK !== undefined && m.defines.CBZ_NOMASK !== false) || !isCut(o, m)) return;
    const w = MASK_WARM, v = variantOf(o), last = w.shapes.get(m);
    if (last && last.v === m.version && last.bits === v) return;
    w.shapes.set(m, { v: m.version, bits: v });
    const k = progSig(m, v);
    if (w.seen.has(k)) return;
    w.seen.add(k);
    let item = o;
    if (Array.isArray(o.material)) { item = Object.create(o); item.material = m; }
    w.list.push({ obj: item, mat: m });
  }
  // The farm can arrive after impact, too late for a stream callback.
  // Reproduce biome_farmland.js's mapped, alpha-tested turf and worldmap's
  // fog treatment with a texture descriptor only. No canvas or pixels are
  // allocated and the stand-in is never rendered. Prefer the actual slab.
  function prepareFieldMask(isCut) {
    if (CBZ.frontier || !CBZ.groundSkin || !CBZ.warmStandIn) return;
    const farm = CBZ.farmlandSurface;
    if (farm?.geometry && farm.material) { offerCutSurface(farm, farm.material, isCut); return; }
    const map = new THREE.Texture();
    if (CBZ.groundLinear) CBZ.groundLinear(map);
    const mat = CBZ.groundSkin({ name: "farmland-ground", far: 420, sandY: [-9, -8],
      extra: { vertexColors: false, map, alphaTest: 0.5 } });
    if (CBZ.CONFIG?.WORLD_SURFACE_FOG !== false && CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.10);
    offerCutSurface(CBZ.warmStandIn(mat, "nu", ""), mat, isCut);
  }
  // The first pass used to visit the entire city in one playing frame.
  // Bound both the number of nodes and the time. Keep just the path down
  // the tree, so a single root with 50k children is still a small step.
  function scanCutSurfaces(cam, isCut, pilot) {
    const w = MASK_WARM;
    if (!w.walk) return;
    const stack = w.walk, until = performance.now() + 0.65;
    for (let n = 0; stack.length && n < 2048; n++) {
      if (n && (n & 127) === 0 && performance.now() >= until) return;
      const at = stack[stack.length - 1];
      if (at.i >= at.o.children.length) { stack.pop(); continue; }
      const o = at.o.children[at.i++];
      if (!o || w.hidden.has(o)) continue;
      // A fogged-out terrain slab can reappear kilometres from takeoff.
      // Do not descend into a hidden building or another game world.
      if (o.visible === false) {
        if (pilot && (o._cbzFarcullHid || o._cbzFogHid || o._cbzScopeHidden || o.userData?.worldSurface))
          offerCutSurface(o, o.material, isCut);
        continue;
      }
      if (w.lights && o.isLight && o.layers.test(cam.layers)) w.lights.push(o);
      if (o.material) offerCutSurface(o, o.material, isCut);
      if (o.children.length) stack.push({ o, i: 0 });
    }
    if (!stack.length) {
      if (!cachedLights && w.lights) cachedLights = steady(w.lights);
      w.walk = w.hidden = w.lights = null;
    }
  }
  // A culled branch can be shown again without another shaderQueue call.
  // Sample the existing main-view draw list, including the actual material
  // selected for each group. No scene walk, allocation or readback per draw.
  function sampleCutSurfaces(r, sc, isCut) {
    if (!r.renderLists?.get || (globalThis.__cbzFragFlags & 1)) return;
    const l = r.renderLists.get(sc, 0);
    if (!l) return;
    const a = l.opaque || [], b = l.transparent || [], c = l.transmissive || [];
    const total = a.length + b.length + c.length;
    let at = MASK_WARM.cursor < total ? MASK_WARM.cursor : 0;
    for (let j = 0; j < 128 && j < total; j++) {
      const it = at < a.length ? a[at] : at < a.length + b.length ? b[at - a.length] : c[at - a.length - b.length];
      if (it && it.object) offerCutSurface(it.object, it.material, isCut);
      if (++at >= total) at = 0;
    }
    MASK_WARM.cursor = at;
  }
  function maskWarmStep(dt, pilot) {
    if (!LAZY || CBZ.cardUp) return;
    // A city pilot can open the first crater while ordinary warm sets
    // are still running. Busy 30 fps rooms may never see a 25 ms frame.
    // Keep just one extra link in flight and never wait on its uniforms.
    if (!pilot && (playFrames < 180 || PUMP.cur || OPEN.length > 0 || dt >= 0.025)) return;
    const isCut = globalThis.__cbzIsCutSurface;
    if (typeof isCut !== "function") return;
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera, g = CBZ.game;
    if (!r || !r.isWebGLRenderer || !sc || !sc.fog || !cam || !g || g.state !== "playing") return;
    const netActive = !!(CBZ.net && CBZ.net.active);
    if (!pilot && !MASK_WARM.inFlight && netActive && ++MASK_WARM.slowRun % 4) return;
    const mode = g.mode || "?";
    const reset = MASK_WARM.scene !== sc || MASK_WARM.mode !== mode || MASK_WARM.lightSig !== lightSig;
    if (reset) {
      // A cold renderer needs lights too. Gather them on the same bounded
      // walk instead of traversing the whole scene in the next frame.
      if (!cachedLights && CBZ.lightPinApply) { try { CBZ.lightPinApply(); } catch (e) {} }
      Object.assign(MASK_WARM, { mode, scene: sc, lightSig, list: [], i: 0, cursor: 0, field: false, lights: cachedLights ? null : [],
        seen: new Set(), shapes: new WeakMap(), walk: [{ o: sc, i: 0 }], hidden: hiddenRoots() });
    }
    if (pilot) {
      sampleCutSurfaces(r, sc, isCut);
      if (!MASK_WARM.field) { MASK_WARM.field = true; prepareFieldMask(isCut); }
    }
    scanCutSurfaces(cam, isCut, pilot);
    if (reset || !cachedLights) return;
    if (MASK_WARM.inFlight) {
      if (((++MASK_WARM.pollTick) & (pilot ? 1 : 3)) !== 0) return;
      const p = MASK_WARM.inFlight;
      let ready = !p.program || p.cbzLinked === true;
      if (!ready) { try { ready = !p.isReady || p.isReady() === true; } catch (e) { ready = true; } }
      if (!ready) return;
      MASK_WARM.inFlight = null;
      // Give the driver's normal draw queue a frame between shader links,
      // even in a chase. A completion poll and a fresh compile can contend.
      return;
    }
    if (MASK_WARM.i >= MASK_WARM.list.length) return;
    const entry = MASK_WARM.list[MASK_WARM.i];
    MASK_WARM.list[MASK_WARM.i++] = null;   // don't retain a parked parcel through a representative
    if (!entry || !entry.obj || !entry.mat) return;
    const mm = entry.mat;
    const mp = r.properties && r.properties.get ? r.properties.get(mm) : null;
    const prevProg = mp ? mp.currentProgram : undefined;
    const prevFFProp = mp ? mp._cbzFF : undefined;
    const prevUL = mp ? mp.uniformsList : undefined;
    const prevULV = mp ? mp._cbzULV : undefined;
    const prevUnif = mp ? mp.uniforms : undefined;
    const prevFog = mp ? mp.fog : undefined;
    const prevEnv = mp ? mp.environment : undefined;
    const prevEnvMap = mp ? mp.envMap : undefined;
    const prevEnvRot = mp ? mp.envMapRotation : undefined;
    const prevLightsV = mp ? mp.lightsStateVersion : undefined;
    const prevFF = globalThis.__cbzFragFlags | 0;
    globalThis.__cbzFragFlags = prevFF | 1;
    asking++;
    try {
      STAND_IN.fog = sc.fog; STAND_IN.environment = sc.environment; STAND_IN.background = sc.background;
      STAND_IN._lights = cachedLights; STAND_IN._objs = [entry.obj];
      compileFrom(r, cam, STAND_IN._objs, {});
      const newProg = mp ? mp.currentProgram : null;
      if (newProg && newProg !== prevProg && newProg.program && newProg.cbzLinked !== true) {
        MASK_WARM.inFlight = newProg;
        MASK_WARM.pollTick = 0;
      }
      try { const gl = r.getContext(); if (gl && gl.flush) gl.flush(); } catch (e) {}
    } finally {
      STAND_IN._lights = null; STAND_IN._objs = null;
      asking--;
      globalThis.__cbzFragFlags = prevFF;
      if (mp) {
        mp.currentProgram = prevProg;
        mp._cbzFF = prevFFProp;
        mp.uniformsList = prevUL;
        mp._cbzULV = prevULV;
        // On a never-drawn material this may be its first program.
        // Three retains that program in its cache and expects the new
        // uniform table to exist on a cache hit, even before the base
        // shader was ever used (e.g. a culled slab at first impact).
        if (prevUnif !== undefined) mp.uniforms = prevUnif;
        mp.fog = prevFog;
        mp.environment = prevEnv;
        mp.envMap = prevEnvMap;
        mp.envMapRotation = prevEnvRot;
        /* WHOSE LIGHTS HE HANGS ON goes with the number, or not at all. A program that was in the cache already gets no table of its
           own: compile() has just hung the stand-in's lights, which have no direction, into the one he is drawn with. The old number
           back on top of that said nothing had happened, and the whole land lay without sun until the next lamp was lit (a plane over
           Port Dawn, day turned to dusk at 450 m). No number: his next draw hangs him on the right ones, and compiles nothing. */
        mp.lightsStateVersion = mp.uniforms === prevUnif && prevUnif !== undefined ? -1 : prevLightsV;
      }
    }
  }
  CBZ.onAlways(1.3, function (dt) {
    const g = CBZ.game, r = CBZ.renderer, cfg = CBZ.CONFIG || {};
    const playing = !!(g && g.state === "playing");
    if (!playing) { PUMP.startAt = -1; PUMP.lit = false; if (r) r.cbzDeferUnlinked = false; return; }
    // NEVER WAIT FOR A LINK, from the third playing frame on: the first
    // frames of a run draw complete, as they always have. Behind the card from
    // the first: nobody sees what is missing, and the card stays until nothing is.
    // (CBZ.shaderDeferHold: a tool is about to photograph this frame)
    // (into a room, on a computer: behind the card a draw waits for its program. One look at everything in view costs less there than ten at what there is so far)
    if (r) r.cbzDeferUnlinked = !CBZ.graphicsFirstFrame && !(CBZ.cardUp && !CBZ.isMobileDevice && intoRoom()) && cfg.SHADER_DEFER !== false && cfg.RENDER_FRAMES !== false && (playFrames > 2 || !!CBZ.cardUp) && CBZ.shaderDeferHold !== true;
    // While the card is up, the renderer still needs to draw each new
    // program once. Four per picture made a desktop redraw the whole city
    // forty times. Keep the first draw small and batch the linked ones
    // after it. Both the link checks and the in-play budget still apply.
    if (r) {
      r.cbzFreshAll = !!CBZ.cardUp;
      const city = CBZ.cardUp === 2 && g.mode === "city" && !intoRoom();
      r.cbzFreshMax = city ? (CBZ.isMobileDevice ? 12 : 24) : CBZ.cardUp ? 4 : 2;
    }
    if (cfg.SHADER_WARM === false || cfg.RENDER_FRAMES === false || !r || typeof r.compile !== "function" || !r.isWebGLRenderer) return;
    const pilot = KHR && g.mode === "city" && CBZ.player?._aircraft &&
      !CBZ.cardUp && playFrames > 2 && cfg.AIR_MASK_WARM !== false;
    if (pilot) { try { maskWarmStep(dt, true); } catch (e) {} }
    if (warmed !== (g.mode || "?") && !carsFirst()) { PUMP.startAt = -1; return; }       // the world's own programs first
    if (CBZ.cardUp) return;                                              // (the card waits for the world and its people, not for what may happen)
    if (CBZ.isMobileDevice && CBZ.cityImpactAt != null && CBZ.now - CBZ.cityImpactAt >= 0 && CBZ.now - CBZ.cityImpactAt < 300) return;
    if (PUMP.startAt < 0) PUMP.startAt = frameNo + START_FRAMES;
    if (frameNo < PUMP.startAt) return;
    adoptSets();
    PUMP.cost.frames++;
    try { pumpStep(dt); } catch (e) { if (PUMP.cur) { PUMP.cur.error = String(e && e.message || e); PUMP.cur.state = "error"; PUMP.cur = null; } }
    if (!pilot) { try { maskWarmStep(dt, false); } catch (e) {} }
  });

  /* A STAND-IN for a set whose real objects do not exist until the effect
     fires (a fragment cut from the wall that was hit, a sprite made per
     flash): the REAL material on a one-triangle geometry that has the same
     attributes, as the same kind of object. Never added to a scene, never
     drawn. attrs: any of "n" normal, "u" uv, "c" colour, "C" colour with
     alpha, "t" tangent (position is always there). kind: "" a mesh, "i"
     instanced, "I" instanced with instance colours, "p" points, "l" line
     segments, "s" a sprite. Get the layout wrong and the program that is
     linked is not the one the effect draws with: the audit then lists the
     effect's real program as a miss, which is how a wrong guess is found. */
  const standGeo = new Map();
  CBZ.warmStandIn = function (mat, attrs, kind) {
    if (!mat) return null;
    if (kind === "s") return new THREE.Sprite(mat);
    const a = attrs || "";
    let g = standGeo.get(a);
    if (!g) {
      g = new THREE.BufferGeometry();
      const f = function (n) { return new THREE.BufferAttribute(new Float32Array(3 * n), n); };
      g.setAttribute("position", f(3));
      if (a.indexOf("n") >= 0) g.setAttribute("normal", f(3));
      if (a.indexOf("u") >= 0) g.setAttribute("uv", f(2));
      if (a.indexOf("c") >= 0) g.setAttribute("color", f(3));
      if (a.indexOf("C") >= 0) g.setAttribute("color", f(4));
      if (a.indexOf("t") >= 0) g.setAttribute("tangent", f(4));
      standGeo.set(a, g);
    }
    let o;
    if (kind === "i" || kind === "I") {
      o = new THREE.InstancedMesh(g, mat, 1);
      if (kind === "I") o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    } else if (kind === "p") o = new THREE.Points(g, mat);
    else if (kind === "l") o = new THREE.LineSegments(g, mat);
    else o = new THREE.Mesh(g, mat);
    o.frustumCulled = false;
    o.name = "warm-stand-in";
    return o;
  };

  /* THE SETS THIS FILE OWNS: the driving set (getting into a car compiled
     ~14 programs in its first frames: the car bodies' own materials drawn
     close for the first time, the instanced pool variants, the water spray
     and wake, the first fitted room). Their providers live with the modules
     that build them; this used to be a one-shot of its own (warmDrivingSet,
     ~3 s into play, skipped altogether on a phone for fear of an upload
     surge it could not cause: the walker links programs and sends nothing).
     Now they are warm sets like every other, programs only (upload:false,
     as before: a car's buffers go up when a car is really near). `live`
     makes the bodies built later count too. */
  (function declareDrivingSets() {
    const sets = CBZ.warmSets || (CBZ.warmSets = []);
    const from = function (name) { return function () { const f = CBZ[name]; return typeof f === "function" ? (f() || []).filter(Boolean) : []; }; };
    const count = function () { try { return CBZ.cityCarTemplates ? CBZ.cityCarTemplates().length : 0; } catch (e) { return 0; } };
    const city = function () { return !!(CBZ.game && CBZ.game.mode === "city"); };
    const cars = function () { return city() && count() > 0; };
    // (first of all sets: a car is before you two seconds into play, and the bodies came
    // in the third, after the wounds and the rubble)
    sets.push({ id: "car-bodies", order: 1, upload: false, ready: cars, live: count, make: from("cityCarTemplates") });
    sets.push({ id: "car-pools", order: 2, upload: false, ready: cars, live: count, make: from("carInstancesWarmObjects") });
    sets.push({ id: "water-fx", order: 60, upload: false, ready: city, make: from("waterFxWarmObjects") });
    // (and not left out where memory is short: every room draws with these half dozen programs. Left out, they were linked while he
    // stood in the door of the first shop)
    sets.push({ id: "fitout", order: 12, upload: false, ready: city, make: from("fitoutWarmObjects") });
    sets.push({ id: "phone-combat-extras", order: 62, upload: false, ready: city, make: function () {
      const mats = [
        new THREE.MeshPhysicalMaterial({ color: 0x888888, clearcoat: 0.5, roughness: 0.3 }),
        new THREE.MeshPhysicalMaterial({ color: 0xcccccc, transmission: 0.5, transparent: true, roughness: 0.1 }),
        new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6 }),
        new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false }),
        new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }),
        new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, side: THREE.DoubleSide }),
      ];
      const standIns = mats.map(function (m) {
        return CBZ.warmStandIn ? CBZ.warmStandIn(m, "nuc", "") : null;
      }).filter(Boolean);
      if (CBZ.warmStandIn) {
        const instLam = CBZ.warmStandIn(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), "nc", "I");
        const instStd = CBZ.warmStandIn(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6 }), "nc", "I");
        if (instLam) standIns.push(instLam);
        if (instStd) standIns.push(instStd);
      }
      return standIns;
    } });
  })();

  /* THE AUDIT (read only). What the coordinator reads after a scenario:
       boot / warmed / misses.length   programs by how they came to be built
       misses[]   every program a DRAW built during play: material type and
                  name, the frame and time, what its key says about the
                  object (instanced, no normals, ...), whether the frame was
                  spared (held), and an object in the scene that draws with it
       sets[]     each declared set: state, objects, programs it built,
                  bytes sent, frames it took, main-thread ms by stage
       pending    what is still to do: sets in hand or ready, sets waiting
                  on their ready() (by id), programs with the driver
       cost       the pump's whole main-thread bill, by stage
       peak       the most it ever did in one frame (the bounds, observed)
     opts.owners === false skips the scene walk; opts.all lists the warmed
     programs too. */
  CBZ.shaderWarmAudit = function (opts) {
    const r = CBZ.renderer, cfg = CBZ.CONFIG || {}, o = opts || {};
    const round = function (v) { return Math.round(v * 10) / 10; };
    const out = {
      on: cfg.SHADER_WARM !== false, khr: KHR, frame: frameNo, playFrames: playFrames,
      defer: { on: cfg.SHADER_DEFER !== false, active: !!(r && r.cbzDeferUnlinked === true), drawsHeld: r ? r.cbzDeferred | 0 : 0 },
      mask: { queued: MASK_WARM.i, total: MASK_WARM.list?.length || 0, linking: !!MASK_WARM.inFlight },
      programs: (r && r.info && r.info.programs && r.info.programs.length) || 0,
      boot: LEDGER.boot, warmed: LEDGER.warm, other: LEDGER.other,
      misses: [], sets: [], dupes: PUMP.dupes.slice(),
      pending: { sets: 0, notReady: [], flight: PUMP.flight.length, touch: PUMP.touch.length },
      limits: pumpLimits(), peak: Object.assign({}, PUMP.peak),
      cost: { frames: PUMP.cost.frames, steps: PUMP.cost.steps, makeMs: round(PUMP.cost.make), compileMs: round(PUMP.cost.compile), pollMs: round(PUMP.cost.poll),
        touchMs: round(PUMP.cost.touch), uploadMs: round(PUMP.cost.upload),
        totalMs: round(PUMP.cost.make + PUMP.cost.compile + PUMP.cost.poll + PUMP.cost.touch + PUMP.cost.upload) },
    };
    const row = function (e, i) { return { n: i, type: e.p.type || "", name: e.p.name || "", frame: e.frame, ms: e.t, key: keyNote(e.p), set: e.set || undefined, by: e.by }; };
    const missOf = new Map();
    for (let i = 0; i < LEDGER.list.length; i++) {
      const e = LEDGER.list[i];
      if (e.ph === "draw") { const m = row(e, i); m.held = !!e.held; m.owner = ""; out.misses.push(m); missOf.set(e.p, m); }
      else if (o.all && e.ph === "warm") (out.warmedList || (out.warmedList = [])).push(row(e, i));
    }
    for (let i = 0; i < PUMP.sets.length; i++) {
      const s = PUMP.sets[i];
      // (a set whose ready() still says no is not work in hand: a unit file
      // that never arrives, a mode that has no cars)
      if (s.state === "compile" || s.state === "upload" || s.state === "draw") out.pending.sets++;
      else if (s.state === "wait") {
        let rdy = true;
        if (typeof s.def.ready === "function") { try { rdy = !!s.def.ready(); } catch (e) { rdy = false; } }
        if (rdy) out.pending.sets++; else out.pending.notReady.push(s.id);
      }
      out.sets.push({ id: s.id, state: s.state, objects: s.objects, queued: s.reps, drawn: s.drawn | 0, programs: s.programs, bytes: s.bytes, frames: s.to >= 0 ? s.to - s.from : -1,
        ms: round(s.ms.make + s.ms.compile + s.ms.upload), makeMs: round(s.ms.make), error: s.error || undefined });
    }
    // who draws with a missed program: one walk of the scene, read only
    if (missOf.size && o.owners !== false && r && r.properties && CBZ.scene) {
      const path = function (ob) { const a = []; for (let k = 0; ob && k < 5; k++, ob = ob.parent) a.push((ob.name || ob.type || "?") + (ob.visible === false ? "(hidden)" : "")); return a.join(" < "); };
      let left = missOf.size;
      (function visit(ob) {
        if (!left) return;
        const m = ob.material;
        if (m) {
          const list = Array.isArray(m) ? m : [m];
          for (let k = 0; k < list.length; k++) {
            const mm = list[k];
            if (!mm || !mm.isMaterial || !r.properties.has(mm)) continue;
            const pr = r.properties.get(mm).programs;
            if (pr) pr.forEach(function (pg) { const rec = missOf.get(pg); if (rec && !rec.owner) { rec.owner = path(ob); left--; } });
          }
        }
        const c = ob.children;
        for (let k = 0; k < c.length; k++) visit(c[k]);
      })(CBZ.scene);
    }
    return out;
  };

  /* THE RATCHET. A material that was actually compiled has a non-empty
     `programs` set on its property record — so "how much of the scene never
     got warmed" stops being a guess. `unwarmed` and `badMaterials` both
     belong at 0 for the active world. `programs` is the count of unique
     SHADER PERMUTATIONS (keyed on a ~50-field tuple including light counts). */
  CBZ.fxWarmAudit = function () {
    const r = CBZ.renderer, sc = CBZ.scene;
    const out = { materials: 0, unwarmed: 0, badMaterials: 0, programs: 0, warmedMode: warmed };
    if (!r || !sc) return out;
    out.programs = (r.info && r.info.programs && r.info.programs.length) || 0;
    if (lastReport) out.badMaterials = lastReport.badMaterials;
    const hidden = hiddenRoots();
    const mats = new Set();
    (function visit(o) {
      if (hidden.has(o)) return;
      const m = o.material;
      if (m) {
        const list = Array.isArray(m) ? m : [m];
        for (let i = 0; i < list.length; i++) {
          if (!list[i]) continue;
          if (!list[i].isMaterial) { out.badMaterials++; continue; }
          mats.add(list[i]);
        }
      }
      for (let i = 0; i < o.children.length; i++) visit(o.children[i]);
    })(sc);
    mats.forEach(function (m) {
      out.materials++;
      let p = null;
      try { p = r.properties && r.properties.get(m); } catch (e) { p = null; }
      if (!p || !p.programs || !p.programs.size) out.unwarmed++;
    });
    return out;
  };
})();

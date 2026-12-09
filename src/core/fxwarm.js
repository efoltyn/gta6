/* ============================================================
   core/fxwarm.js — SHADER PROGRAMS: queue them early, use them late.

   Two jobs, one walker.

   1. PLAY-START PREWARM (the first-rocket freeze). three.js r128 compiles a
      material's GLSL program the FIRST time an object using it is drawn, and
      every combat-FX pool (muzzle flashes, tracers, rocket smoke, explosion
      bursts, fireball sprites) sits parked visible=false until the first
      shot — so their programs used to compile mid-fight, a multi-hundred-ms
      freeze on iPad. Once per mode entry, on the first playing frame, every
      material in the ACTIVE world (hidden pools included) is compiled.

   2. BUILD-TIME QUEUE (CBZ.shaderQueue). The vendored three.r128.min.js is
      patched (see its header, THREE.CBZ_LAZY_PROGRAMS) so initMaterial no
      longer asks the driver about a program the instant it links it. With
      renderer.debug.checkShaderErrors=false, compile() now issues
      compileShader/linkProgram and RETURNS; Chrome's GPU process compiles
      while the main thread keeps building the city. The city calls this
      after every landmass builder and after the batch pass, so by the first
      frame most of Gang City's ~290 programs are already linked and the
      first draw only reads them back. Same shaders, same pixels: only WHEN
      the compile happens moved (UE's PSO precaching, in 30 lines).
      Measured 2026-09-28 (tools/speed.mjs, real GPU): first frame + settle
      were 5.8 s of the city's 22 s load, 2.8 s of it getProgramParameter.

   WHAT GETS WALKED. Not `renderer.compile(scene, camera)` any more:
     • it walked the whole scene, so a CITY start compiled the hidden
       prison's and island's programs too (68 + dozens) and, with the queue
       above, would have put them AHEAD of the city's in the GPU's line;
     • it keyed nothing, so every call re-derived a program key for all
       ~160k meshes.
   The walker skips the roots of worlds the current mode is not showing,
   visits each (material, object kind) pair once per material version, and
   hands compile() a stand-in scene that carries the real fog, environment
   and lights but "contains" only the new representatives.

   ANTIFRAGILE, KEPT. `renderer.compile` looks every material up in a
   WeakMap; a mesh whose `.material` is a raw colour integer throws and used
   to abort the walk for everything after it. The walker never hands such a
   mesh to three; it counts it and says so once.

   r128 NOTE: `compileAsync` / KHR_parallel_shader_compile do not exist here
   (r158+). Without the vendor patch this file still works: compile() just
   blocks, exactly as it always did, and the build-time queue stays off
   (blocking there would only move the wait, not hide it).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const LAZY = !!THREE.CBZ_LAZY_PROGRAMS;

  let warmed = "";                 // mode we last compiled for ("" = never)
  let warmMobileKey = "", warmMobileFrames = 0;
  CBZ.onAlways(1.2, function () {
    const g = CBZ.game;
    if (!g || g.state !== "playing") return;
    const key = g.mode || "?";
    if (key === warmed) return;
    /* A PAGE THAT IS NOT DRAWING HAS NOTHING TO PRE-COMPILE (?cfg_RENDER_FRAMES=0,
       tools only): every program would be dead work, minutes of it on a
       software rasterizer. */
    if (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false) { warmed = key; return; }
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera;
    if (!r || typeof r.compile !== "function" || !sc || !cam) { warmed = key; return; }
    // On mobile, throttle play-start shader prewarm to 6 programs/frame so
    // Frame 1 never triggers a synchronous full-scene Metal pipeline spike.
    if (CBZ.isMobileDevice) {
      if (warmMobileKey !== key) { warmMobileKey = key; warmMobileFrames = 0; }
      const rep = queue(sc, { depth: true, limit: 6 });
      lastReport = rep;
      if (!rep || (!rep.objects && !rep.depth) || ++warmMobileFrames > 120) {
        warmed = key; warmMobileFrames = 0;
      }
      return;
    }
    warmed = key;                  // one attempt per mode entry, success or not
    lastReport = queue(sc, { depth: true, async: typeof r.compileAsync === "function" });
  });

  // ---- the walker ---------------------------------------------------------
  // material -> { v: material.version, l: light signature, f: bitmask of
  // object kinds queued }. A program key carries the light COUNTS, so a
  // material queued under a different light set is queued again.
  const seen = new WeakMap();
  let lightSig = "";
  function kindBits(o) {
    return (o.isInstancedMesh ? 1 : 0) | (o.isSkinnedMesh ? 2 : 0) | (o.isPoints ? 4 : 0) |
      (o.isLine ? 8 : 0) | (o.isSprite ? 16 : 0) |
      (o.geometry && o.geometry.morphAttributes && o.geometry.morphAttributes.position ? 32 : 0) |
      (o.isInstancedMesh && o.instanceColor ? 64 : 0);   // instancingColor is its own program
  }
  /* ONE REPRESENTATIVE PER PROGRAM, NOT PER MATERIAL. The city has ~17k
     materials (a colour each) behind a few hundred programs, and compile()
     builds the renderer's per-material state (uniforms, properties) for every
     one it is handed, drawn or not: the hidden LOS originals the batch pass
     keeps were most of them, ~27 MB of heap and a good share of the build's
     compile time. A material whose program-shaping signature was already
     compiled under this light set is skipped; the renderer makes its own
     small state the first time it is really drawn (the program exists). The
     signature is the fields that pick an r128 program (type, maps and their
     encodings, vertex colours, fog, side, blending, alpha test / alpha hash
     (pedinstance.js's fade-in variants differ from their base by that alone), flat shading,
     defines, a custom cache key / onBeforeCompile). */
  const sigSeen = new Set();
  let sigLight = null;
  function texSig(t) { return t ? "T" + (t.colorSpace || "") + (t.isCubeTexture ? "c" : "") + (t.mapping | 0) : "-"; }
  function progSig(m, bits) {
    let k = m.type + "|" + bits + "|" + (m.vertexColors ? 1 : 0) + (m.fog ? 1 : 0) + (m.flatShading ? 1 : 0) + (m.transparent ? 1 : 0) +
      (m.alphaTest > 0 ? 1 : 0) + (m.alphaHash ? 1 : 0) + (m.dithering ? 1 : 0) + (m.premultipliedAlpha ? 1 : 0) + (m.toneMapped === false ? 0 : 1) +
      (m.skinning ? 1 : 0) + (m.morphTargets ? 1 : 0) + (m.morphNormals ? 1 : 0) + (m.wireframe ? 1 : 0) + "|" + m.side + "|" + m.blending + "|" + (m.precision || "") +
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
  function freshProgram(m, bits) {
    if (sigLight !== lightSig) { sigSeen.clear(); sigLight = lightSig; }
    const k = progSig(m, bits);
    if (sigSeen.has(k)) return false;
    sigSeen.add(k);
    return true;
  }
  function fresh(m, bits) {
    const s = seen.get(m);
    if (!s || s.v !== m.version || s.l !== lightSig) { seen.set(m, { v: m.version, l: lightSig, f: bits }); return true; }
    if ((s.f & bits) === bits) return false;
    s.f |= bits;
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
     its own depth material per caster (MeshDepthMaterial, RGBA packing, one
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
      d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      d.side = side;
      depthMats.set(mk, d);
    }
    return d;
  }
  // `lights` are the frame's pinned lights: the shadow pass draws with the
  // frame's light state, so its program keys carry the same counts and
  // shadowMapEnabled (true only when some light casts).
  let cachedLights = null;
  function subtreeHasLight(roots) {
    const list = Array.isArray(roots) ? roots : [roots];
    let hit = false;
    for (let i = 0; i < list.length && !hit; i++) {
      if (!list[i]) continue;
      list[i].traverse(function (o) { if (!hit && o.isLight && !o.isPointLight && !o.isSpotLight) hit = true; });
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
    const r = CBZ.renderer, sc = CBZ.scene, cam = CBZ.camera;
    const rep = { objects: 0, programsBefore: 0, programs: 0, badMaterials: 0, threw: false };
    if (!r || typeof r.compile !== "function" || !sc || !cam) return rep;
    const skip = opts && opts.skip;
    const limit = (opts && opts.limit) | 0, visOnly = !!(opts && opts.visibleOnly);
    const hidden = hiddenRoots();
    // THE LIGHT SET. A program key carries light COUNTS only, and lightpin
    // makes the point/spot counts a constant; so the per-builder calls reuse
    // the last full gather (a traverseVisible of a 160k-node scene per builder
    // was ~0.5 s of the build) unless the caller asks for a full pass or the
    // new subtree brings a light of another kind.
    let lights = cachedLights;
    if (!lights || (opts && (opts.full || opts.depth || opts.target)) || !opts || subtreeHasLight(roots)) {
      if (CBZ.lightPinApply) { try { CBZ.lightPinApply(); } catch (e) {} }   // the frame's light counts, now
      lights = [];
      sc.traverseVisible(function (o) { if (o.isLight && o.layers.test(cam.layers)) lights.push(o); });
      cachedLights = lights;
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
    function visit(o) {
      if (limit && reps.length >= limit) return;   // (the rest stay fresh for the next call)
      // (what is drawn now, and the effect pools parked hidden at the top of
      // the scene for the next shot; the rest compile at their first draw, as ever)
      if (visOnly && o.visible === false && !(o.parent === sc && (!o.children.length || /prewarm/.test(o.name || "")))) return;
      if (hidden.has(o)) return;
      if (skip && skip(o)) return;
      const m = o.material;
      if (casters && o.castShadow && o.visible !== false && (o.isMesh || o.isPoints || o.isLine) && m && m.isMaterial) {
        const d = depthVariant(o, m);
        if (d) casters.push([o, d]);
      }
      if (m) {
        const bits = kindBits(o);
        if (Array.isArray(m)) {
          let ok = true, want = false;
          for (let i = 0; i < m.length; i++) { if (!m[i] || !m[i].isMaterial) { ok = false; break; } }
          if (!ok) bad++;
          else for (let i = 0; i < m.length; i++) if (fresh(m[i], bits)) want = true;
          if (want) reps.push(o);
        } else if (!m.isMaterial) bad++;
        else if (fresh(m, bits) && freshProgram(m, bits)) reps.push(o);
      }
      const k = o.children;
      for (let i = 0; i < k.length; i++) visit(k[i]);
    }
    const list = Array.isArray(roots) ? roots : [roots || sc];
    for (let i = 0; i < list.length; i++) if (list[i]) visit(list[i]);
    rep.objects = reps.length;
    rep.badMaterials = bad;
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

  /* THE SUN'S SHADOW, SWITCHED WITHOUT A BURST (core/quality.js). Whether the
     sun casts is in EVERY program's key (numDirLightShadows, shadowMapEnabled),
     so flipping it in play recompiled every lit material in view, the explosion
     and smoke shaders and the shadow pass's depth programs in one frame: on a
     phone the auto tier goes Fastest -> Fast (shadows on) a few seconds into a
     smooth stretch, such as a flight, and that burst is a compile storm a phone
     tab does not survive. The target state's programs are compiled first, a few
     a frame, with the sun casting (or not) only for the length of each compile
     call; when nothing is left the sun really switches, and every program it
     needs is already in its material's cache. Same light, same shadow, about a
     second later. */
  let flip = null;
  CBZ.shadowFlipWarm = function (sun, want) {
    if (!sun) return false;
    if (!LAZY || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) { sun.castShadow = want; return true; }
    flip = { sun: sun, want: !!want, frames: 0 };
    return true;
  };
  CBZ.shadowFlipPending = function () { return flip ? flip.want : null; };
  CBZ.onAlways(1.25, function () {
    const f = flip;
    if (!f) return;
    const sun = f.sun, r = CBZ.renderer;
    if (sun.castShadow === f.want || !r) { flip = null; return; }
    const prev = sun.castShadow;
    let rep = null;
    sun.castShadow = f.want;
    try { rep = queue(CBZ.scene, { full: true, depth: f.want, limit: 6, visibleOnly: true }); }
    finally { sun.castShadow = prev; }
    // done (or given up after ~10 s of frames): switch for real
    if (!rep || (!rep.objects && !rep.depth) || ++f.frames > 600) {
      sun.castShadow = f.want;
      flip = null;
      if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true); else r.shadowMap.needsUpdate = true;
    }
  });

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
  function geoBytes(g) {
    let n = 0;
    // (a GPU-only attribute, core/batch.js gpuOnlyAttrs, is sized by its count: reading .array would read it back)
    for (const k in g.attributes) { const a = g.attributes[k]; if (!a || a.isInterleavedBufferAttribute) continue; if (a._cbzGO) n += a.count * a.itemSize * 4; else if (a.array) n += a.array.byteLength; }
    if (g.index && g.index.array) n += g.index.array.byteLength;
    return n;
  }
  CBZ.uploadSteps = function* (root, opts) {
    const r = CBZ.renderer;
    if (!r || !root || !r.render || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) return 0;
    const limit = (opts && opts.bytes) || 4e6, BATCH = 48;
    const late = CBZ.sliceLate || function () { return false; };
    const U = upRig();
    // what the root draws (the shared ones were drawn long ago)
    const geos = [], texs = [], seenT = new Set();
    const stack = [root];
    let walked = 0;
    while (stack.length) {
      const o = stack.pop();
      if (o !== root && !o.visible) continue;
      for (let c = o.children.length - 1; c >= 0; c--) stack.push(o.children[c]);
      const g = o.geometry;
      if (g && g.isBufferGeometry && g.attributes && g.attributes.position && !g._shared && !UP.done.has(g)) { UP.done.add(g); geos.push(g); }
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (ms) for (const m of ms) {
        if (!m) continue;
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture && !seenT.has(t) && !UP.done.has(t)) { seenT.add(t); UP.done.add(t); texs.push(t); } }
      }
      if ((++walked & 1023) === 1023 && late()) yield 0;
    }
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
        for (let s = pit.next(); !s.done; s = pit.next()) if (late()) yield 0;
      }
      try { r.initTexture(t); } catch (e) {}
      // (a lazy canvas texture, core/texfree.js, is sized by its numbers:
      // reading .image after the upload gave its canvas back PAINTS IT AGAIN,
      // which was the forecourt slab baked twice in one step and a second
      // canvas kept alive for nothing)
      const im = t._cbzLazyW > 0 ? null : t.image;
      const b = t._cbzLazyW > 0 ? t._cbzLazyW * t._cbzLazyH * 4 : im && im.width && im.height ? im.width * im.height * 4 : 65536;
      sent += b; total += b;
      if (sent >= limit || late()) { sent = 0; yield 0; }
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
    if (CBZ.isMobileDevice) return queue(CBZ.scene, { depth: true, limit: 6 });
    const r = CBZ.renderer;
    return queue(CBZ.scene, { depth: true, async: !!(r && typeof r.compileAsync === "function") });
  };

  /* THE CAR-ENTRY SET. Getting into a car compiled ~14 programs in its first
     frames (measured: the car bodies' own materials, drawn close for the
     first time, and the water spray/wake shaders): a hitch at the worst
     moment on a phone. Once the city has settled, in idle time, the built
     car templates and the (empty) water FX are queued through the same
     non-blocking compile as everything else. */
  let drivingWarmed = false;
  CBZ.warmDrivingSet = function () {
    if (drivingWarmed || !CBZ.scene || !CBZ.renderer) return null;
    drivingWarmed = true;
    // On phones never bulk-upload all car templates + interior fitouts (~680 geos,
    // ~60 textures) 3-5 s into play: that GPU surge hits right when players open/close
    // the phone and pushes iOS Safari over the Jetsam ceiling.
    if (CBZ.deviceClass === "phone") return null;
    const objs = [];
    try { if (CBZ.cityCarTemplates) CBZ.cityCarTemplates().forEach(function (t) { if (t) objs.push(t); }); } catch (e) {}
    try { if (CBZ.waterFxWarmObjects) CBZ.waterFxWarmObjects().forEach(function (o) { objs.push(o); }); } catch (e) {}
    try { if (CBZ.fitoutWarmObjects) CBZ.fitoutWarmObjects().forEach(function (o) { objs.push(o); }); } catch (e) {}
    try { if (CBZ.carInstancesWarmObjects) CBZ.carInstancesWarmObjects().forEach(function (o) { objs.push(o); }); } catch (e) {}
    if (!objs.length) return null;
    const rep = queue(objs, { full: true });
    CBZ.drivingWarmReport = { at: Math.round(performance.now()), objs: objs.length, rep: rep };
    return rep;
  };
  (function armDrivingWarm() {
    let t = 0;
    const tick = function () {
      const g = CBZ.game;
      if (drivingWarmed) return;
      if (g && g.state === "playing" && g.mode === "city") {
        if ((t += 1) >= 6) {                            // ~3 s into play: the boot's first frames are done
          const go = function () { try { CBZ.warmDrivingSet(); } catch (e) {} };
          if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 2000 }); else go();
          return;
        }
      } else t = 0;
      setTimeout(tick, 500);
    };
    setTimeout(tick, 500);
  })();

  /* ?cfg_PROGRAM_LOG=1 — every new GL program with the light counts in its
     key and who asked for it. The tool for "why did this material compile
     twice": read CBZ.programLog after a boot. Off by default, zero cost. */
  if (CBZ.CONFIG && CBZ.CONFIG.PROGRAM_LOG && CBZ.renderer && CBZ.renderer.info && CBZ.renderer.info.programs) {
    const arr = CBZ.renderer.info.programs, push = arr.push;
    const log = CBZ.programLog = [];
    arr.push = function (p) {
      try {
        const k = String(p && p.cacheKey || "").split(",");
        const st = String(new Error().stack || "").split("\n").slice(2, 9)
          .map(function (l) { const m = l.match(/(src\/[^:?)]+\.js)(?:\?[^:)]*)?:(\d+)/); return m ? m[1].replace("src/", "") + ":" + m[2] : ""; })
          .filter(Boolean).filter(function (s) { return s.indexOf("vendor/") < 0; }).slice(0, 3).join(" < ");
        log.push({ t: Math.round(performance.now()), type: k[0], dir: +k[51], point: +k[52], spot: +k[53], inst: k[5], enc: k[4], by: st, state: CBZ.game && CBZ.game.state });
      } catch (e) {}
      return push.apply(this, arguments);
    };
  }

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

/* ============================================================
   city/mugshot.js — A PICTURE OF THE PERSON.

   OWNER (2026-08-18): "hitman mode, when the phone shows you the contract and
   tells you to kill — show you a picture. THE OUTFIT. We really built outfits,
   there's so much potential for that. And it removes a lot of the verbosity."

   That is the whole idea. The city already dresses every single body through
   ONE wardrobe (city/outfits.js casting -> city/clothes.js painted atlas), so
   a target's clothes are not decoration: they are the thing you actually scan
   a crowd for. A paragraph that says "works as a line cook, clocks in at the
   diner, shift 9-17, beds down in Riverside" is four facts you cannot see. A
   PICTURE of the man in his chef whites is one fact you can.

   THE ONE PHOTO BOOTH. This file owns no wardrobe, no casting, no palette:

     who is wearing what  -> CBZ.cityOutfitOf(ped)   (samples the LIVE rig, so
                             district wardrobes / tourist brights / a vips
                             repaint all travel — visual truth, not catalog)
     the body             -> CBZ.makeCharacter       (the same rig the world uses)
     dressing it          -> CBZ.cityRecolorRig      (painted garment + composite
                             + cap/badge/bandana, isolated per rig)
     skin / hair / style  -> read straight off the target's OWN rig
                             (ch.skinTone, hair material, userData.hairStyle)

   So the photo is not "an illustration of the outfit". It is the same rig,
   wearing the same painted cloth, lit flat and shot from the front — the
   person you are about to walk up to.

   HOW IT RENDERS: an offscreen scene + rig, drawn with charpanel.js's EXISTING
   portrait WebGLRenderer (CBZ.cityPortraitRenderer — a renderer is scene-
   agnostic, and that context is already built and prewarmed; a second one
   would cost another ~1.3s hitch and another of the browser's ~16 GL
   contexts). Only if charpanel never loaded do we build our own. The frame is
   blitted onto a 2D canvas with a backdrop, so the result is a photo card.
   NOBODY WAITS FOR IT. A new face is a body, clothes, programs to link and a
   picture to come back off the card: 732 ms in one step when a contract was
   bound (looks/tour/gc2, 24 Dec 2026). It is taken a step a frame, whoever asks:

     CBZ.cityMugshotOrder(spec, opts)  -> { ask(fn), url, canvas }
                                          the look is taken down now, the picture
                                          when somebody asks: fn(url, canvas), once,
                                          at once if it is there ("" and null: there
                                          will be none). url: a data: URL, for an
                                          <img> on the phone; canvas: draw it anywhere
     CBZ.cityMugshotCanvas(spec, opts) -> the <canvas> if it has been taken, else
                                          null (and it is being taken)

   spec: { ped }                       — the usual call: photograph this body
         { outfit, skin, hair, hairStyle, build, age, cap, shortSleeve }
                                       — or describe one that isn't spawned
   opts: { w, h }                      — default 168x224 (a 3:4 ID card)
         { frame: "bust" }             — head and shoulders (default "fit": crown to knee)
         { clear: true }               — nothing behind him

   AND THE SAME PICTURE WHILE THE GAME GOES ON:

     CBZ.cityMugshotSoon(spec, opts)   -> <canvas>, null (it is being taken: ask
                                          again), false (there will be none)

   Somebody nobody has met yet is a body to be built, clothes to be cut, programs
   to be linked and a picture to come back off the card: a tenth of a second and
   more in one frame (page, phone, r94: 152 ms on the television's third face).
   Here each of these has a frame of its own, one person at a time.

   CACHED by look signature, so re-rendering the same person costs nothing and
   a card that repaints every frame never touches the GPU twice.

   FLAG: CBZ.CONFIG.CITY_MUGSHOT — false makes both handles return null, which
   every caller already treats as "no photo, show the words". One-line revert.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.CITY_MUGSHOT == null) CFG.CITY_MUGSHOT = true;

  const DEF_W = 168, DEF_H = 224;                 // 3:4 — head to knee
  const CACHE_MAX = 24;

  let R = null, broken = false, renders = 0, lost = 0;
  const cache = [];                                // [{ sig, canvas, url }] — small, LRU by splice

  function try_(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }

  /* ---------------- the booth ------------------------------------------- */
  function booth() {
    if (R || broken) return R;
    if (!THREE || !CBZ.makeCharacter || typeof document === "undefined") { broken = true; return null; }
    try {
      // borrow the portrait context; stand up our own only if there isn't one
      let rend = CBZ.cityPortraitRenderer ? try_(function () { return CBZ.cityPortraitRenderer(); }, null) : null;
      let owned = false;
      if (!rend) { rend = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); rend.outputColorSpace = THREE.LinearSRGBColorSpace; owned = true; if (rend.debug) rend.debug.checkShaderErrors = false; }   // r128's default (linear) output, as it always rendered
      rend.setPixelRatio(1);
      rend.setClearColor(0x000000, 0);
      const scene = new THREE.Scene();
      // flat and friendly: the painted fabric has to READ, this is not a mood shot
      const amb = new THREE.AmbientLight(0xffffff, 0.95);
      const key = new THREE.DirectionalLight(0xffffff, 0.72); key.position.set(0.7, 1.4, 1.25);
      const rim = new THREE.DirectionalLight(0x9fc0ff, 0.34); rim.position.set(-1.0, 0.6, -0.9);
      scene.add(amb, key, rim);
      const cam = new THREE.PerspectiveCamera(26, DEF_W / DEF_H, 0.1, 40);
      R = { rend: rend, owned: owned, scene: scene, cam: cam, rig: null, bodySig: "" };
      // (a phone short of memory takes a second picture of WebGL away first. The booth is put up anew for the next face; the third time
      // there are no more photographs: every caller has words for that)
      if (owned) rend.domElement.addEventListener("webglcontextlost", function () { if (R && R.rend === rend) R = null; if (++lost > 2) broken = true; });
      return R;
    } catch (e) { broken = true; return null; }
  }

  /* ---------------- reading a real body --------------------------------- */
  function hairMesh(ch) {
    const s = ch && ch.skinSlots;
    return (s && s.hair && s.hair.length) ? s.hair[0] : null;
  }
  function hexOf(mesh, dflt) {
    const m = mesh && mesh.material;
    return (m && m.color && m.color.getHex) ? m.color.getHex() : dflt;
  }
  // the role hat this body wears (entities/headwear.js's outfit layer), as
  // "kind" or "kind:variant", or null — so the photo wears the SAME hat
  function capWorn(ch) {
    const L = ch && ch._hw && ch._hw.layers && ch._hw.layers.outfit;
    return L ? (L.variant ? L.kind + ":" + L.variant : L.kind) : null;
  }
  // a short-sleeve body paints its FOREARM with the face's tone — that is the
  // rig's own tell, so the photo doesn't put a sleeve on a bare arm.
  function shortSleeveOf(ch) {
    const s = ch && ch.skinSlots;
    if (!s || !s.armsLower || !s.armsLower.length || ch.skinTone == null) return false;
    return hexOf(s.armsLower[0], -1) === (ch.skinTone | 0);
  }

  // Resolve a spec into the complete LOOK we are about to photograph.
  function look(spec) {
    spec = spec || {};
    const p = spec.ped || null;
    const ch = spec.rig || (p && p.char) || null;
    const own = spec.playerLook && CBZ.playerLookOptions?.(spec.playerLook);
    if (own) {
      own.stature = spec.stature;
      own.physique = spec.physique;
    }
    const hm = hairMesh(ch);
    const rec = spec.outfit !== undefined ? spec.outfit
      : (p && CBZ.cityOutfitOf) ? try_(function () { return CBZ.cityOutfitOf(p); }, null)
      : null;
    const wornKind = ch ? capWorn(ch) : null;
    const wornL = wornKind && ch._hw.layers.outfit;
    const capHex = (rec && rec.capColor != null) ? rec.capColor : (wornL && wornL.color != null ? wornL.color : 0x1c1f26);
    const cap = spec.cap !== undefined ? !!spec.cap
      : (ch ? !!wornKind : !!(rec && (rec.cop || rec.cap)));
    return {
      rec: rec,
      skin: spec.skin != null ? spec.skin : (ch && ch.skinTone != null ? ch.skinTone : 0xc99b80),
      hair: spec.hair != null ? spec.hair : hexOf(hm, 0x4a3526),
      hairStyle: spec.hairStyle || (hm && hm.userData ? hm.userData.hairStyle : null) || null,
      // his own face and growth, as he was made (entities/character.js): the nose, the lips, the eyes, the beard
      own: ch && ch.look ? Object.assign({}, ch.look, ch.faceRest ? { faceId: ch.faceRest.id } : null) : own || spec.own || null,
      build: spec.build || ((p && p.gender === "f") ? "f" : "m"),
      age: spec.age !== undefined ? spec.age : (p ? p.ageYears : null),
      cap: cap, capColor: capHex, capKind: wornKind || (rec && rec.hat) || undefined,
      shortSleeve: spec.shortSleeve !== undefined ? !!spec.shortSleeve : shortSleeveOf(ch),
      // his ink (entities/tattoo.js): the booth rig wears the SUBJECT's pieces
      inkSrc: ch || null,
      inkSig: (ch && CBZ.tattoo) ? CBZ.tattoo.sigOf(ch) : "",
    };
  }

  function colorSig(c) {
    if (!c) return "-";
    return [c.legs, c.torso, c.collar, c.arms, c.shoes, c.gloss ? 1 : 0].join(".");
  }
  function bodySigOf(L) {
    const o = L.own || {};
    return [L.build, o.faceId, o.heritage, o.face, o.eye, o.beard, o.bodySeed, o.physique, o.stature, L.age == null ? "-" : Math.round(L.age), L.skin, L.hair, L.hairStyle || "-",
      L.cap ? L.capColor + (L.capKind || "") : "-", L.shortSleeve ? 1 : 0].join("|");
  }
  function lookSig(L, w, h) {
    const r = L.rec || {};
    const comp = (r.composite && Array.isArray(r.composite.items)) ? r.composite.items.join(",") : "";
    return bodySigOf(L) + "#" + [r.id || "-", colorSig(r.colors), r.gang || "-", r.cop ? 1 : 0,
      r.pattern || "-", r.style != null ? r.style : "-", comp].join("|") + "@" + w + "x" + h + "~" + (L.inkSig || "");
  }

  /* ---------------- the shot -------------------------------------------- */
  function bodyOf(L) {
    const c = Object.assign({}, L.own, { cap: null, capKind: null, badge: null }, {
      legs: 0x39414f, torso: 0x8a939c, collar: 0x8a939c, arms: 0x8a939c,
      skin: L.skin, hair: L.hair, shoes: 0x2b2b2b,
      build: L.build === "f" ? "f" : "m",
      shortSleeve: L.shortSleeve,
    });
    if (L.age != null) c.age = L.age;
    if (L.hairStyle) c.hairStyle = L.hairStyle;
    // the role hat is decided here too, so a body without an outfit record
    // (a job hat from peds.js) is photographed in the same hat kind
    if (L.cap) { c.cap = L.capColor; c.capKind = L.capKind; }
    const rig = CBZ.makeCharacter(c);
    if (CBZ.human && CBZ.human.faceMid) CBZ.human.faceMid(rig, false);      // (made among many he has a crowd's head: a photograph is of his own)
    rig.group.position.set(0, 0, 0);
    return rig;
  }
  // one at a time stands in the booth
  function putIn(B, rig, sig) {
    if (B.rig && B.rig !== rig && B.rig.group) B.scene.remove(B.rig.group);
    B.scene.add(rig.group); B.rig = rig; B.bodySig = sig;
    return rig;
  }
  function buildRig(B, L) { return putIn(B, bodyOf(L), bodySigOf(L)); }
  // DRESS THE BODY through the one wardrobe. `iso` clones the garment
  // material for this rig alone, so photographing somebody can never repaint
  // the people sharing that cached atlas out in the street.
  function wear(rig, L) {
    rig._inkFrom = L.inkSrc || null;
    if (L.rec && L.rec.colors && CBZ.cityRecolorRig) {
      try_(function () { CBZ.cityRecolorRig(rig, L.rec.colors, L.rec, { iso: true }); });
    } else if (CBZ.tattoo) CBZ.tattoo.refresh(rig);
  }

  function backdrop(cc, w, h) {
    const gr = cc.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, "#2a333d");
    gr.addColorStop(1, "#141a20");
    cc.fillStyle = gr; cc.fillRect(0, 0, w, h);
    // a faint measuring wall — this is a photo taken of someone, not a render
    cc.strokeStyle = "rgba(255,255,255,.055)"; cc.lineWidth = 1;
    for (let y = h * 0.18; y < h; y += h * 0.14) {
      cc.beginPath(); cc.moveTo(0, Math.round(y) + 0.5); cc.lineTo(w, Math.round(y) + 0.5); cc.stroke();
    }
    const vg = cc.createRadialGradient(w / 2, h * 0.45, h * 0.18, w / 2, h * 0.5, h * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,.42)");
    cc.fillStyle = vg; cc.fillRect(0, 0, w, h);
  }

  /* HOW NEAR. "fit" (as it was): the crown down to the knee, for whoever has to
     find these clothes in a crowd. "bust": head and shoulders, the picture of a
     person a television, a newspaper or a telephone shows. Measured off the head
     of the body that stands there, a child's as well as a man's.
     `clear`: no wall behind him, for whoever lays him on a picture of his own. */
  function frameOf(rig, how) {
    if (how !== "bust" || !rig.head) return null;
    rig.group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(rig.head), H = b.max.y - b.min.y;
    if (!(H > 0.05)) return null;
    return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, top: b.max.y + H * 0.42, bot: b.min.y - H * 1.12 };
  }
  function aim(B, rig, w, h, how) {
    // a calm standing 3/4 — the fit reads, the face reads, nothing is posed
    rig.group.rotation.y = -0.34;
    if (rig.neck) rig.neck.rotation.set(0, 0, 0);
    // FRAME OFF THE ACTUAL BODY, never off an assumed height. The rig is built
    // at HUMAN_SCALE and a child's is shorter again, so a hard-coded camera
    // guessed wrong and cropped the fit at the thigh. Measure, then frame the
    // crown down to just below the knee — enough leg for the trousers and the
    // silhouette to read, close enough that the face is still a face.
    const box = new THREE.Box3().setFromObject(rig.group);
    const bot = isFinite(box.min.y) ? box.min.y : 0;
    const bodyH = Math.max(0.6, (isFinite(box.max.y) ? box.max.y : 1.8) - bot);
    // The character editor compares heights at a fixed camera distance.
    const yTop = bot + (how === "body" ? 2.32 : bodyH * 1.10);
    const yBot = bot + (how === "body" ? -.06 : bodyH * 0.16);
    const near = frameOf(rig, how), y1 = near ? near.top : yTop, y0 = near ? near.bot : yBot, cx = near ? near.x : 0, cz = near ? near.z : 0;
    const cy = (y0 + y1) / 2;
    B.cam.aspect = w / h;
    B.cam.fov = near ? 17 : 26;
    // the 3/4 turn swings a shoulder toward the lens — a little pad, so the
    // near arm never clips the frame edge
    const dist = ((y1 - y0) / 2) / Math.tan((B.cam.fov * Math.PI / 180) / 2) * (near ? 1 : 1.06);
    B.cam.position.set(cx, cy, cz + dist);
    B.cam.lookAt(cx, cy, cz);
    B.cam.updateProjectionMatrix();
  }
  function card(im, w, h, clear) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const cc = canvas.getContext("2d", { willReadFrequently: true });     // (whoever lays it down paints on the processor: city/television.js pen)
    if (!cc) return null;
    if (!clear) backdrop(cc, w, h);
    cc.drawImage(im, 0, 0, w, h, 0, 0, w, h);
    return canvas;
  }

  /* ---------------- the handles ----------------------------------------- */
  function orderOf(spec, opts) {
    opts = opts || {};
    const w = Math.max(48, Math.min(512, opts.w | 0 || DEF_W));
    const h = Math.max(48, Math.min(512, opts.h | 0 || DEF_H));
    // (a horse or a greyhound: { beast: the spec CBZ.horses.make takes }. His head, and what he wears on it)
    if (spec && spec.beast) return { beast: spec.beast, w: w, h: h, clear: !!opts.clear, sig: "beast" + JSON.stringify(spec.beast) + w + "x" + h + (opts.clear ? "/clear" : "") };
    const L = look(spec), how = opts.frame || "fit", clear = !!opts.clear;
    return { L: L, w: w, h: h, how: how, clear: clear, sig: lookSig(L, w, h) + (how === "fit" ? "" : how) + (clear ? "/clear" : "") };
  }
  function kept(sig) {
    for (let i = 0; i < cache.length; i++) {
      if (cache[i].sig === sig) { const hit = cache.splice(i, 1)[0]; cache.push(hit); return hit; }
    }
    return null;
  }
  function keep(sig, canvas) {
    const e = { sig: sig, canvas: canvas, url: "" };
    cache.push(e);
    while (cache.length > CACHE_MAX) cache.shift();
    return e;
  }

  /* ---------------- one after the other, a step a frame ----------------- */
  const LINE = [], NEVER = new Map(); let turn = null, worst = 0, worstAt = 0;
  const clock = function () { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); };
  // Shader promises, image bitmaps and fences need the event loop or
  // the GPU to make progress. Never spend the rest of the card's 12 ms
  // repeatedly polling a wait that cannot finish in this turn.
  const WAIT = {};
  function* sitting(O) {
    const B = booth(); if (!B) return null; yield;
    if (O.beast) return yield* beastSits(B, O);
    const L = O.L; let rig = null;                                        // (each part that is new cut by itself: a whole man was 60 ms)
    if (CBZ.charParts) yield* CBZ.charParts(function () { rig = bodyOf(L); }); else rig = bodyOf(L); if (!rig) return null; yield;
    // (shoes, hat, cloth and hair cut one after the other; then he puts them on)
    if (L.rec && L.rec.colors && CBZ.cityDressSteps) { yield* CBZ.cityDressSteps(rig, L.rec.colors, L.rec); yield; }
    wear(rig, L); yield;
    const stand = function () { putIn(B, rig, bodySigOf(L)); aim(B, rig, O.w, O.h, O.how); };
    return yield* taken(B, O, stand);
  }
  function* beastSits(B, O) {
    const H = CBZ.horses && CBZ.horses.make(O.beast); if (!H) return null; yield;
    if (CBZ.animalMesh && !H.rig.mesh.geometry.attributes.position) return null;
    const at = { x: 0, y: 0, z: 0, heading: 0 }, p = new THREE.Vector3(), m = new THREE.Vector3();
    for (let i = 0; i < 24; i++) H.drive(1 / 30, at);
    yield;
    const stand = function () {
      putIn(B, H, "beast"); H.group.updateMatrixWorld(true);
      const r = H.rig, D = r.D, b = CBZ.beastKit.BONE.head, q = [0, 0, 0]; CBZ.beastMove.carry(r, b, D.j[b], q); r.mesh.localToWorld(p.fromArray(q)); CBZ.beastMove.carry(r, b, D.head.mouth, q); r.mesh.localToWorld(m.fromArray(q));
      // the middle of the head, three quarters on, from a little in front
      const l = p.distanceTo(m), c = B.cam; p.lerp(m, .42); p.y += l * .05; c.aspect = O.w / O.h; c.fov = 17;
      const d = l * .78 / Math.tan(8.5 * Math.PI / 180); c.position.set(p.x + d * .62, p.y + d * .1, p.z + d * .78); c.lookAt(p); c.updateProjectionMatrix();
    };
    const cv = yield* taken(B, O, stand); H.dispose(); B.rig = null; return cv;
  }
  /* (one sheet for every size of picture: each is drawn in its top left corner. Cut anew for each, the card gave all its buffers back
     and made others, and the page stood till it had) */
  function draw(B, O) {
    const c = B.rend.domElement, w = B.w = Math.max(B.w || 0, O.w), h = B.h = Math.max(B.h || 0, O.h);
    if (c.width !== w || c.height !== h) B.rend.setSize(w, h, false);
    B.rend.setViewport(0, h - O.h, O.w, O.h); B.rend.render(B.scene, B.cam); renders++; if (B.owned && CBZ.boothRests) CBZ.boothRests(B.rend);
  }
  function* taken(B, O, stand) {
    // (its programs are linked first, off this step: a horse's were not, and its first picture was 209 ms)
    if (B.rend.compileAsync) {
      stand(); let linked = false; const ok = function () { linked = true; }; B.rend.compileAsync(B.scene, B.cam).then(ok, ok); yield WAIT;
      for (const t = clock(); !linked && clock() - t < 30000;) yield WAIT;
      // (and asked for its uniforms, one program a step: the first draw asked them all, 80 ms of a beast's 134)
      for (const p of (B.rend.info.programs || []).slice()) if (p.program && !p.cbzLinked) { try { p.getUniforms(); if (p.getAttributes) p.getAttributes(); p.cbzLinked = true; } catch (e) {} yield; }
    }
    stand(); draw(B, O);
    // (the picture is fetched when the card has drawn it, not waited for)
    /* ..AND THAT IT HAS, ITS OWN FENCE SAYS. The bitmap asked for at once had the page stand till the card had come to it,
       behind whatever else it had been told: 25 ms a face in play, and seconds for the first one after somebody had joined. */
    let im = B.rend.domElement; const gl = B.owned && B.rend.getContext();
    if (gl && gl.fenceSync) {
      const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = clock(); gl.flush();
      do yield WAIT; while (gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED && clock() - t < 5000);
      gl.deleteSync(f);
    }
    if (typeof createImageBitmap === "function") {
      let got; const t = clock(); createImageBitmap(im, 0, 0, O.w, O.h).then(function (b) { got = b; }, function () { got = null; }); yield WAIT;
      while (got === undefined && clock() - t < 2000) yield WAIT;
      im = got; if (!im) { stand(); draw(B, O); im = B.rend.domElement; }
    }
    const cv = card(im, O.w, O.h, O.clear); if (im.close) im.close();
    return cv;
  }
  CBZ.cityMugshotSoon = function (spec, opts) { return CFG.CITY_MUGSHOT === false || broken ? false : soon(orderOf(spec, opts)); };
  function soon(O) {
    if (CFG.CITY_MUGSHOT === false || broken) return false;
    const hit = kept(O.sig); if (hit) return hit.canvas;
    const no = NEVER.get(O.sig); if (no != null && clock() - no < 60000) return false;
    if (!(turn && turn.O.sig === O.sig) && !LINE.some(function (q) { return q.sig === O.sig; })) { LINE.push(O); if (LINE.length > 12) LINE.shift(); }
    return null;
  }
  const FOR = [];                                  // orders somebody waits for: { O, fns, url, canvas, done }
  CBZ.cityMugshotOrder = function (spec, opts) {
    const H = { O: null, fns: [], url: "", canvas: null, done: false };
    try { H.O = CFG.CITY_MUGSHOT === false || broken ? null : orderOf(spec, opts); } catch (e) { H.O = null; }
    H.ask = function (fn) {
      if (H.done || !H.O) { if (fn) fn(H.url, H.canvas); return H; }
      if (fn) H.fns.push(fn); if (FOR.indexOf(H) < 0) FOR.push(H);
      return H;
    };
    return H;
  };
  function served(H) { H.done = true; for (const f of H.fns.splice(0)) try { f(H.url, H.canvas); } catch (e) { if (window.console) console.warn("[mugshot]", e); } }
  function serve() {
    for (let i = FOR.length - 1; i >= 0; i--) {
      const H = FOR[i], c = soon(H.O); if (c === null) continue;
      FOR.splice(i, 1); H.canvas = c || null; if (!c) { served(H); continue; }
      const e = kept(H.O.sig);
      if (e.url) { H.url = e.url; served(H); continue; }
      // (its letters are written elsewhere, not in this step: toDataURL was 27 ms)
      const end = function (u) { e.url = H.url = u || ""; served(H); };
      if (!c.toBlob || typeof FileReader === "undefined") { end(try_(function () { return c.toDataURL("image/png"); }, "")); continue; }
      c.toBlob(function (b) { if (!b) { end(""); return; } const r = new FileReader(); r.onload = function () { end(String(r.result)); }; r.onerror = function () { end(""); }; r.readAsDataURL(b); }, "image/png");
    }
  }
  // (behind the card there is time: whoever is on a television in sight as it goes has had his picture taken)
  function step() { if (FOR.length) serve(); const t0 = clock(); do { if (one() === WAIT) break; } while (CBZ.cardUp && (turn || LINE.length) && clock() - t0 < 12); }
  function one() {
    if (!turn) { if (!LINE.length) return; const O = LINE.shift(); turn = { O: O, it: sitting(O) }; }
    const t = clock(); let q; try { q = turn.it.next(); } catch (e) { q = { done: true, value: null }; if (window.console) console.warn("[mugshot]", e); }
    turn.n = (turn.n || 0) + 1; if (clock() - t > worst) { worst = clock() - t; worstAt = turn.n; }
    if (!q.done) return q.value;
    if (q.value) keep(turn.O.sig, q.value); else { NEVER.set(turn.O.sig, clock()); if (NEVER.size > 40) NEVER.delete(NEVER.keys().next().value); }
    turn = null;
  }
  if (CBZ.onAlways) CBZ.onAlways(97.3, step);
  /* THE BOOTH IS PUT UP BEHIND THE CARD. A second picture of WebGL is a fifth of a second to open, and the first television
     in sight asked for a face in the first step he saw. With one sitting its programs are linked too. */
  if (CBZ.beforePlay) CBZ.beforePlay(function () {
    if (CFG.CITY_MUGSHOT === false || !CBZ.game || CBZ.game.mode !== "city" || !booth()) return;
    if (!turn && !LINE.length && !FOR.length && !renders) CBZ.cityMugshotSoon({}, { w: 220, h: 260, frame: "bust", clear: true });
  }, true);

  CBZ.cityMugshotCanvas = function (spec, opts) { return CBZ.cityMugshotSoon(spec, opts) || null; };
  // what is this body wearing, in words — the caption under the picture.
  CBZ.cityMugshotWearing = function (spec) {
    const rec = (spec && spec.outfit) || ((spec && spec.ped && CBZ.cityOutfitOf)
      ? try_(function () { return CBZ.cityOutfitOf(spec.ped); }, null) : null);
    if (!rec) return null;
    // an outfit with no name of its own is told by what one sees: the colour and the thing
    if (rec.swiped || rec.id === "civvies" || !rec.name || /street clothes|custom fit/i.test(rec.name)) {
      const t = rec.colors && rec.colors.torso;
      return t != null ? colourWord(t) + " " + (rec.id === "hoodie" ? "hoodie" : "shirt") : "street clothes";
    }
    return rec.name || null;
  };
  // a plain name for a colour: white, black, grey, red, orange, yellow, green, blue, purple, pink, brown
  function colourWord(h) {
    const r = (h >> 16) & 255, g2 = (h >> 8) & 255, b = h & 255, mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), l = (mx + mn) / 510, d = mx - mn;
    if (l > 0.88) return "white"; if (l < 0.16) return "black";
    if (d < 30) return l > 0.64 ? "white" : l < 0.3 ? "black" : "grey";      // (a white shirt is dyed 0xb4 to 0xe0 here, and light in the sun)
    let hu = mx === r ? ((g2 - b) / d + 6) % 6 : mx === g2 ? (b - r) / d + 2 : (r - g2) / d + 4; hu *= 60;
    if (hu < 15 || hu >= 345) return l > 0.7 ? "pink" : "red";
    if (hu < 45) return mx / 255 < 0.62 || l < 0.4 ? "brown" : "orange";
    if (hu < 70) return mx / 255 < 0.55 ? "brown" : "yellow";
    if (hu < 165) return "green"; if (hu < 260) return "blue"; if (hu < 300) return "purple";
    return l > 0.65 ? "pink" : "red";
  }

  CBZ.cityMugshotAudit = function (anew) {
    if (anew) worst = worstAt = 0;
    return {
      enabled: CFG.CITY_MUGSHOT !== false, booth: !!R, broken: broken,
      sharedContext: !!(R && !R.owned),          // 1 = borrowing charpanel's renderer (the goal)
      cached: cache.length, renders: renders, waiting: LINE.length + (turn ? 1 : 0), msStep: +worst.toFixed(1), step: worstAt,
    };
  };
})();

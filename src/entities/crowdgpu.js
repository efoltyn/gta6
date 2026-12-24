/* ============================================================
   entities/crowdgpu.js — THE REAL CROWD. Every person past the nearest few
   full rigs is the SAME human (CBZ.human), GPU-instanced, animated on the GPU
   from a baked bone texture. No stand-in bodies anywhere.

   OWNER (2026-10-08): "Why do you have to make fake bodies? There must be a
   better way. Look online how people make crowds."

   HOW REAL GAMES DO IT, AND WHAT THIS FILE TAKES FROM THEM
     Total War / Planet Coaster / Unity's GPU Animation Instancing / three.js
     crowd demos (three-vat, the bone-texture "SkinnedInstances" pattern,
     NVIDIA GPU Gems 3 ch.2 "Animated Crowd Rendering"): bake the character's
     animation into a TEXTURE once, draw every member as one instance of the
     real mesh, and let the vertex shader look its pose up by (clip, frame).
     Variation is per-instance data (clip, time offset, speed, palette
     indices), never a different model. Far away the same character is drawn
     as a multi-angle IMPOSTOR rendered FROM that mesh at bake time (Assassin's
     Creed Unity's bulk LODs, Total War's sprite tier). So:

   THE BODY. Our rig (entities/character.js) is RIGID-SEGMENTED: ~33 meshes,
   each parented to a joint. That is the cheapest case of GPU skinning —
   every vertex has exactly one "bone", its own mesh. BAKE: build one real rig
   per body (male / female), run the real animChar + the shared pose registry
   (entities/poses.js) through every clip, and record each mesh's matrix
   (relative to the rig root) per frame into a float texture (3 RGBA texels
   per mesh per frame). MERGE: every visible mesh of the rig into ONE
   geometry carrying `aPart` = (bone index, palette slot). The vertex shader
   fetches the two bracketing frames, blends, transforms, then places the
   instance. One draw call per (body, LOD) for any number of people.

   THE LOOK. Palette slots: skin, shirt, trousers, hair, shoes, forearm
   (sleeve or bare skin), fixed (eye line, soles), lips (from the skin). Each
   instance carries six PALETTE INDICES into one 256-colour palette texture,
   so a person keeps their clothes at every distance and when promoted to a
   full rig (dressRig paints the rig with the same colours).

   THE LOD CHAIN (one character at every distance)
     LOD0  full rigs with the brain — owned by the caller (mob.js's near ring)
     LOD1  the rig's own mid tier: limbs/torso/hair/hands at rig lod 1, the
           rig's far face (light skull + eye line) — VAT instanced
     LOD2  the rig's far tier (setHandLod(2): 8-sided limbs, low hands, far
           hair) minus sub-pixel face features — VAT instanced
     LOD3  impostor: the LOD2 mesh rendered at bake time from 8 angles x every
           clip's key frames into a slot+shade atlas, recoloured per instance
           from the same palette; only where a person is a few pixels tall
   Distances and per-LOD instance caps are per device; the nearest people win
   the expensive tiers (counting sort by distance, no per-frame sort).

   iOS / WEBGL LIMITS. Needs vertex texture fetch with float textures
   (capabilities.floatVertexTextures); without it ok() is false and callers
   draw nothing past their rigs (never a box). Bone texture: width = bones*3
   (~105), height = bodies*frames (~430) — RGBA32F, NEAREST, ~0.7 MB. Atlas:
   16 cells x 24 px wide, frames x 48 px tall (< 4096 on every axis, a GPU
   render target, not a canvas, so the iOS canvas cap never sees it).
   Uniforms added: 6. Two shared materials for everything (mesh + impostor).

   PUBLIC  CBZ.crowdImpostorDist = function (cam) {
    const C = cam && cam.isCamera ? cam : CBZ.camera;
    const zoomK = (C && C.fov > 0 && C.fov < 50) ? Math.min(3.5, 60 / C.fov) : 1.0;
    return TIER.d2 * zoomK;
  };
  CBZ.crowdGPU = {
     ok(), bake(), clip(id) -> {id, index, n, period, radPerM, phase0},
     look({build, skin, shirt, pants, hair, shoes, sleeve}) -> look id,
     layer({name, cap, parent}) -> L: L.begin(); L.add(x,y,z,yaw,look,clip,
       phase,rate); L.commit(); L.clear(); L.dispose(),
     dressRig(ch, look), rigOpts(look), now(), audit(), layout() }
   Soldier clips (NPC War's armies): rifleIdle, rifleWalk, patrolWalk,
   rifleRun, crouchRun, proneCrawl — CBZ.crowdGPU.clip("rifleWalk").
   L.add takes (x, y, z, yaw, look, clip, phase, rate, scale, vx, vz, gear): vx/vz is
   the velocity the GPU carries the body along between cuts; gear is
   gearCode({helmet: hex, rifle: true}) for kit a host baked in with gear(fn)
   (0 = none: the bake and the look are what they always were).
   setTier({d1, d2, cap1, cap2}) moves the LOD bands live (layers rebuild).
   Clip phase is in CYCLES (0..1). rate = cycles/second animated on the GPU
   (0 = the caller drives phase every frame).
============================================================ */
(function () {
  "use strict";
  // (core/sight.js has it; the war's own pages, games/battle.html and the others, load without that file)
  function ditherGLSL() { return (window.CBZ && window.CBZ.SIGHT_DITHER_GLSL) || [
    "",
    "#ifndef CBZ_DITHER",                       // (a material may have two reasons to dissolve: its haze and its far form)
    "#define CBZ_DITHER",
    "float cbzBayer2( vec2 a ) { a = floor( a ); return fract( a.x * 0.5 + a.y * a.y * 0.75 ); }",
    "float cbzDither( vec2 p ) { return cbzBayer2( 0.5 * p ) * 0.25 + cbzBayer2( p ) + 0.03125; }",
    "#endif",
    "",
  ].join("\n"); }
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.crowdGPU) return;

  const TAU = Math.PI * 2;
  const DEVICE = CBZ.deviceClass || "desktop";
  // LOD bands (m) and instance caps per tier. The nearest people get the
  // expensive tiers; overflow falls to the next tier, never to nothing.
  // BIG CROWDS (entities/crowdstore.js holds thousands): what still scales
  // with the head count is vertex + fragment work, so the mesh tiers are kept
  // for the nearest few hundred and everyone past d2 is an impostor (two
  // triangles from the same body). The impostor tier has no cap of its own:
  // it takes the whole layer. d2 sits where a person is ~atlas-cell tall on
  // that screen (48 px), so the swap is not a visible drop.
  // TIER-3 VAT MEGA-CROWDS: raise full-3D GPU-animated bone-texture mesh tiers
  // (desktop: up to 1,420 simultaneous full-3D animated people in ~4 draw calls
  // at 0.0 ms CPU bone math; impostor tier scales seamlessly past d2 with 3.5x
  // sniper-scope zoom magnification).
  // d0: past this a near body is the light one (80 triangles to a limb, its
  // surface within a centimetre: under a pixel out there) with the same face.
  // The whole band to d1 wore the full body, 17,000 triangles a person.
  // d1 is where the FACE goes: past it a head is the blank one with two dark
  // marks for eyes, and it is under eight pixels tall there on that screen
  // (it was eleven on a phone, and he was seen to have no face).
  const TIERS = {
    desktop: { d0: 16, d1: 48, d2: 112, cap1: 220, cap2: 1200 },
    tablet: { d0: 12, d1: 42, d2: 68, cap1: 110, cap2: 360 },
    // (the thin man of a phone has his face, `thinned` below: he may stand eight metres off)
    phone: { d0: 5.5, d1: 7.5, d2: 44, cap1: 40, cap2: 140 },
  };
  const NL = 3;                          // meshes a body: near, near on a light body, far
  const TIER = TIERS[DEVICE] || TIERS.desktop;
  const BIN = 1.0, NBIN = 640;            // distance bins for the counting sort (m)

  // ---------------------------------------------------------------- the clips
  // gait clips: the real walk/run at `speed` m/s (`overlay` holds the arms in
  // a registry pose over the legs). pose clips: standing (or seated) with the
  // registry pose `pose` running through one `period`.
  const CHEER_P = TAU / 8, FIST_P = TAU / 5, SIGN_P = TAU / 1.4, FLAG_P = TAU / 2.2;
  const CLIPS = [
    { id: "idle", gait: false, period: 4.0, n: 12, imp: 2 },
    { id: "walk", gait: true, speed: 1.3, n: 24, imp: 8 },
    { id: "run", gait: true, speed: 3.6, n: 20, imp: 8 },
    { id: "cheer", gait: false, pose: "pubCheer", period: CHEER_P, n: 12, imp: 4 },
    { id: "fist", gait: false, pose: "pubFist", period: FIST_P, n: 12, imp: 4 },
    { id: "sign", gait: false, pose: "pubPlacard", period: SIGN_P, n: 12, imp: 2, grip: "l" },
    { id: "signWalk", gait: true, speed: 1.15, overlay: "pubPlacard", n: 24, imp: 8, grip: "l" },
    { id: "flag", gait: false, pose: "pubFlag", period: FLAG_P, n: 12, imp: 4, grip: "r" },
    { id: "flagWalk", gait: true, speed: 1.15, overlay: "pubFlag", n: 24, imp: 8, grip: "r" },
    { id: "sit", gait: false, sit: true, period: 4.0, n: 8, imp: 2 },
    { id: "sitCheer", gait: false, sit: true, pose: "pubCheer", period: CHEER_P, n: 12, imp: 4 },
    { id: "down", gait: false, down: true, period: 4.0, n: 4, imp: 1 },
    // the hurt: a slow shuffling walk, and a prone crawl (the gait laid face
    // down, head first along the heading)
    { id: "limp", gait: true, speed: 0.7, n: 24, imp: 8 },
    { id: "crawl", gait: true, speed: 0.8, prone: true, n: 20, imp: 8 },
    // THE STREET (city/streetlife.js): talking with the hands, on the phone,
    // a smoke outside the office, standing and walking. Appended (indices of
    // the clips above never move). `impOf`: at impostor range a gesture is
    // under a pixel, so these share the impostor frames of the clip named
    // (the atlas stays inside 4096 px on every GPU).
    { id: "talk", gait: false, pose: "talk", period: 5.6, n: 16, impOf: "idle" },
    { id: "talkWalk", gait: true, speed: 1.3, overlay: "talkWalk", n: 24, impOf: "walk" },
    { id: "phone", gait: false, pose: "phone", period: 4.0, n: 6, impOf: "idle" },
    { id: "phoneWalk", gait: true, speed: 1.3, overlay: "phoneWalk", n: 24, impOf: "walk" },
    { id: "smoke", gait: false, pose: "smoke", period: 5.2, n: 16, impOf: "idle" },
    // SOLDIERS (entities/soldier.js + gait.js): the same rig with a rifle
    // carry (`soldier` is copied onto the bake rig as its ch.soldier), the
    // planted-foot gait, a bound's low run and the prone leopard crawl laid
    // on the ground by the rig itself (not the standing walk turned over).
    // Bodies past the mesh tiers share the plain clips' impostor frames.
    { id: "rifleIdle", gait: false, period: 4.0, n: 12, impOf: "idle", soldier: { carry: "low" } },
    { id: "rifleWalk", gait: true, speed: 1.4, n: 24, impOf: "walk", soldier: { carry: "low" } },
    { id: "patrolWalk", gait: true, speed: 1.3, n: 24, impOf: "walk", soldier: { carry: "patrol" } },
    { id: "rifleRun", gait: true, speed: 4.2, n: 20, impOf: "run", soldier: { carry: "low" } },
    { id: "crouchRun", gait: true, speed: 2.6, n: 20, impOf: "run", soldier: { carry: "low", stance: "rush" } },
    { id: "proneCrawl", gait: true, speed: 0.5, n: 20, impOf: "crawl", soldier: { carry: "low", stance: "prone" } },
    // THE PROTEST (city/mob.js): a leader on a bullhorn, and someone filming.
    // `grip`: the bake measures where that fist is (per body), so the
    // instanced horn / phone is drawn IN the hand that holds it.
    { id: "bullhorn", gait: false, pose: "pubBullhorn", period: FIST_P, n: 12, impOf: "fist", grip: "r" },
    { id: "film", gait: false, pose: "film", period: 4.0, n: 6, impOf: "idle", grip: "r" },
    // TAKING COVER: crouched on the heels, hands over the head (poses.js
    // coverHead folds the legs itself); its own impostor frames, it is a
    // different shape from anyone standing or sitting
    { id: "coverHead", gait: false, pose: "coverHead", period: 4.0, n: 8, imp: 2 },
    // A SOLDIER IN A FIGHT IS NOT STANDING (NPC War's infantry core: every row
    // has a posture). Kneeling on the mark, and flat on it behind the rifle;
    // their impostors are the crouched and the crawling shapes.
    { id: "rifleKneel", gait: false, period: 4.0, n: 6, impOf: "coverHead", soldier: { carry: "high", stance: "crouch" } },
    { id: "rifleProne", gait: false, period: 4.0, n: 6, impOf: "crawl", soldier: { carry: "low", stance: "prone" } },
    // THE VELVET CLUB (city/club.js): two 128 BPM dance loops (2 beats = 0.9375 s
    // so left/right sway wraps cleanly across the loop boundary).
    { id: "dance", gait: false, pose: "dance", period: 0.9375, n: 16, impOf: "cheer" },
    { id: "danceB", gait: false, pose: "danceB", period: 0.9375, n: 16, impOf: "idle" },
    // PEOPLE WHO WAIT (poses.js STANDS): the weight on one leg and each his own way
    // with his hands; `idle` is somebody standing to attention.
    { id: "waitEasy", gait: false, stand: "easy", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitPocket", gait: false, stand: "pocket", pose: "pocket", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitPockets", gait: false, stand: "pockets", pose: "pockets", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitFolded", gait: false, stand: "folded", pose: "foldarms", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitHip", gait: false, stand: "hip", pose: "handHip", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitFront", gait: false, stand: "front", pose: "handsFront", period: 4.0, n: 4, impOf: "idle" },
    { id: "waitBack", gait: false, stand: "back", pose: "handsBack", period: 4.0, n: 4, impOf: "idle" },
  ];
  const CLIP_IX = Object.create(null);
  let ROWS = 0, IMP_ROWS = 0;
  for (let i = 0; i < CLIPS.length; i++) {
    const c = CLIPS[i];
    c.index = i; c.row0 = ROWS; ROWS += c.n;
    if (c.impOf) { const o = CLIP_IX[c.impOf]; c.imp0 = o.imp0; c.imp = o.imp; }
    else { c.imp0 = IMP_ROWS; IMP_ROWS += c.imp; }
    c.radPerM = 0; c.phase0 = 0;
    CLIP_IX[c.id] = c;
  }
  /* A GAME'S OWN CLIP. addClip({ id, n, period, once, impOf, imp, pose(ch, t) }):
     n frames over `period` seconds, each the rig as pose() leaves it, t running
     0..1 in order. `once`: it plays through and STAYS on its last frame (a man
     who has fallen lies there), so its first and last are never blended; the
     phase handed to layer.add is then how far through he is, 0..1, and a rate
     carries him on from there. imp: frames of its own in the impostor atlas,
     impOf: whose it borrows where it has none, or where the atlas would pass
     4096 pixels. Before the first bake or ok(); false after. (The same id
     again is the clip that is there.) */
  function addClip(o) {
    if (!o || !o.id || typeof o.pose !== "function") return false;
    if (CLIP_IX[o.id]) return CLIP_IX[o.id].make ? true : false;
    if (BAKE || GPU.ok) return false;
    const n = Math.max(2, o.n | 0), own = Math.max(0, o.imp | 0), from = CLIP_IX[o.impOf];
    if ((ROWS + n) * BODIES.length > 4096 || CLIPS.length > 254 || (!from && !own)) return false;
    const c = { id: o.id, gait: false, n: n, period: o.period > 0 ? +o.period : 1, once: !!o.once, make: o.pose, index: CLIPS.length, row0: ROWS, radPerM: 0, phase0: 0 };
    if (own && (IMP_ROWS + own) * CH <= 4096) { c.imp = own; c.imp0 = IMP_ROWS; IMP_ROWS += own; }
    else if (from) { c.impOf = o.impOf; c.imp = from.imp; c.imp0 = from.imp0; }
    else return false;
    ROWS += n; CLIPS.push(c); CLIP_IX[c.id] = c;
    return true;
  }
  const BODIES = [
    { build: "m", hairStyle: "short", longHair: false },
    { build: "f", hairStyle: "long", longHair: true },
  ];
  const SEAT = { cushion: 0.45, floorBelow: 0.45 };   // the seated clips' chair (arena seats read the same kit number)
  // palette slots (aPart.y)
  const S_SKIN = 0, S_SHIRT = 1, S_PANTS = 2, S_HAIR = 3, S_SHOES = 4, S_SLEEVE = 5, S_FIXED = 6, S_LIPS = 7;
  // impostor atlas cells
  const ANG = 8, CW = DEVICE === "phone" ? 16 : 24, CH = DEVICE === "phone" ? 32 : 48, FRAME_W = 1.3, FRAME_H = 2.6;

  // ---------------------------------------------------------------- palette
  const PAL_N = 256;
  const palHex = [], palIx = new Map();
  let palData = null, palTex = null, palDirty = false;
  function palIndex(hex) {
    hex = (hex | 0) & 0xffffff;
    let i = palIx.get(hex);
    if (i != null) return i;
    if (palHex.length < PAL_N) {
      i = palHex.length; palHex.push(hex); palIx.set(hex, i);
      if (palData) { palData[i * 4] = (hex >> 16) & 255; palData[i * 4 + 1] = (hex >> 8) & 255; palData[i * 4 + 2] = hex & 255; palData[i * 4 + 3] = 255; palDirty = true; }
      return i;
    }
    // full: the nearest colour already in it (never a wrong slot)
    let best = 0, bd = 1e9;
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    for (let k = 0; k < palHex.length; k++) {
      const h = palHex[k], dr = ((h >> 16) & 255) - r, dg = ((h >> 8) & 255) - g, db = (h & 255) - b, d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = k; }
    }
    palIx.set(hex, best);
    return best;
  }
  // looks: {build, skin, shirt, pants, hair, shoes, sleeve} -> id
  const LOOKS = [], LOOK_IX = new Map();
  function look(o) {
    o = o || {};
    const body = o.build === "f" ? 1 : 0;
    const skin = o.skin != null ? o.skin : 0xc68642;
    const shirt = o.shirt != null ? o.shirt : 0x444a52;
    const rec = {
      body: body, skin: skin, shirt: shirt, pants: o.pants != null ? o.pants : 0x2a3446,
      hair: o.hair != null ? o.hair : 0x2a1d16, shoes: o.shoes != null ? o.shoes : 0x2b2b2b,
      sleeve: o.sleeve != null ? o.sleeve : shirt,
    };
    const key = body + "|" + rec.skin + "|" + rec.shirt + "|" + rec.pants + "|" + rec.hair + "|" + rec.shoes + "|" + rec.sleeve;
    let id = LOOK_IX.get(key);
    if (id != null) return id;
    rec.ix = [palIndex(rec.skin), palIndex(rec.shirt), palIndex(rec.pants), palIndex(rec.hair), palIndex(rec.shoes), palIndex(rec.sleeve)];
    id = LOOKS.length; LOOKS.push(rec); LOOK_IX.set(key, id);
    return id;
  }

  // ---------------------------------------------------------------- the bake (pure: runs headless)
  let BAKE = null, BAKE_WHY = "";
  /* GEAR. gear(fn) registers fn(ch, body) to run on each bake rig right after
     it is built: it hangs the host's own kit on the rig (NPC War: the helmet
     its men.js puts on a soldier, the rifle actorweapons.js puts in his hand)
     and tags each mesh: userData.cgGear = 1 shown with a helmet, 2 shown with
     a rifle, 3 shown WITHOUT a helmet (the hair a helmet would flatten), 4
     shown with KIT (entities/combatkit.js's carrier, pouches, knee pads), 5
     shown with the SECOND rifle (two armies, two service rifles: an M4 on
     one side and an AK on the other; gearCode rifle2), and
     optionally userData.cgSlot (8 = the per-instance gear colour). Each
     instance says what it wears with gearCode({helmet: hex, rifle: true}).
     Register before the first bake; without any, the bake is what it was. */
  const GEAR = [];
  const S_GEAR = 8;
  // HAT(lookRecord) -> {k, color} | null: the hat a crowd look wears (Stick City), or {near: true, color}: the one
  // hat a host hung as class 1 (gear), and the brimmed outline on the far picture (src/frontier/street_hats.js)
  let HAT = null;
  function hatCode(id) {
    const lk = LOOKS[id]; if (!lk) return 0;
    if (lk._hat == null) { const h = HAT(lk); lk._hat = !h ? 0 : h.k > 0 ? h.k * 65536 + 256 * palIndex(h.color) : h.near ? 1 + 32 + 256 * palIndex(h.color) : 0; }
    return lk._hat;
  }
  function damp(c, t, r, dt) { return c + (t - c) * (1 - Math.exp(-r * dt)); }
  function slotOf(mesh, region) {
    const nm = mesh.name || "";
    if (nm === "lipUpper" || nm === "lipLower") return S_LIPS;
    if (nm === "armBare") return S_SLEEVE;
    if (nm === "lidUpper" || nm === "lidLower") return S_SKIN;
    switch (region) {
      case "head": case "hands": return S_SKIN;
      case "hair": return S_HAIR;
      case "torso": case "waist": case "armsUpper": return S_SHIRT;
      case "armsLower": return S_SLEEVE;
      case "pelvis": case "legsUpper": case "legsLower": return S_PANTS;
      case "shoes": return S_SHOES;
    }
    return S_FIXED;
  }
  function shown(o, root) { for (let p = o; p && p !== root.parent; p = p.parent) if (p.visible === false) return false; return true; }
  // one LOD state of the rig -> merged geometry arrays
  /* THE EYES OF A HEAD THAT HAS NO TEXTURE HERE: the white, and the dark of iris
     and pupil on the corners that look forward (character.js paints them on a
     map; this mesh has none, and one colour for the ball was a black hole). */
  const EYE_WHITE = new THREE.Color(0xe4dcd0), EYE_DARK = new THREE.Color(0x2a1d15);
  function eyeColour(P, v) {
    const x = P.getX(v), y = P.getY(v), z = P.getZ(v);
    return z / (Math.hypot(x, y, z) || 1) > 0.88 ? EYE_DARK : EYE_WHITE;
  }
  function mergeRig(ch, bones, regionOf, far) {
    const pos = [], nrm = [], col = [], part = [], idx = [];
    const skip = far ? { lipUpper: 1, lipLower: 1, lashes: 1, mouthCavity: 1, teeth: 1 } : { mouthCavity: 1, teeth: 1 };
    ch.group.updateMatrixWorld(true);
    for (let b = 0; b < bones.length; b++) {
      const m = bones[b];
      if (!shown(m, ch.group) || skip[m.name]) continue;
      const mat = m.material;
      if (!mat || Array.isArray(mat) || mat.transparent && mat.opacity < 0.9) continue;
      const region = regionOf.get(m) || null;
      if (far && region === "face" && !/^farEyes$/.test(m.name)) continue;   // the brow decal: sub-pixel out there
      let geo = m.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) continue;
      if (!geo.attributes.normal) { geo = geo.clone(); geo.computeVertexNormals(); }
      const P = geo.attributes.position, N = geo.attributes.normal, base = pos.length / 3;
      // GEAR (see gear()): a part only some people wear carries its class in
      // the slot's high bits (slot + 16 * class); the colour slot is the low bits
      const ud = m.userData || {};
      const slot = (ud.cgSlot != null ? ud.cgSlot : slotOf(m, region)) + 16 * (ud.cgGear | 0);
      let c = mat.color ? mat.color : new THREE.Color(1, 1, 1);
      // a decal's white base colour means "the texture decides": the eye line is dark
      if ((slot & 15) === S_FIXED && mat.map && c.r > 0.9 && c.g > 0.9 && c.b > 0.9) c = new THREE.Color(0x2a2220);
      // vertex-painted hardware (entities/combatkit.js's carrier and pads): its own colours
      const VC = (slot & 15) === S_FIXED && mat.vertexColors && geo.attributes.color ? geo.attributes.color : null;
      const eye = m.name === "eye";
      for (let v = 0; v < P.count; v++) {
        if (eye) c = eyeColour(P, v);
        pos.push(P.getX(v), P.getY(v), P.getZ(v));
        nrm.push(N.getX(v), N.getY(v), N.getZ(v));
        if (VC) col.push(VC.getX(v), VC.getY(v), VC.getZ(v)); else col.push(c.r, c.g, c.b);
        part.push(b, slot);
      }
      if (geo.index) { const I = geo.index; for (let k = 0; k < I.count; k++) idx.push(base + I.getX(k)); }
      else for (let k = 0; k < P.count; k++) idx.push(base + k);
    }
    return {
      position: new Float32Array(pos), normal: new Float32Array(nrm), color: new Float32Array(col),
      part: new Float32Array(part), index: (pos.length / 3) > 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
      verts: pos.length / 3, tris: idx.length / 3,
    };
  }
  /* A THIN MAN WITH A FACE. Past ten metres a man of a crowd was five thousand triangles for as long as there was allowance,
     and after that three and a half thousand with two dark marks for eyes; three hundred of them stood behind one another at
     the Mansion's gate on a phone, two million triangles for people of whom one saw a forehead. This is the light body, corner
     by corner gathered into small cells, each part as fine as it is seen (a torso five centimetres, an eye six millimetres):
     a fifth of it, and he keeps his brows, his lids, his eyes and his mouth. M = mergeRig(...), bones = the meshes it is of. */
  function thinned(M, bones, regionOf) {
    const cellOf = function (m) {
      const n = m.name || "", r = regionOf.get(m) || "";
      if (m.userData && m.userData.cgGear) return 0.018;                       // (a rifle, a helmet: thin things)
      if (n === "lashes") return 0; if (n === "eye") return 0.007; if (n === "lidUpper" || n === "lidLower") return 0.01; if (n === "lipUpper" || n === "lipLower") return 0.012;
      return r === "face" ? 0.016 : r === "head" ? 0.03 : r === "hair" ? 0.05 : r === "hands" ? 0.045 : r === "waist" ? 0.055 : r === "torso" || r === "pelvis" ? 0.085 : r === "shoes" || n === "shoe_sole" ? 0.08 : 0.055;
    };
    // (from the hips down last in the index: of whom one sees only the head and shoulders only the first part is drawn)
    const low = bones.map(function (m) { return /^(pelvis|legsUpper|legsLower|shoes)$/.test(regionOf.get(m) || "") || m.name === "shoe_sole"; }), under = [];
    const s = new THREE.Vector3(), CELL = bones.map(function (m) { const c = cellOf(m); m.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return [c, s.x, s.y, s.z]; });
    const nv = M.position.length / 3, to = new Int32Array(nv).fill(-1), at = new Map(), pos = [], nrm = [], col = [], part = [], num = [], idx = [], had = new Set();
    for (let v = 0; v < nv; v++) {
      const b = M.part[v * 2], C = CELL[b]; if (!C || !C[0]) continue; const x = M.position[v * 3], y = M.position[v * 3 + 1], z = M.position[v * 3 + 2];
      const key = b + ":" + Math.round(x * C[1] / C[0]) + ":" + Math.round(y * C[2] / C[0]) + ":" + Math.round(z * C[3] / C[0]) + ":" + (M.color[v * 3] > 0.45 ? 1 : 0); let k = at.get(key);
      if (k === undefined) { k = num.length; at.set(key, k); num.push(0); pos.push(0, 0, 0); nrm.push(0, 0, 0); col.push(M.color[v * 3], M.color[v * 3 + 1], M.color[v * 3 + 2]); part.push(b, M.part[v * 2 + 1]); }
      num[k]++; pos[k * 3] += x; pos[k * 3 + 1] += y; pos[k * 3 + 2] += z; nrm[k * 3] += M.normal[v * 3]; nrm[k * 3 + 1] += M.normal[v * 3 + 1]; nrm[k * 3 + 2] += M.normal[v * 3 + 2]; to[v] = k;
    }
    for (let k = 0; k < num.length; k++) { const n = num[k], l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; for (let i = 0; i < 3; i++) { pos[k * 3 + i] /= n; nrm[k * 3 + i] /= l; } }
    for (let i = 0; i < M.index.length; i += 3) {
      const a = to[M.index[i]], b = to[M.index[i + 1]], c = to[M.index[i + 2]]; if (a < 0 || b < 0 || c < 0 || a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), key = lo === a ? a + "," + b + "," + c : lo === b ? b + "," + c + "," + a : c + "," + a + "," + b; if (had.has(key)) continue; had.add(key); (low[M.part[M.index[i] * 2]] ? under : idx).push(a, b, c);
    }
    const upper = idx.length; for (let i = 0; i < under.length; i++) idx.push(under[i]);
    return { position: new Float32Array(pos), normal: new Float32Array(nrm), color: new Float32Array(col), part: new Float32Array(part), index: new Uint16Array(idx), verts: num.length, tris: idx.length / 3, upper: upper };
  }
  /* WHAT CHANGES A MAN'S OUTLINE FROM AFAR: a cap, a brimmed hat, a rifle on his back, a rifle in his hands. The picture of
     the far crowd has a channel nobody used: these five shapes are drawn into it at the bake, a bit each, beside the body
     that is always there, and each instance says which it wears (gearCode cap / brim / slung / held). No second draw, no
     larger picture. One convex piece a bit (it is added up), none thinner than the picture's own point of eight centimetres.
     In the space of the bone it hangs on, so it nods and leans with him. -> { position, part (bone, bit) } a corner each */
  const OUT_MIN = 0.088;
  function outline(ch, bones, reg, far) {
    const head = (reg.head || []).find(function (m) { return bones.indexOf(m) >= 0; }), chest = (reg.torso || []).find(function (m) { return bones.indexOf(m) >= 0; });
    if (!head || !chest) return null;
    ch.group.updateMatrixWorld(true);
    // the skull with its hair on, as the far body has it: its upper hand's breadth
    const v = new THREE.Vector3(), pts = [], hb = bones.indexOf(head); let top = -1e9;
    for (let k = 0; k < far.verts; k++) { const b = far.part[k * 2]; if (b !== hb && far.part[k * 2 + 1] !== S_HAIR) continue; v.fromArray(far.position, k * 3).applyMatrix4(bones[b].matrixWorld); pts.push(v.x, v.y, v.z); if (v.y > top) top = v.y; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k < pts.length; k += 3) if (pts[k + 1] > top - 0.12) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); z0 = Math.min(z0, pts[k + 2]); z1 = Math.max(z1, pts[k + 2]); }
    if (!(x1 > x0)) return null;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(0.09, Math.min(0.13, ((x1 - x0) + (z1 - z0)) / 4));
    const pos = [], part = [], I = new THREE.Matrix4();
    const add = function (geo, bone, bit) {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, b = bones.indexOf(bone); I.copy(bone.matrixWorld).invert();
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(I); pos.push(v.x, v.y, v.z); part.push(b, bit); }
    };
    add(new THREE.CylinderGeometry(r * 0.9, r + 0.015, 0.12, 10).translate(cx, top - 0.035, cz), head, 1);
    add(new THREE.CylinderGeometry(r * 0.78, r + 0.01, 0.19, 10).translate(cx, top + 0.015, cz), head, 2);
    add(new THREE.CylinderGeometry(r + 0.13, r + 0.13, OUT_MIN, 12).translate(cx, top - 0.075, cz), head, 4);
    const rod = function (a, b) { const d = b.clone().sub(a), L = d.length(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L))); return new THREE.BoxGeometry(OUT_MIN, L, OUT_MIN).applyMatrix4(m).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
    // (as city/slung.js hangs it on the same body: thirty degrees off upright, the muzzle past his right shoulder)
    const on = ch.body || ch.group, f = ch.look && ch.look.build === "f", A = on.localToWorld(new THREE.Vector3(0.32, f ? 1.08 : 1.15, -0.21)), B = on.localToWorld(new THREE.Vector3(-0.28, f ? 2.11 : 2.18, -0.21));
    add(rod(A, B), chest, 8);
    const sh = top - 0.47;
    add(rod(new THREE.Vector3(-0.17, sh, 0.17), new THREE.Vector3(0.12, sh - 0.52, 0.72)), chest, 16);
    return { position: new Float32Array(pos), part: new Float32Array(part) };
  }
  /* (a body or a clip at a time for whoever has time, `bake.steps`: config.js CBZ.steps) */
  const bake = (CBZ.steps || drained)(function* () {
    if (BAKE) return BAKE;
    if (!CBZ.human || !CBZ.human.build || !CBZ.animChar) return null;
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const POSES = CBZ.charPoses || {};
    const rigs = [];
    let maxBones = 0;
    for (let b = 0; b < BODIES.length; b++) {
      yield;
      const B = BODIES[b];
      const ch = CBZ.human.build({ build: B.build, hairStyle: B.hairStyle, longHair: B.longHair,
        skin: 0xc68642, torso: 0x8a939c, collar: 0x8a939c, arms: 0x8a939c, legs: 0x2a3446, hair: 0x2a1d16, shoes: 0x2b2b2b });
      // GEAR: a host page's own kit (NPC War's helmet and rifle) hung on the
      // bake rig, tagged with the class that shows it per instance
      for (let gi = 0; gi < GEAR.length; gi++) { try { GEAR[gi](ch, B); } catch (e) { BAKE_WHY = "gear: " + (e && e.message); } }
      // visit both tiers first so every mesh either tier draws exists, then list the bones
      if (ch.setHandLod) { ch.setHandLod(2); ch.setHandLod(1); }
      /* THE NEAR MESH HAS A FACE. It was cut with the far head, the skull of a
         few hundred corners with its eyes drawn on, and it is what stands ten
         metres off in a war or a march. It takes the middle head (character.js
         HEAD_GRID.mid): sockets, lids, eyes, lips. The far mesh keeps the light. */
      const H = CBZ.human, mid = !!(H.faceLod && H.faceMid);
      if (mid) { H.faceLod(ch, true); H.faceMid(ch, true); } else if (H.faceLod) H.faceLod(ch, false);
      const bones = [];
      ch.group.traverse(function (o) { if (o.isMesh) bones.push(o); });
      const reg = CBZ.human.regions ? CBZ.human.regions(ch) : {};
      const regionOf = new Map();
      for (const k in reg) { const L = reg[k] || []; for (let i = 0; i < L.length; i++) regionOf.set(L[i], k); }
      yield;
      ch.group.position.set(0, 0, 0); ch.group.rotation.set(0, 0, 0);
      const lod1 = mergeRig(ch, bones, regionOf, false);
      if (ch.setHandLod) ch.setHandLod(2);
      const lodM = mergeRig(ch, bones, regionOf, false);
      if (mid) H.faceLod(ch, false);
      // (on a phone the third tier is the thin man with his face; a desktop's stands forty-eight metres off)
      const lod2 = DEVICE === "phone" && mid ? thinned(lodM, bones, regionOf) : mergeRig(ch, bones, regionOf, true);
      if (ch.setHandLod) ch.setHandLod(1);
      maxBones = Math.max(maxBones, bones.length);
      // (every piece of every tier is recorded, and a hidden branch keeps the
      // matrices it had: core/matrixskip.js. One head's eyes stood in the air
      // where he had been built, while the head walked off)
      for (let k = 0; k < bones.length; k++) for (let o = bones[k]; o && o !== ch.group; o = o.parent) if (o.visible === false) o.visible = true;
      rigs.push({ ch: ch, bones: bones, lod: [lod1, lodM, lod2], out: outline(ch, bones, reg, lod2) });
    }
    const W = maxBones * 3, H = ROWS * BODIES.length;
    const data = new Float32Array(W * H * 4);
    const DOWN = new THREE.Matrix4().makeTranslation(0, 0.13, 0).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    const PRONE = new THREE.Matrix4().makeTranslation(0, 0.16, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    const M = new THREE.Matrix4();
    function record(R, row, post) {
      R.ch.group.updateMatrixWorld(true);
      for (let k = 0; k < R.bones.length; k++) {
        M.copy(R.bones[k].matrixWorld);
        if (post) M.premultiply(post);
        const e = M.elements, o = (row * W + k * 3) * 4;
        // three rows of the 3x4 (column-major source)
        data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12];
        data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13];
        data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14];
      }
    }
    function snapPose(ch, pose, t, speed) {
      const f = POSES[pose]; if (!f) return;
      ch._pubT = t - 10; ch._pubHype = 0; ch._pubPh = 0; ch._pubProp = null;
      f(ch, 10, speed || 0);           // a 10 s step: every damp lands exactly on the pose at time t
    }
    function recordGrip(C, ch, b) {
      if (!C.grip || !CBZ.charGripAt) return;
      ch.group.updateMatrixWorld(true);
      const gp = CBZ.charGripAt(ch, C.grip, new THREE.Vector3());
      if (!gp) return;
      ch.group.worldToLocal(gp);
      const rec = { x: gp.x, y: gp.y, z: gp.z };
      if (C.id === "sign" || C.id === "signWalk") {
        const gpr = CBZ.charGripAt(ch, "r", new THREE.Vector3());
        if (gpr) { ch.group.worldToLocal(gpr); rec.r = { x: gpr.x, y: gpr.y, z: gpr.z }; }
      }
      (C.gripAt || (C.gripAt = []))[b] = rec;
    }
    for (let b = 0; b < rigs.length; b++) {
      const R = rigs[b], ch = R.ch;
      // Opt into gait.js's virtual treadmill: bake() runs lazily inside live
      // Gang City gameplay where gait.js blocks treadmill mode on live city rigs.
      ch.gaitDir = { x: 0, z: 1 };
      for (let c = 0; c < CLIPS.length; c++) {
        yield;
        const C = CLIPS[c], row0 = b * ROWS + C.row0;
        if (C.make) {
          ch.pose = null; ch.sitting = false; ch.seatRef = null; ch.soldier = null; ch.crouch = false; ch.pronePose = false; ch.phase = 0;
          if (CBZ.gait && CBZ.gait.reset) CBZ.gait.reset(ch);
          for (let w = 0; w < 60; w++) CBZ.animChar(ch, 0, 1 / 60);
          try { for (let k = 0; k < C.n; k++) { C.make(ch, k / (C.n - 1)); record(R, row0 + k, null); } }
          catch (e) { BAKE_WHY = "clip " + C.id + ": " + (e && e.message); }
          ch.fall = null; ch.soldier = null; ch.pose = null; ch.crouch = false; ch.pronePose = false;
          ch.group.position.set(0, 0, 0); ch.group.rotation.set(0, 0, 0);
          continue;
        }
        // reset the rig to a clean stand each clip
        if (CBZ.gait && CBZ.gait.reset) CBZ.gait.reset(ch);
        ch.sitting = !!C.sit; ch.seatRef = C.sit ? { cushion: SEAT.cushion, floorBelow: SEAT.floorBelow, kind: "seat" } : null;
        ch.pose = (!C.gait && C.pose && !C.sit) ? C.pose : null;
        ch.soldier = C.soldier ? JSON.parse(JSON.stringify(C.soldier)) : null;
        if (!C.soldier) { ch.crouch = false; ch.pronePose = false; }
        ch.standWay = C.stand || null; ch.standSide = -1; if (CBZ.stands) CBZ.stands.clear(ch, C.stand ? -1 : 0);
        ch.phase = 0; ch._pubT = 0;
        const speed = C.gait ? C.speed : 0;
        const dt0 = 1 / 60;
        for (let w = 0; w < 60; w++) {         // 1 s: every damp (rate >= 9) settles into the cycle
          CBZ.animChar(ch, speed, dt0);
          if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dt0, speed);
          if (C.sit && C.pose) snapPose(ch, C.pose, ch._pubT + dt0, 0);
        }
        if (C.gait) {
          // one frame = exactly 1/n of a stride cycle
          const p0 = ch.phase;
          CBZ.animChar(ch, speed, dt0);
          const dPh = Math.max(1e-4, ch.phase - p0);
          const dtF = (TAU / C.n) / dPh * dt0;
          C.period = dtF * C.n;
          C.radPerM = TAU / (C.period * speed);
          ch.phase = 0;
          for (let w = 0; w < C.n; w++) { CBZ.animChar(ch, speed, dtF); if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dtF, speed); }   // re-settle at the bake step
          // start the record where the phase wraps (within half a frame of 0
          // mod 2pi): frame k <-> rig phase phase0 + 2pi*k/n
          const half = (TAU / C.n) * 0.5;
          for (let guard = 0; guard < C.n * 2; guard++) {
            const ph = ((ch.phase % TAU) + TAU) % TAU;
            if (ph < half || ph > TAU - half) break;
            CBZ.animChar(ch, speed, dtF);
            if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dtF, speed);
          }
          const ph0 = ((ch.phase % TAU) + TAU) % TAU;
          C.phase0 = ph0 > Math.PI ? ph0 - TAU : ph0;
          for (let k = 0; k < C.n; k++) {
            if (C.overlay) snapPose(ch, C.overlay, k * dtF, speed);
            if (k === 0) recordGrip(C, ch, b);
            record(R, row0 + k, C.prone ? PRONE : null);
            CBZ.animChar(ch, speed, dtF);
          }
        } else {
          const dtF = C.period / C.n;
          for (let w = 0; w < C.n; w++) { CBZ.animChar(ch, 0, dtF); if (C.sit && C.pose) snapPose(ch, C.pose, w * dtF, 0); }
          for (let k = 0; k < C.n; k++) {
            if (C.pose) snapPose(ch, C.pose, k * dtF, 0);
            if (k === 0) recordGrip(C, ch, b);
            record(R, row0 + k, C.down ? DOWN : null);
            CBZ.animChar(ch, 0, dtF);
          }
        }
      }
      ch.sitting = false; ch.seatRef = null; ch.pose = null; ch.standWay = null; if (CBZ.stands) CBZ.stands.clear(ch, 0);
      ch.soldier = null; ch.crouch = false; ch.pronePose = false;
    }
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    BAKE = {
      width: W, height: H, data: data, bones: maxBones, rowsPerBody: ROWS,
      bodies: rigs.map(function (R, b) { return { build: BODIES[b].build, bones: R.bones.length, lod: R.lod, out: R.out }; }),
      ms: +(t1 - t0).toFixed(1),
    };
    for (let b = 0; b < rigs.length; b++) rigs[b].ch = null;   // the bake rigs are garbage now
    return BAKE;
  });
  function drained(g) { return function () { const it = g.apply(this, arguments); let r; do r = it.next(); while (!r.done); return r.value; }; }      // (a page without config.js)
  function layout() {
    return {
      vat: { width: (BAKE ? BAKE.width : 0), height: ROWS * BODIES.length, rowsPerBody: ROWS, clips: CLIPS.length, format: "RGBA32F" },
      atlas: { width: ANG * BODIES.length * CW, height: IMP_ROWS * CH, cell: [CW, CH], angles: ANG, frames: IMP_ROWS, format: "RGBA8" },
      palette: { width: PAL_N, height: 1 },
    };
  }

  // ---------------------------------------------------------------- GPU side
  const FADE_T = 0.4;                     // (seconds of an exchange: NOBODY CHANGES FORM AT ONCE, below)
  const GPU = { tried: false, ok: false, why: "", boneTex: null, mat: null, impMat: null, geos: null, quad: null, atlas: null, atlasTried: false, U: null, maxTex: 0 };
  const GLSL_SKIN = [
    "uniform highp sampler2D uBones;",
    "uniform vec4 uBoneSize;",            // w, h, 1/w, 1/h
    "uniform sampler2D uPalette;",
    "uniform float uTime;",
    "attribute vec4 iPos;",               // x y z yaw
    "attribute vec4 iAnim;",              // row0, frames, phase (cycles), rate (cycles/s)
    "attribute vec4 iLook;",              // palette: skin shirt pants hair
    "attribute vec4 iLook2;",             // palette: shoes sleeve, body, scale
    "vec4 cgT(float c, float r) { return texture2D(uBones, vec2((c + 0.5) * uBoneSize.z, (r + 0.5) * uBoneSize.w)); }",
    "vec3 cgPal(float i) { return texture2D(uPalette, vec2((i + 0.5) / 256.0, 0.5)).rgb; }",
    "float cgFrame(out float r1, out float a) {",
    "  float n = max(abs(iAnim.y), 1.0);",
    // (frames written negative: a clip that plays once and stays on its last)
    "  if (iAnim.y < 0.0) {",
    "    float g = clamp(iAnim.z + uTime * iAnim.w, 0.0, 1.0) * (n - 1.0);",
    "    float g0 = floor(g); a = g - g0;",
    "    r1 = iAnim.x + min(g0 + 1.0, n - 1.0);",
    "    return iAnim.x + g0;",
    "  }",
    "  float f = fract(iAnim.z + uTime * iAnim.w) * n;",
    "  float f0 = floor(f); a = f - f0;",
    "  r1 = iAnim.x + mod(f0 + 1.0, n);",
    "  return iAnim.x + f0;",
    "}",
    "vec3 cgTurn(vec3 p, float w) { float c = cos(w), s = sin(w); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }",
    "vec3 cgYaw(vec3 p) { return cgTurn(p, iPos.w); }",
  ].join("\n");
  // THE GPU CARRIES A MOVING PERSON BETWEEN RE-CUTS: iVel = (vx, vz, t0) is
  // the velocity at the cut and the GPU clock then. A crowd of thousands is
  // re-cut a few times a second, not every frame; between cuts each body
  // walks on along its own velocity (capped at 0.6 s), its legs on its own
  // rate-driven gait. Not in GLSL_SKIN: the atlas bake has no instances.
  const GLSL_VEL = "attribute vec4 iVel;\nvec3 cgBase() { return iPos.xyz + vec3(iVel.x, 0.0, iVel.y) * clamp(uTime - iVel.z, 0.0, 0.6); }\n" +
    // iPos.w = the heading at the cut (-pi..pi) + 16 x how fast he turns, in tenths of a radian a second
    "float cgW() { float k = floor((iPos.w + 8.0) / 16.0); return iPos.w - 16.0 * k + 0.1 * k * clamp(uTime - iVel.z, 0.0, 0.15); }\n" +
    // iFade = when he began to change form (GPU clock) + 10000 x how: 1 coming, 2 going, 3 and 4 the same over (or off) his own body
    "attribute float iFade;\nvarying float vFade;\nvoid cgFade() { float m = floor(iFade / 10000.0), t = uTime - (iFade - m * 10000.0); if (t < -1.0) t = 9.0;\n" +
    "  float a = clamp(t / " + FADE_T.toFixed(2) + ", 0.0, 1.0); vFade = m < 0.5 ? 1.0 : mod(m, 2.0) > 0.5 ? a : 2.0 + a; }\n";
  const GLSL_FADE_POS = "#include <project_vertex>\ncgFade();\nif (vFade > 2.999) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n" +
    "else if (iFade > 29999.0) { vec4 cq = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 0.35, -0.2), 1.0); gl_Position.z = cq.z / cq.w * gl_Position.w; }";
  const GLSL_FADE_CUT = "#include <clipping_planes_fragment>\nif (vFade < 0.999) { if (cbzDither(gl_FragCoord.xy) >= vFade) discard; } else if (vFade > 1.5 && cbzDither(gl_FragCoord.xy) < vFade - 2.0) discard;";
  // WHAT THIS PERSON WEARS: iVel.w = gear code (bit 0 helmet, bit 1 rifle, bit 2 kit,
  // bit 3 the rifle is the second one, bits 4..7 a cap, a brimmed hat, a long gun slung, one held
  // (on the far picture only: outline()), bits 8..15 the helmet's or hat's palette index);
  // a part's class is aPart.y / 16
  // HATS (Stick City, entities/stickman.js): class 8 + k is hat k, worn when
  // the instance's hat selector (iVel.w bits 16+) is k; only compiled in then
  const GLSL_HAT = CBZ.stickLook ? "  if (g > 7.5) return abs(g - 8.0 - floor(iVel.w / 65536.0)) < 0.5;\n" : "";
  const GLSL_GEAR = "bool cgWorn() {\n  float g = floor(aPart.y / 16.0 + 0.001);\n  if (g < 0.5) return true;\n" + GLSL_HAT +
    "  bool helm = mod(iVel.w, 2.0) > 0.5, gun = mod(floor(iVel.w / 2.0), 2.0) > 0.5, gun2 = mod(floor(iVel.w / 8.0), 2.0) > 0.5;\n" +
    "  if (g < 1.5) return helm;\n  if (g < 2.5) return gun && !gun2;\n  if (g < 3.5) return !helm;\n" +
    "  if (g < 4.5) return mod(floor(iVel.w / 4.0), 2.0) > 0.5;\n  return gun && gun2;\n}\n";

  function capsOk() {
    const R = CBZ.renderer;
    if (!R || !R.capabilities) return "no renderer";
    const C = R.capabilities;
    // three r187 is WebGL2-only: vertex texture fetch of float textures is
    // guaranteed there (the vertexTextures / floatVertexTextures flags are gone)
    if (!(C.maxVertexTextures > 0)) return "no vertex texture fetch";
    GPU.maxTex = C.maxTextureSize || 4096;
    return "";
  }
  function initGPU() {
    if (GPU.tried) return GPU.ok;
    GPU.tried = true;
    if (typeof document === "undefined" || !THREE.InstancedBufferGeometry) { GPU.why = "headless"; return false; }
    const why = capsOk();
    if (why) { GPU.why = why; if (why === "no renderer") GPU.tried = false; return false; }   // too early: ask again later
    const B = bake();
    if (!B) { GPU.why = "no human rig"; return false; }
    const lim = Math.min(GPU.maxTex, 4096);
    if (B.width > lim || B.height > lim) { GPU.why = "bone texture " + B.width + "x" + B.height + " over " + lim; return false; }
    const bt = new THREE.DataTexture(B.data, B.width, B.height, THREE.RGBAFormat, THREE.FloatType);
    bt.magFilter = bt.minFilter = THREE.NearestFilter; bt.generateMipmaps = false; bt.flipY = false; bt.needsUpdate = true;
    if (CBZ.freeDataAfterUpload) CBZ.freeDataAfterUpload(bt);
    GPU.boneTex = bt;
    palData = new Uint8Array(PAL_N * 4);
    for (let i = 0; i < palHex.length; i++) { const h = palHex[i]; palData[i * 4] = (h >> 16) & 255; palData[i * 4 + 1] = (h >> 8) & 255; palData[i * 4 + 2] = h & 255; palData[i * 4 + 3] = 255; }
    palTex = new THREE.DataTexture(palData, PAL_N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    palTex.magFilter = palTex.minFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.needsUpdate = true;
    const U = GPU.U = {
      uBones: { value: bt }, uBoneSize: { value: new THREE.Vector4(B.width, B.height, 1 / B.width, 1 / B.height) },
      uPalette: { value: palTex }, uTime: { value: 0 }, uAtlas: { value: null },
      uAtlasCell: { value: new THREE.Vector4(1 / (ANG * BODIES.length), 1 / IMP_ROWS, FRAME_W, FRAME_H) },
    };
    // ---- the mesh material (both LOD1s + LOD2, every body, every layer)
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    mat._shared = true;
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uBones = U.uBones; sh.uniforms.uBoneSize = U.uBoneSize; sh.uniforms.uPalette = U.uPalette; sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\n" + GLSL_SKIN + "\n" + GLSL_VEL + "\nattribute vec2 aPart;\nvec3 cgP; vec3 cgN;\n" + GLSL_GEAR +
          "void cgSkin() {\n" +
          "  if (!cgWorn()) { cgP = cgBase(); cgN = vec3(0.0, 1.0, 0.0); return; }\n" +
          "  float r1, a; float r0 = cgFrame(r1, a); float c = aPart.x * 3.0;\n" +
          "  vec4 m0 = mix(cgT(c, r0), cgT(c, r1), a), m1 = mix(cgT(c + 1.0, r0), cgT(c + 1.0, r1), a), m2 = mix(cgT(c + 2.0, r0), cgT(c + 2.0, r1), a);\n" +
          "  vec4 p = vec4(position, 1.0);\n" +
          "  float w = cgW();\n  cgP = cgTurn(vec3(dot(m0, p), dot(m1, p), dot(m2, p)), w) * iLook2.w + cgBase();\n" +
          "  cgN = normalize(cgTurn(vec3(dot(m0.xyz, normal), dot(m1.xyz, normal), dot(m2.xyz, normal)), w));\n}\n" +
          "vec3 cgColor() {\n  float s = mod(aPart.y, 16.0);\n" +
          "  if (s < 0.5) return cgPal(iLook.x);\n  if (s < 1.5) return cgPal(iLook.y);\n  if (s < 2.5) return cgPal(iLook.z);\n" +
          "  if (s < 3.5) return cgPal(iLook.w);\n  if (s < 4.5) return cgPal(iLook2.x);\n  if (s < 5.5) return cgPal(iLook2.y);\n" +
          "  if (s < 6.5) return color.rgb;\n  if (s < 7.5) return cgPal(iLook.x) * vec3(0.80, 0.60, 0.58);\n  return cgPal(mod(floor(iVel.w / 256.0), 256.0));\n}")
        .replace("#include <color_vertex>", "#ifdef CBZ_LOOK\nvBodyFx = vec4(0.0); vBodyP = vec3(0.0);\n#endif")      // (no wet, no dirt: what a card gives an output nobody writes, said)
        .replace("#include <beginnormal_vertex>", "cgSkin();\nvColor = vec4( cgColor(), 1.0 );\nvec3 objectNormal = cgN;")   // (r187: vColor is a vec4 in every vertex shader)
        .replace("#include <begin_vertex>", "vec3 transformed = cgP;").replace("#include <project_vertex>", GLSL_FADE_POS);
      sh.fragmentShader = "varying float vFade;\n" + ditherGLSL() + sh.fragmentShader.replace("#include <clipping_planes_fragment>", GLSL_FADE_CUT);
    };
    mat.customProgramCacheKey = function () { return "crowdgpu-mesh-5"; };
    // the far crowd shows the same skin and cloth colours as the near bodies
    // (the look curve, world/materials.js)
    if (CBZ.lookMat) CBZ.lookMat(mat);
    GPU.mat = mat;
    // ---- the impostor material (LOD3)
    const imp = new THREE.MeshLambertMaterial({ color: 0xffffff });
    imp._shared = true;
    imp.onBeforeCompile = function (sh) {
      sh.uniforms.uBones = U.uBones; sh.uniforms.uBoneSize = U.uBoneSize; sh.uniforms.uPalette = U.uPalette; sh.uniforms.uTime = U.uTime;
      sh.uniforms.uAtlas = U.uAtlas; sh.uniforms.uAtlasCell = U.uAtlasCell;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\n" + GLSL_SKIN + "\n" + GLSL_VEL + "\nuniform vec4 uAtlasCell;\nvarying vec2 vImUv; varying vec4 vLookA; varying vec2 vLookB; varying float vGear;\nvec3 cgP; vec3 cgN;\n" +
          "void cgBill() {\n" +
          // the camera in this layer's space (modelView is rigid): -R^T t
          "  vec3 t = modelViewMatrix[3].xyz;\n" +
          "  vec3 cam = -vec3(dot(modelViewMatrix[0].xyz, t), dot(modelViewMatrix[1].xyz, t), dot(modelViewMatrix[2].xyz, t));\n" +
          "  vec3 base = cgBase();\n" +
          "  vec3 d = cam - base; d.y = 0.0; float L = length(d); d = L > 1e-4 ? d / L : vec3(0.0, 0.0, 1.0);\n" +
          "  vec3 right = vec3(d.z, 0.0, -d.x);\n" +
          "  cgP = base + (right * (position.x * uAtlasCell.z) + vec3(0.0, position.y * uAtlasCell.w, 0.0)) * iLook2.w;\n" +
          "  cgN = normalize(d + vec3(0.0, 0.35, 0.0));\n" +
          "  float rel = atan(d.x, d.z) - cgW();\n" +
          "  float col = mod(floor(rel / 6.2831853 * 8.0 + 0.5), 8.0) + iLook2.z * 8.0;\n" +
          "  float n = max(abs(iAnim.y), 1.0), ph = iAnim.z + uTime * iAnim.w;\n" +
          "  float row = iAnim.x + (iAnim.y < 0.0 ? floor(clamp(ph, 0.0, 1.0) * (n - 1.0) + 0.5) : floor(fract(ph) * n));\n" +
          "  vImUv = vec2((col + position.x + 0.5) * uAtlasCell.x, (row + position.y) * uAtlasCell.y);\n" +
          "  vLookA = iLook; vLookB = iLook2.xy; vGear = iVel.w;\n}")
        .replace("#include <beginnormal_vertex>", "cgBill();\nvec3 objectNormal = cgN;")
        .replace("#include <begin_vertex>", "vec3 transformed = cgP;").replace("#include <project_vertex>", GLSL_FADE_POS);
      sh.fragmentShader = "varying float vFade;\n" + ditherGLSL() + sh.fragmentShader
        .replace("#include <clipping_planes_fragment>", GLSL_FADE_CUT)
        .replace("#include <common>", "#include <common>\nuniform sampler2D uAtlas; uniform sampler2D uPalette;\nvarying vec2 vImUv; varying vec4 vLookA; varying vec2 vLookB; varying float vGear;\n" +
          "vec3 cgPalF(float i) { return texture2D(uPalette, vec2((i + 0.5) / 256.0, 0.5)).rgb; }")
        .replace("#include <color_fragment>",
          "vec4 im = texture2D(uAtlas, vImUv);\n" +
          // the outline: what is drawn in the third channel, of that what he wears (bits 4..7 of his gear)
          "int oi = int(im.b * 255.0 + 0.5), ow = int(mod(floor(vGear / 16.0 + 0.01), 16.0));\n" +
          "bool oHat = (ow & 1) != 0 && (oi & 1) != 0 || (ow & 2) != 0 && (oi & 6) != 0, oGun = (ow & 4) != 0 && (oi & 8) != 0 || (ow & 8) != 0 && (oi & 16) != 0;\n" +
          "if (im.a < 0.5 && !oHat && !oGun) discard;\n" +
          "float sl = floor(im.r * 7.0 + 0.5);\nvec3 pc = vec3(1.0);\n" +
          "if (sl < 0.5) pc = cgPalF(vLookA.x); else if (sl < 1.5) pc = cgPalF(vLookA.y); else if (sl < 2.5) pc = cgPalF(vLookA.z);\n" +
          "else if (sl < 3.5) pc = mod(vGear, 2.0) > 0.5 ? cgPalF(floor(vGear / 256.0)) : cgPalF(vLookA.w);\n" +
          "else if (sl < 4.5) pc = cgPalF(vLookB.x); else if (sl < 5.5) pc = cgPalF(vLookB.y);\n" +
          "else if (sl > 6.5) pc = cgPalF(vLookA.x) * vec3(0.80, 0.60, 0.58);\n" +
          "float osh = im.g * 1.6;\nif (oGun) { pc = vec3(0.030, 0.031, 0.034); osh = 1.0; }\nif (oHat) { pc = cgPalF(mod(floor(vGear / 256.0 + 0.001), 256.0)); osh = (oi & 4) != 0 && (oi & 2) == 0 ? 0.78 : 1.0; }\n" +
          "#ifdef CBZ_LOOK\npc = cbzLook( pc );\n#endif\n" +
          "diffuseColor.rgb *= pc * osh;");
    };
    imp.customProgramCacheKey = function () { return "crowdgpu-imp-6"; };
    if (CBZ.lookMat) CBZ.lookMat(imp);
    GPU.impMat = imp;
    // ---- shared base geometry per (body, lod)
    GPU.geos = B.bodies.map(function (bd) {
      return bd.lod.map(function (L) {
        return {
          position: new THREE.BufferAttribute(L.position, 3), normal: new THREE.BufferAttribute(L.normal, 3),
          color: new THREE.BufferAttribute(L.color, 3), aPart: new THREE.BufferAttribute(L.part, 2),
          index: new THREE.BufferAttribute(L.index, 1), verts: L.verts, tris: L.tris, upper: L.upper || 0,
        };
      });
    });
    // impostor quad: x -0.5..0.5, y 0..1
    GPU.quad = {
      position: new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3),
      normal: new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3),
      index: new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1),
    };
    GPU.ok = true;
    return true;
  }

  // ---- LOD3: render the impostor atlas FROM the LOD2 mesh (once, lazily)
  function bakeAtlas() {
    if (GPU.atlasTried) return !!GPU.atlas;
    GPU.atlasTried = true;
    const R = CBZ.renderer;
    if (!R || !GPU.ok || !THREE.WebGLRenderTarget || !THREE.OrthographicCamera) return false;
    const AW = ANG * BODIES.length * CW, AH = IMP_ROWS * CH;
    if (AW > Math.min(GPU.maxTex, 4096) || AH > Math.min(GPU.maxTex, 4096)) return false;
    const rt = new THREE.WebGLRenderTarget(AW, AH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false });
    rt.texture.generateMipmaps = false;
    const U = GPU.U;
    const bm = new THREE.ShaderMaterial({
      uniforms: { uBones: U.uBones, uBoneSize: U.uBoneSize, uPalette: U.uPalette, uTime: { value: 0 } },
      vertexShader: GLSL_SKIN + "\nattribute vec2 aPart;\nvarying float vSlot; varying vec3 vN; varying float vLum;\n" +
        "void main() {\n  float r1, a; float r0 = cgFrame(r1, a); float c = aPart.x * 3.0;\n" +
        "  vec4 m0 = cgT(c, r0), m1 = cgT(c + 1.0, r0), m2 = cgT(c + 2.0, r0);\n  vec4 p = vec4(position, 1.0);\n" +
        "  vec3 wp = vec3(dot(m0, p), dot(m1, p), dot(m2, p));\n" +
        "  float gc = floor(aPart.y / 16.0 + 0.001); if ((gc > 0.5 && gc < 2.5) || gc > 4.5) wp = vec3(0.0);\n" +
        "  vN = normalize(normalMatrix * vec3(dot(m0.xyz, normal), dot(m1.xyz, normal), dot(m2.xyz, normal)));\n" +
        "  vSlot = mod(aPart.y, 16.0); vLum = dot(color, vec3(0.3, 0.59, 0.11));\n" +
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);\n}",
      fragmentShader: "varying float vSlot; varying vec3 vN; varying float vLum;\n" +
        "void main() {\n  vec3 L = normalize(vec3(0.25, 0.75, 0.6));\n" +
        "  float sh = 0.42 + 0.58 * max(0.0, dot(normalize(vN), L));\n" +
        "  if (vSlot > 5.5 && vSlot < 6.5) sh *= vLum;\n" +
        "  gl_FragColor = vec4(floor(vSlot + 0.5) / 7.0, clamp(sh / 1.6, 0.0, 1.0), 0.0, 1.0);\n}",
      vertexColors: true,
    });
    // the outline pieces: a hat is over everything, a rifle behind him is behind him
    const om = [false, true].map(function (deep) {
      return new THREE.ShaderMaterial({
        uniforms: bm.uniforms, transparent: true, depthWrite: false, depthTest: deep, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: GLSL_SKIN + "\nattribute vec2 aPart;\nvarying float vBit;\n" +
          "void main() {\n  float r1, a; float r0 = cgFrame(r1, a); float c = aPart.x * 3.0;\n" +
          "  vec4 m0 = cgT(c, r0), m1 = cgT(c + 1.0, r0), m2 = cgT(c + 2.0, r0);\n  vec4 p = vec4(position, 1.0);\n" +
          "  vec3 wp = vec3(dot(m0, p), dot(m1, p), dot(m2, p));\n  vBit = aPart.y;\n" +
          (deep ? "  if (vBit < 7.5) wp = vec3(0.0);\n" : "  if (vBit > 7.5) wp = vec3(0.0);\n") +
          "  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);\n}",
        fragmentShader: "varying float vBit;\nvoid main() { gl_FragColor = vec4(0.0, 0.0, floor(vBit + 0.5) / 255.0, 0.0); }",
      });
    });
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-FRAME_W / 2, FRAME_W / 2, FRAME_H, 0, 0.1, 20);
    const prevRT = R.getRenderTarget ? R.getRenderTarget() : null;
    const prevClear = new THREE.Color(); R.getClearColor(prevClear);
    const prevAlpha = R.getClearAlpha(), prevAuto = R.autoClear;
    const prevShadow = R.shadowMap ? R.shadowMap.autoUpdate : false;
    try {
      R.setClearColor(0x000000, 0);
      R.autoClear = true;
      if (R.shadowMap) R.shadowMap.autoUpdate = false;
      for (let b = 0; b < BODIES.length; b++) {
        const G = GPU.geos[b][NL - 1];
        const geo = new THREE.InstancedBufferGeometry();
        geo.setIndex(G.index); geo.setAttribute("position", G.position); geo.setAttribute("normal", G.normal);
        geo.setAttribute("color", G.color); geo.setAttribute("aPart", G.aPart);
        const iPos = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), iAnim = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
        geo.setAttribute("iPos", iPos); geo.setAttribute("iAnim", iAnim);
        geo.setAttribute("iLook", new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        geo.setAttribute("iLook2", new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        geo.instanceCount = 1;
        const mesh = new THREE.Mesh(geo, bm); mesh.frustumCulled = false;
        scene.add(mesh);
        const O = BAKE.bodies[b].out, kit = [];
        if (O) {
          const og = new THREE.InstancedBufferGeometry();
          og.setAttribute("position", new THREE.BufferAttribute(O.position, 3)); og.setAttribute("aPart", new THREE.BufferAttribute(O.part, 2));
          for (const k of ["iPos", "iAnim", "iLook", "iLook2"]) og.setAttribute(k, geo.attributes[k]);
          og.instanceCount = 1;
          for (const m of om) { const q = new THREE.Mesh(og, m); q.frustumCulled = false; q.renderOrder = 1; scene.add(q); kit.push(q); }
        }
        for (let c = 0; c < CLIPS.length; c++) {
          const C = CLIPS[c];
          if (C.impOf) continue;              // shares another clip's frames
          for (let f = 0; f < C.imp; f++) {
            const row = C.imp0 + f;
            // the impostor's frame f samples the VAT clip evenly
            iAnim.array[0] = b * ROWS + C.row0 + (C.once ? Math.round(f * (C.n - 1) / Math.max(1, C.imp - 1)) : Math.floor(f * C.n / C.imp)); iAnim.array[1] = 1; iAnim.array[2] = 0; iAnim.array[3] = 0;
            iAnim.needsUpdate = true;
            for (let a = 0; a < ANG; a++) {
              const th = a * TAU / ANG;
              cam.position.set(Math.sin(th) * 6, 0, Math.cos(th) * 6); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0);
              cam.updateMatrixWorld(true);
              const x = (b * ANG + a) * CW, y = row * CH;
              rt.viewport.set(x, y, CW, CH); rt.scissor.set(x, y, CW, CH); rt.scissorTest = true;
              R.setRenderTarget(rt);
              R.render(scene, cam);
            }
          }
        }
        scene.remove(mesh); geo.dispose(); for (const q of kit) { scene.remove(q); q.geometry.dispose(); }
      }
    } catch (e) {
      GPU.why = "atlas: " + (e && e.message);
      try { R.setRenderTarget(prevRT); } catch (e2) {}
      rt.dispose(); bm.dispose(); for (const m of om) m.dispose();
      return false;
    } finally {
      R.setRenderTarget(prevRT);
      R.setClearColor(prevClear, prevAlpha); R.autoClear = prevAuto;
      if (R.shadowMap) R.shadowMap.autoUpdate = prevShadow;
    }
    bm.dispose(); for (const m of om) m.dispose();
    if (DEVICE === "phone" && typeof R.readRenderTargetPixels === "function") {
      try {
        const px = new Uint8Array(AW * AH * 4);
        R.readRenderTargetPixels(rt, 0, 0, AW, AH, px);
        const tex = new THREE.DataTexture(px, AW, AH, THREE.RGBAFormat);
        tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter;
        tex.generateMipmaps = false; tex.needsUpdate = true;
        if (CBZ.freeDataAfterUpload) CBZ.freeDataAfterUpload(tex);
        rt.dispose();
        GPU.atlas = { texture: tex, width: AW, height: AH, dispose: function () { tex.dispose(); } };
        U.uAtlas.value = tex;
        return true;
      } catch (e2) {}
    }
    GPU.atlas = rt;
    U.uAtlas.value = rt.texture;
    return true;
  }

  /* WHO CAN BE SEEN AT ALL. A crowd is looked at from its edge, at the height of its own eyes: of three hundred and ninety
     people fourteen to twenty metres off forty-eight had a head that showed (counted from the microphone at the Mansion's
     gate). They come nearest first (the counting sort); a ring of angles keeps, for every tenth of a degree or two, how high
     the heads and shoulders before it reach. Whose own head stays under that along four fifths of its width is behind them.
     Of whom only the upper half shows only that is drawn (thinned puts it first).
     From a balcony nobody is: the farther head stands higher in the picture. Standing people only, and only as cover for
     one another; who is a whole rig is not in here and hides nobody. */
  const STANDS = { idle: 1, walk: 1, cheer: 1, fist: 1, sign: 1, signWalk: 1, flag: 1, flagWalk: 1, film: 1, bullhorn: 1, talk: 1, talkWalk: 1, phone: 1, phoneWalk: 1, smoke: 1, waitEasy: 1, waitPocket: 1, waitPockets: 1, waitFolded: 1, waitHip: 1, waitFront: 1, waitBack: 1, rifleIdle: 1, rifleWalk: 1, patrolWalk: 1 };
  const VN = 2048, VK = VN / TAU, _veil = new Float32Array(VN);
  function veilFor(cx, cy, cz) {
    _veil.fill(-1e9);
    return function (dx, dz, d, dy) {
      if (d < 1.2) return 0; const a = (Math.atan2(dx, dz) + Math.PI) * VK, top = (dy + 1.64) / d; let hid = 0, all = 0;
      for (let b = Math.floor(a - 0.11 / d * VK), e = Math.floor(a + 0.11 / d * VK); b <= e; b++) { all++; if (_veil[(b + VN) % VN] >= top) hid++; }
      if (hid >= all * (d > 12 ? 0.65 : 0.8)) return 1;
      const h = (dy + 1.7) / d, s = (dy + 1.4) / d, hip = (dy + 1.0) / d; hid = all = 0;
      for (let b = Math.floor(a - 0.2 / d * VK), e = Math.floor(a + 0.2 / d * VK); b <= e; b++) { const k = (b + VN) % VN, v = Math.abs(b - a) < 0.09 / d * VK ? h : s; all++; if (_veil[k] >= hip) hid++; if (_veil[k] < v) _veil[k] = v; }
      return hid >= all * 0.9 ? 2 : 0;                              // (his head shows, and from the hips down nothing of him)
    };
  }

  /* NOBODY CHANGES FORM AT ONCE. The four forms (near, near on a light body, thin, picture) and his own body stand for one
     another by his distance, and each exchange was done in one frame, a man of forty-four to three hundred pixels. Whoever
     feeds a layer says who each one is (add's last two: key, a small whole number that stays his, and how): then the form he
     leaves is drawn FADE_T longer and the new one comes in through it, pixel for pixel in the game's one dither, and the card
     does it by its own clock between two cuts.
       how  0  he stands here
            1  the same, and if he was elsewhere (2) he comes in softly: his own body still stands below, or he walks into
               sight from afar. Whoever takes the body away waits for it: crowdGPU.linger(fn) calls fn after that
            3  he comes in over his own body, whatever was drawn of him before; it is asked for until that is gone
            2  he is drawn elsewhere now, in his own body, or not at all: what was drawn of him here thins out
     Over a body the form lies a third of a metre nearer to the eye, so it is the one that is seen where both are. */
  const lingering = [];
  function linger(fn) { lingering.push({ t: FADE_T + 0.12, fn: fn }); }
  if (CBZ.onAlways) CBZ.onAlways(95.05, function (dt) {
    for (let i = lingering.length - 1; i >= 0; i--) { const q = lingering[i]; q.t -= Math.min(dt || 0, 0.1); if (q.t <= 0) { lingering.splice(i, 1); try { q.fn(); } catch (e) { console.error(e); } } }
  });
  // ---------------------------------------------------------------- layers
  const LAYERS = [];
  function instGeo(base, cap) {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(base.index); g.setAttribute("position", base.position); g.setAttribute("normal", base.normal);
    if (base.color) g.setAttribute("color", base.color);
    if (base.aPart) g.setAttribute("aPart", base.aPart);
    const A = {};
    for (const k of ["iPos", "iAnim", "iLook", "iLook2", "iVel"]) {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, at); A[k] = at;
    }
    { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iFade", at); A.iFade = at; }
    g.instanceCount = 0;
    return { geo: g, A: A, cap: cap, n: 0 };
  }
  /* WHERE A LAYER REALLY IS. Every body is placed by the vertex shader, so the
     geometry's own bounds are ONE prototype body at the layer's origin. Any
     system that measures the scene (core/viewscope.js hides subtrees past the
     fog or out of view; core/farcull.js, city/cctv.js measure subtrees) took
     a protest kilometres from the world origin for a 2 m thing AT the origin,
     past the fog, and hid the bodies while the signs they hold (real
     InstancedMeshes, measured by their instances) stayed drawn: the owner's
     forest of placards with nobody under them. So each commit writes the
     true extent of what it drew into every mesh's bounds (empty when it drew
     nobody, which a measurer reads as "nothing here", never as "hide"). */
  function setBounds(meshes, box, sph) {
    for (let k = 0; k < meshes.length; k++) { const g = meshes[k].P.geo; g.boundingBox = box; g.boundingSphere = sph; }
  }
  function layer(opts) {
    opts = opts || {};
    const cap = Math.max(1, opts.cap | 0 || 256);
    const sx = new Float32Array(cap), sy = new Float32Array(cap), sz = new Float32Array(cap), syaw = new Float32Array(cap);
    const slook = new Int32Array(cap), sclip = new Uint8Array(cap), sph = new Float32Array(cap), srate = new Float32Array(cap), sscale = new Float32Array(cap);
    const svx = new Float32Array(cap), svz = new Float32Array(cap), sturn = new Float32Array(cap), sgear = new Float32Array(cap);
    const skey = new Int32Array(cap), show = new Uint8Array(cap);
    // by key: the form he is drawn in, the one he leaves, since when, in which cut he was last here, over his body or not
    let KN = 0, kL = null, kO = null, kT = null, kC = null, kV = null, cutN = 1;
    function room(k) {
      const N = Math.max(256, KN * 2, k + 64), g = function (A, a) { if (a) A.set(a); return A; };
      kL = g(new Uint8Array(N), kL); kO = g(new Uint8Array(N), kO); kT = g(new Float32Array(N), kT); kC = g(new Uint32Array(N), kC); kV = g(new Uint8Array(N), kV); KN = N;
    }
    const sbin = new Uint16Array(cap), order = new Int32Array(cap), binCount = new Int32Array(NBIN + 1);
    // shown[i] = 1 when the last commit drew instance i (in range, in front,
    // inside a tier's cap): a caller hangs a held prop ONLY on a body that is
    // drawn, never a sign in the air where a body is not (crowdstore S.drawn)
    const shown = new Uint8Array(cap);
    let n = 0, built = false, group = null, meshes = null, dead = false, busts = null;
    const L = {
      name: opts.name || "crowd", cap: cap, drawn: [0, 0, 0, 0], shown: shown,
      maxDraw: opts.maxDraw || 400,
      begin: function () { n = 0; },
      // scale: optional uniform size (1 = the real body); warlord's map zoom reads it
      // vx, vz: optional velocity (m/s) the GPU carries the body along until the next cut
      // turn: optional rate (rad/s) it turns him at meanwhile; key, how: who he is, and is he here (NOBODY CHANGES FORM AT ONCE)
      add: function (x, y, z, yaw, lk, clip, phase, rate, scale, vx, vz, gear, turn, key, how) {
        if (key >= KN) room(key);
        if (how === 2 && kC[key] !== cutN) { kL[key] = kO[key] = 0; kT[key] = -9; kC[key] = cutN + 1; return -1; }      // (nothing of him was drawn: it is noted that he is elsewhere)
        if (n >= cap) return -1;
        skey[n] = key >= 0 ? key : -1; show[n] = how | 0;
        sgear[n] = gear || (HAT ? hatCode(lk | 0) : 0);
        sx[n] = x; sy[n] = y; sz[n] = z; syaw[n] = yaw; slook[n] = lk | 0;
        const C = typeof clip === "number" ? CLIPS[clip] : CLIP_IX[clip];
        sclip[n] = C ? C.index : 0; sph[n] = phase || 0; srate[n] = rate || 0; sscale[n] = scale > 0 ? scale : 1;
        svx[n] = vx || 0; svz[n] = vz || 0; sturn[n] = turn || 0;
        return n++;
      },
      count: function () { return n; },
      // is something of him still drawn here (he may have his own body already)?
      going: function (key) { const t = key < KN && kC[key] === cutN ? clockNow() - kT[key] : 9; return key < KN && kC[key] === cutN && (kL[key] > 0 || t > -0.01 && t < FADE_T + 0.1); },
      commit: commit,
      clear: function () { cutN += 2; shown.fill(0, 0, Math.max(n, 1)); n = 0; if (meshes) for (let i = 0; i < meshes.length; i++) { meshes[i].P.n = 0; meshes[i].P.geo.instanceCount = 0; meshes[i].mesh.visible = false; } L.drawn = [0, 0, 0, 0]; },
      dispose: function () {
        dead = true;
        if (group && group.parent) group.parent.remove(group);
        if (meshes) for (let i = 0; i < meshes.length; i++) meshes[i].P.geo.dispose();
        const k = LAYERS.indexOf(L); if (k >= 0) LAYERS.splice(k, 1);
      },
      get root() { return group; },
    };
    L.retier = function () {
      if (!built || !group) return;
      if (group.parent) group.parent.remove(group);
      if (meshes) for (let i = 0; i < meshes.length; i++) meshes[i].P.geo.dispose();
      const k = LAYERS.indexOf(L); if (k >= 0) LAYERS.splice(k, 1);
      built = false; group = null; meshes = null;
    };
    function build() {
      if (built) return !!group;
      if (!initGPU()) return false;
      built = true;
      const parent = opts.parent || CBZ.scene;
      if (!parent) { built = false; return false; }
      group = new THREE.Group(); group.name = "crowdgpu:" + L.name;
      group.userData.dynamic = true; group.userData.transient = true;
      meshes = [];
      // (a layer may ask for fewer of the dear ones: the thousands behind a crowd, city/crowd_rest.js)
      const c1 = Math.max(1, opts.near != null ? Math.min(TIER.cap1, opts.near) : TIER.cap1), c2 = Math.max(1, opts.mid != null ? Math.min(TIER.cap2, opts.mid) : TIER.cap2), caps = [Math.min(cap, c1), Math.min(cap, c1), Math.min(cap, c2)];
      for (let b = 0; b < BODIES.length; b++) for (let l = 0; l < NL; l++) {
        const P = instGeo(GPU.geos[b][l], caps[l] + SPARE);
        const m = new THREE.Mesh(P.geo, GPU.mat);
        m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.visible = false;
        m.matrixAutoUpdate = false; m.userData.dynamic = true; m.name = "crowd-lod" + ["1", "1m", "2"][l] + "-" + BODIES[b].build;
        group.add(m); meshes.push({ mesh: m, P: P, body: b, lod: l === 2 ? 2 : 1 });
      }
      // the upper half of the thin man, from the same corners: the first part of his index
      busts = null;
      if (GPU.geos.every(function (g) { return g[NL - 1].upper > 0; })) busts = BODIES.map(function (B, b) {
        const g = GPU.geos[b][NL - 1], P = instGeo(g, caps[2] + SPARE), m = new THREE.Mesh(P.geo, GPU.mat); P.geo.setDrawRange(0, g.upper);
        m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.visible = false; m.matrixAutoUpdate = false; m.userData.dynamic = true; m.userData.packAll = true; m.name = "crowd-lod2-upper-" + B.build; group.add(m);
        const q = { mesh: m, P: P, body: b, lod: 2 }; meshes.push(q); return q;
      });
      const PI = instGeo(GPU.quad, cap + 4 * SPARE); lim1 = caps[0]; lim2 = caps[2];
      const mi = new THREE.Mesh(PI.geo, GPU.impMat);
      mi.frustumCulled = false; mi.castShadow = false; mi.visible = false; mi.matrixAutoUpdate = false; mi.name = "crowd-lod3";
      group.add(mi); meshes.push({ mesh: mi, P: PI, body: -1, lod: 3 });
      _box.makeEmpty(); _sph.center.set(0, 0, 0); _sph.radius = -1;
      setBounds(meshes, _box, _sph);
      parent.add(group);
      LAYERS.push(L);
      return true;
    }
    const _v = new THREE.Vector3();
    const _box = new THREE.Box3(), _sph = new THREE.Sphere();
    let lim1 = 0, lim2 = 0;                                          // (how many near and thin ones; those who are just leaving a form stand in the spare places)
    const SPARE = DEVICE === "phone" ? 12 : 40, own1 = BODIES.map(() => 0), own2 = BODIES.map(() => 0);
    function put(P, i, row0, frames, body, fade) {
      const k = P.n++, o = k * 4, A = P.A;
      const lk = LOOKS[slook[i]] || LOOKS[0];
      A.iPos.array[o] = sx[i]; A.iPos.array[o + 1] = sy[i]; A.iPos.array[o + 2] = sz[i]; A.iPos.array[o + 3] = Math.atan2(Math.sin(syaw[i]), Math.cos(syaw[i])) + (sturn[i] ? 16 * Math.round(sturn[i] * 10) : 0);
      A.iAnim.array[o] = row0; A.iAnim.array[o + 1] = frames; A.iAnim.array[o + 2] = sph[i]; A.iAnim.array[o + 3] = srate[i];
      const ix = lk.ix;
      A.iLook.array[o] = ix[0]; A.iLook.array[o + 1] = ix[1]; A.iLook.array[o + 2] = ix[2]; A.iLook.array[o + 3] = ix[3];
      A.iLook2.array[o] = ix[4]; A.iLook2.array[o + 1] = ix[5]; A.iLook2.array[o + 2] = body; A.iLook2.array[o + 3] = sscale[i];
      A.iVel.array[o] = svx[i]; A.iVel.array[o + 1] = svz[i]; A.iVel.array[o + 2] = cutT; A.iVel.array[o + 3] = sgear[i]; A.iFade.array[k] = fade;
    }
    let cutT = 0;
    // cam: optional THREE camera or {x,y,z, fx,fz} in WORLD space; defaults to CBZ.camera
    function commit(cam) {
      shown.fill(0, 0, n);
      if (dead) return 0;
      if (!LOOKS.length) look({});
      if (!build()) return 0;
      cutT = clockNow();
      if (GPU.U) GPU.U.uTime.value = cutT;
      if (palDirty && palTex) { palTex.needsUpdate = true; palDirty = false; }
      // the camera in this layer's space
      let cx = 0, cy = 0, cz = 0, fx = 0, fz = 1;
      const C = cam && cam.isCamera ? cam : CBZ.camera;
      if (cam && cam.isCamera) cam = null;
      if (cam) { cx = cam.x; cy = cam.y || 0; cz = cam.z; if (cam.fx != null) { fx = cam.fx; fz = cam.fz; } }
      else if (C && C.position) {
        cx = C.position.x; cy = C.position.y; cz = C.position.z;
        const e = C.matrixWorld && C.matrixWorld.elements;
        if (e) { const ax = -e[8], az = -e[10], l = Math.hypot(ax, az) || 1; fx = ax / l; fz = az / l; }
      }
      const par = group.parent;
      if (par && par !== CBZ.scene) {
        // the parent's own world matrix (and its ancestors'), not its whole
        // subtree: a mob's layer hangs off the arena root, and
        // updateMatrixWorld() recomposed every node of the arena ten times a
        // second to turn one camera point into the layer's space
        par.updateWorldMatrix(true, false);
        _v.set(cx, cy, cz); par.worldToLocal(_v); cx = _v.x; cy = _v.y; cz = _v.z;
        const e = par.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]);
        const c = Math.cos(-yaw), s = Math.sin(-yaw), nfx = c * fx + s * fz, nfz = -s * fx + c * fz; fx = nfx; fz = nfz;
      }
      // counting sort by distance
      binCount.fill(0);
      const maxD = L.maxDraw, maxD2 = maxD * maxD;
      let m = 0;
      for (let i = 0; i < n; i++) {
        const dx = sx[i] - cx, dz = sz[i] - cz, d2 = dx * dx + dz * dz;
        if (d2 > maxD2) { sbin[i] = 65535; continue; }
        const d = Math.sqrt(d2);
        if (d > 10 && dx * fx + dz * fz < -d * 0.3) { sbin[i] = 65535; continue; }   // behind the camera
        const b = Math.min(NBIN, (d / BIN) | 0);
        sbin[i] = b; binCount[b]++; m++;
      }
      let acc = 0;
      for (let b = 0; b <= NBIN; b++) { const c = binCount[b]; binCount[b] = acc; acc += c; }
      for (let i = 0; i < n; i++) { const b = sbin[i]; if (b !== 65535) order[binCount[b]++] = i; }
      for (let k = 0; k < meshes.length; k++) meshes[k].P.n = 0;
      const imp = bakeAtlas() ? meshes[meshes.length - 1].P : null;
      // Zoom-compensated LOD thresholds: when looking through a sniper scope
      // (FOV < 50 deg), stretch d1/d2 by angular magnification so distant
      // crowd targets stay full animated 3D meshes instead of impostor cards.
      const zoomK = (C && C.fov > 0 && C.fov < 50) ? Math.min(3.5, 60 / C.fov) : 1.0;
      const d0Lim = TIER.d0 * zoomK, d1Lim = TIER.d1 * zoomK, d2Lim = TIER.d2 * zoomK;
      let n1 = 0, n2 = 0, n3 = 0; own1.fill(0); own2.fill(0); cutN++;
      // form f of him: 1 near, 2 near on a light body, 3 thin (up: its upper half), 4 the picture
      const draw = function (i, f, up, body, Cl, fade) {
        const P = f === 1 ? meshes[body * NL].P : f === 2 ? meshes[body * NL + 1].P : f === 3 ? (up && busts ? busts[body].P : meshes[body * NL + 2].P) : imp; if (!P || P.n >= P.cap) return;
        if (f === 4) put(P, i, Cl.imp0, Cl.imp * (Cl.once && !Cl.impOf ? -1 : 1), body, fade); else put(P, i, body * ROWS + Cl.row0, Cl.n * (Cl.once ? -1 : 1), body, fade);
      };
      const veil = DEVICE !== "desktop" ? veilFor(cx, cy, cz) : null;
      let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
      for (let k = 0; k < m; k++) {
        const i = order[k];
        if (sx[i] < bx0) bx0 = sx[i]; if (sx[i] > bx1) bx1 = sx[i];
        if (sy[i] < by0) by0 = sy[i]; if (sy[i] > by1) by1 = sy[i];
        if (sz[i] < bz0) bz0 = sz[i]; if (sz[i] > bz1) bz1 = sz[i];
        const lk = LOOKS[slook[i]] || LOOKS[0], body = lk.body;
        const Cl = CLIPS[sclip[i]];
        const dx = sx[i] - cx, dz = sz[i] - cz, d = Math.sqrt(dx * dx + dz * dz);
        const key = skey[i], known = key >= 0 && kC[key] === cutN - 1, was = known ? kL[key] : 0;
        let f = 0, up = false;
        if (show[i] === 2) f = 0;                                                    // (his own body is drawn)
        else {
          // (one allowance for both near ones; he keeps the better form a little farther than he got it)
          // behind the heads before him: two triangles are enough for the bit of him one might see
          const behind = veil && d < d2Lim && STANDS[Cl.id] === 1 ? veil(dx, dz, d, sy[i] - cy) : 0, near = was === 1 || was === 2;
          if (behind === 1 && imp) f = 4;
          else if (d * (near ? 0.94 : 1) < d1Lim && own1[body] < lim1) { f = d * (was === 1 ? 0.92 : 1) < d0Lim ? 1 : 2; own1[body]++; }
          // (one allowance for the whole thin ones and the upper halves)
          else if ((d * (near || was === 3 ? 0.95 : 1) < d2Lim || !imp || behind === 2 && busts) && own2[body] < lim2) { f = 3; up = behind === 2; own2[body]++; }
          else if (imp) f = 4;
        }
        let fade = 0;
        if (key >= 0) {
          if (!known) { const over = show[i] === 3; kL[key] = f; kO[key] = 0; kT[key] = over ? cutT : -9; kV[key] = over ? 2 : 0; }        // (he was not in the picture: as he is)
          else if (f !== was) { kO[key] = was; kL[key] = f; kT[key] = !was && show[i] !== 1 && show[i] !== 3 ? -9 : cutT; kV[key] = !f || !was ? 2 : 0; }
          kC[key] = cutN;
          const t = cutT - kT[key];
          if (t > -0.01 && t < FADE_T + (kV[key] ? 0.4 : 0.1) || show[i] === 3 && kV[key]) { fade = 10000 * (1 + kV[key]) + kT[key]; if (kO[key]) draw(i, kO[key], up, body, Cl, fade + 10000); }
        }
        if (!f) continue;
        draw(i, f, up, body, Cl, fade); if (f < 3) n1++; else if (f === 3) n2++; else n3++; shown[i] = 1;
      }
      for (let k = 0; k < meshes.length; k++) {
        const M = meshes[k], P = M.P;
        P.geo.instanceCount = P.n;
        M.mesh.visible = P.n > 0;
        if (P.n) for (const a in P.A) { const at = P.A[a]; at.needsUpdate = true; at.clearUpdateRanges(); at.addUpdateRange(0, P.n * at.itemSize); }
      }
      L.drawn = [0, n1, n2, n3];
      // the extent of the people drawn (plus a body, plus the walk the GPU
      // carries them on between cuts), in the layer's own space
      if (m > 0) {
        _box.min.set(bx0 - 1.5, by0 - 0.5, bz0 - 1.5); _box.max.set(bx1 + 1.5, by1 + 2.6, bz1 + 1.5);
        _box.getBoundingSphere(_sph);
      } else { _box.makeEmpty(); _sph.center.set(0, 0, 0); _sph.radius = -1; }
      setBounds(meshes, _box, _sph);
      return m;
    }
    return L;
  }
  /* ONE CLOCK FOR WHO WALKS AND WHO DRAWS HIM: the frames' own time. It was the wall's (performance.now)
     while the walkers were stepped by the frames' dt, on a phone every third frame and with less than had
     passed: the card carried a walker on at full pace and every cut set him back, ten times a second.
     THE BEAT: whoever feeds the crowd steps and cuts on the same frame, about ten times a second; between
     two beats the card alone moves people (place and turn), every frame. */
  let _time = 0, _beatT = 1, _beat = true;
  function clockNow() { return _time % 3600; }
  if (CBZ.onUpdate) CBZ.onUpdate(-1e6, function (dt) { _time += dt; _beatT += dt; _beat = _beatT > 0.09; if (_beat) _beatT = 0; });
  // the GPU clock ticks every frame, whether or not any layer re-cut this
  // frame (a seated bowl re-cuts a few times a second; it animates always)
  if (CBZ.onAlways) CBZ.onAlways(95, function (dt) {
    if (CBZ.game && CBZ.game.state !== "playing") _time += dt || 0;      // (a menu: nobody is stepped, they still breathe)
    if (!GPU.U) return;
    GPU.U.uTime.value = clockNow();
    if (palDirty && palTex) { palTex.needsUpdate = true; palDirty = false; }
  });

  // ---------------------------------------------------------------- promotion seam
  // what a crowd member's full rig must be built with, and painted with, so the
  // person who walks up is the person you were watching
  function rigOpts(id) {
    const lk = LOOKS[id]; if (!lk) return {};
    const B = BODIES[lk.body];
    return { gender: B.build, skin: lk.skin, outfit: lk.shirt, hairStyle: B.hairStyle };
  }
  function dressRig(ch, id) {
    const lk = LOOKS[id]; if (!ch || !lk) return false;
    try { if (CBZ.human && CBZ.human.dress) CBZ.human.dress(ch, { torso: lk.shirt, collar: lk.shirt, arms: lk.shirt, legs: lk.pants, shoes: lk.shoes }); } catch (e) {}
    const R = CBZ.human && CBZ.human.regions ? CBZ.human.regions(ch) : null;
    if (R && CBZ.paintMesh) {
      const paint = function (list, hex) { if (list) for (let i = 0; i < list.length; i++) if (list[i]) CBZ.paintMesh(list[i], hex); };
      paint(R.hair, lk.hair);
      paint(R.armsLower, lk.sleeve);
    }
    return true;
  }

  CBZ.crowdImpostorDist = function (cam) {
    const C = cam && cam.isCamera ? cam : CBZ.camera;
    const zoomK = (C && C.fov > 0 && C.fov < 50) ? Math.min(3.5, 60 / C.fov) : 1.0;
    return TIER.d2 * zoomK;
  };
  CBZ.crowdGPU = {
    ok: function () { return initGPU(); },
    atlas: function () { return initGPU() && bakeAtlas(); },       // (the far crowd's picture: once, for who has time)
    bake: bake,
    addClip: addClip,
    layout: layout,
    clips: function () { return CLIPS.map(function (c) { return c.id; }); },
    clip: function (id) {
      const c = typeof id === "number" ? CLIPS[id] : CLIP_IX[id];
      if (!c) return null;
      if (c.gait && !c.radPerM && !BAKE) bake();
      return { id: c.id, index: c.index, n: c.n, period: c.period, radPerM: c.radPerM, phase0: c.phase0, speed: c.speed || 0, grip: c.gripAt || null, once: !!c.once };
    },
    look: look,
    lookOf: function (id) { const l = LOOKS[id]; return l ? { build: BODIES[l.body].build, skin: l.skin, shirt: l.shirt, pants: l.pants, hair: l.hair, shoes: l.shoes, sleeve: l.sleeve } : null; },
    layer: layer,
    rigOpts: rigOpts,
    dressRig: dressRig,
    tier: function () { return Object.assign({ device: DEVICE }, TIER); },
    // the LOD bands and caps, live (a settings panel): every layer rebuilds
    // its meshes at the new caps on its next commit
    setTier: function (o) {
      let ch = false;
      for (const k of ["d0", "d1", "d2", "cap1", "cap2"]) if (o && o[k] != null && TIER[k] !== +o[k]) { TIER[k] = +o[k]; ch = true; }
      if (ch) LAYERS.slice().forEach(function (L) { if (L.retier) L.retier(); });
      return Object.assign({}, TIER);
    },
    linger: linger,
    gear: function (fn) { if (typeof fn === "function" && GEAR.indexOf(fn) < 0) GEAR.push(fn); return !BAKE; },
    // Stick City: fn(lookRecord) -> {k, color} picks each look's baked hat class
    hats: function (fn) { HAT = typeof fn === "function" ? fn : null; for (let i = 0; i < LOOKS.length; i++) LOOKS[i]._hat = null; },
    // what one person wears, for layer.add's last argument
    gearCode: function (o) {
      if (!o) return 0;
      // (cap, brim: a hat of the colour `hat`; slung, held: a long gun. Seen on the far picture only)
      return (o.helmet != null ? 1 : 0) + (o.rifle ? 2 : 0) + (o.kit ? 4 : 0) + (o.rifle && o.rifle2 ? 8 : 0) +
        (o.cap ? 16 : 0) + (o.brim ? 32 : 0) + (o.slung ? 64 : 0) + (o.held ? 128 : 0) +
        (o.helmet != null ? 256 * palIndex(o.helmet) : o.hat != null ? 256 * palIndex(o.hat) : 0);
    },
    // the GPU clock (s) the shaders animate on: a caller that hands a moving
    // body's gait phase "as of now" converts it with this
    now: clockNow, time: function () { return _time; }, beat: function () { return _beat; },
    audit: function () {
      const drawn = [0, 0, 0, 0];
      for (let i = 0; i < LAYERS.length; i++) for (let k = 1; k < 4; k++) drawn[k] += LAYERS[i].drawn[k];
      return {
        ok: GPU.ok, why: GPU.why || BAKE_WHY, layers: LAYERS.length, looks: LOOKS.length, palette: palHex.length, gear: GEAR.length,
        bakeMs: BAKE ? BAKE.ms : null, atlas: !!GPU.atlas, layout: layout(),
        verts: BAKE ? BAKE.bodies.map(function (b) { return [b.lod[0].verts, b.lod[NL - 1].verts, b.lod[1].verts]; }) : null,
        lod1: drawn[1], lod2: drawn[2], lod3: drawn[3],
      };
    },
  };
})();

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
     indices), never a different model.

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

   ONE PERSON AT EVERY DISTANCE (TIERS): his own body with the brain near by
     (the caller's: mob.js), then five bodies from the same bake, near, light,
     thin, mid, tiny. All in the round, in the same light and shade, in the
     same step, each throwing the shadow and standing in the soft dark a whole
     body does; the exchange of one for the next, and of one thing he does for
     the next, takes a moment on the card. Distances and allowances are per
     device; the nearest people win the expensive ones (counting sort by
     distance, no per-frame sort).

   iOS / WEBGL LIMITS. Needs vertex texture fetch with float textures
   (capabilities.floatVertexTextures); without it ok() is false and callers
   draw nothing past their rigs (never a box). Bone texture: width = bones*3
   (~105), height = bodies*frames (~1050) — RGBA32F, NEAREST, ~1.6 MB.
   Uniforms added: 4. One material for every body, one for the shadow pass,
   one for the dark on the ground.

   PUBLIC
  CBZ.crowdGPU = {
     ok(), bake(), clip(id) -> {id, index, n, period, radPerM, phase0},
     look({build, skin, shirt, pants, hair, shoes, sleeve, hairStyle, heritage}) -> look id,
     layer({name, cap, parent, maxDraw, near, mid, kit}) -> L: L.begin(); L.add(x,y,z,yaw,look,clip,
       phase,rate); L.commit(); L.clear(); L.dispose(),
     dressRig(ch, look), rigOpts(look), now(), audit(), layout() }
   Soldier clips (NPC War's armies): rifleIdle, rifleWalk, patrolWalk,
   rifleRun, crouchRun, proneCrawl — CBZ.crowdGPU.clip("rifleWalk").
   L.add takes (x, y, z, yaw, look, clip, phase, rate, scale, vx, vz, gear): vx/vz is
   the velocity the GPU carries the body along between cuts; gear is
   gearCode({helmet: hex, rifle: true}) for kit a host baked in with gear(fn)
   (0 = none: the bake and the look are what they always were).
   setTier({d0, d1, d2, d3, cap1, cap2}) moves the LOD bands live (layers rebuild).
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
  /* WHO IS DRAWN HOW. Five bodies, all of them the same person in the round, in the same light, in the same step:
       near   the whole body, to d0          light  the same with light limbs, to d1        (cap1 of the two together, a body kind)
       thin   thinned(): a fifth of it, his face still on, to d2 (cap2)
       mid    hulls(): a tube round every limb, four hundred triangles, the dark of his eyes; to d3, as many as there are
       tiny   hulls(): a hundred and seventy triangles; as many as there are
     (d2 and d3 are the farthest; on a coarser screen they come nearer: PX_MID, PX_TINY)
     There was a flat picture in the place of the last two (eight angles, eight steps to a stride, a cell of 24 by 48), and on a
     phone it began behind the hundred and fortieth man: at fifteen metres, a hundred points tall, a row of people in front of
     cards. From above, from a balcony, in a turn, in a run, everybody saw it. Three hundred triangles are nothing to a card of
     a phone, a thousand times over; and from above, from behind, in a fall they are still a man. */
  const TIERS = {
    desktop: { d0: 9, d1: 40, d2: 76, d3: 150, cap1: 180, cap2: 420 },
    tablet: { d0: 7, d1: 26, d2: 48, d3: 110, cap1: 80, cap2: 220 },
    phone: { d0: 4, d1: 8, d2: 24, d3: 62, cap1: 36, cap2: 110 },
  };
  const PX_MID = 78, PX_TINY = DEVICE === "phone" ? 46 : 34;       // under so many points of the screen from head to foot he is the mid body, the tiny one
  const NL = 5;                           // meshes a body: near, light, thin, mid, tiny
  const TIER = TIERS[DEVICE] || TIERS.desktop;
  const BIN = 1.0, NBIN = 640;            // distance bins for the counting sort (m)

  // ---------------------------------------------------------------- the clips
  // gait clips: the real walk/run at `speed` m/s (`overlay` holds the arms in
  // a registry pose over the legs). pose clips: standing (or seated) with the
  // registry pose `pose` running through one `period`.
  const CHEER_P = TAU / 8, FIST_P = TAU / 5, SIGN_P = TAU / 1.4, FLAG_P = TAU / 2.2;
  const CLIPS = [
    { id: "idle", gait: false, period: 4.0, n: 12 },
    { id: "walk", gait: true, speed: 1.3, n: 24 },
    { id: "run", gait: true, speed: 3.6, n: 20 },
    { id: "cheer", gait: false, pose: "pubCheer", period: CHEER_P, n: 12 },
    { id: "fist", gait: false, pose: "pubFist", period: FIST_P, n: 12 },
    { id: "sign", gait: false, pose: "pubPlacard", period: SIGN_P, n: 12, grip: "l" },
    { id: "signWalk", gait: true, speed: 1.15, overlay: "pubPlacard", n: 24, grip: "l" },
    { id: "flag", gait: false, pose: "pubFlag", period: FLAG_P, n: 12, grip: "r" },
    { id: "flagWalk", gait: true, speed: 1.15, overlay: "pubFlag", n: 24, grip: "r" },
    { id: "sit", gait: false, sit: true, period: 4.0, n: 8 },
    { id: "sitCheer", gait: false, sit: true, pose: "pubCheer", period: CHEER_P, n: 12 },
    { id: "down", gait: false, down: true, period: 4.0, n: 4 },
    // the hurt: a slow shuffling walk, and a prone crawl (the gait laid face
    // down, head first along the heading)
    { id: "limp", gait: true, speed: 0.7, n: 24 },
    { id: "crawl", gait: true, speed: 0.8, prone: true, n: 20 },
    // THE STREET (city/streetlife.js): talking with the hands, on the phone,
    // a smoke outside the office, standing and walking. Appended (indices of
    // the clips above never move).
    { id: "talk", gait: false, pose: "talk", period: 5.6, n: 16 },
    { id: "talkWalk", gait: true, speed: 1.3, overlay: "talkWalk", n: 24 },
    { id: "phone", gait: false, pose: "phone", period: 4.0, n: 6 },
    { id: "phoneWalk", gait: true, speed: 1.3, overlay: "phoneWalk", n: 24 },
    { id: "smoke", gait: false, pose: "smoke", period: 5.2, n: 16 },
    // SOLDIERS (entities/soldier.js + gait.js): the same rig with a rifle
    // carry (`soldier` is copied onto the bake rig as its ch.soldier), the
    // planted-foot gait, a bound's low run and the prone leopard crawl laid
    // on the ground by the rig itself (not the standing walk turned over).
    { id: "rifleIdle", gait: false, period: 4.0, n: 12, soldier: { carry: "low" } },
    { id: "rifleWalk", gait: true, speed: 1.4, n: 24, soldier: { carry: "low" } },
    { id: "patrolWalk", gait: true, speed: 1.3, n: 24, soldier: { carry: "patrol" } },
    { id: "rifleRun", gait: true, speed: 4.2, n: 20, soldier: { carry: "low" } },
    { id: "crouchRun", gait: true, speed: 2.6, n: 20, soldier: { carry: "low", stance: "rush" } },
    { id: "proneCrawl", gait: true, speed: 0.5, n: 20, soldier: { carry: "low", stance: "prone" } },
    // THE PROTEST (city/mob.js): a leader on a bullhorn, and someone filming.
    // `grip`: the bake measures where that fist is (per body), so the
    // instanced horn / phone is drawn IN the hand that holds it.
    { id: "bullhorn", gait: false, pose: "pubBullhorn", period: FIST_P, n: 12, grip: "r" },
    { id: "film", gait: false, pose: "film", period: 4.0, n: 6, grip: "r" },
    // TAKING COVER: crouched on the heels, hands over the head (poses.js
    // coverHead folds the legs itself)
    { id: "coverHead", gait: false, pose: "coverHead", period: 4.0, n: 8 },
    // A SOLDIER IN A FIGHT IS NOT STANDING (NPC War's infantry core: every row
    // has a posture). Kneeling on the mark, and flat on it behind the rifle.
    { id: "rifleKneel", gait: false, period: 4.0, n: 6, soldier: { carry: "high", stance: "crouch", arms: true } },
    { id: "rifleProne", gait: false, period: 4.0, n: 6, soldier: { carry: "low", stance: "prone" } },
    // THE VELVET CLUB (city/club.js): two 128 BPM dance loops (2 beats = 0.9375 s
    // so left/right sway wraps cleanly across the loop boundary).
    { id: "dance", gait: false, pose: "dance", period: 0.9375, n: 16 },
    { id: "danceB", gait: false, pose: "danceB", period: 0.9375, n: 16 },
    // PEOPLE WHO WAIT (poses.js STANDS): the weight on one leg and each his own way
    // with his hands; `idle` is somebody standing to attention.
    { id: "waitEasy", gait: false, stand: "easy", period: 4.0, n: 4 },
    { id: "waitPocket", gait: false, stand: "pocket", pose: "pocket", period: 4.0, n: 4 },
    { id: "waitPockets", gait: false, stand: "pockets", pose: "pockets", period: 4.0, n: 4 },
    { id: "waitFolded", gait: false, stand: "folded", pose: "foldarms", period: 4.0, n: 4 },
    { id: "waitHip", gait: false, stand: "hip", pose: "handHip", period: 4.0, n: 4 },
    { id: "waitFront", gait: false, stand: "front", pose: "handsFront", period: 4.0, n: 4 },
    { id: "waitBack", gait: false, stand: "back", pose: "handsBack", period: 4.0, n: 4 },
    // A CROWD IN TROUBLE (poses.js pubPush ...): leaning into those before him; out of the gas with an arm over his mouth;
    // a hurt man pulled along by his arms (the rate runs backwards: he walks backwards); running bent, hands over his head
    { id: "push", gait: false, pose: "pubPush", period: 1.7, n: 12 },
    { id: "jeer", gait: false, pose: "pubJeer", period: 1.4, n: 12 },
    { id: "coughWalk", gait: true, speed: 1.9, overlay: "pubCough", n: 20 },
    { id: "dragWalk", gait: true, speed: 0.9, overlay: "pubDrag", n: 20 },
    { id: "duckRun", gait: true, speed: 3.4, overlay: "pubDuck", n: 20 },
    // NO TWO WALK ALIKE: `walk` is the easy one, these the others (entities/gait.js walkStyle), [the man's, the woman's],
    // each at its own pace. Whose is whose: walkOf
    { id: "walk2", gait: true, like: ["brisk", "brisk"], n: 24 },
    { id: "walk3", gait: true, like: ["loose", "heels"], n: 24 },
    { id: "walk4", gait: true, like: ["tough", "prim"], n: 24 },
    { id: "walk5", gait: true, like: ["heavy", "heavy"], n: 24 },
    { id: "walk6", gait: true, like: ["tired", "tired"], n: 24 },
    { id: "walk7", gait: true, like: ["old", "old"], n: 24 },
    // his eyes on the phone in his hand, and slower for it
    { id: "readWalk", gait: true, speed: 1.05, overlay: "readWalk", like: ["amble", "amble"], n: 24 },
  ];
  const CLIP_IX = Object.create(null);
  let ROWS = 0;
  for (let i = 0; i < CLIPS.length; i++) {
    const c = CLIPS[i];
    c.index = i; c.row0 = ROWS; ROWS += c.n;
    c.radPerM = 0; c.phase0 = 0; c.rpm = [0, 0];
    CLIP_IX[c.id] = c;
  }
  /* A GAME'S OWN CLIP. addClip({ id, n, period, once, pose(ch, t) }):
     n frames over `period` seconds, each the rig as pose() leaves it, t running
     0..1 in order. `once`: it plays through and STAYS on its last frame (a man
     who has fallen lies there), so its first and last are never blended; the
     phase handed to layer.add is then how far through he is, 0..1, and a rate
     carries him on from there. Before the first bake or ok(); false after.
     (The same id again is the clip that is there.) */
  function addClip(o) {
    if (!o || !o.id || typeof o.pose !== "function") return false;
    if (CLIP_IX[o.id]) return CLIP_IX[o.id].make ? true : false;
    if (BAKE || GPU.ok) return false;
    const n = Math.max(2, o.n | 0);
    if ((ROWS + n) * BODIES.length > 4096 || CLIPS.length > 254) return false;
    const c = { id: o.id, gait: false, n: n, period: o.period > 0 ? +o.period : 1, once: !!o.once, make: o.pose, index: CLIPS.length, row0: ROWS, radPerM: 0, phase0: 0, rpm: [0, 0] };
    ROWS += n; CLIPS.push(c); CLIP_IX[c.id] = c;
    return true;
  }
  /* THEIR HAIR. A cut is an outline from here, and six of them a body cover every cut there is (character.js HAIR_STYLES, `far`:
     which one it is on the man's body and on the woman's). All six lie on the one skull of the baked body and the card shows the
     one its owner wears; the last body draws the like ones as one. The first is what is worn under a hat, and by whoever says nothing. */
  const BODIES = [
    { build: "m", hairStyle: "short", longHair: false, cuts: ["short", "buzz", "curly", "afro", "balding", "long"], tiny: [0, 0, 2, 2, 4, 5] },
    { build: "f", hairStyle: "long", longHair: true, cuts: ["long", "bun", "bob", "pixie", "afro", "curls"], tiny: [0, 1, 2, 1, 4, 0] },
  ];
  const HAIR = 128;                                   // (a part's class: HAIR + a bit for each cut it stands for, and 64 if no helmet goes over it)
  function outline(style, body) {
    const I = style && CBZ.human && CBZ.human.hairInfo ? CBZ.human.hairInfo(style) : null, far = I && I.far ? I.far.split(" ")[body] : style;
    return CBZ.stickLook ? 0 : Math.max(0, BODIES[body].cuts.indexOf(far));
  }
  const SEAT = { cushion: 0.45, floorBelow: 0.45 };   // the seated clips' chair (arena seats read the same kit number)
  // palette slots (aPart.y)
  const S_SKIN = 0, S_SHIRT = 1, S_PANTS = 2, S_HAIR = 3, S_SHOES = 4, S_SLEEVE = 5, S_FIXED = 6;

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
  // looks: {build, skin, shirt, pants, hair, shoes, sleeve, hairStyle, heritage} -> id
  const LOOKS = [], LOOK_IX = new Map();
  function look(o) {
    o = o || {};
    const body = o.build === "f" ? 1 : 0;
    const skin = o.skin != null ? o.skin : 0xba8b6f;
    const shirt = o.shirt != null ? o.shirt : 0x444a52;
    const rec = {
      body: body, skin: skin, shirt: shirt, pants: o.pants != null ? o.pants : 0x2a3446,
      hair: o.hair != null ? o.hair : 0x2a1d16, shoes: o.shoes != null ? o.shoes : 0x2b2b2b,
      sleeve: o.sleeve != null ? o.sleeve : shirt,
    };
    // Keep civilian tailoring independent of uniforms and explicit hat choices.
    const civilian = !!o.civilian && !CBZ.stickLook;
    const seed = (Math.imul(rec.pants ^ rec.shirt, 2654435761) ^ Math.imul(rec.hair ^ rec.shoes, 2246822519)) >>> 0;
    rec.cut = civilian && !o.hatted && rec.sleeve !== skin ? [0, 3, 4, 0, 3, 4, 3, 0][seed & 7] : 0;
    // the cut he wears, here and when he comes near and is a body (o.hairStyle; o.heritage: whose hair it is, and whose face)
    rec.heritage = o.heritage || null;
    rec.style = o.hairStyle || (civilian && CBZ.hairPick ? CBZ.hairPick({ heritage: rec.heritage, skin: skin, fem: !!body, roll: seed | 0 }) : BODIES[body].hairStyle);
    rec.hairCut = outline(rec.style, body);
    const key = rec.cut + "|" + rec.style + "|" + (rec.heritage || "") + "|" + body + "|" + rec.skin + "|" + rec.shirt + "|" + rec.pants + "|" + rec.hair + "|" + rec.shoes + "|" + rec.sleeve;
    rec.civ = civilian; rec.hat = !!o.hatted;
    let id = LOOK_IX.get(key);
    if (id != null) return id;
    rec.ix = [palIndex(rec.skin), palIndex(rec.shirt), palIndex(rec.pants), palIndex(rec.hair), palIndex(rec.shoes), palIndex(rec.sleeve)];
    id = LOOKS.length; LOOKS.push(rec); LOOK_IX.set(key, id);
    return id;
  }

  /* WHICH WALK IS HIS: walkOf(look, like) -> { index, radPerM, like }, the same record every time. `like` is a walk of
     entities/gait.js if somebody knows how he goes (his trade, his company, the real body he had a moment ago); without it his
     look says: the years by his hair, the rest by himself. radPerM is that body's own: a man's stride is longer than a
     woman's, and with one number for both one of them skates. */
  const WALKS = [], NEAREST = { amble: ["easy", "easy"], elder: ["tired", "tired"], march: ["brisk", "brisk"], boots: ["tough", "easy"], drunk: ["tired", "tired"], loose: ["loose", "brisk"], tough: ["tough", "prim"], heels: ["easy", "heels"], prim: ["brisk", "prim"] };
  const DEAL = [["easy", "brisk", "easy", "loose", "heavy", "tired", "easy", "tough", "brisk", "easy"], ["easy", "brisk", "heels", "easy", "prim", "tired", "easy", "heels", "brisk", "heavy"]];
  function greyed(hex) { const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255, hi = Math.max(r, g, b); return hi < 78 || hi - Math.min(r, g, b) > hi * 0.16 ? "" : hi > 135 ? "old" : "elder"; }
  function walkOf(id, like) {
    const lk = LOOKS[id] || LOOKS[0]; if (!lk) return null;
    if (!like) like = lk.like || (lk.like = greyed(lk.hair) || DEAL[lk.body][((Math.imul(lk.shirt ^ lk.hair, 2654435761) ^ Math.imul(lk.pants ^ lk.skin ^ lk.shoes, 1597334677)) >>> 9) % 10]);
    if (!WALKS.length || !WALKS.read) {
      const read = !!BAKE || !bakeSoon() && !!bake(); if (!read && WALKS.length) return walkIn(lk, like);
      WALKS.read = read;
      for (let b = 0; b < BODIES.length; b++) {
        const of = WALKS[b] = Object.create(null);
        for (let i = 0; i < CLIPS.length; i++) { const c = CLIPS[i], l = c.id === "walk" ? "easy" : !c.overlay && c.like && c.like[b]; if (l) of[l] = { index: c.index, radPerM: c.rpm[b] || 4.4, like: l }; }
      }
    }
    return walkIn(lk, like);
  }
  function walkIn(lk, like) { const of = WALKS[lk.body]; return of[like] || of[(NEAREST[like] || NEAREST.amble)[lk.body]] || of.easy; }
  /* IN PLAY THE BAKE IS NOT WAITED FOR. The first marcher who asked how he walks had two bodies and sixty clips recorded in that
     step (a second and more on a phone). True: it is being made a piece at a time; till then a stride is 4.4 rad to the metre. */
  let bakeJ = null;
  function bakeSoon() {
    if (BAKE || !bake.steps || !CBZ.inPieces || CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing" || CBZ.game.mode !== "city") return false;
    if (bakeJ && bakeJ.done) return false;                     // (it failed: whoever asks hears why)
    if (!bakeJ) bakeJ = CBZ.inPieces(bake.steps(), { name: "how a crowd walks", near: true });
    return true;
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
  const GEAR = [], FAR = [];                 // (FAR: farGear(fn), fn(add, ch): the same kit in a few corners for the last two bodies of a `kit` layer)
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
    if (nm === "armBare") return S_SLEEVE;
    if (nm === "legBare") return S_PANTS;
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
  function mergeRig(ch, bones, regionOf, far) {
    // Count once per shape. Fill the final typed buffers directly instead
    // of growing five arrays of boxed numbers and copying every vertex.
    const pieces = [];
    let vertices = 0, indices = 0;
    const skip = { teeth: 1 };
    ch.group.updateMatrixWorld(true);
    for (let b = 0; b < bones.length; b++) {
      const m = bones[b];
      if (!shown(m, ch.group) || skip[m.name] || (far && m.name === "crowd-front")) continue;
      const mat = m.material;
      if (!mat || Array.isArray(mat) || mat.transparent && mat.opacity < 0.9) continue;
      const region = regionOf.get(m) || null;
      if (far && region === "face" && !/^farEyes$/.test(m.name)) continue;   // the brow decal: sub-pixel out there
      const ud = m.userData || {};
      // (hair: its closed shape. The near one is strands cut out by the hair's own shader, which nobody here has)
      const shapes = ud.cgCuts || [(ud.hairLods && ud.hairLods.far) || m.geometry];
      for (let q = 0; q < shapes.length; q++) {
        let geo = shapes[q];
        if (!geo || !geo.attributes || !geo.attributes.position) continue;
        if (!geo.attributes.normal) { geo = geo.clone(); geo.computeVertexNormals(); }
        // GEAR (see gear()): a part only some people wear carries its class in
        // the slot's high bits (slot + 16 * class); the colour slot is the low bits
        const slot = (ud.cgSlot != null ? ud.cgSlot : slotOf(m, region)) + 16 * (ud.cgCuts ? HAIR + (1 << q) + (ud.cgGear === 3 ? 64 : 0) : ud.cgGear | 0);
        pieces.push({ geo, mat, slot, b });
        vertices += geo.attributes.position.count;
        indices += geo.index ? geo.index.count : geo.attributes.position.count;
      }
    }
    const pos = new Float32Array(vertices * 3), nrm = new Float32Array(vertices * 3);
    const col = new Float32Array(vertices * 3), part = new Float32Array(vertices * 2);
    const idx = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let base = 0, next = 0;
    for (const {geo, mat, slot, b} of pieces) {
      const P = geo.attributes.position, N = geo.attributes.normal;
      let c = mat.color ? mat.color : new THREE.Color(1, 1, 1);
      // a decal's white base colour means "the texture decides": the eye line is dark
      if ((slot & 15) === S_FIXED && mat.map && c.r > 0.9 && c.g > 0.9 && c.b > 0.9) c = new THREE.Color(0x2a2220);
      // vertex-painted hardware (entities/combatkit.js's carrier and pads): its own colours
      const VC = (slot & 15) === S_FIXED && mat.vertexColors && geo.attributes.color ? geo.attributes.color : null;
      // bare skin keeps its own record in place of a colour nobody reads: what is shut in, its blood, its lips
      // (entities/faces.js record; world/materials.js draws it: the crowd's face is shaded as a whole body's is)
      // (and hair how deep in it he looks there and how thin it grows, which shows the skin)
      const FX = (slot & 15) === S_SKIN ? geo.attributes.bodyFx : null, plain = (slot & 15) === S_SKIN || (slot & 15) === S_SLEEVE, HX = (slot & 15) === S_HAIR ? geo.attributes.bodyFx : null;

      for (let v = 0; v < P.count; v++) {
        const i = 3 * (base + v), j = 2 * (base + v);
        pos[i] = P.getX(v); pos[i + 1] = P.getY(v); pos[i + 2] = P.getZ(v);
        nrm[i] = N.getX(v); nrm[i + 1] = N.getY(v); nrm[i + 2] = N.getZ(v);
        const color = VC || (FX && FX.getW(v) > 0.01 && FX.getW(v) < 0.26 ? FX : null);
        if (color) { col[i] = color.getX(v); col[i + 1] = color.getY(v); col[i + 2] = color.getZ(v); }
        else if (plain) { col[i + 1] = 0.5; col[i + 2] = 0.3; }
        else if ((slot & 15) === S_HAIR) { if (HX) { col[i] = HX.getX(v); col[i + 1] = HX.getY(v); } }
        else { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
        part[j] = b; part[j + 1] = slot;
      }
      if (geo.index) { const I = geo.index; for (let k = 0; k < I.count; k++) idx[next++] = base + I.getX(k); }
      else for (let k = 0; k < P.count; k++) idx[next++] = base + k;
      base += P.count;
    }
    return { position: pos, normal: nrm, color: col, part, index: idx, verts: vertices, tris: indices / 3 };
  }
  // which of its body's cuts a part of the hair is
  const cutOf = function (slot) { return Math.round(Math.log2(Math.floor(slot / 16 + 0.001) & 63)); }, CLOSE = { buzz: 0.026, balding: 0.030, bun: 0.034, pixie: 0.040, short: 0.040 };
  /* A THIN MAN WITH A FACE. Past ten metres a man of a crowd was five thousand triangles for as long as there was allowance,
     and after that three and a half thousand with two dark marks for eyes; three hundred of them stood behind one another at
     the Mansion's gate on a phone, two million triangles for people of whom one saw a forehead. This is the light body, corner
     by corner gathered into small cells, each part as fine as it is seen (a torso five centimetres, his head whole):
     a fifth of it, and he keeps his brows, his lids, his eyes and his mouth. M = mergeRig(...), bones = the meshes it is of. */
  function thinned(M, bones, regionOf, B) {
    const cellOf = function (m) {
      const n = m.name || "", r = regionOf.get(m) || "";
      if (n === "crowd-front") return 0.004;
      if (m.userData && m.userData.cgGear) return m.userData.cgGear > 8 && m.userData.cgGear < 100 ? 0.05 : 0.018;                       // (a cap; a rifle, a helmet, a spear: thin things)
      return n === "head" ? 0.002 : r === "face" ? 0.004 : r === "head" ? 0.016 : r === "hair" ? 0.05 : r === "hands" ? 0.045 : r === "waist" ? 0.055 : r === "torso" || r === "pelvis" ? 0.085 : r === "shoes" || n === "shoe_sole" ? 0.08 : 0.055;
    };
    // (from the hips down last in the index: of whom one sees only the head and shoulders only the first part is drawn)
    const low = bones.map(function (m) { return /^(pelvis|legsUpper|legsLower|shoes)$/.test(regionOf.get(m) || "") || m.name === "shoe_sole"; }), under = [];
    const s = new THREE.Vector3(), CELL = bones.map(function (m) { const c = cellOf(m); m.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return [c, s.x, s.y, s.z]; });
    const nv = M.position.length / 3, to = new Int32Array(nv).fill(-1), at = new Map(), pos = [], nrm = [], col = [], part = [], num = [], idx = [], had = new Set();
    for (let v = 0; v < nv; v++) {
      const b = M.part[v * 2], C = CELL[b]; if (!C || !C[0]) continue; const x = M.position[v * 3], y = M.position[v * 3 + 1], z = M.position[v * 3 + 2];
      // (a cut that lies on the skin is cut finer than one that stands off it, or the skull comes through)
      const slot = M.part[v * 2 + 1], c = slot >= 16 * HAIR && CLOSE[B.cuts[cutOf(slot)]] || C[0];
      const key = b + ":" + slot + ":" + Math.round(x * C[1] / c) + ":" + Math.round(y * C[2] / c) + ":" + Math.round(z * C[3] / c) + ":" + (M.color[v * 3] > 0.45 ? 1 : 0); let k = at.get(key);
      if (k === undefined) { k = num.length; at.set(key, k); num.push(0); pos.push(0, 0, 0); nrm.push(0, 0, 0); col.push(0, 0, 0); part.push(b, M.part[v * 2 + 1]); }
      num[k]++; for (let i = 0; i < 3; i++) col[k * 3 + i] += M.color[v * 3 + i]; pos[k * 3] += x; pos[k * 3 + 1] += y; pos[k * 3 + 2] += z; nrm[k * 3] += M.normal[v * 3]; nrm[k * 3 + 1] += M.normal[v * 3 + 1]; nrm[k * 3 + 2] += M.normal[v * 3 + 2]; to[v] = k;
    }
    for (let k = 0; k < num.length; k++) { const n = num[k], l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; for (let i = 0; i < 3; i++) { pos[k * 3 + i] /= n; col[k * 3 + i] /= n; nrm[k * 3 + i] /= l; } }
    for (let i = 0; i < M.index.length; i += 3) {
      const a = to[M.index[i]], b = to[M.index[i + 1]], c = to[M.index[i + 2]]; if (a < 0 || b < 0 || c < 0 || a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), key = lo === a ? a + "," + b + "," + c : lo === b ? b + "," + c + "," + a : c + "," + a + "," + b; if (had.has(key)) continue; had.add(key); (low[M.part[M.index[i] * 2]] ? under : idx).push(a, b, c);
    }
    const upper = idx.length; for (let i = 0; i < under.length; i++) idx.push(under[i]);
    return { position: new Float32Array(pos), normal: new Float32Array(nrm), color: new Float32Array(col), part: new Float32Array(part), index: new Uint16Array(idx), verts: num.length, tris: idx.length / 3, upper: upper };
  }
  /* A TUBE ROUND EVERY LIMB. hulls(M): what the light body M (mergeRig) looks like from thirty metres (tiny: from sixty and
     more), as one closed tube a piece: cut across at a few heights, and at each cut a ring of as few corners as will do, set out
     so that it is on the average as wide as the limb there is (three corners on the limb's own radius would be a thin man), with
     the normals of a round thing. In the piece's own space, so it moves with the bone the body has.
     Kinds: [length: x y z, corners round, cuts along it, corners in front | square] */
  const HULL = {
    mid: { torso: ["y", 8, 4], waist: ["y", 7, 2], pelvis: ["y", 6, 3], armsUpper: ["y", 5, 3], armsLower: ["y", 5, 2], hands: ["z", 4, 2], legsUpper: ["y", 5, 3], legsLower: ["y", 5, 3], shoes: ["z", 4, 3], head: ["y", 8, 5], hair: ["y", 8, 4], gear: ["", 5, 3] },
    tiny: { torso: ["y", 5, 3], waist: ["y", 4, 2], pelvis: ["y", 4, 2], armsUpper: ["y", 3, 2], armsLower: ["y", 3, 2], legsUpper: ["y", 4, 2], legsLower: ["y", 4, 2], shoes: ["z", 3, 2], head: ["y", 6, 4], hair: ["y", 6, 3], gear: ["", 4, 2] },
  };
  function hulls(M, bones, regionOf, B, tiny) {
    const K = tiny ? HULL.tiny : HULL.mid, pos = [], nrm = [], col = [], part = [], idx = [], at = bones.map(function () { return new Map(); }), q = new THREE.Quaternion(), t = new THREE.Vector3(), AX = { x: 0, y: 1, z: 2 };
    for (let i = 0; i < M.index.length; i += 3) { const v = M.index[i], A = at[M.part[v * 2]], k = M.part[v * 2 + 1]; let T = A.get(k); if (!T) A.set(k, T = []); T.push(v, M.index[i + 1], M.index[i + 2]); }
    const seen = {}; let small = 0;
    for (let b = 0; b < bones.length; b++) for (const [had, T] of at[b]) {
      const m = bones[b]; let slot = had; const cls = Math.floor(slot / 16 + 0.001), bare = m.name === "armBare", r = m.name === "shoe_sole" ? "sole" : m.name === "farEyes" ? "eyes" : cls && cls !== 3 && cls < HAIR ? "gear" : bare ? "armsLower" : m.name === "legBare" ? "legsLower" : regionOf.get(m) || "";
      if (tiny && cls >= HAIR) { const k = cutOf(slot); if (B.tiny[k] !== k) continue; B.tiny.forEach(function (as, j) { if (as === k && j !== k) slot += 16 * (1 << j); }); }
      const S = new THREE.Vector3(); m.matrixWorld.decompose(t, q, S); const sc = [S.x || 1, S.y || 1, S.z || 1], P = function (v, k) { return M.position[v * 3 + k] * sc[k]; };
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < T.length; i++) for (let k = 0; k < 3; k++) { const x = P(T[i], k); if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
      const c0 = [0, 0, 0]; for (let i = 0; i < T.length; i++) for (let k = 0; k < 3; k++) c0[k] += M.color[T[i] * 3 + k] / T.length;
      const put = function (x, y, z, nx, ny, nz) { pos.push(x / sc[0], y / sc[1], z / sc[2]); nrm.push(nx / sc[0], ny / sc[1], nz / sc[2]); col.push(c0[0], c0[1], c0[2]); part.push(b, slot); return pos.length / 3 - 1; };
      if (r === "eyes") continue; // Both distant faces are fitted to the skull below.
      const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], big = Math.max(size[0], size[1], size[2]);
      if (r === "gear" && (big < (tiny ? 0.24 : 0.14) || ++small > (tiny ? 10 : 24))) continue;      // (a pouch, a buckle)
      const k = K[r]; if (!k) continue;
      const nth = seen[r] = (seen[r] || 0) + 1, neck = r === "torso" && nth > 1;                      // (the second piece of the trunk is the collar)
      const a = k[0] ? AX[k[0]] : size.indexOf(big), u = (a + 1) % 3, v = (a + 2) % 3, N = neck ? (tiny ? 3 : 5) : k[1], R = neck ? 2 : k[2], F = Math.PI / (N * Math.sin(Math.PI / N));
      const ring = [], limb = /^(arms|legs)/.test(r);
      for (let j = 0; j < R; j++) {
        const f = r === "torso" && !neck ? (R === 4 ? [0, 0.4, 0.82, 1] : [0, 0.76, 1])[j] : j / (R - 1), pt = [],
          // (a head: his neck, his jaw, mouth, eyes, brow, by the head's own measure, chin 0 .. crown .60)
          h = r === "head" ? ((R === 4 ? [-0.16, 0.03, 0.30, 0.52] : [-0.16, 0.02, 0.15, 0.33, 0.52])[j] - 0.30) * sc[1] : lo[a] + (0.035 + (r === "hair" ? 0.89 : 0.93) * f) * size[a];
        for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) {
          const A = T[i + e], B = T[i + (e + 1) % 3], ha = P(A, a) - h, hb = P(B, a) - h; if (ha > 0 === hb > 0) continue;
          const g = ha / (ha - hb); pt.push(P(A, u) + (P(B, u) - P(A, u)) * g, P(A, v) + (P(B, v) - P(A, v)) * g);
        }
        if (pt.length < 6) continue;
        let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < pt.length; i += 2) { u0 = Math.min(u0, pt[i]); u1 = Math.max(u1, pt[i]); v0 = Math.min(v0, pt[i + 1]); v1 = Math.max(v1, pt[i + 1]); }
        const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, L = [];
        // (a corner straight behind for five and seven: the flat side is the face's and the chest's)
        for (let i = 0; i < N; i++) { const w = (i + 0.5) / N * TAU + (a === 1 ? -Math.PI / 2 : 0), du = Math.cos(w), dv = Math.sin(w); let far = 0;
          // (hair is open before the face: where there is none in this direction the tube goes inside the skull)
          if (r === "hair") { const wide = Math.cos(Math.PI / N * 1.05); for (let n = 0; n < pt.length; n += 2) { const x = pt[n] - cu, y = pt[n + 1] - cv, l = Math.hypot(x, y); if (x * du + y * dv > l * wide) far = Math.max(far, l); } far = far ? far * (tiny ? 1.1 : 1.04) : (u1 - u0) * 0.2; }
          else { for (let n = 0; n < pt.length; n += 2) far = Math.max(far, (pt[n] - cu) * du + (pt[n + 1] - cv) * dv); far *= F * (limb && (j === 0 || j === R - 1) ? 0.95 : 1); if (N === 4 && a === 2) far *= 1.1; if (r === "head") far *= 0.94; else if (r === "legsUpper" || r === "legsLower") far *= tiny ? 1.16 : 1.06; else if (cls > 8) far *= tiny ? 1.2 : 1.12; } L.push(cu + du * far, cv + dv * far, du, dv, far); }
        ring.push({ h: h + (limb ? 0 : j === 0 ? -0.03 : j === R - 1 ? (r === "hair" ? 0.075 : 0.03) : 0) * size[a], L: L, r: (u1 - u0 + v1 - v0) / 4 });
      }
      if (ring.length < 2) continue;
      // the face stays the face: the hair's front, where the light body has none of it, is not closed over it
      const base = pos.length / 3, n3 = [0, 0, 0], p3 = [0, 0, 0];
      for (let j = 0; j < ring.length; j++) {
        const g = ring[j], A = ring[Math.max(0, j - 1)], B = ring[Math.min(ring.length - 1, j + 1)]; let sl = -(B.r - A.r) / Math.max(1e-4, B.h - A.h); if (j === 0) sl = Math.min(sl, -0.5); if (j === ring.length - 1) sl = Math.max(sl, r === "head" || r === "hair" ? 1.2 : 0.5);
        for (let i = 0; i < N; i++) { p3[a] = g.h; p3[u] = g.L[i * 5]; p3[v] = g.L[i * 5 + 1]; const l = Math.hypot(1, sl); n3[a] = sl / l; n3[u] = g.L[i * 5 + 2] / l; n3[v] = g.L[i * 5 + 3] / l; put(p3[0], p3[1], p3[2], n3[0], n3[1], n3[2]); }
      }
      for (let j = 0; j + 1 < ring.length; j++) for (let i = 0; i < N; i++) { const p = base + j * N + i, o = base + j * N + (i + 1) % N; idx.push(p, o, o + N, p, o + N, p + N); }
      if (r === "head" && slot === S_SKIN) {
        // The features lie on the tube's own front, wherever its corners are, so they follow
        // the simplified jaw. x, u and z in the head's own units.
        const front = (g, x) => { let z = -1e9; for (let i = 0; i < N; i++) { const A = i * 5, B = (i + 1) % N * 5, xa = g.L[A + 1], xb = g.L[B + 1]; if ((x - xa) * (x - xb) <= 0 && xa !== xb) z = Math.max(z, g.L[A] + (g.L[B] - g.L[A]) * (x - xa) / (xb - xa)); } return z; };
        const point = (x, u, out, tone, a, b, c) => {
          const h = (u - 0.30) * sc[1];
          let j = 1; while (j < ring.length - 1 && ring[j].h < h) j++;
          const A = ring[j - 1], B = ring[j], t = (h - A.h) / (B.h - A.h);
          const k = put(x * sc[0], h, front(A, x * sc[0]) * (1 - t) + front(B, x * sc[0]) * t + out * sc[2], 0, 0, 1);
          part[k * 2 + 1] = tone; col[k * 3] = a; col[k * 3 + 1] = b; col[k * 3 + 2] = c;
          return k;
        };
        const line = (x, u, w, h, tilt, tone, e, m, l) => {
          const v = point(x - w, u - tilt, 0.020, tone, e, m, l);
          point(x, u - h, 0.020, tone, e, m, l);
          point(x + w, u + tilt, 0.020, tone, e, m, l);
          point(x, u + h, 0.020, tone, e, m, l);
          idx.push(v, v + 1, v + 3, v + 1, v + 2, v + 3);
        };
        for (const side of [-1, 1]) {
          line(side * 0.108, 0.303, 0.050, 0.019, side * 0.005, S_FIXED, 0.03, 0.026, 0.024);
          line(side * 0.108, 0.360, 0.060, 0.010, side * 0.006, S_HAIR, 0, 0, 0);
        }
        const tip = point(0, 0.205, 0.050, S_SKIN, 0, 0.62, 0.3);
        point(-0.055, 0.180, 0.004, S_SKIN, 0.7, 0.5, 0.3); point(0.055, 0.180, 0.004, S_SKIN, 0.7, 0.5, 0.3);
        point(0, 0.310, 0.006, S_SKIN, 0, 0.5, 0.3);
        idx.push(tip, tip + 1, tip + 2, tip, tip + 3, tip + 1, tip, tip + 2, tip + 3);
        line(0, 0.113, 0.082, 0.022, 0, S_SKIN, 0.15, 0.55, 0.62);
      }
      const low = r === "pelvis" || r === "head" || r === "gear" || r === "shoes" || r === "hands", top = base + (ring.length - 1) * N;       // (the ends nobody sees are left open)
      if (!limb && r !== "waist") for (let i = 1; i + 1 < N; i++) idx.push(top, top + i, top + i + 1);
      if (low) for (let i = 1; i + 1 < N; i++) idx.push(base, base + i + 1, base + i);
    }
    return { position: new Float32Array(pos), normal: new Float32Array(nrm), color: new Float32Array(col), part: new Float32Array(part), index: new Uint16Array(idx), verts: pos.length / 3, tris: idx.length / 3 };
  }
  /* WHAT IS CARRIED, FROM AFAR: a cap, a brimmed hat, a rifle on his back, a rifle in his hands, on the last two bodies, for the
     layers that ask for it (layer({kit: true})); gearCode cap / brim / slung / held says who has which. In the space of the
     bone it hangs on, so it nods and leans with him. */
  const KIT = 101, OUT_MIN = 0.075;
  function carried(ch, bones, reg, far) {
    const head = (reg.head || []).find(function (m) { return bones.indexOf(m) >= 0; }), chest = (reg.torso || []).find(function (m) { return bones.indexOf(m) >= 0; });
    if (!head || !chest) return null;
    ch.group.updateMatrixWorld(true);
    // the skull with its hair on, as the far body has it: its upper hand's breadth
    const v = new THREE.Vector3(), pts = [], hb = bones.indexOf(head); let top = -1e9;
    for (let k = 0; k < far.verts; k++) { const b = far.part[k * 2], sl = far.part[k * 2 + 1], c = Math.floor(sl / 16 + 0.001); if (b !== hb && !((sl & 15) === S_HAIR && (c < HAIR || c & 1))) continue; v.fromArray(far.position, k * 3).applyMatrix4(bones[b].matrixWorld); pts.push(v.x, v.y, v.z); if (v.y > top) top = v.y; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k < pts.length; k += 3) if (pts[k + 1] > top - 0.12) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); z0 = Math.min(z0, pts[k + 2]); z1 = Math.max(z1, pts[k + 2]); }
    if (!(x1 > x0)) return null;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(0.09, Math.min(0.13, ((x1 - x0) + (z1 - z0)) / 4));
    const pos = [], nrm = [], col = [], part = [], I = new THREE.Matrix4(), n = new THREE.Vector3();
    const hue = new THREE.Color();
    const add = function (geo, bone, cls, slot, hex) {
      if (hex) hue.setHex(hex); else hue.setRGB(0.03, 0.031, 0.034);
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, b = bones.indexOf(bone), s = new THREE.Vector3(); I.copy(bone.matrixWorld).invert(); bone.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(I); n.fromBufferAttribute(N, i).transformDirection(I); pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); col.push(hue.r, hue.g, hue.b); part.push(b, slot + 16 * cls); }
    };
    const cyl = function (a, b, h, y) { return new THREE.CylinderGeometry(a, b, h, 6, 1, false).translate(cx, y, cz); };
    add(cyl(r * 0.92, r + 0.02, 0.12, top - 0.035), head, KIT, S_GEAR);
    add(cyl(r * 0.8, r + 0.015, 0.19, top + 0.015), head, KIT + 1, S_GEAR); add(cyl(r + 0.14, r + 0.14, 0.03, top - 0.075), head, KIT + 1, S_GEAR);
    const rod = function (a, b) { const d = b.clone().sub(a), L = d.length(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L))); return new THREE.BoxGeometry(OUT_MIN, L, OUT_MIN).applyMatrix4(m).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
    // (as city/slung.js hangs it on the same body: thirty degrees off upright, the muzzle past his right shoulder)
    const on = ch.body || ch.group, f = ch.look && ch.look.build === "f", A = on.localToWorld(new THREE.Vector3(0.32, f ? 1.08 : 1.15, -0.21)), B = on.localToWorld(new THREE.Vector3(-0.28, f ? 2.11 : 2.18, -0.21));
    add(rod(A, B), chest, KIT + 2, S_FIXED);
    const sh = top - 0.47; add(rod(new THREE.Vector3(-0.17, sh, 0.17), new THREE.Vector3(0.12, sh - 0.52, 0.72)), chest, KIT + 3, S_FIXED);
    for (let i = 0; i < FAR.length; i++) { try { FAR[i](add, ch); } catch (e) { BAKE_WHY = "far gear: " + (e && e.message); } }
    return { position: new Float32Array(pos), normal: new Float32Array(nrm), color: new Float32Array(col), part: new Float32Array(part) };
  }
  // a body with what is carried on it, for the card
  function withKit(L, K) {
    if (!K) return L; const j = function (a, b) { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }, n = L.verts, m = K.position.length / 3, idx = new Uint16Array(L.index.length + m); idx.set(L.index); for (let i = 0; i < m; i++) idx[L.index.length + i] = n + i;
    return { position: j(L.position, K.position), normal: j(L.normal, K.normal), color: j(L.color, K.color), part: j(L.part, K.part), index: idx, verts: n + m, tris: idx.length / 3 };
  }
  /* WHAT THEY HAVE ON THEIR HEADS. Whole bodies wear caps, and those behind them were all bareheaded: one saw where the one
     ended and the other began. Two real hats (entities/headwear.js) hang on the baked body, and gearCode({hatKind, hat: colour})
     says who wears which. (The hair is not pressed under them: whoever has none on has his hair as it is.) */
  // Selectors 3 and 4 use the existing optional-gear path on bareheaded
  // civilians only. A fitted shirt front rides the chest bone (whoever comes near
  // wears the garment itself: city/outfits.js LOOKS_AS). No extra instance
  // attributes, programs or crowd draws.
  const fronts = new WeakMap();
  let cloth = null;
  function wearFront(ch, cut) {
    const torso = ch.skinSlots && ch.skinSlots.torso && ch.skinSlots.torso[0];
    if (!cut || !torso || !torso.geometry || CBZ.stickLook) return;
    const source = torso.geometry;
    let choices = fronts.get(source);
    if (!choices) { choices = []; fronts.set(source, choices); }
    if (!choices[cut]) {
      // Sample the actual chest surface at the fold lines once per build.
      // This keeps the seams outside both a slim and a stocky shirt.
      const ray = new THREE.Raycaster(), dummy = new THREE.Mesh(source, torso.material);
      const pos = [], colors = [], index = [];
      const cream = new THREE.Color(0xd8d2c3), seam = new THREE.Color(0x33383f), edge = new THREE.Color(0x76777a);
      const zip = cut === 4;
      if (!source.boundingBox) source.computeBoundingBox();
      const box = source.boundingBox;
      const heights = [0.08, 0.27, 0.46, 0.57, 0.67, 0.77, 0.84].map(h => box.min.y + h * (box.max.y - box.min.y));
      for (let j = 0; j < heights.length; j++) {
        const y = heights[j], width = zip ? 0.007 : [0.05, 0.041, 0.046, 0.054, 0.065, 0.082, 0.098][j];
        const fold = zip ? (j < 5 ? 0.019 : j === 5 ? 0.047 : 0.083) : width + (j > 3 ? 0.034 : 0.014);
        const row = [-fold, -width, 0, width, fold];
        for (let i = 0; i < row.length; i++) {
          ray.ray.origin.set(row[i], y, 1);
          ray.ray.direction.set(0, 0, -1);
          const hit = ray.intersectObject(dummy, false)[0];
          if (!hit || hit.point.z < 0) return;
          const k = pos.length / 3;
          pos.push(row[i], y, hit.point.z + (i === 0 || i === 4 ? 0.007 : 0.013));
          const tone = i === 0 || i === 4 ? seam : zip && i !== 2 ? edge : cream;
          colors.push(tone.r, tone.g, tone.b);
          if (j && i) index.push(k - 6, k - 5, k, k - 6, k, k - 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(index); geo.computeVertexNormals(); geo._shared = true;
      choices[cut] = geo;
    }
    if (!cloth) { cloth = new THREE.MeshLambertMaterial({ vertexColors: true }); cloth._shared = true; }
    const m = new THREE.Mesh(choices[cut], cloth);
    m.name = "crowd-front"; m.userData.cgGear = 8 + cut; m.userData.cgSlot = S_FIXED;
    torso.add(m);
  }
  // (gearCode hatKind: 1 a cap, 2 a knitted one, 5 a paper crown, 6 a beret; 3 and 4 are shirt fronts, SHIRTS above)
  const HATS = CBZ.stickLook ? [] : [["ballcap", 1], ["beanie", 2], ["crown", 5], ["beret", 6]];
  function hang(ch) {
    const HW = CBZ.headwear; if (!HW || !ch.neck) return;
    for (let k = 0; k < HATS.length; k++) {
      try {
        // These are independent meshes with a per-instance visibility bit.
        // The wearer path would re-cut hair under a hat we detach immediately.
        const lod = k || ch._hw || HAT ? 1 : 0;
        const g = HW.build(HATS[k][0], { form: ch.headForm, lod, color: 0x808080 }); if (!g) continue;
        ch.neck.add(g);
        g.scale.setScalar(((ch.profile && ch.profile.headSize) || 0.6) / 0.6);
        g.traverse(function (o) { if (o.isMesh) { o.visible = true; o.userData.cgGear = 8 + HATS[k][1]; o.userData.cgSlot = S_GEAR; } });
        g.scale.multiplyScalar(1.03);
      } catch (e) { BAKE_WHY = "hat: " + (e && e.message); }
    }
    if (HW.setLod) HW.setLod(ch, 1);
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
        skin: 0xba8b6f, torso: 0x8a939c, collar: 0x8a939c, arms: 0x8a939c, legs: 0x2a3446, hair: 0x2a1d16, shoes: 0x2b2b2b });
      // GEAR: a host page's own kit (NPC War's helmet and rifle) hung on the
      // bake rig, tagged with the class that shows it per instance
      for (let gi = 0; gi < GEAR.length; gi++) { try { GEAR[gi](ch, B); } catch (e) { BAKE_WHY = "gear: " + (e && e.message); } }
      hang(ch);
      { const h = ch.skinSlots && ch.skinSlots.hair && ch.skinSlots.hair[0], G = CBZ.human.geometry, ud = h && h.userData;
        if (ud && ud.hairS && G && G.hair && !CBZ.stickLook) { ud.cgCuts = []; for (const id of B.cuts) { yield; ud.cgCuts.push(G.hair(id, ud.hairS, true, ud.hairYoke)); } } }
      wearFront(ch, 3); wearFront(ch, 4);
      // visit both tiers first so every mesh either tier draws exists, then list the bones
      if (ch.setHandLod) { ch.setHandLod(2); ch.setHandLod(1); }
      /* THE NEAR MESH HAS A FACE. It was cut with the far head, the skull of a
         few hundred corners with its eyes drawn on, and it is what stands ten
         metres off in a war or a march. It takes the middle head (character.js
         faceDress): sockets, lids, eyes, lips. The far mesh keeps the light. */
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
      if (ch.setHandLod) ch.setHandLod(1);
      maxBones = Math.max(maxBones, bones.length);
      // (every piece of every tier is recorded, and a hidden branch keeps the
      // matrices it had: core/matrixskip.js. One head's eyes stood in the air
      // where he had been built, while the head walked off)
      for (let k = 0; k < bones.length; k++) for (let o = bones[k]; o && o !== ch.group; o = o.parent) if (o.visible === false) o.visible = true;
      const far = mergeRig(ch, bones, regionOf, true), kit = carried(ch, bones, reg, far);
      rigs.push({ ch: ch, bones: bones, lod: [lod1, lodM, mid ? thinned(lodM, bones, regionOf, B) : far, hulls(far, bones, regionOf, B, false), hulls(far, bones, regionOf, B, true)], kit: kit });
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
      // (a telephone, a bullhorn: the thing's own middle)
      const how = CBZ.carry && (C.id === "film" ? "film" : C.id === "bullhorn" ? "horn" : ""), horn = how === "horn" ? CBZ.carry.model("bullhorn") : null;
      const gp = how ? CBZ.carry.still(ch, how, "r", horn ? horn.userData.hold : undefined) : CBZ.charGripAt(ch, C.grip, new THREE.Vector3());
      if (!gp) return;
      ch.group.worldToLocal(gp);
      const rec = { x: gp.x, y: gp.y, z: gp.z };
      if (C.id === "sign" || C.id === "signWalk") {
        const gpr = CBZ.charGripAt(ch, "r", new THREE.Vector3());
        if (gpr) { ch.group.worldToLocal(gpr); rec.r = { x: gpr.x, y: gpr.y, z: gpr.z }; }
      }
      (C.gripAt || (C.gripAt = []))[b] = rec;
    }
    const due = CBZ.pacer ? CBZ.pacer(3) : function () { return false; };
    for (let b = 0; b < rigs.length; b++) {
      const R = rigs[b], ch = R.ch;
      // Opt into gait.js's virtual treadmill: bake() runs lazily inside live
      // Gang City gameplay where gait.js blocks treadmill mode on live city rigs.
      ch.gaitDir = { x: 0, z: 1 };
      for (let c = 0; c < CLIPS.length; c++) {
        yield; due(true);
        const C = CLIPS[c], row0 = b * ROWS + C.row0;
        // Only the unrecorded second for settling a stationary pose can
        // use larger steps. Gait uses planted feet and a 60 Hz phase probe.
        // Keep every output frame on the original clip clock.
        const settle = C.gait ? 60 : 12, dt0 = 1 / settle;
        if (C.make) {
          ch.pose = null; ch.sitting = false; ch.seatRef = null; ch.soldier = null; ch.crouch = false; ch.pronePose = false; ch.phase = 0;
          if (CBZ.gait && CBZ.gait.reset) CBZ.gait.reset(ch);
          for (let w = 0; w < settle; w++) { CBZ.animChar(ch, 0, dt0); if (due()) { yield; due(true); } }
          try { for (let k = 0; k < C.n; k++) { if (due()) { yield; due(true); } C.make(ch, C.once ? k / (C.n - 1) : k / C.n); record(R, row0 + k, null); } }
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
        const like = C.like ? C.like[b] : "easy", WS = CBZ.walkStyle;
        if (WS) { ch._wsR = 0.2; WS.know(ch, { style: like }); }
        const speed = C.gait ? (C.speed || (WS ? WS.list[like].pace : 1.3)) : 0;
        for (let w = 0; w < settle; w++) {
          CBZ.animChar(ch, speed, dt0);
          if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dt0, speed);
          if (C.sit && C.pose) snapPose(ch, C.pose, ch._pubT + dt0, 0);
          if (due()) { yield; due(true); }
        }
        if (C.gait) {
          // one frame = exactly 1/n of a stride cycle
          const p0 = ch.phase;
          CBZ.animChar(ch, speed, dt0);
          const dPh = Math.max(1e-4, ch.phase - p0);
          const dtF = (TAU / C.n) / dPh * dt0;
          C.period = dtF * C.n;
          C.radPerM = C.rpm[b] = TAU / (C.period * speed);
          ch.phase = 0;
          for (let w = 0; w < C.n; w++) { CBZ.animChar(ch, speed, dtF); if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dtF, speed); if (due()) { yield; due(true); } }   // re-settle at the bake step
          // start the record where the phase wraps (within half a frame of 0
          // mod 2pi): frame k <-> rig phase phase0 + 2pi*k/n
          const half = (TAU / C.n) * 0.5;
          for (let guard = 0; guard < C.n * 2; guard++) {
            const ph = ((ch.phase % TAU) + TAU) % TAU;
            if (ph < half || ph > TAU - half) break;
            CBZ.animChar(ch, speed, dtF);
            if (C.overlay) snapPose(ch, C.overlay, ch._pubT + dtF, speed);
            if (due()) { yield; due(true); }
          }
          const ph0 = ((ch.phase % TAU) + TAU) % TAU;
          C.phase0 = ph0 > Math.PI ? ph0 - TAU : ph0;
          for (let k = 0; k < C.n; k++) {
            if (C.overlay) snapPose(ch, C.overlay, k * dtF, speed);
            if (k === 0) recordGrip(C, ch, b);
            record(R, row0 + k, C.prone ? PRONE : null);
            CBZ.animChar(ch, speed, dtF);
            if (due()) { yield; due(true); }
          }
        } else {
          const dtF = C.period / C.n;
          for (let w = 0; w < C.n; w++) { CBZ.animChar(ch, 0, dtF); if (C.sit && C.pose) snapPose(ch, C.pose, w * dtF, 0); if (due()) { yield; due(true); } }
          for (let k = 0; k < C.n; k++) {
            if (C.pose) snapPose(ch, C.pose, k * dtF, 0);
            if (k === 0) recordGrip(C, ch, b);
            record(R, row0 + k, C.down ? DOWN : null);
            CBZ.animChar(ch, 0, dtF);
            if (due()) { yield; due(true); }
          }
        }
      }
      ch.sitting = false; ch.seatRef = null; ch.pose = null; ch.standWay = null; if (CBZ.stands) CBZ.stands.clear(ch, 0);
      ch.soldier = null; ch.crouch = false; ch.pronePose = false;
    }
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    BAKE = {
      width: W, height: H, data: data, bones: maxBones, rowsPerBody: ROWS,
      bodies: rigs.map(function (R, b) { return { build: BODIES[b].build, bones: R.bones.length, lod: R.lod, kit: R.kit }; }),
      ms: +(t1 - t0).toFixed(1),
    };
    for (let b = 0; b < rigs.length; b++) rigs[b].ch = null;   // the bake rigs are garbage now
    if (CBZ.packImage) CBZ.packImage({ image: BAKE });         // (read once more, when the first crowd is drawn)
    return BAKE;
  });
  function drained(g) { return function () { const it = g.apply(this, arguments); let r; do r = it.next(); while (!r.done); return r.value; }; }      // (a page without config.js)
  function layout() {
    return {
      vat: { width: (BAKE ? BAKE.width : 0), height: ROWS * BODIES.length, rowsPerBody: ROWS, clips: CLIPS.length, format: "RGBA32F" },
      palette: { width: PAL_N, height: 1 },
    };
  }

  // ---------------------------------------------------------------- GPU side
  const BLOB_R = { phone: 34, tablet: 45 }[DEVICE] || 62;      // (m: how far off the dark under a body is drawn)
  const FADE_T = 0.4;                     // (seconds of an exchange: NOBODY CHANGES FORM AT ONCE, below)
  const BLEND_T = 0.24;                   // (seconds from one thing he does to the next: NOBODY JUMPS FROM ONE POSE INTO ANOTHER, below)
  const GPU = { tried: false, ok: false, why: "", boneTex: null, mat: null, depth: null, blob: null, geos: null, U: null, maxTex: 0 };
  const GLSL_TURN = "vec3 cgTurn(vec3 p, float w) { float c = cos(w), s = sin(w); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }";
  const GLSL_SKIN = [
    "uniform highp sampler2D uBones;",
    "uniform vec4 uBoneSize;",            // w, h, 1/w, 1/h
    "uniform sampler2D uPalette;",
    "uniform float uTime;",
    "attribute vec4 iPos;",               // x y z yaw
    "attribute vec4 iAnim;",              // row0, frames, phase (cycles), rate (cycles/s)
    "attribute vec4 iPrev;",              // the same of what he did before: he goes over from it in BLEND_T
    "attribute vec4 iLook;",              // palette: skin shirt pants, hair + 256 x his cut
    "attribute vec4 iLook2;",             // palette: shoes sleeve, how broad he is, scale
    "vec4 cgT(float c, float r) { return texture2D(uBones, vec2((c + 0.5) * uBoneSize.z, (r + 0.5) * uBoneSize.w)); }",
    "vec3 cgPal(float i) { return texture2D(uPalette, vec2((i + 0.5) / 256.0, 0.5)).rgb; }",
    "float cgFrame(vec4 an, out float r1, out float a) {",
    "  float n = max(abs(an.y), 1.0);",
    // (frames written negative: a clip that plays once and stays on its last)
    "  if (an.y < 0.0) {",
    "    float g = clamp(an.z + uTime * an.w, 0.0, 1.0) * (n - 1.0);",
    "    float g0 = floor(g); a = g - g0;",
    "    r1 = an.x + min(g0 + 1.0, n - 1.0);",
    "    return an.x + g0;",
    "  }",
    "  float f = fract(an.z + uTime * an.w) * n;",
    "  float f0 = floor(f); a = f - f0;",
    "  r1 = an.x + mod(f0 + 1.0, n);",
    "  return an.x + f0;",
    "}",
    // the bone c as it stands now, half way from what he did before if he has just begun
    "void cgBone(float c, float since, out vec4 m0, out vec4 m1, out vec4 m2) {",
    "  float r1, a; float r0 = cgFrame(iAnim, r1, a);",
    "  m0 = mix(cgT(c, r0), cgT(c, r1), a); m1 = mix(cgT(c + 1.0, r0), cgT(c + 1.0, r1), a); m2 = mix(cgT(c + 2.0, r0), cgT(c + 2.0, r1), a);",
    "  float k = since < -1.0 ? 1.0 : clamp(since / " + BLEND_T.toFixed(2) + ", 0.0, 1.0);",
    "  if (k < 0.999) {",
    "    k = k * k * (3.0 - 2.0 * k); r0 = cgFrame(iPrev, r1, a);",
    "    m0 = mix(mix(cgT(c, r0), cgT(c, r1), a), m0, k); m1 = mix(mix(cgT(c + 1.0, r0), cgT(c + 1.0, r1), a), m1, k); m2 = mix(mix(cgT(c + 2.0, r0), cgT(c + 2.0, r1), a), m2, k);",
    "  }",
    "}",
    GLSL_TURN,
  ].join("\n");
  // THE GPU CARRIES A MOVING PERSON BETWEEN RE-CUTS: iVel = (vx, vz, t0) is
  // the velocity at the cut and the GPU clock then. A crowd of thousands is
  // re-cut a few times a second, not every frame; between cuts each body
  // walks on along its own velocity (capped at 0.6 s), its legs on its own
  // rate-driven gait.
  const GLSL_VEL = "attribute vec4 iVel;\nvec3 cgBase() { return iPos.xyz + vec3(iVel.x, 0.0, iVel.y) * clamp(uTime - iVel.z, 0.0, 0.6); }\n" +
    // iPos.w = the heading at the cut (-pi..pi) + 16 x how fast he turns, in tenths of a radian a second
    "float cgW() { float k = floor((iPos.w + 8.0) / 16.0); return iPos.w - 16.0 * k + 0.1 * k * clamp(uTime - iVel.z, 0.0, 0.15); }\n" +
    // iFade.y = when he began what he does now; .x = when he began to change form (GPU clock) + 10000 x how: 1 coming, 2 going, 3 and 4 the same over (or off) his own body
    "attribute vec2 iFade;\nvarying float vFade;\nvoid cgFade() { float m = floor(iFade.x / 10000.0), t = uTime - (iFade.x - m * 10000.0); if (t < -1.0) t = 9.0;\n" +
    "  float a = clamp(t / " + FADE_T.toFixed(2) + ", 0.0, 1.0); vFade = m < 0.5 ? 1.0 : mod(m, 2.0) > 0.5 ? a : 2.0 + a; }\n";
  const GLSL_FADE_POS = "#include <project_vertex>\ncgFade();\nif (vFade > 2.999) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n" +
    "else if (iFade.x > 29999.0) { vec4 cq = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 0.35, -0.2), 1.0); gl_Position.z = cq.z / cq.w * gl_Position.w; }";
  const GLSL_FADE_CUT = "#include <clipping_planes_fragment>\nif (vFade < 0.999) { if (cbzDither(gl_FragCoord.xy) >= vFade) discard; } else if (vFade > 1.5 && cbzDither(gl_FragCoord.xy) < vFade - 2.0) discard;";
  // WHAT THIS PERSON WEARS: iVel.w = gear code (bit 0 helmet, bit 1 rifle, bit 2 kit,
  // bit 3 the rifle is the second one, bits 4..7 a cap, a brimmed hat, a long gun slung, one held
  // (on the far bodies of a layer with `kit`: carried()), bits 8..15 the helmet's or hat's palette index);
  // a part's class is aPart.y / 16
  // HATS (HATS above; Stick City's own, entities/stickman.js): class 8 + k is hat k, worn when
  // the instance's hat selector (iVel.w bits 16+) is k
  const GLSL_HAT = "  if (g > 7.5) return abs(g - 8.0 - floor(iVel.w / 65536.0)) < 0.5;\n";
  // (iLook.w: his hair's colour, and 256 x which cut it is: THEIR HAIR)
  const GLSL_GEAR = "bool cgWorn() {\n  float g = floor(aPart.y / 16.0 + 0.001);\n  if (g < 0.5) return true;\n" +
    "  if (g > 127.5) { float h = g - 128.0, off = step(63.5, h); return mod(floor((h - 64.0 * off) / exp2(floor(iLook.w / 256.0)) + 0.001), 2.0) > 0.5 && off * mod(iVel.w, 2.0) < 0.5; }\n" +
    "  if (g > 100.5) return mod(floor(iVel.w / exp2(g - 97.0) + 0.001), 2.0) > 0.5;\n" + GLSL_HAT +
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
    // Keep one owner of the bone atlas. Otherwise BAKE retains the original
    // pixels after the texture packs them. The image restores them on demand.
    if (CBZ.isMobileDevice) {
      const image = bt.image;
      Object.defineProperty(B, "data", { configurable: true, enumerable: true,
        get() { return image.data; }, set(v) { image.data = v; } });
    }
    GPU.boneTex = bt;
    palData = new Uint8Array(PAL_N * 4);
    for (let i = 0; i < palHex.length; i++) { const h = palHex[i]; palData[i * 4] = (h >> 16) & 255; palData[i * 4 + 1] = (h >> 8) & 255; palData[i * 4 + 2] = h & 255; palData[i * 4 + 3] = 255; }
    palTex = new THREE.DataTexture(palData, PAL_N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    palTex.magFilter = palTex.minFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.needsUpdate = true;
    const U = GPU.U = {
      uBones: { value: bt }, uBoneSize: { value: new THREE.Vector4(B.width, B.height, 1 / B.width, 1 / B.height) },
      uPalette: { value: palTex }, uTime: { value: 0 }, uCast: { value: new THREE.Vector4(0, 1, 1, 0) },
    };
    // ---- the material of all five bodies, every layer
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    mat._shared = true;
    const give = function (sh) { sh.uniforms.uBones = U.uBones; sh.uniforms.uBoneSize = U.uBoneSize; sh.uniforms.uPalette = U.uPalette; sh.uniforms.uTime = U.uTime; };
    const SKIN = "#include <common>\n" + GLSL_SKIN + "\n" + GLSL_VEL + "\nattribute vec2 aPart;\nvec3 cgP; vec3 cgN;\n" + GLSL_GEAR +
      "void cgSkin() {\n" +
      "  if (!cgWorn()) { cgP = cgBase(); cgN = vec3(0.0, 1.0, 0.0); return; }\n" +
      "  vec4 m0, m1, m2; cgBone(aPart.x * 3.0, uTime - iFade.y, m0, m1, m2);\n" +
      "  vec4 p = vec4(position, 1.0);\n" +
      "  float w = cgW(); vec3 q = vec3(dot(m0, p), dot(m1, p), dot(m2, p)); q.x *= iLook2.z;\n" +
      // (nobody stands like a post: his weight goes from one foot to the other, his own time and way; none of it at the feet)
      "  float sw = uTime * (0.7 + 0.5 * fract(iPos.x * 1.37)) + iPos.x * 5.3 + iPos.z * 3.1; q.x += 0.011 * q.y * q.y * sin(sw); q.z += 0.007 * q.y * q.y * sin(sw * 0.63 + 1.3);\n" +
      "  cgP = cgTurn(q, w) * iLook2.w + cgBase();\n" +
      "  cgN = normalize(cgTurn(vec3(dot(m0.xyz, normal), dot(m1.xyz, normal), dot(m2.xyz, normal)), w));\n}\n";
    mat.onBeforeCompile = function (sh) {
      give(sh);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", SKIN +
          "vec3 cgColor() {\n  float s = mod(aPart.y, 16.0);\n" +
          "  if (s < 0.5) return cgPal(iLook.x);\n  if (s < 1.5) return cgPal(iLook.y);\n  if (s < 2.5) return cgPal(iLook.z);\n" +
          // (a head of hair throws back more light than a cloth of its colour: a black one is no hole)
          "  if (s < 3.5) return mix((cgPal(mod(iLook.w, 256.0)) + vec3(0.050, 0.045, 0.040)) * (1.0 - 0.45 * color.r), cgPal(iLook.x), 0.75 * color.g);\n  if (s < 4.5) return cgPal(iLook2.x);\n  if (s < 5.5) return cgPal(iLook2.y);\n" +
          "  if (s < 6.5) return color.rgb;\n  return cgPal(mod(floor(iVel.w / 256.0), 256.0));\n}")
        .replace("#include <color_vertex>", "#ifdef CBZ_LOOK\nvBodyFx = vec4(0.0); vBodyP = position;\n{ float s = mod(aPart.y, 16.0); if (s < 0.5 || (s > 4.5 && s < 5.5 && iLook2.y == iLook.x)) vBodyFx = vec4(color.r, color.g * 2.0 - 1.0, color.b, 4.0); }\n#endif")      // (bare skin: a sleeve of his skin's own colour is his arm)
        .replace("#include <beginnormal_vertex>", "cgSkin();\nvColor = vec4( cgColor(), 1.0 );\nvec3 objectNormal = cgN;")   // (r187: vColor is a vec4 in every vertex shader)
        .replace("#include <begin_vertex>", "vec3 transformed = cgP;").replace("#include <project_vertex>", GLSL_FADE_POS);
      sh.fragmentShader = "varying float vFade;\n" + ditherGLSL() + sh.fragmentShader.replace("#include <clipping_planes_fragment>", GLSL_FADE_CUT);
    };
    mat.customProgramCacheKey = function () { return "crowdgpu-mesh-10"; };
    // the far crowd shows the same skin and cloth colours as the near bodies
    // (the look curve, world/materials.js)
    if (CBZ.lookMat) CBZ.lookMat(mat);
    GPU.mat = mat;
    /* AND ON THE GROUND: the dark under his feet, and his shadow away from the sun, as every whole body has them
       (city/blobshadows.js personShade, blobCast, groundShade): two quads a person, one draw a layer. Nobody is in the
       sun's own map: it is made anew a few times a second, and what walks would drag its shadow after it. */
    const shadeTex = CBZ.personShade ? CBZ.personShade() : null;
    if (shadeTex) {
      const bl = CBZ.groundShade(shadeTex, function (sh) {
        give(sh); sh.uniforms.uCast = U.uCast;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform vec4 uCast;\nattribute vec4 iPos;\nattribute vec2 iSize;\nattribute float aCast;\nvarying float vDark;\nvarying float vCast;\n" + GLSL_TURN + "\n" + GLSL_VEL.slice(0, GLSL_VEL.indexOf("attribute vec2 iFade")))
          // (whoever lies has his own length, iSize.y, and no shadow but that)
          .replace("#include <begin_vertex>", "bool up = iSize.y < iSize.x * 1.2; vec3 cp; vCast = aCast;\n" +
            "if (aCast < 0.5) { cp = cgTurn(vec3(position.x * iSize.x, 0.045, position.z * iSize.y), cgW()); vDark = 1.0; }\n" +
            "else { float k = iSize.x / 0.86, L = up ? uCast.z * k : 0.0, side = position.x * " + "0.95" + " * k; vec2 to = uCast.xy; cp = vec3(-to.y * side + to.x * (0.5 - position.z) * L, 0.047, to.x * side + to.y * (0.5 - position.z) * L); vDark = uCast.w; }\n" +
            "vec3 transformed = cp + cgBase();");
      }, "varying float vDark;\nvarying float vCast;\n", "texture2D( cbzMap, vCbzUv ).a * vDark", "vCast", "crowdgpu-blob-3");
      bl._shared = true;
      GPU.blob = bl;
    }
    // ---- shared base geometry per (body, lod)
    const onCard = function (L) {
      return {
        position: new THREE.BufferAttribute(L.position, 3), normal: new THREE.BufferAttribute(L.normal, 3),
        color: new THREE.BufferAttribute(L.color, 3), aPart: new THREE.BufferAttribute(L.part, 2),
        index: new THREE.BufferAttribute(L.index, 1), verts: L.verts, tris: L.tris, upper: L.upper || 0,
      };
    };
    GPU.geos = B.bodies.map(function (bd) { return bd.lod.map(onCard); });
    // (from here on the arrays are the attributes', which may pack them: core/heldpack.js. The bodies keep their own names for them)
    B.bodies.forEach(function (bd, b) { bd.lod.forEach(function (L, l) { const G = GPU.geos[b][l]; for (const [k, n] of [["position", "position"], ["normal", "normal"], ["color", "color"], ["part", "aPart"], ["index", "index"]]) Object.defineProperty(L, k, { configurable: true, enumerable: true, get: function () { return G[n].array; } }); }); });
    // (the last two with what is carried: made for the first layer that asks)
    GPU.kitted = function (b, l) { const K = GPU.kits || (GPU.kits = {}), key = b * NL + l; return K[key] || (K[key] = onCard(withKit(B.bodies[b].lod[l], B.bodies[b].kit))); };
    // (the spot, and the shadow: the same square twice, each with its half of the picture; its far side is up in it)
    { const p = [], n = [], u = [], a = []; for (let k = 0; k < 2; k++) for (const c of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { p.push(c[0], 0, c[1]); n.push(0, 1, 0); u.push((c[0] + 0.5 + k) * 0.5, 0.5 - c[1]); a.push(k); }
      const f = function (v, w) { return new THREE.BufferAttribute(new Float32Array(v), w); };
      GPU.quad = { position: f(p, 3), normal: f(n, 3), uv: f(u, 2), aCast: f(a, 1), index: new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]), 1) }; }
    GPU.ok = true;
    return true;
  }

  /* WHO CAN BE SEEN AT ALL. A crowd is looked at from its edge, at the height of its own eyes: of three hundred and ninety
     people fourteen to twenty metres off forty-eight had a head that showed (counted from the microphone at the Mansion's
     gate). They come nearest first (the counting sort); a ring of angles keeps, for every tenth of a degree or two, how high
     the heads and shoulders before it reach. Whose own head stays under that along four fifths of its width is behind them.
     Of whom only the upper half shows only that is drawn (thinned puts it first); who is behind the heads is the mid body.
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

  /* NOBODY CHANGES FORM AT ONCE. The five forms (near, light, thin, mid, tiny) and his own body stand for one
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
    for (const k of KEEP) {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, at); A[k] = at;
    }
    { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iFade", at); A.iFade = at; }
    g.instanceCount = 0;
    return { geo: g, A: A, cap: cap, n: 0, max: cap, base: base };
  }
  const KEEP = ["iPos", "iAnim", "iPrev", "iLook", "iLook2", "iVel"];
  /* ROOM FOR AS MANY AS THERE ARE, and no more: the last two bodies take everybody who is left over, a hundred or sixteen
     thousand. Twice the room when it is full (what is in the old one goes over), never past max. */
  function letGo(g, base) { for (const k in base) if (g.attributes[k]) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }      // (the corners are everybody's: only his own go)
  function roomier(M) {
    const P = M.P; if (P.cap >= P.max) return false;
    const N = P.mk(Math.min(P.max, P.cap * 2)); for (const k in P.A) N.A[k].array.set(P.A[k].array);
    N.geo.boundingBox = P.geo.boundingBox; N.geo.boundingSphere = P.geo.boundingSphere; N.geo.drawRange = P.geo.drawRange;
    letGo(P.geo, P.base); M.mesh.geometry = P.geo = N.geo; P.A = N.A; P.cap = N.cap; return true;
  }
  // the soft dark under them: where, how wide, how long
  function blobGeo(cap) {
    const g = new THREE.InstancedBufferGeometry(), Q = GPU.quad, A = {}; g.setIndex(Q.index); for (const k of ["position", "normal", "uv", "aCast"]) g.setAttribute(k, Q[k]);
    for (const k of [["iPos", 4], ["iVel", 4], ["iSize", 2]]) { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * k[1]), k[1]); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k[0], at); A[k[0]] = at; }
    g.instanceCount = 0; return { geo: g, A: A, cap: cap, n: 0, base: Q };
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
    const svx = new Float32Array(cap), svz = new Float32Array(cap), sturn = new Float32Array(cap), sgear = new Float32Array(cap), sgirth = new Float32Array(cap);
    const skey = new Int32Array(cap), show = new Uint8Array(cap);
    /* NOBODY JUMPS FROM ONE POSE INTO ANOTHER. What he does (a clip, where he is in it, how fast) is told anew at every cut, and
       a new clip was a new pose in one frame: feet together to a stride, arms down to arms up, upright to lying. By his key
       it is known what he did till now, and the card goes over from the one to the other in a quarter of a second. */
    let pClip = null, pPh = null, pRt = null, qClip = null, qPh = null, qRt = null, qT = null;
    // by key: the form he is drawn in, the one he leaves, since when, in which cut he was last here, over his body or not
    let KN = 0, kL = null, kO = null, kT = null, kC = null, kV = null, cutN = 1;
    function room(k) {
      const N = Math.max(256, KN * 2, k + 64), g = function (A, a) { if (a) A.set(a); return A; };
      kL = g(new Uint8Array(N), kL); kO = g(new Uint8Array(N), kO); kT = g(new Float32Array(N), kT); kC = g(new Uint32Array(N), kC); kV = g(new Uint8Array(N), kV);
      pClip = g(new Uint8Array(N), pClip); qClip = g(new Uint8Array(N), qClip); pPh = g(new Float32Array(N), pPh); qPh = g(new Float32Array(N), qPh); pRt = g(new Float32Array(N), pRt); qRt = g(new Float32Array(N), qRt); qT = g(new Float32Array(N).fill(-1e4, KN), qT); KN = N;
    }
    const sbin = new Uint16Array(cap), order = new Int32Array(cap), binCount = new Int32Array(NBIN + 1);
    // shown[i] = 1 when the last commit drew instance i (in range, in front,
    // inside a tier's cap): a caller hangs a held prop ONLY on a body that is
    // drawn, never a sign in the air where a body is not (crowdstore S.drawn)
    const shown = new Uint8Array(cap);
    let n = 0, built = false, group = null, meshes = null, dead = false, busts = null, blob = null;
    const L = {
      name: opts.name || "crowd", cap: cap, drawn: [0, 0, 0, 0], forms: [0, 0, 0, 0, 0, 0], shown: shown,
      maxDraw: opts.maxDraw || 400,
      begin: function () { n = 0; },
      // scale: optional uniform size (1 = the real body); warlord's map zoom reads it
      // vx, vz: optional velocity (m/s) the GPU carries the body along until the next cut
      // girth: how broad he is (1 = the baked body)
      // turn: optional rate (rad/s) it turns him at meanwhile; key, how: who he is, and is he here (NOBODY CHANGES FORM AT ONCE)
      add: function (x, y, z, yaw, lk, clip, phase, rate, scale, vx, vz, gear, turn, key, how, girth) {
        if (key >= KN) room(key);
        if (how === 2 && kC[key] !== cutN) { kL[key] = kO[key] = 0; kT[key] = -9; kC[key] = cutN + 1; return -1; }      // (nothing of him was drawn: it is noted that he is elsewhere)
        if (n >= cap) return -1;
        skey[n] = key >= 0 ? key : -1; show[n] = how | 0; sgirth[n] = girth > 0 ? girth : 1;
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
      clear: function () {
        cutN += 2; shown.fill(0, 0, Math.max(n, 1)); n = 0;
        if (meshes) for (let i = 0; i < meshes.length; i++) { meshes[i].P.n = 0; meshes[i].P.geo.instanceCount = 0; meshes[i].mesh.visible = false; }
        if (blob) { blob.P.n = 0; blob.P.geo.instanceCount = 0; blob.mesh.visible = false; }
        L.forms.fill(0); L.drawn = [0, 0, 0, 0];
      },
      dispose: function () {
        dead = true;
        off();
      },
      get root() { return group; },
    };
    L.retier = function () {
      if (!built || !group) return;
      off(); built = false; group = null; meshes = blob = null;
    };
    function off() {
      if (group && group.parent) group.parent.remove(group);
      for (const M of (meshes || []).concat(blob ? [blob] : [])) letGo(M.P.geo, M.P.base);
      const k = LAYERS.indexOf(L); if (k >= 0) LAYERS.splice(k, 1);
    }
    function build() {
      if (built) return !!group;
      if (!initGPU()) return false;
      built = true;
      const parent = opts.parent || CBZ.scene;
      if (!parent) { built = false; return false; }
      group = new THREE.Group(); group.name = "crowdgpu:" + L.name;
      group.userData.dynamic = true; group.userData.transient = true;
      meshes = [];
      const c1 = Math.max(1, opts.near != null ? Math.min(TIER.cap1, opts.near) : TIER.cap1), c2 = Math.max(1, opts.mid != null ? Math.min(TIER.cap2, opts.mid) : TIER.cap2), caps = [Math.min(cap, c1), Math.min(cap, c1), Math.min(cap, c2)];
      const one = function (P, body, name) {
        const m = new THREE.Mesh(P.geo, GPU.mat);
        m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.visible = false;
        m.matrixAutoUpdate = false; m.userData.dynamic = true; m.name = name;
        group.add(m); return { mesh: m, P: P, body: body };
      };
      const more = function (base, first, max) { const mk = function (n) { return instGeo(base, n); }, P = mk(Math.min(first, max)); P.mk = mk; P.max = max; return P; };
      for (let b = 0; b < BODIES.length; b++) for (let l = 0; l < NL; l++) {
        const base = l > 2 && opts.kit ? GPU.kitted(b, l) : GPU.geos[b][l];
        meshes.push(one(l > 2 ? more(base, 96, cap + 2 * SPARE) : instGeo(base, caps[l] + SPARE), b, "crowd-" + ["near", "light", "thin", "mid", "tiny"][l] + "-" + BODIES[b].build));
      }
      // the upper half of the thin man, from the same corners: the first part of his index
      busts = null;
      if (GPU.geos.every(function (g) { return g[2].upper > 0; })) busts = BODIES.map(function (B, b) {
        const g = GPU.geos[b][2], q = one(instGeo(g, caps[2] + SPARE), b, "crowd-thin-upper-" + B.build); q.P.geo.setDrawRange(0, g.upper); q.mesh.userData.packAll = true; meshes.push(q); return q;
      });
      lim1 = caps[0]; lim2 = caps[2];
      blob = null;
      if (GPU.blob) { const P = blobGeo(Math.min(cap, BLOB_MAX)), m = new THREE.Mesh(P.geo, GPU.blob); m.frustumCulled = m.matrixAutoUpdate = m.visible = false; m.renderOrder = -6; m.receiveShadow = true; m.userData.dynamic = m.userData.packAll = true; m.name = "crowd-ground"; group.add(m); blob = { mesh: m, P: P }; }
      _box.makeEmpty(); _sph.center.set(0, 0, 0); _sph.radius = -1;
      setBounds(meshes, _box, _sph); if (blob) setBounds([blob], _box, _sph);
      parent.add(group);
      LAYERS.push(L);
      return true;
    }
    const _v = new THREE.Vector3();
    const _box = new THREE.Box3(), _sph = new THREE.Sphere();
    let lim1 = 0, lim2 = 0;                                          // (how many near and thin ones; those who are just leaving a form stand in the spare places)
    const SPARE = DEVICE === "phone" ? 12 : 40, BLOB_MAX = { phone: 400, tablet: 700 }[DEVICE] || 1600, own1 = BODIES.map(() => 0), own2 = BODIES.map(() => 0);
    function put(M, i, body, fade) {
      const P = M.P; if (P.n >= P.cap && !(P.mk && roomier(M))) return;
      const k = P.n++, o = k * 4, A = P.A, Cl = CLIPS[sclip[i]], key = skey[i];
      const lk = LOOKS[slook[i]] || LOOKS[0];
      A.iPos.array[o] = sx[i]; A.iPos.array[o + 1] = sy[i]; A.iPos.array[o + 2] = sz[i]; A.iPos.array[o + 3] = Math.atan2(Math.sin(syaw[i]), Math.cos(syaw[i])) + (sturn[i] ? 16 * Math.round(sturn[i] * 10) : 0);
      A.iAnim.array[o] = body * ROWS + Cl.row0; A.iAnim.array[o + 1] = Cl.once ? -Cl.n : Cl.n; A.iAnim.array[o + 2] = sph[i]; A.iAnim.array[o + 3] = srate[i];
      let since = -1e4;
      if (key >= 0 && cutT - qT[key] < BLEND_T + 0.15 && cutT >= qT[key]) { const Q = CLIPS[qClip[key]]; since = qT[key]; A.iPrev.array[o] = body * ROWS + Q.row0; A.iPrev.array[o + 1] = Q.once ? -Q.n : Q.n; A.iPrev.array[o + 2] = qPh[key]; A.iPrev.array[o + 3] = qRt[key]; }
      const ix = lk.ix;
      A.iLook.array[o] = ix[0]; A.iLook.array[o + 1] = ix[1]; A.iLook.array[o + 2] = ix[2]; A.iLook.array[o + 3] = ix[3] + (hatted(sgear[i]) ? 0 : 256 * lk.hairCut);
      A.iLook2.array[o] = ix[4]; A.iLook2.array[o + 1] = ix[5]; A.iLook2.array[o + 2] = sgirth[i]; A.iLook2.array[o + 3] = sscale[i];
      A.iVel.array[o] = svx[i]; A.iVel.array[o + 1] = svz[i]; A.iVel.array[o + 2] = cutT; A.iVel.array[o + 3] = sgear[i] || lk.cut * 65536; A.iFade.array[k * 2] = fade; A.iFade.array[k * 2 + 1] = since;
    }
    // (a helmet, a cap, a brim, one of the real hats)
    const hatted = function (g) { return (g & 49) !== 0 || g >= 65536 && (g < 3 * 65536 || g >= 5 * 65536); };
    const LIES = { down: 1, crawl: 1, proneCrawl: 1, rifleProne: 1 };
    function ground(i, Cl) {
      const P = blob.P; if (P.n >= P.cap) return; const k = P.n++, o = k * 4, A = P.A, s = sscale[i], lies = LIES[Cl.id] === 1 || Cl.lies && (srate[i] ? 0 : sph[i] > 0.6);
      A.iPos.array[o] = sx[i]; A.iPos.array[o + 1] = sy[i]; A.iPos.array[o + 2] = sz[i]; A.iPos.array[o + 3] = Math.atan2(Math.sin(syaw[i]), Math.cos(syaw[i])); A.iVel.array[o] = svx[i]; A.iVel.array[o + 1] = svz[i]; A.iVel.array[o + 2] = cutT; A.iVel.array[o + 3] = 0;
      A.iSize.array[k * 2] = (lies ? 0.8 : 0.86) * s; A.iSize.array[k * 2 + 1] = (lies ? 1.95 : 0.86) * s;
    }
    let cutT = 0;
    function send(M) { const P = M.P; M.mesh.visible = P.n > 0; if (P.n) for (const a in P.A) { const at = P.A[a]; at.needsUpdate = true; at.clearUpdateRanges(); at.addUpdateRange(0, P.n * at.itemSize); } }
    // cam: optional THREE camera or {x,y,z, fx,fz} in WORLD space; defaults to CBZ.camera
    // px: the height of the picture, when this is a second camera's (a television's, a monitor's): a cut of its own, that
    // leaves no trace in what the player's next cut knows of everybody (his forms, his fades)
    function commit(cam, px) {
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
      for (let k = 0; k < meshes.length; k++) { meshes[k].P.n = 0; meshes[k].P.outgoing = 0; }
      if (blob) blob.P.n = 0;
      // Zoom-compensated LOD thresholds: when looking through a sniper scope
      // (FOV < 50 deg), stretch d1/d2 by angular magnification so distant
      // crowd targets keep the better body.
      const zoomK = (C && C.fov > 0 && C.fov < 50) ? Math.min(3.5, 60 / C.fov) : 1.0;
      const d0Lim = TIER.d0 * zoomK, d1Lim = TIER.d1 * zoomK, tall = 0.866 * (px || CBZ.renderer && CBZ.renderer.domElement && CBZ.renderer.domElement.height || 1000) / Math.tan((C && C.fov > 0 ? C.fov : 60) * Math.PI / 360), d2Lim = Math.min(TIER.d2 * zoomK, tall / PX_MID), d3Lim = Math.min(TIER.d3 * zoomK, tall / PX_TINY);      // (tall / d: how many points of the screen he is)
      let n1 = 0, n2 = 0, n3 = 0; own1.fill(0); own2.fill(0); if (!px) cutN++;
      // form f of him: 1 near, 2 light, 3 thin (up: its upper half), 4 mid, 5 tiny
      const formMesh = function (f, up, body) { return f === 3 && up && busts ? busts[body] : meshes[body * NL + f - 1]; };
      const forms = L.forms; forms.fill(0);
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
        const key = px ? -1 : skey[i], known = key >= 0 && kC[key] === cutN - 1, was = known ? kL[key] : 0;
        if (key >= 0) {
          if (known && pClip[key] !== Cl.index) { qClip[key] = pClip[key]; qPh[key] = pPh[key]; qRt[key] = pRt[key]; qT[key] = cutT; } else if (!known) qT[key] = -1e4;
          pClip[key] = Cl.index; pPh[key] = sph[i]; pRt[key] = srate[i];
        }
        let f = 0, up = false;
        if (show[i] === 2) f = 0;                                                    // (his own body is drawn)
        else {
          // (one allowance for both near ones; he keeps the better form a little farther than he got it)
          // behind the heads before him: the mid body is enough for the bit of him one might see
          const q = d / Math.max(0.5, sscale[i]);                                    // (somebody drawn three times as large, on the war's map, is seen like one three times as near)
          // A step sideways can expose the legs between cuts. Keep whole
          // bodies within reach even when their heads overlap in projection.
          // Still record their silhouette for the ranks behind them.
          const cover = veil && d < d2Lim * 1.6 && STANDS[Cl.id] === 1 ? veil(dx, dz, d, sy[i] - cy) : 0;
          const behind = q < 3.5 ? 0 : cover, near = was === 1 || was === 2;
          if (behind === 1) f = 4;
          else if (q * (near ? 0.94 : 1) < d1Lim && own1[body] < lim1) { f = q * (was === 1 ? 0.92 : 1) < d0Lim ? 1 : 2; own1[body]++; }
          // (one allowance for the whole thin ones and the upper halves)
          else if ((q * (near || was === 3 ? 0.95 : 1) < d2Lim || behind === 2 && busts && q < d2Lim * 1.6) && own2[body] < lim2) { f = 3; up = behind === 2; own2[body]++; }
          else f = q * (was && was < 5 ? 0.95 : 1) < d3Lim ? 4 : 5;
        }
        let fade = 0;
        if (key >= 0) {
          if (!known) { const over = show[i] === 3; kL[key] = f; kO[key] = 0; kT[key] = over ? cutT : -9; kV[key] = over ? 2 : 0; }        // (he was not in the picture: as he is)
          else if (f !== was) { kO[key] = was; kL[key] = f; kT[key] = !was && show[i] !== 1 && show[i] !== 3 ? -9 : cutT; kV[key] = !f || !was ? 2 : 0; }
          kC[key] = cutN;
          const t = cutT - kT[key];
          if (t > -0.01 && t < FADE_T + (kV[key] ? 0.4 : 0.1) || show[i] === 3 && kV[key]) {
            fade = 10000 * (1 + kV[key]) + kT[key];
            if (kO[key]) {
              // A fast camera move can turn an entire tier over in one cut.
              // Reserve the full allowance for current bodies. If the old
              // one cannot fit, show the new one at full opacity immediately.
              const old = formMesh(kO[key], up, body);
              if (kO[key] <= 3 && old.P.outgoing >= SPARE) {
                kO[key] = 0; kT[key] = -9; fade = 0;
              } else {
                old.P.outgoing++;
                put(old, i, body, fade + 10000);
              }
            }
          }
        }
        if (!f) continue;
        put(formMesh(f, up, body), i, body, fade); forms[f]++; if (f < 3) n1++; else if (f === 3) n2++; else n3++; shown[i] = 1;
        if (blob && d < BLOB_R) ground(i, Cl);
      }
      for (let k = 0; k < meshes.length; k++) {
        const M = meshes[k], P = M.P;
        P.geo.instanceCount = P.n; send(M);
      }
      if (blob) { blob.P.geo.instanceCount = blob.P.n; send(blob); GPU.blob.opacity = CBZ.spotDark ? CBZ.spotDark() : 1; if (CBZ.blobCast) CBZ.blobCast(GPU.U.uCast.value); }
      L.drawn = [0, n1, n2, n3];
      // the extent of the people drawn (plus a body, plus the walk the GPU
      // carries them on between cuts), in the layer's own space
      if (m > 0) {
        _box.min.set(bx0 - 1.5, by0 - 0.5, bz0 - 1.5); _box.max.set(bx1 + 1.5, by1 + 2.6, bz1 + 1.5);
        _box.getBoundingSphere(_sph);
      } else { _box.makeEmpty(); _sph.center.set(0, 0, 0); _sph.radius = -1; }
      setBounds(meshes, _box, _sph); if (blob) setBounds([blob], _box, _sph);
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
    return { gender: B.build, skin: lk.skin, outfit: lk.shirt, hairStyle: lk.style, heritage: lk.heritage || undefined };
  }
  function lookOf(id) { const l = LOOKS[id]; return l ? { build: BODIES[l.body].build, skin: l.skin, shirt: l.shirt, pants: l.pants, hair: l.hair, shoes: l.shoes, sleeve: l.sleeve, hairStyle: l.style, heritage: l.heritage, front: l.cut, civilian: l.civ, hatted: l.hat } : null; }      // (look(lookOf(id)) is id, on another machine too: net/networld.js)
  // `clad`: he has real clothes on that are the look's already (a uniform): only his hair is his own
  function dressRig(ch, id, clad) {
    const lk = LOOKS[id]; if (!ch || !lk) return false;
    if (!clad) try { if (CBZ.human && CBZ.human.dress) CBZ.human.dress(ch, { torso: lk.shirt, collar: lk.shirt, arms: lk.shirt, forearms: lk.sleeve, legs: lk.pants, shoes: lk.shoes }); } catch (e) {}
    const R = CBZ.human && CBZ.human.regions ? CBZ.human.regions(ch) : null;
    if (R && CBZ.paintMesh) {
      const paint = function (list, hex) { if (list) for (let i = 0; i < list.length; i++) if (list[i]) CBZ.paintMesh(list[i], hex); };
      paint(R.hair, lk.hair);                       // (first: the scalp under it is shaded for its colour)
      if (CBZ.charHairSoon) CBZ.charHairSoon(ch, ch.child ? CBZ.charHairStyle(ch) : lk.style);
    }
    if (CBZ.cityLookShape && !ch.child && !clad) CBZ.cityLookShape(ch, lookOf(id));      // (the cut of those clothes: city/outfits.js)
    return true;
  }

  /* THEY FALL, LIE DOWN AND GET UP AGAIN. Whoever was struck was upright in one picture and lay flat in the next, and a bomb
     laid a street of people down at once like a carpet. These are the rig's own falls and get-ups (entities/meleeposes.js), each
     a clip that is played once and stays on its last picture: who lies there lies as he fell. `thrown`: off his feet, metres up
     (u: how high), and down on his back or face; where he goes is his velocity's business. `hit`: he throws himself down, arms
     before him, and is up again with rise*. kneel: down on his knees (hurt, or by somebody who is), and stays there. */
  const FALLS = [
    { id: "fallBack", v: "back", n: 18, T: 1.0 }, { id: "fallFace", v: "face", n: 18, T: 1.05 },
    { id: "thrownBack", v: "back", n: 22, T: 1.35, up: 1.0 }, { id: "thrownFace", v: "face", n: 22, T: 1.3, up: 0.75 },
    { id: "hit", v: "face", n: 14, T: 0.7, awake: true }, { id: "kneel", v: "kneel", n: 10, T: 0.7, awake: true },
    { id: "riseBack", v: "back", n: 20, T: 1.7, rise: true }, { id: "riseFace", v: "face", n: 20, T: 1.5, rise: true },
  ];
  /* THEY FIGHT AND THROW: the rig's own guard and blows (meleeposes.js), a loop of a jab and a cross, one of a shove; a thing
     thrown overarm; a raised arm at the others with the whole body in it. */
  const blows = function (list, T, stance) {
    return function (ch, t) {
      const n0 = 1 / 60;
      if (t <= 0) { ch.fightStance = stance; ch._at = 0; for (let i = 0; i < 50; i++) CBZ.animChar(ch, 0, n0); for (const b of list) b.on = false; }
      const to = t * T; let at = ch._at || 0;
      while (at < to - 1e-6) { const h = Math.min(n0, to - at); at += h; for (const b of list) if (!b.on && at >= b.at) { b.on = true; ch.punchKind = b.kind; ch.punchArm = b.arm; ch.punchDur = ch.punchT = b.dur; } CBZ.animChar(ch, 0, h); }
      ch._at = at; if (t > 0.94) { ch.fightStance = false; ch.punchT = 0; ch._mHold = 0; }
    };
  };
  addClip({ id: "brawl", n: 24, period: 1.5, pose: blows([{ at: 0.12, kind: "jab", arm: "l", dur: 0.3 }, { at: 0.5, kind: "cross", arm: "r", dur: 0.36 }, { at: 1.0, kind: "hook", arm: "l", dur: 0.36 }], 1.5, true) });
  addClip({ id: "shove", n: 18, period: 1.2, pose: blows([{ at: 0.2, kind: "shove", arm: "r", dur: 0.55 }], 1.2, true) });
  addClip({ id: "throw", n: 16, period: 0.8, once: true, pose: function (ch, t) { const f = CBZ.charPoses && CBZ.charPoses.pubThrow; CBZ.animChar(ch, 0, 1 / 60); if (f) { ch._pubThrow = t; f(ch, 10, 0); } } });
  FALLS.forEach(function (F) {
    addClip({ id: F.id, n: F.n, period: F.T, once: true, pose: function (ch, t) {
      const M = CBZ.meleePoses; if (!M || !M.startFall) { ch.group.rotation.x = (F.v === "face" ? 1 : -1) * Math.PI / 2 * (F.rise ? 1 - t : t); ch.group.position.y = 0.13; return; }
      const L = M.fallTimes(F.v, "", 1), len = (F.rise ? L.getup : L.fall) * 1.02;
      if (t <= 0) {
        M.startFall(ch, { variant: F.v, side: 1, ko: !F.awake && !F.rise, hold: true, seed: 2.1 });
        if (F.rise) { for (let i = 0; i < 90; i++) CBZ.animChar(ch, 0, L.fall * 1.1 / 90); M.getUp(ch); }
        CBZ.animChar(ch, 0, 1e-4); return;
      }
      // (thrown: he is in the shape of one who lies by the time he comes down, and then there is only the floor)
      const u = Math.min(1, t / 0.6), g = F.up ? Math.pow(u, 0.6) : t, was = F._at || 0, h = Math.max(0, g - was) * len; F._at = t >= 1 ? 0 : g;
      for (let i = 0; i < 4 && h > 0; i++) CBZ.animChar(ch, 0, h / 4);
      if (F.up) ch.group.rotation.x = (F.v === "back" ? -0.75 : 0.6) * Math.sin(Math.PI * u) * (1 - u * 0.5);
      ch.group.position.y = F.up ? F.up * 4 * u * (1 - u) + (t > 0.6 ? 0.09 * Math.sin(Math.min(1, (t - 0.6) / 0.16) * Math.PI) : 0) : F.v === "back" && !F.rise ? 0.035 * Math.sin(Math.PI * t) : 0;
      if (t >= 1) ch.fall = null;
    } });
  });
  // on his knees over the other one, one fist after the other
  addClip({ id: "pummel", n: 16, period: 0.95, pose: function (ch, t) {
    const M = CBZ.meleePoses, f = CBZ.charPoses && CBZ.charPoses.pubPummel;
    if (t <= 0 && M && M.startFall) { M.startFall(ch, { variant: "kneel", side: 1, hold: true, seed: 2.1 }); for (let i = 0; i < 60; i++) CBZ.animChar(ch, 0, 1 / 60); }
    CBZ.animChar(ch, 0, 1e-4); if (f) { ch._pubThrow = t % 1; f(ch, 10); } if (t >= 1) ch.fall = null;
  } });
  CBZ.crowdGPU = {
    ok: function () { return initGPU(); },
    bake: bake,
    addClip: addClip,
    layout: layout,
    clips: function () { return CLIPS.map(function (c) { return c.id; }); },
    clip: function (id) {
      const c = typeof id === "number" ? CLIPS[id] : CLIP_IX[id];
      if (!c) return null;
      if (c.gait && !c.radPerM && !BAKE) bake();
      return { id: c.id, index: c.index, n: c.n, period: c.period, radPerM: c.radPerM, rpm: c.rpm, phase0: c.phase0, speed: c.speed || 0, grip: c.gripAt || null, once: !!c.once };
    },
    bakeSoon: bakeSoon, look: look, walkOf: walkOf, greyed: greyed,
    lookOf: lookOf,
    layer: layer,
    rigOpts: rigOpts,
    dressRig: dressRig,
    tier: function () { return Object.assign({ device: DEVICE }, TIER); },
    // the LOD bands and caps, live (a settings panel): every layer rebuilds
    // its meshes at the new caps on its next commit
    setTier: function (o) {
      let ch = false;
      for (const k of ["d0", "d1", "d2", "d3", "cap1", "cap2"]) if (o && o[k] != null && TIER[k] !== +o[k]) { TIER[k] = +o[k]; ch = true; }
      if (ch) LAYERS.slice().forEach(function (L) { if (L.retier) L.retier(); });
      return Object.assign({}, TIER);
    },
    linger: linger, _pal: function () { return palHex.slice(); },
    /* A PAGE THAT TURNS INTO ANOTHER GAME (Warlord's island, then its 218 BC): what was baked is forgotten, clips and gear may
       be added again, and every layer is built anew at its next commit. Costs a whole bake: at a change of scene, never in play. */
    rebake: function () {
      if (!BAKE && !GPU.tried) return true;
      LAYERS.slice().forEach(function (L) { if (L.retier) L.retier(); });
      for (const t of [GPU.boneTex, palTex, GPU.mat, GPU.blob]) if (t && t.dispose) t.dispose();
      BAKE = null; palTex = null; palData = null; GPU.boneTex = GPU.mat = GPU.blob = GPU.geos = GPU.kits = GPU.quad = GPU.U = null; GPU.tried = GPU.ok = false; GPU.why = "";
      return true;
    },
    gear: function (fn) { if (typeof fn === "function" && GEAR.indexOf(fn) < 0) GEAR.push(fn); return !BAKE; },
    farGear: function (fn) { if (typeof fn === "function" && FAR.indexOf(fn) < 0) FAR.push(fn); return !BAKE; },
    // Stick City: fn(lookRecord) -> {k, color} picks each look's baked hat class
    hats: function (fn) { HAT = typeof fn === "function" ? fn : null; for (let i = 0; i < LOOKS.length; i++) LOOKS[i]._hat = null; },
    // what one person wears, for layer.add's last argument
    hatColor: function (gear) { return gear ? palHex[(gear >>> 8) & 255] : undefined; },
    gearCode: function (o) {
      if (!o) return 0;
      // (hatKind: 1 a cap, 2 a knitted one, of the colour `hat`, on every body)
      // (cap, brim: a hat of the colour `hat`; slung, held: a long gun. Seen on the last two bodies of a layer with `kit`)
      return (o.helmet != null ? 1 : 0) + (o.rifle ? 2 : 0) + (o.kit ? 4 : 0) + (o.rifle && o.rifle2 ? 8 : 0) +
        (o.hatKind ? 65536 * o.hatKind : 0) + (o.cap ? 16 : 0) + (o.brim ? 32 : 0) + (o.slung ? 64 : 0) + (o.held ? 128 : 0) +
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
        bakeMs: BAKE ? BAKE.ms : null, forms: LAYERS.reduce(function (a, L) { return a.map(function (n, k) { return n + (L.forms[k + 1] || 0); }); }, [0, 0, 0, 0, 0]), layout: layout(),
        verts: BAKE ? BAKE.bodies.map(function (b) { return b.lod.map(function (l) { return l.verts; }); }) : null,
        lod1: drawn[1], lod2: drawn[2], lod3: drawn[3],
      };
    },
  };
})();

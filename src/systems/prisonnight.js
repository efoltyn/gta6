/* ============================================================
   systems/prisonnight.js — WHAT THE DARK IS WORTH.

   A prison night that is only a blue tint is worth nothing: if a guard
   sees you at 2 a.m. exactly as well as at noon, then "night" is a colour
   grade and the whole schedule next door is decoration. This file makes
   darkness a MATERIAL FACT with three consequences, all physical:

     1. IT IS ACTUALLY DARK. Escape mode gets its own night floor on the
        shared light rig (core/lights.js keyframes hold hemisphere 0.34 at
        night — fine for a city with street lighting, far too generous for
        a yard that is supposed to be black between the searchlight sweeps).
     2. THE LIGHTS ARE ON A SCHEDULE. Cell strips die at lights-out (through
        world/cellblock.js's OWN lamp mirror, the same handle the breaker
        sabotage uses), a handful of dim wing night-lights come up, and the
        yard's flood masts strike at dusk and burn until dawn.
     3. EVERY SENSOR IS PRICED IN LIGHT. CBZ.sightScale(sensor, x, z) is the
        single hook entities/guards.js's cone math and systems/interactions.
        js's camera reach both multiply by. Under a night sky a guard sees 40%
        of his range; under a floodlight, a searchlight beam, a lit room, the
        sun or anybody's torch beam he sees all of it — and so does the lens.
     4. THE BLACKOUT (00:00-05:00). Every fixed light is off — fittings,
        floods, searchlights, every lamp face — and the sky is a moonless
        black. The screen is black but for where a hand torch lands, and a
        man outside every beam is next to invisible (sight ~0.06).

   THE TORCH IS THE ANSWER TO ALL OF IT, which is why it had to become real
   light rather than a yellow debug fan. A guard with his flashlight on
   RESTORES his range inside the beam — and the beam is a cone you can see
   coming down a corridor, with a pool on the floor, so the same object that
   lets him see you is the thing that tells you where he is. That trade is
   the whole night stealth loop.

   Every fixture in the prison can join the schedule in one call:
       CBZ.prisonLights.register({ x, z, r: 9, kind: "room", mesh: lamp })
   `kind` decides when it burns; `mesh` (a PRIVATE material — CBZ.addBox
   makes one per box, never a shared cmat) is driven for free.

   THE REGISTRY ITSELF IS NOT PRISON MACHINERY and no longer lives here:
   systems/fixtures.js owns the records, the per-kind schedule, the material
   driving, the region arithmetic and the sensor curve, and this file is its
   first caller. What stays is the part that is an OPINION about a prison —
   which fittings exist and where, the kinds and what each is worth after
   lights-out, a wing's barred openings against a room's small panes, a
   searchlight beam counting as light, and how black the yard is allowed to
   get. Any other game gets the same machine by declaring its own.

   Flags PRISON_NIGHT_V1 · PRISON_NIGHT_DARK (the rig floor) ·
   PRISON_NIGHT_REALLIGHTS (the four pooled dynamic lights).
   Ratchet: CBZ.prisonNightAudit().sightAtNoon pinned at 1 — the dark may
   never cost a sensor anything in broad daylight.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  // This file's CONFIG defaults are published at parse: other files read
  // them before (or without) the prison ever being built.
  if (CBZ.CONFIG.PRISON_NIGHT_V1 == null) CBZ.CONFIG.PRISON_NIGHT_V1 = true;
  if (CBZ.CONFIG.PRISON_NIGHT_REALLIGHTS == null) CBZ.CONFIG.PRISON_NIGHT_REALLIGHTS = true;
  if (CBZ.CONFIG.PRISON_NIGHT_DARK == null) CBZ.CONFIG.PRISON_NIGHT_DARK = 0.34;
  // Built when the prison is first needed, as if at this script's parse
  // point (core/prisonlazy.js). Body left at its old indent.
  CBZ.definePrison("systems/prisonnight.js", function () {
  // systems/fixtures.js owns the REGISTRY, the region arithmetic and the
  // sensor curve; this file owns which fittings exist, what they answer to and
  // what a torch is worth. Tagged before us in index.html.
  if (!CBZ || typeof CBZ.onUpdate !== "function" || !CBZ.fixtures) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // how much of the shared night rig survives in the prison (1 = stock)

  const root = CBZ.prisonRoot || CBZ.scene;
  const WORLD = CBZ.WORLD || { cellBlock: { x0: -16, x1: 16, z0: -44, z1: -8 } };
  const CB = WORLD.cellBlock;
  const addBox = CBZ.addBox;

  /* SOFT LIGHT. Every floor pool and air beam in this file used to be a
     flat MeshBasic disc with a hard polygon edge and a flat translucent cone
     (owner, iPad at night: the beams "look unrealistic"). They now use the
     searchlights' shared soft pieces: a feathered additive cookie on the
     floor and a view-softened additive cone that thins with distance and
     has no hard mouth. `material.opacity` is still the gain the fixtures rig
     drives, so nothing else changes. */
  function poolMat(color) {
    if (CBZ.softPoolMaterial) return CBZ.softPoolMaterial(color, 0);
    return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0, depthWrite: false });
  }
  function beamMesh(color, r0) {
    if (CBZ.unitBeamGeometry && CBZ.softBeamMaterial) {
      const m = new THREE.Mesh(CBZ.unitBeamGeometry(r0), CBZ.softBeamMaterial(color, 0));
      m.renderOrder = 3;
      return m;
    }
    const g = new THREE.CylinderGeometry(1, r0, 1, 14, 1, true);
    g.translate(0, 0.5, 0);
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  }

  function on() { return CFG.PRISON_NIGHT_V1 !== false && CBZ.game && CBZ.game.mode === "escape"; }
  function sched() { return CBZ.prisonSchedule || null; }

  /* THE BLACKOUT (00:00 - 05:00, the timetable's "blackout" block). Every
     fixed light in the prison is off: the circuit, not a dimmer. Fittings,
     floods, the tower searchlights, every lamp face. The sky goes with it — a
     black, moonless night — but the sky is not on a breaker: it closes over
     the hour before the lights go (23:00 -> 00:00) and opens again with the
     dawn (05:00 -> 05:45). `cut` is that sky share, 0..1; everything that
     lights the world without a lamp (moon key, sky ambient, bounce, fog, the
     dome, the film grade's lifted black) is multiplied down by it. What is
     left is what a hand torch lands on.
     Asked once a frame (stamped on CBZ.now): sightScale asks it per sensor. */
  const BLACK_FROM = 0, BLACK_TO = 5;      // the hours, when the timetable has no such block
  const SKY_IN = 1, SKY_OUT = 0.75;        // hours the sky takes to close / to open
  const dk = { at: -1, black: false, cut: 0 };
  function wrap24(h) { return ((h % 24) + 24) % 24; }
  function smooth01(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function darkState() {
    const now = CBZ.now || 0;
    if (dk.at === now) return dk;
    dk.at = now; dk.black = false; dk.cut = 0;
    const s = on() ? sched() : null;
    if (!s) return dk;
    // the block's own hours if the timetable has one; `is` decides inside it
    let bi = -1;
    const B = s.blocks;
    if (B) for (let i = 0; i < B.length; i++) if (B[i] && B[i].id === "blackout") { bi = i; break; }
    const from = bi >= 0 ? +B[bi].from : BLACK_FROM;
    const to = bi >= 0 ? +B[(bi + 1) % B.length].from : BLACK_TO;
    const h = s.hour ? +s.hour() : NaN;
    if (s.is && s.is("blackout")) dk.black = true;
    else if (bi < 0 && h === h) dk.black = from <= to ? (h >= from && h < to) : (h >= from || h < to);
    if (dk.black) { dk.cut = 1; return dk; }
    if (h === h) {
      const before = wrap24(from - h), after = wrap24(h - to);
      if (before < SKY_IN) dk.cut = smooth01(1 - before / SKY_IN);
      else if (after < SKY_OUT) dk.cut = 1 - smooth01(after / SKY_OUT);
    }
    return dk;
  }
  function blackout() { return darkState().black; }
  function skyCut() { return darkState().cut; }
  // the wing's own lamps die at lights-out, and at the blackout whatever the
  // block itself says
  function lightsOut() { const s = sched(); return !!(s && s.lightsOut()) || blackout(); }
  // scratch for the searchlight probe below — one record, never allocated in
  // the light loop, which runs per fixture per sample
  const _p = { x: 0, y: 0, z: 0 };

  /* ==========================================================
     1. THE ROOMS. There is no room registry in this engine — every prison
        interior is a roomShell(cfg) call in its own world file — so the
        eight shells are listed here as the light REGIONS they are. A body
        inside one is lit by that room's fittings, not by the sky.
     ========================================================== */
  const ROOMS = [
    { id: "mess",      x0: -29, x1: -19, z0: 6,   z1: 22 },   // world/cafeteria.js
    { id: "lounge",    x0: 19,  x1: 29,  z0: 30,  z1: 44 },   // world/lounge.js
    { id: "armory",    x0: 19,  x1: 29,  z0: -6,  z1: 8 },    // world/gunroom.js
    { id: "workshop",  x0: -42, x1: -24, z0: 58,  z1: 80 },   // world/southblock.js
    { id: "chapel",    x0: 24,  x1: 42,  z0: 58,  z1: 80 },
    { id: "infirmary", x0: 26,  x1: 42,  z0: 88,  z1: 104 },
    { id: "laundry",   x0: -42, x1: -26, z0: 88,  z1: 104 },
    { id: "gatehouse", x0: -22, x1: -14, z0: 116, z1: 124 },
  ];
  function inWing(x, z) { return x > CB.x0 && x < CB.x1 && z > CB.z0 && z < CB.z1; }

  /* ==========================================================
     2. THE RIG. systems/fixtures.js owns the registry, the per-kind schedule,
        the material driving, the region arithmetic ("a lamp does not shine
        through a wall": light crosses a boundary only as the fraction of sky
        that region's windows admit) and the sensor curve. THIS file owns the
        five things that are the PRISON's opinion and nobody else's:

          · the kinds and what each is worth at lights-out and in the blackout;
          · the wing (barred openings, 0.55 of the sky) against a room (small
            panes, 0.35) — both driven off §4's own two levels;
          · a searchlight beam counting as light on open ground;
          · a torch throwing 15 m and the 0.40 floor a man keeps in the black;
          · how dark the shared night rig is allowed to leave the yard.

        The WING IS REGISTERED FIRST, because regions are first-hit-wins and
        the wing is the tightest claim on those coordinates. `rooms` IS the
        rig's live region array, which is how world/adminwing.js can push its
        own wing on the first tick and be lit correctly from that instant.
     ========================================================== */
  const RIG = CBZ.fixtures.rig("prison", {
    kinds: {
      //          lit day   lights-out   (dark = sun is down)
      cell:      { day: 1,    out: 0,    darkOnly: false },
      block:     { day: 1,    out: 0.10, darkOnly: false },
      room:      { day: 1,    out: 0.18, darkOnly: false },
      night:     { day: 0,    out: 0.55, darkOnly: false },  // the wing's night-lights
      flood:     { day: 1,    out: 1,    darkOnly: true },   // strikes at dusk
      perimeter: { day: 1,    out: 1,    darkOnly: true },   // never on the wing's circuit
      allnight:  { day: 1,    out: 1,    darkOnly: false },  // 24 h: corridor tubes, exit signs, the duty desk
      sky:       { day: 1,    out: 1,    sky: true },        // a louvre lit by the daylight behind it
      // (the blackout takes every one of them to 0)
    },
    defaultKind: "room",
    enabled: on,
    lightsOut: lightsOut,
    blackout: blackout,
    // the plain sky, less whatever share of it the blackout night has closed
    sky: function () { return CBZ.fixtures.daySky() * (1 - skyCut()); },
    skyCut: skyCut,
    // an unremarkable interior: small panes, lit by §4's room level
    window: 0.35,
    ambient: function () { return roomLevel; },
    // ON OPEN GROUND A BEAM IS LIGHT. The tower sweeps are the reason crossing
    // the yard at night is a decision rather than a free pass.
    outdoor: function (x, z) {
      if (!CBZ.litBySearchlight) return 0;
      _p.x = x; _p.z = z;
      return CBZ.litBySearchlight(_p, false) ? 0.95 : 0;
    },
    // what a man keeps with no lamp on him: 0.40 of his range under a night
    // sky, next to nothing when there is no sky (a body at arm's length)
    minSight: function () { return 0.40 - 0.34 * skyCut(); },
    // being lit is being inside a beam — any hand torch's, his own included
    lit: function (x, z) { return litByTorch(x, z); },
    torchThrow: 15,          // m — how far a hand torch usefully throws
    // how much of the shared night rig survives here (read live: a regime may
    // move it). The shared keyframes are a CITY's night — a place with street
    // lighting — and a prison yard between sweeps is darker than that.
    nightFloor: function () { return CFG.PRISON_NIGHT_DARK; },
    nightFloorOrder: 93.6,
    // the ONE bare patch the audit can trust — see the ratchet at the bottom
    probe: { x: 0, z: 55 },
  });
  const fixtures = RIG.fixtures;
  const register = RIG.register;
  const lightAt = RIG.level;
  // world/prisonkit.js builds tower eave lights and 18 m masts before this
  // file parses; it parks their records and this drains them onto the circuit
  for (const rec of (CBZ._prisonLateFixtures || [])) { try { register(rec); } catch (e) {} }
  CBZ._prisonLateFixtures = [];

  // the cell wing: barred openings, and §4 drives its own level
  RIG.region({ id: "wing", x0: CB.x0, x1: CB.x1, z0: CB.z0, z1: CB.z1,
    window: 0.55, ambient: function () { return wingLevel; } });
  for (let i = 0; i < ROOMS.length; i++) RIG.region(ROOMS[i]);
  // a ROOM, never the wing — the published answer callers already expect
  function roomAt(x, z) {
    const r = RIG.regionAt(x, z);
    return (r && r.id !== "wing") ? r : null;
  }

  /* WHAT A SENSOR GETS: 1 in daylight, 0.40 under a night sky, ~0.06 in the
     blackout, and all of it back inside a torch beam — the beam IS the light,
     so being in it is being lit. That trade is the whole night stealth loop,
     and it is the rig's curve so the camera and the guard cone cannot end up
     on two different ones. */
  CBZ.sightScale = RIG.scale;

  /* INSIDE A BEAM. A hand torch lights a cone, not a disc round the man who
     holds it: in the black, the side of him his light is not pointing at is
     as dark as anywhere. Every live torch is asked — each guard's (lens and
     landing published by driveTorches below) and the player's own
     (systems/playerflashlight.js) — so a man caught in one officer's beam is
     lit for every eye that looks at him. The beam stops at the wall it hits;
     on a floor it runs a little past its pool. Nothing allocated. */
  const BEAM_COS = Math.cos(0.42);         // the spill's half-angle
  function inBeam(ox, oz, ax, az, wall, x, z) {
    const px = x - ox, pz = z - oz, pl2 = px * px + pz * pz;
    if (pl2 < 0.36) return true;                          // at the lens
    const bx = ax - ox, bz = az - oz, bl = Math.sqrt(bx * bx + bz * bz);
    if (bl < 0.5) { const dx = x - ax, dz = z - az; return dx * dx + dz * dz < 4; }   // a pool at his feet
    const reach = Math.min(RIG.torchThrow, wall ? bl + 0.6 : bl * 1.5 + 1.5);
    if (pl2 > reach * reach) return false;
    return px * bx + pz * bz > BEAM_COS * Math.sqrt(pl2) * bl;
  }
  function litByTorch(x, z) {
    const list = CBZ.guards || [];
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g || !g.flashlightOn || g.dead || !g._torchAim || !g._torchOrigin) continue;
      if (inBeam(g._torchOrigin.x, g._torchOrigin.z, g._torchAim.x, g._torchAim.z, g._torchWall, x, z)) return true;
    }
    const B = CBZ.playerFlashlight && CBZ.playerFlashlight.beam;
    return !!(B && B.on && inBeam(B.ox, B.oz, B.x, B.z, B.wall, x, z));
  }

  /* ==========================================================
     4. THE FIXTURES THEMSELVES.
     ========================================================== */
  // ---- the cell wing. cellblock.js already MIRRORS every lamp in the wing
  //      off CBZ.ceilingLamp's material (that is how the breaker sabotage
  //      takes the block dark), so the schedule drives the same one handle
  //      and nineteen fixtures follow. Never fight a live sabotage: a power
  //      cut outranks a timetable.
  let wingLevel = 1, roomLevel = 1;
  let wingWant = -1;
  function driveWing() {
    const lamp = CBZ.ceilingLamp;
    const sabotaged = !!(CBZ.breaker && CBZ.breaker.sabotaged);
    const dead = sabotaged || blackout();
    wingLevel = dead ? 0 : (lightsOut() ? 0.10 : 1);
    roomLevel = dead ? 0 : (lightsOut() ? 0.18 : 1);
    if (!lamp || sabotaged) { wingWant = -1; return; }
    const want = lightsOut() ? 0 : 1;
    if (want === wingWant) return;
    wingWant = want;
    lamp.material.color.setHex(want ? 0xffe9a8 : 0x2b2b2b);
    lamp.material.emissive.setHex(want ? 0xffcf66 : 0x000000);
  }

  // ---- the wing's NIGHT LIGHTS. A real block is not pitch black at 3 a.m.:
  //      low blue-white fittings burn all night so staff can walk the tier.
  //      These used to be bare 34 cm bars floating at eye height down the
  //      centreline — including one directly inside the yard gate. They are
  //      now small ceiling-bolted cages beside the existing main luminaires;
  //      the light regions/pools stay at the same authored floor coordinates.
  (function wingNightLights() {
    // ON THE TRUSSES (2026-09-28). They sat at 8.34-8.70 between the chords
    // of world/cellblock.js's roof trusses (z -37.5/-30/-22.5/-15, bottom
    // chord underside 7.95) with nothing holding them: small glowing boxes
    // floating in the dark. Each is now a slim bulkhead bolted to the
    // underside of a bottom chord, a step off the main pendant on that truss.
    const spots = [[1.4, -15], [-1.4, -22.5], [1.4, -30], [-1.4, -37.5], [-9.5, -30], [9.5, -30]];
    const CHORD_UNDER = 7.95;
    for (let i = 0; i < spots.length; i++) {
      const x = spots[i][0], z = spots[i][1];
      addBox(x, CHORD_UNDER - 0.06, z, 0.44, 0.12, 0.2, 0x3c424d, { cast: false }); // body, bolted to the chord
      const m = addBox(x, CHORD_UNDER - 0.13, z, 0.36, 0.02, 0.14, 0x2b2b2b, { cast: false }); // the diffuser
      m.userData.mover = true;                       // keep the static batcher off it
      for (const sx of [-1, 1])
        addBox(x + sx * 0.2, CHORD_UNDER - 0.08, z, 0.03, 0.12, 0.22, 0x3c424d, { cast: false }); // end caps
      const pool = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20), poolMat(0xbcd8ff));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.05, z);
      root.add(pool);
      register({ x: x, z: z, r: 6.5, kind: "night", mesh: m, pool: pool, poolPeak: 0.2,
        color: 0xdbe9ff, emissive: 0x7fa8d8, off: 0x2b2b2b });
    }
  })();

  // ---- YARD FLOOD MASTS. Eight of them, clear of every room shell and of
  //      the patrol lanes. They strike as the sun goes down and burn until
  //      it comes up: this is the light that makes crossing the open yard
  //      at night a decision rather than a free pass.
  const floods = [];
  function floodMast(x, z) {
    // A REAL LIGHT POLE (2026-09-27): a tapered round galvanized pole on a
    // concrete footing with a mast arm and a flat luminaire under it. It was a
    // 36 cm square grey box stick with a box on top. The collider keeps the old
    // 0.36 square footprint so nothing that walks the yard changes.
    const galv = CBZ.mat(0x9aa2aa), s = x > 0 ? -1 : 1;   // arm reaches into the yard
    addBox(x, 0.15, z, 0.6, 0.3, 0.6, 0x8f9499, { solid: true, y0: 0, y1: 7 });      // footing (+ the pole's collider)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.13, 6.8, 10), galv);
    pole.position.set(x, 0.3 + 3.4, z); pole.castShadow = true; root.add(pole);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 8), galv);
    arm.rotation.z = -s * (Math.PI / 2 - 0.12); arm.position.set(x + 0.42 * s, 7.08, z); root.add(arm);
    addBox(x + 0.88 * s, 7.02, z, 0.62, 0.12, 0.36, 0x3a4048, { cast: false });           // luminaire housing
    const head = addBox(x + 0.88 * s, 6.95, z, 0.52, 0.03, 0.28, 0x2b2b2b, { cast: false });  // the lens (the lamp itself)
    head.userData.mover = true;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(10, 28), poolMat(0xfff0c8));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x + 0.88 * s, 0.045, z);
    root.add(pool);
    // the air under the head: a wide soft cone hanging DOWN from the lens
    const beam = beamMesh(0xfff0c8, 0.05);
    beam.position.set(x + 0.88 * s, 6.93, z);
    beam.rotation.x = Math.PI;
    beam.scale.set(6.5, 6.9, 6.5);
    root.add(beam);
    const rec = register({ x: x, z: z, r: 13, kind: "flood", mesh: head, pool: pool, poolPeak: 0.32,
      beam: beam, beamPeak: 0.16, color: 0xfff4d2, emissive: 0xffd88a, off: 0x2b2b2b });
    floods.push(rec);
  }
  floodMast(-28, 44); floodMast(28, 44); floodMast(-15, 1); floodMast(15, 1);
  floodMast(-21, 66); floodMast(21, 66); floodMast(-21, 110); floodMast(21, 110);

  /* ==========================================================
     5. FOUR REAL LIGHTS, POOLED. r128 evaluates Lambert per VERTEX, so a
        light is cheap but not free, and the searchlights already spend four
        SpotLights. Rather than one per fixture we keep two PointLights that
        follow the flood masts NEAREST THE PLAYER and two SpotLights that
        follow the torches nearest the player: what you are standing under
        is the only light whose falloff you can actually judge.
     ========================================================== */
  const dyn = { flood: null, torch: [], built: false };
  function buildDynamic() {
    if (dyn.built || !CFG.PRISON_NIGHT_REALLIGHTS) return;
    dyn.built = true;
    // the flood pair is the rig's own pooled-point-light service: keep N lamps
    // on the lit fixtures nearest the body, because what you are standing
    // under is the only falloff you can judge.
    dyn.flood = RIG.pointPool(2, {
      parent: root, color: 0xfff0c8, distance: 26, decay: 1.4,
      radius: 44, height: 6.6, intensity: 1.15,
      filter: function (f) { return f.kind === "flood" && f.level > 0.05; },
    });
    for (let i = 0; i < 2; i++) {
      const s = new THREE.SpotLight(0xdff2ff, 0, 22, 0.42, 0.55, 1.1);
      s.visible = false;
      const t = new THREE.Object3D();
      t.userData.mover = true;
      root.add(t); root.add(s);
      s.target = t;
      dyn.torch.push({ light: s, target: t });
    }
  }
  function nearestN(list, n, px, pz, getX, getZ, ok) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (ok && !ok(it)) continue;
      const dx = getX(it) - px, dz = getZ(it) - pz;
      out.push({ it: it, d: dx * dx + dz * dz });
    }
    out.sort(function (a, b) { return a.d - b.d; });
    return out.slice(0, n);
  }
  /* ---- THE TORCH BECOMES LIGHT. entities/guards.js builds the prop and
       decides WHEN it is on (its own duty cycle, plus the schedule's night
       blocks); this adds what it always lacked — a visible beam in the air,
       a pool where it lands, and, for the two nearest, a real spotlight. The
       cone is parented to the flashlight group itself, so it points wherever
       the hand does and inherits the prop's own visibility. ---- */
  /* THE BEAM STOPS AT WHAT IT HITS (2026-09-29). The pool used to be laid at
     y = 0.05 wherever the axis crossed the floor, or 5.4 m out FLAT on the
     floor when the torch pointed level — so a guard shining his light down a
     corridor at a wall lit a disc on the ground in front of the wall, and the
     air cone ran 9 m straight through it. Now the guards' torches ask the same
     question the player's does (CBZ.torchBeam.cast, systems/playerflashlight.js:
     floor under the beam or the first collider face), the pool is laid ON that
     surface, the cone ends there, and the pooled spotlight is aimed at it. */
  const TORCH_LEN = 11;              // m a guard's torch usefully reaches
  const TORCH_SPREAD = 0.26;         // tan of the cone's visible half-angle
  const torchOrigin = new THREE.Vector3();
  const torchDirection = new THREE.Vector3();
  const torchQuaternion = new THREE.Quaternion();
  const torchHit = { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
  function torchCone(g) {
    if (g._torchCone || !g.flashlight || !g.flashlight.group) return;
    const cone = beamMesh(0xdff2ff, 0.03);
    cone.rotation.x = Math.PI / 2;                 // unit +y down the prop's own +z
    const beamZ = g.flashlight.group.userData.beamOrigin ? g.flashlight.group.userData.beamOrigin.z : 0.32;
    cone.position.z = beamZ;
    cone.scale.set(TORCH_LEN * TORCH_SPREAD, TORCH_LEN, TORCH_LEN * TORCH_SPREAD);
    cone.userData.mover = true;
    cone.frustumCulled = false;
    g.flashlight.group.add(cone);
    g._torchCone = cone;
    // a unit (2 x 2) plane: CBZ.torchBeam.lay seats it on floor or wall
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), poolMat(0xdff2ff));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.05;
    pool.userData.mover = true;
    pool.frustumCulled = false;
    root.add(pool);
    g._torchPool = pool;
  }
  // every frame: the beam, the pool and where the assigned lamp is pointing
  const TORCH_CULL_D2 = 55 * 55, TORCH_MID_D2 = 20 * 20;
  const _defBeamOrigin = { x: 0, y: 0, z: 0.32 };
  let _torchFrame = 0;
  function driveTorches(dt) {
    _torchFrame++;
    const list = CBZ.guards || [];
    const dark = 1 - RIG.sky();
    const TB = CBZ.torchBeam;
    const camPos = (CBZ.camera && CBZ.camera.position) || (CBZ.player && CBZ.player.pos) || null;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g.flashlightOn) {
        if (g._torchPool) { g._torchPool.material.opacity = 0; g._torchPool.visible = false; }
        if (g._torchCone) g._torchCone.visible = false;
        continue;
      }
      // Distance-cull torches >55m from camera (hides beam/pool and skips matrix/raycast work)
      let d2 = 0;
      if (camPos && g.group) {
        const dx = g.group.position.x - camPos.x, dz = g.group.position.z - camPos.z;
        d2 = dx * dx + dz * dz;
        if (d2 > TORCH_CULL_D2) {
          if (g._torchPool) { g._torchPool.material.opacity = 0; g._torchPool.visible = false; }
          if (g._torchCone) g._torchCone.visible = false;
          continue;
        }
      }
      torchCone(g);
      if (!g.flashlight || !g.flashlight.group) continue;
      if (g._torchPool) g._torchPool.visible = true;
      if (g._torchCone) g._torchCone.visible = true;
      // The pool, the cone and the assigned spotlight all follow the ACTUAL
      // reflector axis (the world quaternion of the prop in his hand), so hand,
      // lens, air and landing stay welded through a search pose or a hit
      // reaction.
      const fg = g.flashlight.group;
      fg.updateWorldMatrix(true, false);
      torchOrigin.copy(fg.userData.beamOrigin || _defBeamOrigin);
      fg.localToWorld(torchOrigin);
      fg.getWorldQuaternion(torchQuaternion);
      torchDirection.set(0, 0, 1).applyQuaternion(torchQuaternion).normalize();
      const floorY = g.group ? g.group.position.y : 0;
      // Stagger TB.cast for mid-range (20-55m) guards to every 3rd frame, caching g._torchLen
      const doCast = !TB || d2 <= TORCH_MID_D2 || g._torchLen == null || ((_torchFrame + (g.id || i)) % 3 === 0);
      let h = null;
      let reach;
      if (TB) {
        if (doCast) {
          h = TB.cast(torchOrigin.x, torchOrigin.y, torchOrigin.z,
            torchDirection.x, torchDirection.y, torchDirection.z, TORCH_LEN, floorY, torchHit);
          reach = h && h.hit ? h.t : TORCH_LEN;
          g._torchLen = reach;
          g._torchWall = !!(h && h.hit && h.wall);          // litByTorch: a wall ends the beam
        } else {
          reach = g._torchLen;
        }
      } else {
        reach = TORCH_LEN;
        if (torchDirection.y < -0.035) reach = Math.max(1.8, Math.min(TORCH_LEN, (floorY + 0.05 - torchOrigin.y) / torchDirection.y));
        g._torchLen = reach;
        g._torchWall = false;
      }
      g._torchAim = g._torchAim || { x: 0, y: 0, z: 0 };
      g._torchOrigin = g._torchOrigin || { x: 0, y: 0, z: 0 };
      g._torchAim.x = torchOrigin.x + torchDirection.x * reach;
      g._torchAim.y = torchOrigin.y + torchDirection.y * reach;
      g._torchAim.z = torchOrigin.z + torchDirection.z * reach;
      g._torchOrigin.x = torchOrigin.x; g._torchOrigin.y = torchOrigin.y; g._torchOrigin.z = torchOrigin.z;
      if (g._torchPool) {
        const pool = g._torchPool;
        if (TB) {
          if (doCast) {
            if (h && h.hit && h.t > 0.3) {
              const cosI = TB.lay(pool, h, torchDirection.x, torchDirection.y, torchDirection.z, Math.max(0.3, h.t * 0.31));
              const fall = 1 / (1 + (h.t / 6) * (h.t / 6));
              pool.material.opacity = (0.05 + dark * 0.40) * fall * (0.5 + 0.5 * cosI);
            } else pool.material.opacity = 0;         // pointed at open air: nothing to land on
          }
        } else {
          pool.position.set(g._torchAim.x, floorY + 0.05, g._torchAim.z);
          pool.scale.setScalar(2.9);
          pool.material.opacity = 0.08 + dark * 0.34;
        }
      }
      if (g._torchCone) {
        // the air cone ends where the light lands (the prop's own scale divided out)
        const s = fg.matrixWorld.getMaxScaleOnAxis() || 1;
        const len = Math.max(0.4, reach) / s;
        g._torchCone.scale.set(len * TORCH_SPREAD, len, len * TORCH_SPREAD);
        g._torchCone.material.opacity = 0.02 + dark * 0.2;
      }
    }
    if (!dyn.built) return;
    for (let i = 0; i < dyn.torch.length; i++) {
      const slot = dyn.torch[i], g = slot.guard;
      if (!g || !g.flashlightOn || g.dead || !g._torchAim) { slot.light.visible = false; slot.light.intensity = 0; continue; }
      slot.light.visible = true;
      const origin = g._torchOrigin;
      slot.light.position.set(origin ? origin.x : g.group.position.x, origin ? origin.y : 1.45, origin ? origin.z : g.group.position.z);
      slot.target.position.set(g._torchAim.x, g._torchAim.y, g._torchAim.z);
      slot.light.intensity = 0.6 + dark * 1.5;
    }
  }
  // …and at 5 Hz, WHICH torches get one of the two real lamps. Re-picking
  // every frame would allocate a sort per frame for a decision that changes
  // when somebody walks a few metres.
  function assignTorchLights() {
    if (!dyn.built) return;
    const p = CBZ.player && CBZ.player.pos;
    if (!p) return;
    const near = nearestN(CBZ.guards || [], dyn.torch.length, p.x, p.z,
      function (g) { return g.group.position.x; }, function (g) { return g.group.position.z; },
      function (g) { return g.flashlightOn && !g.dead; });
    for (let i = 0; i < dyn.torch.length; i++) {
      const pick = near[i];
      dyn.torch[i].guard = (pick && pick.d < 46 * 46) ? pick.it : null;
    }
  }

  /* ==========================================================
     6. HOW DARK THE YARD IS ALLOWED TO GET is declared on the rig above
        (`nightFloor`), which multiplies the shared sun/hemi/bounce/fog at
        order 93.6 — after weather's lightning bump (@90) and before
        core/gfx.js's tone-map finalize (@94.5), so our result is scaled
        exactly as everyone else's is. The blackout's `skyCut` rides the same
        multiply, and is published (CBZ.skyCut) for the two things that light
        the screen without lighting the world: the sky dome and moon
        (core/sky.js) and the film grade's lifted black (core/renderer.js).
     ========================================================== */
  CBZ.onAlways(93.55, function () {
    const cut = on() ? skyCut() : 0;
    CBZ.skyCut = cut;                                 // (core/gfx.js takes the film's lifted black down by it)
    if (!on() && glintsDark) driveGlints(false);      // never leave the city's badges dark
  });

  /* PAINTED GLINTS. entities/headwear.js gives every cap badge and cord a
     faint emissive (gold 0x5a4210 x0.35, silver 0x4e565f x0.3) so the metal
     reads in daylight. In the blackout that is a row of officers' badges
     floating in the black: a light that is not there. Those two shared
     materials (and their PBR twins) go dark with the circuit and come back
     with it; outside the prison they are put straight back. */
  const GLINTS = [[0xc9a44a, 0x5a4210, 0.35], [0xb9c0c8, 0x4e565f, 0.3]];
  let glintsDark = false;
  function driveGlints(dark) {
    if (dark === glintsDark || !CBZ.cmat) return;
    glintsDark = dark;
    for (let i = 0; i < GLINTS.length; i++) {
      const G = GLINTS[i];
      const m = CBZ.cmat(G[0], { emissive: G[1], ei: G[2] });
      if (m && m.emissive) m.emissive.setHex(dark ? 0 : G[1]);
      const t = m && m._cbzTwin;
      if (t && t.emissive) t.emissive.setHex(dark ? 0 : G[1]);
    }
  }

  /* ==========================================================
     7. THE TICK
     ========================================================== */
  let fixT = 0;
  // driveWing() FIRST, always: it is what the wing and room regions read for
  // their own ambient, so a fixture driven before it would price itself off
  // last frame's power state.
  function driveAll() {
    driveWing();
    RIG.drive(true);                                  // fittings + the pooled floods
    driveGlints(blackout());
    assignTorchLights();
  }
  /* THE BREAKERS. The circuit changing state is driven the SAME frame, not
     on the next 5 Hz pass, so every fitting in the prison goes out (and comes
     back) together, with the contactor's clunk from the fitting nearest you. */
  let wasBlack = null;
  function powerFlipped() {
    const black = blackout();
    if (wasBlack === null || black === wasBlack) { wasBlack = black; return false; }
    wasBlack = black;
    return true;
  }
  function clunk() {
    const p = CBZ.player && CBZ.player.pos;
    if (!p || !CBZ.worldSfx || !(CBZ.game && CBZ.game.state === "playing")) return;
    let best = null, bd = Infinity;
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i];
      if (!f.mesh) continue;
      const dx = f.x - p.x, dz = f.z - p.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = f; }
    }
    if (best) { try { CBZ.worldSfx("switch", best.x, best.z, { y: 6, ref: 16, volume: 1, gap: 0.5 }); } catch (e) {} }
  }
  CBZ.onUpdate(21.5, function (dt) {
    if (!on()) return;
    buildDynamic();
    fixT -= dt;
    if (powerFlipped()) { fixT = 0; clunk(); }
    if (fixT <= 0) { fixT = 0.2; driveAll(); }
    driveTorches(dt);                                 // torches move every frame
  });
  // fixtures still obey the clock on the title screen — the prison behind the
  // menu is the same prison, and a yard whose floods pop on at "Start" is a
  // set being switched on. No pooled lights there: they follow a body that is
  // not yet playing.
  CBZ.onAlways(21.6, function (dt) {
    if (!on() || (CBZ.game && CBZ.game.state === "playing")) return;
    fixT -= dt;
    if (powerFlipped()) fixT = 0;
    if (fixT <= 0) { fixT = 0.35; driveWing(); RIG.drive(false); driveGlints(blackout()); }
  });

  /* ==========================================================
     8. THE CONTRACT
     ========================================================== */
  /* Every field below is the RIG's own live object, never a copy: a security
     regime that writes `kinds.night.out`, or a room pushed onto `rooms` by
     another builder, changes what the driver reads on its very next pass. */
  CBZ.prisonLights = {
    register: register,
    fixtures: fixtures,
    rooms: RIG.regions,        // the live region list — push a room and it lights
    kinds: RIG.kinds,
    level: lightAt,            // 0..1 light on a point — ask this, not the sun
    sky: RIG.sky,
    lightsOut: lightsOut,
    blackout: blackout,        // 00:00-05:00: every fixed light off
    skyCut: skyCut,            // 0..1 share of the night sky closed over it
    litByTorch: litByTorch,    // is (x, z) inside any live hand torch's beam
    inWing: inWing,
    roomAt: roomAt,
    torchThrow: RIG.torchThrow,
    rig: RIG,
  };

  /* THE RATCHET. `sightAtNoon` is pinned at 1: whatever the night costs a
     sensor, broad daylight must cost it nothing, or this file has quietly
     nerfed the whole detection game. `floors` counts fixtures whose kind has
     no schedule entry (impossible by construction — register() coerces —
     and therefore 0 forever). */
  CBZ.prisonNightAudit = function () {
    // (0,55) is the ONE bare patch the measurement can trust: the throat
    // between the two yards, outside every room shell, more than a flood
    // mast's radius from all eight, and — the trap the first draft fell into
    // — outside the sweep of all four searchlight pools, whose beams roam the
    // whole of both yards and were reading "midnight" as fully lit.
    const SX = 0, SZ = 55;
    const held = CBZ.dayness, heldK = CBZ.duskness;
    CBZ.dayness = 1; CBZ.duskness = 0;
    const noon = RIG.scale(null, SX, SZ);
    CBZ.dayness = 0; CBZ.duskness = 0;
    const midnight = RIG.scale(null, SX, SZ);
    // a point 4 m down a beam thrown 6 m out from the probe: scale() gives 1
    // for any point inside a live beam (litByTorch), so being in one is all of it
    const torchLit = inBeam(SX, SZ, SX, SZ + 6, false, SX, SZ + 4) ? 1 : RIG.scale(null, SX, SZ + 4);
    CBZ.dayness = held; CBZ.duskness = heldK;
    let unknown = 0;
    for (let i = 0; i < fixtures.length; i++) if (!RIG.kinds[fixtures[i].kind]) unknown++;
    return {
      on: on(), fixtures: fixtures.length, floods: floods.length,
      rooms: ROOMS.length, regions: RIG.regions.length,
      unknownKinds: unknown,
      sightAtNoon: Math.round(noon * 1000) / 1000,          // pinned at 1
      sightAtMidnight: Math.round(midnight * 1000) / 1000,
      sightUnderTorch: Math.round(torchLit * 1000) / 1000,  // a torch buys it all back
      skyLevel: Math.round(RIG.sky() * 1000) / 1000,
      lightsOut: lightsOut(), wingLevel: wingLevel,
      blackout: blackout(), skyCut: Math.round(skyCut() * 1000) / 1000,
      litFixtures: fixtures.filter(function (f) { return f.level > 0.02; }).length,
      litFaces: RIG.faces.filter(function (f) { return f.level > 0.02; }).length,
      dynamic: dyn.built ? (dyn.flood ? dyn.flood.lamps.length : 0) + dyn.torch.length : 0,
      torchCones: (CBZ.guards || []).filter(function (g) { return !!g._torchCone; }).length,
    };
  };
  });
})();

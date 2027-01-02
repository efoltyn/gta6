/* ============================================================
   city/armored.js — AGENT BRINKS: the ARMORED CASH TRUCK heist target.

   WHY: the city already has cars to steal and roofs to crack, but no
   high-stakes ROLLING SCORE — a target that's genuinely HARD to crack and
   pays a genuinely FAT haul. This is that target: every so often a boxy
   armored cash truck (Brink's-style) joins traffic and drives the roads
   like any other car. It is a real RISK/REWARD play:

     • HARD TO CRACK — the hull is heavily armored. Small-arms fire barely
       dents it (a wrap on cityDamageCar shrugs off ~94% of bullet energy
       against this truck only); you can empty a rifle into it and it just
       sparks. Ramming it does almost nothing.
     • CREW THAT FIGHTS — an armored crew rides with it. The moment you
       open up on the truck (or crack it), the guards BAIL OUT and engage:
       the two guards in the cab get out through their own doors, draw
       their weapons and fight the robber.
     • TAKE ITS KEYS, or BLOW IT OPEN. Whoever drives it off, or puts both
       guards down, unlocks the back by hand. Otherwise it is EXPLOSIVES. An RPG,
       a grenade, or a stuck C4 charge near the truck routes through the
       EXACT same cityExplosion chain everything else uses; we listen on
       that chain (wrap cityExplosion) and feed the blast straight into the
       truck's armored health. Enough boom = the doors blow → CRACKED.
     • THE LOAD IS IN THE BACK OF IT. The doors are blown out on their hinges
       and what it carried stands on the deck behind them, as bundles; it
       leaves by hand, into a bag (city/moneywork.js). The size of it is real
       reporting (see RESEARCH below): several hundred K to ~$1.5M mid-route;
       a full-route truck comes near the insurance limit of ~$2M.
     • ARMED ROBBERY = HEAT — cracking it is a loud, reported armed robbery:
       an instant armed-robbery report + a hard star spike, so the whole
       block lights up. There is no quiet way to take it.

   RESEARCH (web, June 2026 — used to scale the haul):
     • Cash-in-transit loads run ~$50k–$500k per vehicle on a typical run;
       single ATM/branch replenishment tills are ~$100k–$300k each.
     • Real armored-truck robberies (Brink's/Loomis, Philadelphia 2025–26)
       netted $700k, $1.5M, and up to $1.8M from a single truck.
     • Trucks are insurance-limited to ~$2M on the road in practice (a
       theoretical max fully-loaded truck is cited near half a billion, but
       that's not a street-robbery figure — we cap the game haul at ~$2M).
   So: HAUL_MIN $260k, HAUL_MAX $1.5M typical; a rarer "FULL ROUTE" truck
   rolls $1.6M–$2.0M and carries a better-armed escort. Concrete, grounded.

   PERF / SAFETY:
     • ONE truck alive at a time in Gang City, two in Frontier (one on a phone), spawned on a long cooldown only
       when the player is on the street and far from one — so it's an event,
       not a fixture. It IS an ordinary traffic car (CBZ.cityMakeCar), so the
       existing traffic AI drives it for free; we add only a handful of
       armored detail boxes + a beacon to its group (draw-call-cheap, all
       merged-adjacent shared material where possible).
     • The crew uses the ordinary passenger seats and pedestrian combat.
     • CITY-ONLY: every entry point gates on g.mode==="city"; jail and
       disaster-survival never run a line of this. Headless-guarded.
     • Wraps (cityDamageCar, cityExplosion) are additive: they call through
       to the original for every non-armored-truck car, so nothing else
       changes behaviour. Idempotent install guards prevent double-wrap on
       a hot reload.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // ---- tuning ---------------------------------------------------------------
  const TUNE = {
    spawnEvery: [540, 1000],   // seconds between truck appearances: twice or three times in a day, now that it does come by (it was 80 to 140 s of a truck nobody met)
    firstDelay: 240,           // grace before the first one can roll
    spawnFarFrom: 70,          // don't pop one right on top of the player
    maxAlive: 1,               // hard cap: one rolling score at a time
    hullHp: 1000,              // armored-health pool (separate from engineHp); explosives chew this
    shrug: 0.06,               // fraction of a bullet the hull takes (what a crash does to it is its weight and its metal: crashphys.js BODY.armored)
    blastToHull: 220,          // hull damage from one in-radius RPG/grenade/C4 blast (power 1)
    crackArmRange: 9,          // a blast within this of the truck couples into the hull
    haulMin: 260000,           // realistic mid-route haul floor ($260k)
    haulMax: 1500000,          // typical robbed-truck ceiling ($1.5M)
    haulFullMin: 1600000,      // a rarer "FULL ROUTE" truck...
    haulFullMax: 2000000,      // ...up to the ~$2M insurance-limit street load
    fullRouteChance: 0.22,     // chance any given truck is a fat full-route run
    despawnFar: 360,           // cull an untouched truck that drives way off
  };

  // the armored truck is a cash-in-transit truck: a medium-duty cab and an
  // armoured box (buildArmoredTruck below, registered as the "armored" car
  // style), spawned through the SAME model shape every traffic car uses.
  // body stays "van" so its mass/armour profile in vehicles.js is unchanged.
  const TRUCK_MODEL = {
    name: "Armored Cash Truck",
    value: 38000, rarity: 1.0,
    color: 0x3a3f45,           // gunmetal armor grey
    s: 1.22,                   // a touch larger/heavier than a normal van
    body: "van", detailStyle: "armored", designStyle: "armored",
    armoredTruck: true,
  };

  let _s = 99173;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  function ri(lo, hi) { return lo + rng() * (hi - lo); }

  /* FRONTIER: a land of sixteen banks is served by a fleet. One truck two or three times a day was one nobody met. Two are on the
     roads round you (one on a phone), a new one a few minutes after the last has gone. */
  if (CBZ.FRONTIER) { TUNE.maxAlive = CBZ.isMobileDevice ? 1 : 2; TUNE.spawnEvery = [70, 190]; TUNE.firstDelay = 25; }
  const trucks = [];           // the live armored-truck car records
  let nextSpawnT = TUNE.firstDelay;   // seconds of in-mode time until the next spawn attempt
  let _lastElapsed = 0;

  /* ============================================================
     THE TRUCK ITSELF — a cash-in-transit truck, built like one (2026-10-31,
     Opus 5.5). What was here: the cargo-van body with ~30 loose boxes bolted
     to its flanks after spawn (slab "armour", a slab grille, a stepped box
     "cupola") — a van wearing cardboard. What is here is the real class: a
     medium-duty conventional chassis (International MV / Freightliner M2
     size) carrying an armoured body, registered as a car style so the
     shared pipeline (vehicles.js) merges, LODs, dents and paints it like any
     other car.
       numbers  6.60 m long, 2.40 m wide over the box, 2.97 m to the roof,
                4.05 m wheelbase, 0.96 m tyres (duals at the back)
       cab      short sloped hood with its grille and lamps, arched fenders,
                a thick-framed armoured windscreen and small armoured door
                glass (the dressed cab shows through), a gun port under each
                door window, mirrors, steps, the saddle tank
       box      radiused armoured body: plate seams and rivet lines, two gun
                ports a side and two in the back, the curb-side crew door
                with its hinges and port, double rear doors with hinge
                knuckles, lock box and handles that swing (openBack) before
                a strong compartment, a bumper step, roof hatch,
                the body A/C unit, the company stripe and name
       lights   headlamps, cab markers, box clearance markers, round tails,
                and the amber beacon in a Group named "armored_beacon" that
                spawnTruck finds and the update loop blinks
     Nose +Z; ground y = 0. */
  const AT = { L: 6.60, W: 2.40, R: 0.48, zF: 2.30, zR: -1.75, cabB: 0.30, cabF: 1.72, hoodF: 3.08, top: 2.97, boxB: -3.24, boxBot: 0.98 };
  const BAY = { x: 0.98, y0: 1.08, y1: 2.77, deep: 1.05, hinge: 1.30 };      // the rear opening, how deep the compartment behind it is, and the leaves' lower hinge
  let _liveryMat = null;
  function liveryMat() {
    if (_liveryMat) return _liveryMat;
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 192;
    const x = c.getContext("2d");
    x.clearRect(0, 0, 1024, 192);
    // shield emblem
    x.fillStyle = "#d9a520";
    x.beginPath(); x.moveTo(40, 26); x.lineTo(150, 26); x.lineTo(150, 100); x.quadraticCurveTo(150, 150, 95, 172); x.quadraticCurveTo(40, 150, 40, 100); x.closePath(); x.fill();
    x.fillStyle = "#2c3036"; x.font = "bold 92px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("S", 95, 96);
    x.fillStyle = "#f0f1f2"; x.textAlign = "left";
    x.font = "bold 104px Arial, Helvetica, sans-serif";
    x.fillText("SECURIS", 182, 82);
    x.fillStyle = "#d9a520"; x.font = "bold 40px Arial, Helvetica, sans-serif";
    x.fillText("ARMORED  TRANSPORT", 186, 156);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    _liveryMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    _liveryMat._shared = true;
    return _liveryMat;
  }
  function buildArmoredTruck() {
    const K = CBZ.cityCarKit, SH = K.shape;
    const RBX = SH.RBX, CYLX = SH.CYLX, rod = SH.rod, bar = SH.bar, arc = SH.arc, put = SH.put;
    const root = new THREE.Group();
    const paint = K.paintMat("armored", 0x3a3f45, { metalness: 0.32, roughness: 0.5, envMapIntensity: 0.6 });
    const plate = K.sharedMat("cit-plate", 0x474d53);      // (not the "plastic" role: that is one black whatever colour it is asked for)
    const dark = K.roleMat("cit-dark", "plastic", 0x17191c);
    const rubber = K.roleMat("cit-rubber", "plastic", 0x111214);
    const gold = K.sharedMat("cit-gold", 0xd9a520, { emissive: 0x3a2a05, ei: 0.4 });
    const chrome = K.chromeMat(), glass = K.glassMat();
    const head = K.lightFrontMat(), tail = K.lightTailMat();
    const amber = K.sharedMat("semi-marker", 0xffb347, { emissive: 0xffa028, ei: 0.7 });
    const A = AT, hw = A.W / 2, cx = 1.10, zN = A.L / 2;
    const sides = (f) => { f(1); f(-1); };

    /* ---- CHASSIS + FRONT CLIP ---- */
    sides(function (s) { RBX(root, dark, s * 0.38, s * 0.48, 0.52, 0.78, A.boxB + 0.1, zN - 0.2, 0.01); });
    RBX(root, plate, -1.12, 1.12, 0.48, 0.80, zN - 0.24, zN, 0.06);                 // steel bumper
    RBX(root, dark, -1.0, 1.0, 0.42, 0.50, zN - 0.22, zN - 0.04, 0.01);
    put(root, K.boxGeo(0.30, 0.15, 0.012), K.plateMat(), 0, 0.64, zN + 0.004);
    // hood: crowned and sloped, narrower than the cab
    SH.loft(root, paint, [
      { z: A.cabF - 0.02, y: 1.20, hw: 0.95, hh: 0.47, pt: 5, pb: 14 },
      { z: 2.55, y: 1.18, hw: 0.93, hh: 0.42, pt: 5, pb: 14 },
      { z: A.hoodF, y: 1.12, hw: 0.88, hh: 0.34, pt: 4, pb: 14 },
    ], 28);
    // grille: dark core, bars, surround; the lamps either side
    RBX(root, plate, -0.62, 0.62, 0.82, 1.42, A.hoodF - 0.08, A.hoodF + 0.04, 0.04);
    RBX(root, dark, -0.55, 0.55, 0.87, 1.37, A.hoodF - 0.06, A.hoodF + 0.05, 0.01);
    for (let i = 0; i < 6; i++) { const y = 0.92 + i * 0.085; RBX(root, plate, -0.53, 0.53, y - 0.012, y + 0.012, A.hoodF + 0.03, A.hoodF + 0.06, 0.005); }
    sides(function (s) {
      RBX(root, dark, s * 0.63, s * 0.91, 0.92, 1.31, A.hoodF - 0.10, A.hoodF + 0.01, 0.03);
      for (const y of [0.925, 1.035, 1.30]) RBX(root, plate, s * 0.63, s * 0.91, y - 0.014, y + 0.014, A.hoodF - 0.02, A.hoodF + 0.055, 0.008);
      for (const x of [0.635, 0.905]) RBX(root, plate, s * (x - 0.014), s * (x + 0.014), 0.92, 1.31, A.hoodF - 0.02, A.hoodF + 0.055, 0.008);
      CYLX(root, chrome, 0.112, 0.03, s * 0.77, 1.168, A.hoodF + 0.005, "z", 22); CYLX(root, head, 0.090, 0.03, s * 0.77, 1.168, A.hoodF + 0.015, "z", 20);
      RBX(root, amber, s * 0.66, s * 0.88, 0.955, 1.005, A.hoodF, A.hoodF + 0.025, 0.01);
      // fender over the steer wheel + liner
      arc(root, paint, A.R + 0.08, 0.36, 0.05, -0.05, Math.PI + 0.2, s * 1.0, A.R, A.zF, 22);
      arc(root, dark, A.R + 0.05, 0.30, 0.02, 0.05, Math.PI, s * 0.98, A.R, A.zF, 16);
      // a push guard upright each side of the grille
      RBX(root, plate, s * 0.66, s * 0.74, 0.50, 1.40, zN - 0.08, zN + 0.02, 0.02);
    });
    RBX(root, plate, -0.74, 0.74, 1.34, 1.40, zN - 0.08, zN + 0.02, 0.02);

    /* ---- CAB ---- */
    const DZ = [0.600, 1.605]; K.cabTub(root, paint, { x: cx, y0: 1.0, floor: 1.225, y1: 1.72, zB: A.cabB, zF: A.cabF, z0: DZ[0], z1: DZ[1], t: 0.10 });     // lower cab: walls round a room
    RBX(root, paint, -cx + 0.02, cx - 0.02, 2.48, 2.66, A.cabB, 1.42, 0.08);             // roof
    sides(function (s) {
      // the armoured side: thick pillars, a small window, a gun port under it
      RBX(root, paint, s * (cx - 0.10), s * cx, 1.70, 2.52, A.cabB, 0.62, 0.02);
      RBX(root, paint, s * (cx - 0.10), s * cx, 2.30, 2.52, 0.60, 1.46, 0.02);
      // the door: as thick as a hand is wide, its glass no bigger than it must be, the port in it
      K.plateDoor(root, { id: s > 0 ? "FL" : "FR", side: s, x: cx + 0.004, t: 0.105, z0: DZ[0], z1: DZ[1], zu: 1.425, y0: 1.045, y1: 2.302, belt: 1.80, win0: 1.845, win1: 2.225, paint: paint, glass: glass, dark: dark, chrome: chrome, hinge: dark, pull: 1.64,
        extra: function (g, X, Z) { CYLX(g, chrome, 0.07, 0.03, X(0.004), 1.50, Z(1.05), "x", 16); CYLX(g, dark, 0.04, 0.035, X(0.006), 1.50, Z(1.05), "x", 14); for (const z of [0.70, 1.49]) for (const y of [1.12, 1.36, 1.74]) CYLX(g, chrome, 0.012, 0.012, X(0.005), y, Z(z), "x", 6); } });
      bar(root, paint, [s * (cx - 0.06), 1.70, A.cabF - 0.04], [s * (cx - 0.06), 2.56, 1.40], 0.14, 0.14);
      // step, grab handle, marker
      RBX(root, dark, s * 0.88, s * 1.12, 0.62, 0.66, 0.70, 1.20, 0.01);
      rod(root, chrome, [s * (cx + 0.04), 1.20, 1.66], [s * (cx + 0.04), 2.10, 1.66], 0.016);
      RBX(root, amber, s * (cx - 0.02), s * (cx + 0.015), 2.60, 2.65, 1.30, 1.40, 0.01);
      // mirror
      rod(root, dark, [s * cx, 2.10, 1.50], [s * 1.36, 2.10, 1.54], 0.014);
      rod(root, dark, [s * cx, 1.78, 1.50], [s * 1.36, 1.76, 1.54], 0.014);
      RBX(root, dark, s * 1.32, s * 1.42, 1.72, 2.16, 1.48, 1.60, 0.03);
      RBX(root, glass, s * 1.33, s * 1.41, 1.75, 2.13, 1.475, 1.485, 0.004);
    });
    // armoured windscreen in a heavy frame
    (function () {
      const zb = A.cabF - 0.02, yb = 1.74, zt = 1.42, yt = 2.50;
      const fl = Math.hypot(zt - zb, yt - yb), ang = Math.atan2(zb - zt, yt - yb);
      const m = put(root, K.rboxGeo(1.86, fl * 0.92, 0.02, 0.01), glass, 0, (yb + yt) / 2, (zb + zt) / 2 + 0.005);
      m.rotation.x = -ang;
      const f = put(root, K.rboxGeo(2.06, 0.10, 0.08, 0.02), paint, 0, yb + 0.02, zb - 0.01);
      f.rotation.x = -ang;
      bar(root, paint, [0, yb, zb], [0, yt, zt], 0.08, 0.06);
    })();
    RBX(root, dark, -1.0, 1.0, 2.52, 2.56, 1.40, 1.60, 0.01);                            // visor lip
    [-0.4, 0, 0.4].forEach(function (x) { RBX(root, amber, x - 0.05, x + 0.05, 2.62, 2.67, 1.38, 1.44, 0.01); });
    // saddle tank (curb side) and battery box (street side)
    CYLX(root, plate, 0.24, 0.8, -0.80, 0.64, -0.15, "z", 22);
    [-0.38, 0.08].forEach(function (z) { CYLX(root, dark, 0.25, 0.04, -0.80, 0.64, z, "z", 22); });
    RBX(root, dark, 0.56, 1.02, 0.42, 0.86, -0.55, 0.20, 0.03);
    // exhaust up the back of the cab
    CYLX(root, chrome, 0.06, 1.8, 0.92, 1.85, 0.20, "y", 14);
    rod(root, chrome, [0.92, 0.96, 0.20], [0.55, 0.72, 0.20], 0.055);

    K.dressCabin(root, {
      cabW: (cx - 0.1) * 2, zR: A.cabB + 0.12, zF: A.cabF - 0.12,
      zTR: A.cabB + 0.12, zTF: 1.36, roofW: (cx - 0.12) * 2,
      beltY: 1.80, roofY: 2.44, floorY: 1.26, rows: 1, seatLayout: "cab2",
      doorSpans: [DZ], doors: [1, -1].map((s) => ({ id: s > 0 ? "FL" : "FR", side: s, row: 0, z0: DZ[0], z1: DZ[1] })),
    }, { style: "armored" });

    /* ---- THE ARMOURED BOX ---- */
    const bF = A.cabB - 0.04, bB = A.boxB, bm = (bF + bB) / 2;
    RBX(root, paint, -hw, hw, A.top - 0.12, A.top, bB, bF, 0.055);                       // roof, deck, the wall to the cab
    RBX(root, paint, -hw, hw, A.boxBot, BAY.y0, bB, bF, 0.045);
    RBX(root, paint, -hw + 0.05, hw - 0.05, A.boxBot + 0.05, A.top - 0.05, bF - 0.10, bF, 0.02);
    RBX(root, paint, -hw, hw, BAY.y1, A.top, bB, bB + 0.16, 0.055);
    sides(function (s) {
      RBX(root, paint, s * (hw - 0.12), s * hw, A.boxBot, A.top, bB, bF, 0.055);
      RBX(root, paint, s * BAY.x, s * hw, A.boxBot, A.top, bB, bB + 0.16, 0.055);
      // in the back: a rack down each side, and the boxes the tills go out in
      [1.50, 2.06].forEach(function (y, l) {
        RBX(root, plate, s * 0.60, s * (hw - 0.11), y - 0.02, y, bB + 0.36, bB + BAY.deep, 0.004);
        for (let i = 0; i < 3; i++) RBX(root, (i + l) % 3 ? dark : gold, s * (0.63 + 0.145 * i), s * (0.76 + 0.145 * i), y, y + 0.20, bB + 0.42 + 0.03 * ((i * 2 + l) % 3), bB + BAY.deep - 0.05, 0.012);
      });
    });
    RBX(root, plate, -hw + 0.11, hw - 0.11, BAY.y0, A.top - 0.11, bB + BAY.deep, bB + BAY.deep + 0.04, 0.01);
    RBX(root, dark, -hw + 0.1, hw - 0.1, 0.80, A.boxBot + 0.02, bB + 0.1, bF - 0.1, 0.01);  // sub-frame
    // steel angle up its four corners and round its roof, a skirt rail at its foot
    sides(function (s) {
      for (const z of [bF - 0.03, bB + 0.03]) RBX(root, plate, s * (hw - 0.085), s * (hw + 0.012), A.boxBot + 0.02, A.top - 0.03, z - 0.045, z + 0.045, 0.03);
      RBX(root, plate, s * (hw - 0.085), s * (hw + 0.012), A.top - 0.08, A.top + 0.012, bB - 0.005, bF + 0.005, 0.03);
      RBX(root, plate, s * (hw - 0.03), s * (hw + 0.022), A.boxBot - 0.01, A.boxBot + 0.08, bB, bF, 0.01);
    });
    for (const z of [bF - 0.03, bB + 0.03]) RBX(root, plate, -hw + 0.02, hw - 0.02, A.top - 0.08, A.top + 0.012, z - 0.045, z + 0.045, 0.03);
    sides(function (s) {
      // well liner + steel arch trim over the rear duals
      arc(root, dark, A.R + 0.06, 0.62, 0.02, 0.0, Math.PI, s * 0.92, A.R, A.zR, 18);
      // plate seams + rivet lines
      [-2.35, -1.10, 0.0 - 0.15].forEach(function (z) { RBX(root, dark, s * hw, s * (hw + 0.006), A.boxBot + 0.06, A.top - 0.06, z - 0.006, z + 0.006, 0.002); });
      [A.boxBot + 0.14, A.top - 0.14].forEach(function (y) {
        for (let z = bB + 0.15; z < bF - 0.1; z += 0.22) CYLX(root, plate, 0.012, 0.012, s * (hw + 0.004), y, z, "x", 6);
      });
      // the company stripe and name (curb side s=-1 sits aft of the crew door
      // so the livery never floats across the door frame, hinges, or window)
      RBX(root, gold, s * hw, s * (hw + 0.008), 1.36, 1.50, bB + 0.06, bF - 0.06, 0.003);
      const livW = s < 0 ? 2.05 : 2.6, livH = s < 0 ? 0.39 : 0.49;
      const livZ = s < 0 ? -2.02 : (bm + 0.2);
      const livY = s < 0 ? 2.04 : 2.02;
      const nm = put(root, new THREE.PlaneGeometry(livW, livH), liveryMat(), s * (hw + 0.005), livY, livZ, 0, s * Math.PI / 2, 0);
      nm.geometry._shared = true;
      nm.castShadow = false;
      nm.receiveShadow = false;
      nm.raycast = CBZ.noRay;
      nm.userData.decal = true;
      nm.userData.noHit = true;
      nm.userData.goreDecal = true;
      // gun ports: a steel boss with a dark port
      [-2.75, -0.55].forEach(function (z) {
        CYLX(root, plate, 0.075, 0.03, s * (hw + 0.012), 1.70, z, "x", 18);
        CYLX(root, dark, 0.045, 0.035, s * (hw + 0.015), 1.70, z, "x", 14);
      });
      // box clearance markers
      [bB + 0.1, bF - 0.1].forEach(function (z) { RBX(root, amber, s * (hw - 0.02), s * (hw + 0.012), A.top - 0.14, A.top - 0.08, z - 0.05, z + 0.05, 0.01); });
      // rear duals mud flap
      RBX(root, rubber, s * 0.62, s * 1.18, 0.12, 0.62, A.zR - 0.60, A.zR - 0.57, 0.01);
    });
    // the curb-side crew door: frame, hinges, small window, port, handle
    (function () {
      const x = -hw - 0.006, z0 = -0.85, z1 = -0.05;
      RBX(root, dark, x - 0.004, x + 0.004, A.boxBot + 0.06, 2.62, z0 - 0.01, z0 + 0.01, 0.002);
      RBX(root, dark, x - 0.004, x + 0.004, A.boxBot + 0.06, 2.62, z1 - 0.01, z1 + 0.01, 0.002);
      RBX(root, dark, x - 0.004, x + 0.004, 2.61, 2.63, z0, z1, 0.002);
      [1.25, 2.30].forEach(function (y) { CYLX(root, plate, 0.03, 0.14, x - 0.02, y, z1 + 0.02, "y", 10); });
      RBX(root, plate, x - 0.02, x + 0.01, 2.06, 2.40, z0 + 0.22, z1 - 0.22, 0.02);
      RBX(root, glass, x - 0.025, x - 0.018, 2.10, 2.36, z0 + 0.26, z1 - 0.26, 0.01);
      RBX(root, chrome, x - 0.03, x, 1.60, 1.66, z0 + 0.08, z0 + 0.24, 0.01);
      RBX(root, plate, -hw - 0.14, -hw + 0.02, 0.70, 0.75, z0, z1, 0.01);               // step
    })();
    // the rear: the lamps on its posts, and two leaves of plate between them
    const rz = bB - 0.006;
    sides(function (s) {
      const px = s * (BAY.x + hw) / 2;
      CYLX(root, tail, 0.07, 0.03, px, 1.20, rz - 0.015, "z", 16);
      CYLX(root, amber, 0.055, 0.03, px, 1.04, rz - 0.015, "z", 14);
      CYLX(root, head, 0.04, 0.03, px, 1.35, rz - 0.015, "z", 12);
      RBX(root, amber, s * (hw - 0.14), s * (hw - 0.04), A.top - 0.12, A.top - 0.06, rz - 0.02, rz, 0.01);
      RBX(root, gold, s * BAY.x, s * (hw - 0.02), 2.62, 2.72, rz - 0.01, rz, 0.003);
      const D = new THREE.Group(), X = function (x) { return s * (x - BAY.x); }, Y = function (y) { return y - BAY.hinge; };      // (x from the middle of the truck, y from the road)
      D.name = s > 0 ? "cit_door_L" : "cit_door_R"; D.position.set(s * BAY.x, BAY.hinge, bB + 0.045); root.add(D);
      RBX(D, paint, X(0.006), X(BAY.x - 0.004), Y(BAY.y0 + 0.008), Y(BAY.y1 - 0.008), -0.045, 0.045, 0.012);
      RBX(D, gold, X(0.006), X(BAY.x - 0.004), Y(2.62), Y(2.72), -0.055, -0.045, 0.003);
      [1.30, 2.05, 2.56].forEach(function (y) { CYLX(D, plate, 0.032, 0.15, 0, Y(y), -0.050, "y", 10); });
      CYLX(D, plate, 0.07, 0.03, X(0.55), Y(2.0), -0.055, "z", 18);
      CYLX(D, dark, 0.04, 0.035, X(0.55), Y(2.0), -0.060, "z", 14);
      RBX(D, chrome, X(0.24), X(0.46), Y(1.58), Y(1.64), -0.085, -0.045, 0.01);
      if (s < 0) RBX(D, plate, X(-0.20), X(0.20), Y(1.44), Y(1.76), -0.105, -0.045, 0.02);     // the lock, on the leaf that shuts last
      // its inside: the bar that draws the bolts, and the bolts
      RBX(D, plate, X(0.10), X(BAY.x - 0.08), Y(1.56), Y(1.66), 0.045, 0.062, 0.004);
      rod(D, chrome, [X(0.08), Y(1.13), 0.066], [X(0.08), Y(2.72), 0.066], 0.014);
      for (const m of D.children) { m.castShadow = false; m.userData.noSeal = true; }
    });
    RBX(root, plate, -hw + 0.06, hw - 0.06, 0.50, 0.70, bB - 0.22, bB + 0.05, 0.02);     // bumper step
    for (let i = 0; i < 6; i++) RBX(root, dark, -0.9 + i * 0.36, -0.9 + i * 0.36 + 0.2, 0.70, 0.705, bB - 0.2, bB - 0.02, 0.002);
    // roof: escape hatch, body A/C, the beacon
    RBX(root, plate, -0.40, 0.40, A.top - 0.01, A.top + 0.06, -2.2, -1.5, 0.03);
    RBX(root, dark, -0.30, 0.30, A.top + 0.06, A.top + 0.08, -2.1, -1.6, 0.01);
    RBX(root, plate, -0.55, 0.55, A.top - 0.01, A.top + 0.22, -0.40, 0.18, 0.05);
    for (let i = 0; i < 5; i++) RBX(root, dark, -0.45, 0.45, A.top + 0.222, A.top + 0.226, -0.34 + i * 0.11, -0.30 + i * 0.11, 0.002);
    const bg = new THREE.Group();
    bg.name = "armored_beacon";
    CYLX(bg, dark, 0.13, 0.05, 0, A.top + 0.245, -0.95, "y", 16);
    CYLX(bg, K.sharedMat("cit-beacon", 0xffb030, { basic: true }), 0.10, 0.15, 0, A.top + 0.345, -0.95, "y", 16, 0.11);
    root.add(bg);

    /* ---- WHEELS ---- */
    const rim = "steel";
    sides(function (s) {
      const fw = K.makeWheel(A.R, 0.28, rim, 0.55);
      fw.rotation.z = -s * Math.PI / 2; fw.position.set(s * 1.0, A.R, A.zF); root.add(fw);
      [0.98, 0.68].forEach(function (x) {
        const rw = K.makeWheel(A.R, 0.27, rim, 0.55);
        rw.rotation.z = -s * Math.PI / 2; rw.position.set(s * x, A.R, A.zR); root.add(rw);
      });
    });
    root.userData.loftBody = true;
    root.userData.vehicleDims = { width: A.W, length: A.L, height: A.top + 0.1, wheelbase: A.zF - A.zR };
    return root;
  }
  CBZ.carStyleBuilders = CBZ.carStyleBuilders || {};
  CBZ.carStyleBuilders.armored = buildArmoredTruck;

  // ---- after spawn: hand the update loop the beacon the body was built with --
  // FIXED CONSTANTS ONLY in here: this runs between spawns, so a draw on the
  // module rng() would shift every later spawn roll.
  function dressTruck(grp) {
    let beacon = null;
    grp.traverse(function (o) { if (!beacon && o.name === "armored_beacon") beacon = o; });
    const dress = { userData: { beacon: beacon } };
    grp.userData._armoredDress = dress;
    return dress;
  }
  // ---- spawn ----------------------------------------------------------------
  function spawnTruck() {
    if (CBZ.net?.noSim?.() || trucks.length >= TUNE.maxAlive || g.mode !== "city" || !CBZ.city || !CBZ.city.arena) return;
    if (!CBZ.cityMakeCar) return;
    const A = CBZ.city.arena, P = CBZ.player;
    if (!A.roads || !A.roads.length || !P) return;

    // pick a road segment whose chosen seat is far enough from the player
    let r = null, x = 0, z = 0, along = 0, dirSign = 1, lane = 0, laneIdx = 0, heading = 0, tries = 0;
    /* ON A ROAD NEAR YOU, WHERE YOU DO NOT SEE IT COME. It was drawn from every road in the
       world and taken away again past 360 m: in a land of sixteen towns that was the same
       breath, every time, and nobody ever met one. */
    if (CBZ.roadPick) {
      const q = CBZ.roadPick({ near: { x: P.pos.x, z: P.pos.z }, minDist: 110, maxDist: 330, unseen: true, spacing: 9, tries: 30, rng: rng });
      if (!q) return false;
      r = q.road; x = q.x; z = q.z; dirSign = q.dirSign; laneIdx = q.laneIdx; lane = q.lane; heading = q.heading;
    } else do {
      r = A.roads[(rng() * A.roads.length) | 0];
      along = (rng() - 0.5) * r.len * 0.8;
      dirSign = rng() < 0.5 ? 1 : -1;
      // ride the outer (curb) lane — ROAD-AWARE via CBZ.roadLanes so a highway
      // truck sits in the REAL outermost lane (past the median), not the global-2
      // guess (config.js loads first, so the helper is always there).
      laneIdx = CBZ.roadLanesPerDir(r) - 1;
      lane = CBZ.roadLaneCenter(r, dirSign, laneIdx);
      x = r.vertical ? r.x + lane : r.x + along;
      z = r.vertical ? r.z + along : r.z + lane;
      heading = r.vertical ? (dirSign > 0 ? 0 : Math.PI) : (dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
      tries++;
    } while (tries < 10 && Math.hypot(x - P.pos.x, z - P.pos.z) < TUNE.spawnFarFrom);

    const c = makeTruck(x, z, heading, r.vertical);
    if (!c) return;
    // slot it into traffic exactly like spawnCityTraffic does so the AI drives it
    c.road = r; c.lane = lane; c.laneIdx = laneIdx; c.dirSign = dirSign;
    const cruise = (CBZ.CITY && CBZ.CITY.traf && CBZ.CITY.traf.cruise) || [7, 12];
    c.baseV = (cruise[0] + rng() * (cruise[1] - cruise[0])) * 0.85;   // a heavy truck cruises a touch slower
    c.v = c.baseV * 0.6;
    trucks.push(c);
    return true;
  }
  // one of them, anywhere, with its load on the books
  function makeTruck(x, z, heading, vertical) {
    const c = CBZ.cityMakeCar(x, z, heading, vertical, TRUCK_MODEL, 0.18);
    if (!c) return null;
    c.armoredTruck = true;
    c.armoredCracked = c.armoredGuardsOut = c.armoredAggroed = false;
    c.armoredGuards = [];
    c.fullRoute = rng() < TUNE.fullRouteChance;
    c.armoredHull = Math.round(TUNE.hullHp * (c.fullRoute ? 1.25 : 1));
    c.armoredHaul = c.fullRoute ? ri(TUNE.haulFullMin, TUNE.haulFullMax) : ri(TUNE.haulMin, TUNE.haulMax);
    /* A TRUCK CARRIES WHAT THE NEIGHBOURHOOD BANKS: the same districtCash() a
       bank's vault is derived from, against the citywide mean, held to a half
       and a double (a route crosses several districts). It is a balance like
       any other (city/shops.js CBZ.cityTill): what leaves it, leaves it once. */
    const TL = CBZ.cityTill;
    if (TL && TL.districtCash && TL.districtOf) {
      try {
        const dk = TL.districtOf({ cx: x, cz: z }), here = TL.districtCash(dk).cash, E = CBZ.cityEcon;
        let tot = 0, n = 0;
        for (const k of (E && E.DISTRICTS) ? Object.keys(E.DISTRICTS) : [dk]) { const v = TL.districtCash(k).cash; if (v > 0) { tot += v; n++; } }
        if (tot > 0 && here > 0) c.armoredHaul *= Math.max(0.5, Math.min(2, here * n / tot));
      } catch (e) { /* no ledger yet: the roll stands */ }
    }
    c.armoredHaul = Math.round(c.armoredHaul / 1000) * 1000;
    if (TL && TL.declare) TL.declare(c, { name: "Agent Brinks truck", kind: "armored", point: "vault", amount: c.armoredHaul });
    CBZ.cityWhenCarBuilt(c, equipTruck);
    return c;
  }

  const cab = ["driver", "shotgun"];
  function clearCab(c) {
    CBZ.carOccupancyClear(c);
    for (const slot of cab) CBZ.carSeats.release(c, slot);
    c._crewIn = false;
  }
  function equipTruck(c) {
    if (!c.armoredTruck || c._scrapped) return;
    dressTruck(c.group);
    installCrew(c);
  }
  function installCrew(c) {
    if (c.armoredGuardsOut || c._crewIn || c.player || c.stolen || !c._occFrame) return;
    if (!c.armoredGuards.length) clearCab(c);
    for (let i = c.armoredGuards.length; i < cab.length; i++) {
      const slot = cab[i], H = c._crewH || (c._crewH = {}), weapon = c.fullRoute && slot === "shotgun" ? "SMG" : "Pistol";
      const p = CBZ.cityPostSoon(H, c.pos.x, c.pos.z, {
        job: "security guard", archetype: "security", kind: "security", src: "armored:" + slot,
        controlled: true, armed: true, weapon, allowVisibleSpawn: true,
      });
      if (!p && H.J) { c._crewRetry = (g.elapsed || 0) + 0.02; return; }          // (he is being made: a tenth of a second for the two, whole)
      if (p) {
        p.armoredGuard = true; p.kind = "security";
        p.armed = true; p.weapon = weapon; p.ammo = weapon === "SMG" ? 30 : 15;
        p.maxHp = p.hp = 145; p.aggr = 0.85;
        p._spawnHidden = false; p._hidT = 0; p.group.visible = true;
      }
      if (!p || !CBZ.carOccupancySeat(c, slot, p, { armed: true, spawned: true })) {
        if (p) CBZ.cityUnpostNpc(p);
        for (const q of c.armoredGuards) CBZ.cityUnpostNpc(q);
        clearCab(c); c.armoredGuards.length = 0;
        c._crewRetry = (g.elapsed || 0) + 1;
        return;
      }
      c.armoredGuards.push(p);
    }
    c._crewIn = true;
  }
  // Retain the identities in the cab. A pull has already released the driver,
  // while a hull strike can catch both guards still in their seats.
  function attacked(t, by) {
    if (!t?.armoredTruck || t.armoredGuards.includes(by)) return;
    const player = by && (by === CBZ.player || by === CBZ.city.playerActor);
    const target = player ? CBZ.city.playerActor : by;
    if (!t.armoredGuardsOut) {
      if (t._deferred) CBZ.cityMaterializeCar(t);
      t.armoredGuardsOut = true; t._crewIn = false;
      if (!t.player) { t.ai = false; t._trafficStep = null; t.baseV = t.v = t.vx = t.vz = 0; }
      for (const p of t.armoredGuards) {
        if (p._occCar === t && !p.dead) CBZ.carOccupantStepOut(t, p, { state: "walk", stumble: false, fast: true });
      }
    }
    if (!target) return;
    t.armoredAggroed = true;
    for (const p of t.armoredGuards) {
      if (p.dead || p.hp <= 0 || p.inCar || p.cuffed || p.restraint || p.ko > 0 || p.surrender || !p.armed) continue;
      p._holstered = p._gunLowered = p._gunHidden = false;
      p.rage = target; p.alarmed = Math.max(p.alarmed || 0, 8);
      CBZ.syncActorWeapon?.(p);
    }
    if (player && (!t._reported || t.armoredCracked && t._reported < 4)) {
      t._reported = t.armoredCracked ? 4 : 3;
      spikeHeat(t);
    }
  }
  function jacked(t, driver, by) {
    if (t.armoredGuards?.includes(driver)) attacked(t, by || CBZ.player);
  }

  // A route's cash belongs to this vehicle. Continue must never roll another
  // route, replace a missing guard or spill the same load a second time.
  function snapshot(t) {
    if (!t?.armoredTruck || !t._tillSpec) return;
    return { full: !!t.fullRoute, hull: t.armoredHull, haul: t.armoredHaul,
      balance: CBZ.cityTill.holds(t, {}).amount, cracked: !!t.armoredCracked };
  }
  function restore(t, rec) {
    if (!rec || t.model?.name !== TRUCK_MODEL.name || !t.stolen) return;
    if (live(t)) return; // a retained vehicle already owns its ledger
    // A guest return is created through the generic traffic constructor.
    // Clear its placeholder driver before anyone can jack it a second time.
    if (!t.player) t._left = "all";
    t.armoredTruck = true; t.fullRoute = !!rec.full;
    t.armoredGuards = []; t.armoredGuardsOut = t.armoredAggroed = true;
    t.armoredCracked = !!rec.cracked; t._reported = t.armoredCracked ? 4 : 3;
    const hp = TUNE.hullHp * (t.fullRoute ? 1.25 : 1);
    t.armoredHull = Math.min(hp, Math.max(0, Number.isFinite(rec.hull) ? rec.hull : hp));
    t.armoredHaul = Math.min(TUNE.haulFullMax * 2, Math.max(0, rec.haul | 0));
    const amount = Math.min(t.armoredHaul, Math.max(0, rec.balance | 0));
    CBZ.cityTill.declare(t, { name: "Agent Brinks truck", kind: "armored", point: "vault", amount });
    trucks.push(t);
    CBZ.cityWhenCarBuilt(t, function (c) {
      if (!c.armoredTruck) return;
      if (!c.player) clearCab(c);
      equipTruck(c);
      if (c.armoredCracked) openBack(c, false);
      else if (c.armoredHull < hp) sprung(c, 1 - c.armoredHull / hp);
    });
  }

  // ---- the heat spike: armed robbery of an armored truck ----------------------
  function spikeHeat(truck) {
    if (g.mode !== "city" || !truck) return;
    const x = truck.pos.x, z = truck.pos.z;
    if (CBZ.cityCrime) CBZ.cityCrime(140, { instant: true, x: x, z: z, type: "armed-robbery" });
    // a hardened-target robbery is a major incident: shove the heat up hard
    // (forceStars caps at 4★ by design — a 5★ still requires an actual spree).
    if (CBZ.cityForceStars) CBZ.cityForceStars(truck.armoredCracked ? 4 : 3);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // ---- CRACK: enough explosive damage, and the back of it is open -------------
  function crackTruck(truck, actor) {
    if (!truck || truck.armoredCracked || g.mode !== "city") return;
    truck.armoredCracked = true;
    if (CBZ.cityEngineWear) CBZ.cityEngineWear(truck, 1e4);      // it rolls to a stop and smokes (not a fire: there is a man at the back of it)
    attacked(truck, actor);
    if (CBZ.sfx) CBZ.sfx("explosion");
    const t = truck;
    if (t._deferred && CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(t, function () { openBack(t, false); });      // (no body yet, a phone: it stands open from the moment it has one)
    else openBack(t, true);
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Armored truck blown open in the street.", 3, { from: "Scanner", app: "news" });
  }

  /* ============================================================
     ITS BACK. Two leaves hang where they were thrown, the load stands on the
     deck behind them, in the truck's own books (CBZ.cityTill) until a hand
     takes it, and it goes with the truck if the truck goes.
     ============================================================ */
  const backs = [];            // one for every truck that stands open
  const backOf = function (t) { for (const b of backs) if (b.t === t) return b; return null; };
  const _w = new THREE.Vector3();
  function openBack(t, blown, hand) {
    const BW = CBZ.boltwork, TL = CBZ.cityTill, L = t && t.group && t.group.getObjectByName("cit_door_L"), R = L && t.group.getObjectByName("cit_door_R");
    if (!BW || !TL || !R) return null;
    const old = backOf(t); if (old) shutBooks(old);
    const G = new THREE.Group(), d = 0.60;
    G.name = "cit-load"; G.position.set(0, BAY.y0, AT.boxB + 0.12 + d / 2); G.rotation.y = Math.PI; L.parent.add(G); t.group.updateWorldMatrix(true, true);
    const b = { t: t, group: G, dims: { w: 1.0, h: 0.5, d: d }, grade: "box", open: true, id: "armored", name: "Agent Brinks truck", job: null, x: 0, y: 0, z: 0,
      doors: [{ g: L, s: 1, a: Math.abs(L.rotation.y), w: blown ? 9 : 0, to: 2.75, sag: 0.02 }, { g: R, s: -1, a: Math.abs(R.rotation.y), w: blown ? 6.5 : 0, to: 2.05, sag: 0.075 }] };
    const at = standing(b), nx = -Math.sin(t.heading || 0), nz = -Math.cos(t.heading || 0);       // (out of the back of it)
    if (blown) {
      const MW = CBZ.moneyWork, y = at.y + 0.5, floor = CBZ.floorAt ? CBZ.floorAt(b.x + nx * 1.6, b.z + nz * 1.6, at.y) || 0 : 0;
      // what the blast took with it: a few bundles in the road, and paper in the air
      if (MW) for (let i = 0; i < 3; i++) {
        const cap = Math.min(40000, Math.floor(inBack(b) * 0.02 / 10000) * 10000), n = cap > 0 ? TL.take(t, { max: cap, by: "player" }).taken || 0 : 0, a = 1.3 + i * 0.75, l = (i - 1) * 0.8;
        if (n > 0) MW.spill(b.x + nx * a - nz * l, floor + 0.3, b.z + nz * a + nx * l, n, { src: "armored", srcName: b.name, note: 0, unit: 10000, by: "player" });
      }
      if (MW && MW.notes) MW.notes(b.x + nx * 0.2, y, b.z + nz * 0.2, 80, { spread: 1.5, up: 2.6, vx: nx * 2.6, vz: nz * 2.6, life: 70, floorY: floor, note: 0 });
      if (CBZ.volfx) CBZ.volfx.sparks(b.x + nx * 0.1, y, b.z + nz * 0.1, 40, { speed: 8, nrm: { x: nx, y: 0.3, z: nz }, floorY: floor, ember: 0.4, life: 0.9 });
    } else for (const D of b.doors) { if (hand) D.w = D.s < 0 ? 3.2 : 4.1; else D.a = D.to - 0.6; hang(D); }      // (by the key: they swing out)
    BW.fill(b, inBack(b)); backs.push(b);
    return b;
  }
  function standing(b) { _w.set(0, 0, b.dims.d / 2).applyMatrix4(b.group.matrixWorld); b.x = _w.x; b.y = _w.y; b.z = _w.z; return b; }
  function inBack(b) { return CBZ.cityTill.holds(b.t, {}).amount || 0; }
  function hang(D) { D.g.rotation.set(0, -D.s * D.a, D.s * D.sag * Math.min(1, D.a)); }
  function shutBooks(b) { const i = backs.indexOf(b); if (i < 0) return; backs.splice(i, 1); if (b.job && !b.job.done) b.job.stop("stopped"); CBZ.boltwork.empty(b); if (b.group.parent) b.group.parent.remove(b.group); }
  function tickBack(b, dt) {
    const t = b.t, P = CBZ.player && CBZ.player.pos;
    for (const D of b.doors) {
      if (!D.w) continue;
      D.w *= Math.exp(-1.5 * dt); D.a += D.w * dt;
      if (D.a > D.to) { D.a = D.to; D.w *= -0.15; if (CBZ.sfx && Math.abs(D.w) > 0.3) CBZ.sfx("car_metal", { dist: P ? Math.hypot(P.x - b.x, P.z - b.z) : 0 }); }
      if (Math.abs(D.w) < 0.04) D.w = 0;
      hang(D);
    }
    // gone up or taken away, with whatever was still in it
    if (!t.group || !t.group.parent || t._exploded || t._husk) { if (CBZ.moneyWork && b.stock && b.stock.left > 0) CBZ.moneyWork.notes(b.x, b.y + 0.6, b.z, 60, { spread: 2, up: 3.5, life: 50 }); shutBooks(b); return; }
    b.group.updateWorldMatrix(true, false); standing(b);
    if (b.stock && b.stock.left <= 0 && !(b.job && !b.job.done)) shutBooks(b);
  }
  // by hand: into the bag by him, or one he shakes out
  function storeOf(b) {
    const S = CBZ.boltwork.store(b, function (want) { return CBZ.cityTill.take(b.t, { max: want, by: "player" }).taken || 0; }, function (bag, n) { if (CBZ.cityStickup) CBZ.cityStickup.bagged(bag, n, false); });
    if (!S || !S.n()) return null;
    S.edge += 0.06; S.brace = null; S.roof = null;                // (his thighs at the bumper step; nothing over his head)
    return S;
  }
  function loadFrom(b, actor) { const S = storeOf(b); if (S && (!actor || actor === CBZ.player)) { told(1); toBank(); } return S && (b.job = CBZ.moneyWork.empty(actor || CBZ.player, S, { front: false })); }      // (the bag beside him: the step is in front)
  // your people empty it too (city/crewbags.js)
  (CBZ.moneyHolds || (CBZ.moneyHolds = [])).push(function (each) {
    for (const b of backs) if (b.stock && b.stock.left > 0 && !(b.job && !b.job.done)) {
      const S = storeOf(b); if (!S) continue;
      each({ ref: b, lot: null, outside: true, x: b.x - S.fx * 0.7, z: b.z - S.fz * 0.7, y: b.y - 0.9, n: b.stock.left, side: false, store: function () { return storeOf(b); }, job: function (J) { b.job = J; } });
    }
  });
  if (CBZ.interactions && CBZ.interactions.registerFixtures) CBZ.interactions.registerFixtures({
    id: "truck-load", kind: "truck-load", prio: 12, thumb: true,
    list: function (ctx, px, pz) { for (const b of backs) if (b.stock && b.stock.left > 0 && Math.abs(b.x - px) < 4 && Math.abs(b.z - pz) < 4) return [b]; return null; },
    reach: function () { return 2.3; }, dot: function () { return 0.3; }, name: function () { return "Armored truck"; },
    verbs: [{ id: "truck-take", slot: "e", prio: 9, bad: true, label: function (b) { return "Take $" + fmt(b.stock.left); },
      canShow: function (b) { return !(b.job && !b.job.done); }, onSelect: function (b) { loadFrom(b); } }],
  });

  /* BY THE KEY. The ring that starts it opens the back of it. Whoever has taken the truck, or has put its two men
     down, has the ring: he stops, walks round, and unlocks it. Nothing is blown up, and it drives on afterwards. */
  const keyed = function (t) { return !!t.stolen || t.armoredGuardsOut && t.armoredGuards.length > 0 && t.armoredGuards.every(function (p) { return p.dead || p.hp <= 0 || p.ko > 0 || p.cuffed || p.restraint || p.surrender; }); };
  const tailOf = function (t, d) { const h = t.heading || 0, k = d - AT.boxB; return { x: t.pos.x - Math.sin(h) * k, z: t.pos.z - Math.cos(h) * k }; };
  function unlock(t, actor) {
    if (!t || t.armoredCracked || t._unlocking || !keyed(t) || !t.group) return null;
    const V = CBZ.verbs, L = t.group.getObjectByName("cit_door_R"), who = actor || CBZ.player; if (!L) return null;
    const done = function () {
      t._unlocking = null; if (t.armoredCracked) return; t.armoredCracked = true;
      if (CBZ.sfx) { CBZ.sfx("switch"); CBZ.sfx("car_metal"); }
      if (!t._reported) { t._reported = 3; spikeHeat(t); }
      openBack(t, false, true); told(1);
    };
    if (!V || !V.work) { done(); return true; }
    const h = t.heading || 0, nx = -Math.sin(h), nz = -Math.cos(h), at = tailOf(t, 0.78), P = new THREE.Vector3(); let u = 0;
    const lock = function () { L.updateWorldMatrix(true, false); return P.set(BAY.x, 1.60 - BAY.hinge, -0.12).applyMatrix4(L.matrixWorld); };
    return t._unlocking = V.work(who, {
      key: "truck-lock", at: { x: at.x, z: at.z, yaw: Math.atan2(-nx, -nz), speed: 1.8 }, calm: true, focus: lock().clone(), lens: { pitch: 0.16, boom: 2.6, up: 1.3, x: 0.6, z: 0 },
      end: function () { t._unlocking = null; },
      tick: function (J, dt) {
        const q = lock(), b = J.body; b.look = q; b.lean = 0.08;
        const turn = Math.sin(Math.min(1, u) * Math.PI / 2);
        J.r.to(q.x + nx * 0.03, q.y, q.z + nz * 0.03, -turn * 0.6 * nz, 1 - turn * 0.5, turn * 0.6 * nx, -nx, 0, -nz, "pinch");
        if (Math.abs(t.v || 0) > 0.6) return true;
        if (!J.there || J.t < 0.5) return false;
        u += dt / 0.9; if (u < 1) return false; done(); return true;
      },
    });
  }
  // what he has to know, once each: the keys, and where a bag of it goes
  const said = {};
  function told(k) {
    if (said[k] || !CBZ.city || !CBZ.city.note) return; said[k] = 1;
    CBZ.city.note(k === 0 ? "You have the truck's keys. Stop somewhere quiet and unlock the back doors." : "Load the money into a bag. A bank teller will deposit it into your account.", 5);
  }
  // the bank nearest to him, on the map, when he has the bag and nothing else is marked
  function toBank() {
    const M = CBZ.fullMap, P = CBZ.player.pos, A = CBZ.city && CBZ.city.arena; if (!M || !M.setWaypoint || !A || M.waypoint && M.waypoint()) return;
    let b = null, bd = 1e12;
    for (const l of A.lots || []) { const B = l.building, d = B && B.door; if (!d || l.demolished || !(B.shop && B.shop.kind === "bank")) continue; const e = (d.x - P.x) * (d.x - P.x) + (d.z - P.z) * (d.z - P.z); if (e < bd) { bd = e; b = d; } }
    if (b) M.setWaypoint(b.x, b.z, "Bank", { exact: true });
  }
  if (CBZ.interactions && CBZ.interactions.registerFixtures) CBZ.interactions.registerFixtures({
    id: "truck-lock", kind: "truck-lock", prio: 12, thumb: true,
    list: function (ctx, px, pz) {
      if (CBZ.player.driving) return null;
      for (const t of trucks) if (!t.armoredCracked && !t._unlocking && !t.player && Math.abs(t.v || 0) < 0.5 && Math.abs(t.pos.x - px) < 9 && Math.abs(t.pos.z - pz) < 9 && keyed(t)) { const q = tailOf(t, 0.1); return [{ t: t, x: q.x, y: (t.pos.y || 0) + 1.5, z: q.z }]; }
      return null;
    },
    reach: function () { return 2.6; }, dot: function () { return 0.2; }, name: function () { return "Armored truck"; },
    verbs: [{ id: "truck-unlock", slot: "e", prio: 9, bad: true, label: function () { return "Unlock back"; }, onSelect: function (r) { unlock(r.t); } }],
  });

  function fmt(n) { return (n | 0).toLocaleString ? (n | 0).toLocaleString("en-US") : ("" + (n | 0)); }

  // ---- teardown of a spent truck (cracked + looted, or driven off, or mode change) --
  function dropTruck(t) {
    // the wreck itself rejoins the normal car lifecycle; we just release our handle and dressing reference
    const i = trucks.indexOf(t); if (i < 0) return;
    if (t._crewIn || t.armoredGuards.some(p => p._occCar === t)) clearCab(t);
    t.armoredTruck = false;         // stop the damage wrap from treating it special once spent
    trucks.splice(i, 1);
  }
  function fullReset() {
    for (const t of trucks.slice()) dropTruck(t);
    for (const b of backs.slice()) shutBooks(b);
    spent.length = 0;
    _lastElapsed = g.elapsed || 0;
    nextSpawnT = TUNE.firstDelay;
  }

  // ============================================================
  // WRAP 1 — cityDamageCar: the armor. Bullets/rams barely scratch the truck;
  // explosives are handled separately (WRAP 2). Everything that ISN'T the live
  // armored truck passes straight through to the original, unchanged.
  // ============================================================
  // a blast guts its motor and opens its back; it does not set fire to the load, nor does anything once it stands open
  const live = function (car) { return !!car && car.armoredTruck && trucks.includes(car); };
  const soft = function (car, o) { return live(car) && (car.armoredCracked || o && (o.blast || o.direct)) ? Object.assign({}, o, { crash: true }) : o; };
  function installFireWrap() {
    const orig = CBZ.cityCarIgnite;
    if (typeof orig !== "function" || orig._armoredWrapped) return;
    CBZ.cityCarIgnite = function (car, byPlayer, opts) { if (live(car) && !opts) return; return orig.apply(this, arguments); };      // (a blast's own roll, systems/impactbus.js: it gives no opts)
    CBZ.cityCarIgnite._armoredWrapped = true;
  }
  function installDamageWrap() {
    const orig = CBZ.cityDamageCar;
    if (typeof orig !== "function" || orig._armoredWrapped) return;
    CBZ.cityDamageCar = function (car, amount, opts) {
      // The live, un-cracked armored truck tanks small-arms + rams. EXPLOSIVE
      // energy never arrives here as car-damage — it couples through WRAP 2
      // (cityExplosion → hitHull), so cracking only ever happens via a blast.
      if (live(car) && !car.armoredCracked) {
        // a bullet or a ram on the hull: the crew notices and bails out.
        if (amount > 0 && !car.armoredGuardsOut && (opts?.byPlayer || opts?.shooter)) {
          attacked(car, opts.byPlayer ? CBZ.player : opts.shooter);
        }
        const scaled = amount * TUNE.shrug;
        // still let the tire shot / impact decal play (cosmetic) on a tiny scale
        return orig.call(this, car, scaled, soft(car, opts));
      }
      return orig.call(this, car, amount, soft(car, opts));
    };
    CBZ.cityDamageCar._armoredWrapped = true;
    CBZ.cityDamageCar._origArmored = orig;
  }

  // feed explosive energy into the hull pool; crack when it runs out
  function hitHull(car, dmg, byPlayer) {
    if (!car || car.armoredCracked) return;
    if (byPlayer) car._burnByPlayer = true;
    car.armoredHull -= dmg;
    const actor = byPlayer ? CBZ.player : null;
    if (car.armoredHull <= 0) crackTruck(car, actor);
    else {
      if (!car.armoredGuardsOut) attacked(car, actor);
      sprung(car, 1 - car.armoredHull / (TUNE.hullHp * (car.fullRoute ? 1.25 : 1)));
    }
  }
  // it held, but its doors no longer meet: how far says how much more it will take
  function sprung(car, k) {
    for (const s of [1, -1]) { const g = car.group && car.group.getObjectByName(s > 0 ? "cit_door_L" : "cit_door_R"); if (g) g.rotation.set(0, -s * (0.02 + 0.10 * k) * (s > 0 ? 1 : 0.55), s * 0.02 * k); }
  }

  // ============================================================
  // WRAP 2 — cityExplosion: every RPG/grenade/C4/airstrike routes through here.
  // After the real blast runs, if the live armored truck is in radius, couple the
  // blast into its hull pool. This is THE crack path. Additive: we call the
  // original first and only ADD the hull coupling.
  // ============================================================
  function installExplosionWrap() {
    const orig = CBZ.cityExplosion;
    if (typeof orig !== "function" || orig._armoredWrapped) return;
    const wrapped = function (x, z, opts) {
      const r = orig.call(this, x, z, opts);
      try {
        const blastDamages = !opts || !opts.noDamage;   // a no-damage FX puff (heli ember) must not crack it
        if (g.mode === "city" && blastDamages) for (const truck of trucks.slice()) {
          if (!truck.armoredTruck || truck.armoredCracked) continue;
          const power = (opts && opts.power) || 1;
          const dx = truck.pos.x - x, dz = truck.pos.z - z;
          const d = Math.hypot(dx, dz);
          const arm = TUNE.crackArmRange * Math.max(1, power * 0.85);
          if (d <= arm) {
            const falloff = 1 - d / (arm + 0.01);
            const dmg = TUNE.blastToHull * power * Math.max(0.25, falloff);
            hitHull(truck, dmg, !!(opts && opts.byPlayer));
          }
        }
      } catch (e) { /* a coupling failure must never break the shared blast chain */ }
      return r;
    };
    wrapped._armoredWrapped = true;
    // THE EXPLOSION-WRAPPER LAW (CLAUDE.md): copy EVERY `*Wrapped` marker
    // forward, not just one. This used to hand-copy only `_structWrapped`,
    // which silently stripped `_demoWrapped`, `_wildlifeWrapped` and the
    // impact bus's markers. Because this file installs LAST (order 54.3),
    // every sibling then failed its own idempotence guard, re-wrapped an
    // already-wrapped chain, and double-counted its damage for the rest of
    // the session. Three separate domains independently reported it.
    for (const k in orig) if (/Wrapped$/.test(k)) wrapped[k] = orig[k];
    wrapped._origArmored = orig;
    CBZ.cityExplosion = wrapped;
  }

  // (re)install both wraps — lazy, since vehicles.js/crashfx.js may load after us
  function ensureWraps() {
    installDamageWrap(); installFireWrap();
    installExplosionWrap();
  }

  // opened ones nobody waits for any more: the wreck is fetched once he is far away
  const spent = [];
  const away = function (p) {
    const P = CBZ.player;
    return !!P && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > TUNE.despawnFar &&
      !CBZ.netFaces?.(p.x, p.z, TUNE.despawnFar);
  };
  // ---- per-frame manager ----------------------------------------------------
  CBZ.onUpdate(54.3, function (dt) {
    // fresh-run / hot-reload rewind detection (same trick explosives.js uses)
    const el = g.elapsed || 0;
    if (el + 0.001 < _lastElapsed) fullReset();
    _lastElapsed = el;

    ensureWraps();   // cheap idempotent re-check; survives load-order + hot reloads

    if (g.mode !== "city") {
      if (trucks.length || backs.length) fullReset();
      return;
    }
    if (g.state !== "playing") return;
    for (const b of backs.slice()) tickBack(b, dt);
    for (let i = spent.length - 1; i >= 0; i--) {
      const c = spent[i];
      if (c.dead || c.player || c.stolen || CBZ.cityCars.indexOf(c) < 0) spent.splice(i, 1);
      else if (away(c.pos) && !backOf(c)) { spent.splice(i, 1); if (CBZ.cityScrapCar) CBZ.cityScrapCar(c); }
    }

    // ---- spawn cadence: only while there is room for one more and the timer's up --------
    if (trucks.length < TUNE.maxAlive) {
      if (backs.every(away)) {                   // (not while one still stands open beside him with money in it)
        nextSpawnT -= dt;
        if (nextSpawnT <= 0) {
          nextSpawnT = spawnTruck() === false ? 9 : ri(TUNE.spawnEvery[0], TUNE.spawnEvery[1]);         // (no such road just now: look again soon)
        }
      }
    }
    for (const t of trucks.slice()) {
      // ---- manage the live trucks ----
      // it died/exploded through the car system (rammed off a cliff, burned out
      // before crack, reaped) → if it wasn't cracked, no haul; release the handle.
      if (t.dead || t._reap || CBZ.cityCars.indexOf(t) < 0) {
        dropTruck(t);
      } else if (t.armoredCracked && (!backOf(t) && !t._deferred || away(t.pos))) {
        spent.push(t); dropTruck(t);             // emptied, or left behind with what is in it: the next one may come
      } else {
        // blink the beacon
        const dress = t.group && t.group.userData && t.group.userData._armoredDress;
        if (dress && dress.userData.beacon) {
          dress.userData.beacon.visible = (((g.elapsed || 0) * 2.2) % 1) < 0.55;
        }
        if (t.player && t.stolen && !t.armoredCracked) told(0);
        if (t._crewRetry && t._crewRetry <= el) { t._crewRetry = 0; installCrew(t); }
        if (!t.player && !t.stolen && !t._heldBy && !t.armoredCracked && away(t.pos)) {
          dropTruck(t);
          CBZ.cityScrapCar(t);
        }
      }
    }

  });

  // headless / debug / tool handles
  CBZ.cityArmored = {
    unlock: unlock, keyed: keyed,
    // the nearest of them to whoever is asked about (the player, when nobody is)
    truck: function (p) { p = p || CBZ.player && CBZ.player.pos; let b = null, bd = 1e18; for (const t of trucks) { const d = p ? Math.hypot(t.pos.x - p.x, t.pos.z - p.z) : 0; if (d < bd) { bd = d; b = t; } } return b; },
    trucks: function () { return trucks.slice(); },
    spawn: spawnTruck, model: TRUCK_MODEL, snapshot, restore, reset: fullReset,
    make: makeTruck, open: openBack, attacked, jacked, crack: function (t, actor = CBZ.player) { crackTruck(t || CBZ.cityArmored.truck(), actor); },
    back: function (t) { return t ? backOf(t) : backs[backs.length - 1] || null; }, take: loadFrom,
    active: function () { return trucks.length > 0; },
    _tune: TUNE,
  };
})();

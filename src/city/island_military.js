/* ============================================================
   city/island_military.js — THE MILITARY BASE ISLAND.

   A walled army installation off the mainland's west edge, joined
   by a guarded causeway (east gate) and the Redhollow logging road
   (north gate). THE LAYOUT IS world/basekit.js's (CBZ.basePlan — the
   one base planner, which world/airbase.js uses too), local frame
   centred on the base, +z toward the airfield:

     • AIRFIELD (south): a 420 m runway sets the axis; a parallel
       taxiway with hold-short bars feeds the apron. Fighters in three
       hardened shelters and on the flight line, nose to the taxiway;
       the B-2 (city/strategic.js), the B-52 and the A400M on their own
       stands, its ramp toward the cargo lane; helicopters on marked
       pads on the helo ramp; two arched hangars, the tower, crash-
       rescue and ops along the back of the apron; the fuel farm
       bunded and set back at the west end.
     • GATE ROAD from the east gate across the base.
     • CANTONMENT (north): HQ with the armory and the flagpole facing
       the parade field, parking, four barracks on their street, the
       range on the west wire; the motor pool (sheds, hardstand, three
       ranks facing the gate road); Patriot/MLRS in HESCO revetments;
       ammunition igloos behind earth walls and a fence beyond the runway;
       a supply yard of containers by the north gate.
     • WATCHTOWERS at the corners and the gate; HESCO wing walls.
   tools/base-plan-check.mjs audits the plan: no overlaps, every
   aircraft on pavement, nothing on the runway.

   THE MACHINES are NPC War's units (src/units/vehicles/*.js), the
   republic's: M1A2 Abrams, M2A3 Bradley, Stryker, Humvee / JLTV /
   MaxxPro, FMTV and M35 trucks, M142 HIMARS, Patriot, F-35A, AH-64,
   UH-60M, MQ-9 (in the hangar, scenery), B-52H, A400M (its hold is a
   room). They load and park when the player comes within 900 m of the
   wire (FLEET below), built through city/unitmodels.js (CBZ.milModels),
   the one path that builds a unit for the city on any page.

   ENGINE CONTRACT: registers as an archipelago landmass (see
   worldmap.js). Every parked machine is a solid collider so it
   reads as real and blocks movement. Repeats (fence posts, parade
   formation, sandbags) are InstancedMesh / merged geometry on a
   single shared material — draw-call frugal, as the engine demands.
   Plain IIFE, window.CBZ, THREE r128, no build step.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // ---- FOOTPRINT (owner-specified) ---------------------------------------
  const _WOFF = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };   // world-layout dial (zero today)
  const CEN_X = -620 + _WOFF.dx, CEN_Z = -700 + _WOFF.dz;    // base centre
  const HX = 240, HZ = 250;                   // half-extents
  const MINX = CEN_X - HX, MAXX = CEN_X + HX; // -860 .. -380
  const MINZ = CEN_Z - HZ, MAXZ = CEN_Z + HZ; // -950 .. -450

  // THE GATE APRON: the 24 m deck out of the east gate, ending where the
  // world plan's Brandt Road takes over (src/world/worldplan.js brandt.eastX:
  // 60 m out of the wire; the road runs on through the woods to the Mercy
  // Valley road). It used to run on to the old island causeway's shore point
  // x=-133, which made it a 2.8 km six-lane deck across the country.
  const _WP_BRANDT = CBZ.worldPlan && CBZ.worldPlan.brandt;
  const CW_MINX = MAXX, CW_MAXX = (_WP_BRANDT && isFinite(_WP_BRANDT.eastX) && _WP_BRANDT.eastX > MAXX) ? _WP_BRANDT.eastX : MAXX + 60;
  const CW_MINZ = CEN_Z - 12, CW_MAXZ = CEN_Z + 12;
  const CW_CZ = (CW_MINZ + CW_MAXZ) / 2;      // == CEN_Z, lines up with the base gate

  // ---- THE PLAN (world/basekit.js) — computed at load, it is pure data -----
  // The deep shelter city/bunkers.js digs (zoning.js "brandt-shelter",
  // authored -762,-872) is reserved so nothing is planned on top of it.
  // `PLAN` is in the base's LOCAL frame (centre 0,0; +z is the airfield).
  const PLAN = CBZ.basePlan ? CBZ.basePlan({
    hx: HX, hz: HZ, northGate: 60, fighters: 5, hangars: 2,
    reserve: [{ id: "brandt-shelter", x: -762 - -620, z: -872 - -700, w: 36, d: 30 }],
  }) : null;
  // THE FIXED HARDWARE OTHER FILES PARK ON THIS BASE, in the AUTHORED frame
  // city/zoning.js keeps them in (it adds the layout dial itself). The B-2's
  // stand is the plan's: strategic.js parks it there through protectedSite.
  if (PLAN && PLAN.fixtures) {
    CBZ.fortBrandtFixtures = {};
    Object.keys(PLAN.fixtures).forEach(function (k) {
      const f = PLAN.fixtures[k];
      CBZ.fortBrandtFixtures[k] = { ax: -620 + f.x, az: -700 + f.z, w: f.w, d: f.d, yaw: f.yaw };
    });
  }

  // ---- local seeded RNG (owner rule: deterministic world) ----------------
  // seeded from CBZ.WORLD_SEED via the named-stream registry (core/seed.js)
  let rng = null;
  function armRng() { rng = CBZ.seedStream ? CBZ.seedStream("military") : (function () { let s = 0x5eed ^ 0x4d494c54; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(); }
  armRng();

  // ---- shared material palette (one material per colour, reused) ----------
  // cmat() is the engine's CACHED-material factory: identical colour → same
  // material instance → the batcher can collapse draw calls.
  const M = {
    tarmac: 0x33373b, dirt: 0x6b5d44, runway: 0x2c2f33, paint: 0xd8d8c8,
    olive: 0x4a5238, oliveD: 0x3a4230, oliveL: 0x5c6648, steel: 0x5a6068,
    steelD: 0x3c4046, tire: 0x14161a, glassDark: 0x223044, jetGrey: 0x77808a,
    jetGreyD: 0x5a626b, canopy: 0x2a3b4d, sand: 0xb6a373, sandbag: 0x9a8a5e,
    fence: 0x9aa0a6, fenceP: 0x6a7077, fuel: 0x7d8a6a, red: 0xb43a32,
    warn: 0xd4a017, dark: 0x202327, hangarRoof: 0x6e7682,
  };
  function cm(hex, opts) { return CBZ.cmat ? CBZ.cmat(hex, opts) : CBZ.mat(hex, opts); }
  function bg(w, h, d) { return CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d); }

  // place a box mesh under `parent` (local coords). Optionally a world collider.
  function box(parent, x, y, z, w, h, d, hex, opts) {
    opts = opts || {};
    const m = new THREE.Mesh(bg(w, h, d), cm(hex, opts.matOpts));
    m.position.set(x, y, z);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    parent.add(m);
    return m;
  }
  // a vertical-span world collider (engine AABB). wx/wz are WORLD coords.
  // Returns the collider object so callers can keep a handle to it (a stolen
  // vehicle must take its parked collider WITH it — see placeUnit).
  function col(wx, wz, w, d, y0, y1, ref) {
    const c = { minX: wx - w / 2, maxX: wx + w / 2, minZ: wz - d / 2, maxZ: wz + d / 2, y0: y0 || 0, y1: y1 == null ? 0 : y1, ref: ref || null };
    CBZ.colliders.push(c);
    return c;
  }
  // cylinder (barrels, rotors, fuel tanks, gun barrels) — fresh geo (few used).
  function cyl(parent, x, y, z, rt, rb, h, hex, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), cm(hex));
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m);
    return m;
  }

  // ========================================================================
  //   THE MACHINES ARE NPC WAR'S UNITS.
  //
  //   Every tank, truck, launcher and airframe on this base is the unit file
  //   NPC War fights with (src/units/vehicles/<id>.js): the same M1A2 with the
  //   same tracks, crew seats, armour and gun, in the battle, on these stands,
  //   and under the player who steals it. There is no second model of any of
  //   them here. What this file used to build (city/mil_armor.js's seven
  //   generic hulls, city/mil_air.js's five generic airframes and its own
  //   cargo lifter) is deleted.
  //
  //   NOTHING LOADS WITH THE CITY. The unit files are not on the page at
  //   boot: they load through CBZ.army.loadUnits (city/army.js) the first
  //   time the player comes within FLEET_NEAR of the wire (or something asks
  //   for a machine: the air response, the pilot origin, the war room), and
  //   the hulls are built one per frame after that. A city nobody drives to
  //   Fort Brandt in never pays for an Abrams.
  // ========================================================================
  // what stands on each kind of stand. A kind with several takes them in
  // turn down the row (the motor pool's light rank is JLTV, MaxxPro, ...;
  // the HQ lot keeps the Humvee, which is what fits a 6 m stall).
  const UNITS = {
    tank: ["m1_abrams"], ifv: ["bradley_ifv"], apc: ["stryker_apc"],
    luv: ["hmmwv"], luvPool: ["jltv", "maxxpro_mrap"],
    truck: ["fmtv", "ammo_truck", "m35_truck"], mlrs: ["m270_mlrs"], patriot: ["patriot_launcher"],
    fighter: ["f35"], attackHeli: ["ah64_apache"], heli: ["uh60_black_hawk"], drone: ["mq9_reaper"],
    bomber: ["b52"], cargo: ["a400m"],
  };
  function unitForStand(s, n) {
    const list = s.kind === "luv" && s.rank ? UNITS.luvPool : UNITS[s.kind];
    return list ? list[n % list.length] : null;
  }
  /* WHAT STANDS HERE, BY THE PLAN. The plan is worked out when the page loads; the fort is built when somebody comes near
     it, and on a phone that may be never. Whoever sends an army, a drone or a fighter asks this, and nobody has to wait for
     a building site (city/armyhunt.js, city/aircraft.js, city/armydrone.js, city/statecraft.js). */
  let _planned = null;
  function planned() {
    if (_planned) return _planned; const per = {}, L = [];
    (PLAN ? PLAN.stands : []).forEach(function (s) {
      if (s.rank === "supply" && CBZ.fortLorry) return;  // the lorry that comes and goes (city/baselorry.js)
      if (s.kind === "b2") return;                       // city/strategic.js parks the B-2 on this stand (zoning fixture)
      const key = s.kind === "luv" && s.rank ? "luvPool" : s.kind, id = unitForStand(s, (per[key] = (per[key] || 0) + 1) - 1);
      if (id) L.push({ s: s, id: id, n: L.length, x: CEN_X + s.x, z: CEN_Z + s.z });
    });
    return (_planned = L);
  }
  if (PLAN) {
    const at = function (k) { const a = PLAN.anchors && PLAN.anchors[k]; return a ? { x: CEN_X + a.x, z: CEN_Z + a.z } : null; };
    CBZ.fortPlanBase = { planned: true, center: { x: CEN_X, z: CEN_Z }, minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, gate: { x: MAXX - 2, z: CW_CZ }, motorPool: at("motorPool"), barracks: at("barracks"), hq: at("hq"),
      plan: PLAN, stands: planned };
  }
  // militaryvehicles.js's taxonomy: how it boards (air = the flight path),
  // what the verb says, which fire control the seat gets
  const TAKE = { m1_abrams: "tank", patriot_launcher: "patriot", m270_mlrs: "mlrs" };
  function takeKind(id, def) {
    if (TAKE[id]) return TAKE[id];
    if (def.domain === "air") return def.drive === "rotor" ? "heli" : "plane";
    return "ground";
  }

  /* ---- THE A400M'S HOLD IS A ROOM (city/vehicle_hold.js) ------------------
     OWNER: "a cargo plane where you can open and close the back and even a
     tank can drive into the back." The unit's Atlas has the real hold (17.7 m
     + the 5.4 m ramp, 4.0 m wide, the floor at 1.55 m) and a ramp node hinged
     at the sill. vehicle_hold poses a ramp by rotation.x with 0 = lying flat
     aft, so the ramp goes on a pivot at its hinge with a fixed flattening
     node between: the unit file still owns the ramp node itself (its CDS run
     swings it), and the hold owns the pivot. Numbers are the unit file's. */
  const ATLAS = { floorTop: 1.55, z0: -6.40, z1: 14.80, halfW: 2.0, roof: 5.40, hingeY: 1.32,
    rampLen: 5.71, rampW: 3.95, rest: 0.304 };
  function atlasHold(rec, made) {
    if (!CBZ.vehicleHold) return null;
    const N = made.rig && made.rig.state && made.rig.state.nodes;
    const ramp = N && N.ramp;
    let pivot = null;
    if (ramp && ramp.parent) {
      const body = ramp.parent;
      pivot = new THREE.Group(); pivot.name = "a400m-ramp-pivot";
      pivot.position.copy(ramp.position);
      const flat = new THREE.Group(); flat.name = "a400m-ramp-flat";
      flat.rotation.x = -ATLAS.rest;                 // the closed skin, laid flat
      body.add(pivot); pivot.add(flat);
      body.remove(ramp); ramp.position.set(0, 0, 0); flat.add(ramp);
    }
    const A = ATLAS, mid = (A.z0 + A.z1) / 2, len = A.z1 - A.z0;
    return CBZ.vehicleHold(rec, {
      id: "a400m-" + placed.length,
      label: "Cargo hold",
      scale: 1,
      floor: { x: 0, z: mid, w: A.halfW * 2, d: len, top: A.floorTop },
      roof: A.roof,
      walls: [
        { x: -(A.halfW + 0.3), z: mid, w: 0.45, d: len, y0: 0, y1: A.roof + 0.6 },     // port side
        { x: (A.halfW + 0.3), z: mid, w: 0.45, d: len, y0: 0, y1: A.roof + 0.6 },       // starboard side
        { x: 0, z: A.z1 + 0.3, w: A.halfW * 2 + 0.9, d: 0.5, y0: 0, y1: A.roof + 0.6 }, // the flight-deck bulkhead
        { x: 0, z: 18.9, w: 5.6, d: 7.0, y0: 0, y1: 7.0 },                              // the nose
        { x: -3.2, z: -0.4, w: 1.2, d: 8.0, y0: 0, y1: 2.6 },                            // the gear sponsons
        { x: 3.2, z: -0.4, w: 1.2, d: 8.0, y0: 0, y1: 2.6 },
        /* no wall for the upswept tail over the ramp: systems/physics.js
           collide() treats a vehicle's collider at full height, so a y-gated
           box over the ramp mouth seals it against a tank (measured with the
           old lifter: the tank stopped 7 m short of the toe). */
      ],
      ramp: pivot ? {
        node: pivot, w: A.rampW, len: A.rampLen, x: 0,
        sillZ: A.z0, sillTop: A.floorTop, dir: -1,
        closedRx: A.rest, openRx: -Math.asin((A.floorTop - 0.02) / A.rampLen), seconds: 3.0,
      } : null,
    });
  }

  // ========================================================================
  //   PERIMETER FENCE — unified solid, knock-downable chain-link security
  //   fence (airport_kit.js P.fence: galvanised round posts with 45 deg
  //   barbed-wire outriggers, top/bottom rails, barbed strands, diamond mesh,
  //   and per-bay oriented colliders). Blocks walking and gentle bumps;
  //   cars, tanks, aircraft, and blasts knock individual bays flat so you
  //   can drive or walk straight over them.
  // ========================================================================
  function buildFence(root) {
    // THE RUNS ARE THE PLAN'S (world/basekit.js P.wire): the edges, less the two
    // gates and the one torn bay. P.fence splits them further against
    // CBZ.roadGapRun (any carriageway) so visuals, posts and colliders agree.
    const runs = PLAN ? PLAN.wire.map(function (r) { return [CEN_X + r[0], CEN_Z + r[1], CEN_X + r[2], CEN_Z + r[3]]; })
      : [[MINX, MINZ, MAXX, MINZ], [MAXX, MINZ, MAXX, CW_CZ - 13], [MAXX, CW_CZ + 13, MAXX, MAXZ], [MAXX, MAXZ, MINX, MAXZ], [MINX, MAXZ, MINX, MINZ]];
    // the torn bay: the fabric cut from its post and folded back inside
    (PLAN && CBZ.baseKit && CBZ.baseKit.chainLink ? PLAN.tears : []).forEach(function (q) {
      const west = q.side === "west", x = CEN_X + (west ? -HX : q.side === "east" ? HX : q.at), z = CEN_Z + (q.side === "north" ? -HZ : q.side === "south" ? HZ : q.at);
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = west ? 0 : q.side === "east" ? Math.PI : q.side === "north" ? -Math.PI / 2 : Math.PI / 2; root.add(g);
      const m = CBZ.baseKit.chainLink(g, 0, 0, 1.5, 0, 1.9, 0); if (!m) return;
      m.position.set(0.72, 0.62, q.w / 2 + 0.1); m.rotation.set(-0.95, 0.18, 0.05);
    });

    if (CBZ.airfieldParts && CBZ.airfieldParts.fence) {
      CBZ.airfieldParts.fence(root, runs, {
        height: 2.4, step: 3.2, center: { x: CEN_X, z: CEN_Z },
        id: "military:perimeter", name: "military-fence",
        solid: true, knockable: true, roadGap: true, barbed: true,
      });
      // the fences inside it (the ammunition, the airfield): the plan's too
      (PLAN && PLAN.fences || []).forEach(function (f) {
        CBZ.airfieldParts.fence(root, f.runs.map(function (r) { return [CEN_X + r[0], CEN_Z + r[1], CEN_X + r[2], CEN_Z + r[3]]; }), {
          height: 2.4, step: 3.2, center: { x: CEN_X + f.x, z: CEN_Z + f.z }, id: "military:" + f.id, name: "military-fence-" + f.id, solid: true, knockable: true, barbed: true });
      });
      return;
    }

    // Degrade fallback only when city/airport_kit.js is absent (standalone page)
    const SPAN = 4;
    const posts = [];
    for (let ri = 0; ri < runs.length; ri++) {
      const r = runs[ri];
      const pieces = CBZ.roadGapRun
        ? CBZ.roadGapRun(r[0], r[1], r[2], r[3], { id: "military:perimeter", thick: 0.4 })
        : [{ x0: r[0], z0: r[1], x1: r[2], z1: r[3] }];
      for (let pi = 0; pi < pieces.length; pi++) {
        const s = pieces[pi];
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L = Math.hypot(dx, dz);
        if (L < 0.5) continue;
        const w = Math.abs(dx), d = Math.abs(dz);
        col((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, w < 0.4 ? 0.4 : w, d < 0.4 ? 0.4 : d, 0, 2.4);
        mkLink(root, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, w < 0.06 ? 0.06 : w, d < 0.06 ? 0.06 : d);
        const n = Math.max(1, Math.round(L / SPAN));
        for (let k = 0; k <= n; k++) posts.push({ x: s.x0 + dx * k / n, z: s.z0 + dz * k / n });
      }
    }
    const postGeo = bg(0.18, 2.3, 0.18);
    const im = new THREE.InstancedMesh(postGeo, cm(M.fenceP), posts.length);
    im.castShadow = true; im.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < posts.length; i++) {
      dummy.position.set(posts[i].x, 1.15, posts[i].z);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
  }
  // the fabric is real chain-link now (world/basekit.js: one alpha-tested
  // diamond-mesh material for every base fence), under a steel top rail. It
  // was a 25%-opaque grey slab, which read as fog standing on a line.
  function mkLink(root, cx, cz, w, d) {
    if (CBZ.baseKit && CBZ.baseKit.chainLink) {
      const along = w >= d;
      CBZ.baseKit.chainLink(root, along ? cx - w / 2 : cx, along ? cz : cz - d / 2, along ? cx + w / 2 : cx, along ? cz : cz + d / 2, 2.05, 0.1);
      box(root, cx, 2.2, cz, along ? w : 0.06, 0.06, along ? 0.06 : d, M.fenceP, { cast: false });
      return;
    }
    const m = new THREE.Mesh(bg(w, 1.9, d), new THREE.MeshLambertMaterial({ color: M.fence, transparent: true, opacity: 0.25 }));
    m.position.set(cx, 1.1, cz); m.castShadow = false; m.receiveShadow = false; root.add(m);
  }

  // the checkpoint barrier: origin at the cabinet foot, the boom along +z
  function barrierModel(ARM_L, ARM_A) {
    const g = new THREE.Group();
    // A REAL BARRIER (2026-10-31): a drive cabinet on a plinth with its
    // service door and a status lamp, the boom pivoting off its side, the
    // boom a round tube in red and white bands with a reflector at the tip
    // and a cast counterweight on the short end. (It was a red stick, a grey
    // box and a yellow plank.)
    box(g, 0, 0.06, 0, 0.62, 0.12, 0.62, 0x8a8d90);                 // plinth
    box(g, 0, 0.62, 0, 0.42, 1.0, 0.38, 0xe8e9e6);                  // drive cabinet
    box(g, 0, 1.13, 0, 0.46, 0.04, 0.42, 0x3c4046);                 // cabinet lid
    box(g, 0.212, 0.6, 0, 0.012, 0.7, 0.3, 0xd2d4d2, { cast: false });   // service door
    box(g, 0, 0.84, 0.192, 0.42, 0.08, 0.012, M.red, { cast: false });  // red band
    box(g, 0, 1.18, 0, 0.1, 0.06, 0.1, 0xff4a2a, { cast: false, matOpts: { emissive: 0xff3a1a, ei: 0.7 } }); // lamp
    cyl(g, 0, 0.95, 0.21, 0.07, 0.07, 0.08, M.steelD, 10).rotation.x = Math.PI / 2;   // hub
    const armG = new THREE.Group();
    armG.position.set(0, 0.95, 0.27);
    armG.rotation.x = -ARM_A;                  // +z end raised
    g.add(armG);
    g.userData.arm = armG;
    const BANDS = 8;
    for (let i = 0; i < BANDS; i++) {
      const seg = cyl(armG, 0, 0, (i + 0.5) * ARM_L / BANDS, 0.055, 0.055, ARM_L / BANDS, i % 2 ? 0xf2f2ee : 0xc8261e, 10);
      seg.rotation.x = Math.PI / 2;
    }
    box(armG, 0, 0, ARM_L - 0.04, 0.09, 0.09, 0.05, 0xff6a20, { cast: false, matOpts: { emissive: 0xff5a10, ei: 0.4 } });  // tip reflector
    box(armG, 0, 0, -0.32, 0.22, 0.26, 0.42, 0x2a2d31);             // counterweight
    return g;
  }
  CBZ.milBarrierModel = function () { return barrierModel(9.5, 1.15); };

  /* ========================================================================
     THE GATE. The barriers were painted sticks, parked up for good: anybody
     drove in. Now they are down, and somebody has to want you through.

       the army      for every column and every vehicle of theirs they are up
                     long before it arrives (GATE_FAR): nobody of the army ever
                     brakes at his own gate. Whoever sends one can also ask
                     (CBZ.fortGate.open).
       a stranger    waits in front of it. On foot he walks round the end of it,
                     and is seen doing it.
       a uniform     the man looks at him, a second or so, and lifts it.
       leaving       is lifted for anybody, unless they are looking for him.
       a lorry       of the day's traffic is let through, and the arm stays up
                     behind it for a moment. (A car close behind it gets in.)
       stand-to      shut, for everybody but the army.
       at speed      it comes off. Everybody has seen that.
     ======================================================================== */
  const GATE_FAR = 150, GATE_NEAR = 24, ARM_UP = 1.15;
  const GATE = { arms: [], hold: 0, t: 0 };
  // is this arm up? s: { lane, army (m to the nearest of them), lorry (m), you (m, in a car on the side this lane comes from; null: not there), looked (s he has been looked at), trusted, level, stand, hold (s) }
  function gateRule(s) {
    if (s.hold > 0 || s.army < GATE_FAR) return true;
    if (s.stand || s.level >= 3) return false;
    if (s.lorry < GATE_NEAR) return true;
    if (s.you == null || s.you > GATE_NEAR) return false;
    return s.lane === "out" || (s.trusted && s.level < 2 && s.looked > 1.1);
  }
  // the nearest of their vehicles, from whichever list it is in: the war engine's
  // forces (city/army.js: columns, a war's battalions), and a machine of this base an AI drives
  function armyAt(x, z) {
    let d = 1e9; const A = CBZ.army, L = A && A.forces ? A.forces() : null;
    for (let i = 0; L && i < L.length; i++) { let s = null; try { s = A.status(L[i]); } catch (e) {} if (s && s.vehicles > 0 && isFinite(s.x)) d = Math.min(d, Math.max(0, Math.hypot(s.x - x, s.z - z) - 14 * Math.min(6, s.vehicles))); }
    for (let i = 0; i < placed.length; i++) { const r = placed[i]; if (r && (r._aiActive || r._heldBy) && r.pos && (r.pos.y || 0) < 4) d = Math.min(d, Math.hypot(r.pos.x - x, r.pos.z - z)); }
    const C = CBZ.cityCars; for (let i = 0; C && i < C.length; i++) { const c = C[i]; if (c && c._army && c.pos && !c.dead) d = Math.min(d, Math.hypot(c.pos.x - x, c.pos.z - z)); }
    return d;
  }
  function gateSolid(a, on) {
    if (on === !!a.solid) return;
    if (!on) { if (CBZ.colliderRemove) CBZ.colliderRemove(a.solid); else { const k = CBZ.colliders.indexOf(a.solid); if (k >= 0) CBZ.colliders.splice(k, 1); } a.solid = null; return; }
    const x1 = a.x + a.dx * a.len, z1 = a.z + a.dz * a.len, c = { minX: Math.min(a.x, x1) - 0.12, maxX: Math.max(a.x, x1) + 0.12, minZ: Math.min(a.z, z1) - 0.12, maxZ: Math.max(a.z, z1) + 0.12, y0: 0.8, y1: 1.12, ref: a.group, noBreach: true, pushProp: !!CBZ.looseBody };
    if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c); a.solid = c;
  }
  function gateTick(dt) {
    const G = GATE.arms, P = CBZ.player; if (!G.length || !P || !P.pos) return;
    if (!G[0].group.parent) { for (let i = 0; i < G.length; i++) gateSolid(G[i], false); return; }       // (the base was freed: its arms take their solids with them)
    if (GATE.hold > 0) GATE.hold -= dt;
    const car = P.driving && !P._aircraft ? P._vehicle : null, v = car ? Math.abs(+car.v || 0) : 0;
    // drive at it and it comes off its post (systems/loosebody.js boom, below: this only where that is not there)
    for (let i = 0; !CBZ.looseBody && car && v > 6.5 && i < G.length; i++) {
      const a = G[i]; if (a.broken || a.up > 0.45) continue;
      const along = (P.pos.x - a.x) * a.dx + (P.pos.z - a.z) * a.dz, off = Math.abs((P.pos.x - a.x) * a.dz) + Math.abs((P.pos.z - a.z) * a.dx);
      if (along > -1 && along < a.len + 1 && off < 3.2 + v * 0.06) {
        a.broken = 1e-3; a.side = Math.sign((P.pos.x - a.x) * a.dz + (P.pos.z - a.z) * a.dx) * -1 || 1; gateSolid(a, false);
        if (CBZ.sfx) { try { CBZ.sfx("glass"); } catch (e) {} } if (CBZ.shake) { try { CBZ.shake(0.25); } catch (e) {} }
        if (CBZ.cityBaseBlow) { try { CBZ.cityBaseBlow(null, "He's through the barrier!", 4); } catch (e) {} } if (CBZ.fortAlert) { try { CBZ.fortAlert(a.x, a.z, { level: 2, by: CBZ.city && CBZ.city.playerActor }); } catch (e) {} }
      }
    }
    if ((GATE.t -= dt) <= 0) {
      GATE.t = 0.25; let level = 0, stand = false; const S = CBZ.cityBaseStanding ? CBZ.cityBaseStanding() : null, ST = CBZ.cityBaseStandTo; if (S) level = S.level || 0; stand = !!(ST && ST.on && ST.on());
      const trusted = !!(CBZ.cityDisguiseTrust && CBZ.cityDisguiseTrust("army")), D = {};
      for (let i = 0; i < G.length; i++) {
        const a = G[i], mx = a.x + a.dx * a.len * 0.5, mz = a.z + a.dz * a.len * 0.5, q = D[a.gate] || (D[a.gate] = { army: armyAt(mx, mz), lorry: 1e9 });
        if (q.lorry === 1e9) { q.lorry = 1e8; const L = CBZ.cityCars; for (let k = 0; L && k < L.length; k++) { const c = L[k]; if (c && c.pos && !c.dead && !c.player && (c._lorry ? c._papers : (c.ai || c.npcDriver) && Math.abs(c.v || 0) > 0.5)) q.lorry = Math.min(q.lorry, Math.hypot(c.pos.x - mx, c.pos.z - mz)); } }
        // which side of the wire is he on: "in" is his lane when he comes from outside
        const inside = (P.pos.x - a.x) * a.nx + (P.pos.z - a.z) * a.nz > 0, mine = !!car && (a.lane === "both" || (a.lane === "out") === inside), you = mine ? Math.hypot(P.pos.x - mx, P.pos.z - mz) : null;
        a.look = you != null && you < GATE_NEAR && v < 4 ? a.look + 0.25 : 0;
        a.open = gateRule({ lane: a.lane === "both" ? inside ? "out" : "in" : a.lane, army: q.army, lorry: q.lorry, you: you, looked: a.look, trusted: trusted, level: level, stand: stand, hold: GATE.hold });
      }
    }
    for (let i = 0; i < G.length; i++) {
      const a = G[i];
      if (a.broken) {                                      // it hangs off its post, pushed aside; mended when nobody is there to see
        if (a.gone) continue; a.broken += dt; const k = Math.min(1, a.broken / 0.45); a.node.rotation.set(0.1 * k, a.side * 1.25 * k, 0);
        if (a.broken > 240 && Math.hypot(P.pos.x - a.x, P.pos.z - a.z) > 160) { a.broken = 0; a.up = 0; a.node.rotation.set(0, 0, 0); }
        continue;
      }
      const to = a.open ? ARM_UP : 0; if (a.up === to) { gateSolid(a, to === 0); continue; }
      a.up = a.open ? Math.min(to, a.up + dt * 1.1) : Math.max(to, a.up - dt * 0.8); a.node.rotation.x = -a.up; gateSolid(a, a.up < 0.12);
    }
  }
  /* ========================================================================
     THE LAMPS ON THE TOWERS. After dark each goes over its own stretch of the wire,
     to the end and back, at a walk, always the same way: you can learn it. Whoever
     stands in it is lit for every eye on the base (systems/nightsight.js). When the
     base stands to they leave the wire and go to where you were last seen.
     ======================================================================== */
  const LAMPS = { towers: [], root: null, built: false };
  const LAMP_V = 9, LAMP_R = 5.5, LAMP_COS = Math.cos(Math.atan2(5.5, 8));            // m/s along the ground; the spot's radius
  function lampStep(L, dt, want) {
    if (want) { const d = Math.hypot(want.x - L.at.x, want.z - L.at.z), v = Math.min(d, 26 * dt); if (d > 0.1) { L.at.x += (want.x - L.at.x) / d * v; L.at.z += (want.z - L.at.z) / d * v; } return; }
    let n = 0; for (let i = 0; i + 1 < L.path.length; i++) n += Math.hypot(L.path[i + 1].x - L.path[i].x, L.path[i + 1].z - L.path[i].z);
    if ((L.wait = (L.wait || 0) - dt) <= 0) { L.s += L.dir * LAMP_V * dt; if (L.s >= n) { L.s = n; L.dir = -1; L.wait = 1.8; } else if (L.s <= 0) { L.s = 0; L.dir = 1; L.wait = 1.8; } }
    let s = L.s, x = L.path[0].x, z = L.path[0].z; for (let i = 0; i + 1 < L.path.length; i++) { const a = L.path[i], b = L.path[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(1, Math.max(0, s / l)); x = a.x + (b.x - a.x) * k; z = a.z + (b.z - a.z) * k; s -= l; if (s <= 0) break; }
    const d = Math.hypot(x - L.at.x, z - L.at.z), v = Math.min(d, 26 * dt); if (d > 0.01) { L.at.x += (x - L.at.x) / d * v; L.at.z += (z - L.at.z) / d * v; }
  }
  function lampBuild(L) {
    if (L.g || !CBZ.softBeamMaterial || !CBZ.softPoolMaterial || !CBZ.unitBeamGeometry || !LAMPS.root) return;
    const g = L.g = new THREE.Group(); g.name = "fort-searchlight"; g.userData.dynamic = true;
    const K = LAMPS.kit || (LAMPS.kit = { cone: CBZ.unitBeamGeometry(0.06), flat: new THREE.PlaneGeometry(2, 2), beam: CBZ.softBeamMaterial(0xdfe9ff, 0.26), pool: CBZ.softPoolMaterial(0xdfe9ff, 0.5) }); K.beam._shared = K.pool._shared = true;
    L.beam = new THREE.Mesh(K.cone, K.beam); L.pool = new THREE.Mesh(K.flat, K.pool);
    L.pool.rotation.order = "YXZ"; [L.beam, L.pool].forEach(function (m) { m.castShadow = m.receiveShadow = false; m.frustumCulled = false; g.add(m); }); LAMPS.root.add(g);
  }
  const _up = new THREE.Vector3(0, 1, 0), _to = new THREE.Vector3();
  function lampTick(dt) {
    const T = LAMPS.towers, P = CBZ.player; if (!T.length || !P || !P.pos) return;
    const near = Math.abs(P.pos.x - CEN_X) < HX + 260 && Math.abs(P.pos.z - CEN_Z) < HZ + 260, on = near && (CBZ.nightAmount || 0) > 0.35 && !!(LAMPS.root && (LAMPS.root.parent || LAMPS.root.isScene || LAMPS.root === CBZ.scene));
    const ST = CBZ.cityBaseStandTo, S = on && CBZ.cityBaseLast ? CBZ.cityBaseLast() : null, alarm = on && (S && S.level >= 3 || ST && ST.on && ST.on());
    for (let i = 0; i < T.length; i++) {
      const L = T[i]; if (!L.rec) { L.rec = { on: false, ox: L.x, oz: L.z, oy: L.y, x: 0, z: 0, reach: 0, cos: 1, wall: false }; L.at = { x: L.path[0].x, z: L.path[0].z }; if (CBZ.nightSight && CBZ.nightSight.beam) CBZ.nightSight.beam(L.rec); }
      L.rec.on = on; if (!on) { if (L.g) L.g.visible = false; continue; }
      const far = S && S.x != null && Math.hypot(S.x - L.x, S.z - L.z) < 210; lampStep(L, dt, alarm && far ? S : null); lampBuild(L);
      const d = Math.hypot(L.at.x - L.x, L.at.z - L.z), len = Math.hypot(d, L.y), ux = (L.at.x - L.x) / (d || 1), uz = (L.at.z - L.z) / (d || 1);
      // (what it lights is the spot, not the way to it: the beam is over your head until it comes down)
      L.rec.ox = L.at.x - ux * 8; L.rec.oz = L.at.z - uz * 8; L.rec.oy = 1; L.rec.x = L.at.x; L.rec.z = L.at.z; L.rec.reach = 8 + LAMP_R; L.rec.cos = LAMP_COS;
      if (L.g) {
        L.g.visible = true; L.beam.position.set(L.x, L.y, L.z); _to.set(L.at.x - L.x, -L.y, L.at.z - L.z).normalize(); L.beam.quaternion.setFromUnitVectors(_up, _to); L.beam.scale.set(LAMP_R, len, LAMP_R);
        L.pool.position.set(L.at.x, 0.09, L.at.z); L.pool.rotation.set(-Math.PI / 2, Math.atan2(L.at.x - L.x, L.at.z - L.z), 0); L.pool.scale.set(LAMP_R, LAMP_R * Math.min(3.2, len / L.y * 0.55 + 0.45), 1);
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.73, lampTick);
  if (CBZ.onUpdate) CBZ.onUpdate(38.72, gateTick);
  // whoever sends a column: up now, for `s` seconds. state(): what each arm does
  CBZ.fortGate = { open: function (s) { GATE.hold = Math.max(GATE.hold, s == null ? 20 : s); }, state: function () { return GATE.arms.map(function (a) { return { gate: a.gate, lane: a.lane, up: +(a.up / ARM_UP).toFixed(2), broken: !!a.broken, x: a.x, z: a.z }; }); }, rule: gateRule };

  // ========================================================================
  //   CAUSEWAY — drivable bridge deck + curb colliders + the gate.
  // ========================================================================
  function buildCauseway(root) {
    const w = CW_MAXX - CW_MINX, cx = (CW_MINX + CW_MAXX) / 2;
    // REAL HIGHWAY: a wide multi-lane causeway from the mainland west edge to
    // the base gate (merged deck + baked lanes + instanced guardrails/lights +
    // continuous curb colliders). Falls back to the old bespoke deck if absent.
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, {
        path: [{ x: CW_MINX, z: CW_CZ }, { x: CW_MAXX, z: CW_CZ }],
        width: 24, lanesPerDir: 3, median: true, medianW: 1.2, laneW: 3.6, theme: "asphalt",
        guardrail: false, elevated: false, rng: rng,
      });
    } else {
      // ---- fallback: bespoke narrow deck (only if buildHighway absent) ----
      const deck = new THREE.Mesh(bg(w, 0.2, CW_MAXZ - CW_MINZ + 0.5), cm(M.tarmac));
      deck.position.set(cx, 0.0, CW_CZ); deck.receiveShadow = true; deck.castShadow = false; root.add(deck);
      // curbs (low walls each side) — visual + collider so you can't drive off
      [CW_MINZ - 0.1, CW_MAXZ + 0.1].forEach(function (z) {
        box(root, cx, 0.35, z, w, 0.7, 0.5, M.steelD);
        col(cx, z, w, 0.5, 0, 0.7);
      });
      // support pylons under the deck (visual depth; the sea is at y=-0.5)
      for (let i = 0; i <= 6; i++) {
        const px = CW_MINX + (w) * i / 6;
        [CW_MINZ, CW_MAXZ].forEach(function (z) { cyl(root, px, -0.8, z, 0.5, 0.6, 1.6, M.steelD, 8); });
      }
    }

    // ---- THE CHECKPOINT, at the gate in the wire (the plan's gate) ----
    // The guardhouse, the roof over the way in, the search bay, the tower and
    // the HESCO wing walls are the plan's (world/basekit.js). The barriers are
    // THE GATE's, below: they stand shut and are opened.
    const gx = MAXX - 4;
    GATE.arms.length = 0;
    (PLAN ? PLAN.booms : [{ gate: "east", x: HX - 4, z: -10.8, dx: 0, dz: 1, lane: "in" }, { gate: "east", x: HX - 4, z: 10.8, dx: 0, dz: -1, lane: "out" }]).forEach(function (q) {
      const g = barrierModel(q.len || 9.5, 0), px = CEN_X + q.x, pz = CEN_Z + q.z;
      g.position.set(px, 0, pz); g.rotation.y = Math.atan2(q.dx, q.dz); g.userData.dynamic = true;
      root.add(g); col(px, pz, 0.5, 0.5, 0, 1.4);
      GATE.arms.push({ gate: q.gate, lane: q.lane, x: px, z: pz, dx: q.dx, dz: q.dz, nx: q.nx == null ? -1 : q.nx, nz: q.nz || 0, len: q.len || 9.5, node: g.userData.arm, up: 0, open: false, solid: null, broken: 0, look: 0, group: g });
      const a = GATE.arms[GATE.arms.length - 1]; if (CBZ.looseBody) CBZ.looseBody.boom({ node: a.node, len: a.len, mass: 26, dir: function () { return [a.dx, a.dz]; }, at: function () { return { x: a.x + a.dx * 0.27, y: 0.95, z: a.z + a.dz * 0.27 }; }, down: function () { return !a.broken && a.up < 0.12 && !!a.group.parent; },
        off: function (c) {
          a.broken = 1; a.gone = true; gateSolid(a, false); if (!c || !c.player) return;
          if (CBZ.shake) { try { CBZ.shake(0.25); } catch (e) {} } if (CBZ.cityBaseBlow) { try { CBZ.cityBaseBlow(null, "He's through the barrier!", 4); } catch (e) {} } if (CBZ.fortAlert) { try { CBZ.fortAlert(a.x, a.z, { level: 2, by: CBZ.city && CBZ.city.playerActor }); } catch (e) {} }
        }, mended: function () { a.broken = 0; a.gone = false; a.up = 0; a.node.rotation.set(0, 0, 0); } });
    });
    return { gx: gx };
  }

  // ========================================================================
  //   PARADE GROUND FORMATION — reusable REAL-ACTOR anchors.
  //   Identity/build belongs to npcLife + cityMakePed; this function expresses
  //   only where a formation member stands. The old InstancedMesh silhouettes
  //   looked human but could not react, fight, die, or leave their post.
  // ========================================================================
  function paradeFormation(cx, cz) {
    const ROWS = 4, COLS = 8, GAP = 1.6;
    const anchors = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      anchors.push({
        x: cx - (COLS - 1) * GAP / 2 + c * GAP,
        z: cz - (ROWS - 1) * GAP / 2 + r * GAP,
        yaw: 0, row: r, column: c,
      });
    }
    return anchors;
  }

  // ========================================================================
  //   THE MOTOR POOL AND THE FLIGHT LINE — the units, on their stands.
  // ========================================================================
  // module-local capture of every BOARDABLE machine placed on the base; each
  // is handed to militaryvehicles.js (CBZ.cityRegisterMilitaryVehicle) the
  // moment it stands on its stand.
  const placed = [];

  // the hull on its stand: a solid collider, and (unless the stand is
  // scenery, the two drones in the hangar) a stealable record
  function placeUnit(root, made, s, wx, wz) {
    const g = made.group, rotY = s.yaw || 0;
    g.position.set(wx, 0, wz);
    g.rotation.y = rotY;
    made.veh.h = made.veh.yaw = made.veh.heading = rotY;
    // parked hardware can become a live, moving machine under a named pilot:
    // keep it out of the static world merger
    g.userData.dynamic = true;
    root.add(g);
    const atlas = made.unitId === "a400m";
    // a rotor disc or a wing is not a wall: the solid is the body
    const bw = made.colliderW || made.footW, bl = made.colliderL || made.footL;
    const sideways = Math.abs(Math.sin(rotY)) > 0.5;
    // THE ATLAS IS NOT A BOX. One full-footprint AABB is precisely the wall
    // that stops a tank driving up its ramp; its solidity is the hold rig's
    // LOCAL walls (city/vehicle_hold.js), which also stay right when it flies.
    const solid = atlas ? null : col(wx, wz, sideways ? bl : bw, sideways ? bw : bl, 0, made.height, g);
    if (solid) solid.noBreach = true;   // vehicles are hardware, never building walls to carve into BoxGeometry slabs
    // what it is when a bomb lands beside it (systems/strike.js hardware),
    // boardable or scenery alike: its skin and hit points by what it is
    const D0 = made.def || {}, A0 = (D0.stats && D0.stats.armour) || {};
    g.userData.hwKind = D0.drive === "rotor" ? "heli" : D0.domain === "air" ? (D0.stats && D0.stats.remote ? "drone" : "plane")
      : (A0.front || 0) > 300 ? "tank" : (A0.side || 0) >= 9 ? "ground" : "truck";
    const kind = s.scenery ? null : takeKind(made.unitId, made.def);
    if (!kind) { (FLEET.scenery || (FLEET.scenery = [])).push({ id: made.unitId, group: g }); return null; }
    g.userData.milKind = kind;
    g.userData.milName = made.name;
    // fleetSleep owns distance culling for parked Fort Brandt aircraft/armor so
    // farcull's small-prop 520 m airborne cutoff never erases the flight line.
    g.userData.keepFar = true;
    if (made.aircraftDims) g.userData.aircraftDims = made.aircraftDims;
    const rec = {
      group: g, pos: g.position, heading: rotY,
      kind: kind, model: { name: made.name },
      unitId: made.unitId, unit: made,
      // the parked collider rides on the record so STEALING the machine can
      // remove it (the shared rec._colliderDetached protocol)
      collider: solid, colliderW: made.colliderW || null, colliderL: made.colliderL || null,
      // these models face +Z and stand on their wheels/tracks at y = 0
      modelYawOffset: 0, groundOffset: 0,
      aircraftDims: made.aircraftDims || null,
      footW: made.footW, footL: made.footL, taken: false, hot: true,
      stand: s,
    };
    if (s.kind === "attackHeli") rec.attackHeli = true;
    if (atlas) {
      rec.cargoLifter = true;
      // it flies like the heavy it is and carries no missiles
      // (playeraircraft.js honours both)
      rec.airClass = "airliner"; rec.armed = false;
      rec.hold = atlasHold(rec, made);
      // no hold rig = no walls at all, which is worse than a box: buy back a
      // fuselage AABB (never the 42 m span, so you can walk under the wings)
      if (!rec.hold || rec.hold.inert) {
        rec.collider = col(wx, wz, sideways ? made.footL : 5.6, sideways ? 5.6 : made.footL, 0, made.height, g);
      }
    }
    placed.push(rec);
    if (CBZ.cityRegisterMilitaryVehicle) CBZ.cityRegisterMilitaryVehicle(rec);
    return rec;
  }

  /* THE FLEET LOADS WHEN YOU COME TO IT. FLEET_NEAR is measured off the wire
     the base publishes (CBZ._militaryBase min/max), not its centre: 900 m is
     the far shore of the causeway and a fast jet's run-in, so every hull is on
     its stand before the player can see the apron. Built one per frame. */
  const FLEET_NEAR = 900;
  const FLEET = { gen: 0, state: "idle", stands: null, root: null, queue: [], promise: null, checkT: 0 };
  // the crash-rescue station's fire engines (parked once, after the build)
  const FIRE = { bays: [], done: true };
  // The engines are the city's fire engine (city/emergencykit.js's fleet
  // row), parked as real vehicles nose out of their bays toward the field:
  // get in and drive one out. (They were bare models with a box collider,
  // because the parked-car call only took a catalogue name and the fleet's
  // rows are not in the catalogue.)
  if (CBZ.onUpdate) CBZ.onUpdate(55.12, function () {
    if (FIRE.done || !FIRE.bays.length || !CBZ.game || CBZ.game.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena, EK = CBZ.emergencyKit;
    if (!A || !A.root || !CBZ.cityAddParkedCar) return;      // the city is not running yet: next tick
    FIRE.done = true;
    const model = EK && EK.models && EK.models.firetruck;
    if (!model) return;
    FIRE.cars = [];
    FIRE.bays.forEach(function (q) {
      let c = null;
      try { c = CBZ.cityAddParkedCar(q.x, q.z, 0, { model: model }); } catch (e) { c = null; }
      if (c) { c._fixture = "fort-brandt-fire-engine"; FIRE.cars.push(c); }
    });
  });
  CBZ.fortFireEngines = function () { return (FIRE.cars || []).slice(); };
  function fleetIds() {
    const out = [];
    (FLEET.stands || []).forEach(function (q) { if (out.indexOf(q.id) < 0) out.push(q.id); });
    return out;
  }
  // Every stand whose machine flies. q.id is the UNIT id (ah64_apache,
  // a400m...), q.s.kind the stand's kind (UNITS above): the Apache's stand is
  // "attackHeli" and the A400M's "cargo", and neither was on this list, so a
  // Pilot who picked either one waited behind the whole motor pool and was
  // handed an F-35 after 18 s.
  const AIR_STANDS = { fighter: 1, heli: 1, attackHeli: 1, bomber: 1, cargo: 1, drone: 1 };
  function isAirStand(q) {
    return !!(q && q.s && AIR_STANDS[q.s.kind]);
  }
  function fleetEnsure(opts) {
    // (a bomber is wanted and there is no fort yet, city/warroom.js: it rolls down the real runway, so the fort is asked for,
    // under the streamer's own frame share, for as long as somebody keeps asking. Fighters and trucks do not need it: planned())
    if (!FLEET.stands) { if (CBZ.streamHoldLandmark && CBZ.game && CBZ.game.mode === "city" && !CBZ._militaryBase) { try { CBZ.streamHoldLandmark(CEN_X, CEN_Z, 650, 45); } catch (e) {} } return null; }
    if (opts && opts.airOnly) FLEET.airUrgent = true;
    if (FLEET.state !== "idle") return FLEET.promise;
    FLEET.state = "loading";
    const gen = FLEET.gen;
    FLEET.promise = CBZ.milModels.load(fleetIds()).then(function (got) {
      if (gen !== FLEET.gen) return;
      FLEET.queue = FLEET.stands.filter(function (q) { return got.indexOf(q.id) >= 0 || CBZ.milModels.has(q.id); });
      // Put fighters/helis at the front so a 5-star scramble never waits behind 20 ground hulls
      FLEET.queue.sort(function (a, b) { return (isAirStand(b) ? 1 : 0) - (isAirStand(a) ? 1 : 0); });
      FLEET.state = "building"; FLEET.buildT = 0;
    }).catch(function (e) {
      console.warn("[fort] the motor pool did not load:", e);
      if (gen === FLEET.gen) FLEET.state = "idle";
    });
    return FLEET.promise;
  }
  /* A PARKED HULL PAST THE FOG IS NOT DRAWN. The apron is ~40 machines and a
     few thousand draw calls in full view; beyond the fog's far plane every one
     of them is fogged to nothing anyway, so it costs a phone the calls and
     buys no pixels. Twice a second, a distance test per stand. A machine somebody has taken (the player, the air response) is
     never hidden. */
  let sleepT = 0;
  const STILL = { m270_mlrs: 1, patriot_launcher: 1 };
  const stoodGone = function () { if (CBZ.parkPack) { placed.forEach(function (r) { if (r && r.group) CBZ.parkPack.wake(r.group); }); CBZ.parkPack.drop(); } };
  function fleetSleep(dt) {
    if ((sleepT -= dt) > 0) return;
    sleepT = 0.5;
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return;
    const fog = CBZ.scene && CBZ.scene.fog;
    const R = Math.min((fog && fog.far > 0 ? fog.far : 1400) + 80, CBZ.isMobileDevice ? 1400 : 2800), R2 = R * R;
    const B = CBZ._militaryBase;
    const camY = cam.y || 0;
    const shR2 = 260 * 260;
    for (let i = 0; i < placed.length; i++) {
      const r = placed[i], g = r && r.group;
      if (r?._armyHidden && g) { g.visible=false; continue; }
      if (!g || r.taken || r._aiActive || r._heldBy) { if (g && g.userData.fleetAsleep) { g.visible = true; g.userData.fleetAsleep = false; } continue; }
      const dx = r.pos.x - cam.x, dz = r.pos.z - cam.z;
      const d2 = dx * dx + dz * dz;
      const far = d2 > R2;
      if (far && g.visible) { g.visible = false; g.userData.fleetAsleep = true; }
      else if (!far && g.userData.fleetAsleep) { g.visible = true; g.userData.fleetAsleep = false; }
      // a launcher that nothing stirs is drawn whole (city/parkpack.js); out of sight it is not kept
      if (CBZ.parkPack && STILL[r.unitId]) {
        const v = g.userData.unitVeh, rest = !far && !r.destroyed && !r._loading && !(r.fuse > 0) && v && !v.dead && !v.vs.wreck && (CBZ.now || 0) - (v.stirT || 0) > 1500;
        if (rest) CBZ.parkPack.ask(g); else if (g.userData.stood || g.userData._standAsk) { CBZ.parkPack.wake(g); CBZ.parkPack.drop(); }
      }
      // Parked M1 Abrams tracks/wheels push ~165k shadow tris into low-alt
      // flyovers; disable castShadow when distant or cruising >140 m high.
      const wantSh = !far && camY < 140 && d2 < shR2;
      if (g.userData._fleetSh !== wantSh) {
        g.userData._fleetSh = wantSh;
        g.traverse(function (m) { if (m.isMesh && m.userData._fleetCast !== false) { if (m.userData._fleetCast == null) m.userData._fleetCast = !!m.castShadow; if (m.userData._fleetCast) m.castShadow = wantSh; } });
      }
    }
  }
  // Each stand owns its unfinished work. A single idle callback cannot
  // cover a cold bomber or transport. Carry the template generator across
  // callbacks and the no-idle fallback, then place the complete machine.
  const IDLE = typeof window !== "undefined" && typeof window.requestIdleCallback === "function" ? window.requestIdleCallback.bind(window) : null;
  const fleetNow = typeof performance !== "undefined" ? () => performance.now() : Date.now;
  function fleetPark(until) {
    const q = FLEET.queue[0];
    if (q) {
      if (CBZ.milModels.prepare && !q.prepared) {
        try {
          const steps = q.preparing ||= CBZ.milModels.prepare(q.id, {seed:q.n});
          while (!steps.next().done) if (fleetNow() >= until) return;
        } catch (e) {
          // A stand whose optional preparation failed can still build normally.
          console.warn("[fort] prepare " + q.id, e);
        }
        q.preparing = null;
        q.prepared = true;
        if (fleetNow() >= until) return;
      }
      FLEET.queue.shift();
      try {
        const made = CBZ.milModels.build(q.id, { seed: q.n });
        if (made) placeUnit(FLEET.root, made, q.s, q.x, q.z);
        fleetWork.parked++;
      } catch (e) { console.warn("[fort] could not park " + q.id, e); }
      q.done = true;
    }
    if (!FLEET.queue.length) {
      FLEET.state = "ready";
      if (CBZ._militaryBase) CBZ._militaryBase.boardable = placed.length;
    }
  }
  /* A HULL NOBODY IS NEAR ENOUGH TO SEE WAITS. The five-star air response asks
     for the fleet from wherever the player is (city/aircraft.js holds the base
     streamed and calls ensure({ airOnly: true })): the fighters and helicopters
     it will fly park at once, at the head of the queue. The thirty-odd ground
     hulls behind them used to park too, one a frame, each a first build of its
     type (48-105 ms a hull on the phone profile, measured after a plane hit a
     tower 3.6 km from the base) for an apron nobody could see. They wait now
     until the player is within sight of the base; a pilot already had this
     rule, it only never applied on foot. CONFIG.FORT_FLEET_FAR_WAITS = false
     is the old rule (only an airborne player's fleet waits). */
  if (CBZ.CONFIG && CBZ.CONFIG.FORT_FLEET_FAR_WAITS == null) CBZ.CONFIG.FORT_FLEET_FAR_WAITS = true;
  const fleetWork = { parked: 0, waits: 0 };
  function fleetWaits() {
    if (FLEET.airUrgent && FLEET.queue.length && isAirStand(FLEET.queue[0])) return false;
    const P = CBZ.player, B = CBZ._militaryBase;
    if (!P || !P.pos || !B) return false;
    // (on foot: Gang City only. A page that raised the island alone, NPC War's map, parks it all at once.)
    if (!P._aircraft && (!CBZ.army || (CBZ.CONFIG && CBZ.CONFIG.FORT_FLEET_FAR_WAITS === false))) return false;
    const keepDist = CBZ.isMobileDevice ? 1400 : 2400;
    const bdx = Math.max(B.minX - P.pos.x, 0, P.pos.x - B.maxX);
    const bdz = Math.max(B.minZ - P.pos.z, 0, P.pos.z - B.maxZ);
    if (bdx * bdx + bdz * bdz <= keepDist * keepDist) return false;
    fleetWork.waits++;
    return true;
  }
  function fleetIdle(deadline, gen) {
    if (gen !== FLEET.gen) return;
    FLEET.idleAsked = false;
    if (FLEET.state !== "building" || fleetWaits()) return;
    // A generous idle callback can still overrun the next input frame.
    // Never chain two cold templates or drain a whole queue in one callback.
    const until = fleetNow() + (CBZ.isMobileDevice ? 3 : 5);
    let count = 0, id;
    do {
      id = FLEET.queue[0]?.id;
      fleetPark(until);
    } while (++count < 3 && FLEET.state === "building" && FLEET.queue[0]?.id === id &&
      !fleetWaits() && deadline && !deadline.didTimeout && deadline.timeRemaining() > 6 && performance.now() < until);
  }
  CBZ.fortBrandtFleet = {
    ensure: fleetEnsure,
    state: function () { return FLEET.state; },
    near: FLEET_NEAR,
    // stands of this kind (basekit's: "bomber", "heli"...) not built yet
    pending: function (kind) {
      if (FLEET.state === "ready") return 0;
      let n = 0;
      (FLEET.stands || []).forEach(function (q) { if (q.s.kind === kind && !q.done && !q.s.scenery) n++; });
      return n;
    },
    records: function () { return placed.slice(); },
    // what stands there and nobody can take: the two drones (city/armydrone.js flies one of them)
    scenery: function () { return (FLEET.scenery || []).slice(); },
    // what stands here by the plan, built or not (city/armyhunt.js counts by it)
    list: function () { return (FLEET.stands && FLEET.stands.length ? FLEET.stands : planned()).map(function (q) { return { id: q.id, kind: q.s && q.s.kind }; }); },
    // hulls built so far, hulls still queued, and how often the queue was held for distance
    work: function () { return { state: FLEET.state, parked: fleetWork.parked, queued: (FLEET.queue || []).length, waits: fleetWork.waits }; },
  };
  if (CBZ.onUpdate) {
    CBZ.onUpdate(55.1, function (dt) {
      if (!FLEET.stands) return;
      if (FLEET.state === "idle") {
        // a page that raised the island without the city (NPC War's
        // `militaryisland` map) asked for the base: park it at once
        if (!CBZ.army) { fleetEnsure(); return; }
        if ((FLEET.checkT -= dt) > 0) return;
        FLEET.checkT = 0.5;
        const P = CBZ.player, B = CBZ._militaryBase;
        if (!P || !P.pos || !B) return;
        const nearR = (P._aircraft || (CBZ.sight && CBZ.sight().airborne)) ? (CBZ.isMobileDevice ? 1200 : 2000) : FLEET_NEAR;
        const dx = Math.max(B.minX - P.pos.x, 0, P.pos.x - B.maxX);
        const dz = Math.max(B.minZ - P.pos.z, 0, P.pos.z - B.maxZ);
        if (dx * dx + dz * dz < nearR * nearR) fleetEnsure();
        return;
      }
      if (FLEET.state === "ready") { fleetSleep(dt); return; }
      if (FLEET.state !== "building") return;
      const P2 = CBZ.player;
      const headAir = !!(FLEET.airUrgent && FLEET.queue.length && isAirStand(FLEET.queue[0]));
      const highAir = !!(P2 && P2._aircraft && P2.pos && P2.pos.y > 260);
      if (fleetWaits()) return;
      // between frames when the page can (see fleetIdle). A page without
      // idle callbacks, or a page too busy to have finished in 1.5 s (a jet
      // covers the 900 m in ~4 s), parks one hull at a time (paced at 3-frame
      // intervals while flying high so the apron populates cleanly with no hitch).
      FLEET.buildT = (FLEET.buildT || 0) + dt;
      if (IDLE && FLEET.buildT < 1.5) { if (!FLEET.idleAsked) { FLEET.idleAsked = true; const gen = FLEET.gen; IDLE(function (d) { fleetIdle(d, gen); }, { timeout: 250 }); } return; }
      if (highAir && !headAir) {
        FLEET.airPace = (FLEET.airPace || 0) + 1;
        if (FLEET.airPace % 3 !== 0) return;
      }
      fleetPark(fleetNow() + (CBZ.deviceClass === "phone" ? 3 : 5));
    });
  }

  // ========================================================================
  //   THE GARRISON — live soldiers via cityMakePed: armed, olive patrol cap
  //   (the peds.js "soldier" job paints the cap). The city ped brain drives
  //   their roaming; because the region is registered as walkable,
  //   clampToCity keeps them inside the wire. A few are STATIONED idle at
  //   posts (gate, parade) by parking their target on the spot.
  //
  //   THE BUILDER AUTHORS WHO STANDS WHERE; THIS TICK STANDS THEM THERE.
  //   The troops, their specs, the respawn cursor and the tick that drives
  //   them all lived inside the builder: one more tick was registered every
  //   time the base was built, each holding the troops of ITS build. On a
  //   phone the base is a stream job (core/citystream.js) that is freed and
  //   built again (the pilot start, then a five-star air response: twice in
  //   one bombing run), and every freed build's tick found none of its men
  //   on the roster, took that for a cleared city and stood all 44 up again
  //   on a base that was no longer there, where nothing would ever take them
  //   away. One tick now, one garrison, and it leaves when the base does:
  //   STANDING holds a token for the build that stands, on a list the
  //   streamer empties when it frees the job (CBZ.streamBus).
  // ========================================================================
  if (CBZ.CONFIG && CBZ.CONFIG.FORT_TROOP_PACE == null) CBZ.CONFIG.FORT_TROOP_PACE = true;
  const GAR = { root: null, base: null, troops: [], specs: [], next: -1, token: null };
  const STANDING = [];
  const FORT_INTERIORS = [];
  if (CBZ.streamBus) {
    CBZ.streamBus(STANDING, "fortBrandtStanding");
    CBZ.streamBus(FORT_INTERIORS, "fortBrandtInteriors");
  }
  // could you see the base from where you are, or soon? (always, where the world does not stream)
  function fortNear() { return !CBZ.sliceKeepsRect || CBZ.sliceKeepsRect(MINX, MAXX, MINZ, MAXZ); }
  function fortStands() { return !!GAR.token && STANDING.indexOf(GAR.token) >= 0; }
  function spawnTrooper(spec) {
    if (!CBZ.cityMakePed) return null;
    const root = GAR.root, opts = spec.opts || {};
    const actorOpts = Object.assign({
      job: "soldier", kind: "civilian", armed: true, weapon: "AK-47",
      aggr: 0.45, hp: 140,
    }, opts);
    const p = CBZ.npcLife
      ? CBZ.npcLife.spawnCity(spec.profile || "militarySoldier", { x: spec.x, z: spec.z, parent: root, rng: rng }, actorOpts)
      : CBZ.cityMakePed(spec.x, spec.z, rng, actorOpts);
    if (p && !CBZ.npcLife) { root.add(p.group); CBZ.cityPeds.push(p); }
    if (p) {
      p._stands = true;                  // (he is seen from down the road: city/far_people.js)
      p.organization = "military";
      p.organizationLoyalty = 100;
      GAR.troops.push(p);
      if (spec.setup) spec.setup(p);
    }
    return p;
  }
  // the next `budget` men of the roster take their places
  function garrisonSpawn(budget) {
    let n = 0;
    while (GAR.next >= 0 && GAR.next < GAR.specs.length && n < budget) { spawnTrooper(GAR.specs[GAR.next++]); n++; }
    if (GAR.next >= GAR.specs.length) GAR.next = -1;
    return n;
  }
  // the base is gone (its stream job was freed): so are its men. One seated
  // in an airframe that is up is aircraft.js's until he lands.
  function garrisonLeave() {
    const T = GAR.troops;
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (!t || (t._milPilot && t._npcAttached)) continue;
      if (CBZ.cityDespawnPed) { try { CBZ.cityDespawnPed(t); } catch (e) {} }
    }
    if (CBZ.comeOut) CBZ.comeOut.drop("fort-brandt");
    stoodGone(); garrisonWork.left += T.length;
    T.length = 0; GAR.specs = []; GAR.next = -1; GAR.token = null; GAR.base = null;
    fortRooms();
    FORT_INTERIORS.length = 0;
  }
  // the bunks and benches of a base that is gone, or built anew (city/base_fitout.js registers them)
  function fortRooms() {
    const R = CBZ.fortRooms || (CBZ.fortRooms = { beds: {}, seats: [] }), all = R.seats.concat(R.battery || []); for (const k in R.beds) all.push.apply(all, R.beds[k]);
    if (all.length && CBZ.propUnregister) { try { CBZ.propUnregister(all); } catch (e) {} } R.beds = {}; R.seats = []; R.battery = [];
  }
  const garrisonWork = { spawned: 0, left: 0, ticks: 0 };
  function garrisonTick(dt) {
    const g = window.CBZ.game || window.g;
    if (g && g.mode !== "city") return;
    if (!GAR.token) return;
    if (!fortStands()) { garrisonLeave(); return; }
    if (GAR.base && GAR.root) {
      let p = GAR.base;
      while (p && p !== GAR.root) p = p.parent;
      if (!p) return;
    }
    // Fill the building the player is approaching first. Previously all
    // interiors started together at the middle of the motor pool, while
    // buildings on the edge could stay empty even right at their door.
    let furnished = false;
    if (FORT_INTERIORS.length) {
      const P = CBZ.player, p = P?.pos;
      if (p && !P._aircraft && (p.y || 0) < 30) {
        let best = -1, dist = Infinity;
        for (let i = 0; i < FORT_INTERIORS.length; i++) {
          const b = FORT_INTERIORS[i].at;
          const d = Math.hypot(p.x - CEN_X - b.x, p.z - CEN_Z - b.z) - Math.hypot(b.w || 0, b.d || 0) * .5;
          if (d < dist) { best = i; dist = d; }
        }
        if (best >= 0 && (dist < 65 || (dist < 260 && !(garrisonWork.ticks % 5)))) {
          const q = FORT_INTERIORS.splice(best, 1)[0];
          try { q.run(); } catch (e) {}
          furnished = true;
        }
      }
    }
    const troops = GAR.troops;
    // clearCityPeds removes the bodies but the authored formation persists.
    // Detect that reset boundary and stand the SAME specs up again.
    if (troops.length && GAR.specs.length) {
      const roster = CBZ.cityPeds || [];
      let live = false;
      for (let i = 0; i < troops.length && !live; i++) live = roster.indexOf(troops[i]) >= 0;
      if (!live) { troops.length = 0; GAR.next = 0; }
    }
    // one man a frame (it was two: a soldier is a whole character and his
    // kit, and the frame that stands two up pays for both).
    // CONFIG.FORT_TROOP_PACE = false is two again.
    if (!furnished && !CBZ.citySpawnDraining && GAR.next >= 0) {
      const PL1 = CBZ.player;
      const skipAirSpawn = CBZ.deviceClass === "phone" && PL1 && PL1._aircraft &&
        (garrisonWork.ticks < 8 || ((PL1.pos && PL1.pos.y) || 0) > 25 || ((garrisonWork.ticks + 1) & 3) !== 0);
      /* THREE KILOMETRES AWAY NOBODY COUNTS THEM. In Frontier the base stands
         from the first minute and its men were made in the first forty frames
         of a life in Juniper. Out of sight of it one takes his place every
         forty frames, the first some seconds into the day; all at the usual pace once you come near it, or once the
         whole army is after you. */
      const farAway = !fortNear() && !(g && (g.wanted | 0) >= 4);
      const wait = farAway && (garrisonWork.ticks < 300 || garrisonWork.ticks % 40 || (!CBZ.cardUp && ((CBZ.stepLoad && CBZ.stepLoad() >= 1) || CBZ.frameWorkMs > 18)));
      if (!skipAirSpawn && !wait) garrisonWork.spawned += garrisonSpawn(CBZ.CONFIG && CBZ.CONFIG.FORT_TROOP_PACE === false ? 2 : 1);
    }
    garrisonWork.ticks++;
    for (let i = 0; i < troops.length; i++) {
      const t = troops[i];
      if (!t || t.dead) continue;
      // AIRCREW: a soldier flying one of this base's aircraft is off the
      // parade tick. He used to be force-HIDDEN every frame, which was
      // correct while the "crew" was an invisible bookkeeping entry — but
      // aircraft.js now SEATS these bodies in the airframe (npclife anchor,
      // visible through the canopy, shootable). An attached rig owns its own
      // visibility (attach() shows it, peds.js re-applies distance LOD), so
      // hiding it here would erase the crew the owner asked for. Only an
      // UNSEATED aircrew — the legacy bookkeeping case — still hides.
      if (t._milPilot) {
        // HE IS RUNNING TO THE AIRCRAFT, NOT SITTING IN IT.
        // city/aircraft.js's AIR_CREW_BOARD beat claims a man BEFORE he has
        // crossed the apron (that is the whole point: the owner wants to
        // SEE the scramble), and the two lines below — speed 0, and hide
        // any unseated aircrew — would have made him an invisible statue
        // for the entire walk. `_milBoarding` is set only for that window
        // and cleared the moment he is in the seat or the sortie is given
        // up, after which everything here behaves exactly as it did.
        if (t._milBoarding) { if ((t._propBed || t._propSeat || t.moveOrder) && CBZ.baseDay) CBZ.baseDay.release(t); continue; }
        t.speed = 0;
        if (!t._npcAttached) t.group.visible = false;
        else {
          // SEATED AIRCREW carry their own render LOD here, because the
          // `continue` below skips every other visibility pass they would
          // normally get — without it three character rigs draw from any
          // distance forever. 120 m is past peds.js's 95 m street cutoff on
          // purpose: these bodies are ~95 m UP, and the slant range to a
          // gunship overhead is most of that budget.
          const PL = CBZ.player;
          t.group.visible = !PL || !PL.pos ? true
            : ((t.pos.x - PL.pos.x) * (t.pos.x - PL.pos.x) +
               (t.pos.y - (PL.pos.y || 0)) * (t.pos.y - (PL.pos.y || 0)) +
               (t.pos.z - PL.pos.z) * (t.pos.z - PL.pos.z)) < 120 * 120;
        }
        continue;
      }
      if (t._mount) continue;                                  // (he stands at a gun: city/gunmount.js has him)
      const duty = !!(CBZ.flak && CBZ.flak.duty(t)); if (duty) { t.rage = null; if (t.state === "fight" || t.state === "shoot") t.state = "walk"; }      // (to the guns, whatever else there is)
      const combat = !duty && !!(t.rage || t.npcWanted || t.state === "fight" || t.state === "flee" || t.state === "shoot");
      if (combat) { if (t._squad && (t._propBed || t._propSeat || t.moveOrder || t._load) && CBZ.baseDay) CBZ.baseDay.release(t); t.pause = 0; t.activityState = t.state; continue; }
      // HIS DAY (city/baseday.js): work, the mess, his bed. On parade it hands him back
      if (t._squad && CBZ.baseDay && CBZ.baseDay.tick(t, dt)) continue;
      if (t._stationed) {
        // THE SHARED BRAIN OWNS THE NON-DRILL POSTS. A body carrying a
        // garrison.js record gets the full stationed arc there (scare,
        // abandon, return, the order gate, combatIQ posture with a leash)
        // and this loop must not fight it for the same transform. The DRILL
        // ranks keep the branch below on purpose: the salute beat and the
        // 0.4 m parade tolerance are this file's own choreography, and
        // handing them to a generic sentry brain would delete them.
        if (t._post && !t._drill && CBZ.cityPostTick) { CBZ.cityPostTick(t, dt); continue; }
        const dx = t._stationed.x - t.pos.x, dz = t._stationed.z - t.pos.z;
        const postRadius2 = t._drill ? 0.16 : 9;
        if (dx * dx + dz * dz > postRadius2) {          // wandered/shoved off post
          if (t.target && t.target.set) t.target.set(t._stationed.x, 0, t._stationed.z);
          t.state = "walk"; t.pause = 0; t.activityState = "return-to-post";
        } else {
          t.state = "idle"; t.pause = Math.max(t.pause, 2);
          t.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(t.group.rotation.y, t._stationed.yaw || 0, 0.14) : (t._stationed.yaw || 0);
          t.activityState = t._drill ? "drill" : "stand";
          // One rank at a time moves through a short inspection/salute
          // beat. The rest remain at attention; legs never run in place.
          if (t._drill && t.char && t.char.parts) {
            t._drill.phase += (dt || 0) * 0.75;
            const salute = ((t._drill.phase + t._drill.row * 0.7) % 6) < 1.2;
            const ra = t.char.parts.ra, la = t.char.parts.la;
            if (ra) { ra.rotation.x = salute ? -1.45 : 0; ra.rotation.z = salute ? -0.28 : 0; }
            if (la) { la.rotation.x = 0; la.rotation.z = 0; }
          }
        }
      }
    }

    // ================================================================
    //  THE ORDER NOBODY COULD OBEY — DELETED 2026-08-09.
    //
    //  What stood here handed up to eight riflemen `rage = playerActor`
    //  the moment the meter hit 5★, wherever the player was. MEASURED
    //  (seed 90210, 5★ pinned, live world): the base centre is 1520 m west
    //  and 480 m north of the arena centre, the nearest trooper starts
    //  1332 m from the city, and `combat_iq.posture` — the only thing
    //  steering a body in state "fight" — is LOCAL tactical positioning
    //  that explicitly nulls `ped.path`. There is no route across the sea.
    //  After twenty seconds: nine men ordered, nearest still 1086 m away,
    //  ZERO on the causeway, three grinding against the east wire, one had
    //  moved 1.1 m. After eighty seconds the gunship had flown out,
    //  orbited and come home and both fighters were on final — and not one
    //  rifleman had left the island.
    //
    //  An order that cannot be obeyed does not read as an order. It reads
    //  as stupidity, which is exactly the word the owner used.
    //
    //  city/fortresponse.js owns the answer now, and it is the honest one:
    //  trouble ON the reservation is converged on and fought; a manhunt a
    //  kilometre away puts the base on STAND-TO (the wire manned, weapons
    //  out) and lets the air response — whose crews now RUN to their
    //  airframes, city/aircraft.js AIR_CREW_BOARD — prosecute it. Getting
    //  infantry off the island needs a road convoy down the causeway; that
    //  is declared, unimplemented and named in fortresponse.js's header
    //  and in `CBZ.fortAudit().convoy`, not quietly faked here.
    //
    //  `_milResponding` is still CLEARED below, and deliberately: a body
    //  carrying it from a save, a hot-reload or an older build must be let
    //  go rather than left holding a target forever.
    // ================================================================
    const playerActor = CBZ.city && CBZ.city.playerActor;
    for (let i = 0; i < troops.length; i++) {
      const t = troops[i];
      if (!t || !t._milResponding) continue;
      t._milResponding = false;
      if (t.rage === playerActor) t.rage = null;
      if (t.targetActor === playerActor) t.targetActor = null;
      if (!t.dead) { t.state = t._stationed ? "walk" : "idle"; t.pause = 0; }
    }
  }
  // registered ONCE, with the file (never by a build)
  if (CBZ.onUpdate) CBZ.onUpdate(38.7, garrisonTick);
  // the roster as it stands: authored, standing, still to stand, and how many left with a freed base
  CBZ.fortBrandtGarrison = function () {
    return { stands: fortStands(), authored: GAR.specs.length, standing: GAR.troops.length, toStand: GAR.next < 0 ? 0 : GAR.specs.length - GAR.next, spawned: garrisonWork.spawned, left: garrisonWork.left };
  };

  // ========================================================================
  //   MAIN BUILDER
  // ========================================================================
  // GUARDED, because a page may want the hardware without the archipelago.
  // Every other island in the repo that can be loaded piecemeal already
  // guards this the same way (marina.js, snowboard.js, bank.js, captain.js);
  // unguarded, a missing addLandmass throws at LOAD and takes the model
  // factories above down with it — the module is lost for the sake of a
  // registration nobody asked for.
  /* THE BUILD IS A SEQUENCE, AND IT CAN STOP BETWEEN ANY TWO PIECES.
     fortSteps is the builder as a generator: the wire, the gate road, then
     world/basekit.js's raise piece by piece (the ground skin, the lights,
     one structure per plan entry, the HESCO, the merge), then one building's
     fit-out at a time, then the records. It yields after each (the value
     names the piece). Run to the end (fortBuild: the world build, a tool, a
     desktop) it is the build it always was. A phone streams the base in
     (core/citystream.js runs a builder that publishes `steps` one piece a
     frame, held out of the scene until it is whole): the whole build was one
     frame of 453 to 628 ms, 0.6 s after a nuke raised five stars. */
  function* fortSteps(city, whole) {
    const root = city.root || (CBZ.scene);

    // a city rebuild re-runs this whole builder → fresh prop groups. Clear the
    // boardable capture; the fleet re-parks on the new stands when the player
    // next comes near (the militaryvehicles.js registry prunes the old ones).
    stoodGone(); placed.length = 0;

    /* THE PERIMETER IS SOLVED AGAINST THE ROAD NETWORK, SO IT WAITS FOR IT.
       buildFence's gate used to be a pair of typed numbers (CW_CZ ± 13, "widened
       to the 24 m highway deck so the road actually passes through") — a hole
       hand-measured in this file against a road record this file does not push
       until 350 lines later, and it is the ONLY hole. Any other road that ever
       reaches this reservation meets 2.4 m of sealed collider wall. The shared
       law in city/roadrules.js already knows where every carriageway in the
       world is; it just cannot know it at order 22, which is why this whole
       build step is handed to roadGapAfterRoads and runs at 98.6 instead. The
       authored gate stays as the degrade path. */
    // (A STREAMED BUILD, core/citystream.js running this builder when the
    // player comes near, comes long after that late pass: roadrules.js runs
    // a step handed to it then at once, the roads being final.)
    if (!(CBZ.roadGapAfterRoads && CBZ.roadGapAfterRoads(function () { buildFence(root); }))) buildFence(root);
    yield "fence";
    const cw = buildCauseway(root);
    yield "causeway";

    /* ======================================================================
       THE BASE, LAID OUT. world/basekit.js plans it (the one base planner:
       world/airbase.js asks the same one) and raises every structure: the
       painted airfield, hardened shelters, arched hangars, the tower, the
       bunded fuel farm, the motor-pool sheds, HESCO revetments and walls,
       the igloos, the range, the watchtowers. This file places the MACHINES
       on the plan's stands (they are stealable, so they are ours to register)
       and wires the things only Fort Brandt has: the armory, the troops, the
       garrison anchors.

       WHAT IT WAS: fighters parked 22 m off the runway with their noses
       pointed away from it, hangars 300 m from any pavement, helicopters on
       dirt, the bomber across open ground, office-tower hangars. Every number
       below now comes from PLAN, and tools/base-plan-check.mjs proves no two
       footprints overlap and every aircraft stands on pavement.
    ====================================================================== */
    const BASE = new THREE.Group();
    BASE.name = "fort-brandt";
    BASE.userData.keepFar = true;
    BASE.userData.landmark = true;
    BASE.position.set(CEN_X, 0, CEN_Z);
    root.add(BASE);
    CBZ.fortStoreParts = [];
    const host = {
      root: BASE, y: 0, worldY: 0, axisAligned: true, ladderRoot: root,
      groundName: "military-island-surface", dirt: "#6b5d44", grass: "#4d6242", grassL: "#53694a", srgb: true,        // (its colours are paint, the renderer counts light: read as light, dark earth was white at noon)
     
      lodLights: "fort-brandt",        // the field's lights join the city's LOD lights (core/lodlights.js)
      toWorld: function (lx, lz) { return { x: CEN_X + lx, z: CEN_Z + lz }; },
      solid: function (lx, lz, w, d, y0, y1) { return col(CEN_X + lx, CEN_Z + lz, w, d, y0, y1); },
      // what is worth stealing or blowing up: the bunkers, the fuel tanks (city/basestores.js)
      stores: function (o) { o.cx = CEN_X; o.cz = CEN_Z; CBZ.fortStoreParts.push(o); },
      // the enterable shells (HQ, barracks, crash-rescue, ops, guardhouse) are
      // the city's own: real doors, stairs, rooms. No shell factory loaded →
      // the kit stands a plain block in its place.
      building: function (lx, lz, w, d, storeys, color, door, o) {
        if (!CBZ.cityMakeBuilding) return null;
        try {
          // the base's own buildings are brick walk-up blocks (city/facades/
          // brick.js, sash windows, no shop front): they were bare glass
          // office shells in a coloured rim
          const b = CBZ.cityMakeBuilding(root, CEN_X + lx, CEN_Z + lz, w, d, storeys, color, door,
            { facade: o.facade || "office", dress: o.facade === "brick" ? { style: "brick", walkup: true, noShop: true } : false,
              stairs: storeys > 1, houseNumber: 1 });
          if (b && b.group && b.group.userData) {
            b.group.userData.keepFar = true;
            b.group.userData.landmark = true;
          }
          return b;
        } catch (e) { return null; }
      },
    };
    const KIT = (CBZ.baseKit && CBZ.baseKit.raiseSteps && PLAN) ? yield* CBZ.baseKit.raiseSteps(PLAN, host) : { towers: [], hangars: [], buildings: {} };
    yield "merge";
    if (KIT.ground) {
      const gnd = KIT.ground;
      gnd.userData.terrain = true; gnd.userData.worldSurface = true;
      gnd.userData.surfaceOwner = "military"; gnd.userData.unifiedSurface = true;
    }
    const W = function (p) { return { x: CEN_X + p.x, z: CEN_Z + p.z }; };

    // ---- WHAT IS INSIDE (city/base_fitout.js): the headquarters' rooms and
    // armoury, the barracks' bunks and washrooms, the mess and its kitchen,
    // the ops block, the guardhouse desk, the tower cab and the hangars' kit.
    // Every shell was an empty hall before.
    if (CBZ.baseFitout && PLAN) {
      FORT_INTERIORS.length = 0; fortRooms();
      const P0 = CBZ.player;
      const deferFit = !whole && CBZ.deviceClass === "phone" &&
        !(P0 && P0.pos && Math.hypot(P0.pos.x - CEN_X, P0.pos.z - CEN_Z) < 220);
      const ids = Object.keys(KIT.buildings || {});
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const bldg = KIT.buildings[id];
        if (!bldg) continue;
        if (deferFit) {
          FORT_INTERIORS.push({ at: PLAN.build.find(b => b.id === id) || { x: 0, z: 0 }, run() { if (BASE.parent) CBZ.baseFitout.shell(bldg, id); } });
        } else {
          CBZ.baseFitout.shell(bldg, id);
          yield "fit:" + id;
        }
      }
      const toW = function (x, z) { return { x: CEN_X + x, y: 0, z: CEN_Z + z }; };
      for (let i = 0; i < PLAN.build.length; i++) {
        const b = PLAN.build[i];
        if (b.kind === "tower") {
          // world/basekit.js tower(): the cab it built (its floor, the stair's well in it)
          const cab = KIT.tower && KIT.tower.cab;
          if (!cab) continue;
          if (deferFit) {
            FORT_INTERIORS.push({ at: b, run() { if (BASE.parent) CBZ.baseFitout.towerCab(BASE, toW, cab.x, cab.y, cab.z, cab.r, cab.well); } });
          } else {
            CBZ.baseFitout.towerCab(BASE, toW, cab.x, cab.y, cab.z, cab.r, cab.well);
          }
        } else if (b.kind === "shed") {
          const runShed = function () {
            const sg = new THREE.Group(); sg.position.set(b.x, 0, b.z); sg.rotation.y = b.yaw || 0; BASE.add(sg);
            CBZ.baseFitout.shed(sg, function (x, z) { return { x: CEN_X + b.x + x, y: 0, z: CEN_Z + b.z + z }; }, b.w - 0.6, b.d, b.id);
          };
          if (deferFit) FORT_INTERIORS.push({ at: b, run() { if (BASE.parent) runShed(); } }); else runShed();
        } else if (b.kind === "hangar") {
          const runHangar = function () {
            const hg = new THREE.Group(); hg.position.set(b.x, 0, b.z); hg.rotation.y = b.yaw || 0; BASE.add(hg);
            CBZ.baseFitout.hangar(hg, function (x, z) { return { x: CEN_X + b.x + x, y: 0, z: CEN_Z + b.z + z }; }, b.w - 1, b.d - 1, b.x);
          };
          if (deferFit) FORT_INTERIORS.push({ at: b, run() { if (BASE.parent) runHangar(); } }); else runHangar();
        } else continue;
        if (!deferFit) yield "fit:" + b.kind + ":" + (b.id || i);
      }
      if (deferFit) yield "fit:defer";
    }
    // the crash-rescue station's engines, in their bays (the parked-car system
    // is ready only once the city runs, so they are parked on the first tick)
    FIRE.bays = (KIT.fire && KIT.fire.bays) ? KIT.fire.bays.map(function (q) { return { x: CEN_X + q.x, z: CEN_Z + q.z, open: q.open }; }) : [];
    FIRE.done = false;

    // THE CAR PARK HAS CARS IN IT. The plan's staff lot (two rows of painted
    // stalls by the headquarters) stood empty but for four utility vehicles
    // on their stands: the soldiers' and the staff's own cars park here. The
    // shared filler (city/carparks.js) stands real cars in the stalls when
    // the eye comes near, fullest by the drive in from the cross road.
    if (PLAN && CBZ.carParks && PLAN.marks && PLAN.marks.stalls) {
      const luv = PLAN.stands.filter(function (s) { return s.kind === "luv" && !s.rank; });
      const st = [];
      PLAN.marks.stalls.forEach(function (s) {
        const step = (s.x1 - s.x0) / s.n;
        for (let i = 0; i < s.n; i++) {
          const x = s.x0 + (i + 0.5) * step, z = s.z + s.dir * s.d / 2;
          if (luv.some(function (u) { return Math.abs(u.x - x) < 2.2 && Math.abs(u.z - z) < s.d; })) continue;   // a utility vehicle's stand
          st.push({ x: CEN_X + x, z: CEN_Z + z, h: s.dir > 0 ? Math.PI : 0 });                                // nose in to the kerb
        }
      });
      const drive = PLAN.pave.find(function (p) { return p.id === "parking-drive"; });
      CBZ.carParks.register({ id: "fort-brandt:staff", stalls: st, cap: 24,
        door: drive ? { x: CEN_X + (drive.x0 + drive.x1) / 2, z: CEN_Z + (drive.z0 + drive.z1) / 2 } : null });
    }

    // ---- THE MACHINES: which unit stands on which stand. Nothing is built
    // here: the fleet loads and parks when the player comes near (FLEET).
    FLEET.gen++; FLEET.root = root; FLEET.queue = []; FLEET.promise = null;
    FLEET.state = "idle"; FLEET.checkT = 0; FLEET.stands = []; FLEET.scenery = []; FLEET.idleAsked = false; FLEET.buildT = 0;
    planned().forEach(function (q) { FLEET.stands.push({ s: q.s, id: q.id, n: q.n, x: q.x, z: q.z, done: false }); });

    // ---- THE FLAG, in front of HQ ------------------------------------------
    const hqW = PLAN ? W(PLAN.anchors.hq) : { x: CEN_X - 110, z: CEN_Z - 108 };
    const flagW = PLAN ? W(PLAN.anchors.flag) : { x: hqW.x, z: hqW.z + 22 };
    const hqX = hqW.x, hqZ = hqW.z;
    if (CBZ.flags) CBZ.flags.pole(root, { x: flagW.x, y: 0, z: flagW.z, height: 12, base: true, finial: "eagle" });

    // THE ARMORY: a spot just inside the HQ door (published in the audit below).
    const armW = PLAN ? W(PLAN.anchors.armory) : { x: hqX, z: hqZ + 6 };
    const armoryX = armW.x, armoryZ = armW.z;           // inside, behind the door
    // (The armory had a "Browse" verb that opened the city's shop menu, or
    //  failing that printed a note sending you to the city gun store: a counter
    //  with nothing behind it. The menu is gone and so is the verb; the room is
    //  a room until it racks real weapons the way city/gunstore.js does.)
    const armoryWired = "none";

    // ---- WATCHTOWERS: the kit stood them; every deck is published on
    // CBZ._militaryBase.towers (garrison.js stands a man on each, and they
    // climb the ladders to get there; the one at the gate stood empty)
    const towers = (KIT.towers || []).slice();

    // THE LAMPS ARE STREET LAMPS LIKE ANY OTHER: city/shopglow.js gives every head on
    // this list its pool on the ground, a real light when you are near, a point of
    // light from far off, and systems/nightsight.js counts them (built again: once)
    if (PLAN && PLAN.poles) {
      const L = city._townLampHeads || (city._townLampHeads = []), had = city._fortLamps || (city._fortLamps = {});
      PLAN.poles.forEach(function (p) {
        const x = CEN_X + p.x + Math.sin(p.ang) * 1.5, z = CEN_Z + p.z + Math.cos(p.ang) * 1.5, k = Math.round(x) + "," + Math.round(z); if (had[k]) return; had[k] = 1;
        L.push({ im: null, i: 0, x: x, z: z, y: p.h - 0.12, h: p.h, ang: p.ang });
      });
    }
    LAMPS.towers = towers.filter(function (t) { return t.sweep; }).map(function (t, i) { return { x: t.x, z: t.z, y: t.y + 2.6, path: t.sweep.map(function (q) { return { x: CEN_X + q[0], z: CEN_Z + q[1] }; }), s: i * 17, dir: 1, at: null, rec: null, g: null }; });
    LAMPS.root = root;

    // ---- SANDBAG POSITIONS at both gates --------------------------------------
    if (CBZ.baseKit && CBZ.baseKit.sandbags && PLAN) {
      CBZ.baseKit.sandbags({ root: BASE }, host, PLAN.hx - 27, -26);
      if (PLAN.anchors.northGate) CBZ.baseKit.sandbags({ root: BASE }, host, PLAN.anchors.northGate.x - 14, -PLAN.hz + 10);
    }
    yield "stands";
    // THE BATTERY behind its earth walls: tents, mess, nets, ammunition (city/battery.js)
    if (CBZ.fortBattery && PLAN) yield* CBZ.fortBattery.raise(BASE, host, PLAN);
    if (CBZ.flak && CBZ.fortBattery && PLAN) yield* CBZ.flak.raise(CBZ.fortBattery.flak(BASE, host));      // the guns round it (city/flak.js)

    // ---- PARADE GROUND — anchors are filled by real troops below ----
    const parW = PLAN ? W(PLAN.anchors.parade) : { x: CEN_X - 110, z: CEN_Z - 46 };
    const paradeAnchors = paradeFormation(parW.x, parW.z);
    const barW = PLAN ? W(PLAN.anchors.barracks) : { x: CEN_X - 35, z: CEN_Z - 193 };
    const mpW = PLAN ? W(PLAN.anchors.motorPool) : { x: CEN_X + 140, z: CEN_Z - 56 };

    // ========================================================================
    //   THE ROSTER: who stands where (THE GARRISON, above, stands them there).
    //   Authored here in the order they take their places: the first two of
    //   the parade (the post is established), the gate, the patrols, then the
    //   rest of the parade rank by rank.
    // ========================================================================
    if (GAR.token) { const k = STANDING.indexOf(GAR.token); if (k >= 0) STANDING.splice(k, 1); }
    GAR.root = root; GAR.base = BASE; GAR.troops = []; GAR.specs = []; GAR.next = -1;
    GAR.token = { build: FLEET.gen };
    STANDING.push(GAR.token);
    CBZ.cityMilitaryPersonnel = GAR.troops;
    const trooper = function (x, z, opts, profile, setup) {
      GAR.specs.push({ x: x, z: z, opts: opts || {}, profile: profile || "militarySoldier", setup: setup || null });
    };
    // Every former proxy slot is an ordinary live soldier. The formation
    // metadata controls only the post/drill; normal ped combat and damage can
    // interrupt it, after which a survivor returns to the same reusable anchor.
    const drill = function (i) {
      const a = paradeAnchors[i];
      trooper(a.x, a.z, { aggr: 0.35 }, "militaryDrill", function (p) {
        p.group.rotation.y = a.yaw;
        p.state = "idle"; p.pause = 2;
        p._stationed = { x: a.x, z: a.z, yaw: a.yaw };
        p._drill = { index: i, row: a.row, column: a.column, phase: (i % 8) * 0.35 };
        if (CBZ.baseDay) { p._squad = CBZ.baseDay.squad(i, a); p._squad.drill = p._drill; }      // (his day: city/baseday.js)
        p.activityState = "stand";
      });
    };
    drill(0); drill(1);
    // GATE GUARDS — the fourth "a body is stationed here" record shape in this
    // repo (`_stationed`), and the one this file authored for itself. It now
    // ALSO declares the shared post (city/garrison.js), which is what buys the
    // three beats `_stationed` never had: he consults cityScare instead of
    // standing through a grenade, he RETURNS when it is quiet, and his post
    // names the Sergeant who ordered it — kill the guard commander and the gate
    // goes soft. `_stationed` is deliberately KEPT so the tick below (aircrew,
    // respawn, the drill salute, the 5-star sortie) is untouched; the shared
    // brain claims only the non-drill bodies, and only when it is present.
    const guardSetup = function (g, at) {
      at = at && isFinite(at.x) ? at : { x: g.pos.x, z: g.pos.z };
      g.state = "idle"; g.pause = g._handOver === undefined && at.x === g.pos.x ? 9e9 : 0; g._stationed = { x: at.x, z: at.z };
      // relieved (city/baseday.js): the next man has the post, this one his beat
      g._handOver = function (next) { if (CBZ.cityPostRelease) CBZ.cityPostRelease(g, "relieved"); g._stationed = null; g._handOver = null; g.pause = 0; guardSetup(next, at); };
      if (CBZ.cityPostStand) {
        CBZ.cityPostStand(g, {
          x: at.x, z: at.z, face: Math.PI / 2, kind: "sentry",
          relaxed: true, job: "soldier", tag: "fort:gate",
          org: "army", verb: "post", alertVerb: "standto",
          home: { x: barW.x, z: barW.z },
          // THIS file's updater already owns these bodies (aircrew, respawn,
          // the sortie). `driven` keeps garrison.js's own sweep off them so the
          // brain runs exactly once, from the loop that was always here.
          driven: true,
        });
      }
    };
    // the two gate sentries stand on the plaza kerbs either side of the booms
    trooper(cw.gx - 4, CW_CZ - 12, { aggr: 0.35 }, null, guardSetup);
    trooper(cw.gx - 4, CW_CZ + 12, { aggr: 0.35 }, null, guardSetup);
    // NO-SPAWN keep-outs: the runway strip (owner's rule — nobody spawns or
    // idles on a runway, not even patrols) and the parked aircraft's ramp.
    // Registered BEFORE the patrol scatter below so cityScatterInRegion
    // already steers around them. Both straight off the plan.
    if (CBZ.registerNoSpawnZone && PLAN) {
      const ko = PLAN.keepOut, ap = PLAN.apron;
      CBZ.registerNoSpawnZone(city, {
        minX: CEN_X + ko.x0, maxX: CEN_X + ko.x1, minZ: CEN_Z + ko.z0, maxZ: CEN_Z + ko.z1,
        label: "military-runway",
      });
      CBZ.registerNoSpawnZone(city, {
        minX: CEN_X + ap.x0, maxX: CEN_X + PLAN.hx - 8, minZ: CEN_Z + ap.z0, maxZ: CEN_Z + ap.z1,
        label: "military-apron",
      });
    }
    // patrolling soldiers scattered across the base
    if (CBZ.cityScatterInRegion) {
      const reg = { kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 0 };
      const pts = CBZ.cityScatterInRegion(reg, 10, rng, 24);
      // (with a plan they have their beats instead, in pairs: city/baseday.js)
      const walks = PLAN && CBZ.baseDay ? pts.map(function (pt, k) { const q = CBZ.baseDay.rules.beat(PLAN, k, 0); return { x: CEN_X + q.x, z: CEN_Z + q.z }; }) : null;
      pts.forEach(function (pt, k) { if (walks && k < 10) trooper(walks[k].x, walks[k].z, null, null, function (p) { p._squad = { i: 100 + k, beat: k, q: null }; }); else trooper(pt.x, pt.z); });
    }
    // the eight of the battery, each where he is at this hour, before the ranks are filled: whoever is made after you have come may not appear before your eyes (city/battery.js, city/baseday.js)
    if (CBZ.fortBattery && CBZ.baseDay && PLAN) for (let i = 0; i < CBZ.fortBattery.men; i++) {
      const q = CBZ.fortBattery.first(PLAN, i); trooper(CEN_X + q.x, CEN_Z + q.z, { aggr: 0.4 }, null, function (p) { p._squad = { i: i, row: i >> 1, column: i & 1, battery: i, phase: null, q: null, rank: { x: CEN_X + q.x, z: CEN_Z + q.z, yaw: q.yaw } }; });
    }
    for (let i = 2; i < paradeAnchors.length; i++) drill(i);
    yield "roster";

    // ========================================================================
    //   WORK-ANCHOR — the soldier's beat: the gate + a patrol ring of posts
    //   (the checkpoint, the HQ flag, the motor pool, a tower corner). The
    //   aigoals brain walks soldiers this ring on the same schedule/nav. WHY:
    //   a base is GUARDED — the soldier's job is to walk the wire. Barracks =
    //   home. Reuses coords already built; no new geometry.
    // ========================================================================
    if (CBZ.registerWorkAnchor) {
      CBZ.registerWorkAnchor({
        biome: "military", kind: "armory", role: "soldier", patrol: true,
        x: cw.gx - 8, z: CW_CZ, cap: 8,
        home: { x: barW.x, z: barW.z },                     // the barracks street
        spots: [
          { x: cw.gx - 8, z: CW_CZ - 12 },                  // the checkpoint gate
          { x: flagW.x + 6, z: flagW.z },                   // the HQ flagpole
          { x: mpW.x, z: mpW.z },                           // the motor pool
          { x: MINX + 24, z: MAXZ - 24 },                   // a watchtower corner
        ],
      });
    }

    // ========================================================================
    //   REGISTER THE WALKABLE REGIONS (archipelago contract)
    // ========================================================================
    CBZ.registerCityRegion(city, {
      name: "Fort Brandt", subtitle: "Military Reservation", biome: "military", kind: "rect",
      minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 6,
    });
    CBZ.registerCityRegion(city, {
      name: "Brandt Gate Link", subtitle: "Military Reservation", kind: "rect",
      minX: CW_MINX, maxX: CW_MAXX, minZ: CW_MINZ, maxZ: CW_MAXZ, pad: 1,
    });
    // give traffic a road across the causeway (runs along X → not vertical)
    if (city.roads) {
      city.roads.push({ x: (CW_MINX + CW_MAXX) / 2, z: CW_CZ, vertical: false, len: CW_MAXX - CW_MINX, district: "highway", w: 24, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2 });
      // and its own two streets from gate to gate, for the army's vehicles (a stranger's traffic stays out): without
      // them the logging road that comes to the north gate was a road in the middle of nowhere to every map
      const S = PLAN && PLAN.roads; if (S && S.north && S.main) { const own = { district: "military", access: "service", lanesPerDir: 1, laneW: 3.4, w: 14, trafficWeight: 0, speedLimit: 15 }, n = CEN_X + (S.north.x0 + S.north.x1) / 2;
        city.roads.push(Object.assign({ x: n, z: (MINZ + CEN_Z) / 2, vertical: true, len: CEN_Z - MINZ, name: "Fort North Street" }, own), Object.assign({ x: (n + CW_MINX) / 2, z: CEN_Z, vertical: false, len: CW_MINX - n, name: "Fort Gate Street" }, own)); }
    }

    // expose a tiny debug handle (no UI, no hidden stats — just a console aid)
    // PUBLISH THE ANCHORS, DO NOT MAKE ANYBODY RE-TYPE THEM. city/garrison.js
    // stands sentries on this base and every one of these coordinates is
    // already a real thing this file drew — the gate it fenced, the flagpole it
    // raised, the barracks row it named as the soldiers' home, the motor pool
    // its own work-anchor ring walks. Copying those literals into a second file
    // is the copy-rect disease CLAUDE.md keeps catching (terrain_overhaul's
    // snowSector, biome_farmland's DESERT_MINZ), and it is how a base move
    // silently leaves sentries standing in a field. One object, derived here,
    // where the numbers live.
    const RWY = PLAN ? PLAN.runway : { x: 0, z: HZ - 65, len: 2 * HX - 60, w: 30 };
    CBZ.fortStoreParts.ready = true;
    // where somebody can come out of whom he did not see arrive (city/comeout.js): tents, the backs of the pits and of the houses, the towers' feet
    if (CBZ.comeOut && PLAN) {
      const C = []; const add = function (x, z) { C.push({ x: CEN_X + x, z: CEN_Z + z }); };
      PLAN.build.forEach(function (b) {
        const w = b.rect.x1 - b.rect.x0, d = b.rect.z1 - b.rect.z0, x = (b.rect.x0 + b.rect.x1) / 2, z = (b.rect.z0 + b.rect.z1) / 2;
        if (/^(building|guardhouse|shed|hangar|firestation|igloo|earthwall|tower)$/.test(b.kind)) { add(x - w / 2 - 1.3, z); add(x + w / 2 + 1.3, z); add(x, z - d / 2 - 1.3); add(x, z + d / 2 + 1.3); }
        else if (b.kind === "revetment") { add(b.rect.x0 - 1.1, b.rect.z0 + 3); add(b.rect.x1 + 1.1, b.rect.z0 + 3); add(b.rect.x0 + 1.4, b.rect.z0 + 2); add(b.rect.x1 - 1.4, b.rect.z0 + 2); }
      });
      if (CBZ.fortBattery) CBZ.fortBattery.covers.forEach(function (c) { add(c[0], c[1]); });
      CBZ.comeOut.base("fort-brandt", { minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, covers: C, who: function (p) { return p.job === "soldier" || p.organization === "military" || !!p._occupySrc || !!p._post; } });
    }
    CBZ._militaryBase = {
      center: { x: CEN_X, z: CEN_Z }, minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ,
      armoryWired: armoryWired, boardable: placed.length,
      gate: { x: cw.gx + 2, z: CW_CZ },
      hq: { x: hqX, z: hqZ },
      flag: { x: flagW.x, z: flagW.z },
      armory: { x: armoryX, z: armoryZ },
      motorPool: { x: mpW.x, z: mpW.z },
      parade: { x: parW.x, z: parW.z },
      barracks: { x: barW.x, z: barW.z },
      runway: { x: CEN_X + RWY.x, z: CEN_Z + RWY.z, len: RWY.len, w: RWY.w },
      towers: towers,
      // THE PLAN ITSELF, local (centre 0,0): games/military.js builds its
      // night-job props on plan.sites, so it never lands on a hangar again
      plan: PLAN,
      sites: PLAN ? PLAN.sites : null,
      // the way an aircraft on this base gets to the runway: stand -> apron
      // lane -> taxiway -> threshold, in WORLD metres, and the roll heading
      // (yaw, models face +z). city/strategic.js taxis the B-2 down it.
      taxiFrom: function (wx, wz, dir) {
        if (!PLAN || !CBZ.baseTaxiPath) return null;
        const lx = wx - CEN_X, lz = wz - CEN_Z;
        let best = null, bd = 64;
        PLAN.stands.forEach(function (s) { const d = Math.hypot(s.x - lx, s.z - lz); if (d < bd) { bd = d; best = s; } });
        if (!best) return null;
        const t = CBZ.baseTaxiPath(PLAN, best, dir);
        return {
          points: t.points.map(function (p) { return { x: CEN_X + p.x, z: CEN_Z + p.z }; }),
          heading: t.heading, rollLen: t.rollLen,
        };
      },
    };
    /* THE GARRISON TAKES ITS PLACES. A build run to the end (the world
       build: a start at the base) stands the post, the gate and the patrols
       before it returns, as it always did, and the tick finishes the parade;
       if it is in sight, that is: see garrisonTick;
       a build that arrived in pieces was not in sight, and the tick stands
       every man, one a frame, from the frame after the base is whole. */
    GAR.next = 0;
    if (whole && fortNear()) garrisonSpawn(GARRISON_AT_ONCE);
    (CBZ.fortsWhole = CBZ.fortsWhole || {}).brandt = BASE;      // (its form from afar may go: frontier/far_bases.js)
    return "records";
  }
  const GARRISON_AT_ONCE = 14;
  function fortBuild(city) {
    const it = fortSteps(city, true);
    let r = it.next();
    while (!r.done) r = it.next();
  }
  fortBuild.steps = function (city, whole) { return fortSteps(city, !!whole); };      // (whole: the world's own building in pieces, config.js CBZ.stepped)
  if (CBZ.addLandmass) CBZ.addLandmass(fortBuild, 22);
})();

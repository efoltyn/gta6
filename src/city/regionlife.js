/* ============================================================================
 * regionlife.js — STREAMING AMBIENT LIFE for the new archipelago.
 *
 * WHY: the new world (worldmap.js: islands + open biomes — speedway, airport,
 *      military, desert, forest, farmland, snow) was empty wilderness once you
 *      left the mainland city. The owner's complaint: "spread of NPCs better
 *      throughout the map." A place only feels real if it is INHABITED — a
 *      farm has a farmer, an airport has travelers, a forest has a hiker. But
 *      the engine is DRAW-CALL / ENTITY-COUNT bound: we cannot pre-populate a
 *      huge archipelago with hundreds of full-rig peds. So this module is the
 *      classic open-world answer — a STREAMING ambient layer that keeps only a
 *      handful of NPCs alive AROUND THE PLAYER, spawning them just out of sight
 *      and despawning ones that drift far behind, biome-flavoured so the people
 *      you meet belong to the land you're standing on.
 *
 * DESIGN (verified against peds.js / worldmap.js):
 *   - CBZ.cityMakePed(x, z, rng, opts) builds a ped; we add its group to
 *     CBZ.city.arena.root and push it to CBZ.cityPeds so the existing ped AI
 *     drives it (walk / react / flee). We TAG each one ped._regionLife=true so
 *     we only ever manage (move-goal / despawn) OUR peds — never story, island,
 *     vendor, gang, or mainland-crowd NPCs.
 *   - BUDGET: a small per-frame-throttled population around the player. Hard
 *     cap REGION_CAP (≤18). We never fight the mainland crowd: we only act when
 *     the player is in / near a REGISTERED new region (CBZ.cityAnyRegion), and
 *     we leave biome 'city' to the existing systems.
 *   - STREAMING: spawn in a ring just outside the visible/keep distance, despawn
 *     past a hard outer radius (despawn ring). Spawn a few per second max.
 *
 * Pure window.CBZ IIFE, Three.js r128, no build step. Never throws in the loop.
 * ========================================================================== */
(function () {
  "use strict";
  var CBZ = window.CBZ; if (!CBZ) return;

  // ---- tunables ----------------------------------------------------------
  // DEMOTED TO A FLAVOUR-RIG LAYER: the instanced city crowd (crowd.js) now
  // provides the MASS in every biome via its near-player "biome bubble" (it
  // relocates a share of its 760 instanced bodies into the active region —
  // zero new draw calls). regionlife no longer carries the population; it only
  // streams a FEW characterful full rigs the instanced crowd can't express
  // (armed AK soldiers, hunters with shotguns, jobbed farmers). Rosters are
  // disjoint: crowd.js only manages its own indices, regionlife only manages
  // _regionLife-tagged peds — so the two never double-spawn the same body.
  // hard ceiling on simultaneous live region NPCs (flavour rigs only) —
  // rides the LIVE quality tier (pause-menu slider): ~3 at tier 0 up to ~12
  // at tier 4 (mid-tier ≈ the old 6). Read at use time — never snapshotted.
  function REGION_CAP() { return CBZ.qScale ? CBZ.qScale(3, 12) : 6; }
  // THE RINGS FOLLOW THE DRAWN BAND (city/peds.js CBZ.pedDrawBand). The old
  // fixed ring was 46-74 m, all of it inside the band where a body may only
  // appear off screen, so every new townsman landed behind you or to the
  // side and the town you were driving INTO stayed empty (owner 2026-12-09,
  // Saltlands: "a ghost town from running or driving up"). The ring now runs
  // out past the band, where a body can be placed whatever the camera faces;
  // he is drawn when you reach him (the band's edge fades him in).
  var SPAWN_RING_IN = 46;    // spawn no closer than this (off screen only, inside the band)
  var SPAWN_RING_OUT= 74;    // (live: ringOut())
  var DESPAWN_RAD   = 118;   // (live: despawnRad()) past this from player → recycle the body
  var ACTIVE_RAD    = 140;   // (live: activeRad()) only stream when player is within this of a region edge
  function band() { return CBZ.pedDrawBand ? CBZ.pedDrawBand() : null; }
  function ringOut() { var B = band(); return B ? Math.max(SPAWN_RING_OUT, B.post) : SPAWN_RING_OUT; }
  function despawnRad() { return Math.max(DESPAWN_RAD, ringOut() + 40); }
  function activeRad() { return Math.max(ACTIVE_RAD, ringOut() + 30); }
  var SPAWN_COOLDOWN= 0.42;  // seconds between spawns (≈2-3/sec) — no hitch bursts
  var STROLL_RETARGET = 6.5; // seconds between fresh wander goals per ped
  // per-biome desired live count of FLAVOUR rigs — the table is the RELATIVE
  // mix; the actual count rides the LIVE quality tier (scaled ×0.5..×2 at the
  // read site, mid-tier ≈ these base numbers), then clamped under REGION_CAP.
  // 'city'
  // = 0: the street population (city/streetlife.js) owns the city's
  // pavements: the downtown grid and every planned city's blocks. Outside
  // those (the base, the farms, the airport, the mini-cities, the country
  // settlements) THIS file carries the people: crowd.js's instanced biome
  // bubble that used to carry the mass out here is gone (2026-10-09), so
  // these are the old pre-bubble counts again (REGION_CAP still clamps).
  var BIOME_BUDGET = {
    city: 0, military: 10, farmland: 10, forest: 9,
    desert: 8, airport: 16, speedway: 14, snow: 8,
    // T6 — the 4 urban mini-cities (citytemplates/minicities): dockworkers,
    // suits, gamblers, factory hands, plus a guard/bouncer/foreman each.
    capeharbor: 8, goldspire: 8, neonreef: 8, foundry: 6,
    // X5 — the 4 new countries' settlements (city/countries.js), keyed by
    // SETTLEMENT id (registerCityRegion stamps `biome: s.id` — see that
    // file's buildSettlement), same convention as the mini-cities above.
    // Capitals: 4-5, mixed workers/vendors (an economy actually running).
    // Villages: 3, adult farmer/villager/vendor casts — no anchor jobs
    // beyond farming, since a village has no fields/ranch/office to route
    // to (unlike biome_farmland.js's real crop parcels).
    veridiacity: 5, lowport: 3,
    keshtown: 4, kesh_north: 5, kesh_east: 5,
    solaracity: 4,
    mbeyacity: 4, mbeya_west: 5, mbeya_south: 5, mbeya_east: 5,
    // THE PLANNED CITIES (city/metro.js): city/streetlife.js puts the crowds
    // on their pavements; these are the few full rigs with a job.
    kingsport: 5, cityborough: 4,
    karvel: 2,              // the planned capital: wide streets, few people on them
    // THE FARM TOWNS (worldplan.js TOWNS) had nobody: five main streets with
    // open shops and an empty pavement
    brandtcrossing: 3, mercyford: 3, harlan: 3, keshjunction: 4, coylesiding: 4,
  };

  // ---- TIME-OF-DAY DENSITY (GTA popcycle pattern, PROCGEN.md roadmap #4/5) --
  // WHY: a base isn't the same place at noon and at 3am — the farm empties out
  // after dark, the lodge crowd thickens in the evening. A small per-biome
  // {day, night} multiplier on BIOME_BUDGET; anything not listed stays flat
  // (1/1). Feature-detects schedule.js's cached sun-hour clock so this is a
  // no-op (flat budgets) on a headless build / before schedule.js loads.
  // Runtime-only (Math.random-adjacent territory, no rng()/build-time effect).
  var BIOME_DAYNIGHT = {
    military: { day: 1.2, night: 0.6 },   // base ops run the daylight shift
    farmland: { day: 1.3, night: 0.4 },   // farmers/ranchers work daylight, thin out at night
    snow:     { day: 0.75, night: 1.25 }, // the lodge crowd thickens toward evening
    airport:  { day: 1.15, night: 0.7 },  // travelers cluster around daytime flights
  };
  function dayNightMul(biome) {
    var h = CBZ.citySunHour ? CBZ.citySunHour() : null;
    var f = BIOME_DAYNIGHT[biome];
    if (h == null || !f) return 1;
    var night = (h < 6 || h >= 20);
    return night ? f.night : f.day;
  }

  // ---- biome cast: archetype/job/look/behaviour fed straight into makePed --
  // Each entry returns makePed opts. WHY-first: every cast belongs to its land.
  var CAST = {
    airport: function (r) {
      // travelers (rolling luggage energy) + the odd ground-crew handler. The
      // "ground crew" job routes to the terminal/apron work-anchor (turns the
      // planes); travelers stay anchorless ambient (they wander the concourse).
      if (r() < 0.22) return { job: "ground crew", archetype: "resident", kind: "civilian", outfit: 0xffc81f };
      return { job: "traveler", archetype: r() < 0.18 ? "tycoon" : "resident", kind: "civilian", outfit: pickCol(r, OUT_TRAVEL) };
    },
    military: function (r) {
      // soldiers — armed, disciplined, the olive cap read comes off job 'soldier'.
      return { job: "soldier", archetype: "resident", kind: "civilian",
               armed: r() < 0.75, weapon: "AK-47", aggr: 0.55 + r() * 0.2,
               outfit: pickCol(r, OUT_MIL) };
    },
    farmland: function (r) {
      // farmers / ranchers — working the land in earth tones.
      return { job: r() < 0.5 ? "farmer" : "rancher", archetype: "resident",
               kind: "civilian", armed: r() < 0.12, weapon: "Shotgun",
               outfit: pickCol(r, OUT_FARM) };
    },
    forest: function (r) {
      // a park ranger (routes to the trailhead work-anchor — walks the trails),
      // hikers + the occasional hunter (rifle out here is plausible, not menace).
      const k = r();
      if (k < 0.25) return { job: "park ranger", archetype: "resident", kind: "civilian",
                             armed: r() < 0.5, weapon: "Pistol", outfit: 0x4a5a32, aggr: 0.25 };
      if (k < 0.5) return { job: "hunter", archetype: "resident", kind: "civilian",
                            armed: r() < 0.6, weapon: "Shotgun", outfit: pickCol(r, OUT_FOREST) };
      return { job: "hiker", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_FOREST) };
    },
    desert: function (r) {
      // drifters + bikers — the lonesome road crowd, a little harder-edged.
      if (r() < 0.35) return { job: "biker", archetype: "resident", kind: "civilian",
                               armed: r() < 0.4, weapon: "Pistol", aggr: 0.45 + r() * 0.25,
                               outfit: pickCol(r, OUT_DESERT) };
      return { job: "drifter", archetype: "vagrant", kind: "civilian", outfit: pickCol(r, OUT_DESERT) };
    },
    snow: function (r) {
      // skiers / cold-weather hikers — bright jackets against the white.
      return { job: r() < 0.5 ? "skier" : "hiker", archetype: "resident",
               kind: "civilian", outfit: pickCol(r, OUT_SNOW) };
    },
    speedway: function (r) {
      // race fans — a loud, casual crowd milling the grandstands.
      return { job: "spectator", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_FAN) };
    },
    // ---- T6: the four urban mini-cities (minicities.js) ------------------
    // PORT — dock/warehouse crews in hi-vis, plus the odd customs guard. The
    // 'dock worker'/'warehouse worker' jobs route to the port's hardware/fuel
    // lots; 'security guard' routes to the customs/port-authority lot.
    capeharbor: function (r) {
      if (r() < 0.18) return { job: "security guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.6, weapon: "Pistol", aggr: 0.4, outfit: 0x2a3a4a };
      return { job: r() < 0.5 ? "dock worker" : "warehouse worker", archetype: "resident",
               kind: "civilian", outfit: pickCol(r, OUT_DOCK) };
    },
    // FINANCE — suits (office/accountant, tycoon energy) + an armed guard for
    // the vaults. Dark business colours; the suits route to the bank towers.
    goldspire: function (r) {
      if (r() < 0.2) return { job: "security guard", archetype: "resident", kind: "civilian",
                              armed: r() < 0.7, weapon: "Pistol", aggr: 0.45, outfit: 0x23262e };
      return { job: r() < 0.5 ? "office worker" : "accountant",
               archetype: r() < 0.35 ? "tycoon" : "resident", kind: "civilian",
               outfit: pickCol(r, OUT_SUIT) };
    },
    // CASINO — gamblers / club-goers in bright clothes + a bouncer at the door.
    // The bouncer (security guard) routes to the casino/club lot; the gamblers
    // are anchorless ambient (they work the floor / mill the strip).
    neonreef: function (r) {
      if (r() < 0.18) return { job: "security guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.5, weapon: "Pistol", aggr: 0.55, outfit: 0x1a1a22 };
      return { job: "gambler", archetype: r() < 0.22 ? "tycoon" : "resident", kind: "civilian",
               outfit: pickCol(r, OUT_NEON) };
    },
    // FACTORY — line/warehouse hands in work coveralls + a foreman (a guard
    // role so he reads as the boss watching the floor). Workers route to the
    // foundry's hardware/chop/carlot lots.
    foundry: function (r) {
      if (r() < 0.16) return { job: "security guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.3, weapon: "Pistol", aggr: 0.4, outfit: 0x4a3a28 };
      return { job: r() < 0.5 ? "construction worker" : "warehouse worker",
               archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_WORK) };
    },
    // ---- X5: the 4 new countries (city/countries.js) — capitals get a
    // mixed working/vendor cast (a real, if modest, economy running); the
    // villages (X5's hut/mud-brick kit, city/villagekit.js) get the SAME
    // adult farmer/villager/vendor cast every rural settlement earns —
    // no soldiers/tycoons, this is a poor farm hamlet, not a garrison.
    veridiacity: function (r) {
      if (r() < 0.18) return { job: "security guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.5, weapon: "Pistol", aggr: 0.4, outfit: 0x2c3e5c };
      return { job: r() < 0.5 ? "office worker" : "vendor",
               archetype: r() < 0.25 ? "tycoon" : "resident", kind: "civilian", outfit: pickCol(r, OUT_VERIDIA) };
    },
    lowport: function (r) {
      // (a fishing town: half of who is about works the boats, in oilskin and navy wool)
      if (r() < 0.5) return { job: "dock worker", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_BOATS) };
      return { job: "vendor", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_VERIDIA) };
    },
    brandtcrossing: farmTownCast, mercyford: farmTownCast, harlan: farmTownCast, coylesiding: farmTownCast,
    // two countries on one pavement
    keshjunction: function (r) {
      if (r() < 0.4) return { job: "lorry driver", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_WORK) };
      return { job: r() < 0.5 ? "vendor" : "villager", archetype: "resident", kind: "civilian", outfit: pickCol(r, r() < 0.5 ? OUT_KESH : OUT_FARM) };
    },
    keshtown: function (r) {
      if (r() < 0.15) return { job: "guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.4, weapon: "Pistol", aggr: 0.35, outfit: 0x6b5238 };
      return { job: r() < 0.5 ? "clerk" : "vendor", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_KESH) };
    },
    kesh_north: villageCast(function () { return OUT_KESH; }),
    kesh_east: villageCast(function () { return OUT_KESH; }),
    solaracity: function (r) {
      if (r() < 0.16) return { job: "security guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.5, weapon: "Pistol", aggr: 0.4, outfit: 0x2a3a4a };
      return { job: r() < 0.5 ? "dock worker" : "vendor", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_SOLARA) };
    },
    mbeyacity: function (r) {
      if (r() < 0.14) return { job: "guard", archetype: "resident", kind: "civilian",
                               armed: r() < 0.35, weapon: "Pistol", aggr: 0.3, outfit: 0x4a3a28 };
      return { job: r() < 0.5 ? "clerk" : "vendor", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_MBEYA) };
    },
    mbeya_west: villageCast(function () { return OUT_MBEYA; }),
    mbeya_south: villageCast(function () { return OUT_MBEYA; }),
    mbeya_east: villageCast(function () { return OUT_MBEYA; }),
    // ---- THE PLANNED CITIES (city/metro.js) ------------------------------
    // KINGSBRIDGE — a whole metro: office people downtown, shop and delivery
    // workers on the avenues, a guard on a door. Ordinary city clothes.
    kingsport: function (r) {
      const k = r();
      if (k < 0.12) return { job: "security guard", archetype: "resident", kind: "civilian",
                             armed: r() < 0.5, weapon: "Pistol", aggr: 0.4, outfit: 0x23262e };
      if (k < 0.45) return { job: "office worker", archetype: r() < 0.25 ? "tycoon" : "resident",
                             kind: "civilian", outfit: pickCol(r, OUT_SUIT) };
      if (k < 0.75) return { job: r() < 0.5 ? "clerk" : "vendor", archetype: "resident",
                             kind: "civilian", outfit: pickCol(r, OUT_CITY) };
      return { job: r() < 0.5 ? "construction worker" : "warehouse worker", archetype: "resident",
               kind: "civilian", outfit: pickCol(r, OUT_WORK) };
    },
    // KARVEL — Kingsport as it was, kept as a planned capital: guards on the
    // doors, clerks, and the men who keep the concrete up
    karvel: function (r) {
      const k = r();
      if (k < 0.25) return { job: "security guard", archetype: "resident", kind: "civilian",
                             armed: r() < 0.6, weapon: "Pistol", aggr: 0.45, outfit: 0x2a2d33 };
      if (k < 0.7) return { job: r() < 0.6 ? "office worker" : "clerk", archetype: "resident",
                            kind: "civilian", outfit: pickCol(r, OUT_SUIT) };
      return { job: "construction worker", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_WORK) };
    },
    // THE WEST BOROUGH — the Gang City's own working streets: shop hands and
    // tradesmen, and the corner boys the rest of Gang City already has.
    cityborough: function (r) {
      const k = r();
      if (k < 0.15) return { job: "security guard", archetype: "resident", kind: "civilian",
                             armed: r() < 0.4, weapon: "Pistol", aggr: 0.45, outfit: 0x2a2a30 };
      if (k < 0.6) return { job: r() < 0.5 ? "clerk" : "vendor", archetype: "resident",
                            kind: "civilian", outfit: pickCol(r, OUT_CITY) };
      return { job: r() < 0.5 ? "construction worker" : "warehouse worker", archetype: "resident",
               kind: "civilian", outfit: pickCol(r, OUT_WORK) };
    },
  };
  // shared adult farmer/villager/vendor cast for a X5 village settlement —
  // takes a THUNK (not the array itself) since it's built as a CAST entry
  // before OUT_KESH/OUT_MBEYA are declared below (function hoisting covers
  // the def; the thunk defers the array lookup to call time).
  // a farm town's street: who is in for the day, not who works the nearest field
  function farmTownCast(r) {
    var k = r();
    return { job: k < 0.4 ? "villager" : k < 0.7 ? "vendor" : "mechanic", archetype: "resident", kind: "civilian", outfit: pickCol(r, OUT_FARM) };
  }
  function villageCast(paletteFn) {
    return function (r) {
      var pal = paletteFn();
      var k = r();
      // mirrors biome_farmland.js's own farmer cast (armed r()<0.12, Shotgun)
      // — a working farm hand, not a threat.
      if (k < 0.55) return { job: "farmer", archetype: "resident", kind: "civilian",
                             armed: r() < 0.12, weapon: "Shotgun", outfit: pickCol(r, pal) };
      if (k < 0.85) return { job: "villager", archetype: "resident", kind: "civilian", outfit: pickCol(r, pal) };
      return { job: "vendor", archetype: "resident", kind: "civilian", outfit: pickCol(r, pal) };
    };
  }
  // outfit palettes (plain colours; clothes/outfits modules paint roles).
  var OUT_TRAVEL = [0x3a4a6b, 0x6b6b6b, 0x8a4a4a, 0x4a6b5a, 0xb0b0b0];
  var OUT_MIL    = [0x44503a, 0x4e5740, 0x3a4030];
  var OUT_FARM   = [0x6b5d3a, 0x7a5a3a, 0x4a5a3a, 0x8a6b4a, 0xa03030];
  var OUT_FOREST = [0x3a5a3a, 0x5a6b3a, 0x6b4a2a, 0x4a4a3a];
  var OUT_DESERT = [0x8a7050, 0x6b5a40, 0x303030, 0x9a6a3a];
  var OUT_SNOW   = [0xd03030, 0x3060c0, 0xe0a020, 0x20a060, 0xe0e0e0];
  var OUT_FAN    = [0xd03030, 0x3060c0, 0xe0a020, 0x20a060, 0x9030c0, 0xf0f0f0];
  // T6 mini-city palettes (plain colours; clothes/outfits paint roles).
  var OUT_DOCK   = [0xe0a020, 0xf08020, 0x3a4a6b, 0x6b6b3a, 0xc0c020];  // hi-vis + work blues
  var OUT_SUIT   = [0x23262e, 0x2a3040, 0x303030, 0x3a3a4a, 0x40404a];  // dark business suits
  var OUT_NEON   = [0xff3070, 0x30c0ff, 0xffd020, 0xa030ff, 0x30ffa0, 0xffffff];  // bright strip wear
  var OUT_WORK   = [0x4a4842, 0x5a5248, 0x6b5a44, 0x3a4a3a, 0x6a4a32];  // grey/brown coveralls
  var OUT_CITY   = [0x2c3e5c, 0x6e2b33, 0x444a52, 0x23262b, 0x8a939c, 0x3a5a7c, 0xe8e6e0, 0x356b9a];  // everyday city clothes (crowd.js SHIRTS 0-9)
  // X5 country palettes (plain colours; clothes/outfits paint roles).
  var OUT_BOATS = [0xc9a13c, 0x24384c, 0x2f4a3c, 0x7d8486];
  var OUT_VERIDIA = [0x8a939c, 0x2c3e5c, 0xe8e6e0, 0x33573b, 0x6e2b33];  // cool European business/harbour tones
  var OUT_KESH    = [0x6b5238, 0xa9895c, 0xc9a23a, 0x8a6a3a, 0x7a5a30];  // warm gold/earthen monarchy tones
  var OUT_SOLARA  = [0x4f86b8, 0xe6ebf0, 0x2a3a4a, 0x7ea6c2, 0xd8c98a];  // bright coastal city-state tones
  var OUT_MBEYA   = [0x8a6b45, 0xa3653a, 0xc9a97a, 0x6b4a2a, 0xb98c58];  // earthy federation/village tones

  function pickCol(r, arr) { return arr[(r() * arr.length) | 0]; }

  // does this ped's job route to a WORK-ANCHOR (biome work)? Such peds are owned
  // by the aigoals job/schedule brain — regionlife must not stroll-stomp them.
  function hasAnchorJob(ped) {
    if (!ped || ped.dead) return false;
    var J = CBZ.cityJobs && CBZ.cityJobs[ped.job];
    if (!(J && J.anchor)) return false;
    if (ped._workAnchor) return true;
    // (a farmer where there is no field has no work to go to: he strolls like the rest)
    var L = CBZ.cityWorkAnchors || [];
    for (var i = 0; i < L.length; i++) if (L[i].kind === J.anchor && Math.abs(L[i].x - ped.pos.x) < 400 && Math.abs(L[i].z - ped.pos.z) < 400) return true;
    return false;
  }

  // a tiny deterministic-enough rng (Math.random wrapper) makePed expects an
  // rng FUNCTION; spawns are transient/ambient so true randomness is fine.
  function rng() { return Math.random(); }

  // ---- live roster of OUR peds (subset of cityPeds, tagged _regionLife) ----
  var mine = [];     // refs to peds we spawned (still alive + ours)

  /* ROUND WHOM. The player, and on a host everybody else in the room: the land a guest is in
     has its people too, wherever the host is. Each has his own clocks; two who stand together
     share the same people, for the cap counts who is about a place, not who asked for him. */
  var views = [], stands = new Map(), guests = [];
  function stand(id, pos) {
    var v = stands.get(id); if (!v) stands.set(id, v = { spawnCD: 0, hireCD: 0, cutT: 0, lastX: null, lastZ: 0, x: 0, z: 0 });
    v.x = pos.x; v.z = pos.z; views.push(v);
  }
  function look() {
    views.length = 0; stand("me", CBZ.player.pos);
    var n = CBZ.net; if (!n || !n.isHost || !n.isHost() || !CBZ.netRemoteList) { if (stands.size > 1) stands.clear(); return; }
    guests.length = 0; CBZ.netRemoteList(guests);
    for (var i = 0; i < guests.length; i++) if (guests[i].pos && !guests[i].loading) stand(guests[i].id, guests[i].pos);
    if (stands.size > guests.length + 1) stands.clear();
  }
  function within(p, x, z, r) { var a = p.pos.x - x, b = p.pos.z - z; return a * a + b * b < r * r; }
  // how many of ours are about there (alone in the world: all of them)
  function about(x, z) {
    if (views.length < 2) return mine.length;
    var n = 0, r = despawnRad(); for (var i = 0; i < mine.length; i++) if (within(mine[i], x, z, r)) n++;
    return n;
  }

  // the engine's one visibility contract: past the band's edge always (no
  // rig is drawn there), inside it only off screen or behind a wall
  function transitionSafe(x, z) { return !CBZ.npcMintSafe || CBZ.npcMintSafe(x, z, 22); }
  // leaving is held to the farthest a WATCHED rig is still drawn
  function leaveSafe(x, z) {
    var B = band();
    return !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(x, z, {
      minDistance: 22, maxDistance: B ? B.held + 5 : 1e9, occlusion: true
    });
  }

  // ---- region geometry pick: a {x,z} inside `reg`, near the player ----------
  // the planned city (CBZ.metroCities) this region belongs to, or null — a
  // metro is kilometres of region pieces, and its plan knows the pavements
  function metroOf(reg, x, z) {
    if (!reg || !reg.biome || !CBZ.metroCityAt) return null;
    var mc = CBZ.metroCityAt(x, z, 60);
    return mc && mc.biome === reg.biome && mc.plan ? mc : null;
  }
  function spawnPointNear(reg, px, pz) {
    // PLANNED CITY: a pavement on the spawn ring (never inside a house, never
    // on a local street — those are geometry, not road records)
    var mc = metroOf(reg, px, pz);
    if (mc && CBZ.metroSidewalkPoint) {
      for (var m = 0; m < 3; m++) {
        var q = CBZ.metroSidewalkPoint(mc, px, pz, SPAWN_RING_IN, ringOut());
        if (!q) break;
        if (CBZ.citySpawnBlocked && CBZ.citySpawnBlocked(q.x, q.z, 1, true)) continue;
        if (!transitionSafe(q.x, q.z)) continue;
        return q;
      }
    }
    // try a few candidate points on the spawn ring around the player that also
    // land ON the region; fall back to the region's shared scatter helper.
    // no-spawn zones (worldmap.js): a ring point that lands on a runway/
    // taxiway, inside the terminal footprint, or mid-road is refused — the
    // airport's flavour rigs belong on the terminal/curb strip, not airside.
    var blocked = CBZ.citySpawnBlocked || null;
    var rOut = ringOut();
    for (var i = 0; i < 8; i++) {
      var a = Math.random() * Math.PI * 2;
      var d = SPAWN_RING_IN + Math.random() * (rOut - SPAWN_RING_IN);
      var x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (blocked && blocked(x, z, 1, true)) continue;
      if (!transitionSafe(x, z)) continue;
      if (CBZ.cityRegionHit && CBZ.cityRegionHit(reg, x, z, 1.5)) return { x: x, z: z };
    }
    // fallback: any scattered region point that's at least SPAWN_RING_IN away.
    if (CBZ.cityScatterInRegion) {
      var pts = CBZ.cityScatterInRegion(reg, 6, Math.random, 8);
      for (var j = 0; j < pts.length; j++) {
        if (blocked && blocked(pts[j].x, pts[j].z, 1, true)) continue;
        var dx = pts[j].x - px, dz = pts[j].z - pz;
        if (dx * dx + dz * dz >= SPAWN_RING_IN * SPAWN_RING_IN && transitionSafe(pts[j].x, pts[j].z)) return pts[j];
      }
    }
    return null;
  }

  // ---- fresh wander goal inside the region (believable stroll) --------------
  function strollGoal(ped, reg) {
    // PLANNED CITY: a walk down the street (15-80 m of pavement), not a
    // scatter point that could be kilometres across the metro
    var mc = metroOf(reg, ped.pos.x, ped.pos.z);
    if (mc && CBZ.metroSidewalkPoint) {
      var q = CBZ.metroSidewalkPoint(mc, ped.pos.x, ped.pos.z, 15, 80);
      if (q && ped.target && ped.target.set && ped.state !== "flee" &&
          ped.state !== "fight" && ped.state !== "confront") {
        ped.target.set(q.x, 0, q.z);
        ped.state = "walk";
      }
      if (q) return;
    }
    if (!CBZ.cityScatterInRegion) return;
    var pts = CBZ.cityScatterInRegion(reg, 3, Math.random, 8);
    // prefer a point within a comfortable stroll radius so they don't sprint
    // off — and never hand out a goal inside a no-spawn zone (a legally
    // placed ped must not WALK onto the runway either).
    var best = null, bestD = Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (CBZ.citySpawnBlocked && CBZ.citySpawnBlocked(pts[i].x, pts[i].z, 1, true)) continue;
      var dx = pts[i].x - ped.pos.x, dz = pts[i].z - ped.pos.z;
      var dd = dx * dx + dz * dz;
      if (dd < bestD) { bestD = dd; best = pts[i]; }
    }
    if (best && ped.target && ped.target.set && ped.state !== "flee" &&
        ped.state !== "fight" && ped.state !== "confront") {
      ped.target.set(best.x, 0, best.z);
      ped.state = "walk";
    }
  }

  // ---- bias toward UNFILLED work-anchors: now and then spawn a fresh rig at
  //      (just off) an anchor in this biome that still has open capacity, so the
  //      fields/gates/slopes actually fill up with workers instead of staying
  //      empty while ambient hikers wander. Returns a {x,z} or null.
  function unfilledAnchorPoint(biome, px, pz) {
    var list = CBZ.cityWorkAnchors;
    if (!list || !list.length) return null;
    var cands = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.biome !== biome || a.hires) continue;         // (a place that hires is manned first: manPlaces)
      if ((a.occupants ? a.occupants.length : 0) >= (a.cap | 0)) continue;
      // only if it's within streaming reach so the spawn lands near the player
      var dx = a.x - px, dz = a.z - pz;
      var reach = ringOut();
      if (dx * dx + dz * dz > reach * reach) continue;
      cands.push(a);
    }
    if (!cands.length) return null;
    var pick = cands[(Math.random() * cands.length) | 0];
    // spawn at the anchor's home if it has one (reads as "arriving for work"),
    // else just off the anchor itself.
    var base = pick.home || { x: pick.x, z: pick.z };
    return { x: base.x + (Math.random() - 0.5) * 6, z: base.z + (Math.random() - 0.5) * 6 };
  }
  /* A PLACE THAT HIRES (an anchor with `hires`: a quay, a works, a dye yard):
     whoever is there has its job, and only while that job's hours run. A
     biome's cast knows what lives in the town, not that this corner of it is a
     dock. */
  function onShift(job) {
    var J = CBZ.cityJobs && CBZ.cityJobs[job], h = CBZ.citySunHour ? CBZ.citySunHour() : null;
    if (!J || !J.hours || h == null) return true;
    return J.hours[0] <= J.hours[1] ? h >= J.hours[0] && h < J.hours[1] : h >= J.hours[0] || h < J.hours[1];
  }

  var coming = { biome: null, H: {}, opts: null };
  function make(H, x, z, o) {
    return CBZ.cityPedSoon ? CBZ.cityPedSoon(H, rng, function (roll, stage) { return CBZ.cityMakePed(x, z, roll, Object.assign({}, o, stage)); }) : CBZ.cityMakePed(x, z, rng, o);
  }
  // ---- spawn one ambient NPC for a biome, near the player ------------------
  function spawnOne(reg, biome, px, pz) {
    if (!CBZ.cityMakePed || !CBZ.cityPeds) return false;
    var A = CBZ.city && CBZ.city.arena; if (!A || !A.root) return false;
    // ~40% of the time, bias toward filling an open work-anchor in this biome.
    var pt = null;
    if (Math.random() < 0.4) pt = unfilledAnchorPoint(biome, px, pz);
    if (pt && !transitionSafe(pt.x, pt.z)) pt = null;
    if (!pt) pt = spawnPointNear(reg, px, pz);
    if (!pt) return false;
    var castFn = CAST[biome]; if (!castFn) return false;
    // (who comes next is made a piece at a time before there is a place for him: peds.js cityPedSoon)
    if (coming.biome !== biome) { if (coming.H.J) coming.H.J.drop(); coming = { biome: biome, H: {}, opts: null }; }
    if (!coming.opts) { try { coming.opts = castFn(rng) || {}; } catch (e) { coming.opts = {}; } }
    var ped, opts = coming.opts;
    try { ped = make(coming.H, pt.x, pt.z, opts); } catch (e) { coming.opts = null; return false; }
    if (!ped || !ped.group) return false;
    coming.opts = null;
    ped._regionLife = true;            // OUR tag — only we manage these
    ped._regionBiome = biome;
    ped._strollT = STROLL_RETARGET * (0.4 + Math.random() * 0.8);
    try {
      A.root.add(ped.group);
      CBZ.cityPeds.push(ped);
      mine.push(ped);
    } catch (e) { return false; }
    return true;
  }

  /* SOMEBODY COMES TO WORK, now and on foot: he is put down at (x, z), out of
     sight, with the job the place hires for, takes his slot and walks `way`
     (points) to it. For a place that changes shifts (city/foundry_works.js),
     and for manPlaces below. Ours like the rest: he counts, and he is taken
     away like them. */
  CBZ.regionLifeHire = function (anchor, x, z, way) {
    if (!anchor || !anchor.role || about(x, z) >= REGION_CAP() + 4 || !transitionSafe(x, z)) return null;
    return hire(anchor, x, z, way, -1);
  };
  function hire(anchor, x, z, way, spot, wait) {                    // (wait: he is made a piece at a time first, and it is asked again)
    var A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root || !CBZ.cityMakePed || !CBZ.cityPeds) return null;
    var o = {}, cast = anchor.dress && CAST[anchor.biome];           // (dress: they work in what the village wears)
    if (cast) { try { o = { outfit: (cast(rng) || {}).outfit }; } catch (e) { o = {}; } }
    o.job = anchor.role; o.archetype = "resident"; o.kind = "civilian"; o.armed = false;
    var ped = null;
    try { ped = wait ? make(anchor._H || (anchor._H = {}), x, z, o) : CBZ.cityMakePed(x, z, rng, o); } catch (e) { return null; }
    if (!ped || !ped.group) return null;
    ped._regionLife = true; ped._regionBiome = anchor.biome; ped._strollT = STROLL_RETARGET;
    A.root.add(ped.group); CBZ.cityPeds.push(ped); mine.push(ped);
    sendToWork(ped, anchor, way, spot);
    return ped;
  }
  // he takes his slot there and walks to it (spot: the one he is to stand at; -1: his turn's)
  function sendToWork(ped, anchor, way, spot) {
    if (!CBZ.cityClaimWorkAnchor || CBZ.cityClaimWorkAnchor(ped) !== anchor || !ped.target || !ped.target.set) return false;
    var i = spot >= 0 ? spot : Math.max(0, anchor.occupants.indexOf(ped)) % anchor.spots.length, s = anchor.spots[i];
    ped._anchorSpot = i; ped._goalKind = "fieldwork"; ped._payAt = { x: s.x, z: s.z }; ped._payIsJob = true; ped._goalCD = 30;
    ped.finalGoal = { x: s.x, z: s.z }; ped.path = (way || []).concat([ped.finalGoal]);
    ped.target.set(ped.path[0].x, 0, ped.path[0].z); ped.state = "walk"; ped.pause = 0.2;
    return true;
  }

  /* THE PLACES THAT HIRE ARE MANNED FIRST. (2026-12, r42: five yards with not a
     soul in them at ten in the morning.) A hand was brought on by the same draw
     as the strollers and out of the same few places a phone has (three): the
     street had filled them long before you came within reach of the yard, and
     nothing gave one back. And he could only arrive at the gate, which is just
     where you stand to look in, so he was refused.
     Now a place in its hours is looked at on its own, twice a second, and gets
     its hands from whatever is left to it: somebody already at his work, put
     there where you cannot see it; somebody walking in from out of your sight;
     or one of the people already strolling there, who goes to work. */
  function atWork(p) { return !!(p._workAnchor && p._workAnchor.hires); }
  function handsMax(a) { return Math.min(a.cap | 0, CBZ.qScale ? Math.round(CBZ.qScale(3, 6)) : 4); }
  function standsClear(x, z) {
    if (CBZ.citySpawnBlocked && CBZ.citySpawnBlocked(x, z, 1, true)) return false;
    var L = CBZ.colliders || [];
    for (var i = 0; i < L.length; i++) { var c = L[i]; if (c && x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5 && !(c.y1 < 0.3) && !(c.y0 > 1.8)) return false; }
    return true;
  }
  function manPlaces(dt, v) {
    var px = v.x, pz = v.z;
    // (you were set down here a moment ago: the place has its people before you have looked round)
    if (v.lastX !== null && Math.abs(px - v.lastX) + Math.abs(pz - v.lastZ) > 40) { v.cutT = 1; v.hireCD = 0; }
    v.lastX = px; v.lastZ = pz; v.cutT = Math.max(0, v.cutT - dt);
    if ((v.hireCD -= dt) > 0) return;
    v.hireCD = v.cutT > 0 ? 0.05 : 0.5;
    var L = CBZ.cityWorkAnchors || [], reach = ringOut(), best = null, bd = reach * reach;
    for (var i = 0; i < L.length; i++) {
      var a = L[i]; if (!a.hires) continue;
      if (a.wait > 0) { if (v === views[0]) a.wait -= 0.5; continue; }
      if (!a.role || a.occupants.length >= handsMax(a) || !onShift(a.role)) continue;
      var dx = a.x - px, dz = a.z - pz, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = a; }
    }
    if (best) man(best, v);
  }
  function man(a, v) {
    var at = null, k, n = a.spots.length, o = a.occupants.length, i, p;
    for (k = 0; k < n && !at; k++) {
      var s = a.spots[(o + k) % n], taken = false;
      for (i = 0; i < o; i++) { p = a.occupants[i]; if (p && p.pos && (p.pos.x - s.x) * (p.pos.x - s.x) + (p.pos.z - s.z) * (p.pos.z - s.z) < 4) taken = true; }
      if (!taken && (v.cutT > 0 || transitionSafe(s.x, s.z))) at = { x: s.x, z: s.z, spot: (o + k) % n };
    }
    var full = about(v.x, v.z) >= REGION_CAP() + 2;
    if (at && full) {                                    // one of the strollers nobody can see makes room
      for (i = 0; i < mine.length; i++) { p = mine[i]; if (!hasAnchorJob(p) && !busy(p) && (views.length < 2 || within(p, v.x, v.z, despawnRad())) && leaveSafe(p.pos.x, p.pos.z)) { despawn(p); mine.splice(i, 1); full = false; break; } }
    }
    if (at && !full) { hire(a, at.x, at.z, null, at.spot, v.cutT <= 0); return; }
    // one of the people about goes to work
    if (a.dress) {
      var who = null, wd = 120 * 120;
      for (i = 0; i < mine.length; i++) { p = mine[i]; if (p._regionBiome !== a.biome || p._workAnchor || p.armed || busy(p)) continue; var dx = p.pos.x - a.x, dz = p.pos.z - a.z, d = dx * dx + dz * dz; if (d < wd) { wd = d; who = p; } }
      if (who) { who.job = a.role; if (sendToWork(who, a, a.home ? [{ x: a.home.x, z: a.home.z }] : null, -1)) return; }
    }
    if (full || !a.home) return;
    // somebody walks in: from the gate, or from up the road that comes to it
    var hx = a.home.x - a.x, hz = a.home.z - a.z, hl = Math.hypot(hx, hz) || 1;
    for (k = 0; k <= 12; k++) { var x = a.home.x + hx / hl * k * 6, z = a.home.z + hz / hl * k * 6; if (transitionSafe(x, z) && standsClear(x, z)) { hire(a, x, z, k ? [{ x: a.home.x, z: a.home.z }] : null, -1, v.cutT <= 0); return; } }
  }
  function busy(p) { return !!(p.dead || p.rage || p.controlled || p.inCar || p.surrender || p.ko > 0 || p.alarmed > 0 || p.npcWanted > 0 || p._customer || p.state === "fight" || p.state === "flee" || p.state === "confront"); }

  // ---- despawn one of OUR peds cleanly (mirrors clearCityPeds disposal) -----
  function despawn(ped) {
    // (his slot at his work goes back with him: kept, a place you had been to once was full for good)
    if (ped._workAnchor && CBZ.cityReleaseWorkAnchor) { try { CBZ.cityReleaseWorkAnchor(ped); } catch (e) {} }
    try {
      if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
      if (ped.group && ped.group.traverse) {
        ped.group.traverse(function (o) {
          if (o.isSprite) return;     // shared sprite geometry singleton — never dispose
          if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
          if (o.material) {
            var m = o.material;
            if (Array.isArray(m)) { for (var i = 0; i < m.length; i++) { var x = m[i]; if (x && !x._shared && x.dispose) try { x.dispose(); } catch (e) {} } }
            else if (!m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
          }
        });
      }
    } catch (e) {}
    // remove from the global ped roster
    if (CBZ.cityPeds) {
      var gi = CBZ.cityPeds.indexOf(ped);
      if (gi >= 0) CBZ.cityPeds.splice(gi, 1);
    }
  }

  // prune from `mine` any ped that died, got removed elsewhere, or is no longer
  // ours (defensive). Returns nothing; mutates `mine`.
  function reconcile() {
    var peds = CBZ.cityPeds;
    for (var i = mine.length - 1; i >= 0; i--) {
      var p = mine[i];
      var stillIn = peds && peds.indexOf(p) >= 0;
      if (!p || p.dead || !stillIn || !p._regionLife) {
        // it died or someone else removed it — let the normal death/corpse
        // pipeline own dead bodies; we just stop tracking them.
        mine.splice(i, 1);
      }
    }
  }

  // ============================================================
  //  THE STREAMING LOOP
  // ============================================================
  var strolled = [];
  // one player's surroundings: the places that hire, then the land he is on
  function serve(A, v, dt) {
    var px = v.x, pz = v.z;
    // the places that hire, whatever land he stands on
    manPlaces(dt, v);

    // Which new region is he in / near? (skip mainland 'city'.)
    var reg = CBZ.cityAnyRegion(A, px, pz, 0);
    // not on a new landmass, but maybe near one's edge (crowd.js asks the same)
    if (!reg) reg = CBZ.cityNearestRegion ? CBZ.cityNearestRegion(A, px, pz, activeRad()) : null;
    if (!reg || !reg.biome) return;
    if (reg.walked) return;               // (a town with streets of its own: city/streetlife.js has its people on them)
    var biome = reg.biome;
    var budget = BIOME_BUDGET[biome];
    if (!budget) return;                  // 'city' or unknown: leave it alone
    // table = RELATIVE mix; scale by day/night AND the LIVE quality tier at read time
    budget = Math.max(1, Math.round(budget * dayNightMul(biome) * (CBZ.qScale ? CBZ.qScale(0.5, 2) : 1)));
    budget = Math.min(budget, REGION_CAP());

    // STROLL: a believable new wander goal on a timer, for those without a work
    // anchor only: whoever has one is owned by the aigoals brain, and a random
    // goal would keep him from ever reaching his field or gate.
    if (strolled.indexOf(reg) < 0) {
      strolled.push(reg);
      for (var s = 0; s < mine.length; s++) {
        var mp = mine[s];
        if (hasAnchorJob(mp) || busy(mp)) continue;
        // (each is counted down once a step, by the land he is on; with one player, by his)
        var here = !CBZ.cityRegionHit || CBZ.cityRegionHit(reg, mp.pos.x, mp.pos.z, 0);
        if (!here && views.length > 1) continue;
        mp._strollT -= dt;
        if (mp._strollT <= 0) {
          mp._strollT = STROLL_RETARGET * (0.6 + Math.random() * 0.9);
          if (here && CBZ.cityRegionHit) strollGoal(mp, reg);
        }
      }
    }

    // SPAWN: throttle, then top up toward the biome budget (and cap).
    v.spawnCD -= dt;
    if (v.spawnCD <= 0 && countInRegion(reg, v) < budget && about(px, pz) < REGION_CAP()) {
      v.spawnCD = spawnOne(reg, biome, px, pz) ? SPAWN_COOLDOWN : SPAWN_COOLDOWN * 0.5;   // (no place found: again sooner)
    }
  }
  CBZ.onUpdate(62, function (dt) {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    var g = CBZ.game; if (!g || g.mode !== "city") { if (mine.length) clearAll(); return; }
    var P = CBZ.player; if (!P || !P.pos) return;
    var A = CBZ.city && CBZ.city.arena; if (!A || !A.regions || !A.regions.length) return;
    if (!CBZ.cityAnyRegion || !CBZ.cityBiomeAt) return;
    if (typeof dt !== "number" || dt <= 0 || dt > 0.5) dt = 0.016;  // sane clamp

    try {
      reconcile();
      look();

      // 1) DESPAWN ring: recycle our peds that drifted far behind everybody.
      var dr = despawnRad();
      for (var i = mine.length - 1; i >= 0; i--) {
        var p = mine[i], near = false;
        for (var j = 0; j < views.length && !near; j++) near = within(p, views[j].x, views[j].z, dr);
        // a body you shot (down, or a corpse the morgue still holds) is not
        // "drifted": CBZ.bodyMayLeave keeps it where it lies
        if (!near && leaveSafe(p.pos.x, p.pos.z) && (!CBZ.bodyMayLeave || CBZ.bodyMayLeave(p))) {
          despawn(p);
          mine.splice(i, 1);
        }
      }
      strolled.length = 0;
      for (var k = 0; k < views.length; k++) serve(A, views[k], dt);
    } catch (e) {
      // never let ambient streaming break the frame
      if (CBZ._regionLifeWarned !== true) { CBZ._regionLifeWarned = true; try { console.warn("[regionlife]", e); } catch (e2) {} }
    }
  });

  // count OUR peds currently standing inside the active region (about him, if there are others)
  function countInRegion(reg, v) {
    var n = 0, r = despawnRad();
    for (var i = 0; i < mine.length; i++) {
      var p = mine[i];
      if (views.length > 1 && !within(p, v.x, v.z, r)) continue;
      if (atWork(p)) continue;               // (the hands at a works are not the street's people)
      if (CBZ.cityRegionHit && CBZ.cityRegionHit(reg, p.pos.x, p.pos.z, 0)) n++;
    }
    return n;
  }

  // (nearestRegionWithin promoted to the shared CBZ.cityNearestRegion in
  //  worldmap.js — used here and by crowd.js's biome bubble.)

  // clear ALL of ours (mode exit / cleanup)
  function clearAll() {
    for (var i = mine.length - 1; i >= 0; i--) despawn(mine[i]);
    mine.length = 0;
  }
  // if the city is rebuilt / peds cleared elsewhere, drop our stale refs.
  CBZ.regionLifeReset = function () { mine.length = 0; stands.clear(); };
})();

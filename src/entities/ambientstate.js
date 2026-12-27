/* ============================================================
   entities/ambientstate.js: THE MEN OF HOUSING UNIT B, as numbers.

   One row each in typed arrays (CBZ.ambient): who he is, what he carries, what
   he holds against you, where he is and what he is doing. systems/unitb.js
   decides his day; entities/crowd.js walks him and gives the near ones bodies.
============================================================ */
(function () {
  "use strict";
  if (!window.CBZ) return;
  /* BUILT WITH THE PRISON, like entities/crowd.js under it. This file used to
     run while the page parsed, before there was a wing to count: prisonBeds()
     did not exist yet, the subtraction below never happened, and the typed 140
     won every time. 258 men were modelled for 120 bunks (measured 2026-12-27),
     and the 140 were strewn over corridors no door would let them out of. */
  (window.CBZ.definePrison || function (n, f) { f(); })("entities/ambientstate.js", function () {
  const CBZ = window.CBZ;

  /* HOW MANY is what the beds leave over (world/cellblock.js prisonBeds: one
     man to a mattress): every rack in the prison, less the named cast already on
     the floor, less one resident for each cell that has one, less you. The
     wing's seventy two are full of those, so what is left is Unit B's forty
     eight (world/corridors.js). Add a bunk and a man comes with it; nothing is
     typed. An EXPLICIT CBZ.MASS_CROWD (a tool setting it before config.js)
     still wins: somebody overruling the arithmetic is a decision. */
  const explicitPop = !!CBZ.MASS_CROWD_EXPLICIT;   // stamped by config.js
  const wing = CBZ.prisonBeds ? CBZ.prisonBeds() : null;
  const UB = CBZ.prisonUnitB || null;      // (world/corridors.js, built before this)
  let total = explicitPop ? CBZ.MASS_CROWD | 0 : 0;
  if (wing && !explicitPop) {
    // one man to an occupied cell; an empty one, and yours, are nobody's here
    const cb = CBZ.cellblock && CBZ.cellblock.cells;
    let residents = 0;
    if (cb && cb.length) { for (const c of cb) if (c && !c.vacant && !c.owner) residents++; } else residents = wing.cells;
    const left = wing.houses - ((CBZ.npcs ? CBZ.npcs.length : 0) + residents + 1);
    let racks = 0;
    for (const s of CBZ.prisonHousingStacks || []) if (s && s._housingUnit === "B" && s.bunk) racks += s.bunk.topBunk ? 2 : 1;
    total = Math.min(left, racks);
  }
  total = Math.max(0, total);
  CBZ.prisonPopulationAudit = function () {
    const w = CBZ.prisonBeds ? CBZ.prisonBeds() : { beds: 0, houses: 0, cells: 0 };
    const rigs = (CBZ.npcs || []).filter(function (n) { return n && !n._crowd && !n.dead && !n.escaped; }).length;   // (a row's rig is the row)
    const live = rigs + total;
    return { beds: w.beds, cells: w.cells, houses: w.houses, occupancyRule: w.occupancy,
      rigs: rigs, ambient: total, live: live, guards: (CBZ.guards || []).length,
      occupancy: w.beds ? +(live / w.beds).toFixed(2) : 0,
      derived: !!wing && !explicitPop, explicit: explicitPop };
  };
  /* 0 the unit (its aisle), 1 the recreation yard, 2 the way between them. A
     row is in one of the first two, or on a trip down the third. */
  const ZONES = [
    UB ? { x0: UB.x0 + 3.0, x1: UB.x1 - 3.0, z0: UB.z0 + 1.6, z1: UB.z1 - 1.6 } : { x0: -41, x1: -30, z0: -106.4, z1: -78.1 },
    { x0: -110.5, x1: -47.2, z0: -98.6, z1: -13.2 },
    { x0: -73.5, x1: -33.2, z0: -106.4, z1: 24.2 },
  ];
  const SKIN = [
    0xffe0c4, 0xf6cdaa, 0xf0c39a,   // pale
    0xe6b98e, 0xd8a177, 0xc99a6a,   // tan
    0xb5825a, 0xa8744a, 0x8a5a3a,   // brown
    0x6f4a30, 0x573b26,             // dark
  ];
  const HAIR = [0x2a2018, 0x4a3526, 0x121315, 0xb9b1a6, 0x7a4a2e, 0x222222, 0xdedede, 0x3a1f12];
  // what is in his pockets, under the names systems/economy.js knows them by
  const ITEM_NAMES = [null, "Gold Chain", "Luxury Watch", "Gold Tooth", "Cash Roll", "Shiv", "Brass Knuckles", "Pruno Hooch", "Lighter", "Stolen Wallet"];
  const FIRST = ["Vince", "Mack", "Tank", "Slim", "Rico", "Bones", "Duke", "Cole", "Knox", "Ray",
    "Gus", "Moe", "Dex", "Hank", "Lou", "Sal", "Tre", "Cyrus", "Web", "Jet",
    "Boon", "Cash", "Gunner", "Hex", "Ozzy", "Pike", "Roscoe", "Snake", "Vic", "Wolf"];
  const LAST = ["the Knife", "Two-Time", "Knuckles", "the Wall", "Switchblade", "Sr.", "the Rat", "Goldtooth",
    "the Ghost", "Sticks", "the Bull", "Lefty", "the Snake", "Iron", "the Greek", "Dimes", "the Saint", "Razor"];

  const f32 = () => new Float32Array(total), u8 = () => new Uint8Array(total), u32 = () => new Uint32Array(total);
  const S = {
    total: total, zones: ZONES, clock: 0,
    // where he is, where he was a step ago, where he is going
    posX: f32(), posZ: f32(), prevX: f32(), prevZ: f32(), velX: f32(), velZ: f32(), goalX: f32(), goalZ: f32(),
    heading: f32(), phase: f32(), speed: f32(), zone: u8(),
    // who he is
    faction: new Int8Array(total), nerve: u8(), greed: u8(), reactivity: u8(), skin: u32(), hair: u32(), item: u8(), cigs: u8(),
    // what has been done to him
    grudge: u8(), panic: f32(), downT: f32(), contactCD: f32(), avoidX: f32(), avoidZ: f32(), brainT: f32(), dead: u8(),
    // what he is doing (ACTIVITY), with whom, for how much longer
    activity: u8(), activityT: f32(), partner: new Int32Array(total), strikeT: f32(),
    // 1 = lying in his own bunk; the furniture has his body
    parked: u8(), posed: u8(),
    // the walk between the unit and the yard: 0 none, 1 out, 2 back; how far along (m)
    trip: u8(), wayS: f32(),
    explicit: u8(),                                        // 1 = entities/crowd.js is stepping him, body and all
    ACTIVITY: Object.freeze({ WALK: 0, STAND: 1, SOCIAL: 2, ACTION: 3, FIGHT: 4, FLEE: 5 }),
  };
  const rng = u32();
  function rnd(id) {
    let x = rng[id] || ((0x9e3779b9 ^ (id * 2654435761)) >>> 0);
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    rng[id] = x >>> 0;
    return (x >>> 0) / 4294967296;
  }
  // a few cigs always, and a greed-weighted chance of something worth taking
  function pockets(id) {
    S.cigs[id] = 1 + ((rnd(id) * 6) | 0);
    const roll = rnd(id), gw = S.greed[id] / 100;
    S.item[id] =
      roll < 0.030 + gw * 0.04 ? 1 :          // chain
      roll < 0.060 + gw * 0.03 ? 2 :          // watch
      roll < 0.090 ? 3 :                      // tooth
      roll < 0.150 + gw * 0.05 ? 4 :          // cash
      roll < 0.300 ? 5 :                      // shiv
      roll < 0.360 ? 6 :                      // knuckles
      roll < 0.520 ? (rnd(id) < 0.5 ? 7 : 8) : // pruno, lighter
      roll < 0.600 ? 9 : 0;                   // wallet
  }
  function pointClear(x, z, pad) {
    const cols = CBZ.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return false;
    }
    return true;
  }
  // somewhere to stand in that room
  S.randomPoint = function (id, zoneId, out) {
    const z = ZONES[zoneId];
    for (let i = 0; i < 10; i++) {
      out.x = z.x0 + rnd(id) * (z.x1 - z.x0); out.z = z.z0 + rnd(id) * (z.z1 - z.z0);
      if (pointClear(out.x, out.z, 0.52)) return out;
    }
    out.x = (z.x0 + z.x1) * 0.5; out.z = (z.z0 + z.z1) * 0.5;
    return out;
  };
  // put him down somewhere, at rest, with nothing on his mind
  S.place = function (id, zone, x, z, heading) {
    S.zone[id] = zone; S.parked[id] = 0; S.trip[id] = 0;
    S.posX[id] = S.prevX[id] = S.goalX[id] = x; S.posZ[id] = S.prevZ[id] = S.goalZ[id] = z;
    if (heading != null) S.heading[id] = heading;
    S.velX[id] = S.velZ[id] = S.avoidX[id] = S.avoidZ[id] = 0;
    S.activity[id] = 1; S.activityT[id] = 0; S.partner[id] = -1; S.strikeT[id] = 0;
  };
  const pt = { x: 0, z: 0 };
  for (let id = 0; id < total; id++) {
    rng[id] = (0x39d7f21 ^ Math.imul(id + 1, 2654435761)) >>> 0;
    rnd(id);
    S.speed[id] = 1.05 + rnd(id) * 0.5;
    S.faction[id] = rnd(id) < 0.46 ? -1 : (rnd(id) < 0.5 ? 0 : 1);
    S.nerve[id] = (rnd(id) * 101) | 0; S.greed[id] = (rnd(id) * 101) | 0; S.reactivity[id] = (rnd(id) * 256) | 0;
    S.skin[id] = SKIN[(rnd(id) * SKIN.length) | 0]; S.hair[id] = HAIR[(rnd(id) * HAIR.length) | 0];
    pockets(id);
    S.randomPoint(id, 0, pt); S.place(id, 0, pt.x, pt.z, 0);   // (systems/unitb.js puts him where his day has got to)
  }
  S.rnd = rnd;
  S.itemName = function (id) { return ITEM_NAMES[S.item[id]] || null; };
  // off his number, so a man you met is the same man tomorrow
  S.nameOf = function (id) { return FIRST[(id * 2654435761 >>> 0) % FIRST.length] + " " + LAST[(id * 40503 >>> 0) % LAST.length]; };
  S.idHash = function (id, salt) { return CBZ.hashN(id | 0, salt | 0) / 4294967296; };   // [0,1), his alone
  // a new run: the killed are back, and every pocket is dealt again
  S.respawnAll = function () {
    for (let id = 0; id < total; id++) {
      S.dead[id] = S.grudge[id] = S.downT[id] = S.contactCD[id] = S.panic[id] = 0;
      S.activity[id] = S.activityT[id] = S.strikeT[id] = 0; S.partner[id] = -1;
      S.parked[id] = S.trip[id] = S.posed[id] = 0;
      pockets(id);
    }
  };
  CBZ.ambient = S;
  });
})();

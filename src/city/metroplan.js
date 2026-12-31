/* ============================================================
   city/metroplan.js — THE URBAN PLAN. What a real city IS, as data.

   OWNER (2026-09-29): "making the Gang Life cities realistically large. Some
   absolutely massive cities could be made. Realistically sized cities, not
   just one mass of tall buildings."

   MEASURED BEFORE THIS FILE: the Gang City downtown is 330 m across (36 lots,
   one building each), every mini-city and capital is a 3x4 to 4x4 grid of
   ~240 m with a clump of 11-36 storey towers in the middle, and 232 of the
   world's 328 buildings are one storey. There was no city anywhere with a
   structure: no suburbs, no midrise ring, no industry, no rail, no river
   town, nothing that falls off from a centre. A real metro is kilometres
   across and most of it is NOT towers.

   This file is the PLANNER, and only the planner: pure data, no THREE, no
   CBZ state, no rng stream (it runs in node for the checks in
   tools/metro-plan-check.mjs). city/metro.js places cities with it and
   builds what it returns. One plan, one set of numbers, used by the
   renderer, the physics floor, the colliders, the map and the audit.

   THE STRUCTURE (field -> structure -> detail):
     1. LAND VALUE. A field, not a bullseye: the CBD peak, a MIDTOWN
        secondary centre, suburban MALL NODES at big arterial junctions,
        a river-front premium, low-frequency noise. Height and density
        follow it; nothing else decides how tall anything is.
     2. URBAN ENVELOPE. A noise-warped ellipse. Inside: city. Past it:
        exurb (big lots, farms). Past that: fields.
     3. ARTERIALS every A metres (400 in a metro: the half-mile grid of an
        American city at game scale) — the only streets that carry through
        traffic, registered as real road records. Beyond the envelope only
        every second one continues, as a country road.
     4. SUPERBLOCKS between arterials, each ZONED from the fields:
          cbd       towers on a 100 m grid, 25..coreStoreys
          midtown   office/residential 8-30 storeys, perimeter blocks
          inner     4-9 storey apartment perimeter blocks, shops on corners
          rows      2-4 storey rowhouse terraces on long blocks
          suburb    houses on CURVING streets, loops and cul-de-sacs, a
                    strip mall at the node corners
          exurb     big lots on the country road, farmsteads
          farm      fields
          industrial warehouses, yards, tanks along the rail and the river
          park / campus / stadium / mall / station — the landmarks
     5. A RIVER through the city (bridges where the arterials cross, a
        riverside park strip), a RAIL line (level crossings, a central
        station, a freight yard), and the EXISTING FREEWAYS read from the
        highway table (overpasses, diamond interchanges).
     5b. THE FORM (owner, 2026-11: "perfect rectangles of one grid"): the
        city stops where the envelope and the site's own bounds say, with
        a ragged fringe (void, exurb, half-built edge superblocks, houses
        thinning out on a ground-scale ripple); a skewed sector or two
        whose streets run on one turned grid meeting the arterials; dropped
        local streets, neighbourhood greens, a riverfront park on the bank;
        and THE FREEWAY BUFFER (fwEdge): no home within FREEWAY_BUF of a
        deck edge, the strip given to big boxes, sheds and embankment.
     6. DISTRICTS: connected superblocks of one class, named, and given ONE
        fixed look each — the same "one style per district" rule the
        downtown's street identity table follows (buildings.js STREET_STYLE).

   DETERMINISM: every choice is a hash of (seed, position, salt). No
   Math.random, no shared stream. A seed makes the same city byte for byte.

   Exposes CBZ.metroPlan(spec) / CBZ.metroPlanStats(plan) /
   CBZ.metroPlanAudit(plan) in the browser; module.exports in node.
============================================================ */
(function (G) {
  "use strict";

  // ---------------------------------------------------------------------
  //  HASHING (squirrel3-style, seeded) — position hashes and value noise
  // ---------------------------------------------------------------------
  function sq(n, seed) {
    let m = (Math.imul(n | 0, 0xB5297A4D) + (seed | 0)) | 0;
    m ^= m >>> 8; m = (m + 0x68E31DA4) | 0; m ^= m << 8;
    m = Math.imul(m, 0x1B56C4E9); return m ^ (m >>> 8);
  }
  function h01(seed, x, z, salt) {
    const h = sq(salt | 0, sq(Math.round(z * 4) | 0, sq(Math.round(x * 4) | 0, seed | 0)));
    return (h >>> 0) / 4294967296;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function vnoise(seed, x, z, cell, salt) {
    const gx = x / cell, gz = z / cell, ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = smooth(gx - ix), fz = smooth(gz - iz);
    const a = h01(seed, ix, iz, salt), b = h01(seed, ix + 1, iz, salt);
    const c = h01(seed, ix, iz + 1, salt), d = h01(seed, ix + 1, iz + 1, salt);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fz;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* THE FRONT STRIP. OWNER: "facades, many spill onto streets."
     A street wall built ON the footway's back edge (the tower podiums, the
     midtown slabs, the walk-up perimeter blocks: every parcel was cut to
     block - sw and the wall stood on its edge) leaves its facade nowhere to
     go but the footway: city/metro_fabric.js dresses every metro building
     with the facade kit's real relief, piers, sills, cornices, door cases
     and plinths, up to KIT_REACH past the wall, and all of it stood on the
     pavement (tools/facade-reach-check.mjs: 2,577 buildings, up to 1.2 m).
     So a building owns the strip in front of its wall: every street wall
     stands FRONTAGE behind the footway, and metro_fabric's KIT_REACH IS this
     number (it reads it from here), so the deepest relief the fabric keeps
     ends exactly on the building's own land. A terrace already stands
     behind a 1.5 m front step and a house behind its yard. */
  const FRONTAGE = 1.2;
  // the service alley down the middle of a terrace block (rowBlock)
  const ROW_ALLEY = 3.6;
  // no home's wall nearer a freeway carriageway edge than this (see fwEdge)
  const FREEWAY_BUF = 70;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function r2(v) { return Math.round(v * 100) / 100; }

  /* A CAR PARK'S LAYOUT, one rule for the planner (its island trees) and
     city/metro_ground.js (its stalls, islands and walk). Layout sweep,
     2026-12: a big lot was 20,000 m2 of identical stall rows, no tree, no
     kerb, no way to walk to the doors. Now: double rows of 5.4 m stalls
     on 7.4 m aisles; on a big lot every pair of rows is backed by a 2.6 m
     planted island (kerbed, a tree every ~12 m), and a 3.2 m paved walk
     runs across the whole lot at its middle, to the building's doors.
     -> { alongX, L0, L1, bands: [[s0, s1]..], islands: [[s0, s1]..], walk: [l0, l1] | null } */
  const LOT_ISLAND = 2.6;
  function lotLayout(x0, x1, z0, z1) {
    const alongX = (x1 - x0) >= (z1 - z0);
    const L0 = alongX ? x0 : z0, L1 = alongX ? x1 : z1, S0 = alongX ? z0 : x0, S1 = alongX ? z1 : x1;
    const big = S1 - S0 >= 55 && L1 - L0 >= 60;
    const bands = [], islands = [];
    let s = S0 + 0.8;
    while (s + 18.2 <= S1 - 0.5) {
      bands.push([s, s + 5.4]); bands.push([s + 12.8, s + 18.2]);
      if (big && s + 18.2 + LOT_ISLAND + 18.2 <= S1 - 0.5) { islands.push([s + 18.2 + 0.2, s + 18.2 + LOT_ISLAND - 0.2]); s += 18.2 + LOT_ISLAND; }
      else s += 18.2 + 0.4;
    }
    const lm = (L0 + L1) / 2;
    return { alongX: alongX, L0: L0, L1: L1, S0: S0, S1: S1, bands: bands, islands: islands, walk: big ? [lm - 1.6, lm + 1.6] : null };
  }

  // ---------------------------------------------------------------------
  //  TIERS — the numbers that make a metro a metro and a town a town
  // ---------------------------------------------------------------------
  const TIERS = {
    metro: { A: 400, artW: 22, locW: 12, colW: 14, rurW: 9, pitch: 100, core: 72, lanes: 2, riverHalf: 62 },
    city:  { A: 340, artW: 20, locW: 11, colW: 13, rurW: 9, pitch: 85,  core: 34, lanes: 2, riverHalf: 58 },
    town:  { A: 280, artW: 16, locW: 10, colW: 12, rurW: 8, pitch: 70,  core: 9,  lanes: 1, riverHalf: 58 },
  };

  // ---------------------------------------------------------------------
  //  DISTRICT LOOKS — one fixed style per district (the downtown's street
  //  identity law, buildings.js STREET_STYLE). `grammar` names the facade
  //  kit family this look is read from; the metro fabric shader
  //  (city/metro_fabric.js) renders each family procedurally.
  // ---------------------------------------------------------------------
  const LOOKS = {
    cbd: [
      { id: "glass-blue",  grammar: "intl",     walls: [0x5d7f99, 0x6f8fa6], glass: 0x3f6a86 },
      { id: "glass-green", grammar: "hightech", walls: [0x6d8a86, 0x5b7a78], glass: 0x3f6f6a },
      { id: "deco-stone",  grammar: "artdeco",  walls: [0xcdbf9f, 0xb9ab8d], glass: 0x3d4f5c },
    ],
    midtown: [
      { id: "mid-glass",   grammar: "intl",     walls: [0x8e9ba3, 0x7b8a93], glass: 0x46657a },
      { id: "mid-stone",   grammar: "stone",    walls: [0xc8b89a, 0xb5a585], glass: 0x3b4b57 },
      { id: "mid-deco",    grammar: "artdeco",  walls: [0xd2c3a3, 0xbfae8e], glass: 0x3c4c58 },
    ],
    inner: [
      { id: "walkup-brick", grammar: "brick",   walls: [0x8a3b26, 0x7a3524], glass: 0x2f3a44 },
      { id: "walkup-buff",  grammar: "stone",   walls: [0xbfa67f, 0xae966f], glass: 0x2f3a44 },
      { id: "block-concrete", grammar: "brutalist", walls: [0x8f8b84, 0x807c75], glass: 0x2c353e },
    ],
    rows: [
      { id: "row-brick",   grammar: "brickhouse", walls: [0x93452d, 0x7f3b27, 0xa0523a], glass: 0x2a333b },
      { id: "row-brown",   grammar: "brickhouse", walls: [0x6b4535, 0x5d3b2e, 0x7a5040], glass: 0x2a333b },
      { id: "row-painted", grammar: "victorian",  walls: [0xb8c7c9, 0xd9c9a3, 0xa9b89a, 0xc9a9a0], glass: 0x2a333b },
    ],
    suburb: [
      { id: "house-craftsman", grammar: "queenanne", walls: [0x7d8a6a, 0x8a7a5c, 0x6f7f86, 0xa89a7a], roofs: [0x3d3a36, 0x4a3b30], glass: 0x2b3238 },
      { id: "house-ranch",     grammar: "ranch",     walls: [0xcfc2a6, 0xb9b3a4, 0xd6cbb2, 0xa9b4b8], roofs: [0x5a4e44, 0x3f3b38], glass: 0x2b3238 },
      { id: "house-colonial",  grammar: "victorian", walls: [0xe6e1d6, 0xd8d2c2, 0xb9c4c9, 0xcdb99a], roofs: [0x3a3a3c, 0x4b4038], glass: 0x2b3238 },
      { id: "house-stucco",    grammar: "spanish",   walls: [0xe3d3b3, 0xd9c09a, 0xcfb89c, 0xeadfc8], roofs: [0x9a5a3c, 0x8a4e34], glass: 0x2b3238 },
    ],
    industrial: [
      { id: "ware-metal",  grammar: "industrial", walls: [0x8c9296, 0x7d858a, 0x9a8f7c], glass: 0x40505a },
      { id: "mill-brick",  grammar: "brick",      walls: [0x7a3a28, 0x6c3526], glass: 0x33404a },
    ],
    civic: [{ id: "civic-stone", grammar: "greekrev", walls: [0xd8d0bf, 0xc9c0ad], glass: 0x3a4650 }],
    // the Detroit neighbourhoods (style "detroit"): the brick streets nearer
    // the centre, the painted frame houses further out
    hood: [
      { id: "hood-brick", grammar: "queenanne", walls: [0x8a4a34, 0x7a3f2c, 0x9a5a40, 0x6e3a2a], roofs: [0x3a3634, 0x4a3b30, 0x2f2d2b], glass: 0x2b3238 },
      { id: "hood-wood", grammar: "victorian", walls: [0xb9b3a4, 0xcfc2a6, 0x8a9a8c, 0xa9b4b8, 0xd8d2c2], roofs: [0x3d3a36, 0x4a4540, 0x55504a], glass: 0x2b3238 },
    ],
  };

  const NAME_POOL = {
    cbd: ["Downtown", "The Loop", "Financial District"],
    midtown: ["Midtown", "Uptown", "Market Square"],
    inner: ["Old Town", "Riverside", "Lincoln Park", "Mercer", "Northgate", "Hollis", "Union Hill", "Eastside", "Garfield"],
    rows: ["Brookside", "Kensington", "Fairmount", "Irving Park", "Greenpoint", "Harlan Heights", "Bay View", "Cobble Hill", "Ridgewood"],
    suburb: ["Cedar Hills", "Fairview", "Oak Grove", "Lakeview", "Maple Ridge", "Westfield", "Pine Valley", "Briarwood", "Sunnyvale", "Clearwater", "Elmhurst", "Glen Park", "Willow Creek", "Stonegate", "Aspen Hollow"],
    industrial: ["The Yards", "Mill District", "Portside", "Foundry Row", "Canal Works", "South Terminal"],
    exurb: ["Hunter's Ridge", "Pleasant Hill", "Meadowbrook", "Cold Spring"],
    farm: ["Blue Creek Farms", "Ashby Fields", "Linden Acres"],
    hood: ["Elmwood", "Maplewood", "Ashland Park", "Birch Hill", "Rosewood", "Parkside", "Hillcrest", "Woodlawn", "Kenwood", "Glenhurst",
      "Cedar Heights", "Ivy Park", "Beechwood", "Grandview", "Oakdale", "Holbrook", "Laurel Park", "Westmoor", "Fenwick", "Sherwood"],
  };

  // ---------------------------------------------------------------------
  //  RECT HELPERS
  // ---------------------------------------------------------------------
  function rectHit(r, x0, z0, x1, z1) {
    return !(x1 <= r.minX || x0 >= r.maxX || z1 <= r.minZ || z0 >= r.maxZ);
  }
  function inRect(r, x, z) { return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ; }
  function padRect(r, p) { return { minX: r.minX - p, maxX: r.maxX + p, minZ: r.minZ - p, maxZ: r.maxZ + p, name: r.name }; }

  // distance from point to segment (and the closest t)
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
    t = clamp(t, 0, 1);
    const qx = ax + dx * t, qz = az + dz * t;
    return Math.hypot(px - qx, pz - qz);
  }

  // =====================================================================
  //  THE PLANNER
  // =====================================================================
  function plan(spec) {
    const T0 = Date.now();
    const tier = TIERS[spec.tier] || TIERS.metro;
    // `seedKey` plans a city from another city's seed (a copy: city/metro.js
    // plans it in the source's frame, so every position hash is the source's)
    const seed = (spec.seed | 0) ^ hashStr(spec.seedKey || spec.id || "metro");
    // STYLE. "legacy" is the planner as it stood on 2026-09-29 (Kingsport's
    // plan the day the owner said "keep it as a communist place"): every line
    // below that is not under DET runs for it, unchanged. "detroit" is the
    // riverfront downtown, the radial avenues, the grid neighbourhoods of
    // houses and the auto-plant industry (see THE DETROIT PLAN below).
    const DET = spec.style === "detroit";
    const cx = spec.cx, cz = spec.cz;
    const A = spec.A || tier.A;
    const rx = spec.rx || 2000, rz = spec.rz || rx;
    const B = spec.bounds || { minX: cx - rx * 1.5, maxX: cx + rx * 1.5, minZ: cz - rz * 1.5, maxZ: cz + rz * 1.5 };
    const coreStoreys = spec.coreStoreys || tier.core;
    const obstacles = (spec.obstacles || []).map(function (o) { return padRect(o, o.pad != null ? o.pad : 14); });
    // A corridor arrives as {axis: the axis it RUNS along, at, a0, a1, half,
    // name}; inside the plan it speaks the street convention: `ax` is the
    // coordinate that is FIXED ('x' = a north-south line at x = at).
    const corridors = (spec.corridors || []).map(function (c) { return Object.assign({}, c, { ax: c.axis === "z" ? "x" : "z" }); });
    const cores = spec.cores || [];                     // existing downtowns to grow around: {minX..maxZ, name}
    // the world zoning field (city/zoning.js, via city/metro.js planSite):
    // { ceiling(x, z) | null, buffer(x, z, ext) } — see THE CEILING LAW and
    // THE FREEWAY FRONTAGE LAW below. Absent = the plan as it was.
    const ZN = spec.zoning || null;
    const ceilAt = ZN && ZN.ceiling ? ZN.ceiling : null;
    const P = {
      id: spec.id || "metro", name: spec.name || "Metro", tier: spec.tier || "metro", seed: seed,
      cx: cx, cz: cz, A: A, bounds: B, rx: rx, rz: rz,
      streets: [], junctions: [], blocks: [], pads: [], bldgs: [], parks: [], lots: [],
      trees: [], rail: [], stations: [], river: null, bridges: [], overpasses: [], interchanges: [],
      districts: [], landmarks: [], cells: [], xs: [], zs: [], obstacles: obstacles, corridors: corridors,
      walls: [], fields: [], parking: [], plazas: [], stats: null,
      style: spec.style || "legacy", uniform: !!spec.uniform, vacant: [], structs: null,
    };

    // ---------------------------------------------------------------
    // 0. FIELDS: envelope + land value (+ subcentres)
    // ---------------------------------------------------------------
    function envelope(x, z) {
      const dx = (x - cx) / rx, dz = (z - cz) / rz;
      const ang = Math.atan2(dz, dx);
      // a noise-warped radius: broad lobes and bays (2-3 per side), shorter
      // fingers where growth ran out along a road, and a ground-scale ripple,
      // so the edge of town is ragged at every scale and never a ruled line
      const warp = 1 + 0.24 * (vnoise(seed, Math.cos(ang) * 2.2 + 11, Math.sin(ang) * 2.2 + 7, 1, 31) - 0.5) * 2
                     + 0.12 * (vnoise(seed, Math.cos(ang) * 6 + 3, Math.sin(ang) * 6 + 5, 1, 33) - 0.5) * 2
                     + 0.09 * (vnoise(seed, x, z, 700, 32) - 0.5) * 2;
      return Math.hypot(dx, dz) / warp;
    }
    // secondary centres: MIDTOWN on the far side of the CBD from the river,
    // mall nodes ringing the suburbs. Chosen by hash, kept inside the bounds.
    const subs = [];
    (function pickSubcentres() {
      const n = spec.tier === "town" ? 0 : 1;
      for (let k = 0; k < n; k++) {
        let best = null, bs = -1;
        for (let a = 0; a < 16; a++) {
          const th = (a / 16) * Math.PI * 2 + h01(seed, k, a, 41) * 0.2;
          const d = 0.42;
          const x = cx + Math.cos(th) * rx * d, z = cz + Math.sin(th) * rz * d;
          if (!inRect(B, x, z)) continue;
          let blocked = false;
          for (const o of obstacles) if (inRect(padRect(o, 200), x, z)) blocked = true;
          if (blocked) continue;
          const s = h01(seed, a, k, 43) + (spec.midtownBearing != null ? Math.cos(th - spec.midtownBearing) : 0);
          if (s > bs) { bs = s; best = { x: x, z: z }; }
        }
        if (best) subs.push({ x: best.x, z: best.z, w: 0.66, s: Math.min(rx, rz) * 0.2, kind: "midtown" });
      }
    })();
    function landValue(x, z) {
      const e = envelope(x, z);
      // ONE curve in metres from the centre (warped by the envelope, so the
      // core has lobes like the rest of the city): the CBD holds ~420 m, the
      // inner ring runs to ~1 km, rowhouses to ~1.4 km, then the suburbs (at
      // the metro's 1.9 km mean radius; a smaller city scales the same curve).
      let v = Math.exp(-1.84 * Math.pow(e, 1.4));
      for (const s of subs) {
        const d = Math.hypot(x - s.x, z - s.z) / s.s;
        v = Math.max(v, s.w * Math.exp(-d * d) + clamp(1 - e, 0, 1) * 0.2);
      }
      // existing downtowns this plan grows around carry the value they already have
      for (const c of cores) {
        const ccx = (c.minX + c.maxX) / 2, ccz = (c.minZ + c.maxZ) / 2;
        const rr = Math.max(c.maxX - c.minX, c.maxZ - c.minZ) * 0.5;
        const d = Math.max(0, Math.hypot(x - ccx, z - ccz) - rr) / Math.max(250, rr * 1.4);
        v = Math.max(v, 0.62 * Math.exp(-d * d));
      }
      if (P.river) {
        const rd = riverDist(x, z);
        if (rd < 300) v += 0.07 * (1 - rd / 300);
      }
      v += (vnoise(seed, x, z, 520, 51) - 0.5) * 0.12;
      return clamp(v, 0, 1);
    }
    P.landValue = landValue; P.envelope = envelope; P.subcentres = subs;
    // THE SKEWED SECTORS: one or two wedges of the outer city whose
    // neighbourhood streets run on a grid turned 14-32 degrees off the
    // arterials (spec.skew: false to keep one survey everywhere)
    const rotSectors = [];
    if (DET && spec.skew !== false) {
      const n = 1 + (h01(seed, 5, 1, 44) < 0.6 ? 1 : 0);
      const b0 = h01(seed, 5, 2, 45) * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const deg = (h01(seed, k, 3, 46) < 0.5 ? -1 : 1) * lerp(14, 32, h01(seed, k, 4, 47));
        const sp = lerp(80, 96, h01(seed, k, 5, 48));
        rotSectors.push({ b: b0 + k * Math.PI * lerp(0.8, 1.2, h01(seed, k, 6, 49)), w: lerp(0.55, 0.8, h01(seed, k, 7, 50)),
          th: deg * Math.PI / 180, sp: sp, cross: sp * lerp(2.6, 3.6, h01(seed, k, 8, 52)), ph: h01(seed, k, 9, 53) * sp, ph2: h01(seed, k, 10, 54) * sp * 3 });
      }
    }
    // HOW FAR OUT a point is, for where the city stops: the envelope, and
    // the plan's own bounds (a site is cut to the land it has, and a city
    // that ran right up to that cut would end on a ruled line)
    function edgeE(x, z) {
      const dB = Math.min(x - B.minX, B.maxX - x, z - B.minZ, B.maxZ - z);
      // (a borough or a ring grown round a core keeps its cut: its bounds are
      // the land between the core and its neighbours, already irregular)
      return spec.tier === "metro" ? Math.max(envelope(x, z), 1.3 - dB / 650) : envelope(x, z);
    }
    P.edgeE = edgeE;
    function rotSectorAt(x, z) {
      if (!rotSectors.length || envelope(x, z) < 0.42) return null;
      const a = Math.atan2(z - cz, x - cx);
      for (const s of rotSectors) { let d = a - s.b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < s.w) return s; }
      return null;
    }
    // the infinite line o + t d clipped to a rect (Liang-Barsky), or null
    function clipLine(ox, oz, dx, dz, x0, z0, x1, z1) {
      let t0 = -1e9, t1 = 1e9;
      const p = [-dx, dx, -dz, dz], q = [ox - x0, x1 - ox, oz - z0, z1 - oz];
      for (let i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-9) { if (q[i] < 0) return null; continue; }
        const t = q[i] / p[i];
        if (p[i] < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      }
      if (t0 >= t1) return null;
      return [{ x: ox + dx * t0, z: oz + dz * t0 }, { x: ox + dx * t1, z: oz + dz * t1 }];
    }

    // ---------------------------------------------------------------
    // 1. ARTERIAL LINES — the grid, centred so the CBD is a superblock
    // ---------------------------------------------------------------
    const xs = [], zs = [];
    {
      const x0 = cx - A / 2, z0 = cz - A / 2;
      for (let k = Math.floor((B.minX - x0) / A); x0 + k * A <= B.maxX; k++) { const x = x0 + k * A; if (x >= B.minX + 30 && x <= B.maxX - 30) xs.push(x); }
      for (let k = Math.floor((B.minZ - z0) / A); z0 + k * A <= B.maxZ; k++) { const z = z0 + k * A; if (z >= B.minZ + 30 && z <= B.maxZ - 30) zs.push(z); }
    }
    // an arterial never runs alongside a freeway (it would share its verge):
    // a line that close is dropped and the superblock simply grows
    /* ...AND FAR ENOUGH OFF FOR THE BRIDGES BESIDE IT TO COME DOWN. Every street
       that crosses a freeway goes over it, and its ramp is 60 to 90 m long. With
       40 m between them the avenue along Kingsport's Coast Freeway met all seven
       of those ramps half way up: it ran into a wall 3.2 m high, went on behind
       the other wall, and the traffic drove through both. (The owner's uniform
       city keeps its lines; its three ramps are only made short enough.) */
    const RAMP_ROOM = 6 + 72 + 3;                   // bridge end, ramp, a car's length of level road
    function hugs(ax, v) {
      for (const c of corridors) if (c.ax === ax && Math.abs(c.at - v) < c.half + tier.artW / 2 + (c.grade || spec.uniform ? 40 : RAMP_ROOM)) return true;
      return false;
    }
    for (let k = xs.length - 1; k >= 0; k--) if (hugs("x", xs[k])) xs.splice(k, 1);
    for (let k = zs.length - 1; k >= 0; k--) if (hugs("z", zs[k])) zs.splice(k, 1);
    // NO LAND LEFT OUTSIDE THE GRID: land lies only BETWEEN arterials, so a
    // strip wider than ~half a superblock between the outermost line and the
    // bounds gets its own boundary road, and a gap a dropped line left wider
    // than 1.6 superblocks gets a line back (each nudged clear of freeways)
    function clearPos(ax, v, lo, hi) {
      for (let k = 0; k < 40; k++) for (const sgn of [1, -1]) {
        const q = v + sgn * k * 10;
        if (q >= lo && q <= hi && !hugs(ax, q)) return q;
      }
      return null;
    }
    function fillLines(ax, L, lo, hi) {
      L.sort(function (a, b) { return a - b; });
      if (!L.length) { const q = clearPos(ax, (lo + hi) / 2, lo, hi); if (q != null) L.push(q); }
      if (L.length && L[0] - lo > A * 0.45) { const q = clearPos(ax, lo, lo, L[0] - A * 0.3); if (q != null) L.unshift(q); }
      if (L.length && hi - L[L.length - 1] > A * 0.45) { const q = clearPos(ax, hi, L[L.length - 1] + A * 0.3, hi); if (q != null) L.push(q); }
      for (let k = 0; k + 1 < L.length; k++) {
        if (L[k + 1] - L[k] > A * 1.6) {
          const q = clearPos(ax, (L[k] + L[k + 1]) / 2, L[k] + A * 0.4, L[k + 1] - A * 0.4);
          if (q != null) { L.splice(k + 1, 0, q); k--; }
        }
      }
    }
    fillLines("x", xs, B.minX + 20, B.maxX - 20);
    fillLines("z", zs, B.minZ + 20, B.maxZ - 20);
    P.xs = xs; P.zs = zs;

    // ---------------------------------------------------------------
    // 2. THE RIVER (optional): a meander across the plan, N->S or W->E
    // ---------------------------------------------------------------
    if (spec.river) {
      const rv = spec.river;
      const half = rv.half || tier.riverHalf;
      const pts = [];
      const along = rv.axis === "x" ? "x" : "z";   // the axis the river flows ALONG
      const a0 = rv.from != null ? rv.from : (along === "z" ? B.minZ - 200 : B.minX - 200);
      const a1 = rv.to != null ? rv.to : (along === "z" ? B.maxZ + 200 : B.maxX + 200);
      const base = rv.at;
      const STEP = 60, WAVE = rv.wave || 1100, AMP = rv.amp || 170;
      for (let a = a0; a <= a1 + 1e-6; a += STEP) {
        // (phaseFrom: a river cut short at its head keeps the meanders of the
        // whole river it was cut from; a copy's river starts downstream)
        const ph = (a - (rv.phaseFrom != null ? rv.phaseFrom : a0)) / WAVE * Math.PI * 2;
        let off = Math.sin(ph + h01(seed, 3, 5, 61) * 6.28) * AMP * (0.7 + 0.3 * vnoise(seed, a, 0, 1500, 62))
                + (vnoise(seed, a, 17, 700, 63) - 0.5) * AMP * 0.6;
        // pinned where the caller asks (a crossing the plan must honour)
        if (rv.pins) for (const pin of rv.pins) {
          const w = Math.exp(-Math.pow((a - pin.a) / (pin.r || 400), 2));
          off = lerp(off, pin.off || 0, w);
        }
        const p = along === "z" ? { x: base + off, z: a } : { x: a, z: base + off };
        pts.push(p);
      }
      P.river = { pts: pts, half: half, along: along, name: rv.name || "River", bank: half + 16 };
      if (rv.island) riverIsland(rv.island, pts, half, along, a0, STEP);
    }
    // AN ISLAND IN THE RIVER (the park island a riverfront downtown looks
    // across at): the river splits into two arms round it. One bank (`keep`)
    // does not move, so the riverfront avenue on it stays where it is; the
    // island and the far arm push into the other bank. The water is then
    // FOUR channels (main above, the two arms, main below), overlapping where
    // the arms meet the main river, and riverDist() below measures to the
    // nearest channel EDGE (returned as distance-to-centreline for a river
    // of the plan's own half width, so every caller's `< half + pad` test is
    // unchanged).
    function riverIsland(I, pts, half, along, a0, STEP) {
      const T = I.ramp || 150, arm = I.arm || 40, ih = I.half || 80;
      const sg = (I.keep === "east" || I.keep === "south") ? 1 : -1;
      const keptOff = sg * (half - arm), islandOff = keptOff - sg * (arm + ih), farOff = islandOff - sg * (ih + arm);
      const aOf = function (p) { return along === "z" ? p.z : p.x; };
      const perpOf = function (p) { return along === "z" ? p.x : p.z; };
      const lo = aOf(pts[0]), hi = aOf(pts[pts.length - 1]);
      if (!(I.a0 - T > lo + STEP && I.a1 + T < hi - STEP)) return;
      function cAt(a) {
        const f = clamp((a - a0) / STEP, 0, pts.length - 1.0001), i = Math.floor(f), t = f - i;
        return lerp(perpOf(pts[i]), perpOf(pts[i + 1]), t);
      }
      function sAt(a) {
        if (a <= I.a0 - T || a >= I.a1 + T) return 0;
        if (a < I.a0) return smooth((a - (I.a0 - T)) / T);
        if (a > I.a1) return smooth((I.a1 + T - a) / T);
        return 1;
      }
      const P2 = function (a, off) { const c = cAt(a) + off; return along === "z" ? { x: r2(c), z: a } : { x: a, z: r2(c) }; };
      const main1 = [], main2 = [];
      for (const p of pts) { const a = aOf(p); if (a <= I.a0 - T + STEP) main1.push(p); if (a >= I.a1 + T - STEP) main2.push(p); }
      const kept = [], far = [], hk = [], hf = [];
      for (let a = I.a0 - T; a <= I.a1 + T + 1e-6; a += 30) {
        const s = sAt(a);
        kept.push(P2(a, s * keptOff)); hk.push(lerp(half, arm, s));
        far.push(P2(a, s * farOff)); hf.push(lerp(half, arm, s));
      }
      const full = function (list) { return list.map(function () { return half; }); };
      P.river.channels = [
        { pts: main1, half: full(main1) }, { pts: kept, half: hk }, { pts: far, half: hf }, { pts: main2, half: full(main2) },
      ];
      P.river.island = { a0: I.a0, a1: I.a1, T: T, off: islandOff, half: ih, cAt: cAt, sAt: sAt, name: I.name || "Island" };
    }
    function islandHit(x0, z0, x1, z1, pad) {
      const I = P.river && P.river.island;
      if (!I) return null;
      const al = P.river.along;
      const A0 = al === "z" ? z0 : x0, A1 = al === "z" ? z1 : x1;
      if (A1 < I.a0 - I.T || A0 > I.a1 + I.T) return null;
      const a = clamp((A0 + A1) / 2, I.a0 - I.T, I.a1 + I.T);
      const s = I.sAt(a); if (s <= 0.05) return null;
      const c = I.cAt(a) + s * I.off, h = s * I.half + (pad || 0);
      const Q0 = al === "z" ? x0 : z0, Q1 = al === "z" ? x1 : z1;
      return (Q1 > c - h && Q0 < c + h) ? { name: I.name } : null;
    }
    // river query: distance to the centreline polyline (bucketed)
    const rBuckets = new Map();
    const RB = 120;
    if (P.river) {
      const pts = P.river.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const minx = Math.floor((Math.min(a.x, b.x) - 400) / RB), maxx = Math.floor((Math.max(a.x, b.x) + 400) / RB);
        const minz = Math.floor((Math.min(a.z, b.z) - 400) / RB), maxz = Math.floor((Math.max(a.z, b.z) + 400) / RB);
        for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
          const k = ix * 100003 + iz; let l = rBuckets.get(k); if (!l) rBuckets.set(k, l = []); l.push(i);
        }
      }
    }
    // an island river: the same buckets over every channel segment
    const chBuckets = new Map();
    if (P.river && P.river.channels) {
      P.river.channels.forEach(function (ch, ci) {
        const pts = ch.pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const minx = Math.floor((Math.min(a.x, b.x) - 400) / RB), maxx = Math.floor((Math.max(a.x, b.x) + 400) / RB);
          const minz = Math.floor((Math.min(a.z, b.z) - 400) / RB), maxz = Math.floor((Math.max(a.z, b.z) + 400) / RB);
          for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
            const k = ix * 100003 + iz; let l = chBuckets.get(k); if (!l) chBuckets.set(k, l = []); l.push(ci, i);
          }
        }
      });
    }
    function channelDist(x, z) {
      const l = chBuckets.get(Math.floor(x / RB) * 100003 + Math.floor(z / RB));
      if (!l) return 1e9;
      const C = P.river.channels; let best = 1e9;
      for (let k = 0; k < l.length; k += 2) {
        const ch = C[l[k]], i = l[k + 1], a = ch.pts[i], b = ch.pts[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
        let t = L2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / L2 : 0; t = clamp(t, 0, 1);
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - lerp(ch.half[i], ch.half[i + 1], t);
        if (d < best) best = d;
      }
      return best + P.river.half;
    }
    function riverDist(x, z) {
      if (!P.river) return 1e9;
      if (P.river.channels) return channelDist(x, z);
      const l = rBuckets.get(Math.floor(x / RB) * 100003 + Math.floor(z / RB));
      if (!l) return 1e9;
      const pts = P.river.pts; let best = 1e9;
      for (let k = 0; k < l.length; k++) { const i = l[k]; const d = segDist(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z); if (d < best) best = d; }
      return best;
    }
    P.riverDist = riverDist;
    function wet(x, z, pad) { return riverDist(x, z) < (P.river ? P.river.half + (pad || 0) : -1); }

    // ---------------------------------------------------------------
    // 3. THE RAIL LINE: straight, along the axis the river does NOT take,
    //    through the industrial belt south of the core
    // ---------------------------------------------------------------
    if (spec.rail) {
      const rl = spec.rail;
      const axis = rl.axis || (P.river && P.river.along === "z" ? "x" : "z");
      const at = rl.at;
      const a0 = axis === "x" ? B.minX : B.minZ, a1 = axis === "x" ? B.maxX : B.maxZ;
      P.rail.push({ axis: axis, at: at, a0: a0, a1: a1, half: rl.tracks ? rl.tracks * 2.5 + 4 : 9, tracks: rl.tracks || 2 });
      // a freight YARD alongside the main line (many tracks over a stretch):
      // a rail of its own to everything that reads P.rail, never a station
      if (rl.yard) {
        const Y = rl.yard, tr = Y.tracks || 6, yh = tr * 2.5 + 4, mh = P.rail[0].half;
        P.rail.push({ axis: axis, at: at + (Y.side || -1) * (mh + yh + 3), a0: Math.max(a0, Y.from), a1: Math.min(a1, Y.to), half: yh, tracks: tr, yard: true });
      }
    }
    function railHit(x0, z0, x1, z1, pad) {
      for (const r of P.rail) {
        const p = r.half + (pad || 0);
        if (r.axis === "x") { if (z1 > r.at - p && z0 < r.at + p && x1 > r.a0 && x0 < r.a1) return r; }
        else if (x1 > r.at - p && x0 < r.at + p && z1 > r.a0 && z0 < r.a1) return r;
      }
      return null;
    }

    // corridor helpers (freeways from the highway table)
    function corridorHit(x0, z0, x1, z1, pad) {
      for (const c of corridors) {
        const p = c.half + (pad || 0);
        if (c.ax === "x") { if (x1 > c.at - p && x0 < c.at + p && z1 > c.a0 - p && z0 < c.a1 + p) return c; }
        else if (z1 > c.at - p && z0 < c.at + p && x1 > c.a0 - p && x0 < c.a1 + p) return c;
      }
      return null;
    }
    function obstacleHit(x0, z0, x1, z1) {
      for (const o of obstacles) if (rectHit(o, x0, z0, x1, z1)) return o;
      return null;
    }
    function coreHit(x0, z0, x1, z1, pad) {
      for (const c of cores) if (rectHit(padRect(c, pad || 0), x0, z0, x1, z1)) return c;
      return null;
    }
    function blocked(x0, z0, x1, z1, pad) {
      return obstacleHit(x0 - (pad || 0), z0 - (pad || 0), x1 + (pad || 0), z1 + (pad || 0))
        || corridorHit(x0, z0, x1, z1, 10 + (pad || 0))
        || coreHit(x0, z0, x1, z1, 6 + (pad || 0))
        || railHit(x0, z0, x1, z1, 2 + (pad || 0))
        || (P.river && boxWet(x0, z0, x1, z1, 12 + (pad || 0)))
        || (P.stations.length && stationHit(x0, z0, x1, z1, 4 + (pad || 0)))
        || (P.river && P.river.island && islandHit(x0, z0, x1, z1, 10 + (pad || 0)))
        || (x0 < B.minX || x1 > B.maxX || z0 < B.minZ || z1 > B.maxZ ? { name: "bounds" } : null);
    }
    function boxWet(x0, z0, x1, z1, pad) {
      if (!P.river) return null;
      const cxx = (x0 + x1) / 2, czz = (z0 + z1) / 2, hr = Math.hypot(x1 - x0, z1 - z0) / 2;
      const d = riverDist(cxx, czz);
      if (d - hr > P.river.half + pad) return null;
      // sample the box (corners + centre + edge midpoints)
      const s = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [cxx, czz], [cxx, z0], [cxx, z1], [x0, czz], [x1, czz]];
      for (const q of s) if (riverDist(q[0], q[1]) < P.river.half + pad) return { name: "river" };
      if (d < P.river.half + pad) return { name: "river" };
      return null;
    }
    P.blocked = blocked;
    // THE STATION is placed before any street: the platforms own their ground
    // the station: where the rail passes closest to the CBD
    for (const r of P.rail) {
      if (r.yard) continue;
      const sx = r.axis === "x" ? clamp(cx, r.a0 + 200, r.a1 - 200) : r.at, sz = r.axis === "x" ? r.at : clamp(cz, r.a0 + 200, r.a1 - 200);
      // slide it off any street and any freeway
      let best = null, bd = 1e9;
      for (let k = -8; k <= 8; k++) {
        const x = r.axis === "x" ? sx + k * 40 : sx, z = r.axis === "x" ? sz : sz + k * 40;
        const w = r.axis === "x" ? 190 : 40, d = r.axis === "x" ? 40 : 190;
        if (corridorHit(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 20)) continue;
        if (P.river && boxWet(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 20)) continue;
        if (obstacleHit(x - w / 2, z - d / 2, x + w / 2, z + d / 2) || coreHit(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 10)) continue;
        const dd = Math.abs(k);
        if (dd < bd) { bd = dd; best = { x: x, z: z, w: w, d: d }; }
      }
      if (best) {
        P.stations.push({ x: best.x, z: best.z, w: best.w, d: best.d, axis: r.axis, name: P.name + " Union Station" });
        P.landmarks.push({ kind: "station", x: best.x, z: best.z, name: P.name + " Union Station" });
      }
    }
    function stationHit(x0, z0, x1, z1, pad) {
      pad = pad || 0;
      for (const st of P.stations) if (!(x1 <= st.x - st.w / 2 - pad || x0 >= st.x + st.w / 2 + pad || z1 <= st.z - st.d / 2 - pad || z0 >= st.z + st.d / 2 + pad)) return st;
      return null;
    }
    // how close a local street may come to a FREEWAY: the arterials cross it
    // on 90 m ramps, and a junction on a ramp is not a junction
    function nearFreeway(x, z, d) {
      for (const c of corridors) {
        if (c.grade) continue;
        if (c.ax === "x" ? (Math.abs(x - c.at) < c.half + d && z > c.a0 - d && z < c.a1 + d) : (Math.abs(z - c.at) < c.half + d && x > c.a0 - d && x < c.a1 + d)) return true;
      }
      return false;
    }
    /* THE FREEWAY BUFFER. Owner: "houses too close to highway". No home
       within FREEWAY_BUF metres of a freeway carriageway edge, wherever the
       freeways go: the strip is what real cities put there — sheds, a big
       box and its car park, a planted embankment — and homes face their
       own streets behind it. fwEdge(x, z) is the distance to the nearest
       deck edge: the world zoning field's smooth freeway paths when the
       caller passes them (spec.zoning.edge), and this plan's own grade-
       separated corridors either way. */
    const edgeZ = ZN && ZN.edge ? ZN.edge : null;
    function fwEdge(x, z) {
      let best = edgeZ ? edgeZ(x, z) : 1e9;
      for (const c of corridors) {
        if (c.grade) continue;
        const f = c.fillet || 0;
        const d = c.ax === "x" ? Math.hypot(x - c.at, Math.max(0, c.a0 - f - z, z - c.a1 - f))
                               : Math.hypot(z - c.at, Math.max(0, c.a0 - f - x, x - c.a1 - f));
        if (d - c.half < best) best = d - c.half;
      }
      return best;
    }
    function rectFw(x0, z0, x1, z1) {
      let best = 1e9;
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) best = Math.min(best, fwEdge(lerp(x0, x1, a / 4), lerp(z0, z1, b / 4)));
      return best;
    }
    function nearFw(x, z, rad) { return fwEdge(x, z) - (rad || 0) < FREEWAY_BUF; }
    P.fwEdge = fwEdge;

    // ---------------------------------------------------------------
    // 4. SUPERBLOCK CELLS + ZONING
    // ---------------------------------------------------------------
    const cells = [];
    const NX = xs.length - 1, NZ = zs.length - 1;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const e = envelope(mx, mz), L = landValue(mx, mz);
      const c = { i: i, j: j, x0: x0, x1: x1, z0: z0, z1: z1, cx: mx, cz: mz, e: e, L: L, use: null, dist: -1, tpl: 0 };
      // fraction of the cell that is buildable (obstacles, corridors, cores, river)
      let free = 0, tot = 0;
      for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
        const px = x0 + (a + 0.5) * (x1 - x0) / 5, pz = z0 + (b + 0.5) * (z1 - z0) / 5;
        tot++;
        if (!blocked(px - 4, pz - 4, px + 4, pz + 4, 0)) free++;
      }
      c.free = free / tot;
      cells.push(c);
    }
    function cellAt(i, j) { return (i < 0 || j < 0 || i >= NX || j >= NZ) ? null : cells[i * NZ + j]; }
    P.cellAt = cellAt; P.NX = NX; P.NZ = NZ;
    // the industrial field: along the rail and downstream on the river,
    // never in the core, never out in the fields
    function industrialScore(c) {
      let s = 0;
      for (const r of P.rail) {
        const d = r.axis === "x" ? Math.abs(c.cz - r.at) : Math.abs(c.cx - r.at);
        if (d < A * 0.8) s += 0.55 * (1 - d / (A * 0.8));
      }
      if (P.river && spec.port) {
        const d = Math.hypot(c.cx - spec.port.x, c.cz - spec.port.z);
        if (d < spec.port.r) s += 0.7 * (1 - d / spec.port.r);
      }
      // a FREEWAY pulls warehouses to it (trucks); an ordinary road does not
      // (a superblock a freeway runs through or along is the trucking belt)
      const fe = rectFw(c.x0, c.z0, c.x1, c.z1);
      s += fe < 20 ? 0.34 : fe < A * 0.35 ? 0.2 : 0;
      s += (h01(seed, c.i, c.j, 71) - 0.5) * 0.3;
      if (c.L > 0.62 || c.e > 1.1) s -= 1;
      return s;
    }
    const minFree = 0.18;
    for (const c of cells) {
      if (c.free < minFree) { c.use = "void"; continue; }
      const L = c.L, e = edgeE(c.cx, c.cz) + (spec.tier === "metro" ? (h01(seed, c.i, c.j, 76) - 0.5) * 0.3 : 0);
      // past the envelope the city simply stops: open country, not a plate
      // of farm superblocks. A fringe of exurb and fields hangs off the
      // built edge (pruned below to cells that touch the city), and a few
      // outer suburban superblocks were never built at all.
      if (e > 1.32) { c.use = "void"; continue; }
      if (e > 1.06) { const r = h01(seed, c.i, c.j, 74); c.use = r < 0.5 ? "exurb" : r < 0.72 ? "farm" : "void"; continue; }
      if (e > 0.9 && h01(seed, c.i, c.j, 75) < 0.16) { c.use = "void"; continue; }
      if (spec.tier !== "town" && industrialScore(c) > (DET ? 0.36 : 0.42)) { c.use = "industrial"; continue; }
      if (L > 0.80) c.use = "cbd";
      else if (L > 0.62) c.use = "midtown";
      else if (L > 0.47) c.use = "inner";
      else if (L > 0.33) c.use = "rows";
      else c.use = "suburb";
    }
    // a town has no CBD towers: its best cells are its main street
    if (spec.tier === "town") for (const c of cells) if (c.use === "cbd" || c.use === "midtown") c.use = "inner";
    if (spec.tier === "city") for (const c of cells) if (c.use === "cbd" && c.L < 0.86) c.use = "midtown";
    // the fringe only where it touches the built city (a farm superblock
    // out on its own is just the country, which countryside.js plants)
    {
      const built = function (u) { return u && u !== "void" && u !== "farm" && u !== "exurb"; };
      const drop = [];
      for (const c of cells) {
        if (c.use !== "exurb" && c.use !== "farm") continue;
        let touch = false;
        for (const o of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = cellAt(c.i + o[0], c.j + o[1]); if (n && built(n.use)) touch = true; }
        if (!touch) drop.push(c);
      }
      for (const c of drop) c.use = "void";
    }
    // UNDER A CEILING the band is what the height allows: a tower district
    // that may only rise 7 storeys is a walk-up district, not stubby towers
    if (ceilAt) for (const c of cells) {
      const cap = c.cap = ceilAt(c.cx, c.cz);
      if (c.use === "cbd" && cap < 25) c.use = "midtown";
      if (c.use === "midtown" && cap < 9) c.use = "inner";
      if (c.use === "inner" && cap < 4) c.use = "rows";
    }

    // LANDMARK CELLS: the central park, the stadium, the campus, the mall
    // nodes, the station. Each one a deliberate place in the plan, picked
    // from the cells that satisfy it — never scattered.
    function pickCell(filter, score) {
      let best = null, bs = -1e9;
      for (const c of cells) { if (c.spokes || !filter(c)) continue; const s = score(c); if (s > bs) { bs = s; best = c; } }
      return best;
    }
    const full = function (c) { return (c.x1 - c.x0) > A * 0.9 && (c.z1 - c.z0) > A * 0.9; };
    const isBuildUse = function (u) { return u === "cbd" || u === "midtown" || u === "inner" || u === "rows" || u === "suburb"; };
    // THE DETROIT PLAN (1): the radial avenues claim their cells before any
    // landmark does (pickCell skips a cell an avenue runs through)
    if (DET) detroitSpokes();
    if (spec.tier === "metro") {
      const park = pickCell(function (c) { return full(c) && (c.use === "inner" || c.use === "midtown" || c.use === "rows") && c.free > 0.9 && c.e < 0.55; },
        function (c) { return -Math.abs(c.e - 0.34) + h01(seed, c.i, c.j, 81) * 0.1; });
      if (park) { park.use = "park"; park.landmark = "central-park"; }
      const stadium = pickCell(function (c) { return full(c) && (c.use === "rows" || c.use === "inner" || c.use === "industrial") && c.free > 0.85 && corridors.some(function (cr) { return !cr.grade && (cr.ax === "x" ? Math.abs(cr.at - c.cx) < (c.x1 - c.x0) / 2 + 80 : Math.abs(cr.at - c.cz) < (c.z1 - c.z0) / 2 + 80); }); },
        function (c) { return -Math.abs(c.e - 0.5) + h01(seed, c.i, c.j, 82) * 0.1; });
      if (stadium) { stadium.use = "stadium"; stadium.landmark = "stadium"; }
      const campus = pickCell(function (c) { return full(c) && (c.use === "rows" || c.use === "inner") && c.free > 0.9 && c.e > 0.35 && c.e < 0.7; },
        function (c) { return h01(seed, c.i, c.j, 83); });
      if (campus) { campus.use = "campus"; campus.landmark = "university"; }
    }
    if (spec.tier !== "town") {
      // mall nodes: where two arterials meet in the suburbs
      const want = spec.tier === "metro" ? 3 : 1;
      const taken = [];
      for (let k = 0; k < want; k++) {
        const m = pickCell(function (c) {
          if (c.use !== "suburb" || c.free < 0.9 || !full(c)) return false;
          for (const t of taken) if (Math.abs(t.i - c.i) + Math.abs(t.j - c.j) < 4) return false;
          return c.e > 0.45 && c.e < 0.95;
        }, function (c) { return h01(seed, c.i, c.j, 84 + k); });
        if (m) { m.use = "mall"; m.landmark = "mall"; taken.push(m); }
      }
    }
    // neighbourhood parks: one in about every eleventh built cell
    for (const c of cells) {
      if (!c.spokes && (c.use === "rows" || c.use === "inner") && c.free > 0.95 && full(c) && h01(seed, c.i, c.j, 91) < 0.07) { c.use = "park"; c.landmark = "park"; }
    }
    // THE DETROIT PLAN (2): a city of houses. The rowhouse terraces and the
    // curving subdivisions become the grid neighbourhood ("hood": long
    // blocks of detached houses on narrow lots), and every cell an avenue
    // runs through is one too, its avenue lined with a main street.
    if (DET) for (const c of cells) {
      if (c.use === "rows" || c.use === "suburb" || (c.spokes && (c.use === "inner" || c.use === "midtown"))) c.use = "hood";
      // the island's superblocks are mostly water, but they are the city's:
      // the arterials cross them (bridge, island, bridge) and the region
      // holds the island's ground. Nothing else is built on them.
      if (c.use === "void" && P.river && P.river.island && islandHit(c.x0, c.z0, c.x1, c.z1, 0)) c.use = "river";
    }
    P.cells = cells;

    // ---------------------------------------------------------------
    // 5. DISTRICTS: flood-fill connected cells of one class
    // ---------------------------------------------------------------
    const classOf = function (u) {
      if (u === "cbd") return "cbd"; if (u === "midtown") return "midtown";
      if (u === "inner" || u === "campus") return "inner"; if (u === "rows" || u === "park") return "rows";
      if (u === "suburb" || u === "mall") return "suburb"; if (u === "industrial" || u === "stadium") return "industrial";
      if (u === "exurb") return "exurb"; if (u === "farm") return "farm"; if (u === "hood") return "hood"; return null;
    };
    const usedNames = {};
    for (const c of cells) {
      const cl = classOf(c.use);
      if (!cl || c.dist >= 0) continue;
      const id = P.districts.length;
      const q = [c]; c.dist = id; const members = [];
      while (q.length) {
        const d = q.pop(); members.push(d);
        // big districts split: a suburb district tops out at 6 cells so the
        // names mean neighbourhoods, not "the whole west side"
        if (members.length >= (cl === "suburb" || cl === "rows" ? 6 : 10)) continue;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) {
          const n = cellAt(d.i + o[0], d.j + o[1]);
          if (n && n.dist < 0 && classOf(n.use) === cl) { n.dist = id; q.push(n); }
        });
      }
      let sx = 0, sz = 0; for (const m of members) { sx += m.cx; sz += m.cz; }
      const pool = NAME_POOL[cl] || ["District"];
      let name = pool[(h01(seed, c.i, c.j, 101) * pool.length) | 0];
      for (let t = 0; usedNames[name] && t < pool.length; t++) name = pool[(pool.indexOf(name) + 1) % pool.length];
      if (usedNames[name]) name = name + " " + ["North", "South", "East", "West"][(h01(seed, c.i, c.j, 102) * 4) | 0];
      usedNames[name] = true;
      const looks = LOOKS[cl] || LOOKS.inner;
      let look = looks[(h01(seed, c.i, c.j, 103) * looks.length) | 0] || LOOKS.inner[0];
      if (DET) look = detroitLook(cl, members, look);
      P.districts.push({ id: id, name: name, kind: cl, cx: sx / members.length, cz: sz / members.length, cells: members.length, look: look, wealth: 0 });
    }
    for (const d of P.districts) {
      let s = 0, n = 0;
      for (const c of cells) if (c.dist === d.id) { s += c.L; n++; }
      d.wealth = r2(clamp((n ? s / n : 0.3) * 1.2 + (d.kind === "industrial" ? -0.15 : 0), 0.05, 1));
    }

    // ---------------------------------------------------------------
    // 6. STREETS
    // ---------------------------------------------------------------
    let sid = 0;
    function addStreet(k, pts, w, extra) {
      const s = Object.assign({ id: sid++, k: k, w: w, pts: pts }, extra || {});
      P.streets.push(s); return s;
    }
    // A CELL STREET STOPS AT THE FENCE. The suburb and hood templates draw
    // their collectors and locals across the WHOLE cell, edge to edge; when a
    // padded obstacle (a base's or an airfield's clear buffer, a compound)
    // takes a bite out of the cell, the houses avoided it but the street ran
    // straight through. This keeps the longest run of segments clear of every
    // padded obstacle (the carriageway's half-width included), or null when
    // nothing worth a street is left. `whole`: a ring or a cul-de-sac is all
    // or nothing (a cut ring is no loop, a cut spur loses its bulb).
    function landPts(pts, w, whole) {
      if (!obstacles.length) return pts;
      const h = w / 2;
      let best = [], run = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        const clear = !obstacleHit(Math.min(a.x, b.x) - h, Math.min(a.z, b.z) - h, Math.max(a.x, b.x) + h, Math.max(a.z, b.z) + h);
        if (clear) { if (!run.length) run.push(a); run.push(b); }
        else { if (whole) return null; if (run.length > best.length) best = run; run = []; }
      }
      if (run.length > best.length) best = run;
      if (best.length < 2) return null;
      let len = 0;
      for (let i = 0; i + 1 < best.length; i++) len += Math.hypot(best[i + 1].x - best[i].x, best[i + 1].z - best[i].z);
      return len >= 30 ? best : null;
    }
    function landStreet(k, pts, w, extra, whole) {
      const q = landPts(pts, w, whole);
      return q ? addStreet(k, q, w, extra) : null;
    }
    // ARTERIALS: every line, clipped to where the plan actually builds
    // (cells not void) plus a country-road continuation every other line.
    function lineUse(axis, idx) {
      // which spans of this line border a non-void cell
      const spans = [];
      if (axis === "x") {      // a line at x = xs[idx], running along z
        for (let j = 0; j < NZ; j++) {
          const a = cellAt(idx - 1, j), b = cellAt(idx, j);
          const on = (a && a.use !== "void") || (b && b.use !== "void");
          const rural = !((a && isUrban(a.use)) || (b && isUrban(b.use)));
          spans.push({ a0: zs[j], a1: zs[j + 1], on: on, rural: rural });
        }
      } else {
        for (let i = 0; i < NX; i++) {
          const a = cellAt(i, idx - 1), b = cellAt(i, idx);
          const on = (a && a.use !== "void") || (b && b.use !== "void");
          const rural = !((a && isUrban(a.use)) || (b && isUrban(b.use)));
          spans.push({ a0: xs[i], a1: xs[i + 1], on: on, rural: rural });
        }
      }
      return spans;
    }
    function isUrban(u) { return u && u !== "void" && u !== "farm" && u !== "exurb"; }
    // merge spans into runs; rural runs survive only on every second line
    function runsOf(spans, keepRural) {
      const out = []; let cur = null;
      for (const s of spans) {
        const ok = s.on && (!s.rural || keepRural);
        if (ok) {
          if (cur && Math.abs(cur.a1 - s.a0) < 1e-6 && cur.rural === s.rural) cur.a1 = s.a1;
          else if (cur && Math.abs(cur.a1 - s.a0) < 1e-6) { out.push(cur); cur = { a0: s.a0, a1: s.a1, rural: s.rural }; }
          else { if (cur) out.push(cur); cur = { a0: s.a0, a1: s.a1, rural: s.rural }; }
        } else if (cur) { out.push(cur); cur = null; }
      }
      if (cur) out.push(cur);
      return out;
    }
    const artLines = { x: [], z: [] };
    for (let i = 0; i < xs.length; i++) {
      const keepRural = (i % 2) === 0;
      for (const r of runsOf(lineUse("x", i), keepRural)) artLines.x.push({ at: xs[i], a0: r.a0, a1: r.a1, rural: r.rural, idx: i });
    }
    for (let j = 0; j < zs.length; j++) {
      const keepRural = (j % 2) === 0;
      for (const r of runsOf(lineUse("z", j), keepRural)) artLines.z.push({ at: zs[j], a0: r.a0, a1: r.a1, rural: r.rural, idx: j });
    }
    // merge consecutive urban+rural runs of the same line into one record
    // (but keep the rural flag per span for the width), then cut by the
    // obstacles and cores (an arterial stops at a compound's fence)
    function cutByBlocks(axis, at, a0, a1, half) {
      // returns sub-spans that avoid obstacles/cores (pads included)
      const cuts = [];
      const list = obstacles.concat(cores.map(function (c) { return padRect(c, 8); }));
      for (const o of list) {
        if (axis === "x") { if (at + half > o.minX && at - half < o.maxX) cuts.push([o.minZ, o.maxZ]); }
        else if (at + half > o.minZ && at - half < o.maxZ) cuts.push([o.minX, o.maxX]);
      }
      cuts.sort(function (p, q) { return p[0] - q[0]; });
      const out = []; let s = a0;
      for (const c of cuts) {
        if (c[1] <= s || c[0] >= a1) continue;
        if (c[0] > s + 20) out.push([s, Math.min(c[0], a1)]);
        s = Math.max(s, c[1]);
      }
      if (a1 > s + 20) out.push([s, a1]);
      return out;
    }
    function mkArterials(axis) {
      const list = artLines[axis];
      for (const L of list) {
        const w = L.rural ? tier.rurW : tier.artW;
        for (const span of cutByBlocks(axis, L.at, L.a0, L.a1, w / 2 + 2)) {
          const pts = axis === "x" ? [{ x: L.at, z: span[0] }, { x: L.at, z: span[1] }] : [{ x: span[0], z: L.at }, { x: span[1], z: L.at }];
          addStreet(L.rural ? "rural" : "art", pts, w, { axis: axis, at: L.at, a0: span[0], a1: span[1], lanes: L.rural ? 1 : tier.lanes, line: L.idx });
        }
      }
    }
    mkArterials("x"); mkArterials("z");
    // ONE network: an arterial stub left stranded by a compound's fence (it
    // meets nothing) is not a road anyone could reach, so it is not built
    (function pruneArterials() {
      const S = P.streets, par = S.map(function (_, i) { return i; });
      function f(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
      for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
        const a = S[i], b = S[j];
        let touch = false;
        if (a.axis !== b.axis) {
          const v = a.axis === "x" ? a : b, h = a.axis === "x" ? b : a;
          touch = v.at >= h.a0 - 0.5 && v.at <= h.a1 + 0.5 && h.at >= v.a0 - 0.5 && h.at <= v.a1 + 0.5;
        } else touch = Math.abs(a.at - b.at) < 0.5 && a.a0 <= b.a1 + 0.5 && b.a0 <= a.a1 + 0.5;
        if (touch) { const ra = f(i), rb = f(j); if (ra !== rb) par[ra] = rb; }
      }
      const n = {}; for (let i = 0; i < S.length; i++) { const r = f(i); n[r] = (n[r] || 0) + 1; }
      let big = -1, bn = 0; for (const r in n) if (n[r] > bn) { bn = n[r]; big = +r; }
      P.streets = S.filter(function (_, i) { return f(i) === big; });
    })();
    // THE DETROIT PLAN (3): an avenue only runs on across an arterial that
    // is really there (a compound's fence or a freeway can cut one)
    if (DET) detroitSpokesCheck();

    // ---------------------------------------------------------------
    // 7. INSIDE EACH CELL: local grid or suburban curves, then parcels
    // ---------------------------------------------------------------
    const artHalf = tier.artW / 2, locHalf = tier.locW / 2;
    // spatial hash of every street segment (for house clearance + height)
    const SH = 64; const sHash = new Map();
    function hashSeg(s, a, b) {
      const pad = s.w / 2 + 2;
      const minx = Math.floor((Math.min(a.x, b.x) - pad) / SH), maxx = Math.floor((Math.max(a.x, b.x) + pad) / SH);
      const minz = Math.floor((Math.min(a.z, b.z) - pad) / SH), maxz = Math.floor((Math.max(a.z, b.z) + pad) / SH);
      for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
        const k = ix * 100003 + iz; let l = sHash.get(k); if (!l) sHash.set(k, l = []); l.push([s, a, b]);
      }
    }
    function roadClear(x, z, r) {
      // distance from (x,z) to the nearest street EDGE minus r (>0 = clear)
      let best = 1e9;
      const ix0 = Math.floor((x - r) / SH), ix1 = Math.floor((x + r) / SH), iz0 = Math.floor((z - r) / SH), iz1 = Math.floor((z + r) / SH);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = sHash.get(ix * 100003 + iz); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const e = l[k];
          const d = segDist(x, z, e[1].x, e[1].z, e[2].x, e[2].z) - e[0].w / 2;
          if (d < best) best = d;
        }
      }
      return best - r;
    }
    // the street whose EDGE is nearest (x,z) within `reach` metres, or null
    function frontStreet(x, z, reach, opts) {
      let best = reach, who = null;
      const ix0 = Math.floor((x - reach) / SH), ix1 = Math.floor((x + reach) / SH), iz0 = Math.floor((z - reach) / SH), iz1 = Math.floor((z + reach) / SH);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = sHash.get(ix * 100003 + iz); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const e = l[k];
          if (opts && opts.expectAxis) {
            const segHoriz = Math.abs(e[2].x - e[1].x) >= Math.abs(e[2].z - e[1].z);
            if (segHoriz !== (opts.expectAxis === "z")) continue;
          }
          const dx = e[2].x - e[1].x, dz = e[2].z - e[1].z, L2 = dx * dx + dz * dz, L = Math.sqrt(L2);
          const tRaw = L2 > 0 ? ((x - e[1].x) * dx + (z - e[1].z) * dz) / L2 : 0;
          const along = tRaw * L;
          if (opts && L > 1 && (along < 0.5 || along > L - 0.5)) continue;
          const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
          const qx = e[1].x + dx * t, qz = e[1].z + dz * t;
          if (opts && (opts.outX != null || opts.outZ != null)) {
            if ((qx - x) * (opts.outX || 0) + (qz - z) * (opts.outZ || 0) <= 0.25) continue;
          }
          if (P.overpasses.length) {
            let onOvp = false;
            for (let oi = 0; oi < P.overpasses.length; oi++) {
              const o = P.overpasses[oi];
              if (o.street !== e[0].id) continue;
              const coord = e[0].axis === "x" ? qz : qx;
              if (coord >= o.a0 - (o.ramp || 90) - 2 && coord <= o.a1 + (o.ramp || 90) + 2) { onOvp = true; break; }
            }
            if (onOvp) continue;
          }
          const d = Math.hypot(x - qx, z - qz) - e[0].w / 2;
          if (d <= best) { best = d; who = e[0]; }
        }
      }
      return who;
    }
    function anyFrontStreet(x0, z0, x1, z1, reach) {
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      return frontStreet(mx, z0, reach, { expectAxis: "z", outX: 0, outZ: -1 })
        || frontStreet(mx, z1, reach, { expectAxis: "z", outX: 0, outZ: 1 })
        || frontStreet(x0, mz, reach, { expectAxis: "x", outX: -1, outZ: 0 })
        || frontStreet(x1, mz, reach, { expectAxis: "x", outX: 1, outZ: 0 });
    }
    P.bulbs = [];
    function hashStreet(s) { for (let i = 0; i < s.pts.length - 1; i++) hashSeg(s, s.pts[i], s.pts[i + 1]); }
    for (const s of P.streets) hashStreet(s);

    // occupancy hash for buildings (oriented boxes as circles + AABB test)
    const OH = 32; const oHash = new Map();
    function occKey(ix, iz) { return ix * 100003 + iz; }
    function occupied(x, z, rad) {
      const ix0 = Math.floor((x - rad - 30) / OH), ix1 = Math.floor((x + rad + 30) / OH);
      const iz0 = Math.floor((z - rad - 30) / OH), iz1 = Math.floor((z + rad + 30) / OH);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = oHash.get(occKey(ix, iz)); if (!l) continue;
        for (const o of l) if (Math.hypot(o.x - x, o.z - z) < o.r + rad) return true;
      }
      return false;
    }
    function occupy(x, z, rad) {
      const ix = Math.floor(x / OH), iz = Math.floor(z / OH);
      const k = occKey(ix, iz); let l = oHash.get(k); if (!l) oHash.set(k, l = []); l.push({ x: x, z: z, r: rad });
    }

    let bid = 0;
    function addBldg(b) {
      b.id = bid++;
      b.x = r2(b.x); b.z = r2(b.z); b.w = r2(b.w); b.d = r2(b.d);
      b.h = r2(b.h);
      P.bldgs.push(b);
      return b;
    }
    function look(c) { const d = P.districts[c.dist]; return d ? d.look : LOOKS.inner[0]; }
    function wallOf(c, salt, x, z) {
      const lk = look(c); const ws = lk.walls || [0x999999];
      // A/B alternation along the street with an occasional third: a street
      // reads as one district, never as a copy-paste run
      return ws[(h01(seed, x, z, salt) * ws.length) | 0];
    }

    // --- storey policy: a TABLE keyed on land value, never a clamp -------
    // THE CEILING LAW (city/zoning.js): a district grown round an existing
    // core never out-tops it. spec.zoning.ceiling(x, z) is the core's own
    // height falling with distance; every storey count the table below
    // makes passes through it (a metro's own CBD has no ceiling).
    function storeysFor(use, L, x, z) {
      const st = storeysTable(use, L, x, z);
      return ceilAt ? Math.max(1, Math.min(st, ceilAt(x, z))) : st;
    }
    function storeysTable(use, L, x, z) {
      const r = h01(seed, x, z, 201);
      if (use === "cbd") {
        const t = clamp((L - 0.78) / 0.22, 0, 1);
        const lo = 18 + t * 14, hi = 30 + t * (coreStoreys - 30);
        return Math.round(lerp(lo, hi, Math.pow(r, 1.6)));
      }
      // (the upper bound never drops under the lower one: a midtown or inner
      // parcel on land cheaper than its band's floor came out with zero or
      // NEGATIVE storeys, a lot drawn as a bare parapet ring)
      if (use === "midtown") return Math.round(lerp(8, Math.max(8, 12 + (L - 0.62) / 0.18 * 20), Math.pow(r, 1.4)));
      if (use === "inner") return Math.round(lerp(4, Math.max(4, 6 + (L - 0.47) / 0.15 * 4), r));
      if (use === "rows") return 2 + Math.round(r * r * 2);
      if (use === "suburb") return r < 0.62 ? 1 : 2;
      return 1;
    }

    // --- grid cells: local streets at `pitch`, blocks, parcels -----------
    function localLines(a0, a1, pitch) {
      const inner = [];
      const n = Math.max(0, Math.round((a1 - a0) / pitch) - 1);
      const step = (a1 - a0) / (n + 1);
      for (let k = 1; k <= n; k++) inner.push(a0 + k * step);
      return inner;
    }
    // a ground-scale ripple on the envelope: the last superblocks of the
    // city are half built, and where they stop is ragged, not ruled
    function beyondEdge(x, z) { return edgeE(x, z) + (vnoise(seed, x, z, 150, 37) - 0.5) * 0.3 > 1.0; }
    // a home's plot the freeway buffer took: the planted embankment
    function freewayVerge(x, z) {
      if (h01(seed, x, z, 381) < 0.55 && fwEdge(x, z) > 6 && treeOK(x, z)) addTree(x, z, "park");
    }
    // a local street is dropped now and then (a long block, a superblock
    // that was assembled for a works or a school), never in the core
    function thinLines(list, c, salt) {
      if (c.use === "cbd" || list.length < 2) return list;
      return list.filter(function (v, k) { return h01(seed, c.i * 7 + k, c.j, salt) > 0.16; });
    }
    function gridCell(c, pxPitch, pzPitch, kind) {
      const lx = thinLines(localLines(c.x0, c.x1, pxPitch), c, 391), lz = thinLines(localLines(c.z0, c.z1, pzPitch), c, 392);
      const X = [c.x0].concat(lx, [c.x1]), Z = [c.z0].concat(lz, [c.z1]);
      // local streets (clipped to buildable land)
      for (const x of lx) addLocalRun("x", x, c.z0, c.z1, c);
      for (const z of lz) addLocalRun("z", z, c.x0, c.x1, c);
      // blocks
      const todo = [];
      for (let a = 0; a < X.length - 1; a++) for (let b = 0; b < Z.length - 1; b++) {
        const hx0 = a === 0 ? artHalf : locHalf, hx1 = a === X.length - 2 ? artHalf : locHalf;
        const hz0 = b === 0 ? artHalf : locHalf, hz1 = b === Z.length - 2 ? artHalf : locHalf;
        const blk = { x0: X[a] + hx0, x1: X[a + 1] - hx1, z0: Z[b] + hz0, z1: Z[b + 1] - hz1, use: kind, dist: c.dist, cell: c.i + "," + c.j };
        if (blk.x1 - blk.x0 < 24 || blk.z1 - blk.z0 < 24) continue;
        if (blocked(blk.x0, blk.z0, blk.x1, blk.z1, 0)) {
          // a partly blocked block keeps its free part if it is still a block
          const sh = shrinkBlock(blk);
          if (!sh) continue;
          blk.x0 = sh.x0; blk.x1 = sh.x1; blk.z0 = sh.z0; blk.z1 = sh.z1; blk.cut = true;
        }
        blk.sw = kind === "cbd" ? 4.5 : kind === "midtown" ? 4 : kind === "industrial" ? 2.5 : 3.2;
        blk.r = kind === "industrial" ? 6 : 5;
        blk.L = landValue((blk.x0 + blk.x1) / 2, (blk.z0 + blk.z1) / 2);
        // WHAT A BLOCK IS FOR, before what it holds: a home block inside the
        // freeway buffer is the freeway's (sheds, a big box, an embankment);
        // one on the river bank is the riverfront park; now and then one is
        // a neighbourhood green
        if (kind === "inner" || kind === "rows") {
          const bx = (blk.x0 + blk.x1) / 2, bz = (blk.z0 + blk.z1) / 2;
          if (rectFw(blk.x0, blk.z0, blk.x1, blk.z1) < FREEWAY_BUF) { freewayBlock(blk, c); continue; }
          if (P.river && h01(seed, bx, bz, 393) < 0.75) {
            let rd = 1e9;
            for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) rd = Math.min(rd, riverDist(lerp(blk.x0, blk.x1, a / 3), lerp(blk.z0, blk.z1, b / 3)));
            if (rd < P.river.half + 45) { greenBlock(blk, c, "riverfront"); continue; }
          }
          if (h01(seed, bx, bz, 394) < 0.045) { greenBlock(blk, c, "green"); continue; }
          if (beyondEdge(bx, bz)) continue;                // the edge of town: not built (yet)
        }
        todo.push(blk);
      }
      /* THE NEIGHBOURHOOD'S OWN BUILDINGS (layout sweep, 2026-12). A
         superblock of terraces or walk-ups was every block the same: 650
         rowhouses in Gang City West and not one school, church or anything
         a street of homes is built round. Each home superblock with room
         for it now has its SCHOOL on the block nearest its middle (the
         building on one long face, the schoolyard behind it) and its
         CHURCH on the corner of the terrace block furthest from the
         school (a nave on the street with its steeple on the corner). */
      // (not in a uniform plan: Karvel is the owner's copy-paste city, kept as it was)
      if (!P.uniform && (kind === "rows" || kind === "inner") && todo.length >= 4 && h01(seed, c.i, c.j, 397) < 0.85) {
        let school = null, sd = 1e9;
        for (const blk of todo) {
          const iw = blk.x1 - blk.x0 - 2 * blk.sw, id = blk.z1 - blk.z0 - 2 * blk.sw;
          if (Math.max(iw, id) < 70 || Math.min(iw, id) < 44) continue;
          const d = Math.hypot((blk.x0 + blk.x1) / 2 - c.cx, (blk.z0 + blk.z1) / 2 - c.cz);
          if (d < sd) { sd = d; school = blk; }
        }
        if (school) school.school = true;
        let church = null, cd = -1;
        if (kind === "rows") for (const blk of todo) {
          if (blk === school || Math.max(blk.x1 - blk.x0, blk.z1 - blk.z0) < 100) continue;
          const ref = school || { x0: c.cx, x1: c.cx, z0: c.cz, z1: c.cz };
          const d = Math.hypot((blk.x0 + blk.x1) / 2 - (ref.x0 + ref.x1) / 2, (blk.z0 + blk.z1) / 2 - (ref.z0 + ref.z1) / 2);
          if (d > cd) { cd = d; church = blk; }
        }
        if (church) church.church = true;
      }
      for (const blk of todo) {
        if (blk.school && schoolBlock(blk, c)) continue;
        P.blocks.push(blk);
        fillBlock(blk, c);
      }
    }
    /* THE OLD TOWN'S COLLAR (metro sweep, 2026-12). A ring city grows round
       a walk-in town (Goldspire, Cape Harbor, Neon Reef), and the superblock
       the town stands in was left as lawn: the arterials boxed the town in
       60-70 m out, and the local grid could only cut slivers between them
       and the town's land (Goldspire sat in a grass moat). Real towns are
       built right up to: the frontage round an old core faces the avenues
       that ring it. So the core's own superblock gets a COLLAR: on each side
       where there is room, a run of buildings fronting the arterial (offices
       in a midtown cell, walk-ups with shops below elsewhere), a passage
       through to the old town every third gap, and a tree-lined walk along
       the town's edge behind them. */
    function collarCore(c) {
      const K = coreHit(c.x0, c.z0, c.x1, c.z1, 0);
      if (!K) return false;
      const X0 = c.x0 + artHalf, X1 = c.x1 - artHalf, Z0 = c.z0 + artHalf, Z1 = c.z1 - artHalf;
      // the core must stand in this superblock (most of it), not just graze it
      const ox = Math.min(X1, K.maxX) - Math.max(X0, K.minX), oz = Math.min(Z1, K.maxZ) - Math.max(Z0, K.minZ);
      if (ox <= 0 || oz <= 0 || ox * oz < 0.25 * (X1 - X0) * (Z1 - Z0)) return false;
      const office = c.use === "cbd" || c.use === "midtown";
      const sw = 3.2, gap = 6, minD = 18;
      const strips = [];
      const zA = Math.max(Z0, K.minZ - gap), zB = Math.min(Z1, K.maxZ + gap);
      if (K.minZ - gap - Z0 >= minD) strips.push({ x0: X0, x1: X1, z0: Z0, z1: K.minZ - gap, face: "n" });
      if (Z1 - K.maxZ - gap >= minD) strips.push({ x0: X0, x1: X1, z0: K.maxZ + gap, z1: Z1, face: "s" });
      if (K.minX - gap - X0 >= minD) strips.push({ x0: X0, x1: K.minX - gap, z0: zA, z1: zB, face: "w" });
      if (X1 - K.maxX - gap >= minD) strips.push({ x0: K.maxX + gap, x1: X1, z0: zA, z1: zB, face: "e" });
      if (!strips.length) return false;
      // what may not be built on: everything blocked() knows except the core we hug
      const hard = function (x0, z0, x1, z1) {
        return obstacleHit(x0, z0, x1, z1) || corridorHit(x0, z0, x1, z1, 6) || railHit(x0, z0, x1, z1, 2)
          || (P.river && boxWet(x0, z0, x1, z1, 10)) || (P.stations.length && stationHit(x0, z0, x1, z1, 4));
      };
      let built = 0;
      for (const S of strips) {
        const runX = S.face === "n" || S.face === "s";
        const A0 = runX ? S.x0 : S.z0, A1 = runX ? S.x1 : S.z1;
        const across = runX ? S.z1 - S.z0 : S.x1 - S.x0;
        const bd = Math.min(office ? 18 : 15, across - sw - 6);
        // the frontage: from the arterial's footway inward
        const f0 = S.face === "n" ? S.z0 + sw : S.face === "s" ? S.z1 - sw - bd : S.face === "w" ? S.x0 + sw : S.x1 - sw - bd;
        const f1 = f0 + bd;
        // pieces between whatever crosses the strip (a causeway into the town)
        const cuts = [];
        for (let a = A0; a < A1; a += 2) {
          const r = runX ? hard(a, Math.min(f0, f1), a + 2, Math.max(f0, f1)) : hard(Math.min(f0, f1), a, Math.max(f0, f1), a + 2);
          if (r) cuts.push(a);
        }
        const pieces = []; let s0 = A0 + 2;
        for (const a of cuts) { if (a - 4 - s0 >= 20) pieces.push([s0, a - 4]); s0 = Math.max(s0, a + 6); }
        if (A1 - 2 - s0 >= 20) pieces.push([s0, A1 - 2]);
        if (!pieces.length) continue;
        const blk = { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1, use: office ? c.use : "inner", dist: c.dist, cell: c.i + "," + c.j, sw: sw, r: 5, collar: S.face };
        blk.L = landValue((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2);
        P.blocks.push(blk);
        for (const pc of pieces) {
          const len = pc[1] - pc[0], n = Math.max(1, Math.round(len / lerp(26, 36, h01(seed, pc[0], f0, 351))));
          const step = len / n;
          for (let k = 0; k < n; k++) {
            // a passage through to the old town after every third building
            const g = k < n - 1 ? ((k % 3) === 2 ? 7 : 0.6) : 0;
            const a0 = pc[0] + k * step, a1 = pc[0] + (k + 1) * step - g;
            if (a1 - a0 < 10) continue;
            const p = runX ? { x0: a0, x1: a1, z0: Math.min(f0, f1), z1: Math.max(f0, f1) } : { x0: Math.min(f0, f1), x1: Math.max(f0, f1), z0: a0, z1: a1 };
            const px = (p.x0 + p.x1) / 2, pz = (p.z0 + p.z1) / 2;
            // (a rect test: the occupancy circles of a run of slabs overlap their neighbours)
            let clash = false;
            for (const q of P.bldgs) {
              if (Math.abs(q.x - px) > 120 || Math.abs(q.z - pz) > 120) continue;
              const qw = (q.rot && Math.abs(Math.sin(q.rot)) > 0.5) ? q.d : q.w, qd = (q.rot && Math.abs(Math.sin(q.rot)) > 0.5) ? q.w : q.d;
              if (Math.abs(q.x - px) < (qw + p.x1 - p.x0) / 2 - 0.3 && Math.abs(q.z - pz) < (qd + p.z1 - p.z0) / 2 - 0.3) { clash = true; break; }
            }
            if (clash) continue;
            const st = office ? Math.min(storeysFor("midtown", landValue(px, pz), px, pz), 12) : storeysFor("inner", landValue(px, pz), px, pz);
            // the street wall behind its front strip, on the arterial side only
            const g2 = { x0: p.x0 + (S.face === "w" ? FRONTAGE : 0), x1: p.x1 - (S.face === "e" ? FRONTAGE : 0),
                         z0: p.z0 + (S.face === "n" ? FRONTAGE : 0), z1: p.z1 - (S.face === "s" ? FRONTAGE : 0) };
            slab(p, Math.max(3, st), c, office ? "office" : "apt", office ? 3.9 : 3.2, !office || h01(seed, px, pz, 352) < 0.5, g2);
            // (the plan's face letters: "n" is +z, "s" is -z)
            P.bldgs[P.bldgs.length - 1].face = { n: "s", s: "n", e: "e", w: "w" }[S.face];
            built++;
          }
        }
        // the walk along the old town's edge behind them, under a line of trees
        const b0 = S.face === "n" ? S.z1 - 3 : S.face === "s" ? S.z0 + 3 : S.face === "w" ? S.x1 - 3 : S.x0 + 3;
        if (runX) treesAlong(A0 + 4, b0, A1 - 4, b0, 10, "avenue"); else treesAlong(b0, A0 + 4, b0, A1 - 4, 10, "avenue");
        // and the yard trees between the backs and that walk
        const back = (S.face === "n" || S.face === "w") ? f1 + 4 : f0 - 4;
        if (Math.abs(b0 - back) > 6) {
          if (runX) treesInRect(A0 + 6, Math.min(back, b0) + 1, A1 - 6, Math.max(back, b0) - 1, 14, "yard");
          else treesInRect(Math.min(back, b0) + 1, A0 + 6, Math.max(back, b0) - 1, A1 - 6, 14, "yard");
        }
      }
      return built > 0;
    }
    // a neighbourhood building's name: its district's, never twice the same
    const civicNames = new Set();
    function civicName(c, forms) {
      const base = P.districts[c.dist] ? P.districts[c.dist].name : P.name;
      for (const f of forms) { const n = base + " " + f; if (!civicNames.has(n)) { civicNames.add(n); return n; } }
      return base + " " + forms[0];
    }
    // the neighbourhood school: a three-storey brick bar on the block's long
    // street face (its doors to the street), the gym at one end, the
    // schoolyard behind, trees round the yard
    function schoolBlock(blk, c) {
      const x0 = blk.x0 + blk.sw, x1 = blk.x1 - blk.sw, z0 = blk.z0 + blk.sw, z1 = blk.z1 - blk.sw;
      const W = x1 - x0, D = z1 - z0, alongX = W >= D;
      const len = alongX ? W : D, across = alongX ? D : W;
      const bl = Math.min(len - 24, 78), bd = 15, gl = 22, gd = Math.min(28, across - bd - 14);
      if (bl < 40 || gd < 16) return false;
      const front = h01(seed, x0, z0, 398) < 0.5 ? 0 : 1;          // which long face the school fronts
      const sg = front ? -1 : 1;                                   // inward from that face
      const fz = alongX ? (front ? z1 : z0) : (front ? x1 : x0);  // the front line
      const mid = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2;
      const wall = h01(seed, x0, z1, 399) < 0.5 ? 0x8a4a34 : 0x9a6a48;
      blk.use = "school"; P.blocks.push(blk);
      const nm = civicName(c, ["School", "Elementary", "High School", "Academy"]);
      const put = function (a, b, w, d, st, fh) {        // a along the face, b inward from the front line
        const x = alongX ? a : fz + sg * b, z = alongX ? fz + sg * b : a;
        const rec = addBldg({ x: x, z: z, w: alongX ? w : d, d: alongX ? d : w, rot: 0, h: st * fh, st: st, fh: fh, type: "civic", style: "brick",
          wall: wall, glass: 0x33414b, roof: "flat", roofCol: 0x3c4a44, dist: c.dist, kind: "school", name: nm });
        occupy(rec.x, rec.z, Math.hypot(rec.w, rec.d) / 2);
        return rec;
      };
      const bx = mid - len / 2 + 6 + bl / 2;
      put(bx, FRONTAGE + bd / 2, bl, bd, 3, 3.8);
      // the gym: one tall storey at the far end, back from the street
      const gx = bx + bl / 2 + 3 + gl / 2;
      if (gx + gl / 2 <= mid + len / 2 - 2) put(gx, FRONTAGE + 4 + gd / 2, gl, gd, 1, 8);
      // the schoolyard: the rest of the block behind the school
      const yb0 = FRONTAGE + bd + 2, yb1 = across - 3;
      const ya0 = mid - len / 2 + 3, ya1 = Math.min(mid + len / 2 - 3, gx - gl / 2 - 3);
      if (yb1 - yb0 > 12 && ya1 - ya0 > 20) {
        const yr = alongX ? { x0: ya0, x1: ya1, z0: Math.min(fz + sg * yb0, fz + sg * yb1), z1: Math.max(fz + sg * yb0, fz + sg * yb1) }
                          : { x0: Math.min(fz + sg * yb0, fz + sg * yb1), x1: Math.max(fz + sg * yb0, fz + sg * yb1), z0: ya0, z1: ya1 };
        P.parking.push(Object.assign(yr, { kind: "yard", dist: c.dist, school: true }));
      }
      treesInRect(x0 + 4, z0 + 4, x1 - 4, z1 - 4, 30, "yard");
      P.landmarks.push({ kind: "school", x: r2(alongX ? bx : fz + sg * (FRONTAGE + bd / 2)), z: r2(alongX ? fz + sg * (FRONTAGE + bd / 2) : bx), name: nm });
      return true;
    }
    function greenBlock(blk, c, kind) {
      blk.use = "green";
      P.blocks.push(blk);
      const x0 = blk.x0 + blk.sw, x1 = blk.x1 - blk.sw, z0 = blk.z0 + blk.sw, z1 = blk.z1 - blk.sw;
      P.parks.push({ x0: x0, x1: x1, z0: z0, z1: z1, kind: kind === "verge" ? "verge" : "park", dist: c.dist });
      // a freeway verge: a woodland screen thick against the deck, thinning
      // to open lawn and a few specimen trees toward the street
      if (kind === "verge") { treesInRect(x0 + 4, z0 + 4, x1 - 4, z1 - 4, 8, "park", function (x, z) { return clamp(1.35 - fwEdge(x, z) / 55, 0.12, 1.2); }); return; }
      treesAlong(x0 + 4, z0 + 4, x1 - 4, z0 + 4, 11, "avenue"); treesAlong(x0 + 4, z1 - 4, x1 - 4, z1 - 4, 11, "avenue");
      treesAlong(x0 + 4, z0 + 15, x0 + 4, z1 - 15, 11, "avenue"); treesAlong(x1 - 4, z0 + 15, x1 - 4, z1 - 15, 11, "avenue");
      treesInRect(x0 + 18, z0 + 18, x1 - 18, z1 - 18, 22, "park");
    }
    // a home block the freeway buffer took. What real cities put there:
    // a big-box store backed onto the freeway with its car park on the
    // street, a run of sheds and yards, or a planted embankment
    function freewayBlock(blk, c) {
      const x0 = blk.x0 + blk.sw, x1 = blk.x1 - blk.sw, z0 = blk.z0 + blk.sw, z1 = blk.z1 - blk.sw;
      const W = x1 - x0, D = z1 - z0, h = h01(seed, x0, z0, 395);
      const tooNear = rectFw(x0, z0, x1, z1) < 8;        // a sliver against the deck: trees only
      if (!tooNear && W > 64 && D > 56 && h < 0.45) {
        // the side nearest the freeway is the store's back wall
        const sides = [
          { f: "n", d: fwEdge((x0 + x1) / 2, z1) }, { f: "s", d: fwEdge((x0 + x1) / 2, z0) },
          { f: "e", d: fwEdge(x1, (z0 + z1) / 2) }, { f: "w", d: fwEdge(x0, (z0 + z1) / 2) },
        ].sort(function (p, q) { return p.d - q.d; });
        const back = sides[0].f, ns = back === "n" || back === "s";
        const bw = (ns ? W : D) * 0.86, bd = Math.min((ns ? D : W) * 0.5, 64);
        const across = ns ? D : W;
        if (across - bd > 26) {
          const front = { n: "s", s: "n", e: "w", w: "e" }[back];
          let bx, bz, bW, bD, pk;
          if (ns) {
            bW = bw; bD = bd; bx = (x0 + x1) / 2; bz = back === "n" ? z1 - 3 - bd / 2 : z0 + 3 + bd / 2;
            pk = back === "n" ? { x0: x0 + 2, x1: x1 - 2, z0: z0 + 2, z1: bz - bd / 2 - 2 } : { x0: x0 + 2, x1: x1 - 2, z0: bz + bd / 2 + 2, z1: z1 - 2 };
          } else {
            bW = bd; bD = bw; bz = (z0 + z1) / 2; bx = back === "e" ? x1 - 3 - bd / 2 : x0 + 3 + bd / 2;
            pk = back === "e" ? { x0: x0 + 2, x1: bx - bd / 2 - 2, z0: z0 + 2, z1: z1 - 2 } : { x0: bx + bd / 2 + 2, x1: x1 - 2, z0: z0 + 2, z1: z1 - 2 };
          }
          if (!blocked(bx - bW / 2, bz - bD / 2, bx + bW / 2, bz + bD / 2, 0) && !occupied(bx, bz, Math.hypot(bW, bD) / 2 - 4)) {
            blk.use = "industrial"; P.blocks.push(blk);
            addBldg({ x: bx, z: bz, w: bW, d: bD, rot: 0, h: 9, st: 1, fh: 9, type: "strip", style: "strip", kind: "bigbox",
              wall: [0xcfc6b4, 0xbdb8ae, 0xd8cdb6][(h * 30 | 0) % 3], glass: 0x33424c, roof: "flat", shop: true, face: front, dist: c.dist });
            occupy(bx, bz, Math.hypot(bW, bD) / 2);
            P.parking.push(Object.assign(pk, { kind: "lot", dist: c.dist }));
            return;
          }
        }
      }
      if (!tooNear && W > 40 && D > 40 && h < 0.8) {
        blk.use = "industrial"; P.blocks.push(blk);
        industrialBlock(blk, x0, z0, x1, z1, c);
        return;
      }
      greenBlock(blk, c, "verge");
    }
    function shrinkBlock(b) {
      // try trimming each side by steps until clear; keep the biggest result
      let best = null, area = 0;
      const W = b.x1 - b.x0, D = b.z1 - b.z0;
      for (let t = 0.1; t <= 0.6; t += 0.1) {
        const cands = [
          { x0: b.x0 + W * t, x1: b.x1, z0: b.z0, z1: b.z1 }, { x0: b.x0, x1: b.x1 - W * t, z0: b.z0, z1: b.z1 },
          { x0: b.x0, x1: b.x1, z0: b.z0 + D * t, z1: b.z1 }, { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 - D * t },
        ];
        for (const q of cands) {
          if (q.x1 - q.x0 < 26 || q.z1 - q.z0 < 26) continue;
          if (blocked(q.x0, q.z0, q.x1, q.z1, 0)) continue;
          const ar = (q.x1 - q.x0) * (q.z1 - q.z0);
          if (ar > area) { area = ar; best = q; }
        }
        if (best) return best;
      }
      return null;
    }
    function addLocalRun(axis, at, a0, a1, c) {
      // clip a local street to buildable land; drop stubs
      const pad = locHalf + 3;
      const step = 8; let s = null;
      const out = [];
      for (let a = a0; a <= a1 + 1e-6; a += step) {
        const aa = Math.min(a, a1);
        const x = axis === "x" ? at : aa, z = axis === "x" ? aa : at;
        const blockedHere = !!(obstacleHit(x - pad, z - pad, x + pad, z + pad) || corridorHit(x - 1, z - 1, x + 1, z + 1, 6)
          || coreHit(x - 1, z - 1, x + 1, z + 1, 4) || wet(x, z, 8) || nearFreeway(x, z, 112)
          || stationHit(x - 1, z - 1, x + 1, z + 1, 8) || (P.river && P.river.island && islandHit(x - 1, z - 1, x + 1, z + 1, 6)) || railHit(x - 1, z - 1, x + 1, z + 1, 0) && axis !== (P.rail[0] && P.rail[0].axis === "x" ? "x" : "z"));
        if (!blockedHere) { if (s == null) s = aa; }
        else if (s != null) { out.push([s, aa - step]); s = null; }
      }
      if (s != null) out.push([s, a1]);
      for (const r of out) {
        if (r[1] - r[0] < 30) continue;
        const pts = axis === "x" ? [{ x: at, z: r[0] }, { x: at, z: r[1] }] : [{ x: r[0], z: at }, { x: r[1], z: at }];
        const st = addStreet("loc", pts, tier.locW, { axis: axis, at: at, a0: r[0], a1: r[1], lanes: 1, cell: c.i + "," + c.j });
        hashStreet(st);
      }
    }

    // --- fill a grid block by use -----------------------------------------
    function fillBlock(blk, c) {
      const u = blk.use;
      const x0 = blk.x0 + blk.sw, x1 = blk.x1 - blk.sw, z0 = blk.z0 + blk.sw, z1 = blk.z1 - blk.sw;
      // the street walls of towers and slabs stand FRONTAGE behind the
      // footway: every parcel is still cut (and hashed) from the block as it
      // always was, then the edges it shares with the street are drawn back
      const front = frontOf(x0, z0, x1, z1);
      const W = x1 - x0, D = z1 - z0;
      if (W < 12 || D < 12) return;
      const L = blk.L, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const hh = h01(seed, mx, mz, 301);
      if (u === "cbd") {
        // a plaza now and then — downtown needs breathing room at its base
        if (hh < 0.08) { P.plazas.push({ x0: x0, x1: x1, z0: z0, z1: z1, dist: blk.dist }); treesInRect(x0 + 6, z0 + 6, x1 - 6, z1 - 6, 14, "plaza"); return; }
        // 1, 2 or 4 parcels per block; each a tower on a podium
        const split = hh < 0.35 ? 1 : hh < 0.75 ? 2 : 4;
        const parcels = splitRect(x0, z0, x1, z1, split, hh > 0.55);
        parcels.forEach(function (p, k) {
          const px = (p.x0 + p.x1) / 2, pz = (p.z0 + p.z1) / 2;
          const st = storeysFor("cbd", landValue(px, pz), px, pz);
          tower(p, st, c, blk, k, front(p));
        });
        return;
      }
      if (u === "midtown") {
        if (hh < 0.12) { parkingBlock(blk, x0, z0, x1, z1, c, front); return; }
        const split = hh < 0.5 ? 2 : 4;
        splitRect(x0, z0, x1, z1, split, hh > 0.3).forEach(function (p, k) {
          const px = (p.x0 + p.x1) / 2, pz = (p.z0 + p.z1) / 2;
          const st = storeysFor("midtown", landValue(px, pz), px, pz);
          if (st >= 14) tower(p, st, c, blk, k, front(p));
          else slab(p, st, c, "office", 3.9, true, front(p));
        });
        return;
      }
      if (u === "inner") { perimeterBlock(blk, x0, z0, x1, z1, c, "apt"); return; }
      if (u === "rows") { rowBlock(blk, x0, z0, x1, z1, c); return; }
      if (u === "industrial") { if (DET) plantBlock(blk, x0, z0, x1, z1, c); else industrialBlock(blk, x0, z0, x1, z1, c); return; }
    }
    function splitRect(x0, z0, x1, z1, n, alongX) {
      if (n <= 1) return [{ x0: x0, z0: z0, x1: x1, z1: z1 }];
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, g = 3;
      if (n === 2) return alongX ? [{ x0: x0, z0: z0, x1: mx - g, z1: z1 }, { x0: mx + g, z0: z0, x1: x1, z1: z1 }]
                                 : [{ x0: x0, z0: z0, x1: x1, z1: mz - g }, { x0: x0, z0: mz + g, x1: x1, z1: z1 }];
      return [{ x0: x0, z0: z0, x1: mx - g, z1: mz - g }, { x0: mx + g, z0: z0, x1: x1, z1: mz - g },
              { x0: x0, z0: mz + g, x1: mx - g, z1: z1 }, { x0: mx + g, z0: mz + g, x1: x1, z1: z1 }];
    }
    // the parcel `p` with every edge it shares with the street rectangle
    // (x0..x1, z0..z1: a block inside its footway) drawn back FRONTAGE
    function frontOf(x0, z0, x1, z1) {
      const e = 0.01;
      return function (p) {
        return { x0: p.x0 <= x0 + e ? p.x0 + FRONTAGE : p.x0, x1: p.x1 >= x1 - e ? p.x1 - FRONTAGE : p.x1,
                 z0: p.z0 <= z0 + e ? p.z0 + FRONTAGE : p.z0, z1: p.z1 >= z1 - e ? p.z1 - FRONTAGE : p.z1 };
      };
    }
    // `p` the parcel as cut (every hash reads it, so the plan's draws are the
    // ones it always made), `g` the footprint built on it (p behind its
    // front strip; p itself when omitted)
    function tower(p, st, c, blk, k, g) {
      g = g || p;
      const W = g.x1 - g.x0, D = g.z1 - g.z0;
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;           // the hashes' anchor
      const gx = (g.x0 + g.x1) / 2, gz = (g.z0 + g.z1) / 2;         // where it stands
      const fh = 3.9;
      const pod = Math.min(st, 3 + ((h01(seed, x, z, 311) * 3) | 0));
      const tiers = [];
      // podium fills the parcel (street wall), the shaft sets back from it
      tiers.push({ w: W, d: D, y0: 0, y1: pod * fh, x: gx, z: gz, part: "podium" });
      const sw = W * lerp(0.62, 0.8, h01(seed, x, z, 312)), sd = D * lerp(0.62, 0.8, h01(seed, x, z, 313));
      const shaftTop = st * fh;
      const setbacks = st > 40 ? 2 : st > 24 ? 1 : 0;
      let y = pod * fh, w = sw, d = sd;
      for (let s = 0; s <= setbacks; s++) {
        const frac = setbacks === 0 ? 1 : (s < setbacks ? 0.5 + 0.12 * s : 1);
        const top = s < setbacks ? lerp(y, shaftTop, frac) : shaftTop;
        tiers.push({ w: w, d: d, y0: y, y1: top, x: gx, z: gz, part: "shaft" });
        y = top; w *= 0.8; d *= 0.8;
      }
      const crown = st >= 50 ? "spire" : st >= 30 ? (h01(seed, x, z, 314) < 0.5 ? "crown" : "flat") : "flat";
      const lk = look(c);
      const older = lk.grammar === "artdeco" || h01(seed, x, z, 315) < 0.2;
      addBldg({ x: gx, z: gz, w: W, d: D, rot: 0, h: shaftTop, st: st, fh: fh, type: "tower", style: older ? "deco" : "glass",
        wall: older ? wallOf(c, 316, x, z) : lk.walls[(h01(seed, x, z, 317) * lk.walls.length) | 0], glass: lk.glass,
        roof: crown, tiers: tiers, shop: true, dist: c.dist });
      occupy(gx, gz, Math.hypot(W, D) / 2);
    }
    function slab(p, st, c, type, fh, shop, g, streetId) {
      g = g || p;
      const W = g.x1 - g.x0, D = g.z1 - g.z0, x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;
      const gx = (g.x0 + g.x1) / 2, gz = (g.z0 + g.z1) / 2;
      const lk = look(c);
      const rec = { x: gx, z: gz, w: W, d: D, rot: 0, h: st * fh, st: st, fh: fh, type: type, style: styleOf(lk),
        wall: wallOf(c, 321, x, z), glass: lk.glass, roof: "flat", shop: !!shop, dist: c.dist };
      if (streetId != null) rec.street = streetId;
      addBldg(rec);
      occupy(gx, gz, Math.hypot(W, D) / 2);
    }
    function styleOf(lk) {
      const g = lk.grammar;
      if (g === "intl" || g === "hightech") return "glass";
      if (g === "artdeco") return "deco";
      if (g === "brutalist") return "concrete";
      if (g === "stone" || g === "greekrev") return "stone";
      if (g === "industrial") return "metal";
      if (g === "brickhouse" || g === "victorian" && false) return "row";
      return "brick";
    }
    function perimeterBlock(blk, x0, z0, x1, z1, c, type) {
      // apartment buildings line all four faces, depth 14-16 m, courtyard
      // behind; the corner buildings wrap. Shops on arterial-facing ground
      // floors. Each face is cut into 2-4 buildings with their own heights.
      const depth = 15;
      const W = x1 - x0, D = z1 - z0;
      const front = frontOf(x0, z0, x1, z1);   // every street wall behind its front strip
      if (W < 40 || D < 40) {
        const p0 = { x0: x0, z0: z0, x1: x1, z1: z1 };
        const fs = anyFrontStreet(x0, z0, x1, z1, blk.sw + 4.5);
        if (fs) slab(p0, storeysFor("inner", blk.L, x0, z0), c, type, 3.2, true, front(p0), fs.id);
        return;
      }
      const faces = [
        { x0: x0, x1: x1, z0: z0, z1: z0 + depth, run: "x", side: 0 },              // south face (full width incl. corners)
        { x0: x0, x1: x1, z0: z1 - depth, z1: z1, run: "x", side: 1 },              // north face
        { x0: x0, x1: x0 + depth, z0: z0 + depth + 1, z1: z1 - depth - 1, run: "z", side: 2 },   // west
        { x0: x1 - depth, x1: x1, z0: z0 + depth + 1, z1: z1 - depth - 1, run: "z", side: 3 },   // east
      ];
      for (const f of faces) {
        const len = f.run === "x" ? f.x1 - f.x0 : f.z1 - f.z0;
        const n = Math.max(1, Math.round(len / lerp(22, 34, h01(seed, f.x0, f.z0, 331))));
        const step = len / n;
        for (let k = 0; k < n; k++) {
          const g = k < n - 1 ? 0.6 : 0;
          const p = f.run === "x" ? { x0: f.x0 + k * step, x1: f.x0 + (k + 1) * step - g, z0: f.z0, z1: f.z1 }
                                  : { x0: f.x0, x1: f.x1, z0: f.z0 + k * step, z1: f.z0 + (k + 1) * step - g };
          const px = (p.x0 + p.x1) / 2, pz = (p.z0 + p.z1) / 2;
          const fx = f.side === 2 ? f.x0 : f.side === 3 ? f.x1 : px;
          const fz = f.side === 0 ? f.z0 : f.side === 1 ? f.z1 : pz;
          const fs = frontStreet(fx, fz, blk.sw + 4.5, {
            expectAxis: f.run === "x" ? "z" : "x",
            outX: f.side === 2 ? -1 : f.side === 3 ? 1 : 0,
            outZ: f.side === 0 ? -1 : f.side === 1 ? 1 : 0,
          });
          if (!fs) continue;
          const st = storeysFor("inner", blk.L, px, pz);
          slab(p, st, c, type, 3.2, h01(seed, px, pz, 332) < 0.45, front(p), fs.id);
        }
      }
      // the courtyard gets trees
      treesInRect(x0 + depth + 5, z0 + depth + 5, x1 - depth - 5, z1 - depth - 5, 16, "yard");
    }
    function rowBlock(blk, x0, z0, x1, z1, c) {
      // terraces on the two LONG faces: 5.5-7 m units, 11-13 m deep, a
      // small front step to the sidewalk; back gardens meet in the middle.
      const W = x1 - x0, D = z1 - z0;
      const alongX = W >= D;
      const len = alongX ? W : D, depth = Math.min(13, (alongX ? D : W) / 2 - 6);
      // too shallow for terraces: one walk-up, behind its front strip
      if (depth < 8) {
        const p0 = { x0: x0, z0: z0, x1: x1, z1: z1 };
        const fs = anyFrontStreet(x0, z0, x1, z1, blk.sw + 4.5);
        if (fs) slab(p0, 3, c, "apt", 3.1, true, frontOf(x0, z0, x1, z1)(p0), fs.id);
        return;
      }
      const lk = look(c);
      /* THE BACK OF A TERRACE BLOCK (layout sweep, 2026-12). The block's
         middle was one open lawn, 30-40 m wide and the length of the block:
         nobody's garden, no plot lines, no way to the back doors. A rowhouse
         block is built round a SERVICE ALLEY down its middle (the bins, the
         garages, the back gates), and every house owns the strip from its
         back wall to the alley, fenced from the neighbours. `yd` is that
         strip (back wall to the alley's edge); city/metro_fabric.js row()
         builds the fences, gates, garages, sheds and back extensions on it
         and metro_ground.js paves the alley. */
      const across = alongX ? D : W;
      const yd = across / 2 - 1.5 - depth - ROW_ALLEY / 2;
      if (yd >= 4 && !P.uniform) blk.alley = ROW_ALLEY;
      // THE CHURCH on the block's corner (gridCell picked the block): its
      // steeple on the corner, the nave along the street, the terrace
      // carries on past it
      let churchEnd = 0;
      if (blk.church && len > 100 && depth >= 10) {
        const tw = 8, nl = 20, nd = Math.min(14, depth + 1);
        const fz = alongX ? z0 + 1.5 : x0 + 1.5;
        const stone = h01(seed, x0, z0, 346) < 0.5;
        const cwall = stone ? 0xb3a892 : 0x7e3e2c;
        const nm = civicName(c, ["Church", "Chapel", "Baptist Church", "Methodist Church"]);
        const at = function (a, b) { return alongX ? { x: x0 + a, z: fz + b } : { x: fz + b, z: z0 + a }; };
        const t = at(tw / 2, tw / 2), n = at(tw + 0.6 + nl / 2, nd / 2);
        const lead = { x: x0 + (alongX ? tw / 2 : 1.5 + tw / 2), z: z0 + (alongX ? 1.5 + tw / 2 : tw / 2) };
        if (frontStreet(alongX ? t.x : x0, alongX ? z0 : t.z, 1.5 + blk.sw + 2, { expectAxis: alongX ? "z" : "x", outX: alongX ? 0 : -1, outZ: alongX ? -1 : 0 })) {
          addBldg({ x: t.x, z: t.z, w: tw, d: tw, rot: 0, h: 26, st: 1, fh: 26, type: "clocktower", style: stone ? "stone" : "brick", wall: cwall, roof: "spire", roofCol: 0x3c4a44, dist: c.dist, kind: "church", name: nm });
          addBldg({ x: n.x, z: n.z, w: alongX ? nl : nd, d: alongX ? nd : nl, rot: 0, h: 9.5, st: 1, fh: 9.5, type: "civic", style: stone ? "stone" : "brick", wall: cwall, glass: 0x3a3550,
            roof: "gable", roofCol: 0x4a4f55, dist: c.dist, kind: "church", name: nm });
          occupy(t.x, t.z, tw * 0.75); occupy(n.x, n.z, Math.hypot(nl, nd) / 2);
          P.landmarks.push({ kind: "church", x: r2(lead.x), z: r2(lead.z), name: nm });
          churchEnd = tw + 0.6 + nl + 2;
        }
      }
      for (let side = 0; side < 2; side++) {
        let a = side === 0 ? churchEnd : 0;
        while (a < len - 5) {
          const uw = lerp(5.5, 7, h01(seed, a + x0, side + z0, 341));
          const a1 = Math.min(len, a + uw);
          if (a1 - a < 4.5) break;
          let p;
          if (alongX) p = side === 0 ? { x0: x0 + a, x1: x0 + a1, z0: z0 + 1.5, z1: z0 + 1.5 + depth } : { x0: x0 + a, x1: x0 + a1, z0: z1 - 1.5 - depth, z1: z1 - 1.5 };
          else p = side === 0 ? { x0: x0 + 1.5, x1: x0 + 1.5 + depth, z0: z0 + a, z1: z0 + a1 } : { x0: x1 - 1.5 - depth, x1: x1 - 1.5, z0: z0 + a, z1: z0 + a1 };
          const px = (p.x0 + p.x1) / 2, pz = (p.z0 + p.z1) / 2;
          // A TERRACE FACES A STREET. The block is cut from the local street
          // LINES, but a local run is clipped where it would meet a freeway,
          // a compound or water (addLocalRun), and the block still stood
          // there: whole rows of houses fronted a verge or a freeway
          // shoulder with no street in front of them (owner, iPad: "facades
          // like townhouses in a weird location near the highway"). A unit
          // is only built where a street edge is within its front step +
          // footway of the middle of its front wall; the rest of the
          // frontage stays the block's lawn. The unit carries that street,
          // so if the street is later pruned (step 11: not connected to the
          // city) the houses on it go with it.
          const fx = alongX ? px : (side === 0 ? p.x0 : p.x1), fz = alongX ? (side === 0 ? p.z0 : p.z1) : pz;
          const front = frontStreet(fx, fz, 1.5 + blk.sw + 2, {
            expectAxis: alongX ? "z" : "x",
            outX: alongX ? 0 : (side === 0 ? -1 : 1),
            outZ: alongX ? (side === 0 ? -1 : 1) : 0,
          });
          if (!front) { a = a1; continue; }
          // a terrace's height runs in STRETCHES: the same builder did five
          // or six houses at once, then the next one did his
          const stretch = Math.floor(a / 36);
          const st = 2 + Math.round(h01(seed, stretch * 7 + side, blk.x0 + blk.z0, 342) * 1.6);
          const wall = lk.walls[((h01(seed, stretch, blk.z0 + side * 3, 343) * lk.walls.length) | 0)];
          // the corner unit on an arterial is the corner shop
          const corner = (a === 0 || a1 >= len - 0.5);
          const face = alongX ? (side === 0 ? "s" : "n") : (side === 0 ? "w" : "e");
          const rb = addBldg({ x: px, z: pz, w: p.x1 - p.x0, d: p.z1 - p.z0, rot: 0, h: st * 3.1 + 0.9, st: st, fh: 3.1, type: "row", style: "row",
            wall: wall, glass: lk.glass, roof: h01(seed, px, pz, 344) < 0.3 ? "mansard" : "flat", shop: corner && h01(seed, px, pz, 345) < 0.6, face: face, dist: c.dist, street: front.id });
          // its yard (the low end of the run draws the party fence; the
          // last unit closes the high end too)
          if (blk.alley && rb) { rb.yd = r2(yd); if (a1 >= len - 0.5) rb.ye = 1; }
          occupy(px, pz, Math.hypot(p.x1 - p.x0, p.z1 - p.z0) / 2 - 1);
          a = a1;
        }
      }
      // back-garden trees: in the yards, clear of the alley, the garages at
      // its edge and the back extensions (metro_fabric.js row())
      if (blk.alley) {
        if (yd >= 13) for (const sg of [-1, 1]) {
          const off = ROW_ALLEY / 2 + 8.2;
          if (alongX) treesAlong(x0 + 5, (z0 + z1) / 2 + sg * off, x1 - 5, (z0 + z1) / 2 + sg * off, 19, "yard");
          else treesAlong((x0 + x1) / 2 + sg * off, z0 + 5, (x0 + x1) / 2 + sg * off, z1 - 5, 19, "yard");
        }
      } else if (alongX) treesAlong(x0 + 5, (z0 + z1) / 2, x1 - 5, (z0 + z1) / 2, 17, "yard");
      else treesAlong((x0 + x1) / 2, z0 + 5, (x0 + x1) / 2, z1 - 5, 17, "yard");
      // street trees on the long faces
      if (alongX) { treesAlong(blk.x0 + 4, blk.z0 + 1.2, blk.x1 - 4, blk.z0 + 1.2, 11, "street"); treesAlong(blk.x0 + 4, blk.z1 - 1.2, blk.x1 - 4, blk.z1 - 1.2, 11, "street"); }
      else { treesAlong(blk.x0 + 1.2, blk.z0 + 4, blk.x0 + 1.2, blk.z1 - 4, 11, "street"); treesAlong(blk.x1 - 1.2, blk.z0 + 4, blk.x1 - 1.2, blk.z1 - 4, 11, "street"); }
    }
    function industrialBlock(blk, x0, z0, x1, z1, c) {
      const W = x1 - x0, D = z1 - z0;
      const lk = look(c);
      let yardEnd = z0; const tanks = [];
      // one to three sheds with yards between; tanks and silos on some
      const n = W > 150 ? 3 : W > 90 ? 2 : 1;
      const step = W / n;
      for (let k = 0; k < n; k++) {
        const hx = h01(seed, x0 + k, z0, 351);
        const bw = step * lerp(0.62, 0.85, hx), bd = D * lerp(0.5, 0.78, h01(seed, x0 + k, z0, 352));
        const bx = x0 + k * step + step / 2, bz = z0 + bd / 2 + 4;
        const hgt = lerp(8, 14, h01(seed, bx, bz, 353));
        addBldg({ x: bx, z: bz, w: bw, d: bd, rot: 0, h: hgt, st: 1, fh: hgt, type: "ware", style: lk.grammar === "brick" ? "brick" : "metal",
          wall: lk.walls[((h01(seed, bx, bz, 354) * lk.walls.length) | 0)], glass: lk.glass, roof: h01(seed, bx, bz, 355) < 0.4 ? "saw" : "flat", dist: c.dist });
        occupy(bx, bz, Math.hypot(bw, bd) / 2);
        // the yard in front of the dock doors
        P.parking.push({ x0: bx - bw / 2, x1: bx + bw / 2, z0: bz + bd / 2 + 1, z1: Math.min(z1, bz + bd / 2 + 22), kind: "yard", dist: c.dist });
        yardEnd = Math.max(yardEnd, Math.min(z1, bz + bd / 2 + 22));
        if (h01(seed, bx, bz, 356) < 0.3) {
          const tx = bx + bw / 2 - 6, tz = z1 - 8;
          if (tz - 7 > bz + bd / 2 + 1) {
            addBldg({ x: tx, z: tz, w: 11, d: 11, rot: 0, h: lerp(9, 16, h01(seed, tx, tz, 357)), st: 1, fh: 10, type: "tank", style: "metal", wall: 0xb8bcbd, roof: "dome", dist: c.dist });
            tanks.push([tx, tz]);
          }
        }
      }
      worksGround(blk, x0, z0, x1, z1, yardEnd, c, tanks);
    }
    /* WHAT IS NOT SHED OR YARD (layout sweep, 2026-12). The whole works
       block was one slab of asphalt kerb to kerb, the sheds standing in it
       and the yards painted on it: 10,000 m2 of tarmac for two buildings,
       across a 12 m street from the rowhouses. Now the hard standing is
       what a works uses: the service yard runs the block's width in front
       of the docks (both side streets drive into it), the staff car park
       is on the far street, and the rest is a planted verge with a row of
       trees on every street face. (The non-Detroit works: industrialBlock.) */
    function worksGround(blk, x0, z0, x1, z1, yardEnd, c, tanks) {
      if (P.uniform || yardEnd <= z0) return;
      blk.yardBase = true;
      P.parking.push({ x0: x0, x1: x1, z0: z0, z1: Math.min(z1, yardEnd), kind: "yard", dist: c.dist, works: true });
      // a tank stands on its own hard standing, reached across the verge
      for (const t of tanks) {
        P.parking.push({ x0: t[0] - 8, x1: t[0] + 8, z0: Math.max(yardEnd - 1, z0), z1: Math.min(z1, t[1] + 7.5), kind: "yard", dist: c.dist, works: true });
        occupy(t[0], t[1], 9);
      }
      const rest = z1 - yardEnd;
      if (rest > 44 && !tanks.length) P.parking.push({ x0: x0 + 6, x1: x1 - 6, z0: z1 - 26, z1: z1 - 2, kind: "lot", dist: c.dist, works: true });
      if (rest > 16) {
        treesAlong(x0 + 3, yardEnd + 5, x0 + 3, z1 - (rest > 44 ? 30 : 4), 9, "street");
        treesAlong(x1 - 3, yardEnd + 5, x1 - 3, z1 - (rest > 44 ? 30 : 4), 9, "street");
        treesAlong(x0 + 8, yardEnd + 5, x1 - 8, yardEnd + 5, 10, "street");
        if (rest > 44) treesAlong(x0 + 8, z1 - 29, x1 - 8, z1 - 29, 10, "street");
        else treesAlong(x0 + 8, z1 - 3, x1 - 8, z1 - 3, 10, "street");
      }
    }
    /* THE PARKING BLOCK (metro sweep, 2026-12). One midtown block in eight
       was a surface lot kerb to kerb: 75 x 175 m of bays in the middle of
       the office district, the "parking crater" between towers. Downtown
       parks in a STRUCTURE: a multi-storey car park on the block's end,
       shops along its ground floor, and an office building on the rest of
       the block. In the planned capital (a uniform plan) the block is a
       public garden instead: a planned city keeps its cars off its blocks. */
    function parkingBlock(blk, x0, z0, x1, z1, c, front) {
      const W = x1 - x0, D = z1 - z0;
      if (P.uniform) {
        blk.use = "green";
        P.parks.push({ x0: x0, x1: x1, z0: z0, z1: z1, kind: "park", dist: c.dist });
        treesAlong(x0 + 3, z0 + 3, x1 - 3, z0 + 3, 11, "avenue"); treesAlong(x0 + 3, z1 - 3, x1 - 3, z1 - 3, 11, "avenue");
        treesAlong(x0 + 3, z0 + 14, x0 + 3, z1 - 14, 11, "avenue"); treesAlong(x1 - 3, z0 + 14, x1 - 3, z1 - 14, 11, "avenue");
        treesInRect(x0 + 12, z0 + 12, x1 - 12, z1 - 12, 15, "park");
        return;
      }
      const alongX = W >= D, L = alongX ? W : D;
      const gl = Math.min(L, L - 30 >= 26 ? Math.max(48, L - 70) : L, 92);
      const end = h01(seed, x0, z0, 361) < 0.5;            // which end of the block
      const pg = alongX ? (end ? { x0: x0, x1: x0 + gl, z0: z0, z1: z1 } : { x0: x1 - gl, x1: x1, z0: z0, z1: z1 })
                        : (end ? { x0: x0, x1: x1, z0: z0, z1: z0 + gl } : { x0: x0, x1: x1, z0: z1 - gl, z1: z1 });
      const g = front(pg), decks = 4 + ((h01(seed, x0, z0, 362) * 3) | 0);
      const gx = (g.x0 + g.x1) / 2, gz = (g.z0 + g.z1) / 2;
      addBldg({ x: gx, z: gz, w: g.x1 - g.x0, d: g.z1 - g.z0, rot: 0, h: r2(4.4 + decks * 3.1), st: decks + 1, fh: 3.1, type: "garage", style: "concrete",
        wall: [0xaaa69d, 0xb5b0a6, 0x9e9a92][(h01(seed, gx, gz, 363) * 3) | 0], glass: 0x33424c, roof: "flat", shop: true, dist: c.dist, kind: "garage" });
      occupy(gx, gz, Math.hypot(g.x1 - g.x0, g.z1 - g.z0) / 2);
      // the rest of the block: an office building on its street faces
      if (L - gl >= 26) {
        const po = alongX ? (end ? { x0: x0 + gl + 0.6, x1: x1, z0: z0, z1: z1 } : { x0: x0, x1: x1 - gl - 0.6, z0: z0, z1: z1 })
                          : (end ? { x0: x0, x1: x1, z0: z0 + gl + 0.6, z1: z1 } : { x0: x0, x1: x1, z0: z0, z1: z1 - gl - 0.6 });
        const px = (po.x0 + po.x1) / 2, pz = (po.z0 + po.z1) / 2;
        const st = storeysFor("midtown", landValue(px, pz), px, pz);
        if (st >= 14) tower(po, st, c, blk, 0, front(po));
        else slab(po, st, c, "office", 3.9, true, front(po));
      }
    }

    // --- trees ---------------------------------------------------------------
    // INTENT, not scatter (owner, 2026-09-29: "much much thinner but more
    // intentional"): street trees on the residential streets, rows in the
    // courtyards and back gardens, stands in the parks, one or two in a
    // house's yard. Nothing is sprinkled.
    function treeOK(x, z) {
      if (roadClear(x, z, 1.2) < 0) return false;
      if (occupied(x, z, 2.2)) return false;
      if (P.river && wet(x, z, 6)) return false;
      if (obstacleHit(x - 2, z - 2, x + 2, z + 2) || coreHit(x - 2, z - 2, x + 2, z + 2, 2)) return false;
      if (corridorHit(x - 2, z - 2, x + 2, z + 2, 4)) return false;
      if (railHit(x - 2, z - 2, x + 2, z + 2, 2)) return false;
      return true;
    }
    function addTree(x, z, kind) {
      const s = lerp(0.8, 1.25, h01(seed, x, z, 401));
      P.trees.push({ x: r2(x), z: r2(z), s: r2(s), k: kind });
    }
    function treesAlong(xa, za, xb, zb, spacing, kind) {
      const len = Math.hypot(xb - xa, zb - za); if (len < 2) return;
      const n = Math.max(1, Math.floor(len / spacing));
      for (let k = 0; k <= n; k++) {
        const t = n ? k / n : 0.5;
        const x = lerp(xa, xb, t), z = lerp(za, zb, t);
        if (!treeOK(x, z)) continue;
        addTree(x, z, kind);
      }
    }
    /* A STAND, NOT A NURSERY (metro sweep, 2026-12). Parks, verges, woods
       and yards were planted on a lattice: a tree every `spacing` metres, a
       quarter missed, a little jitter. From the air two of Gang City
       North's freeway verges read as tree nurseries (77 trees a hectare in
       rows). Real planting is clumps and glades: trees thrown at random,
       never nearer each other than 0.6 of the spacing, kept where a slow
       noise field says wood and left out where it says lawn, so a stand
       has edges and openings and no rows. bias(x, z) scales the density
       (a verge is a thick screen against the freeway and open lawn toward
       the street). A plaza keeps its grid: a bosque is planted in rows on
       purpose. */
    function treesInRect(x0, z0, x1, z1, spacing, kind, bias) {
      if (x1 - x0 < 4 || z1 - z0 < 4) return;
      if (kind === "plaza") {
        for (let x = x0; x <= x1; x += spacing) for (let z = z0; z <= z1; z += spacing) if (treeOK(x, z)) addTree(x, z, kind);
        return;
      }
      const W = x1 - x0, D = z1 - z0;
      const want = Math.max(1, Math.round(W * D / (spacing * spacing) * 0.8));
      const minD2 = spacing * spacing * 0.3, cell = Math.max(24, spacing * 4.5);
      const px = [], pz = [];
      let got = 0;
      for (let k = 0; k < want * 5 && got < want; k++) {
        const x = x0 + h01(seed, x0 + k * 0.37, z1, 402) * W, z = z0 + h01(seed, x1, z0 + k * 0.53, 403) * D;
        const u = h01(seed, x, z, 405);
        const nz = smooth(clamp((vnoise(seed, x, z, cell, 404) - 0.3) / 0.4, 0, 1));
        if (u > (bias ? clamp(bias(x, z), 0, 1) * (0.45 + 0.55 * nz) : nz)) continue;
        let near = false;
        for (let j = 0; j < px.length; j++) { const dx = px[j] - x, dz = pz[j] - z; if (dx * dx + dz * dz < minD2) { near = true; break; } }
        if (near || !treeOK(x, z)) continue;
        addTree(x, z, kind); got++;
        px.push(x); pz.push(z);
      }
    }

    // --- suburban cells: curving streets, loops, cul-de-sacs, houses -------
    function suburbCell(c) {
      const lk = look(c);
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      const W = x1 - x0, D = z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: c.use, dist: c.dist, cell: c.i + "," + c.j });
      const tpl = (h01(seed, c.i, c.j, 501) * 3) | 0;
      c.tpl = tpl;
      const cw = tier.colW, lw = tier.locW;
      const streets = [];
      const inset = 62;
      if (tpl === 0) {
        // LOOP: a rounded rectangle ring road, two mouths onto the arterials,
        // two cul-de-sacs into the middle, a pocket park at its heart
        const r = 30;
        const ring = roundedRect(x0 + inset - artHalf, z0 + inset - artHalf, x1 - inset + artHalf, z1 - inset + artHalf, r, 6);
        const ringSt = landStreet("col", ring, cw, { closed: true, cell: c.i + "," + c.j }, true);
        streets.push(ringSt);
        // mouths: from the middle of the south and north ring sides out to the arterials
        if (ringSt) {
          streets.push(landStreet("col", [{ x: mx, z: z0 - artHalf }, { x: mx, z: z0 + inset - artHalf }], cw, { cell: c.i + "," + c.j, mouth: true }, true));
          streets.push(landStreet("col", [{ x: mx, z: z1 - inset + artHalf }, { x: mx, z: z1 + artHalf }], cw, { cell: c.i + "," + c.j, mouth: true }, true));
        }
        // two cul-de-sacs from the west and east ring sides
        const cdLen = (W - 2 * inset) / 2 - 38;
        if (cdLen > 40 && ringSt) {
          const zA = mz + (h01(seed, c.i, c.j, 502) - 0.5) * 40;
          streets.push(culdesac(x0 + inset - artHalf, zA, 1, 0, cdLen, lw, c));
          const zB = mz - (h01(seed, c.i, c.j, 503) - 0.5) * 40;
          streets.push(culdesac(x1 - inset + artHalf, zB, -1, 0, cdLen, lw, c));
        }
        P.parks.push({ x0: mx - 26, x1: mx + 26, z0: mz - 26, z1: mz + 26, kind: "pocket", dist: c.dist });
        treesInRect(mx - 22, mz - 22, mx + 22, mz + 22, 11, "park");
      } else if (tpl === 1) {
        // LOLLIPOPS: an east-west collector through the middle, cul-de-sacs
        // north and south off it
        const zc = mz + (h01(seed, c.i, c.j, 511) - 0.5) * 50;
        const spine = landStreet("col", curvePts(c.x0 - artHalf + artHalf, zc, c.x1, zc, 0, 18, c), cw, { cell: c.i + "," + c.j, mouth: true });
        streets.push(spine);
        const n = Math.max(2, Math.round(W / 105));
        for (let k = 0; spine && k < n; k++) {
          const x = x0 + (k + 0.5) * W / n + (h01(seed, c.i + k, c.j, 512) - 0.5) * 16;
          const lenN = (z1 - zc) - 44, lenS = (zc - z0) - 44;
          if (lenN > 40) streets.push(culdesac(x, zc + cw / 2 - 1, 0, 1, lenN, lw, c));
          if (lenS > 40) streets.push(culdesac(x + 20, zc - cw / 2 + 1, 0, -1, lenS, lw, c));
        }
      } else {
        // CURVES: a winding collector across the cell and one winding local
        // crossing it — the post-war subdivision
        const zc = mz + (h01(seed, c.i, c.j, 521) - 0.5) * 60;
        streets.push(landStreet("col", curvePts(c.x0, zc, c.x1, zc, 34, 14, c), cw, { cell: c.i + "," + c.j, mouth: true }));
        const xc = mx + (h01(seed, c.i, c.j, 522) - 0.5) * 60;
        streets.push(landStreet("loc", curvePts(xc, c.z0, xc, c.z1, 28, 14, c, true), lw, { cell: c.i + "," + c.j, mouth: true }));
      }
      for (const s of streets) if (s) hashStreet(s);
      // STRIP MALL at the corner nearest the cell's best arterial junction
      if (c.use === "suburb" && h01(seed, c.i, c.j, 531) < 0.28) stripMall(c, x0, z0, x1, z1);
      // houses along every street of the cell, both sides
      const front = lerp(24, 17, clamp(c.L / 0.33, 0, 1));    // richer = wider lots
      for (const s of streets) if (s) housesAlong(s, c, lk, front);
      for (const b of P.bulbs) if (b.cell === c.i + "," + c.j) housesAroundBulb(b, c, lk);
      // the arterial edge: houses back onto it behind a sound wall
      P.walls.push({ x0: x0 + 2, x1: x1 - 2, z0: z0 + 1.2, z1: z0 + 1.2, h: 2.2, dist: c.dist });
      P.walls.push({ x0: x0 + 2, x1: x1 - 2, z0: z1 - 1.2, z1: z1 - 1.2, h: 2.2, dist: c.dist });
      // street trees along the arterial verges
      treesAlong(x0 + 8, z0 + 4, x1 - 8, z0 + 4, 14, "street");
      treesAlong(x0 + 8, z1 - 4, x1 - 8, z1 - 4, 14, "street");
      treesAlong(x0 + 4, z0 + 8, x0 + 4, z1 - 8, 14, "street");
      treesAlong(x1 - 4, z0 + 8, x1 - 4, z1 - 8, 14, "street");
    }
    function roundedRect(x0, z0, x1, z1, r, seg) {
      const pts = [];
      const cs = [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]];
      for (const c of cs) for (let k = 0; k <= seg; k++) {
        const a = c[2] + (k / seg) * Math.PI / 2;
        pts.push({ x: c[0] + Math.cos(a) * r, z: c[1] + Math.sin(a) * r });
      }
      pts.push({ x: pts[0].x, z: pts[0].z });
      return pts;
    }
    function curvePts(xa, za, xb, zb, amp, step, c, vertical) {
      const len = Math.hypot(xb - xa, zb - za), n = Math.max(2, Math.ceil(len / step));
      const ph = h01(seed, c.i, c.j, 541) * 6.28, f = 1 + ((h01(seed, c.i, c.j, 542) * 2) | 0);
      const pts = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        // taper the wiggle to zero at both ends so the mouths meet the
        // arterials square
        const env = Math.sin(t * Math.PI);
        const off = Math.sin(t * Math.PI * f + ph) * amp * env;
        const x = lerp(xa, xb, t) + (vertical ? off : 0), z = lerp(za, zb, t) + (vertical ? 0 : off);
        pts.push({ x: r2(x), z: r2(z) });
      }
      return pts;
    }
    function culdesac(x, z, dx, dz, len, w, c) {
      // a short curving spur ending in a bulb (turning circle r 13)
      const pts = [];
      const n = Math.max(2, Math.ceil(len / 12));
      const bend = (h01(seed, x, z, 551) - 0.5) * 22;
      for (let k = 0; k <= n; k++) {
        const t = k / n, off = Math.sin(t * Math.PI * 0.9) * bend;
        pts.push({ x: r2(x + dx * len * t + (dz !== 0 ? off : 0)), z: r2(z + dz * len * t + (dx !== 0 ? off : 0)) });
      }
      const end = pts[pts.length - 1];
      // spur + bulb clear of every padded obstacle, or no spur at all
      if (!landPts(pts.concat([{ x: end.x + dx * 19, z: end.z + dz * 19 }]), Math.max(w, 26), true)) return null;
      const bulb = { x: end.x + dx * 6, z: end.z + dz * 6, r: 13, cell: c.i + "," + c.j };
      P.bulbs.push(bulb);
      const st = addStreet("cds", pts, w, { cell: c.i + "," + c.j, bulb: bulb });
      bulb.street = st.id;
      // the turning circle is a street too, for every clearance query
      hashSeg({ w: bulb.r * 2 }, { x: bulb.x, z: bulb.z }, { x: bulb.x + 0.01, z: bulb.z });
      return st;
    }
    function housesAlong(s, c, lk, front) {
      const pts = s.pts; const half = s.w / 2;
      let carry = front * 0.5;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 1e-3) continue;
        const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, nx = -tz, nz = tx;
        let t = carry;
        while (t < L) {
          const px = a.x + tx * t, pz = a.z + tz * t;
          for (let side = -1; side <= 1; side += 2) placeHouse(px, pz, nx * side, nz * side, half, c, lk, s.id);
          t += front;
        }
        carry = t - L;
      }
    }
    function housesAroundBulb(b, c, lk) {
      const n = 5;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + h01(seed, b.x, b.z, 561);
        const nx = Math.cos(a), nz = Math.sin(a);
        placeHouse(b.x, b.z, nx, nz, b.r, c, lk, b.street);
      }
    }
    function placeHouse(px, pz, nx, nz, half, c, lk, sid, extraOpts) {
      const exurb = !!(extraOpts && extraOpts.exurb);
      const hx = h01(seed, px * 1.3 + nx, pz * 1.3 + nz, 571);
      const two = hx < (c.L > 0.2 ? 0.45 : 0.3);
      const w = lerp(11, 16, h01(seed, px, pz, 572)), d = lerp(9, 12, h01(seed, pz, px, 573));
      const setback = lerp(7, 10, h01(seed, px, pz, 574));
      const off = half + setback + d / 2;
      const x = px + nx * off, z = pz + nz * off;
      const rad = Math.hypot(w, d) / 2 + 1.5;
      // clear of every street edge, the bulbs, the arterial verge and the pad edge
      if (roadClear(x, z, Math.hypot(w, d) / 2 + 3) < 0) return;
      if (occupied(x, z, rad)) return;
      const margin = exurb ? 6 : artHalf + 8;
      const cx0 = c.x0 + margin, cx1 = c.x1 - margin, cz0 = c.z0 + margin, cz1 = c.z1 - margin;
      if (x - rad < cx0 || x + rad > cx1 || z - rad < cz0 || z + rad > cz1) return;
      if (blocked(x - rad, z - rad, x + rad, z + rad, 2)) return;
      if (nearFw(x, z, rad)) { freewayVerge(x, z); return; }
      if (c.use === "suburb" && beyondEdge(x, z)) return;
      const rot = Math.atan2(-nx, -nz);               // the front faces the street
      const walls = lk.walls, roofs = lk.roofs || [0x444040];
      const st = two ? 2 : 1;
      const b = { x: x, z: z, w: w, d: d, rot: r2(rot), h: st * 3.0, st: st, fh: 3.0, type: "house", style: "house",
        wall: walls[(h01(seed, x, z, 575) * walls.length) | 0], roofCol: roofs[(h01(seed, x, z, 576) * roofs.length) | 0],
        roof: h01(seed, x, z, 577) < 0.6 ? "gable" : "hip", garage: h01(seed, x, z, 578) < 0.7, face: "rot", dist: c.dist,
        drive: { x: px + nx * (half + setback * 0.5), z: pz + nz * (half + setback * 0.5) }, street: sid };
      if (exurb) {
        b.exurb = true;
        b.roadEdge = r2(off - d / 2 - (extraOpts.realHalf != null ? extraOpts.realHalf : half));
      }
      addBldg(b);
      occupy(x, z, rad);
      // one back-yard tree, sometimes two
      const bx = x - nx * (d / 2 + 6), bz = z - nz * (d / 2 + 6);
      if (h01(seed, bx, bz, 579) < 0.7 && treeOK(bx, bz)) { addTree(bx, bz, "yard"); P.trees[P.trees.length - 1].street = sid; }
    }
    function stripMall(c, x0, z0, x1, z1) {
      // the corner at the cell's south-west or north-east (hash): a long one
      // storey row of shops set back behind its car park, facing the arterial
      const corner = (h01(seed, c.i, c.j, 581) * 4) | 0;
      const w = 110, d = 26, park = 44;
      const sx = corner & 1 ? x1 - w / 2 - 4 : x0 + w / 2 + 4;
      const southFace = corner < 2;
      const bz = southFace ? z0 + park + d / 2 : z1 - park - d / 2;
      if (roadClear(sx, bz, Math.hypot(w, d) / 2 + 2) < 0 || occupied(sx, bz, Math.hypot(w, d) / 2)) return;
      addBldg({ x: sx, z: bz, w: w, d: d, rot: 0, h: 6, st: 1, fh: 6, type: "strip", style: "strip", wall: 0xcfc6b4, glass: 0x33424c, roof: "flat", shop: true, face: southFace ? "s" : "n", dist: c.dist });
      occupy(sx, bz, Math.hypot(w, d) / 2);
      P.parking.push({ x0: sx - w / 2, x1: sx + w / 2, z0: southFace ? z0 + 2 : bz + d / 2 + 1, z1: southFace ? bz - d / 2 - 1 : z1 - 2, kind: "lot", dist: c.dist });
      occupy(sx, southFace ? z0 + park / 2 : z1 - park / 2, 30);
    }

    // --- exurb / farm cells --------------------------------------------------
    function exurbCell(c) {
      const lk = LOOKS.suburb[(h01(seed, c.i, c.j, 601) * LOOKS.suburb.length) | 0];
      const x0 = c.x0 + tier.rurW / 2, x1 = c.x1 - tier.rurW / 2, z0 = c.z0 + tier.rurW / 2, z1 = c.z1 - tier.rurW / 2;
      // fields fill the cell; a handful of big-lot houses on the country road
      fieldsIn(c, x0 + 6, z0 + 6, x1 - 6, z1 - 6);
      const n = 3 + ((h01(seed, c.i, c.j, 602) * 5) | 0);
      for (let k = 0; k < n; k++) {
        const side = (h01(seed, c.i + k, c.j, 603) * 4) | 0;
        const t = lerp(0.12, 0.88, h01(seed, c.i, c.j + k, 604));
        let px, pz, nx, nz;
        if (side === 0) { px = lerp(c.x0, c.x1, t); pz = c.z0; nx = 0; nz = 1; }
        else if (side === 1) { px = lerp(c.x0, c.x1, t); pz = c.z1; nx = 0; nz = -1; }
        else if (side === 2) { px = c.x0; pz = lerp(c.z0, c.z1, t); nx = 1; nz = 0; }
        else { px = c.x1; pz = lerp(c.z0, c.z1, t); nx = -1; nz = 0; }
        const s = streetOnLine(side < 2 ? "z" : "x", side < 2 ? pz : px, side < 2 ? px : pz);
        if (!s) continue;
        const sh = (s.w || tier.rurW) / 2;
        placeHouse(px, pz, nx, nz, sh + 3, c, lk, s.id, { exurb: true, realHalf: sh });
      }
      if (h01(seed, c.i, c.j, 605) < 0.45) farmstead(c);
    }
    function streetOnLine(axis, at, a) {
      for (const s of P.streets) {
        if ((s.k !== "art" && s.k !== "rural") || s.axis !== (axis === "z" ? "z" : "x")) continue;
        if (Math.abs(s.at - at) < 0.5 && a >= s.a0 && a <= s.a1) return s;
      }
      return null;
    }
    function fieldsIn(c, x0, z0, x1, z1) {
      // strip fields, alternating crops, split by hedgerows (trees along the
      // splits — the one place a straight tree line is exactly right)
      const along = h01(seed, c.i, c.j, 611) < 0.5;
      const n = 2 + ((h01(seed, c.i, c.j, 612) * 3) | 0);
      for (let k = 0; k < n; k++) {
        const f = along ? { x0: lerp(x0, x1, k / n) + 2, x1: lerp(x0, x1, (k + 1) / n) - 2, z0: z0, z1: z1 }
                        : { x0: x0, x1: x1, z0: lerp(z0, z1, k / n) + 2, z1: lerp(z0, z1, (k + 1) / n) - 2 };
        if (blocked(f.x0, f.z0, f.x1, f.z1, 0)) continue;
        f.crop = (h01(seed, c.i + k, c.j, 613) * 4) | 0; f.dir = along ? "z" : "x";
        P.fields.push(f);
        if (k > 0 && h01(seed, c.i, c.j + k, 614) < 0.6) {
          if (along) treesAlong(f.x0 - 2, z0 + 4, f.x0 - 2, z1 - 4, 9, "hedge");
          else treesAlong(x0 + 4, f.z0 - 2, x1 - 4, f.z0 - 2, 9, "hedge");
        }
      }
    }
    function farmstead(c) {
      const edges = [0, 1, 2, 3].sort(function (a, b) { return h01(seed, c.i, c.j, 620 + a) - h01(seed, c.i, c.j, 620 + b); });
      const t0 = 0.25 + 0.5 * h01(seed, c.i, c.j, 621);
      let pick = null;
      for (const e of edges) {
        for (const t of [t0, 0.5]) {
          let px, pz, nx, nz;
          if (e === 0) { px = lerp(c.x0, c.x1, t); pz = c.z0; nx = 0; nz = 1; }
          else if (e === 1) { px = lerp(c.x0, c.x1, t); pz = c.z1; nx = 0; nz = -1; }
          else if (e === 2) { px = c.x0; pz = lerp(c.z0, c.z1, t); nx = 1; nz = 0; }
          else { px = c.x1; pz = lerp(c.z0, c.z1, t); nx = -1; nz = 0; }
          const s = streetOnLine(e < 2 ? "z" : "x", e < 2 ? pz : px, e < 2 ? px : pz);
          if (s) { pick = { px: px, pz: pz, nx: nx, nz: nz, s: s }; break; }
        }
        if (pick) break;
      }
      if (!pick) return;
      const px = pick.px, pz = pick.pz, nx = pick.nx, nz = pick.nz, s = pick.s;
      const tx = -nz, tz = nx, sh = (s.w || tier.rurW) / 2;
      const rot = r2(Math.atan2(-nx, -nz));
      const farmId = c.i + "," + c.j;
      const fitOK = function (x, z, rad) {
        return x - rad >= c.x0 + 4 && x + rad <= c.x1 - 4 && z - rad >= c.z0 + 4 && z + rad <= c.z1 - 4
          && roadClear(x, z, rad + 2) >= 0 && !occupied(x, z, rad + 2)
          && !blocked(x - rad, z - rad, x + rad, z + rad, 0) && !nearFw(x, z, rad + 4);
      };
      const hx = px + nx * (sh + 12 + 5.5), hz = pz + nz * (sh + 12 + 5.5);
      const hRad = Math.hypot(14, 11) / 2 + 1.5;
      const bw = Math.abs(nx) > 0.5 ? 26 : 18, bd = Math.abs(nx) > 0.5 ? 18 : 26;
      const bx = px + tx * 24 + nx * (sh + 34), bz = pz + tz * 24 + nz * (sh + 34);
      const bRad = Math.hypot(bw, bd) / 2;
      if (!fitOK(hx, hz, hRad) || !fitOK(bx, bz, bRad)) return;
      const sx = px + tx * 40 + nx * (sh + 28), sz = pz + tz * 40 + nz * (sh + 28);
      const sRad = Math.hypot(7, 7) / 2;
      const siloOK = fitOK(sx, sz, sRad);
      addBldg({ x: hx, z: hz, w: 14, d: 11, rot: rot, h: 6, st: 2, fh: 3, type: "house", style: "house",
        wall: 0xe8e2d4, roofCol: 0x5a3a2c, roof: "gable", face: "rot", dist: c.dist,
        street: s.id, exurb: true, farm: true, roadEdge: 12.0,
        drive: { x: r2(px + nx * (sh + 6)), z: r2(pz + nz * (sh + 6)) }, farmId: farmId });
      occupy(hx, hz, hRad);
      addBldg({ x: bx, z: bz, w: bw, d: bd, rot: 0, h: 9, st: 1, fh: 9, type: "barn", style: "barn",
        wall: 0x8a2e22, roofCol: 0x55565a, roof: "gambrel", dist: c.dist, street: s.id, farmId: farmId });
      occupy(bx, bz, bRad);
      if (siloOK) {
        addBldg({ x: sx, z: sz, w: 7, d: 7, rot: 0, h: 16, st: 1, fh: 16, type: "silo", style: "metal",
          wall: 0xc9cbc8, roof: "dome", dist: c.dist, street: s.id, farmId: farmId });
        occupy(sx, sz, sRad);
      }
      treesAlong(px - tx * 14 + nx * (sh + 54), pz - tz * 14 + nz * (sh + 54),
                 px + tx * 50 + nx * (sh + 54), pz + tz * 50 + nz * (sh + 54), 10, "hedge");
    }

    // --- landmark cells -----------------------------------------------------
    function parkCell(c) {
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: "park", dist: c.dist, cell: c.i + "," + c.j });
      P.parks.push({ x0: x0, x1: x1, z0: z0, z1: z1, kind: c.landmark === "central-park" ? "central" : "park", dist: c.dist });
      // stands of trees, a lawn in the middle, a tree-lined perimeter walk
      treesAlong(x0 + 6, z0 + 6, x1 - 6, z0 + 6, 12, "avenue"); treesAlong(x0 + 6, z1 - 6, x1 - 6, z1 - 6, 12, "avenue");
      treesAlong(x0 + 6, z0 + 18, x0 + 6, z1 - 18, 12, "avenue"); treesAlong(x1 - 6, z0 + 18, x1 - 6, z1 - 18, 12, "avenue");
      const stands = c.landmark === "central-park" ? 7 : 3;
      for (let k = 0; k < stands; k++) {
        const sx = lerp(x0 + 40, x1 - 40, h01(seed, c.i + k, c.j, 701)), sz = lerp(z0 + 40, z1 - 40, h01(seed, c.i, c.j + k, 702));
        const R = lerp(22, 44, h01(seed, sx, sz, 703));
        for (let t = 0; t < R * 0.9; t++) {
          const a = h01(seed, sx + t, sz, 704) * 6.283, rr = Math.sqrt(h01(seed, sx, sz + t, 705)) * R;
          const tx = sx + Math.cos(a) * rr, tz = sz + Math.sin(a) * rr;
          if (treeOK(tx, tz)) addTree(tx, tz, "park");
        }
      }
      if (c.landmark === "central-park") {
        P.landmarks.push({ kind: "central-park", x: c.cx, z: c.cz, name: "Central Park" });
        // the bandshell and the boathouse-less pavilion, and a ballfield
        addBldg({ x: c.cx, z: z0 + 30, w: 22, d: 12, rot: 0, h: 7, st: 1, fh: 7, type: "pavilion", style: "stone", wall: 0xd8d0bf, roof: "gable", roofCol: 0x4a4540, dist: c.dist });
        occupy(c.cx, z0 + 30, 14);
        P.fields.push({ x0: x1 - 110, x1: x1 - 20, z0: z1 - 110, z1: z1 - 20, crop: 9, dir: "x", ballfield: true });
      }
    }
    function stadiumCell(c) {
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: "stadium", dist: c.dist, cell: c.i + "," + c.j });
      let x = c.cx, z = c.cz;
      // the bowl slides off a freeway that runs through its superblock
      // (only ever when it would stand on one: a clear centre never moves)
      if (blocked(x - 115, z - 95, x + 115, z + 95, 4)) {
        search: for (let k = 1; k <= 12; k++) for (const o of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const qx = c.cx + o[0] * k * 10, qz = c.cz + o[1] * k * 10;
          if (qx - 115 < x0 + 4 || qx + 115 > x1 - 4 || qz - 95 < z0 + 4 || qz + 95 > z1 - 4) continue;
          if (!blocked(qx - 115, qz - 95, qx + 115, qz + 95, 4)) { x = qx; z = qz; break search; }
        }
      }
      addBldg({ x: x, z: z, w: 230, d: 190, rot: 0, h: 34, st: 1, fh: 34, type: "stadium", style: "stadium", wall: 0xc8c6c0, roof: "bowl", dist: c.dist });
      occupy(x, z, 150);
      P.parking.push({ x0: x0 + 6, x1: x1 - 6, z0: z0 + 6, z1: z - 100, kind: "lot", dist: c.dist });
      P.parking.push({ x0: x0 + 6, x1: x1 - 6, z0: z + 100, z1: z1 - 6, kind: "lot", dist: c.dist });
      P.landmarks.push({ kind: "stadium", x: x, z: z, name: P.name + " Stadium" });
    }
    function campusCell(c) {
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: "campus", dist: c.dist, cell: c.i + "," + c.j });
      // the quad: halls around a lawn, a library at its head, a clock tower
      const qx0 = c.cx - 90, qx1 = c.cx + 90, qz0 = c.cz - 70, qz1 = c.cz + 70;
      P.parks.push({ x0: qx0 + 22, x1: qx1 - 22, z0: qz0 + 22, z1: qz1 - 22, kind: "quad", dist: c.dist });
      const halls = [
        { x: c.cx, z: qz1 + 4, w: 70, d: 24, st: 4 },
        { x: qx0 - 6, z: c.cz, w: 22, d: 100, st: 3 }, { x: qx1 + 6, z: c.cz, w: 22, d: 100, st: 3 },
        { x: c.cx - 60, z: qz0 - 6, w: 60, d: 22, st: 3 }, { x: c.cx + 60, z: qz0 - 6, w: 60, d: 22, st: 3 },
        { x: x0 + 50, z: z0 + 40, w: 50, d: 30, st: 5 }, { x: x1 - 50, z: z1 - 40, w: 50, d: 30, st: 5 },
        { x: x0 + 50, z: z1 - 40, w: 44, d: 26, st: 4 }, { x: x1 - 50, z: z0 + 40, w: 44, d: 26, st: 4 },
      ];
      for (const hl of halls) {
        addBldg({ x: hl.x, z: hl.z, w: hl.w, d: hl.d, rot: 0, h: hl.st * 3.8, st: hl.st, fh: 3.8, type: "civic", style: "brick", wall: 0x8a4a34, glass: 0x33414b, roof: hl.st >= 4 ? "gable" : "flat", roofCol: 0x3c4a44, dist: c.dist });
        occupy(hl.x, hl.z, Math.hypot(hl.w, hl.d) / 2);
      }
      addBldg({ x: c.cx, z: qz0 - 8, w: 9, d: 9, rot: 0, h: 38, st: 1, fh: 38, type: "clocktower", style: "brick", wall: 0x8a4a34, roof: "spire", roofCol: 0x3c4a44, dist: c.dist });
      occupy(c.cx, qz0 - 8, 7);
      treesInRect(qx0 + 24, qz0 + 24, qx1 - 24, qz1 - 24, 18, "park");
      treesInRect(x0 + 10, z0 + 10, x1 - 10, z1 - 10, 26, "park");
      P.landmarks.push({ kind: "university", x: c.cx, z: c.cz, name: P.name + " University" });
    }
    /* THE REGIONAL MALL'S SITE (metro sweep, 2026-12). The hall and its
       anchors stood in two fields of bays kerb to kerb across the whole
       superblock: 3,432 bays a mall, nine malls holding most of the metros'
       32,000 bays, twice what the floor area asks (a regional mall parks
       about 4.5 cars per 1,000 sq ft of floor: ~1,800 here). A real mall's
       site has the parking it needs and gives the rest of the frontage to
       OUTPARCELS: a ring of pad buildings along the arterials (a burger
       place, a bank branch, a sit-down restaurant, a tyre and auto centre,
       an office, a hotel, a cinema), each with its own few bays, with drive
       aisles between them, a planted divider between the pads and the mall's
       field, an entrance plaza and drop-off at the hall's doors, and a
       landscaped strip with trees along the avenue. Per side, from the
       hall's front outward: the plaza, three double rows of bays, the
       divider, the pads, the strip. */
    function mallCell(c) {
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: "mall", dist: c.dist, cell: c.i + "," + c.j });
      const x = c.cx, z = c.cz;
      addBldg({ x: x, z: z, w: 190, d: 60, rot: 0, h: 12, st: 2, fh: 6, type: "mall", style: "strip", wall: 0xd6cfc0, glass: 0x33424c, roof: "flat", shop: true, dist: c.dist });
      addBldg({ x: x - 118, z: z, w: 46, d: 80, rot: 0, h: 14, st: 2, fh: 7, type: "mall", style: "strip", wall: 0xc7b9a2, glass: 0x33424c, roof: "flat", dist: c.dist });
      addBldg({ x: x + 118, z: z, w: 46, d: 80, rot: 0, h: 14, st: 2, fh: 7, type: "mall", style: "strip", wall: 0xbfc4c6, glass: 0x33424c, roof: "flat", dist: c.dist });
      occupy(x, z, 150);
      const name = (P.districts[c.dist] ? P.districts[c.dist].name : P.name);
      P.landmarks.push({ kind: "mall", x: x, z: z, name: name + " Mall" });
      const PADS = [
        { kind: "restaurant", w: 22, d: 15, st: 1, fh: 5.5, type: "strip", wall: 0xc9a57c },
        { kind: "bank", w: 24, d: 17, st: 1, fh: 6, type: "civic", style: "stone", wall: 0xcfc8b8 },
        { kind: "restaurant", w: 30, d: 20, st: 1, fh: 6, type: "strip", wall: 0x9c6b4e },
        { kind: "autocentre", w: 34, d: 18, st: 1, fh: 6.5, type: "strip", wall: 0xb9bcbe },
        { kind: "office", w: 40, d: 18, st: 3, fh: 3.8, type: "office", style: "brick", wall: 0x8a5a44 },
        { kind: "restaurant", w: 20, d: 14, st: 1, fh: 5.5, type: "strip", wall: 0xd8c9a4 },
      ];
      for (const sd of [-1, 1]) {
        const at = function (d) { return z + sd * d; };
        const half = sd < 0 ? z - z0 : z1 - z;                   // the hall's centre line to the pad's edge
        // the entrance plaza and the drop-off at the hall's doors
        P.plazas.push({ x0: x - 66, x1: x + 66, z0: Math.min(at(30), at(46)), z1: Math.max(at(30), at(46)), dist: c.dist, mall: true });
        // the mall's own field: three double rows, then the divider
        const f0 = 48, f1 = Math.min(48 + 60, half - 60);
        if (f1 - f0 > 24) {
          P.parking.push({ x0: x0 + 8, x1: x1 - 8, z0: Math.min(at(f0), at(f1)), z1: Math.max(at(f0), at(f1)), kind: "lot", dist: c.dist, mall: true });
          treesAlong(x0 + 12, at(f1 + 4), x1 - 12, at(f1 + 4), 12, "street");
        }
        // the pads: from the divider out to the landscaped strip on the avenue
        const o0 = f1 + 8, o1 = half - 12, depth = o1 - o0;
        treesAlong(x0 + 6, at(half - 5), x1 - 6, at(half - 5), 11, "street");
        if (depth < 30) continue;
        let px = x0 + 8, k = 0, hotel = false, cinema = false;
        while (px < x1 - 30) {
          const r = h01(seed, px, at(o0), 811 + k);
          // one cinema and one hotel a mall, on opposite sides
          let pd = PADS[((r * PADS.length) | 0) % PADS.length];
          if (!cinema && sd < 0 && k === 2) { pd = { kind: "cinema", w: 64, d: Math.min(44, depth - 14), st: 1, fh: 14, type: "strip", wall: 0x5a5f6a }; cinema = true; }
          if (!hotel && sd > 0 && k === 3) { pd = { kind: "hotel", w: 56, d: 17, st: 5, fh: 3.3, type: "apt", style: "concrete", wall: 0xd9d2c4 }; hotel = true; }
          const pw = Math.max(pd.w + 12, 44);                      // the pad: its building and its own bays
          if (px + pw > x1 - 8) break;
          const bx = px + pw / 2, bd = Math.min(pd.d, depth - 14);
          const bz = at(o1 - 3 - bd / 2);                         // the building on the avenue side, its doors to it
          addBldg({ x: bx, z: bz, w: pd.w, d: bd, rot: 0, h: pd.st * pd.fh, st: pd.st, fh: pd.fh, type: pd.type, style: pd.style || "strip",
            wall: pd.wall, glass: 0x33424c, roof: "flat", shop: pd.type === "strip", face: sd < 0 ? "s" : "n", dist: c.dist, kind: pd.kind, outparcel: true });
          occupy(bx, bz, Math.hypot(pd.w, bd) / 2);
          // its bays between the building and the divider
          const l0 = o0 + 1, l1 = o1 - 3 - bd - 3;
          if (l1 - l0 >= 18) P.parking.push({ x0: px + 2, x1: px + pw - 2, z0: Math.min(at(l0), at(l1)), z1: Math.max(at(l0), at(l1)), kind: "lot", dist: c.dist, outparcel: true });
          // a tree each side of the pad's drive aisle
          if (treeOK(px + pw + 6, at(o1 - 4))) addTree(px + pw + 6, at(o1 - 4), "street");
          px += pw + 12; k++;
        }
      }
    }

    // a subdivision's curving streets need a whole superblock: one a
    // freeway, the river, the rail or the station runs through is laid out
    // on the grid instead (its streets clip cleanly at whatever cuts it)
    function crossed(c) {
      const x0 = c.x0 + 2, x1 = c.x1 - 2, z0 = c.z0 + 2, z1 = c.z1 - 2;
      const fw = corridors.some(function (cr) {
        if (cr.grade) {
          return cr.ax === "x"
            ? (cr.at > c.x0 + 18 && cr.at < c.x1 - 18 && z1 > cr.a0 && z0 < cr.a1)
            : (cr.at > c.z0 + 18 && cr.at < c.z1 - 18 && x1 > cr.a0 && x0 < cr.a1);
        }
        const p = cr.half + 30;
        return cr.ax === "x" ? (x1 > cr.at - p && x0 < cr.at + p && z1 > cr.a0 - p && z0 < cr.a1 + p)
                             : (z1 > cr.at - p && z0 < cr.at + p && x1 > cr.a0 - p && x0 < cr.a1 + p);
      });
      return !!(fw || railHit(x0, z0, x1, z1, 20) || (P.river && boxWet(x0, z0, x1, z1, 30)) || stationHit(x0, z0, x1, z1, 20)
        || obstacleHit(x0 + 60, z0 + 60, x1 - 60, z1 - 60));
    }
    // =================================================================
    //  THE DETROIT PLAN (style "detroit"; nothing below runs for "legacy").
    //  Owner, 2026-09-29: "a real one that has diversity and real facades
    //  and buildings, almost like a New York or Detroit. I like Detroit."
    //  What makes Detroit read as Detroit, as plan:
    //    * the downtown ON the river (the site puts the centre on the bank:
    //      the riverfront avenue is the first arterial, the CBD hugs it);
    //    * RADIAL AVENUES fanning out from downtown over the grid, lined
    //      with two-to-five storey brick main streets (the one diagonal
    //      element in an axis-aligned plan: they are pad streets, like the
    //      suburbs' curving collectors, and their buildings are rotated);
    //    * a city of HOUSES: long blocks of detached brick and frame houses
    //      on narrow lots, elm-lined, with some lots empty and some houses
    //      boarded;
    //    * AUTO-PLANT INDUSTRY: one plant per superblock along the rail and
    //      the river (a multi-storey concrete-and-brick factory on the
    //      street, a sawtooth assembly hall behind it, the powerhouse and
    //      its stacks), a freight yard, grain elevators by the water;
    //    * a park ISLAND in the river, and an elevated downtown LOOP.
    // =================================================================
    const SPOKE_W = 26;
    function cellOf(x, z) {
      let i = -1, j = -1;
      for (let k = 0; k + 1 < xs.length; k++) if (x >= xs[k] && x < xs[k + 1]) { i = k; break; }
      for (let k = 0; k + 1 < zs.length; k++) if (z >= zs[k] && z < zs[k + 1]) { j = k; break; }
      return i < 0 || j < 0 ? null : cellAt(i, j);
    }
    function nodeDist(p) {
      // how far a crossing point sits from the nearest junction on its line
      let onX = false;
      for (const x of xs) if (Math.abs(p.x - x) < 0.01) onX = true;
      let best = 1e9;
      if (onX) for (const z of zs) best = Math.min(best, Math.abs(p.z - z));
      else for (const x of xs) best = Math.min(best, Math.abs(p.x - x));
      return best;
    }
    function spokeOK(c) {
      const u = c.use;
      return (u === "inner" || u === "midtown" || u === "rows" || u === "suburb") && c.free > 0.9
        && (c.x1 - c.x0) > A * 0.8 && (c.z1 - c.z0) > A * 0.8 && !crossed(c);
    }
    function traceSpoke(hub, th) {
      const dx = Math.cos(th), dz = -Math.sin(th);
      const ts = [];
      for (const x of xs) if (Math.abs(dx) > 1e-6) { const t = (x - hub.x) / dx; if (t > 1) ts.push(t); }
      for (const z of zs) if (Math.abs(dz) > 1e-6) { const t = (z - hub.z) / dz; if (t > 1) ts.push(t); }
      ts.sort(function (a, b) { return a - b; });
      const segs = []; let clear = 1e9, len = 0, started = false;
      for (let q = 0; q + 1 < ts.length; q++) {
        const ta = ts[q], tb = ts[q + 1];
        if (tb - ta < 1e-3) return null;                  // through a junction: no
        const tm = (ta + tb) / 2, c = cellOf(hub.x + dx * tm, hub.z + dz * tm);
        if (!c) break;
        if (c.use === "cbd") { if (!started) continue; break; }
        if (!spokeOK(c)) break;
        if (tb - ta < 110) break;                          // a clipped corner is not a block
        started = true;
        const pa = { x: hub.x + dx * ta, z: hub.z + dz * ta }, pb = { x: hub.x + dx * tb, z: hub.z + dz * tb };
        clear = Math.min(clear, nodeDist(pa), nodeDist(pb));
        segs.push({ c: c, pa: pa, pb: pb });
        len += tb - ta;
      }
      return segs.length ? { segs: segs, len: len, clear: clear } : null;
    }
    function detroitSpokes() {
      const hub = spec.hub || { x: cx, z: cz };
      const angs = spec.spokes || [72, 42, 12, -38, -68];
      P.spokes = [];
      angs.forEach(function (deg, k) {
        let best = null;
        for (let d = -9; d <= 9.001; d += 0.5) {
          const tr = traceSpoke(hub, (deg + d) * Math.PI / 180);
          if (!tr || tr.clear < 55) continue;
          // the longest avenue, nearest the asked bearing, clear of junctions
          const sc = tr.len - Math.abs(d) * 6 + Math.min(tr.clear, 120);
          if (!best || sc > best.sc) { best = tr; best.sc = sc; best.deg = deg + d; }
        }
        if (!best || best.len < 380) return;
        for (const sg of best.segs) (sg.c.spokes = sg.c.spokes || []).push({ pa: sg.pa, pb: sg.pb, k: k });
        P.spokes.push({ k: k, deg: r2(best.deg), segs: best.segs });
      });
    }
    function arterialAt(p) {
      for (const s of P.streets) {
        if ((s.k !== "art" && s.k !== "rural") || !s.axis) continue;
        if (s.axis === "x" ? (Math.abs(p.x - s.at) < 0.5 && p.z >= s.a0 - 0.5 && p.z <= s.a1 + 0.5)
                           : (Math.abs(p.z - s.at) < 0.5 && p.x >= s.a0 - 0.5 && p.x <= s.a1 + 0.5)) return s;
      }
      return null;
    }
    function detroitSpokesCheck() {
      for (const sp of P.spokes || []) {
        let n = 0;
        while (n < sp.segs.length && arterialAt(sp.segs[n].pa) && arterialAt(sp.segs[n].pb)) n++;
        for (let q = n; q < sp.segs.length; q++) {
          const c = sp.segs[q].c;
          c.spokes = c.spokes.filter(function (e) { return e.k !== sp.k; });
          if (!c.spokes.length) delete c.spokes;
        }
        sp.segs = sp.segs.slice(0, n);
      }
      P.spokes = (P.spokes || []).filter(function (sp) { return sp.segs.length; }).map(function (sp) {
        let len = 0; for (const g of sp.segs) len += Math.hypot(g.pb.x - g.pa.x, g.pb.z - g.pa.z);
        return { k: sp.k, deg: sp.deg, len: Math.round(len), cells: sp.segs.length,
          from: { x: r2(sp.segs[0].pa.x), z: r2(sp.segs[0].pa.z) }, to: { x: r2(sp.segs[sp.segs.length - 1].pb.x), z: r2(sp.segs[sp.segs.length - 1].pb.z) } };
      });
    }
    function detroitLook(cl, members, look) {
      const h = h01(seed, members[0].i, members[0].j, 104);
      if (cl === "cbd") return LOOKS.cbd[2];                                   // stone and terracotta
      if (cl === "midtown") return h < 0.5 ? LOOKS.midtown[1] : LOOKS.midtown[2];
      if (cl === "inner") return h < 0.6 ? LOOKS.inner[0] : LOOKS.inner[1];     // brick and buff walk-ups
      if (cl === "industrial") return LOOKS.industrial[1];
      if (cl === "hood") {
        let e = 0; for (const m of members) e += m.e;
        return e / members.length < 0.74 ? LOOKS.hood[0] : LOOKS.hood[1];
      }
      return look;
    }
    // ---- a neighbourhood: long blocks, narrow lots, the avenue's main street
    function hoodCell(c) {
      const key = c.i + "," + c.j;
      const x0 = c.x0 + artHalf, x1 = c.x1 - artHalf, z0 = c.z0 + artHalf, z1 = c.z1 - artHalf;
      P.pads.push({ x0: x0, x1: x1, z0: z0, z1: z1, use: "hood", dist: c.dist, cell: key });
      const avenues = [];
      for (const sp of c.spokes || []) {
        const s = addStreet("col", [{ x: r2(sp.pa.x), z: r2(sp.pa.z) }, { x: r2(sp.pb.x), z: r2(sp.pb.z) }], SPOKE_W,
          { cell: key, mouth: true, avenue: true, spoke: sp.k });
        hashStreet(s); avenues.push(s);
      }
      // the residential streets run the way the avenue crosses most squarely
      let alongX = h01(seed, c.i, c.j, 801) < 0.5;
      if (avenues.length) { const a = avenues[0].pts; alongX = Math.abs(a[1].z - a[0].z) > Math.abs(a[1].x - a[0].x); }
      const span = alongX ? (c.z1 - c.z0) : (c.x1 - c.x0);
      const n = Math.max(2, Math.round(span / lerp(76, 90, h01(seed, c.i, c.j, 802))));
      const grid = [];
      // A SKEWED SURVEY (a whole sector of the outer city laid out by another
      // hand, at another angle): the streets run on ONE rotated grid shared
      // by every superblock of the sector, so they line up across the
      // arterials and the two grids meet at them, the way an old town
      // plat meets the section-line roads round it
      const rot = avenues.length ? null : rotSectorAt(c.cx, c.cz);
      if (rot) {
        const th = rot.th + (alongX ? 0 : Math.PI / 2);
        const sets = [{ th: th, sp: rot.sp, ph: rot.ph }, { th: th + Math.PI / 2, sp: rot.cross, ph: rot.ph2 }];
        for (const set of sets) {
          const dx = Math.cos(set.th), dz = Math.sin(set.th), nx = -dz, nz = dx;
          const vs = [c.x0 * nx + c.z0 * nz, c.x1 * nx + c.z0 * nz, c.x0 * nx + c.z1 * nz, c.x1 * nx + c.z1 * nz];
          const v0 = Math.min.apply(null, vs), v1 = Math.max.apply(null, vs);
          for (let v = Math.ceil((v0 - set.ph) / set.sp) * set.sp + set.ph; v < v1; v += set.sp) {
            const seg = clipLine(nx * v, nz * v, dx, dz, c.x0, c.z0, c.x1, c.z1);
            if (!seg || Math.hypot(seg[1].x - seg[0].x, seg[1].z - seg[0].z) < 70) continue;
            const s = landStreet("loc", [{ x: r2(seg[0].x), z: r2(seg[0].z) }, { x: r2(seg[1].x), z: r2(seg[1].z) }], tier.locW - 1, { cell: key, mouth: true });
            if (s) { hashStreet(s); grid.push(s); }
          }
        }
      }
      for (let k = 1; !rot && k < n; k++) {
        const v = r2((alongX ? c.z0 : c.x0) + k * span / n);
        const pts = alongX ? [{ x: c.x0, z: v }, { x: c.x1, z: v }] : [{ x: v, z: c.z0 }, { x: v, z: c.z1 }];
        const s = landStreet("loc", pts, tier.locW - 1, { cell: key, mouth: true });
        if (s) { hashStreet(s); grid.push(s); }
      }
      // the avenue's trees first (between kerb and sidewalk), then its shops
      for (const s of avenues) {
        const a = s.pts[0], b = s.pts[1], L = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / L, tz = (b.z - a.z) / L;
        const off = s.w / 2 + 1.3;
        for (let side = -1; side <= 1; side += 2) treesAlong(a.x + tx * 16 - tz * off * side, a.z + tz * 16 + tx * off * side,
          b.x - tx * 16 - tz * off * side, b.z - tz * 16 + tx * off * side, 12, "avenue");
      }
      for (const s of avenues) mainStreet(s, c);
      const brick = look(c).id === "hood-brick";
      if (rot) {
        // the skewed survey: houses on both street sets, street trees along them
        for (const s of grid) {
          housesAlongD(s, c, brick);
          const a = s.pts[0], b = s.pts[1], L = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, off = s.w / 2 + 1.1;
          for (let side = -1; side <= 1; side += 2) treesAlong(a.x + tx * 14 - tz * off * side, a.z + tz * 14 + tx * off * side, b.x - tx * 14 - tz * off * side, b.z - tz * 14 + tx * off * side, 13, "street");
        }
        return;
      }
      for (const s of grid) {
        housesAlongD(s, c, brick);
        const a = s.pts[0], b = s.pts[1], off = s.w / 2 + 1.1;
        if (alongX) { treesAlong(a.x + 14, a.z - off, b.x - 14, b.z - off, 13, "street"); treesAlong(a.x + 14, a.z + off, b.x - 14, b.z + off, 13, "street"); }
        else { treesAlong(a.x - off, a.z + 14, b.x - off, b.z - 14, 13, "street"); treesAlong(a.x + off, a.z + 14, b.x + off, b.z - 14, 13, "street"); }
      }
    }
    const MAIN_WALLS = [0x8a3b26, 0x7a3524, 0x9b5a3a, 0xb59a74, 0x6b4535, 0xa8906c];
    const mainList = [];
    function mainStreet(s, c) {
      const a = s.pts[0], b = s.pts[1], L = Math.hypot(b.x - a.x, b.z - a.z);
      const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L;
      const lim = { x0: c.x0 + artHalf + PADIN, x1: c.x1 - artHalf - PADIN, z0: c.z0 + artHalf + PADIN, z1: c.z1 - artHalf - PADIN };
      for (let side = -1; side <= 1; side += 2) {
        const nx = -tz * side, nz = tx * side, rot = r2(Math.atan2(-nx, -nz));
        let t = 6;
        while (t < L - 10) {
          const uw = lerp(8, 14, h01(seed, a.x + t, a.z + side, 811));
          const dd = lerp(15, 20, h01(seed, a.z + t, a.x - side, 812));
          // the avenue's kerb, its 3.3 m footway, then the shop's own strip
          const tm = t + uw / 2, off = s.w / 2 + 3.3 + FRONTAGE + 0.05 + dd / 2;
          const x = a.x + tx * tm + nx * off, z = a.z + tz * tm + nz * off;
          t += uw + 0.4;
          const b0 = { x: x, z: z, w: uw, d: dd, rot: rot };
          const cs = obbCorners(b0);
          let inside = true;
          for (const q of cs) if (q.x < lim.x0 || q.x > lim.x1 || q.z < lim.z0 || q.z > lim.z1) inside = false;
          if (!inside) continue;
          // clear of every other street (its edge) by a sidewalk: sample the
          // footprint, the front edge is allowed against its own avenue
          let clearOK = true;
          for (const q of cs.concat([{ x: x, z: z }])) if (roadClearExcept(q.x, q.z, 2.5, s) < 0) clearOK = false;
          if (!clearOK) continue;
          const bx0 = Math.min(cs[0].x, cs[1].x, cs[2].x, cs[3].x), bx1 = Math.max(cs[0].x, cs[1].x, cs[2].x, cs[3].x);
          const bz0 = Math.min(cs[0].z, cs[1].z, cs[2].z, cs[3].z), bz1 = Math.max(cs[0].z, cs[1].z, cs[2].z, cs[3].z);
          if (blocked(bx0, bz0, bx1, bz1, 0)) continue;
          if (nearFw(x, z, Math.hypot(uw, dd) / 2)) continue;   // flats over the shops: the buffer holds
          let hitOther = false;
          for (const o of mainList) if (Math.abs(o.x - x) < 30 && Math.abs(o.z - z) < 30 && obbOverlap(o, b0)) { hitOther = true; break; }
          if (hitOther) continue;
          const hv = h01(seed, x, z, 813);
          if (hv < 0.09) { P.vacant.push({ x: r2(x), z: r2(z), w: r2(uw), d: r2(dd), rot: rot, kind: "lot" }); continue; }
          const st = c.L > 0.47 ? 3 + ((h01(seed, x, z, 814) * 3) | 0) : 2 + ((h01(seed, x, z, 814) * 2) | 0);
          const bb = addBldg({ x: x, z: z, w: uw, d: dd, rot: rot, h: st * 3.6 + 0.9, st: st, fh: 3.6, type: "row", style: "row",
            wall: MAIN_WALLS[(h01(seed, x, z, 815) * MAIN_WALLS.length) | 0], glass: 0x2a333b, roof: "flat", shop: hv > 0.22,
            face: "rot", kind: "mainstreet", era: 1905 + ((h01(seed, x, z, 816) * 26) | 0), vacant: hv < 0.17, dist: c.dist, street: s.id });
          mainList.push(bb);
          occupy(x, z, Math.hypot(uw, dd) / 2);
        }
      }
    }
    // the distance to the nearest street edge, ignoring one street
    function roadClearExcept(x, z, r, skip) {
      let best = 1e9;
      const ix0 = Math.floor((x - r) / SH), ix1 = Math.floor((x + r) / SH), iz0 = Math.floor((z - r) / SH), iz1 = Math.floor((z + r) / SH);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = sHash.get(ix * 100003 + iz); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const e = l[k]; if (e[0] === skip) continue;
          const d = segDist(x, z, e[1].x, e[1].z, e[2].x, e[2].z) - e[0].w / 2;
          if (d < best) best = d;
        }
      }
      return best - r;
    }
    const PADIN = 4.6;                 // pad footway ring (3.3) + a step
    const HOOD_BRICK = [0x8a4a34, 0x7a3f2c, 0x9a5a40, 0x6e3a2a, 0xa0826a], HOOD_WOOD = [0xb9b3a4, 0xcfc2a6, 0x8a9a8c, 0xa9b4b8, 0xd8d2c2, 0x9a8a6c, 0x7f8f98];
    function housesAlongD(s, c, brick) {
      const a = s.pts[0], b = s.pts[1], L = Math.hypot(b.x - a.x, b.z - a.z), half = s.w / 2;
      const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, nx = -tz, nz = tx;
      const front = lerp(11.5, 13.5, h01(seed, c.i, c.j, 820));
      for (let t = front * 0.5; t < L; t += front) {
        const px = a.x + tx * t, pz = a.z + tz * t;
        for (let side = -1; side <= 1; side += 2) placeHouseD(px, pz, nx * side, nz * side, half, c, brick, s.id);
      }
    }
    function placeHouseD(px, pz, nx, nz, half, c, brick, sid) {
      const w = lerp(7.2, 9.6, h01(seed, px, pz, 822)), d = lerp(10, 12.5, h01(seed, pz, px, 823));
      const setback = lerp(5, 7, h01(seed, px, pz, 824));
      const off = half + setback + d / 2, x = px + nx * off, z = pz + nz * off;
      const rad = Math.hypot(w, d) / 2 + 1.0;
      if (roadClear(x, z, Math.hypot(w, d) / 2 + 2) < 0) return;
      if (occupied(x, z, rad)) return;
      const lx0 = c.x0 + artHalf + PADIN + 2, lx1 = c.x1 - artHalf - PADIN - 2, lz0 = c.z0 + artHalf + PADIN + 2, lz1 = c.z1 - artHalf - PADIN - 2;
      if (x - rad < lx0 || x + rad > lx1 || z - rad < lz0 || z + rad > lz1) return;
      if (blocked(x - rad, z - rad, x + rad, z + rad, 2)) return;
      if (nearFw(x, z, rad)) { freewayVerge(x, z); return; }
      if (beyondEdge(x, z)) return;
      const rot = r2(Math.atan2(-nx, -nz));
      const hv = h01(seed, x, z, 821);
      // an empty lot: the house is gone, the yard trees stayed
      if (hv < 0.11) {
        P.vacant.push({ x: r2(x), z: r2(z), w: r2(w), d: r2(d), rot: rot, kind: "house" });
        occupy(x, z, rad);
        if (h01(seed, x, z, 825) < 0.5 && treeOK(x, z)) { addTree(x, z, "yard"); P.trees[P.trees.length - 1].street = sid; }
        return;
      }
      const st = brick ? 2 : (h01(seed, x, z, 826) < 0.55 ? 2 : 1);
      const walls = brick ? HOOD_BRICK : HOOD_WOOD, roofs = look(c).roofs || [0x3d3a36];
      addBldg({ x: x, z: z, w: w, d: d, rot: rot, h: st * 3.0, st: st, fh: 3.0, type: "house", style: "house",
        wall: walls[(h01(seed, x, z, 827) * walls.length) | 0], roofCol: roofs[(h01(seed, x, z, 828) * roofs.length) | 0],
        roof: h01(seed, x, z, 829) < 0.78 ? "gable" : "hip", garage: false, face: "rot", dist: c.dist,
        drive: { x: px + nx * (half + setback * 0.5), z: pz + nz * (half + setback * 0.5) }, street: sid,
        kind: brick ? "house-brick" : "house-wood", era: brick ? 1915 + ((h01(seed, x, z, 830) * 14) | 0) : 1900 + ((h01(seed, x, z, 830) * 26) | 0),
        vacant: hv < 0.18 });
      occupy(x, z, rad);
      const bx = x - nx * (d / 2 + 6), bz = z - nz * (d / 2 + 6);
      if (h01(seed, bx, bz, 831) < 0.45 && treeOK(bx, bz)) { addTree(bx, bz, "yard"); P.trees[P.trees.length - 1].street = sid; }
    }
    // ---- a plant: the factory on the street, the assembly hall behind it,
    //      the powerhouse and its stacks; by the water, grain elevators
    let elevators = 0;
    function plantBlock(blk, x0, z0, x1, z1, c) {
      const W = x1 - x0, D = z1 - z0;
      if (W < 140 || D < 140) { industrialBlock(blk, x0, z0, x1, z1, c); return; }
      const alongX = W >= D, LA = alongX ? W : D, LB = alongX ? D : W, A0 = alongX ? x0 : z0, B0 = alongX ? z0 : x0;
      const hh = h01(seed, x0, z0, 841);
      const flip = hh < 0.5;                           // which long street the factory fronts
      // (along a0..a1, across b0..b1) -> a building rect; across measured from the front
      const front = frontOf(x0, z0, x1, z1);   // the works' street walls behind their front strip
      const put = function (a0, a1, b0, b1, extra) {
        const bf0 = flip ? B0 + LB - b1 : B0 + b0, bf1 = flip ? B0 + LB - b0 : B0 + b1;
        const r = front(alongX ? { x0: A0 + a0, x1: A0 + a1, z0: bf0, z1: bf1 } : { x0: bf0, x1: bf1, z0: A0 + a0, z1: A0 + a1 });
        const b = Object.assign({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, rot: 0, dist: c.dist }, extra);
        if (blocked(r.x0, r.z0, r.x1, r.z1, 0)) return null;
        addBldg(b); occupy(b.x, b.z, Math.hypot(b.w, b.d) / 2);
        return b;
      };
      const nearWater = P.river && riverDist((x0 + x1) / 2, (z0 + z1) / 2) < P.river.half + 520;
      const nearRail = !!railHit(x0 - 120, z0 - 120, x1 + 120, z1 + 120, 0);
      let a = LA * 0.05;
      if (nearWater && nearRail && elevators < 2) {
        // GRAIN ELEVATORS: two rows of silos and the headhouse at their end
        // (grainElevator, below: the same builder as every town's)
        elevators++;
        const n = 8, a1 = a;
        grainElevator(function (p0, p1, q0, q1, rec) { return put(a1 + p0, a1 + p1, q0, q1, rec); },
          { n: n, b0: 8, siloH: 36, headH: 52, era: 1924 });
        P.landmarks.push({ kind: "elevator", x: alongX ? A0 + a + 60 : B0 + 20, z: alongX ? B0 + 20 : A0 + a + 60, name: P.name + " Grain Elevator" });
        a += n * 9.3 + 30;
      } else {
        // THE FACTORY: four to six storeys of concrete frame and brick on the street
        const fl = Math.min(LA - a - LA * 0.05, LA * lerp(0.62, 0.86, hh)), fd = Math.min(62, LB * 0.18);
        const st = 4 + ((h01(seed, x0, z0, 842) * 3) | 0);
        put(a, a + fl, 0, fd, { h: st * 4.4, st: st, fh: 4.4, type: "office", style: "brick", wall: h01(seed, x0, z0, 843) < 0.5 ? 0x7a3a28 : 0x9a8f7c,
          glass: 0x33404a, roof: "flat", kind: "factory", era: 1908 + ((h01(seed, x0, z0, 844) * 18) | 0) });
      }
      // THE ASSEMBLY HALL: one storey of sawtooth roof, a quarter-mile long
      const fdU = Math.min(62, LB * 0.18);
      const sa0 = LA * 0.06, sa1 = LA * lerp(0.7, 0.94, h01(seed, x1, z1, 845)), sb0 = fdU + 16, sb1 = sb0 + LB * lerp(0.36, 0.5, h01(seed, x1, z0, 846));
      put(sa0, sa1, sb0, sb1, { h: lerp(11, 15, h01(seed, x0, z1, 847)), st: 1, fh: 13, type: "ware", style: "brick", wall: 0x8c6a52,
        glass: 0x40505a, roof: "saw", kind: "plant-shed", era: 1920 + ((h01(seed, x0, z1, 848) * 20) | 0) });
      // yards between the hall and the far street
      if (LB - sb1 > 40) {
        const ya = alongX ? { x0: A0 + sa0, x1: A0 + sa1 } : null;
        const yb0 = flip ? B0 : B0 + sb1 + 6, yb1 = flip ? B0 + LB - sb1 - 6 : B0 + LB;
        P.parking.push(alongX ? { x0: ya.x0, x1: ya.x1, z0: yb0, z1: yb1, kind: "yard", dist: c.dist } : { x0: yb0, x1: yb1, z0: A0 + sa0, z1: A0 + sa1, kind: "yard", dist: c.dist });
      }
      // THE POWERHOUSE and its stacks, in the far corner
      if (h01(seed, x1, z1, 849) < 0.7 && LA - sa1 > 60) {
        const pa = sa1 + 12, pb = LB - 44;
        if (put(pa, pa + 36, pb, pb + 26, { h: 19.5, st: 3, fh: 6.5, type: "office", style: "brick", wall: 0x7a3a28, glass: 0x33404a, roof: "flat", kind: "powerhouse", era: 1916 })) {
          const ns = 2 + ((h01(seed, x1, z1, 850) * 2) | 0);
          for (let k = 0; k < ns; k++) put(pa + 4 + k * 10, pa + 9.5 + k * 10, pb - 12, pb - 6.5,
            { h: lerp(46, 64, h01(seed, x1 + k, z1, 851)), st: 1, fh: 10, type: "tank", style: "metal", wall: 0x8a7e72, roof: "dome", kind: "stack", era: 1916 });
        }
      }
    }
    // ---- the park island: lawn, paths and woods between the two arms
    function islandPark() {
      const I = P.river.island, al = P.river.along;
      let cmin = 1e9, cmax = -1e9;
      for (let a = I.a0; a <= I.a1; a += 20) { const c = I.cAt(a) + I.off; cmin = Math.min(cmin, c); cmax = Math.max(cmax, c); }
      const q0 = cmax - (I.half - 16), q1 = cmin + (I.half - 16);
      if (q1 - q0 < 40) return;
      // cut where an arterial crosses the island (it runs over it at grade)
      const cuts = [];
      for (const s of P.streets) if (s.k === "art" && s.axis === (al === "z" ? "z" : "x") && s.at > I.a0 - 20 && s.at < I.a1 + 20) cuts.push([s.at - s.w / 2 - 2, s.at + s.w / 2 + 2]);
      cuts.sort(function (p, q) { return p[0] - q[0]; });
      let a = I.a0 + 20; const pieces = [];
      for (const k of cuts) { if (k[0] - a > 60) pieces.push([a, k[0]]); a = Math.max(a, k[1]); }
      if (I.a1 - 20 - a > 60) pieces.push([a, I.a1 - 20]);
      pieces.forEach(function (pc, k) {
        const r = al === "z" ? { x0: q0, x1: q1, z0: pc[0], z1: pc[1] } : { x0: pc[0], x1: pc[1], z0: q0, z1: q1 };
        const hc = cellOf((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), dist = hc ? hc.dist : 0;
        P.pads.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, use: "park", dist: dist, cell: "island-" + k });
        P.parks.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, kind: "park", dist: dist });
        const X0 = r.x0 + PADIN + 3, X1 = r.x1 - PADIN - 3, Z0 = r.z0 + PADIN + 3, Z1 = r.z1 - PADIN - 3;
        // a tree-lined perimeter walk and a wood at each end
        treesAlong(X0, Z0, X1, Z0, 12, "avenue"); treesAlong(X0, Z1, X1, Z1, 12, "avenue");
        treesAlong(X0, Z0 + 12, X0, Z1 - 12, 12, "avenue"); treesAlong(X1, Z0 + 12, X1, Z1 - 12, 12, "avenue");
        const long = al === "z" ? (Z1 - Z0) : (X1 - X0);
        if (long > 140) {
          const w0 = al === "z" ? { x0: X0 + 12, x1: X1 - 12, z0: Z0 + 14, z1: Z0 + 14 + long * 0.28 } : { x0: X0 + 14, x1: X0 + 14 + long * 0.28, z0: Z0 + 12, z1: Z1 - 12 };
          treesInRect(w0.x0, w0.z0, w0.x1, w0.z1, 9, "park");
        }
      });
      if (pieces.length) {
        const m = (I.a0 + I.a1) / 2, c = I.cAt(m) + I.off;
        P.landmarks.push({ kind: "park", x: al === "z" ? r2(c) : m, z: al === "z" ? m : r2(c), name: I.name });
      }
    }
    // ---- kinds and years
    function detroitTags() {
      // the riverfront glass cluster: the five downtown towers nearest the water
      // (on the downtown's own bank)
      const bankOf = function (x, z) {
        if (!P.river) return 0;
        let best = null, bd = 1e9;
        for (const p of P.river.pts) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
        return P.river.along === "z" ? Math.sign(x - best.x) : Math.sign(z - best.z);
      };
      const hubBank = bankOf(cx, cz);
      const tw = P.bldgs.filter(function (b) { return b.type === "tower" && Math.hypot(b.x - cx, b.z - cz) < 560 && bankOf(b.x, b.z) === hubBank; });
      tw.sort(function (p, q) { return riverDist(p.x, p.z) - riverDist(q.x, q.z); });
      const cl = LOOKS.cbd[0];
      for (const b of tw.slice(0, 5)) {
        b.kind = "glass-cluster"; b.era = 1977; b.style = "glass"; b.wall = cl.walls[(h01(seed, b.x, b.z, 861) * cl.walls.length) | 0]; b.glass = cl.glass;
        if (b.roof === "crown") b.roof = "flat";
      }
      for (const b of P.bldgs) {
        if (b.kind) continue;
        const r = h01(seed, b.x, b.z, 862);
        if (b.type === "tower") { b.kind = "prewar-tower"; b.era = 1913 + ((r * 19) | 0); }
        else if (b.type === "apt") { b.kind = "apartment"; b.era = 1912 + ((r * 18) | 0); }
        else if (b.type === "office") b.era = 1920 + ((r * 12) | 0);
        else if (b.type === "row") b.era = 1895 + ((r * 25) | 0);
        else if (b.type === "ware" || b.type === "tank") { b.kind = b.type === "ware" ? "plant-shed" : "tank"; b.era = 1925 + ((r * 30) | 0); }
        else if (b.type === "house") { b.kind = "house-wood"; b.era = 1920 + ((r * 30) | 0); }
        else if (b.type === "civic" || b.type === "pavilion" || b.type === "clocktower") b.era = 1915 + ((r * 15) | 0);
        else if (b.type === "strip" || b.type === "mall") b.era = 1962 + ((r * 25) | 0);
        else if (b.type === "stadium") b.era = 2002;
        else b.era = 1920;
      }
    }
    // ---- the elevated downtown loop: a guideway over the kerb of the
    //      arterials round the downtown, columns on the sidewalk, stations
    function planMover() {
      const hx = cx, hz = cz, M = spec.mover === true ? {} : spec.mover;
      const near = function (list, v) { let b = null; for (const q of list) if (b == null || Math.abs(q - v) < Math.abs(b - v)) b = q; return b != null && Math.abs(b - v) < 30 ? b : null; };
      // (in superblocks from the hub: the downtown the loop rings)
      const xw = near(xs, hx - A * (M.west != null ? M.west : 0.5)), xe = near(xs, hx + A * (M.east != null ? M.east : 1.5)),
        zn = near(zs, hz - A * (M.north != null ? M.north : 1.5)), zsv = near(zs, hz + A * (M.south != null ? M.south : 1.5));
      if (xw == null || xe == null || zn == null || zsv == null) return;
      // all four sides must be continuous arterial
      const covered = function (axis, at, a0, a1) {
        return P.streets.some(function (s) { return s.k === "art" && s.axis === axis && Math.abs(s.at - at) < 0.5 && s.a0 <= a0 + 0.5 && s.a1 >= a1 - 0.5; });
      };
      if (!covered("x", xw, zn, zsv) || !covered("x", xe, zn, zsv) || !covered("z", zn, xw, xe) || !covered("z", zsv, xw, xe)) return;
      // THE GUIDEWAY RUNS OVER THE ARTERIALS' CENTRE LINES (the columns in
      // the middle of the road, between the inner lanes, like a median),
      // turning over the junctions on 14 m curves: over the centre it never
      // meets a lamp (they stand at the kerbs), a street tree or a facade.
      const CR = 14;
      const X0 = xw, X1 = xe, Z0 = zn, Z1 = zsv, hx0 = (X0 + X1) / 2, hz0 = (Z0 + Z1) / 2;
      const pts = [];
      const corner = function (ccx, ccz, a0) { for (let k = 0; k <= 4; k++) { const a = a0 + (k / 4) * Math.PI / 2; pts.push({ x: r2(ccx + Math.cos(a) * CR), z: r2(ccz + Math.sin(a) * CR) }); } };
      corner(X1 - CR, Z0 + CR, -Math.PI / 2); corner(X1 - CR, Z1 - CR, 0); corner(X0 + CR, Z1 - CR, Math.PI / 2); corner(X0 + CR, Z0 + CR, Math.PI);
      // where something crosses or meets the ring, no column: every junction
      // on it, and the mouth of every pad street (the radial avenues) on it
      const keep = [];
      const onRing = function (x, z) {
        return ((Math.abs(x - X0) < 0.6 || Math.abs(x - X1) < 0.6) && z >= Z0 - 1 && z <= Z1 + 1) || ((Math.abs(z - Z0) < 0.6 || Math.abs(z - Z1) < 0.6) && x >= X0 - 1 && x <= X1 + 1);
      };
      for (const j of P.junctions) if (onRing(j.x, j.z)) keep.push({ x: j.x, z: j.z, r: Math.max(j.wa, j.wb) / 2 + 6 });
      for (const st of P.streets) if (!st.axis) for (const e of [st.pts[0], st.pts[st.pts.length - 1]]) {
        // a mouth ends on the arterial's centre line or its kerb
        for (const q of [[X0, null], [X1, null], [null, Z0], [null, Z1]]) {
          const d = q[0] != null ? Math.abs(e.x - q[0]) : Math.abs(e.z - q[1]);
          if (d < tier.artW / 2 + 1 && onRing(q[0] != null ? q[0] : e.x, q[1] != null ? q[1] : e.z)) keep.push({ x: q[0] != null ? q[0] : e.x, z: q[1] != null ? q[1] : e.z, r: st.w / 2 + 8 });
        }
      }
      const colFree = function (x, z) {
        for (const k of keep) if (Math.abs(x - k.x) < k.r && Math.abs(z - k.z) < k.r) return false;
        if (P.river && wet(x, z, 4)) return false;
        return true;
      };
      const cols = [];
      let total = 0, last = -1e9;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n], L = Math.hypot(q.x - p.x, q.z - p.z);
        if (L < 1e-6) continue;
        const straight = L > CR * 2;                     // the runs between the corner curves
        const tx = (q.x - p.x) / L, tz = (q.z - p.z) / L;
        if (straight) for (let s = 6; s < L - 6; s += 2) {
          const x = p.x + tx * s, z = p.z + tz * s;
          if (total + s - last >= 28 && colFree(x, z)) { cols.push({ x: r2(x), z: r2(z) }); last = total + s; }
        }
        total += L;
      }
      // the lamps metro_ground stands at the kerbs (its rule: every 36 m along
      // an arterial, alternate sides) — a stair tower keeps clear of them
      const lampNear = function (axis, at, along, side) {
        const sp = 36, off = at % 7;
        const k0 = Math.floor((along - off) / sp) - 1;
        for (let k = k0; k <= k0 + 3; k++) {
          const a = k * sp + off, sd = (k & 1) ? 1 : -1;
          if (sd === side && Math.abs(a - along) < 2.6) return true;
        }
        return false;
      };
      // stations: the middle of the north, east and south runs, a glazed box
      // round the track; its stair tower on the sidewalk beside it
      const stations = [];
      const mk = function (x, z, yaw, name) {
        const along = { x: Math.sin(yaw), z: Math.cos(yaw) }, across = { x: along.z, z: -along.x };
        const axis = Math.abs(along.x) < 0.5 ? "x" : "z", at = axis === "x" ? x : z;   // the arterial's fixed coordinate
        // (metro sweep, 2026-12) the station is 34 m long and 13 m wide over
        // the street; its STAIR TOWER is a real one: a scissor stair and a
        // lift in a 4.8 x 7.6 m glazed frame on the pavement, its inner face
        // just past the kerb, near enough along the station for a bridge
        // from its top landing to the platform (metro_structs.js builds it)
        const st = { x: r2(x), z: r2(z), yaw: r2(yaw), len: 34, wid: 13, stair: null, name: name };
        const SW = 4.8, SD = 7.6, u = tier.artW / 2 + 0.4 + SW / 2;
        search: for (const d of [9, -9, 12, -12, 6, -6, 14, -14]) for (const side of [1, -1]) {
          const sx = x + along.x * d + across.x * u * side, sz = z + along.z * d + across.z * u * side;
          const al = axis === "x" ? sz : sx;
          // which kerb (in metro_ground's sense: +1 = the +u side of the street)
          const gside = (axis === "x" ? sx - at : sz - at) > 0 ? 1 : -1;
          if (lampNear(axis, at, al - 3.2, gside) || lampNear(axis, at, al, gside) || lampNear(axis, at, al + 3.2, gside)) continue;
          let clear = true;
          for (const k of keep) if (Math.abs(sx - k.x) < k.r + SD / 2 && Math.abs(sz - k.z) < k.r + SD / 2) clear = false;
          for (const b of P.bldgs) {
            if (Math.abs(b.x - sx) > 90 || Math.abs(b.z - sz) > 90) continue;
            if (obbOverlap({ x: sx, z: sz, w: SW + 1, d: SD + 1, rot: yaw }, b)) { clear = false; break; }
          }
          if (!clear) continue;
          st.stair = { x: r2(sx), z: r2(sz), w: SW, d: SD };
          break search;
        }
        stations.push(st);
      };
      // a station stands where 40 m of the run are clear of every junction
      // and mouth, as near the middle of its side as that allows
      const place = function (x, z, yaw, lo, hi, name) {
        const alongX = Math.abs(Math.sin(yaw)) > 0.5, c0 = alongX ? x : z;
        for (let k = 0; k < 80; k++) for (const sg of [1, -1]) {
          const c = c0 + sg * k * 5;
          if (c - 20 < lo + CR + 4 || c + 20 > hi - CR - 4) continue;
          const px = alongX ? c : x, pz = alongX ? z : c;
          let ok = true;
          for (const q of keep) {
            const dAl = alongX ? Math.abs(q.x - px) : Math.abs(q.z - pz), dAc = alongX ? Math.abs(q.z - pz) : Math.abs(q.x - px);
            if (dAc < q.r && dAl < q.r + 20) { ok = false; break; }
          }
          if (ok) { mk(px, pz, yaw, name); return; }
        }
      };
      place(hx0, Z0, Math.PI / 2, X0, X1, "North");
      place(X1, hz0, 0, Z0, Z1, "East");
      place(hx0, Z1, Math.PI / 2, X0, X1, "South");
      // no tree under the deck's edge or in a stair tower
      P.trees = P.trees.filter(function (t) {
        for (const st of stations) if (st.stair && Math.abs(t.x - st.stair.x) < 6.5 && Math.abs(t.z - st.stair.z) < 6.5) return false;
        return true;
      });
      P.structs = P.structs || {};
      P.structs.mover = { pts: pts, closed: true, deckY: 8.2, depth: 1.5, width: 5.0, cols: cols, stations: stations, length: Math.round(total),
        rect: { x0: xw, x1: xe, z0: zn, z1: zsv } };
      P.landmarks.push({ kind: "mover", x: r2(hx0), z: r2(hz0), name: P.name + " Downtown Loop" });
    }
    // run the cells
    for (const c of cells) {
      // the superblock a ring city's old town stands in: its collar
      if (spec.collar && (c.use === "cbd" || c.use === "midtown" || c.use === "inner" || c.use === "rows") && coreHit(c.x0, c.z0, c.x1, c.z1, 0) && collarCore(c)) continue;
      if (c.use === "cbd") gridCell(c, tier.pitch, tier.pitch, "cbd");
      else if (c.use === "midtown") gridCell(c, tier.pitch, tier.pitch, "midtown");
      else if (c.use === "inner") gridCell(c, tier.pitch, tier.pitch * 1.3, "inner");
      else if (c.use === "rows") gridCell(c, tier.pitch, (c.z1 - c.z0) / 2, "rows");
      else if (c.use === "industrial") gridCell(c, (c.x1 - c.x0) / (DET ? 1 : 2), (c.z1 - c.z0) / (DET ? 1 : 2), "industrial");
    }
    if (DET) for (const c of cells) if (c.use === "hood") {
      // a neighbourhood a freeway, the rail or the river runs through is laid
      // out as terraces on the grid (its streets clip at the cut)
      if (!c.spokes && crossed(c)) gridCell(c, tier.pitch, (c.z1 - c.z0) / 2, "rows");
      else hoodCell(c);
    }
    if (DET && P.river && P.river.island) islandPark();
    for (const c of cells) {
      if (c.use === "suburb" && crossed(c)) gridCell(c, tier.pitch, (c.z1 - c.z0) / 2, "rows");
      else if (c.use === "suburb") suburbCell(c);
      else if (c.use === "mall") mallCell(c);
      else if (c.use === "park") parkCell(c);
      else if (c.use === "stadium") stadiumCell(c);
      else if (c.use === "campus") campusCell(c);
    }
    for (const c of cells) if (c.use === "exurb" || c.use === "farm") { if (c.use === "exurb") exurbCell(c); else fieldsIn(c, c.x0 + 8, c.z0 + 8, c.x1 - 8, c.z1 - 8); }

    // ---------------------------------------------------------------
    // 8. STREET TREES on the grid districts (rows handled in rowBlock)
    // ---------------------------------------------------------------
    for (const s of P.streets) {
      if (s.k !== "loc" && s.k !== "art") continue;
      const cell = s.cell ? s.cell.split(",").map(Number) : null;
      // arterials: trees in the inner-ring and midtown verges only
      if (s.k === "art") {
        const mid = { x: (s.pts[0].x + s.pts[1].x) / 2, z: (s.pts[0].z + s.pts[1].z) / 2 };
        const L = landValue(mid.x, mid.z);
        if (L < 0.47 || L > 0.8) continue;
      } else if (cell) {
        const c = cellAt(cell[0], cell[1]);
        if (!c || (c.use !== "inner" && c.use !== "midtown")) continue;
      }
      const a = s.pts[0], b = s.pts[1];
      const off = s.w / 2 + 1.1;
      if (s.axis === "x") { treesAlong(a.x - off, a.z + 6, b.x - off, b.z - 6, 12, "street"); treesAlong(a.x + off, a.z + 6, b.x + off, b.z - 6, 12, "street"); }
      else { treesAlong(a.x + 6, a.z - off, b.x - 6, b.z - off, 12, "street"); treesAlong(a.x + 6, a.z + off, b.x - 6, b.z + off, 12, "street"); }
    }

    // ---------------------------------------------------------------
    // 9. CROSSINGS: bridges over the river, overpasses over the freeways,
    //    diamond interchanges, the station on the rail
    // ---------------------------------------------------------------
    for (const s of P.streets) {
      if (s.pts.length !== 2 || !(s.k === "art" || s.k === "rural" || s.k === "loc")) continue;
      const a = s.pts[0], b = s.pts[1];
      // river crossings: sample along
      if (P.river) {
        const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 6);
        let inW = false, w0 = 0;
        for (let k = 0; k <= n; k++) {
          const t = k / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
          const w = riverDist(x, z) < P.river.half + 10;
          if (w && !inW) { inW = true; w0 = t * L; }
          if (!w && inW) {
            inW = false;
            P.bridges.push({ street: s.id, axis: s.axis, at: s.at, a0: (s.axis === "x" ? a.z : a.x) + w0 - 8, a1: (s.axis === "x" ? a.z : a.x) + t * L + 8, w: s.w, k: s.k });
          }
        }
      }
      // freeway overpasses (arterials and rural roads only — locals were cut)
      for (const c of corridors) {
        if (c.grade) continue;                        // an ordinary road is crossed at grade
        if (c.ax === s.axis) continue;                // parallel: never crosses
        const along = c.at;                            // where the freeway cuts this street
        const sa0 = Math.min(s.axis === "x" ? a.z : a.x, s.axis === "x" ? b.z : b.x), sa1 = Math.max(s.axis === "x" ? a.z : a.x, s.axis === "x" ? b.z : b.x);
        if (along < sa0 || along > sa1) continue;
        if (s.at < c.a0 - c.half || s.at > c.a1 + c.half) continue;
        // the street a freeway ENDS on (its `docks`): the deck tees into it at
        // grade, a junction, not a bridge over the freeway's end
        if (c.docks && c.docks.some(function (d) { return Math.abs(s.at - d) <= s.w / 2 + 2; })) continue;
        P.overpasses.push({ street: s.id, axis: s.axis, at: s.at, over: c.name, fwAxis: c.ax, fwAt: c.at, a0: along - c.half - 6, a1: along + c.half + 6, w: s.w, k: s.k });
      }
    }
    // a ramp is 90 m, or as long as the next street across leaves it (never under 60: one in eight)
    for (const o of P.overpasses) {
      let room = 90;
      for (const t of P.streets) {
        if (!t.axis || t.axis === o.axis || t.pts.length !== 2) continue;
        const lo = Math.min(t.a0, t.a1), hi = Math.max(t.a0, t.a1), h = t.w / 2;
        if (o.at < lo - 1 || o.at > hi + 1) continue;
        const d = t.at > o.a1 ? t.at - h - o.a1 : t.at < o.a0 ? o.a0 - t.at - h : 1e9;
        if (d < room + 3) room = d - 3;
      }
      o.ramp = Math.max(60, r2(room));
    }
    // diamond interchanges: the overpasses nearest the CBD and the midtown,
    // one per freeway leg (never two within 1.2 km on one leg)
    (function pickInterchanges() {
      const byFw = {};
      // (a freeway that only country roads cross, along a city's edge, needs its way in too: the capital had three
      // bridges over the Valley Highway and no ramp on any of them)
      const legOf = function (o) { return o.over + "|" + o.fwAt; }, big = new Set();
      for (const o of P.overpasses) if (o.k === "art") big.add(legOf(o));
      for (const o of P.overpasses) if (o.k === "art" || (o.k === "rural" && !big.has(legOf(o)))) (byFw[legOf(o)] = byFw[legOf(o)] || []).push(o);
      for (const key in byFw) {
        const list = byFw[key].slice().sort(function (p, q) {
          const pp = p.axis === "x" ? { x: p.at, z: p.fwAt } : { x: p.fwAt, z: p.at };
          const qq = q.axis === "x" ? { x: q.at, z: q.fwAt } : { x: q.fwAt, z: q.at };
          return -landValue(pp.x, pp.z) + landValue(qq.x, qq.z);
        });
        const picked = [];
        for (const o of list) {
          if (picked.length >= 3) break;
          if (picked.some(function (p) { return Math.abs(p.at - o.at) < 1200; })) continue;
          picked.push(o);
          const x = o.axis === "x" ? o.at : o.fwAt, z = o.axis === "x" ? o.fwAt : o.at;
          P.interchanges.push({ x: x, z: z, fwAxis: o.fwAxis, fwName: o.over, street: o.street, artAxis: o.axis, half: 15.3 });
          o.interchange = true;
        }
      }
    })();
    // Remove rowhouses / apartments whose front midpoint sits against an overpass ramp
    if (P.overpasses.length) {
      const ovByStreet = new Map();
      for (const o of P.overpasses) {
        let l = ovByStreet.get(o.street);
        if (!l) ovByStreet.set(o.street, l = []);
        l.push(o);
      }
      P.bldgs = P.bldgs.filter(function (b) {
        if ((b.type !== "row" && b.type !== "apt") || b.street == null) return true;
        const ovs = ovByStreet.get(b.street);
        if (!ovs) return true;
        for (const o of ovs) {
          let fx = b.x, fz = b.z;
          if (b.face === "s") fz = b.z - b.d / 2;
          else if (b.face === "n") fz = b.z + b.d / 2;
          else if (b.face === "w") fx = b.x - b.w / 2;
          else if (b.face === "e") fx = b.x + b.w / 2;
          else if (o.axis === "x") fx = b.x < o.at ? b.x + b.w / 2 : b.x - b.w / 2;
          else fz = b.z < o.at ? b.z + b.d / 2 : b.z - b.d / 2;
          const d = o.axis === "x"
            ? segDist(fx, fz, o.at, o.a0 - o.ramp - 2, o.at, o.a1 + o.ramp + 2)
            : segDist(fx, fz, o.a0 - o.ramp - 2, o.at, o.a1 + o.ramp + 2, o.at);
          if (d <= 18) return false;
        }
        return true;
      });
    }
    // THE DETROIT PLAN (4): who built what, and when (plan data the facade
    // pass reads: kind, era, vacant) — and the riverfront glass cluster,
    // whose tallest tower is the skyline's crown
    if (DET) detroitTags();
    // the tallest tower is the CBD's crown — tag it
    let tallest = null;
    for (const b of P.bldgs) if (b.type === "tower" && (!DET || b.kind === "glass-cluster") && (!tallest || b.h > tallest.h)) tallest = b;
    if (tallest && tallest.st < coreStoreys && spec.tier === "metro") {
      // the crown of the skyline is built to the city's full height
      const k = coreStoreys / tallest.st;
      for (const t of tallest.tiers) { if (t.part === "shaft") { t.y0 = t.y0 === tallest.tiers[0].y1 ? t.y0 : t.y0 * k; t.y1 *= k; } }
      tallest.st = coreStoreys; tallest.h = r2(coreStoreys * tallest.fh);
      tallest.tiers[tallest.tiers.length - 1].y1 = tallest.h;
    }
    if (tallest) { tallest.roof = "spire"; tallest.landmark = true; P.landmarks.push({ kind: "tower", x: tallest.x, z: tallest.z, name: P.name + " Tower", h: tallest.h }); }

    // ---------------------------------------------------------------
    // 10. JUNCTIONS (grid street crossings: art x art, art x loc, loc x loc)
    // ---------------------------------------------------------------
    const V = P.streets.filter(function (s) { return s.pts.length === 2 && s.axis === "x"; });
    const H = P.streets.filter(function (s) { return s.pts.length === 2 && s.axis === "z"; });
    const hb = new Map();
    for (const h of H) { const k = Math.round(h.at); let l = hb.get(k); if (!l) hb.set(k, l = []); l.push(h); }
    for (const v of V) {
      for (const [zk, list] of hb) {
        if (zk < v.a0 - 1 || zk > v.a1 + 1) continue;
        for (const h of list) {
          if (v.at < h.a0 - 1 || v.at > h.a1 + 1) continue;
          P.junctions.push({ x: v.at, z: h.at, a: v.id, b: h.id, ka: v.k, kb: h.k, wa: v.w, wb: h.w });
        }
      }
    }
    // ---------------------------------------------------------------
    // 11. ONE NETWORK. A street that cannot reach the arterials (its
    //     arterial was cut by a compound's fence, a mouth that met nothing)
    //     is not built, and neither is a house that fronts only it: a
    //     subdivision nobody can drive into is not a place.
    // ---------------------------------------------------------------
    (function pruneStreets() {
      const S = P.streets, idx = new Map();
      S.forEach(function (s, i) { idx.set(s.id, i); });
      const par = S.map(function (_, i) { return i; });
      function f(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
      function u(a, b) { const ra = f(a), rb = f(b); if (ra !== rb) par[ra] = rb; }
      for (const j of P.junctions) u(idx.get(j.a), idx.get(j.b));
      S.forEach(function (s, i) {
        for (const e of [s.pts[0], s.pts[s.pts.length - 1]]) {
          const l = sHash.get(Math.floor(e.x / SH) * 100003 + Math.floor(e.z / SH));
          if (!l) continue;
          for (const q of l) { if (q[0] === s || !idx.has(q[0].id)) continue; if (segDist(e.x, e.z, q[1].x, q[1].z, q[2].x, q[2].z) < q[0].w / 2 + 0.6) u(i, idx.get(q[0].id)); }
        }
      });
      // the component with the most arterial metres is the city
      const score = new Map();
      S.forEach(function (s, i) { const r = f(i); score.set(r, (score.get(r) || 0) + (s.k === "art" || s.k === "rural" ? (s.a1 - s.a0) : 1)); });
      let best = -1, bs = -1; score.forEach(function (v, r) { if (v > bs) { bs = v; best = r; } });
      const gone = new Set();
      S.forEach(function (s, i) { if (f(i) !== best) gone.add(s.id); });
      if (!gone.size) return;
      P.streets = S.filter(function (s) { return !gone.has(s.id); });
      P.bulbs = P.bulbs.filter(function (b) { return !gone.has(b.street); });
      P.bldgs = P.bldgs.filter(function (b) { return b.street == null || !gone.has(b.street); });
      P.trees = P.trees.filter(function (t) { return t.street == null || !gone.has(t.street); });
      P.junctions = P.junctions.filter(function (j) { return !gone.has(j.a) && !gone.has(j.b); });
      P.bridges = P.bridges.filter(function (b) { return !gone.has(b.street); });
      P.overpasses = P.overpasses.filter(function (o) { return !gone.has(o.street); });
      P.interchanges = P.interchanges.filter(function (o) { return !gone.has(o.street); });
      P.pruned = gone.size;
    })();
    // THE DETROIT PLAN (5): the elevated downtown loop
    if (DET && spec.mover) planMover();
    // ---------------------------------------------------------------
    // 12. THE FREEWAY FRONTAGE LAW (city/zoning.js): nobody's front door is
    //     on a freeway. A home (house, rowhouse, walk-up) whose wall comes
    //     within the buffer of a deck edge is not built; its plot becomes
    //     the verge, a screen of trees between the lanes and the street
    //     behind. Measured before: 713 homes within 25 m of a freeway edge.
    // ---------------------------------------------------------------
    // (the planner's own buffer, FREEWAY_BUF from every deck edge: the
    // placement rules above already keep homes out of it, this is the net)
    {
      const HOME = { house: 1, row: 1, apt: 1 };
      let cut = 0;
      const keep = [];
      const cutFarms = new Set();
      for (const b of P.bldgs) {
        if ((HOME[b.type] || b.kind === "mainstreet") && fwEdge(b.x, b.z) - Math.max(b.w, b.d) / 2 < FREEWAY_BUF) {
          cut++;
          if (b.farmId) cutFarms.add(b.farmId);
          // (its own plot: still in the occupancy hash, so not treeOK's test)
          if (roadClear(b.x, b.z, 2) >= 0 && !corridorHit(b.x - 2, b.z - 2, b.x + 2, b.z + 2, 4)) addTree(b.x, b.z, "park");
          continue;
        }
        keep.push(b);
      }
      if (cut) {
        P.bldgs = cutFarms.size ? keep.filter(function (b) { return !b.farmId || !cutFarms.has(b.farmId); }) : keep;
        P.verge = cut;
      }
    }
    // ---------------------------------------------------------------
    // 13. NO STREET TO NOWHERE. A short local or country stub with one end
    //     touching no other street (cut off by a fence, a river bank, the
    //     plan's edge) and not one building along it is a road that "ends
    //     abruptly" (owner, 2026-09-29) and serves nobody: it is not built.
    //     A cul-de-sac (its bulb), a collector's mouth and an arterial are
    //     never stubs; a stub with a house on it is a lane and stays.
    // ---------------------------------------------------------------
    (function pruneStubs() {
      if (!ZN) return;
      const touches = function (s, e) {
        const l = sHash.get(Math.floor(e.x / SH) * 100003 + Math.floor(e.z / SH));
        if (l) for (const q of l) { if (q[0] === s || q[0]._stub) continue; if (segDist(e.x, e.z, q[1].x, q[1].z, q[2].x, q[2].z) < q[0].w / 2 + 1.5) return true; }
        for (const b of P.bulbs) if (b.street === s.id && Math.hypot(b.x - e.x, b.z - e.z) < (b.r || 12) + 4) return true;
        return false;
      };
      const usedStreets = new Set();
      for (const b of P.bldgs) if (b.street != null) usedStreets.add(b.street);
      const gone = new Set();
      for (const s of P.streets) {
        if ((s.k !== "loc" && s.k !== "rural") || s.pts.length !== 2 || s.mouth || s.closed) continue;
        if (usedStreets.has(s.id)) continue;
        const a = s.pts[0], b = s.pts[1], L = Math.hypot(b.x - a.x, b.z - a.z);
        if (L > 150) continue;
        if (touches(s, a) && touches(s, b)) continue;
        let served = false;
        for (let t = 0; t <= L && !served; t += 8) {
          const f = L ? t / L : 0, x = lerp(a.x, b.x, f), z = lerp(a.z, b.z, f);
          if (occupied(x, z, s.w / 2 + 24)) served = true;
        }
        if (served) continue;
        gone.add(s.id); s._stub = true;
      }
      if (!gone.size) return;
      P.streets = P.streets.filter(function (s) { return !gone.has(s.id); });
      P.junctions = P.junctions.filter(function (j) { return !gone.has(j.a) && !gone.has(j.b); });
      P.bridges = P.bridges.filter(function (b) { return !gone.has(b.street); });
      P.overpasses = P.overpasses.filter(function (o) { return !gone.has(o.street); });
      P.interchanges = P.interchanges.filter(function (o) { return !gone.has(o.street); });
      P.trees = P.trees.filter(function (t) { return t.street == null || !gone.has(t.street); });
      P.stubs = gone.size;
    })();
    // ---------------------------------------------------------------
    // 14. NO STREET INTO THE RIVER (layout sweep, 2026-12). A local street
    //     whose run was clipped at the bank (addLocalRun: wet + 8 m) went on
    //     past the last cross street, through the riverfront green, and
    //     stopped in a rounded blob of asphalt on the grass a few metres
    //     from the water: no bridge, no quay, nobody's door on it. Such an
    //     end is cut back to the street it last crossed (a plain T there),
    //     unless a building fronts the part that would go; then it stops
    //     just past that building.
    // ---------------------------------------------------------------
    if (P.river) (function trimRiverEnds() {
      const touchesAt = function (s, x, z) {
        const l = sHash.get(Math.floor(x / SH) * 100003 + Math.floor(z / SH));
        if (l) for (const q of l) { if (q[0] === s || q[0]._stub || gone.has(q[0].id)) continue; if (segDist(x, z, q[1].x, q[1].z, q[2].x, q[2].z) < q[0].w / 2 + 1.5) return q; }
        return null;
      };
      // how far in from the dangling end A the street must still reach: the
      // near edge of the first building that fronts it (-1: none does)
      const fronted = function (s, A, ux, uz, t1) {
        const reach = s.w / 2 + 9;
        const x0 = Math.min(A.x, A.x + ux * t1) - reach, x1 = Math.max(A.x, A.x + ux * t1) + reach;
        const z0 = Math.min(A.z, A.z + uz * t1) - reach, z1 = Math.max(A.z, A.z + uz * t1) + reach;
        let near = -1;
        for (const b of P.bldgs) {
          if (b.x + b.w / 2 < x0 || b.x - b.w / 2 > x1 || b.z + b.d / 2 < z0 || b.z - b.d / 2 > z1) continue;
          const t = Math.max(0, (b.x - A.x) * ux + (b.z - A.z) * uz - (Math.abs(ux) * b.w + Math.abs(uz) * b.d) / 2);
          if (near < 0 || t < near) near = t;
        }
        return near;
      };
      const gone = new Set();
      let trimmed = 0;
      for (const s of P.streets) {
        if (s.k !== "loc" || s.pts.length !== 2 || s.closed || !s.axis) continue;
        for (let e = 0; e < 2; e++) {
          const A = s.pts[e], B = s.pts[1 - e];
          if (riverDist(A.x, A.z) > P.river.half + 140) continue;
          if (touchesAt(s, A.x, A.z)) continue;
          const L = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / L, uz = (B.z - A.z) / L;
          // walk in from the dangling end to the first crossing street's centre line
          let cut = -1;
          for (let t = 1; t <= L + 0.01; t += 1) {
            const x = A.x + ux * Math.min(t, L), z = A.z + uz * Math.min(t, L);
            const q = touchesAt(s, x, z);
            if (q && segDist(x, z, q[1].x, q[1].z, q[2].x, q[2].z) < 0.6) { cut = Math.min(t, L); break; }
          }
          if (cut < 0) continue;
          const near = fronted(s, A, ux, uz, cut);
          const drop = near >= 0 ? Math.max(0, near - 3) : cut;
          if (drop < 8) continue;
          if (drop >= L - 0.5) { gone.add(s.id); s._stub = true; trimmed++; break; }
          A.x = r2(A.x + ux * drop); A.z = r2(A.z + uz * drop);
          const along = s.axis === "x" ? "z" : "x";      // an "x" street runs at x = at, along z
          if (s.a0 != null) { s.a0 = Math.min(s.pts[0][along], s.pts[1][along]); s.a1 = Math.max(s.pts[0][along], s.pts[1][along]); }
          trimmed++;
        }
      }
      if (gone.size) {
        P.streets = P.streets.filter(function (s) { return !gone.has(s.id); });
        P.junctions = P.junctions.filter(function (j) { return !gone.has(j.a) && !gone.has(j.b); });
        P.bridges = P.bridges.filter(function (b) { return !gone.has(b.street); });
        P.trees = P.trees.filter(function (t) { return t.street == null || !gone.has(t.street); });
      }
      P.riverEndsTrimmed = trimmed;
    })();
    // ---------------------------------------------------------------
    // 15. THE STATION'S WAY IN (layout sweep, 2026-12). The union station
    //     was its train shed alone, set on the rail before any street was
    //     laid, and the streets then kept off it: a barrel-vaulted hall
    //     standing in a field with no building to buy a ticket in, no
    //     forecourt and no road to it. Each station now gets, on the side
    //     that faces the city centre (or, failing a street there, the side
    //     a street is nearest), its HEAD HOUSE (the stone booking hall
    //     against the shed) and a FORECOURT block from the head house out to
    //     that street: kerbed, paved in front of the doors, the taxi rank
    //     and a small car park beyond, a garden filling a long forecourt.
    //     (Metro sweep, 2026-12: Karvel too. Its shed stood in the middle of
    //     Central Park, 200 m from any street, because the step skipped the
    //     owner's copy-paste city; the copy keeps its plan, not its faults.)
    // ---------------------------------------------------------------
    for (const st of P.stations) {
      const alongX = st.axis !== "z";
      const L = Math.max(st.w, st.d) / 2, D = Math.min(st.w, st.d) / 2;
      let best = null, toward = null;
      const centreSide = alongX ? (P.cz < st.z ? -1 : 1) : (P.cx < st.x ? -1 : 1);
      for (const sd of [-1, 1]) {
        // walk out from the shed's side at its middle until a street
        for (let t = 2; t < 240; t += 2) {
          const x = alongX ? st.x : st.x + sd * (D + t), z = alongX ? st.z + sd * (D + t) : st.z;
          const l = sHash.get(Math.floor(x / SH) * 100003 + Math.floor(z / SH));
          let hit = null;
          if (l) for (const q of l) if (P.streets.indexOf(q[0]) >= 0 && segDist(x, z, q[1].x, q[1].z, q[2].x, q[2].z) < q[0].w / 2) { hit = q[0]; break; }
          if (hit) {
            if (t >= 30 && sd === centreSide) toward = { sd: sd, t: t, s: hit };
            if (t >= 30 && (!best || t < best.t)) best = { sd: sd, t: t, s: hit };
            break;
          }
        }
      }
      if (toward) best = toward;
      if (!best) continue;
      const sd = best.sd, gap = best.t - 1;                      // shed side -> street edge
      const halfLen = Math.min(L, 60);
      // the forecourt block: across = from the shed wall out to the street
      const a0 = (alongX ? st.x : st.z) - halfLen, a1 = (alongX ? st.x : st.z) + halfLen;
      const b0 = (alongX ? st.z : st.x) + sd * (D + 0.5), b1 = (alongX ? st.z : st.x) + sd * (D + gap);
      const blk = alongX ? { x0: a0, x1: a1, z0: Math.min(b0, b1), z1: Math.max(b0, b1) } : { x0: Math.min(b0, b1), x1: Math.max(b0, b1), z0: a0, z1: a1 };
      const test = alongX ? [blk.x0, blk.z0 + (sd > 0 ? 3 : 0), blk.x1, blk.z1 - (sd > 0 ? 0 : 3)] : [blk.x0 + (sd > 0 ? 3 : 0), blk.z0, blk.x1 - (sd > 0 ? 0 : 3), blk.z1];
      if (obstacleHit(test[0], test[1], test[2], test[3]) || corridorHit(test[0], test[1], test[2], test[3], 4) || railHit(test[0], test[1], test[2], test[3], 0)
        || (P.river && boxWet(test[0], test[1], test[2], test[3], 4))) continue;
      let clash = false;
      const inBlk = function (b) { return Math.abs(b.x - (blk.x0 + blk.x1) / 2) < (blk.x1 - blk.x0) / 2 + b.w / 2 && Math.abs(b.z - (blk.z0 + blk.z1) / 2) < (blk.z1 - blk.z0) / 2 + b.d / 2; };
      // (a park's bandshell gives way to the station's forecourt; a real building does not)
      for (const b of P.bldgs) if (b.type !== "pavilion" && inBlk(b)) { clash = true; break; }
      if (clash) continue;
      P.bldgs = P.bldgs.filter(function (b) { return !(b.type === "pavilion" && inBlk(b)); });
      const cell = cellOf((blk.x0 + blk.x1) / 2, (blk.z0 + blk.z1) / 2);
      Object.assign(blk, { use: "midtown", dist: cell ? cell.dist : -1, cell: cell ? cell.i + "," + cell.j : "", sw: 3.2, r: 5, station: true });
      blk.L = landValue((blk.x0 + blk.x1) / 2, (blk.z0 + blk.z1) / 2);
      // a forecourt cut through a park (Karvel's) takes that ground: the
      // park's trees, lawn and ballfield keep off it
      {
        const inF = function (x, z, pad) { return x > blk.x0 - pad && x < blk.x1 + pad && z > blk.z0 - pad && z < blk.z1 + pad; };
        P.trees = P.trees.filter(function (t) { return !inF(t.x, t.z, 2); });
        P.fields = P.fields.filter(function (f) { return !(f.x1 > blk.x0 && f.x0 < blk.x1 && f.z1 > blk.z0 && f.z0 < blk.z1); });
        const parks = [];
        for (const pk of P.parks) {
          if (!(pk.x1 > blk.x0 && pk.x0 < blk.x1 && pk.z1 > blk.z0 && pk.z0 < blk.z1)) { parks.push(pk); continue; }
          const pieces = [];
          if (pk.x0 < blk.x0 - 1) pieces.push({ x0: pk.x0, x1: blk.x0 - 1, z0: pk.z0, z1: pk.z1 });
          if (pk.x1 > blk.x1 + 1) pieces.push({ x0: blk.x1 + 1, x1: pk.x1, z0: pk.z0, z1: pk.z1 });
          const ix0 = Math.max(pk.x0, blk.x0 - 1), ix1 = Math.min(pk.x1, blk.x1 + 1);
          if (pk.z0 < blk.z0 - 1) pieces.push({ x0: ix0, x1: ix1, z0: pk.z0, z1: blk.z0 - 1 });
          if (pk.z1 > blk.z1 + 1) pieces.push({ x0: ix0, x1: ix1, z0: blk.z1 + 1, z1: pk.z1 });
          for (const q of pieces) if (q.x1 - q.x0 > 6 && q.z1 - q.z0 > 6) parks.push(Object.assign({}, pk, q));
        }
        P.parks = parks;
      }
      P.blocks.push(blk);
      // the head house against the shed, its doors to the forecourt
      const hl = Math.min(2 * halfLen - 30, 70), hd = 18;
      const hb = (alongX ? st.z : st.x) + sd * (D + 0.5 + 3.2 + hd / 2);
      const hx = alongX ? st.x : hb, hz = alongX ? hb : st.z;
      addBldg({ x: hx, z: hz, w: alongX ? hl : hd, d: alongX ? hd : hl, rot: 0, h: 16.5, st: 3, fh: 5.5, type: "civic", style: "stone",
        wall: 0xc9bc9e, glass: 0x33414b, roof: "flat", roofCol: 0x3c4a44, dist: blk.dist, kind: "station-house", name: st.name });
      occupy(hx, hz, Math.hypot(hl, hd) / 2);
      // the clock tower at the head house's end, on the forecourt's corner
      const ca = (alongX ? st.x : st.z) + hl / 2 + 4.5, cb = (alongX ? st.z : st.x) + sd * (D + 0.5 + 3.2 + 6);
      addBldg({ x: alongX ? ca : cb, z: alongX ? cb : ca, w: 8, d: 8, rot: 0, h: 30, st: 1, fh: 30, type: "clocktower", style: "stone", wall: 0xc9bc9e, roof: "spire", roofCol: 0x3c4a44, dist: blk.dist, kind: "station-house", name: st.name });
      // the paved square in front of the doors, the car park beyond
      const c0 = (alongX ? st.z : st.x) + sd * (D + 0.5 + 3.2 + hd), cMid = c0 + sd * 26, c1 = (alongX ? st.z : st.x) + sd * (D + gap - 3.2);
      const sq = alongX ? { x0: a0 + 3.2, x1: a1 - 3.2, z0: Math.min(c0, cMid), z1: Math.max(c0, cMid) } : { x0: Math.min(c0, cMid), x1: Math.max(c0, cMid), z0: a0 + 3.2, z1: a1 - 3.2 };
      P.plazas.push(Object.assign(sq, { dist: blk.dist, station: true }));
      // a long forecourt is a garden between the square and the car park:
      // a station's car park is the taxi rank and short stay (two double
      // rows at most), never 200 m of bays
      if (Math.abs(c1 - cMid) > 24 + 46) {
        // the car park a strip down the far side from the clock tower, the
        // garden (lawn, a walk under trees) the rest, from the square to the street
        const k0 = Math.min(cMid, c1), k1 = Math.max(cMid, c1), lw = Math.min(38, (a1 - a0) * 0.36);
        const lot = alongX ? { x0: a0 + 3.2, x1: a0 + 3.2 + lw, z0: k0 + 1, z1: k1 - 1 } : { x0: k0 + 1, x1: k1 - 1, z0: a0 + 3.2, z1: a0 + 3.2 + lw };
        P.parking.push(Object.assign(lot, { kind: "lot", dist: blk.dist, station: true }));
        const gd = alongX ? { x0: a0 + 3.2 + lw + 2, x1: a1 - 3.2, z0: k0 + 2, z1: k1 - 2 } : { x0: k0 + 2, x1: k1 - 2, z0: a0 + 3.2 + lw + 2, z1: a1 - 3.2 };
        P.parks.push(Object.assign(gd, { kind: "park", dist: blk.dist, station: true }));
        treesInRect(gd.x0 + 5, gd.z0 + 5, gd.x1 - 5, gd.z1 - 5, 13, "park");
        if (alongX) { treesAlong(gd.x0 + 3, gd.z0 + 3, gd.x0 + 3, gd.z1 - 3, 11, "avenue"); treesAlong(gd.x1 - 3, gd.z0 + 3, gd.x1 - 3, gd.z1 - 3, 11, "avenue"); }
        else { treesAlong(gd.x0 + 3, gd.z0 + 3, gd.x1 - 3, gd.z0 + 3, 11, "avenue"); treesAlong(gd.x0 + 3, gd.z1 - 3, gd.x1 - 3, gd.z1 - 3, 11, "avenue"); }
      } else if (Math.abs(c1 - cMid) > 24) {
        const lot = alongX ? { x0: a0 + 3.2, x1: a1 - 3.2, z0: Math.min(cMid, c1), z1: Math.max(cMid, c1) } : { x0: Math.min(cMid, c1), x1: Math.max(cMid, c1), z0: a0 + 3.2, z1: a1 - 3.2 };
        P.parking.push(Object.assign(lot, { kind: "lot", dist: blk.dist, station: true }));
      }
      treesAlong(alongX ? a0 + 6 : cMid - sd * 2, alongX ? cMid - sd * 2 : a0 + 6, alongX ? a1 - 6 : cMid - sd * 2, alongX ? cMid - sd * 2 : a1 - 6, 10, "plaza");
    }
    // ---------------------------------------------------------------
    // 16. THE END OF THE LINE (metro sweep, 2026-12). The main line ran the
    //     plan's whole width and stopped dead in the fields at both of the
    //     city's edges: no station, no siding, no buffer, the ballast just
    //     ending in the grass (Kingsport's ran on 1.2 km past its last works
    //     to the west and 600 m past its freight yard to the east). A line
    //     ends where its trains do: at its station's throat, its yard's
    //     headshunt, the last works within reach of the track. Each end is
    //     cut back to the last of those and ends at buffer stops
    //     (metro_ground.js draws them: `ends`).
    // ---------------------------------------------------------------
    for (const r of P.rail) {
      if (r.yard) continue;
      const al = r.axis === "x" ? "x" : "z";
      let s0 = 1e9, s1 = -1e9;
      const take = function (a, b) { s0 = Math.min(s0, a); s1 = Math.max(s1, b); };
      for (const st of P.stations) {
        if (st.axis !== r.axis || Math.abs((al === "x" ? st.z : st.x) - r.at) > 30) continue;
        const L = (al === "x" ? st.w : st.d) / 2, c = al === "x" ? st.x : st.z;
        take(c - L - 140, c + L + 140);
      }
      for (const y of P.rail) if (y.yard && y.axis === r.axis) take(y.a0 - 90, y.a1 + 90);
      for (const b of P.bldgs) {
        const works = b.type === "ware" || b.type === "silo" || b.type === "tank" || b.kind === "factory" || b.kind === "powerhouse" || b.kind === "plant-shed";
        if (!works) continue;
        const across = al === "x" ? Math.abs(b.z - r.at) - b.d / 2 : Math.abs(b.x - r.at) - b.w / 2;
        if (across > 120) continue;
        const c = al === "x" ? b.x : b.z, h = (al === "x" ? b.w : b.d) / 2;
        take(c - h - 45, c + h + 45);
      }
      if (s1 <= s0) continue;
      let n0 = Math.max(r.a0, s0), n1 = Math.min(r.a1, s1);
      // never across a street at its end: a buffer stop stands on the works'
      // side of the last street the line crosses, not in the field past it
      const cross = al === "x" ? "x" : "z";
      for (const s of P.streets) {
        if (s.axis !== cross || !(s.a0 < r.at && s.a1 > r.at)) continue;
        const h = s.w / 2 + 8;
        if (s.at > n0 - h && s.at < n0 + 60) n0 = Math.max(n0, s.at + h);
        if (s.at < n1 + h && s.at > n1 - 60) n1 = Math.min(n1, s.at - h);
      }
      if (n1 - n0 < 200) continue;
      // (no railway leaves a metro: both ends are termini, at the works or the yard)
      r.ends = { a0: "buffer", a1: "buffer" };
      P.railCut = (P.railCut || 0) + Math.round((n0 - r.a0) + (r.a1 - n1));
      r.a0 = r2(n0); r.a1 = r2(n1);
      // its yard's tracks stub-end at the far end from the station (the
      // throat toward the city is where they leave the main line)
      for (const y of P.rail) if (y.yard && y.axis === r.axis) {
        const st = P.stations[0], c = st ? (al === "x" ? st.x : st.z) : (r.a0 + r.a1) / 2;
        y.ends = Math.abs(y.a1 - c) > Math.abs(y.a0 - c) ? { a0: "open", a1: "buffer" } : { a0: "buffer", a1: "open" };
      }
    }
    // the big car parks' island trees (lotLayout: the ground builds the islands)
    for (const pk of P.parking) {
      if (pk.kind !== "lot" || P.uniform) continue;
      const LL = lotLayout(pk.x0, pk.x1, pk.z0, pk.z1);
      if (!LL.islands.length) continue;
      pk.islands = true;
      for (const isl of LL.islands) {
        const m = (isl[0] + isl[1]) / 2;
        for (let l = LL.L0 + 7; l <= LL.L1 - 7; l += 12) {
          if (LL.walk && l > LL.walk[0] - 2.5 && l < LL.walk[1] + 2.5) continue;
          const x = LL.alongX ? l : m, z = LL.alongX ? m : l;
          if (treeOK(x, z)) addTree(x, z, "street");
        }
      }
    }
    P.ms = Date.now() - T0;
    P.stats = stats(P);
    // no tree stands in a house (a park's trees are planted before the last houses round it are)
    {
      const G = new Map(), C = 64, key = function (i, j) { return i * 100003 + j; };
      for (const b of P.bldgs) { const r = Math.hypot(b.w, b.d) / 2; for (let i = Math.floor((b.x - r) / C); i <= Math.floor((b.x + r) / C); i++) for (let j = Math.floor((b.z - r) / C); j <= Math.floor((b.z + r) / C); j++) { const k = key(i, j); let l = G.get(k); if (!l) G.set(k, l = []); l.push(b); } }
      P.trees = P.trees.filter(function (t) {
        for (const b of G.get(key(Math.floor(t.x / C), Math.floor(t.z / C))) || []) {
          const c = Math.cos(b.rot || 0), n = Math.sin(b.rot || 0), dx = t.x - b.x, dz = t.z - b.z;
          if (Math.abs(dx * c - dz * n) < b.w / 2 + 0.4 && Math.abs(dx * n + dz * c) < b.d / 2 + 0.4) return false;
        }
        return true;
      });
    }
    sHash.clear(); oHash.clear();                 // (P's own questions, riverDist and the like, hold this whole plan: not these too)
    return P;
  }

  // =====================================================================
  //  THE GRAIN ELEVATOR — the one builder for every elevator on the map: a
  //  metro's by the river and the rail (plantBlock above) and each elevator
  //  town's beside the road (city/countryside.js). Two rows of concrete
  //  silos and, at the end of the rows, the HEADHOUSE: a steel-clad shaft
  //  that stands well over them (the bucket legs lift the grain to its top
  //  and spout it down into the bins), its truck doors at the foot and its
  //  conveyor gallery out over the silo tops (city/metro_fabric.js draws a
  //  "ware" of kind elevator-head as that shaft). The metro's headhouse was
  //  a twelve-storey "office", a block of office windows on a grain
  //  elevator; the towns' had been put right by hand, so the two had drifted.
  //  In the caller's frame: `a` along the rows, `b` across them, both from
  //  the rows' near corner. emit(a0, a1, b0, b1, rec) stands one building on
  //  that rect and returns it (world x, z), or null when it cannot.
  //  o: { n silos a row, b0 the rows' offset across, siloH, headH, era }
  // =====================================================================
  function grainElevator(emit, o) {
    o = o || {};
    const n = o.n || 4, dS = 9, pitch = 9.3, b0 = o.b0 || 0, era = o.era || 1924;
    const siloH = o.siloH || 34, headH = o.headH || Math.round(siloH * 1.45);
    const silos = [], first = [null, null];
    for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) {
      const s = emit(k * pitch, k * pitch + dS, b0 + r * pitch, b0 + r * pitch + dS,
        { h: siloH, st: 1, fh: siloH, type: "silo", style: "metal", wall: 0xc9c4b8, roof: "dome", kind: "elevator", era: era });
      if (s) { silos.push(s); if (!first[r]) first[r] = s; }
    }
    const bm = b0 + (pitch + dS) / 2, a0 = n * pitch + 2;
    const head = emit(a0, a0 + 14, bm - 13, bm + 13,
      { h: headH, st: 1, fh: headH, type: "ware", style: "metal", wall: 0xbdb6a8, glass: 0x2c353e, roof: "flat", kind: "elevator-head", era: era });
    if (head && first[0] && first[1]) {
      // the gallery runs from the shaft's face to the far end of the rows,
      // between them, a little over the silo tops: its far end is the middle
      // of the farthest pair of bins standing (each row's first)
      const f0 = first[0], f1 = first[1];
      head.gallery = { x: Math.round((f0.x + f1.x) * 50) / 100, z: Math.round((f0.z + f1.z) * 50) / 100, y: siloH + 1.2 };
    }
    return { silos: silos, head: head };
  }

  // =====================================================================
  //  TRANSLATE — a plan made in one frame, moved to another. A COPY of a
  //  city (city/metro.js `frame`) is planned where its source stands, so
  //  every position hash is the source's and the copy is the same city
  //  wherever the land allows; this moves every coordinate the plan holds
  //  by (dx, dz) and wraps its field queries. Axis conventions: a street,
  //  bridge or overpass `axis` names the FIXED coordinate of its line (`at`),
  //  a rail `axis` the one it runs along, a corridor's `ax` its fixed one.
  // =====================================================================
  function translatePlan(P, dx, dz) {
    if (!dx && !dz) return P;
    const pt = function (p) { if (p) { p.x += dx; p.z += dz; } };
    const rect = function (r) { r.x0 += dx; r.x1 += dx; r.z0 += dz; r.z1 += dz; };
    const mm = function (r) { r.minX += dx; r.maxX += dx; r.minZ += dz; r.maxZ += dz; };
    const line = function (o, fixedAx) {           // fixedAx: the axis of `at`
      if (fixedAx === "x") { o.at += dx; o.a0 += dz; o.a1 += dz; } else { o.at += dz; o.a0 += dx; o.a1 += dx; }
    };
    P.cx += dx; P.cz += dz; mm(P.bounds);
    P.xs = P.xs.map(function (v) { return v + dx; }); P.zs = P.zs.map(function (v) { return v + dz; });
    for (const s of P.streets) { for (const p of s.pts) pt(p); if (s.axis) line(s, s.axis); }
    for (const b of P.bulbs || []) pt(b);                        // streets hold the same objects
    for (const j of P.junctions) pt(j);
    for (const k of ["blocks", "pads", "parks", "plazas", "parking", "fields", "walls", "lots", "cells"]) for (const r of P[k] || []) rect(r);
    for (const c of P.cells) { c.cx += dx; c.cz += dz; }
    for (const b of P.bldgs) {
      b.x += dx; b.z += dz;
      if (b.tiers) for (const t of b.tiers) { t.x += dx; t.z += dz; }
      if (b.drive) pt(b.drive);
      if (b.gallery) pt(b.gallery);                                // a grain elevator's conveyor gallery
    }
    for (const t of P.trees) pt(t);
    for (const v of P.vacant || []) pt(v);
    for (const r of P.rail) line(r, r.axis === "x" ? "z" : "x");
    for (const st of P.stations) pt(st);
    for (const b of P.bridges) line(b, b.axis);
    for (const o of P.overpasses) { line(o, o.axis); o.fwAt += o.fwAxis === "x" ? dx : dz; }
    for (const i of P.interchanges) pt(i);
    for (const d of P.districts) { d.cx += dx; d.cz += dz; }
    for (const l of P.landmarks) pt(l);
    for (const s of P.subcentres || []) pt(s);
    for (const o of P.obstacles) mm(o);
    for (const c of P.corridors) { line(c, c.ax); if (c.docks) c.docks = c.docks.map(function (d) { return d + (c.ax === "x" ? dz : dx); }); }
    if (P.river) {
      for (const p of P.river.pts) pt(p);
      if (P.river.channels) for (const ch of P.river.channels) for (const p of ch.pts) if (P.river.pts.indexOf(p) < 0) pt(p);
    }
    if (P.structs) translateStructs(P.structs, dx, dz);
    if (P.square) { P.square.x0 += dx; P.square.x1 += dx; P.square.z0 += dz; P.square.z1 += dz; }
    const lv = P.landValue, ev = P.envelope, rd = P.riverDist, bl = P.blocked;
    P.landValue = function (x, z) { return lv(x - dx, z - dz); };
    P.envelope = function (x, z) { return ev(x - dx, z - dz); };
    P.riverDist = function (x, z) { return rd(x - dx, z - dz); };
    P.blocked = function (x0, z0, x1, z1, pad) { return bl(x0 - dx, z0 - dz, x1 - dx, z1 - dz, pad); };
    P.frame = { dx: dx, dz: dz };
    P.stats = stats(P);
    return P;
  }
  function translateStructs(S, dx, dz) {
    const pt = function (p) { p.x += dx; p.z += dz; };
    if (S.mover) { for (const p of S.mover.pts) pt(p); for (const c of S.mover.cols) pt(c); for (const st of S.mover.stations) pt(st); }
    for (const m of S.monuments || []) pt(m);
  }

  // =====================================================================
  //  THE SQUARE — a planned capital's centre (Karvel). It was the whole
  //  centre superblock cleared to one paved field, 370 m a side, with a
  //  monument in the middle and the backs of ordinary office blocks round
  //  it: an empty superblock (metro sweep, 2026-12). A capital's square is
  //  framed by the buildings that make it one: the House of the Republic
  //  and its tower across the north side with the reviewing stand in front,
  //  the ministry and the national museum and assembly hall down the long
  //  sides behind avenues of trees, the hotel and the palace of culture on
  //  the south corners, and the square itself open to the south, toward
  //  the station, behind a row of flag masts. The monument stays where it
  //  was (a pylon of no one: no figure, no symbol, no text).
  // =====================================================================
  function ceremonialSquare(P, opt) {
    let c = null;
    for (const q of P.cells) if (P.cx >= q.x0 && P.cx < q.x1 && P.cz >= q.z0 && P.cz < q.z1) { c = q; break; }
    if (!c || c.use !== "cbd") return P;
    const key = c.i + "," + c.j, T = TIERS[P.tier] || TIERS.metro, ah = T.artW / 2;
    const inside = function (x, z) { return x > c.x0 + ah && x < c.x1 - ah && z > c.z0 + ah && z < c.z1 - ah; };
    const gone = new Set();
    for (const st of P.streets) if (st.cell === key && st.k === "loc") gone.add(st.id);
    P.streets = P.streets.filter(function (st) { return !gone.has(st.id); });
    P.junctions = P.junctions.filter(function (j) { return !gone.has(j.a) && !gone.has(j.b); });
    P.blocks = P.blocks.filter(function (b) { return b.cell !== key; });
    P.bldgs = P.bldgs.filter(function (b) { return !inside(b.x, b.z); });
    P.trees = P.trees.filter(function (t) { return !inside(t.x, t.z); });
    P.plazas = P.plazas.filter(function (r) { return !inside((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); });
    P.parking = P.parking.filter(function (r) { return !inside((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); });
    P.parks = P.parks.filter(function (r) { return !inside((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); });
    P.landmarks = P.landmarks.filter(function (l) { return !(l.kind === "tower" && inside(l.x, l.z)); });
    const blk = { x0: c.x0 + ah, x1: c.x1 - ah, z0: c.z0 + ah, z1: c.z1 - ah, use: "cbd", dist: c.dist, cell: key, sw: 4.5, r: 5, L: 1, square: true };
    P.blocks.push(blk);
    const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
    // E: centre to the building line (the footway, then the front strip)
    const E = Math.min(blk.x1 - blk.x0, blk.z1 - blk.z0) / 2 - blk.sw - FRONTAGE;
    let nid = 0; for (const b of P.bldgs) nid = Math.max(nid, (b.id | 0) + 1);
    const stone = 0xd6ccb6, stoneDark = 0xc2b59a, roofCol = 0x4a5a52;
    const put = function (u0, u1, v0, v1, o) {
      const b = Object.assign({ x: r2(mx + (u0 + u1) / 2), z: r2(mz + (v0 + v1) / 2), w: r2(u1 - u0), d: r2(v1 - v0), rot: 0, type: "civic", style: "stone",
        wall: stone, glass: 0x2f3b44, roof: "flat", roofCol: roofCol, dist: c.dist, id: nid++, square: true }, o);
      b.h = r2(b.h != null ? b.h : b.st * b.fh);
      P.bldgs.push(b);
      if (b.name) P.landmarks.push({ kind: "civic", x: b.x, z: b.z, name: b.name });
      return b;
    };
    // the north side: the House of the Republic, two wings and the tower
    const gv0 = -E, gv1 = -E + 40;
    put(-124, -17, gv0, gv1, { st: 7, fh: 4.4, kind: "government", name: P.name + " House of the Republic" });
    put(17, 124, gv0, gv1, { st: 7, fh: 4.4, kind: "government" });
    {
      const tw = 32, td = 38, y0 = 7 * 4.4;
      const cx = mx, cz = mz + gv0 + td / 2;
      const tiers = [
        { w: tw, d: td, y0: 0, y1: y0, x: cx, z: cz, part: "podium" },
        { w: 24, d: 28, y0: y0, y1: 74, x: cx, z: cz, part: "shaft" },
        { w: 17, d: 20, y0: 74, y1: 102, x: cx, z: cz, part: "shaft" },
        { w: 11, d: 13, y0: 102, y1: 118, x: cx, z: cz, part: "shaft" },
      ];
      P.bldgs.push({ x: r2(cx), z: r2(cz), w: tw, d: td, rot: 0, h: 118, st: 29, fh: 4.0, type: "tower", style: "deco", wall: stone, glass: 0x2f3b44,
        roof: "spire", tiers: tiers, shop: false, dist: c.dist, id: nid++, kind: "government", square: true });
    }
    // the long sides behind their avenues: the ministry west, the museum and
    // the assembly hall east, each broken by a passage at the middle
    const sv0 = gv1 + 10, sv1 = E - 66;
    put(-E, -E + 30, sv0, -5, { st: 9, fh: 3.8, kind: "ministry", name: P.name + " Ministry of State" });
    put(-E, -E + 30, 5, sv1, { st: 9, fh: 3.8, kind: "ministry" });
    put(E - 30, E, sv0, -5, { st: 5, fh: 5.2, kind: "museum", name: P.name + " National Museum" });
    put(E - 30, E, 5, sv1, { st: 4, fh: 6.0, kind: "hall", name: P.name + " Hall of the People" });
    // the south corners: the hotel and the palace of culture, the square
    // open between them to the street and the station beyond
    put(-E, -E + 72, E - 56, E, { type: "office", st: 11, fh: 3.4, wall: stoneDark, kind: "hotel", name: "Hotel " + P.name, shop: true });
    put(E - 72, E, E - 56, E, { st: 4, fh: 6.0, wall: stoneDark, kind: "theatre", name: P.name + " Palace of Culture" });
    // the paving: the square between the buildings, the forecourt to the south
    P.plazas.push({ x0: mx - E + 34, x1: mx + E - 34, z0: mz + gv1 + 2, z1: mz + E - 58, dist: c.dist, square: true });
    P.plazas.push({ x0: mx - E + 74, x1: mx + E - 74, z0: mz + E - 58, z1: mz + E, dist: c.dist, square: true });
    // gardens in the corners between the wings and the long sides
    P.parks.push({ x0: mx - E, x1: mx - 126, z0: mz + gv0, z1: mz + sv0 - 2, kind: "park", dist: c.dist, square: true });
    P.parks.push({ x0: mx + 126, x1: mx + E, z0: mz + gv0, z1: mz + sv0 - 2, kind: "park", dist: c.dist, square: true });
    const row = function (xa, za, xb, zb, sp, k) {
      const L = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.floor(L / sp));
      for (let i = 0; i <= n; i++) P.trees.push({ x: r2(lerp(xa, xb, i / n)), z: r2(lerp(za, zb, i / n)), s: 1.05, k: k || "avenue" });
    };
    // the avenues down the long sides (two rows each), the garden trees
    for (const u of [-E + 40, -E + 50, E - 50, E - 40]) row(mx + u, mz + sv0 + 4, mx + u, mz + sv1 - 4, 12);
    for (const g of [[-E + 8, -134], [134, E - 8]]) {
      row(mx + g[0], mz + gv0 + 8, mx + g[1], mz + gv0 + 8, 11);
      row(mx + g[0], mz + sv0 - 10, mx + g[1], mz + sv0 - 10, 11);
    }
    // the reviewing stand under the tower, the flag masts on the south edge,
    // the lamps round the square (city/metro_structs.js builds them)
    P.structs = P.structs || {};
    const mon = (P.structs.monuments = P.structs.monuments || []);
    if (opt && opt.monument) mon.push({ x: mx, z: mz, kind: "pylon", base: 38, h: 82 });
    mon.push({ x: mx, z: r2(mz + gv1 + 8), kind: "tribune", w: 64, d: 10, h: 6.2, face: 1 });
    mon.push({ x: mx, z: r2(mz + E - 62), kind: "masts", half: 96, n: 13, h: 21 });
    mon.push({ x: mx, z: r2(mz + (gv1 + 2 + E - 58) / 2), kind: "lamps", hw: E - 36, hd: (E - 58 - gv1 - 2) / 2 - 2, step: 30 });
    P.landmarks.push({ kind: "square", x: mx, z: mz, name: P.name + " Square" });
    P.square = { cell: key, x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1 };
    P.stats = stats(P);
    return P;
  }

  function hashStr(s) {
    let h = 2166136261 >>> 0;
    s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h | 0;
  }

  // =====================================================================
  //  STATS — the numbers the report and the map read
  // =====================================================================
  function stats(P) {
    const byType = {}, byUse = {}, hist = {};
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, units = 0, jobs = 0, floor = 0;
    for (const b of P.bldgs) {
      byType[b.type] = (byType[b.type] || 0) + 1;
      const band = b.st <= 1 ? "1" : b.st <= 2 ? "2" : b.st <= 4 ? "3-4" : b.st <= 9 ? "5-9" : b.st <= 19 ? "10-19" : b.st <= 39 ? "20-39" : "40+";
      hist[band] = (hist[band] || 0) + 1;
      const r = Math.hypot(b.w, b.d) / 2;
      minX = Math.min(minX, b.x - r); maxX = Math.max(maxX, b.x + r); minZ = Math.min(minZ, b.z - r); maxZ = Math.max(maxZ, b.z + r);
      const fa = b.w * b.d * (b.tiers ? 0.6 : 0.85) * (b.st || 1);
      floor += fa;
      if (b.type === "house") units += 1;
      else if (b.type === "row") units += b.st >= 3 ? 2 : 1;
      else if (b.type === "apt") units += Math.round(fa / 85);
      else if (b.type === "tower") { units += Math.round(fa * 0.35 / 95); jobs += Math.round(fa * 0.65 / 22); }
      else if (b.type === "office") jobs += Math.round(fa / 22);
      else if (b.type === "ware" || b.type === "strip" || b.type === "mall") jobs += Math.round(fa / 60);
    }
    for (const c of P.cells) byUse[c.use] = (byUse[c.use] || 0) + 1;
    const km = {};
    for (const s of P.streets) {
      let L = 0; for (let i = 0; i < s.pts.length - 1; i++) L += Math.hypot(s.pts[i + 1].x - s.pts[i].x, s.pts[i + 1].z - s.pts[i].z);
      km[s.k] = Math.round(((km[s.k] || 0) + L / 1000) * 100) / 100;
    }
    return {
      footprint: { minX: Math.round(minX), maxX: Math.round(maxX), minZ: Math.round(minZ), maxZ: Math.round(maxZ),
        w: Math.round(maxX - minX), d: Math.round(maxZ - minZ), km2: Math.round((maxX - minX) * (maxZ - minZ) / 1e4) / 100 },
      buildings: P.bldgs.length, byType: byType, storeyBands: hist, cells: byUse, streetKm: km,
      blocks: P.blocks.length, junctions: P.junctions.length, trees: P.trees.length, districts: P.districts.length,
      bridges: P.bridges.length, overpasses: P.overpasses.length, interchanges: P.interchanges.length,
      tallest: P.bldgs.reduce(function (m, b) { return Math.max(m, b.st || 0); }, 0),
      dwellings: units, population: Math.round(units * 2.4), jobs: jobs, floorAreaKm2: Math.round(floor / 1e4) / 100,
      planMs: P.ms,
    };
  }

  // =====================================================================
  //  AUDIT — the plan's own laws, checked in node and in the page
  //   • no building footprint on a street, a bulb, the river, a freeway,
  //     the rail or an obstacle
  //   • no two buildings overlap
  //   • every street reaches the arterial network (connectivity)
  //   • height falls off from the centre (mean storeys by envelope band)
  // =====================================================================
  function obbCorners(b) {
    const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), hw = b.w / 2, hd = b.d / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(function (p) { return { x: b.x + p[0] * c + p[1] * s, z: b.z - p[0] * s + p[1] * c }; });
  }
  function obbOverlap(a, b) {
    const A = obbCorners(a), B = obbCorners(b);
    const axes = [];
    [A, B].forEach(function (P) { for (let i = 0; i < 2; i++) { const p = P[i], q = P[i + 1]; axes.push({ x: q.z - p.z, z: -(q.x - p.x) }); } });
    for (const ax of axes) {
      let a0 = 1e18, a1 = -1e18, b0 = 1e18, b1 = -1e18;
      for (const p of A) { const d = p.x * ax.x + p.z * ax.z; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of B) { const d = p.x * ax.x + p.z * ax.z; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const L = Math.hypot(ax.x, ax.z) || 1;
      if (a1 <= b0 + 0.05 * L || b1 <= a0 + 0.05 * L) return false;
    }
    return true;
  }
  function audit(P) {
    const out = { onStreet: 0, onRiver: 0, onCorridor: 0, onObstacle: 0, overlaps: 0, disconnected: 0, streets: P.streets.length, bldgs: P.bldgs.length, bands: {}, examples: [] };
    // street hash for the audit (independent of the planner's)
    const SH = 64, sh = new Map();
    for (const s of P.streets) for (let i = 0; i < s.pts.length - 1; i++) {
      const a = s.pts[i], b = s.pts[i + 1], pad = s.w / 2;
      for (let ix = Math.floor((Math.min(a.x, b.x) - pad) / SH); ix <= Math.floor((Math.max(a.x, b.x) + pad) / SH); ix++)
        for (let iz = Math.floor((Math.min(a.z, b.z) - pad) / SH); iz <= Math.floor((Math.max(a.z, b.z) + pad) / SH); iz++) {
          const k = ix * 100003 + iz; let l = sh.get(k); if (!l) sh.set(k, l = []); l.push([s, a, b]);
        }
    }
    for (const b of P.bulbs || []) {
      for (let ix = Math.floor((b.x - b.r) / SH); ix <= Math.floor((b.x + b.r) / SH); ix++)
        for (let iz = Math.floor((b.z - b.r) / SH); iz <= Math.floor((b.z + b.r) / SH); iz++) {
          const k = ix * 100003 + iz; let l = sh.get(k); if (!l) sh.set(k, l = []); l.push([{ k: "bulb", w: b.r * 2 }, b, b]);
        }
    }
    function onStreet(x, z) {
      const l = sh.get(Math.floor(x / SH) * 100003 + Math.floor(z / SH)); if (!l) return null;
      for (const e of l) if (segDist(x, z, e[1].x, e[1].z, e[2].x, e[2].z) < e[0].w / 2 - 0.05) return e[0];
      return null;
    }
    const BH = 48, bh = new Map();
    for (const b of P.bldgs) {
      const r = Math.hypot(b.w, b.d) / 2;
      // sample the footprint (corners, edge midpoints, centre)
      const cs = obbCorners(b);
      const samples = cs.concat([{ x: b.x, z: b.z }], cs.map(function (p, i) { const q = cs[(i + 1) % 4]; return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }; }));
      let hit = null;
      for (const p of samples) { hit = onStreet(p.x, p.z); if (hit) break; }
      if (hit) { out.onStreet++; if (out.examples.length < 6) out.examples.push({ bad: "street", type: b.type, x: b.x, z: b.z, street: hit.k }); }
      if (P.river) for (const p of samples) if (P.riverDist(p.x, p.z) < P.river.half) { out.onRiver++; break; }
      for (const c of P.corridors) {
        const hit2 = samples.some(function (p) { return (c.ax || (c.axis === "z" ? "x" : "z")) === "x" ? (Math.abs(p.x - c.at) < c.half && p.z > c.a0 && p.z < c.a1) : (Math.abs(p.z - c.at) < c.half && p.x > c.a0 && p.x < c.a1); });
        if (hit2) { out.onCorridor++; break; }
      }
      for (const o of P.obstacles) if (samples.some(function (p) { return inRect(o, p.x, p.z); })) { out.onObstacle++; break; }
      // overlaps via the bucket grid
      const ix0 = Math.floor((b.x - r) / BH), ix1 = Math.floor((b.x + r) / BH), iz0 = Math.floor((b.z - r) / BH), iz1 = Math.floor((b.z + r) / BH);
      const seen = new Set();
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = bh.get(ix * 100003 + iz); if (!l) continue;
        for (const o of l) {
          if (seen.has(o.id)) continue; seen.add(o.id);
          if (Math.hypot(o.x - b.x, o.z - b.z) > r + Math.hypot(o.w, o.d) / 2) continue;
          if (obbOverlap(o, b)) { out.overlaps++; if (out.examples.length < 12) out.examples.push({ bad: "overlap", a: o.type, b: b.type, x: b.x, z: b.z }); }
        }
      }
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) { const k = ix * 100003 + iz; let l = bh.get(k); if (!l) bh.set(k, l = []); l.push(b); }
    }
    // connectivity: union-find over streets that touch (endpoint on another
    // street's centreline, or two grid streets crossing)
    const parent = new Map();
    function find(a) { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; }
    function uni(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); }
    for (const s of P.streets) parent.set(s.id, s.id);
    for (const j of P.junctions) uni(j.a, j.b);
    for (const s of P.streets) {
      const ends = [s.pts[0], s.pts[s.pts.length - 1]];
      for (const e of ends) {
        const l = sh.get(Math.floor(e.x / SH) * 100003 + Math.floor(e.z / SH)); if (!l) continue;
        for (const q of l) { if (q[0] === s) continue; if (segDist(e.x, e.z, q[1].x, q[1].z, q[2].x, q[2].z) < q[0].w / 2 + 0.5) uni(s.id, q[0].id); }
      }
    }
    // the arterial network's biggest component is "the city"
    const size = new Map();
    for (const s of P.streets) { const r = find(s.id); size.set(r, (size.get(r) || 0) + 1); }
    let bigR = null, big = 0; for (const [r, n] of size) if (n > big) { big = n; bigR = r; }
    for (const s of P.streets) if (find(s.id) !== bigR) out.disconnected++;
    out.components = size.size;
    // height falls off: mean storeys per envelope band
    const acc = {};
    for (const b of P.bldgs) {
      const e = P.envelope(b.x, b.z), band = e < 0.25 ? "0-0.25" : e < 0.5 ? "0.25-0.5" : e < 0.75 ? "0.5-0.75" : e < 1 ? "0.75-1" : "1+";
      const a = acc[band] || (acc[band] = { n: 0, s: 0, max: 0 }); a.n++; a.s += b.st || 1; a.max = Math.max(a.max, b.st || 1);
    }
    for (const k in acc) out.bands[k] = { n: acc[k].n, mean: Math.round(acc[k].s / acc[k].n * 10) / 10, max: acc[k].max };
    out.ok = out.onStreet === 0 && out.onRiver === 0 && out.onCorridor === 0 && out.onObstacle === 0 && out.overlaps === 0 && out.disconnected === 0;
    return out;
  }

  const API = { plan: plan, stats: stats, audit: audit, translatePlan: translatePlan, ceremonialSquare: ceremonialSquare, lotLayout: lotLayout, grainElevator: grainElevator, TIERS: TIERS, LOOKS: LOOKS, h01: h01, vnoise: vnoise, segDist: segDist, FRONTAGE: FRONTAGE };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (G && G.CBZ) {
    G.CBZ.metroPlan = plan; G.CBZ.metroPlanStats = stats; G.CBZ.metroPlanAudit = audit; G.CBZ.metroPlanLib = API;
  }
})(typeof window !== "undefined" ? window : globalThis);

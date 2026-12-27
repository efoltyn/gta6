/* ============================================================
   world/archipelago.js — ISLANDS, KILOMETRES APART, ON ONE SEA.

   Owner, 2026-10-22: "Gang City is stupidly sized. It should be built like
   the natural disaster game, as islands, each very far away from each
   other, so they load in when you get close, and by putting them far on the
   horizon the game can load ultra fast, and even fast planes can look good
   flying over."

   THE IDEA. The sea ends sightlines the way the jail's walls do. Only the
   island you are on (or flying to) exists in full; every other island is
   its own far form standing in the haze, one draw call each. The islands
   are the disaster island's package (world/disaster_arena.js islandSteps,
   the same builder, the same code path: CBZ.islandBuild with an offset, a
   style and a seed), laid out by world/archipelago_map.js, which is data.

   WHAT BUILDS AT LOAD (the boot path):
     the sea (one sheet, CBZ.islandMakeSea, sized to the haze) and the
     abyssal floor under it; for every island its TERRAIN PHASE (the plan and
     the ground function: no meshes, ~30 ms) and its far form from that; the
     spawn island IN FULL. Nothing else.

   AS YOU MOVE (a tick on the loop's always-chain, once per frame):
     * an island whose shore comes within view.build m of you, plus the
       ground you will cover in LEAD seconds at your speed if you are heading
       at it, starts building: in slices, a few milliseconds a frame (more as
       you close on it faster than it is building), hidden, out past the haze
       line where nothing can be seen to grow;
     * built, its programs are queued (core/fxwarm.js) and it is shown, and
       its far form DISSOLVES off it (core/sight.js's dithered crossfade,
       the far form over the near one): never a pop;
     * the nearest whole island is THE island: CBZ.surv.arena (what every
       island system reads, the machines world/island_vehicles.js stands, the
       people), the island the shared sea and ground answer for
       (CBZ.islandActivate), the shore field the sea is baked against;
     * an island past view.drop m behind you that is not the island fades its
       far form back in and is DISPOSED (CBZ.islandDispose: colliders,
       platforms, frame hooks, stairs, lifts, GPU buffers). One full island at
       a time, two during a handover.
     Its far form was drawn first from the plan; once it has been built it is
     redrawn from the real buildings it stood (their footprints, roofs and
     shell colours), so the copy on the horizon is that island's own.

   THE GROUND between and across the islands is one function (groundAt): the
   whole island where it stands built, its terrain phase where it does not
   yet, and the abyssal plain everywhere else.

   PEOPLE are Gang City's (city/peds.js, one human one brain), living on
   the island in force: world/island_people.js stands them out of sight,
   gives them homes and work in the island's own buildings, keeps the hours
   and takes them away where nobody sees it; an island dropped behind you
   takes its people with it. (The disaster island's survivor crowd is the
   disaster game's; here it is only ever a boat's crew, world/sea_craft.js.)
   TRAFFIC, POLICE, WANTED: Gang City's own, on the island in force
   (world/island_town.js presents it as a town: city/vehicles.js drives its
   streets, city/traffic.js keeps its pool, city/police.js runs its force out
   of its station, world/island_police.js). An island dropped behind you takes
   its cars and officers with it (CBZ.islandTownDrop).

   API
     CBZ.archipelago.state()   what is standing, building, far; the island
     CBZ.archipelago.isles()   the live records
     CBZ.archipelago.groundAt(x, z)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const MODE = "archipelago";
  const DEV = CBZ.deviceClass || "";
  const SMALL = DEV === "phone" || DEV === "tablet";

  const DEEP = 62;                 // the abyssal plain (disaster_arena.js's shelf stops there)
  const LEAD = 9;                  // s of travel an island is built ahead of
  const FADE_S = 1.2;              // the far/near crossfade
  const WARM_S = 0.35;             // a built island's programs link before it is drawn
  /* THE FRAME'S SHARE. Every piece of streaming work (the build, joining the
     physics, the people, the sea life moving over, the teardown) is a
     resumable step, and all of it together gets this many milliseconds a
     frame, measured, never a slice count: 4 on a phone or tablet, 6 on a
     desktop, rising to at most 8 / 12 only while an island would otherwise
     arrive before it is whole. The build starts early enough for that: the
     lead is learned from how long the last island actually took here. */
  const BUDGET_MS = SMALL ? 4 : 6;
  const BUDGET_MAX = SMALL ? 8 : 12;
  const SWITCH_HYST = 250;         // m nearer another whole island must be to become THE island
  const ISLES_STAKE = 160;         // $ in your pocket when you first land (see reset)

  const ST = {
    built: false,
    map: null,
    root: null, sea: null, floor: null,
    isles: [],
    active: null,
    camSave: null,
    vel: { x: 0, z: 0, px: 0, pz: 0, has: false, t: 0 },
    chores: [],          // resumable work besides the build: { it, label }
    workMs: SMALL ? 9000 : 4000,   // what one island's build costs on this device (learned)
    lifeArena: null,     // the stand-in the sea life was stocked under
    lastT: 0,
  };
  // the far forms' crossfade: distance never decides it (a swap a world
  // away), the per-island ready uniform does
  const SWAP_NEVER = { value: 1e7 };

  /* ---- THE MAP ------------------------------------------------------------ */
  function readMap() {
    const M = CBZ.ARCHIPELAGO_MAP || { origin: { x: 0, z: 30000 }, islands: [] };
    const o = M.origin || { x: 0, z: 0 };
    const v = Object.assign({ fogNear: 420, fogFar: 5600, build: 2100, drop: 3300 }, M.view || {});
    let spawn = M.spawn;
    // a saved game comes back on the island it was left on (world/isles_save.js)
    try { const s = CBZ.islesSave && CBZ.islesSave.island ? CBZ.islesSave.island() : null; if (s && (M.islands || []).some(function (d) { return d.id === s; })) spawn = s; } catch (e) {}
    try { const q = new URLSearchParams(location.search).get("isles"); if (q) spawn = q; } catch (e) {}
    const isles = (M.islands || []).map(function (d) {
      return { def: d, id: d.id, name: d.name || d.id, x: o.x + (+d.x || 0), z: o.z + (+d.z || 0), R: +d.R || 240,
        terrain: null, far: null, farMat: null, ready: { value: 0 }, refined: false,
        job: null, arena: null, state: "far", t: 0 };
    });
    return { name: M.name || "", view: v, spawn: spawn, isles: isles, origin: { x: +o.x || 0, z: +o.z || 0 } };
  }
  function islandOpts(I, extra) {
    return Object.assign({ id: I.id, cx: I.x, cz: I.z, R: I.R, seed: I.def.seed | 0, style: I.def.style || "harbour",
      airstrip: !!I.def.airstrip, land: I.def.land || null, sea: ST.sea, world: MODE }, extra || {});
  }

  /* ---- THE GROUND, EVERYWHERE ------------------------------------------- */
  function groundAt(x, z) {
    const L = ST.isles;
    for (let i = 0; i < L.length; i++) {
      const I = L[i], reach = I.R + 760;
      const dx = x - I.x, dz = z - I.z;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      if (I.arena) return I.arena.groundHeightAt(x, z);
      if (I.terrain) return I.terrain.groundAt(x, z);
    }
    // the small places between them (world/isles_wild.js)
    const w = CBZ.islesWild ? CBZ.islesWild.groundAt(x, z) : null;
    if (w != null) return w;
    return -DEEP;
  }
  CBZ.registerGroundBase(MODE, groundAt);

  /* ---- THE FAR FORM: THAT island, simplified -----------------------------
     One merged, vertex-coloured mesh: its land (the real ground function on
     a radial grid out through the beach, the same grass colour law, rock up
     the volcano), its quay, breakwater and runway, every building as its
     footprint to its roof in its own shell colour, every tree as a crown.
     `blocks` is [{x0, x1, z0, z1, y0, y1, wall, roof}] — the plan's lots at
     first, the built island's records once it has stood. */
  const _c = new THREE.Color();
  function lin(hex) { _c.setHex(hex); return [_c.r, _c.g, _c.b]; }
  function farGeometry(T, blocks, trees) {
    const it = farSteps(T, blocks, trees, false);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }
  // (the same, on the island build's slice clock: the warm chore redraws an
  // arriving island's far form from what it stood a few rings a step)
  function* farSteps(T, blocks, trees, stepped) {
    const late = stepped && CBZ.sliceLate ? CBZ.sliceLate : function () { return false; };
    const pos = [], col = [], idx = [];
    const sea = T.oceanY, cx = T.cx, cz = T.cz, R = T.R;
    // the land: rings dense at the coast, 64 sectors
    const SECT = 64, rings = [];
    for (let i = 0; i <= 12; i++) rings.push(R * Math.pow(i / 12, 0.7));
    for (const o of [4, 10, 18, 26, 40]) rings.push(R + o);
    // (its own sand, and its own hills below: the outline you steer by)
    const c3 = [0, 0, 0], SAND = T.sand || [0.40, 0.325, 0.205], ROCK = [0.075, 0.064, 0.052];
    const WET = [SAND[0] * 0.45, SAND[1] * 0.46, SAND[2] * 0.49], HL = T.hillY && T.hillPaint ? T.hills || [] : [], PL = T.plan;
    const under = function (x, z) { for (const h of HL) if (Math.hypot(x - h.x, z - h.z) < h.r) return true; return false; };
    const base = pos.length / 3;
    for (let i = 0; i < rings.length; i++) {
      if (late()) yield 0;
      const r = rings[i], n = i === 0 ? 1 : SECT;
      for (let j = 0; j < n; j++) {
        const a = j / SECT * Math.PI * 2;
        // (rings in the coast's own units, so the headlands are drawn as land)
        const ra = T.plan && T.plan.coastOut ? T.plan.coastOut(r, a) : r;
        const x = cx + Math.cos(a) * ra, z = cz + Math.sin(a) * ra;
        // (under a hill the land goes flat: the hill is its own finer patch)
        let y = PL && HL.length && under(x, z) && r <= R ? PL.landAt(x, z) - 0.6 : T.groundAt(x, z);
        if (i === rings.length - 1) y = Math.min(y, sea - 3);    // the rim tucks under the sea
        pos.push(x, y, z);
        if (r <= R) {
          T.grassColorAt(x, z, c3);
          const k = Math.max(0, Math.min(1, (y - 10) / 22));      // grass gives out up the volcano
          for (let q = 0; q < 3; q++) c3[q] += (ROCK[q] - c3[q]) * k;
          col.push(c3[0], c3[1], c3[2]);
        } else {
          const w = y < sea + 0.1 ? 1 : 0;
          col.push(SAND[0] + (WET[0] - SAND[0]) * w, SAND[1] + (WET[1] - SAND[1]) * w, SAND[2] + (WET[2] - SAND[2]) * w);
        }
      }
    }
    // centre fan, then quads ring to ring
    for (let j = 0; j < SECT; j++) idx.push(base, base + 1 + ((j + 1) % SECT), base + 1 + j);
    for (let i = 1; i < rings.length - 1; i++) {
      const a0 = base + 1 + (i - 1) * SECT, b0 = a0 + SECT;
      for (let j = 0; j < SECT; j++) {
        const j1 = (j + 1) % SECT;
        idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j);
      }
    }
    /* THE HILLS, EACH ON ITS OWN RINGS. The land's grid is 20 m between its
       vertices, and a sugarloaf 60 m across came out of it as a broken
       tooth: a different shape from the one you land under. */
    for (const h of HL) {
      if (late()) yield 0;
      const FM = CBZ.islandForms, form = h.form && h.form !== "volcano" && FM ? h.form : null;
      const SC = form === "quarry" ? 44 : form ? 32 : h.volcano ? 40 : 18;
      const fr = form === "piton" ? [0.05, 0.12, 0.2, 0.3, 0.42, 0.56, 0.72, 0.88, 1] : form === "dome" ? [0.15, 0.32, 0.46, 0.56, 0.64, 0.7, 0.75, 0.8, 0.9, 1]
        : form === "quarry" ? [0.1, 0.2, 0.27, 0.34, 0.41, 0.48, 0.55, 0.62, 0.7, 0.8, 0.9, 1] : form ? [0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.87, 1]
        : h.volcano ? [0.09, 0.172, 0.21, 0.27, 0.35, 0.45, 0.58, 0.75, 1] : [0.25, 0.5, 0.75, 1];
      const b0 = pos.length / 3;
      const vert = function (d, a, edge) {
        const x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d, y = T.hillY(h, d, a);
        pos.push(x, edge ? Math.min(y, T.groundAt(x, z)) - 1.2 : y, z);
        T.hillPaint(h, d, a, y, c3); col.push(c3[0], c3[1], c3[2]);
      };
      vert(0, 0, false);
      for (let i = 0; i < fr.length; i++) for (let j = 0; j < SC; j++) {
        const a = j / SC * Math.PI * 2, rr = form ? FM.reach(h, a) : h.reach ? h.reach(a) : h.r;
        vert(rr * fr[i] * (i === fr.length - 1 ? 0.999 : 1), a, i === fr.length - 1);
      }
      for (let j = 0; j < SC; j++) idx.push(b0, b0 + 1 + ((j + 1) % SC), b0 + 1 + j);
      for (let i = 1; i < fr.length; i++) {
        const a0 = b0 + 1 + (i - 1) * SC, q0 = a0 + SC;
        for (let j = 0; j < SC; j++) { const j1 = (j + 1) % SC; idx.push(a0 + j, a0 + j1, q0 + j, a0 + j1, q0 + j1, q0 + j); }
      }
    }
    // boxes: buildings, the quay, the breakwater, the runway
    // (each face its own four vertices: r128's Lambert lights per vertex, so a
    // box with shared corners would shade as a blob)
    const FACES = [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]];
    function box(x0, x1, y0, y1, z0, z1, wall, roof) {
      const V = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
      for (let f = 0; f < FACES.length; f++) {
        const F = FACES[f], b = pos.length / 3, c = f === 4 ? roof : wall;
        for (let k = 0; k < 4; k++) { const v = V[F[k]]; pos.push(v[0], v[1], v[2]); col.push(c[0], c[1], c[2]); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    for (let i = 0; i < blocks.length; i++) { const B = blocks[i]; box(B.x0, B.x1, B.y0, B.y1, B.z0, B.z1, B.wall, B.roof); if ((i & 63) === 63 && late()) yield 0; }
    if (CBZ.islandLandmarks) for (const B of CBZ.islandLandmarks.far(T)) box(B.x0, B.x1, B.y0, B.y1, B.z0, B.z1, B.wall, B.roof);
    const P = T.plan;
    if (P && P.harbour) {
      const Q = P.harbour.quay, CON = [0.22, 0.21, 0.195];
      box(Q.x0, Q.x1, sea - 2, Q.top, Q.z0, Q.z1, CON, CON);
      const BW = P.harbour.breakwater || [], hw = P.harbour.half || 3, RK = [0.09, 0.085, 0.075];
      for (const s of BW) box(Math.min(s.ax, s.bx) - hw, Math.max(s.ax, s.bx) + hw, sea - 2, P.harbour.crest || 1.5,
        Math.min(s.az, s.bz) - hw, Math.max(s.az, s.bz) + hw, RK, RK);
    }
    if (P && P.airstrip) {
      const A = P.airstrip;
      box(A.x0, A.x1, sea - 3, A.deck, A.z0, A.z1, [0.20, 0.195, 0.18], [0.07, 0.07, 0.072]);
    }
    // trees: a squat crown on a stalk (an octahedron), canopy green
    const LEAF = [0.030, 0.065, 0.020];
    for (let ti = 0; ti < trees.length; ti++) {
      const t = trees[ti];
      if ((ti & 255) === 255 && late()) yield 0;
      const b = pos.length / 3, r = t.r, y = t.y;
      pos.push(t.x, y + r * 2.1, t.z, t.x + r, y + r, t.z, t.x, y + r, t.z + r, t.x - r, y + r, t.z, t.x, y + r, t.z - r, t.x, y, t.z);
      for (let k = 0; k < 6; k++) col.push(LEAF[0], LEAF[1], LEAF[2]);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2, b, b + 4, b + 3, b, b + 1, b + 4,
        b + 5, b + 1, b + 2, b + 5, b + 2, b + 3, b + 5, b + 3, b + 4, b + 5, b + 4, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    if (late()) yield 0;
    if (stepped && CBZ.normalsSteps) yield* CBZ.normalsSteps(geo); else geo.computeVertexNormals();
    if (stepped && CBZ.sphereSteps) yield* CBZ.sphereSteps(geo); else geo.computeBoundingSphere();
    return geo;
  }
  // the plan's version: every lot to its storeys, in the colour its shell will wear
  function planBlocks(T) {
    const out = [], P = T.plan;
    if (!P) return out;
    for (const l of P.lots) {
      const wall = lin(T.lotColor(l)), roof = [wall[0] * 0.62, wall[1] * 0.62, wall[2] * 0.62];
      const gy = l.gy != null ? l.gy : 0;
      const h = (l.kind === "station" ? 1 : Math.max(1, l.storeys || 1)) * T.FH + (l.kind === "tower" || l.kind === "hotel" ? 2.4 : 0.6);
      out.push({ x0: l.bx0, x1: l.bx1, z0: l.bz0, z1: l.bz1, y0: gy - 0.4, y1: gy + h, wall: wall, roof: roof });
    }
    return out;
  }
  function planTrees(T) {
    const out = [], P = T.plan;
    if (!P) return out;
    for (const t of P.trees) out.push({ x: t.x, z: t.z, y: T.groundAt(t.x, t.z) + 1.5, r: t.kind === "palm" ? 2.0 : 2.6 });
    return out;
  }
  // the built version: the records the island stood (footprint, roof, shell colour)
  function realBlocks(A) {
    const out = [];
    // a venue site that is not a building (world/island_lots.js: the motel's
    // row, the car lot's cabin) says which of it stands up: s.far, world boxes
    const S = (A.island && A.island.sites) || [];
    for (const s of S) if (s && s.far) for (const f of s.far) {
      const wall = lin(s.color != null ? s.color : 0x9a948a), rf = s.roofHex != null ? lin(s.roofHex) : wall;
      out.push({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, y0: s.gy - 0.4, y1: f.y1 + 0.3, wall: wall, roof: [rf[0] * 0.62, rf[1] * 0.62, rf[2] * 0.62] });
    }
    for (const b of A.fragile || []) {
      if (!b || b.fallen) continue;
      const wall = lin(b.color != null ? b.color : 0x9a948a), rf = b.roofHex != null ? lin(b.roofHex) : wall;
      const top = Math.max(b.roofY != null ? b.roofY : b.gy + b.h, b.liftTop != null ? b.gy + b.liftTop : -1e9, b.gy + b.h);
      out.push({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2, y0: b.gy - 0.4, y1: top + 0.5,
        wall: wall, roof: [rf[0] * 0.62, rf[1] * 0.62, rf[2] * 0.62] });
      // what stands beside it as part of it (a fire station's engine bay)
      if (b.far) for (const f of b.far) out.push({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, y0: b.gy - 0.4, y1: f.y1 + 0.3,
        wall: wall, roof: [rf[0] * 0.62, rf[1] * 0.62, rf[2] * 0.62] });
    }
    return out;
  }
  function realTrees(A) {
    const out = [];
    for (const t of A.flammable || []) {
      const y = t.trunk && t.trunk.position ? t.trunk.position.y : (A.groundHeightAt ? A.groundHeightAt(t.x, t.z) : 0);
      out.push({ x: t.x, z: t.z, y: y + 1.5, r: t.palm ? 2.0 : 2.6 });
    }
    return out;
  }

  /* ---- THE AIR: one law for the sea, the island under you and every other
     The near world wears the scene's fog (view.fogNear..fogFar, 420..5600 m),
     which is what keeps the island you are on cheap; but the islands are
     6.8 to 15 km apart. Under that fog alone every other island was solid
     fog colour, so the far forms once wore a private haze of their own,
     while the sea (a 6 km disc fogged out by 5.6 km) did not: from a plane
     the sea ENDED in a pale band of sky colour and the next island stood in
     that band, above the water. Owner, 2026-10-22: "it looks like the
     islands are floating in the distance, above the horizon ... There's no
     reason to do fake horizons."
     Now the air is one law, in the shared fog chunk itself (core/
     renderer.js, CBZ.setFarAir), so everything fogged obeys it at the same
     distance: the sea, the abyssal plain, the island you are on, every far
     form, a boat, a plane. The scene's fog up to the point where it reaches
     FAR_A of the way (so a far form and its near form dissolve into each
     other in the same air), from there a slow exponential toward the same
     horizon colour with extinction length FAR_L, thinned with height like
     all the game's air, and the visibility limit melting it onto exactly
     the sky's horizon colour between AIR_D0 and AIR_D1 of view depth. The
     sea runs out to SEA_R, past the visibility limit at every corner of the
     frame, and the camera sees to AIR_D1: the water reaches every island
     you can see and goes on past it until it is the sky.
     The next island is a silhouette in the haze by day and, the dark being
     the fog colour, a cluster of its own lights by night (core/lodlights.js,
     whose isles' air uses the same length). The same law in JS:
     CBZ.archipelago.farHazeAt(d[, eyeY]). */
  const FAR_A = 0.45, FAR_L = 25000;
  const AIR_D0 = 16000, AIR_D1 = 42000;   // m of view depth: the visibility limit
  // the sea's radius: AIR_D1 is planar depth, and at the frame's corner (a
  // wide lens, ~66 degrees off the axis) the same depth is 2.5x the radius
  const SEA_R = AIR_D1 * 2.5;
  function sstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function farHazeAt(d, near, far, eyeY) {
    let f = sstep(near, far, d);
    if (far < 2000) return f;
    const d1 = near + (far - near) * FAR_A, a = sstep(near, far, d1);
    if (d > d1) f = 1 - (1 - a) * Math.exp(-(d - d1) / FAR_L);
    // the height thinning (core/renderer.js RENDER_FOG_HEIGHT/FLOOR), for a
    // sea-level fragment seen from eyeY
    const C = CBZ.CONFIG || {};
    if (C.RENDER_HEIGHT_FOG_V1 !== false) {
      const H = Math.max(1, +C.RENDER_FOG_HEIGHT || 110), FL = Math.max(0, Math.min(0.95, +C.RENDER_FOG_FLOOR || 0.3));
      f *= FL + (1 - FL) * Math.exp(-Math.max(0, (eyeY || 0) * 0.5) / H);
    }
    f = f + (1 - f) * sstep(AIR_D0, AIR_D1, d);
    return Math.max(0, Math.min(1, f));
  }
  function makeFar(I, geo) {
    if (I.far) {
      const old = I.far.geometry;
      I.far.geometry = geo;
      if (old) old.dispose();
      return;
    }
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    m.name = "archipelago-far-" + I.id;
    // (no permanent polygon offset: it would lift the far form's drowned
    // beach through the sea; cover() pulls it forward only while the two
    // forms of one island overlap, during a crossfade)
    if (CBZ.sightFade) CBZ.sightFade(m, "far", { anchor: "world", swap: SWAP_NEVER, ready: I.ready });
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = "archipelago-far-" + I.id;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    I.far = mesh; I.farMat = m;
    ST.root.add(mesh);
  }

  /* ---- THE SEA AND ITS FLOOR -------------------------------------------- */
  // (the sheet is made once a session: its material joins water_spec.js's
  // list of seas for good, so a second visit reuses it)
  let seaKeep = null, seaSpan = 0;
  function buildSea(view) {
    // (waterBuildDisasterGeometry's disc reaches 0.78 of the span)
    const span = Math.max(2048, SEA_R / 0.78);
    if (!seaKeep || seaSpan !== span) { seaKeep = CBZ.islandMakeSea ? CBZ.islandMakeSea(span) : null; seaSpan = span; }
    const sea = seaKeep;
    if (sea) ST.root.add(sea);
    ST.sea = sea;
    // the abyssal plain: one disc under the whole visible sea, on the camera
    const fg = new THREE.CircleGeometry(SEA_R, 64);
    fg.rotateX(-Math.PI / 2);
    const fm = new THREE.MeshLambertMaterial({ color: 0x060d15 });
    fm.name = "archipelago-abyss";      // never water/ocean/sea (test contract)
    const floor = new THREE.Mesh(fg, fm);
    floor.name = "archipelago-abyss";
    floor.position.y = -DEEP - 0.6;
    floor.frustumCulled = false;
    ST.root.add(floor);
    ST.floor = floor;
  }

  /* AN ISLAND'S TERRAIN RECORD IS ONLY EVER ITS TERRAIN PHASE (the plan and
     the ground function, CBZ.islandTerrain: no meshes). Never a build's own
     record (job.terrain): that one holds the island's root and, through its
     ground function's closure, the build generator's scope, i.e. the whole
     island, for as long as the record lives, which is the whole session. */
  function lightTerrain(I) {
    try { return CBZ.islandTerrain(islandOpts(I)); } catch (e) { console.error("[archipelago terrain " + I.id + "]", e); return null; }
  }

  /* ONE COPY OF AN ISLAND'S STATIC SURFACES. Its shells, interiors, fit-outs,
     dressing, roads and ground keep their normals and vertex colours on the
     GPU only, once uploaded (core/batch.js CBZ.gpuOnlyAttrs: a reader gets
     them back from the GPU, so nothing that reads them changes). Positions,
     indices and UVs stay: every raycast reads them. Glass, lamps and signs
     are left alone (they shatter, glow and repaint). */
  const ONE_COPY = /^(island-shell$|island-interior-|island-fit-|island-office|island-cityhall|island-dressing-|island-breakwater|island-harbour-|island-door$|island-police|island-flat-door|island-airstrip$|island-moored|island-hotel-room|island-hotel-door|island-desk|survival-(land|roads|junctions|sidewalks|road-paint|street-furniture|seabed|volcano|beach-shore)$)/;
  const NOT_ONE = /glass|lit|sign/;
  const ONE_ATTRS = ["normal", "color"];
  const ONE_NORM = ["normal"];
  function* oneCopySteps(root) {
    if (!root || !CBZ.gpuOnlyAttrs) return;
    const late = CBZ.sliceLate || function () { return false; };
    const stack = [[root, false]];
    let seen = 0;
    while (stack.length) {
      const pair = stack.pop(), o = pair[0];
      const inMoored = pair[1] || (typeof o.name === "string" && o.name.indexOf("island-moored") === 0);
      for (let c = o.children.length - 1; c >= 0; c--) stack.push([o.children[c], inMoored]);
      if ((++seen & 1023) === 1023 && late()) yield 0;
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) continue;
      const matName = (o.material && !Array.isArray(o.material) && o.material.name) || "";
      const nm = o.name || matName;
      if ((!nm || !ONE_COPY.test(nm)) && !inMoored) continue;
      if (NOT_ONE.test(nm) || NOT_ONE.test(matName)) continue;
      const g = o.geometry;
      // (survival-beach-shore repaints vertex colours for live swash wetness: keep color in JS, drop normal)
      if (g && !g._shared) CBZ.gpuOnlyAttrs(g, nm === "survival-beach-shore" ? ONE_NORM : ONE_ATTRS);
    }
  }

  /* ---- BUILD / SHOW / DROP ---------------------------------------------- */
  function startJob(I) {
    if (I.job || I.arena) return;
    I.job = CBZ.islandBuild(islandOpts(I, { hidden: true }));
    I.state = "building"; I.t = 0;
  }
  function jobDone(I) {
    const job = I.job;
    if (!job.arena) {                    // a failed build stays a far form
      console.error("[archipelago] " + I.id + " did not build", job.failed);
      try { CBZ.islandDispose(job); } catch (e) {}
      I.job = null; I.state = "far"; I.failedAt = performance.now();
      return;
    }
    I.arena = job.arena;
    if (!I.terrain) I.terrain = lightTerrain(I);
    // (what an island costs is its build AND its warm-up: the venues fit out
    // in the warm chore, and the island is shown only once they are in)
    I.warmMs = 0;
    // what is left before it can be shown, each its own step: its far form
    // redrawn from what it actually stood, its programs queued, its walls
    // joining the physics
    I.state = "warming"; I.t = 0; I.warmDone = false;
    chore(I.id + ":warm", (function* () {
      try { makeFar(I, yield* farSteps(I.terrain || job.terrain, realBlocks(I.arena), realTrees(I.arena), true)); I.refined = true; } catch (e) { console.error("[archipelago far]", e); }
      yield 0;
      try { if (CBZ.shaderQueue) CBZ.shaderQueue(I.arena.root, { full: true }); } catch (e) {}
      yield 0;
      if (job.attachSteps) yield* job.attachSteps(); else if (job.attach) job.attach();
      // (after the fit-outs, before the upload: each attribute goes GPU-only as it goes up)
      yield* oneCopySteps(I.arena.root);
      if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
      /* ONE ISLAND AT A TIME, NOT TWO. It is whole and in the world now, so
         it can be THE island (tick below) while it is still hidden, and the
         one you are leaving, out past the drop line behind you where nobody
         sees it go, is taken down BEFORE this one's buffers go up to the
         GPU: the two islands' arrays and buffers never stand together
         (memscope --isles --travel: the both-islands moment was the peak).
         A few seconds at most, and never once it is close enough to matter. */
      I.joined = true;
      const mobile = SMALL || !!CBZ.isMobileDevice;
      const w0 = performance.now();
      const leaving = function () {
        return ST.isles.some(function (O) { return O !== I && O.arena && (O._shore || 0) > ST.map.view.drop * (mobile ? 0.85 : 0.9); }) ||
          ST.chores.some(function (c) { return /:drop$/.test(c.label); });
      };
      while (performance.now() - w0 < (mobile ? 6000 : 4000) && I._shore > (mobile ? 800 : 1500) && leaving()) yield "frame";
      // its vertex buffers and textures go up to the GPU a few MB a step
      // while it is still hidden (core/fxwarm.js): the frame it appears in
      // uploads nothing
      if (CBZ.uploadSteps) { try { yield* CBZ.uploadSteps(I.arena.root, { bytes: mobile ? 1.5e6 : 4e6 }); } catch (e) { console.error("[archipelago upload]", e); } }
      if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
      I.warmDone = true;
      ST.workMs = ST.workMs * 0.5 + (job.ms + (I.warmMs || 0)) * 0.5;
    })(), I);
  }
  // resumable work, run under the frame's share (tick below)
  // (isle: the island whose arrival waits on it; its steps' time is counted
  // on isle.warmMs, the rest of what that island costs to bring in)
  function chore(label, it, isle) { ST.chores.push({ label: label, it: it, isle: isle || null }); }
  // the far form wins its ties with the near one while they dissolve into each other
  function cover(I, on) {
    const m = I.farMat;
    if (!m) return;
    m.polygonOffset = !!on;
    m.polygonOffsetFactor = on ? -1 : 0;
    m.polygonOffsetUnits = on ? -4 : 0;
  }
  function showNear(I) {
    // (its walls, floors and sight lines joined the world while it warmed)
    I.arena.root.visible = true;
    I.ready.value = 0;
    if (I.far) I.far.visible = true;
    cover(I, true);
    I.state = "fadeIn"; I.t = 0;
  }
  function beginDrop(I) {
    if (I.far) I.far.visible = true;
    cover(I, true);
    I.state = "fadeOut"; I.t = 0;
  }
  // what the player is in (a jet, a boat) is parented under the island it
  // came from: it leaves with the player, never with the island
  function rescue(root) {
    // (into the island in force only while it is shown: one taking over
    // while it still warms, hidden, would hide the jet you are flying)
    const P = CBZ.player, to = ST.active && ST.active.arena && ST.active.arena.root.visible ? ST.active.arena.root : ST.root;
    if (!P || !root || to === root) return;
    for (const m of [P._aircraft, P.driving ? P._vehicle : null]) {
      const grp = m && m.group;
      if (!grp) continue;
      for (let p = grp.parent; p; p = p.parent) if (p === root) { to.add(grp); break; }
    }
  }
  function dropNear(I) {
    if (I === ST.active) return;
    if (I.far) I.far.visible = true;
    if (I.arena) rescue(I.arena.root);
    // its traffic, its officers, its station's fittings and its people go with it
    if (I.arena && CBZ.islandTownDrop) { try { CBZ.islandTownDrop(I.arena); } catch (e) { console.error("[archipelago town drop]", e); } }
    if (I.arena && CBZ.islandPeople) { try { CBZ.islandPeople.drop(I.arena); } catch (e) { console.error("[archipelago people drop]", e); } }
    // taken down a frame's share at a time (registries first, then the GPU)
    const job = I.job;
    if (job) chore(I.id + ":drop", (function* () {
      if (CBZ.islandDisposeSteps) yield* CBZ.islandDisposeSteps(job);
      else if (CBZ.islandDispose) CBZ.islandDispose(job);
      if (CBZ.islandFitKitClearCache) { try { CBZ.islandFitKitClearCache(); } catch (e) {} }
      if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
    })());
    I.job = null; I.arena = null; I.joined = false;
    I.ready.value = 0;
    cover(I, false);
    I.state = "far"; I.t = 0;
  }

  /* ---- THE ISLAND IN FORCE ---------------------------------------------- */
  function activate(I) {
    // (from the open sea, the island before it is the one the sea life comes from)
    const prev = ST.active || ST.seaFrom;
    ST.active = I; ST.seaFrom = null;
    const A = I.arena;
    if (CBZ.surv) CBZ.surv.arena = A;
    if (CBZ.islandActivate) CBZ.islandActivate(A, groundAt);
    if (A.island) CBZ.island = A.island;
    // the sea learns this island's shore (a slice a frame, water_spec.js)
    if (ST.sea && CBZ.waterSetField && A.bakeShoreField) { const f = A.bakeShoreField(); if (f) CBZ.waterSetField(ST.sea, f); }
    // its people: the last island's leave with it, this one's are stood
    // where nobody is looking, one at a time; its sea fills from the last one's
    if (prev !== I) {
      if (CBZ.clearSurvivorBots) CBZ.clearSurvivorBots();
      if (CBZ.islandPeople) chore(I.id + ":people", CBZ.islandPeople.populate(A));
      if (prev) chore(I.id + ":sealife", migrateLife(A));
    }
  }
  /* ---- THE OPEN SEA: NO ISLAND IN FORCE ----------------------------------
     A jet does Port Royal to Highgate in half a minute, and the next island
     starts building while the last one is still THE island: both stood in
     memory at once, the whole of the flight (memscope --isles --travel 250:
     a 1.2 GB peak on a phone). So once you are in the air, out past the drop
     line of the island you left (3.3 km: in the haze behind you, its far form
     standing in for it), with the next one on its way, nothing is in force:
     the island you left fades to its far form and is taken down while the
     next one is still being built.
     "Nothing" is a real arena with nothing on it: the sea. Every system that
     asks CBZ.surv.arena keeps an answer: the water and the swimmer
     (disaster_arena.js's queries read the module arena and the ground
     function, the archipelago's own: terrain phase, abyssal plain), the
     shared sea sheet, the camera. What only an ISLAND has (A.island: people,
     traffic, police, venues, the machines, world/island_vehicles.js) stands
     down, because the sea publishes none. On the ground, in a boat or in the
     water there is always an island in force, as before: the open sea is for
     an aircraft in flight. */
  function seaArena(from) {
    const S0 = ST.atSea || (ST.atSea = { atSea: true, id: null, island: null, sharedSea: true, root: null, ocean: null,
      center: { x: 0, z: 0 }, radius: 1e5, dryR: 0.001, oceanY: -0.8, seaR: 0,
      fragile: [], flammable: [], hills: [], islets: [], elevators: [], glass: [], cars: [], carSpots: [],
      groundHeightAt: groundAt, _rigs: {} });
    const oy = Number.isFinite(from && from.oceanY) ? from.oceanY : -0.8;
    S0.root = ST.root; S0.ocean = ST.sea; S0.oceanY = oy;
    const P = CBZ.player;
    if (P && P.pos) { S0.center.x = P.pos.x; S0.center.z = P.pos.z; }
    S0._rigs = { meanY: function () { return oy + (CBZ.waterSurge ? CBZ.waterSurge() : 0); } };
    return S0;
  }
  function toSea() {
    const I = ST.active;
    if (!I || !I.arena) return;
    const S0 = seaArena(I.arena);
    ST.seaFrom = I; ST.active = null;
    if (CBZ.surv) CBZ.surv.arena = S0;
    if (CBZ.islandActivateSea) CBZ.islandActivateSea(S0, groundAt); else if (CBZ.islandActivate) CBZ.islandActivate(S0, groundAt);
    // the sea forgets the last island's shore (out in the haze behind you)
    if (ST.sea && CBZ.waterClearField) CBZ.waterClearField(ST.sea);
    seaG.shoreOf = null; seaG.shore = null;
  }
  function inFlight() {
    const P = CBZ.player, C = P && P._aircraft;
    return !!(C && !C.onGround && !C.destroyed && !P.dead);   // (P.driving is set in a cockpit too)
  }

  /* THE SEA LIFE (city/wildlife.js, the shark sim's and the disaster island's
     own population) is stocked ONCE for the archipelago, round the spawn
     island, under the archipelago's own root. When another island takes
     over, every school still round the last one and out of anybody's sight
     is moved across to water round the new one, a few a step: the same
     animals, never a second stocking. */
  function stockLife(A) {
    if (!CBZ.cityWildlifeStock || !ST.root) return;
    ST.lifeArena = { root: ST.root, center: { x: A.center.x, z: A.center.z }, radius: A.radius, archipelago: true };
    try { CBZ.cityWildlifeStock(ST.lifeArena); } catch (e) { console.error("[archipelago sea life]", e); }
  }
  /* OUT OF SIGHT is out of the view, not only far away: the water round the
     island you are standing on is all within 1.2 km of you, so a school
     could never be moved anywhere you might see and the far test alone left
     every one of them behind, swimming round an island that was gone (the
     leak check: 22 animals on a dropped Port Royal). Behind the camera, or
     past 1.2 km, or under 6 m of sea 300 m off, nobody sees it arrive. */
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  function unseenFn() {
    const cam = CBZ.camera;
    if (!cam) return function () { return true; };
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
    _fr.setFromProjectionMatrix(_pm);
    const cx = cam.position.x, cz = cam.position.z;
    return function (x, z) {
      const d = Math.hypot(cx - x, cz - z);
      if (d > 1200) return true;
      if (d < 60) return false;
      _sp.center.set(x, A_SEA_Y(), z); _sp.radius = 12;
      return !_fr.intersectsSphere(_sp) || d > 300;
    };
  }
  function A_SEA_Y() { return ST.active && ST.active.arena && Number.isFinite(ST.active.arena.oceanY) ? ST.active.arena.oceanY - 6 : -6; }
  function* migrateLife(A) {
    const L = CBZ.cityWildlife, WF = CBZ.waterField;
    if (!L || !L.length || !WF || !WF.randomWaterPoint) return;
    let far = unseenFn();
    const seen = new Set();
    let rs = 0x5eed;
    const rnd = function () { rs = (Math.imul(rs, 1103515245) + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a || a.dead || !a.species || !a.species.aquatic || !a.pos) continue;
      const hr = a.herd;
      if (hr && seen.has(hr)) continue;
      if (hr) seen.add(hr);
      const members = hr ? hr.members : [a];
      // a school round the new island already, or one somebody can see, stays
      if (Math.hypot(a.pos.x - A.center.x, a.pos.z - A.center.z) < A.radius + 1800) continue;
      if (!members.every(function (m) { return far(m.pos.x, m.pos.z); })) continue;
      // (the new island's water may still be baking: try again next step,
      // a few times, rather than leave the school behind)
      let to = null;
      for (let tries = 0; tries < 8 && !to; tries++) {
        for (let t = 0; t < 8 && !to; t++) {
          const q = WF.randomWaterPoint(rnd, { cx: A.center.x, cz: A.center.z, r0: A.radius + 60, r1: A.radius + 1400, clearance: 12 });
          if (q && Math.hypot(q.x - A.center.x, q.z - A.center.z) < A.radius + 1800 && far(q.x, q.z)) to = q;
        }
        if (!to) { yield 0; far = unseenFn(); }
      }
      if (!to) continue;
      const dx = to.x - a.pos.x, dz = to.z - a.pos.z;
      for (const m of members) {
        if (!m || !m.pos) continue;
        m.pos.x += dx; m.pos.z += dz;
        if (m.home) { m.home.x += dx; m.home.z += dz; }
      }
      if (hr) { hr.cx = (hr.cx || 0) + dx; hr.cz = (hr.cz || 0) + dz; }
      yield 0;
    }
  }

  /* ---- THE BOOT -------------------------------------------------------- */
  function boot() {
    if (ST.built) return;
    ST.map = readMap();
    ST.isles = ST.map.isles;
    ST.root = new THREE.Group();
    ST.root.name = "archipelago";
    CBZ.scene.add(ST.root);
    buildSea(ST.map.view);
    // every island as data first, then what lies between them and what sails
    // there: a pier's timetable and a gull's roost are read off all of them
    for (const I of ST.isles) if (!I.terrain) I.terrain = lightTerrain(I);
    if (CBZ.islesWild) { try { CBZ.islesWild.boot(ST.root, ST.map.origin, ST.sea); } catch (e) { console.error("[isles wild]", e); } }
    if (CBZ.islesSea) { try { CBZ.islesSea.boot(ST.root, ST.isles, ST.map.origin); } catch (e) { console.error("[isles sea]", e); } }
    let spawnI = ST.isles.find(function (I) { return I.id === ST.map.spawn; }) || ST.isles[0];
    if (!spawnI) { ST.built = true; return; }
    // the spawn island, whole
    spawnI.job = CBZ.islandBuild(islandOpts(spawnI));
    spawnI.job.finish();
    if (spawnI.job.arena) {
      const a0 = performance.now();
      spawnI.job.attach();
      // what an island costs to build and fit out on THIS device, first
      // measured here (a first build pays for every cache, so a warm one is
      // ~0.7 of it)
      ST.workMs = Math.max(1500, (spawnI.job.ms + performance.now() - a0) * 0.7);
      spawnI.arena = spawnI.job.arena;
      // (its terrain record is the terrain PHASE, like every island's, made
      // above: the build's own record carries the island's root
      // and its generator's whole scope, so keeping it here kept the spawn
      // island's every array alive after it was dropped behind you: 235 MB
      // on a phone, the first flight off Port Royal)
      spawnI.arena.root.visible = true;
      spawnI.state = "near";
      { const it = oneCopySteps(spawnI.arena.root); for (let r = it.next(); !r.done; r = it.next()) {} }
      if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
    } else { spawnI.job = null; }
    // every far form
    for (const I of ST.isles) {
      if (!I.terrain) continue;
      try {
        const geo = I.arena ? farGeometry(I.terrain, realBlocks(I.arena), realTrees(I.arena)) : farGeometry(I.terrain, planBlocks(I.terrain), planTrees(I.terrain));
        makeFar(I, geo);
        I.refined = !!I.arena;
      } catch (e) { console.error("[archipelago far " + I.id + "]", e); }
      if (I.state === "near" && I.far) { I.far.visible = false; I.ready.value = 1; }
    }
    // boat hulls are built lazily on first harbour berth / sea spawn (world/water_hulls.js)
    ST.built = true;
    // activate() queues the :people chore so NPCs stand up smoothly across frames
    if (spawnI.arena) { activate(spawnI); stockLife(spawnI.arena); }
  }
  // leaving the mode takes the whole archipelago down (systems/state.js
  // setMode calls CBZ.archipelagoExit before the next mode builds, so the
  // island crowd is cleared before that mode stands its own)
  function mine(A) { return !!A && ST.isles.some(function (I) { return I.arena === A; }); }
  function teardown(clearPeople) {
    if (!ST.built) return;
    if (clearPeople && CBZ.clearSurvivorBots) { try { CBZ.clearSurvivorBots(); } catch (e) {} }
    // the islands' people leave with the islands (the next mode stands its own)
    if (CBZ.islandPeople) { try { CBZ.islandPeople.leave(); } catch (e) { console.error("[archipelago people leave]", e); } }
    if (CBZ.islesSea) { try { CBZ.islesSea.leave(); } catch (e) { console.error("[isles sea leave]", e); } }
    if (CBZ.islesWild) { try { CBZ.islesWild.leave(); } catch (e) { console.error("[isles wild leave]", e); } }
    const P = CBZ.player;
    if (P && P._aircraft && P._aircraft._world === MODE && CBZ.cityPlayerAircraftExit) { try { CBZ.cityPlayerAircraftExit(); } catch (e) {} }
    if (P && P.driving && P._vehicle && P._vehicle._world === MODE && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} }
    // the island force, the island traffic and the wanted state end with the islands
    if (CBZ.islandTownLeave) { try { CBZ.islandTownLeave(); } catch (e) { console.error("[archipelago town leave]", e); } }
    // the island machines (world/island_vehicles.js): the jet, the boat, the
    // cars, the helipad and its stair, if they stand on one of these islands
    const IV = CBZ.islandVehicles;
    if (IV && IV.leave && IV.arenaOf && mine(IV.arenaOf())) { try { IV.leave(); } catch (e) { console.error("[archipelago machines]", e); } }
    // (work that was mid-way finishes now: a half-taken-down island is not left behind)
    for (const c of ST.chores.splice(0)) { try { for (let r = c.it.next(); !r.done; r = c.it.next()) {} } catch (e) {} }
    const ownSurv = CBZ.surv && mine(CBZ.surv.arena);
    const ownActive = CBZ.islandActive && mine(CBZ.islandActive());
    for (const I of ST.isles) {
      if (I.job) { try { CBZ.islandDispose(I.job); } catch (e) {} }
      I.job = null; I.arena = null;
      if (I.far) { I.far.geometry.dispose(); if (I.farMat) I.farMat.dispose(); I.far = null; }
    }
    if (ST.root && ST.root.parent) ST.root.parent.remove(ST.root);
    if (ST.sea && ST.root) ST.root.remove(ST.sea);
    if (ST.floor) { ST.floor.geometry.dispose(); ST.floor.material.dispose(); }
    ST.root = ST.sea = ST.floor = null;
    ST.isles = []; ST.active = null; ST.built = false;
    if (ownSurv) CBZ.surv.arena = null;
    if (ownActive && CBZ.islandForget) CBZ.islandForget();
    if (CBZ.islandFitKitClearCache) { try { CBZ.islandFitKitClearCache(); } catch (e) {} }
    if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
    if (ST.camSave && CBZ.camera) {
      CBZ.camera.far = ST.camSave.far; CBZ.camera.near = ST.camSave.near;
      CBZ.camera.updateProjectionMatrix();
    }
    ST.camSave = null;
    if (CBZ.setFarAir) CBZ.setFarAir(0);
  }

  /* ---- THE TICK: once a frame, on the always-chain ---------------------- */
  const _rested = [];
  function tick(dt) {
    if (!ST.built) return;
    if (g.mode !== MODE) { teardown(false); return; }
    // the eye's reach, and the haze, are the archipelago's
    const cam = CBZ.camera, V = ST.map.view, P = CBZ.player;
    if (cam) {
      if (!ST.camSave) ST.camSave = { far: cam.far, near: cam.near };
      const air = !!(P && P._aircraft);
      // (the near plane buys depth precision at range: a waterline 2 km off
      // flickers on a 0.1 m plane; nothing in a seat or a cockpit is closer)
      // THE FAR PLANE IS THE END OF THE AIR. Depth precision is the near
      // plane's (dz ~ d^2 / (near * 2^24), whatever the far plane), so the far
      // plane can stand where the air has finished every pixel (AIR_D1) at no
      // cost to the waterline: whatever it cuts is already the sky's colour.
      const wantFar = AIR_D1 + 500;
      const wantNear = air ? 0.75 : (P && P.driving ? 0.5 : 0.2);
      if (cam.far !== wantFar || cam.near !== wantNear) { cam.far = wantFar; cam.near = wantNear; cam.updateProjectionMatrix(); }
    }
    if (ST.floor && cam) { ST.floor.position.x = cam.position.x; ST.floor.position.z = cam.position.z; }
    if (g.state !== "playing" || !P || !P.pos) return;
    // the body's ground velocity (smoothed), for building ahead of it
    const now = performance.now(), Vl = ST.vel;
    if (!Vl.has) { Vl.has = true; Vl.px = P.pos.x; Vl.pz = P.pos.z; Vl.t = now; }
    else if (now - Vl.t > 100) {
      const s = (now - Vl.t) / 1000, vx = (P.pos.x - Vl.px) / s, vz = (P.pos.z - Vl.pz) / s;
      if (Math.hypot(vx, vz) < 600) { const k = Math.min(1, s / 0.5); Vl.x += (vx - Vl.x) * k; Vl.z += (vz - Vl.z) * k; }
      Vl.px = P.pos.x; Vl.pz = P.pos.z; Vl.t = now;
    }
    const speed = Math.hypot(Vl.x, Vl.z);
    const px = P.pos.x, pz = P.pos.z;
    const fdt = Math.min(0.1, Math.max(0, dt || 0));

    const mobile = SMALL || !!CBZ.isMobileDevice;
    let building = null;
    for (const I of ST.isles) {
      const d = Math.hypot(I.x - px, I.z - pz), shore = d - I.R;
      // heading at it: the ground the next LEAD seconds cover counts
      const toward = speed > 3 && d > 1 ? Math.max(0, (Vl.x * (I.x - px) + Vl.z * (I.z - pz)) / (speed * d)) : 0;
      I._shore = shore; I._closing = speed * toward; I._toward = toward;
      if (I.state === "building") building = I;
    }
    // ONE ISLAND AT A TIME ON MOBILE: once past V.drop of the island in force,
    // go out to sea and drop it immediately regardless of inFlight() (jet, boat,
    // car, or swimming) so the old island is completely gone before the next builds.
    if (mobile && ST.active && ST.active.arena && ST.active._shore > V.drop) {
      const old = ST.active;
      toSea();
      dropNear(old);
    }
    let dropping = ST.chores.some(function (c) { return /:drop$/.test(c.label); });
    for (const I of ST.isles) {
      const shore = I._shore, toward = I._toward;
      // the lead: what the last island took here, at the frame's share, in seconds
      const leadS = Math.max(LEAD, ST.workMs / (BUDGET_MS * 60) * 1.15);
      const want = shore < V.build + Math.min(V.fogFar, speed * leadS * toward);
      if (I.state === "far") {
        if (want && !(I.failedAt && now - I.failedAt < 20000)) {
          // Emergency close-approach fallback on custom maps: drop any farther full island first
          if (mobile && shore < 1500 && ST.active && ST.active !== I && ST.active.arena && ST.active._shore > shore) {
            const old = ST.active;
            toSea();
            dropNear(old);
            dropping = true;
          }
          const otherFull = mobile && ST.isles.some(function (O) { return O !== I && (O.arena || O.job); });
          if (!building && !dropping && !otherFull) { startJob(I); building = I; }
        }
        else if (I.far && !I.far.visible) I.far.visible = true;
      } else if (I.state === "warming") {
        I.t += fdt;
        if (I.t >= WARM_S && I.warmDone) showNear(I);
      } else if (I.state === "fadeIn") {
        I.t += fdt;
        I.ready.value = Math.min(1, I.t / FADE_S);
        if (I.ready.value >= 1) { I.state = "near"; if (I.far) I.far.visible = false; cover(I, false); }
      } else if (I.state === "near") {
        // (never one you are heading at: built early for a fast approach, it
        // was dropped at once for being past the drop line, then built again)
        if (shore > V.drop && I !== ST.active && !want) {
          if (mobile) { dropNear(I); dropping = true; } else beginDrop(I);
        }
      } else if (I.state === "fadeOut") {
        I.t += fdt;
        I.ready.value = Math.max(0, 1 - I.t / FADE_S);
        if (shore < V.drop * 0.9 || want) { I.state = "fadeIn"; I.t = I.ready.value * FADE_S; }
        else if (I.ready.value <= 0) { dropNear(I); dropping = true; }
      }
    }
    // THE FRAME'S SHARE, measured: the chores, then the build in what is left
    let ms = dropping && mobile ? BUDGET_MAX : BUDGET_MS;
    // (the island coming in: still building, or built and warming up)
    let coming = building && building.state === "building" ? building : null;
    if (!coming) for (const I of ST.isles) if (I.state === "warming" && !I.warmDone) { coming = I; break; }
    if (coming && coming.job) {
      const I = coming, job = I.job;
      const left = Math.max(0, ST.workMs - job.ms - (I.warmMs || 0));   // ms of its work left (learned)
      // already in plain view (arrived, circling, slowed down off its shore):
      // the most the frame can give, until it is whole
      if (I._shore < 900) ms = BUDGET_MAX;
      else if (I._closing > 3) {
        const eta = Math.max(0.5, (I._shore - 600) / I._closing);       // s until it is in plain view
        ms = Math.min(BUDGET_MAX, Math.max(ms, left / (eta * 60) * 1.25));
      }
    }
    const until = now + ms;
    // (a teardown no longer waits for a build: the stair links it takes out
    // are found by the builder by id, not index, systems/stairs.js)
    // (a chore that yields "frame" is done for this frame: the island's people
    // are stood one a frame, world/island_people.js)
    const rested = _rested; rested.length = 0;
    while (performance.now() < until) {
      const k = ST.chores.findIndex(function (c) { return rested.indexOf(c) < 0; });
      if (k < 0) break;
      const c = ST.chores[k];
      let r;
      // (each chore step is a slice on the build's clock: its loops yield on CBZ.sliceLate)
      if (CBZ.sliceBegin) CBZ.sliceBegin();
      const c0 = c.isle ? performance.now() : 0;
      try { r = c.it.next(); } catch (e) { console.error("[archipelago " + c.label + "]", e); r = { done: true }; }
      if (c.isle) c.isle.warmMs = (c.isle.warmMs || 0) + performance.now() - c0;
      if (r.done) ST.chores.splice(k, 1);
      else if (r.value === "frame") rested.push(c);
    }
    rested.length = 0;
    if (building && building.state === "building") {
      const left = until - performance.now();
      if (left > 0.5) building.job.step(left);
      if (building.job.done) jobDone(building);
    }
    // the island in force: the nearest whole one
    let best = ST.active, bd = best && best.arena ? Math.hypot(best.x - px, best.z - pz) - best.R : 1e9;
    for (const I of ST.isles) {
      // (a warming island that has joined the world takes over only once the
      // island in force is out past the drop line: it is not seen to go)
      const early = I.state === "warming" && I.joined && (!ST.active || !ST.active.arena || ST.active._shore > V.drop);
      if (!I.arena || I === ST.active || (I.state !== "near" && I.state !== "fadeIn" && !early)) continue;
      // (from the open sea, the island going away behind you does not come back
      // in force unless you turn back to it)
      if (!ST.active && I._shore > V.drop * 0.9) continue;
      const d = Math.hypot(I.x - px, I.z - pz) - I.R;
      if (d < bd - SWITCH_HYST) { best = I; bd = d; }
    }
    // (never while a build is mid-building: its records are turned to face
    // their streets when each building is finished, and the machines a new
    // island stands, its helipad stair among them, must not land in between)
    if (best && best !== ST.active && best.arena && !(building && building.state === "building")) activate(best);
    // out to sea: in the air (or on mobile, in any craft), past the drop line of the island in force
    else if (ST.active && ST.active.arena && ST.active._shore > V.drop && (mobile || (inFlight() &&
      ST.isles.some(function (O) { return O !== ST.active && O.state !== "far"; })))) {
      const old = ST.active;
      toSea();
      if (mobile) dropNear(old);
    }
    // down at sea with no island in force: the nearest whole one takes over
    // (on the water or in it, the island systems want one)
    else if (!ST.active && !inFlight()) {
      let nb = null, nd = 1e9;
      for (const I of ST.isles) if (I.arena && I.state !== "fadeOut" && !(mobile && I._shore > V.drop * 0.9)) {
        const d = Math.hypot(I.x - px, I.z - pz) - I.R;
        if (d < nd) { nd = d; nb = I; }
      }
      if (nb && !(building && building.state === "building")) activate(nb);
    }
  }
  CBZ.onAlways(4.5, tick);

  /* THE SEA FOLLOWS THE SKY by construction now: the water shader lights its
     body, foam and glint with the scene's own key light and sky (world/
     water_spec.js), so night, dusk and storm need no grading here. What this
     adds is the shore's lamps on the water after dark (uSeaLamps). */
  const LAMP_RGB = new THREE.Color(1.0, 0.72, 0.42);
  const seaG = { lampT: 0, shore: null, shoreOf: null };
  function seaGrade(sea) {
    const u = sea && sea.material && sea.material.userData && sea.material.userData.waterUniforms;
    if (!u) return;
    const ang = Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 0.95, up = Math.sin(ang);
    const dayF = CBZ.survIslandDayF ? CBZ.survIslandDayF(up) : 1;
    seaLamps(u, sea, dayF);
  }
  // the lamps on the waterfront of the island in force, the nearest few
  function shoreLamps(A, seaY) {
    const out = [], L = (A.island && A.island.streetLights) || [];
    const ga = A.groundHeightAt;
    if (!ga) return out;
    for (const l of L) {
      let wet = false;
      for (let k = 0; k < 8 && !wet; k++) {
        const a = k / 8 * Math.PI * 2;
        if (ga(l.x + Math.cos(a) * 28, l.z + Math.sin(a) * 28) < seaY - 0.3) wet = true;
      }
      if (wet) out.push({ x: l.x, y: ga(l.x, l.z) + 7.4, z: l.z });
    }
    return out;
  }
  const _near = [];
  function seaLamps(u, sea, dayF) {
    if (!u.uSeaLamps || !u.uSeaLampC) return;
    const on = CBZ.islandNight && CBZ.islandNight.lampUniforms ? CBZ.islandNight.lampUniforms.uLampOn.value : 1 - dayF;
    const A = ST.active && ST.active.arena, cam = CBZ.camera;
    if (!A) { seaG.shoreOf = null; seaG.shore = null; }
    if (on < 0.02 || !A || !cam) { u.uSeaLampC.value.w = 0; return; }
    if (seaG.shoreOf !== A) { seaG.shoreOf = A; seaG.shore = shoreLamps(A, sea.position.y); }
    const now = performance.now();
    if (now - seaG.lampT > 250) {
      seaG.lampT = now;
      const cx = cam.position.x, cz = cam.position.z;
      _near.length = 0;
      for (const l of seaG.shore) {
        const d = Math.hypot(l.x - cx, l.z - cz);
        if (d < 1400) _near.push({ l: l, d: d });
      }
      _near.sort(function (a, b) { return a.d - b.d; });
      const n = Math.min(_near.length, u.uSeaLamps.value.length);
      for (let i = 0; i < n; i++) { const l = _near[i].l; u.uSeaLamps.value[i].set(l.x, l.y, l.z, 1); }
      seaG.n = n;
    }
    u.uSeaLampC.value.set(LAMP_RGB.r * on, LAMP_RGB.g * on, LAMP_RGB.b * on, seaG.n || 0);
  }

  // the sea, for the island in force (where an island's own sheet would tick)
  CBZ.onUpdate(47.9, function () {
    if (!ST.built || g.mode !== MODE || !ST.sea) return;
    if (CBZ.islandDriveSea) CBZ.islandDriveSea(ST.sea, ST.active ? ST.active.arena : null);
    seaGrade(ST.sea);
  });
  // the haze is the archipelago's, and the sun stands over YOU (the shadow
  // box follows the body from island to island), after survival.js's island
  // sky (onAlways 93) has written its own
  CBZ.onAlways(93.5, function () {
    if (!ST.built || g.mode !== MODE) return;
    const V = ST.map.view;
    // (a squall or a fog bank round you closes it in: world/isles_weather.js)
    const HZ = CBZ.islesWeather && CBZ.islesWeather.air, hk = HZ ? HZ.far / 5600 : 1;
    if (CBZ.scene.fog) { CBZ.scene.fog.near = V.fogNear * hk; CBZ.scene.fog.far = V.fogFar * hk; }
    if (CBZ.setFarAir) CBZ.setFarAir(FAR_A, HZ ? HZ.L : FAR_L, AIR_D0 * (0.02 + 0.98 * hk), AIR_D1 * (0.02 + 0.98 * hk));
    // (the DIRECTION is the clock's: survival.js aimed the sun, or the moon
    // after dark, at the island in force; the same aim is carried over to you)
    const P = CBZ.player, T = CBZ.sunTarget;
    if (P && P.pos && CBZ.sun) {
      const S = CBZ.sun.position;
      const ox = T ? S.x - T.position.x : 70, oy = T ? S.y - T.position.y : 140, oz = T ? S.z - T.position.z : -50;
      S.set(P.pos.x + ox, P.pos.y + oy, P.pos.z + oz);
      if (T) T.position.set(P.pos.x, P.pos.y, P.pos.z);
    }
  });

  /* ---- THE MODE -------------------------------------------------------- */
  function spawnPoint(A) {
    // on the quay, by your boat on her stand (world/isles_life.js); an island with no harbor: its airstrip
    const q = CBZ.islesLife && CBZ.islesLife.start(A);
    if (q) return q;
    const st = A.airstrip && A.airstrip.stand;
    if (st) return { x: st.x - 9, z: st.z + 2, face: Math.PI / 2 };
    const p = A.randomPoint ? A.randomPoint(12, A.radius * 0.7) : { x: A.center.x, z: A.center.z };
    return { x: p.x, z: p.z, face: 0 };
  }
  function build() {
    // the disaster island (if this session built it) is not part of this world
    const H = CBZ.disasterArenaBuilt ? CBZ.disasterArenaBuilt() : null;
    if (H && H.root) H.root.visible = false;
    boot();
  }
  CBZ.registerMode(MODE, {
    id: MODE,
    label: "Islands",
    objective: "",
    build: build,
    reset: function () {
      build();
      if (CBZ.fx) CBZ.fx.clear();
      if (CBZ.clearGore) CBZ.clearGore();
      if (CBZ.islesWeather) CBZ.islesWeather.reset();
      const surv = CBZ.surv;
      // the island in force (the spawn island on a fresh world); a new
      // stats object is how the island machines know a run began
      const I = ST.active;
      if (!I || !I.arena) return;
      const A = I.arena;
      if (surv) {
        surv.arena = A;
        surv.spectating = false; surv.deathCam = null; surv.decided = null;
        surv._cause = null; surv._lastImp = null; surv._deathCause = null; surv._runRecorded = false;
        surv.stats = { total: 1, placement: 0, disastersSurvived: 0 };
      }
      if (CBZ.clearSpectate) CBZ.clearSpectate();
      // a run begins clean: no stars, no collar in progress
      if (CBZ.cityWantedReset) { try { CBZ.cityWantedReset(); } catch (e) {} }
      if (CBZ.survEnv && CBZ.SURV_CLEAR_SKY) Object.assign(CBZ.survEnv, CBZ.SURV_CLEAR_SKY, { flash: 0, flashColor: 0xffffff });
      // the room you last slept in, while it is still yours (world/island_lodging.js)
      const LG = CBZ.islandLodging;
      const sp = (LG && LG.wakeSpot && LG.wakeSpot(A)) || spawnPoint(A);
      const P = CBZ.player, PC = CBZ.playerChar;
      const gy = sp.y != null ? sp.y : A.groundHeightAt(sp.x, sp.z);
      P.pos.set(sp.x, gy, sp.z);
      P.vy = 0; P.grounded = true;
      P.hp = 100; P.dead = false; P.ko = 0; P.stun = 0; P._death = null;
      if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = P._phys.kz = 0; }
      if (CBZ.trauma && surv) CBZ.trauma.reset(surv.playerActor);
      if (CBZ.vitals) CBZ.vitals.reset(P);
      P.stamina = CBZ.SURV.staminaMax; P.sprint = false; P.crouch = false;
      P.captureState = "normal"; P.captureT = 0;
      if (PC) {
        if (PC.cuffed) PC.cuffed = false;
        PC.group.position.copy(P.pos);
        PC.group.rotation.set(0, sp.face, 0);
        PC.group.scale.y = 1;
      }
      if (CBZ.cam) { CBZ.cam.yaw = sp.face + Math.PI; CBZ.cam.pitch = 0.42; }
      // money is real here (CBZ.economyMode): the first time you land you
      // carry what was in your pocket when the boat struck: a couple of crates
      // of goods to start on, or a bed for the night. Once a session, never
      // again on a respawn.
      if (!g._islesStake) {
        g._islesStake = true;
        g.cash = Math.max(g.cash | 0, ISLES_STAKE);
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      }
      if (CBZ.islesLife) CBZ.islesLife.dress();
      if (CBZ.resetZoom) CBZ.resetZoom();
      if (CBZ.islandPeople && !ST.chores.some(function (c) { return c.label === I.id + ":people"; })) {
        chore(I.id + ":people", CBZ.islandPeople.populate(A));
      }
      if (CBZ.killFeedReset) CBZ.killFeedReset();
    },
    // the island's own verbs and buses: the street's people and police are
    // Gang City's (a hit goes to city/peds.js / city/police.js), a boat's
    // crew is survival's (surv.hurt)
    caps: { traverse: 1, stepLedge: 1, blast: 1, blastActors: 1, breach: 1, melee: 1, dismember: 1, decks: 1, marineCollide: 1, trauma: 1 },
    actors: function (out) {
      const b = CBZ.bots || [];
      for (let i = 0; i < b.length; i++) out.push(b[i]);
      const pd = CBZ.cityPeds || [];
      // (the island's own people, and the pavement crowd's real bodies: city/streetlife.js)
      for (let i = 0; i < pd.length; i++) if (pd[i] && !pd[i].dead && (pd[i]._isleRoot || (pd[i]._street && !pd[i]._parked))) out.push(pd[i]);
      // the island's police (city/police.js runs its force here): a blast,
      // a car, a falling wall reaches an officer like anybody else
      const c = CBZ.cityCops || [];
      for (let i = 0; i < c.length; i++) if (c[i] && !c[i].dead && !c[i]._airPilot && !c[i]._swatPassenger) out.push(c[i]);
      return out;
    },
    hurt: function (a, dmg, imp) {
      if (a && a.kind === "cop" && CBZ.cityHurtCop) { CBZ.cityHurtCop(a, dmg, imp); return true; }
      if (a && (a._isleRoot || a._street) && CBZ.cityHurtPed) { CBZ.cityHurtPed(a, dmg, imp); return true; }
      if (!CBZ.surv || !CBZ.surv.hurt) return false;
      const was = !!(a && a.dead);
      CBZ.surv.hurt(a, dmg, imp);
      // THE PLAYER HURT SOMEBODY: that is a crime on the islands as in the city.
      // cityCrime tags the witnesses (the crowd that saw it, any officer who
      // did) and only their calls raise stars.
      const P = CBZ.player;
      const byP = !!(imp && (imp.byPlayer || imp.by === P || (imp.by && imp.by.isPlayer) || imp.attacker === P));
      if (byP && a && a !== (CBZ.surv && CBZ.surv.playerActor) && CBZ.cityCrime && a.pos) {
        const killed = !was && !!a.dead;
        try { CBZ.cityCrime(killed ? 250 : 50, { x: a.pos.x, z: a.pos.z, type: killed ? "murder" : "assault" }); } catch (e) {}
      }
      return true;
    },
    hurtPlayer: function (dmg, x, z, cause) {
      if (!CBZ.surv || !CBZ.surv.hurt) return false;
      CBZ.surv.hurt(CBZ.surv.playerActor, dmg, { fromX: x, fromZ: z, fling: 4, cause: cause });
      return true;
    },
    route: "surv.hurt (the island's buses)",
  });

  // a death on the islands: the body, a beat, then you are back on the island
  let deadT = 0;
  CBZ.onUpdate(31.5, function (dt) {
    if (g.mode !== MODE || !ST.built) return;
    const P = CBZ.player;
    if (!P || !P.dead) { deadT = 0; return; }
    deadT += Math.min(0.1, dt || 0);
    if (deadT > 5.5) {
      deadT = 0;
      const m = CBZ.modes[MODE];
      if (m && m.reset) m.reset(g);
    }
  });

  CBZ.archipelagoExit = function () { teardown(true); };
  CBZ.archipelago = {
    groundAt: groundAt,
    farHazeAt: function (d, eyeY) { const V = ST.map ? ST.map.view : { fogNear: 420, fogFar: 5600 }; return farHazeAt(d, V.fogNear, V.fogFar, eyeY); },
    isles: function () { return ST.isles; },
    state: function () {
      const P = CBZ.player;
      return {
        built: ST.built, map: ST.map ? ST.map.name : null,
        active: ST.active ? ST.active.id : null,
        full: ST.isles.filter(function (I) { return !!I.arena; }).map(function (I) { return I.id; }),
        isles: ST.isles.map(function (I) {
          return { id: I.id, state: I.state, shore: Math.round(I._shore || 0), ready: +I.ready.value.toFixed(2),
            refined: I.refined, buildMs: I.job ? Math.round(I.job.ms) : 0, steps: I.job ? I.job.steps : 0,
            draws: I.far ? 1 : 0 };
        }),
        speed: Math.round(Math.hypot(ST.vel.x, ST.vel.z)),
        chores: ST.chores.map(function (c) { return c.label; }), workMs: Math.round(ST.workMs),
        at: P && P.pos ? [Math.round(P.pos.x), Math.round(P.pos.z)] : null,
      };
    },
  };
})();

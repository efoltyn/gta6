/* ============================================================
   city/highwayboards.js — THE BILLBOARDS ALONG THE OPEN ROAD.

   The country has some 55 km of highway with nothing beside it. This stands
   the outdoor-advertising trade along it, where that trade really stands:

     WHERE   on the verge of the highways themselves (CBZ.cityHighways: the
             drawn road, its bends and its bridges), outside the shoulder,
             square to the traffic that reads it and turned a few degrees in.
             The freeways carry steel bulletins on one column; the two-lane
             country roads carry old timber boards on posts, most of them
             with one face and a bare back. Never over water, never in a cut
             bank, never on a ramp or a bridge, a junction, another road, a
             town's street, a house or a field's barn; and never where
             something stands between the board and the driver.
     WHAT    pictures baked from the game's own things (tools/billboards):
             its cars, its guns, its shops, its towns. A board for a place
             stands on the way to that place, facing the people driving there.
     WHO     every face is a face of the city's one ad market
             (CBZ.cityAdBoards, city/adboard.js): the player rents them, and
             so does whoever is running for office (city/power.js).

   COST. Every board in the world is one of four instanced meshes (near and
   far form of the two structures) and one mesh of faces: at most seven draw
   calls, nothing built or freed while you drive, nothing that appears. The
   far form is on from 230 m, where the difference is under a pixel.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game, PI = Math.PI;
  const PHONE = CBZ.deviceClass === "phone";

  // ---------------------------------------------------------------- the two structures (local: face +z, foot at y 0)
  const KIND = {
    steel: { W: 14.6, H: 4.27, post: 9.2, gap: 0.62, faces: 2 },     // a 48 x 14 ft bulletin
    wood: { W: 9.8, H: 2.87, post: 2.9, gap: 0.2, faces: 1 },
  };
  const M = CBZ.PROP_MODELS || (CBZ.PROP_MODELS = Object.create(null));
  const STEEL = 0x5d6469, DARK = 0x3a3f44, GALV = 0x8f959a, GRATE = 0x4b5055, CONC = 0x9b978d, SHEET = 0x33383d;
  M["highway bulletin"] = function (b, o) {
    const K = KIND.steel, W = K.W, H = K.H, y0 = K.post, y1 = y0 + H, far = !!(o && o.far), gz = K.gap;
    // the column goes on below the ground: the verge falls away from the road
    b.cyl(0.46, 0.46, y0 + H * 0.5 + 5, far ? 7 : 18, STEEL, 0, (y0 + H * 0.5 - 5) / 2, 0);
    if (!far) {
      b.cyl(1.15, 1.15, 0.5, 18, CONC, 0, 0.02, 0);
      b.cyl(0.72, 0.72, 0.05, 18, DARK, 0, 0.295, 0);
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; b.cyl(0.03, 0.03, 0.12, 6, DARK, Math.sin(a) * 0.61, 0.36, Math.cos(a) * 0.61); }
    }
    // the torsion beam behind the faces, the uprights hung on it, the stringers between them
    b.box(W - 0.6, 0.62, 0.52, STEEL, 0, y0 + H * 0.5, 0);
    if (!far) {
      for (let i = 0; i <= 8; i++) { const x = -W / 2 + 0.25 + (W - 0.5) * i / 8; for (const s of [-1, 1]) { b.box(0.1, H, 0.12, DARK, x, y0 + H / 2, s * (gz - 0.12)); b.box(0.08, 0.08, gz * 2 - 0.3, DARK, x, y0 + (i % 2 ? 0.5 : H - 0.5), 0); } }
      for (const y of [0.12, H / 2, H - 0.12]) for (const s of [-1, 1]) b.box(W, 0.1, 0.06, STEEL, 0, y0 + y, s * (gz - 0.06));
    }
    // the sheet each picture is stretched over
    for (const s of [-1, 1]) b.box(W, H, 0.05, SHEET, 0, y0 + H / 2, s * (gz - 0.03));
    if (far) { b.box(W, 0.06, 1.0, GRATE, 0, y0 - 0.34, 0); return; }
    // the catwalk round the foot of both faces, its rail and its lights
    for (const s of [-1, 1]) {
      const z = s * (gz + 0.5);
      b.box(W + 0.3, 0.05, 0.72, GRATE, 0, y0 - 0.34, z);
      for (let i = 0; i <= 8; i++) { const x = -W / 2 + W * i / 8; b.box(0.07, 0.1, 1.1, DARK, x, y0 - 0.41, s * (gz + 0.28)); b.box(0.045, 0.5, 0.045, GALV, x, y0 - 0.1, z + s * 0.33); }
      b.box(W + 0.3, 0.035, 0.035, GALV, 0, y0 + 0.14, z + s * 0.33);
      for (let i = 0; i < 4; i++) { const x = -W * 0.375 + W * 0.25 * i; b.bar([x, y0 - 0.34, z + s * 0.36], [x, y0 - 0.5, z + s * 1.5], 0.05, 0.05, GALV); b.box(0.52, 0.16, 0.24, DARK, x, y0 - 0.48, z + s * 1.55, s * -0.7, 0, 0); }
    }
    for (const x of [-W / 2 - 0.12, W / 2 + 0.12]) b.box(0.05, 0.05, gz * 2 + 1.7, GRATE, x, y0 - 0.34, 0);
    // the ladder up the column starts where a ladder has to be brought
    for (const s of [-1, 1]) b.box(0.05, y0 - 4.1, 0.05, GALV, s * 0.21, 3.7 + (y0 - 4.1) / 2, 0.6);
    for (let y = 3.9; y < y0 - 0.45; y += 0.32) b.box(0.42, 0.03, 0.03, GALV, 0, y, 0.6);
  };
  const POST = 0x5f5040, PLANK = 0x7b6a54, PLANK2 = 0x6c5c48;
  M["roadside board"] = function (b, o) {
    const K = KIND.wood, W = K.W, H = K.H, y0 = K.post, far = !!(o && o.far), n = 5, z = -0.02;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + 0.55 + (W - 1.1) * i / (n - 1);
      b.cyl(0.12, 0.15, y0 + H + 2.4, far ? 5 : 9, POST, x, (y0 + H - 2.4) / 2, z - 0.2);
      if (!far) { b.bar([x, y0 + H * 0.62, z - 0.3], [x, -0.6, z - 2.7], 0.12, 0.12, POST); b.box(0.34, 0.12, 0.34, CONC, x, 0.02, z - 0.2); }
    }
    if (far) { b.box(W, H, 0.12, PLANK2, 0, y0 + H / 2, 0.08); return; }
    // the planks the paper is pasted on, seen from the back; the stringers; the moulding round the front
    for (let i = 0; i < 9; i++) b.box(W - 0.04, H / 9 - 0.012, 0.05, i % 3 === 1 ? PLANK2 : PLANK, 0, y0 + H / 9 * (i + 0.5), 0.12);
    for (const y of [0.35, H / 2, H - 0.35]) b.box(W - 0.3, 0.14, 0.09, POST, 0, y0 + y, 0.04);
    for (const s of [-1, 1]) { b.box(W + 0.24, 0.14, 0.12, 0xd8d3c4, 0, y0 + (s < 0 ? -0.05 : H + 0.05), 0.16); b.box(0.14, H + 0.2, 0.12, 0xd8d3c4, s * (W / 2 + 0.05), y0 + H / 2, 0.16); }
    // a lattice skirt under it, as they had
    for (let i = 0; i < 26; i++) { const x = -W / 2 + 0.3 + (W - 0.6) * i / 25; b.box(0.05, 0.75, 0.03, 0xc9c3b2, x, y0 - 0.55, 0.13); }
    for (const y of [-0.2, -0.86]) b.box(W, 0.07, 0.05, 0xc9c3b2, 0, y0 + y, 0.13);
  };

  // ---------------------------------------------------------------- where they stand
  const hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(Math.round(a), Math.round(b), c) : ((Math.sin(a * 12.9 + b * 78.2 + c * 37.7) * 43758.5) % 1 + 1) % 1; };

  // every road there is, as segments with a half width, in a grid of 80 m
  function roadIndex(city, highways) {
    const CELL = 80, grid = new Map();
    const put = function (ax, az, bx, bz, half, who, s) {
      const seg = [ax, az, bx, bz, half, who, s], pad = half + 24;
      for (let i = Math.floor((Math.min(ax, bx) - pad) / CELL); i <= Math.floor((Math.max(ax, bx) + pad) / CELL); i++)
        for (let j = Math.floor((Math.min(az, bz) - pad) / CELL); j <= Math.floor((Math.max(az, bz) + pad) / CELL); j++) { const k = i + "," + j; let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(seg); }
    };
    const mine = new Set();
    highways.forEach(function (h) {
      for (const r of h.roads || []) mine.add(r);
      const st = h.stations;
      for (let i = 0; i + 1 < st.length; i++) put(st[i].x, st[i].z, st[i + 1].x, st[i + 1].z, h.half, h, st[i].s);
    });
    // (the network's own roads are in the city's list too, under other records: the same road twice)
    const onOne = function (x, z) { const L = grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)); return !!L && L.some(function (q) { const vx = q[2] - q[0], vz = q[3] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * vx + (z - q[1]) * vz) / (vx * vx + vz * vz || 1))); return Math.hypot(x - q[0] - vx * t, z - q[1] - vz * t) < 3; }); };
    for (const r of city.roads || []) {
      if (mine.has(r) || (r.district === "highway" && onOne(r.x, r.z))) continue;
      const l = r.len / 2; put(r.vertical ? r.x : r.x - l, r.vertical ? r.z - l : r.z, r.vertical ? r.x : r.x + l, r.vertical ? r.z + l : r.z, (r.w || 10) / 2 + (r.footway ? 3 : 0), r, 0);
    }
    // metres from a point to the nearest edge of any road; `not`: what it may stand beside (its own highway near s)
    return function (x, z, not, s) {
      const L = grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)); let best = 1e9;
      if (L) for (const q of L) {
        if (q[5] === not && Math.abs(q[6] - s) < 90) continue;
        const vx = q[2] - q[0], vz = q[3] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * vx + (z - q[1]) * vz) / (vx * vx + vz * vz || 1)));
        const d = Math.hypot(x - q[0] - vx * t, z - q[1] - vz * t) - q[4]; if (d < best) best = d;
      }
      return best;
    };
  }

  function sites(city) {
    const out = [], T = city.mapTerrain, shore = T && typeof T.shoreAt === "function" ? function (x, z) { return +T.shoreAt(x, z); } : function () { return 99; };
    // (Frontier's country roads are its own: src/frontier/world.js)
    const H = (CBZ.frontier && CBZ.frontier.highways ? CBZ.frontier.highways(city) : CBZ.cityHighways ? CBZ.cityHighways() : []).filter(function (h) { return h.stations && h.stations.length > 4 && !h.spec.isDirt; });
    const near = roadIndex(city, H);
    const ground = function (x, z) { let y = NaN; try { y = city.groundHeightAt ? +city.groundHeightAt(x, z) : NaN; } catch (e) {} if (!Number.isFinite(y)) y = CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0; return y; };
    // (and the land that is for sale in Frontier: whoever builds there does not get somebody's poster in his yard)
    const lots = (city.lots || []).concat((city.annex && city.annex.lots) || [], ((CBZ.frontier && CBZ.frontier.plots) || []).map(function (p) { return { cx: p.x, cz: p.z, w: 48, d: 48 }; }));
    const cols = CBZ.colliders || [], colGrid = new Map(), CC = 40;
    for (const c of cols) {
      if (!c || c.maxX - c.minX > 400 || c.maxZ - c.minZ > 400 || (c.y1 != null && c.y1 < 0.6)) continue;
      for (let i = Math.floor(c.minX / CC); i <= Math.floor(c.maxX / CC); i++) for (let j = Math.floor(c.minZ / CC); j <= Math.floor(c.maxZ / CC); j++) { const k = i + "," + j; let L = colGrid.get(k); if (!L) colGrid.set(k, L = []); L.push(c); }
    }
    const solid = function (x, z, r, tall) {
      for (let i = Math.floor((x - r) / CC); i <= Math.floor((x + r) / CC); i++) for (let j = Math.floor((z - r) / CC); j <= Math.floor((z + r) / CC); j++) {
        const L = colGrid.get(i + "," + j); if (L) for (const c of L) if (c.maxX > x - r && c.minX < x + r && c.maxZ > z - r && c.minZ < z + r && (!tall || c.y1 == null || c.y1 - (c.y0 || 0) > tall)) return true;
      }
      return false;
    };
    const placed = [];
    const stand = function (h, s, side, kind, why) {
      const K = KIND[kind], p = h.at(s), n = side;
      if (!p || (n > 0 ? p.cutP || p.wP : p.cutN || p.wN)) return why ? "cut" : null;
      // the road's own next 60 m either way: no ramp mouth, no bend tight enough to turn the face away
      const a = h.at(Math.max(0, s - 60)), c = h.at(s + 60);
      if (a.tx * c.tx + a.tz * c.tz < 0.94) return why ? "bend" : null;
      for (const B of h.bridges || []) { const b0 = B.s0 != null ? B.s0 : B[0], b1 = B.s1 != null ? B.s1 : B[1]; if (s > b0 - 70 && s < b1 + 70) return why ? "bridge" : null; }
      const lat = h.half + (kind === "steel" ? 6.5 : 4.5) + K.W / 2, x = p.x + p.nx * n * lat, z = p.z + p.nz * n * lat;
      // keep right: the near lanes on the side the normal points to run against the route; the face looks at who comes
      const f = n, turn = 0.13 * n, fx0 = p.tx * f, fz0 = p.tz * f, yaw = Math.atan2(fx0, fz0) + (-(fz0 * p.nx - fx0 * p.nz) * n > 0 ? turn : -turn) * n;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw), hw = K.W / 2;
      const roadY = h.yAt ? h.yAt(s) : 0;
      let gy = ground(x, z), lo = gy, hi = gy;
      for (const e of [-hw, -hw / 2, 0, hw / 2, hw]) {
        const px = x + rx * e, pz = z + rz * e;
        if (shore(px, pz) < 9 || (CBZ.cityWaterAt && CBZ.cityWaterAt(px, pz))) return why ? "water" : null;
        if (near(px, pz, h, s) < 7) return why ? "road" : null;
        if (CBZ.roadKeepOutAt && CBZ.roadKeepOutAt(px, pz, 14)) return why ? "keepout" : null;
        const y = ground(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      if (hi > roadY + (kind === "steel" ? 3.2 : 1.6) || lo < roadY - (kind === "steel" ? 4 : 1.6) || hi - lo > (kind === "steel" ? 2.6 : 1.1)) return why ? "slope" : null;
      for (const l of lots) if (Math.abs(x - l.cx) < (l.w || 20) / 2 + hw + 8 && Math.abs(z - l.cz) < ((l.d != null ? l.d : l.w) || 20) / 2 + hw + 8) return why ? "lot" : null;
      if (solid(x, z, hw + 2.5, 1.2)) return why ? "solid" : null;
      // (a wood has no colliders out here: Frontier says where its trunks are)
      const trunk = CBZ.frontier && CBZ.frontier.trunkNear;
      if (trunk) for (let d = 0; d <= 100; d += 5) { const q = h.at(s + d * f), l2 = lat + (h.half * 0.45 - lat) * (d / 130); if (q && trunk(q.x + p.nx * n * l2, q.z + p.nz * n * l2, hw * (1 - d / 110) + 2.5)) return why ? "trees" : null; }
      // what the driver sees it past, over the last hundred metres
      // (a road sign too, on its two thin posts: a speed limit stood across half the motel's name)
      for (let d = 10; d <= 100; d += 4) { const q = h.at(s + d * f), l2 = lat + (h.half * 0.45 - lat) * (d / 130); if (solid(q.x + p.nx * n * l2, q.z + p.nz * n * l2, 2.6, 3.9)) return why ? "sight" : null; }
      for (const q of placed) if (Math.hypot(q.x - x, q.z - z) < 150) return why ? "near" : null;
      const y = kind === "steel" ? Math.max(gy, roadY - 1.4) : Math.max(gy, lo);
      return { x: x, z: z, y: y, foot: gy, yaw: yaw, kind: kind, h: h, s: s, side: n, fx: Math.sin(yaw), fz: Math.cos(yaw), tx: -fx0, tz: -fz0 };
    };
    const why = {};
    H.forEach(function (h, hi) {
      const L = h.stations[h.stations.length - 1].s, big = h.half > 11, two = h.half < 11;
      if (L < 420) return;
      const step = big ? 300 : 430; let side = hash(hi, L, 3) < 0.5 ? 1 : -1;
      for (let s0 = 130 + 90 * hash(hi, L, 5); s0 < L - 110; s0 += step * (0.8 + 0.45 * hash(hi, s0, 7))) {
        const kind = big || (two && h.half > 8) || hash(hi, s0, 11) < 0.16 ? "steel" : "wood";
        let got = null;
        for (const sd of [side, -side]) { for (const off of [0, 30, -30, 60, -60, 95, -95]) { const q = stand(h, Math.max(30, Math.min(L - 30, s0 + off)), sd, kind); if (q) { got = q; break; } } if (got) break; }
        if (!got) { const w = stand(h, s0, side, kind, true); why[w] = (why[w] || 0) + 1; continue; }
        placed.push(got); out.push(got); side = -got.side;
      }
    });
    out.why = why;
    return out;
  }

  // ---------------------------------------------------------------- the pictures
  /* THE SHEET (assets/ads/boards.jpg, baked by tools/billboards/bake.mjs from this very table): 3 across, COLS x ROWS,
     in the order below. `w` how often a picture is up; `at(q)` whether it belongs on that board (0: never): a place is
     advertised to the people driving toward it. `here`: it names a place only Gang City has, and is up nowhere else. */
  const COLS = 3, ROWS = 10;
  const toward = function (q, x, z, far, near) {
    const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz);
    return d < far && d > (near || 0) && (dx * q.tx + dz * q.tz) / d > 0.35 ? 1 + 5 * (1 - d / far) : 0;
  };
  const to = function (x, z, far, near) { return function (q) { return toward(q, x, z, far, near); }; };
  const near = function (x, z, r) { return function (q) { return Math.hypot(q.x - x, q.z - z) < r ? 1.4 : 0; }; };
  const country = function (q) { return q.kind === "wood" ? 1.3 : 0.5; }, town = function (q) { return q.kind === "steel" ? 1 : 0.35; };
  const ADS = [
    { id: "stampede", w: 1.2 }, { id: "kaze", w: 1.1, at: town }, { id: "ion", w: 1, at: town },
    { id: "kanzler", w: 0.8, at: town }, { id: "furia", w: 0.7, at: town }, { id: "rampart", w: 1.2, at: country },
    { id: "guns", here: 1, w: 1.2, at: to(0, -700, 3600, 500) }, { id: "towngun", w: 1.1, at: country }, { id: "spoon", w: 1.2, at: to(0, -700, 3200, 400) },
    { id: "diner", w: 1.4, at: country }, { id: "fuel", w: 1.6, at: to(5900, 4300, 3200, 200) }, { id: "goldenace", here: 1, w: 1, at: to(0, -700, 4200, 600) },
    { id: "royale", here: 1, w: 1.4, at: to(-2110, -260, 3200, 250) }, { id: "sundown", here: 1, w: 1.8, at: to(5591, 2537, 3400, 250) }, { id: "motel", w: 1, at: to(0, -700, 3000, 400) },
    { id: "watch", w: 1, at: town }, { id: "shades", w: 1 }, { id: "sole", here: 1, w: 0.9, at: town },
    { id: "keystone", w: 0.9 }, { id: "goldspire", w: 1.2, at: to(150, 1370, 3000, 300) }, { id: "granite", w: 1 },
    { id: "zenith", w: 0.6 }, { id: "army", w: 1.6, at: function (q) { const r = CBZ.polity && CBZ.polity.get("fortbrandt"), f = r && r.rect; return toward(q, f && f.cx != null ? f.cx : -3160, f && f.cz != null ? f.cz : -2350, 4200, 300); } }, { id: "hospital", w: 0.8 },
    { id: "law", w: 1.3 }, { id: "speedway", here: 1, w: 1.2, at: to(890, -350, 3000, 300) }, { id: "airport", here: 1, w: 1.3, at: to(-525, -120, 3400, 300) },
    { id: "ski", here: 1, w: 1.7, at: to(350, -3850, 4200, 250) }, { id: "solara", w: 1.8, at: to(5900, 8150, 6200, 250) }, { id: "corn", w: 1.6, at: near(2560, -1930, 2600) },
  ];
  CBZ.HIGHWAY_ADS = { list: ADS, cols: COLS, rows: ROWS };
  const cell = function (i, cols, rows) { const c = i % cols, r = Math.floor(i / cols), e = 0.0008; return [c / cols + e, 1 - (r + 1) / rows + e, 1 / cols - 2 * e, 1 / rows - 2 * e]; };

  function choose(L) {
    const last = new Map();
    L.forEach(function (q, i) {
      q.ads = [];
      for (let f = 0; f < KIND[q.kind].faces; f++) {
        const v = f ? { x: q.x, z: q.z, kind: q.kind, tx: -q.tx, tz: -q.tz } : q, seen = last.get(q.h) || []; let best = 0, bw = -1;
        ADS.forEach(function (a, k) {
          const ago = seen.indexOf(k), w = (a.here && CBZ.FRONTIER ? 0 : a.w) * (a.at ? a.at(v) : 1) * (0.25 + hash(q.x, q.z + k * 7, 31 + f)) * (ago < 0 ? 1 : ago < 6 ? 0.03 : 0.4);
          if (w > bw) { bw = w; best = k; }
        });
        q.ads.push(best); seen.unshift(best); seen.length = Math.min(seen.length, 16); last.set(q.h, seen);
      }
    });
  }

  // ---------------------------------------------------------------- drawing them
  const faceMat = function (tex) {
    const m = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = "attribute vec4 aCell;\n" + sh.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n vMapUv = aCell.xy + uv * aCell.zw; vEmissiveMapUv = vMapUv;");
    };
    m.customProgramCacheKey = function () { return "highway-face"; };
    m._ad = true; return m;
  };
  let sheetTex = null;
  const sheet = function () {
    if (sheetTex) return sheetTex;
    sheetTex = new THREE.TextureLoader().load("assets/ads/boards" + (PHONE ? "-s" : "") + ".jpg?v=1", function () { B.ready = true; B.dirty = true; });
    sheetTex.colorSpace = THREE.SRGBColorSpace; sheetTex.anisotropy = PHONE ? 2 : 8;
    return sheetTex;
  };

  /* THE LIVE SHEET: what somebody has bought. Twelve pictures at most are up in the country at a time, each painted once
     when it is first up; as many boards as like may show one. */
  const LC = 3, LR = 4, LW = 682, LH = 200;
  const live = { slots: [], tex: null };
  function liveTex() {
    if (live.tex) return live.tex;
    const k = PHONE ? 0.5 : 1, paint = function (x) { live.slots.forEach(function (s, i) { if (!s) return; x.save(); x.scale(k, k); x.translate((i % LC) * LW, Math.floor(i / LC) * LH); x.beginPath(); x.rect(0, 0, LW, LH); x.clip(); try { s.ad.paint(x, LW, LH); } catch (e) { console.error("[boards]", e); } x.restore(); }); };
    live.tex = CBZ.lazyCanvasTexture(LC * LW * k, LR * LH * k, paint, { name: "highway-live", keepSize: true });
    live.tex.colorSpace = THREE.SRGBColorSpace; live.tex.anisotropy = PHONE ? 2 : 8; return live.tex;
  }
  function slotFor(ad) {
    let i = live.slots.findIndex(function (s) { return s && s.ad.key === ad.key; });
    if (i < 0) { i = 0; while (i < LC * LR && live.slots[i] && live.slots[i].n > 0) i++; if (i >= LC * LR) return -1; live.slots[i] = { ad: ad, n: 0 }; liveTex().needsUpdate = true; }
    return i;
  }

  const B = CBZ.highwayBoards = { list: [], ready: false, dirty: true, kinds: KIND };
  // put a picture ({ key, paint(ctx, w, h) }) on a board's face, or null: the one it had comes back. face -1: both
  B.set = function (q, ad, face) {
    let ok = false;
    for (let f = 0; f < q.ads.length; f++) {
      if (face != null && face >= 0 && f !== face) continue;
      const i = ad ? slotFor(ad) : -1, was = q.bought[f]; if (ad && i < 0) continue;
      if (was >= 0 && live.slots[was]) live.slots[was].n--;
      q.bought[f] = i; if (i >= 0) live.slots[i].n++; ok = true;
    }
    B.dirty = true; return ok;
  };
  // a picture whose words changed is painted again
  B.repaint = function (key) { if (live.slots.some(function (s) { return s && s.ad.key === key; })) liveTex().needsUpdate = true; };

  let DRAW = null, inRoot = null, at = [1e9, 0, 1e9], tick = 0;
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  function pool(root, geo, mat, n, name, shadow) {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); im.count = 0; im.name = name; im.frustumCulled = false; im.castShadow = !!shadow; im.receiveShadow = !!shadow;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.userData.dynamic = true; im.userData.cullLocked = true; root.add(im); return im;
  }
  function build(city) {
    const root = city.root || CBZ.scene, L = sites(city); choose(L);
    L.forEach(function (q) { q.bought = q.ads.map(function () { return -1; }); q.fm = []; });
    B.list = L; B.dirty = true; inRoot = root; live.slots.length = 0;
    const nS = L.filter(function (q) { return q.kind === "steel"; }).length, nW = L.length - nS, nF = nS * 2 + nW, mat = CBZ.propMaterial();
    const face = function () { const G = new THREE.PlaneGeometry(1, 1); G.setAttribute("aCell", new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, nF) * 4), 4)); return G; };
    DRAW = {
      steel: [pool(root, CBZ.propModel("highway bulletin"), mat, nS, "highway bulletins", true), pool(root, CBZ.propModel("highway bulletin", { far: 1 }), mat, nS, "highway bulletins, far")],
      wood: [pool(root, CBZ.propModel("roadside board"), mat, nW, "roadside boards", true), pool(root, CBZ.propModel("roadside board", { far: 1 }), mat, nW, "roadside boards, far")],
      face: pool(root, face(), faceMat(sheet()), nF, "highway ads"), live: null, liveGeo: face, nF: nF,
    };
    (city._nightAds = city._nightAds || []).push(DRAW.face.material);
    for (const q of L) {
      const K = KIND[q.kind], c = Math.cos(q.yaw), s = Math.sin(q.yaw);
      q.m = new THREE.Matrix4().compose(v3.set(q.x, q.y, q.z), q4.setFromAxisAngle(up, q.yaw), s3.set(1, 1, 1));
      for (let f = 0; f < q.ads.length; f++) {
        const z = (q.kind === "steel" ? K.gap + 0.012 : 0.165) * (f ? -1 : 1), y = q.y + K.post + K.H / 2;
        q.fm.push(new THREE.Matrix4().compose(v3.set(q.x + s * z, y, q.z + c * z), q4.setFromAxisAngle(up, q.yaw + (f ? PI : 0)), s3.set(K.W, K.H, 1))); s3.set(1, 1, 1);
      }
      if (CBZ.colliders) {
        // (one steel leg or five posts: when it goes, all of it goes, square to its face, and is laid no more)
        const legs = [], how = { mates: legs, at: [q.x, q.z], flat: [s, c], arm: K.W / 2 + 0.6, tall: K.post + K.H, y: q.y, done: function () { q.down = true; } };
        const col = function (x, z, r, y1) { const k = { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, y0: q.foot - 3, y1: y1, noCam: true, noBreach: true, noAircraft: true }; legs.push(k); if (CBZ.standing) CBZ.standing.mark(k, q.kind === "steel" ? "billboard" : "roadside", how); CBZ.colliders.push(k); };
        if (q.kind === "steel") col(q.x, q.z, 0.5, q.y + K.post + K.H);
        else for (let i = 0; i < 5; i++) { const e = -K.W / 2 + 0.55 + (K.W - 1.1) * i / 4; col(q.x + c * e - s * 0.22, q.z - s * e - c * 0.22, 0.17, q.y + K.post + K.H); }
      }
      // the face of it anybody can rent (city/adboard.js): he stands at its foot
      q.ad = { highway: q, x: q.x, z: q.z, y: q.foot, kind: q.kind === "steel" ? "highway" : "roadside" };
    }
  }
  const put = function (im, i, m, c) { im.setMatrixAt(i, m); im.geometry.attributes.aCell.setXYZW(i, c[0], c[1], c[2], c[3]); };
  function lay(eye, reach) {
    const D = DRAW, n = { steel: [0, 0], wood: [0, 0] }, nearD = PHONE ? 110 : 230; let nf = 0, nl = 0;
    for (const q of B.list) {
      if (q.down) continue; const d = Math.hypot(q.x - eye.x, q.z - eye.z); if (d > reach) continue;
      const lod = d < nearD ? 0 : 1, P = D[q.kind][lod]; P.setMatrixAt(n[q.kind][lod]++, q.m);
      for (let f = 0; f < q.ads.length; f++) {
        const b = q.bought[f];
        if (b >= 0) {
          if (!D.live) { D.live = pool(inRoot, D.liveGeo(), faceMat(liveTex()), D.nF, "highway ads, bought"); const A = CBZ.city && CBZ.city.arena; if (A && A._nightAds) A._nightAds.push(D.live.material); }
          put(D.live, nl++, q.fm[f], cell(b, LC, LR));
        } else put(D.face, nf++, q.fm[f], cell(q.ads[f], COLS, ROWS));
      }
    }
    // (the ball round a pool is measured once and kept, by three and by core/drawpack.js: this one's boards change as he drives)
    const done = function (im, c) { im.count = c; im.visible = c > 0; im.instanceMatrix.needsUpdate = true; im.boundingSphere = null; const a = im.geometry.attributes.aCell; if (a) a.needsUpdate = true; };
    for (const k of ["steel", "wood"]) for (const l of [0, 1]) done(D[k][l], n[k][l]);
    done(D.face, nf); if (!B.ready) D.face.visible = false; if (D.live) done(D.live, nl);
  }
  // (the market's list is begun anew with the street's own boards, before or after these)
  function market() { const L = CBZ.cityAdBoards; if (L && B.list.length && L.indexOf(B.list[0].ad) < 0) for (const q of B.list) L.push(q.ad); }
  B.build = build; B._draw = function () { return DRAW; };

  if (CBZ.addLandmass) {
    CBZ.addLandmass(function () { DRAW = null; B.list = []; }, -999);
    // after the highways are drawn (97.5) and everything beside them has said where it stands
    CBZ.addLandmass(function (city) { if (CBZ.CONFIG && CBZ.CONFIG.HIGHWAY_BOARDS === false) return; try { build(city); } catch (e) { console.error("[highway boards]", e); } }, 98.8);
  }
  if (CBZ.onAlways) CBZ.onAlways(61.4, function (dt) {
    if (!DRAW || !g || g.mode !== "city") return;
    tick += dt; if (tick < 0.25 && !B.dirty) return; tick = 0; market();
    const S = CBZ.sight ? CBZ.sight() : null, e = CBZ.camera.position, reach = (S ? S.reach : 1500) + 60;
    if (!B.dirty && Math.hypot(e.x - at[0], e.z - at[2]) < 14 && Math.abs(reach - at[1]) < 40) return;
    at = [e.x, reach, e.z]; B.dirty = false; lay(e, reach);
  });
  sheet();
})();

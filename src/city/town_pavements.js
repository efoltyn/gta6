/* ============================================================
   city/town_pavements.js — PEOPLE ON THE STREETS OF THE COUNTRY'S TOWNS.

   The street crowd (city/streetlife.js) took a town's pavements from the
   parcels that stood when it first looked: at the start, when no town but the
   downtown is built yet. So on every streamed start a farm town was a main
   street with a keeper behind each counter and nobody on the footway.

   Our towns have straight streets with a kerb and a 2.4 m footway each side
   (city/towngen.js), and their records say exactly where. This hands them over
   the way the Frontier's towns do theirs (CBZ.walkTowns,
   src/frontier/town_walks.js): both footways of every street, joined at the
   corners, a crossing at each junction, and the doors along them with their
   hours. (A village has no footway, and its records are only stand-ins for its
   winding tracks: its people are city/regionlife.js's.) Nothing here is drawn
   and nobody is made: it is the plan the walkers are given.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.onUpdate || CBZ.frontier) return;
  const TOWNS = CBZ.walkTowns = [];                    // (streetlife asks this list, and leaves parcels alone where there is one)
  const HOURS = { food: [6, 23], bar: [9, 4], casino: [9, 4], bank: [9, 16], clothing: [7, 21], electronics: [7, 21], jewelry: [7, 21], hardware: [7, 21], pawn: [7, 21], guns: [7, 21], barber: [7, 21], pharmacy: [7, 21], store: [7, 21], eyewear: [7, 21], shoes: [7, 21], gym: [7, 21] };
  const at = function (L) { return function (h) { for (const q of L) if (h >= q[0] && h < q[1]) return { kind: q[2], n: q[3], pull: true }; return null; }; };
  const BUSY = { bank: at([[8.8, 9.6, "QUEUE", 4], [12, 13.3, "QUEUE", 4]]), bar: at([[17, 19, "CHAT", 3], [19, 24, "SMOKE", 3], [0, 1.6, "SMOKE", 3]]) };
  const FARM = { s: [0x8a3b32, 0x4f6a45, 0x5a6f8a, 0xd8cfb4, 0x7a5a3a], p: [0x36507a, 0x4a4035, 0x3d4a3a], coat: 0.4 }, CLOTH = { s: [0xd9c9a3, 0xa33a2c, 0x2c5a7c, 0xe6e0d0, 0xc98a2c, 0x3f6a4a], p: [0x5a4a36, 0x8a7550, 0x3a4a5a], coat: 0.15 };
  const WEAR = { snow: { s: [0xb63a34, 0x2f5f9e, 0xd9a23a, 0x2b7a5c, 0xe8e6e0, 0x3d3f45], p: [0x23262b, 0x2f3b4d, 0x4b4f55], coat: 1 }, foundry: { s: [0x4d4a45, 0x6a5a44, 0x39434d, 0x8a5a2c, 0x5b6a72], p: [0x2c2e31, 0x3a4350, 0x4a4035], coat: 0.75 },
    capeharbor: { s: [0x2a3a52, 0xd0a02c, 0x56635a, 0xd9d4c6, 0x8a3a30], p: [0x23282f, 0x2c3a4c, 0x4a4438], coat: 0.7 }, desert: { s: [0xd9c9a3, 0x9a7350, 0x6b7b86, 0xe6e0d0, 0xa5482f], p: [0x36507a, 0x5a4a36, 0x8a7550], coat: 0.3 } };
  for (const k of ["farmland", "brandtcrossing", "mercyford", "harlan", "keshjunction", "coylesiding"]) WEAR[k] = FARM; for (const k of ["keshtown", "mbeyacity"]) WEAR[k] = CLOTH; WEAR.lowport = WEAR.capeharbor;

  // `roads`: { vertical, x, z, len, w, footway, main }; `lots`: the town's, with their doors
  function walks(roads, lots, wear) {
    const R = roads.map(function (r) { const c = r.vertical ? r.x : r.z, m = r.vertical ? r.z : r.x, f = r.footway; return { v: !!r.vertical, c: c, a0: m - r.len / 2, a1: m + r.len / 2, off: r.w / 2 + f / 2, hw: f / 2 - 0.25, r: r, main: !!r.main, shops: 0, homes: 0, mix: { o: 0.04, s: 0.06, h: 0.16, n: 0.03, l: 0.10, wear: wear || null } }; });
    // whose door is on which street, and what the street is for
    const doors = [];
    for (const l of lots || []) {
      const b = l && l.building, d = b && b.door; if (!d || !isFinite(d.x) || !(d.nx || d.nz)) continue;
      const v = Math.abs(d.nx || 0) > 0.5; let S = null, sd = 22; for (const s of R) { if (s.v !== v) continue; const across = v ? (s.c - d.x) * d.nx : (s.c - d.z) * d.nz, u = v ? d.z : d.x; if (across > 0 && across < sd && u > s.a0 - 2 && u < s.a1 + 2) { sd = across; S = s; } }
      if (!S) continue; const k = b.shop ? b.shop.kind : null; if (k) { S.shops++; if (k === "bar" || k === "casino") S.mix.n += 0.16; else if (k === "bank" || k === "hospital" || k === "security") S.mix.o += 0.12; else S.mix.s += k === "food" ? 0.18 : 0.12; } else { S.homes++; S.mix.h += 0.1; }
      doors.push({ x: d.x, z: d.z, nx: d.nx || 0, nz: d.nz || 0, kind: k, home: !k, name: b.name || "", hours: HOURS[k] || null, busy: BUSY[k] || null });
    }
    const nodes = [], id = new Map(), edges = [], rings = [], seen = new Set(), ways = [];
    const node = function (s, side, u) { const p = s.v ? [side, u] : [u, side], k = Math.round(p[0] * 4) + ":" + Math.round(p[1] * 4); let n = id.get(k); if (n == null) { n = nodes.length; nodes.push(p); id.set(k, n); ways[n] = 0; } return n; };
    const edge = function (a, b, kind, ring) { const k = Math.min(a, b) + ":" + Math.max(a, b); if (a === b || seen.has(k) || ways[a] > 3 || ways[b] > 3) return; seen.add(k); ways[a]++; ways[b]++; edges.push([a, b, kind, ring]); };
    const over = [];
    for (const s of R) {
      const L = (s.a1 - s.a0) / 50 || 1, ps = Math.min(1.3, s.shops / L), ph = Math.min(1.6, s.homes / L), ring = rings.length;
      rings.push({ hw: s.hw, I: 1, name: s.r.name || "", office: false, lot: null, mix: s.mix, base: (0.016 + 0.05 * ps + 0.014 * ph) * (s.main ? 1.2 : 1), kind: ps > 0.7 ? "commercial" : "residential" });
      for (const sg of [-1, 1]) {
        const line = s.c + sg * s.off, cut = [], split = [];
        for (const q of R) { if (q.v === s.v || q.c < s.a0 - 1 || q.c > s.a1 + 1) continue; const here = q.a0 < line - 1 && q.a1 > line - 1 && (q.a0 < line + 0.5 && q.a1 > line - 0.5) && (sg > 0 ? q.a1 > s.c + s.off + 1 : q.a0 < s.c - s.off - 1), there = sg > 0 ? q.a0 < s.c - s.off - 1 && q.a1 > s.c - 1 : q.a1 > s.c + s.off + 1 && q.a0 < s.c + 1; if (here) cut.push(q); else if (there) split.push(q); }
        cut.sort(function (a, b) { return a.c - b.c; });
        const run = []; let from = s.a0; for (const q of cut) { run.push([from, q.c - q.off]); from = q.c + q.off; } run.push([from, s.a1]);
        for (const g of run) {
          if (g[1] - g[0] < 2.5) continue; const U = [g[0], g[1]];
          for (const q of split) for (const e of [-1, 1]) { const u = q.c + e * q.off; if (u > g[0] + 1 && u < g[1] - 1) U.push(u); }
          U.sort(function (a, b) { return a - b; }); const V = [U[0]]; for (let i = 1; i < U.length; i++) { const n = Math.ceil((U[i] - U[i - 1]) / 34); for (let k = 1; k <= n; k++) V.push(U[i - 1] + (U[i] - U[i - 1]) * k / n); }
          for (let i = 0; i + 1 < V.length; i++) { const a = node(s, line, V[i]), b = node(s, line, V[i + 1]); if ((sg > 0) === s.v) edge(b, a, 0, ring); else edge(a, b, 0, ring); }      // (the street on the left hand, the houses on the right)
        }
        // over what comes in on this side
        for (const q of cut) if (q.c - q.off > s.a0 && q.c + q.off < s.a1) over.push([s, line, q.c - q.off, q.c + q.off]);
      }
      // over this street itself: at each junction, and where it runs out of town
      for (const e of [[s.a0, 1], [s.a1, -1]]) if (!R.some(function (q) { return q.v !== s.v && Math.abs(q.c - e[0]) < q.off + 2 && q.a0 < s.c + 1 && q.a1 > s.c - 1; })) over.push([null, s, e[0]]);
      for (const q of R) if (q.v !== s.v && q.c > s.a0 - 1 && q.c < s.a1 + 1 && q.a0 < s.c + 1 && q.a1 > s.c - 1) for (const e of [-1, 1]) over.push([null, s, q.c + e * q.off]);
    }
    const find = function (s, side, u) { const p = s.v ? [side, u] : [u, side], n = id.get(Math.round(p[0] * 4) + ":" + Math.round(p[1] * 4)); return n == null ? -1 : n; };
    for (const o of over) { const a = o[0] ? find(o[0], o[1], o[2]) : find(o[1], o[1].c - o[1].off, o[2]), b = o[0] ? find(o[0], o[1], o[3]) : find(o[1], o[1].c + o[1].off, o[2]); if (a >= 0 && b >= 0) edge(a, b, 1, 0); }
    return { nodes: nodes, edges: edges, rings: rings, doors: doors, places: [] };
  }

  let wait = 0, from = null, none = new WeakSet();
  const streets = function (A, q) { return (A.roads || []).filter(function (r) { return r && r.kit && r.footway > 0 && isFinite(r.x) && !r.metro && r.x > q.minX - 3 && r.x < q.maxX + 3 && r.z > q.minZ - 3 && r.z < q.maxZ + 3; }); };
  CBZ.onUpdate(33.2, function (dt) {
    if ((wait -= dt || 0) > 0 || CBZ.walkTowns !== TOWNS) return; wait = 1;
    const L = CBZ.settlements || [], A = CBZ.city && CBZ.city.arena; if (!A) return;
    if (from !== A) { TOWNS.length = 0; from = A; }
    for (const s of L) {
      if (!s || !s.rect || none.has(s) || TOWNS.some(function (t) { return t.of === s; })) continue;
      if (!streets(A, s.rect).length) { none.add(s); continue; }
      const old = TOWNS.find(function (t) { return t.name === s.name; });
      if (old) { old.of = s; continue; }                 // (built again when you came back: the same streets, the same doors)
      const T = { key: "town:" + s.name, name: s.name, of: s, rect: s.rect, walks: function () { return walks(streets(A, T.rect), T.of.lots, WEAR[T.of.biome]); } };
      TOWNS.push(T);
    }
  });
  CBZ.townPavements = { walks: walks };
})();

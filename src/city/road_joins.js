/* ============================================================
   city/road_joins.js — WHERE ONE KIND OF ROAD BECOMES ANOTHER.

   A highway used to stop as a square slab and a town's street to begin
   behind it: half the width gone in one step, two yellows, two asphalts.
   This finds every such meeting in either world and lays one piece of road
   over it:

     END   a highway runs on as a street (or a street's cross street). Over
           the last 25-45 m the deck narrows on a smooth curve, the lanes the
           street has not end (arrows, then the dashes stop), the middle lines
           run together, the pavement begins with a rounded nose outside the
           edge line, and the surfacing changes at a sealed joint while its
           tone goes over gradually.
     TEE   a street, a track or a small highway comes in from the side: round
           corners, the edge line broken, a stop bar, and a kerb where the
           street has one. A track's asphalt mouth breaks off into gravel.

   The shapes are pure (CBZ.roadJoins.endPlan / teePlan: tools/road-joins-check.mjs).
   The pieces lie 16 mm over the deck like any resurfacing, and are the floor
   (a "Highway decks" provider: frontier/world.js keeps those by name). All
   joins of a world are four meshes; they wear the road's own materials at a
   depth step of their own, so no program is new.

   CBZ.highwayEnds (highways.js) says where a highway hands over to a town and
   leaves its last metres bare; without it the ends come from the records.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const LIFT = 0.016, PAINT_UP = 0.012, NOSE_RISE = 2.2;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const mix = function (a, b, t) { return a + (b - a) * t; };
  const smooth = function (t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

  // ============================================================
  //  THE SHAPES (pure)
  // ============================================================
  /* s: 0 where the deck is still a highway, L at the street, over: metres laid
     on over the street's own surface.
     hw { half, trav, lanes, laneW, mid }  st { half, lanes, laneW, mid, foot, cross } */
  function endPlan(o) {
    const L = o.L, hw = o.hw, st = o.st, foot = st.foot || 0;
    const walk = foot ? Math.min(14, L * 0.35) : 0, Lt = L - walk;
    // the deck under this piece keeps its travelled lanes up to the end
    const W1 = Math.max(st.half, o.under == null ? hw.trav : o.under);
    const edge1 = st.half - Math.min(0.45, st.half * 0.12);
    const t = function (s) { return smooth(s / Lt); };
    const laneAt = function (k, s) {
      return k < st.lanes ? mix(hw.mid + k * hw.laneW, st.mid + k * st.laneW, t(s)) : hw.mid + k * hw.laneW;
    };
    const P = {
      L: L, Lt: Lt, over: o.over, foot: foot ? Math.max(foot, W1 - st.half + 0.3) : 0,
      joint: Lt * 0.62,
      width: function (s) { return s > L ? st.half : mix(hw.half, W1, t(s)); },
      edge: function (s) { return mix(hw.trav + 0.05, edge1, t(s)); },
      mid: function (s, a, b) { return mix(a, b, t(s)); },
      lane: laneAt,
      // where the k-th lane line is painted; null: nowhere
      laneSpan: function (k) {
        const has = k < hw.lanes, will = k < st.lanes;
        if (has && will) return [1, L - (st.cross ? 9 : 1)];
        let a = null, b = null;
        for (let s = 0; s <= L; s += 0.5) if (P.edge(s) - laneAt(k, s) > 2.3) { if (a == null) a = s; b = s; }
        if (a == null) return null;
        return has ? [1, b] : will ? [a, L - (st.cross ? 9 : 1)] : null;
      },
      // pavement at s: [kerb line, back edge], or null before its nose
      walkAt: function (s) {
        if (!walk || s < Lt) return null;
        const r = P.foot / 2, x = s - Lt, c = x < r ? Math.sqrt(Math.max(0, r * r - (r - x) * (r - x))) : r;
        return [st.half + r - c, st.half + r + c];
      },
      kerb: function (s) { return smooth((s - Lt) / NOSE_RISE); },          // 0..1 of its height
    };
    return P;
  }
  /* v: metres from the middle of the road that runs through. h: half the road
     that comes in; from: the inner edge of the piece; line: where the corner
     leaves the through road; R: the corner's radius. */
  function teePlan(o) {
    const end = o.line + o.R;
    return {
      from: o.from, to: Math.max(o.to, end + 1), line: o.line, end: end,
      width: function (v) {
        if (v <= o.line) return o.h + o.R;
        if (v >= end) return o.h;
        const q = end - v;
        return o.h + o.R - Math.sqrt(o.R * o.R - q * q);
      },
    };
  }

  // ============================================================
  //  WHERE THEY ARE
  // ============================================================
  let list = [], done = false, world = null;

  function specOf(rec) {
    const S = rec.spec;
    return { half: S.half, trav: S.trav, lanes: S.lanesPerDir, laneW: S.laneW, median: S.median, mid: S.median ? S.medHalf : 0 };
  }
  function lengthOf(P) { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); return L; }
  // the ends of the decks: where, which way out, and how long the bare part is
  function deckEnds(recs, city) {
    const out = [], bare = CBZ.highwayEnds ? CBZ.highwayEnds(city).filter(function (e) { return e.kind !== "tee"; }) : [];
    for (const rec of recs) {
      const S = rec.spec;
      if (!S || S.isDirt) continue;
      const P = S.path, n = P.length, len = lengthOf(P);
      for (const e of [0, 1]) {
        const a = e ? P[n - 1] : P[0], b = e ? P[n - 2] : P[1], l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
        let E = { rec: rec, end: e, x: a.x, z: a.z, dx: (a.x - b.x) / l, dz: (a.z - b.z) / l, len: len, bare: 0, busy: !!(e ? S.taperB || S.headB : S.taperA || S.headA) };
        const q = bare.find(function (q) { return q.rec === rec && Math.hypot(q.x - a.x, q.z - a.z) < 40 && q.dirX * E.dx + q.dirZ * E.dz > 0.5; });
        if (q) { E.x = q.x; E.z = q.z; E.dx = q.dirX; E.dz = q.dirZ; E.bare = q.len || 0; }
        else trim(E);
        out.push(E);
      }
    }
    return out;
  }
  // a deck stops at a kit street's edge (highways.js trimToKit)
  function trim(E) {
    const SK = CBZ.streetKit;
    if (!SK || !SK.regionAt || !SK.surfaces || !SK.surfaces.length || SK.regionAt(E.x, E.z) === -1) return;
    for (let d = 0.5; d < 60; d += 0.5) if (SK.regionAt(E.x - E.dx * d, E.z - E.dz * d) === -1) { E.x -= E.dx * d; E.z -= E.dz * d; return; }
  }

  // the kit street a deck runs into: the kit knows its lanes and its pavement
  function kitStreet(E) {
    const SK = CBZ.streetKit;
    if (!SK || !SK.surfaces) return null;
    for (const f of SK.surfaces) {
      const px = E.x + E.dx * 4, pz = E.z + E.dz * 4, G = f.solve;
      if (!G || !G.X || px < f.minX || px > f.maxX || pz < f.minZ || pz > f.maxZ) continue;
      const hz = Math.abs(E.dx) > 0.9;
      if (!hz && Math.abs(E.dz) < 0.9) continue;
      const lines = hz ? G.Z : G.X, halves = hz ? G.hz : G.hx, lanes = hz ? G.lanesZ : G.lanesX, at = hz ? E.z : E.x;
      let k = -1;
      for (let i = 0; i < lines.length; i++) if (Math.abs(lines[i] - at) < 3) k = i;
      if (k < 0) continue;
      // a street along the grid's rim crosses the mouth
      const far = (hz ? E.dx : E.dz) > 0 ? 0 : (hz ? G.X : G.Z).length - 1;
      const cross = hz ? G.segX(far, k - 1) || G.segX(far, k) : G.segZ(far, k - 1) || G.segZ(far, k);
      return { x: hz ? E.x : lines[k], z: hz ? lines[k] : E.z, dx: E.dx, dz: E.dz, half: halves[k], lanes: lanes[k], laneW: Math.min(3.6, halves[k] / lanes[k]),
        foot: cross ? 0 : G.FW, cross: cross, yellow: 0.12, y: 0.05, skirt: 1.7 };
    }
    return null;
  }
  function recordStreet(E, roads) {
    let best = null, cross = null;
    const hz = Math.abs(E.dx) > 0.9, s = (hz ? E.dx : E.dz) > 0 ? 1 : -1;
    if (!hz && Math.abs(E.dz) < 0.9) return null;
    for (const r of roads) {
      if (!r || r.len == null || r.elevated || r.chord || r.district === "highway" || r.district === "arterial") continue;
      const half = (r.w || 12) / 2;
      if (!!r.vertical === hz) {                                            // across the mouth
        const c = hz ? r.x : r.z, l = Math.abs((hz ? E.z : E.x) - (hz ? r.z : r.x));
        if (l < r.len / 2 + 3 && Math.abs((c - (hz ? E.x : E.z)) * s) < half + 3) cross = r;
        continue;
      }
      const near = hz ? r.x - s * r.len / 2 : r.z - s * r.len / 2, off = (hz ? r.z - E.z : r.x - E.x);
      if (Math.abs(near - (hz ? E.x : E.z)) > 5 || Math.abs(off) > Math.min(5, half + 1)) continue;
      if (!best || Math.abs(off) < Math.abs(best.off)) best = { r: r, off: off };
    }
    if (!best) return cross ? { side: cross } : null;
    const r = best.r, half = (r.w || 12) / 2, lanes = r.lanesPerDir || 1;
    return { x: hz ? E.x : r.x, z: hz ? r.z : E.z, dx: E.dx, dz: E.dz, half: half, lanes: lanes, laneW: Math.min(r.laneW || 3.6, half / lanes), track: !!r.track,
      foot: cross ? 0 : (r.footway || 0), cross: !!cross, yellow: r.track ? 0 : 0.12, y: r.kit && !r.track ? 0.05 : 0.006, skirt: r.kit ? 1.7 : 0.6 };      // (a track is a skin over the land: the asphalt goes under it)
  }

  const PAVED = /^(avenue|slum|setts|tarmac)$/;
  // the drawn streets of the Frontier's towns, by their ends
  function frontierHeads() {
    const F = CBZ.frontier, out = [];
    if (!F || !F.on || !F.layoutOf || !F.streetHeads || (F.level != null && F.level < 2)) return out;
    F.places.forEach(function (p, i) {
      if (!F.hasLayout(i)) return;
      const lay = F.layoutOf(i);
      if (!lay) return;
      const main = (lay.def.surface || {}).street || "dirt";
      for (const q of F.streetHeads(lay).lanes) for (const e of [0, 1]) {
        const n = q.pts.length, a = e ? q.pts[n - 1] : q.pts[0], b = e ? q.pts[n - 2] : q.pts[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const kind = q.l.main ? main : q.l.surf || main;
        out.push({ x: a[0], z: a[1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, half: q.l.half, lanes: 1, laneW: Math.min(3.6, q.l.half), kind: kind, paved: PAVED.test(kind),
          foot: kind === "avenue" || kind === "slum" ? 3.1 : 0, yellow: kind === "avenue" && q.l.half > 4 ? 0.16 : 0, name: q.l.name, y: 0, skirt: 0.4, painted: true });
      }
    });
    return out;
  }

  function add(j) {
    // (two streets may leave one place on opposite sides)
    for (const o of list) if (Math.hypot(o.x - j.x, o.z - j.z) < 9 && (o.kind !== j.kind || o.dx * j.dx + o.dz * j.dz > -0.5)) return null;
    list.push(j); return j;
  }
  function find(late, city) {
    const all = (CBZ.cityHighways && CBZ.cityHighways()) || [], roads = (city && city.roads) || [], F = CBZ.frontier, out = [];
    const put = function (j) { j = add(j); if (j) out.push(j); };
    const heads = frontierHeads(), ends = deckEnds(all, city).sort(function (a, b) { return b.rec.half - a.rec.half; });      // (of two decks laid over each other the wide one shows)

    for (const E of ends) {
      if (E.busy) continue;
      let st = kitStreet(E);
      if (!st) for (const h of heads) {
        const u = (h.x - E.x) * E.dx + (h.z - E.z) * E.dz, v = (h.x - E.x) * -E.dz + (h.z - E.z) * E.dx;
        if (h.dx * E.dx + h.dz * E.dz > 0.9 && Math.abs(u) < 6 && Math.abs(v) < 5) st = h;
      }
      if (!st) st = recordStreet(E, roads);
      const S = specOf(E.rec);
      // a freeway at the edge of a town does not squeeze into the lane across the
      // way: it keeps its lanes as far as the street that crosses there
      if (st && st.cross && S.trav > st.half + 1) st = Object.assign({}, st, { half: S.trav + 0.45, lanes: S.lanes, laneW: S.laneW, mid: S.mid, x: E.x, z: E.z, yellow: S.median ? S.mid - 0.05 : 0.1, skirt: -2 });
      if (st && !st.side) { put({ kind: "end", x: E.x, z: E.z, dx: E.dx, dz: E.dz, hw: S, st: st, rec: E.rec, bare: E.bare, len: E.len, end: E.end }); continue; }
      // onto the side of another deck, or of a street that runs past
      const side = besideDeck(E, all);
      if (side) {
        if (S.lanes < 2 && !nearCut(E.rec, E) && !nearCut(side.rec, E)) put({ kind: "tee", x: side.x, z: side.z, ux: side.ux, uz: side.uz, dx: -E.dx, dz: -E.dz,
          main: { trav: side.rec.spec.trav, half: side.rec.half }, st: { half: S.half, foot: 0, yellow: 0.1, paved: true, line: S.half - S.trav, deck: true }, R: 7 });
      } else if (st && st.side) {
        const r = st.side, hz = !r.vertical, half = (r.w || 12) / 2;
        put({ kind: "tee", x: hz ? E.x : r.x, z: hz ? r.z : E.z, ux: hz ? 1 : 0, uz: hz ? 0 : 1, dx: -E.dx, dz: -E.dz,
          main: { trav: half - 0.4, half: half, street: true }, st: { half: S.half, foot: 0, yellow: S.median ? 0 : 0.1, paved: true, line: S.half - S.trav, deck: true, mid: S.mid }, R: 7 });
      }
    }

    // the Frontier's streets, against the highways they come out on
    if (heads.length && !late) for (const h of heads) {
      if (list.some(function (o) { return o.st === h; })) continue;
      let best = null;
      F.routes.forEach(function (r, i) {
        const ax = r[0] === r[2], c = ax ? r[0] : r[1], lo = Math.min(ax ? r[1] : r[0], ax ? r[3] : r[2]), hi = Math.max(ax ? r[1] : r[0], ax ? r[3] : r[2]);
        const t = ax ? h.z : h.x, off = (ax ? h.x : h.z) - c, past = Math.max(lo - t, t - hi, 0), out = ax ? h.dx : h.dz;
        if (Math.abs(off) < 7 || Math.abs(off) > 15 || past > 10 || out * off <= 0 || Math.abs(out) < 0.8) return;
        if (!best || past < best.past) best = { off: off, past: past, corner: t - lo < 10.2 || hi - t < 10.2, ax: ax, out: out, i: i, c: c };
      });
      if (!best) continue;
      // back along the street to the highway's middle
      const k = best.off / best.out;
      put({ kind: "tee", x: h.x - h.dx * k, z: h.z - h.dz * k, ux: best.ax ? 0 : 1, uz: best.ax ? 1 : 0, dx: h.dx, dz: h.dz,
        main: { trav: 7.2, half: 10.2, open: best.corner }, st: h, R: h.paved ? 6 : 4.5, name: h.name });
    }

    // any other road whose record runs onto a deck's side
    if (!heads.length && CBZ.highwayEnds && !late) for (const e of CBZ.highwayEnds(city)) {
      const r = e.road, SK = CBZ.streetKit;
      if (e.kind !== "tee" || !r || r.district === "arterial" || Math.max(Math.abs(e.dirX), Math.abs(e.dirZ)) < 0.99) continue;
      if (SK && SK.regionAt && SK.regionAt(e.x + e.dirX * 3, e.z + e.dirZ * 3) !== -1) continue;
      // it must leave the deck on this side, not only touch its edge
      const reach = r.len / 2 - Math.abs(r.vertical ? e.z + e.dirZ * 14 - r.z : e.x + e.dirX * 14 - r.x);
      if (reach < 0) continue;
      const S = e.rec.spec;
      put({ kind: "tee", x: e.x - e.dirX * S.half, z: e.z - e.dirZ * S.half, ux: e.dirZ, uz: e.dirX, dx: e.dirX, dz: e.dirZ, main: { trav: S.trav, half: S.half },
        st: { half: e.halfW, foot: 0, yellow: 0, paved: !r.track, y: 0.006 }, R: r.track ? 4.5 : 6 });
    }
    return out;
  }
  function besideDeck(E, all) {
    for (const rec of all) {
      const S = rec.spec;
      if (rec === E.rec || !S || S.isDirt) continue;
      for (let i = 0; i + 1 < S.path.length; i++) {
        const a = S.path[i], b = S.path[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
        if (l < 30) continue;
        const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, t = (E.x - a.x) * ux + (E.z - a.z) * uz, off = Math.abs((E.x - a.x) * -uz + (E.z - a.z) * ux);
        if (t < 20 || t > l - 20 || off > S.half + 1.5 || Math.abs(ux * E.dx + uz * E.dz) > 0.4) continue;
        return { rec: rec, x: a.x + ux * t, z: a.z + uz * t, ux: ux, uz: uz };
      }
    }
    return null;
  }
  // an interchange has laid slips there: its own mouths (interchange.js)
  function nearCut(rec, E) {
    return (rec.cuts || []).some(function (c) {
      const x0 = c.minX != null ? c.minX : c.x0, x1 = c.maxX != null ? c.maxX : c.x1, z0 = c.minZ != null ? c.minZ : c.z0, z1 = c.maxZ != null ? c.maxZ : c.z1;
      return !(x0 - 90 > E.x || x1 + 90 < E.x || z0 - 90 > E.z || z1 + 90 < E.z);
    });
  }

  /* TWO DECKS OF DIFFERENT WIDTH, END TO END. The builder has a taper for that
     (spec.taperA/B); most callers cannot know what will stand at their end.
     Before anything is drawn, the narrow one is told. */
  function tellTapers() {
    const E = deckEnds((CBZ.cityHighways() || []).filter(function (r) { return !r.built; }), world);
    for (let i = 0; i < E.length; i++) for (let k = i + 1; k < E.length; k++) {
      const a = E[i], b = E[k];
      if (a.rec === b.rec || Math.hypot(a.x - b.x, a.z - b.z) > 4 || a.dx * b.dx + a.dz * b.dz > -0.9) continue;
      const n = a.rec.half < b.rec.half ? a : b, w = n === a ? b : a, S = n.rec.spec, key = n.end ? "taperB" : "taperA";
      if (w.rec.half - n.rec.half < 0.5 || S[key]) continue;
      S[key] = { half: w.rec.half, len: 70 };
      if (n.end) S.headB = false; else S.headA = false;                      // (no place to turn round in the middle of a road)
    }
  }

  // ============================================================
  //  THE FLOOR: every triangle of road and pavement that is drawn
  // ============================================================
  const CELL = 16;
  let cells = new Map(), floor = [];
  const cellKey = function (i, j) { return (i + 4096) * 8192 + j + 4096; };
  function floorTri(a, b, c) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-7) return;
    const id = floor.push([a, b, c, d]) - 1;
    const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / CELL);
    const z0 = Math.floor(Math.min(a[2], b[2], c[2]) / CELL), z1 = Math.floor(Math.max(a[2], b[2], c[2]) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = cellKey(i, j), q = cells.get(k); if (q) q.push(id); else cells.set(k, [id]); }
  }
  function floorAt(x, z) {
    const q = cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    let best = null;
    if (q) for (let i = 0; i < q.length; i++) {
      const T = floor[q[i]], a = T[0], b = T[1], c = T[2];
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / T[3], v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / T[3], w = 1 - u - v;
      if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
      const y = a[1] * u + b[1] * v + c[1] * w;
      if (best == null || y > best) best = y;
    }
    return best;
  }
  if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(floorAt, { name: "Highway decks", biome: "road" });

  // ============================================================
  //  LAYING THEM
  // ============================================================
  function Acc() { this.p = []; this.n = []; this.c = []; this.s = []; this.l = []; this.u = []; }
  /* tri: three points, `out` a direction the face looks. ex: per corner extras
     { c: [r,g,b], s: [4], u: [2] }, lane: [4] */
  Acc.prototype.tri = function (a, b, c, ea, eb, ec, lane, out) {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-8) return;
    if ((out ? nx * out[0] + ny * out[1] + nz * out[2] : ny) < 0) { let t = b; b = c; c = t; t = eb; eb = ec; ec = t; nx = -nx; ny = -ny; nz = -nz; }
    for (const q of [[a, ea], [b, eb], [c, ec]]) {
      this.p.push(q[0][0], q[0][1], q[0][2]); this.n.push(nx / l, ny / l, nz / l);
      const e = q[1]; this.c.push(e.c[0], e.c[1], e.c[2]);
      if (e.s) { this.s.push(e.s[0], e.s[1], e.s[2], e.s[3]); this.l.push(lane[0], lane[1], lane[2], lane[3]); }
      if (e.u) this.u.push(e.u[0], e.u[1]);
    }
  };
  Acc.prototype.quad = function (a, b, c, d, ea, eb, ec, ed, lane, out) { this.tri(a, b, c, ea, eb, ec, lane, out); this.tri(a, c, d, ea, ec, ed, lane, out); };
  Acc.prototype.mesh = function (mat, name) {
    const THREE = window.THREE;
    if (!this.p.length || !mat) return null;
    const g = new THREE.BufferGeometry(), A = function (k, v, n) { g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), n)); };
    const small = function (T, v, k) { const o = new T(v.length); for (let i = 0; i < o.length; i++) o[i] = Math.round(clamp(v[i], -1, 1) * k); return new THREE.BufferAttribute(o, 3, true); };
    A("position", this.p, 3);
    g.setAttribute("normal", small(Int8Array, this.n, 127)); g.setAttribute("color", small(Uint8Array, this.c, 255));
    if (this.s.length) { A("aSec", this.s, 4); if (CBZ.roadLook) A("asphaltLane", this.l, 4); else A("aLane", this.l, 4); }
    if (this.u.length) A("uv", this.u, 2);
    g.computeBoundingSphere();
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, Object.keys(g.attributes).filter(function (k) { return k !== "position"; }));
    const m = new THREE.Mesh(g, mat);
    m.name = name; m.receiveShadow = true; m.castShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.hwy = true; m.userData.terrain = true;
    return m;
  };

  /* The road's own surface and paint, one depth step over everything a deck
     carries (paint is 6). The hooks are the shared material's, asked when the
     program is made: whatever the Frontier dresses the decks in, this wears. */
  let _mats = null;
  function borrow(m, from) {
    m.onBeforeCompile = function (sh, r) { from.onBeforeCompile.call(from, sh, r); };
    m.customProgramCacheKey = function () { return from.customProgramCacheKey.call(from); };
    m.userData = Object.assign({}, from.userData, m.userData);
    return m;
  }
  function mats() {
    if (_mats) return _mats;
    const THREE = window.THREE, LK = CBZ.roadLook, K = CBZ._hwyKit;
    if (!LK && !K) return null;
    const paint = LK && LK.paintMaterial ? LK.paintMaterial() : K.mats().paint;
    const road = LK && LK.layer ? borrow(LK.layer("highway", 7), LK.material("highway")) : K.deckLayer("asphalt", 7);
    const line = borrow(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }), paint);
    line.name = "road-join-paint"; line._shared = true;
    if (CBZ.onQualityChange) CBZ.onQualityChange(function () { road.needsUpdate = true; line.needsUpdate = true; });
    return (_mats = { road: road, line: line });
  }
  const NEW = function () { return { road: new Acc(), line: new Acc(), foot: new Acc(), kerb: new Acc() }; };

  const hash = function (x, z) { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
  function noise(x, z) {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
    return mix(mix(hash(i, j), hash(i + 1, j), f), mix(hash(i, j + 1), hash(i + 1, j + 1), f), g);
  }
  function rgb(hex, k) { k = k == null ? 1 : k; return [(hex >> 16 & 255) / 255 * k, (hex >> 8 & 255) / 255 * k, (hex & 255) / 255 * k]; }
  function look() {
    const LK = CBZ.roadLook, p = LK ? LK.paint : { yellow: 0xdcb035, white: 0xe6e9ec };
    const tone = LK ? (LK.asphalt("street").tint & 255) / (LK.asphalt("highway").tint & 255) : 0.87;
    return { yellow: rgb(p.yellow), white: rgb(p.white), worn: rgb(p.white, 0.75), tar: [0.012, 0.012, 0.013], tone: tone, w: LK ? LK.line : 0.10, dash: LK ? LK.dash : 3, cycle: LK ? LK.cycle : 12 };
  }
  function groundAt(x, z) {
    const F = CBZ.frontier;
    let y = CBZ.cityGroundHeightAt ? CBZ.cityGroundHeightAt(x, z) || 0 : 0;
    const SK = CBZ.streetKit;
    if (SK && SK.heightAt) y = Math.max(y, SK.heightAt(x, z) || 0);
    if (F && F.on && F.streetAt) y = Math.max(y, F.streetAt(x, z));
    return y;
  }
  const FAR = 40;                       // "no gravel here": metres to the deck's edge as the surface shader is told

  // one piece laid in rows: at(s, lat) -> [x, z], y(s, lat)
  function Layer(B, at, y) {
    const T = look(), me = {};
    me.P = function (s, lat, up) { const q = at(s, lat); return [q[0], y(s, lat) + (up || 0), q[1]]; };
    me.look = T;
    /* rows: s values; col(s): laterals with how far each is from the asphalt's
       edge; the same number of them in every row. */
    me.sheet = function (rows, col, tone, laneOf, solid) {
      let was = null;
      for (const s of rows) {
        const C = col(s).map(function (c) {
          const p = me.P(s, c[0], c[2] || 0), k = tone(s, p), sec = laneOf ? c[0] : FAR - c[1];
          return { p: p, e: { c: [k, k, k], s: [sec, s, laneOf ? 1e4 : FAR - (c[3] || 0) - 0.12, 0] }, skin: c[1] >= -0.05 };
        });
        if (was) for (let i = 0; i + 1 < C.length; i++) {
          const a = was[i], b = was[i + 1], c = C[i + 1], d = C[i], lane = laneOf || [0, 3.6, 0, FAR];
          B.road.quad(a.p, b.p, c.p, d.p, a.e, b.e, c.e, d.e, lane);
          if (solid !== false && a.skin && b.skin && c.skin && d.skin) { floorTri(a.p, b.p, c.p); floorTri(a.p, c.p, d.p); }
        }
        was = C;
      }
    };
    me.stripe = function (s0, s1, lat, w, color, step) {
      const n = Math.max(1, Math.ceil((s1 - s0) / (step || 2))), e = { c: color };
      for (let i = 0; i < n; i++) {
        const a = mix(s0, s1, i / n), b = mix(s0, s1, (i + 1) / n), la = lat(a), lb = lat(b);
        B.line.quad(me.P(a, la - w / 2, PAINT_UP), me.P(a, la + w / 2, PAINT_UP), me.P(b, lb + w / 2, PAINT_UP), me.P(b, lb - w / 2, PAINT_UP), e, e, e, e);
      }
    };
    // a sealed joint across the road: hand-poured, so never quite straight
    me.joint = function (s, half) {
      const n = Math.max(4, Math.ceil(half * 2 / 0.9)), e = { c: T.tar }, off = function (i) { const p = at(s, i); return (noise(p[0] * 1.7, p[1] * 1.7) - 0.5) * 0.10; };
      for (let i = 0; i < n; i++) {
        const a = mix(-half, half, i / n), b = mix(-half, half, (i + 1) / n), oa = s + off(a), ob = s + off(b), wa = 0.035 + 0.03 * hash(i, s), wb = 0.035 + 0.03 * hash(i + 1, s);
        B.line.quad(me.P(oa - wa, a, 0.006), me.P(ob - wb, b, 0.006), me.P(ob + wb, b, 0.006), me.P(oa + wa, a, 0.006), e, e, e, e);
      }
    };
    /* kerb and pavement on one side. walkAt(s) -> [kerb, back] or null;
       h(s): how high the kerb stands over the road there */
    me.pavement = function (rows, side, walkAt, h) {
      const G = { c: [1, 1, 1] }, u = function (s, f) { return { c: G.c, u: [s / 6, f] }; }, k = function (s, v) { return { c: G.c, u: [s / 4, v] }; };
      let was = null;
      for (const s of rows) {
        const w = walkAt(s); if (!w) continue;
        const kw = Math.min(0.30, (w[1] - w[0]) / 2), up = h(s);
        const R = { s: s, i: me.P(s, side * w[0], up), t: me.P(s, side * (w[0] + kw), up), o: me.P(s, side * w[1], up), i0: me.P(s, side * w[0], -0.03), o0: me.P(s, side * w[1], -0.14) };
        if (was) {
          const a = was, b = R, n = [a.o[0] - a.i[0] + b.o[0] - b.i[0], 0, a.o[2] - a.i[2] + b.o[2] - b.i[2]], m = [-n[0], 0, -n[2]];
          B.kerb.quad(a.i, a.t, b.t, b.i, k(a.s, 0.55), k(a.s, 0.95), k(b.s, 0.95), k(b.s, 0.55));
          B.kerb.quad(a.i0, a.i, b.i, b.i0, k(a.s, 0.02), k(a.s, 0.48), k(b.s, 0.48), k(b.s, 0.02), null, m);
          B.kerb.quad(a.o0, a.o, b.o, b.o0, k(a.s, 0.02), k(a.s, 0.48), k(b.s, 0.48), k(b.s, 0.02), null, n);
          B.foot.quad(a.t, a.o, b.o, b.t, u(a.s, 0), u(a.s, 1), u(b.s, 1), u(b.s, 0));
          floorTri(a.i, a.o, b.o); floorTri(a.i, b.o, b.i);
        }
        was = R;
      }
    };
    // a lane-end arrow: ahead, then over to the left (toward the middle)
    me.arrow = function (s, lat, side) {
      const e = { c: T.worn }, q = function (a, b) { return me.P(s + a, lat - side * b, PAINT_UP); };
      B.line.quad(q(0, -0.08), q(0, 0.08), q(1.5, 0.08), q(1.5, -0.08), e, e, e, e);
      B.line.quad(q(1.5, -0.08), q(1.5, 0.08), q(2.7, 0.62), q(2.9, 0.46), e, e, e, e);
      B.line.tri(q(2.25, 0.86), q(3.15, 0.14), q(3.7, 1.2), e, e, e);
    };
    return me;
  }
  function stations(a, b, step, more) {
    const n = Math.max(1, Math.ceil((b - a) / step)), S = (more || []).filter(function (v) { return v > a && v < b; });
    for (let i = 0; i <= n; i++) S.push(mix(a, b, i / n));
    S.sort(function (p, q) { return p - q; });
    return S.filter(function (v, i) { return !i || v - S[i - 1] > 1e-3; });
  }

  function layEnd(j, B) {
    const hw = j.hw, st = j.st, T = look(), wider = st.half >= hw.half;
    // over a deck that keeps its shoulders a wider piece may start anywhere;
    // a narrowing one only where the deck has been left bare for it
    const L = !wider && j.bare ? j.bare : clamp(j.len * 0.45, Math.min(8, j.len * 0.6), 45);
    const plan = endPlan({ L: L, over: st.track ? 1.5 : 3 + st.skirt, under: j.bare ? hw.trav : hw.half, hw: { half: hw.half, trav: hw.trav, lanes: hw.lanes, laneW: hw.laneW, mid: hw.mid },
      st: { half: st.half, lanes: st.lanes, laneW: st.laneW, mid: st.mid || 0, foot: st.foot, cross: st.cross } });
    // the middle: from the deck's line onto the street's, wherever that starts
    const back = [j.x - j.dx * L, j.z - j.dz * L], off = (st.x - j.x) * -j.dz + (st.z - j.z) * j.dx, hx = st.dx, hz = st.dz, S1 = [j.x - j.dz * off, j.z + j.dx * off];
    const mid = function (s) {
      if (s <= 0) return [back[0] + j.dx * s, back[1] + j.dz * s, j.dx, j.dz];
      if (s >= L) return [S1[0] + hx * (s - L), S1[1] + hz * (s - L), hx, hz];
      const t = s / L, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = 3 * t2 - 2 * t3, d = t3 - t2;
      const p = 6 * t2 - 6 * t, q = 3 * t2 - 4 * t + 1, r = 3 * t2 - 2 * t;
      const x = back[0] * a + j.dx * L * b + S1[0] * c + hx * L * d, z = back[1] * a + j.dz * L * b + S1[1] * c + hz * L * d;
      let dx = (back[0] - S1[0]) * p / L + j.dx * q + hx * r, dz = (back[1] - S1[1]) * p / L + j.dz * q + hz * r;
      const l = Math.hypot(dx, dz) || 1;
      return [x, z, dx / l, dz / l];
    };
    const at = function (s, lat) { const m = mid(s); return [m[0] - m[3] * lat, m[1] + m[2] * lat]; };
    // the deck's own top at both ends, then the street's
    const top = function (s) { const m = mid(s); return groundAt(m[0], m[1]); };
    const y0 = Math.max(top(0.5), j.rec.deckY), y1 = Math.max(top(L - 0.6), 0.05), end = L + plan.over;
    const street = function (lat) { const p = at(end, lat); return Math.max(groundAt(p[0], p[1]), st.y) + 0.006; };
    const yMid = street(0), yRim = street(st.half * 0.9);
    const y = function (s, lat) {
      const base = mix(y0, y1, clamp(s / L, 0, 1)) + mix(0.002, LIFT, clamp(s / 1.2, 0, 1));
      if (s <= L) return base;
      return mix(base, mix(yMid, yRim, Math.min(1, Math.abs(lat) / st.half)), smooth((s - L) / plan.over));
    };
    const K = Layer(B, at, y), noseY = 0.13;
    const tone = function (s, p) {
      const t = clamp(s / L + (noise(p[0] * 0.22, p[2] * 0.22) - 0.5) * 0.34 * Math.min(1, s / 6), 0, 1);
      return mix(1, st.painted ? 0.82 : T.tone, t) * (0.96 + 0.08 * noise(p[0] * 0.9, p[2] * 0.9));
    };
    // the travelled lanes keep the highway's wear as far as the joint
    const J = plan.joint, lane = [hw.mid, hw.laneW, hw.lanes, 0], span = Math.min(hw.trav, st.half);
    const shoulder = function (s) { return Math.max(0, plan.width(s) - plan.edge(s) - T.w / 2); };
    const gravel = function (s) { return plan.foot ? 3 * smooth((s - plan.Lt + 3) / 3) : 0; };       // no gravel beside a kerb
    const rows = stations(0, L, 1.5, [1.2, J, plan.Lt]);
    const drop = -Math.max(0.08, y0);
    const inner = function (s) { return [-1, -0.5, 0, 0.5, 1].map(function (k) { return [k * span, 0]; }); };
    K.sheet(rows.filter(function (s) { return s <= J + 1e-6; }), inner, tone, lane);
    K.sheet(rows.filter(function (s) { return s >= J - 1e-6; }), function (s) { const w = plan.width(s); return [-1, -0.5, 0, 0.5, 1].map(function (k) { return [k * span, w - Math.abs(k * span) + gravel(s)]; }); }, tone);
    for (const side of [-1, 1]) K.sheet(rows, function (s) {
      const w = Math.max(plan.width(s), span + 0.02), e = plan.edge(s), g = gravel(s), sh = shoulder(s) + (g ? -g : 0);
      return [[side * span, w - span + g, 0, sh], [side * mix(span, w, 0.5), (w - span) / 2 + g, 0, sh], [side * w, g, 0, sh], [side * (w + (g ? 0.02 : 0.7)), g ? g : -0.9, g ? 0 : drop, sh]];
    }, tone);
    // on over the street's first metres, a track's asphalt breaking off into it
    const on = stations(L, end, 0.7), fade = function (s) { return st.track ? mix(3, -1, (s - L) / plan.over) : FAR - 1; };
    K.sheet(on, function (s) { const w = st.half - 0.03; return [-1, -0.5, 0, 0.5, 1].map(function (k) { return [k * w, fade(s)]; }); }, tone);

    if (j.rec.spec.theme !== "asphalt") K.joint(0.1, hw.half - 0.3);
    K.joint(J, plan.width(J) - 0.35);
    if (!st.track) K.joint(end - 0.08, st.half - 0.3);
    // ---- lines
    const dbl = hw.median ? hw.mid - T.w / 2 : (CBZ.roadLook ? (CBZ.roadLook.gapDouble + T.w) / 2 : 0.2), stop = st.cross ? L - 3 : st.yellow ? end : L - 8;
    for (const side of [-1, 1]) {
      K.stripe(0, plan.Lt + (plan.foot ? plan.foot * 0.4 : st.cross ? L - plan.Lt - 3 : 0), function (s) { return side * plan.edge(s); }, T.w, T.white);
      K.stripe(0, stop, function (s) { return side * plan.mid(s, dbl, st.yellow || 0.12); }, T.w, T.yellow);
      for (let k = 1; k < Math.max(hw.lanes, st.lanes); k++) {
        const sp = plan.laneSpan(k); if (!sp) continue;
        for (let s = sp[0] + 1; s + T.dash <= sp[1]; s += T.cycle) K.stripe(s, s + T.dash, function (q) { return side * plan.lane(k, q); }, T.w, T.white, 1.5);
      }
    }
    // the lanes the street has not: whoever drives toward it is sent in
    for (let k = st.lanes; k < hw.lanes; k++) for (const s of [-16, 1.5]) if (L - s < j.len * 0.8) K.arrow(s, plan.lane(k, 0) + hw.laneW / 2, 1);
    if (st.cross) { const a = 0.35, b = plan.edge(L) - 0.3; K.stripe(L - 1.8, L - 1.35, function () { return (a + b) / 2; }, b - a, T.white); }
    // ---- pavement
    if (plan.foot) {
      const past = Math.min(st.skirt, plan.over), low = st.painted ? 0.02 : 0;
      const kerbRows = stations(plan.Lt, L + past, 1.5, [0.04, 0.15, 0.35, 0.7, 1.1, 1.6, 2.2, 3].map(function (v) { return plan.Lt + v; }).concat([L - 3, L - 2, L - 1, L]));
      const h = function (s) {
        const p = noseY * plan.kerb(s), w = plan.walkAt(Math.min(s, L));
        if (s <= L - 3) return p;
        // down (or up) onto the street's own pavement
        const q = at(end, 1 * (w[0] + 0.8)), own = st.painted ? y(s, 0) + low : Math.max(groundAt(q[0], q[1]), 0.18);
        return mix(p, own - y(s, w[0]), smooth((s - L + 3) / (3 + past)));
      };
      for (const side of [-1, 1]) K.pavement(kerbRows, side, function (s) { return plan.walkAt(Math.min(s, L)); }, h);
    }
    j.plan = plan;
  }

  function layTee(j, B) {
    const M = j.main, st = j.st, T = look();
    // the through road's normal, toward the street; the street's line on it
    let vx = -j.uz, vz = j.ux;
    if (vx * j.dx + vz * j.dz < 0) { vx = -vx; vz = -vz; }
    const run = vx * j.dx + vz * j.dz; if (run < 0.6) return;
    const sx = j.dx / run, sz = j.dz / run;                                 // one metre out is this far along the street
    const at = function (v, lat) { return [j.x + sx * v + j.ux * lat, j.z + sz * v + j.uz * lat]; };
    const from = M.open ? -0.6 : M.street ? M.half - 0.9 : M.trav - 0.55;
    const plan = teePlan({ h: st.half, R: j.R, from: from, line: M.trav + 0.15, to: M.half + (st.paved ? 7 : 5.5) });
    const E = plan.to, own = function (v, lat) { const p = at(v, lat); return groundAt(p[0], p[1]); };
    const y0 = Math.max(own(from, 0), 0.03), yE = [0, 0.5, 0.95].map(function (k) { return Math.max(own(E, k * st.half), st.y || 0) + 0.006; });
    const street = function (lat) { const k = Math.min(1, Math.abs(lat) / st.half); return k < 0.5 ? mix(yE[0], yE[1], k * 2) : mix(yE[1], yE[2], (k - 0.5) * 2); };
    const y = function (v, lat) { return mix(y0 + mix(0.002, LIFT, clamp((v - from) / 0.4, 0, 1)), street(lat), smooth((v - M.half - 0.2) / (E - M.half - 0.2))); };
    const K = Layer(B, at, y), kerbed = st.paved && st.foot > 0;
    const tone = function (v, p) {
      const t = clamp((v - M.half) / (E - M.half) + (noise(p[0] * 0.3, p[2] * 0.3) - 0.5) * 0.5, 0, 1);
      return mix(1, st.painted ? 0.82 : st.deck ? 1 : T.tone, t) * (0.95 + 0.10 * noise(p[0] * 0.9, p[2] * 0.9));
    };
    const breakUp = function (v) { return st.paved ? FAR - 1 : mix(3.4, -0.7, clamp((v - M.half) / (E - M.half), 0, 1)); };
    const edgeE = function (v) { return kerbed || v < M.half ? 3 : 0; };
    const rows = stations(from, E, 0.8, [from + 0.4, M.half, M.half + 0.4, plan.line, plan.end]);
    K.sheet(rows, function (v) {
      const w = plan.width(v), e = edgeE(v), b = breakUp(v), dn = kerbed || v < M.half ? 0 : -Math.min(0.09, y(v, w));
      const C = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map(function (k) { return [k * w, Math.min(b, w * (1 - Math.abs(k)) + e)]; });
      const lip = [w + (kerbed || v < M.half ? 0.02 : 0.6), kerbed || v < M.half ? Math.min(b, e) : -0.8, dn];
      return [[-lip[0], lip[1], lip[2]]].concat(C, [lip]);
    }, tone);
    if (st.paved) {
      K.joint(M.half + 0.5, plan.width(M.half + 0.5) - 0.25);
      if (!st.deck) K.joint(E - 0.08, st.half - 0.2);
      // whoever comes out keeps right: the bar is on his half
      const side = j.ux * vz - j.uz * vx > 0 ? 1 : -1;
      const b = st.half - (st.line || 0.45), a = st.mid || 0.3;
      const bar = Math.max(M.trav + 1.4, M.half - 1.2);
      if (st.half > 2.9) K.stripe(bar, bar + 0.45, function () { return side * (a + b) / 2; }, b - a, T.white, 0.5);
      if (st.yellow) for (const q of [-1, 1]) K.stripe(bar + 0.45, E, function (v) { return q * mix(0.10, st.yellow, smooth((v - bar) / (E - bar))); }, T.w, T.yellow, 1.2);
      // the edge line goes round the corner with the asphalt
      if (st.line) for (const q of [-1, 1]) K.stripe(plan.line + 0.12, E, function (v) { return q * (plan.width(v) - st.line + T.w / 2); }, T.w, T.white, 0.5);
    }
    if (kerbed) {
      const s0 = M.half + 0.45, r = 1.1, h = function (v) { return 0.13 * smooth((v - s0) / 1.6) * (1 - smooth((v - E + 2.4) / 2.4)) + 0.02; };
      const walk = function (v) {
        if (v < s0) return null;
        const i = plan.width(v), o = Math.max(st.half + st.foot, i + 0.9), x = v - s0, m = (i + o) / 2, c = (o - i) / 2 * (x < r ? Math.sqrt(Math.max(0, 1 - (1 - x / r) * (1 - x / r))) : 1);
        return [m - c, m + c];
      };
      const kr = stations(s0, E, 0.6, [0.03, 0.12, 0.3, 0.55].map(function (q) { return s0 + q; }));
      for (const q of [-1, 1]) K.pavement(kr, q, walk, h);
    }
    j.plan = plan;
  }

  function lay(joins, city) {
    const root = city && city.root, M = mats();
    if (!joins.length || !root || !M || !window.THREE) return;
    const B = NEW();
    for (const j of joins) { try { (j.kind === "end" ? layEnd : layTee)(j, B); } catch (e) { console.error("[road joins]", e); } }
    const L = CBZ.streetKit && CBZ.streetKit.look ? CBZ.streetKit.look(window.THREE) : null;
    for (const m of [B.road.mesh(M.road, "road joins"), B.line.mesh(M.line, "road join lines"), L && B.foot.mesh(L.footMat, "road join pavement"), L && B.kerb.mesh(L.kerbMat, "road join kerbs")]) if (m) root.add(m);
  }
  function reset(city) { list = []; cells = new Map(); floor = []; done = false; world = city || null; }
  function run(city) {
    world = city || world; done = true;
    if (CBZ.cityHighways) lay(find(false, world), world);
  }

  // Gang City: before the decks are drawn (97.5), and after
  if (CBZ.addLandmass) {
    CBZ.addLandmass(function (city) { reset(city); }, -999);
    CBZ.addLandmass(function (city) { world = city; tellTapers(); }, 97.4);
    CBZ.addLandmass(run, 97.6);
  }
  // the Frontier: its own list of builders (frontier/world.js), read when a world is made
  const F = CBZ.frontier;
  if (F && F.roads && F.finish) {
    const roads = F.roads, finish = F.finish;
    F.roads = function (A) { reset(A); return roads.apply(this, arguments); };
    F.finish = function (A) { const r = finish.apply(this, arguments); run(A); return r; };
  }
  // a town a phone builds when one comes near brings its own link, and the
  // network's road that ended there in nothing has a street to meet
  if (CBZ.buildHighway) {
    const build = CBZ.buildHighway;
    CBZ.buildHighway = function () {
      const rec = build.apply(this, arguments);
      if (done && rec && rec.built) lay(find(true, world), world);
      return rec;
    };
  }

  CBZ.roadJoins = { list: function () { return list; }, endPlan: endPlan, teePlan: teePlan, heightAt: floorAt };
})();

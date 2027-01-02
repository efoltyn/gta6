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
     MOUTH a deck ends on the side of another one, or of a street. Its record runs
           to the other's middle; its asphalt stops where the corners begin, and
           the one it meets leaves its shoulder out there (tees): lanes, dashes and
           middle line of the road that runs through go on as if nothing were there.
     TEE   a street or a track comes in from the side: the shoulder opens for it,
           and nothing inside the edge line is touched. Round corners and a stop
           bar where the side road has none of its own (a Frontier street has:
           frontier/land.js).

     BEND  two decks end on one corner, or one deck's path turns square: the road goes round it, lines, wheel
           paths, edge and all, and traffic with it.
     NODE  three roads end on one corner (a town's street may be the third):
           round corners, edge lines round them, a stop bar for whoever stops.

   The shapes are pure (CBZ.roadJoins.endPlan / teePlan: tools/road-joins-check.mjs).
   A deck asks here before it is laid (claim) and stops where the join begins, so
   the two never lie over each other. Only a town that a phone builds long after
   its highway gets the piece on top, 16 mm up like any resurfacing. What is
   drawn is the floor (a "Highway decks" provider: frontier/world.js keeps those
   by name). All joins of a world are four meshes; they wear the road's own
   materials at a depth step of their own, so no program is new.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const NODE_R = 12, LIFT = 0.016, LIP = 0.7, PAINT_UP = 0.012, NOSE_RISE = 2.2;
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
    const walk = foot ? Math.min(12, L * 0.3) : 0, Lt = L - walk;
    // (over a deck that is there already it can grow wider, not narrower)
    const W1 = Math.max(st.half, o.under || 0);
    const edge1 = st.edge || st.half - Math.min(0.45, st.half * 0.12);
    const t = function (s) { return smooth(s / Lt); };
    const laneAt = function (k, s) {
      return k < st.lanes ? mix(hw.mid + k * hw.laneW, st.mid + k * st.laneW, t(s)) : hw.mid + k * hw.laneW;
    };
    const P = {
      L: L, Lt: Lt, over: o.over, foot: foot ? Math.max(foot, W1 - st.half + 0.3) : 0,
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
        // (the kerb is the street's own line from the start; the nose is round behind it, out of the gravel)
        const x = 1 - Math.min(1, (s - Lt) / P.foot);
        return [st.half, st.half + P.foot * Math.sqrt(1 - x * x)];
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
      from: o.from, to: Math.max(o.to, end + 0.2), line: o.line, end: end,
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
  let list = [], done = false, world = null, _heads = null;

  function specOf(rec) {
    const S = rec.spec;
    return { half: S.half, trav: S.trav, lanes: S.lanesPerDir, laneW: S.laneW, median: S.median, mid: S.median ? S.medHalf : 0 };
  }
  // a deck's own grey, against the highway's (highways.js KIND)
  function greyOf(rec) {
    const S = rec.spec, LK = CBZ.roadLook;
    if (S.theme === "concrete") return 4.4;                                 // (the snow country's: off the pictures)
    return LK && S.lanesPerDir < 2 && S.route ? (LK.asphalt("country").tint & 255) / (LK.asphalt("highway").tint & 255) : 1;
  }
  function lengthOf(P) { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); return L; }
  // the roads that stand (one the streamer has freed is a record only, till its builder runs again)
  const freed = function (o) { return !!(CBZ.streamFreed && CBZ.streamFreed(o)); };
  function decks() { return ((CBZ.cityHighways && CBZ.cityHighways()) || []).filter(function (r) { return !freed(r.group); }); }
  function squares(S) {
    const P = S.path, out = [];
    if (!S.smooth && !S.isDirt) for (let i = 1; i + 1 < P.length; i++) {
      const ax = P[i].x - P[i - 1].x, az = P[i].z - P[i - 1].z, bx = P[i + 1].x - P[i].x, bz = P[i + 1].z - P[i].z, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      if (la > 30 && lb > 30 && Math.abs(ax * bx + az * bz) < 0.05 * la * lb) out.push(i);
    }
    return out;
  }
  // the ends of the decks: where, and which way out
  function deckEnds(recs) {
    const out = [];
    for (const rec of recs) {
      const S = rec.spec;
      if (!S || S.isDirt) continue;
      const P = S.path, n = P.length, len = lengthOf(P);
      for (const e of [0, 1]) {
        const a = e ? P[n - 1] : P[0], b = e ? P[n - 2] : P[1], l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
        const E = { rec: rec, end: e, x: a.x, z: a.z, dx: (a.x - b.x) / l, dz: (a.z - b.z) / l, len: len, busy: !!(e ? S.taperB || S.headB : S.taperA || S.headA) };
        trim(E);
        out.push(E);
      }
      // a path that turns square is two decks that end on that corner
      for (const i of squares(S)) for (const k of [i - 1, i + 1]) {
        const a = P[i], b = P[k], l = Math.hypot(a.x - b.x, a.z - b.z);
        out.push({ rec: rec, end: i + (k < i ? "-" : "+"), x: a.x, z: a.z, dx: (a.x - b.x) / l, dz: (a.z - b.z) / l, len: l, busy: false, corner: i, from: k });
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
        foot: cross ? 0 : G.FW, cross: cross, yellow: 0.1, y: 0.05, skirt: 1.7, kit: true };
    }
    return null;
  }
  function recordStreet(E, roads) {
    let best = null, cross = null;
    const hz = Math.abs(E.dx) > 0.9, s = (hz ? E.dx : E.dz) > 0 ? 1 : -1;
    if (!hz && Math.abs(E.dz) < 0.9) return null;
    for (const r of roads) {
      if (!r || r.len == null || r.elevated || r.chord || (r.district === "highway" && !r.standIn) || r.district === "arterial") continue;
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
    if (best.r.standIn) return comingTown(E, best.r, hz);
    const r = best.r, half = (r.w || 12) / 2, lanes = r.lanesPerDir || 1;
    return { x: hz ? E.x : r.x, z: hz ? r.z : E.z, dx: E.dx, dz: E.dz, half: half, lanes: lanes, laneW: Math.min(r.laneW || 3.6, half / lanes), track: !!r.track, yard: r.access === "service",      // (yard: a compound's own drive, on the forecourt that is paved up to the gate)
      foot: cross ? 0 : (r.footway || 0), cross: !!cross, yellow: r.track ? 0 : 0.1, kit: !!r.kit && !r.track, y: r.kit && !r.track ? 0.05 : 0.006, skirt: r.kit ? 1.7 : 0.6 };      // (a track is a skin over the land: the asphalt goes under it)
  }

  // a town a phone builds when somebody comes near: the Main Street it will have
  function comingTown(E, r, hz) {
    const TP = CBZ.townPlan;
    return { x: hz ? E.x : r.x, z: hz ? r.z : E.z, dx: E.dx, dz: E.dz, half: ((TP && TP.MAIN_W) || 12.6) / 2, lanes: 1, laneW: 3.6, foot: 2.4, cross: false, yellow: 0.1, y: 0.05, skirt: 1.7, kit: true };
  }

  const PAVED = /^(avenue|slum|setts|tarmac|country)$/;
  // the drawn streets of the Frontier's towns, by their ends
  function frontierHeads() {
    if (_heads) return _heads;
    const F = CBZ.frontier, out = _heads = [];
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
          foot: kind === "avenue" || kind === "slum" ? 3.1 : 0, yellow: kind === "avenue" && q.l.half > 4 ? 0.1 : 0, name: q.l.name, y: 0, skirt: 0.4, painted: true });
      }
    });
    return out;
  }

  // does this join take the end of that deck, and how much of it
  function cutOf(j, rec, end) { return (j.cuts || []).find(function (c) { return c.rec === rec && c.end === end; }) || null; }

  /* A DECK THAT ENDS ON THE SIDE OF ANOTHER ROAD. Its path goes on to the other's middle,
     for the traffic's sake, and its asphalt went with it: shoulder, gravel, rumble strip and
     yellow line lay across the lanes of the road that runs through. L metres of it are the
     mouth's (layMouth). null: no such end, or an interchange's, or too short for corners.
     Both roads ask (claim, tees), so what was found is kept. */
  let mouths = [];
  const MOUTH_R = 7;
  function mouthOf(E, all, city) {
    const was = mouths.find(function (j) { return cutOf(j, E.rec, E.end); });
    if (was) return was;
    const S = E.rec.spec;
    if (S.median) return null;
    const side = besideDeck(E, all);
    let main = null, x, z, ux, uz;
    if (side) {
      if (nearCut(E.rec, E) || nearCut(side.rec, E)) return null;
      main = { rec: side.rec, trav: side.rec.spec.trav, half: side.rec.half, tone: greyOf(side.rec) };
      x = side.x; z = side.z; ux = side.ux; uz = side.uz;
    } else {
      const st = streetAt(E, city, frontierHeads()), r = st && st.side;
      if (!r) return null;
      const hz = !r.vertical, half = (r.w || 12) / 2;
      main = { street: true, kit: !!r.kit && !r.track, trav: half - 0.4, half: half, tone: 1 };
      x = hz ? E.x : r.x; z = hz ? r.z : E.z; ux = hz ? 1 : 0; uz = hz ? 0 : 1;
    }
    // out along the road that ends; the through road's normal on that side
    const dx = -E.dx, dz = -E.dz, k = -uz * dx + ux * dz < 0 ? -1 : 1, nx = -uz * k, nz = ux * k, run = nx * dx + nz * dz;
    if (run < 0.6) return null;
    const vE = (E.x - x) * nx + (E.z - z) * nz, room = lengthOf(S.path) * 0.5;
    const R = MOUTH_R - Math.max(0, (main.half + MOUTH_R - vE) / run - room) * run;
    if (R < 2.5) return null;
    const Rs = (side ? rounds(side, S.half) : [R, R]).map(function (q) { return Math.min(q, R); });
    const deep = main.half + Math.max(Rs[0], Rs[1]), L = (deep - vE) / run;
    const j = { kind: "tee", own: true, mouth: true, x: E.x - dx * vE / run, z: E.z - dz * vE / run, ux: ux, uz: uz, dx: dx, dz: dz, nx: nx, nz: nz, lean: (dx * ux + dz * uz) / run, main: main, deep: deep, R: Rs,
      st: { rec: E.rec, half: S.half, trav: S.trav, lanes: S.lanesPerDir, laneW: S.laneW, tone: greyOf(E.rec) },
      rec: E.rec, roads: side ? [E.rec, side.rec] : [E.rec], cuts: [{ rec: E.rec, end: E.end, L: L }] };
    mouths.push(j);
    return j;
  }
  /* The mouths on the side of a deck about to be laid (highways.js buildDeck): where, which way
     out, and how far each opens to either side ([against u, along u]). It lays no shoulder there. */
  function tees(rec, city) {
    const all = decks(), out = [];
    if (rec.spec.isDirt) return out;
    for (const E of deckEnds(all)) {
      if (E.busy || E.corner != null || E.rec === rec) continue;
      let j = mouths.find(function (m) { return cutOf(m, E.rec, E.end); });
      if (!j) {
        const side = besideDeck(E, all);
        if (!side || side.rec !== rec) continue;
        // (one that was laid before without a mouth keeps what it has)
        if (E.rec.built && E.rec.townEnds || list.some(function (o) { return cutOf(o, E.rec, E.end); })) continue;
        const st = streetAt(E, city || world, frontierHeads());
        if (st && !st.side || cornerJoin(E, all, frontierHeads())) continue;
        j = mouthOf(E, all, city || world);
      }
      if (j && j.main.rec === rec && out.indexOf(j) < 0) out.push(j);
    }
    return out.map(function (j) { const u = j.lean * j.main.half; return { join: j, x: j.x + j.ux * u, z: j.z + j.uz * u, nx: j.nx, nz: j.nz, ux: j.ux, uz: j.uz, w: [j.st.half + j.R[0], j.st.half + j.R[1]] }; });
  }
  /* DECKS THAT END ON ONE CORNER. arms: each with its way out from the corner O and how
     far its deck's end lies past it. null: E's end is no such corner. */
  function cornerOf(E, all) {
    const arms = [{ rec: E.rec, end: E.end, dx: -E.dx, dz: -E.dz, past: 0, half: E.rec.half, E: E }];
    let O = null; const taken = [];
    for (const F of deckEnds(all)) {
      if (F.rec === E.rec && F.end === E.end) continue;
      if (F.busy) { taken.push(F); continue; }
      const dot = E.dx * F.dx + E.dz * F.dz, vx = F.x - E.x, vz = F.z - E.z;
      if (Math.abs(dot) < 0.05) {
        const u = vx * E.dx + vz * E.dz, w = -(vx * F.dx + vz * F.dz);
        if (Math.abs(u) > F.rec.half + 2 || Math.abs(w) > E.rec.half + 2) continue;
        O = O || [E.x + E.dx * u, E.z + E.dz * u];
      } else if (dot > -0.95 || Math.hypot(vx, vz) > 4) continue;
      arms.push({ rec: F.rec, end: F.end, dx: -F.dx, dz: -F.dz, half: F.rec.half, E: F });
    }
    if (!O || arms.length > 3 || arms.some(function (a) { return a.rec.built && a.rec.townEnds; })) return null;
    // (one that goes on narrower from there has a taper of its own)
    if (taken.some(function (F) { return Math.hypot(F.x - O[0], F.z - O[1]) < E.rec.half + F.rec.half; })) return null;
    // (a deck that runs through: that is a crossing, highways.js has it)
    for (const rec of all) {
      const P = rec.spec && rec.spec.path;
      if (!P || arms.some(function (a) { return a.rec === rec; })) continue;
      for (let i = 0; i + 1 < P.length; i++) if (segDist(O[0], O[1], P[i], P[i + 1]) < rec.half + 2) return null;
    }
    for (const a of arms) {
      a.past = (a.E.x - O[0]) * -a.dx + (a.E.z - O[1]) * -a.dz;
      // how far out the arm is its own: to its first bend, to the next road across it
      const F = a.E, P = a.rec.spec.path, i0 = F.corner != null ? F.corner : a.end ? P.length - 1 : 0, step = F.corner != null ? F.from - F.corner : a.end ? -1 : 1, p = P[i0];
      let free = 0;
      for (let i = i0 + step; i >= 0 && i < P.length; i += step) {
        const q = P[i], l = Math.hypot(q.x - p.x, q.z - p.z);
        if (l > 1 && ((q.x - p.x) * a.dx + (q.z - p.z) * a.dz) / l < 0.9999) break;
        free = l;
      }
      free = (free - a.past) * 0.48;
      for (const rec of all) {
        const Q = rec.spec && rec.spec.path;
        if (!Q || arms.some(function (b) { return b.rec === rec; })) continue;
        for (let i = 0; i + 1 < Q.length; i++) {
          const S = [Q[i], Q[i + 1]].map(function (q) { return [(q.x - O[0]) * a.dx + (q.z - O[1]) * a.dz, (q.x - O[0]) * -a.dz + (q.z - O[1]) * a.dx]; });
          const near = S[0][1] * S[1][1] < 0 ? 0 : Math.min(Math.abs(S[0][1]), Math.abs(S[1][1])), s = Math.min(S[0][0], S[1][0]);
          if (near < a.half + 2 && s > 0) free = Math.min(free, s - rec.half - 1);
        }
      }
      a.free = free;
    }
    return { x: O[0], z: O[1], arms: arms };
  }
  function segDist(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
  }
  /* A SHORT WIDE DECK LAID OVER THE END OF A LONG NARROW ONE (a fort's gate road): the narrow
     one stops short of it and widens into it. */
  let _laps = -1;
  function laps(all) {
    if (_laps === all.length) return; _laps = all.length;
    const ends = deckEnds(all).filter(function (e) { return !e.busy && e.corner == null; });
    for (const N of ends) for (const W of ends) {
      const P = W.rec.spec.path;
      if (N.rec === W.rec || N.dx * W.dx + N.dz * W.dz < 0.99 || Math.hypot(N.x - W.x, N.z - W.z) > 4 || W.rec.half <= N.rec.half + 0.5 || P.length !== 2 || N.len < W.len + 60) continue;
      if (N.rec.built && N.rec.townEnds) continue;
      const wide = { rec: W.rec, end: 1 - W.end, dx: W.dx, dz: W.dz, half: W.rec.half, L: 0 }, L = 36, thin = { rec: N.rec, end: N.end, dx: -W.dx, dz: -W.dz, half: N.rec.half, L: W.len + L };
      add({ kind: "bend", straight: L, x: W.x - W.dx * W.len, z: W.z - W.dz * W.len, dx: -W.dx, dz: -W.dz, hw: specOf(W.rec), rec: W.rec, end: wide.end, own: true, a: wide, b: thin, cuts: [wide, thin] });
    }
  }
  function cornerJoin(E, all, heads) {
    const C = cornerOf(E, all); if (!C) return null;
    const A = C.arms, H = A[0].half;
    const street = heads.find(function (h) { return Math.hypot(h.x - C.x, h.z - C.z) < H + 7 && A.every(function (a) { return a.dx * h.dx + a.dz * h.dz < 0.5; }); });
    if (A.length === 2 && !street) {
      if (Math.abs(A[0].dx * A[1].dx + A[0].dz * A[1].dz) > 0.05) return null;
      if (A[1].rec.spec.lanesPerDir > A[0].rec.spec.lanesPerDir || (A[1].rec.spec.lanesPerDir === A[0].rec.spec.lanesPerDir && A[1].half > A[0].half)) A.reverse();
      const a = A[0], b = A[1], R = a.half + 14, ra = Math.min(R, a.free), rb = Math.min(R, b.free);
      if (Math.min(ra, rb) < 12) return null;
      const lead = a.rec.spec.lanesPerDir > b.rec.spec.lanesPerDir ? clamp(a.free - ra, 0, 40) : 0;
      a.L = ra + lead + a.past; b.L = rb + b.past;
      return { kind: "bend", x: C.x, z: C.z, dx: -a.dx, dz: -a.dz, hw: specOf(a.rec), rec: a.rec, end: a.end, own: true, a: a, b: b, ra: ra, rb: rb, lead: lead, cuts: A };
    }
    if (A.length + (street ? 1 : 0) !== 3 || A.some(function (a) { return Math.abs(a.half - H) > 0.1 || a.rec.spec.median || a.rec.spec.lanesPerDir !== A[0].rec.spec.lanesPerDir; })) return null;
    const D = H + NODE_R + 0.5;
    if (A.some(function (a) { return a.free < D; })) return null;
    for (const a of A) a.L = D + a.past;
    return { kind: "node", x: C.x, z: C.z, dx: A[0].dx, dz: A[0].dz, hw: specOf(A[0].rec), rec: A[0].rec, end: A[0].end, own: true, arms: A, street: street || null, D: D, cuts: A };
  }

  function add(j) {
    // (two streets may leave one place on opposite sides)
    for (const o of list) if (Math.hypot(o.x - j.x, o.z - j.z) < 9 && !(o.kind === "node" && j.kind === "tee") && (o.kind !== j.kind || o.dx * j.dx + o.dz * j.dz > -0.5)) return null;
    list.push(j); return j;
  }
  // the street a deck's end runs into, or { side: the one it ends on }
  function streetAt(E, city, heads) {
    const S = specOf(E.rec), roads = (city && city.roads) || [];
    let st = kitStreet(E);
    if (!st) for (const h of heads) {
      const u = (h.x - E.x) * E.dx + (h.z - E.z) * E.dz, v = (h.x - E.x) * -E.dz + (h.z - E.z) * E.dx;
      if (h.dx * E.dx + h.dz * E.dz > 0.9 && Math.abs(u) < 6 && Math.abs(v) < 5) st = h;
    }
    if (!st) st = recordStreet(E, roads);
    // a freeway at the edge of a town does not squeeze into the lane across the
    // way: it keeps its lanes as far as the street that crosses there
    if (st && st.cross && S.trav > st.half + 1) st = Object.assign({}, st, { half: S.trav + 0.45, lanes: S.lanes, laneW: S.laneW, mid: S.mid, x: E.x, z: E.z, yellow: S.median ? S.mid - 0.05 : 0.1, skirt: -2 });
    return st;
  }
  // a join ends before the next side street's mouth begins
  function clearOf(E, L, city) {
    const H = E.rec.half, take = function (x, z, half) {
      const s = (E.x - x) * E.dx + (E.z - z) * E.dz, v = Math.abs((x - E.x) * -E.dz + (z - E.z) * E.dx);
      if (v < H + 7 && s - half - 7 > 15) L = Math.min(L, s - half - 7);
    };
    for (const h of frontierHeads()) take(h.x, h.z, h.half);
    for (const r of (city && city.roads) || []) {
      if (!r || !(r.len > 0) || r.elevated || r.chord || !!r.vertical === (Math.abs(E.dz) > 0.5)) continue;
      const t = r.vertical ? clamp(E.z, r.z - r.len / 2, r.z + r.len / 2) : clamp(E.x, r.x - r.len / 2, r.x + r.len / 2);
      take(r.vertical ? r.x : t, r.vertical ? t : r.z, (r.w || 12) / 2);
    }
    return L;
  }
  /* A DECK ABOUT TO BE LAID (highways.js townEnds, asked more than once): does its end
     become a street? Then { L } metres of it are this file's. */
  function claim(rec, e, city) {
    const all = decks();
    laps(all);
    for (const j of list) { const c = cutOf(j, rec, e.end); if (c) return j.own ? c : null; }
    if (rec.built && rec.townEnds) return null;
    const E = Object.assign({ rec: rec, len: e.L }, e), corner = cornerJoin(E, all, frontierHeads());
    if (corner) return add(corner) ? cutOf(corner, rec, e.end) : null;
    if (e.corner != null) return null;
    const st = streetAt(E, city || world, frontierHeads());
    if (!st || st.side) {
      const j = mouthOf(E, all, city || world); if (!j) return null;
      // (two decks laid over each other end there: one mouth, and neither goes into the lanes)
      if (list.indexOf(j) < 0 && !add(j) && !list.some(function (o) { return o.mouth && o.main.rec === j.main.rec && Math.hypot(o.x - j.x, o.z - j.z) < 2 && o.dx * j.dx + o.dz * j.dz > 0.9 && o.st.half >= j.st.half - 0.5; })) return null;
      return cutOf(j, rec, e.end);
    }
    if (e.L < 4) return null;
    const L = clearOf(E, e.L, city || world), cut = { rec: rec, end: e.end, L: L };
    return add({ kind: "end", x: E.x, z: E.z, dx: E.dx, dz: E.dz, hw: specOf(rec), st: st, rec: rec, L: L, end: e.end, own: true, cuts: [cut] }) ? cut : null;
  }
  // the square corners of a deck about to be laid that become bends: { x, z, a, b }, metres before and after
  function corners(rec, city) {
    const out = [], E = deckEnds([rec]).filter(function (e) { return e.corner != null; });
    for (let i = 0; i < E.length; i += 2) {
      const a = claim(rec, E[i], city), b = a && claim(rec, E[i + 1], city);
      if (a && b) out.push({ x: E[i].x, z: E[i].z, a: a.L, b: b.L });
    }
    return out;
  }
  // will this end get a mouth onto the side of another road (find, below)? Then the deck runs up to it as it is
  function mouth(rec, e, city) {
    const E = Object.assign({ rec: rec, len: e.L }, e), side = besideDeck(E, decks());
    // (a wide road gets no mouth laid, but one that stops at the other's edge keeps its own lanes up to it: "lanes")
    if (side) return !nearCut(rec, E) && !nearCut(side.rec, E) && (rec.spec.lanesPerDir < 2 || (Math.hypot(E.x - side.x, E.z - side.z) > side.rec.half - 3 && "lanes"));
    const st = streetAt(E, city || world, frontierHeads());
    return !!(st && st.side);
  }
  /* Is this crossing of two records only a road that goes round a corner? (roadrules.js: a
     bend has no crossings, no stop bars, nobody to give way to.) */
  function isBend(x, z) {
    const all = decks(), near = function (p) { return Math.hypot(p.x - x, p.z - z) < 6; };
    for (const j of list) if (near(j)) { if (j.kind === "bend") return true; if (j.kind === "node") return false; }
    for (const rec of all) for (const i of squares(rec.spec)) if (near(rec.spec.path[i])) {
      return !all.some(function (o) { const P = o.spec.path; return o !== rec && P.some(function (p, k) { return k && segDist(x, z, P[k - 1], p) < o.half + 1; }); });
    }
    return false;
  }
  // ... or a corner of decks at all: whatever number of roads meets there, its lines and edges are drawn here (props.js)
  function drawn(x, z) {
    const near = function (p) { return Math.hypot(p.x - x, p.z - z) < 6; };
    return list.some(function (j) { return (j.kind === "bend" || j.kind === "node") && near(j); })
      || decks().some(function (rec) { return squares(rec.spec).some(function (i) { return near(rec.spec.path[i]); }); });
  }
  // how round a mouth may be to either side: it leaves the deck's own joins alone
  function rounds(side, half) {
    const R = [7, 7];
    for (const j of list) for (const c of j.cuts || []) {
      if (c.rec !== side.rec || !c.L || j.mouth) continue;
      const m = j.kind === "end" ? -c.L : c.L - c.past, dx = j.kind === "end" ? j.dx : c.dx, dz = j.kind === "end" ? j.dz : c.dz, x = j.x + dx * m - side.x, z = j.z + dz * m - side.z;
      const s = x * side.ux + z * side.uz;
      if (Math.abs(x * -side.uz + z * side.ux) > 3) continue;
      const k = s < 0 ? 0 : 1; R[k] = clamp(Math.abs(s) - half - 0.1, 1, R[k]);
    }
    return R;
  }
  function find(late, city) {
    const all = decks(), F = CBZ.frontier;
    const put = function (j) { add(j); };
    const heads = frontierHeads(), ends = deckEnds(all).sort(function (a, b) { return b.rec.half - a.rec.half; });      // (of two decks laid over each other the wide one shows)

    for (const E of ends) {
      if (E.busy || E.corner != null || list.some(function (j) { return cutOf(j, E.rec, E.end); })) continue;
      const S = specOf(E.rec), st = streetAt(E, city, heads);
      if (st && !st.side) { put({ kind: "end", x: E.x, z: E.z, dx: E.dx, dz: E.dz, hw: S, st: st, rec: E.rec, L: Math.min(45, E.len * 0.45), end: E.end, cuts: [{ rec: E.rec, end: E.end, L: 0 }] }); continue; }
      // onto the side of another deck, or of a street that runs past
      const side = besideDeck(E, all);
      if (side) {
        if (S.lanes < 2 && !nearCut(E.rec, E) && !nearCut(side.rec, E)) put({ kind: "tee", roads: [E.rec, side.rec], x: side.x, z: side.z, ux: side.ux, uz: side.uz, dx: -E.dx, dz: -E.dz,
          main: { trav: side.rec.spec.trav, half: side.rec.half, tone: greyOf(side.rec) }, st: { half: S.half, foot: 0, yellow: 0.1, paved: true, line: S.half - S.trav, deck: true, tone: greyOf(E.rec) }, R: 7, rounds: rounds(side, S.half) });
      } else if (st && st.side) {
        const r = st.side, hz = !r.vertical, half = (r.w || 12) / 2;
        put({ kind: "tee", roads: [E.rec], x: hz ? E.x : r.x, z: hz ? r.z : E.z, ux: hz ? 1 : 0, uz: hz ? 0 : 1, dx: -E.dx, dz: -E.dz,
          main: { trav: half - 0.4, half: half, street: true, kit: !!r.kit && !r.track, ends: Math.abs(hz ? E.z - r.z : E.x - r.x) }, st: { half: S.half, foot: 0, yellow: S.median ? 0 : 0.1, paved: true, line: S.half - S.trav, deck: true, mid: S.mid, tone: greyOf(E.rec) }, R: 7 });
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
      const k = best.off / best.out, node = list.some(function (o) { return o.kind === "node" && o.street === h; });
      put({ kind: "tee", x: h.x - h.dx * k, z: h.z - h.dz * k, ux: best.ax ? 0 : 1, uz: best.ax ? 1 : 0, dx: h.dx, dz: h.dz,
        main: { trav: 7.2, half: 10.2, open: best.corner && !node, node: node, tone: 1 }, st: h, R: h.foot ? 5 : 3.4, name: h.name });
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
      put({ kind: "tee", x: e.x - e.dirX * S.half, z: e.z - e.dirZ * S.half, ux: e.dirZ, uz: e.dirX, dx: e.dirX, dz: e.dirZ, main: { trav: S.trav, half: S.half, tone: greyOf(e.rec) },
        st: { half: e.halfW, foot: 0, yellow: 0, paved: !r.track, y: 0.006 }, R: r.track ? 4.5 : 6 });
    }
  }
  function besideDeck(E, all) {
    for (const rec of all) {
      const S = rec.spec;
      if (rec === E.rec || !S || S.isDirt) continue;
      for (let i = 0; i + 1 < S.path.length; i++) {
        const a = S.path[i], b = S.path[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
        if (l < 30) continue;
        const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, t = (E.x - a.x) * ux + (E.z - a.z) * uz, off = Math.abs((E.x - a.x) * -uz + (E.z - a.z) * ux);
        if (t < E.rec.half + 7 || t > l - E.rec.half - 7 || off > S.half + 1.5 || Math.abs(ux * E.dx + uz * E.dz) > 0.4) continue;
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
    const E = deckEnds((CBZ.cityHighways() || []).filter(function (r) { return !r.built; })).filter(function (e) { return e.corner == null; });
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
  let cells = new Map(), TRI = new Float32Array(9216), floors = 0;      // (TRI: nine numbers a triangle, its three corners, to half a millimetre; floors: how many)
  const cellKey = function (i, j) { return (i + 4096) * 8192 + j + 4096; };
  function floorTri(a, b, c) {
    // (asked of the corners as they are kept: a sliver that rounding flattens would divide by nought in floorAt)
    const f = Math.fround, d = (f(b[2]) - f(c[2])) * (f(a[0]) - f(c[0])) + (f(c[0]) - f(b[0])) * (f(a[2]) - f(c[2]));
    if (Math.abs(d) < 1e-7) return;
    const id = floors++, o = id * 9;
    if (o + 9 > TRI.length) { const n = new Float32Array(Math.max(9216, TRI.length * 2)); n.set(TRI); TRI = n; }
    for (let k = 0; k < 3; k++) { TRI[o + k] = a[k]; TRI[o + 3 + k] = b[k]; TRI[o + 6 + k] = c[k]; }
    const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / CELL);
    const z0 = Math.floor(Math.min(a[2], b[2], c[2]) / CELL), z1 = Math.floor(Math.max(a[2], b[2], c[2]) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = cellKey(i, j), q = cells.get(k); if (q) q.push(id); else cells.set(k, [id]); }
  }
  function drop(j) {
    if (!j.floor) return;
    const gone = function (id) { return id >= j.floor[0] && id < j.floor[1]; };
    cells.forEach(function (q, k) { if (q.some(gone)) cells.set(k, q.filter(function (id) { return !gone(id); })); });
    j.floor = null;
  }
  function floorAt(x, z) {
    const q = cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    let best = null;
    if (q) for (let i = 0; i < q.length; i++) {
      const o = q[i] * 9, cx = TRI[o + 6], cz = TRI[o + 8], d = (TRI[o + 5] - cz) * (TRI[o] - cx) + (cx - TRI[o + 3]) * (TRI[o + 2] - cz);
      const u = ((TRI[o + 5] - cz) * (x - cx) + (cx - TRI[o + 3]) * (z - cz)) / d, v = ((cz - TRI[o + 2]) * (x - cx) + (TRI[o] - cx) * (z - cz)) / d, w = 1 - u - v;
      if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
      const y = TRI[o + 1] * u + TRI[o + 4] * v + TRI[o + 7] * w;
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
    g.setAttribute("normal", small(Int8Array, this.n, 127)); 
    // (a town's asphalt takes the sky and is lighter than white times ours: floats)
    A("color", this.c, 3);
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
    return { yellow: rgb(p.yellow), white: rgb(p.white), worn: rgb(p.white, 0.75), tar: [0.012, 0.012, 0.013], w: LK ? LK.line : 0.10, dash: LK ? LK.dash : 3, cycle: LK ? LK.cycle : 12 };
  }
  function groundAt(x, z) {
    const F = CBZ.frontier;
    let y = CBZ.cityGroundHeightAt ? CBZ.cityGroundHeightAt(x, z) || 0 : 0;
    const SK = CBZ.streetKit;
    if (SK && SK.heightAt) y = Math.max(y, SK.heightAt(x, z) || 0);
    if (F && F.on && F.streetAt) y = Math.max(y, F.streetAt(x, z));
    return y;
  }
  /* HOW LIGHT A PLAIN PIECE MUST BE to lie beside a lane that tyres have worn
     (WORN), and beside each kind of street: read off the pictures, because a
     town's asphalt is another material (it mirrors the sky, this does not). */
  const WORN = 0.76;
  function streetTone(st, x, z) {
    const F = CBZ.frontier, P = F && F.on && F.places && F.places[0];
    if (!P) return st.kit ? (st.foot ? 1.35 : 1.1) : 0.8;
    if (!st.painted) return WORN;
    // (the Frontier's sun bleaches its decks away from the capital: far_roads.js roadSun)
    const t = clamp((Math.hypot(x - P[1], z - P[2]) - 190) / 240, 0, 1);
    return 0.68 / mix(1, 1.25, t * t * (3 - 2 * t));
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
          return { p: p, e: { c: Array.isArray(k) ? k : [k, k, k], s: [sec, s, laneOf ? 1e4 : FAR - (c[3] || 0) - 0.12, 0] }, skin: c[4] || c[1] >= -0.05 };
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
    const hw = j.hw, S = j.rec.spec, T = look(), own = j.own, bend = j.kind === "bend", B2 = bend ? specOf(j.b.rec) : null;
    const st = bend ? { half: B2.half, edge: B2.trav + 0.05, lanes: B2.lanes, laneW: B2.laneW, mid: B2.mid, foot: 0, yellow: B2.median ? B2.mid - T.w / 2 : 0.1, skirt: 0, y: 0, deck: true } : j.st;
    const curve = bend ? bendLine(j) : null, L = bend ? curve.L : j.L;
    const plan = endPlan({ L: L, over: bend || st.yard ? 0 : st.track ? 1.5 : 3 + st.skirt, under: own ? 0 : hw.half, hw: hw,
      st: { half: st.half, edge: st.edge, lanes: st.lanes, laneW: st.laneW, mid: st.mid || 0, foot: st.foot, cross: st.cross } });
    // the middle: from the deck's line onto the street's, wherever that starts
    const back = [j.x - j.dx * L, j.z - j.dz * L], off = bend ? 0 : (st.x - j.x) * -j.dz + (st.z - j.z) * j.dx, hx = st.dx, hz = st.dz, S1 = [j.x - j.dz * off, j.z + j.dx * off];
    const mid = bend ? curve.at : function (s) {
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
    // the height the deck has, or would have, there; then the street's
    const SN = j.rec.stations, total = SN && SN.length ? SN[SN.length - 1].s : 0;
    const deck = function (s, lat) {
      const p = at(s, lat);
      if (bend && !S.heightAt) return mix(S.deckY, j.b.rec.spec.deckY, smooth(s / L));
      if (!bend && j.rec.yAt && total) return j.rec.yAt({ x: p[0], z: p[1], nx: 0, nz: 0, e: 0, s: j.end ? total - L + s : L - s }, 0);
      return (S.heightAt ? S.heightAt(p[0], p[1]) : 0) + S.deckY;
    };
    const end = L + plan.over, street = function (lat) { const p = at(end, lat); return Math.max(groundAt(p[0], p[1]), st.y) + 0.006; };
    const yMid = street(0), yRim = street(st.half * 0.9);
    const y = function (s, lat) {
      const base = deck(Math.min(s, L), lat) + (own ? 0.003 : mix(0.002, LIFT, clamp(s / 1.2, 0, 1)));
      if (s <= L || bend) return base;
      return mix(base, mix(yMid, yRim, Math.min(1, Math.abs(lat) / st.half)), smooth((s - L) / plan.over));
    };
    const K = Layer(B, at, y), noseY = 0.13;
    // from the highway's grey to the street's over the whole length
    const to = bend ? greyOf(j.b.rec) : streetTone(st, j.x, j.z) / WORN, grey = greyOf(j.rec);
    const age = function (s, p) {
      const t = clamp(s / L + (noise(p[0] * 0.22, p[2] * 0.22) - 0.5) * 0.3 * Math.min(1, s / 6, Math.max(0, L - s) / 6), 0, 1);
      return grey * Math.pow(to / grey, t * t * (3 - 2 * t));               // (by ratio: snow-white concrete goes down to asphalt evenly)
    };
    const plain = function (s, p) { return age(s, p) * WORN * (0.97 + 0.06 * noise(p[0] * 0.9, p[2] * 0.9)); };
    // the shoulder's asphalt nobody drove on, as far as there is one
    const rim = bend ? age : function (s, p) { return mix(age(s, p), plain(s, p), smooth(s / plan.Lt)); };
    // the wheel paths run on to the one joint there is, at the street's end
    const lane = [hw.mid, hw.laneW, hw.lanes, 0], K5 = [-1, -0.5, 0, 0.5, 1];
    const gravel = function (s) { return plan.foot ? 3 * smooth((s - plan.Lt) / 3) : 0; };       // no gravel beside a kerb
    const first = own ? -0.2 : 0, half = L / 2, rows = stations(first, L + (bend ? 0.2 : 0), bend ? 1 : 1.5, [0, 1.2, half, plan.Lt, L]);
    const paths = function (s) { const e = plan.edge(s); return K5.map(function (k) { return [k * e, 0]; }); };
    if (bend) { K.sheet(rows.filter(function (s) { return s <= half + 1e-6; }), paths, age, lane); K.sheet(rows.filter(function (s) { return s >= half - 1e-6; }), paths, age, [B2.mid, B2.laneW, B2.lanes, 0]); }
    else K.sheet(rows, paths, age, lane);
    for (const side of [-1, 1]) K.sheet(rows, function (s) {
      const w = plan.width(s), e = plan.edge(s), g = gravel(s), sh = w - e - T.w / 2 - g, p = at(s, side * (w + LIP));
      return [[side * e, w - e + g, 0, sh], [side * mix(e, w, 0.5), (w - e) / 2 + g, 0, sh], [side * w, g, 0, sh], [side * (w + LIP), g - 0.9, (S.heightAt ? S.heightAt(p[0], p[1]) : 0) - 0.02 - y(s, side * (w + LIP)), sh, true]];
    }, rim);
    // on over the street's first metres, a track's asphalt breaking off into it
    const on = stations(L, end, 0.7), fade = function (s) { return st.track ? mix(3, -1, (s - L) / plan.over) : FAR - 1; };
    if (!bend) K.sheet(on, function (s) { const w = st.half - 0.03; return K5.map(function (k) { return [k * w, fade(s)]; }); }, st.track ? plain : age, st.track ? null : lane);
    if (!st.track && !bend) K.joint(end - 0.08, st.half - 0.3);
    // ---- lines (from a little before: the deck's own stop on a two metre step)
    const dbl = hw.median ? hw.mid - T.w / 2 : (CBZ.roadLook ? (CBZ.roadLook.gapDouble + T.w) / 2 : 0.1), stop = bend ? L + 2.2 : st.cross ? L - 3 : st.yellow ? end : L - 8, step = bend ? 1 : 2;
    for (const side of [-1, 1]) {
      K.stripe(-2.2, bend ? L + 2.2 : plan.foot ? plan.Lt + 1 : st.cross ? L - 3 : plan.Lt, function (s) { return side * plan.edge(s); }, T.w, T.white, step);
      K.stripe(-2.2, stop, function (s) { return side * plan.mid(s, dbl, st.yellow || 0.1); }, T.w, T.yellow, step);
      for (let k = 1; k < Math.max(hw.lanes, st.lanes); k++) {
        const sp = plan.laneSpan(k); if (!sp) continue;
        for (let s = sp[0] + 1; s + T.dash <= sp[1]; s += T.cycle) K.stripe(s, s + T.dash, function (q) { return side * plan.lane(k, q); }, T.w, T.white, 1.5);
      }
    }
    // the lanes the street has not: whoever drives toward it is sent in
    if (!bend) for (let k = st.lanes; k < hw.lanes; k++) for (const s of [-16, 1.5]) if (L > 8) K.arrow(s, plan.lane(k, 0) + hw.laneW / 2, 1);
    if (st.cross) { const a = 0.35, b = plan.edge(L) - 0.3; K.stripe(L - 1.8, L - 1.35, function () { return (a + b) / 2; }, b - a, T.white); }
    // ---- pavement
    if (plan.foot) {
      const past = Math.min(st.skirt, plan.over), low = st.painted ? 0.02 : 0;
      const kerbRows = stations(plan.Lt, L + past, 1.5, [0.03, 0.1, 0.25, 0.5, 0.9, 1.4, 2, 2.6, 3.1].map(function (v) { return plan.Lt + v; }).concat([L - 3, L - 2, L - 1, L]));
      const h = function (s) {
        const p = noseY * plan.kerb(s), w = plan.walkAt(Math.min(s, L));
        if (s <= L - 3) return p;
        // down (or up) onto the street's own pavement
        const q = at(end, w[0] + 0.8), top = st.painted ? y(s, 0) + low : Math.max(groundAt(q[0], q[1]), 0.18) + 0.008;      // (over it and before it: never in its planes)
        return mix(p, top - y(s, w[0]), smooth((s - L + 3) / (3 + past)));
      };
      const walk = function (s) { const w = plan.walkAt(Math.min(s, L)), o = st.painted ? 0 : 0.008 * smooth(s - L + 1); return w && o ? [w[0] - o, w[1]] : w; };
      for (const side of [-1, 1]) K.pavement(kerbRows, side, walk, h);
    }
    j.plan = plan; j.at = at;
  }

  function layTee(j, B) {
    const M = j.main, st = j.st, T = look();
    // the through road's normal, toward the street; the street's line on it
    let vx = -j.uz, vz = j.ux;
    if (vx * j.dx + vz * j.dz < 0) { vx = -vx; vz = -vz; }
    const run = vx * j.dx + vz * j.dz; if (run < 0.6) return;
    const sx = j.dx / run, sz = j.dz / run;                                 // one metre out is this far along the street
    const at = function (v, lat) { return [j.x + sx * v + j.ux * lat, j.z + sz * v + j.uz * lat]; };
    // (a Frontier street brings its own round kerbs to the deck's edge, its lines and its bar, which this stops short of)
    const drawn = st.painted, from = M.node ? M.half - 0.1 : M.open ? -0.6 : M.street ? Math.min(M.kit ? M.half - 0.4 : M.half * 0.45, M.ends - 1.5) : M.trav;
    const plan = teePlan({ h: st.half, R: j.R, from: from, line: drawn ? M.half : M.trav + 0.15, to: drawn ? M.half + j.R + 0.3 : M.half + (st.paved ? 7 : 5.5) });
    const sides = (j.rounds || [j.R, j.R]).map(function (R) { return R === j.R ? plan : teePlan({ h: st.half, R: R, from: from, line: plan.line, to: plan.to }); });
    const wide = function (v, k) { return sides[k < 0 ? 0 : 1].width(v); };
    const E = plan.to, own = function (v, lat) { const p = at(v, lat); return groundAt(p[0], p[1]); };
    const y0 = Math.max(own(M.open ? from : M.half - 0.1, 0), 0.03), yE = [0, 0.5, 0.95].map(function (k) { return Math.max(own(E, k * st.half), st.y || 0) + (st.deck ? LIFT : 0.006); });      // (a deck has its paint 12 mm up: over that as well)
    const street = function (lat) { const k = Math.min(1, Math.abs(lat) / st.half); return k < 0.5 ? mix(yE[0], yE[1], k * 2) : mix(yE[1], yE[2], (k - 0.5) * 2); };
    const yS = Math.max(own(from - 0.2, 0), M.kit ? 0.05 : 0) + 0.004;
    // on the deck it is the deck's own height, a coat of tar up
    // (it comes down onto the street behind a slip road that runs there beside the deck: halfway down it lay under that road's edge line)
    const DOWN = M.half + (st.paved && !st.deck && !drawn ? Math.min(3.4, (E - M.half) / 2) : 0.2);
    const y = function (v, lat) {
      // (a deck that ends out in a street stands a hand over it: up onto it, not a step)
      if (M.street) return mix(yS, street(lat), smooth((v - from) / Math.max(0.5, M.ends - 0.1 - from)));
      const base = (M.open || v > M.half - 0.05 ? y0 : own(v, lat) || y0) + mix(0.002, LIFT, clamp((v - from) / 0.4, 0, 1));      // (over the deck's paint, 12 mm: at 4 the edge line lay on the joint near by and under it from eight metres on)
      return mix(base, street(lat), smooth((v - DOWN) / (E - DOWN))) - (st.deck ? (LIFT - 0.002) * clamp((v - E) / 0.4 + 1, 0, 1) : 0);
    };
    const breakUp = function (v) { return st.paved ? FAR - 1 : mix(3.4, -0.7, clamp((v - M.half) / (E - M.half), 0, 1)); };
    const rows = stations(from, E, 0.8, [from + 0.4, M.half - 0.05, M.half, M.half + 0.4, plan.line, plan.end, E - 0.4]);
    if (drawn && !st.paved) {                                               // a track: its gravel lies there already, this is what one stands on
      for (let i = 0; i + 1 < rows.length; i++) {
        const a = rows[i], b = rows[i + 1], P = function (v, k) { const l = k * plan.width(v), p = at(v, l); return [p[0], y(v, l), p[1]]; };
        if (a >= M.half - 0.06) for (const k of [-1, 0]) { const p = P(a, k), q = P(a, k + 1), r = P(b, k + 1), t = P(b, k); floorTri(p, q, r); floorTri(p, r, t); }
      }
      j.plan = plan; return;
    }
    const K = Layer(B, at, y);
    // the corners are the highway's; the tone changes in the street
    const t0 = M.street ? streetTone({ kit: M.kit }, j.x, j.z) : (M.open ? 1 : WORN) * (M.tone || 1), t1 = st.deck ? WORN * (st.tone || 1) : streetTone(st, j.x, j.z);
    const tone = function (v, p) {
      const t = clamp((v - M.half) / (E - M.half) + (noise(p[0] * 0.3, p[2] * 0.3) - 0.5) * 0.4 * Math.min(1, Math.max(0, v - M.half) / 2, (E - v) / 2), 0, 1);
      return mix(t0, t1, t * t * (3 - 2 * t)) * (0.97 + 0.06 * noise(p[0] * 0.9, p[2] * 0.9));
    };
    K.sheet(rows, function (v) {
      const kerb = drawn && st.foot > 0, W = [-1, 1].map(function (k) { return wide(v, k) - (kerb ? 0.02 : 0); }), flat = kerb || v < M.half, e = flat ? 3 : 0, b = breakUp(v), dn = W.map(function (w, i) { return flat ? 0 : -Math.min(0.09, y(v, i ? w : -w)); });
      // (its corners where the street's own crown has them, `street` above: a bar painted across lay under it in between)
      const C = [-1, -0.95, -0.5, 0, 0.5, 0.95, 1].map(function (k) { const w = W[k < 0 ? 0 : 1], l = Math.abs(k) === 1 ? k * w : k * st.half; return [l, Math.min(b, w - Math.abs(l) + e)]; });
      const lip = W.map(function (w, i) { return [(i ? 1 : -1) * (w + (flat ? 0.02 : 0.02 + 0.58 * Math.min(1, v - M.half))), flat ? Math.min(b, e) : -0.8, dn[i]]; });
      return [lip[0]].concat(C, [lip[1]]);
    }, tone);
    if (st.paved) {
      if (!st.deck) K.joint(E - 0.08, st.half - 0.2);
      if (!drawn || /^(setts|tarmac)$/.test(st.kind)) {
        // whoever comes out keeps right: the bar is on his half
        const side = j.ux * vz - j.uz * vx > 0 ? 1 : -1;
        const b = st.half - (st.line || 0.45), a = st.mid || 0.3, bar = Math.max(M.trav + 1.8, M.half - 0.6);
        if (st.half > 2.9) { const cut = [a, 0.5 * st.half, 0.95 * st.half, b].filter(function (l, i) { return !i || l > a && l <= b; }); for (let i = 1; i < cut.length; i++) K.stripe(bar, bar + 0.45, function () { return side * (cut[i - 1] + cut[i]) / 2; }, cut[i] - cut[i - 1], T.white, 0.5); }
        if (st.yellow) for (const q of [-1, 1]) K.stripe(bar + 0.45, E, function () { return q * st.yellow; }, T.w, T.yellow, 1.2);
      }
      // the edge line goes round the corner with the asphalt
      if (st.line) for (const q of [-1, 1]) K.stripe(plan.line + 0.12, E, function (v) { return q * (wide(v, q) - st.line + T.w / 2); }, T.w, T.white, 0.5);
    }
    j.plan = plan;
  }
  /* THE CORNERS OF A MOUTH, in (v, lat): v metres out from the middle of the road that runs
     through, lat to one side. The asphalt's edge is a quarter circle, and the edge line a
     quarter of an ellipse about the same centre: it leaves one road's edge line and comes in on
     the other's, and the shoulder between them goes over from one width to the other.
     s: 0..1 round the corner, metres of straight road before and after; r: metres out from the edge line. */
  function cornerPlan(o) {
    const cv = o.half + o.R, cl = o.sideHalf + o.R, a = cl - o.sideTrav, b = cv - o.trav, w0 = o.half - o.trav, w1 = o.sideHalf - o.sideTrav, N = 9;
    const arc = function (s, p, q) { const f = s * Math.PI / 2; return [cv - p * Math.cos(f), cl - q * Math.sin(f)]; };
    const C = {
      N: N, cv: cv, cl: cl,
      width: function (s) { if (s <= 0) return w0; if (s >= 1) return w1; const e = arc(s, b, a), c = arc(s, o.R, o.R); return Math.hypot(c[0] - e[0], c[1] - e[1]); },
      at: function (s, r) {
        if (s <= 0) return [o.trav + r, cl - s];
        if (s >= 1) return [cv + s - 1, o.sideTrav + r];
        const e = arc(s, b, a), c = arc(s, o.R, o.R), l = Math.hypot(c[0] - e[0], c[1] - e[1]) || 1;
        return [e[0] + (c[0] - e[0]) * r / l, e[1] + (c[1] - e[1]) * r / l];
      },
      // half the roadway at v: along the very chords the corner is laid in
      edge: function (v) {
        if (v <= o.trav) return cl;
        if (v >= cv) return o.sideTrav;
        let i = 0, p = C.at(0, 0), q = p; while (i < N && q[0] < v) { p = q; q = C.at(++i / N, 0); }
        return q[0] - p[0] < 1e-9 ? q[1] : mix(p[1], q[1], (v - p[0]) / (q[0] - p[0]));
      },
    };
    return C;
  }
  // (what a lane comes to on the average, its wheel paths and all: road_look.js SURFACE; and its shoulder)
  const LANE = 0.88, SHOULDER = [1.24, 1.21, 1.15];
  function layMouth(j, B) {
    const M = j.main, st = j.st, T = look(), E = j.deep, end = E + 0.2, S = st.rec.spec, MS = M.rec && M.rec.spec;
    const over = !!M.rec && !(M.rec.mouths || []).some(function (m) { return m.join === j; });      // (the through road lay there already, shoulder and all)
    // its corners stand on the road that runs through, its throat square across its own way
    const sg = -j.dz * j.ux + j.dx * j.uz < 0 ? -1 : 1, px = -j.dz * sg, pz = j.dx * sg;
    const at = function (v, lat) {
      const t = smooth((v - M.half) / (E - M.half)), x = mix(j.ux, px, t), z = mix(j.uz, pz, t), l = Math.hypot(x, z), u = j.lean * Math.max(v, M.half);
      return [j.x + j.nx * v + j.ux * u + x / l * lat, j.z + j.nz * v + j.uz * u + z / l * lat];
    };
    const hAt = S.heightAt || (MS && MS.heightAt) || null, ground = function (p) { return hAt ? hAt(p[0], p[1]) : 0; };
    const own = function (v, lat) { const p = at(v, lat); return groundAt(p[0], p[1]) - ground(p); };
    const reach = Math.max(j.R[0], j.R[1]) + st.half, was = [-reach, 0, reach].map(function (l) { return Math.max(own(M.trav - 0.2, l), M.kit ? 0.05 : 0); });
    const Y = function (v, lat) {
      const k = clamp(lat / reach, -1, 1), a = mix(was[1], was[k < 0 ? 0 : 2], Math.abs(k)), p = at(v, lat);
      const y = ground(p) + mix(a, S.deckY, smooth((v - M.trav) / (E - M.trav))) + (over ? mix(0.003, LIFT, clamp((v - M.trav) / 0.4, 0, 1) * clamp((E - v) / 0.4, 0, 1)) : 0.003);
      if (!M.street) return y;
      const g = groundAt(p[0], p[1]) + 0.004;                                // (a slab of pavement that lies across it is driven over)
      return g > y && g - y < 0.2 ? g : y;
    };
    const tone = function (v, p, k) { return k * mix(M.tone, st.tone, smooth((v - M.trav) / (E - M.trav))) * (0.97 + 0.06 * noise(p[0] * 0.9, p[2] * 0.9)); };
    const K = Layer(B, at, Y), C = [0, 1].map(function (i) { return cornerPlan({ trav: M.trav, half: M.half, sideTrav: st.trav, sideHalf: st.half, R: j.R[i] }); });
    // ---- the roadway, between the two edge lines
    const vs = [end];
    for (const c of C) for (let i = 0; i <= c.N; i++) vs.push(c.at(i / c.N, 0)[0]);
    vs.sort(function (a, b) { return a - b; });
    const rows = vs.filter(function (v, i) { return !i || v - vs[i - 1] > 1e-4; }), across = M.street ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
    K.sheet(rows, function (v) { return across.map(function (k) { return [k * C[k < 0 ? 0 : 1].edge(v), 20]; }); }, function (v, p) { return tone(v, p, LANE); });
    // ---- the two corners: shoulder, gravel, edge line
    C.forEach(function (c, i) {
      const k = i ? 1 : -1, q = function (s, r) { const p = c.at(s, r); return [p[0], k * p[1]]; }, last = 1 + E - c.cv;
      const K2 = Layer(B, function (s, r) { const p = q(s, r); return at(p[0], p[1]); }, function (s, r) { const p = q(s, r); return Y(p[0], p[1]); });
      const turn = M.street ? [] : [-0.2];
      for (let n = 0; n <= c.N; n++) turn.push(n / c.N);
      turn.push(last + 0.2);
      K2.sheet(turn, function (s) {
        const w = c.width(s), p = K2.P(s, w + LIP);
        return [[0, w, 0, -5], [w, 0, 0, -5], [w + LIP, -0.9, ground([p[0], p[2]]) - 0.02 - p[1], -5, true]];
      }, function (s, p) { const n = tone(q(s, 0)[0], p, 1); return SHOULDER.map(function (h) { return h * n; }); });
      const mid = function () { return T.w / 2; };
      if (!M.street) K2.stripe(-2.2, 0, mid, T.w, T.white, 3);               // (the deck's own stops on a two metre step)
      K2.stripe(0, 1, mid, T.w, T.white, 1 / c.N + 1e-9);
      K2.stripe(1, last + 2.2, mid, T.w, T.white, 4);
    });
    // ---- whoever comes out keeps right: the stop line is on his half, back from the edge of the lanes he waits for
    const right = j.ux * j.nz - j.uz * j.nx > 0 ? 1 : -1, bar = Math.min(M.trav + 4.5, E - 1.5), W = 0.5, a = 0.3, b = C[right < 0 ? 0 : 1].edge(bar + W) - 0.1;
    K.stripe(bar, bar + W, function () { return right * (a + b) / 2; }, b - a, T.white, 1);
    for (const e of [-1, 1]) K.stripe(bar, E + 2.2, function () { return e * ((CBZ.roadLook ? CBZ.roadLook.gapDouble : 0.1) + T.w) / 2; }, T.w, T.yellow, 3);
    for (let n = 1; n < st.lanes; n++) {
      K.stripe(bar + W, E, function () { return right * n * st.laneW; }, T.w, T.white, 3);
      K.stripe(E - 3.5, E - 0.5, function () { return -right * n * st.laneW; }, T.w, T.white, 3);
    }
    j.plan = { L: E, corners: C, bar: bar, right: right }; j.at = at;
  }

  // round the corner of a bend: s along the middle, 0 at the first deck
  function bendLine(j) {
    if (j.straight) return { L: j.straight, at: function (s) { return [j.x + j.dx * s, j.z + j.dz * s, j.dx, j.dz]; } };
    const a = j.a, b = j.b, P0 = [j.x + a.dx * j.ra, j.z + a.dz * j.ra], P2 = [j.x + b.dx * j.rb, j.z + b.dz * j.rb], arc = Math.abs(j.ra - j.rb) < 1, N = 60, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, th = t * Math.PI / 2, u = arc ? 1 - Math.sin(th) : (1 - t) * (1 - t), v = arc ? 1 - Math.cos(th) : t * t;
      pts.push([j.x + a.dx * j.ra * u + b.dx * j.rb * v, j.z + a.dz * j.ra * u + b.dz * j.rb * v, j.lead + 0]);
    }
    for (let i = 1; i <= N; i++) pts[i][2] = pts[i - 1][2] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const L = pts[N][2];
    const tan = function (i) { if (i <= 0) return [-a.dx, -a.dz]; if (i >= N) return [b.dx, b.dz]; const p = pts[i - 1], q = pts[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    return { L: L, pts: pts, at: function (s) {
      if (s <= j.lead) return [P0[0] + a.dx * (j.lead - s), P0[1] + a.dz * (j.lead - s), -a.dx, -a.dz];
      if (s >= L) return [P2[0] + b.dx * (s - L), P2[1] + b.dz * (s - L), b.dx, b.dz];
      let i = 0; while (pts[i + 1][2] < s) i++;
      const t = (s - pts[i][2]) / (pts[i + 1][2] - pts[i][2]), p = tan(i), q = tan(i + 1), dx = mix(p[0], q[0], t), dz = mix(p[1], q[1], t), l = Math.hypot(dx, dz);
      return [mix(pts[i][0], pts[i + 1][0], t), mix(pts[i][1], pts[i + 1][1], t), dx / l, dz / l];
    } };
  }
  // cars take a bend on its own line (highwaynet.js), never the corner that is no longer there
  function tellTraffic(j, city) {
    if (!CBZ.highwayAddBend || j.straight) return;
    const roadOf = function (a) {
      const x = j.x + a.dx * (j.lead + 34), z = j.z + a.dz * (j.lead + 34), v = Math.abs(a.dz) > 0.5;
      return ((city && city.roads) || []).find(function (r) { return r && r.len > 0 && !r.chord && !r.noTraffic && !!r.vertical === v && Math.abs(v ? r.x - x : r.z - z) < 1.5 && Math.abs(v ? r.z - z : r.x - x) < r.len / 2 + 6; });
    };
    const a = roadOf(j.a), b = roadOf(j.b), P = [], C = bendLine(j);
    for (let i = 0; i <= 12; i++) { const p = C.at(j.lead + (C.L - j.lead) * i / 12); P.push({ x: p[0], z: p[1] }); }
    if (a && b) CBZ.highwayAddBend(a, b, P, Math.sqrt(3.2 * Math.min(j.ra, j.rb)));
  }

  function layNode(j, B) {
    const S = j.rec.spec, hw = j.hw, H = hw.half, E = hw.trav + 0.05, R = NODE_R, D = j.D, T = look(), Q = H + R, grey = greyOf(j.rec);
    const ways = j.arms.concat(j.street ? [{ dx: Math.round(j.street.dx), dz: Math.round(j.street.dz), street: true }] : []);
    const way = function (x, z) { return ways.find(function (w) { return w.dx * x + w.dz * z > 0.9; }); };
    const Y = S.deckY + 0.003, y = function (s, lat) { const p = cur(s, lat); return Y + (S.heightAt ? S.heightAt(p[0], p[1]) : 0); };
    let cur = null;
    const through = j.arms.find(function (a) { const o = way(-a.dx, -a.dz); return o && !o.street; });
    const bar = H + 3.2, lane = [hw.mid, hw.laneW, hw.lanes, 0], dbl = ((CBZ.roadLook ? CBZ.roadLook.gapDouble : 0.1) + T.w) / 2;
    const worn = function (s, p) { return grey * (0.97 + 0.06 * noise(p[0] * 0.3, p[2] * 0.3)); }, plain = function (s, p) { return worn(s, p) * WORN; };
    const drop = -(S.deckY + 0.02);
    for (const a of j.arms) {
      const nx = -a.dz, nz = a.dx, on = through && (a === through || a.dx * through.dx + a.dz * through.dz < -0.9);
      cur = function (s, lat) { return [j.x + a.dx * s + nx * lat, j.z + a.dz * s + nz * lat]; };
      const K = Layer(B, cur, y), turn = Q - R / Math.SQRT2, end = D + 0.2, K5 = [-1, -0.5, 0, 0.5, 1];
      const mid = function () { return K5.map(function (k) { return [k * hw.trav, 0]; }); };
      const far = function () { return K5.map(function (k) { return [k * hw.trav, 20]; }); };
      if (on) K.sheet(stations(H, end, 3), mid, worn, lane);
      else { K.sheet(stations(H, bar, 1.6), far, plain); K.sheet(stations(bar, end, 3), mid, worn, lane); }
      for (const side of [-1, 1]) {
        const n = way(nx * side, nz * side), round = n && !n.street;
        const edge = function (s) { return !round || s >= Q ? H : s <= turn ? s : Q - Math.sqrt(R * R - (Q - s) * (Q - s)); };
        const to = function (s, l) { return !round || s >= Q ? H - l : Math.max(0, Math.hypot(Q - s, Q - l) - R); };
        const strip = function (lip) { return function (s) {
          const w = edge(s), m = mix(hw.trav, w, 0.5), sh = round && s < Q ? 0 : H - E - T.w / 2, C = [[side * hw.trav, to(s, hw.trav), 0, sh], [side * m, to(s, m), 0, sh], [side * w, lip ? 0 : to(s, w), 0, sh]];
          if (lip) { const f = round && s < Q ? (Q - s) / R : 0, g = Math.sqrt(Math.max(0, 1 - f * f)); C.push([side * (w + LIP * Math.max(0.7, g)), -0.9, drop, sh, true]); }
          return C;
        }; };
        const shade = function (s, p) { return mix(plain(s, p), worn(s, p), round ? smooth((s - Q + 3) / 3) : 1); };
        if (round) { K.sheet(stations(H, turn, 0.7), strip(false), plain); K.sheet(stations(turn, end, 0.8, [Q]), strip(true), shade); }
        else K.sheet(stations(H, end, 3), strip(true), shade);
        // the edge line, round the corner as far as half way: the other arm brings the rest
        const r = Q - E, from = round ? Q - r / Math.SQRT2 : H;
        K.stripe(from, D + 2.2, function (s) { return side * (!round || s >= Q ? E : Q - Math.sqrt(Math.max(0, r * r - (Q - s) * (Q - s)))); }, T.w, T.white, 0.8);
      }
      if (on) continue;
      for (const side of [-1, 1]) {
        K.stripe(bar + 0.6, D + 2.2, function () { return side * dbl; }, T.w, T.yellow);
        for (let k = 1; k < hw.lanes; k++) K.stripe(bar + 0.6, D, function () { return side * (hw.mid + k * hw.laneW); }, T.w, T.white);
      }
      K.stripe(bar, bar + 0.6, function () { return -(0.3 + E - 0.3) / 2; }, E - 0.6, T.white);       // (he keeps right: n is his left)
    }
    // the middle, laid along the side nothing leaves from
    const a = through || j.arms.find(function (q) { return !way(-q.dz, q.dx) || !way(q.dz, -q.dx); }) || j.arms[0], nx = -a.dz, nz = a.dx;
    cur = function (s, lat) { return [j.x + a.dx * s + nx * lat, j.z + a.dz * s + nz * lat]; };
    const K = Layer(B, cur, y), rows = stations(-H, H, 2.6);
    K.sheet(rows, function () { return [-1, -0.5, 0, 0.5, 1].map(function (k) { return [k * hw.trav, through ? 0 : 20]; }); }, through ? worn : plain, through ? lane : null);
    for (const side of [-1, 1]) {
      const open = !!way(nx * side, nz * side), sh = H - E - T.w / 2;
      K.sheet(rows, function () { const C = [[side * hw.trav, open ? 20 : H - hw.trav, 0, open ? 0 : sh], [side * H, open ? 20 : 0, 0, open ? 0 : sh]]; if (!open) C.push([side * (H + LIP), -0.9, drop, sh, true]); return C; }, open ? plain : worn);
      const s0 = way(-a.dx, -a.dz) && way(-a.dx, -a.dz).street ? 3 - H : -H;
      if (!open) K.stripe(s0, H, function () { return side * E; }, T.w, T.white);
      if (through) {
        K.stripe(-D - 2.2, D + 2.2, function () { return side * dbl; }, T.w, T.yellow);
        for (let k = 1; k < hw.lanes; k++) for (let s = -D + 1; s + T.dash < D; s += T.cycle) K.stripe(s, s + T.dash, function () { return side * (hw.mid + k * hw.laneW); }, T.w, T.white);
      }
    }
    j.plan = { L: D, D: D };
  }
  /* A highway as one sees it from far off, painted on the land (frontier/far_roads.js):
     [x, z, x, z, half] by pieces. Where a join narrows it the picture must too: it lay on
     the sand on both sides of the taper, as wide as the deck had been. */
  function picture(rec) {
    const P = rec.spec.path.map(function (p) { return [p.x, p.z]; }), out = [];
    for (const j of list) {
      for (const cut of j.own && !j.mouth && j.plan ? (j.cuts || []).filter(function (c) { return c.rec === rec && typeof c.end === "number"; }) : []) {
      const Q = cut.end ? P : P.slice().reverse();
      for (let left = cut.L; left > 0 && Q.length > 1;) {
        const a = Q[Q.length - 2], b = Q[Q.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l <= left) { Q.pop(); left -= l; } else { Q[Q.length - 1] = [b[0] + (a[0] - b[0]) * left / l, b[1] + (a[1] - b[1]) * left / l]; left = 0; }
      }
      const kept = cut.end ? Q.slice() : Q.slice().reverse(); P.length = 0; for (const q of kept) P.push(q);
      if (j.kind === "node") out.push([j.x, j.z, j.x + cut.dx * j.D, j.z + cut.dz * j.D, rec.half]);
      else if (cut === j.cuts[0]) for (let s = 0, L = j.plan.L; s < L; s += 3) { const a = j.at(s, 0), b = j.at(Math.min(L, s + 3), 0); out.push([a[0], a[1], b[0], b[1], Math.max(1, j.plan.width(s + 3) - 0.9)]); }
      }
    }
    for (let i = 1; i < P.length; i++) out.push([P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], rec.half]);
    return out;
  }

  function lay(city) {
    const root = city && city.root, M = mats(), joins = list.filter(function (j) { return !j.laid; });
    if (!joins.length || !root || !M || !window.THREE) return;
    const B = NEW();
    for (const j of joins) { j.laid = true; const f0 = floors; try { (j.mouth ? layMouth : j.kind === "tee" ? layTee : j.kind === "node" ? layNode : layEnd)(j, B); if (j.kind === "bend") tellTraffic(j, city); } catch (e) { console.error("[road joins]", e); } j.floor = [f0, floors]; }
    const L = CBZ.streetKit && CBZ.streetKit.look ? CBZ.streetKit.look(window.THREE) : null;
    for (const m of [B.road.mesh(M.road, "road joins"), B.line.mesh(M.line, "road join lines"), L && B.foot.mesh(L.footMat, "road join pavement"), L && B.kerb.mesh(L.kerbMat, "road join kerbs")]) if (m) { root.add(m); for (const j of joins) j.mesh = j.mesh || m; }
    // (a join keeps its `at` for the traffic, and with it all that layEnd and layTee know: these too, ten megabytes of plain numbers)
    for (const k in B) { const A = B[k]; A.p = A.n = A.c = A.s = A.l = A.u = null; }
  }
  const recsOf = function (j) { return [j.rec].concat(j.roads || [], (j.cuts || []).map(function (c) { return c.rec; })).filter(Boolean); };
  // a road is laid anew (highways.js): what was joined to the old one is found again
  function forget(rec) {
    mouths = mouths.filter(function (j) { return recsOf(j).indexOf(rec) < 0; });
    list = list.filter(function (j) { if (recsOf(j).indexOf(rec) < 0 || (!j.own && j.mesh && !freed(j.mesh))) return true; drop(j); return false; });
    _laps = -1;
  }
  function reset(city) { list = []; mouths = []; _heads = null; _laps = -1; cells = new Map(); TRI = new Float32Array(9216); floors = 0; done = false; world = city || null; }
  function run(city) {
    world = city || world; done = true;
    if (CBZ.cityHighways) { find(false, world); lay(world); }
    noSpare();
  }
  // no room kept for more, in the table or in the cells' lists: a street that comes later makes its own, and is trimmed after
  function noSpare() {
    if (TRI.length > floors * 9) TRI = TRI.slice(0, floors * 9);
    cells.forEach(function (q, k) { cells.set(k, q.slice()); });
  }

  // a street has been laid since (city/towngen.js), or another deck
  function late() {
    if (!done) return;
    // a join that went with a freed district, while its roads stand, is laid again
    for (const j of list) if (j.laid && j.mesh && freed(j.mesh) && !recsOf(j).some(function (r) { return freed(r.group); })) { drop(j); j.laid = false; j.mesh = null; }
    find(true, world); lay(world); noSpare();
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
      if (done && rec && rec.built) late();
      return rec;
    };
  }

  CBZ.roadJoins = { list: function () { return list; }, claim: claim, corners: corners, mouth: mouth, tees: tees, isBend: isBend, drawn: drawn, late: late, forget: forget, picture: picture, endPlan: endPlan, teePlan: teePlan, cornerPlan: cornerPlan, bendLine: bendLine, worn: WORN, heightAt: floorAt };
})();

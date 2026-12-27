/* ============================================================
   city/townplan.js — THE PLAN OF A SMALL TOWN (pure data, no THREE).

   What a small town was: a table of blocks. Every street ran the whole
   width of the town and crossed every other one, the same street ran round
   all four sides, and from the air a town of nine blocks was a noughts and
   crosses board in a box (the layout sweep: Mbeya City, Keshtown, Cape
   Harbor, every grain town).

   What it is now (the street kit draws streets that stop: city/streetkit.js
   xSeg/zSeg):
     MAIN STREET  the line the road into town arrives on, so the road becomes
                  the street; where the roads at its two ends do not line up,
                  Main Street jogs at a cross street. 12.6 m, kerbside parking.
     SIDE STREETS branch off Main Street at T-junctions, on each side at
                  their own places (never a cross of four corners unless a
                  road comes in there), and run on out of town as lanes.
     BACK STREETS on a deep side, a street behind the shops that joins two
                  side streets (or runs out of town), so the side is a loop
                  and not one long block.
     NO RING ROAD the town has no street round its outside: the blocks at the
                  edge have open backs, gardens and sheds toward the fields.
     LOTS         shops in a row facing Main Street, houses in rows facing
                  the side and back streets, gardens behind.
     THE EDGE     every street that runs out of town goes on as a lane with
                  the last houses on it; a church closes a street, a school
                  and a water tower stand at the edge. Nothing is placed where
                  a road, a river, another place or a slope already is.

   towngen.js calls these in order: qualifies, gates, streets, lots, fringe,
   deal. Every function is pure (a position hash where it needs variety, the
   town's own rng only in deal), so the plan of an unbuilt town is the plan
   of the built one. Runs in plain node (tools can draw a plan from it).
============================================================ */
(function (G) {
  "use strict";
  const CBZ = (G.CBZ = G.CBZ || {});

  const SIDE_W = 7.4;      // a residential street: two 3.6 m lanes
  const MAIN_W = 12.6;     // Main Street: a lane each way and kerbside parking
  const SHOP_D = 21;       // a Main Street lot's depth
  const SHOP_F = 14.5;     // its least frontage (a 13 m shop shell)
  const HOUSE_F = 17.5;    // a house lot's frontage, about (a 12 m house, its side yards and a drive)
  const HOUSE_D = 26;      // a house lot's depth, at most
  const VERGE = 2.6;       // grass between a lane's edge and a lot line
  const FRINGE_MAX = 37;   // nothing of the town stands further out than this
                           // (the countryside plans its farms from 40 m)
  const END_MIN = 28;      // no side street closer than this to the end of Main Street
  const SIDE_GAP = 20;     // two side streets off opposite sides: this far apart at least
  const SPACING = 56;      // side streets on one side of Main Street, about this far apart
  const DEEP = 72;         // a side of Main Street this deep gets a back street

  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453;
    return v - Math.floor(v);
  }
  function sideName(nx, nz) {
    if (Math.abs(nx) > Math.abs(nz)) return nx > 0 ? "east" : "west";
    return nz > 0 ? "south" : "north";
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* DOES THIS TOWN TAKE THE STREET PLAN? A capital laid out round its square
     of state buildings keeps its grid, and so does a city of towers (a
     40-storey shaft does not stand on a 15 m shop lot); a hut village has
     its own plan (towngen.js). */
  function qualifies(cfg, o) {
    if (!cfg || cfg.plan === "grid") return false;
    if (cfg.plan === "street") return true;
    if (o && (o.civic || o.rural)) return false;
    const sky = cfg.skyline;
    if (sky && (sky.landmarkStoreys || 0) >= 12 && (sky.maxStoreys || 0) >= 7) return false;
    return true;
  }

  /* WHERE THE ROADS ARRIVE. A gate is the end of a road at the town's edge:
     { x, z, horiz } (horiz: it arrives running along x). The callers that lay
     their own link say so (cfg.gates); the country's routes
     (world/worldplan.js) are read here. R is the town's outer rect. */
  function gates(cfg, R) {
    const out = [];
    const near = function (x, z, horiz) {
      if (horiz) return (Math.abs(x - R.minX) <= 30 || Math.abs(x - R.maxX) <= 30) && z > R.minZ - 5 && z < R.maxZ + 5;
      return (Math.abs(z - R.minZ) <= 30 || Math.abs(z - R.maxZ) <= 30) && x > R.minX - 5 && x < R.maxX + 5;
    };
    for (const g of cfg.gates || []) if (g && isFinite(g.x) && isFinite(g.z)) out.push({ x: g.x, z: g.z, horiz: !!g.horiz, half: g.half || 0 });
    const routes = (CBZ.worldPlan && CBZ.worldPlan.routes) || [];
    for (const r of routes) {
      const p = r.pts || [];
      if (p.length < 2) continue;
      const half = r.kind === "freeway" ? 15.3 : 5.5;
      for (const e of [[p[0], p[1]], [p[p.length - 1], p[p.length - 2]]]) {
        const a = e[0], b = e[1];
        const horiz = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
        if (near(a[0], a[1], horiz)) out.push({ x: a[0], z: a[1], horiz: horiz, half: half });
      }
    }
    return out;
  }

  /* ---- the plan's blocks: cells merged across the segments that are not
     there (the street kit merges them the same way, and refuses a plan
     whose blocks are not rectangles) ---------------------------------- */
  function blocksOf(xL, zL, xSeg, zSeg) {
    const NX = xL.length - 1, NZ = zL.length - 1;
    const segX = function (i, j) { return i >= 0 && i <= NX && j >= 0 && j < NZ && xSeg[i][j] !== false; };
    const segZ = function (j, i) { return j >= 0 && j <= NZ && i >= 0 && i < NX && zSeg[j][i] !== false; };
    const par = []; for (let k = 0; k < NX * NZ; k++) par.push(k);
    const find = function (k) { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
    const join = function (a, b) { a = find(a); b = find(b); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } };
    for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) {
      if (bi + 1 < NX && !segX(bi + 1, bj)) join(bi * NZ + bj, (bi + 1) * NZ + bj);
      if (bj + 1 < NZ && !segZ(bj + 1, bi)) join(bi * NZ + bj, bi * NZ + bj + 1);
    }
    const at = new Map(), out = [];
    for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) {
      const r = find(bi * NZ + bj);
      let k = at.get(r);
      if (k == null) { k = out.length; at.set(r, k); out.push({ bi0: bi, bi1: bi, bj0: bj, bj1: bj, n: 0 }); }
      const B = out[k];
      B.bi0 = Math.min(B.bi0, bi); B.bi1 = Math.max(B.bi1, bi); B.bj0 = Math.min(B.bj0, bj); B.bj1 = Math.max(B.bj1, bj); B.n++;
    }
    for (const B of out) {
      if (B.n !== (B.bi1 - B.bi0 + 1) * (B.bj1 - B.bj0 + 1)) return null;
      const one = function (onEdge, f, a0, a1) { if (!onEdge) return true; const v = f(a0); for (let a = a0 + 1; a <= a1; a++) if (f(a) !== v) return null; return v; };
      const xm = one(B.bi0 === 0, function (j) { return segX(0, j); }, B.bj0, B.bj1);
      const xp = one(B.bi1 === NX - 1, function (j) { return segX(NX, j); }, B.bj0, B.bj1);
      const zm = one(B.bj0 === 0, function (i) { return segZ(0, i); }, B.bi0, B.bi1);
      const zp = one(B.bj1 === NZ - 1, function (i) { return segZ(NZ, i); }, B.bi0, B.bi1);
      if (xm === null || xp === null || zm === null || zp === null) return null;
      B.street = { xm: xm, xp: xp, zm: zm, zp: zp };
    }
    return out;
  }

  /* THE STREETS. o: { cols, rows, BW, BD, ROAD, cx, cz, gates }: the
     authored grid gives the town's rect (every placer reserved it, and the
     roads dock on its edges); the streets inside it are planned here.
     Returns { xLines, zLines, xW, zW, xSeg, zSeg (the kit's masks), xKind,
     zKind, main {vertical, k}, mainLines [{vertical, k, a0, a1}], gates,
     rect, blocks, ends, SIDE_W, MAIN_W }. */
  function streets(o) {
    const ROAD = o.ROAD, cols = o.cols, rows = o.rows;
    const lay = function (n, B, c) { const p = []; for (let k = 0; k <= n; k++) p.push(c - (n * (B + ROAD)) / 2 + k * (B + ROAD)); return p; };
    const xA = lay(cols, o.BW, o.cx), zA = lay(rows, o.BD, o.cz);
    const R = { minX: xA[0] - ROAD / 2, maxX: xA[cols] + ROAD / 2, minZ: zA[0] - ROAD / 2, maxZ: zA[rows] + ROAD / 2 };
    const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const salt = o.salt || 0;
    // each gate: the side it is on, and the coordinate it runs on
    const gs = [];
    for (const g of o.gates || []) {
      const side = g.horiz ? (g.x < cx ? "west" : "east") : (g.z < cz ? "north" : "south");
      gs.push({ x: g.x, z: g.z, horiz: !!g.horiz, half: g.half || 5.5, side: side, along: g.horiz ? g.z : g.x });
    }

    // ---- MAIN STREET: a road that runs through (a gate at each end on one
    // line), else the widest road in, else the one nearest the middle; with
    // no road at all, the long way through the middle
    let mainH = (R.maxX - R.minX) >= (R.maxZ - R.minZ), mainV0 = null, best = -1e9;
    for (const g of gs) {
      const mid = g.horiz ? cz : cx, half = g.horiz ? (R.maxZ - R.minZ) / 2 : (R.maxX - R.minX) / 2;
      let sc = g.half * 2 - Math.abs(g.along - mid) / half * 6;
      for (const q of gs) if (q !== g && q.horiz === g.horiz && q.side !== g.side && Math.abs(q.along - g.along) < 8) sc += 40;
      if (sc > best) { best = sc; mainH = g.horiz; mainV0 = g.along; }
    }
    // u runs along Main Street, v across it
    const U0 = mainH ? R.minX : R.minZ, U1 = mainH ? R.maxX : R.maxZ, V0 = mainH ? R.minZ : R.minX, V1 = mainH ? R.maxZ : R.maxX;
    const L = U1 - U0, uMid = (U0 + U1) / 2;
    const VMIN = 30;
    const m = clamp(mainV0 == null ? (V0 + V1) / 2 + (h01(cx, cz, salt + 1) - 0.5) * 6 : mainV0, V0 + VMIN, V1 - VMIN);
    // the gates, as the plan sees them
    const endG = [], sideG = [];
    for (const g of gs) { if (g.horiz === mainH) endG.push({ g: g, v: g.along, lo: mainH ? g.side === "west" : g.side === "north" }); else sideG.push({ g: g, u: g.along, s: (mainH ? g.side === "south" : g.side === "east") ? 1 : -1 }); }

    // ---- MAIN STREET'S PIECES: where a road at one end comes in off its
    // line, Main Street jogs at a cross street to meet it
    const pieces = [{ v: m, a0: U0, a1: U1 }];
    const jogs = [];
    const farGates = [];
    for (const e of endG) {
      const dv = e.v - m;
      // (a road a few metres off the line just meets Main Street's end:
      // a jog needs room for two streets side by side)
      if (Math.abs(dv) < 23 || pieces.some(function (p) { return Math.abs(p.v - e.v) < 23; })) continue;
      if (Math.abs(dv) < 44 && e.v > V0 + 26 && e.v < V1 - 26) {
        const uj = e.lo ? U0 + 38 + 6 * h01(e.v, U0, salt + 2) : U1 - 38 - 6 * h01(e.v, U1, salt + 2);
        jogs.push(uj);
        if (e.lo) { pieces[0].a0 = Math.max(pieces[0].a0, uj); pieces.push({ v: e.v, a0: U0, a1: uj }); }
        else { pieces[0].a1 = Math.min(pieces[0].a1, uj); pieces.push({ v: e.v, a0: uj, a1: U1 }); }
      } else farGates.push(e);
    }
    const vMainAt = function (u) { for (const p of pieces) if (u >= p.a0 - 1e-6 && u <= p.a1 + 1e-6) return p.v; return m; };

    // ---- SIDE STREETS (cross streets: B-lines). Each { u, s: -1 | 1 | 0 (both sides), kind }
    const cross = [];
    for (const uj of jogs) cross.push({ u: uj, s: 0, kind: "side", fixed: true });
    for (const sg of sideG) {
      // (two roads in close together come in on one street; HARNESS TRAP:
      // a road that arrives near a corner of town comes in a little further
      // along, where a street has room for its junction)
      const u = clamp(sg.u, U0 + 21, U1 - 21);
      const near = cross.find(function (c) { return Math.abs(c.u - u) < SIDE_GAP; });
      if (near) { if (near.s !== sg.s) near.s = 0; near.gate = true; continue; }
      cross.push({ u: u, s: sg.s, kind: "side", fixed: true, gate: true });
    }
    const depth = function (s) { return s > 0 ? V1 - m : m - V0; };
    for (const s of [-1, 1]) {
      const D = depth(s);
      if (D < 28) continue;
      const usable = L - 2 * END_MIN;
      let n = Math.round(usable / SPACING);
      if (n < 1 && L >= 84) n = 1;
      if (n < 1) continue;
      const step = usable / n, phase = s > 0 ? 0.32 : 0.74;
      for (let k = 0; k < n; k++) {
        let u = U0 + END_MIN + (k + phase) * step + (h01(k * 7 + s, cx + cz, salt + 3) - 0.5) * 8;
        u = clamp(u, U0 + END_MIN, U1 - END_MIN);
        // a side street already this side, close by: none needed
        if (cross.some(function (c) { return (c.s === s || c.s === 0) && Math.abs(c.u - u) < SPACING * 0.55; })) continue;
        // one off the other side close by: a crossroads if very close, else move away
        const other = cross.find(function (c) { return Math.abs(c.u - u) < SIDE_GAP; });
        if (other) {
          if (Math.abs(other.u - u) < 5) { other.s = 0; continue; }
          const away = u + (u >= other.u ? 1 : -1) * (SIDE_GAP - Math.abs(u - other.u) + 1);
          if (away < U0 + END_MIN - 4 || away > U1 - END_MIN + 4 || cross.some(function (c) { return c !== other && Math.abs(c.u - away) < SIDE_GAP; })) continue;
          u = away;
        }
        cross.push({ u: u, s: s, kind: "side" });
      }
    }
    cross.sort(function (a, b) { return a.u - b.u; });

    // ---- BACK STREETS (A-lines parallel to Main Street) on a deep side,
    // joining two side streets (or running out of town past the last one)
    const backs = [];     // { v, s, spans: [[u0, u1]] }
    const edgeRuns = { "-1": [], "1": [] };          // a street along the town's edge, between two side streets
    for (const s of [-1, 1]) {
      const D = depth(s);
      const mine = cross.filter(function (c) { return c.s === s || c.s === 0; }).map(function (c) { return c.u; });
      const edges = [U0].concat(mine, [U1]);
      if (D >= DEEP) {
        // a deep side: between two side streets the houses along both of them
        // fill the block; past the last side street, where only one street
        // would face it, a back street runs off it and on out of town (and
        // between two side streets far apart). Never a second Main Street
        // the whole length: that is the table of blocks again.
        // (the two ends of the side each get their own, at their own depth,
        // so the two never line up into one long street; a side too shallow
        // for two depths keeps one end's)
        const ends2 = [];
        if (mine.length && edges[1] - edges[0] >= 36) ends2.push([edges[0], edges[1]]);
        if (mine.length && edges[edges.length - 1] - edges[edges.length - 2] >= 36) ends2.push([edges[edges.length - 2], edges[edges.length - 1]]);
        const flip = h01(cx + s, cz - s, salt + 4) < 0.5;
        const fr = [flip ? 0.38 : 0.62, flip ? 0.62 : 0.38];
        const room = function (v) { return (s > 0 ? V1 - v : v - V0) >= 26; };
        if (ends2.length === 2 && D < 100) ends2.splice(h01(cx - s, cz + s, salt + 8) < 0.5 ? 0 : 1, 1);
        ends2.forEach(function (sp, q) {
          const v = m + s * clamp(D * (ends2.length === 2 ? fr[q] : 0.5), 40, D - 28);
          if (room(v)) backs.push({ v: v, s: s, spans: [sp], kind: "back" });
        });
        // between two side streets far apart, a back street joins them
        const vMid = m + s * clamp(D * 0.5, 44, 54);
        const inner = [];
        for (let k = 1; k + 2 < edges.length; k++) if (edges[k + 1] - edges[k] >= 74) inner.push([edges[k], edges[k + 1]]);
        if (inner.length && room(vMid)) {
          const same = backs.find(function (b) { return b.s === s && Math.abs(b.v - vMid) < 18; });
          if (same) for (const sp of inner) same.spans.push(sp); else backs.push({ v: vMid, s: s, spans: inner, kind: "back" });
        }
        // a very deep side (a port's 130 m): a second row of streets between side streets
        if (D >= 128) {
          const v2 = m + s * clamp(D * 0.74, 90, D - 28), sp2 = [];
          for (let k = 1; k + 2 < edges.length; k++) if (h01(edges[k] + v2, edges[k + 1] - v2, salt + 5) < 0.6) sp2.push([edges[k], edges[k + 1]]);
          if (sp2.length && room(v2) && !backs.some(function (b) { return b.s === s && Math.abs(b.v - v2) < 18; })) backs.push({ v: v2, s: s, spans: sp2, kind: "back" });
        }
      } else if (D >= 34 && mine.length >= 2) {
        // a shallow side: between the two side streets nearest the middle, a
        // street along the town's edge closes one loop, and the houses of the
        // edge of town face it from the fields (one loop, never a ring)
        let bk = -1, bd = 1e9;
        for (let k = 1; k + 2 < edges.length; k++) { const mid = Math.abs((edges[k] + edges[k + 1]) / 2 - uMid); if (mid < bd) { bd = mid; bk = k; } }
        if (bk > 0 && h01(edges[bk], edges[bk + 1] + s, salt + 6) < 0.7) edgeRuns[s].push([edges[bk], edges[bk + 1]]);
      }
    }
    // a road that comes in at an end, far off Main Street's line: its own
    // street, in from the edge to the first side street of its side
    for (const e of farGates) {
      if (e.v < V0 + 14 || e.v > V1 - 14) continue;
      const s = e.v > m ? 1 : -1;
      const mine = cross.filter(function (c) { return c.s === s || c.s === 0; }).map(function (c) { return c.u; }).sort(function (a, b) { return a - b; });
      const span = e.lo ? [U0, mine.length ? mine[0] : U1] : [mine.length ? mine[mine.length - 1] : U0, U1];
      // (a back street on the same line takes it over)
      const same = backs.find(function (b) { return Math.abs(b.v - e.v) < 12; });
      if (same) { same.spans.push(span); same.v = e.v; continue; }
      if (backs.some(function (b) { return b.s === s && Math.abs(b.v - e.v) < 24; })) continue;
      backs.push({ v: e.v, s: s, spans: [span], kind: "gate" });
    }

    // ---- THE LINES (the kit's grid): u boundaries, the cross streets; v
    // boundaries, Main Street's pieces, the back streets
    const B = [{ c: U0 + SIDE_W / 2, kind: "edge", w: SIDE_W }];
    for (const c of cross) B.push({ c: c.u, kind: c.kind, w: SIDE_W, ref: c });
    B.push({ c: U1 - SIDE_W / 2, kind: "edge", w: SIDE_W });
    const A = [{ c: V0 + SIDE_W / 2, kind: "edge", w: SIDE_W, side: -1 }];
    for (const p of pieces) A.push({ c: p.v, kind: "main", w: MAIN_W, ref: p });
    for (const b of backs) A.push({ c: b.v, kind: b.kind, w: b.kind === "gate" ? MAIN_W : SIDE_W, ref: b });
    A.push({ c: V1 - SIDE_W / 2, kind: "edge", w: SIDE_W, side: 1 });
    B.sort(function (a, b) { return a.c - b.c; });
    A.sort(function (a, b) { return a.c - b.c; });
    // two lines too close for their junctions: the later one goes (never Main)
    const thin = function (Ls, minGap) {
      for (let k = 1; k < Ls.length; k++) {
        const gap = Ls[k].c - Ls[k - 1].c, need = Math.max(minGap, (Ls[k].w + Ls[k - 1].w) / 2 + 9.5);
        if (gap >= need) continue;
        const drop = Ls[k].kind === "edge" || Ls[k].kind === "main" ? k - 1 : k;
        if (Ls[drop].kind === "edge" || Ls[drop].kind === "main" || (Ls[drop].ref && Ls[drop].ref.fixed)) {
          const other = drop === k ? k - 1 : k;
          if (Ls[other].kind === "edge" || Ls[other].kind === "main" || (Ls[other].ref && Ls[other].ref.fixed)) {
            // two side streets that must both be (two roads in, a jog): one street between them
            if (Ls[k].kind === "side" && Ls[k - 1].kind === "side" && Ls[k].ref && Ls[k - 1].ref) {
              const a = Ls[k - 1], b = Ls[k];
              a.c = (a.c + b.c) / 2; a.ref.u = a.c;
              if (a.ref.s !== b.ref.s) a.ref.s = 0;
              Ls.splice(k, 1); k = 0;
            }
            continue;
          }
          Ls.splice(other, 1);
        } else Ls.splice(drop, 1);
        k = 0;
      }
    };
    thin(B, 16); thin(A, 16);
    const NB = B.length - 1, NA = A.length - 1;
    // the segments: Bseg[k][r] (cross line k, between A[r] and A[r+1]); Aseg[r][k]
    const Bseg = [], Aseg = [];
    for (let k = 0; k <= NB; k++) {
      const row = [];
      for (let r = 0; r < NA; r++) {
        const L0 = B[k], va = (A[r].c + A[r + 1].c) / 2;
        let on = false;
        if (L0.kind !== "edge") {
          const c = L0.ref, vm = vMainAt(L0.c);
          on = c.s === 0 || (c.s > 0 ? va > vm : va < vm);
          // a jog's cross street runs the whole way across; a gate's reaches its own edge
        }
        row.push(on);
      }
      Bseg.push(row);
    }
    for (let r = 0; r <= NA; r++) {
      const row = [];
      for (let k = 0; k < NB; k++) {
        const L0 = A[r], ua = (B[k].c + B[k + 1].c) / 2;
        let on = false;
        if (L0.kind === "main") on = ua >= L0.ref.a0 - 1e-6 && ua <= L0.ref.a1 + 1e-6;
        else if (L0.kind === "edge") { for (const sp of edgeRuns[L0.side] || []) if (ua > sp[0] && ua < sp[1]) on = true; }
        else for (const sp of L0.ref.spans) if (ua > sp[0] && ua < sp[1]) on = true;
        row.push(on);
      }
      Aseg.push(row);
    }
    const toKit = function () {
      return mainH
        ? { xL: B.map(function (l) { return l.c; }), zL: A.map(function (l) { return l.c; }), xW: B.map(function (l) { return l.w; }), zW: A.map(function (l) { return l.w; }),
            xSeg: Bseg, zSeg: Aseg, xK: B.map(function (l) { return l.kind; }), zK: A.map(function (l) { return l.kind; }) }
        : { xL: A.map(function (l) { return l.c; }), zL: B.map(function (l) { return l.c; }), xW: A.map(function (l) { return l.w; }), zW: B.map(function (l) { return l.w; }),
            xSeg: Aseg, zSeg: Bseg, xK: A.map(function (l) { return l.kind; }), zK: B.map(function (l) { return l.kind; }) };
    };
    let K = toKit();
    let blocks = blocksOf(K.xL, K.zL, K.xSeg, K.zSeg);
    // (a plan the kit would refuse: back streets go first, then everything is a street)
    if (!blocks) {
      for (let r = 0; r <= NA; r++) if (A[r].kind === "back") for (let k = 0; k < NB; k++) Aseg[r][k] = false;
      K = toKit(); blocks = blocksOf(K.xL, K.zL, K.xSeg, K.zSeg);
    }
    if (!blocks) {
      for (const row of Aseg) for (let k = 0; k < row.length; k++) row[k] = true;
      for (const row of Bseg) for (let r = 0; r < row.length; r++) row[r] = true;
      K = toKit(); blocks = blocksOf(K.xL, K.zL, K.xSeg, K.zSeg);
    }
    const xL = K.xL, zL = K.zL, NX = xL.length - 1, NZ = zL.length - 1;
    const segX = function (i, j) { return i >= 0 && i <= NX && j >= 0 && j < NZ && K.xSeg[i][j] !== false; };
    const segZ = function (j, i) { return j >= 0 && j <= NZ && i >= 0 && i < NX && K.zSeg[j][i] !== false; };
    // main lines in kit terms
    const mainLines = [];
    const mainIdx = A.map(function (l, r) { return l.kind === "main" ? r : -1; }).filter(function (r) { return r >= 0; });
    for (const r of mainIdx) mainLines.push({ vertical: !mainH, k: r, a0: A[r].ref.a0, a1: A[r].ref.a1, v: A[r].c });
    mainLines.sort(function (a, b) { return (b.a1 - b.a0) - (a.a1 - a.a0); });
    const main = { vertical: !mainH, k: mainLines[0].k };
    const isMain = function (vertical, k) { for (const ml of mainLines) if (ml.vertical === vertical && ml.k === k) return true; return false; };
    // each block: its rect (to the grid edge on an open side) and what each side is
    const gx0 = xL[0] - K.xW[0] / 2, gx1 = xL[NX] + K.xW[NX] / 2, gz0 = zL[0] - K.zW[0] / 2, gz1 = zL[NZ] + K.zW[NZ] / 2;
    for (const Bk of blocks) {
      const st = Bk.street;
      Bk.minX = st.xm ? xL[Bk.bi0] + K.xW[Bk.bi0] / 2 : gx0; Bk.maxX = st.xp ? xL[Bk.bi1 + 1] - K.xW[Bk.bi1 + 1] / 2 : gx1;
      Bk.minZ = st.zm ? zL[Bk.bj0] + K.zW[Bk.bj0] / 2 : gz0; Bk.maxZ = st.zp ? zL[Bk.bj1 + 1] - K.zW[Bk.bj1 + 1] / 2 : gz1;
      const kindOf = function (vertical, k) { return isMain(vertical, k) ? "main" : (vertical ? K.xK[k] : K.zK[k]); };
      Bk.sides = {
        xm: st.xm ? { kind: kindOf(true, Bk.bi0), vertical: true, k: Bk.bi0 } : null,
        xp: st.xp ? { kind: kindOf(true, Bk.bi1 + 1), vertical: true, k: Bk.bi1 + 1 } : null,
        zm: st.zm ? { kind: kindOf(false, Bk.bj0), vertical: false, k: Bk.bj0 } : null,
        zp: st.zp ? { kind: kindOf(false, Bk.bj1 + 1), vertical: false, k: Bk.bj1 + 1 } : null,
      };
    }
    // ---- THE ENDS: every street that reaches the grid edge runs on out of
    // town there (a road comes in, or a lane goes out)
    const ends = [];
    const gateAt = function (x, z, vertical) {
      for (const g of gs) {
        if (vertical ? (g.horiz || Math.abs(g.x - x) > 6) : (!g.horiz || Math.abs(g.z - z) > 6)) continue;
        if (Math.hypot(g.x - x, g.z - z) < 40) return g;
      }
      return null;
    };
    for (let i = 0; i <= NX; i++) {
      for (const e of [[0, -1, gz0], [NZ - 1, 1, gz1]]) {
        if (!segX(i, e[0])) continue;
        const g = gateAt(xL[i], e[2], true);
        ends.push({ x: xL[i], z: e[2], nx: 0, nz: e[1], vertical: true, k: i, w: K.xW[i], main: isMain(true, i), kind: isMain(true, i) ? "main" : K.xK[i], gate: !!g, side: e[1] < 0 ? "north" : "south" });
      }
    }
    for (let j = 0; j <= NZ; j++) {
      for (const e of [[0, -1, gx0], [NX - 1, 1, gx1]]) {
        if (!segZ(j, e[0])) continue;
        const g = gateAt(e[2], zL[j], false);
        ends.push({ x: e[2], z: zL[j], nx: e[1], nz: 0, vertical: false, k: j, w: K.zW[j], main: isMain(false, j), kind: isMain(false, j) ? "main" : K.zK[j], gate: !!g, side: e[1] < 0 ? "west" : "east" });
      }
    }
    // ---- THE EDGE STREETS: stretches of street along the town's edge (the
    // houses of the edge of town face them from outside)
    const edgeStreets = [];
    for (const i of [0, NX]) {
      for (let j = 0; j < NZ; j++) {
        if (!segX(i, j) || segX(i, j - 1)) continue;
        let j1 = j; while (segX(i, j1 + 1)) j1++;
        edgeStreets.push({ vertical: true, k: i, e: i === 0 ? gx0 : gx1, nx: i === 0 ? -1 : 1, nz: 0, a0: j === 0 ? gz0 : zL[j], a1: j1 + 1 === NZ ? gz1 : zL[j1 + 1], w: K.xW[i] });
      }
    }
    for (const j of [0, NZ]) {
      for (let i = 0; i < NX; i++) {
        if (!segZ(j, i) || segZ(j, i - 1)) continue;
        let i1 = i; while (segZ(j, i1 + 1)) i1++;
        edgeStreets.push({ vertical: false, k: j, e: j === 0 ? gz0 : gz1, nx: 0, nz: j === 0 ? -1 : 1, a0: i === 0 ? gx0 : xL[i], a1: i1 + 1 === NX ? gx1 : xL[i1 + 1], w: K.zW[j] });
      }
    }
    // the gates in the old shape (towngen and deal read side, aligned, k)
    const gOut = gs.map(function (g) {
      const vertical = !g.horiz, Ls = vertical ? xL : zL;
      let k = 0; for (let q = 1; q < Ls.length; q++) if (Math.abs(Ls[q] - g.along) < Math.abs(Ls[k] - g.along)) k = q;
      return { x: g.x, z: g.z, horiz: g.horiz, half: g.half, side: g.side, k: k, along: g.along,
        aligned: Math.abs(Ls[k] - g.along) <= 3.5, interior: k > 0 && k < Ls.length - 1, main: isMain(vertical, k) };
    });
    return { xLines: xL, zLines: zL, xW: K.xW, zW: K.zW, xSeg: K.xSeg, zSeg: K.zSeg, xKind: K.xK, zKind: K.zK,
      main: main, mainLines: mainLines, isMain: isMain, mainH: mainH, uMid: uMid, gates: gOut,
      rect: { minX: gx0, maxX: gx1, minZ: gz0, maxZ: gz1 }, blocks: blocks, ends: ends, edgeStreets: edgeStreets,
      segX: segX, segZ: segZ, SIDE_W: SIDE_W, MAIN_W: MAIN_W };
  }

  /* THE LOTS. o: { S (streets), footway, cx, cz }. Per block: a row of shop
     lots facing Main Street, rows of house lots facing the side and back
     streets, and gardens where nothing faces. A lot: { cx, cz, w, d, door
     {x,z,nx,nz}, doorSide, role "shop" | "house", zone, ring, t (metres
     along Main Street from its middle), rowEnd, mainV, bi, bj }. */
  function lots(o) {
    const S = o.S, FW = o.footway, out = [];
    const mainV = S.main.vertical;
    /* HOW MUCH OF MAIN STREET IS SHOPS: as many lots as the town has
       businesses for (o.shopsWanted), nearest the middle of the street; past
       them Main Street is houses, as a small town's is toward its ends. */
    let shopCut = Infinity;
    if (o.shopsWanted != null) {
      const ts = [];
      for (const Bk of S.blocks) {
        const sd = Bk.sides, ms = ["xm", "xp", "zm", "zp"].find(function (s) { return sd[s] && sd[s].kind === "main"; });
        if (!ms) continue;
        const along = ms === "zm" || ms === "zp";
        const a0 = along ? Bk.minX + (sd.xm ? FW : 0) : Bk.minZ + (sd.zm ? FW : 0), a1 = along ? Bk.maxX - (sd.xp ? FW : 0) : Bk.maxZ - (sd.zp ? FW : 0);
        const len = a1 - a0, n = len < 26 ? 1 : Math.max(1, Math.min(8, Math.floor(len / SHOP_F)));
        for (let k = 0; k < n; k++) ts.push(Math.abs(a0 + (len * (k + 0.5)) / n - S.uMid));
      }
      ts.sort(function (a, b) { return a - b; });
      if (ts.length > o.shopsWanted) shopCut = (ts[o.shopsWanted - 1] + ts[o.shopsWanted]) / 2;
    }
    for (const Bk of S.blocks) {
      const sd = Bk.sides;
      // the lot area: inside the footway on a street side, to the edge on an open one
      const X0 = Bk.minX + (sd.xm ? FW : 0), X1 = Bk.maxX - (sd.xp ? FW : 0), Z0 = Bk.minZ + (sd.zm ? FW : 0), Z1 = Bk.maxZ - (sd.zp ? FW : 0);
      if (X1 - X0 < 8 || Z1 - Z0 < 8) continue;
      const taken = [];
      const free = function (r) { for (const t of taken) if (r.x0 < t.x1 - 0.01 && r.x1 > t.x0 + 0.01 && r.z0 < t.z1 - 0.01 && r.z1 > t.z0 + 0.01) return false; return true; };
      const put = function (r, nx, nz, role, extra) {
        if (r.x1 - r.x0 < 8 || r.z1 - r.z0 < 8 || !free(r)) return null;
        taken.push(r);
        const lt = { cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0 };
        lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
        lt.doorSide = sideName(nx, nz);
        lt.role = role; lt.mainV = mainV; lt.bi = Bk.bi0; lt.bj = Bk.bj0;
        lt.zone = role === "house" ? "residential" : "commercial";
        lt.ring = role === "house" ? 2 : 1;
        lt.t = (mainV ? lt.cz : lt.cx) - S.uMid;
        if (extra) Object.assign(lt, extra);
        out.push(lt);
        return lt;
      };
      // a row along one side: `side` "xm" | "xp" | "zm" | "zp", depth, a0..a1 along it, frontage
      const row = function (side, dep, a0, a1, role, front) {
        const along = side === "zm" || side === "zp";               // the row runs along x
        const len = a1 - a0;
        if (len < 8 || dep < 8) return [];
        const n = role === "shop" ? (len < 26 ? 1 : Math.max(1, Math.min(8, Math.floor(len / SHOP_F)))) : Math.max(1, Math.round(len / front));
        const res = [];
        for (let k = 0; k < n; k++) {
          const b0 = a0 + (len * k) / n, b1 = a0 + (len * (k + 1)) / n;
          let r, nx = 0, nz = 0;
          if (along) { r = side === "zm" ? { x0: b0, x1: b1, z0: Z0, z1: Z0 + dep } : { x0: b0, x1: b1, z0: Z1 - dep, z1: Z1 }; nz = side === "zm" ? -1 : 1; }
          else { r = side === "xm" ? { x0: X0, x1: X0 + dep, z0: b0, z1: b1 } : { x0: X1 - dep, x1: X1, z0: b0, z1: b1 }; nx = side === "xm" ? -1 : 1; }
          const lt = put(r, nx, nz, role, role === "shop" ? { rowEnd: n === 1 ? 2 : k === 0 ? -1 : k === n - 1 ? 1 : 0 } : null);
          if (lt) res.push(lt);
        }
        return res;
      };
      const sides = ["xm", "xp", "zm", "zp"];
      const kindOf = function (s) { return sd[s] ? sd[s].kind : null; };
      const opp = { xm: "xp", xp: "xm", zm: "zp", zp: "zm" };
      const dpt = function (s) { return s === "zm" || s === "zp" ? Z1 - Z0 : X1 - X0; };        // depth across it
      // 1) Main Street's side: the shop row (the deepest it may be)
      const mainSide = sides.find(function (s) { return kindOf(s) === "main"; }) || null;
      let used = { xm: 0, xp: 0, zm: 0, zp: 0 };                    // how deep each side's row went
      if (mainSide) {
        const D = dpt(mainSide), back = kindOf(opp[mainSide]);
        const SD = D >= SHOP_D + 8 ? SHOP_D : D >= 20 ? D - (back ? 8 : 0) : D;
        if (SD >= 12) {
          const a0 = mainSide === "zm" || mainSide === "zp" ? X0 : Z0, a1 = mainSide === "zm" || mainSide === "zp" ? X1 : Z1;
          // the shop lots inside the cut, nearest the middle; houses past it
          const len = a1 - a0, n = len < 26 ? 1 : Math.max(1, Math.min(8, Math.floor(len / SHOP_F)));
          let s0 = -1, s1 = -2;
          for (let k = 0; k < n; k++) { const t = Math.abs(a0 + (len * (k + 0.5)) / n - S.uMid); if (t <= shopCut) { if (s0 < 0) s0 = k; s1 = k; } }
          if (s0 >= 0) {
            const sh = row(mainSide, Math.min(SD, D), a0 + (len * s0) / n, a0 + (len * (s1 + 1)) / n, "shop");
            // (a row cut short is still a row: its ends are where it meets a house, not a corner)
            for (const lt of sh) if (s1 - s0 + 1 < n) { const lo = s0 > 0, hi = s1 < n - 1; if (sh.length === 1) lt.rowEnd = lo && hi ? 0 : lo ? 1 : hi ? -1 : 2; else if (lt === sh[0] && lo) lt.rowEnd = 0; else if (lt === sh[sh.length - 1] && hi) lt.rowEnd = 0; }
          }
          const hf = HOUSE_F + 3 * h01(Bk.minX, Bk.maxZ, 23);
          if (s0 > 0 || s0 < 0) row(mainSide, Math.min(SD + 3, D), a0, s0 < 0 ? a1 : a0 + (len * s0) / n, "house", hf);
          if (s0 >= 0 && s1 < n - 1) row(mainSide, Math.min(SD + 3, D), a0 + (len * (s1 + 1)) / n, a1, "house", hf);
          used[mainSide] = Math.min(SD + (s0 >= 0 && s0 === 0 && s1 === n - 1 ? 0 : 3), D);
        }
      }
      // 2) the far side, if it is a street (a back street): houses facing it
      for (const s of sides) {
        if (s === mainSide || !kindOf(s) || kindOf(s) === "side") continue;
        const left = dpt(s) - used[opp[s]];
        if (left < 14) continue;
        const dep = Math.min(HOUSE_D, left >= 2 * 17 && kindOf(opp[s]) && kindOf(opp[s]) !== "main" ? left / 2 : left);
        const a0 = s === "zm" || s === "zp" ? X0 : Z0, a1 = s === "zm" || s === "zp" ? X1 : Z1;
        row(s, dep, a0, a1, "house", HOUSE_F + 3 * h01(Bk.minX + Bk.minZ, a0, 17));
        used[s] = dep;
      }
      // 3) the side streets at the block's ends: houses along them, in the
      // band left between the rows above
      for (const s of sides) {
        if (kindOf(s) !== "side") continue;
        const along = s === "zm" || s === "zp";
        // the band along this side, clear of the rows on the two sides across it
        const pa = along ? ["xm", "xp"] : ["zm", "zp"];
        const a0 = (along ? X0 : Z0) + used[pa[0]], a1 = (along ? X1 : Z1) - used[pa[1]];
        const both = kindOf(opp[s]) === "side";
        const dep = Math.min(HOUSE_D + 2, both ? dpt(s) / 2 : dpt(s) - 4);
        if (a1 - a0 < 14 || dep < 12) continue;
        // (a band that runs out to an open edge stops short of it: a garden at the end)
        const lo = a0, hi = a1 - (sd[pa[1]] ? 0 : 3);
        row(s, dep, lo, hi, "house", HOUSE_F + 4 * h01(a0, Bk.minX - Bk.minZ, 19));
      }
    }
    // the middle of Main Street builds higher than its ends
    const shops = out.filter(function (l) { return l.role === "shop"; }).sort(function (a, b) { return Math.abs(a.t) - Math.abs(b.t); });
    for (let k = 0; k < shops.length; k++) shops[k].ring = k < Math.ceil(shops.length / 2) ? 0 : 1;
    return out;
  }

  /* THE EDGE OF TOWN. o: { S, cx, cz, free(x0, x1, z0, z1) -> bool, salt,
     sites: { church, school, tower } (which the town has), gap (0..1) }.
     Every street that runs out of the town's edge, where no road comes in,
     goes on as a lane into the fields with the last houses of the town on
     it, facing the lane; a church closes the end of one street; the school
     and the water tower stand by a lane. Returns { lots (fringe: true, door
     to the lane), stubs [{ x0, z0, x1, z1, w, main }], sites [{ kind, x, z,
     w, d, nx, nz }], sheds [{ x, z, nx, nz, lot }] }. */
  function fringe(o) {
    const S = o.S, R = S.rect, salt = o.salt || 0, free = o.free || function () { return true; };
    const res = { lots: [], stubs: [], sites: [], sheds: [] };
    const want = o.sites || {};
    const taken = [];
    const clear = function (r, pad) {
      pad = pad || 0;
      for (const t of taken) if (r.maxX + pad > t.minX && r.minX - pad < t.maxX && r.maxZ + pad > t.minZ && r.minZ - pad < t.maxZ) return false;
      return free(r.minX - pad, r.maxX + pad, r.minZ - pad, r.maxZ + pad);
    };
    // a rect out from the edge at an end: `a` across the lane's line, `d` out from the edge
    const rectAt = function (e, aLo, aHi, dLo, dHi) {
      if (e.nz) { const z0 = e.z + e.nz * dLo, z1 = e.z + e.nz * dHi; return { minX: e.x + aLo, maxX: e.x + aHi, minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) }; }
      const x0 = e.x + e.nx * dLo, x1 = e.x + e.nx * dHi;
      return { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: e.z + aLo, maxZ: e.z + aHi };
    };
    const ends = S.ends.filter(function (e) { return !e.gate; })
      .sort(function (p, q) { return (q.main ? 1 : 0) - (p.main ? 1 : 0) || Math.hypot(p.x - o.cx, p.z - o.cz) - Math.hypot(q.x - o.cx, q.z - o.cz) || h01(p.x, p.z, salt + 3) - h01(q.x, q.z, salt + 3); });
    const site = function (kind, e, w, d, dLo) {
      const r = rectAt(e, -w / 2, w / 2, dLo, dLo + d);
      if (!clear(r, 1.5)) return false;
      taken.push(r);
      res.sites.push({ kind: kind, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ, nx: -e.nx, nz: -e.nz, side: e.side });
      return true;
    };
    // ---- a church closes the end of a street: Main Street's own if no road
    // comes in there, else the street nearest the middle of town
    let churchDone = !want.church;
    for (const e of ends) { if (!churchDone && site("church", e, 18, 30, VERGE + 1.5)) { churchDone = true; e.used = true; } }
    // ---- the lanes: most streets go on as one, with the last houses on it
    const laneOf = [];
    for (const e of ends) {
      if (e.used) continue;
      if (h01(e.x, e.z, salt + 5) < (e.main ? 0 : 0.12)) continue;
      const len = Math.min(FRINGE_MAX - 1, (e.main ? 31 : 26) + 10 * h01(e.x, e.z, salt + 7));
      const half = 2.75;
      const r = rectAt(e, -half - 0.5, half + 0.5, 0.2, len);
      if (!clear(r, 0)) continue;
      taken.push(r);
      const p = e.nz ? { x0: e.x, z0: e.z, x1: e.x, z1: e.z + e.nz * len } : { x0: e.x, z0: e.z, x1: e.x + e.nx * len, z1: e.z };
      const st = { x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, w: half * 2, main: e.main, side: e.side };
      res.stubs.push(st);
      laneOf.push({ e: e, len: len, half: half, stub: st });
    }
    // ---- the school and the water tower stand by a lane (the school's
    // front on it); a lane's other side gets the last houses
    const besideLane = function (L, sg, w, d, from) {
      // a rect beside lane L on side sg (+1 / -1 across the lane), `w` along the lane from `from` out, `d` deep
      const e = L.e, a0 = sg * (L.half + VERGE), a1 = sg * (L.half + VERGE + d);
      return rectAt(e, Math.min(a0, a1), Math.max(a0, a1), from, from + w);
    };
    const lotOn = function (L, r, sg, role) {
      const e = L.e;
      const lt = { cx: (r.minX + r.maxX) / 2, cz: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ,
        role: role || "house", fringe: true, zone: "residential", ring: 3, t: 0, side: e.side, onLane: true };
      // its door faces the lane: across the lane's line, back toward it
      const nx = e.nz ? -sg : 0, nz = e.nz ? 0 : -sg;
      lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
      lt.doorSide = sideName(nx, nz);
      return lt;
    };
    const siteBy = function (kind, w, d) {
      for (const L of laneOf.slice().sort(function (a, b) { return b.len - a.len; })) {
        for (const sg of [1, -1]) {
          if (L.len < w * 0.6) continue;
          const r = besideLane(L, sg, Math.min(w, L.len - 1), d, Math.max(0.5, L.len - Math.min(w, L.len - 1) - 0.5));
          if (!clear(r, 1)) continue;
          taken.push(r);
          const nx = L.e.nz ? -sg : 0, nz = L.e.nz ? 0 : -sg;
          res.sites.push({ kind: kind, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ, nx: nx, nz: nz, side: L.e.side });
          return true;
        }
      }
      return false;
    };
    if (want.school && !siteBy("school", 30, 32)) {
      // no lane long enough: the school closes a street end instead
      for (const e of ends) if (!e.used && !res.stubs.some(function (s) { return s.x0 === e.x && s.z0 === e.z; }) && site("school", e, 30, 32, VERGE + 1)) { e.used = true; break; }
    }
    // ---- along a street at the town's edge, the houses across it face in:
    //      a run of houses, then a field that comes up to the road, then houses
    const gap = o.gap == null ? 0.3 : o.gap;
    for (const es of S.edgeStreets || []) {
      let a = es.a0 + 2 + 4 * h01(es.e, es.a0, salt + 17);
      let field = h01(es.e, es.a1, salt + 18) < gap * 0.5;
      let n = 0;
      while (a < es.a1 - 16 && n++ < 40) {
        if (field) { a += 14 + 14 * h01(a, es.e, salt + 29); field = false; continue; }
        const f = 19 + 6 * h01(a, es.e, salt + 19);
        const aHi = Math.min(a + f, es.a1 - 1.5);
        if (aHi - a < 16) break;
        const d = 24 + Math.round(10 * h01(a, es.e, salt + 31));
        const o0 = es.e + (es.nx || es.nz) * VERGE, o1 = es.e + (es.nx || es.nz) * (VERGE + d);
        const r = es.nz ? { minX: a, maxX: aHi, minZ: Math.min(o0, o1), maxZ: Math.max(o0, o1) } : { minX: Math.min(o0, o1), maxX: Math.max(o0, o1), minZ: a, maxZ: aHi };
        if (!clear(r, 0.5)) { a += 6; continue; }
        taken.push(r);
        const lt = { cx: (r.minX + r.maxX) / 2, cz: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ,
          role: "house", fringe: true, zone: "residential", ring: 3, t: 0, side: sideName(es.nx, es.nz) };
        const nx = -es.nx, nz = -es.nz;
        lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
        lt.doorSide = sideName(nx, nz);
        res.lots.push(lt);
        if (h01(a, es.e, salt + 37) > 0.45 && d >= 27) {
          const back = (nx ? lt.w : lt.d) / 2 - 3.2, al = (h01(aHi, es.e, salt + 41) - 0.5) * ((nx ? lt.d : lt.w) - 6.8);
          res.sheds.push({ x: lt.cx - nx * back + (nx ? 0 : al), z: lt.cz - nz * back + (nx ? al : 0), nx: nx, nz: nz, lot: lt });
        }
        a = aHi + 0.6;
        if (h01(a, es.e, salt + 23) < gap * 0.45) field = true;
      }
    }
    // ---- the last houses: one each side of a lane, most lanes
    for (const L of laneOf) {
      for (const sg of [-1, 1]) for (let q = 0; q < 2; q++) {
        if (h01(L.e.x + sg + q * 3, L.e.z, salt + 9) > (q ? 0.6 : 0.85)) continue;
        const front = 17 + 5 * h01(L.e.x + q, L.e.z + sg, salt + 19), dep = 22 + Math.round(6 * h01(L.e.x - sg, L.e.z + q, salt + 12));
        const from = 1.0 + q * (front + 0.8);
        if (L.len - from < 16) continue;
        const r = besideLane(L, sg, Math.min(front, L.len - from - 1), dep, from);
        if (!clear(r, 0.5)) continue;
        taken.push(r);
        const lt = lotOn(L, r, sg);
        res.lots.push(lt);
        // a shed at the bottom of some gardens (the side away from the lane)
        if (h01(r.minX, r.minZ, salt + 37) > 0.4 && dep >= 24) {
          const nx = lt.door.nx, nz = lt.door.nz, back = (nx ? lt.w : lt.d) / 2 - 3.2;
          const al = (h01(r.maxX, r.maxZ, salt + 41) - 0.5) * ((nx ? lt.d : lt.w) - 6.8);
          res.sheds.push({ x: lt.cx - nx * back + (nx ? 0 : al), z: lt.cz - nz * back + (nx ? al : 0), nx: nx, nz: nz, lot: lt });
        }
      }
    }
    // ---- the first houses you pass coming in: beside each road into town,
    //      just outside it, facing the road (clear of the road's own verge)
    for (const e of S.ends) {
      if (!e.gate) continue;
      const g = S.gates.find(function (q) { return Math.hypot(q.x - e.x, q.z - e.z) < 40; });
      if (g && g.half > 8) continue;
      const half = (g && g.half ? g.half : 5.5) + 1.2;
      const L = { e: e, half: half, len: FRINGE_MAX - 1 };
      for (const sg of [-1, 1]) for (let q = 0; q < 2; q++) {
        if (h01(e.x + sg * 3, e.z + q * 5, salt + 43) > (q ? 0.55 : 0.85)) continue;
        const front = 17 + 5 * h01(e.x + q, e.z - sg, salt + 44), dep = 22 + Math.round(5 * h01(e.x - q, e.z + sg, salt + 45));
        const from = 1.0 + q * (front + 1.0);
        if (L.len - from < 16) continue;
        const r = besideLane(L, sg, Math.min(front, L.len - from - 1), dep, from);
        if (!clear(r, 0.5)) continue;
        taken.push(r);
        const lt = lotOn(L, r, sg);
        lt.onRoad = true;
        res.lots.push(lt);
      }
    }
    // ---- the water tower: by a lane, else on free ground at a corner of town
    if (want.tower && !siteBy("tower", 12, 12)) {
      const corners = [[R.minX, R.minZ, -1, -1], [R.maxX, R.minZ, 1, -1], [R.minX, R.maxZ, -1, 1], [R.maxX, R.maxZ, 1, 1]]
        .sort(function (a, b) { return h01(a[0], a[1], salt + 13) - h01(b[0], b[1], salt + 13); });
      for (const c of corners) {
        const x = c[0] + c[2] * 9, z = c[1] + c[3] * 9;
        const r = { minX: x - 6, maxX: x + 6, minZ: z - 6, maxZ: z + 6 };
        if (!clear(r, 1.5)) continue;
        taken.push(r);
        res.sites.push({ kind: "tower", x: x, z: z, w: 12, d: 12, nx: -c[2], nz: 0, side: "corner" });
        break;
      }
    }
    return res;
  }

  // the trades whose money is behind a counter, a cage or a glass case
  const VALUABLE = { bank: 1, casino: 1, jewelry: 1 };
  const PASSAGE = 3.0;     // the side passage a valuables shop keeps from its neighbour
  // cut a side passage out of a row lot on each side it has a neighbour
  function passage(lt) {
    if (!lt || lt.role !== "shop" || lt.rowEnd === 2) return;
    const lo = lt.rowEnd === 1 || lt.rowEnd === 0 ? PASSAGE : 0;    // a neighbour at the low end
    const hi = lt.rowEnd === -1 || lt.rowEnd === 0 ? PASSAGE : 0;   // ... at the high end
    if (lt.mainV) {
      const a0 = lt.cz - lt.d / 2 + lo, a1 = lt.cz + lt.d / 2 - hi;
      if (a1 - a0 < 11) return;
      lt.cz = (a0 + a1) / 2; lt.d = a1 - a0; lt.t += (lo - hi) / 2;
    } else {
      const a0 = lt.cx - lt.w / 2 + lo, a1 = lt.cx + lt.w / 2 - hi;
      if (a1 - a0 < 11) return;
      lt.cx = (a0 + a1) / 2; lt.w = a1 - a0; lt.t += (lo - hi) / 2;
    }
    lt.door.x = lt.cx + lt.door.nx * lt.w / 2; lt.door.z = lt.cz + lt.door.nz * lt.d / 2;
    lt.passage = { lo: lo, hi: hi };
  }

  /* A SECOND SHOP OF A TRADE HAS ITS OWN NAME. A town dealt the same name
     onto two, three or four shops ("GENERAL STORE" four times in Dry Gulch);
     the plan then kept one shop a name and the town lost the rest. Now a
     trade may have several shops, each under its own name: first the
     settlement's own names for the trade (city/settlements.js), then the
     town's name or a family name in front of the trade's. */
  const ARCH_OF = { food: "food", hardware: "store", bar: "bar", gas: "gas", hospital: "clinic", guns: "gunsmith", pawn: "pawn", clothing: "clothing", bank: "bank", casino: "casino" };
  const FAMILY = ["Miller", "Harlan", "Okafor", "Brennan", "Delgado", "Lindqvist", "Hale", "Moreno", "Whitaker", "Sato", "Abara", "Kowalski"];
  function variantName(base, kind, town, flavor, usedNames, k) {
    const upper = base === base.toUpperCase();
    const cased = function (s) { return upper ? s.toUpperCase() : s; };
    const ok = function (s) { return s && !usedNames[String(s).toLowerCase()]; };
    const F = CBZ.SETTLEMENT_FLAVORS || null, arch = ARCH_OF[kind];
    const pools = [];
    if (F && arch) { if (F[flavor] && F[flavor].biz && F[flavor].biz[arch]) pools.push(F[flavor].biz[arch]); if (F.generic && F.generic.biz && F.generic.biz[arch]) pools.push(F.generic.biz[arch]); }
    for (const pool of pools) for (let q = 0; q < pool.length; q++) { const s = cased(pool[(q + k) % pool.length]); if (ok(s)) return s; }
    const bare = String(base).replace(/^the\s+/i, "");
    const tn = String(town || "").replace(/\s+(city|village|town)$/i, "");
    // (the town's name in front, unless a word of it is in the name already: no "FOUNDRY FLATS FLATS MOTORS")
    const shares = String(tn).toLowerCase().split(/\s+/).some(function (w) { return w.length >= 4 && bare.toLowerCase().indexOf(w) >= 0; });
    if (tn && !shares && ok(cased(tn + " " + bare))) return cased(tn + " " + bare);
    for (let q = 0; q < FAMILY.length; q++) { const s = cased(FAMILY[(q + k * 5) % FAMILY.length] + "'s " + bare); if (ok(s)) return s; }
    for (const pre of ["North End ", "Old Town ", "East Side ", "West Side ", "Corner "]) if (ok(cased(pre + bare))) return cased(pre + bare);
    return cased(bare + " No. " + (k + 2));
  }

  /* WHO GOES WHERE. o: { lots (inner then fringe), comp (the settlement's
     composition: its anchors), prefabs, rng, cx, cz, S, density, wpick,
     kindOf(pick) -> the trade a shop pick will be, town, flavor }.
     Every shop lot on Main Street is a business (a main street is shop
     fronts, not gaps): the settlement's anchors, then every name the recipe
     has, then more branches of the trades the recipe weighs most, each
     under its own name. Returns { assign: Map(lot -> prefab), green: lot |
     null, deck }. */
  /* THE TOWN'S BUSINESSES, before a lot is cut (lots() sizes Main Street's
     shop rows from it). o: { comp, prefabs, cx, cz, n, kindOf }. The deck:
     the anchors every settlement of this kind has (a diner, a store, then
     what its size earns), then the recipe's own names, once each. The
     branches: each trade of the recipe's shopping street is in town as
     often as the recipe weighs it, plus one (a recipe's "GENERAL STORE",
     weighed 3, is four general stores: Dry Gulch had four before the plan
     and lost two). Call once: the anchors draw from the settlement's rng. */
  function deckOf(o) {
    const P = o.prefabs || {};
    const kindOf = o.kindOf || function (p) { return p.shopKind; };
    let anchors = [];
    if (o.comp && o.comp.planAnchors) {
      const dummy = [];
      for (let k = 0; k < Math.max(16, o.n || 0); k++) dummy.push({ cx: o.cx + k, cz: o.cz, zone: "commercial" });
      try { anchors = Array.from(o.comp.planAnchors(dummy, o.cx, o.cz).values()); } catch (e) { anchors = []; }
    }
    const isShop = function (p) { return p && !p.asset && (p.lotKind || "shop") === "shop"; };
    const deck = [], seen = {};
    const add = function (p) { const key = String(p.name || "").toLowerCase(); if (!key || seen[key]) return; seen[key] = 1; deck.push(p); };
    anchors.filter(isShop).forEach(add);
    (P.civic || []).filter(isShop).forEach(add);
    (P.commercial || []).filter(isShop).forEach(add);
    const homes = anchors.filter(function (p) { return p && !p.asset && p.lotKind === "home"; });
    const branches = branchesOf(P, kindOf);
    return { deck: deck, homes: homes, branches: branches, want: deck.length + branches.length + 1 };
  }
  // the recipe's shopping-street trades, each as often as it weighs, in turn
  // (no second bank, casino, clinic or filling station: one of each is the town's)
  function branchesOf(P, kindOf) {
    const isShop = function (p) { return p && !p.asset && (p.lotKind || "shop") === "shop"; };
    const trades = (P.commercial || []).filter(function (p) { const k = kindOf(p); return isShop(p) && k !== "gas" && k !== "bank" && k !== "casino" && k !== "hospital"; });
    const out = [];
    let maxW = 0; for (const p of trades) maxW = Math.max(maxW, Math.round(p.w || 1));
    for (let c = 0; c < maxW; c++) for (const p of trades) if (Math.round(p.w || 1) > c) out.push(p);
    return out;
  }

  function deal(o) {
    const rng = o.rng, P = o.prefabs || {}, wpick = o.wpick;
    const assign = new Map();
    const all = o.lots;
    const shops = all.filter(function (l) { return l.role === "shop"; });
    const houses = all.filter(function (l) { return l.role === "house" && !l.fringe; });
    const outer = all.filter(function (l) { return l.fringe; });
    const dist = function (l) { return Math.hypot(l.cx - o.cx, l.cz - o.cz); };
    const kindOf = o.kindOf || function (p) { return p.shopKind; };
    const D = o.deck || deckOf({ comp: o.comp, prefabs: P, cx: o.cx, cz: o.cz, n: all.length, kindOf: kindOf });
    const deck = D.deck, homes = D.homes;
    // ---- Main Street, from the middle out; the filling station takes the
    //      end of the street a road arrives at
    const free = shops.slice().sort(function (a, b) { return Math.abs(a.t) - Math.abs(b.t) || a.t - b.t; });
    const gate = (o.S.gates || []).filter(function (g) { return g.main; })[0] || null;
    const gateSign = gate ? (gate.side === "west" || gate.side === "north" ? -1 : 1) : 1;
    const spill = houses.slice().sort(function (a, b) { return dist(a) - dist(b); });   // if Main Street runs out
    const takeLot = function (p) {
      const kind = kindOf(p);
      if (kind === "gas" && free.length) {
        let bi = 0;
        for (let k = 1; k < free.length; k++) if (free[k].t * gateSign > free[bi].t * gateSign) bi = k;
        return free.splice(bi, 1)[0];
      }
      /* THE BANK STANDS ON ITS OWN. A bank, a casino or a jeweller in the
         row shared a party wall with the shop next door, and its teller
         windows (city/bank.js finds them by distance alone) could be cleared
         from inside the feed store through the wall. It takes the corner
         lot of a row, the end on a cross street, and keeps a side passage
         toward its one neighbour (PASSAGE): the corner bank of a small town. */
      if (VALUABLE[kind] && free.length) {
        let bi = -1;
        for (let k = 0; k < free.length && bi < 0; k++) if (free[k].rowEnd) bi = k;
        const lt = free.splice(bi < 0 ? 0 : bi, 1)[0];
        passage(lt);
        return lt;
      }
      // (a place with its own floor plan names the least frontage it fits: p.front)
      const wide = function (l) { return l.door && l.door.nx ? l.d : l.w; };
      if (p.front && free.length) {
        let bi = free.findIndex(function (l) { return wide(l) >= p.front; });
        if (bi < 0) bi = free.reduce(function (b, l, k) { return wide(l) > wide(free[b]) ? k : b; }, 0);
        return free.splice(bi, 1)[0];
      }
      if (free.length) return free.shift();
      return spill.length ? spill.shift() : null;
    };
    for (const p of deck) { const lt = takeLot(p); if (lt) assign.set(lt, p); }
    // ---- the green: the lot nearest the middle of Main Street that is left
    let green = null;
    if (free.length) green = free.shift();
    else { const cand = spill.filter(function (l) { return !assign.has(l); })[0]; if (cand) { green = cand; spill.splice(spill.indexOf(cand), 1); } }
    // ---- the rest of Main Street: the branches (deckOf), in turn so every
    //      trade gets its next one before any gets a third, each under its
    //      own name; a lot still left takes the next round. Two draws a lot.
    const usedNames = {};
    for (const p of deck) usedNames[String(p.name || "").toLowerCase()] = 1;
    const count = {};
    // (the trades as the town reads them now: a count was made before the trade table was)
    const BR = branchesOf(P, kindOf);
    const queue = BR.slice();
    const base = BR.slice();
    for (const lt of free) {
      rng(); rng();
      if (!queue.length) { if (!base.length) break; for (const p of base) queue.push(p); }
      const pick = queue.shift();
      const k = count[pick.name] = (count[pick.name] || 0) + 1;
      const name = variantName(String(pick.name || "Shop"), kindOf(pick), o.town, o.flavor, usedNames, k);
      usedNames[name.toLowerCase()] = 1;
      assign.set(lt, Object.assign({}, pick, { name: name, shopKind: kindOf(pick), branchOf: pick.name }));
    }
    // ---- the houses. The anchors' homes first (a settlement always has
    //      beds), then most lots are built on, and nearly every lot at
    //      the edge (its gaps are the fields the plan left between them).
    const dens = Math.max(0.6, Math.min(0.94, 0.55 + 0.55 * (o.density == null ? 0.6 : o.density)));
    const resid = (P.residential && P.residential.length ? P.residential : P.default) || [];
    const pool = houses.filter(function (l) { return !assign.has(l) && l !== green; });
    for (const hp of homes) { const lt = pool.pop(); if (lt) assign.set(lt, hp); }
    for (const lt of pool) {
      if (assign.has(lt)) continue;
      const r = rng(), pk = rng();
      if (r < dens) { const pick = wpick(resid, function () { return pk; }) || homes[0] || null; if (pick) assign.set(lt, pick); }
    }
    for (const lt of outer) {
      const r = rng(), pk = rng();
      if (r < 0.92) { const pick = wpick(resid, function () { return pk; }) || homes[0] || null; if (pick) assign.set(lt, pick); }
    }
    return { assign: assign, green: green, deck: deck };
  }

  /* A HUT VILLAGE'S PLAN. It was the town's table drawn in dirt, then (the
     second wave) its two inner lines: a plus of straight lanes with a yard
     in each quarter. People wear a track where they walk: in from the road,
     bending round to the meeting ground with its well, on through the
     village and out to the fields, and a second track off the meeting
     ground the other way. The compounds stand along the tracks where they
     fall, each facing the nearest. o: { R (the village's rect), gates (as
     gates() finds them), salt }. Returns { lanes [{ pts: [[x, z]...], half,
     main }], square { x, z, r }, entry { x, z, nx, nz, half, side }, lots
     [{ cx, cz, w, d, door, doorSide, zone, ring, laneGap }], records
     [{ x, z, vertical, len }] (each lane as straight stretches, for the
     records the world keeps) }. Pure: a position hash for every choice. */
  function villagePlan(o) {
    const R = o.R, salt = o.salt || 0;
    const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const H = function (a, b, s) { return h01(a, b, salt + s); };
    const HALF = 3.4;                                       // a track's worn half width
    // ---- the way in: where a road arrives, else the middle of the south side
    const g = (o.gates || [])[0] || null;
    let E, d0, side;
    if (g && g.horiz) { const w = g.x < cx; E = [w ? R.minX : R.maxX, clamp(g.z, R.minZ + 4, R.maxZ - 4)]; d0 = [w ? 1 : -1, 0]; side = w ? "west" : "east"; }
    else if (g) { const n = g.z < cz; E = [clamp(g.x, R.minX + 4, R.maxX - 4), n ? R.minZ : R.maxZ]; d0 = [0, n ? 1 : -1]; side = n ? "north" : "south"; }
    else { E = [cx + (H(cx, cz, 1) - 0.5) * 20, R.maxZ]; d0 = [0, -1]; side = "south"; }
    const lat = [-d0[1], d0[0]];
    const spanIn = d0[0] ? R.maxX - R.minX : R.maxZ - R.minZ, spanLat = d0[0] ? R.maxZ - R.minZ : R.maxX - R.minX;
    const at = function (u, v) { return [E[0] + d0[0] * u + lat[0] * v, E[1] + d0[1] * u + lat[1] * v]; };
    const vE = (d0[0] ? E[1] - cz : E[0] - cx) * (d0[0] ? lat[1] : lat[0]);   // the entry's lateral offset from the middle
    // ---- the meeting ground: past the middle a little, off to one side
    const sv = H(cx, cz, 2) < 0.5 ? -1 : 1;
    const uC = spanIn * (0.48 + 0.08 * H(cx, cz, 3)), vC = -vE + sv * (6 + 8 * H(cz, cx, 4));
    const C = at(uC, vC);
    const sqR = 9 + 3 * H(cx, cz, 5);
    // ---- a second road in: on the far side the main track leaves by it, on
    //      a side between the second track does
    let g2far = null, g2side = null;
    const entries = [];
    for (const q of (o.gates || []).slice(1)) {
      const P2 = q.horiz ? [q.x < cx ? R.minX : R.maxX, clamp(q.z, R.minZ + 4, R.maxZ - 4)] : [clamp(q.x, R.minX + 4, R.maxX - 4), q.z < cz ? R.minZ : R.maxZ];
      const n2 = q.horiz ? [q.x < cx ? 1 : -1, 0] : [0, q.z < cz ? 1 : -1];
      if (Math.hypot(P2[0] - E[0], P2[1] - E[1]) > 12 && entries.length < 1) entries.push({ x: P2[0], z: P2[1], nx: n2[0], nz: n2[1], half: q.half || 5.5 });
      const u2 = (P2[0] - E[0]) * d0[0] + (P2[1] - E[1]) * d0[1], v2 = (P2[0] - E[0]) * lat[0] + (P2[1] - E[1]) * lat[1];
      if (u2 > spanIn - 2 && !g2far) g2far = { u: u2, v: v2, p: P2 };
      else if (u2 > 2 && u2 < spanIn - 2 && !g2side) g2side = { u: u2, v: v2, p: P2 };
    }
    // ---- the main track: in from the road, bending to the meeting ground,
    //      on through to the far edge at its own place (or the far road's)
    const vX = g2far ? g2far.v : clamp(vC + sv * (10 + 12 * H(cx, cz, 6)), -spanLat / 2 + 14 - vE, spanLat / 2 - 14 - vE);
    const main = [at(0, 0), at(10, 0), at(uC * 0.55, (vC) * 0.45 + sv * 3), at(uC, vC), at(uC + (spanIn - uC) * 0.55, (vC + vX) / 2 - sv * 4), at(spanIn, vX)];
    // ---- the second track: off the meeting ground toward the side with more room, out to the fields
    let room = spanLat / 2 - Math.abs(vE + vC);
    const sb = g2side ? (g2side.v > vC ? 1 : -1) : (vE + vC) * sv > 0 ? -sv : sv;   // away from the side the ground leans to (or to the side road)
    const vB = g2side ? g2side.v : (sb > 0 ? spanLat / 2 : -spanLat / 2) - vE;
    const uB = g2side ? g2side.u : clamp(uC + (H(cz, cx, 7) - 0.5) * spanIn * 0.5, 14, spanIn - 14);
    if (g2side) room = 99;
    const branch = [at(uC, vC), at(uC + (uB - uC) * 0.35, vC + (vB - vC) * 0.4), at(uB, vC + (vB - vC) * 0.78), at(g2side ? uB : uB + (H(cx, cz, 8) - 0.5) * 8, vB)];
    // a smooth track through its points (centripetal enough: Catmull-Rom, every ~2 m)
    const smooth = function (P) {
      const out = [];
      for (let i = 0; i + 1 < P.length; i++) {
        const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
        const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
        for (let k = 0; k < n; k++) {
          const t = k / n, t2 = t * t, t3 = t2 * t;
          const f = function (a, b, c, d) { return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
          out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
        }
      }
      out.push(P[P.length - 1].slice());
      return out;
    };
    const lanes = [{ pts: smooth(main), half: HALF, main: true }];
    if (room > 20 || g2side) lanes.push({ pts: smooth(branch), half: HALF * 0.85, main: false });
    // ensure every secondary gate in entries connects directly to the track network
    for (const en of entries) {
      let md = 1e9;
      for (const L of lanes) for (const p of L.pts) md = Math.min(md, Math.hypot(p[0] - en.x, p[1] - en.z));
      if (md > 1.5) {
        const mid = [(C[0] + en.x) / 2, (C[1] + en.z) / 2];
        lanes.push({ pts: smooth([C, mid, [en.x, en.z]]), half: HALF * 0.85, main: false });
      }
    }
    // ---- exact closest point on any track segment + straight-footpath clearance
    const nearestSegPt = function (x, z) {
      let best = { d: 1e9, pt: null, L: null };
      for (const L of lanes) {
        const P = L.pts;
        for (let i = 0; i + 1 < P.length; i++) {
          const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1];
          const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
          const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
          const qx = ax + dx * t, qz = az + dz * t;
          const d = Math.hypot(x - qx, z - qz);
          if (d < best.d) best = { d: d, pt: [qx, qz], L: L };
        }
      }
      return best;
    };
    const segHitsRect = function (ax, az, bx, bz, r) {
      const x0 = r.minX - 0.2, x1 = r.maxX + 0.2, z0 = r.minZ - 0.2, z1 = r.maxZ + 0.2;
      const dx = bx - ax, dz = bz - az;
      let t0 = 0, t1 = 1;
      const clip = function (p0, q0) {
        if (Math.abs(p0) < 1e-9) return q0 >= 0;
        const t = q0 / p0;
        if (p0 < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
        return true;
      };
      return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az);
    };
    const placed = [];
    const pathClear = function (ax, az, bx, bz, ownIdx) {
      for (let i = 0; i < placed.length; i++) {
        if (i === ownIdx) continue;
        if (segHitsRect(ax, az, bx, bz, placed[i])) return false;
      }
      return true;
    };
    // ---- the compounds, where they fall along the tracks
    const lots = [];
    const fits = function (r) {
      if (r.minX < R.minX + 1 || r.maxX > R.maxX - 1 || r.minZ < R.minZ + 1 || r.maxZ > R.maxZ - 1) return false;
      for (const q of placed) if (r.maxX + 1.6 > q.minX && r.minX - 1.6 < q.maxX && r.maxZ + 1.6 > q.minZ && r.minZ - 1.6 < q.maxZ) return false;
      // clear of the meeting ground and of every track
      const ex = Math.max(r.minX - C[0], 0, C[0] - r.maxX), ez = Math.max(r.minZ - C[1], 0, C[1] - r.maxZ);
      if (Math.hypot(ex, ez) < sqR + 2) return false;
      for (const L of lanes) for (const p of L.pts) {
        const px = Math.max(r.minX - p[0], 0, p[0] - r.maxX), pz = Math.max(r.minZ - p[1], 0, p[1] - r.maxZ);
        if (Math.hypot(px, pz) < L.half + 1.4) return false;
      }
      return true;
    };
    for (const L of lanes) {
      const P = L.pts;
      let s = 0, next = L.main ? 9 : 12, sideFlip = H(P[0][0], P[0][1], 9) < 0.5 ? 1 : -1;
      for (let i = 1; i < P.length; i++) {
        s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        if (s < next) continue;
        const tx = P[i][0] - P[i - 1][0], tz = P[i][1] - P[i - 1][1], tl = Math.hypot(tx, tz) || 1;
        const nx = -tz / tl, nz = tx / tl;
        for (const sg of [sideFlip, -sideFlip]) {
          if (sg === -sideFlip && H(P[i][0], P[i][1], 10) < 0.2) continue;      // the other side too, mostly
          const w = 10.5 + 5 * H(P[i][0] + sg, P[i][1], 11), d = 10.5 + 5 * H(P[i][0], P[i][1] - sg, 12);
          for (const gap of [2.4, 4.5, 7, 10.5]) {
            const off = L.half + gap + (Math.abs(nx) > Math.abs(nz) ? w : d) / 2;
            const ccx = P[i][0] + nx * sg * off, ccz = P[i][1] + nz * sg * off;
            const r = { minX: ccx - w / 2, maxX: ccx + w / 2, minZ: ccz - d / 2, maxZ: ccz + d / 2 };
            if (!fits(r)) continue;
            // its door faces the nearest track, on the dominant axis
            const nb = nearestSegPt(ccx, ccz);
            const dx = nb.pt[0] - ccx, dz = nb.pt[1] - ccz;
            const dnx = Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) || 1 : 0, dnz = dnx ? 0 : Math.sign(dz) || 1;
            const lt = { cx: ccx, cz: ccz, w: w, d: d };
            lt.door = { x: ccx + dnx * w / 2, z: ccz + dnz * d / 2, nx: dnx, nz: dnz };
            lt.doorSide = sideName(dnx, dnz);
            const tgt = nearestSegPt(lt.door.x, lt.door.z);
            const target = tgt.pt;
            if (!pathClear(lt.door.x, lt.door.z, target[0], target[1], -1)) continue;
            placed.push(r);
            const nearSq = Math.hypot(ccx - C[0], ccz - C[1]) < sqR + 18;
            lt.zone = nearSq ? "commercial" : "residential"; lt.ring = nearSq ? 0 : 1;
            lt.laneTarget = { x: target[0], z: target[1] };
            lt.laneGap = Math.hypot(target[0] - lt.door.x, target[1] - lt.door.z);
            lots.push(lt);
            break;
          }
        }
        sideFlip = -sideFlip;
        next = s + 9 + 5 * H(P[i][0], P[i][1], 13);
      }
    }
    // ---- round the meeting ground, compounds facing onto it
    for (let q = 0; q < 8; q++) {
      const ang = (q / 8) * Math.PI * 2 + H(cx, cz, 14) * 0.8;
      const w = 11 + 5 * H(q, cx, 15), d = 11 + 5 * H(q, cz, 16);
      const ux = Math.cos(ang), uz = Math.sin(ang);
      const off = sqR + 2.5 + Math.max(Math.abs(ux) * w, Math.abs(uz) * d) / 2;
      const ccx = C[0] + ux * off, ccz = C[1] + uz * off;
      const r = { minX: ccx - w / 2, maxX: ccx + w / 2, minZ: ccz - d / 2, maxZ: ccz + d / 2 };
      if (!fits(r)) continue;
      const dnx = Math.abs(ux) >= Math.abs(uz) ? -Math.sign(ux) : 0, dnz = dnx ? 0 : -Math.sign(uz);
      const lt = { cx: ccx, cz: ccz, w: w, d: d, zone: "commercial", ring: 0 };
      lt.door = { x: ccx + dnx * w / 2, z: ccz + dnz * d / 2, nx: dnx, nz: dnz };
      lt.doorSide = sideName(dnx, dnz);
      const target = [C[0] + ux * sqR, C[1] + uz * sqR];
      if (!pathClear(lt.door.x, lt.door.z, target[0], target[1], -1)) continue;
      placed.push(r);
      lt.laneTarget = { x: target[0], z: target[1] };
      lt.laneGap = Math.hypot(target[0] - lt.door.x, target[1] - lt.door.z);
      lots.push(lt);
    }
    // ---- and behind them, compounds on a footpath of their own: wherever
    //      the ground between the tracks is free, within a short walk of one
    for (let gx = R.minX + 9; gx < R.maxX - 8; gx += 14) for (let gz = R.minZ + 9; gz < R.maxZ - 8; gz += 14) {
      const jx = gx + (H(gx, gz, 17) - 0.5) * 6, jz = gz + (H(gz, gx, 18) - 0.5) * 6;
      const w = 10 + 4 * H(jx, jz, 19), d = 10 + 4 * H(jz, jx, 20);
      const r = { minX: jx - w / 2, maxX: jx + w / 2, minZ: jz - d / 2, maxZ: jz + d / 2 };
      const nb = nearestSegPt(jx, jz);
      if (nb.d > 16 || !fits(r)) continue;
      const dx = nb.pt[0] - jx, dz = nb.pt[1] - jz;
      const dnx = Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) || 1 : 0, dnz = dnx ? 0 : Math.sign(dz) || 1;
      const lt = { cx: jx, cz: jz, w: w, d: d, zone: "residential", ring: 1 };
      lt.door = { x: jx + dnx * w / 2, z: jz + dnz * d / 2, nx: dnx, nz: dnz };
      lt.doorSide = sideName(dnx, dnz);
      const target = nearestSegPt(lt.door.x, lt.door.z).pt;
      if (!pathClear(lt.door.x, lt.door.z, target[0], target[1], -1)) continue;
      placed.push(r);
      lt.laneTarget = { x: target[0], z: target[1] };
      lt.laneGap = Math.hypot(target[0] - lt.door.x, target[1] - lt.door.z);
      lots.push(lt);
    }
    // ---- the tracks as straight stretches (the world's road records are
    //      straight: each stretch runs where the track mostly runs, split at
    //      22 m length or 3.5 m lateral chord deviation)
    const records = [];
    for (const L of lanes) {
      const P = L.pts;
      let k0 = 0;
      while (k0 < P.length - 1) {
        const horiz = Math.abs(P[k0 + 1][0] - P[k0][0]) >= Math.abs(P[k0 + 1][1] - P[k0][1]);
        let k1 = k0 + 1;
        while (k1 + 1 < P.length) {
          const nk = k1 + 1;
          if ((Math.abs(P[nk][0] - P[k1][0]) >= Math.abs(P[nk][1] - P[k1][1])) !== horiz) break;
          const ax = P[k0][0], az = P[k0][1], bx = P[nk][0], bz = P[nk][1];
          const clen = Math.hypot(bx - ax, bz - az);
          if (clen > 22) break;
          let maxDev = 0;
          if (clen > 1e-4) {
            for (let k = k0 + 1; k < nk; k++) {
              const dev = Math.abs((P[k][0] - ax) * (bz - az) - (P[k][1] - az) * (bx - ax)) / clen;
              if (dev > maxDev) maxDev = dev;
            }
          }
          if (maxDev > 3.5) break;
          k1 = nk;
        }
        const a = P[k0], b = P[k1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 4) {
          let sum = 0; for (let k = k0; k <= k1; k++) sum += horiz ? P[k][1] : P[k][0];
          const c = sum / (k1 - k0 + 1);
          records.push(horiz ? { x: (a[0] + b[0]) / 2, z: c, vertical: false, len: Math.abs(b[0] - a[0]), w: L.half * 2, main: L.main }
                             : { x: c, z: (a[1] + b[1]) / 2, vertical: true, len: Math.abs(b[1] - a[1]), w: L.half * 2, main: L.main });
        }
        k0 = k1;
      }
    }
    const entry = { x: E[0], z: E[1], nx: d0[0], nz: d0[1], half: g ? g.half || 5.5 : 5.5, side: side };
    return { lanes: lanes, square: { x: C[0], z: C[1], r: sqR }, entry: entry, entries: [entry].concat(g2far || g2side ? entries : []),
      lots: lots, records: records };
  }

  CBZ.townPlan = { qualifies: qualifies, gates: gates, streets: streets, lots: lots, fringe: fringe, deal: deal, deckOf: deckOf, blocksOf: blocksOf, variantName: variantName, villagePlan: villagePlan,
    SIDE_W: SIDE_W, MAIN_W: MAIN_W, VERGE: VERGE };
})(typeof window !== "undefined" ? window : globalThis);

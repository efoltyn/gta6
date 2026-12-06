/* ============================================================
   city/townplan.js — THE PLAN OF A SMALL TOWN (pure data, no THREE).

   What a small town was (the layout sweep, 2026-12): a table of blocks on a
   rectangle of asphalt. Every street was the same 12 m road, the same road
   ran round all four sides, the middle block was a green, each other block
   was cut in halves by a coin toss and half the lots stayed empty, and the
   town stopped at its outer kerb with grass against it.

   What it is now:
     STREETS    one MAIN STREET, the grid line the road into town arrives on
                (so the road becomes the street), 12.6 m with kerbside
                parking. Every other street is a 7.4 m residential street.
                The outer streets keep their outer edge where it was, so every
                road that docks on the town still meets it flush.
     LOTS       the blocks on Main Street are cut into a row of shop lots
                facing it, side by side, with houses or yards behind; every
                other block is two rows of house lots, back to back, facing
                the streets that run with Main.
     WHO GOES   every business the town is known for is dealt onto Main
     WHERE      Street once (the settlement's anchors, then the recipe's own
                names), the diner and the store at the middle, the filling
                station at the end you arrive at. One lot is the town green.
     THE EDGE   past the outer streets: house lots facing in, of uneven
                depth, with gaps where a field comes up to the road; short
                lanes that run out and stop; a church at the end of a street,
                a school, a water tower. Nothing is placed where a road, a
                river, another place or a slope already is.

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
  const HOUSE_F = 20;      // a house lot's frontage, about
  const VERGE = 2.6;       // grass between an outer street's edge and a lot line
  const FRINGE_MAX = 37;   // nothing of the town stands further out than this
                           // (the countryside plans its farms from 40 m)

  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453;
    return v - Math.floor(v);
  }
  function sideName(nx, nz) {
    if (Math.abs(nx) > Math.abs(nz)) return nx > 0 ? "east" : "west";
    return nz > 0 ? "south" : "north";
  }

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

  /* THE STREETS. o: { cols, rows, BW, BD, ROAD, cx, cz, pattern, gates }.
     Returns the street lines, their widths, which one is Main, and each
     gate's side and line. */
  function streets(o) {
    const cols = o.cols, rows = o.rows, ROAD = o.ROAD;
    const lay = function (n, B, c) { const p = []; for (let k = 0; k <= n; k++) p.push(c - (n * (B + ROAD)) / 2 + k * (B + ROAD)); return p; };
    const xA = lay(cols, o.BW, o.cx), zA = lay(rows, o.BD, o.cz);
    const nearest = function (L, v) { let b = 0; for (let k = 1; k < L.length; k++) if (Math.abs(L[k] - v) < Math.abs(L[b] - v)) b = k; return b; };
    // each gate: the side it is on, the line it would run on into town
    const gs = [];
    for (const g of o.gates || []) {
      const side = g.horiz ? (g.x < o.cx ? "west" : "east") : (g.z < o.cz ? "north" : "south");
      const L = g.horiz ? zA : xA, v = g.horiz ? g.z : g.x, k = nearest(L, v);
      gs.push({ x: g.x, z: g.z, horiz: g.horiz, half: g.half || 5.5, side: side, k: k, along: v,
        aligned: Math.abs(L[k] - v) <= 3.5, interior: k > 0 && k < L.length - 1 });
    }
    // Main Street: the line a road arrives on, an inner one before an outer
    let main = null;
    const best = gs.filter(function (g) { return g.aligned; }).sort(function (a, b) { return (b.interior ? 1 : 0) - (a.interior ? 1 : 0); })[0];
    if (best) main = { vertical: !best.horiz, k: best.k };
    if (!main) {
      if (rows >= 2 || cols < 2) main = { vertical: false, k: rows >= 2 ? (rows / 2) | 0 : 0 };
      else main = { vertical: true, k: (cols / 2) | 0 };
    }
    const xW = [], zW = [], xL = [], zL = [];
    const place = function (A, n, vertical, W, Lout) {
      for (let k = 0; k <= n; k++) {
        const w = main.vertical === vertical && main.k === k ? MAIN_W : SIDE_W;
        W.push(w);
        // an outer street keeps its outer edge: what docks on the town still does
        Lout.push(k === 0 ? A[0] - ROAD / 2 + w / 2 : k === n ? A[n] + ROAD / 2 - w / 2 : A[k]);
      }
    };
    place(xA, cols, true, xW, xL);
    place(zA, rows, false, zW, zL);
    return { xLines: xL, zLines: zL, xW: xW, zW: zW, main: main, gates: gs,
      rect: { minX: xA[0] - ROAD / 2, maxX: xA[cols] + ROAD / 2, minZ: zA[0] - ROAD / 2, maxZ: zA[rows] + ROAD / 2 },
      SIDE_W: SIDE_W, MAIN_W: MAIN_W };
  }

  /* THE LOTS INSIDE THE STREETS. o: { S (streets), cols, rows, footway, cx,
     cz }. A lot: { cx, cz, w, d, door {x,z,nx,nz}, doorSide, role "shop" |
     "house" | "yard", zone, ring, t (metres along Main from the middle of
     town; shop lots only matter) }. */
  function lots(o) {
    const S = o.S, FW = o.footway, mainV = S.main.vertical, mk = S.main.k, out = [];
    const mainC = mainV ? S.xLines[mk] : S.zLines[mk];
    const cA = mainV ? o.cz : o.cx;
    for (let i = 0; i < o.cols; i++) for (let j = 0; j < o.rows; j++) {
      const x0 = S.xLines[i] + S.xW[i] / 2 + FW, x1 = S.xLines[i + 1] - S.xW[i + 1] / 2 - FW;
      const z0 = S.zLines[j] + S.zW[j] / 2 + FW, z1 = S.zLines[j + 1] - S.zW[j + 1] / 2 - FW;
      // a along Main, p across it
      const a0 = mainV ? z0 : x0, a1 = mainV ? z1 : x1, p0 = mainV ? x0 : z0, p1 = mainV ? x1 : z1;
      const bp = mainV ? i : j;
      const s = bp === mk - 1 ? 1 : bp === mk ? -1 : 0;       // which way Main lies from this block
      const L = a1 - a0, D = p1 - p0;
      if (L < 8 || D < 8) continue;
      const put = function (aLo, aHi, pLo, pHi, face, role) {
        const lt = mainV ? { cx: (pLo + pHi) / 2, cz: (aLo + aHi) / 2, w: pHi - pLo, d: aHi - aLo }
                         : { cx: (aLo + aHi) / 2, cz: (pLo + pHi) / 2, w: aHi - aLo, d: pHi - pLo };
        const nx = mainV ? face : 0, nz = mainV ? 0 : face;
        lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
        lt.doorSide = sideName(nx, nz);
        lt.role = role; lt.t = (aLo + aHi) / 2 - cA; lt.bi = i; lt.bj = j;
        lt.zone = role === "house" ? "residential" : "commercial";
        lt.ring = role === "house" ? 2 : 1;
        out.push(lt);
        return lt;
      };
      // (rowEnd: which end of its row a lot is, where a cross street runs:
      // -1 the low end, 1 the high end, 2 both, 0 a lot between two others)
      const row = function (pLo, pHi, face, role, n) {
        for (let k = 0; k < n; k++) {
          const lt = put(a0 + (L * k) / n, a0 + (L * (k + 1)) / n, pLo, pHi, face, role);
          lt.rowEnd = n === 1 ? 2 : k === 0 ? -1 : k === n - 1 ? 1 : 0;
          lt.mainV = mainV;
        }
      };
      const nH = Math.max(1, Math.round(L / HOUSE_F));
      if (s) {
        // a block on Main Street: the shop row, and what is behind it
        const SD = D >= SHOP_D + 6 ? SHOP_D : D, rear = D - SD;
        const n = L < 26 ? 1 : Math.max(2, Math.min(3, Math.floor(L / SHOP_F)));
        row(s > 0 ? p1 - SD : p0, s > 0 ? p1 : p0 + SD, s, "shop", n);
        const r0 = s > 0 ? p0 : p0 + SD, r1 = s > 0 ? p1 - SD : p1;
        if (rear >= 17) row(r0, r1, -s, "house", nH);                    // houses on the street behind
        else if (rear >= 6) put(a0, a1, r0, r1, -s, "yard");             // the yards behind the shops
      } else if (D >= 32) {
        const mid = (p0 + p1) / 2;
        row(p0, mid, -1, "house", nH);
        row(mid, p1, 1, "house", nH);
      } else row(p0, p1, mainC > (p0 + p1) / 2 ? 1 : -1, "house", nH);
    }
    // the middle of Main Street builds higher than its ends
    const shops = out.filter(function (l) { return l.role === "shop"; }).sort(function (a, b) { return Math.abs(a.t) - Math.abs(b.t); });
    for (let k = 0; k < shops.length; k++) shops[k].ring = k < Math.ceil(shops.length / 2) ? 0 : 1;
    return out;
  }

  /* THE EDGE OF TOWN. o: { S, cx, cz, free(x0, x1, z0, z1) -> bool, salt,
     sites: { church, school, tower } (which the town has), gap (0..1, how
     often a field comes up to the street) }.
     Returns { lots (house lots outside the outer streets, door facing in,
     `fringe: true`), stubs [{ x0, z0, x1, z1, w, main }] (lanes that run out
     from a street's end), sites [{ kind, x, z, w, d, nx, nz }] (nx, nz: the
     way its front faces, toward town), sheds [{ x, z, ry }] }. */
  function fringe(o) {
    const S = o.S, R = S.rect, salt = o.salt || 0, free = o.free || function () { return true; };
    const res = { lots: [], stubs: [], sites: [], sheds: [] };
    const want = o.sites || {};
    const gap = o.gap == null ? 0.3 : o.gap;
    // the four sides: outward normal, the edge, the run along it
    const SIDES = [
      { name: "north", nx: 0, nz: -1, e: R.minZ, a0: R.minX, a1: R.maxX, lines: S.xLines, widths: S.xW, vertical: true },
      { name: "south", nx: 0, nz: 1, e: R.maxZ, a0: R.minX, a1: R.maxX, lines: S.xLines, widths: S.xW, vertical: true },
      { name: "west", nx: -1, nz: 0, e: R.minX, a0: R.minZ, a1: R.maxZ, lines: S.zLines, widths: S.zW, vertical: false },
      { name: "east", nx: 1, nz: 0, e: R.maxX, a0: R.minZ, a1: R.maxZ, lines: S.zLines, widths: S.zW, vertical: false },
    ];
    // a rect on a side: `a` along it, `d` metres out from the edge
    const rectOf = function (sd, aLo, aHi, dLo, dHi) {
      if (sd.nz) { const z0 = sd.e + sd.nz * dLo, z1 = sd.e + sd.nz * dHi; return { minX: aLo, maxX: aHi, minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) }; }
      const x0 = sd.e + sd.nx * dLo, x1 = sd.e + sd.nx * dHi;
      return { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: aLo, maxZ: aHi };
    };
    const taken = [];
    const clear = function (r, pad) {
      pad = pad || 0;
      for (const t of taken) if (r.maxX + pad > t.minX && r.minX - pad < t.maxX && r.maxZ + pad > t.minZ && r.minZ - pad < t.maxZ) return false;
      return free(r.minX - pad, r.maxX + pad, r.minZ - pad, r.maxZ + pad);
    };
    // where nothing may stand on a side: the mouth of every road that arrives
    for (const sd of SIDES) {
      sd.keep = [];
      for (const g of S.gates) if (g.side === sd.name) sd.keep.push([g.along - g.half - 5, g.along + g.half + 5]);
    }
    const kept = function (sd, aLo, aHi) { for (const k of sd.keep) if (aHi > k[0] && aLo < k[1]) return true; return false; };
    const gateAt = function (sd, a) { for (const g of S.gates) if (g.side === sd.name && Math.abs(g.along - a) < g.half + 4) return true; return false; };

    // ---- the ends of the streets: a church closes one, the rest run out as lanes
    const ends = [];
    for (const sd of SIDES) {
      for (let k = 1; k < sd.lines.length - 1; k++) {          // inner streets only
        if (gateAt(sd, sd.lines[k])) continue;
        const isMain = S.main.vertical === sd.vertical && S.main.k === k;
        ends.push({ sd: sd, a: sd.lines[k], w: sd.widths[k], main: isMain, k: k,
          mid: Math.abs(sd.lines[k] - (sd.a0 + sd.a1) / 2) });
      }
    }
    // Main Street's own end first, then the streets nearest the middle
    ends.sort(function (p, q) { return (q.main ? 1 : 0) - (p.main ? 1 : 0) || p.mid - q.mid || (h01(p.a, p.sd.e, salt + 3) - h01(q.a, q.sd.e, salt + 3)); });
    const site = function (kind, sd, aMid, w, d, dLo) {
      const r = rectOf(sd, aMid - w / 2, aMid + w / 2, dLo, dLo + d);
      if (kept(sd, aMid - w / 2 - 2, aMid + w / 2 + 2) || !clear(r, 1.5)) return false;
      taken.push(r); sd.keep.push([aMid - w / 2 - 1, aMid + w / 2 + 1]);
      res.sites.push({ kind: kind, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ, nx: -sd.nx, nz: -sd.nz, side: sd.name });
      return true;
    };
    let churchDone = !want.church;
    for (const e of ends) {
      if (!churchDone && site("church", e.sd, e.a, 18, 30, VERGE + 1.5)) { churchDone = true; e.used = true; }
    }
    for (const e of ends) {
      if (e.used) continue;
      // a lane out to the fields: most streets have one, of its own length
      if (h01(e.a, e.sd.e, salt + 5) < (e.main ? 0 : 0.25)) continue;
      const len = Math.min(FRINGE_MAX - 1, (e.main ? 31 : 24) + 12 * h01(e.a, e.sd.e, salt + 7));
      const half = 2.75;
      const r = rectOf(e.sd, e.a - half - 0.5, e.a + half + 0.5, 0.2, len);
      if (!clear(r, 0)) continue;
      taken.push(r); e.sd.keep.push([e.a - half - 2.5, e.a + half + 2.5]);
      const p = e.sd.nz ? { x0: e.a, z0: e.sd.e, x1: e.a, z1: e.sd.e + e.sd.nz * len } : { x0: e.sd.e, z0: e.a, x1: e.sd.e + e.sd.nx * len, z1: e.a };
      res.stubs.push({ x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, w: half * 2, main: e.main, side: e.sd.name });
      // the last house in town stands on the lane, facing it
      if (len >= 28 && h01(e.a, e.sd.e, salt + 9) < 0.8) {
        const sg = h01(e.a, e.sd.e, salt + 10) < 0.5 ? -1 : 1, dep = 22 + Math.round(6 * h01(e.a, e.sd.e, salt + 12));
        const aIn = e.a + sg * (half + VERGE), aOut = e.a + sg * (half + VERGE + dep);
        const lr = rectOf(e.sd, Math.min(aIn, aOut), Math.max(aIn, aOut), len - 21, len - 1);
        if (!kept(e.sd, Math.min(aIn, aOut) - 1, Math.max(aIn, aOut) + 1) && clear(lr, 0.5)) {
          taken.push(lr); e.sd.keep.push([Math.min(aIn, aOut) - 0.6, Math.max(aIn, aOut) + 0.6]);
          const lt = { cx: (lr.minX + lr.maxX) / 2, cz: (lr.minZ + lr.maxZ) / 2, w: lr.maxX - lr.minX, d: lr.maxZ - lr.minZ,
            role: "house", fringe: true, zone: "residential", ring: 3, t: 0, side: e.sd.name, onLane: true };
          // its door faces the lane: along the side, back toward the lane's line
          const nx = e.sd.nz ? -sg : 0, nz = e.sd.nz ? 0 : -sg;
          lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
          lt.doorSide = sideName(nx, nz);
          res.lots.push(lt);
        }
      }
    }
    // ---- the school on the longest free face, the water tower at a corner
    if (want.school) {
      const order = SIDES.slice().sort(function (p, q) { return (q.a1 - q.a0) - (p.a1 - p.a0) || h01(p.e, q.e, salt + 11) - 0.5; });
      let done = false;
      for (const sd of order) {
        if (done) break;
        for (let k = 0; k + 1 < sd.lines.length && !done; k++) {
          const mid = (sd.lines[k] + sd.lines[k + 1]) / 2;
          done = site("school", sd, mid, 30, 32, VERGE + 1);
        }
      }
    }
    if (want.tower) {
      const order = SIDES.slice().sort(function (p, q) { return h01(p.e, p.a0, salt + 13) - h01(q.e, q.a0, salt + 13); });
      let done = false;
      for (const sd of order) {
        if (done) break;
        for (const aMid of [sd.a0 + 9, sd.a1 - 9]) { if (site("tower", sd, aMid, 12, 12, VERGE + 14)) { done = true; break; } }
      }
    }
    // ---- house lots along the outer streets, facing in: a run of houses,
    //      then a field that comes up to the road, then houses again
    for (const sd of SIDES) {
      let a = sd.a0 + 2 + 5 * h01(sd.e, sd.a0, salt + 17);
      let field = h01(sd.e, sd.a1, salt + 18) < gap;            // does this side start with a field?
      let n = 0;
      while (a < sd.a1 - 16 && n++ < 60) {
        if (field) { a += 16 + 22 * h01(a, sd.e, salt + 29); field = false; continue; }
        const f = 19 + 6 * h01(a, sd.e, salt + 19);
        const aHi = Math.min(a + f, sd.a1 - 1.5);
        if (aHi - a < 16) break;
        if (kept(sd, a - 1, aHi + 1)) { a += 4; continue; }
        const d = 24 + Math.round(10 * h01(a, sd.e, salt + 31));
        const r = rectOf(sd, a, aHi, VERGE, VERGE + d);
        if (!clear(r, 0.5)) { a += 6; continue; }
        taken.push(r);
        const lt = { cx: (r.minX + r.maxX) / 2, cz: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ,
          role: "house", fringe: true, zone: "residential", ring: 3, t: 0, side: sd.name };
        const nx = -sd.nx, nz = -sd.nz;
        lt.door = { x: lt.cx + nx * lt.w / 2, z: lt.cz + nz * lt.d / 2, nx: nx, nz: nz };
        lt.doorSide = sideName(nx, nz);
        res.lots.push(lt);
        // a shed at the bottom of some gardens
        if (h01(a, sd.e, salt + 37) > 0.45 && d >= 27) {
          const back = VERGE + d - 3.2, al = a + 3.4 + (aHi - a - 6.8) * h01(a, sd.e, salt + 41);
          const c = sd.nz ? { x: al, z: sd.e + sd.nz * back } : { x: sd.e + sd.nx * back, z: al };
          res.sheds.push({ x: c.x, z: c.z, nx: nx, nz: nz, lot: lt });
        }
        a = aHi + 0.6;
        if (h01(a, sd.e, salt + 23) < gap * 0.6) field = true;   // the run ends here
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

  /* WHO GOES WHERE. o: { lots (inner then fringe), comp (the settlement's
     composition: its anchors), prefabs, rng, cx, cz, S, density, wpick,
     kindOf(pick) -> the trade a shop pick will be }.
     Returns { assign: Map(lot -> prefab), green: lot | null }. */
  function deal(o) {
    const rng = o.rng, P = o.prefabs || {}, wpick = o.wpick;
    const assign = new Map();
    const all = o.lots;
    const shops = all.filter(function (l) { return l.role === "shop"; });
    const houses = all.filter(function (l) { return l.role === "house" && !l.fringe; });
    const outer = all.filter(function (l) { return l.fringe; });
    const dist = function (l) { return Math.hypot(l.cx - o.cx, l.cz - o.cz); };
    // ---- the deck: the anchors every settlement of this kind has (a diner,
    //      a store, then what its size earns), then the recipe's own names
    let anchors = [];
    if (o.comp && o.comp.planAnchors) {
      const dummy = [];
      for (let k = 0; k < Math.max(16, all.length); k++) dummy.push({ cx: o.cx + k, cz: o.cz, zone: "commercial" });
      try { anchors = Array.from(o.comp.planAnchors(dummy, o.cx, o.cz).values()); } catch (e) { anchors = []; }
    }
    const isShop = function (p) { return p && !p.asset && (p.lotKind || "shop") === "shop"; };
    const deck = [], seen = {};
    const add = function (p) { const key = String(p.name || "").toLowerCase(); if (!key || seen[key]) return; seen[key] = 1; deck.push(p); };
    anchors.filter(isShop).forEach(add);
    (P.civic || []).filter(isShop).forEach(add);
    (P.commercial || []).filter(isShop).forEach(add);
    const homes = anchors.filter(function (p) { return p && !p.asset && p.lotKind === "home"; });
    // ---- Main Street, from the middle out; the filling station takes the
    //      end of the street a road arrives at
    const free = shops.slice().sort(function (a, b) { return Math.abs(a.t) - Math.abs(b.t) || a.t - b.t; });
    const gate = (o.S.gates || []).filter(function (g) { return g.aligned && g.horiz === !o.S.main.vertical; })[0] || null;
    const gateSign = gate ? (gate.side === "west" || gate.side === "north" ? -1 : 1) : 1;
    const spill = houses.slice().sort(function (a, b) { return dist(a) - dist(b); });   // if Main Street runs out
    const takeLot = function (p) {
      const kind = o.kindOf ? o.kindOf(p) : p.shopKind;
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
      if (free.length) return free.shift();
      return spill.length ? spill.shift() : null;
    };
    for (const p of deck) { const lt = takeLot(p); if (lt) assign.set(lt, p); }
    // ---- the green: the freest lot nearest the middle of Main Street
    let green = null;
    if (free.length) green = free.shift();
    else { const cand = spill.filter(function (l) { return !assign.has(l); })[0]; if (cand) { green = cand; spill.splice(spill.indexOf(cand), 1); } }
    // ---- what is left of Main Street: a second branch of a trade, a house,
    //      or a gap (two draws a lot, always)
    const second = (P.commercial || []).filter(function (p) { const k = o.kindOf ? o.kindOf(p) : p.shopKind; return isShop(p) && k !== "gas" && k !== "bank" && k !== "casino"; });
    const used = {};
    for (const lt of free) {
      const r = rng(), pk = rng();
      let pick = null;
      if (r < 0.4 && second.length) {
        // (the trade with the fewest branches so far: no name a third time
        // while another has only one)
        let least = Infinity;
        for (const p of second) least = Math.min(least, used[p.name] || 0);
        pick = wpick(second.filter(function (p) { return (used[p.name] || 0) === least; }), function () { return pk; });
        if (pick) used[pick.name] = (used[pick.name] || 0) + 1;
      } else if (r < 0.65) pick = wpick(P.residential || P.default || [], function () { return pk; });
      if (pick) assign.set(lt, pick);
    }
    // ---- the houses. The anchors' homes first (a settlement always has
    //      beds), then most lots are built on, and nearly every lot at
    //      the edge (its gaps are the fields the plan left between them).
    const dens = Math.max(0.55, Math.min(0.92, 0.5 + 0.55 * (o.density == null ? 0.6 : o.density)));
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

  CBZ.townPlan = { qualifies: qualifies, gates: gates, streets: streets, lots: lots, fringe: fringe, deal: deal,
    SIDE_W: SIDE_W, MAIN_W: MAIN_W, VERGE: VERGE };
})(typeof window !== "undefined" ? window : globalThis);

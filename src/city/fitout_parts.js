/* ============================================================
   city/fitout_parts.js: WHAT A HOME IS BUILT OF (CBZ.fitoutProps, part one).

   The shell of a room (plaster, boards, skirting, cornice, casings, window
   trim, curtains) and what is plumbed, wired or hung in it (the kitchen run,
   a WC, basins, baths, showers, fires, light fittings, pictures, rugs, the
   small things on a table). city/fitout_plans.js adds the flat's own parts to
   the same table; city/fitout_house.js, penthouse.js, the frontier's estates
   and the shops draw from it. Shapes are city/forms.js's, merged into the
   floor's own buckets, so none of it is a draw call of its own.

   pen(B, x, z, yaw, { y, m }) is the frame everything here is drawn in: +z out
   of the wall (or the thing's front), +x along it, y up from the floor; m = -1
   draws the other hand.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.forms) return;
  const FK = CBZ.forms, LOW = FK.low, PI = Math.PI, SCALE = CBZ.FITOUT_TEX_SCALE || {};
  const PORC = 0xf6f6f3, CHROME = 0xcdd2d6, STEEL = 0xb7bdc2, BRASS = 0xb8924a, INK = 0x1b1c1e, GLASSC = 0xcfe3ea;

  function H(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  function rgb(c) { return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]; }
  function shade(c, f) { const q = function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); }; return (q((c >> 16) & 255) << 16) | (q((c >> 8) & 255) << 8) | q(c & 255); }
  function mix(a, b, t) { const q = function (s) { return Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); }; return (q(16) << 16) | (q(8) << 8) | q(0); }
  function pick(L, v) { return L[Math.min(L.length - 1, Math.floor(v * L.length))]; }

  function wood(m, col) { return m === "grain" && !FK.timber(col) ? "paint" : m; }

  /* ======================================================================== THE PEN */
  function pen(B, x, z, yaw, o) {
    o = o || {};
    const fy = o.y == null ? B.fy : o.y, m = o.m < 0 ? -1 : 1, s = Math.sin(yaw), c = Math.cos(yaw), free = !!o.free;      // free: may stand in the core's margin
    const P = function (lx, lz) { return { x: x + lx * m * c + lz * s, z: z - lx * m * s + lz * c }; };
    const f = function (lx, y, lz, w, h, d, col, q) {
      const p = P(lx, lz); q = q ? Object.assign({}, q) : {}; q.mat = wood(q.mat, col); if (free) q.free = true;
      if (m < 0 && q.faces != null) q.faces = (q.faces & ~3) | ((q.faces & 1) << 1) | ((q.faces & 2) >> 1);
      q.yaw = (q.yaw || 0) * m + yaw;
      return B.box(p.x, fy + y, p.z, w, h, d, col, q);
    };
    // a form: `mid` puts its middle at the point, else its own origin
    const place = function (G, lx, y, lz, col, q, mid) {
      if (!G || !B.bucket) return null; q = q || {};
      if (m < 0 && !mid) G = FK.flip(G);
      const T = (q.turn || 0) * m, ct = Math.cos(T), st = Math.sin(T), gx = mid ? 0 : G.cx, gz = mid ? 0 : G.cz, p = P(lx, lz), ox = gx * ct + gz * st, oz = -gx * st + gz * ct;
      const X = p.x + ox * c + oz * s, Z = p.z - ox * s + oz * c, Y = fy + y + (mid ? 0 : G.cy), r = Math.max(G.x1 - G.x0, G.z1 - G.z0) / 2;
      if (!free && !q.free && B.inCore && B.inCore(X - r, X + r, Z - r, Z + r)) return null;
      const key = q.glow ? "glow" : q.glass ? "glass" : wood(q.mat, col) || "flat", bk = B.bucket(key), C = (B.paint || rgb)(col);
      const fn = function () { FK.emit(bk, G, X, Y, Z, yaw + T, C, SCALE[key] || 1, q); }, a = G.x1 - G.x0, e = G.y1 - G.y0, g = G.z1 - G.z0; fn.w = G.idx.length / 3; fn.s = Math.max(a * e, a * g, e * g); B.later.push(fn);      // (city/fitout.js lighten)
      return true;
    };
    f.P = P; f.yaw = yaw; f.fy = fy; f.B = B; f.m = m;
    f.form = function (G, lx, y, lz, col, q) { return place(G, lx, y, lz, col, q, false); };
    f.put = function (spec, lx, y, lz, w, h, d, col, q) { return place(FK.shape(spec, w, h, d), lx, y, lz, col, q, true); };
    // the same, stood on y
    f.stand = function (spec, lx, y, lz, w, h, d, col, q) { return place(FK.shape(spec, w, h, d), lx, y + h / 2, lz, col, q, true); };
    f.post = function (lx, y, lz, dia, h, col, q) { const p = P(lx, lz); return B.box(p.x, fy + y, p.z, dia, h, dia, col, Object.assign({ shape: "cyl", seg: dia < 0.05 ? 7 : 12 }, q || {})); };
    f.bar = function (lx, y, lz, len, dia, col, q) { const p = P(lx, lz); return B.box(p.x, fy + y, p.z, len, dia, dia, col, Object.assign({ shape: "hcyl", yaw: yaw, seg: dia < 0.05 ? 7 : 10 }, q || {})); };
    f.disc = function (lx, y, lz, dia, len, col, q) { const p = P(lx, lz); return B.box(p.x, fy + y, p.z, len, dia, dia, col, Object.assign({ shape: "hcyl", yaw: yaw - PI / 2, seg: dia < 0.06 ? 8 : 16 }, q || {})); };
    f.hang = function (lx, y, lz, o) { const p = P(lx, lz); return B.hang ? B.hang(p.x, fy + y, p.z, yaw, o) : null; };         // the hands of a clock, or its lit figures (core/clockface.js)
    f.tube = function (pts, r, col, q) { return place(FK.tube(null, pts.map(function (p) { return p.slice(); }), r, q), 0, 0, 0, col, q, false); };
    f.at = function (lx, lz, turn, y) { const p = P(lx, lz); return pen(B, p.x, p.z, yaw + (turn || 0) * m, { y: fy + (y || 0), m: m, free: free }); };
    f.solid = function (x0, x1, z0, z1, h, y) {
      const a = P(x0, z0), b = P(x1, z0), e = P(x1, z1), g = P(x0, z1);
      return B.solid(Math.min(a.x, b.x, e.x, g.x), Math.max(a.x, b.x, e.x, g.x), Math.min(a.z, b.z, e.z, g.z), Math.max(a.z, b.z, e.z, g.z), fy + (y || 0), fy + (y || 0) + h);
    };
    f.lamp = function (lx, y, lz, q) { const p = P(lx, lz); return B.lamp(p.x, p.z, fy + y, q); };
    f.furn = function (name, lx, lz, turn, q) { const p = P(lx, lz); return B.furn(name, p.x, p.z, yaw + (turn || 0) * m, q); };
    return f;
  }
  /* A (d, t) FRAME is anything with P(d, t): where that spot is in the building. Which way (dd, dt) looks in it follows from
     P, so no builder has to say it twice (the island's rooms and the hideout's stalls did not, and threw). */
  function yawOf(F, dd, dt) { const p = F.P(0, 0), q = F.P(dd, dt), r = function (v) { return Math.round(v * 1e6) / 1e6 + 0; }; return Math.atan2(r(q.x - p.x), r(q.z - p.z)); }
  // a pen on a wall of such a frame: at (d, t), out toward (dd, dt), +x the way (ld, lt) runs
  function penAt(B, F, d, t, dd, dt, ld, lt, free) {
    const p = F.P(d, t), yaw = yawOf(F, dd, dt), q = F.P(d + (ld || 0), t + (lt || 0)), along = (q.x - p.x) * Math.cos(yaw) - (q.z - p.z) * Math.sin(yaw);
    return pen(B, p.x, p.z, yaw, { m: along < -0.01 ? -1 : 1, free: free });
  }

  /* ======================================================================== THE SHELL OF A ROOM */
  // the lines a face is cut on: close together in the corners, where the light changes
  function lines(a, b, extra, wide) {
    const L = b - a, out = [a, b];
    for (const q of (LOW ? [0.3] : [0.08, 0.4])) if (q < L * 0.45) out.push(a + q, b - q);
    const lo = Math.min(0.7, L / 2), n = Math.floor((L - 2 * lo) / ((wide || 1.15) * (LOW ? 1.8 : 1.3))); for (let i = 1; i <= n; i++) out.push(a + lo + (L - 2 * lo) * i / (n + 1));
    if (extra) for (const v of extra) if (v > a + 0.004 && v < b - 0.004) out.push(v);
    out.sort(function (p, q) { return p - q; });
    const R = []; for (const v of out) if (!R.length || v - R[R.length - 1] > 0.004) R.push(v);
    return R;
  }
  function grid(bk, U, V, skip, at) {
    const b = bk.pos.length / 3, n = U.length;
    for (let j = 0; j < V.length; j++) for (let i = 0; i < n; i++) at(U[i], V[j]);
    for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < n; i++) {
      if (skip && skip((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2)) continue;
      const a = b + j * n + i, e = a + 1, c = a + n, d = c + 1; bk.idx.push(a, e, d, a, d, c);
    }
  }
  /* A FINISHED WALL: the face `at` of a wall along `axis`, lo..hi, the room on
     `side`. holes [{ a0, a1, y0, y1 }] along it. */
  function wall(B, axis, at, lo, hi, side, y0, y1, mat, tint, holes) {
    if (hi - lo < 0.02 || y1 - y0 < 0.02) return;
    holes = (holes || []).filter(function (h) { return h.a1 > lo && h.a0 < hi && h.y1 > y0 && h.y0 < y1; });
    const bk = B.bucket(mat), sc = SCALE[mat] || 2, C = (B.paint || rgb)(tint), off = at + side * 0.012, eu = [], ev = [], runX = axis === "x";
    for (const h of holes) { eu.push(h.a0, h.a1); ev.push(h.y0, h.y1); }
    // (wound to face the room: along x with the room at +z the grid's own way round is right)
    const flip = runX ? side < 0 : side > 0;
    B.later.push(function () {
      const U = lines(lo, hi, eu), V = lines(y0, y1, ev, 1.4); if (flip) U.reverse();
      grid(bk, U, V, holes.length ? function (u, v) { return holes.some(function (h) { return u > h.a0 && u < h.a1 && v > h.y0 && v < h.y1; }); } : null, function (u, v) {
        bk.pos.push(runX ? u : off, v, runX ? off : u); bk.nor.push(runX ? 0 : side, 0, runX ? side : 0); bk.col.push(C[0], C[1], C[2]);
        bk.uv.push((u + (runX ? B.ox : B.oz)) / sc, (v - B.fy) / sc);
      });
    });
  }
  /* A FLOOR OR A CEILING (o.down) over R, round the holes in it. o.turn lays boards along x. */
  function slab(B, R, y, mat, tint, o) {
    o = o || {}; if (R.x1 - R.x0 < 0.02 || R.z1 - R.z0 < 0.02) return;
    const holes = (o.holes || B.holes(o.down ? "ceil" : null)).filter(function (h) { return h.x1 > R.x0 && h.x0 < R.x1 && h.z1 > R.z0 && h.z0 < R.z1; });
    const bk = B.bucket(mat), sc = SCALE[mat] || 2, C = (B.paint || rgb)(tint), ex = [], ez = [], up = o.down ? -1 : 1;
    for (const h of holes) { ex.push(h.x0, h.x1); ez.push(h.z0, h.z1); }
    B.later.push(function () {
      const U = lines(R.x0, R.x1, ex, 0.95), V = lines(R.z0, R.z1, ez, 0.95); if (!o.down) V.reverse();
      grid(bk, U, V, holes.length ? function (u, v) { return holes.some(function (h) { return u > h.x0 && u < h.x1 && v > h.z0 && v < h.z1; }); } : null, function (u, v) {
        bk.pos.push(u, y, v); bk.nor.push(0, up, 0); bk.col.push(C[0], C[1], C[2]);
        const X = (u + B.ox) / sc, Z = (v + B.oz) / sc; if (o.turn) bk.uv.push(Z, X); else bk.uv.push(X, -Z);
      });
    });
  }
  /* THE FLOOR OF AN ENTRANCE HALL, over R at y. bands: [[width, mat, tint] ...] from the wall in, each a frame;
     field [mat, tint]; o.inlay { x, z, half, cols } a wheel of cut stone let into the field. All of it lies in one plane, nothing over anything. */
  function laid(B, R, y, field, bands, o) {
    o = o || {}; let q = { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1 };
    for (const b of bands || []) {
      const w = b[0], i = { x0: q.x0 + w, x1: q.x1 - w, z0: q.z0 + w, z1: q.z1 - w }; if (i.x1 - i.x0 < 1 || i.z1 - i.z0 < 1) break;
      slab(B, { x0: q.x0, x1: q.x1, z0: q.z0, z1: i.z0 }, y, b[1], b[2]); slab(B, { x0: q.x0, x1: q.x1, z0: i.z1, z1: q.z1 }, y, b[1], b[2]);
      slab(B, { x0: q.x0, x1: i.x0, z0: i.z0, z1: i.z1 }, y, b[1], b[2]); slab(B, { x0: i.x1, x1: q.x1, z0: i.z0, z1: i.z1 }, y, b[1], b[2]); q = i;
    }
    const I = o.inlay; let hole = null; if (I) { const h = Math.min(I.half, I.x - q.x0, q.x1 - I.x, I.z - q.z0, q.z1 - I.z); if (h > 0.55) { hole = { x0: I.x - h, x1: I.x + h, z0: I.z - h, z1: I.z + h }; wheel(B, I.x, I.z, h, y, I.cols); } }
    if (o.flags) flags(B, q, y, o.flags); else slab(B, q, y, field[0], field[1], { turn: o.turn, holes: hole ? B.holes(null).concat([hole]) : null });
  }
  // triangles in the floor's plane, whichever way round they come: tri([x, z], [x, z], [x, z], colour)
  function inPlane(B, key, y, tris, draw) {
    const bk = B.bucket(key), sc = SCALE[key] || 1, memo = {}; const C = function (c) { return memo[c] || (memo[c] = (B.paint || rgb)(c)); };
    const fn = function () {
      draw(function (a, b, c, col) {
        const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0, L = up ? [a, b, c] : [a, c, b], k = C(col), n = bk.pos.length / 3;
        for (const p of L) { bk.pos.push(p[0], y, p[1]); bk.nor.push(0, 1, 0); bk.col.push(k[0], k[1], k[2]); bk.uv.push((p[0] + B.ox) / sc, -(p[1] + B.oz) / sc); } bk.idx.push(n, n + 1, n + 2);
      });
    }; fn.w = tris; fn.s = 9; B.later.push(fn);
  }
  // a wheel in a square of side 2h: an eight-pointed star, each point cut of a light and a dark half, two rings round it. cols { light, dark, ground, ring, line, corner }
  function wheel(B, x, z, h, y, c) {
    const P = function (r, a) { return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }, R0 = h * 0.94, R1 = h * 0.83, R2 = h * 0.78, tip = h * 0.75, dip = h * 0.27, n = 32;
    inPlane(B, "stone", y, 264, function (T) {
      const ring = function (a, b, col) { for (let i = 0; i < n; i++) { const u = i / n * 2 * PI, v = (i + 1) / n * 2 * PI; T(P(a, u), P(a, v), P(b, v), col); T(P(a, u), P(b, v), P(b, u), col); } };
      for (let q = 0; q < 4; q++) { const a = PI / 4 + q * PI / 2, k = [x + Math.sign(Math.cos(a)) * h, z + Math.sign(Math.sin(a)) * h], m = n / 4; for (let i = 0; i < m; i++) T(k, P(R0, a - PI / 4 + i / m * PI / 2), P(R0, a - PI / 4 + (i + 1) / m * PI / 2), c.corner);
        const e = [x + Math.round(Math.cos(a + PI / 4)) * h, z + Math.round(Math.sin(a + PI / 4)) * h], k2 = [x + Math.sign(Math.cos(a + PI / 2)) * h, z + Math.sign(Math.sin(a + PI / 2)) * h], t = P(R0, a + PI / 4); T(k, e, t, c.corner); T(e, k2, t, c.corner); }
      ring(R0, R1, c.ring); ring(R1, R2, c.line);
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
        const a = i * PI / 4, big = i % 2 ? 0.8 : 1, d = P(dip, a + s * PI / 8), t = P(tip * big, a), m = [0, 1, 2].map(function (j) { return P(R2, a + s * j * PI / 16); });
        T([x, z], t, d, s > 0 ? c.light : c.dark); T(d, t, m[0], c.ground); T(d, m[0], m[1], c.ground); T(d, m[1], m[2], c.ground);
      }
    });
  }
  // flagstones in courses, no two of a size, each its own cut and tone, 9 mm of dark joint between: tones [hex ...]
  function flags(B, R, y, tones) {
    slab(B, R, y - 0.007, "stone", shade(tones[0], 0.5));
    const alongX = R.x1 - R.x0 < R.z1 - R.z0, u0 = alongX ? R.z0 : R.x0, u1 = alongX ? R.z1 : R.x1, v0 = alongX ? R.x0 : R.z0, v1 = alongX ? R.x1 : R.z1, big = LOW ? 1.45 : 1, S = Math.round((R.x0 + R.z0 + B.ox) * 7), J = 0.0045;
    inPlane(B, "stone", y, Math.round((u1 - u0) * (v1 - v0) / (0.49 * big * big) * 2), function (T) {
      let u = u0, i = 0;
      while (u1 - u > 0.02) {
        let h = [0.48, 0.62, 0.74, 0.55][Math.floor(H(S, i, 0xF1A) * 4)] * big; if (u1 - u - h < 0.36) h = u1 - u; let v = v0, j = 0;
        while (v1 - v > 0.02) {
          let w = (0.5 + 0.62 * H(S + i, j, 0xF1B)) * big; if (v1 - v - w < 0.34) w = v1 - v;
          const a = u + J, b = u + h - J, c = v + J, d = v + w - J, q = alongX ? [[c, a], [d, a], [d, b], [c, b]] : [[a, c], [b, c], [b, d], [a, d]], col = shade(tones[Math.floor(H(S + j, i, 0xF1C) * tones.length)], 0.93 + 0.12 * H(i, S + j, 0xF1D));
          T(q[0], q[1], q[2], col); T(q[0], q[2], q[3], col); v += w; j++;
        }
        u += h; i++;
      }
    });
  }
  // a moulding along a wall face, from lo to hi, broken at the gaps [[a0, a1]]
  function run(B, prof, axis, at, lo, hi, side, y, col, mat, gaps) {
    const pf = FK.PROFILE[prof]; if (!pf) return;
    let L = [[lo, hi]];
    for (const g of gaps || []) { const N = []; for (const q of L) { if (g[1] <= q[0] || g[0] >= q[1]) { N.push(q); continue; } if (g[0] > q[0]) N.push([q[0], g[0]]); if (g[1] < q[1]) N.push([g[1], q[1]]); } L = N; }
    const key = mat || "paint", bk = B.bucket(key), C = (B.paint || rgb)(col), runX = axis === "x", off = at + side * 0.012;
    for (const q of L) if (q[1] - q[0] > 0.04) B.later.push(function () { FK.moulding(bk, pf, runX ? [q[0], off] : [off, q[0]], runX ? [q[1], off] : [off, q[1]], runX ? 0 : side, runX ? side : 0, y, C, SCALE[key] || 1, 1.3); });
  }
  /* AN ARCHITRAVE round an opening lo..hi, up to `top`, on a wall face (a pen on
     the wall, x along it). kind 0 a flat board, 1 a stepped one, 2 a wide one on
     plinth blocks under a cornice. o.foot: it starts there (a window), o.sill */
  function casing(f, lo, hi, foot, top, col, kind) {
    const W = kind === 2 ? 0.1 : kind ? 0.075 : 0.06, T = kind ? 0.02 : 0.016, h = top - foot, mid = (lo + hi) / 2, M = { mat: "paint", free: true, faces: 31 }, ML = { mat: "paint", free: true, faces: 19 }, MF = { mat: "paint", free: true, faces: 27 };      // (their backs lie on the wall, a leg's foot on the floor and its head under the lintel)
    const leg = function (x, e) {
      f(x + e * W / 2, foot + h / 2, 0.012 + T / 2, W, h, T, col, foot < 0.1 ? ML : MF);
      if (kind && !LOW) f(x + e * (W - 0.011), foot + h / 2, 0.012 + T / 2 + 0.005, 0.022, h, T + 0.01, col, foot < 0.1 ? ML : MF);
      if (kind === 2 && foot < 0.1) f(x + e * W / 2, foot + 0.11, 0.012 + 0.019, W + 0.014, 0.22, 0.038, col, M);
    };
    leg(lo, -1); leg(hi, 1);
    f(mid, top + W / 2, 0.012 + T / 2, hi - lo + 2 * W, W, T, col, M);
    if (kind === 1 && !LOW) f(mid, top + W - 0.011, 0.012 + T / 2 + 0.005, hi - lo + 2 * W, 0.022, T + 0.01, col, M);
    if (kind === 2) { f(mid, top + W + 0.045, 0.012 + 0.012, hi - lo + 2 * W, 0.09, 0.024, col, M); f(mid, top + W + 0.1, 0.012 + 0.03, hi - lo + 2 * W + 0.06, 0.03, 0.06, col, M); f(mid, top + W + 0.125, 0.012 + 0.04, hi - lo + 2 * W + 0.09, 0.022, 0.08, col, M); }
  }
  /* A WINDOW FROM INSIDE, on the pen's wall: G = { a0, a1, y0, y1, items: [[a0, a1]] },
     its lights sharing one casing; heights in building metres (fy the floor). The
     reveal, `deep`, lined; a stool with its nose and an apron under it. */
  function windowTrim(f, G, deep, fy, ceil, col, kind, o) {
    o = o || {}; const y0 = G.y0 - fy, y1 = G.y1 - fy, h = y1 - y0, my = (y0 + y1) / 2, M = { mat: "paint", free: true }, W = kind === 2 ? 0.1 : kind ? 0.075 : 0.06, low = y0 < 0.3;
    G.items.forEach(function (q, i) {
      const lo = q[0], hi = q[1], mid = (lo + hi) / 2, z = 0.012 - deep / 2;
      f(lo + 0.005, my, z, 0.012, h, deep, col, { mat: "paint", faces: 17, free: true }); f(hi - 0.005, my, z, 0.012, h, deep, col, { mat: "paint", faces: 18, free: true }); f(mid, y1 - 0.005, z, hi - lo, 0.012, deep, col, { mat: "paint", faces: 24, free: true });
      if (i) f((G.items[i - 1][1] + lo) / 2, my, 0.012 + 0.01, lo - G.items[i - 1][1], h, 0.02, col, M);                    // the mullion between two lights
    });
    casing(f, G.a0, G.a1, low ? 0 : y0 + 0.02, Math.min(y1, ceil - fy - W - 0.02), col, kind); if (low) return;
    const mid = (G.a0 + G.a1) / 2, w = G.a1 - G.a0, ex = kind ? 0.03 : 0.012, out = kind ? 0.06 : 0.045;
    f.put({ round: 0.01 }, mid, y0 + 0.006, 0.012 + out / 2, w + 2 * W + 2 * ex, 0.03, out, col, { mat: "paint", free: true });
    for (const q of G.items) f((q[0] + q[1]) / 2, y0 + 0.006, 0.02 - deep / 2, q[1] - q[0], 0.03, deep, o.tile ? 0xf4f2ec : col, { mat: o.tile ? "stone" : "paint", faces: 4, free: true });
    f(mid, y0 - 0.009 - W * 0.45, 0.02, w + 2 * W, W * 0.9, 0.016, col, M);
  }

  /* ======================================================================== CLOTH AT A WINDOW */
  /* CURTAINS on a rod over a window lo..hi (the pen on the wall): each side
     gathered back clear of the glass. room: how far they may reach [lo, hi]. */
  function curtains(f, lo, hi, top, foot, col, o) {
    o = o || {}; const kind = o.kind || "curtain", v = o.seed || 0, tone = o.lining || col, h = top - foot, rich = kind === "drape", mat = o.mat || "uph", Z = rich ? 0.15 : 0.13, RD = o.rod == null ? (rich ? BRASS : 0x33312e) : o.rod;
    const L = o.room ? Math.max(o.room[0] + 0.03, lo - 0.34) : lo - 0.34, R = o.room ? Math.min(o.room[1] - 0.03, hi + 0.34) : hi + 0.34, dia = rich ? 0.034 : 0.028;
    if (!rich) f.bar((L + R) / 2, top + 0.03, Z, R - L, dia, RD);      // (a drape's rod is behind its pelmet)
    for (const e of [-1, 1]) {
      const x = e < 0 ? L : R;
      if (!rich) { f.put({ lathe: "orb", seg: 7 }, x, top + 0.03, Z, dia * 1.9, dia * 1.9, dia * 1.9, RD); f((e < 0 ? L + 0.07 : R - 0.07), top + 0.03, Z / 2 + 0.006, 0.014, 0.014, Z - 0.012, RD); }
      // (as wide as the wall beside the glass, and a hand's breadth over it)
      const w = Math.min(0.62, Math.max(0.24, (e < 0 ? lo - L : R - hi) + 0.13 + (hi - lo) * 0.05)), cx = e < 0 ? L + w / 2 + 0.02 : R - w / 2 - 0.02;
      f.put({ form: FK.pleat(w, h, rich ? 0.11 : 0.085, { tie: o.tie ? 0.42 : 0, side: e, v: v + (e > 0 ? 3 : 0), folds: Math.max(4, Math.round(w / 0.075)) }) }, cx, foot + h / 2, Z, w, h, 0.1, col, { mat: mat });
      if (o.tie) f.put({ round: 0.01 }, cx + e * w * 0.26, foot + h * 0.42, Z, w * 0.5, 0.045, 0.1, shade(tone, 0.7), { mat: mat });
    }
    if (o.sheer) f.put({ form: FK.pleat(hi - lo + 0.1, h - 0.04, 0.03, { v: v + 9, folds: (hi - lo) / 0.12 }) }, (lo + hi) / 2, foot + h / 2, 0.045, 1, 1, 1, 0xf6f4ee, { glass: true });
    if (rich) {                                          // a pelmet: a gathered valance under a moulded board
      const w = R - L + 0.12, py = top + 0.02, hh = 0.26;
      f.put({ form: FK.pleat(w, hh, 0.06, { v: v + 5, folds: w / 0.11, two: false }) }, (L + R) / 2, py - hh / 2 + 0.06, 0.16, w, hh, 0.05, col, { mat: mat });
      for (const e of [-1, 1]) f((e < 0 ? L - 0.05 : R + 0.05), py - hh / 2 + 0.06, 0.09, 0.01, hh, 0.14, shade(col, 0.85), { mat: mat });
      f.put({ round: 0.008 }, (L + R) / 2, py + 0.085, 0.1, w + 0.05, 0.05, 0.19, o.trim || 0xf1ede3, { mat: "paint" });
    }
  }
  // a roller, a slatted or a folded blind inside the reveal of a window lo..hi, drawn down `down` (0..1) of its height
  function blind(f0, lo, hi, y0, y1, down, col, kind) {
    const f = f0.at(0, -0.1), w = hi - lo - 0.09, mid = (lo + hi) / 2, h = y1 - y0, d = h * down;
    if (kind === "slats") {
      f.put({ round: 0.006 }, mid, y1 - 0.02, 0.05, w + 0.06, 0.04, 0.045, col); const n = Math.min(LOW ? 14 : 26, Math.max(3, Math.round(d / 0.042)));
      const S = FK.sheet("slat" + Math.round(w * 200), 1, 1, function (u, v) { return [(u - 0.5) * (w + 0.03), (v - 0.5) * 0.024, (0.5 - v) * 0.027]; }, { two: true }); for (let i = 0; i < n; i++) f.put({ form: S }, mid, y1 - 0.055 - i * d / n, 0.05, 1, 1, 1, i % 2 ? col : shade(col, 0.97));
      for (const e of [-1, 1]) f(mid + e * w * 0.34, y1 - 0.04 - d / 2, 0.071, 0.012, d, 0.0015, shade(col, 0.86)); f.put({ round: 0.005 }, mid, y1 - 0.055 - d, 0.05, w + 0.03, 0.016, 0.03, col);
      f(hi - 0.06, y1 - 0.4, 0.08, 0.003, 0.7, 0.003, 0xe8e4da);
      return;
    }
    if (kind === "roman") {
      const n = Math.max(2, Math.round(d / 0.2)); for (let i = 0; i < n; i++) f.put({ soft: 0.012, crown: 0.012 }, mid, y1 - (i + 0.5) * d / n, 0.05 + i * 0.004, w + 0.08, d / n + 0.035, 0.03, i % 2 ? shade(col, 0.95) : col, { mat: "uph" });
      return;
    }
    f.bar(mid, y1 - 0.01, 0.052, w + 0.1, 0.05, shade(col, 0.95), { seg: 10 }); for (const e of [-1, 1]) f(mid + e * (w / 2 + 0.055), y1 - 0.01, 0.04, 0.008, 0.06, 0.06, 0xe6e3da);
    f(mid, y1 - 0.02 - d / 2, 0.034, w + 0.05, d, 0.004, col, { mat: "uph" }); f.put({ round: 0.004 }, mid, y1 - 0.02 - d, 0.034, w + 0.05, 0.022, 0.012, shade(col, 0.88));
    f.tube([[mid, y1 - 0.03 - d, 0.036], [mid, y1 - 0.1 - d, 0.036]], 0.0025, 0xe6e2d8, { seg: 4 }); f.put({ lathe: "knob", seg: 6 }, mid, y1 - 0.11 - d, 0.036, 0.018, 0.024, 0.018, 0xe6e2d8);
  }

  /* ======================================================================== A WHOLE ROOM AT ONCE */
  const CASE = [0.06, 0.075, 0.1];
  // windows close together share one casing: [{ a0, a1, y0, y1, items }]
  function group(holes, lo, hi, W) {
    const G = [];
    for (const q of holes.slice().sort(function (u, v) { return u.a0 - v.a0; })) {
      const a0 = Math.max(lo, q.a0), a1 = Math.min(hi, q.a1), g = G[G.length - 1]; if (a1 - a0 < 0.2) continue;
      if (g && a0 - g.a1 < 2 * W + 0.1 && Math.abs(g.y0 - q.y0) < 0.02 && Math.abs(g.y1 - q.y1) < 0.02) { g.items.push([a0, a1]); g.a1 = a1; } else G.push({ a0: a0, a1: a1, y0: q.y0, y1: q.y1, items: [[a0, a1]] });
    }
    return G;
  }
  /* the glass in one side of a rectangle of the frame F ({ P, yaw }), as holes along it: side "front" (d0) | "back" (d1) | "lo" (t0) | "hi" (t1) */
  function panes(B, F, R, side) {
    const o = F.P(0, 0), u = F.P(1, 0), v = F.P(0, 1), con = side === "front" || side === "back", at = side === "front" ? R.d0 : side === "back" ? R.d1 : side === "lo" ? R.t0 : R.t1, lo = con ? R.t0 : R.d0, hi = con ? R.t1 : R.d1, out = [], runX = Math.abs((con ? v : u).x - o.x) > 0.5;
    for (const w of B.windows()) {
      if ((w.axis === "x") !== runX) continue; const x = w.x - o.x, z = w.z - o.z, d = x * (u.x - o.x) + z * (u.z - o.z), t = x * (v.x - o.x) + z * (v.z - o.z);
      if (Math.abs((con ? d : t) - at) > 0.6) continue; const a = con ? t : d; if (a + w.hw < lo + 0.05 || a - w.hw > hi - 0.05) continue; out.push({ a0: a - w.hw - 0.015, a1: a + w.hw + 0.015, y0: w.y - w.hh - 0.015, y1: w.y + w.hh + 0.015 });
    }
    return out;
  }
  /* THE FINISH OF A RECTANGULAR ROOM R { d0, d1, t0, t1 } in a frame F: S = { cls 0..2, paint, trim, floor [mat, tint, turn] | null, ceil tint | null,
     tile { mat, tint, h, cap }, up (the wall's own material), skirt, crown, walls: { front|back|lo|hi: { a0, a1, holes: [{ a0, a1, y0, y1, door | bare }] } } }.
     A side that is not in `walls` is open. The room is told to the light. */
  function shell(B, F, R, S) {
    const fy = B.fy, ceil = B.ceil, CL = S.cls == null ? 1 : S.cls, W = CASE[CL], TR = S.trim == null ? 0xf3efe5 : S.trim, a = F.P(R.d0, R.t0), b = F.P(R.d1, R.t1), Q = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) };
    if (S.floor) slab(B, Q, fy, S.floor[0], S.floor[1], { turn: S.floor[2] });
    if (S.ceil !== null) slab(B, Q, ceil - 0.01, "plaster", S.ceil == null ? (CL ? 0xf7f4ec : 0xeae4d4) : S.ceil, { down: true });
    const gaps = { x0: [], x1: [], z0: [], z1: [] }, up = S.up || "plaster", h = S.tile ? fy + S.tile.h : 0;
    // where a wall turns away from the room (no other meets this end of it), its plaster goes on by its own thickness, to the edge of the next
    const bend = function (w, v, r, hi) {
      if (Math.abs(v - r) > 0.1) return 0.012;
      const con = w === "front" || w === "back", N = S.walls && S.walls[con ? (hi ? "hi" : "lo") : hi ? "back" : "front"], far = w === "back" || w === "hi", e = con ? (far ? R.d1 : R.d0) : far ? R.t1 : R.t0, q = N && (far ? N.a1 : N.a0);
      return N && (q == null || Math.abs(q - e) < 0.05) ? 0 : 0.012;
    };
    for (const w of ["front", "back", "lo", "hi"]) {
      const V = S.walls && S.walls[w], con = w === "front" || w === "back", c = w === "front" ? R.d0 : w === "back" ? R.d1 : w === "lo" ? R.t0 : R.t1, r0 = con ? R.t0 : R.d0, r1 = con ? R.t1 : R.d1, sg = w === "front" || w === "lo" ? 1 : -1;
      const p0 = con ? F.P(c, 0) : F.P(0, c), p1 = con ? F.P(c, 1) : F.P(1, c), q = con ? F.P(c + sg, 0) : F.P(0, c + sg), runX = Math.abs(p1.x - p0.x) > 0.5, at = runX ? p0.z : p0.x, side = runX ? Math.sign(q.z - p0.z) : Math.sign(q.x - p0.x);
      const to = function (v) { return runX ? p0.x + (p1.x - p0.x) * v : p0.z + (p1.z - p0.z) * v; }, span = function (u, v) { const m = to(u), n = to(v); return m < n ? [m, n] : [n, m]; }, key = (runX ? "z" : "x") + (side > 0 ? 0 : 1);
      const a0 = V ? (V.a0 == null ? r0 : V.a0) : r1, a1 = V ? (V.a1 == null ? r1 : V.a1) : r1; if (a0 - r0 > 0.1) gaps[key].push(span(r0, a0)); if (r1 - a1 > 0.1) gaps[key].push(span(a1, r1)); if (!V || a1 - a0 < 0.05) continue;
      const H0 = V.holes || [], hs = H0.map(function (g) { const m = span(g.a0, g.a1); return { a0: m[0], a1: m[1], y0: g.y0, y1: g.y1, bare: g.bare }; }), L = span(a0 - bend(w, a0, r0, 0), a1 + bend(w, a1, r1, 1)), broken = function (y, yb) { return hs.filter(function (g) { return g.y0 < yb && g.y1 > y; }).map(function (g) { const k = g.bare ? 0 : W; return [g.a0 - k, g.a1 + k]; }); };
      if (h) { wall(B, runX ? "x" : "z", at, L[0], L[1], side, fy, h, S.tile.mat, S.tile.tint, hs); run(B, S.tile.cap || "bead", runX ? "x" : "z", at, L[0], L[1], side, h - 0.02, S.tile.tint, S.tile.mat, broken(h - 0.02, h + 0.04)); }
      wall(B, runX ? "x" : "z", at, L[0], L[1], side, h || fy, ceil - 0.01, up, S.paint, hs);
      if (!h && S.skirt !== null) run(B, S.skirt || ["board", "torus", "ogee"][CL], runX ? "x" : "z", at, L[0], L[1], side, fy, TR, "paint", broken(fy, fy + 0.1));
      if (S.crown !== null && CL && !(LOW && CL < 2)) run(B, S.crown || (CL === 2 ? "crown" : "cove"), runX ? "x" : "z", at, L[0], L[1], side, ceil - 0.01, 0xf6f2e8, "paint", hs.filter(function (g) { return g.y1 > ceil - 0.15; }).map(function (g) { return [g.a0, g.a1]; }));
      const f = con ? penAt(B, F, c, 0, sg, 0, 0, 1) : penAt(B, F, 0, c, 0, sg, 1, 0);
      for (const g of H0) if (g.door) casing(f, g.a0, g.a1, 0, Math.min(g.y1, ceil - W - 0.02) - fy, TR, CL ? 1 : 0);
      for (const g of group(H0.filter(function (g) { return !g.door && !g.bare; }), a0, a1, W)) windowTrim(f, g, S.deep || 0.2, fy, ceil, TR, CL === 2 && g.y1 < ceil - 0.36 ? 2 : CL ? 1 : 0, { tile: !!S.tile });
    }
    if (S.lit !== false) B.rooms.push({ x0: Q.x0, x1: Q.x1, z0: Q.z0, z1: Q.z1, y0: fy, y1: ceil, gaps: gaps, amb: S.amb });
  }
  // a doorway's lining through a wall of thickness T: f a pen on the middle of the wall, lo..hi along it
  function lining(f, lo, hi, top, T, col) {
    f(lo + 0.004, top / 2, 0, 0.012, top, T + 0.024, col, { mat: "paint", faces: 49 }); f(hi - 0.004, top / 2, 0, 0.012, top, T + 0.024, col, { mat: "paint", faces: 50 }); f((lo + hi) / 2, top - 0.004, 0, hi - lo, 0.012, T + 0.024, col, { mat: "paint", faces: 56 });
  }
  /* A DOOR'S LEAF, standing open or shut: f a pen whose x runs along it, its middle at (lx, lz); w by h, panelled both sides, a knob each side at the end `k` (-1 | 1) */
  function leaf(f, lx, lz, w, h, col, k, y) {
    y = y || 0.01; const T = 0.036, P = { mat: "paint" };
    for (const s of [0, 1]) { const g = f.at(lx, lz, s ? PI : 0); g.form(FK.panel(w, h, T / 2, { rail: 0.105, deep: 0.007, bev: 0.008, raise: true, rows: 2 }), 0, y + h / 2, 0, col, P); const e = s ? -k : k; g.put({ form: FK.pose(FK.shape({ lathe: "disc", seg: 10 }, 0.055, 0.012, 0.055), PI / 2, 0, 0) }, e * (w / 2 - 0.06), y + 0.98, T / 2 + 0.006, 1, 1, 1, BRASS); g.put({ form: FK.pose(FK.shape({ lathe: "knob", seg: 10 }, 0.052, 0.055, 0.052), PI / 2, 0, 0) }, e * (w / 2 - 0.06), y + 0.98, T / 2 + 0.035, 1, 1, 1, BRASS); }
  }

  /* ======================================================================== THE HALLS OF A BUILDING, in building-local terms */
  // a pen on a wall's face: its x is the building's own x (or z) along it
  function face(B, axis, at, side) { return axis === "x" ? pen(B, 0, at, side > 0 ? 0 : PI, { m: side }) : pen(B, at, 0, side * PI / 2, { m: -side }); }
  function mat(B, x, z, sx, sz, col) { const f = pen(B, x, z, 0); f.put({ round: 0.006 }, 0, 0.0075, 0, sx, 0.015, sz, shade(col, 0.72), { mat: "rug" }); f(0, 0.016, 0, sx - 0.07, 0.003, sz - 0.07, col, { mat: "rug", faces: 4 }); }
  /* one wall of a hall, a..b along `axis`: two paints and a rail between them, a skirting, and a cased opening for each
     front door in it, S = { paint, low, trim, doors: [c], open: [[a0, a1]] }. A flat's door is 1.12 by 2.15 (interior_programs.js). */
  function hallWall(B, axis, at, a, b, side, S) {
    const fy = B.fy, TR = S.trim == null ? 0xe9e4d8 : S.trim, D = (S.doors || []).filter(function (c) { return c > a && c < b; }), H0 = 0.96;
    const hs = D.map(function (c) { return { a0: c - 0.57, a1: c + 0.57, y0: fy - 1, y1: B.y0 + 2.16 }; }).concat((S.open || []).map(function (g) { return { a0: g[0], a1: g[1], y0: fy - 1, y1: B.ceil + 1, bare: true }; }));
    const cut = hs.map(function (g) { const k = g.bare ? 0 : 0.075; return [g.a0 - k, g.a1 + k]; });
    wall(B, axis, at, a, b, side, fy, fy + H0, "paint", S.low == null ? shade(S.paint, 0.72) : S.low, hs); wall(B, axis, at, a, b, side, fy + H0, B.ceil - 0.01, "plaster", S.paint, hs);
    run(B, "bead", axis, at, a, b, side, fy + H0 - 0.02, TR, "paint", cut); run(B, "torus", axis, at, a, b, side, fy, TR, "paint", cut); if (!LOW) run(B, "cove", axis, at, a, b, side, B.ceil - 0.01, 0xf3efe6, "paint", hs.filter(function (g) { return g.bare; }).map(function (g) { return [g.a0, g.a1]; }));
    const f = face(B, axis, at, side); for (const c of D) casing(f, c - 0.57, c + 0.57, 0, B.y0 + 2.16 - fy, S.frame == null ? TR : S.frame, 1);
  }
  // rectangles of floor open to one another where they touch, told to the light as rooms
  function open(B, L, o) {
    L.forEach(function (R, i) {
      const G = { x0: [], x1: [], z0: [], z1: [] };
      L.forEach(function (Q, j) {
        if (i === j) return; const x = [Math.max(R.x0, Q.x0), Math.min(R.x1, Q.x1)], z = [Math.max(R.z0, Q.z0), Math.min(R.z1, Q.z1)];
        if (z[1] - z[0] > 0.2) { if (Math.abs(Q.x1 - R.x0) < 0.3) G.x0.push(z); if (Math.abs(Q.x0 - R.x1) < 0.3) G.x1.push(z); } if (x[1] - x[0] > 0.2) { if (Math.abs(Q.z1 - R.z0) < 0.3) G.z0.push(x); if (Math.abs(Q.z0 - R.z1) < 0.3) G.z1.push(x); }
      });
      B.rooms.push(Object.assign({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, y0: B.fy, y1: B.ceil, gaps: G }, o || {}));
    });
  }
  const HALLS = [{ paint: 0xe4dcc8, low: 0x8a9a88, trim: 0xf1ecdf, frame: 0x5d4632 }, { paint: 0xdde0da, low: 0x5f7480, trim: 0xf0eee6, frame: 0xf0eee6 }, { paint: 0xe6dccb, low: 0x9c6a50, trim: 0xefe6d4, frame: 0x6b4a30 }];

  /* ======================================================================== PICTURES AND RUGS: one canvas for every home */
  let decorOK = null;
  const R0 = function (seed) { let s = seed * 7919 + 17; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const DECOR = [
    function hills(x, r) {
      sky(x, "#3d5a80", "#e9b872", 0.62); x.fillStyle = "#f7e2a8"; x.beginPath(); x.arc(0.66, 0.5, 0.055, 0, 7); x.fill();
      ["#a4785e", "#7b5a55", "#4c4650", "#2b2f3a"].forEach(function (c, i) { ridge(x, r, 0.52 + i * 0.11, 0.09 - i * 0.012, c); });
    },
    function sea(x, r) {
      sky(x, "#8fb0c6", "#efe3cb", 0.55); const g = x.createLinearGradient(0, 0.55, 0, 1); g.addColorStop(0, "#5f8a98"); g.addColorStop(1, "#1f4450"); x.fillStyle = g; x.fillRect(0, 0.55, 1, 0.45);
      for (let i = 0; i < 90; i++) { x.fillStyle = r() < 0.5 ? "rgba(240,244,236,.22)" : "rgba(12,40,50,.22)"; const y = 0.56 + Math.pow(r(), 1.6) * 0.44; x.fillRect(r(), y, 0.03 + r() * 0.14 * (y - 0.5) * 3, 0.003 + (y - 0.55) * 0.012); }
      x.fillStyle = "#f4ecd8"; x.beginPath(); x.moveTo(0.38, 0.3); x.quadraticCurveTo(0.52, 0.42, 0.49, 0.57); x.lineTo(0.385, 0.57); x.fill(); x.fillStyle = "#d9c9a4"; x.beginPath(); x.moveTo(0.37, 0.36); x.lineTo(0.3, 0.57); x.lineTo(0.37, 0.57); x.fill(); x.fillStyle = "#5a2e22"; x.beginPath(); x.moveTo(0.27, 0.585); x.lineTo(0.53, 0.585); x.lineTo(0.48, 0.625); x.lineTo(0.32, 0.625); x.fill();
    },
    function peaks(x, r) {
      sky(x, "#7fa0bd", "#dfe6e4", 0.6);
      for (const p of [[0.2, 0.34, 0.34, "#6f7f92"], [0.8, 0.3, 0.4, "#64748a"], [0.5, 0.17, 0.42, "#4d5c72"]]) { x.fillStyle = p[3]; x.beginPath(); x.moveTo(p[0] - p[2], 0.64); x.lineTo(p[0], p[1]); x.lineTo(p[0] + p[2], 0.64); x.fill(); x.fillStyle = "#eef1ee"; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0] - 0.09, p[1] + 0.1); x.lineTo(p[0] - 0.03, p[1] + 0.085); x.lineTo(p[0] + 0.02, p[1] + 0.13); x.lineTo(p[0] + 0.1, p[1] + 0.11); x.fill(); }
      x.fillStyle = "#5f7d86"; x.fillRect(0, 0.64, 1, 0.36); x.fillStyle = "rgba(230,238,236,.25)"; for (let i = 0; i < 30; i++) x.fillRect(r(), 0.66 + r() * 0.3, 0.1 + r() * 0.2, 0.004);
      for (let i = 0; i < 26; i++) { const px = i / 25, h = 0.1 + r() * 0.16; x.fillStyle = r() < 0.5 ? "#24382f" : "#1b2c27"; for (let k = 0; k < 4; k++) { const y = 0.7 - h * (1 - k / 4), w = 0.012 + k * 0.009; x.beginPath(); x.moveTo(px, y - h * 0.18); x.lineTo(px - w, y + h * 0.24); x.lineTo(px + w, y + h * 0.24); x.fill(); } }
    },
    function blocks(x, r) {
      x.fillStyle = "#e9e1cf"; x.fillRect(0, 0, 1, 1);
      for (const b of [[0.1, 0.12, 0.36, 0.5, "#a6462e"], [0.42, 0.3, 0.46, 0.2, "#23384f"], [0.5, 0.56, 0.2, 0.32, "#d09a3e"], [0.16, 0.68, 0.28, 0.2, "#6f8577"], [0.74, 0.12, 0.13, 0.62, "#2c2a28"]]) { x.fillStyle = b[4]; x.fillRect(b[0], b[1], b[2], b[3]); x.fillStyle = "rgba(255,250,235,.07)"; for (let i = 0; i < 40; i++) x.fillRect(b[0] + r() * b[2], b[1] + r() * b[3], 0.05, 0.004); }
    },
    function arcs(x) {
      x.fillStyle = "#efe7d8"; x.fillRect(0, 0, 1, 1); const C = ["#c4613a", "#e0a84a", "#2f5560", "#8b9f86", "#d9b7a0"];
      for (let i = 0; i < 5; i++) { x.strokeStyle = C[i]; x.lineWidth = 0.05; x.beginPath(); x.arc(0.5, 0.74, 0.12 + i * 0.075, PI, 0); x.stroke(); } x.fillStyle = "#2f5560"; x.fillRect(0.08, 0.74, 0.84, 0.05); x.fillStyle = "#c4613a"; x.beginPath(); x.arc(0.76, 0.2, 0.07, 0, 7); x.fill();
    },
    function fern(x, r) {
      x.fillStyle = "#f1ead9"; x.fillRect(0, 0, 1, 1);
      for (const s of [[0.3, 0.9, -0.12, "#3f5d43"], [0.52, 0.94, 0.03, "#54764f"], [0.72, 0.9, 0.16, "#6f8a5e"]]) for (let i = 0; i < 15; i++) {
        const t = i / 15, px = s[0] + s[2] * t * t, y = s[1] - t * 0.76, L = 0.13 * Math.sin((0.12 + 0.86 * t) * 3.0); x.fillStyle = s[3]; x.fillRect(px - 0.003, y, 0.006, 0.06);
        for (const e of [-1, 1]) { x.save(); x.translate(px, y); x.rotate(e * 0.75 - PI / 2 + s[2]); x.beginPath(); x.ellipse(L / 2, 0, L / 2, 0.014, 0, 0, 7); x.fill(); x.restore(); }
      }
      x.fillStyle = "#6a6458"; for (let i = 0; i < 9; i++) x.fillRect(0.4 + i * 0.022, 0.955, 0.014 + r() * 0.006, 0.006);
    },
    function sitter(x) {
      const g = x.createRadialGradient(0.45, 0.4, 0.05, 0.5, 0.5, 0.75); g.addColorStop(0, "#6b5236"); g.addColorStop(1, "#1d140d"); x.fillStyle = g; x.fillRect(0, 0, 1, 1);
      x.fillStyle = "#17161a"; x.beginPath(); x.moveTo(0.1, 1); x.quadraticCurveTo(0.16, 0.66, 0.4, 0.6); x.lineTo(0.6, 0.6); x.quadraticCurveTo(0.86, 0.66, 0.92, 1); x.fill();
      x.fillStyle = "#e8dfcc"; x.beginPath(); x.moveTo(0.43, 0.59); x.lineTo(0.5, 0.78); x.lineTo(0.57, 0.59); x.fill(); x.fillStyle = "#7a2222"; x.beginPath(); x.moveTo(0.485, 0.63); x.lineTo(0.515, 0.63); x.lineTo(0.525, 0.8); x.lineTo(0.5, 0.84); x.lineTo(0.475, 0.8); x.fill();
      x.fillStyle = "#c99a78"; x.beginPath(); x.ellipse(0.5, 0.41, 0.115, 0.155, 0, 0, 7); x.fill(); x.fillRect(0.455, 0.5, 0.09, 0.1); x.fillStyle = "rgba(70,36,20,.35)"; x.beginPath(); x.ellipse(0.565, 0.43, 0.05, 0.13, 0, 0, 7); x.fill();
      x.fillStyle = "#3a2a20"; x.beginPath(); x.ellipse(0.5, 0.29, 0.13, 0.085, 0, 0, 7); x.fill(); x.fillRect(0.375, 0.29, 0.03, 0.12); x.fillRect(0.598, 0.29, 0.03, 0.12); x.fillStyle = "#2a1a14"; for (const e of [0.455, 0.545]) { x.fillRect(e - 0.02, 0.385, 0.04, 0.007); x.beginPath(); x.arc(e, 0.402, 0.008, 0, 7); x.fill(); } x.fillStyle = "#8d4e3c"; x.fillRect(0.465, 0.487, 0.07, 0.011); x.fillStyle = "rgba(80,40,24,.4)"; x.fillRect(0.496, 0.41, 0.012, 0.045);
    },
    function oak(x, r) {
      sky(x, "#5d6a78", "#d8cdb0", 0.7); for (let i = 0; i < 14; i++) { x.fillStyle = "rgba(240,236,224,.16)"; x.beginPath(); x.ellipse(r(), 0.1 + r() * 0.34, 0.12 + r() * 0.16, 0.03 + r() * 0.03, 0, 0, 7); x.fill(); }
      const g = x.createLinearGradient(0, 0.7, 0, 1); g.addColorStop(0, "#b59a55"); g.addColorStop(1, "#5c4a26"); x.fillStyle = g; x.fillRect(0, 0.7, 1, 0.3); for (let i = 0; i < 260; i++) { x.fillStyle = r() < 0.5 ? "rgba(70,52,20,.3)" : "rgba(226,204,130,.3)"; const y = 0.71 + r() * 0.29; x.fillRect(r(), y, 0.003, 0.015 + (y - 0.7) * 0.1); }
      x.fillStyle = "#2a221a"; x.beginPath(); x.moveTo(0.375, 0.76); x.quadraticCurveTo(0.4, 0.62, 0.385, 0.45); x.lineTo(0.43, 0.45); x.quadraticCurveTo(0.42, 0.62, 0.455, 0.76); x.fill();
      for (let i = 0; i < 46; i++) { const a = r() * 7, q = Math.sqrt(r()); x.fillStyle = pick(["#2f3b22", "#3d4b2a", "#4d5a31", "#262f1c"], r()); x.beginPath(); x.ellipse(0.41 + Math.cos(a) * q * 0.24, 0.4 + Math.sin(a) * q * 0.15, 0.05, 0.035, 0, 0, 7); x.fill(); }
    },
    function fruit(x) {
      x.fillStyle = "#3a3026"; x.fillRect(0, 0, 1, 1); const g = x.createLinearGradient(0, 0, 1, 0.6); g.addColorStop(0, "#7a6a50"); g.addColorStop(1, "#231a14"); x.fillStyle = g; x.fillRect(0, 0, 1, 0.64); x.fillStyle = "#8a5f3a"; x.fillRect(0, 0.64, 1, 0.36); x.fillStyle = "#e9e2d0"; x.beginPath(); x.moveTo(0.1, 0.72); x.lineTo(0.72, 0.68); x.lineTo(0.86, 0.96); x.lineTo(0.2, 1); x.fill();
      const ball = function (a, b, q, c) { const k = x.createRadialGradient(a - q * 0.35, b - q * 0.35, q * 0.05, a, b, q); k.addColorStop(0, "#fff1d0"); k.addColorStop(0.25, c); k.addColorStop(1, "#2a140c"); x.fillStyle = k; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); };
      ball(0.36, 0.55, 0.085, "#b0341f"); ball(0.5, 0.52, 0.09, "#d98c26"); ball(0.63, 0.56, 0.08, "#8f9a34"); ball(0.44, 0.46, 0.075, "#c0522a"); x.fillStyle = "#33586a"; x.beginPath(); x.moveTo(0.2, 0.58); x.lineTo(0.78, 0.58); x.quadraticCurveTo(0.72, 0.76, 0.56, 0.77); x.lineTo(0.42, 0.77); x.quadraticCurveTo(0.26, 0.76, 0.2, 0.58); x.fill(); x.fillStyle = "rgba(255,255,255,.25)"; x.fillRect(0.27, 0.62, 0.02, 0.09);
      ball(0.78, 0.82, 0.07, "#c23a24"); x.fillStyle = "#1f2a20"; x.fillRect(0.12, 0.26, 0.09, 0.44); x.fillRect(0.145, 0.12, 0.04, 0.16); x.fillStyle = "rgba(220,235,210,.3)"; x.fillRect(0.13, 0.3, 0.012, 0.34);
    },
    function strokes(x, r) {
      x.fillStyle = "#f2eee4"; x.fillRect(0, 0, 1, 1); x.lineCap = "round";
      for (let i = 0; i < 7; i++) { x.strokeStyle = i === 4 ? "#b5452c" : "rgba(26,26,28,.9)"; x.lineWidth = 0.014 + r() * 0.05; x.beginPath(); const y = 0.16 + i * 0.105; x.moveTo(0.14 + r() * 0.12, y); x.bezierCurveTo(0.35, y - 0.12 + r() * 0.2, 0.6, y - 0.1 + r() * 0.24, 0.72 + r() * 0.15, y + (r() - 0.5) * 0.1); x.stroke(); }
    },
    function sepia(x, r) {
      x.fillStyle = "#d9c6a0"; x.fillRect(0, 0, 1, 1); x.fillStyle = "#b8a078"; x.fillRect(0, 0.72, 1, 0.28); x.fillStyle = "#8d7550"; x.fillRect(0.16, 0.36, 0.68, 0.38); x.fillStyle = "#6a553a"; x.beginPath(); x.moveTo(0.1, 0.38); x.lineTo(0.5, 0.16); x.lineTo(0.9, 0.38); x.fill();
      x.fillStyle = "#4a3a26"; for (const w of [0.24, 0.64]) x.fillRect(w, 0.46, 0.11, 0.14); x.fillRect(0.45, 0.46, 0.1, 0.28); for (let i = 0; i < 4; i++) { const px = 0.27 + i * 0.15, h = 0.24 - (i % 2) * 0.05; x.fillStyle = "#33261a"; x.beginPath(); x.ellipse(px, 0.9 - h * 0.35, 0.045, h * 0.45, 0, 0, 7); x.fill(); x.fillStyle = "#c9ad84"; x.beginPath(); x.arc(px, 0.86 - h * 0.78, 0.026, 0, 7); x.fill(); }
      for (let i = 0; i < 200; i++) { x.fillStyle = "rgba(60,40,20,.07)"; x.fillRect(r(), r(), 0.012, 0.012); } const g = x.createRadialGradient(0.5, 0.5, 0.35, 0.5, 0.5, 0.75); g.addColorStop(0, "rgba(60,40,20,0)"); g.addColorStop(1, "rgba(50,32,16,.55)"); x.fillStyle = g; x.fillRect(0, 0, 1, 1);
    },
    function poster(x) {
      x.fillStyle = "#e2a13a"; x.fillRect(0, 0, 1, 1); x.fillStyle = "#b8371f"; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; x.beginPath(); x.moveTo(0.5, 0.42); x.lineTo(0.5 + Math.cos(a) * 1.2, 0.42 + Math.sin(a) * 1.2); x.lineTo(0.5 + Math.cos(a + 0.26) * 1.2, 0.42 + Math.sin(a + 0.26) * 1.2); x.fill(); }
      x.fillStyle = "#1d1b1a"; x.beginPath(); x.arc(0.5, 0.42, 0.24, 0, 7); x.fill(); x.fillStyle = "#e2a13a"; x.beginPath(); x.arc(0.5, 0.42, 0.075, 0, 7); x.fill(); x.fillStyle = "#1d1b1a"; x.fillRect(0, 0.76, 1, 0.24); x.fillStyle = "#f3e6c4"; for (let i = 0; i < 8; i++) x.fillRect(0.12 + i * 0.097, 0.81, 0.066, 0.085); x.fillRect(0.2, 0.925, 0.6, 0.018);
    },
    function persian(x, r) {
      x.fillStyle = "#5d2a24"; x.fillRect(0, 0, 1, 1); const fr = function (a, c) { x.fillStyle = c; x.fillRect(a, a, 1 - 2 * a, 1 - 2 * a); };
      fr(0.012, "#d9c79c"); fr(0.022, "#2a3142"); for (let i = 0; i < 20; i++) for (const s of [0, 1, 2, 3]) { const t = (i + 0.5) / 20, a = 0.075; x.save(); x.translate(s === 0 ? t : s === 1 ? t : s === 2 ? a : 1 - a, s === 0 ? a : s === 1 ? 1 - a : t); x.rotate(PI / 4); x.fillStyle = i % 2 ? "#bb9a62" : "#954a3a"; x.fillRect(-0.013, -0.013, 0.026, 0.026); x.fillStyle = "#efe0ba"; x.fillRect(-0.005, -0.005, 0.01, 0.01); x.restore(); }
      fr(0.128, "#d9c79c"); fr(0.138, "#6f3128");
      for (let i = 0; i < 260; i++) { const a = 0.16 + r() * 0.68, b = 0.16 + r() * 0.68; for (const e of [[a, b], [1 - a, b], [a, 1 - b], [1 - a, 1 - b]]) { x.fillStyle = pick(["#bb9a62", "#38465f", "#d9c79c", "#5a7a62"], (i * 0.37) % 1); x.beginPath(); x.ellipse(e[0], e[1], 0.008, 0.005, i, 0, 7); x.fill(); } }
      for (const q of [[0.3, "#2a3142"], [0.25, "#bb9a62"], [0.235, "#7d3a2e"], [0.16, "#d9c79c"], [0.145, "#33405a"], [0.06, "#bb9a62"]]) { x.fillStyle = q[1]; x.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.2832, k = q[0] * (1 + 0.1 * Math.cos(a * 8)); x.lineTo(0.5 + Math.cos(a) * k, 0.5 + Math.sin(a) * k); } x.fill(); }
      for (const e of [[0.14, 0.14, 0], [0.86, 0.14, 1], [0.86, 0.86, 2], [0.14, 0.86, 3]]) { x.save(); x.translate(e[0], e[1]); x.rotate(e[2] * PI / 2); x.fillStyle = "#2a3142"; x.beginPath(); x.moveTo(0, 0); x.lineTo(0.2, 0); x.quadraticCurveTo(0.08, 0.08, 0, 0.2); x.fill(); x.fillStyle = "#bb9a62"; x.beginPath(); x.arc(0.055, 0.055, 0.025, 0, 7); x.fill(); x.restore(); }
      wool(x, r);
    },
    function kilim(x, r) {
      const C = ["#a8472e", "#d8b676", "#2f4a52", "#e8dcc0", "#7a2f28", "#c98a3c"]; x.fillStyle = "#d8b676"; x.fillRect(0, 0, 1, 1);
      for (let b = 0; b < 9; b++) { const y = b / 9; x.fillStyle = C[b % 5]; x.fillRect(0, y, 1, 1 / 9); const n = b % 2 ? 12 : 8; for (let i = 0; i < n; i++) { const w = 1 / n, a = i * w; x.fillStyle = C[(b + 2 + (i % 2)) % 6]; x.beginPath(); if (b % 2) { x.moveTo(a, y + 0.1); x.lineTo(a + w / 2, y + 0.012); x.lineTo(a + w, y + 0.1); } else { x.moveTo(a + w / 2, y + 0.008); x.lineTo(a + w * 0.95, y + 0.055); x.lineTo(a + w / 2, y + 0.103); x.lineTo(a + w * 0.05, y + 0.055); } x.fill(); } x.fillStyle = "#33261c"; x.fillRect(0, y, 1, 0.005); }
      wool(x, r);
    },
    function lattice(x, r) {
      x.fillStyle = "#e6e0d3"; x.fillRect(0, 0, 1, 1); x.strokeStyle = "#4a4a4c"; x.lineWidth = 0.011; for (let i = -6; i < 12; i++) for (const e of [1, -1]) { x.beginPath(); x.moveTo(i / 6, e > 0 ? 0 : 1); x.lineTo(i / 6 + 1, e > 0 ? 1 : 0); x.stroke(); } x.strokeStyle = "#d8d1c2"; x.lineWidth = 0.05; x.strokeRect(0.02, 0.02, 0.96, 0.96); wool(x, r);
    },
    function bordered(x, r) { x.fillStyle = "#8f8a82"; x.fillRect(0, 0, 1, 1); x.fillStyle = "#f0ece4"; x.fillRect(0.03, 0.03, 0.94, 0.94); x.fillStyle = "#c9c3b8"; x.fillRect(0.055, 0.055, 0.89, 0.89); x.fillStyle = "#e4dfd5"; x.fillRect(0.07, 0.07, 0.86, 0.86); wool(x, r); },
  ];
  function sky(x, a, b, y) { const g = x.createLinearGradient(0, 0, 0, y); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 1, 1); }
  function ridge(x, r, y, amp, c) { const p = r() * 7, q = r() * 7; x.fillStyle = c; x.beginPath(); x.moveTo(0, 1); for (let i = 0; i <= 40; i++) { const u = i / 40; x.lineTo(u, y + amp * (Math.sin(u * 5 + p) * 0.6 + Math.sin(u * 11 + q) * 0.3 + Math.sin(u * 27 + p) * 0.08)); } x.lineTo(1, 1); x.fill(); }
  function wool(x, r) { for (let i = 0; i < 2600; i++) { x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.06)"; x.fillRect(r(), r(), 0.006, 0.006); } }
  function decor() {
    if (decorOK != null) return decorOK; const T = window.THREE; decorOK = false;
    if (!T || !CBZ.fitoutDecalTex || typeof document === "undefined") return false;
    const n = CBZ.deviceClass === "phone" ? 512 : 1024, q = n / 4, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"); if (!x || !x.createLinearGradient) return false;
    DECOR.forEach(function (p, i) { x.save(); x.beginPath(); x.rect((i % 4) * q, (i >> 2) * q, q, q); x.clip(); x.translate((i % 4) * q, (i >> 2) * q); x.scale(q, q); p(x, R0(i + 3)); x.restore(); });
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.name = "fitout:decor";
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    CBZ.fitoutDecalTex("decor", t); return (decorOK = true);
  }
  const DN = {}; DECOR.forEach(function (p, i) { DN[p.name] = i; });
  /* one picture of the canvas on a flat rectangle: about (lx, y, lz) in the pen's
     frame, facing out of the wall, or up (o.floor: w along x, h along z) */
  // [place 0..1, place in the cell] along a rug `len` long and `short` wide: the border E keeps its width, and the field repeats, every other one mirrored, so that no medallion is drawn out
  function fold(len, short, E) {
    const b = E * short / len, F = 1 - 2 * b, m = Math.max(1, Math.round(F * len / ((1 - 2 * E) * short * 1.5))), n = Math.ceil(F * len / m / 0.8), L = [[0, 0], [b, E]];
    for (let k = 0; k < m; k++) for (let i = 1; i <= n; i++) L.push([b + F * (k + i / n) / m, E + (1 - 2 * E) * (k & 1 ? 1 - i / n : i / n)]);
    L.push([1, m & 1 ? 1 : 0]); return L;
  }
  function print(f, cell, lx, y, lz, w, h, o) {
    o = o || {}; const B = f.B; if (!B.bucket) return; if (!decor()) { if (o.floor) f(lx, y - 0.002, lz, w, 0.004, h, 0x8a5a48, { faces: 4 }); else f(lx, y, lz - 0.002, w, h, 0.004, 0x5a7a9a, { faces: 16 }); return; }
    const bk = B.bucket("decal:decor"), i = typeof cell === "string" ? DN[cell] : cell, e = 0.004, u0 = (i % 4) / 4 + e, v1 = 1 - (i >> 2) / 4 - e, s = 0.25 - 2 * e, C = rgb(o.tint == null ? 0xffffff : o.tint), n = f.P(0, 1), z0 = f.P(0, 0), nx = n.x - z0.x, nz = n.z - z0.z;
    const nu = Math.max(1, Math.ceil(w / 0.8)), nv = Math.max(1, Math.ceil(h / 0.8));
    B.later.push(function () {
      let U = [], V = []; if (o.hem) { const q = Math.min(w, h); U = fold(w, q, o.hem); V = fold(h, q, o.hem); } else { for (let q = 0; q <= nu; q++) U.push([q / nu, q / nu]); for (let q = 0; q <= nv; q++) V.push([q / nv, q / nv]); }
      grid(bk, f.m < 0 ? U.reverse() : U, V, null, function (p0, q0) {
        const u = p0[0], v = q0[0], tu = p0[1], tv = q0[1];
        const p = o.floor ? f.P(lx + (u - 0.5) * w, lz - (v - 0.5) * h) : f.P(lx + (u - 0.5) * w, lz); bk.pos.push(p.x, f.fy + y + (o.floor ? 0 : (v - 0.5) * h), p.z);
        if (o.floor) bk.nor.push(0, 1, 0); else bk.nor.push(nx, 0, nz); bk.col.push(C[0], C[1], C[2]); bk.uv.push(u0 + (f.m < 0 && !o.floor ? 1 - tu : tu) * s, v1 - s + tv * s);
      });
    });
  }
  const FRAMES = { black: [0x1d1b19, 0.028, 0.022], wood: [0x7a5636, 0.034, 0.022], white: [0xf2efe8, 0.03, 0.022], gilt: [0xb8924a, 0.07, 0.04], thin: [0x2a2826, 0.014, 0.014] };
  // a framed picture on the wall, its middle at (lx, y)
  function picture(f, lx, y, w, h, o) {
    o = o || {}; const fr = FRAMES[o.frame || "black"] || FRAMES.black, col = o.col == null ? fr[0] : o.col, z = 0.012;
    f.form(FK.panel(w, h, fr[2], { rail: fr[1], deep: fr[2] * 0.6, bev: fr[1] * 0.45, open: true }), lx, y, z, col, { mat: o.frame === "wood" ? "grain" : null });
    const iw = w - fr[1] * 1.6, ih = h - fr[1] * 1.6, mt = o.mount ? Math.min(iw, ih) * 0.14 : 0;
    if (mt) f(lx, y, z + 0.003, iw, ih, 0.004, 0xf4f0e6, { faces: 16 });
    print(f, o.cell == null ? 0 : o.cell, lx, y, z + (mt ? 0.0085 : 0.005), iw - mt * 2, ih - mt * 2);
  }
  // looking-glass: paler toward one corner, so it reads as glass and not as a grey board
  function glassy(w, h) {
    return FK.sheet("gl" + Math.round(w * 1000) + "|" + Math.round(h * 1000), 4, 6, function (u, v) { const s = u * 0.55 + v * 0.75, k = Math.max(0, 1 - Math.abs(s - 0.72) * 5) * 0.16 + Math.max(0, 1 - Math.abs(s - 0.98) * 9) * 0.1; return [(u - 0.5) * w, (v - 0.5) * h, 0, 0.74 + 0.12 * v + k]; });
  }
  // a mirror; o.frame as a picture's, "none" (a bevelled edge), "arch"
  function mirror(f, lx, y, w, h, o) {
    o = o || {}; const M = 0xd3dee3, z = o.z == null ? 0.012 : o.z;
    if (o.frame === "none") { f.put({ round: 0.004 }, lx, y, z + 0.004, w, h, 0.008, 0xb8c4ca); f.form(glassy(w - 0.03, h - 0.03), lx, y, z + 0.0095, M); return; }
    if (o.frame === "round") { const G = FK.pose(FK.shape({ lathe: "disc", seg: 28 }, w, 0.03, h), PI / 2, 0, 0); f.put({ form: G }, lx, y, z + 0.015, 1, 1, 1, o.col == null ? BRASS : o.col); const D = FK.pose(FK.shape({ cyl: 1, seg: 28 }, w - 0.05, 0.004, h - 0.05), PI / 2, 0, 0); f.put({ form: D }, lx, y, z + 0.032, 1, 1, 1, 0xb9c8cf); return; }
    const fr = FRAMES[o.frame || "wood"] || FRAMES.wood; f.form(FK.panel(w, h, fr[2] + 0.004, { rail: fr[1], deep: fr[2] * 0.6, bev: fr[1] * 0.4, open: true }), lx, y, z, o.col == null ? fr[0] : o.col, { mat: (o.frame || "wood") === "wood" ? "grain" : null });
    f.form(glassy(w - fr[1] * 1.7, h - fr[1] * 1.7), lx, y, z + 0.006, M);
  }
  /* A RUG flat on the floor about (x, z): sx by sz building-local metres. kind a
     cell of the canvas; tint colours the plain ones. lift: it lies on another. */
  function rug(B, x, z, sx, sz, kind, tint, lift) {
    const f = pen(B, x, z, 0), y = 0.013 + (lift || 0);
    f(0, y / 2, 0, sx, y, sz, shade(tint == null ? 0x8a6a50 : tint, 0.62), { faces: 51 });
    print(f, kind, 0, y, 0, sx, sz, { floor: true, hem: kind === "persian" ? 0.138 : 0.075, tint: tint == null || kind === "persian" || kind === "kilim" ? 0xffffff : mix(tint, 0xffffff, 0.12) });
  }

  /* ======================================================================== FRONTS AND PULLS */
  function pull(f, lx, y, z, kind, col, flat) {
    if (!kind || kind === "none") return;
    if (kind === "knob") { f.put({ form: FK.pose(FK.shape({ lathe: "knob", seg: 8 }, 0.032, 0.028, 0.032), PI / 2, 0, 0) }, lx, y, z + 0.014, 1, 1, 1, col); return; }
    if (kind === "cup") { f.form(FK.loft("cuppull", function () { return [[-0.045, 0, 0], [-0.045, 0.036, 0.034, { e: 2, sharp: 1 }], [-0.02, 0.046, 0.044], [0.02, 0.046, 0.044], [0.045, 0.036, 0.034, { sharp: 1 }], [0.045, 0, 0]]; }, { axis: "x", seg: 8 }), lx, y, z + 0.004, col); return; }
    if (LOW) { const l = kind === "long" ? 0.32 : 0.11; f(lx, y, z + 0.028, flat ? l : 0.012, flat ? 0.012 : l, 0.012, col); return; }
    const L = kind === "long" ? 0.34 : 0.13, r = kind === "long" ? 0.007 : 0.0055, q = 0.032;
    const a = L / 2 - 0.012; f.tube(flat ? [[lx - a, y, z], [lx - a, y, z + q * 0.7], [lx - a + 0.012, y, z + q], [lx + a - 0.012, y, z + q], [lx + a, y, z + q * 0.7], [lx + a, y, z]] : [[lx, y - a, z], [lx, y - a, z + q * 0.7], [lx, y - a + 0.012, z + q], [lx, y + a - 0.012, z + q], [lx, y + a, z + q * 0.7], [lx, y + a, z]], r, col, { seg: 5 });
  }
  /* A CUPBOARD OR DRAWER FRONT, 20 mm thick, its back on z. o.style slab |
     shaker | bead | raised | glass, o.pull knob | bar | cup | long | none, o.side the handle's
     side (-1 | 1; 0 in the middle: a drawer), o.hy the handle's height off the middle */
  function front(f, lx, y, z, w, h, col, o) {
    o = o || {}; const T = 0.02, W = w - 0.005, HH = h - 0.005, st = o.style || "shaker", M = { mat: o.mat || "paint" };
    if (st === "slab" || Math.min(w, h) < 0.17) f.put({ round: 0.003 }, lx, y, z + T / 2, W, HH, T, col, M);
    else f.form(FK.panel(W, HH, T, { rail: st === "bead" ? 0.05 : 0.062, deep: 0.009, bev: st === "shaker" ? 0.003 : 0.011, raise: st === "raised", open: st === "glass" }), lx, y, z, col, M);
    if (st === "glass") f(lx, y, z + 0.008, W - 0.1, HH - 0.1, 0.004, GLASSC, { glass: true });
    const e = o.side || 0; pull(f, lx + e * (w / 2 - 0.034), y + (o.hy || 0), z + T, o.pull == null ? "knob" : o.pull, o.metal == null ? STEEL : o.metal, !e);
  }
  // the flat about an oval hole: x0..x1 by z0..z1 with the hole { x0, x1, z0, z1, e } through it
  function ringTop(x0, x1, z0, z1, q) {
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, A = [], n = LOW ? 16 : 28;
    for (let i = 0; i < n; i++) A.push(i / n * 2 * PI); for (const x of [x0, x1]) for (const z of [z0, z1]) A.push((Math.atan2(z - cz, x - cx) + 2 * PI) % (2 * PI));
    A.sort(function (a, b) { return a - b; }); A.push(A[0] + 2 * PI);
    return FK.sheet("rt" + [x0, x1, z0, z1, q.x0, q.x1, q.z0, q.z1].map(function (v) { return Math.round(v * 1000); }).join("|"), A.length - 1, 1, function (u, v, i, j) {
      const c = Math.cos(A[i]), s = Math.sin(A[i]), p = 2 / q.e;
      if (!j) return [cx + (q.x1 - q.x0) / 2 * Math.sign(c) * Math.pow(Math.abs(c), p), 0, cz + (q.z1 - q.z0) / 2 * Math.sign(s) * Math.pow(Math.abs(s), p)];
      const k = Math.min(Math.abs(c) < 1e-6 ? 1e9 : ((c > 0 ? x1 : x0) - cx) / c, Math.abs(s) < 1e-6 ? 1e9 : ((s > 0 ? z1 : z0) - cz) / s); return [cx + c * k, 0, cz + s * k];
    });
  }
  // a top with a hole through it (a sink; a basin's is oval, hole.e): x0..x1, z0..z1, its nose rounded at z1
  function cutTop(f, x0, x1, z0, z1, y0, y1, hole, col, mat) {
    const h = y1 - y0, y = (y0 + y1) / 2, q = { mat: mat }, zf = z1 - 0.018;
    // (each piece laps the next by 2 mm: edge to edge, a hairline of what is under them shows)
    const L = 0.002, part = function (a, b, c, d) { f((a + b) / 2, y, (c + d) / 2, b - a, h, d - c, col, q); };
    if (!hole) part(x0, x1, z0, zf + L);
    else if (hole.e) { const a = Math.max(x0, hole.x0 - 0.05), b = Math.min(x1, hole.x1 + 0.05); f.form(ringTop(a, b, z0, zf + L, hole), 0, y1, 0, col, q); if (a > x0 + 0.004) part(x0, a, z0, zf + L); if (b < x1 - 0.004) part(b, x1, z0, zf + L); }
    else { part(x0, hole.x0, z0, zf + L); part(hole.x1, x1, z0, zf + L); part(hole.x0 - L, hole.x1 + L, z0, hole.z0); part(hole.x0 - L, hole.x1 + L, hole.z1, zf + L); }
    f.put({ round: Math.min(0.012, h * 0.35) }, (x0 + x1) / 2, y, z1 - 0.018, x1 - x0, h, 0.036, col, q);
  }
  /* A BASIN let into a top: its rim on y = 0, w by d, `deep` under it; e its outline (2 an ellipse, 8 a square) */
  function bowlForm(w, d, deep, e, rim) {
    rim = rim == null ? 0.02 : rim;
    return FK.loft("bs" + [w, d, deep, e, rim].map(function (v) { return Math.round(v * 1000); }).join("|"), function () {
      return [[-0.002, w + 2 * rim, d + 2 * rim, { sharp: 1 }], [0.005, w + 2 * rim - 0.004, d + 2 * rim - 0.004], [0.007, w + rim, d + rim], [0.003, w, d], [-0.02, w - 0.008, d - 0.008, { ao: 0.92 }], [-deep * 0.6, w * 0.95, d * 0.94, { ao: 0.8 }], [-deep * 0.9, w * 0.84, d * 0.82, { ao: 0.7 }], [-deep, w * 0.62, d * 0.6, { ao: 0.68 }], [-deep - 0.004, 0, 0, { ao: 0.62 }]];
    }, { e: e, seg: LOW ? 16 : 24 });
  }
  /* A TAP at (lx, y, lz), its spout out toward the pen's front. kind "swan" a
     high mixer, "pillar" a basin mixer, "bridge" two crossheads, "wall" out of a wall */
  function tap(f, lx, y, lz, kind, col) {
    if (kind === "pillar") { f.stand({ cyl: 0.8, seg: 10 }, lx, y, lz, 0.042, 0.1, 0.042, col); f.tube([[lx, y + 0.075, lz], [lx, y + 0.092, lz + 0.05], [lx, y + 0.085, lz + 0.12], [lx, y + 0.066, lz + 0.128]], 0.0105, col, { seg: 6 }); f.tube([[lx, y + 0.1, lz], [lx, y + 0.125, lz - 0.01], [lx, y + 0.135, lz + 0.05]], 0.006, col, { seg: 5 }); return; }
    if (kind === "wall") { f.disc(lx, y, lz + 0.008, 0.06, 0.016, col); f.tube([[lx, y, lz], [lx, y, lz + 0.13], [lx, y - 0.012, lz + 0.155], [lx, y - 0.035, lz + 0.16]], 0.011, col, { seg: 6 }); for (const e of [-1, 1]) { f.disc(lx + e * 0.1, y, lz + 0.02, 0.045, 0.04, col); f.bar(lx + e * 0.1, y, lz + 0.05, 0.06, 0.011, col); f(lx + e * 0.1, y, lz + 0.05, 0.011, 0.06, 0.011, col); } return; }
    const up = 0.3, r = 0.011;
    f.stand({ lathe: "disc", seg: 10 }, lx, y, lz, 0.055, 0.02, 0.055, col);
    if (kind === "bridge") { f.bar(lx, y + 0.075, lz, 0.18, 0.018, col); for (const e of [-1, 1]) { f.post(lx + e * 0.09, y + 0.045, lz, 0.026, 0.09, col); f.bar(lx + e * 0.09, y + 0.112, lz, 0.062, 0.011, col); f(lx + e * 0.09, y + 0.112, lz, 0.011, 0.011, 0.062, col); f.post(lx + e * 0.09, y + 0.1, lz, 0.016, 0.03, col); } }
    f.tube([[lx, y, lz], [lx, y + up - 0.09, lz], [lx, y + up - 0.03, lz + 0.022], [lx, y + up, lz + 0.085], [lx, y + up - 0.025, lz + 0.155], [lx, y + up - 0.09, lz + 0.175]], r, col, { seg: 7 }); f.post(lx, y + up - 0.1, lz + 0.175, 0.026, 0.03, col);
    if (kind !== "bridge") f.tube([[lx + 0.012, y + 0.075, lz], [lx + 0.05, y + 0.08, lz], [lx + 0.075, y + 0.1, lz]], 0.0065, col, { seg: 5 });
  }

  /* ======================================================================== SMALL THINGS, each stood at (lx, y, lz) */
  const POSY = [0xd8584a, 0xe9b13c, 0xf2efe6, 0xb87ab0, 0xe58aa0, 0x6f86c9], GLAZE = [0xe9e4d8, 0x3f6076, 0x7d8f78, 0xb5623f, 0x23262b, 0xc9a35a, 0x9fb4bd];
  const T = {
    // a bowl, with fruit in it unless it is somebody's keys
    bowl: function (f, lx, y, lz, s, o) {
      o = o || {}; const d = o.d || 0.28, col = o.col == null ? pick(GLAZE, H(s, 1, 0x11)) : o.col; f.stand({ lathe: "bowl", seg: LOW ? 9 : 13 }, lx, y, lz, d, d * 0.32, d, col); if (o.empty) return;
      const F2 = [0xc9402c, 0xe08a2a, 0x8fa83c, 0xd9b23a]; for (let i = 0; i < 5; i++) { const a = i * 1.256 + s, r = i ? d * 0.24 : 0; f.put({ lathe: "orb", seg: LOW ? 5 : 6 }, lx + Math.cos(a) * r, y + d * (i ? 0.29 : 0.38), lz + Math.sin(a) * r, 0.078, 0.074, 0.078, F2[(i + (s | 0)) % 4]); }
    },
    vase: function (f, lx, y, lz, s, o) {
      o = o || {}; const h = o.h || 0.2, col = o.col == null ? pick(GLAZE, H(s, 2, 0x12)) : o.col; f.stand({ lathe: "vase", seg: LOW ? 8 : 11 }, lx, y, lz, h * 0.62, h, h * 0.62, col); if (o.empty) return;
      const c = pick(POSY, H(s, 3, 0x13)), n = LOW ? 5 : 9; for (let i = 0; i < n; i++) { const a = i * 2.4 + s, r = 0.03 + 0.09 * Math.sqrt(i / n), q = y + h * (1.5 + 0.35 * H(i, s, 0x14)); f.tube([[lx, y + h * 0.9, lz], [lx + Math.cos(a) * r * 0.5, y + h * 1.25, lz + Math.sin(a) * r * 0.5], [lx + Math.cos(a) * r, q, lz + Math.sin(a) * r]], 0.0028, 0x52703f, { seg: 3, open: true }); f.put({ lathe: "orb", seg: 6 }, lx + Math.cos(a) * r, q, lz + Math.sin(a) * r, 0.052, 0.036, 0.052, i % 3 ? c : shade(c, 1.15)); f.put({ round: 0.002 }, lx + Math.cos(a + 1) * r, y + h * 1.18, lz + Math.sin(a + 1) * r, 0.05, 0.004, 0.022, 0x5f7d48, { turn: -a }); }
    },
    // a tall vase of cut flowers in full bloom, h the vase, half as wide again as it is high: a hall's table, a sideboard
    flowers: function (f, lx, y, lz, s, o) {
      o = o || {}; const h = o.h || 0.36, R = h * 0.95, n = o.n || (LOW ? 7 : 14), c = o.cols || pick([[0xf3ece0, 0xe7b8b0, 0xf6f1e8], [0xc9483f, 0xe9b9a8, 0xf3ece0], [0xf0e3c4, 0xe8a94a, 0xf6f1e8], [0xb9a3cf, 0xf3ece0, 0x7f86c4]], H(s, 6, 0x24));
      f.stand({ lathe: "vase", seg: LOW ? 7 : 12 }, lx, y, lz, h * 0.66, h, h * 0.66, o.col == null ? pick(GLAZE, H(s, 7, 0x25)) : o.col);
      const cup = function (d) { return FK.sheet("bloom" + d, LOW ? 6 : 9, 2, function (u, v) { const a = u * 2 * PI, r = v * (0.5 + 0.05 * Math.cos(a * 5)) * d; return [Math.cos(a) * r, (0.34 * v * v - 0.12) * d, Math.sin(a) * r, 0.62 + 0.38 * v]; }); };
      const eye = function (d) { return FK.sheet("eye" + d, 6, 1, function (u, v) { const a = u * 2 * PI; return [Math.cos(a) * v * d * 0.17, (0.1 - 0.12 * v) * d, Math.sin(a) * v * d * 0.17, 1.1 - 0.4 * v]; }); };
      const blade = function (l) { return FK.sheet("frond" + l, 2, 3, function (u, v) { const w = Math.sin(PI * Math.min(1, 0.12 + v * 0.88)) * 0.16; return [(u - 0.5) * 2 * w * l, (0.5 * v - 0.55 * v * v) * l, v * l, 0.8 + 0.4 * Math.abs(u - 0.5)]; }, { two: true }); };
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + s, t = Math.sqrt((i + 0.4) / n), r = R * 0.8 * t, q = y + h * 0.96 + R * (1.02 - 0.72 * t * t) + 0.04 * H(i, s, 0x26), X = Math.cos(a), Z = Math.sin(a), d = Math.round((0.3 + 0.1 * H(s, i, 0x27)) * h * 50) / 50, col = c[(i * 7 + (s | 0)) % c.length];
        if (i % 2 === 0 || !LOW) f.tube([[lx + X * 0.02, y + h * 0.9, lz + Z * 0.02], [lx + X * r * 0.55, (y + h + q) / 2, lz + Z * r * 0.55], [lx + X * r, q, lz + Z * r]], 0.0035, 0x4f6b3c, { seg: 3, open: true });
        const G = function (g, k) { f.form(FK.pose(g, Z * t * 0.95, 0, -X * t * 0.95), lx + X * r, q, lz + Z * r, k); }; G(cup(d), col); G(eye(d), i % 3 ? shade(col, 0.8) : 0xe3b84c);
      }
      for (let i = 0; i < (LOW ? 4 : 9); i++) { const a = i * 2.1 + s; f.form(blade(Math.round(h * (0.7 + 0.3 * H(i, s, 0x28)) * 20) / 20), lx + Math.cos(a) * 0.03, y + h * 0.94 + 0.03 * (i % 3), lz + Math.sin(a) * 0.03, shade(0x4f6b3c, 0.85 + 0.35 * H(s, i, 0x29)), { turn: PI / 2 - a }); }
    },
    mug: function (f, lx, y, lz, s, o) { const col = o && o.col != null ? o.col : pick(GLAZE, H(s, 4, 0x15)); f.stand({ lathe: "mug", seg: 9 }, lx, y, lz, 0.082, 0.095, 0.082, col); f.tube([[lx + 0.038, y + 0.075, lz], [lx + 0.066, y + 0.07, lz], [lx + 0.068, y + 0.035, lz], [lx + 0.038, y + 0.022, lz]], 0.005, col, { seg: 4, open: true }); if (!LOW) f.put({ cyl: 1, seg: 8 }, lx, y + 0.078, lz, 0.066, 0.002, 0.066, 0x4a2f1e); },
    books: function (f, lx, y, lz, s, o) { const n = Math.min((o && o.n) || 3, LOW ? 2 : 9); let q = y; for (let i = 0; i < n; i++) { const w = 0.24 - i * 0.02 - H(s, i, 0x16) * 0.03, h = 0.018 + H(s, i, 0x17) * 0.02, c = pick([0x7b2f2a, 0x2f4a6b, 0xd9d2c0, 0x3d5a3a, 0xa8672f, 0x2a2a2e], H(s, i, 0x18)), t = (H(s, i, 0x19) - 0.5) * 0.5; f.put({ round: 0.002 }, lx, q + h / 2, lz, w, h, w * 0.7, c, { turn: t }); if (!LOW) f.put({ round: 0 }, lx + 0.003 * Math.cos(t), q + h / 2, lz, w - 0.002, h * 0.72, w * 0.7 + 0.002, 0xece5d3, { turn: t }); q += h; } return q; },
    mags: function (f, lx, y, lz, s) { for (let i = 0; i < 3; i++) f.put({ round: 0.001 }, lx + 0.012 * i, y + 0.004 + i * 0.006, lz, 0.21, 0.005, 0.28, pick([0xb8483a, 0xe9e2d2, 0x2f4a6b, 0xd9a83a, 0x6f8577], H(s, i, 0x1a)), { turn: 0.2 + (H(s, i, 0x1b) - 0.5) * 0.9 }); },
    candle: function (f, lx, y, lz, h, col) { f.stand({ lathe: "stick", seg: LOW ? 5 : 8 }, lx, y, lz, 0.09, h * 0.62, 0.09, col == null ? BRASS : col); f.post(lx, y + h * 0.8, lz, 0.021, h * 0.38, 0xf3ead2); f.post(lx, y + h + 0.004, lz, 0.002, 0.012, INK); },
    clock: function (f, lx, y, lz, col) { f.put({ round: 0.02 }, lx, y + 0.12, lz, 0.2, 0.24, 0.1, col); f.stand({ round: 0.006 }, lx, y, lz, 0.25, 0.025, 0.13, shade(col, 0.85)); f.disc(lx, y + 0.135, lz + 0.053, 0.15, 0.008, BRASS); f.disc(lx, y + 0.135, lz + 0.0585, 0.13, 0.004, 0xf4efe0); f.hang(lx, y + 0.135, lz, { r: 0.065, d1: 0.0615, d2: 0.0635, lh: 0.032, lm: 0.05, wh: 0.006, wm: 0.004, th: 0.0015, col: INK, range: 14 }); },
    photo: function (f, lx, y, lz, s) { const w = 0.12 + H(s, 5, 0x1c) * 0.05, h = w * 1.25, g = f.at(lx, lz, (H(s, 6, 0x1d) - 0.5) * 0.7, y); g.form(FK.panel(w, h, 0.014, { rail: 0.014, deep: 0.006, bev: 0.004, open: true }), 0, h / 2, 0, pick([BRASS, 0x7a5636, 0x23211f, 0xc9cdd1], H(s, 7, 0x1e))); print(g, pick([10, 10, 7, 1], H(s, 8, 0x1f)), 0, h / 2, 0.006, w - 0.02, h - 0.02); g.put({ round: 0 }, 0, h * 0.3, -0.03, 0.03, h * 0.6, 0.004, 0x23211f); },
    bottle: function (f, lx, y, lz, col, h, o) { h = h || 0.3; f.stand({ lathe: "bottle", seg: LOW ? 6 : 9 }, lx, y, lz, h * 0.25, h, h * 0.25, col); f.put({ cyl: 1, seg: LOW ? 6 : 9 }, lx, y + h * 0.32, lz, h * 0.253, h * 0.22, h * 0.253, (o && o.label) || 0xe9e0c6); },
    glass: function (f, lx, y, lz) { f.stand({ lathe: "disc", seg: 9 }, lx, y, lz, 0.07, 0.006, 0.07, 0xd9e4e8); f.post(lx, y + 0.05, lz, 0.007, 0.09, 0xd9e4e8); f.stand({ lathe: "bowl", seg: 9 }, lx, y + 0.09, lz, 0.075, 0.095, 0.075, GLASSC, { glass: true }); },
    plate: function (f, lx, y, lz, d, col) { f.stand({ lathe: LOW ? "dish" : "plate", seg: LOW ? 8 : 12 }, lx, y, lz, d || 0.26, 0.02, d || 0.26, col == null ? 0xf4f2ec : col); },
    remote: function (f, lx, y, lz, t) { f.put({ round: 0.006 }, lx, y + 0.009, lz, 0.045, 0.018, 0.17, 0x1e1f22, { turn: t || 0.4 }); },
    // a place laid at a table: the diner sits at -z of it
    place: function (f, lx, y, lz, rich) { T.plate(f, lx, y, lz, 0.27); if (rich && !LOW) T.plate(f, lx, y + 0.018, lz, 0.2, 0xe9e2cf); for (const e of [-1, 1]) f.put({ round: 0.001 }, lx + e * 0.17, y + 0.003, lz, 0.016, 0.004, 0.19, 0xc9cdd0); if (rich && !LOW) f.put({ round: 0.001 }, lx + 0.195, y + 0.003, lz, 0.014, 0.004, 0.19, 0xc9cdd0); T.glass(f, lx + 0.14, y, lz + 0.17); f.put({ pillow: 1 }, lx - 0.2, y + 0.008, lz, 0.07, 0.016, 0.18, rich ? 0xf1ece0 : 0xb5623f, { mat: "uph" }); },
    kettle: function (f, lx, y, lz, col, stove) { f.stand({ lathe: "jar", seg: 12 }, lx, y, lz, 0.17, 0.17, 0.17, col); f.put({ lathe: "knob", seg: 7 }, lx, y + 0.182, lz, 0.026, 0.026, 0.026, INK); f.tube([[lx + 0.075, y + 0.07, lz], [lx + 0.115, y + 0.12, lz], [lx + 0.125, y + 0.15, lz]], 0.013, col, { seg: 6 }); if (stove) f.tube([[lx - 0.06, y + 0.14, lz], [lx - 0.05, y + 0.23, lz], [lx, y + 0.25, lz], [lx + 0.05, y + 0.23, lz], [lx + 0.06, y + 0.14, lz]], 0.008, INK, { seg: 5 }); else { f.stand({ lathe: "disc", seg: 12 }, lx, y, lz, 0.17, 0.018, 0.17, INK); f.tube([[lx - 0.06, y + 0.15, lz], [lx - 0.125, y + 0.145, lz], [lx - 0.13, y + 0.06, lz], [lx - 0.075, y + 0.04, lz]], 0.012, INK, { seg: 5 }); } },
    toaster: function (f, lx, y, lz, col) { f.put({ round: 0.03 }, lx, y + 0.1, lz, 0.29, 0.18, 0.17, col); for (const e of [-1, 1]) f(lx, y + 0.1905, lz + e * 0.032, 0.2, 0.002, 0.026, INK); f(lx + 0.152, y + 0.12, lz, 0.02, 0.018, 0.03, INK); },
    jar: function (f, lx, y, lz, h, col) { f.stand({ lathe: "jar", seg: 10 }, lx, y, lz, h * 0.62, h, h * 0.62, col); f.stand({ lathe: "disc", seg: 10 }, lx, y + h, lz, h * 0.34, 0.02, h * 0.34, shade(col, 0.8)); },
    utensils: function (f, lx, y, lz, s) { f.stand({ lathe: "mug", seg: 10 }, lx, y, lz, 0.11, 0.14, 0.11, pick(GLAZE, H(s, 9, 0x20))); for (let i = 0; i < 5; i++) { const a = i * 1.3 + s, r = 0.045; f.tube([[lx, y + 0.05, lz], [lx + Math.cos(a) * r, y + 0.26 + 0.02 * (i % 3), lz + Math.sin(a) * r]], 0.005, i % 2 ? 0xb58a58 : 0x8e9498, { seg: 4 }); f.put({ pillow: 1 }, lx + Math.cos(a) * r * 1.1, y + 0.29 + 0.02 * (i % 3), lz + Math.sin(a) * r * 1.1, 0.045, 0.06, 0.012, i % 2 ? 0xb58a58 : 0x3a3d40, { turn: a }); } },
    board: function (f, lx, y, lz, col) { f.put({ round: 0.006 }, lx, y + 0.012, lz, 0.38, 0.024, 0.25, col == null ? 0xb98d5c : col, { mat: "grain" }); f.put({ pillow: 1 }, lx - 0.05, y + 0.07, lz, 0.22, 0.09, 0.11, 0xc28e50); f.put({ round: 0.001 }, lx + 0.13, y + 0.027, lz, 0.02, 0.004, 0.22, 0xc9cdd0, { turn: 0.3 }); },
    knives: function (f, lx, y, lz) { const g = f.at(lx, lz, 0, y); g.put({ form: FK.pose(FK.shape({ round: 0.006 }, 0.1, 0.21, 0.14), -0.28, 0, 0) }, 0, 0.115, 0, 1, 1, 1, 0x5a3e28, { mat: "grain" }); for (let i = 0; i < 5; i++) g.put({ form: FK.pose(FK.shape({ round: 0.005 }, 0.018, 0.09, 0.024), -0.28, 0, 0) }, -0.03 + (i % 3) * 0.03, 0.25 - (i > 2 ? 0.02 : 0), -0.02 + (i > 2 ? 0.06 : 0), 1, 1, 1, INK); },
    herbs: function (f, lx, y, lz, s) { f.stand({ lathe: "pot", seg: 10 }, lx, y, lz, 0.12, 0.11, 0.12, 0xb5623f); const G = FK.sheet("herb", 2, 1, function (u, v) { return [(u - 0.5) * 0.06, 0.012 * (1 - 4 * (u - 0.5) * (u - 0.5)) - (u > 0.9 ? 0.012 : 0), (0.5 - v) * (u > 0.9 || u < 0.1 ? 0.012 : 0.042)]; }, { two: true }); for (let i = 0; i < (LOW ? 7 : 16); i++) { const a = i * 2.4 + s, r = 0.02 + 0.05 * Math.sqrt(i / 16); f.form(G, lx + Math.cos(a) * r, y + 0.125 + 0.075 * H(i, s, 0x21), lz + Math.sin(a) * r, i % 2 ? 0x5f8a44 : 0x4a7038, { turn: -a }); } },
    towel: function (f, lx, y, lz, w, h, col) { f.put({ soft: 0.008, crown: 0.006 }, lx, y - h / 2, lz + 0.022, w, h, 0.022, col, { mat: "uph" }); f.put({ soft: 0.008, crown: 0.004 }, lx, y - h * 0.36, lz - 0.02, w, h * 0.72, 0.018, shade(col, 0.85), { mat: "uph" }); f.bar(lx, y + 0.004, lz + 0.001, w, 0.05, col, { mat: "uph" }); f(lx, y - h + 0.05, lz + 0.0345, w * 0.96, 0.028, 0.002, shade(col, 0.78), { mat: "uph" }); },
    basket: function (f, lx, y, lz, w, h, col) { f.stand({ lathe: "pot", seg: 12 }, lx, y, lz, w, h, w, col == null ? 0xb08d5c : col, { mat: "uph" }); if (!LOW) for (let i = 1; i < 5; i++) f.put({ form: FK.loft("hoop" + Math.round(w * (780 + i * 43)), [[-0.006, w * (0.79 + i * 0.043), w * (0.79 + i * 0.043)], [0.006, w * (0.79 + i * 0.043), w * (0.79 + i * 0.043)]], { seg: 12 }) }, lx, y + h * i / 5.4, lz, 1, 1, 1, shade(col == null ? 0xb08d5c : col, i % 2 ? 0.86 : 1.06), { mat: "uph" }); f.put({ pillow: 1 }, lx, y + h * 0.92, lz, w * 0.75, h * 0.3, w * 0.7, 0xe6e0d2, { mat: "uph" }); },
  };

  /* ======================================================================== LIGHT FITTINGS */
  /* kind pendant | bulb | dome | can | chandelier | lantern (o.size 1) | hoops (two rings of light) | paper (a
     washi globe), hung from the ceiling at building-local (x, z); false: not one of these (a shop's panels) */
  const HUNG = { pendant: 1, bulb: 1, dome: 1, can: 1, chandelier: 1, lantern: 1, hoops: 1, paper: 1 };
  function fitting(B, x, z, kind, o, glow) {
    if (!HUNG[kind]) return false;
    const top = B.ceil - B.fy, f = pen(B, x, z, 0); o = o || {}; const sh = o.shade == null ? 0xe9e2d2 : o.shade, metal = o.metal == null ? 0x34322f : o.metal;
    if (kind === "can") { f.put({ cyl: 0.94, seg: 16 }, 0, top - 0.005, 0, 0.12, 0.01, 0.12, 0xf2f1ec); f.put({ cyl: 1, seg: 14 }, 0, top - 0.0112, 0, 0.082, 0.002, 0.082, 0xfffaf0, { glow: true }); return true; }
    if (kind === "dome") {
      f.put({ cyl: 1.1, seg: 18 }, 0, top - 0.012, 0, 0.33, 0.024, 0.33, o.metal == null ? 0xe0ddd4 : o.metal);
      f.put({ form: FK.pose(FK.shape({ lathe: "dome", seg: 18 }, 0.3, 0.085, 0.3), 0, 0, 0) }, 0, top - 0.066, 0, 1, 1, 1, 0xf7f0de, { glow: true }); f.put({ lathe: "knob", seg: 8 }, 0, top - 0.114, 0, 0.026, 0.024, 0.026, o.metal == null ? 0xb9b6ae : o.metal); return true;
    }
    const dy = Math.min(o.drop || (kind === "bulb" ? 0.45 : 0.7), top - 1.2);
    if (kind === "bulb") { f.put({ lathe: "disc", seg: 10 }, 0, top - 0.018, 0, 0.09, 0.036, 0.09, 0xf0ede4); f.post(0, top - dy / 2 - 0.02, 0, 0.007, dy, 0x2a2724); f.stand({ cyl: 0.8, seg: 8 }, 0, top - dy - 0.06, 0, 0.038, 0.055, 0.038, 0x2a2724); f.put({ form: FK.loft("bulb", [[-0.1, 0, 0], [-0.095, 0.03, 0.03], [-0.07, 0.058, 0.058], [-0.045, 0.056, 0.056], [-0.015, 0.03, 0.03], [0, 0.026, 0.026]], { seg: 10 }) }, 0, top - dy - 0.108, 0, 1, 1, 1, 0xfff0c4, { glow: true }); return true; }
    f.put({ lathe: "disc", seg: 14 }, 0, top - 0.02, 0, 0.13, 0.04, 0.13, metal);
    if (kind === "chandelier") { chandelier(f, top, dy, metal, o); return true; }
    if (kind === "hoops") {
      for (const q of [[o.wide || 1.1, 0, 0], [(o.wide || 1.1) * 0.62, 0.24, 0.12]]) {
        const R = q[0] / 2, y = top - dy - q[1], n = LOW ? 14 : 26, L = [], G = []; for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI; L.push([q[2] + Math.cos(a) * R, y, Math.sin(a) * R]); G.push([q[2] + Math.cos(a) * R, y - 0.02, Math.sin(a) * R]); }
        f.tube(L, 0.016, metal, { seg: 4, open: true }); f.tube(G, 0.009, 0xfff3d8, { seg: 3, open: true, glow: true }); for (let i = 0; i < 3; i++) { const a = i * 2.094 + q[1] * 4; f.tube([[q[2] + Math.cos(a) * R, y, Math.sin(a) * R], [0, top - 0.03, 0]], 0.0025, metal, { seg: 3, open: true }); }
      } return true;
    }
    if (kind === "paper") {
      const w = o.wide || 0.62, h = w * 0.82, y = top - dy - h / 2, n = LOW ? 10 : 18, at = function (t) { return Math.sqrt(Math.max(0, 1 - t * t)) * 0.93 + 0.07; }; f.post(0, top - dy / 2, 0, 0.008, dy, 0x2a2724);
      f.put({ form: FK.loft("washi" + w, (function () { const R = []; for (let i = 0; i <= 8; i++) { const t = -0.94 + 1.88 * i / 8, k = at(t) * w; R.push([t * h / 2, k, k]); } return R; })(), { seg: n }) }, 0, y, 0, 1, 1, 1, 0xead4a6, { glow: true });
      for (let i = 0; i < 7; i++) { const t = -0.78 + 0.26 * i, k = at(t) * w / 2 + 0.003, L = []; for (let j = 0; j <= n; j++) L.push([Math.cos(j / n * 2 * PI) * k, y + t * h / 2, Math.sin(j / n * 2 * PI) * k]); f.tube(L, 0.0022, 0xb99a6a, { seg: 3, open: true }); }
      for (const e of [-1, 1]) f.put({ cyl: 1, seg: 14 }, 0, y + e * h * 0.475, 0, w * 0.4, 0.03, w * 0.4, 0x2a211b); return true;
    }
    if (kind === "lantern") {
      const z1 = o.size || 1, y = top - dy, w = 0.24 * z1, h = 0.38 * z1, t1 = 0.012 * z1 + 0.002; f.post(0, top - dy / 2, 0, 0.014, dy, metal); for (const a of [-1, 1]) for (const b of [-1, 1]) f(a * w / 2, y - h / 2, b * w / 2, t1, h, t1, metal);
      for (const e of [0, 1]) for (const a of [-1, 1]) { f(0, y - e * h, a * w / 2, w, t1, t1, metal); f(a * w / 2, y - e * h, 0, t1, t1, w, metal); } f.put({ form: FK.loft("lantop" + z1, [[0, w + 0.01, w + 0.01], [0.09 * z1, 0.05, 0.05], [0.1 * z1, 0, 0]], { e: 9, seg: 8, turn: 0.3927 }) }, 0, y + 0.05 * z1, 0, 1, 1, 1, metal);
      for (const a of [-1, 1]) { f(0, y - h / 2, a * w / 2, w, h, 0.003, GLASSC, { glass: true }); f(a * w / 2, y - h / 2, 0, 0.003, h, w, GLASSC, { glass: true }); } for (let i = 0; i < 3; i++) { const a = i * 2.094, r = 0.045 * z1; f.post(Math.cos(a) * r, y - h * 0.62, Math.sin(a) * r, 0.02, 0.13, 0xf3ead2); f.put({ lathe: "finial", seg: 6 }, Math.cos(a) * r, y - h * 0.62 + 0.09, Math.sin(a) * r, 0.022, 0.05, 0.022, 0xfff0c4, { glow: true }); } return true;
    }
    // a shade on its flex: cloth drum, enamel cone, opal globe, by the shade asked for
    f.post(0, top - dy / 2, 0, 0.007, dy, 0x2a2724); const y = top - dy, st = o.style || (((x * 31 + z * 17) | 0) & 1 ? "drum" : "cone");
    if (st === "globe") { f.stand({ cyl: 1, seg: 10 }, 0, y - 0.03, 0, 0.07, 0.05, 0.07, metal); f.put({ form: FK.loft("globe", (function () { const R = []; const n = LOW ? 10 : 16; for (let i = 0; i <= n; i++) { const a = -PI / 2 + i / n * PI, w = i % n ? Math.cos(a) * 0.26 : 0; R.push([Math.sin(a) * 0.13, w, w]); } return R; })(), { seg: LOW ? 18 : 28 }) }, 0, y - 0.15, 0, 1, 1, 1, 0xfbf1da, { glow: true }); return true; }
    if (st === "drum") { f.stand({ lathe: "drum", seg: 20 }, 0, y - 0.24, 0, 0.4, 0.23, 0.4, sh, { mat: "uph" }); for (const a of [0, PI / 2]) f.put({ round: 0 }, 0, y - 0.014, 0, 0.36, 0.004, 0.004, metal, { turn: a }); f.put({ cyl: 1, seg: 20 }, 0, y - 0.236, 0, 0.37, 0.003, 0.37, 0xfff3d8, { glow: true }); return true; }
    f.stand({ cyl: 0.7, seg: 10 }, 0, y - 0.07, 0, 0.055, 0.08, 0.055, metal); f.stand({ lathe: "bell", seg: 20 }, 0, y - 0.24, 0, 0.36, 0.2, 0.36, sh); f.put({ cyl: 1, seg: 16 }, 0, y - 0.2, 0, 0.25, 0.003, 0.25, 0xfff3d8, { glow: true }); return true;
  }
  /* A CHANDELIER on its rod: a turned stem, S-curved arms, a candle on each,
     drops on the grand one (o.grand). */
  function chandelier(f, top, dy, metal, o) {
    const g = !!o.grand, R = o.wide ? o.wide / 2 : g ? 0.55 : 0.42, n = o.n || (LOW ? 6 : g ? 10 : 6), y = top - dy - 0.42, col = metal;
    f.post(0, top - dy / 2, 0, 0.012, dy, col); f.stand({ lathe: "balus", seg: 12 }, 0, y, 0, 0.12, 0.46, 0.12, col); f.put({ lathe: "finial", seg: 10 }, 0, y - 0.05, 0, 0.08, 0.1, 0.08, col); f.stand({ lathe: "disc", seg: 12 }, 0, y + 0.44, 0, 0.13, 0.025, 0.13, col);
    const arm = function (a, r, y0, r0) {
      const c = Math.cos(a), s = Math.sin(a), p = function (q, h) { return [c * q, h, s * q]; }; f.tube([p(r0, y0 + 0.05), p(r * 0.3, y0 - 0.05), p(r * 0.62, y0 - 0.075), p(r * 0.9, y0 - 0.02), p(r, y0 + 0.055)], 0.0085, col, { seg: 5, open: true });
      f.stand({ lathe: "bowl", seg: LOW ? 5 : 7 }, c * r, y0 + 0.05, s * r, 0.075, 0.022, 0.075, col); f.post(c * r, y0 + 0.115, s * r, 0.02, 0.09, 0xf5eeda); f.put({ lathe: "finial", seg: LOW ? 4 : 5 }, c * r, y0 + 0.188, s * r, 0.026, 0.058, 0.026, 0xfff2cc, { glow: true });
      if (g) for (const q of [[r, 0], [r * 0.62, -0.09]]) f(c * q[0], y0 + q[1], s * q[0], 0.018, 0.045, 0.018, 0xe6eef2, { shape: "oct" });
    };
    for (let i = 0; i < n; i++) arm(i / n * 2 * PI, R, y + 0.08, 0.03);
    if (g) { const k = LOW ? 0 : Math.floor(n / 2); for (let i = 0; i < k; i++) arm((i + 0.5) / k * 2 * PI, R * 0.55, y + 0.3, 0.03); for (let i = 0; i < n; i++) { const a0 = i / n * 2 * PI, a1 = (i + 1) / n * 2 * PI; for (let q = 1; q < 6; q += LOW ? 2 : 1) { const t = q / 6, a = a0 + (a1 - a0) * t; f(Math.cos(a) * R, y + 0.12 - Math.sin(t * PI) * 0.09, Math.sin(a) * R, 0.012, 0.02, 0.012, 0xeaf1f4, { shape: "oct" }); } } }
  }
  // a rose of plaster round a fitting's hook
  function rose(B, x, z, d, col) { const f = pen(B, x, z, 0), y = B.ceil - B.fy; (LOW ? [[1, 0.014], [0.45, 0.04]] : [[1, 0.014], [0.7, 0.032], [0.36, 0.048]]).forEach(function (q, i) { f.put({ cyl: 1.06, seg: LOW ? 12 : 18 }, 0, y - q[1] / 2, 0, d * q[0], q[1], d * q[0], i & 1 ? shade(col, 0.97) : col); }); const n = LOW ? 0 : 8; for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; f.put({ lathe: "disc", seg: 5 }, Math.cos(a) * d * 0.33, y - 0.032, Math.sin(a) * d * 0.33, d * 0.14, 0.014, d * 0.05, col, { turn: -a }); } }
  // a lamp on a wall: a plate, an arm, a shade; it lights
  function sconce(f, lx, y, col, sh, o) { f.put({ round: 0.01 }, lx, y, 0.02, 0.07, 0.16, 0.016, col); f.tube([[lx, y - 0.03, 0.02], [lx, y - 0.05, 0.08], [lx, y - 0.01, 0.12], [lx, y + 0.03, 0.12]], 0.007, col, { seg: 5 }); f.stand({ lathe: "shade", seg: 12 }, lx, y + 0.03, 0.12, 0.15, 0.13, 0.15, sh == null ? 0xf1e6cc : sh, { mat: "uph" }); f.put({ cyl: 1, seg: 10 }, lx, y + 0.034, 0.12, 0.13, 0.002, 0.13, 0xfff3d8, { glow: true }); f.lamp(lx, y + 0.12, 0.25, Object.assign({ r: 2.2, i: 0.34 }, o || {})); }

  /* ======================================================================== THE KITCHEN */
  const KIT = {
    poor: { body: [0xd8cdb4, 0xb99868, 0xc8cdbf, 0xd6d2c8], top: [0xb7ab92, 0x8f8b84, 0xc9bfa8], style: "slab", pull: ["bar", "knob"], metal: 0x9a9a98 },
    mid: { body: [0x5c6b7a, 0xeae5da, 0x6d7d68, 0xb8895a, 0x3f5560], top: [0xe1dcd2, 0x3b3b3d, 0xb58a58, 0xcfc8bb], style: "shaker", pull: ["knob", "cup", "bar"], metal: 0xb7bdc2 },
    rich: { body: [0x2c3a48, 0xf1ece1, 0x39463a, 0x5d4029, 0x7c8a86], top: [0xf0ede7, 0x34353a, 0xe6dfd2], style: "raised", pull: ["cup", "knob", "bar"], metal: 0xb8924a },
  };
  const WOODEN = { 0xb99868: 1, 0xb8895a: 1, 0x5d4029: 1, 0xb58a58: 1 };
  /* A FITTED RUN on a party wall of the frame F, plan.kitchen { d0, d1, tEdge,
     tFront, behindBath }: the fridge at d0's end, then 600 units under a 40 mm
     top at 0.92, a sink and a hob each centred on its own unit, wall units from
     1.45 to 2.17 either side of the hood. Its solids are its own. */
  function kitchen(B, U, F, plan, salt, vacant) {
    const k = plan.kitchen, s = k.behindBath ? plan.sB : plan.sK, tier = plan.tier || (/messy|student|dealer/.test(plan.tenant || "") || vacant ? "poor" : "mid"), Q = KIT[tier], hh = function (i) { return H(salt, i, 0xC17); };
    const f = penAt(B, F, 0, k.tEdge, 0, -s, 1, 0), ceil = B.ceil - B.fy, d0 = k.d0, d1 = k.d1;
    const body = plan.body == null ? pick(Q.body, hh(3)) : plan.body, topC = pick(Q.top, hh(4)), pl = pick(Q.pull, hh(5)), st = Q.style, wood = !!WOODEN[body], bm = wood ? "grain" : "paint", tm = topC === 0xb58a58 ? "grain" : tier === "poor" ? null : "stone", metal = Q.metal, FR = { style: st, pull: pl, metal: metal, mat: bm };
    const Z = 0.58, rich = tier === "rich", poor = tier === "poor";
    // ---- the fridge
    const fx = d0 + 0.35, fh = poor ? 1.62 : 1.84, fc = rich ? body : poor ? 0xf1efe8 : hh(6) < 0.5 ? 0xc6cace : 0xefefeb;
    f(fx, 0.04, 0.29, 0.62, 0.08, 0.5, INK); f.solid(fx - 0.34, fx + 0.34, 0, 0.64, fh);
    if (rich) { f(fx, 1.09, 0.3, 0.7, 2.02, 0.58, body, { mat: bm }); front(f, fx, 0.45, 0.59, 0.68, 0.68, body, { style: st, pull: "long", metal: metal, mat: bm, side: 1, hy: 0.1 }); front(f, fx, 1.44, 0.59, 0.68, 1.27, body, { style: st, pull: "long", metal: metal, mat: bm, side: 1, hy: -0.3 }); }
    else {
      const sp = poor ? 1.12 : 0.72, sm = { mat: null }; f.put({ round: 0.012 }, fx, 0.08 + (fh - 0.08) / 2, 0.29, 0.66, fh - 0.08, 0.56, shade(fc, 0.94), sm);
      const door = function (a, b, hy) { f.put({ round: poor ? 0.03 : 0.012 }, fx, (a + b) / 2, 0.6, 0.655, b - a - 0.008, 0.055, fc, sm); const y0 = hy - 0.16, y1 = hy + 0.16; f.tube([[fx + 0.28, y0, 0.627], [fx + 0.28, y0 + 0.02, 0.662], [fx + 0.28, y1 - 0.02, 0.662], [fx + 0.28, y1, 0.627]], 0.0095, poor ? 0xb9bec2 : fc === 0xefefeb ? 0xd2d5d6 : 0x9da2a6, { seg: 6 }); };
      door(0.1, sp, poor ? 0.86 : 0.52); door(sp, fh, poor ? 1.32 : 0.98); if (!poor) f(fx - 0.02, 1.2, 0.6285, 0.14, 0.24, 0.002, 0x1d2023);
      if (!vacant && !rich) { [[-0.18, 1.45, 0xd8584a], [-0.12, 1.36, 0xe9b13c], [0.02, 1.47, 0x4f7fa8]].forEach(function (q, i) { if (hh(20 + i) < 0.7) f(fx + q[0], q[1], 0.629, 0.035, 0.035, 0.004, q[2]); }); if (hh(24) < 0.6) f(fx - 0.14, 1.37, 0.6285, 0.12, 0.16, 0.0015, 0xf2ecda); }
    }
    // ---- the units
    const b0 = d0 + 0.71, bL = Math.max(0.6, d1 - b0), n = Math.max(1, Math.floor(bL / 0.58)), uw = bL / n, uc = function (i) { return b0 + uw * (i + 0.5); };
    const sinkI = Math.min(n - 1, Math.max(0, Math.round(n * 0.35 - 0.5))); let hobI = Math.min(n - 1, Math.max(0, Math.round(n * 0.8 - 0.5))); if (hobI === sinkI && n > 1) hobI = sinkI === n - 1 ? n - 2 : n - 1;
    const hob = hobI !== sinkI, range = hob && (poor || rich), butler = rich || (!poor && hh(7) < 0.3), H0 = 0.1, H1 = 0.88, y0 = 0.92;
    f(b0 + bL / 2, 0.05, 0.27, bL, 0.1, 0.5, shade(body, 0.35)); f.solid(b0, b0 + bL, 0, 0.62, 0.92);
    for (let i = 0; i < n; i++) {
      const x = uc(i), w = uw, sink = i === sinkI;
      if (i === hobI && hob) {                          // the cooker: a range of its own, or an oven under the top
        const cw = Math.min(w - 0.008, rich ? 0.9 : 0.6), cc = poor ? 0xeeece6 : rich ? 0x23272c : 0x24262a, ty = range ? 0.905 : H1;
        f(x, (H0 + ty) / 2, 0.29, cw, ty - H0, 0.56, range ? cc : body, { mat: range ? null : bm }); f.put({ round: 0.004 }, x, 0.8, Z + 0.004, cw - 0.004, 0.135, 0.03, poor ? 0xf4f2ec : 0x2b2e33);
        for (let q = 0; q < 5; q++) f.put({ form: FK.pose(FK.shape({ cyl: 0.85, seg: 9 }, 0.036, 0.022, 0.036), PI / 2, 0, 0) }, x + (q - 2) * cw * 0.17, 0.8, Z + 0.028, 1, 1, 1, poor ? 0x2a2a2c : rich ? BRASS : 0xc6cace);
        f.put({ round: 0.006 }, x, 0.46, Z + 0.006, cw - 0.006, 0.52, 0.035, cc); f.put({ round: 0.012 }, x, 0.45, Z + 0.0245, cw - 0.15, 0.3, 0.004, 0x0c0d0f); f(x, 0.45, Z + 0.0272, cw - 0.2, 0.25, 0.001, 0x191b1e);
        pull(f, x, 0.685, Z + 0.023, "long", poor ? 0x9ea3a7 : rich ? BRASS : 0xc6cace, true); f(x, 0.15, Z + 0.004, cw - 0.01, 0.08, 0.02, shade(cc, 0.8));
        const top = range ? 0.92 : y0; if (range) { f.put({ round: 0.004 }, x, 0.912, 0.3, cw, 0.018, 0.6, poor ? 0xf0eee8 : 0x2b2e33); if (poor) f(x, 1.0, 0.03, cw, 0.17, 0.04, 0xf0eee8); }
        else f.put({ round: 0.003 }, x, top + 0.004, 0.3, Math.min(0.58, w - 0.02), 0.007, 0.5, 0x101113);
        const gas = poor || rich; for (const a of [-1, 1]) for (const c of [-1, 1]) { const bx = x + a * cw * 0.24, bz = 0.3 + c * 0.13; f.put({ cyl: 1, seg: 14 }, bx, top + 0.0095, bz, 0.17, 0.004, 0.17, gas ? 0x1a1b1d : 0x26282b); if (gas) { f.put({ lathe: "disc", seg: 10 }, bx, top + 0.018, bz, 0.075, 0.016, 0.075, 0x3a3c3f); for (const t of [0, PI / 2]) f.put({ round: 0.002 }, bx, top + 0.034, bz, 0.2, 0.012, 0.011, 0x17181a, { turn: t }); } else f.put({ cyl: 1, seg: 14 }, bx, top + 0.0105, bz, 0.13, 0.004, 0.13, 0x1a1b1d); }
        if (!vacant && hh(8) < 0.75) { const bx = x - cw * 0.24, ty2 = top + (gas ? 0.04 : 0.012); if (hh(9) < 0.5) T.kettle(f, bx, ty2, 0.17, rich ? 0xb8482f : 0xb7bdc2, true); else { f.stand({ cyl: 1, seg: 14 }, bx, ty2, 0.17, 0.2, 0.11, 0.2, 0x3b5566); f.stand({ lathe: "disc", seg: 14 }, bx, ty2 + 0.11, 0.17, 0.205, 0.022, 0.205, 0x3b5566); f.put({ lathe: "knob", seg: 7 }, bx, ty2 + 0.143, 0.17, 0.028, 0.026, 0.028, BRASS); f.bar(bx, ty2 + 0.085, 0.17, 0.27, 0.016, 0x3b5566); } }
        if (poor && !vacant && plan.tenant === "messy") { f.stand({ cyl: 0.85, seg: 12 }, x + cw * 0.24, top + 0.04, 0.43, 0.24, 0.05, 0.24, 0x26272a); f.tube([[x + cw * 0.24, top + 0.075, 0.54], [x + cw * 0.24, top + 0.085, 0.72]], 0.01, INK, { seg: 5 }); }
        continue;
      }
      f(x, (H0 + (sink ? 0.69 : H1)) / 2, 0.29, w, (sink ? 0.69 : H1) - H0, 0.56, shade(body, 0.9), { mat: bm });
      if (sink) {
        f(x, 0.8, Z - 0.02, w, 0.18, 0.02, shade(body, 0.9), { mat: bm }); const yb = butler ? 0.685 : 0.86;
        for (const e of [-1, 1]) front(f, x + e * w / 4, (H0 + yb) / 2, Z - 0.01, w / 2, yb - H0, body, Object.assign({}, FR, { side: -e, hy: (yb - H0) / 2 - 0.09 }));
      } else if (i % 3 === 2 || (n < 4 && i === 0 && !poor)) { let y = H0; for (const q of [0.27, 0.27, 0.22]) { front(f, x, y + q / 2, Z - 0.01, w, q, body, FR); y += q; } }
      else { front(f, x, 0.79, Z - 0.01, w, 0.14, body, FR); front(f, x, (H0 + 0.715) / 2, Z - 0.01, w, 0.715 - H0, body, Object.assign({}, FR, { side: i % 2 ? -1 : 1, hy: 0.21 })); }
    }
    // ---- the top, cut for the sink (and stopped at a range), the sink and its tap
    const sx = uc(sinkI), sw = Math.min(butler ? 0.6 : 0.5, uw - 0.06), hole = { x0: sx - sw / 2, x1: sx + sw / 2, z0: 0.13, z1: butler ? 0.6 : 0.5 }, hx = uc(hobI), parts = range ? [[b0, hx - uw / 2 + 0.004], [hx + uw / 2 - 0.004, b0 + bL]] : [[b0, b0 + bL + 0.01]];
    for (const q of parts) { if (q[1] - q[0] < 0.05) continue; const mine = sx > q[0] && sx < q[1]; cutTop(f, q[0], q[1], 0, 0.62, H1, y0, mine ? hole : null, topC, tm); if (!poor || tm) f((q[0] + q[1]) / 2, y0 + 0.02, 0.02, q[1] - q[0], 0.04, 0.016, topC, { mat: tm }); }
    if (butler) { f.put({ round: 0.012 }, sx, 0.795, 0.6, sw + 0.03, 0.235, 0.06, PORC); f.form(bowlForm(sw - 0.05, 0.4, 0.2, 9, 0.022), sx, 0.905, 0.365, PORC); f(sx, 0.905, 0.14, sw, 0.03, 0.05, PORC); } else f.form(bowlForm(sw - 0.05, 0.33, 0.17, 7, 0.028), sx, y0, 0.31, poor ? 0xc3c8cb : 0xb3b9bd);
    f.put({ cyl: 1, seg: 10 }, sx, y0 - (butler ? 0.212 : 0.168), 0.33, 0.07, 0.006, 0.07, 0x6e7478); tap(f, sx, y0, butler ? 0.09 : 0.085, rich ? "bridge" : "swan", rich ? BRASS : CHROME);
    // ---- the wall behind, the units on it, the hood
    f(b0 + bL / 2, (y0 + 1.5) / 2 + 0.01, 0.0075, bL, 0.56, 0.015, poor ? 0xf1ecdf : rich ? 0xf4f0e8 : pick([0xffffff, 0xdfe7e2, 0xe9e2d2, 0xc9d6d8], hh(10)), { mat: rich ? "stone" : "subway", faces: 16 });
    const W0 = 1.46, W1 = Math.min(2.2, ceil - 0.1), WD = 0.33, shelfy = !poor && hh(11) < 0.45;
    const units = function (a, b, open) {
      const L = b - a, m = (a + b) / 2; if (L < 0.28) return; const nn = Math.max(1, Math.round(L / 0.46)), dw = L / nn;
      if (open) {                                       // two shelves on brackets, with the crocks on them
        for (const y of [1.5, 1.84]) { f.put({ round: 0.004 }, m, y, 0.125, L - 0.02, 0.03, 0.24, wood ? body : 0xa87f52, { mat: "grain" }); for (const e of [-1, 1]) { f(m + e * (L / 2 - 0.1), y - 0.06, 0.012, 0.022, 0.12, 0.01, metal); f(m + e * (L / 2 - 0.1), y - 0.02, 0.1, 0.022, 0.01, 0.18, metal); } }
        if (!vacant) { const nI = Math.floor((L - 0.1) / 0.17); for (let r = 0; r < 2; r++) for (let i = 0; i < nI; i++) { const x = a + 0.13 + i * 0.17, y = (r ? 1.84 : 1.5) + 0.015, v = H(salt + i, r, 0xC21); if (v < 0.3) for (let q = 0; q < 4; q++) T.plate(f, x, y + q * 0.012, 0.13, 0.18); else if (v < 0.55) T.mug(f, x, y, 0.13, i + r * 7); else if (v < 0.75) T.jar(f, x, y, 0.13, 0.15 + v * 0.06, pick(GLAZE, v)); else if (v < 0.88) T.bowl(f, x, y, 0.13, i, { d: 0.17, empty: true }); else T.herbs(f, x, y, 0.13, i); } }
        return;
      }
      f(m, (W0 + W1) / 2, WD / 2, L, W1 - W0, WD, shade(body, 0.92), { mat: bm }); const gl = rich && nn > 1 ? 0 : -1;
      for (let i = 0; i < nn; i++) { const x = a + dw * (i + 0.5); front(f, x, (W0 + W1) / 2, WD, dw, W1 - W0, body, Object.assign({}, FR, { style: st === "raised" ? "raised" : st, side: i % 2 ? -1 : 1, hy: -(W1 - W0) / 2 + 0.09 })); }
      void gl; if (!poor) { f.put({ round: 0.01 }, m, W1 + 0.02, WD / 2 + 0.015, L + 0.03, 0.04, WD + 0.05, body, { mat: bm }); f.put({ round: 0.01 }, m, W1 + 0.05, WD / 2 + 0.03, L + 0.06, 0.025, WD + 0.08, body, { mat: bm }); f(m, W0 - 0.012, WD - 0.02, L, 0.024, 0.018, body, { mat: bm }); f(m, W0 - 0.004, WD - 0.07, L - 0.08, 0.006, 0.025, 0xfff3d8, { glow: true, faces: 8 }); }
    };
    // (a window over the worktop keeps its light: plan.win [d0, d1])
    const cut = function (a, b, open) { const w = plan.win; if (!w || w[1] <= a || w[0] >= b) return units(a, b, open); units(a, w[0] - 0.12, open); units(w[1] + 0.12, b, open); };
    if (hob) {
      const hw = rich ? Math.min(0.95, uw + 0.1) : 0.6, a = hx - hw / 2 - 0.01, b = hx + hw / 2 + 0.01; cut(b0, a, shelfy); cut(b, b0 + bL, false);
      if (rich) { f(hx, 1.75, 0.24, hw - 0.04, 0.32, 0.46, body, { mat: bm }); f.put({ round: 0.01 }, hx, 1.6, 0.255, hw, 0.07, 0.5, body, { mat: bm }); f.put({ form: FK.loft("mhood" + Math.round(hw * 100) + "|" + Math.round(ceil * 100), function () { return [[0, hw - 0.05, 0.46, { z: 0.24 }], [(ceil - 1.91) * 0.6, hw * 0.62, 0.34, { z: 0.18 }], [ceil - 1.91, hw * 0.52, 0.3, { z: 0.16 }]]; }, { e: 9, seg: 8, turn: 0.3927 }) }, hx, (1.91 + ceil) / 2, 0.24, 1, 1, 1, body, { mat: bm }); f.put({ round: 0.01 }, hx, 1.925, 0.25, hw + 0.03, 0.04, 0.5, body, { mat: bm }); }
      else if (poor) { units(hx - 0.3, hx + 0.3, false); f.put({ round: 0.008 }, hx, W0 - 0.05, 0.24, 0.6, 0.09, 0.47, 0xe4e1d8); f(hx, W0 - 0.05, 0.477, 0.5, 0.02, 0.003, 0x3a3d40); f(hx + 0.12, W0 - 0.0965, 0.24, 0.16, 0.004, 0.1, 0xfff3d8, { glow: true, faces: 8 }); }
      else { f.put({ round: 0.004 }, hx, 1.63, 0.245, 0.6, 0.05, 0.48, STEEL); f.put({ form: FK.loft("chood", [[0, 0.58, 0.46, { z: 0.24 }], [0.2, 0.26, 0.25, { z: 0.14 }]], { e: 9, seg: 8, turn: 0.3927 }) }, hx, 1.755, 0.2, 1, 1, 1, shade(STEEL, 0.96)); f(hx, (1.855 + ceil) / 2, 0.145, 0.25, ceil - 1.855, 0.25, STEEL); f(hx, 1.6035, 0.27, 0.3, 0.003, 0.16, 0xfff3d8, { glow: true, faces: 8 }); f(hx, 1.63, 0.4865, 0.2, 0.014, 0.003, 0x24262a); }
    } else cut(b0, b0 + bL, shelfy);
    f.lamp(b0 + bL / 2, 1.38, 0.34, { r: 2.3, i: 0.36, color: 0xfff1d6, rect: plan.rect || undefined });
    // ---- somebody cooks here
    if (!vacant) {
      const fr = []; for (let i = 0; i < n; i++) if (i !== sinkI && !(hob && i === hobI)) fr.push(uc(i));
      const put = [function (x) { T.kettle(f, x, y0, 0.17, poor ? 0xe6e2d8 : 0xb7bdc2); T.jar(f, x + 0.17, y0, 0.12, 0.13, pick(GLAZE, hh(12))); }, function (x) { T.board(f, x, y0, 0.34, 0xb98d5c); T.knives(f, x + 0.12, y0, 0.12); }, function (x) { T.toaster(f, x, y0, 0.17, poor ? 0xd9d5ca : 0xa9afb3); }, function (x) { T.bowl(f, x, y0, 0.26, salt + 3); T.utensils(f, x - 0.2, y0, 0.12, salt); }];
      fr.forEach(function (x, i) { put[(i + Math.floor(hh(13) * 4)) % 4](x); }); T.herbs(f, sx + sw / 2 + 0.06, y0, 0.07, salt); f.stand({ lathe: "bottle", seg: 7 }, sx - sw / 2 - 0.02, y0, 0.075, 0.055, 0.19, 0.055, 0x7fa86a);
      if (/messy|student/.test(plan.tenant || "")) for (let q = 0; q < 4; q++) T.plate(f, sx - 0.03 + q * 0.012, y0 - 0.12 + q * 0.03, 0.31 + (q % 2) * 0.02, 0.24, q % 2 ? 0xe9e6dc : 0xc9d3d6);
      const ov = f.at(hx, 0, 0, 0); if (hob && !poor && hh(14) < 0.7) T.towel(ov, 0.1, 0.692, Z + 0.054, 0.16, 0.34, pick([0xb5623f, 0x6f8577, 0x4f6a86, 0xe0d8c6], hh(15)));
    }
    if (!plan.dark) { const p = f.P((d0 + d1) / 2, 1.25); B.light(p.x, p.z, { kind: "dome", r: 4.2, i: 0.55, rect: plan.rect || undefined }); }
    return { body: body, top: topC };
  }

  /* ======================================================================== THE BATHROOM */
  // a WC against the wall behind it. o.lid: up; o.high: the cistern up the wall on its pipe
  function wc(B, x, z, yaw, o) {
    o = o || {}; const f = pen(B, x, z, yaw), seat = o.seat == null ? 0xfbfaf6 : o.seat, SG = LOW ? 12 : 16;
    f.form(FK.loft("wcpan" + SG, [[0, 0, 0, { z: 0.3 }], [0, 0.21, 0.4, { z: 0.31, e: 3.2, sharp: 1 }], [0.03, 0.2, 0.38, { z: 0.31, e: 3 }], [0.1, 0.18, 0.32, { z: 0.3, e: 2.6 }], [0.19, 0.2, 0.34, { z: 0.32 }], [0.27, 0.29, 0.43, { z: 0.36 }], [0.34, 0.35, 0.49, { z: 0.385 }], [0.385, 0.365, 0.505, { z: 0.39 }], [0.4, 0.355, 0.49, { z: 0.39, sharp: 1 }], [0.4, 0.26, 0.35, { z: 0.405, sharp: 1 }], [0.33, 0.24, 0.32, { z: 0.4, ao: 0.7 }], [0.24, 0.17, 0.22, { z: 0.37, ao: 0.55 }], [0.2, 0.1, 0.12, { z: 0.36, ao: 0.45 }], [0.199, 0, 0, { z: 0.36, ao: 0.45 }]], { seg: SG, e: 2.2 }), 0, 0, 0, PORC);
    f.put({ round: 0.02 }, 0, 0.36, 0.12, 0.26, 0.09, 0.2, PORC); f.put({ cyl: 1, seg: 14 }, 0, 0.262, 0.37, 0.16, 0.003, 0.2, 0xa9c3cc);
    f.form(FK.loft("wcseat" + SG, [[0, 0.375, 0.47, { z: 0.4, sharp: 1 }], [0.016, 0.385, 0.48, { z: 0.4 }], [0.024, 0.36, 0.45, { z: 0.4 }], [0.022, 0.26, 0.34, { z: 0.41, sharp: 1 }], [0, 0.245, 0.32, { z: 0.41 }]], { seg: SG, e: 2.2 }), 0, 0.402, 0, seat);
    const lid = FK.loft("wclid" + SG, [[0, 0.38, 0.475, { sharp: 1 }], [0.014, 0.385, 0.48], [0.022, 0.35, 0.44], [0.026, 0.1, 0.14], [0.026, 0, 0]], { seg: SG, e: 2.2 });
    if (o.lid) f.put({ form: FK.pose(lid, -1.75, 0, 0) }, 0, 0.655, 0.2, 1, 1, 1, seat); else f.form(lid, 0, 0.427, 0.4, seat);
    for (const e of [-1, 1]) f.bar(e * 0.075, 0.42, 0.175, 0.045, 0.022, 0xd9dcde);
    if (o.high) { f.put({ round: 0.02 }, 0, 1.95, 0.11, 0.46, 0.28, 0.19, PORC); f.put({ round: 0.01 }, 0, 2.1, 0.11, 0.48, 0.025, 0.21, PORC); f.post(0, 1.14, 0.09, 0.04, 1.36, BRASS); f.tube([[0.2, 1.98, 0.12], [0.26, 1.98, 0.16]], 0.007, BRASS, { seg: 5 }); f.post(0.26, 1.68, 0.16, 0.006, 0.6, 0x8a8478); f.put({ lathe: "balus", seg: 8 }, 0.26, 1.33, 0.16, 0.028, 0.11, 0.028, 0x7a5636); }
    else { f.put({ round: 0.022 }, 0, 0.6, 0.105, 0.39, 0.38, 0.17, PORC); f.put({ round: 0.012 }, 0, 0.803, 0.107, 0.41, 0.034, 0.192, 0xfafaf7); f.put({ cyl: 0.9, seg: 12 }, 0, 0.824, 0.107, 0.045, 0.01, 0.045, CHROME); }
    f.tube([[0.16, 0.14, 0.012], [0.16, 0.14, 0.06], [0.16, 0.3, 0.075], [0.15, 0.41, 0.08]], 0.007, CHROME, { seg: 5 }); f.put({ lathe: "knob", seg: 6 }, 0.185, 0.14, 0.055, 0.024, 0.03, 0.024, CHROME);
    return f;
  }
  function paper(f, lx, y) { f.disc(lx, y + 0.02, 0.018, 0.045, 0.012, CHROME); f.tube([[lx, y + 0.02, 0.015], [lx, y + 0.02, 0.06], [lx, y, 0.075], [lx - 0.06, y, 0.075]], 0.006, CHROME, { seg: 5 }); f.bar(lx - 0.02, y - 0.012, 0.078, 0.1, 0.11, 0xf6f4ee, { seg: 14 }); f(lx - 0.02, y - 0.1, 0.1315, 0.1, 0.13, 0.002, 0xf6f4ee); }
  /* A BASIN with what it stands on. kind "cabinet" (doors, a stone top),
     "pedestal", "wash" (an open timber stand). w wide; returns the top's height */
  function basin(f, lx, w, tier, o) {
    o = o || {}; const g = lx ? f.at(lx, 0) : f, kind = o.kind || "cabinet", brass = tier === "rich", met = brass ? BRASS : CHROME, y = 0.84;
    if (kind === "pedestal") {
      g.form(FK.loft("pedfoot", [[0, 0, 0], [0, 0.24, 0.2, { sharp: 1 }], [0.03, 0.22, 0.185], [0.1, 0.15, 0.14], [0.45, 0.13, 0.125], [0.64, 0.17, 0.15], [0.7, 0.26, 0.2]], { seg: 14, e: 2.6 }), 0, 0, 0.2, PORC);
      g.form(FK.loft("pedbowl" + Math.round(w * 100), function () { return [[-0.17, 0.22, 0.18, { z: -0.02 }], [-0.12, w * 0.62, 0.32], [-0.05, w * 0.92, 0.43], [0, w, 0.46, { sharp: 1 }], [0.012, w * 0.99, 0.455], [0.012, w * 0.8, 0.31, { z: 0.045 }], [-0.03, w * 0.74, 0.29, { z: 0.045, ao: 0.85 }], [-0.1, w * 0.5, 0.2, { z: 0.04, ao: 0.72 }], [-0.115, 0, 0, { z: 0.04, ao: 0.68 }]]; }, { seg: LOW ? 14 : 22, e: 3.4 }), 0, y, 0.235, PORC); g.put({ round: 0.012 }, 0, y + 0.04, 0.03, w * 0.96, 0.08, 0.05, PORC); tap(g, 0, y + 0.012, 0.075, "pillar", met);
      return y;
    }
    const D = 0.46, col = o.col == null ? pick(tier === "rich" ? [0x31404c, 0x5d4029, 0xece6da] : tier === "poor" ? [0xe9e7e0, 0xcbb48c] : [0xf0eee7, 0x6d7d74, 0xb08a5e, 0x56646e], H(w * 91 + (o.seed || 0), 3, 0xBA5)) : o.col, wood = col === 0x5d4029 || col === 0xcbb48c || col === 0xb08a5e, bm = wood ? "grain" : "paint", topC = tier === "poor" ? 0xe6e2d8 : brass ? 0xf2efe9 : 0xe4dfd6;
    const bw = Math.min(0.42, w - 0.16), hole = { x0: -bw / 2 - 0.002, x1: bw / 2 + 0.002, z0: 0.108, z1: 0.412, e: 2.4 };
    if (kind === "wash") { for (const a of [-1, 1]) for (const b of [0.05, D - 0.05]) g.stand({ lathe: "leg", seg: 8 }, a * (w / 2 - 0.04), 0, b, 0.05, 0.7, 0.05, col, { mat: "grain" }); for (const b of [0.03, D - 0.03]) g(0, 0.74, b, w - 0.04, 0.12, 0.022, col, { mat: "grain" }); for (const a of [-1, 1]) g(a * (w / 2 - 0.03), 0.74, D / 2, 0.022, 0.12, D - 0.06, col, { mat: "grain" }); g.put({ round: 0.005 }, 0, 0.2, D / 2, w - 0.04, 0.022, D - 0.05, col, { mat: "grain" }); T.basket(g, w * 0.15, 0.21, D / 2, 0.26, 0.2); }
    else {
      g(0, 0.05, D / 2 - 0.03, w - 0.02, 0.1, D - 0.08, shade(col, 0.4)); g(0, 0.37, D / 2 - 0.01, w, 0.54, D - 0.02, shade(col, 0.92), { mat: bm }); for (const e of [-1, 1]) g(e * (w / 2 - 0.01), 0.72, D / 2 - 0.01, 0.02, 0.16, D - 0.02, col, { mat: bm }); g(0, 0.72, D - 0.03, w, 0.16, 0.02, col, { mat: bm });
      const st = { style: tier === "poor" ? "slab" : brass ? "raised" : "shaker", pull: "knob", metal: met, mat: bm }, n = Math.max(2, Math.round(w / 0.32)); for (let i = 0; i < n; i++) front(g, -w / 2 + (i + 0.5) * w / n, 0.45, D - 0.02, w / n, 0.7, col, Object.assign({}, st, { side: i % 2 ? -1 : 1, hy: 0.22 }));
    }
    cutTop(g, -w / 2 - 0.012, w / 2 + 0.012, 0, D + 0.02, 0.8, y, hole, topC, tier === "poor" ? null : "stone"); g(0, y + 0.04, 0.012, w + 0.02, 0.08, 0.018, topC, { mat: tier === "poor" ? null : "stone" });
    g.form(bowlForm(bw, 0.3, 0.13, 2.4, 0.016), 0, y, 0.26, PORC); g.put({ cyl: 1, seg: 8 }, 0, y - 0.128, 0.26, 0.04, 0.006, 0.04, met); tap(g, 0, y, 0.075, brass ? "swan" : "pillar", met);
    g.stand({ lathe: "bottle", seg: 8 }, w / 2 - 0.07, y, 0.1, 0.055, 0.15, 0.055, 0xd9b48a); g.stand({ lathe: "mug", seg: 8 }, -w / 2 + 0.08, y, 0.1, 0.07, 0.1, 0.07, 0xdfe6e4); for (let i = 0; i < 2; i++) g.tube([[-w / 2 + 0.08, y + 0.03, 0.1], [-w / 2 + 0.055 + i * 0.045, y + 0.19, 0.09 + i * 0.015]], 0.004, i ? 0x4f8fb8 : 0xd8584a, { seg: 4 });
    return y;
  }
  // a cabinet with a mirror for its door, a light over it
  function mirrorCab(f, lx, y, w, h, met) { f(lx, y, 0.065, w, h, 0.11, 0xf0eee8); f.put({ round: 0.004 }, lx, y, 0.126, w, h, 0.012, 0xc4ced3); f.form(glassy(w - 0.025, h - 0.025), lx, y, 0.1335, 0xd3dee3); barLight(f, lx, y + h / 2 + 0.07, Math.min(0.5, w), met); }
  function barLight(f, lx, y, w, met) { f.put({ round: 0.006 }, lx, y, 0.022, w * 0.35, 0.05, 0.02, met == null ? CHROME : met); f.tube([[lx, y, 0.03], [lx, y, 0.09]], 0.007, met == null ? CHROME : met, { seg: 5 }); f.bar(lx, y, 0.1, w, 0.04, 0xfff6e2, { glow: true, seg: 9 }); for (const e of [-1, 1]) f.bar(lx + e * (w / 2 + 0.008), y, 0.1, 0.02, 0.046, met == null ? CHROME : met, { seg: 9 }); }
  /* A BATH, its long back on the wall (the pen's x along it), len by wide,
     centred on lx. o.free: stands in the room on its own feet, about lz;
     o.tap: which end (-1 | 1); o.shower: a riser and head over that end */
  function tub(f, lx, len, wide, o) {
    o = o || {}; const e = o.tap || 1, met = o.metal == null ? CHROME : o.metal, SG = LOW ? 18 : 28;
    if (o.free) {
      const z = o.z == null ? wide / 2 + 0.12 : o.z;
      f.form(FK.loft("tubfree" + [len, wide, SG].map(function (v) { return Math.round(v * 100); }).join("|"), function () { return [[0.02, 0, 0], [0.02, len * 0.74, wide * 0.68, { sharp: 1 }], [0.1, len * 0.8, wide * 0.76], [0.3, len * 0.88, wide * 0.86], [0.5, len * 0.95, wide * 0.95], [0.57, len * 0.99, wide * 0.99], [0.59, len, wide], [0.603, len * 0.99, wide * 0.98], [0.6, len * 0.94, wide * 0.9], [0.56, len * 0.9, wide * 0.83, { ao: 0.9 }], [0.3, len * 0.8, wide * 0.68, { ao: 0.78 }], [0.16, len * 0.66, wide * 0.52, { ao: 0.7 }], [0.14, 0, 0, { ao: 0.68 }]]; }, { seg: SG, e: 2.5 }), lx, 0, z, o.col == null ? PORC : o.col);
      if (o.claw) for (const a of [-1, 1]) for (const b of [-1, 1]) f.put({ lathe: "bun", seg: 8 }, lx + a * len * 0.28, 0.045, z + b * wide * 0.24, 0.08, 0.09, 0.08, met);
      const x = lx + e * (len / 2 + 0.09); f.stand({ lathe: "disc", seg: 10 }, x, 0, z, 0.1, 0.02, 0.1, met); f.post(x, 0.45, z, 0.032, 0.9, met); f.tube([[x, 0.86, z], [x, 0.92, z], [x - e * 0.05, 0.95, z], [x - e * 0.2, 0.95, z], [x - e * 0.24, 0.92, z], [x - e * 0.245, 0.88, z]], 0.013, met, { seg: 7 }); for (const q of [-1, 1]) f.put({ lathe: "knob", seg: 8 }, x, 0.8, z + q * 0.055, 0.045, 0.04, 0.045, met);
      f.solid(lx - len / 2, lx + len / 2, z - wide / 2, z + wide / 2, 0.58); return;
    }
    f(lx, 0.27, wide - 0.012, len, 0.54, 0.02, o.panel == null ? PORC : o.panel, { mat: o.panel == null ? null : "paint" }); if (o.panel != null) for (let i = 0; i < 3; i++) f.form(FK.panel(len / 3 - 0.02, 0.44, 0.012, { rail: 0.06, deep: 0.008, bev: 0.006 }), lx + (i - 1) * len / 3, 0.27, wide - 0.002, o.panel, { mat: "paint" });
    for (const q of [-1, 1]) f(lx + q * (len / 2 - 0.01), 0.27, wide / 2, 0.02, 0.54, wide, PORC);
    f.form(FK.loft("tubin" + [len, wide, SG].map(function (v) { return Math.round(v * 100); }).join("|"), function () { return [[0.53, len, wide, { e: 24, sharp: 1 }], [0.552, len, wide, { e: 24 }], [0.558, len - 0.02, wide - 0.02, { e: 20 }], [0.558, len - 0.14, wide - 0.13, { e: 8 }], [0.54, len - 0.17, wide - 0.16, { e: 6, ao: 0.94 }], [0.3, len - 0.26, wide - 0.22, { e: 5, ao: 0.82 }], [0.18, len - 0.4, wide - 0.3, { e: 4, ao: 0.74 }], [0.16, len - 0.6, wide - 0.4, { ao: 0.7 }], [0.158, 0, 0, { ao: 0.7 }]]; }, { seg: SG, e: 6 }), lx, 0, wide / 2, PORC);
    f.put({ cyl: 1, seg: 9 }, lx + e * (len / 2 - 0.36), 0.163, wide / 2, 0.05, 0.006, 0.05, met); f.solid(lx - len / 2, lx + len / 2, 0, wide, 0.56);
    const tx = lx + e * (len / 2 - 0.075), g = f.at(tx, wide / 2, e > 0 ? -PI / 2 : PI / 2); tap(g, 0, 0.555, 0, "pillar", met); for (const q of [-1, 1]) g.put({ lathe: "knob", seg: 8 }, q * 0.1, 0.58, 0, 0.045, 0.045, 0.045, met);
    if (o.shower) riser(f.at(lx + e * len / 2, wide / 2, e > 0 ? -PI / 2 : PI / 2), 0, met, 0.95);
    if (o.screen) { const sx = lx + e * (len / 2 - 0.42); f(sx, 1.27, wide - 0.05, 0.82, 1.42, 0.008, GLASSC, { glass: true }); f(lx + e * (len / 2 - 0.012), 1.27, wide - 0.05, 0.022, 1.42, 0.026, met); f(sx, 1.985, wide - 0.05, 0.82, 0.014, 0.014, met); f(sx - e * 0.41, 1.27, wide - 0.05, 0.008, 1.42, 0.012, 0xb5cdd6); }
    if (o.rail) { const w = len * 0.44, side = -e; f.bar(lx, 2.02, wide - 0.03, len, 0.02, met); f.put({ form: FK.pleat(w, 1.62, 0.07, { v: 4, side: side }) }, lx + side * (len / 2 - w / 2), 1.2, wide - 0.005, w, 1.62, 0.07, o.rail, { mat: "uph" }); }
  }
  // a riser on the pen's wall: bar mixer, hand shower on its slide, a wide head on the arm
  function riser(f, lx, met, foot) { const y = foot || 1.02; f.bar(lx, y, 0.05, 0.26, 0.044, met); for (const e of [-1, 1]) { f.bar(lx + e * 0.15, y, 0.05, 0.045, 0.05, met); f.disc(lx + e * 0.075, y, 0.02, 0.045, 0.03, met); } f.tube([[lx, y, 0.05], [lx, 2.06, 0.05], [lx, 2.12, 0.08], [lx, 2.14, 0.15], [lx, 2.14, 0.36], [lx, 2.1, 0.385]], 0.0095, met, { seg: 5 }); f.put({ cyl: 0.5, seg: 12 }, lx, 2.075, 0.385, 0.22, 0.03, 0.22, met); f.put({ cyl: 1, seg: 10 }, lx, 2.058, 0.385, 0.19, 0.003, 0.19, 0x5a6064); f.put({ form: FK.pose(FK.shape({ cyl: 0.6, seg: 8 }, 0.085, 0.035, 0.085), 1.2, 0, 0) }, lx + 0.03, 1.72, 0.12, 1, 1, 1, met); f.tube([[lx + 0.03, 1.7, 0.1], [lx + 0.03, 1.56, 0.07]], 0.009, met, { seg: 5 }); f.tube([[lx + 0.03, 1.56, 0.07], [lx + 0.1, 1.28, 0.07], [lx + 0.09, 1.0, 0.08], [lx + 0.04, y - 0.03, 0.06]], 0.006, 0xb4babe, { seg: 3 }); }
  /* A SHOWER in a corner: the pen's origin the corner, +x along its back wall
     and +z out along the other; w by d. o.open: which side is the way in ("x" the
     end, "z" the front), o.tile: its two walls are tiled here */
  function shower(f, w, d, o) {
    o = o || {}; const met = o.metal == null ? CHROME : o.metal, way = o.open || "z", y1 = 2.0;
    f.form(FK.loft("tray" + Math.round(w * 100) + "|" + Math.round(d * 100), function () { return [[0, w, d, { sharp: 1 }], [0.045, w, d, { sharp: 1 }], [0.045, w - 0.07, d - 0.07], [0.028, w - 0.1, d - 0.1, { ao: 0.9 }], [0.022, 0.1, 0.1, { ao: 0.86 }], [0.022, 0, 0]]; }, { e: 20, seg: 16, turn: 0.19635 }), w / 2, 0, d / 2, 0xf1f1ee); f.put({ cyl: 1, seg: 12 }, w / 2, 0.026, d / 2, 0.11, 0.006, 0.11, 0x9aa0a4);
    if (o.tile) { f(w / 2, 1.06, 0.018, w, 2.1, 0.012, o.tile, { mat: "subway", faces: 17 }); f(0.018, 1.06, d / 2, 0.012, 2.1, d, o.tile, { mat: "subway", faces: 17 }); }
    const pane = function (x, z, a, b) { const L = Math.max(a, b); f(x, (0.045 + y1) / 2, z, a || 0.008, y1 - 0.045, b || 0.008, GLASSC, { glass: true }); f(x, y1, z, a || 0.02, 0.02, b || 0.02, met); f(x, 0.052, z, a || 0.02, 0.014, b || 0.02, met); return L; }, post = function (x, z) { f(x, (0.045 + y1) / 2, z, 0.022, y1 - 0.045, 0.022, met); };
    const X = w - 0.015, Z = d - 0.015;
    if (way === "z") { pane(X, d / 2, 0, d); pane(w - 0.02 - (w - 0.02) * 0.2, Z, (w - 0.02) * 0.4, 0); post(X, Z); post(0.03, Z); f(w * 0.36 - 0.03, (0.06 + y1) / 2, Z + 0.004, w * 0.52, y1 - 0.08, 0.006, GLASSC, { glass: true }); pull(f, w * 0.56, 1.05, Z + 0.008, "bar", met); }
    else { pane(w / 2, Z, w, 0); pane(X, Z - d * 0.2, 0, d * 0.4); post(X, Z); post(X, 0.03); f(X + 0.004, (0.06 + y1) / 2, d * 0.32, 0.006, y1 - 0.08, d * 0.54, GLASSC, { glass: true }); }
    const g = f.at(0, 0, 0); g.B = f.B; riser(f, w * 0.5, met, 1.05); f(0.03, 1.2, d * 0.45, 0.012, 0.012, 0.3, met); f.put({ round: 0.004 }, 0.075, 1.19, d * 0.45, 0.11, 0.012, 0.28, met); [0xe0b04a, 0x5f8a9a, 0xe9e4d8].forEach(function (c, i) { f.stand({ lathe: "bottle", seg: 7 }, 0.08, 1.196, d * 0.45 - 0.09 + i * 0.085, 0.055, 0.17 + 0.02 * (i % 2), 0.055, c); });
    void g;
  }
  // a rail with a towel on it, or the ladder that warms them (kind "ladder")
  function towelRail(f, lx, y, w, col, kind, met) {
    met = met == null ? CHROME : met;
    if (kind === "ladder") { for (const e of [-1, 1]) f.post(lx + e * w / 2, 1.05, 0.07, 0.03, 1.3, met); for (let i = 0; i < 9; i++) if (i % 4 !== 3) f.bar(lx, 0.46 + i * 0.145, 0.07, w, 0.022, met); T.towel(f, lx, 1.62, 0.075, w * 0.86, 0.5, col); T.towel(f, lx, 1.04, 0.075, w * 0.86, 0.36, shade(col, 0.82)); return; }
    f.bar(lx, y, 0.075, w, 0.018, met); for (const e of [-1, 1]) { f.disc(lx + e * (w / 2 - 0.01), y, 0.02, 0.045, 0.014, met); f(lx + e * (w / 2 - 0.01), y, 0.045, 0.014, 0.014, 0.05, met); } T.towel(f, lx, y, 0.075, w * 0.74, 0.5, col);
  }

  /* ======================================================================== WARMTH */
  // a radiator on the wall: "columns" of cast iron, or a pressed panel
  function radiator(f, lx, w, h, kind, col) {
    if (kind === "panel") { f.put({ round: 0.008 }, lx, 0.12 + h / 2, 0.06, w, h, 0.05, col); const n = Math.round(w / 0.05); for (let i = 1; i < n; i++) f.put({ round: 0.005 }, lx - w / 2 + i * w / n, 0.12 + h / 2, 0.0865, 0.026, h - 0.09, 0.009, col); f(lx, 0.12 + h + 0.004, 0.06, w - 0.02, 0.006, 0.09, shade(col, 0.94)); }
    else { const n = Math.max(4, Math.round(w / 0.062)), p = w / n; for (let i = 0; i < n; i++) f.put({ round: 0.016 }, lx - w / 2 + (i + 0.5) * p, 0.1 + h / 2, 0.095, p * 0.72, h, 0.13, col); for (const y of [0.16, 0.04 + h]) f.bar(lx, y, 0.095, w, 0.034, col); for (const e of [-1, 1]) for (const z of [0.05, 0.14]) f.put({ lathe: "bun", seg: 6 }, lx + e * (w / 2 - p / 2), 0.05, z, 0.034, 0.1, 0.034, col); }
    f.post(lx + w / 2 + 0.045, 0.09, 0.09, 0.02, 0.18, 0xb8924a); f.put({ lathe: "knob", seg: 8 }, lx + w / 2 + 0.045, 0.2, 0.09, 0.045, 0.045, 0.045, 0xe9e6de); f.solid(lx - w / 2, lx + w / 2, 0, 0.16, 0.12 + h);
  }
  // a grille in the wall, just over the skirting
  function vent(f, lx, y, w, h, col) { f.form(FK.panel(w, h, 0.012, { rail: 0.018, deep: 0.008, bev: 0.003 }), lx, y, 0.012, LOW ? shade(col, 0.86) : col); const n = LOW ? 0 : Math.floor((h - 0.05) / 0.017); for (let i = 0; i < n; i++) f(lx, y - h / 2 + 0.034 + i * 0.017, 0.021, w - 0.045, 0.006, 0.006, shade(col, 0.86)); }
  /* A FIREPLACE on the pen's wall about lx: the breast out into the room (o.breast), a
     surround of its class, a grate with a fire in it, a hearth. tier poor (brick and
     a beam) | mid (painted timber, tile slips) | rich (carved marble). Returns
     { shelf: the mantel's height, deep: how far the breast stands out, w } */
  function fireplace(f, lx, tier, o) {
    o = o || {}; const ceil = f.B.ceil - f.B.fy, W = o.w || (tier === "rich" ? 1.8 : 1.5), D = o.breast === false ? 0.1 : 0.34, ow = tier === "rich" ? 0.96 : 0.84, oh = tier === "rich" ? 0.82 : 0.72, wall = o.wall == null ? 0xe9e4da : o.wall, st = o.style || (tier === "poor" ? "brick" : tier === "mid" ? "timber" : "marble"), M = st === "marble" ? "stone" : st === "brick" ? "brick" : "paint", C = o.col == null ? (st === "marble" ? 0xf4f1ea : st === "brick" ? 0xc9b7a6 : 0xf3f0e8) : o.col, g = lx ? f.at(lx, 0) : f, WM = st === "brick" ? { mat: "brick" } : { mat: "plaster" }, WC = st === "brick" ? C : wall;
    // the breast, open for the fire
    for (const e of [-1, 1]) g(e * (ow / 2 + (W - ow) / 4), ceil / 2, D / 2, (W - ow) / 2, ceil, D, WC, Object.assign({ faces: 19 }, WM)); g(0, (oh + ceil) / 2, D / 2, ow, ceil - oh, D, WC, Object.assign({ faces: 24 }, WM));
    const bk = { mat: "brick" }, soot = 0x5a4c44, fd = Math.max(0.26, D - 0.03); for (const e of [-1, 1]) g(e * (ow / 2 - 0.03), oh / 2, D - fd / 2 - 0.002, 0.06, oh, fd, soot, Object.assign({ faces: e < 0 ? 1 : 2 }, bk)); g(0, oh / 2, D - fd, ow, oh, 0.02, shade(soot, 0.7), Object.assign({ faces: 16 }, bk)); g(0, 0.02, D - fd / 2, ow, 0.03, fd, 0x2c2724, { faces: 4 }); g(0, oh - 0.012, D - fd / 2, ow, 0.02, fd, 0x14110f, { faces: 8 });
    // the hearth
    g.put({ round: 0.008 }, 0, 0.022, D + 0.2, W + 0.12, 0.044, 0.42, st === "marble" ? 0xdcd6ca : st === "brick" ? 0xb39c8a : 0x4a4a4c, { mat: st === "brick" ? "brick" : "stone" });
    let shelf = 1.2;
    if (st === "brick") { shelf = 1.3; g.put({ round: 0.018 }, 0, shelf - 0.075, D + 0.1, W + 0.16, 0.15, 0.24, 0x6a4a30, { mat: "grain" }); for (const e of [-1, 1]) g.put({ round: 0.01 }, e * (W / 2 - 0.15), shelf - 0.22, D + 0.06, 0.12, 0.14, 0.14, 0x5d4029, { mat: "grain" }); }
    else {
      const pw = 0.19, x = ow / 2 + pw / 2 + 0.045, slip = st === "marble" ? 0x3b4a44 : pick([0x3f5b63, 0x7a3a30, 0x2f3f39, 0xd9d2c2], H(lx * 7 + (o.seed || 0), 2, 0xF1)); shelf = oh + 0.4;
      g(0, oh + 0.025, D + 0.008, ow + 0.09, 0.05, 0.016, slip, { mat: st === "marble" ? "stone" : "subway" }); for (const e of [-1, 1]) g(e * (ow / 2 + 0.022), oh / 2, D + 0.008, 0.045, oh, 0.016, slip, { mat: st === "marble" ? "stone" : "subway" });
      for (const e of [-1, 1]) {
        g.put({ round: 0.004 }, e * x, 0.12, D + 0.045, pw + 0.03, 0.155, 0.09, C, { mat: M }); g.form(FK.panel(pw, oh - 0.12, 0.065, { rail: 0.035, deep: 0.014, bev: 0.008, raise: st === "marble" }), e * x, 0.2 + (oh - 0.12) / 2, D, C, { mat: M });
        g.put({ round: 0.004 }, e * x, oh + 0.17, D + 0.045, pw + 0.02, 0.18, 0.09, C, { mat: M }); g.put({ form: FK.pose(FK.shape({ lathe: "disc", seg: 14 }, 0.12, 0.02, 0.12), PI / 2, 0, 0) }, e * x, oh + 0.17, D + 0.098, 1, 1, 1, C, { mat: M });
        if (st === "marble") g.form(FK.loft("corbel", [[-0.11, 0.05, 0.03, { z: 0.02 }], [-0.05, 0.1, 0.05, { z: 0.03 }], [0.03, 0.13, 0.09, { z: 0.05 }], [0.09, 0.15, 0.13, { z: 0.065 }], [0.1, 0.15, 0.13, { z: 0.065 }]], { e: 6, seg: 12 }), e * x, oh + 0.22, D + 0.09, C, { mat: M });
      }
      g.form(FK.panel(2 * x - pw - 0.02, 0.2, 0.06, { rail: 0.035, deep: 0.012, bev: 0.008, raise: st === "marble", cols: st === "marble" ? 1 : 3 }), 0, oh + 0.16, D, C, { mat: M });
      [[0.1, 0.03, 0.04], [0.135, 0.028, 0.075], [0.165, 0.045, 0.13]].forEach(function (q, i) { const y = [0.285, 0.314, 0.35][i] + oh; g.put({ round: 0.006 }, 0, y, D + q[2] / 2 + 0.02, 2 * x + pw + q[2] * 1.6, q[1], q[2] + 0.04, C, { mat: M }); }); g.put({ round: 0.01 }, 0, shelf - 0.012, D + 0.11, 2 * x + pw + 0.3, 0.032, 0.24, C, { mat: M });
    }
    // the fire
    const fz = D - 0.13; for (let i = 0; i < 6; i++) g.tube([[-0.25 + i * 0.1, 0.1, fz + 0.09], [-0.25 + i * 0.1, 0.24, fz + 0.1]], 0.006, INK, { seg: 4 }); for (const y of [0.11, 0.23]) g.bar(0, y, fz + 0.1, 0.56, 0.013, INK); for (const e of [-1, 1]) g.put({ lathe: "post", seg: 8 }, e * 0.29, 0.2, fz + 0.1, 0.035, 0.34, 0.035, st === "marble" ? BRASS : INK);
    [[-0.05, 0.13, 0.03, 0.44, 0.09, 0.1], [0.07, 0.14, -0.05, 0.42, 0.085, -0.15], [0, 0.215, 0, 0.4, 0.08, 0.28]].forEach(function (q) { g.put({ form: FK.quarter(FK.shape({ cyl: 1, seg: 8 }, 0.09, q[3], 0.09), 0) && FK.pose(FK.shape({ cyl: 0.92, seg: 8 }, q[4], q[3], q[4]), 0, 0, PI / 2) }, q[0], q[1], fz + q[2], 1, 1, 1, 0x4b3524, { turn: q[5] }); }); g.put({ pillow: 1 }, 0, 0.09, fz, 0.5, 0.06, 0.2, 0xff6a1e, { glow: true });
    const flame = FK.loft("flame", [[0, 0.05, 0.03], [0.05, 0.085, 0.045], [0.12, 0.06, 0.035, { x: 0.01 }], [0.2, 0.025, 0.018, { x: -0.008 }], [0.26, 0, 0, { x: 0.004 }]], { seg: 6 }); [[-0.13, 0.9, 0xffa53a], [-0.03, 1.2, 0xffc85a], [0.09, 1, 0xff8f2c], [0.17, 0.75, 0xffb347]].forEach(function (q, i) { g.form(flame, q[0], 0.17 + (i % 2) * 0.03, fz + 0.02, q[2], { glow: true, turn: i }); });
    g.lamp(0, 0.4, D + 0.35, { r: 3.4, i: 0.42, color: 0xffa050, rect: o.rect || undefined }); g.solid(-W / 2, W / 2, 0, D + 0.03, ceil); f.B.solid && g.solid(-W / 2, W / 2, D, D + 0.12, shelf + 0.1);
    if (o.tools !== false) { const tx = W / 2 - 0.12, tz = D + 0.22; g.stand({ lathe: "disc", seg: 10 }, tx, 0.045, tz, 0.17, 0.03, 0.17, INK); g.post(tx, 0.38, tz, 0.016, 0.62, INK); g.put({ lathe: "knob", seg: 7 }, tx, 0.71, tz, 0.035, 0.035, 0.035, BRASS); for (let i = 0; i < 3; i++) { const a = i * 2.1; g.post(tx + Math.cos(a) * 0.05, 0.36, tz + Math.sin(a) * 0.05, 0.009, 0.52, 0x3a3836); } }
    return { shelf: shelf, deep: D, w: W };
  }

  /* ======================================================================== WHAT HANGS BY A DOOR AND STANDS UNDER IT */
  // (each in building metres: (nx, nz) the way out of the wall, or the way the toes point)
  const facing = function (B, x, y, z, nx, nz) { return pen(B, x, z, Math.atan2(nx, nz), { y: y }); };
  function peg(B, x, y, z, nx, nz, len, col) { const f = facing(B, x, y, z, nx, nz), c = col == null ? 0x3a3530 : col, L = len || 0.07; f.tube([[0, 0, 0], [0, -0.012, L * 0.55], [0, 0, L * 0.92], [0, 0.022, L]], 0.006, c, { seg: 6 }); f.put({ lathe: "bun", seg: 7 }, 0, 0.028, L, 0.018, 0.018, 0.018, c); f.disc(0, 0, 0.003, 0.034, 0.006, c); }
  // a coat on the peg at (x, y, z): it hangs from its loop, so the shoulders drop and the hem swings out in folds; o.long: a topcoat
  function coat(B, x, y, z, nx, nz, col, o) {
    o = o || {}; const f = facing(B, x, y, z, nx, nz), L = o.long ? 1.05 : 0.8, n = LOW ? 12 : 18; peg(B, x, y, z, nx, nz, 0.075, o.peg);
    const G = FK.sheet("coat" + (o.long ? 1 : 0) + "|" + n, n, 9, function (u, v) {
      const a = -u * 2 * PI, t = v, k = t > 0.93 ? 0.1 + (1 - t) * 1.2 : 0.185 + 0.045 * (1 - t) - 0.03 * Math.max(0, 1 - Math.abs(t - 0.52) * 4), c = Math.cos(a), s = Math.sin(a), fold = (1 - t) * 0.012 * Math.sin(a * 7 + 1), front = s > 0.2 && Math.abs(c) < 0.1 ? 0.78 : 1;
      return [c * (k + fold), (t - 1) * L, s * ((t > 0.93 ? 0.045 : 0.062 + 0.025 * (1 - t)) + fold), (0.8 + 0.2 * Math.max(0, s)) * front * (0.94 + 6 * fold)];
    });
    f.form(G, 0, -0.05, 0.085, col, { mat: "uph" });
    for (const e of [-1, 1]) { f.form(FK.loft("sleeve", [[-0.62, 0, 0], [-0.62, 0.078, 0.085, { z: 0.035, sharp: 1 }], [-0.55, 0.084, 0.09, { z: 0.03 }], [-0.3, 0.095, 0.1, { z: 0.012 }], [-0.05, 0.1, 0.105], [0, 0.05, 0.07], [0.012, 0, 0]], { seg: 9 }), e * 0.205, -0.13, 0.085, shade(col, 0.94), { mat: "uph" }); f.put({ round: 0.004 }, e * 0.095, -0.1 - L * 0.6, 0.166, 0.115, 0.032, 0.012, shade(col, 0.84), { mat: "uph" }); f.put({ form: FK.pose(FK.shape({ soft: 0.01 }, 0.06, 0.19, 0.016), 0.12, 0, e * 0.32) }, e * 0.058, -0.17, 0.145, 1, 1, 1, shade(col, 0.88), { mat: "uph" }); }
    f.put({ form: FK.loft("collar", [[-0.03, 0.17, 0.12, { sharp: 1 }], [0.03, 0.14, 0.09], [0.034, 0.1, 0.05], [0.005, 0.1, 0.05]], { seg: 12 }) }, 0, -0.045, 0.082, 1, 1, 1, shade(col, 0.82), { mat: "uph" }); for (let i = 0; i < 4; i++) f.put({ form: FK.pose(FK.shape({ cyl: 1, seg: 7 }, 0.022, 0.005, 0.022), PI / 2, 0, 0) }, 0.028, -0.28 - i * (L - 0.42) / 4, 0.158 + i * 0.006, 1, 1, 1, shade(col, 0.45));
  }
  // clothes on a hanger on a rail at y; (wx, wz) the way the shoulders run
  function garment(B, x, y, z, wx, wz, col, o) {
    o = o || {}; const f = pen(B, x, z, Math.atan2(-wz, wx), { y: y }), L = o.len || 0.72, n = LOW ? 6 : 12, VV = LOW ? [0, 0.5, 0.92, 1] : [0, 0.3, 0.62, 0.92, 0.965, 1];
    f.tube([[0, -0.045, 0], [0, 0, 0], [0.012, 0.022, 0], [0.026, 0.012, 0], [0.024, -0.002, 0]], 0.0025, 0x9a9690, { seg: 4 }); if (!LOW) f.tube([[-0.2, -0.095, 0], [-0.1, -0.058, 0], [0, -0.045, 0], [0.1, -0.058, 0], [0.2, -0.095, 0]], 0.0085, o.hanger == null ? 0x8a6a48 : o.hanger, { seg: 5 });
    f.form(FK.sheet("garm" + Math.round(L * 50) + "|" + n, n, VV.length - 1, function (u, v0, i, j) { const v = VV[j], a = -u * 2 * PI, c = Math.cos(a), s = Math.sin(a), k = v > 0.92 ? 0.07 + (1 - v) * 1.8 : 0.212 - 0.03 * v + 0.012 * (1 - v), fo = (1 - v) * 0.009 * Math.sin(a * 5); return [c * k, (v - 1) * L - (v > 0.92 ? (1 - v) * 0.5 : 0.04), s * (0.022 + 0.012 * (1 - v)) + fo * Math.sign(s), 0.82 + 0.18 * Math.abs(s) + 8 * fo]; }), 0, -0.04, 0, col, { mat: "uph" });
  }
  // a pair on the floor; o.boots
  function shoes(B, x, fy, z, nx, nz, col, o) {
    o = o || {}; const f = facing(B, x, fy, z, nx, nz), sole = o.sole == null ? 0x1c1b1a : o.sole, H1 = o.boots ? 0.24 : 0.1, w = o.boots ? 0.095 : 0.075;
    const S = LOW ? FK.loft("sole", [[0, 0.086, 0.274, { e: 2.6 }], [0.024, 0.088, 0.276, { e: 2.6 }]], { seg: 8 }) : FK.loft("sole", [[0, 0, 0], [0, 0.084, 0.27, { e: 2.6, sharp: 1 }], [0.014, 0.09, 0.28, { e: 2.6 }], [0.024, 0.086, 0.272, { e: 2.6, sharp: 1 }], [0.024, 0, 0]], { seg: LOW ? 8 : 10 }), V = FK.loft("vamp" + (o.boots ? 1 : 0), function () { return LOW ? [[0.02, 0.084, 0.262, { e: 2.5 }], [0.05, 0.082, 0.235, { z: -0.008, e: 2.4 }], [0.085, 0.074, 0.14, { z: -0.055 }], [H1, w, 0.115, { z: -0.07, sharp: 1 }], [H1 - 0.03, 0, 0, { z: -0.07, ao: 0.4 }]] : [[0.02, 0.082, 0.262, { e: 2.5 }], [0.045, 0.084, 0.255, { z: -0.002, e: 2.4 }], [0.066, 0.08, 0.2, { z: -0.026 }], [0.085, 0.072, 0.135, { z: -0.055 }], [H1 - 0.01, w, 0.115, { z: -0.07 }], [H1, w, 0.115, { z: -0.07, sharp: 1 }], [H1 - 0.004, w - 0.014, 0.1, { z: -0.07 }], [H1 - 0.05, w - 0.02, 0.09, { z: -0.068, ao: 0.4 }], [H1 - 0.051, 0, 0, { z: -0.068, ao: 0.35 }]]; }, { seg: LOW ? 8 : 10 });
    for (const e of [-1, 1]) { const g = f.at(e * 0.062, e * 0.006, e * 0.07); g.form(S, 0, 0, 0, sole); g.form(V, 0, 0, 0, col); if (!LOW) for (let i = 0; i < 3; i++) g(0, 0.068 + i * 0.011, 0.028 - i * 0.02, 0.045, 0.006, 0.006, shade(col, 1.6)); }
  }
  // a moulded board on the wall with n pegs' places on it; returns them
  function hookRail(B, x, y, z, nx, nz, len, n, wood) { const f = facing(B, x, y, z, nx, nz), out = []; f.put({ round: 0.008 }, 0, 0, 0.022, len, 0.1, 0.02, wood, { mat: "grain" }); for (let i = 0; i < n; i++) { const p = f.P((i - (n - 1) / 2) * (len - 0.12) / Math.max(1, n - 1), 0.032); out.push({ x: p.x, y: y - 0.01, z: p.z }); } return out; }

  /* ======================================================================== KNOWN BY THESE NAMES ELSEWHERE */
  // a WC against the wall at d = 0 of the frame, facing +d, at lateral t
  function toilet(B, F, t, lidUp, o) { const p = F.P(0, t); return wc(B, p.x, p.z, yawOf(F, 1, 0), Object.assign({ lid: !!lidUp }, o || {})); }
  // a basin and its cabinet on a wall along d at lateral tWall, opening toward s
  function vanity(B, F, dC, tWall, s, o) { o = o || {}; basin(penAt(B, F, dC, tWall, 0, s, 1, 0), 0, o.w || 0.6, o.tier || "mid", o); }
  // a bedside table (its top returned), its drawer toward (dirD, dirT)
  function nightstand(B, F, d, t, col, dirD, dirT, o) {
    o = o || {}; const p = F.P(d, t), f = pen(B, p.x, p.z, yawOf(F, dirD || 0, dirT || 0)), k = o.style || "drawer", M = { mat: "grain" }, W = 0.44, D = 0.38;
    if (k === "round") { f.stand({ lathe: "post", seg: 12 }, 0, 0.03, 0, 0.07, 0.47, 0.07, col, M); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; f.tube([[0, 0.12, 0], [Math.cos(a) * 0.1, 0.07, Math.sin(a) * 0.1], [Math.cos(a) * 0.17, 0.012, Math.sin(a) * 0.17]], 0.014, col, { seg: 6, mat: "grain" }); } f.put({ lathe: "seat", seg: 20 }, 0, 0.507, 0, 0.46, 0.026, 0.46, col, M); f.solid(-0.2, 0.2, -0.2, 0.2, 0.52); return B.fy + 0.52; }
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.stand({ lathe: "taper", seg: 8 }, a * (W / 2 - 0.035), 0, b * (D / 2 - 0.035), 0.036, 0.16, 0.036, col, M);
    f(0, 0.33, 0, W - 0.02, 0.345, D - 0.02, col, M); f.put({ round: 0.006 }, 0, 0.51, 0, W + 0.02, 0.022, D + 0.02, col, M); front(f, 0, 0.43, D / 2 - 0.01, W - 0.03, 0.13, col, { style: "slab", mat: "grain", metal: BRASS });
    if (k === "open") { f(0, 0.265, D / 2 - 0.0095, W - 0.06, 0.17, 0.002, 0x241a12); T.books(f, 0.03, 0.18, D / 2 - 0.12, d * 3 + t, { n: 3 }); } else front(f, 0, 0.26, D / 2 - 0.01, W - 0.03, 0.195, col, { style: "slab", mat: "grain", metal: BRASS });
    f.solid(-W / 2, W / 2, -D / 2, D / 2, 0.52); return B.fy + 0.52;
  }
  // a lamp stood ON a surface at yb, lit
  function tableLamp(B, x, z, yb, o) {
    o = o || {}; const s = Math.abs(Math.round(x * 13 + z * 29)), body = o.base == null ? pick([0x3f6076, 0xe9e4d8, 0x7a5636, 0xb8924a, 0x7d8f78, 0x23262b], H(s, 1, 0x7AB)) : o.base;
    B.furn("lamp", x, z, 0, { atY: yb, h: o.h || 0.46, loose: false, style: o.style || (s % 3 ? "drum" : "bell"), tone: { body: body, shade: o.shade == null ? 0xf0e6d0 : o.shade } }); B.lamp(x, z, yb + 0.33, { r: o.r || 2.4, i: o.i == null ? 0.42 : o.i, rect: o.rect || undefined });
  }
  /* a television on its cabinet, facing yaw */
  function drawTV(B, x, z, yaw, len, o) {
    const w = Math.max(1.0, len), f = pen(B, x, z, yaw), sw = Math.min(1.7, w * 0.72), s = Math.abs(Math.round(x * 7 + z * 11)); o = o && typeof o === "object" ? o : {};
    B.furn("credenza", x, z, yaw, { len: w, h: 0.48, deep: 0.4, style: o.style || (s % 2 ? "legs" : "doors"), tone: { wood: o.wood == null ? pick([0x7a5636, 0x4a3524, 0xa58a68, 0x3a3532], H(s, 2, 0x7F1)) : o.wood } });
    if (B.tv) { const p = f.P(0, -0.02); B.tv(p.x, p.z, yaw, { w: sw, mount: "stand", base: B.fy + 0.48 }); }
    f.put({ round: 0.02 }, 0, 0.515, 0.13, Math.min(0.85, sw * 0.62), 0.06, 0.085, 0x1c1d20); T.remote(f, w / 2 - 0.22, 0.48, 0.1, 0.5); if (w > 1.5) T.photo(f, -w / 2 + 0.16, 0.48, 0.02, s); if (w > 1.7) T.vase(f, w / 2 - 0.14, 0.48, -0.04, s, { h: 0.17, empty: s % 2 === 0 });
  }
  function drawLaptop(B, x, z, y, yaw) { const f = pen(B, x, z, yaw || 0, { y: y }); f.put({ round: 0.004 }, 0, 0.008, 0, 0.34, 0.016, 0.235, 0x8b9096); f(0, 0.0165, 0.02, 0.29, 0.001, 0.1, 0x25272a, { faces: 4 }); f.put({ form: FK.pose(FK.shape({ round: 0.004 }, 0.34, 0.22, 0.008), -0.2, 0, 0) }, 0, 0.12, -0.138, 1, 1, 1, 0x8b9096); f.put({ form: FK.pose(FK.shape({ round: 0 }, 0.31, 0.19, 0.002), -0.2, 0, 0) }, 0, 0.121, -0.1325, 1, 1, 1, 0x9ab8d8, { glow: true }); }
  // a framed print hung on a wall of the frame: onDepthFace = the wall is at constant d
  function frameArt(B, F, U, d, y, t, w, h, onDepthFace, faceSign, col) { const f = penAt(B, F, d, t, onDepthFace ? faceSign : 0, onDepthFace ? 0 : faceSign, 0, 0), v = H(d * 3.1 + t, y + (col || 0) * 0.001, 0xA85); picture(f, 0, y - B.fy, w, h, { cell: Math.floor(v * 11), frame: pick(["black", "wood", "white", "thin"], H(t, d, 0xA86)), mount: v < 0.6 }); }

  /* ======================================================================== WHAT STANDS ON ITS OWN (the pen's origin the middle of it, +z its front) */
  // a kitchen's island, len by 0.92: cupboards and drawers toward -z, a board back and an overhang for stools toward +z
  function islandUnit(f, len, o) {
    o = o || {}; const Q = KIT[o.tier] || KIT.mid, body = o.body == null ? pick(Q.body, H(o.seed || 0, 3, 0xC19)) : o.body, topC = o.top == null ? Q.top[0] : o.top, wood = !!WOODEN[body], M = { mat: wood ? "grain" : "paint" }, g = f.at(0, 0, PI), n = Math.max(2, Math.round(len / 0.6)), w = len / n, tm = topC === 0xb58a58 ? "grain" : "stone";
    f(0, 0.05, -0.02, len - 0.1, 0.1, 0.52, shade(body, 0.35)); f(0, 0.49, -0.02, len, 0.78, 0.6, shade(body, 0.92), M);
    for (let i = 0; i < n; i++) { const x = -len / 2 + w * (i + 0.5); if (i % 2) { let y = 0.1; for (const q of [0.28, 0.28, 0.22]) { front(g, x, y + q / 2, 0.32, w, q, body, { style: Q.style, pull: Q.pull[0], metal: Q.metal, mat: M.mat }); y += q; } } else front(g, x, 0.49, 0.32, w, 0.78, body, { style: Q.style, pull: Q.pull[0], metal: Q.metal, mat: M.mat, side: i % 4 ? 1 : -1, hy: 0.25 }); }
    const m = Math.max(2, Math.round(len / 0.75)); for (let i = 0; i < m; i++) f.form(FK.panel(len / m - 0.01, 0.76, 0.016, { rail: 0.07, deep: 0.009, bev: 0.004 }), -len / 2 + (i + 0.5) * len / m, 0.49, 0.28, body, M);
    for (const e of [-1, 1]) { const s = f.at(e * len / 2, -0.02, e * PI / 2); s.form(FK.panel(0.58, 0.76, 0.016, { rail: 0.07, deep: 0.009, bev: 0.004 }), 0, 0.49, 0, body, M); }
    f.put({ round: 0.01 }, 0, 0.9, 0.05, len + 0.07, 0.04, 0.94, topC, { mat: tm }); f.solid(-len / 2 - 0.03, len / 2 + 0.03, -0.4, 0.5, 0.92);
    T.bowl(f, -len * 0.12, 0.92, 0.02, (o.seed || 0) + 9); if (len > 1.7) { T.board(f, len * 0.27, 0.92, -0.1, 0x9c7248); T.vase(f, -len * 0.38, 0.92, 0, (o.seed || 0) + 2, { h: 0.24 }); }
  }
  // a long low seat, buttoned, on turned feet
  function ottoman(f, len, col, wood) {
    const D = 0.42; f.put({ soft: 0.03, crown: 0.02 }, 0, 0.27, 0, len, 0.13, D, col, { mat: "uph" }); f.put({ soft: 0.045, crown: 0.045 }, 0, 0.39, 0, len + 0.015, 0.13, D + 0.015, col, { mat: "uph" });
    const n = Math.max(2, Math.round(len / 0.28)); for (let i = 0; i < n; i++) for (const e of [-1, 1]) f.put({ pillow: 1 }, -len / 2 + (i + 0.5) * len / n, 0.449, e * 0.09, 0.026, 0.012, 0.026, shade(col, 0.8));
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.stand({ lathe: "leg", seg: 8 }, a * (len / 2 - 0.07), 0, b * (D / 2 - 0.06), 0.05, 0.21, 0.05, wood); f.solid(-len / 2, len / 2, -D / 2, D / 2, 0.45);
  }
  // a washing machine (kind 1: the dryer beside it)
  function washer(f, kind) {
    const W = 0.6, D = 0.58, Hh = 0.85, z = D / 2, c = 0xf0f1f0; f.put({ round: 0.012 }, 0, 0.03 + (Hh - 0.03) / 2, 0, W, Hh - 0.03, D, c); f(0, 0.02, 0, W - 0.06, 0.04, D - 0.06, INK);
    f.put({ round: 0.004 }, 0, 0.775, z + 0.004, W - 0.02, 0.11, 0.014, 0xe3e6e7); f.put({ round: 0.004 }, -0.19, 0.775, z + 0.012, 0.15, 0.075, 0.006, 0xd4d8da); f(0.14, 0.785, z + 0.0115, 0.13, 0.035, 0.002, 0x14181b); f.put({ form: FK.pose(FK.shape({ cyl: 0.9, seg: 14 }, 0.062, 0.022, 0.062), PI / 2, 0, 0) }, 0.02, 0.775, z + 0.022, 1, 1, 1, 0xc6cbce);
    const ring = function (d, t, y, col) { f.put({ form: FK.pose(FK.shape({ cyl: 0.94, seg: LOW ? 16 : 26 }, d, t, d), PI / 2, 0, 0) }, 0, 0.42, z + y, 1, 1, 1, col); };
    ring(0.4, 0.03, 0.012, kind ? 0xdfe3e4 : 0xc3c9cc); ring(0.33, 0.02, 0.02, 0x565e63); ring(0.275, 0.02, 0.026, 0x1d2328); if (!kind) f.put({ pillow: 1 }, 0.01, 0.35, z + 0.03, 0.18, 0.09, 0.02, 0x46586a); f.put({ round: 0.01 }, -0.185, 0.42, z + 0.034, 0.03, 0.1, 0.02, 0xe6e9ea);
    f.solid(-W / 2, W / 2, -D / 2, D / 2 + 0.03, Hh);
  }
  // open shelves of what a house keeps: tins, jars, cartons, a toolbox
  function rack(f, len, h, deep, s) {
    const wood = 0xb08a5c, M = { mat: "grain" }, n = Math.max(3, Math.round(h / 0.42)); for (const a of [-1, 1]) for (const b of [-1, 1]) f(a * (len / 2 - 0.022), h / 2, b * (deep / 2 - 0.022), 0.044, h, 0.044, wood, M);
    for (let j = 0; j < n; j++) {
      const y = 0.1 + j * (h - 0.14) / (n - 1); f(0, y, 0, len - 0.01, 0.022, deep - 0.01, wood, M); f(0, y - 0.03, deep / 2 - 0.022, len - 0.09, 0.04, 0.02, shade(wood, 0.9), M);
      let x = -len / 2 + 0.08; for (let i = 0; i < 12 && x < len / 2 - 0.1; i++) {
        const v = H(s + i, j, 0x5E1), y1 = y + 0.011; if (j === 0 || v < 0.3) { const w = 0.26 + v * 0.3, hh = 0.2 + v * 0.18; if (x + w > len / 2 - 0.05) break; f.put({ round: 0.004 }, x + w / 2, y1 + hh / 2, 0, w, hh, deep - 0.1, [0xb98f5e, 0xa67c4a, 0x5a6a72, 0xc9a978][(i + s) % 4], { turn: (v - 0.15) * 0.2 }); f(x + w / 2, y1 + hh * 0.55, deep / 2 - 0.046, 0.1, 0.05, 0.002, 0xf0e9d8); x += w + 0.04; }
        else if (v < 0.7) { for (const z of [-0.07, 0.07]) f.stand({ cyl: 1, seg: 9 }, x + 0.04, y1, z, 0.076, 0.11, 0.076, [0xb8483a, 0xd9a83a, 0x4f7a5a, 0x3f6a94][(i + j) % 4]); x += 0.095; } else { T.jar(f, x + 0.055, y1, 0, 0.17, [0xdfe6df, 0xc98a4a, 0x8a3a30][(i + s) % 3]); x += 0.13; }
      }
    }
    f.solid(-len / 2, len / 2, -deep / 2, deep / 2, h);
  }
  // a pedal bin
  function bin(f, col) { f.stand({ cyl: 1.04, seg: 16 }, 0, 0.02, 0, 0.29, 0.5, 0.29, col); f.stand({ cyl: 1, seg: 16 }, 0, 0, 0, 0.3, 0.025, 0.3, INK); f.put({ lathe: "disc", seg: 16 }, 0, 0.555, 0, 0.3, 0.05, 0.3, shade(col, 1.06)); f.stand({ cyl: 1, seg: 16 }, 0, 0.515, 0, 0.305, 0.015, 0.305, INK); f.put({ round: 0.006 }, 0, 0.03, 0.17, 0.09, 0.014, 0.08, 0x8f959a); f.solid(-0.14, 0.14, -0.14, 0.14, 0.56); }
  // a round clock on the pen's wall, dia d
  function wallClock(f, lx, y, d, col) {
    f.put({ form: FK.pose(FK.shape({ cyl: 0.92, seg: 26 }, d, 0.045, d), PI / 2, 0, 0) }, lx, y, 0.024, 1, 1, 1, col, { mat: null }); f.disc(lx, y, 0.048, d * 0.86, 0.004, 0xf6f2e6, { seg: 26 });
    for (let i = 0; i < 12; i++) { const a = i * PI / 6, L = i % 3 ? 0.025 : 0.045; f.put({ form: FK.pose(FK.shape({ round: 0 }, 0.007, d * L * 1.6, 0.002), 0, 0, -a) }, lx + Math.sin(a) * d * 0.36, y + Math.cos(a) * d * 0.36, 0.0515, 1, 1, 1, INK); }
    f.hang(lx, y, 0, { r: d * 0.43, d1: 0.053, d2: 0.056, lh: d * 0.22, lm: d * 0.33, wh: 0.013, wm: 0.009, th: 0.002, col: INK }); f.disc(lx, y, 0.0585, 0.016, 0.004, BRASS);
  }
  // a longcase clock against the pen's wall, 2.1 m: a plinth, a trunk with its door, a hood with the dial between two columns; o.top arch | swan | flat
  function longClock(f, lx, col, o) {
    o = o || {}; const M = { mat: "grain" }, dk = shade(col, 0.8), g = f.at(lx, 0);
    g.put({ round: 0.006 }, 0, 0.05, 0.14, 0.5, 0.1, 0.28, dk, M); g(0, 0.27, 0.135, 0.44, 0.36, 0.25, col, M); g.form(FK.panel(0.36, 0.27, 0.014, { rail: 0.045, deep: 0.007, bev: 0.008, raise: !LOW }), 0, 0.275, 0.26, col, M); g.put({ round: 0.006 }, 0, 0.465, 0.137, 0.47, 0.035, 0.27, dk, M);
    g(0, 0.95, 0.115, 0.32, 0.95, 0.2, col, M); g.form(FK.panel(0.24, 0.82, 0.016, { rail: 0.035, deep: 0.008, bev: 0.006 }), 0, 0.95, 0.214, dk, M); g.put({ round: 0.006 }, 0, 1.44, 0.137, 0.47, 0.035, 0.27, dk, M);
    g.disc(0, 0.86, 0.226, 0.1, 0.006, BRASS); g(0, 1.08, 0.2255, 0.012, 0.4, 0.004, BRASS); g.put({ lathe: "knob", seg: 6 }, 0.095, 0.95, 0.24, 0.018, 0.018, 0.018, BRASS);
    g(0, 1.7, 0.125, 0.4, 0.5, 0.23, col, M); g(0, 1.68, 0.2415, 0.33, 0.4, 0.004, 0x2a211a); wallClock(g.at(0, 0.232), 0, 1.68, 0.3, BRASS); for (const e of [-1, 1]) g.stand({ lathe: "col", seg: LOW ? 6 : 10 }, e * 0.195, 1.46, 0.245, 0.036, 0.46, 0.036, dk, M);
    g.put({ round: 0.006 }, 0, 1.945, 0.137, 0.48, 0.035, 0.28, dk, M);
    if (o.top !== "flat") { g.put({ form: FK.pose(FK.shape({ cyl: 1, seg: LOW ? 12 : 22 }, 0.34, 0.2, 0.34), PI / 2, 0, 0) }, 0, 1.955, 0.125, 1, 1, 1, col, M); for (const x of [-0.2, 0, 0.2]) { g.post(x, (x ? 1.975 : 2.135), 0.14, 0.03, 0.03, dk); g.put({ lathe: "orb", seg: 8 }, x, x ? 2.012 : 2.172, 0.14, 0.05, 0.05, 0.05, BRASS); } }
    f.solid(lx - 0.25, lx + 0.25, 0, 0.28, 2.1);
  }
  /* a coat stand on the floor: a turned post on three bowed feet, six hooks above and a ring for umbrellas below. coats [colour ...] hang on it */
  function coatStand(f, col, coats) {
    const M = { mat: "grain" }, P = function (a, r, y) { return [Math.cos(a) * r, y, Math.sin(a) * r]; }, SG = { seg: LOW ? 3 : 5, mat: "grain" }; f.stand({ lathe: "post", seg: LOW ? 6 : 9 }, 0, 0.2, 0, 0.052, 1.56, 0.052, col, M); f.put({ lathe: "orb", seg: LOW ? 5 : 7 }, 0, 1.795, 0, 0.055, 0.06, 0.055, col, M);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; f.tube([P(a, 0.02, 0.42), P(a, 0.1, 0.3), P(a, 0.2, 0.12), P(a, 0.29, 0.018)], 0.016, col, SG); }
    for (let i = 0; i < 6; i++) { const a = i * 1.047; f.tube([P(a, 0.02, 1.56), P(a, 0.1, 1.57), P(a, 0.16, 1.68), P(a, 0.2, 1.76).concat(0.012), P(a, 0.205, 1.775).concat(0.012)], 0.0085, col, { seg: LOW ? 3 : 4, open: true, mat: "grain" }); }
    const L = []; for (let i = 0; i <= (LOW ? 10 : 14); i++) L.push(P(i / (LOW ? 10 : 14) * 2 * PI, 0.2, 0.55)); f.tube(L, 0.007, BRASS, { seg: 4, open: true }); for (let i = 0; i < 3; i++) f.tube([P(i * 2.094, 0.02, 0.55), P(i * 2.094, 0.2, 0.55)], 0.006, BRASS, { seg: 4 }); f.stand({ lathe: "dish", seg: LOW ? 7 : 12 }, 0, 0.19, 0, 0.34, 0.03, 0.34, BRASS);
    if (!LOW) { const a = 1.3, q = P(a, 0.12, 0); f.tube([[q[0] * 1.2, 0.21, q[2] * 1.2], [q[0], 0.98, q[2]], [q[0] * 0.95, 1.05, q[2] * 0.95], [q[0] * 0.6, 1.08, q[2] * 0.6], [q[0] * 0.4, 1.04, q[2] * 0.4]], 0.009, 0x5a3a22, { seg: 6 }); f.put({ form: FK.shape({ cyl: 0.4, seg: 8 }, 0.07, 0.6, 0.07) }, q[0] * 1.08, 0.6, q[2] * 1.08, 1, 1, 1, 0x23262e); }
    (coats || []).forEach(function (c, i) { const a = i * 2.094 + 0.52, p = f.P(Math.cos(a) * 0.045, Math.sin(a) * 0.045), n = f.P(Math.cos(a), Math.sin(a)), o = f.P(0, 0); coat(f.B, p.x, f.fy + 1.68, p.z, n.x - o.x, n.z - o.z, c, { long: !i }); });
    f.solid(-0.24, 0.24, -0.24, 0.24, 1.8);
  }
  // a round table in the middle of a hall, 0.74 high on a turned pillar and four feet: flowers in the middle, a few things about them. top: a slab of stone, or the wood's own
  function hallTable(f, d, col, s, o) {
    o = o || {}; const M = { mat: "grain" }, n = LOW ? 18 : 34, top = f.at(0, 0, 0, 0.74);
    f.put({ form: FK.loft("htop" + d, [[-0.018, 0, 0], [-0.018, d - 0.06, d - 0.06, { sharp: 1 }], [-0.004, d, d], [0.012, d, d], [0.018, d - 0.012, d - 0.012, { sharp: 1 }], [0.018, 0, 0]], { seg: n }) }, 0, 0.722, 0, 1, 1, 1, o.stone == null ? col : o.stone, { mat: o.stone == null ? "grain" : "stone" });
    f.put({ cyl: 1, seg: n }, 0, 0.665, 0, d * 0.82, 0.08, d * 0.82, shade(col, 0.86), M); f.stand({ lathe: "balus", seg: LOW ? 9 : 16 }, 0, 0.2, 0, 0.22, 0.44, 0.22, col, M); f.put({ lathe: "bun", seg: LOW ? 9 : 16 }, 0, 0.17, 0, 0.26, 0.1, 0.26, col, M);
    for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2, P = function (r, y, w) { return [Math.cos(a) * r, y, Math.sin(a) * r, w]; }; f.tube([P(0.08, 0.2, 0.034), P(0.2, 0.17, 0.034), P(0.33, 0.08, 0.026), P(0.42, 0.028, 0.026)], 0.034, col, { seg: LOW ? 5 : 7, mat: "grain" }); }
    dressed(top, d, s, o); f.solid(-d * 0.36, d * 0.36, -d * 0.36, d * 0.36, 0.76);
  }
  const dressed = function (f, d, s, o) { T.flowers(f, 0, 0, 0, s, { h: o.h || 0.4, col: o.vase }); T.books(f, d * 0.27, 0, d * 0.16, s, { n: 2 }); if (!LOW) T.photo(f, -d * 0.3, 0, d * 0.12, s + 2); T.bowl(f, -d * 0.12, 0, d * 0.34, s + 4, { d: 0.17, empty: true }); };
  // a dresser: cupboards under, the good plates on edge behind glass above
  // a rack for a guest's bag: two crossed frames on their pivots, three straps across the top (about the pen, 0.6 wide)
  function luggageRack(f, wd) {
    f.B.whole(function () {
      const M = { mat: "grain", seg: 5 };
      for (const e of [-1, 1]) for (const c of [-1, 1]) f.tube([[e * (0.27 - (c > 0 ? 0.022 : 0)), 0, -c * 0.19], [e * (0.27 - (c > 0 ? 0.022 : 0)), 0.47, c * 0.19]], 0.013, wd, M);
      for (const c of [-1, 1]) f.bar(0, 0.475, c * 0.19, 0.6, 0.028, wd); for (const e of [-0.19, 0, 0.19]) f(e, 0.487, 0, 0.055, 0.006, 0.4, 0x3a2a20);
      f.solid(-0.3, 0.3, -0.21, 0.21, 0.5);
    });
  }
  function dresser(f, len, wood, s) {
    const M = { mat: "grain" }, D = 0.42, zf = D / 2, hD = 0.3, zb = -D / 2 + hD, y0 = 0.86, y1 = 2.02, n = Math.max(2, Math.round(len / 0.5)), w = len / n;
    f(0, 0.04, -0.01, len - 0.03, 0.08, D - 0.05, shade(wood, 0.7), M); f(0, 0.45, -0.012, len, 0.76, D - 0.024, shade(wood, 0.92), M); f.put({ round: 0.01 }, 0, y0 - 0.015, 0.008, len + 0.04, 0.03, D + 0.02, wood, M);
    for (let i = 0; i < n; i++) { const x = -len / 2 + w * (i + 0.5); front(f, x, 0.74, zf - 0.024, w, 0.15, wood, { style: "slab", pull: "knob", metal: BRASS, mat: "grain" }); front(f, x, 0.375, zf - 0.024, w, 0.57, wood, { style: "raised", pull: "knob", metal: BRASS, mat: "grain", side: i % 2 ? -1 : 1, hy: 0.16 }); }
    f(0, (y0 + y1) / 2, -D / 2 + 0.01, len - 0.04, y1 - y0, 0.02, shade(wood, 0.8), M); for (const e of [-1, 1]) f(e * (len / 2 - 0.03), (y0 + y1) / 2, -D / 2 + hD / 2, 0.022, y1 - y0, hD, wood, M);
    for (let j = 0; j < 3; j++) { const y = y0 + 0.02 + j * 0.37; if (j) f(0, y, -D / 2 + hD / 2 - 0.01, len - 0.08, 0.02, hD - 0.04, wood, M); const m = Math.floor((len - 0.14) / (j ? 0.24 : 0.2)); for (let i = 0; i < m; i++) { const x = -len / 2 + 0.07 + (len - 0.14) * (i + 0.5) / m; if (j) f.put({ form: FK.pose(FK.shape({ lathe: "plate", seg: LOW ? 10 : 16 }, 0.21, 0.02, 0.21), PI / 2 - 0.22, 0, 0) }, x, y + 0.115, -D / 2 + 0.06, 1, 1, 1, (i + j + s) % 3 ? 0xf4f2ec : 0x8fa9bd); else if (i % 2) T.jar(f, x, y - 0.01, -D / 2 + 0.14, 0.17, pick(GLAZE, H(s, i, 0x5E3))); else T.bowl(f, x, y - 0.01, -D / 2 + 0.14, s + i, { d: 0.17, empty: true }); } }
    for (let i = 0; i < n; i++) front(f, -len / 2 + 0.02 + (len - 0.04) / n * (i + 0.5), (y0 + 0.02 + y1) / 2, zb - 0.002, (len - 0.04) / n, y1 - y0 - 0.04, wood, { style: "glass", pull: "knob", metal: BRASS, mat: "grain", side: i % 2 ? -1 : 1, hy: -0.2 });
    f(0, y1 + 0.01, -D / 2 + hD / 2, len - 0.02, 0.03, hD + 0.02, wood, M); f.put({ round: 0.012 }, 0, y1 + 0.045, -D / 2 + hD / 2 + 0.02, len + 0.06, 0.045, hD + 0.07, wood, M); f.solid(-len / 2, len / 2, -D / 2, D / 2, y1);
  }
  // a bear, a ball, blocks: on a shelf's top
  function bear(f, lx, y, lz, h, col) { const g = f.at(lx, lz, 0.3, y); g.put({ pillow: 1 }, 0, h * 0.28, 0, h * 0.5, h * 0.52, h * 0.42, col); g.put({ pillow: 1 }, 0, h * 0.7, 0.01, h * 0.42, h * 0.4, h * 0.38, col); g.put({ pillow: 1 }, 0, h * 0.65, h * 0.19, h * 0.18, h * 0.13, h * 0.1, 0xe6cfa8); g.put({ pillow: 1 }, 0, h * 0.68, h * 0.235, h * 0.05, h * 0.04, h * 0.03, INK); for (const e of [-1, 1]) { g.put({ pillow: 1 }, e * h * 0.16, h * 0.88, 0, h * 0.13, h * 0.13, h * 0.08, col); g.put({ pillow: 1 }, e * h * 0.25, h * 0.38, h * 0.1, h * 0.14, h * 0.28, h * 0.15, shade(col, 0.94)); g.put({ pillow: 1 }, e * h * 0.15, h * 0.08, h * 0.24, h * 0.17, h * 0.16, h * 0.34, shade(col, 0.94)); g.put({ pillow: 1 }, e * h * 0.08, h * 0.75, h * 0.185, h * 0.035, h * 0.035, h * 0.02, INK); } }
  function toys(f, s) { bear(f, -0.2, 0, 0, 0.3, pick([0xa87a4a, 0x8a6a52, 0xc9a978], H(s, 1, 0x5E4))); f.put({ pillow: 1 }, 0.05, 0.085, 0.02, 0.17, 0.17, 0.17, 0xc8483a); [[0.24, 0.04, 0xd9a83a], [0.31, 0.04, 0x3f7fb0], [0.275, 0.11, 0x5f9a5a]].forEach(function (q, i) { f.put({ round: 0.005 }, q[0], q[1] - 0.005, 0, 0.066, 0.066, 0.066, q[2], { turn: i * 0.4 }); }); }
  // an open box of them on the floor
  function toyBox(f, s) { const M = { mat: "grain" }, c = 0xc9a678; f(0, 0.02, 0, 0.6, 0.03, 0.38, c, M); for (const e of [-1, 1]) { f(0, 0.17, e * 0.19, 0.6, 0.3, 0.016, c, M); f(e * 0.3, 0.17, 0, 0.016, 0.3, 0.38, c, M); } bear(f, -0.13, 0.16, 0, 0.32, 0x9c7248); f.put({ pillow: 1 }, 0.12, 0.27, 0.05, 0.2, 0.2, 0.2, 0x3f7fb0); f.put({ round: 0.01 }, 0.17, 0.27, -0.1, 0.14, 0.14, 0.05, 0xd9a83a, { turn: 0.6 }); f(0, 0.2, 0, 0.55, 0.1, 0.33, 0x6f5a48, { faces: 4 }); [[0.42, 0.24, 0xc8483a], [0.36, -0.16, 0x5f9a5a], [0.5, 0.08, 0xe0b04a]].forEach(function (q, i) { f.put({ round: 0.005 }, q[0], 0.033, q[1], 0.066, 0.066, 0.066, q[2], { turn: i + s }); }); f.solid(-0.3, 0.3, -0.19, 0.19, 0.32); }

  CBZ.fitoutProps = Object.assign(CBZ.fitoutProps || {}, {
    pen: pen, penAt: penAt, wall: wall, slab: slab, run: run, casing: casing, windowTrim: windowTrim, curtains: curtains, blind: blind,
    picture: picture, print: print, mirror: mirror, rug: rug, DECOR: DN, front: front, pull: pull, cutTop: cutTop, bowlForm: bowlForm, tap: tap, things: T,
    fitting: fitting, chandelier: chandelier, rose: rose, sconce: sconce, kitchen: kitchen, wc: wc, paper: paper, basin: basin, mirrorCab: mirrorCab, barLight: barLight, tub: tub, riser: riser, shower: shower, towelRail: towelRail,
    radiator: radiator, vent: vent, fireplace: fireplace, toilet: toilet, vanity: vanity, nightstand: nightstand, tableLamp: tableLamp, drawTV: drawTV, drawLaptop: drawLaptop, frameArt: frameArt, coat: coat, garment: garment, shoes: shoes, hookRail: hookRail, peg: peg,
    islandUnit: islandUnit, ottoman: ottoman, washer: washer, rack: rack, bin: bin, wallClock: wallClock, longClock: longClock, coatStand: coatStand, hallTable: hallTable, laid: laid, dresser: dresser, luggageRack: luggageRack, bear: bear, toys: toys, toyBox: toyBox,
    shell: shell, panes: panes, lining: lining, leaf: leaf, face: face, mat: mat, hallWall: hallWall, open: open, HALLS: HALLS, shadeHex: shade, mixHex: mix, POSY: POSY, GLAZE: GLAZE,
  });
})();

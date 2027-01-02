/* ============================================================
   city/forms.js: THE SHAPES A HOUSEHOLD THING IS MADE OF (CBZ.forms).

   A cushion, a turned leg, a tap, a toilet pan and a curtain are none of them
   boxes. This file makes them, as plain corner lists that are cached by size
   and either MERGED into a fitted floor's one mesh (city/fitout.js, emit) or
   handed out as a BufferGeometry to a host that draws meshes (geo).

   A form G = { pos, nor, idx, ao?, x0..z1, cx, cy, cz } in metres, y up,
   its front toward +z. `ao` is the form's own shade (the valley of a fold,
   the foot of a cushion), multiplied into the paint where it is merged.

     loft(key, rings, o)     rings [y, w, d, { x, z, e, sharp }] up an axis;
                             e = 2 an ellipse, 5 a rounded square, 9 a square;
                             a ring of width 0 closes it. o.axis "y" "x" "z"
     tube(key, points, r, o) a bar bent through points: a tap, a rail, a hoop
     sheet(key, nu, nv, fn)  a cloth: fn(u, v) -> [x, y, z, ao]
     shape(spec, w, h, d)    a form that FILLS that box (see SHAPES below)
     emit(bucket, G, ...)    into a merge bucket, turned and painted
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.forms) return;
  const PHONE = CBZ.deviceClass === "phone", LOW = PHONE || !!CBZ.isMobileDevice;
  const SEG = PHONE ? 8 : LOW ? 10 : 14;
  // what an eye two metres off cannot tell, in metres: a ring, a side or a bend that moves an outline by less is not made
  const SEEN = PHONE ? 0.01 : LOW ? 0.005 : 0.003;
  // the sides a round thing of that radius needs
  function around(want, r, tol) { return Math.max(PHONE ? 5 : 6, Math.min(want, r > tol ? Math.ceil(3.1416 / Math.acos(1 - Math.min(0.9, tol / r))) : 3)); }
  /* only the points of a line of vectors that bend it by more than tol (its ends always). far(p, a, b): how far p lies off a..b */
  function spare(L, far, tol) {
    if (L.length < 3) return L;
    const keep = new Uint8Array(L.length), Q = [[0, L.length - 1]]; keep[0] = keep[L.length - 1] = 1;
    while (Q.length) {
      const q = Q.pop(); let at = -1, w = tol;
      for (let i = q[0] + 1; i < q[1]; i++) { const e = far(L[i], L[q[0]], L[q[1]]); if (e > w) { w = e; at = i; } }
      if (at > 0) { keep[at] = 1; Q.push([q[0], at], [at, q[1]]); }
    }
    return L.filter(function (v, i) { return keep[i]; });
  }
  // a ring off the cone between two others: its width, its place, its squareness, its shade
  function ringOff(R, A, B) {
    const a = A[3] || 0, b = B[3] || 0, r = R[3] || 0, dy = B[0] - A[0], dw = (B[1] - A[1]) / 2, dd = (B[2] - A[2]) / 2, L = dy * dy + dw * dw + dd * dd || 1e-9;
    const t = Math.max(0, Math.min(1, ((R[0] - A[0]) * dy + (R[1] - A[1]) / 2 * dw + (R[2] - A[2]) / 2 * dd) / L)), mix = function (p, q) { return p + (q - p) * t; };
    const h = Math.max(R[1], R[2]) / 2, k = function (q) { return Math.pow(0.7071, 2 / (q.e || 2)); };
    return Math.max(Math.hypot(R[0] - mix(A[0], B[0]), (R[1] - mix(A[1], B[1])) / 2), Math.hypot(R[0] - mix(A[0], B[0]), (R[2] - mix(A[2], B[2])) / 2),
      Math.abs((r.x || 0) - mix(a.x || 0, b.x || 0)), Math.abs((r.z || 0) - mix(a.z || 0, b.z || 0)),
      r.e || a.e || b.e ? Math.abs(k(r) - mix(k(a), k(b))) * h : 0, Math.abs((r.rr || 0) - mix(a.rr || 0, b.rr || 0)) * 0.3, Math.abs((r.ao == null ? 1 : r.ao) - mix(a.ao == null ? 1 : a.ao, b.ao == null ? 1 : b.ao)) * 0.02);
  }
  const CACHE = new Map();
  const mm = function (v) { return Math.round(v * 1000); };

  function seal(key, pos, nor, idx, ao) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i] < x0) x0 = pos[i]; if (pos[i] > x1) x1 = pos[i];
      if (pos[i + 1] < y0) y0 = pos[i + 1]; if (pos[i + 1] > y1) y1 = pos[i + 1];
      if (pos[i + 2] < z0) z0 = pos[i + 2]; if (pos[i + 2] > z1) z1 = pos[i + 2];
    }
    const G = { key: key, pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx), ao: ao ? new Float32Array(ao) : null,
      x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: (z0 + z1) / 2 };
    if (key) CACHE.set(key, G);
    return G;
  }
  // several forms in one, each moved: parts [G, x, y, z, yaw]
  function join(key, parts) {
    const had = key && CACHE.get(key); if (had) return had;
    if (typeof parts === "function") parts = parts();
    const pos = [], nor = [], idx = [], ao = []; let any = false;
    for (const q of parts) {
      const G = q[0], X = q[1] || 0, Y = q[2] || 0, Z = q[3] || 0, c = Math.cos(q[4] || 0), s = Math.sin(q[4] || 0), b = pos.length / 3;
      for (let i = 0; i < G.pos.length; i += 3) {
        pos.push(X + G.pos[i] * c + G.pos[i + 2] * s, Y + G.pos[i + 1], Z - G.pos[i] * s + G.pos[i + 2] * c);
        nor.push(G.nor[i] * c + G.nor[i + 2] * s, G.nor[i + 1], -G.nor[i] * s + G.nor[i + 2] * c);
        ao.push(G.ao ? G.ao[i / 3] : 1); if (G.ao) any = true;
      }
      for (let i = 0; i < G.idx.length; i++) idx.push(b + G.idx[i]);
    }
    return seal(key, pos, nor, idx, any ? ao : null);
  }

  // ---- LOFT ------------------------------------------------------------------
  function loft(key, rings, o) {
    const had = key && CACHE.get(key); if (had) return had;
    if (typeof rings === "function") rings = rings();
    o = o || {};
    const E0 = o.e || 2, turn = o.turn || 0, tol = o.tol || (o.fine ? SEEN / 3 : SEEN);
    let n = Math.max(3, o.seg || SEG), big = 0, sq = E0; for (const R of rings) { big = Math.max(big, R[1], R[2]); if (R[3] && (R[3].e || R[3].rr != null)) sq = Math.max(sq, R[3].rr != null ? 9 : R[3].e); }
    if (sq < 3) n = around(n, big / 2, tol);
    const pos = [], nor = [], idx = [], ao = [], per = n >> 2;
    // (rr: a rectangle with its corners turned at that radius, n / 4 points to a corner; else a power of an ellipse)
    const pt = function (R, a) {
      const q = R[3] || 0;
      if (q.rr != null) {
        const i = Math.round((a - turn) / 6.283185 * n), k = ((i % n) + n) % n, C = (Math.floor(k / per) + (per > 1 ? k % per / (per - 1) : 0.5)) * 1.5708, r = Math.min(q.rr, R[1] / 2, R[2] / 2), m = (Math.floor(k / per) + 0.5) * 1.5708, d = (a - turn - i / n * 6.283185) * Math.max(R[1], R[2]) / 2;
        return [Math.sign(Math.cos(m)) * (R[1] / 2 - r) + Math.cos(C) * r - Math.sin(C) * d, R[0], Math.sign(Math.sin(m)) * (R[2] / 2 - r) + Math.sin(C) * r + Math.cos(C) * d];
      }
      const e = 2 / (q.e || E0), c = Math.cos(a), s = Math.sin(a);
      return [(q.x || 0) + R[1] / 2 * Math.sign(c) * Math.pow(Math.abs(c), e), R[0], (q.z || 0) + R[2] / 2 * Math.sign(s) * Math.pow(Math.abs(s), e)];
    };
    const secs = []; let cur = [];
    rings.forEach(function (R, i) {
      cur.push(R);
      if (R[3] && R[3].sharp && i > 0 && i < rings.length - 1) { secs.push(cur); cur = [R]; }
    });
    secs.push(cur);
    for (const S0 of secs) {
      if (S0.length < 2) continue;
      const S = spare(S0, ringOff, tol);
      const base = pos.length / 3, m = S.length;
      for (let i = 0; i < m; i++) {
        const R = S[i], tip = R[1] < 1e-5 && R[2] < 1e-5;
        // a tip has no way round of its own: it borrows its neighbour's
        const A = tip ? (S[i + 1] || S[i - 1]) : R, lo = S[Math.max(0, i - 1)], hi = S[Math.min(m - 1, i + 1)];
        for (let j = 0; j < n; j++) {
          const a = turn + j / n * 6.283185, p = pt(R, a), q0 = pt(A, a - 0.04), q1 = pt(A, a + 0.04), l = pt(lo, a), h = pt(hi, a);
          const tx = q1[0] - q0[0], tz = q1[2] - q0[2], ux = h[0] - l[0], uy = h[1] - l[1], uz = h[2] - l[2];
          let nx = uy * tz, ny = uz * tx - ux * tz, nz = -uy * tx; const L = Math.hypot(nx, ny, nz) || 1;
          if (tip && m > 2) { nx = 0; nz = 0; ny = i ? L : -L; }      // (rings run up the outside and down the inside: they close upward, and open downward)
          pos.push(p[0], p[1], p[2]); nor.push(nx / L, ny / L, nz / L); ao.push(R[3] && R[3].ao != null ? R[3].ao : 1);
        }
      }
      for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n, a = base + i * n + j, b = base + (i + 1) * n + j, c = base + (i + 1) * n + j1, d = base + i * n + j1;
        if (S[i + 1][1] > 1e-5 || S[i + 1][2] > 1e-5) idx.push(a, b, c); else idx.push(a, b, d);
        if ((S[i][1] > 1e-5 || S[i][2] > 1e-5) && (S[i + 1][1] > 1e-5 || S[i + 1][2] > 1e-5)) idx.push(a, c, d);
      }
    }
    if (o.axis === "x" || o.axis === "z") for (const A of [pos, nor]) for (let i = 0; i < A.length; i += 3) {
      const x = A[i], y = A[i + 1], z = A[i + 2];
      if (o.axis === "x") { A[i] = y; A[i + 1] = z; A[i + 2] = x; } else { A[i] = z; A[i + 1] = x; A[i + 2] = y; }
    }
    return seal(key, pos, nor, idx, ao.some(function (v) { return v !== 1; }) ? ao : null);
  }
  const SH = { sharp: 1 };

  // ---- TUBE ------------------------------------------------------------------
  function tube(key, P, r, o) {
    const had = key && CACHE.get(key); if (had) return had;
    if (typeof P === "function") P = P();
    o = o || {};
    const rad = P.reduce(function (a, p) { return Math.max(a, p[3] || r); }, 0), n = Math.max(rad < 0.008 && LOW ? 3 : LOW ? 4 : rad < 0.005 ? 4 : 5, Math.min(o.seg || (LOW ? 5 : 8), around(o.seg || 12, rad, SEEN)));
    P = spare(P, function (p, a, b) {
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / (x * x + y * y + z * z || 1e-9)));
      return Math.max(Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t, p[2] - a[2] - z * t), Math.abs((p[3] || r) - (a[3] || r) - ((b[3] || r) - (a[3] || r)) * t));
    }, LOW ? 0.005 : 0.0018);
    const m = P.length, pos = [], nor = [], idx = [];
    let ex = 0, ey = 0, ez = 0;
    for (let i = 0; i < m; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
      if (!i) { if (Math.abs(ty) < 0.9) { ex = 0; ey = 1; ez = 0; } else { ex = 1; ey = 0; ez = 0; } }
      const k = ex * tx + ey * ty + ez * tz; ex -= k * tx; ey -= k * ty; ez -= k * tz; const e = Math.hypot(ex, ey, ez) || 1; ex /= e; ey /= e; ez /= e;
      const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex, R = P[i][3] || r;
      for (let j = 0; j < n; j++) {
        const w = j / n * 6.283185, c = Math.cos(w), s = Math.sin(w), nx = ex * c + fx * s, ny = ey * c + fy * s, nz = ez * c + fz * s;
        pos.push(P[i][0] + nx * R, P[i][1] + ny * R, P[i][2] + nz * R); nor.push(nx, ny, nz);
      }
      if (!o.open && (i === 0 || i === m - 1)) {              // the ends, closed flat
        const sg = i ? 1 : -1, b0 = pos.length / 3; pos.push(P[i][0], P[i][1], P[i][2]); nor.push(tx * sg, ty * sg, tz * sg);
        for (let j = 0; j < n; j++) { const q = (b0 - n + j) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); nor.push(tx * sg, ty * sg, tz * sg); }
        for (let j = 0; j < n; j++) { const u = b0 + 1 + j, v = b0 + 1 + (j + 1) % n; if (sg > 0) idx.push(b0, u, v); else idx.push(b0, v, u); }
        P[i]._b = b0 - n;
      } else P[i]._b = pos.length / 3 - n;
    }
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) {
      const a = P[i]._b + j, d = P[i]._b + (j + 1) % n, b = P[i + 1]._b + j, c = P[i + 1]._b + (j + 1) % n;
      idx.push(a, d, c, a, c, b);
    }
    return seal(key, pos, nor, idx, null);
  }
  // the points of a bend: from a, round the corner b at radius r, to c
  function bend(a, b, c, r, k) {
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], U = Math.hypot(u[0], u[1], u[2]), V = Math.hypot(v[0], v[1], v[2]), out = [];
    k = k || 4;
    for (let i = 0; i <= k; i++) {
      const t = i / k, s = 1 - t, A = [b[0] + u[0] / U * r, b[1] + u[1] / U * r, b[2] + u[2] / U * r], C = [b[0] + v[0] / V * r, b[1] + v[1] / V * r, b[2] + v[2] / V * r];
      out.push([s * s * A[0] + 2 * s * t * b[0] + t * t * C[0], s * s * A[1] + 2 * s * t * b[1] + t * t * C[1], s * s * A[2] + 2 * s * t * b[2] + t * t * C[2]]);
    }
    return out;
  }

  // ---- SHEET: a cloth, its corners' normals taken from its own faces ------------
  function sheet(key, nu, nv, fn, o) {
    const had = key && CACHE.get(key); if (had) return had;
    o = o || {};
    const pos = [], ao = [], idx = [], nor = new Float32Array((nu + 1) * (nv + 1) * 3);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv, i, j); pos.push(p[0], p[1], p[2]); ao.push(p[3] == null ? 1 : p[3]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
    }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    let N = Array.from(nor);
    if (o.two) {                                        // seen from behind as well
      const n0 = pos.length / 3, m = idx.length;
      for (let i = 0; i < n0; i++) { pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(-N[i * 3], -N[i * 3 + 1], -N[i * 3 + 2]); ao.push(ao[i]); }
      for (let t = 0; t < m; t += 3) idx.push(n0 + idx[t], n0 + idx[t + 2], n0 + idx[t + 1]);
    }
    return seal(key, pos, N, idx, ao);
  }
  /* A HUNG CURTAIN filling w x h x d: folds that are gathered tight at the
     heading and open toward the hem. o.tie: drawn in at that height (0..1)
     toward the side o.side (-1 | 1) */
  function pleat(w, h, d, o) {
    o = o || {};
    const n = Math.max(3, Math.round(Math.min(o.folds || 1e9, w / (LOW ? (w > 1.5 ? 0.2 : 0.12) : 0.085)))), k = "pl" + [mm(w), mm(h), mm(d), n, o.tie || 0, o.side || 0, o.v || 0].join("|"), per = LOW ? 2 : 4, T = o.tie || 0, V = !T ? [0, 1] : LOW ? [0, T, 1] : [0, T * 0.6, T, T + (1 - T) * 0.35, 1], side = o.side || 1, v0 = o.v || 0;
    return sheet(k, n * per, V.length - 1, function (u, v0_, i, j) {
      const t = V[j], y = h * t, ph = LOW ? (i + 0.5) * 3.14159 : u * n * 6.283185 + Math.sin(u * 17 + v0) * 0.5;      // (few points: one on each fold's top, one in each valley)
      const flare = 0.55 + 0.45 * (1 - t), wave = Math.sin(ph);
      let x = (u - 0.5) * w * (o.tie ? 1 : 0.94 + 0.06 * (1 - t)), amp = d / 2 * flare;
      if (T) { const q = Math.max(0, 1 - Math.abs(t - T) / (t > T ? 1 - T : T * 0.8)), s = q * q * (3 - 2 * q) * 0.72; x += (side * w / 2 - x) * s; amp *= 1 - s * 0.35; }
      return [x, y - h / 2, wave * amp, 0.76 + 0.24 * (0.5 + 0.5 * wave)];
    }, { two: LOW ? o.two === true : o.two !== false });      // (on a small screen its back, to the window, is not made)
  }

  // ---- SHAPES: forms that fill the box they are asked for ------------------------
  /* { round: b }          a box with its edges eased by b
     { cyl: t }            round and upright; t = its top over its foot
     { soft: b, crown: c } a cushion: edges turned over at b, its broad faces
                           swelling by c (0.25 of its thickness when not said)
     { pillow: 1 }         a pillow: thin at the seam all round
     { lathe: name }       turned: LATHE below, a profile of [up, half width]
     { form: G }           somebody's own form */
  function roundBox(w, h, d, b) {
    const hx = w / 2, hy = h / 2, hz = d / 2;
    b = Math.max(0, Math.min(b, hx * 0.98, hy * 0.98, hz * 0.98));
    const pos = [], nrm = [], idx = [];
    for (let c = 0; c < 8; c++) {
      const sx = c & 1 ? 1 : -1, sy = c & 2 ? 1 : -1, sz = c & 4 ? 1 : -1;
      pos.push(sx * hx, sy * (hy - b), sz * (hz - b)); nrm.push(sx, 0, 0);
      pos.push(sx * (hx - b), sy * hy, sz * (hz - b)); nrm.push(0, sy, 0);
      pos.push(sx * (hx - b), sy * (hy - b), sz * hz); nrm.push(0, 0, sz);
    }
    const V = function (sx, sy, sz, ax) { return (((sx > 0) | 0) + ((sy > 0) | 0) * 2 + ((sz > 0) | 0) * 4) * 3 + ax; };
    // (convex and centred: a face's normal points the way its middle lies)
    const tri = function (a, bb, c) {
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
      const ux = pos[bb * 3] - ax, uy = pos[bb * 3 + 1] - ay, uz = pos[bb * 3 + 2] - az, vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const cx = ax + pos[bb * 3] + pos[c * 3], cy = ay + pos[bb * 3 + 1] + pos[c * 3 + 1], cz = az + pos[bb * 3 + 2] + pos[c * 3 + 2];
      if (nx * cx + ny * cy + nz * cz < 0) idx.push(a, c, bb); else idx.push(a, bb, c);
    };
    const quad = function (a, bb, c, dd) { tri(a, bb, c); tri(a, c, dd); }, S = [-1, 1];
    for (const s of S) {
      quad(V(s, -1, -1, 0), V(s, 1, -1, 0), V(s, 1, 1, 0), V(s, -1, 1, 0));
      quad(V(-1, s, -1, 1), V(1, s, -1, 1), V(1, s, 1, 1), V(-1, s, 1, 1));
      quad(V(-1, -1, s, 2), V(1, -1, s, 2), V(1, 1, s, 2), V(-1, 1, s, 2));
    }
    if (b > 1e-5) {
      for (const s of S) for (const t of S) {
        quad(V(s, t, -1, 0), V(s, t, -1, 1), V(s, t, 1, 1), V(s, t, 1, 0));
        quad(V(s, -1, t, 0), V(s, -1, t, 2), V(s, 1, t, 2), V(s, 1, t, 0));
        quad(V(-1, s, t, 1), V(-1, s, t, 2), V(1, s, t, 2), V(1, s, t, 1));
      }
      for (let c = 0; c < 8; c++) tri(c * 3, c * 3 + 1, c * 3 + 2);
    }
    return [pos, nrm, idx];
  }
  const LATHE = {
    // furniture legs, foot to head
    leg: [[0, 0.42], [0.03, 0.5], [0.07, 0.62], [0.1, 0.45], [0.13, 0.5], [0.45, 0.86], [0.66, 0.98], [0.7, 0.7], [0.72, 0.62], [0.75, 0.92], [0.78, 0.62, 1], [0.78, 1], [1, 1]],
    taper: [[0, 0.52], [0.02, 0.58], [1, 1]],
    bun: [[0, 0.5], [0.12, 0.78], [0.45, 1], [0.78, 0.82], [0.85, 0.6], [1, 0.62]],
    // a stair's baluster, between its square ends
    balus: [[0, 0.52], [0.06, 0.54], [0.21, 1], [0.37, 0.72], [0.55, 0.38], [0.6, 0.7], [0.65, 0.42], [0.93, 0.48], [1, 0.72]],
    // a vase, an urn, a ginger-jar lamp, a bottle, a glass, a bowl, a candle stick, a finial, a mug, a bell shade
    vase: [[0, 0.42, 1], [0.03, 0.5], [0.3, 0.86], [0.52, 1], [0.72, 0.82], [0.86, 0.42], [0.92, 0.4], [1, 0.56, 1], [0.97, 0.4], [0.7, 0.3], [0.7, 0]],
    jar: [[0, 0.5, 1], [0.05, 0.6], [0.35, 0.92], [0.6, 1], [0.82, 0.78], [0.92, 0.4], [1, 0.36]],
    bottle: [[0, 0.92, 1], [0.02, 1], [0.58, 1], [0.7, 0.78], [0.78, 0.4], [0.94, 0.34], [0.95, 0.42], [1, 0.42, 1], [1, 0]],
    bowl: [[0, 0.4, 1], [0.08, 0.42], [0.2, 0.6], [0.55, 0.86], [1, 1, 1], [0.92, 0.93], [0.5, 0.72], [0.25, 0.4], [0.2, 0]],
    plate: [[0, 0.52, 1], [1, 1, 1], [0.8, 0.95], [0.35, 0.62], [0.35, 0]],
    dish: [[0, 0.55, 1], [1, 1, 1], [0.45, 0]],
    stick: [[0, 1], [0.06, 0.96], [0.1, 0.5], [0.16, 0.28], [0.4, 0.34], [0.5, 0.5], [0.58, 0.28], [0.86, 0.26], [0.9, 0.6], [1, 0.62, 1], [1, 0]],
    finial: [[0, 0.4], [0.18, 0.55], [0.25, 0.4], [0.5, 1], [0.75, 0.8], [0.92, 0.3], [1, 0]],
    mug: [[0, 0.86, 1], [0.04, 0.95], [0.9, 1], [1, 1, 1], [0.98, 0.88], [0.2, 0.84], [0.18, 0]],
    shade: [[0, 1, 1], [1, 0.62, 1], [0.985, 0.6], [0.015, 0.975]],
    drum: [[0, 1, 1], [1, 0.9, 1], [0.985, 0.88], [0.015, 0.975]],
    bell: [[0, 1, 1], [0.12, 0.86], [0.4, 0.66], [0.75, 0.5], [1, 0.44, 1], [0.985, 0.42], [0.4, 0.63], [0.02, 0.97]],
    pot: [[0, 0.72, 1], [0.02, 0.76], [0.84, 0.95], [0.86, 1], [1, 1, 1], [0.99, 0.9], [0.88, 0.88, 1], [0.88, 0]],
    knob: [[0, 0.5], [0.3, 0.42], [0.5, 0.85], [0.75, 1], [0.95, 0.7], [1, 0]],
    // a ball; an acorn on its neck (the top of a stair's post)
    orb: [[0, 0], [0.07, 0.51], [0.2, 0.8], [0.35, 0.954], [0.5, 1], [0.65, 0.954], [0.8, 0.8], [0.93, 0.51], [1, 0]],
    acorn: [[0, 0.62, 1], [0.05, 0.62], [0.08, 0.4], [0.16, 0.36], [0.22, 0.5], [0.28, 0.82], [0.38, 0.98], [0.5, 1], [0.62, 0.96], [0.74, 0.83], [0.85, 0.62], [0.94, 0.36], [0.985, 0.15], [1, 0]],
    barrel: [[0, 0.8, 1], [0.2, 0.93], [0.5, 1], [0.8, 0.93], [1, 0.8, 1], [1, 0]],
    // a lamp's weighted foot, a turned stool seat, a round upholstered one, a bedpost between its square ends
    disc: [[0, 1, 1], [0.45, 1], [0.8, 0.82], [1, 0.2], [1, 0]],
    seat: [[0, 0, 1], [0, 0.86, 1], [0.35, 1], [0.75, 1], [1, 0.9], [0.9, 0.4], [0.86, 0]],
    cushion: [[0, 0, 1], [0, 0.92, 1], [0.12, 0.98], [0.55, 1], [0.8, 0.95], [0.94, 0.8], [1, 0.4], [1, 0]],
    post: [[0, 0.7], [0.02, 1], [0.05, 0.75], [0.08, 0.5], [0.13, 0.95], [0.2, 1], [0.27, 0.6], [0.29, 0.8], [0.31, 0.6], [0.6, 0.66], [0.9, 0.5], [0.94, 0.75], [0.97, 0.5], [1, 0.6]],
    dome: [[0, 0], [0.18, 0.55], [0.45, 0.85], [0.8, 0.98], [1, 1]],
    col: [[0, 1, 1], [0.03, 1, 1], [0.03, 0.9], [0.055, 0.94], [0.075, 0.82], [0.1, 0.78], [0.5, 0.77], [0.9, 0.68], [0.92, 0.76], [0.94, 0.72], [0.965, 0.9, 1], [0.965, 1, 1], [1, 1]],
  };
  const EDGE = PHONE ? 0.0119 : LOW ? 0.0079 : 0.0048;
  // no more sides on a round thing than its size can show
  function sides(want, dia) { return around(want || (dia < 0.06 ? 7 : SEG), dia / 2, SEEN); }
  const PUFF = [[[-1, 0], [-0.6, 0.76], [0.1, 1], [0.7, 0.72], [1, 0]], [[-1, 0], [-0.8, 0.62], [-0.3, 0.95], [0, 1], [0.3, 0.95], [0.8, 0.62], [1, 0]], [[-1, 0], [-0.93, 0.42], [-0.72, 0.7], [-0.4, 0.9], [-0.14, 0.985], [0, 1], [0.14, 0.985], [0.4, 0.9], [0.72, 0.7], [0.93, 0.42], [1, 0]]];
  function shape(s, w, h, d) {
    if (!s || !(w > 0 && h > 0 && d > 0)) return null;
    if (s.form) return s.form;
    const at = "|" + mm(w) + "|" + mm(h) + "|" + mm(d);
    if (s.soft != null || s.pillow) {
      // which way it is thin: a seat lies, a back stands
      const ax = h <= w && h <= d ? "y" : d <= w ? "z" : "x", T = ax === "y" ? h : ax === "z" ? d : w;
      // (loft's own x and z on that axis)
      const A = ax === "y" ? w : ax === "z" ? h : d, Z = ax === "y" ? d : ax === "z" ? w : h, big = Math.max(A, Z), sg = LOW || big < 0.45 ? 8 : 12;
      const key = (s.pillow ? "pw" : "so" + mm(s.soft) + "c" + mm(s.crown == null ? -1 : s.crown)) + ax + at;
      return CACHE.get(key) || loft(key, function () {
        if (s.pillow) {
          return PUFF[big < 0.1 || PHONE ? 0 : LOW || big < 0.34 ? 1 : 2].map(function (q) { return [q[0] * T / 2, A * q[1], Z * q[1], { e: 3.2 + 2.6 * q[1], ao: ax === "y" && q[0] < 0 ? 0.72 : 1 }]; });
        }
        const c = s.crown == null ? T * 0.22 : Math.min(s.crown, T * 0.45), lo = ax === "y" ? c * 0.3 : c,        // (what lies has hardly any belly under it)
          b = Math.min(s.soft, (T - lo - c) / 2, A * 0.45, Z * 0.45), k = 3, R = [], rc = Math.min(b * 1.15 + 0.012, A * 0.3, Z * 0.3);
        const ring = function (y, inset, shade) { R.push([y, Math.max(0, A - 2 * inset), Math.max(0, Z - 2 * inset), { rr: Math.max(0.004, rc - inset), ao: shade }]); };
        ring(-T / 2, Math.max(A, Z), 0.6);
        const half = Math.min(A, Z) / 2, inn = b + (half - b) * 0.42;      // (inside the rounding, however small the piece)
        for (let i = 0; i <= k; i++) { const a = i / k * 1.5708; ring(-T / 2 + lo + b - b * Math.cos(a), b - b * Math.sin(a), 0.62 + 0.2 * i / k); }
        for (let i = 0; i <= k; i++) { const a = i / k * 1.5708; ring(T / 2 - c - b + b * Math.sin(a), b - b * Math.cos(a), 0.9 + 0.1 * i / k); }
        ring(T / 2 - c * 0.35, inn, 1);
        ring(T / 2, Math.max(A, Z), 1);
        return R;
      }, s.pillow ? { axis: ax, seg: LOW || big < 0.34 ? 8 : 12, turn: LOW || big < 0.34 ? 0.3927 : 0.2618 } : { axis: ax, seg: sg, tol: PHONE ? 0.016 : 0 });
    }
    if (s.lathe) {
      const n = s.fine ? s.seg : sides(s.seg, Math.max(w, d)), key = "la" + s.lathe + n + (s.fine ? "f" : "") + at, P = LATHE[s.lathe];
      return CACHE.get(key) || (P ? loft(key, P.map(function (q) { return [q[0] * h - h / 2, w * q[1], d * q[1], q[2] ? SH : null]; }), { seg: n, fine: s.fine }) : null);
    }
    if (s.cyl != null) {
      const t = Math.max(0.05, Math.min(1.8, +s.cyl)), n = sides(s.seg, Math.max(w, d)), key = "cy" + mm(t) + "s" + n + at, a = t >= 1 ? 1 : t, b = t >= 1 ? 1 / t : 1;
      return CACHE.get(key) || loft(key, [[-h / 2, 0, 0], [-h / 2, w * b, d * b, SH], [h / 2, w * a, d * a, SH], [h / 2, 0, 0]], { seg: n });
    }
    const e = +s.round > EDGE ? +s.round : 0, key = "rb" + mm(e) + at, had = CACHE.get(key); if (had) return had;      // (an edge finer than that is not seen: a plain box)
    const q = roundBox(w, h, d, e), G = seal(key, q[0], q[1], q[2], null); G.full = e * 0.7; return G;
  }

  // a form a quarter, a half or three quarters turned (for a host that cannot turn a mesh)
  function quarter(G, q) {
    q = ((q % 4) + 4) % 4; if (!q) return G;
    const T = G._q || (G._q = []); if (T[q]) return T[q];
    const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q], pos = new Float32Array(G.pos.length), nor = new Float32Array(G.pos.length);
    for (let i = 0; i < pos.length; i += 3) for (const A of [[G.pos, pos], [G.nor, nor]]) { const x = A[0][i], z = A[0][i + 2]; A[1][i] = x * c + z * s; A[1][i + 1] = A[0][i + 1]; A[1][i + 2] = -x * s + z * c; }
    const R = seal(null, pos, nor, G.idx, G.ao); R.key = G.key + "q" + q; if (G.col) R.col = G.col;
    return (T[q] = R);
  }
  // leaned (about its own x), turned and rolled, about its middle: a cushion against an arm
  function pose(G, rx, ry, rz) {
    const key = G.key ? G.key + "@" + [rx, ry, rz].map(function (v) { return Math.round((v || 0) * 200); }).join("_") : null, had = key && CACHE.get(key); if (had) return had;
    const T = [rx || 0, ry || 0, rz || 0], A = Math.cos(T[0]), B = Math.sin(T[0]), C = Math.cos(T[1]), D = Math.sin(T[1]), E = Math.cos(T[2]), H = Math.sin(T[2]);
    const pos = [], nor = [], q = [0, 0, 0];
    const go = function (x, y, z) { let t = y * A - z * B; z = y * B + z * A; y = t; t = x * E - y * H; y = x * H + y * E; x = t; q[0] = x * C + z * D; q[1] = y; q[2] = -x * D + z * C; };
    for (let i = 0; i < G.pos.length; i += 3) {
      go(G.pos[i] - G.cx, G.pos[i + 1] - G.cy, G.pos[i + 2] - G.cz); pos.push(q[0] + G.cx, q[1] + G.cy, q[2] + G.cz);
      go(G.nor[i], G.nor[i + 1], G.nor[i + 2]); nor.push(q[0], q[1], q[2]);
    }
    const R = seal(key, pos, nor, G.idx, G.ao); if (G.col) R.col = G.col; return R;
  }
  /* A PLANK BOWED across its width (a chair's top rail, a headboard): w x h x t,
     its middle `sag` behind its ends */
  function plank(w, h, t, sag) {
    const n = LOW ? 2 : 4;
    return loft("bow" + [mm(w), mm(h), mm(t), mm(sag)].join("|"), function () {
      const R = [[-w / 2, 0, 0, { x: 0 }]];
      for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; R.push([u * w / 2, t, h, { x: -sag * (1 - u * u), sharp: i === 0 || i === n }]); }
      R.push([w / 2, 0, 0, { x: 0 }]); return R;
    }, { axis: "x", e: 6, seg: LOW ? 4 : 8, turn: LOW ? 0.7854 : 0.3927 });
  }
  /* A CLOTH OVER A BED or a table: hw its half width, from z1 (the head) to z0
     (the foot), falling `side` over the sides and `foot` over the end; y = 0 is
     its top. over: it lies on another drape of the same hw, z0 and v, { z1, side } that one's, and follows its folds `lift` off it. */
  function drape(hw, z0, z1, side, foot, v, over) {
    const key = "dr" + [mm(hw), mm(z0), mm(z1), mm(side), mm(foot), v || 0, over ? mm(over.z1) + "_" + mm(over.lift) : 0].join("|"), had = CACHE.get(key); if (had) return had;
    const lift = over ? over.lift : 0, back = over ? over.z1 - z1 : 0, fs = over ? over.side : side;
    const mid = LOW ? [0] : [-0.5, 0, 0.5], S = [], V = [], len = z1 - z0;
    for (const q of [side, side * 0.55, 0.035]) S.push(-hw - q); S.push(-hw + 0.05); for (const q of mid) S.push(q * hw); S.push(hw - 0.05); for (const q of [0.035, side * 0.55, side]) S.push(hw + q);
    const nv = LOW ? 3 : over ? 4 : 7; for (let i = 0; i <= nv; i++) V.push(i / nv * (len - (foot ? 0.05 : 0))); if (foot) V.push(len + 0.035, len + foot * 0.55, len + foot);
    const seed = (v || 0) * 1.7;
    return sheet(key, S.length - 1, V.length - 1, function (u0, v0, i, j) {
      const s = S[i], t = V[j], sg = s < 0 ? -1 : 1, os = Math.max(0, Math.abs(s) - hw), of = Math.max(0, t - len), o = Math.max(os, of);
      const drop = o <= 0 ? 0 : o < 0.036 ? 0.018 : o, f = fs ? Math.min(1, o / Math.max(0.05, fs)) : 0;
      let x = sg * Math.min(Math.abs(s), hw), z = z1 - Math.min(t, len);
      // (its folds stand out from what is under it, never into it)
      if (os) x = sg * (hw + (0.022 + lift) * Math.min(1, os / 0.036) + 0.0085 * f * (1 + Math.sin(z * 15 + seed + sg)));
      if (of) z = z0 - (0.022 + lift) * Math.min(1, of / 0.036) - 0.0085 * f * (1 + Math.sin(x * 14 + seed));
      const puff = o ? 0 : 0.011 * Math.sin(s * 9 + seed) * Math.sin((t + back) * 7.3 + seed * 0.6) - 0.004;
      return [x, lift - drop + puff, z, 1 - 0.26 * f + (o ? 0 : puff * 5)];
    });
  }
  /* A SHELF OF BOOKS, len along x, stood on y = 0 with their backs to +z: each
     its own height and cloth (G.col). kind: 0 all sorts, 1 a set */
  const CLOTHS = [0x7b2f2a, 0x2f4a6b, 0x3d5a3a, 0xc9b98f, 0x5b3a5e, 0x2a2a2e, 0xa8672f, 0xd9d2c0, 0x8c8f94, 0x1f5a5e, 0xb8483a, 0xe6dfd0];
  function books(len, hmax, deep, seed, kind) {
    const L = Math.round(len * 20) / 20, key = "bk" + [mm(L), mm(hmax), mm(deep), seed, kind || 0].join("|"), had = CACHE.get(key); if (had) return had;
    let q = seed * 7919 + 13; const r = function () { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
    const pos = [], nor = [], idx = [], ao = [], col = [];
    const face = function (P, n, a) { const b = pos.length / 3; for (const p of P) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); ao.push(a); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const paint = function (c, k) { for (let i = 0; i < 4; i++) col.push(((c >> 16) & 255) / 255 * k, ((c >> 8) & 255) / 255 * k, (c & 255) / 255 * k); };
    const row = [];
    let x = -L / 2, set = kind ? CLOTHS[Math.floor(r() * 6)] : 0, left = 0;
    while (x < L / 2 - 0.02) {
      if (!kind && r() < 0.05) { x += 0.05 + r() * 0.09; continue; }
      if (left <= 0) { left = 2 + Math.floor(r() * 5); if (kind || r() < 0.35) set = CLOTHS[Math.floor(r() * CLOTHS.length)]; else set = 0; }
      left--;
      const w = Math.min(L / 2 - x, (LOW ? 0.026 : 0.018) + r() * (kind ? 0.012 : 0.034)), h = hmax * (kind ? 0.86 : 0.66 + r() * 0.3), d = deep * (0.78 + r() * 0.2), c = set || CLOTHS[Math.floor(r() * CLOTHS.length)], z = deep / 2 - 0.01 - r() * 0.018;
      row.push({ x: x, X: x + w - 0.0015, h: h, z: z, zb: z - d, c: c, band: r() < 0.5 ? 0.7 + r() * 0.12 : 0, gilt: r() < 0.6 }); x += w;
    }
    // (a side is made where it stands out over its neighbour, or by a gap)
    const bare = function (q, n, gap) { return !n || gap > 0.006 || q.h - n.h > 0.012 || !LOW && q.z - n.z > 0.006; };
    row.forEach(function (q, i) {
      const x = q.x, X = q.X, z = q.z, zb = q.zb, h = q.h, c = q.c, p = row[i - 1], n = row[i + 1];
      face([[x, 0, z], [X, 0, z], [X, h, z], [x, h, z]], [0, 0, 1], 1); paint(c, 1);
      face([[x, h, z], [X, h, z], [X, h, zb], [x, h, zb]], [0, 1, 0], 1); paint(0xe9e2d0, 0.9);
      if (bare(q, n, n ? n.x - X : 1)) { face([[X, 0, z], [X, 0, zb], [X, h, zb], [X, h, z]], [1, 0, 0], 0.8); paint(c, 0.8); }
      if (bare(q, p, p ? x - p.X : 1)) { face([[x, 0, zb], [x, 0, z], [x, h, z], [x, h, zb]], [-1, 0, 0], 0.8); paint(c, 0.8); }
      if (q.band && !LOW) { const y = h * q.band; face([[x, y, z + 0.001], [X, y, z + 0.001], [X, y + 0.012, z + 0.001], [x, y + 0.012, z + 0.001]], [0, 0, 1], 1); paint(q.gilt ? 0xc9a34a : 0xe9e2d0, 1); }
    });
    const G = seal(key, pos, nor, idx, ao); G.col = new Float32Array(col); return G;
  }
  // the other hand of a form (its left for its right)
  function flip(G) {
    if (G._flip) return G._flip;
    const pos = new Float32Array(G.pos), nor = new Float32Array(G.nor), idx = new Uint16Array(G.idx);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nor[i] = -nor[i]; }
    for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; }
    const R = seal(null, pos, nor, idx, G.ao); if (G.col) R.col = G.col; R._flip = G; return (G._flip = R);
  }
  /* A FRAMED FRONT, w x h, its back on z = 0 and its face at z = t, about its
     middle: a cupboard door, a run of panelling, a picture's frame.
     o.rail the frame's width (o.foot, o.top the bottom and top ones), o.mid the
     bars between fields, o.cols, o.rows (a number, or each row's share from the
     foot up), o.deep how far a field is sunk, o.bev the slope down to it,
     o.raise: the field stands up again in its middle; o.open: no field */
  function panel(w, h, t, o) {
    o = o || {};
    const rail = o.rail || 0.06, foot = o.foot || rail, top = o.top || rail, mid = o.mid || rail, C = o.cols || 1, R = typeof o.rows === "object" ? o.rows : new Array(o.rows || 1).fill(1), deep = o.deep || 0.009, bev = o.bev == null ? 0.006 : o.bev;
    const key = "pn" + [mm(w), mm(h), mm(t), mm(rail), mm(foot), mm(top), mm(mid), C, R.join("_"), mm(deep), mm(bev), o.raise ? 1 : 0, o.open ? 1 : 0].join("|"), had = CACHE.get(key); if (had) return had;
    const pos = [], nor = [], idx = [], ao = [];
    const quad = function (a, b, c, d, a0) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, k = pos.length / 3;
      for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(nx / l, ny / l, nz / l); ao.push(a0); }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    const flat = function (x0, x1, y0, y1, z, a) { if (x1 - x0 > 1e-5 && y1 - y0 > 1e-5) quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], a); };
    const slope = function (x0, x1, y0, y1, z0, X0, X1, Y0, Y1, z1, a) {
      quad([x0, y0, z0], [x1, y0, z0], [X1, Y0, z1], [X0, Y0, z1], a); quad([x1, y0, z0], [x1, y1, z0], [X1, Y1, z1], [X1, Y0, z1], a);
      quad([x1, y1, z0], [x0, y1, z0], [X0, Y1, z1], [X1, Y1, z1], a); quad([x0, y1, z0], [x0, y0, z0], [X0, Y0, z1], [X0, Y1, z1], a);
    };
    const X = w / 2, Y = h / 2, cw = (w - 2 * rail - (C - 1) * mid) / C, sum = R.reduce(function (a, b) { return a + b; }, 0), ch = h - foot - top - (R.length - 1) * mid;
    quad([-X, -Y, t], [-X, -Y, 0], [X, -Y, 0], [X, -Y, t], 0.8); quad([X, -Y, t], [X, -Y, 0], [X, Y, 0], [X, Y, t], 0.85); quad([X, Y, t], [X, Y, 0], [-X, Y, 0], [-X, Y, t], 1); quad([-X, Y, t], [-X, Y, 0], [-X, -Y, 0], [-X, -Y, t], 0.85);
    flat(-X, X, -Y, -Y + foot, t, 1); flat(-X, X, Y - top, Y, t, 1);
    let y = -Y + foot;
    R.forEach(function (q, j) {
      const hh = ch * q / sum, y1 = y + hh; if (j < R.length - 1) flat(-X, X, y1, y1 + mid, t, 1);
      for (let i = 0; i <= C; i++) { const a = i ? -X + rail + i * cw + (i - 1) * mid : -X, b = i === C ? X : i ? a + mid : -X + rail; flat(a, b, y, y1, t, 1); }
      for (let i = 0; i < C; i++) {
        const x0 = -X + rail + i * (cw + mid), x1 = x0 + cw, b = Math.min(bev, cw * 0.3, hh * 0.3);
        slope(x0, x1, y, y1, t, x0 + b, x1 - b, y + b, y1 - b, t - deep, 0.78);
        if (o.open) continue;
        const r = Math.min(0.035, cw * 0.18, hh * 0.18);
        if (!o.raise || r < 0.008) { flat(x0 + b, x1 - b, y + b, y1 - b, t - deep, 0.95); continue; }
        const e = b + r * 0.35; slope(x0 + b, x1 - b, y + b, y1 - b, t - deep, x0 + e, x1 - e, y + e, y1 - e, t - deep, 0.86);
        slope(x0 + e, x1 - e, y + e, y1 - e, t - deep, x0 + b + r, x1 - b - r, y + b + r, y1 - b - r, t - deep * 0.35, 0.96); flat(x0 + b + r, x1 - b - r, y + b + r, y1 - b - r, t - deep * 0.35, 1);
      }
      y = y1 + mid;
    });
    return seal(key, pos, nor, idx, ao);
  }
  // as a mesh's geometry, about its own middle; shared, never freed
  function geo(G) {
    if (G._geo) return G._geo;
    const T = window.THREE; if (!T) return null;
    const p = new Float32Array(G.pos.length);
    for (let i = 0; i < p.length; i += 3) { p[i] = G.pos[i] - G.cx; p[i + 1] = G.pos[i + 1] - G.cy; p[i + 2] = G.pos[i + 2] - G.cz; }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setAttribute("normal", new T.BufferAttribute(G.nor, 3)); g.setIndex(new T.BufferAttribute(G.idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true; g._furnShape = G.key || "form";
    return (G._geo = g);
  }

  /* INTO A MERGE BUCKET { pos, nor, col, uv, idx, tex }: the form's middle at
     (x, y, z), turned by yaw, painted c = [r, g, b]. A textured bucket is given
     real-size coordinates by the way each corner faces, the grain (v) along
     the form's longest side. */
  function emit(bk, G, x, y, z, yaw, c, sc, o) {
    const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0), P = G.pos, N = G.nor, A = G.ao, K = G.col, base = bk.pos.length / 3;
    const X = G.x1 - G.x0, Y = G.y1 - G.y0, Z = G.z1 - G.z0, L = o && o.grain || (Y >= X && Y >= Z ? "y" : X >= Z ? "x" : "z");
    const u0 = x * 0.73 + z * 1.31, v0 = y * 0.9 + x * 0.37;
    for (let i = 0; i < P.length; i += 3) {
      const px = P[i] - G.cx, py = P[i + 1] - G.cy, pz = P[i + 2] - G.cz, nx = N[i], ny = N[i + 1], nz = N[i + 2], a = A ? A[i / 3] : 1;
      bk.pos.push(x + px * cy + pz * sy, y + py, z - px * sy + pz * cy);
      bk.nor.push(nx * cy + nz * sy, ny, -nx * sy + nz * cy);
      if (K) bk.col.push(c[0] * a * K[i], c[1] * a * K[i + 1], c[2] * a * K[i + 2]); else bk.col.push(c[0] * a, c[1] * a, c[2] * a);
      if (bk.tex) {
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
        let u, v;
        if (ay >= ax && ay >= az) { if (L === "z") { u = px; v = pz; } else { u = pz; v = px; } }
        else if (ax >= az) { if (L === "z") { u = py; v = pz; } else { u = pz; v = py; } }
        else if (L === "x") { u = py; v = px; } else { u = px; v = py; }
        bk.uv.push((u + u0) / sc, (v + v0) / sc);
      }
    }
    for (let i = 0; i < G.idx.length; i++) bk.idx.push(base + G.idx[i]);
    if (G.full != null && bk.full && Math.min(X, Y, Z) > 0.007 && Math.abs(sy * cy) < 0.001) {      // (a square body: what lies on it or stands in it need not be drawn, city/fitout.js seenOnly)
      const t = Math.abs(sy) > 0.5, a = (t ? Z : X) / 2 - G.full, b = (t ? X : Z) / 2 - G.full; bk.full.push(x - a, x + a, y - Y / 2, y + Y / 2, z - b, z + b);
    }
  }

  /* A MOULDING run along a wall: its section `prof` as [off the wall, up]
     points, foot to head, from A to B (building-local [x, z]) with the room on
     the side (nx, nz). In lengths of `step`, so the light can fall along it. */
  function moulding(bk, prof, A, B, nx, nz, y, c, sc, step) {
    const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz); if (L < 0.01) return;
    prof = prof._few || (prof._few = spare(prof, function (p, a, b) { const x = b[0] - a[0], y = b[1] - a[1]; return Math.abs((p[0] - a[0]) * y - (p[1] - a[1]) * x) / (Math.hypot(x, y) || 1); }, SEEN * 1.3));
    const n = Math.max(1, Math.ceil(L / ((step || 1.2) * (LOW ? 2 : 1.6)))), flip = dx * nz - dz * nx < 0;
    let run = 0;
    for (let k = 0; k + 1 < prof.length; k++) {
      const p = prof[k], q = prof[k + 1], du = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(du, dv); if (l < 1e-6) continue;
      const no = dv / l, nu = -du / l, base = bk.pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n, X = A[0] + dx * t, Z = A[1] + dz * t;
        for (const r of [p, q]) { bk.pos.push(X + nx * r[0], y + r[1], Z + nz * r[0]); bk.nor.push(nx * no, nu, nz * no); bk.col.push(c[0], c[1], c[2]); if (bk.tex) bk.uv.push((run + (r === q ? l : 0)) / sc, L * t / sc); }
      }
      for (let i = 0; i < n; i++) { const a = base + i * 2; if (flip) bk.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else bk.idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
      run += l;
    }
  }
  // sections, in metres, foot to head
  const PROFILE = {
    // skirtings
    board: [[0.014, 0], [0.014, 0.068], [0.009, 0.074], [0, 0.074]],
    torus: [[0.018, 0], [0.018, 0.088], [0.017, 0.098], [0.012, 0.106], [0.01, 0.114], [0.004, 0.12], [0, 0.12]],
    ogee: [[0.026, 0], [0.026, 0.125], [0.023, 0.135], [0.02, 0.14], [0.019, 0.152], [0.014, 0.165], [0.008, 0.172], [0.007, 0.182], [0, 0.182]],
    // where wall and ceiling meet (up = below the ceiling)
    cove: [[0, -0.075], [0.006, -0.075], [0.008, -0.062], [0.018, -0.038], [0.036, -0.018], [0.06, -0.008], [0.075, -0.006], [0.075, 0]],
    crown: [[0, -0.15], [0.012, -0.15], [0.012, -0.132], [0.02, -0.122], [0.022, -0.105], [0.034, -0.075], [0.058, -0.052], [0.066, -0.05], [0.066, -0.036], [0.082, -0.03], [0.1, -0.014], [0.1, 0]],
    // a chair rail, a picture rail, a panel's frame (up from its foot)
    rail: [[0, 0], [0.01, 0.004], [0.022, 0.016], [0.026, 0.028], [0.022, 0.04], [0.012, 0.05], [0, 0.056]],
    bead: [[0, 0], [0.008, 0.003], [0.015, 0.012], [0.012, 0.022], [0.006, 0.028], [0, 0.03]],
  };

  // is this colour a wood's? (what is painted has no figure in it)
  function timber(c) { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return r > g && g >= b && (r - b) > r * 0.2 && (r - g) < r * 0.5; }

  CBZ.forms = { timber: timber, loft: loft, tube: tube, bend: bend, sheet: sheet, pleat: pleat, shape: shape, join: join, quarter: quarter, pose: pose, plank: plank, drape: drape, books: books, geo: geo, emit: emit, moulding: moulding, flip: flip, panel: panel,
    LATHE: LATHE, PROFILE: PROFILE, SEG: SEG, low: LOW, size: function () { return CACHE.size; } };
})();

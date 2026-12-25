/* WHAT IS LEFT OF A HOUSE. CBZ.ruinMesh(h) builds one, in metres, for one fallen building (city/demolition.js CBZ.ruins).

   It was one lump of coloured triangles, stretched over every plot alike: a rug. A house that has been hit is something else, and one
   knows it from a mile off by its edge: the corners stand, the middle is gone. So:

     the walls     what still stands of them, highest at the corners, broken off course by course, holes where the windows were.
                   Its own colour outside; plaster and soot inside
     the floors    slabs lying on each other at all angles, the iron standing out of where they broke
     the joists    snapped, some black
     the heap      bricks, lumps and dust, thousands of them painted, some hundreds real; steepest against the walls, and spilled out of
                   the gaps over the pavement

   h: { x, y, z, yaw, w, d (half the heap), h, bw, bd (half the house), st (storeys), fh, wall (THREE.Color), seed, stood 0..1 }
   Two draws; about nine thousand triangles, a third of that on a phone. Everything falls out of the seed: the same on every machine. */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const PHONE = CBZ.deviceClass === "phone", PI = Math.PI;
  let MATS = null;
  const rngOf = function (s) { s = (s | 0) || 1; return function () { s = (s + 0x6d2b79f5) | 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  function canvas(n) { const c = document.createElement("canvas"); c.width = c.height = n; return c; }
  /* the heap from close by: three metres of it. Dust first, then lumps from small to large, each with its lit side, its dark side and
     the shadow it throws; the picture goes on over its own edge */
  function heapPic() {
    const n = PHONE ? 256 : 512, c = canvas(n), x = c.getContext("2d"), R = rngOf(4711), k = n / 512; x.fillStyle = "#77736b"; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 5200; i++) { const v = 60 + R() * 130; x.fillStyle = "rgba(" + (v | 0) + "," + (v * 0.96 | 0) + "," + (v * 0.9 | 0) + ",.35)"; const s = (1 + R() * 3) * k; x.fillRect(R() * n, R() * n, s, s); }
    const lump = function (cx, cy, r, rgb, brick) {
      const m = brick ? 4 : 5 + (R() * 3 | 0), a0 = R() * 6.28, P = []; if (brick) for (const q of [[-1, -.5], [1, -.5], [1, .5], [-1, .5]]) { const u = q[0] * r + (R() - .5) * r * .3, v = q[1] * r + (R() - .5) * r * .2; P.push([u * Math.cos(a0) - v * Math.sin(a0), u * Math.sin(a0) + v * Math.cos(a0)]); }
      else for (let i = 0; i < m; i++) { const a = a0 + i / m * 6.28 + (R() - .5) * .5, q = r * (.65 + .5 * R()); P.push([Math.cos(a) * q, Math.sin(a) * q]); }
      const path = function (dx, dy, f) { x.beginPath(); P.forEach(function (p, i) { const X = cx + p[0] * f + dx, Y = cy + p[1] * f + dy; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.closePath(); };
      const col = function (f) { return "rgb(" + rgb.map(function (v) { return Math.min(255, v * f) | 0; }).join() + ")"; };
      path(r * .22, r * .3, 1.12); x.fillStyle = "rgba(14,12,10,.62)"; x.fill(); path(0, 0, 1); x.fillStyle = col(.62); x.fill(); path(-r * .1, -r * .16, .8); x.fillStyle = col(1.0); x.fill(); path(-r * .2, -r * .28, .4); x.fillStyle = col(1.16); x.fill();
    };
    const all = function (cx, cy, r, rgb, b) { const s = R; for (const dx of [0, -n, n]) for (const dy of [0, -n, n]) if (cx + dx > -r * 2 && cx + dx < n + r * 2 && cy + dy > -r * 2 && cy + dy < n + r * 2) lump(cx + dx, cy + dy, r, rgb, b); return s; };
    for (let i = 0; i < 1500; i++) {
      const t = i / 1500, r = (2.2 + t * t * 13 * (.5 + R())) * k, q = R(), v = 130 + R() * 80;
      all(R() * n, R() * n, r, q < .34 ? [v * .98, v * .66, v * .52] : q < .42 ? [v * .38, v * .36, v * .34] : q < .47 ? [v * .72, v * .56, v * .38] : [v, v * .97, v * .91], q < .34 || q > .9);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.name = "ruin heap"; return t;
  }
  // courses of bricks with the plaster half gone, neutral: the house gives it its colour
  function wallPic() {
    const n = 256, c = canvas(n), x = c.getContext("2d"), R = rngOf(99); x.fillStyle = "#8d8880"; x.fillRect(0, 0, n, n);
    for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const v = 176 + R() * 74; x.fillStyle = "rgb(" + [v, v * .97, v * .93].map(Math.round) + ")"; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); x.fillStyle = "rgba(0,0,0,.16)"; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 12, 30, 3); }
    for (let i = 0; i < 700; i++) { x.fillStyle = "rgba(" + (R() < .5 ? "20,17,14," : "240,232,218,") + (.04 + .14 * R()) + ")"; x.fillRect(R() * n, R() * n, 1 + R() * 7, 1 + R() * 5); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.name = "ruin wall"; return t;
  }
  function mats() {
    return MATS || (MATS = [new THREE.MeshLambertMaterial({ map: heapPic(), vertexColors: true, name: "ruin-rubble" }), new THREE.MeshLambertMaterial({ map: wallPic(), vertexColors: true, name: "ruin-parts" })]);
  }
  CBZ.ruinMats = mats;
  function sink() {
    const P = [], N = [], U = [], K = [];
    const tri = function (a, b, c, n, ua, ub, uc, k) {
      if (!n) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, l = Math.hypot(X, Y, Z) || 1; n = [X / l, Y / l, Z / l]; }
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i++) { N.push(n[0], n[1], n[2]); K.push(k[0], k[1], k[2]); } U.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };
    const quad = function (a, b, c, d, u0, v0, u1, v1, k) { tri(a, b, c, null, [u0, v0], [u1, v0], [u1, v1], k); tri(a, c, d, null, [u0, v0], [u1, v1], [u0, v1], k); };
    return { P: P, N: N, U: U, K: K, tri: tri, quad: quad, geo: function () { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); g.computeBoundingSphere(); return g; } };
  }
  // a prism of any outline, turned and set down: a slab, a joist, a bar
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
  function prism(S, L, t, x, y, z, rx, ry, rz, k, edge) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); const at = function (u, v, w) { _v.set(u, v, w).applyMatrix4(_m); return [_v.x, _v.y, _v.z]; }, n = L.length, T = L.map(function (q) { return at(q[0], t / 2, q[1]); }), B = L.map(function (q) { return at(q[0], -t / 2, q[1]); }), uv = function (q) { return [q[0] * .5, q[1] * .5]; };
    for (let i = 1; i + 1 < n; i++) { S.tri(T[0], T[i + 1], T[i], null, uv(L[0]), uv(L[i + 1]), uv(L[i]), k); S.tri(B[0], B[i], B[i + 1], null, uv(L[0]), uv(L[i]), uv(L[i + 1]), k.map(function (v) { return v * .7; })); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; S.quad(B[j], B[i], T[i], T[j], 0, 0, .5, .1, edge || k); }
    return at;
  }
  const bar = function (S, a, b, r, k) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1, h = Math.hypot(dx, dz) || 1e-6, sx = -dz / h * r, sz = dx / h * r, ux = -dx * dy / l / h * r, uy = h / l * r, uz = -dz * dy / l / h * r, C = [[sx + ux, uy, sz + uz], [ux - sx, uy, uz - sz], [-sx - ux, -uy, -sz - uz], [sx - ux, -uy, sz - uz]]; for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; S.quad([a[0] + p[0], a[1] + p[1], a[2] + p[2]], [a[0] + q[0], a[1] + q[1], a[2] + q[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], 0, 0, .1, .1, k); } };

  CBZ.ruinMesh = function (h) {
    const R = rngOf(h.seed), G = sink(), W = sink(), stood = h.stood == null ? 1 : h.stood, wall = [h.wall.r, h.wall.g, h.wall.b], mid = (wall[0] + wall[1] + wall[2]) / 3, ST = Math.max(1, h.st || 1), FH = Math.min(4, h.fh || 3.2);
    // the heap's own colour: the house ground to powder, more grey than house
    const dust = wall.map(function (v) { return (v * .42 + (.30 + mid * .42) * .58) * 1.28; }), O = [R() * 9, R() * 9, R() * 9, R() * 9];
    const wob = function (x, z) { return Math.sin(x * .71 + O[0]) * Math.cos(z * .63 + O[1]) * .5 + Math.sin(x * 1.7 + z * .9 + O[2]) * .27 + Math.sin(z * 2.3 - x * 1.1 + O[3]) * .23; };
    const PROF = CBZ.ruinProfile, hgt = function (x, z) { const u = x / h.w, v = z / h.d, q = PROF(u, v); if (q <= 0) return -.05; const near = Math.max(Math.abs(x) / h.bw, Math.abs(z) / h.bd); return h.h * q * (.80 + .36 * wob(x, z)) + (near > .72 && near < 1 ? .35 * (near - .72) / .28 * Math.min(1.6, h.h) : 0) - .03; };
    // ---- the heap: a net of half metres, lumpy
    const step = PHONE ? 1.3 : .8, nx = Math.max(8, Math.min(44, Math.ceil(h.w * 2 / step))), nz = Math.max(8, Math.min(44, Math.ceil(h.d * 2 / step))), H = [], T = [], M = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const e = !i || !j || i === nx || j === nz, x = (i / nx * 2 - 1) * h.w + (e ? 0 : (R() - .5) * step * .7), z = (j / nz * 2 - 1) * h.d + (e ? 0 : (R() - .5) * step * .7), y = e ? -.08 : hgt(x, z) + (R() - .35) * .34 * Math.min(1, h.h / 1.6); H.push([x, y, z]); const burn = Math.max(0, Math.sin(x * .45 + O[3]) * Math.cos(z * .5 + O[0]) - .35) * 1.3, s = (R() < .16 ? .55 : .85 + .28 * R()) * (1 - Math.min(.72, burn)); M.push(dust.map(function (v) { return v * s; })); }
    const at = function (i, j) { return Math.max(0, Math.min(nz, j)) * (nx + 1) + Math.max(0, Math.min(nx, i)); };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const a = H[at(i - 1, j)], b = H[at(i + 1, j)], c = H[at(i, j - 1)], d = H[at(i, j + 1)], sx = (b[1] - a[1]) / Math.max(.2, b[0] - a[0]), sz = (d[1] - c[1]) / Math.max(.2, d[2] - c[2]), l = Math.hypot(sx, 1, sz); T.push([-sx / l, 1 / l, -sz / l]); }
    // (the picture lies on a slope from the side the slope looks to: from above only, it ran down every steep one in streaks)
    const put = function (k, side) { const p = H[k]; G.P.push(p[0], p[1], p[2]); G.N.push(T[k][0], T[k][1], T[k][2]); if (side === 1) G.U.push(p[2] / 3, p[1] / 3); else if (side === 2) G.U.push(p[0] / 3, p[1] / 3); else G.U.push(p[0] / 3, p[2] / 3); G.K.push(M[k][0], M[k][1], M[k][2]); };
    const face = function (a, b, c) { const A = H[a], B = H[b], C = H[c], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2], X = Math.abs(uy * vz - uz * vy), Y = Math.abs(uz * vx - ux * vz), Z = Math.abs(ux * vy - uy * vx), side = Y >= X && Y >= Z ? 0 : X > Z ? 1 : 2; put(a, side); put(b, side); put(c, side); };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if (PROF((H[a][0] + H[d][0]) / 2 / h.w, (H[a][2] + H[d][2]) / 2 / h.d) < .012) continue; if ((i + j) % 2) { face(a, c, b); face(b, c, d); } else { face(a, c, d); face(a, d, b); } }
    // ---- the lumps in it and what has rolled off
    // (a lump is a box somebody has hit: its corners pushed about, twelve triangles)
    const BOX = [[0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 2, 6], [1, 5, 7, 3], [2, 3, 7, 6], [4, 5, 1, 0]];
    const lump = function (x, y, z, s, k, flat) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set((R() - .5) * 1.4, R() * 6.28, (R() - .5) * 1.4)), _s.set(s, s * (flat || .5 + .5 * R()), s * (.6 + .6 * R()))); const V = []; for (let i = 0; i < 8; i++) { const q = .32 + .24 * R(); _v.set(i & 1 ? q : -q, i & 2 ? q : -q, i & 4 ? -q : q).applyMatrix4(_m); V.push([_v.x, _v.y, _v.z]); } _s.set(1, 1, 1); for (const f of BOX) for (let t = 0; t < 2; t++) { const a = V[f[0]], b = V[f[t + 1]], c = V[f[t + 2]]; W.tri(a, b, c, null, [a[0] * .5, a[1] * .5 + a[2] * .4], [b[0] * .5, b[1] * .5 + b[2] * .4], [c[0] * .5, c[1] * .5 + c[2] * .4], k); } };
    const area = h.w * h.d * 4, tone = function () { const t = R(), s = .62 + .5 * R(); return t < .42 ? wall.map(function (v) { return v * s * .9; }) : t < .5 ? [.42 * s, .22 * s, .15 * s] : t < .56 ? [.1, .095, .09] : [.56 * s, .54 * s, .50 * s]; };
    for (let n = Math.min(PHONE ? 70 : 340, area * .62 | 0); n-- > 0;) { const a = R() * 6.28, r = Math.sqrt(R()) * .94, x = Math.cos(a) * r * h.w, z = Math.sin(a) * r * h.d, s = .12 + .85 * Math.pow(R(), 2.8); lump(x, hgt(x, z) + s * .1, z, s, tone()); }
    for (let n = PHONE ? 26 : 90; n-- > 0;) { const a = R() * 6.28, r = .92 + .45 * R() * R(), s = .05 + .16 * R() * R(); lump(Math.cos(a) * r * h.w, s * .3, Math.sin(a) * r * h.d, s, tone()); }
    // ---- the floors, on each other
    const slabs = Math.max(2, Math.min(PHONE ? 8 : 24, Math.round(area / 48 * (.7 + ST * .25)))), con = [.50, .49, .46];
    for (let n = 0; n < slabs; n++) {
      const x = (R() - .5) * h.bw * 1.5, z = (R() - .5) * h.bd * 1.5, a = 1.1 + R() * 1.7, b = .8 + R() * 1.2, m = 5 + (R() * 3 | 0), L = [], s = .7 + .4 * R(), k = con.map(function (v) { return v * s; }); for (let i = 0; i < m; i++) { const q = i / m * 6.28, f = .72 + .4 * R(); L.push([Math.cos(q) * a * f, Math.sin(q) * b * f]); }
      const y = Math.max(.1, hgt(x, z)) + .15 + R() * .25, P = prism(W, L, .2, x, y, z, (R() - .5) * 1.1, R() * 6.28, (R() - .5) * 1.1, k, k.map(function (v) { return v * 1.15; }));
      for (let i = 0; i < (PHONE ? 2 : 5); i++) { const e = L[(R() * m) | 0], c = P(e[0] * .9, 0, e[1] * .9), o = P(e[0] * (1.25 + .3 * R()), (R() - .5) * .3, e[1] * (1.25 + .3 * R())), t = [o[0] + (R() - .5) * .5, o[1] + (R() - .3) * .5, o[2] + (R() - .5) * .5]; bar(W, c, o, .014, [.24, .13, .08]); bar(W, o, t, .013, [.24, .13, .08]); }
    }
    for (let n = Math.min(PHONE ? 6 : 18, 4 + area / 60 | 0); n-- > 0;) { const x = (R() - .5) * h.w * 1.4, z = (R() - .5) * h.d * 1.4, l = .8 + R() * 2.1, t = .06 + .04 * R(), burnt = R() < .45, s = .6 + .5 * R(), k = burnt ? [.07, .065, .06] : [.38 * s, .28 * s, .18 * s]; prism(W, [[-l, -t], [l * .93, -t * 1.2], [l, t * .3], [l * .9, t], [-l, t]], .16, x, hgt(x, z) + .1 + R() * .5, z, (R() - .5) * .5, R() * 6.28, (R() - .5) * 1.0, k); }
    // ---- the walls
    if (stood > .02) {
      const t = .17, col = PHONE ? .8 : .42, soot = [.085, .08, .076], corner = [0, 1, 2, 3].map(function () { return R(); }), best = R() * 4 | 0; corner[best] = 1; corner[(best + 2) % 4] *= .5;
      const sides = [[-1, 1, 1, 1, 0], [1, 1, 1, -1, 1], [1, -1, -1, -1, 2], [-1, -1, -1, 1, 3]];
      for (const q of sides) {
        const ax = q[0] * h.bw, az = q[1] * h.bd, bx = q[2] * h.bw, bz = q[3] * h.bd, len = Math.hypot(bx - ax, bz - az), n = Math.max(6, Math.round(len / col)), tx = (bx - ax) / len, tz = (bz - az) / len, ox = -tz, oz = tx, c0 = corner[q[4]], c1 = corner[(q[4] + 1) % 4], top = Math.min(ST * FH, 9.5) * stood, bay = 2.7 + R() * .8, off = R() * 6;
        const out = (ax + bx) * ox + (az + bz) * oz > 0 ? 1 : -1, hs = []; let last = -1;
        for (let i = 0; i < n; i++) { const s = (i + .5) / n * len, e0 = Math.exp(-s / (len * .16 + 1)), e1 = Math.exp(-(len - s) / (len * .16 + 1)), f = c0 * c0 * e0 + c1 * c1 * e1; let y = top * f * (.9 + .2 * R()) + (.35 + .55 * (Math.sin(s * .8 + off) * .5 + .5)) * (.5 + .5 * R()) * stood + .15; if (last > 0) y = R() < .68 ? last + (y - last) * .16 : last + (y - last) * .8; last = y; hs.push(Math.max(.12, Math.round(y / .11) * .11)); }
        for (let i = 0; i < n; i++) {
          const s0 = i / n * len, s1 = (i + 1) / n * len, y1 = hs[i], open = [], u = ((s0 + s1) / 2 + off) % bay; if (u > bay * .28 && u < bay * .72) for (let f = 0; f < ST; f++) open.push([f * FH + .95, f * FH + 2.45]);
          const p = function (s, d, y) { return [ax + tx * s + ox * d * out, y, az + tz * s + oz * d * out]; }, runs = []; let y = -.3; for (const o of open) { if (o[0] >= y1) break; runs.push([y, o[0]]); y = o[1]; } if (y < y1) runs.push([y, y1]);
          for (const r of runs) {
            const lo = r[0], hi = r[1], sm = Math.min(1, .5 + .13 * (hi - lo) + .2 * R()), k = wall.map(function (v) { return v * (.72 + .28 * sm); }), kk = [.47, .44, .39].map(function (v, i) { return v * (.45 + .55 * sm) * (hi > FH ? 1 : .8); }), br = [.40, .23, .17], f = function (a, b, c, d, u0, v0, u1, v1, col) { if (out < 0) W.quad(a, b, c, d, u0, v0, u1, v1, col); else W.quad(b, a, d, c, u1, v0, u0, v1, col); };
            f(p(s1, t, lo), p(s0, t, lo), p(s0, t, hi), p(s1, t, hi), s1 * .5, lo * .5, s0 * .5, hi * .5, k); f(p(s0, -t, lo), p(s1, -t, lo), p(s1, -t, hi), p(s0, -t, hi), s0 * .5, lo * .5, s1 * .5, hi * .5, kk);
            f(p(s0, -t, hi), p(s1, -t, hi), p(s1, t, hi), p(s0, t, hi), 0, 0, .2, .2, br); if (lo > 0) f(p(s0, t, lo), p(s1, t, lo), p(s1, -t, lo), p(s0, -t, lo), 0, 0, .2, .2, soot);
            // where the next piece is lower, or there is none: the broken edge
            const edge = function (j, s, w) { const nb = j < 0 || j >= n ? 0 : hs[j]; if (nb >= hi - .02 && !open.length && (((s0 + s1) / 2 + off + (w > 0 ? len / n : -len / n)) % bay < bay * .28 || ((s0 + s1) / 2 + off + (w > 0 ? len / n : -len / n)) % bay > bay * .72)) return; if (w > 0) f(p(s, -t, lo), p(s, t, lo), p(s, t, hi), p(s, -t, hi), 0, lo * .5, .15, hi * .5, br); else f(p(s, t, lo), p(s, -t, lo), p(s, -t, hi), p(s, t, hi), 0, lo * .5, .15, hi * .5, br); };
            edge(i + 1, s1, 1); edge(i - 1, s0, -1);
          }
        }
      }
    }
    const g = new THREE.Group(), m = mats(); g.name = "ruin"; g.userData.dynamic = true; g.position.set(h.x, h.y, h.z); g.rotation.y = h.yaw;
    [[G, m[0]], [W, m[1]]].forEach(function (q) { const o = new THREE.Mesh(q[0].geo(), q[1]); o.castShadow = o.receiveShadow = true; o.name = "ruin"; o.userData.dynamic = true; o.userData.drawDist = 1500; g.add(o); });
    return g;
  };
})();

/* ============================================================
   city/wildlife/beast_kit.js — CBZ.beastKit: THE LAND ANIMAL'S BODY.

   Every four-legged animal that is not a dog (units/kit/canid.js) and every
   ape is ONE skinned mesh made here: a horse, a tiger and a hare are the
   same landmarks with other numbers. beast_bodies.js holds the numbers and
   the coats, beast_move.js moves it.

   HOW A BODY IS DRAWN. In side view, as one would draw it: a STATION is a
   point on the back and the point of the belly under it (or the front and
   the back of a leg), with the half width there. Trunk and neck are one
   run of stations from the buttock to the poll; the skull, the lower jaw,
   each leg (from the shoulder blade or the hip bone to the hoof), the tail,
   ears and horns are their own.

   HOW THE PIECES BECOME ONE SKIN (weld). Each piece knows how far a point
   is from its surface. Where two meet, both are drawn out to the smooth
   union of the two, take the normal of that union and share each other's
   bones half and half on the line where they cross: the shoulder flows into
   the ribs and bends with them. What lies inside is not drawn.

   THE MESH: metres, feet at y = 0, nose toward +X, its own scale 1 / row
   scale (the engine's group multiplies the row's scale back in). Two levels
   on one skeleton. The bones are matrices in the mesh's own space
   (bindMode "detached"): no Object3D tree to walk.

     beastKit.make(id, key, row) -> template (cached): { geo[near, far], D, ... }
     beastKit.body(tpl, id)      -> THREE.Group with userData.beast = rig
     beastKit.piece(id, bones)   -> a plain mesh of some bones' skin (a hood)
     beastKit.coatMat()          the plain vertex-colour Lambert
     beastKit.mix / shade / smooth / grain
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const PI = Math.PI, TAU = PI * 2;

  // ---------------------------------------------------------------- colour
  function mix(a, b, t) {
    if (t <= 0) return a; if (t >= 1) return b;
    const r = a >> 16 & 255, g = a >> 8 & 255, c = a & 255;
    return (r + ((b >> 16 & 255) - r) * t + .5 | 0) << 16 | (g + ((b >> 8 & 255) - g) * t + .5 | 0) << 8 | (c + ((b & 255) - c) * t + .5 | 0);
  }
  function shade(a, k) {
    const r = (a >> 16 & 255) * k + .5 | 0, g = (a >> 8 & 255) * k + .5 | 0, c = (a & 255) * k + .5 | 0;
    return (r > 255 ? 255 : r) << 16 | (g > 255 ? 255 : g) << 8 | (c > 255 ? 255 : c);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  const HB = new ArrayBuffer(12), HF = new Float32Array(HB), HI = new Int32Array(HB);
  function hash(x, y, z) { HF[0] = x; HF[1] = y; HF[2] = z; let h = Math.imul(HI[0] ^ 0x27d4eb2d, 0x5bd1e995) ^ Math.imul(HI[1] ^ 0x165667b1, 0x3c6ef372) ^ Math.imul(HI[2] ^ 0x9e3779b1 | 0, 0x1b873593); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39); return ((h ^ h >>> 15) >>> 0) / 4294967296; }
  function grain(x, y, z) { return 0.96 + 0.08 * hash(x, y, z); }
  // smooth value noise, 0..1
  function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = lerp(lerp(hash(i, j, k), hash(i + 1, j, k), u), lerp(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), b = lerp(lerp(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), lerp(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v);
    return a + (b - a) * w;
  }
  // coats are written as the colour one SEES; the shader wants linear light
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

  // ---------------------------------------------------------------- bones
  const BONE = {
    pelvis: 0, loin: 1, chest: 2, n0: 3, n1: 4, n2: 5, head: 6, jaw: 7, earL: 8, earR: 9,
    t0: 10, t1: 11, t2: 12, t3: 13,
    FL: [14, 15, 16, 17, 18], FR: [19, 20, 21, 22, 23],      // blade, upper arm, forearm, cannon, foot
    HL: [24, 25, 26, 27], HR: [28, 29, 30, 31],              // thigh, shin, cannon, foot
    lid: 32, k0: 33, k1: 34, k2: 35, k3: 36,                 // eyelids; an elephant's trunk
  };
  const NB = 33, NBT = 37;

  // ---------------------------------------------------------------- vectors
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
  function cr(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
  function mixW(A, B, f) {
    const m = new Map();
    for (let k = 0; k < A.length; k += 2) m.set(A[k], (m.get(A[k]) || 0) + A[k + 1] * (1 - f));
    for (let k = 0; k < B.length; k += 2) m.set(B[k], (m.get(B[k]) || 0) + B[k + 1] * f);
    let L = Array.from(m).filter(function (q) { return q[1] > 0.004; });
    if (L.length > 4) { L.sort(function (p, q) { return q[1] - p[1]; }); L.length = 4; }
    const out = []; let s = 0; for (const q of L) s += q[1];
    for (const q of L) out.push(q[0], q[1] / s);
    return out;
  }

  /* ---------------------------------------------------------------- a run
     run(name, stations, o): the surface through stations
       { a:[x,y,z?], b:[x,y,z?], w, sq?, sk?, wts, tag? }   (a the back / front point, b the belly / back point)
     or, for a tube, { c:[x,y,z], r | ru, rd, w }.
       sq  below 1 squarer, above 1 leaner corners;  sk > 0 narrower toward a
       o.S segments, o.n rings to a span, o.far the stations kept far off,
       o.capA / capB length of the end caps x the end's least radius (0 = open)
       o.up  the tubes' reference side, o.face which way their front looks (ru below 0: a cup);  o.lod 0 = near only                    */
  function rings(st, n, o) {
    const m = st.length, out = [];
    const at = function (i) { return st[clamp(i, 0, m - 1)]; };
    const N3 = ["a", "b", "c"], N1 = ["w", "sq", "sk", "ru", "rd", "t"];
    for (let i = 0; i < m - 1; i++) for (let s = 0; s < n || (i === m - 2 && s === n); s++) {
      const f = s / n, p0 = at(i - 1), p1 = st[i], p2 = st[i + 1], p3 = at(i + 2), R = { u: i + f };
      if (f === 0) Object.assign(R, p1);
      else if (f === 1) Object.assign(R, p2);
      else {
        for (const k of N3) if (p1[k]) R[k] = [0, 1, 2].map(function (q) { return cr(p0[k][q], p1[k][q], p2[k][q], p3[k][q], f); });
        for (const k of N1) { const v = cr(p0[k], p1[k], p2[k], p3[k], f), lo = Math.min(p1[k], p2[k]), hi = Math.max(p1[k], p2[k]); R[k] = v < lo ? lo : v > hi ? hi : v; }
        R.wts = mixW(p1.wts, p2.wts, f); R.tag = f < 0.5 ? p1.tag : p2.tag;
      }
      out.push(R);
    }
    if (m === 1) out.push(Object.assign({ u: 0 }, st[0]));
    return out;
  }
  function norm(st) {
    return st.map(function (q) {
      const r = Object.assign({ sq: 1, sk: 0, ru: 0, rd: 0, w: 0, t: 0, wts: [0, 1] }, q);
      if (r.a) { r.a = [r.a[0], r.a[1], r.a[2] || 0]; r.b = [r.b[0], r.b[1], r.b[2] || 0]; }
      if (r.c) { r.c = [r.c[0], r.c[1], r.c[2] || 0]; if (r.r) { r.ru = r.ru || r.r; r.rd = r.rd || r.r; r.w = r.w || r.r; } }
      return r;
    });
  }
  function run(name, stations, o) {
    o = Object.assign({ S: 10, n: 1, capA: 0.6, capB: 0.6 }, o || {});
    const st = norm(stations);
    const tot = [0]; const cen = function (q) { return q.c || [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2]; };
    for (let i = 1; i < st.length; i++) { const p = cen(st[i - 1]), q = cen(st[i]); tot.push(tot[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
    st.forEach(function (q, i) { q.t = tot[i] / (tot[tot.length - 1] || 1); });
    return { name: name, st: st, o: o };
  }
  function frames(R, o) {
    const N = R.length;
    for (const r of R) {
      if (r.a) { r.c = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2]; const d = sub(r.a, r.b); r.ru = r.rd = Math.hypot(d[0], d[1], d[2]) / 2; r.U = unit(d); }
    }
    for (let i = 0; i < N; i++) {
      const r = R[i], T = unit(sub(R[Math.min(N - 1, i + 1)].c, R[Math.max(0, i - 1)].c));
      r.T = T;
      if (!r.U && o.face) { const F = o.face, d = dot(F, T); r.U = unit([F[0] - T[0] * d, F[1] - T[1] * d, F[2] - T[2] * d]); }
      if (!r.U) {
        const ref = o.up || [0, 0, 1];
        let s = cross(ref, T); if (Math.hypot(s[0], s[1], s[2]) < 1e-3) s = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        r.U = unit(s);                                                             // across the reference
      }
      r.Sd = unit(cross(T, r.U));
      if (r.Sd[0] !== r.Sd[0]) r.Sd = [0, 0, 1];
    }
  }
  const TRIG = new Map();
  function circle(S) { let c = TRIG.get(S); if (!c) { c = []; for (let j = 0; j < S; j++) { const a = TAU * j / S; c.push([Math.cos(a), Math.sin(a)]); } TRIG.set(S, c); } return c; }
  function ringPoint(r, ca, sa, out) {
    const e = r.sq, pc = e === 1 ? ca : Math.sign(ca) * Math.pow(Math.abs(ca), e), ps = e === 1 ? sa : Math.sign(sa) * Math.pow(Math.abs(sa), e);
    const u = pc * (ca >= 0 ? r.ru : r.rd), s = ps * r.w * (1 - r.sk * ca);
    out[0] = r.c[0] + r.U[0] * u + r.Sd[0] * s; out[1] = r.c[1] + r.U[1] * u + r.Sd[1] * s; out[2] = r.c[2] + r.U[2] * u + r.Sd[2] * s;
    return out;
  }
  // the run laid out at a level: rings, points, caps
  function lay(p, lod) {
    const o = p.o;
    let st = p.st, n = o.n, S = o.S;
    if (lod) {
      const keep = o.far || null;
      st = p.st.filter(function (q, i) { return keep ? keep.indexOf(i) >= 0 : i === 0 || i === p.st.length - 1 || i % 2 === 0; });
      n = 1; S = o.farS || Math.max(4, Math.round(S * 0.55));
    }
    const R = rings(st, n, o); frames(R, o);
    const C = circle(S), V = [], q = [0, 0, 0];
    const add = function (r, ca, sa, k, push) {
      ringPoint(r, ca, sa, q);
      const x = r.c[0] + (q[0] - r.c[0]) * k + r.T[0] * push, y = r.c[1] + (q[1] - r.c[1]) * k + r.T[1] * push, z = r.c[2] + (q[2] - r.c[2]) * k + r.T[2] * push;
      V.push({ x: x, y: y, z: z, ca: ca, sa: sa, r: r, wts: r.wts, h: 0 });
    };
    const I = [], tri = function (a, b, c) { I.push(a, b, c); };
    const bridge = function (A, B) { for (let j = 0; j < S; j++) { const k = (j + 1) % S; tri(A + j, A + k, B + j); tri(A + k, B + k, B + j); } };
    const ring = function (r, k, push) { const s = V.length; for (let j = 0; j < S; j++) add(r, C[j][0], C[j][1], k, push); return s; };
    const base = [];
    for (let i = 0; i < R.length; i++) base.push(ring(R[i], 1, 0));
    for (let i = 0; i < R.length - 1; i++) bridge(base[i], base[i + 1]);
    const cap = function (r, from, dir, len) {
      const L = Math.min(r.ru, r.rd, r.w) * len;
      let prev = from;
      if (!lod && len > 0.3 && !o.flatCap) { const m = ring(r, 0.72, dir * L * 0.62); if (dir > 0) bridge(prev, m); else bridge(m, prev); prev = m; }
      const pole = V.length; add(r, 0, 0, 0, dir * L); V[pole].x = r.c[0] + r.T[0] * dir * L; V[pole].y = r.c[1] + r.T[1] * dir * L; V[pole].z = r.c[2] + r.T[2] * dir * L;
      for (let j = 0; j < S; j++) { const k = (j + 1) % S; if (dir > 0) tri(prev + j, prev + k, pole); else tri(prev + k, prev + j, pole); }
    };
    if (o.capA != null && o.capA !== false) cap(R[0], base[0], -1, o.capA);
    if (o.capB != null && o.capB !== false) cap(R[R.length - 1], base[R.length - 1], 1, o.capB);
    return { p: p, R: R, V: V, I: I, S: S };
  }

  /* how far (x, y, z) is from a run's surface (below 0: inside), the way
     out there, and the bones of the skin there */
  const FO = { d: 0, nx: 0, ny: 0, nz: 0, i: 0, f: 0, ca: 0, sa: 0 };
  function field(L, x, y, z) {
    const R = L.R, N = R.length;
    let best = 1e9;
    for (let i = 0; i < N - 1; i++) {
      const a = R[i], b = R[i + 1];
      const ax = a.c[0], ay = a.c[1], az = a.c[2], ex = b.c[0] - ax, ey = b.c[1] - ay, ez = b.c[2] - az;
      const l2 = ex * ex + ey * ey + ez * ez || 1e-9;
      let f = ((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / l2;
      const f0 = f; f = f < 0 ? 0 : f > 1 ? 1 : f;
      if (f !== f0 && i > 0 && f0 < 0) continue;                                     // (its neighbour's)
      const qx = x - ax - ex * f, qy = y - ay - ey * f, qz = z - az - ez * f;
      const Ux = lerp(a.U[0], b.U[0], f), Uy = lerp(a.U[1], b.U[1], f), Uz = lerp(a.U[2], b.U[2], f);
      const Sx = lerp(a.Sd[0], b.Sd[0], f), Sy = lerp(a.Sd[1], b.Sd[1], f), Sz = lerp(a.Sd[2], b.Sd[2], f);
      let u = qx * Ux + qy * Uy + qz * Uz, s = qx * Sx + qy * Sy + qz * Sz;
      const rho = Math.hypot(u, s) || 1e-9, cu = u / rho, cs = s / rho;
      const ru = lerp(u >= 0 ? a.ru : a.rd, u >= 0 ? b.ru : b.rd, f), w = lerp(a.w, b.w, f) * (1 - lerp(a.sk, b.sk, f) * cu);
      const r = 1 / Math.sqrt(cu * cu / (ru * ru) + cs * cs / (w * w) || 1e-9);
      let nu = cu / (ru * ru), ns = cs / (w * w); const nl = Math.hypot(nu, ns) || 1; nu /= nl; ns /= nl;
      let d = (rho - r) * (cu * nu + cs * ns);
      // past an end: the cap
      if (f !== f0) { const e = Math.sqrt(l2) * Math.abs(f0 - f); d = d > 0 ? Math.hypot(d, e) : e - 0.35 * Math.min(ru, w); }
      if (d < best) {
        best = d; FO.i = i; FO.f = f; { const a = u / ru, b = s / w, m = Math.hypot(a, b) || 1; FO.ca = a / m; FO.sa = b / m; }
        FO.nx = Ux * nu + Sx * ns; FO.ny = Uy * nu + Sy * ns; FO.nz = Uz * nu + Sz * ns;
      }
    }
    FO.d = best;
    return FO;
  }

  // ---------------------------------------------------------------- the weld
  // thin: B is a slip of a thing (a tail) that stands in A as it is; only its
  // light and its coat run into A's
  function weld(A, B, k, share, thin) {
    // two passes: each run's points against the other as it was drawn
    const go = function (P, Q, out) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const r of Q.R) { const m = Math.max(r.ru, r.rd, r.w) + k; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], r.c[c] - m); hi[c] = Math.max(hi[c], r.c[c] + m); } }
      for (let i = 0; i < P.V.length; i++) {
        const v = P.V[i], p0 = v.o || (v.o = [v.x, v.y, v.z]);
        if (p0[0] < lo[0] || p0[0] > hi[0] || p0[1] < lo[1] || p0[1] > hi[1] || p0[2] < lo[2] || p0[2] > hi[2]) continue;
        const F = field(Q, p0[0], p0[1], p0[2]), d = F.d;
        if (d >= k) continue;
        const deep = d < -0.9 * k, h = deep ? 0 : 1 - Math.abs(d) / k, bulge = h * h * k / 4;
        if (thin ? d < -0.35 * k && P === B : deep) v.in = true;
        // on the other's side of the line where they cross, this skin rises to
        // the union too and then goes under it
        const f = d >= 0 ? 1 : smooth(-0.8 * k, -0.2 * k, d), off = thin || deep ? 0 : d >= 0 ? bulge : (-d + bulge) * f - 0.25 * k * (1 - f);
        const w = d >= 0 ? 0.5 * h : 1 - 0.5 * h;
        const R = Q.R, a = R[F.i], b = R[Math.min(R.length - 1, F.i + 1)];
        out.push([v, off, w, F.nx, F.ny, F.nz, mixW(a.wts, b.wts, F.f), d, [Q, F.ca, F.sa, lerp(a.t || 0, b.t || 0, F.f)]]);
      }
    };
    const JA = [], JB = [];
    go(A, B, JA); go(B, A, JB);
    for (const J of [JA, JB]) for (const q of J) {
      const v = q[0], w = q[2];
      const nx = lerp(v.nx, q[3], w), ny = lerp(v.ny, q[4], w), nz = lerp(v.nz, q[5], w), l = Math.hypot(nx, ny, nz) || 1;
      if (q[1] > (v.lift || 0) || q[1] < 0) { v.lift = q[1]; v.x = v.o[0] + nx / l * q[1]; v.y = v.o[1] + ny / l * q[1]; v.z = v.o[2] + nz / l * q[1]; }
      if (w > v.h) { v.h = w; v.on = q[8]; v.wn = [q[3], q[4], q[5]]; v.wts = mixW(v.r.wts, q[6], w * (J === JA ? share : 1)); }
      v.k = Math.max(v.k || 0, k);
      if (q[7] < -0.75 * k && !thin) v.in = true;
    }
  }
  // points by the cell of a grid r wide; near(x, y, z, fn(point, share 0..1))
  function grid(pts, r) {
    const G = new Map(), key = function (a, b, c) { return (a + 512) * 1048576 + (b + 512) * 1024 + c + 512; };
    for (const v of pts) { const q = key(Math.floor(v.x / r), Math.floor(v.y / r), Math.floor(v.z / r)), g = G.get(q); if (g) g.push(v); else G.set(q, [v]); }
    return function (x, y, z, fn) {
      const a = Math.floor(x / r), b = Math.floor(y / r), c = Math.floor(z / r);
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let m = -1; m < 2; m++) {
        const g = G.get(key(a + i, b + j, c + m)); if (!g) continue;
        for (const o of g) { const d = ((o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) + (o.z - z) * (o.z - z)) / (r * r); if (d < 1) fn(o, (1 - d) * (1 - d)); }
      }
    };
  }
  // points a third of r apart or less, facing the same way, summed into one (m of them, vals(point) -> what to sum)
  function clump(pts, r, vals) {
    const M = new Map(), out = [], q = 3 / r;
    for (const v of pts) {
      const k = (((Math.floor(v.x * q) + 2048) * 4096 + Math.floor(v.y * q) + 2048) * 4096 + Math.floor(v.z * q) + 2048) * 8 + (v.nx > 0 ? 1 : 0) + (v.ny > 0 ? 2 : 0) + (v.nz > 0 ? 4 : 0);
      let o = M.get(k); const a = vals(v); if (!o) { o = { x: 0, y: 0, z: 0, m: 0, s: [0, 0, 0, 0, 0, 0] }; M.set(k, o); out.push(o); }
      o.x += v.x; o.y += v.y; o.z += v.z; o.m++; for (let i = 0; i < a.length; i++) o.s[i] += a[i];
    }
    for (const o of out) { o.x /= o.m; o.y /= o.m; o.z /= o.m; }
    return out;
  }
  /* settle(lists): round a weld both skins take one normal and one lie of the
     hair, the mean of all the skin near by: no line where they cross.
     lists of points with x y z, nx ny nz, optionally fx fy fz (the hair) */
  function settle(lists) {
    let r = 0; const pts = [], under = [], out = [];
    for (const V of lists) for (const v of V) if (v.in) under.push(v); else { pts.push(v); if (v.k > r && v.h > 0) r = v.k; }
    if (!r) return;
    const near = grid(clump(pts, r * 1.25, function (v) { return v.fx != null ? [v.nx, v.ny, v.nz, v.fx, v.fy, v.fz] : [v.nx, v.ny, v.nz]; }), r * 1.25);
    for (const v of pts.concat(under)) if (v.h > 0) {        // (what went under still ends the last triangles that show)
      const q = [0, 0, 0, 0, 0, 0, 0];
      near(v.x, v.y, v.z, function (o, w) {
        const a = o.s; if (a[0] * v.nx + a[1] * v.ny + a[2] * v.nz < -0.1 * o.m) return;
        for (let i = 0; i < 6; i++) q[i] += a[i] * w;
        q[6] += o.m * w;
      });
      if (q[6] > 0) out.push([v, q]);
    }
    for (const o of out) {
      const v = o[0], q = o[1], f = smooth(0, 0.3, v.h), l = Math.hypot(q[0], q[1], q[2]) || 1;
      const nx = lerp(v.nx, q[0] / l, f), ny = lerp(v.ny, q[1] / l, f), nz = lerp(v.nz, q[2] / l, f), m = Math.hypot(nx, ny, nz) || 1;
      v.nx = nx / m; v.ny = ny / m; v.nz = nz / m;
      if (v.fx != null) { v.fx = lerp(v.fx, q[3] / q[6], f); v.fy = lerp(v.fy, q[4] / q[6], f); v.fz = lerp(v.fz, q[5] / q[6], f); }
    }
  }
  // the same for a coat of vertex colours C: pts {x y z, i, h} of the skins that meet
  function soak(pts, C, r) {
    const near = grid(clump(pts, r, function (v) { const i = v.i * 3; return [C[i], C[i + 1], C[i + 2]]; }), r), out = [];
    for (const v of pts) if (v.h > 0) {
      let a = 0, b = 0, c = 0, s = 0; near(v.x, v.y, v.z, function (o, w) { a += o.s[0] * w; b += o.s[1] * w; c += o.s[2] * w; s += o.m * w; });
      out.push(v, a / s, b / s, c / s);
    }
    for (let k = 0; k < out.length; k += 4) { const i = out[k].i * 3, f = smooth(0, 0.3, out[k].h); C[i] = lerp(C[i], out[k + 1], f); C[i + 1] = lerp(C[i + 1], out[k + 2], f); C[i + 2] = lerp(C[i + 2], out[k + 3], f); }
  }
  function normals(L) {
    const V = L.V, I = L.I;
    for (const v of V) { v.nx = v.ny = v.nz = 0; }
    for (let t = 0; t < I.length; t += 3) {
      const a = V[I[t]], b = V[I[t + 1]], c = V[I[t + 2]];
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      a.nx += nx; a.ny += ny; a.nz += nz; b.nx += nx; b.ny += ny; b.nz += nz; c.nx += nx; c.ny += ny; c.nz += nz;
    }
    for (const v of V) { const l = Math.hypot(v.nx, v.ny, v.nz) || 1; v.nx /= l; v.ny /= l; v.nz /= l; }
  }

  /* ---------------------------------------------------------------- the skin
     spec (beast_bodies.js):
       runs   { name: run }            welds  [[nameA, nameB, k metres], ...]
       hair   [{ on: run name, len, w, at(v) -> 0..1, dir:[x,y,z], n, p }]   tufts (n to a corner, on a share p of them)
       paint(name, v) -> seen colour (v: x y z ca sa r{t,u,tag})
       fur(name, v) -> [strength, strand width m, sign, down]
       pattern  { name, fn } a 256 x 256 coat painted from the skin itself     */
  // near a weld each skin wears some of the other's coat (all of it, where the other is a drawing)
  function both(spec, k, v, pat) {
    const c = spec.paint(k, v), o = v.on, n = o && o[0].p.id;
    if (!n || !(v.h > 0.02) || v.r.tag && LEAVE[v.r.tag]) return c;
    return mix(c, spec.paint(n, { x: v.x, y: v.y, z: v.z, ca: o[1], sa: o[2], r: { t: o[3], tag: n === "tail" ? "tail" : "" } }), pat && pat[n] ? Math.min(1, v.h * 2) : v.h);
  }
  const PAD = 3 / 256;          // each run's rectangle keeps a rim of its own colour, so no neighbour bleeds in
  const LEAVE = { hoof: 1, paw: 1, toe: 1 };
  function skin(spec, lod) {
    const L = {}, names = [];
    for (const k in spec.runs) { const p = spec.runs[k]; if (!p || (lod && p.o.lod === 0)) continue; p.id = k; L[k] = lay(p, lod); names.push(k); normals(L[k]); }
    if (spec.bump) for (const k of names) for (const v of L[k].V) { const h = spec.bump(k, v, lod); if (h) { v.x += v.nx * h; v.y += v.ny * h; v.z += v.nz * h; } }
    for (const w of spec.welds || []) if (L[w[0]] && L[w[1]]) weld(L[w[0]], L[w[1]], w[2], w[3] == null ? 1 : w[3], w[1] === "tail");
    const P = [], N = [], C = [], SI = [], SW = [], F = [], UV = [], ix = [];
    const pat = spec.pattern && spec.pattern.on;
    for (const k of names) {
      const A = L[k]; normals(A);
      for (const v of A.V) {
        if (v.h > 0) { const w = v.h; let nx = lerp(v.nx, v.wn[0], w), ny = lerp(v.ny, v.wn[1], w), nz = lerp(v.nz, v.wn[2], w); const l = Math.hypot(nx, ny, nz) || 1; v.nx = nx / l; v.ny = ny / l; v.nz = nz / l; }
        const f = spec.fur ? spec.fur(k, v) : null; v.fx = v.fy = v.fz = 0; v.fw = f && f[1] || 0.004;
        if (f && f[0] > 0) {
          const T = v.r.T, s = f[2] == null ? -1 : f[2]; let dx = T[0] * s, dy = T[1] * s - (f[3] || 0), dz = T[2] * s;
          const d = dx * v.nx + dy * v.ny + dz * v.nz; dx -= v.nx * d; dy -= v.ny * d; dz -= v.nz * d; const l = (Math.hypot(dx, dy, dz) || 1) / f[0];
          v.fx = dx / l; v.fy = dy / l; v.fz = dz / l;
        }
      }
    }
    settle(names.map(function (k) { return L[k].V; }));
    for (const k of names) {
      const A = L[k], at0 = P.length / 3, seamed = pat && pat[k];
      for (const v of A.V) {
        P.push(v.x, Math.max(0, v.y), v.z); N.push(v.nx, v.ny, v.nz); F.push(v.fx, v.fy, v.fz, v.fw);
        const c = seamed ? 0xffffff : Math.floor(both(spec, k, v, pat)); C.push(lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255));
        for (let j = 0; j < 4; j++) { SI.push(j * 2 < v.wts.length ? v.wts[j * 2] : 0); SW.push(j * 2 < v.wts.length ? v.wts[j * 2 + 1] : 0); }
        // mirrored left and right: 0 on the spine, 1 under the belly (no seam)
        if (pat) { if (seamed) { const a = Math.acos(clamp(v.ca, -1, 1)) / PI; UV.push(seamed[0] + PAD + (seamed[2] - seamed[0] - 2 * PAD) * clamp(v.r.t, 0, 1), seamed[1] + PAD + (seamed[3] - seamed[1] - 2 * PAD) * (v.ca === 0 && v.sa === 0 ? 0.5 : a)); } else UV.push(0.998, 0.998); }
      }
      for (let t = 0; t < A.I.length; t += 3) {
        const a = A.V[A.I[t]], b = A.V[A.I[t + 1]], c = A.V[A.I[t + 2]];
        if (a.in && b.in && c.in) continue;
        ix.push(at0 + A.I[t], at0 + A.I[t + 1], at0 + A.I[t + 2]);
      }
    }
    // tufts: three-sided spikes of hair rooted in the skin
    if (!lod || spec.farHair) for (const H of spec.hair || []) {
      const A = L[H.on]; if (!A) continue;
      let seed = 11; const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < A.V.length; i++) {
        const v = A.V[i]; if (v.in) continue;
        const k = H.at(v); if (!(k > 0) || H.p && rnd() > H.p) continue;
        for (let q = 0; q < (H.n || 1); q++) {
          const nb = A.V[Math.min(A.V.length - 1, i + 1)], f = q ? rnd() * 0.8 + 0.1 : 0;
          const bx = lerp(v.x, nb.x, f), by = lerp(v.y, nb.y, f), bz = lerp(v.z, nb.z, f);
          if (q && Math.hypot(nb.x - v.x, nb.y - v.y, nb.z - v.z) > H.len * 3) continue;
          const lift = (H.out || 0.4) * 0.5; let dx = H.dir[0] + v.nx * lift + (rnd() - 0.5) * 0.25, dy = H.dir[1] + v.ny * lift + (rnd() - 0.5) * 0.2, dz = v.nz * lift + (rnd() - 0.5) * 0.25;
          const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          const len = H.len * k * (0.9 + 0.7 * rnd()), w = H.w * (0.65 + 0.3 * rnd());
          const e1 = unit(cross([dx, dy, dz], [v.nx, v.ny, v.nz + 1e-3])), e2 = cross([dx, dy, dz], e1), s0 = P.length / 3;
          const base = Math.floor(H.col ? H.col(v, 0) : both(spec, H.on, v, null)), tip = Math.floor(H.col ? H.col(v, 1) : shade(base, 1.12));
          for (let j = 0; j < 4; j++) {
            const a = TAU * j / 3, t = j === 3;
            P.push(t ? bx + dx * len : bx - v.nx * w * 0.6 + (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)) * w, Math.max(0.002, t ? by + dy * len : by - v.ny * w * 0.6 + (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)) * w), t ? bz + dz * len : bz - v.nz * w * 0.6 + (e1[2] * Math.cos(a) + e2[2] * Math.sin(a)) * w);
            N.push(v.nx, v.ny, v.nz); const c = t ? tip : base; C.push(lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255));
            for (let m = 0; m < 4; m++) { SI.push(m * 2 < v.wts.length ? v.wts[m * 2] : 0); SW.push(m * 2 < v.wts.length ? v.wts[m * 2 + 1] : 0); }
            F.push(dx * 0.5, dy * 0.5, dz * 0.5, 0.004); if (pat) UV.push(0.998, 0.998);
          }
          ix.push(s0, s0 + 1, s0 + 3, s0 + 1, s0 + 2, s0 + 3, s0 + 2, s0, s0 + 3);
        }
      }
    }
    // only the corners that are drawn
    const map = new Int32Array(P.length / 3).fill(-1); let n = 0; const IX = new Uint16Array(ix.length);
    for (let i = 0; i < ix.length; i++) { if (map[ix[i]] < 0) map[ix[i]] = n++; IX[i] = map[ix[i]]; }
    const pick = function (A, s, T) { const o = new T(n * s); for (let i = 0; i < map.length; i++) if (map[i] >= 0) for (let c = 0; c < s; c++) o[map[i] * s + c] = A[i * s + c]; return o; };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pick(P, 3, Float32Array), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(pick(N, 3, Float32Array), 3));
    g.setAttribute("color", new THREE.BufferAttribute(pick(C, 3, Float32Array), 3));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(pick(SI, 4, Uint16Array), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(pick(SW, 4, Float32Array), 4));
    g.setAttribute("fur", new THREE.BufferAttribute(pick(F, 4, Float32Array), 4));
    if (pat) g.setAttribute("uv", new THREE.BufferAttribute(pick(UV, 2, Float32Array), 2));
    g.setIndex(new THREE.BufferAttribute(IX, 1));
    g._shared = true; g.userData = { _shared: true };
    return g;
  }

  // ---------------------------------------------------------------- the coat
  /* A coat that is a drawing (stripes, spots, patches) is painted once, 256 x
     256, from the skin itself: each run has its own rectangle, along it and
     from the spine round to the belly, and spec.paint is asked for every
     point of it. No canvas: it is the same in Node. */
  function coatOf(spec) {
    const n = 256, D = new Uint8Array(n * n * 4).fill(255), on = spec.pattern.on, q = [0, 0, 0], v = { x: 0, y: 0, z: 0, ca: 0, sa: 0, r: null }, A = {}, cols = [];
    for (const k in on) { const b = on[k]; A[k] = lay(spec.runs[k], 0).R; for (let x = Math.floor(b[0] * n), e = Math.ceil(b[2] * n); x < e; x++) cols.push([k, x]); }
    const column = function (c, step) {
      const k = c[0], x = c[1], R = A[k], b = on[k], y0 = Math.floor(b[1] * n), y1 = Math.ceil(b[3] * n), t = clamp((x + 0.5 - (b[0] + PAD) * n) / ((b[2] - b[0] - 2 * PAD) * n), 0, 1);
      let i = 0; while (i < R.length - 2 && R[i + 1].t < t) i++;
      const r0 = R[i], r1 = R[i + 1], f = clamp((t - r0.t) / (r1.t - r0.t || 1), 0, 1), m = function (p, s) { return [lerp(p[0], s[0], f), lerp(p[1], s[1], f), lerp(p[2], s[2], f)]; };
      const r = v.r = { c: m(r0.c, r1.c), U: m(r0.U, r1.U), Sd: r0.Sd, ru: lerp(r0.ru, r1.ru, f), rd: lerp(r0.rd, r1.rd, f), w: lerp(r0.w, r1.w, f), sq: lerp(r0.sq, r1.sq, f), sk: lerp(r0.sk, r1.sk, f), t: t, u: lerp(r0.u, r1.u, f), T: r0.T, tag: r0.tag };
      for (let y = y0; y < y1; y += step) {
        const a = clamp((y + step / 2 - (b[1] + PAD) * n) / ((b[3] - b[1] - 2 * PAD) * n), 0, 1) * PI; v.ca = Math.cos(a); v.sa = Math.sin(a);
        ringPoint(r, v.ca, v.sa, q); v.x = q[0]; v.y = q[1]; v.z = q[2];
        const h = Math.floor(spec.paint(k, v)); for (let g = 0; g < step; g++) for (let e = 0; e < step; e++) { if (x + g >= n || y + e >= n || x + g >= Math.ceil(b[2] * n) || y + e >= y1) continue; const o = ((y + e) * n + x + g) * 4; D[o] = h >> 16 & 255; D[o + 1] = h >> 8 & 255; D[o + 2] = h & 255; }
      }
    };
    // coarse at once (nobody is near a body that has just been made), fine in the next frames
    const tex = new THREE.DataTexture(D, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 2; tex.needsUpdate = true;
    tex.name = "beast-coat:" + spec.pattern.name;
    const job = { i: 0, cols: cols, run: function (ms) { const t0 = performance.now(); while (job.i < cols.length) { column(cols[job.i++], 1); if (performance.now() - t0 > ms) return false; } tex.needsUpdate = true; return true; } };
    if (clock) { for (let i = 0; i < cols.length; i++) if (cols[i][1] % 8 === 0) column(cols[i], 8); JOBS.push(job); } else job.run(1e9);
    return tex;
  }
  const JOBS = [], clock = typeof CBZ.onAlways === "function";
  if (clock) CBZ.onAlways(47.9, function () { if (JOBS.length && JOBS[0].run(1.5)) JOBS.shift(); });
  let plain = null, furM = null;
  function coatMat() { if (!plain) { plain = new THREE.MeshLambertMaterial({ vertexColors: true }); plain._shared = true; plain.name = "beast-coat"; } return plain; }
  function furMat() { return furM || (furM = CBZ.loftKit.furMaterial("beast-fur")); }

  // ---------------------------------------------------------------- templates
  const TPL = new Map();
  function make(id, key, build) {
    const k = id + "|" + key;
    let T = TPL.get(k);
    if (T) return T;
    const spec = build();
    T = { id: id, key: k, spec: spec, D: spec.D, geo: [skin(spec, 0), null], mat: null, parts: null };
    // the sphere of every pose it takes (a rearing horse, a long neck down)
    const D = spec.D, r = D.radius || Math.max(D.withers * 1.25, D.length * 0.85);
    T.sphere = new THREE.Sphere(new THREE.Vector3(0, D.withers * 0.6, 0), r);
    for (const g of [T.geo[0]]) g.boundingSphere = T.sphere.clone();
    if (spec.pattern) { T.mat = CBZ.loftKit.furMaterial("beast-fur:" + k); T.mat.map = coatOf(spec); }
    TPL.set(k, T);
    return T;
  }
  function far(T) { if (T.sculpt) return T.geo[1]; if (!T.geo[1]) { T.geo[1] = skin(T.spec, 1); T.geo[1].boundingSphere = T.sphere.clone(); } return T.geo[1]; }

  // a bone that is only a matrix (three.js's Skeleton asks no more of it)
  function Bone(name) { this.name = name; this.isBone = true; this.matrixWorld = new THREE.Matrix4(); this.children = []; this.parent = null; }
  Bone.prototype.updateWorldMatrix = Bone.prototype.updateMatrixWorld = function () {};
  let seq = 0;
  function body(T, id, look) {
    const sp = CBZ.WILDLIFE_SPECIES && CBZ.WILDLIFE_SPECIES[id], sc = (sp && sp.scale) || 1;
    const nb = T.D.trunk ? NBT : T.D.dentition ? NB + 2 : NB, bones = [], inv = [];
    for (let i = 0; i < nb; i++) { const j = T.D.j[i] || [0, 0, 0], b = new Bone("beast" + i); b.matrixWorld.makeTranslation(j[0], j[1], j[2]); bones.push(b); inv.push(new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2])); }
    const mesh = new THREE.SkinnedMesh(T.geo[0], T.mat || (T.sculpt ? null : furMat()));
    mesh.bindMode = "detached"; mesh.name = "body";
    mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
    mesh.boundingSphere = T.sphere; mesh.boundingBox = null;
    mesh.castShadow = true;
    mesh.scale.setScalar(1 / sc);
    const g = new THREE.Group(); g.name = "beast:" + id; g.add(mesh);
    const D = T.D, k = 1 / sc;
    g.userData.beast = { id: id, T: T, D: D, mesh: mesh, group: g, bones: bones, lod: 0, seed: ++seq };
    if (D.dentition) poseMouth(g.userData.beast, 0);
    if (T.sculpt) CBZ.animalMesh.dress(g.userData.beast, look || {});
    if (D.saddle) g.userData.saddle = { x: D.saddle.x * k, y: D.saddle.y * k, width: D.saddle.width * k };
    return g;
  }
  /* some bones' skin as a plain mesh standing where it stood (a pelt hood is
     the head, the ears and the horns) */
  function piece(g, want) {
    const rig = g && g.userData && g.userData.beast; if (!rig) return null;
    const src = rig.T.geo[0], SI = src.attributes.skinIndex.array, SW = src.attributes.skinWeight.array, I = src.index.array, out = [];
    const ok = function (i) { let s = 0; for (let k = 0; k < 4; k++) if (want.indexOf(SI[i * 4 + k]) >= 0) s += SW[i * 4 + k]; return s > 0.5; };
    for (let t = 0; t < I.length; t += 3) if (ok(I[t]) && ok(I[t + 1]) && ok(I[t + 2])) out.push(I[t], I[t + 1], I[t + 2]);
    if (!out.length) return null;
    const c = new THREE.BufferGeometry(), map = new Map();
    for (const i of out) if (!map.has(i)) map.set(i, map.size);
    for (const a of ["position", "normal", "color", "fur", "uv"]) { const A = src.attributes[a]; if (!A) continue; const s = A.itemSize, B = new Float32Array(map.size * s); map.forEach(function (n, o) { for (let q = 0; q < s; q++) B[n * s + q] = A.array[o * s + q]; }); c.setAttribute(a, new THREE.BufferAttribute(B, s)); }
    c.setIndex(out.map(function (i) { return map.get(i); })); c.computeBoundingBox(); c.computeBoundingSphere();
    const m = new THREE.Mesh(c, rig.T.mat || furMat()); m.scale.copy(rig.mesh.scale); m.name = "beast-piece";
    return m;
  }
  // Two interior bones inherit the skull and mandible. As the lips meet,
  // tuck their contents inside the muzzle so a long fang never exits the chin.
  function poseMouth(rig, angle) {
    if (!rig.D.dentition) return;
    const reveal = .02 + .98 * smooth(.02,.195,angle);
    for (let i=0;i<2;i++) {
      const parent = i ? BONE.jaw : BONE.head, joint = rig.D.j[NB+i], base = rig.D.j[parent];
      const m = rig.bones[NB+i].matrixWorld, e = m.elements;
      m.copy(rig.bones[parent].matrixWorld);
      for (let k=0;k<3;k++) {
        e[12+k] += e[k]*(joint[0]-base[0]) + e[4+k]*(joint[1]-base[1]) + e[8+k]*(joint[2]-base[2]);
        e[k]*=reveal; e[4+k]*=reveal; e[8+k]*=reveal;
      }
    }
  }

  // Coordinates in head lengths, x forward, y up. Each arch is anchored
  // to its own bone. Only the soft tissue behind the molars stretches.
  // [back, front, palate at back and front, jaw at back and front,
  //  half width at back and canine, exposed canine length]
  const arches = {
    bear: [.38,.795,-.435,-.365,-.35,-.33,.155,.092,.126],
    cat: [.345,.702,-.517,-.43,-.42,-.42,.194,.126,.162],
    ape: [.41,.805,-.745,-.67,-.68,-.66,.21,.132,.14],
    raccoon: [.40,.889,-.403,-.30,-.315,-.28,.112,.051,.078],
    canid: [.47,.955,-.094,-.072,-.068,-.076,.101,.079,.105]
  };
  const oralColors = { throat:0x310f19, palate:0x642332, gum:0xa74d53, gumEdge:0x77303b,
    lip:0x21161a, tongueBase:0x822e42, tongueTip:0xad505c, root:0xcba875, enamel:0xf4e5c2 };
  function dentition(kind, widthScale, emit) {
    const [back,front,roof0,roof1,jaw0,jaw1,w0,w1,length] = arches[kind];
    const dog = kind === "canid";
    const size = kind === "raccoon" ? .65 : dog ? .78 : 1;
    const x = t => lerp(back,front,t);
    const width = t => lerp(w0,w1,t)*widthScale;
    const roof = t => lerp(roof0,roof1,t);
    const floor = t => lerp(jaw0,jaw1,t);
    // Each ring carries its own jaw weight and tissue colour.
    const ring = (u,v,z,h,w,j,color) => ({u,v,z,h,w,j,color});
    const row = [0,.12,.23,.38,.54,.67,.77,.86,.92,.97,1];
    emit("palate",row.map(t=>ring(x(t),roof(t)+.017,0,.034,width(t)*1.09,0,t<.3?"throat":"palate")),10);
    emit("floor",row.map(t=>ring(x(t),floor(t)-.017,0,.023,width(t)*.99,1,t<.45?"throat":"gumEdge")),10);
    emit("throat",[0,.33,.66,1].map(j=>ring(back+.066,lerp(roof0+.075,jaw0-.044,j),0,.080,w0*widthScale*.99,j,"throat")),10);
    if (!dog) emit("tongue",[0,.26,.52,.76,.91].map(t=>
      ring(x(t),floor(t)+.007,0,.022*size,width(t)*.68,1,t<.35?"tongueBase":"tongueTip")),10);

    for (const side of [-1,1]) {
      emit("cheek",[0,.25,.55,.8,1].map(j=>
        ring(x(.17),lerp(roof0+.060,jaw0-.029,j),side*w0*widthScale*.88,
          .089*size,.035*size,j,j===0||j===1?"gumEdge":"throat")),8);
      for (const j of [0,1]) {
        const dir=j?1:-1, y=j?floor:roof;
        const z=t=>side*width(t)*(j ? .85 : 1);
        // Taper the corners into the cheek and wrap round the incisors.
        // The scalloped gum dips out of sight behind each canine.
        for (const lip of [false,true]) {
          const tissue = row.map(t=>{
            const roll = smooth(.84,1,t), back = smooth(0,.29,t);
            const scallop = .005 * Math.cos(t*37) - .012 * smooth(.64,.79,t);
            const outer = z(t)*(lip ? 1.04 : .91)*(1-.69*roll)*(.74+.26*back);
            const radius = size*(.006+.019*back)*(1-.46*roll);
            const rise = lip ? -.04+.018*Math.sin(t*5)-.025*(1-back) : -.013+scallop;
            return ring(x(t), y(t)+dir*rise, outer, radius, radius*1.32, j,
              lip ? "lip" : t<.32 || t>.9 ? "gumEdge" : "gum");
          });
          emit(lip?"lip":"gum",tissue,8);
        }
        // Broad roots, slightly recurved points and staggered opposing rows.
        function tooth(t,lateral,len,r,canine) {
          const curve=canine ? .25 : .10;
          emit("tooth",(canine?[0,.24,.58,.85,1]:[0,.4,1]).map(f=>{
            const radius=r*(1-.91*Math.pow(f,1.44));
            return ring(x(t)+len*(.07*f-curve*f*f),y(t)+dir*(len*f-.023),
              lateral*(1-.08*f),radius,radius*.85,j,f===0?"root":"enamel");
          }),canine?8:5);
        }
        const canineT=j ? .88 : .775;
        tooth(canineT,z(canineT)*.86,length*(j ? .76 : 1),size*(j ? .027 : .033),true);
        for (let k=0;k<3;k++) {
          const t=.22+k*.16+j*.065;
          tooth(t,z(t)*.85,length*(k===1 ? .57 : .46),size*(k===1 ? .026 : .020),false);
          const inc=1-.018*k-j*.02;
          tooth(inc,side*w1*widthScale*(.095+k*.17),length*.42,size*.013,false);
        }
      }
    }
  }

  const HEAD = [BONE.head, BONE.jaw, BONE.earL, BONE.earR, BONE.lid];

  CBZ.beastKit = { poseMouth, dentition, oralColors, BONE: BONE, NB: NB, NBT: NBT, run: run, make: make, far: far, body: body, piece: piece, HEAD: HEAD, coatMat: coatMat, furMat: furMat,
    mix: mix, shade: shade, smooth: smooth, grain: grain, noise: noise, hash: hash, lerp: lerp, clamp: clamp, mixW: mixW, unit: unit, cross: cross, sub: sub,
    ready: function () { return !!(CBZ.loftKit && CBZ.loftKit.furMaterial && CBZ.quadGait && CBZ.beastMove); }, templates: TPL, Bone: Bone, weld: weld, settle: settle, soak: soak, normals: normals, skin: skin, coatOf: coatOf, painted: function () { while (JOBS.length) { JOBS[0].run(1e9); JOBS.shift(); } } };
})();

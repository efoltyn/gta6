/* ============================================================
   units/kit/sculpt.js — CBZ.sculpt: FORMS CUT FROM VOLUMES, NOT WOUND FROM RINGS.

   A face is not a tube. Here it is written as anatomy: a cranium, a brow, the
   cheekbones, two lip pads, a chin, sockets cut for the eyes; the volumes are
   melted together and skinned as one surface. units/kit/coat.js calls
   rehead() on every body with a row in HEADS before it grows hair on it: the
   old head comes off its bones, this one goes on the same bones (head, jaw,
   ears), in the animal's own tint.

     CBZ.sculpt.skin(field, lo, hi, cell) -> { P, N, I }   surface nets
     CBZ.sculpt.rehead(geo, id, dims, table)
     HEADS[id]   the head's frame: x 0 = where the neck takes it, 1 = the tip
                 of the nose; y up from the axis; z to the side (one side is
                 written, both are made)
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ || (W.CBZ = {});
  const abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ss = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // ---- volumes. E: an ellipsoid [c, r], a = pitched (in the x-y plane), t = turned (about y). C: a tapered limb a -> b.
  // k: how softly it melts into what is there. cut: taken away instead.
  const E = function (c, r, o) { return Object.assign({ e: 1, c: c, r: r, k: 0.05 }, o); };
  const C = function (a, b, ra, rb, o) { return Object.assign({ a: a, b: b, ra: ra, rb: rb, k: 0.05 }, o); };
  function dist(p, x, y, z) {
    if (p.e) {
      x -= p.c[0]; y -= p.c[1]; z -= p.c[2];
      if (p.p) { const c = Math.cos(p.p), s = Math.sin(p.p), q = x * c + y * s; y = y * c - x * s; x = q; }
      if (p.t) { const c = Math.cos(p.t), s = Math.sin(p.t), q = x * c + z * s; z = z * c - x * s; x = q; }
      const r = p.r, ax = x / r[0], ay = y / r[1], az = z / r[2], k0 = hyp(ax, ay, az), k1 = hyp(ax / r[0], ay / r[1], az / r[2]);
      return k1 < 1e-9 ? -min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
    }
    if (p.rg) {                                     // a long head: rings [x, middle, up, down, side] run through smoothly, its section a little square
      if (p.at) { const c = Math.cos(p.at[2]), q = Math.sin(p.at[2]), X = x - p.at[0], Y = y - p.at[1]; x = X * c + Y * q; y = Y * c - X * q; }
      const R = p.rg, n = R.length - 1; let i = 0; while (i < n - 1 && x > R[i + 1][0]) i++; const A = R[max(0, i - 1)], B = R[i], Q = R[i + 1], F = R[min(n, i + 2)], t = clamp((x - B[0]) / (Q[0] - B[0]), 0, 1), t2 = t * t, t3 = t2 * t;
      const at = function (k) { return 0.5 * (2 * B[k] + (Q[k] - A[k]) * t + (2 * A[k] - 5 * B[k] + 4 * Q[k] - F[k]) * t2 + (3 * B[k] - A[k] - 3 * Q[k] + F[k]) * t3); };
      const dy = y - at(1), r = dy > 0 ? at(2) : at(3), w = at(4), end = x < R[0][0] ? (R[0][0] - x) / p.cap[0] : x > R[n][0] ? (x - R[n][0]) / p.cap[1] : 0;
      let q = Math.pow(Math.pow(abs(dy) / r, 2.35) + Math.pow(abs(z) / w, 2.35), 1 / 2.35); if (end) q = hyp(q, end); return (q - 1) * min(r, w) * (end ? min(1, p.cap[end && x > R[0][0] ? 1 : 0] / min(r, w)) : 1);
    }
    const a = p.a, b = p.b, bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], f = p.w || 1; z = a[2] + (z - a[2]) / f;
    const h = clamp(((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz), 0, 1);
    return (hyp(x - a[0] - bx * h, y - a[1] - by * h, z - a[2] - bz * h) - (p.ra + (p.rb - p.ra) * h)) * min(1, f);
  }
  function field(list) {
    const f = function (x, y, z) {
      z = abs(z); let d = 9;
      for (let i = 0; i < list.length; i++) {
        const p = list[i], q = dist(p, x, y, z), k = p.k;
        if (p.cut) { const h = max(0, k - abs(d + q)) / k; d = max(d, -q) + h * h * k * 0.25; }
        else { const h = max(0, k - abs(d - q)) / k; d = min(d, q) - h * h * k * 0.25; }
      }
      return d;
    };
    f.sym = true; return f;
  }
  // ---- naive surface nets, then each point walked onto the true surface
  function skin(f, lo, hi, cell) {
    const sym = f.sym && abs(lo[2] + hi[2]) < 1e-9; if (sym) { const h = Math.ceil(hi[2] / cell - 0.5) + 0.5; lo = [lo[0], lo[1], -h * cell]; hi = [hi[0], hi[1], h * cell]; }
    const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell - 1e-6) + 1;
    const V = new Float32Array(nx * ny * nz), at = function (i, j, k) { return i + nx * (j + ny * k); };
    // whole blocks that lie well inside or well outside are not looked into
    const S = 4, half = cell * (S - 1) / 2, far = half * 1.733 * 1.7 + cell * 1.8;
    for (let k = 0; k < nz; k += S) for (let j = 0; j < ny; j += S) for (let i = 0; i < nx; i += S) {
      if (sym && k * 2 > nz + S) continue;
      const m = f(lo[0] + i * cell + half, lo[1] + j * cell + half, lo[2] + k * cell + half), skip = abs(m) > far, k1 = min(nz, k + S), j1 = min(ny, j + S), i1 = min(nx, i + S);
      for (let c = k; c < k1; c++) for (let b = j; b < j1; b++) for (let a = i; a < i1; a++) V[at(a, b, c)] = skip ? m : f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
    }
    if (sym) for (let k = Math.floor(nz / 2); k < nz; k++) for (let j = 0; j < ny; j++) { const a = at(0, j, k), b = at(0, j, nz - 1 - k); V.copyWithin(a, b, b + nx); }
    const id = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let n = 0, sx = 0, sy = 0, sz = 0;
      const v = [V[at(i, j, k)], V[at(i + 1, j, k)], V[at(i, j + 1, k)], V[at(i + 1, j + 1, k)], V[at(i, j, k + 1)], V[at(i + 1, j, k + 1)], V[at(i, j + 1, k + 1)], V[at(i + 1, j + 1, k + 1)]];
      let m = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) m |= 1 << q; if (m === 0 || m === 255) continue;
      for (let a = 0; a < 8; a++) for (let b = 1; b < 8; b <<= 1) { if (a & b) continue; const c = a | b; if ((v[a] < 0) === (v[c] < 0)) continue; const t = v[a] / (v[a] - v[c]); sx += (a & 1) + (b === 1 ? t : 0); sy += ((a >> 1) & 1) + (b === 2 ? t : 0); sz += ((a >> 2) & 1) + (b === 4 ? t : 0); n++; }
      id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell);
    }
    const quad = function (a, b, c, d, flip) { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = V[at(i, j, k)] < 0;
      if (s !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
      if (s !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
      if (s !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
    }
    const N = new Float32Array(P.length), e = cell * 0.3;
    for (let q = 0; q < P.length; q += 3) for (let it = 0; it < 3; it++) {
      const x = P[q], y = P[q + 1], z = P[q + 2]; let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e); const l = hyp(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (it < 2) { const d = clamp(f(x, y, z), -cell * 0.4, cell * 0.4); P[q] -= gx * d; P[q + 1] -= gy * d; P[q + 2] -= gz * d; } else { N[q] = gx; N[q + 1] = gy; N[q + 2] = gz; }
    }
    return { P: P, N: N, I: I };
  }

  // ---------------------------------------------------------------- the heads
  const CATUP = function (o) {
    const m = o.muz || 1, w = o.wide || 1, ex = o.eye;
    return [
      E([0.22, 0.05, 0], [0.32, 0.25, 0.25 * w]), E([-0.06, -0.02, 0], [0.40, 0.235, 0.215 * w], { k: 0.14, p: 0.35 }), E([0.47, 0.12, 0], [0.24, 0.14, 0.195 * w], { k: 0.08 }), E([0.17, -0.13, 0], [0.24, 0.18, 0.20 * w], { k: 0.1 }),
      E([0.45, -0.065, 0.165 * w], [0.23, 0.165, 0.12], { k: 0.09, t: 0.18 }),                              // cheekbone and the jaw muscle over it
      C([0.55, 0.105, 0], [0.90, 0.03, 0], 0.10, 0.085, { w: 1.22, k: 0.08 }),                              // the long broad bridge
      E([0.865, -0.065, 0.082 * m], [0.135, 0.112, 0.108 * m], { k: 0.04 }),                                // the lip pads
      E([0.70, -0.085, 0.118 * m], [0.17, 0.10, 0.108 * m], { k: 0.09, t: 0.1 }),
      E([ex[0] - 0.045, ex[1] + 0.058, ex[2] - 0.03], [0.10, 0.032, 0.065], { k: 0.05, p: -0.25 }),           // brow
      E([ex[0] + 0.075, ex[1] - 0.005, ex[2] - 0.01], [0.06, 0.045, 0.03], { k: 0.05, cut: 1, t: -0.5 }),     // the hollow in front of the eye
      E(ex, [o.er0, o.er0, o.er0], { k: 0.02, cut: 1 }),
      E([0.975, 0.022, 0], [0.042, 0.042, 0.078], { k: 0.022 }), E([1.002, 0.004, 0.048], [0.022, 0.013, 0.024], { k: 0.012, cut: 1 }),
      E([1.005, -0.085, 0], [0.05, 0.085, 0.006], { k: 0.022, cut: 1 }),                                    // the split under the nose
      E([0.70, -0.425, 0], [0.46, 0.25, 0.42], { k: 0.02, cut: 1 }),                                        // the roof of the mouth
      E([0.40, -0.17, 0.150 * w], [0.275, 0.135, 0.092], { k: 0.035, t: 0.10 }),                            // the cheek, hung over the back of the jaw: the mouth ends under the eye, not at the ear
    ];
  };
  const CATJAW = function (o) { const m = o.muz || 1; return [
    C([0.38, -0.195, 0.095], [0.84, -0.23, 0.036], 0.08, 0.066, { k: 0.08 }), E([0.90, -0.225, 0], [0.085, 0.085, 0.088 * m], { k: 0.06 }), E([0.42, -0.21, 0], [0.2, 0.08, 0.13], { k: 0.08 }),
    E([0.66, 0.02, 0], [0.5, 0.205, 0.42], { k: 0.015, cut: 1 }),
  ]; };
  const EAR = function (r, thin) { return [E([0, 0.42 * r, 0], [thin * r, 0.62 * r, 0.52 * r], { k: 0.02 }), E([0.32 * r, 0.52 * r, 0], [0.34 * r, 0.52 * r, 0.40 * r], { k: 0.03, cut: 1 }), E([0, -0.5 * r, 0], [0.4 * r, 0.4 * r, 0.5 * r], { k: 0.12 * r + 0.01 })]; };
  const cat = function (o) { return Object.assign({ up: CATUP(Object.assign(o, { er0: (o.er || 0.047) * 1.02 })), jaw: CATJAW(o), er: 0.047, gaze: [0.82, 0.08, 0.56], teeth: { x: 0.905, y: -0.15, z: 0.07, h: 0.12, r: 0.021 }, low: { x: 0.865, y: -0.18, z: 0.05, h: 0.085, r: 0.017 }, lip: -0.175, mc: 0.64 }, o); };
  const bearUp = function (o) {
    const n = o.nar || 1, ex = o.eye, d = o.dish;
    return [
      E([0.19, 0.055, 0], [0.31, 0.25, 0.255 * n]), E([-0.08, -0.02, 0], [0.42, 0.25, 0.23 * n], { k: 0.14, p: 0.35 }), E([0.40, 0.105 + d, 0], [0.22, 0.14, 0.18 * n], { k: 0.09 }), E([0.17, -0.12, 0], [0.25, 0.2, 0.215 * n], { k: 0.1 }),
      E([0.38, -0.04, 0.155 * n], [0.24, 0.17, 0.11], { k: 0.1, t: 0.25 }),
      C([0.52, 0.03, 0], [0.90, -0.022, 0], 0.118 * n, 0.082, { k: 0.08 }), E([0.80, -0.07, 0.045], [0.17, 0.075, 0.07], { k: 0.06 }), E([0.60, -0.085, 0.07 * n], [0.17, 0.09, 0.09 * n], { k: 0.09 }),
      E([ex[0] - 0.03, ex[1] + 0.04, ex[2] - 0.02], [0.08, 0.03, 0.05], { k: 0.05 }), E([ex[0] + 0.06, ex[1], ex[2]], [0.07, 0.045, 0.035], { k: 0.05, cut: 1, t: -0.4 }),
      E(ex, [0.027, 0.027, 0.027], { k: 0.015, cut: 1 }),
      E([0.955, -0.004, 0], [0.055, 0.052, 0.066], { k: 0.022 }), E([1.0, -0.008, 0.032], [0.028, 0.018, 0.015], { k: 0.012, cut: 1 }),
      E([0.68, -0.405, 0], [0.5, 0.265, 0.4], { k: 0.02, cut: 1 }), E([0.37, -0.14, 0.135 * n], [0.26, 0.135, 0.095], { k: 0.035, t: 0.14 }),
    ];
  };
  const bearJaw = function (o) { const n = o.nar || 1; return [
    C([0.34, -0.17, 0.09 * n], [0.80, -0.185, 0.025], 0.08, 0.05, { k: 0.08 }), E([0.84, -0.18, 0], [0.09, 0.055, 0.06], { k: 0.05 }), E([0.38, -0.19, 0], [0.2, 0.08, 0.13 * n], { k: 0.08 }),
    E([0.62, 0.03, 0], [0.5, 0.178, 0.4], { k: 0.015, cut: 1 }),
  ]; };
  const bear = function (o) { return Object.assign({ up: bearUp(o), jaw: bearJaw(o), er: 0.026, gaze: [0.8, 0.1, 0.6], teeth: { x: 0.84, y: -0.115, z: 0.05, h: 0.09, r: 0.018 }, low: { x: 0.81, y: -0.15, z: 0.036, h: 0.07, r: 0.015 }, lip: -0.137, mc: 0.60 }, o); };

  /* ---- paint. Colours are screen colours. q: x y z(abs) of the spot, n: its normal, B: the crown's own tint.
     Answers [colour, hair]: hair is a share of the coat's length, 0 bare, below 0 bare and wet. */
  const mix = function (a, b, t) { t = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const hx = function (h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; };
  const wob = function (x, y, z) { return Math.sin(x * 41 + y * 13) * 0.5 + Math.sin(y * 57 - z * 31) * 0.3 + Math.sin(x * 97 + z * 71) * 0.2; };
  function face(H, q, n, B, part) {                     // what every face shares: hide of the nose, lips, the rims of the eyes, the mouth inside
    const P = H.paint, x = q[0], y = q[1], z = q[2], w = wob(x, y, z); let c = P.coat(x, y, z, B, w, part), h = P.hair ? P.hair(x, y, z, part) : clamp(1.05 - x * 1.0, 0.10, 1);
    const ey = hyp(x - H.eye[0], (y - H.eye[1]) * 1.25, z - H.eye[2]) / H.er;
    if (part === "up") {
      if (h > 0) h *= 0.12 + 0.88 * ss(1.1, H.er < 0.03 ? 6 : 3.2, ey);                                          // short round the eye, or the brow falls over it
      if (ey < 1.9) { const t = (1 - ss(1.1, H.mb ? 1.3 : 1.5, ey + w * 0.12)) * (H.mb ? 0.5 : 0.75); c = mix(c, hx(P.rim), t); h *= 1 - t; }
      if (n[1] < -0.55 && y < H.lip + 0.03 && x > (H.mb || 0.3) && x < 0.97 && z < (H.mz || 9) && (H.mb || x > H.mc + 0.03 || y > H.lip - 0.015)) return [hx(0x6d2f30), -0.5];
      const lip = ss(H.lip + 0.032, H.lip + 0.008, y) * (H.mb ? 0.8 * ss(H.mb, H.mb + 0.08, x) : ss(H.mc - 0.03, H.mc + 0.03, x) * ss(H.lip - 0.045, H.lip - 0.02, y)); if (lip > 0) { c = mix(c, hx(P.lip), lip); h *= 1 - lip; }
      const nose = 1 - ss(0.0, 0.012, H.noseD(x, y, z) + w * 0.002); if (nose > 0) { c = mix(c, hx(P.nose), nose); h = nose > 0.4 ? -0.7 : h; if (!H.mb && z > 0.028 && z < 0.06 && x > 0.985 && y < 0.02 && y > -0.02) c = hx(0x0c0706); }
    } else if (part === "jaw") {
      if (n[1] > 0.5 && x > (H.mb || 0.3) && z < (H.mz || 9)) return [H.mb ? mix(hx(0x4a2324), hx(0x5c2f2e), z * 8) : mix(hx(0x7a3636), hx(0x8f4a48), z * 8), -0.5];
      const lip = ss(H.lip - 0.035, H.lip - 0.012, y) * ss(0.4, 0.5, x); if (lip > 0) { c = mix(c, hx(P.lip), lip); h *= 1 - lip; }
    }
    return [c, h];
  }
  const WHITE = hx(0xf1ebdf);
  const lionP = { nose: 0x7d4d42, lip: 0x1a120e, rim: 0x17100c, earBack: 0x2b2119, earIn: 0xd8c8a8, iris: 0xc98f22, pupil: "round", coat: function (x, y, z, B, w, part) {
    let c = mix(B, [B[0] * 0.86, B[1] * 0.78, B[2] * 0.68], ss(0.10, 0.2, y) * 0.5 + ss(0.75, 0.95, x) * ss(-0.02, 0.03, y) * 0.5);
    c = mix(c, WHITE, part === "jaw" ? 0.85 * ss(0.4, 0.75, x) + 0.2 : ss(0.70, 0.82, x + w * 0.02) * ss(0.02, -0.03, y));                     // white lip pads and chin
    c = mix(c, WHITE, 0.75 * (1 - ss(0.03, 0.055, hyp(x - 0.66, y - 0.035, (z - 0.16) * 0.8))));                                             // pale under the eye
    if (part === "up" && x > 0.79 && x < 0.95 && y < -0.02 && y > -0.12) { const r = (y + 0.03) / -0.026, k = Math.round(r), s = Math.abs(r - k), t = (x + k * 0.012) / 0.034; if (k >= 0 && k < 4) c = mix(c, hx(0x3a2a1e), (1 - ss(0.16, 0.3, hyp(s, (t - Math.round(t)) * 1.3))) * 0.85); }   // the whisker rows
    return c; } };
  const tigerP = { nose: 0xb97368, lip: 0x120d0b, rim: 0x0f0b0a, earBack: 0x15110f, earIn: 0xe8e0d0, iris: 0xd0a030, pupil: "round", coat: function (x, y, z, B, w, part) {
    let c = B; const wh = max(ss(0.74, 0.83, x + w * 0.015) * ss(0.03, -0.02, y), ss(-0.02, -0.09, y - 0.25 * (z - 0.1)) * ss(0.13, 0.17, z), 1 - ss(0.04, 0.062, hyp(x - 0.575, (y - 0.165) * 1.1, z - 0.11)), (1 - ss(0.03, 0.05, hyp(x - 0.67, y - 0.03, z - 0.17))) * 0.9, part === "jaw" ? 1 : 0);
    c = mix(c, WHITE, wh); if (part === "jaw") return c;
    const ink = function (v, lo, hi) { return 1 - ss(lo, hi, v); }; let b = 0;
    // the forehead: bars bowed over the crown, broken at the middle; the cheek: arcs that ring the ruff
    if (x < 0.56 && y > 0.03) { const u = (x + z * z * 2.6 + w * 0.008) / 0.075, g = abs(u - Math.round(u)); b = max(b, ink(g, 0.13, 0.24) * ss(0.15, 0.24, z + 0.08 + (Math.round(u) & 1) * 0.1) * ss(0.62, 0.54, x) * ss(0.03, 0.07, y)); b = max(b, ink(abs(z - 0.018 - (0.5 - x) * 0.05), 0.006, 0.014) * ss(0.30, 0.36, x) * ss(0.54, 0.48, x)); }
    if (z > 0.12 && x < 0.56) { const r = hyp(x - 0.70, y - 0.04) + w * 0.008, u = (r - 0.19) / 0.082, g = abs(u - Math.round(u)); b = max(b, ink(g, 0.14, 0.27) * ss(0.12, 0.155, z) * ss(0.11, 0.05, y) * (Math.round(u) >= 0 ? 1 : 0)); }
    b = max(b, ink(hyp((x - 0.71) * 0.5, y - 0.07, (z - 0.125) * 1.4), 0.014, 0.026));
    return mix(c, hx(0x14100e), b * 0.95); } };
  const spotP = function (o) { return Object.assign({ nose: 0x2a1d1a, lip: 0x120d0b, rim: 0x0e0a09, earBack: 0x2a231d, earIn: 0xe8e0d0, iris: 0xb07a22, pupil: "round", coat: function (x, y, z, B, w, part) {
    let c = mix(B, WHITE, max(ss(0.72, 0.8, x + w * 0.015) * ss(0.03, -0.02, y), ss(-0.05, -0.11, y), (1 - ss(0.03, 0.05, hyp(x - 0.68, y - 0.03, z - 0.16))) * 0.8, part === "jaw" ? 1 : 0)); if (part === "jaw") return c;
    let b = 0; const g = 0.052, i = Math.round(x / g), kx = i * g, off = (i & 1) * 0.5, j = Math.round(y / g - off), ky = (j + off) * g, h = Math.sin(i * 12.9 + j * 78.2) * 43758.5; const f = h - Math.floor(h);
    if (x < 0.66 && hyp(x - H0[0], y - H0[1], z - H0[2]) > 0.08) b = (1 - ss(0.2, 0.34, hyp(x - kx - (f - 0.5) * 0.02, y - ky) / g / (0.6 + f * 0.5))) * ss(-0.14, -0.05, y);
    if (o.tear) { const t = clamp((x - 0.655) / 0.13, 0, 1), ty = 0.055 - 0.19 * t * (0.6 + 0.4 * t); if (x > 0.65 && x < 0.80 && z < 0.2) b = max(b, 1 - ss(0.010, 0.019, abs(y - ty) * 0.9)); }
    return mix(c, hx(o.ink || 0x15100d), b); } }, o); }, H0 = [0.61, 0.075, 0.165];
  const bearP = function (o) { return Object.assign({ dark: 0.82, nose: 0x17110f, lip: 0x1b1311, rim: 0x120d0b, earBack: null, earIn: null, iris: 0x3b2212, pupil: "round", coat: function (x, y, z, B, w) { const m = ss(0.50, 0.72, x + w * 0.02); return mix(B, o.muz ? hx(o.muz) : [B[0] * 1.12, B[1] * 1.05, B[2] * 0.95], m * (o.muz ? 0.9 : 0.7)); } }, o); };
  const HEADS = {
    lion: cat({ eye: [0.61, 0.078, 0.168], wide: 1.02, muz: 1.1, ear: [0.13, 0.275, 0.21, 0.135], paint: lionP }),
    bengal_tiger: cat({ eye: [0.61, 0.08, 0.172], wide: 1.12, muz: 1.08, ear: [0.12, 0.225, 0.185, 0.12], paint: tigerP }),
    cheetah: cat({ eye: [0.61, 0.078, 0.163], wide: 0.98, muz: 0.86, er: 0.055, ear: [0.14, 0.215, 0.18, 0.105], paint: spotP({ tear: 1 }) }),
    snow_leopard: cat({ eye: [0.61, 0.08, 0.166], wide: 1.06, muz: 0.95, er: 0.052, ear: [0.12, 0.215, 0.19, 0.09], paint: spotP({ ink: 0x4a4540, nose: 0x8a6058, iris: 0x9aa58a, earBack: 0x6d675f }) }),
    brown_bear: bear({ eye: [0.535, 0.085, 0.135], dish: 0.03, ear: [0.09, 0.235, 0.20, 0.105], paint: bearP({}) }),
    black_bear: bear({ eye: [0.535, 0.075, 0.13], dish: 0.0, nar: 0.94, ear: [0.09, 0.235, 0.18, 0.115], paint: bearP({ muz: 0x8a6338 }) }),
    polar_bear: bear({ eye: [0.52, 0.07, 0.115], dish: -0.02, nar: 0.82, ear: [0.06, 0.205, 0.165, 0.075], paint: bearP({ dark: 1 }) }),
  };
  HEADS.white_lion = Object.assign({}, HEADS.lion, { paint: Object.assign({}, lionP, { nose: 0xb77d72, earBack: 0xb7a88c, iris: 0x8fb0bc, lip: 0x5a4038 }) });
  // ---- the gorilla: metres of a silverback, brought into the head's frame (0 = the nape, 1 = the lips)
  const G = function (l) { return l.map(function (p) { const m = function (v) { return [(v[0] + 0.10) / 0.30, v[1] / 0.30, v[2] / 0.30]; }, q = Object.assign({}, p, { k: p.k / 0.30 }); if (p.e) { q.c = m(p.c); q.r = p.r.map(function (v) { return v / 0.30; }); } else { q.a = m(p.a); q.b = m(p.b); q.ra /= 0.30; q.rb /= 0.30; } return q; }); };
  HEADS.gorilla = {
    frame: function (D) { return { hp: { x: (0.50 - 0.10 * 1.2) * D.k, y: 1.145 * D.k }, u: { x: 1, y: 0 }, L: 0.30 * D.k * (D.k > 0.9 ? 1.2 : 1.12) }; }, lo: [-0.36, -0.42, -0.5], hi: [1.1, 0.95, 0.5],
    up: G([
      E([-0.01, 0.065, 0], [0.12, 0.11, 0.108]), E([-0.10, 0.02, 0], [0.12, 0.13, 0.13], { k: 0.06 }), E([-0.035, 0.165, 0], [0.095, 0.075, 0.045], { k: 0.07, p: -0.25 }), E([0.005, 0.05, 0.075], [0.085, 0.09, 0.045], { k: 0.04 }),
      E([0.075, 0.0, 0], [0.07, 0.09, 0.078], { k: 0.04 }), E([0.055, -0.02, 0.065], [0.06, 0.06, 0.04], { k: 0.04 }),
      C([0.092, 0.082, 0.02], [0.062, 0.072, 0.088], 0.026, 0.021, { k: 0.022 }), E([0.095, 0.082, 0], [0.026, 0.024, 0.03], { k: 0.02 }),
      E([0.122, 0.040, 0.044], [0.034, 0.021, 0.026], { k: 0.02, cut: 1 }),
      E([0.135, -0.048, 0], [0.06, 0.055, 0.074], { k: 0.035 }), E([0.160, -0.066, 0], [0.036, 0.030, 0.062], { k: 0.02 }),
      E([0.135, 0.012, 0], [0.034, 0.035, 0.020], { k: 0.02 }), E([0.163, -0.012, 0.026], [0.025, 0.022, 0.023], { k: 0.012 }), E([0.187, -0.014, 0.022], [0.016, 0.011, 0.012], { k: 0.006, cut: 1 }), E([0.19, 0.004, 0], [0.012, 0.02, 0.005], { k: 0.01, cut: 1 }),
      E([0.084, 0.043, 0.045], [0.0158, 0.0158, 0.0158], { k: 0.004, cut: 1 }),
      E([0.12, -0.225, 0], [0.20, 0.135, 0.2], { k: 0.006, cut: 1 }), E([0.045, -0.085, 0.066], [0.062, 0.052, 0.034], { k: 0.012, t: 0.25 }),
    ]),
    jaw: G([E([0.10, -0.112, 0], [0.082, 0.040, 0.068]), E([0.145, -0.105, 0], [0.038, 0.034, 0.052], { k: 0.02 }), C([0.0, -0.05, 0.08], [0.10, -0.11, 0.05], 0.036, 0.03, { k: 0.03 }), E([0.10, 0.055, 0], [0.26, 0.146, 0.22], { k: 0.005, cut: 1 })]),
    eye: [0.612, 0.143, 0.150], er: 0.052, gaze: [0.93, -0.02, 0.36], teeth: { x: 0.875, y: -0.275, z: 0.12, h: 0.13, r: 0.028 }, low: { x: 0.85, y: -0.30, z: 0.10, h: 0.10, r: 0.024 }, lip: -0.29, mc: 0.66, mz: 0.15, ear: [0.26, 0.05, 0.37, 0.085], lay: 1.1,
    noseD: function () { return 1; },
    paint: { nose: 0x1d1a19, lip: 0x0f0c0c, rim: 0x0c0a0a, earBack: 0x1c1918, earIn: 0x221e1d, iris: 0x4a2611, own: 1,
      hair: function (x, y, z, part) { const bare = ss(0.36, 0.56, x + 0.18 * (0.2 - z) - 0.35 * max(0, abs(y - 0.05) - 0.24) + wob(x, y, z) * 0.015) * ss(0.40, 0.31, y + wob(x, y, z) * 0.012); return part === "jaw" ? 1 - ss(0.45, 0.6, x) : (1 - bare) * (1 - 0.72 * ss(0.40, 0.52, x)); },
      coat: function (x, y, z, B, w, part) { const h = part === "lid" ? 0 : HEADS.gorilla.paint.hair(x, y, z, part), skinC = mix(hx(0x1f1b1b), hx(0x322c2b), clamp(0.5 + w * 0.5, 0, 1)); return mix(skinC, mix(B, hx(0x5e3320), ss(0.22, 0.42, y) * ss(0.62, 0.3, x) * 0.85), h); } },
  };
  // ---- the hoofed: written in metres of the grown male, d down the face from the poll, h toward the brow
  const HOOF = function (o) {
    const L = o.L, sc = function (v) { return v / L; }, S3 = function (l) { return l.map(function (p) { const q = Object.assign({}, p, { k: p.k / L }); if (p.e) { q.c = p.c.map(sc); q.r = p.r.map(sc); } else if (p.rg) { q.rg = p.rg.map(function (r) { return r.map(sc); }); q.cap = p.cap.map(sc); } else { q.a = p.a.map(sc); q.b = p.b.map(sc); q.ra /= L; q.rb /= L; } return q; }); };
    const rings = function (l, cap) { return { rg: l.map(function (r) { const c = (r[1] + r[2]) / 2; return [r[0], c, r[1] - c, c - r[2], r[3]]; }), cap: cap, k: 0.02 }; };
    const e = o.eye, r = o.er, n = o.nos, hole = E([n[0] + n[3] * 0.35, n[1], n[2] + n[4] * 0.62], [n[3] * 0.62, n[3] * 0.40, n[4] * 0.95], { k: 0.007, cut: 1, t: -0.45, p: 0.5 }), end = o.head[o.head.length - 1][0] + o.cap, mb = o.mouth, lip = o.lip, gz = o.gaze || [0.42, 0.10, 0.90];
    const up = S3([rings(o.head, [0.07, o.cap])].concat(o.up || [], [
      E([e[0], e[1] + r * 0.35, e[2] - r * 0.75], [r * 2.0, r * 1.35, r * 0.95], { k: 0.026 }), C([e[0] - r * 1.3, e[1] + r * 1.15, e[2] - r * 0.25], [e[0] + r * 1.1, e[1] + r * 1.05, e[2] - r * 0.3], r * 0.42, r * 0.34, { k: 0.014 }),     // the socket stands out, a lid of bone over it
      E([e[0] - r * 2.6, e[1] + r * 1.3, e[2] - r * 0.6], [r * 1.5, r * 0.8, r * 0.9], { k: 0.025, cut: 1 }), E([e[0], e[1], e[2]], [r * 1.13, r * 1.13, r * 1.13], { k: 0.003, cut: 1 }), C(e, [e[0] + gz[0] * r * 1.8, e[1] + gz[1] * r * 1.8, e[2] + gz[2] * r * 1.8], r * 1.08, r * 1.15, { k: 0.004, cut: 1 }),
      E([n[0], n[1], n[2]], [n[3] * 1.25, n[3] * 0.95, n[4] * 1.1], { k: 0.018 }), hole,
      E([(mb + end) / 2 + 0.06, lip - 0.16, 0], [(end - mb) / 2 + 0.075, 0.16, 0.3], { k: 0.006, cut: 1 }),
    ]));
    const jaw = S3([rings(o.jaw, [0.03, 0.02]), E([(mb + end) / 2, lip + 0.143, 0], [0.4, 0.14, 0.3], { k: 0.006, cut: 1 })]), h1 = S3([hole])[0], pad = o.pad ? S3([o.pad])[0] : null;
    return { L: L, frame: function (D) { return { hp: D.headP, u: D.u, L: L * D.Hs }; }, up: up, jaw: jaw, lo: [-0.2, -0.52, -0.46], hi: [end / L + 0.05, 0.36, 0.46], jawLo: [(mb - 0.12) / L, -0.5, -0.3], jawHi: [end / L + 0.02, lip / L + 0.03, 0.3],
      eye: e.map(sc), er: r / L, gaze: o.gaze || [0.42, 0.10, 0.90], lip: lip / L, mb: mb / L, ear: [o.ear.at[0] / L, o.ear.at[1] / L, o.ear.at[2] / L, o.ear.len / 2 / L], earDir: o.ear.dir, earCup: o.ear.cup, earW: o.ear.w / (o.ear.len / 2), sample: 1,
      noseD: function (x, y, z) { return pad ? dist(pad, x, y, z) : 1; },
      paint: { nose: o.nose || 0x14100e, lip: o.lipC || 0x1c1512, rim: 0x120d0a, earBack: null, earIn: o.earIn || null, iris: 0x0d0704,
        hair: o.hair || function (x) { return 0.55 - 0.45 * ss(0.3, 0.85, x); },
        coat: function (x, y, z, B, w) { const q = dist(h1, x, y, z) * L; let c = mix(B, [B[0] * 0.72, B[1] * 0.70, B[2] * 0.70], 0.45 * (1 - ss(0.01, 0.045, abs(x - e[0] / L - 0.07) * L + abs(z - e[2] / L) * L * 0.7))); return mix(c, hx(0x090605), 1 - ss(0.001, 0.007, q)); } } };
  };
  HEADS.horse = HOOF({ L: 0.62, cap: 0.022, lip: -0.040, mouth: 0.47,
    head: [[-0.05, 0.070, -0.08, 0.070], [0.03, 0.084, -0.125, 0.082], [0.10, 0.084, -0.15, 0.084], [0.18, 0.077, -0.15, 0.084], [0.26, 0.063, -0.115, 0.070], [0.34, 0.050, -0.088, 0.054], [0.43, 0.042, -0.072, 0.046], [0.51, 0.043, -0.064, 0.050], [0.57, 0.040, -0.062, 0.052], [0.605, 0.022, -0.055, 0.044]],
    jaw: [[0.36, -0.03, -0.092, 0.030], [0.45, -0.035, -0.090, 0.036], [0.52, -0.037, -0.093, 0.040], [0.57, -0.040, -0.094, 0.040], [0.60, -0.045, -0.078, 0.030]],
    up: [E([0.13, -0.085, 0.050], [0.100, 0.090, 0.036], { k: 0.035 }), C([0.25, -0.010, 0.070], [0.39, -0.016, 0.046], 0.012, 0.007, { k: 0.018 }), E([0.33, -0.055, 0.062], [0.075, 0.025, 0.018], { k: 0.03, cut: 1 })],
    eye: [0.205, 0.030, 0.075], er: 0.021, nos: [0.578, 0.010, 0.040, 0.026, 0.016], ear: { at: [-0.012, 0.062, 0.046], dir: [-0.42, 0.88, 0.16], cup: [0.55, 0.25, 0.8], len: 0.155, w: 0.034 }, earIn: 0x3a2c24, hair: function () { return 0.35; } });
  HEADS.bison = HOOF({ L: 0.62, cap: 0.025, lip: -0.062, mouth: 0.42,
    head: [[-0.08, 0.17, -0.19, 0.17], [0.02, 0.19, -0.19, 0.195], [0.13, 0.17, -0.17, 0.19], [0.24, 0.132, -0.15, 0.160], [0.36, 0.092, -0.135, 0.122], [0.46, 0.074, -0.115, 0.104], [0.54, 0.068, -0.10, 0.104], [0.59, 0.040, -0.085, 0.088]],
    jaw: [[0.30, -0.06, -0.150, 0.075], [0.42, -0.055, -0.135, 0.070], [0.51, -0.058, -0.122, 0.070], [0.565, -0.062, -0.108, 0.055]],
    up: [E([0.20, -0.09, 0.105], [0.13, 0.085, 0.055], { k: 0.05 }), C([0.27, 0.0, 0.135], [0.40, -0.01, 0.095], 0.022, 0.014, { k: 0.03 })],
    eye: [0.262, 0.038, 0.146], er: 0.021, nos: [0.572, 0.005, 0.066, 0.026, 0.022], pad: E([0.605, 0.0, 0], [0.045, 0.045, 0.085]), ear: { at: [0.1, -0.03, 0.165], dir: [-0.25, -0.18, 0.95], cup: [0.8, -0.2, 0.3], len: 0.15, w: 0.046 },
    hair: function (x, y) { return 0.03 + 0.55 * ss(0.55, 0.18, x) * ss(-0.35, 0.1, y); } });
  HEADS.moose = HOOF({ L: 0.74, cap: 0.028, lip: -0.098, mouth: 0.47,
    head: [[-0.06, 0.115, -0.13, 0.105], [0.04, 0.125, -0.145, 0.120], [0.14, 0.115, -0.145, 0.115], [0.24, 0.086, -0.135, 0.090], [0.34, 0.070, -0.122, 0.072], [0.44, 0.076, -0.118, 0.070], [0.54, 0.096, -0.122, 0.080], [0.62, 0.094, -0.135, 0.086], [0.68, 0.062, -0.150, 0.080], [0.72, 0.010, -0.145, 0.062]],
    jaw: [[0.36, -0.09, -0.150, 0.040], [0.46, -0.092, -0.155, 0.046], [0.56, -0.096, -0.162, 0.050], [0.625, -0.10, -0.150, 0.040]],
    up: [E([0.14, -0.095, 0.070], [0.12, 0.080, 0.045], { k: 0.045 }), C([0.24, 0.0, 0.085], [0.42, -0.02, 0.055], 0.017, 0.010, { k: 0.025 }), E([0.665, -0.115, 0.045], [0.055, 0.05, 0.045], { k: 0.03 })],
    eye: [0.190, 0.045, 0.098], er: 0.021, nos: [0.675, -0.012, 0.070, 0.034, 0.018], pad: E([0.745, -0.06, 0], [0.018, 0.03, 0.022]), ear: { at: [0.02, 0.05, 0.095], dir: [-0.55, 0.45, 0.70], cup: [0.7, -0.1, 0.6], len: 0.27, w: 0.062 }, earIn: 0x4a4038 });
  HEADS.elk = HOOF({ L: 0.54, cap: 0.022, lip: -0.040, mouth: 0.36,
    head: [[-0.05, 0.10, -0.11, 0.095], [0.04, 0.104, -0.118, 0.102], [0.13, 0.090, -0.112, 0.096], [0.21, 0.070, -0.096, 0.074], [0.31, 0.050, -0.078, 0.053], [0.41, 0.042, -0.066, 0.047], [0.475, 0.038, -0.058, 0.047], [0.51, 0.016, -0.050, 0.038]],
    jaw: [[0.28, -0.03, -0.092, 0.032], [0.38, -0.034, -0.084, 0.034], [0.45, -0.037, -0.078, 0.034], [0.49, -0.040, -0.068, 0.026]],
    up: [E([0.12, -0.075, 0.060], [0.10, 0.065, 0.038], { k: 0.035 }), C([0.20, 0.0, 0.074], [0.33, -0.01, 0.046], 0.012, 0.008, { k: 0.02 })],
    eye: [0.158, 0.036, 0.081], er: 0.020, nos: [0.482, 0.006, 0.034, 0.021, 0.013], pad: E([0.525, 0.002, 0], [0.034, 0.032, 0.042]), ear: { at: [0.03, 0.05, 0.078], dir: [-0.50, 0.55, 0.67], cup: [0.7, -0.05, 0.6], len: 0.20, w: 0.048 }, earIn: 0x4a3c2c });
  HEADS.caribou = HOOF({ L: 0.45, cap: 0.022, lip: -0.038, mouth: 0.30,
    head: [[-0.04, 0.084, -0.09, 0.080], [0.04, 0.088, -0.095, 0.088], [0.11, 0.078, -0.092, 0.084], [0.18, 0.062, -0.082, 0.066], [0.27, 0.047, -0.068, 0.051], [0.35, 0.045, -0.062, 0.052], [0.40, 0.038, -0.056, 0.050], [0.43, 0.014, -0.048, 0.040]],
    jaw: [[0.23, -0.028, -0.082, 0.030], [0.32, -0.032, -0.077, 0.034], [0.38, -0.036, -0.074, 0.034], [0.41, -0.038, -0.062, 0.026]],
    up: [E([0.10, -0.06, 0.050], [0.085, 0.055, 0.034], { k: 0.03 }), C([0.17, 0.0, 0.066], [0.28, -0.01, 0.044], 0.011, 0.007, { k: 0.02 })],
    eye: [0.135, 0.030, 0.071], er: 0.018, nos: [0.402, 0.004, 0.034, 0.019, 0.012], ear: { at: [0.03, 0.04, 0.066], dir: [-0.50, 0.40, 0.76], cup: [0.7, -0.05, 0.6], len: 0.13, w: 0.040 }, hair: function (x) { return 0.55 - 0.25 * ss(0.3, 0.85, x); } });
  const g4 = [-0.052, -0.018, 0.016, 0.048];
  // the horse's trunk, neck and upper legs in one skin (metres of a gelding); from the elbow and the stifle down, the mane and the tail stay as lofted
  const mid = function (l) { return l.map(function (r) { const c = (r[1] + r[2]) / 2; return [r[0], c, r[1] - c, c - r[2], r[3]]; }); };
  const horseNeck = []; for (let i = -1; i <= 8; i++) { const t = i / 8, q = max(0, t), g = function (a, b, p) { return a + (b - a) * Math.pow(q, p); }; horseNeck.push([t * 0.73, Math.sin(Math.PI * q) * 0.035, g(0.25, 0.12, 0.8), g(0.22, 0.115, 0.7), g(0.175, 0.088, 0.85)]); }
  const trunkW = function (x) { const p = clamp((0.30 - x) / 0.75, 0, 1); return [["pelvis", p], ["chest", 1 - p]]; };
  const neckW = function (x, y) { const t = ((x - 0.70) * 0.606 + (y - 1.40) * 0.796) / 0.73, K = [[-0.12, "chest"], [0.18, "neck"], [0.5, "neck1"], [0.82, "neck2"], [1.05, "head"]]; for (let i = 0; i < 4; i++) if (t < K[i + 1][0] || i === 3) { const f = clamp((t - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1); return [[K[i][1], 1 - f], [K[i + 1][1], f]]; } };
  const BODIES = {
    horse: { scale: function (D) { return D.H; }, soft: 0.07, over: 1, parts: [
      { cell: 0.034, lo: [-1.02, 0.66, -0.42], hi: [1.30, 2.16, 0.42], v: [
        { rg: mid([[-0.90, 1.44, 1.14, 0.11], [-0.80, 1.545, 1.02, 0.20], [-0.66, 1.595, 0.98, 0.250], [-0.50, 1.590, 0.98, 0.262], [-0.32, 1.555, 0.945, 0.268], [-0.11, 1.525, 0.89, 0.290], [0.08, 1.515, 0.855, 0.300], [0.24, 1.535, 0.835, 0.286], [0.38, 1.575, 0.845, 0.256], [0.50, 1.600, 0.88, 0.226], [0.62, 1.56, 0.93, 0.200], [0.74, 1.46, 0.99, 0.170], [0.80, 1.38, 1.05, 0.135]]), cap: [0.05, 0.06], k: 0.05, wt: trunkW },
        { rg: horseNeck, at: [0.70, 1.40, 0.92], cap: [0.10, 0.06], k: 0.11, wt: neckW },
        E([0.50, 1.32, 0.150], [0.15, 0.25, 0.085], { p: -0.45, k: 0.06, wt: function () { return [["chest", 0.6], ["fu", 0.4]]; } }),                 // the shoulder blade and what lies over it
        E([0.60, 1.06, 0.165], [0.135, 0.17, 0.080], { k: 0.06, on: "fu" }), C([0.72, 1.12, 0.140], [0.72, 0.80, 0.135], 0.105, 0.078, { k: 0.06, on: "fu" }),
        E([0.77, 1.12, 0.075], [0.085, 0.15, 0.080], { k: 0.05, on: "chest" }), E([0.60, 0.93, 0.05], [0.16, 0.085, 0.08], { k: 0.05, on: "chest" }),       // the breast, in two halves
        E([-0.50, 1.40, 0.140], [0.20, 0.17, 0.110], { k: 0.06, wt: function () { return [["pelvis", 0.8], ["hu", 0.2]]; } }), E([-0.68, 1.22, 0.140], [0.17, 0.26, 0.105], { k: 0.06, wt: function () { return [["pelvis", 0.45], ["hu", 0.55]]; } }),
        C([-0.58, 1.18, 0.155], [-0.575, 0.84, 0.150], 0.165, 0.098, { k: 0.06, on: "hu" }), E([-0.44, 1.04, 0.150], [0.10, 0.18, 0.080], { k: 0.06, on: "hu" }),
        E([-0.33, 1.06, 0.13], [0.10, 0.14, 0.09], { k: 0.09, on: "pelvis" }),                                                                       // the flank's fold
      ] },
    ], hair: function () { return 1; } },
    gorilla: { scale: function (D) { return D.k; }, soft: 0.03, parts: [
      { cell: 0.03, lo: [-0.82, -0.02, -0.56], hi: [0.64, 1.42, 0.56], v: [
        E([-0.47, 0.80, 0], [0.23, 0.22, 0.25], { on: "pelvis" }), E([-0.10, 0.86, 0], [0.38, 0.29, 0.30], { on: "spine", k: 0.12 }), E([0.19, 0.98, 0], [0.27, 0.29, 0.34], { on: "chest", k: 0.12 }), E([0.22, 1.13, 0], [0.27, 0.17, 0.28], { on: "chest", k: 0.12, p: 0.2 }),
        C([0.28, 1.12, 0], [0.42, 1.16, 0], 0.19, 0.125, { on: "neck", k: 0.1 }), E([0.03, 0.98, 0.20], [0.25, 0.20, 0.14], { on: "chest", k: 0.1 }), E([0.41, 0.93, 0.115], [0.10, 0.15, 0.13], { on: "chest", k: 0.07 }),
        E([0.29, 1.04, 0.29], [0.165, 0.19, 0.145], { on: "ua", k: 0.08 }), C([0.30, 1.00, 0.30], [0.30, 0.62, 0.32], 0.115, 0.082, { on: "ua", k: 0.06 }), E([0.245, 0.84, 0.32], [0.085, 0.17, 0.085], { on: "ua", k: 0.05 }), E([0.355, 0.87, 0.305], [0.075, 0.13, 0.075], { on: "ua", k: 0.05 }),
        C([0.30, 0.62, 0.32], [0.30, 0.22, 0.34], 0.095, 0.058, { on: "fa", k: 0.05 }), E([0.31, 0.51, 0.33], [0.112, 0.14, 0.105], { on: "fa", k: 0.05 }), E([0.31, 0.17, 0.34], [0.05, 0.07, 0.066], { on: "hd", k: 0.04 }),
        E([-0.50, 0.74, 0.12], [0.17, 0.18, 0.14], { on: "pelvis", k: 0.08 }), C([-0.40, 0.70, 0.15], [-0.27, 0.345, 0.18], 0.155, 0.088, { on: "th", k: 0.08 }), E([-0.29, 0.56, 0.17], [0.10, 0.17, 0.11], { on: "th", k: 0.06 }),
        C([-0.27, 0.345, 0.18], [-0.39, 0.10, 0.20], 0.086, 0.052, { on: "sh", k: 0.05 }), E([-0.36, 0.25, 0.19], [0.075, 0.11, 0.07], { on: "sh", k: 0.05 }), C([-0.42, 0.055, 0.20], [-0.30, 0.05, 0.205], 0.05, 0.042, { on: "ft", w: 1.3, k: 0.04 }),
      ] },
      { cell: 0.0155, two: 1, lo: [0.22, -0.01, 0.23], hi: [0.44, 0.21, 0.44], v: [E([0.325, 0.125, 0.34], [0.045, 0.065, 0.066], { on: "hd" })].concat(g4.map(function (z) { return C([0.350, 0.105, 0.34 + z], [0.375, 0.042, 0.34 + z * 1.08], 0.024, 0.023, { on: "hd", k: 0.012 }); }), g4.map(function (z) { return C([0.375, 0.040, 0.34 + z * 1.08], [0.318, 0.022, 0.34 + z], 0.021, 0.018, { on: "hd", k: 0.008 }); }), [C([0.31, 0.11, 0.285], [0.33, 0.045, 0.27], 0.02, 0.015, { on: "hd", k: 0.015 })]) },
      { cell: 0.018, two: 1, lo: [-0.50, -0.01, 0.06], hi: [-0.12, 0.12, 0.31], v: [C([-0.40, 0.045, 0.20], [-0.27, 0.042, 0.205], 0.043, 0.038, { on: "ft", w: 1.4 })].concat([-0.045, -0.015, 0.015, 0.042].map(function (z, i) { return C([-0.27, 0.035, 0.205 + z], [-0.185 - i * 0.014, 0.022, 0.205 + z * 1.15], 0.024, 0.017, { on: "ft", k: 0.015 }); }), [C([-0.36, 0.032, 0.155], [-0.245, 0.026, 0.105], 0.027, 0.021, { on: "ft", k: 0.03 })]) },
    ], hair: function (x, y, z, ny, o) { if (o > 0) return y < 0.09 || ny < -0.3 ? 0 : 0.35 * ss(0.09, 0.16, y); const pec = ss(0.33, 0.47, x + wob(x, y, z) * 0.02) * ss(1.09, 0.95, y) * ss(0.74, 0.88, y) * ss(0.27, 0.13, z); return (1 - pec) * (y < 0.75 && z > 0.2 && x > 0 ? 1.5 : 1.15); } },
  };
  for (const k in HEADS) { const H = HEADS[k]; if (H.noseD) continue; const nb = H.up.filter(function (p) { return p.e && !p.cut && p.c[0] > 0.94; })[0]; H.noseD = function (x, y, z) { return y < nb.c[1] - nb.r[1] * 1.15 || x < nb.c[0] - nb.r[0] * 0.55 ? 1 : dist(nb, x, y, z); }; }

  // ---------------------------------------------------------------- one head, as pieces in its own frame
  const CUT = new Map();
  function carve(id) {
    if (CUT.has(id)) return CUT.get(id);
    const H = HEADS[id], out = [], phone = !!CBZ.isMobileDevice, cl = (phone ? 0.034 : 0.024) * (H.mb ? 0.8 : 1), e = H.eye, g = H.gaze, gl = hyp(g[0], g[1], g[2]);
    out.push(Object.assign(skin(field(H.up), H.lo || [-0.52, -0.44, -0.36], H.hi || [1.06, 0.36, 0.36], cl), { part: "up", bone: "head" }));
    out.push(Object.assign(skin(field(H.jaw), H.jawLo || H.lo || [0.12, -0.36, -0.24], H.jawHi || (H.hi ? [H.hi[0], -0.02, H.hi[2]] : [0.98, -0.08, 0.24]), cl), { part: "jaw", bone: "jaw" }));
    for (let s = -1; s <= 1; s += 2) {
      // the eye: rings round the way it looks, so the pupil and the iris are true circles
      const P = [], N = [], I = [], col = [], ax = [g[0] / gl, g[1] / gl, s * g[2] / gl], u = [-ax[2], 0, ax[0]], ul = hyp(u[0], u[2]), U = [u[0] / ul, 0, u[2] / ul], V = [ax[1] * U[2], ax[2] * U[0] - ax[0] * U[2], -ax[1] * U[0]], an = [0, 0.30, 0.34, 0.55, 0.78, 0.84, 1.2, 1.7], M = 18;
      for (let i = 0; i < an.length; i++) for (let j = 0; j < M; j++) { const a = an[i], b = j / M * 6.28319, sa = Math.sin(a), ca = Math.cos(a), nx = ax[0] * ca + (U[0] * Math.cos(b) + V[0] * Math.sin(b)) * sa, ny = ax[1] * ca + (V[1] * Math.sin(b)) * sa, nz = ax[2] * ca + (U[2] * Math.cos(b) + V[2] * Math.sin(b)) * sa; P.push(e[0] + nx * H.er, e[1] + ny * H.er, s * e[2] + nz * H.er); N.push(nx, ny, nz); col.push(i < 2 ? "pupil" : i < 5 ? "iris" : "white"); if (i) { const a0 = (i - 1) * M + j, a1 = (i - 1) * M + (j + 1) % M, b0 = i * M + j, b1 = i * M + (j + 1) % M; I.push(a0, b0, a1, a1, b0, b1); } }
      out.push({ P: P, N: N, I: I, col: col, part: "eye", bone: "head" });
      // the lids: a skin over the ball, open along an almond that looks where the eye looks, its corners a little down and in
      const R = H.er, lf = function (x, y, z) { x -= e[0]; y -= e[1]; z -= s * e[2]; const d = hyp(x, y, z), a = x * U[0] + y * U[1] + z * U[2], b = x * V[0] + y * V[1] + z * V[2], c = x * ax[0] + y * ax[1] + z * ax[2], b2 = b + 0.16 * R * (a / R) * -s; const slit = max(-c, hyp(a / 0.86, b2 / 0.58) - R) * 0.58; return max(max(d - R * 1.2, R * 0.97 - d), -slit); };
      out.push(Object.assign(skin(lf, [e[0] - R * 1.4, e[1] - R * 1.4, s * e[2] - R * 1.4], [e[0] + R * 1.4, e[1] + R * 1.4, s * e[2] + R * 1.4], R * (phone ? 0.28 : 0.2)), { part: "lid", bone: "head", slit: function (x, y, z) { x -= e[0]; y -= e[1]; z -= s * e[2]; const a = x * U[0] + y * U[1] + z * U[2], b = x * V[0] + y * V[1] + z * V[2]; return hyp(a / 0.86, (b + 0.16 * a * -s) / 0.58) / R; } }));
      if (H.earDir) {                                             // a long leaf rolled into a cup, on its own bearing
        const r = H.ear[3], w = H.earW, un = function (v) { const l = hyp(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }, Y = un(H.earDir), c0 = H.earCup, cd = c0[0] * Y[0] + c0[1] * Y[1] + c0[2] * Y[2], X = un([c0[0] - Y[0] * cd, c0[1] - Y[1] * cd, c0[2] - Y[2] * cd]), Zx = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
        const f = field([C([0, -0.12 * r, 0], [0, 0.5 * r, 0], 0.40 * w * r, 0.62 * w * r, { k: 0.02 }), E([0, 0.85 * r, 0], [0.62 * w * r, 0.72 * r, w * r], { k: 0.12 * r }), C([0, 1.25 * r, 0], [-0.04 * r, 1.97 * r, 0], 0.60 * w * r, 0.04 * r, { k: 0.14 * r }), E([0.52 * w * r, 0.98 * r, 0], [0.66 * w * r, 0.80 * r, 0.76 * w * r], { k: 0.05 * r, cut: 1 })]);
        const q = skin(f, [-0.9 * w * r, -0.4 * r, -1.2 * w * r], [0.9 * w * r, 2.1 * r, 1.2 * w * r], max(0.10 * r, (phone ? 0.32 : 0.21) * w * r)), inn = [];
        for (let i = 0; i < q.N.length; i += 3) inn.push(q.N[i] > 0.15 && q.P[i + 1] > 0.3 * r);
        for (const A of [q.P, q.N]) for (let i = 0; i < A.length; i += 3) { const a = A[i], b = A[i + 1], c = A[i + 2], o = A === q.P ? H.ear : [0, 0, 0]; A[i] = a * X[0] + b * Y[0] + c * Zx[0] + o[0]; A[i + 1] = a * X[1] + b * Y[1] + c * Zx[1] + o[1]; A[i + 2] = s * (a * X[2] + b * Y[2] + c * Zx[2] + o[2]); }
        if (s < 0) for (let i = 0; i < q.I.length; i += 3) { const t = q.I[i + 1]; q.I[i + 1] = q.I[i + 2]; q.I[i + 2] = t; }
        out.push(Object.assign(q, { inn: inn, part: "ear", bone: s < 0 ? "earL" : "earR" })); continue;
      }
      const er = H.ear[3], ear = skin(field(EAR(er, 0.16)), [-er, -er * 0.95, -er], [er, er * 1.25, er], er * (phone ? 0.2 : 0.13));
      const ya = s * (0.42 + (H.lay || 0)), ro = s * (H.lay ? 0.15 : 0.5);                                         // turned a little out, leaning a little out
      for (const A of [ear.P, ear.N]) for (let i = 0; i < A.length; i += 3) { const off = A === ear.P; let x = A[i], y = A[i + 1], z = A[i + 2]; let q = x * Math.cos(ya) - z * Math.sin(ya); z = x * Math.sin(ya) + z * Math.cos(ya); x = q; q = y * Math.cos(ro) - z * Math.sin(ro) * 1; z = y * Math.sin(ro) + z * Math.cos(ro); y = q; A[i] = x + (off ? H.ear[0] : 0); A[i + 1] = y + (off ? H.ear[1] : 0); A[i + 2] = z + (off ? s * H.ear[2] : 0); }
      const inn = []; const fx = Math.cos(ya), fz = Math.sin(ya); for (let i = 0; i < ear.N.length; i += 3) inn.push(ear.N[i] * fx + ear.N[i + 2] * fz > 0.25);
      out.push(Object.assign(ear, { inn: inn, part: "ear", bone: s < 0 ? "earL" : "earR" }));
      if (H.teeth) for (const t of [H.teeth, H.low]) { const up = t === H.teeth ? -1 : 1, Q = [], O = [], J = [], K = 7; for (let i = 0; i < 5; i++) { const f = i / 4, r = t.r * (1 - f * f * 0.93); for (let j = 0; j < K; j++) { const b = j / K * 6.28319; Q.push(t.x + Math.cos(b) * r - f * f * 0.018, t.y + up * f * t.h, s * t.z + Math.sin(b) * r * 0.8); O.push(Math.cos(b), up * 0.2, Math.sin(b)); if (i) { const a0 = (i - 1) * K + j, a1 = (i - 1) * K + (j + 1) % K, b0 = i * K + j, b1 = i * K + (j + 1) % K; if (up > 0) J.push(a0, b0, a1, a1, b0, b1); else J.push(a0, a1, b0, a1, b1, b0); } } } out.push({ P: Q, N: O, I: J, part: "tooth", bone: up < 0 ? "head" : "jaw" }); }
    }
    CUT.set(id, out); return out;
  }

  /* a male's mane: one mass of hair from the crown over the withers and down the chest, as big as his own was drawn;
     its colour and what it hangs from are read off the nearest of the old one */
  function theMane(geo, D, B, m) {
    const at = geo.attributes, P = at.position.array, Cl = at.color.array, cs = at.color.itemSize, SI = at.skinIndex.array, SW = at.skinWeight.array; let zm = 0; for (let i = m[0]; i < m[1]; i++) zm = max(zm, P[i * 3 + 2]);
    const H = D.H, s = clamp(zm / (0.32 * H), 0.7, 1.2), nb = D.neckB, h = D.headP, u = D.u;
    const f0 = field([
      E([h.x + u.x * 0.03 * H, h.y + 0.035 * H, 0], [0.13 * H, 0.235 * s * H, 0.215 * s * H], { p: D.headAng - 0.15 }), E([h.x - 0.12 * H, h.y - 0.02 * H, 0], [0.22 * H, 0.27 * s * H, 0.25 * s * H], { k: 0.12 }),
      E([nb.x, nb.y, 0], [0.27 * H, 0.31 * s * H, 0.265 * s * H], { k: 0.14 }), E([nb.x + 0.02 * H, nb.y - 0.17 * s * H, 0], [0.19 * H, 0.27 * s * H, 0.18 * s * H], { k: 0.14 }), E([D.shX - 0.13 * H, nb.y + 0.10 * H, 0], [0.24 * H, 0.17 * s * H, 0.17 * s * H], { k: 0.14 }),
    ]);
    // it falls in locks: ridges that run back and down
    const f = function (x, y, z) { const a = Math.atan2(z, y - nb.y), q = x * 9 - (y - nb.y) * 5; return f0(x, y, z) + 0.0045 * H * Math.sin(a * 11 + q + 1.3 * Math.sin(x * 13)) + 0.003 * H * Math.sin(a * 23 - q * 1.7 + 0.6); };
    const M = skin(f, [D.shX - 0.42 * H, nb.y - 0.56 * H, -0.42 * H], [h.x + 0.24 * H, h.y + 0.36 * H, 0.42 * H], (CBZ.isMobileDevice ? 0.05 : 0.034) * H), N = M.P.length / 3;
    M.part = "mane"; M.col = new Float32Array(N * 3); M.si = new Uint16Array(N * 4); M.sw = new Float32Array(N * 4);
    hang(M, P, Cl, cs, SI, SW, m[0], m[1], null, true);
    return M;
  }
  // the colour (and, asked, the bones) of each new point from the four nearest of the old skin
  function hang(M, P, Cl, cs, SI, SW, i0, i1, not, bones, soft) {
    const N = M.P.length / 3;
    if (soft) {                                       // the colour alone, spread evenly over the gaps between the old rings
      const at = []; for (let j = i0; j < i1; j++) if (!not[j]) at.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2], Cl[j * cs], Cl[j * cs + 1], Cl[j * cs + 2]);
      const m = 1 / (2 * soft * soft);
      for (let i = 0; i < N; i++) { const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2]; let W0 = 1e-30, a = 0, b = 0, c = 0, bd = 1e9; for (let j = 0; j < at.length; j += 6) { const d = (at[j] - x) * (at[j] - x) + (at[j + 1] - y) * (at[j + 1] - y) + (at[j + 2] - z) * (at[j + 2] - z); if (d < bd) bd = d; } for (let j = 0; j < at.length; j += 6) { const d = ((at[j] - x) * (at[j] - x) + (at[j + 1] - y) * (at[j + 1] - y) + (at[j + 2] - z) * (at[j + 2] - z) - bd) * m; if (d > 9) continue; const w = Math.exp(-d); W0 += w; a += at[j + 3] * w; b += at[j + 4] * w; c += at[j + 5] * w; } M.col[i * 3] = a / W0; M.col[i * 3 + 1] = b / W0; M.col[i * 3 + 2] = c / W0; }
      return;
    }
    for (let i = 0; i < N; i++) {
      const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2], best = [-1, -1, -1, -1], bd = [9, 9, 9, 9];
      for (let j = i0; j < i1; j++) { if (not && not[j]) continue; const dx = P[j * 3] - x, dy = P[j * 3 + 1] - y, dz = P[j * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < bd[3]) { let k = 3; while (k > 0 && bd[k - 1] > d) { bd[k] = bd[k - 1]; best[k] = best[k - 1]; k--; } bd[k] = d; best[k] = j; } }
      let W0 = 0; const w = new Map(); for (let k = 0; k < 4; k++) { const q = 1 / (bd[k] + 1e-4), j = best[k]; W0 += q; for (let c = 0; c < 3; c++) M.col[i * 3 + c] += Cl[j * cs + c] * q; if (bones) for (let c = 0; c < 4; c++) if (SW[j * 4 + c]) w.set(SI[j * 4 + c], (w.get(SI[j * 4 + c]) || 0) + SW[j * 4 + c] * q); }
      for (let c = 0; c < 3; c++) M.col[i * 3 + c] /= W0; if (!bones) continue; let c = 0, T = 0; const L = Array.from(w).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4); for (const e of L) T += e[1]; for (const e of L) { M.si[i * 4 + c] = e[0]; M.sw[i * 4 + c] = e[1] / T; c++; }
    }
  }
  /* a whole body from volumes: each point goes with the bones of the volumes it lies nearest to */
  function theBody(geo, id, D, B, head) {
    const Y = BODIES[id], at = geo.attributes, s = Y.scale(D), was = Y.made, out = [], phone = CBZ.isMobileDevice ? 1.35 : 1;
    const paint = function (M) { M = Object.assign({}, M, { P: M.P.map(function (v) { return v * s; }), col: new Float32Array(M.P.length) }); hang(M, at.position.array, at.color.array, at.color.itemSize, null, null, 0, at.position.count, head, false); return M; };
    if (was) return was.map(paint);
    Y.parts.forEach(function (Q, qi) {
      for (let sd = Q.two ? -1 : 1; sd <= 1; sd += 2) {
        const M = skin(field(Q.v), sd < 0 ? [Q.lo[0], Q.lo[1], -Q.hi[2]] : Q.lo, sd < 0 ? [Q.hi[0], Q.hi[1], -Q.lo[2]] : Q.hi, Q.cell * phone), N = M.P.length / 3;
        M.part = "body"; M.col = new Float32Array(N * 3); M.si = new Uint16Array(N * 4); M.sw = new Float32Array(N * 4); M.hair = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2], w = new Map(); let dm = 9; const ds = Q.v.map(function (v) { const d = dist(v, x, y, abs(z)); dm = min(dm, d); return d; });
          Q.v.forEach(function (v, k) { const e = Math.exp(-(ds[k] - dm) / Y.soft); if (e < 0.02) return; if (v.wt) { for (const h of v.wt(x, y)) { const n = B[h[0]] != null ? B[h[0]] : B[h[0] + (z < 0 ? "L" : "R")]; if (h[1] > 0.01) w.set(n, max(w.get(n) || 0, e * h[1])); } return; } const n = B[v.on] != null ? B[v.on] : B[v.on + (z < 0 ? "L" : "R")]; w.set(n, max(w.get(n) || 0, e)); });
          const L = Array.from(w).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4); let T = 0, c = 0; for (const e of L) T += e[1]; for (const e of L) { M.si[i * 4 + c] = e[0]; M.sw[i * 4 + c] = e[1] / T; c++; }
          M.hair[i] = Y.hair(x, y, abs(z), M.N[i * 3 + 1], qi);
        }
        out.push(M);
      }
    });
    Y.made = out; return out.map(paint);
  }

  // ---------------------------------------------------------------- off with the old one, on with this
  const enc = function (v) { return Math.pow(max(0, v), 1 / 2.2); }, dec = function (v) { return Math.pow(max(0, v), 2.2); };
  function rehead(geo, id, D, T, linear) {
    const H = HEADS[id], pt0 = H && H.paint; if (!H || !D || !T) return false; const F = H.frame ? H.frame(D) : D.headP && D.u ? { hp: D.headP, u: D.u, L: 0 } : null; if (!F) return false;
    const THREE = W.THREE, at = geo.attributes, P = at.position.array, n = P.length / 3, SI = at.skinIndex.array, SW = at.skinWeight.array, I = geo.index.array, B = T.LEGB ? Object.assign({ fuL: T.LEGB[0][0], fuR: T.LEGB[1][0], huL: T.LEGB[2][0], huR: T.LEGB[3][0] }, T.BN) : T.BN, mane = geo.userData.mane || [0, 0], Cl = at.color.array, cs = at.color.itemSize;
    const pa = new Int32Array(n); for (let i = 0; i < n; i++) pa[i] = i; const root = function (i) { while (pa[i] !== i) { pa[i] = pa[pa[i]]; i = pa[i]; } return i; };
    for (let t = 0; t < I.length; t += 3) { const a = root(I[t]); pa[root(I[t + 1])] = a; pa[root(I[t + 2])] = a; }
    const cnt = new Map(), mine = {}; mine[B.head] = mine[B.jaw] = mine[B.earL] = mine[B.earR] = 1;
    for (let i = 0; i < n; i++) { const r = root(i); let c = cnt.get(r); if (!c) cnt.set(r, c = [0, 0]); c[0]++; let w = 0; for (let k = 0; k < 4; k++) if (mine[SI[i * 4 + k]]) w += SW[i * 4 + k]; if (w > 0.6) c[1]++; }
    const gone = new Uint8Array(n), hp = F.hp, u = F.u, v = { x: -u.y, y: u.x }; let L = F.L, cr = [0, 0, 0], cn = 0, tints = [];
    const Fc = H.sample ? geo.userData.face : null; if (H.sample && !Fc) return false;
    for (let i = 0; i < n; i++) {
      if (Fc) { if (i >= Fc[0] && i < Fc[1]) gone[i] = 1; continue; }
      const c = cnt.get(root(i)); if (c[1] < c[0] * 0.6 || (i >= mane[0] && i < mane[1])) continue; gone[i] = 1;
      const x = P[i * 3] - hp.x, y = P[i * 3 + 1] - hp.y, a = x * u.x + y * u.y; if (!F.L && SI[i * 4] === B.head) L = max(L, a);
    }
    if (!L) return false;
    for (let i = 0; i < n; i++) { const x = P[i * 3] - hp.x, y = P[i * 3 + 1] - hp.y, a = (x * u.x + y * u.y) / L, b = (x * v.x + y * v.y) / L; const own = !gone[i] && !(i >= mane[0] && i < mane[1]) && (SI[i * 4] === B.chest || SI[i * 4] === B.spine || SI[i * 4] === B.pelvis || SI[i * 4] === B.neck) && at.normal.array[i * 3 + 1] > -0.1 && at.normal.array[i * 3 + 1] < 0.75 && P[i * 3 + 1] > hp.y * 0.62;
      if (own) { tints.push([Cl[i * cs], Cl[i * cs + 1], Cl[i * cs + 2]]); } }
    tints.sort(function (p, q) { return q[0] + q[1] - p[0] - p[1]; }); for (let i = (tints.length * 0.1) | 0; i < tints.length * 0.45; i++) { for (let k = 0; k < 3; k++) cr[k] += tints[i][k]; cn++; }
    if (!cn) { cr = [0.6, 0.5, 0.35]; cn = 1; } cr = cr.map(function (c) { return (linear ? enc(c / cn) : c / cn) * (pt0.dark || 1); });
    const Y = BODIES[id], Bd = Y && Y.over ? geo.userData.body : null; let body = null;
    if (Bd) { const not = new Uint8Array(n).fill(1); for (const q of Bd) for (let i = q[0]; i < q[1]; i++) { not[i] = 0; gone[i] = 1; } body = theBody(geo, id, D, B, not); }
    else if (Y && !Y.over) { body = theBody(geo, id, D, B, gone); gone.fill(1); }
    const hair0 = mane[1] ? theMane(geo, D, B, mane) : null; if (hair0) for (let i = mane[0]; i < mane[1]; i++) gone[i] = 1;
    // what is kept, then the new pieces
    const map = new Int32Array(n).fill(-1); let m = 0; for (let i = 0; i < n; i++) if (!gone[i]) map[i] = m++;
    const parts = carve(id).concat(hair0 ? [hair0] : [], body || []); let tot = m, nI = 0; for (let t = 0; t < I.length; t += 3) if (!gone[I[t]]) nI += 3; for (const q of parts) { tot += q.P.length / 3; nI += q.I.length; }
    const A = {}; for (const k in at) { const s = at[k].itemSize, F = new at[k].array.constructor(tot * s); A[k] = F; for (let i = 0; i < n; i++) if (map[i] >= 0) for (let j = 0; j < s; j++) F[map[i] * s + j] = at[k].array[i * s + j]; }
    const J = new (tot > 65535 ? Uint32Array : Uint16Array)(nI), hair = new Float32Array(tot).fill(9); for (const q of geo.userData.shag || []) for (let i = q[0]; i < q[1]; i++) if (map[i] >= 0) hair[map[i]] = 1; let o = 0; for (let t = 0; t < I.length; t += 3) if (!gone[I[t]]) { J[o++] = map[I[t]]; J[o++] = map[I[t + 1]]; J[o++] = map[I[t + 2]]; }
    const pt = H.paint, black = hx(0x070504); let b0 = m;
    const wide = at.skinWeight.normalized ? (at.skinWeight.array instanceof Uint8Array ? 255 : 65535) : 1;
    for (const q of parts) {
      const N = q.P.length / 3;
      if (q.part === "mane" || q.part === "body") {
        for (let i = 0; i < N; i++) { const j = b0 + i; for (let k = 0; k < 3; k++) { A.position[j * 3 + k] = q.P[i * 3 + k]; A.normal[j * 3 + k] = q.N[i * 3 + k]; A.color[j * cs + k] = q.col[i * 3 + k]; } for (let k = 0; k < 4; k++) { A.skinIndex[j * 4 + k] = q.si[i * 4 + k]; A.skinWeight[j * 4 + k] = q.sw[i * 4 + k]; } }
        for (let i = 0; i < q.I.length; i++) J[o++] = q.I[i] + b0; if (q.part === "mane") geo.userData.mane = [b0, b0 + N]; else for (let i = 0; i < N; i++) hair[b0 + i] = q.hair[i]; b0 += N; continue;
      }
      const bn = B[q.bone]; let own = null;
      if (Fc && (q.part === "up" || q.part === "jaw" || q.part === "lid" || q.part === "ear")) {      // it keeps the face it had: the blaze, the dark muzzle, are read off the old one (never off its eyes)
        const M = { P: new Float32Array(N * 3), col: new Float32Array(N * 3) }; for (let i = 0; i < N; i++) { const x = q.P[i * 3], y = q.P[i * 3 + 1]; M.P[i * 3] = hp.x + (u.x * x + v.x * y) * L; M.P[i * 3 + 1] = hp.y + (u.y * x + v.y * y) * L; M.P[i * 3 + 2] = q.P[i * 3 + 2] * L; }
        const not = new Uint8Array(n), es = [H.eye, [H.eye[0], H.eye[1], -H.eye[2]]]; for (let i = Fc[0]; i < Fc[1]; i++) { const x = P[i * 3] - hp.x, y = P[i * 3 + 1] - hp.y, a = (x * u.x + y * u.y) / L, b = (x * v.x + y * v.y) / L, c = P[i * 3 + 2] / L; if (SI[i * 4] !== B.head && q.part !== "ear" || (q.part === "ear") !== (SI[i * 4] === B.earL || SI[i * 4] === B.earR)) not[i] = 1; for (const e of es) if (hyp(a - e[0], b - e[1], c - e[2]) < H.er * 2.1) not[i] = 1; if (Cl[i * cs] + Cl[i * cs + 1] + Cl[i * cs + 2] < 0.006) not[i] = 1; }
        hang(M, P, Cl, cs, SI, SW, Fc[0], Fc[1], not, false, 0.036 * L); own = M.col;
      }
      for (let i = 0; i < N; i++) {
        if (own) cr = [0, 1, 2].map(function (k) { return linear ? enc(own[i * 3 + k]) : own[i * 3 + k]; });
        const x = q.P[i * 3], y = q.P[i * 3 + 1], z = q.P[i * 3 + 2], nx = q.N[i * 3], ny = q.N[i * 3 + 1], j = b0 + i; let c, h = 0;
        A.position[j * 3] = hp.x + (u.x * x + v.x * y) * L; A.position[j * 3 + 1] = hp.y + (u.y * x + v.y * y) * L; A.position[j * 3 + 2] = z * L;
        A.normal[j * 3] = u.x * nx + v.x * ny; A.normal[j * 3 + 1] = u.y * nx + v.y * ny; A.normal[j * 3 + 2] = q.N[i * 3 + 2];
        A.skinIndex[j * 4] = bn; A.skinWeight[j * 4] = wide;
        // the skull runs back into the neck: its last ring goes with the neck
        if (q.part === "up" && x < 0.1) { const w = ss(0.1, -0.16, x) * 0.6, nk = B.neck2 != null ? B.neck2 : B.neck1 != null ? B.neck1 : B.neck; A.skinWeight[j * 4] = wide * (1 - w); A.skinIndex[j * 4 + 1] = nk; A.skinWeight[j * 4 + 1] = wide * w; }
        if (q.part === "eye") { c = q.col[i] === "pupil" ? black : q.col[i] === "iris" ? hx(pt.iris).map(function (c) { return c * 0.72; }) : hx(0x2a1c14); h = -1; }
        else if (q.part === "lid") { const g = q.slit(x, y, z); c = mix(hx(pt.rim), pt.coat(x, y, abs(z), cr, 0, "lid"), ss(1.18, 1.6, g)); }
        else if (q.part === "tooth") c = hx(0xe9dfc6);
        else if (q.part === "ear") { c = q.inn[i] ? (pt.earIn != null ? hx(pt.earIn) : mix(cr, black, 0.35)) : (pt.earBack != null ? mix(hx(pt.earBack), cr, ss(H.ear[1] + H.ear[3] * 0.35, H.ear[1], y)) : mix(cr, black, 0.12)); h = q.inn[i] ? 0.45 : 0.55; }
        else { const r = face(H, [x, y, abs(z)], [nx, ny, q.N[i * 3 + 2]], cr, q.part); c = r[0]; h = r[1]; }
        for (let k = 0; k < 3; k++) A.color[j * cs + k] = linear ? dec(c[k]) : c[k]; if (cs > 3) A.color[j * cs + 3] = 1;
        hair[j] = h;
      }
      for (let i = 0; i < q.I.length; i++) J[o++] = q.I[i] + b0;
      b0 += N;
    }
    // far off, the old light body will do
    const lite = new THREE.BufferGeometry(); for (const k in at) lite.setAttribute(k, at[k]); lite.setIndex(geo.index); lite.boundingSphere = geo.boundingSphere; lite._shared = true; if (mane[1]) lite.userData.mane = mane; geo.userData.lite = lite;
    for (const k in A) geo.setAttribute(k, new THREE.BufferAttribute(A[k], at[k].itemSize, at[k].normalized));
    geo.setIndex(new THREE.BufferAttribute(J, 1)); geo.userData.hair = hair;
    if (H.ear && B.earL != null) { const x = H.ear[0], y = H.ear[1] - (H.earDir ? 0 : H.ear[3] * 0.55); geo.userData.earAt = [hp.x + (u.x * x + v.x * y) * L, hp.y + (u.y * x + v.y * y) * L, H.ear[2] * L]; }
    return true;
  }
  CBZ.sculpt = { BODIES: BODIES, skin: skin, field: field, E: E, C: C, dist: dist, HEADS: HEADS, rehead: rehead, carve: carve };
})();

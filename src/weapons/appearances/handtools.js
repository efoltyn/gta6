/* ============================================================
   weapons/appearances/handtools.js — BLADES, CLUBS AND TOOLS: what is swung.

   Each is one mesh in real metres with its colours in its corners, and the same
   mesh lies on the pavement and on the shelf (city/itemassets.js melee, crowbar,
   baton).

     THE FRAME. The origin is the middle of the fist round the handle; -Z runs up
     the thing to its working end, +Z to its butt; the edge (a hatchet's bit, a
     crowbar's claw) looks along -Y.

   userData.fist is what entities/carry.js wield() closes a hand on: box, the half
   sizes of the handle there; rest, how far his wrist goes over toward it when he
   only carries it (a long blade is held up off the ground: less than none); at,
   where up the handle that fist is; two, how far down it from there the other
   one goes when he swings it with both.

     CBZ.handTools.of(name)       which one an item's name means
     CBZ.handTools.mesh(kind)     it, in the frame above
     CBZ.handTools.lying(kind)    it on its side on the ground, base at y 0, working end along +Z
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const rgb = (hex) => [lin(hex >> 16 & 255), lin(hex >> 8 & 255), lin(hex & 255)];
  const mix = (a, b, k) => { const A = rgb(a), B = rgb(b); return A.map((v, i) => v + (B[i] - v) * clamp(k, 0, 1)); };
  // the same speckle for everybody: a number from a place
  const spot = (a, b, c) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

  /* A SKIN over closed sections, all of one count of points, from one end to the other. smooth: one round surface,
     col(i, j, p) the colour at point j of section i; else every facet is its own, j the one from point j to the next. */
  function skin(out, S, col, smooth, open) {
    const m = S[0].length, P = [], C = [], I = [], add = (p, c) => { P.push(p[0], p[1], p[2]); C.push(c[0], c[1], c[2]); return P.length / 3 - 1; };
    if (smooth) S.forEach((s, i) => s.forEach((p, j) => add(p, col(i, j, p))));
    for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j < m; j++) {
      const k = (j + 1) % m; let a = i * m + j, b = i * m + k, c = a + m, d = b + m;
      if (!smooth) { const u = col(i, j, S[i][j]), v = col(i + 1, j, S[i + 1][j]); a = add(S[i][j], u); b = add(S[i][k], u); c = add(S[i + 1][j], v); d = add(S[i + 1][k], v); }
      I.push(a, b, c, b, d, c);
    }
    for (const e of open ? [] : [0, S.length - 1]) {
      const c = [0, 1, 2].map((q) => S[e].reduce((a, p) => a + p[q], 0) / m), h = col(e, 0, c), o = add(c, h); for (let j = 0; j < m; j++) add(S[e][j], h);
      for (let j = 0; j < m; j++) { const a = o + 1 + j, b = o + 1 + (j + 1) % m; e ? I.push(o, a, b) : I.push(o, b, a); }
    }
    let vol = 0; const V = (i) => [P[I[i] * 3], P[I[i] * 3 + 1], P[I[i] * 3 + 2]];
    for (let i = 0; i < I.length; i += 3) { const a = V(i), b = V(i + 1), c = V(i + 2); vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    if (vol < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    if (smooth) g.computeVertexNormals(); g = g.toNonIndexed(); if (!smooth) g.computeVertexNormals();
    const A = g.attributes; for (const k of ["position", "normal", "color"]) { const q = out[k] || (out[k] = []); for (let i = 0; i < A[k].array.length; i++) q.push(A[k].array[i]); }
  }
  // a round or squarish section across z: half sizes a (x) and b (y), e 2 round .. 8 square, its middle at (0, y)
  function ring(z, a, b, n, y, e) {
    const o = []; e = 2 / (e || 2);
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n * TAU, c = Math.cos(t), s = Math.sin(t); o.push([Math.sign(c) * Math.pow(Math.abs(c), e) * a, (y || 0) + Math.sign(s) * Math.pow(Math.abs(s), e) * b, z]); }
    return o;
  }
  // the same across a line that bends in the plane of the edge: middle (y, z), going the way (dy, dz)
  function bent(y, z, dy, dz, a, b, n, e, x) { const l = Math.hypot(dy, dz), u = dy / l, w = dz / l; return ring(0, a, b, n, 0, e).map((p) => [p[0] + (x || 0), y + p[1] * -w, z + p[1] * u]); }
  const plain = (hex) => { const c = rgb(hex); return () => c; };

  // hickory and ash: the grain runs up it, darker where hands have been
  const timber = (hex, dark, from, to) => (i, j, p) => { const g = Math.sin(Math.atan2(p[1], p[0]) * 3 + p[2] * 9) * 0.5 + spot(j, i >> 1, 3) * 0.5, hand = p[2] > to && p[2] < from ? 0.30 : 0; return mix(hex, dark, 0.10 + 0.34 * clamp(g, 0, 1) + hand); };
  // painted or forged steel that shows bare where it is used
  const worn = (hex, bare, far) => (i, j, p) => mix(hex, bare, clamp(far(p), 0, 1) * 0.75 + (spot(i, j, 9) > 0.82 ? 0.35 : 0));

  // a blade ground from one side: [z, spine y, shoulder y, edge y, half thickness at the spine, at the shoulder]
  function blade(out, S, flat, edge, spine) { const c = [flat, edge, edge, flat, spine].map(rgb); skin(out, S.map((s) => [[s[4], s[1], s[0]], [s[5], s[2], s[0]], [0, s[3], s[0]], [-s[5], s[2], s[0]], [-s[4], s[1], s[0]]]), (i, j) => c[j]); }
  // a rivet through both scales of a handle
  function rivet(out, y, z, x, r, hex) { for (const s of [1, -1]) skin(out, [0, 1].map((k) => ring(0, r, r, 8).map((p) => [s * (x + k * 0.0008), y + p[0], z + p[1]])), plain(hex)); }

  const MAKE = {
    // an ash bat, 84 cm: taped handle, a knob under the little finger, two pinstripes, ball marks on the barrel
    bat: function (o) {
      const R = [[0.076, 0.012], [0.0745, 0.0205], [0.069, 0.0252], [0.063, 0.0250], [0.057, 0.0190], [0.050, 0.0142]], tape = [];
      for (let i = 0; i <= 20; i++) tape.push([0.047 - i * 0.0128, 0.0131 + (i & 1 ? 0.0008 : 0) + (i > 12 ? (i - 12) * 0.00010 : 0)]);
      const B = [[-0.214, 0.0140], [-0.225, 0.0150], [-0.32, 0.0198], [-0.40, 0.0248], [-0.408, 0.0253], [-0.414, 0.0257], [-0.422, 0.0262], [-0.428, 0.0266], [-0.50, 0.0302], [-0.60, 0.0326], [-0.70, 0.0332], [-0.738, 0.0326], [-0.756, 0.0290], [-0.764, 0.0215], [-0.766, 0.010]];
      const ash = timber(0xbfa27c, 0x8d7150, -1, -2), wood = (i, j, p) => (p[2] < -0.406 && p[2] > -0.415) || (p[2] < -0.426 && p[2] > -0.43) ? rgb(0x1a1512) : p[2] < -0.55 && p[2] > -0.72 && spot(i, j, 5) > 0.72 ? mix(0xbfa27c, 0x4a3a2c, 0.55) : ash(i, j, p);
      const S = (T) => T.map((q) => ring(q[0], q[1], q[1], 12));
      skin(o, S(R), ash, true); skin(o, S(tape), (i, j) => mix(0x17181b, 0x3b3a38, (i & 1 ? 0.45 : 0.05) + (j > 5 ? 0.10 : 0)), true, true); skin(o, S(B), wood, true);
    },
    // a gooseneck bar, 60 cm of 18 mm hexagon: a chisel at the butt, a split claw on the bend; red paint gone at both ends
    crowbar: function (o) {
      const S = [bent(0.0155, 0.150, 0.30, -1, 0.0140, 0.0011, 6, 2), bent(0.0100, 0.126, 0.26, -1, 0.0130, 0.0040, 6, 2), bent(0.0030, 0.095, 0.10, -1, 0.0108, 0.0085, 6, 2)];
      for (const z of [0.070, 0, -0.10, -0.20, -0.30, -0.372]) S.push(bent(0, z, 0, -1, 0.0098, 0.0098, 6, 2));
      const r = 0.036; for (let a = 0.35; a < 2.53; a += 0.36) S.push(bent(-r + r * Math.cos(a), -0.372 - r * Math.sin(a), -Math.sin(a), -Math.cos(a), 0.0098 + a * 0.0012, 0.0098 - a * 0.0014, 6, 2));
      const paint = worn(0x7a2420, 0x767b80, (p) => Math.max(1 - (0.150 - p[2]) / 0.05, 1 - (p[2] + 0.412) / 0.055 * 0.9, p[1] < -0.035 ? 1 : 0)); skin(o, S, paint);
      const A = 2.51, y = -r + r * Math.cos(A), z = -0.372 - r * Math.sin(A), dy = -Math.sin(A), dz = -Math.cos(A);
      for (const s of [1, -1]) skin(o, [0, 0.4, 0.75, 1].map((u) => bent(y + dy * 0.048 * u, z + dz * 0.048 * u, dy, dz, 0.0062 - u * 0.0018, 0.0064 - u * 0.0056, 4, 6, s * (0.0066 + u * 0.0042))), (i) => mix(0x6d7277, 0xb4bac0, i / 3));
    },
    // the duty baton racked open: foam grip, three steel tubes, the ball
    baton: function (o) {
      const F = []; for (let i = 0; i <= 16; i++) F.push([0.082 - i * 0.0104, i & 1 ? 0.0154 : 0.0142]);
      const S = (T) => T.map((q) => ring(q[0], q[1], q[1], 12)), dark = plain(0x26292e), tube = (hex) => worn(hex, 0x8a9199, () => 0);
      skin(o, S([[0.094, 0.010], [0.093, 0.0152], [0.084, 0.0156], [0.082, 0.0150]]), plain(0x6d757e), true); skin(o, S(F), (i) => (i & 1 ? rgb(0x2d3036) : rgb(0x131417)), true, true);
      skin(o, S([[-0.084, 0.0148], [-0.092, 0.0146], [-0.093, 0.0118], [-0.099, 0.0118], [-0.1, 0.0106], [-0.262, 0.0104]]), dark, true); skin(o, S([[-0.255, 0.0118], [-0.263, 0.0118], [-0.264, 0.0083], [-0.434, 0.0081]]), tube(0x343a42), true);
      skin(o, S([[-0.428, 0.0060], [-0.432, 0.0094], [-0.439, 0.0112], [-0.446, 0.0094], [-0.450, 0.0040]]), plain(0x9aa2aa), true);
    },
    // a hunting knife: clip point, a guard, a ribbed rubber handle
    knife: function (o) {
      const H = []; for (let i = 0; i <= 12; i++) { const u = i / 12; H.push(ring(0.056 - u * 0.110, 0.0098 + (i & 1 ? 0.0006 : 0), 0.0148 + 0.0022 * Math.cos(u * 11) - 0.0012 * (i & 1), 10, 0, 2.4)); }
      skin(o, H, (i, j) => mix(0x191a1d, 0x34363a, i & 1 ? 0.6 : 0.1), true, true);
      skin(o, [ring(0.068, 0.0060, 0.0105, 10), ring(0.066, 0.0098, 0.0150, 10), ring(0.057, 0.0102, 0.0158, 10), ring(0.055, 0.0094, 0.0146, 10)], plain(0x5b6168), true);
      skin(o, [ring(-0.054, 0.0080, 0.0225, 10, -0.002, 3), ring(-0.055, 0.0100, 0.0250, 10, -0.002, 3), ring(-0.060, 0.0100, 0.0250, 10, -0.002, 3), ring(-0.061, 0.0080, 0.0225, 10, -0.002, 3)], plain(0x4a4f55));
      blade(o, [[-0.060, 0.0130, 0.0010, -0.0155, 0.0021, 0.0021], [-0.120, 0.0138, 0.0010, -0.0165, 0.0021, 0.0021], [-0.165, 0.0132, 0.0000, -0.0160, 0.0019, 0.0020], [-0.196, 0.0072, -0.0015, -0.0128, 0.0014, 0.0016], [-0.220, 0.0010, -0.0030, -0.0078, 0.0008, 0.0010], [-0.234, -0.0030, -0.0034, -0.0040, 0.0002, 0.0002]], 0x7c838b, 0xd5dade, 0x565c63);
    },
    // a cane knife: black sheet steel, its own bright edge, two scales on three rivets with a hook for the little finger
    machete: function (o) {
      const H = [[0.072, 0.0085, 0.0150, -0.0070], [0.068, 0.0105, 0.0200, -0.0060], [0.052, 0.0112, 0.0190, -0.0030], [0.030, 0.0112, 0.0160, 0], [0, 0.0112, 0.0168, 0], [-0.030, 0.0112, 0.0158, 0], [-0.052, 0.0108, 0.0172, 0], [-0.062, 0.0090, 0.0165, 0]];
      skin(o, H.map((h) => ring(h[0], h[1], h[2], 10, h[3], 3)), timber(0x4a3222, 0x2a1b12, 9, 8), true); for (const z of [0.042, 0.002, -0.040]) rivet(o, 0, z, 0.0111, 0.0042, 0x9a8a5c);
      blade(o, [[-0.058, 0.0165, -0.0060, -0.0165, 0.0012, 0.0012], [-0.090, 0.0175, -0.0080, -0.0190, 0.0012, 0.0012], [-0.240, 0.0190, -0.0130, -0.0255, 0.0011, 0.0011], [-0.360, 0.0200, -0.0195, -0.0335, 0.0011, 0.0011], [-0.430, 0.0185, -0.0230, -0.0375, 0.0011, 0.0011], [-0.476, 0.0110, -0.0235, -0.0360, 0.0010, 0.0010], [-0.502, -0.0020, -0.0200, -0.0275, 0.0008, 0.0008], [-0.512, -0.0125, -0.0145, -0.0165, 0.0003, 0.0003]], 0x2c3034, 0xb9c0c6, 0x23262a);
    },
    // a long curved blade with a pale tempered edge; ray skin showing between the crossings of the wrap
    katana: function (o) {
      const N = 18, H = [], bow = (z) => 0.020 * Math.pow(clamp((-0.05 - z) / 0.75, 0, 1), 1.8) + 0.003 * Math.pow(clamp((z + 0.05) / 0.27, 0, 1), 2);
      for (let i = 0; i <= N; i++) { const z = -0.044 + i / N * 0.250; H.push(ring(z, 0.0118 - 0.0008 * Math.sin(i / N * Math.PI), 0.0172 - 0.0016 * Math.sin(i / N * Math.PI), 12, bow(z), 2.6)); }
      skin(o, H, (i, j) => { const side = j % 6 === 0 || j % 6 === 5; return side && i % 3 === 1 ? rgb(0xcfc6ae) : mix(0x14161d, 0x2c3140, (i + (j % 6 < 3 ? 0 : 1)) % 3 / 3); }, true, true);
      skin(o, [[0.204, 0.0122, 0.0176], [0.206, 0.0128, 0.0184], [0.216, 0.0122, 0.0176], [0.221, 0.0080, 0.0130]].map((h) => ring(h[0], h[1], h[2], 12, bow(h[0]), 2.6)), plain(0x5a4a30), true);
      skin(o, [ring(-0.044, 0.0340, 0.0360, 18), ring(-0.0445, 0.0365, 0.0385, 18), ring(-0.0490, 0.0365, 0.0385, 18), ring(-0.0495, 0.0340, 0.0360, 18)], (i, j) => mix(0x2b2622, 0x8a7038, i === 1 || i === 2 ? (j % 3 ? 0.25 : 0.7) : 0.05));
      skin(o, [ring(-0.0495, 0.0050, 0.0172, 8, 0, 4), ring(-0.072, 0.0045, 0.0165, 8, bow(-0.072), 4)], plain(0xa58642));
      const S = []; for (let i = 0; i <= 12; i++) { const u = i / 12, z = -0.066 - u * 0.690, w = 0.0162 - 0.0042 * u, y = bow(z); S.push([z, y + w * 0.92, y - w * 0.10, y - w, 0.0030 - u * 0.0008, 0.0035 - u * 0.0010]); }
      S.push([-0.782, bow(-0.782) + 0.0080, bow(-0.782) - 0.0002, bow(-0.782) - 0.0085, 0.0016, 0.0018], [-0.800, bow(-0.800) + 0.0072, bow(-0.800) + 0.0062, bow(-0.800) + 0.0050, 0.0003, 0.0003]);
      blade(o, S, 0x8f979f, 0xe2e6ea, 0x6c737b);
    },
    // an arming sword: disc pommel, leather grip, a straight cross, two edges and a fuller down the middle
    sword: function (o) {
      const H = []; for (let i = 0; i <= 14; i++) H.push(ring(0.050 - i * 0.0068, 0.0122 + (i & 1 ? 0.0007 : 0), 0.0150 + (i & 1 ? 0.0007 : 0) - 0.0012 * Math.cos(i / 14 * Math.PI), 10, 0, 2.4));
      skin(o, H, (i) => mix(0x3a2216, 0x5e3a25, i & 1 ? 0.7 : 0.1), true, true);
      const pom = (x, r) => ring(0, r, r, 16).map((p) => [x, p[1], 0.072 + p[0]]); skin(o, [pom(-0.0135, 0.0100), pom(-0.0115, 0.0185), pom(-0.0065, 0.0235), pom(0.0065, 0.0235), pom(0.0115, 0.0185), pom(0.0135, 0.0100)], (i) => (i === 0 || i === 5 ? rgb(0x8d949b) : rgb(0x6f767e)));
      const cross = (y, a, b) => ring(0, a, b, 8, 0, 4).map((p) => [p[0], y, -0.0520 + p[1] + Math.abs(y) * -0.05]); skin(o, [cross(-0.0905, 0.0050, 0.0050), cross(-0.0885, 0.0074, 0.0072), cross(-0.060, 0.0060, 0.0058), cross(-0.016, 0.0098, 0.0075), cross(0.016, 0.0098, 0.0075), cross(0.060, 0.0060, 0.0058), cross(0.0885, 0.0074, 0.0072), cross(0.0905, 0.0050, 0.0050)], worn(0x5d646c, 0x9aa1a8, (p) => Math.abs(p[1]) / 0.09 * 0.5));
      const S = [[-0.058, 0.0250], [-0.20, 0.0235], [-0.40, 0.0215], [-0.56, 0.0195], [-0.70, 0.0170], [-0.79, 0.0135], [-0.845, 0.0080], [-0.872, 0.0008]], full = (z) => z > -0.60 ? 1 : 0;
      skin(o, S.map((s) => { const w = s[1], f = full(s[0]), t = 0.0027 * Math.min(1, w / 0.012), u = f ? 0.0013 : t; return [[0, w], [t, w * 0.62], [u, w * 0.26], [u, -w * 0.26], [t, -w * 0.62], [0, -w], [-t, -w * 0.62], [-u, -w * 0.26], [-u, w * 0.26], [-t, w * 0.62]].map((p) => [p[0], p[1], s[0]]); }), (i, j) => rgb(j % 5 === 0 || j % 5 === 4 ? 0xdfe3e7 : j % 5 === 2 ? 0x757c84 : 0x9da5ad));
    },
    // a camp axe: hickory with the swell at its foot, a forged head, the bit ground bright
    hatchet: function (o) {
      const H = [[0.080, 0.0080, 0.0150, -0.0055], [0.077, 0.0098, 0.0200, -0.0050], [0.062, 0.0102, 0.0200, -0.0032], [0.036, 0.0100, 0.0166, 0], [0, 0.0100, 0.0152, 0.0008], [-0.060, 0.0096, 0.0150, 0.0014], [-0.130, 0.0092, 0.0160, 0.0004], [-0.200, 0.0096, 0.0185, 0], [-0.284, 0.0100, 0.0190, 0], [-0.286, 0.0090, 0.0175, 0]];
      skin(o, H.map((h) => ring(h[0], h[1], h[2], 10, h[3], 2.3)), timber(0xa58763, 0x6e543a, 0.07, -0.06), true);
      const K = [[0.0310, 0.0105, 0.0185, 0], [0.0290, 0.0125, 0.0200, 0], [0.0190, 0.0132, 0.0195, 0], [-0.0190, 0.0132, 0.0195, 0], [-0.0330, 0.0088, 0.0225, 0.002], [-0.0600, 0.0052, 0.0335, 0.006], [-0.0790, 0.0030, 0.0430, 0.009], [-0.0905, 0.0003, 0.0470, 0.010]];
      skin(o, K.map((k) => ring(0, k[1], k[2], 8, 0, 6).map((p) => [p[0], k[0] - (k[0] < -0.07 ? 0.006 * (1 - Math.pow(p[1] / k[2], 2)) : 0), -0.258 + k[3] + p[1]])), (i, j) => (i >= 6 ? rgb(0xc9ced3) : i === 0 ? rgb(0x858b91) : mix(0x33373b, 0x4d5257, spot(i, j, 2))));
    },
    // a digging pick: the haft swells into the eye, a point on one side and a chisel on the other, both worn bright
    pickaxe: function (o) {
      const H = [[0.215, 0.0120, 0.0175], [0.210, 0.0140, 0.0205], [0.180, 0.0138, 0.0190], [0.10, 0.0126, 0.0170], [0, 0.0125, 0.0168], [-0.20, 0.0128, 0.0172], [-0.40, 0.0136, 0.0190], [-0.50, 0.0152, 0.0225], [-0.555, 0.0170, 0.0258], [-0.606, 0.0176, 0.0268], [-0.608, 0.0160, 0.0250]];
      skin(o, H.map((h) => ring(h[0], h[1], h[2], 10, 0, 2.3)), timber(0x9f8160, 0x695037, 0.20, -0.45), true);
      const K = [[0.252, 0.0215, 0.0012], [0.225, 0.0200, 0.0055], [0.150, 0.0140, 0.0100], [0.060, 0.0165, 0.0150], [0.034, 0.0235, 0.0225], [-0.034, 0.0235, 0.0225], [-0.060, 0.0165, 0.0150], [-0.160, 0.0118, 0.0112], [-0.240, 0.0062, 0.0062], [-0.262, 0.0010, 0.0010]];
      skin(o, K.map((k) => ring(0, k[1], k[2], 8, 0, 5).map((p) => [p[0], k[0] + p[1] * k[0] * -1.2, -0.580 + 0.055 * Math.pow(k[0] / 0.25, 2) + p[1]])), (i, j, p) => { const far = clamp((Math.abs(p[1]) - 0.17) / 0.07, 0, 1); return far > 0 ? mix(0x4a4038, 0xaab0b6, far) : mix(0x3a3734, 0x6b4530, spot(i, j, 4) > 0.6 ? 0.6 : 0.1); });
    },
    // a round-mouth shovel with a D of steel and wood at the end of its shaft; earth still on the blade
    shovel: function (o) {
      const wood = timber(0x9c7f5e, 0x6a5138, 0.22, -0.25);
      skin(o, [[0.170, 0.0135], [0.10, 0.0148], [-0.10, 0.0152], [-0.30, 0.0158], [-0.40, 0.0158]].map((h) => ring(h[0], h[1], h[1], 10)), wood, true);
      for (const s of [1, -1]) skin(o, [[0.150, 0.0125, 0.0050], [0.180, 0.0185, 0.0046], [0.212, 0.0400, 0.0042], [0.238, 0.0500, 0.0042], [0.258, 0.0510, 0.0046]].map((q) => ring(q[0], q[2], 0.0085, 6, 0, 4).map((p) => [p[0] + s * q[1], p[1], p[2]])), worn(0x3b4046, 0x7c8289, (p) => (p[2] - 0.2) / 0.1));
      skin(o, [-0.0535, -0.0515, -0.030, 0, 0.030, 0.0515, 0.0535].map((x, i) => ring(0, 0.0125 + 0.0022 * Math.cos(x * 40), 0.0125 + 0.0022 * Math.cos(x * 40), 10).map((p) => [x, p[0], 0.250 + p[1]])), wood, true);
      skin(o, [[-0.300, 0.0172], [-0.303, 0.0182], [-0.400, 0.0186], [-0.440, 0.0176]].map((h) => ring(h[0], h[1], h[1], 10)), worn(0x474f57, 0x868e96, () => 0), true); rivet(o, 0, -0.325, 0.0178, 0.0035, 0x8a9198);
      const W = [[-0.425, 0.020, 0.0160, 0.0060], [-0.440, 0.0800, 0.0070, 0.0030], [-0.446, 0.1000, 0.0010, 0.0024], [-0.500, 0.1030, -0.0020, 0.0015], [-0.570, 0.1010, -0.0010, 0.0013], [-0.630, 0.0870, 0.0030, 0.0012], [-0.675, 0.0600, 0.0090, 0.0011], [-0.700, 0.0320, 0.0140, 0.0010], [-0.712, 0.0060, 0.0170, 0.0006]], X = [-1, -0.72, -0.40, 0, 0.40, 0.72, 1];
      skin(o, W.map((w) => { const y = (x) => w[2] + 0.024 * x * x * (w[1] / 0.103); return X.map((x) => [x * w[1], y(x) + w[3], w[0]]).concat(X.slice().reverse().map((x) => [x * w[1], y(x) - w[3], w[0]])); }), (i, j, p) => { const tip = clamp((-p[2] - 0.60) / 0.10, 0, 1); return spot(i, j, 7) > 0.62 && tip < 0.8 ? mix(0x59483a, 0x6e5a45, spot(j, i, 1)) : mix(0x4d565f, 0xaab2ba, tip * 0.85); });
    },
  };
  /* the handle where the fist is, in half sizes; how far over his wrist is while he only carries it */
  const FIST = {
    bat: { at: [0, 0, -0.092], box: [0.0136, 0.0136, 0.10], round: 1, rest: -0.06, two: 0.094 }, crowbar: { box: [0.0095, 0.0095, 0.09], round: 1, rest: 0.10 }, baton: { box: [0.0150, 0.0150, 0.08], round: 1, rest: 0.06 },
    knife: { box: [0.0100, 0.0148, 0.055], rest: 0.22 }, machete: { box: [0.0112, 0.0166, 0.06], rest: 0.02 }, katana: { box: [0.0114, 0.0166, 0.09], rest: -0.16, two: 0.135 }, sword: { box: [0.0125, 0.0150, 0.05], rest: -0.14 },
    hatchet: { box: [0.0100, 0.0154, 0.07], rest: 0.10 }, pickaxe: { at: [0, 0, -0.08], box: [0.0125, 0.0168, 0.15], rest: 0, two: 0.21 }, shovel: { at: [0, 0, -0.10], box: [0.0150, 0.0150, 0.15], round: 1, rest: 0, two: 0.27 },
  };
  const GEO = Object.create(null), DOWN = Object.create(null); let MAT = null;
  function geometry(kind) {
    if (GEO[kind]) return GEO[kind];
    const o = {}; MAKE[kind](o); const g = new THREE.BufferGeometry();
    for (const k of ["position", "normal", "color"]) g.setAttribute(k, new THREE.Float32BufferAttribute(o[k], 3));
    g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true; g.name = "handtool:" + kind; return (GEO[kind] = g);
  }
  // steel shines, lacquer a little: one material for all of them
  function material() { if (!MAT) { MAT = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 46, specular: 0x3c4147 }); MAT._shared = true; MAT.name = "handtool"; } return MAT; }
  function mesh(kind) { const m = new THREE.Mesh(geometry(kind), material()); m.castShadow = true; m.receiveShadow = true; return m; }
  // half a turn about the line between its side and its edge lays it on its side, the working end the other way
  const LAY = new THREE.Quaternion(Math.SQRT1_2, -Math.SQRT1_2, 0, 0);
  function lying(kind) {
    let g = DOWN[kind]; if (!g) { g = geometry(kind).clone().applyQuaternion(LAY); g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g._shared = true; DOWN[kind] = g; }
    const m = new THREE.Mesh(g, material()); m.castShadow = true; m.receiveShadow = true; return m;
  }
  // its far end, where the metal is (a curved blade's is not on the line of the handle)
  function tipOf(kind) {
    const G = geometry(kind), P = G.attributes.position, z = G.boundingBox.min.z, t = new THREE.Vector3(); let n = 0;
    for (let i = 0; i < P.count; i++) if (P.getZ(i) < z + 0.004) { t.x += P.getX(i); t.y += P.getY(i); n++; }
    return t.multiplyScalar(1 / n).setZ(z);
  }
  const NAMES = [["hatchet", /hatchet|\baxe\b/], ["pickaxe", /pickaxe|\bpick\b/], ["katana", /katana/], ["sword", /sword/], ["machete", /machete/], ["shovel", /shovel|spade/], ["crowbar", /crowbar|pry ?bar/], ["baton", /baton|nightstick/], ["knife", /knife|shiv|blade|cleaver|razor|hacksaw/]];
  function of(name) { const n = String(name || "").toLowerCase(); for (const q of NAMES) if (q[1].test(n)) return q[0]; return "bat"; }
  CBZ.handTools = { of: of, mesh: mesh, lying: lying, geometry: geometry, FIST: FIST, KINDS: Object.keys(MAKE) };

  CBZ.weaponAppearance = CBZ.weaponAppearance || {};
  for (const kind of Object.keys(MAKE)) CBZ.weaponAppearance[kind] = function () {
    const g = new THREE.Group(); g.add(mesh(kind)); g.name = kind;
    g.userData.fist = FIST[kind]; g.userData.muzzle = tipOf(kind); g.userData.meleeTip = g.userData.muzzle;
    if (CBZ.gunAnchors) CBZ.gunAnchors.stamp(THREE, g, { k: 2.2, grip: { pos: [0, 0, 0], rake: 0, axis: [0, 0, -1] }, trigger: null, support: null, mag: null, stock: null, charge: null, optic: { type: "none", mag: 1 } });
    return g;
  };
})();

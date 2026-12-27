/* ============================================================
   city/carvista.js — THE BISON VISTA: the car three people in ten drive, and in yellow
   the Metro Cab.

   Nobody ever stood in front of one and said nothing. It is honest: a black rubber strip
   where other cars will touch it, plastic trims on steel wheels, a cover in the bumper
   where the dearer model has a fog lamp, an aerial, its name on the boot in letters one
   can feel. What makes one worth looking at is whoever has had it for ten years. So each
   belongs to somebody (who): a family, a man with a trade, a student, an old man with a
   dog that nods, a cab driver. The same car stands at the same place with the same
   things in it. One in five has lost a wheel trim, one in three has met a post.

   It costs no more than the car it replaced: the street is made of these. What lies in
   it is one mesh, there while somebody is near (city/carbench.js).
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, unit, mixV, Bench, round, flip, seam, strip, atY } = K, thin = K.phone;
  const bow = (x) => Math.pow(Math.abs(x) / 0.80, 2.2), sweep = (x, z) => (z > 1.62 ? -0.150 * bow(x) * ease((z - 1.62) / 0.72) : z < -1.80 ? 0.075 * bow(x) * ease((-1.80 - z) / 0.54) : 0);

  function sculpt(z, p, q) {
    const free = 1 - q.a, half = 2.34;
    // the flank draws in a finger under the shoulder; the hood is one sheet with a little crown to it
    p[P.F][0] -= 0.008 * free; p[P.R][0] -= 0.016 * free; p[P.Lip][0] -= 0.020 * free;
    if (q.g === 0 && z > 0) { p[P.R2][1] += 0.006; p[P.R1][1] += 0.004; }
    // at the nose it stands upright: the bumper is one curved piece from wheel to wheel
    const e = ease((z - half + 0.30) / 0.28); if (e > 0) for (const i of [P.R, P.F]) p[i][0] = lerp(p[i][0], p[P.M][0], e); if (e > 0) p[P.Lip][0] = lerp(p[P.Lip][0], p[P.M][0] - 0.030, e);
  }

  let set = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x050607), rubber: K.matte(0x16181b), grey: K.matte(0x2c2f33), rib: K.matte(0x1c1f22), silver: K.metal(0x9aa0a6), bowl: K.metal(0xb6bcc2), amber: K.lacquer(0x9a4204), clear: K.metal(0xb4b9bc), red: K.lacquer(0x6a0508), pane: thin ? null : pane() };
    if (trim) set.dark = trim; if (!set.dark) set.dark = set.rubber; return set;
  }
  // ten summers: the plastic over the lamps has gone a little yellow and a little blind
  function pane() { const m = new THREE.MeshLambertMaterial({ color: 0xcfc9a8, transparent: true, opacity: 0.20, depthWrite: false }); m.name = "vista-pane"; m._shared = m._lampGlass = true; return m; }

  const steps = (a, b, n) => { const L = []; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; };
  const both = (L) => L.concat(flip(L)), front = [0, 0, 1], back = [0, 0, -1];
  // along the car's side at a height, close together where the corner is
  const round2 = (zE, dir, zW, y) => (thin ? [0, 0.03, 0.12] : [0, 0.004, 0.02, 0.05, 0.10, 0.17]).map((d) => [zE - dir * d, null, y]).concat([[zW, null, y]]);
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, E = A.end(S, sec, 1, 0.052), n = thin ? 1 : 3, w = E.xe, th = (L) => L.map((q) => E.of(q[0], q[1])), soft = (L, r) => (thin ? L : round(L, r, n));
    const lamp = soft([[0.350, 0.606], [w - 0.026, 0.608], [w - 0.030, 0.676], [0.520, 0.708], [0.356, 0.712]], [0.014, 0.020, 0.026, 0.05, 0.014]);
    const grille = soft(both([[0.276, 0.612], [0.302, 0.660], [0.284, 0.706]]), [0.016, 0.02, 0.016, 0.016, 0.02, 0.016]), jaw = soft(both([[0.385, 0.366], [0.430, 0.408], [0.396, 0.456]]), [0.02, 0.03, 0.02, 0.02, 0.03, 0.02]);
    A.panel(B, M.paint, E.ring, [th(grille), th(jaw), th(lamp), th(flip(lamp))], (q) => E.at(q), front, [0.105, 0.30]);
    // two openings, dark, slats across them; a line of chrome over the upper one and a badge in it: that is all the jewellery it has
    for (const [L, x, ys, deep] of [[grille, 0.288, [0.634, 0.660, 0.686], 0.10], [jaw, 0.402, [0.386, 0.411, 0.436], 0.13]]) { A.mouth(B, E, L, deep, C, { wall: C.rubber, rim: C.rubber, w: 0.010, k: 6 }); for (const y of thin ? [ys[0], ys[2]] : ys) A.rod(B, C.rib, steps(-x, x, 6).map((u) => E.on(u, y, -0.022)), [0.034, 0.008], { raw: true, k: 6, up: [0, 1, 0.25], caps: false }); }
    A.rod(B, C.silver, steps(-0.292, 0.292, thin ? 4 : 8).map((x) => E.on(x, 0.7125, 0.002)), [0.012, 0.012], { raw: true, k: 6, up: front }); { const o = E.on(0, 0.660, -0.004); B.lathe(C.silver, o, front, [[0.034, -0.008], [0.033, 0.004], [0.027, 0.006], [0.025, 0.002], [0, 0.002]], thin ? 8 : 22); B.bar(C.silver, add(o, [-0.015, -0.004, 0.006]), add(o, [0.016, 0.007, 0.006]), 0.009, 0.006, front); }
    // the bumper: the crack over it, the rubber on it, round the corner and back to the wheel
    const zW = S.axles[0] + S.wheelR + 0.085, X = steps(-1, 1, thin ? 6 : 16).map((u) => u * (w - 0.002)); if (!thin) A.rod(B, C.deep, X.map((x) => E.on(x, 0.578, 0.0008)), [0.0045, 0.002], { raw: true, half: true, k: 4, up: front });
    A.rod(B, C.rubber, X.map((x) => E.on(x, 0.522, -0.001)), [0.038, 0.015], { raw: true, half: true, k: 6, square: 2.6, up: front, caps: false });
    for (const s of [1, -1]) {
      A.rail(B, C.rubber, S, sec, s, round2(zN, 1, zW, 0.522), [0.038, 0.015], { n: 14 });
      // where the dearer one has a fog lamp: a cover with a ring in it
      { const o = E.on(s * 0.562, 0.412, 0), d = unit([s * 0.40, 0, 1]); B.lathe(C.rubber, o, d, [[0.047, -0.006], [0.046, 0.004], [0.040, 0.005], [0.037, -0.004]], thin ? 8 : 20); B.lathe(C.grey, o, d, [[0.037, -0.004], [0.026, -0.002], [0.024, 0.003], [0.018, 0.003], [0.016, -0.003], [0, -0.003]], thin ? 8 : 20); }
      eye(B, E, M, C, s, s > 0 ? lamp : flip(lamp), w);
    }
    A.lip(B, S, sec, C.rubber, null, { mid: 0.020, side: 0.014, wide: 0.006, thick: 0.018 });
  }
  /* The lamp: one tray pressed out of a sheet, two bowls in it with a bulb each, the outer end orange, ten summers over it. */
  function eye(B, E, M, C, s, ring, w) {
    A.mouth(B, E, ring, 0.070, { dark: C.bowl, deep: C.grey }, { wall: C.bowl, rim: C.rubber, w: 0.0085, k: 6 });
    for (const [x, r] of [[0.414, 0.0455], [0.521, 0.0435]]) A.cup(B, { bright: C.bowl, dark: C.grey, lit: M.front }, E.on(s * x, 0.6575, -0.020), unit([s * 0.10, 0, 1]), r, 0.050, 16);
    // (ribbed from top to bottom, and it goes round the corner with the skin)
    const x0 = 0.578, x1 = w - 0.034, m = thin ? 2 : 14, top = (x) => lerp(0.694, 0.672, (x - x0) / (x1 - x0)); B.skin(C.amber, steps(0, 1, m).map((u, i) => { const x = lerp(x0, x1, u), d = -0.012 - (i & 1 ? 0.004 : 0); return [E.on(s * x, 0.618, d), E.on(s * x, top(x), d)]; }), () => [s * 0.3, 0, 1]);
    if (C.pane) A.panel(B, C.pane, ring.map((q) => E.of(q[0], q[1])), null, (q) => E.at(q, 0.001), front, [0.06, 0.3]);
  }

  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, w = p[P.M][0], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), wide = (y) => { for (let i = P.R; i < P.G0; i++) if (y >= p[i][1] && y <= p[i + 1][1]) return lerp(p[i][0], p[i + 1][0], (y - p[i][1]) / Math.max(1e-6, p[i + 1][1] - p[i][1])); return p[P.R][0]; };
    // the bumper: a pressing that stands two fingers off the panel, with a ledge a child sits on
    { const Y = thin ? [0.392, 0.440, 0.640, 0.662] : [0.380, 0.400, 0.440, 0.520, 0.600, 0.640, 0.655, 0.662], out = (y) => 0.026 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs((y - 0.522) / 0.142), 5)), 0.6), X = steps(-1, 1, thin ? 6 : 18); B.skin(M.paint, Y.map((y) => X.map((u) => { const x = u * wide(y); return at(x, y, 0.0008 + out(y) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 9)), 0.5)); })), (q) => [q[0] * 0.2, (q[1] - 0.522) * 6, -1]);
      A.rod(B, C.rubber, X.map((u) => at(u * (w - 0.006), 0.535, 0.026 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 9)), 0.5))), [0.040, 0.014], { raw: true, half: true, k: 6, square: 2.6, up: back, caps: false }); }
    for (const s of [1, -1]) {
      A.rail(B, C.rubber, S, sec, s, round2(zT, -1, S.axles[1] - S.wheelR - 0.085, 0.535), [0.040, 0.014], { n: 14 });
      // a red reflector sunk in each end of it
      { const L = [[0.560, 0.440], [0.655, 0.440], [0.655, 0.466], [0.560, 0.466]].map((q) => at(s * q[0], q[1], 0.0265)); B.poly(C.red, L.map((q) => [q[0], q[1]]), null, (q) => at(q[0], q[1], 0.0262), back); if (!thin) A.rod(B, C.rubber, L, 0.005, { closed: true, raw: true, k: 4, up: back }); }
      lantern(B, S, sec, M, C, s, at, wide);
    }
    // the boot's handle over the plate; one pipe, bent down a little
    A.rod(B, C.silver, steps(-0.17, 0.17, 4).map((x) => at(x, 0.893, 0.008)), [0.020, 0.020], { raw: true, k: 8, square: 3, up: back }); B.quad(C.dark, at(-0.29, 0.725, 0.002), at(0.29, 0.725, 0.002), at(0.29, 0.880, 0.002), at(-0.29, 0.880, 0.002), back);
    A.tip(B, { bright: C.silver, deep: C.deep }, V(-0.470, 0.236, zT - 0.012), unit([0, -0.16, -1]), 0.027, 0.027, 0.110, 1, 18);
    // its name: five letters of chromed plastic
    { const h = 0.034, glyph = { V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]], I: [[0.5, 0, 0.5, 1]], S: [[1, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 1, 0.5], [1, 0.5, 1, 0], [1, 0, 0, 0]], T: [[0, 1, 1, 1], [0.5, 0, 0.5, 1]], A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.25, 0.4, 0.75, 0.4]] }; let x = 0.462; for (const l of thin ? "" : "VISTA") { const ww = l === "I" ? 0.006 : 0.023; for (const [a, b, c, d] of glyph[l]) B.bar(C.silver, at(x - a * ww, 0.905 + b * h, 0.0035), at(x - c * ww, 0.905 + d * h, 0.0035), 0.0052, 0.005, back); x -= ww + 0.013; } }
  }
  /* The back lamp: one moulded piece, red over orange over clear, a bulb behind the red; every pane is
     full in the middle and ribbed so the rain runs off, and all three go round the corner of the wing. */
  function lantern(B, S, sec, M, C, s, at, wide) {
    const x0 = 0.510, y0 = 0.690, y1 = 0.934, x1 = (y) => wide(y) - 0.006, W = A.skinAt(S, sec, s), zT = -S.L / 2, side = 0.105;
    // u runs from its inner edge to the corner (1), and on along the wing (2)
    const on = (u, y, d) => { const c = clamp((u - 0.90) / 0.16, 0, 1), a = at(s * lerp(x0, x1(y), Math.min(1, u)), y, d); if (u <= 0.90) return a; const z = zT + side * clamp(u - 1, 0, 1), t = A.tOf(sec, z, y), b = add(W.at(z, t), W.out(z, t), d); return u >= 1.06 ? b : mixV(a, b, ease(c)); };
    const out = (u) => (u < 0.95 ? back : u < 1.05 ? [s * 0.7, 0, -0.7] : [s, 0, 0]), U = thin ? [0, 0.90, 1.08, 2] : [0, 0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.95, 1.0, 1.06, 1.2, 1.5, 1.86, 2];
    // the black it sits in, with a lip round it
    { const R = []; for (const u of U) R.push([u, y0]); for (const u of U.slice().reverse()) R.push([u, y1 - 0.022 * (u / 2)]); const T = R.map((q) => on(q[0], q[1], 0.012)); B.skin(C.rubber, [y0, y1].map((y) => U.map((u) => on(u, y === y1 ? y1 - 0.022 * (u / 2) : y, 0.004))), (q) => [s * (Math.abs(q[0]) - 0.6), 0, q[2] < zT + 0.09 ? -0.2 : 0]); A.rod(B, C.rubber, T, [0.012, 0.018], { closed: true, raw: true, k: 6, up: (t) => out(R[Math.min(R.length - 1, Math.round(t * R.length))][0]) }); }
    const pane = (mat, a, b, a0, b0, ribs, lift) => { const N = thin ? 2 : ribs * 2, V2 = steps(0, 1, N), Q = U.filter((u) => u > a0 && u < b0); Q.unshift(a0); Q.push(b0); const top = (u) => (b > 0.92 ? b - 0.022 * (u / 2) : b);
      B.skin(mat, V2.map((v) => Q.map((u) => { const e = Math.min(1, Math.min(v, 1 - v) * (b - a) / 0.012, (u - a0) / 0.06, (b0 - u) / 0.10), full = Math.sqrt(Math.max(0, e * (2 - e))); return on(u, lerp(a, top(u), v), 0.005 + full * (0.010 + (lift || 0) + (thin ? 0 : 0.0035 * Math.abs(Math.sin(Math.PI * ribs * v))))); })), (q) => (Math.abs(q[0]) > x1(q[1]) - 0.004 && q[2] > zT + 0.09 ? [s, 0, 0] : [s * 0.05, 0, -1])); };
    pane(C.red, 0.802, 0.928, 0.05, 1.95, 5); pane(C.amber, 0.750, 0.796, 0.05, 1.95, 2); pane(C.clear, 0.698, 0.744, 0.05, 0.97, 2); pane(C.red, 0.698, 0.744, 0.99, 1.95, 2); pane(M.tail, 0.824, 0.902, 0.14, 0.86, 1, 0.0075);
  }

  function side(B, S, sec, M, C) {
    const zF = S.axles[0], zR = S.axles[1], R = S.wheelR; for (const s of [1, -1]) {
      for (const d of S.doors) if (d.side === s) for (const z of d.row ? [d.z0] : [d.z0, d.z1]) A.jamb(B, S, sec, s, z, C.deep);
      seam(B, S, sec, M, C, s, [[zF + R + 0.10, P.R + 0.4], [zF + R + 0.13, P.F], [zF + R + 0.15, P.M]]); seam(B, S, sec, M, C, s, [[zR - R - 0.10, P.R + 0.4], [zR - R - 0.13, P.F], [zR - R - 0.15, P.M]]);
      if (s < 0) seam(B, S, sec, M, C, s, [[zR - 0.06, P.M + 0.30], [zR - 0.06, P.M + 0.80], [zR - 0.21, P.M + 0.80], [zR - 0.21, P.M + 0.30], [zR - 0.06, P.M + 0.30]]);
      const rear = S.doors.find((d) => d.row === 1).z0, front = S.doors.find((d) => d.row === 0).z1, a = zR + R + 0.075, b = zF - R - 0.075; for (const [z0, z1] of [[a, rear - 0.005], [front + 0.005, b]]) if (z1 - z0 > 0.03) strip(B, C.rubber, S, sec, s, [[z0, atY(sec, z0, 0.505)], [z1, atY(sec, z1, 0.505)]], 0.044, 0.012);
    }
    // the aerial, on the left wing, leaning back
    { const z = S.zCowl + 0.10, q = sec(z).pts, o = V(q[P.S][0] - 0.030, q[P.G0][1] - 0.004, z), e = add(o, [-0.02, 0.62, -0.30]); B.tube(C.rubber, add(o, [0, -0.004, 0]), add(o, [0, 0.022, -0.008]), 0.016, 0.009, 8); B.bar(C.grey, o, e, 0.0045, 0.0045); B.bar(C.rubber, add(e, [0, -0.006, 0.003]), add(e, [0, 0.008, -0.004]), 0.009, 0.009); }
  }
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, a = d.z0 + 0.006, b = d.z1 - 0.006; strip(B, C.dark, S, sec, s, [a, (a + b) / 2, b].map((z) => [z, atY(sec, z, 0.505)]), 0.044, 0.012);
    if (H) { const o = V(H.x, H.y, H.z), n = [s, 0, 0]; B.bar(C.dark, add(add(o, n, 0.013), [0, 0, 0.082]), add(add(o, n, 0.013), [0, 0, -0.082]), 0.036, 0.018, n); }
    if (d.row === 1) return;
    // the mirror: black plastic, a loaf of it on a short arm
    const z = b - 0.110, q = sec(z).pts, x = q[P.S][0], y = q[P.G0][1]; A.mirror(B, { shell: C.dark, arm: C.dark, glass: C.silver, edge: C.deep }, { s: s, foot: V(s * (x - 0.042), y + 0.004, z + 0.020), at: V(s * (x + 0.108), y + 0.076, z - 0.030), w: 0.098, h: 0.060, d: 0.098, e: 0.52, taper: 0.08, yaw: 0.06, arm: 0.066 });
  }

  /* ---- WHOSE IT IS. Off the place where one first meets it: a parked car keeps its owner. */
  // on a lot, or new from one, it is nobody's yet: no dent, no trim gone, nothing in it (and so it stays when he has bought it)
  function luck(c) { if (c._forSale || c._priceCard || c._showroomBought) c._luck = 0.93; if (c._luck == null) { const s = Math.sin(Math.round(c.pos.x * 3) * 12.9898 + Math.round(c.pos.z * 3) * 78.233) * 43758.5453; c._luck = s - Math.floor(s); } return c._luck; }
  function who(c) { if (c.model && c.model.livery === "taxi") return "cab"; const r = luck(c); return r < 0.30 ? "family" : r < 0.54 ? "trade" : r < 0.74 ? "student" : r < 0.92 ? "old" : "tidy"; }
  // one in five has lost the trim of a front wheel: steel, rust and four nuts under it
  function mine(c, v) { const r = (luck(c) * 97) % 1; if (r > 0.2 || !CBZ.carWheels || !CBZ.carWheels.steel) return; const W = []; v.traverse((o) => { if (o.userData && o.userData.playerWheel && o.isMesh) W.push(o); }); W.sort((a, b) => b.position.z - a.position.z); const w = W[r < 0.1 ? 0 : 1]; if (w) CBZ.carWheels.steel(w); }

  const HUE = { black: 0x050505, grey: 0x1a1c1e, pale: 0x4c4a44, white: 0x6a6a66, red: 0x5c0b09, wine: 0x2c0608, blue: 0x0a1a48, sky: 0x14406a, green: 0x07300d, yellow: 0x8a5e04, orange: 0xa02a03, silver: 0x5c5f62, brown: 0x371a09, tan: 0x4a3216, wood: 0x3c1e09, paper: 0x5a574b, glowR: 0xb01004, glowG: 0x0c7a1c };
  let dyes = null; const D = () => { if (!dyes) { dyes = {}; for (const k in HUE) dyes[k] = K.dye(HUE[k], /^glow/.test(k) ? 2.2 : 1); } return dyes; };
  function room(I, owner) {
    const g = new THREE.Group(), B = new Bench(), C = D(), up = [0, 1, 0], me = [0, 0, -1], fz = I.dashFaceZ, yd = I.dashTopY, seat = (id) => I.seatLayout.seats.find((q) => q.id === id), drv = seat("driver"), sht = seat("shotgun"), rl = seat("rearL"), rr = seat("rearR"), shelf = [I.beltY - 0.034, (rl.z - 0.30 + I.zRear + 0.09) / 2], cush = rl.cushionY + 0.006;
    // a box lying about: middle, size, turned by yaw
    const box = (mat, x, y, z, w, h, d, yaw, T) => { const a = yaw || 0, q = [Math.sin(a) * d / 2, 0, Math.cos(a) * d / 2]; (T || B).bar(mat, V(x - q[0], y, z - q[2]), V(x + q[0], y, z + q[2]), w, h, up); };
    const ball = (mat, x, y, z, rx, ry, rz, T, from) => { const R = [], n = 5, m = 9; for (let i = 0; i <= n; i++) { const a = lerp(from == null ? -Math.PI / 2 : from, Math.PI / 2, i / n), r = []; for (let j = 0; j <= m; j++) { const b = j / m * Math.PI * 2; r.push(V(x + Math.cos(b) * Math.cos(a) * rx, y + Math.sin(a) * ry, z + Math.sin(b) * Math.cos(a) * rz)); } R.push(r); } (T || B).skin(mat, R, V(x, y - ry * 0.2, z)); };
    const cup = (mat, lid, x, y, z, r, h) => { B.tube(mat, V(x, y, z), V(x, y + h, z), r * 0.78, r, 10); B.disc(lid, V(x, y + h, z), up, r * 1.06, 10, 0.004); };
    const hang = (name, x, y, z, fn) => { const T = new Bench(), h = new THREE.Group(); fn(T); T.hang(h); h.name = name; h.position.set(x, y, z); g.add(h); }, CORD = 0.040;      // (looped over the mirror's stalk: so much of it hangs behind the mirror)

    // ---- every one of them: a radio with two knobs, the brake lever, keys in the lock, change in the tray, rubber mats
    { const y = yd - 0.205, z = fz - 0.044; B.bar(C.black, V(-0.105, y, z), V(0.105, y, z), 0.010, 0.056, up); B.bar(C.glowG, V(-0.040, y + 0.010, z - 0.006), V(0.045, y + 0.010, z - 0.006), 0.003, 0.018, up); for (const s of [1, -1]) B.tube(C.silver, V(s * 0.082, y, z - 0.004), V(s * 0.082, y, z - 0.020), 0.014, 0.012, 8); for (const s of [1, -1]) B.disc(C.silver, V(s * 0.082, y, z - 0.020), me, 0.012, 8); for (let i = 0; i < 5; i++) B.bar(C.grey, V(-0.052 + i * 0.022, y - 0.016, z - 0.008), V(-0.036 + i * 0.022, y - 0.016, z - 0.008), 0.004, 0.011, up); }
    { const y = I.cushionY + 0.055, x = 0.088, z = drv.z - 0.02; B.bar(C.grey, V(x, y, z - 0.10), V(x, y + 0.055, z + 0.13), 0.020, 0.024, up); B.bar(C.black, V(x, y + 0.050, z + 0.11), V(x, y + 0.072, z + 0.20), 0.028, 0.030, up); }
    { const W = I.wheel, k = V(W.x - 0.085, W.y - 0.075, W.z + 0.075); B.bar(C.silver, k, add(k, [-0.016, 0, -0.040]), 0.004, 0.018, up); B.bar(C.silver, add(k, [-0.016, -0.004, -0.036]), add(k, [-0.018, -0.075, -0.034]), 0.012, 0.003, me); B.bar(owner === "cab" ? C.yellow : C.red, add(k, [-0.020, -0.012, -0.040]), add(k, [-0.026, -0.090, -0.042]), 0.022, 0.006, me); }
    for (let i = 0; i < 4; i++) B.disc(i & 1 ? C.tan : C.silver, V(0.02 - i * 0.017, I.cushionY + 0.0775 + i * 0.001, fz - 0.10 - (i % 3) * 0.018), up, 0.0095, 7, 0.001);
    for (const q of [drv, sht, rl, rr]) { const x = q.row ? Math.sign(q.x) * 0.42 : q.x, z0 = q.z + 0.30, z1 = q.row ? drv.z - 0.34 : I.zFront - 0.16; for (let i = 0; i < 4; i++) box(C.black, x - 0.135 + i * 0.09, I.floorY + 0.022, (z0 + z1) / 2, 0.066, 0.012, Math.max(0.1, z1 - z0)); }
    const holder = V(0, I.cushionY + 0.066, drv.z + 0.030);

    if (owner === "family") {
      // the seat a child sits in: a shell with wings, a cushion, red straps that meet in a buckle; on the other side a bear, belted in
      const x = rr.x + 0.05, y = cush, z = rr.z - 0.02; box(C.grey, x, y + 0.045, z + 0.02, 0.36, 0.09, 0.38); const back = (u, v, d) => V(x + u, y + 0.08 + v, z - 0.13 - v * 0.24 + d); B.bar(C.grey, back(0, 0, -0.03), back(0, 0.50, -0.03), 0.34, 0.05, [0, 0, 1]); B.bar(C.sky, back(0, 0.02, 0.006), back(0, 0.49, 0.006), 0.25, 0.030, [0, 0, 1]); box(C.sky, x, y + 0.100, z + 0.045, 0.25, 0.030, 0.28); for (const s of [1, -1]) { B.bar(C.grey, back(s * 0.165, 0.18, 0.05), back(s * 0.175, 0.48, 0.05), 0.035, 0.15, [0, 0, 1]); box(C.grey, x + s * 0.165, y + 0.125, z + 0.06, 0.040, 0.09, 0.26); B.bar(C.red, back(s * 0.060, 0.40, 0.024), back(s * 0.018, 0.10, 0.034), 0.024, 0.006, [0, 0, 1]); } box(C.black, x, y + 0.165, z - 0.035, 0.036, 0.030, 0.020); ball(C.pale, x, y + 0.545, z - 0.225, 0.13, 0.055, 0.035);
      { const bx = rl.x - 0.03, by = cush + 0.10, bz = rl.z - 0.07; ball(C.brown, bx, by, bz, 0.075, 0.095, 0.065); ball(C.brown, bx, by + 0.135, bz + 0.005, 0.062, 0.058, 0.056); ball(C.tan, bx, by + 0.120, bz + 0.052, 0.028, 0.022, 0.022); for (const s of [1, -1]) { ball(C.brown, bx + s * 0.050, by + 0.185, bz, 0.021, 0.021, 0.012); ball(C.brown, bx + s * 0.050, by - 0.065, bz + 0.075, 0.032, 0.030, 0.058); ball(C.brown, bx + s * 0.082, by + 0.030, bz + 0.030, 0.026, 0.050, 0.030); box(C.black, bx + s * 0.022, by + 0.146, bz + 0.056, 0.010, 0.010, 0.008); } }
      // handkerchiefs on the shelf, juice in the holder, a drawing on the floor, a yellow sign in the back window, a blind with suckers on the child's side
      box(C.sky, 0.22, shelf[0] + 0.028, shelf[1], 0.23, 0.055, 0.115, 1.35); B.tri(C.white, V(0.19, shelf[0] + 0.055, shelf[1]), V(0.25, shelf[0] + 0.055, shelf[1] + 0.01), V(0.225, shelf[0] + 0.105, shelf[1] - 0.01), [0, 0, 1]); B.tri(C.white, V(0.19, shelf[0] + 0.055, shelf[1]), V(0.25, shelf[0] + 0.055, shelf[1] + 0.01), V(0.225, shelf[0] + 0.105, shelf[1] - 0.01), [0, 0, -1]);
      box(C.orange, holder[0], holder[1] + 0.045, holder[2], 0.042, 0.095, 0.032, 0.3); B.bar(C.white, add(holder, [0.008, 0.090, 0]), add(holder, [0.024, 0.135, -0.004]), 0.004, 0.004);
      { const z = I.zRoofRear - 0.285, y = I.beltY + 0.215, q = (a, b) => V(-0.36 + a, y + b, z + b * 1.35); for (const [k, m, d] of [[0.075, C.black, 0], [0.066, C.yellow, 1]]) for (const n of [1, -1]) B.quad(m, add(q(0, -k), [0, 0.0015 * d * n, -0.0015 * d * n]), add(q(k, 0), [0, 0.0015 * d * n, -0.0015 * d * n]), add(q(0, k), [0, 0.0015 * d * n, -0.0015 * d * n]), add(q(-k, 0), [0, 0.0015 * d * n, -0.0015 * d * n]), [0, n, -n]); }
      { const x0 = -(I.w / 2 - 0.066), x1 = x0 + 0.078, z0 = rr.z + 0.02, y0 = I.beltY + 0.02, y1 = I.windowTopY - 0.04; for (const n of [1, -1]) B.quad(C.black, V(x0, y0, z0), V(x0, y0, z0 + 0.42), V(x1, y1, z0 + 0.38), V(x1, y1, z0 + 0.06), [n, 0, 0]); ball(C.yellow, lerp(x0, x1, 0.5) + 0.004, (y0 + y1) / 2, z0 + 0.22, 0.003, 0.055, 0.055); }
      { const o = V(-0.40, I.floorY + 0.030, rr.z + 0.40); box(C.paper, o[0], o[1], o[2], 0.21, 0.002, 0.29, 0.4); B.disc(C.yellow, add(o, [0.05, 0.002, 0.07]), up, 0.026, 8); box(C.red, o[0] - 0.02, o[1] + 0.002, o[2] - 0.03, 0.07, 0.002, 0.06, 0.4); box(C.green, o[0] - 0.01, o[1] + 0.002, o[2] - 0.10, 0.16, 0.002, 0.014, 1.97); }
    } else if (owner === "trade") {
      // a helmet on the shelf, a vest over the seat, the box with his tools on the back seat, a flask, gloves, a level, a roll of tape
      ball(C.yellow, -0.30, shelf[0] + 0.004, shelf[1], 0.120, 0.120, 0.145, null, 0); B.tube(C.yellow, V(-0.30, shelf[0] + 0.004, shelf[1]), V(-0.30, shelf[0] + 0.012, shelf[1]), 0.150, 0.135, 14); B.bar(C.yellow, V(-0.30, shelf[0] + 0.118, shelf[1] - 0.09), V(-0.30, shelf[0] + 0.118, shelf[1] + 0.09), 0.022, 0.016, up);
      { const q = sht, back = (u, v, d) => V(q.x + u, q.cushionY + 0.02 + v, q.z - 0.205 - v * 0.2 + d); for (const s of [1, -1]) { B.bar(C.orange, back(s * 0.110, 0.12, 0.066), back(s * 0.110, 0.40, 0.066), 0.165, 0.014, [0, 0, 1]); B.bar(C.orange, back(s * 0.118, 0.39, 0.066), back(s * 0.118, 0.61, 0.074), 0.105, 0.014, [0, 0, 1]); B.bar(C.silver, back(s * 0.118, 0.13, 0.075), back(s * 0.118, 0.60, 0.083), 0.034, 0.006, [0, 0, 1]); } B.bar(C.silver, back(-0.190, 0.24, 0.077), back(0.190, 0.24, 0.077), 0.034, 0.006, [0, 0, 1]); B.bar(C.orange, back(0, 0.12, -0.122), back(0, 0.61, -0.122), 0.37, 0.014, [0, 0, 1]); B.bar(C.silver, back(-0.20, 0.30, -0.136), back(0.20, 0.30, -0.136), 0.036, 0.006, [0, 0, 1]); for (const s of [1, -1]) B.bar(C.orange, back(s * 0.125, 0.605, -0.13), back(s * 0.115, 0.605, 0.080), 0.105, 0.016, up); }
      { const o = V(rl.x - 0.06, cush, rl.z + 0.02); box(C.red, o[0], o[1] + 0.085, o[2], 0.40, 0.17, 0.20, 0.12); box(C.black, o[0], o[1] + 0.180, o[2], 0.41, 0.022, 0.21, 0.12); B.bar(C.black, add(o, [-0.10, 0.225, 0]), add(o, [0.10, 0.225, 0]), 0.024, 0.020, up); for (const s of [1, -1]) { B.bar(C.black, add(o, [s * 0.10, 0.19, 0]), add(o, [s * 0.10, 0.225, 0]), 0.020, 0.018, [0, 0, 1]); box(C.silver, o[0] + s * 0.12, o[1] + 0.160, o[2] + 0.106, 0.034, 0.040, 0.010, 0.12); } }
      box(C.yellow, -0.10, cush + 0.024, rr.z + 0.12, 0.060, 0.045, 0.78, 1.45); box(C.glowG, -0.10, cush + 0.049, rr.z + 0.12, 0.022, 0.004, 0.050, 1.45); { const t = V(-0.42, cush + 0.020, rr.z - 0.03); B.tube(C.silver, add(t, [0, -0.020, 0]), add(t, [0, 0.022, 0]), 0.052, 0.052, 14); B.disc(C.silver, add(t, [0, 0.022, 0]), up, 0.052, 14); B.disc(C.brown, add(t, [0, 0.0235, 0]), up, 0.030, 10); }
      B.tube(C.green, holder, add(holder, [0, 0.19, 0]), 0.033, 0.033, 12); B.tube(C.silver, add(holder, [0, 0.19, 0]), add(holder, [0, 0.245, 0]), 0.029, 0.026, 12); B.disc(C.silver, add(holder, [0, 0.245, 0]), up, 0.026, 12);
      for (const [dx, a] of [[-0.34, 0.5], [-0.43, 0.9]]) { const o = V(dx, yd + 0.030, fz + 0.10); box(C.tan, o[0], o[1], o[2], 0.075, 0.024, 0.11, a); for (let i = 0; i < 4; i++) { const u = (i - 1.5) * 0.018, q = [Math.sin(a), 0, Math.cos(a)], e = add(add(o, q, 0.055), [q[2], 0, -q[0]], u); B.bar(C.tan, e, add(e, q, 0.055 - Math.abs(i - 1.4) * 0.008), 0.015, 0.018, up); } } box(C.paper, -0.18, yd + 0.022, fz + 0.12, 0.10, 0.008, 0.17, 1.2);
    } else if (owner === "student") {
      // two dice under the mirror, books and a bag behind, supper beside him, a parking bill he has not opened
      hang("sway", I.mirror.x, I.mirror.y, I.mirror.z, (T) => { for (const s of [1, -1]) { const y = -0.115 - CORD - (s > 0 ? 0.030 : 0), x = s * 0.022; T.bar(C.white, V(0, 0, 0), V(x, y + 0.02, 0), 0.0030, 0.0030); T.bar(C.red, V(x, y - 0.018, 0), V(x, y + 0.018, 0), 0.036, 0.036, [0, 0, 1]); for (const [u, v] of s > 0 ? [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]] : [[-1, 1], [1, -1], [0, 0]]) for (const n of [1, -1]) T.disc(C.white, V(x + u * 0.0095, y + v * 0.0095, n * 0.0184), [0, 0, n], 0.0036, 6); } });
      for (const [i, m] of [[0, C.blue], [1, C.wine], [2, C.tan], [3, C.green]]) { const a = 0.2 + Math.sin(i * 2.1) * 0.35, y = cush + 0.018 + i * 0.034; box(m, rl.x - 0.06, y, rl.z + 0.02, 0.19, 0.033, 0.26, a); box(C.paper, rl.x - 0.056, y, rl.z + 0.021, 0.187, 0.025, 0.254, a); }
      { const x = rr.x + 0.05, z = rr.z - 0.06; ball(C.blue, x, cush + 0.17, z, 0.155, 0.20, 0.115); ball(C.sky, x, cush + 0.11, z + 0.105, 0.105, 0.085, 0.040); for (const s of [1, -1]) B.bar(C.black, V(x + s * 0.06, cush + 0.34, z + 0.02), V(x + s * 0.085, cush + 0.05, z - 0.115), 0.028, 0.008, [0, 0, 1]); B.bar(C.silver, V(x - 0.08, cush + 0.155, z + 0.140), V(x + 0.08, cush + 0.155, z + 0.140), 0.006, 0.006); }
      { const o = V(sht.x, sht.cushionY + 0.030, sht.z + 0.02); box(C.paper, o[0], o[1], o[2], 0.34, 0.042, 0.34, 0.25); B.disc(C.red, add(o, [0, 0.0215, 0]), up, 0.085, 12); B.disc(C.yellow, add(o, [0, 0.0222, 0]), up, 0.055, 10); } cup(C.white, C.black, holder[0], holder[1], holder[2], 0.036, 0.115); box(C.brown, holder[0], holder[1] + 0.060, holder[2], 0.052, 0.035, 0.052);
      box(C.yellow, 0.30, yd + 0.020, fz + 0.16, 0.09, 0.003, 0.17, 0.5); box(C.white, -0.35, yd + 0.024, fz + 0.09, 0.075, 0.014, 0.15, 1.1); box(C.black, -0.35, yd + 0.032, fz + 0.09, 0.066, 0.003, 0.138, 1.1); cup(C.red, C.black, 0.10, I.floorY + 0.028, rl.z + 0.33, 0.034, 0.10);
      { const z = I.zRoofRear - 0.475, y = I.beltY + 0.070; [[C.red, 0.40, 0.060], [C.sky, 0.32, 0.045], [C.white, 0.245, 0.055]].forEach(([m, x, h]) => { for (const n of [1, -1]) B.quad(m, V(x - 0.03, y, z), V(x + 0.03, y, z), V(x + 0.03, y + h * 0.6, z + h * 0.8), V(x - 0.03, y + h * 0.6, z + h * 0.8), [0, n, -n]); }); }
    } else if (owner === "old") {
      // the dog on the shelf: body here, head on its own spring. A hat beside it, a rug folded on the seat, a map, peppermints
      { const o = V(0.26, shelf[0], shelf[1] + 0.02); ball(C.tan, o[0], o[1] + 0.045, o[2] + 0.02, 0.042, 0.042, 0.085); for (const s of [1, -1]) for (const d of [-0.05, 0.075]) box(C.tan, o[0] + s * 0.026, o[1] + 0.014, o[2] + d + 0.02, 0.022, 0.028, 0.040); B.bar(C.tan, add(o, [0, 0.060, 0.095]), add(o, [0.012, 0.100, 0.115]), 0.012, 0.012); hang("nod", o[0], o[1] + 0.080, o[2] - 0.055, (T) => { ball(C.tan, 0, 0.026, -0.020, 0.036, 0.034, 0.040, T); ball(C.tan, 0, 0.014, -0.058, 0.021, 0.018, 0.026, T); ball(C.black, 0, 0.020, -0.082, 0.008, 0.007, 0.007, T); for (const s of [1, -1]) { ball(C.brown, s * 0.036, 0.018, -0.012, 0.010, 0.030, 0.018, T); ball(C.black, s * 0.015, 0.038, -0.052, 0.005, 0.005, 0.005, T); } T.bar(C.red, V(-0.024, -0.002, 0.006), V(0.024, -0.002, 0.006), 0.014, 0.034, [0, 0, 1]); }); }
      { const o = V(-0.28, shelf[0] + 0.006, shelf[1]); B.tube(C.grey, o, add(o, [0, 0.006, 0]), 0.145, 0.140, 16); B.disc(C.grey, add(o, [0, 0.006, 0]), up, 0.140, 16); B.tube(C.grey, add(o, [0, 0.006, 0]), add(o, [0, 0.095, 0]), 0.092, 0.078, 14); B.disc(C.grey, add(o, [0, 0.095, 0]), up, 0.078, 14, -0.018); B.tube(C.black, add(o, [0, 0.008, 0]), add(o, [0, 0.034, 0]), 0.094, 0.090, 14); }
      { const o = V(rr.x + 0.03, cush, rr.z + 0.01); for (let i = 0; i < 3; i++) box(C.wine, o[0], o[1] + 0.020 + i * 0.036, o[2], 0.40 - i * 0.012, 0.034, 0.32 - i * 0.012); for (let i = 0; i < 4; i++) { box(C.green, o[0] - 0.14 + i * 0.093, o[1] + 0.1105, o[2], 0.020, 0.002, 0.29); box(C.yellow, o[0], o[1] + 0.1112, o[2] - 0.105 + i * 0.070, 0.37, 0.002, 0.007); } }
      box(C.paper, sht.x, sht.cushionY + 0.026, sht.z + 0.03, 0.14, 0.018, 0.25, 0.3); box(C.sky, sht.x, sht.cushionY + 0.036, sht.z + 0.03, 0.13, 0.002, 0.24, 0.3); B.bar(C.red, V(sht.x - 0.05, sht.cushionY + 0.0385, sht.z - 0.05), V(sht.x + 0.04, sht.cushionY + 0.0385, sht.z + 0.12), 0.005, 0.002, up); box(C.white, 0.0, I.cushionY + 0.090, drv.z - 0.13, 0.055, 0.022, 0.085, 0.4); box(C.green, 0.0, I.cushionY + 0.1016, drv.z - 0.13, 0.040, 0.002, 0.060, 0.4);
      { const y = shelf[0] + 0.030; box(C.pale, 0.0, y, shelf[1], 0.115, 0.060, 0.23, 1.57); for (let i = 0; i < 6; i++) ball(C.wine, -0.10 + i * 0.04, y - 0.02, shelf[1] + 0.060, 0.016, 0.012, 0.010); }
      for (const q of [drv, sht]) { const y = q.cushionY + 0.70, z = q.z - 0.30; B.bar(C.white, V(q.x, y - 0.02, z + 0.060), V(q.x, y + 0.140, z + 0.030), 0.20, 0.006, [0, 0, 1]); }
    } else if (owner === "cab") {
      // the wall of clear plastic, the meter running, his licence where one can read it, beads to sit on, a crown that smells of vanilla
      { const z = drv.z - 0.33, x = 0.70, y0 = I.cushionY + 0.34, y1 = I.roofY - 0.085; for (const [a, b] of [[V(-x, y0, z), V(x, y0, z)], [V(-x + 0.10, y1, z - 0.03), V(x - 0.10, y1, z - 0.03)], [V(-x, y0, z), V(-x + 0.10, y1, z - 0.03)], [V(x, y0, z), V(x - 0.10, y1, z - 0.03)]]) B.bar(C.silver, a, b, 0.018, 0.018, [0, 0, 1]); B.quad(mats().pane, V(-x, y0, z), V(x, y0, z), V(x - 0.10, y1, z - 0.03), V(-x + 0.10, y1, z - 0.03), me); B.bar(C.black, V(-0.13, y0 + 0.045, z - 0.012), V(0.13, y0 + 0.045, z - 0.012), 0.075, 0.020, me); B.bar(C.white, V(-0.34, y1 - 0.13, z - 0.034), V(-0.17, y1 - 0.13, z - 0.034), 0.105, 0.004, me); B.bar(C.tan, V(-0.325, y1 - 0.13, z - 0.037), V(-0.275, y1 - 0.13, z - 0.037), 0.060, 0.004, me); for (let i = 0; i < 3; i++) B.bar(C.grey, V(-0.26, y1 - 0.112 - i * 0.018, z - 0.037), V(-0.185 - i * 0.008, y1 - 0.112 - i * 0.018, z - 0.037), 0.006, 0.003, me); }
      { const o = V(0.0, yd + 0.052, fz + 0.045); box(C.black, o[0], o[1], o[2], 0.17, 0.072, 0.09); B.bar(C.grey, add(o, [0, -0.035, 0.0]), add(o, [0, -0.060, 0.0]), 0.05, 0.05, [0, 0, 1]); const SEG = { 8: 127, 4: 0x66, 0: 0x3f, 1: 0x06, 2: 0x5b }, z = o[2] - 0.0465; [..."1240"].forEach((n, i) => { const x = 0.054 - i * 0.036, on = SEG[n]; const flat = (y) => B.bar(C.glowR, V(x - 0.009, o[1] + y, z), V(x + 0.009, o[1] + y, z), 0.0042, 0.002, me), post = (d, y) => B.bar(C.glowR, V(x + d * 0.0115, o[1] + y - 0.0065, z), V(x + d * 0.0115, o[1] + y + 0.0065, z), 0.0042, 0.002, me); if (on & 1) flat(0.021); if (on & 64) flat(0.004); if (on & 8) flat(-0.013); if (on & 32) post(1, 0.0125); if (on & 2) post(-1, 0.0125); if (on & 16) post(1, -0.0045); if (on & 4) post(-1, -0.0045); }); B.bar(C.glowR, V(-0.036, o[1] - 0.015, z), V(-0.036, o[1] - 0.011, z), 0.004, 0.002, me); }
      { const q = drv; for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { const u = (j - 2.5) * 0.045, v = i * 0.056; B.disc(C.wood, V(q.x + u, q.cushionY + 0.075 + v, q.z - 0.168 - v * 0.2), [0, 0.2, 1], 0.021, 6, 0.013); if (i < 6) B.disc(C.wood, V(q.x + u, q.cushionY + 0.020, q.z - 0.11 + i * 0.052), up, 0.021, 6, 0.013); } }
      hang("sway", I.mirror.x, I.mirror.y, I.mirror.z, (T) => { T.bar(C.white, V(0, 0, 0), V(0, -0.055 - CORD, 0), 0.0030, 0.0030); T.bar(C.yellow, V(-0.030, -0.092 - CORD, 0), V(0.030, -0.092 - CORD, 0), 0.026, 0.008, [0, 0, 1]); for (const x of [-0.026, 0, 0.026]) T.bar(C.yellow, V(x, -0.080 - CORD, 0), V(x * 1.15, -0.052 - CORD - (x ? 0.006 : 0), 0), 0.012, 0.006, [0, 0, 1]); });
      cup(C.sky, C.white, holder[0], holder[1], holder[2], 0.037, 0.12); box(C.paper, sht.x, sht.cushionY + 0.028, sht.z + 0.02, 0.27, 0.022, 0.34, 0.15); for (let i = 0; i < 5; i++) box(C.grey, sht.x + 0.01, sht.cushionY + 0.0402, sht.z - 0.10 + i * 0.045, 0.20, 0.002, i ? 0.012 : 0.034, 0.15); box(C.green, 0.30, yd + 0.022, fz + 0.13, 0.055, 0.006, 0.13, 1.4);
    } else {
      // kept as it came: a little tree under the mirror and nothing else
      hang("sway", I.mirror.x, I.mirror.y, I.mirror.z, (T) => { T.bar(C.white, V(0, 0, 0), V(0, -0.044 - CORD, 0), 0.0030, 0.0030); for (let i = 0; i < 3; i++) { const y = -0.072 - CORD - i * 0.022, w = 0.020 + i * 0.009; for (const n of [1, -1]) T.tri(C.green, V(-w, y, 0), V(w, y, 0), V(0, y + 0.034, 0), [0, 0, n]); } T.bar(C.brown, V(0, -0.116 - CORD, 0), V(0, -0.130 - CORD, 0), 0.010, 0.003, [0, 0, 1]); }); box(C.black, -0.42, yd + 0.022, fz + 0.12, 0.06, 0.010, 0.13, 1.3);
    }
    B.hang(g); return g;
  }

  /* ---- WHAT HAS HAPPENED TO IT. A dent the size of a hand with a scrape through it, or
     a sticker on the bumper: made once per place, worn by whoever has it. The dent lies
     flush on the skin and is shaded as if it went in two fingers deep. */
  let marks = null;
  function mark(S, sec) {
    const at = (s, z, i) => { const p = sec(z).pts, k = Math.min(P.RC - 1, Math.floor(i)), t = i - k, x = lerp(p[k][0], p[k + 1][0], t); return V(s * x, lerp(p[k][1], p[k + 1][1], t), z + sweep(x, z)); };
    const dent = (s, z, y, rz, ry) => { const n = 8, m = 8, R = []; for (let i = 0; i <= n; i++) { const r = []; for (let j = 0; j <= m; j++) { const u = i / n * 2 - 1, v = j / m * 2 - 1, zz = z + u * rz, q = at(s, zz, atY(sec, zz, y + v * ry)); r.push([q, u, v]); } R.push(r); } const pos = [], nor = [], N = (i, j) => { const a = R[Math.max(0, i - 1)][j][0], b = R[Math.min(n, i + 1)][j][0], c = R[i][Math.max(0, j - 1)][0], d = R[i][Math.min(m, j + 1)][0]; let k = unit(cross(sub(b, a), sub(d, c))); if (k[0] * s < 0) k = [-k[0], -k[1], -k[2]]; return k; };
      const V2 = (i, j) => { const [q, u, v] = R[i][j], k = N(i, j), w = Math.sqrt(u * u + v * v * 1.2), g = w < 1 ? Math.sin(w * Math.PI) * 0.62 : 0; return { p: add(q, k, 0.0015), n: unit(add(add(k, [0, 0, 1], -u / (w || 1) * g), [0, 1, 0], -v / (w || 1) * g)), w: w }; };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = V2(i, j), b = V2(i + 1, j), c = V2(i + 1, j + 1), d = V2(i, j + 1); if (Math.min(a.w, b.w, c.w, d.w) > 1) continue; for (const t of [[a, b, c], [a, c, d]]) { const f = cross(sub(t[1].p, t[0].p), sub(t[2].p, t[0].p)), o = f[0] * s < 0 ? [t[0], t[2], t[1]] : t; for (const e of o) { pos.push(...e.p); nor.push(...e.n); } } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g._shared = true; return g; };
    const scrape = (s, z0, z1, y, B) => { const C = D(); for (let k = 0; k < 4; k++) { const a = z0 + k * 0.05, b = z1 - k * 0.035, yy = y + (k - 1.5) * 0.011; for (let i = 0; i < 3; i++) { const q = (t) => { const z = lerp(a, b, t), e = at(s, z, atY(sec, z, yy + t * 0.012)); return add(e, [s, 0, 0], 0.0022); }; B.ribbon(k & 1 ? C.white : C.grey, q(i / 3), q((i + 1) / 3), 0.0028 + (k === 2 ? 0.002 : 0), [s, 0, 0]); } } };
    const one = (fn) => { const B = new Bench(), g = new THREE.Group(); fn(B); B.hang(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.geometry._shared = true; } }); return g; }, zT = -S.L / 2, f = (x, d) => zT + sweep(x, zT) - d;
    const zD = lerp(S.doors.find((d) => d.row === 1).z0, S.doors.find((d) => d.row === 1).z1, 0.45), zW = S.axles[0] + S.wheelR + 0.24;
    marks = { dents: [[dent(1, zD, 0.68, 0.20, 0.11), one((B) => scrape(1, zD - 0.24, zD + 0.20, 0.655, B))], [dent(-1, zW, 0.60, 0.15, 0.09), one((B) => scrape(-1, zW - 0.13, zW + 0.16, 0.60, B))], [dent(-1, S.axles[1] - S.wheelR - 0.24, 0.70, 0.17, 0.10), one((B) => scrape(-1, S.axles[1] - S.wheelR - 0.42, S.axles[1] - S.wheelR - 0.08, 0.68, B))]],
      stick: [one((B) => { const C = D(), q = (x, y, d) => V(x, y, f(x, d)); B.quad(C.white, q(-0.22, 0.585, 0.003), q(-0.44, 0.585, 0.003), q(-0.44, 0.650, 0.003), q(-0.22, 0.650, 0.003), [0, 0, -1]); B.quad(C.red, q(-0.235, 0.592, 0.0036), q(-0.425, 0.592, 0.0036), q(-0.425, 0.606, 0.0036), q(-0.235, 0.606, 0.0036), [0, 0, -1]); for (let i = 0; i < 6; i++) B.quad(C.blue, q(-0.245 - i * 0.031, 0.615, 0.0036), q(-0.266 - i * 0.031, 0.615, 0.0036), q(-0.266 - i * 0.031, 0.641, 0.0036), q(-0.245 - i * 0.031, 0.641, 0.0036), [0, 0, -1]); }),
        // the family on the boot: father, mother, a child, the cat
        one((B) => { const C = D(), q = (x, y) => V(x, y, f(x, 0.0034)); let x = -0.335; for (const [h, r] of [[0.075, 0.011], [0.070, 0.011], [0.045, 0.010]]) { const y = 0.705; B.disc(C.white, q(x, y + h), [0, 0, -1], r, 8); B.ribbon(C.white, q(x, y + h - r), q(x, y + h * 0.36), 0.006, [0, 0, -1]); for (const s of [1, -1]) { B.ribbon(C.white, q(x, y + h * 0.38), q(x + s * 0.010, y), 0.005, [0, 0, -1]); B.ribbon(C.white, q(x, y + h * 0.66), q(x + s * 0.015, y + h * 0.45), 0.004, [0, 0, -1]); } x -= 0.040; } B.disc(C.white, q(x, 0.720), [0, 0, -1], 0.012, 8); B.ribbon(C.white, q(x + 0.010, 0.714), q(x + 0.020, 0.738), 0.004, [0, 0, -1]); B.disc(C.white, q(x - 0.012, 0.732), [0, 0, -1], 0.008, 6); })] };
  }
  function near(pit, c, v) {
    if (!marks) return; const r = (luck(c) * 31) % 1, t = who(c); let paint = null; if (r < 0.34) { v.traverse((o) => { if (!paint && o.isMesh && o.material && (o.material._bodyPaint || o.material._playerCarOwned)) paint = o.material; }); const d = marks.dents[Math.floor(r / 0.34 * 3) % 3]; const g = new THREE.Group(); g.name = "vista_dent"; if (paint) g.add(new THREE.Mesh(d[0], paint)); g.add(d[1].clone()); pit.add(g); pit.userData.dent = g; pit.userData.onDoor = d === marks.dents[0]; live(pit, c); }
    if (t === "family") { const f = marks.stick[1].clone(); pit.add(f); pit.userData.onLid = f; live(pit, c); } else if (t === "student" || (t === "trade" && r > 0.5)) pit.add(marks.stick[0].clone());
  }
  // the dent is laid on the skin: it goes when its door swings open, and when a crash has moved the skin under it
  function live(pit, c) { const u = pit.userData, g = u.dent; if (u.onLid) u.onLid.visible = !(CBZ.carLidOpenT && CBZ.carLidOpenT(c) > 0.002) && !(c._crash && c._crash.rear > 0.02); if (!g) return; if (u.onDoor && !u.leaf && pit.parent) u.leaf = pit.parent.getObjectByName("door_RL") || null; const k = c._crash, hit = !!k && Math.max(k.front || 0, k.rear || 0, k.left || 0, k.right || 0) > 0.02, open = !!u.leaf && u.leaf.visible && Math.abs(u.leaf.rotation.y) > 0.01; g.visible = !hit && !open; }
  // what hangs from the mirror hangs down, whatever the car does; the dog says yes to every bend and every brake
  function sway(pit, c, dt) {
    const u = pit.userData; if (u.leaf || u.onLid) live(pit, c); if (u.sw === undefined) { u.sw = pit.getObjectByName("sway") || null; u.nod = pit.getObjectByName("nod") || null; u.x = c.pos.x; u.z = c.pos.z; u.vf = u.vs = u.a = u.b = u.da = u.db = 0; } if (!u.sw && !u.nod) return; dt = Math.min(0.05, dt || 0.016); if (dt < 1e-4) return;
    const h = c.heading || 0, s = Math.sin(h), k = Math.cos(h), dx = (c.pos.x - u.x) / dt, dz = (c.pos.z - u.z) / dt; u.x = c.pos.x; u.z = c.pos.z; if (dx * dx + dz * dz > 8000) return; const vf = dx * s + dz * k, vs = dx * k - dz * s, af = clamp((vf - u.vf) / dt, -12, 12), as = clamp((vs - u.vs) / dt, -12, 12); u.vf = vf; u.vs = vs;
    const soft = u.nod ? 90 : 62, push = u.nod ? 3.2 : 5.0, damp = u.nod ? 2.2 : 1.1; u.da += (-soft * u.a - damp * u.da + af * push) * dt; u.db += (-soft * u.b - damp * u.db + as * push) * dt; u.a = clamp(u.a + u.da * dt, -0.7, 0.7); u.b = clamp(u.b + u.db * dt, -0.7, 0.7); const o = u.sw || u.nod; o.rotation.x = u.a; o.rotation.z = -u.b;
  }

  // the cab's band: two rows of black squares along the doors, so one knows it from behind a bus
  let last = null; function livery(root) {
    if (!last) return; const { S, sec, C } = last, at = (s, z, y) => { const i = atY(sec, z, y), p = sec(z).pts, k = Math.min(P.RC - 1, Math.floor(i)), t = i - k, x = lerp(p[k][0], p[k + 1][0], t); return V(s * (x + 0.0025), lerp(p[k][1], p[k + 1][1], t), z); };
    for (const d of S.doors) { const g = root.children.find((o) => o.name === "door_" + d.id); if (!g) continue; const B = new Bench(), q = 0.048, y0 = 0.572, n = Math.floor((d.z1 - d.z0 - 0.01) / q), a = d.z0 + ((d.z1 - d.z0) - n * q) / 2; for (let i = 0; i < n; i++) { const r = (i + (d.row ? 1 : 0)) & 1, z = a + i * q, y = y0 + r * q; B.quad(C.dark, at(d.side, z, y), at(d.side, z + q, y), at(d.side, z + q, y + q), at(d.side, z, y + q), [d.side, 0, 0]); } B.hang(g, null, [g.position.x, 0, g.position.z]); }
  }

  CBZ.carHero.vista = {
    // a steel wheel under a plastic trim, silver once: a dish, seven flat fins with a fold in each, a cap that pretends to be nuts
    wheel: { name: "cover", face: 0.55, lugs: 0, metal: "steel", draw(k) {
      const { acc, rr, yF, yH, rHub, lathe, pt, COL, CH } = k, tin = [0.40, 0.41, 0.43], T = [tin, CH.satin], n = thin ? 14 : 22, a = (r, y, sharp) => pt(rr * r, y, tin, CH.satin, sharp);
      lathe(acc, [pt(rr * 0.96, yF - 0.034, COL.pocket, CH.pocket), pt(rHub * 0.8, yF - 0.038, COL.pocket, CH.pocket)], thin ? 10 : 18);
      lathe(acc, thin ? [a(1.0, yF - 0.010), a(0.94, yF + 0.004), a(0.79, yF - 0.010)] : [a(1.0, yF - 0.012), a(0.975, yF + 0.002), a(0.945, yF + 0.005), a(0.90, yF - 0.001, true), a(0.83, yF - 0.003), a(0.785, yF - 0.012), a(0.78, yF - 0.030)], n);
      for (let i = 0; i < 7; i++) A.arm(k, [[rr * 0.24, i / 7 * 6.28319, yH + 0.002, rr * 0.235], [rr * 0.56, i / 7 * 6.28319, lerp(yH, yF, 0.55) + 0.003, rr * 0.330], [rr * 0.86, i / 7 * 6.28319, yF - 0.003, rr * 0.430]], { t: 0.014, ridge: 0.0045, face: T, side: [COL.pocket, CH.pocket] });
      lathe(acc, thin ? [a(0.31, yH - 0.002), a(0.27, yH + 0.012), a(0, yH + 0.015)] : [a(0.34, yH - 0.004), a(0.325, yH + 0.008), a(0.29, yH + 0.013), a(0.17, yH + 0.011, true), a(0.15, yH + 0.018), a(0.10, yH + 0.021), a(0, yH + 0.021)], n); if (thin) return;
      for (let i = 0; i < 5; i++) { const q = i / 5 * 6.28319 + 0.3; lathe(acc, [pt(0.0085, yH + 0.011, tin, CH.satin), pt(0.0075, yH + 0.019, tin, CH.satin, true), pt(0, yH + 0.020, tin, CH.satin)], 6, { cx: Math.cos(q) * rr * 0.235, cz: Math.sin(q) * rr * 0.235, smooth: false }); }
    } },
    // hard grey plastic, cloth with a blue thread in it
    cabin: { chair: "soft", fill: "pleat", hide: [0x55575d, "cloth"], insert: [0x445a86, "cloth"], back: [0x3a3b3e, "plastic"], thread: [0x7f95c4, "thread"], top: [0x3d3e41, "plastic"], low: [0x6a6b6d, "plastic"], band: [0x55565a, "plastic"],
      gauge: "quiet", vent: "box", mid: "bare", con: "tunnel", wheel: "four", rim: [0x2b2c2e, "plastic"], door: [0x6a6b6d, "plastic"], doorTop: [0x3d3e41, "plastic"], doorMid: [0x445a86, "cloth"], carpet: [0x2f2f30, "cloth"], head: [0xb7b3aa, "cloth"], belt: [0x232427, "cloth"], badge: { sides: 14, tone: [0xb8bcc2, "metal"] } },
    door: ["door_open", "car_door_tin"], plateY: 0.800, livery: livery, who: who, mine: mine, near: near, live: live, sway: sway, pit: room,
    spec: function (S) { S.sweep = sweep; S.sculpt = sculpt; S.openNose = S.round = S.sillPaint = true; if (!thin) S.extraStations = (S.extraStations || []).concat(A.arches(S)); S.hoodXk = 0.88; S.hoodLip = 0.09; S.lidCut = { y: 0.672, x: 0.496 }; },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); tail(B, S, sec, M, C); side(B, S, sec, M, C); B.hang(root); last = { S: S, sec: sec, C: C }; if (!marks) mark(S, sec);
      for (const L of loft.doors) { const g = root.children.find((o) => o.name === "door_" + L.spec.id); if (!g) continue; const T = new Bench(); leaf(T, S, sec, M, C, L.spec, L.handle); T.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();

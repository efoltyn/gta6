/* ============================================================
   city/mansion_rooms.js: THE ROOMS A MANSION HAS AND A HOUSE HAS NOT.

   Each is a CBZ.houseRooms type (city/fitout_house.js draws it when you are
   at the house and frees it when you leave): r is the room {d0, d1, t0, t1},
   d metres in from the front wall, t along it; k is the bag that file draws
   by (put slides a piece along a wall until it stands free of doors and
   windows, hb is a box in the room's own frame, rw a box on a wall).

     cinema  games  bar  bookroom  gallery  gym  cellar  orangery  spa  tatami
============================================================ */
(function (C) {
  "use strict";
  if (!C) return;
  const R = C.houseRooms = C.houseRooms || {}, OAK = 0x5b3a22, DARK = 0x2b211b, BRASS = 0xb08d3c, STEEL = 0x7d8488, GREEN = 0x1f5a3c;
  const def = (n, f) => { if (!R[n]) R[n] = f; };
  const mid = (r) => ({ d: (r.d0 + r.d1) / 2, t: (r.t0 + r.t1) / 2 }), size = (r) => ({ d: r.d1 - r.d0, t: r.t1 - r.t0 });
  const keep = (r, d, t, hd, ht) => r._keep.push({ d0: d - hd, d1: d + hd, t0: t - ht, t1: t + ht });
  const furn = (k, n, d, t, dd, dt, o) => { const p = k.F.P(d, t); return k.B.furn(n, p.x, p.z, k.F.yaw(dd, dt), o || {}); };
  const round = (k, d, y, t, w, h, col, o) => { const p = k.F.P(d, t); k.B.box(p.x, y, p.z, w, h, w, col, Object.assign({ shape: "cyl", seg: 14 }, o || {})); };
  const solid = (k, d, t, hd, ht, h, y) => { const p = k.F.R(d - hd, d + hd, t - ht, t + ht); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy + (y || 0), k.fy + h); };
  const light = (k, d, t, o) => { const p = k.F.P(d, t); k.B.light(p.x, p.z, Object.assign({ kind: "dome", r: 6, i: 0.6 }, o || {})); };
  const plant = (k, d, t, s) => { const p = k.F.P(d, t); k.FP.plant(k.B, p.x, p.z, k.fy, true, k.salt + s); };
  // which way is the long way of a room: L(along, across) -> [d, t]
  const long = (r) => { const s = size(r), D = s.d >= s.t, c = mid(r); return { D: D, len: D ? s.d : s.t, wide: D ? s.t : s.d, at: (a, b) => (D ? [c.d + a, c.t + b] : [c.d + b, c.t + a]), ends: D ? ["front", "back"] : ["lo", "hi"], sides: D ? ["lo", "hi"] : ["front", "back"], dir: (a, b) => (D ? [a, b] : [b, a]) }; };
  const lamps = (r, k, o, step) => { const L = long(r), n = Math.max(1, Math.round(L.len / (step || 4.2))); for (let i = 0; i < n; i++) { const p = L.at(((i + 0.5) / n - 0.5) * L.len, 0); light(k, p[0], p[1], o); } };
  // the wall of a room with the least glass and doors in it, of those asked for
  const blank = (r, k, names) => names.map((w) => [w, k.winsOn(r, w).length * 3 + r.doors.filter((q) => q.wall === w).length * 2]).sort((a, b) => a[1] - b[1])[0][0];
  const bottles = (k, r, w, a, y, len, off) => { const n = Math.floor(len / 0.11); for (let i = 0; i < n; i++) { const p = k.at(r, w, a - len / 2 + 0.06 + i * 0.11, off), h = 0.2 + (i * 7 % 5) * 0.022; round(k, p.d, y + h / 2, p.t, 0.066, h, [0x3a5a2e, 0x6b3a16, 0x9a6a22, 0x2c3a4a, 0xb9c4c0][i * 3 % 5], { seg: 7 }); } };
  // a framed canvas of bars of colour
  const PAINT = [[0x7f98a4, [[0, -0.28, 0.9, 0.36, 0x3d5a66], [-0.1, 0.05, 0.5, 0.2, 0xd9c79a]]], [0xd9d0bc, [[-0.2, 0.1, 0.4, 0.5, 0xa8452e], [0.2, -0.12, 0.3, 0.6, 0x26303a]]], [0x3a3028, [[0, -0.05, 0.4, 0.6, 0x7a4a34], [0, 0.18, 0.18, 0.24, 0xdcb894]]], [0xe6e2d8, [[-0.25, 0, 0.12, 0.9, 0x1f2a3a], [0, 0, 0.12, 0.9, 0xc99a3a], [0.25, 0, 0.12, 0.9, 0x8a2f2a]]], [0x9fb08a, [[0, -0.3, 1, 0.3, 0x5a6b3a], [0.2, 0, 0.22, 0.46, 0x3f5a34], [-0.24, 0.18, 0.3, 0.12, 0xf0e6d0]]], [0x2f4a63, [[0, 0, 0.62, 0.62, 0xe9c33a], [0, 0, 0.36, 0.36, 0xb8322a]]]];
  const picture = (k, r, w, a, y, wide, high, i) => { if (k.winsOn(r, w).some((q) => q.a1 > a - wide / 2 - 0.05 && q.a0 < a + wide / 2 + 0.05)) return false; if (r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < (q.w + wide) / 2 + 0.05)) return false; const P = PAINT[i % PAINT.length]; k.rw(r, w, a, y, 0.02, wide + 0.12, high + 0.12, 0.04, i % 2 ? BRASS : DARK); k.rw(r, w, a, y, 0.042, wide, high, 0.006, P[0]); P[1].forEach((b, j) => k.rw(r, w, a + b[0] * wide, y + b[1] * high, 0.047 + j * 0.0006, b[2] * wide, b[3] * high, 0.004, b[4])); return true; };

  // ---- the cinema: a screen the width of the wall, three rows of seats on steps, padded walls
  def("cinema", (r, k) => {
    const L = long(r), s = blank(r, k, L.ends) === L.ends[0] ? -1 : 1, sw = s < 0 ? L.ends[0] : L.ends[1], W = k.wallOf(r, sw), c = (W.lo + W.hi) / 2, wide = Math.min(L.wide - 1, 5.2), high = Math.min(wide * 0.46, k.ceil - k.fy - 1);
    k.rw(r, sw, c, k.fy + 0.7 + high / 2, 0.05, wide + 0.3, high + 0.3, 0.1, 0x101113); k.rw(r, sw, c, k.fy + 0.7 + high / 2, 0.106, wide, high, 0.01, 0xaebccb, { glow: true }); k.rw(r, sw, c - wide * 0.18, k.fy + 0.7 + high * 0.42, 0.114, wide * 0.36, high * 0.5, 0.004, 0x5f7f9a, { glow: true }); k.rw(r, sw, c + wide * 0.24, k.fy + 0.7 + high * 0.6, 0.114, wide * 0.2, high * 0.34, 0.004, 0xe0b070, { glow: true });
    for (const e of [-1, 1]) { k.rw(r, sw, c + e * (wide / 2 + 0.34), k.fy + 0.75, 0.2, 0.34, 1.5, 0.36, 0x17181a); }
    k.rw(r, sw, c, k.fy + 0.3, 0.24, 1.8, 0.5, 0.4, DARK);
    const rows = Math.max(1, Math.min(3, Math.floor((L.len - 3.2) / 1.75))), n = Math.max(2, Math.min(5, Math.floor((L.wide - 1.6) / 0.95)));
    for (let j = 0; j < rows; j++) { const a = s * (L.len / 2 - 3.5 - j * 1.75), d = L.dir(s, 0); for (let i = 0; i < n; i++) { const p = L.at(a, (i - (n - 1) / 2) * 0.95); furn(k, "armchair", p[0], p[1], d[0], d[1], { tone: { cloth: 0x6b1f24, wood: 0x1f1a18 } }); } const p = L.at(a, 0); keep(r, p[0], p[1], L.D ? 0.7 : n * 0.5, L.D ? n * 0.5 : 0.7); }
    for (const w of L.sides) { const V = k.wallOf(r, w); for (let i = 0; i < 4; i++) { const a = V.lo + (i + 0.5) * (V.hi - V.lo) / 4; if (k.winsOn(r, w).some((q) => q.a1 > a - 0.7 && q.a0 < a + 0.7) || r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < 1.3)) continue; k.rw(r, w, a, k.fy + 1.35, 0.03, 1.1, 1.8, 0.06, 0x4a2a30); k.rw(r, w, a, k.fy + 2.05, 0.09, 0.16, 0.1, 0.1, BRASS); k.rw(r, w, a, k.fy + 2.12, 0.09, 0.12, 0.05, 0.08, 0xffd9a0, { glow: true }); } }
    const m = L.at(-s * L.len * 0.2, 0); k.hb(m[0], k.ceil - 0.22, m[1], 0.44, 0.18, 0.4, 0x202225); light(k, m[0], m[1], { r: 5, i: 0.35 });
  });

  // ---- billiards: a full table under its lamp, the cues on the wall, a card of drinks
  def("games", (r, k) => {
    const L = long(r), p = L.at(0, 0), big = L.len > 6.6 && L.wide > 5 ? 1 : 0.8, l = 2.85 * big, w = 1.55 * big, y = k.fy + 0.8, box = (a, b, yy, la, h, lb, col, o) => { const q = L.at(a, b); k.hb(q[0], yy, q[1], L.D ? la : lb, h, L.D ? lb : la, col, o); };
    box(0, 0, y - 0.09, l + 0.02, 0.2, w + 0.02, OAK, { mat: "wood" }); box(0, 0, y + 0.022, l - 0.12, 0.012, w - 0.12, GREEN); for (const e of [-1, 1]) { box(0, e * (w / 2 - 0.03), y + 0.035, l + 0.06, 0.07, 0.14, OAK, { mat: "wood" }); box(e * (l / 2 - 0.03), 0, y + 0.035, 0.14, 0.07, w - 0.2, OAK, { mat: "wood" }); box(0, e * (w / 2 - 0.12), y + 0.045, l - 0.3, 0.04, 0.05, 0x2a6b48); for (const a of [-1, 1]) { box(a * (l / 2 - 0.25), e * (w / 2 - 0.22), k.fy + 0.35, 0.18, 0.7, 0.18, OAK); const q = L.at(a * (l / 2 - 0.08), e * (w / 2 - 0.08)); round(k, q[0], y + 0.075, q[1], 0.12, 0.008, 0x0c0c0c); } }
    const ball = [0xd8b02a, 0x26418a, 0xa8322a, 0x3b2a6a, 0xd0622a, 0x1f6a3a, 0x7a2a22, 0x141414]; let i = 0; for (let j = 0; j < 4; j++) for (let e = 0; e <= j; e++) { const q = L.at(l * 0.22 + j * 0.056, (e - j / 2) * 0.062); round(k, q[0], y + 0.057, q[1], 0.056, 0.056, ball[i++ % 8], { shape: "oct" }); } { const q = L.at(-l * 0.28, 0.08); round(k, q[0], y + 0.057, q[1], 0.056, 0.056, 0xf4f1e8, { shape: "oct" }); } { const a = k.F.P(...L.at(-l * 0.3, 0.1)), b = k.F.P(...L.at(-l * 0.75, 0.32)); k.B.beam(a.x, y + 0.07, a.z, b.x, y + 0.2, b.z, 0.022, 0.022, 0xc79a5a); }
    solid(k, p[0], p[1], (L.D ? l : w) / 2, (L.D ? w : l) / 2, 0.86); keep(r, p[0], p[1], (L.D ? l : w) / 2 + 0.95, (L.D ? w : l) / 2 + 0.95);
    box(0, 0, k.fy + 1.92, l * 0.72, 0.05, 0.1, BRASS); for (const e of [-0.27, 0, 0.27]) { const q = L.at(e * l, 0); round(k, q[0], k.fy + 1.82, q[1], 0.42, 0.2, GREEN, { taper: 0.35 }); round(k, q[0], k.fy + 1.72, q[1], 0.34, 0.02, 0xfff0c8, { glow: true }); k.hb(q[0], (k.fy + 1.92 + k.ceil) / 2, q[1], 0.02, k.ceil - k.fy - 1.92, 0.02, BRASS); } light(k, p[0], p[1], { kind: "none", y: k.fy + 1.7, r: 6, i: 0.8 });
    const a = blank(r, k, ["lo", "hi", "back", "front"]), s = k.put(r, a, null, 1.5, 0.12, 0.6, { noWin: true, tall: 1.7 }); if (s) { k.rw(r, a, s.a, k.fy + 1.15, 0.05, 1.5, 1.5, 0.06, OAK); for (let j = 0; j < 7; j++) k.rw(r, a, s.a - 0.6 + j * 0.2, k.fy + 1.12, 0.1, 0.028, 1.42, 0.028, j % 2 ? 0xc79a5a : 0xb0854a); }
    for (const w2 of ["back", "lo", "hi", "front"]) { const q = k.put(r, w2, null, 2, 0.48, 0.6, { noWin: true }); if (!q) continue; k.kit("credenza", q, { len: 2, h: 0.95, deep: 0.46, n: 3, tone: k.tone }); bottles(k, r, w2, q.a, k.fy + 0.96, 1.6, 0.24); picture(k, r, w2, q.a, k.fy + 2.05, 1.5, 0.85, 1); break; }
    for (const w2 of L.ends.concat(L.sides)) { const q = k.put(r, w2, null, 2.1, 0.9, 0.5); if (q) { k.kit("sofa", q, { len: 2.1, tone: { cloth: 0x5a2f28, wood: OAK } }); break; } }
    const e2 = L.at(L.len / 2 - 0.9, 0); light(k, e2[0], e2[1], { r: 4.5, i: 0.4 });
  });

  // ---- a bar in the house: a counter with stools, the bottles lit behind it, two low chairs
  def("bar", (r, k) => {
    const L = long(r), w = blank(r, k, ["lo", "hi", "front", "back"]), W = k.wallOf(r, w), S = w === "front" || w === "back", room = S ? r.d1 - r.d0 : r.t1 - r.t0, len = Math.min(2.8, W.hi - W.lo - 1.4), s = k.put(r, w, null, len, 0.42, 0.9, { noWin: true, tall: 2.2 });
    if (s) { k.rw(r, w, s.a, k.fy + 0.46, 0.21, len, 0.92, 0.4, OAK, { mat: "wood" }); k.rw(r, w, s.a, k.fy + 0.94, 0.22, len + 0.06, 0.05, 0.46, 0x2a2c2e); k.rw(r, w, s.a, k.fy + 1.6, 0.03, len, 1.2, 0.03, 0x6f5a44); k.rw(r, w, s.a, k.fy + 1.62, 0.05, len - 0.1, 0.02, 0.02, 0xffd9a0, { glow: true }); for (const y of [1.36, 1.78]) { k.rw(r, w, s.a, k.fy + y, 0.15, len - 0.1, 0.03, 0.24, OAK, { mat: "wood" }); bottles(k, r, w, s.a, k.fy + y + 0.015, len - 0.3, 0.15); }
      if (room > 3.2) { const b = k.at(r, w, s.a, 1.5), n = Math.max(2, Math.floor(len / 0.7)); k.rw(r, w, s.a, k.fy + 0.53, 1.5, len, 1.02, 0.42, 0x7a5230, { mat: "wood" }); k.rw(r, w, s.a, k.fy + 1.06, 1.55, len + 0.14, 0.05, 0.6, 0x2a2c2e); k.rw(r, w, s.a, k.fy + 0.2, 1.76, len, 0.03, 0.03, BRASS); solid(k, b.d, b.t, S ? 0.28 : len / 2, S ? len / 2 : 0.28, 1.08); keep(r, b.d, b.t, S ? 0.9 : len / 2, S ? len / 2 : 0.9); const d = w === "front" ? [-1, 0] : w === "back" ? [1, 0] : w === "lo" ? [0, -1] : [0, 1]; for (let i = 0; i < n; i++) { const q = k.at(r, w, s.a + (i - (n - 1) / 2) * 0.68, 2.12); furn(k, "stool", q.d, q.t, d[0], d[1], { h: 0.74, tone: k.tone }); } light(k, b.d, b.t, { kind: "pendant", drop: 0.7, r: 4, i: 0.5, shade: BRASS }); } }
    for (let i = 0; i < 2; i++) for (const e of ["front", "back", "lo", "hi"]) { if (e === w) continue; const q = k.put(r, e, null, 0.85, 0.85, 0.4); if (q) { k.kit("armchair", q, { tone: { cloth: 0x5a2f28, wood: OAK } }); break; } } const m = L.at(L.len * 0.25, 0); light(k, m[0], m[1], { r: 4.5, i: 0.4 });
  });

  // ---- the library: books to the cornice on every plain wall, a desk, chairs at the fire, a globe
  def("bookroom", (r, k) => {
    const L = long(r), c = mid(r), H = Math.min(k.ceil - k.fy - 0.25, 4.6), BK = [0x6b2f2a, 0x2f4a3a, 0x2a3a5a, 0x7a5a34, 0x4a2f3a, 0x8a7a5a, 0x3a3a3a];
    const fire = blank(r, k, L.sides), FW = k.wallOf(r, fire), fa = (FW.lo + FW.hi) / 2; if (!r.doors.some((q) => q.wall === fire && Math.abs(q.a - fa) < 1.6) && !k.winsOn(r, fire).some((q) => q.a0 < fa + 1.2 && q.a1 > fa - 1.2)) { k.fireplace(r, fire, fa); const p = k.at(r, fire, fa, 0.5); keep(r, p.d, p.t, fire === "lo" || fire === "hi" ? 1.2 : 0.7, fire === "lo" || fire === "hi" ? 0.7 : 1.2); picture(k, r, fire, fa, k.fy + 2.2, 1.5, 1, 2); }
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), n = Math.floor((W.hi - W.lo - 0.2) / 1.5); for (let i = 0; i < n; i++) { const a = W.lo + (W.hi - W.lo) * (i + 0.5) / n, s = k.put(r, w, a, 1.4, 0.36, 0.45, { noWin: true, tall: H }); if (!s || Math.abs(s.a - a) > 0.6) continue;
      k.rw(r, w, s.a, k.fy + H / 2, 0.02, 1.4, H, 0.03, OAK); for (const e of [-1, 1]) k.rw(r, w, s.a + e * 0.68, k.fy + H / 2, 0.19, 0.06, H, 0.36, OAK, { mat: "wood" }); k.rw(r, w, s.a, k.fy + H + 0.05, 0.21, 1.48, 0.12, 0.42, OAK, { mat: "wood" }); k.rw(r, w, s.a, k.fy + 0.4, 0.2, 1.3, 0.8, 0.38, OAK, { mat: "wood" });
      const m = Math.floor((H - 0.85) / 0.36); for (let j = 0; j < m; j++) { const y = k.fy + 0.82 + j * 0.36; k.rw(r, w, s.a, y, 0.19, 1.3, 0.025, 0.34, OAK); let x = -0.62, q = 0; while (x < 0.56) { const b = 0.16 + ((i * 5 + j * 3 + q * 7) % 5) * 0.05, h = 0.22 + ((q * 3 + j) % 4) * 0.022; if ((q + i + j) % 6 !== 5) k.rw(r, w, s.a + x + b / 2, y + 0.013 + h / 2, 0.2, Math.min(b, 0.62 - x), h, 0.2, BK[(i * 3 + j * 5 + q) % 7]); x += b + 0.012; q++; } }
      const R0 = s.R, p = k.F.R(R0.d0, R0.d1, R0.t0, R0.t1); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy, k.fy + H); } }
    const a = L.at(-L.len * 0.22, 0), b = L.at(L.len * 0.2, 0), v = L.dir(1, 0); k.rug(a[0], a[1], 3.2, 3.2, 0x5a2f2a); k.rug(a[0], a[1], 2.9, 2.9, 0xa07a52); furn(k, "bossDesk", a[0], a[1], v[0], v[1], { len: 2, tone: k.tone }); keep(r, a[0], a[1], 1.4, 1.4);
    k.rug(b[0], b[1], 3.6, 3.6, 0x2f3f3a); k.rug(b[0], b[1], 3.3, 3.3, 0x8a7a5a); furn(k, "coffee", b[0], b[1], L.dir(0, 1)[0], L.dir(0, 1)[1], { len: 1.2, deep: 0.7, tone: k.tone }); for (const s of [-1, 1]) { const q = L.at(L.len * 0.2 + s * 1.35, 0.45), u = L.dir(-s, 0); furn(k, "armchair", q[0], q[1], u[0], u[1], { tone: { cloth: 0x5a2a22, wood: OAK } }); const q2 = L.at(L.len * 0.2 + s * 1.35, -0.5); furn(k, "armchair", q2[0], q2[1], u[0], u[1], { tone: { cloth: 0x5a2a22, wood: OAK } }); } keep(r, b[0], b[1], 1.9, 1.9);
    const g = L.at(-L.len * 0.02, L.wide * 0.22); if (k.free(r, { d0: g[0] - 0.4, d1: g[0] + 0.4, t0: g[1] - 0.4, t1: g[1] + 0.4 })) { round(k, g[0], k.fy + 0.3, g[1], 0.5, 0.6, OAK, { taper: 0.5 }); round(k, g[0], k.fy + 0.92, g[1], 0.56, 0.56, 0x7a9a9c, { shape: "oct" }); round(k, g[0], k.fy + 0.92, g[1], 0.66, 0.03, BRASS); keep(r, g[0], g[1], 0.4, 0.4); }
    const hang = (p) => { for (let i = 0; i < 10; i++) { const u = i / 10 * 6.283; round(k, p[0] + Math.cos(u) * 0.62, k.ceil - 0.92, p[1] + Math.sin(u) * 0.62, 0.05, 0.16, 0xf6efe0); round(k, p[0] + Math.cos(u) * 0.62, k.ceil - 0.8, p[1] + Math.sin(u) * 0.62, 0.05, 0.08, 0xfff0c8, { glow: true }); } k.hb(p[0], k.ceil - 1, p[1], 1.24, 0.03, 0.05, BRASS); k.hb(p[0], k.ceil - 1, p[1], 0.05, 0.03, 1.24, BRASS); k.hb(p[0], k.ceil - 0.5, p[1], 0.025, 1, 0.025, BRASS); light(k, p[0], p[1], { kind: "none", y: k.ceil - 0.9, r: 7.5, i: 0.8 }); };
    hang(a); hang(b); void c;
  });

  // ---- the gallery: pictures lit from above, things on plinths, a bench to look from
  def("gallery", (r, k) => {
    const L = long(r); let n = 0;
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), m = Math.floor((W.hi - W.lo) / 3); for (let i = 0; i < m; i++) { const a = W.lo + (i + 0.5) * (W.hi - W.lo) / m, wide = 1.3 + 0.5 * ((n * 3) % 4) / 2; if (picture(k, r, w, a, k.fy + 1.75, wide, Math.min(1.5, wide * 0.8), n)) { k.rw(r, w, a, k.fy + 2.72, 0.16, wide * 0.7, 0.04, 0.05, 0x2a2c2e); k.rw(r, w, a, k.fy + 2.695, 0.16, wide * 0.66, 0.012, 0.035, 0xfff2d4, { glow: true }); } n++; } }
    const c = Math.max(1, Math.floor((L.len - 2.4) / 3.2)); for (let i = 0; i < c; i++) { const a = ((i + 0.5) / c - 0.5) * (L.len - 2), p = L.at(a, 0); if (!k.free(r, { d0: p[0] - 0.8, d1: p[0] + 0.8, t0: p[1] - 0.8, t1: p[1] + 0.8 })) continue;
      if (i % 3 === 1) { const v = L.dir(0, 1); furn(k, "bench", p[0], p[1], v[0], v[1], { len: 1.6, tone: k.tone }); keep(r, p[0], p[1], 0.9, 0.9); continue; }
      k.hb(p[0], k.fy + 0.5, p[1], 0.62, 1, 0.62, 0xefece4); solid(k, p[0], p[1], 0.32, 0.32, 1.9); keep(r, p[0], p[1], 0.5, 0.5); const y = k.fy + 1;
      if (i % 3) { round(k, p[0], y + 0.3, p[1], 0.36, 0.6, 0x8a6a3a, { taper: 0.4 }); round(k, p[0], y + 0.72, p[1], 0.26, 0.26, 0xa8824a, { shape: "oct" }); } else { k.hb(p[0], y + 0.18, p[1], 0.3, 0.36, 0.22, 0x2a2c2e); k.hb(p[0] + 0.05, y + 0.52, p[1], 0.2, 0.34, 0.34, 0x2f3134); k.hb(p[0] - 0.04, y + 0.8, p[1] + 0.05, 0.3, 0.22, 0.16, 0x26282a); } }
    lamps(r, k, { kind: "strip", len: 1.6, r: 6.5, i: 0.7 }, 3.6);
  });

  // ---- the gymnasium: a glass wall, two machines, a rack, a bench, mats
  def("gym", (r, k) => {
    const c = mid(r), m = blank(r, k, ["lo", "hi", "back", "front"]), W = k.wallOf(r, m), ma = (W.lo + W.hi) / 2, ml = Math.min(W.hi - W.lo - 0.4, 5);
    if (!r.doors.some((q) => q.wall === m)) k.rw(r, m, ma, k.fy + 1.25, 0.02, ml, 2, 0.02, 0xaebcc2);
    k.hb(c.d, k.fy + 0.01, c.t, Math.min(4, r.d1 - r.d0 - 1), 0.02, Math.min(4, r.t1 - r.t0 - 1), 0x25282b, { faces: 4 });
    for (const w of ["front", "back", "lo", "hi"]) { const s = w !== m && k.put(r, w, null, 0.85, 1.8, 0.4); if (!s) continue; const at = (off, y, la, h, lo, col, o) => k.rw(r, w, s.a, y, off, la, h, lo, col, o); at(0.95, k.fy + 0.12, 0.75, 0.2, 1.7, 0x1c1e20); at(0.95, k.fy + 0.23, 0.5, 0.02, 1.5, 0x33373a); at(0.2, k.fy + 0.8, 0.72, 0.06, 0.06, STEEL); at(0.2, k.fy + 1.25, 0.6, 0.3, 0.06, 0x15171a); at(0.235, k.fy + 1.25, 0.4, 0.2, 0.01, 0x6fb0c0, { glow: true }); for (const e of [-0.36, 0.36]) k.rw(r, w, s.a + e, k.fy + 0.7, 0.3, 0.05, 1.1, 0.06, STEEL); const p = k.F.R(s.R.d0, s.R.d1, s.R.t0, s.R.t1); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy, k.fy + 1.2); }
    const s = k.put(r, m, null, 1.9, 0.5, 0.8); if (s) { for (let j = 0; j < 3; j++) { k.rw(r, m, s.a, k.fy + 0.3 + j * 0.36, 0.24, 1.9, 0.04, 0.36, 0x2a2d30); for (let i = 0; i < 7; i++) { const p = k.at(r, m, s.a - 0.8 + i * 0.27, 0.24); k.hb(p.d, k.fy + 0.4 + j * 0.36, p.t, 0.13, 0.13, 0.13, i % 2 ? 0x17181a : 0x3a3d40); } } for (const e of [-0.95, 0.95]) k.rw(r, m, s.a + e, k.fy + 0.6, 0.24, 0.05, 1.2, 0.4, 0x2a2d30); }
    furn(k, "bench", c.d, c.t, 1, 0, { len: 1.3, tone: { cloth: 0x15171a, wood: 0x2a2d30 } }); k.hb(c.d, k.fy + 1.05, c.t - 0.75, 1.9, 0.03, 0.03, STEEL); for (const e of [-1, 1]) { k.hb(c.d + e * 0.55, k.fy + 0.55, c.t - 0.8, 0.06, 1.1, 0.06, 0x2a2d30); for (const j of [0.7, 0.78]) { k.hb(c.d + e * j, k.fy + 1.05, c.t - 0.75, 0.05, 0.42, 0.42, 0x17181a); } } solid(k, c.d, c.t - 0.75, 0.95, 0.2, 1.2);
    lamps(r, k, { kind: "strip", len: 1.5, r: 6 });
  });

  // ---- the cellar: racks of bottles lying down, barrels, a table to taste at
  def("cellar", (r, k) => {
    const c = mid(r);
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), n = Math.floor((W.hi - W.lo - 0.1) / 1.5); for (let i = 0; i < n; i++) { const a = W.lo + (W.hi - W.lo) * (i + 0.5) / n, s = k.put(r, w, a, 1.4, 0.4, 0.7, { noWin: true, tall: 2.2 }); if (!s) continue;
      k.rw(r, w, s.a, k.fy + 1.1, 0.02, 1.4, 2.2, 0.03, DARK); for (const e of [-0.68, 0, 0.68]) k.rw(r, w, s.a + e, k.fy + 1.1, 0.2, 0.04, 2.2, 0.38, OAK); for (let j = 0; j <= 7; j++) { const y = k.fy + 0.06 + j * 0.3; k.rw(r, w, s.a, y, 0.2, 1.4, 0.03, 0.38, OAK); if (j < 7) for (let e = 0; e < 8; e++) if ((e * 3 + j * 5 + i) % 7) k.rw(r, w, s.a - 0.58 + e * 0.165, y + 0.075, 0.24, 0.075, 0.075, 0.3, [0x1f3a26, 0x2a1a14, 0x3a4a2a][(e + j) % 3]); }
      const p = k.F.R(s.R.d0, s.R.d1, s.R.t0, s.R.t1); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy, k.fy + 2.2); } }
    round(k, c.d, k.fy + 0.92, c.t, 1.1, 0.05, OAK, { seg: 18 }); round(k, c.d, k.fy + 0.45, c.t, 0.62, 0.9, 0x7a5230); for (const y of [0.2, 0.7]) round(k, c.d, k.fy + y, c.t, 0.65, 0.05, 0x3a3d40); solid(k, c.d, c.t, 0.5, 0.5, 0.95); keep(r, c.d, c.t, 1, 1); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; furn(k, "stool", c.d + Math.cos(a) * 0.85, c.t + Math.sin(a) * 0.85, -Math.cos(a), -Math.sin(a), { h: 0.68, tone: k.tone }); round(k, c.d + Math.cos(a) * 0.32, k.fy + 1.02, c.t + Math.sin(a) * 0.32, 0.06, 0.15, 0xdfe8ea, { glass: true, seg: 8 }); } round(k, c.d + 0.05, k.fy + 1.08, c.t, 0.075, 0.27, 0x1f3a26, { seg: 8 });
    lamps(r, k, { kind: "pendant", drop: 0.7, r: 5, i: 0.55, shade: 0x2b2e33 });
  });

  // ---- the orangery: trees in tubs, cane seats, a tiled floor
  def("orangery", (r, k) => {
    const L = long(r), c = mid(r), n = Math.max(2, Math.floor(L.len / 2.6)); let j = 0;
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) { const p = L.at(((i + 0.5) / n - 0.5) * (L.len - 0.8), e * (L.wide / 2 - 0.55)); if (!k.free(r, { d0: p[0] - 0.4, d1: p[0] + 0.4, t0: p[1] - 0.4, t1: p[1] + 0.4 })) continue; j++; if (j % 3 === 0) { plant(k, p[0], p[1], j); keep(r, p[0], p[1], 0.35, 0.35); continue; }
      k.hb(p[0], k.fy + 0.27, p[1], 0.56, 0.54, 0.56, 0xefece2); k.hb(p[0], k.fy + 0.55, p[1], 0.62, 0.04, 0.62, 0x5a7a5a); round(k, p[0], k.fy + 0.95, p[1], 0.06, 0.8, 0x6a5138, { seg: 6 }); round(k, p[0], k.fy + 1.7, p[1], 0.95, 0.85, 0x3f6a34, { shape: "oct" }); for (let q = 0; q < 5; q++) round(k, p[0] + Math.cos(q * 2.4) * 0.42, k.fy + 1.45 + q * 0.12, p[1] + Math.sin(q * 2.4) * 0.42, 0.09, 0.09, 0xe58a2a, { shape: "oct" }); solid(k, p[0], p[1], 0.3, 0.3, 1.9); keep(r, p[0], p[1], 0.45, 0.45); }
    const cane = { tone: { cloth: 0xe9e2cf, wood: 0xb08a55 } }, v = L.dir(1, 0), u = L.dir(-1, 0), a = L.at(-1.35, 0), b = L.at(1.35, 0); furn(k, "sofa", a[0], a[1], v[0], v[1], Object.assign({ len: 1.8 }, cane)); furn(k, "armchair", ...L.at(1.35, -0.55), u[0], u[1], cane); furn(k, "armchair", ...L.at(1.35, 0.55), u[0], u[1], cane); furn(k, "coffee", c.d, c.t, L.dir(0, 1)[0], L.dir(0, 1)[1], { len: 1, deep: 0.6, tone: k.tone }); void b;
    lamps(r, k, { kind: "pendant", drop: 0.8, r: 5.5 });
  });

  // ---- the spa: a cabin of pine with its benches and stove, two loungers, towels
  def("spa", (r, k) => {
    const L = long(r), w = blank(r, k, L.ends), W = k.wallOf(r, w), len = Math.min(W.hi - W.lo - 0.1, 3), a = (W.lo + W.hi) / 2, PINE = 0xc79a62, b = (x, y, off, la, h, lo, col, o) => k.rw(r, w, a + x, k.fy + y, off, la, h, lo, col, o);
    if (!r.doors.some((q) => q.wall === w)) { b(0, 1.1, 0.03, len, 2.2, 0.05, PINE, { mat: "wood" }); for (const e of [-1, 1]) b(e * (len / 2 - 0.03), 1.1, 1.1, 0.06, 2.2, 2.2, PINE, { mat: "wood" }); b(0, 2.2, 1.1, len, 0.06, 2.2, PINE, { mat: "wood" }); b(0, 0.45, 1.05, len - 0.15, 0.05, 0.5, 0xd8b27a, { mat: "wood" }); b(0, 0.9, 0.35, len - 0.15, 0.05, 0.6, 0xd8b27a, { mat: "wood" }); b(len / 2 - 0.4, 0.35, 1.75, 0.44, 0.7, 0.44, 0x2a2c2e); for (let i = 0; i < 6; i++) b(len / 2 - 0.52 + (i % 3) * 0.12, 0.74, 1.68 + (i > 2 ? 0.14 : 0), 0.1, 0.09, 0.1, 0x55585a); b(-len * 0.25, 2.12, 0.5, 0.2, 0.06, 0.2, 0xffdca0, { glow: true }); const p = k.at(r, w, a, 1.1), S = w === "front" || w === "back"; solid(k, p.d, p.t, S ? 1.1 : len / 2, S ? len / 2 : 1.1, 0.95); keep(r, p.d, p.t, S ? 1.2 : len / 2, S ? len / 2 : 1.2); }
    for (const e of L.sides) { const s = k.put(r, e, null, 1.9, 0.7, 0.6); if (s) k.kit("bench", s, { len: 1.9, tone: { cloth: 0xefece4, wood: PINE } }); } const o = k.put(r, OPP(w), null, 1.4, 0.4, 0.5, { noWin: true }); if (o) { k.kit("credenza", o, { len: 1.4, h: 0.86, deep: 0.4, tone: { wood: PINE } }); for (let i = 0; i < 4; i++) k.rw(r, o.wall, o.a - 0.45 + i * 0.3, k.fy + 0.95, 0.2, 0.24, 0.16, 0.28, i % 2 ? 0xf4f1ea : 0xbcd0cc); }
    lamps(r, k, { r: 5 });
  });
  const OPP = (w) => ({ front: "back", back: "front", lo: "hi", hi: "lo" })[w];

  // ---- a room of mats: a low table, cushions, a scroll and one branch in the alcove
  def("tatami", (r, k) => {
    const L = long(r), c = mid(r), s = size(r), nd = Math.max(2, Math.floor((s.d - 0.1) / 0.92)), nt = Math.max(1, Math.floor((s.t - 0.1) / 1.84)), md = (s.d - 0.06) / nd, mt = (s.t - 0.06) / nt;
    for (let i = 0; i < nd; i++) for (let j = 0; j < nt; j++) { const d = r.d0 + 0.03 + (i + 0.5) * md, t = r.t0 + 0.03 + (j + 0.5) * mt; k.hb(d, k.fy + 0.012, t, md - 0.012, 0.022, mt - 0.012, (i + j) % 2 ? 0xb9ae74 : 0xc2b87e, { faces: 4 }); for (const e of [-1, 1]) k.hb(d + e * (md / 2 - 0.025), k.fy + 0.025, t, 0.035, 0.004, mt - 0.014, 0x2f3a2c, { faces: 4 }); }
    const w = blank(r, k, L.ends), W = k.wallOf(r, w), a = (W.lo + W.hi) / 2, wide = Math.min(2.4, W.hi - W.lo - 0.3); if (!r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < wide / 2 + 0.5) && !k.winsOn(r, w).some((q) => q.a0 < a + wide / 2 && q.a1 > a - wide / 2)) { k.rw(r, w, a, k.fy + 0.1, 0.36, wide, 0.2, 0.7, OAK, { mat: "wood" }); k.rw(r, w, a + wide / 2, k.fy + 1.2, 0.68, 0.11, 2.3, 0.11, 0x7a5432); k.rw(r, w, a - 0.2, k.fy + 1.45, 0.02, 0.5, 1.4, 0.012, 0xefe6d2); k.rw(r, w, a - 0.2, k.fy + 1.5, 0.028, 0.16, 0.8, 0.004, 0x26282a); k.rw(r, w, a - 0.2, k.fy + 0.74, 0.03, 0.58, 0.035, 0.035, DARK); const p = k.at(r, w, a + wide * 0.28, 0.4); round(k, p.d, k.fy + 0.34, p.t, 0.17, 0.28, 0x4a5a5a); const q = k.F.P(p.d, p.t); k.B.beam(q.x, k.fy + 0.48, q.z, q.x + 0.22, k.fy + 1.1, q.z + 0.1, 0.02, 0.02, 0x4a3828); round(k, p.d, k.fy + 1.12, p.t, 0.26, 0.16, 0xe7a9b8, { shape: "oct" }); const v = k.at(r, w, a, 0.4), S = w === "front" || w === "back"; keep(r, v.d, v.t, S ? 0.5 : wide / 2, S ? wide / 2 : 0.5); }
    k.hb(c.d, k.fy + 0.33, c.t, L.D ? 1.5 : 0.9, 0.05, L.D ? 0.9 : 1.5, 0x4a2f22, { mat: "wood" }); for (const e of [-1, 1]) for (const f of [-1, 1]) k.hb(c.d + e * (L.D ? 0.65 : 0.36), k.fy + 0.16, c.t + f * (L.D ? 0.36 : 0.65), 0.07, 0.3, 0.07, 0x4a2f22); solid(k, c.d, c.t, L.D ? 0.75 : 0.45, L.D ? 0.45 : 0.75, 0.36);
    for (const e of [-0.42, 0.42]) for (const f of [-1, 1]) { const p = L.at(e, f * 0.8); k.hb(p[0], k.fy + 0.06, p[1], 0.52, 0.08, 0.52, f > 0 ? 0x3a4a6a : 0x7a2f34); } round(k, c.d + 0.1, k.fy + 0.42, c.t, 0.17, 0.13, 0x2a2c2e); for (const e of [-1, 1]) round(k, c.d + e * 0.28, k.fy + 0.39, c.t + 0.14, 0.075, 0.07, 0x7f9a8a); keep(r, c.d, c.t, 1.3, 1.3);
    round(k, c.d, k.ceil - 0.55, c.t, 0.62, 0.4, 0xf4ecd8, { glow: true, seg: 16 }); k.hb(c.d, k.ceil - 0.17, c.t, 0.02, 0.34, 0.02, DARK); light(k, c.d, c.t, { kind: "none", y: k.ceil - 0.6, r: 6, i: 0.65 });
  });
})(window.CBZ);

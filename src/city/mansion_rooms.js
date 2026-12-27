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
  const R = C.houseRooms = C.houseRooms || {}, OAK = 0x5b3a22, DARK = 0x2b211b, BRASS = 0xb08d3c, STEEL = 0x7d8488;
  const def = (n, f) => { if (!R[n]) R[n] = f; };
  const mid = (r) => ({ d: (r.d0 + r.d1) / 2, t: (r.t0 + r.t1) / 2 }), size = (r) => ({ d: r.d1 - r.d0, t: r.t1 - r.t0 });
  const keep = (r, d, t, hd, ht) => r._keep.push({ d0: d - hd, d1: d + hd, t0: t - ht, t1: t + ht });
  const furn = (k, n, d, t, dd, dt, o) => { const p = k.F.P(d, t); return k.B.furn(n, p.x, p.z, k.F.yaw(dd, dt), o || {}); };
  const round = (k, d, y, t, w, h, col, o) => { const p = k.F.P(d, t); k.B.box(p.x, y, p.z, w, h, w, col, Object.assign({ shape: "cyl", seg: 14 }, o || {})); };
  const solid = (k, d, t, hd, ht, h, y) => { const p = k.F.R(d - hd, d + hd, t - ht, t + ht); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy + (y || 0), k.fy + h); };
  const light = (k, d, t, o) => { const p = k.F.P(d, t); k.B.light(p.x, p.z, Object.assign({ kind: "dome", r: 6, i: 0.6 }, o || {})); };
  const plant = (k, d, t, s) => { const p = k.F.P(d, t); k.FP.plant(k.B, p.x, p.z, k.fy, true, k.salt + s); };
  // the nearest place to (d, t) clear of the doors with a way round it, kept; null where there is none (frontier/estate_rooms.js)
  const settle = (r, k, d, t, hd, ht, o) => C.roomFit.settle(k, r, d, t, hd, ht, o);
  const byGlass = (r, k, names) => names.map((w) => [w, k.winsOn(r, w).length * 3 + r.doors.filter((q) => q.wall === w).length * 2]).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
  // which way is the long way of a room: L(along, across) -> [d, t]
  const long = (r) => { const s = size(r), D = s.d >= s.t, c = mid(r); return { D: D, len: D ? s.d : s.t, wide: D ? s.t : s.d, at: (a, b) => (D ? [c.d + a, c.t + b] : [c.d + b, c.t + a]), ends: D ? ["front", "back"] : ["lo", "hi"], sides: D ? ["lo", "hi"] : ["front", "back"], dir: (a, b) => (D ? [a, b] : [b, a]) }; };
  const lamps = (r, k, o, step) => { const L = long(r), n = Math.max(1, Math.round(L.len / (step || 4.2))); for (let i = 0; i < n; i++) { const p = L.at(((i + 0.5) / n - 0.5) * L.len, 0); light(k, p[0], p[1], o); } };
  // the wall of a room with the least glass and doors in it, of those asked for
  const blank = (r, k, names) => byGlass(r, k, names)[0];
  const bottles = (k, r, w, a, y, len, off) => { const n = Math.floor(len / 0.11); for (let i = 0; i < n; i++) { const p = k.at(r, w, a - len / 2 + 0.06 + i * 0.11, off), h = 0.2 + (i * 7 % 5) * 0.022; round(k, p.d, y + h / 2, p.t, 0.066, h, [0x3a5a2e, 0x6b3a16, 0x9a6a22, 0x2c3a4a, 0xb9c4c0][i * 3 % 5], { seg: 7 }); } };
  // the wall as a pen has it (city/fitout_parts.js): x along it, y from the floor, +z into the room; a floor pen whose front looks (dd, dt)
  const onWall = (k, r, w, a) => k.wp(r, w).at(a, 0.012), G = { mat: "grain" }, UP = { mat: "uph" };
  // a piece of the penthouse's (city/penthouse.js), its back to a wall
  const prop = (k, r, w, a, name, ...of) => { const q = k.at(r, w, a, 0), p = k.F.P(q.d, q.t), W = k.wallOf(r, w); C.cityPenthouse.props[name](k.B, p.x, p.z, k.F.yaw(W.dd || 0, W.dt || 0), ...of); };
  const crown = (k, p, wide) => { const q = k.F.P(p[0], p[1]); k.FP.chandelier(k.FP.pen(k.B, q.x, q.z, 0, { y: k.fy, free: true }), k.ceil - k.fy, Math.max(0.1, Math.min(0.9, k.ceil - k.fy - 2.9)), BRASS, { grand: true, wide: wide, n: 8 }); k.FP.rose(k.B, q.x, q.z, 0.7, 0xf6f3ec); light(k, p[0], p[1], { kind: "none", y: k.ceil - 0.9, r: 7.5, i: 0.8 }); };
  const ART = ["oak", "sea", "hills", "portrait", "sea", "oak"];
  const picture = (k, r, w, a, y, wide, high, i) => { if (k.winsOn(r, w).some((q) => q.a1 > a - wide / 2 - 0.05 && q.a0 < a + wide / 2 + 0.05)) return false; if (r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < (q.w + wide) / 2 + 0.05)) return false; k.FP.picture(k.wp(r, w), a, y - k.fy, wide, high, { cell: ART[i % ART.length], frame: i % 2 ? "gilt" : "wood", mount: i % 3 === 0 }); return true; };

  // ---- the cinema: a screen the width of the wall, three rows of seats on steps, padded walls
  def("cinema", (r, k) => {
    const L = long(r), s = blank(r, k, L.ends) === L.ends[0] ? -1 : 1, sw = s < 0 ? L.ends[0] : L.ends[1], W = k.wallOf(r, sw), c = (W.lo + W.hi) / 2, wide = Math.min(L.wide - 1, 5.2), high = Math.min(wide * 0.46, k.ceil - k.fy - 1);
    const f = onWall(k, r, sw, 0), foot = 0.7, FK = C.forms, tall = k.ceil - k.fy - 0.12;
    f(c, foot + high / 2, 0.03, wide + 0.16, high + 0.16, 0.06, 0x101113); k.rw(r, sw, c, k.fy + foot + high / 2, 0.082, wide, high, 0.006, 0x9fb4c8, { glow: true });
    for (const q of [[0, -0.36, 1, 0.28, 0x3a4a3c], [-0.2, -0.13, 0.6, 0.2, 0x5d7590], [0.26, -0.16, 0.48, 0.14, 0x4a617a], [0.28, 0.24, 0.07, 0.15, 0xffe2a8]]) k.rw(r, sw, c + q[0] * wide, k.fy + foot + high * (0.5 + q[1]), 0.0865 + (q[4] === 0x3a4a3c ? 0.002 : 0), q[2] * wide, q[3] * high, 0.003, q[4], { glow: true });
    for (const e of [-1, 1]) { const cw = Math.min(0.8, (L.wide - wide) / 2 - 0.06); if (cw > 0.2) f.put({ form: FK.pleat(cw, tall, 0.12, { v: e + 1 }) }, c + e * (wide / 2 + 0.08 + cw / 2), 0.02 + tall / 2, 0.13, cw, tall, 0.1, 0x5a1a20, UP); f.put({ round: 0.012 }, c + e * wide * 0.36, 0.32, 0.26, 0.3, 0.56, 0.32, 0x17181a); f.form(FK.panel(0.26, 0.5, 0.012, { rail: 0.02, deep: 0.006, bev: 0.004 }), c + e * wide * 0.36, 0.32, 0.42, 0x26282b); }
    f.put({ round: 0.01 }, c, 0.24, 0.25, 1.5, 0.4, 0.4, DARK, G); f.put({ round: 0.008 }, c, 0.53, 0.25, 0.6, 0.16, 0.22, 0x1a1b1d);
    const rows = Math.max(1, Math.min(3, Math.floor((L.len - 3.2) / 1.75))), n = Math.max(2, Math.min(5, Math.floor((L.wide - 1.6) / 0.95)));
    for (let j = 0; j < rows; j++) { const a = s * (L.len / 2 - 3.5 - j * 1.75), d = L.dir(s, 0); for (let i = 0; i < n; i++) { const p = L.at(a, (i - (n - 1) / 2) * 0.95); if (!k.free(r, { d0: p[0] - 0.42, d1: p[0] + 0.42, t0: p[1] - 0.42, t1: p[1] + 0.42 })) continue; furn(k, "armchair", p[0], p[1], d[0], d[1], { tone: { cloth: 0x6b1f24, wood: 0x1f1a18 } }); } const p = L.at(a, 0); keep(r, p[0], p[1], L.D ? 0.7 : n * 0.5, L.D ? n * 0.5 : 0.7); }
    for (const w of L.sides) { const V = k.wallOf(r, w); for (let i = 0; i < 4; i++) { const a = V.lo + (i + 0.5) * (V.hi - V.lo) / 4; if (k.winsOn(r, w).some((q) => q.a1 > a - 0.7 && q.a0 < a + 0.7) || r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < 1.3)) continue; const g = onWall(k, r, w, a); g.form(FK.panel(1.1, 1.8, 0.05, { rail: 0.05, deep: 0.02, bev: 0.03, raise: true }), 0, 1.35, 0, 0x4a2a30, UP); if (i % 2) k.FP.sconce(g.at(0, 0.05), 0, 1.9, BRASS, 0xf1dcb0); } }
    const m = L.at(-s * L.len * 0.2, 0); { const q = k.F.P(m[0], m[1]), g = k.FP.pen(k.B, q.x, q.z, k.F.yaw(...L.dir(s, 0)), { y: k.ceil - 0.36, free: true }); g.put({ round: 0.03 }, 0, 0.09, 0, 0.44, 0.17, 0.42, 0x202225); g.disc(0.1, 0.09, 0.22, 0.09, 0.04, 0x0d0e10); g.post(0, 0.27, 0, 0.04, 0.18, 0x202225); } light(k, m[0], m[1], { r: 5, i: 0.35 });
  });

  // ---- billiards: a full table under its lamp, the cues on the wall, a card of drinks
  def("games", (r, k) => {
    // (room to draw a cue all round it, or the table is not there)
    const L = long(r), yaw = k.F.yaw(...L.dir(0, 1)), PH = C.cityPenthouse.props, c = settle(r, k, ...L.at(0, 0), L.D ? 1.45 : 0.82, L.D ? 0.82 : 1.45, { way: 0.95 });
    if (c) { const q0 = k.F.P(c.d, c.t); PH.poolTable(k.B, q0.x, q0.z, yaw); PH.barLight(k.B, q0.x, q0.z, yaw, 1.7); keep(r, c.d, c.t, L.D ? 2.3 : 1.7, L.D ? 1.7 : 2.3); } else k.tableSet(r, ...L.at(0, 0), 1.1, 0.8, 4, true);
    const a = blank(r, k, ["lo", "hi", "back", "front"]), s = k.put(r, a, null, 1.5, 0.12, 0.6, { noWin: true, tall: 1.9 }); if (s) prop(k, r, a, s.a, "cueRack");
    for (const w2 of ["back", "lo", "hi", "front"]) { const q = k.put(r, w2, null, 2, 0.48, 0.6, { noWin: true }); if (!q) continue; k.kit("credenza", q, { len: 2, h: 0.95, deep: 0.46, n: 3, tone: k.tone }); bottles(k, r, w2, q.a, k.fy + 0.96, 1.6, 0.24); picture(k, r, w2, q.a, k.fy + 2.05, 1.5, 0.85, 1); break; }
    for (const w2 of L.ends.concat(L.sides)) { const q = k.put(r, w2, null, 2.1, 0.9, 0.5); if (q) { k.kit("sofa", q, { len: 2.1, tone: { cloth: 0x5a2f28, wood: OAK } }); break; } }
    const e2 = L.at(L.len / 2 - 0.9, 0); light(k, e2[0], e2[1], { r: 4.5, i: 0.4 });
  });

  // ---- a bar in the house: a counter with stools, the bottles lit behind it, two low chairs
  def("bar", (r, k) => {
    // (the counter stands before the bottles and is as long, so one end of it stays open to walk in by)
    const L = long(r), F = C.roomFit, ws = byGlass(r, k, ["lo", "hi", "front", "back"]), n0 = r._keep.length; let w = ws[0], s = null, len = 0;
    for (const deep of [2.65, 0.42]) for (const cut of [0, 0.6, 1.2]) for (const q of ws) {
      if (s) break; const f = F.on(k, r, q), l = Math.min(2.8, f.hi - f.lo - (deep > 1 ? 0.95 : 0.1)) - cut; if (l < 1.3 || deep > f.deep - 0.75) continue;
      for (const a of [f.hi - f.lo > l + 1.9 ? f.mid : null, f.lo + l / 2 + 0.02, f.hi - l / 2 - 0.02]) { if (s || a == null || !k.free(r, f.box(a - l / 2, a + l / 2, 0, deep))) continue; s = k.put(r, q, a, l, 0.42, deep > 1 ? 0.9 : 0.6, { noWin: true, tall: 2.2 }); if (s && Math.abs(s.a - a) > 0.06) { r._keep.length = n0; r._sg = null; s = null; } }
      if (!s) continue; w = q; len = l;
      if (deep > 1) { r._keep.push(f.box(s.a - l / 2, s.a + l / 2, 0, deep)); prop(k, r, w, s.a, "homeBar", len); const n = Math.max(2, Math.floor(len / 0.7)), d = f.dir(0, -1); for (let i = 0; i < n; i++) { const o = f.P(s.a + (i - (n - 1) / 2) * 0.68, 2.3); furn(k, "stool", o.d, o.t, d[0], d[1], { h: 0.74, tone: k.tone }); } const b = f.P(s.a, 1.3); light(k, b.d, b.t, { kind: "pendant", drop: 0.7, r: 4, i: 0.5, shade: BRASS }); }
      else { k.kit("credenza", s, { len: len, h: 0.95, deep: 0.42, n: 4, tone: k.tone }); bottles(k, r, w, s.a, k.fy + 0.96, len - 0.4, 0.2); picture(k, r, w, s.a, k.fy + 1.95, 1.2, 0.8, 1); }
    }
    for (let i = 0; i < 2; i++) for (const e of ["front", "back", "lo", "hi"]) { if (e === w) continue; const q = k.put(r, e, null, 0.85, 0.85, 0.4); if (q) { k.kit("armchair", q, { tone: { cloth: 0x5a2f28, wood: OAK } }); break; } } const m = L.at(L.len * 0.25, 0); light(k, m[0], m[1], { r: 4.5, i: 0.4 });
  });

  // ---- the library: books to the cornice on every plain wall, a desk, chairs at the fire, a globe
  def("bookroom", (r, k) => {
    const L = long(r), H = Math.min(k.ceil - k.fy - 0.25, 4.6), lw = L.dir(0, 1);
    // what stands in the middle finds its place first; the shelves take the walls that are left
    C.roomFit.fire(k, r, byGlass(r, k, L.sides).concat(L.ends).map((w) => [w, null]));
    const box = (x, la, lb) => { const p = L.at(x, 0); for (const way of [1.25, 0.8]) { const c = settle(r, k, p[0], p[1], L.D ? la : lb, L.D ? lb : la, { way: way, most: 1 }); if (c) return [c.d, c.t]; } return null; }, b = box(L.len * 0.2, 1.8, 0.95), a = box(-L.len * 0.22, 1.45, 1.1);
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), n = Math.floor((W.hi - W.lo - 0.2) / 1.5); for (let i = 0; i < n; i++) { const a = W.lo + (W.hi - W.lo) * (i + 0.5) / n, s = k.put(r, w, a, 1.4, 0.44, 0.45, { noWin: true, tall: H }); if (!s || Math.abs(s.a - a) > 0.6) continue;
      prop(k, r, w, s.a, "bookWall", 1.4, H, OAK); } }
    if (a) { const v = L.dir(1, 0); k.rug(a[0], a[1], 3.2, 3.2, 0x5a2f2a); k.rug(a[0], a[1], 2.9, 2.9, 0xa07a52); furn(k, "bossDesk", a[0], a[1], v[0], v[1], { len: 2, tone: k.tone }); }
    if (b) { k.rug(b[0], b[1], 3.6, 3.6, 0x2f3f3a); k.rug(b[0], b[1], 3.3, 3.3, 0x8a7a5a); furn(k, "coffee", b[0], b[1], lw[0], lw[1], { len: 1.2, deep: 0.7, tone: k.tone }); for (const s of [-1, 1]) for (const e of [0.48, -0.48]) { const v = L.dir(-s, 0); furn(k, "armchair", b[0] + (L.D ? s * 1.35 : e), b[1] + (L.D ? e : s * 1.35), v[0], v[1], { tone: { cloth: 0x5a2a22, wood: OAK } }); } }
    const g = L.at(-L.len * 0.02, L.wide * 0.22); if (k.free(r, { d0: g[0] - 0.4, d1: g[0] + 0.4, t0: g[1] - 0.4, t1: g[1] + 0.4 })) { const f = k.fp(g[0], g[1], ...lw); for (let i = 0; i < 4; i++) { const q = i * 1.571 + 0.785, X = Math.cos(q) * 0.27, Z = Math.sin(q) * 0.27; f.stand({ lathe: "leg", seg: 8 }, X, 0, Z, 0.055, 0.78, 0.055, OAK, G); } f.tube([...Array(17)].map((_, i) => [Math.cos(i * 0.3927) * 0.32, 0.8, Math.sin(i * 0.3927) * 0.32]), 0.026, OAK, { seg: 6, mat: "grain" });
      f.put({ lathe: "orb", seg: 16 }, 0, 0.86, 0, 0.5, 0.5, 0.5, 0x7a9a9c); f.tube([...Array(17)].map((_, i) => [Math.cos(i * 0.3927) * 0.28 * 0.92, 0.86 + Math.sin(i * 0.3927) * 0.28, Math.cos(i * 0.3927) * 0.28 * 0.39]), 0.008, BRASS, { seg: 5 }); keep(r, g[0], g[1], 0.4, 0.4); }
    crown(k, a || L.at(-L.len * 0.22, 0), 1.1); crown(k, b || L.at(L.len * 0.2, 0), 1.1);
  });

  // ---- the gallery: pictures lit from above, things on plinths, a bench to look from
  def("gallery", (r, k) => {
    const L = long(r); let n = 0;
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), m = Math.floor((W.hi - W.lo) / 3); for (let i = 0; i < m; i++) { const a = W.lo + (i + 0.5) * (W.hi - W.lo) / m, wide = 1.3 + 0.5 * ((n * 3) % 4) / 2; if (picture(k, r, w, a, k.fy + 1.75, wide, Math.min(1.5, wide * 0.8), n)) { k.FP.barLight(k.wp(r, w), a, 2.62, wide * 0.5, BRASS); } n++; } }
    const c = Math.max(1, Math.floor((L.len - 2.4) / 3.2)); for (let i = 0; i < c; i++) { const a = ((i + 0.5) / c - 0.5) * (L.len - 2), p = L.at(a, 0); if (!k.free(r, { d0: p[0] - 0.8, d1: p[0] + 0.8, t0: p[1] - 0.8, t1: p[1] + 0.8 })) continue;
      if (i % 3 === 1) { const v = L.dir(0, 1); furn(k, "bench", p[0], p[1], v[0], v[1], { len: 1.6, tone: k.tone }); keep(r, p[0], p[1], 0.9, 0.9); continue; }
      const q = k.F.P(p[0], p[1]); keep(r, p[0], p[1], 0.5, 0.5); if (i % 3) { C.cityPenthouse.props.plinth(k.B, q.x, q.z); continue; }
      const f = k.fp(p[0], p[1], 1, 0); f.put({ round: 0.01 }, 0, 0.05, 0, 0.5, 0.1, 0.5, 0xd6d1c6, { mat: "stone" }); f(0, 0.4, 0, 0.42, 0.6, 0.42, 0xe4e0d6, { mat: "stone" }); f.put({ round: 0.01 }, 0, 0.725, 0, 0.48, 0.05, 0.48, 0xd6d1c6, { mat: "stone" }); f.stand({ lathe: "vase", seg: 16 }, 0, 0.75, 0, 0.42, 0.74, 0.42, 0x35566a); f.solid(-0.25, 0.25, -0.25, 0.25, 1.5); }
    lamps(r, k, { kind: "strip", len: 1.6, r: 6.5, i: 0.7 }, 3.6);
  });

  // ---- the gymnasium: a glass wall, two machines, a rack, a bench, mats
  def("gym", (r, k) => {
    const c = mid(r), q0 = settle(r, k, c.d, c.t, 1, 1, { way: 1 }) || settle(r, k, c.d, c.t, 0.95, 0.95), m = blank(r, k, ["lo", "hi", "back", "front"]), W = k.wallOf(r, m), ma = (W.lo + W.hi) / 2, ml = Math.min(W.hi - W.lo - 0.4, 5);
    if (!r.doors.some((q) => q.wall === m)) { const f = onWall(k, r, m, 0), n = Math.max(1, Math.round(ml / 1.2)); for (let i = 0; i < n; i++) f.put({ round: 0.003 }, ma + (i + 0.5 - n / 2) * ml / n, 1.27, 0.006, ml / n - 0.006, 2.1, 0.008, 0xb4c2c8); f(ma, 0.2, 0.012, ml, 0.03, 0.024, STEEL); f(ma, 2.335, 0.012, ml, 0.03, 0.024, STEEL); }
    k.hb(c.d, k.fy + 0.01, c.t, Math.min(4, r.d1 - r.d0 - 1), 0.02, Math.min(4, r.t1 - r.t0 - 1), 0x25282b, { faces: 4 });
    for (const w of ["front", "back", "lo", "hi"]) { const s = w !== m && k.put(r, w, null, 0.85, 1.8, 0.4); if (!s) continue; k.B.kit("treadmill", s.x, k.fy, s.z, s.yaw); const p = k.F.R(s.R.d0, s.R.d1, s.R.t0, s.R.t1); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy, k.fy + 1.2); }
    const s = k.put(r, m, null, 1.9, 0.5, 0.8), FK = C.forms;
    if (s) { const f = k.pp(s), I = 0x2a2d30; for (const e of [-1, 1]) { f(e * 0.93, 0.03, 0, 0.06, 0.06, 0.5, I); f.tube([[e * 0.93, 0.05, 0.16], [e * 0.93, 1.12, -0.14]], 0.028, I, { seg: 6 }); }
      for (let j = 0; j < 3; j++) { const y = 0.3 + j * 0.36, z = 0.1 - j * 0.1; for (const e of [-1, 1]) f(0, y, z + e * 0.075, 1.84, 0.035, 0.03, I); for (let i = 0; i < 7; i++) { const D = 0.17 - j * 0.035, x = -0.78 + i * 0.26, hex = { form: FK.pose(FK.shape({ cyl: 1, seg: 6 }, D, 0.09, D), Math.PI / 2, 0, 0) }; f.put({ form: FK.pose(FK.shape({ cyl: 1, seg: 7 }, 0.03, 0.14, 0.03), Math.PI / 2, 0, 0) }, x, y + 0.02 + D / 2, z, 1, 1, 1, 0xb9bfc5); for (const e of [-1, 1]) f.put(hex, x, y + 0.02 + D / 2, z + e * 0.11, 1, 1, 1, 0x1b1c1e); } }
      f.solid(-0.95, 0.95, -0.24, 0.24, 1.2); }
    if (q0) { const p = k.F.P(q0.d, q0.t); k.B.kit("weightbench", p.x, k.fy, p.z, k.F.yaw(0, 1)); solid(k, q0.d, q0.t - 0.33, 0.88, 0.26, 1.1); solid(k, q0.d, q0.t + 0.42, 0.28, 0.5, 0.48); }
    lamps(r, k, { kind: "strip", len: 1.5, r: 6 });
  });

  // ---- the cellar: racks of bottles lying down, barrels, a table to taste at
  def("cellar", (r, k) => {
    const m = mid(r), c = settle(r, k, m.d, m.t, 1.05, 1.05, { way: 1.25 }) || settle(r, k, m.d, m.t, 1.05, 1.05), FK = C.forms, laid = (seg, w, l) => ({ form: FK.pose(FK.shape({ cyl: 0.98, seg: seg }, w, l, w), Math.PI / 2, 0, 0) }), LYING = laid(7, 0.078, 0.22), NECK = laid(5, 0.03, 0.1);
    for (const w of ["lo", "hi", "back", "front"]) { const W = k.wallOf(r, w), n = Math.floor((W.hi - W.lo - 0.1) / 1.5); for (let i = 0; i < n; i++) { const a = W.lo + (W.hi - W.lo) * (i + 0.5) / n, s = k.put(r, w, a, 1.4, 0.4, 0.7, { noWin: true, tall: 2.2 }); if (!s) continue;
      const f = onWall(k, r, w, s.a), GL = [0x1f3a26, 0x2a1a14, 0x3a4a2a]; f(0, 1.1, 0.008, 1.4, 2.2, 0.016, DARK, G); for (let e = 0; e <= 8; e++) f(-0.68 + e * 0.17, 1.1, 0.18, e % 8 ? 0.014 : 0.04, 2.14, 0.34, OAK, G); f.put({ round: 0.012 }, 0, 2.215, 0.19, 1.46, 0.05, 0.42, OAK, G);
      for (let j = 0; j <= 7; j++) { const y = 0.06 + j * 0.3; f(0, y, 0.185, 1.38, 0.022, 0.35, OAK, G); if (j < 7) for (let e = 0; e < 8; e++) if ((e * 3 + j * 5 + i) % 7) { const x = -0.595 + e * 0.17, col = GL[(e + j) % 3]; f.put(LYING, x, y + 0.052, 0.17, 1, 1, 1, col); f.put(NECK, x, y + 0.052, 0.325, 1, 1, 1, (e * 5 + j) % 4 ? 0x5a1a22 : 0xb08d3c); } }
      const p = k.F.R(s.R.d0, s.R.d1, s.R.t0, s.R.t1); k.B.solid(p.x0, p.x1, p.z0, p.z1, k.fy, k.fy + 2.2); } }
    if (c) { { const f = k.fp(c.d, c.t, 1, 0); f.stand({ lathe: "barrel", seg: 16 }, 0, 0.01, 0, 0.68, 0.88, 0.68, 0x7a5230, G); for (const q of [[0.06, 0.585], [0.2, 0.64], [0.68, 0.64], [0.82, 0.585]]) f.put({ cyl: 1, seg: 16 }, 0, q[0], 0, q[1], 0.045, q[1], 0x3a3d40); f.put({ cyl: 1, seg: 22 }, 0, 0.915, 0, 1.1, 0.045, 1.1, OAK, G); } solid(k, c.d, c.t, 0.5, 0.5, 0.95); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; furn(k, "stool", c.d + Math.cos(a) * 0.85, c.t + Math.sin(a) * 0.85, -Math.cos(a), -Math.sin(a), { h: 0.68, tone: k.tone }); k.TH.glass(k.fp(c.d + Math.cos(a) * 0.32, c.t + Math.sin(a) * 0.32, 1, 0), 0, 0.94, 0); } k.TH.bottle(k.fp(c.d + 0.05, c.t, 1, 0), 0, 0.94, 0, 0x1f3a26, 0.31); }
    lamps(r, k, { kind: "pendant", drop: 0.7, r: 5, i: 0.55, shade: 0x2b2e33 });
  });

  // ---- the orangery: trees in tubs, cane seats, a tiled floor
  def("orangery", (r, k) => {
    const L = long(r), g = settle(r, k, ...L.at(0, 0), L.D ? 1.8 : 1, L.D ? 1 : 1.8), n = Math.max(2, Math.floor(L.len / 2.6)); let j = 0;
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) { const p = L.at(((i + 0.5) / n - 0.5) * (L.len - 0.8), e * (L.wide / 2 - 0.55)); if (!k.free(r, { d0: p[0] - 0.4, d1: p[0] + 0.4, t0: p[1] - 0.4, t1: p[1] + 0.4 })) continue; j++; if (j % 3 === 0) { plant(k, p[0], p[1], j); keep(r, p[0], p[1], 0.35, 0.35); continue; }
      const f = k.fp(p[0], p[1], 1, 0); f.stand({ lathe: "pot", seg: 14 }, 0, 0, 0, 0.62, 0.55, 0.62, 0xb5633f); f.put({ cyl: 1, seg: 12 }, 0, 0.485, 0, 0.53, 0.02, 0.53, 0x3a2a1e); f.tube([[0, 0.48, 0], [0.02, 0.85, 0.015], [-0.01, 1.3, 0], [0, 1.6, 0]], 0.028, 0x6a5138, { seg: 6 });
      for (let q = 0; q < 10; q++) { const u = q * 2.4 + j, R0 = q ? (q % 3 === 2 ? 0.2 : 0.3) : 0, Y = q ? 1.48 + (q % 3) * 0.19 : 1.8; f.put({ lathe: "orb", seg: 7 }, Math.cos(u) * R0, Y, Math.sin(u) * R0, 0.42, 0.36, 0.42, [0x3f6a34, 0x4a7a3a, 0x35602e][q % 3], { turn: q }); f.put({ lathe: "orb", seg: 7 }, Math.cos(u) * (R0 + 0.2), Y - 0.05, Math.sin(u) * (R0 + 0.2), 0.08, 0.08, 0.08, 0xe58a2a); } solid(k, p[0], p[1], 0.3, 0.3, 1.9); keep(r, p[0], p[1], 0.45, 0.45); }
    const cane = { tone: { cloth: 0xe9e2cf, wood: 0xb08a55 } }, v = L.dir(1, 0), u = L.dir(-1, 0), by = (x, y) => (L.D ? [g.d + x, g.t + y] : [g.d + y, g.t + x]); if (g) { furn(k, "sofa", ...by(-1.35, 0), v[0], v[1], Object.assign({ len: 1.8 }, cane)); for (const e of [-0.55, 0.55]) furn(k, "armchair", ...by(1.35, e), u[0], u[1], cane); furn(k, "coffee", g.d, g.t, ...L.dir(0, 1), { len: 1, deep: 0.6, tone: k.tone }); }
    lamps(r, k, { kind: "pendant", drop: 0.8, r: 5.5 });
  });

  // ---- the spa: a cabin of pine with its benches and stove, two loungers, towels
  def("spa", (r, k) => {
    const L = long(r); let g = null, w = L.ends[0], len = 0;
    for (const plain of [true, false]) for (const l of [3, 2.4, 1.9]) for (const q of byGlass(r, k, L.ends).concat(byGlass(r, k, L.sides))) { if (g) break; const W = k.wallOf(r, q), n = Math.min(W.hi - W.lo - 0.1, l); g = C.roomFit.along(k, r, q, null, n / 2, 0, 2.25, (x) => !plain || k.clearOf(r, q, x, n - 0.1)); if (g) { w = q; len = n; r._keep.push(g.b); } }
    const a = g ? g.x : 0, PINE = 0xc79a62, b = (x, y, off, la, h, lo, col, o) => k.rw(r, w, a + x, k.fy + y, off, la, h, lo, col, o);
    if (g) { b(0, 1.1, 0.03, len, 2.2, 0.05, PINE, { mat: "wood" }); for (const e of [-1, 1]) b(e * (len / 2 - 0.03), 1.1, 1.1, 0.06, 2.2, 2.2, PINE, { mat: "wood" }); b(0, 2.2, 1.1, len, 0.06, 2.2, PINE, { mat: "wood" }); b(0, 0.45, 1.05, len - 0.15, 0.05, 0.5, 0xd8b27a, { mat: "wood" }); b(0, 0.9, 0.35, len - 0.15, 0.05, 0.6, 0xd8b27a, { mat: "wood" }); b(len / 2 - 0.4, 0.35, 1.75, 0.44, 0.7, 0.44, 0x2a2c2e); for (let i = 0; i < 6; i++) b(len / 2 - 0.52 + (i % 3) * 0.12, 0.74, 1.68 + (i > 2 ? 0.14 : 0), 0.1, 0.09, 0.1, 0x55585a); b(-len * 0.25, 2.12, 0.5, 0.2, 0.06, 0.2, 0xffdca0, { glow: true }); const p = k.at(r, w, a, 1.1), S = w === "front" || w === "back"; solid(k, p.d, p.t, S ? 1.1 : len / 2, S ? len / 2 : 1.1, 0.95); }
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

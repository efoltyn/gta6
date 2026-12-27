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

  // ---- the spa: a sauna one walks into (glass front, two tiers of benches, the stove behind its rail), a cedar tub with its steps, loungers, towels
  def("spa", (r, k) => {
    const L = long(r), FK = C.forms, LOW = FK.low, PINE = 0xc79a62, PALE = 0xd8b27a, SEAM = 0x8a6238, TALL = 2.14, DEEP = 2.2, T = k.FP.things; let g0 = null, w = L.ends[0], len = 0;
    for (const plain of [true, false]) for (const l of [3, 2.4, 1.9]) for (const q of byGlass(r, k, L.ends).concat(byGlass(r, k, L.sides))) { if (g0) break; const W = k.wallOf(r, q), n = Math.min(W.hi - W.lo - 0.1, l); g0 = C.roomFit.along(k, r, q, null, n / 2, 0, DEEP + 0.12, (x) => !plain || k.clearOf(r, q, x, n - 0.1)); if (g0) { w = q; len = n; r._keep.push(g0.b); } }
    if (g0) {
      const a = g0.x;
      const f = onWall(k, r, w, a), n = LOW ? 8 : 15, bh = TALL / n, h = len / 2, x0 = -h + Math.max(0.5, (len - 0.9) * 0.46), x1 = x0 + 0.9;
      // boards across, a seam of shadow between them; the sides are two skins
      f(0, TALL / 2, 0.012, len - 0.1, TALL, 0.024, SEAM, { mat: "grain", faces: 16 }); for (const e of [-1, 1]) f(e * (h - 0.04), TALL / 2, DEEP / 2, 0.056, TALL, DEEP - 0.06, SEAM, { mat: "grain", faces: 3 });
      for (let i = 0; i < n; i++) { const y = (i + 0.5) * bh, c = i % 3 === 1 ? 0xbf9058 : PINE; f(0, y, 0.031, len - 0.1, bh - 0.009, 0.014, c, { mat: "grain", faces: 28 }); for (const e of [-1, 1]) f(e * (h - 0.04), y, DEEP / 2, 0.08, bh - 0.009, DEEP - 0.06, c, { mat: "grain", faces: 15 }); }
      f(0, TALL + 0.04, DEEP / 2, len, 0.08, DEEP + 0.04, PINE, G);
      for (let i = 0, m = LOW ? 5 : 9; i < m; i++) f.put({ round: 0.004 }, 0, 0.02, 0.2 + (i + 0.5) * (DEEP - 0.3) / m, len - 0.2, 0.024, (DEEP - 0.3) / m - 0.025, PALE, G);
      // the benches: slats on bearers, a fascia, a rail for the back
      const inn = len - 0.18; for (const q of [[0.9, 0.08, 0.62, 5], [0.45, 0.7, 0.46, 4]]) { const m = LOW ? 3 : q[3], sw = q[2] / m; for (let i = 0; i < m; i++) f.put({ round: 0.006 }, 0, q[0] - 0.015, q[1] + (i + 0.5) * sw, inn, 0.03, sw - 0.018, PALE, G); f(0, q[0] - 0.075, q[1] + q[2] - 0.03, inn, 0.09, 0.022, PINE, G); for (const e of [-1, 0, 1]) f(e * (inn / 2 - 0.1), (q[0] - 0.12) / 2 + 0.03, q[1] + q[2] - 0.07, 0.05, q[0] - 0.17, 0.05, PINE, G); }
      for (const y of [1.22, 1.32]) f.put({ round: 0.006 }, 0, y, 0.075, inn, 0.07, 0.02, PALE, G); for (const e of [-1, 0, 1]) f(e * inn * 0.36, 1.27, 0.052, 0.05, 0.2, 0.03, PINE, G);
      f.put({ soft: 0.012 }, -inn * 0.24, 0.915, 0.38, 0.5, 0.024, 0.58, 0xf1eee6, UP); f.put({ soft: 0.012 }, -inn * 0.24, 0.8, 0.705, 0.5, 0.24, 0.014, 0xf1eee6, UP);
      // the stove: a steel case, its stones heaped on top, a timber rail round it
      const sx = h - 0.42, sz = 1.68, st = f.at(sx, sz); st.put({ round: 0.012 }, 0, 0.4, 0, 0.42, 0.56, 0.4, 0x2a2c2e); for (const e of [-1, 1]) for (const g of [-1, 1]) st(e * 0.17, 0.08, g * 0.16, 0.03, 0.1, 0.03, 0x1d1e20); for (let i = 0; i < 4; i++) st(0, 0.24 + i * 0.09, 0.204, 0.32, 0.03, 0.006, 0x4a4d50); st.put({ round: 0.006 }, 0, 0.7, 0, 0.44, 0.05, 0.42, 0x54585b);
      for (let i = 0, m = LOW ? 8 : 15; i < m; i++) { const u = i * 2.4, q = 0.16 * Math.sqrt((i % 9) / 9); st.put({ lathe: "orb", seg: 5 }, Math.cos(u) * q, 0.755 + (i > 8 ? 0.06 : 0), Math.sin(u) * q, 0.12, 0.085, 0.105, [0x6a6d6e, 0x55585a, 0x7b7a75][i % 3], { turn: u }); }
      for (const y of [0.34, 0.62, 0.9]) { st.put({ round: 0.005 }, 0, y, 0.29, 0.66, 0.05, 0.025, PALE, G); st.put({ round: 0.005 }, -0.31, y, 0.02, 0.025, 0.05, 0.56, PALE, G); } for (const p of [[-0.31, 0.29], [0.3, 0.29], [-0.31, -0.25]]) st(p[0], 0.47, p[1], 0.04, 0.92, 0.04, PINE, G);
      // the pail and its ladle, a thermometer, the lamp in its slats
      const pail = f.at(-inn * 0.3, 0.94, 0.3); pail.stand({ lathe: "pot", seg: 10 }, 0, 0.452, 0, 0.24, 0.2, 0.24, PINE, G); pail.tube([[-0.11, 0.64, 0], [-0.08, 0.76, 0], [0.08, 0.76, 0], [0.11, 0.64, 0]], 0.006, 0xb08d3c, { seg: 5 }); pail.tube([[0.03, 0.56, 0], [0.16, 0.84, 0.05]], 0.009, PALE, { seg: 5, mat: "grain" });
      f.disc(inn * 0.3, 1.62, 0.052, 0.15, 0.024, PALE); f.disc(inn * 0.3, 1.62, 0.067, 0.12, 0.006, 0xf4f1e8); f(inn * 0.3 + 0.015, 1.635, 0.0715, 0.05, 0.005, 0.002, 0xb3221c);
      const lx = -h + 0.2, lz = 0.2; f.put({ round: 0.02 }, lx, 1.86, lz, 0.13, 0.2, 0.13, 0xffdca0, { glow: true }); for (let i = 0; i < 4; i++) f.put({ round: 0.003 }, lx + 0.02, 1.76 + i * 0.066, lz + 0.02, 0.2, 0.02, 0.2, PALE, G); f.lamp(lx + 0.25, 1.8, lz + 0.3, { r: 3, i: 0.5 });
      // the front: posts, a head, two fixed panes, the glass door folded back on the left one
      for (const x of [-h + 0.035, x0 - 0.03, x1 + 0.03, h - 0.035]) f.put({ round: 0.004 }, x, TALL / 2, DEEP, 0.06, TALL, 0.07, PINE, G); f(0, TALL - 0.05, DEEP, len - 0.02, 0.1, 0.062, PINE, G);
      for (const q of [[-h + 0.065, x0 - 0.06], [x1 + 0.06, h - 0.065]]) { const pw = q[1] - q[0]; if (pw < 0.12) continue; f((q[0] + q[1]) / 2, 0.06, DEEP, pw, 0.12, 0.05, PINE, G); f((q[0] + q[1]) / 2, 1.1, DEEP, pw, TALL - 0.24, 0.012, 0xcfdedd, { glass: true }); }
      const dw = 0.84, dg = f.at(x0 - 0.02 - dw / 2, DEEP + 0.075); dg(0, 1.04, 0, dw, 1.98, 0.01, 0xcfdedd, { glass: true }); for (const e of [-1, 1]) dg.put({ round: 0.004 }, dw / 2 - 0.02, 1.04 + e * 0.8, -0.01, 0.07, 0.09, 0.04, STEEL); dg.put({ round: 0.01 }, -dw / 2 + 0.07, 1.05, 0.035, 0.035, 0.42, 0.035, PALE, G);
      f.solid(-h, h, 0, 1.16, 0.45); f.solid(-h, h, 0, 0.7, 0.9); f.solid(sx - 0.33, h, sz - 0.3, sz + 0.32, 0.95); for (const e of [-1, 1]) f.solid(e * (h - 0.04) - 0.04, e * (h - 0.04) + 0.04, 0, DEEP, TALL); f.solid(-h, x0, DEEP - 0.035, DEEP + 0.09, TALL); f.solid(x1, h, DEEP - 0.035, DEEP + 0.035, TALL);
      const p = k.at(r, w, a, (DEEP + 0.9) / 2), S = w === "front" || w === "back"; keep(r, p.d, p.t, S ? (DEEP + 0.9) / 2 : h, S ? h : (DEEP + 0.9) / 2);
    }
    // the tub: staves in two hoops, water to a hand below the rim, two steps up to it
    const o = OPP(w), tb = L.len > 5.6 ? k.put(r, o, null, 1.6, 1.6, 0.8) : null;
    if (tb) {
      const f = k.pp(tb), n = LOW ? 14 : 24, R1 = 0.76, HT = 0.86, ring = (y) => { const o2 = [], q = (R1 + 0.003) / Math.cos(Math.PI / n) + 0.005; for (let i = 0; i <= n; i++) o2.push([Math.sin(i / n * 6.2832) * q, y, Math.cos(i / n * 6.2832) * q]); return o2; };      // (a hoop turns where the staves meet)
      for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 6.2832; f.put({ round: 0.006 }, Math.sin(u) * (R1 - 0.02), HT / 2, Math.cos(u) * (R1 - 0.02), 2 * R1 * Math.tan(Math.PI / n) - 0.006, HT, 0.045, i % 3 ? 0xa9683c : 0x9b5c33, { mat: "grain", turn: u }); }
      for (const y of [0.16, 0.66]) f.tube(ring(y), 0.009, STEEL, { seg: 5, open: true }); f.put({ cyl: 1, seg: LOW ? 14 : 24 }, 0, HT - 0.15, 0, 2 * R1 - 0.08, 0.01, 2 * R1 - 0.08, 0x4f8a92); f.put({ round: 0.01 }, 0, HT - 0.19, -0.5, 0.9, 0.03, 0.26, PALE, G);
      const sg = f.at(0, R1 + 0.26); for (const q of [[0.2, 0.28, 0.12], [0.42, 0.26, -0.13]]) { sg.put({ round: 0.006 }, 0, q[0], q[2], 0.66, 0.035, q[1], PALE, G); for (const e of [-1, 1]) sg(e * 0.29, q[0] / 2 - 0.01, q[2], 0.04, q[0] - 0.02, q[1] - 0.05, PINE, G); }
      T.towel(f.at(R1 - 0.03, 0, Math.PI / 2), 0, HT + 0.01, 0, 0.34, 0.5, 0xf1eee6); f.solid(-0.76, 0.76, -0.76, 0.76, HT); f.solid(-0.33, 0.33, R1, R1 + 0.52, 0.42); { const q = k.at(r, o, tb.a, 1.9), S = o === "front" || o === "back"; keep(r, q.d, q.t, S ? 0.4 : 0.45, S ? 0.45 : 0.4); }
    }
    // the loungers, their heads to the wall, a drum between them with a candle and water
    for (const [e, two] of [[L.sides[0], true], [L.sides[1], true], [L.sides[0], false], [L.sides[1], false]]) {
      const s = k.put(r, e, null, two ? 2.2 : 0.8, 2, 0.6); if (!s) continue;
      const g = k.wp(r, e).at(s.a, 0); for (const x of two ? [-0.68, 0.68] : [0]) { const q = g.P(x, 1.02); k.B.furn("lounger", q.x, q.z, k.F.yaw(-s.dd, -s.dt), { len: 1.9, wide: 0.7, tone: { cloth: 0xe9e4d8, frame: 0x8a5f38, wood: 0x8a5f38 } }); g.put({ soft: 0.03 }, x, 0.4, 1.72, 0.42, 0.09, 0.26, 0xbcd0cc, UP); }
      if (two) { g.stand({ lathe: "drum", seg: 12 }, 0, 0, 0.5, 0.4, 0.44, 0.4, 0x8a5f38, G); T.candle(g, 0.06, 0.44, 0.45, 0.14); T.glass(g, -0.09, 0.44, 0.55); } break;
    }
    // towels rolled on a cabinet, robes on pegs
    for (const e of L.sides.concat([o])) {
      const c = k.put(r, e, null, 1.4, 0.42, 0.5, { noWin: true }); if (!c) continue; k.kit("credenza", c, { len: 1.4, h: 0.86, deep: 0.4, tone: { wood: PINE } });
      const f = k.pp(c, k.fy + 0.86); for (let i = 0; i < 5; i++) f.put({ form: FK.pose(FK.shape({ soft: 0.05, crown: 0.004 }, 0.12, 0.3, 0.12), Math.PI / 2, 0, 0) }, -0.46 + (i % 3) * 0.13 + (i > 2 ? 0.065 : 0), 0.06 + (i > 2 ? 0.108 : 0), 0, 1, 1, 1, i % 2 ? 0xbcd0cc : 0xf4f1ea, UP); T.bottle(f, 0.12, 0, -0.04, 0x9a6a3a, 0.2); T.bottle(f, 0.22, 0, 0.02, 0x7a9a86, 0.17); T.candle(f, 0.38, 0, 0, 0.16); T.vase(f, 0.55, 0, -0.02, k.salt);
      const g = onWall(k, r, e, c.a); g.put({ round: 0.006 }, 0, 1.78, 0.012, 1.1, 0.09, 0.024, PINE, G); for (let i = 0; i < 4; i++) { const x = -0.42 + i * 0.28; g.disc(x, 1.78, 0.05, 0.022, 0.06, PALE); if (i !== 2) T.towel(g, x, 1.77, 0.05, 0.2, 0.62, i ? 0xbcd0cc : 0xf4f1ea); } break;
    }
    for (const e of L.sides) if (k.plantAt(r, e, k.wallOf(r, e).lo + 0.5, true, 5) || k.plantAt(r, e, k.wallOf(r, e).hi - 0.5, true, 5)) break;
    lamps(r, k, { r: 5 });
  });
  const OPP = (w) => ({ front: "back", back: "front", lo: "hi", hi: "lo" })[w];

  // ---- a room of mats: the alcove with its scroll and branch, staggered shelves beside it, sliding paper doors, tea on a low table
  def("tatami", (r, k) => {
    const L = long(r), c = mid(r), s = size(r), FK = C.forms, LOW = FK.low, T = k.FP.things, CEDAR = 0x7a5432, LAC = 0x2b1a14, tall = k.ceil - k.fy;
    // mats in pairs, each pair turned against the next, a board's width of timber round them; a cloth border on each long side
    const nd = Math.max(1, Math.round((s.d - 0.16) / 1.84)), nt = Math.max(1, Math.round((s.t - 0.16) / 1.84)), md = (s.d - 0.16) / nd, mt = (s.t - 0.16) / nt; k.hb(c.d, k.fy + 0.005, c.t, s.d - 0.02, 0.008, s.t - 0.02, 0x9a7448, { mat: "grain", faces: 4 });
    for (let i = 0; i < nd; i++) for (let j = 0; j < nt; j++) for (const e of [-1, 1]) {
      const al = (i + j) % 2, d = r.d0 + 0.08 + (i + 0.5) * md + (al ? 0 : e * md / 4), t = r.t0 + 0.08 + (j + 0.5) * mt + (al ? e * mt / 4 : 0), hd = al ? md : md / 2, ht = al ? mt / 2 : mt;
      k.hb(d, k.fy + 0.014, t, hd - 0.008, 0.026, ht - 0.008, (i * 2 + j + (e > 0)) % 3 ? 0xaca267 : 0xa2985f, { mat: "uph", faces: 4 }); for (const g of [-1, 1]) k.hb(d + (al ? 0 : g * (hd / 2 - 0.02)), k.fy + 0.0285, t + (al ? g * (ht / 2 - 0.02) : 0), al ? hd - 0.01 : 0.03, 0.003, al ? 0.03 : ht - 0.01, 0x2f3a2c, { faces: 4 });
    }
    // the alcove: a lacquered step, a wall of earth plaster, the natural post, a beam and the plaster over it; beside it the shelves
    const w = blank(r, k, L.ends), W = k.wallOf(r, w), a = (W.lo + W.hi) / 2, wide = Math.min(3.3, W.hi - W.lo - 0.3);
    if (wide > 1.5 && !r.doors.some((q) => q.wall === w && Math.abs(q.a - a) < wide / 2 + 0.5) && !k.winsOn(r, w).some((q) => q.a0 < a + wide / 2 && q.a1 > a - wide / 2)) {
      const f = onWall(k, r, w, a), DP = 0.72, two = wide > 2.5, px = two ? wide * 0.08 : wide / 2 - 0.06, bw = px + wide / 2, bx = (px - wide / 2) / 2, HB = Math.min(2.05, tall - 0.35);
      f.put({ round: 0.01 }, bx, 0.07, DP / 2, bw, 0.14, DP, LAC, G); f(bx, (HB + 0.14) / 2, 0.008, bw, HB - 0.14, 0.016, 0x9a9272, { faces: 16 }); for (const x of two ? [-wide / 2 + 0.02, wide / 2 - 0.02] : [-wide / 2 + 0.02]) f(x, tall / 2, DP / 2, 0.05, tall - 0.02, DP - 0.03, 0xb8ae8c, { faces: 19 });
      f.tube([[px, 0, DP - 0.05], [px + 0.012, tall * 0.35, DP - 0.045], [px - 0.01, tall * 0.7, DP - 0.055], [px, tall - 0.01, DP - 0.05]], 0.052, 0x8a5c36, { seg: 9, mat: "grain" });
      f.put({ round: 0.006 }, 0, HB, DP - 0.05, wide, 0.09, 0.075, CEDAR, G); f(0, (HB + tall) / 2 + 0.02, DP - 0.05, wide, tall - HB - 0.06, 0.05, 0xd9d0b4, { faces: 48 });
      const sx = bx - bw * 0.06, sy = 1.2; f.put({ round: 0.002 }, sx, sy, 0.024, 0.5, 1.36, 0.008, 0xb9a87e, UP); f.put({ round: 0.002 }, sx, sy + 0.02, 0.031, 0.4, 0.94, 0.006, 0xefe6d2); k.FP.picture(f.at(0, 0.03), sx, sy + 0.04, 0.36, 0.8, { cell: "hills", frame: "thin" }); for (const e of [-1, 1]) f.bar(sx, sy + e * 0.69, 0.035, 0.58, e < 0 ? 0.032 : 0.018, LAC); f.tube([[sx - 0.16, sy + 0.695, 0.03], [sx, sy + 0.8, 0.02], [sx + 0.16, sy + 0.695, 0.03]], 0.003, 0x6b2a24, { seg: 4 });
      // a branch in a jar: one long line, one short
      const g = f.at(bx + bw * 0.31, 0.4); g.stand({ lathe: "jar", seg: 11 }, 0, 0.14, 0, 0.2, 0.26, 0.2, 0x4a5a5a); const tips = [[0.3, 1.12, 0.06], [-0.16, 0.86, 0.1], [0.12, 0.66, 0.12]]; for (const q of tips) g.tube([[0, 0.38, 0, 0.009], [q[0] * 0.35, 0.38 + (q[1] - 0.38) * 0.5, q[2] * 0.4, 0.006], q.concat(0.003)], 0.006, 0x4a3828, { seg: 5 });
      for (let i = 0, m = LOW ? 9 : 20; i < m; i++) { const q = tips[i % 3], u = 0.45 + (i / m) * 0.56, o = i * 2.4; g.put({ lathe: "orb", seg: 5 }, q[0] * u * u + Math.cos(o) * 0.025, 0.38 + (q[1] - 0.38) * u, q[2] * u + Math.sin(o) * 0.025, 0.05, 0.036, 0.05, i % 4 ? 0xe7a9b8 : 0xf4dfe2); }
      f.lamp(bx, HB - 0.12, 0.45, { r: 2.4, i: 0.4 });
      if (two) { const x0 = px + 0.05, x1 = wide / 2 - 0.05, m = (x0 + x1) / 2, h2 = (x1 - x0) / 2; f.put({ round: 0.006 }, m, 0.3, DP / 2 - 0.02, x1 - x0, 0.56, DP - 0.08, 0xcbb894, G); for (const e of [-1, 1]) { f.form(FK.panel(h2 - 0.01, 0.5, 0.014, { rail: 0.016, deep: 0.006, bev: 0.002 }), m + e * h2 / 2, 0.3, DP - 0.07, 0xefe8d6); f.disc(m + e * 0.09, 0.3, DP - 0.05, 0.045, 0.012, LAC); } f.put({ round: 0.006 }, m, 0.595, DP / 2 - 0.02, x1 - x0, 0.03, DP - 0.05, LAC, G);
        f.put({ round: 0.005 }, m - h2 * 0.34, 1.24, 0.19, h2 * 1.32, 0.026, 0.34, CEDAR, G); f.put({ round: 0.005 }, m + h2 * 0.34, 1.52, 0.19, h2 * 1.32, 0.026, 0.34, CEDAR, G); f(m, 1.38, 0.19, 0.022, 0.26, 0.28, CEDAR, G);
        T.bowl(f, m - h2 * 0.45, 1.253, 0.2, 3, { d: 0.2, empty: true, col: 0x6f8a7c }); f.put({ round: 0.008 }, m + h2 * 0.45, 1.6, 0.2, 0.26, 0.13, 0.18, LAC); f.put({ round: 0.002 }, m + h2 * 0.45, 1.6, 0.2, 0.264, 0.012, 0.184, BRASS); T.vase(f, m + h2 * 0.35, 0.61, 0.3, k.salt, { h: 0.2, col: 0xd9d2c0, empty: true }); T.books(f, m - h2 * 0.35, 0.61, 0.3, k.salt); }
      f.solid(-wide / 2, px, 0, DP, 0.14); if (two) f.solid(px, wide / 2, 0, DP - 0.04, 0.62); f.solid(px - 0.06, px + 0.06, DP - 0.11, DP + 0.01, 2);
      const v = k.at(r, w, a, 0.6), S = w === "front" || w === "back"; keep(r, v.d, v.t, S ? 0.6 : wide / 2, S ? wide / 2 : 0.6);
    }
    // paper doors along a wall with nothing in it: a sill, a head, four leaves in lacquer frames, clouds of gold on them
    for (const w2 of L.sides.concat([OPP(w)])) {
      const V = k.wallOf(r, w2), len = V.hi - V.lo, n = Math.min(4, Math.floor((len - 0.3) / 0.9)); if (n < 2 || k.winsOn(r, w2).length || r.doors.some((q) => q.wall === w2)) continue;
      const f = onWall(k, r, w2, (V.lo + V.hi) / 2), lw = 0.9, H2 = 1.86; f.put({ round: 0.004 }, 0, H2 + 0.075, 0.045, n * lw + 0.12, 0.09, 0.09, CEDAR, G); f(0, 0.02, 0.045, n * lw + 0.12, 0.04, 0.09, CEDAR, G); for (const e of [-1, 1]) f(e * (n * lw / 2 + 0.03), H2 / 2 + 0.03, 0.045, 0.06, H2 + 0.02, 0.09, CEDAR, G);
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * lw, z = i % 2 ? 0.05 : 0.026, q = f.at(x, z); q(0, H2 / 2 + 0.035, 0, lw - 0.05, H2 - 0.05, 0.018, 0xefe8d6, { faces: 16 }); for (const e of [-1, 1]) { q.put({ round: 0.003 }, e * (lw / 2 - 0.012), H2 / 2 + 0.035, 0.002, 0.026, H2 - 0.01, 0.026, LAC); q.put({ round: 0.003 }, 0, H2 / 2 + 0.035 + e * (H2 / 2 - 0.018), 0.002, lw - 0.05, 0.026, 0.026, LAC); } q.disc((i % 2 ? -1 : 1) * (lw / 2 - 0.09), 0.92, 0.012, 0.055, 0.01, BRASS);
        for (let j = 0; j < 3; j++) q.put({ round: 0.03 }, ((j * 37 + i * 23) % 40 - 20) / 100, 0.62 + j * 0.13 + (i % 2) * 0.07, 0.0105, 0.34 - j * 0.06, 0.06, 0.004, 0xd8c08a); }
      break;
    }
    // the table: a thick top on four blocks, an apron; the pot on its stand, cups, a tray of sweets; cushions with a stitch in the middle
    const D = L.dir(0, 1), q0 = k.F.P(c.d, c.t), f = k.FP.pen(k.B, q0.x, q0.z, k.F.yaw(D[0], D[1]), { y: k.fy + 0.027 }), WD = 0x5a3524;
    f.put({ round: 0.012 }, 0, 0.32, 0, 1.5, 0.045, 0.9, WD, G); f(0, 0.265, 0, 1.3, 0.065, 0.72, 0x4a2a1c, G); for (const e of [-1, 1]) for (const g of [-1, 1]) f.put({ round: 0.01 }, e * 0.64, 0.15, g * 0.35, 0.09, 0.3, 0.09, WD, G); f.solid(-0.75, 0.75, -0.45, 0.45, 0.36);
    f.put({ round: 0.006 }, 0.12, 0.35, 0, 0.44, 0.014, 0.3, LAC); f.stand({ lathe: "disc", seg: 10 }, 0.02, 0.358, 0, 0.17, 0.012, 0.17, 0x8a6a48, G); T.kettle(f, 0.02, 0.37, 0, 0x2a2c2e); for (const q of [[0.24, 0.06], [0.24, -0.07], [-0.36, 0.27], [-0.32, -0.28]]) f.stand({ lathe: "bowl", seg: 9 }, q[0], Math.abs(q[1]) > 0.2 ? 0.343 : 0.357, q[1], 0.085, 0.06, 0.085, 0x7f9a8a); T.plate(f, -0.42, 0.343, 0, 0.2, 0xd9d2c0); for (let i = 0; i < 4; i++) f.put({ soft: 0.012 }, -0.45 + (i % 2) * 0.06, 0.372, -0.03 + (i >> 1) * 0.06, 0.045, 0.03, 0.045, i % 2 ? 0xe7a9b8 : 0xa9bf8a);
    for (const e of [-0.4, 0.4]) for (const g of [-1, 1]) { const col = g > 0 ? 0x3a4a6a : 0x7a2f34; f.put({ soft: 0.035, crown: 0.022 }, e, 0.04, g * 0.78, 0.56, 0.075, 0.56, col, { mat: "uph", turn: e * g * 0.12 }); f.put({ lathe: "orb", seg: 5 }, e, 0.083, g * 0.78, 0.03, 0.018, 0.03, 0xe6dcc0); } keep(r, c.d, c.t, L.D ? 0.9 : 1.1, L.D ? 1.1 : 0.9);
    // the paper lantern over it, its hoops; a standing one in a corner
    const lb = tall - 0.82; f.post(0, tall - 0.14, 0, 0.012, 0.3, DARK); f.put({ lathe: "orb", seg: LOW ? 10 : 16 }, 0, lb + 0.22, 0, 0.62, 0.5, 0.62, 0xf4ecd8, { glow: true }); if (!LOW) for (const y of [-0.16, -0.08, 0, 0.08, 0.16]) { const q = 0.313 * Math.sqrt(1 - Math.pow(y / 0.25, 2)), o = []; for (let i = 0; i <= 16; i++) o.push([Math.cos(i * 0.3927) * q, lb + 0.22 + y, Math.sin(i * 0.3927) * q]); f.tube(o, 0.0025, 0xc9b98f, { seg: 3, open: true }); }
    light(k, c.d, c.t, { kind: "none", y: k.ceil - 0.6, r: 6, i: 0.65 });
    const w3 = OPP(w), V3 = k.wallOf(r, w3); for (const x of [V3.lo + 0.4, V3.hi - 0.4]) { const p = k.at(r, w3, x, 0.36), Q = { d0: p.d - 0.2, d1: p.d + 0.2, t0: p.t - 0.2, t1: p.t + 0.2 }; if (!k.free(r, Q)) continue; r._keep.push(Q); const g = k.wp(r, w3).at(x, 0.36); g.put({ round: 0.004 }, 0, 0.4, 0, 0.24, 0.62, 0.24, 0xffedc8, { glow: true }); for (const e of [-1, 1]) for (const z of [-1, 1]) g(e * 0.13, 0.4, z * 0.13, 0.022, 0.78, 0.022, LAC); for (const y of [0.08, 0.72]) for (const e of [-1, 1]) { g(0, y, e * 0.13, 0.24, 0.02, 0.018, LAC); g(e * 0.13, y, 0, 0.018, 0.02, 0.24, LAC); } g.solid(-0.15, 0.15, -0.15, 0.15, 0.8); g.lamp(0, 0.5, 0, { r: 2.6, i: 0.4 }); break; }
    // a step chest: drawers with iron plates
    for (const w2 of L.sides.concat([w3])) { const p = k.put(r, w2, null, 1.05, 0.42, 0.5, { noWin: true }); if (!p) continue; const g = k.pp(p); g.put({ round: 0.005 }, 0, 0.44, 0, 1, 0.86, 0.4, WD, G); for (let i = 0; i < 3; i++) for (const e of i < 2 ? [-1, 1] : [0]) { const fw = e ? 0.47 : 0.95, y = [0.72, 0.46, 0.18][i], h = i < 2 ? 0.23 : 0.29; g.put({ round: 0.003 }, e * 0.24, y, 0.205, fw, h, 0.016, 0x6b4029, G); g.disc(e * 0.24, y, 0.216, 0.07, 0.006, 0x1f1e1d); g.tube([[e * 0.24 - 0.04, y, 0.222], [e * 0.24 - 0.035, y - 0.04, 0.232], [e * 0.24 + 0.035, y - 0.04, 0.232], [e * 0.24 + 0.04, y, 0.222]], 0.004, 0x1f1e1d, { seg: 4 }); } for (const e of [-1, 1]) for (const y of [0.05, 0.83]) g(e * 0.47, y, 0.203, 0.07, 0.07, 0.008, 0x1f1e1d); g.solid(-0.5, 0.5, -0.2, 0.2, 0.87); T.vase(g, -0.26, 0.87, 0, k.salt + 2, { h: 0.24 }); T.bowl(g, 0.22, 0.87, 0, k.salt + 1, { empty: true }); break; }
  });
})(window.CBZ);

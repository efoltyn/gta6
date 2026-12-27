/* ============================================================
   city/venue_hotel.js: THE HALCYON, the grand hotel on Main Street.

   Outside: a rusticated limestone base under six storeys of brick with stone
   quoins, iron balconettes, a deep cornice, a slate mansard with dormers all
   round the roof, the name in lamps on the skyline and an iron and glass
   canopy over a red carpet.
   Inside: the lobby (a marble floor, columns, a chandelier, the desk with
   its key rack), the Long Bar behind it (a barman, a piano, a drink), and
   seven rooms on every floor above: a bed, a desk, a wardrobe, a television,
   a bathroom. Rent one at the desk and its bed is yours until noon
   (city/propuse.js asks a bed whose it is: `isMine`).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade || !CR.shell) return;
  const THREE = window.THREE, K = CR.kit, U = CR.upperKit, T = K.T, C = K.C, min = Math.min, max = Math.max, PI = Math.PI;
  const LIME = 0xd6ccb6, LIME2 = 0xc2b79f, BRICK = 0x9a5f4a, SLATE = 0x46525c, BRASS = 0xb8934a, INK = 0x23262c, WAL = 0x5a3c28, RED = 0x7a2430, NAVY = 0x22304a, CREAM = 0xf0e8d6;
  const RATE = 120, SUITE = 420, NOON = 0.25;
  const bd = function (P, B, F, px, a, v, y, w, h, da, dv) { return { px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }; };

  function lit() {
    return V.sheet("hotel-lit", 1024, 256, function (c) {
      c.fillStyle = "#1c1410"; c.fillRect(0, 0, 1024, 256); V.words(c, "THE HALCYON", 12, 6, 1000, 116, "#ffe2a6", "Georgia, serif");
      c.fillStyle = "#1c1410"; c.fillRect(0, 128, 128, 128); V.words(c, "H", 10, 134, 108, 116, "#ffe2a6", "Georgia, serif"); V.words(c, "THE LONG BAR", 140, 136, 420, 70, "#ffcf86", "Georgia, serif");
    }, { lit: true });
  }
  function plates() {
    return V.sheet("hotel-plates", 512, 512, function (c) {
      c.fillStyle = "#5a3c28"; c.fillRect(0, 0, 512, 512);
      for (let k = 0; k < 8; k++) for (let i = 0; i < 8; i++) { const x = i * 64, y = k * 32; c.fillStyle = "#b8934a"; c.fillRect(x + 1, y + 1, 62, 30); V.words(c, (k + 1) + "0" + (i + 1), x + 6, y + 3, 52, 27, "#2a1c10", "Georgia, serif"); }
      const pic = [["#cfd9dc", "#5b7f94", "#2f5a6e"], ["#e6d3b0", "#b8793f", "#6a4a2e"], ["#d9e0cf", "#7f9a6a", "#4a6a44"], ["#e9d9cf", "#c98a78", "#7a4048"]];
      for (let i = 0; i < 4; i++) { const x = i * 128; c.fillStyle = pic[i][0]; c.fillRect(x, 260, 128, 100); c.fillStyle = pic[i][1]; c.beginPath(); c.moveTo(x, 330); c.quadraticCurveTo(x + 40, 290 + i * 6, x + 70, 322); c.quadraticCurveTo(x + 100, 300, x + 128, 326); c.lineTo(x + 128, 360); c.lineTo(x, 360); c.fill(); c.fillStyle = pic[i][2]; c.fillRect(x, 344, 128, 16); c.beginPath(); c.arc(x + 88 - i * 14, 286, 9, 0, 7); c.fill(); }
      c.fillStyle = "#22304a"; c.fillRect(0, 366, 256, 60); V.words(c, "RECEPTION", 10, 370, 236, 52, "#e8c987", "Georgia, serif"); c.fillStyle = "#f0e8d6"; c.fillRect(260, 366, 250, 140); V.words(c, "Rooms from $120", 270, 372, 230, 34, "#5a3c28", "Georgia, serif"); V.words(c, "Suites $420", 270, 408, 230, 34, "#5a3c28", "Georgia, serif"); V.words(c, "Check out at noon", 270, 452, 230, 30, "#7a2430", "Georgia, serif", { weight: "italic" });
    });
  }

  CBZ.registerFacade("grandhotel", {
    label: "Grand Hotel", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "sash", ownDoor: true,
    build: function (ctx, F) {
      const FH = ctx.FH, top = ctx.rTop, ST = ctx.storeys | 0, S = 0.07, GL = F.glass(ctx, 0x2f3d46), base = FH; F.windowFrame(ctx, 0xe9e2d2);
      for (const f of F.faces(ctx)) {
        const door = f.s === ctx.doorSide, n = F.bayCount(f, 3.5, 3, 11), B = F.bays(f, n, 1.1), lines = F.bayLines(f, n, 1.1), ww = 1.36, holes = [], low = [];
        for (const b of B) {
          const mid = door && Math.abs(b.t) < 1.9; if (mid) low.push({ t0: -1.7, t1: 1.7, y0: 0, y1: 3.05 }); else low.push({ t0: b.t - 1.0, t1: b.t + 1.0, y0: door ? 0.6 : 0.95, y1: 3.0 });
          for (let k = 1; k < ST; k++) { const q = F.storey(ctx, k); holes.push({ t0: b.t - ww / 2, t1: b.t + ww / 2, y0: q.sill, y1: q.head, k: k, t: b.t }); }
        }
        // the base: courses of limestone with sunk joints, arched heads; the brick over it
        F.cladAround(ctx, f, 0, base, low, S, F.shade(LIME, 0.72)); const nc = 7, ch = base / nc; for (let i = 0; i < nc; i++) { const a = i * ch + 0.03, z = (i + 1) * ch - 0.03; F.cladAround(ctx, f, a, z, low.filter(function (h) { return h.y1 > a && h.y0 < z; }), 0.15, i % 2 ? LIME : 0xcdc3ac, { over: 0.15 }); }
        for (const h of low) { const t = (h.t0 + h.t1) / 2, w = h.t1 - h.t0; F.box(ctx, f, t, h.y1 + 0.24, w + 0.5, 0.46, 0.18, LIME); F.box(ctx, f, t, h.y1 + 0.3, 0.36, 0.62, 0.26, 0xe6ddc8); if (h.y0 > 0) { F.box(ctx, f, t, h.y0 - 0.09, w + 0.3, 0.18, 0.24, LIME); F.box(ctx, f, t, (h.y0 + h.y1) / 2, w, h.y1 - h.y0, 0.01, GL, -0.06); F.box(ctx, f, t, h.y1 - 0.62, w, 0.07, 0.03, 0x2c241c); } }
        F.box(ctx, f, 0, base + 0.02, f.span + 0.5, 0.34, 0.3, LIME); F.box(ctx, f, 0, base + 0.24, f.span + 0.4, 0.12, 0.22, 0xe6ddc8);
        F.cladAround(ctx, f, base, top, holes, S, BRICK);
        for (const h of holes) {
          const w = ww; F.surround(ctx, f, h.t0, h.t1, h.y0, h.y1, { w: 0.15, proj: 0.07, col: LIME, inset: S, headH: 0.16 }); F.box(ctx, f, h.t, h.y0 - 0.09, w + 0.5, 0.15, S + 0.2, LIME); F.box(ctx, f, h.t, h.y1 + 0.2, 0.26, 0.4, S + 0.16, 0xe6ddc8);
          if (h.k === 1) { F.box(ctx, f, h.t, h.y1 + 0.44, w + 0.8, 0.16, S + 0.32, LIME); for (const e of [-1, 1]) F.box(ctx, f, h.t + e * (w / 2 + 0.2), h.y1 + 0.24, 0.16, 0.3, S + 0.24, LIME); }
          // a balconette of iron on alternate floors
          if (h.k === 1 || h.k === 3 && f.s !== (ctx.doorSide ^ 1) || h.k === ST - 1 && door) {
            // a stone floor on two brackets, a rail round it, thin uprights: as wide as the window's stone surround
            const b0 = h.y0 - 0.06, bw = w + 0.9, D = 0.62, y1 = b0 + 0.92; F.box(ctx, f, h.t, b0, bw, 0.1, D, LIME2, S); F.box(ctx, f, h.t, b0 - 0.075, bw - 0.12, 0.05, D - 0.06, LIME, S);
            for (const e of [-1, 1]) { F.box(ctx, f, h.t + e * (bw / 2 - 0.3), b0 - 0.22, 0.14, 0.26, 0.34, LIME, S); for (const y of [b0 + 0.13, y1]) F.box(ctx, f, h.t + e * (bw / 2 - 0.05), y, 0.03, 0.035, D - 0.05, INK, S); for (const n of [0.2, 0.4]) F.box(ctx, f, h.t + e * (bw / 2 - 0.05), b0 + 0.5, 0.02, 0.78, 0.02, INK, S + n - 0.01); }
            F.box(ctx, f, h.t, y1 + 0.012, bw - 0.06, 0.045, 0.05, INK, S + D - 0.08); F.box(ctx, f, h.t, b0 + 0.13, bw - 0.08, 0.03, 0.025, INK, S + D - 0.068);
            for (let i = 0; i <= 10; i++) { const p = i % 10 === 0; F.box(ctx, f, h.t + (i / 10 - 0.5) * (bw - 0.1), b0 + 0.5, p ? 0.04 : 0.02, p ? 0.9 : 0.76, p ? 0.04 : 0.02, INK, S + D - (p ? 0.075 : 0.066)); } }
        }
        // stone string courses, the quoins, then the cornice on its brackets
        F.box(ctx, f, 0, (ST - 1) * FH + 0.06, f.span + 0.3, 0.26, S + 0.18, LIME); for (const e of [-1, 1]) for (let y = base + 0.5, i = 0; y < top - 0.9; y += 0.62, i++) F.box(ctx, f, e * (f.span / 2 - (i % 2 ? 0.28 : 0.42)), y, i % 2 ? 0.62 : 0.9, 0.56, S + 0.1, LIME);
        const m = Math.floor(f.span / 0.85); for (let i = 0; i < m; i++) F.box(ctx, f, -f.span / 2 + (i + 0.5) * f.span / m, top - 0.42, 0.24, 0.4, S + 0.5, LIME2); F.box(ctx, f, 0, top - 0.72, f.span + 0.2, 0.2, S + 0.14, LIME); F.box(ctx, f, 0, top - 0.12, f.span + 1.2, 0.22, S + 0.64, LIME); F.box(ctx, f, 0, top + 0.08, f.span + 1.4, 0.18, S + 0.76, 0xe6ddc8);
        void lines;
      }
      F.corners(ctx, top / 2, top - 0.3, 0.5, S + 0.02, LIME);
    },
  });

  /* ---- the plan. a along the front, v in from the door. */
  function make(b, kind, F) {
    const Q0 = CR.shell(b, "hotel shell"); if (!Q0) return null;
    const Q = Object.assign({}, Q0, { w0: F.wt, floors: [] });
    Q.cv = 11.6; Q.counter = { a: -2.6, v: Q.cv, len: 5.4, deep: 0.8 }; Q.clerk = { a: -2.0, v: Q.cv + 1.0 }; Q.bw = Q.cv + 2.0; return Q;
  }
  const evening = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 16 || h < 2; };
  function column(P, a, v, H) { P.box(a, v, 0, 0.72, 0.3, 0.72, 0x3a332c); P.cyl(a, v, 0.3, 0.5, H - 0.62, 0xd9d0bc, { seg: 16 }); P.box(a, v, H - 0.34, 0.66, 0.14, 0.66, BRASS); P.box(a, v, H - 0.2, 0.8, 0.2, 0.8, CREAM); P.solid(a - 0.32, v - 0.32, a + 0.32, v + 0.32, 0, H); }
  function chandelier(P, a, v, y, r) { P.cyl(a, v, y, 0.03, P.H - y, BRASS, { seg: 6 }); P.cyl(a, v, P.H - 0.06, 0.5, 0.06, CREAM, { seg: 16 }); P.cyl(a, v, y - 0.06, 0.22, 0.2, BRASS, { seg: 12 }); const n = 8; for (let i = 0; i < n; i++) { const t = i * 2 * PI / n, c = Math.cos(t), s = Math.sin(t); P.beam(a, v, y, a + c * r, v + s * r, y - 0.02, 0.025, 0.025, BRASS); P.cyl(a + c * r, v + s * r, y, 0.05, 0.1, CREAM, { seg: 6 }); P.cyl(a + c * r, v + s * r, y + 0.1, 0.07, 0.1, 0xffe9bc, { seg: 6, glow: true }); P.cyl(a + c * r, v + s * r, y - 0.2, 0.05, 0.16, 0xe6eef2, { seg: 5, glass: true }); } P.cyl(a, v, y - 0.34, 0.14, 0.26, 0xe6eef2, { seg: 8, glass: true }); }
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, H = P.H, cR = Q.colR, cv = Q.cv, bw = Q.bw, SH = plates(), LS = lit(), wd = [], W = { h: H, tint: 0xe9dfc8, mat: "set" }, SET = { mat: "set" };
    // ---- the floor: marble laid in two tones, a border, the carpet up to the desk
    P.plane(-Ti, w0, Ti, bw, "tile", 0xe9e2d4); for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) P.box(-Ti + 1.4 + (i + 0.5) * (2 * Ti - 2.8) / 9, w0 + 0.9 + (j + 0.5) * (bw - w0 - 2.0) / 4, 0.001, 0.9, 0.006, 0.9, 0x4a4440); P.box(0, (w0 + cv) / 2 - 0.4, 0.004, 2.2, 0.012, cv - w0 - 2.0, RED); for (const e of [-1.0, 1.0]) P.box(e, (w0 + cv) / 2 - 0.4, 0.012, 0.06, 0.008, cv - w0 - 2.0, BRASS);
    P.ceiling(-Ti, w0, Ti, Bi, 0xf4eddc); for (const v of [w0 + 0.12, bw - 0.12]) P.box(0, v, H - 0.24, 2 * Ti, 0.22, 0.2, CREAM); for (const e of [-1, 1]) P.box(e * (Ti - 0.1), (w0 + bw) / 2, H - 0.24, 0.2, 0.22, bw - w0, CREAM);
    // panelling round the lobby
    const panel = function (L, len) { L.box(0, 0.02, 0.1, len, 1.0, 0.03, WAL); L.box(0, 0.03, 1.1, len, 0.06, 0.05, BRASS); const n = max(1, Math.round(len / 1.0)); for (let i = 0; i < n; i++) L.box(-len / 2 + (i + 0.5) * len / n, 0.04, 0.24, len / n - 0.24, 0.72, 0.015, 0x6a4830); }; const lo = Q.L;
    for (const e of [-1, 1]) { const has = lo && Q.liftSide === e, v1 = has ? lo.v0 - 0.3 : bw - 0.1; panel(P.at(e * Ti, (w0 + v1) / 2, -e, 0), v1 - w0 - 0.2); }
    for (const e of [-1, 1]) for (const v of [3.4, 9.0]) column(P, e * 4.4, v, H); chandelier(P, 0, 5.6, H - 1.0, 0.8); P.light(0, 5.6, { kind: "none", y: B.fy + H - 0.8, r: 9, i: 0.85, color: 0xffdca4 }); for (const e of [-1, 1]) for (const v of [3.4, 9.4]) P.light(e * 8.4, v, { kind: "dome", r: 6, i: 0.55, color: 0xffe2b4 });
    // ---- the desk: a long walnut front with a marble top, lamps, the bell, the key rack behind
    { const L = P.at(Q.counter.a, cv, 0, -1), len = 5.4; L.box(0, 0, 0, len, 1.06, 0.6, WAL); for (let i = 0; i < 6; i++) L.box(-len / 2 + (i + 0.5) * len / 6, 0.31, 0.18, len / 6 - 0.16, 0.74, 0.02, 0x6a4830); L.box(0, 0.02, 1.06, len + 0.16, 0.06, 0.8, 0xe9e2d4); L.box(0, 0.33, 0.08, len, 0.06, 0.02, BRASS); L.solid(-len / 2, -0.32, len / 2, 0.36, 0, 1.14); for (const e of [-1, 1]) { L.cyl(e * 2.2, 0, 1.12, 0.2, 0.03, BRASS, { seg: 12 }); L.cyl(e * 2.2, 0, 1.15, 0.03, 0.3, BRASS, { seg: 6 }); L.cyl(e * 2.2, 0, 1.45, 0.3, 0.2, 0xffe6b4, { seg: 12, glow: true }); } L.cyl(0.2, 0.2, 1.12, 0.1, 0.05, BRASS, { seg: 12 }); L.box(-0.9, -0.12, 1.12, 0.36, 0.1, 0.32, INK); L.box(-0.9, -0.16, 1.24, 0.34, 0.24, 0.04, INK); L.box(1.0, 0.04, 1.12, 0.5, 0.02, 0.34, CREAM);
      if (CBZ.cityRegisterPoint) { const A = L.a(-0.9, -0.1), v = L.v(-0.9, -0.1), v1 = L.v(-0.9, -1.1); CBZ.cityRegisterPoint(B.ox + F.X(A, v), B.fy + 1.18, B.oz + F.Z(A, v), F.X(A, v1) - F.X(A, v), F.Z(A, v1) - F.Z(A, v), { width: 0.36, height: 0.1, depth: 0.32 }); }
      const R = P.at(Q.counter.a, bw - T / 2, 0, -1); R.box(0, 0.06, 0.9, 5.0, 1.5, 0.12, WAL, SET); for (let i = 0; i < 7; i++) for (let k = 0; k < 6; k++) { const x = -2.16 + i * 0.72, y = 0.98 + k * 0.235; R.box(x, 0.125, y, 0.62, 0.19, 0.012, 0x2e2018, SET); if ((i * 5 + k * 3) % 4) { R.box(x - 0.14, 0.14, y + 0.03, 0.05, 0.11, 0.02, BRASS, SET); } if ((i + k * 3) % 5 === 1) R.box(x + 0.14, 0.14, y + 0.01, 0.18, 0.12, 0.015, CREAM, SET); } R.box(0, 0.24, 0, 5.0, 0.86, 0.44, WAL, SET); R.box(0, 0.24, 0.86, 5.04, 0.04, 0.48, 0xe9e2d4, SET); R.solid(-2.5, 0, 2.5, 0.46, 0, 0.9);
      if (SH) wd.push(bd(P, B, F, [0, 366, 256, 60], Q.counter.a, bw - T / 2 - 0.02, 2.72, 2.4, 0.5, 0, -1), bd(P, B, F, [260, 366, 250, 140], Q.counter.a + 3.2, bw - T / 2 - 0.02, 1.7, 0.6, 0.34, 0, -1)); }
    // ---- sitting: two groups of sofas on rugs, palms, a round table with flowers in the way in
    for (const e of [-1, 1]) { const a = e * 8.4, v = 5.4; P.box(a, v, 0.002, 4.6, 0.014, 3.8, e < 0 ? NAVY : RED); P.box(a, v, 0.004, 4.2, 0.016, 3.4, e < 0 ? 0x2c3d5c : 0x8a3040); P.furn("sofa", a, v - 1.5, 0, 1, { len: 2.4, tone: "exec" }); P.furn("sofa", a, v + 1.5, 0, -1, { len: 2.4, tone: "exec" }); P.furn("coffee", a, v, 0, 1, { len: 1.2, deep: 0.7 }); P.furn("armchair", a + e * 1.9, v, -e, 0, { tone: "exec" }); P.furn("planter", e * (Ti - 0.7), w0 + 0.8, 0, 1, { kind: "palm", s: 1.1 }); }
    P.cyl(0, 3.0, 0, 0.5, 0.05, WAL, { seg: 16 }); P.cyl(0, 3.0, 0.05, 0.14, 0.7, WAL, { seg: 10 }); P.cyl(0, 3.0, 0.75, 1.1, 0.05, WAL, { seg: 24 }); P.solid(-0.5, 2.5, 0.5, 3.5, 0, 0.8); P.cyl(0, 3.0, 0.8, 0.2, 0.3, 0x3a6a7a, { seg: 12 }); { const L = []; const s = 7; for (let i = 0; i < 26; i++) { const t = i * 2.4, r = 0.08 + (i % 4) * 0.08, y = 1.26 + (i % 5) * 0.09 - r * 0.3; V.orb(L, [0xf2f0ea, 0xe6a0b0, 0xb23a4a, 0xf2f0ea][i % 4], F.X(Math.cos(t) * r, 3.0 + Math.sin(t) * r), B.fy + y, F.Z(Math.cos(t) * r, 3.0 + Math.sin(t) * r), 0.06, 0.05, 0.06, s); } for (let i = 0; i < 10; i++) { const t = i * 0.63, x = Math.cos(t) * 0.3, z = Math.sin(t) * 0.3; V.limb(L, 0x4a6a3a, [F.X(0, 3), B.fy + 1.05, F.Z(0, 3)], 0.012, [F.X(x, 3 + z), B.fy + 1.36, F.Z(x, 3 + z)], 0.03, 4); } B.own(V.boxes(null, L, { name: "hotel-flowers", shadow: false })); }
    // ---- the wall behind the desk; the way to the bar on its left, the stair's hall on its right
    const barA = -8.4; P.wallA(bw, -Ti, cR, [{ c: barA, w: 2.6, h: 2.7 }], W); for (const e of [-1, 1]) P.box(barA + e * 1.4, bw, 0, 0.22, 2.82, T + 0.12, WAL); P.box(barA, bw, 2.7, 3.04, 0.26, T + 0.12, WAL); if (LS) { P.box(barA, bw - T / 2 - 0.05, 2.98, 2.2, 0.38, 0.06, WAL); }
    P.wallV(cR, bw, Bi, null, { h: H, tint: 0xe9dfc8 }); P.plane(cR + T / 2, bw, Ti, Q.S.v0, "tile", 0xe9e2d4);
    // ---- the Long Bar: a mahogany bar down the back wall, stools, booths, a piano
    const v0 = bw + T / 2, vb = Bi - 1.9, bl = min(9.6, cR + Ti - 3.2), ba = -Ti + 1.6 + bl / 2; P.plane(-Ti, v0, cR - T / 2, Bi, "wood", 0x6a4630); panel(P.at(-Ti, (v0 + Bi) / 2, 1, 0), Bi - v0); panel(P.at(cR - T / 2, (v0 + Bi) / 2, -1, 0), Bi - v0);
    { const L = P.at(ba, vb, 0, -1), h = bl / 2; L.box(0, 0, 0, bl, 1.06, 0.56, 0x4a2c1e); for (let i = 0; i < 10; i++) L.box(-h + (i + 0.5) * bl / 10, 0.29, 0.2, bl / 10 - 0.14, 0.72, 0.02, 0x613b28); L.box(0, 0.04, 1.06, bl + 0.12, 0.06, 0.8, 0x3a2218); L.box(0, 0.44, 1.0, bl + 0.12, 0.08, 0.05, BRASS); L.hcylR(0, 0.48, 0.18, bl, 0.05, BRASS); L.solid(-h, -0.3, h, 0.44, 0, 1.12); for (let i = 0; i < 3; i++) { L.cyl(-2 + i * 2, 0, 1.12, 0.1, 0.34, BRASS, { seg: 8 }); for (const e of [-0.12, 0, 0.12]) L.box(-2 + i * 2 + e, 0.05, 1.38, 0.03, 0.14, 0.05, INK); } for (let i = 0; i < 5; i++) { L.cyl(-3.4 + i * 1.6, 0.2, 1.12, 0.07, 0.12, i % 2 ? 0xc98a2a : 0xdfeaf0, { seg: 8 }); }
      const R = P.at(ba, Bi - 0.02, 0, -1); R.box(0, 0.2, 0, bl, 0.9, 0.4, 0x4a2c1e); R.box(0, 0.2, 0.9, bl + 0.04, 0.04, 0.44, 0x3a2218); R.box(0, 0.03, 0.94, bl, 1.9, 0.05, 0x7f96a0); for (let i = 0; i <= 4; i++) R.box(-h + i * bl / 4, 0.12, 0.94, 0.14, 1.96, 0.2, 0x4a2c1e); R.box(0, 0.14, 2.84, bl + 0.2, 0.18, 0.28, 0x4a2c1e); for (const y of [1.3, 1.72, 2.14]) { R.box(0, 0.14, y, bl - 0.1, 0.03, 0.2, 0x613b28); for (let i = 0; i < 44; i++) { const x = -h + 0.24 + i * (bl - 0.48) / 43; if ((i * 7 + ((y * 10) | 0)) % 9) { const hh = 0.2 + ((i * 3) % 4) * 0.03, cc = [0x7a3a1a, 0x2a4a30, 0xc9a24a, 0xdfeaf0, 0x5a1a20, 0x23262c][(i * 5 + ((y * 10) | 0)) % 6]; R.cyl(x, 0.15, y + 0.03, 0.07, hh, cc, { seg: 7 }); R.cyl(x, 0.15, y + 0.03 + hh, 0.03, 0.08, cc, { seg: 5 }); } } } R.box(0, 0.05, 2.72, bl - 0.6, 0.03, 0.03, 0xffdf9e, { glow: true }); R.solid(-h, 0, h, 0.4, 0, 0.94); }
    for (let i = 0; i < 8; i++) P.furn("stool", ba - bl / 2 + 0.7 + i * (bl - 1.4) / 7, vb - 1.0, 0, 1, {}); P.light(ba - 2.4, vb - 0.5, { kind: "none", y: B.fy + 2.6, r: 6, i: 0.6, color: 0xffc27a }); P.light(ba + 2.4, vb - 0.5, { kind: "none", y: B.fy + 2.6, r: 6, i: 0.6, color: 0xffc27a }); for (let i = 0; i < 5; i++) { const a = ba - bl / 2 + 1 + i * (bl - 2) / 4; P.cyl(a, vb, 2.3, 0.24, 0.2, 0xffd58e, { seg: 12, glow: true }); P.cyl(a, vb, 2.5, 0.28, 0.05, BRASS, { seg: 12 }); P.box(a, vb, 2.55, 0.015, H - 2.55, 0.015, INK); }
    // booths along the lobby wall, tables down the middle (what backs onto a partition is not pulled toward the eye: its edges would show through it)
    for (const a of [-5.6, -2.6, 0.4, 3.4]) { if (a + 1.2 > cR) continue; const L = P.at(a, v0 + 0.02, 0, 1); L.box(0, 0.12, 0, 2.6, 1.15, 0.2, 0x5a1f28, SET); L.box(0, 0.46, 0, 2.6, 0.44, 0.56, 0x6a2630, SET); for (const e of [-1.36, 1.36]) L.box(e, 0.42, 0, 0.12, 1.2, 0.8, 0x4a2c1e, SET); L.solid(-1.4, 0, 1.4, 0.74, 0, 0.46); for (const e of [-0.6, 0.6]) L.seat(e, 0.5, 0, 1, "bench", 0.46); L.cyl(0, 1.3, 0, 0.5, 0.04, INK, { seg: 14 }); L.cyl(0, 1.3, 0.04, 0.08, 0.68, INK, { seg: 8 }); L.cyl(0, 1.3, 0.72, 0.86, 0.04, 0x3a2218, { seg: 18 }); L.solid(-0.35, 0.95, 0.35, 1.65, 0, 0.76); L.cyl(0, 1.3, 0.76, 0.09, 0.1, 0xffcf86, { seg: 8, glow: true }); L.cyl(0.2, 1.15, 0.76, 0.07, 0.11, 0xc98a2a, { seg: 8 }); }
    { const pv = (v0 + vb) / 2 + 0.7, L = P.at(cR - 2.0, pv, -1, 0); for (const q of [[-0.6, -0.5], [0.6, -0.5], [0, 0.7]]) L.cyl(q[0], q[1], 0, 0.09, 0.62, 0x14161a, { seg: 8 }); L.box(0, -0.25, 0.62, 1.44, 0.3, 0.95, 0x14161a); L.box(-0.18, 0.5, 0.62, 1.08, 0.3, 0.6, 0x14161a); L.box(0, -0.86, 0.6, 1.44, 0.12, 0.3, 0x14161a); L.box(0, -0.88, 0.72, 1.24, 0.02, 0.16, CREAM); for (let i = 0; i < 24; i++) if (i % 7 !== 2 && i % 7 !== 6) L.box(-0.6 + i * 0.052, -0.84, 0.735, 0.02, 0.015, 0.09, 0x14161a); L.beam(-0.72, 0.1, 0.94, 0.3, 0.1, 1.6, 0.03, 1.3, 0x14161a); L.solid(-0.74, -1.0, 0.74, 0.8, 0, 0.96); L.box(0, -1.45, 0.44, 0.8, 0.07, 0.36, 0x3a2218); for (const e of [-0.34, 0.34]) L.box(e, -1.45, 0, 0.05, 0.44, 0.3, 0x14161a); L.seat(0, -1.45, 0, 1, "bench", 0.5); if (B.person) { const x = L.a(0, -1.45), v = L.v(0, -1.45), X = F.X(x, v), Z = F.Z(x, v), f = P.yaw(-1, 0); B.person({ x: X, z: Z, face: f, job: "musician", when: evening, seat: CBZ.propRegisterSeat ? CBZ.propRegisterSeat(B.ox + X, B.fy, B.oz + Z, f, "bench", null, { cushion: 0.5, floorBelow: 0 }) : null }); } }
    // the lobby's trolley and the hall to the stair
    { const L = P.at(cR + 0.9, 10.2, 0, 1); L.box(0, 0, 0.12, 1.1, 0.06, 0.6, BRASS); for (const e of [-1, 1]) for (const f of [-1, 1]) { L.cyl(e * 0.5, f * 0.26, 0, 0.1, 0.12, INK, { seg: 8 }); L.cyl(e * 0.5, f * 0.26, 0.18, 0.035, 1.5, BRASS, { seg: 8 }); } for (const f of [-1, 1]) L.hcylR(0, f * 0.26, 1.68, 1.0, 0.035, BRASS); for (const e of [-0.5, 0.5]) L.hcylF(e, 0, 1.68, 0.52, 0.035, BRASS); L.box(-0.2, 0, 0.18, 0.5, 0.36, 0.3, 0x6a3a24); L.box(0.24, 0, 0.18, 0.3, 0.55, 0.36, NAVY); L.box(-0.16, 0, 0.54, 0.44, 0.24, 0.28, 0x8a6a3a); L.solid(-0.56, -0.32, 0.56, 0.32, 0, 1.0); }
    if (SH) B.own(V.boards(null, SH, wd, "hotel-boards")); if (LS) B.own(V.boards(null, LS, [bd(P, B, F, [140, 136, 420, 70], barA, bw - T / 2 - 0.09, 3.17, 2.0, 0.33, 0, -1)], "hotel-bar-sign"));
    if (B.person) {
      B.person({ x: F.X(ba - 1.2, vb + 0.75), z: F.Z(ba - 1.2, vb + 0.75), face: P.yaw(0, -1), job: "bartender", when: evening, opts: { outfit: INK } }); B.person({ x: F.X(cR + 0.9, 8.8), z: F.Z(cR + 0.9, 8.8), face: P.yaw(-1, -0.4), job: "porter", when: "day", opts: { outfit: RED } }); B.person({ x: F.X(Q.counter.a - 1.4, cv + 1.0), z: F.Z(Q.counter.a - 1.4, cv + 1.0), face: P.yaw(0, -1), job: "clerk", when: "day", opts: { outfit: NAVY } });
      const sit = function (a, v, da, dv, when) { const x = F.X(a, v), z = F.Z(a, v), f = P.yaw(da, dv); B.person({ x: x, z: z, face: f, job: "visitor", when: when, seat: CBZ.propRegisterSeat ? CBZ.propRegisterSeat(B.ox + x, B.fy, B.oz + z, f, "bench", null, { cushion: 0.46, floorBelow: 0 }) : null }); }; sit(-6.2, v0 + 0.52, 0, 1, evening); sit(1.0, v0 + 0.52, 0, 1, evening); B.person({ x: F.X(-1.4, cv - 1.3), z: F.Z(-1.4, cv - 1.3), face: P.yaw(0, 1), job: "visitor", when: "day" });
    }
    BAR = { x: B.ox + F.X(ba, vb - 0.9), z: B.oz + F.Z(ba, vb - 0.9), y: B.fy, h: bl / 2, along: F.along, live: function () { return !!(B.b && B.b.group && B.b.group.parent); } };
  }
  let BAR = null;
  V.zone({ id: "zone-hotelbar", kind: "hotelbar", label: "", prio: 11, near: 2.4,
    find: function (px, pz, py) { if (!BAR || Math.abs(py - BAR.y) > 1.6 || !BAR.live() || !evening()) return null; const dx = px - BAR.x, dz = pz - BAR.z, u = BAR.along ? dz : dx, n = BAR.along ? dx : dz; return Math.abs(u) < BAR.h && Math.abs(n) < 1.1 ? { x: px, z: pz, y: BAR.y + 1.1, pos: { x: px, y: BAR.y + 1.1, z: pz } } : null; },
    options: [{ id: "hotelbar-drink", slot: "e", label: function () { return "Whisky $14"; }, onSelect: function () { if (!CBZ.city.spend(14)) return; if (CBZ.sfx) CBZ.sfx("glass"); const g = CBZ.game, P = CBZ.player; g.hunger = min(100, (g.hunger || 0) + 4); if (P.hp != null && P.maxHp) P.hp = min(P.maxHp, P.hp + 4); if (CBZ.cityDrink) CBZ.cityDrink(1.4); } }] });

  /* ---- A FLOOR OF ROOMS: four on the street, three behind, a corridor between. */
  // four rooms on the street, three behind. A party wall meets the front between two windows, never in the middle of one:
  // Q.cuts, taken off the shell's own panes the first time a floor is fitted out
  function rooms(Q) {
    const ln = U.lines(Q), Ti = Q.Ti, L = [], C = Q.cuts || [], add = function (n, i0, lo, hi, wall, dir, deep, c) { for (let i = 0; i < n; i++) L.push({ i: i0 + i, a0: i ? (c ? c[i - 1] : lo + i * (hi - lo) / n) : lo, a1: i < n - 1 ? (c ? c[i] : lo + (i + 1) * (hi - lo) / n) : hi, wall: wall, dir: dir, deep: deep }); };
    add(4, 0, -Ti, Ti, ln.c0, -1, ln.c0 - ln.w0, C[0]); add(3, 4, -Ti, Q.colR, ln.c1, 1, min(Q.Bi - ln.c1, 13), C[1]);
    return { ln: ln, list: L };
  }
  function between(Q, wins) {
    const F = Q.F, at = wins.map(function (w) { return { a: F.s * (w.x * F.tx + w.z * F.tz), v: w.x * F.inx + w.z * F.inz + F.halfIn }; }), cut = function (n, lo, hi, near) {
      const A = at.filter(function (q) { return near(q.v) && Math.abs(q.a) < Q.Ti - 0.3; }).map(function (q) { return q.a; }).sort(function (x, y) { return x - y; }), mid = [], out = [];
      for (let i = 1; i < A.length; i++) if (A[i] - A[i - 1] > 1) mid.push((A[i] + A[i - 1]) / 2);
      for (let i = 1, from = lo; i < n; i++) { const want = lo + i * (hi - lo) / n, ok = mid.filter(function (m) { return m > from + 3.9 && m < hi - 3.9 * (n - i); }).sort(function (x, y) { return Math.abs(x - want) - Math.abs(y - want); }); from = ok.length ? ok[0] : max(want, from + 3.9); out.push(from); }
      return out;
    };
    return [cut(4, -Q.Ti, Q.Ti, function (v) { return v < 1; }), cut(3, -Q.Ti, Q.colR, function (v) { return v > Q.Bi - 0.6; })];
  }
  function buildFloor(P, Q, B) {
    const info = B.info || {}, k = info.floor | 0, n = info.floors | 0, F = Q.F, Ti = Q.Ti, Bi = Q.Bi, cR = Q.colR, R = rooms((Q.cuts = Q.cuts || between(Q, B.windows()), Q)), c0 = R.ln.c0, c1 = R.ln.c1, SH = plates(), wd = [], top = k === n - 1;
    const W = { tint: 0xe9dfc8 }, leaf = function (d) { return { hinge: 1, side: d, color: 0x5a3c28 }; };
    P.plane(-Ti, c0, Ti, c1, "carpet", RED); P.plane(cR + T / 2, c1, Ti, Q.S.v0, "carpet", RED); P.box(0, (c0 + c1) / 2, 0.003, 2 * Ti - 0.6, 0.01, 0.1, 0xa8803a); plaster(P, B, F, -Ti, c0, Ti, c1); plaster(P, B, F, cR, c1, Ti, Q.S.v0); for (let a = -9; a <= 9.1; a += 6) P.light(a, (c0 + c1) / 2, { kind: "dome", r: 5, i: 0.5, color: 0xffdca4 });
    const door = function (q) { return q.a1 - 0.95; };
    P.wallA(c0, -Ti, Ti, R.list.filter(function (q) { return q.dir < 0; }).map(function (q) { return { c: door(q), w: 0.95, leaf: leaf(-1) }; }), W); P.wallA(c1, -Ti, cR, R.list.filter(function (q) { return q.dir > 0; }).map(function (q) { return { c: door(q), w: 0.95, leaf: leaf(1) }; }), W); P.wallV(cR, c1, Bi, null, W);
    const lf = Q.L, liftIn = function (a, v) { return lf && a > lf.a0 - 0.6 && a < lf.a1 + 0.6 && v > lf.v0 - 0.6 && v < lf.v1 + 0.6; };
    for (const q of R.list) { const vo = q.wall + q.dir * q.deep; if (q.i % 4 !== 0 || q.dir > 0 && q.i !== 4) { P.wallV(q.a0, min(q.wall, vo), max(q.wall, vo), null, W); } room(P, Q, B, q, k, top, door(q), liftIn); const dv = -q.dir, a = door(q) - 0.72; P.box(a, q.wall + dv * (T / 2 + 0.012), 1.44, 0.3, 0.17, 0.016, WAL); if (SH) wd.push(bd(P, B, F, [(q.i % 8) * 64, ((k - 1) % 8) * 32, 64, 32], a, q.wall + dv * (T / 2 + 0.028), 1.525, 0.25, 0.125, 0, dv)); }
    for (const e of [-1, 1]) if (!(lf && Q.liftSide === e)) { P.furn("credenza", e * (Ti - 0.3), (c0 + c1) / 2, -e, 0, { len: 1.3 }); P.cyl(e * (Ti - 0.3), (c0 + c1) / 2, 0.86, 0.16, 0.26, 0x3a6a7a, { seg: 10 }); }
    if (SH) { R.list.forEach(function (q) { const v = q.wall + q.dir * (q.bf + T / 2), px = [((q.i + k) % 4) * 128, 260, 128, 100], a = q.a0 + T / 2 + 0.05; P.box(a - 0.02, v, 1.47, 0.03, 0.78, 0.98, BRASS); wd.push(bd(P, B, F, px, a + 0.005, v, 1.84, 0.9, 0.7, 1, 0)); }); B.own(V.boards(null, SH, wd, "hotel-numbers")); }
    if (B.person && k % 2 === 1) { B.person({ x: F.X(-3, (c0 + c1) / 2 + 0.5), z: F.Z(-3, (c0 + c1) / 2 + 0.5), face: P.yaw(1, 0), job: "cleaner", when: "day" }); } { const a = -1.9, v = c1 - 0.45; P.box(a, v, 0.12, 1.1, 0.72, 0.5, 0x8a9097); P.box(a, v, 0.84, 1.14, 0.04, 0.54, CREAM); for (let i = 0; i < 3; i++) P.box(a - 0.34 + i * 0.32, v, 0.88, 0.28, 0.18, 0.36, i === 1 ? 0xbfd6dc : 0xf6f6f2); P.box(a + 0.72, v, 0.1, 0.3, 0.8, 0.44, NAVY); P.solid(a - 0.56, v - 0.26, a + 0.88, v + 0.26, 0, 0.9); }
  }
  // how far in from its corridor wall a room's bed stands
  const BATH = 2.3, bedAt = function (deep) { return BATH + 0.4 + min(2.2, (deep - BATH) * 0.4); };
  // a plastered ceiling
  const plaster = function (P, B, F, a0, v0, a1, v1) { B.plane(F.X(a0, v0), F.Z(a0, v0), F.X(a1, v1), F.Z(a1, v1), B.ceil - 0.012, "plaster", 0xf6f1e4, { cell: 1.2, down: true }); };
  /* one room, in its own frame: r across (0 its middle), f from the corridor wall to the window */
  function room(P, Q, B, q, k, suite, doorA, liftIn) {
    const F = Q.F, FP = CBZ.fitoutProps, W = q.a1 - q.a0 - T, ac = (q.a0 + q.a1) / 2, D = q.deep - T / 2, L = P.at(ac, q.wall + q.dir * T / 2, 0, q.dir), dr = L.v(0, 0) != null ? (q.dir > 0 ? doorA - ac : ac - doorA) : 0, h = W / 2, sd = dr > 0 ? 1 : -1, by = -sd;
    const tone = suite ? NAVY : [0x3a5a5a, 0x6a4a34, 0x4a5a3a][(q.i + k) % 3], seat = suite ? 0xb9a27a : [0xb98a54, 0x6d8078, 0xa8785a][(q.i + k) % 3], seed = q.i * 7 + k * 3;
    const v0 = min(q.wall, q.wall + q.dir * q.deep), v1 = max(q.wall, q.wall + q.dir * q.deep);
    P.plane(q.a0 + T / 2, v0, q.a1 - T / 2, v1, "rug", suite ? 0x7c8aa4 : [0x93a09a, 0xb59c80, 0x9c9c7c][(q.i + k) % 3], { cell: 1.2 }); plaster(P, B, F, q.a0, v0, q.a1, v1);
    // a pen at (r, f) looking (dr, df), and where a spot in the room falls along it
    const pen = function (r, f, dr, df) { const a = L.a(r, f), v = L.v(r, f); return FP.pen(B, F.X(a, v), F.Z(a, v), P.yaw(L.a(r + dr, f + df) - a, L.v(r + dr, f + df) - v)); };
    const along = function (g, x, z) { const o = g.P(0, 0), e = g.P(1, 0); return (x - o.x) * (e.x - o.x) + (z - o.z) * (e.z - o.z); }, spot = function (g, r, f) { return along(g, F.X(L.a(r, f), L.v(r, f)), F.Z(L.a(r, f), L.v(r, f))); };
    // where the panes come in an end room's long wall (r = its side), and the place along it nearest f where a thing 2 * half wide hides none
    const panes = function (r) { const g = pen(r, 0, r > 0 ? -1 : 1, 0), o = spot(g, r, 1) > 0 ? 1 : -1; return (B.windows() || []).map(function (w) { const x = along(g, w.x, w.z), p = g.P(x, 0); return Math.hypot(p.x - w.x, p.z - w.z) < 0.7 && x * o > 0.2 && x * o < D ? { f: x * o, x: x, w: w, g: g } : null; }).filter(Boolean); };
    const clear = function (L, f, half, lo, hi) { for (let i = 0; i < 44; i++) { const x = f + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.1; if (x >= lo && x <= hi && !L.some(function (q) { return Math.abs(q.f - x) < q.w.hw + half; })) return x; } return null; };
// a brass stick with a drum of cream linen, lit
    const lamp = function (r, f, y) { B.whole(function () { L.cyl(r, f, y, 0.15, 0.018, BRASS, { seg: 12 }); L.cyl(r, f, y + 0.018, 0.028, 0.26, BRASS, { seg: 6 }); L.cyl(r, f, y + 0.07, 0.05, 0.03, BRASS, { seg: 8 }); L.cyl(r, f, y + 0.25, 0.27, 0.2, 0xffe6bc, { seg: 14, glow: true }); }); L.light(r, f, { kind: "none", y: B.fy + y + 0.4, r: 2.4, i: 0.42, color: 0xffdca8 }); };
    // THE BATHROOM beside the door: tiled to over a man's head, the bath along the outer side with its tap by the corridor
    const bd0 = BATH, bw = min(2.5, W - 1.7), br = by * (h - bw / 2), be = by * (h - bw), wallR = function (f, r0, r1, gaps) { const a = L.a(r0, 0), b = L.a(r1, 0); P.wallA(L.v(0, f), min(a, b), max(a, b), gaps, { tint: 0xe9dfc8 }); };
    wallR(bd0 + T / 2, be, by * h, null); { const a = L.a(be, 0), va = L.v(0, 0), vb = L.v(0, bd0 + T / 2); P.wallV(a, min(va, vb), max(va, vb), [{ c: L.v(0, 1.35), w: 0.8, leaf: { hinge: -q.dir, side: (L.a(br, 0) > a ? 1 : -1), color: 0xe9e2d2 } }], { tint: 0xe9dfc8 }); }
    { const a0 = L.a(be - by * -T / 2, 0), a1 = L.a(by * h, 0), va = L.v(0, 0), vb = L.v(0, bd0), TL = { mat: "tile" }, th = 0.012, hi = 2.1, cap = 0x2f4a4a;
      P.box((a0 + a1) / 2, (va + vb) / 2, 0.004, Math.abs(a1 - a0), 0.012, Math.abs(vb - va), 0xdfe4e2, TL);
      const rm = (be + by * T / 2 + by * h) / 2, rw = Math.abs(by * h - be) - T / 2;
      L.box(rm, th / 2, 0.016, rw, hi, th, 0xf2f4ef, TL); L.box(rm, bd0 - th / 2, 0.016, rw, hi, th, 0xf2f4ef, TL); L.box(by * (h - th / 2), bd0 / 2, 0.016, th, hi, bd0 - 2 * th, 0xf2f4ef, TL);
      L.box(rm, 0.01, hi + 0.016, rw, 0.03, 0.02, cap); L.box(rm, bd0 - 0.01, hi + 0.016, rw, 0.03, 0.02, cap); L.box(by * (h - 0.01), bd0 / 2, hi + 0.016, 0.02, 0.03, bd0 - 0.04, cap);
      const g = pen(by * (h - th), 0.9, sd, 0), e = spot(g, 0, 0) > 0 ? 1 : -1; FP.tub(g, 0, 1.76, 0.76, { tap: e, metal: 0xc9ccd0, shower: true, wall: 0.03, screen: true });
      const s = pen(be + sd * -1 * 0.62, th, 0, 1), up = 1.55; FP.basin(s, 0, 0.68, "rich", { kind: "pedestal", seed: seed }); FP.mirror(s, 0, up, 0.72, 0.9, { frame: "gilt", z: 0.004 }); FP.barLight(s, 0, up + 0.56, 0.5, BRASS);
      const w = pen(by * (h - 1.35), bd0 - th, 0, -1); { const o = w.P(0, 0); FP.wc(B, o.x, o.z, w.yaw, {}); w.solid(-0.2, 0.2, 0, 0.66, 0.42); } FP.paper(w, spot(w, by * (h - 0.98), bd0), 0.7); FP.towelRail(w, 0, 1.5, 0.5, 0xf4f1e8);
      const mp = L.at(by * (h - 1.12), 0.95, 0, 1); mp.box(0, 0, 0.016, 0.5, 0.014, 0.75, 0xe6ddc8, { mat: "uph" });
      L.light(br, 1.1, { kind: "dome", r: 3, i: 0.6, color: 0xfff4e0 }); }
    // THE BED against that side wall, its padded head behind it, a table with a lamp each side, a telephone on one
    const bw0 = panes(by * h), bw1 = bedAt(D + T / 2) - T / 2, bf = q.bf = clear(bw0, bw1, 0.98, bd0 + 1.4, D - 1.4) || bw1, bx = by * (h - 1.12), wide = suite ? 2.0 : 1.7, G = { mat: "veneer" };
    if (!liftIn(L.a(bx, bf), L.v(bx, bf))) {
      const n = 5, pw = (wide + 0.5) / n; for (let i = 0; i < n; i++) L.box(by * (h - 0.045), bf - (wide + 0.5) / 2 + (i + 0.5) * pw, 0.3, 0.09, 1.1, pw - 0.008, tone, { mat: "uph", round: 0.02 }); L.box(by * (h - 0.05), bf, 1.4, 0.1, 0.03, wide + 0.54, WAL, G);
      const rec = L.furn("bed", bx, bf, by, 0, { len: 2.05, wide: wide, style: "uph", head: false, two: true, tone: { linen: 0xf4f2ec, duvet: suite ? 0xe6dcc4 : 0xd9d3c4, head: tone } }); L.box(bx + sd * 0.62, bf, 0.6, 0.55, 0.024, wide + 0.02, tone, { mat: "uph" }); if (rec && rec.beds) for (const b of rec.beds) mine(b, k, q.i);
      L.box(bx, bf, 0.015, 1.98, 0.25, wide - 0.05, tone, { mat: "uph" });
      if (W > 5) B.whole(function () { const o = bx + sd * 1.36, n = wide * 0.72; for (const a of [-1, 1]) for (const c of [-1, 1]) L.box(o + a * 0.15, bf + c * (n / 2 - 0.08), 0, 0.045, 0.24, 0.045, WAL); L.box(o, bf, 0.24, 0.42, 0.07, n, seat, { mat: "uph" }); L.box(o, bf, 0.31, 0.44, 0.13, n + 0.02, seat, { mat: "uph", round: 0.035 }); L.solid(o - 0.22, bf - n / 2, o + 0.22, bf + n / 2, 0, 0.45); });
      for (const e of [-1, 1]) {
        const f = bf + e * (wide / 2 + 0.5); if (f > D - 0.3) continue; const x = by * (h - 0.25);
        L.box(x, f, 0.12, 0.44, 0.42, 0.48, WAL, G); L.box(x, f, 0.54, 0.47, 0.024, 0.52, 0x4a2e1e, G); for (const a of [-1, 1]) for (const c of [-1, 1]) L.box(x + a * 0.19, f + c * 0.21, 0, 0.035, 0.12, 0.035, 0x3a2416);
        for (const y of [0.15, 0.345]) { L.box(by * (h - 0.475), f, y, 0.014, 0.18, 0.44, 0x6a4830, G); L.box(by * (h - 0.49), f, y + 0.085, 0.018, 0.014, 0.1, BRASS); }
        L.solid(by * (h - 0.03), f - 0.26, by * (h - 0.5), f + 0.26, 0, 0.56); lamp(x, f - e * -0.08, 0.564);
        if (e < 0) { L.box(x + sd * 0.1, f + 0.1, 0.564, 0.16, 0.045, 0.2, INK); L.box(x + sd * 0.1, f + 0.1, 0.62, 0.05, 0.035, 0.21, INK); }
      }
      { const o = by * (h - 1.3), z = bf; FP.rug(B, F.X(L.a(o + sd * 0.9, z), L.v(o + sd * 0.9, z)), F.Z(L.a(o + sd * 0.9, z), L.v(o + sd * 0.9, z)), wx(1.9, wide + 1.3), wx(wide + 1.3, 1.9), suite ? "persian" : "bordered", suite ? 0x7a2430 : tone); }
      L.light(0, bf, { kind: "dome", r: 5.5, i: 0.6, color: 0xffdca8 });
    }
    // THE WALL IT FACES: wardrobe by the door, the rack for a bag, a low cupboard under the television, a desk with its glass
    const side = sd * h, on = function (deep, f) { return pen(side - sd * deep, f, -sd, 0); };
    const sw = panes(side), tf = clear(sw, bf, suite ? 0.76 : 0.62, 3.3, D - 1) || bf, wf = clear(sw, 1.75, 0.66, 0.75, tf - 1.6) || 1.75;
    { const f = wf; L.furn("wardrobe", side - sd * 0.32, f, -sd, 0, { len: 1.3, h: 2.15, tone: { wood: WAL } }); if (B.loot) B.loot(F.X(L.a(side - sd * 0.32, f), L.v(side - sd * 0.32, f)), F.Z(L.a(side - sd * 0.32, f), L.v(side - sd * 0.32, f)), "closet"); }
    const lf = tf - 0.95 - 0.36; if (lf - 0.32 > wf + 0.68) FP.luggageRack(on(0.27, lf), 0x6a4830);
    { const g = on(0, tf), n = 3, len = 1.7, w = len / n; g(0, 0.36, 0.24, len, 0.48, 0.46, WAL, G); g(0, 0.612, 0.245, len + 0.03, 0.024, 0.49, 0x4a2e1e, G); for (const e of [-1, 1]) for (const c of [0.05, 0.42]) g(e * (len / 2 - 0.05), 0.06, c, 0.04, 0.12, 0.04, 0x3a2416);
      for (let i = 0; i < n; i++) { const x = -len / 2 + (i + 0.5) * w; g.form(CBZ.forms.panel(w - 0.014, 0.44, 0.016, { rail: 0.05, deep: 0.008, bev: 0.006 }), x, 0.36, 0.47, 0x6a4830, G); g(x, 0.5, 0.496, 0.1, 0.014, 0.018, BRASS); }
      g.solid(-len / 2, len / 2, 0, 0.49, 0.63); FP.things.mags(g, len / 2 - 0.2, 0.624, 0.26, seed);
      L.at(side, tf, -sd, 0).tv(0, 0, { w: suite ? 1.4 : 1.1, y: B.fy + 1.32, mount: "wall", atWall: true }); }
    const df = tf + 1.95; if (df + 0.75 < D - 0.3) {
      L.furn("desk", side - sd * 0.3, df, sd, 0, { len: 1.25, deep: 0.55, style: "home", tone: { wood: WAL } });
      const g = on(0, df); if (clear(sw, df, 0.4, df, df) != null) FP.mirror(g, 0, 1.55, 0.72, 0.92, { frame: "gilt" }); g(0.05, 0.752, 0.33, 0.44, 0.006, 0.3, tone); g(0.05, 0.757, 0.33, 0.2, 0.004, 0.27, CREAM); lamp(side - sd * 0.24, df + 0.44, 0.745); FP.things.glass(g, -0.42, 0.749, 0.2);
    }
    // CHAIRS AT THE WINDOW about a small round table, on a rug of their own: two in a suite, one in a room
    if (D - bf > 3.6 && W > 4.6) {
      const f = D - 1.25, c = by * (h - 2.0), x = F.X(L.a(c, f), L.v(c, f)), z = F.Z(L.a(c, f), L.v(c, f)), o = { tone: { cloth: seat, wood: WAL } };
      FP.rug(B, x, z, wx(suite ? 3.0 : 2.4, 2.0), wx(2.0, suite ? 3.0 : 2.4), "lattice", tone); L.furn("armchair", c + by * 1.05, f, sd, 0, o); if (suite) L.furn("armchair", c + sd * 1.05, f, by, 0, o);
      B.whole(function () { L.cyl(c, f, 0.014, 0.36, 0.025, BRASS, { seg: 16 }); L.cyl(c, f, 0.03, 0.045, 0.5, BRASS, { seg: 8 }); L.cyl(c, f, 0.53, 0.56, 0.026, WAL, { seg: 20 }); }); L.solid(c - 0.26, f - 0.26, c + 0.26, f + 0.26, 0, 0.55);
      const g = pen(c, f, 0, -1); FP.things.mags(g, 0.08, 0.556, 0.02, seed + 1);
      if (suite) B.furn("lamp", F.X(L.a(by * (h - 0.3), D - 0.5), L.v(by * (h - 0.3), D - 0.5)), F.Z(L.a(by * (h - 0.3), D - 0.5), L.v(by * (h - 0.3), D - 0.5)), 0, { h: 1.6, tone: { body: BRASS, shade: 0xf4e8cc } });
    }
    else if (D - bf > 2.6) L.furn("armchair", by * (h - 0.75), D - 0.95, sd, 0, { tone: { cloth: seat, wood: WAL } });
    // the street wall's plaster, the same as the others', round its panes; and an end room's gable
    { const pn = B.windows() || [], face = function (r0, f0, r1, f1, dr, df) {
      const X0 = F.X(L.a(r0, f0), L.v(r0, f0)), X1 = F.X(L.a(r1, f1), L.v(r1, f1)), Z0 = F.Z(L.a(r0, f0), L.v(r0, f0)), Z1 = F.Z(L.a(r1, f1), L.v(r1, f1)), runX = Math.abs(X1 - X0) > Math.abs(Z1 - Z0), O = runX ? Z0 : X0;
      const n = runX ? F.Z(L.a(r0 + dr, f0 + df), L.v(r0 + dr, f0 + df)) - Z0 : F.X(L.a(r0 + dr, f0 + df), L.v(r0 + dr, f0 + df)) - X0;
      FP.wall(B, runX ? "x" : "z", O, runX ? min(X0, X1) : min(Z0, Z1), runX ? max(X0, X1) : max(Z0, Z1), n > 0 ? 1 : -1, B.fy, B.ceil - 0.012, "plaster", 0xe9dfc8, pn.filter(function (w) { return Math.abs((runX ? w.z : w.x) - O) < 0.7 && (w.axis === "x") === runX; }).map(function (w) { const c = runX ? w.x : w.z; return { a0: c - w.hw - 0.05, a1: c + w.hw + 0.05, y0: w.y - w.hh - 0.05, y1: w.y + w.hh + 0.05 }; })); };
      face(-h, D, h, D, 0, -1); for (const e of [-1, 1]) if (Math.abs(L.a(e * h, 0)) > Q.Ti - 0.2) face(e * h, e === by ? bd0 : 0, e * h, D, -e, 0); }
    // THE WINDOWS: lined drapes under a pelmet and a sheer at each, the room's own air under the sill
    const g = pen(0, D - 0.02, 0, -1); (B.windows() || []).forEach(function (w, i) {
      const x = along(g, w.x, w.z), o = g.P(x, 0); if (Math.abs(x) > h - 0.2 || Math.hypot(o.x - w.x, o.z - w.z) > 0.7) return;
      const y = w.y - B.fy; FP.curtains(g, x - w.hw, x + w.hw, min(P.H - 0.16, y + w.hh + 0.14), 0.03, tone, { kind: "drape", lining: tone, trim: 0xf1ede3, sheer: CBZ.deviceClass !== "phone", room: [-h, h], seed: seed + i });
      if (y - w.hh > 0.72) { const n = CBZ.deviceClass === "phone" ? 3 : 6; g(x, 0.34, 0.075, w.hw * 2 - 0.1, 0.56, 0.13, 0xe9e2d2, { mat: "paint" }); for (let j = 0; j < n; j++) g(x - (w.hw - 0.12) + j * (2 * w.hw - 0.24) / (n - 1), 0.623, 0.075, 0.012, 0.008, 0.09, INK); }
    });
    for (const e of [bw0, sw]) e.forEach(function (q, i) { const y = q.w.y - B.fy; if (q.f > (e === bw0 ? bd0 + 0.5 : wf + 1.1)) FP.curtains(q.g, q.x - q.w.hw, q.x + q.w.hw, min(P.H - 0.16, y + q.w.hh + 0.14), y - q.w.hh - 0.1, tone, { kind: "curtain", rod: BRASS, seed: seed + i + 5 }); });
    // a cornice where the walls meet the plaster
    { const y = P.H - 0.085, c = 0xf4eee0; L.box(side - sd * 0.035, D / 2, y, 0.07, 0.07, D, c); L.box(by * (h - 0.035), (bd0 + T + D) / 2, y, 0.07, 0.07, D - bd0 - T, c); L.box((side + be) / 2, 0.035, y, Math.abs(side - be), 0.07, 0.07, c); L.box((be + by * h) / 2, bd0 + T + 0.035, y, bw, 0.07, 0.07, c); }
    function wx(a, b) { return Math.abs(F.X(L.a(1, 0), L.v(1, 0)) - F.X(L.a(0, 0), L.v(0, 0))) > 0.5 ? a : b; }
  }

  /* ---- THE KEY. game._halcyon { k, i, until }: the room, and the morning it ends (dayTime, noon at 0.25). */
  const now = function () { return CBZ.dayTime ? CBZ.dayTime() : 0; };
  function key() { const g = CBZ.game, q = g && g._halcyon; if (!q) return null; if (now() > q.until || q.until - now() > 2.5) { g._halcyon = null; return null; } return q; }
  function mine(bed, k, i) { if (bed) bed.isMine = function () { const q = key(); return !!(q && q.k === k && q.i === i); }; }
  const no = function (q) { return q.k + "0" + (q.i + 1); };
  const FLOOR = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"];
  // the rooms the desk lets: not one the lift's shaft stands in (it may have no space for its bed)
  function lets(lot) {
    const Q = lot && lot.building._civicRoom, f = Q && Q.L, all = [0, 1, 2, 3, 4, 5, 6]; if (!f || Q.Ti == null) return all;
    const L = rooms(Q).list.filter(function (q) { const e = q.wall + q.dir * q.deep; return q.a1 < f.a0 - 0.6 || q.a0 > f.a1 + 0.6 || max(q.wall, e) < f.v0 - 0.6 || min(q.wall, e) > f.v1 + 0.6; }).map(function (q) { return q.i; });
    return L.length ? L : all;
  }
  function rent(v, suite) {
    const lot = V.lotOf("hotel"), n = lot ? lot.building.storeys || 7 : 7, t = now(), k = suite ? n - 1 : 1 + ((Math.floor(t * 7) * 5 + 2) % (n - 2)), L = lets(lot), i = L[(Math.floor(t * 11) * 3 + 1) % L.length];
    if (!V.pay(v, suite ? SUITE : RATE, "We ask for the night in advance.")) return;
    const d = Math.floor(t), ph = t - d; let until = d + NOON + (ph < NOON ? 0 : 1); if (until - t < 0.25) until += 1;
    CBZ.game._halcyon = { k: k, i: i, until: until }; V.say(v, "Room " + no(CBZ.game._halcyon) + ". " + (FLOOR[k] || "Top") + " floor. It is yours until noon.");
  }

  function after(lot, b, r, env) {
    const U2 = V.pile(b, r.side), LS = lit(), L = [], top = b.h, hz = r.side < 2, W = hz ? b.w : b.d; lot.building.storeys = r.storeys;
    // ---- the canopy: an iron frame with glass between, its letters, a fringe of lamps, on chains
    const reach = min(2.3, max(1.5, (r.reach || 2.4) + 0.3)), y = 3.35; U2.box(0, y, reach / 2 + 0.1, 5.4, 0.1, reach, 0x2c241c); U2.box(0, y + 0.2, reach + 0.1, 5.5, 0.52, 0.1, 0x2c241c); for (const e of [-1, 1]) { U2.box(e * 2.72, y + 0.2, reach / 2 + 0.1, 0.1, 0.52, reach, 0x2c241c); U2.box(e * 2.3, y + 1.0, reach * 0.5, 0.05, 0.05, 0.05, BRASS); const g = new THREE.CylinderGeometry(0.025, 0.025, Math.hypot(1.5, reach), 6); g.rotateX(Math.atan2(reach, 1.5) * -1); U2.put(g, BRASS, e * 2.4, y + 1.0, reach / 2 + 0.1); } U2.box(0, y + 0.49, reach + 0.1, 5.6, 0.06, 0.14, BRASS); U2.box(0, y - 0.05, reach + 0.1, 5.6, 0.05, 0.14, BRASS);
    for (let i = 0; i < 12; i++) U2.put(new THREE.SphereGeometry(0.05, 6, 5), 0xffe6b0, -2.5 + i * 5 / 11, y - 0.11, reach + 0.1, true); U2.box(0, y - 0.06, reach / 2, 3.6, 0.02, reach * 0.6, 0xffedc8, true);
    if (LS) { L.push(U2.board([0, 0, 1024, 128], 0, y + 0.22, reach + 0.165, 4.6, 0.46)); for (const e of [-1, 1]) L.push(U2.board([0, 128, 128, 128], e * 2.785, y + 0.22, reach / 2 + 0.1, 0.44, 0.44, e * PI / 2)); }
    // carpet, stanchions with their rope, box trees, the brass lamps by the door
    U2.box(0, 0.155, 1.3, 2.2, 0.02, 2.5, RED); for (const e of [-1, 1]) { for (const n of [0.5, 1.9]) { U2.put(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), BRASS, e * 1.3, 0.62, n); U2.put(new THREE.CylinderGeometry(0.15, 0.17, 0.04, 12), BRASS, e * 1.3, 0.17, n); U2.put(new THREE.SphereGeometry(0.05, 8, 6), BRASS, e * 1.3, 1.12, n); } U2.box(e * 1.3, 0.86, 1.2, 0.04, 0.05, 1.36, RED); U2.solid(e * 1.3 - 0.06, e * 1.3 + 0.06, 0.45, 1.95, 0, 1.05);
      U2.box(e * 2.3, 0.42, 0.62, 0.62, 0.56, 0.62, 0x2c241c); U2.put(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), 0x5a4030, e * 2.3, 0.9, 0.62); U2.put(new THREE.SphereGeometry(0.42, 10, 8), 0x3f6238, e * 2.3, 1.36, 0.62); U2.put(new THREE.SphereGeometry(0.28, 9, 7), 0x47703f, e * 2.3, 1.94, 0.62); U2.solid(e * 2.3 - 0.33, e * 2.3 + 0.33, 0.3, 0.95, 0, 1.8); U2.box(e * 1.95, 2.3, 0.22, 0.16, 0.44, 0.2, BRASS); U2.box(e * 1.95, 2.3, 0.24, 0.12, 0.36, 0.2, 0xffe6b0, true); }
    // ---- the mansard: slate leaning back all round, a lead ridge, a flat behind; a dormer a bay. (The roof inside it stays open.)
    { const M = [], hw = b.w / 2, hd = b.d / 2, y0 = top + 0.17, loop = function (i0, ya, i1, yb, col) { const c = function (k, i, y) { return [[-hw + i, y, -hd + i], [hw - i, y, -hd + i], [hw - i, y, hd - i], [-hw + i, y, hd - i]][k % 4]; }, p = [], n = []; for (let k = 0; k < 4; k++) { const A = c(k, i0, ya), B2 = c(k + 1, i0, ya), C2 = c(k + 1, i1, yb), D2 = c(k, i1, yb), u = [C2[0] - A[0], C2[1] - A[1], C2[2] - A[2]], w = [B2[0] - A[0], B2[1] - A[1], B2[2] - A[2]], q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(q[0], q[1], q[2]) || 1; for (const v of [A, C2, B2, A, D2, C2]) { p.push(v[0], v[1], v[2]); n.push(q[0] / l, q[1] / l, q[2] / l); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); M.push({ geo: g, color: col, x: 0, y: 0, z: 0 }); };
      const st = 8; for (let i = 0; i < st; i++) { const u0 = i / st, u1 = (i + 1) / st; loop(0.02 + u0 * 0.95, y0 + u0 * 2.4, 0.02 + u1 * 0.95 - 0.02, y0 + u1 * 2.4, i % 2 ? SLATE : 0x3f4a54); } loop(0.86, y0 + 2.36, 0.86, y0 + 2.56, 0x8d989f); loop(0.86, y0 + 2.56, 1.5, y0 + 2.56, 0x9aa5ab); loop(1.5, y0 + 2.56, 1.5, y0 - 0.2, 0x8a7a68);
      for (let s = 0; s < 4; s++) { const o = V.side[s], z = s < 2, half = z ? hd : hw, span = z ? b.w : b.d, n = Math.max(3, Math.min(11, Math.round((span - 2.2) / 3.5))), bw = (span - 2.2) / n, put = function (t, y, out, w, h, d, c) { const q = half + out - d / 2; if (z) M.push([t, y, o[1] * q, w, h, d, c]); else M.push([o[0] * q, y, t, d, h, w, c]); };
        for (let i = 0; i < n; i++) { const t = -span / 2 + 1.1 + (i + 0.5) * bw; put(t, y0 + 0.98, -0.06, 1.34, 1.9, 0.9, LIME); put(t, y0 + 1.0, -0.04, 0.86, 1.36, 0.1, 0x28343c); put(t, y0 + 1.0, -0.02, 0.05, 1.36, 0.1, 0xe9e2d2); put(t, y0 + 1.0, -0.02, 0.86, 0.05, 0.1, 0xe9e2d2); put(t, y0 + 0.26, 0.04, 1.1, 0.1, 0.2, 0xe6ddc8); for (let j = 0; j < 3; j++) put(t, y0 + 1.99 + j * 0.15, 0.04 - j * 0.02, 1.66 - j * 0.5, 0.17, 1.1, j ? LIME : 0xe6ddc8); }
        const q0 = half - 1.5, q1 = half; if (z) V.solid(b, b.ox - hw, b.ox + hw, b.oz + o[1] * q0, b.oz + o[1] * q1, top, y0 + 2.5); else V.solid(b, b.ox + o[0] * q0, b.ox + o[0] * q1, b.oz - hd, b.oz + hd, top, y0 + 2.5); }
      V.boxes(b.group, M, { name: "hotel-mansard" }); }
    // ---- the name on the skyline: a steel frame on the roof, the letters on it
    { const w = min(15, W - 6), ry = top + 5.0; for (let i = 0; i <= 6; i++) { U2.box(-w / 2 + i * w / 6, top + 3.0, -2.4, 0.1, 6.0, 0.1, 0x3a4048); const g = new THREE.BoxGeometry(0.08, 5.6, 0.08); g.rotateX(0.5); U2.put(g, 0x3a4048, -w / 2 + i * w / 6, top + 2.6, -3.8); } for (const q of [4.0, 6.0]) U2.box(0, top + q, -2.4, w, 0.1, 0.1, 0x3a4048); if (LS) { L.push(U2.board([0, 0, 1024, 128], 0, ry, -2.32, w, w / 8)); U2.box(0, ry, -2.38, w + 0.2, w / 8 + 0.2, 0.08, 0x1c1410); } }
    const heads = [U2.lamp(-1.6, 3.2, 1.2, 1.2, 5), U2.lamp(1.6, 3.2, 1.2, 1.2, 5)]; for (const t of [-W * 0.38, -W * 0.22, W * 0.22, W * 0.38]) { U2.box(t, 3.35, 0.3, 0.14, 0.3, 0.3, INK); heads.push(U2.lamp(t, 3.4, 0.6, 0.9, 5)); }
    U2.done("hotel-front"); if (LS) V.boards(b.group, LS, L, "hotel-signs"); V.lamps(env.root, heads);
  }
  V.add("hotel", {
    name: "The Halcyon", sign: 0xb8934a, w: 26, d: 26, storeys: 7, color: 0xb89a80, keeper: "Receptionist", wear: NAVY,
    hours: null, lift: 11.5, till: 700, trade: { cat: "service", cls: "night" }, stock: null,
    icon: { c: "#c9a24a", r: 60, n: "Hotel", g: function (g) { g.fillRect(-9, -5, 2.4, 12); g.fillRect(-9, 1.4, 18, 3.2); g.fillRect(6.6, 1.4, 2.4, 5.6); g.fillRect(-1, -2.4, 9.6, 3.4); g.beginPath(); g.arc(-3.8, -1.2, 2.1, 0, 7); g.fill(); } },
    shell: function () { return { fh: 3.7, dress: { style: "grandhotel" }, storefront: false, masonry: true }; },
    make: make, build: build, upper: { ok: function (b, kind, k, n, Q) { return k > 0 && !!Q; }, build: buildFloor }, after: after,
    ask: function (v, lot, add) { const q = key(); if (q) { add("halcyon-key", "Room " + no(q), function (vv) { V.say(vv, (FLOOR[q.k] || "Top") + " floor. The lift is past the bar."); }); return; } add("halcyon-room", "Room $" + RATE, function (vv) { rent(vv, false); }); add("halcyon-suite", "Suite $" + SUITE, function (vv) { rent(vv, true); }); },
  });
})();

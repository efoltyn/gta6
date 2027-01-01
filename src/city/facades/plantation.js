/* ============================================================
   city/facades/plantation.js — "Plantation": the galleried house of the
   river country and the islands.

     • two storeys of deep gallery under one wide hip roof, on every side a
       house can afford it, so the walls never see the sun
     • spec.climate "river": white columns to the full height, dormers,
       a belvedere; "island": square posts, X rails, a standing-seam roof
     • tall windows to the floor, louvred shutters, a wide central door
   Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const WALLS = [0xe2ddcf, 0xe0cf9c, 0xd9ddd4, 0xe3d2c2], TROPIC = [0xe8d9a0, 0xb9d3cc, 0xe6bfa8, 0xe4e2d4], SHUT = [0x25402f, 0x2b4a57, 0x3c4a3a, 0x5a2f2a];

  CBZ.registerFacade("plantation", {
    label: "Plantation",
    structure: "timber",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 3,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const pk = (s, L) => L[Math.min(L.length - 1, (ctx.hash(s) * L.length) | 0)], P = EK.prof;
      const isle = spec.climate ? spec.climate === "island" : ctx.hash(0x5101) < 0.4, body = spec.body || pk(0x5102, isle ? TROPIC : WALLS), white = spec.trim || 0xe6e2d6, roof = spec.roof || (isle ? 0x9aa5a6 : pk(0x5103, [0x565b60, 0x5e5349])), shut = spec.shut || pk(0x5104, SHUT);
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: roof, win: "sash", frame: white, own: { lay: isle ? "clap" : "stucco", trim: white, rl: isle ? "seam" : "slate" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5;
      const g = spec.gallery || (grand ? 3.0 : Math.max(1.9, Math.min(2.4, W * 0.2))), wrap = spec.wrap != null ? spec.wrap : grand, sw = wrap ? g * 0.82 : 0, deck = 0.14;
      H.set({ low: !grand, reach: { f: g + 0.9, r: sw + 0.8, l: sw + 0.8, b: wrap && spec.back !== false ? sw + 0.8 : 0.7 }, rise: 4 });
      const bays = Math.max(3, Math.round(W / (grand ? 3.0 : 2.7))) | 1;
      for (let k = 0; k < st; k++) {
        const q = { w: 1.12, sill: 0.32, head: Math.min(FH - 0.42, 2.72), margin: 1.2 };
        H.row("f", k, Object.assign({ n: bays }, q)); H.row("b", k, Object.assign({}, q, { n: bays - 1, sill: 0.6 })); H.row("l", k, Object.assign({}, q, { per: 3.1, sill: 0.6 })); H.row("r", k, Object.assign({}, q, { per: 3.1, sill: 0.6 }));
      }
      H.tint(spec.door || shut);
      H.paint(function (S) {
        const plate = top + 0.28, lay = isle || !grand ? "clap" : "stucco", X = W / 2 + sw, back = wrap && spec.back !== false, B = back ? -D - sw : -D, r = Math.max(0.17, Math.min(0.3, top / 24));
        H.wall(-0.25, plate, lay, body, { rev: white }); H.ring(-0.25, P.base(0.55, 0.07), "brick", 0x9a6a54);
        H.each(function (p) { S.surround(p, SK, 0.12, 0.045, white, { sill: p.k || p.f !== "f" ? true : null, hood: grand && p.f === "f" ? "flat" : null, consoles: false, frieze: 0.06, hoodD: 0.18 }); if (p.f !== "b" || grand) S.shutters(p, SK, shut, { off: 0.15, w: 0.44 }); });
        for (const s of [-1, 1]) for (const c of [SK, -D - SK]) S.box(Math.min(s * (W / 2 + SK), s * (W / 2 + SK - 0.26)), Math.max(s * (W / 2 + SK), s * (W / 2 + SK - 0.26)), 0.3, plate - 0.3, c > 0 ? c : c - 0.05, c > 0 ? c + 0.05 : c, "plain", white, c > 0 ? "k" : "f");
        // the galleries: outer edge, the house's side, the decks at every storey
        const out = wrap ? (back ? [[-X, B], [-X, g], [X, g], [X, B]] : [[-X, -D], [-X, g], [X, g], [X, -D]]) : [[-W / 2, 0], [-W / 2, g], [W / 2, g], [W / 2, 0]];
        const rects = wrap ? [[-X, X, 0, g], [-X, -W / 2, B, 0], [W / 2, X, B, 0]].concat(back ? [[-W / 2, W / 2, B, -D]] : []) : [[-W / 2, W / 2, 0, g]];
        const e = 0.24, line = out.map((p) => [p[0] + (p[0] < 0 ? e : -e), p[1] === g ? g - e : p[1] === B && back ? B + e : p[1]]), closed = back, segs = [];
        for (let i = 0; i < (closed ? 4 : 3); i++) segs.push([line[i], line[(i + 1) % 4]]);
        for (let k = 0; k <= st; k++) {
          const y = k === 0 ? deck : k === st ? plate - 0.02 : k * FH + 0.02;
          for (const R of rects) { if (k < st) { S.box(R[0], R[1], k ? y - 0.05 : -0.25, y, R[2], R[3], k ? "boards" : "ashlar", k ? 0xa39a88 : 0xb9ab94, k ? "bflrk" : "k"); H.plat(R[0], R[1], R[2], R[3], y); } if (k) S.poly([[R[0], y - (k === st ? 0.16 : 0.3), R[2]], [R[1], y - (k === st ? 0.16 : 0.3), R[2]], [R[1], y - (k === st ? 0.16 : 0.3), R[3]], [R[0], y - (k === st ? 0.16 : 0.3), R[3]]], "boards", isle ? 0xbad0cd : 0xc4d4d3); }
          if (k && k < st) S.sweep(out, y - 0.34, [[-0.3, 0], [0, 0], [0, 0.24], [0.05, 0.26], [0.05, 0.34], [-0.05, 0.345]], "plain", white, { closed: closed });
        }
        S.sweep(out.map((p) => p), plate - 0.62, [[-0.42, 0.0], [-0.06, 0], [-0.06, 0.2], [-0.02, 0.22], [-0.02, 0.6]], "plain", white, { closed: closed }); S.sweep(out, plate - 0.62, [[-0.42, 0.6], [-0.42, 0]], "plain", white, { closed: closed, open: true });
        const sg = 0.7, rh = 0.95;
        for (let q = 0; q < segs.length; q++) {
          const p0 = segs[q][0], p1 = segs[q][1], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ft = q === 1 && Math.abs(p0[1] - p1[1]) < 0.01, n = Math.max(1, Math.round(l / (grand ? 3.05 : 2.7))) | (ft ? 1 : 0);        // (a bay, not a post, before the door)
          S.turn(p0[0], p0[1], Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), function () {
            const xs = [], front = ft; for (let i = 0; i <= n; i++) xs.push(l * i / n);
            for (let i = q || !closed && q ? 1 : 0; i < xs.length - (closed && q === segs.length - 1 ? 1 : 0); i++) {
              const x = xs[i]; if (isle) for (let k = 0; k < st; k++) { const y = k ? k * FH + 0.02 : deck, y2 = k === st - 1 ? plate - 0.62 : (k + 1) * FH - 0.32; S.box(x - 0.09, x + 0.09, y, y2, -0.09, 0.09, "plain", white, "bt"); S.box(x - 0.12, x + 0.12, y2 - 0.12, y2, -0.12, 0.12, "plain", white, "t"); S.box(x - 0.12, x + 0.12, y, y + 0.16, -0.12, 0.12, "plain", white, "b"); if (k === st - 1 || !S.low) for (const s of [-1, 1]) if (x + s * 0.5 > 0 && x + s * 0.5 < l) S.beam([x + s * 0.08, y2 - 0.5, 0], [x + s * 0.5, y2 - 0.03, 0], 0.05, 0.07, "plain", white); }
              else S.column(x, 0, deck, plate - 0.62 - deck, r, white, { order: spec.order || "tuscan", seg: S.low ? 12 : 18 });
              { const e = isle ? 0.1 : r; H.solid(x - e, x + e, 0, plate, -e, e); }
            }
            for (let k = 0; k < st; k++) for (let i = 0; i + 1 < xs.length; i++) {
              const a = xs[i] + (isle ? 0.09 : r), b = xs[i + 1] - (isle ? 0.09 : r), y = k ? k * FH + 0.02 : deck; if (!k && (!isle || front && a < l / 2 + 0.6 && b > l / 2 - 0.6)) continue; if (b - a < 0.3) continue;
              S.box(a, b, y + rh - 0.08, y + rh, -0.05, 0.05, "plain", white, "lr"); S.box(a, b, y + 0.09, y + 0.15, -0.03, 0.03, "plain", white, "lr"); H.solid(a, b, y, y + rh, -0.05, 0.05);
              if (isle) { const z = Math.max(1, Math.round((b - a) / (EK.lite ? 2 : 1.3))); for (let j = 0; j < z; j++) { const u0 = a + (b - a) * j / z, u1 = a + (b - a) * (j + 1) / z; S.beam([u0, y + 0.14, 0.012], [u1, y + rh - 0.07, 0.012], 0.03, 0.05, "plain", white); S.beam([u0, y + rh - 0.07, -0.012], [u1, y + 0.14, -0.012], 0.03, 0.05, "plain", white); if (j) S.box(u0 - 0.03, u0 + 0.03, y + 0.1, y + rh - 0.07, -0.03, 0.03, "plain", white, "bt"); } }
              else { const z = Math.round((b - a) / (EK.lite ? 0.36 : S.low ? 0.24 : 0.15)); for (let j = 0; j < z; j++) { const u = a + (b - a) * (j + 0.5) / z; S.box(u - 0.016, u + 0.016, y + 0.14, y + rh - 0.07, -0.016, 0.016, "plain", white, "bt"); } }
            }
          });
        }
        const sww = 3.1; H.steps(-sww / 2, sww / 2, g + 0.02, -0.03, deck, "slab", 0xc9bda6, {});
        // one roof over all of it
        const rect = [-X, X, B, g], hs = Math.min(X * 2, g - B) / 2, pit = isle ? 0.52 : 0.6, brk = hs * 0.4, steps = [[-0.55, 0.02], [brk, 0.02 + (brk + 0.55) * pit * 0.72], [spec.belvedere === false || !grand ? hs : hs * 0.72, 0]]; steps[2][1] = steps[1][1] + (steps[2][0] - brk) * pit * 1.25;
        const lr = isle ? "seam" : "slate", ry = H.hip(plate, steps, lr, roof, { rect: rect, hips: EK.shade(roof, 1.2), soffit: white, fascia: white, gutter: EK.shade(white, 0.92), brackets: grand && !isle ? white : null, pair: false, bracketStep: 1.02, bracketH: 0.24, tails: isle ? white : null });
        if (steps[2][0] < hs - 0.1) { const cw = hs - steps[2][0], L = X - steps[2][0], Q = cw; const f = [[-L, B + steps[2][0]], [L, g - steps[2][0]]]; S.balustrade([[f[0][0] + 0.2, f[1][1] - 0.2], [f[1][0] - 0.2, f[1][1] - 0.2], [f[1][0] - 0.2, f[0][1] + 0.2], [f[0][0] + 0.2, f[0][1] + 0.2]], ry, 0.85, white, { closed: true, bay: 2 }); H.cupola(0, (B + g) / 2, ry + 0.05, Math.min(2.8, Q * 1.4), { col: white, roofCol: roof, n: 4, square: true, h: 1.7, spire: 1.0, roofLay: lr, sink: 0.2, nx: 3, ny: 3 }); }
        const y1 = plate + (0.55 + 1.5) * pit * 0.72; for (const x of W > 12 ? [-W * 0.3, 0, W * 0.3] : W > 8 ? [-W * 0.24, W * 0.24] : [0]) { H.dormer(x, y1, g - 1.5, { w: 1.35, h: 1.45, back: 2.6, trim: white, lay: "clap", col: body, roof: [lr, roof], pitch: 0.6, arch: isle ? 0 : 0.24, nx: 2, ny: 3 }); if (grand && back) { S.at2(-1, function () { H.dormer(x, y1, -B - 1.5, { w: 1.35, h: 1.45, back: 2.6, trim: white, lay: "clap", col: body, roof: [lr, roof], pitch: 0.6, nx: 2, ny: 3 }); }); } }
        for (const s of grand ? [-1, 1] : [1]) S.chimney(s * W * 0.3, -D * 0.5, plate + 1, ry + (grand ? 1.7 : 1.1), 1.05, 0.7, "brick", 0x9a5f4a, { cap: 0xcdbfa6, pots: 2 });
        if (!S.low) for (const x of [-W * 0.3, W * 0.3]) H.lamp(x, 2.6, g * 0.5, 0.08, FH - 0.1);
      });
      H.doorcase({ kind: grand ? "aedicule" : "plain", col: white, side: true, transom: 0.34, w: 0.16, pw: 0.26, ent: 0.2, lamps: true, ped: grand ? "flat" : null });
    },
  });
})();

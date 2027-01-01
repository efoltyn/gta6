/* ============================================================
   city/facades/romanvilla.js — "Italian villa".

     spec.design "belvedere" (the Tuscan country villa): ochre stucco, a
       low tiled hip on deep bracketed eaves, a belvedere tower open at its
       top on one corner, an arcaded loggia with a terrace over it
     spec.design "palladian": pale stone, a rusticated basement storey
       pierced by three arches, a giant order and pediment above it, statues
       on the skyline, balustrades
     a narrow front keeps the villa's walls, eaves and arched door
   Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const STUCCO = [0xd0a566, 0xd6b27c, 0xcf9a72, 0xd9c39a, 0xc98d68], TILE = [0x7d4029, 0x874a30, 0x733a27], SHUT = [0x3d5a45, 0x4d6552, 0x5a4a3a, 0x486070];

  CBZ.registerFacade("romanvilla", {
    label: "Italian Villa",
    structure: "masonry",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const pk = (s, L) => L[Math.min(L.length - 1, (ctx.hash(s) * L.length) | 0)], P = EK.prof, sh = EK.shade;
      const pal = spec.design === "palladian", body = spec.stucco || spec.body || (pal ? 0xd9ccae : pk(0x7a01, STUCCO)), stone = spec.stone || (pal ? 0xe2d8c0 : 0xdccfb2), tile = spec.roof || pk(0x7a02, TILE), shut = spec.shutters === false ? null : spec.shut || pk(0x7a03, SHUT);
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: tile, win: pal ? "sash" : "industrial", frame: pal ? 0xe6dfce : 0x5a4636, own: { lay: pal ? "ashlar" : "stucco", trim: stone, rl: "tile" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5;
      H.tint(spec.door || 0x4a3424, 0x2e2018);
      const eave = grand ? 0.95 : 0.7, plate = top + (grand ? 0.55 : 0.35), lay = pal ? "ashlar" : "stucco";
      const tiles = { hips: tile, capLay: "tile", capR: 0.13, soffit: 0x8a6a4a, fascia: 0x6e5038 };

      if (grand && pal) {
        const cw = 9.4, pd = 1.9, r = 0.29;
        H.set({ reach: { f: pd + 3.4, r: 0.9, l: 0.9, b: 0.9 }, rise: 3 });
        const at = [-W / 2 + (W - cw) * 0.13, -W / 2 + (W - cw) * 0.37, W / 2 - (W - cw) * 0.37, W / 2 - (W - cw) * 0.13], cx = [-2.55, 2.55];
        for (let k = 0; k < st; k++) {
          const w = 1.2, sill = k ? 0.4 : 0.62, head = Math.min(FH - 0.4, 2.8), m = k ? null : { arch: 0.6 };
          H.row("f", k, { at: at, w: w, sill: sill, head: head, m: m }); H.row("f", k, { at: k ? [-2.55, 0, 2.55] : cx, w: k ? w : 1.2, sill: k ? 0.32 : sill, head: head, m: { arch: k ? 0 : 0.6, clear: 0.2, mid: true } });
          H.row("b", k, { w: w, per: 3.2, sill: sill, head: head, margin: 1.4, m: m }); for (const f of ["l", "r"]) H.row(f, k, { w: w, per: 3.4, sill: sill, head: head, margin: 1.6, m: m });
        }
        H.paint(function (S) {
          H.wall(-0.25, FH, "ashlar", sh(body, 0.94), { rev: stone }); H.wall(FH, plate, "stucco", body, { rev: stone });
          H.ring(-0.25, P.base(0.75, 0.12), "ashlar", sh(stone, 0.9)); H.ring(FH - 0.12, P.string(0.3, 0.12), "plain", stone); H.ring(FH + 0.36, P.string(0.12, 0.06), "plain", stone);
          H.quoins(FH + 0.5, top - 0.1, "plain", stone, { len: 0.62, h: 0.4 });
          H.ring(top - 0.1, [[0, 0], [0.05, 0], [0.05, 0.22], [0.09, 0.26], [0.03, 0.3], [0.03, 0.62]], "plain", stone); H.ring(plate - 0.02, P.cornice(0.34, 0.42), "plain", stone);
          H.on("f", function () { S.eaves([[-W / 2 - SK, SK], [W / 2 + SK, SK], [W / 2 + SK, -D - SK], [-W / 2 - SK, -D - SK]], true, plate + 0.14, 0.05, { dentils: stone, soffit: stone, fasciaH: 0.02 }); });
          H.each(function (p, S2) { if (p.k) S.surround(p, SK, 0.16, 0.07, stone, { sill: "corbel", hood: p.f === "f" || p.f === "b" ? (p.mid ? null : "gable") : "flat", hoodD: 0.3, foot: p.y0 }); else S.surround(p, SK, 0.2, 0.06, stone, { key: true, sill: true }); });
          // the middle: a basement of three open arches, a giant order over it
          const y0 = FH + 0.02, ph = plate - 0.62, w2 = cw / 2;
          H.arcade(-w2, w2, 0.12, FH - 0.12, pd - 0.75, pd, 3, { pier: 0.86, spring: 2.05, rise: 0.78, lay: "ashlar", col: sh(body, 0.94), cap: stone });
          for (const s of [-1, 1]) { S.box(s < 0 ? -w2 : w2 - 0.5, s < 0 ? -w2 + 0.5 : w2, -0.25, FH - 0.12, 0, pd - 0.74, "ashlar", sh(body, 0.94), "ktb"); H.solid(s < 0 ? -w2 : w2 - 0.5, s < 0 ? -w2 + 0.5 : w2, 0, FH, 0, pd - 0.7); }
          S.box(-w2 - 0.06, w2 + 0.06, -0.25, 0.12, 0, pd + 0.06, "flags", 0xc6b896, "bk"); H.plat(-w2, w2, 0, pd + 0.06, 0.12); H.steps(-w2 - 0.2, w2 + 0.2, pd + 0.05, -0.18, 0.12, "slab", stone, {});
          S.box(-w2 - 0.03, w2 + 0.03, FH - 0.14, y0, 0, pd + 0.03, "flags", 0xc6b896, "bk"); S.poly([[-w2, FH - 0.16, 0], [w2, FH - 0.16, 0], [w2, FH - 0.16, pd], [-w2, FH - 0.16, pd]], "plain", sh(stone, 0.9)); H.plat(-w2, w2, 0, pd, y0); S.sweep([[-w2, 0], [-w2, pd], [w2, pd], [w2, 0]], FH - 0.2, P.string(0.32, 0.14), "plain", stone, { open: true });
          const xs = [0, 1, 2, 3].map((i) => -w2 + 0.52 + (cw - 1.04) * i / 3); for (const x of xs) { S.box(x - 0.5, x + 0.5, y0, y0 + 0.92, pd - 0.98, pd - 0.02, "plain", stone, "b"); S.sweep([[x - 0.5, pd - 0.98], [x - 0.5, pd - 0.02], [x + 0.5, pd - 0.02], [x + 0.5, pd - 0.98]], y0 + 0.86, P.cap(0.12, 0.05), "plain", stone, { open: true }); S.column(x, pd - 0.5, y0 + 0.92, ph - y0 - 0.92, r, stone, { order: "corinthian" }); H.solid(x - 0.5, x + 0.5, y0, ph, pd - 0.98, pd); }
          for (let i = 0; i < 3; i++) S.balustrade([[xs[i] + 0.5, pd - 0.5], [xs[i + 1] - 0.5, pd - 0.5]], y0, 0.92, stone, { pier: 0.02, bay: 9 }); for (const s of [-1, 1]) S.balustrade(s < 0 ? [[-w2 + 0.52, SK], [-w2 + 0.52, pd - 0.98]] : [[w2 - 0.52, pd - 0.98], [w2 - 0.52, SK]], y0, 0.92, stone, { pier: 0.02, bay: 9 }); H.fence([[-w2 + 0.52, 0], [-w2 + 0.52, pd - 0.5], [w2 - 0.52, pd - 0.5], [w2 - 0.52, 0]], y0, y0 + 0.92, 0.2);
          const eh = 0.72, E = [[-w2, 0], [-w2, pd], [w2, pd], [w2, 0]]; S.box(-w2, w2, ph, ph + eh * 0.86, 0, pd, "plain", stone, "kt"); S.sweep(E, ph + eh * 0.3, P.string(0.07, 0.04), "plain", stone, { open: true }); S.sweep(E, ph + eh * 0.86, P.cornice(0.34, 0.42), "plain", stone, { open: true }); S.eaves(E, false, ph + eh * 0.86 + 0.14, 0.05, { dentils: stone, soffit: stone, fasciaH: 0.02 });
          const ty = ph + eh * 0.86 + 0.34, hw = w2 + 0.42, rs = hw * 0.44, R = 0.5, oy = ty + rs * 0.38; S.panel([[-hw, ty - 0.01], [hw, ty - 0.01], [0, ty + rs + 0.03]], pd - 0.02, "stucco", body); S.rake([[-hw, ty], [0, ty + rs], [hw, ty]], pd - 0.05, [[0, 0], [0, 0.1], [0.07, 0.34], [0.16, 0.38], [0.24, 0.47], [0.28, 0.47], [0.28, 0]], "plain", stone);
          S.sash(-R, R, oy - R, oy + R, pd + 0.02, { arch: R, nx: 2, ny: 2, sill: false, frame: 0xe6dfce, room: false, deep: 0.02 }); S.rake(EK.arc(0, oy, R, Math.PI, -Math.PI, 18).slice(0, -1), pd - 0.02, P.archi(0.16, 0.12), "plain", stone, { closed: true });
          const rp = (D * 0.21 - 0.04) / (D / 2 + 0.43), cy = (y) => SK + 0.43 - (y - plate - 0.31) / rp;      // (back to where the great roof is as high)
          for (const s of [-1, 1]) { const v = [[s * hw, ty + 0.26, pd + 0.1], [0, ty + rs + 0.27, pd + 0.1], [0, ty + rs + 0.27, cy(ty + rs + 0.27)], [s * hw, ty + 0.26, cy(ty + 0.26)]]; S.poly(s < 0 ? v : v.reverse(), "tile", tile); S.box(s < 0 ? -hw : hw - 0.4, s < 0 ? -hw + 0.4 : hw, ty - 0.02, ty + 0.25, cy(ty + 0.26), pd - 0.02, "plain", stone, "tb"); } S.cap([0, ty + rs + 0.27, cy(ty + rs + 0.27)], [0, ty + rs + 0.27, pd + 0.1], 0.13, tile, "tile");
          S.sweep([[-W / 2 - SK, SK], [W / 2 + SK, SK], [W / 2 + SK, -D - SK], [-W / 2 - SK, -D - SK]], plate + 0.27, [[0.33, 0], [0.44, 0], [0.48, 0.09], [0.44, 0.09], [0.42, 0.04], [0.33, 0.04]], "plain", 0x7d6a55, { closed: true });      // (the gutter on the cornice; the tiles run into it)
          const ry = H.hip(plate + 0.27, [[-0.43, 0.04], [D * 0.5, D * 0.5 * 0.42]], "tile", tile, Object.assign({ eave: false }, tiles));
          for (const x of [-hw + 0.2, 0, hw - 0.2]) { const yb = x ? ty + 0.3 : ty + rs + 0.3; statue(S, x, pd - 0.25, yb, 1.5, stone); }
          for (const s of [-1, 1]) { S.chimney(s * W * 0.3, -D * 0.62, plate + 1, ry + 0.7, 1.1, 0.75, "stucco", body, { cap: stone, pots: 2 }); }
          H.lamp(0, 2.75, pd * 0.4, 0.09, ph + 0.05);
        });
        H.doorcase({ kind: "stone", col: stone, rise: 0.55, tymp: 0x4a3424 });
        return;
      }

      // ---- the Tuscan villa
      const side = spec.towerSide || (ctx.hash(0x7a05) < 0.5 ? -1 : 1), tower = grand && spec.tower !== false, tw = 4.6, tp = 1.5, ta = side * (W / 2 - tw / 2 + 0.35), log = grand && spec.loggia !== false, ld = log ? 2.9 : 0, lw = log ? Math.min(W - (tower ? 2 * tw - 0.4 : 4), 9.6) : 0;
      H.set({ low: !grand, reach: { f: Math.max(log ? ld + 0.9 : 1.2, eave), r: eave + 0.26, l: eave + 0.26, b: eave + 0.22 }, rise: 3 });
      const inT = (a) => tower && Math.abs(a - ta) < tw / 2 + 0.7;
      for (let k = 0; k < st; k++) {
        const m = k === 0 ? { arch: 0.5 } : k === st - 1 && st > 2 ? { arch: 0.5 } : null, q = { w: k ? 1.05 : 1.15, sill: k ? 0.72 : 0.5, head: Math.min(FH - 0.45, k ? 2.55 : 2.72), margin: 1.35, m: m };
        H.row("f", k, Object.assign({}, q, { per: 2.9, odd: true, skip: inT })); H.row("b", k, Object.assign({ per: 3 }, q)); H.row("l", k, Object.assign({ per: 3.2 }, q)); H.row("r", k, Object.assign({ per: 3.2 }, q));
      }
      H.paint(function (S) {
        H.wall(-0.25, plate, "stucco", body, { rev: stone }); H.ring(-0.25, P.base(0.7, 0.1), "ashlar", sh(stone, 0.86)); for (let k = 1; k < st; k++) H.ring(k * FH - 0.08, P.string(0.2, 0.09), "plain", stone);
        H.quoins(0.46, top - 0.05, "plain", stone, { len: grand ? 0.62 : 0.46 }); H.ring(plate - 0.3, P.cornice(0.3, 0.18), "plain", stone);
        H.each(function (p) { S.surround(p, SK, 0.14, 0.055, stone, { sill: grand && p.k ? "corbel" : true, key: !!p.arch, hood: !p.arch && grand && p.f !== "b" ? "flat" : null, consoles: false, hoodD: 0.22 }); if (shut != null && !p.arch) S.shutters(p, SK, shut, { off: 0.17, w: 0.46 }); });
        const hs = Math.min(W, D) / 2 + SK, ry = H.hip(plate, [[-eave, 0], [hs, (hs + eave) * 0.42]], "tile", tile, Object.assign({ brackets: 0x7a5a3e, pair: grand, bracketStep: grand ? 1.5 : 1.1, bracketH: 0.3, gutter: 0x8a6a4c }, tiles));
        if (tower) {
          const y1 = top + 3.5, a0 = ta - tw / 2, a1 = ta + tw / 2, c0 = tp - tw, ws = []; for (let k = 0; k < st; k++) ws.push([0, k ? 1.0 : 1.15, k * FH + (k ? 0.72 : 0.5), k * FH + Math.min(FH - 0.45, k ? 2.55 : 2.72), { arch: k ? 0 : 0.5 }]);
          H.block(a0, a1, c0, tp, top + 0.7, { lay: "stucco", col: body, trim: stone, revCol: stone, frame: 0x5a4636, wins: { f: ws }, no: "b", base: [0.45, 0.1, "ashlar", sh(stone, 0.86)], strings: Array.from({ length: st - 1 }, (_, i) => (i + 1) * FH - 0.08), quoins: ["plain", stone], cornice: [0.3, 0.22], dress: function (h) { S.surround(h, 0, 0.14, 0.055, stone, { sill: h.y0 > FH ? "corbel" : true, key: !!h.arch, hood: h.arch ? null : "gable", hoodD: 0.24 }); } });
          // the open belvedere
          const b0 = top + 1.0, f = [[a0, tp], [a1, tp], [a1, c0], [a0, c0]]; S.box(a0, a1, top + 0.6, b0, c0, tp, "stucco", body, "b"); const sides = [[(a0 + a1) / 2, tp, 0], [a1, (tp + c0) / 2, -Math.PI / 2], [(a0 + a1) / 2, c0, Math.PI], [a0, (tp + c0) / 2, Math.PI / 2]];
          for (const q of sides) S.turn(q[0], q[1], q[2], function () { H.arcade(-tw / 2, tw / 2, b0, y1, -0.4, 0, 3, { pier: 0.42, spring: b0 + 1.35, lay: "stucco", col: body, cap: stone, columns: 0.12, archiW: 0.12 }); S.balustrade([[-tw / 2 + 0.2, -0.2], [tw / 2 - 0.2, -0.2]], b0, 0.78, stone, { pier: 0.02, bay: 9 }); });
          S.poly([[a0, y1 - 0.02, c0], [a1, y1 - 0.02, c0], [a1, y1 - 0.02, tp], [a0, y1 - 0.02, tp]], "boards", 0x8a6a4a); S.hip(a0, a1, c0, tp, y1 + 0.12, [[-0.75, 0], [tw / 2, (tw / 2 + 0.75) * 0.46]], "tile", tile, Object.assign({ brackets: 0x7a5a3e, pair: false, bracketStep: 0.72, bracketH: 0.24 }, tiles)); S.finial((a0 + a1) / 2, (tp + c0) / 2, y1 + 0.1 + (tw / 2 + 0.75) * 0.46, 0.8, stone);
          H.mass(a0, a1, plate, y1 + 1, c0, tp); H.lamp((a0 + a1) / 2, y1 - 0.4, (tp + c0) / 2, 0.1, y1);
        }
        if (log) {
          // the loggia, its terrace over it
          const a = tower ? -side * 0 : 0, y1 = FH - 0.05, L0 = a - lw / 2, L1 = a + lw / 2, n = lw > 8 ? 5 : 3;
          H.arcade(L0, L1, 0.12, y1, ld - 0.42, ld, n, { pier: 0.42, spring: 2.02, rise: 0.72, lay: "stucco", col: body, cap: stone, columns: 0.17 });
          for (const s of [-1, 1]) S.turn(s < 0 ? L0 : L1, (ld - 0.42) / 2, s < 0 ? Math.PI / 2 : -Math.PI / 2, function () { const h = (ld - 0.42) / 2; H.arcade(-h, h, 0.12, y1, -0.42, 0, 1, { pier: 0.5, spring: 2.02, rise: 0.72, lay: "stucco", col: body, cap: stone }); });
          S.box(L0 - 0.05, L1 + 0.05, -0.25, 0.12, 0, ld + 0.05, "flags", 0xc0a985, "bk"); H.plat(L0, L1, 0, ld + 0.05, 0.12); H.steps(-1.9, 1.9, ld + 0.05, -0.05, 0.12, "slab", stone, {});
          S.box(L0, L1, y1, y1 + 0.16, 0, ld, "flags", 0xb98a66, "bk"); S.poly([[L0, y1 - 0.02, 0], [L1, y1 - 0.02, 0], [L1, y1 - 0.02, ld], [L0, y1 - 0.02, ld]], "boards", 0x8a6a4a); H.plat(L0, L1, 0, ld, y1 + 0.16); S.sweep([[L0, 0], [L0, ld], [L1, ld], [L1, 0]], y1 - 0.12, P.cornice(0.3, 0.2), "plain", stone, { open: true });
          S.balustrade([[L0 + 0.12, 0], [L0 + 0.12, ld - 0.12], [L1 - 0.12, ld - 0.12], [L1 - 0.12, 0]], y1 + 0.18, 0.88, stone, { ends: false, bay: lw / n, urns: true, urnH: 0.55 }); H.fence([[L0 + 0.12, 0], [L0 + 0.12, ld - 0.12], [L1 - 0.12, ld - 0.12], [L1 - 0.12, 0]], y1 + 0.16, y1 + 1.06, 0.24);
          H.lamp(0, 2.5, ld * 0.5, 0.09, y1);
        } else { H.steps(-1.2, 1.2, SK, -0.05, 0.12, "slab", stone, {}); if (st > 1) H.on("f", function () { S.railing([[-1.25, SK], [-1.25, SK + 0.75], [1.25, SK + 0.75], [1.25, SK]], FH + 0.08, 0.95, 0x24262a); S.box(-1.35, 1.35, FH - 0.08, FH + 0.08, 0, SK + 0.85, "plain", stone, "k"); for (const x of [-1.05, 1.05]) S.console(x, FH - 0.08, 0.07, 0.36, 0.66, stone); }); }
        for (const s of grand ? [-1, 1] : [1]) S.chimney(s * W * 0.22, -D * 0.6, plate + 0.5, ry + 0.75, 0.95, 0.62, "stucco", body, { cap: stone, pots: 0, band: false }), S.hip(s * W * 0.22 - 0.52, s * W * 0.22 + 0.52, -D * 0.6 - 0.36, -D * 0.6 + 0.36, ry + 1.05, [[-0.14, 0], [0.36, 0.26]], "tile", tile, { eave: false }), S.box(s * W * 0.22 - 0.4, s * W * 0.22 + 0.4, ry + 0.7, ry + 1.06, -D * 0.6 - 0.26, -D * 0.6 + 0.26, "plain", 0x4a4036, "bt");
      });
      H.doorcase({ kind: "stone", col: stone, rise: 0.6, tymp: 0x4a3424, lamps: !grand });
    },
  });
  // a draped figure on a plinth, h tall, for a skyline
  function statue(S, a, c, y, h, col) {
    S.box(a - h * 0.16, a + h * 0.16, y - 0.3, y + h * 0.12, c - h * 0.16, c + h * 0.16, "plain", col); S.lathe(a, c, y + h * 0.12, [[0.13, 0], [0.12, 0.08], [0.095, 0.3], [0.085, 0.42], [0.11, 0.56], [0.115, 0.62], [0.05, 0.68], [0.035, 0.71]].map((p) => [p[0] * h, p[1] * h]), 9, "plain", col); S.blob(a, y + h * 0.88, c, h * 0.052, h * 0.068, col, 3, { rough: 0 }); S.rod([a + h * 0.1, y + h * 0.7, c], [a + h * 0.15, y + h * 0.52, c + h * 0.08], h * 0.03, 6, "plain", col); S.rod([a - h * 0.1, y + h * 0.7, c], [a - h * 0.17, y + h * 0.86, c + h * 0.05], h * 0.028, 6, "plain", col);
  }
})();

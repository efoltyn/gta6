/* ============================================================
   city/facades/manor.js — "Manor": the English manor house.

     • wide enough, an E-plan of the 1610s: two gabled cross-wings and a
       storeyed porch standing out of a long range, bays up the wings,
       stone mullioned windows, string courses, quoins, coped gables,
       a double-pile slate roof and clustered chimneys
     • narrower, the half-timbered house of the same age: brick or stone
       below, oak framing above, one great gable to the street
   spec.walls "brick" | "stone" | "timber". Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const STONE = 0xcabb98, BRICKS = [0x94503c, 0x8a4a38, 0x9c5a44], RUBBLE = [0xb3a88f, 0xa79c86, 0xb8a988], SLATE = [0x59606a, 0x5d5a58, 0x6a5a4e], LEAD = 0x4b4e52;

  CBZ.registerFacade("manor", {
    label: "Manor",
    structure: "brick",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const pk = (s, L) => L[Math.min(L.length - 1, (ctx.hash(s) * L.length) | 0)], P = EK.prof;
      const kind = spec.walls || (ctx.hash(0x3a01) < 0.4 ? "stone" : "brick"), stone = spec.stone || STONE, lay = kind === "stone" ? "rubble" : "brick", body = spec.body || (kind === "stone" ? pk(0x3a02, RUBBLE) : pk(0x3a03, BRICKS)), roof = spec.roof || pk(0x3a04, SLATE);
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: roof, win: "industrial", frame: LEAD, own: { lay: lay, trim: stone, rl: "slate", kind: "gable" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK;
      const grand = W >= 15.5, oak = 0x4a3a2c;
      H.tint(spec.door || 0x5a3c26, 0x3a281a);

      if (grand) {
        const ww = W * 0.255, wa = W / 2 - ww / 2 - 0.02, wd = 1.5, pw = 3.9, pd = 2.5, bw = Math.min(3.4, ww - 1.1), mid = W / 2 - ww;           // the wings, the porch
        H.set({ reach: { f: pd + 1.3, r: 0.6, l: 0.6, b: 0.6 }, rise: 5 });
        for (let k = 0; k < st; k++) {
          const sill = k === st - 1 ? 0.95 : 0.75, head = Math.min(FH - 0.45, 2.7), xs = (pw / 2 + mid) / 2;
          for (const s of [-1, 1]) { H.win("f", k, s * xs, Math.min(2.1, mid - pw / 2 - 0.9), sill, head, { clear: 0 }); H.win("f", k, s * wa, bw - 0.9, sill, head, { hid: true }); }
          H.row("b", k, { w: 1.8, per: 3.6, sill: sill, head: head, margin: 1.5 }); for (const f of ["l", "r"]) H.row(f, k, { w: 1.7, per: 4, sill: sill, head: head, margin: 1.7 });
          if (k) H.win("f", k, 0, 1.9, sill, head, { hid: true });
        }
        H.paint(function (S) {
          const plate = top + 0.25, dress = function (h, S2, c) { S.surround(h, c, 0.15, 0.05, stone, { sill: true }); H.mullions(h, c, stone, { d: 0.1 }); S.sweep([[h.t0 - 0.3, c], [h.t1 + 0.3, c]], h.y1 + 0.16, P.string(0.1, 0.1), "plain", stone); };
          H.wall(-0.25, plate, lay, body, { rev: stone });
          H.ring(-0.25, P.base(0.85, 0.1), "ashlar", EK.shade(stone, 0.9)); for (let k = 1; k < st; k++) H.ring(k * FH - 0.12, P.string(0.2, 0.09), "plain", stone); H.ring(top - 0.05, P.cornice(0.24, 0.16), "plain", stone);
          H.quoins(0.62, top - 0.05, "plain", stone);
          H.each(function (p) { if (p.hid && p.f === "f") return; S.surround(p, SK, 0.15, 0.05, stone, { sill: true }); H.mullions(p, SK, stone); S.sweep([[p.t0 - 0.28, SK], [p.t1 + 0.28, SK]], p.y1 + 0.16, P.string(0.1, 0.1), "plain", stone); });
          // the double-pile roof: two ranges, coped gables at their ends
          const rise = D / 4 * 1.12, R = { over: 0.05, verge: 0.12, trim: stone, soffit: stone, wallLay: lay, wallCol: body, wallC: 0.001, caps: EK.shade(roof, 1.2), board: 0.2, thick: 0.18, bargeProf: [[-0.1, -0.1], [-0.1, 0.1], [0.34, 0.1], [0.40, 0.0], [0.34, -0.22]] };
          H.gable("a", plate, rise, "slate", roof, Object.assign({ rect: [-W / 2 - SK, W / 2 + SK, -D / 2, SK] }, R)); H.gable("a", plate, rise, "slate", roof, Object.assign({ rect: [-W / 2 - SK, W / 2 + SK, -D - SK, -D / 2] }, R));
          // the wings and their bays
          const gb = Object.assign({}, R, { bargeProf: [[-0.08, -0.12], [-0.08, 0.08], [0.32, 0.08], [0.38, -0.02], [0.32, -0.2]] });
          for (const s of [-1, 1]) {
            const wi = [[0, 1.5, st > 2 || FH > 3.4 ? plate + 0.5 : plate + 0.6, plate + 1.9]].map((w) => [s * wa, w[1], w[2], w[3]]);
            S.wall(s * wa - ww / 2, s * wa + ww / 2, -0.25, plate, [], wd, lay, body); for (const e of [0, 1]) { const x = s * wa + (e ? ww / 2 : -ww / 2); S.box(e ? x - 0.02 : x, e ? x : x + 0.02, -0.25, plate, 0, wd - 0.001, lay, body, "tbk" + (e ? "l" : "r")); }
            const hole = [{ t0: s * wa - 0.75, t1: s * wa + 0.75, y0: plate + 0.55, y1: plate + 1.95 }];
            S.gable(s * wa - ww / 2, s * wa + ww / 2, -D * 0.25, wd, plate, ww / 2 * 1.15, "slate", roof, Object.assign({}, gb, { vergeB: null, wallCol: null, over: 0.06, verge: 0.1 }));
            S.panel([[s * wa - ww / 2, plate], [s * wa + ww / 2, plate], [s * wa, plate + ww / 2 * 1.15]], wd, lay, body, hole.map((h) => [[h.t0, h.y0], [h.t1, h.y0], [h.t1, h.y1], [h.t0, h.y1]])); S.sash(hole[0].t0, hole[0].t1, hole[0].y0, hole[0].y1, wd, { deep: 0.1, frame: LEAD, nx: 6, ny: 5, sill: false }); dress(hole[0], S, wd);
            S.finial(s * wa, wd + 0.05, plate + ww / 2 * 1.15 + 0.4, 1.0, stone); H.solid(s * wa - ww / 2, s * wa + ww / 2, -0.2, plate, 0, wd);
            for (const e of [-1, 1]) S.quoins(s * wa + e * ww / 2, wd, e, 1, 0.62, plate - 0.1, 0.36, 0.5, 0.05, "plain", stone);
            for (const y of [[-0.25, P.base(0.85, 0.1), EK.shade(stone, 0.9), "ashlar"], [plate - 0.3, P.cornice(0.24, 0.16), stone, "plain"]].concat(Array.from({ length: st - 1 }, (_, k) => [(k + 1) * FH - 0.12, P.string(0.2, 0.09), stone, "plain"]))) S.sweep([[s * wa - ww / 2, 0], [s * wa - ww / 2, wd], [s * wa + ww / 2, wd], [s * wa + ww / 2, 0]], y[0], y[1], y[3], y[2]);
            S.turn(s * wa, wd, 0, function () { H.bay(EK.plan.canted(0, bw, 1.15, 0.8), { k0: 0, k1: Math.min(1, st - 1), lay: "ashlar", col: stone, trim: stone, frame: LEAD, sill: 0.75, head: Math.min(FH - 0.45, 2.7), nx: 3, ny: 5, pier: 0.2, roof: "deck", balus: true, cornice: 0.24, panel: true }); });
            if (st > 2) { const h = { t0: s * wa - 0.9, t1: s * wa + 0.9, y0: 2 * FH + 0.95, y1: 2 * FH + Math.min(FH - 0.45, 2.7) }; S.glass([[h.t0, h.y0], [h.t1, h.y0], [h.t1, h.y1], [h.t0, h.y1]], wd + 0.012, "glassw"); H.mullions({ t0: h.t0, t1: h.t1, y0: h.y0, y1: h.y1 }, wd + 0.1, stone, { d: 0.09 }); S.surround(h, wd, 0.15, 0.09, stone, { sill: true }); const q = S.world(s * wa, (h.y0 + h.y1) / 2, wd + 0.014); if (S.pane) S.pane(q[0], q[1], q[2], 1.7, h.y1 - h.y0 - 0.1, S.f.nx, S.f.nz); }
          }
          // the storeyed porch: an open arch below, an oriel above, its own gable
          const ph = Math.min(top, 2 * FH + 0.4), ah = { t0: -1.15, t1: 1.15, y0: -1, y1: 2.95, arch: 0.62, rev: 0.4 }, up = { t0: -1.15, t1: 1.15, y0: FH + 0.75, y1: FH + Math.min(FH - 0.45, 2.7) };
          S.wall(-pw / 2, pw / 2, -0.25, ph, [ah, up], pd, "ashlar", stone, { rev: 0.1 }); S.surround({ t0: ah.t0, t1: ah.t1, y0: 0, y1: ah.y1, arch: ah.arch }, pd, 0.26, 0.1, stone, { key: true }); S.sash(up.t0, up.t1, up.y0, up.y1, pd, { frame: LEAD, nx: 6, ny: 6, sill: false }); H.mullions(up, pd, stone, { d: 0.1 }); S.surround(up, pd, 0.15, 0.05, stone, { sill: true });
          for (const s of [-1, 1]) { const x = s * pw / 2; S.box(s < 0 ? x : x - 0.02, s < 0 ? x + 0.02 : x, -0.25, ph, 0, pd - 0.001, "ashlar", stone, "tbk"); S.box(Math.min(s * 1.15, x), Math.max(s * 1.15, x), 0, 2.33, pd - 0.42, pd - 0.02, "ashlar", stone, "fb"); S.pilaster(s * (pw / 2 - 0.32), 0.4, 0, FH - 0.2, pd, 0.13, stone); S.pilaster(s * (pw / 2 - 0.32), 0.36, FH + 0.1, ph - 0.2, pd, 0.1, stone); H.solid(Math.min(s * 1.2, x), Math.max(s * 1.2, x), -0.2, ph, pd - 0.42, pd); H.solid(Math.min(x, x - s * 0.2), Math.max(x, x - s * 0.2), -0.2, ph, 0, pd); }
          const PF = [[-pw / 2, 0], [-pw / 2, pd], [pw / 2, pd], [pw / 2, 0]]; S.sweep(PF, FH - 0.16, P.cornice(0.26, 0.2), "plain", stone); S.sweep(PF, ph - 0.2, P.cornice(0.3, 0.24), "plain", stone); S.poly([[-pw / 2, FH - 0.3, 0], [pw / 2, FH - 0.3, 0], [pw / 2, FH - 0.3, pd], [-pw / 2, FH - 0.3, pd]], "plain", EK.shade(stone, 0.8));
          S.floor([[-pw / 2, 0], [pw / 2, 0], [pw / 2, pd], [-pw / 2, pd]], 0.12, "flags", 0xb9ad95); H.plat(-pw / 2, pw / 2, 0, pd, 0.12); H.steps(-1.6, 1.6, pd + 0.02, -0.02, 0.13, "slab", 0xc2b699, {});
          if (st > 2) { S.floor([[-pw / 2, 0], [pw / 2, 0], [pw / 2, pd], [-pw / 2, pd]], ph + 0.12, "seam", 0x6b6f73); S.balustrade([[-pw / 2 + 0.2, 0], [-pw / 2 + 0.2, pd - 0.2], [pw / 2 - 0.2, pd - 0.2], [pw / 2 - 0.2, 0]], ph + 0.12, 0.9, stone, { balls: true, ends: false, bay: 2 }); const h = { t0: -0.95, t1: 0.95 }; }
          else { S.gable(-pw / 2, pw / 2, -D * 0.2, pd, ph + 0.1, pw / 2 * 1.15, "slate", roof, Object.assign({}, gb, { vergeB: null, wallLay: "ashlar", wallCol: stone, over: 0.05, verge: 0.1 })); S.finial(0, pd + 0.05, ph + 0.1 + pw / 2 * 1.15 + 0.4, 0.9, stone); }
          S.panel([[-0.62, FH * 0.99 + 0.2], [0.62, FH * 0.99 + 0.2], [0.62, FH + 0.62], [-0.62, FH + 0.62]], pd + 0.02, "plain", EK.shade(stone, 1.05));
          // clustered chimneys on the spine and the end walls
          const ct = plate + rise + 1.9; for (const s of [-1, 1]) { for (const q of [-0.34, 0.34]) S.chimney(s * W * 0.2 + q * 1.55, -D / 2, plate, ct, 0.9, 0.9, "brick", kind === "stone" ? 0x8f5641 : body, { cap: stone, pots: 1 }); S.box(s * W * 0.2 - 1.1, s * W * 0.2 + 1.1, plate - 0.5, plate + rise * 0.66, -D / 2 - 0.55, -D / 2 + 0.55, "brick", kind === "stone" ? 0x8f5641 : body, "b"); }
          for (const x of W > 22 ? [-W * 0.32, 0, W * 0.32] : [-W * 0.26, W * 0.26]) H.on("b", function () { H.dormer(x, plate + 0.9, -0.55 + SK, { w: 1.5, h: 1.35, back: 3, lay: lay, col: body, trim: stone, frame: LEAD, roof: ["slate", roof], pitch: 0.55, nx: 3, ny: 4 }); });
          H.lamp(0, 2.55, pd * 0.55, 0.09); S.ivy(W / 2 - ww + 0.05 - (mid - pw / 2) * 0.9, W / 2 - ww - 0.1, 0, FH * 1.4, SK, 0x3f6230, H.holes("f"), 5);
          H.on("r", function () { S.ivy(-D * 0.46, -D * 0.1, 0, FH * 2.0, SK, 0x3f6230, H.holes("r"), 8); });
        });
        H.doorcase({ kind: "plain", col: stone, w: 0.24 });
        return;
      }

      // ---- the smaller house: oak framing over masonry, a great gable to the street
      const side = ctx.hash(0x3a07) < 0.5 ? -1 : 1, wide = W >= 8.8, gw = wide ? Math.min(W / 2 - 1.65, 5) : W, ga = wide ? side * (W / 2 - gw / 2 - 0.02) : 0, gd = 0.55, jet = st > 1 ? 0.28 : 0, plaster = spec.plaster || pk(0x3a08, [0xe4dac2, 0xded2b8, 0xe6e0d0]), framed = st > 1 && spec.walls !== "stone" || spec.walls === "timber";
      H.set({ low: true, reach: { f: 2.3, r: 0.88, l: 0.88, b: 0.65 }, rise: 4 });
      for (let k = 0; k < st; k++) {
        const g = { sill: 0.85, head: Math.min(FH - 0.42, 2.5), w: 1.5, per: 3.3, margin: 1.25 };
        if (wide) H.win("f", k, ga, Math.min(2.4, gw - 1.2), g.sill, g.head, { hid: true }); H.row("f", k, wide ? Object.assign({}, g, { a0: side < 0 ? ga + gw / 2 + 0.3 : -W / 2 + 0.7, a1: side < 0 ? W / 2 - 0.7 : ga - gw / 2 - 0.3, m: { clear: 0.35 } }) : Object.assign({}, g, { w: 1.2, n: 2 })); H.row("b", k, g); H.row("l", k, g); H.row("r", k, g);
      }
      H.paint(function (S) {
        const plate = top + 0.2, up = framed ? FH + 0.02 : plate, dress = function (h, S2, c) { S.surround(h, c, 0.11, 0.045, framed && h.y0 > FH ? oak : stone, { sill: true }); H.mullions(h, c, framed && h.y0 > FH ? oak : stone, { light: 0.55, w: 0.07, d: 0.1, transom: false }); };
        H.wall(-0.25, Math.min(up, plate), lay, body, { rev: stone }); if (framed) H.wall(up, plate, "stucco", plaster, { rev: oak });
        H.ring(-0.25, P.base(0.6, 0.08), "ashlar", EK.shade(stone, 0.9)); if (!framed && st > 1) H.ring(FH - 0.1, P.string(0.16, 0.07), "plain", stone);
        if (kind === "stone" || !framed) H.quoins(0.35, Math.min(up, plate) - 0.05, "plain", stone, { len: 0.44, h: 0.32 });
        if (framed) for (const f of ["f", "r", "b", "l"]) H.on(f, function () { const e = H.faces[f].span / 2 + SK; H.timber(-e, e, up, plate, SK, H.holes(f), { col: oak, rail: st > 2 ? [2 * FH] : [] }); });
        H.each(function (p) { if (!(p.hid && p.f === "f")) dress(p, S, SK); });
        const rise = (D / 2) * Math.min(1, 5.2 / (D / 2)), rf = { over: 0.45, verge: 0.4, trim: oak, soffit: 0x6a5642, wallLay: framed ? "stucco" : lay, wallCol: framed ? plaster : body, caps: EK.shade(roof, 1.15), kick: 0.12, tails: oak, wallC: 0.001 };
        const ax = wide ? "a" : "c", rs0 = wide ? rise : W / 2 * 1.12; H.gable(ax, plate, rs0, spec.roofLay || "slate", roof, rf);
        if (framed) for (const f of wide ? ["l", "r"] : ["f", "b"]) H.on(f, function () { const e = H.faces[f].span / 2 + SK; H.timber(-e, e, plate, plate, SK, [], { col: oak, gable: rs0, brace: false }); });
        // the gabled bay
        const hs = []; if (wide) for (let k = 0; k < st; k++) hs.push({ t0: ga - Math.min(2.4, gw - 1.2) / 2, t1: ga + Math.min(2.4, gw - 1.2) / 2, y0: k * FH + 0.85, y1: k * FH + Math.min(FH - 0.42, 2.5) });
        const gy = framed ? jet : 0, gr = gw / 2 * 1.18;
        const box = function (y0, y1, d, L, c2) { S.wall(ga - gw / 2, ga + gw / 2, y0, y1, hs, d, L, c2, { rev: 0.09 }); for (const e of [0, 1]) { const x = ga + (e ? gw / 2 : -gw / 2); S.box(e ? x - 0.02 : x, e ? x : x + 0.02, y0, y1, 0, d - 0.001, L, c2, "tbk" + (e ? "l" : "r")); } };
        if (wide) {
        box(-0.25, framed ? FH : plate, gd, lay, body); if (framed) { box(FH, plate, gd + gy, "stucco", plaster); S.box(ga - gw / 2 - 0.02, ga + gw / 2 + 0.02, FH - 0.16, FH + 0.04, 0, gd + gy + 0.03, "wood", oak); for (let i = 0; i < 5; i++) S.console(ga - gw / 2 + 0.25 + (gw - 0.5) * i / 4, FH - 0.16, 0.05, 0.3, gd + gy, oak); }
        for (const h of hs) { const d = h.y0 > FH && framed ? gd + gy : gd; S.sash(h.t0, h.t1, h.y0, h.y1, d, { deep: 0.09, frame: LEAD, nx: 6, ny: 4, sill: false }); dress(h, S, d); }
        S.gable(ga - gw / 2, ga + gw / 2, -D * 0.42, gd + gy, plate, gr, spec.roofLay || "slate", roof, Object.assign({}, rf, { vergeB: null, over: 0.35, verge: 0.4, tails: null, kick: 0 }));
        if (framed) H.timber(ga - gw / 2, ga + gw / 2, FH + 0.02, plate, gd + gy, hs, { col: oak }); if (framed) H.timber(ga - gw / 2, ga + gw / 2, plate, plate, gd + gy, [], { col: oak, gable: gr, brace: false, rail: [plate + gr * 0.42] });
        H.solid(ga - gw / 2, ga + gw / 2, -0.2, plate, 0, gd);
        }
        // the porch over the door
        const pa = 1.45, pd = 1.7, py = 2.6; for (const s of [-1, 1]) { S.box(s * pa - 0.09, s * pa + 0.09, 0.95, py, pd - 0.26, pd - 0.08, "wood", oak, "b", { rot: true }); S.box(s * pa - 0.16, s * pa + 0.16, -0.25, 0.95, pd - 0.34, pd, lay, body, "b"); S.box(s * pa - 0.2, s * pa + 0.2, 0.95, 1.03, pd - 0.38, pd + 0.04, "plain", stone); S.box(Math.min(s * pa - 0.12, s * pa + 0.12), s * pa + 0.12, -0.25, 0.85, 0, pd - 0.34, lay, body, "b"); H.solid(s * pa - 0.16, s * pa + 0.16, -0.2, 1, 0, pd); S.beam([s * pa, py - 0.75, pd - 0.17], [s * (pa - 0.7), py, pd - 0.17], 0.09, 0.1, "wood", oak); }
        S.box(-pa - 0.12, pa + 0.12, py, py + 0.18, pd - 0.27, pd - 0.07, "wood", oak); for (const s of [-1, 1]) S.box(s * pa - 0.09, s * pa + 0.09, py, py + 0.18, 0, pd - 0.27, "wood", oak);
        S.gable(-pa - 0.05, pa + 0.05, 0, pd - 0.12, py + 0.18, 1.25, spec.roofLay || "slate", roof, { over: 0.25, verge: 0.25, trim: oak, soffit: 0x6a5642, wallLay: "stucco", wallCol: plaster, wallC: 0.001, board: 0.16 });
        S.box(-pa, pa, -0.25, 0.12, 0, pd, "flags", 0xb5aa94, "bk"); H.plat(-pa, pa, 0, pd, 0.12); H.steps(-1.1, 1.1, pd, -0.03, 0.06, "slab", 0xb5aa94, {});
        const cx = -side * (W / 2 + 0.02); S.box(Math.min(cx, cx - side * 0.75), Math.max(cx, cx - side * 0.75), -0.25, plate + 0.4, -D * 0.5 - 0.85, -D * 0.5 + 0.85, "brick", kind === "stone" ? 0x8f5641 : body, "b"); S.chimney(cx - side * 0.36, -D * 0.5, plate, plate + rise + 1.25, 0.72, 1.25, "brick", kind === "stone" ? 0x8f5641 : body, { cap: stone, pots: 2 });
      });
      H.doorcase({ kind: "plain", col: oak, w: 0.16 });
    },
  });
})();

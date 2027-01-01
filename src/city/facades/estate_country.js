/* ============================================================
   city/facades/estate_country.js — great houses of the high country and
   the desert. Drawn with estate_kit.js.

     chalet     spec.design "chalet"  a broad low gable to the road, galleries
                                      of fretted boards, a stone foot
                            "lodge"   logs, crossed at the corners, a great
                                      trussed gable, a fieldstone stack
                            "farm"    the same frame in fieldstone and boards
     hacienda   spec.design "pueblo"  rounded adobe at several heights, vigas,
                                      a portal on corbelled posts
                            "territorial" brick copings, white posts and heads
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const mk = function (spec) { const EK = CBZ.greatHouse; return EK && EK.house ? { EK: EK, P: EK.prof, sh: EK.shade, q: spec || {} } : null; };

  const HILL = {
    chalet: { foot: "stucco", footCol: 0xe2dccb, up: "wood", upCol: 0x8a5a36, beam: 0x5a3820, roof: 0x6b6258, roofLay: "shingle", shut: 0x3f5f44, trim: 0xe8e0cc },
    lodge: { foot: "log", footCol: 0x9a6b42, up: "log", upCol: 0x9a6b42, beam: 0x6e4527, roof: 0x4f5a4e, roofLay: "shingle", shut: null, trim: 0x5b3a22 },
    farm: { foot: "rubble", footCol: 0x9b9484, up: "boards", upCol: 0x6f5a45, beam: 0x4e3c2c, roof: 0x59636a, roofLay: "seam", shut: 0x7a3a2c, trim: 0xd9d0ba },
  };
  CBZ.registerFacade("chalet", {
    label: "Mountain House", structure: "timber", crownsRoof: true, ownDoor: true, maxStoreys: 3,
    build: function (ctx, F, spec) {
      const K = mk(spec); if (!K) return; const EK = K.EK, P = K.P, sh = K.sh, q = K.q, id = HILL[q.design] ? q.design : "chalet", B = Object.assign({}, HILL[id], q), log = id === "lodge", ch = id === "chalet";
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: B.footCol, roof: B.roof, win: "sash", frame: log ? 0x3c4a3c : B.trim, own: { lay: B.up, col: B.upCol, trim: B.beam, rl: B.roofLay, kind: "gable" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5, long = W / D > 1.55, beam = B.beam;
      const gw = long ? 14 : W + 2 * SK, over = grand ? 1.5 : 1.0, vg = grand ? 1.9 : 1.2, d = grand ? 1.75 : 1.3, stone = id === "farm" ? B.footCol : 0x968f82;
      H.set({ low: !grand, reach: { f: Math.max(Math.max(vg, d) + (log ? 1.2 : 0.4) + 0.6, st < 2 ? (grand ? 3.4 : 2.8) : 0), r: long ? vg + 0.15 : over + 0.2, l: long ? vg + 0.15 : over + 0.2, b: long ? over + 0.2 : vg + 0.15 }, rise: 4.5 });
      const n = Math.max(3, Math.round(W / 3.1)) | 1;
      for (let k = 0; k < st; k++) {
        const g = { w: log ? 1.5 : 1.25, sill: k ? 0.5 : 0.75, head: Math.min(FH - 0.55, 2.55), margin: 1.2 };
        H.row("f", k, Object.assign({ n: n }, g)); H.row("b", k, Object.assign({ per: 3.4 }, g)); for (const f of ["l", "r"]) H.row(f, k, Object.assign({ per: 3.8 }, g, { w: 1.15 }));
      }
      H.tint(q.door || (ch ? 0x5a3820 : 0x4a3220));
      H.paint(function (S) {
        const plate = top + 0.25, u0 = st > 1 ? FH - 0.12 : log ? -0.25 : ch ? 1.05 : -0.25, one = st < 2;
        H.wall(-0.25, u0 > 0 ? u0 : 0.45, u0 > 0 ? B.foot : "rubble", u0 > 0 ? B.footCol : stone, { rev: beam }); H.wall(u0 > 0 ? u0 : 0.45, plate, B.up, B.upCol, { rev: beam });
        H.ring(-0.25, P.base(ch ? 0.7 : 0.6, 0.12), "rubble", stone); if (st > 1) H.ring(FH - 0.24, [[0, 0], [0.13, 0], [0.13, 0.26], [0, 0.28]], "wood", beam);
        // the frame's own corners: crossed logs, or posts
        H.on("f", function () {
          for (const s of [-1, 1]) for (const c of [SK, -D - SK]) {
            if (log) { const h = S.low ? 0.6 : 0.32; for (let y = 0.5; y < plate - 0.1; y += h) { const x = s * (W / 2 + SK), e = c > 0 ? 1 : -1; S.rod([x - s * 0.1, y, c - e * 0.14], [x + s * 0.42, y, c - e * 0.14], Math.min(0.16, h / 2), 8, "wood", sh(B.upCol, 1.02)); S.rod([x - s * 0.14, y + h / 2, c - e * 0.1], [x - s * 0.14, y + h / 2, c + e * 0.42], Math.min(0.16, h / 2), 8, "wood", sh(B.upCol, 0.96)); } }
            else { const x = s * (W / 2 + SK), y0 = u0 > 0 ? u0 : 0.45; S.box(Math.min(x - s * 0.26, x + s * 0.05), Math.max(x - s * 0.26, x + s * 0.05), y0, plate, Math.min(c + 0.05, c - 0.26) + (c > 0 ? 0 : 0.21), Math.min(c + 0.05, c - 0.26) + (c > 0 ? 0 : 0.21) + 0.31, "wood", beam, "bt", { rot: true }); }
          }
        });
        H.each(function (p) {
          const w = 0.14; for (const b of [[p.t0 - w, p.t0, p.y0 - w, p.y1 + w], [p.t1, p.t1 + w, p.y0 - w, p.y1 + w], [p.t0, p.t1, p.y1, p.y1 + w * 1.2], [p.t0, p.t1, p.y0 - w, p.y0]]) S.box(b[0], b[1], b[2], b[3], SK - 0.05, SK + 0.06, "wood", ch ? B.trim : beam, "k", { rot: b[3] - b[2] > b[1] - b[0] });
          if (B.shut != null) S.shutters(p, SK, B.shut, { off: 0.16, w: 0.44 });
          if (ch && p.f === "f" && p.k && !S.low) { S.box(p.t0 - 0.05, p.t1 + 0.05, p.y0 - 0.34, p.y0 - 0.12, SK + 0.06, SK + 0.32, "wood", beam); for (let i = 0; i < 5; i++) S.blob(p.t0 + 0.12 + i * (p.t1 - p.t0 - 0.24) / 4, p.y0 - 0.06, SK + 0.2, 0.16, 0.13, i % 2 ? 0xb8343c : 0x54703e, i + p.t0 * 7, { rough: 0.4 }); }
        });
        // ---- the roofs
        // the porch of a one-storey house: its peak below the glass in the gable over it
        const pw = grand ? 7 : 4.2, pd = grand ? 2.9 : 2.3, py = Math.min(FH - 0.42, 2.8), rs = Math.min(pw / 2 * 0.62, Math.max(pw / 2 * 0.38, plate + 0.05 - py)), over1 = (x) => one ? py + rs * Math.max(0, 1 - x / (pw / 2 + 0.35)) + 0.3 : 0;
        const pitch = ch ? 0.44 : log ? 0.62 : 0.72, R = { over: over, verge: vg, trim: ch ? beam : log ? beam : B.trim, soffit: 0x8a6238, caps: sh(B.roof, 0.85), board: 0.3, thick: 0.16, wallLay: B.up, wallCol: B.upCol, wallC: 0.001, tails: null }, rg = gw / 2 * pitch; let ry;
        const ends = function (hw, c, rise, y) { // purlins under the verge, a king-post truss in it
          const m = grand ? 5 : 3; for (let i = 0; i < m; i++) { const t = -1 + 2 * i / (m - 1), a = t * hw * 0.96, yy = y + rise * (1 - Math.abs(t) * 0.96) - 0.34; S.beam([a, yy, c - 0.3], [a, yy, c + vg - 0.12], 0.2, 0.26, "wood", beam); if (Math.abs(t) > 0.1) S.beam([a, yy - 1.0, c + 0.06], [a, yy - 0.12, c + vg - 0.45], 0.13, 0.15, "wood", beam); }
          if (log || grand && ch) { const z = c + vg - 0.35, w = hw * 0.62, y1 = y + rise * 0.36; S.beam([-w, y1, z], [w, y1, z], 0.24, 0.28, "wood", beam); S.beam([0, y1, z], [0, y + rise - 0.3, z], 0.22, 0.24, "wood", beam); for (const s of [-1, 1]) { S.beam([s * w * 0.55, y1 + 0.1, z], [s * 0.06, y + rise * 0.7, z], 0.18, 0.2, "wood", beam); S.beam([s * hw * 1.02, y + rise * -0.02 - 0.1, z], [0, y + rise - 0.2, z], 0.2, 0.24, "wood", beam); } }
        };
        if (long) {
          const rm = (D / 2) * pitch; ry = H.gable("a", plate, rm, B.roofLay, B.roof, Object.assign({}, R)); const thru = rg > rm * 0.94, rise = thru ? rg : rm * 0.94, pj = 0.9;
          for (const s of [-1, 1]) { const x = s * gw / 2; S.box(s < 0 ? x : x - 0.42, s < 0 ? x + 0.42 : x, -0.25, plate, 0, pj, "rubble", stone, "k"); H.solid(s < 0 ? x : x - 0.42, s < 0 ? x + 0.42 : x, 0, plate, 0, pj); }
          S.box(-gw / 2, gw / 2, plate - 0.35, plate, pj - 0.4, pj, "wood", beam); S.gable(-gw / 2, gw / 2, thru ? -D - SK : -D / 2, pj, plate, rise, B.roofLay, B.roof, Object.assign({}, R, { vergeB: thru ? 0.3 : null })); ends(gw / 2, pj, rise, plate); glass(gw * 0.34, pj, plate, rise); H.mass(-gw / 4, gw / 4, plate, plate + rise * 0.6, thru ? -D : -D / 2, 0); ry = Math.max(ry, plate + rise);
        } else { ry = H.gable("c", plate, rg, B.roofLay, B.roof, R); ends(W / 2 + SK, SK, rg, plate); H.on("b", function () { ends(W / 2 + SK, SK, rg, plate); }); glass((W / 2) * 0.5, SK, plate, rg); }
        // glass in the gable, stepped under the rafters
        function glass(w, c, y, rise) { const hw = long ? gw / 2 : W / 2, m = grand ? 4 : 2; for (let i = 0; i < m; i++) { const x0 = -w + 2 * w * i / m + 0.06, x1 = -w + 2 * w * (i + 1) / m - 0.06, far = Math.max(Math.abs(x0), Math.abs(x1)), y1 = y + rise * (1 - far / hw) - 0.75, y0 = Math.max(y + 0.35, over1(Math.min(Math.abs(x0), Math.abs(x1)))); if (y1 - y0 < 0.45) continue; S.sash(x0, x1, y0, y1, c + 0.09, { deep: 0.07, frame: ch ? B.trim : beam, nx: 2, ny: Math.max(1, Math.round((y1 - y0) / 0.8)), sill: false }); for (const b of [[x0 - 0.1, x0, y0 - 0.1, y1 + 0.1], [x1, x1 + 0.1, y0 - 0.1, y1 + 0.1], [x0, x1, y1, y1 + 0.1], [x0, x1, y0 - 0.1, y0]]) S.box(b[0], b[1], b[2], b[3], c, c + 0.12, "wood", ch ? B.trim : beam, "k"); } }
        // ---- the galleries: a deck on brackets, boards sawn in the old pattern
        const gal = function (x0, x1, y, dd) {
          S.box(x0, x1, y - 0.1, y, 0, dd, "boards", sh(B.upCol, 0.95), "k"); S.box(x0, x1, y - 0.34, y - 0.1, dd - 0.2, dd, "wood", beam); H.plat(x0, x1, 0, dd, y); const m = Math.max(2, Math.round((x1 - x0) / 2.4)); for (let i = 0; i <= m; i++) { const a = x0 + 0.14 + (x1 - x0 - 0.28) * i / m; S.beam([a, y - 0.22, 0], [a, y - 0.22, dd + 0.12], 0.18, 0.24, "wood", beam); if (!log) S.beam([a, y - 1.05, SK + 0.05], [a, y - 0.3, dd - 0.25], 0.13, 0.16, "wood", beam); }
          const rail = function (l) { S.box(0, l, y + 0.92, y + 1.02, -0.09, 0.05, "wood", beam); S.box(0, l, y + 0.1, y + 0.18, -0.05, 0.01, "wood", beam); if (log) { const z = Math.max(1, Math.round(l / 1.6)); for (let i = 0; i < z; i++) { const a = l * i / z, b = l * (i + 1) / z; S.rod([a, y + 0.16, -0.02], [b, y + 0.92, -0.02], 0.045, 7, "wood", B.upCol); S.rod([a, y + 0.92, -0.03], [b, y + 0.16, -0.03], 0.045, 7, "wood", B.upCol); S.rod([b, y, -0.03], [b, y + 0.95, -0.03], 0.07, 7, "wood", B.upCol); } return; }
            const z = Math.max(1, Math.round(l / (S.low ? 0.36 : 0.24))), p = l / z; for (let i = 0; i < z; i++) { const a = i * p, e = p * 0.06, b = a + p; if (S.low) { S.box(a + e, b - e, y + 0.14, y + 0.94, -0.035, -0.005, "wood", B.upCol, "tb", { rot: true }); continue; } for (const [cc, k] of [[-0.005, 1], [0.035, -1]]) S.at2(k, function () { const v = [[a + e, y + 0.14], [b - e, y + 0.14], [b - e, y + 0.36], [b - p * 0.24, y + 0.46], [b - e, y + 0.58], [b - e, y + 0.94], [a + e, y + 0.94], [a + e, y + 0.58], [a + p * 0.24, y + 0.46], [a + e, y + 0.36]]; S.panel(v, cc, "wood", B.upCol, null, { rot: true }); }); } };
          S.each([[x0 + 0.05, 0], [x0 + 0.05, dd - 0.02], [x1 - 0.05, dd - 0.02], [x1 - 0.05, 0]], rail); H.fence([[x0 + 0.05, 0], [x0 + 0.05, dd - 0.06], [x1 - 0.05, dd - 0.06], [x1 - 0.05, 0]], y, y + 1, 0.12);
        };
        const gx = long ? gw / 2 - 0.45 : W / 2 + (ch ? 0.1 : 0) - 0.2; for (let k = 1; k < st; k++) gal(-gx, gx, k * FH + 0.02, d); if (grand && ch && !long) gal(-W * 0.28, W * 0.28, plate + 0.1, 0.95);
        // ---- the way in
        if (one || log) { // a porch of its own
          if (one) { for (const s of [-1, 1]) { post(S, s * (pw / 2 - 0.25), pd - 0.3, py); } S.box(-pw / 2 - 0.1, pw / 2 + 0.1, py - 0.3, py, pd - 0.45, pd - 0.15, "wood", beam); S.gable(-pw / 2, pw / 2, -0.3, pd, py, rs, B.roofLay, B.roof, Object.assign({}, R, { over: 0.35, verge: 0.4, vergeB: null, wallCol: null, wallLay: null, thick: 0.12, board: 0.22 })); const z = pd - 0.1; S.beam([0, py, z], [0, py + rs - 0.15, z], 0.18, 0.2, "wood", beam); for (const s of [-1, 1]) S.beam([s * pw * 0.22, py, z], [0, py + rs * 0.72, z], 0.14, 0.16, "wood", beam); }
          else for (const x of long ? [-gx + 0.2, -gx * 0.36, gx * 0.36, gx - 0.2] : [-gx + 0.2, -gx * 0.34, gx * 0.34, gx - 0.2]) post(S, x, d - 0.12, FH - 0.32);
          const fd = one ? pd : d + 0.4; S.box(-pw / 2, pw / 2, -0.25, 0.14, 0, fd, "flags", 0xa39a8a, "bk"); H.plat(-pw / 2, pw / 2, 0, fd, 0.14); H.steps(-1.6, 1.6, fd, -0.05, 0.14, "slab", 0xa39a8a, {});
        } else { S.box(-2, 2, -0.25, 0.14, 0, 1.6, "flags", 0xa39a8a, "bk"); H.plat(-2, 2, 0, 1.6, 0.14); H.steps(-1.6, 1.6, 1.6, -0.05, 0.14, "slab", 0xa39a8a, {}); }
        function post(S2, x, c, y1) { const w = 0.34; S.box(x - w, x + w, -0.25, 0.95, c - w, c + w, "rubble", stone, "b"); S.box(x - w - 0.05, x + w + 0.05, 0.95, 1.05, c - w - 0.05, c + w + 0.05, "slab", sh(stone, 1.15)); if (log) S.rod([x, 1.05, c], [x, y1, c], 0.19, 12, "wood", B.upCol); else S.box(x - 0.13, x + 0.13, 1.05, y1, c - 0.13, c + 0.13, "wood", beam, "bt", { rot: true }); for (const s of [-1, 1]) S.beam([x + s * 0.12, y1 - 0.8, c], [x + s * 0.75, y1 - 0.05, c], 0.12, 0.15, "wood", beam); H.solid(x - w, x + w, 0, y1, c - w, c + w); }
        H.lamp(0, 2.55, 1.0, 0.09);
        // the stack: outside the wall where there is room for it
        const side = ctx.hash(0x6401) < 0.5 ? -1 : 1, cw = grand ? 2.1 : 1.4, cy = (long ? ry : plate + rg * 0.7) + (grand ? 1.3 : 0.9); H.on(side > 0 ? "r" : "l", function () { const a = D * 0.12 * side, free = !H.holes(side > 0 ? "r" : "l").some((p) => Math.abs((p.t0 + p.t1) / 2 - a) < cw / 2 + 0.7), dd = free ? 0.62 : -0.5; if (free) { S.box(a - cw / 2, a + cw / 2, -0.25, plate * 0.55, 0, dd, "rubble", stone, "kb"); S.box(a - cw * 0.36, a + cw * 0.36, plate * 0.55, cy, dd - 0.95, dd - 0.06, "rubble", stone, "b"); S.box(a - cw / 2, a + cw / 2, plate * 0.55, plate * 0.55 + 0.1, 0, dd + 0.02, "slab", sh(stone, 1.12), "k"); H.solid(a - cw / 2, a + cw / 2, 0, plate, 0, dd); } else S.box(a - cw * 0.36, a + cw * 0.36, plate, cy, -1.5, -0.6, "rubble", stone, "b"); const c1 = free ? dd - 0.06 : -0.6; S.box(a - cw * 0.36 - 0.08, a + cw * 0.36 + 0.08, cy, cy + 0.14, c1 - 0.97, c1 + 0.08, "slab", sh(stone, 1.12)); for (const x of [-0.3, 0.3]) S.lathe(a + x, c1 - 0.45, cy + 0.14, [[0.13, 0], [0.11, 0.4], [0.14, 0.42], [0.14, 0.5]], 10, "plain", 0x8a5a44); });
      });
      H.doorcase({ kind: "plain", col: ch ? B.trim : beam, side: grand, sideW: 0.4, transom: 0.3, w: 0.18 });
    },
  });

  const DRY = {
    pueblo: { body: 0xb98a63, dado: null, wood: 0x6a4a30, trim: 0x7a5236, blue: 0x3f7f8c, cope: null },
    territorial: { body: 0xc7ab84, dado: 0xa98d6a, wood: 0x7a5a3c, trim: 0xe6dfce, blue: 0x4b6f63, cope: 0x9a5a44 },
  };
  CBZ.registerFacade("hacienda", {
    label: "Hacienda", structure: "adobe", crownsRoof: true, ownDoor: true, maxStoreys: 3,
    build: function (ctx, F, spec) {
      const K = mk(spec); if (!K) return; const EK = K.EK, P = K.P, sh = K.sh, q = K.q, id = DRY[q.design] ? q.design : ctx.hash(0x6501) < 0.6 ? "pueblo" : "territorial", B = Object.assign({}, DRY[id], q), pue = id === "pueblo", body = B.body;
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: body, roof: 0x9a8a72, win: "sash", frame: pue ? B.blue : B.trim, skin: pue ? 0.12 : 0.09, own: { lay: pue ? "adobe" : "stucco", trim: pue ? B.wood : B.trim, flat: true } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK, grand = W >= 15.5, one = st < 2, side = q.towerSide || (ctx.hash(0x6502) < 0.5 ? -1 : 1);
      const d = grand ? 2.7 : 2.1, bw = grand ? Math.min(W * 0.27, 7) : Math.min(3.6, W / 2 - 2.1), ba = side * (W / 2 - bw / 2 + 0.15), bd = d + 0.25, lay = pue ? "adobe" : "stucco";
      H.set({ low: !grand, reach: { f: bd + 0.8, r: 0.9, l: 0.9, b: 0.9 }, rise: 2.5 });
      const inB = (a) => Math.abs(a - ba) < bw / 2 + 0.5;
      for (let k = 0; k < st; k++) {
        const g = { w: 1.05, sill: 0.85, head: Math.min(FH - 0.75, 2.45), margin: 1.5 };
        H.row("f", k, Object.assign({ per: grand ? 3.1 : 2.7, odd: true }, g, { skip: inB })); H.win("f", k, ba, Math.min(1.7, bw - 1.4), 0.75, 2.4, { hid: true }); H.row("b", k, Object.assign({ per: 3.6 }, g)); for (const f of ["l", "r"]) H.row(f, k, Object.assign({ per: 4.1 }, g));
      }
      H.tint(q.door || (pue ? B.blue : 0x5a3a26), 0x2a211a);
      H.paint(function (S) {
        // a wall's head: a soft roll of adobe, or courses of burnt brick
        const head = function (R, y, cl) { if (pue) S.sweep(R, y, [[0, 0], [-0.08, 0.12], [-0.21, 0.17], [-0.34, 0.12], [-0.42, 0], [-0.42, -0.3]], lay, body, { closed: cl, open: true }); else { S.sweep(R, y - 0.02, [[-0.36, -0.3], [0, 0], [0.05, 0], [0.05, 0.09], [0.02, 0.09], [0.02, 0.16], [0.08, 0.17], [0.08, 0.26], [-0.36, 0.26]], "brick", B.cope, { closed: cl }); S.eaves(R, cl, y + 0.17, 0.02, { dentils: B.cope, soffit: B.cope, fasciaH: 0.02 }); } };
        const parY = top + (one ? 0.95 : 0.8), e = SK, R0 = [[-W / 2 - e, e], [W / 2 + e, e], [W / 2 + e, -D - e], [-W / 2 - e, -D - e]];
        H.wall(-0.25, parY, lay, body, { rev: sh(body, 0.92) }); head(R0, parY, true); const RI = R0.map((p) => [p[0] - Math.sign(p[0]) * 0.36, p[1] > -D / 2 ? p[1] - 0.36 : p[1] + 0.36]); S.sweep(RI.slice().reverse(), top + 0.1, [[0, 0], [0, parY - top - 0.1]], lay, sh(body, 0.94), { closed: true, open: true }); S.floor([RI[3], RI[2], RI[1], RI[0]], top + 0.12, "gravel", 0xb3a488);
        for (const b of [[-W / 2, W / 2, SK - 0.36, SK], [-W / 2, W / 2, -D - SK, -D - SK + 0.36], [-W / 2 - SK, -W / 2 - SK + 0.36, -D, 0], [W / 2 + SK - 0.36, W / 2 + SK, -D, 0]]) H.solid(b[0], b[1], top, parY, b[2], b[3]);
        if (B.dado != null) H.ring(-0.25, [[0.04, 0], [0.04, 1.05], [0, 1.08]], lay, B.dado); else H.ring(-0.25, [[0.16, 0], [0.08, 0.5], [0, 0.95]], lay, sh(body, 0.94));
        const viga = function (a0, a1, y, c, n, r) { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + 0.5) / n; S.rod([a, y, c - 0.1], [a, y + (hashy(i, a) - 0.5) * 0.03, c + 0.42 + hashy(a, i) * 0.2], r || 0.1, 8, "wood", sh(B.wood, 0.9 + 0.2 * hashy(i, 7))); } };
        const hashy = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
        if (pue) for (const f of ["l", "r", "b"]) H.on(f, function () { const s = H.faces[f].span; viga(-s / 2 + 0.6, s / 2 - 0.6, top + 0.28, SK, Math.round(s / 1.15)); }); if (!one) H.on("f", function () { if (pue) viga(-W / 2 + 0.6, W / 2 - 0.6, top + 0.28, SK, Math.round(W / 1.15)); });
        H.each(function (p) {
          if (p.hid && p.f === "f") return;
          if (pue) { S.box(p.t0 - 0.28, p.t1 + 0.28, p.y1, p.y1 + 0.24, SK - 0.08, SK + 0.05, "wood", B.wood, "k"); S.box(p.t0 - 0.1, p.t1 + 0.1, p.y0 - 0.1, p.y0, SK - 0.06, SK + 0.12, "wood", B.wood, "k"); if (p.f !== "f") S.shutters(p, SK, B.blue, { off: 0.06, w: 0.46 }); }
          else { S.surround(p, SK, 0.13, 0.05, B.trim, { sill: true, hood: "gable", consoles: false, frieze: 0.04, hoodD: 0.12 }); }
        });
        // ---- the block that stands forward on one side
        const x0 = ba - bw / 2, x1 = ba + bw / 2, by = (one ? top + 0.35 : FH + 0.75), wn = [[ba, Math.min(1.7, bw - 1.4), 0.75, 2.4]];
        S.wall(x0, x1, -0.25, by, wn.map((w) => ({ t0: w[0] - w[1] / 2, t1: w[0] + w[1] / 2, y0: w[2], y1: w[3], rev: 0.28 })), bd, lay, body, { revCol: sh(body, 0.92) }); for (const s of [0, 1]) S.box(s ? x1 - 0.02 : x0, s ? x1 : x0 + 0.02, -0.25, by, 0, bd - 0.001, lay, body, "tbk" + (s ? "l" : "r")); H.solid(x0, x1, -0.2, by, 0, bd);
        for (const w of wn) { const h = { t0: w[0] - w[1] / 2, t1: w[0] + w[1] / 2, y0: w[2], y1: w[3] }; S.sash(h.t0, h.t1, h.y0, h.y1, bd, { deep: 0.24, frame: pue ? B.blue : B.trim, nx: 4, ny: 3, sill: false }); if (pue) { S.box(h.t0 - 0.3, h.t1 + 0.3, h.y1, h.y1 + 0.26, bd - 0.1, bd + 0.05, "wood", B.wood, "k"); S.box(h.t0 - 0.12, h.t1 + 0.12, h.y0 - 0.1, h.y0, bd - 0.1, bd + 0.12, "wood", B.wood, "k"); } else S.surround(h, bd, 0.13, 0.05, B.trim, { sill: true, hood: "gable", consoles: false, frieze: 0.04, hoodD: 0.12 }); }
        head([[x0, 0], [x0, bd], [x1, bd], [x1, 0]], by, false); S.floor([[x0, SK], [x1, SK], [x1, bd - 0.05], [x0, bd - 0.05]].reverse(), by - 0.12, "gravel", 0xb3a488); H.plat(x0, x1, 0, bd, by - 0.12); if (pue) viga(x0 + 0.5, x1 - 0.5, by - 0.42, bd, Math.max(2, Math.round((bw - 1) / 0.9)));
        if (pue && grand) for (const s of [-1, 1]) if (s !== side) { const c = [[0.7, 0], [0.55, 1.2], [0.2, 2.6], [0, 3.0]]; for (let i = 0; i + 1 < c.length; i++) { const xw = s * (W / 2 + SK); S.box(Math.min(xw, xw - s * 0.9), Math.max(xw, xw - s * 0.9), c[i][1] - (i ? 0 : 0.25), c[i + 1][1], SK, SK + c[i][0], lay, body, "k"); } H.solid(Math.min(s * W / 2, s * (W / 2 - 0.9)), Math.max(s * W / 2, s * (W / 2 - 0.9)), 0, 1.4, 0, 0.7); }
        // ---- a higher room on the roof, set back, and the stack
        const uw = W * (one ? 0.42 : 0.5), ua = -side * W * 0.12, u0 = ua - uw / 2, u1 = ua + uw / 2, uy = top + (one ? 1.75 : 2.5); if (grand || !one || pue) { S.box(u0, u1, top, uy, -D * 0.78, -D * 0.22, lay, body, "tb"); const UR = [[u0, -D * 0.22], [u1, -D * 0.22], [u1, -D * 0.78], [u0, -D * 0.78]]; head(UR, uy, true); S.floor([[u0 + 0.3, -D * 0.78 + 0.3], [u1 - 0.3, -D * 0.78 + 0.3], [u1 - 0.3, -D * 0.22 - 0.3], [u0 + 0.3, -D * 0.22 - 0.3]].reverse(), uy - 0.1, "gravel", 0xb3a488); if (!one) for (const x of [-0.28, 0, 0.28]) { const h = { t0: ua + x * uw - 0.5, t1: ua + x * uw + 0.5, y0: top + 0.95, y1: top + 1.85 }; S.sash(h.t0, h.t1, h.y0, h.y1, -D * 0.22 + 0.06, { deep: 0.05, frame: pue ? B.blue : B.trim, nx: 2, ny: 2, sill: true, sillCol: B.trim }); if (pue) S.box(h.t0 - 0.2, h.t1 + 0.2, h.y1, h.y1 + 0.2, -D * 0.22, -D * 0.22 + 0.08, "wood", B.wood, "k"); } if (pue) S.turn(ua, -D * 0.22, 0, function () { viga(-uw / 2 + 0.4, uw / 2 - 0.4, uy - 0.35, 0, Math.round(uw / 1.1)); }); H.mass(u0, u1, top, uy, -D * 0.78, -D * 0.22); }
        for (const s of grand ? [-1, 1] : [1]) { const cx = s * W * 0.34, cc = -D * 0.6, y1 = uy + 0.6; if (pue) { S.lathe(cx, cc, top, [[0.62, 0], [0.55, (y1 - top) * 0.5], [0.42, y1 - top - 0.15], [0.3, y1 - top], [0.22, y1 - top + 0.02]], 12, lay, body); S.lathe(cx, cc, y1 + 0.02, [[0.17, 0], [0.15, 0.3], [0.19, 0.34], [0.19, 0.4]], 10, "plain", 0x8a4e36); } else S.chimney(cx, cc, top, y1, 0.85, 0.6, "stucco", body, { cap: B.cope, pots: 2, band: false }); }
        // ---- the portal: posts under carved corbels, a beam, vigas through it, a flat earth or tiled roof
        const p0 = side > 0 ? -W / 2 + (grand ? 1.1 : 0.1) : x1, p1 = side > 0 ? x0 : W / 2 - (grand ? 1.1 : 0.1), py = Math.min(FH - 0.35, 2.95), z = d - 0.3, m = Math.max(2, Math.round((p1 - p0) / 2.8)), xs = Array.from({ length: m + 1 }, (_, i) => p0 + (p1 - p0) * i / m).map((x, i) => i === 0 ? x + 0.2 : i === m ? x - 0.2 : x).map((x) => Math.abs(x) < 1.25 ? (x < 0 ? -1.35 : 1.35) : x);
        S.box(p0, p1, -0.25, 0.14, 0, d + 0.1, "flags", 0xb08a68, "bk"); H.plat(p0, p1, 0, d + 0.1, 0.14); H.steps(-1.5, 1.5, d + 0.1, -0.05, 0.14, "slab", 0xb89a78, {});
        for (const x of xs) { if (pue) { S.rod([x, 0.14, z], [x, py - 0.42, z], 0.15, 12, "wood", B.wood); S.box(x - 0.24, x + 0.24, 0.14, 0.34, z - 0.24, z + 0.24, "slab", 0xa08a70, "b"); S.box(x - 0.34, x + 0.34, py - 0.42, py - 0.3, z - 0.13, z + 0.13, "wood", B.wood); S.box(x - 0.58, x + 0.58, py - 0.3, py - 0.14, z - 0.13, z + 0.13, "wood", B.wood); } else { S.box(x - 0.12, x + 0.12, 0.14, py - 0.14, z - 0.12, z + 0.12, "plain", B.trim, "bt"); for (const y of [0.14, py - 0.34]) { S.box(x - 0.17, x + 0.17, y, y + 0.18, z - 0.17, z + 0.17, "plain", B.trim, "b"); } S.box(x - 0.15, x + 0.15, py - 0.52, py - 0.46, z - 0.15, z + 0.15, "plain", B.trim); } H.solid(x - 0.17, x + 0.17, 0, py, z - 0.17, z + 0.17); }
        const bc = pue ? B.wood : B.trim; S.box(p0, p1, py - 0.14, py + 0.14, z - 0.15, z + 0.15, pue ? "wood" : "plain", bc); const nv = Math.round((p1 - p0) / 0.62); for (let i = 0; i < nv; i++) { const a = p0 + (p1 - p0) * (i + 0.5) / nv; if (pue) S.rod([a, py + 0.24, 0], [a, py + 0.24, d + 0.42], 0.095, 8, "wood", sh(B.wood, 1.1)); else S.box(a - 0.06, a + 0.06, py + 0.14, py + 0.32, 0, d + 0.1, "wood", B.wood, "kt"); }
        S.box(p0, p1, py + 0.33, py + 0.42, 0, d + 0.05, "boards", sh(B.wood, 1.15), "k"); S.box(p0, p1, py + 0.42, py + 0.72, d - 0.28, d + 0.05, lay, body, "b"); H.solid(p0, p1, py + 0.42, py + 0.72, d - 0.28, d + 0.05); if (!pue) S.sweep([[p0, 0], [p0, d + 0.05], [p1, d + 0.05], [p1, 0]], py + 0.72, [[-0.33, 0], [0.04, 0], [0.04, 0.09], [0.08, 0.1], [0.08, 0.18], [-0.33, 0.18]], "brick", B.cope, { open: true }); S.floor([[p0, 0], [p1, 0], [p1, d - 0.25], [p0, d - 0.25]].reverse(), py + 0.46, "gravel", 0xb3a488); H.plat(p0, p1, 0, d, py + 0.46);
        H.lamp(0, 2.55, 1.2, 0.09, py + 0.36);
        // strings of drying chillies by the door, a ladder to the roof
        if (pue && !EK.lite) { for (const s of [-1, 1]) for (let i = 0; i < 9; i++) S.blob(s * 1.42 + Math.sin(i * 2.1) * 0.05, 2.2 - i * 0.1, SK + 0.1, 0.085 - i * 0.003, 0.09, 0x8f2a1e, i + s * 5, { rough: 0.5 }); const la = ba - side * bw * 0.25; for (const s of [-0.24, 0.24]) S.rod([la + s, by - 0.1, bd - 0.5], [la + s, by + 1.9, SK + 0.3], 0.045, 6, "wood", B.wood); for (let i = 0; i < 6; i++) { const t = (i + 0.7) / 6.6; S.rod([la - 0.3, by - 0.1 + 2 * t, bd - 0.5 + (SK + 0.8 - bd) * t], [la + 0.3, by - 0.1 + 2 * t, bd - 0.5 + (SK + 0.8 - bd) * t], 0.03, 6, "wood", B.wood); } }
      });
      H.doorcase({ kind: "plain", col: pue ? B.wood : B.trim, side: false, transom: pue ? 0 : 0.3, w: 0.2, ped: pue ? null : "gable" });
    },
  });
})();

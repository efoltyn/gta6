/* ============================================================
   city/facades/greekrev.js — "Greek Revival": the temple-front house,
   1820-1860.

     • a narrow house turns its GABLE to the street as a pediment over a
       full-width portico; a wide one stands five or seven bays under a hip
       roof with the temple front on its middle
     • a wide plain ENTABLATURE round the whole house, corner pilasters
     • tall 6-over-6 sash, a door with sidelights under a fanlight
     • white, with black-green shutters
   Drawn with city/facades/estate_kit.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;
  const WHITE = [0xe4e0d4, 0xded8c6, 0xdfd2a4, 0xd9d6ce], ROOF = [0x4a4f55, 0x55524c, 0x464a4e];

  CBZ.registerFacade("greekrev", {
    label: "Greek Revival",
    structure: "masonry",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F, spec) {
      const EK = CBZ.greatHouse; if (!EK || !EK.house) return;
      spec = spec || {};
      const pk = (s, L) => L[Math.min(L.length - 1, (ctx.hash(s) * L.length) | 0)], P = EK.prof;
      const white = spec.body || pk(0x6e01, WHITE), roof = spec.roof || pk(0x6e02, ROOF), wallC = spec.wall || white, lay = spec.lay || "stucco";
      const H = EK.house(ctx, { keep: spec && spec.keep, wall: wallC, roof: roof, win: "sash", frame: 0xece8dc, own: { lay: spec && spec.lay || "stucco", trim: 0xece8dc, rl: "slate" } }), W = H.W, D = H.D, FH = H.FH, st = H.st, top = H.top, SK = H.SK;
      const grand = W >= 15.5, dep = Math.max(2.2, Math.min(3.6, W * 0.16)), order = spec.order || (grand ? "ionic" : pk(0x6e05, ["doric", "tuscan"])), shut = spec.shutters === false || spec.shutters == null && ctx.hash(0x6e03) > 0.6 ? null : spec.shut || 0x23382c;
      const eh = Math.max(0.75, Math.min(1.05, FH * 0.29)), y1 = top - eh * 0.36, plate = y1 + eh * 1.12, deck = grand ? 0.46 : 0.14;
      const pw = grand ? Math.min(W * 0.5, 12.5) : W + 0.1, nC = spec.columns || (W < 9.5 ? 4 : grand && pw > 11 ? 6 : W > 12 ? 6 : 4), r = Math.min(0.4, Math.max(0.19, (y1 - deck) / 17.5));
      H.set({ low: !grand, reach: { f: dep + 1.1, r: 0.5, l: 0.5, b: 0.5 }, rise: grand ? 3 : W * 0.2 });

      const ww = grand ? 1.15 : 1.0, bays = Math.max(1, Math.round(W / (grand ? 3.3 : 2.7)));
      for (let k = 0; k < st; k++) {
        const g = { w: ww, sill: k ? 0.62 : 0.42, head: Math.min(FH - 0.42, k ? 2.55 : 2.75), margin: 1.35 };
        H.row("f", k, Object.assign({ n: bays | 1 }, g)); H.row("b", k, Object.assign({ n: bays }, g));
        H.row("l", k, Object.assign({ per: 3 }, g)); H.row("r", k, Object.assign({ per: 3 }, g));
      }
      H.tint(spec.door || 0x23382c);
      H.paint(function (S) {
        H.wall(-0.25, plate - 0.02, lay, wallC, { rev: white });
        H.ring(-0.25, P.base(0.62, 0.09), "ashlar", EK.shade(white, 0.86));
        // corner pilasters, the entablature round the house
        for (const k of ["f", "r", "b", "l"]) H.on(k, function () { const e = H.faces[k].span / 2 + SK; for (const s of [-1, 1]) S.pilaster(s * (e - 0.27), 0.54, 0.37, y1, SK, 0.07, white); });
        H.ring(y1, [[0, 0], [0.05, 0], [0.05, eh * 0.26], [0.09, eh * 0.28], [0.09, eh * 0.33], [0.04, eh * 0.36], [0.04, eh * 0.7]], "plain", white, { c: SK });
        H.ring(y1 + eh * 0.7, P.cornice(eh * 0.42, 0.42), "plain", white, { c: SK });
        H.on("f", function () { S.eaves([[-W / 2 - SK, SK], [W / 2 + SK, SK], [W / 2 + SK, -D - SK], [-W / 2 - SK, -D - SK]], true, y1 + eh * 0.74 + 0.13, 0.06, { dentils: white, soffit: white, fasciaH: 0.02 }); });
        H.each(function (p) {
          S.surround(p, SK, 0.13, 0.05, white, { sill: true, hood: grand && p.k === 0 ? "flat" : null, consoles: !S.low, hoodD: 0.24, frieze: 0.1 });
          if (shut != null && (p.f === "f" || p.f === "b" || !EK.lite)) S.shutters(p, SK, shut, { off: 0.16, w: Math.min(0.46, ww * 0.42) });
        });
        const steps = "wide";
        if (grand) {
          H.portico({ w: pw, n: nC, d: dep, y1: y1, ent: eh, order: order, r: r, col: white, ped: 0.40, back: 5, roof: ["seam", EK.shade(roof, 1.1)], oculus: 0.42, deck: 0.14, steps: steps, floor: ["slab", 0xd2cbb8] });
          const ry = H.hip(plate, [[-0.45, 0.09], [0, 0.28], [D * 0.27, D * 0.27 * 0.62]], "slate", roof, { hips: EK.shade(roof, 1.25), eave: false, flat: EK.shade(roof, 0.9) }), i = D * 0.27 + 0.18;
          S.balustrade([[-W / 2 + i, -i], [W / 2 - i, -i], [W / 2 - i, -D + i], [-W / 2 + i, -D + i]], ry + 0.02, 0.95, white, { closed: true, bay: 2.6 });
          if (spec.cupola !== false && W > 20) H.cupola(0, -D / 2, ry + 0.1, 2.6, { col: white, roofCol: spec.dome || 0x5f8f7c, h: 1.9, sink: 0.2 });
          for (const s of [-1, 1]) S.chimney(s * (W / 2 - i - 1.1), -D * 0.5, ry - 1.4, ry + 2.3, 1.25, 0.8, "brick", 0xa05a44, { cap: white, pots: 3 });
        } else {
          const base = 0.05, rs = (W / 2 + 0.4) * 0.42;
          H.portico({ w: W + 0.12, n: nC, d: dep, y1: y1, ent: eh, order: order, r: r, col: white, deck: 0.14, steps: null, floor: ["boards", 0x8f8a80], antae: false });
          S.gable(-W / 2 - SK, W / 2 + SK, -D - SK, dep - 0.42, plate - 0.02, rs, spec.roofLay || "slate", roof, { over: 0.44, verge: 0.5, vergeB: 0.44, trim: white, soffit: white, wallLay: "plain", wallCol: EK.shade(white, 0.97), wallC: 0.02, caps: EK.shade(roof, 1.2), board: 0.3 });
          for (let q = 0; q < 5; q++) { const e = (W / 2) * (q + 0.5) / 5; H.mass(-W / 2 + e, W / 2 - e, plate - 0.1, plate + rs * (q + 0.5) / 5, -D, 0); }
          if (rs > 1.25) { const oy = plate + rs * 0.36, R = Math.min(0.42, rs * 0.2); S.sash(-R, R, oy - R, oy + R, dep - 0.34, { arch: R, nx: 2, ny: 2, sill: false, frame: white, room: false, deep: 0.03 }); S.rake(EK.arc(0, oy, R, Math.PI, -Math.PI, 16).slice(0, -1), dep - 0.4, P.archi(0.12, 0.09), "plain", white, { closed: true }); }
          for (const s of D > 9 ? [-1, 1] : [1]) S.chimney(s * W * 0.22, -D * (0.5 + s * 0.22), plate, plate + rs + 0.9, 0.95, 0.62, "brick", 0xa05a44, { cap: white, pots: 2 });
        }
        H.doorcase({ kind: grand ? "aedicule" : "plain", col: white, side: true, fan: grand && FH > 3.4 ? 0.5 : 0, transom: grand && FH > 3.4 ? 0 : 0.3, w: 0.2, pw: 0.36, ent: 0.3, lamps: true, ped: grand ? "flat" : null });
        if (grand) H.on("f", function () { S.railing([[-1.7, SK], [-1.7, SK + 0.8], [1.7, SK + 0.8], [1.7, SK]], FH + 0.06, 0.95, 0x24272a, { scroll: true }); S.box(-1.8, 1.8, FH - 0.08, FH + 0.06, 0, SK + 0.9, "plain", white, "k"); for (const x of [-1.5, -0.5, 0.5, 1.5]) S.console(x, FH - 0.08, 0.07, 0.4, 0.75, white); });
      });
    },
  });
})();

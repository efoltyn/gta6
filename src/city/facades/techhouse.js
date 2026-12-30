/* ============================================================
   city/facades/techhouse.js — "Modern House": the contemporary house,
   2005-today.

   WHAT IT IS (the references: renderahouse.com "Modern House Design",
   houzz.co.uk "House Exterior with Wood Cladding and a Flat Roof",
   familyhomeinspo.com "Modern House Exterior Flat Roof Designs"):
     • FLAT roofs with a thin metal coping, or a roof plate that oversails
       one side as a canopy
     • a TWO-MATERIAL facade: a heavy base (white render / dark brick) and a
       light, warm top (vertical TIMBER battens / dark standing-seam metal)
     • big FLOOR-TO-CEILING glass in slim dark frames, narrow vertical slots
       on the private sides
     • a deep PICTURE-FRAME box (a projecting surround) round the main upper
       window, a cantilevered entrance canopy
     • a neutral palette — white, grey, charcoal, cedar — and flush
       garage doors

   Built with the one carpentry in city/facades/house_parts.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const RENDER = [0xe8e8e4, 0xdedbd4, 0xd2d0cb, 0x3a3c3f];
  const TIMBER = [0x8a6a4a, 0x9c7b56, 0x6e5640, 0x7d6650];
  const METAL = [0x2c2f33, 0x3a3d40, 0x4a4c4e];

  CBZ.registerFacade("techhouse", {
    label: "Modern House",
    structure: "glassbox",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 3,
    build: function (ctx, F, spec) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F);
      const FH = H.FH, ST = H.ST, rTop = H.rTop, df = H.df, S = df.span;
      const render = H.pick(0x7e01, RENDER), dark = render < 0x808080;
      const timber = spec && spec.timberHex != null ? spec.timberHex : H.pick(0x7e02, TIMBER);
      const metal = H.pick(0x7e03, METAL);
      const topMetal = H.hash(0x7e04) < 0.35;                 // dark metal top instead of timber
      const top = topMetal ? metal : timber, topD = HP.shade(top, 0.78);
      const SK = 0.06;
      /* a single-storey one used to get NO second material at all: a bare
         rendered box with a canopy. It changes material above the window
         heads instead, so the timber (or the metal) is a deep band under the
         roof, and it gets the picture frame and a roof plate too. */
      const split = ST >= 2 ? FH : 2.78;                       // the material change

      H.publish({ body: render, trim: metal, roof: metal, flat: true, wear: H.wear, mat: "stucco" });

      // ---- THE OPENINGS: wide glass to the street, slots elsewhere ------------------
      const holes = [];
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      const frameT = H.sign(0x7e05) * Math.min(S * 0.18, Math.max(0, S / 2 - 2.6));
      for (const f of H.faces) {
        const front = f.s === df.s;
        for (let k = 0; k < ST; k++) {
          if (front && k >= 1 && k === ST - 1) {
            holes.push(H.win(f, k, frameT, HP.clamp(S * 0.38, 2.4, 4.6), 0.6, 2.7));
            continue;
          }
          const row = H.row(f, k, front ? { per: 4.0, w: 2.4, sill: 0.6, head: 2.7, margin: 1.0 } : { per: 2.6, w: 0.7, sill: 0.6, head: 2.7, margin: 0.9 });
          for (const op of row) holes.push(op);
        }
      }
      H.hang(holes);

      // ---- THE WALLS: render below, battens or metal above, a parapet coping ---------
      const parTop = rTop + H.PP + 0.18;
      const yS = split > 0 ? split : parTop;
      H.skinAll(0.15, yS, holes, render, SK, { mat: "stucco", foot: true, eave: false });
      if (split > 0) {
        H.skinAll(yS, parTop, holes, HP.shade(top, topMetal ? 1 : 0.94), SK, { mat: topMetal ? "seam" : "plank", foot: false, eave: false });
        if (!topMetal) H.cornerBoards(yS + 0.04, parTop, 0.05, SK + 0.02, topD);
        H.belt(yS - 0.06, yS + 0.04, holes, SK + 0.05, metal);           // a shadow-gap reveal at the change
      }
      H.belt(-0.3, 0.15, holes, SK + 0.02, 0x5a5a58);
      H.belt(parTop, parTop + 0.06, [], SK + 0.08, metal);                // the coping
      if (ST === 1) {
        // the roof plate oversails the street side, and a dark fascia rings the house under it
        H.belt(parTop - 0.28, parTop, [], SK + 0.1, metal);
        H.fb(df, -S / 2 - 0.35, S / 2 + 0.35, parTop - 0.06, parTop + 0.08, 0, 0.95, metal);
      }
      // the roof deck the coping rings, and a solar array on it
      H.ab(-H.W / 2 + 0.2, H.W / 2 - 0.2, rTop + 0.02, rTop + 0.12, -H.D / 2 + 0.2, H.D / 2 - 0.2, 0x6c6e6c);
      if ((spec && spec.solar) || H.hash(0x7e06) < 0.55) {
        const n = ctx.grid ? 0 : Math.max(1, Math.floor((H.W - 2) / 1.8));
        // what it stands on: a rail under its low edge and one under its high
        // edge, legs to the deck at every seam (the panels hung over the roof)
        const xa = -H.W / 2 + 0.95, deck = rTop + 0.12;
        for (const [z, y] of n ? [[-0.7, rTop + 0.35], [0.66, rTop + 0.53]] : []) {
          H.ab(xa, xa + n * 1.8, y - 0.06, y, z, z + 0.06, 0x9a9da0);
          for (let i = 0; i <= n; i++) { const x = xa + i * 1.8, k = i === n ? -0.05 : 0; H.ab(x + k, x + k + 0.05, deck, y - 0.06, z, z + 0.05, 0x9a9da0); }
        }
        for (let i = 0; i < n; i++) {
          const x = -H.W / 2 + 1.0 + 0.85 + i * 1.8;
          if (H.free) {
            // one framed panel, tilted; its cells' silver lines
            const y0 = rTop + 0.36, y1 = rTop + 0.6, z0 = -0.92, z1 = 0.9, q = function (a, b, c, d, l, col) { const Y = function (z) { return y0 + (y1 - y0) * (z - z0) / (z1 - z0) + l; }; H.mesh.poly([[a, Y(c), c], [b, Y(c), c], [b, Y(d), d], [a, Y(d), d]], [0, 1, -0.13], col); };
            q(x - 0.85, x + 0.85, z0, z1, 0, 0xb4b8ba); q(x - 0.82, x + 0.82, z0 + 0.03, z1 - 0.03, 0.006, 0x17202c);
            for (const u of [-0.41, 0, 0.41]) q(x + u - 0.006, x + u + 0.006, z0 + 0.03, z1 - 0.03, 0.011, 0x6f7a86);
            for (const v of [-0.3, 0.3]) q(x - 0.82, x + 0.82, v - 0.006, v + 0.006, 0.011, 0x6f7a86);
            H.mesh.poly([[x - 0.85, y0 - 0.045, z0], [x + 0.85, y0 - 0.045, z0], [x + 0.85, y0, z0], [x - 0.85, y0, z0]], [0, 0, -1], 0x8f9396);
            H.mesh.poly([[x - 0.85, y1 - 0.045, z1], [x + 0.85, y1 - 0.045, z1], [x + 0.85, y1, z1], [x - 0.85, y1, z1]], [0, 0, 1], 0x8f9396);
            H.mesh.poly([[x - 0.85, y0 - 0.02, z0], [x + 0.85, y0 - 0.02, z0], [x + 0.85, y1 - 0.02, z1], [x - 0.85, y1 - 0.02, z1]], [0, -1, 0], 0x55585a);
          } else for (let j = 0; j < 4; j++) H.ab(x - 0.8, x + 0.8, rTop + 0.35 + j * 0.06, rTop + 0.41 + j * 0.06, -0.9 + j * 0.45, -0.45 + j * 0.45, 0x1c2632);
        }
      }

      // ---- THE PICTURE FRAME round the big upper window -------------------------------
      for (const op of holes) {
        if (op.door) continue;
        const f = op.f, big = op.t1 - op.t0 > 2.2 && (op.k >= 1 || (ST === 1 && f.s === df.s));
        if (big) {
          const fw = 0.26, d0 = SK - 0.01, d1 = SK + 0.7;
          H.fb(f, op.t0 - fw, op.t0 - 0.015, op.y0 - fw, op.y1 + fw, d0, d1, dark ? 0xd8d6d0 : metal);
          H.fb(f, op.t1 + 0.015, op.t1 + fw, op.y0 - fw, op.y1 + fw, d0, d1, dark ? 0xd8d6d0 : metal);
          H.fb(f, op.t0 - fw, op.t1 + fw, op.y1 + 0.015, op.y1 + fw, d0, d1, dark ? 0xd8d6d0 : metal);
          H.fb(f, op.t0 - fw, op.t1 + fw, op.y0 - fw, op.y0 - 0.015, d0, d1, dark ? 0xd8d6d0 : metal);
        } else {
          // a flush steel sill, nothing else: the glass is the ornament
          H.fb(f, op.t0 - 0.03, op.t1 + 0.03, op.y0 - 0.06, op.y0 - 0.015, SK - 0.01, SK + 0.05, metal);
          for (const e of [[op.t0 - 0.022, op.t0 + 0.003], [op.t1 - 0.003, op.t1 + 0.022]]) H.mb(f, e[0], e[1], op.y0 - 0.015, op.y1 + 0.022, SK - 0.02, SK + 0.016, metal);
          H.mb(f, op.t0, op.t1, op.y1 - 0.003, op.y1 + 0.022, SK - 0.02, SK + 0.016, metal);
        }
      }

      // ---- THE ENTRANCE: a cantilevered canopy, a flush pivot door, a timber soffit ----
      H.doorColour(dark ? timber : metal);
      if (!H.noDoor && !H.driveIn) {
        const cy = Math.min(FH - 0.25, 2.95), cw = Math.max(H.doorW + 2.2, 3.4), cd = 1.6;
        H.fb(df, -cw / 2, cw / 2, cy, cy + 0.22, 0, cd, render === 0x3a3c3f ? 0xd8d6d0 : HP.shade(render, 0.95));
        H.fb(df, -cw / 2 + 0.04, cw / 2 - 0.04, cy - 0.03, cy, 0.02, cd - 0.04, timber);
        H.fix(df, "downlight", -0.6, cy - 0.03, cd * 0.55);
        H.fix(df, "downlight", 0.6, cy - 0.03, cd * 0.55);
        H.fb(df, -H.doorW / 2 - 0.5, H.doorW / 2 + 0.5, -0.3, H.DECK, 0, 1.2, 0x8a8a86);    // a concrete threshold slab
        H.platF(df, -H.doorW / 2 - 0.5, H.doorW / 2 + 0.5, 0, 1.2, H.DECK);
        H.fb(df, -H.doorW / 2 - 0.06, -H.doorW / 2 - 0.01, 0.1, H.doorH + 0.06, SK - 0.02, SK + 0.03, metal);
        H.fb(df, H.doorW / 2 + 0.01, H.doorW / 2 + 0.06, 0.1, H.doorH + 0.06, SK - 0.02, SK + 0.03, metal);
        H.fb(df, -H.doorW / 2 - 0.06, H.doorW / 2 + 0.06, H.doorH + 0.02, H.doorH + 0.07, SK - 0.02, SK + 0.03, metal);
        if (H.free) {
          // the canopy's soffit is boarded, the wall beside the door is slatted, a trough of grasses by it
          const sg = H.sign(0x7e07), a = sg * (H.doorW / 2 + 0.3), b = sg * (cw / 2 - 0.05), l0 = Math.min(a, b), l1 = Math.max(a, b), n = Math.max(3, Math.round((l1 - l0) / 0.115));
          const free = !holes.some(function (h) { return !h.door && h.s === df.s && h.k === 0 && h.t1 > l0 && h.t0 < l1; });
          if (free) { H.mb(df, l0, l1, 0.16, cy - 0.03, SK, SK + 0.012, 0x23211f); for (let i = 0; i < n; i++) { const t = l0 + (l1 - l0) * (i + 0.5) / n; H.mb(df, t - 0.032, t + 0.032, 0.16, cy - 0.03, SK + 0.012, SK + 0.06, HP.shade(timber, 0.88 + 0.2 * H.hash(0x7e40 + i))); } }
          for (let i = 1; i < 9; i++) H.mb(df, -cw / 2 + 0.05, cw / 2 - 0.05, cy - 0.034, cy - 0.03, cd * i / 9 - 0.006, cd * i / 9 + 0.006, HP.shade(timber, 0.45));
          H.mb(df, -cw / 2 - 0.012, cw / 2 + 0.012, cy + 0.17, cy + 0.235, -0.01, cd + 0.012, metal);
          const p0 = sg * (H.doorW / 2 + 0.62), p1 = sg * (H.doorW / 2 + 1.75), t0 = Math.min(p0, p1), t1 = Math.max(p0, p1), c = dark ? 0xb8b5ac : 0x55565a;
          H.mb(df, t0, t1, -0.05, 0.46, SK + 0.12, SK + 0.5, c); H.mb(df, t0 + 0.03, t1 - 0.03, 0.44, 0.464, SK + 0.15, SK + 0.47, 0x3c2f22);
          H.solidF(df, t0, t1, 0, 0.5, SK + 0.12, SK + 0.5);
          for (let i = 0; i < 9; i++) { const t = t0 + 0.1 + (t1 - t0 - 0.2) * i / 8, h = 0.3 + 0.2 * H.hash(0x7e60 + i), d = 0.1 * (H.hash(0x7e70 + i) - 0.5), o = SK + 0.25 + 0.12 * (i % 2); H.mesh.tube(H.at(df, t, 0.45, o), H.at(df, t + d, 0.45 + h, o + 0.05), 0.055, 0.03, HP.shade(0x7d8a4e, 0.8 + 0.05 * i), 4); }
          H.busy.push({ s: df.s, t0: Math.min(l0, t0), t1: Math.max(l1, t1), y0: 0, y1: cy });
        }
        H.doorstep(SK, { side: H.sign(0x7e07), box: false, pot: false, y: H.DECK });
      }
      // a hidden gutter's outlet at two corners: a square steel pipe down the render
      if (H.free && !ctx.grid) H.late(function (hs) {
        let n = 0;
        for (const f of H.faces) for (const sg of [-1, 1]) {
          const t = sg * (f.span / 2 - 0.22);
          if (n >= 2 || f.horiz === df.horiz || hs.some(function (h) { return h.s === f.s && t + 0.1 > h.t0 - 0.05 && t - 0.1 < h.t1 + 0.05; })) continue;
          if (sg !== (n ? 1 : -1)) continue;
          n++;
          H.mb(f, t - 0.13, t + 0.13, parTop - 0.42, parTop - 0.14, SK, SK + 0.17, metal);
          H.mb(f, t - 0.045, t + 0.045, 0.1, parTop - 0.42, SK + 0.02, SK + 0.11, metal);
          for (const y of [parTop * 0.3, parTop * 0.62]) H.mb(f, t - 0.07, t + 0.07, y, y + 0.03, SK, SK + 0.118, HP.shade(metal, 1.2));
        }
      });
      H.utilities(SK);
    },
  });
})();

/* ============================================================
   city/facades/ranch.js — "Ranch": the American ranch house, 1940-1975.

   WHAT A RANCH IS (the references: Wikipedia "Ranch-style house",
   maverickframe.com ranch-style house, homesandgardens.com "What is a
   ranch-style house", rigov.org Ranch):
     • LONG and LOW: one storey, the ridge parallel to the street, a LOW
       pitch (4:12-5:12, ~20 deg), a WIDE EAVE (0.6-0.8 m) with a deep fascia
     • a big PICTURE WINDOW in the living room beside the door, smaller
       bedroom windows set HIGH (ribbon windows), little ornament
     • an ATTACHED GARAGE at one end of the front
     • mixed cladding: a BRICK wainscot / base, siding or BOARD-AND-BATTEN
       above, decorative shutters on some
     • a small recessed or shed-roofed entry porch on simple posts
     • a broad low brick CHIMNEY
     • tract colours: beige, sage, grey-blue, taupe, barn red; white trim;
       grey-brown asphalt shingles

   On 2-4 storeys (a town's taller lots) it stays the same house stacked:
   the same skins, a belt at each floor, the same low roof.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const BODY = [0xc2b8a3, 0x8f9a86, 0x93a0a6, 0xa89a88, 0xd9d3c4, 0x8a5446, 0x6f7f84, 0xb9a06e, 0xcfc9bb];
  const ROOF = [0x4a4a48, 0x5a5048, 0x3e4245, 0x55524c, 0x5d4a40, 0x4b5550];
  const BRICK = [0x8b5a46, 0x9a6a54, 0x7a5040, 0x8f7768, 0xa08a72];
  const DOOR = [0x2e4a5a, 0x6b2a24, 0x2f3a2c, 0x7a5a2a, 0x2a2a2a, 0x8a7a3a];

  CBZ.registerFacade("ranch", {
    label: "Ranch House",
    structure: "timber",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F);
      const FH = H.FH, ST = H.ST, rTop = H.rTop, df = H.df, S = df.span;
      const body = H.aged(H.tint(H.pick(0x7a01, BODY), 0.06));
      const trim = H.aged(H.hash(0x7a10) < 0.8 ? HP.mix(0xece8de, body, 0.06) : HP.shade(body, 0.6), 0.7), trimD = HP.shade(trim, 0.9);
      const roof = H.pick(0x7a02, ROOF), brick = H.tint(H.pick(0x7a03, BRICK), 0.05);
      const door = H.aged(H.pick(0x7a04, DOOR), 0.7);
      const clad = H.hash(0x7a05), mat = clad < 0.3 ? "batten" : clad < 0.42 ? "stucco" : clad < 0.52 ? "shake" : "lap";
      const shutters = H.hash(0x7a06) < 0.5;
      const hipped = H.hash(0x7a07) < 0.35;
      const SK = 0.05;
      // the brick: a wainscot, the whole ground storey, or none (the boards run down to the foundation)
      const bq = H.hash(0x7a0a), FT = 0.26;

      // ---- THE PARTI: garage at one end, picture window beside the door ------
      const gS = H.sign(0x7a08);
      const garW = S >= 15 ? 4.9 : 2.75;
      // on a planned lot the garage is a real one in the yard's wing (city/house_yard.js); this one is for a house with no lot
      const garOn = !H.noDoor && !H.driveIn && !ctx.grid && S >= 11 && !H.plan;
      H.publish({ body: body, trim: trim, roof: roof, flat: false, ownGarage: garOn, mat: mat, wear: H.wear });
      const garT = gS * (S / 2 - 0.55 - garW / 2);
      const picOn = !H.noDoor && S >= 8;
      const picW = HP.clamp(S * 0.17, 1.8, 2.6);
      const picT = -gS * (H.DOOR_CLEAR + picW / 2 + 0.1);

      // ---- THE OPENINGS ------------------------------------------------------------
      const holes = [];
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      if (picOn) holes.push(H.win(df, 0, picT, picW, 0.62, 2.3));
      for (const f of H.faces) {
        for (let k = 0; k < ST; k++) {
          const front = f.s === df.s;
          const row = H.row(f, k, { per: 3.2, w: front ? 1.2 : 1.35, sill: front || k > 0 ? 0.85 : 1.15, head: 2.25, margin: 1.0,
            skip: function (t, w) {
              if (front && k === 0 && garOn && Math.abs(t - garT) < garW / 2 + w / 2 + 0.3) return true;
              if (front && k === 0 && picOn && Math.abs(t - picT) < picW / 2 + w / 2 + 0.35) return true;
              return false;
            } });
          for (const op of row) holes.push(op);
        }
      }
      H.hang(holes);

      // ---- THE ROOF (low, wide-eaved) ---------------------------------------------
      const pitch = 0.38 + H.hash(0x7a09) * 0.06, eave = 0.68;
      const base = H.eaveBase(pitch, eave);
      const ridgeX = df.horiz;

      // ---- THE WALLS: block, brick, boards ------------------------------------------------
      const brickTop = bq < 0.22 ? Math.min(FH - 0.3, base) : bq < 0.75 ? 0.95 : 0;
      H.foundation(holes, { top: FT, proj: SK + 0.05, skin: SK, col: 0x9c998f, mat: "block" });
      if (brickTop) {
        H.skinAll(FT, brickTop, holes, brick, SK + 0.03, { mat: "brick", foot: true });
        H.belt(brickTop, brickTop + 0.07, holes, SK + 0.07, HP.shade(brick, 1.1));     // the rowlock cap
      } else H.belt(FT, FT + 0.12, holes, SK + 0.035, trim);                           // the water table
      const wall0 = brickTop ? brickTop + 0.07 : FT + 0.12;
      H.skinAll(wall0, base - 0.02, holes, body, SK, { mat: mat, foot: !brickTop, eave: true });
      for (let k = 1; k < ST; k++) H.belt(k * FH - 0.05, k * FH + 0.12, holes, SK + 0.04, trim);
      if (mat !== "stucco") H.cornerBoards(wall0, base - 0.16, 0.12, SK + 0.028, trim);
      H.frieze(base - 0.03, 0.17, SK, trim, hipped ? null : H.faces.filter(function (f) { return f.horiz === ridgeX; }));

      // ---- WINDOW TRIM -------------------------------------------------------------------
      for (const op of holes) {
        if (op.door) continue;
        const big = op.t1 - op.t0 > 1.7;
        const lost = H.wear > 2 && H.hash(0x7a20 + Math.round(op.t * 7)) < 0.4;        // (a shutter that has come off)
        H.trim(op, { skin: SK, cw: mat === "stucco" ? 0.07 : 0.1, cp: 0.025, col: trim, head: "flat",
          sill: { h: 0.06, proj: 0.06, over: 0.04, col: trim },
          shut: shutters && !big && op.y0 < FH * (op.k + 1) - 2.0 ? { col: HP.shade(door, 0.9), w: 0.42, louvre: false } : null,
          shutClip: lost ? function (a) { return a > op.t; } : null });
      }
      // a window box under the picture window, where somebody waters it
      if (picOn && H.wear < 2 && H.hash(0x7a21) < 0.5) {
        const y = 0.62 - 0.12, c = HP.shade(door, 0.95), P = picW * 0.46;
        H.mb(df, picT - P, picT + P, y - 0.2, y, SK, SK + 0.22, c); H.mb(df, picT - P + 0.02, picT + P - 0.02, y, y + 0.014, SK, SK + 0.2, 0x3c2f22);
        if (H.free) for (let i = 0; i < 7; i++) { const t = picT + P * (-0.86 + i * 0.287), g = 0x557a3c; H.mesh.tube(H.at(df, t, y - 0.02, SK + 0.11), H.at(df, t + 0.05 * (i % 2 ? 1 : -1), y + 0.16 + 0.05 * (i % 3), SK + 0.13), 0.1, 0.03, HP.shade(g, 0.85 + 0.1 * (i % 3)), 5, 0.9); }
      }

      // ---- THE ATTACHED GARAGE: a sectional door under the eave -------------------------
      if (garOn) {
        const gh = 2.2, gt0 = garT - garW / 2, gt1 = garT + garW / 2;
        const gcol = H.aged(HP.mix(0xe6e2d8, body, 0.15)), jc = HP.shade(gcol, 0.55);
        H.fb(df, gt0 - 0.14, gt1 + 0.14, 0.0, gh + 0.14, SK - 0.01, SK + 0.05, trim);
        H.fb(df, gt0, gt1, 0.0, gh, SK + 0.05, SK + 0.062, jc);                          // the joints: the dark behind the leaves
        const nc = Math.max(3, Math.round(garW / 0.8)), lites = H.hash(0x7a22) < 0.55;
        for (let i = 0; i < 4; i++) {
          const y0 = 0.03 + (gh - 0.03) * i / 4 + 0.006, y1 = 0.03 + (gh - 0.03) * (i + 1) / 4 - 0.006;
          H.mb(df, gt0 + 0.012, gt1 - 0.012, y0, y1, SK + 0.062, SK + 0.088, gcol);
          for (let j = 0; j < nc; j++) {
            const a = gt0 + 0.012 + (garW - 0.024) * j / nc + 0.07, b = gt0 + 0.012 + (garW - 0.024) * (j + 1) / nc - 0.07;
            if (i === 3 && lites) { H.mb(df, a, b, y0 + 0.09, y1 - 0.09, SK + 0.088, SK + 0.094, 0x2a333a); H.mb(df, (a + b) / 2 - 0.012, (a + b) / 2 + 0.012, y0 + 0.09, y1 - 0.09, SK + 0.094, SK + 0.102, gcol); }
            else H.mb(df, a, b, y0 + 0.09, y1 - 0.09, SK + 0.088, SK + 0.1, HP.shade(gcol, 0.95));
          }
        }
        H.mb(df, garT - 0.08, garT + 0.08, 0.86, 0.9, SK + 0.1, SK + 0.14, 0x2a2a2a);   // the lift handle
        H.mb(df, gt0, gt1, 0.0, 0.035, SK + 0.062, SK + 0.1, 0x222222);                 // its rubber
        // the apron the drive meets
        H.fb(df, gt0 - 0.2, gt1 + 0.2, -0.3, 0.06, 0, 1.2, 0xa8a59c);
        H.platF(df, gt0 - 0.2, gt1 + 0.2, 0, 1.2, 0.06);
        // a coach light each side
        for (const sg of [-1, 1]) {
          const t = sg < 0 ? gt0 - 0.4 : gt1 + 0.4;
          H.fix(df, "lantern", t, 1.9, SK);
        }
      }

      // ---- THE ROOF ----------------------------------------------------------------------------
      const gableMat = H.hash(0x7a23) < 0.45 ? "batten" : mat, gable = gableMat !== mat && H.hash(0x7a24) < 0.6 ? trim : body;
      const r = H.roof({ kind: hipped ? "hip" : "gable", axis: ridgeX ? "x" : "z", base: base, pitch: pitch, step: 0.13, eave: eave, rake: 0.5,
        roof: roof, roof2: HP.shade(roof, 0.9), core: gable, coreMat: gableMat, soffit: trim, fascia: trim, fasciaH: 0.26, gutter: HP.shade(trim, 0.92),
        ridge: HP.shade(roof, 0.86), rakeBoard: true, hipCaps: true, mat: "asphalt" });
      if (!hipped) for (const f of H.faces) {
        if (f.horiz === ridgeX) continue;
        H.belt(base - 0.13, base + 0.02, [], 0.135, trim, { faces: [f] });               // the band the gable's boards stand on
        H.gableVent(f, base + 0.4 + (r.top - base) * 0.24, 0.6, 0.42, trim);
      }

      // ---- THE ENTRY: a small shed-roofed stoop on two posts -----------------------------------
      H.doorColour(door);
      H.doorcase("casing", { col: trim, skin: SK, w: 0.14, lamp: { col: 0xffd79a, side: gS } });
      if (!H.noDoor && !H.driveIn) {
        const pw = Math.max(HP.clamp(S * 0.22, 2.6, 3.6), H.doorW + 1.2), dep = 1.5;          // (wide enough for a post each side of a double door)
        const p = H.porch(df, -pw / 2, pw / 2, dep, { deckCol: 0xa8a59c, postCol: trim, post: 0.13, bay: pw, beamB: Math.min(H.doorH + 0.32, base - 0.75), beamH: 0.2,
          ceilCol: trim, skirtCol: 0x8f8c84 });
        H.roofF(df, -pw / 2, pw / 2, 0, dep, { base: p.top, kind: "shed", pitch: 0.26, step: 0.1, eave: 0.2, rake: 0.15, roof: roof, roof2: HP.shade(roof, 0.9),
          soffit: trim, fascia: trim, rakeBoard: true, mat: "asphalt" });
        H.doorstep(SK, { side: -gS, clear: 0.22 });
      }

      // ---- THE CHIMNEY: broad and low, on a gable end -------------------------------------------
      const cf = H.face(ridgeX ? (gS > 0 ? 2 : 3) : (gS > 0 ? 0 : 1));
      if (!ctx.grid && !hipped) {
        const ct = HP.clamp(cf.span * 0.2, 0, cf.span / 2 - 1.2) * H.sign(0x7a0b);
        const clash = holes.some(function (h) { return h.s === cf.s && Math.abs((h.t0 + h.t1) / 2 - ct) < (h.t1 - h.t0) / 2 + 0.9; });
        if (!clash) { H.chimney({ f: cf, t: ct, w: 1.25, dp: 0.65, top: r.top + 0.65, brick: brick, cap: HP.shade(brick, 1.1), pots: 1, shoulder: Math.min(rTop - 0.6, 2.4) }); H.busy.push({ s: cf.s, t0: ct - 1, t1: ct + 1, y0: 0, y1: rTop }); }
        else H.chimney({ x: cf.horiz ? ct : cf.out * (cf.halfN - 1.2), z: cf.horiz ? cf.out * (cf.halfN - 1.2) : ct, w: 1.25, dp: 0.7, top: r.top + 0.6, brick: brick, pots: 1 });
      } else if (!ctx.grid) {
        H.chimney({ x: gS * H.W * 0.2, z: 0, w: 1.25, dp: 0.7, top: r.top + 0.6, brick: brick, pots: 1 });
      }

      H.downpipes(SK);
      H.utilities(SK, { ac: 0.25 });
      H.roofBits();
    },
  });
})();

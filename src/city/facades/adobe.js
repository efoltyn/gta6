/* ============================================================
   city/facades/adobe.js — "Pueblo Adobe": the Pueblo Revival house,
   1905-1940 (Santa Fe, Albuquerque, Phoenix).

   WHAT IT IS (the references: Wikipedia "Pueblo Revival architecture" and
   "Viga (architecture)", historycolorado.org Pueblo Revival,
   periodstylehomes.com American Pueblo, adobepueblo.com "What Is Pueblo
   Revival Architecture?"):
     • THICK, slightly BATTERED earth-coloured stucco walls with SOFT ROUNDED
       CORNERS
     • a FLAT roof behind an IRREGULAR, rounded PARAPET
     • VIGAS: round roof-beam ends projecting from the wall just under the
       parapet
     • CANALES: wooden or tin rain spouts piercing the parapet
     • small, DEEP-SET straight-headed windows under timber lintels, often
       blue / turquoise painted frames or shutters
     • a PORTAL: a porch on round log posts with carved corbels (zapatas)
       carrying a viga roof
     • a kiva LADDER to the roof on some, a beehive / box chimney

   Built with the one carpentry in city/facades/house_parts.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const EARTH = [0xb98a62, 0xc49a72, 0xa87a56, 0xcfa983, 0xb48e6a];
  const TRIM = [0x3f7f86, 0x2f5f8a, 0x5a4030, 0x4a6a5a];
  const VIGA = 0x5a4030;

  CBZ.registerFacade("adobe", {
    label: "Pueblo Adobe",
    structure: "adobe",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 4,
    build: function (ctx, F) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F);
      const FH = H.FH, ST = H.ST, rTop = H.rTop, df = H.df, S = df.span;
      const earth = H.tint(H.pick(0xad01, EARTH), 0.06), earthD = HP.shade(earth, 0.88), earthL = HP.shade(earth, 1.06);
      const paint = H.pick(0xad02, TRIM);
      const SK = 0.24;                                          // the earth wall's thickness proud of the shell
      const parTop = rTop + H.PP + 0.3;

      H.publish({ body: earth, trim: VIGA, roof: earthD, flat: true, mat: "adobe", wear: H.wear });

      // ---- THE OPENINGS: small and deep ----------------------------------------------
      const holes = [];
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      for (const f of H.faces) {
        for (let k = 0; k < ST; k++) {
          const row = H.row(f, k, { per: 3.0, w: 0.9, sill: 0.9, head: 2.2, margin: 1.2 });
          for (const op of row) holes.push(op);
        }
      }
      H.hang(holes);

      // ---- THE WALLS: thick, battered, rounded --------------------------------------------
      if (H.free) {
        // one skin of mud from the ground to the coping, its corners a hand's curve, swelling at the foot
        const RC = 0.38, ext = SK - RC, bh = 0.84, bo = 0.13;
        for (const f of H.faces) H.skin(f, -0.3, parTop - 0.25, holes, earth, SK, { mat: "adobe", ext: ext, eave: false, foot: false });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const cx = sx * (H.W / 2 - ext - 0.0 + 0) - sx * 0, cz = sz * (H.D / 2 - ext * 1);
          const X = sx * (H.W / 2 + ext), Z = sz * (H.D / 2 + ext), n = 5, a0 = sx > 0 ? (sz > 0 ? 0 : -Math.PI / 2) : (sz > 0 ? Math.PI / 2 : Math.PI);
          const P = function (i, r, y) { const a = a0 + Math.PI / 2 * i / n; return [X + Math.cos(a) * r, y, Z + Math.sin(a) * r]; };
          for (let i = 0; i < n; i++) {
            const m = a0 + Math.PI / 2 * (i + 0.5) / n, nn = [Math.cos(m), 0, Math.sin(m)];
            H.cover([P(i, RC + bo, -0.02), P(i + 1, RC + bo, -0.02), P(i + 1, RC + 0.004, bh), P(i, RC + 0.004, bh)], [nn[0], 0.15, nn[2]], "adobe", earthD);
            H.cover([P(i, RC, bh), P(i + 1, RC, bh), P(i + 1, RC, parTop + 0.24), P(i, RC, parTop + 0.24)], nn, "adobe", earth);
            H.mesh.poly([P(i, RC, parTop + 0.24), P(i + 1, RC, parTop + 0.24), P(i + 1, RC - 0.12, parTop + 0.36), P(i, RC - 0.12, parTop + 0.36)], [nn[0], 1, nn[2]], earthL);
          }
          const cap = []; for (let i = 0; i <= n; i++) cap.push(P(i, RC - 0.12, parTop + 0.36)); cap.push([X, parTop + 0.37, Z]);
          H.mesh.poly(cap, [0, 1, 0], earthL);
          void cx; void cz;
        }
        for (const f of H.faces) {
          const e = f.span / 2 + ext, nn = H.nrm(f), cuts = holes.filter(function (h) { return h.s === f.s && h.y0 < bh; }).map(function (h) { return [h.t0 - 0.02, h.t1 + 0.02]; });
          for (const r of HP.spans(-e, e, cuts)) {
            H.cover([H.at(f, r[0], -0.02, SK + bo), H.at(f, r[1], -0.02, SK + bo), H.at(f, r[1], bh, SK + 0.004), H.at(f, r[0], bh, SK + 0.004)], [nn[0], 0.15, nn[2]], "adobe", earthD);
            for (const q of [0, 1]) if (Math.abs(Math.abs(r[q]) - e) > 0.05) H.mesh.poly([H.at(f, r[q], -0.02, SK + bo), H.at(f, r[q], bh, SK + 0.004), H.at(f, r[q], -0.02, SK - 0.01)], f.horiz ? [q ? 1 : -1, 0, 0] : [0, 0, q ? 1 : -1], earthD);
          }
          // the coping: no two feet of it level, rising to the corners and over the door, rounded over by hand
          const N = Math.max(8, Math.round(f.span / 0.8)), yb = parTop - 0.25;
          const yt = function (i) { const t = -e + 2 * e * i / N, u = Math.min(t + e, e - t); return parTop + 0.24 * Math.exp(-u * u * 1.3) + 0.16 * Math.exp(-t * t * 1.1) + (i > 0 && i < N ? 0.09 * (H.hash(0xad40 + f.s * 31 + i) - 0.5) : 0); };
          for (let i = 0; i < N; i++) {
            const a = -e + 2 * e * i / N, b = -e + 2 * e * (i + 1) / N, ya = yt(i), y2 = yt(i + 1), G = H.mesh;
            H.cover([H.at(f, a, yb, SK), H.at(f, b, yb, SK), H.at(f, b, y2, SK), H.at(f, a, ya, SK)], nn, "adobe", earth, { at: [0, 0, 0] });
            G.poly([H.at(f, a, ya, SK), H.at(f, b, y2, SK), H.at(f, b, y2 + 0.11, SK - 0.12), H.at(f, a, ya + 0.11, SK - 0.12)], [nn[0], 0.8, nn[2]], earth, 1.03);
            G.poly([H.at(f, a, ya + 0.11, SK - 0.12), H.at(f, b, y2 + 0.11, SK - 0.12), H.at(f, b, y2 + 0.07, -0.16), H.at(f, a, ya + 0.07, -0.16)], [0, 1, 0], earthL);
            G.poly([H.at(f, a, ya + 0.07, -0.16), H.at(f, b, y2 + 0.07, -0.16), H.at(f, b, yb - 0.2, -0.2), H.at(f, a, yb - 0.2, -0.2)], [-nn[0], 0.2, -nn[2]], earth, 0.9);
          }
        }
      } else {
        H.skinAll(1.3, parTop - 0.25, holes, earth, SK);
        H.skinAll(-0.3, 1.1, holes, earthD, SK + 0.1);             // the batter at the foot
        H.skinAll(1.1, 1.3, holes, earthD, SK + 0.05);
        for (const f of H.faces) {
          const ext = f.horiz ? SK : 0;
          for (const sg of [[-f.span / 2 - ext, -f.span / 2 + 1.4, 0.35], [-f.span / 2 + 1.4, f.span / 2 - 1.4, 0.0], [f.span / 2 - 1.4, f.span / 2 + ext, 0.35]]) H.fb(f, sg[0], sg[1], parTop - 0.25, parTop + sg[2], 0, SK, earth);
        }
      }
      // the flat roof deck
      H.ab(-H.W / 2 + 0.3, H.W / 2 - 0.3, rTop + H.PP - 0.05, rTop + H.PP + 0.05, -H.D / 2 + 0.3, H.D / 2 - 0.3, HP.shade(earth, 0.8));

      // the portal before the door: its width, its depth, the underside of its beam, the top of its parapet
      const pOn = !H.noDoor && !H.driveIn && !ctx.grid, pw = HP.clamp(S * 0.5, 3.6, 7.0), dep = 2.0, beamB = Math.min(FH - 0.4, 2.65), pTop = beamB + 0.78;
      if (pOn) H.porches.push({ f: df, t0: -pw / 2, t1: pw / 2, dep: dep });

      // ---- VIGAS and CANALES -------------------------------------------------------------------
      for (const f of H.faces) {
        const n = Math.max(3, Math.round(f.span / 0.75));
        const vy = rTop + H.PP - 0.25;
        const behind = function (t, w) { return pOn && f.s === df.s && vy - 0.35 < pTop && Math.abs(t) < pw / 2 + 0.1 + w; };       // (behind the portal's own roof)
        for (let i = 0; i <= n; i++) {
          const t = -f.span / 2 + 0.4 + (f.span - 0.8) * i / n;
          if (holes.some(function (h) { return h.s === f.s && h.y1 > vy - 0.4 && Math.abs(t - (h.t0 + h.t1) / 2) < 0.6; })) continue;
          if (behind(t, 0.12)) continue;
          if (H.free) { const l = 0.34 + 0.16 * H.hash(0xad60 + i + f.s * 41), r = 0.085 + 0.025 * H.hash(0xad80 + i); H.tubeF(f, [t, vy, SK - 0.05], [t, vy - 0.015, SK + l], r, VIGA, 7, 1.35); }
          else H.fb(f, t - 0.1, t + 0.1, vy - 0.1, vy + 0.1, SK - 0.05, SK + 0.42, VIGA);
        }
        for (const t of [-f.span * 0.32, f.span * 0.28]) {
          if (behind(t, 0.16)) continue;
          // a canale: a trough of three boards
          H.fb(f, t - 0.13, t + 0.13, parTop - 0.42, parTop - 0.38, SK - 0.05, SK + 0.75, VIGA);
          for (const e of [-0.13, 0.1]) H.fb(f, t + e, t + e + 0.03, parTop - 0.38, parTop - 0.26, SK - 0.05, SK + 0.75, VIGA);
        }
      }

      // ---- WINDOWS: timber lintels, painted shutters on some -------------------------------------
      for (const op of holes) {
        if (op.door) continue;
        const f = op.f;
        H.fb(f, op.t0 - 0.25, op.t1 + 0.25, op.y1 + 0.02, op.y1 + 0.22, SK - 0.04, SK + 0.05, VIGA);
        H.fb(f, op.t0 - 0.05, op.t1 + 0.05, op.y0 - 0.08, op.y0 - 0.02, SK - 0.06, SK + 0.04, earthD);
        if (H.hash(0xad03 + op.k * 3 + op.t) < 0.4) for (const sg of [-1, 1]) {
          const ta = sg < 0 ? op.t0 - 0.03 - (op.t1 - op.t0) / 2 : op.t1 + 0.03;
          const w = (op.t1 - op.t0) / 2;
          if (!H.free) { H.fb(f, ta, ta + w, op.y0, op.y1, SK, SK + 0.04, paint); continue; }
          // three boards on two ledges, a strap hinge at each
          for (let i = 0; i < 3; i++) H.mb(f, ta + w * i / 3 + 0.004, ta + w * (i + 1) / 3 - 0.004, op.y0, op.y1, SK + 0.006, SK + 0.032, HP.shade(paint, 0.92 + 0.08 * i));
          for (const y of [op.y0 + 0.16, op.y1 - 0.24]) { H.mb(f, ta + 0.02, ta + w - 0.02, y, y + 0.08, SK + 0.032, SK + 0.05, HP.shade(paint, 0.88)); H.mb(f, sg < 0 ? ta + w * 0.35 : ta - 0.02, sg < 0 ? ta + w + 0.02 : ta + w * 0.65, y + 0.03, y + 0.05, SK + 0.05, SK + 0.056, 0x2b2725); }
        }
        if (H.free) {
          // a sash frame in the colour, deep in the reveal; the splay of the sill
          const c = H.hash(0xad05) < 0.7 ? paint : VIGA, q = 0.045;
          for (const e of [[op.t0, op.t0 + q], [op.t1 - q, op.t1]]) H.mb(f, e[0], e[1], op.y0, op.y1, 0.0, 0.05, c);
          for (const e of [[op.y0, op.y0 + q], [op.y1 - q, op.y1]]) H.mb(f, op.t0 + q, op.t1 - q, e[0], e[1], 0.0, 0.05, c);
        }
      }

      // ---- THE PORTAL: log posts, zapatas, a viga roof --------------------------------------------
      if (pOn) {
        const t0 = -pw / 2, t1 = pw / 2;
        H.fb(df, t0, t1, -0.3, H.DECK, 0, dep, 0xa0785a);
        H.platF(df, t0, t1, 0, dep, H.DECK);
        const n = Math.max(2, Math.round(pw / 2.3));
        for (let i = 0; i <= n; i++) {
          const t = t0 + 0.2 + (pw - 0.4) * i / n;
          if (Math.abs(t) < H.doorW / 2 + 0.3) continue;
          H.columnF(df, t, dep - 0.22, H.DECK, 0.13, beamB - H.DECK - 0.2, VIGA, 10);
          H.fb(df, t - 0.4, t + 0.4, beamB - 0.2, beamB, dep - 0.32, dep - 0.12, VIGA);       // the zapata
          H.solidF(df, t - 0.13, t + 0.13, H.DECK, beamB, dep - 0.35, dep - 0.09);
        }
        H.fb(df, t0 - 0.1, t1 + 0.1, beamB, beamB + 0.26, dep - 0.36, dep - 0.08, VIGA);
        for (let t = t0; t <= t1 + 0.01; t += 0.6) { if (H.free) H.tubeF(df, [t, beamB + 0.34, 0], [t, beamB + 0.34, dep + 0.28 + 0.08 * H.hash(0xad90 + Math.round(t * 5))], 0.08, VIGA, 7, 1.35); else H.fb(df, t - 0.08, t + 0.08, beamB + 0.26, beamB + 0.42, -0.05, dep + 0.3, VIGA); }
        // its earth roof stands on them, over the beam and no further
        H.clad(df, t0 - 0.1, t1 + 0.1, beamB + 0.42, H.free ? pTop : beamB + 0.6, -0.05, dep - 0.04, "adobe", earth);
        if (!H.free) H.fb(df, t0 - 0.1, t1 + 0.1, beamB + 0.6, beamB + 0.82, dep - 0.24, dep - 0.04, earthL);
      }

      // ---- A KIVA LADDER to the roof, and a box chimney ---------------------------------------------
      if (!ctx.grid) {
        const lf = H.face(df.horiz ? 3 : 1), lt = -lf.span * 0.25, ly1 = parTop + 1.3;
        for (const sg of [-1, 1]) H.fb(lf, lt + sg * 0.3 - 0.05, lt + sg * 0.3 + 0.05, 0.0, ly1, SK + 0.35, SK + 0.45, VIGA);
        for (let y = 0.35; y < ly1 - 0.4; y += 0.35) H.fb(lf, lt - 0.3, lt + 0.3, y, y + 0.05, SK + 0.37, SK + 0.43, VIGA);
        const cp = H.pt(H.face(df.horiz ? 2 : 0), 0.8, -1.0);
        H.chimney({ x: cp.x, z: cp.z, w: 0.8, dp: 0.8, top: parTop + 1.2, brick: earth, cap: earthL, pot: earthD, pots: 1, y0: rTop });
      }

      // ---- THE ENTRANCE: a plank door in a deep reveal under a viga lintel ---------------------------
      H.doorColour(H.hash(0xad04) < 0.5 ? paint : VIGA);
      if (!H.noDoor && !H.driveIn) H.fb(df, -H.doorW / 2 - 0.3, H.doorW / 2 + 0.3, H.doorH + 0.03, H.doorH + 0.28, SK - 0.04, SK + 0.06, VIGA);
      H.doorcase("none", { col: VIGA, skin: SK, lamp: { col: 0xffcf8a, side: 1 } });
      if (H.free && !H.noDoor && !H.driveIn) {
        // a string of chiles hung to dry from the portal's beam, clear of the door and of the number by it; a bench along the wall
        if (pOn && H.hash(0xad06) < 0.7) { const t = -pw / 2 + 0.78, y = beamB - 0.16, o = dep - 0.22; H.tubeF(df, [t, y, o], [t, beamB + 0.01, o], 0.012, 0xb9a16a, 4); for (let i = 0; i < 10; i++) { const a = i * 2.4, h = y - i * 0.075, r = 0.085 - 0.004 * i; H.mesh.tube(H.at(df, t, h, o), H.at(df, t + Math.cos(a) * r, h - 0.13, o + Math.sin(a) * r), 0.034, 0.008, i % 3 ? 0x8f2a1c : 0x6f1f18, 4); } }
        const b0 = H.doorW / 2 + 0.75, b1 = Math.min(b0 + 1.4, S / 2 - 0.5);
        if (b1 - b0 > 0.7 && b1 < S * 0.25 + 0.6 && !ctx.grid) { H.mb(df, b0, b1, H.DECK, 0.5, SK, SK + 0.42, earth); H.mb(df, b0 - 0.02, b1 + 0.02, 0.5, 0.53, SK, SK + 0.45, 0x7a5a3c); H.solidF(df, b0, b1, H.DECK, 0.53, SK, SK + 0.42); H.busy.push({ s: df.s, t0: b0, t1: b1, y0: 0, y1: 0.6 }); }
        H.doorstep(SK, { side: -1, clear: 0.7, pot: H.hash(0xad07) < 0.8 ? undefined : false, matO: 0.05, box: false, potClear: 0.62 });
        H.utilities(SK);
      }
    },
  });
})();

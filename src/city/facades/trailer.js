/* ============================================================
   city/facades/trailer.js — "Trailer": the manufactured home on its lot (a
   double-wide), the home the desert towns' poorest streets are made of.

   There was no trailer anywhere in Gang City: the desert towns' homes were
   ranch and adobe houses (and shop fronts, by a recipe flag). A town lot
   named "Trailer" (biome_desert.js's recipe) is built as one now: a shell
   the size of a double-wide (towngen.js sizes it) dressed by this grammar,
   the house plan inside it (city/house_plan.js: a hall from the door, the
   living room and the kitchen at the front, the bedrooms and the bathroom
   at the back), so it is a home you walk into, lock, rent and sleep in.

   WHAT A TRAILER IS (the references: Wikipedia "Mobile home",
   "Manufactured housing"; any desert trailer park):
     • LONG and LOW on piers, hidden by SKIRTING: vinyl or metal panels from
       the ground to the floor line, a vent in them here and there
     • the box clad in SIDING: ribbed metal (vertical) on an old one,
       horizontal vinyl lap on a newer one, a two-tone STRIPE along it
     • small ALUMINIUM windows, set high, many with a metal awning
     • a LOW-PITCHED roof with almost no eave, a drip edge, the ridge on the
       long axis (the marriage line of the two halves under it)
     • a WOODEN DECK at the door, steps down to the walk, a rail, and a flat
       metal awning on posts over it; a porch light
     • corner trim, a window air-conditioner, a propane tank by the end wall

   Built with the one carpentry in city/facades/house_parts.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const BODY = [0xe6e2d4, 0xd6dacd, 0xc7d1d4, 0xd9ccb2, 0xe0d4bd, 0xcfd4c2];
  const STRIPE = [0x5f7480, 0x8a5848, 0x5d6b47, 0x4c5a70, 0x7a6a50];
  const SKIRT = [0x9c968a, 0x7d878a, 0xb2ab9a, 0x8f8676];
  const ROOF = [0xa7a8a3, 0x8e8f8a, 0x5d5953];
  const DECK = [0x8a6a48, 0x9a7a55, 0x7a6248];
  const TRIM = 0xebe8e0, ALU = 0xb9bcbd;

  CBZ.registerFacade("trailer", {
    label: "Manufactured Home",
    structure: "timber",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 1,
    window: "sash",
    build: function (ctx, F) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F);
      const df = H.df, S = df.span;
      const body = H.pick(0x7101, BODY), bodyD = HP.shade(body, 0.86);
      const stripe = H.pick(0x7102, STRIPE), skirt = H.pick(0x7103, SKIRT), skirtD = HP.shade(skirt, 0.8);
      const roof = H.pick(0x7104, ROOF), deck = H.pick(0x7105, DECK);
      const ribbed = H.hash(0x7106) < 0.45;              // old metal siding, else vinyl lap
      const SK = 0.04, FLOOR = 0.62;                      // the skirting runs to the floor line

      H.publish({ body: body, trim: TRIM, roof: roof, flat: false });

      // ---- THE OPENINGS: the door, small high windows on every face ----------------
      const holes = [];
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      for (const f of H.faces) {
        const front = f.s === df.s;
        const row = H.row(f, 0, { per: front ? 2.5 : 3.1, w: front ? 1.05 : 0.95, sill: 1.05, head: 1.95, margin: 1.0 });
        for (const op of row) holes.push(op);
      }

      // ---- THE ROOF: low, the ridge down the long axis, a drip edge, no eave to speak of
      const ridgeX = H.W >= H.D;
      const pitch = 0.17, eave = 0.22;
      const base = H.eaveBase(pitch, eave);

      // ---- THE SKIRTING: panels from the ground to the floor line, vents in them -----
      H.skinAll(-0.3, FLOOR, holes, skirt, SK + 0.05);
      for (const f of H.faces) {
        const ext = f.horiz ? SK + 0.05 : 0;
        for (let t = -f.span / 2 - ext + 0.6; t < f.span / 2 + ext - 0.3; t += 0.61) {
          if (f.s === df.s && Math.abs(t) < H.doorW / 2 + 0.1) continue;
          H.fb(f, t - 0.012, t + 0.012, 0.02, FLOOR - 0.04, SK + 0.05, SK + 0.065, skirtD);
        }
        // a vent grille every few panels
        for (let t = -f.span / 2 + 1.6; t < f.span / 2 - 1.0; t += 3.7) {
          if (f.s === df.s && Math.abs(t) < H.doorW / 2 + 0.8) continue;
          H.fb(f, t - 0.2, t + 0.2, 0.2, 0.38, SK + 0.05, SK + 0.075, 0x4a4844);
          for (let y = 0.23; y < 0.36; y += 0.045) H.fb(f, t - 0.18, t + 0.18, y, y + 0.012, SK + 0.075, SK + 0.085, skirtD);
        }
      }
      H.belt(FLOOR, FLOOR + 0.06, holes, SK + 0.07, ALU);                               // the floor-line trim

      // ---- THE SIDING, the two-tone stripe ---------------------------------------------
      H.skinAll(FLOOR + 0.06, base - 0.02, holes, body, SK);
      for (const f of H.faces) {
        if (ribbed) {
          const ext = f.horiz ? SK : 0;
          for (let t = -f.span / 2 - ext + 0.15; t < f.span / 2 + ext - 0.05; t += 0.3) {
            const cuts = [];
            for (const h of holes) if (h.s === f.s && t + 0.03 > h.t0 - 0.03 && t - 0.03 < h.t1 + 0.03) cuts.push([h.y0 - 0.05, h.y1 + 0.05]);
            for (const r of HP.spans(FLOOR + 0.06, base - 0.05, cuts)) H.fb(f, t - 0.02, t + 0.02, r[0], r[1], SK - 0.005, SK + 0.02, bodyD);
          }
        } else {
          H.courses(f, FLOOR + 0.06, base - 0.05, holes, 0.2, 0.025, SK + 0.016, bodyD);
        }
      }
      H.belt(0.8, 0.98, holes, SK + 0.025, stripe);
      H.cornerBoards(FLOOR, base - 0.02, 0.1, SK + 0.03, TRIM);

      // ---- WINDOWS: aluminium frames, a metal awning over most -------------------------
      for (const op of holes) {
        if (op.door) continue;
        H.trim(op, { skin: SK, cw: 0.05, cp: 0.02, col: ALU, head: "flat", sill: { h: 0.04, proj: 0.04, over: 0.03, col: ALU } });
        if (H.hash(0x7107 + Math.round(op.t * 10) + op.s * 31) < 0.7) {
          const a0 = op.t0 - 0.12, a1 = op.t1 + 0.12, yA = op.y1 + 0.1;
          H.fb(op.f, a0, a1, yA, yA + 0.04, SK, SK + 0.52, stripe);                    // the awning's sheet
          H.fb(op.f, a0, a1, yA - 0.16, yA, SK + 0.5, SK + 0.53, stripe);              // its valance
          for (const tt of [a0 + 0.03, a1 - 0.03]) H.fb(op.f, tt - 0.012, tt + 0.012, yA - 0.32, yA, SK, SK + 0.48, ALU);   // the arms
        }
      }

      // ---- THE ROOF ----------------------------------------------------------------------
      const r = H.roof({ kind: "gable", axis: ridgeX ? "x" : "z", base: base, pitch: pitch, step: 0.09, eave: eave, rake: 0.14,
        roof: roof, roof2: HP.shade(roof, 0.93), core: body, soffit: TRIM, fascia: ALU, fasciaH: 0.12, gutter: ALU,
        ridge: HP.shade(roof, 0.82), rakeBoard: true });
      // a roof vent and a plumbing stack
      const rv = H.pt(H.face(ridgeX ? 1 : 3), 0, -H.unit * 0.25);
      H.ab(rv.x - 0.22, rv.x + 0.22, base + 0.2, base + 0.5, rv.z - 0.22, rv.z + 0.22, ALU);
      void r;

      // ---- THE DOOR, ITS DECK, STEPS AND AWNING ---------------------------------------------
      H.doorColour(0xdedad0);
      H.doorcase("casing", { col: ALU, skin: SK, w: 0.08, lamp: { col: 0xffe0a8, side: H.sign(0x7108) } });
      if (!H.noDoor && !H.driveIn) {
        const pw = HP.clamp(S * 0.26, 2.6, 3.6), dep = 1.8;
        H.porch(df, -pw / 2, pw / 2, dep, { deckCol: deck, postCol: ALU, post: 0.07, bay: pw, beamB: Math.min(2.35, base - 0.35), beamH: 0.08,
          railCol: deck, skirtCol: HP.shade(deck, 0.7), stepCol: deck,
          roof: { kind: "flat", roof: ALU, h: 0.05, fascia: stripe } });
      }

      // ---- A WINDOW AIR-CONDITIONER on an end wall, a PROPANE TANK by the other ------------
      const ends = H.faces.filter(function (f) { return f.s !== df.s && f.s !== (df.s ^ 1); });
      if (ends.length === 2) {
        const e0 = ends[H.hash(0x7109) < 0.5 ? 0 : 1], e1 = ends[e0 === ends[0] ? 1 : 0];
        // the AC unit on a bracket, its grille to the yard
        H.fb(e0, -0.35, 0.35, 1.15, 1.6, SK, SK + 0.55, 0xc9c6bb);
        H.fb(e0, -0.3, 0.3, 1.2, 1.55, SK + 0.55, SK + 0.57, 0x6a6a66);
        H.fb(e0, -0.32, 0.32, 1.06, 1.12, SK, SK + 0.5, ALU);
        // two propane cylinders on a slab, their valve caps, the pipe to the wall
        const tt = HP.clamp(e1.span * 0.18, 0, e1.span / 2 - 1.0);
        H.fb(e1, tt - 0.55, tt + 0.55, -0.3, 0.08, SK + 0.3, SK + 0.85, 0xa8a59c);
        for (const s of [-0.24, 0.24]) {
          H.columnF(e1, tt + s, SK + 0.58, 0.08, 0.19, 1.08, 0xe8e6de, 14);
          H.columnF(e1, tt + s, SK + 0.58, 1.16, 0.1, 0.1, 0xd8d6ce, 10);
          H.columnF(e1, tt + s, SK + 0.58, 1.26, 0.03, 0.06, 0x8a8a84, 6);
        }
        H.fb(e1, tt - 0.26, tt + 0.26, 1.24, 1.27, SK + 0.56, SK + 0.6, 0x6a6a66);
        H.fb(e1, tt - 0.02, tt + 0.02, 1.23, 1.27, SK, SK + 0.58, 0x6a6a66);
        H.solidF(e1, tt - 0.5, tt + 0.5, 0, 1.3, SK + 0.35, SK + 0.82);
      }
    },
  });
})();

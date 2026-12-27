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

   WORN (dress: { style: "trailer", worn: true }): the trailer nobody has
   looked after, for a town that is dying: a sun-faded colour of the sixties or
   bare metal, mostly the old ribbed siding, rust running from the drip edge,
   the window sills and the floor-line trim, one panel patched with another
   sheet. Without it a trailer is exactly what it was.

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
  const FADED = [0x86b0a8, 0xc0a052, 0xc59b93, 0xa6abad];      // turquoise, mustard, dusty pink, bare aluminium
  const RUST = [0x7a4a2c, 0x8f5a34, 0x6b4430], PATCH = [0xa9adae, 0x9a8a6c, 0xd6d2c6];

  CBZ.registerFacade("trailer", {
    label: "Manufactured Home",
    structure: "timber",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 1,
    window: "sash",
    build: function (ctx, F, spec) {
      const HP = CBZ.HOUSE_PARTS, worn = !!(spec && spec.worn);
      if (!HP) return;
      const H = HP.begin(ctx, F);
      if (worn) H.wear = Math.max(2, H.wear);
      const df = H.df, S = df.span, lite = !!ctx.lite;
      const body = H.pick(0x7101, worn ? FADED : BODY), bodyD = HP.shade(body, 0.86);
      const stripe = H.pick(0x7102, STRIPE), skirt = H.pick(0x7103, SKIRT), skirtD = HP.shade(skirt, 0.8);
      const roof = H.pick(0x7104, ROOF), deck = H.pick(0x7105, DECK);
      const ribbed = H.hash(0x7106) < (worn ? 0.8 : 0.45);              // old metal siding, else vinyl lap
      const SK = 0.04, FLOOR = 0.62;                      // the skirting runs to the floor line

      H.publish({ body: body, trim: TRIM, roof: roof, flat: false, mat: ribbed ? "ribbed" : "lap", wear: H.wear });

      const scheme = (H.hash(0x710b) * 3) | 0;            // the paint: 0 a pinstripe, 1 the lower half in the second colour, 2 a broad belt at the windows
      // ---- THE OPENINGS: the door, small high windows on every face, one wide one at the parlour end ----------------
      const holes = [], back = H.faces[df.s ^ 1], bT = H.sign(0x710c) * back.span * 0.22, bDoor = H.free && !ctx.backDoor && back.span > 7, wideE = H.sign(0x710d);
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      for (const f of H.faces) {
        const front = f.s === df.s;
        const row = H.row(f, 0, { per: front ? 2.5 : 3.1, w: front ? 1.05 : 0.95, sill: 1.02, head: 2.02, margin: 1.0,
          skip: bDoor && f === back ? function (t, w) { return Math.abs(t - bT) < w / 2 + 0.75; } : null });
        if (front && row.length > 1) { const q = row[wideE < 0 ? 0 : row.length - 1], w = 1.75, t = wideE * Math.min(Math.abs(q.t), f.span / 2 - w / 2 - 0.5); if (Math.abs(t) - w / 2 > H.DOOR_CLEAR && row.every(function (o) { return o === q || Math.abs(o.t - t) > (w + o.w) / 2 + 0.3; })) { q.t = t; q.w = w; q.t0 = t - w / 2; q.t1 = t + w / 2; } }
        for (const op of row) holes.push(op);
      }
      H.hang(holes);

      // ---- THE ROOF: low, the ridge down the long axis, a drip edge, no eave to speak of
      const ridgeX = H.W >= H.D;
      const pitch = 0.17, eave = 0.22;
      const base = H.eaveBase(pitch, eave);

      // ---- THE SKIRTING: panels from the ground to the floor line, vents in them -----
      H.skinAll(-0.3, FLOOR, holes, skirt, SK + 0.05, { mat: "ribbed", foot: true });
      for (const f of H.faces) for (let t = -f.span / 2 + 1.6; t < f.span / 2 - 1.0; t += 3.7) {
        // a vent every few panels
        if (f.s === df.s && Math.abs(t) < H.doorW / 2 + 0.8) continue;
        H.mb(f, t - 0.22, t + 0.22, 0.18, 0.4, SK + 0.05, SK + 0.066, HP.shade(skirt, 1.05));
        H.mb(f, t - 0.18, t + 0.18, 0.22, 0.36, SK + 0.066, SK + 0.07, 0x2c2b29);
        for (let y = 0.24; y < 0.36; y += 0.045) H.mb(f, t - 0.18, t + 0.18, y, y + 0.014, SK + 0.07, SK + 0.082, skirtD);
      }
      H.belt(FLOOR, FLOOR + 0.06, holes, SK + 0.07, ALU);                               // the floor-line trim

      // ---- THE SIDING, the two-tone stripe ---------------------------------------------
      const lay = ribbed ? "ribbed" : "lap", two = HP.mix(stripe, body, worn ? 0.45 : 0.25);
      const cut = scheme === 1 ? [FLOOR + 0.06, 1.0, base - 0.02] : scheme === 2 ? [FLOOR + 0.06, 0.95, 2.1, base - 0.02] : [FLOOR + 0.06, base - 0.02];
      for (let i = 0; i + 1 < cut.length; i++) {
        H.skinAll(cut[i], cut[i + 1], holes, cut.length > 2 && i === scheme - 1 ? two : body, SK, { mat: lay, eave: i + 2 === cut.length, foot: false });
        if (i) H.belt(cut[i] - 0.025, cut[i] + 0.025, holes, SK + 0.02, ALU);                 // a bright strip where two colours meet
      }
      if (!scheme) H.belt(0.8, 0.96, holes, SK + 0.025, stripe);
      H.cornerBoards(FLOOR + 0.06, base - 0.02, 0.09, SK + 0.032, TRIM);

      // ---- NOBODY HAS PAINTED IT: rust down from every edge that holds water, a patch ---
      if (worn) {
        // a run of rust: wide where it starts, a thread where it ends
        const run = function (f, t, top, len, d, k) {
          const w = 0.022 + 0.03 * H.hash(k + 1), col = RUST[Math.floor(H.hash(k + 2) * RUST.length) % RUST.length];
          H.fb(f, t - w, t + w, top - len * 0.55, top, d - 0.02, d, col);
          H.fb(f, t - w * 0.4, t + w * 0.4, top - len, top - len * 0.55, d - 0.02, d, col);
        };
        const inHole = function (f, t0, t1, y0, y1) { return holes.some(function (h) { return h.s === f.s && t1 > h.t0 - 0.14 && t0 < h.t1 + 0.14 && y1 > h.y0 - 0.06 && y0 < h.y1 + 0.34; }); };
        for (const f of H.faces) {
          const K = 0x7200 + f.s * 97, half = f.span / 2;
          for (let i = 0; i * 1.7 < f.span - 0.8; i++) {
            const t = -half + 0.4 + (i + H.hash(K + i * 7)) * 1.7, k = K + i * 7 + 40;
            if (t > half - 0.2) break;
            const len = 0.18 + 0.4 * H.hash(k);
            if (H.hash(k + 3) < 0.6 && !inHole(f, t - 0.06, t + 0.06, base - 0.06 - len, base)) run(f, t, base - 0.06, len, SK + 0.036, k);
            const sk = 0.14 + 0.3 * H.hash(k + 4), v = ((t + half - 1.6) % 3.7 + 3.7) % 3.7;                            // (not over a skirting vent, or the door's steps)
            if (H.hash(k + 5) < 0.55 && Math.min(v, 3.7 - v) > 0.28 && !(f.s === df.s && Math.abs(t) < H.doorW / 2 + 1.3)) run(f, t, FLOOR, sk, SK + 0.074, k + 9);
          }
          for (const op of holes) if (!op.door && op.s === f.s) for (const e of [op.t0 + 0.07, op.t1 - 0.07]) {
            const k = K + 500 + Math.round(e * 10);
            if (H.hash(k) < 0.6) run(f, e, op.y0 - 0.05, 0.12 + 0.2 * H.hash(k + 6), SK + 0.036, k);
          }
        }
        // the patch: one sheet of something else over a hole in a side or the back
        const pf = H.faces.filter(function (f) { return f.s !== df.s; })[Math.floor(H.hash(0x7301) * 3) % 3];
        if (pf) for (let i = 0; i < 6; i++) {
          const w = 0.8 + 0.4 * H.hash(0x7302), t = (H.hash(0x7310 + i) - 0.5) * (pf.span - w - 0.8), y0 = 1.02, y1 = Math.min(base - 0.12, y0 + 0.7 + 0.35 * H.hash(0x7303));
          if (inHole(pf, t - w / 2, t + w / 2, y0, y1)) continue;
          H.fb(pf, t - w / 2, t + w / 2, y0, y1, SK, SK + 0.045, PATCH[Math.floor(H.hash(0x7304) * PATCH.length) % PATCH.length]);
          break;
        }
      }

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
        roof: roof, roof2: HP.shade(roof, 0.93), core: body, coreMat: ribbed ? "ribbed" : "lap", mat: ribbed ? "seam" : "asphalt", soffit: TRIM, fascia: ALU, fasciaH: 0.12, gutter: ALU,
        ridge: HP.shade(roof, 0.82), rakeBoard: true });
      H.downpipes(SK);
      H.utilities(SK);
      H.roofBits({ aerial: 0.6 });
      void r;

      // ---- THE DOOR, ITS DECK, STEPS AND AWNING ---------------------------------------------
      H.doorColour(0xdedad0);
      H.doorcase("casing", { col: ALU, skin: SK, w: 0.08, lamp: { col: 0xffe0a8, side: H.sign(0x7108) } });
      if (!H.noDoor && !H.driveIn) {
        const pw = HP.clamp(S * 0.26, 2.6, 3.6), dep = 1.8;
        H.porch(df, -pw / 2, pw / 2, dep, { deckCol: deck, boards: deck, postCol: ALU, post: 0.06, bay: pw, beamB: 2.2, beamH: 0.06,
          railCol: deck, skirtCol: HP.shade(deck, 0.7), stepCol: deck });
        // the awning: pressed pans in two colours, falling to the posts, a scalloped valance along the front
        const a0 = -pw / 2 - 0.25, a1 = pw / 2 + 0.25, yW = Math.min(base - 0.12, 2.62), yF = 2.28, o1 = dep + 0.22, n = Math.round((a1 - a0) / (lite ? 0.42 : 0.21)), pan = (a1 - a0) / n;
        if (H.free) for (let i = 0; i < n; i++) {
          const t0 = a0 + i * pan, t1 = t0 + pan, c = i & 1 ? TRIM : stripe, up = [H.nrm(df)[0] * 0.2, 1, H.nrm(df)[2] * 0.2], P = function (t, u, d) { return H.at(df, t, yW + (yF - yW) * u + (d || 0), SK + (o1 - SK) * u); };
          H.mesh.poly([P(t0, 0), P(t1, 0), P(t1, 1), P(t0, 1)], up, c); H.mesh.poly([P(t0, 0, -0.02), P(t1, 0, -0.02), P(t1, 1, -0.02), P(t0, 1, -0.02)], [0, -1, 0], c, 0.62);
          if (!lite) H.mesh.poly([P(t1 - 0.012, 0, 0.022), P(t1 + 0.012, 0, 0.022), P(t1 + 0.012, 1, 0.022), P(t1 - 0.012, 1, 0.022)], up, c, 1.08);
          const m = (t0 + t1) / 2, V = function (t, y) { return H.at(df, t, y, o1); }, vp = [V(t0, yF + 0.02), V(t0, yF - 0.12), V(m, yF - 0.17), V(t1, yF - 0.12), V(t1, yF + 0.02)];
          H.mesh.poly(vp, H.nrm(df), c); H.mesh.poly(vp, [-H.nrm(df)[0], 0, -H.nrm(df)[2]], c, 0.6);
        }
        else H.fb(df, a0, a1, yF, yF + 0.06, 0, o1, stripe);
      }

      if (!H.noDoor && !H.driveIn) H.doorstep(SK, { side: H.sign(0x7108), clear: 0.16, y: H.DECK, potClear: 0.75 });

      // ---- THE BACK DOOR, where the floor really is: three wooden steps up to a landing, a rail on one side ---------
      if (bDoor) {
        const f = back, t = bT, c = HP.shade(body, 0.8), W = 0.52, L = 0.95, s = H.sign(0x710e);
        H.mb(f, t - 0.5, t + 0.5, FLOOR, FLOOR + 1.98, SK, SK + 0.05, ALU); H.mb(f, t - 0.41, t + 0.41, FLOOR + 0.02, FLOOR + 1.9, SK + 0.05, SK + 0.062, c);
        H.mb(f, t - 0.24, t + 0.24, FLOOR + 1.2, FLOOR + 1.65, SK + 0.062, SK + 0.07, 0x39434a); H.mb(f, t - s * 0.34 - 0.03, t - s * 0.34 + 0.03, FLOOR + 0.92, FLOOR + 1.02, SK + 0.062, SK + 0.12, 0xb9bcbd);
        H.fb(f, t - W, t + W, FLOOR - 0.09, FLOOR - 0.045, SK, L, deck);
        for (const q of [-1, 1]) for (const o of [0.2, L - 0.1]) H.fb(f, t + q * (W - 0.05) - 0.045, t + q * (W - 0.05) + 0.045, -0.2, FLOOR - 0.09, o - 0.045, o + 0.045, HP.shade(deck, 0.85));
        for (let i = 0; i < 3; i++) H.fb(f, t - W + 0.04, t + W - 0.04, FLOOR - 0.27 - i * 0.18 + 0.04, FLOOR - 0.27 - i * 0.18 + 0.085, L + i * 0.26 - 0.02, L + (i + 1) * 0.26, deck);
        for (const q of [-1, 1]) if (H.free) H.tubeF(f, [t + q * (W - 0.07), FLOOR - 0.2, L], [t + q * (W - 0.07), -0.05, L + 0.78], 0.05, HP.shade(deck, 0.8), 4);
        const r = t + s * (W - 0.05);
        for (const o of [0.2, L - 0.1]) H.fb(f, r - 0.035, r + 0.035, FLOOR - 0.045, FLOOR + 0.9, o - 0.035, o + 0.035, deck);
        H.fb(f, r - 0.05, r + 0.05, FLOOR + 0.86, FLOOR + 0.91, 0.12, L, deck); H.fb(f, r - 0.02, r + 0.02, FLOOR + 0.42, FLOOR + 0.51, 0.12, L, deck);
        if (H.free) { H.tubeF(f, [r, FLOOR + 0.88, L - 0.05], [r, FLOOR + 0.32, L + 0.76], 0.03, deck, 4); H.fb(f, r - 0.035, r + 0.035, -0.2, FLOOR + 0.34, L + 0.7, L + 0.77, deck); }
        H.platF(f, t - W, t + W, SK, L, FLOOR - 0.045); for (let i = 0; i < 3; i++) H.platF(f, t - W, t + W, L + i * 0.26, L + (i + 1) * 0.26, FLOOR - 0.185 - i * 0.18);
        H.solidF(f, r - 0.05, r + 0.05, 0, FLOOR + 0.9, 0.12, L); H.busy.push({ s: f.s, t0: t - 0.7, t1: t + 0.7, y0: 0, y1: 2.7 });
      }

      // ---- PROPANE CYLINDERS by one end wall, the drawbar under the other ----------------------
      const ends = H.faces.filter(function (f) { return f.s !== df.s && f.s !== (df.s ^ 1); });
      if (ends.length === 2) {
        const e0 = ends[H.hash(0x7109) < 0.5 ? 0 : 1], e1 = ends[e0 === ends[0] ? 1 : 0];
        // it came on wheels: the drawbar it was towed by, still under one end, on a block
        if (H.free && H.hash(0x710a) < 0.7) {
          const c = 0x4a4642, y = 0.42, o0 = SK + 0.04, o1 = 1.25;
          for (const sg of [-1, 1]) H.tubeF(e0, [sg * 0.62, y, o0], [0, y, o1], 0.05, c, 4);
          H.mb(e0, -0.09, 0.09, y - 0.05, y + 0.08, o1 - 0.06, o1 + 0.16, 0x35322f);
          H.tubeF(e0, [0, 0.02, o1 - 0.12], [0, y + 0.3, o1 - 0.12], 0.032, 0x6a6660, 5);
          H.mb(e0, -0.2, 0.2, -0.02, 0.1, o1 - 0.28, o1 + 0.06, 0x9b978d);
          H.solidF(e0, -0.3, 0.3, 0, 0.5, o0, o1 + 0.1);
        }
        // two propane cylinders on a slab, their valve caps, the pipe to the wall
        const gap = HP.spans(-e1.span/2+.08, e1.span/2-.08, holes
          .filter(h => h.s === e1.s).map(h => [h.t0-.06,h.t1+.06]))
          .sort((a,b) => (b[1]-b[0])-(a[1]-a[0]))[0];
        const tt = gap ? (gap[0]+gap[1])/2 : 0;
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

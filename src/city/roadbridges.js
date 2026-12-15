/* ============================================================
   city/roadbridges.js — WHERE A ROAD CROSSES WATER, IT IS A BRIDGE.

   Every deck in this world lies 8 cm over a flat plain, and the water is half
   a metre below that. So a road "bridge" was the road itself carried on over
   the river with a white box down each side and square blocks under it: a
   slab on the water, no way under it, nothing holding it up, no sign of where
   the land stops. The Overseas Highway crossed a kilometre of open sea the
   same way.

   A network route (city/highwaynet.js) now crosses water like a road does:

     the APPROACH   the deck climbs an embankment (a smooth ramp, 6 % at its
                    steepest), with the fill's side slopes drawn and a
                    guardrail along the drop (highways.js lays that rail);
     the ABUTMENT   a concrete wall at each bank, its cheek walls stepping
                    down with the fill, the girders bearing on its seat;
     the SPAN       a deck slab on steel girders, 2 to 3 m clear of the
                    water, on pile bents (a cap beam on round columns) at 18
                    to 24 m;
     the EDGE       a kerb and a two-rail steel railing on a country road, a
                    concrete parapet with a top rail on a freeway;
     the JOINTS     an expansion joint across the lanes at each abutment.

   WHAT MAKES IT SOLID. The lift is one number per station, BR.grade(s).
   highways.js adds it to the deck, the paint and its own furniture, and
   keeps every deck triangle as the floor (its "Highway decks" ground
   provider). The slab's lip, the abutment backwall tops and the fill's
   verge and slopes are handed to that same floor as they are drawn
   (ctx.surfQuad); the cheek wall copings are sloped platforms. Railings
   and end posts are height-banded colliders. A boat passes under: its
   water oracle already lets a channel through under a deck (city/river.js).

   WHERE: the straight axis-aligned runs of a route with water on BOTH sides
   for 12 m or more. The ramps must fit on the same straight run, clear of a
   banked curve and of any junction; a crossing that cannot fit them stays
   the causeway on fill it was (highways.js's armour stone).

   Pure geometry from the route's own stations: no rng.
   Exposes: CBZ.roadBridgePlan(ctx) -> { spans, grade, onSpan, onFill, near }
            CBZ.roadBridgeBuild(rec, plan, ctx)
            CBZ.roadBridges() -> the spans built (audit)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;

  const ABUT_BACK = 5;        // the abutment stands this far back from the water's edge
  const LANDING = 6;          // flat deck behind each abutment before the ramp starts
  const SLOPE = 1.6;          // fill side slope, metres out per metre down
  const SLAB = 0.34;          // deck slab and surfacing
  const EDGE = 0.28;          // the slab's lip outside the deck edge (carries the kerb)

  let _built = [];
  CBZ.roadBridges = function () { return _built.slice(); };

  function ss(t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }

  // ------------------------------------------------------------------
  //  THE PLAN: which stretches of this deck are bridges, and the lift
  // ------------------------------------------------------------------
  CBZ.roadBridgePlan = function (ctx) {
    const st = ctx.st, spans = [];
    if (!st || st.length < 2) return null;
    for (const run of ctx.runs) {
      const ra = st[run.i0].s, rb = st[run.i1].s;
      if (rb - ra < 80) continue;
      // the part of the run that is not banked (a curve's runoff reaches on to the straight)
      let lo = ra + 2, hi = rb - 2;
      for (let i = run.i0; i <= run.i1; i++) {
        if (!(st[i].e > 0)) continue;
        if (st[i].s < (ra + rb) / 2) lo = Math.max(lo, st[i].s + 4); else hi = Math.min(hi, st[i].s - 4);
      }
      // wet stretches, sampled every 4 m, then each edge found to the metre
      const wets = [];
      let w0 = null, prev = ra;
      for (let s = ra; s <= rb + 1e-6; s += 4) {
        const q = Math.min(s, rb), wet = ctx.wet(ctx.at(q));
        if (wet && w0 == null) w0 = edge(ctx, prev, q, true);
        if (!wet && w0 != null) { wets.push([w0, edge(ctx, prev, q, false)]); w0 = null; }
        prev = q;
      }
      if (w0 != null) wets.push([w0, rb]);
      // a bar of sand 40 m across is not two bridges
      for (let i = 0; i + 1 < wets.length; i++) {
        if (wets[i + 1][0] - wets[i][1] < 40) { wets[i][1] = wets[i + 1][1]; wets.splice(i + 1, 1); i--; }
      }
      for (const w of wets) {
        if (w[1] - w[0] < 12) continue;
        const sp = fit(ctx, w[0], w[1], lo, hi);
        if (sp) { sp.axis = run.axis; spans.push(sp); }
      }
    }
    if (!spans.length) return null;
    spans.sort(function (a, b) { return a.a0 - b.a0; });
    // two bridges whose ramps would overlap: the deck stays up between them
    for (let i = 0; i + 1 < spans.length; i++) if (spans[i + 1].r0 < spans[i].r1) spans[i].join = true;

    function grade(s) {
      let g = 0;
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i];
        let v = 0;
        if (s >= sp.t0 && s <= sp.t1) v = sp.H;
        else if (s < sp.t0) {
          if (i > 0 && spans[i - 1].join) v = 0;                    // the bridge before this one carries the deck to it
          else if (s > sp.r0) v = sp.H * ss((s - sp.r0) / (sp.t0 - sp.r0));
        } else if (sp.join) {
          const n = spans[i + 1];
          if (s < n.t0) v = sp.H + (n.H - sp.H) * ss((s - sp.t1) / Math.max(1, n.t0 - sp.t1));
        } else if (s < sp.r1) v = sp.H * ss((sp.r1 - s) / (sp.r1 - sp.t1));
        if (v > g) g = v;
      }
      return g;
    }
    return {
      spans: spans, grade: grade,
      // on the structure itself (abutment to abutment): highways.js lays no armour stone and no causeway rail
      onSpan: function (s) { for (const sp of spans) if (s >= sp.a0 - 0.5 && s <= sp.a1 + 0.5) return true; return false; },
      // up on the fill, outside the bridge's own railing: the approach guardrail
      onFill: function (s) {
        for (const sp of spans) if (s >= sp.t0 - 0.5 && s <= sp.t1 + 0.5) return false;
        return grade(s) > 0.5;
      },
      near: function (s) { for (const sp of spans) if (s >= sp.r0 - 10 && s <= sp.r1 + 10) return true; return false; },
    };
  };
  // the water's edge between two samples 4 m apart
  function edge(ctx, a, b, rising) {
    for (let s = a; s <= b + 1e-6; s += 1) { const wet = ctx.wet(ctx.at(Math.min(s, b))); if (wet === rising) return s; }
    return rising ? b : a;
  }
  // one crossing: abutments, landings, ramps, the height; null if the ramps cannot be laid
  function fit(ctx, w0, w1, lo, hi) {
    const a0 = w0 - ABUT_BACK, a1 = w1 + ABUT_BACK, L = a1 - a0;
    const H = L >= 160 ? 3.2 : (L >= 45 ? 2.7 : 2.1);
    const t0 = a0 - LANDING, t1 = a1 + LANDING;
    let RL = Math.max(45, Math.min(85, H / 0.04));
    // a junction box is level ground: the ramp must be down before it
    for (const g of ctx.gaps || []) {
      if (g.s1 > a0 - 1 && g.s0 < a1 + 1) return null;             // a road meets this one over the water
      if (g.s1 <= a0 && g.s1 + 2 > lo) lo = g.s1 + 2;
      if (g.s0 >= a1 && g.s0 - 2 < hi) hi = g.s0 - 2;
    }
    let r0 = t0 - RL, r1 = t1 + RL;
    if (r0 < lo) { if (t0 - lo < 28) return null; r0 = lo; }
    if (r1 > hi) { if (hi - t1 < 28) return null; r1 = hi; }
    return { w0: w0, w1: w1, a0: a0, a1: a1, t0: t0, t1: t1, r0: r0, r1: r1, H: H, L: L };
  }

  if (CBZ.addLandmass) CBZ.addLandmass(function () { _built = []; }, -1000);

  // ------------------------------------------------------------------
  //  THE STRUCTURE
  // ------------------------------------------------------------------
  CBZ.roadBridgeBuild = function (rec, BR, ctx) {
    const K = CBZ._hwyKit;
    if (!K || !BR || !BR.spans.length) return;
    const S = ctx.spec, half = ctx.half, at = ctx.at;
    const rural = S.lanesPerDir < 2;
    const A = new K.Acc(false), J = new K.Acc(false);
    const CONC = K.col(0xa9a79f), CONC_D = K.col(0x8f8d86), CONC_L = K.col(0xb9b7ae), STEEL = K.col(0x7d858c), STEEL_D = K.col(0x5a6066);
    // (the fill and the girders are lit like the road furniture, which
    //  renders about 2.7 times its colour in daylight, not by the terrain's
    //  own shader: so these are about a third of the grass's and of weathering
    //  steel's on-screen colour. At 0x4f7445 the bank was a pale mint wedge
    //  and the girders salmon.)
    // HARNESS TRAP: the 2.7 is read off daylight photos (a1, p-after), not
    // worked out from the lights.
    const RUST = K.col(0x4a3226), FILL = K.col(0x222b1a), FILL_D = K.col(0x2c2a22), JOINT = K.col(0x18191b);
    const cols = [], plats = [];
    // the floor: highways.js's deck surface index (a quad as drawn: tris abc, acd)
    const surf = ctx.surfQuad || function () {};
    const flatTop = function (c0, c1, l0, l1, y, Wf) {
      const a = Wf(c0, l0), b = Wf(c1, l0), c = Wf(c1, l1), d = Wf(c0, l1);
      surf([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]);
    };
    // an upright round column as a 10-sided prism
    function column(x, z, r, y0, y1, color) {
      const n = 10;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2;
        A.quad([x + Math.cos(a) * r, y0, z + Math.sin(a) * r], [x + Math.cos(b) * r, y0, z + Math.sin(b) * r],
          [x + Math.cos(b) * r, y1, z + Math.sin(b) * r], [x + Math.cos(a) * r, y1, z + Math.sin(a) * r], color);
      }
    }
    for (const sp of BR.spans) {
      const P0 = at(sp.a0), tx = P0.tx, tz = P0.tz, nx = P0.nx, nz = P0.nz;
      // world point at station s, lateral lat (the run is straight: one frame serves it)
      const W = function (s, lat) { return [P0.x + tx * (s - sp.a0) + nx * lat, P0.z + tz * (s - sp.a0) + nz * lat]; };
      const Y = S.deckY + sp.H;                    // the deck top across the structure
      const L = sp.L, mid = (sp.a0 + sp.a1) / 2;
      const bay = rural ? 18 : 24;
      const nb = Math.max(1, Math.round(L / bay));  // bays
      const GD = L / nb > 20 ? 1.15 : 0.95;         // girder depth for the bay it spans
      const seat = Y - 0.03 - SLAB - GD;            // top of the abutment seat and the bent caps

      // ---- the slab, with its lip
      { const c = W(mid, 0); A.box(c[0], Y - 0.03 - SLAB / 2, c[1], tx, tz, L / 2 + 0.4, SLAB / 2, half + EDGE, CONC); }
      flatTop(mid - L / 2 - 0.4, mid + L / 2 + 0.4, -(half + EDGE), half + EDGE, Y - 0.03, W);
      // ---- the girders: weathering steel, an edge pair and the inner ones at about 2.6 m
      {
        const ng = Math.max(3, Math.round((2 * half - 1.2) / 2.6) + 1);
        for (let g = 0; g < ng; g++) {
          const lat = -(half - 0.6) + (2 * half - 1.2) * g / (ng - 1), c = W(mid, lat);
          // (each end runs half a metre on to the abutment's seat: it bears there)
          A.box(c[0], seat + GD / 2, c[1], tx, tz, L / 2 + 0.5, GD / 2, 0.09, RUST);                 // web
          A.box(c[0], seat + 0.03, c[1], tx, tz, L / 2 + 0.5, 0.03, 0.24, RUST);                     // bottom flange
          A.box(c[0], seat + GD - 0.03, c[1], tx, tz, L / 2 + 0.5, 0.03, 0.2, RUST);                 // top flange
        }
        // cross frames at each bent and mid bay, so the girders are a deck and not loose beams
        for (let k = 0; k <= nb * 2; k++) {
          const c = W(sp.a0 + L * k / (nb * 2), 0);
          A.box(c[0], seat + GD * 0.5, c[1], nx, nz, half - 0.6, 0.07, 0.05, RUST);
        }
      }
      // ---- the bents: a cap beam on round columns, down through the water into the bed
      for (let k = 1; k < nb; k++) {
        const s = sp.a0 + L * k / nb, c = W(s, 0);
        A.box(c[0], seat - 0.45, c[1], nx, nz, half + 0.15, 0.45, 0.6, CONC_L);
        const nc = rural ? 2 : 4;
        for (let j = 0; j < nc; j++) {
          const lat = nc === 2 ? (j ? 1 : -1) * (half - 1.5) : -(half - 1.8) + (2 * half - 3.6) * j / (nc - 1), q = W(s, lat);
          column(q[0], q[1], 0.48, -3.6, seat - 0.9, CONC);
          // a collar at the waterline, where a pile is jacketed
          column(q[0], q[1], 0.6, -1.0, -0.15, CONC_D);
          cols.push({ minX: q[0] - 0.55, maxX: q[0] + 0.55, minZ: q[1] - 0.55, maxZ: q[1] + 0.55, y0: -4, y1: seat, noCam: true });
        }
      }
      // ---- the abutments
      for (const e of [[sp.a0, -1], [sp.a1, 1]]) {
        const s0 = e[0], land = e[1];              // `land` = the way inland along the route
        // the seat wall the girders bear on, and the backwall that holds the fill off them
        { const c = W(s0 + land * 0.7, 0); A.box(c[0], (seat - 3.0) / 2, c[1], tx, tz, 0.7, (seat + 3.0) / 2, half + EDGE + 0.3, CONC); }
        { const c = W(s0 + land * 1.15, 0); A.box(c[0], (seat + Y - 0.03) / 2, c[1], tx, tz, 0.25, (Y - 0.03 - seat) / 2, half + EDGE + 0.3, CONC_L); }
        flatTop(s0 + land * 1.15 - 0.25, s0 + land * 1.15 + 0.25, -(half + EDGE + 0.3), half + EDGE + 0.3, Y - 0.03, W);
        // bearings: a pad under each girder end
        {
          const ng = Math.max(3, Math.round((2 * half - 1.2) / 2.6) + 1);
          for (let g = 0; g < ng; g++) { const c = W(s0 + land * 0.35, -(half - 0.6) + (2 * half - 1.2) * g / (ng - 1)); A.box(c[0], seat + 0.02, c[1], tx, tz, 0.2, 0.05, 0.22, STEEL_D); }
        }
        // cheek walls: in the abutment's own plane, stepping down with the fill
        for (const side of [-1, 1]) {
          const w = SLOPE * sp.H + 0.5, e0 = side * (half + EDGE + 0.3), e1 = side * (half + EDGE + 0.3 + w);
          const sa = s0 + land * 0.2, sb = s0 + land * 0.8;
          const yTop0 = Y + 0.2, yTop1 = 0.35, yBot = -3.0;
          const a0 = W(sa, e0), a1 = W(sa, e1), b0 = W(sb, e0), b1 = W(sb, e1);
          A.quad([a0[0], yBot, a0[1]], [a1[0], yBot, a1[1]], [a1[0], yTop1, a1[1]], [a0[0], yTop0, a0[1]], CONC);        // water face
          A.quad([b0[0], yBot, b0[1]], [b1[0], yBot, b1[1]], [b1[0], yTop1, b1[1]], [b0[0], yTop0, b0[1]], CONC_D);      // fill face
          A.quad([a0[0], yTop0, a0[1]], [a1[0], yTop1, a1[1]], [b1[0], yTop1, b1[1]], [b0[0], yTop0, b0[1]], CONC_L);    // coping
          A.quad([a1[0], yBot, a1[1]], [b1[0], yBot, b1[1]], [b1[0], yTop1, b1[1]], [a1[0], yTop1, a1[1]], CONC_D);      // end
          // the coping is a sloped walk: up from the fill beside it, down to the deck's edge
          {
            const ux = nx * side, uz = nz * side, hl = (e1 - e0) * side / 2;
            const m = W((sa + sb) / 2, (e0 + e1) / 2), o = W((sa + sb) / 2, e0);
            const ex = Math.abs(ux) * hl + Math.abs(tx) * 0.3, ez = Math.abs(uz) * hl + Math.abs(tz) * 0.3;
            plats.push({ minX: m[0] - ex, maxX: m[0] + ex, minZ: m[1] - ez, maxZ: m[1] + ez, top: Math.max(yTop0, yTop1),
              obb: { cx: m[0], cz: m[1], ux: ux, uz: uz, hl: hl, hw: 0.3 },
              ramp: { dir: true, ox: o[0], oz: o[1], dx: ux, dz: uz, len: 2 * hl, y0: yTop0, y1: yTop1 } });
          }
        }
        // the expansion joint across the lanes (own decal layer so highway asphalt does not beat it)
        { const c = W(s0 + land * 0.1, 0); J.box(c[0], Y + 0.020, c[1], tx, tz, 0.16, 0.005, S.trav + 0.3, JOINT, true); }
      }
      // ---- the edge: kerb + railing (country road), parapet + top rail (freeway), landing to landing
      for (const side of [-1, 1]) {
        const lat = side * (half + EDGE - 0.2), len = sp.t1 - sp.t0, c = W((sp.t0 + sp.t1) / 2, lat);
        if (rural) {
          A.box(c[0], Y + 0.11, c[1], tx, tz, len / 2, 0.13, 0.2, CONC_L);                           // kerb
          for (let s = sp.t0 + 0.4; s <= sp.t1 - 0.3; s += 2.4) { const q = W(s, lat); A.box(q[0], Y + 0.24 + 0.43, q[1], tx, tz, 0.05, 0.43, 0.05, STEEL_D, true); }
          A.box(c[0], Y + 1.08, c[1], tx, tz, len / 2, 0.045, 0.06, STEEL);                          // top rail
          A.box(c[0], Y + 0.70, c[1], tx, tz, len / 2, 0.03, 0.04, STEEL);                           // mid rail
          A.box(c[0], Y + 0.44, c[1], tx, tz, len / 2, 0.03, 0.04, STEEL);                           // low rail
        } else {
          A.box(c[0], Y + 0.14, c[1], tx, tz, len / 2, 0.16, 0.26, CONC_L);                          // parapet foot
          A.box(c[0], Y + 0.55, c[1], tx, tz, len / 2, 0.27, 0.13, CONC);                            // parapet stem
          for (let s = sp.t0 + 1; s <= sp.t1 - 0.5; s += 3) { const q = W(s, lat); A.box(q[0], Y + 0.95, q[1], tx, tz, 0.04, 0.14, 0.04, STEEL_D, true); }
          A.box(c[0], Y + 1.11, c[1], tx, tz, len / 2, 0.04, 0.05, STEEL);                           // top rail
        }
        // end posts, where the railing hands over to the approach guardrail
        for (const s of [sp.t0, sp.t1]) { const q = W(s, lat); A.box(q[0], Y + 0.6, q[1], tx, tz, 0.28, 0.62, 0.24, CONC_D, true); }
        // solid from the kerb to the end posts' tops, banded to the deck's own
        // height, and out over the posts' outer halves at each end
        {
          const q0 = W(sp.t0 - 0.28, lat - 0.25), q1 = W(sp.t1 + 0.28, lat + 0.25);
          cols.push({ minX: Math.min(q0[0], q1[0]), maxX: Math.max(q0[0], q1[0]), minZ: Math.min(q0[1], q1[1]), maxZ: Math.max(q0[1], q1[1]),
            y0: Y - 0.4, y1: Y + 1.22, noCam: true });
        }
      }
      // ---- the fill: the embankment's side slopes, landing and ramp, each side of each approach
      for (const ap of [[sp.r0, sp.a0], [sp.a1, sp.r1]]) {
        const n = Math.max(2, Math.ceil((ap[1] - ap[0]) / 6));
        for (const side of [-1, 1]) {
          for (let i = 0; i < n; i++) {
            const sA = ap[0] + (ap[1] - ap[0]) * i / n, sB = ap[0] + (ap[1] - ap[0]) * (i + 1) / n;
            const gA = BR.grade(sA), gB = BR.grade(sB);
            if (!(gA > 0.02 || gB > 0.02)) continue;
            // (tucked 5 cm under the deck's edge: no slot of daylight between road and fill)
            const eA = W(sA, side * (half - 0.05)), eB = W(sB, side * (half - 0.05));
            // (the toe runs on down below the water line, -0.5: where the
            //  approach stands at the shore the bank goes into the water and
            //  does not end in a sheet floating over it; on land the ground
            //  covers the part below 0)
            const TOE = -0.9;
            const tA = W(sA, side * (half + EDGE + SLOPE * (gA - TOE) + 0.2)), tB = W(sB, side * (half + EDGE + SLOPE * (gB - TOE) + 0.2));
            // a gravel verge at the top, grass below it
            const mA = W(sA, side * (half + 0.55)), mB = W(sB, side * (half + 0.55));
            const yA = S.deckY + gA - 0.03, yB = S.deckY + gB - 0.03, dA = 0.2, dB = 0.2;
            const vA = [eA[0], yA, eA[1]], vB = [eB[0], yB, eB[1]];
            const uA = [mA[0], Math.max(-0.04, yA - dA), mA[1]], uB = [mB[0], Math.max(-0.04, yB - dB), mB[1]];
            const gA2 = [tA[0], TOE, tA[1]], gB2 = [tB[0], TOE, tB[1]];
            A.quad(vA, uA, uB, vB, FILL_D, true);
            A.quad(uA, gA2, gB2, uB, FILL, true);
            surf(vA, uA, uB, vB); surf(uA, gA2, gB2, uB);
          }
        }
        // under the deck itself the fill's top is the road bed: nothing to draw
      }
      {
        const vert = Math.abs(tz) > Math.abs(tx);
        const m = W(mid, 0);
        _built.push({ route: S.route || null, x: Math.round(m[0]), z: Math.round(m[1]), length: Math.round(L), rise: sp.H, bays: nb, vertical: vert, rural: rural });
      }
    }
    const mesh = A.mesh(K.mats().furn);
    if (mesh) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = "road-bridge"; rec.group.add(mesh); }
    const jMat = K.mats().furn.clone();
    jMat.polygonOffset = true; jMat.polygonOffsetFactor = -4; jMat.polygonOffsetUnits = -8;
    const jMesh = J.mesh(jMat);
    if (jMesh) { jMesh.castShadow = false; jMesh.receiveShadow = true; jMesh.name = "road-bridge-joints"; rec.group.add(jMesh); }
    if (CBZ.colliders) for (const c of cols) CBZ.colliders.push(c);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.platformAddMany) CBZ.platformAddMany(plats); else if (CBZ.platforms) for (const p of plats) CBZ.platforms.push(p);
  };
})();

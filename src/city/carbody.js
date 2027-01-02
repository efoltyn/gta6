/* ============================================================
   city/carbody.js — a car body is a LOFTED SHELL, not a stack of boxes.

   OWNER: "completely improving car ... it's going to look freaking car."

   WHAT WAS WRONG. Every road car was a side profile extruded straight
   across the width (a flat-sided prism), a trapezoid glass tub on top of
   it, and a pile of slabs for the hood, roof, pillars, rockers and wings,
   all flat-shaded. From a street three-quarter view that reads as a
   low-poly box stack: no curved hood, no crowned roof, no tumblehome,
   and wheels parked BESIDE the flanks instead of sitting in arches.

   WHAT THIS IS. One generator, driven by a per-class spec table:
     CBZ.carBody.loft(spec) -> {
       geos:  { paint, paintU, glass, trim, under }  BufferGeometry each
       doors: [{ spec, geos: { paint, dark, glass } }]  door leaves
       hood:  { S, zs, cut }  where the hood / engine cover is cut (enginebay.js)
       section(z), ctx samplers for the brand face / accessories
     }
   The body is a SECTIONAL LOFT: N stations along z (nose +z, tail -z),
   each a cross-section polyline with a FIXED point topology, mirrored:

      idx  point  what it is                  band above it (idx -> idx+1)
       0   C0     underbody centre             0 underbody
       1   A      wheel-well inner, floor      1 well inner wall (arches only)
       2   Wi     wheel-well inner, top        2 well ceiling / underbody
       3   Lip    rocker bottom / arch lip     3 rocker (black) / arch lip
       4   R      rocker top = DOOR SILL       4 lower flank (valance at ends)
       5   F      lower flank, widest          5 flank
       6   M      upper flank                  6 flank
       7   S      SHOULDER crease              7 shoulder top  (crease at S)
       8   G0     glass base / hood edge       8 DLO strip (black) / hood
       9   G0b    DLO top                      9 SIDE GLASS / pillars / hood
      10   G1     glass top = roof rail        10 rail, A/C pillars / hood
      11   R1     roof rail inboard            11 roof / WINDSHIELD / BACKLIGHT
      12   R2     roof crown                   12 roof ...
      13   RC     roof centre

   The GREENHOUSE is a blend: g(z) is 0 over the hood and the deck and 1
   under the roof; points 9..13 are lerp(hood/deck surface, roof, g). So
   the band between the cowl station and the roof-front station IS the
   raked windshield, the band between the roof-rear station and the deck
   IS the backlight, and the side-glass band grows out of the belt — no
   lid anywhere: the shell is open glass between the belt and the roof.

   WHEEL ARCHES are real openings: stations are placed on the arch circle
   and the lower-chain points (Wi, Lip, R, F, M) ride up around it, so the
   flank has a round hole with a black liner ceiling and an inner wall —
   the tyre sits IN the arch. DOORS are the shell cells inside the door
   rectangle, removed from the body and re-sampled from the SAME section
   function (so the skin is flush, 4 mm shut line) with thickness, an
   inner card and the pane; the hole gets painted jamb walls.

   Normals are smooth inside a panel group and CREASED at the shoulder,
   the hood/deck edges, the cowl and the deck line. Everything returned is
   plain non-indexed geometry (position + normal) so city/vehicles.js
   merges it into its per-material buckets like any other part.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const NP = 14;                       // points per half section
  const P = { C0: 0, A: 1, Wi: 2, Lip: 3, R: 4, F: 5, M: 6, S: 7, G0: 8, G0b: 9, G1: 10, R1: 11, R2: 12, RC: 13 };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // monotone cubic (Fritsch-Carlson) through [[z, v], ...] sorted by z:
  // smooth curves (a hood that bows, a roof that peaks) with no overshoot
  function mono(keys) {
    const k = keys.slice().sort((a, b) => a[0] - b[0]);
    const n = k.length;
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / Math.max(1e-6, k[i + 1][0] - k[i][0]));
    m[0] = d[0] || 0; m[n - 1] = d[n - 2] || 0;
    for (let i = 1; i < n - 1; i++) m[i] = (d[i - 1] * d[i] <= 0) ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
      if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return function (z) {
      if (z <= k[0][0]) return k[0][1];
      if (z >= k[n - 1][0]) return k[n - 1][1];
      let i = 0;
      while (i < n - 2 && z > k[i + 1][0]) i++;
      const hh = k[i + 1][0] - k[i][0], t = (z - k[i][0]) / hh;
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * hh * m[i] +
        (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * hh * m[i + 1];
    };
  }

  /* ---- the SHAPE: spec -> section(z) --------------------------------------
     spec (metres, car frame: +z nose, y up from the ground, +x = left):
       L, W                 overall length, body width at the fenders
       axles [zF, zR]       wheel centres; wheelR, wheelW, archGap
       yB                   rocker bottom (ride), noseLift/tailLift (overhang rise)
       zCowl zRoofF zRoofR zDeck   greenhouse hardpoints
       yNose yCowl yDeck yTail     hood/deck EDGE heights at those points
       hoodKeys/deckKeys    optional extra [z, y] edge keys (hood bow, deck kick)
       yRoof, roofKeys      roof centre height (+ optional [z,y] keys)
       hoodCrown roofCrown  centre rise over the edge / over the rail
       tumble               roof-rail x / glass-base x
       rcNose rcTail        plan corner radius of the bumpers
       endTaperN/T          plan narrowing of the overhangs (fraction)
       bulge tuck           fender flare / waist tuck (m)
       beltIn shoulderIn shoulderDrop    shoulder geometry
       winF (0..1) winR     windshield / backlight curvature
       sideGlassR sideGlassF   z-limits of the side glass (outside: paint)
       pillars [z,...]      black pillar strips in the side glass (B/D)
       archTrim             black arch lips (crossovers, trucks)
       blackPillars         A/C pillars in black (EV "floating roof")
       glassRoof            the roof crown is glass
       bed {z0, z1, floorY, sails} pickup bed (open top, walls, floor)
       openTail {floorY}    van: no tail cap (the tailgate closes it)
       doors [{id, side, row, z0, z1}]
       floorY               cabin floor (door sill drop)
       A CAR OF ITS OWN (city/carfuria.js): what everything else asks section(z)
       for, it gets shaped, so doors, lids, dents and plates fit it by themselves
         sculpt(z, pts, q)  moves the points of a section; q: { a: 0..1 in an
                            arch, g: greenhouse, W2 }
         sweep(x, z)        how far a point of the skin stands behind its section
                            (a nose whose corners fall back from the badge)
         hoodXk             where the lid's side lines run, share of the hood
         crisp              every line along the body is an edge
         lidCut { y, x }    how far down the tail the boot's lid reaches, and half its width there
         sillPaint          painted down to the last fold, no black plastic along the bottom
         round              and no edge at the shoulder, the hood or the deck either
         soft               one skin from the sill to the shoulder, no line at M
         holes [{ side 0 both, b0, b1, z0, z1 }]   skin that is not there: whoever
                            asks for one fills it (a duct, a lamp's bowl)
         openNose openTail2 no flat cap at that end, the same way
         street             the flank of an ordinary car: the line along it level over the
                            arches, the arches round with a rolled lip, one skin from the
                            hood over the shoulder down to that line
         ends { n, t }      how the nose (n) and the tail (t) are bowed: { bow, p } how far
                            the corners stand back and how late, prof [[y, back]..] the
                            profile from the valance up. It makes `sweep` for them.
         open               no roof at all: a windscreen in its frame, and from there to the deck
                            line a hole one sits in (city/carlido.js). Doors end at the belt. */
  function endSweep(S, W2, z0N, z0T) {
    const end = (E) => {
      if (!E) return null;
      const f = mono(E.prof), p = E.p || 2.4, bow = E.bow || 0;
      return (x, y) => bow * Math.pow(Math.min(1.05, Math.abs(x) / W2), p) + f(y);
    };
    const N = end(S.ends.n), T = end(S.ends.t), zN = S.L / 2, zT = -zN;
    return function (x, z, y) {
      if (N && z > z0N) return -N(x, y) * Math.pow((z - z0N) / (zN - z0N), 1.35);
      if (T && z < z0T) return T(x, y) * Math.pow((z0T - z) / (z0T - zT), 1.35);
      return 0;
    };
  }
  function makeShape(S) {
    const L = S.L, halfL = L / 2, W2 = S.W / 2;
    const zN = halfL, zT = -halfL;
    const zF = S.axles[0], zR = S.axles[1];
    const Ra = S.wheelR + (S.archGap != null ? S.archGap : 0.05);
    const wy = S.wheelR;
    const rcN = S.rcNose, rcT = S.rcTail;
    const midZ = (zF + zR) / 2, wb = zF - zR;
    if (S.ends && !S.sweep) S.sweep = endSweep(S, W2, zF + Ra + 0.04, zR - Ra - 0.04);
    // hood/deck EDGE height along z
    const edgeKeys = [[zT, S.yTail], [S.zDeck, S.yDeck], [S.zCowl, S.yCowl], [zN, S.yNose]]
      .concat(S.hoodKeys || [], S.deckKeys || [], S.beltKeys || []);
    const yEdge = mono(edgeKeys);
    const roofKeys = S.roofKeys && S.roofKeys.length
      ? S.roofKeys : [[S.zRoofR, S.yRoof - 0.02], [(S.zRoofR + S.zRoofF) / 2, S.yRoof], [S.zRoofF, S.yRoof - 0.02]];
    const yRoofFn = mono(roofKeys);
    const yBfn = function (z) {
      let y = S.yB;
      const fe = zF + Ra, re = zR - Ra;
      // (it has risen some way behind the wheel already: no heel hangs under the arch's end)
      const h = S.street ? 0.45 : 0;
      if (h) y += h * ((S.noseLift || 0) * sstep((z - zF) / Ra) + (S.tailLift || 0) * sstep((zR - z) / Ra));
      if (z > fe) y += (1 - h) * (S.noseLift || 0) * sstep((z - fe) / Math.max(0.1, zN - fe));
      if (z < re) y += (1 - h) * (S.tailLift || 0) * sstep((re - z) / Math.max(0.1, re - zT));
      return y;
    };
    // plan half-width with circular bumper corners and a gentle overhang taper
    function planHalf(z) {
      let hw = W2;
      const fe = zF + Ra * 0.6, re = zR - Ra * 0.6;
      if (z > fe) hw -= W2 * (S.endTaperN || 0.03) * sstep((z - fe) / Math.max(0.1, zN - fe));
      if (z < re) hw -= W2 * (S.endTaperT || 0.02) * sstep((re - z) / Math.max(0.1, re - zT));
      const dN = zN - z, dT = z - zT;
      if (dN < rcN) { const u = (rcN - dN) / rcN; hw -= rcN * (1 - Math.sqrt(Math.max(0, 1 - u * u))); }
      if (dT < rcT) { const u = (rcT - dT) / rcT; hw -= rcT * (1 - Math.sqrt(Math.max(0, 1 - u * u))); }
      return hw;
    }
    function bump(z) {
      const s = Ra * 1.35;
      return Math.exp(-Math.pow((z - zF) / s, 2)) + Math.exp(-Math.pow((z - zR) / s, 2));
    }
    function waist(z) { return Math.exp(-Math.pow((z - midZ) / (wb * 0.32), 2)); }
    // greenhouse blend
    function gFn(z) {
      if (S.zRoofF >= zN - 1e-6 && z >= S.zRoofR) return 1;
      if (z >= S.zCowl || z <= S.zDeck) return 0;
      if (S.open && z < S.zRoofF - 1e-6) return 0;
      if (z >= S.zRoofF) {                       // windshield: cowl (0) -> roof front (1)
        const u = (S.zCowl - z) / Math.max(1e-3, S.zCowl - S.zRoofF);
        const c = S.winF != null ? S.winF : 0.35;
        return clamp(1 - Math.pow(1 - u, 1 + c), 0, 1);
      }
      if (z <= S.zRoofR) {                       // backlight: deck (0) -> roof rear (1)
        const u = (z - S.zDeck) / Math.max(1e-3, S.zRoofR - S.zDeck);
        const c = S.winR != null ? S.winR : 0.5;
        return clamp(1 - Math.pow(1 - u, 1 + c), 0, 1);
      }
      return 1;
    }
    function archY(z) {
      let best = -1;
      for (let i = 0; i < 2; i++) {
        const dz = z - (i ? zR : zF);
        if (Math.abs(dz) < Ra) best = Math.max(best, wy + (S.flat ? Ra * 0.97 * Math.min(1, (Ra - Math.abs(dz)) / (Ra * 0.40)) : Math.sqrt(Ra * Ra - dz * dz)));      // (the faceted one's is cut out of the sheet, three straight edges)
      }
      return best;
    }
    const trackHalf = S.trackHalf;
    const xInBase = trackHalf - S.wheelW / 2 - 0.05;
    const crownH = S.hoodCrown != null ? S.hoodCrown : 0.05, crownD = S.deckCrown != null ? S.deckCrown : 0.035;
    const rC = S.roofCrown != null ? S.roofCrown : 0.05, dome = S.street ? (S.dome != null ? S.dome : 0.008) : 0;
    /* AN ORDINARY CAR'S FLANK. The line along it (M) stays at its height over
       the arches instead of riding up round them; the arch is a round hole
       with a rolled lip (Lip, R and F run round it as three close rings); the
       door between the line and the sill is a shade hollow, so it takes the
       ground's light below and the sky's above. */
    const dish = S.dish != null ? S.dish : 0.012, sillH = S.sillH != null ? S.sillH : 0.095, clad = S.archTrim ? 0.075 : 0.05;
    const fq = { hw: 0, yS: 0, yb: 0, base: 0, a: 0, bm: 0, inArch: false, cl: 0 }, sq = { a: 0, g: 0, W2: W2, yb: 0, ye: 0 };
    // the height at x of a skin whose edge lies at (xe, ye)
    function topAt(ye, crown, xe, x) { return ye + crown * (1 - Math.pow(Math.min(1, x / xe), 2)); }
    function put(pts, i, x, y) { const p = pts[i]; if (p) { p[0] = x; p[1] = y; } else pts[i] = [x, y]; }
    function flank(pts, z, q) {
      const r = lerp(sillH, S.archTrim ? 0.03 : 0.018, q.a), lip = S.archTrim ? 0.014 : 0.007;
      const yM0 = lerp(S.yB, q.yS, S.charY != null ? S.charY : 0.86);
      const yM = Math.min(q.yS - 0.028, Math.max(yM0, q.inArch ? q.base + clad + 0.018 : yM0));
      put(pts, P.Lip, q.hw - lerp(0.052, 0.010, q.a), q.base);
      put(pts, P.R, q.hw + lerp(S.sillOut != null ? S.sillOut : -0.012, lip, q.a), q.base + r);
      const over = S.archTrim ? sstep((z - zF - Ra * 0.8) / 0.12) + sstep((zR - Ra * 0.8 - z) / 0.12) : 0;      // (its cladding runs on round the bumpers)
      let yF = S.archTrim && q.inArch ? q.base + clad : Math.max(lerp(q.yb, q.yS, lerp(0.44, S.cladEnd || 0.27, Math.min(1, over))), q.inArch ? q.base + clad : 0);      // (its cladding is one width all the way down the arch)
      if (S.duct && z > S.duct.z0 - 0.02) yF = Math.max(yF, lerp(yF, yM - 0.05, sstep((z - S.duct.z0) / (S.duct.z1 - S.duct.z0)) * sstep((S.duct.z1 + 0.45 - z) / 0.4)));
      yF = Math.min(yF, yM - 0.012);
      put(pts, P.F, q.hw - dish * (1 - q.bm) + (S.archTrim ? lip * q.a * 0.8 : 0), yF);
      put(pts, P.M, q.hw + q.cl * (1 - 0.35 * q.bm), yM);
    }

    // (into: a section's points nobody needs any more, written over)
    function section(z, into) {
      const hwP = planHalf(z);
      const bm = bump(z), ws = waist(z);
      const hwLow = hwP + (S.bulge || 0) * bm - (S.tuck || 0) * ws * (1 - Math.min(1, bm));
      const hwS = hwP - (S.beltIn != null ? S.beltIn : 0.03) + (S.bulge || 0) * 0.45 * bm - (S.tuck || 0) * 0.4 * ws;
      // FENDER PEAKS: over the front wheel the hood EDGE rises and the hood
      // centre sinks, so the lid lies in a valley between two crisp fender
      // ridges (every sports car, most modern sedans). Fades out behind the
      // cowl so the windscreen base and the belt stay where the spec put them.
      const fpw = (S.fenderPeak || 0) * Math.exp(-Math.pow((z - zF) / (Ra * 1.5), 2)) * sstep((z - S.zCowl + 0.25) / 0.35);
      const ye = yEdge(z) + fpw;
      const yS = ye - (S.shoulderDrop != null ? S.shoulderDrop : 0.035);
      const yb = yBfn(z);
      const xG0 = Math.max(0.2, hwS - (S.shoulderIn != null ? S.shoulderIn : 0.035));
      // crown over the hood ahead of the cowl, over the deck behind the deck line
      const tC = sstep((z - S.zDeck) / Math.max(0.1, S.zCowl - S.zDeck));
      const crown = lerp(crownD, crownH, tC) - fpw * 1.5;
      const g = gFn(z);
      const yR0 = yRoofFn(z);
      const xRail = xG0 * (S.tumble != null ? S.tumble : 0.82);
      const ay = archY(z);
      const inArch = ay > yb + 1e-4;
      const aAmt = inArch ? clamp((ay - yb) / 0.08, 0, 1) : 0;
      const base = inArch ? ay : yb;
      const xIn = Math.min(xInBase, hwLow - 0.12);
      const pts = into || new Array(NP);
      put(pts, P.C0, 0, yb);
      put(pts, P.A, xIn, yb);
      put(pts, P.Wi, xIn, inArch ? ay : yb);
      put(pts, P.Lip, hwLow - lerp(0.06, 0.018, aAmt), base);
      put(pts, P.R, hwLow - lerp(0.024, 0.0, aAmt), base + lerp(0.10, 0.045, aAmt));
      const span = Math.max(0.05, yS - yb);
      const yFr = yb + 0.40 * span, yMr = yb + (S.charY != null ? S.charY : 0.72) * span;
      put(pts, P.F, hwLow, Math.max(inArch ? base + (yFr - yb) / span * (yS - base) : yFr, pts[P.R][1] + 0.02));
      // CHARACTER LINE at M: the point stands a few mm PROUD of the lower
      // flank and the band above it tumbles in to the shoulder, so the flank
      // breaks light along one crisp line (lit above, a shade darker below)
      // instead of one soft barrel from rocker to belt. Its own smoothing
      // group (cellGroup 9) keeps the break sharp.
      const cl = S.charLine != null ? S.charLine : 0.006;
      put(pts, P.M, hwLow + cl, Math.max(inArch ? base + (yMr - yb) / span * (yS - base) : yMr, pts[P.F][1] + 0.02));
      if (S.street) {
        fq.hw = hwLow; fq.yS = yS; fq.yb = yb; fq.base = base; fq.a = aAmt; fq.bm = Math.min(1, bm); fq.inArch = inArch; fq.cl = cl;
        flank(pts, z, fq);
      }
      put(pts, P.S, hwS, yS);
      put(pts, P.G0, xG0, ye);
      if (S.street && !S.flat) {                 // the pan rolls up into the bumpers: no corner of it hangs below them
        const t = clamp(1 - Math.min(zN - z, S.openTail ? 9 : z - zT) / 0.11, 0, 1), up = 0.05 * (1 - Math.sqrt(1 - t * t));
        for (let i = P.C0; i <= P.Lip; i++) pts[i][1] += up;
      }
      // greenhouse: lerp(surface under it, roof), per point
      const xb = xG0 - 0.012;
      put(pts, P.G0b, xG0 - 0.012 * g, topAt(ye, crown, xG0, xb) + 0.028 * g);
      for (let i = 0; i < 4; i++) {
        const rx = i === 0 ? xRail : i === 1 ? xRail - 0.05 : i === 2 ? xRail * 0.52 : 0;
        const ry = i === 0 ? yR0 - rC - 0.045 : i === 1 ? yR0 - rC - 0.004 : i === 2 ? yR0 - rC * 0.27 : yR0;
        const by = topAt(ye, crown, xG0, rx) + (i && dome ? dome * (1 - g) * sstep((z - S.zCowl + 0.02) / 0.3) * sstep((zN - z - 0.10) / 0.4) : 0);
        put(pts, P.G1 + i, rx, by + (ry - by) * g);
      }
      if (S.sculpt) { sq.a = aAmt; sq.g = g; sq.yb = yb; sq.ye = ye; S.sculpt(z, pts, sq); }
      // the arch's inner wall ends under the skin: where the hood lies low between two high wings it stood out of it
      if (inArch) pts[P.Wi][1] = Math.max(yb, Math.min(pts[P.Wi][1], upperAt(pts, pts[P.Wi][0]) - 0.02));
      if (S.sculpt) return { pts: pts, g: g, z: z, hwLow: Math.max(pts[P.F][0], pts[P.M][0]), hwS: pts[P.S][0], yEdge: pts[P.G0][1], yB: yb, xG0: pts[P.G0][0], inArch: inArch };
      return { pts: pts, g: g, z: z, hwLow: hwLow, hwS: hwS, yEdge: ye, yB: yb, xG0: xG0, inArch: inArch };
    }
    return {
      section: section, yEdge: yEdge, planHalf: planHalf, archY: archY, gFn: gFn,
      Ra: Ra, zN: zN, zT: zT, zF: zF, zR: zR, W2: W2,
    };
  }

  // ---- STATIONS ------------------------------------------------------------
  function stationsFor(S, SH) {
    const zN = SH.zN, zT = SH.zT;
    const hard = [], soft = [];
    hard.push(zN, zT);
    // bumper corners on the circle (dense at the tip where the curve turns)
    [0.04, 0.14, 0.3, 0.52, 0.78, 1.0].forEach((f) => {
      const a = f * Math.PI / 2;
      soft.push(zN - S.rcNose * (1 - Math.cos(a)), zT + S.rcTail * (1 - Math.cos(a)));
    });
    // arches: stations ON the circle, so the opening is round
    for (const wz of [SH.zF, SH.zR]) {
      const yb = S.yB;
      const s0 = clamp((yb - S.wheelR) / SH.Ra, -0.99, 0.99);
      const th0 = Math.asin(s0);
      const n = S.street ? 24 : 10;
      for (let i = 0; i <= n; i++) {
        const th = th0 + (Math.PI - 2 * th0) * i / n;
        hard.push(wz + SH.Ra * Math.cos(th));
      }
      hard.push(wz + SH.Ra + 0.03, wz - SH.Ra - 0.03);
      if (S.flat) hard.push(wz + SH.Ra * 0.6, wz - SH.Ra * 0.6);
    }
    // greenhouse hardpoints + interior samples of the rakes
    [S.zCowl, S.zRoofF, S.zRoofR, S.zDeck].forEach((z) => { if (z > zT && z < zN) hard.push(z); });
    for (let i = 1; i < 4; i++) {
      soft.push(lerp(S.zCowl, S.zRoofF, i / 4));
      soft.push(lerp(S.zDeck, S.zRoofR, i / 4));
    }
    (S.doors || []).forEach((d) => { hard.push(d.z0, d.z1); });
    (S.pillars || []).forEach((z, i) => { const h = pillarHalf(S, i); hard.push(z - h, z + h); });
    if (S.sideGlassR != null) hard.push(S.sideGlassR);
    if (S.bed) hard.push(S.bed.z0, S.bed.z1);
    (S.extraStations || []).forEach((z) => soft.push(z));
    (S.holes || []).forEach((h) => { hard.push(h.z0, h.z1); });
    if (S.ends) for (let i = 1; i < 5; i++) { soft.push(lerp(zN - S.rcNose, SH.zF + SH.Ra + 0.03, i / 5)); soft.push(lerp(zT + S.rcTail, SH.zR - SH.Ra - 0.03, i / 5)); }
    let all = hard.map((z) => ({ z: z, h: true })).concat(soft.map((z) => ({ z: z, h: false })));
    all = all.filter((s) => s.z >= zT - 1e-6 && s.z <= zN + 1e-6).sort((a, b) => a.z - b.z);
    const out = [];
    for (const s of all) {
      const last = out[out.length - 1];
      if (last && s.z - last.z < 0.018) { if (s.h && !last.h) out[out.length - 1] = s; continue; }
      out.push(s);
    }
    // fill long gaps (max 0.32 m) so curvature reads
    const z = [];
    for (let i = 0; i < out.length; i++) {
      if (i > 0) {
        const gap = out[i].z - out[i - 1].z, n = Math.ceil(gap / 0.32);
        for (let k = 1; k < n; k++) z.push(out[i - 1].z + gap * k / n);
      }
      z.push(out[i].z);
    }
    return z;
  }

  // half the width of black pillar i: the B-pillar 45 mm, the rest what the body says
  const pillarHalf = (S, i) => (i && S.pillarW ? S.pillarW / 2 : 0.045);

  // keep the part of a closed 2D polygon where a*x + b*y + c >= 0 (one
  // Sutherland-Hodgman pass): the tail cap is cut along the lid's edges
  function clipHalf(poly, a, b, c) {
    const out = [];
    if (!poly || poly.length < 3) return out;
    const f = (q) => a * q[0] + b * q[1] + c;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const fp = f(p), fq = f(q);
      if (fp >= 0) out.push(p);
      if ((fp >= 0) !== (fq >= 0)) {
        const t = fp / (fp - fq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    const clean = [];
    for (let i = 0; i < out.length; i++) {
      const l = clean[clean.length - 1];
      if (l && Math.hypot(out[i][0] - l[0], out[i][1] - l[1]) < 1e-5) continue;
      clean.push(out[i]);
    }
    if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) < 1e-5) clean.pop();
    return clean.length >= 3 ? clean : [];
  }
  // outer x of a section's flank (Lip..G0 chain) at height y, -1 off it
  function sideXOf(sc, y) {
    const p = sc.pts; let xo = -1;
    for (let i = P.Lip; i < P.G0; i++) {
      const a = p[i], b = p[i + 1];
      if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) xo = Math.max(xo, lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])));
    }
    return xo;
  }

  // ---- geometry accumulators ----------------------------------------------
  function Acc() { this.p = new CBZ.Row(Float32Array); this.n = new CBZ.Row(Float32Array); }
  Acc.prototype.tri = function (a, b, c, na, nb, nc) {
    if (!na) na = nb = nc = faceN(a, b, c);
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2]); this.p.push(c[0], c[1], c[2]);
    this.n.push(na[0], na[1], na[2], nb[0], nb[1], nb[2]); this.n.push(nc[0], nc[1], nc[2]);
  };
  Acc.prototype.geo = function () {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p.all(), 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n.all(), 3));
    this.p.over(); this.n.over();
    g.computeBoundingSphere();
    return g;
  };
  function faceN(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }
  function unit(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function triArea2(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  // quad a,b,c,d (in order around) wound to face `toward` (a point)
  function quadToward(acc, a, b, c, d, toward) {
    const n = faceN(a, b, c);
    const dot = n[0] * (toward[0] - a[0]) + n[1] * (toward[1] - a[1]) + n[2] * (toward[2] - a[2]);
    if (dot >= 0) { acc.tri(a, b, c); acc.tri(a, c, d); } else { acc.tri(a, c, b); acc.tri(a, d, c); }
  }
  function quadDir(acc, a, b, c, d, dir) {
    const n = faceN(a, b, c);
    if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] >= 0) { acc.tri(a, b, c); acc.tri(a, c, d); }
    else { acc.tri(a, c, b); acc.tri(a, d, c); }
  }

  // ---- THE LOFT --------------------------------------------------------------
  // (a piece at a time: the shell of a new street body was 15 ms in one step. Whoever wants it now drains it)
  function loft(S) { const it = loftSteps(S); let q = it.next(); while (!q.done) q = it.next(); return q.value; }
  function* loftSteps(S) {
    const SH = makeShape(S);
    const zs = stationsFor(S, SH);
    const NS = zs.length;
    const secs = zs.map((z) => SH.section(z));
    const zDeck = S.zDeck, zCowl = S.zCowl, zRoofF = S.zRoofF, zRoofR = S.zRoofR;
    const pillars = S.pillars || [];
    const doors = S.doors || [];
    const bed = S.bed || null;
    // black lower valance reach at each end: trucks and crossovers wear plastic
    // bumpers, a car wears painted ones (its black is the rocker lip only)
    const Tend = S.valance != null ? S.valance : (S.archTrim && !S.street ? 0.30 : 0);

    function sideGlassMat(zc) {
      for (let i = 0; i < pillars.length; i++) if (Math.abs(zc - pillars[i]) < pillarHalf(S, i)) return "trim";
      if (S.sideGlassR != null && zc < S.sideGlassR) return "paint";
      if (S.sideGlassF != null && zc > S.sideGlassF) return "paint";
      return "glass";
    }
    // material of cell (interval s -> s+1, band b)
    function cellMat(s, b) {
      const zc = (zs[s] + zs[s + 1]) / 2;
      const gg = Math.max(secs[s].g, secs[s + 1].g), gmin = Math.min(secs[s].g, secs[s + 1].g);
      const inArch = secs[s].inArch && secs[s + 1].inArch;
      if (b <= 2) return "under";
      if (b === 3 && S.ends && (zc > SH.zF + SH.Ra || zc < SH.zR - SH.Ra)) return "trim";
      if (b === 3) return S.sillPaint || (inArch && !S.archTrim) ? "paint" : "trim";
      if (b === 4 && S.street && S.archTrim) return inArch || (S.ends && (zc > SH.zF + SH.Ra || zc < SH.zR - SH.Ra)) ? "trim" : "paint";
      if (b === 4) return (zc > SH.zN - Tend || zc < SH.zT + Tend) ? "trim" : (inArch && S.archTrim ? "trim" : "paint");
      if (b <= 7) return "paint";
      if (gg < 0.02) return "paint";
      if (b === 8) return S.sideGlassR != null && zc < S.sideGlassR ? "paint" : "trim";      // (the moulding under the side glass ends with it)
      if (b === 9) return sideGlassMat(zc);
      if (b === 10) return S.blackPillars && gmin < 0.999 ? "trim" : "paintU";
      // 11, 12: roof / windshield / backlight
      if (gmin >= 0.999) return (S.glassRoof && b === 12) ? "glass" : "paintU";
      if (zc > zRoofF) return "glass";
      if (zc < zRoofR) return (S.backGlassR != null && zc < S.backGlassR) ? "paintU" : "glass";
      return "paintU";
    }
    // smoothing group: creases at the rocker, shoulder, hood edge, cowl, deck
    function cellGroup(s, b) {
      const zc = (zs[s] + zs[s + 1]) / 2;
      if (b <= 3) return b;
      if (S.crisp) return b <= 7 ? b : b === 12 && zc > zCowl ? 15 : b === 12 && zc < zDeck ? 14 : b === 12 ? 13 : zc < zDeck ? 10 : zc < zCowl ? 11 : 12;
      if (S.round && Math.max(secs[s].g, secs[s + 1].g) < 0.02) return 4;      // no edge anywhere: hammered over a wooden form
      if (b <= 5) return 4;
      if (S.street) return b <= 7 || Math.max(secs[s].g, secs[s + 1].g) < 0.02 ? 4 : 7;      // hood, shoulder and flank are one skin: the light fades over the shoulder, no edge in it
      if (b === 6) return S.flat || S.soft ? 4 : 9;              // above the character line
      if (b === 7) return 5;
      const reg = zc < zDeck ? 0 : zc < zCowl ? 1 : 2;
      return 6 + reg;
    }
    // which cells belong to a door (removed from the body)
    function cellDoor(s, b, side) {
      if (b < 4 || b > (S.open ? 7 : 9)) return -1;
      const zc = (zs[s] + zs[s + 1]) / 2;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (d.side === side && zc > d.z0 && zc < d.z1) return i;
      }
      return -1;
    }
    function cellHole(s, b, side) {
      const H = S.holes; if (!H) return false; const zc = (zs[s] + zs[s + 1]) / 2;
      for (let i = 0; i < H.length; i++) { const h = H[i]; if (b >= h.b0 && b <= h.b1 && zc > h.z0 && zc < h.z1 && (!h.side || h.side === side)) return true; }
      return false;
    }
    // an open car: nothing over the belt behind the screen, and none of the side glass beside it
    function cellOpen(s, b) {
      if (!S.open || b < 8) return false; const zc = (zs[s] + zs[s + 1]) / 2;
      return zc < zCowl && zc > zDeck && (zc < zRoofF || b < 10);
    }
    function cellBed(s, b) {
      if (!bed || b < (bed.sails ? 11 : 8)) return false;
      const zc = (zs[s] + zs[s + 1]) / 2;
      return zc > bed.z0 && zc < bed.z1;
    }
    /* THE BOOT LID / TAILGATE IS A PANEL THAT OPENS (trunk wave, 2026-10-22).
       Owner: carry a man to the back of a car and put him IN THE TRUNK. The
       seam was a painted line; the lid is now the shell cells it outlined,
       cut out of the body and handed back as a hinged leaf (out.lid), with a
       real black box under it (the cavity) that a curled body fits in.
         boot  the deck from the tail to the backlight base + the top of the
               tail face; hinged at the backlight base, the tail rises
         gate  the same deck + the backlight; hinged at the roof's rear edge
       A boot's tail face is cut ABOVE the tail lamps (a saloon's lamps stay
       on the body); a gate runs down to the bumper inside the D-pillars and
       carries the inner halves of the lamps (see the cut below). */
    const lid = (function () {
      const k = S.rearLid;
      if ((k !== "boot" && k !== "gate") || bed || S.flat || S.openTail || S.trunk === false) return null;
      const zT = SH.zT;
      const sT = SH.section(zT + 0.002), sL = SH.section(zT + 0.02);
      const lowT = sT.pts[P.R][1], topT = sT.pts[P.RC][1];
      const lampTop = lerp(sL.pts[P.R][1], sL.pts[P.RC][1], 0.68) + 0.09;     // carparts tailY + the tallest lens
      /* A BOOT lid stops above the tail lamps (a saloon's lamps are the
         body's). A TAILGATE is a real door down to the bumper: its painted
         lower panel carries the plate and the inner halves of the lamps, the
         D-pillar posts beside it the outer halves (playercars.js
         adoptLidParts splits each lamp at the line), as on a real hatch. */
      let cutY = k === "gate" ? lerp(lowT, sT.yEdge, 0.30) : Math.max(lerp(lowT, sT.yEdge, 0.58), lampTop);
      cutY = Math.min(cutY, Math.min(sT.yEdge, topT) - 0.05);
      if (S.lidCut) cutY = S.lidCut.y;
      const sx = sideXOf(sT, cutY), sxL = sideXOf(sT, lampTop - 0.09);
      const halfX = S.lidCut ? S.lidCut.x : Math.max(0.2, k === "gate" ? Math.max(0.35, Math.min(sx, sxL > 0 ? sxL : sx) - 0.22) : sx - 0.09);
      const zH = k === "gate" ? S.zRoofR : S.zDeck;
      const hs = SH.section(zH);
      return { kind: k, cutY: cutY, halfX: halfX, zHinge: zH, yHinge: hs.pts[P.RC][1], zDeck: S.zDeck };
    })();
    function cellLid(s, b) {
      if (!lid || b < 8) return false;
      const zc = (zs[s] + zs[s + 1]) / 2;
      if (zc < lid.zDeck) return true;                                  // the deck
      return lid.kind === "gate" && b >= 11 && zc < lid.zHinge;         // the backlight
    }
    const V = (s, p, side) => { const q = secs[s].pts[p]; return [side * q[0], q[1], zs[s] + (S.sweep ? S.sweep(q[0], zs[s], q[1]) : 0)]; };

    // pass 1: area-weighted smooth normals per (station, point, group, side)
    const nAcc = new Map();
    const key = (s, p, gid, side) => ((s * NP + p) * 16 + gid) * 2 + (side > 0 ? 1 : 0);
    function addN(k, n, w) {
      let a = nAcc.get(k);
      if (!a) { a = [0, 0, 0]; nAcc.set(k, a); }
      a[0] += n[0] * w; a[1] += n[1] * w; a[2] += n[2] * w;
    }
    // cell corner order such that (a, b, c) is outward: a=(s,p) b=(s,p+1) c=(s+1,p+1) d=(s+1,p) for side +1
    function cellQuad(s, b, side) {
      const a = V(s, b, side), bb = V(s, b + 1, side), c = V(s + 1, b + 1, side), d = V(s + 1, b, side);
      return side > 0 ? [a, bb, c, d, [s, b], [s, b + 1], [s + 1, b + 1], [s + 1, b]]
                      : [a, d, c, bb, [s, b], [s + 1, b], [s + 1, b + 1], [s, b + 1]];
    }
    for (let side = -1; side <= 1; side += 2) {
      for (let s = 0; s < NS - 1; s++) {
        if ((s & 7) === 7) yield;
        for (let b = 0; b < NP - 1; b++) {
          const q = cellQuad(s, b, side), gid = cellGroup(s, b);
          const t1 = [q[0], q[1], q[2]], t2 = [q[0], q[2], q[3]];
          const i1 = [q[4], q[5], q[6]], i2 = [q[4], q[6], q[7]];
          [[t1, i1], [t2, i2]].forEach(function (T) {
            const ar = triArea2(T[0][0], T[0][1], T[0][2]);
            if (ar < 1e-9) return;
            const n = faceN(T[0][0], T[0][1], T[0][2]);
            for (let k = 0; k < 3; k++) addN(key(T[1][k][0], T[1][k][1], gid, side), n, ar);
          });
        }
      }
    }
    function normalAt(s, p, gid, side) {
      const a = nAcc.get(key(s, p, gid, side));
      if (!a) return [side, 0, 0];
      const l = Math.hypot(a[0], a[1], a[2]) || 1, n = [a[0] / l, a[1] / l, a[2] / l];
      if (!S.ends || (s !== 0 && s !== NS - 1)) return n;
      // where the skin turns over onto the face at the end of the car there is no edge
      const q = secs[s].pts[p], c = endN(side * q[0], q[1], s ? 1 : -1);
      return n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > 0.3 ? unit([n[0] + c[0], n[1] + c[1], n[2] + c[2]]) : n;
    }
    // the way the bowed face of an end looks at (x, y)
    function endN(x, y, dir) {
      const e = 0.008, z = dir > 0 ? SH.zN : SH.zT, D = (a, b) => S.sweep(Math.abs(a), z, b);
      return unit([-(D(x + e, y) - D(x - e, y)) / (2 * e) * dir, -(D(x, y + e) - D(x, y - e)) / (2 * e) * dir, dir]);
    }

    // pass 2: emit body cells by material (door + bed cells skipped)
    const acc = { paint: new Acc(), paintU: new Acc(), glass: new Acc(), trim: new Acc(), under: new Acc() };
    // Per-pane glass accumulators so intact cars still draw ONE merged glass mesh
    // while crashdeform.js CBZ.carGlass can split out exact windshield / rear /
    // quarter / roof panes on the first shot or impact (zero draw-call cost intact).
    const gPanes = { windshield: new Acc(), rear: new Acc(), roof: new Acc(), quarterL: new Acc(), quarterR: new Acc() };
    function glassPaneKey(s, b, side) {
      const zc = (zs[s] + zs[s + 1]) / 2;
      const gmin = Math.min(secs[s].g, secs[s + 1].g);
      if (b >= 11) {
        if (gmin >= 0.999) return "roof";
        if (zc > zRoofF) return "windshield";
        if (zc < zRoofR) return "rear";
        return "roof";
      }
      return side > 0 ? "quarterL" : "quarterR";
    }
    // the lid's own buckets: outer paint, its glass (a tailgate's backlight),
    // and the dark inner skin you see when it stands open
    const lacc = lid ? { paint: new Acc(), glass: new Acc(), dark: new Acc() } : null;
    const LID_T = 0.028;
    // a lid cell, outside and in: the skin exactly where the body's was (so
    // shut it IS the body), and the inner panel LID_T under it, facing in
    function lidCell(q, n, m) {
      const tgt = m === "glass" ? lacc.glass : m === "trim" ? lacc.dark : lacc.paint;
      const tris = [[0, 1, 2], [0, 2, 3]];
      for (const t of tris) {
        const a = q[t[0]], b = q[t[1]], c = q[t[2]];
        if (triArea2(a, b, c) <= 1e-9) continue;
        tgt.tri(a, b, c, n[t[0]], n[t[1]], n[t[2]]);
        if (m === "glass") continue;
        const nn = [n[t[0]], n[t[1]], n[t[2]]].map((v, i) => v || faceN(a, b, c));
        const ia = a.map((v, k) => v - nn[0][k] * LID_T), ib = b.map((v, k) => v - nn[1][k] * LID_T), ic = c.map((v, k) => v - nn[2][k] * LID_T);
        lacc.dark.tri(ia, ic, ib, nn[0].map((v) => -v), nn[2].map((v) => -v), nn[1].map((v) => -v));
      }
    }
    /* THE PILLAR BEHIND THE LAST SIDE GLASS HAS TWO SIDES. The skin is seen from outside only:
       through the back window the far one was not there, and the roof stood on air. (A van,
       whose blind wall is its hold, lines that itself.) */
    const lined = !S.open && S.sideGlassR != null && S.sideGlassR < zRoofR + 0.45;
    const blind = (s, b, m) => lined && (b === 9 || b === 10) && (m === "paint" || m === "paintU") && Math.min(secs[s].g, secs[s + 1].g) > 0.02 && (zs[s] + zs[s + 1]) / 2 < S.sideGlassR;
    for (let side = -1; side <= 1; side += 2) {
      for (let s = 0; s < NS - 1; s++) {
        if ((s & 7) === 7) yield;
        for (let b = 0; b < NP - 1; b++) {
          if (cellDoor(s, b, side) >= 0 || cellBed(s, b) || cellOpen(s, b) || cellHole(s, b, side)) continue;
          const m = cellMat(s, b), gid = cellGroup(s, b), q = cellQuad(s, b, side);
          // S.flat: faceted on purpose (the stainless wedge truck) — face normals
          const n = S.flat ? [null, null, null, null] : [q[4], q[5], q[6], q[7]].map((ix) => normalAt(ix[0], ix[1], gid, side));
          if (cellLid(s, b)) { lidCell(q, n, m === "paintU" ? "paint" : m); continue; }
          // the wells close toward the cabin too: a tyre never shows past the end of the dash
          if ((b === P.A || b === P.Wi) && (secs[s].inArch || secs[s + 1].inArch)) [[0, 2, 1], [0, 3, 2]].forEach((t) => { if (triArea2(q[t[0]], q[t[1]], q[t[2]]) > 1e-9) acc.under.tri(q[t[0]], q[t[1]], q[t[2]]); });
          const dst = m === "glass" ? gPanes[glassPaneKey(s, b, side)] : acc[m];
          if (triArea2(q[0], q[1], q[2]) > 1e-9) dst.tri(q[0], q[1], q[2], n[0], n[1], n[2]);
          if (triArea2(q[0], q[2], q[3]) > 1e-9) dst.tri(q[0], q[2], q[3], n[0], n[2], n[3]);
          if (blind(s, b, m)) for (const t of [[0, 2, 1], [0, 3, 2]]) {
            const c = t.map((k) => { const f = n[k] || faceN(q[0], q[1], q[2]); return q[k].map((v, i) => v - f[i] * 0.022); });
            if (triArea2(c[0], c[1], c[2]) > 1e-9) acc.trim.tri(c[0], c[1], c[2]);
          }
        }
      }
    }

    yield;
    // pass 3: END CAPS — the flat fascia (nose) and tail face
    function capPoly(s) {
      const pts = secs[s].pts, ring = [];
      for (let i = 0; i < NP; i++) ring.push([pts[i][0], pts[i][1]]);
      for (let i = NP - 2; i >= 1; i--) ring.push([-pts[i][0], pts[i][1]]);
      const out = [];
      for (let i = 0; i < ring.length; i++) {
        const q = ring[i], l = out[out.length - 1];
        if (l && Math.hypot(q[0] - l[0], q[1] - l[1]) < 1e-4) continue;
        out.push(q);
      }
      if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-4) out.pop();
      return out;
    }
    /* a flat end of a car whose ends bow (S.sweep): the same polygon, cut into upright
       strips a hand wide and laid on the bow, shaded as one curve */
    const bowAt = (x, z, y) => S.sweep ? S.sweep(Math.abs(x), z, y) : 0;
    /* the face of a car whose ends bow both ways (S.ends): the polygon cut into
       tiles a hand wide, each corner laid on the bow. A corner on the rim lies on
       the chord the shell's own edge is, and takes the shell's shading. */
    function tiled(poly, z, dirZ, target, dz) {
      const s = z < 0 ? 0 : NS - 1, ring = secs[s].pts, E = z < 0 ? S.ends.t : S.ends.n;
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const cuts = (a, b, list) => { const o = [a]; list.sort((p, q) => p - q).forEach((v) => { if (v - o[o.length - 1] > 0.012 && b - v > 0.012) o.push(v); }); o.push(b); return o; };
      const xl = [], yl = [lowY(s)];
      for (let k = -9; k <= 9; k++) xl.push(k * 0.105);
      E.prof.forEach((k, i) => { yl.push(k[0]); const n = E.prof[i + 1]; if (n && n[0] - k[0] > 0.09) yl.push((k[0] + n[0]) / 2); });
      const X = cuts(x0, x1, xl), Y = cuts(y0, y1, yl), memo = new Map();
      const at = function (q) {
        const k = q[0].toFixed(5) + q[1].toFixed(5); let v = memo.get(k); if (v) return v;
        const ax = Math.abs(q[0]), sd = q[0] < 0 ? -1 : 1; let zz = null, n = endN(q[0], q[1], dirZ);
        for (let p = 0; p < NP - 1; p++) {
          const a = ring[p], b = ring[p + 1], L2 = (b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]); if (L2 < 1e-8) continue;
          const t = clamp(((ax - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L2, 0, 1);
          if (Math.hypot(ax - lerp(a[0], b[0], t), q[1] - lerp(a[1], b[1], t)) > 1e-4) continue;
          zz = lerp(bowAt(a[0], z, a[1]), bowAt(b[0], z, b[1]), t);
          if (p >= P.R) { const g = cellGroup(s ? NS - 2 : 0, p), u = normalAt(s, p, g, sd), w = normalAt(s, p + 1, g, sd), m = unit([lerp(u[0], w[0], t), lerp(u[1], w[1], t), lerp(u[2], w[2], t)]); if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.5) n = m; }
          break;
        }
        v = { p: [q[0], q[1], z + (zz != null ? zz : bowAt(q[0], z, q[1])) + (dz || 0)], n: n }; memo.set(k, v); return v;
      };
      for (let i = 0; i + 1 < X.length; i++) {
        const col = clipHalf(clipHalf(poly, 1, 0, -X[i]), -1, 0, X[i + 1]); if (col.length < 3) continue;
        for (let j = 0; j + 1 < Y.length; j++) {
          const c = clipHalf(clipHalf(col, 0, 1, -Y[j]), 0, -1, Y[j + 1]); if (c.length < 3) continue;
          const to = typeof target === "function" ? target((Y[j] + Y[j + 1]) / 2) : target;
          let tris; try { tris = THREE.ShapeUtils.triangulateShape(c.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch (err) { continue; }
          for (const t of tris) {
            const a = at(c[t[0]]), b = at(c[t[1]]), d = at(c[t[2]]); if (triArea2(a.p, b.p, d.p) < 1e-9) continue;
            const f = (b.p[0] - a.p[0]) * (d.p[1] - a.p[1]) - (b.p[1] - a.p[1]) * (d.p[0] - a.p[0]);
            if (f * dirZ >= 0) to.tri(a.p, b.p, d.p, a.n, b.n, d.n); else to.tri(a.p, d.p, b.p, a.n, d.n, b.n);
          }
        }
      }
    }
    function bowed(poly, z, dirZ, target, dz) {
      if (S.ends) return tiled(poly, z < 0 ? zs[0] : zs[NS - 1], dirZ, target, dz);
      if (typeof target === "function") { const yl = lowY(z < 0 ? 0 : NS - 1); for (const [half, y] of [[clipHalf(poly, 0, 1, -yl), yl + 1], [clipHalf(poly, 0, -1, yl), yl - 1]]) if (half && half.length > 2) bowed(half, z, dirZ, target(y), dz); return; }
      let x0 = 9, x1 = -9; for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }
      const n = Math.max(1, Math.ceil((x1 - x0) / 0.10)), e = 0.01;
      const nn = (x) => { const d = (bowAt(x + e, z) - bowAt(x - e, z)) / (2 * e), l = Math.hypot(d, 1); return [-d * dirZ / l, 0, dirZ / l]; };
      for (let i = 0; i < n; i++) {
        const strip = clipHalf(clipHalf(poly, 1, 0, -lerp(x0, x1, i / n)), -1, 0, lerp(x0, x1, (i + 1) / n));
        if (!strip || strip.length < 3) continue;
        let tris; try { tris = THREE.ShapeUtils.triangulateShape(strip.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch (err) { continue; }
        for (const t of tris) {
          const v = t.map((k) => [strip[k][0], strip[k][1], z + bowAt(strip[k][0], z) + (dz || 0)]), to = target;
          if (triArea2(v[0], v[1], v[2]) < 1e-9) continue;
          if (faceN(v[0], v[1], v[2])[2] * dirZ >= 0) to.tri(v[0], v[1], v[2], nn(v[0][0]), nn(v[1][0]), nn(v[2][0])); else to.tri(v[0], v[2], v[1], nn(v[0][0]), nn(v[2][0]), nn(v[1][0]));
        }
      }
    }
    function cap(s, dirZ, matFn) {
      const poly = capPoly(s);
      if (S.sweep) return bowed(poly, zs[s], dirZ, (cy) => acc[matFn(cy)]);
      const tris = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []);
      const z = zs[s], n = [0, 0, dirZ];
      for (const t of tris) {
        const a = [poly[t[0]][0], poly[t[0]][1], z], b = [poly[t[1]][0], poly[t[1]][1], z], c = [poly[t[2]][0], poly[t[2]][1], z];
        const cy = (a[1] + b[1] + c[1]) / 3;
        const target = acc[matFn(cy)];
        const f = faceN(a, b, c);
        if (f[2] * dirZ >= 0) target.tri(a, b, c, n, n, n); else target.tri(a, c, b, n, n, n);
      }
    }
    const lowY = (s) => secs[s].pts[S.street && S.archTrim ? P.F : P.R][1];
    if (!S.openNose) cap(NS - 1, 1, (cy) => cy < lowY(NS - 1) ? "trim" : "paint");
    if (!S.openTail && !S.openTail2 && !lid) cap(0, -1, (cy) => cy < lowY(0) ? "trim" : "paint");
    let lidOut = null;
    if (lid) { yield; lidOut = cutLid(); }

    /* THE LID, ITS HOLE AND THE BOX UNDER IT (see `lid` above). The tail cap
       is split along the lid's lower edge (cutY) and inside its sides
       (±halfX): the body keeps the face under the lip and the two corner
       posts, the lid takes the panel between them. Then the hole is made
       solid from the inside — black jambs on the cut edges and a sealed
       trunk (floor, walls, the wheel tubs, a front bulkhead on a boot) — so
       an open lid shows a trunk, not the inside of a hollow shell. */
    function cutLid() {
      const zT = zs[0], secT = secs[0];
      const yl = lid.cutY, xg = lid.halfX;
      const ring = capPoly(0);
      const triPoly = function (poly, z, dirZ, tgt, mfn) {
        if (!poly || poly.length < 3) return;
        if (S.sweep) return bowed(poly, zT, dirZ, mfn ? (cy) => acc[mfn(cy)] : tgt, z - zT);
        let tris;
        try { tris = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch (e) { return; }
        const n = [0, 0, dirZ];
        for (const t of tris) {
          const a = [poly[t[0]][0], poly[t[0]][1], z], b = [poly[t[1]][0], poly[t[1]][1], z], c = [poly[t[2]][0], poly[t[2]][1], z];
          const target = mfn ? acc[mfn((a[1] + b[1] + c[1]) / 3)] : tgt;
          const f = faceN(a, b, c);
          if (f[2] * dirZ >= 0) target.tri(a, b, c, n, n, n); else target.tri(a, c, b, n, n, n);
        }
      };
      const below = clipHalf(ring, 0, -1, yl);                 // y <= yl
      const above = clipHalf(ring, 0, 1, -yl);                 // y >= yl
      const capM = (cy) => cy < lowY(0) && (S.ends || !S.sillPaint) ? "trim" : "paint";
      triPoly(below, zT, -1, null, capM);
      triPoly(clipHalf(above, -1, 0, -xg), zT, -1, null, capM);   // x <= -xg: the right-hand post
      triPoly(clipHalf(above, 1, 0, -xg), zT, -1, null, capM);    // x >= xg: the left-hand post
      const face = clipHalf(clipHalf(above, -1, 0, xg), 1, 0, xg);   // |x| <= xg: the lid's face
      triPoly(face, zT, -1, lacc.paint, null);
      triPoly(face, zT + LID_T, 1, lacc.dark, null);              // its inner panel
      const J = 0.07, jt = acc.trim;
      // the lip under the lid's face, and the two jambs up the corner posts
      const zg = zT + bowAt(xg, zT, yl);
      if (zg === zT && !S.ends) quadDir(jt, [-xg, yl, zT], [xg, yl, zT], [xg, yl, zT + J], [-xg, yl, zT + J], [0, 1, 0]);
      else for (let i = 0; i < 12; i++) { const a = lerp(-xg, xg, i / 12), b = lerp(-xg, xg, (i + 1) / 12), za = zT + bowAt(a, zT, yl), zb = zT + bowAt(b, zT, yl); quadDir(jt, [a, yl, za], [b, yl, zb], [b, yl, zb + J], [a, yl, za + J], [0, 1, 0]); }
      const topAtX = (x) => upperY(secT, x);
      [1, -1].forEach(function (sd) {
        const x = sd * xg, yt = topAtX(xg);
        for (let i = 0, n = S.ends ? 5 : 1; i < n; i++) { const ya = lerp(yl, yt, i / n), yb = lerp(yl, yt, (i + 1) / n), za = zT + bowAt(xg, zT, ya), zb = zT + bowAt(xg, zT, yb); quadDir(jt, [x, ya, za], [x, yb, zb], [x, yb, zb + J], [x, ya, za + J], [-sd, 0, 0]); }
      });

      // ---- the trunk box (black, the body's `under` bucket) ----
      const floorY = S.floorY != null ? S.floorY : S.yB + 0.13;
      const zA = zT + 0.03 + bowAt(secT.pts[P.G0][0], zT, secT.pts[P.G0][1]);
      const zB = lid.kind === "boot" ? S.zDeck : S.zDeck + 0.12;
      const zE = zT + 0.03, at = (x, y, z) => [x, y, z + bowAt(x, z, y)];      // (a tail that bows: the box bows with it, or its corners stand out through the skin)
      const zl = [zE];
      for (let s = 0; s < NS; s++) if (zs[s] > zE + 0.02 && zs[s] < zB - 0.02) zl.push(zs[s]);
      zl.push(zB);
      // the box's half-width: inside the narrowest point of the skin at that z
      const xwAt = function (z) {
        const p = SH.section(z).pts;
        let m = p[P.G0][0];
        for (let i = P.R; i <= P.G0; i++) m = Math.min(m, p[i][0]);
        return Math.max(0.25, m - 0.045);
      };
      const wallTop = (z) => SH.section(z).pts[P.G0][1] - 0.012;
      const U = acc.under;
      for (let k = 0; k + 1 < zl.length; k++) {
        const z0 = zl[k], z1 = zl[k + 1], x0 = xwAt(z0), x1 = xwAt(z1);
        quadDir(U, at(-x0, floorY, z0), at(x0, floorY, z0), at(x1, floorY, z1), at(-x1, floorY, z1), [0, 1, 0]);      // floor
        [1, -1].forEach(function (sd) {
          const s0 = SH.section(z0).pts, s1 = SH.section(z1).pts;
          quadDir(U, at(sd * x0, floorY, z0), at(sd * x1, floorY, z1), at(sd * x1, wallTop(z1), z1), at(sd * x0, wallTop(z0), z0), [-sd, 0, 0]);   // side wall
          // the ledge from the wall's top out to the deck edge
          const lo = S.sweep ? 0.022 : 0, b0 = bowAt(s0[P.G0][0], z0, s0[P.G0][1]), b1 = bowAt(s1[P.G0][0], z1, s1[P.G0][1]); quadDir(jt, at(sd * x0, wallTop(z0), z0), at(sd * x1, wallTop(z1), z1), [sd * s1[P.G0][0], s1[P.G0][1] - lo, z1 + b1], [sd * s0[P.G0][0], s0[P.G0][1] - lo, z0 + b0], [0, 1, 0]);      // (the skin stands behind its section where a tail bows)
        });
      }
      // the tail wall inside the face: full width under the lip, the posts above it
      const xa = xwAt(zE);
      quadDir(U, at(-xa, floorY, zE), at(xa, floorY, zE), at(xa, yl, zE), at(-xa, yl, zE), [0, 0, 1]);
      if (xa > xg + 0.01) {
        [1, -1].forEach(function (sd) {
          quadDir(U, at(sd * xg, yl, zE), at(sd * xa, yl, zE), at(sd * xa, wallTop(zE), zE), at(sd * xg, topAtX(xg) - 0.01, zE), [0, 0, 1]);
        });
      }
      // a boot's front wall (the parcel-shelf bulkhead), its top following the deck
      if (lid.kind === "boot") {
        const sB = SH.section(zB), xb = xwAt(zB), nx = 8;
        for (let i = 0; i < nx; i++) {
          const xa0 = lerp(-xb, xb, i / nx), xa1 = lerp(-xb, xb, (i + 1) / nx);
          quadDir(U, [xa0, floorY, zB], [xa1, floorY, zB], [xa1, upperY(sB, xa1) - 0.012, zB], [xa0, upperY(sB, xa0) - 0.012, zB], [0, 0, -1]);
        }
      }
      // the rear wheel tubs, where the arch reaches into the trunk
      const Ra = SH.Ra, zR = SH.zR;
      const t0 = Math.max(zA, zR - Ra - 0.02), t1 = Math.min(zB, zR + Ra + 0.02);
      let tub = null;
      if (t1 - t0 > 0.04 && S.trackHalf) {
        const xt = Math.max(0.3, S.trackHalf - S.wheelW / 2 - 0.07);
        const ty = S.wheelR + Ra + 0.03;
        const xo = Math.min(xwAt(t0), xwAt(t1));
        if (xt < xo - 0.02 && ty > floorY + 0.05) {
          tub = { z0: t0, z1: t1, x: xt, y: ty };
          [1, -1].forEach(function (sd) {
            quadDir(U, [sd * xt, floorY, t0], [sd * xt, floorY, t1], [sd * xt, ty, t1], [sd * xt, ty, t0], [-sd, 0, 0]);
            quadDir(U, [sd * xt, ty, t0], [sd * xt, ty, t1], [sd * xo, ty, t1], [sd * xo, ty, t0], [0, 1, 0]);
            quadDir(U, [sd * xt, floorY, t0], [sd * xo, floorY, t0], [sd * xo, ty, t0], [sd * xt, ty, t0], [0, 0, -1]);
            if (t1 < zB - 0.01) quadDir(U, [sd * xt, floorY, t1], [sd * xo, floorY, t1], [sd * xo, ty, t1], [sd * xt, ty, t1], [0, 0, 1]);
          });
        }
      }
      // the lid's hinge: on the centre line of the deck (boot) or the roof (gate)
      const openRx = lid.kind === "gate" ? 1.32 : 1.22;
      return {
        kind: lid.kind,
        geos: { paint: lacc.paint.geo(), glass: lacc.glass.geo() },      // (dark: after addDetails, which trims the gate's glass)
        hinge: { y: lid.yHinge, z: lid.zHinge }, openRx: openRx,
        cutY: yl, halfX: xg, deckHalfX: secT.xG0,
        cavity: { z0: zA, z1: zB, halfX: Math.min(xwAt(zA), xwAt(zB)), floorY: floorY, tub: tub,
          topY: Math.min(wallTop(zA), wallTop(zB)) },
      };
    }

    // the scuttle: across the shell under the foot of the windscreen, facing the cabin, so what is
    // ahead of it (the bonnet's underside, lamps, grille, wheels, road) is not seen over the dash
    {
      const sc = zs.reduce((m, z, i) => (Math.abs(z - S.zCowl) < Math.abs(zs[m] - S.zCowl) ? i : m), 0), z = zs[sc] + 0.008;
      const poly = capPoly(sc).map((q) => [Math.sign(q[0]) * Math.max(0, Math.abs(q[0]) - 0.02), q[1]]), lid1 = secs[sc].pts;
      const top = (x) => upperY(secs[sc], x) - 0.006;
      poly.forEach((q) => { if (q[1] > lid1[P.S][1]) q[1] = Math.min(q[1], top(Math.abs(q[0]))); });
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch (e) { tris = []; }
      for (const t of tris) {
        const [a, b, c] = t.map((k) => [poly[k][0], poly[k][1], z]);
        if (faceN(a, b, c)[2] < 0) acc.under.tri(a, b, c); else acc.under.tri(a, c, b);
      }
    }

    // pass 4: DOORS — leaves re-sampled from the same section, and jambs on the hole
    const doorOut = [];
    /* SHUT LINES THAT READ. The leaf is inset 6 mm from the hole on every
       edge, and everything you see down that gap is BLACK: the body's jamb
       walls are the aperture's rubber weatherstrip (trim), the leaf's own
       rims are the door's dark inner flange. The old 4 mm gap looked into
       painted jambs lit like the skin, so from five metres it vanished. */
    const SHUT = S.shut != null ? S.shut : 0.006, T = S.doorThick || 0.07, J = S.jamb || 0.09;
    const floorY = S.floorY != null ? S.floorY : S.yB + 0.15, TOP = S.open ? P.G0 : P.G1;      // (an open car's door ends at the belt)
    for (let di = 0; di < doors.length; di++) {
      yield;
      const d = doors[di], side = d.side;
      // stations of the hole (body) and of the leaf (inset by the shut line)
      const sIdx = [];
      for (let s = 0; s < NS; s++) if (zs[s] >= d.z0 - 1e-6 && zs[s] <= d.z1 + 1e-6) sIdx.push(s);
      // -- body jambs around the hole
      const J1 = acc.trim;
      const zc = (d.z0 + d.z1) / 2;
      const cs = SH.section(zc);
      const hc = [side * (cs.pts[P.S][0] - J * 0.5), (cs.pts[P.R][1] + cs.pts[P.G1][1]) / 2, zc];
      const inw = (v) => [v[0] - side * J, v[1], v[2]];
      // leading/trailing edges: the section polyline R..G1 at z0 and z1
      [sIdx[0], sIdx[sIdx.length - 1]].forEach(function (s) {
        for (let p = P.R; p < TOP; p++) {
          const a = V(s, p, side), b = V(s, p + 1, side);
          quadToward(J1, a, b, inw(b), inw(a), hc);
        }
      });
      // sill (bottom, R) and header (top, G1) along the stations
      for (let k = 0; k + 1 < sIdx.length; k++) {
        const s0 = sIdx[k], s1 = sIdx[k + 1];
        const a = V(s0, P.R, side), b = V(s1, P.R, side);
        quadToward(J1, a, b, inw(b), inw(a), [a[0], a[1] + 1, a[2]]);
        // inner sill wall down to the cabin floor, facing out through the opening
        const e = inw(a), f = inw(b);
        if (floorY < e[1] - 0.02) quadDir(acc.under, e, f, [f[0], floorY, f[2]], [e[0], floorY, e[2]], [side, 0, 0]);
        const c = V(s0, P.G1, side), dd = V(s1, P.G1, side);
        if (!S.open && !(S.gull && zs[s0] < zRoofF - 1e-6)) quadToward(J1, c, dd, inw(dd), inw(c), [c[0], c[1] - 1, c[2]]);      // (a gullwing takes the roof along: there is no header)
      }
      // BACKING behind the vertical shut lines: a black flange at the jamb's
      // depth, 3 cm into the opening, so looking straight into the gap finds
      // the pillar's seal and not the lit cabin (at the B-pillar, where two
      // doors meet, the gap otherwise shows the seat belt and the headliner)
      [[d.z0, 1], [d.z1, -1]].forEach(function (e) {
        const s = e[0] === d.z0 ? sIdx[0] : sIdx[sIdx.length - 1];
        for (let p = P.R; p < TOP; p++) {
          const a = inw(V(s, p, side)), b = inw(V(s, p + 1, side));
          const a2 = [a[0], a[1], a[2] + e[1] * 0.03], b2 = [b[0], b[1], b[2] + e[1] * 0.03];
          quadDir(acc.trim, a, b, b2, a2, [side, 0, 0]);
        }
      });
      // -- the leaf
      const lz = [d.z0 + SHUT];
      for (const s of sIdx) if (zs[s] > d.z0 + SHUT + 0.01 && zs[s] < d.z1 - SHUT - 0.01) lz.push(zs[s]);
      lz.push(d.z1 - SHUT);
      const lsec = lz.map((z) => SH.section(z));
      const inset = function (pts) {
        const out = pts.map((q) => q.slice());
        const r = out[P.R], f = out[P.F];
        const lr = Math.hypot(f[0] - r[0], f[1] - r[1]) || 1;
        out[P.R] = [r[0] + (f[0] - r[0]) * SHUT / lr, r[1] + (f[1] - r[1]) * SHUT / lr];
        const g1 = out[P.G1], gb = out[P.G0b];
        const lg = Math.hypot(gb[0] - g1[0], gb[1] - g1[1]) || 1;
        out[P.G1] = [g1[0] + (gb[0] - g1[0]) * SHUT / lg, g1[1] + (gb[1] - g1[1]) * SHUT / lg];
        return out;
      };
      const lp = lsec.map((sc) => inset(sc.pts));
      const LV = (k, p, off) => [side * (lp[k][p][0] - (off || 0)), lp[k][p][1], lz[k]];
      const la = { paint: new Acc(), dark: new Acc(), glass: new Acc() };
      // outer skin, smooth within the door (normals from the body's own groups)
      const lN = new Map();
      const lkey = (k, p, gid) => (k * NP + p) * 16 + gid;
      const lgid = (b) => (b <= 5 ? 4 : b === 6 ? (S.soft ? 4 : 9) : b === 7 ? (S.round ? 4 : 5) : 6);
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k + 1 < lz.length; k++) {
          for (let b = P.R; b < TOP; b++) {
            const gid = lgid(b);
            const a = LV(k, b), bb = LV(k, b + 1), c = LV(k + 1, b + 1), dd = LV(k + 1, b);
            const q = side > 0 ? [a, bb, c, dd, [k, b], [k, b + 1], [k + 1, b + 1], [k + 1, b]]
                               : [a, dd, c, bb, [k, b], [k + 1, b], [k + 1, b + 1], [k, b + 1]];
            if (pass === 0) {
              [[0, 1, 2], [0, 2, 3]].forEach(function (t) {
                const ar = triArea2(q[t[0]], q[t[1]], q[t[2]]);
                if (ar < 1e-9) return;
                const n = faceN(q[t[0]], q[t[1]], q[t[2]]);
                t.forEach(function (ti) {
                  const ix = q[4 + ti], kk = lkey(ix[0], ix[1], gid);
                  const v = lN.get(kk) || [0, 0, 0];
                  v[0] += n[0] * ar; v[1] += n[1] * ar; v[2] += n[2] * ar; lN.set(kk, v);
                });
              });
              continue;
            }
            // material from the body cell this leaf cell sits in
            const zc2 = (lz[k] + lz[k + 1]) / 2;
            let s = 0; while (s < NS - 2 && zs[s + 1] < zc2) s++;
            let m = cellMat(s, b);
            const tgt = m === "glass" ? la.glass : (m === "trim" ? la.dark : la.paint);
            const nn = [4, 5, 6, 7].map(function (ti) {
              // (the body's own shading at that station: no edge of light where door and wing meet)
              if (S.street) { const z = lz[q[ti][0]]; let bs = s; while (bs < NS - 1 && zs[bs] < z - SHUT - 1e-4) bs++; if (Math.abs(zs[bs] - z) > SHUT + 1e-4 && bs > 0 && Math.abs(zs[bs - 1] - z) <= SHUT + 1e-4) bs--; return normalAt(bs, q[ti][1], cellGroup(s, b), side); }
              const ix = q[ti], v = lN.get(lkey(ix[0], ix[1], gid)) || [side, 0, 0];
              const l = Math.hypot(v[0], v[1], v[2]) || 1;
              return [v[0] / l, v[1] / l, v[2] / l];
            });
            if (S.flat) nn[0] = nn[1] = nn[2] = nn[3] = null;
            if (triArea2(q[0], q[1], q[2]) > 1e-9) tgt.tri(q[0], q[1], q[2], nn[0], nn[1], nn[2]);
            if (triArea2(q[0], q[2], q[3]) > 1e-9) tgt.tri(q[0], q[2], q[3], nn[0], nn[2], nn[3]);
            // inner card behind every opaque cell
            if (m !== "glass") {
              const t = b <= P.G0 ? T : 0.022;
              if (S.open && b === P.S) continue;                    // (its top is the ledge below)
              const ia = LV(k, b, t), ib = LV(k, b + 1, t), ic = LV(k + 1, b + 1, t), id = LV(k + 1, b, t);
              quadDir(la.dark, ia, ib, ic, id, [-side, 0, 0]);
            }
          }
        }
      }
      // rims of the thick lower door: front, rear, bottom, belt ledge
      const kL = lz.length - 1;
      [[0, [0, 0, -1]], [kL, [0, 0, 1]]].forEach(function (e) {
        for (let p = P.R; p < (S.open ? P.G0 : P.G0b); p++) {
          const a = LV(e[0], p), b = LV(e[0], p + 1);
          const t = p < P.G0 ? T : 0.022;
          quadDir(la.dark, a, b, LV(e[0], p + 1, t), LV(e[0], p, t), e[1]);
        }
      });
      for (let k = 0; k < kL; k++) {
        const a = LV(k, P.R), b = LV(k + 1, P.R);
        quadDir(la.dark, a, b, LV(k + 1, P.R, T), LV(k, P.R, T), [0, -1, 0]);
        if (S.open) { const c = LV(k, P.G0), dd = LV(k + 1, P.G0); quadDir(la.dark, c, dd, LV(k + 1, P.G0, T), LV(k, P.G0, T), [0, 1, 0]); continue; }
        const c = LV(k, P.G0b), dd = LV(k + 1, P.G0b);
        quadDir(la.dark, c, dd, LV(k + 1, P.G0b, 0.022), LV(k, P.G0b, 0.022), [0, 1, 0]);
      }
      const mid = lsec[Math.floor(lsec.length / 2)].pts;
      doorOut.push({
        spec: d,
        geos: { paint: la.paint.geo(), dark: la.dark.geo(), glass: la.glass.geo() },
        y0: mid[P.R][1], belt: mid[P.G0][1], y1: mid[P.G1][1],
        hx: side * lsec[kL].pts[P.S][0],
        // (a `skinX(z)` closure lived here, read by nothing. A closure made
        //  in this function keeps the WHOLE build scope alive, and through
        //  CBZ.carBody.last that was the last loft's raw accumulators, 10-16
        //  MB of plain number arrays per page. The skin is SH.section(z).)
        shoulderY: mid[P.S][1],
        handle: (function () {
          const z = d.coach ? d.z1 - 0.16 : d.z0 + Math.min(0.2, (d.z1 - d.z0) * 0.22);      // (a door hung at its back edge is opened at its front one)
          const sc = SH.section(z);
          const y = sc.pts[P.S][1] - 0.075;
          // skin x at that height: between M and S
          const M = sc.pts[P.M], Sx = sc.pts[P.S];
          const u = clamp((y - M[1]) / Math.max(1e-3, Sx[1] - M[1]), 0, 1);
          // lean of the skin there (radians, + = top tucked in): the handle
          // lies ON the panel instead of standing square off a sloped skin
          const tilt = Math.atan2(M[0] - Sx[0], Math.max(1e-3, Sx[1] - M[1]));
          return { x: side * lerp(M[0], Sx[0], u), y: y, z: z, tilt: tilt };
        })(),
      });
    }

    // pass 5: PICKUP BED — inner walls, floor, front bulkhead, tailgate inner
    if (bed) {
      const bf = bed.floorY, RIM = bed.sails ? P.R1 : P.G0;      // (with sails its walls are the sails themselves, up to their top edge)
      const inner = [];
      for (let s = 0; s < NS; s++) if (zs[s] >= bed.z0 - 1e-6 && zs[s] <= bed.z1 + 1e-6) inner.push(s);
      for (let side = -1; side <= 1; side += 2) {
        for (let k = 0; k + 1 < inner.length; k++) {
          const a = V(inner[k], RIM, side), b = V(inner[k + 1], RIM, side);
          quadDir(bed.sails ? acc.trim : acc.paint, a, b, [b[0], bf, b[2]], [a[0], bf, a[2]], [-side, 0, 0]);
        }
      }
      for (let k = 0; k + 1 < inner.length; k++) {
        const a = V(inner[k], RIM, 1), b = V(inner[k + 1], RIM, 1);
        quadDir(acc.trim, [a[0], bf, a[2]], [b[0], bf, b[2]], [-b[0], bf, b[2]], [-a[0], bf, a[2]], [0, 1, 0]);
      }
      [[inner[inner.length - 1], -1], [inner[0], 1]].forEach(function (e) {
        const s = e[0], pts = secs[s].pts, z = zs[s];
        const ring = [[pts[RIM][0], bf]];
        for (let p = RIM; p <= P.RC; p++) ring.push([pts[p][0], pts[p][1]]);
        for (let p = P.R2; p >= RIM; p--) ring.push([-pts[p][0], pts[p][1]]);
        ring.push([-pts[RIM][0], bf]);
        const tris = THREE.ShapeUtils.triangulateShape(ring.map((q) => new THREE.Vector2(q[0], q[1])), []);
        for (const t of tris) {
          const a = [ring[t[0]][0], ring[t[0]][1], z], b = [ring[t[1]][0], ring[t[1]][1], z], c = [ring[t[2]][0], ring[t[2]][1], z];
          const f = faceN(a, b, c);
          if (f[2] * e[1] >= 0) acc.paint.tri(a, b, c); else acc.paint.tri(a, c, b);
        }
      });
    }

    // pass 6: PANEL DETAIL — shut lines, cowl, wipers, antenna (trim bucket)
    if (S.details !== false) addDetails(S, SH, acc.trim, doors, zs, lidOut, acc.paint, lid && lacc.dark);
    if (lidOut) lidOut.geos.dark = lacc.dark.geo();

    // Assemble body glass contiguously by pane so intact cars keep 1 draw call
    // while preserving exact [vertexStart, vertexCount] slices per window pane.
    const glassRanges = {};
    const gKeys = ["windshield", "rear", "roof", "quarterL", "quarterR"];
    for (let gi = 0; gi < gKeys.length; gi++) {
      const k = gKeys[gi], src = gPanes[k];
      if (!src.p.length) continue;
      const start = acc.glass.p.length / 3;
      const count = src.p.length / 3;
      const P = src.p.all(), N = src.n.all();
      for (let j = 0; j < P.length; j += 3) { acc.glass.p.push(P[j], P[j + 1], P[j + 2]); acc.glass.n.push(N[j], N[j + 1], N[j + 2]); }
      src.p.over(); src.n.over();
      glassRanges[k] = [start, count];
    }

    const geos = {};
    for (const k in acc) geos[k] = acc[k].geo();
    if (geos.glass) geos.glass._cbzGlassPanes = glassRanges;
    const out = { geos: geos, doors: doorOut, lid: lidOut, section: SH.section, shape: SH, stations: zs, secs: secs,
      hood: { S: S, zs: zs, cut: hoodCut(S, SH) } };   // plain numbers: city/enginebay.js opens the lid and builds what is under it
    CBZ.carBody.last = out;          // the most recent loft (node checks / debugging)
    return out;
  }

  /* ---- PANEL DETAIL ------------------------------------------------------
     A real car is read as much by its SEAMS as by its silhouette: the hood
     shut line, the bumper cover meeting the fender, the boot or tailgate cut,
     the fuel flap, a dark cowl grille under the windscreen with two wipers
     parked on it, a shark fin on the roof. All of it is thin dark geometry
     laid ON the skin (a few mm proud, normals copied from the surface so it
     shades with the panel) and pushed into the trim bucket the shell already
     draws — zero extra draw calls. The skin is sampled from the SAME section
     function, so every line follows the real curvature.

     spec knobs: rearLid 'boot' | 'gate' | 'engine' | null, antenna (bool),
     fuelFlap (bool), wipers (bool), hoodLip (m, hood front edge from the nose) */
  // y of the upper surface (hood / deck / roof / glass) at |x|
  function upperY(sc, x) { return upperAt(sc.pts, x); }
  function upperAt(p, x) {
    const ax = Math.abs(x);
    if (ax >= p[P.G0][0]) return p[P.G0][1];
    for (let i = P.G0; i < P.RC; i++) {
      const a = p[i], b = p[i + 1];
      if (ax <= a[0] + 1e-9 && ax >= b[0] - 1e-9) {
        const t = (a[0] - b[0]) > 1e-9 ? (a[0] - ax) / (a[0] - b[0]) : 0;
        return lerp(a[1], b[1], t);
      }
    }
    return p[P.RC][1];
  }
  /* WHERE THE HOOD IS CUT. The seam addDetails draws and the edge
     city/enginebay.js cuts along when the lid opens are the same numbers.
       front  the hood (a front boot on a rear- or mid-engine car)
       rear   the engine cover behind the cabin (rearLid "engine"), or null
     z0 = the hinged edge, z1 = the free edge, xk = half width as a fraction
     of the shell's upper edge (section().xG0), zw = the wall the bay ends at. */
  function hoodCut(S, SH) {
    const zN = SH.zN, zT = SH.zT;
    const lip = S.hoodLip != null ? S.hoodLip : Math.max(0.09, S.rcNose * 0.4);
    const z0 = S.zCowl + (S.cowlDepth != null ? S.cowlDepth : 0.09), z1 = zN - lip;
    const zr = S.backGlassR != null ? S.backGlassR : S.zDeck;
    return {
      front: z1 - z0 > 0.25 ? { z0: z0, z1: z1, xk: S.hoodXk || 0.9, zw: S.zCowl + 0.02 } : null,
      rear: S.rearLid === "engine" && zr - zT > 0.4 ? { z0: zr - 0.03, z1: zT + (S.engineLip || 0.12), xk: 0.82, zw: zr - 0.055 } : null,
    };
  }
  function addDetails(S, SH, out, doors, zs, lidOut, inner, onLid) {
    const sec = SH.section;
    const CUT = hoodCut(S, SH);
    const zN = SH.zN, zT = SH.zT, zF = SH.zF, zR = SH.zR, Ra = SH.Ra;
    const OFF = 0.0025, SEAM = 0.007;
    const sideX = sideXOf;
    const h = 0.01, work = [];      // (work: a section read at once and written over by the next)
    const sw = (x, z, y) => S.sweep ? S.sweep(Math.abs(x), z, y) : 0;
    function topPt(x, z) {
      const s = sec(z, work), y = upperY(s, x);
      const dx = (upperY(s, x + h) - upperY(s, x - h)) / (2 * h);
      const dz = (upperY(sec(z + h, work), x) - upperY(sec(z - h, work), x)) / (2 * h);
      const n = [-dx, 1, -dz], l = Math.hypot(n[0], n[1], n[2]);
      return { p: [x, y, z + sw(x, z, y)], n: [n[0] / l, n[1] / l, n[2] / l] };
    }
    function sidePt(side, y, z) {
      const s = sec(z, work), x = sideX(s, y);
      if (x < 0) return null;
      const xy = (sideX(s, y + h) - sideX(s, y - h)) / (2 * h);
      const xz = (sideX(sec(z + h, work), y) - sideX(sec(z - h, work), y)) / (2 * h);
      const n = [side, -xy, -xz], l = Math.hypot(n[0], n[1], n[2]);
      return { p: [side * x, y, z + sw(x, z, y)], n: [n[0] / l, n[1] / l, n[2] / l] };
    }
    // a point of the flat (or bowed) face of an end
    const facePt = (x, y, z, dz) => {
      if (!S.sweep) return { p: [x, y, z], n: [0, 0, dz] };
      const e = 0.01, D = (a, b) => sw(a, z, b);
      return { p: [x, y, z + D(x, y)], n: unit([-(D(x + e, y) - D(x - e, y)) / (2 * e) * dz, -(D(x, y + e) - D(x, y - e)) / (2 * e) * dz, dz]) };
    };
    // a thin strip along a path of surface samples, lifted OFF along the normal
    function strip(path, w, closed, to) {
      const out0 = to || out;
      path = path.filter(Boolean);
      const n = path.length;
      if (n < 2) return;
      const L = [], R = [];
      for (let i = 0; i < n; i++) {
        const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)].p, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p;
        const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const N = path[i].n;
        let bn = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
        const bl = Math.hypot(bn[0], bn[1], bn[2]) || 1;
        bn = bn.map((v) => v / bl * w / 2);
        const c = path[i].p.map((v, k) => v + N[k] * OFF);
        L.push([c[0] + bn[0], c[1] + bn[1], c[2] + bn[2]]);
        R.push([c[0] - bn[0], c[1] - bn[1], c[2] - bn[2]]);
      }
      const segs = closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n;
        const Nn = path[i].n, Nj = path[j].n;
        const a = L[i], b = R[i], c = R[j], d = L[j];
        const f = faceN(a, b, c);
        if (f[0] * Nn[0] + f[1] * Nn[1] + f[2] * Nn[2] >= 0) { out0.tri(a, b, c, Nn, Nn, Nj); out0.tri(a, c, d, Nn, Nj, Nj); }
        else { out0.tri(a, c, b, Nn, Nj, Nn); out0.tri(a, d, c, Nn, Nj, Nj); }
      }
    }
    // a beam (box) from a to b with its height along `up` — wipers
    function beam(a, b, up, w, hh, to) {
      const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
      const sl = Math.hypot(s[0], s[1], s[2]) || 1; s = s.map((v) => v / sl * w / 2);
      const u = up.map((v) => v * hh);
      const c = [];
      for (const e of [a, b]) for (const k of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) c.push([e[0] + s[0] * k[0] + u[0] * k[1], e[1] + s[1] * k[0] + u[1] * k[1], e[2] + s[2] * k[0] + u[2] * k[1]]);
      const ctr = [(a[0] + b[0]) / 2 + u[0] / 2, (a[1] + b[1]) / 2 + u[1] / 2, (a[2] + b[2]) / 2 + u[2] / 2];
      const away = (q) => [2 * q[0] - ctr[0], 2 * q[1] - ctr[1], 2 * q[2] - ctr[2]];
      const Q = (i, j, k, l) => { const m = [0, 1, 2].map((x) => (c[i][x] + c[k][x]) / 2); quadToward(to || out, c[i], c[j], c[k], c[l], away(m)); };
      Q(3, 2, 6, 7); Q(0, 3, 7, 4); Q(1, 5, 6, 2); Q(0, 4, 5, 1); Q(0, 1, 2, 3); Q(4, 7, 6, 5);
    }
    const nSeg = (a, b, step) => Math.max(2, Math.ceil(Math.abs(b - a) / step));
    const range = (a, b, step) => { const n = nSeg(a, b, step), o = []; for (let i = 0; i <= n; i++) o.push(lerp(a, b, i / n)); return o; };
    // along z: the loft stations inside (a, b) plus fill, so a seam runs on
    // the body's own chords instead of diving under them where it is concave
    const zRange = (a, b, step) => {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const k = zs.filter((z) => z > lo + 0.01 && z < hi - 0.01).concat(range(lo, hi, step)).sort((p, q) => p - q);
      const o = [];
      k.forEach((z) => { if (!o.length || z - o[o.length - 1] > 0.012 || z === hi) o.push(z); });
      return a > b ? o.reverse() : o;
    };
    const glassFree = (z) => sec(z).g < 0.02;
    // the rubber and the black border the screens sit in: down both posts and across the head and the foot of each
    function glassTrim() {
      const pane = function (za, zb, side, head, foot, to) {
        const edge = (z) => sec(z).pts[P.R1][0], A = topPt(0, za).p, B = topPt(0, zb).p, run = Math.abs(zb - za) / Math.max(0.01, Math.hypot(zb - za, B[1] - A[1]));      // z per metre of glass
        [1, -1].forEach((sd) => strip(zRange(za, zb, 0.2).map((z) => topPt(sd * (edge(z) + 0.005 - side / 2), z)), side, false, to));
        [[za, zb, A[1] > B[1] ? head : foot], [zb, za, A[1] > B[1] ? foot : head]].forEach((e) => {
          const z = e[0] + Math.sign(e[1] - e[0]) * run * e[2] / 2, x = edge(z);
          strip(range(-x, x, 0.14).map((v) => topPt(v, z)), e[2], false, to);
        });
      };
      if (S.zCowl - S.zRoofF > 0.2) pane(S.zRoofF, S.zCowl, 0.026, 0.026, 0.026);
      if (S.open || S.openTail || S.bed && S.bed.sails) return;
      const zb = S.backGlassR != null ? S.backGlassR : S.zDeck, gate = lidOut && lidOut.kind === "gate";
      if (gate) pane(zb, S.zRoofR, 0.055, 0.045, 0.035, onLid);
      else if (S.zRoofR - zb > 0.2) pane(zb, S.zRoofR, 0.026, 0.026, 0.026);
      if (gate && S.rearWiper) {                      // parked along the foot of the glass, its spindle in the border
        const n = topPt(0, (zb + S.zRoofR) / 2).n, H = topPt(0, S.zRoofR).p[1] - topPt(0, zb).p[1];
        const on = (x, f, up) => { const q = topPt(x, lerp(zb, S.zRoofR, f)).p; return q.map((v, k) => v + n[k] * up); }, f0 = 0.02 / H, f1 = 0.085 / H;
        beam(on(-0.018, f0, 0.002), on(0.018, f0, 0.002), n, 0.036, 0.026, onLid);
        beam(on(0, f0, 0.016), on(0.21, f1, 0.010), n, 0.014, 0.012, onLid);
        beam(on(0.03, f1, 0.003), on(0.40, f1 * 1.15, 0.003), n, 0.011, 0.014, onLid);
      }
    }

    // -- HOOD (or front lid): two lines inboard of the fender ridges and one
    //    across, where the lid meets the bumper cover
    if (CUT.front) {
      const zH0 = CUT.front.z0, zH1 = CUT.front.z1;
      const xh = (z) => sec(z).xG0 * CUT.front.xk;
      [1, -1].forEach((sd) => strip(zRange(zH0, zH1, 0.08).map((z) => topPt(sd * xh(z), z)), SEAM));
      const x1 = xh(zH1);
      strip(range(-x1, x1, 0.08).map((x) => topPt(x, zH1)), SEAM);
      // -- COWL: the dark grille panel between the hood's rear edge and the
      //    windscreen, the full width of the glass
      const xc = sec(S.zCowl + 0.01).xG0 * 0.93, zc0 = S.zCowl + 0.006, zc1 = zH0 - 0.004;
      // (it runs out to a point under each A-pillar: cut off square it was a grey plate lying on the wing)
      const xs = [-xc, -xc * 0.97].concat(range(-xc * 0.92, xc * 0.92, 0.1), [xc * 0.97, xc]);
      const zcF = (x) => lerp(zc1, zc0 + 0.004, Math.pow(Math.abs(x) / xc, 5));
      for (let i = 0; i + 1 < xs.length; i++) {
        const A = topPt(xs[i], zc0), B = topPt(xs[i + 1], zc0), C = topPt(xs[i + 1], zcF(xs[i + 1])), D = topPt(xs[i], zcF(xs[i]));
        const lift = (q) => q.p.map((v, k) => v + q.n[k] * OFF);
        const a = lift(A), b = lift(B), c = lift(C), d = lift(D);
        const f = faceN(a, b, c);
        if (f[1] >= 0) { out.tri(a, b, c, A.n, B.n, C.n); out.tri(a, c, d, A.n, C.n, D.n); }
        else { out.tri(a, c, b, A.n, C.n, B.n); out.tri(a, d, c, A.n, D.n, C.n); }
      }
      // cowl slats: three thin lines across it read as a grille at 5 m
      for (let k = 1; k <= 2; k++) {
        const z = lerp(zc0, zc1, k / 3);
        strip(range(-xc * 0.8, xc * 0.8, 0.1).map((x) => { const q = topPt(x, z); q.p[1] += 0.002; return q; }), 0.004);
      }
    }

    // -- WIPERS parked on the base of the windscreen (not on a flat-fronted
    //    van: its screen starts at the nose)
    if (S.wipers !== false && S.zCowl - S.zRoofF > 0.3) {
      const zw = lerp(S.zCowl, S.zRoofF, 0.1);
      const sc = sec(zw);
      const sp = clamp(sc.xG0 / 0.74, 0.8, 1.3);
      const onGlass = (x, z) => { const q = topPt(x, z); return { p: q.p.map((v, k) => v + q.n[k] * 0.012), n: q.n }; };
      [[0.03, 0.66], [-0.60, -0.08]].forEach(function (span) {
        const x0 = span[0] * sp, x1 = span[1] * sp;
        const pts = range(x0, x1, 0.14).map((x) => onGlass(x, zw + 0.03 * Math.pow(Math.abs(x) / (0.7 * sp), 2)));
        for (let i = 0; i + 1 < pts.length; i++) beam(pts[i].p, pts[i + 1].p, pts[i].n, 0.02, 0.014);
        // the arm: from its pivot on the cowl up to the blade's middle
        const pv = topPt(x0 - 0.02 * sp, S.zCowl + 0.04);
        const mid = pts[Math.floor(pts.length * 0.55)];
        const pp = pv.p.map((v, k) => v + pv.n[k] * 0.012);
        beam(pp, [mid.p[0], mid.p[1] + 0.012, mid.p[2]], mid.n, 0.012, 0.012);
      });
    }

    // -- REAR LID: boot (wraps onto the tail face), tailgate (the whole back
    //    face), engine cover (top only)
    const lid = S.rearLid || null;
    const secT = sec(zT + 0.002);
    const lowT = secT.pts[P.R][1];
    if (lidOut) {
      // A LID THAT OPENS: its shut lines are drawn on the BODY side of the cut
      // (under the lip and outside the corner posts), so they stay put when
      // the lid lifts; the lid's own edges are the body's creases
      const yl = lidOut.cutY, xg = lidOut.halfX, zf = zT - 0.0005, d = SEAM * 0.6;
      const yTop = upperY(secT, xg) - 0.004;
      strip(range(-xg - d, xg + d, 0.1).map((x) => facePt(x, yl - d, zf, -1)), SEAM);
      [1, -1].forEach((sd) => strip(range(yl - d, yTop, 0.08).map((y) => facePt(sd * (xg + d), y, zf, -1)), SEAM));
      if (lidOut.kind === "gate") {
        const zg = lidOut.hinge.z + 0.012, xr = sec(zg).pts[P.G1][0] * 0.94;
        strip(range(-xr, xr, 0.1).map((x) => topPt(x, zg)), SEAM);
      }
    } else if (lid === "boot" || lid === "gate") {
      const yl = lerp(lowT, secT.yEdge, lid === "gate" ? 0.36 : 0.58);
      const xg = Math.max(0.2, sideX(secT, yl) - (lid === "gate" ? 0.05 : 0.09));
      const zf = zT - 0.0005;
      const yTop = upperY(secT, xg) - 0.004;
      strip(range(-xg, xg, 0.1).map((x) => facePt(x, yl, zf, -1)), SEAM);
      [1, -1].forEach((sd) => strip(range(yl, yTop, 0.08).map((y) => facePt(sd * xg, y, zf, -1)), SEAM));
      if (lid === "boot" && S.zDeck - zT > 0.2) {
        [1, -1].forEach((sd) => strip(zRange(zT + 0.004, S.zDeck - 0.03, 0.08).filter(glassFree).map((z) => topPt(sd * Math.min(xg, sec(z).xG0 * 0.92), z)), SEAM));
      }
      if (lid === "gate" && S.zRoofR - zT < 0.35 && !S.bed) {
        // the tailgate's hinge line across the roof's rear edge
        const zg = S.zRoofR - 0.03, xr = sec(zg).pts[P.G1][0] * 0.94;
        strip(range(-xr, xr, 0.1).map((x) => topPt(x, zg)), SEAM);
      }
    } else if (CUT.rear) {
      const zE1 = CUT.rear.z1, zE0 = CUT.rear.z0;
      const xe = (z) => sec(z).xG0 * CUT.rear.xk;
      [1, -1].forEach((sd) => strip(zRange(zE1, zE0, 0.08).map((z) => topPt(sd * xe(z), z)), SEAM));
      strip(range(-xe(zE1), xe(zE1), 0.08).map((x) => topPt(x, zE1)), SEAM);
    }

    if (S.street) glassTrim();
    if (S.flat || (S.sweep && !S.ends)) return;   // the faceted wedge truck has no bumper covers, and a car of its own draws its own lines

    // -- BUMPER COVERS meet the wings along one line, from the arch to the lamp it runs in
    //    under (S.joint: height on the arch and at the lamp, front then rear)
    [1, -1].forEach(function (end) {
      const wz = end > 0 ? zF : zR, zE = end > 0 ? zN : zT, face = sec(zE - end * 0.02).pts, lo = face[P.R][1], hi = face[P.RC][1];
      const J = S.joint || [0, 0, 0, 0], k = end > 0 ? 0 : 2, yA = J[k] || lerp(lo, S.wheelR + Ra, 0.62), yL = J[k + 1] || lerp(lo, hi, end > 0 ? 0.72 : 0.68) - 0.012;
      const dy = yA - S.wheelR, z0 = wz + end * (Math.sqrt(Math.max(0, Ra * Ra - dy * dy)) + 0.012), run = [];
      if ((zE - z0) * end < 0.15 || end < 0 && S.openTail) return;
      zRange(z0, zE - end * 0.004, 0.05).forEach(function (z) {
        const u = clamp((z - z0) / (zE - z0), 0, 1), y = lerp(yA, yL, sstep(u * 1.5));
        if (sideX(sec(z), y) > S.W * 0.415) run.push([y, z]);
      });
      [1, -1].forEach((sd) => strip(run.map((q) => sidePt(sd, q[0], q[1])), SEAM * 0.85));
    });

    /* -- THE DUCT ahead of the rear wheel of a mid-engined car: the skin between
       F and M is left out there (S.holes) and this is what is behind it: a ramp
       that leaves the door's rear edge flush and runs in, its sill and a lid, all but the
       lid black as the mouth at its deep end (the sill in paint caught the sky and read as a shard) */
    if (S.duct) {
      const D = S.duct, cols = zs.filter((z) => z > D.z0 - 1e-4 && z < D.z1 + 1e-4).reverse(), deep = D.depth || 0.10;
      [1, -1].forEach(function (sd) {
        const at = (z, i, k) => { const p = sec(z).pts, u = sstep((D.z1 - z) / (D.z1 - D.z0) * 1.15), a = p[i]; return [sd * (a[0] - (k ? deep * u : 0)), a[1] + (k ? (i === P.F ? 0.012 : -0.012) * u : 0), z]; };
        for (let i = 0; i + 1 < cols.length; i++) {
          const a = cols[i], b = cols[i + 1], F0 = at(a, P.F, 1), F1 = at(b, P.F, 1), M0 = at(a, P.M, 1), M1 = at(b, P.M, 1);
          quadDir(out, F0, F1, M1, M0, [sd, 0, 0]);
          quadDir(out, at(a, P.F, 0), at(b, P.F, 0), F1, F0, [0, 1, 0]); quadDir(inner, at(a, P.M, 0), at(b, P.M, 0), M1, M0, [0, -1, 0]);
        }
        const z = cols[cols.length - 1], f = at(z, P.F, 1), m = at(z, P.M, 1), fo = at(z, P.F, 0), mo = at(z, P.M, 0), e = 0.012;
        quadDir(out, [f[0], f[1], z + e], [fo[0], fo[1], z + e], [mo[0], mo[1], z + e], [m[0], m[1], z + e], [0, 0, 1]);
        for (let k = 1; k < 4; k++) { const t = k / 4, a = [lerp(f[0], m[0], t), lerp(f[1], m[1], t), z + 0.03], b = [lerp(fo[0], mo[0], t) - sd * 0.012, lerp(fo[1], mo[1], t), z + 0.05]; beam(a, b, [0, 1, 0], 0.03, 0.006); }
      });
    }

    // -- FUEL FLAP on the left rear quarter, above the arch
    if (S.fuelFlap !== false) {
      const zc = zR + 0.06;
      const sc = sec(zc);
      const aTop = SH.archY(zc);
      const yc = Math.min(sc.pts[P.S][1] - 0.085, Math.max(aTop + 0.13, lerp(sc.pts[P.R][1], sc.pts[P.S][1], 0.72)));
      const clearDoor = !doors.some((d) => d.side > 0 && zc + 0.1 > d.z0 && zc - 0.1 < d.z1);
      if (yc - aTop > 0.1 && clearDoor) {
        const hw = 0.085, hh = 0.062, r = 0.025, loop = [];
        const corners = [[hw - r, hh - r, 0], [-(hw - r), hh - r, 1], [-(hw - r), -(hh - r), 2], [hw - r, -(hh - r), 3]];
        corners.forEach(function (c) {
          for (let k = 0; k <= 3; k++) {
            const a = (c[2] + k / 3) * Math.PI / 2;
            loop.push(sidePt(1, yc + c[1] + r * Math.sin(a), zc + c[0] + r * Math.cos(a)));
          }
        });
        strip(loop, 0.005, true);
      }
    }

    // -- ANTENNA: a shark fin at the back of the roof
    if (S.antenna) {
      const zr = S.zRoofR + 0.05, zf = zr + 0.17;
      const yr = sec(zr).pts[P.RC][1] - 0.004, yf = sec(zf).pts[P.RC][1] - 0.004;
      const bw = 0.03;
      const bl = [bw, yr, zr], br = [-bw, yr, zr], fl = [bw * 0.5, yf, zf], fr = [-bw * 0.5, yf, zf];
      const tr = [0, yr + 0.068, zr + 0.012], tf = [0, yf + 0.012, zf - 0.012];
      const ctr = [0, yr + 0.02, (zr + zf) / 2];
      const away = (a, b, c) => [(a[0] + b[0] + c[0]) / 3 * 2 - ctr[0], (a[1] + b[1] + c[1]) / 3 * 2 - ctr[1], (a[2] + b[2] + c[2]) / 3 * 2 - ctr[2]];
      const T3 = (a, b, c) => { const f = faceN(a, b, c), t = away(a, b, c); if (f[0] * (t[0] - a[0]) + f[1] * (t[1] - a[1]) + f[2] * (t[2] - a[2]) >= 0) out.tri(a, b, c); else out.tri(a, c, b); };
      T3(bl, fl, tf); T3(bl, tf, tr);          // flanks
      T3(br, fr, tf); T3(br, tf, tr);
      T3(bl, br, tr);                          // back
      T3(fl, fr, tf);                          // nose
    }
  }

  // ---- SAMPLERS the brand face / accessories read (JSON-safe tables) -------
  // front/rear surface z at (x, y): bisect along z for where the point leaves
  // the section. Returned as a grid so carparts can place lamps ON the skin.
  function inSection(pts, x, y) {
    // outer x at height y (max over the right-half polyline's crossings)
    let xo = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xo = Math.max(xo, a[0] + (b[0] - a[0]) * t);
      }
    }
    return Math.abs(x) <= xo;
  }
  function faceGrid(B, end, nx, ny) { const it = faceGridSteps(B, end, nx, ny); let q; do q = it.next(); while (!q.done); return q.value; }
  function* faceGridSteps(B, end, nx, ny) {              // (it may pause after a row: playercars.js roadCarSteps)
    const SH = B.shape, sec = B.section;
    const zTip = end > 0 ? SH.zN : SH.zT;
    const probe = sec(zTip - end * 0.6);
    const yLo = probe.yB + 0.02, yHi = probe.pts[P.RC][1] - 0.01;
    const xHi = SH.W2 - 0.01;
    const xs = [], ys = [], z = [], raw = [], bow = B.hood && B.hood.S.ends ? B.hood.S.sweep : null;
    for (let i = 0; i < nx; i++) xs.push(xHi * i / (nx - 1));
    for (let j = 0; j < ny; j++) ys.push(lerp(yLo, yHi, j / (ny - 1)));
    // (the tip and the nineteen places of the march are the same for every point: worked out once, not ten thousand times)
    const tip = sec(zTip).pts, march = [], work = [];      // (work: a section that is asked once, written over by the next: ten thousand of them a car)
    for (let t = 0.03; t <= 0.55; t += 0.03) march.push(sec(zTip - end * t).pts);
    for (let j = 0; j < ny; j++) {
      if (j) yield;
      const row = [], own = [];                              // (own: without the bow of the end)
      for (let i = 0; i < nx; i++) {
        if (inSection(tip, xs[i], ys[j])) { own.push(zTip); row.push(+(zTip + (bow ? bow(xs[i], zTip, ys[j]) : 0)).toFixed(4)); continue; }
        // MARCH in from the tip, then bisect the step: the section is not
        // monotone along z (a point level with the wheel sits inside the
        // bumper corner, outside the arch, inside the door), so a plain
        // bisection over the whole overhang lands in the wrong crossing
        let lo = -1, hi = -1;
        for (let t = 0.03, k = 0; t <= 0.55; t += 0.03, k++) {         // a face part is never deeper than a bumper corner
          if (inSection(march[k], xs[i], ys[j])) { lo = t - 0.03; hi = t; break; }
        }
        if (hi < 0) { row.push(null); own.push(null); continue; }
        for (let it = 0; it < 18; it++) {
          const m = (lo + hi) / 2;
          if (inSection(sec(zTip - end * m, work).pts, xs[i], ys[j])) hi = m; else lo = m;
        }
        const z1 = zTip - end * hi; own.push(+z1.toFixed(4)); row.push(+(z1 + (bow ? bow(xs[i], z1, ys[j]) : 0)).toFixed(4));
      }
      z.push(row); raw.push(own);
    }
    if (!bow) return { xs: xs, ys: ys, z: z };
    /* THE BOW AS IT IS BUILT. The face itself is tiled along the profile (loftSteps
       tiled), the corner runs straight from ring to ring of the flank: between R, F, M,
       S and G0 it is a chord, and from the last tile to the rim it goes over to it. */
    const rim = [P.R, P.F, P.M, P.S, P.G0].map((p) => tip[p]);
    const built = function (x, zz, y) {
      const own = bow(x, zz, y); if (y <= rim[0][1] || y >= rim[4][1]) return own;
      let k = 0; while (k < 3 && y > rim[k + 1][1]) k++;
      const a = rim[k], b = rim[k + 1], t = clamp((y - a[1]) / Math.max(1e-4, b[1] - a[1]), 0, 1), xr = lerp(a[0], b[0], t), xk = Math.floor((xr - 0.012) / 0.105) * 0.105, w = clamp((x - xk) / (xr - xk), 0, 1);
      return w > 0 ? lerp(own, lerp(bow(Math.max(0, x + a[0] - xr), zz, a[1]), bow(Math.max(0, x + b[0] - xr), zz, b[1]), t), w) : own;
    };
    return { xs: xs, ys: ys, z: z, raw: raw, bow: built };
  }
  function lines(B, n) {
    const SH = B.shape, out = { top: [], belt: [], rock: [] };
    for (let i = 0; i <= n; i++) {
      const z = lerp(SH.zT + 0.02, SH.zN - 0.02, i / n);
      const s = B.section(z);
      out.top.push([+z.toFixed(3), +s.pts[P.RC][1].toFixed(3), +s.xG0.toFixed(3), +s.yEdge.toFixed(3), +s.g.toFixed(3)]);
      out.belt.push([+z.toFixed(3), +s.pts[P.S][0].toFixed(3), +s.pts[P.S][1].toFixed(3)]);
      out.rock.push([+z.toFixed(3), +s.pts[P.R][0].toFixed(3), +s.pts[P.R][1].toFixed(3), +s.pts[P.F][0].toFixed(3)]);
    }
    return out;
  }

  // a sheet through rows of points, smooth across all of them; `out` tells its outside
  function sheetGeo(rows, out) {
    const m = rows[0].length, pos = [], idx = [];
    rows.forEach((r) => r.forEach((p) => pos.push(p[0], p[1], p[2])));
    const a = rows[0][0], b = rows[rows.length >> 1][0], c = rows[rows.length >> 1][m >> 1], f = faceN(a, b, c), fl = f[0] * out[0] + f[1] * out[1] + f[2] * out[2] < 0;
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < m; j++) { const p = i * m + j, q = p + m; if (fl) idx.push(p, p + 1, q + 1, p, q + 1, q); else idx.push(p, q + 1, p + 1, p, q, q + 1); }
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g = g.toNonIndexed(); g._shared = true; return g;
  }

  CBZ.carBody = { mono: mono, loft: loft, loftSteps: loftSteps, faceGrid: faceGrid, faceGridSteps: faceGridSteps, lines: lines, P: P, makeShape: makeShape, upperY: upperY, sideX: sideXOf, sheet: sheetGeo,
    hoods: new Map() };       // style -> the hood of its template's loft (playercars.js makeProcedural files it)
})();

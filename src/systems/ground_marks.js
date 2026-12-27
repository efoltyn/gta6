/* ============================================================
   systems/ground_marks.js: CBZ.marks, WHAT FEET, HOOVES, WHEELS, TRACKS AND
   BOARDS LEAVE IN THE GROUND. The one owner: snow, sand, dirt, and the rubber
   on a street (it took the place of two skid systems that laid black lines on
   dunes, and of a third set of quads that vanished in view).

   A MARK IS NOT PAINTED, IT IS LIT. Each one is a quad on the drawn ground that
   carries a small relief: how deep the ground was pressed in, and what was
   pushed up beside it. The shader works out the light on that relief and the
   light on the ground as it was, and MULTIPLIES what is already on the screen
   by the one over the other (blend: 2 x src x dst). So the colour, the shadow,
   the fog and the hour stay the ground's own, on any material in either world;
   at noon a print nearly goes, in the evening it is a line of dark hollows with
   a lit far wall. No dark blob is ever drawn.

   ONE DRAW. All marks are instances of one quad: 16 floats each, written once
   (a ribbon's last piece grows with the wheel that lays it). Age, wind and
   fading are worked out in the shader from two clocks, so a thousand old
   prints cost the CPU nothing. Three rings (the player, others, vehicles) so a
   herd cannot eat his trail; the oldest quarter of a ring is already fading
   when it comes to be written over: nothing vanishes.

     marks.print(kind, x, y, z, yaw, size, press, who, side)
        kind   "shoe" "bare" "paw" "hoof" "cloven" "pad"
        x z    the middle of the foot;  y  the sole's own height, or NaN
        size   its length, m;  press  1 = a walking adult
        who    0 the player (and what he drives), 1 others, 2 other vehicles
        side   -1 his left foot, 1 his right (0: no difference)
     marks.slot(who) -> int, marks.free(slot)    a pen for whoever draws lines (-1: none left; the player always gets one)
     marks.line(slot, kind, x, y, z, yaw, width, press, lean, who)
        kind   "tyre" "rut" (a tyre that slips: no tread) "track" "board" "rubber" "scratch"
        yaw    the way it travels;  lean  -1 the bank thrown to the left,
               1 to the right, 0 to both.  Call it every frame.
        null: the pen was given to another (ask for a new one)
     marks.lift(slot)       the pen leaves the ground: the line runs out over its last hand's breadth
     marks.reset()          a new run
     marks.audit()          { live, draws, bytes }

   What the ground is there comes from city/groundgrip.js; how deep anything
   goes in is the table DEPTH below. Marks lie on the ground one stands on:
   nothing is dug, no floor moves.
   Depth goes by the metre, the slope of a wall is held to what the stuff can
   stand at: dry sand 34 degrees, snow nearly upright.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ) return;
  const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
  // the player, others, vehicles. (sixty-four bytes each, one draw: what a street of walkers leaves in a quarter of a minute has to stay till one is past it)
  const RING = PHONE ? [768, 640, 896] : [2048, 1024, 2048], CAP = RING[0] + RING[1] + RING[2], STRIDE = 16;
  const SEEN = PHONE ? 40 : 90;                   // m: how far off the feet of others are written down at all
  const BASE = [0, RING[0], RING[0] + RING[1]];
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, hypot = Math.hypot, floor = Math.floor;
  const sstep = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

  /* ---------------------------------------------------------------- the shapes
     L W: the quad's length and width over the size (a print) or the width (a
     line) of what made it, with room for the rim. per: metres of line in one
     turn of the picture, 0 for a print. */
  const SHOE = 0, BARE = 1, PAW = 2, HOOF = 3, CLOVEN = 4, PAD = 5, SCOOP = 6, TREAD = 7, RUT = 8, TANK = 9, BOARD = 10, RUBBER = 11, SCRATCH = 12, TONGUE = 13, LAYERS = 14;
  const L_ = [1.5, 1.5, 1.4, 1.5, 1.5, 1.35, 1.5, 0, 0, 0, 0, 0, 0, 1.2];
  const W_ = [0.80, 0.86, 1.4, 1.5, 1.5, 1.35, 1.0, 1.7, 1.8, 1.45, 1.8, 1.05, 1.6, 0.62];
  const PER = [0, 0, 0, 0, 0, 0, 0, 0.36, 1.7, 0.64, 2.6, 3.1, 1.3, 0];
  const PRINTS = { shoe: SHOE, bare: BARE, paw: PAW, hoof: HOOF, cloven: CLOVEN, pad: PAD };
  const LINES = { tyre: TREAD, rut: RUT, track: TANK, board: BOARD, rubber: RUBBER, scratch: SCRATCH };

  /* ---------------------------------------------------------------- how deep, m
     sand: firm windward, loose, a fresh slip face. snow: powder, settled, piste. */
  const DEPTH = {
    shoe:   { sand: [0.020, 0.050, 0.090], snow: [0.110, 0.070, 0.028], dirt: 0.004 },
    bare:   { sand: [0.022, 0.050, 0.090], snow: [0.100, 0.060, 0.008], dirt: 0.004 },
    paw:    { sand: [0.010, 0.025, 0.050], snow: [0.060, 0.030, 0.006], dirt: 0.003 },
    hoof:   { sand: [0.030, 0.060, 0.090], snow: [0.090, 0.060, 0.015], dirt: 0.008 },
    cloven: { sand: [0.024, 0.045, 0.070], snow: [0.090, 0.055, 0.012], dirt: 0.007 },
    pad:    { sand: [0.018, 0.045, 0.080], snow: [0.090, 0.055, 0.010], dirt: 0.006 },
    tyre:   { sand: [0.018, 0.040, 0.100], snow: [0.100, 0.060, 0.010], dirt: 0.006 },
    rut:    { sand: [0.034, 0.050, 0.100], snow: [0.100, 0.060, 0.012], dirt: 0.010 },
    track:  { sand: [0.030, 0.070, 0.100], snow: [0.120, 0.080, 0.020], dirt: 0.020 },
    board:  { sand: [0.030, 0.040, 0.050], snow: [0.160, 0.060, 0.020], dirt: 0 },
  };
  const SAND = 0, SNOW = 1, DIRT = 2, HARD = 3, LYING = 4;       // (LYING: snow the weather laid; it goes when that melts)
  function depthOf(kind, cls, firm) {
    const D = DEPTH[kind]; if (!D) return 0;
    if (cls === SAND) { const a = D.sand; return firm >= 0.5 ? a[1] + (a[0] - a[1]) * (firm - 0.5) * 2 : a[2] + (a[1] - a[2]) * firm * 2; }
    if (cls === SNOW || cls === LYING) {
      if (firm >= 0.97) return 0;
      const a = D.snow; return firm <= 0.45 ? a[0] + (a[1] - a[0]) * firm / 0.45 : firm < 0.88 ? a[1] + (a[2] - a[1]) * (firm - 0.45) / 0.43 : a[2];
    }
    return cls === DIRT ? D.dirt : 0;
  }

  /* ================================================================ THE RELIEF
     128 along x 64 across, a layer a shape. R G: how steep it is along and
     across, B: how high (128 = the ground as it was, 1 = the full depth), A: the
     trodden floor, or how thick the rubber lies. Worked out here, a layer a
     step, with the loading card up. */
  const TW = 128, TH = 64, STEEP = 12;
  const DATA = new Uint8Array(TW * TH * 4 * LAYERS);
  let made = 0;
  function hash(i, j, s) { let h = Math.imul(i + s * 131, 374761393) + Math.imul(j - s * 57, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  // a smooth noise that comes round after `px` cells along
  function noise(x, y, px, s) {
    const i = floor(x), j = floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const i0 = ((i % px) + px) % px, i1 = (i0 + 1) % px, p = hash(i0, j, s), q = hash(i1, j, s), r = hash(i0, j + 1, s), t = hash(i1, j + 1, s);
    return (p + (q - p) * a) * (1 - b) + (r + (t - r) * a) * b;
  }
  const rim = (u) => (u <= 0 || u >= 1 ? 0 : 6.75 * u * (1 - u) * (1 - u));
  const ell = (x, y, cx, cy, rx, ry) => { const a = (x - cx) / rx, b = (y - cy) / ry, k = hypot(a, b); return k < 1e-4 ? -min(rx, ry) : (k - 1) * k / hypot(a / rx, b / ry); };
  const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  function outline(P) {                          // how far from a closed line (negative inside)
    return function (x, y) {
      let d = 1e9, inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const ax = P[j][0], ay = P[j][1], bx = P[i][0], by = P[i][1], ex = bx - ax, ey = by - ay, t = max(0, min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
        const qx = x - ax - ex * t, qy = y - ay - ey * t; d = min(d, qx * qx + qy * qy);
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
      }
      return (inside ? -1 : 1) * Math.sqrt(d);
    };
  }
  // the right foot's sole, heel to toe along x, its inner side at +y (his left)
  const SOLE = outline([[-.5, 0], [-.485, .055], [-.44, .098], [-.36, .115], [-.24, .104], [-.10, .078], [.02, .084], [.12, .122], [.22, .156], [.32, .160], [.41, .132], [.475, .078], [.5, .02], [.49, -.04], [.45, -.092], [.37, -.140], [.26, -.168], [.14, -.166], [.02, -.142], [-.12, -.116], [-.26, -.112], [-.37, -.112], [-.45, -.092], [-.49, -.05]]);
  /* what a wall of `d` (m over the size, negative inside) does: down over ww, a rim rw wide outside */
  function press(d, ww, rw, lip, floorAt) { return d < 0 ? floorAt * sstep(0, ww, -d) : lip * rim(d / rw); }
  // a rim is lumps of two sizes, and none in places
  const lumps = (x, y, px, s) => { const a = noise(x * px, y * 3 + 70, px, s), b = noise(x * px * 3, y * 9 + 70, px * 3, s + 60); return .25 + .95 * a + .55 * (b - .5); };
  const _o = { h: 0, a: 0 };
  // each: (x along, y across, in sizes; o) -> o.h height, o.a floor
  const SHAPE = [];
  SHAPE[SHOE] = function (x, y, o) {
    const g = noise(x * 34 + 90, y * 34 + 90, 512, 3), d = SOLE(x, y) + (g - .5) * .016;
    let f = -.80 - .20 * sstep(.24, .0, abs(x + .38)) * .8 - .17 * sstep(.22, .02, abs(x - .22)) + .10 * sstep(.16, .02, abs(x + .06));
    // lugs: chevrons across the sole, a row of blocks along its edge, the arch bare
    const inn = -d, wave = Math.abs((((x * 13.5 + abs(y) * 5.5) % 1) + 1) % 1 - .5), lug = sstep(.13, .23, wave), edge = sstep(.045, .055, inn) * sstep(.075, .062, inn), arch = sstep(.13, .07, abs(x + .08));
    f += (.30 * (1 - lug) * sstep(.05, .07, inn) + .22 * edge) * (1 - arch) + (g - .5) * .10;
    o.h = press(d, .042, .115, .27 * (.55 + .9 * noise(x * 11 + 40, y * 11 + 40, 512, 4)), f); o.a = sstep(0, .05, inn);
  };
  SHAPE[BARE] = function (x, y, o) {
    let d = ell(x, y, -.34, -.01, .16, .125);                                            // heel
    d = join(d, ell(x, y, -.06, -.075, .30, .062), .09);                                 // the outer edge
    d = join(d, ell(x, y, .19, -.005, .135, .185), .08);                                 // the ball
    let t = ell(x, y, .425, .115, .075, .062);                                           // toes, the big one inside
    t = min(t, ell(x, y, .435, .020, .048, .038), ell(x, y, .410, -.055, .043, .034), ell(x, y, .370, -.120, .040, .032), ell(x, y, .320, -.172, .036, .029));
    d = min(d, t); const g = noise(x * 30 + 90, y * 30 + 90, 512, 5); d += (g - .5) * .012;
    const f = -.74 - .26 * sstep(.2, .02, abs(x + .36)) - .20 * sstep(.2, .02, abs(x - .24)) + (g - .5) * .10;
    o.h = press(d, .06, .11, .25 * (.6 + .8 * noise(x * 11 + 40, y * 11 + 40, 512, 6)), f); o.a = sstep(0, .06, -d);
  };
  SHAPE[PAW] = function (x, y, o) {
    let d = join(ell(x, y, -.20, .0, .17, .24), join(ell(x, y, -.28, .15, .13, .12), ell(x, y, -.28, -.15, .13, .12), .08), .08);
    d = min(d, ell(x, y, .08, .29, .15, .10), ell(x, y, .08, -.29, .15, .10), ell(x, y, .24, .115, .16, .095), ell(x, y, .24, -.115, .16, .095));
    const claw = min(ell(x, y, .46, .13, .045, .022), ell(x, y, .46, -.13, .045, .022), ell(x, y, .29, .335, .04, .02), ell(x, y, .29, -.335, .04, .02));
    const g = noise(x * 20 + 90, y * 20 + 90, 512, 7);
    o.h = d < claw ? press(d + (g - .5) * .02, .10, .15, .22, -.9 + (g - .5) * .15) : press(claw, .03, .04, .06, -.7); o.a = sstep(0, .08, -d);
  };
  SHAPE[HOOF] = function (x, y, o) {
    // the wall of the hoof cuts in, the sole is hollow, the frog a wedge from the heels
    const g = noise(x * 18 + 90, y * 18 + 90, 512, 8), d = ell(x, y, .0, 0, .5, .46 - .07 * sstep(-.1, -.5, x)) + (g - .5) * .02, inn = -d;
    const heel = sstep(-.30, -.46, x) * sstep(.20, .10, abs(y)), frog = sstep(.02, -.05, abs(y) - .17 * sstep(.18, -.42, x)) * sstep(.20, .10, x);
    const f = -.98 + .36 * sstep(.075, .16, inn) - .22 * frog * sstep(.1, .16, inn) + (g - .5) * .10;
    o.h = press(d, .06, .19, .27 * (.6 + .8 * noise(x * 9 + 40, y * 9 + 40, 512, 9)), f * (1 - .45 * heel)); o.a = sstep(0, .06, inn);
  };
  SHAPE[CLOVEN] = function (x, y, o) {
    // two claws, a ridge of ground standing between them, apart a little at the tips
    const s = abs(y) - .15 - .07 * sstep(-.3, .5, x), w = .165 * Math.sqrt(max(.02, 1 - Math.pow(max(0, x + .12) / .64, 2))) * (x < -.12 ? Math.sqrt(max(.02, 1 - Math.pow((x + .12) / .40, 2))) : 1);
    const g = noise(x * 18 + 90, y * 18 + 90, 512, 10), d = max(abs(s) - w, abs(x + .0) - .52) + (g - .5) * .02;
    o.h = press(d, .06, abs(y) < .16 ? .07 : .17, .24, -.80 - .20 * sstep(-.2, .45, x) + (g - .5) * .10); o.a = sstep(0, .06, -d);
  };
  SHAPE[PAD] = function (x, y, o) {
    const g = noise(x * 14 + 90, y * 14 + 90, 512, 11), a = Math.atan2(y, x), toes = x > .1 ? .025 * abs(sin(a * 4.2)) : 0, d = ell(x, y, -.02, 0, .47, .43) - toes + (g - .5) * .015;
    const crack = sstep(.10, .02, abs(noise(x * 7 + 50, y * 7 + 50, 512, 12) - .5)) * .14;
    o.h = press(d, .07, .13, .25 * (.6 + .8 * noise(x * 8 + 40, y * 8 + 40, 512, 13)), -.86 + crack - .10 * sstep(.2, .45, hypot(x, y)) + (g - .5) * .06); o.a = sstep(0, .06, -d);
  };
  SHAPE[SCOOP] = function (x, y, o) {
    // no shoe any more: the sand ran back in. A bowl, its toe end deeper, its edge out of true
    const g = noise(x * 5 + 90, y * 5 + 90, 512, 14), q = noise(x * 15 + 90, y * 15 + 90, 512, 15), k = hypot((x + .02) / .52, y / (.30 + .05 * sstep(-.3, .3, x))) + (g - .5) * .20 + (q - .5) * .06;
    const bowl = k < 1 ? -Math.pow(1 - k * k, 1.15) * (.86 + .22 * sstep(-.35, .3, x)) : 0;
    o.h = bowl + (k >= 1 ? .27 * (.5 + g) * rim((k - 1) / .55) : (q - .5) * .07 * (1 - k)); o.a = 0;
  };
  SHAPE[TREAD] = function (x, y, o) {
    // x in turns. A road tyre's floor: two grooves round it, slanted cuts, blocks
    const g = noise(x * 60, y * 22 + 90, 60, 16), d = abs(y) - .5 + (noise(x * 14, y * 3 + 90, 14, 17) - .5) * .03, ay = abs(y);
    const ring = sstep(.028, .012, abs(ay - .15)), slant = Math.abs((((x * 9 + (ay - .15) * (ay > .15 ? 2.6 : -1.6) + (y > 0 ? .5 : 0)) % 1) + 1) % 1 - .5), cut = sstep(.40, .46, slant) * (ay > .15 ? 1 : .55);
    o.h = press(d, .06, .30, .26 * lumps(x, y, 7, 18), -.92 + max(.34 * ring, cut * (.12 + .30 * noise(x * 18, y * 5 + 40, 18, 37))) + (g - .5) * .14); o.a = sstep(0, .06, -d);
  };
  SHAPE[RUT] = function (x, y, o) {
    // loose stuff: it ran in behind the wheel. A trough with soft walls and a wandering edge
    const g = noise(x * 24, y * 4 + 90, 24, 19), q = noise(x * 90, y * 16 + 90, 90, 20), k = abs(y) / (.5 + (g - .5) * .16 + (q - .5) * .04);
    o.h = k < 1 ? -Math.pow(1 - Math.pow(k, 2.2), 1.25) * (.94 + .12 * g) + (q - .5) * .10 : .26 * lumps(x, y, 19, 36) * rim((k - 1) / .78); o.a = 0;
  };
  SHAPE[TANK] = function (x, y, o) {
    // four links a turn: the bar of each bites, its two pads lie flat, the guide's groove between them
    const g = noise(x * 40, y * 18 + 90, 40, 21), d = abs(y) - .5 + (noise(x * 16, y * 3 + 90, 16, 22) - .5) * .025, p = (((x * 4) % 1) + 1) % 1, bar = sstep(.17, .09, abs(p - .5)), gap = sstep(.045, .02, abs(y)) * .30, seam = sstep(.05, .02, min(p, 1 - p)) * .28;
    o.h = press(d, .035, .20, .28 * lumps(x, y, 9, 23), -.58 - .42 * bar + max(gap, seam) + (g - .5) * .08); o.a = sstep(0, .04, -d);
  };
  SHAPE[BOARD] = function (x, y, o) {
    // a flat floor planed smooth, fine lines along it where the edge and the snow under it scraped
    const g = noise(x * 22, y * 3 + 90, 22, 24), d = abs(y) - .5 + (g - .5) * .035, q = noise(x * 7, y * 42 + 90, 7, 25), r = noise(x * 60, y * 16 + 90, 60, 26);
    o.h = press(d, .11, .38, .34 * lumps(x, y, 23, 27), -.90 + (q - .5) * .17 + (r - .5) * .04); o.a = sstep(0, .1, -d);
  };
  SHAPE[RUBBER] = function (x, y, o) {
    const ay = abs(y), rib = 1 - .55 * sstep(.03, .012, abs(ay - .16)) - .25 * sstep(.03, .012, abs(ay - .33)), g = noise(x * 5, y * 4 + 60, 5, 28), q = noise(x * 90, y * 26 + 90, 90, 29), s = noise(x * 11, y * 34 + 90, 11, 30);
    o.h = 0; o.a = sstep(.5, .42, ay) * rib * (.62 + .38 * g) * (.66 + .34 * s) * (.8 + .4 * (q - .5));
  };
  SHAPE[SCRATCH] = function (x, y, o) {
    let a = 0; for (let i = 0; i < 5; i++) { const c = (hash(i, 7, 31) - .5) * .8 + (noise(x * 4, i * 9.5, 4, 32) - .5) * .10; a = max(a, sstep(.05, .015, abs(y - c)) * sstep(.25, .6, noise(x * 9, i * 7.5 + 3, 9, 33))); }
    o.h = -a * .8; o.a = a;
  };
  SHAPE[TONGUE] = function (x, y, o) {
    // what ran down below the foot: a thin sheet, lobed, thickest where it stopped, no edge anywhere
    const g = noise(x * 5 + 90, y * 8 + 90, 512, 34), q = .6 * noise(x * 13 + y * 9 + 90, y * 15 - x * 7 + 90, 512, 35) + .4 * noise(x * 29 - y * 17 + 90, y * 31 + x * 19 + 90, 512, 38), u = (x + .5) / .98, w = .11 + .12 * sstep(0, .9, u) + (g - .5) * .09, k = max(0, 1 - y * y / (w * w));
    o.h = u <= 0 || u >= 1 ? 0 : k * k * sstep(0, .22, u) * sstep(1, .62, u) * (.35 + .65 * sstep(.2, .7, u)) * (.8 + .34 * (q - .5) + .4 * g); o.a = 0;
  };
  function layer(l) {
    const H = new Float32Array(TW * TH), A = new Float32Array(TW * TH), line = PER[l] > 0, f = SHAPE[l];
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const u = (i + .5) / TW, v = (j + .5) / TH; f(line ? u : (u - .5) * L_[l], (v - .5) * W_[l], _o);
      // (a print ends inside its quad, a line inside its two sides)
      const e = sstep(0, .05, min(v, 1 - v)) * (line ? 1 : sstep(0, .04, min(u, 1 - u)));
      H[j * TW + i] = _o.h * e; A[j * TW + i] = _o.a * e;
    }
    const q = (v) => max(1, min(255, Math.round(128 + 127 * v)));
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const o = (l * TW * TH + j * TW + i) * 4, r = j * TW, a = line ? (i + TW - 1) % TW : max(0, i - 1), b = line ? (i + 1) % TW : min(TW - 1, i + 1), c = max(0, j - 1) * TW + i, d = min(TH - 1, j + 1) * TW + i;
      DATA[o] = q((H[r + b] - H[r + a]) * TW / 2 / STEEP); DATA[o + 1] = q((H[d] - H[c]) * TH / 2 / STEEP); DATA[o + 2] = q(H[r + i]); DATA[o + 3] = max(0, min(255, Math.round(255 * A[r + i])));
    }
  }

  /* ================================================================ THE LIGHT */
  const VERT = `
attribute vec4 iA, iB, iC, iD;
uniform vec4 uClock;             // now, the sand's wind, the snow's, how much snow the weather has laid
uniform vec3 uHead;              // where each ring writes next
uniform vec3 uShift;
uniform vec2 uWind;
uniform float uPer[ ${LAYERS} ];
varying vec4 vMk;                // the picture's u v, its layer, the depth in metres
varying vec4 vMs;                // metres to one picture along and across, how much of it all is left, the bank
varying vec4 vMw;                // what the wind left of the depth: here, of the rim; the stuff; mirrored or not
varying vec3 vMN, vMT, vViewPosition;
varying vec2 vMh;               // how high the dunes stand to the east and to the west, tangents
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
  float id = float( gl_InstanceID ), s = position.x, t = position.y;
  vec3 ring = id < ${BASE[1]}.0 ? vec3( 0.0, ${RING[0]}.0, uHead.x ) : id < ${BASE[2]}.0 ? vec3( ${BASE[1]}.0, ${RING[1]}.0, uHead.y ) : vec3( ${BASE[2]}.0, ${RING[2]}.0, uHead.z );
  float old = mod( ring.z - 1.0 - ( id - ring.x ) + ring.y, ring.y ) / ring.y;
  float pk = iD.x, lay = mod( pk, 32.0 ), cls = mod( floor( pk / 32.0 ), 8.0 ), q0 = mod( floor( pk / 256.0 ), 256.0 ) / 255.0, q1 = floor( pk / 65536.0 ) / 255.0;
  float hz = floor( iD.y / 32.0 ), age = uClock.x - iD.z, per = uPer[ int( lay + 0.5 ) ];
  vec4 E = s < 0.5 ? iA : iB; float yaw = s < 0.5 ? iC.x : iC.y, tilt = s < 0.5 ? iC.z : iC.w, mir = E.w < 0.0 ? -1.0 : 1.0, aw = abs( E.w ), hw = floor( aw ) * 1e-4, lean = fract( aw ) * 2.02 - 1.01;
  vec3 side = vec3( cos( yaw ), tilt, -sin( yaw ) ), way = iB.xyz - iA.xyz; float len = max( length( way ), 1e-3 );
  vec3 transformed = E.xyz + side * hw * t;
  // the wind fills it: the side it comes from first, the rim before all
  float gone = cls < 0.5 ? uClock.y - iD.w : cls < 1.5 || cls > 3.5 ? uClock.z - iD.w : cls < 2.5 ? ( uClock.y - iD.w ) * 0.5 : 0.0;
  float up = clamp( dot( side.xz * t + ( per > 0.0 ? vec2( 0.0 ) : way.xz / len * ( s * 2.0 - 1.0 ) ), uWind ), -1.0, 1.0 );
  float left = exp( -max( gone, 0.0 ) * ( 1.0 - 0.55 * up ) ), lip = exp( -max( gone, 0.0 ) * 2.0 );
  float dep = mix( q0, q1, s ); dep = 0.5 * dep * dep; if ( per <= 0.0 ) dep *= smoothstep( 0.0, 0.22, age );
  if ( cls > 3.5 ) dep *= smoothstep( 0.12, 0.45, uClock.w );
  transformed += uShift;
  vec4 mvPosition = viewMatrix * vec4( transformed, 1.0 ), worldPosition = vec4( transformed, 1.0 );
  float eye = length( mvPosition.xyz );
  float keep = ( 1.0 - smoothstep( 0.72, 0.985, old ) ) * ( per > 0.0 ? 1.0 - smoothstep( 260.0, 380.0, eye ) : 1.0 - smoothstep( 130.0, 210.0, eye ) );
  if ( lay > 10.5 && lay < 11.5 ) keep *= 1.0 - smoothstep( 60.0, 400.0, age );
  vec3 along = way / len, up3 = cross( along, side ); up3 *= up3.y < 0.0 ? -1.0 : 1.0; up3 = normalize( up3 );
  vec3 fwd = normalize( vec3( sin( yaw ), way.y / len, cos( yaw ) ) );
  vMN = ( viewMatrix * vec4( up3, 0.0 ) ).xyz; vMT = ( viewMatrix * vec4( fwd, 0.0 ) ).xyz;
  vMk = vec4( per > 0.0 ? ( iD.y - hz * 32.0 + s * len ) / per : s, 0.5 + 0.5 * t * mir, lay, dep );
  vMh = vec2( floor( hz / 32.0 ), mod( hz, 32.0 ) ) / 31.0;
  vMs = vec4( per > 0.0 ? per : len, hw * 2.0, keep, lean );
  vMw = vec4( left, lip, cls, mir );
  vViewPosition = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  // over whatever it lies on, at any distance: as deep in the picture as if it were three centimetres and a bit nearer the eye
  float nz = mvPosition.z * ( 1.0 - 0.0015 - 0.03 / max( eye, 0.3 ) );
  gl_Position.z = ( projectionMatrix[ 2 ].z * nz + projectionMatrix[ 3 ].z ) / -nz * gl_Position.w;
  // (all four corners go or none: the last of the depth is in the most sheltered place it could have)
  if ( age < 0.0 || keep <= 0.004 || gone > 8.7 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  vec3 transformedNormal = vMN;
  #include <shadowmap_vertex>
  #include <fog_vertex>
//HOLE
}`;
  const FRAG = `
uniform highp sampler2DArray uRelief;
varying vec4 vMk, vMs, vMw;
varying vec3 vMN, vMT, vViewPosition;
varying vec2 vMh;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
struct MarkMaterial { vec3 n1; vec3 sun; float self; float over; vec3 diffuseColor; };        // (diffuseColor: core/renderer.js asks it for the lamps)
// every light twice over: on the ground as it was (directDiffuse), on the ground as it is (directSpecular)
void RE_Direct_Mark( const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in MarkMaterial m, inout ReflectedLight r ) {
  float c0 = dot( gn, dl.direction ), c1 = dot( m.n1, dl.direction ); bool isSun = dot( dl.direction, m.sun ) > 0.9995; vec3 lit = isSun ? dl.color * m.over : dl.color;
  r.directDiffuse += max( c0, 0.0 ) * lit;
  r.directSpecular += max( c1, 0.0 ) * smoothstep( -0.03, 0.05, c0 ) * ( isSun ? m.self : 1.0 ) * lit;
}
void RE_IndirectDiffuse_Mark( const in vec3 irr, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in MarkMaterial m, inout ReflectedLight r ) { r.indirectDiffuse += irr; }
#define RE_Direct RE_Direct_Mark
#define RE_IndirectDiffuse RE_IndirectDiffuse_Mark
vec4 relief( vec2 uv, float soft ) { return ( texture( uRelief, vec3( uv, floor( vMk.z + 0.5 ) ), soft ) * 255.0 - vec4( 128.0, 128.0, 128.0, 0.0 ) ) / vec4( 127.0, 127.0, 127.0, 255.0 ); }
float bank( float v, vec3 k ) { return k.x * ( 1.0 + k.y * ( 1.0 - 2.0 * smoothstep( 0.25, 0.75, v ) ) ); }
float rise( float h, float v, vec3 k ) { return h > 0.0 ? h * bank( v, k ) : h * k.z; }
void main() {
  vec3 N = normalize( vMN ), T = normalize( vMT - N * dot( N, vMT ) ), B = cross( N, T ), V = normalize( vViewPosition );
  float cls = floor( vMw.z + 0.5 ), mir = vMw.w, dep = vMk.w, snow = cls > 3.5 || ( cls > 0.5 && cls < 1.5 ) ? 1.0 : 0.0;
  // dry sand runs: the deeper the print the less of the sole is left in it. An old one is softer still
  float soft = ( 1.0 - clamp( vMw.x, 0.0, 1.0 ) ) * 2.6 + ( cls < 0.5 ? 0.7 + 1.1 * smoothstep( 0.018, 0.055, dep ) : 0.0 );
  vec3 K = vec3( vMw.y * ( snow > 0.5 ? 0.62 : 0.80 ), vMs.w * mir, vMw.x ); bool line = vMk.z > 6.5 && vMk.z < 12.5;
  vec2 dim = max( vMs.xy, vec2( 1e-3 ) ), uv = vMk.xy, flip = vec2( 1.0, mir );
  vec4 r0 = relief( uv, soft );
  // a hole is seen into: what lies deeper is further along the look
  vec3 Vt = vec3( dot( V, T ), dot( V, B ), max( dot( V, N ), 0.22 ) );
  vec2 slide = -Vt.xy / Vt.z * flip / dim;
  vec2 uv1 = uv - slide * rise( r0.b, uv.y, K ) * dep * 0.8;
  if ( ! line ) uv1.x = clamp( uv1.x, 0.004, 0.996 );
  vec4 r1 = relief( uv1, soft );
  float h1 = rise( r1.b, uv1.y, K ), hm = h1 * dep;
  float kk = mix( K.z, bank( uv1.y, K ), smoothstep( -0.03, 0.0, r1.b ) );
  vec2 sl = r1.rg * ${STEEP}.0 * kk * dep / dim * flip; float m = length( sl ), top = snow > 0.5 ? 2.5 : cls < 0.5 ? 0.67 : 1.2;
  sl /= max( 1.0, m / top );
  vec3 normal = N, nonPerturbedNormal = N;                      // (what the game's own light chunks ask for)
  vec3 alb = snow > 0.5 ? vec3( 0.43, 0.455, 0.485 ) : cls < 0.5 ? vec3( 0.45, 0.28, 0.15 ) : cls < 2.5 ? vec3( 0.20, 0.15, 0.10 ) : vec3( 0.07 );
  MarkMaterial material; material.diffuseColor = alb; material.n1 = normalize( N - T * sl.x - B * sl.y ); material.self = 1.0; material.over = 1.0; material.sun = vec3( 0.0 );
  vec2 far2 = vec2( 0.0 );
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 L = directionalLights[ 0 ].direction, Lt = vec3( dot( L, T ), dot( L, B ), dot( L, N ) ); material.sun = L;
    float flat_ = max( length( Lt.xy ), 1e-3 ), tanE = Lt.z / flat_; vec2 to = Lt.xy / flat_;
    // two looks toward the sun: does the wall stand in its way
    float reach = clamp( dep * 1.2 / max( tanE, 0.08 ), 0.012, dim.y * 0.42 ); vec2 st = to * flip / dim;
    vec2 a = uv1 + st * reach * 0.36, b = uv1 + st * reach; if ( ! line ) { a.x = clamp( a.x, 0.004, 0.996 ); b.x = clamp( b.x, 0.004, 0.996 ); }
    float ha = rise( relief( a, soft ).b, a.y, K ) * dep, hb = rise( relief( b, soft ).b, b.y, K ) * dep;
    float over = max( ( ha - hm ) / ( reach * 0.36 ), ( hb - hm ) / reach );
    material.self = 1.0 - ( snow > 0.5 ? 0.80 : 0.94 ) * smoothstep( -0.04, 0.10 + 0.22 * tanE, over - tanE );
    far2 = to / max( tanE, 0.14 );
    // behind a dune the evening sun is gone from the ground (world/sand_look.js cbzDuneShade, the same line), and from what is in it
    vec3 Lw = inverseTransformDirection( L, viewMatrix ); float hor = Lw.x > 0.0 ? vMh.x : vMh.y;
    if ( hor > 0.0 ) material.over = smoothstep( -0.035, 0.03, Lw.y / max( length( Lw.xz ), 0.001 ) - hor );
  }
  #endif
  ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
  #include <lights_fragment_begin>
  #include <lights_fragment_end>
  vec3 D0 = reflectedLight.directDiffuse, D1 = reflectedLight.directSpecular, I0 = reflectedLight.indirectDiffuse;
  // (a wall square to a low sun is three times as bright as the flat; grain and all, it never looks more than twice)
  { float g0 = max( D0.g, 1e-4 ), g = D1.g / g0; if ( g > 1.3 ) D1 *= ( 1.3 + ( g - 1.3 ) / ( 1.0 + ( g - 1.3 ) * 1.1 ) ) / g; }
  /* smaller than a pixel. A trough gives back as much light as the flat did, but not evenly: with the sun behind him he
     sees the lit walls, against it the shadow in them. As much of it as is in shadow. So a trail shows from a crest */
  float px = max( length( fwidth( uv * dim ) ), 1e-5 ) / dim.y, off = smoothstep( 0.09, 0.34, px );
  float rough = min( 2.6 * dep * vMw.x / dim.y, top ), shade = min( 0.6, 1.25 * dep * vMw.x * length( far2 ) / dim.y ) * clamp( ( line ? -2.2 : -5.5 ) * r0.b, 0.0, 1.0 );
  vec2 vt = Vt.xy / max( length( vec3( Vt.xy, 0.45 ) ), 1e-3 ), lt = far2 / max( length( far2 ), 1e-3 ); if ( line ) { vt.x *= 0.25; }
  D1 = mix( D1, D0 * ( 1.0 + shade * ( 1.05 * dot( lt, vt ) - 0.22 ) ), off );
  // the sky a hollow sees, and the light its own walls throw about in it
  float well = max( -hm, 0.0 ), half_ = dim.y * 0.27, sky = half_ / sqrt( half_ * half_ + well * well ); sky = mix( sky, 1.0 - 0.18 * rough * clamp( -2.2 * r0.b, 0.0, 1.0 ), off );
  vec3 I1 = I0 * ( 0.5 + 0.5 * dot( material.n1, N ) ) * sky + mix( vec3( dot( alb, vec3( 0.333 ) ) ), alb, 0.45 ) * ( 1.0 - sky ) * ( 0.55 * D0 + 0.4 * I0 );
  // what was trodden lies closer and gives back less: by that a print is a whole foot at noon, and not only the shadow of one wall
  if ( ! line || vMk.z < 10.5 ) { float trod = max( r1.a, smoothstep( 0.2, 0.75, -r1.b ) ) * clamp( vMw.x, 0.0, 1.0 ) * smoothstep( 0.0, 0.012, dep ) * ( 1.0 - 0.6 * off ); float tk = 1.0 - ( snow > 0.5 ? 0.30 : 0.18 ) * trod; D1 *= tk; I1 *= tk; }
  if ( snow > 0.5 ) { I1 *= mix( vec3( 1.0 ), vec3( 0.93, 0.985, 1.05 ), clamp( well * 9.0, 0.0, 1.0 ) ); D1 *= 1.0 + 0.03 * r1.a; }
  vec3 l0 = ( D0 + I0 ) * alb * RECIPROCAL_PI, l1 = ( D1 + I1 ) * alb * RECIPROCAL_PI;
  // rubber takes light, a scratch gives it back
  float mk = r0.a * vMs.z;
  if ( vMk.z > 10.5 && vMk.z < 11.5 ) l1 = l0 * mix( 1.0, 0.30, r0.a * clamp( dep / 0.02, 0.0, 1.0 ) );
  else if ( vMk.z > 11.5 && vMk.z < 12.5 ) l1 = l0 * ( 1.0 + ( snow > 0.5 ? 0.22 : 1.3 ) * r0.a );
  #ifdef TONE_MAPPING
  l0 = toneMapping( l0 ); l1 = toneMapping( l1 );
  #endif
  vec3 t0 = max( linearToOutputTexel( vec4( l0, 1.0 ) ).rgb, vec3( 0.004 ) ), t1 = max( linearToOutputTexel( vec4( l1, 1.0 ) ).rgb, vec3( 0.0 ) );
  // the air before it: what the fog leaves of the ground it leaves of the mark
  float thru = 1.0; vec3 mist = vec3( 0.0 );
//FOG
  vec3 ratio = ( t1 * thru + mist ) / max( t0 * thru + mist, vec3( 0.004 ) );
  ratio = 1.0 + ( ratio - 1.0 ) * vMs.z;
  if ( abs( ratio.r - 1.0 ) + abs( ratio.g - 1.0 ) + abs( ratio.b - 1.0 ) < 0.024 ) discard;
  gl_FragColor = vec4( clamp( ratio, 0.0, 2.0 ) * 0.5, 1.0 );
}`;
  /* THE FOG'S SHARE, ASKED OF THE FOG ITSELF (core/renderer.js, systems/smokeair.js): its chunk is run on black. What it
     adds is the haze, and the smoke, told that this is a stain, pulls toward one. */
  function fogPart() {
    const f = String(THREE.ShaderChunk.fog_fragment || "");
    if (f.indexOf("cbzFogF") < 0) return "#ifdef USE_FOG\n  { float ff = smoothstep( fogNear, fogFar, vFogDepth ); thru = 1.0 - ff; mist = linearToOutputTexel( vec4( fogColor, 1.0 ) ).rgb * ff; }\n#endif";
    return "#ifdef USE_FOG\n  gl_FragColor = vec4( 0.0 );\n  #include <fog_fragment>\n  mist = cbzFogCol * cbzFogF; thru = ( 1.0 - cbzFogF );\n" +
      "  { float sm = clamp( ( 1.0 - gl_FragColor.g ) / max( 1.0 - mist.g, 0.02 ), 0.0, 1.0 ); if ( sm < 0.985 ) t1 = mix( t0, t1, sm ); }\n#endif";
  }

  /* ================================================================ THE POOL */
  let mesh = null, geo = null, buf = null, A = null, U = null, failed = false;
  let now = 1, sandW = 0, snowW = 0, lastAt = -1e9, lastSand = 0, lastSnow = 0;
  const head = [0, 0, 0], owner = new Int16Array(CAP).fill(-1);
  // what is sent to the card this frame: slots, kept in records of our own (three empties the list, it does not keep them)
  const SEND = []; for (let i = 0; i < 25; i++) SEND.push({ start: 0, count: STRIDE });
  function build() {
    if (mesh || failed) return !!mesh;
    if (!THREE || !THREE.InstancedInterleavedBuffer || !THREE.DataArrayTexture || !CBZ.scene) { failed = true; return false; }
    while (made < LAYERS) layer(made++);
    const tex = new THREE.DataArrayTexture(DATA, TW, TH, LAYERS);
    tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = PHONE ? 2 : 4; tex.name = "ground marks"; tex.needsUpdate = true;
    geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    A = new Float32Array(CAP * STRIDE); for (let i = 0; i < CAP; i++) A[i * STRIDE + 14] = 1e9;
    buf = new THREE.InstancedInterleavedBuffer(A, STRIDE, 1); buf.setUsage(THREE.DynamicDrawUsage);
    ["iA", "iB", "iC", "iD"].forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
    geo.instanceCount = CAP; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const fog = fogPart(), ownFog = fog.indexOf("cbzFogF") >= 0;
    const mat = new THREE.ShaderMaterial({
      name: "ground marks", lights: true, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // (the push is in the vertex shader, and small. The factor counts a pixel's depth, which on flat ground sixty metres off is metres: it is
      //  only what beats the ski run's own -2, or a trail is seen through whoever stands in front of it)
      polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -8,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      defines: ownFog ? { CBZ_STAIN: 1 } : {},
      uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]), {
        uRelief: { value: tex }, uClock: { value: new THREE.Vector4(1, 0, 0, 0) }, uHead: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2(0.94, 0.342) }, uPer: { value: PER },
        uShift: CBZ.worldShift || { value: new THREE.Vector3() },
      }),
      vertexShader: VERT.replace("//HOLE", String(THREE.ShaderChunk.fog_vertex || "").indexOf("vCbzGW") >= 0 ? "#if defined( CBZ_MASK_ACTIVE ) && defined( USE_FOG )\n  vCbzGW = transformed;\n#endif" : ""),
      fragmentShader: FRAG.replace("//FOG", fog),
    });
    if (String(THREE.ShaderChunk.fog_vertex || "").indexOf("vCbzGW") >= 0) mat.vertexShader = mat.vertexShader.replace("#if defined( CBZ_MASK_ACTIVE ) && defined( USE_FOG )", "#if defined( USE_FOG )");
    if (CBZ.groundMaskAttach) CBZ.groundMaskAttach(mat);                 // (a hole in the street takes the marks on it too)
    mat._shared = true; U = mat.uniforms;
    mesh = new THREE.Mesh(geo, mat); mesh.name = "ground marks"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2; mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.userData.dynamic = mesh.userData.noBatch = true; mesh.raycast = function () {}; mesh.visible = false; CBZ.scene.add(mesh);
    return true;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "ground-marks", order: 8, upload: true,
    ready: function () { return !failed && made >= LAYERS && !!CBZ.game && CBZ.game.mode === "city"; },
    make: function () { return build() ? [mesh] : []; } });

  function send(i) {
    const R = buf.updateRanges, n = R.length, s = i * STRIDE;
    for (let k = 0; k < n; k++) if (R[k].start === s && R[k].count === STRIDE) { buf.needsUpdate = true; return; }
    if (n >= 24) { R.length = 1; SEND[24].start = 0; SEND[24].count = CAP * STRIDE; R[0] = SEND[24]; }
    else if (!(n === 1 && R[0].count > STRIDE)) { const q = SEND[n]; q.start = s; q.count = STRIDE; R[n] = q; }
    buf.needsUpdate = true;
  }
  const q8 = (d) => min(255, Math.round(Math.sqrt(max(0, d) * 2) * 255));
  const edge = (hw, lean, mir) => (floor(min(3, hw) * 1e4) + min(.985, max(.005, (lean + 1.01) / 2.02))) * mir;
  function take(who) { const r = who === 0 ? 0 : who === 2 ? 2 : 1, i = BASE[r] + head[r]; head[r] = (head[r] + 1) % RING[r]; owner[i] = -1; return i; }
  /* THE DUNES' LONG SHADOW is in the ground's own light and in no shadow map, so a mark has to know of it: how high the sand stands to the
     east and to the west of it. Asked once every four metres and kept: whoever walks on asks twenty heights for five steps. */
  const HK = new Int32Array(256).fill(-1), HV = new Int16Array(256), AWAY = [10, 20, 35, 55, 80, 115, 165, 235, 330], FIELD = { big: 0, small: 0 };
  function dunesRound(x, z) {
    const D = CBZ.dunes; if (!D || !D.field) return 0;
    const i = floor(x / 4), j = floor(z / 4), k = (i & 32767) << 15 | j & 32767, q = (i * 7 + j * 19) & 255; if (HK[q] === k) return HV[q];
    const X = i * 4 + 2, Z = j * 4 + 2; let e = 0, w = 0; HK[q] = k; D.field(X, Z, FIELD);
    if (FIELD.big > .02 || FIELD.small > .02) { const y = H(X, Z); for (let n = 0; n < 9; n++) { const d = AWAY[n]; e = max(e, (H(X + d, Z) - y) / d); w = max(w, (H(X - d, Z) - y) / d); } }
    return HV[q] = Math.round(min(1, e) * 31) * 32 + Math.round(min(1, w) * 31);
  }
  function stamp(i, lay, cls, d0, d1, u0, back) {
    const o = i * STRIDE; A[o + 12] = lay + cls * 32 + q8(d0) * 256 + q8(d1) * 65536; A[o + 13] = u0 + (cls === SAND ? dunesRound(A[o + 4], A[o + 6]) * 32 : 0); A[o + 14] = now - (back || 0);
    A[o + 15] = cls === SNOW || cls === LYING ? snowW : sandW;
    lastAt = now; lastSand = sandW; lastSnow = snowW; mesh.visible = true; send(i);
  }

  /* BY THE SEA the next wave that runs so far up the sand leaves a shallow trace of a mark, and the one after that nothing
     (world/water_shore.js shoreWashIn). The last hundred and more of them wait here for theirs. */
  const TIDE = 160, tideI = new Int32Array(TIDE).fill(-1), tideB = new Float32Array(TIDE), tideT = new Float32Array(TIDE), tideN = new Uint8Array(TIDE); let tideH = 0;
  function tide(i) {
    const o = i * STRIDE, d = CBZ.shoreWashIn ? CBZ.shoreWashIn((A[o] + A[o + 4]) / 2, (A[o + 2] + A[o + 6]) / 2) : Infinity; if (!(d < 60)) return;
    tideI[tideH] = i; tideB[tideH] = A[o + 14]; tideT[tideH] = now + d; tideN[tideH] = 0; tideH = (tideH + 1) % TIDE;
  }
  function wash() {
    for (let k = 0; k < TIDE; k++) {
      const i = tideI[k]; if (i < 0 || now < tideT[k]) continue; const o = i * STRIDE;
      if (A[o + 14] !== tideB[k]) { tideI[k] = -1; continue; }                 // (written over since)
      A[o + 15] -= tideN[k] ? 9 : 1.3; send(i); if (tideN[k]++) { tideI[k] = -1; continue; }
      tideT[k] = now + 1.5 + min(60, CBZ.shoreWashIn((A[o] + A[o + 4]) / 2, (A[o + 2] + A[o + 6]) / 2));
    }
  }

  /* ================================================================ WHERE IT LIES
     The ground's height is the one a decal lies on (city/world.js
     groundDecalY: the drawn street, the drawn land). Whoever stands more than a
     hand over it stands on something built, and leaves nothing. */
  const LIFT = 0.012;
  let groundFn = null, groundOf = null;
  function H(x, z) {
    const a = CBZ.city && CBZ.city.arena; if (a !== groundOf || !groundFn) { groundOf = a; groundFn = a && a.groundDecalY || CBZ.floorAt || null; }
    const y = groundFn ? +groundFn(x, z) : 0; return y === y ? y : 0;
  }
  function on() {
    const g = CBZ.game; if (failed || g && g.mode && g.mode !== "city") return false;
    const s = CBZ.worldShift && CBZ.worldShift.value; if (s && (s.x || s.y || s.z)) return false;      // (inside the jail: floors)
    return !!mesh || !!(CBZ.CONFIG && CBZ.CONFIG.SHADER_WARM === false) && build();      // (made by the warm set below the loading card, never by the first step)
  }
  const G = { cls: HARD, firm: 1, ok: false };
  function classOf(kind) { return kind === "sand" ? SAND : kind === "snow" || kind === "packed" || kind === "ice" ? SNOW : kind === "dirt" ? DIRT : HARD; }
  // what is under it: G.cls, G.firm. kind: what groundgrip.js says it is there; y, slope: what the caller knows of the ground; own: how high he is himself
  const kindAt = (x, z, y) => (CBZ.ground && CBZ.ground.at ? CBZ.ground.at(x, z, y) : "asphalt");
  function under(kind, x, z, y, slope, own) {
    const R = CBZ.ground; G.ok = kind !== "grass"; G.cls = classOf(kind); G.firm = 1;
    const k2 = R && R.lying ? R.lying(kind) : kind;                       // (the weather's snow on it, and none on a floor or under a canopy)
    if (k2 !== kind) { G.ok = !R.built(x, z, own); G.cls = LYING; G.firm = k2 === "packed" ? 0.8 : 0.45; return; }
    if (G.cls === SAND || G.cls === SNOW) G.firm = R && R.firm ? R.firm(kind, x, z, y, slope) : 0.6;
  }
  const wet = (x, z, y) => !!(CBZ.cityWaterAt && y <= 0.25 && CBZ.cityWaterAt(x, z));

  function print(kind, x, y, z, yaw, size, press_, who, side) {
    const lay0 = PRINTS[kind]; if (lay0 === undefined || !(size > 0) || !on()) return false;
    const c = CBZ.camera && CBZ.camera.position; if (c && who !== 0) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > SEEN * SEEN) return false; }
    // every step is asked what it is on: the last one on the sand is the last one written. (most are on stone, and that is all that is asked of them)
    const k = kindAt(x, z, y), snowed = !!(CBZ.weather && CBZ.weather.snowCover > .1); if (!snowed && (k === "asphalt" || k === "setts" || k === "grass")) return false;
    // (earth and a trodden street keep a few millimetres: worth it under his own feet, not under a crowd's)
    if (who !== 0 && kind !== "hoof" && kind !== "cloven" && (k === "dirt" || k === "packed" || snowed && (k === "asphalt" || k === "setts"))) return false;
    const g0 = H(x, z), fx = sin(yaw), fz = cos(yaw), e = max(0.12, size * 0.5), a = H(x + fx * e, z + fz * e) - H(x - fx * e, z - fz * e), b = H(x + fz * e, z - fx * e) - H(x - fz * e, z + fx * e);
    if (abs(a) > 0.65 || abs(b) > 0.65) return false;
    const sa = a / (2 * e), sb = b / (2 * e), rise = hypot(sa, sb), slope = Math.atan(rise);
    // (a sole two fingers over the ground stands on something; on a slope its middle is not where its height was asked)
    if (y === y && (y - g0 > 0.025 + 0.3 * rise || y - g0 < -0.4)) return false;
    under(k, x, z, g0, slope, y); if (!G.ok || G.cls === HARD || wet(x, z, g0)) return false;
    let d = depthOf(kind, G.cls, G.firm); if (!(d > 0)) return false;
    const seed = hash(floor(x * 97), floor(z * 97), 41); d *= Math.pow(max(.2, press_ || 1), .7) * (.88 + .24 * seed);
    let lay = lay0, len = size, wide = W_[lay0], lean = 0;
    // (a foot goes in and comes out again: what it leaves in loose stuff is longer and wider than its sole. These people wear big shoes, too)
    if (lay0 === SHOE || lay0 === BARE) { const loose = G.cls === DIRT ? 0 : 1 - G.firm; len = size * (1.22 + .16 * loose); wide *= 1.16 + .10 * loose; }
    if (G.cls === SAND && G.firm < 0.55 && lay0 !== PAD) { lay = SCOOP; len = Math.max(len, size * (1.5 - .45 * G.firm)); wide = lay0 === SHOE || lay0 === BARE ? W_[SCOOP] : 1.35; }
    if (G.cls === SAND && slope > .4) lean = max(-1, min(1, -sb / Math.sin(slope) * 1.0)) * -1;        // (down the slope is where it piles up)
    const hl = len * L_[lay] * .5, hw = len * wide * .5, i = take(who | 0), o = i * STRIDE, w = edge(hw, lean, side < 0 ? -1 : 1), yw = yaw + (seed - .5) * .05;
    const cx = sin(yw) * hl, cz = cos(yw) * hl;
    A[o] = x - cx; A[o + 1] = g0 + LIFT - sa * hl; A[o + 2] = z - cz; A[o + 3] = w; A[o + 4] = x + cx; A[o + 5] = g0 + LIFT + sa * hl; A[o + 6] = z + cz; A[o + 7] = w;
    A[o + 8] = A[o + 9] = yw; A[o + 10] = A[o + 11] = sb; stamp(i, lay, G.cls, d, d, 0); if (G.cls === SAND) tide(i);
    // on a slip face what he pushed out runs down below him
    if (G.cls === SAND && G.firm < .32 && size > .2) {
      const dn = Math.atan2(-(sa * fx + sb * fz), -(sa * fz - sb * fx)), r = .55 + .45 * seed, dx = sin(dn), dz = cos(dn), px = x + dx * (size * .35 + r * .5), pz = z + dz * (size * .35 + r * .5), y1 = H(px, pz), ya = H(px - dx * r * .5, pz - dz * r * .5), yb = H(px + dx * r * .5, pz + dz * r * .5);
      if (abs((ya + yb) / 2 - y1) < .02) {
        const j = take(who | 0), q = j * STRIDE, hq = r * L_[TONGUE] * .5, sl = (yb - ya) / r, t = (H(px + dz * .15, pz - dx * .15) - H(px - dz * .15, pz + dx * .15)) / .3, k = edge(r * W_[TONGUE] * .5, 0, seed < .5 ? -1 : 1);
        A[q] = px - dx * hq; A[q + 1] = y1 + LIFT - sl * hq; A[q + 2] = pz - dz * hq; A[q + 3] = k; A[q + 4] = px + dx * hq; A[q + 5] = y1 + LIFT + sl * hq; A[q + 6] = pz + dz * hq; A[q + 7] = k;
        A[q + 8] = A[q + 9] = dn; A[q + 10] = A[q + 11] = t; stamp(j, TONGUE, SAND, .016, .016, 0);
      }
    }
    return true;
  }

  /* ================================================================ LINES
     A pen. Its last piece is written again every time the wheel has gone on, so
     the rut reaches to the tyre; it is closed, and the next begun at the very
     same end, where the ground turns under it, where it bends, where it widens
     or where the stuff changes. */
  const PENS = 96, OWN = 8, GEN = 1024;                    // (the first eight are the player's. A pen left lying for a minute may be taken by another: its first owner's number is dead then, and line() says null)
  function point() { return { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, hw: 0, lean: 0, d: 0, u: 0, g: 0 }; }
  const pens = []; for (let i = 0; i < PENS; i++) pens.push({ used: false, on: false, gen: 0, at: 0, id: -1, lay: 0, cls: 0, who: 1, short: false, a: point(), b: point(), kind: "", far: 0, ok: false, gc: 0, firm: 1 });
  const P = point();
  function put(p, q) { p.x = q.x; p.y = q.y; p.z = q.z; p.yaw = q.yaw; p.tilt = q.tilt; p.hw = q.hw; p.lean = q.lean; p.d = q.d; p.u = q.u; p.g = q.g; }
  const turn = (a, b) => { const d = a - b; return d - 6.283185307 * Math.round(d / 6.283185307); };
  function lay(s) {                              // the piece from s.a to s.b, on the card
    if (s.id < 0 || owner[s.id] !== s.n) { s.id = take(s.who); owner[s.id] = s.n; }
    const o = s.id * STRIDE, a = s.a, b = s.b;
    A[o] = a.x; A[o + 1] = a.y; A[o + 2] = a.z; A[o + 3] = edge(a.hw, a.lean, 1); A[o + 4] = b.x; A[o + 5] = b.y; A[o + 6] = b.z; A[o + 7] = edge(b.hw, b.lean, 1);
    A[o + 8] = a.yaw; A[o + 9] = a.yaw + turn(b.yaw, a.yaw); A[o + 10] = a.tilt; A[o + 11] = b.tilt; stamp(s.id, s.lay, s.cls, a.d, b.d, a.u, 1);
  }
  pens.forEach((s, i) => { s.n = i; });
  /* THE LINE STOPS HERE. What made it left the ground, or came onto a road: the groove runs out over its last 35 cm and is
     not cut off square at its full depth. */
  function end(s) {
    if (!s.on) return; s.on = false; const a = s.a, b = s.b, n = b.u - a.u;
    if (s.id >= 0 && owner[s.id] === s.n && n > .01 && b.d > 0) {
      if (n > .5) {
        const f = 1 - .35 / n, m = MID; m.x = a.x + (b.x - a.x) * f; m.y = a.y + (b.y - a.y) * f; m.z = a.z + (b.z - a.z) * f; m.yaw = a.yaw + turn(b.yaw, a.yaw) * f; m.tilt = a.tilt + (b.tilt - a.tilt) * f;
        m.hw = a.hw + (b.hw - a.hw) * f; m.lean = a.lean + (b.lean - a.lean) * f; m.d = a.d + (b.d - a.d) * f; m.u = b.u - .35; m.g = b.g; put(TAIL, b); put(b, m); lay(s); put(a, m); put(b, TAIL); s.id = -1;
      }
      b.d = 0; lay(s);
    }
    s.id = -1;
  }
  const TAIL = point(), MID = point();
  function line(slot, kind, x, y, z, yaw, width, press_, lean, who) {
    const s = pen(slot), l0 = LINES[kind]; if (!s) return null; if (l0 === undefined || !(width > 0) || !on()) return false; s.at = now;
    const dx = x - s.b.x, dz = z - s.b.z, mv = s.on ? hypot(dx, dz) : 0;
    if (s.on && kind === s.kind && mv < (who === 0 ? 0.03 : 0.2)) return true;
    if (who !== 0) { const c = CBZ.camera && CBZ.camera.position; if (c) { const a = x - c.x, b = z - c.z; if (a * a + b * b > 14400) { end(s); return false; } } }
    const g0 = H(x, z), hard = l0 === RUBBER || l0 === SCRATCH;
    if (y === y && (y - g0 > 0.40 || y - g0 < -0.5) && !hard) { end(s); return false; }
    // (rubber is also laid on a bridge, on a deck: there the ground is what carries him)
    let up = g0; if (hard && y === y && abs(y - g0) > 0.10) { const t = CBZ.groundAt ? +CBZ.groundAt(x, z, y + .55) : NaN; if (t === t && t > g0 + .004) up = t; if (y - up > .40) { end(s); return false; } }
    const look = !s.on || kind !== s.kind || (s.far += mv) > (who === 0 ? .35 : .9); if (look) s.far = 0;                   // (what it is, how it leans, how firm it is: every 35 cm of his own, every step of another's)
    const e = max(.12, width * .5), fx = sin(yaw), fz = cos(yaw), over = up - g0, tl = !look ? s.b.tilt : over > .05 ? 0 : (H(x + fz * e, z - fx * e) - H(x - fz * e, z + fx * e)) / (2 * e);
    if (abs(tl) > 1.6 || wet(x, z, g0)) { end(s); return false; }
    const run = mv > .02 ? (g0 - s.b.g) / mv : 0, slope = Math.atan(hypot(tl, max(-1, min(1, run))));
    if (look) { under(kindAt(x, z, y), x, z, g0, slope, y); s.ok = G.ok; s.gc = G.cls; s.firm = G.firm; } else { G.ok = s.ok; G.cls = s.gc; G.firm = s.firm; }
    let d = 0, L = l0;
    if (hard) { if (L === RUBBER && G.cls !== HARD && G.cls !== DIRT) { end(s); return false; } d = L === RUBBER ? .02 * min(1, press_ || 1) : .003; }
    else {
      if (!G.ok || G.cls === HARD) { end(s); return false; }
      d = depthOf(kind, G.cls, G.firm) * Math.pow(max(.1, press_ || 1), .7);
      if (G.cls === SNOW && G.firm >= .97 && l0 === BOARD) { L = SCRATCH; d = .002; }
      if (!(d > 0)) { end(s); return false; }
      if (l0 === TREAD && G.cls === SAND && G.firm < .7) L = RUT;
    }
    P.x = x; P.y = up + LIFT; P.z = z; P.yaw = yaw; P.tilt = tl; P.hw = width * W_[L] * .5; P.lean = lean || 0; P.d = d; P.g = up; P.u = 0;
    const w = who === 0 ? 0 : who === 2 ? 2 : 1;
    if (!s.on || s.kind !== kind || mv > 4 || abs(up - s.b.g) > .65 + mv * .9 || s.who !== w || abs(turn(yaw, s.b.yaw)) > 1.2) {
      end(s); s.on = true; s.kind = kind; s.who = w; s.lay = L; s.cls = G.cls; s.id = -1; s.short = true; P.d = 0; put(s.a, P); put(s.b, P); return true;
    }
    P.u = s.b.u + mv; const a = s.a, b = s.b;
    // may the piece grow to here, or is it closed where the pen was
    let cut = L !== s.lay || G.cls !== s.cls || s.short && b.u - a.u > .22;
    if (!cut && b.u > a.u) {
      const n = P.u - a.u, wide = abs(P.hw - a.hw), k = n > .5 && look ? H((a.x + x) / 2, (a.z + z) / 2) + over : 0;
      cut = n > (hard ? 3 : 4.5) || abs(turn(yaw, a.yaw)) > .10 || wide > .3 * a.hw || abs(P.tilt - a.tilt) > .25 || abs(P.lean - a.lean) > .4 || n > .5 && look && abs(k + LIFT - (a.y + P.y) / 2) > .006;
    }
    if (cut) { if (s.id >= 0 && s.cls === SAND) tide(s.id); if (b.u > a.u) { put(a, b); s.short = false; } s.id = -1; s.lay = L; s.cls = G.cls; const per = PER[L]; const u = a.u % (per * 4); P.u -= a.u - u; a.u = u; }
    put(b, P); lay(s); return true;
  }
  function pen(k) { const s = k >= 0 ? pens[k % PENS] : null; return s && s.used && s.gen === floor(k / PENS) ? s : null; }
  function slot(who) {
    // (the player: any that is free, else whichever was used longest ago)
    let b = -1, t = who === 0 ? 1e9 : now - 60; for (let i = who === 0 ? 0 : OWN; i < PENS; i++) { const s = pens[i]; if (!s.used) { b = i; break; } if (s.at < t) { t = s.at; b = i; } }
    if (b < 0) return -1; const s = pens[b]; end(s); s.gen = (s.gen + 1) % GEN; s.used = true; s.id = -1; s.at = now; return s.gen * PENS + b;
  }
  function lift(k) { const s = pen(k); if (s) end(s); }
  function free(k) { const s = pen(k); if (s) { end(s); s.used = false; } }

  /* ================================================================ THE CLOCKS */
  // under six metres a second sand lies still; at nine a print has a quarter of an hour, at fourteen four minutes
  const blow = (v) => (v <= 6 ? 0 : v < 9 ? (v - 6) / 3 / 900 : v < 14 ? 1 / 900 + (v - 9) / 5 * (1 / 240 - 1 / 900) : 1 / 240);
  function tick(dt) {
    // (the relief, a shape a frame from the first one on. Asked for by the warm set it came one every thirty frames, and nobody left a print for his first ten seconds)
    if (made < LAYERS && !failed && CBZ.game && CBZ.game.mode === "city") layer(made++);
    if (!(dt > 0)) return; now += dt; if (!mesh) return;
    const g = CBZ.game, w = CBZ.weatherWind ? CBZ.weatherWind() : null, W = CBZ.weather, v = w ? +w.speed || 0 : 0, fall = W ? +W.intensity || 0 : 0, sn = W ? +W.snow || 0 : 0, k = blow(v);
    sandW += dt * (k + fall * (1 - sn) / 360); snowW += dt * (k + fall * sn / 480);
    if (w) { const l = hypot(w.x, w.z); if (l > .01) U.uWind.value.set(-w.x / l, -w.z / l); }                     // (toward where it comes from)
    wash(); U.uClock.value.set(now, sandW, snowW, W ? +W.snowCover || 0 : 0); U.uHead.value.set(head[0], head[1], head[2]);
    const s = CBZ.worldShift && CBZ.worldShift.value;
    mesh.visible = (!g || g.mode === "city") && lastAt > -1e8 && !(s && s.y) && (sandW - lastSand < 9 || snowW - lastSnow < 9);
  }
  if (CBZ.onAlways) CBZ.onAlways(49.97, tick);
  function reset() {
    for (const s of pens) { s.on = false; s.id = -1; } head[0] = head[1] = head[2] = 0; owner.fill(-1); HK.fill(-1); tideI.fill(-1); lastAt = -1e9;
    if (!A) return; for (let i = 0; i < CAP; i++) A[i * STRIDE + 14] = 1e9; buf.updateRanges.length = 0; buf.needsUpdate = true; mesh.visible = false;
  }
  function audit() {
    let live = 0; if (A) for (let i = 0; i < CAP; i++) if (A[i * STRIDE + 14] <= now) live++;
    return { live: live, draws: mesh && mesh.visible ? 1 : 0, bytes: { buffer: CAP * STRIDE * 4, texture: Math.round(DATA.length * 4 / 3) }, pens: pens.reduce((n, s) => n + (s.used ? 1 : 0), 0) };
  }
  CBZ.marks = { print, line, slot, lift, free, reset, audit };
})();

/* ============================================================
   warlord/desert.js — THE ISLAND.

   Fourteen kilometres of desert with sea all the way round it, and the
   whole thing is ONE PURE FUNCTION. `heightAt(x,z)` answers for any point
   on the planet without a raycast, without a texture read, without caring
   what was built first. The mesh you can see is built by EVALUATING that
   function; nothing ever reads the mesh back. That is world/desertcity.js's
   doctrine and it is not stylistic — it is what lets the camera, the men,
   forty roaming warbands, the AI and a battle floor 300 m away all agree
   about where the ground is in the same frame, and it is why the campaign
   can ask about a spot the mesh does not even have a vertex for.

   WHAT MAKES IT READ AS A DESERT ISLAND FROM 60 M UP. Not one noise octave
   with a name on it. Six terrain LAWS, each answering a different question
   about what the ground DOES, selected by a province field so they come in
   patches you can navigate by:

     ERG     rolling transverse dunes, asymmetric (long windward ramp, short
             steep slip face — that is what a real dune looks like from the
             air). Amplitude AND wavelength are their own fields, so one erg
             is 8 m ripples at 90 m spacing and the next is 38 m mountains
             at 300 m. A single amplitude is why most procedural deserts
             read as corduroy.
     ROCK    mesas and buttes: FLAT tops at terraced heights, steep sides.
             The top height is a quantised field, not the smooth floor
             field, which is the whole trick — a mesa top must not inherit
             the undulation of the ground it stands on or it is a hill.
     SALT    a cracked pan. Dead flat and dead low, and that is the point:
             it is the one place on the island with no cover at all.
     GRAVEL  the boring ground. Every desert needs somewhere that is just
             ground, or the interesting parts have nothing to be next to.
     WADI    a canyon system CUT below whatever it crosses — applied on top
             of the province laws, not selected by them, because a wadi runs
             through an erg and out across a gravel plain.
     SHORE   a real beach: the land ramps to the waterline over ~150 m and
             the seabed falls away on a sand shelf. A cliff into a blue
             plane is the cheap version and it never reads as an island.

   OASES ARE THE MAP. A desert with no landmarks cannot be navigated, and a
   campaign you cannot navigate is a campaign where every ride is the same
   ride. Each oasis is a genuine bowl dug into the terrain with water in the
   bottom and palms round it — published as `W.desert.oases[]` so the
   campaign can point bands at them and draw them on the map.

   THE MESH IS A GEOMETRY CLIPMAP, nine levels, recentred on the camera, one
   draw each. Each level is the same 80x80 grid at twice the cell size of the
   one inside it (2.5 m … 640 m), snapped to its own cell so vertices land on
   a fixed lattice and cannot swim as you ride. All but the finest have their
   middle cut out, with an OVERLAP, never a gap, because the levels snap to
   different lattices; the coarser one lies a little lower there. A level
   scrolls: moving on by a cell costs one row of heights.

   WHY NOT systems/chunks.js OR core/farcull.js. Both were read first, as
   the house rules demand. chunks.js is a 16 m registry for PLAYER-PLACED
   pieces with a stubbed batcher — it has no notion of a heightfield or of
   LOD, and bending it into one would be a second system inside it.
   farcull.js hides top-level city GROUPS past a radius; a clipmap has no
   groups to hide because there is exactly one mesh per level and it is
   always on screen. Neither fits. The far island stays visible as
   silhouette because the last level reaches 25 km from the camera, which is
   further than the island is wide.

   PUBLISHED SURFACE
     W.desert.heightAt(x,z)        the ground, anywhere, analytic
     W.desert.biomeAt(x,z)         "dune|salt|rock|wadi|gravel|oasis|shore|sea"
     W.desert.onLand(x,z)          walkable, not sea
     W.desert.landPoint(rnd,opts)  a random walkable spot
     W.desert.oases[]              {x,z,r,floorY,waterY,name}
     W.desert.RADIUS BOUNDS SEA_Y
     W.desert.build(opts) dispose() show() hide()
     W.desert.mapTexture(size)     a painted canvas of the real island
     W.desert.battlefieldAt(x,z,r) a battle-sized patch: ground, relief, cover
     W.desert.slopeAt(x,z)         metres per metre, for "can he walk here"

   Flags (repo doctrine — every behaviour switch has a revert param):
     ?terrain=plain   one dune octave, no provinces, no wadis, no mesas
                      (the honest one-flag "before" for the A/B tool)
     ?palms=off       no oasis palms (there is no other dressing)
     ?lod=flat        the coarsest level only — silhouette, no detail
============================================================ */
(function () {
  "use strict";
  const G = (typeof window !== "undefined" ? window : globalThis);
  const CBZ = (G.CBZ = G.CBZ || {});
  const W = (CBZ.warlord = CBZ.warlord || {});
  const THREE = G.THREE;

  const QP = (function () {
    try { return new URLSearchParams(G.location ? G.location.search : ""); }
    catch (e) { return { get: function () { return null; } }; }
  })();
  const FLAG_PLAIN = QP.get("terrain") === "plain";
  // the only dressing left on this island is the oasis palms — see NO SCATTER
  const FLAG_NOPALMS = QP.get("palms") === "off" || QP.get("scatter") === "off";
  const FLAG_FLATLOD = QP.get("lod") === "flat";

  /* ============================================================ THE SHAPE */
  const RADIUS = 6700;          // nominal land radius; the coast warps ±1000
  const BOUNDS = 8300;          // nothing exists past this
  const SEA_Y = 0;              // sea level is zero. Everything else is signed off it.
  const TAU = Math.PI * 2;

  /* ============================================================ NOISE
     THE TERRAIN HASH IS NOT W.hash01, and that is deliberate. hash01 takes
     WORLD coordinates and pre-scales them by 8 with a Math.round, which is
     exactly right for "the same rock is always here" and pure overhead on a
     lattice index that is already an integer. heightAt runs this ~50 times
     per call and a clipmap rebuild is 4 225 calls, so this is the hot path
     in the file: two imuls, no rounding, no branch. W.hash01 is the ORDER-
     INDEPENDENT one, used by anything keyed off world metres that must not
     move when a chunk reloads — the oasis placement and battlefieldAt's
     cover. */
  function h2(ix, iz, salt) {
    let n = (Math.imul(ix | 0, 73856093) ^ Math.imul(iz | 0, 19349663) ^ Math.imul(salt | 0, 83492791)) | 0;
    n = Math.imul(n ^ (n >>> 13), 0x85ebca6b);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }
  // smooth-interpolated value noise on a `cell`-metre lattice
  function vn(x, z, cell, salt) {
    const gx = x / cell, gz = z / cell;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    let fx = gx - ix, fz = gz - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = h2(ix, iz, salt), b = h2(ix + 1, iz, salt);
    const c = h2(ix, iz + 1, salt), d = h2(ix + 1, iz + 1, salt);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fz;
  }
  function sm(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }
  function smr(v, a, b) { return sm((v - a) / (b - a)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* SEED. The whole island is a function of this integer, so two players on
     the same seed ride the same sand. build() sets it; anything that asks
     for a height before build() gets the default island rather than a
     crash, which is what keeps the shell's CBZ.floorAt honest at boot. */
  let SEED = 1337;
  let SALT = 0;                 // every noise salt is offset by this
  function S(n) { return (n + SALT) | 0; }

  /* ============================================================ THE COAST
     A circle is not a coastline. Two octaves of warp — one at 2.3 km for
     bays and peninsulas, one at 760 m for the notches inside them — turn
     the radius into something you can recognise a stretch of. Returns
     METRES INLAND (positive) or offshore (negative), which is the number
     every other law in this file wants. */
  function coastAt(x, z) {
    const r = Math.sqrt(x * x + z * z);
    const w = (vn(x, z, 2300, S(401)) - 0.5) * 1560 + (vn(x, z, 760, S(409)) - 0.5) * 540;
    return (RADIUS + w) - r;
  }

  /* ============================================================ PROVINCES
     WHICH LAW OWNS THIS GROUND. Four scores from four long-wavelength
     fields; highest wins, and near a tie the two blend so provinces have
     transition ground instead of a seam. The means are tuned (and read back
     off mapTexture, which is why that function exists as much as for the
     HUD) so the island is roughly 40% erg, 22% gravel, 20% rock, 18% pan —
     dune dominant, because it is a desert, and the rest common enough that
     a ride of two kilometres crosses at least two of them.

     `inland` biases the salt pan: a pan is an endorheic basin and one
     lapping at the sea is a lagoon, which this island does not have. */
  const BLEND = 0.17;
  const _pv = { dune: 0, rock: 0, salt: 0, gravel: 0, top: "dune", w: [0, 0, 0, 0] };
  function provinceAt(x, z, coast) {
    const inland = smr(coast, 900, 3000);
    /* WAVELENGTH IS THE WHOLE ARGUMENT HERE. The first draft used 2.5-4.2 km
       fields, which sounds like "big provinces" and is actually four lattice
       cells across a 13 km island: the biome mix stopped being a design and
       became a per-seed lottery, and the headless audit caught it — seed 1337
       came out 0.6% salt pan. At 1.8-2.6 km the island is 5-9 cells wide in
       every field, so every seed gets all four provinces and a two-kilometre
       ride crosses at least two of them.

       ONE SHARED WARP, not four. Straight value-noise borders are smooth
       blobs; displacing the sample point breaks all four borders at once for
       eight hash lookups instead of thirty-two. */
    const wx = x + (vn(x, z, 620, S(601)) - 0.5) * 460;
    const wz = z + (vn(x, z, 590, S(607)) - 0.5) * 460;
    const d = 0.57 + 1.90 * (vn(wx, wz, 2400, S(611)) - 0.5);
    const k = 0.18 + 2.40 * (vn(wx, wz, 1800, S(617)) - 0.5);
    const s = -0.30 + 2.20 * (vn(wx, wz, 2600, S(619)) - 0.5) + 0.40 * inland;
    const g = 0.26 + 1.80 * (vn(wx, wz, 2100, S(623)) - 0.5);
    _pv.dune = d; _pv.rock = k; _pv.salt = s; _pv.gravel = g;
    let m = d; _pv.top = "dune";
    if (k > m) { m = k; _pv.top = "rock"; }
    if (s > m) { m = s; _pv.top = "salt"; }
    if (g > m) { m = g; _pv.top = "gravel"; }
    // weight falls off softly over BLEND below the winner (no crease where it begins), then normalised
    const wd = sm(1 - (m - d) / BLEND), wk = sm(1 - (m - k) / BLEND), ws = sm(1 - (m - s) / BLEND), wg = sm(1 - (m - g) / BLEND);
    const t = wd + wk + ws + wg;
    _pv.w[0] = wd / t; _pv.w[1] = wk / t; _pv.w[2] = ws / t; _pv.w[3] = wg / t;
    return _pv;
  }

  /* ============================================================ THE LAWS */

  // the same noise with its slope: [value, d/dx, d/dz]
  const _vd = [0, 0, 0];
  function vnd(x, z, cell, salt) {
    const gx = x / cell, gz = z / cell, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
    const fx = u * u * (3 - 2 * u), fz = v * v * (3 - 2 * v);
    const a = h2(ix, iz, salt), b = h2(ix + 1, iz, salt), c = h2(ix, iz + 1, salt), d = h2(ix + 1, iz + 1, salt);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    _vd[0] = ab + (cd - ab) * fz;
    _vd[1] = ((b - a) + ((d - c) - (b - a)) * fz) * 6 * u * (1 - u) / cell;
    _vd[2] = (cd - ab) * 6 * v * (1 - v) / cell;
    return _vd;
  }

  /* ERG. Ridges 130 to 390 m apart, on a wind that turns slowly across the
     island. A ridge is a long back the wind packs, growing steeper and then
     easing toward the brink, and past the brink a slip face as steep as dry
     sand can lie, so its width is whatever the height asks. The spacing is
     read off the phase's own slope, because the turning wind and the bends of
     the crest squeeze and stretch it. The crests wind and die out along their
     length, and smaller dunes, thirty-odd metres apart, cross the backs
     aslant. `brink` is how many metres of a crest a coarse mesh has to have
     rounded off, so a far ring does not saw through it. */
  const REPOSE = 0.62, CREST = 0.68, BRINK = 2;
  let brink = BRINK;
  // one ridge: its height at phase u, where the phase turns g times a metre; _lee is how far down the slip face
  let _lee = 0;
  function ridge(u, g, amp) {
    let h = amp * g / 0.215; h *= h;
    const H = amp / Math.sqrt(Math.sqrt(1 + h * h));                 // no taller than its spacing carries
    const lee = H * g / REPOSE;
    let r = u - CREST - lee; r -= Math.floor(r);                     // 0 at the foot of the back, 1 at the foot of the slip face
    const a = r / (1 - lee), b = (1 - r) / lee, back = a * a * (2.2 - 1.2 * a), face = 0.5 * (b + Math.sqrt(b * b + 0.012)) - 0.0548;
    const k = Math.min(0.5, 0.75 * brink / H), m = Math.max(0, k - Math.abs(back - face)) / k;
    _lee = b < 1 ? 1 : a * a * a * a;
    return H * (Math.min(back, face) - m * m * k * 0.25);
  }
  function ergAt(x, z) {
    const amp = (10 + 42 * vn(x, z, 2600, S(701))) * (0.25 + 1.15 * vn(x, z, 280, S(727)));
    vnd(x, z, 3100, S(709));
    const wave = 130 + 260 * _vd[0], wx = 260 * _vd[1], wz = 260 * _vd[2];
    vnd(x, z, 4200, S(713));
    const ang = (_vd[0] - 0.5) * 1.7 + 0.7, ax = 1.7 * _vd[1], az = 1.7 * _vd[2];
    vnd(x, z, 430, S(719));
    const m0 = _vd[0], mx = _vd[1], mz = _vd[2];
    vnd(x, z, 150, S(721));
    const c = Math.cos(ang), n = Math.sin(ang), p = x * c + z * n, q = z * c - x * n, iw = 1 / wave;
    const u = p * iw + (m0 - 0.5) * 0.95 + (_vd[0] - 0.5) * 0.42;
    const gx = (c + q * ax) * iw - p * wx * iw * iw + 0.95 * mx + 0.42 * _vd[1], gz = (n + q * az) * iw - p * wz * iw * iw + 0.95 * mz + 0.42 * _vd[2];
    let y = ridge(u, Math.max(0.0018, Math.hypot(gx, gz)), amp);
    if (brink < 14) {
      // (across the ridge's own back, thirty degrees off it, and none on its slip face)
      const free = (1 - _lee) * (brink < 5 ? 1 : (14 - brink) / 9), s = ang + 0.55, c2 = Math.cos(s), n2 = Math.sin(s);
      if (free > 0.02) {
        vnd(x, z, 61, S(733));
        const v = (x * c2 + z * n2) / 34 + (_vd[0] - 0.5) * 0.9, hx = c2 / 34 + 0.9 * _vd[1], hz = n2 / 34 + 0.9 * _vd[2];
        y += ridge(v, Math.max(0.012, Math.hypot(hx, hz)), 2.7 * smr(vn(x, z, 120, S(739)), 0.3, 0.85)) * free;
      }
    }
    return 3.5 + y + (vn(x, z, 1500, S(731)) - 0.5) * 15;
  }

  /* ROCK. mask is a NARROW smoothstep band (0.500→0.585) which is what
     makes the sides steep; widen it and you get hills. The plateau height
     is a THREE-STEP QUANTISED field, so tops are flat tables at 30/50/70 m
     and neighbouring mesas stand at honestly different heights. */
  function rockAt(x, z) {
    /* THE WALL IS 70 m OF TALUS, NOT A CLIFF, and the mesa-field pair is why.
       A 0.500-0.585 band on a 700 m lattice puts the whole rise inside about
       30 m of ground — narrower than the second LOD ring's 20 m cell and
       under one cell at the third — so the grid caught the wall on some
       vertices and missed it on others and every mesa flank photographed
       with a hard triangular sawtooth cut into it. Widening the band to
       0.470-0.620 spreads the rise over ~70 m: still 35-40°, still reads as
       stone rather than a hill, and real mesas have a talus apron anyway.
       A heightfield cannot draw a vertical cliff; pretending otherwise just
       draws the aliasing instead. */
    const mask = smr(vn(x, z, 700, S(801)), 0.470, 0.620);
    // three levels of tableland, a scree slope from one to the next
    const tv = vn(x, z, 1900, S(809)) * 2.999, tier = Math.floor(tv);
    const top = 30 + (tier + (tier < 2 ? smr(tv - tier, 0.88, 1.0) : 0)) * 20;
    const floor = 5 + (vn(x, z, 900, S(813)) - 0.5) * 9;
    // buttes: a second, much tighter mask standing on the plateau
    const butte = smr(vn(x, z, 300, S(811)), 0.618, 0.702) * 20 * mask;
    return lerp(floor, top, mask) + butte + (vn(x, z, 140, S(817)) - 0.5) * 1.6 * (1 - mask);
  }

  /* SALT. Two centimetres of relief on purpose. The pan's whole gameplay
     job is being the one surface with nowhere to hide, and any relief at
     all gives cover. The cracks are painted, not modelled. */
  function saltAt(x, z) {
    return 1.7 + (vn(x, z, 620, S(903)) - 0.5) * 1.5 + (vn(x, z, 90, S(901)) - 0.5) * 0.5;
  }

  /* GRAVEL. Ground. Long shallow swells you can see over. */
  function gravelAt(x, z) {
    return 6 + (vn(x, z, 1150, S(951)) - 0.5) * 12 + (vn(x, z, 240, S(953)) - 0.5) * 2.6;
  }

  /* WADI. Applied over everything, because a dry riverbed does not respect
     province borders — it cuts an erg, a gravel plain and the shoulder of a
     mesa on its way to the sea. Two scales: a trunk channel ~26 m deep and
     tributaries ~11 m. The channel line is the iso-contour of a noise field
     (|n - 0.5| small), which meanders like a wash and costs two lookups. */
  function wadiAt(x, z) {
    let cut = 0;
    // (a noise's contours run along its lattice: a riverbed does not)
    const dx = (vn(x, z, 390, S(1013)) - 0.5) * 210, dz = (vn(x, z, 410, S(1019)) - 0.5) * 210;
    x += dx; z += dz;
    const a = Math.abs(vn(x, z, 1700, S(1001)) - 0.5);
    if (a < 0.042) { const k = 1 - a / 0.042; cut += k * k * (3 - 2 * k) * 27; }
    const b = Math.abs(vn(x, z, 620, S(1009)) - 0.5);
    if (b < 0.024) { const k = 1 - b / 0.024; cut += k * k * (3 - 2 * k) * 12; }
    return cut;
  }

  /* ============================================================ OASES
     Placed by rejection sampling against the terrain WITHOUT the oasis
     term, which is why they live behind their own init and why heightAt
     calls ensureInit() first. The floor is dug 11 m below the local ground
     and the site is rejected unless that leaves the water surface safely
     above sea level — an oasis pond below y=0 would be flooded by the one
     global sea plane, and there is only one sea plane on purpose. */
  const OASIS_NAMES = ["AIN ZAHRA", "THE GREEN WELL", "SIDI FARKH", "TWO PALMS",
                       "KHOR AMANI", "THE LAST WATER", "BIR TAMAN", "WHITE SPRING"];
  let oases = [];
  let inited = false;

  function baseHeight(x, z) {          // everything except the oasis bowls
    const coast = coastAt(x, z);
    if (coast <= 0) return seabed(-coast);
    let y;
    if (FLAG_PLAIN) {
      y = 4 + (vn(x, z, 240, S(701)) - 0.5) * 26;   // the "before": one octave, nothing else
    } else {
      const P = provinceAt(x, z, coast);
      y = 0;
      if (P.w[0] > 0.001) y += P.w[0] * ergAt(x, z);
      if (P.w[1] > 0.001) y += P.w[1] * rockAt(x, z);
      if (P.w[2] > 0.001) y += P.w[2] * saltAt(x, z);
      if (P.w[3] > 0.001) y += P.w[3] * gravelAt(x, z);
      const cut = wadiAt(x, z);
      if (cut > 0) y = Math.max(2.4, y - cut);
    }
    /* THE BEACH. Below 150 m inland the shore profile takes over and the
       land walks down to the waterline at about 1:20. The first draft
       blended over 40 m and every coast on the island was a 20 m cliff
       into blue — from the air it read as a cut-out, not an island. */
    const t = sm(coast / 150);
    return lerp(coast * 0.05, Math.max(2.0, y), t);
  }
  /* THE SHELF DROPS FAST, and that is a depth-buffer decision as much as a
     geographical one. The first draft ran the bottom out at 1:22 for 300 m
     and then down to -70 over another 900 m, which is what a real sandy
     shelf does — and at 6 km, with near=2 and far=16000, the z-buffer cannot
     separate a -13 m bottom from a 0 m sea surface. The far water rendered
     as a COMB of sand and blue stripes. 12 m of visible surf zone, then
     straight down: the beach the player walks is on the LAND side of the
     waterline and loses nothing, and by 400 m out the bottom is 60 m under
     the plane and nothing fights. */
  function seabed(d) {
    if (d < 60) return -d * 0.075;                      // the surf, where you can see the bottom
    return -4.5 - Math.min(1, (d - 60) / 340) * 74;
  }

  function ensureInit() {
    if (inited) return;
    inited = true;
    oases = [];
    const rnd = (W.rngFrom ? W.rngFrom(SEED ^ 0x5eed) : Math.random);
    for (let guard = 0; guard < 4000 && oases.length < 7; guard++) {
      const a = rnd() * TAU, r = 700 + Math.sqrt(rnd()) * (RADIUS * 0.82);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const coast = coastAt(x, z);
      if (coast < 420) continue;
      const g = baseHeight(x, z);
      if (g < 15 || g > 46) continue;
      if (slopeOf(baseHeight, x, z) > 0.20) continue;     // not on a mesa flank
      let clash = false;
      for (let i = 0; i < oases.length; i++) {
        if (Math.hypot(oases[i].x - x, oases[i].z - z) < 1100) { clash = true; break; }
      }
      if (clash) continue;
      const rad = 62 + rnd() * 54;
      const floorY = g - 11;
      oases.push({
        id: "o" + oases.length,
        name: OASIS_NAMES[oases.length % OASIS_NAMES.length],
        x: x, z: z, r: rad, floorY: floorY, waterY: floorY + 1.6, ground: g,
      });
    }
    D.oases = oases;
  }
  function slopeOf(fn, x, z) {
    const e = 6;
    return Math.max(Math.abs(fn(x + e, z) - fn(x - e, z)), Math.abs(fn(x, z + e) - fn(x, z - e))) / (e * 2);
  }

  /* the oasis bowl, applied to a base height. w→1 in the middle so the pond
     bottom is genuinely flat and the water has a constant depth. */
  function oasisMix(x, z, y) {
    for (let i = 0; i < oases.length; i++) {
      const o = oases[i];
      const dx = x - o.x, dz = z - o.z;
      const d2 = dx * dx + dz * dz;
      /* THE SHORE IS NOT A COMPASS CIRCLE. A bowl with one radius all the
         way round puts a perfect disc of water in a perfect disc of green,
         and from the strategic camera that read as a sticker. The radius
         breathes with the bearing (two lobes and a bay), so the pond has a
         shoreline the water plane finds on its own. */
      const ang = Math.atan2(dz, dx);
      const R = o.r * 1.85 * (1 + 0.16 * Math.sin(ang * 2 + o.x * 0.013) + 0.09 * Math.sin(ang * 3 + o.z * 0.011));
      if (d2 > R * R) continue;
      // saturates well before the middle, so the pond bottom is genuinely
      // flat and the water has one honest depth rather than a dimple
      const t = sm((R - Math.sqrt(d2)) / (R * 0.72));
      y = lerp(y, o.floorY, t);
    }
    return y;
  }

  /* ============================================================ heightAt
     THE function. Everything in this game asks this and nothing asks the
     mesh. Kept to ~40 hash lookups in the common case by only evaluating
     the province laws that actually have weight here. */
  function heightAt(x, z) {
    if (!inited) ensureInit();
    let y = baseHeight(x, z);
    if (y > SEA_Y && oases.length) y = oasisMix(x, z, y);
    return y;
  }

  /* ============================================================ biomeAt */
  function biomeAt(x, z) {
    if (!inited) ensureInit();
    const coast = coastAt(x, z);
    if (coast <= 0) return "sea";
    for (let i = 0; i < oases.length; i++) {
      const o = oases[i];
      if (Math.hypot(x - o.x, z - o.z) < o.r * 1.6) return "oasis";
    }
    if (coast < 110) return "shore";
    if (FLAG_PLAIN) return "dune";
    if (wadiAt(x, z) > 6) return "wadi";
    return provinceAt(x, z, coast).top;
  }

  /* ============================================================ THE MODULE */
  const D = W.desert = W.desert || {};
  D.RADIUS = RADIUS;
  D.BOUNDS = BOUNDS;
  D.SEA_Y = SEA_Y;
  D.oases = oases;
  D.heightAt = heightAt;
  /* Assigned late, after makeLevel's scope exists. The rendered surface —
     see the block above renderHeightAt for why this is a different question
     from heightAt and must never replace it. */
  D.renderHeightAt = function (x, z, lv) { return renderHeightAt(x, z, lv); };
  D.drawnAt = function (x, z) { return drawnAt(x, z); };
  D.biomeAt = biomeAt;
  D.coastAt = coastAt;
  /* HOW MUCH SAND IS UNDER THIS POINT, 0..1. biomeAt answers with the ARGMAX
     province, which is the right answer for "what is this place called" and a
     misleading one for "what is this ground actually made of": the provinces
     BLEND, so a point whose winner is `gravel` by a hair can still be
     nine-tenths dune, and heightAt draws it as dune. Written for the scatter
     gate, which no longer exists — see NO SCATTER — and kept because it is
     the only way to ask that question, and because the visual gate uses it to
     assert that nothing is standing on sand. */
  D.sandiness = function (x, z) {
    if (!inited) ensureInit();
    const P = provinceAt(x, z, coastAt(x, z));
    return P.w[0];
  };
  D.slopeAt = function (x, z) { return slopeOf(heightAt, x, z); };
  D.onLand = function (x, z) { return coastAt(x, z) > 6 && heightAt(x, z) > 0.4; };

  /* a random walkable spot. Rejection sampling with a slope gate, because
     "not in the sea" is not the same as "a man can stand here" — the mesa
     walls and the dune slip faces are land and nothing should spawn on
     them. Falls back to the beach, which is always walkable. */
  D.landPoint = function (rnd, opts) {
    opts = opts || {};
    rnd = rnd || (W.rnd || Math.random);
    const maxSlope = opts.maxSlope != null ? opts.maxSlope : 0.42;
    const minR = opts.minR || 0;
    const maxR = opts.maxR != null ? opts.maxR : RADIUS * 0.92;
    for (let i = 0; i < 300; i++) {
      let x, z;
      if (opts.near) {
        const a = rnd() * TAU, r = (opts.nearR || 700) * Math.sqrt(rnd());
        x = opts.near.x + Math.cos(a) * r; z = opts.near.z + Math.sin(a) * r;
      } else {
        const a = rnd() * TAU, r = minR + (maxR - minR) * Math.sqrt(rnd());
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      }
      if (!D.onLand(x, z)) continue;
      if (D.slopeAt(x, z) > maxSlope) continue;
      if (opts.biome && biomeAt(x, z) !== opts.biome) continue;
      return { x: x, z: z, y: heightAt(x, z) };
    }
    // the beach never fails: walk inland from a random bearing until dry
    const a = (rnd() * TAU);
    for (let r = RADIUS * 0.9; r > 200; r -= 60) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (D.onLand(x, z)) return { x: x, z: z, y: heightAt(x, z) };
    }
    return { x: 0, z: 0, y: heightAt(0, 0) };
  };

  /* ============================================================ COLOUR
     Two layers: loose sand, one colour everywhere, and what the ground is
     where no sand lies on it (stone, salt, gravel, silt, scrub). A vertex
     carries the second colour, how much sand covers it and how light that
     sand lies; the shader lets the two fray into each other.
     Linear albedos: dry sand is about 0.4. */
  const C_SAND = [0.470, 0.335, 0.188];
  const C_ROCK_LO = [0.150, 0.098, 0.068], C_ROCK_HI = [0.265, 0.180, 0.120];
  const C_CAP = [0.280, 0.222, 0.165];
  const C_SALT = [0.510, 0.448, 0.362], C_DAMP = [0.350, 0.292, 0.234];   // (a pan is read by its blue against its red: sandMaterial)
  const C_GRAVEL = [0.255, 0.190, 0.130];
  const C_SILT = [0.275, 0.212, 0.142];
  /* olive scrub, not lawn: an oasis margin is date palm litter, reeds and
     salt-burnt grass, and the old 0.19 green photographed as a golf course */
  const C_GREEN = [0.085, 0.13, 0.045], C_REED = [0.16, 0.17, 0.07];
  D.SAND = C_SAND;
  /* One tonal patch every 260 m, at +/-2.5% of albedo. The owner found more
     than that too much, and it is a function of world position alone, faded
     out before a ring is too coarse to sample it: a piece of ground has the
     same tone whichever ring draws it (tools/warlord-sand-tone.mjs). */
  const TONE_WAVE = 260, TONE_AMP = 0.025;
  const _c = [0, 0, 0], _oc = [0, 0, 0];
  function mix3(a, b, t, out) {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  }
  // the ground without its sand -> out; the sand on it: how much, how light
  let _sandW = 1, _sandT = 1;
  function groundAt(x, z, y, slope, out, cell) {
    const coast = coastAt(x, z);
    _sandW = 1;
    _sandT = 1 + (vn(x, z, TONE_WAVE, S(1301)) - 0.5) * 2 *
      (TONE_AMP * clamp((TONE_WAVE * 0.5 - (cell || 0)) / (TONE_WAVE * 0.25), 0, 1));
    out[0] = C_ROCK_LO[0]; out[1] = C_ROCK_LO[1]; out[2] = C_ROCK_LO[2];
    if (coast < 40 || FLAG_PLAIN) return out;      // the beach and the bed of the sea
    let r = 0, g = 0, b = 0, w = 0, bare = 0;
    const cut = wadiAt(x, z), P = provinceAt(x, z, coast), dry = smr(cut, 3, 8);
    if (P.w[0] > 0.001) { w += P.w[0]; r += C_GRAVEL[0] * P.w[0]; g += C_GRAVEL[1] * P.w[0]; b += C_GRAVEL[2] * P.w[0]; }
    if (P.w[1] > 0.001) {
      mix3(C_ROCK_LO, C_ROCK_HI, vn(x, z, 60, S(1211)), _oc);
      mix3(_oc, C_CAP, clamp(1 - slope * 5.5, 0, 1) * smr(y, 26, 34), _oc);
      // sand drifts over the low flat ground between the outcrops
      w += P.w[1] * (0.12 + 0.75 * (1 - smr(slope, 0.05, 0.22)) * (1 - smr(y, 12, 24)));
      r += _oc[0] * P.w[1]; g += _oc[1] * P.w[1]; b += _oc[2] * P.w[1]; bare = P.w[1];
    }
    if (P.w[2] > 0.001) {
      // where the brine stands near the top the crust is damp and dark
      mix3(C_SALT, C_DAMP, 0.75 * smr(vn(x, z, 210, S(1201)) * 0.65 + vn(x, z, 62, S(1203)) * 0.35, 0.50, 0.80), _oc);
      mix3(_oc, C_GRAVEL, smr(slope, 0.05, 0.16), _oc);              // brine lies level
      r += _oc[0] * P.w[2]; g += _oc[1] * P.w[2]; b += _oc[2] * P.w[2];
    }
    if (P.w[3] > 0.001) {
      w += P.w[3] * (0.22 + 0.62 * vn(x, z, 130, S(1221)));
      r += C_GRAVEL[0] * P.w[3]; g += C_GRAVEL[1] * P.w[3]; b += C_GRAVEL[2] * P.w[3];
    }
    out[0] = r; out[1] = g; out[2] = b;
    if (dry > 0) { mix3(out, C_SILT, dry, out); w = lerp(w, 0.3 + 0.55 * smr(slope, 0.08, 0.5), dry); }
    // stone shows where the ground is too steep for sand; a dune never is
    const st = smr(slope, 0.42, 0.75) * Math.max(bare, dry, P.w[3], P.w[2]) + smr(slope, 0.80, 1.1);
    if (st > 0) { mix3(out, C_ROCK_LO, Math.min(1, st) * 0.78, out); w *= 1 - Math.min(1, st); }
    /* THE OASIS IS A WEIGHT, NOT A LABEL: the scrub fades over the outer
       third of the bowl and whatever is under it shows through the margin. */
    for (let i = 0; i < oases.length; i++) {
      const d = Math.hypot(x - oases[i].x, z - oases[i].z), R = oases[i].r;
      if (d > R * 1.6) continue;
      const ow = 1 - smr(d, R * 0.85, R * 1.6), up = smr(y - oases[i].floorY, 2.5, 11);
      mix3(C_REED, C_GREEN, smr(y - oases[i].floorY, 1.2, 3.0), _oc);
      mix3(out, _oc, ow * (1 - up), out);
      w *= 1 - ow * (1 - up);
    }
    _sandW = lerp(w, 1, 1 - smr(coast, 40, 130));
    return out;
  }
  // the two together: the map, the skirt and the prints in the sand want one colour
  function colourAt(x, z, y, slope, out, cell) {
    groundAt(x, z, y, slope, out, cell);
    out[0] = lerp(out[0], C_SAND[0] * _sandT, _sandW); out[1] = lerp(out[1], C_SAND[1] * _sandT, _sandW); out[2] = lerp(out[2], C_SAND[2] * _sandT, _sandW);
    if (y < SEA_Y - 0.2) mix3(C_SEABED, out, smr(y, -9, 0) * 0.6, out);
    return out;
  }
  const C_SEABED = [0.10, 0.14, 0.11];
  /* ============================================================ THE MESH
     Nine clipmap levels, each the SAME 80x80 grid at twice the cell of the one
     inside it: 2.5 m under your feet out to 100 m, 640 m at the horizon. Heights
     and colours scroll with the camera, so moving on a cell costs one row. */
  const RING = 40;              // quads from centre to edge, per level
  const N = RING * 2;
  const VN = N + 1;
  const CELL0 = 2.5;            // metres per quad, finest level
  const LEVELS = FLAG_FLATLOD ? 1 : 9;
  const MARGIN = 4, HB = VN + MARGIN * 2;     // heights kept past the edge, for slopes and hollows
  // a coarse ring lies this much under the finer one it overlaps (metres)
  const DROP = [0, 0.06, 0.18, 0.45, 0.9, 1.35, 1.8, 2.25, 2.7];

  let root = null, levels = [], water = null, oasisWater = null;
  let built = false, visible = false;

  /* ============================================================ THE SURFACE
     YOU CAN SEE — as opposed to the surface the maths believes in.

     heightAt() is analytic and exact and it is NOT where the ground is drawn.
     The terrain is a clipmap: the ring you stand in samples heightAt every
     10 m and joins those samples with flat triangles, and a flat triangle
     strung between two points on a convex dune hangs BELOW the curve it
     approximates. Measured on this island by tools/visual-presets/
     warlord-sand.mjs: 9.9 cm of chord error on gentle ground and 17.3 cm on
     a steep flank.

     That is the whole reason men looked buried on hills. A foot placed at
     heightAt is placed on the mathematical surface and drawn against the
     rendered one, so it sinks by exactly the chord — worst on the steepest
     ground, which is precisely where the owner reported it. sand.js measured
     the same error and compensated for it with an offset, which halved it;
     an offset cannot remove it, because the error varies across every single
     quad and vanishes at the corners.

     So: ask the mesh instead of the function. This reproduces the rendered
     surface exactly rather than approximating it — same lattice, same
     diagonal, same barycentric weights the GPU uses — which means the error
     is not reduced, it is GONE BY CONSTRUCTION for anything standing inside
     the finest ring.

     THREE THINGS MAKE IT CHEAP AND EXACT:
       · Level 0's lattice is global: every vertex sits on a multiple of CELL0
         no matter where the camera is, so this needs no camera state.
       · Level 0 is not dropped (DROP[0] is 0).
       · A quad is cut along whichever diagonal its ends differ less in height
         (quadCut), which is a function of the four heights alone. A brink
         running slantwise over the grid stays a line instead of a saw.

     Level 0 reaches RING*CELL0 = 100 m from the camera; past that the ground is
     drawn by ring `lv`, twice as coarse and twice as far each time and let down
     a little: drawnAt(x, z) asks the ring that is under the point now, and past
     the third (a man is four pixels there) the curve. Callers wanting the analytic truth (pathing, the map,
     spawn placement) must keep using heightAt: this is a RENDERING answer and it
     must never become the sim's. */
  // quads with corners a (x, z), b (+x), c (+z), d (+x +z): true = the cut runs a-d
  function quadCut(a, b, c, d) { return Math.abs(a - d) < Math.abs(b - c); }
  D.quadCut = quadCut;
  function renderHeightAt(x, z, lv) {
    if (lv) return ringHeightAt(x, z, CELL0 * (1 << lv)) - DROP[lv];
    return ringHeightAt(x, z, CELL0);
  }
  function drawnAt(x, z) {
    const c = CBZ.camera, d = c && !FLAG_FLATLOD ? Math.max(Math.abs(x - c.position.x), Math.abs(z - c.position.z)) / (RING * CELL0) : 0;
    return d > 4 ? heightAt(x, z) : renderHeightAt(x, z, d < 1 ? 0 : d < 2 ? 1 : 2);
  }
  function ringHeightAt(x, z, cell) {
    const gx = Math.floor(x / cell) * cell;
    const gz = Math.floor(z / cell) * cell;
    const u = (x - gx) / cell, v = (z - gz) / cell;
    const ya = heightAt(gx, gz), yb = heightAt(gx + cell, gz), yc = heightAt(gx, gz + cell), yd = heightAt(gx + cell, gz + cell);
    if (quadCut(ya, yb, yc, yd)) return u > v ? ya + (yb - ya) * u + (yd - yb) * v : ya + (yc - ya) * v + (yd - yc) * u;
    if (u + v <= 1) return ya + (yb - ya) * u + (yc - ya) * v;
    return yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
  }

  /* ============================================================ THE GROUND'S MATERIAL
     The game's one sand (world/water_shore.js) over whatever ground is under
     it, its beach where the sea is near, and stone that shows its beds. */
  let sandMat = null;
  function sandMaterial() {
    if (sandMat) return sandMat;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.name = "warlord-ground";
    const stones = { value: CBZ.sandStones() }, crust = { value: CBZ.sandCrust() };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uStones = stones; sh.uniforms.uCrust = crust;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 sandW;\nvarying vec2 vSand;\nvarying vec3 vWP;\nvarying float vUp;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vSand = sandW; vUp = objectNormal.y;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vSand;\nvarying vec3 vWP;\nvarying float vUp;\nuniform sampler2D uStones;\nuniform sampler2D uCrust;\nfloat wlK = 1.0; vec3 wlTilt = vec3(0.0);")
        .replace("#include <alphamap_fragment>", [
          "wlK = smoothstep(0.32, 0.68, vSand.x + (cbzFray(vWP.xz) * 0.7 + cbzSdN(vWP.xz * 0.06) * 0.3 - 0.5) * 0.62);",
          "vec2 wlX = dFdx(vWP.xz), wlY = dFdy(vWP.xz);",
          "if (wlK < 1.0) {",
          "  vec2 p = vWP.xz; float d = max(length(dFdx(vWP)), length(dFdy(vWP))), st = 1.0 - smoothstep(0.80, 0.95, vUp), k1 = 1.0 - smoothstep(0.3, 1.2, d), k2 = 1.0 - smoothstep(0.022, 0.085, sqrt(d * min(length(dFdx(vWP)), length(dFdy(vWP)))));",
          "  float pan = smoothstep(0.60, 0.65, diffuseColor.b / max(diffuseColor.r, 0.001)) * smoothstep(0.22, 0.32, diffuseColor.r) * (1.0 - st), n1 = cbzSdN(p * 0.8 + vWP.y), n2 = cbzSdN(p * 0.13 + 5.0);",
          "  vec3 mul = vec3(1.0); vec2 sl = vec2(0.0); mat2 R = mat2(0.8, 0.6, -0.6, 0.8);",
          // beds in a cliff
          "  if (st > 0.0) {",
          "    float wob = cbzSdN(p * 0.05) * 5.0, bed = cbzSdN(vec2(vWP.y * 0.55 + wob, 3.0)), fine = cbzSdN(vec2(vWP.y * 2.3 + wob * 3.0, 8.0));",
          "    mul *= 1.0 + st * ((bed - 0.5) * 0.55 + (fine - 0.5) * 0.30 * k1 + (n1 - 0.5) * 0.30 * k1); wlTilt.y = (fine - 0.5) * 0.5 * k1 * st;",
          "    sl += vec2(cbzSdN(p * 0.8 + vec2(0.4, 0.0) + vWP.y) - n1, cbzSdN(p * 0.8 + vec2(0.0, 0.4) + vWP.y) - n1) * (0.7 * k1 * st);",
          "  }",
          // what grows by the water grows in tufts, with the bare ground between them
          "  float gr = smoothstep(0.98, 1.12, diffuseColor.g / max(diffuseColor.r, 0.001));",
          "  if (gr > 0.0) {",
          "    float t1 = cbzSdN(p * 1.3 + 2.0), t2 = cbzSdN(p * 4.3), t3 = cbzSdN(p * 14.0), kt = 1.0 - smoothstep(0.03, 0.16, d), tf = n2 * 0.30 + t1 * 0.34 + mix(0.5, t2, k1) * 0.22 + mix(0.5, t3, kt) * 0.14;",
          "    mul *= mix(vec3(1.0), mix(vec3(2.35, 1.42, 1.9), vec3(0.80, 0.86, 0.72) * (0.62 + 0.55 * t2 + 0.35 * t3 * kt), smoothstep(0.36, 0.47, tf)), gr);",
          "    sl += (vec2(cbzSdN(p * 4.3 + vec2(0.3, 0.0)), cbzSdN(p * 4.3 + vec2(0.0, 0.3))) - t2) * (1.1 * gr * kt);",
          "  }",
          // stones: many here, few there, big ones here and there among the small
          "  if (pan < 1.0 && k2 > 0.0 && gr < 0.9) {",
          "    float many = max(st, smoothstep(0.30, 0.62, n2 * 0.6 + n1 * 0.4)) * (1.0 - pan);",
          "    vec4 a = textureGrad(uStones, p / 2.0, wlX / 2.0, wlY / 2.0), b = textureGrad(uStones, R * p / 4.9 + 0.37, R * wlX / 4.9, R * wlY / 4.9);",
          "    float ma = smoothstep(0.10, 0.32, a.a) * smoothstep(0.05, 0.45, many + (a.a - 0.6) * 0.5), mb = smoothstep(0.10, 0.32, b.a) * smoothstep(0.45, 0.85, many + (b.a - 0.6) * 0.5);",
          "    vec3 sa = mix(vec3(0.62, 0.56, 0.52), vec3(1.55, 1.42, 1.30), a.a * a.a), sb = mix(vec3(0.55, 0.50, 0.47), vec3(1.50, 1.38, 1.27), b.a * b.a);",
          "    vec3 m = mix(vec3(1.06), sa, ma); m = mix(m, sb, mb); m *= 1.0 + (mix(a.b, b.b, mb) - 0.667) * 0.9;",
          "    vec2 q = mix((a.xy * 2.4 - 1.2) * (0.25 + 0.75 * ma), ((b.xy * 2.4 - 1.2) * R), mb);",
          // and between them, mud that dried and cracked
          "    vec4 c = textureGrad(uCrust, p / 1.6 + 0.21, wlX / 1.6, wlY / 1.6); float mud = (1.0 - ma) * (1.0 - mb) * (1.0 - many) * (1.0 - st) * (1.0 - smoothstep(0.012, 0.05, d));",
          "    m *= (1.0 - 0.62 * c.b * mud) * (1.0 + (c.a - 0.6) * 0.18 * mud); q -= (c.xy * 1.8 - 0.9) * 0.6 * mud;",
          "    mul *= mix(vec3(1.0), m, k2 * (1.0 - pan)); sl += q * (k2 * (1.0 - pan));",
          "  }",
          "  mul *= 1.0 - (1.0 - pan) * (0.5 + 0.5 * (1.0 - k2)) * 0.16 * (smoothstep(0.30, 0.62, n2 * 0.6 + n1 * 0.4) - 0.4);",
          // the crust of a pan: plates with a ridge of white salt along every joint
          "  if (pan > 0.0) {",
          "    float k3 = 1.0 - smoothstep(0.06, 0.40, d); vec2 pp = p + (vec2(cbzSdN(p * 0.11), cbzSdN(p * 0.11 + 31.0)) - 0.5) * 6.0; mat2 Q = mat2(0.28, 0.96, -0.96, 0.28);",
          "    vec4 c = textureGrad(uCrust, pp / 5.0, wlX / 5.0, wlY / 5.0), e = textureGrad(uCrust, Q * pp / 9.3 + 0.4, Q * wlX / 9.3, Q * wlY / 9.3); float w = smoothstep(0.35, 0.65, cbzSdN(p * 0.045 + 9.0));",
          "    float jt = mix(c.b, e.b, w), tn = mix(c.a, e.a, w); vec2 q = mix(c.xy * 1.8 - 0.9, (e.xy * 1.8 - 0.9) * Q, w);",
          "    mul *= mix(vec3(1.0), vec3((0.90 + 0.16 * tn) * (1.0 + (n1 - 0.5) * 0.10)) + vec3(0.36, 0.39, 0.44) * jt, k3 * pan); sl += q * (0.8 * k3 * pan);",
          "  }",
          "  diffuseColor.rgb *= mul; wlTilt.xz = sl; wlTilt *= 1.0 - wlK;",
          "}",
          "#include <alphamap_fragment>",
        ].join("\n"))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(wlTilt, 0.0)).xyz);");
    };
    m.customProgramCacheKey = function () { return "wl-ground-2"; };
    if (CBZ.shoreGround) CBZ.shoreGround(m, { coast: [34, 95], sand: CBZ.SEA_SAND, tread: 0.12, ripple: 0.8 });
    CBZ.sandSkin(m, { sand: C_SAND, wind: [Math.cos(0.7), Math.sin(0.7)], weight: "wlK * (1.0 - shK)", tone: "vSand.y" });
    if (CBZ.waterCausticMaterial) sandMat = CBZ.waterCausticMaterial(m) || m; else sandMat = m;
    return sandMat;
  }
  D.sandMaterial = function () { return THREE ? sandMaterial() : null; };

  function makeLevel(i) {
    const cell = CELL0 * Math.pow(2, FLAG_FLATLOD ? 8 : i);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(VN * VN * 3);
    for (let j = 0; j < VN; j++) for (let k = 0; k < VN; k++) {
      const o = (j * VN + k) * 3;
      pos[o] = (k - RING) * cell;
      pos[o + 2] = (j - RING) * cell;
    }
    /* THE HOLE, WITH AN OVERLAP. The level inside covers half of this one
       round ITS centre, and the two centres snap to different lattices, so a
       hole of exactly half would be one cell too big half the time. */
    const hole = i === 0 ? -1 : (RING / 2 - 2), quads = [];
    for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      if (hole > 0 && Math.abs(j - RING + 0.5) < hole && Math.abs(k - RING + 0.5) < hole) continue;
      quads.push(j * VN + k);
    }
    const attr = function (n) { const a = new THREE.BufferAttribute(new Float32Array(VN * VN * n), n); a.setUsage(THREE.DynamicDrawUsage); a._cbzKeep = true; return a; };
    const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage); pa._cbzKeep = true;
    geo.setAttribute("position", pa);
    geo.setAttribute("normal", attr(3));
    geo.setAttribute("color", attr(3));
    geo.setAttribute("sandW", attr(2));
    const ix = new THREE.BufferAttribute(new Uint16Array(quads.length * 6), 1);
    ix.setUsage(THREE.DynamicDrawUsage); ix._cbzKeep = true;
    geo.setIndex(ix);
    const mesh = new THREE.Mesh(geo, sandMaterial());
    mesh.receiveShadow = cell < 20;      // shadows only where you can see them
    mesh.frustumCulled = false;          // it is centred on the camera; culling it is never right
    mesh.userData.terrain = true;
    mesh.renderOrder = -10 + i;
    return { i: i, cell: cell, drop: FLAG_FLATLOD ? 0 : DROP[i], mesh: mesh, geo: geo, quads: Uint16Array.from(quads), h: new Float32Array(HB * HB), cx: NaN, cz: NaN };
  }

  // move a W x W picture of n numbers a square by (dk, dj) squares
  function scroll(a, W, n, dk, dj) {
    const k0 = Math.max(0, -dk), k1 = Math.min(W, W - dk);
    for (let c = 0; c < W; c++) {
      const j = dj >= 0 ? c : W - 1 - c, from = j + dj;
      if (from < 0 || from >= W) continue;
      a.copyWithin((j * W + k0) * n, (from * W + k0 + dk) * n, (from * W + k1 + dk) * n);
    }
  }

  // centre a level on the camera; returns how many heights that took
  function fillLevel(L, camX, camZ) {
    const cell = L.cell, cx = Math.round(camX / cell) * cell, cz = Math.round(camZ / cell) * cell;
    let dk = Math.round((cx - L.cx) / cell), dj = Math.round((cz - L.cz) / cell);
    const all = !(Math.abs(dk) < VN - 8 && Math.abs(dj) < VN - 8);
    L.cx = cx; L.cz = cz;
    const A = L.geo.attributes, pos = A.position.array, nor = A.normal.array, col = A.color.array, sw = A.sandW.array, h = L.h;
    if (!all) { scroll(h, HB, 1, dk, dj); scroll(nor, VN, 3, dk, dj); scroll(col, VN, 3, dk, dj); scroll(sw, VN, 2, dk, dj); } else dk = dj = 0;
    let n = 0;
    brink = Math.max(BRINK, cell * 0.9);
    for (let j = 0; j < HB; j++) {
      const old = !all && j + dj >= 0 && j + dj < HB, wz = cz + (j - RING - MARGIN) * cell;
      for (let k = 0; k < HB; k++) {
        if (old && k + dk >= 0 && k + dk < HB) continue;
        h[j * HB + k] = heightAt(cx + (k - RING - MARGIN) * cell, wz); n++;
      }
    }
    brink = BRINK;
    const e = Math.max(1, Math.min(MARGIN, Math.round(10 / cell))), inv = 1 / (2 * cell);
    for (let j = 0; j < VN; j++) {
      const old = !all && j + dj >= 0 && j + dj < VN, wz = cz + (j - RING) * cell;
      for (let k = 0; k < VN; k++) {
        const t = j * VN + k, o = t * 3, q = (j + MARGIN) * HB + k + MARGIN, y = h[q];
        // (the drop fades out toward the sea: a wadi's floor is two metres above it)
        pos[o + 1] = y - L.drop * (y > 9 ? 1 : y > 0 ? y / 9 : 0);
        if (old && k + dk >= 0 && k + dk < VN) continue;
        const gx = (h[q + 1] - h[q - 1]) * inv, gz = (h[q + HB] - h[q - HB]) * inv, l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        nor[o] = -gx * l; nor[o + 1] = l; nor[o + 2] = -gz * l;
        groundAt(cx + (k - RING) * cell, wz, y, Math.hypot(gx, gz), _c, cell);
        // a hollow sees less of the sky than a crest does
        const hol = ((h[q + e] + h[q - e] + h[q + e * HB] + h[q - e * HB]) * 0.25 - y) / (cell * e), ao = 1 - clamp(hol * 0.9, -0.05, 0.16);
        col[o] = _c[0] * ao; col[o + 1] = _c[1] * ao; col[o + 2] = _c[2] * ao;
        sw[t * 2] = _sandW; sw[t * 2 + 1] = _sandT * ao;
      }
    }
    const Q = L.quads, I = L.geo.index.array;
    for (let i = 0, w = 0; i < Q.length; i++) {
      const a = Q[i], b = a + 1, c = a + VN, d = c + 1;
      if (quadCut(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1])) { I[w++] = a; I[w++] = c; I[w++] = d; I[w++] = a; I[w++] = d; I[w++] = b; }
      else { I[w++] = a; I[w++] = c; I[w++] = b; I[w++] = b; I[w++] = c; I[w++] = d; }
    }
    for (const k in A) A[k].needsUpdate = true;
    L.geo.index.needsUpdate = true;
    L.mesh.position.set(cx, 0, cz);
    return n;
  }

  /* ============================================================ WATER
     The game's one sea (world/water_spec.js) with its surf and swash
     (world/water_shore.js), over this island's own bed. */
  let shore = null;
  function makeWater() {
    CBZ.SEA_Y = SEA_Y;
    const chart = CBZ.shoreChart({ signed: coastAt, depth: function (d) { return -seabed(d); }, bounds: { minX: -BOUNDS, maxX: BOUNDS, minZ: -BOUNDS, maxZ: BOUNDS } });
    const U = CBZ.waterCommonUniforms();
    U.uSeaY.value = SEA_Y; U.fixedSeaY = true;
    CBZ.waterPageSeaY(SEA_Y);
    const mat = CBZ.waterSeaMaterial({ kind: "city", uniforms: U, fieldTex: chart.tex, fieldBounds: chart.bounds, name: "CBZ Ocean Water" });
    CBZ.waterSelfDrive(mat);
    if (CBZ.waterCausticUniforms && CBZ.waterCausticUniforms.uCauSeaY) CBZ.waterCausticUniforms.uCauSeaY.value = SEA_Y;
    const mesh = new THREE.Mesh(CBZ.waterBuildSeaGeometry(), mat);
    mesh.name = "world-sea";
    mesh.position.y = SEA_Y;
    mesh.frustumCulled = false;                  // the shader centres it on the camera
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.renderOrder = -1;
    mesh.userData.waterSurface = true;
    shore = CBZ.shoreFollow({ signed: coastAt, raw: coastAt, seaY: SEA_Y, slope: 0.078, breaker: 1.15, runup: 4.6 });
    return mesh;
  }
  function makeOasisWater() {
    const grp = new THREE.Group();
    for (let i = 0; i < oases.length; i++) {
      const o = oases[i], g = new THREE.CircleGeometry(o.r * 1.1, 40);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
      m.position.set(o.x, o.waterY, o.z);
      m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true);
      CBZ.waterAdoptSea(m, { seaY: o.waterY, renderOrder: -1, horizonFuse: false, pond: true, name: "Oasis Water" });
      grp.add(m);
    }
    CBZ.waterPageSeaY(SEA_Y);
    return grp;
  }

  /* ============================================================ NO SCATTER
     THIS IS WHERE THE SCATTER WAS, and the note is here because the next
     person to look at an empty desert will want to add one back.

     There was an instanced, camera-following, hash-placed dressing system:
     rocks, dead brush, rib bones and burnt chassis, ~2000 objects out to a
     kilometre. It was removed on the owner's instruction, twice — first for
     the dunes ("the whole point of these beautiful dunes is that there's no
     debris, that's why they were made"), then for the rest of the island
     ("remove them").

     He is right about the reference. Every photograph of the Rub al Khali —
     the Sentinel-2 overhead, a crest at low sun, a ripple field — is bare
     ground to the horizon. The thing that carries a desert at this range is
     the SURFACE: the dune law, the curvature shading, the ripples, the light.
     Objects scattered over it do not add detail, they add clutter, and they
     break the one quality that makes the landform read as enormous, which is
     that there is nothing on it to give you scale.

     WHAT DID NOT GO WITH IT, so nobody re-adds these by mistake:
       · the oasis palms      — a landmark, not dressing. An oasis you cannot
                                see from a kilometre away is not a landmark,
                                and they are the only thing you navigate by.
       · battlefield cover    — battlefieldAt() builds its own cover boxes
                                from COVER_BY_BIOME and a positional hash, and
                                never read this system. A battle still has
                                rocks to hide behind; the campaign does not
                                have them lying around underfoot.
       · outpost and camp props — props.js places those AT places, on purpose.

     If a future pass wants texture on the sand again, the answer is in the
     SURFACE (finer ripple bands, a wind-streak layer, better grazing light),
     not a second object scatter. */

  const _m4 = THREE ? new THREE.Matrix4() : null;
  const _q = THREE ? new THREE.Quaternion() : null;
  const _e = THREE ? new THREE.Euler() : null;
  const _v3 = THREE ? new THREE.Vector3() : null;
  const _s3 = THREE ? new THREE.Vector3() : null;
  function put(mesh, n, x, y, z, yaw, sx, sy, sz) {
    if (n >= mesh.instanceMatrix.count) return n;
    _e.set(0, yaw, 0); _q.setFromEuler(_e);
    _v3.set(x, y, z); _s3.set(sx, sy, sz);
    _m4.compose(_v3, _q, _s3);
    mesh.setMatrixAt(n, _m4);
    return n + 1;
  }

  /* THE PALMS WERE A CYLINDER WITH A CONE ON TOP, and from the strategic
     camera an oasis read as a ring of green traffic cones. A date palm is a
     slender, slightly curving, ringed trunk and a crown of long fronds that
     arch up and droop. One merged geometry (trunk segments that lean, plus
     ten bent, tapered frond blades with a fold down the middle), instanced
     per oasis, two materials. */
  function palmGeometry() {
    const trunkPos = [], trunkIdx = [], frondPos = [], frondIdx = [], frondUv = [];
    // trunk: 7 rings, 6 sides, leaning toward +x, tapering, ringed
    const R = 7, SIDES = 6, H = 7.2;
    for (let r = 0; r < R; r++) {
      const t = r / (R - 1);
      const y = t * H;
      const lean = t * t * 0.9;
      const rad = (0.36 - t * 0.14) * (r % 2 ? 0.93 : 1.0);
      for (let k = 0; k < SIDES; k++) {
        const a = k / SIDES * TAU;
        trunkPos.push(lean + Math.cos(a) * rad, y, Math.sin(a) * rad);
      }
    }
    for (let r = 0; r < R - 1; r++) for (let k = 0; k < SIDES; k++) {
      const a = r * SIDES + k, b = r * SIDES + (k + 1) % SIDES, c = a + SIDES, d = b + SIDES;
      trunkIdx.push(a, c, b, b, c, d);
    }
    // fronds from the crown
    const top = [0.9, H, 0];
    const NF = 11, SEG = 6;
    for (let f = 0; f < NF; f++) {
      const az = f / NF * TAU + (f % 2) * 0.2;
      const up = f % 3 === 0 ? 0.55 : 0.25;       // a few young fronds stand higher
      const L = 3.6 + (f % 4) * 0.35;
      const dx = Math.cos(az), dz = Math.sin(az);
      const base = frondPos.length / 3;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        // arc: rises then droops
        const along = t * L;
        const y = top[1] + Math.sin(t * Math.PI * 0.62) * (1.1 + up) - t * t * (1.9 - up);
        const cx = top[0] + dx * along, cz = top[2] + dz * along;
        const wdt = Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.72 + 0.05;   // wider: the leaflet cut takes ~40 %
        // blade: left edge, spine (raised), right edge
        const px = -dz * wdt, pz = dx * wdt;
        frondPos.push(cx + px, y - 0.12 * wdt, cz + pz);
        frondUv.push(0, t, 0.5, t, 1, t);   // across (0.5 = spine), along: the leaflet cut reads it
        frondPos.push(cx, y + 0.06, cz);
        frondPos.push(cx - px, y - 0.12 * wdt, cz - pz);
      }
      for (let s = 0; s < SEG; s++) {
        const a = base + s * 3;
        frondIdx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.Float32BufferAttribute(trunkPos, 3));
    tg.setIndex(trunkIdx); tg.computeVertexNormals();
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.Float32BufferAttribute(frondPos, 3));
    fg.setAttribute("skUv", new THREE.Float32BufferAttribute(frondUv, 2));
    fg.setIndex(frondIdx); fg.computeVertexNormals();
    return { trunk: tg, frond: fg };
  }

  // the props library owns the surfaces (props.js SURFACES); a trunk with
  // leaf-base rings and a pinnate frond instead of two flat colours
  function skinned(m, kind) { return (W.props && W.props.skin) ? W.props.skin(m, kind) : m; }
  function makePalms() {
    if (FLAG_NOPALMS || !THREE.InstancedMesh || !oases.length) return null;
    const grp = new THREE.Group();
    const per = 30;
    const cap = oases.length * per;
    const pg = palmGeometry();
    const trunks = new THREE.InstancedMesh(pg.trunk,
      skinned(new THREE.MeshLambertMaterial({ color: 0x3a2c1a }), "palm"), cap);
    const fronds = new THREE.InstancedMesh(pg.frond,
      skinned(new THREE.MeshLambertMaterial({ color: 0x2c4a1a, side: THREE.DoubleSide }), "frond"), cap);
    trunks.castShadow = fronds.castShadow = true;
    let n = 0;
    for (let i = 0; i < oases.length; i++) {
      const o = oases[i];
      for (let j = 0; j < per; j++) {
        // clumped, not a ring: palms stand in groves on the damp ground by the water
        const a = W.hash01(o.x + j, o.z, 501 + j) * TAU;
        const r = o.r * (0.5 + Math.pow(W.hash01(o.x, o.z + j, 509 + j), 1.6) * 0.8);
        const x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
        const y = heightAt(x, z);
        if (y < o.waterY + 0.25 || y > o.waterY + 9) continue;
        const s = 0.75 + W.hash01(x, z, 517) * 0.6;
        const yaw = W.hash01(x, z, 523) * TAU;
        n = put(trunks, n, x, y - 0.2, z, yaw, s, s * (0.9 + W.hash01(x, z, 529) * 0.3), s);
        put(fronds, n - 1, x, y - 0.2, z, yaw, s, s * (0.9 + W.hash01(x, z, 529) * 0.3), s);
      }
    }
    trunks.count = n; fronds.count = n;
    trunks.instanceMatrix.needsUpdate = fronds.instanceMatrix.needsUpdate = true;
    grp.add(trunks); grp.add(fronds);
    return grp;
  }

  /* ============================================================ THE SKY
     microboot's dome is a two-colour gradient and nothing else, so the sky
     over the erg had no sun in it: a pink-to-grey wash with the light coming
     from nowhere. The dome keeps its uniforms (campaign.js's tintDay and
     events.js's sandstorm both write topColor/bottomColor every frame) and
     gains what a desert sky actually has: the sun's disc, the bright
     forward-scatter glow round it, a pale band of haze sitting on the
     horizon, and a faint warm tint on the side of the sky facing the sun.
     The sun direction is read off micro.sun each frame in onBeforeRender,
     so it follows the day clock with no other code knowing. */
  function upgradeSky() {
    const M = CBZ.micro, dome = M && M.skyDome;
    if (!dome || !dome.material || !dome.material.uniforms || dome.userData.wlSky) return;
    const u = dome.material.uniforms;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: u.topColor, bottomColor: u.bottomColor, offset: u.offset, exponent: u.exponent,
        sunDir: { value: new THREE.Vector3(0.3, 0.5, 0.2).normalize() },
        sunColor: { value: new THREE.Color(0xfff1cf) },
        sunUp: { value: 1 },
      },
      vertexShader:
        "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.0);vW=w.xyz-cameraPosition;" +
        "gl_Position=projectionMatrix*viewMatrix*w;}",
      fragmentShader: [
        "uniform vec3 topColor;uniform vec3 bottomColor;uniform float offset;uniform float exponent;",
        "uniform vec3 sunDir;uniform vec3 sunColor;uniform float sunUp;",
        "varying vec3 vW;",
        "void main(){",
        "  vec3 d = normalize(vW);",
        "  float h = max(d.y + offset * 0.00004, 0.0);",
        "  vec3 col = mix(bottomColor, topColor, pow(h, exponent));",
        "  float mu = max(dot(d, sunDir), 0.0);",
        // haze band on the horizon: brighter, paler, desaturated
        "  float band = exp(-abs(d.y) * 14.0);",
        "  vec3 haze = mix(bottomColor, vec3(dot(bottomColor, vec3(0.333))), 0.25) * 1.12;",
        "  col = mix(col, haze, band * 0.55);",
        // the sunward half of the sky warms
        "  col += sunColor * pow(mu, 3.0) * 0.16 * sunUp;",
        // forward scatter glow and the disc itself
        "  col += sunColor * pow(mu, 48.0) * 0.55 * sunUp;",
        "  col += sunColor * smoothstep(0.99955, 0.99985, mu) * 3.0 * sunUp;",
        // below the horizon the dome is the far haze, never a black cap
        "  if (d.y < 0.0) col = mix(col, haze, clamp(-d.y * 6.0, 0.0, 1.0));",
        "  gl_FragColor = vec4(col, 1.0);",
        "}",
      ].join("\n"),
    });
    const _sd = new THREE.Vector3();
    dome.onBeforeRender = function () {
      const sun = M.sun;
      if (!sun) return;
      _sd.copy(sun.position);
      if (sun.target) _sd.sub(sun.target.position);
      _sd.normalize();
      mat.uniforms.sunDir.value.copy(_sd);
      mat.uniforms.sunColor.value.copy(sun.color);
      // the disc fades as the sun goes down and is gone at night
      mat.uniforms.sunUp.value = Math.max(0, Math.min(1, (_sd.y + 0.02) * 6)) * Math.min(1, sun.intensity);
    };
    dome.material = mat;
    dome.userData.wlSky = true;
  }
  D.upgradeSky = function () { if (THREE) upgradeSky(); };

  /* ============================================================ BUILD */
  /* THE SEED IS SETTABLE WITHOUT THREE, on purpose: core.js is loadable in
     Node for a determinism test and this file's whole terrain half should be
     too. Everything above this line is pure maths; only what follows needs a
     GPU. */
  D.reseed = function (seed) {
    seed = seed | 0;
    if (inited && seed === SEED) return false;
    SEED = seed;
    SALT = (Math.imul(SEED, 2654435761) >>> 5) & 0xffff;
    inited = false;
    mapCache = {};
    ensureInit();
    return true;
  };
  D.seed = function () { return SEED; };

  D.build = function (opts) {
    opts = opts || {};
    const seed = opts.seed != null ? (opts.seed | 0) : SEED;
    const changed = D.reseed(seed);
    if (!THREE) return null;
    if (built && !changed) { D.show(); return root; }
    if (built) D.dispose();

    root = new THREE.Group();
    root.name = "warlordIsland";
    levels = [];
    for (let i = 0; i < LEVELS; i++) {
      const L = makeLevel(i);
      levels.push(L);
      root.add(L.mesh);
    }
    water = makeWater();
    root.add(water);
    oasisWater = makeOasisWater();
    root.add(oasisWater);
    const palms = makePalms();
    if (palms) root.add(palms);
    CBZ.scene.add(root);
    upgradeSky();
    built = true; visible = true;

    // first fill is synchronous and complete: the campaign places the player
    // on this ground on the very next line and a half-built island under his
    // feet is a man standing in the sky.
    const c = opts.at || { x: 0, z: 0 };
    for (let i = 0; i < levels.length; i++) fillLevel(levels[i], c.x, c.z);
    shore.fill(c.x, c.z);
    CBZ.shoreUse(shore);
    mapCache = {};
    return root;
  };

  /* THE ISLAND IS HIDDEN, NEVER REBUILT. Raising 14 km of terrain after
     every battle is the obvious wrong answer — it is ~30k heightAt calls
     and a second of stall for a world that has not changed. */
  D.show = function () { if (root) { root.visible = true; visible = true; } };
  D.hide = function () { if (root) { root.visible = false; visible = false; } };
  D.visible = function () { return visible; };
  D.built = function () { return built; };
  D.root = function () { return root; };

  D.dispose = function () {
    if (!root) return;
    CBZ.scene.remove(root);
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); }); else o.material.dispose(); }
    });
    if (shore) shore.dispose();
    root = null; levels = []; water = null; oasisWater = null; shore = null; sandMat = null;
    built = false; visible = false;
  };

  /* ============================================================ FOLLOW
     Called by the campaign every frame with the camera position. The finest
     rings first, and so many heights a frame at most (a row is 89 or two): a
     jump across the island fills its rings one frame after another. */
  D.follow = function (camX, camZ) {
    if (!built || !visible) return;
    let n = 0;
    for (let i = 0; i < levels.length && n < 1200; i++) {
      const L = levels[i], half = L.cell * 0.5;
      if (Math.abs(camX - L.cx) > half || Math.abs(camZ - L.cz) > half) n += fillLevel(L, camX, camZ);
    }
    shore.tick(camX, camZ, 1.2);
  };

  /* ============================================================ THE MAP
     Painted from the same two functions everything else reads, so the map
     cannot disagree with the island. Hillshaded off the height gradient —
     a biome-colour map with no shading is a political map and you cannot
     see a mesa on one. Cached, because 384² is 147k heightAt calls. */
  let mapCache = {};
  D.mapTexture = function (size) {
    size = size || 384;
    if (mapCache[size]) return mapCache[size];
    if (!inited) ensureInit();
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const g = cv.getContext("2d");
    const img = g.createImageData(size, size);
    const px = img.data;
    const span = BOUNDS * 2, step = span / size;
    const hs = new Float32Array(size * size);
    for (let j = 0; j < size; j++) {
      const z = -BOUNDS + j * step;
      for (let k = 0; k < size; k++) hs[j * size + k] = heightAt(-BOUNDS + k * step, z);
    }
    for (let j = 0; j < size; j++) {
      const z = -BOUNDS + j * step;
      for (let k = 0; k < size; k++) {
        const t = j * size + k, o = t * 4;
        const x = -BOUNDS + k * step, y = hs[t];
        if (y < SEA_Y) {
          // shelf → deep, so the coastline reads and so does the drop-off
          const d = clamp(-y / 60, 0, 1);
          px[o] = 20 + (1 - d) * 40; px[o + 1] = 70 + (1 - d) * 60; px[o + 2] = 110 + (1 - d) * 55;
          px[o + 3] = 255;
          continue;
        }
        const xl = hs[t - (k > 0 ? 1 : 0)], xr = hs[t + (k < size - 1 ? 1 : 0)];
        const zl = hs[t - (j > 0 ? size : 0)], zr = hs[t + (j < size - 1 ? size : 0)];
        const slope = Math.hypot((xr - xl) / (2 * step), (zr - zl) / (2 * step));
        colourAt(x, z, y, slope, _c, step);
        // hillshade from a north-west sun, the cartographic convention
        const sh = clamp(0.72 + ((xl - xr) + (zl - zr)) / (step * 2.2), 0.35, 1.5);
        px[o] = clamp(_c[0] * sh * 255, 0, 255);
        px[o + 1] = clamp(_c[1] * sh * 255, 0, 255);
        px[o + 2] = clamp(_c[2] * sh * 255, 0, 255);
        px[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    mapCache[size] = cv;
    return cv;
  };
  // world metres -> map canvas pixels, published so the HUD cannot get it wrong
  D.mapProject = function (x, z, size) {
    const s = size || 384;
    return { x: (x + BOUNDS) / (BOUNDS * 2) * s, y: (z + BOUNDS) / (BOUNDS * 2) * s };
  };

  /* ============================================================ THE BATTLEFIELD
     battle.js asks: "we fought HERE — what does the ground look like?" It
     gets the answer in WORLD COORDINATES, because that is where the battle
     actually happens: battle.js keeps the fight at the encounter's real
     (cx, cz) on the island so the men stand on the ground the campaign put
     them on, and it calls back with `groundAt(cx + sx, cz + sz)`.

     THE FIRST DRAFT OF THIS RETURNED A LOCAL FRAME — (0,0) at the fight,
     heights relative to it — on the assumption that an arena is built at
     the origin. It is not, and the mismatch is silent and total: every
     ground query landed at twice the offset (heightAt(2·cx, 2·cz)), so the
     battle sampled a patch of desert several kilometres from the fight and
     the cover boxes went with it. Caught by reading the consumer instead of
     assuming it. `origin` is still published for anything that wants to
     work relative to the fight.

     COVER IS DERIVED FROM THE BIOME, not sprinkled: a salt pan fight is
     open ground and a mesa field fight is a maze, and that difference is
     the reason a campaign map is worth having under a battle at all. It is
     hashed off the WORLD position, so the same spot always fights the same
     — you can learn a battleground.

     raise()/clear() are explicit because registering colliders at build
     time would put mesa boulders in the campaign's collision world, where
     nothing collides with anything and the only effect is cost. */
  /* THE OWNER, 2026-09-04: "desert is great but fake rocks fuck, there is
     already cover from the natural steepness of the desert dunes."

     He is describing exactly what this table used to do. A dune-biome fight
     got eight boulders scattered across 340 m of sand and a gravel one got
     fourteen — objects with no geological reason to be there, hashed onto a
     surface that already had ten to twenty metres of relief in it, and put
     there for ONE reason: systems/combat_iq.js's cover() only understands
     BOXES. It scans queryCollidersNear for a solid thing to stand behind, and
     a dune is not a collider. So a battlefield with no boxes on it made every
     man stand in the open, and the fix was to litter the desert.

     The fix is to teach the fight about the ground instead — battle.js's
     hullDown() searches the terrain for a reverse-slope position, which is the
     real thing a dune offers and always did. With that in place the scatter is
     not cover, it is set dressing that stops rounds.

     SO THE ROWS THAT SURVIVE ARE THE ONES THAT ARE REALLY THERE:
       rock  — a mesa/outcrop field. The slabs ARE the biome; that is what rock
               country looks like and a fight in it is a maze on purpose.
       oasis — palms. Real trees, growing where the water is.
     Everything else fights on the ground it has. A salt pan is open, a dune
     field is folded, a wadi is a cut channel, and none of them needs a box. */
  const COVER_BY_BIOME = {
    rock:   { n: 26, w: [3, 11], h: [2.4, 7.0], kind: "slab" },
    oasis:  { n: 16, w: [0.9, 2.2], h: [3.5, 7.5], kind: "palm" },
    wadi:   { n: 0 },
    gravel: { n: 0 },
    dune:   { n: 0 },
    shore:  { n: 0 },
    salt:   { n: 0 },
    sea:    { n: 0 },
  };
  D.battlefieldAt = function (wx, wz, radius) {
    if (!inited) ensureInit();
    radius = radius > 0 ? radius : 170;
    const base = heightAt(wx, wz);
    const biome = biomeAt(wx, wz);
    /* RELIEF IS PEAK-TO-PEAK, NOT RMS, and that is a compatibility fact
       rather than a taste: battle.js computes its OWN fallback relief as
       (hi - lo) over a 12 m grid and gates terrain line-of-sight on
       `relief > 6`. Handing it an RMS number — three to four times smaller
       for the same ground — meant a battle in real dune country reported
       1.3 m of relief and switched terrain LOS off, so men shot each other
       through twenty metres of crest. Same measure, same grid spacing, so
       the two paths are interchangeable. `rms` is published beside it for
       anyone who wants the smoother number. */
    let acc = 0, n = 0, lo = 1e9, hi = -1e9;
    const gstep = 12;
    for (let sx = -radius; sx <= radius; sx += gstep) {
      for (let sz = -radius; sz <= radius; sz += gstep) {
        if (sx * sx + sz * sz > radius * radius) continue;
        const y = heightAt(wx + sx, wz + sz) - base;
        acc += y * y; n++;
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    }
    const relief = Math.round((hi - lo) * 10) / 10;
    const rms = Math.sqrt(acc / Math.max(1, n));

    const spec = COVER_BY_BIOME[biome] || COVER_BY_BIOME.dune;
    const cover = [];
    // an `n: 0` biome fights on its own ground — no sizes to read, no loop.
    for (let i = 0; spec.n > 0 && i < spec.n * 2 && cover.length < spec.n; i++) {
      const a = W.hash01(wx + i * 37, wz, 1601 + i) * TAU;
      const r = radius * (0.12 + 0.86 * Math.sqrt(W.hash01(wx, wz + i * 41, 1699 + i)));
      const lx = Math.cos(a) * r, lz = Math.sin(a) * r;
      const cxw = wx + lx, czw = wz + lz;
      const t = W.hash01(cxw, czw, 1721);
      const w = lerp(spec.w[0], spec.w[1], t);
      const h = lerp(spec.h[0], spec.h[1], W.hash01(cxw, czw, 1733));
      const d = w * (0.55 + W.hash01(cxw, czw, 1741) * 0.9);
      // WORLD coordinates, and `local` alongside for anyone who wants the
      // fight-relative frame. battle.js reads x/z straight into addBoxCollider.
      cover.push({ x: cxw, z: czw, y: heightAt(cxw, czw), w: w, h: h, d: d,
                   lx: lx, lz: lz, yaw: W.hash01(cxw, czw, 1747) * TAU, kind: spec.kind });
    }

    let raised = null;
    return {
      origin: { x: wx, z: wz, y: base },
      biome: biome, relief: relief, rms: rms, drop: lo, rise: hi, radius: radius,
      // WORLD in, WORLD out — the frame battle.js already calls in.
      groundAt: function (x, z) { return heightAt(x, z); },
      localGroundAt: function (lx, lz) { return heightAt(wx + lx, wz + lz) - base; },
      cover: cover,
      /* register the cover as real boxes. Same call every wall in this repo
         uses, so combat_iq treats them as cover and segmentBlocked treats
         them as walls without anybody writing a second cover system. */
      /* RAISE MEANS RAISE THE BATTLEFIELD — ground, cover and all — and the
         first version of this only registered colliders. That is not a
         detail: battle.js reads `raised` as "desert.js has put the field in
         the scene" and its very next lines are

             if (!raised) rockMesh(c, groundAt);
             if (!raised) groundMesh(cx, cz, groundAt);

         so a raise() that draws nothing means the fight happens on NO
         GROUND AT ALL, with the campaign island hidden behind it. Reported
         from the battle side as "battlefieldAt grounds render flat: 10.2 m
         of relief measured, no crest visible" — the relief was real, the
         mesh was never built. Read the consumer, not the noun.

         The patch is 2.7 m per vertex over 430 m: forty times finer than the
         campaign clipmap can afford at that span, evaluated from the same
         heightAt, so the dune you rode over is the dune you fight on. */
      raise: function (o) {
        if (raised) return raised;
        o = o || {};
        const M = CBZ.micro;
        raised = { cols: [], meshes: [] };
        if (!THREE || !CBZ.scene) return raised;

        // ---- the ground ------------------------------------------------
        const span = radius * 2 + 90, seg = 160;
        const g = new THREE.PlaneGeometry(span, span, seg, seg);
        g.rotateX(-Math.PI / 2);
        const pos = g.attributes.position;
        const nv = pos.count, side = seg + 1;
        const hbuf = new Float32Array(nv);
        let lo = 1e9;
        for (let i = 0; i < nv; i++) {
          const y = heightAt(wx + pos.getX(i), wz + pos.getZ(i));
          hbuf[i] = y; pos.setY(i, y);
          if (y < lo) lo = y;
        }
        const cell = span / seg;
        const cbuf = new Float32Array(nv * 3), sbuf = new Float32Array(nv * 2);
        for (let j = 0; j < side; j++) for (let k = 0; k < side; k++) {
          const i = j * side + k, oi = i * 3;
          const xl = hbuf[i - (k > 0 ? 1 : 0)], xr = hbuf[i + (k < seg ? 1 : 0)];
          const zl = hbuf[i - (j > 0 ? side : 0)], zr = hbuf[i + (j < seg ? side : 0)];
          groundAt(wx + pos.getX(i), wz + pos.getZ(i), hbuf[i], Math.hypot((xr - xl) / (2 * cell), (zr - zl) / (2 * cell)), _c, cell);
          // the same hollows the island has
          const at = function (a, b) { return hbuf[Math.max(0, Math.min(seg, b)) * side + Math.max(0, Math.min(seg, a))]; };
          const hol = ((at(k - 4, j) + at(k + 4, j) + at(k, j - 4) + at(k, j + 4)) * 0.25 - hbuf[i]) / (cell * 4), ao = 1 - clamp(hol * 0.9, -0.05, 0.16);
          cbuf[oi] = _c[0] * ao; cbuf[oi + 1] = _c[1] * ao; cbuf[oi + 2] = _c[2] * ao;
          sbuf[i * 2] = _sandW; sbuf[i * 2 + 1] = _sandT * ao;
        }
        const I = g.index.array;
        for (let j = 0, w = 0; j < seg; j++) for (let k = 0; k < seg; k++) {
          const a = j * side + k, b = a + 1, c = a + side, d = c + 1, q = quadCut(hbuf[a], hbuf[b], hbuf[c], hbuf[d]);
          I[w++] = a; I[w++] = c; I[w++] = q ? d : b; I[w++] = q ? a : b; I[w++] = q ? d : c; I[w++] = q ? b : d;
        }
        g.setAttribute("color", new THREE.BufferAttribute(cbuf, 3));
        g.setAttribute("sandW", new THREE.BufferAttribute(sbuf, 2));
        g.computeVertexNormals();
        const gm = new THREE.Mesh(g, sandMaterial());
        gm.position.set(wx, 0, wz);
        gm.receiveShadow = true;
        gm.userData.terrain = true;
        CBZ.scene.add(gm);
        raised.meshes.push(gm);
        // a fight on the beach has the sea beside it
        if (lo < 0.6 && water) { CBZ.scene.add(water); raised.sea = true; }

        /* THE SKIRT. The campaign island is HIDDEN while a battle owns the
           screen, so past the patch there is nothing but sky dome. One flat
           plane at the field's floor, in the field's own colour, and the
           battle's fog eats the seam — battle.js does exactly this when it
           draws its own ground, and skipping it is how a fight ends up
           standing on a floating tile. */
        const sk = new THREE.PlaneGeometry(9000, 9000);
        sk.rotateX(-Math.PI / 2);
        colourAt(wx, wz, base, 0.02, _c, 1e9);
        const skm = new THREE.Mesh(sk, new THREE.MeshLambertMaterial({
          color: new THREE.Color(_c[0] * 0.92, _c[1] * 0.92, _c[2] * 0.92) }));
        skm.position.set(wx, lo - 0.6 - (raised.sea ? 6 : 0), wz);
        skm.receiveShadow = false;
        skm.matrixAutoUpdate = false; skm.updateMatrix();
        skm.userData.terrain = true;
        CBZ.scene.add(skm);
        raised.meshes.push(skm);

        /* THE COVER IS props.js's, NOT MINE. It ships coverField() for
           exactly this list shape and its boulders/slabs/banks/palms are
           real objects rather than the boxes I would otherwise draw a second
           time. Falls back to plain boxes when props.js is not on the page,
           because desert.js must not be the reason a slice page has no
           cover. */
        let placed = false;
        if (W.props && typeof W.props.coverField === "function") {
          try {
            const local = [];
            for (let i = 0; i < cover.length; i++) {
              const c = cover[i];
              local.push({ x: c.x - wx, y: c.y, z: c.z - wz, w: c.w, h: c.h, d: c.d,
                           yaw: c.yaw, kind: c.kind });
            }
            const grp = W.props.coverField(local, {});
            if (grp) {
              grp.position.set(wx, 0, wz);
              CBZ.scene.add(grp);
              raised.meshes.push(grp);
              const pc = grp.userData && grp.userData.colliders;
              if (M && M.addBoxCollider && pc) {
                for (let i = 0; i < pc.length; i++) {
                  const q = pc[i];
                  // turned with the rock it stands for (props.js sets q.yaw)
                  raised.cols.push(M.addBoxCollider(wx + q.x, q.y, wz + q.z, q.w, q.h, q.d,
                    { warlordCover: true, yaw: q.yaw || 0 }));
                }
              }
              placed = true;
            }
          } catch (e) { console.warn("[warlord/desert] props.coverField", e); placed = false; }
        }
        if (!placed) {
          const rockG = new THREE.IcosahedronGeometry(1, 0);
          const rockM = new THREE.MeshLambertMaterial({ color: 0x453b2f });
          for (let i = 0; i < cover.length; i++) {
            const c = cover[i];
            const m = new THREE.Mesh(rockG, rockM);
            m.position.set(c.x, c.y + c.h * 0.42, c.z);
            m.scale.set(c.w * 0.6, c.h * 0.6, c.d * 0.6);
            m.rotation.y = c.yaw;
            m.castShadow = m.receiveShadow = true;
            CBZ.scene.add(m);
            raised.meshes.push(m);
          }
        }
        if (M && M.addBoxCollider && !placed) {
          for (let i = 0; i < cover.length; i++) {
            const c = cover[i];
            raised.cols.push(M.addBoxCollider(c.x, c.y + c.h / 2, c.z, c.w, c.h, c.d,
              { warlordCover: true, yaw: c.yaw || 0 }));   // the fallback rock is drawn at c.yaw
          }
        }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        return raised;
      },
      clear: function () {
        if (!raised) return;
        const M = CBZ.micro;
        if (M && M.colliders) {
          for (let i = raised.cols.length - 1; i >= 0; i--) {
            if (M.removeCollider) { M.removeCollider(raised.cols[i]); continue; }
            const at = M.colliders.indexOf(raised.cols[i]);
            if (at >= 0) M.colliders.splice(at, 1);
          }
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
          if (M.rebuildColliderGrid) M.rebuildColliderGrid();
        }
        if (raised.sea && root) root.add(water);
        for (let i = 0; i < raised.meshes.length; i++) {
          const m = raised.meshes[i];
          if (m.parent) m.parent.remove(m);
          m.traverse(function (o) {
            if (o.geometry) o.geometry.dispose();
            if (o.material && !o.material._shared && o.material !== sandMat) {
              if (Array.isArray(o.material)) o.material.forEach(function (x) { x.dispose(); });
              else o.material.dispose();
            }
          });
        }
        raised = null;
      },
    };
  };

  /* ============================================================ AUDIT */
  D.audit = function () {
    if (!inited) ensureInit();
    const counts = {};
    let land = 0, tries = 0;
    for (let i = 0; i < 2000; i++) {
      const a = (i * 0.618034) * TAU, r = Math.sqrt((i + 0.5) / 2000) * BOUNDS;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const b = biomeAt(x, z);
      counts[b] = (counts[b] || 0) + 1;
      tries++;
      if (b !== "sea") land++;
    }
    return {
      seed: SEED, radius: RADIUS, bounds: BOUNDS, oases: oases.length,
      levels: levels.length, landPct: Math.round(land / tries * 100), biomes: counts,
      flags: { plain: FLAG_PLAIN, palms: !FLAG_NOPALMS, lod: !FLAG_FLATLOD },
    };
  };

  /* REGISTER THE PUBLISHED OBJECT ITSELF, not a {needs,boot} literal.
     core's W.module does `W[name] = api`, so handing it a fresh literal
     replaces W.desert with an object that has two keys on it and nothing
     else — every call in this game to W.desert.heightAt then lands on
     undefined. Caught by the headless audit before it ever reached a page;
     it is a trap the other modules share, so it is stated here loudly. */
  D.needs = [];
  D.boot = function (ctx) {
    // Nothing heavy at boot, by contract. The island is raised by
    // campaign.enter(), which is the only thing that knows when the
    // player is about to stand on it.
    D.ctx = ctx;
    if (ctx && ctx.Q && ctx.Q.get("audit") === "1") {
      try { console.log("[warlord/desert]", D.audit()); } catch (e) {}
    }
  };
  W.module("desert", D);
})();

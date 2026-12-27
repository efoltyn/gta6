/* ============================================================
   city/streetkit.js — EVERY STREET GRID, BUILT AS ONE THING.

   The grid used to be a stack of layers patching each other: a checker
   ground plane, avenue asphalt at y 0.040 and cross streets at 0.065
   OVERLAPPING at all 49 junctions, 36 flat beige sidewalk planes, kerb
   BOXES standing 14 cm proud of the footway, hundreds of decal meshes,
   and props.js painting a flat fan of untextured asphalt over the square
   block corners and trimming the kerb boxes by matching their geometry
   signature. Read at street level it was a diorama.

   This file replaces all of it with ONE cross-section, solved once and
   used by BOTH the renderer and physics:

        lot pad    footway          kerb   gutter   carriageway
        0.125  /‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|  pan  ______________ 0.05
               back slope   granite    |0.13 face
                            top 0.30   |0.45 concrete pan (road shader)

   - ONE road surface: strips between junctions plus one junction piece per
     crossing whose four corners are the kerb-return arcs, at ONE height.
     Nothing overlaps anything, anywhere. The piece is built in polar rings
     around each arc centre, so the gutter band follows the curve exactly.
   - Blocks with ROUNDED corners (the radius roadrules.js solves), a real
     kerb (vertical face + granite top band), scored concrete footway,
     pedestrian KERB RAMPS with tactile warning pads at every crosswalk
     landing, and flared DRIVEWAY aprons at every approach.js crossing.
   - heightAt(x,z) is the analytic surface every vertex above was sampled
     from, so the player, peds and cars stand exactly on what is drawn:
     they step up the kerb, walk down the ramps, roll over the apron.
   - US MUTCD markings (double yellow, 3 m / 9 m lane dashes, solid lane
     lines into the stop bar, edge lines, 0.6 m stop bars behind
     continental crosswalks, real arrow polygons, parking T-marks), one
     merged mesh per colour; ironwork and grime merged; all hash-seeded.

   Draw calls for the whole grid street layer: road+apron 1, footway 1,
   kerb 1, tactile 1, paint 2, ironwork 1, grime 1 (+ the one lot-pad mesh
   wearing city/cityground.js, and the avenue medians, built by world.js).

   CBZ.streetKit.build(ctx) is called by city/world.js (the downtown) AND by
   city/towngen.js (every town, capital and mini-city), so there is ONE
   street system in the game. The grid is any grid: street lines with any
   spacing and count per axis, each with its own width and lane count
   (ctx.xWidths/zWidths, ctx.xLanes/zLanes), a footway depth (ctx.footway),
   an apron (0 = just the skirt into the town's ground). Every build
   registers its surface; CBZ.streetKit.heightAt(x,z) is the floor for all of
   them (world.js's groundHeightAt reads it).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // ---- THE CROSS-SECTION (metres). One table; everything reads it. ----
  const P = {
    yRoad: 0.05,        // carriageway top (carlamps.js pools seat on groundDecalY, road or footway)
    yWalk: 0.18,        // footway / kerb top: a 13 cm kerb face over the gutter
    yLot: 0.125,        // lot pad: under buildings.js's 0.14 foundation slab top
    kerbTop: 0.30,      // granite kerb top band
    gutter: 0.45,       // concrete gutter pan (drawn by the asphalt shader)
    backRun: 0.40,      // the footway's back edge eases down to the lot pad
    rampLip: 0.013,     // a dropped kerb keeps a 13 mm lip
    rampRun: 1.40,      // 0.117 m over 1.4 m = 8.3 %, the ADA maximum
    driveLip: 0.02,
    driveRun: 1.0,
    flare: 0.6,         // ramp flares along the kerb
    tactile: 0.61,      // detectable warning pad depth (24 in)
    skirt: 1.2,         // grid edge: road eases down to the harbour apron
    apron: 29,          // harbour apron out to the seawall line
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function hsh(x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    let h = (Math.round(x * 16) * 374761393 + Math.round(z * 16) * 668265263 + salt * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /* ==================================================================
     GEOMETRY SOLVE — pure math, no THREE. Exposed for node checks.
     ================================================================== */
  function solve(ctx) {
    /* THE GRID IS ANY GRID. xLines/zLines are street centrelines, increasing,
       with any spacing and any count on each axis (the downtown's 7x7 square
       grid, a town's 4x3, a jittered organic plan). Every street may carry its
       own width (ctx.xWidths / ctx.zWidths, default ROAD) and lane count
       (ctx.xLanes / ctx.zLanes, default lanesPerDir). A block is whatever lies
       between the road EDGES of its four streets, so a wide main street and a
       narrow back lane frame the same block honestly. The footway is ctx.footway
       metres deep (the downtown derives it from BLK/2 - lotHalf, i.e. 2 m). */
    const X = ctx.xLines, Z = ctx.zLines, NX = X.length - 1, NZ = Z.length - 1;
    const ROAD = ctx.ROAD, h = ROAD / 2;
    const hx = [], hz = [];
    for (let i = 0; i <= NX; i++) hx.push(((ctx.xWidths && ctx.xWidths[i]) || ROAD) / 2);
    for (let j = 0; j <= NZ; j++) hz.push(((ctx.zWidths && ctx.zWidths[j]) || ROAD) / 2);
    let hMin = Infinity;
    for (const v of hx) hMin = Math.min(hMin, v);
    for (const v of hz) hMin = Math.min(hMin, v);
    const FW = ctx.footway != null ? ctx.footway
      : (ctx.lotHalf != null && ctx.BLK != null ? ctx.BLK / 2 - ctx.lotHalf : 2);
    /* EACH JUNCTION ITS OWN KERB RETURN. One radius for the whole grid was
       clamped by the narrowest street in it, so the downtown's 7 m back lane
       pulled every corner of the avenue and Main Street down to 3.5 m. Now a
       junction's radius is what ITS two streets allow: ctx.cornerRAt(i, j)
       (roadrules.js's design solve for that pair), else the one ctx.cornerR.
       The arc centre must sit inside the lot square (R > FW) or the rays
       from it would not cover the footway, and a return is never wider than
       either street's half (the narrow one decides). */
    const R0 = ctx.cornerR != null ? ctx.cornerR : 4.8;
    const NZ1 = NZ + 1;
    const RJ = new Float64Array((NX + 1) * NZ1);
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      let r = ctx.cornerRAt ? +ctx.cornerRAt(i, j, hx[i], hz[j]) : R0;
      if (!(r > 0)) r = R0;
      RJ[i * NZ1 + j] = clamp(r, FW + 0.5, Math.max(FW + 0.5, Math.min(hx[i], hz[j])));
    }
    function Rat(i, j) { return RJ[clamp(i, 0, NX) * NZ1 + clamp(j, 0, NZ)]; }
    // the base radius (a town's one number; the downtown's widest return):
    // what a caller that asks for "the" radius gets
    let R = 0;
    for (let k = 0; k < RJ.length; k++) R = Math.max(R, RJ[k]);
    const S = h + R;                                         // the base street's (exported)
    const laneW = ctx.laneW || 3.6, nL = ctx.lanesPerDir || 2;
    const lanesX = [], lanesZ = [], laneWX = [], laneWZ = [];
    for (let i = 0; i <= NX; i++) {
      const n = Math.max(1, (ctx.xLanes && ctx.xLanes[i]) || nL);
      lanesX.push(n); laneWX.push(Math.min(laneW, hx[i] / n));
    }
    for (let j = 0; j <= NZ; j++) {
      const n = Math.max(1, (ctx.zLanes && ctx.zLanes[j]) || nL);
      lanesZ.push(n); laneWZ.push(Math.min(laneW, hz[j] / n));
    }
    const medHalf = (ctx.aveMedian || 0) / 2;
    const isAve = ctx.isAvenue || function () { return false; };
    // crosswalk / stop bar setbacks from a junction centre: they clear the
    // CROSSING street's half width (hc), so they are per junction leg
    const xw = clamp(0.16 * ROAD, 1.8, 3.0);
    function cwNear(hc) { return hc + 0.6; }
    function cwFar(hc) { return hc + 0.6 + xw; }
    function stopNear(hc) { return hc + 0.6 + xw + 1.2; }
    function stopFar(hc) { return hc + 0.6 + xw + 1.8; }
    const cw0 = cwNear(h), cw1 = cwFar(h), stop0 = stopNear(h), stop1 = stopFar(h);
    const minX = X[0] - hx[0], maxX = X[NX] + hx[NX], minZ = Z[0] - hz[0], maxZ = Z[NZ] + hz[NZ];
    const KT = P.kerbTop;
    const fa = P.flare / R;                                   // flare, radians of arc (the base radius's)
    const skirt = ctx.skirt != null ? ctx.skirt : P.skirt;
    const apron = ctx.apron != null ? Math.max(skirt, ctx.apron) : P.apron;

    // blocks: the rectangle between the four road edges
    const bx0 = [], bx1 = [], bz0 = [], bz1 = [];
    for (let bi = 0; bi < NX; bi++) { bx0.push(X[bi] + hx[bi]); bx1.push(X[bi + 1] - hx[bi + 1]); }
    for (let bj = 0; bj < NZ; bj++) { bz0.push(Z[bj] + hz[bj]); bz1.push(Z[bj + 1] - hz[bj + 1]); }
    function blockRect(bi, bj) {
      if (MASK) { const B = blocks[cellBlock[bi * NZ + bj]]; return { cx: (B.minX + B.maxX) / 2, cz: (B.minZ + B.maxZ) / 2, HX: (B.maxX - B.minX) / 2, HZ: (B.maxZ - B.minZ) / 2, minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ }; }
      const x0 = bx0[bi], x1 = bx1[bi], z0 = bz0[bj], z1 = bz1[bj];
      return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, HX: (x1 - x0) / 2, HZ: (z1 - z0) / 2,
        minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    }
    /* STREETS THAT STOP PART WAY (a town's plan, city/townplan.js).
       ctx.xSeg[i][j]: vertical street i has road between Z[j] and Z[j+1];
       ctx.zSeg[j][i]: horizontal street j has road between X[i] and X[i+1].
       Left out, every street runs the whole grid (the downtown, and every
       caller before): nothing below changes for them. Cells merge across an
       inner segment that is not there; the merged cells are one BLOCK, a
       rectangle. A block side on the grid's edge with no street is OPEN: no
       kerb and no footway, its ground runs out to the grid edge. A street
       may end only at the grid edge (it runs on out of town). */
    // (masks that leave every street whole are the full grid, exactly)
    const MASK = !!(ctx.xSeg || ctx.zSeg) && (function () {
      for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) if (!segX(i, j)) return true;
      for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) if (!segZ(j, i)) return true;
      return false;
    })();
    function segX(i, j) { if (i < 0 || i > NX || j < 0 || j >= NZ) return false; const a = ctx.xSeg && ctx.xSeg[i]; return !a || a[j] !== false; }
    function segZ(j, i) { if (j < 0 || j > NZ || i < 0 || i >= NX) return false; const a = ctx.zSeg && ctx.zSeg[j]; return !a || a[i] !== false; }
    const cellBlock = new Int32Array(NX * NZ);       // cell bi * NZ + bj -> its block
    const blocks = [];
    {
      const par = new Int32Array(NX * NZ);
      for (let k = 0; k < par.length; k++) par[k] = k;
      const find = function (k) { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
      const join = function (a, b) { a = find(a); b = find(b); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } };
      if (MASK) for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) {
        if (bi + 1 < NX && !segX(bi + 1, bj)) join(bi * NZ + bj, (bi + 1) * NZ + bj);
        if (bj + 1 < NZ && !segZ(bj + 1, bi)) join(bi * NZ + bj, bi * NZ + bj + 1);
      }
      const at = new Map();
      for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) {
        const r = find(bi * NZ + bj);
        let k = at.get(r);
        if (k == null) { k = blocks.length; at.set(r, k); blocks.push({ bi0: bi, bi1: bi, bj0: bj, bj1: bj, n: 0 }); }
        const B = blocks[k];
        if (bi < B.bi0) B.bi0 = bi; if (bi > B.bi1) B.bi1 = bi; if (bj < B.bj0) B.bj0 = bj; if (bj > B.bj1) B.bj1 = bj;
        B.n++;
        cellBlock[bi * NZ + bj] = k;
      }
      const gx0 = X[0] - hx[0], gx1 = X[NX] + hx[NX], gz0 = Z[0] - hz[0], gz1 = Z[NZ] + hz[NZ];
      for (let k = 0; k < blocks.length; k++) {
        const B = blocks[k];
        if (B.n !== (B.bi1 - B.bi0 + 1) * (B.bj1 - B.bj0 + 1)) throw new Error("streetKit: block at cell " + B.bi0 + "," + B.bj0 + " is not a rectangle (" + (ctx.name || "street") + ")");
        // a side on the grid's edge is a street or open along its whole length
        const side = function (onEdge, f, a0, a1) {
          if (!onEdge) return true;
          const v = f(a0);
          for (let a = a0 + 1; a <= a1; a++) if (f(a) !== v) throw new Error("streetKit: block at cell " + B.bi0 + "," + B.bj0 + " has an edge side that is half street (" + (ctx.name || "street") + ")");
          return v;
        };
        const xm = side(B.bi0 === 0, function (j) { return segX(0, j); }, B.bj0, B.bj1);
        const xp = side(B.bi1 === NX - 1, function (j) { return segX(NX, j); }, B.bj0, B.bj1);
        const zm = side(B.bj0 === 0, function (i) { return segZ(0, i); }, B.bi0, B.bi1);
        const zp = side(B.bj1 === NZ - 1, function (i) { return segZ(NZ, i); }, B.bi0, B.bi1);
        B.open = { xm: !xm, xp: !xp, zm: !zm, zp: !zp };
        B.minX = xm ? bx0[B.bi0] : gx0; B.maxX = xp ? bx1[B.bi1] : gx1;
        B.minZ = zm ? bz0[B.bj0] : gz0; B.maxZ = zp ? bz1[B.bj1] : gz1;
        // for the surface: an open side is far away (no kerb, no corner there)
        B.vx0 = xm ? B.minX : B.minX - 1e4; B.vx1 = xp ? B.maxX : B.maxX + 1e4;
        B.vz0 = zm ? B.minZ : B.minZ - 1e4; B.vz1 = zp ? B.maxZ : B.maxZ + 1e4;
      }
    }
    function blockOf(bi, bj) { return cellBlock[bi * NZ + bj]; }
    // does junction (i, j) have any street, and one on each axis (a real junction)?
    function anyLeg(i, j) { return segX(i, j - 1) || segX(i, j) || segZ(j, i - 1) || segZ(j, i); }
    function realJ(i, j) { return (segX(i, j - 1) || segX(i, j)) && (segZ(j, i - 1) || segZ(j, i)); }
    // the block index whose two bounding lines bracket v (clamped)
    function bracket(L, v, n) {
      if (n <= 1 || v <= L[1]) return 0;
      if (v >= L[n - 1]) return n - 1;
      let lo = 1, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (L[mid] <= v) lo = mid; else hi = mid - 1; }
      return lo;
    }

    // crosswalk landing ranges on a corner arc (alpha from the road-A kerb).
    // (S - cw) is R - 0.6 (- xw) at every junction whatever the widths, so
    // one table per RADIUS serves every junction that has it.
    function landing(Rr) {
      return {
        aA0: Math.asin(clamp((Rr - 0.6 - xw) / Rr, 0, 1)), aA1: Math.asin(clamp((Rr - 0.6) / Rr, 0, 1)),
        aB0: Math.acos(clamp((Rr - 0.6) / Rr, 0, 1)), aB1: Math.acos(clamp((Rr - 0.6 - xw) / Rr, 0, 1)),
        fa: P.flare / Rr,
      };
    }
    const LANDS = new Map();
    function landOf(Rr) { const k = Math.round(Rr * 1e4); let L = LANDS.get(k); if (!L) LANDS.set(k, L = landing(Rr)); return L; }
    for (let k = 0; k < RJ.length; k++) landOf(RJ[k]);
    const LB = landOf(R);
    const aA0 = LB.aA0, aA1 = LB.aA1, aB0 = LB.aB0, aB1 = LB.aB1;

    // the shared arc parameter list: uniform 6 deg plus every breakpoint the
    // road, the kerb, the ramps and the lot corner need, for every radius in
    // the grid. Road rings and kerb stations use the SAME table, so the kerb
    // line and the road edge are the same polyline at every corner.
    const HALF = Math.PI / 2, QTR = Math.PI / 4;
    const BP = [QTR];
    LANDS.forEach(function (L) { BP.push(L.aA0, L.aA1, L.aB0, L.aB1, L.aA0 - L.fa, L.aA1 + L.fa, L.aB0 - L.fa, L.aB1 + L.fa); });
    for (let k = BP.length - 1; k >= 0; k--) if (!(BP[k] > 0.01 && BP[k] < HALF - 0.01)) BP.splice(k, 1);
    const al = [0, HALF].concat(BP);
    for (let k = 1; k < 15; k++) {
      const a = k * HALF / 15;
      if (al.every(function (b) { return Math.abs(a - b) >= 0.02; })) al.push(a);
    }
    al.sort(function (a, b) { return a - b; });
    const ALPHA = [];
    for (let k = 0; k < al.length; k++) if (!ALPHA.length || al[k] - ALPHA[ALPHA.length - 1] > 1e-9) ALPHA.push(al[k]);
    ALPHA[0] = 0; ALPHA[ALPHA.length - 1] = HALF;
    const CA = ALPHA.map(Math.cos), SA = ALPHA.map(Math.sin);
    CA[0] = 1; SA[0] = 0; CA[CA.length - 1] = 0; SA[SA.length - 1] = 1;
    let K45 = ALPHA.indexOf(QTR);
    if (K45 < 0) { K45 = 0; let bd = 9; ALPHA.forEach(function (a, k) { if (Math.abs(a - QTR) < bd) { bd = Math.abs(a - QTR); K45 = k; } }); ALPHA[K45] = QTR; }
    CA[K45] = SA[K45] = Math.SQRT1_2;
    const TA = ALPHA.map(function (a, k) { return k === K45 ? 1 : Math.tan(a); });

    // ring samples (metres from the kerb) along every ray, on the BASE
    // street; the last one is the junction centre-line. A ray of another
    // length maps the same samples linearly past the 0.8 m gutter zone, so
    // every ray in the grid carries the same count and strips always meet.
    // Samples at or past the base centre-line are dropped (a 10 m lane has
    // no 7.3 m ring). 8.65 = the downtown avenue's median edge.
    const E = [0, 0.15, P.gutter, 0.8, 1.4, 2.4, 3.9, 5.6, 7.3].filter(function (e) { return e < h - 0.3; })
      .concat(medHalf > 0.05 && h - medHalf > 1.5 ? [h - medHalf] : [], [h]);
    const ELAST = h, M = E.length;
    function dOf(m, Ln) {
      if (m === M - 1) return Ln;
      const e = E[m];
      return e <= 0.8 ? e : 0.8 + (e - 0.8) * (Ln - 0.8) / (ELAST - 0.8);
    }
    // a junction's corners stand back from its centre lines by the street's
    // half width plus that junction's own return
    function SX(i, j) { return hx[i] + Rat(i, j); }
    function SZ(i, j) { return hz[j] + Rat(i, j); }
    // where ray k of junction quadrant (i,j,sx,sz) meets the junction's own
    // centre lines: on x = X[i] below 45 deg, on z = Z[j] above, and exactly
    // the crossing point at 45 deg — bitwise shared by mirrored quadrants.
    // (With equal widths this is the radial ray the downtown always used.)
    function rayEnd(i, j, sx, sz, k) {
      if (k === K45) return [X[i], Z[j]];
      if (ALPHA[k] < QTR) return [X[i], Z[j] + sz * SZ(i, j) * (1 - TA[k])];
      return [X[i] + sx * SX(i, j) * (1 - 1 / TA[k]), Z[j]];
    }

    // (a crosswalk lands on two block corners: both cross legs are there.
    // On a full grid that is every inner line, as it always was.)
    function cwA(i, j, sz) { if (MASK) return crosswalks && legA(j, sz, i) && legB(i, -1, j) && legB(i, 1, j); return crosswalks && (sz > 0 ? j < NZ : j > 0) && i > 0 && i < NX; }
    function cwB(i, j, sx) { if (MASK) return crosswalks && legB(i, sx, j) && legA(j, -1, i) && legA(j, 1, i); return crosswalks && (sx > 0 ? i < NX : i > 0) && j > 0 && j < NZ; }
    // (i on legA and j on legB: which junction; a masked grid needs them)
    function legA(j, sz, i) { if (MASK) return segX(i, sz > 0 ? j : j - 1); return sz > 0 ? j < NZ : j > 0; }
    function legB(i, sx, j) { if (MASK) return segZ(j, sx > 0 ? i : i - 1); return sx > 0 ? i < NX : i > 0; }
    function blockAt(i, j, sx, sz) {           // the block in quadrant (sx,sz) of junction (i,j)
      const bi = sx > 0 ? i : i - 1, bj = sz > 0 ? j : j - 1;
      // (a masked block has a corner here only where both streets are)
      if (MASK && !(legA(j, sz, i) && legB(i, sx, j))) return null;
      return (bi >= 0 && bi < NX && bj >= 0 && bj < NZ) ? { bi: bi, bj: bj } : null;
    }
    // drop ranges on each corner (junction i,j quadrant sx,sz), merged
    const crosswalks = ctx.crosswalks !== false;
    const cornerDrops = new Map();
    function ckey(i, j, sx, sz) { return i * 4096 + j * 4 + (sx > 0 ? 2 : 0) + (sz > 0 ? 1 : 0); }
    function mergeRanges(rs) {
      rs.sort(function (a, b) { return a[0] - b[0]; });
      const out = [];
      for (const r of rs) {
        if (out.length && r[0] <= out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], r[1]);
        else out.push([r[0], r[1]]);
      }
      return out;
    }
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      const L = landOf(Rat(i, j));
      for (let sx = -1; sx <= 1; sx += 2) for (let sz = -1; sz <= 1; sz += 2) {
        if (!blockAt(i, j, sx, sz)) continue;
        const rs = [];
        if (cwA(i, j, sz)) rs.push([L.aA0, L.aA1]);
        if (cwB(i, j, sx)) rs.push([L.aB0, L.aB1]);
        if (!rs.length) continue;
        const m = mergeRanges(rs);
        m.fa = L.fa;                       // the flare of THIS corner's arc
        cornerDrops.set(ckey(i, j, sx, sz), m);
      }
    }
    function dropCorner(rs, a) {
      let d = 0;
      const f = rs.fa || fa;
      for (let k = 0; k < rs.length; k++) {
        const r = rs[k];
        if (a >= r[0] && a <= r[1]) return 1;
        const dist = a < r[0] ? r[0] - a : a - r[1];
        d = Math.max(d, 1 - sstep(dist / f));
      }
      return d;
    }
    // driveways: a LIST per block (key bi * NZ + bj), from approach.js and
    // the plan's yard gates. A block of several parcels and a car park has
    // several crossings; a caller that hands one record per block (the towns)
    // gets a list of one.
    const drives = [];
    { const src = ctx.driveways || []; for (let k = 0; k < src.length; k++) { const d = src[k]; if (d) drives[k] = Array.isArray(d) ? d : [d]; } }
    // a merged block's crossings are all its cells' (by cell key, as handed)
    if (MASK) for (let k = 0; k < drives.length && k < cellBlock.length; k++) if (drives[k]) { const B = blocks[cellBlock[k]]; B.drives = (B.drives || []).concat(drives[k]); }
    function drivesOf(bi, bj) { return MASK ? (blocks[cellBlock[bi * NZ + bj]].drives || null) : drives[bi * NZ + bj]; }
    function profile(d, delta, lip, run) {
      const drop = delta * (P.yWalk - P.yRoad - lip);
      const k = d <= KT ? 1 : Math.max(0, 1 - (d - KT) / run);
      return P.yWalk - drop * k;
    }

    // ---- THE SURFACE. Every street vertex is sampled from this, and so is
    //      the city floor. Returns null off the grid (caller falls back).
    const out = { region: -1, d: 0 };
    function probe(x, z) {
      if (x < minX || x > maxX || z < minZ || z > maxZ) {
        const dOut = Math.max(minX - x, x - maxX, minZ - z, z - maxZ);
        out.region = -1;
        if (MASK && dOut < skirt) {
          // the skirt falls from whatever meets the edge: a road, or an open block's ground
          const ye = probe(clamp(x, minX + 1e-3, maxX - 1e-3), clamp(z, minZ + 1e-3, maxZ - 1e-3));
          out.region = -1;
          return (ye == null ? P.yRoad : ye) * (1 - dOut / skirt);
        }
        return dOut < skirt ? P.yRoad * (1 - dOut / skirt) : null;
      }
      const bi = bracket(X, x, NX), bj = bracket(Z, z, NZ);
      const KB = MASK ? blocks[cellBlock[bi * NZ + bj]] : null;
      const x0 = KB ? KB.vx0 : bx0[bi], x1 = KB ? KB.vx1 : bx1[bi], z0 = KB ? KB.vz0 : bz0[bj], z1 = KB ? KB.vz1 : bz1[bj];
      const HX = (x1 - x0) * 0.5, HZ = (z1 - z0) * 0.5;
      const px = x - (x0 + x1) * 0.5, pz = z - (z0 + z1) * 0.5;
      const ax = px < 0 ? -px : px, az = pz < 0 ? -pz : pz;
      // the corner of the block this point is nearest: that junction's return
      // (a merged block's corners are the junctions past its outer cells)
      const ji = KB ? (px > 0 ? KB.bi1 + 1 : KB.bi0) : bi + (px > 0 ? 1 : 0), jj = KB ? (pz > 0 ? KB.bj1 + 1 : KB.bj0) : bj + (pz > 0 ? 1 : 0);
      const Rc = RJ[ji * NZ1 + jj];
      const qx = ax - (HX - Rc), qz = az - (HZ - Rc);
      let sd, corner = false;
      if (qx > 0 && qz > 0) { sd = Math.sqrt(qx * qx + qz * qz) - Rc; corner = true; }
      else sd = (ax - HX > az - HZ ? ax - HX : az - HZ);
      if (sd > 0) { out.region = 0; return P.yRoad; }
      const d = -sd;
      out.d = d;
      const ox = ax - (HX - FW), oz = az - (HZ - FW);
      const dl = (ox > 0 && oz > 0) ? Math.sqrt(ox * ox + oz * oz) : (ox > oz ? ox : oz);
      if (dl <= 0) { out.region = 2; return P.yLot; }
      out.region = 1;
      let y = P.yLot + (P.yWalk - P.yLot) * sstep(dl / P.backRun);
      if (corner) {
        const rs = cornerDrops.get(ckey(ji, jj, px > 0 ? -1 : 1, pz > 0 ? -1 : 1));
        if (rs) {
          const dl2 = dropCorner(rs, Math.atan2(qz, qx));
          if (dl2 > 0) { const f = profile(d, dl2, P.rampLip, P.rampRun); if (f < y) y = f; }
        }
      } else {
        const dvs = KB ? KB.drives : drives[bi * NZ + bj];
        if (dvs) {
          let face, along;
          if (ax - HX >= az - HZ) { face = px > 0 ? "x+" : "x-"; along = z; } else { face = pz > 0 ? "z+" : "z-"; along = x; }
          for (let q = 0; q < dvs.length; q++) {
            const dv = dvs[q];
            if (face !== dv.face) continue;
            const dist = Math.abs(along - dv.at) - dv.half;
            const delta = dist <= 0 ? 1 : 1 - sstep(dist / dv.flare);
            if (delta > 0) { const f = profile(d, delta, P.driveLip, P.driveRun); if (f < y) y = f; }
          }
        }
      }
      return y;
    }
    function heightAt(x, z) { return probe(x, z); }
    function regionAt(x, z) { probe(x, z); return out.region; }
    // distance from a road point to the nearest kerb line (build time only)
    function kerbDist(x, z) {
      const ci = bracket(X, x, NX), cj = bracket(Z, z, NZ);
      let best = 99;
      for (let bi = ci - 1; bi <= ci + 1; bi++) for (let bj = cj - 1; bj <= cj + 1; bj++) {
        if (bi < 0 || bj < 0 || bi >= NX || bj >= NZ) continue;
        // (the nearest corner's own return; a merged block's corners are the
        // junctions past its outer cells)
        let B, Rc;
        if (MASK) {
          const K = blocks[cellBlock[bi * NZ + bj]];
          B = { cx: (K.vx0 + K.vx1) / 2, cz: (K.vz0 + K.vz1) / 2, HX: (K.vx1 - K.vx0) / 2, HZ: (K.vz1 - K.vz0) / 2 };
          Rc = Rat(x > B.cx ? K.bi1 + 1 : K.bi0, z > B.cz ? K.bj1 + 1 : K.bj0);
        } else {
          B = blockRect(bi, bj);
          Rc = Rat(bi + (x > B.cx ? 1 : 0), bj + (z > B.cz ? 1 : 0));
        }
        const px = Math.abs(x - B.cx), pz = Math.abs(z - B.cz);
        const qx = px - (B.HX - Rc), qz = pz - (B.HZ - Rc);
        const sd = (qx > 0 && qz > 0) ? Math.sqrt(qx * qx + qz * qz) - Rc : Math.max(px - B.HX, pz - B.HZ);
        if (sd < best) best = sd;
      }
      return Math.max(0, best);
    }

    /* WHO GIVES WAY AT EACH JUNCTION (ctx.junctionControl(i, j), the host's
       call; a grid that says nothing is signalled everywhere, as it was):
         { kind: "signal" }               lights, a stop bar on every approach
         { kind: "stop", minor: "x"|"z" } a minor street meets a major one: a
             STOP sign and a stop bar on the minor approaches only ("x" = the
             street that runs along x stops, i.e. a horizontal line j; "z" =
             the one along z); the major road runs through
         { kind: "bend" }                 two legs of one road turning a
             corner: nothing to give way to, no bar, the lines curve round */
    const SIGNAL = { kind: "signal" };
    const CTL = [];
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      const c = ctx.junctionControl ? ctx.junctionControl(i, j) : null;
      CTL[i * NZ1 + j] = c && (c.kind === "stop" || c.kind === "bend") ? c : SIGNAL;
    }
    function controlAt(i, j) { return CTL[clamp(i, 0, NX) * NZ1 + clamp(j, 0, NZ)] || SIGNAL; }
    // does traffic arriving at junction (i, j) along this axis meet a stop bar?
    // (vertical = it drives along z, on a street of the x lines)
    function stopsAt(i, j, vertical) {
      const c = controlAt(i, j);
      return c.kind === "signal" || (c.kind === "stop" && c.minor === (vertical ? "z" : "x"));
    }

    return {
      X: X, Z: Z, N: NX, NX: NX, NZ: NZ, ROAD: ROAD, BLK: ctx.BLK, step: X.length > 1 ? X[1] - X[0] : 0,
      h: h, hx: hx, hz: hz, FW: FW, R: R, S: S, SX: SX, SZ: SZ, Rat: Rat, controlAt: controlAt, stopsAt: stopsAt,
      laneW: laneW, nL: nL, lanesX: lanesX, lanesZ: lanesZ, laneWX: laneWX, laneWZ: laneWZ,
      medHalf: medHalf, isAve: isAve,
      cw0: cw0, cw1: cw1, stop0: stop0, stop1: stop1,
      cwNear: cwNear, cwFar: cwFar, stopNear: stopNear, stopFar: stopFar, xw: xw,
      minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, skirt: skirt, apron: apron,
      ALPHA: ALPHA, CA: CA, SA: SA, K45: K45, E: E, M: M, ELAST: ELAST, fa: fa, dOf: dOf, rayEnd: rayEnd,
      aA0: aA0, aA1: aA1, aB0: aB0, aB1: aB1, crosswalks: crosswalks,
      cwA: cwA, cwB: cwB, legA: legA, legB: legB, blockAt: blockAt, blockRect: blockRect,
      cornerDrops: cornerDrops, ckey: ckey, dropCorner: dropCorner, drives: drives,
      MASK: MASK, segX: segX, segZ: segZ, blocks: blocks, blockOf: blockOf, anyLeg: anyLeg, realJ: realJ, drivesOf: drivesOf,
      heightAt: heightAt, regionAt: regionAt, kerbDist: kerbDist,
    };
  }

  /* ==================================================================
     MESH ACCUMULATOR — flat arrays, winding solved per triangle.
     ================================================================== */
  function Acc(opts) {
    this.pos = []; this.uv = []; this.col = opts && opts.color ? [] : null;
    this.lane = opts && opts.lane ? [] : null;
    this.nrm = opts && opts.normals ? [] : null;
    this.idx = [];
  }
  Acc.prototype.v = function (x, y, z, u, v, c, lane, n) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.uv.push(u, v);
    if (this.col) this.col.push(c == null ? 1 : c, c == null ? 1 : c, c == null ? 1 : c);
    if (this.lane) { if (lane) this.lane.push(lane[0], lane[1], lane[2]); else this.lane.push(0, 99, 0); }
    if (this.nrm) { if (n) this.nrm.push(n[0], n[1], n[2]); else this.nrm.push(0, 1, 0); }
    return i;
  };
  // triangle facing `up` (+y) or, for vertical faces, facing (nx,nz)
  Acc.prototype.t = function (a, b, c, nx, ny, nz) {
    const p = this.pos;
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
    if (wx * wx + wy * wy + wz * wz < 1e-14) return;         // degenerate (zero-width dup station)
    const dot = nx == null ? wy : wx * nx + wy * (ny || 0) + wz * nz;
    if (dot < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  };
  Acc.prototype.q = function (a, b, c, d, nx, ny, nz) { this.t(a, b, c, nx, ny, nz); this.t(a, c, d, nx, ny, nz); };
  Acc.prototype.geo = function (THREE, computeNormals) {
    if (!this.idx.length) return null;
    const mob = !!CBZ.isMobileDevice;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    if (this.col) {
      if (mob) {
        const cArr = new Uint8Array(this.col.length);
        for (let i = 0; i < this.col.length; i++) cArr[i] = Math.max(0, Math.min(255, Math.round(this.col[i] * 255)));
        g.setAttribute("color", new THREE.BufferAttribute(cArr, 3, true));
      } else {
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.col), 3));
      }
    }
    if (this.lane) g.setAttribute("asphaltLane", new THREE.BufferAttribute(new Float32Array(this.lane), 3));
    const n = this.pos.length / 3;
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    if (this.nrm && !computeNormals) {
      if (mob) {
        const nArr = new Int8Array(this.nrm.length);
        for (let i = 0; i < this.nrm.length; i++) nArr[i] = Math.max(-127, Math.min(127, Math.round(this.nrm[i] * 127)));
        g.setAttribute("normal", new THREE.BufferAttribute(nArr, 3, true));
      } else {
        g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
      }
    } else {
      g.computeVertexNormals();
      if (mob && g.attributes.normal) {
        const srcN = g.attributes.normal.array;
        const nArr = new Int8Array(srcN.length);
        for (let i = 0; i < srcN.length; i++) nArr[i] = Math.max(-127, Math.min(127, Math.round(srcN[i] * 127)));
        g.setAttribute("normal", new THREE.BufferAttribute(nArr, 3, true));
      }
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  };

  /* ==================================================================
     TEXTURES — small sRGB canvases, deterministic.
     ================================================================== */
  function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function texOf(THREE, c, wrap) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = wrap === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;      // authored sRGB: decode it
    // a phone: PHONE_ANISO (config.js; it was 1, and the footway, read at a grazing angle from head height, smeared two metres out)
    try { if (CBZ.renderer && CBZ.renderer.capabilities) t.anisotropy = Math.min(CBZ.deviceClass === "phone" ? Math.max(1, +CBZ.CONFIG.PHONE_ANISO || 1) : 8, CBZ.renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
    return t;
  }
  function lcg(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function speckle(g, w, h, n, rnd, base, amp, size) {
    for (let i = 0; i < n; i++) {
      const v = base + (rnd() - 0.5) * amp;
      g.fillStyle = "rgb(" + v + "," + v + "," + (v - 3) + ")";
      g.globalAlpha = 0.25 + rnd() * 0.5;
      g.fillRect(rnd() * w, rnd() * h, size, size);
    }
    g.globalAlpha = 1;
  }
  // footway: 4 slabs of 1.5 m along u (6 m period), one 1.5 m slab across v
  // (whoever lays it divides the walk's depth into whole slabs: slabsAcross)
  function footwayCanvas() {
    const c = canvas(512, 128), g = c.getContext("2d"), rnd = lcg(71);
    // CONCRETE GREY, NOT PAPER. At ~150 sRGB these slabs washed out to a flat
    // near-white under the city's sun + hemisphere (the Lambert sum runs well
    // over 1), so the footway read as an untextured placeholder slab next to
    // the asphalt. ~122 lands a sunlit slab at the grey real broom-finished
    // concrete photographs at, and leaves headroom for the joints, stains and
    // wear below to actually show.
    const tones = [124, 118, 128, 121];
    for (let s = 0; s < 4; s++) {
      const t = tones[s];
      g.fillStyle = "rgb(" + t + "," + (t - 2) + "," + (t - 7) + ")";
      g.fillRect(s * 128, 0, 128, 128);
      // trowel mottle
      for (let i = 0; i < 26; i++) {
        g.globalAlpha = 0.05 + rnd() * 0.06;
        g.fillStyle = rnd() < 0.5 ? "#6f6a62" : "#c4bfb4";
        const r = 8 + rnd() * 26;
        g.beginPath(); g.arc(s * 128 + rnd() * 128, rnd() * 128, r, 0, 6.3); g.fill();
      }
      g.globalAlpha = 1;
    }
    speckle(g, 512, 128, 2600, rnd, 108, 64, 1.5);
    // broom finish: fine streaks ACROSS the walk (v), the grain a real
    // footway carries and a flat fill never does
    for (let i = 0; i < 420; i++) {
      g.globalAlpha = 0.05 + rnd() * 0.07;
      g.fillStyle = rnd() < 0.5 ? "#5e5a54" : "#9c978e";
      g.fillRect(rnd() * 512, rnd() * 128, 0.8, 10 + rnd() * 34);
    }
    g.globalAlpha = 1;
    // old drip / rust stains
    for (let i = 0; i < 5; i++) {
      const sx = rnd() * 512, sy = rnd() * 128, r = 10 + rnd() * 22;
      const gr = g.createRadialGradient(sx, sy, 1, sx, sy, r);
      gr.addColorStop(0, "rgba(64,58,50,0.22)"); gr.addColorStop(1, "rgba(64,58,50,0)");
      g.fillStyle = gr; g.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    // a hairline crack in one slab, gum spots in another
    g.strokeStyle = "rgba(52,49,45,0.6)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(290, 8); g.lineTo(304, 44); g.lineTo(298, 80); g.lineTo(312, 122); g.stroke();
    g.beginPath(); g.moveTo(40, 128); g.lineTo(52, 96); g.lineTo(47, 70); g.stroke();
    g.fillStyle = "rgba(60,58,56,0.35)";
    for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(20 + rnd() * 100, 20 + rnd() * 90, 1.5 + rnd() * 2, 0, 6.3); g.fill(); }
    // tooled joints between the 1.5 m slabs, with the trowelled edge beside them
    for (let s = 0; s <= 4; s++) {
      const x = s * 128;
      g.fillStyle = "rgba(70,66,60,0.30)"; g.fillRect(x - 5, 0, 10, 128);        // dirt caught along it
      g.fillStyle = "rgba(46,44,40,0.95)"; g.fillRect(x - 1.5, 0, 3, 128);       // the tooled joint (~1 cm)
      g.fillStyle = "rgba(168,163,154,0.45)"; g.fillRect(x + 2, 0, 1, 128);     // trowelled arris
    }
    // ... and along the walk: half a joint at each edge of the one slab across
    for (const y of [0, 128]) {
      g.fillStyle = "rgba(70,66,60,0.30)"; g.fillRect(0, y - 4, 512, 8);
      g.fillStyle = "rgba(46,44,40,0.90)"; g.fillRect(0, y - 1.2, 512, 2.4);
    }
    return c;
  }
  // how many slabs lie side by side across a walk `depth` metres deep
  function slabsAcross(depth) { return Math.max(1, Math.round(depth / 1.5)); }
  // kerb: top half = granite top (v 0..0.5), bottom half = sawn face; 4 x 1 m stones
  function kerbCanvas() {
    const c = canvas(256, 128), g = c.getContext("2d"), rnd = lcg(29);
    for (let s = 0; s < 4; s++) {
      const t = 148 + ((s * 37) % 11) - 5;      // granite: a shade lighter than the slabs, never white
      g.fillStyle = "rgb(" + t + "," + t + "," + (t - 4) + ")"; g.fillRect(s * 64, 0, 64, 64);
      const f = t - 16;
      g.fillStyle = "rgb(" + f + "," + (f - 1) + "," + (f - 5) + ")"; g.fillRect(s * 64, 64, 64, 64);
    }
    speckle(g, 256, 128, 2400, rnd, 140, 110, 1.2);
    // road grime on the lower face, tyre scuffs on the arris
    const gr = g.createLinearGradient(0, 64, 0, 128);
    gr.addColorStop(0, "rgba(40,38,36,0)"); gr.addColorStop(0.55, "rgba(40,38,36,0.18)"); gr.addColorStop(1, "rgba(28,27,26,0.55)");
    g.fillStyle = gr; g.fillRect(0, 64, 256, 64);
    g.fillStyle = "rgba(30,30,30,0.25)";
    for (let i = 0; i < 9; i++) g.fillRect(rnd() * 256, 58 + rnd() * 10, 6 + rnd() * 20, 2);
    g.fillStyle = "rgba(70,66,60,0.9)";
    for (let s = 0; s <= 4; s++) g.fillRect(s * 64 - 1, 0, 2, 128);
    g.fillStyle = "rgba(210,208,200,0.35)"; g.fillRect(0, 60, 256, 3);     // worn arris
    return c;
  }
  // tactile truncated domes on federal yellow, 6 x 6 per tile (0.36 m)
  function tactileCanvas() {
    const c = canvas(128, 128), g = c.getContext("2d");
    g.fillStyle = "rgb(206,160,34)"; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const x = 10.67 + i * 21.33, y = 10.67 + j * 21.33;
      const gr = g.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
      gr.addColorStop(0, "rgb(236,196,70)"); gr.addColorStop(0.7, "rgb(214,168,40)"); gr.addColorStop(1, "rgb(150,112,20)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 7.5, 0, 6.3); g.fill();
    }
    const rnd = lcg(5);
    for (let i = 0; i < 400; i++) { g.fillStyle = "rgba(60,50,30," + (0.05 + rnd() * 0.12) + ")"; g.fillRect(rnd() * 128, rnd() * 128, 2, 2); }
    return c;
  }
  // ironwork atlas: left = manhole, right = valve cover
  function ironCanvas() {
    const c = canvas(256, 128), g = c.getContext("2d"), rnd = lcg(9);
    g.fillStyle = "rgb(58,56,54)"; g.fillRect(0, 0, 256, 128);
    // manhole: rim ring, raised concentric rings + radial ribs, polished tops
    const cx = 64, cy = 64;
    g.fillStyle = "rgb(84,82,78)"; g.beginPath(); g.arc(cx, cy, 63, 0, 6.3); g.fill();
    g.fillStyle = "rgb(40,39,38)"; g.beginPath(); g.arc(cx, cy, 57, 0, 6.3); g.fill();
    g.fillStyle = "rgb(62,60,57)"; g.beginPath(); g.arc(cx, cy, 55, 0, 6.3); g.fill();
    g.strokeStyle = "rgb(96,93,88)"; g.lineWidth = 3;
    for (const r of [12, 24, 36, 48]) { g.beginPath(); g.arc(cx, cy, r, 0, 6.3); g.stroke(); }
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12); g.lineTo(cx + Math.cos(a) * 54, cy + Math.sin(a) * 54); g.stroke();
    }
    g.fillStyle = "rgb(34,33,32)"; g.fillRect(cx - 7, cy - 2, 14, 4);      // pick hole
    // valve cover
    const vx = 192, vy = 64;
    g.fillStyle = "rgb(88,84,78)"; g.beginPath(); g.arc(vx, vy, 62, 0, 6.3); g.fill();
    g.fillStyle = "rgb(52,50,47)"; g.beginPath(); g.arc(vx, vy, 52, 0, 6.3); g.fill();
    g.strokeStyle = "rgb(92,88,82)"; g.lineWidth = 4;
    for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(vx - 44, vy + k * 12); g.lineTo(vx + 44, vy + k * 12); g.stroke(); }
    // rust and wear
    for (let i = 0; i < 700; i++) {
      g.fillStyle = rnd() < 0.3 ? "rgba(110,62,30," + (0.1 + rnd() * 0.2) + ")" : "rgba(20,20,20," + (0.08 + rnd() * 0.15) + ")";
      g.fillRect(rnd() * 256, rnd() * 128, 2, 2);
    }
    return c;
  }
  // grime (multiplicative): left = oil blot, right = tyre streak. White = no change.
  function grimeCanvas() {
    const c = canvas(256, 128), g = c.getContext("2d"), rnd = lcg(333);
    g.fillStyle = "#fff"; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 9; i++) {
      const x = 64 + (rnd() - 0.5) * 50, y = 64 + (rnd() - 0.5) * 50, r = 14 + rnd() * 26;
      const gr = g.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, "rgba(90,90,96,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
    g.fillStyle = "#fff"; g.fillRect(126, 0, 4, 128);
    for (let k = 0; k < 3; k++) {
      const gr = g.createLinearGradient(130, 0, 256, 0);
      gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(70,70,74,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(130, k * 40 + 4, 126, 36);
    }
    const fade = g.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, "rgba(255,255,255,0.9)"); fade.addColorStop(0.25, "rgba(255,255,255,0)"); fade.addColorStop(0.75, "rgba(255,255,255,0)"); fade.addColorStop(1, "rgba(255,255,255,0.9)");
    g.fillStyle = fade; g.fillRect(130, 0, 126, 128);
    return c;
  }

  /* ==================================================================
     SHARED LOOK — the canvases and the non-road materials are the same
     stone, concrete and paint in every street this kit lays, so they are
     made once and shared: a town costs geometry, never another texture set
     or another shader program.
     ================================================================== */
  // lane arrows, 3 m long: polygons in (lateral, forward) metres
  const ARROWS = {
    through: [[[-0.13, 0], [0.13, 0], [0.13, 1.9], [-0.13, 1.9]], [[-0.45, 1.9], [0.45, 1.9], [0, 3.0]]],
    // lateral + = toward the kerb (a right turn), - = toward the centre line
    throughRight: [[[-0.13, 0], [0.13, 0], [0.13, 1.9], [-0.13, 1.9]], [[-0.45, 1.9], [0.45, 1.9], [0, 3.0]],
      [[0.13, 0.9], [0.62, 0.9], [0.62, 1.14], [0.13, 1.14]], [[0.62, 0.6], [0.62, 1.44], [1.18, 1.02]]],
  };
  // (the inner lane's: the same arrow seen in a mirror)
  ARROWS.throughLeft = ARROWS.throughRight.map(function (poly) { return poly.map(function (p) { return [-p[0], p[1]]; }); });

  // the street's own share of the one asphalt (a highway fades to it at the edge of town)
  function streetTone() {
    const A = CBZ.roadLook && CBZ.roadLook.asphalt && CBZ.roadLook.asphalt("street");
    return A && A.tint != null ? (A.tint & 255) / 255 : 1;
  }
  // THE yellow and THE white of every road (city/road_look.js). ColorManagement
  // is off: its hexes ARE the linear albedo
  function paintLinear() {
    const RP = (CBZ.roadLook && CBZ.roadLook.paint) || {};
    const rgb = function (h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; };
    return { white: rgb(RP.white != null ? RP.white : 0x999b98), yellow: rgb(RP.yellow != null ? RP.yellow : 0x9e660d) };
  }
  let _look = null;
  const _townRoadMats = new Map();
  function look(THREE) {
    if (_look) return _look;
    const footTex = texOf(THREE, footwayCanvas());
    const footMat = new THREE.MeshLambertMaterial({ map: footTex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
    const kerbTex = texOf(THREE, kerbCanvas());
    const kerbMat = new THREE.MeshLambertMaterial({ map: kerbTex, vertexColors: true });
    const tactTex = texOf(THREE, tactileCanvas());
    const tactMat = new THREE.MeshLambertMaterial({ map: tactTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -5 });
    // the 6 m footway canvas repeats its stains; city/cityground.js lays
    // world-space blots, gum and a 13/41 m mottle over it (and rain)
    if (CBZ.cityGround && CBZ.cityGround.dressPaving) CBZ.cityGround.dressPaving(footMat);
    function paintMat(r, g, b) {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -5 });
      m.color.setRGB(r, g, b);                   // LINEAR paint albedo, set explicitly
      if (CBZ.roadPaintWear) CBZ.roadPaintWear(m);
      return m;
    }
    const PL = paintLinear(), wl = PL.white, yl = PL.yellow;
    const white = paintMat(wl[0], wl[1], wl[2]), yellow = paintMat(yl[0], yl[1], yl[2]);
    const ironTex = texOf(THREE, ironCanvas(), false);
    const ironMat = new THREE.MeshLambertMaterial({ map: ironTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 });
    const grimeTex = texOf(THREE, grimeCanvas(), false);
    const grimeMat = new THREE.MeshBasicMaterial({ map: grimeTex, fog: false, toneMapped: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      // keep the canvas's own alpha, or the grime shows the page through as a pale patch
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -7 }); if (CBZ.smokeAir) CBZ.smokeAir.own(grimeMat);
    [footMat, kerbMat, tactMat, white, yellow, ironMat].forEach(function (m) { if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10); });
    _look = { footMat, kerbMat, kerbTex, tactMat, white, yellow, ironMat, grimeMat };
    return _look;
  }
  // THE ASPHALT. The downtown has its own (its shader origin and lane model);
  // every other street of a given lane model shares one, so twenty towns are
  // one program, not twenty.
  function asphalt(THREE, G, shared) {
    const key = G.laneW + "|" + G.nL;
    if (shared && _townRoadMats.has(key)) return _townRoadMats.get(key);
    const roadMat = CBZ.roadMat
      ? CBZ.roadMat({ color: 0xffffff, detailRepeat: 1, normalScale: 0.3 })
      : new THREE.MeshLambertMaterial({ color: 0xffffff });
    if (CBZ.asphaltDetail) {
      CBZ.asphaltDetail(roadMat, {
        origin: shared ? { x: 0, z: 0 } : { x: (G.minX + G.maxX) / 2, z: (G.minZ + G.maxZ) / 2 },
        lanes: { laneW: G.laneW, lanesPerDir: G.nL, median: 0 },   // u is median-relative already
        gutter: P.gutter, tone: streetTone(),
      });
    } else roadMat.color.setRGB(0.08, 0.08, 0.085);
    // The library's roughness map scatters metre-scale glossy blotches that
    // mirror the sky (the "camouflage" read at noon); the shader owns the
    // roughness variation here (polish, tar, oil), so drop the map.
    if (roadMat.roughnessMap) { roadMat.roughnessMap = null; roadMat.needsUpdate = true; }
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(roadMat, 0.10);
    if (shared) {
      // a town is laid over its own ground sheet (and a placer's pad) 2-3 cm
      // below the carriageway: one polygonOffset step keeps the asphalt in
      // front at any range (the paint, ironwork and grime sit further forward)
      roadMat.polygonOffset = true; roadMat.polygonOffsetFactor = -1; roadMat.polygonOffsetUnits = -2;
      _townRoadMats.set(key, roadMat);
    }
    return roadMat;
  }

  /* ==================================================================
     THE SURFACE REGISTRY — every street this kit lays answers the ground
     query. world.js's floor (groundHeightAt) asks CBZ.streetKit.heightAt,
     so a town's kerb is stepped up exactly like the downtown's. Reset when
     a new world is built (world.js lays the downtown first).
     ================================================================== */
  const surfaces = [];
  // hot path (every foot and wheel, every frame): a bounds reject per kit,
  // one probe for the kit that owns the point
  function floorAt(x, z) {
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const y = s.heightAt(x, z);
      if (y != null) return y;
    }
    return null;
  }
  function regionOf(x, z) {
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const r = s.regionAt(x, z);
      if (r !== -1) return r;
    }
    return -1;
  }

  /* ==================================================================
     BUILD
     ================================================================== */
  function build(ctx) {
    const THREE = window.THREE;
    const G = solve(ctx);
    const X = G.X, Z = G.Z, NX = G.NX, NZ = G.NZ, hx = G.hx, hz = G.hz, R = G.R, FW = G.FW, KT = P.kerbTop;
    const CA = G.CA, SA = G.SA, ALPHA = G.ALPHA, KN = ALPHA.length, M = G.M;
    const root = ctx.root;
    const Y = P.yRoad;
    const L = look(THREE);
    const tag = ctx.name || "street";
    const stats = { roadVerts: 0, footwayVerts: 0, kerbVerts: 0, paintQuads: 0, arrows: 0, crosswalks: 0, stopBars: 0,
      tMarks: 0, manholes: 0, valves: 0, grime: 0, ramps: 0, tactilePads: 0, driveways: 0, drawCalls: 0, blocks: G.blocks.length };
    const meshes = {};

    function finish(name, geo, material, opt) {
      if (!geo) return null;
      if (CBZ.isMobileDevice && CBZ.gpuOnlyAttrs) {
        if (opt && opt.decal) {
          CBZ.gpuOnlyAttrs(geo, ["position", "normal", "color", "uv", "index"]);
        } else {
          CBZ.gpuOnlyAttrs(geo, ["normal", "color", "uv", "asphaltLane"]);
        }
      }
      const m = new THREE.Mesh(geo, material);
      m.name = name;
      m.receiveShadow = true; m.castShadow = false;
      m.matrixAutoUpdate = false; m.updateMatrix();
      // A land floor is not disposable scenery (farcull) and not batchable.
      m.userData.terrain = true;
      if (opt && opt.decal) { m.userData.roadPaint = true; m.renderOrder = opt.order != null ? opt.order : 1; }
      if (opt && opt.surface) { m.userData.worldSurface = true; }
      root.add(m);
      meshes[name] = m;
      stats.drawCalls++;
      return m;
    }

    // ---------------------------------------------------------------
    // 1) THE ROAD: junction pieces (rings round each arc) + strips
    // ---------------------------------------------------------------
    const road = new Acc({ lane: true });
    function roadVert(x, z, ji, jj, strip) {
      // lane attribute: (u median-relative, e to kerb, w lane weight)
      let u, w = 1, ave, alongX = strip ? !strip.vertical : false;
      if (strip) { u = strip.vertical ? x - strip.line : z - strip.line; ave = strip.ave; }
      else {
        const dx = x - X[ji], dz = z - Z[jj];
        const sx = G.SX(ji, jj), sz = G.SZ(ji, jj);
        // which leg this point belongs to: past the diagonal of the box
        if (Math.abs(dz) * sx >= Math.abs(dx) * sz) { u = dx; w = clamp(1 - (sz - Math.abs(dz)) / 5, 0, 1); ave = G.isAve(ji); }
        else { u = dz; w = clamp(1 - (sx - Math.abs(dx)) / 5, 0, 1); ave = false; alongX = true; }
      }
      if (ave) u = (u < 0 ? -1 : 1) * Math.max(0, Math.abs(u) - G.medHalf);
      if (alongX) w = -w;                  // the sign says which way the street runs (materials.js asphaltDetail)
      const e = G.kerbDist(x, z);
      return road.v(x, Y, z, x * 0.25, z * 0.25, null, [u, e, w]);
    }
    const rowsA = new Map(), rowsB = new Map();     // quadrant key -> [vertex idx from kerb (e=0) to centre]
    const qkey = G.ckey;
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      if (G.MASK && !G.anyLeg(i, j)) continue;          // inside a merged block: no road here
      for (let sx = -1; sx <= 1; sx += 2) for (let sz = -1; sz <= 1; sz += 2) {
        const hasA = G.legA(j, sz, i), hasB = G.legB(i, sx, j);
        if (G.blockAt(i, j, sx, sz)) {
          // CORNER quadrant: a ray per arc station from the kerb to the
          // junction's centre lines, rings of constant distance from the kerb
          const Rq = G.Rat(i, j);
          const cx = X[i] + sx * G.SX(i, j), cz = Z[j] + sz * G.SZ(i, j);
          const grid = [];
          for (let k = 0; k < KN; k++) {
            const col = [];
            const kx = cx - sx * CA[k] * Rq, kz = cz - sz * SA[k] * Rq;
            const pe = G.rayEnd(i, j, sx, sz, k);
            const Ln = Math.hypot(pe[0] - kx, pe[1] - kz) || 1e-6;
            const ux = (pe[0] - kx) / Ln, uz = (pe[1] - kz) / Ln;
            for (let m = 0; m < M; m++) {
              let x, z;
              if (m === M - 1) { x = pe[0]; z = pe[1]; }
              else { const d = G.dOf(m, Ln); x = kx + ux * d; z = kz + uz * d; }
              col.push(roadVert(x, z, i, j, null));
            }
            grid.push(col);
          }
          for (let k = 0; k < KN - 1; k++) for (let m = 0; m < M - 1; m++) {
            road.q(grid[k][m], grid[k + 1][m], grid[k + 1][m + 1], grid[k][m + 1]);
          }
          rowsA.set(qkey(i, j, sx, sz), grid[0]);
          rowsB.set(qkey(i, j, sx, sz), grid[KN - 1]);
        } else {
          // RECTANGULAR quadrant: no block here (the grid's outer edge)
          const xs = [], zs = [];
          if (hasB) { for (let k = G.K45; k < KN; k++) xs.push(G.rayEnd(i, j, sx, sz, k)[0]); }
          else { for (let m = M - 1; m >= 0; m--) xs.push(m === M - 1 ? X[i] : X[i] + sx * (hx[i] - G.dOf(m, hx[i]))); }
          if (hasA) { for (let k = G.K45; k >= 0; k--) zs.push(G.rayEnd(i, j, sx, sz, k)[1]); }
          else { for (let m = M - 1; m >= 0; m--) zs.push(m === M - 1 ? Z[j] : Z[j] + sz * (hz[j] - G.dOf(m, hz[j]))); }
          const grid = [];
          for (let a = 0; a < xs.length; a++) { const col = []; for (let b = 0; b < zs.length; b++) col.push(roadVert(xs[a], zs[b], i, j, null)); grid.push(col); }
          for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < zs.length - 1; b++) road.q(grid[a][b], grid[a + 1][b], grid[a + 1][b + 1], grid[a][b + 1]);
          // rows facing the strips, ordered kerb/outer edge -> centre line
          if (hasA) rowsA.set(qkey(i, j, sx, sz), grid.map(function (col) { return col[zs.length - 1]; }).reverse());
          if (hasB) rowsB.set(qkey(i, j, sx, sz), grid[xs.length - 1].slice().reverse());
        }
      }
    }
    // strips between junction pieces
    function stripRows(rowNeg, rowPos) {         // (-side kerb..centre) + (centre..+side kerb)
      return rowNeg.concat(rowPos.slice(0, rowPos.length - 1).reverse());
    }
    const INNER = 4;                             // interior rows (shadow/tessellation)
    for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) {          // strips of road A (vertical line i)
      if (G.MASK && !G.segX(i, j)) continue;
      const lo = stripRows(rowsA.get(qkey(i, j, -1, 1)), rowsA.get(qkey(i, j, 1, 1)));
      const hi = stripRows(rowsA.get(qkey(i, j + 1, -1, -1)), rowsA.get(qkey(i, j + 1, 1, -1)));
      const strip = { vertical: true, line: X[i], ave: G.isAve(i) };
      const rows = [lo];
      for (let r = 1; r <= INNER; r++) {
        const f = r / (INNER + 1), row = [];
        for (let c = 0; c < lo.length; c++) {
          const x = road.pos[lo[c] * 3], z0 = road.pos[lo[c] * 3 + 2], z1 = road.pos[hi[c] * 3 + 2];
          row.push(roadVert(x, z0 + (z1 - z0) * f, 0, 0, strip));
        }
        rows.push(row);
      }
      rows.push(hi);
      for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < lo.length - 1; c++) road.q(rows[r][c], rows[r][c + 1], rows[r + 1][c + 1], rows[r + 1][c]);
    }
    for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) {          // strips of road B (horizontal line j)
      if (G.MASK && !G.segZ(j, i)) continue;
      const lo = stripRows(rowsB.get(qkey(i, j, 1, -1)), rowsB.get(qkey(i, j, 1, 1)));
      const hi = stripRows(rowsB.get(qkey(i + 1, j, -1, -1)), rowsB.get(qkey(i + 1, j, -1, 1)));
      const strip = { vertical: false, line: Z[j], ave: false };
      const rows = [lo];
      for (let r = 1; r <= INNER; r++) {
        const f = r / (INNER + 1), row = [];
        for (let c = 0; c < lo.length; c++) {
          const z = road.pos[lo[c] * 3 + 2], x0 = road.pos[lo[c] * 3], x1 = road.pos[hi[c] * 3];
          row.push(roadVert(x0 + (x1 - x0) * f, z, 0, 0, strip));
        }
        rows.push(row);
      }
      rows.push(hi);
      for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < lo.length - 1; c++) road.q(rows[r][c], rows[r][c + 1], rows[r + 1][c + 1], rows[r + 1][c]);
    }
    // THE APRON: the ring from the grid edge out (the downtown's runs to the
    // seawall line; a town's is only the skirt easing the road edge down to
    // its ground), sharing every edge vertex of the road so no crack opens.
    {
      const edge = { s: [], n: [], w: [], e: [] };
      const nv = road.pos.length / 3, eps = 1e-6;
      for (let v = 0; v < nv; v++) {
        const x = road.pos[v * 3], z = road.pos[v * 3 + 2];
        if (Math.abs(z - G.minZ) < eps) edge.s.push(v);
        if (Math.abs(z - G.maxZ) < eps) edge.n.push(v);
        if (Math.abs(x - G.minX) < eps) edge.w.push(v);
        if (Math.abs(x - G.maxX) < eps) edge.e.push(v);
      }
      const ap = new Map();
      function av(x, z, y) {
        const k = x.toFixed(4) + "," + z.toFixed(4);
        let i = ap.get(k);
        if (i == null) { i = road.v(x, y, z, x * 0.25, z * 0.25, null, [0, 99, 0]); ap.set(k, i); }
        return i;
      }
      const SK = G.skirt, AP = G.apron;
      const OFF = AP > SK + 0.05 ? [0, SK, AP] : [0, SK];
      const OUT = OFF[OFF.length - 1];
      function uniq(list, key) {
        list.sort(function (a, b) { return road.pos[a * 3 + key] - road.pos[b * 3 + key]; });
        const out = [];
        for (const v of list) if (!out.length || Math.abs(road.pos[out[out.length - 1] * 3 + key] - road.pos[v * 3 + key]) > 1e-5) out.push(v);
        return out;
      }
      function ring(fixed, x, z0, dir, horizontal) {
        // one column across the apron: the edge vertex (or an outside point) then the offsets
        const col = [];
        for (let r = 0; r < OFF.length; r++) {
          if (r === 0 && fixed != null) { col.push(fixed); continue; }
          col.push(horizontal ? av(x, z0 + dir * OFF[r], 0) : av(z0 + dir * OFF[r], x, 0));
        }
        return col;
      }
      // A MASKED GRID's edge is road only where a street meets it (a street
      // that runs on out of town, or a stretch of edge street); the rest is
      // the open side of a block, skirted by its own lot pad (lotPad). The
      // skirt runs along each road stretch, round a corner only where the
      // road holds that corner.
      if (G.MASK) {
        const quads = function (cols) { for (let c = 0; c < cols.length - 1; c++) for (let r = 0; r < OFF.length - 1; r++) road.q(cols[c][r], cols[c + 1][r], cols[c + 1][r + 1], cols[c][r + 1]); };
        const E0 = 1e-3;
        [["s", G.minZ, -1, true], ["n", G.maxZ, 1, true], ["w", G.minX, -1, false], ["e", G.maxX, 1, false]].forEach(function (sd) {
          const hz0 = sd[3], key = hz0 ? 0 : 2, e0 = sd[1], dir = sd[2];
          const inner = uniq(edge[sd[0]], key);
          const lo = hz0 ? G.minX : G.minZ, hi = hz0 ? G.maxX : G.maxZ;
          let run = [];
          const flush = function () {
            if (run.length < 2) { run = []; return; }
            const a0 = road.pos[run[0] * 3 + key], a1 = road.pos[run[run.length - 1] * 3 + key];
            const cols = [];
            if (hz0 && Math.abs(a0 - lo) < E0) { if (OUT > SK + 0.05) cols.push(ring(null, lo - OUT, e0, dir, true)); cols.push(ring(null, lo - SK, e0, dir, true)); }
            for (const v of run) cols.push(ring(v, road.pos[v * 3 + key], e0, dir, hz0));
            if (hz0 && Math.abs(a1 - hi) < E0) { cols.push(ring(null, hi + SK, e0, dir, true)); if (OUT > SK + 0.05) cols.push(ring(null, hi + OUT, e0, dir, true)); }
            quads(cols); run = [];
          };
          for (let q = 0; q < inner.length; q++) {
            const v = inner[q];
            if (run.length) {
              const a = road.pos[run[run.length - 1] * 3 + key], b = road.pos[v * 3 + key], m = (a + b) / 2;
              const isRoad = hz0 ? G.regionAt(m, e0 - dir * 0.02) === 0 : G.regionAt(e0 - dir * 0.02, m) === 0;
              if (!isRoad) flush();
            }
            run.push(v);
          }
          flush();
        });
      } else
      // south / north: full width incl. the corner squares
      [["s", G.minZ, -1], ["n", G.maxZ, 1]].forEach(function (sd) {
        const inner = uniq(edge[sd[0]], 0), z0 = sd[1], dir = sd[2];
        const cols = [];
        if (OUT > SK + 0.05) cols.push(ring(null, G.minX - OUT, z0, dir, true));
        cols.push(ring(null, G.minX - SK, z0, dir, true));
        for (const v of inner) cols.push(ring(v, road.pos[v * 3], z0, dir, true));
        cols.push(ring(null, G.maxX + SK, z0, dir, true));
        if (OUT > SK + 0.05) cols.push(ring(null, G.maxX + OUT, z0, dir, true));
        for (let c = 0; c < cols.length - 1; c++) for (let r = 0; r < OFF.length - 1; r++) road.q(cols[c][r], cols[c + 1][r], cols[c + 1][r + 1], cols[c][r + 1]);
      });
      if (!G.MASK) [["w", G.minX, -1], ["e", G.maxX, 1]].forEach(function (sd) {
        const inner = uniq(edge[sd[0]], 2), x0 = sd[1], dir = sd[2];
        const cols = [];
        for (const v of inner) cols.push(ring(v, road.pos[v * 3 + 2], x0, dir, false));
        for (let c = 0; c < cols.length - 1; c++) for (let r = 0; r < OFF.length - 1; r++) road.q(cols[c][r], cols[c + 1][r], cols[c + 1][r + 1], cols[c][r + 1]);
      });
    }
    stats.roadVerts = road.pos.length / 3;
    // THE MATERIAL: CBZ.roadMat (wet-weather driver) + the procedural asphalt
    const roadMat = asphalt(THREE, G, !!ctx.sharedMaterial);
    const roadMesh = finish(ctx.surfaceName || "mainland-city-surface", road.geo(THREE, false), roadMat, { surface: true });

    // ---------------------------------------------------------------
    // 2) BLOCKS: kerb + footway (+ ramps, aprons) per block perimeter
    // ---------------------------------------------------------------
    const foot = new Acc({ color: true });
    const kerb = new Acc({ color: true, normals: true });
    const tact = new Acc({});
    const SLABS = slabsAcross(FW - KT);
    const lotLoops = [];                         // per block: [{x,y,z}] back-edge loop
    // depth samples across a full-width (FW) footway; corners squeeze them
    const DS = [0, KT, 0.6, 0.9, KT + P.driveRun, FW - P.backRun, KT + P.rampRun, FW].filter(function (d) { return d <= FW; });
    DS.sort(function (a, b) { return a - b; });
    function depths(dmax) {
      const out = [];
      for (let k = 0; k < DS.length; k++) {
        const d = DS[k];
        const v = d <= KT ? d : KT + (d - KT) * (dmax - KT) / (FW - KT);
        if (out.length && v - out[out.length - 1] < 1e-4) continue;
        out.push(k === DS.length - 1 ? dmax : v);
      }
      return out;
    }
    function footTone(x, z) { return 0.94 + hsh(Math.floor(x / 1.5), Math.floor(z / 1.5), 41) * 0.1; }
    // (one pass per BLOCK: on a full grid a block is a cell, in the same order)
    for (let bk = 0; bk < G.blocks.length; bk++) {
      const BK = G.blocks[bk], bi = BK.bi0, bj = BK.bj0, ei = BK.bi1 + 1, ej = BK.bj1 + 1, op = BK.open;
      const dvs = (G.MASK ? BK.drives : G.drives[bi * NZ + bj]) || null;
      const segs = [];
      // corner helper: station list over alpha, in the requested direction
      function cornerSeg(ji, jj, sx, sz, forward) {
        const Rq = G.Rat(ji, jj);
        const cx = X[ji] + sx * G.SX(ji, jj), cz = Z[jj] + sz * G.SZ(ji, jj);
        const st = [];
        for (let n = 0; n < KN; n++) {
          const k = forward ? n : KN - 1 - n;
          const kx = cx - sx * CA[k] * Rq, kz = cz - sz * SA[k] * Rq;
          const rl = (Rq - FW) / Math.max(CA[k], SA[k]);
          st.push({ x: kx, z: kz, nx: sx * CA[k], nz: sz * SA[k], dmax: k === 0 || k === KN - 1 ? FW : Rq - rl,
            s: Rq * ALPHA[k], tone: 1.04, a: ALPHA[k], corner: G.ckey(ji, jj, sx, sz) });
        }
        return st;
      }
      // face helper: straight kerb from (x0,z0) to (x1,z1), inward normal (nx,nz)
      function faceSeg(x0, z0, x1, z1, nx, nz, face) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 1e-4) return [];
        const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
        const ts = [];
        const n = Math.max(1, Math.ceil(len / 0.8));
        for (let k = 0; k <= n; k++) ts.push(k * len / n);
        // every driveway on this face: [start, end] of its apron along the kerb
        const aprons = [];
        if (dvs) for (const dv of dvs) {
          if (dv.face !== face) continue;
          // apron edges get a duplicated station (crisp tone step)
          const along0 = nz !== 0 ? x0 : z0, sgn = nz !== 0 ? dx : dz;
          const tc = (dv.at - along0) * sgn;
          const dA = tc - dv.half - dv.flare, dB = tc + dv.half + dv.flare;
          if (dB < 0.2 || dA > len - 0.2) continue;                    // (a gate past the corner: not this face's)
          aprons.push([dA, dB]);
          [dA, dB, tc - dv.half, tc + dv.half].forEach(function (t) { if (t > 0 && t < len) ts.push(t); });
          stats.driveways++;
        }
        if (aprons.length) ts.sort(function (a, b) { return a - b; });
        function edgeOf(t) {             // 1 = an apron starts here, 2 = one ends here
          for (const a of aprons) { if (Math.abs(t - a[0]) < 1e-3) return 1; if (Math.abs(t - a[1]) < 1e-3) return 2; }
          return 0;
        }
        const st = [];
        for (let k = 0; k < ts.length; k++) {
          const t = ts[k], eg = edgeOf(t);
          if (k && Math.abs(t - ts[k - 1]) < 1e-3 && !eg) continue;
          let onApron = false;
          for (const a of aprons) if (t > a[0] + 1e-3 && t < a[1] - 1e-3) { onApron = true; break; }
          const base = { x: x0 + dx * t, z: z0 + dz * t, nx: nx, nz: nz, dmax: FW, s: t, a: -1, corner: -1 };
          if (eg) {
            // the boundary: one station outside the apron, one inside
            const inFirst = eg === 2;
            st.push(Object.assign({}, base, { tone: inFirst ? 1.12 : null }));
            st.push(Object.assign({}, base, { tone: inFirst ? null : 1.12 }));
          } else st.push(Object.assign({}, base, { tone: onApron ? 1.12 : null }));
        }
        return st;
      }
      const x0 = X[bi], x1 = X[ei], z0 = Z[bj], z1 = Z[ej];
      // each corner of the block is its own junction's return (a merged
      // block's corners are the junctions past its outer cells: bi/ei, bj/ej).
      // A street face that meets an open side runs straight out to the grid
      // edge; one that meets a street ends where that corner's arc ends
      // (X +- SX(i, j), the very sum cornerSeg starts the arc from)
      const fXm = !op.xm, fXp = !op.xp, fZm = !op.zm, fZp = !op.zp;
      const sW = fXm ? x0 + G.SX(bi, bj) : G.minX, sE = fXp ? x1 - G.SX(ei, bj) : G.maxX;     // south face
      const eS = fZm ? z0 + G.SZ(ei, bj) : G.minZ, eN = fZp ? z1 - G.SZ(ei, ej) : G.maxZ;     // east face
      const nE = fXp ? x1 - G.SX(ei, ej) : G.maxX, nW = fXm ? x0 + G.SX(bi, ej) : G.minX;     // north face
      const wN = fZp ? z1 - G.SZ(bi, ej) : G.maxZ, wS = fZm ? z0 + G.SZ(bi, bj) : G.minZ;     // west face
      // CCW loop: SW corner, south face, SE corner, east face, NE, north, NW, west
      if (fZm && fXm) segs.push(cornerSeg(bi, bj, 1, 1, true));
      if (fZm) segs.push(faceSeg(sW, z0 + hz[bj], sE, z0 + hz[bj], 0, 1, "z-"));
      if (fZm && fXp) segs.push(cornerSeg(ei, bj, -1, 1, false));
      if (fXp) segs.push(faceSeg(x1 - hx[ei], eS, x1 - hx[ei], eN, -1, 0, "x+"));
      if (fXp && fZp) segs.push(cornerSeg(ei, ej, -1, -1, true));
      if (fZp) segs.push(faceSeg(nE, z1 - hz[ej], nW, z1 - hz[ej], 0, -1, "z+"));
      if (fZp && fXm) segs.push(cornerSeg(bi, ej, 1, -1, false));
      if (fXm) segs.push(faceSeg(x0 + hx[bi], wN, x0 + hx[bi], wS, 1, 0, "x-"));
      const loop = [];
      for (const st of segs) {
        const fcols = [], kcols = [], fcolsFace = [];
        for (const s of st) {
          const ds = depths(s.dmax);
          const tone = s.tone != null ? s.tone : 1;
          // footway (d >= KT)
          const fc = [];
          for (const d of ds) {
            if (d < KT - 1e-6) continue;
            const x = s.x + s.nx * d, z = s.z + s.nz * d;
            const y = G.heightAt(x, z);
            // gutter spray darkens the slab by the kerb; splash-back grime
            // darkens the back edge where the walk meets the building line
            const kerbGrime = (1 - 0.13 * (1 - sstep((d - KT) / 0.7)))
              * (1 - 0.10 * sstep((d - (s.dmax - 0.55)) / 0.55));
            fc.push(foot.v(x, y, z, s.s / 6, (d - KT) / (FW - KT) * SLABS, tone * kerbGrime * footTone(x, z)));
          }
          fcols.push(fc);
          // kerb top band (0..KT)
          const yk0 = G.heightAt(s.x, s.z), xk1 = s.x + s.nx * KT, zk1 = s.z + s.nz * KT, yk1 = G.heightAt(xk1, zk1);
          kcols.push([
            kerb.v(s.x, yk0, s.z, s.s / 4, 0.53, 1, null, [0, 1, 0]),
            kerb.v(xk1, yk1, zk1, s.s / 4, 0.98, 1, null, [0, 1, 0]),
          ]);
          // kerb face: from under the road up to the kerb top, facing the road
          const fh = Math.max(0.005, yk0 - Y);
          fcolsFace.push([
            kerb.v(s.x, Y - 0.03, s.z, s.s / 4, 0.5 - Math.min(0.5, (fh + 0.03) / 0.32), 0.86, null, [-s.nx, 0, -s.nz]),
            kerb.v(s.x, yk0, s.z, s.s / 4, 0.5, 0.86, null, [-s.nx, 0, -s.nz]),
          ]);
          const last = fc[fc.length - 1];
          loop.push({ x: foot.pos[last * 3], y: foot.pos[last * 3 + 1], z: foot.pos[last * 3 + 2] });
        }
        for (let c = 0; c < st.length - 1; c++) {
          const A = fcols[c], B = fcols[c + 1];
          const n = Math.min(A.length, B.length);
          for (let r = 0; r < n - 1; r++) foot.q(A[r], B[r], B[r + 1], A[r + 1]);
          kerb.q(kcols[c][0], kcols[c + 1][0], kcols[c + 1][1], kcols[c][1]);
          const nx = -(st[c].nx + st[c + 1].nx) / 2, nz = -(st[c].nz + st[c + 1].nz) / 2;
          kerb.q(fcolsFace[c][0], fcolsFace[c + 1][0], fcolsFace[c + 1][1], fcolsFace[c][1], nx, 0, nz);
        }
        // tactile pad over the full-drop crosswalk landing on a corner
        if (st.length && st[0].corner >= 0) {
          const rs = G.cornerDrops.get(st[0].corner);
          if (rs) {
            for (const r of rs) {
              const cols = [];
              let s0 = null;
              for (const s of st) {
                if (s.a < r[0] - 1e-6 || s.a > r[1] + 1e-6) continue;
                const dd = Math.min(KT + P.tactile, s.dmax - 0.08);
                if (dd <= KT + 0.1) continue;
                if (s0 == null) s0 = s.s;
                const col = [];
                for (const d of [KT + 0.02, (KT + 0.02 + dd) / 2, dd]) {
                  const x = s.x + s.nx * d, z = s.z + s.nz * d;
                  col.push(tact.v(x, G.heightAt(x, z) + 0.004, z, Math.abs(s.s - s0) / 0.36, (d - KT) / 0.36));
                }
                cols.push(col);
              }
              for (let c = 0; c < cols.length - 1; c++) for (let rr = 0; rr < 2; rr++) tact.q(cols[c][rr], cols[c + 1][rr], cols[c + 1][rr + 1], cols[c][rr + 1]);
              if (cols.length > 1) { stats.tactilePads++; stats.ramps++; }
            }
          }
        }
      }
      // back-edge loop for the lot pad (drop exact duplicates)
      const clean = [];
      for (const p of loop) {
        const q = clean[clean.length - 1];
        if (q && Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.z - p.z) < 1e-6) continue;
        clean.push(p);
      }
      if (clean.length > 2 && Math.abs(clean[0].x - clean[clean.length - 1].x) < 1e-6 && Math.abs(clean[0].z - clean[clean.length - 1].z) < 1e-6) clean.pop();
      // a masked block's lot is its rectangle inside the footway's back edge
      // (the corner stations' back edge is that square corner too), out to
      // the grid edge on an open side
      if (G.MASK) {
        const lx0 = fXm ? x0 + hx[bi] + FW : G.minX, lx1 = fXp ? x1 - hx[ei] - FW : G.maxX;
        const lz0 = fZm ? z0 + hz[bj] + FW : G.minZ, lz1 = fZp ? z1 - hz[ej] - FW : G.maxZ;
        lotLoops[bk] = [{ x: lx0, y: P.yLot, z: lz0 }, { x: lx1, y: P.yLot, z: lz0 }, { x: lx1, y: P.yLot, z: lz1 }, { x: lx0, y: P.yLot, z: lz1 }];
      } else lotLoops[bi * NZ + bj] = clean;
    }
    stats.footwayVerts = foot.pos.length / 3;
    stats.kerbVerts = kerb.pos.length / 3;

    finish(tag + "-footway", foot.geo(THREE, true), L.footMat);
    finish(tag + "-kerb", kerb.geo(THREE, false), L.kerbMat);
    finish(tag + "-tactile", tact.geo(THREE, true), L.tactMat, { decal: true, order: 1 });

    // ---------------------------------------------------------------
    // 3) MARKINGS — US MUTCD, one merged mesh per colour
    // ---------------------------------------------------------------
    const white = new Acc({ color: true }), yellow = new Acc({ color: true });
    const PY = Y + 0.003;
    // a quad from four world points (winding fixed by Acc)
    function pquad(acc, pts, tone) {
      const a = acc.v(pts[0][0], PY, pts[0][1], 0, 0, tone), b = acc.v(pts[1][0], PY, pts[1][1], 1, 0, tone),
        c = acc.v(pts[2][0], PY, pts[2][1], 1, 1, tone), d = acc.v(pts[3][0], PY, pts[3][1], 0, 1, tone);
      acc.q(a, b, c, d); stats.paintQuads++;
    }
    // frame: origin (ox,oz), forward (fx,fz), lateral (rx,rz); rect in (lat,fwd)
    function frameRect(acc, F, l0, l1, f0, f1, tone) {
      if (!(f1 - f0 > 0.02) || !(l1 - l0 > 0.001)) return;
      function w(l, f) { return [F.ox + F.rx * l + F.fx * f, F.oz + F.rz * l + F.fz * f]; }
      pquad(acc, [w(l0, f0), w(l1, f0), w(l1, f1), w(l0, f1)], tone);
    }
    function frameTri(acc, F, a, b, c, tone) {
      function w(p) { return [F.ox + F.rx * p[0] + F.fx * p[1], F.oz + F.rz * p[0] + F.fz * p[1]]; }
      const A = w(a), B = w(b), C = w(c);
      const ia = acc.v(A[0], PY, A[1], 0, 0, tone), ib = acc.v(B[0], PY, B[1], 1, 0, tone), ic = acc.v(C[0], PY, C[1], 0, 1, tone);
      acc.t(ia, ib, ic);
    }
    function wornTone(x, z, salt) { const t = hsh(Math.round(x * 2), Math.round(z * 2), salt); return 0.72 + t * 0.28 - (t < 0.06 ? 0.25 : 0); }
    const bayMarks = [];                   // parking T-marks held for finishRed (ctx.deferBays)
    // widths and cadence from the shared contract (city/road_look.js)
    const RL = CBZ.roadLook || {};
    const LW = RL.line || 0.10, DASH = RL.dash || 3, CYCLE = RL.cycle || 12, HGAP = (RL.gapDouble || 0.10) / 2;
    const SOLID = 15;                      // solid lane line into the stop bar
    function dep0(hc) { return G.cwFar(hc) + 0.5; }   // lines resume 0.5 m past the crosswalk
    // one street, one block long: vertical = line li of X between Z[j0] and Z[j0+1]
    function stripInfo(vertical, li, j0) {
      return vertical
        ? { L0: X[li], T0: Z[j0], len: Z[j0 + 1] - Z[j0], hL: hx[li], hc0: hz[j0], hc1: hz[j0 + 1],
            lanes: G.lanesX[li], lw: G.laneWX[li], ave: G.isAve(li) }
        : { L0: Z[li], T0: X[j0], len: X[j0 + 1] - X[j0], hL: hz[li], hc0: hx[j0], hc1: hx[j0 + 1],
            lanes: G.lanesZ[li], lw: G.laneWZ[li], ave: false };
    }
    function paintStrip(vertical, li, j0) {
      const I = stripInfo(vertical, li, j0);
      const base = I.ave ? G.medHalf : 0;
      const len = I.len;
      // frame: lateral u along x (vertical) / z (horizontal), forward along the road
      const F = vertical ? { ox: I.L0, oz: I.T0, rx: 1, rz: 0, fx: 0, fz: 1 } : { ox: I.T0, oz: I.L0, rx: 0, rz: 1, fx: 1, fz: 0 };
      // (a masked grid: an end with no cross street is no junction, so no
      // stop bar there: the lines carry on through it, or out to the grid
      // edge where the street runs on out of town)
      const rl0 = !G.MASK || (vertical ? G.realJ(li, j0) : G.realJ(j0, li)), rl1 = !G.MASK || (vertical ? G.realJ(li, j0 + 1) : G.realJ(j0 + 1, li));
      const on0 = vertical ? G.segX(li, j0 - 1) : G.segZ(li, j0 - 1), on1 = vertical ? G.segX(li, j0 + 1) : G.segZ(li, j0 + 1);
      // the junctions at the strip's two ends, and whether each is a bend
      // (at a bend the lines run on to the curve's tangent and turn the
      // corner with it, city/streetkit.js bendLines below)
      const J0 = vertical ? [li, j0] : [j0, li], J1 = vertical ? [li, j0 + 1] : [j0 + 1, li];
      const bend0 = rl0 && G.controlAt(J0[0], J0[1]).kind === "bend", bend1 = rl1 && G.controlAt(J1[0], J1[1]).kind === "bend";
      const tan0 = I.hc0 + G.Rat(J0[0], J0[1]), tan1 = I.hc1 + G.Rat(J1[0], J1[1]);
      const y0 = !rl0 ? (on0 ? 0 : -I.hc0) : bend0 ? tan0 : G.stopNear(I.hc0);
      const y1 = !rl1 ? len + (on1 ? 0 : I.hc1) : len - (bend1 ? tan1 : G.stopNear(I.hc1));
      // centreline: double yellow (a solid yellow each side of the median on the avenues)
      const yo = I.ave ? base + 0.04 : HGAP;
      frameRect(yellow, F, yo, yo + LW, y0, y1, wornTone(F.ox, F.oz, 3));
      frameRect(yellow, F, -yo - LW, -yo, y0, y1, wornTone(F.ox, F.oz, 4));
      const edgeU = base + I.lanes * I.lw;
      const room = I.hL - P.gutter - 0.1;          // the kerb side of the gutter pan
      for (let s = -1; s <= 1; s += 2) {
        // side s travels +forward when fw > 0. Keep right (config.js
        // roadLaneSide): on a horizontal strip lateral +z carries +x traffic;
        // on a vertical strip lateral +x carries -z traffic.
        const fw = vertical ? -s : s;
        // the junction this side drives into, and whether it stops there: a
        // bend stops nobody, a STOP junction only its minor street, and an end
        // with no cross street (a masked grid) is no junction at all
        const rlEnd = fw > 0 ? rl1 : rl0;
        const JA = fw > 0 ? J1 : J0;
        const bar = rlEnd && G.stopsAt(JA[0], JA[1], vertical);
        const barNear = fw > 0 ? len - G.stopNear(I.hc1) : G.stopNear(I.hc0);
        const barFar = fw > 0 ? len - G.stopFar(I.hc1) : G.stopFar(I.hc0);
        const d0 = !rl0 ? y0 : bend0 ? tan0 : dep0(I.hc0), d1 = !rl1 ? y1 : len - (bend1 ? tan1 : dep0(I.hc1));
        // lane lines
        for (let k = 1; k < I.lanes; k++) {
          const u = s * (base + k * I.lw);
          // (no bar ahead: no solid run into it, the dashes go on to the
          // crosswalk; no junction ahead: they stop a metre short of the end)
          const solidA = !rlEnd ? (fw > 0 ? d1 : d0) : bar ? (fw > 0 ? barFar - SOLID : barFar) : (fw > 0 ? d1 + 1 : d0 - 1);
          const solidB = !rlEnd ? (fw > 0 ? d1 : d0) : bar ? (fw > 0 ? barFar : barFar + SOLID) : (fw > 0 ? d1 + 1 : d0 - 1);
          if (bar) frameRect(white, F, u - LW / 2, u + LW / 2, Math.max(d0, Math.min(solidA, solidB)), Math.min(d1, Math.max(solidA, solidB)), wornTone(F.ox + u, F.oz, 5));
          // dashes from the departure end
          const dep = fw > 0 ? d0 : d1;
          const nq = Math.ceil(len / CYCLE) + 1;
          for (let q = 0; q < nq; q++) {
            const a = fw > 0 ? dep + q * CYCLE : dep - q * CYCLE - DASH, b = a + DASH;
            if (fw > 0 ? b > solidA - 1 : a < solidB + 1) break;
            frameRect(white, F, u - LW / 2, u + LW / 2, a, b, wornTone(F.ox + u + a, F.oz + a, 6));
          }
        }
        // edge line (outside the travel lanes, parking beyond it) — only
        // where the street has a parking lane for it to separate
        const eu = s * (edgeU + LW / 2);
        if (edgeU + LW < room) frameRect(white, F, eu - LW / 2, eu + LW / 2, d0, d1, wornTone(F.ox + eu, F.oz, 7));
        // stop bar across the approach lanes, 0.6 m
        if (bar) {
          const u0 = s * (yo + LW + 0.05), u1 = s * Math.min(edgeU, room);
          frameRect(white, F, Math.min(u0, u1), Math.max(u0, u1), Math.min(barNear, barFar), Math.max(barNear, barFar), 0.92);
          stats.stopBars++;
        }
        // parking T-marks where a block (and so a kerb) lines this side
        const blk = vertical ? { bi: s > 0 ? li : li - 1, bj: j0 } : { bi: j0, bj: s > 0 ? li : li - 1 };
        const su0 = edgeU + LW, su1 = Math.min(edgeU + LW + 1.0, room);
        if (su1 - su0 > 0.3 && blk.bi >= 0 && blk.bi < NX && blk.bj >= 0 && blk.bj < NZ) {
          const a0 = I.hc0 + 6.5, a1 = len - I.hc1 - 6.5, BAY = 6.4;
          const nb = Math.floor((a1 - a0) / BAY);
          if (nb > 0) {
            const start = a0 + ((a1 - a0) - nb * BAY) / 2;
            const dvl = G.drivesOf(blk.bi, blk.bj);
            const faceHere = vertical ? (s > 0 ? "x-" : "x+") : (s > 0 ? "z-" : "z+");
            for (let b = 0; b <= nb; b++) {
              const t = start + b * BAY;
              let cut = false;
              if (dvl) for (const dv of dvl) if (dv.face === faceHere && Math.abs((I.T0 + t) - dv.at) < dv.half + dv.flare + 0.4) { cut = true; break; }
              if (cut) continue;
              const l0 = Math.min(s * su0, s * su1), l1 = Math.max(s * su0, s * su1);
              // (a downtown waits for its bus stops before it paints the bays:
              // finishRed below drops the ones a bus zone covers)
              if (ctx.deferBays) {
                const lm = (l0 + l1) / 2;
                bayMarks.push({ F: F, l0: l0, l1: l1, f0: t - 0.05, f1: t + 0.05,
                  x: F.ox + F.rx * lm + F.fx * t, z: F.oz + F.rz * lm + F.fz * t });
              } else frameRect(white, F, l0, l1, t - 0.05, t + 0.05, 0.85);
              stats.tMarks++;
            }
          }
        }
      }
    }
    /* THE BENDS. Where one road turns a corner (the downtown's four quay
       corners) there is nothing to stop for: its lines turn with it. Each
       runs on a quarter ellipse concentric with the kerb return, from one
       leg's tangent point to the other's (the strips above stop exactly
       there), so the double yellow and the edge lines are one line round
       the corner instead of two lines ending at a stop bar. */
    function arcBand(acc, cx, cz, sxL, szL, ax0, az0, ax1, az1, tone) {
      const N = 14;
      const p = function (t, ax, az) { return [cx - sxL * ax * Math.cos(t), cz - szL * az * Math.sin(t)]; };
      for (let k = 0; k < N; k++) {
        const t0 = k / N * Math.PI / 2, t1 = (k + 1) / N * Math.PI / 2;
        pquad(acc, [p(t0, ax0, az0), p(t1, ax0, az0), p(t1, ax1, az1), p(t0, ax1, az1)], tone);
      }
    }
    function bendLines(i, j) {
      const szL = G.legA(j, 1, i) ? 1 : -1, sxL = G.legB(i, 1, j) ? 1 : -1;   // the way each leg runs on
      const Rb = G.Rat(i, j), ax = hx[i] + Rb, az = hz[j] + Rb;           // centre line radii
      const cx = X[i] + sxL * ax, cz = Z[j] + szL * az;                   // the kerb return's centre
      const I = stripInfo(true, i, szL > 0 ? j : j - 1);
      const base = I.ave ? G.medHalf : 0, yo = I.ave ? base + 0.04 : HGAP;
      arcBand(yellow, cx, cz, sxL, szL, ax - yo - LW, az - yo - LW, ax - yo, az - yo, wornTone(cx, cz, 3));
      arcBand(yellow, cx, cz, sxL, szL, ax + yo, az + yo, ax + yo + LW, az + yo + LW, wornTone(cx, cz, 4));
      const edgeU = base + I.lanes * I.lw, room = I.hL - P.gutter - 0.1;
      if (edgeU + LW < room) {
        arcBand(white, cx, cz, sxL, szL, ax - edgeU - LW, az - edgeU - LW, ax - edgeU, az - edgeU, wornTone(cx, cz, 7));
        arcBand(white, cx, cz, sxL, szL, ax + edgeU, az + edgeU, ax + edgeU + LW, az + edgeU + LW, wornTone(cx + 1, cz, 7));
      }
      stats.bends = (stats.bends || 0) + 1;
    }
    if (ctx.markings !== false) {
      for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) if (G.segX(i, j)) paintStrip(true, i, j);
      for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) if (G.segZ(j, i)) paintStrip(false, j, i);
      // (a bend only where the strips stop at its tangents: a real junction)
      for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) if (G.controlAt(i, j).kind === "bend" && (!G.MASK || G.realJ(i, j))) bendLines(i, j);
    }
    // crosswalks (continental) + arrows, per junction leg
    /* WHAT A LANE'S ARROW SAYS IS WHAT ITS TRAFFIC DOES: a car goes straight
       on from either lane and keeps its lane round a corner (vehicles.js
       beginTurn), so the inner one is through-and-left, not left only. */
    function drawArrow(F, shape) {
      for (const poly of ARROWS[shape]) {
        if (poly.length === 4) { frameTri(white, F, poly[0], poly[1], poly[2], 0.9); frameTri(white, F, poly[0], poly[2], poly[3], 0.9); }
        else frameTri(white, F, poly[0], poly[1], poly[2], 0.9);
      }
      stats.arrows++;
    }
    // continental bars across a street of half width hL, 1.1 m pitch
    function bars(hL) { return Math.max(1, Math.floor((hL - 0.8) / 1.1)); }
    const midtown = ctx.isMidtown || function () { return false; };
    if (ctx.markings !== false) for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      // legs: road A (vertical) +/-z, road B (horizontal) +/-x
      for (const sg of [-1, 1]) {
        // crosswalk across road A on leg sg (bars run along z), clear of road B
        if (G.cwA(i, j, sg)) {
          const F = { ox: X[i], oz: Z[j], rx: 1, rz: 0, fx: 0, fz: sg }, nb = bars(hx[i]);
          for (let k = -nb; k <= nb; k++) frameRect(white, F, k * 1.1 - 0.25, k * 1.1 + 0.25, G.cwNear(hz[j]), G.cwFar(hz[j]), wornTone(X[i] + k, Z[j] + sg, 8));
          stats.crosswalks++;
        }
        if (G.cwB(i, j, sg)) {
          const F = { ox: X[i], oz: Z[j], rx: 0, rz: 1, fx: sg, fz: 0 }, nb = bars(hz[j]);
          for (let k = -nb; k <= nb; k++) frameRect(white, F, k * 1.1 - 0.25, k * 1.1 + 0.25, G.cwNear(hx[i]), G.cwFar(hx[i]), wornTone(X[i] + sg, Z[j] + k, 9));
          stats.crosswalks++;
        }
        // Midtown approach arrows: lanes that drive INTO this junction on leg sg
        if (midtown(i, j)) {
          if (G.legA(j, sg, i)) {
            // approaching from leg sg travelling -sg along z: keep right puts
            // those lanes on side s = +sg in x (heading -z, the driver's right is +x)
            const s = sg, ave = G.isAve(i), base = ave ? G.medHalf : 0, nLn = G.lanesX[i], lw = G.laneWX[i];
            const aBase = G.stopFar(hz[j]) + 3.0;
            for (let idx = 0; idx < nLn; idx++) {
              const u = s * (base + (idx + 0.5) * lw);
              const F = { ox: X[i] + u, oz: Z[j] + sg * (aBase + 3.0), rx: s, rz: 0, fx: 0, fz: -sg };
              drawArrow(F, idx === 0 ? "throughLeft" : (idx === nLn - 1 ? "throughRight" : "through"));
            }
          }
          if (G.legB(i, sg, j)) {
            const s = -sg, nLn = G.lanesZ[j], lw = G.laneWZ[j];
            const aBase = G.stopFar(hx[i]) + 3.0;
            for (let idx = 0; idx < nLn; idx++) {
              const u = s * ((idx + 0.5) * lw);
              const F = { ox: X[i] + sg * (aBase + 3.0), oz: Z[j] + u, rx: 0, rz: s, fx: -sg, fz: 0 };
              drawArrow(F, idx === 0 ? "throughLeft" : (idx === nLn - 1 ? "throughRight" : "through"));
            }
          }
        }
      }
    }
    finish(tag + "-paint-white", white.geo(THREE, true), L.white, { decal: true, order: 1 });
    finish(tag + "-paint-yellow", yellow.geo(THREE, true), L.yellow, { decal: true, order: 1 });

    // ---------------------------------------------------------------
    // 4) IRONWORK + GRIME — hash-seeded, merged
    // ---------------------------------------------------------------
    const iron = new Acc({});
    function disc(acc, x, z, y, r, u0, u1, seg) {
      const c = acc.v(x, y, z, (u0 + u1) / 2, 0.5);
      const ring = [];
      for (let k = 0; k < seg; k++) {
        const a = k / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        ring.push(acc.v(x + ca * r, y, z + sa * r, (u0 + u1) / 2 + ca * (u1 - u0) / 2, 0.5 + sa * 0.5));
      }
      for (let k = 0; k < seg; k++) acc.t(c, ring[k], ring[(k + 1) % seg]);
    }
    function ironStrip(vertical, li, j0) {
      const I = stripInfo(vertical, li, j0);
      const L0 = I.L0, T0 = I.T0;
      const s0 = G.stopFar(I.hc0) + 4, s1 = I.len - G.stopFar(I.hc1) - 4;
      const cnt = 1 + (hsh(L0, T0, 51) < 0.45 ? 1 : 0);
      if (s1 > s0) for (let q = 0; q < cnt; q++) {
        const t = s0 + hsh(L0 + q, T0, 52) * (s1 - s0);
        const s = hsh(L0, T0 + q, 53) < 0.5 ? -1 : 1, idx = Math.min(I.lanes - 1, hsh(L0 + q, T0 + q, 54) < 0.6 ? 0 : 1);
        const base = I.ave ? G.medHalf : 0;
        const u = s * (base + (idx + 0.5) * I.lw);
        const x = vertical ? L0 + u : T0 + t, z = vertical ? T0 + t : L0 + u;
        disc(iron, x, z, Y + 0.002, 0.38, 0, 0.5, 18); stats.manholes++;
      }
      // a water valve cover near the gutter
      if (hsh(L0, T0, 55) < 0.7 && I.len > 16) {
        const t = 8 + hsh(L0, T0, 56) * (I.len - 16), s = hsh(L0, T0, 57) < 0.5 ? -1 : 1;
        const u = s * (I.hL - 1.0);
        const x = vertical ? L0 + u : T0 + t, z = vertical ? T0 + t : L0 + u;
        disc(iron, x, z, Y + 0.002, 0.14, 0.5, 1.0, 10); stats.valves++;
      }
    }
    for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) if (G.segX(i, j)) ironStrip(true, i, j);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) if (G.segZ(j, i)) ironStrip(false, j, i);
    // a manhole in some junction boxes
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      if (G.MASK && !G.anyLeg(i, j)) continue;
      const bx = Math.min(hx[i], hz[j]) - 1.2;
      if (bx > 0.5 && hsh(X[i], Z[j], 58) < 0.4) {
        disc(iron, X[i] + (hsh(X[i], Z[j], 59) - 0.5) * 2 * Math.min(3, bx), Z[j] + (hsh(X[i], Z[j], 60) - 0.5) * 2 * Math.min(3, bx), Y + 0.002, 0.38, 0, 0.5, 18);
        stats.manholes++;
      }
    }
    finish(tag + "-ironwork", iron.geo(THREE, true), L.ironMat, { decal: true, order: 1 });

    // grime: oil where cars idle behind the stop bar, tyre marks at the bar
    const grime = new Acc({});
    function gquad(F, l0, l1, f0, f1, u0, u1) {
      function w(l, f) { return [F.ox + F.rx * l + F.fx * f, F.oz + F.rz * l + F.fz * f]; }
      const p = [w(l0, f0), w(l1, f0), w(l1, f1), w(l0, f1)];
      const a = grime.v(p[0][0], Y + 0.004, p[0][1], u0, 0), b = grime.v(p[1][0], Y + 0.004, p[1][1], u1, 0),
        c = grime.v(p[2][0], Y + 0.004, p[2][1], u1, 1), d = grime.v(p[3][0], Y + 0.004, p[3][1], u0, 1);
      grime.q(a, b, c, d); stats.grime++;
    }
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      if (G.MASK && !G.realJ(i, j)) continue;              // nobody stops where nothing crosses
      for (const sg of [-1, 1]) for (const axisA of [true, false]) {
        if (axisA ? !G.legA(j, sg, i) : !G.legB(i, sg, j)) continue;
        if (!G.stopsAt(i, j, axisA)) continue;   // nobody idles where nobody stops
        const s = axisA ? sg : -sg;              // the approach lanes' side (keep right)
        const nLn = axisA ? G.lanesX[i] : G.lanesZ[j], lw = axisA ? G.laneWX[i] : G.laneWZ[j];
        const stop1 = G.stopFar(axisA ? hz[j] : hx[i]);
        for (let idx = 0; idx < nLn; idx++) {
          const hk = hsh(X[i] * 3 + idx, Z[j] * 3 + sg, axisA ? 61 : 62);
          const base = axisA && G.isAve(i) ? G.medHalf : 0;
          const u = s * (base + (idx + 0.5) * lw);
          const F = axisA ? { ox: X[i] + u, oz: Z[j], rx: s, rz: 0, fx: 0, fz: sg } : { ox: X[i], oz: Z[j] + u, rx: 0, rz: s, fx: sg, fz: 0 };
          // oil blot where an idling car's engine sits (~2.5 m behind the bar)
          if (hk < 0.75) { const f = stop1 + 2.2 + hk * 1.6, r = 0.55 + hk * 0.5; gquad(F, -r, r, f - r, f + r, 0, 0.5); }
          // tyre marks: two dark streaks in the wheel paths
          if (hk > 0.45) {
            const f0 = stop1 + 0.3, f1 = f0 + 3 + hk * 5;
            gquad(F, -0.95, -0.7, f0, f1, 0.5, 1.0); gquad(F, 0.7, 0.95, f0, f1, 0.5, 1.0);
          }
        }
      }
    }
    finish(tag + "-grime", grime.geo(THREE, true), L.grimeMat, { decal: true, order: 2 });

    // ---------------------------------------------------------------
    // 5) RED KERB paint (hydrant fire lanes), merged; flushed by finishRed
    // ---------------------------------------------------------------
    const red = new Acc({});
    let redCount = 0;
    // a run of red kerb `len` metres long (a hydrant's fire lane is 4.2 m, a
    // bus zone the length of a bus and its run in) round the point (px, pz)
    function paintRedKerb(bi, bj, px, pz, len) {
      if (bi < 0 || bj < 0 || bi >= NX || bj >= NZ) return false;
      const B = G.blockRect(bi, bj);
      const bx = B.cx, bz = B.cz;
      const dx = px - bx, dz = pz - bz;
      const alongX = Math.abs(dz) * B.HX >= Math.abs(dx) * B.HZ;   // kerb runs along x (a z-face)
      const sgn = alongX ? (dz >= 0 ? 1 : -1) : (dx >= 0 ? 1 : -1);
      if (G.MASK) { const o = G.blocks[G.blockOf(bi, bj)].open; if (alongX ? (sgn > 0 ? o.zp : o.zm) : (sgn > 0 ? o.xp : o.xm)) return false; }   // no kerb on an open side
      const lim = (alongX ? B.HX : B.HZ) - R - 0.2;
      const half = Math.min(Math.max(2.1, (len || 4.2) / 2), lim - 0.2);
      if (lim < 2.3) return false;
      const c = clamp(alongX ? dx : dz, -lim + half, lim - half);
      const nIn = [alongX ? 0 : -sgn, alongX ? -sgn : 0];
      const cols = [];
      const nk = Math.max(12, Math.round(2 * half / 0.35)), stp = 2 * half / nk;
      for (let k = 0; k <= nk; k++) {
        const t = c - half + k * stp;
        const kx = alongX ? bx + t : bx + sgn * B.HX, kz = alongX ? bz + sgn * B.HZ : bz + t;
        const top0 = G.heightAt(kx + nIn[0] * 0.01, kz + nIn[1] * 0.01);
        const x2 = kx + nIn[0] * KT, z2 = kz + nIn[1] * KT;
        const out = 0.004;
        cols.push([
          red.v(kx - nIn[0] * out, Y + 0.01, kz - nIn[1] * out, 0, 0),
          red.v(kx - nIn[0] * out, top0 + 0.003, kz - nIn[1] * out, 0, 0),
          red.v(x2, G.heightAt(x2, z2) + 0.004, z2, 0, 0),
        ]);
      }
      for (let k = 0; k < cols.length - 1; k++) {
        red.q(cols[k][0], cols[k + 1][0], cols[k + 1][1], cols[k][1], -nIn[0], 0, -nIn[1]);
        red.q(cols[k][1], cols[k + 1][1], cols[k + 1][2], cols[k][2]);
      }
      redCount++;
      return true;
    }
    /* THE LATE PAINT, once the kerb furniture stands (world.js calls this
       after city/props.js). opts.busZones: [{ bi, bj, x, z, len, hx, hz }]
       the bus stops' zones (city/props.js): each one's kerb is painted red
       its whole length (no stopping, bus zone) and the parking bays a zone
       covers are not painted, so nobody is invited to park in it. */
    function finishRed(opts) {
      const zones = (opts && opts.busZones) || [];
      for (const zn of zones) if (paintRedKerb(zn.bi, zn.bj, zn.x, zn.z, zn.len)) stats.busZones = (stats.busZones || 0) + 1;
      if (bayMarks.length) {
        const bays = new Acc({ color: true });
        for (const m of bayMarks) {
          let inZone = false;
          for (const zn of zones) if (Math.abs(m.x - zn.x) < zn.hx && Math.abs(m.z - zn.z) < zn.hz) { inZone = true; break; }
          if (inZone) { stats.tMarksCut = (stats.tMarksCut || 0) + 1; continue; }
          frameRect(bays, m.F, m.l0, m.l1, m.f0, m.f1, 0.85);
        }
        bayMarks.length = 0;
        finish(tag + "-paint-bays", bays.geo(THREE, true), L.white, { decal: true, order: 1 });
      }
      const g = red.geo(THREE, true);
      if (!g) return null;
      const m = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -5 });
      m.color.setRGB(0.42, 0.035, 0.03);
      return finish(tag + "-red-kerb", g, m, { decal: true, order: 1 });
    }

    // ---------------------------------------------------------------
    // 6) LOT PADS — a fan to the footway's exact back-edge loop
    // ---------------------------------------------------------------
    function lotPad(acc, bi, bj, uvScale) {
      const loop = lotLoops[G.MASK ? G.blockOf(bi, bj) : bi * NZ + bj];
      if (!loop || loop.length < 3) return;
      const B = G.blockRect(bi, bj);
      // (a masked block's fan stands in its lot's own middle: an open side
      // makes the block rect bigger than the lot inside its footway)
      const cx = G.MASK ? (loop[0].x + loop[2].x) / 2 : B.cx, cz = G.MASK ? (loop[0].z + loop[2].z) / 2 : B.cz;
      const c = acc.v(cx, P.yLot, cz, cx * uvScale, cz * uvScale, 1);
      const ids = loop.map(function (p) { return acc.v(p.x, p.y, p.z, p.x * uvScale, p.z * uvScale, 1); });
      for (let k = 0; k < ids.length; k++) acc.t(c, ids[k], ids[(k + 1) % ids.length]);
      // AN OPEN SIDE eases down to the land past the grid edge (the road's
      // own skirt does the same at a street's end), so the lot is not a
      // 12 cm plate with an edge
      if (G.MASK) {
        const o = G.blocks[G.blockOf(bi, bj)].open, SK = G.skirt, y0 = 0.0;
        const lx0 = loop[0].x, lx1 = loop[2].x, lz0 = loop[0].z, lz1 = loop[2].z;
        const v = function (x, y, z) { return acc.v(x, y, z, x * uvScale, z * uvScale, 1); };
        if (o.zm) acc.q(v(lx0, P.yLot, lz0), v(lx1, P.yLot, lz0), v(lx1 + (o.xp ? SK : 0), y0, lz0 - SK), v(lx0 - (o.xm ? SK : 0), y0, lz0 - SK));
        if (o.zp) acc.q(v(lx1, P.yLot, lz1), v(lx0, P.yLot, lz1), v(lx0 - (o.xm ? SK : 0), y0, lz1 + SK), v(lx1 + (o.xp ? SK : 0), y0, lz1 + SK));
        if (o.xm) acc.q(v(lx0, P.yLot, lz1), v(lx0, P.yLot, lz0), v(lx0 - SK, y0, lz0 - (o.zm ? SK : 0)), v(lx0 - SK, y0, lz1 + (o.zp ? SK : 0)));
        if (o.xp) acc.q(v(lx1, P.yLot, lz0), v(lx1, P.yLot, lz1), v(lx1 + SK, y0, lz1 + (o.zp ? SK : 0)), v(lx1 + SK, y0, lz0 - (o.zm ? SK : 0)));
      }
    }
    function lotMesh(name, list, material, uvScale) {
      const acc = new Acc({});
      if (!list) {
        list = [];
        if (G.MASK) for (const B of G.blocks) list.push({ bi: B.bi0, bj: B.bj0 });
        else for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) list.push({ bi: bi, bj: bj });
      } else if (G.MASK) {
        // a block is padded once, whichever of its cells were named
        const seen = new Set();
        list = list.filter(function (l) { const k = G.blockOf(l.bi, l.bj); if (seen.has(k)) return false; seen.add(k); return true; });
      }
      for (const l of list) lotPad(acc, l.bi, l.bj, uvScale);
      if (CBZ.terrainFogScale && !(material.userData && material.userData._streetFog)) {
        CBZ.terrainFogScale(material, 0.10);
        material.userData = material.userData || {}; material.userData._streetFog = true;
      }
      return finish(name, acc.geo(THREE, true), material);
    }

    // every street this kit lays is part of the floor
    if (ctx.register !== false) {
      const sk = G.skirt;
      surfaces.push({ name: tag, minX: G.minX - sk, maxX: G.maxX + sk, minZ: G.minZ - sk, maxZ: G.maxZ + sk,
        heightAt: G.heightAt, regionAt: G.regionAt, solve: G, stats: stats });
    }

    /* THE LAID STREETS' SCRATCH GOES. Every accumulator above is a geometry by
       now, but the closures this returns (paintRedKerb, finishRed, lotMesh)
       share build()'s scope, so their plain number arrays (the road's alone
       5 MB a grid, 10 MB of them for downtown and its towns) lived as long as
       the street. Emptied here; `red` and lotLoops stay (the closures use them). */
    // (?cfg_BUILD_SCRATCH_DROP=0 keeps them, for the A/B)
    if (!(CBZ.CONFIG && CBZ.CONFIG.BUILD_SCRATCH_DROP === false)) for (const A of [road, foot, kerb, tact, white, yellow, iron, grime]) { A.pos = A.uv = A.idx = A.col = A.lane = A.nrm = null; }
    return {
      profile: P, solve: G, meshes: meshes, stats: stats, roadMaterial: roadMat,
      heightAt: G.heightAt, regionAt: G.regionAt,
      paintRedKerb: paintRedKerb, finishRed: finishRed, redCount: function () { return redCount; },
      lotMesh: lotMesh,
      roadMesh: roadMesh, kerbTexture: L.kerbTex,
    };
  }

  CBZ.streetKit = {
    profile: P, solve: solve, build: build,
    // a new world: forget the old one's streets (world.js, before the downtown)
    reset: function () { surfaces.length = 0; },
    surfaces: surfaces,
    // THE FLOOR: the street surface under (x,z) from whichever kit owns it,
    // or null where no street was laid
    heightAt: floorAt,
    regionAt: regionOf,
    // THE SHARED LOOK for streets this kit does not lay itself (city/
    // metro_ground.js: a metro's kilometres of street are the same asphalt,
    // footway, kerb and paint, never a second texture set or program)
    look: function () { return look(window.THREE); },
    slabsAcross: slabsAcross, arrows: ARROWS, paintLinear: paintLinear, streetTone: streetTone,
    sharedAsphalt: function (laneW, lanesPerDir) { return asphalt(window.THREE, { laneW: laneW || 3.6, nL: lanesPerDir || 2 }, true); },
  };
})();

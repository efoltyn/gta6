/* ============================================================
   race/race_venue.js — THE COLOSSEUM round the bullring.

   Everything off race_core's frame in (s,u), outside the SAFER wall:
     - the bowl: stands on EVERY side, 38 rows at a 33 deg rake in two
       tiers (a cross-aisle and vom wall between), seat rows with backs,
       aisles every 24 m, vomitories, the fascia sponsor band over the
       fence, a concourse and parapet on top, the outer wall to grade
     - the main grandstand carries two storeys of lit glass suites; the
       rest of the rim carries roof canopies between the light towers
     - the crowd: ~40k REAL people (13k on low): the CBZ.human mesh through
       entities/crowdgpu.js (baked seated / standing / cheering clips, mesh
       LODs near, impostors rendered from the same mesh far), seated in the
       rows, a share on their feet, cheering with state.excite
     - light towers with lamp banks + additive halos (no real lights:
       race_game owns the lighting; the pools are baked vertex brightness)
     - the S/F gantry (truss, 5-column start lights, flag stand + flagman,
       sponsor board), the scoring pylon, a four-sided infield video
       board, pit garages, war wagons, the hauler row, care + media
       buildings, flag poles, the main gate in the back of the main stand
     - `surroundings` (a child group the city embed can drop): the lot
       ring with parked cars and lamp posts, the far skyline + hills.

   API: CBZ.race.venue.build(THREE, core, {quality}) →
     { group, surroundings, update(dt, state), setLights(n, green), setPylon(numbers),
       setJumbo(text | canvas), anchors, outerU(s), mainEntrance, spec, dispose }
   CBZ.race.venue.spec(core) → { outerU(s), mainEntrance:{s,u}, gate, tunnel, height, mastHeight } (pure)
============================================================ */
(function (root) {
  "use strict";

  const TR = (typeof module !== "undefined" && module.exports && typeof require === "function")
    ? require("./race_track.js") : root.CBZ.race.track;
  const K = TR.kit;
  const { rng, canvas, tex, ltex, rgb, Mesher, Buckets, chunk, STAND, standSection, SUITES, inSuites, tunnelSpec, towerSpots, lightField, arcAt, signAtlas } = K;

  const CANOPY = { back: 8.0, front: 6.2, reach: 9.0, gap: 3 };   // heights above the concourse; reach inward of uTop; the gap left at a tower
  const SUITE_BANDS = [[0.9, "sign"], [3.2, "glass"], [0.6, "slab"], [3.2, "glass"], [0.8, "slab"]];   // fascia, glass, slab, glass, roof fascia
  const SUITE_H = SUITE_BANDS.reduce((a, b) => a + b[0], 0);
  const SUITE_LEAN = 0.6;                                          // the glass leans in this much over SUITE_H
  const MAST = { stand: 20, suite: 12 };                           // mast height above the deck it stands on
  const GATE = { hw: 6, h: 6.2 };                                  // the main gate opening in the back of the main stand
  const AISLE = { pitch: 24, hw: 0.65 };                           // a stair aisle every 24 m of mid-bowl arc
  const LAMP = { HW: 3.6, HH: 1.9 };                               // a lamp bank's half-width and half-height
  const HAULER = { TL: 16.2, TW: 1.3, Y0: 1.25, Y1: 4.1, gap: 3.5 };   // a transporter's trailer; the lane between it and its garage
  const PYLON_BACK = 14;                                           // the scoring pylon stands this far behind the garages
  const BOARD = { Y: 27, Hh: 4.6, Ww: 8.2 };                       // the video board over the infield
  const CARE = { s: -118, u: -40 }, MEDIA = { s: 120, u: -42 };    // the care centre and the media centre

  /* spec: the building's outside, a pure function of core (no THREE, no DOM).
     build() draws from the same numbers. */
  function spec(core) {
    const outerU = (s) => inSuites(core, s) ? STAND.uBack + SUITES.depth : STAND.uBack;
    let height = 0, mastHeight = 0; const o = {};
    for (let s = 0; s < core.DIMS.L; s += 2) {
      standSection(core, s, o);
      const top = inSuites(core, s) ? o.yConc + SUITES.lift + SUITE_H : o.yConc + CANOPY.back + 0.4;
      const mast = inSuites(core, s) ? o.yConc + SUITES.lift + SUITE_H + MAST.suite : o.yConc + MAST.stand;
      if (top > height) height = top; if (mast > mastHeight) mastHeight = mast;
    }
    return { outerU, mainEntrance: { s: 0, u: outerU(0) }, gate: GATE, tunnel: tunnelSpec(core), height: +height.toFixed(2), mastHeight: +(mastHeight + 2.5).toFixed(2) };
  }

  const TEAM = [0xd4202b, 0xf2b705, 0x1b4fd8, 0x111111, 0xf26a1b, 0x0f8a4a, 0xe8e8e8, 0x6a2bbd, 0x14b3c8, 0xa81b5c, 0x5a6470, 0x8bc21f].map(rgb);

  /* THE BOWL'S PAINT AND ITS PLAN, read by build() and by far(): one set of
     numbers, so the building and its stand-in cannot come apart. */
  const NAVY = [0.13, 0.2, 0.44], RED = [0.52, 0.09, 0.09], SLATE = [0.24, 0.27, 0.32], CONC = [0.66, 0.66, 0.63], FASCIA = [0.16, 0.19, 0.25], DARK = [0.035, 0.035, 0.04];
  function seatColour(core, s, tier) {                             // seat colours by stand
    const f = core.wrapS(s) / core.DIMS.L;
    if (f < 0.12 || f > 0.88) return NAVY;
    if (f > 0.38 && f < 0.62) return tier ? NAVY : SLATE;
    return tier ? NAVY : RED;
  }
  const PAINT = {
    outer: [0.55, 0.55, 0.53],
    suiteGlass: [[0.7, 0.57, 0.38], [0.62, 0.54, 0.41]], suiteSlab: [0.86, 0.86, 0.84], suiteRoof: [0.5, 0.5, 0.5], suiteEnd: [0.8, 0.8, 0.78],
    canopyTop: [0.62, 0.63, 0.65], canopyUnder: [0.3, 0.31, 0.33], canopyFront: [0.85, 0.85, 0.84], canopyBack: [0.5, 0.5, 0.5],
    mast: [0.5, 0.52, 0.55], bank: [0.16, 0.17, 0.19], lamp: [1, 0.97, 0.9],
    gateWarm: [0.95, 0.8, 0.55], gateSlab: [0.85, 0.85, 0.83], gatePier: [0.82, 0.82, 0.8],
    garageRoof: [0.55, 0.56, 0.58], garageBack: [0.7, 0.7, 0.68], garageFront: [0.84, 0.84, 0.82], garageAwning: [0.8, 0.8, 0.8],
    pitStrip: [0.58, 0.58, 0.56], haulerLane: [0.22, 0.22, 0.23], haulerRoof: [0.86, 0.86, 0.85],
    pylon: [0.08, 0.08, 0.09], pylonCrown: [0.86, 0.86, 0.84], pylonCap: [0.85, 0.12, 0.12],
    boardMast: [0.3, 0.31, 0.33], board: [0.07, 0.07, 0.08],
    careWall: [0.9, 0.9, 0.88], careBand: [0.75, 0.1, 0.1], careCoping: [0.8, 0.8, 0.78],
    media: [0.62, 0.64, 0.68], mediaRoof: [0.45, 0.47, 0.5], mediaGlass: [[0.7, 0.62, 0.48], [0.55, 0.62, 0.72]],
  };
  /* the sponsor boards on the fascia over the fence: [s, length along s, index] */
  function fasciaBoards(core) {
    const L = core.DIMS.L, F = {}, n = Math.floor((L + STAND.U0 * Math.PI * 2) / 13.5), th0 = core.T.H[0], out = [];
    let k = 0;
    for (let s = 3; s < L - 6; s += 0.5) {
      const arc = s + STAND.U0 * (core.frame(s, F).heading - th0);
      if (arc < k * ((L + STAND.U0 * Math.PI * 2) / n) + 3) continue;
      const k1 = 1 + STAND.U0 * Math.abs(core.frame(s, F).k);
      out.push([s, 9.2 / k1, k]);
      k++;
    }
    return out;
  }
  /* the canopies: one between each pair of towers, a gap at each tower, none over the suites: [s0, s1] */
  function canopySpans(core, spots) {
    const L = core.DIMS.L, F = {}, sorted = spots.map((p) => p.s).sort((a, b) => a - b), out = [];
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i], b = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + L;
      const gapA = CANOPY.gap / (1 + STAND.uBack * core.frame(a, F).k), gapB = CANOPY.gap / (1 + STAND.uBack * core.frame(b, F).k);
      const s0 = a + gapA, s1 = b - gapB;
      if (inSuites(core, s0) || inSuites(core, s1) || inSuites(core, (s0 + s1) / 2)) continue;
      out.push([s0, s1]);
    }
    return out;
  }
  /* a light tower: where its mast stands and ends, and its lamp bank's centre
     and axes (X along the stand, Z at the aim point on the track, Y = Z x X) */
  function towerPose(core, sp) {
    const SEC = standSection(core, sp.s, {}), F = {}, suite = inSuites(core, sp.s);
    const W3 = (u, y) => { core.toWorld(sp.s, u, y, F); return [F.x, F.y, F.z]; };
    const base = suite ? SEC.yConc + SUITES.lift + SUITE_H : SEC.yConc + STAND.PARA;
    const top = suite ? base + MAST.suite : SEC.yConc + MAST.stand;
    const p0 = W3(sp.u, base), p1 = W3(sp.u, top);
    const aim = W3(-1, core.surfaceY(sp.s, -1));
    const c = W3(sp.u - 2.2, top + 1.2), neck = W3(sp.u - 2.2, top + 0.2);
    let zx = aim[0] - c[0], zy = aim[1] - c[1], zz = aim[2] - c[2]; const zl = Math.hypot(zx, zy, zz); zx /= zl; zy /= zl; zz /= zl;
    core.frame(sp.s, F); const xx = F.tx, xz = F.tz;
    let yx = zy * xz - zz * 0, yy = zz * xx - zx * xz, yz = zx * 0 - zy * xx; const yl = Math.hypot(yx, yy, yz); yx /= yl; yy /= yl; yz /= yl;
    return { base, top, p0, p1, neck, c, X: [xx, 0, xz], Y: [yx, yy, yz], Z: [zx, zy, zz] };
  }
  /* its 18 lamps and its halo, as quads on those axes */
  function bankFace(TP) {
    const c = TP.c, xx = TP.X[0], xz = TP.X[2], yx = TP.Y[0], yy = TP.Y[1], yz = TP.Y[2], zx = TP.Z[0], zy = TP.Z[1], zz = TP.Z[2];
    const HW = LAMP.HW, HH = LAMP.HH, lamps = [];
    const fc = [c[0] + zx * 0.32, c[1] + zy * 0.32, c[2] + zz * 0.32];
    for (let a = 0; a < 6; a++) for (let b = 0; b < 3; b++) {
      const ox = -HW + 0.5 + a * (2 * HW - 1) / 5, oy = -HH + 0.45 + b * (2 * HH - 0.9) / 2, r = 0.42;
      const P = (dx, dy) => [fc[0] + xx * (ox + dx) + yx * (oy + dy), fc[1] + yy * (oy + dy), fc[2] + xz * (ox + dx) + yz * (oy + dy)];
      lamps.push([P(-r, -r), P(r, -r), P(r, r), P(-r, r)]);
    }
    const hc = [fc[0] + zx * 0.6, fc[1] + zy * 0.6, fc[2] + zz * 0.6], HX = 8, HY = 4.5;
    const Q = (dx, dy) => [hc[0] + xx * dx + yx * dy, hc[1] + yy * dy, hc[2] + xz * dx + yz * dy];
    return { lamps, halo: [Q(-HX, -HY), Q(HX, -HY), Q(HX, HY), Q(-HX, HY)] };
  }
  function garageSpan(core) { const PIT = core.PIT; return [PIT.boxS(0) - PIT.boxLen / 2 - 3, PIT.boxS(PIT.boxes - 1) + PIT.boxLen / 2 + 3]; }

  // ---- canvases ---------------------------------------------------------------------
  function haloTex(THREE) {
    const S = 128, cv = canvas(S, S); if (!cv) return null;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, "rgba(255,250,235,1)"); gr.addColorStop(0.18, "rgba(255,240,210,0.55)"); gr.addColorStop(0.5, "rgba(255,225,180,0.12)"); gr.addColorStop(1, "rgba(255,220,170,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return tex(THREE, cv, false);
  }
  function flagTex(THREE) {
    const cv = canvas(256, 64); if (!cv) return null;
    const g = cv.getContext("2d");
    const cols = ["#16b23c", "#f4d31c", "#f4f4f0"];
    cols.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 64, 0, 64, 64); });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) & 1 ? "#111" : "#f4f4f0"; g.fillRect(192 + i * 8, j * 8, 8, 8); }
    const t = tex(THREE, cv, false); t.repeat.set(0.25, 1); return t;
  }
  function skylineTex(THREE) {
    const W = 1024, H = 256;
    const t = ltex(THREE, W, H, function (g) {
    const R = rng(909);
    g.clearRect(0, 0, W, H);
    // far hills
    g.fillStyle = "#0f1420"; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, H * 0.52 - Math.sin(x * 0.006) * 26 - Math.sin(x * 0.021 + 1.3) * 12 - R() * 4);
    g.lineTo(W, H); g.closePath(); g.fill();
    // the town: low blocks, a few towers, lit windows
    let x = 0;
    while (x < W) {
      const w = 14 + R() * 40, tall = R() < 0.08, h = tall ? 70 + R() * 90 : 14 + R() * 40;
      g.fillStyle = R() < 0.5 ? "#0b0f18" : "#0d121c"; g.fillRect(x, H - 40 - h, w, h + 40);
      for (let wy = H - 40 - h + 5; wy < H - 30; wy += 6) for (let wx = x + 3; wx < x + w - 3; wx += 5) if (R() < 0.18) {
        g.fillStyle = R() < 0.7 ? "rgba(255,210,140,0.9)" : "rgba(190,215,255,0.8)"; g.fillRect(wx, wy, 2, 2);
      }
      x += w + (R() < 0.3 ? R() * 30 : 0);
    }
    // the glow of the stadium lights on the haze
    const gr = g.createLinearGradient(0, H * 0.3, 0, H);
    gr.addColorStop(0, "rgba(40,50,70,0)"); gr.addColorStop(1, "rgba(40,50,70,0.35)"); g.fillStyle = gr; g.fillRect(0, H * 0.3, W, H * 0.7);
    }, true, "race-skyline");
    if (!t) return null;
    t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(4, 1); return t;
  }
  function screenCanvas(w, h) { const cv = canvas(w, h); return cv; }

  // =====================================================================
  function* buildSteps(THREE, core, opts) {
    opts = opts || {};
    const hi = opts.quality !== "low";
    const D = core.DIMS, L = D.L, PIT = core.PIT;
    const SP = spec(core);
    const group = new THREE.Group(); group.name = "race_venue";
    const surroundings = new THREE.Group(); surroundings.name = "surroundings"; group.add(surroundings);
    const spots = towerSpots(core, hi ? 18 : 12);
    const lit = lightField(core, spots);
    const B = new Buckets({ lit }), BO = new Buckets({ lit });       // BO: surroundings
    const F = {}, F2 = {}, SEC = {};
    const up = [0, 1, 0], white = [1, 1, 1];
    const W3 = (s, u, y) => { core.toWorld(s, u, y, F); return [F.x, F.y, F.z]; };
    const nrm = (s) => { core.frame(s, F2); return [F2.nx, 0, F2.nz]; };
    const inw = (s) => { core.frame(s, F2); return [-F2.nx, 0, -F2.nz]; };
    const tan = (s) => { core.frame(s, F2); return [F2.tx, 0, F2.tz]; };
    B.get("glow", { lit: null }); B.get("halo", { lit: null }); BO.get("glow", { lit: null });
    /* a local frame for building props from their real parts: origin o (world),
       X and Z unit vectors on the ground, y up. x/z/y are metres in that frame. */
    function LF(o, X, Z) {
      const P = (x, z, y) => [o[0] + X[0] * x + Z[0] * z, o[1] + y, o[2] + X[2] * x + Z[2] * z];
      const V = (x, y, z) => [X[0] * x + Z[0] * z, y, X[2] * x + Z[2] * z];
      const f = {
        P, V, X, Z,
        // box: centre (x, z), bottom y, sizes w (along X), d (along Z), h
        box(me, x, z, y, w, d, h, col, opt) { me.boxv(P(x, z, y + h / 2), V(w / 2, 0, 0), [0, h / 2, 0], V(0, 0, d / 2), col, opt); },
        // a box from a centre and three local half-axes (for tilted parts)
        boxa(me, x, z, y, ax, ay, az, col) { me.boxv(P(x, z, y), V(ax[0], ax[1], ax[2]), V(ay[0], ay[1], ay[2]), V(az[0], az[1], az[2]), col); },
        beam(me, x0, z0, y0, x1, z1, y1, r, col, sides) { me.beam(P(x0, z0, y0), P(x1, z1, y1), r, col, sides); },
        quad(me, a, b, c, d, col, face, uvs) { me.quad(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), P(c[0], c[1], c[2]), P(d[0], d[1], d[2]), col, V(face[0], face[1], face[2]), uvs); },
        // a wheel / drum: a capped n-gon prism on an axis 'x' or 'z' (or 'y')
        wheel(me, x, z, y, r, wid, axis, col, hub, sides) {
          const A = axis === "x" ? V(1, 0, 0) : axis === "z" ? V(0, 0, 1) : [0, 1, 0], c = P(x, z, y), n = sides || 8;
          const p0 = [c[0] - A[0] * wid / 2, c[1] - A[1] * wid / 2, c[2] - A[2] * wid / 2], p1 = [c[0] + A[0] * wid / 2, c[1] + A[1] * wid / 2, c[2] + A[2] * wid / 2];
          me.beam(p0, p1, r, col, n);
          cap(me, p0, A, -1, r, col, n); cap(me, p1, A, 1, r, col, n);
          if (hub) { cap(me, [p0[0] - A[0] * 0.01, p0[1] - A[1] * 0.01, p0[2] - A[2] * 0.01], A, -1, r * 0.55, hub, n); cap(me, [p1[0] + A[0] * 0.01, p1[1] + A[1] * 0.01, p1[2] + A[2] * 0.01], A, 1, r * 0.55, hub, n); }
        },
      };
      return f;
    }
    // the end disc of a Mesher beam of n sides (same basis as Mesher.beam)
    function cap(me, c, A, sg, r, col, n) {
      let ux = 0, uy = 1, uz = 0; if (Math.abs(A[1]) > 0.9) { ux = 1; uy = 0; }
      let bx = A[1] * uz - A[2] * uy, by = A[2] * ux - A[0] * uz, bz = A[0] * uy - A[1] * ux;
      const bl = Math.hypot(bx, by, bz); bx /= bl; by /= bl; bz /= bl;
      const cx = by * A[2] - bz * A[1], cy = bz * A[0] - bx * A[2], cz = bx * A[1] - by * A[0];
      const off = n === 4 ? Math.PI / 4 : 0, face = [A[0] * sg, A[1] * sg, A[2] * sg], ring = [];
      for (let k = 0; k < n; k++) { const a = off + k / n * Math.PI * 2, co = Math.cos(a) * r, si = Math.sin(a) * r; ring.push([c[0] + bx * co + cx * si, c[1] + by * co + cy * si, c[2] + bz * co + cz * si]); }
      for (let k = 1; k < n - 1; k++) me.tri(ring[0], ring[k], ring[k + 1], col, face);
    }
    // a frame on the circuit at (s, u): X along the track, Z toward the track (out of the infield)
    const LFs = (s, u) => { core.frame(s, F2); const X = [F2.tx, 0, F2.tz], Z = [F2.nx, 0, F2.nz]; core.toWorld(s, u, 0, F); return LF([F.x, 0, F.z], X, Z); };
    // The race page only draws these. The open world consumes the same
    // pieces in circuit coordinates when the venue finishes streaming.
    const rooms = opts.walkable ? [] : null;
    function room(f, me, site) {
      const yaw = Math.atan2(-f.X[2], f.X[0]);
      function part(x, z, w, d, bottom, top, color, kind = "wall") {
        if (kind !== "glass" || !rooms) f.box(me, x, z, bottom, w, d, top - bottom, color);
        if (rooms) rooms.push({site,kind,p:f.P(x,z,0),yaw,w,d,bottom,top});
      }
      function flight(x, z, end, low, high, width, steps) {
        if (rooms) rooms.push({site,kind:"stairs",p:f.P(x,z,low),end:f.P(x,end,high),width,steps});
        const dz = (end-z)/steps, dy = (high-low)/steps;
        for (let i=0;i<steps;i++) f.box(me,x,z+(i+.5)*dz,low+i*dy,width,Math.abs(dz),dy,PAINT.mediaRoof);
        for (const sign of [-1,1]) {
          const side=x+sign*width*.48;
          f.beam(me,side,z,low+1,side,end,high+1,.035,STEEL);
          for (const t of [.05,.5,.95]) f.beam(me,side,z+(end-z)*t,low+(high-low)*t,side,z+(end-z)*t,low+(high-low)*t+1,.032,STEEL);
        }
      }
      return {part,flight};
    }

    const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const STEEL = [0.17, 0.18, 0.2], ALU = [0.66, 0.68, 0.7], TYRE = [0.05, 0.05, 0.055], BLACK = [0.07, 0.07, 0.08], CHROME = [0.8, 0.82, 0.85];

    /* THE WAR WAGON: the team's pit box behind the pit wall. A rolling tool
       cabinet on four casters with a tow bar, a bank of drawers facing the
       wall, a diamond-plate deck reached by a ladder, two seats for the crew
       chief and the engineer facing the stall, a desk with three monitors,
       a hand rail, four posts and a canopy with the team's colours and a
       sponsor, and a dish on top. Local frame: x along the wall, z away from
       it (the wall is at -z), origin on the ground in the middle. */
    function warWagon(me, gl, sgn, f, tc, sponsor) {
      const L2 = 1.65, W2 = 0.62, DECK = 1.6, body = shade(tc, 0.8), dark = shade(tc, 0.45);
      // casters and their forks, the chassis rails, the tow bar
      for (const x of [-1.35, 1.35]) for (const z of [-0.45, 0.45]) {
        f.wheel(me, x, z, 0.16, 0.16, 0.1, "z", TYRE, hi ? ALU : null, 8);
        f.box(me, x, z, 0.16, 0.08, 0.16, 0.24, STEEL);
      }
      for (const z of [-0.45, 0.45]) f.box(me, 0, z, 0.36, 3.2, 0.1, 0.1, STEEL);
      f.beam(me, 1.6, 0, 0.41, 2.35, 0, 0.36, 0.035, STEEL);
      f.wheel(me, 2.42, 0, 0.36, 0.07, 0.03, "y", STEEL, null, 6);
      // the cabinet: kick plate, the body, a top lip
      f.box(me, 0, 0, 0.46, 3.2, 1.16, 0.08, BLACK);
      f.box(me, 0, 0, 0.54, 3.2, 1.2, 1.0, body);
      f.box(me, 0, 0, 1.54, 3.3, 1.28, 0.06, ALU);                       // the deck (diamond plate)
      // drawers on the wall side: 3 banks of 4, aluminium fronts with pulls
      for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
        const x = -1.04 + c * 1.04, y = 0.6 + r * 0.235;
        f.box(me, x, -W2 - 0.015, y, 0.96, 0.03, 0.2, ALU);
        if (hi) f.box(me, x, -W2 - 0.04, y + 0.12, 0.42, 0.025, 0.03, BLACK);
      }
      // the far side: team panel with the sponsor on it
      f.box(me, 0, W2 + 0.01, 0.62, 3.0, 0.02, 0.84, dark);
      if (sponsor) f.quad(sgn, [-1.2, W2 + 0.025, 0.7], [1.2, W2 + 0.025, 0.7], [1.2, W2 + 0.025, 1.38], [-1.2, W2 + 0.025, 1.38], white, [0, 0, 1], signs.uvBL(sponsor));
      // the desk along the wall side: modesty panel, top, three monitors facing the seats
      f.box(me, 0, -W2 + 0.04, DECK, 3.1, 0.05, 0.72, dark);
      f.box(me, 0, -W2 + 0.2, DECK + 0.72, 3.1, 0.38, 0.04, BLACK);
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.95;
        f.beam(me, x, -W2 + 0.16, DECK + 0.76, x, -W2 + 0.16, DECK + 0.94, 0.025, BLACK);
        f.box(me, x, -W2 + 0.14, DECK + 0.94, 0.66, 0.05, 0.42, BLACK);
        gl.quad(f.P(x - 0.3, -W2 + 0.168, DECK + 0.97), f.P(x + 0.3, -W2 + 0.168, DECK + 0.97), f.P(x + 0.3, -W2 + 0.168, DECK + 1.33), f.P(x - 0.3, -W2 + 0.168, DECK + 1.33), c3[i], f.V(0, 0, 1));
      }
      // two crew seats on pedestals, facing the wall
      for (const x of [-0.6, 0.6]) {
        f.beam(me, x, 0.15, DECK + 0.06, x, 0.15, DECK + 0.5, 0.04, STEEL);
        f.box(me, x, 0.15, DECK + 0.5, 0.5, 0.48, 0.09, BLACK);
        f.boxa(me, x, 0.42, DECK + 0.9, [0.25, 0, 0], [0, 0.32, 0.05], [0, 0, 0.04], BLACK);
        if (hi) for (const e of [-0.27, 0.27]) f.box(me, x + e, 0.2, DECK + 0.68, 0.05, 0.36, 0.04, STEEL);
        if (hi) f.box(me, x, 0.02, DECK + 0.25, 0.4, 0.04, 0.03, STEEL);          // foot rest
      }
      // hand rail round the back and the ends (posts + two rails), and the ladder at the +x end
      const rail = [0.78, 0.79, 0.8], ry = [DECK + 0.55, DECK + 1.05];
      for (const [x, z] of [[-L2 + 0.05, W2], [0, W2], [L2 - 0.05, W2], [-L2 + 0.05, -W2 + 0.3], [L2 - 0.05, -W2 + 0.3]]) f.beam(me, x, z, DECK + 0.06, x, z, ry[1], 0.022, rail);
      for (const y of ry) {
        f.beam(me, -L2 + 0.05, W2, y, L2 - 0.05, W2, y, 0.02, rail);
        f.beam(me, -L2 + 0.05, W2, y, -L2 + 0.05, -W2 + 0.3, y, 0.02, rail);
        f.beam(me, L2 - 0.05, W2, y, L2 - 0.05, 0.1, y, 0.02, rail);           // the gap at the ladder
      }
      for (const z of [-0.05, 0.35]) f.beam(me, L2 + 0.18, z, 0, L2 + 0.02, z, DECK + 0.9, 0.022, ALU);
      for (let k = 1; k <= (hi ? 5 : 3); k++) { const y = k * (DECK / (hi ? 5.6 : 3.6)), x = L2 + 0.18 - 0.16 * y / (DECK + 0.9); f.beam(me, x, -0.05, y, x, 0.35, y, 0.018, ALU); }
      // canopy: four posts, the frame with the team-colour fascia, the roof, the sponsor on both long faces
      const CY = DECK + 2.15, CL = 1.95, CW = 1.0;
      for (const x of [-L2 + 0.1, L2 - 0.1]) for (const z of [-W2 + 0.08, W2 - 0.04]) f.beam(me, x, z, DECK + 0.06, x, z, CY, 0.035, ALU);
      f.box(me, 0, -CW + 0.03, CY, 2 * CL, 0.06, 0.32, tc);
      f.box(me, 0, CW - 0.03, CY, 2 * CL, 0.06, 0.32, tc);
      for (const x of [-CL + 0.03, CL - 0.03]) f.box(me, x, 0, CY, 0.06, 2 * CW - 0.12, 0.32, tc);
      f.box(me, 0, 0, CY + 0.06, 2 * CL - 0.1, 2 * CW - 0.1, 0.04, [0.9, 0.9, 0.9]);
      for (let k = -2; k <= 2; k++) f.box(me, k * 0.75, 0, CY + 0.02, 0.04, 2 * CW - 0.12, 0.05, ALU);   // roof bows
      if (sponsor) for (const z of [-1, 1]) f.quad(sgn, [-1.3, z * (CW + 0.002), CY + 0.04], [1.3, z * (CW + 0.002), CY + 0.04], [1.3, z * (CW + 0.002), CY + 0.28], [-1.3, z * (CW + 0.002), CY + 0.28], white, [0, 0, z], z > 0 ? signs.uvBL(sponsor) : signs.uvBL(sponsor, 1, 0));
      // the dish on a short mast at one end
      if (hi) {
        f.beam(me, -1.4, 0.3, CY + 0.1, -1.4, 0.3, CY + 0.7, 0.025, ALU);
        f.boxa(me, -1.4, 0.24, CY + 0.85, [0.26, 0, 0], [0, 0.24, 0.07], [0, -0.07, 0.03], [0.88, 0.88, 0.86]);
      }
    }
    /* A GARAGE STALL behind its door. Local frame at the garage front (z = 0,
       the outside face), x along the block, +z toward pit road. */
    function garageStall(me, gl, f, tc, b) {
      const RW = 3.8, DW = 3.4, DH = 3.8, CE = 4.0, ZF = -0.12, ZB = -8.85;
      const WALLI = [0.8, 0.8, 0.78], FLOOR = [0.46, 0.47, 0.5], CEIL = [0.55, 0.55, 0.57];
      // floor, ceiling, side walls, back wall, the inside of the front wall round the door
      f.quad(me, [-RW, ZF, 0.02], [RW, ZF, 0.02], [RW, ZB, 0.02], [-RW, ZB, 0.02], FLOOR, [0, 1, 0]);
      for (const e of [-1, 1]) f.quad(me, [e * (RW - 0.35), ZF, 0.025], [e * (RW - 0.25), ZF, 0.025], [e * (RW - 0.25), ZB, 0.025], [e * (RW - 0.35), ZB, 0.025], tc, [0, 1, 0]);
      f.quad(me, [-RW, ZF, CE], [RW, ZF, CE], [RW, ZB, CE], [-RW, ZB, CE], CEIL, [0, -1, 0]);
      for (const e of [-1, 1]) f.quad(me, [e * RW, ZF, 0], [e * RW, ZB, 0], [e * RW, ZB, CE], [e * RW, ZF, CE], WALLI, [-e, 0, 0]);
      f.quad(me, [-RW, ZB, 0], [RW, ZB, 0], [RW, ZB, CE], [-RW, ZB, CE], WALLI, [0, 0, 1]);
      for (const e of [-1, 1]) {
        f.quad(me, [e * DW, ZF, 0], [e * RW, ZF, 0], [e * RW, ZF, CE], [e * DW, ZF, CE], WALLI, [0, 0, -1]);
        f.quad(me, [e * DW, ZF, 0], [e * DW, 0, 0], [e * DW, 0, DH], [e * DW, ZF, DH], [0.7, 0.7, 0.68], [-e, 0, 0]);   // jamb
        f.box(me, e * (DW - 0.05), ZF - 0.08, 0, 0.1, 0.14, DH, STEEL);                                             // door guide
      }
      f.quad(me, [-DW, ZF, DH], [DW, ZF, DH], [DW, 0, DH], [-DW, 0, DH], [0.7, 0.7, 0.68], [0, -1, 0]);               // lintel
      // the roller door rolled up on its drum
      f.wheel(me, 0, ZF - 0.42, CE - 0.34, 0.3, 2 * DW + 0.1, "x", [0.55, 0.56, 0.58], null, 8);
      for (const e of [-1, 1]) f.box(me, e * (DW + 0.1), ZF - 0.42, CE - 0.7, 0.08, 0.5, 0.6, STEEL);
      // lamps on the ceiling
      for (const x of [-1.7, 1.7]) {
        f.box(me, x, -4.5, CE - 0.1, 0.3, 6.2, 0.08, [0.85, 0.85, 0.85]);
        gl.quad(f.P(x - 0.12, -1.5, CE - 0.105), f.P(x + 0.12, -1.5, CE - 0.105), f.P(x + 0.12, -7.5, CE - 0.105), f.P(x - 0.12, -7.5, CE - 0.105), [1, 0.97, 0.9], f.V(0, -1, 0));
      }
      // the team's rolling tool chests along the back wall (drawer lines, pulls, a top box)
      for (const x of [-2.7, -1.25]) {
        f.box(me, x, ZB + 0.38, 0.12, 1.3, 0.62, 1.0, tc);
        for (let r = 0; r < 4; r++) f.box(me, x, ZB + 0.7, 0.24 + r * 0.22, 1.18, 0.02, 0.17, shade(tc, 0.7));
        if (hi) for (let r = 0; r < 4; r++) f.box(me, x, ZB + 0.72, 0.36 + r * 0.22, 0.6, 0.03, 0.025, ALU);
        f.box(me, x, ZB + 0.38, 1.12, 1.3, 0.6, 0.45, shade(tc, 0.85));
        for (const e of [-0.55, 0.55]) for (const z of [ZB + 0.15, ZB + 0.62]) f.wheel(me, x + e, z, 0.06, 0.06, 0.04, "z", TYRE, null, 6);
      }
      // a work bench with a shelf under it
      f.box(me, 1.9, ZB + 0.45, 0.9, 2.6, 0.8, 0.06, [0.42, 0.33, 0.22]);
      f.box(me, 1.9, ZB + 0.45, 0.25, 2.5, 0.7, 0.04, STEEL);
      for (const x of [0.7, 3.1]) for (const z of [ZB + 0.12, ZB + 0.78]) f.box(me, x, z, 0, 0.06, 0.06, 0.9, STEEL);
      // a stack of race tyres by the door
      for (let k = 0; k < (hi ? 4 : 2); k++) f.wheel(me, RW - 0.55, -2.2, 0.15 + k * 0.3, 0.33, 0.29, "y", TYRE, null, 8);
      for (let k = 0; k < (hi ? 3 : 1); k++) f.wheel(me, RW - 0.55, -3.0, 0.15 + k * 0.3, 0.33, 0.29, "y", TYRE, null, 8);
      // the roll-up door in the back wall, both faces, in its frame
      const BD = 1.7, BH = 3.2, door = [0.62, 0.63, 0.65];
      for (const [z, sg] of [[ZB + 0.03, 1], [-9.03, -1]]) {
        f.box(me, 0, z, 0, 2 * BD, 0.04, BH, door);
        for (let k = 1; k < 8; k++) f.box(me, 0, z + sg * 0.025, k * BH / 8, 2 * BD - 0.08, 0.02, 0.03, shade(door, 0.75));
        for (const e of [-1, 1]) f.box(me, e * (BD + 0.06), z, 0, 0.12, 0.08, BH + 0.1, STEEL);
        f.box(me, 0, z, BH, 2 * BD + 0.24, 0.08, 0.12, STEEL);
      }
      gl.quad(f.P(-0.3, -9.06, BH + 0.25), f.P(0.3, -9.06, BH + 0.25), f.P(0.3, -9.06, BH + 0.4), f.P(-0.3, -9.06, BH + 0.4), [1, 0.92, 0.75], f.V(0, 0, -1));
      void b;
    }
    /* an ambulance: a box body on a van cab, wheels, light bar. Local frame:
       x forward (nose at +x), z across, origin at the rear on the ground. */
    function ambulance(me, gl, f) {
      const WH = [0.95, 0.95, 0.93], RED = [0.8, 0.12, 0.1], GLS = [0.1, 0.13, 0.17];
      f.box(me, 2.1, 0, 0.75, 4.2, 2.3, 2.1, WH);                                   // the box body
      f.box(me, 2.1, 0, 1.45, 4.22, 2.32, 0.25, RED);                                // stripe
      f.box(me, 5.0, 0, 0.6, 1.7, 2.05, 1.5, WH);                                    // cab
      f.box(me, 5.95, 0, 0.6, 0.6, 1.95, 0.75, WH);                                  // nose
      f.boxa(me, 5.75, 0, 1.75, [0.02, 0, 0], [-0.25, 0.32, 0], [0, 0, 0.92], GLS);   // windscreen
      for (const z of [-1.03, 1.03]) f.box(me, 5.0, z, 1.35, 0.9, 0.02, 0.55, GLS);
      f.box(me, 6.27, 0, 0.45, 0.12, 2.0, 0.3, STEEL);                              // bumper
      f.box(me, -0.06, 0, 0.45, 0.12, 2.1, 0.25, STEEL);
      f.box(me, -0.012, 0, 0.8, 0.02, 0.03, 1.9, [0.6, 0.6, 0.6]);                   // rear door seam
      for (const [x, z] of [[0.95, -0.95], [0.95, 0.95], [5.2, -0.9], [5.2, 0.9]]) f.wheel(me, x, z, 0.4, 0.4, 0.28, "z", TYRE, hi ? ALU : null, 8);
      f.box(me, 4.8, 0, 2.1, 0.3, 1.6, 0.14, BLACK);                                 // light bar
      for (const z of [-0.55, 0.55]) f.box(gl, 4.8, z, 2.24, 0.25, 0.4, 0.1, z < 0 ? [1, 0.12, 0.08] : [0.2, 0.4, 1]);
      for (const z of [-0.7, 0.7]) gl.quad(f.P(6.26, z - 0.18, 0.85), f.P(6.26, z + 0.18, 0.85), f.P(6.26, z + 0.18, 1.0), f.P(6.26, z - 0.18, 1.0), [1, 0.95, 0.8], f.V(1, 0, 0));
    }
    /* one parked road car, as a geometry for the lot's instances: a body
       extruded from its side profile (bumpers, hood, deck), a narrower
       glasshouse with a body-colour roof and pillars, four wheels with hubs,
       head and tail lamps. Body vertices are white so the instance colour is
       the paint; glass, tyres and lamps stay what they are. Length along z. */
    function parkedCarGeometry() {
      const me = new Mesher({}), f = LF([0, 0, 0], [1, 0, 0], [0, 0, 1]), BODY = [1, 1, 1], GL = [0.09, 0.1, 0.12], TY = [0.05, 0.05, 0.05];
      const prism = (prof, hw, col, sideCol) => {
        const n = prof.length; let mz = 0, my = 0; for (const p of prof) { mz += p[0] / n; my += p[1] / n; }
        for (const e of [-1, 1]) for (let k = 1; k < n - 1; k++) me.tri([e * hw, prof[0][1], prof[0][0]], [e * hw, prof[k][1], prof[k][0]], [e * hw, prof[k + 1][1], prof[k + 1][0]], sideCol || col, [e, 0, 0]);
        for (let k = 0; k < n; k++) {
          const a = prof[k], b = prof[(k + 1) % n], cz = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
          const c = typeof col === "function" ? col(k) : col;
          me.quad([-hw, a[1], a[0]], [hw, a[1], a[0]], [hw, b[1], b[0]], [-hw, b[1], b[0]], c, [0, cy - my, cz - mz]);
        }
      };
      // body: the side profile (z, y), convex, nose at +z
      prism([[-2.28, 0.28], [2.28, 0.28], [2.33, 0.6], [2.18, 0.82], [1.05, 0.93], [-1.55, 0.97], [-2.24, 0.92], [-2.33, 0.6]], 0.88, BODY);
      // glasshouse: windscreen, roof (paint), back glass; glass sides
      prism([[1.02, 0.93], [0.3, 1.4], [-0.95, 1.42], [-1.52, 0.97]], 0.76, (k) => (k === 1 ? BODY : GL), GL);
      if (hi) for (const e of [-1, 1]) f.quad(me,[e*.763,-.36,.956],[e*.763,-.24,.956],[e*.763,-.24,1.4],[e*.763,-.36,1.4],BODY,[e,0,0]);          // the B pillar
      // wheels: a prism with only its outer face capped (the inner one is never seen)
      const ns = hi ? 8 : 6;
      for (const z of [-1.42, 1.38]) for (const e of [-1, 1]) {
        const A = [e, 0, 0], c0 = [e * 0.69, 0.32, z], c1 = [e * 0.91, 0.32, z];
        // Only the lower arc projects below the sill. The upper half of
        // the barrel and the inside cap used to sit inside the body.
        const point=(c,a)=>[c[0],c[1]-.32*Math.sin(a),c[2]+.32*Math.cos(a)];
        for(let i=0;i<ns/2;i++){
          const a=i*2*Math.PI/ns,b=(i+1)*2*Math.PI/ns,m=(a+b)/2;
          me.quad(point(c0,a),point(c0,b),point(c1,b),point(c1,a),TY,[0,-Math.sin(m),Math.cos(m)]);
        }
        cap(me, c1, A, 1, 0.32, TY, ns);
        if (hi) cap(me, [c1[0] + e * 0.005, 0.32, z], A, 1, 0.18, [0.6, 0.62, 0.64], ns);
      }
      // head and tail lamps
      for (const e of [-1, 1]) {
        me.quad([e * 0.44, 0.6, 2.335], [e * 0.8, 0.6, 2.335], [e * 0.8, 0.72, 2.27], [e * 0.44, 0.72, 2.27], [1.6, 1.55, 1.4], [0, 0.4, 1]);
        me.quad([e * 0.5, 0.6, -2.335], [e * 0.82, 0.6, -2.335], [e * 0.82, 0.72, -2.31], [e * 0.5, 0.72, -2.31], [0.7, 0.05, 0.04], [0, 0.2, -1]);
      }
      return me.geometry(THREE);
    }
    const c3 = [[0.3, 0.55, 0.85], [0.35, 0.75, 0.45], [0.85, 0.75, 0.4]];   // what is on the three monitors (timing, track map, car data)

    /* THE HAULER: a team transporter, backed up to its garage. A 16 m box
       trailer in the team's paint on two rear axles of dual wheels, with side
       skirts, landing legs, a lift gate folded up over the rear doors and tail
       lights; coupled to a sleeper-cab tractor (frame rails, fifth wheel, two
       drive axles, steer axle, fuel tanks, stacks, cab with glass, hood,
       grille, bumper, lamps, mirrors). Local frame: x from the trailer's rear
       (x = 0, at the garage) toward the cab, z across. */
    function hauler(me, gl, sgn, f, tc, sponsor) {
      const roof = PAINT.haulerRoof, body = tc, trim = shade(tc, 0.55), TL = HAULER.TL, TW = HAULER.TW, Y0 = HAULER.Y0, Y1 = HAULER.Y1;
      // trailer box, roof cap, the front nose cap a shade darker
      f.box(me, TL / 2, 0, Y0, TL, 2 * TW, Y1 - Y0 - 0.06, body);
      f.box(me, TL / 2, 0, Y1 - 0.06, TL + 0.04, 2 * TW + 0.04, 0.06, roof);
      f.box(me, TL / 2, 0, Y0 - 0.12, TL - 0.2, 2 * TW - 0.06, 0.12, trim);                // bottom rail
      // rear: the door frame, the two doors' seam, the lift gate folded up, tail lights, bumper
      f.box(me, -0.03, 0, Y0, 0.06, 2 * TW + 0.04, 0.12, BLACK);
      for (const z of [-TW + 0.04, TW - 0.04]) f.box(me, -0.03, z, Y0, 0.07, 0.08, Y1 - Y0 - 0.06, ALU);
      f.box(me, -0.03, 0, Y1 - 0.24, 0.07, 2 * TW, 0.14, ALU);
      f.box(me, -0.025, 0, Y0 + 0.12, 0.05, 0.03, 2.5, BLACK);
      f.box(me, -0.12, 0, Y0 + 0.05, 0.14, 1.9, 1.3, [0.52, 0.53, 0.55]);          // the lift gate, up
      for (const z of [-1.08, 1.08]) gl.quad(f.P(-0.07, z - 0.1, Y0 + 0.2), f.P(-0.07, z + 0.1, Y0 + 0.2), f.P(-0.07, z + 0.1, Y0 + 0.4), f.P(-0.07, z - 0.1, Y0 + 0.4), [0.9, 0.08, 0.05], f.V(-1, 0, 0));
      f.box(me, 0.1, 0, 0.5, 0.12, 2 * TW - 0.3, 0.12, STEEL);                                // under-ride bar
      for (const z of [-0.9, 0.9]) f.beam(me, 0.12, z, 0.56, 0.12, z, Y0 - 0.12, 0.04, STEEL);
      // frame rails, two axles of duals, mud flaps, side skirts, landing legs
      for (const z of [-0.5, 0.5]) f.box(me, TL / 2, z, Y0 - 0.32, TL - 0.4, 0.14, 0.2, STEEL);
      for (const x of [1.7, 3.0]) {
        f.beam(me, x, -1.0, 0.5, x, 1.0, 0.5, 0.06, STEEL);
        for (const z of [-0.95, 0.95]) f.wheel(me, x, z, 0.5, 0.5, 0.56, "z", TYRE, hi ? ALU : null, 10);
      }
      for (const z of [-0.95, 0.95]) f.box(me, 0.95, z, 0.18, 0.03, 0.56, 0.75, BLACK);
      f.box(me, 7.6, 0, 0.42, 7.4, 2 * TW - 0.1, Y0 - 0.55, trim);                              // the lockers slung under it, their doors
      if (hi) for (const z of [-TW + 0.04, TW - 0.04]) { for (let k = 0; k <= 5; k++) f.box(me, 4.0 + k * 1.44, z, 0.46, 0.025, 0.03, Y0 - 0.63, BLACK); for (let k = 0; k < 5; k++) f.box(me, 4.72 + k * 1.44, z, 0.98, 0.18, 0.04, 0.05, CHROME); }
      for (const z of [-0.8, 0.8]) {
        f.box(me, 12.6, z, 0.12, 0.13, 0.13, Y0 - 0.44, STEEL);
        f.box(me, 12.6, z, 0, 0.3, 0.3, 0.12, STEEL);
      }
      f.beam(me, 12.6, -0.8, 0.5, 12.6, 0.8, 0.5, 0.04, STEEL);
      // the livery: the sponsor on both sides
      if (sponsor) for (const z of [-1, 1]) {
        const zz = z * (TW + 0.004);
        f.quad(sgn, [2.4, zz, 1.65], [14.2, zz, 1.65], [14.2, zz, 3.85], [2.4, zz, 3.85], white, [0, 0, z], z > 0 ? signs.uvBL(sponsor) : signs.uvBL(sponsor, 1, 0));
      }
      // ---- the tractor, facing away from the garage
      const cab = body, X0 = 13.6;
      for (const z of [-0.45, 0.45]) f.box(me, X0 + 4.2, z, 0.72, 8.4, 0.16, 0.3, STEEL);
      f.box(me, 15.4, 0, 1.02, 1.3, 1.5, 0.12, BLACK);                                        // fifth wheel
      for (const x of [14.5, 15.85]) {
        f.beam(me, x, -1.0, 0.5, x, 1.0, 0.5, 0.06, STEEL);
        for (const z of [-0.95, 0.95]) f.wheel(me, x, z, 0.5, 0.5, 0.56, "z", TYRE, hi ? CHROME : null, 10);
      }
      for (const z of [-1.08, 1.08]) f.box(me, 15.2, z, 1.05, 2.9, 0.5, 0.06, BLACK);          // quarter fenders
      // fuel tanks and the steps by the cab doors
      for (const z of [-1.0, 1.0]) {
        f.wheel(me, 17.6, z, 0.82, 0.32, 1.5, "x", ALU, null, 10);
        f.box(me, 19.3, z * 1.06, 0.5, 1.3, 0.24, 0.66, trim);
        f.box(me, 19.1, z * 1.08, 0.55, 0.6, 0.32, 0.05, ALU); f.box(me, 19.1, z * 1.1, 0.95, 0.6, 0.28, 0.05, ALU);
      }
      // a body along x through sections [x, half width, y0, its shoulder, half width on top, y1]
      const GLASS = [0.1, 0.13, 0.17], loft = function (secs, col) {
        for (let i = 0; i <= secs.length; i++) {
          const a = secs[i - 1], b = secs[i];
          if (a && b) {
            f.quad(me, [a[0], -a[4], a[5]], [b[0], -b[4], b[5]], [b[0], b[4], b[5]], [a[0], a[4], a[5]], col, [a[5] - b[5], b[0] - a[0], 0]);
            for (const z of [-1, 1]) {
              f.quad(me, [a[0], z * a[1], a[2]], [b[0], z * b[1], b[2]], [b[0], z * b[1], b[3]], [a[0], z * a[1], a[3]], col, [0, 0, z]);
              f.quad(me, [a[0], z * a[1], a[3]], [b[0], z * b[1], b[3]], [b[0], z * b[4], b[5]], [a[0], z * a[4], a[5]], col, [0, 0.7, z * 0.7]);
            }
          } else { const c = a || b, n = [a ? 1 : -1, 0, 0]; f.quad(me, [c[0], -c[1], c[2]], [c[0], c[1], c[2]], [c[0], c[1], c[3]], [c[0], -c[1], c[3]], col, n); f.quad(me, [c[0], -c[1], c[3]], [c[0], c[1], c[3]], [c[0], c[4], c[5]], [c[0], -c[4], c[5]], col, n); }
        }
      };
      // sleeper, the fairing down from the trailer's height, the cab to the foot of its raked windscreen; the bonnet falling to the grille
      loft([[16.75, 1.2, 1.15, 3.6, 0.98, 4.02], [18.4, 1.2, 1.15, 3.55, 0.98, 3.98], [19.4, 1.2, 1.15, 3.0, 0.96, 3.45], [19.95, 1.2, 1.15, 2.85, 0.95, 3.08], [20.62, 1.2, 1.15, 2.1, 1.1, 2.2]], cab);
      loft([[20.6, 1.0, 1.0, 1.92, 0.72, 2.14], [21.9, 0.86, 0.98, 1.76, 0.62, 1.97], [22.4, 0.76, 0.98, 1.56, 0.55, 1.76]], cab);
      f.boxa(me, 20.14, 0, 3.07, [0.17, -0.05, 0], [0.01, 0.02, 0], [0, 0, 1.0], shade(cab, 0.6));                                                     // the visor over the glass
      for (const z of [-1, 1]) {
        f.quad(me, [20.575, z * 0.03, 2.29], [20.575, z * 1.02, 2.29], [20.03, z * 0.88, 3.0], [20.03, z * 0.03, 3.0], GLASS, [0.8, 0.6, 0]);
        f.box(me, 19.58, z * 1.205, 2.18, 0.8, 0.02, 0.6, GLASS); f.box(me, 17.6, z * 1.205, 2.75, 0.55, 0.02, 0.38, GLASS);
        if (hi) { for (const x of [19.1, 20.1]) f.box(me, x, z * 1.2, 1.2, 0.02, 0.015, 1.3, trim); f.box(me, 19.28, z * 1.215, 1.95, 0.16, 0.03, 0.04, CHROME); f.box(me, 18.9, z * 1.24, 1.3, 0.04, 0.04, 1.3, CHROME); }
        // the wing over the steer wheel, the lamp in its nose
        for (let k = 0, n = hi ? 6 : 4; k < n; k++) { const q = (0.1 + (k + 0.5) / n * 0.86) * Math.PI, h = 0.86 * Math.PI / n / 2 * 0.67, c = Math.cos(q), t = Math.sin(q); f.boxa(me, 21.6 + c * 0.65, z * 0.98, 0.5 + t * 0.65, [-t * h, c * h, 0], [c * 0.018, t * 0.018, 0], [0, 0, 0.22], cab); }
        f.box(me, 22.34, z * 0.96, 0.92, 0.22, 0.4, 0.34, cab);
        gl.quad(f.P(22.46, z * 0.96 - 0.16, 1.0), f.P(22.46, z * 0.96 + 0.16, 1.0), f.P(22.46, z * 0.96 + 0.16, 1.18), f.P(22.46, z * 0.96 - 0.16, 1.18), [1, 0.95, 0.8], f.V(1, 0, 0));
        f.wheel(me, 21.6, z * 0.97, 0.5, 0.5, 0.3, "z", TYRE, hi ? CHROME : null, 10);
        f.boxa(me, 22.44, z * 1.0, 0.71, [0.07, 0, -z * 0.03], [0, 0.16, 0], [-0.08, 0, z * 0.24], CHROME);                                              // the bumper's swept end
      }
      f.box(me, 22.42, 0, 1.0, 0.06, 1.1, 0.7, CHROME); f.box(me, 22.5, 0, 0.55, 0.16, 1.56, 0.32, CHROME);
      if (hi) for (let k = -3; k <= 3; k++) f.box(me, 22.455, k * 0.14, 1.05, 0.03, 0.05, 0.6, BLACK);
      f.beam(me, 21.6, -0.95, 0.5, 21.6, 0.95, 0.5, 0.06, STEEL);
      // stacks behind the cab and the mirrors on arms
      for (const z of [-1.12, 1.12]) {
        f.beam(me, 18.7, z * 1.18, 1.2, 18.7, z * 1.18, 4.3, 0.075, CHROME, 8);
        f.beam(me, 20.6, z * 1.0, 2.4, 20.6, z * 1.3, 2.6, 0.02, BLACK);
        f.box(me, 20.6, z * 1.36, 2.2, 0.08, 0.14, 0.55, BLACK);
      }
    }
    const S = (x, z) => B.get("struct#" + chunk(x, z));
    const Sat = (s, u) => { core.toWorld(s, u, 0, F); return S(F.x, F.z); };

    // ---- materials ------------------------------------------------------------------
    const signs = signAtlas(THREE);
    const T = { noise: null, halo: haloTex(THREE), flag: flagTex(THREE), sky: skylineTex(THREE) };
    T.noise = ltex(THREE, 256, 256, function (g) {
      const R = rng(31); g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8000; i++) { const v = 185 + R() * 70 | 0; g.fillStyle = "rgba(" + v + "," + v + "," + v + ",0.55)"; g.fillRect(R() * 256, R() * 256, 1 + R() * 2.5, 1 + R() * 2.5); }
    }, true, "race-venue-noise");
    const pylonCv = screenCanvas(128, 1024), jumboCv = screenCanvas(512, 288);
    T.pylon = tex(THREE, pylonCv, false); T.jumbo = tex(THREE, jumboCv, false);
    const M = {
      struct: new THREE.MeshLambertMaterial({ map: T.noise, vertexColors: true }),
      signs: new THREE.MeshLambertMaterial({ map: signs.tex, vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      halo: new THREE.MeshBasicMaterial({ map: T.halo, color: 0xfff0d8, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      lamps: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      flag: new THREE.MeshBasicMaterial({ map: T.flag, side: THREE.DoubleSide }),
      pylon: new THREE.MeshBasicMaterial({ map: T.pylon, toneMapped: false }),
      jumbo: new THREE.MeshBasicMaterial({ map: T.jumbo, toneMapped: false }),
      sky: new THREE.MeshBasicMaterial({ map: T.sky, alphaTest: 0.4, side: THREE.BackSide, fog: false }),
    };
    const _cbzV = typeof window !== "undefined" ? window.CBZ : null;
    if (_cbzV && _cbzV.terrainFogScale) {
      /* the lit things too (the suites' glass, the lamps, the boards): left on
         the plain fog they turned the fog's colour at a few hundred metres on
         a wall that was still standing clear (a phone's fog ends at 480 m) */
      for (const mk of ["struct", "signs", "flag", "glow", "lamps", "pylon", "jumbo"]) {
        if (M[mk]) _cbzV.terrainFogScale(M[mk], 0.10);
      }
    }
    M.lot = M.struct;

    yield;
    // ---- stand samples: regular steps + aisle bands every 24 m of mid-bowl arc ------------------
    const UMID = 28, aisles = [];
    { let arc = 0, next = 12; for (let s = 0; s < L; s += 0.5) { arc += 0.5 * (1 + UMID * core.frame(s, F).k); if (arc >= next) { aisles.push(s); next += AISLE.pitch; } } }
    const aisleHalf = (s) => AISLE.hw / (1 + UMID * core.frame(s, F).k);
    const pts = [];
    {
      const base = hi ? 5 : 10;
      for (let s = 0; s < L;) { pts.push({ s, a: 0 }); s += base / (1 + 30 * Math.abs(core.frame(s, F).k)); }
      for (const a of aisles) { const h = aisleHalf(a); pts.push({ s: a - h, a: 1 }, { s: a + h, a: 2 }); }
      for (const e of [SUITES.s0, SUITES.s1, -GATE.hw, GATE.hw]) pts.push({ s: core.wrapS(e), a: 3 });
      pts.sort((p, q) => p.s - q.s);
    }
    const bands = aisles.map((a) => [a - aisleHalf(a), a + aisleHalf(a)]);
    const inAisle = (s) => { for (const b of bands) if (s > b[0] && s < b[1]) return true; return false; };
    const sam = [];
    for (const p of pts) {
      // The straight, level segments between consecutive aisles are
      // coplanar. Only the banking transitions and turns need subdivisions.
      if(p.a===0 && p.s>0 && core.frame(p.s,F).k===0 &&
          core.frame(p.s-7,F).k===0 && core.frame(p.s+7,F).k===0) continue;
      if (p.a === 0) { if (inAisle(p.s)) continue; if (bands.some((b) => Math.abs(p.s - b[0]) < 0.6 || Math.abs(p.s - b[1]) < 0.6)) continue; }
      if (sam.length && p.s - sam[sam.length - 1] < 0.05) continue;
      sam.push(p.s);
    }
    sam.push(L + sam[0]);

    const seatCol = (s, tier) => seatColour(core, s, tier);

    yield;
    // ---- the bowl ------------------------------------------------------------------------
    const T1 = STAND.T1, T2 = STAND.T2, TRD = STAND.TREAD, RS = STAND.RISER;
    const crowd = { x: [], y: [], z: [], yaw: [], stand: [], ph: [], look: [], team:[], sector:[] };
    const seatS = opts.alive ? [] : null, seatU = opts.alive ? [] : null;           // (where on the bowl each seat is: opts.alive, below)
    const SECTORS=32;
    const liveries=root?.CBZ?.race?.car?.liveries?.(10);
    const sportLooks=new Map();
    let CG = root && root.CBZ && root.CBZ.crowdGPU;
    // the clothes of every seat, by kind: made when the GPU crowd is there (dress(): it may come after the bowl)
    const kinds = new Map(), kindOf = [];
    const folkOf = (n) => (root && root.CBZ && root.CBZ.townFolk ? root.CBZ.townFolk((n * 0.6180339887) % 1, (n * 0.7548776662) % 1) : { skin: 0xba8b6f, hair: 0x2a2018 });
    const PANTS = [0x2a3446, 0x3b3f47, 0x1f2226, 0x4a4036, 0x5a6270, 0x2d3a52];
    const toHex = (c) => ((Math.round(c[0] * 255) & 255) << 16) | ((Math.round(c[1] * 255) & 255) << 8) | (Math.round(c[2] * 255) & 255);
    const RC = rng(2025);
    const secA = {}, secB = {}, crossRail = [];
    for (let i = 0; i < sam.length - 1; i++) {
      const s0 = sam[i], s1 = sam[i + 1], sm = (s0 + s1) / 2, aisle = inAisle(sm);
      standSection(core, s0, secA); standSection(core, s1, secB);
      const cm = W3(sm, 30, 0), me = S(cm[0], cm[2]);
      const iw = inw(sm), ow = nrm(sm);
      // a quad between u0..u1 at heights ya(s0)/yb(s1) (horizontal) or a vertical face at u from y0 to y1
      const flat = (u0, u1, fa, col) => me.quad(W3(s0, u0, fa(secA)), W3(s1, u0, fa(secB)), W3(s1, u1, fa(secB)), W3(s0, u1, fa(secA)), col, up);
      const wall = (u, f0, f1, col, face) => me.quad(W3(s0, u, f0(secA)), W3(s1, u, f0(secB)), W3(s1, u, f1(secB)), W3(s0, u, f1(secA)), col, face);
      const suite = inSuites(core, sm);
      // walkway, the fascia (retaining) wall and its parapet
      flat(STAND.WALK, STAND.U0 - 0.25, (c) => c.wallTop, CONC);
      wall(STAND.U0 - 0.25, (c) => c.wallTop, (c) => c.y0 + 0.95, FASCIA, iw);
      flat(STAND.U0 - 0.25, STAND.U0, (c) => c.y0 + 0.95, CONC);
      // rows
      const rows = (tier, uStart, yOf) => {
        const n = tier ? T2 : T1;
        for (let r = 0; r < n; r++) {
          const ua = uStart + r * TRD, yf = (c) => yOf(c) + r * RS;
          if (aisle) {
            flat(ua,ua+TRD,yf,CONC);
            wall(ua+TRD,yf,c=>yf(c)+RS, r%4===3 ? [.94,.71,.17] : [.45,.44,.41],iw);
          } else {
            // A recessed heel bay under each bench. The seat top actually
            // meets the seated rig at 45 cm, and a standing fan stands in
            // front of the bench rather than inside it.
            const sc=seatCol(sm,tier), dk=shade(sc,.55), uaSeat=ua+.315;
            flat(ua,uaSeat,yf,[.44,.45,.44]);
            wall(uaSeat,yf,c=>yf(c)+.45,dk,iw);
            me.quad(W3(s0,uaSeat,yf(secA)+.45),W3(s1,uaSeat,yf(secB)+.45),
              W3(s1,ua+TRD,yf(secB)+RS),W3(s0,ua+TRD,yf(secA)+RS),sc,up);
            if(hi) me.quad(W3(s0,ua+TRD-.10,yf(secA)+.49),W3(s1,ua+TRD-.10,yf(secB)+.49),
              W3(s1,ua+TRD-.04,yf(secB)+.84),W3(s0,ua+TRD-.04,yf(secA)+.84),shade(sc,.82),iw);
          }
          // the crowd on this row
          if (!aisle) {
            const us = ua + 0.55, len = arcAt(core, s1, us, F2) - arcAt(core, s0, us, F2);
            const n2 = Math.floor(len / 0.56);
            const f = core.wrapS(sm) / L, front = f < 0.13 || f > 0.87;
            const occ = (hi ? 1 : .34) * (front ? .9 : .66) * (tier ? .92 : 1);
            let party=0, full=0, fanClub=0;
            for (let k = 0; k < n2; k++) {
              if (party--<=0) {
                party=(RC()*3)|0; full=RC()<occ;
                fanClub=RC()<.72 ? (RC()*10)|0 : -1;
              }
              if (!full) continue;
              const ss = s0 + (k + 0.5) / n2 * (s1 - s0);
              core.frame(ss, F2);
              const ys = yOf(standSection(core, ss, SEC)) + r * RS;
              const stand = RC() < 0.22;
              // seated: the root on the cushion top (the baked chair is 0.45);
              // standing: on the tread in front of the seat
              core.toWorld(ss, us - (stand ? .39 : .05) + (RC() - 0.5) * 0.08, ys + (stand ? 0 : 0.475), F);
              crowd.x.push(F.x); crowd.y.push(F.y); crowd.z.push(F.z); crowd.stand.push(stand ? 1 : 0);
              crowd.yaw.push(Math.atan2(-F2.nx, -F2.nz) + (RC() - 0.5) * 0.3);
              if (seatS) { seatS.push(ss); seatU.push(us - .39); }
              crowd.ph.push(RC()); crowd.team.push(fanClub);
              crowd.sector.push(Math.floor(core.wrapS(ss)/L*SECTORS));
              // Cache varied civilian builds, haircuts and shirts. A team
              // section shares colours with the car on the track.
              const alt=(RC()*32)|0, key=(fanClub+1)*32+alt;
              if(!sportLooks.has(key)) {
                const rr=((key*173+17)%379)/379;
                const folk=folkOf(key), skin=folk.skin;
                const liv=liveries?.[fanClub];
                const shirt=fanClub<0 ? [0xe8e6e0,0x23262b,0x444a52,0x2c3e5c][alt&3] :
                  liv ? (alt%4===0?liv.helmHex:liv.suitHex) : toHex(TEAM[fanClub]);
                const wear={civilian:true,build:alt%5<2?"f":"m",skin,shirt,
                  pants:PANTS[(rr*331|0)%PANTS.length],hair:folk.hair,
                  shoes:alt%3?0x2b2b2b:0xd8d8d8,sleeve:alt%2?skin:shirt};
                kinds.set(key,wear);
                sportLooks.set(key,CG ? CG.look(wear) : -1);
              }
              crowd.look.push(sportLooks.get(key)); kindOf.push(key);
            }
          }
        }
      };
      rows(0, STAND.U0, (c) => c.y0);
      flat(STAND.uC0, STAND.uC1, (c) => c.yX, CONC);                                   // cross-aisle
      wall(STAND.uC1, (c) => c.yX, (c) => c.y2, FASCIA, iw);                             // vom wall
      rows(1, STAND.uC1, (c) => c.y2);
      if (!aisle) {
        me.beam(W3(s0, STAND.uC0 + 0.12, secA.yX + 1.0), W3(s1, STAND.uC0 + 0.12, secB.yX + 1.0), 0.03, [0.5, 0.52, 0.55], 3);
        // Uprights key the long rail into the concrete at each join.
        me.beam(W3(s0,STAND.uC0+.12,secA.yX),W3(s0,STAND.uC0+.12,secA.yX+1),.044,STEEL,4);
        // the runs it is drawn over, so Gang City can make it solid (stats.crossRail)
        const run = crossRail[crossRail.length - 1];
        if (run && Math.abs(run[1] - s0) < 1e-6) run[1] = s1; else crossRail.push([s0, s1]);
      }
      // top: concourse, parapet / suites, the outer wall
      if (!suite) {
        flat(STAND.uTop, STAND.uBack - 0.25, (c) => c.yConc, CONC);
        wall(STAND.uBack - 0.25, (c) => c.yConc, (c) => c.yConc + STAND.PARA, CONC, iw);
        flat(STAND.uBack - 0.25, STAND.uBack, (c) => c.yConc + STAND.PARA, CONC);
        wall(STAND.uBack, () => 0, (c) => c.yConc + STAND.PARA, PAINT.outer, ow);
      } else {
        const uB = STAND.uBack + SUITES.depth, uF = STAND.uTop - SUITES.overhang;
        const yF = (c) => c.yConc + SUITES.lift;
        flat(STAND.uTop, uB - 0.2, (c) => c.yConc, CONC);
        if (!rooms) me.quad(W3(s0, uF, yF(secA)), W3(s1, uF, yF(secB)), W3(s1, uB, yF(secB)), W3(s0, uB, yF(secA)), [0.4, 0.4, 0.42], [0, -1, 0]);   // soffit
        // glass storeys (lit rooms) with the slab between and the roof fascia
        const gl = B.get("glow"), sg = B.get("signs");
        let y = 0; const lean = SUITE_LEAN;
        const band = (h, kind) => {
          const ya = (c) => yF(c) + y, yb = (c) => yF(c) + y + h, la = lean * y / SUITE_H, lb = lean * (y + h) / SUITE_H;
          const off = kind === "sign" ? 0.09 : 0;
          const a = W3(s0, uF - la - off, ya(secA)), b = W3(s1, uF - la - off, ya(secB)), c = W3(s1, uF - lb - off, yb(secB)), d = W3(s0, uF - lb - off, yb(secA));
          if (kind === "glass") {
            // Separate warm lit boxes, cooler broadcast booths, dark suites.
            const palette=[[.16,.21,.25],[.57,.47,.33],[.31,.39,.44],[.81,.68,.45],[.25,.27,.31]];
            const tint=palette[(i*7+(y<3?1:3))%palette.length];
            if (!rooms) gl.quad(a,b,c,d,tint,iw);
            else {
              // Divide the raked facade along the bank. Each short bay has
              // its own height and yaw, even where the circuit curves.
              const n = Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/2.7));
              for (let k=0;k<n;k++) {
                const t=(k+.5)/n, x=a[0]+(b[0]-a[0])*t, z=a[2]+(b[2]-a[2])*t;
                const shift=(lb-la)/2, norm=nrm(sm);
                const bottom=a[1]+(b[1]-a[1])*t;
                const bay={site:"suites",p:[x-shift*norm[0],0,z-shift*norm[2]],yaw:Math.atan2(a[2]-b[2],b[0]-a[0]),
                  w:Math.hypot(a[0]-b[0],a[2]-b[2])/n};
                // Keep the sill and header on the pane's own chord. A
                // separate join through a pane interrupts the vault.
                rooms.push({...bay,kind:"glass",rx:-Math.atan2(lb-la,h),d:.06,bottom,top:bottom+h});
                rooms.push({...bay,kind:"wall",d:.22,bottom:bottom-(y>3 ? .6 : .9),top:bottom});
                if (y>3) rooms.push({...bay,kind:"wall",d:.22,bottom:bottom+h,top:bottom+h+.8});
              }
            }
            const span=Math.abs(s1-s0), strips=Math.max(1,Math.ceil(span/2.7));
            for(let j=0;j<strips;j++){
              const u=j/strips, st=s0+(s1-s0)*u, sy=yF(secA)+(yF(secB)-yF(secA))*u+y;
              me.beam(W3(st,uF-la-.04,sy),W3(st,uF-lb-.04,sy+h),.055,STEEL,4);
            }
          }
          else if (kind === "sign") { const r = signs.sponsorsWide[(Math.floor(core.wrapS(sm + 400) / 26)) % 4], f0 = ((core.wrapS(s0 + 400)) % 26) / 26, f1 = f0 + (s1 - s0) / 26; sg.quad(a, b, c, d, white, iw, signs.uvBL(r, 1 - f0, Math.max(0, 1 - f1))); }
          else me.quad(a, b, c, d, PAINT.suiteSlab, iw);
          y += h;
        };
        for (const bd of SUITE_BANDS) band(bd[0], bd[1]);
        const yR = (c) => yF(c) + SUITE_H;
        me.quad(W3(s0, uF - lean, yR(secA)), W3(s1, uF - lean, yR(secB)), W3(s1, uB, yR(secB)), W3(s0, uB, yR(secA)), PAINT.suiteRoof, up);
        wall(uB, Math.abs(core.ds(0, sm)) < GATE.hw ? () => GATE.h : () => 0, yR, PAINT.outer, ow);
        // mullions at the segment edges

      }
      if ((i & 7) === 7) yield;
    }
    // The suite decks follow the banking. Each straight section has
    // two flights from the concourse through openings in the floor.
    if (rooms) {
      const front = STAND.uTop - SUITES.overhang, rear = STAND.uBack + SUITES.depth;
      const stops = [-78,-52,-50,-48,-26,-20];
      for (let s=-19;s<=19;s++) stops.push(s);
      stops.push(20,26,48,50,52,78);
      for (let i=1;i<stops.length;i++) {
        const a=stops[i-1], b=stops[i], s=(a+b)/2;
        const y0=standSection(core,a,{}).yConc + SUITES.lift;
        const y1=standSection(core,b,{}).yConc + SUITES.lift;
        const me=Sat(s,front), f=LFs(s,0), {flight}=room(f,me,"suites");
        for (let level=0;level<2;level++) {
          const delta=.22+level*3.8, u0=front-level*.3;
          const steps = Math.abs(s) === (level ? 51 : 49), start=STAND.uTop+.36, end=rear-4.5;
          if (steps) flight(0,level?end:start,level?start:end,level?y0+.22:y0-SUITES.lift,y0+delta,1.83,20);
          const sections=steps?[[u0,start],[end,rear]]:[[u0,rear]];
          for (const [ua,ub] of sections) {
            const A=W3(a,ua,y0+delta), B=W3(b,ua,y1+delta), C=W3(b,ub,y1+delta), D=W3(a,ub,y0+delta);
            me.quad(A,B,C,D,PAINT.suiteSlab,up);
            me.quad(...[A,B,C,D].map(p=>[p[0],p[1]-.22,p[2]]),SLATE,[0,-1,0]);
            const x0=(A[0]+D[0])/2,z0=(A[2]+D[2])/2,x1=(B[0]+C[0])/2,z1=(B[2]+C[2])/2;
            rooms.push({site:"suites",kind:"floor",p:[(x0+x1)/2,0,(z0+z1)/2],yaw:Math.atan2(z0-z1,x1-x0),
              w:Math.hypot(x1-x0,z1-z0)+.035,d:ub-ua,bottom:Math.min(A[1],B[1])-.22,top:Math.max(A[1],B[1]),slope:[A[1],B[1]]});
          }
          if (!steps && b-a>4) {
            for (let x=2-(b-a)/2;x<(b-a)/2;x+=4) {
              const y=y0+delta;
              f.box(me,x,front+3.7,y,2.6,1.1,.46,SLATE);
              f.box(me,x,front+4.2,y+.46,2.6,.22,.49,NAVY);
              f.box(B.get("glow"),x,front+4.2,y+2.89,1.55,.4,.04,PAINT.gateWarm);
            }
          }
        }
      }
    }
    // suite block ends
    for (const se of [SUITES.s0, SUITES.s1]) {
      standSection(core, se, SEC); const t = tan(se), sg = se < 0 ? -1 : 1, me = Sat(se, 40);
      const face = [t[0] * sg, 0, t[2] * sg], uB = STAND.uBack + SUITES.depth, uF = STAND.uTop - SUITES.overhang;
      const yF = SEC.yConc + SUITES.lift, yR = yF + SUITE_H;
      me.quad(W3(se, uF, yF), W3(se, uB, yF), W3(se, uB, yR), W3(se, uF - SUITE_LEAN, yR), PAINT.suiteEnd, face);
      me.quad(W3(se, STAND.uBack, 0), W3(se, uB, 0), W3(se, uB, SEC.yConc), W3(se, STAND.uBack, SEC.yConc), PAINT.outer, face);
    }

    yield;
    // ---- fascia sponsor band over the fence, vomitories -------------------------------------------
    {
      const sg = B.get("signs");
      for (const [s, len, k] of fasciaBoards(core)) {
        // a 9.2 m board starting at s, in 3 pieces so it follows the curve
        const r = signs.sponsors[k % 8];
        for (let j = 0; j < 3; j++) {
          const a = s + len * j / 3, b = s + len * (j + 1) / 3;
          standSection(core, a, secA); standSection(core, b, secB);
          const u = STAND.U0 - 0.27;
          sg.quad(W3(a, u, secA.wallTop + 0.7), W3(b, u, secB.wallTop + 0.7), W3(b, u, secB.wallTop + 3.0), W3(a, u, secA.wallTop + 3.0), white, inw((a + b) / 2), signs.uvBL(r, 1 - j / 3, 1 - (j + 1) / 3));
        }
      }
      // voms: dark portals in the vom wall, midway between every other pair of aisles
      for (let i = 0; i < aisles.length; i += 2) {
        const a = aisles[i], b = aisles[(i + 1) % aisles.length] + (i + 1 >= aisles.length ? L : 0), m = (a + b) / 2;
        const hw = 1.4 / (1 + STAND.uC1 * core.frame(m, F).k);
        standSection(core, m, SEC);
        const me = Sat(m, 30), u = STAND.uC1 - 0.03;
        const portal=LFs(m,u), col=TEAM[(i>>1)%10];
        portal.box(me,0,-.1,SEC.yX+2.04,3.18,.25,.22,col);
        for(const side of [-1,1])portal.box(me,side*1.48,-.08,SEC.yX,.16,.2,2.04,STEEL);
        portal.box(B.get("glow"),0,-.24,SEC.yX+2.02,1.7,.07,.06,[1,.86,.59]);
        me.quad(W3(m - hw, u, SEC.yX), W3(m + hw, u, SEC.yX), W3(m + hw, u, SEC.yX + 2.1), W3(m - hw, u, SEC.yX + 2.1), DARK, inw(m));
      }
    }

    yield;
    // ---- canopies between the towers (not over the suites) --------------------------------------
    {
      for (const [s0, s1] of canopySpans(core, spots)) {
        const n = Math.max(2, Math.ceil((s1 - s0) / (hi ? 4 : 8)));
        const uB = STAND.uBack - 0.1, uF = STAND.uTop - CANOPY.reach;
        for (let j = 0; j < n; j++) {
          const sa = s0 + (s1 - s0) * j / n, sb = s0 + (s1 - s0) * (j + 1) / n;
          standSection(core, sa, secA); standSection(core, sb, secB);
          const me = Sat((sa + sb) / 2, 30);
          const bA = secA.yConc + CANOPY.back, bB = secB.yConc + CANOPY.back, fA = secA.yConc + CANOPY.front, fB = secB.yConc + CANOPY.front;
          me.quad(W3(sa, uF, fA + 0.35), W3(sb, uF, fB + 0.35), W3(sb, uB, bB + 0.35), W3(sa, uB, bA + 0.35), PAINT.canopyTop, up);
          me.quad(W3(sa, uF, fA), W3(sb, uF, fB), W3(sb, uB, bB), W3(sa, uB, bA), PAINT.canopyUnder, [0, -1, 0]);
          me.quad(W3(sa, uF, fA), W3(sb, uF, fB), W3(sb, uF, fB + 0.35), W3(sa, uF, fA + 0.35), PAINT.canopyFront, inw(sa));
          me.quad(W3(sa, uB, bA), W3(sb, uB, bB), W3(sb, uB, bB + 0.35), W3(sa, uB, bA + 0.35), PAINT.canopyBack, nrm(sa));
          // a rear column + a cantilever rafter every other piece
          if (j % 2 === 0) {
            me.beam(W3(sa, STAND.uBack - 0.5, secA.yConc + STAND.PARA), W3(sa, STAND.uBack - 0.5, bA), 0.18, [0.45, 0.47, 0.5]);
            me.beam(W3(sa, STAND.uBack - 0.5, bA - 0.05), W3(sa, uF + 0.3, fA - 0.05), 0.12, [0.42, 0.44, 0.47]);
            me.beam(W3(sa,STAND.uBack-.5,bA-1.85),W3(sa,uF+2,fA-.35),.105,STEEL,4);
            // Hanging three-box PA array facing the seats, safety tether
            // and amber clearance stripe along each canopy's leading edge.
            const post=LFs(sa,uF+1.8);
            post.beam(me,0,0,fA-.65,0,0,fA+.13,.048,STEEL,4);
            for(let h=0;h<3;h++) post.box(me,0,.07*h,fA-.88-.29*h,.78,.42,.265,DARK);
            me.quad(W3(sa,uF-.02,fA+.19),W3(sb,uF-.02,fB+.19),W3(sb,uF-.02,fB+.31),W3(sa,uF-.02,fA+.31),[.96,.51,.08],inw(sa));
          }
        }
      }
    }

    yield;
    // ---- light towers: masts, lamp banks, halos --------------------------------------------------
    const gl = B.get("glow"), halo = B.get("halo");
    for (const sp of spots) {
      const TP = towerPose(core, sp), base = TP.base, top = TP.top, p0 = TP.p0, p1 = TP.p1, me = S(p0[0], p0[2]);
      me.beam(p0, p1, 0.42, PAINT.mast);
      if (hi) { const q = W3(sp.s, sp.u - 1.4, base); me.beam(q, W3(sp.s, sp.u, base + (top - base) * 0.45), 0.12, PAINT.mast); }
      // the bank: faces the aim point on the track
      me.beam(p1, TP.neck, 0.2, PAINT.mast);
      const HW = LAMP.HW, HH = LAMP.HH, X = TP.X, Y = TP.Y, Z = TP.Z;
      me.boxv(TP.c, [X[0] * HW, 0, X[2] * HW], [Y[0] * HH, Y[1] * HH, Y[2] * HH], [Z[0] * 0.3, Z[1] * 0.3, Z[2] * 0.3], PAINT.bank);
      const BF = bankFace(TP);
      for (const q of BF.lamps) gl.quad(q[0], q[1], q[2], q[3], PAINT.lamp, Z);
      halo.quad(BF.halo[0], BF.halo[1], BF.halo[2], BF.halo[3], white, Z, [0, 0, 1, 0, 1, 1, 0, 1]);
    }

    yield;
    // ---- main gate: a lit portal in the back of the main grandstand --------------------------------
    {
      const s = 0, uO = SP.outerU(0), me = Sat(0, uO), ow = nrm(0), t = tan(0);
      const Wd = GATE.hw * 2, Hd = GATE.h, off = (ds, du, y) => { core.frame(s, F2); return [F2.x + F2.tx * ds + F2.nx * du, y, F2.z + F2.tz * ds + F2.nz * du]; };
      // recess back (warm light) round the mouth of the drivers' tunnel, side jambs, lintel
      {
        const TU = SP.tunnel, m0 = TU.x - TU.hw, m1 = TU.x + TU.hw, mh = TU.clear, warm = PAINT.gateWarm;
        gl.quad(off(-Wd / 2, uO - 1.5, 0.02), off(m0, uO - 1.5, 0.02), off(m0, uO - 1.5, Hd), off(-Wd / 2, uO - 1.5, Hd), warm, ow);
        gl.quad(off(m1, uO - 1.5, 0.02), off(Wd / 2, uO - 1.5, 0.02), off(Wd / 2, uO - 1.5, Hd), off(m1, uO - 1.5, Hd), warm, ow);
        gl.quad(off(m0, uO - 1.5, mh), off(m1, uO - 1.5, mh), off(m1, uO - 1.5, Hd), off(m0, uO - 1.5, Hd), warm, ow);
      }
      for (const sg of [-1, 1]) {
        me.quad(off(sg * Wd / 2, uO - 1.5, 0), off(sg * Wd / 2, uO + 0.05, 0), off(sg * Wd / 2, uO + 0.05, Hd), off(sg * Wd / 2, uO - 1.5, Hd), [0.3, 0.3, 0.32], [-t[0] * sg, 0, -t[2] * sg]);
        me.box(...off(sg * (Wd / 2 + 0.7), uO + 0.5, 0), 1.4, Hd + 2.4, 1.2, core.frame(0, F2).yaw, PAINT.gatePier);
      }
      me.quad(off(-Wd / 2, uO - 1.5, Hd), off(Wd / 2, uO - 1.5, Hd), off(Wd / 2, uO + 0.05, Hd), off(-Wd / 2, uO + 0.05, Hd), [0.3, 0.3, 0.32], [0, -1, 0]);
      // a canopy slab out over the plaza with a light strip under it
      me.box(...off(0, uO + 3.2, Hd + 0.3), 6.4, 0.6, Wd + 5, core.frame(0, F2).yaw, PAINT.gateSlab);
      gl.quad(off(-Wd / 2, uO + 0.6, Hd + 0.28), off(Wd / 2, uO + 0.6, Hd + 0.28), off(Wd / 2, uO + 5.8, Hd + 0.28), off(-Wd / 2, uO + 5.8, Hd + 0.28), [1, 0.93, 0.8], [0, -1, 0]);
      // turnstile posts (none across the tunnel mouth: that lane is the way in)
      for (let i = 0; i < 8; i++) {
        const x = -Wd / 2 + 1 + i * (Wd - 2) / 7;
        if (Math.abs(x - SP.tunnel.x) < SP.tunnel.hw + 0.3) continue;
        me.box(...off(x, uO - 0.4, 0), 0.4, 1.05, 0.7, core.frame(0, F2).yaw, [0.55, 0.57, 0.6]);
      }
      // the plaza
      const pz = BO.get("lot");
      pz.quad(off(-22, uO, 0.03), off(22, uO, 0.03), off(22, uO + 24, 0.03), off(-22, uO + 24, 0.03), [0.62, 0.61, 0.58], up);
    }

    yield;
    // ---- the drivers' tunnel: gate → ramp → under the track → stairs up into garage bay 7 --------------
    {
      const TU = SP.tunnel, me = B.get("struct#tun", { lit: null }), gl = B.get("glow"), hw = TU.hw;
      const A = TU.at, fwd = [0, 0, -1], back = [0, 0, 1], left = [1, 0, 0], right = [-1, 0, 0], dn = [0, -1, 0];
      const FLOOR = [0.34, 0.34, 0.33], WALL = [0.74, 0.73, 0.69], BAND = [0.62, 0.1, 0.09], CEIL = [0.42, 0.43, 0.45], NOSE = [0.85, 0.7, 0.12];
      // stations along the corridor: the ramp every 3.2 m, the level run every 6 m
      const st = [TU.uMouth];
      for (let u = TU.uMouth - 3.2; u > TU.uRampEnd + 0.5; u -= 3.2) st.push(u);
      st.push(TU.uRampEnd);
      for (let u = TU.uRampEnd - 6; u > TU.uStairBot + 1; u -= 6) st.push(u);
      st.push(TU.uStairBot);
      for (let i = 0; i < st.length - 1; i++) {
        const ua = st[i], ub = st[i + 1];
        const fa = TU.floorAt(ua), fb = TU.floorAt(ub), ca = TU.ceilAt(ua), cb = TU.ceilAt(ub);
        me.quad(A(-hw, ua, fa), A(hw, ua, fa), A(hw, ub, fb), A(-hw, ub, fb), FLOOR, up);
        me.quad(A(-hw, ua, ca), A(hw, ua, ca), A(hw, ub, cb), A(-hw, ub, cb), CEIL, dn);
        for (const [d, face] of [[-hw, left], [hw, right]]) {
          me.quad(A(d, ua, fa), A(d, ub, fb), A(d, ub, fb + 1.05), A(d, ua, fa + 1.05), WALL, face);
          me.quad(A(d, ua, fa + 1.05), A(d, ub, fb + 1.05), A(d, ub, fb + 1.25), A(d, ua, fa + 1.25), BAND, face);
          me.quad(A(d, ua, fa + 1.25), A(d, ub, fb + 1.25), A(d, ub, cb), A(d, ua, ca), WALL, face);
        }
        // a lamp down the middle of the ceiling every station
        const um = (ua + ub) / 2, cm = TU.ceilAt(um) - 0.02;
        gl.quad(A(-0.18, um + 0.7, cm), A(0.18, um + 0.7, cm), A(0.18, um - 0.7, cm), A(-0.18, um - 0.7, cm), [1, 0.96, 0.86], dn);
      }
      // the flight: treads, risers with a yellow nosing, and the stairwell walls up to the garage floor
      const u0 = TU.uStairBot;
      for (let k = 0; k < TU.steps; k++) {
        const ua = u0 - k * TU.tread, ub = ua - TU.tread, y0 = TU.floor + k * TU.riser, y1 = y0 + TU.riser;
        me.quad(A(-hw, ua, y0), A(hw, ua, y0), A(hw, ua, y1), A(-hw, ua, y1), FLOOR, back);
        me.quad(A(-hw, ua, y1), A(hw, ua, y1), A(hw, ua - 0.05, y1), A(-hw, ua - 0.05, y1), NOSE, up);
        me.quad(A(-hw, ua - 0.05, y1), A(hw, ua - 0.05, y1), A(hw, ub, y1), A(-hw, ub, y1), FLOOR, up);
      }
      for (const [d, face] of [[-hw, left], [hw, right]]) {
        me.quad(A(d, u0, TU.floor), A(d, TU.uStairTop, TU.floor), A(d, TU.uStairTop, 0), A(d, u0, 0), WALL, face);
      }
      // over the foot of the flight: the lid's edge, from the tunnel ceiling up to the garage floor
      me.quad(A(-hw, u0, TU.lid), A(hw, u0, TU.lid), A(hw, u0, 0), A(-hw, u0, 0), WALL, fwd);
      // the safety rail round the stairwell at the top (both sides and the end over the tunnel)
      const rail = [0.86, 0.7, 0.1];
      const post = (d, u) => me.beam(A(d, u, 0), A(d, u, 1.0), 0.03, rail);
      for (const d of [-hw - 0.05, hw + 0.05]) {
        for (let u = u0; u > TU.uStairTop - 0.01; u -= 1.2) post(d, u);
        me.beam(A(d, u0, 1.0), A(d, TU.uStairTop, 1.0), 0.028, rail);
        me.beam(A(d, u0, 0.5), A(d, TU.uStairTop, 0.5), 0.02, rail);
      }
      me.beam(A(-hw - 0.05, u0 + 0.05, 1.0), A(hw + 0.05, u0 + 0.05, 1.0), 0.028, rail);
      me.beam(A(-hw - 0.05, u0 + 0.05, 0.5), A(hw + 0.05, u0 + 0.05, 0.5), 0.02, rail);
      post(0, u0 + 0.05);
    }

    yield;
    // ---- start/finish gantry + start lights + flag stand ----------------------------------------------
    const lampQuads = [];
    const lampMe = new Mesher({});
    let flagMesh = null; const FLAGSTAND = { y: 7.7 };
    {
      const s = 0, me = Sat(0, 0), steel = [0.78, 0.79, 0.8], t = tan(0);
      standSection(core, 0, SEC);
      const YB = SEC.wallTop + D.FENCE_H + 2.0, HB = 0.7, SW = 0.7, uI = -17.5, uO = 11.65;
      const P = (ds, u, y) => W3(s + ds, u, y);
      // legs: 4-post towers
      for (const [u, y0] of [[uI, 0], [uO, SEC.wallTop]]) {
        for (const ds of [-SW, SW]) for (const du of [-0.5, 0.5]) me.beam(P(ds, u + du, y0), P(ds, u + du, YB + HB), 0.1, steel);
        for (let y = y0 + 1.2; y < YB; y += 1.6) { me.beam(P(-SW, u - 0.5, y), P(SW, u + 0.5, y + 1.2), 0.05, steel); me.beam(P(SW, u - 0.5, y), P(-SW, u + 0.5, y + 1.2), 0.05, steel); }
        me.box(...P(0, u, y0), 2.4, 0.4, 2.2, core.frame(0, F2).yaw, [0.6, 0.6, 0.58]);
      }
      // truss: 4 chords + diagonals on the two faces
      for (const ds of [-SW, SW]) for (const dy of [-HB, HB]) me.beam(P(ds, uI, YB + dy), P(ds, uO, YB + dy), 0.09, steel);
      const n = Math.round((uO - uI) / 1.45);
      for (let i = 0; i < n; i++) {
        const ua = uI + (uO - uI) * i / n, ub = uI + (uO - uI) * (i + 1) / n;
        for (const ds of [-SW, SW]) me.beam(P(ds, ua, YB - HB), P(ds, ub, YB + HB), 0.045, steel);
        me.beam(P(-SW, ub, YB - HB), P(SW, ub, YB - HB), 0.04, steel);
      }
      // sponsor boards on both faces of the truss
      const sg = B.get("signs"), r = signs.sponsorsWide[0];
      const bh = 1.5, bu0 = -16, bu1 = 10;
      sg.quad(P(-SW - 0.12, bu0, YB - bh / 2), P(-SW - 0.12, bu1, YB - bh / 2), P(-SW - 0.12, bu1, YB + bh / 2), P(-SW - 0.12, bu0, YB + bh / 2), white, [-t[0], 0, -t[2]], signs.uvBL(r));
      sg.quad(P(SW + 0.12, bu0, YB - bh / 2), P(SW + 0.12, bu1, YB - bh / 2), P(SW + 0.12, bu1, YB + bh / 2), P(SW + 0.12, bu0, YB + bh / 2), white, [t[0], 0, t[2]], signs.uvBL(signs.sponsorsWide[1], 1, 0));
      // light housing hanging under the truss over the centre of the surface
      { const n0 = nrm(0); me.boxv(P(-SW - 0.1, 0, YB - HB - 1.1), [n0[0] * 3.5, 0, n0[2] * 3.5], [0, 1.0, 0], [t[0] * 0.25, 0, t[2] * 0.25], [0.05, 0.05, 0.055]); }
      for (const du of [-3.2, 3.2]) me.beam(P(-SW, du, YB - HB), P(-SW - 0.1, du, YB - HB - 0.3), 0.05, steel);
      // 5 columns x 2 lamps, facing the grid (cars arrive from -s)
      for (let c = 0; c < 5; c++) for (let rr = 0; rr < 2; rr++) {
        const u = -2.4 + c * 1.2, y = YB - HB - 1.1 + (rr ? -0.42 : 0.42), sz = 0.34, ds = -SW - 0.37;
        lampQuads.push(lampMe.nv);
        lampMe.quad(P(ds, u - sz, y - sz), P(ds, u + sz, y - sz), P(ds, u + sz, y + sz), P(ds, u - sz, y + sz), [0.08, 0.02, 0.02], [-t[0], 0, -t[2]]);
      }
      // flag stand: a platform off the gantry front over the outside of the surface
      const fy = YB - 5.2, fs = -SW - 1.9; FLAGSTAND.y = fy;
      me.box(...P(fs, 8.7, fy - 0.25), 3.6, 0.25, 2.4, core.frame(0, F2).yaw, [0.25, 0.26, 0.28]);
      for (const du of [7.0, 10.3]) me.beam(P(fs - 1.1, du, fy), P(fs + 1.1, du, fy), 0.04, steel);
      me.beam(P(fs - 1.1, 7.0, fy + 1.05), P(fs + 1.1, 7.0, fy + 1.05), 0.04, steel);
      me.beam(P(fs - 1.1, 7.0, fy + 1.05), P(fs - 1.1, 10.3, fy + 1.05), 0.04, steel);
      me.beam(P(fs + 1.1, 7.0, fy + 1.05), P(fs + 1.1, 10.3, fy + 1.05), 0.04, steel);
      for (const du of [7.0, 10.3]) me.beam(P(fs, du, fy), P(-SW, du, YB - HB), 0.06, steel);
      // the flagman
      const man = P(fs, 8.6, fy);
      if (!opts.alive) {                                                       // (a host with real people puts one here: flagstand)
      me.box(man[0], fy, man[2], 0.34, 0.85, 0.22, core.frame(0, F2).yaw, [0.1, 0.1, 0.12]);
      me.box(man[0], fy + 0.85, man[2], 0.42, 0.62, 0.26, core.frame(0, F2).yaw, [0.92, 0.92, 0.9]);
      me.box(man[0], fy + 1.5, man[2], 0.22, 0.26, 0.22, core.frame(0, F2).yaw, [0.78, 0.6, 0.45]);
      }
      const fg = new THREE.PlaneGeometry(1.3, 0.85); fg.translate(0.65, 0, 0);
      flagMesh = new THREE.Mesh(fg, M.flag); flagMesh.name = "flag";
      const hand = P(fs, 8.2, fy + 1.55);
      flagMesh.position.set(hand[0], hand[1], hand[2]);
      flagMesh.visible = !opts.alive; FLAGSTAND.at = { x: man[0], y: fy, z: man[2], yaw: core.frame(0, F2).yaw };
      flagMesh.rotation.y = core.frame(0, F2).yaw;           // flies out over the track, toward -n
      group.add(flagMesh);
    }

    yield;
    // ---- infield: garages, war wagons, haulers, pylon, video board, care + media, flag poles --------------
    const infield = []; let bays = 0;                                          // footprints for the check: [s, u, halfLenS, halfW]
    {
      const GS = garageSpan(core), g0 = GS[0], g1 = GS[1];
      const uF = SP.tunnel.garage.uF, uB = SP.tunnel.garage.uB, H = SP.tunnel.garage.H;
      infield.push([(g0 + g1) / 2, (uF + uB) / 2, (g1 - g0) / 2, (uF - uB) / 2]);
      const step = 3;
      for (let s = g0; s < g1 - 0.01; s += step) {
        const s1 = Math.min(g1, s + step), me = Sat(s, uF);
        me.quad(W3(s, uB, H), W3(s1, uB, H), W3(s1, uF, H), W3(s, uF, H), PAINT.garageRoof, up);
        me.quad(W3(s, uB, 0), W3(s1, uB, 0), W3(s1, uB, H), W3(s, uB, H), PAINT.garageBack, inw(s));
        me.quad(W3(s, uF, H - 1.2), W3(s1, uF, H - 1.2), W3(s1, uF, H), W3(s, uF, H), [0.88, 0.88, 0.86], nrm(s));
        // the pit-side canopy
        me.quad(W3(s, uF, H - 0.9), W3(s1, uF, H - 0.9), W3(s1, uF + 2.6, H - 0.7), W3(s, uF + 2.6, H - 0.7), PAINT.garageAwning, up);
        me.quad(W3(s, uF, H - 0.95), W3(s1, uF, H - 0.95), W3(s1, uF + 2.6, H - 0.75), W3(s, uF + 2.6, H - 0.75), [0.35, 0.35, 0.36], [0, -1, 0]);
      }
      for (const se of [g0, g1]) { const sg = se < 0 ? -1 : 1, t = tan(se); Sat(se, uF).quad(W3(se, uB, 0), W3(se, uF, 0), W3(se, uF, H), W3(se, uB, H), PAINT.garageBack, [t[0] * sg, 0, t[2] * sg]); }
      for (const [a, b] of [[g0, PIT.boxS(0) - PIT.boxLen / 2], [PIT.boxS(PIT.boxes - 1) + PIT.boxLen / 2, g1]]) Sat(a, uF).quad(W3(a, uF, 0), W3(b, uF, 0), W3(b, uF, 4.0), W3(a, uF, 4.0), PAINT.garageFront, nrm(a));
      /* bays: every pit box has its garage stall behind it, a real room seen
         through the open roller door: floor, walls, ceiling and lamps, the
         rolled-up door on its drum and guide rails, the team's tool chests,
         a bench, tyres, and a roll-up door in the back wall onto the hauler
         lane where the team's transporter is backed up. The pass-through
         bay (the drivers' tunnel) is drawn below. */
      const bayMe = B.get("struct#bay", { lit: null });
      for (let b = 0; b < PIT.boxes; b++) {
        const s = PIT.boxS(b), hw = 3.4, me = Sat(s, uF), tc = TEAM[b % TEAM.length], ow = nrm(s), pass = b === SP.tunnel.bay;
        me.quad(W3(s - hw, uF + 0.02, 3.8), W3(s + hw, uF + 0.02, 3.8), W3(s + hw, uF + 0.02, 4.0), W3(s - hw, uF + 0.02, 4.0), tc, ow);
        // wall between doors
        for (const e of [-1, 1]) { const a = s + e * hw, c = s + e * PIT.boxLen / 2; me.quad(W3(Math.min(a, c), uF, 0), W3(Math.max(a, c), uF, 0), W3(Math.max(a, c), uF, 4.0), W3(Math.min(a, c), uF, 4.0), [0.84, 0.84, 0.82], ow); }
        if (pass) { bays++; continue; }
        garageStall(bayMe, gl, LFs(s, uF), tc, b);
        // the war wagon behind the pit wall, level with its stall (none at the pass-through: that is the crew gap)
        const wu = PIT.wallU + 1.96;
        warWagon(Sat(s, wu), gl, B.get("signs"), LFs(s, wu), tc, signs.sponsors[b % 8]);
        infield.push([s, wu, 1.75, 0.7]);
        bays++;
        yield;
      }
      // the paved strip behind the pit wall the wagons stand on
      for (let s0 = PIT.s0 - 6; s0 < PIT.s1 + 6 - 0.01; s0 += 3) {
        const s1 = Math.min(PIT.s1 + 6, s0 + 3), u0 = PIT.wallU + 0.3, u1 = D.APRON_IN - 0.05;
        Sat(s0, u0).quad(W3(s0, u0, 0.025), W3(s1, u0, 0.025), W3(s1, u1, 0.025), W3(s0, u1, 0.025), PAINT.pitStrip, up);
      }
      /* THE PASS-THROUGH BAY: where the drivers' tunnel comes up. A lit room the
         depth of the block: concrete floor with the stairwell cut out of it,
         the stair rail, side walls, the back wall, a ceiling and its lamps, and
         the inside faces of the front wall round the open door. */
      {
        const TU = SP.tunnel, b0 = TU.bayS0, b1 = TU.bayS1, ce = TU.garage.ceil, me = B.get("struct#bay", { lit: null });
        const CONC2 = [0.6, 0.6, 0.58], WALL2 = [0.82, 0.82, 0.8], CEIL2 = [0.5, 0.5, 0.52];
        const cF = W3(b0, uF - 0.12, 0), cF1 = W3(b1, uF - 0.12, 0), cB1 = W3(b1, uB + 0.15, 0), cB = W3(b0, uB + 0.15, 0);
        const contour = [cF, cF1, cB1, cB].map((p) => new THREE.Vector2(p[0], p[2]));
        const hole = [[-TU.hw, TU.uStairBot], [TU.hw, TU.uStairBot], [TU.hw, TU.uStairTop], [-TU.hw, TU.uStairTop]].map(([d, u]) => { const p = TU.at(d, u, 0); return new THREE.Vector2(p[0], p[2]); });
        if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
        if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
        const all = contour.concat(hole);
        for (const f of THREE.ShapeUtils.triangulateShape(contour, [hole])) {
          const a = all[f[0]], b = all[f[1]], c = all[f[2]];
          me.tri([a.x, 0.02, a.y], [b.x, 0.02, b.y], [c.x, 0.02, c.y], CONC2, up);
        }
        const tB0 = tan(b0), tB1 = tan(b1);
        me.quad(W3(b0, uF, 0), W3(b0, uB, 0), W3(b0, uB, ce), W3(b0, uF, ce), WALL2, tB0);                  // side walls
        me.quad(W3(b1, uF, 0), W3(b1, uB, 0), W3(b1, uB, ce), W3(b1, uF, ce), WALL2, [-tB1[0], 0, -tB1[2]]);
        me.quad(cB, cB1, W3(b1, uB + 0.15, ce), W3(b0, uB + 0.15, ce), WALL2, nrm(TU.bayS));                 // back wall
        me.quad(W3(b0, uF, ce), W3(b1, uF, ce), W3(b1, uB, ce), W3(b0, uB, ce), CEIL2, [0, -1, 0]);          // ceiling
        const dh = TU.doorHW, iw0 = inw(TU.bayS);
        me.quad(W3(b0, uF - 0.12, 0), W3(TU.bayS - dh, uF - 0.12, 0), W3(TU.bayS - dh, uF - 0.12, ce), W3(b0, uF - 0.12, ce), WALL2, iw0);
        me.quad(W3(TU.bayS + dh, uF - 0.12, 0), W3(b1, uF - 0.12, 0), W3(b1, uF - 0.12, ce), W3(TU.bayS + dh, uF - 0.12, ce), WALL2, iw0);
        me.quad(W3(TU.bayS - dh, uF - 0.12, 3.8), W3(TU.bayS + dh, uF - 0.12, 3.8), W3(TU.bayS + dh, uF - 0.12, ce), W3(TU.bayS - dh, uF - 0.12, ce), WALL2, iw0);
        for (const e of [-2.8, 2.8]) {                                                                          // two strip lamps
          const um = (uF + uB) / 2, sm = TU.bayS + e;
          gl.quad(W3(sm - 0.15, um + 3, ce - 0.02), W3(sm + 0.15, um + 3, ce - 0.02), W3(sm + 0.15, um - 3, ce - 0.02), W3(sm - 0.15, um - 3, ce - 0.02), [1, 0.97, 0.9], [0, -1, 0]);
        }
      }
      /* haulers: each team's transporter backed up to the back of its own
         garage stall (lift gate to the roll-up door, a 3.5 m lane between),
         the tractor still coupled and pointing out into the infield. None
         behind the pass-through bay: the scoring pylon stands there. */
      for (let b = 0; b < PIT.boxes; b++) {
        if (b === SP.tunnel.bay) continue;
        const s = PIT.boxS(b), u0 = uB - HAULER.gap, tc = TEAM[b % TEAM.length];
        core.frame(s, F2); const X = [-F2.nx, 0, -F2.nz], Z = [F2.tx, 0, F2.tz];
        core.toWorld(s, u0, 0, F);
        hauler(Sat(s, u0 - 10), gl, B.get("signs"), LF([F.x, 0, F.z], X, Z), tc, signs.sponsors[b % 8]);
        infield.push([s, u0 - 11.3, 1.45, 11.45]);
        yield;
      }
      // the hauler lane behind the garages: asphalt
      for (let s0 = PIT.boxS(0) - 9; s0 < PIT.boxS(PIT.boxes - 1) + 9 - 0.01; s0 += 4) {
        const s1 = Math.min(PIT.boxS(PIT.boxes - 1) + 9, s0 + 4);
        Sat(s0, uB - 10).quad(W3(s0, uB - 0.05, 0.015), W3(s1, uB - 0.05, 0.015), W3(s1, uB - 27.5, 0.015), W3(s0, uB - 27.5, 0.015), PAINT.haulerLane, up);
      }
      /* the scoring pylon, behind the pass-through bay where it reads from every
         seat: a concrete plinth with a service door, an open steel base frame
         with a caged ladder, the screen cabinet with framed faces, a crown with
         the sponsor and a red cap, an aircraft light on top */
      {
        const s = PIT.boxS(SP.tunnel.bay), u = uB - PYLON_BACK, p = W3(s, u, 0), n = nrm(s), t = tan(s);
        const f = LFs(s, u), me = S(p[0], p[2]), CON = [0.62, 0.62, 0.6];
        f.box(me, 0, 0, 0, 5.0, 2.6, 1.2, CON);
        f.box(me, 0, -1.31, 0.05, 0.9, 0.03, 1.0, STEEL);
        for (const x of [-1.9, 1.9]) for (const z of [-0.55, 0.55]) f.box(me, x, z, 1.2, 0.22, 0.22, 6.4, STEEL);
        for (const z of [-0.55, 0.55]) for (const y of [1.4, 4.5]) { f.beam(me, -1.9, z, y, 1.9, z, y + 2.9, 0.05, STEEL); f.beam(me, 1.9, z, y, -1.9, z, y + 2.9, 0.05, STEEL); }
        for (const y of [1.4, 4.5, 7.4]) for (const z of [-0.55, 0.55]) f.box(me, 0, z, y, 3.9, 0.12, 0.12, STEEL);
        // the ladder and its cage up the back, from the plinth to the cabinet's hatch
        for (const x of [-0.25, 0.25]) f.beam(me, x, -0.85, 1.2, x, -0.85, 7.6, 0.025, ALU);
        for (let y = 1.5; y < 7.6; y += 0.6) f.beam(me, -0.25, -0.85, y, 0.25, -0.85, y, 0.018, ALU);
        if (hi) for (let y = 3.0; y < 7.6; y += 1.2) { f.beam(me, -0.4, -0.85, y, -0.4, -1.35, y, 0.02, ALU); f.beam(me, 0.4, -0.85, y, 0.4, -1.35, y, 0.02, ALU); f.beam(me, -0.4, -1.35, y, 0.4, -1.35, y, 0.02, ALU); }
        // the cabinet and the frames round its two screens
        f.box(me, 0, 0, 7.5, 4.2, 1.4, 25, PAINT.pylon);
        for (const z of [-0.74, 0.74]) {
          f.box(me, -1.92, z, 7.85, 0.12, 0.08, 24.3, ALU); f.box(me, 1.92, z, 7.85, 0.12, 0.08, 24.3, ALU);
          f.box(me, 0, z, 7.85, 3.96, 0.08, 0.12, ALU); f.box(me, 0, z, 32.03, 3.96, 0.08, 0.12, ALU);
        }
        // crown: a deeper box with the sponsor both ways, the red cap, the light
        f.box(me, 0, 0, 32.5, 4.6, 1.8, 2.2, PAINT.pylonCrown);
        f.box(me, 0, 0, 34.7, 4.8, 2.0, 0.3, PAINT.pylonCap);
        const sgm = B.get("signs"), r = signs.sponsorsWide[2] || signs.sponsorsWide[0];
        for (const z of [-1, 1]) f.quad(sgm, [-2.2, z * 0.905, 32.7], [2.2, z * 0.905, 32.7], [2.2, z * 0.905, 34.5], [-2.2, z * 0.905, 34.5], white, [0, 0, z], z > 0 ? signs.uvBL(r, 1, 0) : signs.uvBL(r));
        f.beam(me, 0, 0, 35, 0, 0, 36.2, 0.05, STEEL);
        gl.box(...f.P(0, 0, 36.2).map((v, i) => v), 0.25, 0.25, 0.25, 0, [1, 0.15, 0.1]);
        const pm = new Mesher({});
        for (const e of [1, -1]) {
          const c = [p[0] + n[0] * 0.72 * e, 20, p[2] + n[2] * 0.72 * e], rr = [t[0] * e, 0, t[2] * e];
          const Q = (dx, dy) => [c[0] + rr[0] * dx, c[1] + dy, c[2] + rr[2] * dx];
          pm.quad(Q(-1.8, -12), Q(1.8, -12), Q(1.8, 12), Q(-1.8, 12), white, [n[0] * e, 0, n[2] * e], [0, 0, 1, 0, 1, 1, 0, 1]);
        }
        const pym = new THREE.Mesh(pm.geometry(THREE), M.pylon); pym.name = "pylon"; pym.matrixAutoUpdate = false; pym.updateMatrix(); group.add(pym);
        infield.push([s, u, 2.5, 1.3]);
      }
      // the video board: four-sided, hung high on a mast at the infield centre
      {
        const me = S(0, 0), jm = new Mesher({}), Y = BOARD.Y, Hh = BOARD.Hh, Ww = BOARD.Ww;
        me.beam([0, 0, 0], [0, Y - Hh, 0], 0.9, PAINT.boardMast);
        me.box(0, 0, 0, 3.4, 0.6, 3.4, 0, [0.5, 0.5, 0.5]);
        me.box(0, Y - Hh - 0.3, 0, 2 * Ww + 0.6, 2 * Hh + 1.1, 2 * Ww + 0.6, 0, PAINT.board);
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const c = [d[0] * (Ww + 0.32), Y, d[1] * (Ww + 0.32)], r = [-d[1], 0, d[0]];
          const rr = [-r[0], 0, -r[2]];                             // right as seen by the viewer = up x d
          const Q = (dx, dy) => [c[0] + rr[0] * dx, c[1] + dy, c[2] + rr[2] * dx];
          jm.quad(Q(-Ww + 0.3, -Hh + 0.3), Q(Ww - 0.3, -Hh + 0.3), Q(Ww - 0.3, Hh - 0.3), Q(-Ww + 0.3, Hh - 0.3), white, [d[0], 0, d[1]], [0, 0, 1, 0, 1, 1, 0, 1]);
        }
        const jmm = new THREE.Mesh(jm.geometry(THREE), M.jumbo); jmm.name = "jumbo"; jmm.matrixAutoUpdate = false; jmm.updateMatrix(); group.add(jmm);
      }
      /* the infield care centre: a one-storey clinic with a window band, a
         glass entrance under a canopy, an ambulance bay with its roll-up door,
         the red cross, roof plant behind a parapet; the ambulance parked
         nose-out at the bay, ready for the track */
      {
        const s = CARE.s, u = CARE.u, f = LFs(s, u), me = Sat(s, u), WH = PAINT.careWall, RED = PAINT.careBand, GLS = [0.12, 0.16, 0.2];
        const {part}=room(f,me,"clinic");
        part(0,0,20.4,10.4,0,.25,[.6,.6,.58],"floor");
        part(0,0,20.1,10.1,4,4.62,RED,"floor");
        for (const sign of [-1,1]) {
          part(sign*9.9,0,.2,10,.25,4,WH);
          const z=sign*4.9;
          let left=-9.8;
          for (const x of sign<0?[-8,-5.4,-2.8,-.2,2.4,5,7.6]:[-3,-.45,3,8.15]) {
            const door=sign>0 && x===3, half=door?1.2:1.07;
            part((left+x-half)/2,z,x-half-left,.2,.25,4,WH);
            if (!door) {
              part(x,z,half*2,.2,.25,1.08,WH);
              part(x,z,half*2,.055,1.08,3.07,GLS,"glass");
              f.box(me,x,sign*5,1,2.28,.24,.08,PAINT.careCoping);
            }
            part(x,z,half*2,.2,door?2.65:3.07,4,WH);
            left=x+half;
          }
          part((left+9.8)/2,z,9.8-left,.2,.25,4,WH);
        }
        // Two treatment couches and a counter with trays and cabinets.
        for (const x of [-6,-2]) {
          part(x,0,1.18,2.18,.25,.89,[.38,.48,.51]);
          f.box(me,x,0,.89,1.18,2.18,.15,WH);
          f.box(me,x,-.71,1.04,1,.45,.15,white);
        }
        part(5,0,5,1,.25,1.2,WH);
        f.box(me,5,0,1.2,5.1,1.1,.1,RED);
        for (const x of [4,6]) f.box(me,x,0,1.3,.85,.15,.55,SLATE);
        f.box(me, 3.0, 6.3, 3.0, 4.2, 2.6, 0.22, WH);
        for (const x of [1.1, 4.9]) f.beam(me, x, 7.45, 0.25, x, 7.45, 3.0, 0.07, [0.6, 0.6, 0.6], 8);
        gl.quad(f.P(1.5, 5.6, 2.99), f.P(4.5, 5.6, 2.99), f.P(4.5, 7.0, 2.99), f.P(1.5, 7.0, 2.99), [1, 0.95, 0.85], f.V(0, -1, 0));
        // ambulance bay: frame and slatted roll-up door
        f.box(me, -6.5, 5.02, 0.25, 3.4, 0.05, 3.1, [0.7, 0.71, 0.72]);
        for (let k = 1; k < 8; k++) f.box(me, -6.5, 5.05, 0.25 + k * 0.39, 3.3, 0.02, 0.03, [0.55, 0.56, 0.57]);
        for (const x of [-8.3, -4.7]) f.box(me, x, 5.05, 0.25, 0.14, 0.1, 3.2, STEEL);
        // the red cross on the wall over the entrance
        f.box(me, 6.6, 5.03, 1.6, 1.3, 0.05, 0.36, RED); f.box(me, 6.6, 5.03, 1.13, 0.36, 0.05, 1.3, RED);
        // roof plant: two condensing units with fans, a vent
        for (const x of [-4, 2]) {
          f.box(me, x, -1, 4.12, 2.2, 1.2, 1.0, [0.74, 0.75, 0.74]);
          f.wheel(me, x - 0.5, -1, 5.14, 0.42, 0.04, "y", BLACK, null, 8); f.wheel(me, x + 0.5, -1, 5.14, 0.42, 0.04, "y", BLACK, null, 8);
        }
        f.wheel(me, 6, 2, 4.4, 0.25, 0.8, "y", ALU, null, 8);
        // the ambulance, nose out from the bay
        ambulance(me, gl, LF(f.P(-6.5, 10.4, 0), f.V(0, 0, 1), f.V(1, 0, 0)));
        infield.push([s, u, 10.2, 5.2, "clinic"]);
      }
      /* the media centre: two storeys, a glass curtain wall onto the track
         (lit rooms behind mullions, a spandrel between floors), a solid back,
         an outside stair to the roof, an entrance canopy, satellite dishes on
         the roof behind a rail; the flag poles out front */
      {
        const s = MEDIA.s, u = MEDIA.u, f = LFs(s, u), me = Sat(s, u), CL = PAINT.media, MUL = [0.28, 0.3, 0.33];
        const {part,flight}=room(f,me,"media");
        part(0,0,26.4,11.4,0,.25,[.6,.6,.58],"floor");
        part(0,-.4,26,10.2,3.65,3.9,CL,"floor");
        part(0,0,26.3,11.3,7.6,8.1,PAINT.mediaRoof,"floor");
        part(-12.9,-.4,.2,10.2,.25,7.6,CL);
        part(0,-5.4,26,.2,.25,7.6,CL);
        // The outside stair has a door at the intermediate landing.
        part(12.9,-.4,.2,10.2,.25,3.9,CL);
        for (const [a,b] of [[-5.5,-1.1],[.8,4.7]]) part(12.9,(a+b)/2,.2,b-a,3.9,7.6,CL);
        part(12.9,-.15,.2,1.9,6.2,7.6,CL);
        for (const y of [.25,3.9]) {
          for (let i=0;i<16;i++) {
            const x=-12+1.6*i;
            if (y>.3 || i!==4) {
              part(x,4.65,1.6,.18,y,y+.79,CL);
              part(x,4.65,1.6,.06,y+.79,y+3.21,PAINT.mediaGlass[y>.3?1:0],"glass");
            }
            f.box(me,x-.8,4.68,y,.065,.15,3.21,MUL);
          }
          part(0,4.65,26,.2,y+3.21,y+3.7,MUL);
          for (let x=-10;x<=10;x+=4) {
            part(x,-.4,3.1,1,y,y+.82,CL);
            f.box(me,x,-.4,y+.82,.86,.12,.48,SLATE);
            f.box(me,x,-1.45,y,.6,.55,.5,NAVY);
          }
        }
        f.box(me,-5.6,6.2,3.3,4.9,3,.2,[.85,.85,.84]);
        for (const x of [-7.9,-3.3]) f.beam(me,x,7.5,.25,x,7.5,3.3,.07,ALU,8);
        const sx=13.96;
        flight(sx,5.4,.8,.25,3.9,1.7,19);
        part(sx,-.15,1.97,1.9,3.7,3.9,STEEL,"floor");
        flight(sx,-1.1,-5.7,3.9,8.1,1.7,21);
        part(sx,-6.6,1.97,1.8,7.9,8.1,STEEL,"floor");
        part(12.1,-6.6,1.9,1.92,7.9,8.1,STEEL,"floor");
        // roof rail and the dishes on tripods
        for (const z of [-5.5, 5.5]) f.beam(me, -12.9, z, 9.1, 12.9, z, 9.1, 0.03, ALU);
        for (const x of [-12.9, 12.9]) f.beam(me, x, -5.5, 9.1, x, 5.5, 9.1, 0.03, ALU);
        if (hi) for (let x = -12; x <= 12; x += 3) for (const z of [-5.5, 5.5]) f.beam(me, x, z, 8.1, x, z, 9.1, 0.025, ALU);
        for (const [x, z, r] of [[-8, -2, 1.3], [-3, -2.4, 0.9], [4, -2, 1.1]]) {
          for (const [dx, dz] of [[-0.5, -0.4], [0.5, -0.4], [0, 0.5]]) f.beam(me, x + dx, z + dz, 8.1, x, z, 8.1 + r * 0.9, 0.03, STEEL);
          const A0 = f.V(0, 0.6, 0.8), al = Math.hypot(A0[0], A0[1], A0[2]), A = [A0[0] / al, A0[1] / al, A0[2] / al], c = f.P(x, z + 0.15, 8.1 + r * 1.05);
          cap(me, c, A, 1, r, [0.9, 0.9, 0.88], 12); cap(me, c, A, -1, r, [0.7, 0.7, 0.7], 12);
          f.beam(me, x, z + 0.15, 8.1 + r * 1.05, x, z + 0.15 + 0.8 * r * 0.8, 8.1 + r * 1.05 + 0.6 * r * 0.8, 0.02, STEEL);
        }
        infield.push([s, u, 13.2, 6.2, "media"]);
        // flag poles in front of it: the national flag between two checkered ones (base, pole, ball)
        const sg = B.get("signs");
        [[-6, 14, signs.checker], [0, 17, signs.flag], [6, 14, signs.checker]].forEach(([e, h, r]) => {
          const b = W3(s + e, u + 11, 0); me.beam(b, [b[0], h, b[2]], 0.09, [0.85, 0.85, 0.85], 6);
          me.box(b[0], 0, b[2], 0.6, 0.35, 0.6, core.frame(s + e, F2).yaw, [0.6, 0.6, 0.58]);
          me.box(b[0], h, b[2], 0.22, 0.22, 0.22, 0, [0.85, 0.72, 0.3]);
          const tt = tan(s + e), fw = 2.8, fh = 1.6;
          const Q2 = (dx, dy) => [b[0] + tt[0] * dx, h - 0.2 - fh + dy, b[2] + tt[2] * dx];
          sg.quad(Q2(0.1, 0), Q2(0.1 + fw, 0), Q2(0.1 + fw, fh), Q2(0.1, fh), white, nrm(s), signs.uvBL(r));
          sg.quad(Q2(0.1, 0), Q2(0.1 + fw, 0), Q2(0.1 + fw, fh), Q2(0.1, fh), white, inw(s), signs.uvBL(r, 1, 0));
        });
      }
    }

    yield;
    // ---- surroundings: the lot ring, parked cars, lamp posts, the far skyline ------------------------
    let bbox = null;
    if (opts.surroundings !== false) {
      const lot = BO.get("lot"), n = hi ? 180 : 90, XR = 205, ZR = 182;
      const ring = [], asph = [0.19, 0.19, 0.2];
      for (let i = 0; i < n; i++) {
        const s = i / n * L; core.toWorld(s, STAND.uBack - 1, 0, F);
        const a = Math.atan2(F.z, F.x), cx = Math.cos(a), cz = Math.sin(a);
        const k = Math.min(XR / Math.max(1e-6, Math.abs(cx)), ZR / Math.max(1e-6, Math.abs(cz)));
        ring.push([[F.x, -0.01, F.z], [cx * k, -0.01, cz * k]]);
      }
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; lot.quad(a[0], b[0], b[1], a[1], asph, up); }
      // corners of the rectangle the radial ring leaves out
      const R = rng(5150), yawOf = () => (R() < 0.5 ? 0 : Math.PI);
      /* parked cars: double rows nose to nose with a drive aisle between each
         pair, painted stalls, every car one instance of a real car shape
         (body, glasshouse, four wheels, lamps) in a road-car colour */
      const PAINT = [0xd8d8d6, 0xb9bcc0, 0x8a8e94, 0x55595f, 0x1c1d20, 0x1d2c4a, 0x5b1418, 0x2b3a2e, 0xa89a80, 0x9b1c1c, 0x2a4f8a, 0xe9e6dc].map(rgb);
      const parkSpots = [];
      const LINE = [0.85, 0.85, 0.8];
      for (const sgn of [1, -1]) {
        const z0 = sgn > 0 ? 69.7 + SP.outerU(0) + 10 : -(69.7 + STAND.uBack + 8);
        for (let pair = 0; pair < (hi ? 4 : 3); pair++) for (let side = 0; side < 2; side++) {
          const z = z0 + sgn * (pair * 17 + side * 5.2); if (Math.abs(z) > ZR - 4) continue;
          const yaw = (side === 0) === (sgn > 0) ? 0 : Math.PI;           // the two rows of a pair face each other
          for (let x = -164; x <= 164; x += 2.75) {
            if (sgn > 0 && Math.abs(x) < 26 && pair < 2) continue;          // the gate plaza
            if (hi) lot.quad([x - 1.375 - 0.05, 0.0, z - 2.5], [x - 1.375 + 0.05, 0.0, z - 2.5], [x - 1.375 + 0.05, 0.0, z + 2.5], [x - 1.375 - 0.05, 0.0, z + 2.5], LINE, up);
            if (R() > (hi ? 0.66 : 0.4)) continue;
            parkSpots.push(x + (R() - 0.5) * 0.25, z + (R() - 0.5) * 0.3, yaw + (R() - 0.5) * 0.05, (R() * PAINT.length) | 0);
          }
        }
      }
      if (parkSpots.length) {
        const cg = parkedCarGeometry(), n = parkSpots.length / 4;
        const im = new THREE.InstancedMesh(cg, M.struct, n); im.name = "lot_cars";
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), yAx = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), col = new THREE.Color();
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < n; i++) {
          const x = parkSpots[i * 4], z = parkSpots[i * 4 + 1], c = PAINT[parkSpots[i * 4 + 3]];
          q.setFromAxisAngle(yAx, parkSpots[i * 4 + 2]); pos.set(x, 0, z); m4.compose(pos, q, one); im.setMatrixAt(i, m4);
          col.setRGB(c[0], c[1], c[2]); im.setColorAt(i, col);
          x0 = Math.min(x0, x - 3); x1 = Math.max(x1, x + 3); z0 = Math.min(z0, z - 3); z1 = Math.max(z1, z + 3);
        }
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.userData.box = [x0, 0, z0, x1, 1.6, z1];
        im.computeBoundingSphere && im.computeBoundingSphere();
        surroundings.add(im);
      }
      // lamp posts: a footing, a tall pole, a cross arm and two luminaires
      const lg = BO.get("glow");
      for (const sgn of [1, -1]) for (let x = -150; x <= 150; x += 50) {
        const z = sgn * (ZR - 26 + 2.6), pf = LF([x, 0, z], [1, 0, 0], [0, 0, 1]);
        pf.box(lot, 0, 0, 0, 0.7, 0.7, 0.75, [0.6, 0.6, 0.58]);
        pf.beam(lot, 0, 0, 0.75, 0, 0, 11.2, 0.14, [0.42, 0.43, 0.45], 8);
        pf.box(lot, 0, 0, 11.1, 3.0, 0.14, 0.14, [0.42, 0.43, 0.45]);
        for (const e of [-1.45, 1.45]) {
          pf.box(lot, e, 0, 10.85, 0.9, 0.5, 0.25, [0.25, 0.26, 0.28]);
          pf.quad(lg, [e - 0.4, -0.2, 10.84], [e + 0.4, -0.2, 10.84], [e + 0.4, 0.2, 10.84], [e - 0.4, 0.2, 10.84], [1, 0.88, 0.62], [0, -1, 0]);
        }
      }
      // the far skyline and hills: one open band, unfogged, round the whole horizon
      const sky = new THREE.Mesh(new THREE.CylinderGeometry(820, 820, 110, 48, 1, true), M.sky);
      sky.position.y = 38; sky.name = "horizon"; sky.frustumCulled = false;
      surroundings.add(sky);
    }

    yield;
    // ---- the crowd: a group of the one crowd store (entities/crowdstore.js) under the venue group
    // every fan in the stands is a row: drawn by the store (re-cut on camera
    // moves, the GPU animates between), hit and counted by its damage path.
    // When the excitement crosses a step the cheering share changes clip.
    const crowdCount = crowd.x.length;
    let CS = root && root.CBZ && root.CBZ.crowds;
    const activeSeats=[], cheering=new Uint8Array(crowdCount), retired=new Uint8Array(crowdCount);
    const idleClips=["idle","waitEasy","talk","waitFolded","idle","waitHip"];
    const levels=new Float32Array(SECTORS);
    const resting=i=>crowd.stand[i] ? idleClips[(crowd.ph[i]*idleClips.length)|0] : "sit";
    let crowdG=null, crowdRow=null, exNow=0, cutT=0, since=9;
    let lastEvent=0, source=0, lastCode=-1;
    /* THE STANDS AS PEOPLE (opts.alive: the racing page). Besides the cheering
       above, by state.stands:
         wave    a sector (0..32, fractional) the wave is passing, or -1
         wreck   {s, x, z} something they are all looking at, or null
         leave   seconds since the show was over, 0 while it is on
       A fan who gets up STANDS: off the cushion, on the tread in front of it.
       Leaving, he sidles along his row to the nearest aisle, climbs it to the
       concourse and is gone; his seat is empty then. comeBack() fills the
       place again for the next night. `what` says what each one is doing. */
    const what = opts.alive ? new Uint8Array(crowdCount) : null;                     // 0 his own business, 1 cheer, 2 the wreck, 3 the wave, 4 on his way out, 5 gone
    let sweepK = 0, aisleOf = null, leftN = 0;
    const AF = {}, ASEC = {};
    function getUp(i, r, on) {                                                          // off the cushion on to his feet, or back down
      const C = CS.S, yaw = crowd.yaw[i], d = on && !crowd.stand[i] ? .34 : 0;
      C.x[r] = crowd.x[i] + Math.sin(yaw) * d; C.z[r] = crowd.z[i] + Math.cos(yaw) * d; C.y[r] = crowd.y[i] - (d ? .475 : 0); C.yaw[r] = yaw;
    }
    function lively(dt, state) {
      const st = state.stands, C = CS.S, N = activeSeats.length; if (!N) return true;
      const leaving = st.leave > 0, wreck = st.wreck, wave = st.wave == null ? -1 : st.wave;
      if (!leaving && wave < 0 && !wreck && !st.was) return false;
      st.was = leaving || wave >= 0 || !!wreck;                                      // one more pass after it, to sit everybody down
      let dirty = false;
      if (leaving && !aisleOf) {
        aisleOf = new Float32Array(crowdCount);
        for (let i = 0; i < crowdCount; i++) { let b = 1e9; for (const a of aisles) { const d = core.ds(seatS[i], a); if (Math.abs(d) < Math.abs(b)) b = d; } aisleOf[i] = b; }
      }
      const slice = leaving ? Math.ceil(N / 14) : Math.ceil(N / 8), ws = wreck ? core.wrapS(wreck.s) / L * SECTORS : 0;
      for (let q = 0; q < slice; q++) {
        sweepK = (sweepK + 1) % N; const i = activeSeats[sweepK], r = crowdRow[i];
        if (r < 0 || CS.life(r) !== CS.ALIVE || C.panicT[r] > 0) continue;
        const ph = crowd.ph[i], h2 = (ph * 13.7 + .21) % 1, sec = crowd.sector[i];
        if (leaving) {
          // whoever is beaten to it waits for the row: the ones by the aisle go first
          const da = aisleOf[i], t0 = 3 + Math.abs(da) * 1.1 + ((sec * .37 + ph * .25) % 1) * 34, t = st.leave - t0;
          if (t <= 0) { if (what[i] === 2 || what[i] === 3) { what[i] = 0; getUp(i, r, false); crowdG.anim(r, resting(i), ph, .18 + ph * .13); dirty = true; } continue; }
          if (what[i] === 5) continue;
          const vr = .62, va = .85 + h2 * .25, rowT = Math.abs(da) / vr, dir = Math.sign(da) || 1;
          let s = seatS[i], u = seatU[i], yaw, v;
          if (t < rowT) { s = core.wrapS(s + dir * vr * t); v = vr; core.frame(s, AF); yaw = AF.yaw + (dir < 0 ? Math.PI : 0); }
          else {
            s = core.wrapS(s + da + ((ph * 7.3) % 1 - .5) * .7); u += va * (t - rowT) * .8; v = va * .8; core.frame(s, AF); yaw = Math.atan2(AF.nx, AF.nz);
            if (u > STAND.uTop + 1.2) { what[i] = 5; leftN++; C.y[r] = -60; C.vx[r] = C.vz[r] = 0; dirty = true; continue; }
          }
          standSection(core, s, ASEC);
          const y = u < STAND.uC0 ? ASEC.y0 + Math.max(0, Math.floor((u - STAND.U0) / TRD)) * RS : u < STAND.uC1 ? ASEC.yX : u < STAND.uTop ? ASEC.y2 + Math.floor((u - STAND.uC1) / TRD) * RS : ASEC.yConc;
          core.toWorld(s, u, y, F);
          C.x[r] = F.x; C.y[r] = F.y; C.z[r] = F.z; C.yaw[r] = yaw; C.vx[r] = Math.sin(yaw) * v; C.vz[r] = Math.cos(yaw) * v; if (C.posT && CG.time) C.posT[r] = CG.time();
          if (what[i] !== 4) { what[i] = 4; cheering[i] = 0; crowdG.anim(r, "walk", ph, v * .74, false); }
          dirty = true; continue;
        }
        let w = 0;
        if (wave >= 0) { let d = wave - sec - ph * .35; if (d < -SECTORS / 2) d += SECTORS; if (d > SECTORS / 2) d -= SECTORS; if (d > 0 && d < 1.7 && h2 < .86) w = 3; }
        if (!w && wreck) { const d = Math.min(Math.abs(sec - ws), SECTORS - Math.abs(sec - ws)); if (h2 < .93 - d * .035) w = 2; }
        if (w === what[i]) continue;
        what[i] = w; dirty = true; cheering[i] = w ? 1 : 0;
        getUp(i, r, w > 0);
        if (!w) crowdG.anim(r, resting(i), ph, .18 + ph * .13);
        else if (w === 3) crowdG.anim(r, "cheer", ph, 1.1);
        else {
          C.yaw[r] = Math.atan2(wreck.x - crowd.x[i], wreck.z - crowd.z[i]);
          crowdG.anim(r, ph < .3 ? "racePoint" : ph < .6 ? "raceHands" : ph < .8 ? "film" : "idle", ph, .25 + ph * .2);
        }
      }
      if (dirty) crowdG.markDirty();
      return leaving || wreck || wave >= 0 && (state.excite || 0) < .4;
    }
    function comeBack() {
      if (!what || !crowdG) return;
      for (const i of activeSeats) { const r = crowdRow[i]; if (r < 0) continue; if (what[i]) { getUp(i, r, false); CS.S.vx[r] = CS.S.vz[r] = 0; crowdG.anim(r, resting(i), crowd.ph[i], .18 + crowd.ph[i] * .13); } what[i] = 0; cheering[i] = 0; }
      leftN = 0; crowdG.markDirty();
    }
    // the GPU crowd came after the bowl was built: dress everybody and let them in
    function dress() {
      CG = root.CBZ.crowdGPU; CS = root.CBZ.crowds; if (!CG || !CS) return false;
      sportLooks.clear(); for (const [k, w] of kinds) sportLooks.set(k, CG.look(w));
      for (let i = 0; i < crowdCount; i++) crowd.look[i] = sportLooks.get(kindOf[i]);
      return true;
    }
    function recut(dt,state) {
      if (!CS || !CG || !crowdCount) return;
      if (!crowdG) {
        // Keep capacity for people on the street and at the next venue.
        const max=Math.min(crowdCount,Math.floor((CS.cap?.() || crowdCount)*.92));
        CS.make?.(max,null);
        const budget=Math.min(max,CS.room?.() ?? max);
        if(!budget)return;
        crowdRow=new Int32Array(crowdCount).fill(-1);
        const seatOf=new Map();
        crowdG=CS.group({ name:"race",kind:"race",place:"the speedway",who:"race fans",
          parent:group,mode:opts.mode || "city",cap:budget,maxDraw:700,
          aff:{id:"fans:speedway",name:"race fans"},
          onLife:r=>{
            const i=seatOf.get(r);
            if(i!=null){crowdRow[i]=-1; retired[i]=1; cheering[i]=0; seatOf.delete(r);}
          },
          onYield:()=>{
            const g=crowdG,n=g?g.count():0;
            crowdG=null; crowdRow=null; lastCode=-1; activeSeats.length=0;
            cheering.fill(0); g?.dispose(); return n;
          }
        });
        if (!crowdG) return;
        // A phone has fewer available people than seats. Walk groups of
        // adjacent seats in a coprime order so a full store still covers
        // every turn and straight, even when another event has most rows.
        const blocks=Math.ceil(crowdCount/4);
        const gcd=(a,b)=>b ? gcd(b,a%b) : a;
        let stride=Math.max(1,Math.floor(blocks*.618));
        while(gcd(stride,blocks)>1)stride++;
        for(let k=0;k<blocks && activeSeats.length<budget;k++){
          const base=((k*stride)%blocks)*4;
          for(let i=base;i<base+4 && i<crowdCount && activeSeats.length<budget;i++){
            if(crowd.look[i]<0 || retired[i])continue;
            const ph=crowd.ph[i];
            const r=crowdG.add(crowd.x[i],crowd.y[i],crowd.z[i],crowd.yaw[i],crowd.look[i],
              resting(i),ph,.18+ph*.13,{scale:crowd.stand[i] ? .94+ph*.11 : 1});
            if(r>=0){crowdRow[i]=r;seatOf.set(r,i);activeSeats.push(i);}
          }
        }
      }
      if (opts.alive && state.stands && lively(dt, state)) return;
      // A pass, wreck or start is first seen in its own section, then by
      // the rest of the bowl. Follow a close duel around the bends.
      since+=dt; cutT-=dt;
      if(state.trigger!==lastEvent){
        lastEvent=state.trigger; source=core.wrapS(state.focusS||0)/L*SECTORS;
        since=state.trigger ? 0 : 9; cutT=0;
      }
      if(cutT>0)return;
      cutT=hi ? .16 : .21;
      const front=Math.floor(core.wrapS(state.focusS||0)/L*SECTORS);
      const team=state.board?.phase==="race" || state.board?.phase==="done" ? state.board.rows[0]?.slot ?? -1 : -1;
      const q=Math.round(exNow*8);
      const code=(((team+1)*10+q)*32+(q ? front : 0))*22+Math.min(21,Math.floor(since*10));
      if(code===lastCode)return;
      lastCode=code;
      const distance=(a,b)=>Math.min(Math.abs(a-b),SECTORS-Math.abs(a-b));
      for(let i=0;i<SECTORS;i++){
        const delay=distance(i,source)*.04, age=since-delay;
        const swell=age<0 ? 0 : Math.max(0,1-age/1.35);
        const near=Math.max(0,1-distance(i,front)/5);
        levels[i]=.018+(q/8)*(.38+near*.38)+swell*.46;
      }
      let dirty=false;
      for(let k=0;k<activeSeats.length;k++){
        const i=activeSeats[k],r=crowdRow[i];
        if(r<0 || CS.life(r)!==CS.ALIVE || CS.S.panicT[r]>0)continue;
        const ph=crowd.ph[i];
        const support=team>=0 && crowd.team[i]===team ? .18 : 0;
        const rise=((ph*7.13+.37)%1)<levels[crowd.sector[i]]+support ? 1 : 0;
        if(rise===cheering[i])continue;
        cheering[i]=rise;
        const feet=what && rise && ph>.28;                                           // (opts.alive: most of them get up for it)
        if(what){ what[i]=rise; getUp(i,r,!!feet); }
        const fist=(crowd.stand[i] || feet) && ph>.7;
        const clip=rise ? (crowd.stand[i] || feet ? (fist?"fist":"cheer") : "sitCheer") : resting(i);
        const rate=rise ? (fist?5:8)/(Math.PI*2)*(.84+.32*ph) : .18+ph*.13;
        crowdG.anim(r,clip,ph,rate); dirty=true;
      }
      if(dirty) crowdG.markDirty();
    }

    yield;
    // ---- emit the merged meshes ------------------------------------------------------------------
    yield* B.emitSteps(THREE, group, M);
    yield* BO.emitSteps(THREE, surroundings, M);
    const lampGeo = lampMe.geometry(THREE);
    lampGeo.attributes.color.setUsage(THREE.DynamicDrawUsage);
    const lampMesh = new THREE.Mesh(lampGeo, M.lamps); lampMesh.name = "startlights"; lampMesh.matrixAutoUpdate = false; lampMesh.updateMatrix();
    group.add(lampMesh);
    group.traverse((o) => { if (o.name === "halo") o.renderOrder = 3; });

    yield;
    // ---- the live bits ---------------------------------------------------------------------------
    const L_OFF = [0.07, 0.015, 0.015], L_RED = [1.0, 0.07, 0.04], L_GREEN = [0.12, 1.0, 0.25];
    function setLights(n, green) {
      const ca = lampGeo.attributes.color;
      for (let q = 0; q < lampQuads.length; q++) {
        const col = green ? L_GREEN : ((q >> 1) < n ? L_RED : L_OFF);
        for (let k = 0; k < 4; k++) ca.setXYZ(lampQuads[q] + k, col[0], col[1], col[2]);
      }
      ca.needsUpdate = true;
    }
    setLights(0, false);

    const pylonLast = []; let pylonN = -1;
    function setPylon(order) {
      const n0 = order ? order.length : 0;
      let same = n0 === pylonN; for (let i = 0; same && i < n0; i++) same = order[i] === pylonLast[i];
      if (same) return;
      pylonN = n0; for (let i = 0; i < n0; i++) pylonLast[i] = order[i];
      if (!pylonCv) return;
      const g = pylonCv.getContext("2d"), W = 128, H = 1024;
      g.fillStyle = "#050506"; g.fillRect(0, 0, W, H);
      g.fillStyle = "#c01818"; g.fillRect(0, 0, W, 34);
      const n = Math.max(1, Math.min(12, order ? order.length : 0)), rh = (H - 40) / Math.max(10, n);
      g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < n; i++) {
        const y = 40 + i * rh;
        g.fillStyle = i & 1 ? "#0b0c0e" : "#111316"; g.fillRect(4, y + 2, W - 8, rh - 4);
        g.fillStyle = i === 0 ? "#ffd22e" : "#f4f4f0";
        g.font = "900 " + Math.floor(rh * 0.72) + "px Impact, 'Arial Black', 'Oswald', sans-serif";
        g.fillText(String(order[i]), W / 2, y + rh / 2 + 2);
      }
      if (T.pylon) T.pylon.needsUpdate = true;
    }
    setPylon([]);

    let jumboManual = false, jumboKey = null;
    function drawJumbo(x) {
      if (!jumboCv) return;
      const g = jumboCv.getContext("2d"), W = 512, H = 288;
      if (x && typeof x === "object" && (x.getContext || x.width)) { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.drawImage(x, 0, 0, W, H); }
      else {
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#0b1a33"); gr.addColorStop(1, "#050a14");
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        g.fillStyle = "#f4f4f0"; g.textAlign = "center"; g.textBaseline = "middle";
        const s = String(x == null ? "" : x);
        g.font = "900 " + (s.length <= 3 ? 200 : s.length <= 8 ? 96 : 56) + "px Impact, 'Arial Black', 'Oswald', sans-serif";
        g.fillText(s, W / 2, H / 2 + 6);
      }
      if (T.jumbo) T.jumbo.needsUpdate = true;
    }
    // One live 512x288 texture serves all four faces. The timing bus
    // publishes at 2 Hz. Between updates only the flag and fans move.
    let screenBoard=null, screenPage=-1;
    function standingsScreen(board,page) {
      if(!jumboCv)return;
      const g=jumboCv.getContext("2d");
      const flag=board.flag,grid=board.phase==="grid"||board.phase==="idle";
      const color=flag==="yellow"?"#ffd044":flag==="checker"||flag==="white"?"#ffffff":"#67e2aa";
      const text=(s,x,y,size,ink,align="left")=>{
        g.fillStyle=ink;g.textAlign=align;g.font="800 "+size+"px system-ui, sans-serif";
        g.fillText(s,x,y);
      };
      g.textBaseline="middle";g.fillStyle="#0a1019";g.fillRect(0,0,512,288);
      g.fillStyle=color;g.fillRect(0,0,512,5);
      text("BULLRING",16,30,26,"#ffffff");
      const status=grid?"STARTING GRID":flag==="checker"?"FINISH":flag==="yellow"?"CAUTION":flag==="white"?"FINAL LAP":"LAP "+board.lap+" / "+board.laps;
      text(status,494,30,24,color,"right");
      const first=page*5;
      for(let k=0;k<5;k++){
        const row=board.rows[first+k];if(!row)break;
        const y=54+k*46;
        g.fillStyle=k%2?"#111c29":"#1a2939";g.fillRect(0,y,512,44);
        text(row.place,25,y+22,21,"#b9c9d8","center");
        g.fillStyle=liveries?.[row.slot]?.base||"#355275";g.fillRect(52,y+4,6,36);
        text("#"+row.number,69,y+22,21,"#dae2ed");
        text(row.name.toUpperCase(),142,y+22,23,"#ffffff");
        const detail=grid?"ROW "+Math.ceil(row.place/2):row.gap;
        text(detail,494,y+22,21,row.place===1?color:"#e7f1f7","right");
      }
      if(T.jumbo)T.jumbo.needsUpdate=true;
    }
    function setJumbo(x) { screenBoard=null; leaderKey=null; jumboManual = x != null; jumboKey = x; drawJumbo(x); }
    drawJumbo("");

    const FLAGS = { green: 0, yellow: 1, white: 2, checker: 3 };
    let t = 0, flagKey = null, leaderKey = null;
    const flagYaw = flagMesh.rotation.y;
    function update(dt, state) {
      t += dt || 0;
      state = state || {};
      const ex = Math.max(0, Math.min(1, state.excite || 0));
      exNow += (ex - exNow) * Math.min(1, (dt || 0) * 4);
      recut(dt||0,state);
      const fk = state.flag || "green";
      if (fk !== flagKey) { flagKey = fk; if (T.flag) T.flag.offset.x = (FLAGS[fk] || 0) * 0.25; flagMesh.visible = !opts.alive && fk in FLAGS; }
      flagMesh.rotation.y = flagYaw + Math.sin(t * 5.5) * 0.55;
      flagMesh.rotation.x = Math.sin(t * 11) * 0.12;
      if (!jumboManual && state.board?.rows?.length) {
        const page=Math.floor(t/4)%Math.ceil(state.board.rows.length/5);
        if(screenBoard!==state.board || screenPage!==page) {
          screenBoard=state.board;screenPage=page;
          standingsScreen(screenBoard,page);
        }
      } else if (!jumboManual && state.leaderNumber != null && state.leaderNumber !== leaderKey) { leaderKey = state.leaderNumber; drawJumbo(state.leaderNumber ? String(state.leaderNumber) : ""); }
    }

    yield;
    // ---- anchors (camera spots) ------------------------------------------------------------------
    const anchors = [];
    const A = (name, s, u, y, ls, lu, ly) => { const p = W3(s, u, y), q = W3(ls, lu, ly); anchors.push({ name, x: p[0], y: p[1], z: p[2], lookAt: { x: q[0], y: q[1], z: q[2] } }); };
    {
      const sec = (s) => standSection(core, s, SEC);
      const q = L / 4;
      A("tv_turn1", q * 0.72, STAND.uTop - 3, sec(q * 0.72).yTop + 3, q * 0.35, 0, 1.5);
      A("tv_turn2", q * 1.3, STAND.uTop - 3, sec(q * 1.3).yTop + 3, q * 1.7, 0, 1.5);
      A("tv_turn3", q * 2.7, STAND.uTop - 3, sec(q * 2.7).yTop + 3, q * 2.35, 0, 1.5);
      A("tv_turn4", q * 3.3, STAND.uTop - 3, sec(q * 3.3).yTop + 3, q * 3.7, 0, 1.5);
      A("tv_backstretch", L / 2, STAND.uTop - 2, sec(L / 2).yTop + 3.5, L / 2, 0, 1);
      const yR = sec(0).yConc + SUITES.lift + SUITE_H;
      A("tv_frontstretch", 0, STAND.uTop - SUITES.overhang - 0.5, yR + 2.5, 0, 0, 1);
      A("flagstand", -2.6, 8.6, FLAGSTAND.y + 1.7, -90, 0, 1);
      A("pit", 40, PIT.u, 3.2, -30, PIT.u, 0.5);
      A("infield", L / 2, -60, 6, L / 2 - 60, 0, 1);
      anchors.push({ name: "blimp", x: 0, y: 190, z: 250, lookAt: { x: 0, y: 0, z: -10 } });
    }

    yield;
    // ---- bbox (without the horizon band) ------------------------------------------------------------
    {
      const b = new THREE.Box3(), tmp = new THREE.Box3();
      group.traverse((o) => {
        if (!o.isMesh || o.name === "horizon") return;
        if (o.isInstancedMesh) { const q = o.userData.box; tmp.min.set(q[0], q[1], q[2]); tmp.max.set(q[3], q[4], q[5]); }
        else { o.updateMatrixWorld(true); o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); }
        b.union(tmp);
      });
      bbox = { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z };
    }

    function dispose() {
      if (crowdG) { crowdG.dispose(); crowdG = null; }
      group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const k in M) if (M[k] && M[k].dispose) M[k].dispose();
      for (const k in T) if (T[k]) T[k].dispose();
      if (signs.tex) signs.tex.dispose();
      if (group.parent) group.parent.remove(group);
    }

    return {
      group, surroundings, update, setLights, setPylon, setJumbo, dispose, anchors,
      flagstand: FLAGSTAND.at, flagTexture: T.flag, dress, comeBack, sectors: SECTORS, crowdLeft: () => leftN,
      crowdSpots: { x: crowd.x, z: crowd.z },
      /* the seats, for a host that promotes the fans near you to full rigs
         (city/island_speedway.js): seat i in core space, its row in the one
         crowd store (-1 when gone), its look */
      seats: {
        n: crowdCount, x: crowd.x, y: crowd.y, z: crowd.z, yaw: crowd.yaw, stand: crowd.stand, look: crowd.look,
        row: (i) => (crowdRow ? crowdRow[i] : -1),
        phase:crowd.ph, team:crowd.team, sector:crowd.sector, cheering,
        seatRise(s,u0){return !inAisle(core.wrapS(s)) && u0>=.315 ? .45+.06*(u0-.315)/(TRD-.315) : 0;},
        group: () => crowdG,
      },
      outerU: SP.outerU, mainEntrance: SP.mainEntrance, spec: SP,
      stats: { crowd: crowdCount, aisles: aisles.length, towers: spots.length, pitBoxes: PIT.boxes, bays, bbox, infield, rooms, crossRail, standSamples: sam.length - 1 },
    };
  }

  function build(THREE, core, opts) { return K.drain(buildSteps(THREE, core, opts)); }

  // =====================================================================
  // FAR: the whole place in a few thousand triangles
  // =====================================================================
  /* far(THREE, core, {quality}) -> { group, materials, stats, dispose }.

     THE STADIUM FROM A LONG WAY OFF. build() is 158k..347k triangles, 13k..38k
     fans and a third of a second of one thread, so a host that streams (Gang
     City on a phone) cannot keep it standing, and until it stood there was
     nothing at all: from an aircraft the speedway was its own car park.

     far() is the same building from the same numbers: standSection, STAND,
     SUITES, CANOPY, the tower spots and their baked light, the pit and garage
     plan, the paints above. It draws what an eye a few hundred metres off can
     resolve: the banked surface in its bands, the SAFER wall and the catch
     fence, both tiers as coarse steps in their seat colours, the canopies, the
     suites' lit glass, every mast and lamp bank with its halo, the infield's
     buildings and the transporters. No fans, no signs, no small parts.

     It carries no painted texture (it stays in memory for good): what the
     surfaces' textures average to goes into its vertex colours (K.FAR_TINT,
     NOISE_MEAN). Its two tiny textures are the halo and the chain link, and
     its materials are build()'s recipes, so a lamp or a wall reads the same
     in either form. 4 draw calls, ~7k triangles, under half a megabyte.

     The host shows it whenever build()'s output is not standing, and hands
     over with core/sight.js's crossfade (city/island_speedway.js). */
  const NOISE_MEAN = [0.769, 0.769, 0.769];       // what build()'s "race-venue-noise" averages to (linear); the check paints it
  const FAR = { step: 16, canopy: 12, t1: 5, t2: 6 };   // metres between stations on a straight / along a canopy; rows per coarse step
  function far(THREE, core, opts) { const it = farSteps(THREE, core, opts); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* farSteps(THREE, core, opts) {
    opts = opts || {};
    const hi = opts.quality !== "low";
    const D = core.DIMS, L = D.L, PIT = core.PIT, SP = spec(core), TINT = K.FAR_TINT, FN = K.fenceSpec(core);
    const spots = towerSpots(core, hi ? 18 : 12);
    const lit = lightField(core, spots);
    const st = new Mesher({ lit }), gl = new Mesher({}), halo = new Mesher({}), ln = new Mesher({});
    const F = {}, F2 = {}, secA = {}, secB = {}, SEC = {};
    const up = [0, 1, 0], white = [1, 1, 1];
    const W3 = (s, u, y) => { core.toWorld(s, u, y, F); return [F.x, F.y, F.z]; };
    const nrm = (s) => { core.frame(s, F2); return [F2.nx, 0, F2.nz]; };
    const inw = (s) => { core.frame(s, F2); return [-F2.nx, 0, -F2.nz]; };
    const tan = (s) => { core.frame(s, F2); return [F2.tx, 0, F2.tz]; };
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const V = (c) => [c[0] * NOISE_MEAN[0], c[1] * NOISE_MEAN[1], c[2] * NOISE_MEAN[2]];          // a venue paint under its noise
    const TK = (c) => [c[0] * TINT.noise[0], c[1] * TINT.noise[1], c[2] * TINT.noise[2]];           // a track paint under the track's
    /* a rigid frame at (s, u) like build()'s: x along the stand, z outward */
    const LFs = (s, u) => {
      core.frame(s, F2); const X = [F2.tx, 0, F2.tz], Z = [F2.nx, 0, F2.nz]; core.toWorld(s, u, 0, F); const o = [F.x, 0, F.z];
      const P = (x, z, y) => [o[0] + X[0] * x + Z[0] * z, y, o[2] + X[2] * x + Z[2] * z];
      return {
        P, Z,
        // centre (x, z), bottom y, sizes w (along x), d (along z), h; an optional paint for the top
        box(x, z, y, w, d, h, col, top) { st.boxv(P(x, z, y + h / 2), [X[0] * w / 2, 0, X[2] * w / 2], [0, h / 2, 0], [Z[0] * d / 2, 0, Z[2] * d / 2], col, { noBottom: true, cols: top ? [0, 0, 0, top] : null }); },
      };
    };

    yield;
    // ---- stations round the lap: FAR.step on the straights, closer in the turns, and every place the section changes
    const sam = [];
    {
      const hard = [SUITES.s0, SUITES.s1, -GATE.hw, GATE.hw].map((e) => core.wrapS(e)).concat(K.surfaceSeams(core));
      for (let s = 0; s < L;) { if (!hard.some((h) => Math.abs(s - h) < FAR.step * 0.3)) sam.push(s); s += FAR.step / (1 + 30 * Math.abs(core.frame(s, F2).k)); }
      for (const h of hard) sam.push(h);
      sam.sort((a, b) => a - b);
      sam.push(L + sam[0]);
    }

    yield;
    // ---- the infield grass first: every overlay on it is drawn after it, and wins its ties
    {
      const contour = [];
      for (let i = 0; i < sam.length - 1; i++) { core.toWorld(sam[i], D.APRON_IN, 0, F); contour.push(new THREE.Vector2(F.x, F.z)); }
      if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
      for (const f of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const a = contour[f[0]], b = contour[f[1]], c = contour[f[2]];
        st.tri([a.x, -0.02, a.y], [b.x, -0.02, b.y], [c.x, -0.02, c.y], TINT.grass, up);
      }
    }

    yield;
    // ---- the bowl, station to station ---------------------------------------------------------
    const TRD = STAND.TREAD, RS = STAND.RISER;
    // a tread of the far tier is concrete strip + seat, less the stair aisles; its riser is the seat backs where build() draws them
    const seatShare = (TRD - 0.3) / TRD * (1 - 2 * AISLE.hw / AISLE.pitch), backShare = hi ? 0.44 / RS : 0;
    for (let i = 0; i < sam.length - 1; i++) {
      if (i % 8 === 7) yield;
      const s0 = sam[i], s1 = sam[i + 1], sm = (s0 + s1) / 2;
      standSection(core, s0, secA); standSection(core, s1, secB);
      const iw = inw(sm), ow = nrm(sm);
      const flat = (u0, u1, fa, col) => st.quad(W3(s0, u0, fa(secA)), W3(s1, u0, fa(secB)), W3(s1, u1, fa(secB)), W3(s0, u1, fa(secA)), col, up);
      const wall = (u, f0, f1, col, face) => st.quad(W3(s0, u, f0(secA)), W3(s1, u, f0(secB)), W3(s1, u, f1(secB)), W3(s0, u, f1(secA)), col, face);
      // the racing surface in its bands, the apron
      for (const b of (K.isConcrete(core, sm) ? TINT.concrete : TINT.asphalt)) st.quad(W3(s0, b[0]), W3(s1, b[0]), W3(s1, b[1]), W3(s0, b[1]), [b[2], b[3], b[4]], up);
      st.quad(W3(s0, D.APRON_IN), W3(s1, D.APRON_IN), W3(s1, D.INNER), W3(s0, D.INNER), TK(K.PAINT.apron), up);
      // the SAFER wall's face, its top and the walkway, the fascia wall
      wall(D.WALL_U, (c) => c.wallTop - D.WALL_H, (c) => c.wallTop, TINT.safer, iw);
      flat(D.WALL_U, STAND.U0 - 0.25, (c) => c.wallTop, V(CONC));
      wall(STAND.U0 - 0.25, (c) => c.wallTop, (c) => c.y0 + 0.95, V(FASCIA), iw);
      // a tier as coarse steps: each tread at the mean height of the rows it stands for
      const tier = (n, per, uStart, yOf, yEnd, seat) => {
        const tread = V(mix(CONC, seat, seatShare)), riser = V(mix(CONC, [seat[0] * 0.8, seat[1] * 0.8, seat[2] * 0.8], backShare));
        for (let r = 0; r < n; r += per) {
          const g = Math.min(per, n - r), lift = (r + (g - 1) / 2) * RS, r2 = r + g;
          const yf = (c) => yOf(c) + lift;
          flat(uStart + r * TRD, uStart + r2 * TRD, yf, tread);
          if (r2 < n) { const l2 = (r2 + (Math.min(per, n - r2) - 1) / 2) * RS; wall(uStart + r2 * TRD, yf, (c) => yOf(c) + l2, riser, iw); }
          else wall(uStart + r2 * TRD, yf, yEnd, riser, iw);
        }
      };
      tier(STAND.T1, FAR.t1, STAND.U0, (c) => c.y0, (c) => c.yX, seatColour(core, sm, 0));
      flat(STAND.uC0, STAND.uC1, (c) => c.yX, V(CONC));                                  // cross-aisle
      wall(STAND.uC1, (c) => c.yX, (c) => c.y2, V(FASCIA), iw);                            // vom wall
      tier(STAND.T2, FAR.t2, STAND.uC1, (c) => c.y2, (c) => c.yConc, seatColour(core, sm, 1));
      // top: concourse and the outer wall, or the suites
      if (!inSuites(core, sm)) {
        flat(STAND.uTop, STAND.uBack, (c) => c.yConc, V(CONC));
        wall(STAND.uBack, () => 0, (c) => c.yConc + STAND.PARA, V(PAINT.outer), ow);
      } else {
        const uB = STAND.uBack + SUITES.depth, uF = STAND.uTop - SUITES.overhang;
        const yF = (c) => c.yConc + SUITES.lift, yR = (c) => yF(c) + SUITE_H;
        flat(STAND.uTop, uB, (c) => c.yConc, V(CONC));
        let y = 0;
        for (const bd of SUITE_BANDS) {
          const h = bd[0], la = SUITE_LEAN * y / SUITE_H, lb = SUITE_LEAN * (y + h) / SUITE_H;
          const a = W3(s0, uF - la, yF(secA) + y), b = W3(s1, uF - la, yF(secB) + y), c = W3(s1, uF - lb, yF(secB) + y + h), d = W3(s0, uF - lb, yF(secA) + y + h);
          if (bd[1] === "glass") gl.quad(a, b, c, d, PAINT.suiteGlass[y < 3 ? 0 : 1], iw);
          else st.quad(a, b, c, d, bd[1] === "sign" ? TINT.sponsorsWide[(Math.floor(core.wrapS(sm + 400) / 26)) % 4] : V(PAINT.suiteSlab), iw);
          y += h;
        }
        st.quad(W3(s0, uF - SUITE_LEAN, yR(secA)), W3(s1, uF - SUITE_LEAN, yR(secB)), W3(s1, uB, yR(secB)), W3(s0, uB, yR(secA)), V(PAINT.suiteRoof), up);
        wall(uB, Math.abs(core.ds(0, sm)) < GATE.hw ? () => GATE.h : () => 0, yR, V(PAINT.outer), ow);
      }
      // the catch fence's chain link: the vertical sheet and the inward-leaning top
      {
        const ya = FN.top(s0), yb = FN.top(s1), U0 = s0 / FN.REP, U1 = s1 / FN.REP, lh = Math.hypot(FN.LEAN, D.FENCE_H - FN.VERT) / FN.REP;
        ln.quad(W3(s0, FN.UP, ya), W3(s1, FN.UP, yb), W3(s1, FN.UP, yb + FN.VERT), W3(s0, FN.UP, ya + FN.VERT), white, null, [U0, 0, U1, 0, U1, FN.VERT / FN.REP, U0, FN.VERT / FN.REP]);
        ln.quad(W3(s0, FN.UP, ya + FN.VERT), W3(s1, FN.UP, yb + FN.VERT), W3(s1, FN.UP - FN.LEAN, yb + D.FENCE_H), W3(s0, FN.UP - FN.LEAN, ya + D.FENCE_H), white, null, [U0, 0, U1, 0, U1, lh, U0, lh]);
      }
    }
    // suite block ends
    for (const se of [SUITES.s0, SUITES.s1]) {
      standSection(core, se, SEC); const t = tan(se), sg = se < 0 ? -1 : 1;
      const face = [t[0] * sg, 0, t[2] * sg], uB = STAND.uBack + SUITES.depth, uF = STAND.uTop - SUITES.overhang;
      const yF = SEC.yConc + SUITES.lift, yR = yF + SUITE_H;
      st.quad(W3(se, uF, yF), W3(se, uB, yF), W3(se, uB, yR), W3(se, uF - SUITE_LEAN, yR), V(PAINT.suiteEnd), face);
      st.quad(W3(se, STAND.uBack, 0), W3(se, uB, 0), W3(se, uB, SEC.yConc), W3(se, STAND.uBack, SEC.yConc), V(PAINT.outer), face);
    }
    // the sponsor boards on the fascia, each in its ground colour
    for (const [s, len, k] of fasciaBoards(core)) {
      standSection(core, s, secA); standSection(core, s + len, secB);
      const u = STAND.U0 - 0.27;
      st.quad(W3(s, u, secA.wallTop + 0.7), W3(s + len, u, secB.wallTop + 0.7), W3(s + len, u, secB.wallTop + 3.0), W3(s, u, secA.wallTop + 3.0), TINT.sponsors[k % 8], inw(s + len / 2));
    }

    yield;
    // ---- canopies between the towers ------------------------------------------------------------
    for (const [s0, s1] of canopySpans(core, spots)) {
      const n = Math.max(2, Math.ceil((s1 - s0) / FAR.canopy)), uB = STAND.uBack - 0.1, uF = STAND.uTop - CANOPY.reach;
      for (let j = 0; j < n; j++) {
        const sa = s0 + (s1 - s0) * j / n, sb = s0 + (s1 - s0) * (j + 1) / n;
        standSection(core, sa, secA); standSection(core, sb, secB);
        const bA = secA.yConc + CANOPY.back, bB = secB.yConc + CANOPY.back, fA = secA.yConc + CANOPY.front, fB = secB.yConc + CANOPY.front;
        st.quad(W3(sa, uF, fA + 0.35), W3(sb, uF, fB + 0.35), W3(sb, uB, bB + 0.35), W3(sa, uB, bA + 0.35), V(PAINT.canopyTop), up);
        st.quad(W3(sa, uF, fA), W3(sb, uF, fB), W3(sb, uB, bB), W3(sa, uB, bA), V(PAINT.canopyUnder), [0, -1, 0]);
        st.quad(W3(sa, uF, fA), W3(sb, uF, fB), W3(sb, uF, fB + 0.35), W3(sa, uF, fA + 0.35), V(PAINT.canopyFront), inw(sa));
        st.quad(W3(sa, uB, bA), W3(sb, uB, bB), W3(sb, uB, bB + 0.35), W3(sa, uB, bA + 0.35), V(PAINT.canopyBack), nrm(sa));
      }
    }

    yield;
    // ---- light towers: the mast, the bank, its lamps and its halo, as build() draws them ---------
    for (const sp of spots) {
      yield;
      const TP = towerPose(core, sp), HW = LAMP.HW, HH = LAMP.HH, X = TP.X, Y = TP.Y, Z = TP.Z;
      st.beam(TP.p0, TP.p1, 0.42, V(PAINT.mast));
      st.beam(TP.p1, TP.neck, 0.2, V(PAINT.mast), 3);
      st.boxv(TP.c, [X[0] * HW, 0, X[2] * HW], [Y[0] * HH, Y[1] * HH, Y[2] * HH], [Z[0] * 0.3, Z[1] * 0.3, Z[2] * 0.3], V(PAINT.bank));
      const BF = bankFace(TP);
      for (const q of BF.lamps) gl.quad(q[0], q[1], q[2], q[3], PAINT.lamp, Z);
      halo.quad(BF.halo[0], BF.halo[1], BF.halo[2], BF.halo[3], white, Z, [0, 0, 1, 0, 1, 1, 0, 1]);
    }

    yield;
    // ---- the main gate: the lit recess, its piers and the slab over the plaza -----------------------
    {
      const uO = SP.outerU(0), Wd = GATE.hw * 2, Hd = GATE.h, f = LFs(0, 0), yaw = core.frame(0, F2).yaw;
      gl.quad(f.P(-Wd / 2, uO - 1.5, 0.02), f.P(Wd / 2, uO - 1.5, 0.02), f.P(Wd / 2, uO - 1.5, Hd), f.P(-Wd / 2, uO - 1.5, Hd), PAINT.gateWarm, f.Z);
      for (const sg of [-1, 1]) { const p = f.P(sg * (Wd / 2 + 0.7), uO + 0.5, 0); st.box(p[0], p[1], p[2], 1.4, Hd + 2.4, 1.2, yaw, V(PAINT.gatePier)); }
      const p = f.P(0, uO + 3.2, Hd + 0.3); st.box(p[0], p[1], p[2], 6.4, 0.6, Wd + 5, yaw, V(PAINT.gateSlab));
    }

    yield;
    // ---- the infield -------------------------------------------------------------------------------
    {
      const G = SP.tunnel.garage, GS = garageSpan(core), g0 = GS[0], g1 = GS[1];
      const cut = (a, b, step) => { const n = Math.max(1, Math.ceil((b - a) / step)), out = []; for (let j = 0; j <= n; j++) out.push(a + (b - a) * j / n); return out; };
      // the strip between the pit wall and the apron, the hauler lane behind the garages
      { const c = cut(PIT.s0 - 6, PIT.s1 + 6, FAR.step), u0 = PIT.wallU + 0.3, u1 = D.APRON_IN - 0.05;
        for (let j = 0; j < c.length - 1; j++) st.quad(W3(c[j], u0, 0.025), W3(c[j + 1], u0, 0.025), W3(c[j + 1], u1, 0.025), W3(c[j], u1, 0.025), V(PAINT.pitStrip), up); }
      { const c = cut(PIT.boxS(0) - 9, PIT.boxS(PIT.boxes - 1) + 9, FAR.step);
        for (let j = 0; j < c.length - 1; j++) st.quad(W3(c[j], G.uB - 0.05, 0.015), W3(c[j + 1], G.uB - 0.05, 0.015), W3(c[j + 1], G.uB - 27.5, 0.015), W3(c[j], G.uB - 27.5, 0.015), V(PAINT.haulerLane), up); }
      // pit road: the asphalt fast lane and the concrete stalls, split at the apron's crease as build() splits it
      {
        const c = cut(PIT.inS, PIT.s0, FAR.step).concat(cut(PIT.s0, PIT.s1, FAR.step).slice(1), cut(PIT.s1, PIT.outS, FAR.step).slice(1));
        const asp = TK(K.PAINT.pitAsphalt), conc = TK(K.PAINT.pitBox), pY = (s, u) => K.pitY(core, s, u);
        for (let j = 0; j < c.length - 1; j++) {
          const s = c[j], s1 = c[j + 1], A = K.pitLane(core, s), B = K.pitLane(core, s1);
          const boxes = Math.abs(core.ds(0, s)) < PIT.s1 + 0.01 && Math.abs(core.ds(0, s1)) <= PIT.s1 + 0.01 && Math.abs(core.ds(0, (s + s1) / 2)) < PIT.s1;
          const lanes = boxes ? [[-0.5, 0.5 - K.PIT_STALL_W / PIT.w, asp], [0.5 - K.PIT_STALL_W / PIT.w, 0.5, conc]] : [[-0.5, 0.5, asp]];
          for (const [fa, fb, col] of lanes) {
            const ua0 = A[0] + A[1] * fa, ub0 = A[0] + A[1] * fb, ua1 = B[0] + B[1] * fa, ub1 = B[0] + B[1] * fb;
            for (const [lo, hiU] of [[-Infinity, D.APRON_IN], [D.APRON_IN, Infinity]]) {
              const cl = (u) => Math.min(hiU, Math.max(lo, u));
              const a0 = cl(ua0), b0 = cl(ub0), a1 = cl(ua1), b1 = cl(ub1);
              if (b0 - a0 < 1e-4 && b1 - a1 < 1e-4) continue;
              st.quad(W3(s, a0, pY(s, a0)), W3(s1, a1, pY(s1, a1)), W3(s1, b1, pY(s1, b1)), W3(s, b0, pY(s, b0)), col, up);
            }
          }
        }
      }
      // the pit wall
      { const c = cut(PIT.s0 - 6, PIT.s1 + 6, FAR.step), wc = TK(K.PAINT.pitWall), h = K.PIT_WALL.h, ui = PIT.wallU - K.PIT_WALL.t, uo = PIT.wallU + K.PIT_WALL.t;
        for (let j = 0; j < c.length - 1; j++) {
          const s = c[j], s1 = c[j + 1];
          st.quad(W3(s, ui, 0), W3(s1, ui, 0), W3(s1, ui, h), W3(s, ui, h), wc, inw(s));
          st.quad(W3(s, uo, 0), W3(s1, uo, 0), W3(s1, uo, h), W3(s, uo, h), wc, nrm(s));
          st.quad(W3(s, ui, h), W3(s1, ui, h), W3(s1, uo, h), W3(s, uo, h), wc, up);
        } }
      // the garage block: roof, back, front, the awning over pit road, the two ends
      { const c = cut(g0, g1, FAR.step * 2);
        for (let j = 0; j < c.length - 1; j++) {
          const s = c[j], s1 = c[j + 1];
          st.quad(W3(s, G.uB, G.H), W3(s1, G.uB, G.H), W3(s1, G.uF, G.H), W3(s, G.uF, G.H), V(PAINT.garageRoof), up);
          st.quad(W3(s, G.uB, 0), W3(s1, G.uB, 0), W3(s1, G.uB, G.H), W3(s, G.uB, G.H), V(PAINT.garageBack), inw(s));
          st.quad(W3(s, G.uF, 0), W3(s1, G.uF, 0), W3(s1, G.uF, G.H), W3(s, G.uF, G.H), V(PAINT.garageFront), nrm(s));
          st.quad(W3(s, G.uF, G.H - 0.9), W3(s1, G.uF, G.H - 0.9), W3(s1, G.uF + 2.6, G.H - 0.7), W3(s, G.uF + 2.6, G.H - 0.7), V(PAINT.garageAwning), up);
        }
        for (const se of [g0, g1]) { const sg = se < 0 ? -1 : 1, t = tan(se); st.quad(W3(se, G.uB, 0), W3(se, G.uF, 0), W3(se, G.uF, G.H), W3(se, G.uB, G.H), V(PAINT.garageBack), [t[0] * sg, 0, t[2] * sg]); } }
      // the transporters, each in its team's colour behind its own stall: the trailer, the tractor
      for (let b = 0; b < PIT.boxes; b++) {
        if (b === SP.tunnel.bay) continue;
        const f = LFs(PIT.boxS(b), G.uB - HAULER.gap), tc = V(TEAM[b % TEAM.length]);
        f.box(0, -HAULER.TL / 2, HAULER.Y0, 2 * HAULER.TW, HAULER.TL, HAULER.Y1 - HAULER.Y0, tc, V(PAINT.haulerRoof));
        f.box(0, -7.6, 0.42, 2.5, 7.4, HAULER.Y0 - 0.42, tc);
        f.box(0, -17.95, 1.15, 2.4, 2.4, 2.85, tc); f.box(0, -19.75, 1.15, 2.4, 1.3, 1.85, tc); f.box(0, -21.45, 0.55, 1.9, 1.9, 1.4, tc);
      }
      // the scoring pylon: plinth, frame, the screen cabinet, the crown and its red cap
      { const f = LFs(PIT.boxS(SP.tunnel.bay), G.uB - PYLON_BACK);
        f.box(0, 0, 0, 5.0, 2.6, 1.2, V([0.62, 0.62, 0.6]));
        f.box(0, 0, 1.2, 3.9, 1.2, 6.3, V([0.17, 0.18, 0.2]));
        f.box(0, 0, 7.5, 4.2, 1.4, 25, V(PAINT.pylon));
        f.box(0, 0, 32.5, 4.6, 1.8, 2.2, V(PAINT.pylonCrown), V(PAINT.pylonCap)); }
      // the video board on its mast
      st.beam([0, 0, 0], [0, BOARD.Y - BOARD.Hh, 0], 0.9, V(PAINT.boardMast));
      st.box(0, BOARD.Y - BOARD.Hh - 0.3, 0, 2 * BOARD.Ww + 0.6, 2 * BOARD.Hh + 1.1, 2 * BOARD.Ww + 0.6, 0, V(PAINT.board));
      // the care centre (white, the red band) and the media centre (its lit curtain wall onto the track)
      { const f = LFs(CARE.s, CARE.u);
        f.box(0, 0, 0.25, 20, 10, 3.75, V(PAINT.careWall));
        f.box(0, 0, 4.0, 20.1, 10.1, 0.62, V(PAINT.careBand), V(PAINT.careCoping)); }
      { const f = LFs(MEDIA.s, MEDIA.u);
        f.box(0, -0.4, 0.25, 26, 10.2, 7.35, V(PAINT.media));
        f.box(0, 0, 7.6, 26.3, 11.3, 0.5, V(PAINT.mediaRoof));
        for (const [y0, y1] of [[0.55, 3.45], [4.35, 7.35]]) gl.quad(f.P(-12.8, 4.71, y0), f.P(12.8, 4.71, y0), f.P(12.8, 4.71, y1), f.P(-12.8, 4.71, y1), PAINT.mediaGlass[y0 < 1 ? 0 : 1], f.Z); }
    }

    yield;
    // ---- emit: four meshes --------------------------------------------------------------------------
    const group = new THREE.Group(); group.name = "race_venue_far";
    const T = { halo: haloTex(THREE), link: K.linkTex(THREE) };
    if (T.link) T.link.anisotropy = 1;
    const M = {
      struct: new THREE.MeshLambertMaterial({ vertexColors: true }),
      link: K.linkMat(THREE, T.link),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      // (no fog on the halo: it is light added to the picture, and fog would add the fog's colour instead)
      halo: new THREE.MeshBasicMaterial({ map: T.halo, color: 0xfff0d8, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    };
    const _cbzF = typeof window !== "undefined" ? window.CBZ : null;
    if (_cbzF && _cbzF.terrainFogScale) for (const mk of ["struct", "link", "glow"]) _cbzF.terrainFogScale(M[mk], 0.10);
    const stats = { draws: 0, tris: 0, verts: 0, towers: spots.length, stations: sam.length - 1, bbox: null };
    const box = new THREE.Box3();
    for (const [key, me] of [["struct", st], ["link", ln], ["glow", gl], ["halo", halo]]) {
      yield;
      if (!me.nv) continue;
      M[key].name = "race-far-" + key;
      const mesh = new THREE.Mesh(me.geometry(THREE, { noUV: key === "struct" || key === "glow" }), M[key]);
      mesh.name = key; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      if (key === "halo") mesh.renderOrder = 3;
      group.add(mesh);
      stats.draws++; stats.tris += me.I.length / 3; stats.verts += me.nv;
      me.P = me.N = me.UV = me.C = me.I = null;                  // (what measured the venue for these still knows them)
      box.union(mesh.geometry.boundingBox);
    }
    stats.bbox = { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y, z0: box.min.z, z1: box.max.z };
    function dispose() {
      group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const k in M) M[k].dispose();
      for (const k in T) if (T[k]) T[k].dispose();
      if (group.parent) group.parent.remove(group);
    }
    return { group, materials: [M.struct, M.link, M.glow, M.halo], stats, dispose };
  }

  const api = { build, buildSteps, far, farSteps, spec, CANOPY, SUITE_H, NOISE_MEAN, FAR };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const CBZ = root.CBZ = root.CBZ || {};
    CBZ.race = CBZ.race || {};
    CBZ.race.venue = api;
  }
})(typeof window !== "undefined" ? window : null);

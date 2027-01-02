/* src/city/snow_range.js
   THE MERCY RANGE: the mountains north of Pinecrest, their shape, what one stands on, their picture.

   Mount Mercy over the village with the ski run in its col, and the high range behind it, are one block of land, carved by
   world/mountain_carve.js. Nothing rises at the village, the lake, the lodge, the road and the plain: those are the mouths of its
   valleys. It stands on the country's plate (city/continent.js). What is worked out here is the relief over that, a point every
   five metres; the picture (world/range_land.js) and the ground one walks on are both these points.

     CBZ.mercy
       .carve(lots)         a generator: the shape. lots: [{ cx, cz, hx, hz }], world frame, whatever else must stay level
       .relief(x, z)        metres over the plate (0: not the range); .height(x, z) the ground there; .normal(x, z, out)
       .lay(root)           a generator: the picture. When the plate is there
       .wood(root, clear)   a generator: its firs, after lay. clear(x, z): none here. .plant(root, name, list, o) any other firs
       .ice(root)           the frozen lake
       .woodAt(x, z)        how much wood a place carries, .snowAt(x, z) how much snow lies there, 0..1 (after lay)
       .run                 { x(z), y(z), z0, z1, half }: the piste's middle line, its height, world frame
       .lift, .cabin        where the chairlift and the hunter's cabin stand (the plan's frame: the world less dx, dz)
       .summits             [{ x, z }], world frame                                                                                 */
(function (C) {
  "use strict";
  if (!C || !C.mtnCarve) return;
  const { min, max, abs, hypot, sin, exp, floor, PI } = Math, N = C.mtnGrain;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sm = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
  // (everything below is in the plan's frame; the world plan may set the whole country down somewhere else)
  const OFF = (C.worldOff && C.worldOff("snow")) || { dx: 0, dz: 0 }, DX = OFF.dx, DZ = OFF.dz;
  const FINE = 5, PARCEL = 400, PX = 8, PZ = 8, X0 = -1450, Z0 = -4100, NX = PX * 80 + 1, NZ = PZ * 80 + 1, HX = (NX + 1) >> 1, HZ = (NZ + 1) >> 1;
  // Mount Mercy's ground (the snow country's, world/worldplan.js), and the high range's behind it
  const FOOT = (C.worldFoot && C.worldFoot("snow")) || { cx: 350 + DX, cz: -1450 + DZ, hx: 546, hz: 429 };
  const MERCY = { x0: FOOT.cx - FOOT.hx - DX, x1: FOOT.cx + FOOT.hx - DX, z0: FOOT.cz - FOOT.hz - DZ, z1: FOOT.cz + FOOT.hz - DZ }, GREAT = { x0: -1450, x1: 1750, z0: -4100, z1: MERCY.z0 };
  const world = (b) => ({ minX: b.x0 + DX, maxX: b.x1 + DX, minZ: b.z0 + DZ, maxZ: b.z1 + DZ });
  C.mtnMercyBounds = world(MERCY); C.mtnGreatBounds = world(GREAT);

  // ---- what must stay as it is --------------------------------------------------
  const RUN = { z0: -1705, z1: -1275, half: 11 }, JUMPS = [[-1390, 2.4, 20], [-1470, 3.0, 22], [-1555, 3.4, 24], [-1620, 2.6, 20]];
  const down = (z) => cl((-z - 1290) / 400), runX = (z) => { const t = down(z); return 470 + sin(t * PI * 1.35) * 9 + sin(t * PI * 3.2) * 3; };
  // the graded trail, and its kickers [lip, how high, how long a run-up]: the snow curls up to the lip and falls away behind it
  function runY(z) { let y = 1.4 + 113 * Math.pow(down(z), 1.28); for (const [at, a, l] of JUMPS) { const d = z - at; if (d > -l && d < 12) y += a * Math.pow(d <= 0 ? 1 + d / l : 1 - d / 12, 2); } return y; }
  // base and top station; the cable's height over the ground at each; how far under it the line is cleared
  const LAKE = { x: 180, z: -1380, r: 91 };
  const LIFT = { bx: 300, bz: -1275, tx: 470, tz: -1655, baseY: 12.6, topY: 18.6, clear: 10 }, CABIN = { x: 700, z: -1385 };
  // level ground: [x, z, half width, half depth, the metres it takes to be mountain again] or, round, [x, z, radius, 0, metres]
  const LEVEL = [[LAKE.x, LAKE.z, LAKE.r, 0, 35], [360, -1250, 31, 25, 34], [640, -1230, 146, 106, 90], [470, -1125, 9, 114, 30], [500, -1230, 39, 9, 30], [415, -1230, 63, 10, 24], [CABIN.x, CABIN.z, 18, 15, 24], [LIFT.bx, LIFT.bz, 26, 22, 28]];
  let level = LEVEL;
  // Outside the current radius even on one axis, this lot cannot limit the slope.
  function off(f, x, z, limit) {
    const dx = abs(x - f[0]), dz = abs(z - f[1]);
    if (dx - f[2] >= limit || dz - (f[3] || f[2]) >= limit) return Infinity;
    return f[3] ? hypot(max(0, dx - f[2]), max(0, dz - f[3])) : max(0, hypot(dx, dz) - f[2]);
  }

  const smax = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; };

  // ---- where it rises -----------------------------------------------------------
  // the valleys that lead out of the high range, from the plain up: [x, z, x, z, ...]
  const VALES = [[-760, -1800, -690, -2260, -560, -2560, -470, -2860], [250, -2010, 215, -2330, 300, -2620, 470, -2860], [1120, -1800, 1090, -2300, 1190, -2620, 1130, -2920],
    [-420, -4200, -330, -3760, -250, -3380], [770, -4200, 720, -3740, 760, -3340], [-1550, -3080, -1180, -2960, -880, -2900], [1850, -2840, 1590, -2800, 1400, -2860], [-1560, -3820, -1240, -3680]];
  // the summits: [x, z, how much more it is lifted, how far round]
  const HORNS = [[120, -1880, 0.3, 130], [345, -1830, 1.7, 125], [610, -1830, 0.8, 120], [705, -1690, 0.3, 115],
    [-1120, -2230, 0.5, 200], [-790, -2580, 0.8, 220], [-390, -2200, 0.7, 180], [40, -2700, 1.0, 230], [430, -2330, 0.6, 190], [880, -2780, 1.1, 240], [1370, -2230, 0.8, 210], [-820, -3360, 1.1, 280], [250, -3420, 1.5, 300], [1260, -3340, 1.2, 290]];
  // the crests between them, and the arms of Mount Mercy round its summit: [x, z, x, z]. The land reaches so far to both sides
  const line = (a, b) => [HORNS[a][0], HORNS[a][1], HORNS[b][0], HORNS[b][1]];
  const SPINE = [line(4, 5), line(5, 7), line(6, 5), line(7, 8), line(7, 9), line(9, 10), line(5, 11), line(11, 12), line(7, 12), line(12, 13), line(9, 13)];
  const ARMS = [[345, -1830, 215, -1720], [215, -1720, 110, -1540], [345, -1830, 120, -1880], [120, -1880, -70, -1800], [440, -1850, 470, -1720], [470, -1720, 470, -1410], [345, -1830, 440, -1850], [440, -1850, 610, -1830], [610, -1830, 700, -1690], [700, -1690, 770, -1570], [610, -1830, 740, -1910], [400, -1840, 330, -2010], [610, -1830, 640, -1980]];
  // The same ridges are tested at each of the 411k survey points. Compute
  // the line vectors once. Only take a length if it can beat the closest
  // one so far, keeping the original projection and Math.hypot precision.
  function segments(lines) {
    return lines.map(([x, z, x1, z1]) => {
      const ux = x1 - x, uz = z1 - z;
      return { x, z, ux, uz, length2: ux * ux + uz * uz };
    });
  }
  const SPINE_SEG = segments(SPINE), ARM_SEG = segments(ARMS);
  function from(lines, x, z) {
    let d = 1e9;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], ax = x - l.x, az = z - l.z;
      const t = cl((ax * l.ux + az * l.uz) / l.length2);
      const dx = ax - t * l.ux, dz = az - t * l.uz;
      if (abs(dx) < d && abs(dz) < d) d = min(d, hypot(dx, dz));
    }
    return d;
  }
  // where the rock is broken: straight lines across the range, some through a crest. Water finds them, and they are its gullies
  function broken(x, z) {
    let m = 0; const w = 60 * (N(x, z, 260, 51) - 0.5);
    for (const [a, b, gap, s] of [[0.978, 0.208, 104, 52], [0.829, -0.559, 178, 53]]) {
      const u = x * a + z * b + w, v = z * a - x * b, i = floor(u / gap), j = floor(v / 700 + N(i * 7.3, 0, 1, s)), r = N(i, j, 1, s + 4); if (r < 0.34) continue;
      m = max(m, r * (1 - sm(0, 12 + 22 * r, abs(u - (i + 0.24 + 0.52 * N(i, j, 1, s + 8)) * gap))));
    }
    return m;
  }
  const crest = (x, z) => { const d = from(SPINE_SEG, x, z) / 150; return exp(-d * d) * (0.7 + 0.6 * N(x, z, 300, 84)); };
  const horn = (x, z) => { let m = 0; for (const [a, b, s, r] of HORNS) { const d = ((x - a) * (x - a) + (z - b) * (z - b)) / (r * r); if (d < 2.5) m += s * exp(-d * 1.6); } return m; };
  const beds = (x, z) => x * -0.17 + z * 0.15 + 40 * N(x, z, 300, 79);
  // 0 in the bed of a valley .. 1 on the land between two; its head is high ground
  function between(x, z) {
    let m = 1; const wx = x + 90 * (N(x, z, 260, 81) - 0.5), wz = z + 90 * (N(x, z, 260, 82) - 0.5);
    for (const V of VALES) { const n = V.length / 2 - 1; for (let i = 0; i < n; i++) {
      const a = V[i * 2], b = V[i * 2 + 1], ux = V[i * 2 + 2] - a, uz = V[i * 2 + 3] - b, t = cl(((wx - a) * ux + (wz - b) * uz) / (ux * ux + uz * uz));
      const dx = wx - a - ux * t, dz = wz - b - uz * t;
      if (abs(dx) >= 230 || abs(dz) >= 230) continue;
      const up = (i + t) / n, d = hypot(dx, dz);
      if (d < 230) m = min(m, mix(sm(20, 230 - 60 * up, d), 1, up * up * 0.55));
    } }
    return m;
  }
  // the pass behind Mount Mercy lies between these
  const behind = (x) => sm(-420, -150, x) * sm(1150, 850, x);
  // how many metres inside the ground the range has for itself
  function room(x, z) {
    const w = 340 * N(x, z, 520, 71) + 90 * (N(x, z, 190, 72) - 0.5), wx = x + 70 * (N(x, z, 210, 63) - 0.5), wz = z + 70 * (N(x, z, 210, 64) - 0.5);
    const great = min(min(x - GREAT.x0, GREAT.x1 - x, z - GREAT.z0) - 20 - w, 330 + 420 * N(x, z, 540, 73) - from(SPINE_SEG, x, z), -1870 - w * 0.6 - z - 130 * behind(x)), mercy = min(110 + 170 * N(x, z, 250, 74) + 60 * sm(-1560, -1760, z) - from(ARM_SEG, wx, wz), min(x - MERCY.x0, MERCY.x1 - x) - 170 * N(x, z, 170, 65));
    let r = smax(great, mercy, 90);
    for (const f of level) { const d = off(f, x, z, r + 9) - 9; if (d < r) r = d; }
    return r;
  }
  // how cold it is, 0..1: the south faces over the village the least
  const coldAt = (x, z) => 0.86 + 0.10 * sm(-1650, -3300, z);
  /* THE SKI HILL. Round the run the whole slope is snow, from the summit to the valley: a white strip down a green hill is a
     carpet, and off it one rode on grass. Away from the run it has holes, then it is patches; longest it lies in the hollows.
     So it goes toward the valley floor as well, but for the ground beside the run. 1 all snow .. 0 none; h: metres over the plate */
  function hill(x, z, h, flow) {
    const off = hypot(x - runX(z), 1.4 * max(0, -1700 - z, z + 1270)); if (off > 270 || h < 0.3) return 0;
    const wide = 1 - sm(40, 200, off + 100 * (N(x, z, 90, 93) - 0.5) + 44 * (N(x, z, 31, 94) - 0.5) - 60 * flow), n = 26 * (N(x, z, 44, 97) - 0.5) + 12 * (N(x, z, 14, 92) - 0.5), beside = exp(-Math.pow(max(0, off - 14) / 26, 2));
    return min(wide, max(sm(-2, 27, h + n + 14 * flow), 0.9 * beside)) * sm(0.3, mix(4.5, 1.2, beside), h);
  }
  // the wood stands in groves with bays and glades between them, wider apart the higher it climbs, and on the ski hill
  function stands(X, Z) {
    const x = X - DX, z = Z - DZ, h = relief(X, Z), wide = 0.10 * sm(60, 150, h) + 0.03 * sm(0.25, 0.7, hill(x, z, h, 0));
    return sm(0.39, 0.50, 0.6 * N(x, z, 170, 101) + 0.28 * N(x, z, 64, 102) + 0.12 * N(x, z, 23, 103) - wide);
  }
  // how much snow a place is given, however steep it is. (It thins out in patches before the range ends: the plain has none)
  function given(x, z, h, gx, gz, flow, cold) {
    const on = hill(x, z, h, flow), line = mix(360, 45, cold) + 110 * (N(x, z, 190, 61) - 0.5) - 80 * flow; if (h < line - 120) return on;
    const l = hypot(gx, gz) + 1e-4, sun = max(0, -gz / l), lee = -(gx * 0.94 + gz * 0.34) / l, foot = sm(0.4, 7, h) * sm(2, 30, h + 26 * (N(x, z, 60, 98) - 0.5) + 14 * (N(x, z, 19, 99) - 0.5));
    return max(on, foot * sm(-70, 70, h - line - 60 * sun * (1 - cold * 0.6) + 45 * lee));
  }
  const SPEC = { x0: X0 - 10, z0: Z0 - 10, w: 3220, d: 3140, salt: 47, tilt: beds,
    lift(x, z, o) {
      const r = room(x, z), m = sm(-2140, -2040, z), near = mix(sm(0, 520, r), sm(0, 190, r), m), q = horn(x, z);
      const gap = 1 - 0.72 * behind(x) * exp(-Math.pow((z + 2100 + 40 * sin(x / 190)) / 70, 2)), e = x - runX(z) + 24 * (N(x, z, 90, 83) - 0.5), g = (v) => exp(-v * v);
      const spur = 1 + m * (0.42 * g(e / 46) * sm(-1780, -1700, z) - 0.62 * (g((e - 122) / 58) + g((e + 118) / 58)) * sm(-1290, -1420, z) * sm(-1860, -1760, z) - 0.30 * g(e / 80) * sm(-1690, -1740, z));
      const up = mix((0.52 + 0.80 * (m < 1 ? crest(x, z) : 0) + 0.80 * q) * (0.08 + 0.92 * (m < 1 ? between(x, z) : 1)), (0.55 + 0.75 * q) * spur, m);
      o.up = r > 0 ? (0.06 + 0.94 * near) * (0.5 + N(x, z, 420, 75)) * up * gap : 0; if (o.up < 0.004) o.up = 0;
      o.hard = mix(0.40 + 0.42 * N(x, z, 120, 77) + 0.42 * N(x, z, 330, 78), 0.52 + 0.46 * N(x, z, 95, 77) + 0.42 * N(x, z, 260, 78) + 0.25 * sm(-1840, -1910, z), m) * (mix(0.82, 0.92, m) + 0.30 * min(1.7 - 0.7 * m, q)) * (1 - 0.5 * broken(x, z) * (1 - 0.75 * (1 - m) * min(1, q))); o.near = near; o.bed = beds(x, z); o.line = 170 * (N(x, z, 410, 76) - 0.42) - 95 * m;
    },
    snow(x, z, h, gx, gz, flow) {
      const g = given(x, z, h, gx, gz, flow, coldAt(x, z)); if (!g) return 0; const l = hypot(gx, gz) + 1e-4;
      return max(g * (1 - sm(0, 0.5, l - 0.60 - 0.30 * flow + 0.13 * (gx * 0.94 + gz * 0.34) / l + 0.30 * (N(x, z, 70, 62) - 0.5))), hill(x, z, h, flow) * (1 - 0.75 * sm(0.34, 0.56, 1 - 1 / hypot(1, l))));
    } };
  /* THE RUN AND THE LIFT ARE LAID INTO IT. The run comes down a wide spur of snow off the col; beside it the ground may stand no
     higher than a skier can see over. The line of the lift is cleared under its cable. */
  function works(x, z, h) {
    const lx = LIFT.tx - LIFT.bx, lz = LIFT.tz - LIFT.bz, ll = hypot(lx, lz), t = ((x - LIFT.bx) * lx + (z - LIFT.bz) * lz) / (ll * ll);
    if (t > 0 && t < 1) {
      const far = abs((x - LIFT.bx) * lz - (z - LIFT.bz) * lx) / ll, w = 1 - sm(12, 42, far), top = LIFT.baseY + (runY(LIFT.tz) + LIFT.topY - LIFT.baseY) * t - LIFT.clear + far * 0.35;
      if (w > 0 && h > top) h -= (h - top) * w;
    }
    if (z > RUN.z0 - 260 && z < RUN.z1 + 20) {
      const back = max(0, RUN.z0 - z), y = runY(z) - 0.0016 * back * back - 0.10 * back, d = max(0, abs(x - runX(z)) - RUN.half), foot = sm(0, 40, RUN.z1 + 20 - z), on = foot * sm(0, 40, z - RUN.z0 + 60);
      const hi = y + 3 + 0.62 * d; if (h > hi) h -= (h - hi) * (1 - sm(40, 80, d)) * on;
      const lo = y - 1.5 - 0.30 * d - 0.004 * d * d + 6 * (N(x, z, 40, 91) - 0.5) * sm(6, 40, d); if (lo > -8) h = mix(h, smax(h, lo, 8), foot);
      h = mix(h, y, (1 - sm(0, 25, d)) * on);
    }
    return h;
  }

  // ---- the field ----------------------------------------------------------------
  const G = { x0: X0 + DX, z0: Z0 + DZ, w: PX * PARCEL, d: PZ * PARCEL, fine: FINE, parcel: PARCEL, nx: NX, nz: NZ, px: PX, pz: PZ, hx: HX, h: null, snow: null, scree: null, flow: null, rugged: (p, r) => !!(HIGH && HIGH[r * PX + p]) };
  let REL = null, HIGH = null;                                   // the relief at every point (under the plate where the range has no ground), and which parcels have any
  function sign(lots) {
    if (!C.bakeSig) return null;
    const g = []; for (let z = Z0; z < Z0 + G.d; z += 160) for (let x = X0; x < X0 + G.w; x += 160) { SPEC.lift(x, z, OUT); g.push(OUT.up, OUT.hard, OUT.line, room(x, z)); }
    return C.bakeSig("mercy-ground|4|" + C.bakeHash({ l: lots, r: RUN, j: JUMPS, i: LIFT }) + "|" + C.bakeHashArr(new Float32Array(g)));
  }
  const OUT = { h: 0, rock: 0, scree: 0, flow: 0, snow: 0, up: 0, hard: 0, near: 0, bed: 0, line: 0 };
  function* carve(lots) {
    level = LEVEL.concat((lots || []).filter((l) => l.cx > G.x0 && l.cx < G.x0 + G.w && l.cz > G.z0 && l.cz < G.z0 + G.d).map((l) => [l.cx - DX, l.cz - DZ, l.hx, l.hz, 52]));
    const key = sign(level), got = key && C.bakeGet && C.bakeGet("mercy-ground", key);
    if (got && got.h && got.h.length === NX * NZ) { REL = got.h; G.snow = got.snow; G.scree = got.scree; G.flow = got.flow; }
    else {
      const R = yield* C.mtnCarve(SPEC); let F = new Float32Array(NX * NZ); G.snow = new Uint8Array(NX * NZ); G.scree = new Uint8Array(HX * HZ); G.flow = new Uint8Array(HX * HZ);
      for (let j = 0; j < NZ; j++) {
        for (let i = 0; i < NX; i++) {
          const x = X0 + i * FINE, z = Z0 + j * FINE, k = j * NX + i, r = room(x, z); if (r < -60) { F[k] = -14; continue; }
          let on = 1; R.at(x, z, OUT); let h = works(x, z, OUT.h); for (const f of level) { const d = off(f, x, z, f[4]); if (d < f[4]) on *= sm(0, f[4], d); } on = max(on, (1 - sm(RUN.half + 2, RUN.half + mix(20, 70, sm(-1330, -1410, z)), abs(x - runX(z)))) * sm(-1254, -1276, z)); h *= on;
          F[k] = h > 0.6 || r > 25 ? h : mix(h, max(-14, min(-0.4, r * 0.22)), 1 - sm(0.05, 0.6, h));                      // (where it ends it goes on under the plate)
          G.snow[k] = 255 * OUT.snow * on; if (!((i | j) & 1)) { const e = (j >> 1) * HX + (i >> 1); G.scree[e] = 255 * OUT.scree * on; G.flow[e] = 255 * OUT.flow * on; }
        }
        if (!(j & 15)) yield;
      }
      REL = Uint16Array.from(F, (v) => (v + 20) * 50 + 0.5); F = null;        // 2 cm steps, as the bake has it: every later visit's ground
      if (key && C.bakePut) C.bakePut("mercy-ground", key, { h: REL, snow: G.snow, scree: G.scree, flow: G.flow });
    }
    HIGH = new Uint8Array(PX * PZ);
    for (let r = 0; r < PZ; r++) for (let p = 0; p < PX; p++) { let top = 0; for (let j = r * 80; j <= r * 80 + 80; j++) for (let i = p * 80; i <= p * 80 + 80; i++) top = max(top, REL[j * NX + i]); HIGH[r * PX + p] = top > 1025 ? 1 : 0; }
  }
  // as the mesh has it: a square is two triangles
  function read(A, x, z) {
    const X = (x - G.x0) / FINE, Z = (z - G.z0) / FINE; if (!A || !(X >= 0 && Z >= 0 && X < NX - 1 && Z < NZ - 1)) return -14;
    const i = floor(X), j = floor(Z), u = X - i, v = Z - j, k = j * NX + i, b = A[k + 1], c = A[k + NX]; return u + v <= 1 ? A[k] + (b - A[k]) * u + (c - A[k]) * v : A[k + NX + 1] + (c - A[k + NX + 1]) * (1 - u) + (b - A[k + NX + 1]) * (1 - v);
  }
  // REL is (metres + 20) * 50; read gives -14 outside the field, which no point of it can be
  const rel = (x, z) => { const q = read(REL, x, z); return q < 0 ? -14 : q / 50 - 20; };
  const relief = (x, z) => { const h = rel(x, z); return h > 0 ? h : 0; }, plate = (x, z) => (C.countryReliefAt ? max(0, C.countryReliefAt(x, z)) : 0);
  const height = (x, z) => { const h = rel(x, z), p = plate(x, z); return h > 0 ? max(p, G.h ? read(G.h, x, z) : p + h) : p; };
  function normal(x, z, out) { const e = 0.75, g = (a, b) => (G.h ? read(G.h, a, b) : rel(a, b)); return out.set((g(x - e, z) - g(x + e, z)) / (2 * e), 1, (g(x, z - e) - g(x, z + e)) / (2 * e)).normalize(); }

  // ---- the picture --------------------------------------------------------------
  // what grows on it is the country's own turf (world/textures_surface.js), so that one cannot see where the plate ends and it begins
  const TURF = C.GROUND_TURF_GLSL ? "diffuseColor.rgb*=mix(vec3(1.0),groundTurf(lp.xz,eye,1.0),smoothstep(0.88,1.22,diffuseColor.g/max(diffuseColor.r,1e-4)));" : "";
  let LAND = null;
  const snowAt = (x, z) => { const i = Math.round((x - G.x0) / FINE), j = Math.round((z - G.z0) / FINE); return G.snow && i >= 0 && j >= 0 && i < NX && j < NZ ? G.snow[j * NX + i] / 255 : 0; };
  function* lay(root) {
    if (!REL || !C.rangeLand || G.h) return;
    G.h = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) { for (let i = 0; i < NX; i++) G.h[j * NX + i] = plate(G.x0 + i * FINE, G.z0 + j * FINE) + (REL[j * NX + i] / 50 - 20); if (!(j & 63)) yield; }
    const L = C.landSkin, pts = []; for (let z = RUN.z1 + 14; z >= RUN.z0 - 4; z -= 9) pts.push([runX(z) + DX, z + DZ]); const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const PISTE = { pts, cum, half: RUN.half + 1 }, run = L.run(PISTE), here = (x, z) => relief(x, z); if (C.snowLook) C.snowLook.groom("mercy", PISTE);
    LAND = C.rangeLand({ name: "Mercy Range", field: G, height: (x, z) => plate(x, z) + rel(x, z), level: here, wood: { from: [1.5, 8, 5, 24], line: 165 },
      coldAt: (x, z) => coldAt(x - DX, z - DZ), snowGiven: (x, z, h, gx, gz, flow, cold) => given(x - DX, z - DZ, here(x, z), gx, gz, flow, cold), cold: `(0.86+0.10*smoothstep(${(1650 - DZ).toFixed(1)},${(3300 - DZ).toFixed(1)},-lp.z))`,
      hem: (x, z) => 1 - sm(2, 18, here(x, z)), turf: TURF, grows: stands,
      ask: (sh) => L.ask(sh, { run, still: true, sun: !!C.aerialHaze, blades: 1, uniforms: LAND.shade.uniforms, decl: LAND.shade.glsl + (C.GROUND_TURF_GLSL || "") + "\n" }),
      air(m, own) {
        m.onBeforeCompile = own; m.customProgramCacheKey = () => "mercy-range-4" + L.key; if (C.terrainFogScale) C.terrainFogScale(m, 0.08); return m;            // (the plate's own air: city/continent.js)
      } });
    // its colour: the country's at the foot, drier and browner the higher it lies
    const high = [new THREE.Color(0x6d6c4a), new THREE.Color(0x6b665a)], low = new THREE.Color(0x5b6b43), t = new THREE.Color();
    yield* LAND.lay(root, {}, (col, x, z) => {
      const h = here(x, z), n = N(x, z, 90, 95); if (C.countryToneAt && C.countryToneAt(x, z, t)) col.copy(t).convertLinearToSRGB(); else col.copy(low);
      col.lerp(high[0], 0.85 * sm(14, 110, h + sm(3, 40, h) * (50 * (n - 0.5) + 24 * (N(x, z, 33, 96) - 0.5)))).lerp(high[1], sm(120, 260, h)); return 0;
    });
    G.scree = G.flow = null;                  // (only the pictures read them, and they are made)
    C.countryToneAt = null; M.look = LAND.look; M.shade = LAND.shade;
  }

  // ---- its firs -----------------------------------------------------------------
  const H = (x, z, s) => (C.hash01 ? C.hash01(x, z, s) : N(x, z, 1, s));
  /* The woods' own fir (world/vegetation.js), narrow as it grows in the cold: a bole and a spire of boughs, one and the same tree
     from near to far (world/treelod.js). list: [{ x, y, z, h }]. o.solid: one cannot walk through it, o.site: world/treeaudit.js */
  function* plant(root, name, list, o) {
    const K = C.vegetationKit, n = list.length; o = o || {}; if (!K || !n) return;
    // (a slope in the mountain's shade has its firs in it)
    const shady = (m, was) => { const own = was.onBeforeCompile, key = was.customProgramCacheKey; m.onBeforeCompile = function (sh, r) { own.call(this, sh, r); LAND.shade.foot(sh); }; m.customProgramCacheKey = function () { return key.call(this) + "|mercy-shade"; }; m.userData = Object.assign({}, was.userData, { shady: true }); return m; }, lit = (m) => (LAND ? shady(m.clone(), m) : m);
    const leaf = K.leaves(K.geometry("conifer-spire")), bole = new THREE.InstancedMesh(K.geometry("conifer-wood"), lit(K.material("conifer-wood")), n), crown = new THREE.InstancedMesh(leaf.geometry, lit(leaf.material), n);
    const cB = new Float32Array(n * 3), cC = new Float32Array(n * 3), feet = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), L = C.forestLook;
    const box = (g) => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; }, boxes = [box(bole.geometry), box(crown.geometry)];
    const part = (P, b) => C.treeAabbPush(P, m, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 63) yield;
      const { x, y, z, h } = list[i], w = h / 28 * 0.85, r = h * (0.135 + 0.055 * H(x, z, 0x91)) / 3.15, e = 0.76 * w, under = min(y, height(x - e, z), height(x + e, z), height(x, z - e), height(x, z + e)), P = o.site && C.treeRegisterTree ? [] : null;
      q.setFromAxisAngle(Y, H(x, z, 0x92) * 2 * PI);
      m.compose(p.set(x, under - 0.3, z), q, s.set(w, (y + h * 0.97 - under + 0.3) / 28, w)); bole.setMatrixAt(i, m); if (P) part(P, boxes[0]);
      m.compose(p.set(x, y + h * 0.05, z), q, s.set(r, h * 0.95 / 23, r)); crown.setMatrixAt(i, m); if (P) { part(P, boxes[1]); C.treeRegisterTree(o.site, under, P); }
      const white = 0.34 * snowAt(x, z); if (L) { L.tint(col, x, z, { conifer: true, closure: 0.8, alt: cl(h < 12 ? 1 : 0.4), sun: 0.5, site: "mountain" }); col.r *= 1.5; col.g *= 0.62; } else col.setRGB(0.13, 0.30, 0.22);      // (a dark, dull green up here)
      cC.set([mix(col.r, 0.62, white), mix(col.g, 0.68, white), mix(col.b, 0.74, white)], i * 3);
      if (L) L.bark(col, x, z, { conifer: true }); else col.setRGB(0.26, 0.21, 0.17); cB.set([col.r, col.g, col.b], i * 3);
      feet.push(x, y, z, max(1.2, r * 3.15 * 0.9), 0);
      if (o.solid && C.colliders) { const c = { minX: x - e, maxX: x + e, minZ: z - e, maxZ: z + e, y0: 0, y1: y + h * 0.4, ref: null }; if (C.standing) C.standing.mark(c, C.standing.trunk(e * 0.5, h)); C.colliders.push(c); }
    }
    bole.instanceColor = new THREE.InstancedBufferAttribute(cB, 3); crown.instanceColor = new THREE.InstancedBufferAttribute(cC, 3); crown.customDepthMaterial = K.depthMaterial("conifer-spire") || undefined;
    for (const [I, k] of [[bole, "boles"], [crown, "crowns"]]) { I.name = name + "-" + k; I.castShadow = true; I.receiveShadow = true; I.frustumCulled = false; I.userData.sceneryScale = true; I.userData.forestBelt = name; root.add(I); }
    yield;
    const far = C.treeLod && C.treeLod.adopt({ parts: [{ im: bole, slot: 1, mid: K.midGeometry("conifer-wood") }, { im: crown, slot: 0 }], name, key: "mercy-firs", root, size: 256 }), fm = far && far.imp && far.imp.material;
    if (fm && LAND && !fm.userData.shady) shady(fm, fm).needsUpdate = true;
    if (C.treeFoot) C.treeFoot.add(root, feet, { name, heightAt: height, fogScale: 0.08 });
  }
  /* THE WOOD OF THE RANGE, where the picture has it painted: thick at the foot, small and far apart toward the line where it ends.
     None on the run, under the lift's cable, and where clear(x, z) says so. */
  function* wood(root, clear) {
    if (!LAND) return 0;
    const step = (C.deviceClass === "phone" ? 14 : 10.5) / Math.sqrt(max(0.1, C.forestLook && C.forestLook.density ? C.forestLook.density("mountain") : 1)), list = [], lx = LIFT.tx - LIFT.bx, lz = LIFT.tz - LIFT.bz, ll = hypot(lx, lz);
    for (let j = 0, nz = floor(G.d / step); j < nz; j++) {
      for (let i = 0, nx = floor(G.w / step); i < nx; i++) {
        const x = G.x0 + (i + 0.5 + 0.9 * (H(i, j, 0x71) - 0.5)) * step, z = G.z0 + (j + 0.5 + 0.9 * (H(i, j, 0x72) - 0.5)) * step, w = LAND.woodAt(x, z); if (!w || w < 0.42 + 0.4 * H(i, j, 0x73)) continue;
        const ax = x - DX, az = z - DZ, far = abs((ax - LIFT.bx) * lz - (az - LIFT.bz) * lx) / ll, t = ((ax - LIFT.bx) * lx + (az - LIFT.bz) * lz) / (ll * ll);
        if (t > -0.05 && t < 1.05 && far < 9 || az > RUN.z0 - 30 && az < RUN.z1 + 20 && abs(ax - runX(az)) < 24 + 8 * H(i, j, 0x74) || clear && clear(x, z)) continue;
        const y = relief(x, z); list.push({ x, y: height(x, z), z, h: (10 + 11 * H(i, j, 0x75)) * (1 - 0.62 * sm(70, 230, y + 30 * (H(i, j, 0x76) - 0.5))) });
      }
      if (!(j & 3)) yield;
    }
    yield* plant(root, "mercy-wood", list); return list.length;
  }

  // ---- the lake -----------------------------------------------------------------
  /* It is still frozen while the meadows round it are green: old snow in drifts on it, grey ice where the wind has swept it, long
     cracks that froze again white, dark along the shore where it melts first, and a shore of gravel. vShore: how many metres
     inside the shore a place lies. */
  const ICE = `
{ vec3 lp=vLandW, sd=vec3(0.0), sc=vec3(0.43,0.455,0.485); float eye=distance(cameraPosition-uShift,lp);
  vec4 a=texture2D(uLandN,lp.xz/97.0+0.21), b=texture2D(uLandN,vec2(lp.x+lp.z*0.4,lp.z-lp.x*0.4)/31.0), c=texture2D(uLandN,lp.xz/6.3+0.4), d=texture2D(uLandN,lp.xz/1.3);
  float inside=vShore+(b.r-0.5)*4.0+(c.r-0.5)*1.5, near_=1.0-smoothstep(8.0,40.0,eye);
#ifdef CBZ_SNOW
  cbzSnow(sc,sd,lp,vec3(0.0,1.0,0.0),eye,1.0,0.0);
#endif
  iceSnow=smoothstep(0.40,0.60,a.r*0.50+b.r*0.30+c.r*0.14+(sc.g-0.44)*2.2+0.05)*smoothstep(1.5,11.0,inside);
  float crack=max(smoothstep(0.972,0.996,texture2D(uLandN,vec2(lp.x*0.9-lp.z*0.5,lp.z*0.9+lp.x*0.5)/230.0+0.1).g),0.6*smoothstep(0.972,0.996,texture2D(uLandN,lp.xz/88.0+0.6).g));
  vec3 ice=mix(vec3(0.075,0.112,0.130),vec3(0.190,0.250,0.275),b.r*0.55+a.b*0.15+c.b*0.30); ice=mix(ice,vec3(0.40,0.45,0.48),crack*0.75);
  ice=mix(vec3(0.030,0.044,0.050),ice,smoothstep(0.0,7.0,inside));
  vec3 stones=mix(vec3(0.075,0.070,0.060),vec3(0.230,0.215,0.190),clamp(c.b*0.5+(d.r-0.5)*0.9*near_+0.25,0.0,1.0))*(0.55+0.45*smoothstep(0.0,-1.6,inside));
  iceLand=1.0-smoothstep(-0.5,0.3,inside);
  diffuseColor.rgb=mix(mix(ice,sc,iceSnow),stones,iceLand);
  diffuseColor.a=1.0-smoothstep(1.4,3.4,-inside); cbzSnowA=iceSnow*(1.0-iceLand); cbzDN=sd*cbzSnowA; cbzSnD=cbzDN;
}`;
  function ice(root) {
    const L = C.landSkin, RING = [0, 0.35, 0.65, 0.85, 1, 1.03, 1.07], Q = 72, pos = [], shore = [], idx = []; if (!L) return null;
    RING.forEach((f, r) => { for (let i = 0; i <= Q; i++) {
      const a = i % Q / Q * 2 * PI, x = Math.cos(a), z = sin(a), R = LAKE.r * (0.80 + 0.16 * N(x * 90 + 400, z * 90, 74, 97) + 0.06 * N(x * 90, z * 90 + 300, 21, 98)); pos.push(x * R * f, f > 1 ? 0.07 : 0.05, z * R * f); shore.push((1 - f) * R);
      if (r && i < Q) { const k = r * (Q + 1) + i, u = k - Q - 1; idx.push(u, k + 1, k, u, u + 1, k + 1); }
    } });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aShore", new THREE.Float32BufferAttribute(shore, 1)); g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x39444b, shininess: 60, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.onBeforeCompile = (sh) => {
      L.ask(sh, { still: true, sun: !!C.aerialHaze });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aShore;\nvarying float vShore;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvShore=aShore;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vShore;\nfloat iceSnow=0.0, iceLand=0.0;").replace("#include <color_fragment>", "#include <color_fragment>" + ICE)
        .replace("#include <specularmap_fragment>", "float specularStrength=(1.0-iceSnow)*(1.0-iceLand);").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(vec3(0.0,1.0,0.0)+cbzDN,0.0)).xyz);")
        .replace("#include <lights_fragment_end>", () => "#include <lights_fragment_end>" + L.LIGHT);
    };
    m.customProgramCacheKey = () => "mercy-ice-2" + L.key; if (C.terrainFogScale) C.terrainFogScale(m, 0.08);
    const I = new THREE.Mesh(g, m); I.name = "mercy-lake-ice"; I.position.set(LAKE.x + DX, 0, LAKE.z + DZ); I.receiveShadow = true; I.matrixAutoUpdate = false; I.updateMatrix(); I.userData.terrain = true; root.add(I); return I;
  }

  // how much snow is drawn there, for whoever stands on it (city/groundgrip.js, city/snowboard.js); null until the mountain has its ground
  C.snowCoverAt = (x, z) => (G.snow ? snowAt(x, z) : null);
  const M = (C.mercy = { carve, relief, height, normal, lay, wood, plant, ice, snowAt, woodAt: (x, z) => (LAND && LAND.woodAt(x, z)) || 0, field: G, cabin: CABIN, lift: LIFT, lake: { x: LAKE.x + DX, z: LAKE.z + DZ, r: LAKE.r }, dx: DX, dz: DZ, summits: HORNS.map(([x, z]) => ({ x: x + DX, z: z + DZ })), room: (x, z) => room(x - DX, z - DZ),
    run: { x: (z) => runX(z - DZ) + DX, y: (z) => runY(z - DZ), z0: RUN.z0 + DZ, z1: RUN.z1 + DZ, half: RUN.half } });
})(window.CBZ);

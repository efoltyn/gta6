/* src/city/snow_range.js
   THE MERCY RANGE: the mountains north of Pinecrest, their shape, what one stands on, their picture.

   Mount Mercy over the village with the ski run in its col, and the high range behind it, are one block of land, carved by
   world/mountain_carve.js. Nothing rises at the village, the lake, the lodge, the road and the plain: those are the mouths of its
   valleys. It stands on the country's plate (city/continent.js). What is worked out here is the relief over that, a point every
   five metres; the picture (world/range_land.js) and the ground one walks on are both these points.

     CBZ.mercy
       .carve(lots)         a generator: the shape. lots: [{ cx, cz, hx, hz }], world frame, whatever else must stay level
       .relief(x, z)        metres over the plate (0: not the range); .normal(x, z, out)
       .lay(root)           a generator: the picture. When the plate is there
       .woodAt(x, z)        how much wood a place carries, .snowAt(x, z) how much snow lies there, 0..1 (after lay)
       .run                 { x(z), y(z), z0, z1, half }: the piste's middle line, its height, world frame
       .lift, .cabin        where the chairlift and the hunter's cabin stand (the plan's frame: the world less dx, dz)              */
(function (C) {
  "use strict";
  if (!C || !C.mtnCarve) return;
  const { min, max, abs, hypot, sin, exp, floor, PI } = Math, N = C.mtnGrain;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sm = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
  // (everything below is in the plan's frame; the world plan may set the whole country down somewhere else)
  const OFF = (C.worldOff && C.worldOff("snow")) || { dx: 0, dz: 0 }, DX = OFF.dx, DZ = OFF.dz;
  const FINE = 5, PARCEL = 400, PX = 8, PZ = 8, X0 = -1450, Z0 = -4100, NX = PX * 80 + 1, NZ = PZ * 80 + 1, HX = (NX + 1) >> 1, HZ = (NZ + 1) >> 1;
  // the high range's ground, and Mount Mercy's before it
  const GREAT = { x0: -1450, x1: 1750, z0: -4100, z1: -1879 }, MERCY = { x0: -196, x1: 896, z0: -1879, z1: -1021 };

  // ---- what must stay as it is --------------------------------------------------
  const RUN = { z0: -1705, z1: -1275, half: 11 }, JUMPS = [[-1392, 2.8, 11], [-1472, 4.2, 14], [-1553, 5.5, 16], [-1622, 3.7, 12]];
  const down = (z) => cl((-z - 1290) / 400), runX = (z) => { const t = down(z); return 470 + sin(t * PI * 1.35) * 9 + sin(t * PI * 3.2) * 3; };
  // the graded trail: every knuckle a slow rise and a quicker fall, so that a board leaves the snow at its lip
  function runY(z) { let y = 1.4 + 113 * Math.pow(down(z), 1.28); for (const [at, a, w] of JUMPS) { const d = (z - at) / w; y += a * exp(-0.5 * d * d) * (d > 0 ? 0.72 : 1); } return y; }
  // base and top station; the cable's height over the ground at each; how far under it the line is cleared
  const LIFT = { bx: 300, bz: -1275, tx: 470, tz: -1655, baseY: 12.6, topY: 18.6, clear: 10 }, CABIN = { x: 700, z: -1385 };
  // level ground: [x, z, half width, half depth, the metres it takes to be mountain again] or, round, [x, z, radius, 0, metres]
  const LEVEL = [[180, -1380, 91, 0, 35], [360, -1250, 31, 25, 34], [640, -1230, 146, 106, 90], [470, -1125, 9, 114, 30], [500, -1230, 39, 9, 30], [415, -1230, 63, 10, 24], [CABIN.x, CABIN.z, 18, 15, 24], [LIFT.bx, LIFT.bz, 26, 22, 28]];
  let level = LEVEL;
  const off = (f, x, z) => (f[3] ? hypot(max(0, abs(x - f[0]) - f[2]), max(0, abs(z - f[1]) - f[3])) : max(0, hypot(x - f[0], z - f[1]) - f[2]));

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
  const ARMS = [[345, -1830, 215, -1720], [215, -1720, 110, -1540], [345, -1830, 120, -1880], [120, -1880, -70, -1800], [440, -1850, 470, -1720], [470, -1720, 470, -1410], [345, -1830, 440, -1850], [440, -1850, 610, -1830], [610, -1830, 700, -1690], [700, -1690, 830, -1580], [610, -1830, 800, -1910], [400, -1840, 330, -2010], [610, -1830, 640, -1980]];
  function from(lines, x, z) { let d = 1e9; for (const [a, b, c, e] of lines) { const ux = c - a, uz = e - b, t = cl(((x - a) * ux + (z - b) * uz) / (ux * ux + uz * uz)); d = min(d, hypot(x - a - ux * t, z - b - uz * t)); } return d; }
  // where the rock is broken: straight lines across the range, some through a crest. Water finds them, and they are its gullies
  function broken(x, z) {
    let m = 0; const w = 60 * (N(x, z, 260, 51) - 0.5);
    for (const [a, b, gap, s] of [[0.978, 0.208, 104, 52], [0.829, -0.559, 178, 53]]) {
      const u = x * a + z * b + w, v = z * a - x * b, i = floor(u / gap), j = floor(v / 700 + N(i * 7.3, 0, 1, s)), r = N(i, j, 1, s + 4); if (r < 0.34) continue;
      m = max(m, r * (1 - sm(0, 12 + 22 * r, abs(u - (i + 0.24 + 0.52 * N(i, j, 1, s + 8)) * gap))));
    }
    return m;
  }
  const horn = (x, z) => { let m = 0; for (const [a, b, s, r] of HORNS) { const d = ((x - a) * (x - a) + (z - b) * (z - b)) / (r * r); if (d < 2.5) m += s * exp(-d * 1.6); } return m; };
  const beds = (x, z) => x * -0.17 + z * 0.15 + 40 * N(x, z, 300, 79);
  // 0 in the bed of a valley .. 1 on the land between two; its head is high ground
  function between(x, z) {
    let m = 1; const wx = x + 90 * (N(x, z, 260, 81) - 0.5), wz = z + 90 * (N(x, z, 260, 82) - 0.5);
    for (const V of VALES) { const n = V.length / 2 - 1; for (let i = 0; i < n; i++) {
      const a = V[i * 2], b = V[i * 2 + 1], ux = V[i * 2 + 2] - a, uz = V[i * 2 + 3] - b, t = cl(((wx - a) * ux + (wz - b) * uz) / (ux * ux + uz * uz)), up = (i + t) / n, d = hypot(wx - a - ux * t, wz - b - uz * t);
      if (d < 230) m = min(m, mix(sm(20, 230 - 60 * up, d), 1, up * up * 0.55));
    } }
    return m;
  }
  // the pass behind Mount Mercy lies between these
  const behind = (x) => sm(-420, -150, x) * sm(1150, 850, x);
  // how many metres inside the ground the range has for itself
  function room(x, z) {
    const w = 150 * (N(x, z, 520, 71) - 0.5) + 80 * (N(x, z, 190, 72) - 0.5), wx = x + 70 * (N(x, z, 210, 63) - 0.5), wz = z + 70 * (N(x, z, 210, 64) - 0.5);
    const great = min(min(x - GREAT.x0, GREAT.x1 - x, z - GREAT.z0) - 120 - w, 330 + 420 * N(x, z, 540, 73) - from(SPINE, x, z), -1945 - w * 1.2 - z - 130 * behind(x)), mercy = min(120 + 170 * N(x, z, 250, 74) + 60 * sm(-1560, -1760, z) - from(ARMS, wx, wz), min(x - MERCY.x0, MERCY.x1 - x) - 110 * N(x, z, 170, 65));
    let r = smax(great, mercy, 90);
    for (const f of level) { const d = off(f, x, z) - 9; if (d < r) r = d; }
    return r;
  }
  // how cold it is, 0..1: the south faces over the village the least
  const coldAt = (x, z) => 0.70 + 0.26 * sm(-1650, -3300, z);
  // how much snow a place is given, however steep it is; h: metres over the plate
  function given(x, z, h, gx, gz, flow, cold) {
    const line = mix(360, 45, cold) + 110 * (N(x, z, 190, 61) - 0.5) - 80 * flow; if (h < line - 120) return 0;
    const l = hypot(gx, gz) + 1e-4, sun = max(0, -gz / l), lee = -(gx * 0.94 + gz * 0.34) / l; return sm(-70, 70, h - line - 60 * sun * (1 - cold * 0.6) + 45 * lee);
  }
  const SPEC = { x0: X0 - 10, z0: Z0 - 10, w: 3220, d: 3140, salt: 47, tilt: beds,
    lift(x, z, o) {
      const r = room(x, z), m = sm(-2140, -2040, z), near = mix(sm(0, 520, r), sm(0, 190, r), m), q = horn(x, z);
      const gap = 1 - 0.72 * behind(x) * exp(-Math.pow((z + 2100 + 40 * sin(x / 190)) / 70, 2)), e = x - runX(z) + 24 * (N(x, z, 90, 83) - 0.5), g = (v) => exp(-v * v);
      const spur = 1 + m * (0.42 * g(e / 46) * sm(-1780, -1700, z) - 0.62 * (g((e - 122) / 58) + g((e + 118) / 58)) * sm(-1290, -1420, z) * sm(-1860, -1760, z) - 0.30 * g(e / 80) * sm(-1690, -1740, z));
      const up = mix((0.52 + 1.15 * q) * (0.08 + 0.92 * (m < 1 ? between(x, z) : 1)), (0.55 + 0.75 * q) * spur, m);
      o.up = r > 0 ? (0.06 + 0.94 * near) * (0.5 + N(x, z, 420, 75)) * up * gap : 0; if (o.up < 0.004) o.up = 0;
      o.hard = mix(0.60 + 0.50 * N(x, z, 120, 77) + 0.50 * N(x, z, 330, 78), 0.52 + 0.46 * N(x, z, 95, 77) + 0.42 * N(x, z, 260, 78) + 0.25 * sm(-1840, -1910, z), m) * (0.92 + 0.3 * min(1, q)) * (1 - 0.5 * broken(x, z)); o.near = near; o.bed = beds(x, z); o.line = 170 * (N(x, z, 410, 76) - 0.42) - 95 * m;
    },
    snow(x, z, h, gx, gz, flow) {
      const g = given(x, z, h, gx, gz, flow, coldAt(x, z)); if (!g) return 0; const l = hypot(gx, gz) + 1e-4;
      return g * (1 - sm(0, 0.5, l - 0.60 - 0.30 * flow + 0.13 * (gx * 0.94 + gz * 0.34) / l + 0.30 * (N(x, z, 70, 62) - 0.5)));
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
    return C.bakeSig("mercy-ground|" + C.bakeHash({ l: lots, r: RUN, j: JUMPS, i: LIFT }) + "|" + C.bakeHashArr(new Float32Array(g)));
  }
  const OUT = { h: 0, rock: 0, scree: 0, flow: 0, snow: 0, up: 0, hard: 0, near: 0, bed: 0, line: 0 };
  function* carve(lots) {
    level = LEVEL.concat((lots || []).filter((l) => l.cx > G.x0 && l.cx < G.x0 + G.w && l.cz > G.z0 && l.cz < G.z0 + G.d).map((l) => [l.cx - DX, l.cz - DZ, l.hx, l.hz, 52]));
    const key = sign(level), got = key && C.bakeGet && C.bakeGet("mercy-ground", key);
    if (got && got.h && got.h.length === NX * NZ) { REL = Float32Array.from(got.h, (v) => v / 50 - 20); G.snow = got.snow; G.scree = got.scree; G.flow = got.flow; }
    else {
      const R = yield* C.mtnCarve(SPEC); REL = new Float32Array(NX * NZ); G.snow = new Uint8Array(NX * NZ); G.scree = new Uint8Array(HX * HZ); G.flow = new Uint8Array(HX * HZ);
      for (let j = 0; j < NZ; j++) {
        for (let i = 0; i < NX; i++) {
          const x = X0 + i * FINE, z = Z0 + j * FINE, k = j * NX + i, r = room(x, z); if (r < -60) { REL[k] = -14; continue; }
          let on = 1; R.at(x, z, OUT); let h = works(x, z, OUT.h); for (const f of level) { const d = off(f, x, z); if (d < f[4]) on *= sm(0, f[4], d); } h *= on;
          REL[k] = h > 0.6 || r > 25 ? h : mix(h, max(-14, min(-0.4, r * 0.22)), 1 - sm(0.05, 0.6, h));                      // (where it ends it goes on under the plate)
          G.snow[k] = 255 * OUT.snow * on; if (!((i | j) & 1)) { const e = (j >> 1) * HX + (i >> 1); G.scree[e] = 255 * OUT.scree * on; G.flow[e] = 255 * OUT.flow * on; }
        }
        if (!(j & 15)) yield;
      }
      if (key && C.bakePut) C.bakePut("mercy-ground", key, { h: Uint16Array.from(REL, (v) => (v + 20) * 50 + 0.5), snow: G.snow, scree: G.scree, flow: G.flow });
    }
    HIGH = new Uint8Array(PX * PZ);
    for (let r = 0; r < PZ; r++) for (let p = 0; p < PX; p++) { let top = 0; for (let j = r * 80; j <= r * 80 + 80; j++) for (let i = p * 80; i <= p * 80 + 80; i++) top = max(top, REL[j * NX + i]); HIGH[r * PX + p] = top > 0.5 ? 1 : 0; }
  }
  // as the mesh has it: a square is two triangles
  function read(A, x, z) {
    const X = (x - G.x0) / FINE, Z = (z - G.z0) / FINE; if (!A || !(X >= 0 && Z >= 0 && X < NX - 1 && Z < NZ - 1)) return -14;
    const i = floor(X), j = floor(Z), u = X - i, v = Z - j, k = j * NX + i, b = A[k + 1], c = A[k + NX]; return u + v <= 1 ? A[k] + (b - A[k]) * u + (c - A[k]) * v : A[k + NX + 1] + (c - A[k + NX + 1]) * (1 - u) + (b - A[k + NX + 1]) * (1 - v);
  }
  const relief = (x, z) => { const h = read(REL, x, z); return h > 0 ? h : 0; };
  function normal(x, z, out) { const e = FINE, g = (a, b) => read(G.h || REL, a, b); return out.set((g(x - e, z) - g(x + e, z)) / (2 * e), 1, (g(x, z - e) - g(x, z + e)) / (2 * e)).normalize(); }

  // ---- the picture --------------------------------------------------------------
  let LAND = null;
  const snowAt = (x, z) => { const i = Math.round((x - G.x0) / FINE), j = Math.round((z - G.z0) / FINE); return G.snow && i >= 0 && j >= 0 && i < NX && j < NZ ? G.snow[j * NX + i] / 255 : 0; };
  function* lay(root) {
    if (!REL || !C.rangeLand || G.h) return;
    const plate = (x, z) => (C.countryReliefAt ? max(0, C.countryReliefAt(x, z)) : 0);
    G.h = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) { for (let i = 0; i < NX; i++) G.h[j * NX + i] = plate(G.x0 + i * FINE, G.z0 + j * FINE) + REL[j * NX + i]; if (!(j & 63)) yield; }
    const L = C.landSkin, pts = []; for (let z = RUN.z1 + 14; z >= RUN.z0 - 4; z -= 9) pts.push([runX(z) + DX, z + DZ]); const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const run = L.run({ pts, cum, half: RUN.half + 1 }), here = (x, z) => relief(x, z);
    LAND = C.rangeLand({ name: "Mercy Range", field: G, height: (x, z) => plate(x, z) + read(REL, x, z), level: here, wood: { from: [1.5, 8, 5, 24], line: 210 },
      coldAt: (x, z) => coldAt(x - DX, z - DZ), snowGiven: (x, z, h, gx, gz, flow, cold) => given(x - DX, z - DZ, here(x, z), gx, gz, flow, cold), cold: `(0.70+0.26*smoothstep(${(-1650 + DZ).toFixed(1)},${(-3300 + DZ).toFixed(1)},lp.z))`,
      ask: (sh) => L.ask(sh, { run, still: true, sun: !!C.aerialHaze, uniforms: LAND.shade.uniforms, decl: LAND.shade.glsl }),
      air(m, own) {
        m.onBeforeCompile = own; m.customProgramCacheKey = () => "mercy-range-1"; if (C.terrainFogScale) C.terrainFogScale(m, 0.08); return m;            // (the plate's own air: city/continent.js)
      } });
    const turf = [new THREE.Color(0x5f6b41), new THREE.Color(0x7a7550), new THREE.Color(0x6e6a5c)], t = new THREE.Color();
    yield* LAND.lay(root, {}, (col, x, z) => {
      const h = here(x, z), n = N(x, z, 90, 95), a = sm(20, 130, h + 60 * (n - 0.5)); col.copy(turf[0]).lerp(turf[1], cl(a * 0.8 + 0.5 * (N(x, z, 33, 96) - 0.4))).lerp(turf[2], sm(150, 320, h));
      if (C.countryToneAt && h < 30 && C.countryToneAt(x, z, t)) col.lerp(t, 1 - sm(2, 30, h));
      return 0;
    });
    M.look = LAND.look; M.shade = LAND.shade;
  }

  const M = (C.mercy = { carve, relief, normal, lay, snowAt, woodAt: (x, z) => (LAND && LAND.woodAt(x, z)) || 0, field: G, cabin: CABIN, lift: LIFT, dx: DX, dz: DZ, summits: HORNS, great: GREAT, room: (x, z) => room(x - DX, z - DZ),
    run: { x: (z) => runX(z - DZ) + DX, y: (z) => runY(z - DZ), z0: RUN.z0 + DZ, z1: RUN.z1 + DZ, half: RUN.half } });
})(window.CBZ);

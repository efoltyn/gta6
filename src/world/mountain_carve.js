/* src/world/mountain_carve.js
   MOUNTAINS THAT DRAIN.

   Relief made of noise is lumps side by side: no crest joins two summits, no valley leads out. Here a block is lifted and worn
   down until the two agree:

     lift     how fast the ground rises, by place. Nought is a mouth: roads, towns, shores. Everything drains to one of them
     water    a stream cuts by the ground it drains (the stream-power law, solved from the mouths up: stable at any step)
     walls    no face stands steeper than what it is made of: soil low down, rock above, and the rock in tilted beds, hard
              ones that stand as cliffs and soft ones that lie back as ledges
     ice      the heads of the high valleys are hollowed to bowls with a flat floor; between two of them a sharp crest is left
     stones   what breaks off a cliff lies at its foot, as steep as loose stone lies

   on grids from coarse to fine, each starting from the last. What the finest cannot hold comes per point: ribs and gullies down
   the fall line, steps along the beds, the grain of the rock. The same numbers give the same mountain on every machine.

     R = value of the generator CBZ.mtnCarve(spec)       (a phone builds it in slices)
     R.at(x, z, out)    out.h metres; out.rock, out.scree, out.flow, out.snow 0..1
     R.high(x, z, r)    the highest ground within r, off the finest grid

   spec   { x0, z0, w, d       the ground it covers
            lift(x, z, out)    out.up 0..1, out.hard (1: rock as it is), out.near (0 beside a mouth, 1 far from any), out.bed
                               (metres: which bed crops out here), out.line (metres: how much higher than elsewhere rock begins)
            snow(x, z, h, gx, gz, flow)    how deep the snow lies there, 0..1 (what is under it is smooth)
            salt, cells [40,20,10], turns [..] and the numbers in STOCK below that a range wants otherwise
            bake, of    keep the result (core/bakecache.js) under this name; a pattern for the scripts that shape the lift }      */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const { floor, min, max, abs, sqrt, sin, cos, hypot } = Math, FAR = 1e9;
  const sm = (t) => (t = t < 0 ? 0 : t > 1 ? 1 : t, t * t * (3 - 2 * t));
  const mix = (a, b, t) => a + (b - a) * t;
  function hash(i, j, s) { let v = Math.imul(i + s * 131, 1376312589) ^ Math.imul(j - s * 57, 1013904223); v = Math.imul(v ^ (v >>> 16), 2246822519); return ((v ^ (v >>> 13)) >>> 0) / 4294967296; }
  function noise(x, z, cell, s) {
    x /= cell; z /= cell; const i = floor(x), j = floor(z); let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  }
  CBZ.mtnGrain = noise;

  const STOCK = {
    cells: [40, 20, 10], turns: [60, 20, 7], salt: 1,
    warp: 26, warpCell: 420,                                  // the grids are bent, so nothing follows their lines
    cut: 0.0046, step: 60, late: 0.09,                        // how fast water cuts; the time of a turn; the last grid's share of it
    foot: [0.36, 0.64], soak: [9000, 200],                    // beside a mouth, far from any: the steepest low ground, the ground (m2) that feeds no gully
    wall: 1.62, soft: 0.62, firm: 1.9, bed: 46, blunt: 0.12,  // the steepest rock, the soft and the firm beds' share of it, a pair of beds in metres; how sharp a crest stands (1/m)
    rock: [70, 170],                                          // where low ground ends, over how many metres rock takes over
    ice: { cell: 20, head: 36000, trunk: 140000, snout: 130, stair: 160, flat: 0.4, lip: 24, narrow: 0.0046, wide: 0.0019 },
    stones: { cliff: 1.1, low: 70, deep: 8, most: 20, lie: 0.7, run: 70, thick: 9 },
    ribs: [[58, 6.5], [24, 2.6]], ledge: [19, 0.55], grain: 2.2, wind: [0.94, 0.34],
  };
  const DI = [1, 0, -1, 0, 1, -1, -1, 1], DJ = [0, 1, 0, -1, 1, 1, -1, -1], BUCKETS = 4096, FALL = 0.5;

  function* fill(P, L, G0, bend) {
    const s = P.cells[L], nx = floor(P.w / s) + 1, nz = floor(P.d / s) + 1, N = nx * nz, jit = [0.42, 0.36, 0.2][L] || 0.15;
    const G = { s, nx, nz, N, x0: P.x0, z0: P.z0, z: new Float32Array(N), up: new Float32Array(N), hard: new Float32Array(N), near: new Float32Array(N), bed: new Float32Array(N), line: new Float32Array(N), jx: new Float32Array(N), jz: new Float32Array(N),
      to: new Int32Array(N), far: new Float32Array(N), area: new Float32Array(N), order: new Int32Array(N), when: new Int32Array(N), from: new Int32Array(N), next: new Int32Array(N), level: new Float32Array(N), count: 0, mouths: 0 };
    const o = { up: 0, hard: 1, near: 1, bed: 0, line: 0 }, q = { x: 0, z: 0 };
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, px = P.x0 + i * s, pz = P.z0 + j * s; bend.back(px, pz, q); P.lift(q.x, q.z, o);
        const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1; G.up[k] = edge ? 0 : o.up; G.hard[k] = o.hard; G.near[k] = o.near; G.bed[k] = o.bed; G.line[k] = o.line;
        G.jx[k] = (hash(i, j, P.salt + 11 + L) - 0.5) * 2 * jit; G.jz[k] = (hash(i, j, P.salt + 17 + L) - 0.5) * 2 * jit;
        if (!(G.up[k] > 0)) continue; const h = hash(i, j, P.salt + 23);
        if (!G0) { G.z[k] = 40 * o.up + 14 * h; continue; }
        const u = i * s / G0.s, v = j * s / G0.s, a = min(G0.nx - 2, floor(u)), b = min(G0.nz - 2, floor(v)), f = u - a, g = v - b, m = b * G0.nx + a, Z = G0.z;
        G.z[k] = max(0, (Z[m] * (1 - f) + Z[m + 1] * f) * (1 - g) + (Z[m + G0.nx] * (1 - f) + Z[m + G0.nx + 1] * f) * g + (h - 0.5) * s * 0.2);
      }
      if (!(j & 31)) yield;
    }
    return G;
  }

  /* Where the water goes. The flood comes in from the mouths, lowest ground first (a queue of buckets half a metre deep), so
     whatever it reaches has a way out; each point then drains down the steepest way among those reached before it, and a hollow
     by the way the flood came in. */
  const HEAD = new Int32Array(BUCKETS), TAIL = new Int32Array(BUCKETS);
  function route(G) {
    const { nx, nz, N, s, z, up, jx, jz, to, far, area, order, when, from, next, level } = G, off = DI.map((d, q) => d + DJ[q] * nx);
    HEAD.fill(-1); when.fill(-1); level.fill(-1); let n = 0, cur = 0;
    const put = (k, l) => { let b = (l / FALL) | 0; if (b < cur) b = cur; if (b >= BUCKETS) b = BUCKETS - 1; next[k] = -1; if (HEAD[b] < 0) HEAD[b] = k; else next[TAIL[b]] = k; TAIL[b] = k; };
    for (let k = 0; k < N; k++) if (!(up[k] > 0)) { z[k] = 0; level[k] = 0; when[k] = n; order[n++] = k; from[k] = to[k] = k; }
    const mouths = n;
    for (let q = 0; q < mouths; q++) { const k = order[q], i = k % nx, j = (k / nx) | 0; if (i > 0 && j > 0 && i < nx - 1 && j < nz - 1) for (let e = 0; e < 8; e++) { const m = k + off[e]; if (level[m] < 0) { level[m] = z[m]; from[m] = k; put(m, z[m]); } } }
    for (; cur < BUCKETS; cur++) while (HEAD[cur] >= 0) {
      const k = HEAD[cur], l = level[k]; HEAD[cur] = next[k]; when[k] = n; order[n++] = k;
      for (let e = 0; e < 8; e++) { const m = k + off[e]; if (level[m] < 0) { const h = z[m] > l ? z[m] : l; level[m] = h; from[m] = k; put(m, h); } }
    }
    for (let q = mouths; q < n; q++) {
      const k = order[q], h = z[k]; let best = 0, to_ = -1, len = 1;
      for (let e = 0; e < 8; e++) { const m = k + off[e], dh = h - z[m]; if (dh <= 0 || when[m] >= q) continue; const a = DI[e] + jx[m] - jx[k], b = DJ[e] + jz[m] - jz[k], d = a * a + b * b, v = dh * dh / d; if (v > best) { best = v; to_ = m; len = d; } }
      if (to_ < 0) { to_ = from[k]; len = 1.5; } to[k] = to_; far[k] = sqrt(len) * s;
    }
    area.fill(s * s); for (let q = n - 1; q >= mouths; q--) { const k = order[q]; area[to[k]] += area[k]; }
    G.count = n; G.mouths = mouths;
  }

  // the steepest the ground stands at k, at height h
  function stands(P, G, k, h) {
    const hi = sm((h - P.rock[0] - G.line[k]) / P.rock[1]), foot = mix(P.foot[0], P.foot[1], G.near[k]); if (hi <= 0) return foot;
    const t = h + G.bed[k], b = t / P.bed + 0.4 * sin(t / 71) + 0.13 * sin(t / 29), f = b - floor(b), firm = sm((abs(f - 0.5) * 2 - 0.42) / 0.26);
    return mix(foot, G.hard[k] * P.wall * mix(P.soft, P.firm, firm), hi);
  }
  function wear(P, G, dt) {
    const { z, up, near, to, far, area, order, count, mouths } = G, K = P.cut * dt, [s0, s1] = P.soak;
    for (let q = mouths; q < count; q++) {
      const k = order[q], r = to[k], d = far[k], f = K * sqrt(area[k] + s0 + (s1 - s0) * near[k]) / d, h = (z[k] + dt * up[k] + f * z[r]) / (1 + f), top = z[r] + stands(P, G, k, z[r]) * d;
      z[k] = h > top ? top : h;
    }
  }

  // the lower envelope of the bowls f + a d2 standing on a line of points
  const PV = new Int32Array(4096), PZ = new Float64Array(4097), PF = new Float64Array(4096);
  function bowlsAlong(f, o, st, n, a) {
    let k = -1;
    for (let q = 0; q < n; q++) {
      const v = (PF[q] = f[o + q * st]); if (v >= FAR) continue; let c = -FAR;
      while (k >= 0) { const p = PV[k]; c = (v + a * q * q - PF[p] - a * p * p) / (2 * a * (q - p)); if (c > PZ[k]) break; k--; }
      if (k < 0) c = -FAR; k++; PV[k] = q; PZ[k] = c; PZ[k + 1] = FAR;
    }
    if (k < 0) return; for (let q = 0, c = 0; q < n; q++) { while (PZ[c + 1] < q) c++; const p = PV[c]; f[o + q * st] = PF[p] + a * (q - p) * (q - p); }
  }
  function hollow(P, G) {
    const I = P.ice, { nx, nz, N, s, z, up, area, bed } = G, small = new Float32Array(N).fill(FAR), big = new Float32Array(N).fill(FAR);
    for (let k = 0; k < N; k++) {
      if (!(up[k] > 0) || area[k] < I.head) continue;
      const h = z[k], b = h / I.stair + bed[k] * 0.004, f = b - floor(b), floor_ = h - I.stair * I.flat * sm(f) * f + 170 * sm((I.snout + 100 - h) / 190);      // (a valley of ice goes down in stairs, and runs out)
      small[k] = floor_ + I.lip * sm(1 - area[k] / I.head / 6); if (area[k] > I.trunk) big[k] = floor_;
    }
    for (const [f, a] of [[small, I.narrow * s * s], [big, I.wide * s * s]]) { for (let j = 0; j < nz; j++) bowlsAlong(f, j * nx, 1, nx, a); for (let i = 0; i < nx; i++) bowlsAlong(f, i, nx, nz, a); }
    for (let k = 0; k < N; k++) small[k] = min(small[k], big[k]);
    for (let j = 1; j < nz - 1; j++) for (let k = j * nx + 1; k < j * nx + nx - 1; k++) { const h = (small[k] * 4 + (small[k - 1] + small[k + 1] + small[k - nx] + small[k + nx]) * 2 + small[k - nx - 1] + small[k - nx + 1] + small[k + nx - 1] + small[k + nx + 1]) / 16; if (h < z[k]) z[k] = max(0, h); }
  }
  // frost takes the needles: a crest is as sharp as a bowl turned over, no sharper
  function blunt(P, G) {
    const { nx, nz, N, s, z } = G, a = P.blunt * s * s, f = Float32Array.from(z);
    for (let turn = 0; turn < 2; turn++) { for (let j = 0; j < nz; j++) bowlsAlong(f, j * nx, 1, nx, a); for (let i = 0; i < nx; i++) bowlsAlong(f, i, nx, nz, a); for (let k = 0; k < N; k++) f[k] = -f[k]; }
    for (let k = 0; k < N; k++) z[k] = min(z[k], max(0, f[k]));
  }
  function stones(P, G) {
    const S = P.stones, { nx, nz, N, s, z, up, to, far, area, order, count, mouths } = G, e = new Float32Array(N).fill(-FAR), top = new Float32Array(N), lies = new Float32Array(N);
    for (let q = mouths; q < count; q++) {
      const k = order[q], r = to[k], d = to[r]; if (r === k || d === r || z[r] < S.low || (z[k] - z[r]) / far[k] < S.cliff || (z[r] - z[d]) / far[r] > S.cliff * 0.92) continue;
      e[r] = max(e[r], z[r] + min(S.most, S.deep * (0.35 + 1.1 * noise(r % nx, (r / nx) | 0, 7, P.salt + 41)) * sqrt(sqrt(area[k] / (s * s)))));
    }
    top.set(e);
    const A = [1, 0, 1, -1, 2, 1, -1, -2], B = [0, 1, 1, 1, 1, 2, 2, 1], off = A.map((a, c) => a + B[c] * nx), len = A.map((a, c) => hypot(a, B[c]) * s * S.lie);
    const run = (k, m, c) => { const h = e[m]; if (h < 0) return; const q = (top[m] - h) / S.run, v = min(h - len[c] * (1 + q * q * 1.6), z[k] + S.thick); if (v > e[k] && v > z[k] - 6) { e[k] = v; top[k] = top[m]; } };
    for (let turn = 0; turn < 2; turn++) {
      for (let j = 2; j < nz - 2; j++) for (let k = j * nx + 2; k < j * nx + nx - 2; k++) for (let c = 0; c < 8; c++) run(k, k - off[c], c);
      for (let j = nz - 3; j > 1; j--) for (let k = j * nx + nx - 3; k > j * nx + 1; k--) for (let c = 0; c < 8; c++) run(k, k + off[c], c);
    }
    for (let k = 0; k < N; k++) if (up[k] > 0 && e[k] > z[k]) { lies[k] = sm((e[k] - z[k]) / 2.5); z[k] = e[k]; }
    return lies;
  }

  CBZ.mtnCarve = function* (spec) {
    const P = Object.assign({}, STOCK, spec), salt = P.salt | 0, W = P.warp, WC = P.warpCell, WD = WC * 0.37;
    const bend = { // from the world to the bent grid, and back
      to(x, z, o) { o.x = x + W * ((noise(x, z, WC, salt + 1) - 0.5) * 2 + (noise(x, z, WD, salt + 2) - 0.5) * 0.7); o.z = z + W * ((noise(x, z, WC, salt + 3) - 0.5) * 2 + (noise(x, z, WD, salt + 4) - 0.5) * 0.7); },
      back(px, pz, o) { let x = px, z = pz; for (let q = 0; q < 3; q++) { bend.to(x, z, o); x += px - o.x; z += pz - o.z; } o.x = x; o.z = z; },
    };
    let G = null, scree = null, key = null;
    for (let L = 0; L < P.cells.length; L++) {
      const last = L === P.cells.length - 1; G = yield* fill(P, L, G, bend);
      if (!L && (key = keyOf(P, G))) {
        const got = CBZ.bakeGet(P.bake, key), c = P.cells[P.cells.length - 1], nx = floor(P.w / c) + 1, nz = floor(P.d / c) + 1;
        if (got && got.z && got.z.length === nx * nz) return field(P, { s: c, nx, nz, N: nx * nz, x0: P.x0, z0: P.z0, z: got.z }, got.scree, got.flow, bend, key);
      }
      for (let n = 0; n < P.turns[L]; n++) { route(G); wear(P, G, last ? P.step * P.late : P.step); if (last || !(n & 7)) yield; }
      if (P.ice && G.s === P.ice.cell) { route(G); hollow(P, G); yield; }
      if (last && P.blunt) { blunt(P, G); yield; }
      if (last && P.stones) { route(G); scree = stones(P, G); yield; }
    }
    const flow = new Uint8Array(G.N), lies = new Uint8Array(G.N);
    for (let k = 0; k < G.N; k++) { flow[k] = 255 * sm((Math.log(G.area[k] / (G.s * G.s)) - 1.6) / 4.2); if (scree) lies[k] = 255 * scree[k]; }
    if (key) CBZ.bakePut(P.bake, key, { z: G.z, scree: lies, flow });
    return field(P, { s: G.s, nx: G.nx, nz: G.nz, N: G.N, x0: P.x0, z0: P.z0, z: G.z }, lies, flow, bend, key);
  };
  // what the coarsest grid was told of the place, the numbers, and the versions of the scripts
  function keyOf(P, G) {
    if (!P.bake || !CBZ.bakeGet || !CBZ.bakeSig || !CBZ.bakeHashArr || typeof document === "undefined") return null;
    let v = ""; for (const t of document.getElementsByTagName("script")) { const s = t.getAttribute("src") || ""; if (/\/mountain_carve\.js/.test(s) || (P.of && P.of.test(s))) v += s; }
    const n = {}; for (const k in P) if (typeof P[k] !== "function" && k !== "of") n[k] = P[k];
    return CBZ.bakeSig("carve|" + v + "|" + CBZ.bakeHash(n) + "|" + ["up", "hard", "near", "bed", "line"].map((k) => CBZ.bakeHashArr(G[k])).join());
  }

  // what is asked of it afterwards, at any point
  function field(P, G, scree, flow, bend, key) {
    const { nx, nz, N, s, x0, z0, z } = G, salt = P.salt | 0; let gx = null, gz = null, rock = null;
    // (the slopes: two megabytes and a half, there while a range is built and made again if somebody asks later: see done)
    function slopes() {
      gx = new Float32Array(N); gz = new Float32Array(N); rock = new Float32Array(N);
      const soft = new Float32Array(N); for (let j = 1; j < nz - 1; j++) for (let k = j * nx + 1; k < j * nx + nx - 1; k++) soft[k] = (z[k] * 4 + (z[k - 1] + z[k + 1] + z[k - nx] + z[k + nx]) * 2 + z[k - nx - 1] + z[k - nx + 1] + z[k + nx - 1] + z[k + nx + 1]) / 16;
      for (let j = 1; j < nz - 1; j++) for (let k = j * nx + 1; k < j * nx + nx - 1; k++) {
        const a = (gx[k] = (soft[k + 1] - soft[k - 1]) / (2 * s)), b = (gz[k] = (soft[k + nx] - soft[k - nx]) / (2 * s)), sl = hypot(a, b);
        rock[k] = sm((sl - 0.62) / 0.36) * sm((z[k] - P.rock[0] * 0.8) / 50) * (1 - scree[k] / 255);
      }
    }
    const line = (A, k, f, g) => (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + nx] * (1 - f) + A[k + nx + 1] * f) * g;
    const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    /* RIBS: every cell has a wave whose crests run down the slope as it lies there; a point has the mean of the nine around it.
       Neighbours that agree make long flutes, ones that do not make them fork and die. */
    const RIBS = P.ribs.map(([wide, tall], n) => { const c = wide * 1.55, cx = floor(P.w / c) + 3, cz = floor(P.d / c) + 3; return { wide, tall, c, cx, cz, n, w: new Float32Array(cx * cz * 5).fill(NaN) }; });
    function rib(R, i, j) {
      const o = (j * R.cx + i) * 5, w = R.w, sa = salt + 200 + R.n * 10, x = (i - 1 + 0.18 + 0.64 * hash(i, j, sa)) * R.c, y = (j - 1 + 0.18 + 0.64 * hash(i, j, sa + 1)) * R.c, a = max(1, min(nx - 3, floor(x / s))), b = max(1, min(nz - 3, floor(y / s))), k = b * nx + a, X = gx[k], Y = gz[k], l = hypot(X, Y) + 1e-4, m = 6.2832 / (R.wide * (0.62 + 0.9 * hash(i, j, sa + 3)));
      w[o] = x; w[o + 1] = y; w[o + 2] = -Y / l * m; w[o + 3] = X / l * m; w[o + 4] = hash(i, j, sa + 2) * 6.2832;
    }
    function ribs(R, x, y) {
      const c = R.c, i0 = floor(x / c), j0 = floor(y / c), w = R.w; if (i0 < 0 || j0 < 0 || i0 > R.cx - 3 || j0 > R.cz - 3) return 0; let H = 0, S = 0;
      for (let j = j0; j < j0 + 3; j++) for (let i = i0; i < i0 + 3; i++) { const o = (j * R.cx + i) * 5; if (w[o] !== w[o]) rib(R, i, j); const dx = x - w[o], dy = y - w[o + 1], t = 1 - (dx * dx + dy * dy) / (c * c * 1.39); if (t <= 0) continue; const q = t * t * t; H += q * cos(dx * w[o + 2] + dy * w[o + 3] + w[o + 4]); S += q; }
      return S ? H / S : 0;
    }
    const p = { x: 0, z: 0 }, [bedT, bedK] = P.ledge;
    const R = { x0, z0, w: P.w, d: P.d, s, nx, nz, z, key,
      at(x, y, o) {
        bend.to(x, y, p); const X = p.x - x0, Y = p.z - z0, u = X / s, v = Y / s, i = floor(u), j = floor(v); o.h = o.rock = o.scree = o.flow = o.snow = 0; if (i < 1 || j < 1 || i > nx - 3 || j > nz - 3) return o;
        const f = u - i, g = v - j, k = j * nx + i, a = k - nx, c = k + nx, d = c + nx;
        if (z[k] + z[k + 1] + z[c] + z[c + 1] === 0) return o;
        if (!gx) slopes();
        let h = cub(cub(z[a - 1], z[a], z[a + 1], z[a + 2], f), cub(z[k - 1], z[k], z[k + 1], z[k + 2], f), cub(z[c - 1], z[c], z[c + 1], z[c + 2], f), cub(z[d - 1], z[d], z[d + 1], z[d + 2], f), g); if (h <= 0) return o;
        const rk = line(rock, k, f, g), lies = line(scree, k, f, g) / 255, fl = line(flow, k, f, g) / 255, deep = P.snow ? P.snow(x, y, h, line(gx, k, f, g), line(gz, k, f, g), fl) : 0;
        const low = sm((h - 14) / 50) * (1 - lies * 0.7), much = (rk + (1 - rk) * low * 0.16) * (1 - deep * 0.8); o.scree = lies * (1 - deep); o.flow = fl; o.snow = deep;
        if (much > 0.004) {
          const bold = 0.35 + 1.25 * noise(x, y, 150, salt + 77); for (const q of RIBS) h += much * bold * q.tall * ribs(q, X, Y);
          if (rk > 0.004) {
            const b = (h + P.tilt(x, y)) / bedT, q = b - floor(b), t = q < 0.62 ? q * 0.45 : 0.279 + (q - 0.62) * 1.8974;
            h += rk * (1 - deep * 0.85) * ((t - q) * bedT * bedK * (0.3 + noise(x, y, 70, salt + 79)) + (noise(x, y, 11, salt + 83) - 0.5) * P.grain);
          } else h += low * (noise(x, y, 17, salt + 85) - 0.5) * 0.9;
        }
        if (deep > 0.02) { const [a, b] = P.wind; h += deep * (noise((x * a + y * b) / 2.8, y * a - x * b, 15, salt + 89) - 0.5) * 1.3; }      // (drifts, long with the wind)
        o.h = h > 0 ? h : 0; o.rock = rk; return o;
      },
      done() { gx = gz = rock = null; },
      high(x, y, r) { bend.to(x, y, p); const a = max(0, floor((p.x - r - x0) / s)), b = min(nx - 1, floor((p.x + r - x0) / s)), c = max(0, floor((p.z - r - z0) / s)), d = min(nz - 1, floor((p.z + r - z0) / s)); let h = 0; for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) h = max(h, z[j * nx + i]); return h; } };
    return R;
  }
  STOCK.tilt = () => 0;
})();

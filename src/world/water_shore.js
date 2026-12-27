/* ============================================================
   world/water_shore.js: WHAT COMES ASHORE, for every sea in the game.

     THE FIELD   how far a spot is from the waterline, which way the open
                 sea lies, how open it is to the swell, how near a rock or a
                 quay stands. One half-float picture a world, read by the
                 shaders and, texel for texel, by the CPU.
     THE SURF    one train of waves, closed form in (distance, time). A wave
                 slows as the bottom comes up, so its crests bunch, turn to
                 lie along the beach and stand up; when it is about as tall
                 as the water is deep it breaks, highest part first, and runs
                 in as a bore that dies with the depth.
     THE SWASH   each of those waves sends a sheet of water up the sand that
                 stops, drains back and leaves foam, a shining wet band and
                 a damp one. It is painted by the ground's own material.
     THE SAND    grain, wind ripples, treading, the wrack line.

   The surf is part of the sea's surface: world/water_spec.js adds it in the
   vertex program, in the pixel's normal and in surfaceEval(), so what is
   drawn is what floats a boat. Everything here is a function of the water
   clock (3600 s): the period divides the hour, so the wrap is a wave crest
   like any other.

   API
     CBZ.shoreUse(field)          the field in force (null: open sea, no surf)
     CBZ.shoreField(o)            a generator that builds one from heights
     CBZ.shoreFollow(o)           one that follows the eye, for a world too big for one picture
     CBZ.shoreAt(x, z, out)       {d, nx, nz, ex, ob}
     CBZ.shoreSurfAt(x, z, t, sp, out)   the surf's height, slope, white water
     CBZ.shoreFloorAt(x, z), shoreDepthAt(x, z)   the sand under foot and the water over it, where a strip lays it
     CBZ.shoreGLSL()              the field and the surf, for a sea's program
     CBZ.shoreGround(mat, opts)   the swash and the sand on a ground material
     CBZ.shoreStrip(o)            the beach itself, laid along the coast near the eye
     CBZ.shoreLand(mat, opts)     the country behind it, cut where the strip begins
     CBZ.shoreTide(mat, opts)     weed, barnacles and wet on stone and timber in the sea
     CBZ.shoreStone(x, z)         a stone stands here: white water round it
     CBZ.sandGLSL(), sandUniforms(u)     the sand alone, for a desert's own program
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.WATER_SURF == null) CFG.WATER_SURF = true;
  CBZ.SEA_SAND = [0.385, 0.318, 0.225];   // dry sand by the sea, linear

  const G = 9.81, TAU = Math.PI * 2;
  const T = 6;                    // s between waves; 3600 / T waves an hour
  const NW = 3600 / T;
  const BETA = 0.045, H0 = 0.24;  // the bottom the waves feel: slope, depth at the waterline
  const SB = BETA * G, SH = H0 * G, RSH = Math.sqrt(SH), K2 = 2 / SB;
  const CDEEP = 9;                // m/s, the swell's own speed off the shelf
  const D0 = 32, D1 = 95;         // the train grows out of the swell between these distances
  const GAMMA = 0.85;             // a wave breaks this tall over the depth
  const SWX = 0.6, SWZ = 0.8;     // where the swell is going (water_spec.js SWELL_DIR)
  const TOP = 0.42, BERM = 0.16, BANK = 1.1;   // a coast with no height field: the land's level over the sea, how round the brow is, a bank's slope
  const IN1 = 12, IN0 = 1.2;      // how far inland the strip of a beach begins, and of a bank

  function gn(v) { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + ".0"; }
  function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  const fract = function (v) { return v - Math.floor(v); };

  /* ============================================================
     THE FIELD
     ============================================================ */
  const U = {
    uShoreTex: { value: null },                                   // one square, or two on top of each other: near, far
    uShoreB: { value: new THREE.Vector4(0, 0, 1, 0) },            // x0, z0, 1 / size, on
    uShoreF: { value: new THREE.Vector4(0, 0, 1, 0) },            // the far one's
    uShoreL: { value: new THREE.Vector4(0.002, 1, 0.22, 1) },     // half a texel, 1 / squares, run-up in the lee, 1: every shore is a beach
    uShoreW: { value: new THREE.Vector4(1.05, 4.2, 1, 0.08) },    // breaker (m), run-up (m), live, beach slope
    uShoreT: { value: 0 },
    uShoreY: { value: 0 },                                        // the sea's level, for the ground
    uShoreMark: { value: -1e4 },                                  // the highest the sea has stood lately: below it the ground is still wet
  };
  CBZ.shoreUniforms = function () { return U; };
  let cur = null;                                                 // the field in force
  CBZ.shoreCurrent = function () { return cur; };
  const rectOf = function (u, L) { if (L && L.on) u.value.set(L.x0, L.z0, 1 / L.size, 1); else u.value.w = 0; };
  CBZ.shoreUse = function (f) {
    cur = f && f.tex ? f : null;
    U.uShoreTex.value = cur ? cur.tex : null;
    rectOf(U.uShoreB, cur && cur.levels[0]); rectOf(U.uShoreF, cur && cur.levels[1]);
    if (cur) {
      U.uShoreL.value.set(0.5 / cur.levels[0].N, 1 / cur.levels.length, cur.least, cur.sure ? 1 : 0);
      U.uShoreW.value.x = cur.breaker; U.uShoreW.value.y = cur.runup; U.uShoreW.value.w = cur.slope;
      U.uShoreY.value = cur.seaY;
    }
  };

  /* One square from heights. o: { N, cx, cz, half, seaY, height(x, z) the
     beach and the bed with nothing built on them, solid(x, z) true where a
     quay, a breakwater or a rock stands in the water, ex(x, z) how open the
     sea lies (or it is found: open 0..1 the least of it, inland(x, z) true on
     a lake), rays the grid it is found on }. Yields between rows: the caller
     has a budget. */
  function* square(o, pix) {
    const N = o.N, n2 = N * N, size = o.half * 2, tx = size / N, x0 = o.cx - o.half, z0 = o.cz - o.half;
    const h = new Float32Array(n2), sol = new Uint8Array(n2);
    let anySolid = false;
    for (let j = 0; j < N; j++) {
      const z = z0 + (j + 0.5) * tx;
      for (let i = 0; i < N; i++) {
        const x = x0 + (i + 0.5) * tx, q = j * N + i;
        const y = +o.height(x, z);
        h[q] = Number.isFinite(y) ? y - o.seaY : -60;
        if (h[q] < 0 && o.solid && o.solid(x, z)) { sol[q] = 1; anySolid = true; }
      }
      yield;
    }
    const d = yield* distance(N, tx, function (q, r) {
      const a = h[q], b = h[r];
      return (a > 0) !== (b > 0) ? a / (a - b) : -1;
    });
    for (let q = 0; q < n2; q++) if (h[q] > 0) d[q] = -d[q];
    const ob = anySolid ? yield* distance(N, tx, function (q, r) { return sol[q] !== sol[r] ? 0.5 : -1; }) : null;
    // off the beach the contours round out: a cove's corner is not a crease in every crest
    let a = d.slice(), b = new Float32Array(n2);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const q = j * N + i, l = i > 0 ? q - 1 : q, r = i < N - 1 ? q + 1 : q, u = j > 0 ? q - N : q, v = j < N - 1 ? q + N : q;
        b[q] = 0.36 * a[q] + 0.16 * (a[l] + a[r] + a[u] + a[v]);
      }
      const s = a; a = b; b = s;
      yield;
    }
    const r0 = Math.max(5, tx), r1 = Math.max(24, tx * 4);
    for (let q = 0; q < n2; q++) d[q] += (a[q] - d[q]) * smooth(r0, r1, Math.abs(d[q]));
    const ex = o.ex ? function (i, j) { return o.ex(x0 + (i + 0.5) * tx, z0 + (j + 0.5) * tx); } : yield* openness(N, tx, h, sol, o);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const q = j * N + i, k = q * 4;
        const gx = d[j * N + Math.min(N - 1, i + 1)] - d[j * N + Math.max(0, i - 1)], gz = d[Math.min(N - 1, j + 1) * N + i] - d[Math.max(0, j - 1) * N + i];
        const gl = Math.hypot(gx, gz), w = (0.25 + 0.75 * ex(i, j)) * Math.min(1, gl / tx) / Math.max(1e-6, gl);
        pix[k] = Math.max(-400, Math.min(400, d[q])); pix[k + 1] = gx * w; pix[k + 2] = gz * w; pix[k + 3] = ob ? Math.min(200, ob[q]) : 200;
      }
      if (!(j & 15)) yield;
    }
    return pix;
  }
  function* toHalf(pix, half, at) {
    const H = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < pix.length; i++) { half[at + i] = H(pix[i]); if (!(i & 8191)) yield; }
  }
  function shoreTex(half, N, rows) {
    const tex = new THREE.DataTexture(half, N, N * rows, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.name = "cbz-shore";
    tex.needsUpdate = true;
    return tex;
  }
  /* A field of one square, for an island. o: as above, and breaker, runup, slope. */
  CBZ.shoreField = function* (o) {
    const N = o.N, pix = yield* square(o, new Float32Array(N * N * 4)), half = new Uint16Array(N * N * 4);
    yield* toHalf(pix, half, 0);
    const tex = shoreTex(half, N, 1);
    return {
      tex: tex, levels: [{ on: true, data: pix, N: N, x0: o.cx - o.half, z0: o.cz - o.half, size: o.half * 2 }], seaY: o.seaY,
      breaker: o.breaker || 1.05, runup: o.runup || 4.2, slope: o.slope || 0.08, least: 0.22, sure: true,
      dispose: function () { tex.dispose(); if (cur === this) CBZ.shoreUse(null); },
    };
  };

  /* A field that follows the eye: a near square a few hundred metres across
     with its waterline to the metre, a far one of kilometres round it. Made a
     little every frame, on texels that lie still in the world, so a new square
     says what the old one said wherever both reach. o: { signed(x, z) metres
     of land, + dry; raw(x, z) the same without a memory, for the far one;
     seaY, inland(x, z), solid(x, z), open(x, z, e) the last word on how open
     a place is, breaker, runup, slope }. tick(x, z, ms) from the eye. */
  CBZ.shoreFollow = function (o) {
    const phone = CBZ.deviceClass === "phone", N = phone ? 128 : 256, n4 = N * N * 4;
    const HALF = [phone ? 288 : 320, 3200], STEP = [80, 400], SLACK = [100, 1000];
    const half = new Uint16Array(n4 * 2), tex = shoreTex(half, N, 2);
    const lev = HALF.map(function (H) { return { on: false, data: new Float32Array(n4), N: N, x0: 0, z0: 0, size: H * 2, cx: 1e9, cz: 1e9 }; });
    const spare = [null, null];
    let job = null, which = 0, jx = 0, jz = 0, px = NaN, pz = NaN, vx = 0, vz = 0;
    const raw = o.raw || o.signed, open = o.open || function (x, z, e) { return e; };
    const farEx = function (x, z) {
      const q = _q; read(lev[1], (x - lev[1].x0) / lev[1].size, (z - lev[1].z0) / lev[1].size, q);
      return open(x, z, Math.max(0, Math.min(1, (Math.hypot(q[1], q[2]) - 0.25) / 0.75)));
    };
    const f = { tex: tex, levels: lev, seaY: o.seaY, breaker: o.breaker || 1.05, runup: o.runup || 4.2, slope: o.slope || 0.07, least: 0.05, sure: false, version: 0, ms: 0, built: [0, 0] };
    function* make(k, cx, cz) {
      const s = k ? raw : o.signed, pix = spare[k] || new Float32Array(n4);
      yield* square({
        N: N, cx: cx, cz: cz, half: HALF[k], seaY: 0, height: function (x, z) { return s(x, z); }, solid: k ? null : o.solid,
        ex: k ? null : farEx, inland: o.inland, rays: phone ? 72 : 128,
      }, pix);
      yield* toHalf(pix, half, k * n4);
      const L = lev[k];
      spare[k] = L.data; L.data = pix; L.cx = cx; L.cz = cz; L.x0 = cx - HALF[k]; L.z0 = cz - HALF[k]; L.on = true;
      tex.needsUpdate = true;
      f.version++; f.built[k]++;
      if (cur === f) CBZ.shoreUse(f);
    }
    f.tick = function (x, z, ms) {
      if (px === px) { vx += (Math.max(-3, Math.min(3, x - px)) - vx) * 0.05; vz += (Math.max(-3, Math.min(3, z - pz)) - vz) * 0.05; }
      px = x; pz = z;
      if (!job) {
        const off = function (k) { return Math.max(Math.abs(x - lev[k].cx), Math.abs(z - lev[k].cz)); };
        const s = Math.abs(raw(x, z)), at = function (v, dv, k) { return Math.round((v + dv * 90) / STEP[k]) * STEP[k]; };
        if (s < 3600 && off(1) > SLACK[1]) { which = 1; job = make(1, jx = at(x, vx, 1), jz = at(z, vz, 1)); }
        else if (lev[1].on && s < 460 && off(0) > SLACK[0]) { which = 0; job = make(0, jx = at(x, vx, 0), jz = at(z, vz, 0)); }
        else if (lev[0].on && off(0) > HALF[0] + 200) { lev[0].on = false; lev[0].cx = 1e9; f.version++; if (cur === f) CBZ.shoreUse(f); }
      }
      if (!job) return;
      // (a square the eye has left behind is not worth finishing)
      if (Math.max(Math.abs(x - jx), Math.abs(z - jz)) > HALF[which] * 1.2) { job = null; return; }
      const t0 = performance.now(), until = t0 + (lev[0].on || which === 0 && lev[1].on ? ms : ms * 4);
      do { if (job.next().done) { job = null; break; } } while (performance.now() < until);
      f.ms = performance.now() - t0;
    };
    f.busy = function () { return !!job; };
    // the whole of it at once, for a load screen or a probe
    f.fill = function (x, z) { px = NaN; vx = vz = 0; for (let i = 0; i < 4; i++) { f.tick(x, z, 0); while (job) if (job.next().done) job = null; } };
    f.dispose = function () { tex.dispose(); if (cur === f) CBZ.shoreUse(null); };
    return f;
  };

  // metres to the nearest edge crossing (cross(q, r): where between two
  // neighbours it lies, 0..1, or -1): the crossing itself is carried from
  // square to square, so the distance is good to a few centimetres
  function* distance(N, tx, cross) {
    const n2 = N * N, X = new Float32Array(n2).fill(1e6), Z = new Float32Array(n2).fill(1e6);
    const put = function (q, i, j, x, z) {
      const a = X[q] - i, b = Z[q] - j, c = x - i, e = z - j;
      if (c * c + e * e < a * a + b * b) { X[q] = x; Z[q] = z; }
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = j * N + i;
      if (i < N - 1) { const t = cross(q, q + 1); if (t >= 0) { put(q, i, j, i + t, j); put(q + 1, i + 1, j, i + t, j); } }
      if (j < N - 1) { const t = cross(q, q + N); if (t >= 0) { put(q, i, j, i, j + t); put(q + N, i, j + 1, i, j + t); } }
    }
    yield;
    const from = function (q, i, j, r) { if (X[r] < 1e5) put(q, i, j, X[r], Z[r]); };
    for (let round = 0; round < 2; round++) {
      for (let s = 0; s < N; s++) {
        const j = round ? N - 1 - s : s, up = round ? N : -N, has = round ? j < N - 1 : j > 0;
        for (let i = 0; i < N; i++) {
          const q = j * N + i;
          if (i > 0) from(q, i, j, q - 1);
          if (has) { from(q, i, j, q + up); if (i > 0) from(q, i, j, q + up - 1); if (i < N - 1) from(q, i, j, q + up + 1); }
        }
        for (let i = N - 2; i >= 0; i--) from(j * N + i, i, j, j * N + i + 1);
        if (!(s & 31)) yield;
      }
    }
    const d = new Float32Array(n2);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = j * N + i;
      d[q] = X[q] > 1e5 ? 400 : Math.hypot(X[q] - i, Z[q] - j) * tx;
    }
    yield;
    return d;
  }

  // how open the sea lies: sixteen ways out from a coarse grid, those the
  // swell comes from counting most. 1 a beach facing it, a third in its lee,
  // nothing behind a breakwater.
  function* openness(N, tx, h, sol, o) {
    const M = o.rays || 72, K = 16, FAR = 520, out = new Float32Array(M * M), wK = [], cs = [], x0 = o.cx - o.half, z0 = o.cz - o.half;
    let wS = 0;
    for (let k = 0; k < K; k++) {
      const a = k / K * TAU, c = Math.cos(a), s = Math.sin(a), f = Math.max(0, -(c * SWX + s * SWZ));
      wK.push(0.25 + f * f); wS += wK[k]; cs.push([c, s]);
    }
    const land = function (i, j) { const q = (j | 0) * N + (i | 0); return h[q] > 0 || sol[q]; };
    for (let b = 0; b < M; b++) {
      for (let a = 0; a < M; a++) {
        let i0 = (a + 0.5) / M * N, j0 = (b + 0.5) / M * N, sum = 0;
        if (h[(j0 | 0) * N + (i0 | 0)] > 0) { out[b * M + a] = -1; continue; }
        if (o.inland && o.inland(x0 + i0 * tx, z0 + j0 * tx)) continue;
        for (let k = 0; k < K; k++) {
          let r = FAR;
          const st = 1.5 * tx;
          for (let s = st; s < FAR; s += st) {
            const i = i0 + cs[k][0] * s / tx, j = j0 + cs[k][1] * s / tx;
            if (i < 0 || j < 0 || i >= N || j >= N) break;
            if (land(i, j)) { r = s; break; }
          }
          sum += wK[k] * smooth(40, FAR * 0.8, r);
        }
        out[b * M + a] = Math.min(1, sum / wS * 1.35);
      }
      yield;
    }
    // over the land from the water beside it, then eased
    for (let pass = 0; pass < 10; pass++) {
      const src = out.slice();
      for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
        let s = 0, n = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
          const i = a + u, j = b + v;
          if (i < 0 || j < 0 || i >= M || j >= M) continue;
          const e = src[j * M + i]; if (e < 0) continue;
          s += e; n++;
        }
        const q = b * M + a;
        if (n && (src[q] < 0 || pass > 7)) out[q] = s / n;
      }
    }
    yield;
    const least = o.open || 0;
    return function (i, j) {
      const u = Math.max(0, Math.min(M - 1.001, (i + 0.5) / N * M - 0.5)), v = Math.max(0, Math.min(M - 1.001, (j + 0.5) / N * M - 0.5));
      const a = u | 0, b = v | 0, fu = u - a, fv = v - b, g = function (p, q) { return Math.max(0, out[q * M + p]); };
      const e = (g(a, b) * (1 - fu) + g(a + 1, b) * fu) * (1 - fv) + (g(a, b + 1) * (1 - fu) + g(a + 1, b + 1) * fu) * fv;
      return Math.max(least, e);
    };
  }

  const _s = { d: 1e3, nx: 1, nz: 0, ex: 0, e0: 0, ob: 1e3 }, _q = [0, 0, 0, 0], _q2 = [0, 0, 0, 0];
  // one square's texel at (u, v), as the GPU blends it
  function read(L, u, v, o) {
    const N = L.N, fx = Math.max(0, Math.min(N - 1, u * N - 0.5)), fz = Math.max(0, Math.min(N - 1, v * N - 0.5));
    const ix = Math.min(N - 2, fx | 0), iz = Math.min(N - 2, fz | 0), a = fx - ix, b = fz - iz, D = L.data;
    const p = (iz * N + ix) * 4, r = p + 4, s = p + N * 4, w = s + 4;
    const k0 = (1 - a) * (1 - b), k1 = a * (1 - b), k2 = (1 - a) * b, k3 = a * b;
    for (let c = 0; c < 4; c++) o[c] = D[p + c] * k0 + D[r + c] * k1 + D[s + c] * k2 + D[w + c] * k3;
  }
  function shoreAt(x, z, out) {
    out = out || {};
    const f = cur;
    out.d = 1e3; out.nx = 1; out.nz = 0; out.ex = 0; out.e0 = 0; out.ob = 1e3;
    if (!f || CFG.WATER_SURF === false) return out;
    const A = f.levels[0], B = f.levels[1], q = _q;
    let m = -1, k = 0, fade = 0;
    if (A.on) {
      const u = (x - A.x0) / A.size, v = (z - A.z0) / A.size;
      m = Math.min(u, 1 - u, v, 1 - v);
      if (m > 0) { read(A, u, v, q); fade = k = smooth(0, 0.06, m); }
    }
    if (k < 1 && B && B.on) {
      const u = (x - B.x0) / B.size, v = (z - B.z0) / B.size, m2 = Math.min(u, 1 - u, v, 1 - v);
      if (m2 > 0) {
        read(B, u, v, _q2);
        for (let c = 0; c < 4; c++) q[c] = m > 0 ? _q2[c] + (q[c] - _q2[c]) * k : _q2[c];
        fade = Math.max(k, smooth(0, 0.04, m2)); m = m2;
      }
    }
    if (!(m > 0)) return out;
    const l = Math.hypot(q[1], q[2]);
    out.d = q[0]; out.nx = q[1] / Math.max(l, 1e-4); out.nz = q[2] / Math.max(l, 1e-4); out.ob = q[3];
    out.e0 = Math.max(0, Math.min(1, (l - 0.25) / 0.75)) * fade;
    out.ex = out.e0 * U.uShoreW.value.z;
    return out;
  }
  CBZ.shoreAt = shoreAt;

  function beachK(e0) { return Math.max(U.uShoreL.value.w, smooth(0.10, 0.30, e0)); }
  function beachY(d, e0) {
    const sl = BANK + (U.uShoreW.value.w - BANK) * beachK(e0);
    if (d > 0) return -Math.min(sl * d, 1.1 + 0.075 * d);
    const h = -d * sl, w = Math.max(0, Math.min(1, 0.5 + 0.5 * (TOP - h) / BERM));
    return TOP + (h - TOP) * w - BERM * w * (1 - w);
  }
  /* What is under foot along a coast whose sand is the strip's: the beach from
     its brow (0, the city's own floor) down to the water and out to standing
     depth. null: not on it. */
  CBZ.shoreFloorAt = function (x, z) {
    const f = cur;
    if (!f || !f.strip || !(f.levels[0].on)) return null;
    const F = shoreAt(x, z, _s);
    if (F.d < -9 || F.d > 24) return null;
    const h = beachY(F.d, F.e0);
    if (h < -1.5) return null;
    return Math.min(0, f.seaY + h + (F.d < 0 ? 0.06 * Math.min(1, h / TOP) : 0));
  };
  // metres of still water over that sand; NaN where no strip lies
  CBZ.shoreDepthAt = function (x, z) {
    const f = cur;
    if (!f || !f.strip) return NaN;
    const F = shoreAt(x, z, _s);
    return F.d > 900 ? NaN : Math.max(0, -beachY(F.d, F.e0));
  };

  /* Loose sand under a foot at height out.y, 0..1 (world/sandprints.js).
     out.wet: how packed the last waves left it; out.life: seconds a mark in it
     lasts (where the sheets run, till one of the next). */
  CBZ.shoreSandAt = function (x, z, out) {
    const F = shoreAt(x, z, _s), s = -F.d;
    if (!(s > -0.4) || s > (cur.strip ? IN1 : 16) || beachK(F.e0) < 0.6 || (cur.strip && out.y > cur.seaY + beachY(F.d, F.e0) + 0.45)) return 0;
    const run = Math.max(0.6, U.uShoreW.value.y * U.uShoreW.value.z);
    out.wet = 1 - smooth(run * 0.8, run * 1.4, s);
    out.life = s < run ? 4 + 2.2 * T * s / run : 230 - 110 * out.wet;
    return 1;
  };

  /* ============================================================
     THE SURF, twice: JS and GLSL, term for term
     ============================================================ */
  const AL = [[0.093, 0.061, 0.618034, 0.22], [-0.121, 0.171, 0.414214, 0.16], [0.31, -0.24, 0.732051, 0.10]];
  // broken water is lumps that rise and fall as it runs: bearing, rate, height, the mesh they need
  const RG = [[0.62, 0.55, 1.0471976, 0.15, 2.6], [-1.15, 0.95, -1.5707963, 0.13, 1.4], [1.9, 2.1, 2.0943951, 0.11, 0.75]];
  function sfC(d) { return Math.sqrt(SB * Math.max(d, 0) + SH); }
  function sfA(d) { return d > 0 ? K2 * (Math.sqrt(SB * d + SH) - RSH) : d / RSH; }
  // the lag of the crests along the beach: the swell reaches one end first
  function sfLag(px, pz) {
    return (px * SWX + pz * SWZ) / CDEEP + 0.55 * Math.sin(px * 0.019 + pz * 0.013) + 0.3 * Math.sin(pz * 0.043 - px * 0.031);
  }
  // the wave count: whole numbers are crests, and no two follow at the same interval
  function sfTheta(d, lag, t) {
    const q = (t + sfA(d) - lag) / T;
    return q + 0.10 * Math.sin(q * 1.2566371) + 0.07 * Math.sin(q * 0.5235988 + 2);
  }
  // how big wave n is at this part of the beach: sets, luck, high and low parts along the crest
  function sfAmp(n, px, pz) {
    const m = n - Math.floor(n / NW) * NW;
    const set = 0.52 + 0.30 * Math.sin(m * 0.7853982) + 0.18 * Math.sin(m * 0.2513274 + 1.3);
    let al = 1;
    for (let i = 0; i < 3; i++) al += AL[i][3] * Math.sin(px * AL[i][0] + pz * AL[i][1] + 6.2831853 * fract(m * AL[i][2]));
    return (0.45 + 0.55 * set + 0.25 * (fract(m * 0.7548777 + 0.31) - 0.5)) * al;
  }
  // how much taller or lower the broken crest is just here
  function sfRag(n, px, pz, t, sp) {
    let r = 0; n -= Math.floor(n / NW) * NW;
    for (let i = 0; i < 3; i++) { const a = RG[i], k = 1 - smooth(0.6 * a[4], a[4], sp); if (k > 0) r += a[3] * k * Math.sin(px * a[0] + pz * a[1] + t * a[2] + n * (2.1 + i)); }
    return r;
  }
  const _sz = { H: 0, B: 0, q: 0 };
  function sfSize(d, amp, ex, rag, o) {
    const Hs = U.uShoreW.value.x * ex * amp * (1 - smooth(D0, D1, d)) * Math.exp(0.6 * Math.min(d, 0));
    const q = Hs / (GAMMA * (BETA * Math.max(d, 0) + 0.6 * H0)), q2 = q * q;
    o.B = smooth(0.80, 1.30, q); o.q = q; o.H = Hs / Math.sqrt(Math.sqrt(1 + q2 * q2)) * (1 + o.B * rag);
    return o;
  }
  const _wv = { h: 0, s: 0, shift: 0, x: 0, f: 0 };
  function sfWave(d, th, S, ex, res, o) {
    const n = Math.floor(th + 0.5), ph = th - n, cT = sfC(d) * T, x = ph * cT;
    const w0 = 0.15 * cT + (0.85 * S.H + 0.12 - 0.15 * cT) * smooth(0.20, 0.95, S.q);
    const wf = Math.sqrt(w0 * w0 + res * res), wb0 = 0.16 * cT * (1 - 0.2 * S.B), wb = Math.sqrt(wb0 * wb0 + res * res);
    const w = x < 0 ? wf : wb, u = Math.max(-9, Math.min(9, x / w));
    const s = 1 / Math.cosh(u), g = s * s, dg = -2 * g * Math.tanh(u) / w;
    const v = 1 - 4 * ph * ph, W = v * v, dW = -16 * ph * v / cT;
    const f = g * W, df = dg * W + g * dW;
    const ls = 0.7 * w0 * smooth(0.35, 0.95, S.q) * (1 - 0.4 * S.B);
    o.f = f; o.x = x;
    o.h = S.H * f - 0.1 * U.uShoreW.value.x * ex * (1 - smooth(D0, D1, d)) * smooth(3, 18, d);
    o.shift = ls * f * f;
    o.s = S.H * df / Math.max(0.15, 1 - 2 * ls * f * df);
    return o;
  }
  /* The surf at a WORLD point: the crest leans toward the beach, so the spot
     asked about is found first (bisection: the lean never folds over). sp:
     the mesh spacing the drawn sheet has there. */
  CBZ.shoreSurfAt = function (x, z, t, sp, out, param) {
    out = out || {};
    out.h = 0; out.sx = 0; out.sz = 0; out.white = 0; out.d = 1e3; out.ex = 0; out.dx = 0; out.dz = 0; out.c = 0; out.f = 0;
    const F = shoreAt(x, z, _s);
    out.d = F.d; out.ex = F.ex; out.nx = F.nx; out.nz = F.nz;
    if (!(F.ex > 0.004) || F.d > D1 || F.d < -8) return out;
    const k = smooth(4, 10, sfC(F.d) * T / sp);
    if (!(k > 0)) return out;
    const px = x - F.nx * F.d, pz = z - F.nz * F.d, lag = sfLag(px, pz), res = 0.7 * sp;
    let d = F.d;
    const n0 = Math.floor(sfTheta(d, lag, t) + 0.5), amp = sfAmp(n0, px, pz), rag = sfRag(n0, px, pz, t, sp);
    if (!param) {
      let lo = d, hi = d + 1.4;
      for (let i = 0; i < 7; i++) {
        const m = 0.5 * (lo + hi);
        const S = sfSize(m, amp, F.ex, rag, _sz), w = sfWave(m, sfTheta(m, lag, t), S, F.ex, res, _wv);
        if (m - w.shift * k < F.d) lo = m; else hi = m;
      }
      d = 0.5 * (lo + hi);
    }
    const th = sfTheta(d, lag, t), n = Math.floor(th + 0.5);
    const S = sfSize(d, n === n0 ? amp : sfAmp(n, px, pz), F.ex, n === n0 ? rag : sfRag(n, px, pz, t, sp), _sz), w = sfWave(d, th, S, F.ex, res, _wv);
    const c = sfC(d), a = SWX * F.nx + SWZ * F.nz, tx = (SWX - a * F.nx) * c / CDEEP, tz = (SWZ - a * F.nz) * c / CDEEP;
    out.h = w.h * k; out.sx = w.s * k * (F.nx - tx); out.sz = w.s * k * (F.nz - tz);
    out.dx = -F.nx * w.shift * k; out.dz = -F.nz * w.shift * k;
    out.white = S.B * (w.x < 0 ? smooth(-1.6 * (0.85 * S.H + 0.12), -0.6 * (0.85 * S.H + 0.12), w.x) : Math.exp(-w.x / c / 2.2));
    out.c = c; out.f = w.f; out.H = S.H; out.B = S.B;
    return out;
  };
  // what is left of the open sea's own waves this near the beach
  CBZ.shoreCalmAt = function (x, z) {
    const F = shoreAt(x, z, _s);
    return F.d > 60 ? 1 : 1 - Math.min(1, F.ex * 1.6) * (1 - smooth(6, 60, F.d)) * 0.62 - Math.min(1, F.ex * 1.6) * (1 - smooth(-1, 7, F.d)) * 0.28;
  };

  let _glsl = null;
  CBZ.shoreGLSL = function () {
    if (_glsl) return _glsl;
    const alg = AL.map(function (a) { return gn(a[3]) + " * sin(dot(Pi, vec2(" + gn(a[0]) + ", " + gn(a[1]) + ")) + 6.2831853 * fract(m * " + gn(a[2]) + "))"; }).join(" + ");
    return (_glsl = [
      "uniform highp sampler2D uShoreTex;",
      "uniform vec4 uShoreB;",
      "uniform vec4 uShoreF;",
      "uniform vec4 uShoreL;",
      "uniform vec4 uShoreW;",
      "float cbzShEx = 0.0, cbzShE0 = 0.0;",     // how open the last place asked about lies to the swell; the same whatever the sea is doing
      // (metres offshore of the waterline, the way out to sea, metres to a rock or a quay)
      "vec4 cbzShoreAt(vec2 p) {",
      "  cbzShEx = cbzShE0 = 0.0;",
      "  vec4 s = vec4(0.0); float m = -1.0, k = 0.0, fade = 0.0;",
      "  if (uShoreB.w > 0.5) {",
      "    vec2 uv = (p - uShoreB.xy) * uShoreB.z, e = min(uv, 1.0 - uv); m = min(e.x, e.y);",
      "    if (m > 0.0) { s = textureLod(uShoreTex, vec2(uv.x, clamp(uv.y, uShoreL.x, 1.0 - uShoreL.x) * uShoreL.y), 0.0); fade = k = smoothstep(0.0, 0.06, m); }",
      "  }",
      "  if (k < 1.0 && uShoreF.w > 0.5) {",
      "    vec2 uv = (p - uShoreF.xy) * uShoreF.z, e = min(uv, 1.0 - uv); float m2 = min(e.x, e.y);",
      "    if (m2 > 0.0) {",
      "      vec4 f = textureLod(uShoreTex, vec2(uv.x, (clamp(uv.y, uShoreL.x, 1.0 - uShoreL.x) + 1.0) * uShoreL.y), 0.0);",
      "      s = m > 0.0 ? mix(f, s, k) : f; fade = max(k, smoothstep(0.0, 0.04, m2)); m = m2;",
      "    }",
      "  }",
      "  if (m <= 0.0) return vec4(1000.0, 1.0, 0.0, 1000.0);",
      "  float l = length(s.yz);",
      "  cbzShE0 = clamp((l - 0.25) / 0.75, 0.0, 1.0) * fade; cbzShEx = cbzShE0 * uShoreW.z;",
      "  return vec4(s.x, s.yz / max(l, 1e-4), s.w);",
      "}",
      // 1 a beach, 0 a bank or a quay: waves make beaches
      "float cbzBeachK(float e0) { return max(uShoreL.w, smoothstep(0.10, 0.30, e0)); }",
      // the sand along a coast that has no height field of its own: (height over the still sea, its fall seaward a metre)
      "vec2 cbzBeachY(float d, float e0) {",
      "  float sl = mix(" + gn(BANK) + ", uShoreW.w, cbzBeachK(e0));",
      "  if (d > 0.0) { float a = sl * d, b = 1.1 + 0.075 * d; return a < b ? vec2(-a, sl) : vec2(-b, 0.075); }",
      "  float h = -d * sl, w = clamp(0.5 + 0.5 * (" + gn(TOP) + " - h) / " + gn(BERM) + ", 0.0, 1.0);",
      "  return vec2(mix(" + gn(TOP) + ", h, w) - " + gn(BERM) + " * w * (1.0 - w), sl * w);",
      "}",
      // metres of still water over it; on the land side, metres it is under the sand
      "float cbzBeachStill(float d, float e0) { return d > 0.0 ? -cbzBeachY(d, e0).x : d * mix(" + gn(BANK) + ", uShoreW.w, cbzBeachK(e0)); }",
      "float cbzSfC(float d) { return sqrt(" + gn(SB) + " * max(d, 0.0) + " + gn(SH) + "); }",
      "float cbzSfA(float d) { return d > 0.0 ? " + gn(K2) + " * (cbzSfC(d) - " + gn(RSH) + ") : d / " + gn(RSH) + "; }",
      "float cbzSfLag(vec2 Pi) { return dot(Pi, vec2(" + gn(SWX / CDEEP) + ", " + gn(SWZ / CDEEP) + ")) + 0.55 * sin(dot(Pi, vec2(0.019, 0.013))) + 0.3 * sin(dot(Pi, vec2(-0.031, 0.043))); }",
      "float cbzSfTheta(float d, float lag, float t) {",
      "  float q = (t + cbzSfA(d) - lag) / " + gn(T) + ";",
      "  return q + 0.10 * sin(q * 1.2566371) + 0.07 * sin(q * 0.5235988 + 2.0);",
      "}",
      "float cbzSfAmp(float n, vec2 Pi) {",
      "  float m = n - floor(n / " + gn(NW) + ") * " + gn(NW) + ";",
      "  float set = 0.52 + 0.30 * sin(m * 0.7853982) + 0.18 * sin(m * 0.2513274 + 1.3);",
      "  float al = 1.0 + " + alg + ";",
      "  return (0.45 + 0.55 * set + 0.25 * (fract(m * 0.7548777 + 0.31) - 0.5)) * al;",
      "}",
      // how much taller or lower the broken crest is just here, and how that changes along it
      "vec3 cbzSfRag(float n, vec2 Pi, float t, float sp) {",
      "  vec3 r = vec3(0.0); float a, k; n -= floor(n / " + gn(NW) + ") * " + gn(NW) + ";",
      RG.map(function (a, i) { return "  k = " + gn(a[3]) + " * (1.0 - smoothstep(" + gn(0.6 * a[4]) + ", " + gn(a[4]) + ", sp)); a = dot(Pi, vec2(" + gn(a[0]) + ", " + gn(a[1]) + ")) + t * " + gn(a[2]) + " + n * " + gn(2.1 + i) + "; r += k * vec3(sin(a), cos(a) * vec2(" + gn(a[0]) + ", " + gn(a[1]) + "));"; }).join("\n"),
      "  return r;",
      "}",
      // (height, broken 0..1, how steep: 1 is breaking)
      "vec3 cbzSfSize(float d, float amp, float ex, float rag) {",
      "  float Hs = uShoreW.x * ex * amp * (1.0 - smoothstep(" + gn(D0) + ", " + gn(D1) + ", d)) * exp(0.6 * min(d, 0.0));",
      "  float q = Hs / (" + gn(GAMMA) + " * (" + gn(BETA) + " * max(d, 0.0) + " + gn(0.6 * H0) + ")), q2 = q * q;",
      "  float B = smoothstep(0.80, 1.30, q); return vec3(Hs * inversesqrt(sqrt(1.0 + q2 * q2)) * (1.0 + B * rag), B, q);",
      "}",
      // the crest nearest this spot: (height, slope toward the sea, lean toward the beach, metres behind the crest); f: 0..1 up it
      "vec4 cbzSfWave(float d, float th, vec3 S, float ex, float res, out float f) {",
      "  float ph = th - floor(th + 0.5), cT = cbzSfC(d) * " + gn(T) + ", x = ph * cT;",
      "  float w0 = mix(0.15 * cT, 0.85 * S.x + 0.12, smoothstep(0.20, 0.95, S.z)), wb0 = 0.16 * cT * (1.0 - 0.2 * S.y);",
      "  float w = x < 0.0 ? sqrt(w0 * w0 + res * res) : sqrt(wb0 * wb0 + res * res), u = clamp(x / w, -9.0, 9.0);",
      "  float s = 1.0 / cosh(u), g = s * s, dg = -2.0 * g * tanh(u) / w;",
      "  float v = 1.0 - 4.0 * ph * ph, W = v * v, dW = -16.0 * ph * v / cT;",
      "  f = g * W; float df = dg * W + g * dW;",
      "  float ls = 0.7 * w0 * smoothstep(0.35, 0.95, S.z) * (1.0 - 0.4 * S.y);",
      "  float h = S.x * f - 0.1 * uShoreW.x * ex * (1.0 - smoothstep(" + gn(D0) + ", " + gn(D1) + ", d)) * smoothstep(3.0, 18.0, d);",
      "  return vec4(h, S.x * df / max(0.15, 1.0 - 2.0 * ls * f * df), ls * f * f, x);",
      "}",
      // a mesh too coarse for the train leaves it to the pixel
      "float cbzSfLod(float d, float sp) { return smoothstep(4.0, 10.0, cbzSfC(d) * " + gn(T) + " / sp); }",
      // which way the train's slope points: off the beach, turned toward the swell where it still runs free
      "vec2 cbzSfDir(float d, vec2 n) { vec2 s = vec2(" + gn(SWX) + ", " + gn(SWZ) + "); return n - (s - dot(s, n) * n) * (cbzSfC(d) / " + gn(CDEEP) + "); }",
      "vec3 cbzSurfDisp(vec2 p, vec4 F, float ex, float t, float sp) {",
      "  if (ex < 0.004 || F.x > " + gn(D1) + " || F.x < -8.0) return vec3(0.0);",
      "  float k = cbzSfLod(F.x, sp); if (k <= 0.0) return vec3(0.0);",
      "  vec2 Pi = p - F.yz * F.x; float th = cbzSfTheta(F.x, cbzSfLag(Pi), t), f;",
      "  float n = floor(th + 0.5); vec4 w = cbzSfWave(F.x, th, cbzSfSize(F.x, cbzSfAmp(n, Pi), ex, cbzSfRag(n, Pi, t, sp).x), ex, 0.7 * sp, f);",
      "  return vec3(-F.y * w.z, w.x, -F.z * w.z) * k;",
      "}",
      "float cbzSurfCalm(float d, float ex) { float e = min(1.0, ex * 1.6); return 1.0 - e * (1.0 - smoothstep(6.0, 60.0, d)) * 0.62 - e * (1.0 - smoothstep(-1.0, 7.0, d)) * 0.28; }",
    ].join("\n"));
  };

  /* THE PIXEL'S SHARE OF THE SURF (needs the sea's cbzSNoise). sl: slope to
     add; ap: the spot in the wave's own frame, so churn rides the wave and the
     foam it leaves lies where it fell. Returns (height, white water 0..1, how
     fresh it is, light in the lip). */
  CBZ.shorePixelGLSL = function () {
    return [
      "vec4 cbzSurfPix(vec2 p, vec4 F, float ex, float t, float fp, out vec2 sl, out vec2 ap) {",
      "  vec2 Pi = p - F.yz * F.x;",
      "  float th = cbzSfTheta(F.x, cbzSfLag(Pi), t), n = floor(th + 0.5), a = (th - n) * " + gn(T) + ", f;",
      "  vec3 rg = cbzSfRag(n, Pi, t, fp), S = cbzSfSize(F.x, cbzSfAmp(n, Pi), ex, rg.x), S0 = cbzSfSize(F.x, cbzSfAmp(n - 1.0, Pi), ex, 0.0);",
      "  vec4 w = cbzSfWave(F.x, th, S, ex, 0.7 * fp, f);",
      "  sl = cbzSfDir(F.x, F.yz) * w.y + (rg.yz - F.yz * dot(rg.yz, F.yz)) * (S.x * S.y * f);",
      "  float fw = 0.85 * S.x + 0.12, hn = fract(n * 0.61803) * 61.0;",
      "  ap = p - F.yz * (F.x - w.w) + hn;",
      // the foot of the front and the tail behind it are ragged; whole stretches carry more foam than others
      "  float r1 = cbzSNoise(ap * 1.1) - 0.5, r2 = cbzSNoise(p * 0.19 + hn), r3 = cbzSNoise(p * 0.47 - hn);",
      "  float x = w.w + r1 * 0.9 * fw;",
      "  float front = S.y * smoothstep(-1.7 * fw, -0.8 * fw, x);",
      "  float lip = smoothstep(0.70, 1.0, S.z) * smoothstep(0.55, 0.95, f + r1 * 0.3) * (1.0 - S.y);",
      "  float ab = max(0.0, a - 0.25 + r1 * 0.5), am = a + " + gn(T) + ";",
      "  float left = 0.55 + 0.9 * r2 * r3 * 2.0;",
      "  float back = S.y * (0.62 * exp(-ab / 0.9) + 0.38 * min(1.0, left) * exp(-ab / 6.0));",
      "  float old = S0.y * min(1.0, left) * 0.42 * exp(-am / 7.5);",
      "  float cov = max(a < 0.0 ? front : back, max(lip, old));",
      "  float fresh = max(a < 0.0 ? front : S.y * exp(-ab / 0.7), lip);",
      "  return vec4(w.x, clamp(cov, 0.0, 1.0), clamp(fresh, 0.0, 1.0), smoothstep(0.40, 1.0, S.z) * (1.0 - 0.9 * S.y) * f * f);",
      "}",
    ].join("\n");
  };

  /* ============================================================
     THE SAND
     ============================================================ */
  /* Four tiles, built once. GRAIN (0.9 m): R the grains' light and dark, G the
     dark minerals and shell bits. RIPPLES (3 m): RG the slopes of wind ripples,
     which are band-passed noise and so fork, stop and wander as real ones do,
     B how much sky a spot sees. TREAD (4 m), the same three of sand people have
     walked over: loose sand slumps, so a foot leaves a soft pit with a rim.
     WRACK (2.2 m): what the sea leaves at the top of its reach. R the order in
     which each strand turns up as the line thickens, G what it is (weed, dry
     straw, shell), B its roundness, A the same order for its shade on the sand. */
  let grainTex = null, ripTex = null, treadTex = null, wrackTex = null;
  function hash3(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function tileTex(data, N, name) {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    let an = 1;
    try { an = CBZ.renderer ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1; } catch (e) {}
    t.anisotropy = Math.min(CBZ.deviceClass === "phone" ? 2 : 6, an);
    t.name = name; t.needsUpdate = true;
    return t;
  }
  CBZ.sandGrain = function () {
    if (grainTex) return grainTex;
    const N = 256, a = new Float32Array(N * N), D = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = hash3(x, y, 3) - 0.5, e = hash3(x >> 1, y >> 1, 5) - 0.5, g = hash3(x >> 2, y >> 2, 9) - 0.5;
      a[y * N + x] = c * 0.62 + e * 0.5 + g * 0.22;
    }
    for (let i = 0; i < N * N; i++) {
      const r = hash3(i, 7, 21);
      const dark = r < 0.022 ? 0.5 + 0.5 * hash3(i, 8, 2) : 0, pale = r > 0.986 ? 0.6 + 0.4 * hash3(i, 9, 2) : 0;
      D[i * 4] = Math.max(0, Math.min(255, Math.round(127.5 + a[i] * 170)));
      D[i * 4 + 1] = Math.round(dark * 255); D[i * 4 + 2] = Math.round(pale * 255); D[i * 4 + 3] = 255;
    }
    return (grainTex = tileTex(D, N, "sand-grain"));
  };
  // slopes and open sky of a height tile (m)
  function reliefTex(h, N, px, k, sky, name) {
    const M = N - 1, D = new Uint8Array(N * N * 4), enc = function (v) { return Math.max(0, Math.min(255, Math.round(127.5 + v * 127.5 / k))); };
    // the ground's level round a spot: what lies under it is in shade
    const R = Math.max(2, Math.round(sky / px)), a = new Float32Array(N * N), b = new Float32Array(N * N);
    for (let y = 0; y < N; y++) { let q = 0; for (let x = -R; x <= R; x++) q += h[y * N + (x & M)]; for (let x = 0; x < N; x++) { a[y * N + x] = q / (2 * R + 1); q += h[y * N + ((x + R + 1) & M)] - h[y * N + ((x - R) & M)]; } }
    for (let x = 0; x < N; x++) { let q = 0; for (let y = -R; y <= R; y++) q += a[(y & M) * N + x]; for (let y = 0; y < N; y++) { b[y * N + x] = q / (2 * R + 1); q += a[((y + R + 1) & M) * N + x] - a[((y - R) & M) * N + x]; } }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      D[i * 4] = enc((h[y * N + ((x + 1) & M)] - h[y * N + ((x + M) & M)]) / (2 * px));
      D[i * 4 + 1] = enc((h[((y + 1) & M) * N + x] - h[((y + M) & M) * N + x]) / (2 * px));
      D[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(170 + 85 * Math.tanh((h[i] - b[i]) / sky * 7)))); D[i * 4 + 3] = 255;
    }
    return tileTex(D, N, name);
  }
  // smooth noise on a tile, `per` lumps across it, added to h
  function lumps(h, N, per, amp, seed) {
    const g = new Float32Array(per * per), W = new Float32Array(N), I = new Int32Array(N);
    for (let i = 0; i < per * per; i++) g[i] = hash3(i, seed, 40) - 0.5;
    for (let x = 0; x < N; x++) { const u = x / N * per, a = u - Math.floor(u); I[x] = Math.floor(u); W[x] = a * a * (3 - 2 * a); }
    for (let y = 0; y < N; y++) {
      const j = I[y] * per, j1 = (I[y] + 1) % per * per, f = W[y];
      for (let x = 0; x < N; x++) {
        const i = I[x], i1 = (i + 1) % per, w = W[x], t = g[j + i] * (1 - w) + g[j + i1] * w, u = g[j1 + i] * (1 - w) + g[j1 + i1] * w;
        h[y * N + x] += amp * (t + (u - t) * f);
      }
    }
  }
  CBZ.sandRipples = function () {
    if (ripTex) return ripTex;
    const N = 256, M = N - 1, px = 3 / N, h = new Float32Array(N * N), ct = new Float32Array(N), st = new Float32Array(N);
    for (let i = 0; i < N; i++) { ct[i] = Math.cos(i / N * TAU); st[i] = Math.sin(i / N * TAU); }
    // waves of about 12 cm whose bearings spread a little either way
    const n = 44;
    for (let k = 0; k < n; k++) {
      const lam = 0.105 + 0.05 * hash3(k, 1, 1), a = (hash3(k, 2, 1) + hash3(k, 3, 1) - 1) * 0.42, f = 3 / lam;
      const kx = Math.round(Math.sin(a) * f), ky = Math.round(Math.cos(a) * f), ph = hash3(k, 4, 1) * TAU, c = Math.cos(ph), s = Math.sin(ph);
      for (let y = 0; y < N; y++) {
        let q = (ky * y) & M;
        for (let x = 0; x < N; x++) { h[y * N + x] += ct[q] * c - st[q] * s; q = (q + kx) & M; }
      }
    }
    // a ripple has a long back and a short lee
    for (let i = 0; i < N * N; i++) { const v = h[i] / Math.sqrt(n * 0.5); h[i] = 0.0052 * (Math.tanh(v * 0.9) + 0.18 * v * v * Math.exp(-0.3 * v * v)); }
    return (ripTex = reliefTex(h, N, px, 0.8, 0.06, "sand-ripples"));
  };
  CBZ.sandTread = function () {
    if (treadTex) return treadTex;
    const N = CBZ.deviceClass === "phone" ? 256 : 512, M = N - 1, px = 4 / N, h = new Float32Array(N * N);
    let seed = 0;
    const rnd = function () { return hash3(++seed, 5, 31); };
    lumps(h, N, 9, 0.034, 1); lumps(h, N, 19, 0.026, 2); lumps(h, N, 43, 0.012, 3);
    // nothing in loose sand has an outline: every edge crumbles its own way
    const w = new Float32Array(N * N);
    lumps(w, N, 23, 0.9, 5); lumps(w, N, 53, 0.9, 6); lumps(w, N, 117, 0.6, 7);
    // one foot: a pit longer than wide, deepest under the heel and the ball, sand pushed up round it and more of it behind
    function foot(cx, cy, a, age, deep) {
      const L = (0.125 + 0.035 * rnd()) / px, W = (0.058 + 0.050 * age) / px, c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L * 2), dep = deep * (1 - 0.6 * age), soft = 0.42 + 0.5 * age;
      const side = (rnd() - 0.5) * 0.9, rough = 0.35 + 0.45 * age;
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
        const p = (u * c + v * s) / L, q = (-u * s + v * c) / (W * (1 + 0.18 * p));
        let e = Math.sqrt(p * p * p * p * 0.6 + p * p * 0.4 + q * q);
        if (e > 2.4) continue;
        const i = ((Math.round(cy) + v) & M) * N + ((Math.round(cx) + u) & M);
        e *= 1 + w[i] * rough;
        const in1 = 1 - smooth(1 - soft, 1 + soft, e), floor = -dep * (0.80 + 0.20 * Math.cos(p * 6.0));
        const rim = dep * 0.42 * Math.exp(-(e - 1.45) * (e - 1.45) * 4) * Math.max(0, 1 - 0.5 * p + side * q);
        h[i] += (floor - h[i] * 0.7) * in1 + rim * (1 - in1);
      }
    }
    // old ones everywhere, slumped; then a few lines of people walking
    for (let k = 0; k < 210; k++) foot(rnd() * N, rnd() * N, rnd() * TAU, 0.45 + 0.55 * rnd(), 0.052);
    for (let k = 0; k < 9; k++) {
      let x = rnd() * N, y = rnd() * N, a = rnd() * TAU; const age = 0.5 * rnd(), n = 4 + Math.floor(rnd() * 4), st = (0.62 + 0.16 * rnd()) / px;
      for (let i = 0; i < n; i++) { const o = (i & 1 ? 1 : -1) * 0.085 / px; foot(x - Math.sin(a) * o, y + Math.cos(a) * o, a + (i & 1 ? 0.12 : -0.12), age, 0.040); x += Math.cos(a) * st; y += Math.sin(a) * st; a += (rnd() - 0.5) * 0.14; }
    }
    lumps(h, N, 97, 0.004, 4);
    return (treadTex = reliefTex(h, N, px, 1.0, 0.12, "sand-tread"));
  };
  /* What lies where the sand is thin. STONES (2 m): pebbles and cobbles half
     sunk in the ground, RG their slopes, B the sky a spot sees, A 0 for the
     ground between them and 0.35..1 for a stone, by its shade. CRUST (5 m):
     ground that dried out and cracked into plates a metre across, RG the slopes
     of the ridges pushed up along the joints, B how near a joint, A the plate's
     own tone. */
  let stoneTex = null, crustTex = null;
  CBZ.sandStones = function () {
    if (stoneTex) return stoneTex;
    const N = CBZ.deviceClass === "phone" ? 256 : 512, M = N - 1, px = 2 / N, h = new Float32Array(N * N), who = new Uint8Array(N * N);
    let seed = 0;
    const rnd = function () { return hash3(++seed, 23, 61); };
    lumps(h, N, 7, 0.012, 11); lumps(h, N, 31, 0.006, 12); lumps(h, N, 90, 0.004, 13);
    for (let k = 0; k < 1500; k++) {
      const R = (0.006 + 0.050 * Math.pow(rnd(), 5)) / px, cx = rnd() * N, cy = rnd() * N, a = rnd() * TAU, c = Math.cos(a), s = Math.sin(a), flat = 0.62 + 0.3 * rnd();
      const p1 = rnd() * TAU, p2 = rnd() * TAU, p3 = rnd() * TAU, tx = (rnd() - 0.5) * 0.7, ty = (rnd() - 0.5) * 0.7, tone = 90 + Math.floor(165 * rnd()), B = Math.ceil(R * 1.5), rise = R * px * (0.45 + 0.35 * rnd()), lie = h[(Math.floor(cy) & M) * N + (Math.floor(cx) & M)] - rise * 0.25;
      for (let v = -B; v <= B; v++) for (let u = -B; u <= B; u++) {
        const p = (u * c + v * s) / R, q = (-u * s + v * c) / (R * flat), r = Math.sqrt(p * p + q * q);
        if (r > 1.5) continue;
        // broken stone: an outline with corners, a top that is a few flat faces
        const t = Math.atan2(q, p), e = r / (1 + 0.13 * Math.sin(2 * t + p1) + 0.10 * Math.sin(3 * t + p2) + 0.06 * Math.sin(5 * t + p3));
        if (e >= 1) continue;
        const y = lie + rise * Math.min(1, (1 - e) * 3.2) * (0.86 + tx * p * 0.5 + ty * q * 0.5), i = ((Math.round(cy) + v) & M) * N + ((Math.round(cx) + u) & M);
        if (y > h[i]) { h[i] = y; who[i] = tone; }
      }
    }
    stoneTex = reliefTex(h, N, px, 1.2, 0.03, "sand-stones");
    const D = stoneTex.image.data;
    for (let i = 0; i < N * N; i++) D[i * 4 + 3] = who[i];
    return stoneTex;
  };
  CBZ.sandCrust = function () {
    if (crustTex) return crustTex;
    const N = CBZ.deviceClass === "phone" ? 256 : 512, px = 5 / N, h = new Float32Array(N * N), bx = new Float32Array(N * N), by = new Float32Array(N * N), joint = new Float32Array(N * N), tone = new Uint8Array(N * N);
    lumps(bx, N, 11, 0.55, 21); lumps(by, N, 11, 0.55, 22); lumps(bx, N, 37, 0.22, 23); lumps(by, N, 37, 0.22, 24);
    lumps(h, N, 9, 0.010, 25); lumps(h, N, 60, 0.006, 26); lumps(h, N, 140, 0.004, 27);
    // how far a spot is from the joint between its plate and the next, `per` plates across the tile
    function plates(per, salt, put) {
      const X = new Float32Array(per * per), Y = new Float32Array(per * per);
      for (let i = 0; i < per * per; i++) { X[i] = 0.12 + 0.76 * hash3(i, salt, 51); Y[i] = 0.12 + 0.76 * hash3(i, salt, 52); }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, gx = x / N * per + bx[i] * per / 5, gy = y / N * per + by[i] * per / 5, cx = Math.floor(gx), cy = Math.floor(gy);
        let d1 = 9, d2 = 9, id = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
          const j = ((cy + v + per * 2) % per) * per + (cx + u + per * 2) % per, ex = cx + u + X[j] - gx, ey = cy + v + Y[j] - gy, d = Math.sqrt(ex * ex + ey * ey);
          if (d < d1) { d2 = d1; d1 = d; id = j; } else if (d < d2) d2 = d;
        }
        put(i, (d2 - d1) * 0.5 / per * 5, id);
      }
    }
    plates(5, 1, function (i, e, id) { joint[i] = Math.exp(-(e / 0.030) * (e / 0.030)); h[i] += 0.022 * joint[i] + 0.010 * Math.exp(-e / 0.11); tone[i] = 60 + Math.floor(195 * hash3(id, 3, 53)); });
    plates(19, 2, function (i, e) { const f = Math.exp(-(e / 0.012) * (e / 0.012)); h[i] -= 0.004 * f; joint[i] = Math.max(joint[i], 0.35 * f); });
    crustTex = reliefTex(h, N, px, 0.9, 0.05, "sand-crust");
    const D = crustTex.image.data;
    for (let i = 0; i < N * N; i++) { D[i * 4 + 2] = Math.round(joint[i] * 255); D[i * 4 + 3] = tone[i]; }
    return crustTex;
  };
  CBZ.shoreWrack = function () {
    if (wrackTex) return wrackTex;
    const N = 512, M = N - 1, px = 2.2 / N, rank = new Float32Array(N * N).fill(1), shade = new Float32Array(N * N).fill(1), tone = new Float32Array(N * N), top = new Float32Array(N * N);
    let seed = 0;
    const rnd = function () { return hash3(++seed, 17, 77); };
    function dab(x, y, r, rk, tn, R) {
      for (let v = -Math.ceil(R); v <= R; v++) for (let u = -Math.ceil(R); u <= R; u++) {
        const e = Math.sqrt(u * u + v * v), i = ((Math.round(y) + v) & M) * N + ((Math.round(x) + u) & M);
        if (e <= r && rk < rank[i]) { rank[i] = rk; tone[i] = tn; top[i] = 1 - e / (r + 0.8); }
        else if (e <= r && rk === rank[i]) top[i] = Math.max(top[i], 1 - e / (r + 0.8));
      }
      // its shade falls beside it
      const S = r + 2.2;
      for (let v = -Math.ceil(S); v <= S; v++) for (let u = -Math.ceil(S); u <= S; u++) if (u * u + v * v <= S * S) {
        const i = ((Math.round(y + 2) + v) & M) * N + ((Math.round(x + 2) + u) & M);
        if (rk < shade[i]) shade[i] = rk;
      }
    }
    function strand(x, y, rk) {
      const kind = rnd();
      if (kind > 0.95) { const r = (0.006 + 0.007 * rnd()) / px; dab(x, y, r, rk, 0.90 + 0.10 * rnd(), r); return; }      // a shell
      const twig = kind > 0.88, leaf = kind < 0.14, L = (twig ? 0.05 + 0.16 * rnd() : leaf ? 0.07 + 0.12 * rnd() : 0.10 + 0.30 * rnd()) / px;
      const w = (twig ? 0.0035 : leaf ? 0.009 + 0.008 * rnd() : 0.0032 + 0.0026 * rnd()) / px, tn = twig ? 0.55 + 0.2 * rnd() : leaf ? 0.25 * rnd() : Math.pow(rnd(), 1.6) * 0.8;
      let a = rnd() * TAU, bend = twig ? 0 : (rnd() - 0.5) * 0.09, i = 0;
      x -= Math.cos(a) * L / 2; y -= Math.sin(a) * L / 2;
      for (let q = 0; q < L; q += 1, i++) {
        const r = Math.max(0.7, w * (leaf ? 0.75 + 0.35 * Math.sin(q * 0.35 + seed) : 1) * Math.min(1, 0.45 + Math.min(q, L - q) * 0.12));
        dab(x, y, r, rk, tn, r);
        if (!twig && !(i % 9)) bend += (rnd() - 0.5) * 0.05;
        bend *= 0.985; a += bend; x += Math.cos(a); y += Math.sin(a);
      }
    }
    for (let c = 0; c < 30; c++) {
      const cx = rnd() * N, cy = rnd() * N, base = 0.02 + 0.55 * c / 30, R = (0.05 + 0.11 * rnd()) / px, n = 10 + Math.floor(20 * rnd());
      for (let k = 0; k < n; k++) { const a = rnd() * TAU, r = R * Math.sqrt(-2 * Math.log(1 - 0.95 * rnd())); strand(cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.min(0.98, base + 0.30 * rnd() + r / N * 0.6)); }
    }
    for (let k = 0; k < 240; k++) strand(rnd() * N, rnd() * N, 0.10 + 0.88 * Math.sqrt(rnd()));
    const D = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { D[i * 4] = rank[i] * 255; D[i * 4 + 1] = tone[i] * 255; D[i * 4 + 2] = top[i] * 255; D[i * 4 + 3] = shade[i] * 255; }
    return (wrackTex = tileTex(D, N, "shore-wrack"));
  };

  /* cbzSand(p, fp, rip, tread, dirR, mul, sl): dry or wet sand at world p.
       fp        the pixel's footprint (m): every scale finer than it is its mean
       rip/tread 0..1 how rippled, how trodden it may be here
       dirR      the bearing the ripples lie across
     mul multiplies the sand's own colour (mean 1), sl is slope to add. */
  const SAND_GLSL = [
    "#ifndef CBZ_SAND",
    "#define CBZ_SAND",
    "uniform sampler2D uSandGrain;",
    "uniform sampler2D uSandRipple;",
    "uniform sampler2D uSandTread;",
    "float cbzSdH(vec2 p) { p = mod(p, 289.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    "float cbzSdN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(cbzSdH(i), cbzSdH(i + vec2(1.0, 0.0)), f.x), mix(cbzSdH(i + vec2(0.0, 1.0)), cbzSdH(i + vec2(1.0, 1.0)), f.x), f.y); }",
    // the ragged line between sand and grass
    "float cbzFray(vec2 p) { return cbzSdN(p * 0.45) * 0.45 + cbzSdN(p * 2.1) * 0.35 + cbzSdN(p * 9.0) * 0.20; }",
    // wind ripples whose crests lie across e. Their bearing goes by sixteenths of a turn (a tile turned a little at every pixel shears), and where two trains meet they join along a ragged line
    "vec3 cbzRip(vec2 p, vec2 e, float n, vec2 dx, vec2 dy) {",
    "  float a = atan(e.y, e.x) * 2.5464791 + (n - 0.5) * 0.9, k = floor(a), f = smoothstep(0.38, 0.62, a - k); vec3 s = vec3(0.0);",
    "  for (int i = 0; i < 2; i++) {",
    "    float w = i == 0 ? 1.0 - f : f; if (w <= 0.0) continue;",
    "    float b = (k + float(i)) * 0.3926991; vec2 c = vec2(cos(b), sin(b)); mat2 M = mat2(c.y, c.x, -c.x, c.y);",
    "    vec3 r = textureGrad(uSandRipple, M * p + fract(mod(k + float(i), 16.0) * vec2(0.37, 0.61)), M * dx, M * dy).xyz;",
    "    s += w * vec3((r.xy * 1.6 - 0.8) * M, r.z - 0.667);",
    "  }",
    "  return s;",
    "}",
    "void cbzSand(vec2 p, float fp, float rip, float tread, vec2 dirR, out vec3 mul, out vec2 sl) {",
    "  vec2 dpx = dFdx(p) / 3.0, dpy = dFdy(p) / 3.0;",
    "  float n9 = cbzSdN(p * 0.11), n2 = cbzSdN(p * 0.53 + 7.7), n1 = cbzSdN(p * 2.3 - 3.1);",
    "  vec4 g = texture2D(uSandGrain, p * 1.111), g2 = texture2D(uSandGrain, mat2(0.8, -0.6, 0.6, 0.8) * p * 0.37 + 0.31);",
    "  float near = 1.0 - smoothstep(0.004, 0.030, fp), mid = 1.0 - smoothstep(0.02, 0.12, fp);",
    "  float v = 1.0 + (g.r - 0.5) * 0.62 * near + (g2.r - 0.5) * 0.34 * mid;",
    "  v *= 1.0 + 0.10 * (n9 - 0.5) + 0.09 * (n2 - 0.5) + 0.08 * (n1 - 0.5) * mid;",
    "  mul = vec3(v);",
    "  mul = mix(mul, vec3(0.30, 0.27, 0.25), g.g * 0.8 * near);",
    "  mul = mix(mul, vec3(1.45, 1.5, 1.6), g.b * 0.7 * near);",
    "  sl = vec2(0.0);",
    "  float far = 1.0 - smoothstep(0.03, 0.13, fp);",
    "  if (far > 0.0) {",
    "    float w = smoothstep(0.22, 0.58, n9 * 0.65 + n2 * 0.35);",      // where people walk, and where the wind has the sand to itself
    "    float tk = tread * w, rk = rip * (1.0 - 0.85 * tk) * smoothstep(0.25, 0.6, cbzSdN(p * 0.19 + 3.3));",
    "    vec3 r = cbzRip((p + (vec2(n9, cbzSdN(p * 0.11 + 50.0)) - 0.5) * 1.3 + (vec2(n2, n1) - 0.5) * vec2(0.22, 0.05)) / 3.0, dirR, n2, dpx, dpy);",
    "    sl = r.xy * rk;",
    // two lots of prints at odds with each other, so that no tile shows; where few people go the ground still has its lumps
    "    vec3 a = texture2D(uSandTread, p / 4.0).xyz, b = texture2D(uSandTread, mat2(0.6, 0.8, -0.8, 0.6) * p / 5.3 + 0.37).xyz;",
    "    float k1 = 0.22 + 0.78 * tk, k2 = k1 * smoothstep(0.35, 0.65, n1 * 0.4 + n2 * 0.6); k1 *= 1.0 - 0.75 * k2; k1 *= max(tread, 0.25);",
    "    k2 *= max(tread, 0.25);",
    "    sl += (a.xy * 2.0 - 1.0) * k1 + mat2(0.6, -0.8, 0.8, 0.6) * (b.xy * 2.0 - 1.0) * k2;",
    "    sl *= far;",
    // the bottom of a print is in its own shade
    "    mul *= 1.0 + far * ((a.z - 0.667) * 0.95 * k1 + (b.z - 0.667) * 0.95 * k2 + r.z * 0.5 * rk);",
    "  }",
    "}",
    "#endif",
  ].join("\n");
  CBZ.sandGLSL = function () { return SAND_GLSL; };
  CBZ.sandUniforms = function (u) {
    u.uSandGrain = { value: CBZ.sandGrain() };
    u.uSandRipple = { value: CBZ.sandRipples() }; u.uSandTread = { value: CBZ.sandTread() };
    return u;
  };

  /* THE CHART OF A COUNTRY'S SEA, one coarse picture of all of it. o: signed(x, z)
     metres of land, bounds {minX, minZ, maxX, maxZ}, depth(d, x, z) metres of water
     at d offshore, pick: also what of the sheet is worth drawing.
       R  land ramp centred 1.5 m inland, wider than two of its squares: the sea
          and the country cut on 0.5, and the line between two squares lies where
          the coast does and not halfway
       G  1 - depth / 2.4 m      B  depth / 30 m
       A  how enclosed (0 .. 1/4) and how open to the surf (1/4 .. 1) */
  CBZ.shoreChart = function (o) {
    const shoreAt = o.signed, depthAt = o.depth || function (d) { return Math.min(1.1 * d, 1.1 + 0.075 * d, 62); };
    /* It ends in deep water: past its edge the sea is taken for thirty metres deep, and a map that stopped short of that drew
       a straight line through the sea. Each side goes out until the coast is 400 m behind it. */
    const mb = Object.assign({}, o.bounds);
    for (const side of ["minX", "maxX", "minZ", "maxZ"]) for (let k = 0; k < 10; k++) {
      const alongX = side.charAt(3) === "Z", a = alongX ? mb.minX : mb.minZ, b = alongX ? mb.maxX : mb.maxZ; let near = -1e9;
      for (let i = 0; i <= 90; i++) { const t = a + (b - a) * i / 90, s = +(alongX ? shoreAt(t, mb[side]) : shoreAt(mb[side], t)); if (s > near) near = s; }
      if (!(near > -400)) break;
      mb[side] += side.slice(0, 3) === "min" ? -160 : 160;
    }
    const phone = CBZ.deviceClass === "phone", MS = phone ? 384 : 640, tx = (mb.maxX - mb.minX) / MS, tz = (mb.maxZ - mb.minZ) / MS;
    const mask = new Uint8Array(MS * MS * 4), sgn = new Float32Array(MS * MS), RAMP = CBZ.citySeaRamp = 2.2 * Math.max(tx, tz);
    const byte = function (v) { return Math.round(Math.max(0, Math.min(1, v)) * 255); };
    for (let mz = 0; mz < MS; mz++) for (let mx = 0; mx < MS; mx++) {
      const wx = mb.minX + tx * (mx + 0.5), wz = mb.minZ + tz * (mz + 0.5), s = +shoreAt(wx, wz), i = mz * MS + mx, q = i * 4;
      const depth = s < 0 ? depthAt(-s, wx, wz) : 0;
      sgn[i] = s; mask[q] = byte(0.5 + (s - 1.5) / RAMP); mask[q + 1] = byte(1 - depth / 2.4); mask[q + 2] = byte(depth / 30);
    }
    /* SURF NEEDS OPEN WATER. A quay in a 60 m channel has no breaking surf; a coast or a lake shore with hundreds of metres of
       water in front of it does. Exposure = the farthest from land one gets within 200 m straight out from the shore. */
    const at = function (ix, iz) { return sgn[(iz < 0 ? 0 : iz >= MS ? MS - 1 : iz) * MS + (ix < 0 ? 0 : ix >= MS ? MS - 1 : ix)]; };
    const expo = new Float32Array(MS * MS).fill(1), enc = CBZ.waterEnclosed ? CBZ.waterEnclosed(sgn, MS, tx, tz) : null;
    for (let mz = 0; mz < MS; mz++) for (let mx = 0; mx < MS; mx++) {
      const s0 = sgn[mz * MS + mx];
      if (!(s0 < 0 && s0 > -40)) continue;
      let gx = (at(mx + 1, mz) - at(mx - 1, mz)) / tx, gz = (at(mx, mz + 1) - at(mx, mz - 1)) / tz;
      const L = Math.hypot(gx, gz);
      if (!(L > 1e-6)) continue;
      gx /= L; gz /= L;
      let reach = -s0;
      for (let d = 20; d <= 200; d += 20) {
        const v = at(Math.round(mx - gx * d / tx), Math.round(mz - gz * d / tz));
        if (v >= 0) break;
        if (-v > reach) reach = -v;
      }
      const t = Math.max(0, Math.min(1, (reach - 35) / 85));
      expo[mz * MS + mx] = t * t * (3 - 2 * t);
    }
    for (let mz = 0; mz < MS; mz++) for (let mx = 0; mx < MS; mx++) {
      const i = mz * MS + mx; let e = expo[i];
      if (sgn[i] >= 0) {                     // a square of land takes its water neighbours' (the picture is read blended)
        let m = -1;
        if (mx > 0 && sgn[i - 1] < 0) m = Math.max(m, expo[i - 1]);
        if (mx < MS - 1 && sgn[i + 1] < 0) m = Math.max(m, expo[i + 1]);
        if (mz > 0 && sgn[i - MS] < 0) m = Math.max(m, expo[i - MS]);
        if (mz < MS - 1 && sgn[i + MS] < 0) m = Math.max(m, expo[i + MS]);
        if (m >= 0) e = m;
      }
      mask[i * 4 + 3] = Math.round((CBZ.waterShoreA ? CBZ.waterShoreA(e, enc ? enc[i] : 0) : e) * 255);
    }
    const tex = new THREE.DataTexture(mask, MS, MS, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    if (phone && CBZ.freeDataAfterUpload) CBZ.freeDataAfterUpload(tex);
    const C = { tex: tex, bounds: new THREE.Vector4(mb.minX, mb.minZ, mb.maxX, mb.maxZ), ramp: RAMP, wet: null, pick: null };
    CBZ.citySeaFieldTexture = tex; CBZ.citySeaFieldBounds = C.bounds;
    // where water meets land, for what of the sea is drawn (world/water_spec.js waterSeaPick): squares of two texels, wet if
    // any texel in reach of the shader's own blend is
    const R = CBZ.renderer, gl2 = phone || !(R && R.isWebGPURenderer) && (R && R.capabilities ? !!R.capabilities.isWebGL2 : typeof WebGL2RenderingContext !== "undefined");
    if (o.pick && gl2 && CBZ.waterSeaPick) {
      const N = MS >> 1, cw = tx * 2, cd = tz * 2, wet = new Uint8Array(N * N), L = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let w = 0;
        for (let b = Math.max(0, j * 2 - 1); !w && b <= Math.min(MS - 1, j * 2 + 2); b++) for (let a = Math.max(0, i * 2 - 1); a <= Math.min(MS - 1, i * 2 + 2); a++) if (sgn[b * MS + a] < 15) { w = 1; break; }
        wet[j * N + i] = w;
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let edge = !i || !j || i === N - 1 || j === N - 1;
        if (!edge && wet[j * N + i]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (!wet[(j + b) * N + i + a]) edge = true;
        if (edge) L.push(mb.minX + (i + 0.5) * cw, mb.minZ + (j + 0.5) * cd);
      }
      C.wet = function (x, z) { const i = Math.floor((x - mb.minX) / cw), j = Math.floor((z - mb.minZ) / cd); return !(i >= 0 && j >= 0 && i < N && j < N) || wet[j * N + i] === 1; };
      C.pick = CBZ.waterSeaPick(Float32Array.from(L), Math.hypot(cw, cd) / 2, C.wet);
    }
    return C;
  };

  /* OPEN SAND: dunes and flats far from any sea. Wraps a Lambert's or a Phong's
     program (and any hook it already has). opts:
       sand            [r, g, b] linear; without it the material keeps its colour
       wind            [x, z] the way it blows
       ripple, tread, lumps   0..1
       weight, tone    GLSL: how much of the ground here is sand, 0..1, and how
                       light it lies, asked once the material's own colour is
                       in diffuseColor
     A face as steep as sand can lie is a slip face: no ripples, tongues of
     sand down it. */
  CBZ.sandSkin = function (mat, opts) {
    opts = opts || {};
    const S0 = opts.sand, W = opts.wind || [0.83, 0.55], wl = Math.hypot(W[0], W[1]) || 1, num = function (v, d) { return v == null ? d : v; };
    const own = CBZ.sandUniforms({
      uDsSand: { value: new THREE.Vector4(S0 ? S0[0] : 1, S0 ? S0[1] : 1, S0 ? S0[2] : 1, S0 ? 1 : 0) },
      uDsWind: { value: new THREE.Vector2(W[0] / wl, W[1] / wl) },
      uDsK: { value: new THREE.Vector4(num(opts.ripple, 0.7), num(opts.tread, 0.3), num(opts.lumps, 1), num(opts.spark, 1)) },
    });
    mat.userData.sandSkin = own;
    chain(mat, "cbzOpenSand1" + (opts.weight || "") + (opts.tone || ""), function (sh) {
      Object.assign(sh.uniforms, own);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vDsW;\nvarying vec3 vDsN;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n vDsW = (modelMatrix * vec4(transformed, 1.0)).xyz; vDsN = mat3(modelMatrix) * objectNormal;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vDsW;\nvarying vec3 vDsN;\nuniform vec4 uDsSand;\nuniform vec2 uDsWind;\nuniform vec4 uDsK;\n" + SAND_GLSL + "\n" + [
          "float dsK = 0.0, dsFp = 0.01; vec2 dsSl = vec2(0.0);",
          // tongues of loose sand down a fall line d: (how far out of the face, how that changes across it)
          "vec2 dsTongues(vec2 p, vec2 d, float n) {",
          "  float a = atan(d.y, d.x) * 2.5464791 + (n - 0.5) * 0.7, k = floor(a), f = smoothstep(0.35, 0.65, a - k); vec2 s = vec2(0.0);",
          "  for (int i = 0; i < 2; i++) {",
          "    float b = (k + float(i)) * 0.3926991; vec2 c = vec2(cos(b), sin(b)), q = vec2(dot(p, vec2(-c.y, c.x)) * 1.35, dot(p, c) * 0.13) + k * 3.7 + float(i) * 3.7;",
          "    float v = cbzSdN(q) * 0.7 + cbzSdN(q * vec2(2.7, 1.9) + 5.0) * 0.3, v2 = cbzSdN(q + vec2(0.12, 0.0)) * 0.7 + cbzSdN((q + vec2(0.12, 0.0)) * vec2(2.7, 1.9) + 5.0) * 0.3;",
          "    s += (i == 0 ? 1.0 - f : f) * vec2(v - 0.5, (v2 - v) / 0.12);",
          "  }",
          "  return s;",
          "}",
          "vec3 dsN3(vec2 p) { float a = cbzSdN(p), b = cbzSdN(p + vec2(0.15, 0.0)), c = cbzSdN(p + vec2(0.0, 0.15)); return vec3(a - 0.5, (vec2(b, c) - a) / 0.15); }",
        ].join("\n"))
        .replace("#include <alphamap_fragment>", [
          "{",
          "  dsK = " + (opts.weight ? "clamp(" + opts.weight + ", 0.0, 1.0)" : "1.0") + ";",
          "  vec2 p = vDsW.xz; dsFp = max(max(length(dFdx(vDsW)), length(dFdy(vDsW))), 0.0005);",
          "  if (dsK > 0.002) {",
          "    vec3 N = normalize(vDsN); vec2 g = -N.xz / max(N.y, 0.2); float st = length(g), lee = smoothstep(0.46, 0.58, st);",
          "    vec3 mul; cbzSand(p, dsFp, uDsK.x * (1.0 - lee), uDsK.y * (1.0 - lee), uDsWind - g * 0.55, mul, dsSl);",
          // the wind's own unevenness: soft lumps a stride and a room across, drawn out across the wind
          "    vec2 w = uDsWind, q = vec2(dot(p, w), dot(p, vec2(-w.y, w.x)) * 0.45); float k1 = 1.0 - smoothstep(0.35, 1.1, dsFp), k2 = 1.0 - smoothstep(1.4, 4.5, dsFp);",
          "    vec3 l1 = k1 > 0.0 ? dsN3(q * 0.37 + 3.0) : vec3(0.0), l2 = k2 > 0.0 ? dsN3(q * 0.085 + 9.0) : vec3(0.0);",
          "    vec2 ls = l1.yz * vec2(1.0, 0.45) * (0.37 * 0.16 * k1) + l2.yz * vec2(1.0, 0.45) * (0.085 * 0.5 * k2);",
          "    dsSl += (w * ls.x + vec2(-w.y, w.x) * ls.y) * uDsK.z * (1.0 - 0.7 * lee);",
          "    if (lee > 0.0) {",
          "      vec2 d = g / st, tg = dsTongues(p, d, cbzSdN(p * 0.21)); float kt = lee * (1.0 - smoothstep(0.12, 0.8, dsFp));",
          "      dsSl += vec2(-d.y, d.x) * (tg.y * 0.10 * kt); mul *= 1.0 + tg.x * 0.10 * lee * (1.0 - smoothstep(0.5, 2.5, dsFp));",
          "    }",
          "    vec3 c = mix(diffuseColor.rgb, uDsSand.rgb, uDsSand.a)" + (opts.tone ? " * (" + opts.tone + ")" : "") + ";",
          // coarse dark grains gather where the wind drops them, pale fine ones on the backs
          "    c *= mix(vec3(0.975, 0.964, 0.952), vec3(1.020, 1.023, 1.028), smoothstep(0.25, 0.75, cbzSdN(p * 0.021) * 0.6 + cbzSdN(p * 0.006 + 4.0) * 0.4));",
          "    diffuseColor.rgb = mix(diffuseColor.rgb, c * mul, dsK); dsSl *= dsK;",
          "  }",
          "}",
          "#include <alphamap_fragment>",
        ].join("\n"))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n  normal = normalize(normal + (viewMatrix * vec4(-dsSl.x, 0.0, -dsSl.y, 0.0)).xyz);")
        .replace("#include <tonemapping_fragment>", [
          "#if NUM_DIR_LIGHTS > 0",
          // here and there a grain's own face throws the sun back
          "if (dsK > 0.5 && dsFp < 0.03) {",
          "  float c = exp2(floor(log2(max(dsFp, 0.0015)))); vec2 q = floor(vDsW.xz / c); float h = cbzSdH(q + 11.0);",
          "  if (h > 0.990) {",
          "    vec3 m = normalize(vec3(cbzSdH(q + 3.3) - 0.5, 0.55, cbzSdH(q + 7.9) - 0.5)), H = normalize((vec4(directionalLights[0].direction + normalize(vViewPosition), 0.0) * viewMatrix).xyz);",
          "    gl_FragColor.rgb += directionalLights[0].color * smoothstep(0.985, 0.999, dot(m, H)) * uDsK.w * dsK * 0.28 * (1.0 - smoothstep(0.004, 0.03, dsFp));",
          "  }",
          "}",
          "#endif",
          "#include <tonemapping_fragment>",
        ].join("\n"));
    });
    return mat;
  };

  /* THE SWASH, on the ground. s: metres up the beach from the still waterline
     (from the ground's own height: water runs further up a low place). Of the
     last four waves, where is the sheet each of them sent, and what have they
     left? Returns (water standing on it, wet and shining, foam, damp). */
  const SWASH_GLSL = [
    "vec4 cbzSwash(vec2 p, vec4 F, float ex, float s, float t, float fp, out float flow) {",
    "  vec2 Pi = p - F.yz * F.x;",
    "  float th = cbzSfTheta(0.0, cbzSfLag(Pi), t), n0 = floor(th), a0 = (th - n0) * " + gn(T) + ", gb = 9.81 * uShoreW.w;",
    // cusps stand in the beach: the water runs up their bays and stops short on their horns
    "  float run = uShoreW.y * uShoreW.z * mix(uShoreL.z, 1.0, min(1.0, ex * 1.2)) * (0.72 + 0.56 * cbzSdN(Pi * 0.088));",
    "  float film = 0.0, wet = 0.0, foam = 0.0; flow = 0.0;",
    "  float g1 = cbzSdN(p * 1.9 + 4.0);",
    "  for (int i = 0; i < 4; i++) {",
    "    float n = n0 - float(i), a = a0 + float(i) * " + gn(T) + ", hn = fract(n * 0.61803) * 47.0;",
    // each sheet's edge is a row of tongues, round above and notched between
    "    float b1 = abs(cbzSdN(Pi * 0.42 + hn) * 2.0 - 1.0), b2 = abs(cbzSdN(p * 1.3 - hn) * 2.0 - 1.0);",
    "    float Xm = run * cbzSfAmp(n, Pi) * (0.80 + 0.50 * b1) + 0.42 * (b2 - 0.4);",
    "    Xm = max(Xm, 0.05);",
    "    float tt = sqrt(2.0 * Xm / gb), k = a / tt, dn = max(0.0, k - 1.0) / 1.35;",
    "    float X = k < 1.0 ? Xm * k * (2.0 - k) : Xm * (1.0 - dn * dn);",
    "    float in_ = X - s;",
    "    if (in_ > 0.0) {",
    "      float going = 1.0 - smoothstep(0.9, 1.25, k);",
    // the sheet thins as it stops and drains into the sand from the top down
    "      float th1 = smoothstep(0.0, 0.10 + 0.5 * dn, in_) * (1.0 - smoothstep(0.55, 1.0, dn + 0.35 * s / Xm));",
    "      film = max(film, th1);",
    "      float edge = smoothstep(0.0, 0.03 + fp, in_) * (1.0 - smoothstep(0.07 + 0.22 * g1, 0.30 + 0.45 * g1 + fp, in_));",
    "      float lace = 0.62 * exp(-in_ / 1.6) + 0.20;",
    "      foam = max(foam, max(edge * mix(0.55, 1.0, going), lace * mix(exp(-dn * 2.2) * 0.75, 1.0, going)) * (1.0 - smoothstep(0.7, 1.1, dn)));",
    "      if (i == 0) flow = k < 1.0 ? 1.0 - k : -min(1.0, dn);",
    "      wet = 1.0;",
    "    } else if (s < Xm) {",
    "      float left = a - tt * (1.0 + 1.35 * sqrt(max(0.0, 1.0 - max(s, 0.0) / Xm)));",
    "      if (left > 0.0) {",
    "        wet = max(wet, exp(-left / 7.0));",
    // the line of froth a sheet lays down where it stopped, bursting
    "        float up = Xm - s; foam = max(foam, 0.55 * (1.0 - smoothstep(0.04, 0.16 + 0.1 * g1, up)) * exp(-left / 3.0));",
    "      }",
    "    }",
    "  }",
    "  float damp = 1.0 - smoothstep(run * 1.05, run * 1.9 + 0.8, s + (cbzSdN(p * 0.33) - 0.5) * 2.2 + (g1 - 0.5) * 0.7);",
    "  return vec4(film, max(wet, 1.0 - smoothstep(-0.3, 0.5, s)), foam, damp);",
    "}",
  ].join("\n");

  /* A GROUND MATERIAL THAT KNOWS THE SEA. Wraps a Lambert's program (and any
     hook it already has). opts:
       tread, ripple  0..1
       wrack          0..1 the weed and shells along the highest reach
       bed            the colour multiplier under water (default 1)
       sand, grass    [r, g, b] linear: the vertex colours run from one to the
                      other, and here they fray into each other, grain and tuft
       strip          the coast strip's own: the ground is laid by the field
       coast          [a, b] metres inland: from a to b the shore gives way to
                      whatever else the ground wears (shK is what is left of it) */
  CBZ.shoreGround = function (mat, opts) {
    opts = opts || {};
    const mixed = !!opts.grass, strip = !!opts.strip, co = opts.coast, S0 = opts.sand || [0.4, 0.33, 0.23], G0 = opts.grass || [0, 0, 0];
    const own = CBZ.sandUniforms({
      uShSand: { value: new THREE.Vector3(S0[0], S0[1], S0[2]) }, uShGrass: { value: new THREE.Vector4(G0[0], G0[1], G0[2], opts.grass ? 1 : 0) },
      uWrack: { value: CBZ.shoreWrack() },
      uSandK: { value: new THREE.Vector4(opts.ripple == null ? 0.7 : opts.ripple, opts.tread == null ? 0.8 : opts.tread, opts.wrack == null ? 1 : opts.wrack, opts.bed == null ? 1 : opts.bed) },
    });
    chain(mat, "cbzShore5" + (mixed ? "m" : "") + (strip ? "s" : "") + (co ? co.join() : ""), function (sh) {
      Object.assign(sh.uniforms, CBZ.waterLightUniforms(), U, own);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vShW;" + (strip ? "\nattribute vec3 iTile;\n" + CBZ.shoreGLSL() + "\nvec3 shT;\nuniform float uShoreY;" : ""))
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 shP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n shP = instanceMatrix * shP;\n#endif\n vShW = (modelMatrix * shP).xyz; }");
      if (strip) sh.vertexShader = sh.vertexShader
        .replace("#include <beginnormal_vertex>", [
          "vec3 objectNormal;",
          "{ vec2 w = iTile.xy + position.xz * iTile.z; vec4 F = cbzShoreAt(w); vec2 y = cbzBeachY(F.x, cbzShE0);",
          "  float c = mix(" + gn(IN0) + ", " + gn(IN1) + ", cbzBeachK(cbzShE0));",
          // past its inland edge it goes to ground under the country
          "  shT = vec3(w.x, uShoreY + y.x - 0.5 * smoothstep(c + 0.5, c + 5.0, -F.x) - 0.35 * position.y, w.y);",
          "  objectNormal = normalize(vec3(y.y * F.y, 1.0, y.y * F.z)); }",
        ].join("\n"))
        .replace("#include <begin_vertex>", "vec3 transformed = shT;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + (mixed ? "#define SH_MIXED\n" : "") + (strip ? "#define SH_STRIP\n" : "") +
          "varying vec3 vShW;\nuniform float uShoreT;\nuniform float uShoreY;\nuniform float uShoreMark;\nuniform vec4 uSandK;\nuniform vec3 uShSand;\nuniform vec4 uShGrass;\nuniform sampler2D uWrack;\n" +
          CBZ.waterShadeBaseGLSL() + "\n" + CBZ.shoreGLSL() + "\n" + SAND_GLSL + "\n" + SWASH_GLSL + "\n" +
          "float shK = 0.0, shFilm = 0.0, shWet = 0.0, shFoam = 0.0, shFp = 0.01, shUp = 0.0; vec2 shSl = vec2(0.0);")
        .replace("#include <alphamap_fragment>", [
          "{",
          "  vec4 F = cbzShoreAt(vShW.xz); float ex = cbzShEx;",
          "  shUp = (vShW.y - uShoreY) / uShoreW.w;",
          co ? "  shK = F.x < 900.0 ? 1.0 - smoothstep(" + gn(co[0]) + ", " + gn(co[1]) + ", -F.x) : 0.0; diffuseColor.rgb = mix(diffuseColor.rgb, uShSand, shK);\n  if (shK > 0.002) {" : "  shK = 1.0; {",
          "#ifdef SH_STRIP",
          "  float bk = cbzBeachK(cbzShE0);",
          "  if (F.x > 900.0 || F.x < -mix(" + gn(IN0 + 4.5) + ", " + gn(IN1 + 5) + ", bk)) discard;",
          "  shUp = mix(shUp, -F.x, bk); float gy = uShoreY + cbzBeachY(F.x, cbzShE0).x;",      // (not its own height: the skirts hang below it)
          "#else",
          "  float gy = vShW.y;",
          "#endif",
          "  vec3 shE = cameraPosition - vShW; float shD = length(shE);",
          "  shFp = max(shD * uPixAng / max(shE.y / shD, 0.08), 0.0005);",
          "#ifdef SH_STRIP",
          // where no waves come there is no sand: mud and small stones
          "  if (bk < 1.0) { float pb = cbzSdN(vShW.xz * 7.0) * 0.6 + cbzSdN(vShW.xz * 2.3) * 0.4; diffuseColor.rgb = mix(mix(vec3(0.115, 0.094, 0.064), vec3(0.215, 0.200, 0.172), smoothstep(0.45, 0.75, pb)), uShSand, bk); }",
          "  else diffuseColor.rgb = uShSand;",
          "#endif",
          "#ifdef SH_MIXED",
          "  float gr = diffuseColor.g / max(diffuseColor.r, 1e-4);",
          "  if (shUp > 1.0) {",
          "    float g0 = uShSand.g / uShSand.r, w = clamp((gr - g0) / (uShGrass.g / uShGrass.r - g0), 0.0, 1.0);",
          "    float n = cbzFray(vShW.xz), aw = 0.05 + min(0.4, shFp);",
          "    shK = 1.0 - smoothstep(n - aw, n + aw, w * 1.5 - 0.25);",
          "    vec3 gc = uShGrass.rgb * (0.62 + 0.76 * mix(0.5, cbzSdN(vShW.xz * vec2(31.0, 27.0)), 1.0 - smoothstep(0.01, 0.05, shFp)));",
          "    diffuseColor.rgb = mix(gc, uShSand * (0.95 + 0.10 * cbzSdN(vShW.xz * 0.07)), shK);",
          "  }",
          "#endif",
          "  float damp = 1.0 - smoothstep(1.0, 4.0, shUp); shWet = 1.0 - smoothstep(-0.3, 0.5, shUp);",
          "  if (F.x < 900.0 && shUp > -2.5 && shUp < uShoreW.y * 3.2) {",
          "    float flow; vec4 sw = cbzSwash(vShW.xz, F, ex, shUp, uShoreT, shFp, flow);",
          "    shFilm = sw.x; shWet = sw.y; shFoam = sw.z; damp = sw.w;",
          "  }",
          // what a flood stood on, or a drawdown laid bare
          "  float mk = 1.0 - smoothstep(-0.25, 0.0, gy - uShoreMark); shWet = max(shWet, mk); damp = max(damp, mk);",
          "  float under = smoothstep(0.0, -1.5, shUp), soak = max(damp * 0.72, shWet);",
          "  vec3 mul; cbzSand(vShW.xz, shFp, uSandK.x * mix(0.20 * (1.0 - 0.85 * shWet), 0.5, under), uSandK.y * (1.0 - damp), normalize(F.yz + vec2(0.35, 0.1)), mul, shSl);",
          "  mul = mix(mul, vec3(1.0) + (mul - 1.0) * 0.45, soak);",
          "  shSl *= mix(1.0, 0.16, shWet * (1.0 - under)) * shK;",
          // water in the pores: darker and a little redder, and the grain goes quiet
          "  vec3 wetC = vec3(0.47, 0.44, 0.41);",
          "  mul *= mix(vec3(1.0), mix(wetC, vec3(uSandK.w), under), soak);",
          // the wrack: what the highest sheets carried up and could not take back
          "#ifdef SH_STRIP",
          "  float wrack = uSandK.z * bk;",
          "#else",
          "  float wrack = uSandK.z;",
          "#endif",
          "  if (wrack > 0.0 && F.x < 900.0) {",
          "    float hi = uShoreW.y * mix(uShoreL.z, 1.0, min(1.0, ex * 1.2)) * (0.72 + 0.56 * cbzSdN((vShW.xz - F.yz * F.x) * 0.088)) * 1.42 + (cbzSdN(vShW.xz * 0.35 + 9.0) - 0.5) * 1.6;",
          "    float b = abs(shUp - hi), w1 = (1.0 - smoothstep(0.15, 0.62, b)), w2 = (1.0 - smoothstep(0.1, 0.8, abs(shUp - hi - 2.6 - cbzSdN(vShW.xz * 0.12) * 2.0))) * 0.45;",
          "    float w = max(w1, w2) * wrack;",
          "    if (w > 0.0) {",
          // strands lie in heaps with bare sand between
          "      vec2 wp = vShW.xz; w *= smoothstep(0.18, 0.72, cbzSdN(wp * 0.55 + 5.0) * 0.55 + cbzSdN(wp * 2.6) * 0.45);",
          "      vec4 k = texture2D(uWrack, wp / 2.2 + vec2(cbzSdN(wp * 0.4), cbzSdN(wp * 0.4 + 9.0)) * 0.16);",
          "      float aw = 0.05 + min(0.45, shFp * 7.0), on = smoothstep(0.0, 0.12, w) * shK, weed = (1.0 - smoothstep(w - aw, w + aw, k.r)) * on;",
          "      float shd = (1.0 - smoothstep(w - aw, w + aw, k.a)) * on;",
          "      vec3 wc = k.g > 0.88 ? vec3(0.62, 0.56, 0.48) : mix(mix(vec3(0.030, 0.023, 0.013), vec3(0.085, 0.058, 0.028), min(1.0, k.g * 2.0)), vec3(0.24, 0.175, 0.095), clamp(k.g * 2.0 - 1.0, 0.0, 1.0));",
          "      diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), mul, shK) * (1.0 - 0.42 * shd), wc * (0.62 + 0.75 * k.b), weed);",
          "      shSl *= 1.0 - weed;",
          "      mul = vec3(1.0);",
          "    }",
          "  }",
          "  diffuseColor.rgb *= mix(vec3(1.0), mul, shK);",
          "}}",
          "#include <alphamap_fragment>",
        ].join("\n"))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n  normal = normalize(normal + (viewMatrix * vec4(-shSl.x, 0.0, -shSl.y, 0.0)).xyz * (1.0 - 0.9 * shFilm));")
        .replace("#include <tonemapping_fragment>", [
          "if (shK > 0.02 && shUp > -2.5) {",
          "  vec3 V = normalize(cameraPosition - vShW), Ng = normalize((vec4(normal, 0.0) * viewMatrix).xyz);",
          "  vec3 lit = gl_FragColor.rgb / max(diffuseColor.rgb, vec3(0.02));",            // the light that lies here, shadows and all
          "  float over = smoothstep(-2.5, -0.6, shUp);",
          // a film a finger deep is a mirror over dark sand; sand just left by it still shines
          "  vec2 rp = shFilm > 0.01 ? (vec2(cbzSNoise(vShW.xz * 5.0 + uShoreT * 0.9), cbzSNoise(vShW.zx * 5.0 - uShoreT * 0.8)) - 0.5) * 0.10 * (1.0 - smoothstep(0.03, 0.15, shFp)) : vec2(0.0);",
          "  vec3 N = normalize(mix(Ng, vec3(rp.x, 1.0, rp.y), max(shFilm, 0.55 * shWet)));",
          "  float gloss = max(shFilm, shWet * 0.62) * shK * over;",
          "  float F0 = cbzSchlick(max(dot(N, V), 0.0)), m = mix(0.22, 0.05, shFilm);",
          "  vec3 H = normalize(uGlintDir + V);",
          "  float sp = cbzGGX(max(dot(N, H), 0.0), m * m) * cbzSchlick(max(dot(V, H), 0.05)) * max(dot(N, uGlintDir), 0.0) / 0.35;",
          "  gl_FragColor.rgb = mix(gl_FragColor.rgb, cbzSky(reflect(-V, N), m), F0 * gloss);",
          "  gl_FragColor.rgb += uGlintRad * min(sp, 6.0) * gloss * 0.35;",
          "  if (shFoam > 0.01) { vec4 fo = cbzFoamLook(vShW.xz * 1.6, shFoam, Ng, shFp, uShoreT); fo.rgb /= max(uKeyRad * max(dot(Ng, uKeyDir), 0.0) + uSkyAmb * (0.55 + 0.45 * Ng.y), vec3(0.02)); gl_FragColor.rgb = mix(gl_FragColor.rgb, lit * min(fo.rgb, vec3(1.0)), fo.a * shK * over); }",
          "}",
          "#include <tonemapping_fragment>",
        ].join("\n"));
    });
    return mat;
  };
  // hook a material's program after whatever hooks it has, and name the result
  function chain(mat, key, fn) {
    const prev = mat.onBeforeCompile, had = Object.prototype.hasOwnProperty.call(mat, "customProgramCacheKey"), prevKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, r) {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(this, sh, r);
      fn(sh);
    };
    mat.customProgramCacheKey = function () { return key + "|" + (had ? prevKey.call(mat) : prev ? String(prev).length : ""); };
    mat.needsUpdate = true;
  }

  /* STONE AND TIMBER THAT STAND IN THE SEA. The sea leaves its marks at its own
     level on whatever it is: under it a dark slime, at it a belt of weed, over
     that barnacles and a wet margin that shines. opts: { stone: 1 } gives plain
     blocks the grain and the cracks of rock as well. */
  CBZ.shoreTide = function (mat, opts) {
    const stone = !!(opts && opts.stone);
    chain(mat, "cbzTide1" + (stone ? "s" : ""), function (sh) {
      const L = CBZ.waterLightUniforms();
      Object.assign(sh.uniforms, { uShoreY: U.uShoreY, uKeyDir: L.uKeyDir, uKeyRad: L.uKeyRad, uPixAng: L.uPixAng });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTdW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 q = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n q = instanceMatrix * q;\n#endif\n vTdW = (modelMatrix * q).xyz; }");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTdW;\nuniform float uShoreY;\nuniform float uPixAng;\nuniform vec3 uKeyDir;\nuniform vec3 uKeyRad;\nfloat tdWet = 0.0, tdH = 0.0;\n" +
          "float tdHash(vec2 p) { p = mod(p, 289.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n" +
          "float tdN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tdHash(i), tdHash(i + vec2(1.0, 0.0)), f.x), mix(tdHash(i + vec2(0.0, 1.0)), tdHash(i + vec2(1.0, 1.0)), f.x), f.y); }")
        .replace("#include <alphamap_fragment>", [
          "{",
          "  vec2 a = vTdW.xz + vTdW.y * vec2(0.83, -0.61); float fp = length(cameraPosition - vTdW) * uPixAng;",
          "  float near = 1.0 - smoothstep(0.01, 0.06, fp), up = vTdW.y - uShoreY;",
          "  float n1 = tdN(a * 1.1), n2 = tdN(a * 4.3 + 3.0), n3 = mix(0.5, tdN(a * 17.0), 1.0 - smoothstep(0.02, 0.10, fp)), n4 = mix(0.5, tdN(a * 71.0), near);",
          stone ? "  diffuseColor.rgb *= 0.70 + 0.34 * n1 + 0.26 * n2 + 0.22 * (n3 - 0.5) + 0.24 * (n4 - 0.5);" : "",
          stone ? "  { float v = abs(tdN(a * 1.9 + 7.0) - 0.5), c = 1.0 - smoothstep(0.0, 0.035 + fp, v); diffuseColor.rgb *= 1.0 - 0.45 * c * smoothstep(0.45, 0.6, n1); tdH = n2 * 0.05 + n3 * 0.012 - c * 0.02; }" : "",
          "  if (up < 1.3) {",
          "    float u = up + (n1 - 0.5) * 0.30 + (n3 - 0.5) * 0.10;",
          "    tdWet = 1.0 - smoothstep(0.30, 0.72, u);",
          "    float weed = smoothstep(-0.9, -0.15, u) * (1.0 - smoothstep(0.10, 0.34, u)) * smoothstep(0.22, 0.55, n2 * 0.6 + n1 * 0.4), slime = 1.0 - smoothstep(-0.7, 0.05, u);",
          "    float barn = smoothstep(0.58, 0.72, n3 * 0.7 + n4 * 0.3) * smoothstep(0.16, 0.30, u) * (1.0 - smoothstep(0.42, 0.62, u));",
          "    diffuseColor.rgb *= mix(1.0, 0.46, tdWet);",
          "    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.35), barn * 0.6);",
          "    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.040, 0.046, 0.026) * (0.7 + 0.7 * n3), slime * 0.85);",
          "    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.030, 0.042, 0.012), vec3(0.085, 0.080, 0.022), n4), weed * 0.92);",
          "  }",
          "}",
          "#include <alphamap_fragment>",
        ].join("\n"))
        .replace("#include <tonemapping_fragment>", "if (tdWet > 0.01) { vec3 V = normalize(cameraPosition - vTdW), N = normalize((vec4(normal, 0.0) * viewMatrix).xyz); gl_FragColor.rgb += uKeyRad * pow(max(dot(N, normalize(uKeyDir + V)), 0.0), 48.0) * 0.30 * tdWet; }\n#include <tonemapping_fragment>");
      if (stone) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>", [
        "#include <normal_fragment_maps>",
        "{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;",
        "  vec3 g = sign(det) * (dFdx(tdH) * r1 + dFdy(tdH) * r2); normal = normalize(abs(det) * normal - g); }",
      ].join("\n"));
    });
    return mat;
  };
  /* Where stones and walls stand in the water: the surf breaks white on them.
     Two-metre squares, filled in by whoever lays the stones. */
  const stones = new Set(), stoneAt = function (x, z) { return Math.floor(x / 2) * 100003 + Math.floor(z / 2); };
  CBZ.shoreStone = function (x, z) { stones.add(stoneAt(x, z)); };
  CBZ.shoreStoneAt = function (x, z) { return stones.has(stoneAt(x, z)); };

  /* THE COAST STRIP. A country's ground is cells tens of metres wide: along the
     sea it lays none of the shore itself, and near the eye this does. Squares
     of sand set out along the waterline (two metres a cell by the eye, eight
     half a kilometre off), one draw, whose height is the field's own
     (cbzBeachY). o: { parent, field, sand, ready(material) }. */
  const strips = { uStripB: { value: new THREE.Vector4(0, 0, 0, 0) } };    // the box it covers: the country gives way there
  CBZ.shoreStrip = function (o) {
    const f = o.field, C = CBZ.deviceClass === "phone" ? 8 : 16, MAX = 160, n = C + 1, P = [], I = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      P.push(i / C, 0, j / C);
      if (i < C && j < C) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    }
    // a skirt hangs a finger under each edge, for the seams between sizes
    for (let e = 0; e < 4; e++) for (let i = 0; i < n; i++) {
      const u = i / C, x = e === 0 ? u : e === 1 ? 1 : e === 2 ? 1 - u : 0, z = e === 0 ? 0 : e === 1 ? u : e === 2 ? 1 : 1 - u, a = P.length / 3;
      P.push(x, 0.02, z, x, 1, z);
      if (i < C) I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.InstancedBufferGeometry(), T = new Float32Array(MAX * 3), it = new THREE.InstancedBufferAttribute(T, 3);
    it.setUsage(THREE.DynamicDrawUsage); it._cbzKeep = true;       // (written again as the eye moves)
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("iTile", it);
    g.setIndex(I);
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    let mat = CBZ.shoreGround(new THREE.MeshLambertMaterial({ color: 0xffffff }), { strip: true, sand: o.sand, tread: 0.45, ripple: 0.8 });
    mat.name = "shore-strip";
    if (o.ready) mat = o.ready(mat) || mat;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "shore-strip";
    if (CBZ.waterCausticsApply) CBZ.waterCausticsApply(mesh);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = -9;
    mesh.matrixAutoUpdate = false; mesh.raycast = function () {};
    mesh.userData.terrain = mesh.userData.dynamic = true;
    o.parent.add(mesh);
    let k = 0, sx = NaN, sz = NaN, ver = -1, ex = 0, ez = 0;
    function put(x0, z0, s) {
      const dx = Math.max(x0 - ex, 0, ex - x0 - s), dz = Math.max(z0 - ez, 0, ez - z0 - s), d2 = dx * dx + dz * dz;
      if (s === 128 && d2 < 110 * 110 || s === 64 && d2 < 40 * 40) { const h = s / 2; put(x0, z0, h); put(x0 + h, z0, h); put(x0, z0 + h, h); put(x0 + h, z0 + h, h); return; }
      const F = shoreAt(x0 + s / 2, z0 + s / 2, _s), r = s * 0.82;
      if (F.d > 900 || F.d < -r - IN1 - 6 || F.d > r + 120 || k >= MAX) return;
      T[k * 3] = x0; T[k * 3 + 1] = z0; T[k * 3 + 2] = s; k++;
    }
    f.strip = {
      mesh: mesh,
      tick: function (x, z) {
        const gx = Math.floor(x / 32), gz = Math.floor(z / 32);
        if (gx === sx && gz === sz && ver === f.version) return;
        sx = gx; sz = gz; ver = f.version; k = 0; ex = gx * 32 + 16; ez = gz * 32 + 16;
        const bx = Math.floor(ex / 128), bz = Math.floor(ez / 128), R = 4;
        if (f.levels[0].on) for (let r = 0; r <= R; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r) put((bx + i) * 128, (bz + j) * 128, 128);
        const b = strips.uStripB.value;
        if (k) b.set((bx - R) * 128, (bz - R) * 128, (bx + R + 1) * 128, (bz + R + 1) * 128); else b.set(0, 0, 0, 0);
        g.instanceCount = k; mesh.visible = k > 0; it.needsUpdate = true;
      },
      tiles: function () { return k; },
    };
    return f.strip;
  };

  /* THE COUNTRY BEHIND IT. A plate whose cells are tens of metres wide carries
     its own level out past the coast, and the pixel cuts it on the waterline:
     where the strip begins, or, where there is none, at the water itself. The
     back of the beach is painted here too, sand fraying into grass.
     opts: { sand }. */
  const FAR = {
    uSeaLandMask: { get value() { return CBZ.citySeaFieldTexture || null; }, set value(v) {} },
    uSeaLandBounds: { get value() { return CBZ.citySeaFieldBounds || NOB; }, set value(v) {} },
    uSeaRamp: { get value() { return CBZ.citySeaFieldTexture ? CBZ.citySeaRamp || 9 : 0; }, set value(v) {} },
  };
  const NOB = new THREE.Vector4(0, 0, 1, 1);
  CBZ.shoreLand = function (mat, opts) {
    const S0 = (opts && opts.sand) || [0.4, 0.33, 0.23], own = CBZ.sandUniforms({ uShSand: { value: new THREE.Vector3(S0[0], S0[1], S0[2]) } });
    chain(mat, "cbzCoast2", function (sh) {
      Object.assign(sh.uniforms, U, strips, FAR, own, { uPixAng: CBZ.waterLightUniforms().uPixAng });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vShW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n vShW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vShW;\nuniform float uPixAng;\nuniform vec4 uStripB;\nuniform vec3 uShSand;\nuniform sampler2D uSeaLandMask;\nuniform vec4 uSeaLandBounds;\nuniform float uSeaRamp;\n" +
          CBZ.shoreGLSL() + "\n" + SAND_GLSL + "\nvec2 shSl = vec2(0.0);")
        .replace("#include <alphamap_fragment>", [
          "{",
          "  vec2 p = vShW.xz; vec4 F = cbzShoreAt(p); float e0 = cbzShE0;",
          "  if (F.x > 900.0) {",
          "    vec2 uv = (p - uSeaLandBounds.xy) / max(vec2(1.0), uSeaLandBounds.zw - uSeaLandBounds.xy);",
          "    vec4 t = uSeaRamp > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))) ? textureLod(uSeaLandMask, uv, 0.0) : vec4(1.0, 0.0, 0.0, 0.0);",
          "    F.x = (0.5 - t.r) * uSeaRamp - 1.5; e0 = clamp((t.a - 0.25) / 0.75, 0.0, 1.0);",
          "  }",
          "  float bk = cbzBeachK(e0);",
          "  bool lain = all(greaterThan(p, uStripB.xy)) && all(lessThan(p, uStripB.zw));",
          "  if (F.x > (lain ? -mix(" + gn(IN0) + ", " + gn(IN1) + ", bk) : 1.5)) discard;",
          "  if (bk > 0.0 && F.x > -34.0) {",
          "    vec3 E = cameraPosition - vShW; float D = length(E), fp = max(D * uPixAng / max(E.y / D, 0.08), 0.0005);",
          "    float n = cbzFray(p), aw = 0.05 + min(0.4, fp), w = (-F.x - " + gn(IN1 + 0.5) + ") / 12.0 + (cbzSdN(p * 0.045) - 0.5) * 0.7 * smoothstep(" + gn(IN1) + ", " + gn(IN1 + 6) + ", -F.x);",
          "    float k = bk * (1.0 - smoothstep(n - aw, n + aw, w * 1.4 - 0.2));",
          "    vec3 mul; cbzSand(p, fp, 0.16, 0.45, normalize(F.yz + vec2(0.35, 0.1)), mul, shSl);",
          "    diffuseColor.rgb = mix(diffuseColor.rgb, uShSand * mul, k); shSl *= k;",
          "  }",
          "}",
          "#include <alphamap_fragment>",
        ].join("\n"))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n  normal = normalize(normal + (viewMatrix * vec4(-shSl.x, 0.0, -shSl.y, 0.0)).xyz);");
    });
    return mat;
  };

  /* ============================================================
     THE DRIVER
     ============================================================ */
  // once a frame, from the sea's own driver (water_spec.js)
  let _mt = 0;
  CBZ.shoreDrive = function (t, seaY, surge, live) {
    const dt = t - _mt; _mt = t;
    U.uShoreT.value = t;
    // (it dries off the land in about fifty seconds a metre)
    const m = U.uShoreMark, far = Math.abs(m.value - seaY) > 60;
    if (far) m.value = seaY;
    else if (dt > 0 && dt < 1) m.value = Math.max(m.value - dt * 0.02, seaY);
    if (cur) U.uShoreY.value = seaY;
    U.uShoreW.value.z = CFG.WATER_SURF === false ? 0 : live * (1 - smooth(0.25, 1.1, Math.abs(surge)));
  };
})();

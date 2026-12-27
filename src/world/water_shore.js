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
     CBZ.shoreAt(x, z, out)       {d, nx, nz, ex, ob}
     CBZ.shoreSurfAt(x, z, t, sp, out)   the surf's height, slope, white water
     CBZ.shoreSwashAt(x, z, t, out)      the sheet on the sand: {reach, film, v}
     CBZ.shoreGLSL()              the field and the surf, for a sea's program
     CBZ.shoreGround(mat, opts)   the swash and the sand on a ground material
     CBZ.sandGLSL(), sandUniforms(u)     the sand alone, for a desert's own program
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.WATER_SURF == null) CFG.WATER_SURF = true;

  const G = 9.81, TAU = Math.PI * 2;
  const T = 6;                    // s between waves; 3600 / T waves an hour
  const NW = 3600 / T;
  const BETA = 0.045, H0 = 0.24;  // the bottom the waves feel: slope, depth at the waterline
  const SB = BETA * G, SH = H0 * G, RSH = Math.sqrt(SH), K2 = 2 / SB;
  const CDEEP = 9;                // m/s, the swell's own speed off the shelf
  const D0 = 32, D1 = 95;         // the train grows out of the swell between these distances
  const GAMMA = 0.85;             // a wave breaks this tall over the depth
  const SWX = 0.6, SWZ = 0.8;     // where the swell is going (water_spec.js SWELL_DIR)

  function gn(v) { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + ".0"; }
  function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  const fract = function (v) { return v - Math.floor(v); };

  /* ============================================================
     THE FIELD
     ============================================================ */
  const U = {
    uShoreTex: { value: null },
    uShoreB: { value: new THREE.Vector4(0, 0, 1, 0) },            // x0, z0, 1 / size, on
    uShoreW: { value: new THREE.Vector4(1.05, 4.2, 1, 0.08) },    // breaker (m), run-up (m), live, beach slope
    uShoreT: { value: 0 },
    uShoreY: { value: 0 },                                        // the sea's level, for the ground
    uShoreMark: { value: -1e4 },                                  // the highest the sea has stood lately: below it the ground is still wet
  };
  CBZ.shoreUniforms = function () { return U; };
  let cur = null;                                                 // the field in force
  CBZ.shoreCurrent = function () { return cur; };
  CBZ.shoreUse = function (f) {
    cur = f && f.tex ? f : null;
    U.uShoreTex.value = cur ? cur.tex : null;
    if (cur) {
      U.uShoreB.value.set(cur.x0, cur.z0, 1 / cur.size, 1);
      U.uShoreW.value.x = cur.breaker; U.uShoreW.value.y = cur.runup; U.uShoreW.value.w = cur.slope;
      U.uShoreY.value = cur.seaY;
    } else U.uShoreB.value.w = 0;
  };

  /* A field from heights. o: { N, cx, cz, half, seaY, height(x, z) the beach
     and the bed with nothing built on them, solid(x, z) true where a quay, a
     breakwater or a rock stands in the water, open 0..1 the least openness,
     breaker, runup, slope }. Yields between rows: the caller has a budget. */
  CBZ.shoreField = function* (o) {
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
    for (let q = 0; q < n2; q++) d[q] += (a[q] - d[q]) * smooth(5, 24, Math.abs(d[q]));
    const ex = yield* openness(N, tx, h, sol, o);
    const pix = new Float32Array(n2 * 4), half = new Uint16Array(n2 * 4), H = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const q = j * N + i, k = q * 4;
        const gx = d[j * N + Math.min(N - 1, i + 1)] - d[j * N + Math.max(0, i - 1)], gz = d[Math.min(N - 1, j + 1) * N + i] - d[Math.max(0, j - 1) * N + i];
        const gl = Math.hypot(gx, gz), w = (0.25 + 0.75 * ex(i, j)) * Math.min(1, gl / tx) / Math.max(1e-6, gl);
        pix[k] = Math.max(-400, Math.min(400, d[q])); pix[k + 1] = gx * w; pix[k + 2] = gz * w; pix[k + 3] = ob ? Math.min(200, ob[q]) : 200;
        for (let c = 0; c < 4; c++) half[k + c] = H(pix[k + c]);
      }
      if (!(j & 15)) yield;
    }
    const tex = new THREE.DataTexture(half, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.name = "cbz-shore";
    tex.needsUpdate = true;
    return {
      tex: tex, data: pix, N: N, x0: x0, z0: z0, size: size, seaY: o.seaY,
      breaker: o.breaker || 1.05, runup: o.runup || 4.2, slope: o.slope || 0.08,
      dispose: function () { tex.dispose(); if (cur === this) CBZ.shoreUse(null); },
    };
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
    const M = 72, K = 16, FAR = 520, out = new Float32Array(M * M), wK = [], cs = [];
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

  const _s = { d: 1e3, nx: 1, nz: 0, ex: 0, ob: 1e3 };
  function shoreAt(x, z, out) {
    out = out || {};
    const f = cur;
    out.d = 1e3; out.nx = 1; out.nz = 0; out.ex = 0; out.ob = 1e3;
    if (!f || CFG.WATER_SURF === false) return out;
    const u = (x - f.x0) / f.size, v = (z - f.z0) / f.size, m = Math.min(u, 1 - u, v, 1 - v);
    if (!(m > 0)) return out;
    const N = f.N, fx = Math.max(0, Math.min(N - 1, u * N - 0.5)), fz = Math.max(0, Math.min(N - 1, v * N - 0.5));
    const ix = Math.min(N - 2, fx | 0), iz = Math.min(N - 2, fz | 0), a = fx - ix, b = fz - iz, D = f.data;
    const p = (iz * N + ix) * 4, r = p + 4, s = p + N * 4, w = s + 4;
    const k0 = (1 - a) * (1 - b), k1 = a * (1 - b), k2 = (1 - a) * b, k3 = a * b;
    const g = function (c) { return D[p + c] * k0 + D[r + c] * k1 + D[s + c] * k2 + D[w + c] * k3; };
    const nx = g(1), nz = g(2), l = Math.hypot(nx, nz);
    out.d = g(0); out.nx = nx / Math.max(l, 1e-4); out.nz = nz / Math.max(l, 1e-4); out.ob = g(3);
    out.ex = Math.max(0, Math.min(1, (l - 0.25) / 0.75)) * smooth(0, 0.04, m) * U.uShoreW.value.z;
    return out;
  }
  CBZ.shoreAt = shoreAt;

  /* ============================================================
     THE SURF, twice: JS and GLSL, term for term
     ============================================================ */
  const AL = [[0.093, 0.061, 0.618034, 0.22], [-0.121, 0.171, 0.414214, 0.16], [0.31, -0.24, 0.732051, 0.10]];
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
  const _sz = { H: 0, B: 0, q: 0 };
  function sfSize(d, amp, ex, o) {
    const Hs = U.uShoreW.value.x * ex * amp * (1 - smooth(D0, D1, d)) * Math.exp(0.6 * Math.min(d, 0));
    const q = Hs / (GAMMA * (BETA * Math.max(d, 0) + 0.6 * H0)), q2 = q * q;
    o.H = Hs / Math.sqrt(Math.sqrt(1 + q2 * q2)); o.B = smooth(0.80, 1.30, q); o.q = q;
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
    const n0 = Math.floor(sfTheta(d, lag, t) + 0.5), amp = sfAmp(n0, px, pz);
    if (!param) {
      let lo = d, hi = d + 1.4;
      for (let i = 0; i < 7; i++) {
        const m = 0.5 * (lo + hi);
        const S = sfSize(m, amp, F.ex, _sz), w = sfWave(m, sfTheta(m, lag, t), S, F.ex, res, _wv);
        if (m - w.shift * k < F.d) lo = m; else hi = m;
      }
      d = 0.5 * (lo + hi);
    }
    const th = sfTheta(d, lag, t), n = Math.floor(th + 0.5);
    const S = sfSize(d, n === n0 ? amp : sfAmp(n, px, pz), F.ex, _sz), w = sfWave(d, th, S, F.ex, res, _wv);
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
      "uniform vec4 uShoreW;",
      "float cbzShEx = 0.0;",          // how open the last place asked about lies to the swell
      // (metres offshore of the waterline, the way out to sea, metres to a rock or a quay)
      "vec4 cbzShoreAt(vec2 p) {",
      "  cbzShEx = 0.0;",
      "  if (uShoreB.w < 0.5) return vec4(1000.0, 1.0, 0.0, 1000.0);",
      "  vec2 uv = (p - uShoreB.xy) * uShoreB.z, e = min(uv, 1.0 - uv); float m = min(e.x, e.y);",
      "  if (m <= 0.0) return vec4(1000.0, 1.0, 0.0, 1000.0);",
      "  vec4 s = textureLod(uShoreTex, uv, 0.0); float l = length(s.yz);",
      "  cbzShEx = clamp((l - 0.25) / 0.75, 0.0, 1.0) * smoothstep(0.0, 0.04, m) * uShoreW.z;",
      "  return vec4(s.x, s.yz / max(l, 1e-4), s.w);",
      "}",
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
      // (height, broken 0..1, how steep: 1 is breaking)
      "vec3 cbzSfSize(float d, float amp, float ex) {",
      "  float Hs = uShoreW.x * ex * amp * (1.0 - smoothstep(" + gn(D0) + ", " + gn(D1) + ", d)) * exp(0.6 * min(d, 0.0));",
      "  float q = Hs / (" + gn(GAMMA) + " * (" + gn(BETA) + " * max(d, 0.0) + " + gn(0.6 * H0) + ")), q2 = q * q;",
      "  return vec3(Hs * inversesqrt(sqrt(1.0 + q2 * q2)), smoothstep(0.80, 1.30, q), q);",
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
      "  vec4 w = cbzSfWave(F.x, th, cbzSfSize(F.x, cbzSfAmp(floor(th + 0.5), Pi), ex), ex, 0.7 * sp, f);",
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
      "  vec3 S = cbzSfSize(F.x, cbzSfAmp(n, Pi), ex), S0 = cbzSfSize(F.x, cbzSfAmp(n - 1.0, Pi), ex);",
      "  vec4 w = cbzSfWave(F.x, th, S, ex, 0.7 * fp, f);",
      "  sl = cbzSfDir(F.x, F.yz) * w.y;",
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
  /* Two tiles, built once. GRAIN (0.9 m): R the grains' light and dark, G the
     dark minerals and shell bits. RELIEF (3 m, stored as slopes): RG wind
     ripples, which are band-passed noise and so fork, stop and wander as real
     ones do; BA trodden sand, a few dozen prints and scuffs over each other. */
  let grainTex = null, reliefTex = null;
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
  CBZ.sandRelief = function () {
    if (reliefTex) return reliefTex;
    const N = 256, M = N - 1, TILE = 3, px = TILE / N, rip = new Float32Array(N * N), tr = new Float32Array(N * N);
    const ct = new Float32Array(N), st = new Float32Array(N);
    for (let i = 0; i < N; i++) { ct[i] = Math.cos(i / N * TAU); st[i] = Math.sin(i / N * TAU); }
    // ripples: waves of about 12 cm whose bearings spread a little either way
    let n = 0;
    for (let k = 0; k < 400 && n < 44; k++) {
      const lam = 0.105 + 0.05 * hash3(k, 1, 1), a = (hash3(k, 2, 1) + hash3(k, 3, 1) - 1) * 0.42, f = TILE / lam;
      const kx = Math.round(Math.sin(a) * f), ky = Math.round(Math.cos(a) * f), ph = hash3(k, 4, 1) * TAU, c = Math.cos(ph), s = Math.sin(ph);
      n++;
      for (let y = 0; y < N; y++) {
        let q = (ky * y) & M;
        for (let x = 0; x < N; x++) { rip[y * N + x] += ct[q] * c - st[q] * s; q = (q + kx) & M; }
      }
    }
    // a ripple has a long back and a short lee
    for (let i = 0; i < N * N; i++) { const v = rip[i] / Math.sqrt(n * 0.5); rip[i] = 0.0052 * (Math.tanh(v * 0.9) + 0.18 * v * v * Math.exp(-0.3 * v * v)); }
    // treading: heel and ball of a foot, a rim pushed up round it, and the lumps old prints slump into
    for (let k = 0; k < 74; k++) {
      const cx = hash3(k, 1, 7) * N, cy = hash3(k, 2, 7) * N, a = hash3(k, 3, 7) * TAU, age = hash3(k, 4, 7), L = (0.135 + 0.02 * hash3(k, 5, 7)) / px, W = 0.052 / px;
      const dep = 0.026 * (1 - 0.65 * age), so = 1 + 1.4 * age, c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L * 1.9);
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
        const p = (u * c + v * s) / L, q = (-u * s + v * c) / (W * (1 + 0.25 * p) * so);
        const e = Math.sqrt(p * p * p * p + q * q);
        const h = -dep * (1 - smooth(0.55, 1.15, e)) + dep * 0.42 * Math.exp(-(e - 1.35) * (e - 1.35) * 9);
        const i = ((Math.round(cy) + v) & M) * N + ((Math.round(cx) + u) & M);
        tr[i] = h < 0 ? tr[i] * 0.35 * (e < 1 ? 1 : 0) + tr[i] * (e < 1 ? 0 : 1) + h : tr[i] + h;
      }
    }
    for (const per of [5, 11, 24]) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N * per, v = y / N * per, i = u | 0, j = v | 0, a = u - i, b = v - j, fa = a * a * (3 - 2 * a), fb = b * b * (3 - 2 * b);
        const g = function (p, q) { return hash3(p % per, q % per, 40 + per); };
        tr[y * N + x] += (0.075 / per) * ((g(i, j) * (1 - fa) + g(i + 1, j) * fa) * (1 - fb) + (g(i, j + 1) * (1 - fa) + g(i + 1, j + 1) * fa) * fb);
      }
    }
    const D = new Uint8Array(N * N * 4), enc = function (v) { return Math.max(0, Math.min(255, Math.round(127.5 + v * 127.5 / 0.8))); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, l = y * N + ((x + M) & M), r = y * N + ((x + 1) & M), u = ((y + M) & M) * N + x, d = ((y + 1) & M) * N + x;
      D[i * 4] = enc((rip[r] - rip[l]) / (2 * px)); D[i * 4 + 1] = enc((rip[d] - rip[u]) / (2 * px));
      D[i * 4 + 2] = enc((tr[r] - tr[l]) / (2 * px)); D[i * 4 + 3] = enc((tr[d] - tr[u]) / (2 * px));
    }
    return (reliefTex = tileTex(D, N, "sand-relief"));
  };

  /* cbzSand(p, fp, rip, tread, dirR, mul, sl): dry or wet sand at world p.
       fp        the pixel's footprint (m): every scale finer than it is its mean
       rip/tread 0..1 how rippled, how trodden it may be here
       dirR      the bearing the ripples lie across
     mul multiplies the sand's own colour (mean 1), sl is slope to add. */
  const SAND_GLSL = [
    "uniform sampler2D uSandGrain;",
    "uniform sampler2D uSandRelief;",
    "float cbzSdH(vec2 p) { p = mod(p, 289.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    "float cbzSdN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(cbzSdH(i), cbzSdH(i + vec2(1.0, 0.0)), f.x), mix(cbzSdH(i + vec2(0.0, 1.0)), cbzSdH(i + vec2(1.0, 1.0)), f.x), f.y); }",
    "void cbzSand(vec2 p, float fp, float rip, float tread, vec2 dirR, out vec3 mul, out vec2 sl) {",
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
    "    float w = smoothstep(0.30, 0.62, n9 * 0.65 + n2 * 0.35);",      // where people walk, and where the wind has the sand to itself
    "    float tk = tread * w, rk = rip * (1.0 - 0.85 * tk) * smoothstep(0.25, 0.6, cbzSdN(p * 0.19 + 3.3));",
    "    vec2 e = normalize(dirR), q = vec2(p.x * e.y - p.y * e.x, dot(p, e)) + (vec2(n2, n9) - 0.5) * 1.6;",
    "    vec4 r = texture2D(uSandRelief, q / 3.0) * 1.6 - 0.8, r2 = texture2D(uSandRelief, mat2(0.6, 0.8, -0.8, 0.6) * p / 3.7) * 1.6 - 0.8;",
    "    vec2 rs = r.xy * rk; sl = vec2(e.y * rs.x + e.x * rs.y, -e.x * rs.x + e.y * rs.y);",
    "    vec4 r3 = texture2D(uSandRelief, p / 3.0) * 1.6 - 0.8;",
    "    sl += (r3.zw + (mat2(0.6, -0.8, 0.8, 0.6) * r2.zw) * 0.8) * (0.25 + 0.75 * tk) * max(tread, 0.25);",
    "    sl *= far;",
    // the bottom of a print is in its own shade
    "    mul *= 1.0 - 0.30 * far * clamp(length(sl) - 0.12, 0.0, 0.5);",
    "  }",
    "}",
  ].join("\n");
  CBZ.sandGLSL = function () { return SAND_GLSL; };
  CBZ.sandUniforms = function (u) {
    u.uSandGrain = { value: CBZ.sandGrain() };
    u.uSandRelief = { value: CBZ.sandRelief() };
    return u;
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
    "  float run = uShoreW.y * uShoreW.z * (0.22 + 0.78 * min(1.0, ex * 1.2)) * (0.72 + 0.56 * cbzSdN(Pi * 0.088));",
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
       sandOnly       false: only where the vertex colour is not green */
  CBZ.shoreGround = function (mat, opts) {
    opts = opts || {};
    const mixed = opts.sandOnly === false || !!opts.grass, S0 = opts.sand || [0.4, 0.33, 0.23], G0 = opts.grass || [0, 0, 0];
    const own = CBZ.sandUniforms({
      uShSand: { value: new THREE.Vector3(S0[0], S0[1], S0[2]) }, uShGrass: { value: new THREE.Vector4(G0[0], G0[1], G0[2], opts.grass ? 1 : 0) },
      uSandK: { value: new THREE.Vector4(opts.ripple == null ? 0.7 : opts.ripple, opts.tread == null ? 0.8 : opts.tread, opts.wrack == null ? 1 : opts.wrack, opts.bed == null ? 1 : opts.bed) },
    });
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
    const hadKey = Object.prototype.hasOwnProperty.call(mat, "customProgramCacheKey");
    mat.onBeforeCompile = function (sh, r) {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(this, sh, r);
      Object.assign(sh.uniforms, CBZ.waterLightUniforms(), U, own);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vShW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 shP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n shP = instanceMatrix * shP;\n#endif\n vShW = (modelMatrix * shP).xyz; }");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + (mixed ? "#define SH_MIXED\n" : "") +
          "varying vec3 vShW;\nuniform float uShoreT;\nuniform float uShoreY;\nuniform float uShoreMark;\nuniform vec4 uSandK;\nuniform vec3 uShSand;\nuniform vec4 uShGrass;\n" +
          CBZ.waterShadeBaseGLSL() + "\n" + CBZ.shoreGLSL() + "\n" + SAND_GLSL + "\n" + SWASH_GLSL + "\n" +
          "float shK = 0.0, shFilm = 0.0, shWet = 0.0, shFoam = 0.0, shFp = 0.01, shUp = 0.0; vec2 shSl = vec2(0.0);")
        .replace("#include <alphamap_fragment>", [
          "{",
          "  vec3 shE = cameraPosition - vShW; float shD = length(shE);",
          "  shFp = max(shD * uPixAng / max(shE.y / shD, 0.08), 0.0005);",
          "  vec4 F = cbzShoreAt(vShW.xz); float ex = cbzShEx;",
          "  shUp = (vShW.y - uShoreY) / uShoreW.w;",
          "  shK = 1.0;",
          "#ifdef SH_MIXED",
          "  float gr = diffuseColor.g / max(diffuseColor.r, 1e-4);",
          "  if (uShGrass.w > 0.5) {",
          "    if (shUp > 1.0) {",
          "      float g0 = uShSand.g / uShSand.r, w = clamp((gr - g0) / (uShGrass.g / uShGrass.r - g0), 0.0, 1.0);",
          "      float n = cbzSdN(vShW.xz * 0.45) * 0.45 + cbzSdN(vShW.xz * 2.1) * 0.35 + cbzSdN(vShW.xz * 9.0) * 0.20, aw = 0.05 + min(0.4, shFp);",
          "      shK = 1.0 - smoothstep(n - aw, n + aw, w * 1.5 - 0.25);",
          "      vec3 gc = uShGrass.rgb * (0.62 + 0.76 * mix(0.5, cbzSdN(vShW.xz * vec2(31.0, 27.0)), 1.0 - smoothstep(0.01, 0.05, shFp)));",
          "      diffuseColor.rgb = mix(gc, uShSand * (0.95 + 0.10 * cbzSdN(vShW.xz * 0.07)), shK);",
          "    }",
          "  } else shK = 1.0 - smoothstep(0.90, 1.06, gr);",
          "#endif",
          "  float damp = 1.0 - smoothstep(1.0, 4.0, shUp); shWet = 1.0 - smoothstep(-0.3, 0.5, shUp);",
          "  if (F.x < 900.0 && shUp > -2.5 && shUp < uShoreW.y * 3.2) {",
          "    float flow; vec4 sw = cbzSwash(vShW.xz, F, ex, shUp, uShoreT, shFp, flow);",
          "    shFilm = sw.x; shWet = sw.y; shFoam = sw.z; damp = sw.w;",
          "  }",
          // what a flood stood on, or a drawdown laid bare
          "  float mk = 1.0 - smoothstep(-0.25, 0.0, vShW.y - uShoreMark); shWet = max(shWet, mk); damp = max(damp, mk);",
          "  float under = smoothstep(0.0, -1.5, shUp), soak = max(damp * 0.72, shWet);",
          "  vec3 mul; cbzSand(vShW.xz, shFp, uSandK.x * (1.0 - 0.85 * shWet * (1.0 - under)), uSandK.y * (1.0 - damp), normalize(F.yz + vec2(0.35, 0.1)), mul, shSl);",
          "  mul = mix(mul, vec3(1.0) + (mul - 1.0) * 0.45, soak);",
          "  shSl *= mix(1.0, 0.16, shWet * (1.0 - under)) * shK;",
          // water in the pores: darker and a little redder, and the grain goes quiet
          "  vec3 wetC = vec3(0.47, 0.44, 0.41);",
          "  mul *= mix(vec3(1.0), mix(wetC, vec3(uSandK.w), under), soak);",
          // the wrack: what the highest sheets carried up and could not take back
          "  if (uSandK.z > 0.0 && F.x < 900.0) {",
          "    float hi = uShoreW.y * (0.22 + 0.78 * min(1.0, ex * 1.2)) * (0.72 + 0.56 * cbzSdN((vShW.xz - F.yz * F.x) * 0.088)) * 1.42 + (cbzSdN(vShW.xz * 0.35 + 9.0) - 0.5) * 1.6;",
          "    float b = abs(shUp - hi), w1 = (1.0 - smoothstep(0.15, 0.62, b)), w2 = (1.0 - smoothstep(0.1, 0.8, abs(shUp - hi - 2.6 - cbzSdN(vShW.xz * 0.12) * 2.0))) * 0.45;",
          "    float w = max(w1, w2) * uSandK.z;",
          "    if (w > 0.0) {",
          "      vec2 wp = vShW.xz + (vec2(cbzSdN(vShW.xz * 1.7), cbzSdN(vShW.xz * 1.7 + 9.0)) - 0.5) * 0.9;",
          "      float d = cbzSdN(wp * 23.0 + 1.7), c = 1.0 - abs(cbzSdN(wp * 3.1 + 3.0) * 2.0 - 1.0), c2 = 1.0 - abs(cbzSdN(wp * 8.3) * 2.0 - 1.0);",
          "      float weed = smoothstep(1.10 - 0.30 * w, 1.22 - 0.26 * w, c * 0.55 + c2 * 0.35 + cbzSdN(vShW.xz * 0.6 + 5.0) * 0.45 + (d - 0.5) * 0.35 * (1.0 - smoothstep(0.02, 0.08, shFp))) * smoothstep(0.0, 0.3, w);",
          "      float shell = smoothstep(0.93, 0.97, cbzSdN(vShW.xz * 17.0 + 8.0)) * w * (1.0 - smoothstep(0.02, 0.06, shFp));",
          "      vec3 wc = mix(vec3(0.040, 0.030, 0.016), vec3(0.130, 0.095, 0.046), d);",
          "      diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), mul, shK), wc, weed * 0.88 * shK);",
          "      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.57, 0.50), shell * shK);",
          "      mul = vec3(1.0);",
          "    }",
          "  }",
          "  diffuseColor.rgb *= mix(vec3(1.0), mul, shK);",
          "}",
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
    };
    mat.customProgramCacheKey = function () { return "cbzShore2" + (mixed ? "m" : "") + "|" + (hadKey ? prevKey.call(mat) : prev ? String(prev).length : ""); };
    mat.needsUpdate = true;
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

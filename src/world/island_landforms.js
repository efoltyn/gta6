/* ============================================================
   world/island_landforms.js — THE SHAPES A MOUNTAIN CAN BE.

   Every island of the archipelago was built round the same volcano in the
   same place, so from the sea all five were one island. An island's row in
   world/archipelago_map.js can now say what stands on it (land.mountain and
   land.hills: where, how wide, how high, and a `form`), and this file is
   what a form IS: one height function, read by the walked ground
   (world/disaster_arena.js groundHeightAt), by the drawn mesh, and by the
   far form on the horizon (world/archipelago.js), so the outline you steer
   by is the hill you land under.

     dome      a granite sugarloaf: bare rock standing nearly sheer out of a
               skirt of scree, a flat bald head, water stains down its faces
     piton     a volcanic plug: a green spire with a hooked, fluted summit
     quarry    a rounded ridge with its town side cut away in benches: level
               floors 8 m wide, faces 8 m high, the raw rock a paler red
     terrace   a farmed hill: level strips behind dry stone walls, all the
               way up, each strip its own crop
   (no form: the old round hill; "volcano": the stratovolcano. Both are
   disaster_arena.js's own, untouched.)

     F.height(hl, d, a)        metres, d from its centre at bearing a
     F.reach(hl, a)            its footprint's radius at bearing a (<= hl.r)
     F.rings(hl)               the mesh's rings, as fractions of the reach
     F.sectors(hl)
     F.paint(hl, d, a, y, wx, wz, kit, out, aux)   linear albedo; aux[0] is
               how much of it is turf, aux[1] how sheltered (hollow)
   kit: { noise(x, z, cell, salt), grass(x, z, out), rock: [r,g,b]|null }
   Deterministic: phases come from CBZ.hash01 on the hill's own centre.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PI = Math.PI;
  const cl = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  const ss = function (a, b, v) { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  function gap(a, b) { let d = (a - b) % (2 * PI); if (d > PI) d -= 2 * PI; else if (d < -PI) d += 2 * PI; return d; }
  function phases(hl) {
    if (hl._ph) return hl._ph;
    const h = CBZ.hash01 || function () { return 0.5; };
    return (hl._ph = [1, 2, 3, 4, 5].map(function (k) { return h(hl.x, hl.z, 0x7f00 + k) * 2 * PI; }));
  }
  function reach(hl, a) {
    const p = phases(hl);
    const m = 0.5 + 0.5 * (0.6 * Math.sin(2 * a + p[0]) + 0.28 * Math.sin(3 * a + p[1]) + 0.12 * Math.sin(5 * a + p[2]));
    // (the farmed hill is broad and even: its walls follow the contour)
    const k = hl.form === "terrace" ? 0.82 : hl.form === "quarry" ? 0.86 : 0.76;
    return hl.r * (k + (1 - k) * m);
  }

  /* ---- the terraces: strips STEP high, the wall in the last tenth ------ */
  const STEP = 2.4, WALL = 0.80;
  function hillCurve(u) { const s = u * u * (3 - 2 * u); return 0.35 * u + 0.65 * s; }      // u: 0 foot .. 1 top
  function terraceAt(peak, u) {
    const q = peak * hillCurve(u) / STEP, k = Math.floor(q), f = q - k;
    return STEP * (k + (f <= WALL ? 0.06 * f / WALL : 0.06 + 0.94 * (f - WALL) / (1 - WALL)));
  }

  /* ---- the quarry's cut ------------------------------------------------- */
  const BENCH_W = 9, BENCH_H = 8, FACE = 0.16;
  function ridge(hl, u, a) {
    const p = phases(hl);
    return hl.peak * (0.3 * u + 0.7 * u * u * (3 - 2 * u)) * (1 + 0.10 * Math.sin(3 * a + p[3]) * u + 0.05 * Math.sin(7 * a + p[4]) * u * (1 - u) * 4);
  }
  function quarryAt(hl, d, a) {
    const rr = reach(hl, a), u = cl(1 - d / rr), h0 = ridge(hl, u, a);
    const face = hl.face != null ? hl.face : PI / 2, da = Math.abs(gap(a, face));
    if (da > 1.15) return h0;
    const din = rr * (0.20 + 0.80 * ss(0.35, 1.15, da));      // how far in the cut has eaten
    if (d <= din) return h0;
    const top = ridge(hl, cl(1 - din / rr), a);
    const q = (d - din) / BENCH_W, k = Math.floor(q), f = q - k;
    const h = top - BENCH_H * (k + (f < FACE ? f / FACE : 1));
    const floorY = hl.floor != null ? hl.floor : 4.2;
    return Math.min(h0, Math.max(floorY, h));
  }

  function height(hl, d, a) {
    const rr = reach(hl, a);
    if (d >= rr) return 0;
    const u = d / rr, p = phases(hl);
    if (hl.form === "terrace") return terraceAt(hl.peak, 1 - u);
    if (hl.form === "quarry") return quarryAt(hl, d, a);
    if (hl.form === "dome") {
      // the rock itself fills four fifths of the footprint; the rest is the
      // scree and forest at its foot. A shoulder on one side: nothing
      // natural is a thimble.
      const w = 0.80 - 0.10 * Math.sin(a + p[0]);
      const v = cl(u / w);
      const body = Math.pow(1 - Math.pow(v, 2.6), 0.86);
      const flute = 1 + 0.025 * Math.sin(9 * a + p[1]) * v + 0.018 * Math.sin(17 * a + p[2]) * v;
      const foot = 0.16 * Math.pow(1 - u, 1.25);
      return hl.peak * Math.max(foot, body * flute);
    }
    // piton
    const lean = 1 + 0.20 * Math.cos(a - p[0]) * (1 - u) * u * 4 * 0.4;
    const spire = 0.62 * Math.pow(1 - u, 1.35) + 0.38 * Math.exp(-Math.pow(u / 0.24, 2));
    const flute = 1 + (0.07 * Math.sin(6 * a + p[1] + u * 2) + 0.045 * Math.sin(11 * a + p[2])) * ss(0, 0.3, u) * (1 - u);
    return hl.peak * spire * lean * flute * (1 - ss(0.94, 1, u) * 0.4);
  }

  /* ---- THE MESH'S RINGS: where each form bends ------------------------- */
  const MEMO = {};
  function rings(hl) {
    const key = hl.form + ":" + hl.peak + ":" + Math.round(hl.r);
    if (MEMO[key]) return MEMO[key];
    const out = [];
    if (hl.form === "terrace") {
      // two rings to a strip, on the foot and the head of its wall: the
      // drawn wall is the walked one
      const lv = [];
      const n = Math.floor(hl.peak * hillCurve(1) / STEP - 1e-6);
      for (let k = 0; k <= n; k++) for (const f of [k ? 0 : -1, WALL]) {
        if (f < 0) continue;
        const want = (k + f) * STEP / hl.peak;
        if (want >= 1) continue;
        let lo = 0, hi = 1;
        for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (hillCurve(m) < want) lo = m; else hi = m; }
        lv.push(1 - (lo + hi) / 2);
      }
      lv.sort(function (a, b) { return a - b; });
      for (const v of lv) if (v > 0.02 && v < 0.998) out.push(v);
    } else {
      const N = hl.form === "quarry" ? 44 : 34, P = hl.form === "piton" ? 1.35 : 1.0;
      for (let k = 1; k < N; k++) out.push(Math.pow(k / N, P));
    }
    out.push(0.999);
    return (MEMO[key] = out);
  }
  function sectors(hl) { return hl.form === "terrace" ? 72 : hl.form === "quarry" ? 112 : 96; }

  /* ---- THE SKIN (linear albedos) --------------------------------------- */
  const GRANITE = [0.185, 0.168, 0.150], STAIN = [0.060, 0.056, 0.052], PLUG = [0.092, 0.080, 0.064];
  const RAW = [0.300, 0.165, 0.095], OLDCUT = [0.175, 0.098, 0.062], RUST = [0.120, 0.075, 0.048], WALLC = [0.115, 0.105, 0.088];
  const JUNGLE = [0.026, 0.060, 0.016], JUNGLE2 = [0.044, 0.078, 0.022];
  const CROPS = [[0.085, 0.165, 0.030], [0.050, 0.115, 0.024], [0.150, 0.175, 0.045], [0.180, 0.120, 0.060], [0.036, 0.090, 0.022], [0.110, 0.150, 0.040]];
  const _t = [0, 0, 0];
  function mix(o, c, k) { for (let i = 0; i < 3; i++) o[i] += (c[i] - o[i]) * k; }
  function paint(hl, d, a, y, wx, wz, kit, o, ax) {
    const rr = reach(hl, a), u = cl(d / rr), N = kit.noise, p = phases(hl);
    const e = Math.max(0.8, rr * 0.02);
    const slope = Math.abs(height(hl, Math.max(0, d - e), a) - height(hl, Math.min(rr, d + e), a)) / (2 * e);
    const grain = 0.86 + 0.28 * N(wx, wz, 3.4, 0x7f21);
    let turf = 0, hollow = 0;
    if (hl.form === "terrace") {
      const q = hl.peak * hillCurve(1 - u) / STEP, k = Math.floor(q + 1e-4), f = q - k;
      const h = CBZ.hash01 || function () { return 0.5; };
      // a strip is a few farmers' plots end to end; most of the hill is green
      const plot = Math.floor((a + PI) / (2 * PI) * (5 + (k % 3)));
      const c = CROPS[(h(k * 7 + 1, plot * 3 + hl.x * 0.01, 0x7f22) * CROPS.length) | 0];
      kit.grass(wx, wz, _t);
      for (let i = 0; i < 3; i++) o[i] = (c[i] * 0.8 + _t[i] * 0.2) * (0.88 + 0.24 * N(wx, wz, 1.6, 0x7f23));
      turf = 0.75;
      if (f > WALL - 0.02 && u < 0.985) { for (let i = 0; i < 3; i++) o[i] = WALLC[i] * grain; turf = 0; hollow = 0.35; }
      if (u > 0.985) { kit.grass(wx, wz, o); turf = 1; }
    } else if (hl.form === "quarry") {
      const face = hl.face != null ? hl.face : PI / 2, da = Math.abs(gap(a, face));
      const din = rr * (0.20 + 0.80 * ss(0.35, 1.15, da));
      const cut = da < 1.15 && d > din - 0.5 && height(hl, d, a) < ridge(hl, cl(1 - u), a) - 0.3;
      if (cut) {
        const steep = ss(0.8, 2.2, slope), strat = 0.85 + 0.3 * Math.abs(Math.sin(y * 1.9 + N(wx, wz, 11, 0x7f24) * 3));
        for (let i = 0; i < 3; i++) o[i] = (OLDCUT[i] + (RAW[i] - OLDCUT[i]) * steep) * strat * grain;
        hollow = 0.25 * (1 - steep);
      } else {
        for (let i = 0; i < 3; i++) o[i] = (kit.rock ? kit.rock[i] : RUST[i]) * grain;
        turf = (1 - ss(0.55, 1.0, slope)) * ss(0.25, 0.65, N(wx, wz, 13, 0x7f25) + 0.25 * u);
        if (turf > 0) { kit.grass(wx, wz, _t); mix(o, _t, turf); }
      }
    } else if (hl.form === "dome") {
      const st = N(a * 15 + 40, y * 0.045, 1, 0x7f26) * 0.65 + N(a * 37 + 90, y * 0.09, 1, 0x7f27) * 0.35;
      for (let i = 0; i < 3; i++) o[i] = (GRANITE[i] + (STAIN[i] - GRANITE[i]) * ss(0.52, 0.78, st) * ss(0.3, 1.4, slope)) * grain;
      // forest on the skirt and a scrub cap where soil holds on the head
      turf = Math.max(1 - ss(0.75, 1.5, slope), ss(0.80, 0.93, u)) * ss(0.2, 0.55, N(wx, wz, 8, 0x7f28) + 0.35 * u);
      if (turf > 0) { const j = N(wx, wz, 5, 0x7f29); for (let i = 0; i < 3; i++) _t[i] = JUNGLE[i] + (JUNGLE2[i] - JUNGLE[i]) * j; mix(o, _t, turf); }
      turf *= 0.6;
    } else {
      // the piton: forest wherever it can cling, bare plug where it cannot
      const j = N(wx, wz, 6, 0x7f2a), bare = ss(1.9, 3.0, slope + (N(wx, wz, 9, 0x7f2b) - 0.5) * 2.2);
      for (let i = 0; i < 3; i++) o[i] = (JUNGLE[i] + (JUNGLE2[i] - JUNGLE[i]) * j) * (0.8 + 0.4 * N(wx, wz, 2.1, 0x7f2c));
      for (let i = 0; i < 3; i++) _t[i] = PLUG[i] * grain;
      mix(o, _t, bare);
      turf = (1 - bare) * 0.55;
      hollow = 0.35 * cl(-Math.sin(6 * a + p[1] + u * 2)) * (1 - u);
    }
    ax[0] = turf; ax[1] = hollow;
    return o;
  }

  CBZ.islandForms = { height: height, reach: reach, rings: rings, sectors: sectors, paint: paint };
})();

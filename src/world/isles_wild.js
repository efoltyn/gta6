/* ============================================================
   world/isles_wild.js — WHAT LIES BETWEEN THE ISLANDS.

   Four small places on the water between the five islands, none of them on
   any sign. Each stands close to a way somebody would sail and shows
   something from a distance; the rest is for whoever goes and looks.

     the rock    a sheer rock with a white lighthouse and a keeper's cottage
                 built against it, gannet-white with gulls. A long stair up
                 from the landing, an iron ladder to the gallery, and at
                 night the light: two flashes every twelve seconds
     the combs   a coral shoal that breaks white, and the freighter that
                 did not see it: her bow up on the sand, her stern across
                 the gap with the wheelhouse on it
     the resort  a crescent cay with a hotel nobody finished leaving: three
                 floors of open rooms, a dry pool, a jetty with a gap in it,
                 and one room somebody still sleeps in
     the hollow  a ring of cliffs with nothing on it. There is a sea cave on
                 the north side; through it is a beach under the open sky

   They are SMALL, so they are always there whole: one mesh each, made at
   the boot, the same one from ten kilometres and from ten metres. Nothing
   streams, nothing pops. What costs (the walls and floors in the physics,
   the beds, the water's own shore field) joins when you are near and leaves
   when you are not. The ground is a plain function of x and z, and
   world/archipelago.js asks it wherever no island answers.

     CBZ.islesWild.groundAt(x, z)       height, or null out at sea
     CBZ.islesWild.places               [{id, x, z, R, ...}]
     CBZ.islesWild.boot(root, origin, sea) / .leave()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.isleKit || !CBZ.islandLandmarks) return;
  const THREE = window.THREE, MODE = "archipelago", PI = Math.PI, TAU = PI * 2;
  const SEA = -0.8, DEEP = 62;
  const LK = CBZ.islandLandmarks.kit;

  /* ---- NOISE AND SHAPES --------------------------------------------------- */
  function vn(x, z, salt) {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), H = CBZ.hash01;
    const a = H(ix, iz, salt), b = H(ix + 1, iz, salt), c = H(ix, iz + 1, salt), d = H(ix + 1, iz + 1, salt);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const ss = function (a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };

  const ROCK_G = [0.145, 0.138, 0.128], ROCK_L = [0.27, 0.255, 0.23], GUANO = [0.46, 0.45, 0.42], WETR = [0.045, 0.044, 0.042], WEED = [0.035, 0.050, 0.022], TURF = [0.075, 0.105, 0.036];
  const SAND = [0.50, 0.44, 0.33], WETS = [0.26, 0.22, 0.155], CORAL = [0.20, 0.155, 0.12], LIME = [0.30, 0.275, 0.225], LIME_D = [0.165, 0.150, 0.120];
  const WHITE = [0.64, 0.63, 0.60], RED = [0.42, 0.045, 0.032], IRON = [0.035, 0.036, 0.04], RUST = [0.185, 0.075, 0.034], RUST_D = [0.095, 0.042, 0.024], OLDP = [0.055, 0.060, 0.066], WOOD = [0.17, 0.115, 0.066], WOOD_G = [0.22, 0.195, 0.16], WOOD_D = [0.075, 0.052, 0.034];
  const CONC = [0.30, 0.29, 0.265], CONC_D = [0.165, 0.158, 0.140], STAIN = [0.105, 0.098, 0.080], PINK = [0.44, 0.27, 0.22], AQUA = [0.12, 0.26, 0.26], VINE = [0.040, 0.075, 0.020], PALM = [0.045, 0.085, 0.022], PALM_L = [0.075, 0.12, 0.03], THATCH = [0.215, 0.155, 0.078], CLOTH = [0.42, 0.34, 0.22], GLASSD = [0.022, 0.030, 0.034], SLATE = [0.075, 0.080, 0.088];

  /* ---- THE FOUR, AS DATA AND A HEIGHT EACH (dx, dz from the middle) -------- */
  const HO = 82, HI = 33;                          // the hollow: its outer foot, its inner cliff
  const hollowRing = function (dx, dz) {           // the ring without its cave
    const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz), w = 1 + 0.10 * Math.sin(2 * a + 0.6) + 0.06 * Math.sin(5 * a + 2) + 0.05 * (vn(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9, 0x91) - 0.5), re = HO * w, crest = 21 + 5 * Math.sin(a * 2 - 0.5) + 3 * (vn(dx * 0.09 + 40, dz * 0.09 + 40, 0x92) - 0.5);
    if (d >= re) return -1.2 - (d - re) * 0.85;
    const out = ss(re, re * 0.70, d), y = -1.2 + (crest + 1.2) * Math.pow(out, 0.85) + (vn(dx * 0.21, dz * 0.21, 0x93) - 0.5) * 2.4 * out;
    return y;
  };
  const PLACES = [
    { id: "rock", x: 3350, z: -1700, R: 150, h: function (dx, dz) {
      const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz), re = 45 * (1 + 0.15 * Math.sin(2 * a + 0.7) + 0.08 * Math.sin(3 * a + 2) + 0.05 * Math.sin(7 * a));
      if (d >= re) return -1.0 - (d - re) * 0.95 - 2 * vn(dx * 0.12, dz * 0.12, 0x81);
      const t = ss(0.40, 1, d / re), n = vn(dx * 0.16, dz * 0.16, 0x82) - 0.5, led = vn(Math.cos(a) * 9 + 20, d * 0.22, 0x83) - 0.5;
      const flat = Math.hypot(dx - 2, dz) < 13 ? 0 : 1, y = lerp(16 + n * 2.0 * flat, -1.0, Math.pow(t, 0.82)) + led * 4.2 * t * (1 - t) * 2;
      // the cutting the stair comes down, due west
      const off = Math.abs(Math.atan2(dz, -dx)); if (off > 0.15 || d < 13) return y;
      return Math.min(y, lerp(Math.max(-0.4, 15.0 - Math.max(0, d - 17) * 0.685), y, ss(0.105, 0.15, off)));
    } },
    { id: "combs", x: -3150, z: -2550, R: 205, h: function (dx, dz) {
      const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz), re = 126 * (1 + 0.14 * Math.sin(2 * a + 2.1) + 0.08 * Math.sin(5 * a)), n = vn(dx * 0.11, dz * 0.11, 0x84);
      if (d >= re) return -3.4 - (d - re) * 0.8;
      const rim = Math.exp(-Math.pow((d - re * 0.86) / 9, 2));
      let y = lerp(-3.9, -3.4, d / re) + 1.5 * Math.pow(n, 2) + rim * (1.4 + 1.5 * Math.pow(vn(dx * 0.3 + 7, dz * 0.3, 0x85), 1.5));
      const u = (dx + 6) / 52, v = (dz - 34 - 9 * Math.sin(dx * 0.045)) / 15, bar = 1 - Math.sqrt(u * u + v * v);     // the sand bar
      if (bar > -0.8) y = Math.max(y, lerp(-3.4, 0.62, ss(-0.8, 0.45, bar)));
      return Math.min(y, bar > -0.8 ? 1 : -1.05 + 0.9 * rim * n);
    } },
    { id: "resort", x: -2900, z: 3250, R: 220, h: function (dx, dz) {
      const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz), re = 92 * (1 + 0.16 * Math.sin(2 * a + 0.4) - 0.24 * Math.exp(-Math.pow((a - 1.35) / 0.5, 2)) + 0.05 * Math.sin(5 * a));
      let y;
      if (d >= re) { const q = d - re; y = -0.95 - Math.min(q, 34) * 0.075 - Math.max(0, q - 34) * 0.85; }
      else y = lerp(-0.95, 2.5, ss(re, re - 30, d)) + 0.35 * (vn(dx * 0.07, dz * 0.07, 0x86) - 0.5) * ss(re, re - 25, d);
      if (Math.abs(dx) < 21 && dz > -24 && dz < 16) y = lerp(y, 2.5, 1 - ss(18, 21, Math.abs(dx)));
      if (Math.abs(dx - 1) < 7.5 && dz > 4.5 && dz < 12) y = lerp(1.15, 0.45, ss(-5, 6, dx - 1));     // the pool, dry
      return y;
    } },
    { id: "hollow", x: 2350, z: 3350, R: 170, h: function (dx, dz) {
      const d = Math.hypot(dx, dz), a = Math.atan2(dz, dx), hi = HI * (1 + 0.09 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a));
      // (the way in: north, eight metres across, straight down -z)
      if (Math.abs(dx) < 4.2 + 0.5 * Math.sin(dz * 0.3) && dz < 0 && d > 10 && d < HO * 1.25) return -4.6;
      if (d < hi) return lerp(-4.4, 1.5, ss(-16, 15, dz + 2.5 * Math.sin(dx * 0.12))) + 0.25 * (vn(dx * 0.3, dz * 0.3, 0x88) - 0.5);
      return hollowRing(dx, dz);
    } },
  ];

  /* ---- THE GROUND ---------------------------------------------------------- */
  const ST = { on: false, root: null, O: { x: 0, z: 0 }, sea: null, made: false, near: null, field: null, fieldT: 0 };
  function groundAt(x, z) {
    if (!ST.on) return null;
    for (let i = 0; i < PLACES.length; i++) { const p = PLACES[i], dx = x - p.wx, dz = z - p.wz; if (dx > p.R || dx < -p.R || dz > p.R || dz < -p.R) continue; const d2 = dx * dx + dz * dz; if (d2 > p.R * p.R) return null; const y = p.h(dx, dz); return y < -DEEP ? -DEEP : y; }
    return null;
  }

  /* ---- THE LAND, DRAWN FROM IT ---------------------------------------------- */
  function land(p, K) {
    const rad = p.id === "hollow" ? [0, 8, 15, 21, 26, 30, 32.5, 34.5, 37, 41, 46, 52, 58, 64, 70, 76, 82, 88, 96, 108] : p.id === "rock" ? [0, 6, 11, 15, 18.5, 22, 25, 28, 31, 34, 37, 40, 43, 46, 49, 53, 58, 66] : p.id === "combs" ? [0, 10, 20, 30, 38, 46, 54, 62, 70, 80, 90, 99, 105, 110, 116, 123, 131, 141, 152, 164] : [0, 7, 14, 21, 30, 40, 50, 58, 64, 69, 74, 79, 84, 89, 94, 100, 108, 118, 128, 138, 150];
    let ang = []; const N = p.id === "combs" ? 84 : 72; for (let i = 0; i < N; i++) ang.push(i / N * TAU);
    if (p.id === "hollow") { ang = ang.filter(function (a) { return Math.abs(a - 1.5 * PI) > 0.16; }); for (const w of [0.14, 0.105, 0.085, 0.062, 0.03]) ang.push(1.5 * PI - w, 1.5 * PI + w); ang.push(1.5 * PI); ang.sort(function (a, b) { return a - b; }); }
    if (p.id === "rock") { ang = ang.filter(function (a) { return Math.abs(a - PI) > 0.18; }); for (const w of [0.15, 0.105, 0.05]) ang.push(PI - w, PI + w); ang.push(PI); ang.sort(function (a, b) { return a - b; }); }
    const n = ang.length, V = [], C = [];
    for (const r of rad) for (const a of ang) { const dx = Math.cos(a) * r, dz = Math.sin(a) * r; V.push([dx, p.h(dx, dz), dz]); }
    const col = function (a, b, c) {
      const mx = (a[0] + b[0] + c[0]) / 3, my = (a[1] + b[1] + c[1]) / 3, mz = (a[2] + b[2] + c[2]) / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], ny = Math.abs(uz * vx - ux * vz) / (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) || 1), g = 0.82 + 0.36 * vn(mx * 0.4, mz * 0.4, 0x89);
      let k;
      if (p.id === "combs") k = my > -0.5 ? SAND : my > -1.0 ? WETS : my > -2.6 ? CORAL : [0.13, 0.14, 0.12];
      else if (p.id === "resort") k = my > 1.6 ? TURF : my > -0.55 ? SAND : my > -1.1 ? WETS : [0.36, 0.33, 0.25];
      else if (p.id === "hollow") { const inn = Math.hypot(mx, mz) < HI * 1.08; k = inn && ny > 0.8 ? (my > -0.55 ? SAND : my > -1.1 ? WETS : [0.34, 0.32, 0.25]) : my < -0.6 ? WETR : my < 0.5 ? WEED : ny > 0.82 && my > 9 ? TURF : ny > 0.6 ? LIME : LIME_D; }
      else { const white = vn(mx * 0.22 + 3, mz * 0.22, 0x8a) > 0.47 && my > 4; k = my < -0.5 ? WETR : my < 0.9 ? WEED : ny > 0.86 && my > 14.2 && Math.hypot(mx, mz) < 17 ? TURF : white && ny > 0.35 ? GUANO : ny > 0.62 ? ROCK_L : ROCK_G; }
      C.push([k[0] * g, k[1] * g, k[2] * g]); return C[C.length - 1];
    };
    const T = function (a, b, c) { if (a !== b && b !== c && a !== c) K.tri(a, b, c, col(a, b, c)); };
    for (let i = 0; i + 1 < rad.length; i++) for (let j = 0; j < n; j++) { const j1 = (j + 1) % n, a = V[i * n + j], b = V[i * n + j1], c = V[(i + 1) * n + j], d = V[(i + 1) * n + j1]; if (i > 0) T(a, b, c); T(b, d, c); }
  }
  function palm(K, x, y, z, H, lean, yaw, dead) {
    let px = x, py = y - 0.3, pz = z; const sx = Math.sin(yaw), cz = Math.cos(yaw), S = 5;
    for (let i = 0; i < S; i++) { const f = (i + 1) / S, nx = x + sx * lean * f * f, nz = z + cz * lean * f * f, ny = y + H * f; K.beam([px, py, pz], [nx, ny, nz], 0.34 - 0.13 * f, 0.34 - 0.13 * f, i & 1 ? WOOD_G : [0.17, 0.145, 0.11]); px = nx; py = ny; pz = nz; }
    const n = dead ? 3 : 10;
    for (let i = 0; i < n; i++) {
      const a = yaw + i / n * TAU + 0.3 * Math.sin(i * 7), L = (2.6 + 0.7 * CBZ.hash01(i, x, 0x8b)) * (dead ? 0.8 : 1), dr = dead ? 1.3 : 0.3 + 0.5 * CBZ.hash01(x, i, 0x8c), ux = Math.sin(a), uz = Math.cos(a), w = 0.42;
      const p0 = [px, py, pz], p1 = [px + ux * L * 0.5, py + 0.45 - dr * 0.4, pz + uz * L * 0.5], p2 = [px + ux * L, py - dr * 1.5, pz + uz * L], c = dead ? [0.16, 0.115, 0.06] : i % 3 ? PALM : PALM_L;
      for (const s of [-1, 1]) { const e0 = [p1[0] + uz * w * s, p1[1] - 0.28, p1[2] - ux * w * s]; K.tri(p0, e0, p1, c); K.tri(p1, e0, p0, c); K.tri(p1, e0, p2, c); K.tri(p2, e0, p1, c); }
    }
  }
  // what a place's builder makes is caught in its own lists, never in the world's
  function caught(p, fn) {
    const c0 = CBZ.colliders, f0 = CBZ.platforms; CBZ.colliders = p.solids = []; CBZ.platforms = p.floors = [];
    try { fn(); } finally { CBZ.colliders = c0; CBZ.platforms = f0; }
  }

  /* ---- THE ROCK: the light, the cottage, the stair --------------------------- */
  function rock(p, K, T) {
    const Y = 16, x = p.wx, z = p.wz, H = 19, tx = x + 3, tz = z;
    // the tower, on its plinth, a red band round the middle of it
    K.cyl(tx, Y - 0.6, tz, 3.5, 3.4, 1.3, 20, CONC, { top: CONC });
    for (let i = 0; i < 8; i++) { const f0 = i / 8, f1 = (i + 1) / 8, r = function (f) { return 2.9 - 0.95 * f; }; K.cyl(tx, Y + 0.7 + (H - 0.7) * f0, tz, r(f0), r(f1), (H - 0.7) / 8, 20, i === 3 || i === 4 ? RED : WHITE, { cap: false }); }
    for (const q of [[0.9, 5], [2.6, 9.5], [4.4, 14]]) { const r = 2.9 - 0.95 * q[1] / H; K.box(tx + Math.cos(q[0]) * r, Y + q[1], tz + Math.sin(q[0]) * r, 0.7, 1.0, 0.7, GLASSD, { ry: -q[0] }); K.box(tx + Math.cos(q[0]) * (r + 0.05), Y + q[1] - 0.6, tz + Math.sin(q[0]) * (r + 0.05), 0.9, 0.12, 0.9, CONC, { ry: -q[0] }); }
    LK.solidBox(tx - 2.5, tx + 2.5, tz - 1.2, tz + 1.2, Y - 1, Y + H); LK.solidBox(tx - 1.2, tx + 1.2, tz - 2.5, tz + 2.5, Y - 1, Y + H); LK.solidBox(tx - 1.95, tx + 1.95, tz - 1.95, tz + 1.95, Y - 1, Y + H);
    // the gallery: a flared cornice, the walk, the rail
    K.cyl(tx, Y + H - 0.9, tz, 1.95, 3.1, 0.75, 20, WHITE, { cap: false }); K.cyl(tx, Y + H - 0.15, tz, 3.1, 3.1, 0.15, 20, CONC);
    LK.deck(tx - 3.05, tx + 3.05, tz - 3.05, tz + 3.05, Y + H);
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, b = (i + 1) / 18 * TAU, mid = (a + b) / 2, open = Math.abs(Math.atan2(Math.sin(mid - PI), Math.cos(mid - PI))) < 0.22, A = [tx + Math.cos(a) * 3.0, 0, tz + Math.sin(a) * 3.0], B = [tx + Math.cos(b) * 3.0, 0, tz + Math.sin(b) * 3.0]; K.beam([A[0], Y + H, A[2]], [A[0], Y + H + 1.1, A[2]], 0.05, 0.05, IRON); if (!open) for (const h of [0.55, 1.1]) K.beam([A[0], Y + H + h, A[2]], [B[0], Y + H + h, B[2]], 0.04, 0.04, IRON); if (!open) LK.solidBox(Math.min(A[0], B[0]) - 0.05, Math.max(A[0], B[0]) + 0.05, Math.min(A[2], B[2]) - 0.05, Math.max(A[2], B[2]) + 0.05, Y + H, Y + H + 1.1); }
    // the lantern: a low wall, astragals, a red dome and its ball
    K.cyl(tx, Y + H, tz, 1.55, 1.55, 0.7, 12, WHITE); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; K.beam([tx + Math.cos(a) * 1.5, Y + H + 0.7, tz + Math.sin(a) * 1.5], [tx + Math.cos(a) * 1.5, Y + H + 2.6, tz + Math.sin(a) * 1.5], 0.06, 0.06, WHITE); }
    K.cyl(tx, Y + H + 0.7, tz, 0.62, 0.62, 0.35, 12, IRON); K.cyl(tx, Y + H + 1.05, tz, 0.42, 0.55, 0.45, 12, [0.36, 0.42, 0.40]); K.cyl(tx, Y + H + 1.5, tz, 0.55, 0.42, 0.45, 12, [0.42, 0.48, 0.46]); K.cyl(tx, Y + H + 2.6, tz, 1.75, 1.2, 0.5, 12, RED); K.cyl(tx, Y + H + 3.1, tz, 1.2, 0.15, 0.55, 12, RED); K.cyl(tx, Y + H + 3.65, tz, 0.2, 0.05, 0.9, 8, IRON);
    LK.solidBox(tx - 1.5, tx + 1.5, tz - 1.5, tz + 1.5, Y + H, Y + H + 2.6);
    // the iron ladder up the lee side, in its cage
    const lx = tx - 2.95; for (const s of [-0.24, 0.24]) K.beam([lx - 0.12, Y, tz + s], [lx - 0.12, Y + H + 1.1, tz + s], 0.06, 0.05, IRON); for (let y = 0.35; y < H; y += 0.3) K.box(lx - 0.12, Y + y, tz, 0.035, 0.035, 0.46, IRON); for (let y = 2.6; y < H; y += 1.5) { K.beam([lx - 0.12, Y + y, tz - 0.36], [lx - 0.78, Y + y, tz - 0.25], 0.04, 0.03, IRON); K.beam([lx - 0.12, Y + y, tz + 0.36], [lx - 0.78, Y + y, tz + 0.25], 0.04, 0.03, IRON); K.beam([lx - 0.78, Y + y, tz - 0.25], [lx - 0.78, Y + y, tz + 0.25], 0.04, 0.03, IRON); K.beam([lx - 0.12, Y + y, tz], [tx - (2.9 - 0.95 * y / H), Y + y, tz], 0.05, 0.05, IRON); }
    p.ladders.push({ x: lx - 0.12, z: tz, nx: -1, nz: 0, y0: Y, y1: Y + H, stand: 0.42, rails: 1.0, top: { x: tx - 2.35, z: tz }, bottom: { x: lx - 1.0, z: tz } });
    // the cottage, its back to the tower: one room, a stove, a bunk, a table
    const cx = x + 3, cz = z + 6.6, W = 7, D = 5.4, h = 2.5;
    K.box(cx, Y + 0.05, cz, W + 0.4, 0.3, D + 0.4, CONC); LK.deck(cx - W / 2, cx + W / 2, cz - D / 2, cz + D / 2, Y + 0.2);
    const wl = function (x0, x1, z0, z1, y0, y1) { K.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, WHITE); LK.solidBox(x0, x1, z0, z1, y0, y1); };
    const F = Y + 0.2; wl(cx - W / 2, cx + W / 2, cz - D / 2, cz - D / 2 + 0.3, F, F + h); wl(cx - W / 2, cx - W / 2 + 0.3, cz - D / 2, cz + D / 2, F, F + h); wl(cx + W / 2 - 0.3, cx + W / 2, cz - D / 2, cz + D / 2, F, F + h);
    wl(cx - W / 2, cx - 0.6, cz + D / 2 - 0.3, cz + D / 2, F, F + 0.95); wl(cx + 0.6, cx + W / 2, cz + D / 2 - 0.3, cz + D / 2, F, F + 0.95); for (const s of [-1, 1]) { K.box(cx + s * 0.8, F + 1.6, cz + D / 2 - 0.15, 0.4, 1.3, 0.3, WHITE); K.box(cx + s * 3.2, F + 1.6, cz + D / 2 - 0.15, 0.6, 1.3, 0.3, WHITE); K.box(cx + s * 1.95, F + 1.6, cz + D / 2 - 0.15, 0.05, 1.3, 0.05, WHITE); } K.box(cx, F + 2.35, cz + D / 2 - 0.15, W, 0.35, 0.3, WHITE);
    K.gable(cx, F + h, cz, W + 0.7, 1.7, D + 0.8, SLATE, WHITE); K.box(cx + 2.6, F + h + 1.5, cz - 1.0, 0.7, 1.9, 0.7, BRICKISH); K.box(cx, F + h + 0.02, cz, W - 0.4, 0.06, D - 0.4, WOOD_G);
    K.box(cx + 2.55, F + 0.5, cz - 1.9, 0.8, 1.0, 0.7, IRON); K.cyl(cx + 2.55, F + 1.0, cz - 1.95, 0.09, 0.09, 1.6, 8, IRON); LK.solidBox(cx + 2.1, cx + 3.0, cz - 2.3, cz - 1.5, F, F + 1.0);
    K.box(cx - 2.35, F + 0.25, cz - 1.25, 1.0, 0.4, 2.1, WOOD); K.box(cx - 2.35, F + 0.5, cz - 1.25, 0.94, 0.14, 2.0, CLOTH); K.box(cx - 2.35, F + 0.6, cz - 2.0, 0.6, 0.1, 0.35, WHITE); LK.solidBox(cx - 2.85, cx - 1.85, cz - 2.3, cz - 0.2, F, F + 0.42);
    p.beds.push([cx - 2.35, F, cz - 1.25, 0, -1, 2.0, F + 0.57, "keeper's bunk"]);
    K.box(cx + 0.6, F + 0.74, cz - 1.4, 1.2, 0.05, 0.75, WOOD); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(cx + 0.6 + a * 0.52, F + 0.37, cz - 1.4 + b * 0.3, 0.06, 0.74, 0.06, WOOD_D); LK.solidBox(cx, cx + 1.2, cz - 1.78, cz - 1.02, F, F + 0.76); K.cyl(cx + 0.9, F + 0.77, cz - 1.5, 0.05, 0.04, 0.22, 6, [0.30, 0.20, 0.06]);
    K.box(cx + 0.6, F + 0.44, cz - 0.55, 0.42, 0.05, 0.42, WOOD); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(cx + 0.6 + a * 0.18, F + 0.22, cz - 0.55 + b * 0.18, 0.04, 0.44, 0.04, WOOD_D); K.box(cx + 0.6, F + 0.75, cz - 0.35, 0.42, 0.55, 0.04, WOOD); p.seats.push([cx + 0.6, F, cz - 0.55, PI, 0.47]);
    p.lamps.push({ x: cx + 0.9, y: F + 1.05, z: cz - 1.5, r: 0.07, rgb: [1, 0.66, 0.3] });
    // the stair down the lee side to the landing stage, and its ladder
    const sx = x - 17, fl = LK.flight(K, T, sx, z, Y - 0.6, "x", -1, 2.0, CONC, true, { run: 0.27, rise: 0.185, end: 0.35 });
    LK.deck(sx, x - 6, z - 1.0, z + 1.0, Y - 0.02); K.box((sx + x - 6) / 2, Y - 0.35, z, 11, 0.66, 2.0, CONC); LK.deck(sx - 0.1, sx + 1.6, z - 1, z + 1, Y - 0.6);
    const qx = fl.x - 3.2, qy = fl.y; K.box(qx, qy - 3.0, z, 6.6, 6.0, 7.0, CONC_D); K.box(qx, qy - 0.06, z, 6.8, 0.14, 7.2, CONC); LK.deck(qx - 3.3, qx + 3.4, z - 3.5, z + 3.5, qy); LK.solidBox(qx - 3.3, qx + 3.3, z - 3.5, z + 3.5, -8, qy - 0.2);
    for (const s of [-2.6, 2.6]) { K.cyl(qx - 2.6, qy, z + s, 0.2, 0.17, 0.5, 8, IRON); K.cyl(qx - 2.6, qy + 0.45, z + s, 0.27, 0.27, 0.12, 8, IRON); } const wx = qx - 3.4; for (const s of [-0.24, 0.24]) K.beam([wx - 0.1, SEA - 1.6, z + s], [wx - 0.1, qy + 0.05, z + s], 0.06, 0.05, IRON); for (let y = SEA - 1.4; y < qy; y += 0.3) K.box(wx - 0.1, y, z, 0.04, 0.04, 0.46, IRON); p.ladders.push({ x: wx - 0.1, z: z, nx: -1, nz: 0, y0: SEA - 1.4, y1: qy, stand: 0.4, top: { x: wx + 0.8, z: z }, bottom: { x: wx - 0.9, z: z } });
    p.landing = { x: qx, y: qy, z: z }; p.beacon = { x: tx, y: Y + H + 1.5, z: tz, period: 12, flashes: 2, len: 980, r: 1.15 };
    // where the gulls sit
    for (let i = 0; i < 40 && p.perch.length < 18; i++) { const a = i * 2.39996, r = 14 + 1.2 * i * 0.6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = T.groundAt(px, pz); if (y < 3 || (px < x - 8 && Math.abs(pz - z) < 3.5) || Math.hypot(px - cx, pz - cz) < 6) continue; p.perch.push({ x: px, y: y, z: pz }); }
    p.air = { x: x, z: z, r: 38, h: 30 };
  }
  const BRICKISH = [0.20, 0.09, 0.06];

  /* ---- THE COMBS: the freighter in two halves --------------------------------- */
  function combs(p, K, T) {
    const x = p.wx + 26, z = p.wz + 30, B = 5.4;
    // the shell of a half: `S` stations [z, half-beam, deck y, keel y]
    const shell = function (S, side) {
      for (let i = 0; i + 1 < S.length; i++) for (const s of [-1, 1]) {
        const a = S[i], b = S[i + 1], st = function (q, f) { const w = q[1] * (f < 0.25 ? 0.55 + 1.8 * f : 1), y = q[3] + (q[2] - q[3]) * f; return [side[0] + s * w, y, side[1] + q[0]]; };
        const fs = [0, 0.25, 0.5, 0.75, 1];
        for (let k = 0; k < 4; k++) { const n = CBZ.hash01(i * 3 + k, s + a[0], 0x90), A = st(a, fs[k]), Bq = st(b, fs[k]), C = st(b, fs[k + 1]), D = st(a, fs[k + 1]); if (n > 0.93) continue; const c = k === 3 ? (n > 0.45 ? OLDP : RUST) : k < 1 ? RUST_D : n > 0.35 ? RUST : RUST_D, t = 0.75 + 0.5 * n, q = [c[0] * t, c[1] * t, c[2] * t]; if (s > 0) { K.quad(A, D, C, Bq, q); K.quad(Bq, C, D, A, RUST_D); } else { K.quad(Bq, C, D, A, q); K.quad(A, D, C, Bq, RUST_D); } }
      }
    };
    // THE BOW, driven up the sand: her deck climbs to the stem
    const by = 2.0, rise = 3.9, L = 34, SB = []; for (let i = 0; i <= 10; i++) { const f = i / 10; SB.push([-L / 2 + L * f, B * Math.sqrt(Math.max(0.0006, 1 - Math.pow(Math.max(0, (f - 0.42) / 0.58), 2.1))), by + rise * f + 0.9 * Math.pow(f, 4), by - 6.4 + rise * f + 2.2 * Math.pow(f, 3)]); }
    shell(SB, [x, z]);
    for (let i = 0; i < 10; i++) { const a = SB[i], b = SB[i + 1], n = CBZ.hash01(i, 3, 0x94); K.quad([x - a[1], a[2], z + a[0]], [x - b[1], b[2], z + b[0]], [x + b[1], b[2], z + b[0]], [x + a[1], a[2], z + a[0]], [RUST[0] * (0.6 + 0.5 * n), RUST[1] * (0.7 + 0.5 * n), RUST[2] * (0.8 + 0.6 * n)]); const w = Math.max(0.6, (a[1] + b[1]) / 2 - 0.1); LK.deck(x - w, x + w, z + a[0], z + b[0], a[2], { axis: "z", z0: z + a[0], z1: z + b[0], y0: a[2], y1: b[2] }); LK.solidBox(x - w, x + w, z + a[0], z + b[0], Math.min(a[3], b[3]), Math.min(a[2], b[2]) - 0.5);
      for (const s of [-1, 1]) if (i !== 3) { K.beam([x + s * (a[1] - 0.05), a[2] + 0.5, z + a[0]], [x + s * (b[1] - 0.05), b[2] + 0.5, z + b[0]], 0.08, 1.0, i % 3 ? RUST : OLDP); if (i < 8) LK.solidBox(x + s * w - 0.15, x + s * w + 0.15, z + a[0], z + b[0], a[2], b[2] + 1.0); } }
    // her ribs, where she tore
    for (let i = 0; i < 9; i++) { const u = -1 + i / 4, w = B * 0.96 * u, y0 = by - 6 + 2.4 * u * u; K.beam([x + w, y0, z - L / 2 + 0.2], [x + w * 1.02, by - 0.1, z - L / 2 - 0.2 - 1.5 * CBZ.hash01(i, 7, 0x95)], 0.16, 0.16, RUST_D); }
    K.box(x, by + 1.8, z - 6.5, 4.6, 1.0, 6.0, RUST_D); LK.solidBox(x - 2.3, x + 2.3, z - 9.5, z - 3.5, by, by + 2.3); LK.deck(x - 2.3, x + 2.3, z - 9.5, z - 3.5, by + 2.3); K.cyl(x, by + 2.2, z + 4, 0.28, 0.2, 9.5, 8, RUST); K.beam([x, by + 4.0, z + 3.8], [x + 1.5, by + 7.4, z - 7], 0.2, 0.2, RUST); LK.solidBox(x - 0.35, x + 0.35, z + 3.65, z + 4.35, by, by + 9);
    K.box(x, by + rise * 0.82 + 0.6, z + 11, 1.8, 1.0, 0.9, RUST_D); LK.solidBox(x - 0.9, x + 0.9, z + 10.5, z + 11.5, by + 2, by + rise + 0.9);
    // the pilot ladder over her side, on to the sand
    const lz = z - L / 2 + 3.5 * L / 10, ly = by + rise * 0.35, lx = x - 5.36, gy = Math.max(SEA - 0.6, T.groundAt(lx - 0.6, lz)); for (const s of [-0.24, 0.24]) K.beam([lx - 0.12, gy, lz + s], [lx - 0.12, ly + 0.9, lz + s], 0.05, 0.05, WOOD_G); for (let y = gy + 0.3; y < ly; y += 0.3) K.box(lx - 0.12, y, lz, 0.05, 0.05, 0.5, WOOD_G);
    p.ladders.push({ x: lx - 0.12, z: lz, nx: -1, nz: 0, y0: gy, y1: ly, stand: 0.42, top: { x: lx + 0.9, z: lz }, bottom: { x: lx - 0.95, z: lz } });
    // THE STERN, across the gap, settled level: the house on it, the wheelhouse over
    const qx = x + 9, qz = z - 48, dy = 0.75, SQ = []; for (let i = 0; i <= 8; i++) { const f = i / 8; SQ.push([-15 + 30 * f, B * (f < 0.25 ? 0.72 + 0.28 * Math.sqrt(f / 0.25) : 1), dy, dy - 5.6]); } shell(SQ, [qx, qz]); K.quad([qx - SQ[0][1], dy - 5.6, qz - 15], [qx - SQ[0][1], dy, qz - 15], [qx + SQ[0][1], dy, qz - 15], [qx + SQ[0][1], dy - 5.6, qz - 15], RUST);
    K.box(qx, dy - 0.08, qz, B * 2 - 0.3, 0.16, 29.6, RUST_D); LK.deck(qx - B + 0.2, qx + B - 0.2, qz - 14.8, qz + 15, dy); LK.solidBox(qx - B + 0.2, qx + B - 0.2, qz - 14.8, qz + 15, dy - 5.6, dy - 0.25);
    for (let i = 0; i < 9; i++) { const u = -1 + i / 4; K.beam([qx + B * 0.96 * u, dy - 5.4 + 2.2 * u * u, qz + 14.8], [qx + B * u, dy - 0.1, qz + 15.3 + 1.4 * CBZ.hash01(i, 9, 0x96)], 0.16, 0.16, RUST_D); }
    const box = function (x0, x1, y0, y1, z0, z1, c) { K.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c); LK.solidBox(x0, x1, z0, z1, y0, y1); };
    const hz0 = qz - 11, hz1 = qz - 1; box(qx - 4.0, qx + 4.0, dy, dy + 2.8, hz0, hz1, WHITE); box(qx - 4.0, qx + 4.0, dy + 2.8, dy + 5.6, hz0, hz1 - 1.8, [0.52, 0.49, 0.43]); LK.deck(qx - 4, qx + 4, hz0, hz1, dy + 2.8); LK.deck(qx - 4, qx + 4, hz0, hz1 - 1.8, dy + 5.6);
    for (const y of [1.6, 4.4]) for (let i = 0; i < 4; i++) { const zz = hz0 + 1.6 + i * 2.1; for (const s of [-1, 1]) { K.box(qx + s * 4.0, dy + y, zz, 0.06, 0.6, 0.6, GLASSD); K.box(qx + s * 4.02, dy + y - 0.95, zz + 0.1, 0.04, 1.2, 0.22, RUST); } }
    // the wheelhouse: open at the back, its windows gone, the wheel, a locker
    const w0 = dy + 5.6, wz0 = hz0 + 3.2, wz1 = hz1 - 1.8; box(qx - 3.4, qx + 3.4, w0, w0 + 1.05, wz1 - 0.14, wz1, WHITE); for (const s of [-1, 1]) box(qx + s * 3.33 - 0.07, qx + s * 3.33 + 0.07, w0, w0 + 1.05, wz0, wz1, WHITE); for (const a of [-3.33, -1.1, 1.1, 3.33]) K.box(qx + a, w0 + 1.6, wz1 - 0.07, 0.12, 1.2, 0.12, WHITE); for (const s of [-1, 1]) for (const zz of [wz0 + 0.06, (wz0 + wz1) / 2]) K.box(qx + s * 3.33, w0 + 1.6, zz, 0.12, 1.2, 0.12, WHITE); K.box(qx, w0 + 2.28, (wz0 + wz1) / 2, 7.4, 0.16, wz1 - wz0 + 0.8, OLDP); LK.solidBox(qx - 3.7, qx + 3.7, wz0 - 0.4, wz1 + 0.4, w0 + 2.2, w0 + 2.36);
    K.box(qx, w0 + 0.5, wz1 - 0.8, 1.0, 1.0, 0.45, WOOD_D); K.box(qx, w0 + 1.05, wz1 - 1.1, 0.7, 0.7, 0.05, WOOD); LK.solidBox(qx - 0.5, qx + 0.5, wz1 - 1.05, wz1 - 0.55, w0, w0 + 1.0);
    p.boxes.push({ x: qx - 2.5, y: w0, z: wz0 + 1.0, face: PI / 2, cash: [340, 260], look: "locker" });
    K.cyl(qx, w0, hz0 + 1.7, 1.15, 1.0, 3.6, 12, RUST, { top: GLASSD }); K.cyl(qx, w0 + 2.0, hz0 + 1.7, 1.16, 1.12, 0.6, 12, OLDP); LK.solidBox(qx - 1.1, qx + 1.1, hz0 + 0.6, hz0 + 2.8, w0, w0 + 3.6); K.cyl(qx + 1.8, w0 + 2.3, wz1 - 1.2, 0.1, 0.05, 4.6, 6, RUST);
    // up her: a ladder out of the water, two iron stairs
    const sx = qx - B + 0.05, sz = qz + 5; for (const s of [-0.24, 0.24]) K.beam([sx - 0.12, SEA - 1.6, sz + s], [sx - 0.12, dy + 0.9, sz + s], 0.05, 0.05, RUST); for (let y = SEA - 1.4; y < dy; y += 0.3) K.box(sx - 0.12, y, sz, 0.045, 0.045, 0.48, RUST); p.ladders.push({ x: sx - 0.12, z: sz, nx: -1, nz: 0, y0: SEA - 1.4, y1: dy, stand: 0.42, top: { x: sx + 0.9, z: sz }, bottom: { x: sx - 0.95, z: sz } });
    const G = { groundAt: function () { return dy; } }; LK.flight(K, G, qx + 2.6, hz1, dy + 2.8, "z", 1, 1.1, RUST, false, { run: 0.24, rise: 0.2, thin: true }); LK.flight(K, { groundAt: function () { return dy + 2.8; } }, qx - 2.6, hz1 - 1.8, dy + 5.6, "z", 1, 1.1, RUST, false, { run: 0.13, rise: 0.21, thin: true });
    // what spilled out of her, on the bar
    for (let i = 0; i < 6; i++) { const cx = p.wx - 34 + i * 9.5 + 3 * CBZ.hash01(i, 1, 0x97), cz = p.wz + 36 + 8 * (CBZ.hash01(i, 2, 0x97) - 0.5), g = T.groundAt(cx, cz); if (i % 3 === 1) continue; const c = [[0.05, 0.12, 0.20], [0.30, 0.10, 0.04], [0.16, 0.20, 0.09], [0.36, 0.28, 0.08]][i & 3]; if (i < 5) { K.box(cx, g + 0.75, cz, 6.1, 2.6, 2.44, c, { ry: 0, rz: 0 }); for (let k = 0; k < 9; k++) K.box(cx - 2.8 + k * 0.7, g + 0.75, cz, 0.12, 2.5, 2.52, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7]); LK.solidBox(cx - 3.05, cx + 3.05, cz - 1.25, cz + 1.25, g - 0.5, g + 2.05); LK.deck(cx - 3.05, cx + 3.05, cz - 1.25, cz + 1.25, g + 2.05); } }
    for (let i = 0; i < 14; i++) { const a = i * 0.45 + 0.2, r = 106 + 7 * CBZ.hash01(i, 4, 0x98), cx = p.wx + Math.cos(a) * r, cz = p.wz + Math.sin(a) * r; K.rock(cx, -1.15, cz, 1.6 + CBZ.hash01(i, 5, 0x98) * 1.6, 0.9, 1.5 + CBZ.hash01(i, 6, 0x98), CORAL, i); }
    for (let i = 0; i < 8; i++) p.perch.push({ x: x + (i & 1 ? 1 : -1) * (SB[i + 1][1] - 0.05), y: SB[i + 1][2] + 1.02, z: z + SB[i + 1][0] }); p.air = { x: x, z: z - 14, r: 26, h: 15 }; p.seats.push([x - 1, by + rise * 0.9 + 0.2, z + 13.2, 0, 0.42]); K.box(x - 1, by + rise * 0.9 + 0.36, z + 13.2, 1.2, 0.5, 0.5, RUST_D);
  }

  /* ---- THE RESORT -------------------------------------------------------------- */
  function resort(p, K, T) {
    const x = p.wx, z = p.wz - 12, G = 2.5, FH = 3.2, W = 34, D = 8, BAY = W / 7;
    const wall = function (x0, x1, z0, z1, y0, y1, c) { K.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c); LK.solidBox(x0, x1, z0, z1, y0, y1); };
    for (let f = 0; f <= 3; f++) { const y = G + f * FH; K.box(x, y - 0.14, z, W + 0.4, 0.28, D + (f ? 5.6 : 6.2), f === 3 ? CONC_D : CONC); LK.deck(x - W / 2 - 0.2, x + W / 2 + 0.2, z - D / 2 - 2.8, z + D / 2 + 2.8, y); if (f) LK.solidBox(x - W / 2 - 0.2, x + W / 2 + 0.2, z - D / 2 - 1.5, z + D / 2 + 2.8, y - 0.28, y - 0.12); }
    for (let f = 0; f < 3; f++) {
      const y = G + f * FH;
      for (let b = 0; b <= 7; b++) { const wx = x - W / 2 + b * BAY, n = CBZ.hash01(b, f, 0xa1); wall(wx - 0.11, wx + 0.11, z - D / 2, z + D / 2, y, y + FH - 0.28, n > 0.5 ? PINK : CONC); K.box(wx, y + (FH - 0.28) / 2, z + D / 2 + 2.6, 0.3, FH - 0.28, 0.3, CONC); LK.solidBox(wx - 0.15, wx + 0.15, z + D / 2 + 2.45, z + D / 2 + 2.75, y, y + FH - 0.28); if (n > 0.3) K.box(wx + 0.13, y + 1.5, z + D / 2 - 0.9 - n, 0.03, 2.2, 0.5 + n, STAIN); }
      for (let b = 0; b < 7; b++) {
        const x0 = x - W / 2 + b * BAY + 0.11, x1 = x0 + BAY - 0.22, n = CBZ.hash01(b, f, 0xa2), lived = f === 2 && b === 1;
        // the back wall with its doorway, on the gallery; a partition for the bathroom
        const dx = x0 + 0.9; wall(x0, dx - 0.5, z - D / 2, z - D / 2 + 0.18, y, y + FH - 0.28, AQUA); wall(dx + 0.5, x1, z - D / 2, z - D / 2 + 0.18, y, y + FH - 0.28, n > 0.4 ? AQUA : CONC); K.box(dx, y + 2.6, z - D / 2 + 0.09, 1.0, 0.65, 0.18, AQUA); wall(x0 + 2.0, x0 + 2.12, z - D / 2 + 0.18, z - D / 2 + 2.4, y, y + FH - 0.5, CONC);
        // the front: a dwarf wall each side of where the glass doors were
        if (n > 0.18) { wall(x0, x0 + 0.9, z + D / 2 - 0.15, z + D / 2, y, y + 1.0, PINK); K.box(x0 + 0.05, y + 1.5, z + D / 2 - 0.08, 0.1, 2.9, 0.1, [0.3, 0.3, 0.29]); }
        // the balcony rail: most of it
        if (n > 0.35 && f) { K.box((x0 + x1) / 2, y + 1.0, z + D / 2 + 2.62, BAY - 0.3, 0.07, 0.07, RUST); for (let k = 0; k < 7; k++) K.box(x0 + 0.3 + k * (BAY - 0.7) / 6, y + 0.5, z + D / 2 + 2.62, 0.03, 1.0, 0.03, RUST); LK.solidBox(x0, x1, z + D / 2 + 2.58, z + D / 2 + 2.68, y, y + 1.0); }
        else if (f) K.beam([x0, y + 0.9, z + D / 2 + 2.6], [x1 - 1, y - 1.1, z + D / 2 + 3.3], 0.05, 0.05, RUST);
        // a bed frame, a mattress on some of them
        const bx = x1 - 1.25, bz = z + 0.4; if (n > 0.28 || lived) { K.box(bx, y + 0.28, bz, 1.7, 0.10, 2.05, WOOD_D); for (const a of [-1, 1]) for (const c of [-1, 1]) K.box(bx + a * 0.75, y + 0.13, bz + c * 0.92, 0.09, 0.26, 0.09, WOOD_D); K.box(bx, y + 0.6, bz - 1.04, 1.8, 0.9, 0.07, WOOD); if (n > 0.5 || lived) { K.box(bx, y + 0.42, bz, 1.6, 0.18, 1.95, lived ? WHITE : [0.24, 0.21, 0.155]); p.beds.push([bx, y, bz, 0, -1, 2.0, y + 0.52, "old hotel bed"]); } LK.solidBox(bx - 0.85, bx + 0.85, bz - 1.05, bz + 1.02, y, y + 0.36); }
        if (lived) { K.box(bx, y + 0.53, bz + 0.45, 1.66, 0.06, 1.05, [0.26, 0.08, 0.05]); K.box(bx, y + 0.56, bz - 0.7, 0.7, 0.12, 0.38, CLOTH); K.box(bx - 1.35, y + 0.25, bz - 0.6, 0.55, 0.5, 0.5, WOOD); K.cyl(bx - 1.35, y + 0.5, bz - 0.6, 0.07, 0.06, 0.2, 6, [0.30, 0.20, 0.06]); p.lamps.push({ x: bx - 1.35, y: y + 0.78, z: bz - 0.6, r: 0.08, rgb: [1, 0.6, 0.25] }); K.beam([x0 + 0.2, y + 2.1, z + D / 2 + 1.0], [x1 - 0.2, y + 1.95, z + D / 2 + 1.0], 0.02, 0.02, CLOTH); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) K.box(x0 + 1 + k * 1.1, y + 1.62, z + D / 2 + 1.0 + s * 0.012, 0.7, 0.8, 0.015, [[0.30, 0.10, 0.06], WHITE, [0.07, 0.16, 0.24]][k]); K.box(x0 + 1.4, y + 0.42, z + 1.6, 0.44, 0.06, 0.44, WOOD); for (const a of [-1, 1]) for (const c of [-1, 1]) K.box(x0 + 1.4 + a * 0.18, y + 0.2, z + 1.6 + c * 0.18, 0.05, 0.4, 0.05, WOOD_D); K.box(x0 + 1.4, y + 0.75, z + 1.4, 0.44, 0.6, 0.05, WOOD); p.seats.push([x0 + 1.4, y, z + 1.6, 0, 0.45]); p.boxes.push({ x: x0 + 3.1, y: y, z: z - 2.6, face: 0, cash: [120, 160], look: "chest" }); }
        // what the damp and the vines have done to the slab's edge
        if (n < 0.6) for (let k = 0; k < 3; k++) { const vx = x0 + BAY * CBZ.hash01(b * 3 + k, f, 0xa3), L = 0.8 + 2.2 * CBZ.hash01(k, b + f * 9, 0xa4); K.box(vx, y + FH - 0.3 - L / 2, z + D / 2 + 2.86, 0.35 + 0.4 * n, L, 0.05, VINE); }
        K.box(x0 + 1.2 + 2 * n, y - 0.02 + FH - 0.24, z + D / 2 + 2.82, 0.5 + n, 0.24, 0.05, STAIN);
      }
    }
    // the gallery's outer rail and the three flights up to it, on the back
    for (let f = 0; f < 3; f++) { const y = G + f * FH, x0 = x + W / 2 - 1.2 - f * 7.0; LK.flight(K, { groundAt: function () { return y; } }, x0 - 5.6, z - D / 2 - 3.5, y + FH, "x", 1, 1.3, CONC, false, { run: 0.311, rise: FH / 18, end: y }); K.beam([x0 - 5.6, y + FH + 0.95, z - D / 2 - 4.12], [x0, y + 0.95, z - D / 2 - 4.12], 0.06, 0.06, RUST); if (f) { const a = x - W / 2, b = x0 - 0.2; K.box((a + b) / 2, y + 1.0, z - D / 2 - 2.76, b - a, 0.07, 0.07, RUST); for (let k = a; k < b; k += 1.6) K.box(k, y + 0.5, z - D / 2 - 2.76, 0.04, 1, 0.04, RUST); LK.solidBox(a, b, z - D / 2 - 2.8, z - D / 2 - 2.72, y, y + 1.0); } }
    for (const s of [-1, 1]) wall(x + s * (W / 2 + 0.1) - 0.12, x + s * (W / 2 + 0.1) + 0.12, z - D / 2, z + D / 2, G, G + 3 * FH + 0.8, CONC_D);
    K.box(x - 9, G + 3 * FH + 1.3, z - 1, 3.4, 2.4, 3.0, CONC_D); LK.solidBox(x - 10.7, x - 7.3, z - 2.5, z + 0.5, G + 3 * FH, G + 3 * FH + 2.5); K.cyl(x + 7, G + 3 * FH, z - 1, 1.2, 1.2, 2.0, 12, RUST); LK.solidBox(x + 6, x + 8, z - 2, z, G + 3 * FH, G + 3 * FH + 2);
    // the pool: its coping, its tiled sides, the last of the rain in the deep end
    const px0 = p.wx + 1 - 7.5, px1 = p.wx + 1 + 7.5, pz0 = p.wz + 4.5, pz1 = p.wz + 12; for (const s of [[px0 - 0.8, px1 + 0.8, pz0 - 0.8, pz0], [px0 - 0.8, px1 + 0.8, pz1, pz1 + 0.8], [px0 - 0.8, px0, pz0, pz1], [px1, px1 + 0.8, pz0, pz1]]) { K.box((s[0] + s[1]) / 2, G + 0.0, (s[2] + s[3]) / 2, s[1] - s[0], 0.16, s[3] - s[2], CONC); LK.deck(s[0], s[1], s[2], s[3], G + 0.08); }
    K.quad([px0, G, pz0], [px0, 0.3, pz0], [px1, 0.3, pz0], [px1, G, pz0], AQUA); K.quad([px1, G, pz1], [px1, 0.3, pz1], [px0, 0.3, pz1], [px0, G, pz1], AQUA); K.quad([px0, G, pz1], [px0, 0.3, pz1], [px0, 0.3, pz0], [px0, G, pz0], AQUA); K.quad([px1, G, pz0], [px1, 0.3, pz0], [px1, 0.3, pz1], [px1, G, pz1], AQUA); K.quad([px0, 1.17, pz1], [px1 - 2, 0.47, pz1], [px1 - 2, 0.47, pz0], [px0, 1.17, pz0], [0.17, 0.25, 0.24]); K.quad([px1 - 6, 0.68, pz1], [px1, 0.68, pz1], [px1, 0.68, pz0], [px1 - 6, 0.68, pz0], [0.030, 0.048, 0.020]);
    for (const q of [[px0, pz0, px0 + 0.01, pz1], [px1 - 0.01, pz0, px1, pz1]]) LK.solidBox(q[0] - 0.1, q[2] + 0.1, q[1], q[3], 0, G - 0.7); LK.flight(K, { groundAt: function () { return 1.1; } }, px0, pz1 - 1.0, G + 0.08, "x", 1, 1.2, CONC, false, { run: 0.3, rise: 0.2 });
    // the bar: four posts and half a roof
    const bx = p.wx - 26, bz = p.wz + 16, bg = T.groundAt(bx, bz); for (const a of [-1, 1]) for (const b of [-1, 1]) { K.cyl(bx + a * 2.4, bg - 0.4, bz + b * 2.0, 0.12, 0.10, a > 0 && b > 0 ? 1.6 : 3.0, 6, WOOD_D); LK.solidBox(bx + a * 2.4 - 0.15, bx + a * 2.4 + 0.15, bz + b * 2 - 0.15, bz + b * 2 + 0.15, bg, bg + 2.4); } const ap = [bx - 0.3, bg + 4.2, bz], c4 = [[bx - 3.4, bg + 2.4, bz + 2.9], [bx + 3.4, bg + 0.9, bz + 2.9], [bx + 3.4, bg + 2.3, bz - 2.9], [bx - 3.4, bg + 2.4, bz - 2.9]]; for (let i = 0; i < 4; i++) { if (i === 1) continue; K.tri(c4[i], c4[(i + 1) % 4], ap, THATCH); K.tri(c4[(i + 1) % 4], c4[i], ap, WOOD_D); } wall(bx - 1.8, bx + 1.8, bz - 0.35, bz + 0.35, bg, bg + 1.05, WOOD_G); K.box(bx, bg + 1.1, bz, 4.0, 0.08, 0.95, WOOD); for (const s of [-1.1, 0.2, 1.3]) { K.cyl(bx + s, bg, bz + 1.0, 0.05, 0.05, 0.72, 6, RUST); K.cyl(bx + s, bg + 0.7, bz + 1.0, 0.19, 0.19, 0.07, 10, WOOD); p.seats.push([bx + s, bg, bz + 1.0, PI, 0.77]); }
    for (let i = 0; i < 4; i++) { const lx = p.wx - 8 + i * 5.2, lz = p.wz + 17.5 + (i & 1), g = T.groundAt(lx, lz); if (i === 2) { K.box(lx, g + 0.25, lz, 0.66, 0.08, 1.9, WHITE, { rz: 1.2 }); continue; } K.box(lx, g + 0.32, lz + 0.35, 0.66, 0.07, 1.3, WHITE); K.box(lx, g + 0.58, lz - 0.55, 0.66, 0.07, 0.75, WHITE, { rx: -0.8 }); for (const a of [-0.28, 0.28]) for (const b of [-0.2, 0.9]) K.box(lx + a, g + 0.15, lz + b, 0.05, 0.3, 0.05, WHITE); p.seats.push([lx, g, lz + 0.35, 0, 0.35]); }
    // the jetty: sound, then a gap, then what is left of the head of it
    let jz = p.wz + 40; for (; jz < p.wz + 140; jz++) if (T.groundAt(p.wx + 8, jz) < 0.1) break; const jx = p.wx + 8, JY = 0.75;
    for (const s of [[jz - 3, jz + 22], [jz + 27.5, jz + 40]]) { const n = Math.round((s[1] - s[0]) / 0.42); for (let i = 0; i < n; i++) { const h = CBZ.hash01(i, s[0], 0xa5); if (h > 0.9) continue; K.box(jx, JY - 0.04, s[0] + (i + 0.5) * 0.42, 2.2, 0.08, 0.36, [WOOD_G[0] * (0.75 + 0.4 * h), WOOD_G[1] * (0.75 + 0.4 * h), WOOD_G[2] * (0.75 + 0.4 * h)]); } LK.deck(jx - 1.1, jx + 1.1, s[0], s[1], JY); for (const a of [-0.8, 0.8]) K.box(jx + a, JY - 0.18, (s[0] + s[1]) / 2, 0.12, 0.2, s[1] - s[0], WOOD_D); for (let q = s[0] + 3; q < s[1]; q += 4) for (const a of [-1.05, 1.05]) { const g = T.groundAt(jx + a, q); if (g < JY - 0.3) K.cyl(jx + a, g - 0.6, q, 0.12, 0.1, JY - g + 1.2 * CBZ.hash01(q, a, 0xa6), 6, WOOD_D); } }
    for (let i = 0; i < 3; i++) { const g = T.groundAt(jx, jz + 24 + i * 1.4); K.cyl(jx + (i & 1 ? 1 : -1), g - 0.5, jz + 23.6 + i * 1.4, 0.12, 0.09, -g + 0.4 + 0.5 * i, 6, WOOD_D); }
    const lx = jx + 1.1, lz = jz + 37; for (const s of [-0.24, 0.24]) K.beam([lx + 0.12, SEA - 1.5, lz + s], [lx + 0.12, JY + 0.8, lz + s], 0.05, 0.05, WOOD_D); for (let y = SEA - 1.3; y < JY; y += 0.3) K.box(lx + 0.12, y, lz, 0.05, 0.05, 0.46, WOOD_G); p.ladders.push({ x: lx + 0.12, z: lz, nx: 1, nz: 0, y0: SEA - 1.4, y1: JY, stand: 0.4, top: { x: lx - 0.7, z: lz }, bottom: { x: lx + 0.9, z: lz } });
    for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 34 + 34 * CBZ.hash01(i, 8, 0xa7), qx = p.wx + Math.cos(a) * r, qz = p.wz + Math.sin(a) * r, g = T.groundAt(qx, qz); if (g < 0.4 || (Math.abs(qx - x) < 20 && qz > z - 11 && qz < p.wz + 15) || Math.abs(qx - jx) < 3) continue; palm(K, qx, g, qz, 6 + 3 * CBZ.hash01(i, 9, 0xa7), 1.0 + 2.4 * CBZ.hash01(i, 10, 0xa7), a, i % 7 === 3); LK.solidBox(qx - 0.22, qx + 0.22, qz - 0.22, qz + 0.22, g, g + 3); }
    p.air = { x: p.wx + 30, z: p.wz + 60, r: 24, h: 12 };
  }

  /* ---- THE HOLLOW: the cave, the beach, the chest -------------------------------- */
  function hollow(p, K, T) {
    const x = p.wx, z = p.wz, U = [-8.5, -6.5, -5, -4, -2.6, -1.2, 0, 1.2, 2.6, 4, 5, 6.5, 8.5], arch = function (u, t) { const w = 4.3 + 0.35 * Math.sin(t * 0.7), q = Math.abs(u) / w; return q >= 1 ? -5.2 : 1.1 + 3.4 * Math.sqrt(1 - q * q) + 0.5 * vn(u + 30, t * 0.3, 0xb1); };
    const S = []; for (let t = 30; t < 96; t += 4) { const top = U.map(function (u) { return hollowRing(u, -t) + 0.25; }), mid = Math.min(top[5], top[6], top[7]); if (t < HI - 1) { S.push({ t: t, top: U.map(function (u, i) { return Math.max(6.2, top[i] * 0.55); }) }); continue; } if (mid < 6.4) break; S.push({ t: t, top: top }); }
    const Q = function (s, i, under) { return [x + U[i], under ? arch(U[i], s.t) : s.top[i], z - s.t]; };
    const shade = function (k, a, b) { const g = 0.8 + 0.4 * CBZ.hash01(a, b, 0xb2); return [k[0] * g, k[1] * g, k[2] * g]; };
    for (let j = 0; j + 1 < S.length; j++) for (let i = 0; i + 1 < U.length; i++) { const a = S[j], b = S[j + 1]; K.quad(Q(a, i), Q(a, i + 1), Q(b, i + 1), Q(b, i), shade(LIME, i, j)); K.quad(Q(b, i, 1), Q(b, i + 1, 1), Q(a, i + 1, 1), Q(a, i, 1), shade(i < 3 || i > 8 ? LIME_D : [0.10, 0.095, 0.08], i, j + 40)); }
    for (const e of [0, S.length - 1]) for (let i = 0; i + 1 < U.length; i++) { const s = S[e], A = Q(s, i), B = Q(s, i + 1), C = Q(s, i + 1, 1), D = Q(s, i, 1); if (e) K.quad(B, A, D, C, shade(LIME, i, 90)); else K.quad(A, B, C, D, shade(LIME, i, 91)); }
    for (let j = 0; j + 1 < S.length; j++) { const a = S[j], b = S[j + 1], y = Math.min(a.top[6], b.top[6]); for (let q = -1; q <= 1; q++) LK.deck(x + q * 3 - 1.5, x + q * 3 + 1.5, z - b.t, z - a.t, (a.top[6 + q * 3] + b.top[6 + q * 3]) / 2); LK.solidBox(x - 4.6, x + 4.6, z - b.t, z - a.t, 4.6, y - 0.4); for (const s of [-1, 1]) LK.solidBox(x + s * 6.3 - 1.9, x + s * 6.3 + 1.9, z - b.t, z - a.t, -6, Math.max(4.6, y - 1.2)); }
    // the inner cliff, solid: you go round it by the sea or down it by falling
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, off = Math.abs(Math.atan2(Math.sin(a - 1.5 * PI), Math.cos(a - 1.5 * PI))), r = HI * (1 + 0.09 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a)) + 3.2; if (off < 0.26) continue; const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r, top = hollowRing(Math.cos(a) * r, Math.sin(a) * r); LK.solidBox(cx - 2.9, cx + 2.9, cz - 2.9, cz + 2.9, -6, top - 1.6); }
    // boulders at the foot of it, and at the mouth outside
    for (let i = 0; i < 22; i++) { const a = i * 0.29 + 0.1, r = HI * 0.94, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r, s = 1 + 1.5 * CBZ.hash01(i, 1, 0xb3); if (Math.sin(a) < -0.86) continue; K.rock(cx, T.groundAt(cx, cz) + s * 0.25, cz, s, s * 0.8, s, i & 1 ? LIME : LIME_D, i); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) K.rock(x + s * (7 + 2.2 * i), -1.0, z - HO + 3 - i * 2.5, 2.4 - 0.3 * i, 1.8, 2.2, i & 1 ? WETR : LIME_D, 50 + i + s);
    for (let i = 0; i < 6; i++) { const a = 0.5 + i * 0.42, r = 21 + 5 * CBZ.hash01(i, 2, 0xb4), qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r, g = T.groundAt(qx, qz); palm(K, qx, g, qz, 6.5 + 3 * CBZ.hash01(i, 3, 0xb4), 2.6, a + PI + 1, false); LK.solidBox(qx - 0.22, qx + 0.22, qz - 0.22, qz + 0.22, g, g + 3); }
    // somebody's fire, long out, two logs to sit on; a boat drawn up; a chest
    const fx = x - 6, fz = z + 14, fg = T.groundAt(fx, fz); for (let i = 0; i < 9; i++) K.rock(fx + Math.cos(i * 0.7) * 0.6, fg + 0.06, fz + Math.sin(i * 0.7) * 0.6, 0.18, 0.15, 0.18, LIME_D, i); K.cyl(fx, fg - 0.02, fz, 0.5, 0.45, 0.06, 9, IRON); for (let i = 0; i < 4; i++) K.beam([fx + Math.cos(i) * 0.4, fg + 0.06, fz + Math.sin(i) * 0.4], [fx - Math.cos(i) * 0.2, fg + 0.22, fz - Math.sin(i) * 0.2], 0.08, 0.08, IRON);
    for (const s of [-1, 1]) { K.beam([fx - 0.9, fg + 0.2, fz + s * 1.7], [fx + 0.9, fg + 0.22, fz + s * 1.75], 0.38, 0.38, WOOD_G); p.seats.push([fx, fg, fz + s * 1.7, s > 0 ? PI : 0, 0.40]); }
    const bx = x + 7, bz = z + 11.5, bg = T.groundAt(bx, bz); K.push(bx, bg + 0.28, bz, 0.5); for (let i = 0; i < 8; i++) { const f0 = -1 + i / 4, f1 = f0 + 0.25, w = function (f) { return 0.72 * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.abs(f), 2.4))); }; for (const s of [-1, 1]) { const A = [s * w(f0) * 0.55, -0.22, f0 * 1.9], B2 = [s * w(f1) * 0.55, -0.22, f1 * 1.9], C2 = [s * w(f1), 0.28, f1 * 1.95], D2 = [s * w(f0), 0.28, f0 * 1.95]; K.quad(A, B2, C2, D2, i & 1 ? WOOD : WOOD_G); K.quad(D2, C2, B2, A, WOOD_D); } K.quad([-w(f0) * 0.55, -0.2, f0 * 1.9], [w(f0) * 0.55, -0.2, f0 * 1.9], [w(f1) * 0.55, -0.2, f1 * 1.9], [-w(f1) * 0.55, -0.2, f1 * 1.9], WOOD_D); K.quad([-w(f1) * 0.55, -0.2, f1 * 1.9], [w(f1) * 0.55, -0.2, f1 * 1.9], [w(f0) * 0.55, -0.2, f0 * 1.9], [-w(f0) * 0.55, -0.2, f0 * 1.9], WOOD_D); } for (const q of [-0.8, 0.5]) K.box(0, 0.12, q, 1.2, 0.05, 0.24, WOOD_G); K.pop(); LK.solidBox(bx - 0.9, bx + 0.9, bz - 1.6, bz + 1.6, bg - 0.2, bg + 0.45);
    const cx = x + 14, cz = z + 17, cg = T.groundAt(cx, cz); p.boxes.push({ x: cx, y: cg - 0.12, z: cz, face: PI + 0.7, cash: [900, 700], look: "chest" });
    for (let i = 0; i < 6; i++) { const a = 0.4 + i * 1.03; p.perch.push({ x: x + Math.cos(a) * 52, y: hollowRing(Math.cos(a) * 52, Math.sin(a) * 52), z: z + Math.sin(a) * 52 }); } p.air = { x: x, z: z, r: 46, h: 34 };
  }

  /* ---- BUILT AT THE BOOT ------------------------------------------------------------ */
  const BUILD = { rock: rock, combs: combs, resort: resort, hollow: hollow };
  let boxM = null;
  function boxMesh(B) {
    // a chest or a steel locker, its lid on its own hinge
    const g = new THREE.Group(), K = CBZ.isleKit(), L = CBZ.isleKit(), st = B.look === "locker", c = st ? [0.10, 0.12, 0.11] : WOOD, b = st ? IRON : [0.10, 0.075, 0.04];
    K.box(0, 0.24, 0, 0.9, 0.48, 0.55, c); for (const s of [-0.36, 0.36]) K.box(s, 0.24, 0, 0.07, 0.5, 0.58, b); K.box(0, 0.485, 0, 0.78, 0.01, 0.43, [0.015, 0.012, 0.01]);
    if (st) L.box(0, 0.04, 0.275, 0.92, 0.08, 0.57, c); else { L.box(0, 0.05, 0.275, 0.92, 0.1, 0.57, c); L.box(0, 0.13, 0.275, 0.92, 0.08, 0.38, c); } for (const s of [-0.36, 0.36]) L.box(s, 0.09, 0.275, 0.07, st ? 0.1 : 0.17, 0.59, b); L.box(0, 0.0, 0.57, 0.12, 0.14, 0.04, [0.30, 0.22, 0.08]);
    const body = K.mesh("isle-box"), lid = L.mesh("isle-box-lid"); lid.position.set(0, 0.48, -0.275); g.add(body); g.add(lid); g.position.set(B.x, B.y, B.z); g.rotation.y = B.face; B.lid = lid; B.key = (B.x - ST.O.x | 0) + "," + (B.z - ST.O.z | 0); B.open = false; B.t = 0; return g;
  }
  function boot(root, origin, sea) {
    if (ST.on) leave();
    ST.on = true; ST.root = new THREE.Group(); ST.root.name = "isles-wild"; root.add(ST.root); ST.sea = sea; ST.O = origin;
    for (const p of PLACES) {
      p.wx = origin.x + p.x; p.wz = origin.z + p.z; p.ladders = []; p.beds = []; p.seats = []; p.lamps = []; p.boxes = []; p.perch = []; p.air = null; p.beacon = null; p.attached = false; p.climbs = null; p.props = null;
    }
    const T = { groundAt: function (x, z) { const y = groundAt(x, z); return y == null ? -DEEP : y; } };
    for (const p of PLACES) {
      const t0 = performance.now();
      try {
        const K = CBZ.isleKit(); K.push(p.wx, 0, p.wz, 0); land(p, K); K.pop(); caught(p, function () { BUILD[p.id](p, K, T); });
        const m = K.mesh("isles-wild-" + p.id); m.matrixAutoUpdate = false; m.updateMatrix(); ST.root.add(m); p.mesh = m; p.tris = K.n();
        for (const B of p.boxes) ST.root.add(boxMesh(B));
        if (p.lamps.length && CBZ.isleLamps) CBZ.isleLamps(p.lamps, ST.root);
        if (p.beacon && CBZ.isleBeacon) CBZ.isleBeacon(p.beacon);
      } catch (e) { console.error("[isles wild " + p.id + "]", e); }
      p.ms = performance.now() - t0;
    }
  }
  function attach(p) {
    if (p.attached) return; p.attached = true;
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(p.solids.slice()); if (CBZ.platformAddMany) CBZ.platformAddMany(p.floors.slice());
    for (const B of p.boxes) { if (!B.solid) B.solid = { minX: B.x - 0.42, maxX: B.x + 0.42, minZ: B.z - 0.42, maxZ: B.z + 0.42, y0: B.y, y1: B.y + 0.5, ref: null }; } if (p.boxes.length && CBZ.colliderAddMany) CBZ.colliderAddMany(p.boxes.map(function (B) { return B.solid; }));
    p.climbs = CBZ.climb && CBZ.climb.add ? p.ladders.map(function (l) { return CBZ.climb.add(Object.assign({ mode: MODE, tag: "isle-wild", name: p.id }, l)); }) : [];
    p.props = []; for (const b of p.beds) if (CBZ.propRegisterBed) p.props.push(CBZ.propRegisterBed(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], null)); for (const s of p.seats) if (CBZ.propRegisterSeat) p.props.push(CBZ.propRegisterSeat(s[0], s[1], s[2], s[3], "bench", null, { cushion: s[4] }));
  }
  function detach(p) {
    if (!p.attached) return; p.attached = false;
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(new Set(p.solids.concat(p.boxes.map(function (B) { return B.solid; })))); if (CBZ.platformRemoveMany) CBZ.platformRemoveMany(new Set(p.floors));
    if (CBZ.climb && CBZ.climb.remove) for (const l of p.climbs || []) CBZ.climb.remove(l); if (CBZ.propUnregister) CBZ.propUnregister(p.props || []); p.climbs = p.props = null;
  }
  function leave() {
    if (!ST.on) return; for (const p of PLACES) { detach(p); p.mesh = null; p.solids = p.floors = null; }
    if (ST.root) { ST.root.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); if (ST.root.parent) ST.root.parent.remove(ST.root); }
    ST.on = false; ST.root = ST.sea = ST.field = ST.near = null;
  }
  // what is taken is taken: the wallet outlives you here, so an opened box stays
  // open through a death and through a saved game (world/isles_save.js)
  function books() { const L = CBZ.game.isleBoxes || {}; for (const p of PLACES) for (const B of p.boxes) if (B.lid && B.open !== !!L[B.key]) { B.open = !B.open; B.t = B.open ? 1 : 0; B.lid.rotation.x = B.open ? -1.9 : 0; } }

  /* ---- AS YOU PASS -------------------------------------------------------------------- */
  let beat = 0;
  CBZ.onUpdate(4.6, function (dt) {
    if (!ST.on || !CBZ.game || CBZ.game.mode !== MODE) return;
    for (const p of PLACES) for (const B of p.boxes) if (B.open && B.t < 1) { B.t = Math.min(1, B.t + dt / 0.55); const u = B.t; B.lid.rotation.x = -1.9 * (1 - Math.pow(1 - u, 3)) + 0.12 * Math.sin(u * PI) * u; }
    beat -= dt; if (beat > 0) return; beat = 0.3;
    books(); const P = CBZ.player && CBZ.player.pos; if (!P) return; let best = null, bd = 1e9;
    for (const p of PLACES) { const d = Math.hypot(P.x - p.wx, P.z - p.wz) - p.R; if (d < bd) { bd = d; best = p; } if (d < 320) attach(p); else if (d > 520) detach(p); }
    // the sea learns the nearest shore (one baked field at a time, so the island's gives way while it is out of sight of the shallows)
    const want = best && bd < 420 ? best : null;
    if (want !== ST.field && ST.sea) {
      if (want && CBZ.waterBakeField && CBZ.waterSetField) { const f = CBZ.waterBakeField({ cx: want.wx, cz: want.wz, half: want.R + 60, size: CBZ.deviceClass === "phone" ? 128 : 256, seaY: SEA, groundAt: function (x, z) { const y = groundAt(x, z); return y == null ? -DEEP : y; } }); if (f) { CBZ.waterSetField(ST.sea, f); ST.field = want; } }
      else if (!want) { ST.field = null; const A = CBZ.surv && CBZ.surv.arena; if (A && A.bakeShoreField && CBZ.waterSetField) { const f = A.bakeShoreField(); if (f) CBZ.waterSetField(ST.sea, f); } else if (CBZ.waterClearField) CBZ.waterClearField(ST.sea); }
    }
    ST.near = want;
  });

  function boxAt(x, z) { if (!ST.on || !CBZ.game || CBZ.game.mode !== MODE) return null; const P = CBZ.player.pos; for (const p of PLACES) { if (!p.attached) continue; for (const B of p.boxes) if (!B.open && Math.hypot(x - B.x, z - B.z) < 1.7 && Math.abs(P.y - B.y) < 1.4) return B; } return null; }
  function open(B) {
    if (!B || B.open) return 0; B.open = true; const G = CBZ.game; (G.isleBoxes || (G.isleBoxes = {}))[B.key] = 1; const n = Math.round(B.cash[0] + B.cash[1] * CBZ.hash01(B.x, B.z, 0xc1));
    if (CBZ.sfxAt) CBZ.sfxAt("door", B.x, B.z, { volume: 0.7, y: B.y }); else if (CBZ.sfx) CBZ.sfx("door");
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else CBZ.game.cash = (CBZ.game.cash || 0) + n; if (CBZ.sfx) CBZ.sfx("coin"); return n;
  }
  let wired = false;
  CBZ.onAlways(10.8, function () { const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true; I.registerZone({ id: "isle-box", islands: true, kind: "isle-box", thumb: "last", near: 1.7, radius: 1.7, prio: 16, driving: false, find: boxAt, options: [{ id: "isle-box-open", thumb: true, slot: "e", label: function () { return "Open"; }, onSelect: function (B) { open(B || boxAt(CBZ.player.pos.x, CBZ.player.pos.z)); } }] }); });

  CBZ.islesWild = { groundAt: groundAt, places: PLACES, boot: boot, leave: leave, open: open, attach: attach, detach: detach, state: ST };
})();

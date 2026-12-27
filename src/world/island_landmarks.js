/* ============================================================
   world/island_landmarks.js — WHAT ONE ISLAND HAS AND NO OTHER.

   The thing you name an island by, standing where its plan put it
   (world/archipelago_map.js land.marks), built by the island's own slices
   (world/disaster_arena.js) and gone with it:

     fort    Port Royal: a stone battery on the west foothill, looking over
             the sea road. Its guns are laid and loaded: fire one and the
             ball goes where the gun points (world/isles_sea.js counts the
             hulls it can hit; a splash is a real splash)
     mast    Highgate: the signal mast and the lookout on the sugarloaf
     stilts  Palm Cay: bungalows on stilts down a boardwalk in the lagoon:
             a bed under the thatch (city/propuse.js: lie down, sleep), a
             ladder off every deck into the water (systems/climb.js)
     stacks  Ironworks: three brick stacks and the furnace hall; the smoke
             leans with the wind (world/isles_weather.js draws it, from as
             far off as you can see the island)
     chapel  Saint Anne: the white chapel on the top terrace, pews and all,
             and a bell you can ring

   The same marks are in the far form, as the same boxes, so what you steer
   for is what you find.
     CBZ.islandLandmarks.steps(ctx)   a generator, inside the island's build
     CBZ.islandLandmarks.far(T)       [{x0,x1,z0,z1,y0,y1,wall,roof}]
     CBZ.islandLandmarks.smoke(T)     [{x, y, z, kind, size}]
     CBZ.islandLandmarks.place(T)     the marks with their world places
   T is the island's terrain record {plan, hills, groundAt, ...}.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.isleKit) return;
  const THREE = window.THREE;
  const PI = Math.PI;
  const MODE = "archipelago";

  const STONE = [0.150, 0.138, 0.118], STONE_D = [0.095, 0.088, 0.076], COPE = [0.215, 0.200, 0.172], IRON = [0.030, 0.031, 0.034];
  const WOOD = [0.160, 0.105, 0.058], WOOD_L = [0.260, 0.190, 0.115], WOOD_D = [0.070, 0.046, 0.028], THATCH = [0.215, 0.155, 0.078], THATCH_D = [0.130, 0.092, 0.046];
  const LIME = [0.66, 0.635, 0.575], REDP = [0.40, 0.050, 0.035], BRICK = [0.215, 0.092, 0.058], BRICK_D = [0.135, 0.060, 0.042], RUST = [0.180, 0.080, 0.040], STEEL = [0.085, 0.088, 0.092];
  const TILE = [0.330, 0.110, 0.060], LINEN = [0.62, 0.60, 0.55], CANVAS = [0.50, 0.46, 0.36], DARK = [0.020, 0.020, 0.022];

  /* ---- WHERE THEY STAND ------------------------------------------------- */
  function place(T) {
    if (T._marks) return T._marks;
    const P = T.plan, L = P && P.land, out = [];
    if (!L || !L.marks) return (T._marks = out);
    for (const m of L.marks) {
      const o = { kind: m.kind, x: P.cx + (m.u || 0) * P.K, z: P.cz + (m.v || 0) * P.K, K: P.K };
      if (m.kind === "fort") { const h = T.hills[1]; o.x = h.x; o.z = h.z; o.y = T.groundAt(h.x, h.z) + 0.35; }
      else if (m.kind === "mast") { const h = T.hills[0]; o.x = h.x; o.z = h.z; o.y = T.groundAt(h.x, h.z) + 0.1; }
      else if (m.kind === "stilts") {
        const g = P.lagoon; if (!g) continue;
        o.x = g.x + 20; o.y = T.oceanY + 1.5;
        // from the town's side of the lagoon out over the water, north
        let z = g.z + g.r * 1.6; for (; z > g.z; z -= 1) if (T.groundAt(o.x, z) < o.y - 0.25) break;
        o.z = z + 2; o.len = 66;
      } else o.y = T.groundAt(o.x, o.z);
      if (m.kind === "chapel") o.y += 0.45;
      out.push(o);
    }
    return (T._marks = out);
  }
  function stackSpots(m) { return [[-17, -9, 50], [-8, -11.5, 42], [1, -9, 46]].map(function (s) { return { x: m.x + s[0], z: m.z + s[1], h: s[2] }; }); }
  function far(T) {
    const out = [];
    const b = function (x, z, w, d, y0, y1, c, r) { out.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y0, y1: y1, wall: c, roof: r || c }); };
    for (const m of place(T)) {
      if (m.kind === "fort") { b(m.x, m.z, 24, 18, m.y - 9, m.y + 1.3, STONE, STONE_D); b(m.x - 9, m.z + 6, 5, 5, m.y, m.y + 5.5, STONE, STONE_D); b(m.x + 7, m.z - 5, 6, 4.6, m.y, m.y + 3.4, STONE, TILE); }
      else if (m.kind === "mast") b(m.x, m.z, 1.8, 1.8, m.y, m.y + 30, REDP);
      else if (m.kind === "stacks") { for (const s of stackSpots(m)) b(s.x, s.z, 4, 4, m.y, m.y + s.h, BRICK, DARK); b(m.x + 9, m.z + 4, 30, 17, m.y, m.y + 14, RUST, STEEL); }
      else if (m.kind === "chapel") { b(m.x, m.z, 8, 15, m.y - 4, m.y + 6.6, LIME, TILE); b(m.x, m.z + 9, 4, 4, m.y, m.y + 13.5, LIME, TILE); }
      else if (m.kind === "stilts") for (const h of huts(m)) b(h.x, h.z, 7.4, 7.4, m.y + 0.2, m.y + 5.0, THATCH, THATCH);
    }
    if (CBZ.islesSea && CBZ.islesSea.pierFar) for (const q of CBZ.islesSea.pierFar(T)) out.push(q);
    return out;
  }
  function smoke(T) {
    const out = [];
    for (const m of place(T)) if (m.kind === "stacks") for (const s of stackSpots(m)) out.push({ x: s.x, y: m.y + s.h, z: s.z, kind: "coal", size: 1 });
    const V = T.hills && T.hills[0], P = T.plan;
    // a volcano that is awake, over its own crater
    if (P && P.land && V && (!V.form || V.form === "volcano")) out.push({ x: V.x, y: V.peak - 2, z: V.z, kind: "steam", size: 2.6 });
    return out;
  }
  function huts(m) {
    const out = [];
    for (let i = 0; i < 6; i++) { const s = i & 1 ? 1 : -1; out.push({ x: m.x + s * 9.2, z: m.z - 21 - (i >> 1) * 15 - (s > 0 ? 6 : 0), s: s }); }
    return out;
  }

  /* ---- THE BUILDERS ------------------------------------------------------ */
  function solidBox(x0, x1, z0, z1, y0, y1) { CBZ.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y0, y1: y1, ref: null }); }
  function deck(x0, x1, z0, z1, top, ramp) { const p = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: top }; if (ramp) p.ramp = ramp; CBZ.platforms.push(p); return p; }
  // a flight from a deck's edge at height Y down to wherever the ground
  // comes up to meet it, going `dir` along `axis`
  // (o: {run, rise} for a steeper one, {end}: the height it stops at if the
  // ground has not come up by then, {thin}: open treads on strings)
  function flight(K, T, x, z, Y, axis, dir, w, c, parapet, o) {
    const RUN = o && o.run || 0.32, RISE = o && o.rise || 0.175, END = o && o.end != null ? o.end : -1e9, ux = axis === "x" ? dir : 0, uz = axis === "z" ? dir : 0;
    let n = 0;
    for (; n < 140; n++) { const g = T.groundAt(x + ux * (n + 1) * RUN, z + uz * (n + 1) * RUN); if (g >= Y - (n + 1) * RISE - 0.05 || Y - (n + 1) * RISE <= END + 0.02) break; }
    n = Math.max(1, n + 1);
    for (let i = 0; i < n; i++) {
      const cx = x + ux * (i + 0.5) * RUN, cz = z + uz * (i + 0.5) * RUN, top = Y - (i + 1) * RISE;
      const g = Math.min(T.groundAt(cx, cz), top) - 0.5, h = o && o.thin ? 0.16 : Math.max(0.3, top - g);
      K.box(cx, top - h / 2, cz, axis === "x" ? RUN : w, h, axis === "x" ? w : RUN, i & 1 ? c : [c[0] * 0.93, c[1] * 0.93, c[2] * 0.93]);
    }
    const L = n * RUN, ex = x + ux * L, ez = z + uz * L, y1 = Y - n * RISE;
    const r = axis === "x" ? { axis: "x", x0: x, x1: ex, y0: Y, y1: y1 } : { z0: z, z1: ez, y0: Y, y1: y1 };
    deck(Math.min(x, ex) - (axis === "x" ? 0 : w / 2), Math.max(x, ex) + (axis === "x" ? 0 : w / 2), Math.min(z, ez) - (axis === "z" ? 0 : w / 2), Math.max(z, ez) + (axis === "z" ? 0 : w / 2), Y, r);
    if (parapet) for (const s of [-1, 1]) {
      const px = axis === "x" ? 0 : s * (w / 2 + 0.14), pz = axis === "x" ? s * (w / 2 + 0.14) : 0;
      K.beam([x + px, Y + 0.42, z + pz], [ex + px, y1 + 0.42, ez + pz], 0.24, 0.9, c);
    }
    return { n: n, x: ex, z: ez, y: y1 };
  }
  // a level stone platform on uneven ground, its walls battered down into it
  function podium(K, T, x, z, w, d, Y, c, lipGap) {
    let lo = Y;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) lo = Math.min(lo, T.groundAt(x + (i / 8 - 0.5) * (w + 2), z + (j / 8 - 0.5) * (d + 2)));
    const dn = Y - lo + 1.2, b = dn * 0.10, a = w / 2, e = d / 2, c2 = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
    const top = [[-a, 0, e], [a, 0, e], [a, 0, -e], [-a, 0, -e]], bot = [[-a - b, -dn, e + b], [a + b, -dn, e + b], [a + b, -dn, -e - b], [-a - b, -dn, -e - b]];
    K.push(x, Y, z, 0);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, rows = Math.max(1, Math.round(dn / 1.1));
      for (let r = 0; r < rows; r++) {
        const f0 = r / rows, f1 = (r + 1) / rows, mix = function (p, q, f) { return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; };
        const t = 0.9 + 0.2 * ((r * 7 + i * 3) % 5) / 4;
        K.quad(mix(top[i], bot[i], f1), mix(top[j], bot[j], f1), mix(top[j], bot[j], f0), mix(top[i], bot[i], f0), [c2[0] * t, c2[1] * t, c2[2] * t]);
      }
    }
    K.quad(top[0], top[1], top[2], top[3], c);
    K.pop();
    deck(x - a, x + a, z - e, z + e, Y);
    solidBox(x - a, x + a, z - e, z + e, Y - dn, Y - 0.12);
    return dn;
  }

  const GUNS = [];             // the guns of whichever fort is standing
  function fort(T, m, ctx) {
    const K = CBZ.isleKit(), Y = m.y, W = 24, D = 18, x = m.x, z = m.z;
    podium(K, T, x, z, W, D, Y, STONE);
    // the parapet: waist-high merlons with a gun in each embrasure on the
    // sea sides (west, south, north), a gate to the east
    const guns = [];
    const wall = function (ax, az, bx, bz, holes) {
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, th = 0.9;
      const cuts = holes.slice().sort(function (p, q) { return p - q; }); let t = 0;
      const seg = function (t0, t1, h, col) {
        if (t1 - t0 < 0.05) return;
        const cx = ax + ux * (t0 + t1) / 2, cz = az + uz * (t0 + t1) / 2, wx = Math.abs(ux) > 0.5 ? t1 - t0 : th, wz = Math.abs(ux) > 0.5 ? th : t1 - t0;
        K.box(cx, Y + h / 2, cz, wx, h, wz, col); K.box(cx, Y + h + 0.06, cz, wx + 0.12, 0.12, wz + 0.12, COPE);
        solidBox(cx - wx / 2, cx + wx / 2, cz - wz / 2, cz + wz / 2, Y - 0.2, Y + h + 0.1);
      };
      for (const c of cuts) { seg(t, c - 0.75, 1.35, STONE); seg(c - 0.75, c + 0.75, 0.45, STONE_D); t = c + 0.75; }
      seg(t, L, 1.35, STONE);
    };
    const a = W / 2 - 0.45, e = D / 2 - 0.45;
    wall(x - a, z - e, x - a, z + e, [5, 9, 13]);
    wall(x - a, z + e, x + a, z + e, [9.5, 14, 18.5]);
    wall(x - a, z - e, x + a, z - e, [7, 12]);
    wall(x + a, z - e, x + a, z - 1.6, []); wall(x + a, z + 1.6, x + a, z + e, []);
    for (const g of [[-a, -e + 5, PI], [-a, -e + 9, PI], [-a, -e + 13, PI], [-a + 9.5, e, PI / 2], [-a + 14, e, PI / 2], [-a + 18.5, e, PI / 2], [-a + 7, -e, -PI / 2], [-a + 12, -e, -PI / 2]]) {
      const ang = g[2], ux = Math.cos(ang), uz = Math.sin(ang), gx = x + g[0] - ux * 1.5, gz = z + g[1] - uz * 1.5;
      // the carriage (garrison: stepped cheeks on four trucks) and the tube
      K.push(gx, Y, gz, Math.atan2(ux, uz));       // local +z down the bore
      for (const s of [-1, 1]) { K.box(s * 0.36, 0.52, -0.1, 0.13, 0.52, 1.5, WOOD_D); K.box(s * 0.36, 0.84, 0.25, 0.13, 0.24, 0.7, WOOD_D); for (const q of [-0.62, 0.5]) { K.push(s * 0.5, 0.24, q, 0); K.beam([-0.07, 0, 0], [0.07, 0, 0], 0.42, 0.42, WOOD); K.pop(); } }
      K.box(0, 0.36, -0.55, 0.62, 0.12, 0.3, WOOD_D); K.box(0, 0.40, 0.5, 0.62, 0.14, 0.2, WOOD_D);
      for (const s of [[-1.0, 0.24, -0.35, 0.23], [-0.35, 0.225, 0.35, 0.20], [0.35, 0.195, 1.35, 0.15], [1.35, 0.185, 1.5, 0.18]]) K.beam([0, 0.98 + s[0] * 0.05, s[0]], [0, 0.98 + s[2] * 0.05, s[2]], s[1] * 1.85, s[1] * 1.85, IRON);
      K.beam([0, 0.93, -1.0], [0, 0.92, -1.2], 0.14, 0.14, IRON);
      K.pop();
      const G = { x: gx, y: Y + 1.05, z: gz, ux: ux, uz: uz, bx: gx - ux * 1.9, bz: gz - uz * 1.9, ready: 0, kick: 0 };
      guns.push(G);
      solidBox(gx - 0.75, gx + 0.75, gz - 0.75, gz + 0.75, Y, Y + 1.1);
      // the shot, racked beside it
      for (let i = 0; i < 3; i++) K.rock(gx - ux * 0.6 - uz * (0.95 + i * 0.22), Y + 0.1, gz - uz * 0.6 + ux * (0.95 + i * 0.22), 0.13, 0.13, 0.13, IRON, i);
    }
    // the sentry's turret on the sea corner, the magazine by the gate, the staff
    const tx = x - a + 1.6, tz = z + e - 1.6;
    K.cyl(tx, Y, tz, 1.75, 1.6, 3.6, 12, STONE, { cap: false, a0: 0.35, sweep: PI * 2 - 1.0, inside: STONE_D });
    K.cyl(tx, Y + 2.3, tz, 1.69, 1.62, 1.35, 12, STONE, { cap: false, inside: STONE_D });
    K.cyl(tx, Y + 3.6, tz, 1.95, 0.05, 1.9, 12, TILE, { base: true });
    solidBox(tx - 1.7, tx - 1.1, tz - 1.7, tz + 1.7, Y, Y + 3.6); solidBox(tx - 1.7, tx + 1.7, tz + 1.1, tz + 1.7, Y, Y + 3.6);
    const mx = x + 7.4, mz = z - 5.6;
    K.box(mx, Y + 1.3, mz - 1.95, 6, 2.6, 0.5, STONE); K.box(mx - 2.75, Y + 1.3, mz, 0.5, 2.6, 4.4, STONE); K.box(mx + 2.75, Y + 1.3, mz, 0.5, 2.6, 4.4, STONE);
    for (const s of [-1, 1]) K.box(mx + s * 1.75, Y + 1.3, mz + 1.95, 2.3, 2.6, 0.5, STONE);
    K.box(mx, Y + 2.35, mz + 1.95, 1.3, 0.5, 0.5, STONE_D); K.gable(mx, Y + 2.6, mz, 6.6, 1.5, 5.2, TILE, STONE);
    for (let i = 0; i < 5; i++) { K.cyl(mx - 2 + i * 0.95, Y, mz - 1.2, 0.33, 0.33, 0.85, 9, WOOD, { top: WOOD_L }); K.cyl(mx - 2 + i * 0.95, Y + 0.25, mz - 1.2, 0.36, 0.36, 0.08, 9, IRON); }
    solidBox(mx - 3, mx + 3, mz - 2.2, mz - 0.8, Y, Y + 2.6); solidBox(mx - 3, mx - 2.5, mz - 2.2, mz + 2.2, Y, Y + 2.6); solidBox(mx + 2.5, mx + 3, mz - 2.2, mz + 2.2, Y, Y + 2.6);
    for (const s of [-1, 1]) solidBox(mx + s * 1.75 - 1.15, mx + s * 1.75 + 1.15, mz + 1.7, mz + 2.2, Y, Y + 2.6);
    K.cyl(x + 1, Y, z + 1, 0.11, 0.06, 11.5, 8, LIME); K.cyl(x + 1, Y, z + 1, 0.7, 0.6, 0.45, 8, STONE);
    // a bench looking west
    bench(K, x - 6.2, Y, z - 1.0, -PI / 2, STONE, ctx);
    flight(K, T, x + W / 2, z, Y, "x", 1, 3.0, COPE, true);
    const mesh = K.mesh("island-fort"); ctx.root.add(mesh);
    // the flag: its own small cloth, flown by the wind
    const fg = new THREE.PlaneGeometry(3.0, 1.8, 12, 3); fg.translate(1.5, 0, 0);
    { const n = fg.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const u = fg.attributes.position.getX(i) / 3, v = fg.attributes.position.getY(i) / 1.8 + 0.5, k = Math.abs(u - 0.4) < 0.09 || Math.abs(v - 0.5) < 0.18 ? [0.62, 0.60, 0.55] : [0.030, 0.075, 0.170]; c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; } fg.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
    const fm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); fm.name = "island-fort-flag";
    const flag = new THREE.Mesh(fg, fm); flag.name = "island-fort-flag"; flag.position.set(x + 1, Y + 10.4, z + 1); flag.userData.dynamic = true; ctx.root.add(flag);
    const base = fg.attributes.position.array.slice();
    if (CBZ.onUpdate) CBZ.onUpdate(48.41, function (dt) {
      if (!ctx.root.visible || !CBZ.game || CBZ.game.mode !== MODE) return;
      for (const G of guns) { G.ready = Math.max(0, G.ready - dt); }
      const c = CBZ.camera; if (!c || Math.hypot(c.position.x - x, c.position.z - z) > 420) return;
      const w = CBZ.weatherWind ? CBZ.weatherWind() : null, sp = w ? w.speed : 4, t = (CBZ.now || 0) / 1000;
      flag.rotation.y = w ? Math.atan2(-w.z, w.x) : 0;
      const A = fg.attributes.position, lift = Math.min(1, sp / 7);
      for (let i = 0; i < A.count; i++) {
        const u = base[i * 3] / 3, v = base[i * 3 + 1];
        A.array[i * 3] = base[i * 3] * (0.55 + 0.45 * lift);
        A.array[i * 3 + 2] = Math.sin(u * 7 - t * (3 + sp * 0.9)) * 0.28 * u * (0.3 + 0.7 * lift);
        A.array[i * 3 + 1] = v - (1 - lift) * u * 1.7 + Math.sin(u * 5 - t * 4) * 0.05 * u;
      }
      A.needsUpdate = true;
    });
    ctx.guns.push.apply(ctx.guns, guns);
  }
  function bench(K, x, y, z, face, c, ctx) {
    K.push(x, y, z, face);        // local +z the way you look
    K.box(0, 0.43, 0, 1.6, 0.08, 0.46, c); for (const s of [-1, 1]) K.box(s * 0.6, 0.2, 0, 0.16, 0.4, 0.4, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]);
    K.pop();
    ctx.seats.push({ x: x, y: y, z: z, face: face, h: 0.47 });
  }

  function mast(T, m, ctx) {
    const K = CBZ.isleKit(), Y = m.y + 0.5, x = m.x, z = m.z;
    podium(K, T, x, z, 13, 10, Y, COPE);
    // the lattice: four legs drawn in to a point, braces in bays, day-marked
    const H = 30, w0 = 1.5, w1 = 0.35, bays = 12;
    for (let i = 0; i < bays; i++) {
      const y0 = Y + H * i / bays, y1 = Y + H * (i + 1) / bays, a = w0 + (w1 - w0) * i / bays, b = w0 + (w1 - w0) * (i + 1) / bays, c = (i >> 1) & 1 ? LIME : REDP;
      const L = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        const p = L[k], q = L[(k + 1) % 4];
        K.beam([x - 3 + p[0] * a, y0, z + p[1] * a], [x - 3 + p[0] * b, y1, z + p[1] * b], 0.13, 0.13, c);
        K.beam([x - 3 + (k & 1 ? p[0] * a : q[0] * a), y0, z + (k & 1 ? p[1] * a : q[1] * a)], [x - 3 + (k & 1 ? q[0] * b : p[0] * b), y1, z + (k & 1 ? q[1] * b : p[1] * b)], 0.06, 0.06, c);
        K.beam([x - 3 + p[0] * b, y1, z + p[1] * b], [x - 3 + q[0] * b, y1, z + q[1] * b], 0.06, 0.06, c);
      }
    }
    solidBox(x - 4.6, x - 1.4, z - 1.6, z + 1.6, Y, Y + 3);
    for (const d of [[0.9, 0.3, 21], [-0.8, 0.5, 24]]) K.cyl(x - 3 + d[0], Y + d[2], z + d[1], 0.75, 0.75, 0.35, 12, LIME);
    ctx.lamps.push({ x: x - 3, y: Y + H + 0.3, z: z, r: 0.22, rgb: [1, 0.06, 0.03], blink: 1.6 });
    // the equipment hut, the rail round the lookout, two benches out to sea
    K.box(x + 4.4, Y + 1.25, z - 3.2, 3.2, 2.5, 2.6, LIME); K.box(x + 4.4, Y + 2.56, z - 3.2, 3.5, 0.14, 2.9, STEEL); K.box(x + 4.4, Y + 1.0, z - 1.88, 0.9, 2.0, 0.06, STEEL);
    solidBox(x + 2.8, x + 6, z - 4.5, z - 1.9, Y, Y + 2.6);
    const rail = function (ax, az, bx, bz) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.6));
      for (let i = 0; i <= n; i++) K.box(ax + (bx - ax) * i / n, Y + 0.55, az + (bz - az) * i / n, 0.06, 1.1, 0.06, STEEL);
      for (const h of [0.55, 1.08]) K.beam([ax, Y + h, az], [bx, Y + h, bz], 0.05, 0.05, STEEL);
      solidBox(Math.min(ax, bx) - 0.06, Math.max(ax, bx) + 0.06, Math.min(az, bz) - 0.06, Math.max(az, bz) + 0.06, Y, Y + 1.1);
    };
    rail(x - 6.3, z - 4.8, x + 6.3, z - 4.8); rail(x - 6.3, z - 4.8, x - 6.3, z + 4.8); rail(x + 6.3, z - 4.8, x + 6.3, z + 4.8); rail(x + 1.6, z + 4.8, x + 6.3, z + 4.8); rail(x - 6.3, z + 4.8, x - 1.6, z + 4.8);
    bench(K, x + 4.6, Y, z + 0.6, PI / 2, WOOD, ctx); bench(K, x + 0.6, Y, z - 3.9, PI, WOOD, ctx);
    flight(K, T, x, z + 5, Y, "z", 1, 2.6, COPE, false);
    ctx.root.add(K.mesh("island-mast"));
  }

  function stilts(T, m, ctx) {
    const K = CBZ.isleKit(), Y = m.y, x = m.x, z0 = m.z, z1 = m.z - m.len, sea = T.oceanY;
    const plank = function (ax, bx, az, bz, along) {
      // boards laid across the walk, a finger's gap, on two bearers
      const n = Math.round((along === "z" ? bz - az : bx - ax) / 0.5);
      for (let i = 0; i < n; i++) {
        const t = 0.86 + 0.28 * ((i * 37 + (az | 0)) % 7) / 6, c = [WOOD_L[0] * t, WOOD_L[1] * t, WOOD_L[2] * t];
        if (along === "z") K.box((ax + bx) / 2, Y - 0.04, az + (i + 0.5) * (bz - az) / n, bx - ax, 0.08, (bz - az) / n - 0.03, c);
        else K.box(ax + (i + 0.5) * (bx - ax) / n, Y - 0.04, (az + bz) / 2, (bx - ax) / n - 0.03, 0.08, bz - az, c);
      }
      deck(ax, bx, az, bz, Y);
    };
    const pile = function (px, pz, up) { const g = T.groundAt(px, pz); if (g > Y - 0.2) return; K.cyl(px, g - 0.6, pz, 0.12, 0.10, Y - g + 0.5 + (up || 0), 6, WOOD_D); };
    plank(x - 1.1, x + 1.1, z1, z0, "z");
    for (const s of [-0.8, 0.8]) K.box(x + s, Y - 0.18, (z0 + z1) / 2, 0.12, 0.2, z0 - z1, WOOD_D);
    for (let z = z0 - 3; z > z1; z -= 5) for (const s of [-1.0, 1.0]) pile(x + s, z, 0.9);
    for (const h of huts(m)) {
      const s = h.s, hx = h.x, hz = h.z, F = 4.6;                     // deck half-size
      // the link, the deck round the room, its piles
      const lx0 = s > 0 ? x + 1.1 : hx + F, lx1 = s > 0 ? hx - F : x - 1.1;
      plank(lx0, lx1, hz - 0.7, hz + 0.7, "x"); plank(hx - F, hx + F, hz - F, hz + F, "z");
      for (const a of [-1, 0, 1]) for (const b of [-1, 1]) pile(hx + a * (F - 0.4), hz + b * (F - 0.4));
      // the room: posts, half walls of woven cane, a door to the link, the
      // sea side open, thatch hung low all round
      const R = 2.9, hy = 2.35, door = -s;
      for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(hx + a * R, Y + hy / 2, hz + b * R, 0.16, hy, 0.16, WOOD_D);
      const pane = function (ax, az, bx, bz, h2) {
        K.box((ax + bx) / 2, Y + h2 / 2, (az + bz) / 2, Math.max(0.08, Math.abs(bx - ax)), h2, Math.max(0.08, Math.abs(bz - az)), THATCH);
        solidBox(Math.min(ax, bx) - 0.06, Math.max(ax, bx) + 0.06, Math.min(az, bz) - 0.06, Math.max(az, bz) + 0.06, Y, Y + h2);
      };
      pane(hx - R, hz - R, hx + R, hz - R, hy); pane(hx - R, hz + R, hx + R, hz + R, 1.0);
      pane(hx + door * R, hz - R, hx + door * R, hz - 0.6, hy); pane(hx + door * R, hz + 0.6, hx + door * R, hz + R, hy);
      const ey = Y + hy - 0.25, E = R + 1.05, top = [hx, Y + hy + 2.55, hz], q = [[-E, E], [E, E], [E, -E], [-E, -E]];
      for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4], A = [hx + a[0], ey, hz + a[1]], B = [hx + b[0], ey, hz + b[1]];
        // two courses of thatch, the lower one hanging past the eave
        const mid = function (p, f) { return [p[0] + (top[0] - p[0]) * f, p[1] + (top[1] - p[1]) * f, p[2] + (top[2] - p[2]) * f]; };
        K.quad(A, B, mid(B, 0.52), mid(A, 0.52), THATCH); K.tri([mid(A, 0.46)[0], mid(A, 0.46)[1] + 0.14, mid(A, 0.46)[2]], [mid(B, 0.46)[0], mid(B, 0.46)[1] + 0.14, mid(B, 0.46)[2]], [top[0], top[1] + 0.1, top[2]], [THATCH[0] * 1.12, THATCH[1] * 1.12, THATCH[2] * 1.12]);
        K.quad([A[0], A[1] - 0.22, A[2]], [B[0], B[1] - 0.22, B[2]], B, A, THATCH_D); K.tri(B, A, top, THATCH_D);
      }
      // the bed against the north wall: a frame, a mattress, a pillow
      const by = 0.52, bz = hz - R + 1.2;
      K.box(hx, Y + 0.2, bz, 1.7, 0.28, 2.1, WOOD); K.box(hx, Y + 0.43, bz, 1.6, 0.2, 2.0, LINEN); K.box(hx, Y + 0.57, bz - 0.72, 1.1, 0.12, 0.4, LIME); K.box(hx, Y + 0.6, bz - 1.02, 1.7, 0.8, 0.08, WOOD_D); K.box(hx, Y + 0.545, bz + 0.55, 1.62, 0.04, 0.8, [0.10, 0.22, 0.24]);
      solidBox(hx - 0.85, hx + 0.85, bz - 1.05, bz + 1.05, Y, Y + 0.4);
      ctx.beds.push({ x: hx, y: Y, z: bz, hx: 0, hz: -1, len: 2.0, top: Y + by, kind: "bungalow bed" });
      // a lounger out on the sea side, a lantern by the door
      const ox = hx + s * 3.75; K.push(ox, Y, hz + 1.4, 0); K.box(0, 0.32, 0.3, 0.62, 0.06, 1.3, WOOD_L); K.box(0, 0.55, -0.62, 0.62, 0.06, 0.75, WOOD_L, { rx: -0.8 }); for (const a of [-0.26, 0.26]) for (const b of [-0.3, 0.85]) K.box(a, 0.15, b, 0.05, 0.3, 0.05, WOOD_D); K.pop();
      ctx.seats.push({ x: ox, y: Y, z: hz + 1.35, face: 0, h: 0.35 });
      ctx.lamps.push({ x: hx + door * (R + 0.15), y: Y + 1.95, z: hz + 0.85, r: 0.09, rgb: [1, 0.62, 0.25] });
      // the ladder off the sea-side deck, into the water
      const wx = hx + s * F, g = T.groundAt(wx + s * 0.5, hz - 1.5), rungs = Math.ceil((Y + 0.9 - sea + 1.4) / 0.3);
      for (const b of [-0.24, 0.24]) K.beam([wx + s * 0.12, Math.max(g, sea - 1.6), hz - 1.5 + b], [wx + s * 0.12, Y + 0.95, hz - 1.5 + b], 0.06, 0.06, WOOD_D);
      for (let i = 0; i < rungs; i++) { const y = sea - 1.4 + i * 0.3; if (y > Y + 0.05) break; K.box(wx + s * 0.12, y, hz - 1.5, 0.05, 0.05, 0.46, WOOD_L); }
      ctx.ladders.push({ x: wx + s * 0.12, z: hz - 1.5, nx: s, nz: 0, y0: Math.max(g, sea - 1.35), y1: Y, stand: 0.40, bottom: { x: wx + s * 0.8, z: hz - 1.5 }, top: { x: wx - s * 0.7, z: hz - 1.5 }, name: "bungalow", tag: "isle-stilts" });
    }
    ctx.root.add(K.mesh("island-stilts"));
  }

  function* stacks(T, m, ctx) {
    const K = CBZ.isleKit(), Y = m.y;
    for (const s of stackSpots(m)) {
      const g = T.groundAt(s.x, s.z) - 0.4;
      K.box(s.x, g + 1.4, s.z, 6.2, 3.6, 6.2, BRICK_D); K.box(s.x, g + 3.3, s.z, 6.6, 0.3, 6.6, COPE);
      const n = 11; for (let i = 0; i < n; i++) {
        const f0 = i / n, f1 = (i + 1) / n, r = function (f) { return 2.55 - 1.05 * f; };
        K.cyl(s.x, g + 3.4 + s.h * f0 * 0.93, s.z, r(f0), r(f1), s.h * 0.93 / n, 18, i % 4 === 3 ? BRICK_D : i > n - 3 ? [BRICK[0] * 0.45, BRICK[1] * 0.45, BRICK[2] * 0.5] : BRICK, { cap: false });
        if (i % 2) K.cyl(s.x, g + 3.3 + s.h * f0 * 0.93, s.z, r(f0) + 0.06, r(f0) + 0.06, 0.16, 18, IRON);
      }
      const ty = Y + s.h - 0.5; K.cyl(s.x, ty - 1.2, s.z, 1.5, 1.95, 1.0, 18, BRICK_D, { cap: false }); K.cyl(s.x, ty - 0.2, s.z, 1.95, 1.85, 0.6, 18, BRICK_D, { cap: false, inside: DARK }); K.cyl(s.x, ty - 1.6, s.z, 1.4, 1.4, 0.05, 14, DARK);
      solidBox(s.x - 3.1, s.x + 3.1, s.z - 3.1, s.z + 3.1, g, g + 3.4); solidBox(s.x - 2.0, s.x + 2.0, s.z - 2.0, s.z + 2.0, g + 3.4, g + 14);
      ctx.lamps.push({ x: s.x, y: ty + 0.7, z: s.z + 1.9, r: 0.2, rgb: [1, 0.07, 0.03], blink: 2.2 + s.h * 0.01 });
      yield 0;
    }
    // the furnace hall: steel frames, corrugated iron, both ends open, the
    // blast furnace standing up through the roof
    const hx = m.x + 9, hz = m.z + 4, W = 30, D = 17, H = 10.5, g = Y - 0.25;
    K.box(hx, g + 0.13, hz, W, 0.4, D, STEEL);
    deck(hx - W / 2, hx + W / 2, hz - D / 2, hz + D / 2, g + 0.33);
    for (let i = 0; i <= 5; i++) {
      const fx = hx - W / 2 + 0.3 + i * (W - 0.6) / 5;
      for (const s of [-1, 1]) { K.box(fx, g + H / 2, hz + s * (D / 2 - 0.2), 0.34, H, 0.34, IRON); K.beam([fx, g + H, hz + s * (D / 2 - 0.2)], [fx, g + H + 3.1, hz], 0.26, 0.4, IRON); solidBox(fx - 0.2, fx + 0.2, hz + s * (D / 2 - 0.2) - 0.2, hz + s * (D / 2 - 0.2) + 0.2, g, g + H); }
      K.beam([fx, g + H, hz - D / 2 + 0.2], [fx, g + H, hz + D / 2 - 0.2], 0.2, 0.3, IRON);
    }
    for (const s of [-1, 1]) {
      // the long walls, ribbed, a gap at head height all along for the heat
      for (let i = 0; i < 60; i++) { const t = 0.72 + 0.5 * ((i * 53) % 11) / 10, cx = hx - W / 2 + (i + 0.5) * W / 60, zz = hz + s * (D / 2 + (i & 1 ? 0.05 : 0)); const door = s > 0 && Math.abs(cx - hx) < 3; if (!door) K.box(cx, g + 1.9, zz, W / 60, 3.2, 0.06, [RUST[0] * t, RUST[1] * t, RUST[2] * t]); K.box(cx, g + 7.3, zz, W / 60, 6.0, 0.06, [RUST[0] * t * 0.9, RUST[1] * t * 0.9, RUST[2] * t]); }
      if (s < 0) solidBox(hx - W / 2, hx + W / 2, hz - D / 2 - 0.12, hz - D / 2 + 0.12, g, g + 3.5);
      else { solidBox(hx - W / 2, hx - 3, hz + D / 2 - 0.12, hz + D / 2 + 0.12, g, g + 3.5); solidBox(hx + 3, hx + W / 2, hz + D / 2 - 0.12, hz + D / 2 + 0.12, g, g + 3.5); }
      const a = [hx - W / 2 - 0.4, g + H - 0.1, hz + s * (D / 2 + 0.5)], b = [hx + W / 2 + 0.4, g + H - 0.1, hz + s * (D / 2 + 0.5)], c = [b[0], g + H + 3.2, hz + s * 1.3], d = [a[0], g + H + 3.2, hz + s * 1.3];
      if (s > 0) { K.quad(a, b, c, d, STEEL); K.quad(b, a, d, c, IRON); } else { K.quad(b, a, d, c, STEEL); K.quad(a, b, c, d, IRON); }
    }
    yield 0;
    K.box(hx, g + H + 4.1, hz, W + 0.8, 0.2, 4.2, STEEL); for (const s of [-1, 1]) for (let i = 0; i <= 8; i++) K.box(hx - W / 2 + i * W / 8, g + H + 3.6, hz + s * 1.5, 0.12, 1.0, 0.12, IRON);
    const fx = hx - 8, fz = hz;
    K.cyl(fx, g, fz, 3.1, 3.3, 3.2, 16, BRICK_D); K.cyl(fx, g + 3.2, fz, 3.3, 2.3, 6.4, 16, STEEL); K.cyl(fx, g + 9.6, fz, 2.3, 1.5, 4.4, 16, RUST); K.cyl(fx, g + 14, fz, 1.5, 1.5, 2.2, 14, IRON);
    for (const y of [2.6, 5.2, 7.8]) K.cyl(fx, g + y, fz, 3.45 - y * 0.08, 3.45 - y * 0.08, 0.22, 16, IRON);
    solidBox(fx - 3.0, fx + 3.0, fz - 3.0, fz + 3.0, g, g + 9);
    // the tap hole and the runner down the casting floor, live iron in it
    const Gk = CBZ.isleKit(); Gk.box(fx + 3.15, g + 0.75, fz, 0.25, 0.7, 0.8, [1, 0.42, 0.10]); Gk.box(fx + 7.2, g + 0.42, fz, 8, 0.05, 0.42, [1, 0.36, 0.07]); for (const q of [-1.5, 0, 1.5]) Gk.box(fx + 11.5, g + 0.43, fz + q, 1.1, 0.05, 1.0, [1, 0.30, 0.05]); Gk.box(fx + 10.95, g + 0.42, fz, 0.4, 0.05, 3.6, [1, 0.32, 0.06]);
    for (const s of [-1, 1]) K.box(fx + 7.2, g + 0.42, fz + s * 0.36, 8, 0.24, 0.22, STONE_D);
    const gm = new THREE.MeshBasicMaterial({ vertexColors: true }); gm.name = "island-furnace-glow";
    const gl = Gk.mesh("island-furnace-glow", gm); gl.castShadow = gl.receiveShadow = false; ctx.root.add(gl);
    if (CBZ.onUpdate) { let hurtT = 0; CBZ.onUpdate(48.42, function (dt) {
      if (!ctx.root.visible || !CBZ.game || CBZ.game.mode !== MODE) return;
      const t = (CBZ.now || 0) / 1000, k = 0.86 + 0.09 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 5.3 + 1); gm.color.setRGB(k, k * 0.97, k * 0.9);
      // live iron: whoever stands in the runner is burned
      const P = CBZ.player; hurtT -= dt;
      if (P && P.pos && !P.dead && hurtT <= 0 && P.pos.y < g + 0.75 && P.pos.y > g && P.pos.x > fx + 3.2 && P.pos.x < fx + 12 && Math.abs(P.pos.z - fz) < (P.pos.x > fx + 10.7 ? 2.1 : 0.3)) { hurtT = 0.5; if (CBZ.surv && CBZ.surv.hurt) CBZ.surv.hurt(CBZ.surv.playerActor, 14, { cause: "burned", fling: 1.5, fromX: fx, fromZ: fz }); if (CBZ.sfx) CBZ.sfx("hurt"); }
    }); }
    // the ore gantry, up from the pit side to the furnace throat
    const px = m.x - 24, pz = m.z - 20, py = T.groundAt(px, pz);
    K.beam([px, py + 1.2, pz], [fx, g + 15.6, fz - 0.5], 1.7, 0.5, RUST); K.beam([px, py + 1.65, pz], [fx, g + 16.05, fz - 0.5], 1.2, 0.12, IRON);
    for (const f of [0.3, 0.6]) { const sx = px + (fx - px) * f, sz = pz + (fz - 0.5 - pz) * f, sy = py + 1.2 + (g + 14.4 - py) * f, gy = T.groundAt(sx, sz) - 0.4; for (const s of [-1, 1]) K.beam([sx + s * 1.3, gy, sz - s * 0.9], [sx + s * 0.5, sy, sz - s * 0.3], 0.26, 0.26, IRON); solidBox(sx - 1.2, sx + 1.2, sz - 1.0, sz + 1.0, gy, gy + 2.4); }
    // the ore, in heaps at its foot
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 1.5 + i * 0.55, ox = px - 3 + Math.cos(a) * r, oz = pz + Math.sin(a) * r * 0.8; K.rock(ox, T.groundAt(ox, oz) + 0.2, oz, 1.5, 0.9, 1.4, RUST, 40 + i); }
    ctx.root.add(K.mesh("island-stacks"));
    ctx.sounds.push({ x: fx, z: fz, name: "furnace", r: 60 });
  }

  function chapel(T, m, ctx) {
    const K = CBZ.isleKit(), Y = m.y, x = m.x, z = m.z, W = 8, L = 15;
    podium(K, T, x, z + 1.4, W + 4, L + 9.4, Y, COPE);
    // the nave: lime-washed walls with three lancets a side, a tiled roof
    const H = 4.4, th = 0.4, wz0 = z - L / 2, wz1 = z + L / 2;
    for (const s of [-1, 1]) {
      const wx = x + s * (W / 2 - th / 2);
      let t = wz0;
      for (let i = 0; i < 3; i++) {
        const c = wz0 + L * (i + 0.7) / 3.4; K.box(wx, Y + H / 2, (t + c - 0.45) / 2, th, H, c - 0.45 - t, LIME); t = c + 0.45;
        K.box(wx, Y + 0.7, c, th, 1.4, 0.9, LIME); K.box(wx, Y + H - 0.45, c, th, 0.9, 0.9, LIME); K.box(wx + s * 0.12, Y + 1.42, c, th + 0.1, 0.1, 1.05, COPE);
      }
      K.box(wx, Y + H / 2, (t + wz1) / 2, th, H, wz1 - t, LIME);
      solidBox(wx - th / 2, wx + th / 2, wz0, wz1, Y - 0.1, Y + H);
    }
    K.box(x, Y + H / 2, wz0 + th / 2, W, H, th, LIME); solidBox(x - W / 2, x + W / 2, wz0, wz0 + th, Y - 0.1, Y + H);
    for (const s of [-1, 1]) { K.box(x + s * (W / 4 + 0.35), Y + H / 2, wz1 - th / 2, W / 2 - 0.7, H, th, LIME); solidBox(x + s * (W / 4 + 0.35) - W / 4 + 0.35, x + s * (W / 4 + 0.35) + W / 4 - 0.35, wz1 - th, wz1, Y - 0.1, Y + H); }
    K.box(x, Y + H - 0.7, wz1 - th / 2, 1.4, 1.4, th, LIME);
    K.gable(x, Y + H, z, L + 0.7, 2.3, W + 0.9, TILE, LIME, PI / 2);
    // the tower over the door: open below, the bell in its arches, a cross
    const tz = wz1 + 2.0, tw = 4.0, TH = 11;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { K.box(x + a * (tw / 2 - 0.35), Y + TH / 2, tz + b * (tw / 2 - 0.35), 0.7, TH, 0.7, LIME); solidBox(x + a * (tw / 2 - 0.35) - 0.35, x + a * (tw / 2 - 0.35) + 0.35, tz + b * (tw / 2 - 0.35) - 0.35, tz + b * (tw / 2 - 0.35) + 0.35, Y, Y + TH); }
    for (const a of [-1, 1]) { K.box(x + a * (tw / 2 - 0.2), Y + 5.6, tz, 0.35, 5.2, tw - 1.4, LIME); K.box(x, Y + 5.6, tz + a * (tw / 2 - 0.2), tw - 1.4, 5.2, 0.35, LIME); }
    K.box(x, Y + 8.3, tz, tw + 0.3, 0.25, tw + 0.3, COPE); K.box(x, Y + TH + 0.1, tz, tw + 0.5, 0.35, tw + 0.5, COPE);
    K.cyl(x, Y + TH + 0.25, tz, 2.75, 0.05, 2.6, 4, TILE, { a0: PI / 4 }); K.box(x, Y + TH + 3.5, tz, 0.12, 1.6, 0.12, IRON); K.box(x, Y + TH + 3.75, tz, 0.8, 0.12, 0.12, IRON);
    K.box(x, Y + 10.4, tz, tw - 0.8, 0.22, 0.22, WOOD_D);
    // pews down both sides, the altar, a lamp over it
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const pz = z + 3.2 - i * 2.1, px = x + s * 1.95; K.box(px, Y + 0.43, pz, 2.5, 0.07, 0.42, WOOD); K.box(px, Y + 0.72, pz + 0.24, 2.5, 0.62, 0.06, WOOD_D); for (const e of [-1.2, 1.2]) K.box(px + e, Y + 0.42, pz + 0.05, 0.07, 0.84, 0.5, WOOD_D);
      solidBox(px - 1.25, px + 1.25, pz + 0.18, pz + 0.3, Y, Y + 1.0); ctx.seats.push({ x: px, y: Y, z: pz, face: PI, h: 0.46 });
    }
    K.box(x, Y + 0.5, wz0 + 1.6, 2.4, 1.0, 0.9, COPE); K.box(x, Y + 1.03, wz0 + 1.6, 2.6, 0.08, 1.0, LINEN); K.box(x, Y + 2.7, wz0 + 0.46, 0.12, 1.7, 0.08, WOOD_D); K.box(x, Y + 3.05, wz0 + 0.46, 0.9, 0.12, 0.08, WOOD_D); solidBox(x - 1.2, x + 1.2, wz0 + 1.1, wz0 + 2.1, Y, Y + 1.0);
    for (const s of [-1, 1]) ctx.lamps.push({ x: x + s * 0.95, y: Y + 1.25, z: wz0 + 1.5, r: 0.05, rgb: [1, 0.72, 0.36] });
    ctx.lamps.push({ x: x, y: Y + 3.0, z: tz, r: 0.12, rgb: [1, 0.74, 0.42] });
    flight(K, T, x, z + 1.4 + (L + 9.4) / 2, Y, "z", 1, 3.0, COPE, false);
    bench(K, x + W / 2 + 1.2, Y, z - 2, PI / 2, COPE, ctx); bench(K, x - W / 2 - 1.2, Y, z - 2, -PI / 2, COPE, ctx);
    ctx.root.add(K.mesh("island-chapel"));
    // the bell, on its headstock: a rope to the foot of the tower
    const B = CBZ.isleKit(); B.cyl(0, -1.05, 0, 0.62, 0.42, 0.28, 14, [0.24, 0.15, 0.05], { cap: false, inside: [0.10, 0.06, 0.03] }); B.cyl(0, -0.77, 0, 0.42, 0.33, 0.5, 14, [0.27, 0.17, 0.055], { cap: false }); B.cyl(0, -0.27, 0, 0.33, 0.08, 0.18, 14, [0.27, 0.17, 0.055]); B.box(0, -1.05, 0, 0.09, 0.5, 0.09, IRON);
    const bell = B.mesh("island-chapel-bell"); bell.position.set(x, Y + 10.25, tz); bell.userData.dynamic = true; ctx.root.add(bell);
    const R = CBZ.isleKit(); R.box(0, -4.3, 0, 0.035, 8.6, 0.035, CANVAS); R.box(0, -8.35, 0, 0.07, 0.5, 0.07, REDP); const rope = R.mesh("island-chapel-rope"); rope.position.set(x + 0.55, Y + 9.6, tz); rope.userData.dynamic = true; ctx.root.add(rope);
    const S = { x: x + 0.55, y: Y, z: tz, bx: x, bz: tz, th: 0, om: 0, side: 0, ry: Y + 9.6 };
    ctx.bells.push(S);
    if (CBZ.onUpdate) CBZ.onUpdate(48.43, function (dt) {
      if (!ctx.root.visible || (Math.abs(S.th) < 0.002 && Math.abs(S.om) < 0.004)) return;
      // a pendulum with a clapper: it speaks each time it passes far enough over
      dt = Math.min(0.05, dt); S.om += (-9.81 / 1.15 * Math.sin(S.th) - 0.22 * S.om) * dt; S.th += S.om * dt;
      const sd = S.th > 0.34 ? 1 : S.th < -0.34 ? -1 : 0;
      if (sd && sd !== S.side) { S.side = sd; toll(S); } else if (!sd && Math.abs(S.th) < 0.1) S.side = 0;
      bell.rotation.z = S.th; rope.position.y = S.ry - Math.abs(Math.sin(S.th)) * 0.55;
    });
  }
  function toll(S) {
    const ac = CBZ.getAudioCtx && CBZ.getAudioCtx(), P = CBZ.player && CBZ.player.pos; if (!ac || !P || !CBZ.audioSfxBus) return;
    const d = Math.hypot(P.x - S.bx, P.z - S.bz), v = 0.5 / (1 + (d / 90) * (d / 90)); if (v < 0.004) return;
    const out = ac.createGain(), t = ac.currentTime + Math.min(3, d / 340); out.gain.value = v; out.connect(CBZ.audioSfxBus(S.bx, S.bz) || ac.destination);
    // the partials of a church bell: hum, prime, tierce, quint, nominal
    [[0.5, 0.5, 5.5], [1, 0.8, 4.2], [1.183, 0.5, 3.0], [1.506, 0.3, 2.2], [2, 0.55, 1.8], [2.51, 0.18, 1.0], [2.66, 0.14, 0.8]].forEach(function (p) {
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 392 * p[0]; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28 * p[1], t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]); o.connect(g); g.connect(out); o.start(t); o.stop(t + p[2] + 0.1);
    });
  }

  /* ---- THE BUILD --------------------------------------------------------- */
  const LIVE = { ctx: null };
  function* steps(o) {
    // o: {root, plan, hills, groundAt, oceanY}
    const T = o, L = o.plan && o.plan.land;
    if (!L || !L.marks || !L.marks.length) return null;
    const ctx = { root: o.root, seats: [], beds: [], ladders: [], lamps: [], guns: [], bells: [], sounds: [] };
    for (const m of place(T)) {
      if (m.kind === "fort") fort(T, m, ctx); else if (m.kind === "mast") mast(T, m, ctx); else if (m.kind === "stilts") stilts(T, m, ctx);
      else if (m.kind === "stacks") yield* stacks(T, m, ctx); else if (m.kind === "chapel") chapel(T, m, ctx);
      yield 0;
    }
    // where the ferry lies (world/isles_sea.js)
    if (CBZ.islesSea && CBZ.islesSea.pier) { CBZ.islesSea.pier(T, ctx); yield 0; }
    if (ctx.lamps.length && CBZ.isleLamps) CBZ.isleLamps(ctx.lamps, ctx.root);
    return ctx;
  }
  // joining the world with its island: what is registered, not drawn
  function attach(ctx) {
    if (!ctx || ctx.on) return; ctx.on = true;
    ctx.props = [];
    for (const s of ctx.seats) if (CBZ.propRegisterSeat) ctx.props.push(CBZ.propRegisterSeat(s.x, s.y, s.z, s.face, "bench", null, { cushion: s.h }));
    for (const b of ctx.beds) if (CBZ.propRegisterBed) ctx.props.push(CBZ.propRegisterBed(b.x, b.y, b.z, b.hx, b.hz, b.len, b.top, b.kind, null));
    ctx.climbs = CBZ.climb && CBZ.climb.add ? ctx.ladders.map(function (l) { return CBZ.climb.add(Object.assign({ mode: MODE }, l)); }) : [];
    LIVE.ctx = ctx;
  }
  function drop(ctx) {
    if (!ctx || !ctx.on) return; ctx.on = false;
    if (CBZ.climb && CBZ.climb.remove) for (const l of ctx.climbs || []) CBZ.climb.remove(l);
    if (ctx.props && CBZ.propUnregister) CBZ.propUnregister(ctx.props);
    ctx.props = null; ctx.climbs = null;
    if (LIVE.ctx === ctx) LIVE.ctx = null;
  }

  /* ---- WHAT YOU CAN DO THERE --------------------------------------------- */
  function live() { return CBZ.game && CBZ.game.mode === MODE && LIVE.ctx && LIVE.ctx.root.visible; }
  function gunAt(x, z) {
    if (!live()) return null; const P = CBZ.player.pos;
    for (const G of LIVE.ctx.guns) if (Math.hypot(x - G.bx, z - G.bz) < 1.5 && Math.abs(P.y + 1 - G.y) < 1.6) return G;
    return null;
  }
  const balls = [];
  let ballMesh = null;
  function fire(G) {
    if (!G || G.ready > 0) return;
    G.ready = 9;            // sponge, load, ram: nine seconds by yourself
    // the gun goes off, and the ball leaves the muzzle at its real speed
    const mx = G.x + G.ux * 1.6, mz = G.z + G.uz * 1.6;
    if (CBZ.cityExplosion) { try { CBZ.cityExplosion(mx + G.ux * 1.2, mz + G.uz * 1.2, { y: G.y, power: 0.32, radius: 1, noDamage: true, airburst: true, byPlayer: true, noWallCarve: true }); } catch (e) {} } else if (CBZ.sfx) CBZ.sfx("explosion");
    if (CBZ.isleSmokePuff) CBZ.isleSmokePuff(mx, G.y + 0.2, mz, G.ux * 9, 0.4, G.uz * 9, 14);
    if (CBZ.shake) CBZ.shake(0.5);
    if (CBZ.isleBirdsUp) CBZ.isleBirdsUp(G.x, G.z, 320);
    balls.push({ x: mx, y: G.y + 0.1, z: mz, vx: G.ux * 165, vy: 165 * 0.075, vz: G.uz * 165, t: 0 });
  }
  const _m4 = new THREE.Matrix4();
  if (CBZ.onUpdate) CBZ.onUpdate(48.44, function (dt) {
    if (!balls.length) { if (ballMesh && ballMesh.count) { ballMesh.count = 0; } return; }
    if (!CBZ.game || CBZ.game.mode !== MODE) { balls.length = 0; return; }
    if (!ballMesh) { ballMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshLambertMaterial({ color: 0x141518, name: "isle-shot" }), 8); ballMesh.frustumCulled = false; ballMesh.geometry._shared = true; }
    if (ballMesh.parent !== CBZ.scene) CBZ.scene.add(ballMesh);
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; let hit = false;
      const n = 4, h = Math.min(0.05, dt) / n;
      for (let k = 0; k < n && !hit; k++) {
        b.vy -= 9.81 * h; const q = 1 - 0.09 * h; b.vx *= q; b.vz *= q; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        const boat = CBZ.islesHullAt && CBZ.islesHullAt(b.x, b.y, b.z);
        if (boat) { hit = true; if (CBZ.islesHullShot) CBZ.islesHullShot(boat, b.x, b.y, b.z, 1); break; }
        const g = CBZ.archipelago ? CBZ.archipelago.groundAt(b.x, b.z) : -60, s = CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(b.x, b.z) : -0.8;
        if (b.y <= Math.max(g, s)) {
          hit = true;
          if (s > g) { if (CBZ.waterHit) CBZ.waterHit(b.x, s, b.z, { kind: "blast", mass: 60, speed: 60 }); }
          else if (CBZ.cityExplosion) { try { CBZ.cityExplosion(b.x, b.z, { y: g + 0.3, power: 0.4, radius: 3, byPlayer: true, cause: "cannon" }); } catch (e) {} }
        }
      }
      b.t += dt; if (hit || b.t > 22) { balls.splice(i, 1); continue; }
    }
    const c = Math.min(8, balls.length); for (let i = 0; i < c; i++) ballMesh.setMatrixAt(i, _m4.makeTranslation(balls[i].x, balls[i].y, balls[i].z)); ballMesh.count = c; ballMesh.instanceMatrix.needsUpdate = true;
  });
  function bellAt(x, z) { if (!live()) return null; const P = CBZ.player.pos; for (const B of LIVE.ctx.bells) if (Math.hypot(x - B.x, z - B.z) < 1.6 && Math.abs(P.y - B.y) < 1.5) return B; return null; }
  let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "isle-gun", islands: true, kind: "isle-gun", thumb: "last", near: 1.5, radius: 1.5, prio: 16, driving: false, find: gunAt,
      options: [{ id: "isle-gun-fire", thumb: true, slot: "e", label: function () { return "Fire"; }, canShow: function (G) { return !G || !(G.ready > 0); }, onSelect: function (G) { fire(G || gunAt(CBZ.player.pos.x, CBZ.player.pos.z)); } }] });
    I.registerZone({ id: "isle-bell", islands: true, kind: "isle-bell", thumb: "last", near: 1.6, radius: 1.6, prio: 14, driving: false, find: bellAt,
      options: [{ id: "isle-bell-ring", thumb: true, slot: "e", label: function () { return "Ring"; }, onSelect: function (B) { B = B || bellAt(CBZ.player.pos.x, CBZ.player.pos.z); if (B) { B.om += B.om >= 0 ? 1.7 : -1.7; if (CBZ.isleBirdsUp) CBZ.isleBirdsUp(B.x, B.z, 90); } } }] });
  }
  if (CBZ.onAlways) CBZ.onAlways(10.7, function () { if (!wired) wire(); });

  CBZ.islandLandmarks = { steps: steps, attach: attach, drop: drop, far: far, smoke: smoke, place: place, live: function () { return LIVE.ctx; }, fire: fire, balls: balls,
    kit: { podium: podium, flight: flight, solidBox: solidBox, deck: deck, bench: bench } };
})();

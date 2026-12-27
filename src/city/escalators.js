/* ============================================================
   city/escalators.js — escalators that carry you.

   Z-ALIGNED (a ramp record in CBZ.platforms rises along one axis). One lane:

     the machine   everything that does not move is one section, or a few,
                   swept along the path of the steps by the store fixture kit
                   (one mesh a finish): the skirt beside the steps, the deck
                   over the truss, the cladding down its side, the soffit, and
                   the handrail, which turns round the newels and goes home
                   under the deck. The glass is CBZ.addBreakableGlass.
     the steps     one InstancedMesh a lane. They come out from under the comb
                   plate level with the floor, rise into stairs, flatten and go
                   under the other comb. They are only moved while somebody is
                   near enough to see it.
     the ride      a CBZ.stairs flight under the feet, the balustrades as
                   walls, and the player carried at the speed of the steps.

   u is metres along the travel, from the foot of the incline (0) to its head
   (run); each landing's level steps lie FLAT metres beyond that.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const FLAT = 0.8, BLEND = 0.45, NEWEL = 1.35, R = 0.37;   // level steps, the bend's half length, the newel's centre beyond the incline, its radius
  const SPEED = 1.0;                                        // metres a second along the floor, steps and rider alike
  const NEAR2 = 55 * 55;
  const STEEL = 0xb4bac0, DARK = 0x5d646c, RUBBER = 0x121315, PLATE = 0x8d9399, YEL = 0xd8b02a;

  const escalators = [];

  // ---- ONE STEP: a cleated tread, its yellow edges, the riser under its nose ----
  let STEP = null;
  function step(width) {
    if (!STEP) {
      const c = document.createElement("canvas"); c.width = 256; c.height = 64;
      const x = c.getContext("2d");
      x.fillStyle = "#8b9197"; x.fillRect(0, 0, 256, 64);
      for (let i = 0; i < 256; i += 4) { x.fillStyle = "#34393f"; x.fillRect(i, 0, 2, 64); x.fillStyle = "#b3b9bf"; x.fillRect(i + 2, 0, 1, 64); }
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = 4; if ("colorSpace" in t) t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshPhongMaterial({ map: t, vertexColors: true, specular: 0x30343a, shininess: 30 });
      m._shared = true;
      STEP = { mat: m, geo: {} };
    }
    const key = width.toFixed(2);
    if (STEP.geo[key]) return STEP;
    // side outline from the back of the tread to its nose and down the riser: [z, y, shade]
    const P = [], N = [], U = [], C = [], hw = width / 2, D = 0.4, side = [[D, 0], [0.012, 0], [0, -0.012]];
    for (let i = 1; i <= 3; i++) side.push([0.02 * i * i / 9, -0.012 - i * 0.09]);
    const quad = function (a, b, x0, x1, u0, u1, col, lift) {
      const dz = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dz, dy) || 1, ny = -dz / L, nz = dy / L;     // outward: up over the tread, out of the riser
      const v = [[x0, a, u0], [x1, a, u1], [x1, b, u1], [x0, a, u0], [x1, b, u1], [x0, b, u0]];
      for (const q of v) { P.push(q[0], q[1][1] + ny * lift, q[1][0] + nz * lift); N.push(0, ny, nz); U.push(q[2], 0.5); C.push(col[0], col[1], col[2]); }
    };
    const grey = [1, 1, 1], low = [0.62, 0.63, 0.65], yel = [1.75, 1.4, 0.3];
    quad([D, 0], [D - 0.035, 0], -hw, hw, 0.0137, 0.0137, yel, 0.001);
    for (let i = 0; i + 1 < side.length; i++) quad(side[i], side[i + 1], -hw, hw, 0, 1, i ? low : grey, 0);
    for (const s of [-1, 1]) quad([D, 0], [0.012, 0], s < 0 ? -hw : hw - 0.045, s < 0 ? -hw + 0.045 : hw, 0.0137, 0.0137, yel, 0.0015);
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    G.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); G.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    G._shared = true;
    STEP.geo[key] = G;
    return STEP;
  }

  /* A section [[x, n], ...] swept along a path [[z, y], ...]: x across, n square
     to the path (up, for a level one). `shut` joins the section's ends. The
     normals are the section's own, so a level run and its bend shade as one. */
  function sweep(k, path, sec, color, kind, shut) {
    const n = path.length, P = [], N = [];
    const T = path.map(function (p, i) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; });
    const fwd = path[n - 1][0] >= path[0][0] ? 1 : -1;     // (n points up whichever way along z the path was written)
    const at = function (i, s) { const t = T[i], h = typeof s[1] === "function" ? s[1](i) : s[1]; return [s[0], path[i][1] + fwd * t[0] * h, path[i][0] - fwd * t[1] * h]; };
    const m = sec.length;
    for (let j = 0; j < (shut ? m : m - 1); j++) for (let i = 0; i + 1 < n; i++) {
      const A = sec[j], B = sec[(j + 1) % m], a = at(i, A), b = at(i, B), c = at(i + 1, B), d = at(i + 1, A);
      const nrm = function (q, r, s) { const u = [r[0] - q[0], r[1] - q[1], r[2] - q[2]], v = [s[0] - q[0], s[1] - q[1], s[2] - q[2]], w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(w[0], w[1], w[2]) || 1; return [w[0] / L, w[1] / L, w[2] / L]; };
      const f = fwd > 0 ? [a, d, c, a, c, b] : [a, c, d, a, b, c], w = nrm(f[0], f[1], f[2]);
      for (const v of f) { P.push(v[0], v[1], v[2]); N.push(w[0], w[1], w[2]); }
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    k.push(G, color, kind, 0, 0, 0);
  }

  // -------------------------------------------------------------------------
  // makeEscalator({ root, cx, cz, run, width, y0, riseY, up, dirZ })
  //   cx, cz   centre of the incline       run     its length along z
  //   width    the step's width            y0      the lower floor
  //   riseY    to the upper floor          dirZ    which z end is high
  //   up       which way it runs
  // -------------------------------------------------------------------------
  function makeEscalator(opts) {
    const root = opts.root, cx = opts.cx, cz = opts.cz;
    const run = Math.max(2, opts.run), width = opts.width || 1.0;
    const yLow = opts.y0 || 0, riseY = Math.max(0.5, opts.riseY || 4.0), yHigh = yLow + riseY;
    const dirZ = opts.dirZ < 0 ? -1 : 1, up = opts.up !== false, few = !!CBZ.isMobileDevice;
    const zLow = cz - dirZ * run / 2, zHigh = cz + dirZ * run / 2, slope = riseY / run, ang = Math.atan(slope);
    const Z = function (u) { return zLow + dirZ * u; };
    const H = function (u) {                                // the height of the steps over the lower floor
      const e = function (q) { return q <= -BLEND ? 0 : q >= BLEND ? q : (q + BLEND) * (q + BLEND) / (4 * BLEND); };
      return slope * (e(u) - e(u - run));
    };
    const grp = new THREE.Group(); grp.matrixAutoUpdate = false; root.add(grp);

    const KIT = CBZ.storeFixtureKit, k = KIT && KIT.create();
    const xi = width / 2 + 0.006, xg = width / 2 + 0.1, xo = width / 2 + 0.27, top = [];
    const us = [-NEWEL], bend = few ? 3 : 6;
    for (const c of [0, run]) for (let i = 0; i <= bend; i++) us.push(c - BLEND + i / bend * 2 * BLEND);
    us.push(run + NEWEL, 0.8 / Math.sin(ang), run - 1.9, run - 0.9); us.sort(function (a, b) { return a - b; });
    const path = us.map(function (u) { return [Z(u), yLow + H(u)]; });
    // how far under the steps the truss reaches: never below the lower floor, and its head no deeper than the upper one
    const deep = function (u) { return -Math.max(0.004, Math.min(0.8 - 0.44 * Math.max(0, Math.min(1, (u - run + 1.9) / 1.9)), H(u) * Math.cos(ang) - 0.004)); };
    const foot = function (i) { return deep(us[i]); };
    if (k) {
      k.frame(cx, 0, 0, 0);
      // the truss in one skin: skirt, deck, cladding, soffit, and the same up the other side
      for (const s of [-1, 1]) {
        const S = function (pts) { const q = pts.map(function (p) { return [p[0] * s, p[1]]; }); return s < 0 ? q : q.reverse(); };
        sweep(k, path, S([[xi, -0.24], [xi, 0.15]]).reverse(), DARK, "metal");
        sweep(k, path, S([[xi, 0.15], [xi + 0.035, 0.185], [xg - 0.02, 0.185], [xg - 0.02, 0.2], [xg + 0.02, 0.2], [xg + 0.02, 0.185], [xo - 0.012, 0.185], [xo, 0.173]]).reverse(), STEEL, "metal");
        sweep(k, path, S([[xo, 0.173], [xo, foot]]).reverse(), 0xa7adb3, "metal");
        // the cladding's joints
        for (let i = 1, nj = Math.max(2, Math.round(run / 1.4)); i < nj; i++) { const u = i / nj * run, h = 0.17 - deep(u); if (h > 0.25) k.box(s * (xo + 0.0005), yLow + H(u) + (0.17 - h / 2) * Math.cos(ang), Z(u) - dirZ * (0.17 - h / 2) * Math.sin(ang), 0.003, h, 0.008, 0x767d84, "metal", -dirZ * ang); }
        // the brush along the skirt, the deck's rounded ends
        sweep(k, path, S([[xi - 0.014, 0.055], [xi - 0.002, 0.07]]).reverse(), 0x1a1b1d, "solid");
        for (const e of [0, 1]) {
          const u = e ? run + NEWEL : -NEWEL, y = yLow + H(u), d = e ? dirZ : -dirZ;
          k.push(new THREE.CylinderGeometry((xo - xi) / 2, (xo - xi) / 2, 0.187, few ? 8 : 16, 1, false, -Math.PI / 2, Math.PI), STEEL, "metal", s * (xi + xo) / 2, y + 0.0935, Z(u), 0, d > 0 ? 0 : Math.PI, 0);
          // the glass goes round with the handrail: a half disc of it
          const half = new THREE.CircleGeometry(R - 0.012, few ? 8 : 16, -Math.PI / 2, Math.PI);
          for (const f of [1, -1]) { const q = half.clone(); q.rotateY(-Math.PI / 2 * f); if (f * d < 0) q.rotateY(Math.PI); k.push(q, 0xdcecf2, "glass", s * xg + f * 0.005 * (f * d < 0 ? -1 : 1), y + 0.2 + R, Z(u)); }
          half.dispose();
          // which way it runs, at the nose
          const go = (e === 0) === up;
          k.cyl(s * (xi + xo) / 2, y + 0.115, Z(u) + d * ((xo - xi) / 2 + 0.002), 0.026, 0.026, 0.008, CBZ.screens ? CBZ.screens.lamp(go ? 0x2fd070 : 0xe03028) : go ? 0x2fd070 : 0xe03028, "glow", Math.PI / 2, 0, 0, 14);
        }
        // the handrail: over the glass, round each newel and in under itself
        const rail = [], a = few ? 5 : 10, P = function (u, h) { const du = 0.01, s2 = (H(u + du) - H(u - du)) / (2 * du), L = Math.hypot(1, s2); return [Z(u) - dirZ * s2 / L * h, yLow + H(u) + h / L]; };
        for (let i = 0; i <= a; i++) { const t = -Math.PI / 2 - i / a * Math.PI; rail.push([Z(-NEWEL) + dirZ * Math.cos(t) * R, yLow + 0.2 + R + Math.sin(t) * R]); }
        for (const u of us) if (u > -NEWEL && u < run + NEWEL) rail.push(P(u, 0.2 + 2 * R));
        for (let i = 0; i <= a; i++) { const t = Math.PI / 2 - i / a * Math.PI; rail.push([Z(run + NEWEL) + dirZ * Math.cos(t) * R, yHigh + 0.2 + R + Math.sin(t) * R]); }
        const sec = few ? [[-0.036, -0.008], [-0.03, 0.02], [0.03, 0.02], [0.036, -0.008], [0.02, -0.016], [-0.02, -0.016]]
          : [[-0.026, -0.018], [-0.039, -0.008], [-0.041, 0.004], [-0.034, 0.017], [-0.018, 0.023], [0.018, 0.023], [0.034, 0.017], [0.041, 0.004], [0.039, -0.008], [0.026, -0.018]];
        hoop(k, rail, sec, s * xg, RUBBER);
        // fixed glass in the two bends (the breakable panes are flat)
        for (const c of [0, run]) { const q = path.filter(function (p, i) { return Math.abs(us[i] - c) <= BLEND + 1e-6; }); for (const f of [-1, 1]) sweep(k, q, f > 0 ? [[s * xg + 0.005, 0.2], [s * xg + 0.005, 0.19 + 2 * R]] : [[s * xg - 0.005, 0.19 + 2 * R], [s * xg - 0.005, 0.2]], 0xdcecf2, "glass"); }
      }
      sweep(k, path, [[xo, foot], [-xo, foot]], 0x868d94, "metal");
      // floor plates flush with the floor, the comb's teeth in the cleats, a yellow line before them
      for (const e of [0, 1]) {
        const y = (e ? yHigh : yLow), o = e ? dirZ : -dirZ, z0 = Z(e ? run + FLAT : -FLAT);
        k.box(0, y + 0.011, z0 + o * 0.72, width + 0.02, 0.018, 1.36, PLATE, "metal");
        for (let i = 0; i < (few ? 6 : 13); i++) k.box(0, y + 0.0212, z0 + o * (0.26 + i * (few ? 0.18 : 0.085)), width - 0.04, 0.0024, 0.03, 0x6d747b, "metal");
        k.box(0, y + 0.022, z0 + o * 0.12, width, 0.02, 0.16, 0xa7adb2, "metal"); k.box(0, y + 0.0325, z0 + o * 0.13, width, 0.002, 0.07, YEL, "gloss");
        const n = Math.round(width / (few ? 0.1 : 0.032)); for (let i = 0; i < n; i++) k.box(-width / 2 + (i + 0.5) * width / n, y + 0.018, z0 + o * 0.015, 0.012, 0.014, 0.07, 0xa7adb2, "metal", 0, 0, 0);
      }
      k.build(grp);
    }

    // ---- the balustrades' flat panes, which can be shot out ------------------
    if (CBZ.addBreakableGlass) for (const s of [-1, 1]) {
      const x = cx + s * xg, hG = 2 * R - 0.012, mid = 0.2 + hG / 2;
      const L = Math.hypot(run - 2 * BLEND, (run - 2 * BLEND) * slope), n = Math.max(2, Math.round(L / 1.7)), rx = -dirZ * ang;
      for (let i = 0; i < n; i++) {
        const u = BLEND + (i + 0.5) / n * (run - 2 * BLEND);
        CBZ.addBreakableGlass(grp, { world: true, x: x, y: yLow + H(u) + mid * Math.cos(ang), z: Z(u) - dirZ * mid * Math.sin(ang), w: 0.012, h: hG, d: L / n - 0.012, localRx: rx, solid: false, view: true });
      }
      for (const e of [0, 1]) CBZ.addBreakableGlass(grp, { world: true, x: x, y: (e ? yHigh : yLow) + mid, z: Z(e ? run + (NEWEL + BLEND) / 2 : -(NEWEL + BLEND) / 2), w: 0.012, h: hG, d: NEWEL - BLEND - 0.012, solid: false, view: true });
    }

    // ---- the steps ----------------------------------------------------------
    const S = step(width), span = run + 2 * FLAT + 0.8, N = Math.round(span / 0.4), pitch = span / N;
    const steps = new THREE.InstancedMesh(S.geo[width.toFixed(2)], S.mat, N);
    const m4 = new THREE.Matrix4(); if (dirZ < 0) m4.makeRotationY(Math.PI);
    for (let i = 0; i < N; i++) steps.setMatrixAt(i, m4);
    steps.receiveShadow = true; steps.matrixAutoUpdate = false; steps.frustumCulled = true;
    steps.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (yLow + yHigh) / 2, cz), Math.hypot(span / 2, riseY / 2, width) + 0.3);
    if (THREE.DynamicDrawUsage) steps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    grp.add(steps);

    // ---- the ride: a flight with its solid truss, the balustrades as walls ----
    let ramp = null;
    if (CBZ.stairs) {
      const f = CBZ.stairs.flight({
        bottom: { x: cx, y: yLow + 0.01, z: zLow }, top: { x: cx, y: yHigh, z: zHigh },
        width: width, overlap: 0.2, underside: true, kind: "escalator", owner: grp,
      });
      ramp = f && f.plat;
      const wall = function (u0, u1, y0, y1) {
        for (const s of [-1, 1]) {
          const c = { minX: cx + s * xg - 0.05, maxX: cx + s * xg + 0.05, minZ: Math.min(Z(u0), Z(u1)), maxZ: Math.max(Z(u0), Z(u1)), y0: y0, y1: y1, noStep: true };
          CBZ.colliders.push(c); if (f && f.cols) f.cols.push(c);
        }
      };
      for (let i = 0, n = Math.max(1, Math.ceil(run)); i < n; i++) wall(run * i / n, run * (i + 1) / n, yLow + riseY * i / n - 0.2, yLow + riseY * (i + 1) / n + 1.0);
      wall(-NEWEL - R, 0, yLow - 0.05, yLow + 0.94); wall(run, run + NEWEL + R, yHigh - 0.05, yHigh + 0.94);
    }

    const rec = {
      group: grp, ramp, width, yLow, yHigh, slope, zLow, zHigh, dirZ, up,
      footprint: { minX: cx - width / 2 - 0.18, maxX: cx + width / 2 + 0.18, minZ: Math.min(zLow, zHigh), maxZ: Math.max(zLow, zHigh) },
      carryZ: up ? dirZ : -dirZ,          // which way along z a rider standing still goes
      cx: cx, cz: cz, steps: steps, H: H, n: N, pitch: pitch, at: 0,
    };
    move(rec, 0);
    escalators.push(rec);
    return rec;
  }

  // the handrail's rubber: a small section carried round a path that doubles back on itself
  function hoop(k, path, sec, x, color) {
    const n = path.length, m = sec.length, P = [], N = [], T = [];
    for (let i = 0; i < n; i++) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; T.push([(b[0] - a[0]) / L, (b[1] - a[1]) / L]); }
    const flip = T[n >> 1][0] < 0 ? -1 : 1;                 // out of the loop, whichever way it runs
    const at = function (i, s) { return [x + s[0], path[i][1] + T[i][0] * flip * s[1], path[i][0] - T[i][1] * flip * s[1]]; };
    const no = sec.map(function (s, j) { const a = sec[(j + m - 1) % m], b = sec[(j + 1) % m], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(a[1] - b[1]) / L, (b[0] - a[0]) / L]; });
    const nr = function (i, j) { return [no[j][0], T[i][0] * flip * no[j][1], -T[i][1] * flip * no[j][1]]; };
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < m; j++) {
      const J = (j + 1) % m, q = [[i, j], [i, J], [i + 1, J], [i, j], [i + 1, J], [i + 1, j]];
      if (flip > 0) q.reverse();
      for (const e of q) { P.push.apply(P, at(e[0], sec[e[1]])); N.push.apply(N, nr(e[0], e[1])); }
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    k.push(G, color, "gloss", 0, 0, 0);
  }

  function move(e, d) {
    const span = e.n * e.pitch, a = e.steps.instanceMatrix.array;
    e.at = (e.at + d * (e.up ? 1 : -1)) % span; if (e.at < 0) e.at += span;
    for (let i = 0; i < e.n; i++) {
      let u = i * e.pitch + e.at; if (u >= span) u -= span;
      u -= FLAT + 0.4;
      a[i * 16 + 12] = e.cx; a[i * 16 + 13] = e.yLow + e.H(u + 0.2) + 0.012; a[i * 16 + 14] = e.zLow + e.dirZ * u;
    }
    e.steps.instanceMatrix.needsUpdate = true;
  }

  // an UP and a DOWN lane side by side, `gap` between their centres, landing on the floor at y0 + riseY
  function makeBank(opts) {
    const w = opts.width || 1.0, gap = opts.gap || w + 0.8, o = { root: opts.root, cz: opts.bankZ, run: opts.run || 9, width: w, y0: opts.y0 || 0, riseY: opts.riseY || 4.6, dirZ: opts.dirZ };
    return [-1, 1].map(function (s) { return makeEscalator(Object.assign({}, o, { cx: opts.bankX + s * gap / 2, up: s < 0 })); });
  }

  // the airport terminal publishes where its bank goes (city/island_airport.js)
  let built = false;
  function placeAll(A) {
    if (built || !A || !A.root) return;
    built = true;
    const e = A.airportTerminal && A.airportTerminal.escalator;
    if (!e) return;
    try {
      makeBank({ root: A.root, bankX: e.x, bankZ: e.z, run: e.run, riseY: e.riseY, width: e.width, gap: e.gap, dirZ: e.dirZ });
      // the sill between the head of the incline and the gate floor's own edge
      const zh = e.z + (e.dirZ < 0 ? -1 : 1) * e.run / 2, zb = zh + (e.dirZ < 0 ? -1 : 1) * 0.85, hw = (e.gap || e.width + 0.8) / 2 + e.width / 2 + 0.35;
      CBZ.platforms.push({ minX: e.x - hw, maxX: e.x + hw, minZ: Math.min(zh, zb), maxZ: Math.max(zh, zb), top: e.riseY });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    } catch (err) {
      if (window.console) console.error("[escalators] placement", err);
    }
  }

  CBZ.onUpdate(36.7, function (dt) {
    if (!g || g.mode !== "city") return;
    if (!built) {
      const A = CBZ.city && CBZ.city.arena;
      if (A && A.root && A.regions) placeAll(A);
      if (!built) return;
    }
    if (!escalators.length) return;
    if (dt > 0.1) dt = 0.1;
    const P = CBZ.player;
    if (!P || !P.pos) return;
    const px = P.pos.x, pz = P.pos.z, py = P.pos.y;
    let riding = P.dead || P.driving;
    for (let i = 0; i < escalators.length; i++) {
      const e = escalators[i], fp = e.footprint, dx = px - e.cx, dz = pz - e.cz;
      if (dx * dx + dz * dz > NEAR2) continue;
      move(e, SPEED * dt);
      if (riding || px < fp.minX || px > fp.maxX || pz < fp.minZ || pz > fp.maxZ) continue;
      const h = function (z) { const t = (z - e.zLow) / (e.zHigh - e.zLow); return e.yLow + Math.max(0, Math.min(1, t)) * (e.yHigh - e.yLow); };
      const y = h(pz);
      if (py < y - 0.6 || py > y + 1.6) continue;
      // carried on top of the player's own walking, never past the ends
      P.pos.z = Math.max(fp.minZ + 0.05, Math.min(fp.maxZ - 0.05, pz + e.carryZ * SPEED * dt));
      P.pos.y = Math.max(P.pos.y, h(P.pos.z));
      riding = true;
    }
  });

  CBZ.cityEscalators = function () { return escalators; };
  if (CBZ.streamBus) CBZ.streamBus(escalators, "escalators");     // (a freed district's go with it)
  CBZ.escalatorBank = CBZ.makeEscalatorBank = makeBank;           // the lab turntable
  CBZ.makeEscalator = makeEscalator;
})();

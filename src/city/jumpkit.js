/* ============================================================
   city/jumpkit.js: CBZ.jumpKit, WHAT ONE JUMPS WITH.

   Shapes only: how they fly is city/bailout.js. Three things, each made the way the real one is sewn.

   THE CANOPY   a ram-air wing: nine cells between ten ribs, open along the nose, each one blown up between its seams; lines from
                four rows of tabs down to two pairs of risers, a slider that comes down them, brake lines to the hands, and the
                little pilot chute that pulled it out, trailing behind. `shape` gives it any state between a rag on a string and
                a wing: how far it is open, how far each hand has pulled its brake.
   THE RIG      the container on the back with two parachutes in it (entities/wornkit.js, kind `chutepack`) and the leg straps.
   THE SUIT     cloth from the wrists to the thighs and between the legs, blown up by the wind through it. It is laid afresh
                every frame between the joints of whoever wears it, so it goes where the arms and the legs go.

     canopy(look) -> group        its origin is HANG above the feet of whoever hangs in it
     shape(group, { open, bl, br, t, load })
     drop(group, v)               it is let go: it falls, folds and lies there a while
     rig(ch, on, look)            the container and the leg straps
     wings(ch, on), wingsPose(ch, { fill, t, speed })
     LOOKS                        the colours there are
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ, T = window.THREE; if (!C || !T || C.jumpKit) return;
  const { sin, cos, PI, max, min, hypot, abs, sqrt, pow } = Math, HANG = 6.15, RISE = -4.62;
  const cl = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; }, sm = function (v) { v = cl(v); return v * v * (3 - 2 * v); }, mix = function (a, b, t) { return a + (b - a) * t; };
  const LOOKS = { main: { cells: [0x1d2733, 0x1d2733, 0xe2561f, 0xe2561f, 0xf1ede2, 0xe2561f, 0xe2561f, 0x1d2733, 0x1d2733], rib: 0xf1ede2, trim: 0xe2561f }, reserve: { cells: [0xeeeae0], rib: 0xf6f3ea, trim: 0xb9b4a6 }, army: { cells: [0x59604a, 0x4f5642], rib: 0x6a7056, trim: 0x3d4334 } };
  const SUIT = { body: 0x1d2733, trim: 0xe2561f, rib: 0x2c3a4a };

  // ---- the cloth: ripstop nylon, and the sun comes through it
  let MAT = null, WEB = null;
  function weave() {
    const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); x.fillStyle = "#f4f4f4"; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 16) { x.fillStyle = "rgba(0,0,0,.10)"; x.fillRect(i, 0, 1, 128); x.fillRect(0, i, 128, 1); x.fillStyle = "rgba(255,255,255,.5)"; x.fillRect(i + 1, 0, 1, 128); x.fillRect(0, i + 1, 128, 1); }
    let n = 7; for (let i = 0; i < 700; i++) { n = (Math.imul(n, 48271) >>> 0) % 2147483647; x.fillStyle = n & 1 ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.05)"; x.fillRect(n % 128, (n >> 8) % 128, 3 + (n >> 5) % 9, 1); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
  }
  function cloth() {
    if (MAT) return MAT;
    const m = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide, map: weave() });
    m.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n  reflectedLight.directDiffuse += directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb) * saturate(-dot(normal, directionalLights[0].direction)) * 0.62;\n#endif"); };
    m.customProgramCacheKey = function () { return "jump-cloth"; };
    MAT = C.lookMat ? C.lookMat(m) : m; MAT.name = "ripstop"; MAT._shared = true; return MAT;
  }
  function webbing() { if (!WEB) { WEB = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide }); if (C.lookMat) WEB = C.lookMat(WEB); WEB.name = "webbing"; WEB._shared = true; } return WEB; }
  const rgb = function (h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; };
  // a grid of corners in one buffer: where its corners begin, and its triangles
  function Sheet() { this.n = 0; this.c = []; this.u = []; this.i = []; }
  Sheet.prototype.grid = function (cols, rows, col, uv) { const o = this.n; for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { const h = typeof col === "function" ? col(k, r) : col; this.c.push(h[0], h[1], h[2]); const q = uv(k, r); this.u.push(q[0], q[1]); if (r && k) { const a = o + (r - 1) * cols + k - 1; this.i.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); } } this.n += cols * rows; return o; };
  Sheet.prototype.mesh = function (mat, name) { const g = new T.BufferGeometry(), p = new T.BufferAttribute(new Float32Array(this.n * 3), 3); p.setUsage(T.DynamicDrawUsage); g.setAttribute("position", p); g.setAttribute("color", new T.Float32BufferAttribute(this.c, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(this.n * 3), 3)); g.setIndex(this.i); const m = new T.Mesh(g, mat); m.name = name; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; return m; };

  // ================================================================ THE CANOPY
  const CELLS = 9, ACROSS = 6, TOP = 13, LOW = 8, SPAN = 8.3, CHORD = 2.75, BOW = 5.6;      // BOW: how long the lines are, so how round it hangs
  // a section: how thick at v (0 the nose .. 1 behind)
  const thick = function (v) { return 0.62 * (0.2969 * sqrt(v) - 0.126 * v - 0.3516 * v * v + 0.2843 * v * v * v - 0.1036 * v * v * v * v) / 0.6 * 1.55; };
  const camber = function (v) { return 0.07 * v * (1 - v) * 3.2; };
  const MOUTH = 0.055;
  const TABS = [0.10, 0.34, 0.58, 0.82];
  function canopy(look) {
    const L = look && look.cells ? look : LOOKS[look] || LOOKS.main, g = new T.Group(), S = new Sheet(), W = ACROSS + 1, N = L.cells.length, d = { cells: [], ribs: [] };
    g.name = "bailout-ram-air-canopy"; g.userData.bailoutCanopy = true;
    for (let c = 0; c < CELLS; c++) {
      const h = rgb(L.cells[c % N]), seam = h.map(function (v) { return v * 0.62; }), band = rgb(L.trim), edge = function (k) { return k === 0 || k === ACROSS; };
      d.cells.push({ top: S.grid(W, TOP, function (k, r) { return r === 0 ? band : edge(k) ? seam : h; }, function (k, r) { return [(c + k / ACROSS) * 3.2, r / TOP * 9]; }), low: S.grid(W, LOW, function (k) { return edge(k) ? seam : h.map(function (v) { return v * 0.94; }); }, function (k, r) { return [(c + k / ACROSS) * 3.2, r / LOW * 9]; }) });
    }
    for (let r = 0; r <= CELLS; r++) d.ribs.push(S.grid(2, LOW, rgb(r === 0 || r === CELLS ? L.cells[0] : L.rib).map(function (v) { return v * 0.86; }), function (k, q) { return [q / LOW * 9, k]; }));
    // the ends hang down a little: they keep it straight
    d.ends = [0, 1].map(function () { return S.grid(5, 3, rgb(L.cells[0]), function (k, r) { return [k * 1.4, r]; }); });
    const fab = S.mesh(cloth(), "bailout-canopy-fabric"); g.add(fab); g._fabric = fab;
    // the lines: each side, ribs 0 2 4 (and the middle one to both), four rows; two rows meet, then the riser. And the brakes
    d.lines = []; for (const s of [-1, 1]) for (let q = 0; q < 5; q++) { const rib = s < 0 ? q : CELLS - q; for (let r = 0; r < 4; r++) d.lines.push({ rib: rib, s: s, row: r }); } d.brk = []; for (const s of [-1, 1]) for (let q = 0; q < 4; q++) d.brk.push({ s: s, rib: s < 0 ? q : CELLS - q });
    const lg = new T.BufferGeometry(), nl = d.lines.length * 2 + d.brk.length + 2 + 1; lg.setAttribute("position", new T.BufferAttribute(new Float32Array(nl * 6), 3).setUsage(T.DynamicDrawUsage));
    const lines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0xd9d8cf, transparent: true, opacity: 0.52 })); lines.name = "canopy-cascaded-suspension-lines"; lines.frustumCulled = false; g.add(lines);
    // risers, slider, the pilot chute
    const R = new Sheet(), dark = rgb(0x23262b), red = rgb(L.trim); d.risers = [0, 1, 2, 3].map(function () { return R.grid(2, 3, dark, function (k, r) { return [k, r]; }); }); d.slider = R.grid(5, 4, function (k, r) { return k === 0 || k === 4 || r === 0 || r === 3 ? dark : red; }, function (k, r) { return [k, r]; });
    d.pilot = R.grid(9, 4, function (k, r) { return r === 0 ? red : dark; }, function (k, r) { return [k, r]; }); const webs = R.mesh(webbing(), "canopy risers and slider"); webs.receiveShadow = false; g.add(webs);
    d.fab = fab; d.lineMesh = lines; d.webs = webs; d.rc = RISE; g._d = d;
    g.userData.cells = CELLS; g.userData.upperLineCount = d.lines.length; g.userData.riserCount = 4; g.userData.hang = HANG; g.userData.harnessAnchors = [[-0.19, RISE, 0.05], [-0.19, RISE, -0.07], [0.19, RISE, 0.05], [0.19, RISE, -0.07]];
    g.position.y = HANG; shape(g, { open: 1 }); return g;
  }
  const _p = [0, 0, 0];
  /* where a point of it is: u -1..1 across, v 0..1 from the nose back, side +1 the upper skin, -1 the lower, puff 0..1 between two ribs */
  function at(q, u, v, side, puff) {
    const o = q.o, a = abs(u), tip = sm((o - 0.34 - 0.34 * a * a) / 0.44), wide = mix(0.075, 1, q.w) * mix(1 - 0.35 * a, 1, tip), ang = u * SPAN / 2 / BOW * wide, k = 1 - 0.26 * pow(a, 2.6), c = CHORD * k * mix(0.55, 1, tip);
    const rag = (1 - tip) * (sin(q.t * 31 + u * 23 + v * 9) * 0.10 + sin(q.t * 17 + v * 21 - u * 6) * 0.08), th = thick(v) * c * mix(0.12, 1, tip), br = u < 0 ? q.br * cl(-u * 3 + 0.25) : q.bl * cl(u * 3 + 0.25), fl = max(0, v - 0.62) / 0.38;
    let y = camber(v) * c + side * th * (side > 0 ? 0.62 : 0.38) + side * puff * (0.055 + 0.018 * q.load) * tip * sin(PI * min(1, v * 1.15 + 0.06)) - br * 0.62 * pow(fl, 1.6) + rag + (1 + 0.6 * a) * 0.012 * tip * sin(q.t * 5.2 + u * 5 + v * 3) * (v > 0.5 ? 1.5 : 0.4), z = (0.36 - v) * c - br * 0.10 * fl;
    // still a rag: it stands up in the wind, long and thin
    const st = 1 - sm((o - 0.05) / 0.4); y += st * (v * 1.9 - 0.4) + rag; z *= 1 - 0.7 * st;
    const r = BOW + y; _p[0] = sin(ang) * r + rag * 0.6; _p[1] = cos(ang) * r - BOW + (q.lift || 0) - (1 - q.w) * 0.5; _p[2] = z; return _p;
  }
  function shape(g, st) {
    const d = g && g._d; if (!d) return; st = st || {}; const o = cl(st.open == null ? 1 : st.open), q = { o: o, w: sm((o - 0.10) / 0.80), bl: cl(st.bl || 0), br: cl(st.br || 0), t: st.t || 0, load: st.load == null ? 1 : st.load, lift: 0 };
    const P = d.fab.geometry.attributes.position, p = P.array, put = function (i, v) { p[i * 3] = v[0]; p[i * 3 + 1] = v[1]; p[i * 3 + 2] = v[2]; };
    for (let c = 0; c < CELLS; c++) { const D = d.cells[c];
      for (let r = 0; r < TOP; r++) { const v = pow(r / (TOP - 1), 1.45); for (let k = 0; k <= ACROSS; k++) put(D.top + r * (ACROSS + 1) + k, at(q, ((c + k / ACROSS) / CELLS) * 2 - 1, v, 1, sin(PI * k / ACROSS))); }
      for (let r = 0; r < LOW; r++) { const v = MOUTH + (1 - MOUTH) * r / (LOW - 1); for (let k = 0; k <= ACROSS; k++) put(D.low + r * (ACROSS + 1) + k, at(q, ((c + k / ACROSS) / CELLS) * 2 - 1, v, -1, sin(PI * k / ACROSS) * 0.6)); } }
    for (let r = 0; r <= CELLS; r++) { const u = r / CELLS * 2 - 1; for (let k = 0; k < LOW; k++) { const v = MOUTH * 0.4 + (1 - MOUTH * 0.4) * k / (LOW - 1); put(d.ribs[r] + k * 2, at(q, u, v, 1, 0)); put(d.ribs[r] + k * 2 + 1, at(q, u, v, -1, 0)); } }
    for (let s = 0; s < 2; s++) for (let k = 0; k < 5; k++) for (let r = 0; r < 3; r++) { const v = 0.12 + k / 4 * 0.62, a = at(q, s ? 1 : -1, v, -1, 0), n = d.ends[s] + r * 5 + k, h = r / 2 * 0.42 * sin(PI * (0.18 + 0.7 * k / 4)) * q.w; p[n * 3] = a[0] + (s ? 0.10 : -0.10) * r / 2; p[n * 3 + 1] = a[1] - h; p[n * 3 + 2] = a[2]; }
    P.needsUpdate = true; d.fab.geometry.computeVertexNormals(); 
    // lines, all of them through the slider: it is up under the cloth when it opens and comes down as it fills
    const lp = d.lineMesh.geometry.attributes.position, l = lp.array; let n = 0; const seg = function (a0, a1, a2, b0, b1, b2) { l[n++] = a0; l[n++] = a1; l[n++] = a2; l[n++] = b0; l[n++] = b1; l[n++] = b2; };
    const down = sm((o - 0.42) / 0.56), sy = mix(-0.75, RISE + 0.62, down), sw = mix(0.10, 0.27, down), sd = mix(0.06, 0.13, down), rx = 0.19, foot = function (s, row) { return [s * rx, RISE + 0.50, row < 2 ? 0.075 : -0.095]; };
    for (const L of d.lines) { const a = at(q, L.rib / CELLS * 2 - 1, TABS[L.row], -1, 0), gx = L.s * sw, gz = L.row < 2 ? sd : -sd, f = foot(L.s, L.row); const ax = a[0], ay = a[1], az = a[2]; if (sy < ay - 0.1) { seg(ax, ay, az, gx, sy, gz); seg(gx, sy, gz, f[0], f[1], f[2]); } else { seg(ax, ay, az, f[0], f[1], f[2]); seg(0, 0, 0, 0, 0, 0); } }
    const hand = function (s) { const b = s < 0 ? q.br : q.bl;      /* (+x is his left) */ return [s * mix(0.26, 0.30, b), RISE + mix(0.36, -0.42, b), mix(0.02, 0.10, b)]; }, knot = function (s) { return [s * 0.75 * q.w, -2.15, -0.75 * q.w]; };
    for (const B of d.brk) { const a = at(q, B.rib / CELLS * 2 - 1, 1, -1, 0), k = knot(B.s); seg(a[0], a[1], a[2], k[0], k[1], k[2]); } for (const s of [-1, 1]) { const k = knot(s), h = hand(s); seg(k[0], k[1], k[2], h[0], h[1], h[2]); }
    // what pulled it out: straight up over it while it opens, limp behind it after
    const top = at(q, 0, 0.5, 1, 0).slice(), up = 1 - sm((o - 0.35) / 0.5), px = 0.12 * sin(q.t * 3.1) + top[0], py = mix(top[1] + 0.32 + 0.05 * sin(q.t * 6), top[1] + 2.6, up), pz = mix(-2.5 + 0.1 * sin(q.t * 4.3), 0, up); seg(top[0], top[1], top[2], px, py, pz); lp.needsUpdate = true;
    const wp = d.webs.geometry.attributes.position, w = wp.array, set = function (i, x, y, z) { w[i * 3] = x; w[i * 3 + 1] = y; w[i * 3 + 2] = z; };
    [[-1, 0], [-1, 1], [1, 0], [1, 1]].forEach(function (e, i) { const z1 = e[1] ? -0.095 : 0.075, z0 = e[1] ? -0.050 : -0.015; for (let r = 0; r < 3; r++) { const t = r / 2, y = mix(RISE - 0.26, RISE + 0.52, t), x = e[0] * mix(0.155, rx, min(1, t * 1.6)), z = mix(z0, z1, t); set(d.risers[i] + r * 2, x - 0.022, y, z); set(d.risers[i] + r * 2 + 1, x + 0.022, y, z); } });
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) { const a = k / 4 * 2 - 1, b = r / 3 * 2 - 1; set(d.slider + r * 5 + k, a * sw, sy + (1 - a * a) * (1 - b * b) * 0.10 * (1 + 0.3 * sin(q.t * 13)) * (1 - down * 0.4), b * sd); }
    const ps = mix(0.13, 0.36, up); for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) { const a = k / 8 * PI * 2, e = r / 3 * PI * 0.55, x = sin(e) * cos(a) * ps, y = cos(e) * ps * 0.8, z = sin(e) * sin(a) * ps; if (up > 0.5) set(d.pilot + r * 9 + k, px + x, py + y, pz + z); else set(d.pilot + r * 9 + k, px + x, py + z * 0.6, pz - y); }
    wp.needsUpdate = true; d.webs.geometry.computeVertexNormals(); g.userData.opening = o; g.userData.last = q;
  }

  // ---- let go: it loses its air, comes down over whatever is there and lies in folds
  const LOOSE = [];
  function drop(g, v) {
    if (!g || !g.parent) return; const q = g.userData.last || {}; LOOSE.push({ g: g, t: 0, vx: v && v.x || 0, vy: v && v.y || 0, vz: v && v.z || 0, held: !!(v && v.held), base: null, o: q.o == null ? 1 : q.o, down: false }); if (LOOSE.length > 10) C.unseenThin(LOOSE, 9, function (L) { return L.g.parent && L.g; }, function (L) { gone(L.g); }, 16);
  }
  function gone(g) { if (g.parent) g.parent.remove(g); g.traverse(function (m) { if (m.geometry) m.geometry.dispose(); if (m.isLineSegments) m.material.dispose(); }); }
  const floor = function (x, z) { let y = 0; try { y = C.floorAt ? +C.floorAt(x, z, 400) || 0 : 0; } catch (e) {} return y; };
  function loose(dt) {
    for (let i = LOOSE.length - 1; i >= 0; i--) {
      const L = LOOSE[i], g = L.g; L.t += dt; if (!g.parent || L.t > 45 && C.unseenAge(L, g)) { gone(g); LOOSE.splice(i, 1); continue; } if (L.lying) continue;
      const p = g._d.fab.geometry.attributes.position, a = p.array;
      if (!L.base) { L.base = new Float32Array(a); L.in = g._d.ribs[0]; L.out = g._d.ends[0]; L.v = new Float32Array(a.length / 3); g.updateMatrixWorld(true); L.ox = g.position.x; L.oy = g.position.y; L.oz = g.position.z; L.sy = sin(g.rotation.y); L.cy = cos(g.rotation.y); g._d.webs.visible = !L.held ? true : false; g._d.lineMesh.visible = true; }
      const air = L.held ? 0 : max(0, 1 - L.t / 1.1), k = exp1(1.4, dt); L.vx += (1.2 - L.vx) * k; L.vz += (0.6 - L.vz) * k; L.vy += ((L.held ? -2.6 : -3.4) - L.vy) * exp1(2.2, dt); g.position.x += L.vx * dt; g.position.z += L.vz * dt; g.position.y += L.vy * dt;
      let left = 0; const f = sm(L.t / 2.6);
      for (let n = 0; n < a.length; n += 3) {
        const x0 = L.base[n], y0 = L.base[n + 1], z0 = L.base[n + 2], u = sin(x0 * 2.3 + z0 * 3.7) * 0.5 + sin(x0 * 5.1 - z0 * 2.2 + 1.3) * 0.3 + sin(z0 * 7.7 + x0) * 0.2, x = x0 * mix(1, 0.72, f) + u * 0.28 * f, z = z0 * mix(1, 0.8, f) + sin(x0 * 4.1) * 0.25 * f, wx = g.position.x + x * L.cy + z * L.sy, wz = g.position.z - x * L.sy + z * L.cy;
        let y = y0 * mix(1, 0.35, f) + (1 - air) * 0.12 * sin(L.t * 9 + x0 * 3 + z0 * 4) * (1 - f); const gy = L.fy && L.fy[n / 3] != null ? L.fy[n / 3] : floor(wx, wz), low = gy + 0.02 + (u + 1) * 0.055 + (y0 > 0 ? 0.012 : 0) - g.position.y; if (y < low) y = low; else left++; if (n >= L.in * 3 && n < L.out * 3) y = mix(y, gy + 0.004 - g.position.y, f); a[n] = x; a[n + 1] = y; a[n + 2] = z;
      }
      p.needsUpdate = true; g._d.fab.geometry.computeVertexNormals(); g._d.lineMesh.visible = f < 0.55; g._d.webs.visible = !L.held && f < 0.7; if (!left || L.t > 9) { L.lying = true; }
    }
  }
  const exp1 = function (r, dt) { return 1 - Math.exp(-r * dt); };

  // ================================================================ THE RIG
  const STRAP = Object.create(null);
  function legStrap(P) {
    const r = P.legW * 0.5, key = r.toFixed(3); if (STRAP[key]) return STRAP[key]; const S = new Sheet(), dark = rgb(0x1c1f24), o = S.grid(17, 2, dark, function (k, q) { return [k, q]; }), m = S.mesh(webbing(), "leg strap"), p = m.geometry.attributes.position.array;
    for (let q = 0; q < 2; q++) for (let k = 0; k < 17; k++) { const a = k / 16 * PI * 2, i = (o + q * 17 + k) * 3; p[i] = sin(a) * r * 1.06; p[i + 1] = -0.105 + 0.045 * cos(a) + (q ? -0.036 : 0.036); p[i + 2] = cos(a) * r * 1.10 + 0.004; } m.geometry.computeVertexNormals(); m.geometry._shared = true; return (STRAP[key] = m.geometry);
  }
  function rig(ch, on) {
    if (!ch || !ch.body) return null; let R = ch._bailoutHarness; if (!R) { if (!on || !C.wornKit) return null; const g = C.wornKit.geometry(ch, "chutepack"); if (!g) return null; const root = new T.Mesh(g, C.wornKit.material(false)); root.name = "bailout-harness"; root.castShadow = true; root.userData.bailoutHarness = true; root.userData.clothingPart = "chutepack"; ch.body.add(root); const extra = []; for (const k of ["ll", "rl"]) { const leg = ch.parts && ch.parts[k]; if (!leg || !ch.profile) continue; const m = new T.Mesh(legStrap(ch.profile), webbing()); m.name = "leg strap"; m.castShadow = true; leg.add(m); extra.push(m); } R = ch._bailoutHarness = { root: root, extra: extra }; }
    R.root.visible = !!on; for (const m of R.extra) m.visible = !!on; return R;
  }

  // ================================================================ THE SUIT
  /* rows of the cloth, from the front edge back. Two of them lie on each other where a colour ends: a seam is an edge, not a fade */
  const VA = [0, 0.03, 0.09, 0.17, 0.172, 0.30, 0.44, 0.58, 0.72, 0.86, 0.862, 0.93, 1], VL = [0, 0.18, 0.36, 0.54, 0.70, 0.86, 0.862, 1], AU = 17, AV = VA.length, LU = 11, LV = VL.length, _v = new T.Vector3(), _q = [];
  function wings(ch, on) {
    let W = ch && ch._wingsuit; if (!W) { if (!on || !ch || !ch.group || !ch.parts || !ch.parts.la) return null; const S = new Sheet(), b = rgb(SUIT.body), t = rgb(SUIT.trim), r = rgb(SUIT.rib), col = function (side) { return function (k, v) { return k < 3 ? b : v <= 3 || v >= AV - 3 ? t : k % 4 === 0 ? r : b; }; }; W = { a: [], l: [] };
      for (let s = 0; s < 2; s++) W.a.push([1, -1].map(function (side) { return S.grid(AU, AV, col(side), function (k, v) { return [k * 0.7, v * 0.7]; }); })); W.l = [1, -1].map(function (side) { return S.grid(LU, LV, function (k, v) { return v >= LV - 2 ? t : k % 5 === 0 ? r : b; }, function (k, v) { return [k * 0.6, v * 0.8]; }); });
      W.mesh = S.mesh(cloth(), "wingsuit"); W.mesh.receiveShadow = false; ch.group.add(W.mesh); ch._wingsuit = W; }
    W.mesh.visible = !!on; return W;
  }
  // a point of one of his parts, in the frame of the whole of him
  function up(ch, o, x, y, z) { _v.set(x, y, z); for (let k = o; k && k !== ch.group; k = k.parent) { k.updateMatrix(); _v.applyMatrix4(k.matrix); } return [_v.x, _v.y, _v.z]; }
  const lerp3 = function (a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; };
  function along(L, t) { t = cl(t) * (L.length - 1); const i = min(L.length - 2, t | 0); return lerp3(L[i], L[i + 1], t - i); }
  function wingsPose(ch, st) {
    const W = ch && ch._wingsuit; if (!W || !W.mesh.visible) return; st = st || {}; const P = ch.profile || {}, S = ch.torsoShape || {}, J = ch.low || {}, fill = cl(st.fill == null ? 1 : st.fill), t = st.t || 0, m = 1 / ((ch.group.userData && ch.group.userData.humanScale) || 0.7), arr = W.mesh.geometry.attributes.position.array, back = up(ch, ch.body, 0, 1, -1), org = up(ch, ch.body, 0, 1, 0); let nx = back[0] - org[0], ny = back[1] - org[1], nz = back[2] - org[2]; const nl = hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;      // out of his back: that is up when he flies
    const fl = (0.010 + 0.016 * cl((st.speed || 40) / 70)) * m, put = function (i, p, h) { arr[i * 3] = p[0] + nx * h; arr[i * 3 + 1] = p[1] + ny * h; arr[i * 3 + 2] = p[2] + nz * h; };
    const sh = S.shoulderY || 1.4, wy = S.pTop || 1, hy = S.hipY || 0.9, ax = S.AX || 0.28;
    [["la", "ll", 1], ["ra", "rl", -1]].forEach(function (k, s) {
      const arm = ch.parts[k[0]], leg = ch.parts[k[1]], lo = J[k[0]], shin = J[k[1]]; if (!arm || !leg) return; const sx = Math.sign(arm.position.x) || k[2], w = (S.at ? S.at(wy).a : 0.2);
      const A = [up(ch, arm, 0, 0, 0), lo ? up(ch, lo, 0, 0, 0) : up(ch, arm, 0, -(P.armUp || 0.36), 0), lo ? up(ch, lo, 0, -(P.armLo || 0.34) * 1.02, 0) : up(ch, arm, 0, -0.7, 0)], hipW = (P.legW || 0.26) * 0.42;
      const B = [up(ch, ch.body, sx * ax * 0.72, sh - 0.13 * m, 0), up(ch, ch.body, sx * w * 0.86, wy, 0), up(ch, leg, sx * hipW, -(P.legUp || 0.6) * 0.18, 0), up(ch, leg, sx * hipW * 0.9, -(P.legUp || 0.6) * 0.92, 0)], foot = B[3];
      const head = [org[0] * 0, 0, 0]; void head; const e = lerp3(A[0], A[2], 1), dir = [A[0][0] - B[2][0], A[0][1] - B[2][1], A[0][2] - B[2][2]], dl = hypot(dir[0], dir[1], dir[2]) || 1, lead = 0.078 * m;
      for (let i = 0; i < AU; i++) { const u = i / (AU - 1), a = along(A, u), front = [a[0] + dir[0] / dl * lead, a[1] + dir[1] / dl * lead, a[2] + dir[2] / dl * lead], tipT = [e[0] - dir[0] / dl * 0.20 * m, e[1] - dir[1] / dl * 0.20 * m, e[2] - dir[2] / dl * 0.20 * m];
        // behind: from above the knee out to the wrist, cut in between
        const tr = lerp3(foot, tipT, pow(u, 0.86)), cut = sin(PI * u) * 0.16 * m; for (let j = 0; j < 3; j++) tr[j] += dir[j] / dl * cut; 
        for (let v = 0; v < AV; v++) { const vv = VA[v], q = lerp3(front, tr, vv * mix(0.16, 1, fill)); if (u < 0.13) { const b = along(B, vv); const k2 = 1 - u / 0.13; for (let j = 0; j < 3; j++) q[j] = mix(q[j], b[j], k2); }
          const cell = 1 - 0.32 * sm((vv - 0.17) / 0.2) * pow(abs(sin(u * (AU - 1) / 4 * PI + PI / 2)), 6), bag = (0.088 * pow(1 - vv, 0.7) * min(1, sqrt(vv * 14) + 0.12) + 0.05 * vv * (1 - vv) * 2.2 * fill) * m * cell, flap = fl * vv * vv * sin(t * 47 + u * 13 + s) * mix(2, 1, fill), arch = 0.05 * m * fill * sin(PI * vv) * sin(PI * min(1, u + 0.12)); const n = v * AU + i; put(W.a[s][0] + n, q, bag * (vv > 0.985 ? 0.1 : 1) + arch + flap); put(W.a[s][1] + n, q, -bag * 1.12 * (vv > 0.985 ? 0.1 : 1) + arch * 0.8 + flap); } } });
    const L = [["ll", 1], ["rl", -1]].map(function (k) { const leg = ch.parts[k[0]], sh2 = J[k[0]], x = -(Math.sign(leg.position.x) || k[1]) * (P.legW || 0.26) * 0.18; return [up(ch, leg, x, -0.06 * m, 0), sh2 ? up(ch, sh2, x, 0, 0) : up(ch, leg, x, -(P.legUp || 0.6), 0), sh2 ? up(ch, sh2, x, -(P.legLo || 0.6) * 0.96, 0) : up(ch, leg, x, -1.1, 0)]; });
    for (let v = 0; v < LV; v++) { const vv = VL[v], a = along(L[0], vv), b = along(L[1], vv); for (let i = 0; i < LU; i++) { const u = i / (LU - 1), q = lerp3(a, b, u), h = sin(PI * u), bag = 0.075 * m * h * fill * sin(PI * min(1, vv * 0.85 + 0.12)) + 0.004, flap = fl * vv * vv * h * sin(t * 41 + u * 9), up2 = h * 0.10 * m * pow(vv, 3); q[1] += up2 * (1 - abs(ny)); const n = v * LU + i; put(W.l[0] + n, q, bag + flap); put(W.l[1] + n, q, -bag * 0.8 + flap); } }
    W.mesh.geometry.attributes.position.needsUpdate = true; W.mesh.geometry.computeVertexNormals();
  }

  C.jumpKit = { canopy: canopy, shape: shape, drop: drop, rig: rig, wings: wings, wingsPose: wingsPose, cloth: cloth, webbing: webbing, LOOKS: LOOKS, SUIT: SUIT, HANG: HANG, loose: function () { return LOOSE.length; } };
  // the names everybody else knows them by (a shot-down pilot: city/airwound.js)
  C.cityBuildChuteCanopy = canopy; C.citySetChuteOpening = function (g, o) { shape(g, { open: o == null ? 1 : o, t: (C.now || 0) / 1000 }); }; C.cityEnsureBailoutHarness = function (ch) { return rig(ch, true); };
  if (C.onUpdate) C.onUpdate(45.2, function (dt) { if (LOOSE.length) loose(min(0.06, dt || 0)); });
})();

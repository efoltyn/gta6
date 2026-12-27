/* ============================================================
   systems/snowpack.js — SNOW WITH A DEPTH (CBZ.snowpack).

   weather.js's coat turns every up-facing surface white. That is a frost: a
   road in a blizzard was a white road, kerb and lane paint and all, and the
   drifts were a torn sheet of paper lying on it. This is the snow itself.

     THE FIELD     one grid of snow around the camera, laid on the walkable
                   floor and raised by how deep the wind has left it there:
                   thin on the crown of a road, banked against the lee of
                   every house, fence, parked car and tree, scoured to a moat
                   and a ridge on the windward side. The depth at a point is a
                   pure function of the island and the wind bearing, so every
                   client piles the same drift. One mesh, one draw, no
                   per-frame work: the height is one number in the shader.
     ICE           where the wind keeps a road bare the melt has frozen: dark
                   glassy patches, the places you go down. iceAt() is the same
                   patch you see.
     TRACKS        a boot leaves a hole, a crowd leaves a trench, and the
                   falling snow fills them in again. A body lies under a
                   mound, a roof that lets go leaves a bank. All of it is one
                   small height map that travels with the grid.
     THE CARS      a slab of snow on every parked car, cut from the car's own
                   shape seen from above.

   The snow's color is weather.js's own (the same formula in the same place of
   the shader), so the edge of a thin drift is the coat it runs out into.

   API  begin(wx, wz)  depth field for this wind; nothing is drawn yet
        set(k, gust)   0..1 how much of the storm's snow is down
        depthAt(x, z)  metres of snow now, tracks and banks included
        iceAt(x, z)    0..1
        stamp(x, z, r, h)  press (h < 0) or heap (h > 0) the snow
        clear()        all of it gone
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.snowpack) return;

  const PHONE = CBZ.deviceClass === "phone";
  const CELL = 0.75, HALF = PHONE ? 40 : 64, N = HALF * 2 + 1, SNAP = 8;     // the grid: cells, half its width in cells, how far it steps
  const TN = HALF * 8, TEX = CELL / 4, TMAX = 0.7;                          // the tracks: texels across, metres a texel, metres at full scale
  const MAXD = 1.25;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sm = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  // the shader's own noise, so what the eye calls a hollow is one
  const fr = (v) => v - Math.floor(v);
  function hash(x, y) { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); }
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  const S = { on: false, wx: 1, wz: 0, k: 0, gust: 0, t: 0, cx: 1e9, cz: 1e9, arena: null };
  const stats = { filled: 0, snaps: 0, stamps: 0, writeMs: 0, fillMsMax: 0 };
  let G = null;          // the island's cells: ground, depth, flags, wall snap

  /* ---- WHAT STANDS IN THE WIND ------------------------------------------ */
  let obst = [], hashO = null;
  const HB = 16;
  function addBox(x, z, hw, hd, h, o) {
    const al = Math.abs(S.wx) * hw + Math.abs(S.wz) * hd, ac = Math.abs(S.wz) * hw + Math.abs(S.wx) * hd;
    const O = { x, z, hw, hd, al, ac, solid: !!o.solid, top: o.top, len: o.len != null ? o.len : Math.min(5 + ac * 1.9, h * 4, 19), max: o.max != null ? o.max : Math.min(MAXD, 0.5 + ac * 0.1) };
    const R = Math.hypot(hw, hd) + O.len + 3; O.R = R;
    obst.push(O);
    for (let a = Math.floor((x - R) / HB); a <= Math.floor((x + R) / HB); a++) for (let b = Math.floor((z - R) / HB); b <= Math.floor((z + R) / HB); b++) {
      const q = a * 4096 + b; let L = hashO.get(q); if (!L) hashO.set(q, L = []); L.push(O);
    }
  }
  function gather(A) {
    obst = []; hashO = new Map();
    const F = A.fragile || [];
    for (let i = 0; i < F.length; i++) { const b = F[i]; if (b && !b.fallen && b.h > 2.2) addBox(b.x, b.z, b.w / 2, b.d / 2, b.h, { solid: true }); }
    const I = CBZ.island;
    if (I && I.sites) for (let i = 0; i < I.sites.length; i++) { const b = I.sites[i]; if (b && b.w && b.d) addBox(b.x, b.z, b.w / 2, b.d / 2, b.h || 4, { solid: true }); }
    const fl = A.dressing && A.dressing.fences;
    if (fl) for (let i = 0; i < fl.length; i++) { const f = fl[i]; addBox((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, Math.max(0.12, Math.abs(f.x1 - f.x0) / 2), Math.max(0.12, Math.abs(f.z1 - f.z0) / 2), 1.1, { max: 0.55, len: 5 }); }
    const T = A.flammable || [];
    for (let i = 0; i < T.length; i++) { const t = T[i]; if (!t.trunk || t.trunk.visible !== false) addBox(t.x, t.z, 0.25, 0.25, 3, { max: 0.3, len: 2.6 }); }
    const C = A.cars || [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i], g = c && c.group; if (!g || c.flung) continue;
      const s = Math.abs(Math.sin(g.rotation.y)), q = Math.abs(Math.cos(g.rotation.y));
      addBox(g.position.x, g.position.z, 0.95 * q + 2.25 * s, 0.95 * s + 2.25 * q, 1.5, { max: 0.62, len: 5 });
    }
  }
  // how far along (dx, dz) from (x, z) the box is, or -1
  function rayBox(O, x, z, dx, dz) {
    let t0 = 0, t1 = 60;
    const px = x - O.x, pz = z - O.z;
    if (Math.abs(dx) < 1e-4) { if (Math.abs(px) > O.hw) return -1; }
    else { let a = (-O.hw - px) / dx, b = (O.hw - px) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    if (Math.abs(dz) < 1e-4) { if (Math.abs(pz) > O.hd) return -1; }
    else { let a = (-O.hd - pz) / dz, b = (O.hd - pz) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    return t0 <= t1 ? t0 : -1;
  }
  const _d = { d: 0, ice: 0, in: 0, x: 0, z: 0 };
  function depthOf(x, z, g) {
    const wx = S.wx, wz = S.wz, u = x * wx + z * wz, v = -x * wz + z * wx;
    const walk = CBZ.island && CBZ.island.roads && CBZ.island.roads.walkAt ? CBZ.island.roads.walkAt(x, z) : -2;
    // open ground: long low ridges lying down the wind, a hollow between them
    const n = noise(x * 0.071 + 3, z * 0.071), r = noise(u * 0.16, v * 0.52), r2 = noise(u * 0.5 + 9, v * 1.3);
    let d = 0.11 + 0.14 * n + 0.13 * r + 0.04 * r2, ice = 0;
    if (walk === -1) {                                   // the carriageway: the wind has it, and what melted on it froze
      d = 0.035 + 0.10 * r + 0.05 * n;
      const q = noise(u * 0.11 + 31, v * 0.30 + 17) * 0.7 + r * 0.3;
      ice = clamp01((q - 0.47) / 0.30);                  // (a ramp, not an edge: the grid is coarser than a patch's rim)
      d *= 1 - 0.96 * sm(0.30, 0.62, ice);
    }
    if (g < 0.2) d *= sm(-0.55, 0.2, g);                // the wash keeps the beach clear
    _d.in = 0; _d.x = x; _d.z = z;
    const L = hashO.get(Math.floor(x / HB) * 4096 + Math.floor(z / HB));
    if (L) for (let i = 0; i < L.length; i++) {
      const O = L[i], px = x - O.x, pz = z - O.z;
      if (px * px + pz * pz > O.R * O.R) continue;
      if (O.solid) {                                     // the grid's own corner nearest a wall is pulled onto it
        const ax = Math.abs(px) - O.hw, az = Math.abs(pz) - O.hd, H = CELL * 0.51;
        if (ax < H && az < H) {
          let on = false;
          if (Math.abs(ax) < H) { _d.x = O.x + (px < 0 ? -1 : 1) * (O.hw - 0.04); on = true; }
          if (Math.abs(az) < H) { _d.z = O.z + (pz < 0 ? -1 : 1) * (O.hd - 0.04); on = true; }
          if (!on) _d.in = 1;
        }
      }
      const cv = Math.abs(-px * wz + pz * wx), cu = px * wx + pz * wz;
      const edge = sm(0, 0.55 * O.ac + 0.5, O.ac + 0.6 - cv);
      const t = rayBox(O, x, z, -wx, -wz);
      if (t >= 0 && t < O.len) {                         // in the lee: deepest a step out from the wall, then a long tail
        const q = t / O.len, h = O.max * Math.pow(1 - q, 1.55) * (0.72 + 0.28 * sm(0, 0.10, q)) * (0.35 + 0.65 * edge) * (0.86 + 0.28 * r2);
        if (h > d) d = h + 0.35 * d * q;
        ice *= 1 - sm(0.05, 0.2, h);
      } else {
        const f = rayBox(O, x, z, wx, wz);
        if (f >= 0 && f < 5) {                           // upwind: a moat at the wall, a ridge standing off it
          const h = O.max * 0.62 * Math.exp(-Math.pow((f - 2.0) / 0.95, 2)) * (0.4 + 0.6 * edge);
          d = Math.max(d * (0.35 + 0.65 * sm(0, 1.6, f)), h);
        } else if (cu > -O.al && cu < O.al + 5) {        // round the corners: the two horns
          const h = O.max * 0.5 * Math.exp(-Math.pow((cv - O.ac - 0.8) / 0.7, 2)) * sm(-O.al, 0, cu) * (1 - sm(O.al, O.al + 5, cu));
          if (h > d) d = h;
        }
      }
    }
    _d.d = clamp(d, 0, MAXD); _d.ice = _d.d < 0.12 ? ice : 0;
    return _d;
  }

  /* ---- THE CELLS: filled as they are needed, a few hundred a frame ------- */
  function cellsFor(A) {
    const c = A.center || { x: 0, z: 0 }, ext = Math.ceil(((A.radius || 240) + 72) / CELL), n = ext * 2 + 1;
    if (!G || G.n !== n) G = { n, g: new Float32Array(n * n), d: new Float32Array(n * n), f: new Uint8Array(n * n), sx: new Int8Array(n * n), sz: new Int8Array(n * n) };
    else G.f.fill(0);
    G.i0 = Math.round(c.x / CELL) - ext; G.j0 = Math.round(c.z / CELL) - ext;
    q.r = 0; q.k = 0; q.done = false;
  }
  // flags: 1 filled, 2 inside a building or out at sea, 4.. ice in the top bits
  function fill(i, j) {
    const a = i - G.i0, b = j - G.j0;
    if (a < 0 || b < 0 || a >= G.n || b >= G.n) return -1;
    const o = b * G.n + a;
    if (G.f[o]) return o;
    const x = i * CELL, z = j * CELL;
    let g = S.arena.groundHeightAt(x, z);
    const D = depthOf(x, z, g);
    if (D.x !== x || D.z !== z) g = S.arena.groundHeightAt(D.x, D.z);
    G.g[o] = g; G.d[o] = D.d;
    G.sx[o] = Math.round((D.x - x) * 200); G.sz[o] = Math.round((D.z - z) * 200);
    G.f[o] = 1 | (D.in || g < -0.55 ? 2 : 0) | (Math.round(D.ice * 15) << 4);
    stats.filled++;
    return o;
  }
  const q = { r: 0, k: 0, done: false, ci: 0, cj: 0 };
  // rings out from the grid's middle, and a margin beyond its edge
  function fillAhead(ms) {
    const ci = Math.round(S.cx / CELL), cj = Math.round(S.cz / CELL), t0 = performance.now(), M = HALF + SNAP * 2;
    if (ci !== q.ci || cj !== q.cj) { q.ci = ci; q.cj = cj; q.r = 0; q.k = 0; q.done = false; }
    let fresh = 0;
    while (!q.done) {
      if (q.r === 0) { fill(ci, cj); q.r = 1; q.k = 0; continue; }
      const side = q.r * 2, s = (q.k / side) | 0, e = q.k % side, r = q.r;
      const i = s === 0 ? ci - r + e : s === 1 ? ci + r : s === 2 ? ci + r - e : ci - r, j = s === 0 ? cj - r : s === 1 ? cj - r + e : s === 2 ? cj + r : cj + r - e;
      const was = stats.filled; fill(i, j); fresh += stats.filled - was;
      if (++q.k >= side * 4) { q.k = 0; if (++q.r > M) q.done = true; }
      if ((q.k & 31) === 0 && performance.now() - t0 > ms) break;
    }
    const took = performance.now() - t0; if (took > stats.fillMsMax) stats.fillMsMax = took;
    return fresh;
  }

  /* ---- THE MESH ----------------------------------------------------------- */
  let mesh = null, mat = null, geo = null, aP = null, aD = null, aG = null, tex = null, T0 = null, T1 = null, texAt = 0, texDirty = false;
  const U = {
    uSk: { value: 0 }, uWt: { value: new THREE.Vector4(1, 0, 0, 0) },        // the wind, the clock, the gust
    uTr: { value: null }, uTo: { value: new THREE.Vector3(0, 0, 1) }, uSun: { value: new THREE.Vector2(0.4, 0.3) },
  };
  function material() {
    if (mat) return mat;
    mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide });
    mat.name = "snowpack";
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, U); sh.uniforms.uCbzSky = CBZ.weatherCoatU.sky;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aD; attribute vec2 aG; uniform float uSk; uniform sampler2D uTr; uniform vec3 uTo;\nvarying vec3 vSp; varying vec4 vSd; varying vec2 vSg;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n" +
          "  float snT = ( texture2D( uTr, ( position.xz - uTo.xy ) * uTo.z ).r - 0.50196 ) * " + (TMAX * 2).toFixed(3) + ";\n" +
          // the first of it fills the hollows, the banks come last
          "  float snK = smoothstep( 0.05, 1.0, uSk ), snH = aD.x * mix( snK, uSk, 0.5 );\n" +
          "  float snA = max( 0.0, snH + ( snT > 0.0 ? snT : max( snT, -snH * 0.92 ) ) * smoothstep( 0.2, 0.6, uSk ) );\n" +
          "  transformed.y += snA + 0.045 * smoothstep( 0.0, 0.5, uSk ) - 0.02;\n" +
          "  vSp = transformed; vSd = vec4( snA, aD.y, aD.z, aD.w ); vSg = aG;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uSk; uniform vec4 uWt; uniform vec4 uCbzSky; uniform sampler2D uTr; uniform vec3 uTo; uniform vec2 uSun;\nvarying vec3 vSp; varying vec4 vSd; varying vec2 vSg;\n" +
        "float cbzCh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n" +
        "float cbzCn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cbzCh(i), cbzCh(i + vec2(1.0, 0.0)), f.x), mix(cbzCh(i + vec2(0.0, 1.0)), cbzCh(i + vec2(1.0, 1.0)), f.x), f.y); }")
        .replace("#include <tonemapping_fragment>", "{\n" +
          "  vec2 p = vSp.xz; float out1 = max( abs( vSd.y ), 0.0 );\n" +
          "  if ( vSd.y > 0.25 ) discard;\n" +                                           // past the wall's own face
          // the coat's snow, to the letter (systems/weather.js COAT_FS)
          "  float n = cbzCn( p * 0.33 ) * 0.5 + cbzCn( vec2( p.x * 1.9 + p.y * 0.5, p.y * 0.55 - p.x * 0.2 ) ) * 0.3 + cbzCn( p * 4.3 ) * 0.2;\n" +
          "  float sl = clamp( dot( uCbzSky.rgb, vec3( 0.333 ) ) * 1.35, 0.04, 0.95 );\n" +
          "  vec3 c = mix( vec3( 0.80, 0.86, 0.96 ), vec3( 1.0 ), smoothstep( 0.25, 0.7, n ) ) * sl * ( 0.86 + 0.22 * n );\n" +
          // its shape: the lie of the land, the drift on it, the boots through it
          "  vec2 tu = ( p - uTo.xy ) * uTo.z; float e = " + (1 / TN).toFixed(6) + ";\n" +
          "  float t0 = texture2D( uTr, tu ).r, tx = texture2D( uTr, tu + vec2( e, 0.0 ) ).r, tz = texture2D( uTr, tu + vec2( 0.0, e ) ).r;\n" +
          "  vec2 g = vSg + vec2( tx - t0, tz - t0 ) * " + (TMAX * 2 / TEX).toFixed(3) + ";\n" +
          // small wind ripples across the wind, on the ground near you
          "  float al = dot( p, uWt.xy ), ac = dot( p, vec2( -uWt.y, uWt.x ) ), near = 1.0 - smoothstep( 12.0, 34.0, length( cameraPosition - vSp ) );\n" +
          "  float rp = sin( al * 7.0 + 3.0 * cbzCn( p * 0.9 ) + ac * 0.7 ) * near * smoothstep( 0.35, 0.65, cbzCn( p * 0.31 + 4.0 ) );\n" +
          "  g += uWt.xy * rp * 0.10;\n" +
          "  float sh = clamp( 1.0 - dot( g, uSun ) * 0.85 - 0.16 * min( dot( g, g ), 1.5 ), 0.52, 1.16 );\n" +
          "  float hol = clamp( ( 0.50196 - t0 ) * 3.2, 0.0, 0.5 );\n" +
          "  c *= sh * ( 1.0 - 0.55 * hol ); c = mix( c * vec3( 0.84, 0.92, 1.06 ), c, smoothstep( 0.62, 1.0, sh ) );\n" +
          // black ice: the road through a skin of glass
          "  float fr = pow( 1.0 - clamp( normalize( cameraPosition - vSp ).y, 0.0, 1.0 ), 3.5 );\n" +
          "  float ck = smoothstep( 0.03, 0.0, abs( cbzCn( p * 1.1 + 11.0 ) - 0.5 ) ) * 0.25;\n" +
          "  vec3 ic = mix( vec3( 0.075, 0.095, 0.115 ) * ( 0.25 + sl ) + ck * sl * 0.22, uCbzSky.rgb * 1.05, 0.10 + 0.78 * fr );\n" +
          "  float ice = smoothstep( 0.40, 0.60, vSd.w + ( cbzCn( p * 1.7 + 21.0 ) - 0.5 ) * 0.34 + ( cbzCn( p * 5.9 ) - 0.5 ) * 0.14 );\n" +
          "  c = mix( c, ic, ice );\n" +
          // the wind runs loose snow along the ground in snakes
          "  float sn = cbzCn( vec2( al * 0.33 - uWt.z * 3.1, ac * 1.7 + sin( al * 0.21 ) * 0.6 ) ) * cbzCn( vec2( al * 0.09 - uWt.z * 1.2, ac * 0.35 ) );\n" +
          "  float sk = smoothstep( 0.30, 0.52, sn ) * uWt.w * ( 0.20 + 0.6 * ice );\n" +
          "  c = mix( c, vec3( 0.93, 0.96, 1.0 ) * sl * 1.05, sk );\n" +
          "  float a = max( smoothstep( 0.012, 0.075, vSd.x - 0.05 * ( 1.0 - n ) ), max( ice * 0.93, sk ) ) * smoothstep( 0.10, 0.45, uSk );\n" +
          "  a *= 1.0 - smoothstep( 0.55, 1.0, vSd.z );\n" +                             // the grid's own rim
          "  if ( a < 0.01 ) discard;\n" +
          "  gl_FragColor = vec4( c, a );\n}\n#include <tonemapping_fragment>");
    };
    mat.customProgramCacheKey = function () { return "snowpack-1"; };
    return mat;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "snowpack", order: 61,
    ready: function () { return !!CBZ.warmStandIn && !!CBZ.weatherCoatU && !!CBZ.game && CBZ.game.mode === "survival"; },
    make: function () { return [CBZ.warmStandIn(material(), ""), CBZ.warmStandIn(capMaterial(), "n", "i")]; } });

  function build() {
    if (mesh) return;
    geo = new THREE.BufferGeometry();
    aP = new THREE.BufferAttribute(new Float32Array(N * N * 3), 3); aD = new THREE.BufferAttribute(new Float32Array(N * N * 4), 4); aG = new THREE.BufferAttribute(new Float32Array(N * N * 2), 2);
    aP.setUsage(THREE.DynamicDrawUsage); aD.setUsage(THREE.DynamicDrawUsage); aG.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", aP); geo.setAttribute("aD", aD); geo.setAttribute("aG", aG);
    const I = new Uint32Array((N - 1) * (N - 1) * 6); let w = 0;
    for (let b = 0; b < N - 1; b++) for (let a = 0; a < N - 1; a++) { const o = b * N + a; I[w++] = o; I[w++] = o + N; I[w++] = o + 1; I[w++] = o + 1; I[w++] = o + N; I[w++] = o + N + 1; }
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    T0 = new Uint8Array(TN * TN).fill(128); T1 = new Uint8Array(TN * TN);
    tex = new THREE.DataTexture(T0, TN, TN, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
    U.uTr.value = tex; U.uTo.value.z = 1 / (TN * TEX);
    mesh = new THREE.Mesh(geo, material());
    mesh.name = "snowpack"; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = -2; mesh.matrixAutoUpdate = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
  }
  // one corner's depth and height, or its nearest filled neighbor's guess
  function writeGrid() {
    const t0 = performance.now(), ci = Math.round(S.cx / CELL), cj = Math.round(S.cz / CELL), n = G.n, P = aP.array, D = aD.array, Q = aG.array;
    let v = 0;
    for (let b = -HALF; b <= HALF; b++) for (let a = -HALF; a <= HALF; a++, v++) {
      const i = ci + a, j = cj + b, ga = i - G.i0, gb = j - G.j0, rim = Math.max(Math.abs(a), Math.abs(b)) / HALF;
      const inside = ga > 0 && gb > 0 && ga < n - 1 && gb < n - 1, o = gb * n + ga;
      if (!inside || !(G.f[o] & 1)) { P[v * 3] = i * CELL; P[v * 3 + 1] = -50; P[v * 3 + 2] = j * CELL; D[v * 4] = 0; D[v * 4 + 1] = 1; D[v * 4 + 2] = rim; D[v * 4 + 3] = 0; Q[v * 2] = Q[v * 2 + 1] = 0; continue; }
      const h = G.g[o], d = G.d[o], f = G.f[o];
      P[v * 3] = i * CELL + G.sx[o] / 200; P[v * 3 + 1] = h; P[v * 3 + 2] = j * CELL + G.sz[o] / 200;
      D[v * 4] = d; D[v * 4 + 1] = f & 2 ? 1 : 0; D[v * 4 + 2] = rim * rim; D[v * 4 + 3] = (f >> 4) / 15;
      // the slope of ground and drift together (kerbs are under it: a tenth of a metre a cell is not a slope)
      const L = G.f[o - 1] === 0 || G.f[o - 1] & 2 ? o : o - 1, R = G.f[o + 1] === 0 || G.f[o + 1] & 2 ? o : o + 1, K = G.f[o - n] === 0 || G.f[o - n] & 2 ? o : o - n, M = G.f[o + n] === 0 || G.f[o + n] & 2 ? o : o + n;
      const wx = Math.max(1, R - L) * CELL, wz = Math.max(1, (M - K) / n) * CELL;
      const gx = G.g[R] - G.g[L], gz = G.g[M] - G.g[K];
      Q[v * 2] = ((Math.abs(gx) < 0.24 ? 0 : gx) + G.d[R] - G.d[L]) / wx; Q[v * 2 + 1] = ((Math.abs(gz) < 0.24 ? 0 : gz) + G.d[M] - G.d[K]) / wz;
    }
    aP.needsUpdate = aD.needsUpdate = aG.needsUpdate = true;
    stats.snaps++; stats.writeMs = performance.now() - t0;
  }
  // the tracks go with the grid
  function moveTracks(nx, nz) {
    const ox = U.uTo.value.x, oz = U.uTo.value.y, tx = nx - TN * TEX / 2, tz = nz - TN * TEX / 2;
    const sx = Math.round((tx - ox) / TEX), sz = Math.round((tz - oz) / TEX);
    if (sx || sz) {
      if (Math.abs(sx) >= TN || Math.abs(sz) >= TN) T0.fill(128);
      else {
        T1.fill(128);
        const a0 = Math.max(0, -sx), a1 = Math.min(TN, TN - sx);
        for (let b = Math.max(0, -sz); b < Math.min(TN, TN - sz); b++) T1.set(T0.subarray((b + sz) * TN + a0 + sx, (b + sz) * TN + a1 + sx), b * TN + a0);
        T0.set(T1);
      }
      tex.needsUpdate = true;
    }
    U.uTo.value.x = tx; U.uTo.value.y = tz;
  }

  function stamp(x, z, r, h) {
    if (!S.on || !T0) return;
    const fx = (x - U.uTo.value.x) / TEX - 0.5, fz = (z - U.uTo.value.y) / TEX - 0.5, rr = Math.max(0.6, r / TEX), R = Math.ceil(rr);
    if (fx < R || fz < R || fx > TN - R - 1 || fz > TN - R - 1) return;
    const want = 128 + clamp(h / TMAX, -1, 1) * 127;
    for (let b = Math.floor(fz - R); b <= Math.ceil(fz + R); b++) for (let a = Math.floor(fx - R); a <= Math.ceil(fx + R); a++) {
      const w = clamp01(1.35 - Math.hypot(a - fx, b - fz) / rr); if (w <= 0) continue;
      const o = b * TN + a, v = T0[o], q2 = 128 + (want - 128) * Math.min(1, w);
      T0[o] = h < 0 ? Math.min(v, q2) : Math.max(v, q2);
    }
    texDirty = true; stats.stamps++;
  }
  function sample(x, z) {
    if (!S.on || !G) return -1;
    return fill(Math.round(x / CELL), Math.round(z / CELL));
  }
  function depthAt(x, z) {
    if (S.k < 0.05) return 0;
    const o = sample(x, z); if (o < 0 || G.f[o] & 2) return 0;
    let t = 0;
    if (T0) { const a = Math.floor((x - U.uTo.value.x) / TEX), b = Math.floor((z - U.uTo.value.y) / TEX); if (a >= 0 && b >= 0 && a < TN && b < TN) t = (T0[b * TN + a] - 128) / 127 * TMAX; }
    const k = S.k, d = G.d[o] * (0.5 * k + 0.5 * sm(0.05, 1, k));
    return Math.max(0, d + (t > 0 ? t : Math.max(t, -d * 0.92)));
  }
  function iceAt(x, z) {
    if (S.k < 0.35) return 0;
    const o = sample(x, z); if (o < 0 || G.f[o] & 2) return 0;
    return clamp01(((G.f[o] >> 4) / 15 - 0.38) * 4.5) * clamp01((S.k - 0.3) * 3);
  }

  /* ---- WHO WALKS HERE ------------------------------------------------------ */
  function tread(a, x, z, r, deep) {
    if (a._spX == null) { a._spX = x; a._spZ = z; return; }
    const dx = x - a._spX, dz = z - a._spZ, d2 = dx * dx + dz * dz;
    if (!(d2 > 0.36)) return;
    a._spX = x; a._spZ = z;
    if (d2 > 9) return;                                 // put down here, not walked
    const m = Math.sqrt(d2), d = depthAt(x, z); if (d < 0.03) return;
    a._spF = -(a._spF || 1);
    const o = d > 0.4 ? 0.09 : 0.14, ux = dx / m, uz = dz / m, sx = x - uz * o * a._spF, sz = z + ux * o * a._spF;
    if (d > 0.4) for (let k = 0; k < 3; k++) stamp(sx - ux * k * 0.2, sz - uz * k * 0.2, r * 1.6, -Math.min(d, deep) * 0.85);      // in deep snow he ploughs: the two lines of prints are one trench
    stamp(sx, sz, r, -Math.min(d, deep)); stamp(sx - ux * 0.13, sz - uz * 0.13, r * 0.8, -Math.min(d, deep) * 0.9);
  }

  /* ---- THE CARS UNDER IT ---------------------------------------------------- */
  const caps = new Map();       // the shape of a body from above -> its slab
  let capMat = null, capQ = [], capT = 0;
  function capMaterial() {
    if (capMat) return capMat;
    capMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    capMat.name = "snow-cap";
    capMat.onBeforeCompile = function (sh) {
      sh.uniforms.uSk = U.uSk; sh.uniforms.uSun = U.uSun; sh.uniforms.uCbzSky = CBZ.weatherCoatU.sky;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aT; uniform float uSk; varying vec3 vCn; varying vec3 vCp;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed.y += aT * smoothstep( 0.08, 1.0, uSk ) - 0.05 * ( 1.0 - smoothstep( 0.05, 0.3, uSk ) );\n" +
          "  vCn = normal;\n  #ifdef USE_INSTANCING\n    vCn = mat3( instanceMatrix ) * normal; vCp = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;\n  #else\n    vCp = transformed;\n  #endif");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 uCbzSky; uniform vec2 uSun; varying vec3 vCn; varying vec3 vCp;\n" +
        "float cbzCh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n" +
        "float cbzCn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cbzCh(i), cbzCh(i + vec2(1.0, 0.0)), f.x), mix(cbzCh(i + vec2(0.0, 1.0)), cbzCh(i + vec2(1.0, 1.0)), f.x), f.y); }")
        .replace("#include <tonemapping_fragment>", "{ vec3 N = normalize( vCn ); float n = cbzCn( vCp.xz * 1.9 ) * 0.6 + cbzCn( vCp.xz * 6.1 + vCp.y ) * 0.4;\n" +
          "  float sl = clamp( dot( uCbzSky.rgb, vec3( 0.333 ) ) * 1.35, 0.04, 0.95 ), sh = clamp( 0.60 + 0.42 * N.y + dot( N.xz, uSun ) * 0.7, 0.45, 1.12 );\n" +
          "  gl_FragColor.rgb = mix( vec3( 0.80, 0.87, 0.98 ), vec3( 1.0 ), smoothstep( 0.2, 0.75, n ) * smoothstep( 0.6, 1.0, sh ) ) * sl * ( 0.90 + 0.16 * n ) * sh; }\n#include <tonemapping_fragment>");
    };
    capMat.customProgramCacheKey = function () { return "snow-cap-1"; };
    return capMat;
  }
  // the car from above: every triangle that looks up, its height in a 12 cm grid
  function capShape(car) {
    const CW = 0.13, NX = 18, NZ = 42, H = new Float32Array(NX * NZ).fill(-1), g = car.group, inv = new THREE.Matrix4(), m = new THREE.Matrix4();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    g.updateWorldMatrix(true, true); inv.copy(g.matrixWorld).invert();
    let tris = 0;
    g.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position || /wheel|tyre|tire|seat|shadow|driver|person|glow/i.test(o.name || "")) return;
      const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
      if (n > 90000) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i + 2 < n; i += 3) {
        a.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(m); b.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1).applyMatrix4(m); c.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2).applyMatrix4(m);
        const top = Math.max(a.y, b.y, c.y); if (top < 0.55) continue;
        const ar = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(ar) < 1e-7) continue;
        tris++;
        const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) / CW + (NX - 1) / 2)), x1 = Math.min(NX - 1, Math.floor(Math.max(a.x, b.x, c.x) / CW + (NX - 1) / 2));
        const z0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) / CW + (NZ - 1) / 2)), z1 = Math.min(NZ - 1, Math.floor(Math.max(a.z, b.z, c.z) / CW + (NZ - 1) / 2));
        for (let k = z0; k <= z1; k++) for (let j = x0; j <= x1; j++) {
          const x = (j - (NX - 1) / 2) * CW, z = (k - (NZ - 1) / 2) * CW;
          const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / ar, v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / ar;
          if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
          const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v, o2 = k * NX + j; if (y > H[o2] && y < 3.2) H[o2] = y;
        }
      }
    });
    const at = (j, k) => (j < 0 || k < 0 || j >= NX || k >= NZ ? -1 : H[k * NX + j]);
    const P = [], T = [], I = [], id = new Int32Array(NX * NZ).fill(-1);
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NX; j++) {
      const y = at(j, k); if (y < 0.55) continue;
      let lo = y, hi = y, gone = 0;
      for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const h = at(j + e, k + f); if (h < 0.55) gone++; else { lo = Math.min(lo, h); hi = Math.max(hi, h); } }
      const steep = clamp01((hi - lo - 0.05) / 0.35);
      id[k * NX + j] = P.length / 3;
      P.push((j - (NX - 1) / 2) * CW, y - (gone ? 0.02 : 0), (k - (NZ - 1) / 2) * CW);
      T.push(gone ? 0.02 : (0.20 - 0.09 * steep) * (0.8 + 0.4 * noise(j * 0.4, k * 0.4)));
    }
    for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NX - 1; j++) {
      const p = id[k * NX + j], r = id[k * NX + j + 1], s = id[(k + 1) * NX + j], t = id[(k + 1) * NX + j + 1];
      if (p < 0 || r < 0 || s < 0 || t < 0) continue;
      I.push(p, s, r, r, s, t);
    }
    if (I.length < 60) return null;
    // the normals are the lying snow's, at its full depth
    const full = new THREE.BufferGeometry(), F = P.slice(); for (let i = 0; i < T.length; i++) F[i * 3 + 1] += T[i];
    full.setAttribute("position", new THREE.Float32BufferAttribute(F, 3)); full.setIndex(I); full.computeVertexNormals();
    const G2 = new THREE.BufferGeometry();
    G2.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G2.setAttribute("aT", new THREE.Float32BufferAttribute(T, 1)); G2.setAttribute("normal", full.attributes.normal); G2.setIndex(I);
    return G2;
  }
  const carKey = (c) => String((c.model && (c.model.id || c.model.name)) || c.style || c.kind || "car");
  const _im = new THREE.Matrix4(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function capPlan() {
    capQ.length = 0;
    const C = (S.arena && S.arena.cars) || [];
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (c && c.group && !c.flung && !c.dead && !c.burnt) capQ.push(c); }
    caps.forEach(function (K) { K.cars.length = 0; });
  }
  function capStep() {                                  // one car a frame at most
    const c = capQ.pop(); if (!c || !c.group) return;
    const key = carKey(c); let K = caps.get(key);
    if (!K) {
      let geom = null; try { geom = capShape(c); } catch (e) { geom = null; }
      K = { geom, cars: [], mesh: null }; caps.set(key, K);
      if (geom) { K.mesh = new THREE.InstancedMesh(geom, capMaterial(), 48); K.mesh.name = "snow-cap"; K.mesh.frustumCulled = false; K.mesh.count = 0; K.mesh.castShadow = false; }
    }
    if (K.mesh && K.cars.length < 48) K.cars.push({ c, x: c.group.position.x, z: c.group.position.z, off: 0 });
  }
  function capTick(dt) {
    if (capQ.length) capStep();
    capT -= dt; if (capT > 0) return; capT = 0.1;
    caps.forEach(function (K) {
      if (!K.mesh) return;
      let n = 0;
      for (let i = 0; i < K.cars.length; i++) {
        const R = K.cars[i], g = R.c.group; if (!g || R.off || !g.parent) continue;
        // driven, thrown or burning: it comes off in one sheet
        if (R.c.flung || R.c.burning || R.c.onFire || Math.hypot(g.position.x - R.x, g.position.z - R.z) > 1.6) {
          R.off = 1; puff(g.position.x, g.position.y + 1.4, g.position.z, 10, 0.9);
          continue;
        }
        g.updateWorldMatrix(true, false); K.mesh.setMatrixAt(n++, g.matrixWorld);
      }
      K.mesh.count = n; K.mesh.visible = n > 0 && S.k > 0.08; if (n) K.mesh.instanceMatrix.needsUpdate = true;
      if (!K.mesh.parent && S.arena && S.arena.root) S.arena.root.add(K.mesh);
    });
  }
  // a burst of loose snow, in the one particle pool
  function puff(x, y, z, n, r, o) {
    if (!CBZ.gpuParticles) return;
    CBZ.gpuParticles.emit("dust", Object.assign({ x, y, z, n, r, vx: S.wx * 1.4, vz: S.wz * 1.4, vy: 0.6, vr: 1.4, life: 1.5, size: 0.22, grow: 1.0, color: 0xf2f7ff, wet: true, op: 0.42, drag: 1.6, buoy: -0.7, turb: 0.7 }, o || {}));
  }

  /* ---- ONE FRAME ------------------------------------------------------------ */
  function place(force) {
    const c = (CBZ.camera && CBZ.camera.position) || (CBZ.player && CBZ.player.pos); if (!c) return;
    const st = SNAP * CELL, x = Math.round(c.x / st) * st, z = Math.round(c.z / st) * st;
    if (!force && Math.abs(c.x - S.cx) < st * 0.8 && Math.abs(c.z - S.cz) < st * 0.8) return;
    moveTracks(x, z); S.cx = x; S.cz = z; S.owe = true;
  }
  let refill = 0, late = 0;
  function tick(dt) {
    if (!S.on) return;
    if (!CBZ.game || CBZ.game.mode !== "survival" || !S.arena) { clear(); return; }
    S.t += dt;
    place(false);
    const fresh = fillAhead(PHONE ? 1.0 : 1.4); late -= dt;
    if (fresh) S.owe = true;
    if (S.owe && (q.r > 24 || q.done) && (late <= 0 || q.done)) { S.owe = false; late = 0.5; writeGrid(); }
    const on = S.k > 0.05;
    mesh.visible = on; U.uSk.value = S.k;
    U.uWt.value.set(S.wx, S.wz, S.t, S.gust);
    const sun = CBZ.sun && CBZ.sun.position, tg = CBZ.sun && CBZ.sun.target && CBZ.sun.target.position;
    if (sun) { const sx = sun.x - (tg ? tg.x : 0), sz = sun.z - (tg ? tg.z : 0), m = Math.hypot(sx, sz) || 1; U.uSun.value.set(sx / m * 0.6, sz / m * 0.6); }
    if (!on) return;
    // boots
    const pl = CBZ.player;
    if (pl && pl.pos && !pl.dead && pl.grounded !== false && !pl.driving) tread(pl, pl.pos.x, pl.pos.z, 0.16, 0.45);
    const B = CBZ.bots || [];
    for (let i = 0; i < B.length; i++) { const b = B[i]; if (b && b.pos && !b.dead && !b._lift && Math.abs(b.pos.x - S.cx) < HALF * CELL && Math.abs(b.pos.z - S.cz) < HALF * CELL) tread(b, b.pos.x, b.pos.z, 0.16, 0.45); }
    // it snows into them again
    refill -= dt * (S.storm ? 1 : 0);
    if (refill <= 0 && S.storm) { refill = 0.4; for (let i = 0; i < T0.length; i++) { const v = T0[i]; if (v < 128) T0[i] = v + 1; } texDirty = true; }
    texAt -= dt; if (texDirty && texAt <= 0) { texAt = 0.12; texDirty = false; tex.needsUpdate = true; }
    capTick(dt);
  }
  CBZ.onUpdate(27.72, tick);

  function begin(wx, wz) {
    const A = CBZ.surv && CBZ.surv.arena; if (!A || !A.root || !A.groundHeightAt || !CBZ.weatherCoatU) return false;
    clear();
    S.wx = wx; S.wz = wz; S.arena = A; S.t = 0; S.k = 0;
    build(); gather(A); cellsFor(A); T0.fill(128); tex.needsUpdate = true;
    A.root.add(mesh); mesh.updateMatrix(); S.on = true; S.owe = true; S.storm = false; capPlan(); place(true);
    return true;
  }
  function clear() {
    if (!S.on && !(mesh && mesh.parent)) return;
    S.on = false; S.k = 0; S.storm = false; S.arena = null; obst = []; hashO = null; capQ.length = 0;
    if (mesh) { mesh.visible = false; if (mesh.parent) mesh.parent.remove(mesh); }
    caps.forEach(function (K) { K.cars.length = 0; if (K.mesh) { K.mesh.count = 0; K.mesh.visible = false; if (K.mesh.parent) K.mesh.parent.remove(K.mesh); } });
    G = null;
  }
  CBZ.snowpack = {
    begin, clear, depthAt, iceAt, stamp, puff,
    set: function (k, gust, storm) { S.k = clamp01(k); S.gust = clamp01(gust || 0); S.storm = !!storm; },
    on: function () { return S.on; }, k: function () { return S.k; },
    stats: function () { let c = 0; caps.forEach(function (K) { c += K.mesh ? K.mesh.count : 0; }); return Object.assign({ on: S.on, k: +S.k.toFixed(3), verts: N * N, obstacles: obst.length, capped: c, capShapes: caps.size, ringsDone: q.done }, stats); },
  };
})();

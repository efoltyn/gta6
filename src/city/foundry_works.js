/* ============================================================
   city/foundry_works.js — FOUNDRY FLATS HAS A FOUNDRY.

   WHAT WAS WRONG. Foundry Flats is the world plan's factory town: Ironworks
   Supply, The Forge Bar, worker rowhouses, Foundry Hardware. There was no
   foundry. Its main street ran west past the last house and stopped in the
   grass, and nothing in the town made anything.

   WHAT THIS IS. The works stands at the west end of Main Street, square
   across it, so the whole street looks at it:
     - a brick wall and an iron gate under the company's name, a gatehouse
       with a clock that tells the real hour;
     - the casting hall behind the yard, three gables wide, its middle door
       open on the street's own line: from the pavement one sees the furnace
       burn at the far end, the moulds in their rows, the ladle going up and
       down the hall on its crane. Its windows are dull by day and orange by
       night;
     - the chimney behind it, 52 m, on the same line, smoking day and night
       with the wind;
     - three shifts: 6 to 14, 14 to 22, 22 to 6. The hooter blows, the hands
       who are in walk out of the gate and down the street, and the next lot
       come up the street and in.

   Laid out in the works' own frame: a goes west from the gate, b south of the
   street's line. The street is read off the road records. The meshes are the
   last part of the TOWN's own build (city/minicities.js townExtra), so they
   come, park and go with it, and a start far away builds none of them. The
   land and the road are said at every start by the small builder at the bottom
   (order 45.8: after the towns, before the continent, 97, which gives way to
   it). Standing pieces are one mesh a colour (CBZ.harbourKit). What moves (the ladle, the
   clock's hands, the smoke's clock) moves only while somebody is near.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;
  function flat(hex) {                       // a colour as one means it, for cmat, which takes a hex as linear
    const f = function (v) { v /= 255; return Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 255); };
    return (f((hex >> 16) & 255) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255);
  }
  const C = { brick: flat(0x82493a), dark: flat(0x633629), cream: flat(0xc9bfa6), slate: flat(0x4b5157), iron: flat(0x2f3337), sand: flat(0x5a4d3d), yard: flat(0x55524c), pig: flat(0x6d6a68), coke: flat(0x1f2022), wood: flat(0x7a5c3e), box: flat(0x7a4a34), yellow: flat(0xc79a2e), slag: flat(0x46423e) };
  const DEPTH = 94, HALF = 63, HA = 42, HB = 78, BAY = 26, EAVE = 10, PITCH = 0.36, DOOR = 6, STACK = [86, 52];

  // ---- who is in: three shifts, one job each, told apart only by their hours (city/aigoals.js)
  const SHIFT = ["foundry mechanic", "foundry mechanic, late", "foundry mechanic, night"];
  function shiftAt(h) { return h >= 6 && h < 14 ? 0 : h >= 14 && h < 22 ? 1 : 2; }

  /* ---- SMOKE: soft round puffs that rise, grow, thin and lean with the wind.
     Where a puff is comes out of its number and one clock in the vertex
     shader, so a plume costs one draw and one number a frame. */
  function plume(x, y, z, o) {
    const n = o.n, ph = new Float32Array(n), sd = new Float32Array(n * 2), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const h = Math.sin(i * 127.1 + 3.7) * 43758.5453, k = Math.sin(i * 311.7 + 1.3) * 24634.6345; ph[i] = i / n; sd[i * 2] = (h - Math.floor(h)) * 2 - 1; sd[i * 2 + 1] = (k - Math.floor(k)) * 2 - 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1)); g.setAttribute("aSeed", new THREE.BufferAttribute(sd, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(o.lean * 0.5, o.rise * 0.5, 0), Math.max(o.rise, o.lean) * 0.8 + o.big);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uOn: { value: 1 }, uCol: { value: new THREE.Color(o.col) }, uLight: { value: 1 }, uFog: { value: new THREE.Vector4(0.7, 0.75, 0.8, 0) }, uFar: { value: 1e9 }, uH: { value: 800 } },
      vertexShader: "attribute float aPhase; attribute vec2 aSeed; uniform float uT; uniform float uH; varying float vA; varying float vD; varying vec2 vS;\n" +
        "void main(){ float a = fract(uT / " + o.life.toFixed(1) + " + aPhase); float s = sqrt(a);\n" +
        "vec3 p = vec3(" + o.lean.toFixed(1) + " * a * a + aSeed.x * (0.6 + " + (o.big * 0.4).toFixed(2) + " * a), " + o.rise.toFixed(1) + " * pow(a, 0.8) + aSeed.y * a * 2.0, " + (o.lean * 0.25).toFixed(1) + " * a * a + aSeed.y * (0.6 + " + (o.big * 0.4).toFixed(2) + " * a));\n" +
        "vec4 q = modelViewMatrix * vec4(p, 1.0); vD = -q.z; vS = aSeed; vA = smoothstep(0.0, 0.015, a) * pow(1.0 - a, 1.4);\n" +
        "float r = mix(" + o.small.toFixed(2) + ", " + o.big.toFixed(2) + ", s); gl_PointSize = clamp(r * projectionMatrix[1][1] * uH / max(1.0, vD), 1.0, 900.0); gl_Position = projectionMatrix * q; }",
      fragmentShader: "uniform vec3 uCol; uniform float uLight; uniform float uOn; uniform vec4 uFog; uniform float uFar; varying float vA; varying float vD; varying vec2 vS;\n" +
        "void main(){ vec2 c = gl_PointCoord * 2.0 - 1.0; float d = length(c); float e = d + 0.13 * sin(5.0 * atan(c.y, c.x) + vS.x * 9.0) + 0.09 * sin(9.0 * c.x + vS.y * 7.0); float a = smoothstep(1.0, 0.25, e) * vA * uOn * " + o.thick.toFixed(2) + ";\n" +
        "if (a < 0.004) discard; vec3 k = uCol * uLight * (0.86 - 0.3 * c.y); float f = uFog.w > 0.0 ? smoothstep(uFog.w, uFar, vD) : 0.0; gl_FragColor = vec4(mix(k, uFog.rgb, f), a * (1.0 - 0.6 * f)); }",
    });
    m.name = "works-smoke";
    const q = new THREE.Points(g, m); q.name = o.name; q.position.set(x, y, z); q.renderOrder = 4; q.userData.dynamic = true; q.matrixAutoUpdate = false; q.updateMatrix();
    return q;
  }

  // a plume's clock, and the light and the air it stands in
  function breathe(q, t) {
    const u = q.material.uniforms, F = CBZ.scene && CBZ.scene.fog, R = CBZ.renderer; u.uT.value = t; u.uLight.value = 1 - 0.9 * Math.max(0, Math.min(1, CBZ.nightAmount || 0)); u.uH.value = (R && R.domElement ? R.domElement.height : 800) * 0.5;
    if (F && F.isFog) { u.uFog.value.set(F.color.r, F.color.g, F.color.b, F.near); u.uFar.value = F.far; }
  }

  const W = { x: 0, z: 0, gx: 0, gz: 0, out: null, anchor: null, smoke: null, steam: null, from: [], ladle: null, hot: null, panes: null, hands: null, t: 0, shift: -1, blow: 0, clang: 3, leave: [] };

  function whistle() {
    W.blow = 7;
    if (CBZ.sfxAt) for (const p of [[0, 0.4], [30, 0.52]]) { try { CBZ.sfxAt("horn", W.x, W.z, { y: 14, pitch: p[1], volume: 1.5 }); } catch (e) {} }
  }
  // the hooter has gone: whoever is in walks out of the gate and down the street, the next lot come in
  function change(to, near) {
    const A = W.anchor; if (!A) return;
    const gone = (A.occupants || []).filter(function (p) { return p && !p.dead && !p.controlled; });
    A.role = SHIFT[to];
    if (!near) return;
    whistle();
    gone.forEach(function (p, i) { W.leave.push({ p: p, t: 1.5 + i * 1.7 }); });
    if (CBZ.regionLifeHire) { W.arrive = { t: 5, left: 4 }; A.wait = 40; }      // (they walk in at the gate; nobody is put at the furnace meanwhile)
  }
  function sendHome(p, i) {
    if (!p || p.dead || !p.pos || !p.target) return;
    if (CBZ.cityReleaseWorkAnchor) CBZ.cityReleaseWorkAnchor(p);
    if (p.char) p.char.working = false;
    p._clockedIn = false; p._payIsJob = false; p._goalKind = "home"; p._goalCD = 45;
    const s = i & 1 ? 1 : -1, end = { x: W.out.x + 26 + (i % 5) * 7, z: W.gz + s * 7.6 };
    p.path = [{ x: W.gx - HA + 3, z: W.gz + s * 1.6 }, { x: W.gx + 3, z: W.gz + s * 2.2 }, { x: W.out.x, z: W.gz + s * 7.6 }, end];
    if (p.pos.x > p.path[0].x) p.path.shift();
    p.finalGoal = end; p._homeAt = end; p.target.set(p.path[0].x, 0, p.path[0].z); p.state = "walk"; p.pause = 0.2 + (i % 3) * 0.5;
  }

  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) {
    const P = CBZ.player; if (!W.smoke || !P || !P.pos) return;
    const dx = P.pos.x - W.x, dz = P.pos.z - W.z, d2 = dx * dx + dz * dz; if (d2 > 1500 * 1500) return;
    for (let o = W.smoke; o !== CBZ.scene; o = o.parent) if (!o || !o.visible) return;
    dt = dt || 0; W.t += dt;
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12, night = Math.max(0, Math.min(1, CBZ.nightAmount || 0));
    breathe(W.smoke, W.t); breathe(W.steam, W.t);
    W.blow = Math.max(0, W.blow - dt); W.steam.material.uniforms.uOn.value = Math.min(1, W.blow); W.steam.visible = W.blow > 0;
    const s = shiftAt(h); if (s !== W.shift) { const first = W.shift < 0; W.shift = s; if (first) { if (W.anchor) W.anchor.role = SHIFT[s]; } else change(s, d2 < 260 * 260); }
    if (d2 > 320 * 320) return;
    // the ladle goes up the hall to be filled, waits, comes down it and pours
    const c = W.t % 40, k = c < 12 ? c / 12 : c < 20 ? 1 : c < 32 ? 1 - (c - 20) / 12 : 0, e = k * k * (3 - 2 * k); W.ladle.position.x = W.gx - (52 + 14 * e); W.ladle.updateMatrix();
    W.hot.emissiveIntensity = 1.15 + 0.12 * Math.sin(W.t * 7.3) + 0.08 * Math.sin(W.t * 17.1); W.panes.emissiveIntensity = 0.12 + 0.85 * night + 0.05 * night * Math.sin(W.t * 5.1);
    W.hands[0].rotation.x = -(h % 12) / 12 * Math.PI * 2; W.hands[1].rotation.x = -(h % 1) * Math.PI * 2; W.hands[0].updateMatrix(); W.hands[1].updateMatrix();
    W.clang -= dt; if (W.clang <= 0) { W.clang = 3.5 + 3 * Math.abs(Math.sin(W.t * 1.7)); if (d2 < 95 * 95 && CBZ.worldSfx) { try { CBZ.worldSfx("armor_hit", W.gx - 56, W.gz, { pitch: 0.74 + 0.1 * Math.sin(W.t), volume: 0.3 }); } catch (e2) {} } }
    for (let i = W.leave.length - 1; i >= 0; i--) { const q = W.leave[i]; q.t -= dt; if (q.t <= 0) { W.leave.splice(i, 1); sendHome(q.p, i); } }
    if (W.arrive && (W.arrive.t -= dt) <= 0) {
      // out of a side street, or from further down Main Street: the first place nobody is looking at
      W.arrive.t = 2.2; const i = --W.arrive.left, s2 = i & 1 ? 1 : -1, N = W.from.length;
      for (let k = 0; k < N; k++) {
        const f = W.from[(i * 2 + k) % N], turn = { x: f.x, z: W.gz + f.s * 7.6 };
        let p = null; try { p = CBZ.regionLifeHire(W.anchor, f.x, f.z, (f.side ? [turn] : []).concat([{ x: W.out.x, z: W.gz + f.s * 7.2 }, { x: W.gx + 3, z: W.gz - s2 * 1.8 }, { x: W.gx - HA + 3, z: W.gz - s2 * 1.4 }])); } catch (e3) {}
        if (p) break;
      }
      if (i <= 0) W.arrive = null;
    }
  });

  // where it stands: across the west end of Main Street, 12 m past the town's own edge
  function site(city) {
    const P = CBZ.worldPlan, at0 = P && P.places && P.places.foundry && P.places.foundry.at; if (!city || !at0) return null;
    let main = null; for (const r of city.roads || []) if (r && r.main && !r.vertical && r.district === "foundry") main = r;
    if (!main) return null;
    const west = main.x - main.len / 2; return { west: west, GZ: main.z, GX: Math.min(west - 20, at0[0] - 135 - 12), RW: main.w || 12.6 };
  }
  // the land and the street, for a start far away: no geometry
  CBZ.addLandmass(function (city) {
    W.smoke = null; W.leave.length = 0; W.arrive = null; W.shift = -1;
    const Q = site(city); if (!Q) return; const west = Q.west, GX = Q.GX, GZ = Q.GZ, RW = Q.RW;
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: GX - DEPTH, maxX: west, minZ: GZ - HALF, maxZ: GZ + HALF, pad: 6, name: "foundry works" });
    if (city.roads) city.roads.push({ x: (west + GX) / 2, z: GZ, vertical: false, len: west - GX, district: "foundry", w: RW, lanesPerDir: 1, laneW: 3.6, owner: "foundryworks", name: "Works Road", trafficWeight: 0.1, speedLimit: 30 });
    CBZ.registerCityRegion(city, { name: "Works Road", subtitle: "Foundry Flats", kind: "rect", road: true, minX: GX, maxX: west, minZ: GZ - RW / 2 - 1, maxZ: GZ + RW / 2 + 1, pad: 1 });
    CBZ.registerCityRegion(city, { name: "Flats Ironworks", subtitle: "Foundry Flats", kind: "rect", biome: "foundry", minX: GX - DEPTH, maxX: GX, minZ: GZ - HALF, maxZ: GZ + HALF, pad: 0 });
  }, 45.8);
  (CBZ.townExtras = CBZ.townExtras || {}).foundry = function (city) {
    W.smoke = null; W.leave.length = 0; W.arrive = null; W.shift = -1;
    const K = CBZ.harbourKit, Q = site(city); if (!K || !Q || !city.root) return;
    const west = Q.west, GX = Q.GX, GZ = Q.GZ, RW = Q.RW;
    const root = city.root, H = K.begin(root), LITE = H.lite, box = function (col, a, b, y, sa, sy, sb) { H.box(col, GX - a, y, GZ + b, sa, sy, sb); };
    const solid = function (a0, a1, b0, b1, y1, y0) { H.solid(GX - a1, GZ + b0, GX - a0, GZ + b1, y1, y0 || 0); };
    const put = function (col, g, a, b, y) { g.translate(GX - a, y, GZ + b); H.put(col, g); };
    const pane = [], hot = [], glow = function (list, g, a, b, y) { g.translate(GX - a, y, GZ + b); list.push(g); };

    // ---- the street, run on to the gate
    if (CBZ.buildHighway) CBZ.buildHighway(root, { path: [{ x: west + 0.6, z: GZ }, { x: GX - 1, z: GZ }], width: RW, lanesPerDir: 1, median: false, laneW: 3.6, theme: "asphalt", registerRoads: false, owner: "foundryworks", guardrail: false });

    // ---- the yard, its wall and the gate
    box(C.yard, DEPTH / 2, 0, 0.03, DEPTH, 0.06, HALF * 2);
    const run = function (a0, b0, a1, b1) {        // a stretch of wall with a pier every 9 m
      const L = Math.abs(a1 - a0) + Math.abs(b1 - b0), n = Math.max(1, Math.round(L / 9)), along = a0 === a1;
      box(C.brick, (a0 + a1) / 2, (b0 + b1) / 2, 1.25, along ? 0.36 : L, 2.5, along ? L : 0.36); box(C.cream, (a0 + a1) / 2, (b0 + b1) / 2, 2.56, along ? 0.5 : L + 0.1, 0.12, along ? L + 0.1 : 0.5);
      for (let i = 0; i <= n; i++) box(C.dark, a0 + (a1 - a0) * i / n, b0 + (b1 - b0) * i / n, 1.4, 0.62, 2.8, 0.62);
      solid(Math.min(a0, a1) - 0.2, Math.max(a0, a1) + 0.2, Math.min(b0, b1) - 0.2, Math.max(b0, b1) + 0.2, 2.7);
    };
    run(0, -HALF, 0, -15); run(0, 6.4, 0, HALF); run(0, -HALF, DEPTH, -HALF); run(0, HALF, DEPTH, HALF); run(DEPTH, -HALF, DEPTH, HALF);
    for (const s of [-1, 1]) {
      box(C.dark, 0, s * 6.1, 2.5, 1.1, 5, 1.1); box(C.cream, 0, s * 6.1, 5.1, 1.4, 0.24, 1.4); solid(-0.6, 0.6, s * 6.1 - 0.6, s * 6.1 + 0.6, 5.2);
      // a leaf, standing open into the yard: a frame, its bars, a brace
      const b = s * 5.35; for (const y of [0.35, 1.5, 2.9]) box(C.iron, 3.0, b, y, 4.9, 0.09, 0.07); for (let i = 0; i <= (LITE ? 8 : 16); i++) box(C.iron, 0.6 + i * 4.8 / (LITE ? 8 : 16), b, 1.65, 0.05, 2.9, 0.05);
      solid(0.5, 5.5, b - 0.08, b + 0.08, 3.0);
      box(C.iron, 0, s * 5.3, 6.0, 0.14, 1.7, 0.14);
    }
    for (const y of [5.35, 6.75]) box(C.iron, 0, 0, y, 0.16, 0.14, 11.4);                                       // the name's frame over the gate
    box(C.iron, 0, 0, 6.05, 0.08, 1.24, 10.7);

    // ---- the gatehouse, its gable to the street, and the clock in it
    {
      const a0 = -0.1, a1 = 7.6, b0 = -14.8, b1 = -6.9, bc = (b0 + b1) / 2, w = b1 - b0, ac = (a0 + a1) / 2;
      box(C.brick, ac, bc, 3.4, a1 - a0, 6.8, w); box(C.dark, ac, bc, 0.3, a1 - a0 + 0.2, 0.6, w + 0.2); box(C.cream, ac, bc, 3.5, a1 - a0 + 0.12, 0.2, w + 0.12); solid(a0, a1, b0, b1, 9);
      gable(C.brick, a0, a1, bc, w, 6.8, 0.62); slopes(C.slate, ac, a1 - a0 + 0.8, bc, w, 6.8, 0.62);
      for (const o of [-2.2, 2.2]) { box(C.cream, a0, bc + o, 1.85, 0.16, 1.8, 1.3); box(C.iron, a0 - 0.05, bc + o, 1.85, 0.12, 1.6, 1.1); }
      box(C.wood, ac - 1.6, b1 + 0.03, 1.1, 1.1, 2.2, 0.1); box(C.cream, ac + 1.6, b1 + 0.03, 1.7, 1.5, 1.2, 0.1); box(C.iron, ac + 1.6, b1 + 0.07, 1.7, 1.3, 1.0, 0.08);                  // the timekeeper's door and hatch, on the gate
      const y = 6.0, d = new THREE.CylinderGeometry(1.3, 1.3, 0.14, 24); d.rotateZ(Math.PI / 2); put(C.iron, d, a0 - 0.05, bc, y); const f = new THREE.CylinderGeometry(1.14, 1.14, 0.06, 24); f.rotateZ(Math.PI / 2); put(C.cream, f, a0 - 0.14, bc, y);
      for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6, g = new THREE.BoxGeometry(0.03, i % 3 ? 0.14 : 0.24, 0.05); g.translate(0, 0.98, 0); g.rotateX(t); put(C.iron, g, a0 - 0.18, bc, y); }
      const hm = CBZ.cmat ? CBZ.cmat(C.iron) : new THREE.MeshLambertMaterial({ color: C.iron });
      W.hands = [[0.62, 0.11], [0.92, 0.07]].map(function (q, i) { const g = new THREE.BoxGeometry(0.03, q[0], q[1]); g.translate(0, q[0] / 2 - 0.1, 0); const m = new THREE.Mesh(g, hm); m.name = "works-clock-hand"; m.userData.moves = true; m.position.set(GX - a0 + 0.2 + i * 0.03, y, GZ + bc); root.add(m); return m; });
    }

    // a triangular end wall over (b centre bc, width w) from the eaves up, at a0 and a1; two slopes over it
    function gable(col, a0, a1, bc, w, y, pitch) {
      for (const a of [a0 + 0.25, a1 - 0.25]) { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, Math.tan(pitch) * w / 2); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }); g.translate(0, 0, -0.25); g.rotateY(Math.PI / 2); if (!g.index) { const ix = []; for (let i = 0; i < g.attributes.position.count; i++) ix.push(i); g.setIndex(ix); } put(col, g, a, bc, y); }
    }
    function slopes(col, ac, L, bc, w, y, pitch) { for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(L, 0.2, w / 2 / Math.cos(pitch) + 0.45); g.rotateX(s * pitch); put(col, g, ac, bc + s * (w / 4 + 0.12), y + Math.tan(pitch) * w / 4 + 0.08); } }

    // ---- the casting hall
    {
      const ac = (HA + HB) / 2, L = HB - HA, half = BAY * 1.5, T = 0.5;
      // a tall window in a wall: at (a, b), in a wall across the street's line (fx: the way it looks, -1 the street, 1 the back) or along it (fz)
      const win = function (a, b, along, s, w, y0, h) {
        const arc = new THREE.CircleGeometry(w / 2, 10, 0, Math.PI), g = new THREE.PlaneGeometry(w, h), r = along ? (s > 0 ? 0 : Math.PI) : (s < 0 ? Math.PI / 2 : -Math.PI / 2), oa = along ? 0 : s * 0.05, ob = along ? s * 0.05 : 0;
        g.rotateY(r); arc.rotateY(r); glow(pane, g, a + oa, b + ob, y0 + h / 2); glow(pane, arc, a + oa, b + ob, y0 + h);
        const bar = function (u, y, wu, hy) { box(C.iron, a + (along ? u : s * 0.09), b + (along ? s * 0.09 : u), y, along ? wu : 0.06, hy, along ? 0.06 : wu); };
        for (const u of LITE ? [0] : [-w / 4, 0, w / 4]) bar(u, y0 + h / 2 + 0.3, 0.08, h + 0.9); for (let i = 1; i < 4; i++) bar(0, y0 + h * i / 4, w, 0.07); bar(0, y0 + h, w, 0.1);
        box(C.cream, a + (along ? 0 : s * 0.1), b + (along ? s * 0.1 : 0), y0 - 0.12, along ? w + 0.6 : 0.36, 0.24, along ? 0.36 : w + 0.6);
      };
      for (const s of [-1, 1]) {
        box(C.brick, HA + T / 2, s * BAY, EAVE / 2, T, EAVE, BAY); box(C.brick, HA + T / 2, s * (DOOR + BAY / 2) / 2, EAVE / 2, T, EAVE, BAY / 2 - DOOR); solid(HA, HA + T, s < 0 ? -half : DOOR, s < 0 ? -DOOR : half, EAVE + 4);
        box(C.brick, ac, s * (half - T / 2), EAVE / 2, L, EAVE, T); solid(HA, HB, s < 0 ? -half : half - T, s < 0 ? -half + T : half, EAVE + 1);
        for (const o of [-8, 0, 8]) win(HA, s * BAY + o, false, -1, 4, 2.2, 5.0);
        for (let i = 0; i < 4; i++) win(HA + 5 + i * 8.7, s * half, true, s, 4, 2.2, 5.0);
        for (let i = 0; i <= 4; i++) box(C.dark, HA + 0.6 + i * 8.7, s * half, EAVE / 2, 0.9, EAVE, 0.5);
        box(C.dark, HA - 0.14, s * (DOOR + 0.48), 4.1, 0.6, 8.2, 1.04); solid(HA - 0.4, HA + 0.2, s < 0 ? -DOOR - 1 : DOOR, s < 0 ? -DOOR : DOOR + 1, 8);
        // the door's own two leaves, slid back along the wall on their rail
        box(C.iron, HA - 0.3, s * (DOOR + 4.1), 4.0, 0.12, 7.6, 6.0); for (const y of [0.6, 4, 7.4]) box(C.wood, HA - 0.38, s * (DOOR + 4.1), y, 0.06, 0.3, 5.8);
        for (const b of [s * (half + 0.0)]) box(C.cream, ac, b, EAVE + 0.1, L + 0.4, 0.24, 0.8);
        for (let i = 0; i < 4; i++) { box(C.iron, HA + 6 + i * 9, s * BAY / 2, EAVE / 2, 0.45, EAVE, 0.45); solid(HA + 5.7 + i * 9, HA + 6.3 + i * 9, s * BAY / 2 - 0.3, s * BAY / 2 + 0.3, EAVE); }      // the columns under the valleys
        box(C.iron, ac, s * BAY / 2, EAVE - 0.2, L - 1, 0.5, 0.36); box(C.iron, ac, s * (BAY / 2 - 0.7), 7.6, L - 2, 0.4, 0.3);                                       // the valley beams, and the rails the ladle's crane runs on
      }
      box(C.brick, HA + T / 2, 0, 9.1, T, 1.9, DOOR * 2); box(C.cream, HA - 0.05, 0, 8.3, 0.5, 0.36, DOOR * 2 + 2.4); box(C.iron, HA - 0.32, 0, 8.05, 0.16, 0.16, 32);
      box(C.brick, HB - T / 2, 0, EAVE / 2, T, EAVE, half * 2); solid(HB - T, HB, -half, half, EAVE + 4);
      for (const k of [-1, 0, 1]) {
        gable(C.brick, HA, HB, k * BAY, BAY, EAVE, PITCH); slopes(C.slate, ac, L + 1, k * BAY, BAY, EAVE, PITCH);
        const ry = EAVE + Math.tan(PITCH) * BAY / 2; box(C.dark, ac, k * BAY, ry + 0.7, L - 8, 1.5, 3.0); box(C.slate, ac, k * BAY, ry + 1.6, L - 7, 0.2, 4.0);                 // the vent along the ridge
        const rd = new THREE.CircleGeometry(k ? 1.5 : 1.9, 18); rd.rotateY(Math.PI / 2); glow(pane, rd, HA - 0.05, k * BAY, EAVE + 1.9); const rim = new THREE.TorusGeometry(k ? 1.55 : 1.95, 0.16, 6, 20); rim.rotateY(Math.PI / 2); put(C.cream, rim, HA - 0.05, k * BAY, EAVE + 1.9);
      }
      // ---- in it: the sand floor, the furnace at the end, the moulds in rows, the ladle on its crane
      box(C.sand, ac, 0, 0.09, L - 1, 0.08, half * 2 - 1);
      const fa = HB - 5.5, cyl = function (col, r0, r1, h, a, b, y, n) { put(col, new THREE.CylinderGeometry(r0, r1, h, n || 16), a, b, y + h / 2); };
      cyl(C.dark, 2.3, 2.5, 1.3, fa, 0, 0.1); cyl(C.iron, 2.05, 2.05, 7.6, fa, 0, 1.4); for (const y of [2.2, 4.2, 6.2, 8.2]) cyl(C.slate, 2.16, 2.16, 0.22, fa, 0, y); cyl(C.iron, 1.0, 2.05, 1.6, fa, 0, 9.0); cyl(C.iron, 0.95, 0.95, 5.4, fa, 0, 10.6); solid(fa - 2.4, fa + 2.4, -2.4, 2.4, 9);
      { const g = new THREE.BoxGeometry(0.5, 1.2, 1.5); glow(hot, g, fa - 1.95, 0, 2.3); const sp = new THREE.BoxGeometry(2.6, 0.12, 0.36); sp.rotateZ(-0.24); glow(hot, sp, fa - 3.3, 0, 1.65); box(C.slate, fa - 3.3, 0, 1.44, 2.8, 0.16, 0.7); for (const s of [-1, 1]) { const w2 = new THREE.CircleGeometry(0.22, 10); w2.rotateY(Math.PI / 2); glow(hot, w2, fa - 2.09, s * 0.9, 4.4); } }
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < (LITE ? 3 : 5); j++) {
        const a = HA + 6 + i * 5.6, b = s * (8.6 + j * 2.7); if (Math.abs(b) > half - 2.5) continue; box((i + j) % 3 ? C.box : C.slate, a, b, 0.42, 2.2, 0.6, 1.5); box(C.sand, a, b, 0.74, 1.9, 0.06, 1.2);
        if ((i * 3 + j + (s > 0 ? 1 : 0)) % 4 === 0) { const g = new THREE.BoxGeometry(0.7, 0.04, 0.26); glow(hot, g, a, b, 0.79); }
      }
      for (const s of [-1, 1]) solid(HA + 4.6, HA + 24, s < 0 ? -half + 1 : 7.8, s < 0 ? -7.8 : half - 1, 0.8);
      const lg = new THREE.Group(), lm = CBZ.cmat ? CBZ.cmat(C.yellow) : new THREE.MeshLambertMaterial({ color: C.yellow }), im = CBZ.cmat ? CBZ.cmat(C.iron) : lm, hm = (W.hot = new THREE.MeshLambertMaterial({ color: 0xff8a2a, emissive: 0xff6a12, emissiveIntensity: 1.15 }));
      const bit = function (g, m, y, z) { const q = new THREE.Mesh(g, m); q.position.set(0, y, z || 0); q.userData.moves = true; q.name = "works-ladle"; lg.add(q); };
      bit(new THREE.BoxGeometry(1.0, 0.8, BAY - 1.6), lm, 8.2); bit(new THREE.BoxGeometry(1.7, 0.7, 1.8), im, 8.7); bit(new THREE.BoxGeometry(0.1, 3.6, 0.1), im, 6.2); bit(new THREE.CylinderGeometry(0.85, 0.65, 1.5, 14), im, 3.7); bit(new THREE.CylinderGeometry(0.74, 0.74, 0.06, 14), hm, 4.45); bit(new THREE.BoxGeometry(0.1, 1.5, 2.0), im, 4.7);
      lg.name = "works-ladle-crane"; lg.position.set(GX - 52, 0, GZ); root.add(lg); W.ladle = lg;
    }

    // ---- the chimney, on the street's line behind the hall
    {
      const a = STACK[0], T = STACK[1]; box(C.dark, a, 0, 3.0, 7.2, 6.0, 7.2); box(C.cream, a, 0, 6.1, 7.6, 0.3, 7.6); solid(a - 3.6, a + 3.6, -3.6, 3.6, T);
      const ring = function (col, r0, r1, y0, y1) { put(col, new THREE.CylinderGeometry(r1, r0, y1 - y0, 14), a, 0, (y0 + y1) / 2); }, r = function (y) { return 2.75 - 1.1 * (y - 6) / (T - 6); };
      ring(C.brick, r(6), r(T), 6.2, T - 0.1); for (const y of [16, 27, 37]) ring(C.iron, r(y) + 0.06, r(y) + 0.06, y, y + 0.24); ring(C.cream, r(T - 7) + 0.05, r(T - 5) + 0.05, T - 7, T - 5); ring(C.dark, r(T - 2.4) + 0.12, r(T) + 0.42, T - 2.4, T - 0.6); ring(C.cream, r(T) + 0.5, r(T) + 0.5, T - 0.6, T); ring(C.coke, 1.2, 1.2, T, T + 0.05);
      if (!LITE) for (let y = 7; y < T - 3; y += 1.1) box(C.iron, a - r(y) - 0.1, 0, y, 0.3, 0.05, 0.5);                                       // the climbing irons
      W.smoke = plume(GX - a, T - 0.4, GZ, { name: "works-smoke", n: LITE ? 34 : 60, life: 21, rise: 46, lean: 62, small: 1.7, big: 11, thick: 0.62, col: 0x9a948c }); root.add(W.smoke);
      W.steam = plume(GX - HA - 8, EAVE + 7, GZ - 9, { name: "works-steam", n: 18, life: 2.6, rise: 13, lean: 5, small: 0.5, big: 4, thick: 0.75, col: 0xf0f2f2 }); W.steam.visible = false; root.add(W.steam);
      box(C.iron, HA + 8, -9, EAVE + 5.4, 0.24, 3.2, 0.24);                                                                                      // the hooter's pipe
    }

    // ---- the yard's stock: pig iron in stacks, coke in its bunker, slag in the corner, the lamps
    for (let i = 0; i < 6; i++) { const a = 12 + (i % 3) * 7, b = 25 + (i / 3 | 0) * 8; for (let l = 0; l < 4; l++) for (let j = 0; j < (LITE ? 1 : 4); j++) box(C.pig, a + (l & 1 ? 0 : (j - 1.5) * 1.05) * (LITE ? 0 : 1), b + (l & 1 ? (j - 1.5) * 1.05 : 0) * (LITE ? 0 : 1), 0.24 + l * 0.34, LITE ? 4 : l & 1 ? 4.2 : 0.7, 0.3, LITE ? 4 : l & 1 ? 0.7 : 4.2); solid(a - 2.1, a + 2.1, b - 2.1, b + 2.1, 1.5); }
    { for (const b of [-50, -36, -22]) { box(C.dark, 20, b, 1.4, 15, 2.8, 0.5); solid(12.5, 27.5, b - 0.3, b + 0.3, 2.8); } box(C.dark, 27.5, -36, 1.4, 0.5, 2.8, 28); solid(27.2, 27.8, -50, -22, 2.8);
      for (const q of [[21, -43, 6.4, C.coke], [21, -29, 6.0, C.sand], [70, -52, 9.5, C.slag], [84, -48, 8, C.slag]]) { const g = new THREE.ConeGeometry(q[2], q[2] * 0.42, 14, 3); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > -q[2] * 0.2 && p.getY(i) < q[2] * 0.2) { const h = Math.sin(p.getX(i) * 3.1 + p.getZ(i) * 5.7 + q[0]); p.setXYZ(i, p.getX(i) * (1 + 0.08 * h), p.getY(i) + 0.12 * h, p.getZ(i) * (1 + 0.08 * h)); } g.computeVertexNormals(); put(q[3], g, q[0], q[1], q[2] * 0.21); solid(q[0] - q[2] * 0.6, q[0] + q[2] * 0.6, q[1] - q[2] * 0.6, q[1] + q[2] * 0.6, q[2] * 0.2); } }
    const lamp = []; for (const q of [[9, 9], [36, -15], [36, 15], [9, -20]]) { box(C.iron, q[0], q[1], 3, 0.18, 6, 0.18); box(C.iron, q[0], q[1], 6.05, 0.8, 0.14, 0.8); solid(q[0] - 0.15, q[0] + 0.15, q[1] - 0.15, q[1] + 0.15, 6); const g = new THREE.BoxGeometry(0.5, 0.2, 0.5); g.translate(GX - q[0], 5.88, GZ + q[1]); lamp.push(g); }
    H.flush("foundry-works");
    K.words(root, [{ t: "FLATS IRON COMPANY", x: GX + 0.06, y: 6.05, z: GZ, r: Math.PI / 2, w: 10.4, h: 1.15, bg: "#1f2224", fg: "#d9b45a" }, { t: "SHIFTS  6 \u00b7 14 \u00b7 22", x: GX + 0.12, y: 3.95, z: GZ - 10.85, r: Math.PI / 2, w: 4.4, h: 0.55, bg: "#2b2620" }, { t: "ALL VISITORS TO THE GATEHOUSE", x: GX + 0.2, y: 1.7, z: GZ + 9.4, r: Math.PI / 2, w: 4.6, h: 0.5, bg: "#d9d0b8", fg: "#3a2a20" }], "foundry-works-words");

    // ---- what burns: the panes (dull by day), the metal
    const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries), pm = (W.panes = new THREE.MeshLambertMaterial({ color: flat(0x8a7a62), emissive: 0xff8a34, emissiveIntensity: 0.12 }));
    for (const q of [[pane.concat(lamp), pm, "foundry-panes"], [hot, W.hot, "foundry-hot"]]) { const one = mg ? mg(q[0]) : null; for (const g of one ? [one] : q[0]) { const m = new THREE.Mesh(g, q[1]); m.name = q[2]; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); } }

    W.from = [];
    for (const r of city.roads || []) if (r && r.vertical && r.district === "foundry" && !r.owner && r.x - west < 150 && Math.abs(Math.abs(r.z - GZ) - r.len / 2) < 12) { const s = Math.sign(r.z - GZ); W.from.push({ x: r.x + (r.w || 7) / 2 + 1, z: GZ + s * 36, s: s, side: true }); }
    for (const d of [46, 70, 95, 120]) for (const s of [-1, 1]) W.from.push({ x: west + d, z: GZ + s * 7.6, s: s });
    W.gx = GX; W.gz = GZ; W.x = GX - HA; W.z = GZ; W.out = { x: west + 6, z: GZ };
    if (CBZ.registerWorkAnchor) {
      const s = function (a, b) { return { x: GX - a, z: GZ + b }; };
      W.anchor = CBZ.registerWorkAnchor({ biome: "foundry", kind: "works", role: SHIFT[0], hires: true, x: GX - (HB - 5.5), z: GZ, cap: 6, home: { x: west + 8, z: GZ + 7.2 }, spots: [s(48, -4.6), s(56, 5), s(66, -4.4), s(62, 5.4), s(68, 3.6), s(52, -5.4)] });
    }
    (CBZ.harbourViews = CBZ.harbourViews || {}).foundry = [west + 34, 1.9, GZ + 1.5, GX - 40, 15, GZ];
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    CBZ._foundryWorks = { gate: [GX, GZ], street: [west, GX], hall: [GX - HB, GX - HA], chimney: [GX - STACK[0], GZ, STACK[1]] };
  };

  CBZ.foundryWorks = { state: W, shiftAt: shiftAt, roles: SHIFT, whistle: whistle, plume: plume, breathe: breathe };        // (for a page script: blow the hooter)
})();

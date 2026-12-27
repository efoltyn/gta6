/* ============================================================
   modes/gungame_docks.js: THE DOCKS, the arena built for Gun Game.

   The two older maps borrow a world made for something else. This one is
   laid out as an arena first and dressed as what it is: a transit shed on
   a container quay, 88 x 54 m between a moored ship and the port wall.

     THREE LANES, west to east
       the quay      open concrete under a ship-to-shore crane. The crane
                     works the whole match: it sets a container down across
                     the lane, leaves it, and takes it away again, so the
                     long sight line opens and closes
       the shed      the raised floor (1.1 m, dock high): pallet racks,
                     two rapid roll doors on the quay side, a rail platform
                     on the other
       the siding    two boxcars standing open against the platform (you go
                     through them), then the container rows
     TWO POWER POSITIONS, two ways up each
       the dispatch office  glass box over the shed's west end: the stair
                     inside, the block stair outside
       the stack     two boxes side by side at the east end: a stair from
                     the quay side, a stair from the siding side
     WHAT STOPS A ROUND IS WHAT WOULD
       the shed is a 1.1 m block dado with sheet steel over it: crouched
       behind the block you are safe, stood behind the sheet you are hidden.
       Rack cartons, the roll doors, the office partition, the boxcar sides
       and the empty container by the siding are the same: a rifle goes
       through them (modes/gungame_rounds.js). Loaded boxes stop everything.
     WHAT ANSWERS BACK
       drums and gas bottles, the shed lamps one by one and the breaker
       panel that feeds them all, the office glass, the three doors (walk
       and they swing, run and they are kicked), the roll doors that lift
       for whoever comes, the crane.

   Coordinates in this file are LOCAL: x east, z south, the middle of the
   shed's floor plan near 0. The stage stands at O in the world, far from
   every other thing that is ever built, so nothing else's colliders are
   live here. The floor is one height per (x, z) (floorAt): no walk surface
   passes over another, which is what lets the bots' walk grid use all of it.

   CBZ.ggDocks: { O, zone, ensure(), root(), show(on), reset(), floorAt(x,z),
                  crane, props } in WORLD coordinates.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const BGU = THREE.BufferGeometryUtils;
  const O = { x: -5200, z: -7400 };
  const DECK = 1.1;                                     // the shed's floor over the yard: dock high
  const OFF = 4.0;                                      // the dispatch office floor
  const TOP = 2.591;                                    // a container's lid
  const hash = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);

  // ---- THE FLOOR: one height per point ---------------------------------------
  // flats {x0,x1,z0,z1,y}; ramps carry axis + the two ends' heights
  const FLOOR = [
    { x0: -24, x1: 20, z0: -8, z1: 13, y: DECK },                                   // shed + rail platform
    { x0: -17, x1: -12.5, z0: -12, z1: -8, ax: "z", a: 0, b: DECK },                // quay ramp west
    { x0: 8, x1: 12.5, z0: -12, z1: -8, ax: "z", a: 0, b: DECK },                   // quay ramp east
    { x0: -29, x1: -24, z0: 10, z1: 13, ax: "x", a: 0, b: DECK },                   // platform, west end
    { x0: 20, x1: 24.5, z0: -2.6, z1: 0.2, ax: "x", a: DECK, b: 0 },                // east door
    { x0: 20, x1: 25, z0: 10, z1: 13, ax: "x", a: DECK, b: 0 },                     // platform, east end
    { x0: -26.4, x1: -24, z0: -6.1, z1: -4.9, ax: "x", a: 0, b: DECK },             // west side door steps
    { x0: -3, x1: 1, z0: 13, z1: 16.4, ax: "z", a: DECK, b: 0 },                    // platform steps between the cars
    { x0: -21.7, x1: -6.3, z0: 13, z1: 16.2, y: DECK },                             // boxcar one's floor
    { x0: 5.3, x1: 20.7, z0: 13, z1: 16.2, y: DECK },                               // boxcar two's floor
    { x0: -15.2, x1: -12.8, z0: 16.2, z1: 19.2, ax: "z", a: DECK, b: 0 },           // plate down from car one
    { x0: 11.8, x1: 14.2, z0: 16.2, z1: 19.2, ax: "z", a: DECK, b: 0 },             // plate down from car two
    { x0: -24, x1: -16.5, z0: 0, z1: 10, y: OFF },                                  // the office
    { x0: -20.3, x1: -18.7, z0: -4.2, z1: 0, ax: "z", a: DECK, b: OFF },            // its stair, inside
    { x0: -26.2, x1: -24.1, z0: -2.4, z1: 3.4, ax: "z", a: 0, b: OFF },               // its stair, outside
    { x0: -26.2, x1: -24, z0: 3.4, z1: 5.6, y: OFF },                                 // the landing
    { x0: 29.9, x1: 42.1, z0: -2.5, z1: 2.5, y: TOP },                              // the stack
    { x0: 33.6, x1: 35.4, z0: -6.4, z1: -2.5, ax: "z", a: 0, b: TOP },                // up from the quay
    { x0: 37.6, x1: 39.4, z0: 2.5, z1: 6.4, ax: "z", a: TOP, b: 0 },                  // up from the siding
    { x0: -15.6, x1: -9.4, z0: 23.8, z1: 26.2, y: 0.15 },                           // the empty container's floor
  ];
  function localFloor(x, z) {
    let y = 0;
    for (let i = 0; i < FLOOR.length; i++) {
      const f = FLOOR[i];
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
      const h = f.ax ? f.a + (f.b - f.a) * (f.ax === "x" ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0)) : f.y;
      if (h > y) y = h;
    }
    return y;
  }
  function floorAt(x, z) { return localFloor(x - O.x, z - O.z); }

  const D = { O, built: false, shown: false, props: [], doors: [], rolls: [], lamps: [], crane: null };
  CBZ.ggDocks = D;
  D.floorAt = floorAt;
  // the things a man knows the place by, for whoever stands somewhere and wants to face one: {x, y, z, near, far}
  D.sights = [{ x: -2, y: 17, z: -19, near: 24, far: 75 }, { x: -24.6, y: 6.4, z: 1, near: 11, far: 40 }, { x: 20.6, y: 6.4, z: -4.4, near: 11, far: 40 }, { x: -2, y: 6, z: -8.5, near: 13, far: 40 }, { x: -7, y: 6.4, z: 13.8, near: 13, far: 40 }]
    .map((s) => ({ x: O.x + s.x, y: s.y, z: O.z + s.z, near: s.near, far: s.far }));
  D.zone = { kind: "rect", minX: O.x - 44, maxX: O.x + 44, minZ: O.z - 27, maxZ: O.z + 27 };
  D.root = function () { return root; };

  let root = null, stage = null;
  const cols = [], los = [];            // every static wall, in the world only while the map is
  const glassSpecs = []; let glass = [];

  // ---- the builder: pieces by material, one mesh a material ---------------------
  const bucket = new Map();
  const K = () => CBZ.prisonKit;
  function skin(kind, tint) { const k = K(); return k && k.skin ? k.skin(kind, tint) : CBZ.cmat(tint == null ? 0x888888 : tint); }
  const _own = new Map();
  /* UNDER A ROOF. The sky's light falls on everything as if there were no roof,
     so whatever stands inside gives back only a share of it: DAY of it comes in
     by the doors and the rooflights, LAMP of it is the lamps, and goes with them
     (no light is ever added to the scene: the count is pinned). */
  const DAY = 0.27, LAMP = 0.29, insideMats = [];
  function indoors(m) { m.userData.ggBase = m.color.clone(); m._shared = true; insideMats.push(m); return m; }
  function inside(kind, tint) {
    const key = "in:" + kind + ":" + tint;
    if (_own.has(key)) return _own.get(key);
    const m = skin(kind, tint).clone(); m.userData = Object.assign({}, m.userData); m.name = "gg-docks-" + key;
    _own.set(key, indoors(m));
    return m;
  }
  let vcMat = null, vcIn = null;
  function paint(isIn) {                                  // small painted things: one material, colour in the vertex
    if (!vcMat) {
      vcMat = new THREE.MeshLambertMaterial({ vertexColors: true }); vcMat._shared = true;
      vcIn = indoors(new THREE.MeshLambertMaterial({ vertexColors: true }));
    }
    return isIn ? vcIn : vcMat;
  }
  const _c = new THREE.Color();
  function put(mat, g, o) {
    o = o || {};
    const kind = mat.userData && mat.userData.prisonKit;
    if (o.hex != null) {
      _c.set(o.hex); const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    } else if (kind && K() && K().worldUV) K().worldUV(g, o.tile || (K().TILE && K().TILE[kind]) || 2);
    const key = mat.uuid + (o.cast === false ? ":n" : "");
    let b = bucket.get(key); if (!b) bucket.set(key, b = { mat, list: [], cast: o.cast !== false });
    b.list.push(g.index ? g.toNonIndexed() : g);
  }
  function box(mat, x, y, z, w, h, d, o) {
    o = o || {};
    const g = new THREE.BoxGeometry(w, h, d);
    if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry);
    g.translate(x, y, z); put(mat, g, o);
  }
  // a box by its edges: x0..x1, y0..y1, z0..z1
  function slab(mat, x0, x1, y0, y1, z0, z1, o) { box(mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), o); }
  function cyl(mat, x, y, z, r, h, o) {
    o = o || {};
    const g = new THREE.CylinderGeometry(o.r1 != null ? o.r1 : r, r, h, o.seg || 14, 1, !!o.open);
    if (o.rz) g.rotateZ(o.rz); if (o.rx) g.rotateX(o.rx);
    g.translate(x, y, z); put(mat, g, o);
  }
  const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
  function bar(mat, a, b, r, o) {                         // a round bar from a to b
    _va.set(a[0], a[1], a[2]); _vb.set(b[0], b[1], b[2]);
    const L = _va.distanceTo(_vb); if (L < 1e-3) return;
    const g = new THREE.CylinderGeometry(r, r, L, (o && o.seg) || 6);
    g.applyQuaternion(_q.setFromUnitVectors(_up, _vb.clone().sub(_va).normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); put(mat, g, o);
  }
  function flush(name) {
    bucket.forEach(function (b) {
      const g = b.list.length === 1 ? b.list[0] : BGU.mergeGeometries(b.list);
      if (!g) { console.error("[gungame docks] a mesh did not merge:", b.mat.name); return; }
      const m = new THREE.Mesh(g, b.mat);
      m.castShadow = b.cast; m.receiveShadow = true; m.name = name; m.matrixAutoUpdate = false;
      stage.add(m);
    });
    bucket.clear();
  }

  /* ---- what is solid ---------------------------------------------------------
     One box that stops bodies, eyes and rounds. `rm` is what it is made of to a
     round and `rt` how much of it (metres, both skins together); a solid with
     no rt is as thick as it is drawn (modes/gungame_rounds.js). */
  const PROXY = {};
  const PROXY_COL = { sheet: 0x8d979c, block: 0x9a958b, concrete: 0x8f8b84, cargo: 0x7a4a38, steel: 0x6d7478, wood: 0x9c7a4e, carton: 0xa8855a, gyp: 0xb9b4a8, sack: 0xb9ab8c, drum: 0x8a2a1c, plastic: 0xc9c4b0 };
  function proxyMat(rm) {
    if (PROXY[rm]) return PROXY[rm];
    const m = new THREE.MeshLambertMaterial({ color: PROXY_COL[rm] || 0x888888 });
    m.name = rm === "sheet" || rm === "cargo" || rm === "drum" ? "metal" : rm === "carton" || rm === "sack" || rm === "gyp" ? "cloth" : rm; m._shared = true;
    return (PROXY[rm] = m);
  }
  function mkSolid(x0, x1, z0, z1, y0, y1, rm, rt, o) {
    o = o || {};
    const c = { minX: O.x + Math.min(x0, x1), maxX: O.x + Math.max(x0, x1), minZ: O.z + Math.min(z0, z1), maxZ: O.z + Math.max(z0, z1), y0, y1, rm, rt: rt || 0 };
    if (o.noStep) c.noStep = true;
    if (o.los !== false) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX, y1 - y0, c.maxZ - c.minZ), proxyMat(rm));
      m.position.set((c.minX + c.maxX) / 2, (y0 + y1) / 2, (c.minZ + c.maxZ) / 2);
      m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.matrixAutoUpdate = false;
      m.userData.rm = rm; m.userData.rt = rt || 0; m.userData.gg = true;
      c.ref = m;
    }
    return c;
  }
  function solid(x0, x1, z0, z1, y0, y1, rm, rt, o) {
    const c = mkSolid(x0, x1, z0, z1, y0, y1, rm, rt, o);
    cols.push(c); if (c.ref) los.push(c.ref);
    return c;
  }
  // under a ramp: steps of solid, each a hand under the surface so it never holds whoever is on it
  function rampSolid(f, rm) {
    const run = f.ax === "x" ? f.x1 - f.x0 : f.z1 - f.z0, n = Math.ceil(run / 0.5);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, h = Math.min(f.a + (f.b - f.a) * t0, f.a + (f.b - f.a) * t1) - 0.3;
      if (h < 0.12) continue;
      if (f.ax === "x") solid(f.x0 + run * t0, f.x0 + run * t1, f.z0, f.z1, 0, h, rm);
      else solid(f.x0, f.x1, f.z0 + run * t0, f.z0 + run * t1, 0, h, rm);
    }
  }
  function rampSkin(mat, f, th, o) {                       // the drawn slope: a wedge from the ground, or a plate th thick
    const x0 = f.x0, x1 = f.x1, z0 = f.z0, z1 = f.z1;
    const h = f.ax === "x" ? [f.a, f.b, f.a, f.b] : [f.a, f.a, f.b, f.b];
    const lo = (y) => (th ? y - th : 0);
    const T = [[x0, h[0], z0], [x1, h[1], z0], [x0, h[2], z1], [x1, h[3], z1]], B = T.map((p) => [p[0], lo(p[1]), p[2]]);
    const P = [], N = [];
    const quad = function (a, b, c, d) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(n[0], n[1], n[2]);
      if (L < 1e-6) return;
      for (const p of [a, b, c, a, c, d]) { P.push(p[0], p[1], p[2]); N.push(n[0] / L, n[1] / L, n[2] / L); }
    };
    quad(T[0], T[2], T[3], T[1]);                          // top
    quad(B[0], T[0], T[1], B[1]); quad(B[3], T[3], T[2], B[2]);
    quad(B[2], T[2], T[0], B[0]); quad(B[1], T[1], T[3], B[3]);
    if (th) quad(B[0], B[1], B[3], B[2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
    put(mat, g, o);
  }
  function rail(x0, z0, x1, z1, y, o) {                    // a pipe guard rail: stops a body, not a round
    o = o || {};
    const m = o.mat || skin("steel", 0xd6a51c), L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.4)), y1 = o.y1 != null ? o.y1 : y;
    const Y = (t) => y + (y1 - y) * t;
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; bar(m, [x, Y(t), z], [x, Y(t) + 1.05, z], 0.022, { cast: false }); }
    for (const h of [0.55, 1.05]) bar(m, [x0, Y(0) + h, z0], [x1, Y(1) + h, z1], 0.022, { cast: h > 1 });
    if (o.solid !== false) {
      const s = 0.05, seg = y1 === y ? 1 : Math.ceil(L / 0.6);
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg, t1 = (i + 1) / seg;
        solid(x0 + (x1 - x0) * t0 - (x0 === x1 ? s : 0), x0 + (x1 - x0) * t1 + (x0 === x1 ? s : 0), z0 + (z1 - z0) * t0 - (z0 === z1 ? s : 0), z0 + (z1 - z0) * t1 + (z0 === z1 ? s : 0),
          Math.min(Y(t0), Y(t1)) + 0.1, Math.max(Y(t0), Y(t1)) + 1.05, "steel", 0, { los: false });
      }
    }
  }

  // ---- containers: city/railstock.js boxes, one instanced draw a size --------------
  const boxes = [];                                        // {x,y,z,along:'x'|'z',len,lv,u}
  function stackAt(x, z, along, len, n, o) {
    o = o || {};
    const L = len === 20 ? 6.058 : 12.192, W = 2.438, hx = along === "x" ? L / 2 : W / 2, hz = along === "x" ? W / 2 : L / 2;
    for (let i = 0; i < n; i++) boxes.push({ x, y: (o.y || 0) + i * TOP, z, along, len, lv: o.lv || "near", u: hash(Math.round(x * 7 + i * 31), Math.round(z * 7), 411), f: hash(Math.round(x * 3), Math.round(z * 3 + i * 17), 412), flip: o.flip });
    if (o.solid !== false) solid(x - hx, x + hx, z - hz, z + hz, o.y || 0, (o.y || 0) + n * TOP - 0.02, "cargo", 0);
  }
  function drawBoxes() {
    const RS = CBZ.railStock; if (!RS) return;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mat._shared = true;
    const groups = {};
    for (const b of boxes) (groups[b.lv + b.len] || (groups[b.lv + b.len] = [])).push(b);
    const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const k in groups) {
      const L = groups[k], im = new THREE.InstancedMesh(RS.container(L[0].lv, { len: L[0].len, lean: CBZ.deviceClass === "phone" }), mat, L.length);
      L.forEach(function (b, i) {
        q.setFromAxisAngle(up, (b.along === "x" ? Math.PI / 2 : 0) + (b.flip ? Math.PI : 0));
        im.setMatrixAt(i, m4.compose(p.set(b.x, b.y, b.z), q, one));
        const cc = RS.containerPaint(b.u, b.f * b.f); im.setColorAt(i, c.setRGB(cc[0], cc[1], cc[2]));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere(); im.castShadow = L[0].lv === "near"; im.receiveShadow = true; im.name = "gg-docks-containers"; im.matrixAutoUpdate = false;
      stage.add(im);
    }
    D.boxMat = mat;
  }

  // ---- signs: words on one sheet (city/kingsport_docks.js harbourKit) ----------------
  const words = [];
  function sign(t, x, y, z, r, w, h, bg, fg) { words.push({ t, x, y, z, r, w, h, bg, fg }); }

  // =============================================================================
  //  THE PLACE
  // =============================================================================
  function ground() {
    // the yard: a slab with its joints, worn where the machines run
    const concrete = skin("concrete", 0xffffff).clone(); concrete.vertexColors = true; concrete._shared = true; concrete.name = "gg-docks-yard";
    concrete.color.set(0xffffff);
    const nx = 110, nz = 76, x0 = -55, z0 = -27.9, sx = 1, sz = 0.88;
    const P = [], N = [], C = [], U = [], I = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * sx, z = z0 + j * sz;
      P.push(x, 0, z); N.push(0, 1, 0); U.push(x / 2, z / 2);
      let l = 0.40 + (hash(i, j, 5) - 0.5) * 0.035;
      l += (Math.sin(x * 0.21 + z * 0.13) + Math.sin(x * 0.07 - z * 0.31)) * 0.016;
      // tyre wear: the quay lane, the ramps, the east and west runs
      const lane = Math.exp(-Math.pow((z + 16.2) / 1.1, 2)) + Math.exp(-Math.pow((z + 19.4) / 1.1, 2)) + 0.7 * Math.exp(-Math.pow((z - 18.6) / 1.0, 2));
      l -= 0.07 * lane;
      if (z < -26.4) l += 0.05;                             // the cope
      if (z > 13.4 && z < 16.2) l -= 0.05;                  // oil between the rails
      C.push(l * 1.01, l * 0.985, l * 0.94);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; I.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const m = new THREE.Mesh(g, concrete); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = "gg-docks-yard"; stage.add(m);
    // the port beyond the wall, and the basin
    outside();
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 700), new THREE.MeshLambertMaterial({ color: 0x24363c })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -2.4, -27.9 - 350); sea.updateMatrix(); sea.matrixAutoUpdate = false; stage.add(sea);
    slab(skin("concrete", 0x55524c), -60, 60, -6, -0.002, -28.1, -27.9);                                     // the quay face
    // paint on the slab
    const yel = new THREE.MeshLambertMaterial({ color: 0xc99a20, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), wht = new THREE.MeshLambertMaterial({ color: 0xb9b7ac, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const line = function (mat, x, z, w, d) { const q = new THREE.PlaneGeometry(w, d); q.rotateX(-Math.PI / 2); q.translate(x, 0.012, z); put(mat, q, { cast: false }); };
    line(yel, 0, -26.2, 88, 0.14);
    for (let x = -40; x < 42; x += 4.4) line(wht, x, -17.8, 2.2, 0.12);
    // the crane's landing box, hatched: where it sets down is painted on the ground
    line(yel, -2, -20.5, 13.2, 0.16); line(yel, -2, -17.5, 13.2, 0.16); line(yel, -8.55, -19, 0.16, 3); line(yel, 4.55, -19, 0.16, 3);
    for (let i = 0; i < 9; i++) line(yel, -7.6 + i * 1.4, -19, 0.12, 2.9);
    for (const z of [19.6, 23.4]) line(wht, 0, z, 60, 0.1);
    // rails: flush in the slab, the siding's and the crane's
    const steel = skin("steel", 0x4a4d50);
    for (const z of [13.98, 15.42]) slab(steel, -44, 23.4, -0.02, 0.028, z - 0.035, z + 0.035, { cast: false });
    for (const z of [-25.5, -12.6]) slab(steel, -55, 55, -0.02, 0.024, z - 0.05, z + 0.05, { cast: false });
    // the buffer stop
    slab(skin("steel", 0x9a2f1c), 23.2, 23.6, 0.55, 1.15, 13.6, 15.8); for (const z of [14, 15.4]) { slab(steel, 23.3, 23.5, 0, 1.0, z - 0.08, z + 0.08); bar(steel, [24.7, 0.05, z], [23.5, 0.95, z], 0.05); }
    solid(23.1, 24.0, 13.5, 15.9, 0, 1.2, "steel", 0.06);
  }

  /* WHAT IS OUT THERE, from the office and the top of the stack: the quay goes on
     both ways, the port road behind the wall, sheds, a tank farm, and land going
     off into the haze. One sheet, its colour in its corners; nothing here is ever
     walked on. */
  function outside() {
    const X = [-1100, -700, -420, -260, -170, -110, -75, -55, -30, 0, 30, 55, 75, 110, 170, 260, 420, 700, 1100], Z = [-27.9, -8, 12, 28, 31.9, 32, 40, 40.1, 52, 74, 110, 170, 260, 420, 700, 1100];
    const P = [], N = [], C = [], I = [], w = X.length, slabC = [0.275, 0.27, 0.258], roadC = [0.17, 0.17, 0.176], dirt = [0.27, 0.265, 0.215], haze = [0.35, 0.385, 0.395], c = [0, 0, 0];
    const mix = function (a, k) { for (let i = 0; i < 3; i++) c[i] += (a[i] - c[i]) * k; };
    Z.forEach(function (z, j) { X.forEach(function (x, i) {
      const far = Math.max(Math.abs(x) - 60, z - 40, 0);
      for (let q = 0; q < 3; q++) c[q] = slabC[q];
      if (z >= 32 && z <= 40) mix(roadC, 1); else mix(dirt, Math.min(1, Math.max(0, (far - 60) / 200)));
      mix(haze, Math.min(0.85, far / 900));
      const l = 1 + (hash(i * 7 + 3, j * 5 + 1, 61) - 0.5) * 0.12;
      P.push(x, -0.06, z); N.push(0, 1, 0); C.push(c[0] * l, c[1] * l, c[2] * l);
    }); });
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < w; i++) { const a = j * w + i, b = a + 1, d = a + w, e = d + 1; I.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    const m = new THREE.Mesh(g, paint(false)); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = "gg-docks-land"; stage.add(m);
    const Q = paint(false), box = (x0, x1, y0, y1, z0, z1, hex) => slab(Q, x0, x1, y0, y1, z0, z1, { hex, cast: false });
    for (const e of [-1, 1]) box(e * 60, e * 1100, -6, -0.07, -28.1, -27.9, 0x55524c);                                  // the quay face, on and on
    for (let x = -300; x < 300; x += 12) box(x, x + 5, -0.05, -0.03, 35.93, 36.07, 0xb9b7ac);                             // the road's middle line
    // sheds along the road and down the quay, the gable to us; a tank farm behind them
    const hut = function (x, z, W, L, h, hex, roof) { box(x - W / 2, x + W / 2, -0.06, h, z - L / 2, z + L / 2, hex); for (const s of [-1, 1]) { const q = new THREE.BoxGeometry(W / 2 + 0.8, 0.25, L + 1.2); q.rotateZ(-s * 0.16); q.translate(x + s * W / 4, h + W * 0.04, z); put(Q, q, { hex: roof, cast: false }); } box(x - W * 0.2, x + W * 0.2, 0, h * 0.62, z - L / 2 - 0.12, z - L / 2, 0x3a4246); };
    hut(-92, 84, 26, 60, 9, 0x3c4245, 0x47525a); hut(-52, 90, 26, 60, 9, 0x423f37, 0x4f4c46); hut(18, 96, 30, 66, 10, 0x373d40, 0x3f4a50); hut(66, 92, 30, 60, 9, 0x433c2f, 0x4a453c);
    hut(116, 6, 24, 50, 8.5, 0x3d4442, 0x465157); hut(-118, 6, 24, 50, 8.5, 0x413d35, 0x4a453c); hut(170, 12, 26, 60, 10, 0x3c4245, 0x3f4a50); hut(-176, 14, 26, 60, 10, 0x373d40, 0x47525a); hut(140, 110, 34, 70, 11, 0x404344, 0x47525a);
    for (const q of [[-150, 130, 11, 13], [-122, 148, 11, 13], [-152, 164, 9, 11], [-196, 142, 13, 14]]) { const t = new THREE.CylinderGeometry(q[2], q[2], q[3], 28); t.translate(q[0], q[3] / 2, q[1]); put(Q, t, { hex: 0x6a6e6b, cast: false }); }
    // the town behind the port: blocks, paler the further off
    const _hz = new THREE.Color(0.47, 0.52, 0.545);
    for (let i = 0; i < 46; i++) { const a = -1.15 + 2.3 * hash(i, 3, 17), r = 330 + 380 * hash(i, 9, 17), x = Math.sin(a) * r, z = 60 + Math.cos(a) * r * 0.9, h = 9 + 34 * Math.pow(hash(i, 5, 17), 2.2), W = 14 + 22 * hash(i, 7, 17), k = Math.min(0.8, r / 900); _c.setRGB(0.33, 0.325, 0.31).lerp(_hz, k); box(x - W / 2, x + W / 2, -0.06, h, z - W / 2, z + W / 2, _c.getHex()); }
  }

  function shed() {
    const sheetO = skin("corrugated", 0x7f9298), blk = skin("block", 0xa9a397), frame = skin("steel", 0x3d5560), base = skin("concrete", 0x77736b);
    const inBlk = inside("block", 0xa9a397), inFloor = inside("concrete", 0x6d6a63), inSheet = inside("corrugated", 0x9aa7aa), beam = inside("steel", 0x55707c);
    const E = 7.6, HB = DECK + 1.1;                         // eaves, top of the block
    // the deck: a concrete box 1.1 m high with a rubber-faced platform edge
    slab(base, -24, 20, 0, DECK - 0.02, -8, 13); slab(inFloor, -24, 20, DECK - 0.02, DECK, -7.9, 9.9, { cast: false }); slab(base, -24, 20, DECK - 0.02, DECK, 9.9, 13, { cast: false });
    solid(-24, 20, -8, 13, 0, DECK - 0.06, "concrete");
    slab(skin("steel", 0x1f2021), -24, 20, 0.62, 0.94, 13, 13.1); slab(skin("steel", 0xc99a20), -24, 20, DECK - 0.12, DECK + 0.006, 12.86, 13.02, { cast: false });
    /* a wall: block to 1.1 m over the floor, sheet on steel above it, with
       openings [from, to, bottom, top] cut clean through. Its inner face is a
       skin of its own, in the shed's light and not the yard's */
    const wall = function (ax, at, a0, a1, holes) {
      const s = at > 0 ? -1 : 1;
      const piece = function (u0, u1, y0, y1) {
        if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return;
        if (y0 < HB - 0.01 && y1 > HB + 0.01) { piece(u0, u1, y0, HB); piece(u0, u1, HB, y1); return; }
        const low = y1 <= HB + 0.01, t = low ? 0.1 : 0.03, m = low ? blk : sheetO;
        if (ax === "x") { slab(m, u0, u1, y0, y1, at - t, at + t); solid(u0, u1, at - Math.max(0.05, t), at + Math.max(0.05, t), y0, y1, low ? "block" : "sheet", low ? 0 : 0.0009); const q = at + s * (low ? 0.105 : 0.045); slab(low ? inBlk : inSheet, u0, u1, y0, y1, q - 0.01, q + 0.01, { cast: false }); }
        else { slab(m, at - t, at + t, y0, y1, u0, u1); solid(at - Math.max(0.05, t), at + Math.max(0.05, t), u0, u1, y0, y1, low ? "block" : "sheet", low ? 0 : 0.0009); const q = at + s * (low ? 0.105 : 0.045); slab(low ? inBlk : inSheet, q - 0.01, q + 0.01, y0, y1, u0, u1, { cast: false }); }
      };
      const cuts = [a0, a1]; for (const h of holes) cuts.push(h[0], h[1]); cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const u0 = cuts[i], u1 = cuts[i + 1]; if (u1 - u0 < 0.02) continue;
        let y = DECK; const mid = (u0 + u1) / 2;
        for (const h of holes.filter((q) => q[0] < mid && q[1] > mid).sort((p, q) => p[2] - q[2])) { piece(u0, u1, y, h[2]); y = h[3]; }
        piece(u0, u1, y, E);
      }
    };
    wall("x", -8, -24, 20, [[-17, -12.5, DECK, DECK + 3.7], [8, 12.5, DECK, DECK + 3.7]]);
    wall("x", 10, -24, 20, [[-22.4, -17.6, OFF + 0.85, OFF + 2.05], [-15.6, -12.4, DECK, DECK + 3], [-3, 1, DECK, DECK + 3], [11.4, 14.6, DECK, DECK + 3]]);
    wall("z", -24, -8, 10, [[-6.1, -4.9, DECK, DECK + 2.13], [3.9, 5.1, OFF, OFF + 2.13], [6.2, 9.4, OFF + 0.85, OFF + 2.05]]);
    wall("z", 20, -8, 10, [[-2.6, 0.2, DECK, DECK + 2.9]]);
    // steel: columns, rafters, ridge, girts
    for (let x = -24; x <= 20.1; x += 7.333) {
      for (const z of [-7.8, 9.8]) slab(beam, x - 0.12, x + 0.12, DECK, E, z - 0.14, z + 0.14);
      for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.16, 0.34, 9.06); g.rotateX(s * Math.atan2(1.0, 9)); g.translate(x, E + 0.32, 1 + s * 4.5); put(beam, g, {}); }
      bar(beam, [x, E - 0.05, -7.8], [x, E - 0.05, 9.8], 0.025, { cast: false });
    }
    slab(beam, -24, 20, E - 0.22, E, -7.95, -7.75); slab(beam, -24, 20, E - 0.22, E, 9.75, 9.95);
    for (const x of [-24.05, 20.05]) for (const z of [-8.05, 10.05]) slab(frame, x - 0.12, x + 0.12, DECK, E, z - 0.12, z + 0.12);
    // the roof: two pitches of sheet, with six rooflights let into it
    const roof = skin("corrugated", 0x6b7a80), roofIn = inSheet, lite = new THREE.MeshBasicMaterial({ color: 0xcfd9d6 }); D.lite = lite;
    for (const s of [-1, 1]) {
      const a = s * Math.atan2(1.0, 9), L = Math.hypot(9.4, 1.04);
      for (const M of [[roof, 0.6, 0.03, true], [roofIn, 0.55, 0.012, false]]) { const g = new THREE.BoxGeometry(45, M[2], L); g.rotateX(a); g.translate(-2, E + M[1], 1 + s * 4.62); put(M[0], g, { cast: M[3] }); }
      for (const x of [-16, -2, 12]) { const g = new THREE.BoxGeometry(1.1, 0.012, 5.2); g.rotateX(a); g.translate(x, E + 0.535, 1 + s * 4.6); put(lite, g, { cast: false }); }
    }
    slab(roof, -24.5, 20.5, E + 1.06, E + 1.16, 0.7, 1.3);
    for (const x of [-24, 20]) for (const s of [-1, 1]) { // gable ends
      const P = [[x, E, 1 - 9], [x, E, 1 + 9], [x, E + 1.05, 1]], n = x < 0 ? -1 : 1, T = s > 0 ? P : [P[0], P[2], P[1]];
      const g = new THREE.BufferGeometry(); const v = []; for (const p of T) v.push(p[0] + (s * 0.01), p[1], p[2]);
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute([s, 0, 0, s, 0, 0, s, 0, 0], 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(6), 2));
      put(n * s > 0 ? sheetO : inSheet, g, {});
    }
    solid(-24.5, 20.5, -8.4, 10.4, E, E + 0.9, "sheet", 0.0009);
    // the platform's canopy, hung off the wall
    { const g = new THREE.BoxGeometry(44, 0.05, 3.7); g.rotateX(-0.06); g.translate(-2, 5.25, 11.8); put(roof, g, {}); }
    for (let x = -22; x <= 20; x += 7) bar(frame, [x, 6.6, 10.05], [x, 5.25, 13.3], 0.03, { cast: false });
    // the sign on both long faces
    sign("9", -2, 6.0, -8.07, Math.PI, 2.6, 2.6, null, "#e8e4d4"); sign("TRANSIT SHED", 2.6, 5.7, -8.07, Math.PI, 5.4, 0.7, null, "#e8e4d4");
    sign("9", 6.5, 6.55, 10.07, 0, 1.4, 1.4, null, "#e8e4d4");
    // the ramps and steps
    for (const i of [1, 2, 3, 4, 5]) { rampSkin(base, FLOOR[i]); rampSolid(FLOOR[i], "concrete"); }
    rampSkin(skin("grating", 0x8d949a), FLOOR[6], 0.08); rampSolid(FLOOR[6], "concrete");
    rampSkin(base, FLOOR[7]); rampSolid(FLOOR[7], "concrete");
    // kerb angles on the quay ramps
    const yel = skin("steel", 0xc99a20);
    for (const f of [FLOOR[1], FLOOR[2]]) for (const x of [f.x0, f.x1]) { const g = new THREE.BoxGeometry(0.1, 0.16, 4.15); g.rotateX(-Math.atan2(DECK, 4)); g.translate(x, DECK / 2 + 0.05, -10); put(yel, g, { cast: false }); }
  }

  function office() {
    const blk = skin("block", 0x9c968a), gyp = inside("panel", 0xb9b2a0), flr = inside("wood", 0x7a6248), steel = skin("steel", 0x3b4a52), yel = skin("steel", 0xd6a51c);
    // the store under it: solid block, no way in and nothing that says there is
    slab(inside("block", 0xa39c8e), -23.85, -16.5, DECK, OFF - 0.24, 0, 9.85); solid(-23.95, -16.5, 0, 9.95, DECK, OFF - 0.06, "block");
    slab(steel, -23.95, -16.4, OFF - 0.24, OFF - 0.02, -0.06, 9.95); slab(flr, -23.9, -16.5, OFF - 0.02, OFF, 0, 9.9, { cast: false });
    // the ceiling
    slab(gyp, -23.95, -16.4, 6.62, 6.74, -0.05, 9.95); solid(-23.95, -16.4, -0.05, 9.95, 6.62, 6.78, "gyp", 0.025);
    // partitions: board to the sill, glass, a header. Board hides you; it does not stop a rifle
    const part = function (ax, at, a0, a1) {
      const s = function (y0, y1, m, rm, rt, t) { if (ax === "x") { slab(m, a0, a1, y0, y1, at - t / 2, at + t / 2); solid(a0, a1, at - 0.06, at + 0.06, y0, y1, rm, rt); } else { slab(m, at - t / 2, at + t / 2, y0, y1, a0, a1); solid(at - 0.06, at + 0.06, a0, a1, y0, y1, rm, rt); } };
      s(OFF, OFF + 0.92, gyp, "gyp", 0.025, 0.1); s(6.2, 6.62, gyp, "gyp", 0.025, 0.1);
      const n = Math.max(1, Math.round((a1 - a0) / 1.9));
      for (let i = 0; i <= n; i++) { const u = a0 + (a1 - a0) * i / n; if (ax === "x") slab(steel, u - 0.03, u + 0.03, OFF + 0.92, 6.2, at - 0.04, at + 0.04); else slab(steel, at - 0.04, at + 0.04, OFF + 0.92, 6.2, u - 0.03, u + 0.03); }
      for (let i = 0; i < n; i++) { const u = a0 + (a1 - a0) * (i + 0.5) / n, w = (a1 - a0) / n - 0.07; glassSpecs.push(ax === "x" ? { x: u, y: OFF + 1.56, z: at, w: w, h: 1.26, d: 0.03 } : { x: at, y: OFF + 1.56, z: u, w: 0.03, h: 1.26, d: w }); }
    };
    part("z", -16.5, 0.05, 9.9);
    part("x", 0, -18.6, -16.5); part("x", 0, -23.9, -20.4);
    slab(gyp, -20.4, -18.6, 6.1, 6.62, -0.05, 0.05); solid(-20.4, -18.6, -0.06, 0.06, 6.1, 6.62, "gyp", 0.025);
    // windows let into the shed's own sheet: south over the siding, west over the yard
    for (const w of [["x", 10, -22.4, -17.6], ["z", -24, 6.2, 9.4]]) {
      const n = 3, L = (w[3] - w[2]) / n;
      for (let i = 0; i < n; i++) glassSpecs.push(w[0] === "x" ? { x: w[2] + L * (i + 0.5), y: OFF + 1.45, z: w[1], w: L - 0.08, h: 1.2, d: 0.03 } : { x: w[1], y: OFF + 1.45, z: w[2] + L * (i + 0.5), w: 0.03, h: 1.2, d: L - 0.08 });
    }
    // the stairs: treads on two stringers, a rail down the open side
    const flight = function (f, side, railX) {
      const run = f.z1 - f.z0, n = Math.round((f.b - f.a) / 0.19);
      for (let i = 0; i < n; i++) { const z = f.z0 + run * (i + 0.5) / n, y = f.a + (f.b - f.a) * (i + 1) / n - 0.06; slab(skin("grating", 0x8d949a), f.x0 + 0.05, f.x1 - 0.05, y - 0.02, y + 0.02, z - run / n * 0.6, z + run / n * 0.6, { cast: false }); }
      for (const x of [f.x0 + 0.03, f.x1 - 0.03]) { const g = new THREE.BoxGeometry(0.05, 0.26, Math.hypot(run, f.b - f.a)); g.rotateX(-Math.atan2(f.b - f.a, run)); g.translate(x, (f.a + f.b) / 2 - 0.12, (f.z0 + f.z1) / 2); put(steel, g, {}); }
      for (const x of railX) rail(x, f.z0, x, f.z1, f.a, { y1: f.b, mat: yel });
    };
    flight(FLOOR[13], 0, [-20.3, -18.7]); rampSolid(Object.assign({}, FLOOR[13]), "steel");
    slab(blk, -26.2, -24.1, 0, OFF - 0.04, 3.4, 5.6); solid(-26.2, -24.05, 3.4, 5.6, 0, OFF - 0.06, "block");
    { const f = FLOOR[14]; rampSkin(blk, { x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, ax: "z", a: f.a - 0.02, b: f.b - 0.2 }); flight(f, 0, [-26.2]); rampSolid(f, "block"); }
    rail(-26.2, 3.4, -26.2, 5.6, OFF, { mat: yel }); rail(-26.2, 5.6, -24.1, 5.6, OFF, { mat: yel });
    // inside: two desks under the glass, a bench, the files. Each stops what it would
    const P = paint(true);
    const desk = function (x, z, w, d) { slab(P, x - w / 2, x + w / 2, OFF + 0.7, OFF + 0.74, z - d / 2, z + d / 2, { hex: 0x8a6f4d }); for (const sx of [-1, 1]) slab(P, x + sx * (w / 2 - 0.22) - 0.2, x + sx * (w / 2 - 0.22) + 0.2, OFF, OFF + 0.7, z - d / 2 + 0.05, z + d / 2 - 0.05, { hex: 0x5c6468 }); solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, OFF, OFF + 0.74, "wood", 0.04, { noStep: true }); };
    desk(-17.5, 3.4, 0.8, 1.8); desk(-17.5, 7.4, 0.8, 1.8); desk(-21, 9.2, 2.2, 0.8);
    for (const z of [3.1, 7.6]) { slab(P, -17.42, -17.36, OFF + 0.86, OFF + 1.18, z - 0.27, z + 0.27, { hex: 0x15181a }); slab(P, -17.55, -17.25, OFF + 0.74, OFF + 0.76, z - 0.1, z + 0.1, { hex: 0x15181a }); slab(P, -17.41, -17.37, OFF + 0.74, OFF + 0.9, z - 0.03, z + 0.03, { hex: 0x15181a }); }
    slab(P, -23.7, -23.1, OFF, OFF + 1.35, 0.4, 2.2, { hex: 0x6a7374 }); solid(-23.8, -23.1, 0.4, 2.2, OFF, OFF + 1.35, "steel", 0.004);
  }

  // pallets of sacks and cartons on racks: cover you can be shot through
  const CART = [0xa07c50, 0x97724a, 0xab875a, 0x8c6a44];
  function cartons(x0, x1, y0, y1, z0, z1, k) {
    const nx = Math.max(1, Math.round((x1 - x0) / 0.6)), ny = Math.max(1, Math.round((y1 - y0) / 0.42)), P = paint(true);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, c = y0 + (y1 - y0) * j / ny, d = y0 + (y1 - y0) * (j + 1) / ny, r = hash(i + k * 13, j + k * 7, 77);
      if (j === ny - 1 && r < 0.14) continue;               // one gone off the top
      slab(P, a + 0.012, b - 0.012, c, d - 0.01, z0 + 0.03 * r, z1 - 0.03 * (1 - r), { hex: CART[(r * 4) | 0], cast: j === ny - 1 });
      slab(P, (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, c + 0.004, d - 0.008, z0 + 0.03 * r - 0.004, z1 - 0.03 * (1 - r) + 0.004, { hex: 0xc9b48a, cast: false });
    }
  }
  function pallet(x, z, y, w, d, isIn) { const P = paint(isIn); for (let i = 0; i < 5; i++) slab(P, x - w / 2 + w * i / 5 + 0.01, x - w / 2 + w * (i + 1) / 5 - 0.03, y + 0.11, y + 0.14, z - d / 2, z + d / 2, { hex: 0x9c7a4e, cast: false }); for (const s of [-1, 0, 1]) slab(P, x - w / 2, x + w / 2, y, y + 0.11, z + s * (d / 2 - 0.06) - 0.05, z + s * (d / 2 - 0.06) + 0.05, { hex: 0x7d6040, cast: false }); }
  function sackPallet(x, z, y, n, isIn) {
    const P = paint(isIn); pallet(x, z, y, 1.2, 1.2, isIn);
    for (let j = 0; j < n; j++) for (let i = 0; i < 4; i++) { const r = hash(Math.round(x * 5) + i, Math.round(z * 5) + j, 91), sx = i % 2 ? 0.29 : -0.29, sz = i < 2 ? -0.29 : 0.29, g = new THREE.BoxGeometry(0.58, 0.16, 0.56, 3, 1, 3); // a sack sags: its rim is thin and its middle is full
      const p = g.attributes.position; for (let v = 0; v < p.count; v++) { const e = Math.max(Math.abs(p.getX(v)) / 0.29, Math.abs(p.getZ(v)) / 0.28); p.setY(v, p.getY(v) * (e > 0.9 ? 0.62 : 1.04)); }
      g.computeVertexNormals(); g.rotateY((r - 0.5) * 0.12 + (j % 2) * Math.PI / 2); g.translate(x + sx, y + 0.22 + j * 0.155, z + sz); put(P, g, { hex: r < 0.5 ? 0xb8aa8a : 0xaa9c7c }); }
    solid(x - 0.6, x + 0.6, z - 0.6, z + 0.6, y, y + 0.15 + n * 0.155, "sack");
  }
  function crate(x, z, y, w, h, d, isIn) {
    const P = paint(isIn);
    slab(P, x - w / 2 + 0.02, x + w / 2 - 0.02, y + 0.08, y + h, z - d / 2 + 0.02, z + d / 2 - 0.02, { hex: 0xa07e52 });
    for (const sy of [y + 0.13, y + h - 0.06]) for (const s of [-1, 1]) { slab(P, x - w / 2, x + w / 2, sy - 0.05, sy + 0.05, z + s * d / 2 - 0.012, z + s * d / 2 + 0.012, { hex: 0x86673f, cast: false }); slab(P, x + s * w / 2 - 0.012, x + s * w / 2 + 0.012, sy - 0.05, sy + 0.05, z - d / 2, z + d / 2, { hex: 0x86673f, cast: false }); }
    for (const sx of [-1, 1]) for (const s of [-1, 1]) slab(P, x + sx * (w / 2 - 0.05) - 0.05, x + sx * (w / 2 - 0.05) + 0.05, y, y + h, z + s * d / 2 - 0.016, z + s * d / 2 + 0.016, { hex: 0x86673f, cast: false });
    solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, "wood", 0.05);
  }
  function goods() {
    const up = inside("steel", 0x2f5f9a), bm = inside("steel", 0xc8641e);
    // two rack rows, a gap to walk through in the middle of each
    for (const R of [[-3.1, [-9.6, -6.9, -4.2], [0.2, 2.9]], [4.9, [-9.6, -6.9], [-1.0, 1.7, 4.4]]]) {
      const z = R[0];
      for (const x of R[1].concat(R[2])) {
        for (const px of [x, x + 2.7]) for (const s of [-0.5, 0.5]) slab(up, px - 0.045, px + 0.045, DECK, DECK + 4.3, z + s - 0.04, z + s + 0.04);
        for (const y of [DECK + 1.55, DECK + 3.0]) { for (const s of [-0.5, 0.5]) slab(bm, x, x + 2.7, y - 0.06, y + 0.06, z + s - 0.025, z + s + 0.025); slab(up, x + 0.05, x + 2.65, y + 0.05, y + 0.07, z - 0.5, z + 0.5, { cast: false }); }
        for (const e of [0, 1]) {
          const a = x + 0.12 + e * 1.26, b = a + 1.18, k = Math.round(x * 10 + z * 3 + e * 5);
          pallet((a + b) / 2, z, DECK, 1.16, 0.98, true); cartons(a, b, DECK + 0.14, DECK + 1.34, z - 0.47, z + 0.47, k);
          if (hash(k, 3, 55) < 0.8) { cartons(a, b, DECK + 1.64, DECK + 2.6 - 0.3 * hash(k, 4, 55), z - 0.46, z + 0.46, k + 40); solid(a, b, z - 0.47, z + 0.47, DECK + 1.6, DECK + 2.6, "carton"); }
          if (hash(k, 5, 55) < 0.55) cartons(a, b, DECK + 3.08, DECK + 3.9, z - 0.46, z + 0.46, k + 80);
        }
        solid(x - 0.05, x + 2.75, z - 0.52, z + 0.52, DECK, DECK + 1.36, "carton");
      }
    }
    // loose on the floor: what the men were moving
    sackPallet(-13.4, -4.6, DECK, 6, true); sackPallet(7.2, -5.6, DECK, 7, true); sackPallet(14.2, -4.8, DECK, 6, true);
    crate(16.6, 3.6, DECK, 2.0, 1.5, 1.4, true); crate(10.6, 7.4, DECK, 1.3, 1.1, 1.3, true); sackPallet(-13.6, 6.4, DECK, 6, true); sackPallet(17.6, 8.2, DECK, 7, true);
    sackPallet(-7.6, 11.9, DECK, 5, false); crate(5.4, 11.6, DECK, 1.6, 1.15, 1.1, false); sackPallet(17.6, 11.9, DECK, 6, false);
    // on the stack: two crates to fight from behind
    crate(31.4, 0.6, TOP, 1.5, 1.15, 1.5, false); crate(36.6, -0.9, TOP, 1.9, 1.1, 1.2, false); crate(41.1, -1.3, TOP, 1.2, 1.15, 1.6, false);
    // the forklift, left with its forks down
    forklift(3.6, -6.0, DECK, 0.35);
  }
  function forklift(x, z, y, ry) {
    const P = paint(true), M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    const b = function (hex, x0, x1, y0, y1, z0, z1) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.applyMatrix4(M); put(P, g, { hex }); };
    const w = function (cx, cz, r, t) { const g = new THREE.CylinderGeometry(r, r, t, 16); g.rotateZ(Math.PI / 2); g.translate(cx, r, cz); g.applyMatrix4(M); put(P, g, { hex: 0x17181a }); const h = new THREE.CylinderGeometry(r * 0.5, r * 0.5, t + 0.02, 10); h.rotateZ(Math.PI / 2); h.translate(cx, r, cz); h.applyMatrix4(M); put(P, h, { hex: 0xb9bcbe, cast: false }); };
    b(0xc88a18, -0.52, 0.52, 0.22, 0.78, -0.95, 0.62); b(0x33383b, -0.5, 0.5, 0.3, 1.0, -1.25, -0.72); b(0x1d1f21, -0.26, 0.26, 0.78, 0.92, -0.5, 0.0); b(0x1d1f21, -0.26, 0.26, 0.92, 1.4, -0.56, -0.46);
    for (const sx of [-1, 1]) { b(0x24282a, sx * 0.47 - 0.03, sx * 0.47 + 0.03, 0.78, 2.1, -0.62, -0.55); b(0x24282a, sx * 0.47 - 0.03, sx * 0.47 + 0.03, 0.78, 2.1, 0.48, 0.55); b(0x3a4044, sx * 0.3 - 0.05, sx * 0.3 + 0.05, 0.1, 2.3, 0.72, 0.84); b(0x55595c, sx * 0.3 - 0.06, sx * 0.3 + 0.06, 0.04, 0.09, 0.84, 1.9); w(sx * 0.5, 0.42, 0.3, 0.2); w(sx * 0.48, -0.9, 0.24, 0.18); }
    b(0x24282a, -0.5, 0.5, 2.08, 2.14, -0.62, 0.55); b(0x3a4044, -0.45, 0.45, 0.3, 0.75, 0.82, 0.86);
    solid(x - 0.75, x + 0.75, z - 1.15, z + 1.1, y, y + 1.05, "steel", 0.03); solid(x - 0.6, x + 0.6, z + 0.5, z + 1.0, y + 1.05, y + 2.1, "steel", 0.006, { noStep: true });
    const p = new THREE.Vector3(0, 1.14, -0.98).applyMatrix4(M);
    addBottle(p.x, p.y, p.z, 0.16, 0.7, true, ry);          // the gas bottle strapped on behind the seat
  }

  function cars() {
    const RS = CBZ.railStock;
    const side = skin("corrugated", 0x6e2f1f), side2 = skin("corrugated", 0x2f4a3c), dark = skin("steel", 0x24272a), lining = skin("wood", 0x86694a), roof = skin("steel", 0x8b8f90);
    for (const C of [[-14, side], [13, side2]]) {
      const cx = C[0], m = C[1], X0 = cx - 7.6, X1 = cx + 7.6, Z0 = 13.18, Z1 = 16.18, Y1 = 3.95;
      slab(dark, X0, X1, 0.78, DECK - 0.03, Z0, Z1); slab(lining, X0 + 0.04, X1 - 0.04, DECK - 0.03, DECK, Z0 + 0.03, Z1 - 0.03, { cast: false });
      solid(X0, X1, 13.0, Z1, 0, DECK - 0.06, "steel", 0.02);
      for (const z of [Z0, Z1]) for (const s of [[X0, cx - 1.25], [cx + 1.25, X1]]) {
        slab(m, s[0], s[1], DECK, Y1, z - 0.03, z + 0.03); slab(lining, s[0] + 0.03, s[1] - 0.03, DECK, Y1 - 0.1, z + (z === Z0 ? 0.05 : -0.05) - 0.012, z + (z === Z0 ? 0.05 : -0.05) + 0.012, { cast: false });
        solid(s[0], s[1], z - 0.06, z + 0.06, DECK, Y1, "sheet", 0.0026);
      }
      // the doors, run back along the side on their rail
      for (const z of [[Z0, -1], [Z1, 1]]) { slab(m, cx + 1.3, cx + 3.75, DECK + 0.02, Y1 - 0.18, z[0] + z[1] * 0.07 - 0.025, z[0] + z[1] * 0.07 + 0.025); slab(dark, cx - 1.4, cx + 3.9, Y1 - 0.2, Y1 - 0.12, z[0] + z[1] * 0.1 - 0.03, z[0] + z[1] * 0.1 + 0.03, { cast: false }); }
      for (const x of [X0, X1]) { slab(m, x - 0.03, x + 0.03, DECK, Y1, Z0, Z1); slab(lining, x + (x < cx ? 0.05 : -0.05) - 0.012, x + (x < cx ? 0.05 : -0.05) + 0.012, DECK, Y1 - 0.1, Z0 + 0.05, Z1 - 0.05, { cast: false }); solid(x - 0.06, x + 0.06, Z0, Z1, DECK, Y1, "sheet", 0.0026); }
      slab(roof, X0 - 0.05, X1 + 0.05, Y1, Y1 + 0.09, Z0 - 0.03, Z1 + 0.03); slab(roof, cx - 7.4, cx + 7.4, Y1 + 0.09, Y1 + 0.16, 14.3, 15.06); solid(X0, X1, Z0, Z1, Y1, Y1 + 0.14, "sheet", 0.0016);
      // trucks, wheels, couplers
      for (const bx of [cx - 5.2, cx + 5.2]) { for (const z of [13.9, 15.46]) { slab(dark, bx - 1.25, bx + 1.25, 0.42, 0.72, z - 0.08, z + 0.08); for (const wx of [-0.88, 0.88]) cyl(dark, bx + wx, 0.42, z, 0.42, 0.12, { rx: Math.PI / 2, seg: 18 }); } }
      for (const s of [-1, 1]) slab(dark, cx + s * 7.6 - 0.02, cx + s * 7.6 + s * 0.6, 0.78, 1.02, 14.55, 14.81);
      sign(cx < 0 ? "NPR 40221" : "NPR 40877", cx - 4.4, 3.1, Z1 + 0.045, 0, 2.6, 0.42, null, "#d8d2c0");
      sign(cx < 0 ? "NPR 40221" : "NPR 40877", cx - 4.4, 3.1, Z0 - 0.045, Math.PI, 2.6, 0.42, null, "#d8d2c0");
    }
    const plate = skin("grating", 0x8d949a);
    for (const i of [10, 11]) { rampSkin(plate, FLOOR[i], 0.07); rampSolid(FLOOR[i], "steel"); }
    // a third car, shut, at the far end of the siding: the lane's west wall
    if (RS && RS.boxcar) { const m = new THREE.Mesh(RS.boxcar({ body: [0.12, 0.15, 0.2] }), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.rotation.y = Math.PI / 2; m.position.set(-37.2, 0, 14.7); m.updateMatrix(); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; stage.add(m); solid(-44.8, -29.7, 13.1, 16.3, 0, 4.1, "sheet", 0.004); }
  }

  function yard() {
    // the walls of the place: stacks at both ends, the port wall behind the siding, the ship
    for (const e of [-1, 1]) { for (let i = 0; i < 5; i++) stackAt(e * 45.7, -21.4 + i * 12.35, "z", 40, 3, { flip: i % 2 === 0, solid: false }); solid(e * 44.45, e * 47, -28, 29, 0, 8, "cargo"); }
    const wall = skin("panel", 0x9a958b), cope = skin("concrete", 0x8a857b);
    slab(wall, -47, 47, 0, 3.4, 27.35, 27.6); slab(cope, -47, 47, 3.4, 3.5, 27.3, 27.65); solid(-47, 47, 27.3, 27.8, 0, 3.5, "concrete");
    for (let x = -46; x <= 46; x += 4) bar(skin("galv", 0xa7afb7), [x, 3.5, 27.47], [x, 4.7, 27.47], 0.03, { cast: false });
    { const g = new THREE.PlaneGeometry(94, 1.2); g.translate(0, 4.1, 27.47); put(skin("chainlink", 0xb3bac1), g, { cast: false }); }
    // the quay lane
    stackAt(-33, -21.8, "x", 40, 1); stackAt(-24.6, -16.2, "z", 20, 2); stackAt(27, -23.4, "z", 20, 2); stackAt(16.2, -16.6, "x", 20, 1);
    // hatch covers off the ship, stacked: chest high, long
    for (let i = 0; i < 3; i++) slab(skin("steel", i % 2 ? 0x7a4030 : 0x6d3628), 13.4 + i * 0.12, 21 + i * 0.12, 0.05 + i * 0.36, 0.34 + i * 0.36, -25.2, -22.2); solid(13.4, 21.3, -25.2, -22.2, 0, 1.1, "steel", 0.03);
    // coils, chocked
    for (const c of [[-38.4, -14.4], [-36.5, -14.4], [-40.6, -8.6]]) { cyl(skin("galv", 0x9ba3a9), c[0], 0.86, c[1], 0.82, 1.35, { rx: Math.PI / 2, seg: 26 }); cyl(skin("steel", 0x1d1f20), c[0], 0.86, c[1], 0.3, 1.37, { rx: Math.PI / 2, seg: 16 }); slab(paint(false), c[0] - 0.8, c[0] + 0.8, 0, 0.1, c[1] - 0.5, c[1] + 0.5, { hex: 0x7d6040 }); solid(c[0] - 0.8, c[0] + 0.8, c[1] - 0.68, c[1] + 0.68, 0, 1.6, "steel", 0, { noStep: true }); }
    // west yard
    stackAt(-33.6, 2, "z", 40, 2); stackAt(-40.4, 9.6, "x", 20, 1); 
    // the siding side
    stackAt(-27, 21.6, "x", 40, 2); stackAt(3, 22.3, "x", 40, 2); stackAt(15.8, 23.6, "z", 20, 1); stackAt(27.2, 21.8, "x", 40, 2); stackAt(39.4, 17.6, "z", 20, 2); stackAt(28.6, 10.6, "z", 20, 1); stackAt(-38.6, 24.2, "x", 20, 1);
    // the stack
    stackAt(36, -1.24, "x", 40, 1, { solid: false }); stackAt(36, 1.24, "x", 40, 1, { solid: false }); solid(29.9, 42.1, -2.46, 2.46, 0, TOP - 0.05, "cargo");
    const yel = skin("steel", 0xd6a51c), grate = skin("grating", 0x8d949a), st = skin("steel", 0x3b4a52);
    for (const i of [17, 18]) {
      const f = FLOOR[i], run = f.z1 - f.z0, n = 13;
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, z = f.z0 + run * t, y = f.a + (f.b - f.a) * t + 0.03; slab(grate, f.x0 + 0.05, f.x1 - 0.05, y - 0.02, y + 0.02, z - run / n * 0.6, z + run / n * 0.6, { cast: false }); }
      for (const x of [f.x0 + 0.03, f.x1 - 0.03]) { const g = new THREE.BoxGeometry(0.05, 0.24, Math.hypot(run, TOP)); g.rotateX((f.b > f.a ? -1 : 1) * Math.atan2(TOP, run)); g.translate(x, TOP / 2 - 0.12, (f.z0 + f.z1) / 2); put(st, g, {}); rail(x, f.z0, x, f.z1, f.a, { y1: f.b, mat: yel }); }
      for (const x of [f.x0 + 0.1, f.x1 - 0.1]) { const zt = f.b > f.a ? f.z1 - 0.3 : f.z0 + 0.3; bar(st, [x, 0, zt], [x, TOP - 0.3, zt], 0.04); }
      rampSolid(f, "steel");
    }
    // rails on the stack's edges, open where the stairs land and at the shed end for the shot
    rail(30, -2.42, 33.6, -2.42, TOP); rail(35.4, -2.42, 42, -2.42, TOP); rail(42, -2.42, 42, 2.42, TOP); rail(30, 2.42, 37.6, 2.42, TOP); rail(39.4, 2.42, 42, 2.42, TOP);
    // the empty twenty by the siding: both ends open, a short cut with 2 mm walls
    { const X0 = -15.53, X1 = -9.47, Z0 = 23.78, Z1 = 26.22, m = skin("corrugated", 0x8a3b22), d = skin("steel", 0x24272a), w = skin("wood", 0x7a6248);
      slab(d, X0, X1, 0, 0.13, Z0, Z1); slab(w, X0, X1, 0.13, 0.15, Z0 + 0.04, Z1 - 0.04, { cast: false });
      for (const z of [Z0, Z1]) { slab(m, X0, X1, 0.13, TOP - 0.06, z - 0.02, z + 0.02); solid(X0, X1, z - 0.05, z + 0.05, 0, TOP, "sheet", 0.002); }
      slab(m, X0, X1, TOP - 0.06, TOP, Z0, Z1); solid(X0, X1, Z0, Z1, TOP - 0.08, TOP, "sheet", 0.002);
      for (const x of [X0, X1]) for (const z of [Z0, Z1]) { slab(d, x - 0.08, x + 0.08, 0, TOP, z - 0.08, z + 0.08); slab(m, x + (x < -12 ? -1.1 : 0.05), x + (x < -12 ? -0.05 : 1.1), 0.1, TOP - 0.1, z + (z < 25 ? -0.08 : 0.08) - 0.02, z + (z < 25 ? -0.08 : 0.08) + 0.02); solid(x + (x < -12 ? -1.1 : 0), x + (x < -12 ? 0 : 1.1), z - 0.1, z + 0.1, 0, TOP - 0.1, "sheet", 0.002); } }
    // road barriers: waist cover where a lane would run straight
    const jers = function (x, z, along) { const L = 2.6; for (const q of [[0.3, 0, 0.3], [0.17, 0.3, 0.82]]) { if (along === "x") slab(skin("concrete", 0xa39d92), x - L / 2, x + L / 2, q[1], q[2], z - q[0], z + q[0]); else slab(skin("concrete", 0xa39d92), x - q[0], x + q[0], q[1], q[2], z - L / 2, z + L / 2); } if (along === "x") solid(x - L / 2, x + L / 2, z - 0.24, z + 0.24, 0, 0.86, "concrete", 0, { noStep: true }); else solid(x - 0.24, x + 0.24, z - L / 2, z + L / 2, 0, 0.86, "concrete", 0, { noStep: true }); };
    jers(-9.6, -15.2, "z"); jers(-28.6, -13.4, "x"); jers(35.8, -15.4, "x"); jers(33, -11.4, "x"); jers(23.4, -7.6, "z"); jers(-30, 17.6, "x"); jers(-6.2, 18.6, "x"); jers(9.4, 25.6, "z"); jers(22.2, 26, "x"); jers(36.4, 12.4, "x"); jers(-29.4, -4.6, "z"); jers(33.6, 25.6, "z");
    sackPallet(-39.4, -20.6, 0, 6, false); crate(8.2, -14.8, 0, 1.4, 1.2, 1.4, false); crate(24.6, 6.4, 0, 1.5, 1.3, 1.5, false); sackPallet(-30.2, 9.4, 0, 6, false);
    // light masts at the wall: something tall and thin to steer by
    for (const x of [-30, 30]) { bar(skin("galv", 0xb4bcc4), [x, 0, 30.5], [x, 19, 30.5], 0.13, { seg: 8 }); slab(st, x - 1.5, x + 1.5, 19, 19.3, 30.3, 30.6); for (const s of [-1, 0, 1]) slab(skin("steel", 0xcfd2cc), x + s - 0.3, x + s + 0.3, 18.6, 18.95, 30.1, 30.3, { cast: false }); }
    // beyond: more of the port, drawn and never reached
    for (let i = 0; i < 26; i++) { const r = hash(i, 9, 31), x = -92 + (i % 13) * 15.4, z = 42 + ((i / 13) | 0) * 14; stackAt(x, z, "x", 40, 2 + ((r * 3) | 0), { lv: "mid", solid: false }); }
    drumsAndGas();
  }

  function ship() {
    const hull = skin("steel", 0x1d2a38), boot = skin("steel", 0x6e2419), white = skin("steel", 0xd4d3cb), deck = skin("steel", 0x6e3a2c), glassD = skin("steel", 0x10181e);
    slab(hull, -74, 66, 0.4, 7.2, -30.6, -28.5); slab(boot, -74, 66, -3, 0.4, -30.6, -28.52); slab(hull, -74, 66, 7.2, 8.3, -28.75, -28.6); slab(deck, -74, 66, 7.0, 7.2, -58, -28.7, { cast: false });
    slab(hull, 64, 78, 0.4, 7.2, -54, -30.6, { ry: 0 });
    solid(-60, 60, -30.6, -28.5, -2, 8.3, "steel"); solid(-60, 60, -27.9, -27.4, 0, 3, "steel", 0, { los: false });
    for (const y of [2.6, 4.9]) slab(boot, -74, 66, y - 0.05, y + 0.05, -28.5, -28.46, { cast: false });
    // the house aft: five decks, the bridge across the top
    slab(white, -58, -46, 7.2, 23, -52, -31); slab(white, -59, -45, 20.2, 23.2, -56, -29.2);
    for (let d = 0; d < 5; d++) for (let i = 0; i < 6; i++) slab(glassD, -56.6 + i * 1.9, -55.5 + i * 1.9, 9 + d * 2.7, 9.9 + d * 2.7, -31.02, -30.98, { cast: false });
    slab(glassD, -58.6, -45.4, 21.3, 22.4, -29.22, -29.16, { cast: false }); cyl(skin("steel", 0x24435e), -54.5, 26, -44, 1.7, 6, { seg: 16 });
    sign("MERIDIAN", 30, 5.9, -28.44, 0, 11, 1.5, null, "#d6d3c6");
    for (let i = 0; i < 24; i++) { const x = -34 + (i % 8) * 12.8, z = -34 - ((i / 8) | 0) * 2.6; if (x > -14 && x < 10) continue; stackAt(x, z, "x", 40, 2 + ((hash(i, 2, 61) * 3) | 0), { y: 7.2, lv: i < 8 ? "near" : "mid", solid: false }); }
    // fenders and lines, the way a ship lies alongside
    for (let x = -40; x <= 40; x += 10) { cyl(skin("steel", 0x141516), x, -0.9, -28.2, 0.36, 1.5, { seg: 12 }); }
    const iron = skin("steel", 0x23262a), rope = paint(false);
    for (const x of [-36, -20, 24, 38]) { cyl(iron, x, 0.28, -26.7, 0.2, 0.56, { seg: 12 }); cyl(iron, x, 0.6, -26.7, 0.32, 0.12, { seg: 12 }); solid(x - 0.25, x + 0.25, -26.95, -26.45, 0, 0.62, "steel", 0, { noStep: true }); bar(rope, [x, 0.5, -26.7], [x + (x < 0 ? -9 : 9), 7.6, -28.7], 0.05, { hex: 0xb7a47c, seg: 6 }); }
  }

  // =============================================================================
  //  THE CRANE. It has work to do: a box comes off the ship, is set down across
  //  the quay lane, and a while later goes back aboard. It hangs from four ropes
  //  off a trolley that takes time to start and stop, so it swings. The driver
  //  can see down: nobody is ever put under it. While somebody stands in the
  //  landing box he holds it at head height and keeps the bell going.
  // =============================================================================
  const CR = { x: -2, quayZ: -19, shipZ: -37, yShip: 7.2, yRun: 15.5, z: -37, y: 7.2, hook: 0, state: "wait", t: 6, vz: 0, sway: 0, swv: 0, on: true, col: null, held: false, bell: 0, blocking: false };
  D.crane = CR;
  function craneBuild() {
    const red = skin("steel", 0x8f2b1c), dk = skin("steel", 0x33383c), yel = skin("steel", 0xd6a51c), cx = CR.x;
    for (const u of [-9, 9]) for (const z of [-25.5, -12.6]) { slab(red, cx + u - 0.55, cx + u + 0.55, 1.6, 27, z - 0.55, z + 0.55); slab(yel, cx + u - 1.7, cx + u + 1.7, 0.7, 1.7, z - 0.5, z + 0.5); for (const w of [-1.1, -0.4, 0.4, 1.1]) cyl(dk, cx + u + w, 0.36, z, 0.34, 0.3, { rx: Math.PI / 2, seg: 14 }); solid(cx + u - 1.75, cx + u + 1.75, z - 0.55, z + 0.55, 0, 1.75, "steel"); solid(cx + u - 0.55, cx + u + 0.55, z - 0.55, z + 0.55, 1.75, 27, "steel"); }
    for (const z of [-25.5, -12.6]) { slab(red, cx - 9.6, cx + 9.6, 25.6, 27.2, z - 0.6, z + 0.6); slab(red, cx - 9, cx + 9, 11.4, 12.3, z - 0.35, z + 0.35); }
    for (const u of [-9, 9]) { slab(red, cx + u - 0.5, cx + u + 0.5, 25.6, 27, -25.5, -12.6); bar(red, [cx + u, 12, -25.2], [cx + u, 25.4, -13], 0.22); }
    slab(skin("steel", 0xb9b8ae), cx - 2.4, cx - 1.4, 27.2, 29, -62, -8); slab(skin("steel", 0xb9b8ae), cx + 1.4, cx + 2.4, 27.2, 29, -62, -8);      // the boom: two girders with the trolley between
    for (let z = -61; z < -8; z += 6) slab(dk, cx - 1.4, cx + 1.4, 28.6, 28.8, z, z + 0.4, { cast: false });
    for (const s of [-1, 1]) { bar(red, [cx + s * 7.5, 27, -13], [cx + s * 1.5, 42, -22], 0.4); bar(red, [cx + s * 7.5, 27, -25], [cx + s * 1.5, 42, -22], 0.4); for (const z of [-42, -58]) bar(red, [cx + s * 1.7, 41.8, -22], [cx + s * 1.9, 29, z], 0.12); }
    slab(red, cx - 2.2, cx + 2.2, 41.6, 42.6, -22.6, -21.4); slab(dk, cx - 3.4, cx + 3.4, 29, 32.4, -14, -7.4);
    // what moves
    const G = new THREE.Group(); G.name = "gg-docks-trolley"; stage.add(G); CR.trolley = G;
    const add = function (mat, x0, x1, y0, y1, z0, z1, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = true; (parent || G).add(m); return m; };
    add(dk, -1.9, 1.9, 26.2, 27.1, -1.6, 1.6); add(skin("steel", 0xd9d8d0), 1.9, 3.7, 23.9, 26.2, -1.0, 1.0); add(skin("steel", 0x16242c), 2.0, 3.6, 24.2, 25.4, -1.04, 1.04);
    const H = new THREE.Group(); stage.add(H); CR.head = H;
    add(yel, -5.9, 5.9, 0.25, 0.6, -0.28, 0.28, H); for (const s of [-1, 1]) add(yel, s * 5.9 - 0.16, s * 5.9 + 0.16, 0.02, 0.5, -1.18, 1.18, H); add(skin("steel", 0x8f2b1c), -1.5, 1.5, 0.6, 1.15, -0.7, 0.7, H);
    CR.beacon = add(new THREE.MeshBasicMaterial({ color: 0x6b3c08 }), -0.14, 0.14, 1.15, 1.42, -0.14, 0.14, H);
    const RM = skin("steel", 0x17181a); CR.ropes = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5), RM); m.userData.s = [sx * 1.2, sz * 0.55]; stage.add(m); CR.ropes.push(m); }
    const RS = CBZ.railStock;
    if (RS) { const im = new THREE.InstancedMesh(RS.container("near", { len: 40 }), D.boxMat, 1); const m4 = new THREE.Matrix4().makeRotationY(Math.PI / 2); im.setMatrixAt(0, m4); im.setColorAt(0, new THREE.Color(0.06, 0.22, 0.34)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; stage.add(im); CR.box = im; }
    CR.col = mkSolid(CR.x - 6.1, CR.x + 6.1, CR.quayZ - 1.22, CR.quayZ + 1.22, 0, TOP - 0.02, "cargo", 0);
  }
  function cranePose() {
    if (!CR.trolley) return;
    CR.trolley.position.set(CR.x, 0, CR.z);
    const bz = CR.z + Math.sin(CR.sway) * (26.2 - CR.y) * 0.5;
    if (CR.box) { CR.box.position.set(CR.x, CR.boxY != null ? CR.boxY : CR.y, CR.boxZ != null ? CR.boxZ : bz); CR.box.rotation.x = CR.boxY != null ? 0 : -CR.sway * 0.5; }
    CR.head.position.set(CR.x, CR.y + TOP, bz); CR.head.rotation.x = -CR.sway * 0.5;
    const y0 = CR.y + TOP + 1.1, y1 = 26.2, L = y1 - y0;
    for (const r of CR.ropes) { const dz = bz - CR.z; r.position.set(CR.x + r.userData.s[0], (y0 + y1) / 2, (CR.z + bz) / 2 + r.userData.s[1]); r.scale.y = Math.hypot(L, dz); r.rotation.x = Math.atan2(-dz, L); }
  }
  function sound(name, x, y, z, o) { if (CBZ.worldSfx) CBZ.worldSfx(name, O.x + x, O.z + z, Object.assign({ y: y }, o || {})); }
  function craneBlock(on) {                                 // the set-down box is a wall to bodies, eyes, rounds and the walk grid
    if (CR.blocking === on) return; CR.blocking = on;
    if (on) { if (CBZ.colliderAddMany) CBZ.colliderAddMany([CR.col]); else CBZ.colliders.push(CR.col); CBZ.losBlockers.push(CR.col.ref); }
    else { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([CR.col]); const i = CBZ.losBlockers.indexOf(CR.col.ref); if (i >= 0) CBZ.losBlockers.splice(i, 1); }
    if (CBZ.losGridDirty) CBZ.losGridDirty();
  }
  function navHold(on) { const G = CBZ.gungame; if (G && G.navBlock) G.navBlock(CR.col.minX - 0.6, CR.col.maxX + 0.6, CR.col.minZ - 0.6, CR.col.maxZ + 0.6, on); }
  function underneath() {
    let hit = false;
    eachBody(function (p) { const x = p.x - O.x, z = p.z - O.z; if (Math.abs(x - CR.x) < 6.7 && Math.abs(z - CR.quayZ) < 1.9 && p.y < 3) hit = true; });
    return hit;
  }
  function craneReset() { CR.state = "wait"; CR.t = 9; CR.z = CR.shipZ; CR.y = CR.yShip; CR.vz = CR.sway = CR.swv = 0; CR.boxY = CR.boxZ = null; CR.held = false; if (CR.col) { craneBlock(false); navHold(false); } cranePose(); }
  D.craneTo = function (s) { CR.state = s; CR.t = 0; };     // the checks drive it
  function craneTick(dt) {
    let az = 0;
    const hoist = function (to, v) { const d = to - CR.y, s = Math.min(Math.abs(d), v * dt); CR.y += Math.sign(d) * s; return Math.abs(to - CR.y) < 0.01; };
    const travel = function (to) {                          // a real trolley: 0.55 m/s2 up to 3 m/s, and it brakes in time
      const d = to - CR.z, want = Math.sign(d) * Math.min(3, Math.sqrt(Math.max(0, 2 * 0.55 * Math.abs(d))));
      const dv = Math.max(-0.55 * dt, Math.min(0.55 * dt, want - CR.vz)); CR.vz += dv; az = dv / Math.max(dt, 1e-4); CR.z += CR.vz * dt;
      if (Math.abs(d) < 0.06 && Math.abs(CR.vz) < 0.2) { CR.z = to; CR.vz = 0; return true; } return false;
    };
    CR.t -= dt;
    const S = CR.state;
    if (S === "wait") { if (CR.t <= 0) { CR.state = "up"; sound("switch", CR.x, 10, CR.z, { volume: 0.7 }); } }
    else if (S === "up") { if (hoist(CR.yRun, 1.9)) CR.state = "out"; }
    else if (S === "out") { if (travel(CR.quayZ) && Math.abs(CR.sway) < 0.02) { CR.state = "down"; navHold(true); } }
    else if (S === "down") {
      const under = CR.y < 6.5 && underneath(); CR.held = under;
      if (under) { if (CR.y < 3.4) hoist(3.4, 1.2); }
      else if (hoist(0, CR.y > 2 ? 1.5 : 0.55)) { CR.state = "set"; CR.t = 1.2; craneBlock(true); sound("collapse", CR.x, 0, CR.quayZ, { volume: 0.55 }); sound("metal_hit", CR.x, 0, CR.quayZ, { volume: 1 }); if (CBZ.debris && CBZ.debris.dust) try { for (const s of [-5, 0, 5]) CBZ.debris.dust(O.x + CR.x + s, 0.15, O.z + CR.quayZ, { size: 1.1 }); } catch (e) { /* dust is only dust */ } near(CR.x, CR.quayZ, 14, 0.25); }
    } else if (S === "set") { if (CR.t <= 0) { CR.boxY = 0; CR.boxZ = CR.quayZ; CR.state = "clear"; sound("rack", CR.x, 3, CR.quayZ, { volume: 0.8 }); } }
    else if (S === "clear") { if (hoist(9, 1.9)) { CR.state = "stand"; CR.t = 20 + Math.random() * 10; } }
    else if (S === "stand") { if (CR.t <= 0) CR.state = "take"; }
    else if (S === "take") { if (hoist(0, CR.y > 1.5 ? 1.7 : 0.5)) { CR.state = "lock"; CR.t = 1.4; sound("rack", CR.x, 3, CR.quayZ, { volume: 0.8 }); } }
    else if (S === "lock") { if (CR.t <= 0) { CR.boxY = CR.boxZ = null; CR.state = "lift"; } }
    else if (S === "lift") { if (CR.y > 2.4 && CR.blocking) { craneBlock(false); navHold(false); } if (hoist(CR.yRun, 1.6)) CR.state = "back"; }
    else if (S === "back") { if (travel(CR.shipZ) && Math.abs(CR.sway) < 0.02) CR.state = "aboard"; }
    else if (S === "aboard") { if (hoist(CR.yShip, 1.4)) { CR.state = "wait"; CR.t = 14 + Math.random() * 8; sound("thud", CR.x, 7, CR.z, { volume: 0.7 }); } }
    // the load on its ropes: a pendulum pushed by the trolley
    const Lr = Math.max(4, 26.2 - CR.y - TOP); CR.swv += (-9.81 / Lr * CR.sway - az / Lr - 0.42 * CR.swv) * dt; CR.sway += CR.swv * dt;
    // the bell and the beacon run while a box hangs low over the lane
    const warn = (S === "down" || S === "lift" || S === "take") || (S === "out" && CR.z > -30) || (S === "back" && CR.z > -30);
    if (warn) { CR.bell -= dt; if (CR.bell <= 0) { CR.bell = CR.held ? 0.45 : 1.1; sound("blip", CR.x, 3, CR.quayZ, { volume: CR.held ? 1 : 0.7, gap: 0.2 }); } }
    CR.beacon.material.color.setHex(warn && ((CBZ.now / 260) | 0) % 2 ? 0xffb02e : 0x6b3c08);
    cranePose();
  }

  // =============================================================================
  //  DOORS. Three on hinges, two that roll.
  // =============================================================================
  function eachBody(fn) {
    const G = CBZ.gungame; if (!G) return;
    const P = CBZ.player; if (P && !P.dead) fn(P.pos, G.playerSpeed || 0, null);
    for (let i = 0; i < G.bots.length; i++) { const b = G.bots[i]; if (!b.dead) fn(b.pos, b.speed || 0, b); }
  }
  D.eachBody = eachBody;
  function near(x, z, r, k) { const P = CBZ.player && CBZ.player.pos; if (P && CBZ.shake) { const d = Math.hypot(P.x - O.x - x, P.z - O.z - z); if (d < r) CBZ.shake(k * (1 - d / r)); } }
  // hinge at (x, z), the leaf runs `w` along the wall's axis from it; y its floor
  function hinged(x, z, ax, w, h, y, tint, glassTop) {
    const piv = new THREE.Group(); piv.position.set(x, y, z); if (ax === "z") piv.rotation.y = -Math.PI / 2; stage.add(piv);
    const leaf = new THREE.Group(); piv.add(leaf);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, h - 0.02, 0.05), skin("steel", tint)); m.position.set(w / 2, h / 2, 0); m.castShadow = m.receiveShadow = true; leaf.add(m);
    const k = skin("steel", 0xb9bcbe); for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), k); b.position.set(w - 0.12, 1.0, s * 0.055); leaf.add(b); const kp = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.26, 0.004), k); kp.position.set(w / 2, 0.17, s * 0.028); leaf.add(kp); }
    if (glassTop) { const gm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.55, 0.056), skin("steel", 0x223038)); gm.position.set(w / 2, h * 0.76, 0); leaf.add(gm); }
    const c = ax === "x" ? mkSolid(x, x + w, z - 0.05, z + 0.05, y, y + h, "sheet", 0.0024) : mkSolid(x - 0.05, x + 0.05, z, z + w, y, y + h, "sheet", 0.0024);
    c.ggDoor = true;                                        // the walk grid goes through a door
    D.doors.push({ piv, leaf, c, ax, x, z, w, h, y, ang: 0, vel: 0, want: 0, shut: true, hold: 0 });
  }
  function doorSet(d, shut) {
    d.shut = shut; if (!!d.inWorld === shut) return; d.inWorld = shut;
    if (shut) { if (CBZ.colliderAddMany) CBZ.colliderAddMany([d.c]); else CBZ.colliders.push(d.c); CBZ.losBlockers.push(d.c.ref); }
    else { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([d.c]); const i = CBZ.losBlockers.indexOf(d.c.ref); if (i >= 0) CBZ.losBlockers.splice(i, 1); }
    if (CBZ.losGridDirty) CBZ.losGridDirty();
  }
  function doorsTick(dt) {
    for (const d of D.doors) {
      const mx = d.ax === "x" ? d.x + d.w / 2 : d.x, mz = d.ax === "x" ? d.z : d.z + d.w / 2;
      let close = 9, side = 0, sp = 0, who = null, inWay = false;
      eachBody(function (p, v, b) {
        const x = p.x - O.x - mx, z = p.z - O.z - mz; if (Math.abs(p.y - d.y) > 1.4) return;
        const along = d.ax === "x" ? x : z, off = d.ax === "x" ? z : x, r = Math.hypot(x, z);
        if (r < 1.7) inWay = true;
        if (Math.abs(along) < d.w / 2 + 0.25 && Math.abs(off) < 1.15 && r < close) { close = r; side = off; sp = v; who = b; }
      });
      if (d.shut && close < 1.15) {
        // it opens AWAY from whoever is coming. At a walk he pushes it; at a run it is kicked: it flies, hits its stop and everybody hears
        const kick = sp > 3.6; d.want = (side > 0 ? 1 : -1) * (d.ax === "x" ? -1 : 1) * 1.75; d.vel = Math.sign(d.want) * (kick ? 13 : 2.6); d.kicked = kick;
        doorSet(d, false); d.hold = 3.2;
        sound(kick ? "crash" : "door_open", mx, d.y + 1, mz, { volume: kick ? 0.9 : 0.6 });
        if (kick) { sound("thud", mx, d.y + 1, mz, { volume: 1 }); const G = CBZ.gungame; if (G && G.noise) G.noise(who || G.playerTarget, O.x + mx, O.z + mz, 24); near(mx, mz, 3, 0.18); }
      }
      if (!d.shut) {
        if (inWay) d.hold = Math.max(d.hold, 1.6);
        d.hold -= dt; const target = d.hold > 0 ? d.want : 0;
        const acc = (target - d.ang) * (d.hold > 0 ? 34 : 9) - d.vel * (d.hold > 0 ? 7 : 5.5); d.vel += acc * dt; d.ang += d.vel * dt;
        const lim = Math.abs(d.want) + 0.06; if (Math.abs(d.ang) > lim) { d.ang = Math.sign(d.ang) * lim; if (Math.abs(d.vel) > 6) sound("metal_hit", mx, d.y + 1, mz, { volume: 0.7 }); d.vel *= -0.32; }
        if (d.hold <= 0 && Math.abs(d.ang) < 0.03 && !inWay) { d.ang = 0; d.vel = 0; doorSet(d, true); sound("door_close", mx, d.y + 1, mz, { volume: 0.5 }); }
        d.leaf.rotation.y = -d.ang;
      }
    }
  }
  /* The rapid roll doors: a fabric curtain on a motor. A mat in the slab each
     side of it feels a body and it goes up in under a second; five seconds
     after the last one it comes down. No power, no motor: the counterweight
     takes it up and it stays there. */
  function rolling(x0, x1, z, y, h, tint) {
    const w = x1 - x0, G = new THREE.Group(); G.position.set((x0 + x1) / 2, y + h, z); stage.add(G);
    const geo = new THREE.PlaneGeometry(w, h, 1, 8); geo.translate(0, -h / 2, 0);
    const mat = new THREE.MeshLambertMaterial({ color: tint, side: THREE.DoubleSide }); mat._shared = true;
    const cur = new THREE.Mesh(geo, mat); cur.castShadow = cur.receiveShadow = true; G.add(cur);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 0.5), new THREE.MeshLambertMaterial({ color: 0x9fb4b4, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })); strip.position.y = -h * 0.55; strip.position.z = 0.01; cur.add(strip);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.07), skin("steel", 0xc99a20)); G.add(foot);
    slab(skin("steel", 0x3a4044), x0 - 0.05, x1 + 0.05, y + h - 0.02, y + h + 0.42, z - 0.24, z + 0.24); for (const x of [x0, x1]) slab(skin("steel", 0x3a4044), x - 0.07, x + 0.07, y, y + h, z - 0.1, z + 0.1);
    const c = mkSolid(x0, x1, z - 0.05, z + 0.05, y, y + h, "plastic", 0.003); c.ggDoor = true;
    D.rolls.push({ cur, foot, c, x: (x0 + x1) / 2, z, w, y, h, k: 0, hold: 0, dir: 0, shut: true, hum: 0 });
  }
  function rollsTick(dt) {
    for (const d of D.rolls) {
      let want = false;
      eachBody(function (p) { const x = p.x - O.x - d.x, z = p.z - O.z - d.z; if (Math.abs(x) < d.w / 2 + 0.4 && Math.abs(z) < 3.4) want = true; });
      if (want || !D.power) d.hold = 5; d.hold -= dt;
      const dir = d.hold > 0 ? 1 : -1, k0 = d.k; d.k = Math.max(0, Math.min(1, d.k + dir * dt * (dir > 0 ? 1.35 : 0.5)));
      if (d.k !== k0) {
        lampsDirty = true;                                  // (the day comes in with it)
        if (d.dir !== dir) { d.dir = dir; sound("switch", d.x, d.y + d.h, d.z, { volume: 0.6 }); }
        d.hum -= dt; if (d.hum <= 0) { d.hum = 0.16; sound("cloth", d.x, d.y + 2, d.z, { volume: 0.7, gap: 0.05, pitch: 1.2 }); }
        d.cur.scale.y = Math.max(0.02, 1 - d.k); d.foot.position.y = -d.h * (1 - d.k) + 0.04;
        if ((k0 < 1) !== (d.k < 1) && d.k === 0) sound("thud", d.x, d.y, d.z, { volume: 0.5 });
      } else d.dir = 0;
      const shut = d.k < 0.5; if (shut !== d.shut) doorSet(d, shut);
    }
  }

  // =============================================================================
  //  LAMPS AND THE PANEL. A lamp shot out goes dark with its pool on the floor;
  //  the shed is that much darker. The panel by the west door feeds them all.
  // =============================================================================
  const LAMP_AT = [[-10.5, -5.6], [-10.5, 1], [-1.5, 1], [5.5, 1], [13, 1], [-1.5, 7.6], [13, -5.4], [13, 7.6]];
  function lampsBuild() {
    const house = skin("steel", 0x2a2f33), n = LAMP_AT.length + 2, list = LAMP_AT.map((p) => [p[0], 6.5, p[1], DECK]).concat([[-20.2, 6.58, 3.4, OFF], [-20.2, 6.58, 7.6, OFF]]);
    const lens = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }), n); lens.name = "gg-docks-lamps";
    const cv = document.createElement("canvas"); cv.width = cv.height = 64; const c2 = cv.getContext("2d"), gr = c2.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,.21)"); gr.addColorStop(0.42, "rgba(255,255,255,.10)"); gr.addColorStop(1, "rgba(255,255,255,0)"); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
    const pp = [], pn = [], pu = [], pi = [];
    list.forEach(function (p, i) {
      cyl(house, p[0], p[1] + 0.16, p[2], 0.3, 0.28, { r1: 0.12, seg: 14, cast: false }); if (p[3] === DECK) bar(house, [p[0], p[1] + 0.3, p[2]], [p[0], 8.0, p[2]], 0.012, { cast: false });
      const r = p[3] === DECK ? 7.6 : 3.4;
      const W = p[3] === DECK ? [-23.9, 19.9, -7.9, 9.9] : [-23.9, -16.6, 0.1, 9.9];   // its light stops at the walls
      const x0 = Math.max(W[0], p[0] - r), x1 = Math.min(W[1], p[0] + r), z0 = Math.max(W[2], p[2] - r), z1 = Math.min(W[3], p[2] + r), o = i * 4;
      for (const q of [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]) { pp.push(q[0], p[3] + 0.02, q[1]); pn.push(0, 1, 0); pu.push(0.5 + (q[0] - p[0]) / (2 * r), 0.5 + (q[1] - p[2]) / (2 * r)); }
      pi.push(o, o + 1, o + 2, o, o + 2, o + 3);
      const L = { i, x: p[0], y: p[1], z: p[2], r, fl: p[3], lit: true, k: 1, flick: 0, kind: "lamp", rad: 0.31 };
      D.lamps.push(L); D.props.push(L);
    });
    // and the day's, on the same sheet: under each rooflight, and in at every opening, brightest on the sill. A roll door's comes with the door
    const day = function (x0, x1, z0, z1, u, k, roll) {
      const o = pp.length / 3; for (const q of [[x0, z0, u[0], u[2]], [x0, z1, u[0], u[3]], [x1, z1, u[1], u[3]], [x1, z0, u[1], u[2]]]) { pp.push(q[0], DECK + 0.024, q[1]); pn.push(0, 1, 0); pu.push(q[2], q[3]); }
      pi.push(o, o + 1, o + 2, o, o + 2, o + 3); D.days.push({ o, k, roll });
    };
    D.days = [];
    for (const x of [-16, -2, 12]) for (const z of [-3.6, 5.6]) day(x - 2.3, x + 2.3, z - 4.2 < -7.9 ? -7.9 : z - 4.2, z + 4.2 > 9.9 ? 9.9 : z + 4.2, [0, 1, 0, 1], 1.15);
    day(-19.2, -10.3, -7.9, -1.2, [0, 1, 0.5, 1], 2.3, 0); day(5.8, 14.7, -7.9, -1.2, [0, 1, 0.5, 1], 2.3, 1);
    for (const q of [[-15.6, -12.4], [-3, 1], [11.4, 14.6]]) day(q[0] - 1.6, q[1] + 1.6, 5.2, 9.9, [0, 1, 0, 0.5], 1.5);
    day(14.6, 19.9, -4.4, 2, [0, 0.5, 0, 1], 1.7);
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute("normal", new THREE.Float32BufferAttribute(pn, 3)); pg.setAttribute("uv", new THREE.Float32BufferAttribute(pu, 2)); pg.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pp.length), 3)); pg.setIndex(pi);
    const pool = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); pool.name = "gg-docks-pools";
    lens.frustumCulled = false; stage.add(lens); stage.add(pool); D.lens = lens; D.pool = pool;
    // the breaker panel, by the west side door
    slab(inside("steel", 0x6d7a72), -23.88, -23.72, DECK + 1.0, DECK + 1.95, -3.7, -3.0); for (let i = 0; i < 6; i++) slab(paint(true), -23.72, -23.69, DECK + 1.15 + i * 0.12, DECK + 1.21 + i * 0.12, -3.5, -3.2, { hex: 0x16181a, cast: false }); bar(inside("steel", 0x9aa3a6), [-23.8, DECK + 1.95, -3.35], [-23.8, 7.4, -3.35], 0.03, { cast: false });
    D.panel = { kind: "panel", x: -23.78, y: DECK + 1.48, z: -3.35, rad: 0.44, ok: true }; D.props.push(D.panel);
  }
  const _m4 = new THREE.Matrix4(), _p3 = new THREE.Vector3(), _s3 = new THREE.Vector3(), _q0 = new THREE.Quaternion();
  let lampsDirty = true, glowNow = -1, amber = 0;
  // the last rung: the shed's lamps go over to amber, and breathe
  D.alert = function (on) { amber = on ? 1 : 0; lampsDirty = true; };
  function lampsTick(dt) {
    let lit = 0;
    for (const L of D.lamps) {
      let k = L.lit && D.power ? 1 : 0;
      if (L.flick > 0) { L.flick -= dt; k = Math.random() < 0.45 ? 1 : 0.1; if (L.flick <= 0) k = L.lit && D.power ? 1 : 0; }
      if (k !== L.k) { L.k = k; lampsDirty = true; }
      if (L.fl === DECK) lit += L.k;
    }
    const want = lit / LAMP_AT.length; glowNow = glowNow < 0 ? want : glowNow + (want - glowNow) * Math.min(1, dt * 14);
    if (!lampsDirty && !amber) return; lampsDirty = Math.abs(glowNow - want) > 0.004;
    const br = amber ? 0.62 + 0.38 * Math.sin(CBZ.now * 0.0052) : 1;
    const G = amber ? 0.52 : 0.92, B = amber ? 0.12 : 0.74, lamp = LAMP * glowNow * br;
    for (const m of insideMats) { const c = m.userData.ggBase; m.color.setRGB(c.r * (DAY + lamp * (amber ? 1.15 : 1.04)), c.g * (DAY + lamp * (amber ? 0.66 : 1)), c.b * (DAY * 1.04 + lamp * (amber ? 0.24 : 0.88))); }
    const pc = D.pool.geometry.attributes.color;
    for (const L of D.lamps) {
      D.lens.setMatrixAt(L.i, _m4.compose(_p3.set(L.x, L.y, L.z), _q0, _s3.set(1, 1, 1)));
      const k = L.k * br;
      D.lens.setColorAt(L.i, _c.setRGB(0.09 + 0.91 * k, 0.08 + 0.92 * k * G, 0.07 + 0.95 * k * B));
      for (let v = 0; v < 4; v++) pc.setXYZ(L.i * 4 + v, k, k * G, k * B);
    }
    for (const q of D.days) { const k = q.k * (q.roll == null ? 1 : D.rolls[q.roll].k); for (let v = 0; v < 4; v++) pc.setXYZ(q.o + v, k * 0.86, k * 0.95, k); }
    pc.needsUpdate = D.lens.instanceMatrix.needsUpdate = true; D.lens.instanceColor.needsUpdate = true;
  }

  // =============================================================================
  //  DRUMS AND GAS. A round in a drum holes it and lights what runs out: it burns
  //  a few seconds before it goes. A gas bottle does not wait.
  // =============================================================================
  const drums = [], bottles = [];
  function addDrum(x, z, y, hex, full) { drums.push({ kind: "drum", x, y: y + 0.44, z, fl: y, rad: 0.3, half: 0.44, full, hex, gone: false, fuse: 0, hp: 1 }); }
  function addBottle(x, y, z, r, h, lying, ry) { bottles.push({ kind: "gas", x, y, z, fl: y - (lying ? r : h / 2), rad: r + 0.02, half: lying ? r : h / 2, len: h, lying: !!lying, ry: ry || 0, full: true, gone: false, fuse: 0 }); }
  function drumsAndGas() {
    const R = 0x8c2418, B = 0x274a6a;
    for (const d of [[6.2, -23.6, 0, R, 1], [6.9, -23.9, 0, B, 0], [6.4, -24.4, 0, R, 1], [-29.6, -16.4, 0, R, 1], [-30.2, -16.9, 0, B, 0], [19.0, -6.6, DECK, R, 1], [18.3, -6.9, DECK, B, 0], [-9.8, 8.6, DECK, R, 1], [31.6, 17.4, 0, R, 1], [32.2, 17.8, 0, R, 1], [-20.4, 24.6, 0, R, 1], [-19.8, 25.1, 0, B, 0], [41.6, -8.4, 0, R, 1], [41.9, -9.1, 0, B, 0], [-38.4, -2.6, 0, R, 1]]) addDrum(d[0], d[1], d[2], d[3], d[4]);
    // the gas cage by the east door
    const g = skin("galv", 0xa7afb7); for (const x of [20.5, 22.6]) for (const z of [4.6, 5.5]) bar(g, [x, 0, z], [x, 1.7, z], 0.025); for (const y of [0.1, 0.9, 1.7]) { for (const z of [4.6, 5.5]) bar(g, [20.5, y, z], [22.6, y, z], 0.018, { cast: false }); for (const x of [20.5, 22.6]) bar(g, [x, y, 4.6], [x, y, 5.5], 0.018, { cast: false }); }
    solid(20.45, 22.65, 4.55, 5.55, 0, 1.7, "steel", 0, { los: false }); for (const x of [20.85, 21.35, 21.85, 22.3]) addBottle(x, 0.66, 5.05, 0.17, 1.2, false);
  }
  function propsMesh() {
    const mk = function (list, geo, col) {
      const im = new THREE.InstancedMesh(geo, paintInst(), list.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; stage.add(im);
      list.forEach(function (p, i) { p.i = i; p.im = im; im.setColorAt(i, _c.set(col(p))); D.props.push(p); }); return im;
    };
    const dg = new THREE.LatheGeometry([[0, 0], [0.29, 0], [0.3, 0.02], [0.29, 0.04], [0.285, 0.28], [0.3, 0.295], [0.285, 0.31], [0.285, 0.57], [0.3, 0.585], [0.285, 0.6], [0.285, 0.84], [0.3, 0.86], [0.29, 0.88], [0.27, 0.865], [0, 0.865]].map((p) => new THREE.Vector2(p[0], p[1] - 0.44)), 18);
    mk(drums, dg, (p) => p.hex);
    const bg = new THREE.LatheGeometry([[0, 0], [0.15, 0.0], [0.17, 0.05], [0.17, 0.95], [0.14, 1.04], [0.06, 1.1], [0.05, 1.14], [0.08, 1.14], [0.08, 1.2], [0, 1.2]].map((p) => new THREE.Vector2(p[0], p[1] - 0.6)), 14);
    mk(bottles, bg, () => 0xb9b6a8);
    for (const d of drums) { d.c = mkSolid(d.x - 0.29, d.x + 0.29, d.z - 0.29, d.z + 0.29, d.fl, d.fl + 0.88, "drum", 0.0012, { noStep: true }); }
  }
  let _instMat = null;
  function paintInst() { if (!_instMat) { _instMat = new THREE.MeshLambertMaterial({ color: 0xffffff }); _instMat._shared = true; } return _instMat; }
  function placeProp(p) {
    _q0.identity(); const k = p.gone ? 0.0001 : 1;
    if (p.kind === "gas" && p.lying) _q0.setFromEuler(new THREE.Euler(0, p.ry, Math.PI / 2));
    p.im.setMatrixAt(p.i, _m4.compose(_p3.set(p.x, p.y, p.z), _q0, _s3.set(k * (p.kind === "gas" ? (p.rad - 0.02) / 0.17 : 1), k * (p.kind === "gas" ? p.len / 1.2 : 1), k * (p.kind === "gas" ? (p.rad - 0.02) / 0.17 : 1)))); p.im.instanceMatrix.needsUpdate = true; _q0.identity();
  }
  function propSolid(p, on) {
    if (!p.c || p.inWorld === on) return; p.inWorld = on;
    if (on) { if (CBZ.colliderAddMany) CBZ.colliderAddMany([p.c]); else CBZ.colliders.push(p.c); CBZ.losBlockers.push(p.c.ref); }
    else { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany([p.c]); const i = CBZ.losBlockers.indexOf(p.c.ref); if (i >= 0) CBZ.losBlockers.splice(i, 1); }
    if (CBZ.losGridDirty) CBZ.losGridDirty();
  }
  function burst(p) {
    if (p.gone) return; p.gone = true; p.fuse = 0; placeProp(p); propSolid(p, false);
    const X = O.x + p.x, Z = O.z + p.z, gas = p.kind === "gas", power = gas ? 0.62 : 0.8, R = gas ? 5 : 6.2;
    if (CBZ.cityBlastCore) try { CBZ.cityBlastCore(X, Z, { power, radius: 5.5, y: p.y + 0.2, noDamage: true, noWallCarve: true, cause: "explosion" }); } catch (e) { console.error("[gungame drum]", e); }
    if (CBZ.debris && CBZ.debris.chips) try { CBZ.debris.chips(X, p.y, Z, { kind: "metal", color: p.hex || 0xb9b6a8, count: 9, power: 1.3, spread: 1.6, dust: false }); } catch (e) { /* only chips */ }
    const G = CBZ.gungame;
    if (G && G.blast) G.blast(X, p.y, Z, R, gas ? 120 : 150, p.by || null);
    if (CBZ.cityShatter) try { CBZ.cityShatter(X, Z, R * 0.9); } catch (e) { /* no glass near */ }
    for (const L of D.lamps) if (L.lit && Math.hypot(L.x - p.x, L.y - p.y, L.z - p.z) < 4.5) lampOut(L);
    // what stands beside it goes too, a beat later
    for (const q of D.props) if (q !== p && (q.kind === "drum" || q.kind === "gas") && !q.gone && q.full && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 3.4) { q.by = p.by; q.fuse = q.fuse > 0 ? Math.min(q.fuse, 0.35) : 0.18 + Math.random() * 0.35; }
      else if (q.kind === "drum" && q !== p && !q.gone && !q.full && Math.hypot(q.x - p.x, q.z - p.z) < 2) { q.gone = true; placeProp(q); propSolid(q, false); }
  }
  function lampOut(L) {
    if (!L.lit) return; L.lit = false; lampsDirty = true;
    const X = O.x + L.x, Z = O.z + L.z;
    sound("glass", L.x, L.y, L.z, { volume: 0.9 });
    if (CBZ.volfx && CBZ.volfx.sparks) try { CBZ.volfx.sparks(X, L.y, Z, 10, { floorY: L.fl }); } catch (e) { /* only sparks */ }
    if (CBZ.debris && CBZ.debris.glassSpray) try { CBZ.debris.glassSpray(X, L.y - 0.05, Z, { count: 8, dir: { x: 0, y: -1, z: 0 }, power: 0.4 }); } catch (e) { /* only glass */ }
  }
  function panelOut() {
    if (!D.panel.ok) return; D.panel.ok = false;
    for (const L of D.lamps) L.flick = 0.25 + Math.random() * 0.75;                 // they stagger out
    D.power = false; sound("tase", D.panel.x, D.panel.y, D.panel.z, { volume: 1, pitch: 0.7 }); sound("switch", D.panel.x, D.panel.y, D.panel.z, { volume: 1 });
    if (CBZ.volfx && CBZ.volfx.sparks) try { CBZ.volfx.sparks(O.x + D.panel.x + 0.15, D.panel.y, O.z + D.panel.z, 22, { floorY: DECK }); } catch (e) { /* only sparks */ }
  }
  /* A ROUND THROUGH THE PLACE. o + d*t for t < limit (world). Every prop it
     crosses answers. `by`: "player", the bot who fired, or null. */
  D.round = function (o, d, limit, by) {
    if (!D.shown) return;
    const ox = o.x - O.x, oz = o.z - O.z; if (ox < -60 || ox > 60 || oz < -60 || oz > 60) return;
    for (let i = 0; i < D.props.length; i++) {
      const p = D.props[i]; if (p.gone || (p.kind === "lamp" && !p.lit) || (p.kind === "panel" && !p.ok)) continue;
      const vx = p.x - ox, vy = p.y - o.y, vz = p.z - oz, t = vx * d.x + vy * d.y + vz * d.z; if (t < 0 || t > limit + p.rad) continue;
      const qx = vx - d.x * t, qy = vy - d.y * t, qz = vz - d.z * t, R = p.rad;
      if (p.half ? (qx * qx + qz * qz > R * R || Math.abs(qy) > p.half) : (qx * qx + qy * qy + qz * qz > R * R)) continue;
      if (p.kind === "lamp") lampOut(p);
      else if (p.kind === "panel") panelOut();
      else {
        sound("metal_hit", p.x, p.y, p.z, { volume: 0.8, gap: 0.05 }); if (!p.full) continue;
        p.by = by || p.by;
        if (p.kind === "gas") { if (!(p.fuse > 0)) { p.fuse = 0.12; sound("steam", p.x, p.y, p.z, { volume: 1 }); } }
        else if (!(p.fuse > 0)) { p.fuse = 2.6 + Math.random() * 1.2; p.jx = -d.x; p.jz = -d.z; sound("steam", p.x, p.y, p.z, { volume: 0.6 }); }
        else p.fuse -= 0.9;                                  // hit again: sooner
      }
    }
  };
  function propsTick(dt) {
    for (const p of D.props) {
      if (!(p.fuse > 0)) continue; p.fuse -= dt;
      if (p.kind === "drum") { p.jet = (p.jet || 0) - dt; if (p.jet <= 0) { p.jet = 0.09; if (CBZ.volfx && CBZ.volfx.sparks) try { CBZ.volfx.sparks(O.x + p.x + (p.jx || 0) * 0.32, p.y, O.z + p.z + (p.jz || 0) * 0.32, 2, { ember: true, floorY: p.fl }); } catch (e) { /* only sparks */ } if (CBZ.bulletImpact) CBZ.bulletImpact({ x: O.x + p.x + (p.jx || 0) * 0.33, y: p.y + 0.05, z: O.z + p.z + (p.jz || 0) * 0.33 }, { x: p.jx || 0, y: 0.7, z: p.jz || 1 }, { kind: "spark", power: 0.5 }); sound("fire", p.x, p.y, p.z, { volume: 0.7, gap: 0.25 }); } }
      if (p.fuse <= 0) burst(p);
    }
  }

  // =============================================================================
  function build() {
    if (D.built) return true;
    root = new THREE.Group(); root.name = "gungame-docks"; stage = new THREE.Group(); stage.position.set(O.x, 0, O.z); root.add(stage);
    ground(); shed(); office(); goods(); cars(); yard(); ship(); drawBoxes(); craneBuild(); lampsBuild();
    hinged(-24, -6.1, "z", 1.2, 2.13, DECK, 0x3f5a4a, false); hinged(-24, 3.9, "z", 1.2, 2.13, OFF, 0x3f5a4a, true); hinged(-20.36, 0, "x", 1.72, 2.08, OFF, 0x6d7a72, true);
    rolling(-17, -12.5, -8, DECK, 3.7, 0x2c5f74); rolling(8, 12.5, -8, DECK, 3.7, 0x2c5f74);
    propsMesh(); flush("gg-docks");
    if (CBZ.harbourKit && CBZ.harbourKit.words) CBZ.harbourKit.words(stage, words, "gg-docks-words");
    root.updateMatrixWorld(true);
    D.built = true; D.power = true;
    return true;
  }
  D.ensure = function () { try { return build(); } catch (e) { console.error("[gungame docks]", e); return false; } };
  function glassIn() { glassOut(); if (!CBZ.addBreakableGlass) return; for (const s of glassSpecs) { const r = CBZ.addBreakableGlass(stage, Object.assign({ ox: O.x, oy: 0, oz: O.z, maxBayW: 9, maxBayH: 9, solid: true }, s)); if (r) for (const q of r) glass.push(q); } }
  function glassOut() { if (glass.length && CBZ.cityGlassRelease) CBZ.cityGlassRelease(glass); glass = []; }
  D.glass = function () { return glass; };
  D.show = function (on) {
    if (!D.built || D.shown === !!on) return; D.shown = !!on;
    root.visible = D.shown;
    if (on) { CBZ.scene.add(root); if (CBZ.colliderAddMany) CBZ.colliderAddMany(cols); else for (const c of cols) CBZ.colliders.push(c); for (const m of los) CBZ.losBlockers.push(m); }
    else {
      craneReset(); for (const d of D.doors.concat(D.rolls)) doorSet(d, false); for (const p of drums) propSolid(p, false); glassOut();
      if (root.parent) root.parent.remove(root); if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(cols);
      const S = new Set(los); let w = 0; const B = CBZ.losBlockers; for (let i = 0; i < B.length; i++) if (!S.has(B[i])) B[w++] = B[i]; B.length = w;
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); if (CBZ.losGridDirty) CBZ.losGridDirty();
  };
  // a new match: everything that was broken is whole
  D.reset = function () {
    if (!D.shown) return;
    D.power = true; D.panel.ok = true; for (const L of D.lamps) { L.lit = true; L.flick = 0; } lampsDirty = true;
    for (const p of drums.concat(bottles)) { p.gone = false; p.fuse = 0; p.by = null; placeProp(p); propSolid(p, true); }
    for (const d of D.doors) { d.ang = d.vel = d.hold = 0; d.leaf.rotation.y = 0; doorSet(d, true); }
    for (const d of D.rolls) { d.k = 0; d.hold = 0; d.cur.scale.y = 1; d.foot.position.y = -d.h + 0.04; doorSet(d, true); }
    glassIn(); craneReset();
  };
  CBZ.onUpdate(23.15, function (dt) {
    if (!D.shown || CBZ.game.mode !== "gungame") return;
    craneTick(dt); doorsTick(dt); rollsTick(dt); lampsTick(dt); propsTick(dt);
  });
})();

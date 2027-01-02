/* ============================================================
   systems/prisontruck.js: THE TRASH TRUCK.

   Three times a day a front loader comes up the road from the outer gate,
   round the service road to the vehicle gate in the north wall, and is let in
   by hand: one gate, the pen, the other gate, never both open. It drives to
   the bins behind RECEIVING, puts its forks in one, throws it over its own
   head into the hopper, packs the load, and goes back out the way it came.
   Anybody can stand and watch it. Anybody can also be in the bin.

   IN THE BIN      lift a lid and get in. An officer who sees you do it walks
                   over and lifts it again.
   OVER THE TOP    you go up with it and come down in the hopper with the bags.
   THE PACKER      then the blade comes: a steel wall, front to back. You hear
                   the pump before it moves. Crawl for the back or be shoved
                   there, and being shoved hurts.
   THE PEN         he has the driver run the packer again, then goes up the
                   steps, looks in, and works a steel rod down through the bags
                   wherever he thinks a man could lie. You can see where it
                   stands before he leans on it, and you can shift; but a bag
                   that shifts by itself is where he tries next. A prison that
                   is a man short does not let a truck out at all.
   THE ROAD        nobody looks again until the outer gate, and not there
                   either unless they know. Get off where you like. If the
                   gate has been told, the truck is stopped at the posts and a
                   man climbs the side and looks in under the open top.

   The gates are world/prisongrounds.js's (CBZ.prisonVehicleGates), the arm is
   world/prisonoutside.js's (it asks lane()), the officer's walk is run by
   systems/prisonschedule.js dutyStep. CBZ.prisonTruck.riding() / .lane() /
   .audit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate || !CBZ.WORLD) return;
  const g = CBZ.game;
  const TR = CBZ.prisonTruck = {};
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const hyp = Math.hypot;
  const P = () => CBZ.player;
  const snd = (n, x, z, o) => { if (CBZ.worldSfx) { try { CBZ.worldSfx(n, x, z, o); } catch (e) {} } };
  const hash = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : Math.abs(Math.sin(a * 12.9898 + b * 78.233 + s) * 43758.5453) % 1);
  const mode = () => !!(g && g.mode === "escape" && !(CBZ.jailHost && CBZ.jailHost.on));

  /* ==========================================================
     1. THE ROADS. A truck's rear axle runs on a line of straights and arcs;
        its front axle is 4.9 m further along the same line. Metres, world.
     ========================================================== */
  const WB = 4.9, NOSE = 6.35, TAIL = 1.95, HALF = 1.27;
  const OUTZ = (CBZ.WORLD.outer && CBZ.WORLD.outer.z1) || 1380;
  const BIN = { x: 69.2, z: -64 };                          // the bin's place on the apron
  function road(pts) {
    const segs = [];
    let px = pts[0][0], pz = pts[0][1], total = 0;
    const line = function (x, z) {
      const l = hyp(x - px, z - pz);
      if (l > 0.01) { segs.push({ s: total, l: l, x: px, z: pz, dx: (x - px) / l, dz: (z - pz) / l, v: 99 }); total += l; }
      px = x; pz = z;
    };
    for (let i = 1; i < pts.length; i++) {
      const c = pts[i], n = pts[i + 1], r = c[2] || 0;
      if (!n || !r) { line(c[0], c[1]); continue; }
      const a0 = Math.atan2(c[0] - px, c[1] - pz), a1 = Math.atan2(n[0] - c[0], n[1] - c[1]), turn = wrap(a1 - a0);
      if (Math.abs(turn) < 0.01) { line(c[0], c[1]); continue; }
      const t = r * Math.tan(Math.abs(turn) / 2);
      line(c[0] - Math.sin(a0) * t, c[1] - Math.cos(a0) * t);
      const sg = Math.sign(turn);                          // + turns toward +x from +z
      // the arc's middle: a quarter turn from the heading, on the inside
      const mx = px + Math.cos(a0) * r * sg, mz = pz - Math.sin(a0) * r * sg, l = r * Math.abs(turn);
      segs.push({ s: total, l: l, arc: true, mx: mx, mz: mz, r: r, a: a0, sg: sg, v: Math.sqrt(1.55 * r) });
      total += l;
      const e = a0 + turn;
      px = mx - Math.cos(e) * r * sg; pz = mz + Math.sin(e) * r * sg;
    }
    const last = segs[segs.length - 1];
    return {
      len: total, segs: segs,
      at: function (s, o) {
        let q = segs[0];
        for (let i = 0; i < segs.length; i++) { if (segs[i].s > s) break; q = segs[i]; }
        const u = s - q.s;
        if (q.arc && u <= q.l) { const e = q.a + q.sg * u / q.r; o.x = q.mx - Math.cos(e) * q.r * q.sg; o.z = q.mz + Math.sin(e) * q.r * q.sg; return o; }
        if (q.arc) { const e = q.a + q.sg * q.l / q.r, w = u - q.l; o.x = q.mx - Math.cos(e) * q.r * q.sg + Math.sin(e) * w; o.z = q.mz + Math.sin(e) * q.r * q.sg + Math.cos(e) * w; return o; }
        o.x = q.x + q.dx * u; o.z = q.z + q.dz * u;        // (past the end it runs on straight: the front axle is there)
        return o;
      },
      // the fastest he may be going at s to make every bend and the end of it
      limit: function (s, top, stop, hold) {
        let v = top;
        const br = 1.7, end = (hold != null ? Math.min(hold, total) : total) - s;
        if (stop || hold != null) v = Math.min(v, Math.sqrt(Math.max(0, 2 * br * end)));
        for (let i = 0; i < segs.length; i++) {
          const q = segs[i];
          if (!q.arc || q.s + q.l < s - WB) continue;
          const d = Math.max(0, q.s - s);
          if (d > 90) break;
          v = Math.min(v, Math.sqrt(q.v * q.v + 2 * br * d));
        }
        return v;
      },
    };
  }
  const ROAD = {
    inn: road([[2, OUTZ + 372], [2, 161.6, 11], [149.6, 161.6, 12], [149.6, -137.4, 11], [102, -137.4, 11], [102, -125.6]]),
    pen: road([[102, -125.6], [102, -111.5]]),
    yard: road([[102, -111.5], [102, -95, 10], [104.6, -86, 10], [104.6, -64, 9], [82.6, -64]]),
    creep: road([[82.6, -64], [BIN.x + 7.55, -64]]),
    back: road([[BIN.x + 7.55, -64], [94.6, -64]]),        // tail first
    turn: road([[94.6, -64], [82.6, -64, 7], [82.6, -49, 7], [104.6, -49, 8], [104.6, -86, 10], [102, -95, 10], [102, -104.5]]),
    out: road([[102, -104.5], [102, -134.6, 11], [146.4, -134.6, 11], [146.4, 158.4, 11], [-2, 158.4, 10], [-2, OUTZ + 372]]),
  };

  /* ==========================================================
     2. THE THING ITSELF. Origin on the ground between the two rear axles,
        nose to +Z. Merged by material into one body, and what moves apart:
        the arms, the forks, the blade, the wheels, the beacon.
     ========================================================== */
  const BY = 2.10, BZ = 3.0, FY = -1.15, FZ = 3.65;         // the arms' pivot, and the forks' root from it
  const BLADE0 = 3.72, BLADE1 = 1.2, RIM = 2.9, RUNGS = [0.52, 0.94, 1.36, 1.98], GRIPS = [0.52, 0.94, 1.36, 1.98, RIM];
  let M = null;                                             // the built meshes
  function fuse(list) {
    let n = 0;
    const L = list.map(function (q) { const a = q.index ? q.toNonIndexed() : q; if (!a.attributes.normal) a.computeVertexNormals(); n += a.attributes.position.count; return a; });
    const p = new Float32Array(n * 3), m = new Float32Array(n * 3), u = new Float32Array(n * 2);
    let o = 0;
    for (const a of L) {
      p.set(a.attributes.position.array.subarray(0, a.attributes.position.count * 3), o * 3);
      m.set(a.attributes.normal.array.subarray(0, a.attributes.position.count * 3), o * 3);
      if (a.attributes.uv) u.set(a.attributes.uv.array.subarray(0, a.attributes.position.count * 2), o * 2);
      o += a.attributes.position.count;
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.BufferAttribute(p, 3)); G.setAttribute("normal", new THREE.BufferAttribute(m, 3)); G.setAttribute("uv", new THREE.BufferAttribute(u, 2));
    return G;
  }
  // pieces by material, then one mesh each
  function pile() {
    const by = new Map();
    const Q = function (geo, mat) { if (!by.has(mat)) by.set(mat, []); by.get(mat).push(geo); return Q; };
    Q.into = function (parent) { by.forEach(function (list, mat) { const m = new THREE.Mesh(fuse(list), mat); m.castShadow = true; m.receiveShadow = true; m.userData.dynamic = true; parent.add(m); }); by.clear(); return parent; };
    return Q;
  }
  const box = (w, h, d, x, y, z, rx, ry) => { const b = new THREE.BoxGeometry(w, h, d); if (rx) b.rotateX(rx); if (ry) b.rotateY(ry); b.translate(x, y, z); return b; };
  const cyl = (r, l, x, y, z, ax, seg) => { const c = new THREE.CylinderGeometry(r, r, l, seg || 12); if (ax === "x") c.rotateZ(Math.PI / 2); else if (ax === "z") c.rotateX(Math.PI / 2); c.translate(x, y, z); return c; };
  // a beam in the truck's own length and height, from one point to the next
  const beam = (x, z0, y0, z1, y1, w, h) => { const l = hyp(z1 - z0, y1 - y0); return box(w, h, l, x, (y0 + y1) / 2, (z0 + z1) / 2, -Math.atan2(y1 - y0, z1 - z0)); };
  const grp = (p) => { const q = new THREE.Group(); q.userData.dynamic = true; p.add(q); return q; };

  const NB = 46;                                            // bags: the packed load, then the loose ones
  const bags = [];
  function seedBags() {
    bags.length = 0;
    for (let i = 0; i < NB; i++) {
      const h = (k) => hash(i, k, 733), packed = i < 20, loose = i >= 20 && i < 30;
      const r = 0.30 + 0.15 * h(1);
      bags.push({
        r: r, a: h(2) * 6.28, b: h(3) * 6.28, sq: 0.66 + 0.22 * h(4), tone: h(5),
        x: (h(6) - 0.5) * 1.9, z: packed ? -1.5 + 1.7 * h(7) : 1.15 + 2.3 * h(7), y: packed ? 1.25 + 1.65 * h(8) : 1.24 + 0.34 * h(8),
        on: packed || loose, fall: 0, vy: 0, kick: 0,
      });
    }
  }
  function build() {
    const K = CBZ.prisonKit;
    M = null;
    if (!K || !CBZ.prisonVehicleGates) return;               // (a jail whose gate was blown down has no gate to be let through)
    const ROOT = CBZ.prisonRoot || CBZ.scene;
    const sk = K.skin, green = sk("steel", 0x3c5a49), white = sk("steel", 0xdfe1dc), dark = sk("steel", 0x33383e), black = sk("steel", 0x1a1c1f, 0.7), hub = sk("galv", 0xb4bcc4), glass = sk("steel", 0x141b22, 0.12), yellow = sk("steel", 0xd9b233), scuff = sk("steel", 0x6d7a72, 0.8), red = sk("steel", 0x9e2019, 0.2), lens = sk("steel", 0xe4e9ec, 0.12);
    const G = new THREE.Group(); G.name = "trash truck"; G.userData.dynamic = true; ROOT.add(G);
    const q = pile();

    // rails, tanks, guards
    for (const s of [-1, 1]) {
      q(box(0.12, 0.24, 7.9, s * 0.42, 0.86, 2.1), dark);
      q(cyl(0.27, 1.15, s * 1.0, 0.74, 2.35, "z", 16), hub);                          // fuel one side, hydraulic oil the other
      q(box(0.05, 0.34, 1.7, s * 1.2, 0.68, -0.02), black);                            // the tandem's spray skirt
      q(box(0.62, 0.05, 2.35, s * 0.95, 1.02, 0), dark);
      q(box(0.42, 0.44, 0.02, s * 0.98, 0.42, -1.45), black);                          // mud flap
    }
    // the body: ribbed sides, a rounded-over roof, the tail door on its hinge
    for (const s of [-1, 1]) {
      q(box(0.06, 2.2, 3.95, s * 1.2, 2.15, 0.03), green);
      for (let i = 0; i < 6; i++) q(box(0.07, 2.2, 0.09, s * 1.245, 2.15, -1.86 + i * 0.76), green);
      q(box(0.09, 0.12, 3.95, s * 1.235, 1.1, 0.03), dark);
      q(box(0.12, 0.09, 3.95, s * 1.18, 3.24, 0.03, 0, 0), green);
      // the hopper's cheeks, bright where the bins have scraped them, a lip to catch what misses
      q(box(0.06, RIM - 1.05, 1.95, s * 1.2, (RIM + 1.05) / 2, 2.95), green);
      q(box(0.012, 0.8, 1.8, s * 1.164, RIM - 0.45, 2.95), scuff);
      q(box(0.14, 0.07, 1.98, s * 1.21, RIM, 2.95), yellow);
      for (const z of [2.12, 3.0, 3.84]) q(box(0.08, RIM - 1.05, 0.08, s * 1.25, (RIM + 1.05) / 2, z), green);
      // four rungs up to the lip: how anybody gets at a hopper, from outside or in
      for (const y of RUNGS) { q(box(0.03, 0.035, 0.42, s * 1.37, y, 2.56), hub); for (const z of [2.37, 2.75]) q(box(0.12, 0.03, 0.03, s * 1.31, y, z), hub); }
      // tail lamps, the reflectors down the side
      q(box(0.16, 0.34, 0.05, s * 1.08, 1.25, -1.96), dark); q(cyl(0.055, 0.03, s * 1.08, 1.33, -1.99, "z", 12), red); q(cyl(0.055, 0.03, s * 1.08, 1.18, -1.99, "z", 12), lens);
      for (const z of [-1.1, 1.2, 3.2]) q(box(0.01, 0.05, 0.12, s * 1.285, 1.1, z), red);
    }
    q(box(2.34, 0.07, 3.95, 0, 3.26, 0.03), green); q(box(2.4, 0.08, 5.9, 0, 1.04, 1.0), dark);
    q(box(2.44, 2.2, 0.08, 0, 2.15, -1.9), green);
    for (const y of [1.55, 2.15, 2.75]) q(box(2.44, 0.09, 0.05, 0, y, -1.96), green);
    q(cyl(0.05, 2.5, 0, 3.3, -1.92, "x"), dark);
    q(box(2.44, 2.12, 0.07, 0, 2.1, 3.92), green); q(box(2.46, 0.1, 0.1, 0, RIM + 0.28, 3.92), yellow);
    q(box(2.2, 0.16, 0.12, 0, 0.55, -1.7), dark);                                       // the bar under the tail
    // the cab: low, all glass, a step under the door
    q(K.profileGeo([[4.15, 0.62], [4.15, 2.5], [4.22, 2.68], [5.85, 2.68], [6.05, 2.5], [6.2, 1.35], [6.15, 0.62]], 2.3, 0.05, [{ c: WB, r: 0.6 }], 0.62), white);
    q(box(2.02, 1.06, 0.02, 0, 1.95, 6.165, -0.13), glass);
    for (const s of [-1, 1]) {
      q(box(0.012, 0.74, 1.2, s * 1.158, 2.06, 5.2), glass); q(box(0.016, 0.04, 1.3, s * 1.16, 1.66, 5.2), dark);
      for (const z of [4.55, 5.86]) q(box(0.014, 1.72, 0.02, s * 1.156, 1.6, z), dark);
      q(box(0.03, 0.05, 0.16, s * 1.17, 1.5, 4.72), dark);
      q(box(0.3, 0.05, 0.3, s * 1.02, 0.46, 5.72), dark);
      q(box(0.07, 0.42, 0.2, s * 1.42, 2.05, 6.18), dark); q(box(0.3, 0.03, 0.03, s * 1.28, 2.22, 6.18), dark); q(box(0.3, 0.03, 0.03, s * 1.28, 1.88, 6.18), dark);
      q(box(0.44, 0.22, 0.04, s * 0.86, 0.92, 6.21), dark); q(cyl(0.085, 0.03, s * 0.78, 0.92, 6.235, "z", 16), lens); q(cyl(0.07, 0.03, s * 0.98, 0.92, 6.235, "z", 16), lens);
    }
    q(box(1.15, 0.42, 0.03, 0, 1.1, 6.21), dark); for (let i = 0; i < 4; i++) q(box(1.08, 0.03, 0.03, 0, 0.96 + i * 0.1, 6.225), black);
    q(box(2.36, 0.26, 0.18, 0, 0.56, 6.24), dark); for (const x of [-0.8, 0.8]) q(box(0.3, 0.262, 0.182, x, 0.56, 6.241), yellow);
    q(box(0.05, 0.02, 0.5, 0.35, 1.52, 6.2, 1.44), black); q(box(0.05, 0.02, 0.5, -0.5, 1.52, 6.2, 1.44), black);
    q(cyl(0.05, 1.9, -1.02, 2.05, 4.06, "y"), hub);                                     // the stack
    q.into(G);
    // whose it is, on both sides
    if (CBZ.lazyCanvasTexture) {
      const t = CBZ.lazyCanvasTexture(512, 96, function (c, cv) { const W = (cv && cv.width) || 512, H = (cv && cv.height) || 96; c.fillStyle = "#3c5a49"; c.fillRect(0, 0, W, H); c.fillStyle = "#e6e8e2"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 " + Math.round(H * 0.5) + "px Arial, Helvetica, sans-serif"; c.fillText("COUNTY SANITATION", W / 2, H / 2, W * 0.94); }, { name: "truck-side" });
      const mat = new THREE.MeshLambertMaterial({ map: t }), pg = new THREE.PlaneGeometry(2.9, 0.54);
      for (const s of [-1, 1]) { const m = new THREE.Mesh(pg, mat); m.position.set(s * 1.288, 2.35, 0.05); m.rotation.y = s * Math.PI / 2; m.userData.dynamic = true; m.receiveShadow = true; G.add(m); }
    }

    // wheels: the tandem's two axles, and the two in front that steer
    const wheels = [];
    const wheel = function (x, z, dual) {
      const w = grp(G), k = pile();
      const one = function (cx, wd) { k(cyl(0.5, wd, cx, 0, 0, "x", 20), black); for (const s of [-1, 1]) { k(cyl(0.29, 0.03, cx + s * (wd / 2 - 0.004), 0, 0, "x", 16), hub); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k(cyl(0.022, 0.03, cx + s * (wd / 2 + 0.012), Math.sin(a) * 0.2, Math.cos(a) * 0.2, "x", 6), dark); } } };
      if (dual) { for (const s of [-1, 1]) for (const e of [0.78, 1.06]) one(s * e, 0.26); k(cyl(0.07, 2.0, 0, 0, 0, "x"), dark); } else one(0, 0.3);
      w.position.set(x, 0.5, z); k.into(w); wheels.push(w); return w;
    };
    wheel(0, 0.62, true); wheel(0, -0.62, true);
    const steerL = grp(G), steerR = grp(G);
    steerL.position.set(0.98, 0, WB); steerR.position.set(-0.98, 0, WB);
    for (const s of [steerL, steerR]) { const w = wheel(0, 0, false); s.add(w); w.position.set(0, 0.5, 0); }

    // the arms: over the cab and down in front of it, tied across at the knee
    const arms = grp(G); arms.position.set(0, BY, BZ);
    for (const s of [-1, 1]) {
      const x = s * 1.38;
      q(cyl(0.16, 0.16, x, 0, 0, "x", 16), dark);
      q(beam(x, 0, 0, 1.25, 0.86, 0.13, 0.26), yellow); q(beam(x, 1.2, 0.85, 3.4, 0.76, 0.13, 0.24), yellow); q(beam(x, 3.36, 0.82, FZ, FY, 0.13, 0.22), yellow);
      q(beam(s * 1.29, -0.55, -0.72, 0.9, 0.5, 0.09, 0.09), hub);                       // the ram
      q(cyl(0.13, 0.15, x, FY, FZ, "x", 14), dark);
    }
    q(cyl(0.075, 2.7, 0, 0.78, 3.36, "x", 12), dark); q(cyl(0.09, 2.75, 0, FY, FZ, "x", 14), dark);
    q.into(arms);
    const forks = grp(arms); forks.position.set(0, FY, FZ);
    for (const s of [-1, 1]) { q(box(0.07, 0.13, 1.35, s * 1.06, 0, 0.72), yellow); q(box(0.065, 0.08, 0.3, s * 1.06, 0.01, 1.5), yellow); q(box(0.1, 0.3, 0.16, s * 1.06, 0, 0.06), dark); }
    q.into(forks);
    // the packer: a ribbed plate across the hopper with its two rams behind it
    const blade = grp(G); blade.position.set(0, 0, BLADE0);
    q(box(2.28, 1.36, 0.08, 0, 1.77, 0), scuff); for (const x of [-0.8, 0, 0.8]) q(box(0.12, 1.3, 0.1, x, 1.77, 0.08), dark); q(box(2.28, 0.1, 0.16, 0, 1.12, 0.02), dark); q(box(2.26, 0.05, 0.5, 0, 2.44, 0.26, -0.25), scuff);
    q.into(blade);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 12), new THREE.MeshLambertMaterial({ color: 0xd48a2a, emissive: 0xffa020, emissiveIntensity: 0 }));
    beacon.position.set(-0.7, 2.76, 5.0); beacon.userData.dynamic = true; G.add(beacon);

    // the bags
    seedBags();
    const bg = new THREE.IcosahedronGeometry(1, 2), bp = bg.attributes.position;
    for (let i = 0; i < bp.count; i++) {                                                  // a full sack: a flat bottom, folds, a gathered neck
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), a = Math.atan2(z, x), f = 1 + 0.07 * Math.sin(a * 5 + y * 3) + 0.05 * Math.sin(a * 9 - y * 6), n = y > 0.72 ? 1 - (y - 0.72) * 1.9 : 1;
      bp.setXYZ(i, x * f * n, y < -0.6 ? -0.6 : y > 0.72 ? 0.72 + (y - 0.72) * 1.5 : y, z * f * n);
    }
    bg.computeVertexNormals();
    const bm = new THREE.InstancedMesh(bg, sk("steel", 0xffffff, 0.55), NB); bm.userData.dynamic = true; bm.frustumCulled = false; bm.castShadow = false; bm.receiveShadow = true;
    const c = new THREE.Color();
    for (let i = 0; i < NB; i++) bm.setColorAt(i, c.setHex(bags[i].tone < 0.7 ? 0x1b1d20 : bags[i].tone < 0.86 ? 0x3a3f45 : 0xa9aca6));
    G.add(bm);
    // what an eye cannot see through, wherever it stands (both faces: core/losgrid.js keeps those on its exact list, which follows a thing that moves)
    const see = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 8.0), see); wall.position.set(0, 1.85, 2.15); wall.visible = false; wall.userData.dynamic = true; G.add(wall); CBZ.losBlockers.push(wall);

    // THE BIN, the third on the apron: the kit's own, in three pieces that can move
    const bin = new THREE.Group(); bin.userData.dynamic = true; ROOT.add(bin);
    const bb = pile(), l0 = pile(), l1 = pile();
    K.dumpster(0, 0, 0, { into: function (geo, mat, part) { if (part) { geo.translate(0, -1.40, -0.83); (part === "lid0" ? l0 : l1)(geo, mat); } else bb(geo, mat); } });
    bb(box(1.9, 0.012, 1.5, 0, 1.372, -0.02), sk("steel", 0x0c0d0f, 0.9));                // the dark inside, under the lids
    bb.into(bin);
    const lids = [l0, l1].map(function (l) { const q2 = grp(bin); q2.position.set(0, 1.40, 0.83); l.into(q2); return q2; });
    const fill = new THREE.InstancedMesh(bg, bm.material, 7); fill.userData.dynamic = true; fill.frustumCulled = false;
    const m4 = new THREE.Matrix4(), qu = new THREE.Quaternion(), eu = new THREE.Euler();
    for (let i = 0; i < 7; i++) { m4.compose(V3((hash(i, 1, 91) - 0.5) * 1.5, 1.27, (hash(i, 2, 91) - 0.5) * 1.0), qu.setFromEuler(eu.set(0, i * 1.3, 0)), V3(0.36, 0.22, 0.34)); fill.setMatrixAt(i, m4); fill.setColorAt(i, c.setHex(i % 3 === 2 ? 0x3a3f45 : 0x1b1d20)); }
    bin.add(fill);
    const bwall = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.3, 1.6), see); bwall.position.set(0, 0.72, 0); bwall.visible = false; bwall.userData.dynamic = true; bin.add(bwall); CBZ.losBlockers.push(bwall);

    // colliders: the bin where it stands, and the truck wherever it is
    const bc = { minX: BIN.x - 0.9, maxX: BIN.x + 0.9, minZ: BIN.z - 1.1, maxZ: BIN.z + 1.1, y0: 0, y1: 1.42, noBreach: true, noClimb: true };
    const tcs = [-0.57, 2.2, 4.97].map(function (o) { return { o: o, minX: 0, maxX: 1, minZ: OUTZ + 200, maxZ: OUTZ + 201, y0: 0, y1: 3.2, noBreach: true, noClimb: true, mover: true }; });      // (three, not one: on a bend one box round all of it is a wall eight metres square)
    CBZ.colliders.push(bc, tcs[0], tcs[1], tcs[2]); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();

    /* THE STEPS AND THE CATWALK in the pen: he looks down into a hopper from
       beside it, he does not climb the truck. And the box on a post that
       runs the gates. */
    const gr = sk("grating", 0x6b737c), gv = sk("galv", 0xb4bcc4), st = K.stat;
    st(new THREE.BoxGeometry(1.3, 0.05, 8.0), gr, CX, WALK_Y - 0.03, -107.6, { uv: 1 });
    for (const z of [-111.4, -107.6, -103.9]) for (const x of [CX - 0.55, CX + 0.55]) st(new THREE.CylinderGeometry(0.04, 0.04, WALK_Y, 8), gv, x, WALK_Y / 2, z, {});
    for (const y of [WALK_Y + 0.52, WALK_Y + 1.02]) {
      K.tube(CX - 0.61, y, -111.55, CX - 0.61, y, -103.7, 0.022, gv, { cast: false });                                // the back rail; the truck side is open to lean over at the knee
      K.tube(CX - 0.61, y, -111.55, CX + 0.61, y, -111.55, 0.022, gv, { cast: false });
    }
    for (const z of [-111.55, -109.6, -107.6, -105.6, -103.7]) K.tube(CX - 0.61, WALK_Y, z, CX - 0.61, WALK_Y + 1.02, z, 0.022, gv, { cast: false });
    for (let i = 0; i < 10; i++) st(new THREE.BoxGeometry(0.9, 0.04, 0.29), gr, CX, WALK_Y * (i + 1) / 10 - 0.02, STEP_Z - 0.29 * (i + 0.5), { cast: false });
    for (const x of [CX - 0.47, CX + 0.47]) { const a = Math.atan2(WALK_Y, 2.9); st(new THREE.BoxGeometry(0.05, 0.2, hyp(2.9, WALK_Y)), gv, x, WALK_Y / 2 - 0.06, STEP_Z - 1.45, { rx: a, cast: false }); K.tube(x, 1.0, STEP_Z - 0.05, x, WALK_Y + 1.0, STEP_Z - 2.9, 0.022, gv, { cast: false }); K.tube(x, 0, STEP_Z - 0.05, x, 1.0, STEP_Z - 0.05, 0.022, gv, { cast: false }); }
    (CBZ.platforms || (CBZ.platforms = [])).push({ minX: CX - 0.65, maxX: CX + 0.65, minZ: -111.6, maxZ: -103.6, top: WALK_Y });
    if (CBZ.stairs && CBZ.stairs.flight) CBZ.stairs.flight({ bottom: { x: CX, y: 0, z: STEP_Z }, top: { x: CX, y: WALK_Y, z: STEP_Z - 2.9 }, width: 0.95, overlap: 0.25, underside: false, owner: "pen-catwalk", steps: 10, link: false });
    CBZ.colliders.push({ minX: CX - 0.67, maxX: CX - 0.57, minZ: STEP_Z - 2.9, maxZ: STEP_Z, y0: 0.9, y1: WALK_Y + 1.05, rail: true, noVault: true });          // the stair's side; along the walk only the rail itself (you can go under it)
    CBZ.colliders.push({ minX: CX - 0.67, maxX: CX - 0.57, minZ: -111.6, maxZ: STEP_Z - 2.9, y0: WALK_Y - 0.06, y1: WALK_Y + 1.05, rail: true, noVault: true });
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    st(new THREE.BoxGeometry(0.1, 1.15, 0.1), dark, POST.x, 0.575, POST.z, {}); st(new THREE.BoxGeometry(0.16, 0.34, 0.26), yellow, POST.x, 1.22, POST.z, {});
    for (let i = 0; i < 4; i++) st(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), i % 2 ? sk("steel", 0x9e2019, 0.4) : sk("steel", 0x2f7d46, 0.4), POST.x - 0.09, 1.30 - (i >> 1) * 0.12, POST.z + (i % 2 ? 0.055 : -0.055), { rz: Math.PI / 2, cast: false });
    CBZ.colliders.push({ minX: POST.x - 0.1, maxX: POST.x + 0.1, minZ: POST.z - 0.15, maxZ: POST.z + 0.15, y0: 0, y1: 1.4, noBreach: true });
    // his rod, on two hooks on the back rail until he wants it
    const rod = new THREE.Group(); rod.userData.dynamic = true; ROOT.add(rod);
    q(cyl(0.011, ROD, 0, 0, ROD / 2, "z", 8), gv); q(cyl(0.017, 0.24, 0, 0, 0.13, "z", 8), black); q(cyl(0.017, 0.2, 0, 0, 0.72, "z", 8), black); { const t = new THREE.ConeGeometry(0.012, 0.09, 8); t.rotateX(Math.PI / 2); t.translate(0, 0, ROD + 0.04); q(t, dark); }
    q.into(rod);
    // the days it comes, by the bins and in the pen
    const board = "TRASH PICKUP\n8:30  14:00  19:30";
    K.sign(board, 66.6, 2.1, -71.72, 1.9, 0.75, 0, "#20242a", "#e8e4d2");

    M = { G: G, arms: arms, forks: forks, blade: blade, wheels: wheels, steer: [steerL, steerR], beacon: beacon, bm: bm, wall: wall, bin: bin, lids: lids, fill: fill, bc: bc, tcs: tcs, tc: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, rod: rod, root: ROOT };
    binHome(); hangRod(true); hide(); drawBags(true);
    // the man in the pen
    T.man = null;
    if (CBZ.spawnGuard) { try { T.man = CBZ.spawnGuard([[94.6, -102.4], [94.6, -112.6]], 1.7, 13, 0.6, { post: "vehiclegate" }); } catch (e) { console.warn("prisontruck man", e); } }
  }
  const WALK_Y = 2.0, STEP_Z = -100.75, CX = 99.55, ROD = 3.5, POST = { x: 96.7, z: -107.4 };
  const walkY = function (x, z) {                             // the ground under the man in the pen
    if (x < CX - 0.7 || x > CX + 0.7) return 0.03;
    if (z < STEP_Z - 2.85 && z > -111.7) return WALK_Y;
    if (z <= STEP_Z && z >= STEP_Z - 2.9) return Math.ceil(clamp((STEP_Z - z) / 2.9, 0, 1) * 10 - 1e-6) / 10 * WALK_Y;
    return 0.03;
  };

  /* ==========================================================
     3. THE DAY'S RUN. One phase at a time; the truck waits for what it needs
        (a gate, a man, somebody to get out of the road) and nothing skips.
     ========================================================== */
  const LEAVE = [6.35, 11.85, 17.35];                         // when it comes in sight of the outer gate; at the bins two hours and a bit later, as posted
  const T = {
    ph: "off", t: 0, s: 0, v: 0, road: null, x: 0, z: 0, yaw: 0, steer: 0, rev: false, spin: 0,
    arm: 0, fork: 0, blade: 0, pitch: 0, lift: 0, has: false, tipped: false, fell: 0, gone: false, past: false, said: false,
    need: null, motor: null, block: 0, blockT: 0, honk: 0, wait: 0, hour: -1, ran: -1, beep: 0, who: null, skip: null,
    man: null,
  };
  TR._T = T;
  function binHome() { if (!M) return; M.root.add(M.bin); M.bin.position.set(BIN.x, 0, BIN.z); M.bin.rotation.set(0, Math.PI / 2, 0); M.lids[0].rotation.x = M.lids[1].rotation.x = 0; M.fill.visible = true; M.bin.updateMatrixWorld(true); }
  function hide() { M.G.visible = false; M.G.position.set(0, 0, OUTZ + 600); M.G.updateMatrixWorld(true); moveBox(0, OUTZ + 600, 0); }      // (what blocks an eye goes with it)
  function set(ph) { T.ph = ph; T.t = 0; T.wait = 0; }
  function go(name, ph, rev) { T.road = ROAD[name]; T.s = 0; T.rev = !!rev; T.v = Math.min(T.v, 2); set(ph || name); }

  function moveBox(x, z, yaw) {
    const U = M.tc, s = Math.sin(yaw), k = Math.cos(yaw), L = (NOSE + TAIL) / 6, hx = Math.abs(s) * L + Math.abs(k) * HALF, hz = Math.abs(k) * L + Math.abs(s) * HALF;
    U.minX = U.minZ = 1e9; U.maxX = U.maxZ = -1e9;
    for (const c of M.tcs) {
      const a = c.minX, b = c.maxX, d = c.minZ, e = c.maxZ, mx = x + s * c.o, mz = z + k * c.o;
      c.minX = mx - hx; c.maxX = mx + hx; c.minZ = mz - hz; c.maxZ = mz + hz;
      U.minX = Math.min(U.minX, c.minX); U.maxX = Math.max(U.maxX, c.maxX); U.minZ = Math.min(U.minZ, c.minZ); U.maxZ = Math.max(U.maxZ, c.maxZ);
      if (CBZ.colliderMoved) CBZ.colliderMoved(c, a, b, d, e); else if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }
  const _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
  function place(dt) {
    const W = T.road;
    if (W) {
      W.at(T.s, _a);
      let yaw = T.yaw;                                        // (straight back, he keeps the nose where it was)
      if (!T.rev) { W.at(T.s + WB, _b); yaw = Math.atan2(_b.x - _a.x, _b.z - _a.z); }
      const dy = wrap(yaw - T.yaw), want = T.v > 0.2 && dt > 0 ? clamp(dy / dt * WB / Math.max(1, T.v), -0.6, 0.6) : T.steer * 0.9;
      T.steer += (want - T.steer) * (1 - Math.exp(-6 * dt));
      T.x = _a.x; T.z = _a.z; T.yaw = yaw;
    }
    const G = M.G, sway = Math.sin(T.s * 0.9) * Math.min(1, T.v / 9) * 0.006;
    G.position.set(T.x, 0.02, T.z); G.rotation.set(T.pitch || 0, T.yaw, sway - T.steer * Math.min(1, T.v / 6) * 0.03);
    T.spin += (T.rev ? -1 : 1) * T.v * dt / 0.5;
    for (const w of M.wheels) w.rotation.x = T.spin;
    for (const s of M.steer) s.rotation.y = T.steer;
    M.arms.rotation.x = -T.arm; M.forks.rotation.x = -T.fork; M.blade.position.z = BLADE0 + (BLADE1 - BLADE0) * T.blade;
    G.updateMatrixWorld(true);
    moveBox(T.x, T.z, T.yaw);
  }
  // a point of the truck, in the world
  function toWorld(x, y, z, o) { const s = Math.sin(T.yaw), c = Math.cos(T.yaw); return o.set(T.x + x * c + z * s, y + 0.02, T.z - x * s + z * c); }
  function toTruck(x, z, o) { const dx = x - T.x, dz = z - T.z, s = Math.sin(T.yaw), c = Math.cos(T.yaw); o.x = dx * c - dz * s; o.z = dx * s + dz * c; return o; }

  // SOMEBODY IN THE ROAD: bodies and cars ahead of the bumper (behind the tail, going back)
  function inRoad() {
    const reach = 2.2 + T.v * T.v / 3.0, near = 1.55;
    const hit = function (x, z, r) {
      if (Math.abs(x - T.x) > 60 || Math.abs(z - T.z) > 60) return false;
      toTruck(x, z, _b);
      const lz = T.rev ? -_b.z - TAIL : _b.z - (T.arm < 0.3 && T.ph === "creep" ? 6.3 : NOSE);
      return lz > -0.6 && lz < reach + r && Math.abs(_b.x - T.steer * lz * 0.5) < near + r;
    };
    const p = P();
    if (p && p.pos && !p.dead && !R.on && hit(p.pos.x, p.pos.z, p.driving ? 1.4 : 0)) return p;
    if (R.on && (R.in === "climb" || R.in === "leave" && LV.bin || R.told) && (T.ph === "creep" || T.ph === "lower")) return p;      // half in his bin, or seen going into it: he is not touching it
    const L = CBZ.guards || [];
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a && a.group && !a.dead && (a.group.position.y || 0) < 1 && hit(a.group.position.x, a.group.position.z, 0)) return a; }
    const N = CBZ.npcs || [];
    for (let i = 0; i < N.length; i++) { const a = N[i]; if (a && a.group && !a.dead && !a._crowd && hit(a.group.position.x, a.group.position.z, 0)) return a; }
    const C = CBZ.cityCars;
    if (C) for (let i = 0; i < C.length; i++) { const a = C[i]; if (a && a.pos && !a.player && hit(a.pos.x, a.pos.z, 1.3)) return a; }
    return null;
  }
  // along the road, at the pace of a man who does this every day. true at the end of it
  function drive(dt, top, stop, hold) {
    if ((T.block -= dt) <= 0) { T.block = 0.15; T.who = inRoad(); if (T.who && T.who === T.skip) T.who = null; if (T.who && T.blockT > 45 && T.who !== P()) T.skip = T.who; }      // (a man out cold in the road is steered round in the end)
    let want = T.road.limit(T.s, top, stop !== false, hold);
    if (T.who) {
      want = 0; T.blockT += dt;
      if (T.blockT > 1.2 && (T.honk -= dt) <= 0) { T.honk = 5 + Math.random() * 3; snd("horn", T.x, T.z, { ref: 26, volume: 0.6, pitch: 0.62, gap: 0.8 }); }
    } else { T.blockT = 0; T.honk = Math.min(T.honk, 0.4); }
    const was = T.v;
    T.v += clamp(want - T.v, -(T.who ? 4.6 : 2.4) * dt, 1.15 * dt);
    if (T.v < 0.02 && want < 0.02) T.v = 0;
    if (was > 0.6 && T.v < 0.25 && want < 0.3) snd("steam", T.x, T.z, { ref: 9, volume: 0.3, gap: 1.5, pitch: 1.5 });       // the brakes let go of their air
    T.pitch = (T.pitch || 0) + (clamp((T.v - was) / Math.max(dt, 1e-3), -4, 2) * -0.006 - (T.pitch || 0)) * (1 - Math.exp(-5 * dt));
    T.s = Math.min(T.road.len, T.s + T.v * dt);
    // what it does touch, it does not pass through
    if (T.v > 1.2 && !R.on) { const p = P(); if (p && !p.driving && !p.dead) { toTruck(p.pos.x, p.pos.z, _b); if (_b.z > 0 && _b.z < NOSE + 0.35 && Math.abs(_b.x) < HALF + 0.25 && (p.pos.y || 0) < 2) { if (CBZ.hurtPlayer && T.v > 2) CBZ.hurtPlayer(Math.round(6 + T.v * 5), T.x, T.z, { weapon: "fist", cause: "a truck" }); T.v = 0; snd("thud", p.pos.x, p.pos.z, { ref: 6, volume: 0.6 }); } } }
    if (stop !== false && T.s >= T.road.len - 0.04 && T.v < 0.3) { T.v = 0; return true; }
    return false;
  }
  const at = (which) => (CBZ.prisonVehicleGates ? CBZ.prisonVehicleGates.at[which] : 1);
  // a gate, by the man at the box; with nobody to press it, control runs it, late
  function gate(which, to, dt) {
    if (Math.abs(at(which) - to) < 0.001) { if (T.need && T.need.which === which) T.need = null; return true; }
    if (T.motor && T.motor.which === which) return false;
    T.wait += dt;
    if (!T.need || T.need.which !== which || T.need.to !== to) T.need = { kind: "press", which: which, to: to };
    if (T.wait > (fit(T.man) ? 40 : 18)) { T.need = null; T.wait = 0; motor(which, to); }
    if (T.wait > 8 && (T.honk -= dt) <= 0) { T.honk = 9; snd("horn", T.x, T.z, { ref: 24, volume: 0.45, pitch: 0.62, gap: 0.8 }); }
    return false;
  }
  function motor(which, to) { T.motor = { which: which, to: to, t: 0 }; const x = which === "wall" ? 102 : 100, z = which === "wall" ? -116 : -98; snd("switch", POST.x, POST.z, { ref: 6, volume: 0.4 }); snd("metal_hit", x, z, { ref: 14, volume: 0.5, pitch: 0.5 }); }
  function motorTick(dt) {
    const m = T.motor; if (!m || !CBZ.prisonVehicleGates) return;
    const k = at(m.which), x = m.which === "wall" ? 102 : 98, z = m.which === "wall" ? -116 : -98;
    // never on a man or on the truck
    if (m.to < k) { const p = P(), lo = z - 1.2, hi = z + 1.2; if ((p.pos.z > lo && p.pos.z < hi && p.pos.x > 92 && p.pos.x < 112) || (M.tc.minZ < hi - 0.6 && M.tc.maxZ > lo + 0.6 && M.tc.maxX > 92 && M.tc.minX < 112)) { return; } }
    const d = clamp(m.to - k, -dt / 5.5, dt / 5.5), n = CBZ.prisonVehicleGates.set(m.which, k + d);
    m.t += dt;
    if (Math.floor(m.t / 0.42) !== Math.floor((m.t - dt) / 0.42)) snd("shell", x, z, { ref: 9, volume: 0.22, gap: 0.1, pitch: 0.45 });
    if (n === m.to) { snd("metal_hit", x, z, { ref: 16, volume: 0.6, pitch: 0.42 }); T.motor = null; }
  }
  const knows = () => { const S = CBZ.prisonSchedule, O = CBZ.prisonOutside; return !!((S && S.searching && S.searching()) || (O && O.alarm && O.alarm()) || (CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active())); };
  const toward = (v, to, r) => v + clamp(to - v, -r, r);

  // the packer: the pump, the stroke, back again. true when it is home
  function pack(dt) {
    const t = T.t;
    if (t < 1.7) { if (Math.floor(t / 0.5) !== Math.floor((t - dt) / 0.5)) grind(0.3, 0.75); return false; }
    if (t < 6.6) { T.blade = ease((t - 1.7) / 4.9) * 0.35 + clamp((t - 1.7) / 4.9, 0, 1) * 0.65; if (Math.floor(t / 0.34) !== Math.floor((t - dt) / 0.34)) grind(0.42, 0.55 + T.blade * 0.12); return false; }
    if (t < 7.4) return false;
    if (T.blade === 1) snd("metal_hit", T.x, T.z, { y: 2, ref: 12, volume: 0.5, pitch: 0.4 });
    T.blade = Math.max(0, T.blade - dt / 3.0);
    return T.blade <= 0;
  }
  function grind(v, p) { snd("rumble", T.x, T.z, { y: 1.8, ref: 10, volume: v, gap: 0.12, pitch: p }); }

  function dayTick() {
    const S = CBZ.prisonSchedule; if (!S || !S.clock || T.ph !== "off") return;
    const c = S.clock(), h = c.h + c.m / 60, was = T.hour;
    T.hour = h;
    if (was < 0 || Math.abs(h - was) > 1.5) return;            // the first look at the clock, or a day that was jumped
    if (knows() || told()) return;                              // nobody sends a truck to a prison that is turned out looking for a man
    if (CBZ.prisonStory && CBZ.prisonStory.busy()) return;      // (the bus has the port)
    for (let i = 0; i < LEAVE.length; i++) if (was < LEAVE[i] && h >= LEAVE[i]) { T.ran = i; M.G.visible = true; T.arm = TRAVEL.arm; T.fork = TRAVEL.fork; T.blade = 0; T.has = T.tipped = T.gone = T.past = false; T.yaw = Math.PI; go("inn", "inn"); T.v = 16; return; }
  }
  const TRAVEL = { arm: 0.96, fork: 2.18 };                   // the forks folded back over the cab
  function armsTo(a, f, dt) { const r = 0.62 * dt; T.arm = toward(T.arm, a, r); T.fork = toward(T.fork, f, r * 2.1); const on = Math.abs(T.arm - a) + Math.abs(T.fork - f) > 0.002; if (on && Math.floor(T.t / 0.45) !== Math.floor((T.t - dt) / 0.45)) grind(0.24, 0.95); return !on; }
  const told = () => { const O = CBZ.prisonOutside; return !!(O && ((O.alarm && O.alarm()) || (O.notice && O.notice()))); };
  function run(dt) {
    T.t += dt;
    const ph = T.ph;
    if (ph === "inn") { if (drive(dt, T.z > OUTZ + 90 || (T.z > 230 && T.z < OUTZ - 4) ? 17 : T.z > 230 ? 7 : 11)) set("gate1"); }
    else if (ph === "gate1") { if (T.t > 1 && gate("wall", 1, dt)) go("pen", "pull"); }
    else if (ph === "pull") { if (drive(dt, 3)) set("shut1"); }
    else if (ph === "shut1") { if (gate("wall", 0, dt)) { set("papers"); if (fit(T.man)) T.need = { kind: "papers" }; } }
    else if (ph === "papers") { if (!T.need || T.t > 45) { T.need = null; set("gate2"); } }
    else if (ph === "gate2") { if (gate("pen", 1, dt)) go("yard", "yard"); }
    else if (ph === "yard") {
      if (T.z > -90 && at("pen") > 0 && !T.motor && !T.need) T.need = { kind: "press", which: "pen", to: 0 };
      if (drive(dt, 6)) set("lower");
    }
    else if (ph === "lower") { if (armsTo(0, 0, dt)) go("creep", "creep"); }
    else if (ph === "creep") {
      if (drive(dt, 1.1)) { T.has = true; snd("metal_hit", BIN.x, BIN.z, { ref: 13, volume: 0.6, pitch: 0.6 }); if (CBZ.shake && R.on) CBZ.shake(0.18); set("lift"); hook(); }
    }
    else if (ph === "lift") lift(dt);
    else if (ph === "back") {
      if ((T.beep -= dt) <= 0) { T.beep = 1.0; snd("blip", T.x, T.z, { ref: 15, volume: 0.32, gap: 0.5, pitch: 0.8 }); }
      const e = drive(dt, 1.9), f = T.s > 2.4 && armsTo(TRAVEL.arm, TRAVEL.fork, dt); if (e && f) set("pack");
    }
    else if (ph === "pack") { if (pack(dt)) go("turn", "turn"); }
    else if (ph === "turn") {
      // the pen is opened for him as he comes round, and he waits short of it until it is
      const hold = at("pen") < 1 ? T.road.len - 15.5 : null;
      if (hold != null && T.s > 40 && !T.motor && !T.need) T.need = { kind: "press", which: "pen", to: 1 };
      if (hold != null && T.v < 0.3 && T.s > hold - 0.4) gate("pen", 1, dt);
      if (drive(dt, 6, true, hold) && hold == null) set("shut2");
    }
    else if (ph === "shut2") { if (gate("pen", 0, dt)) { set("order"); T.said = false; } }
    else if (ph === "order") { if (T.t > 1.2 && !T.said) { T.said = true; say(T.man, "Run it."); } if (T.t > 2.4) set("pack2"); }
    else if (ph === "pack2") { if (pack(dt)) { set("search"); if (fit(T.man)) T.need = { kind: "search" }; } }
    else if (ph === "search") {
      // no man, or a man who has been kept on something else too long: control lets it go in the end. Never while they are one short
      if (T.need && (!fit(T.man) || (T.t > 80 && !D.st))) T.need = null;
      if (!T.need && T.t > (fit(T.man) ? 3 : 20) && !knows()) set("gate3");
    }
    else if (ph === "gate3") { if (gate("wall", 1, dt)) go("out", "out"); }
    else if (ph === "out") {
      if (T.z < -128 && at("wall") > 0 && !T.motor && !T.need) T.need = { kind: "press", which: "wall", to: 0 };
      const end = OUTZ - 12, z = T.z + NOSE, last = T.x < 1 && T.z > 300;
      // THE GATE HAS BEEN TOLD: he is stopped short of the posts, and somebody looks
      const hold = last && !T.gone && z < end + 0.5 && told() ? T.s + end - z : null;
      T.past = last && z >= end + 0.5;
      drive(dt, last ? (z > OUTZ - 70 && z < OUTZ + 6 ? 5 : 17) : 11, false, hold);
      if (hold != null && T.v < 0.3 && T.s > hold - 0.4) { T.v = 0; set("held"); return; }
      const p = P();
      if (T.s >= T.road.len - 0.5 || (T.past && !R.on && T.z > OUTZ + 60 && hyp(p.pos.x - T.x, p.pos.z - T.z) > 400)) { if (R.on) getOff(); set("off"); T.v = 0; hide(); }
    }
    else if (ph === "held") heldAtGate(dt);
  }

  /* THE LIFT. The arms take it off the ground, level; past the cab the forks
     roll it over, the lids fall open, and it is shaken out twice. */
  function hook() { M.forks.updateMatrixWorld(true); M.forks.attach(M.bin); M.bc.minZ += 4000; M.bc.maxZ += 4000; if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  function unhook() { M.bc.minZ -= 4000; M.bc.maxZ -= 4000; if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); binHome(); T.has = false; M.fill.visible = !T.tipped; }
  const UP = 1.68, OVER = 0.62;
  function lift(dt) {
    const t = T.t;
    if (t < 0.7) { T.arm = 0.02 * ease(t / 0.7); return; }
    if (!T.tipped) {
      const u = clamp((t - 0.7) / 4.6, 0, 1), was = T.lift; T.lift = u;
      T.arm = 0.02 + (UP - 0.02) * ease(u);
      T.fork = -T.arm * 0.92 * (1 - ease((u - 0.42) / 0.5)) + OVER * ease((u - 0.42) / 0.55);     // carried level until it is over the cab
      if (Math.floor(u * 11) !== Math.floor(was * 11)) grind(0.36, 0.9 + u * 0.2);
      if (u >= 1) { T.tipped = true; T.t = 10; T.fell = 0; snd("metal_hit", T.x, T.z, { y: 5, ref: 16, volume: 0.6, pitch: 0.5 }); }
      return;
    }
    const s = t - 10;                                        // over the hopper: it empties, and he bangs it
    if (s < 2.4) {
      const j = s < 0.5 ? 0 : Math.max(0, Math.sin((s - 0.5) * 6.2)); T.arm = UP - 0.11 * j; T.fork = OVER + 0.10 * j;
      if (s > 0.5 && Math.floor((s - 0.5) / 1.013) !== Math.floor((s - 0.5 - dt) / 1.013)) snd("metal_hit", T.x, T.z, { y: 5, ref: 18, volume: 0.7, pitch: 0.55, gap: 0.2 });
      if (!T.fell) { T.fell = 1; M.fill.visible = false; spill(); }
      return;
    }
    const d = clamp((s - 2.4) / 4.4, 0, 1), k = 1 - ease(d);
    T.arm = UP * k; T.fork = -T.arm * 0.92 * ease(clamp(d * 1.7, 0, 1)) + OVER * (1 - ease(clamp(d * 1.7, 0, 1))) * k;
    if (Math.floor(d * 9) !== Math.floor(clamp((s - dt - 2.4) / 4.4, 0, 1) * 9)) grind(0.26, 0.85);
    if (d >= 1) { T.arm = T.fork = 0; snd("thud", BIN.x, BIN.z, { ref: 12, volume: 0.6 }); unhook(); go("back", "back", true); }
  }
  function lidTick(dt) {
    if (!M) return;
    // hung from the bin: they open when it is far enough over, or when a hand lifts one
    const tip = T.has ? clamp((T.arm + T.fork - 1.35) / 0.8, 0, 1) : 0;
    for (let i = 0; i < 2; i++) {
      const want = Math.max(tip * 2.0, i === (R.side < 0 ? 1 : 0) ? R.lid || 0 : 0), l = M.lids[i], was = l.rotation.x;
      l.rotation.x = toward(was, want, dt * (want > was ? 4.2 : 6.5));
      if (was > 0.12 && l.rotation.x <= 0.001) snd("thud", BIN.x, BIN.z, { y: 1.3, ref: 6, volume: 0.36, gap: 0.2 });
    }
  }
  function spill() {
    let n = 0;
    for (const b of bags) if (!b.on && n < 16) { b.on = true; b.fall = 0.03 + n * 0.07; b.tx = b.x; b.y0 = 6.2; b.py = b.y0; b.vy = 0; b.lx = b.x * 0.75; b.lz = 2.7 + (hash(n, 3, 17) - 0.5) * 0.5; n++; }
    snd("cloth", T.x, T.z, { y: 3, ref: 9, volume: 0.6 });
    if (R.on && R.in === "bin") fallIn();
  }

  // the bags where they lie: settled, falling, shoved by the blade, or pressed down round a man
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _pv = V3(), _sv = V3();
  function drawBags(all, dt) {
    let any = !!all;
    const bz = BLADE0 + (BLADE1 - BLADE0) * T.blade, inside = R.on && R.in === "hopper";
    for (let i = 0; i < NB; i++) {
      const b = bags[i];
      let y = b.y, x = b.x, z = b.z, moved = !!all;
      if (b.fall > 0) {
        b.fall += dt || 0; moved = true;
        if (b.fall > 0.5) { b.vy -= 9.8 * dt; b.py += b.vy * dt; if (b.py <= b.y) { b.py = b.y; b.fall = 0; b.kick = 1; snd("cloth", T.x, T.z, { y: 2, ref: 6, volume: 0.35, gap: 0.09 }); } }
        const k = clamp((b.y0 - b.py) / (b.y0 - b.y), 0, 1); x = b.lx + (b.x - b.lx) * k; z = b.lz + (b.z - b.lz) * k; y = b.fall > 0 ? b.py : b.y;
      } else if (b.on && T.blade > 0 && b.z > bz - b.r * 0.8) { b.z = Math.max(-1.5, bz - b.r * 0.8 - (i % 5) * 0.05); b.y = Math.min(2.7, b.y + 0.35 * (dt || 0)); z = b.z; y = b.y; moved = true; }
      if (inside && b.on) {
        const d = hyp(b.x - R.x, b.z - R.z), w = clamp(1 - d / 0.62, 0, 1); y -= w * 0.42; const jog = R.stir > 0.05 && d < 1.1 ? Math.sin((g.elapsed || 0) * 17 + i) * 0.03 * R.stir * (1.1 - d) : 0; y += jog; if (w > 0 || jog || b._near) moved = true; b._near = w > 0 || !!jog;
      } else if (b._near) { b._near = false; moved = true; }
      if (b.poke > 0) { b.poke = Math.max(0, b.poke - (dt || 0) * 1.6); y -= 0.05 * Math.sin(b.poke * 3.1); moved = true; }
      if (!moved) continue;
      any = true;
      const s = b.on ? b.r : 0;
      _m.compose(_pv.set(x, y, z), _q.setFromEuler(_e.set(Math.sin(b.a) * 0.4, b.b, Math.cos(b.a) * 0.4)), _sv.set(s, s * b.sq, s));
      M.bm.setMatrixAt(i, _m);
    }
    if (any) M.bm.instanceMatrix.needsUpdate = true;
  }

  /* ==========================================================
     4. THE MAN IN THE PEN. dutyStep walks him; this says what for.
     ========================================================== */
  const fit = (gd) => !!(gd && gd.group && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied);
  function say(gd, line, secs) { if (fit(gd) && CBZ.prisonSay) { try { CBZ.prisonSay(gd, line, { force: true, secs: secs || 2 }); } catch (e) {} } }
  const D = { st: "", t: 0, n: 0, jabs: 0, jx: 0, jz: 0, hits: 0, k: 0, hold: 0, lean: 0, rodOn: false, rk: 0, zt: 0, stir: 0, done: [], again: false, hot: false, struck: false };
  TR._D = D;
  // on the steps and the catwalk he is put where he goes: the walker's floor is the yard
  function glide(gd, x, z, sp, dt) {
    const p = gd.group.position, dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), m = Math.min(d, sp * dt);
    if (d > 0.03) { p.x += dx / d * m; p.z += dz / d * m; const w = wrap(Math.atan2(dx, dz) - gd.group.rotation.y); gd.group.rotation.y += clamp(w, -7 * dt, 7 * dt); }
    p.y = walkY(p.x, p.z);
    if (CBZ.moves && CBZ.moves.motor && CBZ.moves.reset) CBZ.moves.reset(CBZ.moves.motor(gd), p);
    if (gd.group.visible && CBZ.animChar) CBZ.animChar(gd.char, d > 0.03 ? sp : 0, dt);
    return d - m < 0.04;
  }
  /* ROUND A PARKED TRUCK, not at it: with it standing between him and where he
     is going he takes the shorter end, clear of the foot of the steps. */
  function walkRound(gd, x, z, sp, dt, stop) {
    const p = gd.group.position, c = M.tc, west = c.minX - 0.8, east = c.maxX + 0.8, foot = STEP_Z + 0.65, lane = CX - 1.4;
    if (T.ph !== "off" && p.y < 0.4 && Math.abs(T.x - 102) < 1.2 && T.z < -99) {
      const W = p.x <= west + 0.3, E = p.x >= east - 0.3, to = x > T.x;
      if (to ? !E : !W) {
        const N = Math.max(c.maxZ + 0.9, foot), S = Math.min(c.minZ - 0.9, -112.6);
        const e = S < -114.9 || Math.abs(p.z - N) + Math.abs(z - N) < Math.abs(p.z - S) + Math.abs(z - S) ? N : S;
        if ((W || E) && Math.abs(p.z - e) > 0.45) CBZ.guardWalkTo(gd, E ? Math.max(east, p.x) : Math.min(lane, p.x), e, sp, dt, 0.1);
        else CBZ.guardWalkTo(gd, to ? east + 0.3 : lane, e, sp, dt, 0.1);
        return;
      }
    }
    // the stair's own rail stands between the foot of it and the yard side
    const rail = CX - 1.0;
    if (p.x < CX + 1.2 && x < CX + 1.2 && (p.x < rail) !== (x < rail) && Math.min(p.z, z) < STEP_Z + 0.35 && !near(gd, lane, foot, 0.4)) { CBZ.guardWalkTo(gd, lane, foot, sp, dt, 0.1); return; }
    CBZ.guardWalkTo(gd, x, z, sp, dt, stop);
  }
  const near = (gd, x, z, r) => hyp(gd.group.position.x - x, gd.group.position.z - z) < r;
  // his rod: it comes off its hooks to his hands and goes back to them, it is never just there
  const HOOK = V3(CX - 0.55, WALK_Y + 0.62, -111.4), HQ = new THREE.Quaternion(), RP = V3(), RQ = new THREE.Quaternion();
  function hangRod(now) { D.rodOn = false; if (now) { D.rk = 0; if (M) { M.rod.position.copy(HOOK); M.rod.quaternion.copy(HQ); } } }
  function rodTick(dt) {
    if (D.rodOn || !(D.rk > 0)) return;
    D.rk = Math.max(0, D.rk - dt / 0.45); const k = ease(D.rk);
    M.rod.position.lerpVectors(HOOK, RP, k); M.rod.quaternion.slerpQuaternions(HQ, RQ, k);
    if (D.rk === 0) snd("metal_hit", HOOK.x, HOOK.z + 2, { y: HOOK.y, ref: 5, volume: 0.22, pitch: 1.4 });
  }
  const _h1 = V3(), _h2 = V3(), _ax = V3(), _nn = V3(), _tip = V3(), _hand = V3();
  /* both fists on the rod: `from` is where the top hand is, `to` where the
     point is. The rod is a real length: what is not in the bags stands behind
     his hands. */
  function holdRod(gd, dt, hx, hy, hz, tx, ty, tz) {
    _tip.set(tx, ty, tz); _ax.set(tx - hx, ty - hy, tz - hz).normalize();
    RP.copy(_tip).addScaledVector(_ax, -ROD - 0.08); RQ.setFromUnitVectors(_nn.set(0, 0, 1), _ax);
    D.rodOn = true; D.rk = Math.min(1, D.rk + dt / 0.45);
    const rk = ease(D.rk); M.rod.position.lerpVectors(HOOK, RP, rk); M.rod.quaternion.slerpQuaternions(HQ, RQ, rk);
    // the hands slide on it, they do not leave him
    _h1.set(hx, hy, hz); _h2.copy(_h1).addScaledVector(_ax, 0.42);
    _nn.set(-Math.sin(gd.group.rotation.y), 0.7, -Math.cos(gd.group.rotation.y)).addScaledVector(_ax, -_nn.dot(_ax)).normalize();
    if (CBZ.verbs && CBZ.verbs.touch) { CBZ.verbs.touch(gd, { key: "rod-r", arm: "r", kind: "handle", point: _h1, normal: _nn, axis: _ax, sustain: true, step: false }); CBZ.verbs.touch(gd, { key: "rod-l", arm: "l", kind: "handle", point: _h2, normal: _nn, axis: _ax, sustain: true, step: false }); }
  }
  // where he puts it next: not where he has been, and where something moved if something did
  function pickJab(gd) {
    if (R.on && R.in === "hopper" && D.stir > 0.55) { D.jx = clamp(R.x + (Math.random() - 0.5) * 0.62, -0.95, 0.95); D.jz = clamp(R.z + (Math.random() - 0.5) * 0.62, 0.82, 3.3); D.stir = 0.2; say(gd, D.k ? "It moved." : "What's that?", 1.4); D.k = 1; return; }
    let best = -1;
    for (let i = 0; i < 9; i++) {
      const x = -0.9 + 1.8 * Math.random(), z = 0.85 + 2.3 * Math.pow(Math.random(), 0.8);
      let d = 3; for (const q of D.done) d = Math.min(d, hyp(q[0] - x, q[1] - z)); if (d > best) { best = d; D.jx = x; D.jz = z; }
    }
  }
  function manStep(gd, dt) {
    const N = T.need, p = gd.group.position;
    if (!N && !D.st) return false;
    if (gd.hunt > 0) { letGo(gd); return false; }
    D.t += dt;
    if (N && N.kind === "press") {
      if (p.y > 0.4) { if (p.z < STEP_Z - 2.9) glide(gd, CX, STEP_Z - 2.95, 1.5, dt) ; else glide(gd, CX, STEP_Z + 0.35, 1.5, dt); return true; }
      if (!near(gd, POST.x - 0.55, POST.z, 0.35) && D.st !== "press") { walkRound(gd, POST.x - 0.55, POST.z, 2.1, dt, 0.25); D.t = 0; return true; }
      if (D.st !== "press") { D.st = "press"; D.t = 0; }
      CBZ.guardStand(gd, dt); CBZ.guardFaceTo(gd, POST.x, POST.z, 0.01, dt);
      if (D.t > 0.35 && CBZ.verbs && CBZ.verbs.touch) CBZ.verbs.touch(gd, { key: "gatebox", arm: "r", kind: "press", point: _h1.set(POST.x - 0.1, 1.30 - (N.which === "pen" ? 0.12 : 0), POST.z + (N.to ? -0.055 : 0.055)), normal: _nn.set(-1, 0, 0), along: _ax.set(0, 1, 0), sustain: true, step: false });
      if (D.t > 0.95) { T.need = null; D.st = ""; motor(N.which, N.to); }
      return true;
    }
    if (N && N.kind === "papers") {
      // to the driver's door, a word up at the window, and a look along the belly of it
      const door = toWorld(HALF + 0.75, 0, 5.3, _pv), dx = door.x, dz = door.z;
      if (D.st !== "door" && D.st !== "belly") { walkRound(gd, dx, dz, 1.9, dt, 0.35); if (near(gd, dx, dz, 0.5) || D.t > 22) { D.st = "door"; D.t = 0; say(gd, ["Morning.", "How many bins?", "Same as always?"][T.ran % 3]); } else return true; return true; }
      if (D.st === "door") { CBZ.guardStand(gd, dt); const c = toWorld(0.6, 0, 5.2, _pv); CBZ.guardFaceTo(gd, c.x, c.z, 0.01, dt); if (D.t > 2.6) { D.st = "belly"; D.t = 0; } return true; }
      const e = toWorld(HALF + 0.85, 0, -1.2, _pv); CBZ.guardWalkTo(gd, e.x, e.z, 1.25, dt, 0.35); if (CBZ.guardLookAt) CBZ.guardLookAt(gd, T.x, T.z);
      if (near(gd, e.x, e.z, 0.5) || D.t > 8) { D.st = ""; T.need = null; }
      return true;
    }
    if (N && N.kind === "search") return searchStep(gd, dt);
    D.st = "";
    return false;
  }
  function searchStep(gd, dt) {
    const p = gd.group.position, ST = CBZ.stash, SPOT = CX + 0.40;
    if (D.st !== "climb" && D.st !== "look" && D.st !== "aim" && D.st !== "jab" && D.st !== "felt" && D.st !== "down") {
      walkRound(gd, CX, STEP_Z + 0.3, 1.9, dt, 0.25);
      if (near(gd, CX, STEP_Z + 0.3, 0.45)) {
        D.st = "climb"; D.t = 0; D.stir = 0; D.k = 0; D.done.length = 0; D.hits = 0; D.n = 0; D.again = false;
        // a careful man tries it more; a prison that is a man short tries it until it is sure
        const th = ST && ST.thoroughness ? ST.thoroughness(gd) : 0.5; D.hot = knows(); D.jabs = D.hot ? 12 : Math.round(2 + th * 5.5); if (gd.bribed > 0) D.jabs = 1;
        D.zt = toWorld(0, 0, 2.7, _pv).z;
        if (D.hot) say(gd, "Nothing goes out. We're one short.", 2.6);
      }
      return true;
    }
    if (R.on && R.in === "hopper") D.stir = Math.max(D.stir - dt * 0.12, 0) + R.noise * dt;       // a bag that moves by itself
    if (D.st === "climb") {
      const foot = p.z > STEP_Z - 2.9;
      if (foot) glide(gd, CX, STEP_Z - 3.05, 1.25, dt); else if (glide(gd, SPOT, D.zt, 1.4, dt)) { D.st = "look"; D.t = 0; }
      if (!foot && !D.rodOn && near(gd, SPOT, D.zt, 1.6)) { D.rodOn = true; snd("metal_hit", CX - 0.55, p.z, { y: 2.6, ref: 5, volume: 0.25, pitch: 1.4 }); }
      if (D.rodOn) carry(gd, dt);
      return true;
    }
    // down again, the rod back on its hooks on the way by
    if (D.st === "down") {
      D.lean = toward(D.lean, 0, dt * 1.6);
      if (D.t < 0.4) { CBZ.guardFaceTo(gd, T.x, D.zt, 0.01, dt); if (gd.group.visible && CBZ.animChar) CBZ.animChar(gd.char, 0, dt); carry(gd, dt); return true; }
      if (D.rodOn) hangRod();
      if (p.z < STEP_Z - 2.92) glide(gd, CX, STEP_Z - 2.85, 1.5, dt);
      else if (glide(gd, CX, STEP_Z + 0.4, 1.4, dt)) { D.st = ""; D.again = false; if (T.need && T.need.kind === "search") T.need = null; }
      return true;
    }
    // at the rail over the hopper, facing it
    p.x = SPOT; p.y = WALK_Y;
    const fx = T.x, fz = D.st === "look" ? D.zt : clamp(toWorld(0, 0, D.jz, _pv).z, D.zt - 1.1, D.zt + 1.1);
    CBZ.guardFaceTo(gd, fx, fz, 0.01, dt); if (gd.group.visible && CBZ.animChar) CBZ.animChar(gd.char, 0, dt);
    const nearK = D.st === "aim" || D.st === "jab" ? clamp((D.jx + 0.2) / 1.1, 0, 1) : 0;        // what lies under his own side of it he has to lean out over
    D.lean = toward(D.lean, D.st === "look" ? 0.42 : D.st === "jab" ? 0.46 + 0.16 * nearK : 0.26 + 0.2 * nearK, dt * 1.6);
    if (D.st === "look") {
      if (!D.rodOn) D.rodOn = true;
      carry(gd, dt);
      if (R.on && R.in === "hopper" && R.z > 2.1 && R.stir > 0.6 && D.t > 0.5) { felt(gd); return true; }          // you moved, under his eyes and his torch
      if (D.t > (D.hot ? 3.4 : 2.2)) { if (R.on && R.in === "hopper" && R.z > 2.0 && R.stir > 0.4) { felt(gd); return true; } D.st = "aim"; D.t = 0; pickJab(gd); }
      return true;
    }
    // the point rests on the bags before he puts his weight on it
    const TT = toWorld(D.jx, 0, clamp(D.jz, 2.05, 3.7), _hand), ex = TT.x, ez = TT.z, tp = toWorld(D.jx, 0, D.jz, _pv), tx = tp.x, tz = tp.z;
    const deep = D.jz < 2.05 ? (2.05 - D.jz) : 0;                                        // back under the roof: it goes in on the slant
    if (D.st === "aim") {
      const u = ease(D.t / 0.7), ty = 2.9 - 1.05 * u + deep * 0.05;
      holdRod(gd, dt, p.x + 0.42 + 0.42 * nearK, WALK_Y + 1.36, p.z + (ez - p.z) * 0.35, ex + (tx - ex) * u * 0.6, ty, ez + (tz - ez) * u * 0.6);
      if (D.t > (D.hot ? 0.9 : 1.25)) { D.st = "jab"; D.t = 0; D.struck = false; snd("cloth", tx, tz, { y: 1.8, ref: 5, volume: 0.4, gap: 0.1 }); }
      return true;
    }
    if (D.st === "jab") {
      const t = D.t, u = t < 0.22 ? ease(t / 0.22) : t < 0.42 ? 1 : 1 - ease((t - 0.42) / 0.45);
      holdRod(gd, dt, p.x + 0.42 + 0.42 * nearK + 0.16 * u, WALK_Y + 1.36 - 0.25 * u, p.z + (ez - p.z) * 0.35, ex + (tx - ex) * (0.6 + 0.4 * u), 1.85 - 0.72 * u, ez + (tz - ez) * (0.6 + 0.4 * u));
      if (!D.struck && t > 0.2) {
        D.struck = true;
        let q = -1, bd = 9; for (let i = 0; i < NB; i++) { const b = bags[i]; if (!b.on) continue; const d = hyp(b.x - D.jx, b.z - D.jz); if (d < bd) { bd = d; q = i; } } if (q >= 0) bags[q].poke = 1;
        if (R.on && R.in === "hopper") {
          const d = hyp(R.x - D.jx, R.z - D.jz);
          if (d < 0.27) { if (CBZ.hurtPlayer) CBZ.hurtPlayer(11, p.x, p.z, { weapon: "shank", cause: "a steel rod", by: gd }); if (CBZ.shake) CBZ.shake(0.5); D.hits = 2; }
          else if (d < 0.44) { D.hits = Math.max(D.hits, 1); if (CBZ.shake) CBZ.shake(0.14); }                         // it slid off something
          else if (CBZ.shake && d < 1.2) CBZ.shake(0.05);
        }
        snd("thud", tx, tz, { y: 1.2, ref: 5, volume: 0.3, gap: 0.1 });
      }
      if (t > 0.95) {
        D.done.push([D.jx, D.jz]); D.n++;
        if (D.hits === 2) { felt(gd); return true; }
        if (D.hits === 1 && !D.again) { D.again = true; D.hits = 0; D.jabs = Math.max(D.jabs, D.n + 2); D.stir = 1; }
        if (D.n >= D.jabs) { D.st = "down"; D.t = 0; if (!D.hot) say(gd, gd.bribed > 0 ? "Go on." : "Clear.", 1.4); }
        else { D.st = "aim"; D.t = 0; pickJab(gd); }
      }
      return true;
    }
    if (D.st === "felt") {
      carry(gd, dt);
      if (D.t > 1.0) { D.st = ""; D.again = false; hangRod(); T.need = null; pullOut(gd); }
      return true;
    }
    return true;
  }
  // at the port arms: the rod slanted across him
  function carry(gd, dt) {
    const p = gd.group.position, y = gd.group.rotation.y, s = Math.sin(y), c = Math.cos(y);
    const hx = p.x + s * 0.3 - c * 0.2, hz = p.z + c * 0.3 + s * 0.2, hy = p.y + 0.98;
    _ax.set(c * 0.55 + s * 0.12, 0.8, -s * 0.55 + c * 0.12).normalize();
    holdRod(gd, dt, hx, hy, hz, hx + _ax.x * (ROD - 0.6), hy + _ax.y * (ROD - 0.6), hz + _ax.z * (ROD - 0.6));
  }
  function felt(gd) { D.st = "felt"; D.t = 0; say(gd, "There's a man in here!", 2.2); }
  const DUTY = { kind: "truck", torch: true, step: manStep };
  // called off it by a chase: what he had already felt under the rod he still drags out
  function letGo(gd) { const f = D.st === "felt"; D.st = ""; D.again = false; hangRod(); if (f) { T.need = null; if (R.on) pullOut(gd); } }
  function manTick(dt) {
    const gd = T.man; if (!gd || !gd.group) return;
    const busy = fit(gd) && (T.need || D.st) && !(gd.hunt > 0);
    if (busy && !gd._duty) { gd._duty = DUTY; gd.investigate = null; }
    if (!busy && gd._duty === DUTY) gd._duty = null;
    if (!busy) { if (D.st && fit(gd)) letGo(gd); D.st = ""; D.lean = 0; if (D.rodOn) hangRod(); }
    // off the steps for whatever reason: he comes down like anybody
    const p = gd.group.position, f = walkY(p.x, p.z);
    if (gd._duty !== DUTY && p.x > CX - 2 && p.x < CX + 3.5 && p.z < -99 && p.z > -113 && p.y > f + 0.02) p.y = Math.max(f, p.y - 5 * dt);
  }
  CBZ.onUpdate(91.46, function () {                          // his back goes with the rod, after the walk is posed and before the hands go on
    if (!(D.lean > 0.01) || !T.man || !fit(T.man)) return;
    const ch = T.man.char; if (ch && ch.body) { ch.body.rotation.x += D.lean; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); if (ch.neck) ch.neck.rotation.x += 0.12; }
  });

  /* ==========================================================
     5. YOU. In the bin, in the hopper, or up with your head over the edge.
     ========================================================== */
  const R = { on: false, told: false, toldT: 0, side: 1, out: false, fy: 0, vy: 0, in: "", t: 0, x: 0, z: 2.9, up: 0, stir: 0, noise: 0, lid: 0, from: null, fp: false, saw: null, sawT: 0, hurt: 0, breath: 0, look: 0, lane: 0 };
  TR.riding = function () { return R.on && R.in === "hopper"; };
  TR.hidden = function () { return R.on; };
  // where the arm at the outer gate should think about it (world/prisonoutside.js)
  const LN = { z0: 0, z1: 0, ok: false };
  TR.lane = function () {
    if (!M || (T.ph !== "out" && T.ph !== "inn" && T.ph !== "held") || Math.abs(T.x) > 6 || Math.abs(T.z - OUTZ) > 34) return null;
    LN.z0 = T.ph === "inn" ? T.z - NOSE : T.z - TAIL; LN.z1 = T.ph === "inn" ? T.z + TAIL : T.z + NOSE;
    LN.ok = T.ph === "inn" || T.gone || T.past || !told();
    return LN;
  };
  function own() {
    const p = P();
    p._doorArc = true; p._doorArcOwner = "truck"; p.vy = 0; p.speed = 0; p.crouch = false; p.prone = false;
    R.fp = !!(CBZ.fpsActive && CBZ.fpsActive()); if (R.fp && CBZ.setFPS) CBZ.setFPS(false);
    if (CBZ.playerArmed && CBZ.playerArmed() && CBZ.playerHolster) { try { CBZ.playerHolster(true); } catch (e) {} }
  }
  const show = (v) => { if (CBZ.playerChar) CBZ.playerChar.group.visible = v; };
  function free(silent) {
    if (!R.on) return;
    const p = P();
    R.on = false; R.in = ""; R.lid = 0; R.saw = null; R.up = 0;
    if (p._doorArcOwner === "truck") { p._doorArc = false; p._doorArcOwner = null; }
    if (CBZ.cineCam) { CBZ.cineCam.active = false; CBZ.cineCam.snap = false; CBZ.cineCam.rigid = null; }
    show(true); if (CBZ.playerChar) { CBZ.playerChar.group.rotation.x = CBZ.playerChar.group.rotation.z = 0; }
    if (R.fp && CBZ.setFPS && !silent) CBZ.setFPS(true);
    R.fp = false; drawBags(true);
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(p); } catch (e) {} }
  }
  function lensTo(x, y, z, lx, ly, lz, snap) {
    const c = CBZ.cineCam || (CBZ.cineCam = { active: false, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, snap: false });
    c.active = true; c.rigid = null; c.x = x; c.y = y; c.z = z; c.lx = lx; c.ly = ly; c.lz = lz; if (snap) c.snap = true;
  }
  // the lens rides in the truck: read when the frame is drawn, so nothing swims against the walls
  const RG = { pos: V3(), look: V3() };
  function rigid() {
    const sh = Math.min(1, T.v / 10), e = g.elapsed || 0, jx = Math.sin(e * 23) * 0.006 * sh, jy = Math.sin(e * 31 + 1) * 0.010 * sh;
    const u = ease(R.up), by = 1.62 + Math.sin(e * 1.7) * 0.012;                                 // on his back in the bags, looking up at the light
    toWorld(R.x * (1 - 0.5 * u) + jx, by + (3.22 - by) * u + jy, R.z + (2.55 - R.z) * u, RG.pos);
    // down: to the open hopper and what is coming from it. up: back over the tail at the prison
    const dn = toWorld(R.x * 0.35 + R.look * 0.3, 2.25 + (R.z < 2 ? 0 : 0.75), R.z < 2.2 ? 3.6 : 3.9, _hand), dx = dn.x, dy = dn.y, dz = dn.z;
    const bk = toWorld(R.look * 9, 3.0, -16, _hand);
    RG.look.set(dx + (bk.x - dx) * u, dy + (bk.y - dy) * u, dz + (bk.z - dz) * u);
    return RG;
  }
  function lensIn() { const c = CBZ.cineCam || (CBZ.cineCam = {}); c.active = true; c.rigid = rigid; }

  // ---- getting in: a hand under the lid, a knee on the rim, over and down
  const _r1 = V3(), _r2 = V3();
  function limb(ch, side, hip, kn, w) { const l = ch.parts && ch.parts[side], k = ch.low && ch.low[side]; if (!l || !k) return; l.rotation.x += (hip - l.rotation.x) * w; k.rotation.x += (kn - k.rotation.x) * w; }
  function binIn() {
    const p = P();
    if (!M || R.on || T.has || !binNear()) return;
    R.on = true; R.in = "climb"; R.t = 0; R.from = { x: p.pos.x, z: p.pos.z, yaw: CBZ.playerChar ? CBZ.playerChar.group.rotation.y : 0 };
    R.side = p.pos.z > BIN.z ? 1 : -1; R.stir = R.noise = 0; R.out = false;
    own(); R.sawT = 0;
    const w = CBZ.guardWatching ? CBZ.guardWatching(p.pos.x, p.pos.y || 0, p.pos.z) : null;
    if (w && !(CBZ.prisonUniform && CBZ.prisonUniform.trusted())) { R.saw = w; R.sawT = 0; }
    /* THE DRIVER HAS A WINDSCREEN. Go over the rim with him coming at the bin
       and he stops where he is and leans on the horn until somebody comes. */
    R.told = false;
    if (T.ph === "lower" || T.ph === "creep" || (T.ph === "yard" && T.s > 38)) {
      R.told = true; R.toldT = 0; T.honk = 0.6; T.blockT = 2;
      if (!R.saw && CBZ.guards) { let bd = 90; for (const gd of CBZ.guards) if (fit(gd) && !gd._duty && !gd.towerPost && !(gd.hunt > 0) && gd !== T.man) { const d = hyp(gd.group.position.x - BIN.x, gd.group.position.z - BIN.z); if (d < bd) { bd = d; R.saw = gd; R.sawT = 0; } } }
      if (CBZ.guardHear) { try { CBZ.guardHear(BIN.x, BIN.z, 45, { type: "horn", player: false }); } catch (e) {} }
    }
  }
  function climb(dt) {
    const p = P(), ch = CBZ.playerChar, s = R.side, t = R.out ? 1.9 - R.t : R.t, f = R.from;
    // 0 .. .45 up to it, lid; .45 .. 1.0 up on straight arms, a knee over; 1.0 .. 1.9 in and down
    const go1 = ease(t / 0.4), rise = ease((t - 0.45) / 0.55), over = ease((t - 0.9) / 0.5), sink = ease((t - 1.25) / 0.6);
    const zs = BIN.z + s * 1.42, x = f.x + (BIN.x - 0.05 - f.x) * go1, z = (f.z + (zs - f.z) * go1) + (BIN.z + s * 0.25 - zs) * over;
    const y = 1.02 * rise + 0.36 * over - 1.24 * sink, yaw = f.yaw + wrap((s > 0 ? Math.PI : 0) - f.yaw) * go1;
    R.lid = 1.75 * ease((t - 0.1) / 0.4) * (1 - ease((t - 1.45) / 0.35));
    p.pos.set(x, Math.max(0, y), z); p.vy = 0;
    if (ch) {
      ch.group.position.set(x, y, z); ch.group.rotation.set(0, yaw, 0);
      if (CBZ.animChar) CBZ.animChar(ch, t < 0.4 ? 1.6 * (1 - go1) : 0, dt);
      const w = ease((t - 0.35) / 0.2) * (1 - ease((t - 1.3) / 0.3)), crouch = ease((t - 1.1) / 0.5);
      if (ch.body) { ch.body.rotation.x += (0.16 + 0.42 * rise * (1 - over) + 0.75 * crouch) * ease((t - 0.2) / 0.3); if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
      if (rise > 0 || over > 0) { limb(ch, "rl", -1.75 * ease((t - 0.6) / 0.35) - 0.2 * crouch, 1.7 * ease((t - 0.6) / 0.35), 1); limb(ch, "ll", -0.1 - 1.7 * ease((t - 1.0) / 0.35), 0.35 * rise + 1.4 * ease((t - 1.0) / 0.35), 1); }
      if (w > 0.01 && CBZ.charArmTo) {
        ch.group.updateMatrixWorld(true);
        const hz = BIN.z + s * 1.0, c = Math.cos(yaw);
        try { CBZ.charArmTo(ch, _r1.set(BIN.x - 0.05 - c * 0.24, 1.36 + 0.75 * (R.lid / 1.75) * (1 - rise), hz - s * 0.1), "r", w); CBZ.charArmTo(ch, _r2.set(BIN.x - 0.05 + c * 0.24, 1.39, hz), "l", w); } catch (e) {}
        if (ch.setHandPose) ch.setHandPose("both", w > 0.4 ? "grip" : "relaxed");
      }
    }
    lensTo(BIN.x + 3.6, 2.15, BIN.z + 4.6, BIN.x, 0.9, BIN.z, R.t <= dt * 1.5);
    const was = t + (R.out ? dt : -dt);
    if ((was - 0.5) * (t - 0.5) <= 0) snd("cloth", x, z, { ref: 3, volume: 0.35 });
    if (!R.out && t >= 1.9) { R.in = "bin"; R.t = 0; show(false); snd("cloth", x, z, { ref: 3, volume: 0.5 }); p.pos.set(BIN.x, 0.12, BIN.z); }
    if (R.out && t <= 0.02) { p.pos.set(f.x, 0, f.z); free(); }
  }
  const binNear = () => { const p = P(); if (!p || (p.pos.y || 0) > 0.6) return null; const dx = Math.max(0, Math.abs(p.pos.x - BIN.x) - 0.9), dz = Math.max(0, Math.abs(p.pos.z - BIN.z) - 1.1), d = hyp(dx, dz); return d < 1.0 ? d * d + 0.05 : 0; };
  function binTick(dt) {
    const p = P();
    // shut in the dark: he sees the road through the crack only as well as you do from here
    if (T.has) {
      M.bin.getWorldPosition(_pv); p.pos.set(_pv.x, Math.max(0.1, _pv.y), _pv.z);
      const s = Math.sin(T.yaw), c = Math.cos(T.yaw);                                      // off the truck's shoulder, wide enough for the top of the swing
      const px = T.x + s * 4.4 + c * 8.8, pz = T.z + c * 4.4 - s * 8.8;
      lensTo(px, 3.0 + T.arm * 0.7, pz, T.x + s * 4.2, 2.1 + T.arm * 1.7, T.z + c * 4.2);
    } else {
      p.pos.set(BIN.x, 0.12, BIN.z);
      lensTo(BIN.x + 4.4, 2.0, BIN.z + 5.4, BIN.x + 0.8, 0.9, BIN.z);
    }
  }
  function fallIn() { R.in = "fall"; R.t = 0; R.fy = 6.1; R.vy = 0; R.x = 0.1; R.z = 2.85; show(true); }
  function fall(dt) {
    const p = P(), ch = CBZ.playerChar; R.t += dt;
    if (R.t > 0.35) { R.vy -= 9.8 * dt; R.fy += R.vy * dt; }
    const w = toWorld(R.x, Math.max(1.5, R.fy), R.z, _pv); p.pos.copy(w);
    if (ch) { ch.group.position.copy(w); ch.group.rotation.set(-0.4 - R.t * 2.2, T.yaw + 0.5, 0.3); if (CBZ.animChar) CBZ.animChar(ch, 0, dt); limb(ch, "ll", -1.2, 1.1, 1); limb(ch, "rl", -0.6, 1.5, 1); }
    const s = Math.sin(T.yaw), c = Math.cos(T.yaw);
    lensTo(T.x + s * 4.4 + c * 8.8, 4.2, T.z + c * 4.4 - s * 8.8, T.x + s * 3.4, 4.0, T.z + c * 3.4);
    if (R.fy <= 1.5) {
      if (ch) ch.group.rotation.set(0, 0, 0);
      R.in = "hopper"; R.t = 0; R.up = 0; R.stir = R.noise = 0; show(false);
      snd("thud", T.x, T.z, { y: 1.5, ref: 5, volume: 0.6 }); if (CBZ.shake) CBZ.shake(0.45);
      if (CBZ.hurtPlayer) CBZ.hurtPlayer(5, p.pos.x, p.pos.z, { weapon: "fist", cause: "a fall" });
      for (const b of bags) if (b.on && hyp(b.x - R.x, b.z - R.z) < 0.8) b.poke = 1;
    }
  }
  function hopper(dt) {
    const p = P(), k = CBZ.keys || {}, bz = BLADE0 + (BLADE1 - BLADE0) * T.blade;
    R.t += dt;
    const road1 = T.ph === "out" && (T.z < -130 || T.x > 112 || T.z > 0), wantUp = road1 && T.v > 1.5 && !T.who;
    R.up = toward(R.up, wantUp ? 1 : 0, dt / 1.6);
    let mx = (k.a ? 1 : 0) - (k.d ? 1 : 0), mz = (k.w ? 1 : 0) - (k.s ? 1 : 0);
    if (R.up > 0.05) { R.look = toward(R.look, clamp(-mx, -1, 1), dt * 1.4); mx = mz = 0; } else R.look = toward(R.look, 0, dt);
    const l = hyp(mx, mz), sp = 0.46;
    if (l > 0) { R.x = clamp(R.x + mx / l * sp * dt, -0.92, 0.92); R.z = clamp(R.z + mz / l * sp * dt, 0.8, 3.35); R.breath += dt; if (Math.floor(R.breath / 0.55) !== Math.floor((R.breath - dt) / 0.55)) snd("cloth", p.pos.x, p.pos.z, { y: 1.5, ref: 2.4, volume: 0.35, gap: 0.2 }); }
    R.noise = l > 0 ? 0.85 : 0; R.stir = toward(R.stir, l > 0 ? 1 : 0, dt * 3);
    // the blade: it does not know you are there
    if (T.blade > 0.02 && T.t < 7.4 && R.z > bz - 0.34) {
      R.z = Math.max(0.8, bz - 0.34); R.hurt += dt;
      if (CBZ.shake) CBZ.shake(0.12);
      if (R.hurt > 0.5) { R.hurt = 0; if (CBZ.hurtPlayer) CBZ.hurtPlayer(6, p.pos.x + 1, p.pos.z, { weapon: "fist", cause: "the packer" }); snd("punch", p.pos.x, p.pos.z, { y: 1.5, ref: 3, volume: 0.4, gap: 0.2 }); }
    } else R.hurt = Math.max(0, R.hurt - dt);
    toWorld(R.x, 1.35 + 0.9 * R.up, R.z, _pv); p.pos.copy(_pv); p.speed = 0; p.vy = 0;
    lensIn();
  }
  /* OUT OF IT, over a lip, three ways. Down the rungs with your face to the
     steel when it stands; off the lip and into the road when it does not;
     and by the collar. The first part of each rides with the truck. */
  const LV = { mode: "", side: 1, bin: false, land: 0, y: 0, along: 2.56, sx: 0, sy: 0, sz: 0, vx: 0, vy: 0, vz: 0, air: false, roll: 0, by: null, v: 0 };
  // `out` metres from the middle line to that side, `y` up, `along` its length
  function lip(out, y, along, o) { return LV.bin ? o.set(BIN.x - 0.05 + (along || 0), y, BIN.z + LV.side * out) : toWorld(LV.side * out, y, along, o); }
  const sideYaw = (inward) => { const k = inward ? -1 : 1; return LV.bin ? Math.atan2(0, LV.side * k) : Math.atan2(LV.side * k * Math.cos(T.yaw), -LV.side * k * Math.sin(T.yaw)); };
  function leave(mode, side, by) {
    LV.mode = mode; LV.side = side; LV.bin = R.in === "bin" || R.in === "climb"; LV.by = by || null; LV.air = false; LV.roll = 0; LV.v = T.v; LV.y = 0; LV.along = LV.bin ? 0 : 2.56;
    LV.land = LV.bin ? 1.75 : HALF + 0.42;
    // out of the hopper in the pen it is the catwalk he lands you on, at the officer's feet
    if (mode === "hauled" && !LV.bin) { const q = toWorld(side * 2.05, 0, 1.7, _pv); if (Math.abs(q.x - CX - 0.4) < 0.5 && q.z < STEP_Z - 3 && q.z > -111.4) { LV.land = 2.05; LV.y = WALK_Y; } LV.along = 1.7; }
    R.in = "leave"; R.t = 0; R.lid = LV.bin ? 1.75 : 0; show(true);
    snd("cloth", P().pos.x, P().pos.z, { ref: 4, volume: 0.5 });
  }
  function leaveTick(dt) {
    const p = P(), ch = CBZ.playerChar, M0 = LV.mode, B = LV.bin, t = (R.t += dt), haul = M0 === "hauled";
    const rim = B ? 1.38 : RIM, floor = B ? 0.12 : 1.35, half = B ? 1.0 : 1.2, from = B ? 0.25 : Math.min(0.8, Math.abs(R.x)), t1 = haul ? 0.34 : 0.55, t2 = haul ? 0.36 : M0 === "jump" ? 0.32 : 0.5;
    const a = ease(t / t1), b = ease((t - t1 * 0.9) / t2), stand = rim - 0.95;
    let y, yaw, done = false, c = 0;
    if (!LV.air) {
      const out = from + (half - 0.32 - from) * a + (LV.y ? LV.land - half + 0.32 : 0.70) * b, along = B ? 0 : R.z + (LV.along - R.z) * a;
      y = floor + (stand - floor) * a + (M0 === "jump" ? 0.95 * b : 0.9 * Math.sin(Math.PI * b) + (LV.y ? (LV.y - stand) * b : 0));
      yaw = M0 === "climb" ? sideYaw(false) + Math.PI * ease((t - t1) / (t2 * 0.9)) : sideYaw(false);
      if (M0 === "climb") { c = clamp((t - t1 - t2) / 1.15, 0, 1); if (b >= 1) y = stand * (1 - c); done = c >= 1; }
      lip(out, y, along, _pv); p.pos.copy(_pv);
      if (M0 !== "climb" && b >= 1) {
        // let go of: the road is where it is, and it is going by
        LV.air = true; const s = LV.side, k = haul ? 0 : LV.v * 0.72, o = haul ? (LV.land - half - 0.38) / 0.42 : 2.1, c0 = Math.cos(T.yaw), s0 = Math.sin(T.yaw);
        LV.vx = B ? 0 : s * c0 * o + s0 * k; LV.vz = B ? s * o : -s * s0 * o + c0 * k; LV.vy = haul ? 0 : 1.2; LV.sy = p.pos.y;
        if (!haul) snd("cloth", p.pos.x, p.pos.z, { ref: 4, volume: 0.4 });
      }
    } else if (!LV.roll) {
      LV.vy -= 9.8 * dt; LV.sy += LV.vy * dt; p.pos.x += LV.vx * dt; p.pos.z += LV.vz * dt; p.pos.y = LV.sy; yaw = haul ? sideYaw(false) : Math.atan2(LV.vx, LV.vz);
      if (LV.sy <= LV.y) {
        p.pos.y = LV.sy = LV.y; LV.roll = 1e-4;
        snd(haul ? "thud" : "land", p.pos.x, p.pos.z, { ref: 7, volume: 0.65 }); if (CBZ.shake) CBZ.shake(haul ? 0.3 : 0.2 + Math.min(0.4, LV.v * 0.03));
        if (!haul && LV.v > 3.5 && CBZ.hurtPlayer) CBZ.hurtPlayer(Math.round((LV.v - 3) * 2.2), p.pos.x - LV.vx, p.pos.z - LV.vz, { weapon: "fist", cause: "a fall from a truck" });
      }
    } else {
      // what is left of the speed goes into the ground, over a shoulder
      const D0 = haul ? 0.4 : 0.35 + Math.min(0.55, LV.v * 0.05); LV.roll += dt; const k = Math.max(0, 1 - LV.roll / D0);
      if (!haul) { p.pos.x += LV.vx * k * dt * 0.8; p.pos.z += LV.vz * k * dt * 0.8; }
      yaw = haul ? sideYaw(false) : Math.atan2(LV.vx, LV.vz); done = LV.roll >= D0; c = 1 - k;
    }
    p.vy = 0; p.speed = 0;
    if (ch) {
      const G = ch.group, roll = LV.roll && !haul && LV.v > 3.5 ? ease(c) : 0;
      G.position.copy(p.pos); G.rotation.set(0, yaw, 0);
      if (CBZ.animChar) CBZ.animChar(ch, 0, dt);
      // over the shoulder: he turns about his middle, not his soles
      if (roll > 0 && roll < 1) { const w = roll * Math.PI * 2, h = 0.42; G.rotation.x = w; const up = h - Math.cos(w) * h, back = -Math.sin(w) * h; G.position.y += up; G.position.x += Math.sin(yaw) * back; G.position.z += Math.cos(yaw) * back; }
      const tuck = LV.air ? (LV.roll ? 1 - c * 0.75 : 0.7) : 0, over = b > 0 && b < 1 ? Math.sin(Math.PI * b) : 0, climbing = M0 === "climb" && b >= 1;
      if (ch.body) { ch.body.rotation.x += climbing ? 0.08 : 0.28 * a * (1 - b) + 0.5 * over + 0.7 * tuck; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
      if (climbing) { const w = c * 4.6 * Math.PI, u = Math.max(0, Math.sin(w)), d = Math.max(0, -Math.sin(w)); limb(ch, "rl", -1.0 * u - 0.1, 1.25 * u + 0.15, 1); limb(ch, "ll", -1.0 * d - 0.1, 1.25 * d + 0.15, 1); if (Math.floor(c * 4.6) !== Math.floor((c - dt / 1.15) * 4.6)) snd("metal_hit", p.pos.x, p.pos.z, { y: p.pos.y, ref: 3.5, volume: 0.2, pitch: 1.1 }); }
      else { limb(ch, "rl", -1.7 * over - 1.3 * tuck, 1.6 * over + 1.7 * tuck, Math.max(over, tuck)); limb(ch, "ll", -1.1 * Math.max(0, Math.sin(Math.PI * clamp((t - t1) / t2, 0, 1))) - 1.1 * tuck, 1.2 * over + 1.6 * tuck, Math.max(over, tuck)); }
      const hold = LV.air ? 0 : climbing ? 1 - ease((c - 0.86) / 0.14) : ease((t - 0.12) / 0.2);
      if (hold > 0.01 && CBZ.charArmTo && !haul) {
        G.updateMatrixWorld(true);
        const yl = climbing ? gripAt(p.pos.y + 1.15 - 0.25) : rim, yr = climbing ? gripAt(p.pos.y + 0.75) : rim, ox = climbing ? 1.38 : half, al = B ? 0 : LV.along, f = climbing ? -LV.side : LV.side;
        // (facing out, his left is one way along it; facing in, the other)
        try { CBZ.charArmTo(ch, lip(ox, yl, al - f * 0.2, _r1), "l", hold); CBZ.charArmTo(ch, lip(ox, yr, al + f * 0.2, _r2), "r", hold); } catch (e) {}
        if (ch.setHandPose) ch.setHandPose("both", "grip");
      } else if (ch.setHandPose) ch.setHandPose("both", "relaxed");
    }
    // his fist in your collar until you are over it
    const gd = LV.by;
    if (haul && !LV.air && fit(gd) && CBZ.verbs && CBZ.verbs.touch && near(gd, p.pos.x, p.pos.z, 1.35)) CBZ.verbs.touch(gd, { key: "haul", arm: "r", kind: "handle", point: _h1.set(p.pos.x, p.pos.y + 1.35, p.pos.z), normal: _nn.set(gd.group.position.x - p.pos.x, 0.4, gd.group.position.z - p.pos.z).normalize(), axis: _ax.set(0, 1, 0), sustain: true, step: false });
    const ey = sideYaw(false), wide = B ? 3.4 : 4.6; lensTo(p.pos.x + Math.sin(ey) * wide - Math.cos(ey) * 2.4, p.pos.y * 0.5 + 1.9, p.pos.z + Math.cos(ey) * wide + Math.sin(ey) * 2.4, p.pos.x, p.pos.y * 0.8 + 0.9, p.pos.z, t <= dt * 1.5);
    if (!done) return;
    p.pos.y = LV.y + 0.02;
    if (ch) { ch.group.rotation.set(0, yaw, 0); ch.group.position.copy(p.pos); }
    free();
    if (haul) { p.stun = Math.max(p.stun || 0, 0.9); caught(LV.by); } else if (LV.v > 3.5) p.stun = Math.max(p.stun || 0, 0.35); else p.crouch = true;
  }
  function getOff() {
    if (!R.on) return;
    if (R.in === "bin" && !T.has) { R.in = "climb"; R.out = true; R.t = 0; R.from = { x: BIN.x + 0.1, z: BIN.z + R.side * 1.75, yaw: R.side > 0 ? 0 : Math.PI }; show(true); return; }
    if (R.in !== "hopper" || T.blade > 0.05) return;
    leave(T.v > 1.2 ? "jump" : "climb", safeSide());
  }
  // the side with no wall, no post and no officer standing at it
  function safeSide() {
    const w = CBZ.guardWatching; let best = 1, bs = -9;
    for (const s of [-1, 1]) { const q = toWorld(s * (HALF + 0.75), 0, 1.6, _pv); let v = s * 0.1; const gd = w ? w(q.x, 0, q.z) : null; if (gd) v -= 2; if (q.x > CX - 1 && q.x < CX + 1 && q.z < -99.5 && q.z > -112) v -= 4; if (v > bs) { bs = v; best = s; } }
    return best;
  }
  // hauled out of it, by a man who has you
  function pullOut(gd) {
    if (!R.on || R.in === "leave") return;
    const p = P().pos, x = p.x, z = p.z;
    let side = R.side || 1;
    if (R.in !== "bin" && R.in !== "climb") { toTruck(gd && gd.group ? gd.group.position.x : x, gd && gd.group ? gd.group.position.z : z, _a); side = _a.x < 0 ? -1 : 1; }
    leave("hauled", side, gd);
  }
  // and then you are on the ground in front of him, and everybody has heard
  function caught(gd) {
    const p = P().pos;
    if (CBZ.reportCrime) { try { CBZ.reportCrime(70, { type: "escape" }); } catch (e) {} }
    if (CBZ.addHeat) CBZ.addHeat(45);
    if (fit(gd)) { gd.hunt = Math.max(gd.hunt || 0, 14); gd.alert = 1; gd.seesPlayer = true; }
    if (CBZ.guardHear) { try { CBZ.guardHear(p.x, p.z, 40, { type: "alarm", player: true }); } catch (e) {} }
  }
  // the officer who watched you get in
  function sawTick(dt) {
    if (R.told && (R.toldT += dt) > 25 && !R.saw) R.told = false;             // nobody came: he shrugs and gets on with it
    const w = R.saw; if (!w || !R.on || (R.in !== "bin" && R.in !== "climb") || T.has) { R.saw = null; return; }
    if (!fit(w)) { R.saw = null; return; }
    R.sawT += dt;
    if (!(w.hunt > 0) && !w._duty) w.investigate = { x: BIN.x + 0.2, z: BIN.z + R.side * 1.7, t: 6, scan: 0, type: "bin", npts: 1, player: true };
    if (near(w, BIN.x, BIN.z, 2.5) && R.in === "bin") { say(w, "Out of there.", 2); pullOut(w); }
    else if (R.sawT > 55) R.saw = null;
  }
  /* STOPPED AT THE POSTS. One of the two on the outer gate comes down the side
     of it, climbs the rungs to the lip and looks in with his torch. All he
     can see is what lies under the open top: a man well back under the roof,
     and still, is a heap of bags. */
  const H = { gd: null, st: "", t: 0, side: 1, y: 0, saw: 0 };
  function heldAtGate(dt) {
    if (T.gone) { if (T.t > 2) set("out"); return; }
    if (!told()) { T.gone = true; T.t = 0; return; }
    if (H.gd && fit(H.gd) && !(H.gd.hunt > 0)) return;
    H.gd = null;
    let bd = 60;
    for (const gd of CBZ.guards || []) {
      if (!fit(gd) || gd.post !== "outergate" || gd._duty || gd.hunt > 0) continue;
      const d = hyp(gd.group.position.x - T.x, gd.group.position.z - T.z - 3); if (d < bd) { bd = d; H.gd = gd; }
    }
    if (H.gd) { toTruck(H.gd.group.position.x, H.gd.group.position.z, _a); H.side = _a.x < 0 ? -1 : 1; H.st = "walk"; H.t = 0; H.y = 0; H.gd._duty = HDUTY; H.gd.investigate = null; say(H.gd, "Hold it there. Engine off.", 2.2); }
    else if ((T.wait += dt) > 60) { T.gone = true; T.t = 0; }                 // nobody left standing to look
  }
  const gripAt = (y) => { for (let i = 0; i < GRIPS.length; i++) if (GRIPS[i] > y) return GRIPS[i]; return RIM; };
  function heldStep(gd, dt) {
    if (H.gd !== gd || T.ph !== "held") { if (gd.group.position.y > 0.05) H.gd = gd; return false; }
    const p = gd.group.position, foot = toWorld(H.side * (HALF + 0.62), 0, 2.56, _pv), fx = foot.x, fz = foot.z;
    H.t += dt;
    if (H.st === "walk") {
      CBZ.guardWalkTo(gd, fx, fz, 2.4, dt, 0.2);
      if (near(gd, fx, fz, 0.42) || (H.t > 14 && near(gd, fx, fz, 2.2))) { H.st = "up"; H.t = 0; H.sx = p.x; H.sz = p.z; }
      return true;
    }
    // on the rungs: a hand over a hand, a boot under a boot
    const up = H.st === "up" ? ease(H.t / 2.0) : H.st === "down" ? 1 - ease(H.t / 1.5) : 1, on = toWorld(H.side * (HALF + 0.36), 0, 2.56, _pv), k = Math.min(1, H.st === "up" ? H.t / 0.4 : 1);
    p.x = H.sx + (on.x - H.sx) * k; p.z = H.sz + (on.z - H.sz) * k; H.y = RUNGS[2] * up; p.y = H.y;
    const want = Math.atan2(-H.side * Math.cos(T.yaw), H.side * Math.sin(T.yaw));               // his face to the steel
    gd.group.rotation.y += wrap(want - gd.group.rotation.y) * (1 - Math.exp(-9 * dt));
    if (gd.group.visible && CBZ.animChar) CBZ.animChar(gd.char, 0, dt);
    const ch = gd.char, c = (H.y / 0.42) * Math.PI, moving = H.st === "up" || H.st === "down";
    if (ch && ch.parts) { const a = moving ? Math.max(0, Math.sin(c)) : 0.35, b = moving ? Math.max(0, -Math.sin(c)) : 0; limb(ch, "rl", -1.15 * a, 1.35 * a, k); limb(ch, "ll", -1.15 * b, 1.35 * b, k); }
    if (CBZ.verbs && CBZ.verbs.touch) {
      _nn.set(H.side * Math.cos(T.yaw), 0, -H.side * Math.sin(T.yaw)); _ax.set(Math.sin(T.yaw), 0, Math.cos(T.yaw));
      CBZ.verbs.touch(gd, { key: "rung-l", arm: "l", kind: "handle", point: toWorld(H.side * 1.37, gripAt(H.y + 1.15), 2.56 - H.side * 0.15, _h1), normal: _nn, axis: _ax, sustain: true, step: false });
      if (moving) CBZ.verbs.touch(gd, { key: "rung-r", arm: "r", kind: "handle", point: toWorld(H.side * 1.37, gripAt(H.y + 0.85), 2.56 + H.side * 0.15, _h2), normal: _nn, axis: _ax, sustain: true, step: false });
    }
    if (moving && Math.floor(H.y / 0.42) !== Math.floor((H.was || 0) / 0.42)) snd("metal_hit", p.x, p.z, { y: H.y, ref: 5, volume: 0.24, pitch: 1.1 });
    H.was = H.y;
    if (H.st === "up" && H.t > 2.0) { H.st = "look"; H.t = 0; H.saw = 0; }
    else if (H.st === "look") {
      if (CBZ.guardLookAt) { const q = toWorld(Math.sin(H.t * 1.6) * 0.7, 1.4, 2.3 + Math.cos(H.t * 1.1) * 1.0, _hand); CBZ.guardLookAt(gd, q.x, q.z); }
      const sees = R.on && R.in === "hopper" && (R.up > 0.35 || R.stir > 0.3 || R.z > 1.95);
      H.saw = sees ? H.saw + dt : Math.max(0, H.saw - dt * 0.5);
      if (H.saw > 0.55) { H.st = "found"; H.t = 0; say(gd, "There's a man in here!", 2.2); }
      else if (H.t > 4.2) { H.st = "down"; H.t = 0; }
    }
    else if (H.st === "found" && H.t > 0.9) { T.gone = true; T.t = 0; if (R.on) pullOut(gd); return false; }          // (he drops off it after you: heldTick)
    else if (H.st === "down" && H.t > 1.5) { p.y = 0; H.st = ""; H.gd = null; T.gone = true; T.t = 0; gd._duty = null; say(gd, "Just trash. Go on.", 2); return false; }
    return true;
  }
  const HDUTY = { kind: "truckgate", torch: true, step: heldStep };
  // taken off the side of it by something else: he drops, he does not hang there
  function heldTick(dt) {
    const gd = H.gd; if (!gd) return;
    if (gd._duty === HDUTY && T.ph === "held" && !(H.st === "found" && T.gone) && fit(gd) && !(gd.hunt > 0)) return;
    if (gd._duty === HDUTY) gd._duty = null;
    const p = gd.group && gd.group.position; if (!p || !(p.y > 0.02) || gd.dead) { if (p && !gd.dead) p.y = Math.min(p.y, 0.02); H.gd = null; H.st = ""; return; }
    p.y = Math.max(0, p.y - 4 * dt);
  }

  CBZ.prisonBinGo = binIn; CBZ.prisonTruckOff = getOff;
  function prompts() {
    if (!CBZ.prisonPrompt || g.role === "cop") return;
    const p = P();
    if (R.on) {
      if (R.in === "bin" && !T.has || R.in === "hopper" && T.ph !== "lift" && T.blade < 0.05 && D.st !== "felt" && H.st !== "found") {
        const j = R.in === "hopper" && T.v > 3.5; let a;
        if (R.in === "bin") a = { x: BIN.x, y: 1.75, z: BIN.z }; else { const u = R.up > 0.5; toWorld(R.x * 0.4, u ? 2.9 : 2.75, u ? -1.2 : 3.4, _pv); a = { x: _pv.x, y: _pv.y, z: _pv.z }; }
        CBZ.prisonPrompt("truck-off", "@prisonTruckOff", j ? "Jump off" : "Climb out", { at: a, d2: 0.2, key: "e", bind: true, noReach: true });
      }
      return;
    }
    if (T.has || CBZ.crawling || p.driving || p._doorArc || (CBZ.prisonWork && CBZ.prisonWork.busy())) return;
    const d = binNear();
    if (d) CBZ.prisonPrompt("bin-in", "@prisonBinGo", "Get in", { at: { x: BIN.x, y: 1.6, z: BIN.z }, d2: d, key: "e", bind: true });
  }
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "bin-in", act: "@prisonBinGo", was: "(none: a painted dumpster)", now: "Get in, over the bin" },
    { id: "truck-off", act: "@prisonTruckOff", was: "(none)", now: "Climb out / Jump off, in the bin or the truck" }
  );

  /* ==========================================================
     6. THE FRAME
     ========================================================== */
  function reset() {
    free(true);
    if (T.has) unhook();
    T.ph = "off"; T.t = T.s = T.v = T.wait = T.blade = T.steer = 0; T.arm = TRAVEL.arm; T.fork = TRAVEL.fork; T.hour = -1; T.need = T.motor = T.who = T.road = null; T.has = T.tipped = T.gone = T.said = false;
    D.st = ""; D.lean = 0; if (T.man && T.man._duty === DUTY) T.man._duty = null;
    H.gd = null; H.st = ""; R.told = false;
    if (M) { hangRod(true); hide(); binHome(); seedBags(); drawBags(true); if (CBZ.prisonVehicleGates) { CBZ.prisonVehicleGates.set("wall", 0); CBZ.prisonVehicleGates.set("pen", 0); } }
  }
  TR.reset = reset;
  // the next trip starts with what this one took away gone
  function emptied() { for (let i = 30; i < NB; i++) { bags[i].on = false; } for (const b of bags) { b.fall = b.poke = 0; } T.tipped = T.gone = false; M.fill.visible = true; }
  let poll = null;
  CBZ.onUpdate(19.94, function (dt) {
    if (!M || !mode()) { if (R.on) free(true); return; }
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    if (g.state !== "playing") return;
    dt = Math.min(0.1, dt || 0);
    const p = P();
    dayTick();
    if (T.ph !== "off") {
      run(dt);
      if (T.ph !== "off") {
        place(dt);
        const eye = CBZ.camera ? hyp(CBZ.camera.position.x - T.x, CBZ.camera.position.z - T.z) : 0;
        M.G.visible = eye < Math.max(420, CBZ.sight ? CBZ.sight().reach : 0);
        const work = T.ph !== "inn" && T.ph !== "out" || T.v < 6; M.beacon.material.emissiveIntensity = work && ((g.elapsed || 0) * 1.6) % 1 < 0.45 ? 1.4 : 0;
        drawBags(false, dt);
      }
      if (T.ph === "off") { seedBags(); emptied(); drawBags(true); }
    }
    lidTick(dt); motorTick(dt); manTick(dt); rodTick(dt); heldTick(dt);
    if (R.on) {
      if (p.dead || p.ko > 0 || (CBZ.playerDowned && CBZ.playerDowned())) { const u = R.in; if (u === "leave") p.pos.y = LV.y + 0.02; else if (u === "hopper" || u === "fall") { const w = toWorld(-HALF - 0.8, 0, 1.6, _pv); p.pos.set(w.x, 0.02, w.z); } else p.pos.set(BIN.x, 0.02, BIN.z + 1.8); free(true); }
      else {
        if (R.in === "climb") { R.t += dt; climb(dt); }
        else if (R.in === "bin") binTick(dt);
        else if (R.in === "fall") fall(dt);
        else if (R.in === "hopper") hopper(dt);
        else if (R.in === "leave") leaveTick(dt);
        if (R.on && R.in !== "climb" && R.in !== "leave") { p.vy = 0; p.speed = 0; if (R.in !== "fall" && CBZ.playerChar) CBZ.playerChar.group.position.copy(p.pos); }
        sawTick(dt);
      }
    }
    prompts();
  });
  CBZ.onAlways(40.6, function () { if (R.on && (!mode() || (g.state !== "playing" && g.state !== "paused"))) free(true); });
  // its engine is heard with the other cars' (systems/carsound.js)
  const VOICE = { pos: { x: 0, z: 0 }, vx: 0, vz: 0, v: 0, heading: 0, idle: true, dead: true, model: { name: "refuse truck" } };
  (CBZ.moreCars || (CBZ.moreCars = [])).push(VOICE);
  CBZ.onUpdate(19.95, function () { const on = M && mode() && T.ph !== "off"; VOICE.dead = !on; if (!on) return; VOICE.pos.x = T.x; VOICE.pos.z = T.z; const v = T.rev ? -T.v : T.v; VOICE.vx = Math.sin(T.yaw) * v; VOICE.vz = Math.cos(T.yaw) * v; VOICE.v = v; VOICE.heading = T.yaw; });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { free(true); M = null; T.man = H.gd = null; T.ph = "off"; T.need = T.motor = T.road = null; T.has = T.tipped = false; D.st = ""; D.rodOn = false; });

  TR.audit = function () {
    return { built: !!M, ph: T.ph, t: +T.t.toFixed(1), s: +T.s.toFixed(1), x: +T.x.toFixed(1), z: +T.z.toFixed(1), v: +T.v.toFixed(1), arm: +T.arm.toFixed(2), fork: +T.fork.toFixed(2), blade: +T.blade.toFixed(2),
      need: T.need && T.need.kind + (T.need.which || ""), gates: CBZ.prisonVehicleGates && { wall: +at("wall").toFixed(2), pen: +at("pen").toFixed(2) }, who: !!T.who,
      man: D.st, jabs: D.n + "/" + D.jabs, you: R.on ? { in: R.in, x: +R.x.toFixed(2), z: +R.z.toFixed(2), up: +R.up.toFixed(2) } : null, next: LEAVE };
  };
  // (the maker's way in: start a run now, or stand it at a phase)
  TR._start = function () { if (!M) return false; T.hour = LEAVE[0] - 0.01; T.ph = "off"; M.G.visible = true; T.arm = TRAVEL.arm; T.fork = TRAVEL.fork; T.ran = 0; T.gone = T.past = T.has = T.tipped = false; T.yaw = Math.PI; go("inn", "inn"); T.v = 16; return true; };
  TR._go = go; TR._set = set; TR._R = R; TR._ROAD = ROAD; TR._road = road; TR._bags = bags; TR._place = place;
  if (CBZ.definePrison) CBZ.definePrison("systems/prisontruck.js", build);
})();

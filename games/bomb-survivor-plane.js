/* ============================================================
   games/bomb-survivor-plane.js — THE HEAVY, THE NIGHT FIGHTER, THE CREW.

   A four-engine night bomber built as one: a lofted hull with a glazed nose,
   a greenhouse over the pilots and a bay with doors that open on a real rack
   of bombs; tapered wings with dihedral; four nacelles whose propellers turn,
   windmill and feather; twin fins; gun turrets that train; main legs that
   swing down out of the inboard nacelles. Every heavy in the sky on both
   nights is this one, so its hull is one merged buffer shared by all of them.

   Frame: nose -Z, up +Y, starboard +X. The origin is the hull's middle at the
   wing; GEAR metres below it are the tyres.

     BombPlane(G) -> {
       GEAR, ENGINES [{x,y,z}], RACK (bombs carried), BAY (where they hang),
       heavy({crew}) -> plane, fighter() -> plane,
     }
     plane: group, update(dt), rpm[4] 0..1, feather[4] 0..1, doors 0..1,
            gear [left,right] 0..1, rack (bombs left), lit 0..1 (a searchlight
            on it), char 0..1, turret {top,tail} {yaw,pitch}, hole(local, r),
            crew {pilot,engineer,aimer,top,tail}, deck(on), at(local, out)
   ============================================================ */
(function () {
  "use strict";
  window.BombPlane = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp;
    const BGU = THREE.BufferGeometryUtils;
    const GEAR = 3.4;
    const ENGINES = [{ x: -8.7, y: 0.42, z: -4.3 }, { x: -4.4, y: 0.06, z: -5.1 }, { x: 4.4, y: 0.06, z: -5.1 }, { x: 8.7, y: 0.42, z: -4.3 }];
    const RACK = 18;
    const BAY = { x0: -0.72, x1: 0.72, z0: -3.1, z1: 2.4, y: -1.05 };

    // ------------------------------------------------------------ geometry
    function spow(v, p) { return v < 0 ? -Math.pow(-v, p) : Math.pow(v, p); }
    // rings: [[x,y,z],...] of equal length; skip(ax,ay,az) drops a face by its middle
    function loft(rings, closed, skip) {
      const n = rings[0].length, P = [], I = [];
      for (const r of rings) for (const p of r) P.push(p[0], p[1], p[2]);
      const m = closed ? n : n - 1;
      for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < m; j++) {
        const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n;
        if (skip) {
          const x = (P[a * 3] + P[b * 3] + P[c * 3] + P[d * 3]) / 4, y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1] + P[d * 3 + 1]) / 4, z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2] + P[d * 3 + 2]) / 4;
          if (skip(x, y, z)) continue;
        }
        I.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setIndex(I); g.computeVertexNormals();
      return g;
    }
    function ring(z, w, top, bot, seg, p) {
      const out = [], yc = (top + bot) / 2, h = (top - bot) / 2;
      for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; out.push([w * spow(Math.cos(a), p || 0.8), yc + h * spow(Math.sin(a), p || 0.8), z]); }
      return out;
    }
    // an aerofoil at a span station: chord from leading edge le, thickness t
    const FOIL = [[1, 0], [0.75, 0.32], [0.5, 0.62], [0.28, 0.72], [0.1, 0.5], [0.02, 0.2], [0, 0], [0.02, -0.14], [0.1, -0.28], [0.28, -0.38], [0.5, -0.34], [0.75, -0.2]];
    function foil(x, y, le, chord, t, vertical) {
      return FOIL.map(function (f) { return vertical ? [x + f[1] * t, y, le + f[0] * chord] : [x, y + f[1] * t, le + f[0] * chord]; });
    }
    function strip(g) { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return g; }
    const _c = new THREE.Color(), _d = new THREE.Color();
    // paint: one flat colour, or the night camouflage (earth and green over black)
    // a hex is written the way it looks; the lamps work on what it reflects, which is a good deal less
    function seen(c) { c.r = Math.pow(c.r, 1.6); c.g = Math.pow(c.g, 1.6); c.b = Math.pow(c.b, 1.6); return c; }
    function paint(g, hex, camo) {
      g = strip(g);
      const p = g.attributes.position, n = g.attributes.normal, C = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        if (camo) {
          const x = p.getX(i), z = p.getZ(i), ny = n.getY(i);
          const v = Math.sin(x * 0.55 + 1.3) + Math.sin(z * 0.62 + x * 0.35) + Math.sin(z * 0.23 - x * 0.18 + 2.1);
          _c.setHex(ny > -0.1 ? (v > 0.25 ? 0x4e5138 : 0x5f4f3a) : 0x1b1c1e);
          if (Math.abs(ny) <= 0.35 && ny > -0.1) _c.lerp(_d.setHex(0x1b1c1e), clamp((0.35 - ny) * 1.6, 0, 0.8));
          _c.multiplyScalar(0.92 + 0.12 * CBZ.hash01("hv" + (Math.floor(x * 1.4)) + "," + Math.floor(z * 1.4)));
          seen(_c);
        } else if (!i) seen(_c.setHex(hex));
        C[i * 3] = _c.r; C[i * 3 + 1] = _c.g; C[i * 3 + 2] = _c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(C, 3));
      return g;
    }
    function box(w, h, d, x, y, z, hex, rx, ry, rz) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
      g.translate(x, y, z); return paint(g, hex);
    }
    function cyl(r0, r1, len, x, y, z, hex, axis, seg) {
      const g = new THREE.CylinderGeometry(r0, r1, len, seg || 10);
      if (axis === "z") g.rotateX(Math.PI / 2); else if (axis === "x") g.rotateZ(Math.PI / 2);
      g.translate(x, y, z); return paint(g, hex);
    }
    function merge(list) { return BGU.mergeGeometries(list.map(function (g) { return strip2(g); }), false); }
    function strip2(g) { return g.index ? g.toNonIndexed() : g; }

    // ------------------------------------------------------------ the heavy's parts (built once)
    let H = null;
    function heavyParts() {
      if (H) return H;
      const HULL = [[-10.4, 0.34, 0.12, -0.62], [-9.9, 0.62, 0.42, -0.86], [-8.9, 0.86, 0.68, -1.02], [-7.7, 0.98, 0.86, -1.14], [-6.2, 1.04, 0.98, -1.2], [-3.1, 1.06, 1.04, -1.22],
        [2.4, 1.05, 1.02, -1.2], [5.2, 0.88, 0.94, -0.86], [8.2, 0.58, 0.82, -0.32], [10.4, 0.42, 0.72, -0.02], [11.3, 0.4, 0.68, 0.0]];
      const rings = [];
      for (let i = 0; i + 1 < HULL.length; i++) {
        const a = HULL[i], b = HULL[i + 1], n = Math.max(1, Math.round((b[0] - a[0]) / 1.1));
        for (let k = 0; k < n; k++) { const t = k / n; rings.push(ring(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, 20)); }
      }
      const e = HULL[HULL.length - 1]; rings.push(ring(e[0], e[1], e[2], e[3], 20));
      const NOSE_Z = -8.6, CAB = { z0: -7.75, z1: -4.35, w: 0.74 };
      const inBay = function (x, y, z) { return y < -1.0 && z > BAY.z0 - 0.4 && z < BAY.z1 + 0.4 && Math.abs(x) < 0.75; };
      const open = function (x, y, z) { return z < NOSE_Z || inBay(x, y, z) || (y > 0.72 && z > CAB.z0 && z < CAB.z1 && Math.abs(x) < CAB.w + 0.12); };
      const solid = [paint(loft(rings, true, open), 0, true)];
      // the wings: root to tip, both sides, dihedral outboard of the inner engine
      const wingAt = function (ax) { const t = clamp((ax - 0.9) / 14.7, 0, 1); return { le: -3.3 + t * 1.7, ch: 5.1 - t * 3.0, y: -0.25 + Math.max(0, ax - 3.6) * 0.085, th: 0.46 - t * 0.3 }; };
      for (const s of [-1, 1]) {
        const W = [];
        for (const ax of [0.7, 2.4, 4.4, 6.6, 8.7, 11, 13.2, 15, 15.6]) { const w = wingAt(ax), tip = ax > 15.2 ? 0.55 : 1; W.push(foil(s * ax, w.y, w.le + (1 - tip) * w.ch * 0.4, w.ch * tip, w.th * tip)); }
        if (s < 0) W.reverse();
        solid.push(paint(loft(W, true), 0, true));
        // tailplane and fin
        const T = [foil(s * 0.2, 0.62, 8.3, 2.5, 0.14), foil(s * 4.7, 0.72, 8.7, 1.6, 0.09)]; if (s < 0) T.reverse();
        solid.push(paint(loft(T, true), 0, true));
        const F = [foil(s * 4.75, -0.55, 9.0, 1.3, 0.06, true), foil(s * 4.75, 0.7, 8.3, 2.5, 0.1, true), foil(s * 4.75, 1.8, 8.5, 2.1, 0.09, true), foil(s * 4.75, 2.5, 9.2, 1.0, 0.05, true)]; F.reverse();
        solid.push(paint(loft(F, true), 0, true));
      }
      // the nacelles: cowl, radiator lip, exhaust stubs, the gear bay behind the inner pair
      for (const E of ENGINES) {
        const N = [[-0.95, 0.34, 0.34, -0.34], [-0.75, 0.52, 0.5, -0.6], [0.1, 0.62, 0.56, -0.74], [1.6, 0.62, 0.52, -0.7], [3.4, 0.5, 0.42, -0.52], [5.0, 0.16, 0.2, -0.1]]
          .map(function (r) { return ring(E.z + r[0], r[1], E.y + r[2], E.y + r[3], 12).map(function (p) { return [p[0] + E.x, p[1], p[2]]; }); });
        solid.push(paint(loft(N, true), 0, true));
        solid.push(cyl(0.5, 0.5, 0.05, E.x, E.y - 0.05, E.z - 0.78, 0x121314, "z", 12));
        for (const s of [-1, 1]) for (let k = 0; k < 4; k++) solid.push(box(0.12, 0.09, 0.2, E.x + s * 0.63, E.y + 0.18, E.z + 0.05 + k * 0.32, 0x3a2f28));
      }
      // aerials, the pitot, the escape hatch's step
      solid.push(cyl(0.02, 0.03, 0.9, 0, 1.45, -3.6, 0x22242a), box(0.5, 0.04, 0.6, 0.0, -1.22, 6.0, 0x2a2b2d));
      // the bay: a rib cage and a roof over the bombs, seen when the doors open
      const inner = [];
      inner.push(box(1.5, 0.05, 5.6, 0, -0.08, -0.35, 0x4f5840));
      for (let k = 0; k < 7; k++) inner.push(box(1.62, 0.07, 0.06, 0, -0.12, -3.1 + k * 0.9, 0x6c7556), box(0.06, 1.0, 0.06, -0.8, -0.6, -3.1 + k * 0.9, 0x6c7556), box(0.06, 1.0, 0.06, 0.8, -0.6, -3.1 + k * 0.9, 0x6c7556));
      solid.push.apply(solid, inner);

      // the inside of the front hull, the deck the crew work on: drawn only
      // when the eye is in there
      const cabin = [];
      const shell = loft(rings.filter(function (r) { return r[0][2] > -9.0 && r[0][2] < -2.6; }).map(function (r) { return r.map(function (p) { return [p[0] * 0.965, p[1] * 0.965, p[2]]; }); }), true, open);
      shell.setIndex(Array.from(shell.index.array).reverse()); shell.computeVertexNormals();
      cabin.push(paint(shell, 0x5e6a4c));
      cabin.push(box(1.9, 0.06, 6.0, 0, -0.5, -5.2, 0x3c4234));                                      // the floor
      for (let k = 0; k < 6; k++) cabin.push(box(0.05, 1.3, 0.06, -0.98, 0.2, -7.6 + k * 0.95, 0x77835f), box(0.05, 1.3, 0.06, 0.98, 0.2, -7.6 + k * 0.95, 0x77835f));
      // the panel: a sloped board with two rows of dials, throttles between the seats
      cabin.push(box(1.72, 0.52, 0.07, 0, 0.36, -7.18, 0x23262a, -0.28));
      const DIALS = [];
      for (let r = 0; r < 2; r++) for (let k = 0; k < 7; k++) {
        const x = -0.69 + k * 0.23, y = 0.46 - r * 0.21, z = -7.11 + r * 0.06;
        cabin.push(cyl(0.088, 0.088, 0.02, x, y, z, 0x101214, "z", 12));
        const f = new THREE.CircleGeometry(0.074, 14); f.rotateX(-0.28); f.translate(x, y + 0.004, z + 0.016); DIALS.push(paint(f, 0x9fd49a));
        const nd = new THREE.BoxGeometry(0.012, 0.062, 0.006); nd.translate(0, 0.024, 0); nd.rotateZ(-2.2 + 4.4 * CBZ.hash01("dial" + r + k)); nd.rotateX(-0.28); nd.translate(x, y + 0.004, z + 0.022); DIALS.push(paint(nd, 0x0b0d0b));
      }
      for (let k = 0; k < 4; k++) cabin.push(box(0.03, 0.26, 0.03, -0.075 + k * 0.05, 0.1, -6.62, 0x9a9da0, 0.35), box(0.045, 0.05, 0.05, -0.075 + k * 0.05, 0.22, -6.58, k % 3 ? 0x7e1d18 : 0x1c1d1f));
      cabin.push(box(0.26, 0.5, 0.42, 0, -0.18, -6.62, 0x2f342b));
      for (const s of [-1, 1]) {
        cabin.push(box(0.46, 0.08, 0.44, s * 0.46, -0.1, -5.62, 0x4a3a28), box(0.46, 0.62, 0.08, s * 0.46, 0.24, -5.36, 0x4a3a28, 0.12), box(0.4, 0.34, 0.4, s * 0.46, -0.3, -5.62, 0x2f342b));
      }
      // canopy bars and the nose bars: thin frames, always drawn
      const bars = [], CT = 1.62;
      for (const z of [-7.6, -6.75, -5.9, -5.05, -4.4]) {
        const f = clamp((z + 7.75) / 1.1, 0, 1), hh = 0.78 + (CT - 0.78) * Math.sin(f * Math.PI / 2);
        bars.push(box(0.045, hh - 0.74, 0.045, -0.74, (hh + 0.74) / 2, z, 0x34372c, 0, 0, -0.1), box(0.045, hh - 0.74, 0.045, 0.74, (hh + 0.74) / 2, z, 0x34372c, 0, 0, 0.1), box(1.4, 0.045, 0.045, 0, hh, z, 0x34372c));
      }
      for (const x of [-0.69, 0, 0.69]) bars.push(box(0.04, 0.04, 2.5, x, CT, -5.6, 0x34372c));
      for (const x of [-0.7, 0, 0.7]) bars.push(box(0.045, 0.98, 0.045, x, 1.2, -7.16, 0x34372c, 0.92));
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; bars.push(box(0.03, 0.03, 1.75, Math.cos(a) * 0.68, -0.13 + Math.sin(a) * 0.64, -9.35, 0x34372c, Math.sin(a) * -0.26, Math.cos(a) * -0.22 * -1)); }
      const nr = new THREE.TorusGeometry(0.86, 0.035, 6, 20); nr.scale(1, 0.98, 1); nr.translate(0, -0.17, -8.6); bars.push(paint(nr, 0x34372c));
      const nr2 = new THREE.TorusGeometry(0.62, 0.028, 6, 18); nr2.translate(0, -0.2, -9.7); bars.push(paint(nr2, 0x34372c));
      solid.push.apply(solid, bars);

      // glass
      const glass = [];
      glass.push(strip(loft(rings.filter(function (r) { return r[0][2] <= -8.3; }), true)));
      const CAN = [];
      for (let k = 0; k <= 8; k++) { const z = -7.75 + k * 0.42, f = clamp(k / 2.6, 0, 1), hh = 0.8 + (CT - 0.8) * Math.sin(f * Math.PI / 2) - (k > 7 ? 0.35 : 0); const r = []; for (let j = 0; j <= 8; j++) { const a = Math.PI * j / 8; r.push([0.76 * spow(Math.cos(a), 0.6), 0.74 + (hh - 0.74) * spow(Math.sin(a), 0.6), z]); } CAN.push(r); }
      glass.push(strip(loft(CAN, false)));
      const dome = new THREE.SphereGeometry(0.66, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.95, 1.1); dome.translate(0, 1.0, 1.2); glass.push(strip(dome));
      const td = new THREE.SphereGeometry(0.46, 14, 10); td.scale(0.95, 1.05, 1); td.translate(0, 0.38, 11.4); glass.push(strip(td));

      // a propeller: three blades on a spinner, twist in them
      const prop = [];
      const sp = new THREE.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); sp.scale(1, 1.5, 1); sp.rotateX(-Math.PI / 2); prop.push(paint(sp, 0x24262a));
      const blade = [];
      for (let k = 0; k < 3; k++) {
        const R = [[0.2, 0.1, 0.9], [0.7, 0.17, 0.7], [1.3, 0.16, 0.45], [1.85, 0.09, 0.32], [1.98, 0.03, 0.3]].map(function (q) {
          const tw = q[2], w = q[1]; return [[-Math.cos(tw) * w, q[0], -Math.sin(tw) * w], [0, q[0], 0.03], [Math.cos(tw) * w, q[0], Math.sin(tw) * w], [0, q[0], -0.03]];
        });
        const g = loft(R, true); g.rotateZ(k / 3 * Math.PI * 2);
        const pg = paint(g, 0x2a2c30), pos = pg.attributes.position, col = pg.attributes.color;
        for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i), pos.getY(i)) > 1.8) { col.setXYZ(i, 0.78, 0.6, 0.14); }
        blade.push(pg);
      }
      prop.push.apply(prop, blade);

      const door = merge([paint(new THREE.BoxGeometry(0.74, 0.04, 5.7).translate(0.37, 0, 0), 0x1b1c1e), box(0.68, 0.03, 5.5, 0.37, 0.03, 0, 0x6c7556)]);
      const leg = merge([cyl(0.09, 0.09, 1.9, 0, -0.95, 0, 0xa9adb0), cyl(0.14, 0.14, 0.9, 0, -0.45, 0, 0x4a4e48), cyl(0.86, 0.86, 0.5, 0, -2.15, 0, 0x17181a, "x", 20), cyl(0.36, 0.36, 0.54, 0, -2.15, 0, 0x8b8e8c, "x", 12), box(0.08, 1.7, 0.08, 0, -0.95, 0.42, 0x6b6f6a, 0.35)]);
      const topT = merge([cyl(0.6, 0.62, 0.22, 0, 0, 0, 0x33362c, null, 16), box(0.1, 0.1, 1.5, -0.24, 0.32, -0.75, 0x1a1b1d), box(0.1, 0.1, 1.5, 0.24, 0.32, -0.75, 0x1a1b1d), box(0.7, 0.24, 0.3, 0, 0.26, -0.05, 0x2a2c2a)]);
      const tailT = merge([box(0.07, 0.07, 1.2, -0.2, 0.1, 0.7, 0x1a1b1d), box(0.07, 0.07, 1.2, 0.2, 0.1, 0.7, 0x1a1b1d), box(0.07, 0.07, 1.2, -0.2, -0.12, 0.7, 0x1a1b1d), box(0.07, 0.07, 1.2, 0.2, -0.12, 0.7, 0x1a1b1d)]);
      const yoke = merge([cyl(0.025, 0.03, 0.62, 0, 0.0, 0, 0x202225), paint(new THREE.TorusGeometry(0.15, 0.02, 6, 16, Math.PI * 1.35).rotateZ(-Math.PI * 0.18 + Math.PI).translate(0, 0.42, 0), 0x202225)]);
      const sight = merge([cyl(0.07, 0.09, 0.42, 0, 0, 0, 0x26282b), cyl(0.05, 0.05, 0.12, 0, 0.26, 0, 0x8c7a3a), box(0.26, 0.05, 0.12, 0, -0.1, 0, 0x3a3d40)]);

      const MAT = {
        hull: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.12, emissive: 0x000000 }),
        cabin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, emissive: 0x2a1408, emissiveIntensity: 0.4 }),
        dials: new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }),
        glass: new THREE.MeshStandardMaterial({ color: 0xa9c2cc, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
        disc: new THREE.MeshBasicMaterial({ color: 0xb8bcc0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
        hole: new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }),
      };
      const rag = new THREE.CircleGeometry(1, 11), rp = rag.attributes.position;
      for (let i = 1; i < rp.count; i++) { const k = 0.6 + 0.55 * CBZ.hash01("rag" + (i % 11)); rp.setXY(i, rp.getX(i) * k, rp.getY(i) * k); }
      rag.rotateX(-Math.PI / 2);
      H = { hull: merge(solid), cabin: merge(cabin), dials: merge(DIALS), glass: merge(glass), prop: merge(prop), disc: new THREE.CircleGeometry(1.95, 28), door: door, leg: leg, topT: topT, tailT: tailT, yoke: yoke, sight: sight, hole: rag, MAT: MAT, wingAt: wingAt };
      return H;
    }

    // one bomb, 500 lb class, lying along Z with its tail to +Z (shared by the
    // rack and by everything that falls: bomb-survivor-city.js)
    let BOMB = null;
    function bombGeo() {
      if (BOMB) return BOMB;
      const prof = [[0.0, -0.86], [0.09, -0.8], [0.17, -0.6], [0.19, -0.3], [0.19, 0.25], [0.12, 0.6], [0.05, 0.82]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
      const body = new THREE.LatheGeometry(prof, 12); body.rotateX(Math.PI / 2);
      const L = [paint(body, 0x3d4436)];
      const band = new THREE.CylinderGeometry(0.194, 0.194, 0.05, 12, 1, true); band.rotateX(Math.PI / 2); band.translate(0, 0, -0.42); L.push(paint(band, 0xb3902c));
      for (let k = 0; k < 4; k++) { const f = new THREE.BoxGeometry(0.4, 0.015, 0.3); f.rotateZ(k * Math.PI / 2 + Math.PI / 4); f.translate(0, 0, 0.84); if (k < 2) L.push(paint(f, 0x3d4436)); }
      const tr = new THREE.CylinderGeometry(0.2, 0.2, 0.2, 12, 1, true); tr.rotateX(Math.PI / 2); tr.translate(0, 0, 0.9); L.push(paint(tr, 0x33392d));
      BOMB = merge(L);
      return BOMB;
    }

    // ------------------------------------------------------------ people aboard
    const FLYING = { legs: 0x3b4250, torso: 0x4a3323, collar: 0x9b835e, arms: 0x4a3323, shoes: 0x1d1814, cap: 0x3a281a, capKind: "beanie", belt: 0x2a1f16 };
    function man(v) {
      const g = CBZ.studio.cast("pilot", { variant: v, uniform: FLYING, beard: false });
      const ch = g.userData.charRig;
      g.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
      return { group: g, ch: ch };
    }

    const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
    function heavy(o) {
      o = o || {};
      const P = heavyParts(), M = P.MAT;
      const group = new THREE.Group(); group.rotation.order = "YXZ";
      const mat = M.hull.clone();
      const add = function (g, m, x, y, z, parent) { const q = new THREE.Mesh(g, m); q.position.set(x || 0, y || 0, z || 0); q.castShadow = false; q.receiveShadow = false; (parent || group).add(q); return q; };
      const hull = add(P.hull, mat);
      const glass = add(P.glass, M.glass); glass.renderOrder = 6;
      const props = ENGINES.map(function (E, i) {
        const g = new THREE.Group(); g.position.set(E.x, E.y - 0.02, E.z - 1.0); group.add(g);
        const b = add(P.prop, mat, 0, 0, 0, g); b.rotation.z = i * 0.7;
        const d = add(P.disc, M.disc, 0, 0, -0.05, g); d.renderOrder = 7;
        return { g: g, blades: b, disc: d };
      });
      const doorL = add(P.door, mat, -0.74, -1.18, -0.35), doorR = add(P.door, mat, 0.74, -1.18, -0.35); doorR.scale.x = -1;
      const legs = [add(P.leg, mat, -4.4, -0.4, -3.2), add(P.leg, mat, 4.4, -0.4, -3.2)];
      const tailwheel = add(cylCache(), mat, 0, -0.55, 8.4);
      const top = new THREE.Group(); top.position.set(0, 1.06, 1.2); group.add(top); add(P.topT, mat, 0, 0, 0, top);
      const tail = new THREE.Group(); tail.position.set(0, 0.36, 11.4); group.add(tail); add(P.tailT, mat, 0, 0, 0, tail);
      // the rack
      const rack = [];
      if (o.crew || o.rack) {
        const inst = new THREE.InstancedMesh(bombGeo(), M.hull, RACK); inst.frustumCulled = false; inst.castShadow = false;
        const m4 = new THREE.Matrix4();
        for (let i = 0; i < RACK; i++) { const c = i % 3, r = (i / 3) | 0; const p = { x: -0.46 + c * 0.46, y: -0.62, z: -2.75 + r * 0.98 }; rack.push(p); m4.makeTranslation(p.x, p.y, p.z); inst.setMatrixAt(i, m4); }
        group.add(inst); rack.mesh = inst;
      }
      const plane = {
        group: group, mat: mat, rpm: [1, 1, 1, 1], feather: [0, 0, 0, 0], spin: [0, 1, 2, 3], doors: 0, gear: [0, 0], rack: o.crew || o.rack ? RACK : 0,
        lit: 0, char: 0, turret: { top: { yaw: 0, pitch: 0.2 }, tail: { yaw: 0, pitch: 0 } }, crew: null, inDeck: false, holes: 0,
      };
      let rackShown = -1, charNow = -1;
      const holes = [];
      plane.hole = function (l, r) {
        if (holes.length >= 16) return;
        const h = add(P.hole, M.hole), ax = Math.abs(l.x);
        if (ax > 1.3) { const w = P.wingAt(Math.min(15, ax)); const z = clamp(l.z, w.le + w.ch * 0.2, w.le + w.ch * 0.8); h.position.set(l.x, w.y + w.th * 0.66, z); }
        else { const s = l.x < 0 ? -1 : 1; h.position.set(s * 1.0, 0.25, clamp(l.z, -4.0, 6.5)); h.rotation.z = -s * 1.35; if (h.position.z > 3) h.position.x = s * (1.0 - (h.position.z - 3) * 0.12); }
        h.scale.setScalar(r || 0.3); h.rotation.y = l.z * 3; holes.push(h); plane.holes = holes.length;
      };
      plane.at = function (l, out) { return out.set(l.x, l.y, l.z).applyMatrix4(group.matrixWorld); };
      plane.update = function (dt) {
        for (let i = 0; i < 4; i++) {
          const r = plane.rpm[i], p = props[i];
          plane.spin[i] += dt * (4 + r * 62) * (r > 0.01 ? 1 : 0);
          p.blades.rotation.z = -plane.spin[i];
          const blur = clamp((r - 0.25) / 0.3, 0, 1);
          p.disc.visible = blur > 0.05; p.blades.visible = true;
          p.blades.scale.set(1, 1, 1 + plane.feather[i] * 2.4);
        }
        const d = plane.doors * 1.45; doorL.rotation.z = -d; doorR.rotation.z = d;
        for (let i = 0; i < 2; i++) { const g = plane.gear[i]; legs[i].visible = g > 0.02; legs[i].rotation.x = (1 - g) * 1.75; }
        tailwheel.visible = true;
        const T = plane.turret; top.rotation.y = T.top.yaw; tail.rotation.set(T.tail.pitch, T.tail.yaw, 0);
        if (rack.mesh && rackShown !== plane.rack) { rackShown = plane.rack; rack.mesh.count = Math.max(0, plane.rack); }
        const c = clamp(plane.char, 0, 1), L = clamp(plane.lit, 0, 1);
        if (charNow !== c * 10 + L) { charNow = c * 10 + L; const k = 1 - c * 0.85; mat.color.setRGB(k, k, k); mat.emissive.setRGB(L * 0.13, L * 0.135, L * 0.15); }
        if (plane.crew) crewStep(plane, dt);
      };
      plane.deck = function (on) {
        if (!plane.crew || plane.inDeck === on) return;
        plane.inDeck = on;
        plane.cabin.visible = on; plane.dials.visible = on;
        plane.crew.pilot.group.visible = plane.crew.engineer.group.visible = true;
        plane.crew.aimer.group.visible = true;
      };
      if (o.crew) {
        plane.cabin = add(P.cabin, M.cabin); plane.dials = add(P.dials, M.dials);
        plane.cabin.visible = plane.dials.visible = false;
        plane.yoke = [add(P.yoke, M.cabin, -0.46, 0.0, -6.42), add(P.yoke, M.cabin, 0.46, 0.0, -6.42)];
        add(P.sight, M.cabin, 0.0, -0.42, -9.35);
        const C = plane.crew = { pilot: man(3), engineer: man(11), aimer: man(19), top: man(23), tail: man(31) };
        for (const k in C) { group.add(C[k].group); C[k].hurt = 0; C[k].name = k; C[k].t = 0; C[k].load = 0; }
        const seat = function (m, x, y, z, yaw, cushion) { m.group.position.set(x, y, z); m.group.rotation.y = yaw; m.ch.sitting = true; m.ch.seatRef = { cushion: cushion, floorBelow: 0, kind: "exec" }; };
        // the rig faces +Z; the nose is -Z
        seat(C.pilot, -0.46, -0.47, -5.6, Math.PI, 0.41); seat(C.engineer, 0.46, -0.47, -5.6, Math.PI, 0.41);
        seat(C.top, 0, -0.28, 1.2, 0, 0.62); seat(C.tail, 0, -0.42, 10.9, 0, 0.4);
        C.aimer.group.position.set(0, -0.86, -7.65); C.aimer.group.rotation.y = Math.PI; C.aimer.ch.pronePose = true;
      }
      return plane;
    }
    let _tw = null;
    function cylCache() { return _tw || (_tw = merge([cyl(0.24, 0.24, 0.18, 0, -0.42, 0, 0x17181a, "x", 14), cyl(0.04, 0.04, 0.5, 0, -0.18, 0, 0x7a7e7a)])); }

    /* WHAT THE CREW ARE DOING, every frame, on their own bodies: the pilot's
       hands are on the yoke and the yoke goes where the aeroplane is going;
       the engineer has the throttles, and a hand up at the dead one's switch;
       the aimer is down on his chest over the sight with his thumb on the
       release; a man who is hit folds over what hurts. */
    const _p = new THREE.Vector3(), TMP = { x: 0, y: 0, z: 0 };
    function armAt(plane, m, arm, x, y, z, k) { TMP.x = x; TMP.y = y; TMP.z = z; plane.at(TMP, _p); try { CBZ.charArmTo(m.ch, _p, arm, k); } catch (e) {} }
    function crewStep(plane, dt) {
      const C = plane.crew, ctl = plane.stick || (plane.stick = { x: 0, y: 0 });
      const near = plane.inDeck;
      if (!near) { C.pilot.t += dt; if ((plane._cr = (plane._cr || 0) + 1) % 3) { /* their heads at sixty metres: every third frame is plenty */ if (!plane.close) return; } dt = plane.close ? dt : dt * 3; }
      plane.group.updateMatrixWorld(true);
      plane.yoke[0].rotation.set(-0.12 + ctl.y * 0.22, 0, 0); plane.yoke[1].rotation.x = plane.yoke[0].rotation.x;
      plane.yoke[0].rotation.y = plane.yoke[1].rotation.y = 0;
      const roll = -ctl.x * 0.55;
      for (const k in C) {
        const m = C[k]; if (m.gone) { if (m.group.parent === plane.group) m.group.visible = false; continue; }   // (out of her: whoever took him out moves him)
        m.t += dt; m.load = Math.max(0, m.load - dt);
        const ch = m.ch;
        // hit: he sags over it; somebody's dressing on it brings his head up again
        const sag = m.hurt > 0 ? (m.dressed ? 0.35 : 1) : 0; m.sag = (m.sag || 0) + (sag - (m.sag || 0)) * Math.min(1, dt * 3);
        try { CBZ.animChar(ch, 0, dt); } catch (e) {}
        if (m.sag > 0.02) { ch.body.rotation.x += 0.62 * m.sag; ch.body.rotation.z += 0.16 * m.sag * (k === "engineer" ? -1 : 1); if (ch.neck) ch.neck.rotation.x += 0.45 * m.sag + Math.sin(m.t * 2.1) * 0.05 * m.sag; ch.group.updateMatrixWorld(true); }
      }
      if (!C.pilot.gone) {
        const y = 0.38, z = -6.40 + ctl.y * 0.1, r = 0.16;
        armAt(plane, C.pilot, "r", -0.46 + Math.cos(roll) * r, y + Math.sin(roll) * r, z, 1); armAt(plane, C.pilot, "l", -0.46 - Math.cos(roll) * r, y - Math.sin(roll) * r, z, 1);
      }
      if (!C.engineer.gone && !(C.engineer.hurt > 0 && !C.engineer.dressed)) {
        const e = C.engineer, busy = clamp(e.load, 0, 1);
        // his near hand on the throttles; the far one up at the panel when an engine wants him
        armAt(plane, e, "r", 0.02, 0.2, -6.56 + Math.sin(e.t * 1.7) * 0.015, 1);
        armAt(plane, e, "l", 0.62, 0.05 + busy * 0.42, -6.2 - busy * 0.75, 0.5 + busy * 0.5);
      } else if (!C.engineer.gone) { armAt(plane, C.engineer, "l", 0.42, 0.25, -5.95, 0.9 * C.engineer.sag); armAt(plane, C.engineer, "r", 0.3, 0.2, -5.95, 0.9 * C.engineer.sag); }
      nurse(plane, C, dt);
      if (!C.aimer.gone && !C.aimer.away) { armAt(plane, C.aimer, "l", -0.12, -0.42, -9.2, 1); armAt(plane, C.aimer, "r", 0.16, -0.5 + (plane.thumb || 0) * -0.05, -9.15, 1); }
      for (const n of ["top", "tail"]) {
        const m = C[n], T = plane.turret[n]; if (m.gone) continue;
        if (n === "top") { m.group.rotation.y = T.yaw + Math.PI; m.group.position.set(0, -0.28, 1.2); const s = Math.sin(T.yaw), c = Math.cos(T.yaw); if (!(m.hurt > 0)) { armAt(plane, m, "r", 0.2 * c - 0.42 * s, 1.24, 1.2 - 0.2 * s - 0.42 * c, 1); armAt(plane, m, "l", -0.2 * c - 0.42 * s, 1.24, 1.2 + 0.2 * s - 0.42 * c, 1); } }
        else if (!(m.hurt > 0)) { armAt(plane, m, "r", 0.16, 0.36, 11.5, 1); armAt(plane, m, "l", -0.16, 0.36, 11.5, 1); }
      }
    }

    /* ONE MAN GOES TO ANOTHER. He gets up off the sight, comes back through the
       hull and kneels by him with both hands on the dressing; if the man is
       further aft he goes past you and out of sight, and comes back. */
    const BED = { x: 0, y: -0.86, z: -7.65 };
    function nurse(plane, C, dt) {
      const N = plane.nurse, a = C.aimer; if (a.gone) return;
      const going = N && N.from === "aimer" && N.t > 1.5 && N.t < 13.5; a.walk = clamp((a.walk || 0) + (going ? dt : -dt) / 1.6, 0, 1); a.away = a.walk > 0.02;
      if (!a.away) { a.ch.pronePose = true; a.ch.kneelB = 0; a.group.visible = true; return; }
      const k = a.walk * a.walk * (3 - 2 * a.walk), aft = !N || N.to !== "engineer", X = aft ? 0 : 0.02, Z = aft ? -3.2 : -5.2;
      a.ch.pronePose = false; a.group.position.set(BED.x + (X - BED.x) * k, BED.y + (-0.47 - BED.y) * Math.min(1, k * 1.6), BED.z + (Z - BED.z) * k); a.ch.kneelB = aft ? 0 : clamp((k - 0.7) / 0.3, 0, 1); a.ch.crouch = !aft && k < 0.95; a.group.visible = !(aft && k > 0.85);
      a.group.rotation.y = going ? (aft ? 0 : Math.PI - 0.95 * k) : Math.PI;
      if (!aft && k > 0.9) { const w = Math.sin(a.t * 3.2) * 0.03; armAt(plane, a, "l", 0.34, 0.24 + w, -5.72, 1); armAt(plane, a, "r", 0.38, 0.14 - w, -5.78, 1); }
    }

    // ------------------------------------------------------------ the night fighter
    let F = null;
    function fighter() {
      if (!F) {
        const L = [];
        const rings = [[-5.4, 0.18, 0.1, -0.2], [-4.6, 0.42, 0.34, -0.42], [-2.6, 0.52, 0.5, -0.56], [0.4, 0.5, 0.5, -0.5], [3.4, 0.3, 0.36, -0.2], [5.9, 0.12, 0.26, 0.02]].map(function (r) { return ring(r[0], r[1], r[2], r[3], 12); });
        const col = function (g) { const q = paint(g, 0x6a7176), p = q.attributes.position, c = q.attributes.color; for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.4 * CBZ.hash01("nf" + Math.floor(p.getX(i) * 2) + "," + Math.floor(p.getZ(i) * 2)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } return q; };
        L.push(col(loft(rings, true)));
        for (const s of [-1, 1]) {
          const W = [foil(s * 0.3, -0.15, -2.4, 2.9, 0.3), foil(s * 3, -0.05, -2.0, 2.3, 0.22), foil(s * 7.6, 0.42, -1.3, 1.1, 0.1)], T = [foil(s * 0.1, 0.2, 4.4, 1.5, 0.08), foil(s * 2.5, 0.25, 4.7, 0.9, 0.05)], V = [foil(s * 2.5, -0.3, 4.6, 1.0, 0.04, true), foil(s * 2.5, 1.3, 4.8, 0.7, 0.03, true)];
          if (s < 0) { W.reverse(); T.reverse(); } V.reverse();
          L.push(col(loft(W, true)), col(loft(T, true)), col(loft(V, true)));
          L.push(col(loft([[-1.0, 0.3, 0.3, -0.34], [-0.7, 0.48, 0.44, -0.52], [1.6, 0.44, 0.4, -0.46], [3.4, 0.12, 0.12, -0.1]].map(function (r) { return ring(-2.6 + r[0], r[1], r[2], r[3], 10).map(function (p) { return [p[0] + s * 2.4, p[1], p[2]]; }); }), true)));
          L.push(cyl(0.03, 0.03, 1.1, s * 0.16, -0.24, -5.6, 0x1a1b1d, "z"));
        }
        const can = new THREE.SphereGeometry(0.46, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2); can.scale(0.85, 0.95, 2.6); can.translate(0, 0.42, -2.2); L.push(paint(can, 0x20303a));
        F = { body: merge(L) };
      }
      const P = heavyParts(), mat = P.MAT.hull.clone(), group = new THREE.Group();
      const b = new THREE.Mesh(F.body, mat); group.add(b);
      const discs = [-1, 1].map(function (s) { const p = new THREE.Mesh(P.prop, mat); p.position.set(s * 2.4, -0.02, -3.75); p.scale.setScalar(0.8); group.add(p); const d = new THREE.Mesh(P.disc, P.MAT.disc); d.position.set(s * 2.4, -0.02, -3.8); d.scale.setScalar(0.8); d.renderOrder = 7; group.add(d); return p; });
      let lit = -1;
      const pl = { group: group, mat: mat, lit: 0, update: function (dt) { discs[0].rotation.z -= dt * 60; discs[1].rotation.z -= dt * 63; if (lit !== pl.lit) { lit = pl.lit; mat.emissive.setRGB(lit * 0.13, lit * 0.135, lit * 0.15); } } };
      return pl;
    }

    return { GEAR: GEAR, ENGINES: ENGINES, RACK: RACK, BAY: BAY, heavy: heavy, fighter: fighter, bombGeo: bombGeo, hullMat: function () { return heavyParts().MAT.hull; },
      // a searchlight full on the aeroplane fills the cockpit
      cabinLit: function (k) { const m = heavyParts().MAT.cabin; m.emissive.setRGB(0.165 + k * 0.62, 0.08 + k * 0.74, 0.03 + k * 0.84); }, man: man, paint: paint, merge: merge, box: box, cyl: cyl, loft: loft, ring: ring };
  };
})();

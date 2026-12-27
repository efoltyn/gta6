/* ============================================================
   games/bomb-survivor-city.js — WHAT THE CITY REMEMBERS.

   One ledger for both nights. Every bomb that falls, whoever let it go, goes
   through here, and nothing here is put back between the halves: the houses
   that came down stay down, a crater in a crossing is still in the crossing,
   the gun you wrecked is a wreck, and the three WORKS the city runs on do or
   do not run:

     power station   the searchlights and the sirens
     pumping station the water in the hydrants
     fuel depot      burns for the whole of a night if it goes

     BombCity(G) -> C
       C.bomb({pos, vel, by, dud})  let one go; it falls on the sim clock, drifts
                                    with the wind, and stops on the first roof,
                                    wall or street it meets (CBZ.strike.sweep)
       C.predict(pos, vel, out)     where one let go now would land: the same sum
       C.on(fn(x,y,z,W,by,hit))     told every burst
       C.fires / C.fireAt / C.hose  fire that grows, spreads downwind, eats a
                                    building until it comes down, and is put out
       C.guns, C.lights             the flak and the searchlights
       C.shell({...})               a round that flies and bursts at its fuse
       C.works, C.craters, C.duds, C.mains, C.roster, C.tally(), C.nightfall()
   ============================================================ */
(function () {
  "use strict";
  window.BombCity = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp, fx = G.fx, K = G.plane, micro = CBZ.micro;
    const T = G.rects.town, LOTS = G.LOTS, groundAt = G.groundAt, rnd = CBZ.seedStream ? CBZ.seedStream("bs-city") : G.rnd;
    const paint = K.paint, merge = K.merge, box = K.box, cyl = K.cyl;
    const C = { works: [], guns: [], lights: [], craters: [], duds: [], fires: [], mains: [], roster: [], bombs: 0, flash: 0, clock: 0, wind: { x: 5.5, z: -2.5 }, log: { you: { houses: 0, works: 0, guns: 0, bombs: 0 }, all: { houses: 0 } } };
    const HEAR = [];
    C.on = function (fn) { HEAR.push(fn); return fn; };
    const matV = new THREE.MeshLambertMaterial({ vertexColors: true });
    const near2 = function (ax, az, bx, bz) { return (ax - bx) * (ax - bx) + (az - bz) * (az - bz); };
    const ear = function (x, y, z) { const c = CBZ.camera.position; return Math.hypot(c.x - x, c.y - y, c.z - z); };

    function mesh(geo, mat, parent, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; (parent || CBZ.scene).add(m); return m; }

    // ============================================================ THE HOUSES
    for (let i = 0; i < LOTS.length; i++) {
      const L = LOTS[i]; L.i = i; L.hits = 0; L.yours = 0; L.burnt = 0; L.down = false; L.fire = null;
      const b = L.building, g = b && b.group; L.rec = (g && g.userData && g.userData.bld) || b;
      L.storeys = (L.rec && L.rec.storeys) || L.skylineStoreys || 3;
      L.h = (L.rec && L.rec.h) || L.storeys * 3.2;
    }
    function isDown(L) { if (!L.down && L.rec && L.rec._down) fell(L, null); return L.down; }
    function fell(L, by) {
      if (L.down) return; L.down = true; L.downT = C.clock; L.fell = by || L.lastBy || null; C.log.all.houses++;
      if (L.fell === "you") C.log.you.houses++;
      for (const f of HEAR2) f(L);
    }
    const HEAR2 = []; C.onFall = function (fn) { HEAR2.push(fn); };
    C.isDown = isDown;
    // a wall of rubble that lies across the street on the side it fell to: the
    // collapse engine leaves its own pieces; this is where a cart cannot pass
    C.blocked = function (x, z) { for (const c of C.craters) if (c.r > 2.5 && near2(x, z, c.x, c.z) < (c.r + 0.6) * (c.r + 0.6)) return c; return null; };

    // ============================================================ THE WINDOWS
    // The town's own panes: seven shared materials. A drawn curtain is a black
    // sheet behind the glass; a pane that has been blown out has none, so a
    // broken house shows its rooms and a whole one shows nothing.
    let PANES = null, drawn = 0; const CLOTH = new THREE.Color(0x07080a);
    C.curtains = function (want, night, dt, rate) {
      if (!PANES) { const S = new Set(); CBZ.scene.traverse(function (o) { const m = o.material; if (m && !Array.isArray(m) && m._cbzDayEi != null) S.add(m); }); if (!S.size) return; PANES = Array.from(S, function (m) { return { m: m, c: m.color.clone(), o: m.opacity }; }); }
      drawn += clamp(want - drawn, -dt * rate, dt * rate);
      for (const p of PANES) { p.m.color.copy(p.c).lerp(CLOTH, drawn); p.m.opacity = p.o + (0.97 - p.o) * drawn; p.m.emissiveIntensity = p.m._cbzDayEi * (1 - 0.86 * night) * (1 - drawn); }
    };

    // ============================================================ THE WORKS
    // On the quay apron round the town, off every street.
    const R = G.townRect, BRICK = 0x6e4b3c, BRICK2 = 0x5b3f35, SLATE = 0x3a3e44, STEEL = 0x59616a, SOOT = 0x26221f, WIN = 0x1a2126;
    function work(id, x, z, w, d, h, build, ruin) {
      const root = new THREE.Group(); root.position.set(x, groundAt(x, z), z); CBZ.scene.add(root);
      const W = { id: id, x: x, z: z, w: w, d: d, h: h, hp: 1.7, ok: true, root: root, parts: build(root), fallT: -1, pos: new THREE.Vector3(x, h * 0.5, z) };
      W.ruin = ruin(root); W.ruin.visible = false;
      W.col = micro.addBoxCollider(x, root.position.y + h / 2, z, w, h, d, {});
      C.works.push(W); return W;
    }
    function sawRoof(w, d, y, n) { const L = []; for (let i = 0; i < n; i++) { const g = new THREE.BufferGeometry(), x0 = -w / 2 + i * w / n, x1 = x0 + w / n, a = d / 2; const P = [x0, 0, -a, x0, 0, a, x0, 2.2, a, x0, 0, -a, x0, 2.2, a, x0, 2.2, -a, x0, 2.2, -a, x0, 2.2, a, x1, 0, a, x0, 2.2, -a, x1, 0, a, x1, 0, -a, x0, 0, a, x1, 0, a, x0, 2.2, a, x0, 0, -a, x0, 2.2, -a, x1, 0, -a]; g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.translate(0, y, 0); g.computeVertexNormals(); L.push(paint(g, SLATE)); } return L; }
    function windows(L, w, d, y0, y1, n, m) { for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; for (const s of [-1, 1]) L.push(box(w / n * 0.46, y1 - y0, 0.12, x, (y0 + y1) / 2, s * d / 2, WIN)); } for (let i = 0; i < m; i++) { const z = -d / 2 + (i + 0.5) * d / m; for (const s of [-1, 1]) L.push(box(0.12, y1 - y0, d / m * 0.46, s * w / 2, (y0 + y1) / 2, z, WIN)); } }
    function rubble(w, d, h, n, seed, cols) { const L = []; for (let i = 0; i < n; i++) { const a = CBZ.hash01(seed + "a" + i), b = CBZ.hash01(seed + "b" + i), c = CBZ.hash01(seed + "c" + i), s = 0.5 + 1.8 * CBZ.hash01(seed + "s" + i) * CBZ.hash01(seed + "t" + i), x = (a - 0.5) * w, z = (b - 0.5) * d, y = h * (1 - Math.pow(Math.abs(a - 0.5) * 2, 1.7)) * (1 - Math.pow(Math.abs(b - 0.5) * 2, 1.7)) * c; L.push(box(s * 1.4, s * 0.6, s, x, y + 0.1, z, cols[i % cols.length], c * 2, a * 6, b * 2)); } return L; }
    function jag(w, d, h, seed, hex) { const L = [], n = Math.round(w / 1.6), m = Math.round(d / 1.6); const hh = function (k) { return h * (0.18 + 0.82 * Math.pow(CBZ.hash01(seed + k), 1.6)); }; for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; for (const s of [-1, 1]) { const y = hh("x" + s + i); L.push(box(w / n + 0.02, y, 0.4, x, y / 2, s * d / 2, hex)); } } for (let i = 0; i < m; i++) { const z = -d / 2 + (i + 0.5) * d / m; for (const s of [-1, 1]) { const y = hh("z" + s + i); L.push(box(0.4, y, d / m + 0.02, s * w / 2, y / 2, z, hex)); } } return L; }

    const ex = R.maxX + 14.5, cz = (R.minZ + R.maxZ) / 2;
    const POWER = work("power", ex, cz + 78, 13, 34, 11, function (root) {
      const L = [box(13, 11, 34, 0, 5.5, 0, BRICK), box(13.5, 0.5, 34.5, 0, 11, 0, 0x8d857a), box(13.2, 0.7, 34.2, 0, 0.35, 0, 0x55504a)];
      const w2 = []; windows(w2, 13, 34, 2.4, 8.6, 3, 8); L.push.apply(L, w2); L.push.apply(L, sawRoof(13, 34, 11.2, 3));
      // the yard: transformers behind a fence
      for (let k = 0; k < 3; k++) L.push(box(2.2, 2.4, 2, -0.5 + 0 * k, 1.2, 20.5 + k * 3, STEEL), cyl(0.12, 0.16, 1.1, -1.1, 2.9, 20.5 + k * 3, 0x7a4a35), cyl(0.12, 0.16, 1.1, 0.1, 2.9, 20.5 + k * 3, 0x7a4a35));
      const hall = mesh(merge(L), matV, root);
      const st = []; for (const z of [-9, 5]) { const g = new THREE.Group(); g.position.set(0, 11, z); root.add(g); mesh(merge([cyl(1.05, 1.7, 26, 0, 13, 0, BRICK2, null, 14), cyl(1.2, 1.2, 0.8, 0, 25.6, 0, 0x8d857a, null, 14), cyl(0.95, 0.95, 0.1, 0, 26.05, 0, 0x0c0b0a, null, 14)]), matV, g); st.push(g); }
      return { hall: hall, stacks: st };
    }, function (root) { return mesh(merge(jag(13, 34, 8.5, "pw", BRICK).concat(rubble(12, 32, 3.4, 60, "pwr", [BRICK, BRICK2, 0x77706a, SLATE, STEEL])).concat([cyl(0.2, 0.2, 14, 2, 3, -4, STEEL, "x"), cyl(0.2, 0.2, 11, -2, 2.4, 9, STEEL, "z")])), matV, root); });

    const PUMP = work("pump", (R.minX + R.maxX) / 2 + 74, R.minZ - 13.5, 26, 11, 7.5, function (root) {
      const L = [box(26, 7.5, 11, 0, 3.75, 0, 0x7a6a58), box(26.6, 0.45, 11.6, 0, 7.5, 0, 0x9c9488), box(26.2, 0.6, 11.2, 0, 0.3, 0, 0x55504a)];
      windows(L, 26, 11, 1.6, 5.8, 8, 3);
      const rf = new THREE.CylinderGeometry(0.01, 7.6, 3, 4, 1); rf.rotateY(Math.PI / 4); rf.scale(2.44, 1, 1.05); rf.translate(0, 9.2, 0); L.push(paint(rf, SLATE));
      for (let k = 0; k < 3; k++) L.push(cyl(0.34, 0.34, 5, -8 + k * 8, 0.55, 7.4, 0x2f4a55, "z", 12), cyl(0.5, 0.5, 0.25, -8 + k * 8, 0.55, 5.9, 0x2f4a55, "z", 12));
      const hall = mesh(merge(L), matV, root);
      const g = new THREE.Group(); g.position.set(20, 0, 0); root.add(g);
      const P = []; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P.push(box(0.3, 13, 0.3, Math.cos(a) * 3, 6.5, Math.sin(a) * 3, STEEL)); }
      P.push(cyl(3.6, 3.6, 5, 0, 15.5, 0, 0x4d5a52, null, 18), cyl(0.2, 3.8, 1.6, 0, 18.8, 0, SLATE, null, 18), cyl(0.28, 0.28, 13, 0, 6.5, 0, 0x2f4a55));
      mesh(merge(P), matV, g);
      return { hall: hall, stacks: [g] };
    }, function (root) { return mesh(merge(jag(26, 11, 5.6, "pm", 0x7a6a58).concat(rubble(24, 10, 2.6, 44, "pmr", [0x7a6a58, 0x55504a, SLATE, 0x2f4a55]))), matV, root); });

    const FUEL = work("fuel", ex, cz - 86, 14, 40, 8, function (root) {
      const g = new THREE.Group(); root.add(g); const L = [];
      for (let k = 0; k < 3; k++) { const z = -13 + k * 13; L.push(cyl(5.4, 5.4, 7.6, 0, 3.8, z, 0x8a8f88, null, 24), cyl(0.3, 5.5, 0.9, 0, 8.05, z, 0x70756f, null, 24), cyl(5.5, 5.5, 0.16, 0, 5.2, z, 0x4e534e, null, 24), box(0.5, 7.8, 0.1, 5.3, 3.9, z, 0x4e534e)); }
      L.push(box(0.4, 1.1, 40, -6.8, 0.55, 0, 0x77706a), box(0.4, 1.1, 40, 6.8, 0.55, 0, 0x77706a), box(14, 1.1, 0.4, 0, 0.55, -20, 0x77706a), box(14, 1.1, 0.4, 0, 0.55, 20, 0x77706a), cyl(0.18, 0.18, 34, -5.9, 0.5, 0, 0x9a4a2a, "z", 8));
      return { hall: mesh(merge(L), matV, g), stacks: [] };
    }, function (root) {
      const L = []; for (let k = 0; k < 3; k++) { const z = -13 + k * 13, c = new THREE.CylinderGeometry(5.2, 5.4, 5, 20, 3, true), p = c.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > -1) { const a = Math.atan2(p.getZ(i), p.getX(i)), q = CBZ.hash01("tk" + k + Math.round(a * 3)); p.setXYZ(i, p.getX(i) * (0.75 + q * 0.45), p.getY(i) * (0.2 + q * 0.8), p.getZ(i) * (0.75 + q * 0.45)); } c.computeVertexNormals(); const i2 = c.clone(); i2.setIndex(Array.from(c.index.array).reverse()); c.translate(0, 2.5, z); i2.translate(0, 2.5, z); L.push(paint(c, 0x2c2a27), paint(i2, 0x191715)); }
      return mesh(merge(L.concat(rubble(13, 38, 0.8, 20, "fl", [0x2c2a27, 0x3a332c, 0x4e534e]))), matV, root); });
    C.power = function () { return POWER.ok; }; C.water = function () { return PUMP.ok; };

    function hurtWork(W, dmg, by) {
      if (!W.ok || !(dmg > 0)) return;
      W.hp -= dmg; W.lastBy = by;
      if (W.hp > 0) { if (dmg > 0.35) fireAt(W.x + (rnd() - 0.5) * W.w * 0.6, W.h * 0.7, W.z + (rnd() - 0.5) * W.d * 0.6, 0.7, { fuel: 50 }); return; }
      W.ok = false; W.fallT = 0; W.by = by;
      if (by === "you") C.log.you.works++;
      for (const f of HEAR3) f(W);
      if (W.id === "power") { flashAt(W.x, 8, W.z, 0.5); for (let i = 0; i < 26; i++) fx.bit(W.x, 4, W.z + 22, (rnd() - 0.5) * 22, 8 + rnd() * 16, (rnd() - 0.5) * 22, { life: 1.6, s0: 0.5, s1: 0.2, a: 1, heat: 1, heatTau: 3, drag: 0.4, fall: 22 }); }
      if (W.id === "fuel") { for (let k = 0; k < 3; k++) { blast(W.x, 4, W.z - 13 + k * 13, 60, by, { soft: true }); } fireAt(W.x, 3, W.z - 8, 2.4, { fuel: 900, oil: true }); fireAt(W.x, 3, W.z + 9, 2.2, { fuel: 900, oil: true }); }
      else fireAt(W.x, 3, W.z, 1.3, { fuel: 120 });
      G.snd.rumble(ear(W.x, 5, W.z), 3.2);
    }
    const HEAR3 = []; C.onWork = function (fn) { HEAR3.push(fn); };
    // stacks lean from the foot, slow and then all at once, and break up on the
    // ground; the hall goes down behind its own dust
    function stepWorks(dt) {
      for (const W of C.works) {
        if (W.fallT < 0 || W.fallT > 8) continue;
        W.fallT += dt; const t = W.fallT;
        let done = true;
        W.parts.stacks.forEach(function (s, i) {
          const u = Math.max(0, t - 0.5 - i * 0.9), a = Math.min(1.5, 0.03 * u + 0.19 * u * u * u);
          s.rotation.z = -a * (i % 2 ? 0.96 : 1); s.rotation.x = a * (i % 2 ? -0.3 : 0.2);
          if (a < 1.5) done = false; else if (s.visible) { s.visible = false; const x = W.x + s.position.x + 11, z = W.z + s.position.z; for (let k = 0; k < 3; k++) fx.dust(x - 8 + k * 8, 1, z, { size: 9 }); G.snd.rumble(ear(x, 1, z), 1.4); micro.shake && shakeFrom(x, z, 0.5); }
        });
        if (t > 1.1 && W.parts.hall.visible) { W.parts.hall.visible = false; W.ruin.visible = true; for (let k = 0; k < 5; k++) fx.dust(W.x + (rnd() - 0.5) * W.w, 2 + rnd() * 3, W.z + (rnd() - 0.5) * W.d, { size: 12 }); W.col.y1 = Math.min(W.col.y1 != null ? W.col.y1 : 3, 3); }
        if (done && t > 2) W.fallT = 9;
      }
    }

    // ============================================================ CRATERS
    const CR_MAX = 56, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
    const craterGeo = (function () {
      const P = [], Q = [], I = [], N = 22, RR = [[0, 0.02, 0x0b0a09], [0.42, 0.03, 0x12100e], [0.72, 0.05, 0x1d1915], [0.88, 0.24, 0x3b342c], [1.0, 0.34, 0x4d463d], [1.16, 0.14, 0x4a443c], [1.42, 0.015, 0x33302c]];
      const c = new THREE.Color();
      RR.forEach(function (r, j) { for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, k = 1 + (j > 2 ? 0.26 : 0.08) * (CBZ.hash01("cr" + j + "," + (i % N)) - 0.5) * 2; P.push(Math.cos(a) * r[0] * k, r[1] * (0.6 + 0.8 * CBZ.hash01("ch" + j + i)), Math.sin(a) * r[0] * k); c.setHex(r[2]).multiplyScalar(j < 3 ? 0.4 : 0.55).multiplyScalar(0.75 + 0.5 * CBZ.hash01("cc" + j + i)); Q.push(c.r, c.g, c.b); } });
      for (let j = 0; j + 1 < RR.length; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N; I.push(a, b, a + N, b, b + N, a + N); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(Q, 3)); g.setIndex(I); g.computeVertexNormals();
      const L = [paint(g.toNonIndexed(), 0)]; L[0].setAttribute("color", g.toNonIndexed().attributes.color);
      for (let i = 0; i < 16; i++) { const a = CBZ.hash01("ck" + i) * 6.28, r = 0.95 + CBZ.hash01("cq" + i) * 0.8, s = 0.08 + 0.14 * CBZ.hash01("cs" + i); L.push(box(s * 1.6, s * 0.7, s, Math.cos(a) * r, 0.12, Math.sin(a) * r, i % 3 ? 0x3c3d3f : 0x6b6256, a, r * 5, a * 2)); }
      return merge(L);
    })();
    const craterMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const craterIM = new THREE.InstancedMesh(craterGeo, craterMat, CR_MAX); craterIM.count = 0; craterIM.frustumCulled = false; craterIM.receiveShadow = true; CBZ.scene.add(craterIM);
    function crater(x, z, r) {
      const gy = groundAt(x, z); if (gy < G.SEA_Y) return null;
      for (const c of C.craters) if (near2(x, z, c.x, c.z) < 4) { return c; }
      const i = C.craters.length < CR_MAX ? C.craters.length : (C._cr = ((C._cr || 0) + 1) % CR_MAX);
      const c = { x: x, z: z, r: r }; C.craters[i] = c;
      _q.setFromAxisAngle(_s.set(0, 1, 0), CBZ.hash01("cz" + i) * 6.28); _m.compose(_p.set(x, gy + 0.015, z), _q, _s.set(r, r * 0.55, r)); craterIM.setMatrixAt(i, _m); craterIM.count = Math.max(craterIM.count, i + 1); craterIM.instanceMatrix.needsUpdate = true;
      return c;
    }
    // a bomb in the carriageway opens the main under it: water stands up out of the hole
    function main(x, z) { if (C.mains.length < 4 && !C.mains.some(function (m) { return near2(m.x, m.z, x, z) < 900; })) C.mains.push({ x: x, z: z, t: 0, acc: 0 }); }
    function stepMains(dt) {
      if (!PUMP.ok) return;
      for (const m of C.mains) {
        m.t += dt; if (ear(m.x, 0, m.z) > 320) continue;
        m.acc += dt * 26; const h = 9 / (1 + C.mains.length * 0.25);
        while (m.acc > 1) { m.acc -= 1; const a = rnd() * 6.28, s = rnd() * 1.6; fx.bit(m.x, 0.3, m.z, Math.cos(a) * s, h + rnd() * 3, Math.sin(a) * s, { life: 1.5, s0: 0.5, s1: 1.5, color: 0xb9c6cf, a: 0.42, drag: 0.35, fall: 26 }); }
      }
    }

    // ============================================================ FIRE
    // f.size is what you see (0..2.4). It feeds on fuel, throws itself downwind,
    // and a house that has burned long enough comes down.
    const FIRE_MAX = 11;
    function fireAt(x, y, z, size, o) {
      o = o || {};
      for (const f of C.fires) if (near2(f.x, f.z, x, z) < 60) { f.size = Math.min(2.4, f.size + size * 0.5); f.fuel += 30; return f; }
      if (C.fires.length >= FIRE_MAX) return null;
      const f = { x: x, y: y, z: z, size: size, max: o.oil ? 2.4 : (o.max || 1.7), fuel: o.fuel || 90, lot: o.lot || null, oil: !!o.oil, wet: 0, age: 0, spreadT: 9 + rnd() * 8, h: fx.plume(x, y, z, { size: size * 0.7, fire: true, color: o.oil ? 0x0d0c0b : 0x201c19 }) };
      if (f.lot) f.lot.fire = f; C.fires.push(f); return f;
    }
    C.fireAt = fireAt;
    function lotFire(L, size) { if (isDown(L) || L.burnt >= 1) return null; const f = fireAt(L.cx + (rnd() - 0.5) * L.w * 0.3, Math.max(4, L.h * (0.35 + rnd() * 0.55)), L.cz + (rnd() - 0.5) * L.d * 0.3, size, { lot: L, fuel: 60 + L.storeys * 14 }); if (f && !f.lot) f.lot = L; return f; }
    C.lotFire = lotFire;
    // water on it: the flame lies down, steam comes off
    C.hose = function (f, dt) { f.wet = 1.2; f.size -= dt * (f.oil ? 0.03 : 0.085); if (rnd() < dt * 7) fx.bit(f.x + (rnd() - 0.5) * 5, f.y + 1, f.z + (rnd() - 0.5) * 5, 0, 3, 0, { life: 3, s0: 2, s1: 8, color: 0xc9cdd0, a: 0.32, drag: 0.5, fall: -5 }); };
    function stepFires(dt) {
      let load = 0;
      for (let i = C.fires.length - 1; i >= 0; i--) {
        const f = C.fires[i]; f.age += dt; f.wet = Math.max(0, f.wet - dt);
        if (f.wet <= 0) { f.fuel -= dt * f.size; f.size += dt * (f.fuel > 0 ? 0.022 * (f.max - f.size > 0 ? 1 : -1) : -0.05); }
        if (f.lot && f.lot.down && f.y > 5) { f.y = 2.5; f.lot = null; f.fuel = Math.min(f.fuel, 45); }
        f.h.set(Math.max(0.12, f.size * 0.7), f.size > 0.25, f.x, f.y, f.z);
        load += f.size;
        if (f.lot && f.wet <= 0) {
          f.lot.burnt = (f.lot.burnt || 0) + dt * f.size / (70 + f.lot.storeys * 16);
          if (f.lot.burnt >= 1 && !f.lot.down) cave(f.lot);
        }
        // sparks on the wind: the next house along it catches
        if ((f.spreadT -= dt) <= 0) {
          f.spreadT = 10 + rnd() * 8;
          if (f.size > 1.1 && C.fires.length < FIRE_MAX - 2) {
            let best = null, bs = 0; const wl = Math.hypot(C.wind.x, C.wind.z) || 1;
            for (const L of LOTS) { if (L.down || L.fire || L.burnt > 0) continue; const dx = L.cx - f.x, dz = L.cz - f.z, d = Math.hypot(dx, dz); if (d > 52 || d < 4) continue; const s = (dx * C.wind.x + dz * C.wind.z) / (d * wl) * 1.2 + 1 - d / 60; if (s > bs) { bs = s; best = L; } }
            if (best) { for (let k = 0; k < 14; k++) fx.bit(f.x, f.y + 4, f.z, (best.cx - f.x) * 0.3 + (rnd() - 0.5) * 6, 3 + rnd() * 5, (best.cz - f.z) * 0.3 + (rnd() - 0.5) * 6, { life: 3 + rnd(), s0: 0.35, s1: 0.15, a: 1, heat: 1, heatTau: 6, drag: 0.15, fall: 4 }); lotFire(best, 0.35); }
          }
        }
        if (f.size <= 0.1) { f.h.stop(); if (f.lot) f.lot.fire = null; C.fires.splice(i, 1); C.out = (C.out || 0) + (f.wet > 0 ? 1 : 0); }
      }
      C.load = load; G.snd.fire(C.fires);
      C.flash = Math.max(0, C.flash - dt * (C.flash > 0.5 ? 5 : 1.6));
      if (G.scene3 && G.scene3.glow) G.scene3.glow(G.indoors ? 0 : clamp(load / 11 * (G.nightK || 0) + C.flash, 0, 1));
    }
    /* A HOUSE THAT HAS BURNED THROUGH: first it groans and sheds, then the
       front goes, then all of it. (CBZ.collapse does the falling: its own
       walls and floors, not a stand-in.) */
    const CAVES = [];
    function cave(L) { if (L.caving) return; L.caving = true; CAVES.push({ L: L, t: 0, k: 0 }); }
    C.cave = cave;
    function stepCaves(dt) {
      for (let i = CAVES.length - 1; i >= 0; i--) {
        const c = CAVES[i], L = c.L; c.t += dt;
        const b = L.rec, front = { x: L.cx + (L.door ? L.door.nx : 1) * L.w * 0.42, z: L.cz + (L.door ? L.door.nz : 0) * L.d * 0.42 };
        if (c.k === 0) { c.k = 1; G.snd.groan(ear(L.cx, 5, L.cz)); }
        if (c.k === 1) { if (rnd() < dt * 5) fx.dust(front.x + (rnd() - 0.5) * L.w * 0.6, L.h * (0.3 + rnd() * 0.6), front.z + (rnd() - 0.5) * L.d * 0.6, { size: 3.5 }); if (c.t > 3.2) { c.k = 2; try { if (CBZ.collapse && CBZ.collapse.damage) CBZ.collapse.damage(b, { x: front.x, y: L.h * 0.45, z: front.z }, Math.min(9, L.w * 0.32), 70, { x: L.door ? L.door.nx : 1, y: 0, z: L.door ? L.door.nz : 0 }); } catch (e) { console.warn("[city] cave", e); } fx.dust(front.x, 2, front.z, { size: 14 }); G.snd.rumble(ear(L.cx, 5, L.cz), 1.6); shakeFrom(L.cx, L.cz, 0.35); } }
        else if (c.t > 9) { CAVES.splice(i, 1); L.lastBy = L.lastBy || "fire"; try { CBZ.strike.structure({ x: L.cx, y: 3, z: L.cz }, 900, {}); } catch (e) { console.warn("[city] fall", e); } isDown(L); fx.dust(L.cx, 4, L.cz, { size: 22 }); G.snd.rumble(ear(L.cx, 5, L.cz), 3.5); shakeFrom(L.cx, L.cz, 0.8); for (const fn of HEAR) fn(L.cx, 2, L.cz, 0, "house", { L: L, fall: true }); }
      }
    }
    C.caving = function () { return CAVES; };

    // ============================================================ THE BURST
    function flashAt(x, y, z, k) { C.flash = Math.max(C.flash, k * clamp(1.4 - ear(x, y, z) / 2600, 0.15, 1)); }
    function shakeFrom(x, z, k) { if (!micro.shake) return; const d = ear(x, 2, z); const s = k * clamp(1 - d / 170, 0, 1); if (s > 0.02) micro.shake(s); }
    C.shakeFrom = shakeFrom;
    function blast(x, y, z, W, by, o) {
      o = o || {};
      const gy = groundAt(x, z), sea = gy < G.SEA_Y && y < 3, d = ear(x, y, z);
      if (sea) { for (let k = 0; k < 16; k++) fx.bit(x, 0, z, (rnd() - 0.5) * 9, 18 + rnd() * 22, (rnd() - 0.5) * 9, { life: 2.6, s0: 3, s1: 9, color: 0xaeb9c2, a: 0.5, drag: 0.7, fall: 18 }); G.snd.bang(d, 0.6); for (const fn of HEAR) fn(x, y, z, W, by, { sea: true }); return null; }
      flashAt(x, y, z, 0.55);
      fx.bit(x, y + 3, z, 0, 0, 0, { life: 0.3, s0: 26, s1: 46, a: 1, heat: 1, heatTau: 0.12, drag: 4 });
      fx.puff(x, y + 3, z, { size: 24, life: 6, color: 0x2a2520, rise: 3 });
      let r = null;
      if (!o.soft) { try { r = CBZ.strike("mk82", { x: x, y: y, z: z }, { W: W, by: by, byPlayer: by === "you", contact: true, silent: true, struck: o.struck || null }); } catch (e) { console.warn("[city] strike", e); } }
      G.snd.bang(d, 1); shakeFrom(x, z, 0.9);
      if (y < gy + 3) { const c = crater(x, z, 3.0 + rnd() * 1.4); fx.dust(x, gy + 1, z, { size: 10 }); if (c && G.onRoad(x, z)) main(x, z); }
      for (const w of C.works) if (w.ok) { const dx = Math.max(0, Math.abs(x - w.x) - w.w / 2), dz = Math.max(0, Math.abs(z - w.z) - w.d / 2), q = Math.hypot(dx, dz); if (q < 15) hurtWork(w, 1.35 * (1 - q / 15) * W / 89, by); }
      for (const g of C.guns) if (g.ok && near2(g.x, g.z, x, z) < 11 * 11) wreckGun(g, by);
      for (const l of C.lights) if (l.ok && near2(l.x, l.z, x, z) < 12 * 12) wreckLight(l);
      const L = G.lotAt(x, z, 2.5);
      if (L) {
        const was = L.down; L.hits++; if (by === "you") L.yours++; L.lastBy = by;
        if (isDown(L) && !was) { fx.dust(L.cx, 5, L.cz, { size: 20 }); G.snd.rumble(d, 3); }
        else if (!L.down && rnd() < 0.75) lotFire(L, 0.5);
      }
      for (const fn of HEAR) fn(x, y, z, W, by, { L: L });
      return r;
    }
    C.blast = blast;

    // ============================================================ FALLING BOMBS
    const B_MAX = 72, G9 = 9.81, DRAG = 0.012, WK = 0.055;
    const bombs = []; for (let i = 0; i < B_MAX; i++) bombs.push({ on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, by: null });
    const bombIM = new THREE.InstancedMesh(K.bombGeo(), K.hullMat(), B_MAX); bombIM.count = 0; bombIM.frustumCulled = false; CBZ.scene.add(bombIM);
    C.falling = bombs;
    C.bomb = function (o) {
      let b = null; for (const q of bombs) if (!q.on) { b = q; break; }
      if (!b) return null;
      b.on = true; b.pos.copy(o.pos); b.vel.copy(o.vel); b.t = 0; b.by = o.by; b.dud = !!o.dud; b.n = ++C.bombs; b.land = null; b.sang = false;
      if (o.by === "you") C.log.you.bombs++;
      b.land = C.predict(b.pos, b.vel, {});
      return b;
    };
    function fly(p, v, dt) { v.y -= G9 * dt; const k = 1 - DRAG * dt; v.x *= k; v.z *= k; v.x += C.wind.x * WK * dt; v.z += C.wind.z * WK * dt; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; }
    const _pp = { x: 0, y: 0, z: 0 }, _pv = { x: 0, y: 0, z: 0 };
    C.predict = function (pos, vel, out) {
      _pp.x = pos.x; _pp.y = pos.y; _pp.z = pos.z; _pv.x = vel.x; _pv.y = vel.y; _pv.z = vel.z; let t = 0;
      while (t < 40) { fly(_pp, _pv, 0.05); t += 0.05; if (_pp.y <= Math.max(0, groundAt(_pp.x, _pp.z))) break; }
      out.x = _pp.x; out.z = _pp.z; out.y = _pp.y; out.t = t; return out;
    };
    const _fwd = new THREE.Vector3(0, 0, -1), _dir = new THREE.Vector3();
    const SW = { groundAt: function (x, z) { return Math.max(G.SEA_Y, groundAt(x, z)); } };
    function stepBombs(dt) {
      let n = 0;
      for (const b of bombs) {
        if (!b.on) continue;
        const ax = b.pos.x, ay = b.pos.y, az = b.pos.z; let left = dt;
        while (left > 1e-5) { const h = Math.min(0.05, left); fly(b.pos, b.vel, h); left -= h; }
        b.t += dt;
        let hit = null;
        if (b.pos.y < 130) hit = CBZ.strike.sweep(ax, ay, az, b.pos.x, b.pos.y, b.pos.z, SW);
        if (hit || b.pos.y < -4) {
          b.on = false; const x = hit ? hit.x : b.pos.x, y = hit ? hit.y : 0, z = hit ? hit.z : b.pos.z;
          if (b.dud && hit && hit.ground && groundAt(x, z) > G.SEA_Y) dud(x, z, b.by); else blast(x, Math.max(0, y), z, 89, b.by, { struck: hit && hit.c ? hit.c : null });
          continue;
        }
        _dir.copy(b.vel).normalize(); _q.setFromUnitVectors(_fwd, _dir); _m.compose(b.pos, _q, _s.set(1, 1, 1)); bombIM.setMatrixAt(n++, _m);
      }
      bombIM.count = n; if (n) bombIM.instanceMatrix.needsUpdate = true;
    }
    // one that did not go off: nose down in the roadway with its tail in the air
    function dud(x, z, by) {
      const m = new THREE.Mesh(K.bombGeo(), K.hullMat()); m.position.set(x, groundAt(x, z) + 0.34, z); m.rotation.set(-1.15, rnd() * 6.28, 0, "YXZ"); CBZ.scene.add(m);
      const c = mesh(craterGeo, craterMat, null, x, groundAt(x, z) + 0.02, z); c.scale.set(0.8, 0.4, 0.8); c.castShadow = false;
      fx.dust(x, 1, z, { size: 4 }); G.snd.thud(ear(x, 0, z)); shakeFrom(x, z, 0.3);
      C.duds.push({ x: x, z: z, mesh: m, live: true, by: by, fuse: -1, tick: 0 });
    }
    C.boomDud = function (d) { if (!d.live) return; d.live = false; d.mesh.visible = false; blast(d.x, 0.5, d.z, 89, d.by === "you" ? "you" : "dud"); };

    // ============================================================ ROUNDS THAT FLY
    const S_MAX = 220, SG = 6.5;
    const shells = []; for (let i = 0; i < S_MAX; i++) shells.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, fuse: 0, r: 0, dmg: 0, team: "", heavy: false, ball: false, src: null });
    const tg = new THREE.BoxGeometry(0.34, 0.34, 1); const shellMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const shellIM = new THREE.InstancedMesh(tg, shellMat, S_MAX); shellIM.count = 0; shellIM.frustumCulled = false; shellIM.renderOrder = 21; CBZ.scene.add(shellIM);
    const COL = { flak: new THREE.Color(1.0, 0.72, 0.32), ball: new THREE.Color(1.0, 0.9, 0.55), foe: new THREE.Color(0.55, 1.0, 0.6) };
    shellIM.setColorAt(0, COL.flak);
    /* o: x,y,z, vx,vy,vz, fuse s (0 = no fuse: a bullet), r burst radius, dmg,
       team (whose aeroplanes it can hurt: the OTHER side's), dark (a heavy
       round: nothing to see until it bursts) */
    C.shell = function (o) {
      for (let i = 0; i < S_MAX; i++) { const s = shells[i]; if (s.on) continue; s.on = true; s.x = o.x; s.y = o.y; s.z = o.z; s.vx = o.vx; s.vy = o.vy; s.vz = o.vz; s.t = 0; s.fuse = o.fuse || 0; s.life = o.life || (o.fuse || 2.2); s.r = o.r || 0; s.dmg = o.dmg || 1; s.team = o.team; s.dark = !!o.dark; s.col = o.col || (o.fuse ? COL.flak : COL.ball); s.src = o.src || null; s.len = o.len || 13; s.hitR = o.hitR || 3; return s; }
      return null;
    };
    C.COL = COL;
    function stepShells(dt) {
      let n = 0; const TG = G.targets;
      for (const s of shells) {
        if (!s.on) continue;
        const x0 = s.x, y0 = s.y, z0 = s.z; s.vy -= SG * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.t += dt;
        // a round that meets an aeroplane on the way: the closest it came to it this step
        let done = false;
        for (let i = 0; i < TG.length && !done; i++) {
          const a = TG[i]; if (!a.up || a.team === s.team || a === s.src) continue;
          const dx = s.x - x0, dy = s.y - y0, dz = s.z - z0, L2 = dx * dx + dy * dy + dz * dz || 1e-6; const k = clamp(((a.pos.x - x0) * dx + (a.pos.y - y0) * dy + (a.pos.z - z0) * dz) / L2, 0, 1);
          const qx = x0 + dx * k - a.pos.x, qy = y0 + dy * k - a.pos.y, qz = z0 + dz * k - a.pos.z;
          if (qx * qx + qy * qy + qz * qz < s.hitR * s.hitR) { s.x = x0 + dx * k; s.y = y0 + dy * k; s.z = z0 + dz * k; done = true; if (!s.fuse) { a.hit(s.dmg, s, 0, s); } }
        }
        if (s.fuse && (done || s.t >= s.fuse)) { burst(s); s.on = false; continue; }
        if (done || s.t >= s.life || s.y < 0) { s.on = false; continue; }
        if (s.dark) continue;
        const v = Math.hypot(s.vx, s.vy, s.vz) || 1; _dir.set(s.vx / v, s.vy / v, s.vz / v); _q.setFromUnitVectors(_fwd, _dir);
        const far = ear(s.x, s.y, s.z), w = Math.max(0.5, far * 0.0055); const len = Math.min(s.len, v * s.t);
        _m.compose(_p.set(s.x - _dir.x * len / 2, s.y - _dir.y * len / 2, s.z - _dir.z * len / 2), _q, _s.set(w, w, len)); shellIM.setMatrixAt(n, _m); shellIM.setColorAt(n, s.col); n++;
      }
      shellIM.count = n; shellIM.visible = n > 0; if (n) { shellIM.instanceMatrix.needsUpdate = true; if (shellIM.instanceColor) shellIM.instanceColor.needsUpdate = true; }
    }
    function burst(s) {
      const d = ear(s.x, s.y, s.z);
      fx.puff(s.x, s.y, s.z, { size: s.r > 22 ? 17 : 11, life: 7, color: 0x101012 });
      if (d < 900) fx.bit(s.x, s.y, s.z, 0, 0, 0, { life: 0.16, s0: 7, s1: 15, a: 1, heat: 1, heatTau: 0.2, drag: 4 });
      G.snd.flak(d);
      for (const a of G.targets) { if (!a.up || a.team === s.team) continue; const q = Math.hypot(a.pos.x - s.x, a.pos.y - s.y, a.pos.z - s.z); if (q < s.r * 2) a.hit(q < s.r ? s.dmg * (1 - 0.7 * q / s.r) : 0, s, q, s); }
    }

    // ============================================================ THE FLAK
    const KIT = window.BombScene.flakKit(THREE), GN = [];
    (function () {
      const xs = G.NAV.xs, zs = G.NAV.zs, sq = G.town && G.town.square, spots = [];
      if (sq && sq.x != null) spots.push({ x: sq.x + (sq.w || 40) * 0.24, z: sq.z + (sq.d || 40) * 0.24 });
      for (const w of [[0.17, 0.17], [0.83, 0.17], [0.17, 0.83], [0.83, 0.83], [0.5, 0.17]]) { if (spots.length >= 5) break; const x = xs[Math.round(w[0] * (xs.length - 1))], z = zs[Math.round(w[1] * (zs.length - 1))]; if (!spots.some(function (s) { return Math.hypot(s.x - x, s.z - z) < 90; })) spots.push({ x: x, z: z }); }
      spots.forEach(function (s, i) {
        const M = KIT.build(s.x, groundAt(s.x, s.z), s.z, rnd); CBZ.scene.add(M.root);
        C.guns.push({ i: i, id: "gun" + i, x: s.x, z: s.z, gy: groundAt(s.x, s.z), M: M, yaw: rnd() * 6, pitch: 0.6, ok: true, recoil: [0, 0], side: 0, cd: rnd() * 3, burst: 0, track: 0, mark: null, crew: [], pos: new THREE.Vector3(s.x, 1.8, s.z) });
      });
    })();
    C.pose = function (g) { g.M.yaw.rotation.y = g.yaw; g.M.pitch.rotation.x = -g.pitch; g.M.pitch.position.z = 0.1 - (g.recoil[0] + g.recoil[1]) * 0.05; };
    const _mz = new THREE.Vector3();
    C.muzzle = function (g, s) { const cy = Math.cos(g.yaw), sy = Math.sin(g.yaw), cp = Math.cos(g.pitch), sp = Math.sin(g.pitch), l = 3.55, x = s * 0.19; return _mz.set(g.x + x * cy + sy * (0.1 + l * cp), g.gy + 1.8 + l * sp, g.z - x * sy + cy * (0.1 + l * cp)); };
    C.SHELL_V = 640;
    // one barrel, one round, out along the barrels: fuse is what the fuse setter put on it
    C.fireGun = function (g, fuse, o) {
      o = o || {}; const s = g.side = g.side ? 0 : 1, m = C.muzzle(g, s ? 1 : -1), cp = Math.cos(g.pitch), V = C.SHELL_V, j = o.spread || 0.0025;
      const dx = Math.sin(g.yaw) * cp + (rnd() - 0.5) * j, dy = Math.sin(g.pitch) + (rnd() - 0.5) * j, dz = Math.cos(g.yaw) * cp + (rnd() - 0.5) * j;
      C.shell({ x: m.x, y: m.y, z: m.z, vx: dx * V, vy: dy * V, vz: dz * V, fuse: fuse, r: o.r || 22, dmg: o.dmg || 1, team: "city", src: g });
      g.recoil[s] = 1;
      fx.bit(m.x + dx * 0.5, m.y + dy * 0.5, m.z + dz * 0.5, dx * 6, dy * 6, dz * 6, { life: 0.09, s0: 1.0, s1: 2.6, a: 1, heat: 1, heatTau: 0.2, drag: 3 });
      if (rnd() < 0.5) fx.bit(m.x, m.y, m.z, dx * 9, dy * 9, dz * 9, { life: 1.1, s0: 0.7, s1: 3, color: 0x8d8b88, a: 0.28, drag: 2 });
      G.snd.gun(ear(m.x, m.y, m.z)); if (ear(m.x, m.y, m.z) < 14 && micro.shake) micro.shake(0.09);
    };
    /* A CREW LAYING ON SOMETHING: they pick what is near or lit, swing at the
       rate a mount swings, lead it by the shell's own time of flight, and are
       only as good as it is steady: the error shrinks while it flies straight
       and opens when it turns. o: {base, best} m of error, dmg, gap s, max m. */
    const gauss = function () { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * Math.random()); };
    C.lay = function (g, dt, o) {
      const V = C.SHELL_V, far = o.max || 1500; g.cd -= dt; g.look = (g.look || 0) - dt;
      if (!g.mark || !g.mark.up || g.look <= 0) {
        g.look = 1.5; let best = null, bs = 1e9;
        for (const a of G.targets) { if (!a.up || a.team === "city") continue; const d = Math.hypot(a.pos.x - g.x, a.pos.y, a.pos.z - g.z); if (d > far) continue; const q = d - (a.lit || 0) * 700 - (a === g.mark ? 200 : 0); if (q < bs) { bs = q; best = a; } }
        if (best !== g.mark) g.track = 0; g.mark = best;
      }
      const a = g.mark; g.dA = 0; if (!a) { g.pitch += (0.6 - g.pitch) * dt * 0.5; return false; }
      const vx = a.vel.x, vz = a.vel.z, h = Math.atan2(vx, vz), th = Math.abs(G.wrapPi(h - (g.lh == null ? h : g.lh))) / Math.max(dt, 1e-3); g.lh = h;
      g.track = clamp(g.track + dt * (th > 0.09 ? -0.55 : (a.lit || 0) > 0.4 ? 0.22 : 0.075), 0, 1);
      const dx = a.pos.x - g.x, dy = a.pos.y - 1.8, dz = a.pos.z - g.z, D = Math.hypot(dx, dy, dz); let tf = D / V; tf = Math.hypot(dx + vx * tf, dy + a.vel.y * tf, dz + vz * tf) / V;
      const px = dx + vx * tf, py = dy + a.vel.y * tf + SG * 0.5 * tf * tf, pz = dz + vz * tf, wy = Math.atan2(px, pz) + (g.ey || 0), wp = clamp(Math.atan2(py, Math.hypot(px, pz)) + (g.ee || 0), 0.05, 1.48);     // where he thinks it will be
      const m = dt * 1.1, dA = G.wrapPi(wy - g.yaw), dE = wp - g.pitch; g.dA = clamp(dA, -m, m) / Math.max(dt, 1e-3); g.yaw = G.wrapPi(g.yaw + clamp(dA, -m, m)); g.pitch += clamp(dE, -m * 0.7, m * 0.7);
      if (g.burst > 0) { g.rt -= dt; if (g.rt <= 0 && (g.feed == null || g.feed > 0)) { g.rt = 0.15; g.burst--; if (g.feed != null) g.feed--; C.fireGun(g, tf + g.ef, { r: o.r || 21, dmg: o.dmg }); } }
      else if (g.cd <= 0 && Math.abs(dA) < 0.05 && Math.abs(dE) < 0.05 && D < far - 60) { const e = (o.base - o.best * g.track) / Math.max(200, D); g.ey = gauss() * e; g.ee = gauss() * e * 0.6; g.ef = gauss() * e * 0.7; g.burst = o.burst || 5; g.rt = 0.22; g.cd = o.gap + rnd() * 1.3; }
      return true;
    };
    function wreckGun(g, by) {
      if (!g.ok) return; g.ok = false; g.by = by; if (by === "you") C.log.you.guns++;
      const M = g.M; M.yaw.rotation.z = 0.34; M.yaw.position.y -= 0.35; M.pitch.rotation.x = 0.42;
      const dead = new THREE.MeshLambertMaterial({ color: 0x0c0b0a }); M.yaw.traverse(function (o) { if (o.isMesh) o.material = dead; });
      fireAt(g.x, 1.5, g.z, 0.45, { fuel: 24 }); for (const f of HEAR4) f(g, by);
    }
    const HEAR4 = []; C.onGun = function (fn) { HEAR4.push(fn); };
    C.wreckGun = wreckGun;

    // ============================================================ SEARCHLIGHTS
    const beamGeo = (function () { const g = new THREE.CylinderGeometry(26, 0.9, 1500, 18, 6, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 750); const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = Math.pow(1 - clamp(p.getZ(i) / 1500, 0, 1), 1.6); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; })();
    (function () {
      const base = merge([cyl(0.9, 1.0, 0.3, 0, 0.35, 0, 0x33382f, null, 14), box(2.4, 0.25, 1.4, 0, 0.18, 0, 0x33382f), cyl(0.34, 0.34, 0.2, -1.1, 0.34, 0.7, 0x17181a, "x"), cyl(0.34, 0.34, 0.2, 1.1, 0.34, 0.7, 0x17181a, "x"), box(0.1, 1.3, 0.3, -0.92, 1.1, 0, 0x3d4338), box(0.1, 1.3, 0.3, 0.92, 1.1, 0, 0x3d4338)]);
      const drum = merge([cyl(0.82, 0.82, 0.75, 0, 0, 0, 0x3d4338, "z", 18), cyl(0.3, 0.5, 0.3, 0, 0, -0.5, 0x2c302a, "z", 12)]), lens = new THREE.CircleGeometry(0.76, 22);
      const m = 13; for (const s of [[R.minX - m, R.minZ - m], [R.maxX + m, R.minZ - m], [R.minX - m, R.maxZ + m], [R.maxX + m - 1, R.maxZ + m]]) {
        const root = new THREE.Group(); root.position.set(s[0], groundAt(s[0], s[1]), s[1]); CBZ.scene.add(root); const yaw = new THREE.Group(); root.add(yaw); mesh(base, matV, yaw);
        const pit = new THREE.Group(); pit.position.y = 1.65; yaw.add(pit); const dm = mesh(drum, matV, pit);
        const lm = new THREE.MeshBasicMaterial({ color: 0x20242a, fog: false }), le = mesh(lens, lm, pit, 0, 0, 0.385); le.castShadow = false;
        const bm = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, vertexColors: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
        const beam = new THREE.Mesh(beamGeo, bm); beam.renderOrder = 5; beam.visible = false; beam.frustumCulled = false; pit.add(beam);
        C.lights.push({ i: C.lights.length, x: s[0], z: s[1], pos: new THREE.Vector3(s[0], 1.7, s[1]), root: root, yaw: yaw, pit: pit, lens: lm, beam: beam, bm: bm, drum: dm, ok: true, on: false, k: 0, a: rnd() * 6, e: 0.9, ph: rnd() * 6, mark: null, hold: 0, err: 9 });
      }
    })();
    function wreckLight(l) { l.ok = false; l.on = false; l.beam.visible = false; l.yaw.rotation.z = 0.5; l.pit.rotation.x = 0.7; fireAt(l.x, 1, l.z, 0.35, { fuel: 20 }); G.snd.glass(ear(l.x, 1, l.z)); }
    const wrap = G.wrapPi;
    /* A LIGHT SWEEPS UNTIL SOMETHING CROSSES IT. It finds what comes within a
       few degrees of where it is already pointing, or what another beam is
       already holding. The man on it follows what he saw a second ago: fly
       straight and he sits on you, turn hard and he is shining where you would
       have been, and once he has lost you he has to look for you again. */
    function stepLights(dt) {
      let held = null; for (const l of C.lights) if (l.hold > 0.6 && l.mark && l.mark.up) held = l.mark;
      for (const l of C.lights) {
        const want = l.on && l.ok && POWER.ok; l.k += ((want ? 1 : 0) - l.k) * Math.min(1, dt * (want ? 1.3 : 3));
        l.beam.visible = l.k > 0.03; l.bm.opacity = 0.2 * l.k * (want ? 1 : 0.6 + 0.4 * Math.sin(l.ph * 40)); l.lens.color.setScalar(0.12 + 0.88 * l.k);
        if (!l.ok) continue;
        l.ph += dt;
        let ta, te;
        l.blind = Math.max(0, (l.blind || 0) - dt);
        if (want && l.blind <= 0 && !(l.mark && l.mark.up)) {
          l.mark = null; l.hold = 0;
          for (const a of G.targets) {
            if (!a.up || a.team === "city" || a.pos.y < 60) continue; const dx = a.pos.x - l.x, dy = a.pos.y - 1.7, dz = a.pos.z - l.z, d = Math.hypot(dx, dy, dz); if (d > 1900) continue;
            const off = Math.abs(wrap(Math.atan2(dx, dz) - l.a)) * Math.cos(l.e) + Math.abs(Math.atan2(dy, Math.hypot(dx, dz)) - l.e);
            if (off < 0.11 || (a === held && off < 1.4)) { l.mark = a; l.sx = a.vel.x; l.sz = a.vel.z; l.slip = 0; break; }
          }
        }
        if (want && l.mark) {
          const a = l.mark, q = Math.min(1, dt / 1.2); l.sx += (a.vel.x - l.sx) * q; l.sz += (a.vel.z - l.sz) * q; const rx = a.pos.x - l.x, dy = a.pos.y - 1.7, rz = a.pos.z - l.z, d = Math.hypot(rx, dy, rz), dx = rx + (l.sx - a.vel.x) * 1.1, dz = rz + (l.sz - a.vel.z) * 1.1;
          ta = Math.atan2(dx, dz); te = Math.atan2(dy, Math.hypot(dx, dz));
          l.err = Math.abs(wrap(Math.atan2(rx, rz) - l.a)) * Math.cos(l.e) + Math.abs(Math.atan2(dy, Math.hypot(rx, rz)) - l.e);
          if (l.err < 0.04) { l.hold += dt; l.slip = 0; a.litBy = (a.litBy || 0) + 1; } else { if (l.hold > 0.3) l.slip += dt; if (l.err > 0.16 || d > 2100 || l.slip > 1.1) { l.mark = null; l.hold = 0; l.blind = 3 + rnd() * 3; } }
        } else { ta = l.i * 1.6 + Math.sin(l.ph * 0.31 + l.i) * 1.5; te = 0.85 + Math.sin(l.ph * 0.23 + l.i * 2) * 0.35; }
        const rate = (l.mark ? 0.34 : 0.22) * dt, da = wrap(ta - l.a), de = te - l.e;
        l.a = wrap(l.a + clamp(da * Math.min(1, dt * 4), -rate / Math.max(0.25, Math.cos(l.e)), rate / Math.max(0.25, Math.cos(l.e)))); l.e = clamp(l.e + clamp(de * Math.min(1, dt * 4), -rate, rate), 0.12, 1.55);
        l.yaw.rotation.y = l.a; l.pit.rotation.x = -l.e;
      }
    }

    // ============================================================ THE PEOPLE WHO LIVE HERE
    // thirty of them, each with a front door. What became of them on the first
    // night is read off what became of the door.
    (function () { const mx = (R.minX + R.maxX) / 2, mz = (R.minZ + R.maxZ) / 2, NEAR = LOTS.slice().sort(function (a, b) { return near2(a.cx, a.cz, mx, mz) - near2(b.cx, b.cz, mx, mz); }); for (let i = 0; i < 30 && LOTS.length; i++) { const L = NEAR[Math.floor(Math.pow(CBZ.hash01("home" + i), 1.7) * LOTS.length)];      // (most of them live round the square)
      C.roster.push({ i: i, home: L, f: CBZ.hash01("sex" + i) < 0.5, state: "well" }); } })();
    C.nightfall = function () {
      // a day has gone by: the fires are out or down to smoke, nobody has mended anything
      for (const f of C.fires) { f.h.stop(); if (f.lot) f.lot.fire = null; } C.fires.length = 0;
      let smoke = 0;
      for (const w of C.works) if (!w.ok && smoke < 6) { smoke++; fx.plume(w.x, 2, w.z, { size: w.id === "fuel" ? 0.85 : 0.35, fire: false, color: 0x2a2725 }); }
      for (const L of LOTS) if (isDown(L) && smoke < 6) { smoke++; fx.plume(L.cx, 2, L.cz, { size: 0.3, fire: false, color: 0x3a3632 }); }
      for (const L of LOTS) if (L.burnt < 1) L.burnt = Math.min(L.burnt, 0.55);
      for (const p of C.roster) { const L = p.home; if (isDown(L)) p.state = CBZ.hash01("fate" + p.i + L.hits) < 0.62 ? "dead" : "hurt"; else if (L.hits > 1) p.state = CBZ.hash01("fate" + p.i) < 0.3 ? "dead" : "hurt"; else if (L.hits) p.state = "homeless"; }
      C.first = C.tally();
    };
    C.tally = function () { let st = 0, al = 0; for (const L of LOTS) if (!isDown(L)) st++; for (const p of C.roster) if (p.state !== "dead") al++; return { standing: st, houses: LOTS.length, alive: al, people: C.roster.length, guns: C.guns.filter(function (g) { return g.ok; }).length, power: POWER.ok, water: PUMP.ok, fires: C.fires.length }; };

    let slow = 0;
    C.step = function (dt) {
      C.clock += dt;
      stepBombs(dt); stepShells(dt); stepLights(dt); stepWorks(dt); stepMains(dt); stepFires(dt); stepCaves(dt);
      if ((slow -= dt) <= 0) { slow = 0.5; for (const L of LOTS) if (!L.down && L.rec && L.rec._down) isDown(L); }
      for (const g of C.guns) { g.recoil[0] = Math.max(0, g.recoil[0] - dt * 7); g.recoil[1] = Math.max(0, g.recoil[1] - dt * 7); if (g.ok) C.pose(g); }
    };
    return C;
  };
})();

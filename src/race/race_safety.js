/* ============================================================
   race/race_safety.js — WHO COMES WHEN IT GOES WRONG.

   race_officials.js decides where the pace car, the two safety trucks, the
   two wreckers, the sweeper and the ambulance are and how far the help at
   each wreck has got. This draws them, and the people who get out of them:

     two men off the safety truck: one to the window (net down, an arm for
       the driver), one to the hood with an extinguisher if it smokes, or
       round the car with a broom if it does not
     the driver, out through the window the only way there is: up on to the
       sill with his back to the track, legs round, down. Then he is himself:
       he throws his helmet at the roof of the car that did it when it comes
       by behind the pace car, or he waves the helmet at the stands, or he
       sits down on the grass with his head in his hands and is walked to the
       ambulance
     the wrecker's man, who hooks the end that is nearer
     a wheel that has come off a car: it rolls, bounces, finds the low side
       of the banking and lies down somewhere. If that is on the track, that
       is a yellow, and a man goes for it, as he does for a bumper: into the
       back of the truck with it

   A man here is an actor (race_people.js T.actor): always somewhere, in a
   whole body only when you are near enough to tell. Wheels, doors and lamps
   are one draw each for all seven vehicles.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const HALF = Math.PI / 2, G = 9.81;
  R.safety = { build };

  // ---- the vehicles: a hull of sections nose to tail ------------------------------------------
  /* secs: [z, bottom, belt, top, half width, half width at the top];
     skins[i] = [side above the belt, top] between i and i+1 */
  function hull(me, secs, skins, col) {
    const ring = (q) => { const [z, a, b, t, w, wt] = q; return [[w * 0.94, a, z], [w, a + 0.12, z], [w, b, z], [wt, t, z]]; };
    for (let i = 0; i < secs.length - 1; i++) {
      const A = ring(secs[i]), B = ring(secs[i + 1]), sk = skins[i] || [col, col];
      for (const s of [1, -1]) {
        const m = (p) => [p[0] * s, p[1], p[2]];
        for (let k = 0; k < 3; k++) me.quad(m(A[k]), m(B[k]), m(B[k + 1]), m(A[k + 1]), k === 2 ? sk[0] : col, [s, k === 2 ? 0.3 : 0, 0]);
      }
      me.quad([-A[3][0], A[3][1], A[3][2]], [A[3][0], A[3][1], A[3][2]], [B[3][0], B[3][1], B[3][2]], [-B[3][0], B[3][1], B[3][2]], sk[1], [0, 1, (B[3][1] - A[3][1]) * 0.6]);
      me.quad([-A[0][0], A[0][1], A[0][2]], [A[0][0], A[0][1], A[0][2]], [B[0][0], B[0][1], B[0][2]], [-B[0][0], B[0][1], B[0][2]], [0.05, 0.05, 0.06], [0, -1, 0]);
    }
    for (const [q, d] of [[secs[0], 1], [secs[secs.length - 1], -1]]) { const A = ring(q); for (let k = 0; k < 3; k++) me.quad([-A[k][0], A[k][1], A[k][2]], [A[k][0], A[k][1], A[k][2]], [A[k + 1][0], A[k + 1][1], A[k + 1][2]], [-A[k + 1][0], A[k + 1][1], A[k + 1][2]], col, [0, 0, d]); }
  }
  const FRONT = 1.72, REAR = -1.62, TR = 0.4;                                        // the axles, a truck's tire
  function chassis(me, c, col, back, glass) {                                        // the front of all of them: hood, cab
    const dk = c(0x15171b);
    hull(me, [[2.82, 0.5, 0.92, 0.94, 0.93, 0.9], [2.72, 0.42, 1.02, 1.05, 0.98, 0.93], [1.36, 0.42, 1.08, 1.13, 0.98, 0.92], [0.76, 0.42, 1.1, 1.86, 0.98, 0.79], [-0.55, 0.42, 1.1, 1.88, 0.98, 0.79], [-0.76, 0.42, 1.1, 1.12, 0.98, 0.93], [back, 0.46, 1.08, 1.09, 0.98, 0.96]],
      [null, null, [col, glass], [glass, col], [col, glass], null], col);
    me.box(0, 0.5, 2.8, 1.9, 0.2, 0.14, 0, c(0x9aa0a8)); me.box(0, 0.76, 2.82, 1.1, 0.16, 0.04, 0, dk);                                                   // bumper, grille
    for (const s of [1, -1]) { me.box(s * 0.74, 0.76, 2.81, 0.26, 0.16, 0.05, 0, c(0xfff6dc)); me.box(s * 0.97, 0.42, 0.1, 0.06, 0.06, 1.7, 0, dk); me.box(s * 1.08, 1.2, 0.78, 0.16, 0.2, 0.08, 0, dk); me.box(s * 0.975, 0.66, back + 0.06, 0.05, 0.22, 0.08, 0, c(0xd8231c)); }
    for (const s of [1, -1]) for (const z of [FRONT, REAR]) me.boxv([s * 0.965, 0.6, z], [0.025, 0, 0], [0, 0.26, 0], [0, 0, 0.5], dk);                  // the arches
  }
  const BODY = {
    truck(me, c) {                                                                    // a pickup: boxes, cones, a water tank
      const w = c(0xeceeea), r = c(0xd8641a), dk = c(0x1d2026), al = c(0xaeb4bc); chassis(me, c, w, -2.82, c(0x10151c));
      for (const s of [1, -1]) { me.box(s * 0.99, 0.68, 0.1, 0.015, 0.18, 5.0, 0, r); me.box(s * 0.86, 1.09, -1.8, 0.2, 0.34, 1.9, 0, al); }
      me.box(0, 1.09, -1.0, 1.44, 0.42, 0.44, 0, al); me.box(0.24, 1.09, -1.72, 0.86, 0.5, 0.8, 0, c(0xc22a22)); for (let k = 0; k < 3; k++) { me.box(-0.45, 1.1 + k * 0.1, -2.42, 0.34 - k * 0.08, 0.1, 0.34 - k * 0.08, 0, r); }
      me.box(0, 1.9, 0.12, 1.2, 0.05, 0.34, 0, dk);
    },
    wrecker(me, c) {                                                                  // a short bed, a mast, the arm is its own piece
      const y = c(0xe8b21c), dk = c(0x1d2026), al = c(0x8d939b); chassis(me, c, y, -2.7, c(0x10151c));
      for (const s of [1, -1]) { me.box(s * 0.99, 0.72, 0.1, 0.015, 0.1, 5.0, 0, dk); me.box(s * 0.8, 1.09, -1.7, 0.34, 0.3, 1.7, 0, al); me.beam([s * 0.3, 1.1, -1.05], [0, 2.02, -2.35], 0.06, dk, 6); me.beam([s * 0.38, 1.1, -2.3], [0, 2.02, -2.35], 0.05, dk, 6); }
      me.box(0, 1.09, -1.3, 0.7, 0.34, 0.6, 0, dk); me.box(0, 1.9, 0.12, 1.2, 0.05, 0.34, 0, dk);
    },
    sweeper(me, c) {
      const w = c(0xeceeea), g = c(0x2f6e3a), dk = c(0x1d2026); chassis(me, c, w, -2.7, c(0x10151c));
      hull(me, [[-0.86, 1.0, 1.9, 2.18, 1.0, 0.9], [-2.1, 1.0, 1.95, 2.24, 1.0, 0.9], [-2.95, 0.72, 1.3, 1.6, 1.0, 0.92]], [null, null], g); me.box(0, 0.16, -0.5, 1.8, 0.24, 0.3, 0, dk); me.box(0, 1.9, 0.12, 1.2, 0.05, 0.34, 0, dk);
    },
    ambulance(me, c) {
      const w = c(0xf2f3f1), r = c(0xc9281f), dk = c(0x1d2026), gl = c(0x10151c); chassis(me, c, w, -2.7, gl);
      hull(me, [[-0.6, 0.5, 2.3, 2.48, 1.02, 0.94], [-3.0, 0.5, 2.3, 2.48, 1.02, 0.94]], [null], w);
      for (const s of [1, -1]) { me.box(s * 1.03, 1.02, -1.8, 0.015, 0.24, 2.4, 0, r); me.box(s * 0.99, 0.72, 1.1, 0.015, 0.18, 3.0, 0, r); me.box(s * 1.03, 1.5, -1.4, 0.012, 0.42, 0.7, 0, gl); }
      for (const s of [1, -1]) me.box(s * 0.48, 1.45, -3.005, 0.6, 0.5, 0.012, 0, gl); me.box(0, 0.5, -3.01, 0.02, 1.7, 0.02, 0, dk);
    },
  };

  /* o: { THREE, core, officials, world (what lies on the track), entries, liveries, scene, fx, sound(name,x,y,z,gain), cheer(s), hit(e, foe) } */
  function build(o) {
    const THREE = o.THREE, core = o.core, O = o.officials, PPL = R.people, fx = o.fx, D = core.DIMS, parts = o.world, sound = o.sound || function () {}, geo = PPL.geo, cyl = PPL.cyl;
    const group = new THREE.Group(); group.name = "safety"; o.scene.add(group);
    const VEH = O.veh, NV = VEH.length;

    const meshes = VEH.map((v) => { const m = new THREE.Mesh(geo("veh_" + v.kind, BODY[v.kind]), PPL.propMat()); m.name = v.kind; m.rotation.order = "YXZ"; group.add(m); return m; });
    const tires = PPL.pool(geo("truckTire", (me, c) => {
      const rub = c(0x1a1a1c), rim = c(0xb4bac2); cyl(me, [-0.14, 0, 0], [0.12, 0, 0], TR, TR, rub, 14); cyl(me, [0.12, 0, 0], [0.14, 0, 0], TR, TR * 0.92, rub, 14); cyl(me, [0.13, 0, 0], [0.146, 0, 0], 0.24, 0.24, rim, 12); cyl(me, [0.14, 0, 0], [0.18, 0, 0], 0.08, 0.06, c(0x55595f), 8);
      for (let k = 0; k < 6; k++) { const t = k / 6 * 6.2832; me.boxv([0.149, Math.sin(t) * 0.16, Math.cos(t) * 0.16], [0.004, 0, 0], [0, 0.032, 0], [0, 0, 0.032], c(0x2a2c31)); }
    }), NV * 4, null, group);
    const doors = PPL.pool(geo("truckDoor", (me, c) => { const w = c(0xe4e6e2); me.boxv([0, 0.8, -0.6], [0.022, 0, 0], [0, 0.32, 0], [0, 0, 0.6], w); me.boxv([-0.07, 1.42, -0.6], [0.012, 0.0, 0], [0.07, 0.32, 0], [0, 0, 0.56], c(0x10151c)); me.boxv([0.03, 0.98, -1.08], [0.012, 0, 0], [0, 0.018, 0], [0, 0, 0.07], c(0x2a2c31)); }), NV * 2, null, group);
    const brushes = PPL.pool(geo("brush", (me, c) => { cyl(me, [0, 0, 0], [0, 0.12, 0], 0.42, 0.24, c(0x2f3a22), 12); for (let k = 0; k < 8; k++) { const t = k / 8 * 6.2832; me.boxv([Math.cos(t) * 0.33, 0.05, Math.sin(t) * 0.33], [Math.cos(t) * 0.1, 0, Math.sin(t) * 0.1], [0, 0.015, 0], [-Math.sin(t) * 0.02, 0, Math.cos(t) * 0.02], c(0xb8a24a)); } }), 2, null, group);
    const arms = PPL.pool(geo("wreckerArm", (me, c) => { const dk = c(0x2a2c31), al = c(0x9aa0a8); me.beam([0, 0, 0], [0, -0.2, 2.35], 0.075, al, 6); me.boxv([0, -0.22, 2.4], [0.72, 0, 0], [0, 0.05, 0], [0, 0, 0.06], dk); for (const s of [1, -1]) me.boxv([s * 0.6, -0.22, 2.62], [0.06, 0, 0], [0, 0.035, 0], [0, 0, 0.24], dk); }), 2, null, group);
    const strapG = geo("strap", (me, c) => cyl(me, [0, 0, 0], [0, 0, 1], 0.014, 0.014, c(0x565b62), 5)), straps = PPL.pool(strapG, 4, null, group);
    const brooms = PPL.pool(PPL.prop.broom(), 2, null, group), bottles = PPL.pool(geo("extinguisher", (me, c) => { cyl(me, [0, 0, 0], [0, 0.42, 0], 0.075, 0.075, c(0xd3271f), 10); cyl(me, [0, 0.42, 0], [0, 0.47, 0], 0.07, 0.03, c(0xd3271f), 10); me.box(0, 0.47, 0.02, 0.03, 0.05, 0.12, 0, c(0x1d2026)); }), 2, null, group);
    const loosePool = PPL.pool(PPL.prop.wheel(), 6, null, group);
    // the lamps: amber on the roofs, and a glow that carries at night
    const lampGeo = new THREE.BoxGeometry(0.5, 0.11, 0.2), lampMat = new THREE.MeshBasicMaterial({ toneMapped: false }), lamps = PPL.pool(lampGeo, (NV + 1) * 2, lampMat, group);
    lamps.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((NV + 1) * 6).fill(0.1), 3);
    const glowN = (NV + 1) * 2, gp = new Float32Array(glowN * 3), gc = new Float32Array(glowN * 3), gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.BufferAttribute(gp, 3)); gg.setAttribute("color", new THREE.BufferAttribute(gc, 3));
    const gcv = document.createElement("canvas"); gcv.width = gcv.height = 64; { const x = gcv.getContext("2d"), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, "rgba(255,255,255,1)"); q.addColorStop(0.25, "rgba(255,255,255,.35)"); q.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = q; x.fillRect(0, 0, 64, 64); }
    const glow = new THREE.Points(gg, new THREE.PointsMaterial({ size: 3.4, map: new THREE.CanvasTexture(gcv), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.frustumCulled = false; glow.renderOrder = 21; group.add(glow);
    const POOLS = [tires, doors, brushes, arms, straps, brooms, bottles, loosePool, lamps];

    // ---- the pace car: one of the same cars, white, with a bar of lamps on it --------------------------
    const pc = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, wheels: [0, 1, 2, 3].map(() => ({ spin: 0, steer: 0, compress: 0, slip: 0, brakeHeat: 0 })), damage: { front: 0, rear: 0, left: 0, right: 0, aero: 0, engine: 0 }, fx: { sparks: 0, backfire: 0, impact: null } };
    const pace = R.car.build(THREE, { number: 1, quality: o.quality, livery: { sponsor: "BULLRING", sub: "SPEEDWAY", base: "#f1f1ee", accent: "#f0a01c", trim: "#141414", num: "#141414", numStroke: "#f1f1ee", scheme: 2, number: 1, seed: 1, suitHex: 0x23252a, helmHex: 0xf0a01c } });
    pace.group.name = "pace car"; o.scene.add(pace.group);

    // ---- one vehicle's frame -------------------------------------------------------------------------------
    const F = VEH.map(() => ({ x: 0, y: 0, z: 0, f: [0, 0, 1], l: [1, 0, 0], u: [0, 1, 0], doorL: 0, doorR: 0, wantL: 0, wantR: 0, yaw: 0 }));
    const _n = {}, _m = new THREE.Matrix4();
    function ground(x, z, hint) { const n = core.nearest(x, z, hint, _n); return Math.max(0, core.surfaceY(n.s, Math.min(n.u, D.WALL_U))) + (n.u < D.APRON_IN ? 0.02 : 0); }
    function stand(v, k) {                                                               // on its four wheels, whatever is under them
      const f = F[k], s = Math.sin(v.yaw), c = Math.cos(v.yaw); f.x = v.x; f.z = v.z; f.yaw = v.yaw;
      const yf = ground(v.x + s * FRONT, v.z + c * FRONT, v.s), yr = ground(v.x + s * REAR, v.z + c * REAR, v.s), yl = ground(v.x + c * 0.8, v.z - s * 0.8, v.s), yg = ground(v.x - c * 0.8, v.z + s * 0.8, v.s);
      const pitch = Math.atan2(yf - yr, FRONT - REAR), roll = Math.atan2(yl - yg, 1.6); f.y = (yf + yr + yl + yg) / 4;
      const m = meshes[k]; m.position.set(f.x, f.y, f.z); m.rotation.set(-pitch, v.yaw, roll); m.updateMatrix(); const E = m.matrix.elements;
      f.l[0] = E[0]; f.l[1] = E[1]; f.l[2] = E[2]; f.u[0] = E[4]; f.u[1] = E[5]; f.u[2] = E[6]; f.f[0] = E[8]; f.f[1] = E[9]; f.f[2] = E[10];
    }
    const _o = { x: 0, y: 0, z: 0 };
    const on = (f, x, y, z, out) => { out = out || _o; out.x = f.x + f.l[0] * x + f.u[0] * y + f.f[0] * z; out.y = f.y + f.l[1] * x + f.u[1] * y + f.f[1] * z; out.z = f.z + f.l[2] * x + f.u[2] * y + f.f[2] * z; return out; };
    let clock = 0;
    function lampPair(i, p, q, f, u, lit, blue) {
      const C = lamps.mesh.instanceColor.array, a = lit ? (Math.sin(clock * 15 + i) > 0 ? 1 : 0.12) : 0.08, b = lit ? (Math.sin(clock * 15 + i) > 0 ? 0.12 : 1) : 0.08;
      for (let k = 0; k < 2; k++) {
        const P = k ? q : p, v = k ? b : a, j = i * 2 + k; lamps.set(j, P.x, P.y, P.z, f[0], f[1], f[2], u[0], u[1], u[2]);
        C[j * 3] = v; C[j * 3 + 1] = v * (blue && k ? 0.1 : blue ? 0.06 : 0.56); C[j * 3 + 2] = v * (blue && k ? 0.05 : blue ? 0.05 : 0.04);
        gp[j * 3] = P.x; gp[j * 3 + 1] = P.y + 0.05; gp[j * 3 + 2] = P.z; const w = lit && v > 0.5 ? 0.75 : 0; gc[j * 3] = C[j * 3] * w; gc[j * 3 + 1] = C[j * 3 + 1] * w; gc[j * 3 + 2] = C[j * 3 + 2] * w;
      }
    }
    const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 }, UPV = [0, 1, 0];
    function vehicles(dt, camera) {
      let br = 0, ar = 0;
      VEH.forEach((v, k) => {
        const f = F[k], m = meshes[k], moved = f.lx !== v.x || f.lz !== v.z || f.lw !== v.yaw; if (moved || f.set == null) { stand(v, k); f.lx = v.x; f.lz = v.z; f.lw = v.yaw; f.set = 1; }
        const far = Math.hypot(camera.position.x - v.x, camera.position.z - v.z) > 420; m.visible = !far;
        const w = v.spin, cs = Math.cos(w), sn = Math.sin(w), l = f.l, u = f.u, ff = f.f;
        for (let i = 0; i < 4; i++) {
          const s = i & 1 ? -1 : 1, z = i < 2 ? FRONT : REAR; on(f, s * 0.86, TR, z, _a);
          // (the wheel's outer face is its +x: for the right side it goes round the other way)
          const fx_ = ff[0] * cs - u[0] * sn, fy = ff[1] * cs - u[1] * sn, fz = ff[2] * cs - u[2] * sn, ux = u[0] * cs + ff[0] * sn, uy = u[1] * cs + ff[1] * sn, uz = u[2] * cs + ff[2] * sn;
          if (far) tires.hide(k * 4 + i); else if (s > 0) tires.set(k * 4 + i, _a.x, _a.y, _a.z, fx_, fy, fz, ux, uy, uz); else tires.set(k * 4 + i, _a.x, _a.y, _a.z, -fx_, -fy, -fz, ux, uy, uz);
        }
        f.doorL += clamp(f.wantL - f.doorL, -2.4 * dt, 3.4 * dt); f.doorR += clamp(f.wantR - f.doorR, -2.4 * dt, 3.4 * dt); f.wantL = f.wantR = 0;
        for (const s of [1, -1]) {                                                       // hinged at the front edge
          const a = (s > 0 ? f.doorL : f.doorR) * 1.12, c = Math.cos(a), q = Math.sin(a) * s; on(f, s * 0.985, 0, 0.7, _a); const j = k * 2 + (s > 0 ? 0 : 1);
          if (far) doors.hide(j); else if (s > 0) doors.set(j, _a.x, _a.y, _a.z, ff[0] * c - l[0] * q, ff[1] * c - l[1] * q, ff[2] * c - l[2] * q, u[0], u[1], u[2]); else doors.set(j, _a.x, _a.y, _a.z, ff[0] * c - l[0] * q, ff[1] * c - l[1] * q, ff[2] * c - l[2] * q, u[0], u[1], u[2]);
        }
        const hi = v.kind === "ambulance" ? 2.54 : 1.99, lz = v.kind === "ambulance" ? -0.75 : 0.12; on(f, 0.36, hi, lz, _a); on(f, -0.36, hi, lz, _b); lampPair(k, _a, _b, ff, u, v.lights, v.kind === "ambulance");
        if (v.kind === "sweeper") {
          v._br = (v._br || 0) + (v.brush ? 14 : 0) * dt; v._dn = lerp(v._dn || 0, v.brush ? 1 : 0, Math.min(1, 4 * dt));
          for (const s of [1, -1]) { on(f, s * 0.86, 0.34 - 0.32 * v._dn, 2.5, _a); brushes.set(br++, _a.x, _a.y, _a.z, Math.cos(v._br * s), 0, Math.sin(v._br * s), u[0], u[1], u[2]); if (v.brush && fx && Math.random() < dt * 16) fx.dust(_a.x, _a.y + 0.05, _a.z, ff[0] * 2 + l[0] * s, ff[2] * 2 + l[2] * s); }
        }
        if (v.kind === "wrecker") { const r = v.job && v.job.st ? v.job : null, up = r && (r.st === "tow" || r.st === "sweep") ? r.lift || 0 : 0, dn = r && r.st === "hook" ? smooth(r.at / 1.2) : 0; v._arm = lerp(v._arm == null ? 0.1 : v._arm, r && r.st === "hook" ? lerp(0.05, -0.16, dn) : up ? lerp(-0.16, 0, up) : 0.06, Math.min(1, 4 * dt)); on(f, 0, 0.62, -1.9, _a); const t = v._arm; arms.set(ar++, _a.x, _a.y, _a.z, -ff[0] * Math.cos(t) + u[0] * Math.sin(t), -ff[1] * Math.cos(t) + u[1] * Math.sin(t), -ff[2] * Math.cos(t) + u[2] * Math.sin(t), u[0], u[1], u[2]); }
      });
      // the pace car
      const P = O.pace; pc.pos.x = P.x; pc.pos.z = P.z; pc.yaw = P.yaw; pc.speed = P.v; const s = Math.sin(P.yaw), c = Math.cos(P.yaw), yl = ground(P.x + c * 0.8, P.z - s * 0.8, P.s), yr = ground(P.x - c * 0.8, P.z + s * 0.8, P.s); pc.pos.y = (yl + yr) / 2; pc.roll = Math.atan2(yl - yr, 1.6); pc.vel.x = s * P.v; pc.vel.z = c * P.v;
      for (const w of pc.wheels) w.spin = P.spin; pace.update(pc, dt, camera, false);
      const e = pace.group.matrix.elements, ff = [e[8], e[9], e[10]], u = [e[4], e[5], e[6]], at = (x, y, z, q) => { q.x = e[0] * x + e[4] * y + e[8] * z + e[12]; q.y = e[1] * x + e[5] * y + e[9] * z + e[13]; q.z = e[2] * x + e[6] * y + e[10] * z + e[14]; return q; };
      lampPair(NV, at(0.32, 1.36, -0.42, _a), at(-0.32, 1.36, -0.42, _b), ff, u, P.lights, false);
      lamps.mesh.instanceColor.needsUpdate = true; gg.attributes.position.needsUpdate = true; gg.attributes.color.needsUpdate = true;
    }

    // ---- the men who ride in them ----------------------------------------------------------------------------
    const crew = [], byV = new Map();
    VEH.forEach((v, k) => {
      const list = []; const add = (job, side) => { const A = PPL.actor(); A.job = job; A.slot = k & 1; A.v = v; A.vk = k; A.side = side; A.mode = "in"; A.k = 0; A.vis = false; A.seed = (k * 7 + list.length * 3) % 10 / 10; crew.push(A); list.push(A); };
      if (v.kind === "truck") { add("lead", 1); add("second", -1); } else if (v.kind === "wrecker") add("hook", 1); else if (v.kind === "ambulance") add("medic", 1);
      byV.set(v, list);
    });
    const rigs = []; let rigsWanted = false;
    function castCrew() {                                                                 // four bodies are enough for whoever is near you
      if (rigsWanted) return; rigsWanted = true; let n = 0;
      const one = () => { const M = PPL.man({ role: "worker", variant: 60 + n, parent: group, uniform: { legs: 0xd8641a, torso: 0xd8641a, arms: 0xd8641a, collar: 0x1d2026, shoes: 0x16181c, belt: 0x1d2026, cap: n === 3 ? 0xf2f2ee : 0xeceeea, capKind: "hardhat" } }); if (M) { M.vis = false; M.g.visible = false; M.owner = null; rigs.push(M); } if (++n < 4) setTimeout(one, 60); };
      one();
    }
    const _w = { x: 0, z: 0 }, blocks = [];
    function walk(A, x, z, dt, v, face) {                                                  // there, round the cars and trucks in between
      PPL.way(A, x, z, blocks, _w); const last = _w.x === x && _w.z === z;
      return PPL.go(A, _w.x, _w.z, dt, { v: v || 2.6, face: last ? face : null }) && last;
    }
    const rest = (A) => { A.still = false; A.kneel = A.squat = A.lean = A.twist = A.tuck = A.nod = A.turn = 0; };
    function out(A, dt) {                                                                  // the door, the step down
      const f = F[A.vk]; if (A.side > 0) f.wantL = 1; else f.wantR = 1;
      if (A.mode === "in") { A.mode = "step"; A.k = -0.3; on(f, A.side * 0.45, 0, 0.1, _a); A.put(_a.x, ground(_a.x, _a.z), _a.z, f.yaw + A.side * HALF); }
      A.k += dt / 0.55; const k = clamp(A.k, 0, 1); on(f, A.side * lerp(0.45, 1.55, smooth(k)), 0, 0.12, _a); A.x = _a.x; A.z = _a.z; A.y = ground(A.x, A.z, A.v.s) + 0.42 * (1 - smooth(k * 1.4 - 0.3)); A.yaw = f.yaw + A.side * HALF; A.vis = A.k > 0; A.squat = k < 0.7 ? 0.45 : 0.2; A.lean = 0.3 * (1 - k); A.act = "walk";
      if (A.k >= 1) { A.mode = "out"; rest(A); }
      return false;
    }
    function back(A, dt, v) {                                                              // and up into it again
      const f = F[A.vk]; if (A.mode === "in") return true;
      if (A.mode !== "board") { on(f, A.side * 1.6, 0, 0.14, _a); if (Math.hypot(A.x - _a.x, A.z - _a.z) < 3) { if (A.side > 0) f.wantL = 1; else f.wantR = 1; } A.act = "walk"; rest(A); if (walk(A, _a.x, _a.z, dt, v || 2.6, f.yaw - A.side * HALF)) { A.mode = "board"; A.k = 0; } A.y = ground(A.x, A.z, A.v.s); return false; }
      if (A.side > 0) f.wantL = 1; else f.wantR = 1; A.k += dt / 0.6; const k = clamp(A.k, 0, 1); on(f, A.side * lerp(1.55, 0.42, smooth(k)), 0, 0.12, _a); A.x = _a.x; A.z = _a.z; A.y = ground(A.x, A.z, A.v.s) + 0.42 * smooth(k * 1.6); A.yaw = f.yaw - A.side * HALF; A.squat = 0.4 * k; A.lean = 0.3; A.reach(A.side > 0 ? "r" : "l", A.side > 0 ? -0.3 : 0.3, 1.5, 0.35, 0, 0, -1, 0, 1, 0, "grip", true);
      if (A.k >= 1) { A.mode = "in"; A.vis = false; return true; }
      return false;
    }

    // ---- the driver getting out --------------------------------------------------------------------------------
    /* hips in the car's own frame (x left, y up from the ground, z ahead), the
       way he faces against the car's nose, the back, the legs. He comes out
       backward: hips on the sill, roof in his hands, then the legs. */
    const OUT = [
      [0.00, { x: 0.28, y: 0.46, z: -0.42, yaw: 0, lean: -0.3, tl: 1.35, sl: 1.0, tr: 1.35, sr: 1.0, hands: 0 }],
      [0.45, { x: 0.36, y: 0.6, z: -0.36, yaw: -1.1, lean: -0.75, tl: 1.3, sl: 1.3, tr: 1.2, sr: 1.3, hands: 1 }],
      [1.05, { x: 0.8, y: 0.93, z: -0.34, yaw: -1.57, lean: -0.95, tl: 1.5, sl: 1.5, tr: 1.45, sr: 1.4, hands: 1 }],
      [1.45, { x: 0.9, y: 0.98, z: -0.34, yaw: -1.57, lean: -0.1, tl: 1.5, sl: 1.45, tr: 1.5, sr: 1.45, hands: 1 }],
      [1.75, { x: 0.9, y: 0.98, z: -0.34, yaw: -1.57, lean: 0.12, tl: 1.5, sl: 1.45, tr: 1.5, sr: 1.45, hands: 1 }],
      [2.15, { x: 0.94, y: 1.0, z: -0.36, yaw: -0.4, lean: -0.25, tl: 1.95, sl: 1.9, tr: 1.6, sr: 1.6, hands: 1 }],
      [2.5, { x: 0.98, y: 0.98, z: -0.36, yaw: 1.2, lean: 0.05, tl: 1.45, sl: 1.3, tr: 1.8, sr: 1.8, hands: 0.6 }],
      [2.8, { x: 1.16, y: 0.86, z: -0.36, yaw: 1.57, lean: 0.3, tl: 0.75, sl: 0.7, tr: 0.85, sr: 0.9, hands: 0 }],
      [3.05, { x: 1.36, y: 0.7, z: -0.36, yaw: 1.57, lean: 0.5, tl: 0.75, sl: 1.1, tr: 0.75, sr: 1.1, hands: 0 }],
      [3.3, { x: 1.42, y: 0.92, z: -0.36, yaw: 1.57, lean: 0.08, tl: 0.0, sl: 0.05, tr: 0.0, sr: 0.05, hands: 0 }],
    ];
    const _k = {};
    const men = new Map();                                                                 // rescue -> the driver
    const hex = (c) => (typeof c === "string" ? parseInt(c.slice(1), 16) : c);
    function driverOf(r) {
      let A = men.get(r); if (A) return A;
      const L = o.liveries[r.e.i], base = hex(L.base), acc = hex(L.accent); A = PPL.actor(); A.job = "driver"; A.L = L; A.vis = false; A.mode = "in"; A.seed = (r.e.i % 7) / 7; A.base = base; A.acc = acc; A.body = null; A.lid = null; A.hold = 0; A.fly = null; men.set(r, A);
      A.body = PPL.man({ role: "worker", variant: 80 + r.e.i, parent: group, uniform: { legs: base, torso: base, arms: base, collar: acc, shoes: 0x16181c, belt: acc, cap: acc, capKind: "race" } }); if (A.body) { A.body.vis = false; A.body.g.visible = false; A.lid = PPL.helmet(A.body, acc, base); }
      return A;
    }
    const carP = (c, x, z, out) => { const a = Math.cos(c.yaw), s = Math.sin(c.yaw); out.x = c.pos.x + a * x + s * z; out.z = c.pos.z - s * x + a * z; return out; };
    function drive(r, dt) {
      const A = driverOf(r), c = r.e.car, h = r.help || 0, H = O.HELP, V = r.e.visual; rest(A); A.act = "say";
      if (r.driver === "in" && h <= 0) { A.vis = false; return A; }
      if (r.driver === "in") { return A; }                                                // (sat there while the man takes his net down)
      if (!A.gotOut) { A.gotOut = true; A.vis = true; A.mode = "out"; if (V) V.setDriver(false); A.c0 = { yaw: c.yaw, pos: { x: c.pos.x, y: c.pos.y, z: c.pos.z } }; }
      const C0 = A.c0, t = h - H.window;
      if (t < 3.3) {
        const k = PPL.keys(OUT, t, _k), hip = A.body ? PPL.hip(A.body) : 0.9; carP(C0, k.x, k.z, _a); A.x = _a.x; A.z = _a.z; A.y = C0.pos.y + k.y - hip; A.yaw = C0.yaw + k.yaw; A.still = true; A.lean = k.lean; A.act = "sit";
        A.leg("l", k.tl, 0.08, k.sl); A.leg("r", k.tr, 0.08, k.sr);
        if (k.hands > 0.4) for (const q of [1, -1]) { carP(C0, 0.6, k.z + q * 0.27, _a); A.reach(Math.cos(k.yaw + HALF) * q > 0 ? "l" : "r", _a.x, C0.pos.y + 1.27, _a.z, 0, 1, 0, Math.sin(C0.yaw - HALF), 0, Math.cos(C0.yaw - HALF), "plant"); }
        else if (t > 2.3 && t < 3) for (const q of [1, -1]) { carP(C0, 0.9, -0.36 - q * 0.26, _a); A.reach(q > 0 ? "r" : "l", _a.x, C0.pos.y + 0.93, _a.z, 0, 1, 0, Math.sin(C0.yaw + HALF), 0, Math.cos(C0.yaw + HALF), "plant"); }        // both hands on the sill behind him, he lets himself down
        A.hop = t; return A;
      }
      A.y = ground(A.x, A.z, c.s); const said = r.driver === "say" || r.driver === "climb", mood = r.mood || "wave", w = A.st = (A.st || 0) + dt;
      if (said) {
        if (mood === "sit") { carP(C0, 2.5, -0.1, _a); const at = walk(A, _a.x, _a.z, dt, 1.1, C0.yaw + HALF); if (at || A.sat) { A.sat = true; A.kneel = 1; A.lean = 0.55; A.nod = 0.35 + 0.05 * Math.sin(w * 2); A.reach("l", 0.16, 0.62, 0.36, 0.2, 0.9, 0.2, -0.3, -0.2, 0.9, "plant", true); A.reach("r", -0.05, 1.22, 0.34, 0.1, 0.2, 0.9, 0.2, 0.9, -0.1, "plant", true); } }
        else {
          // out from the car to where he can be seen, his helmet off on the way
          const foe = r.foe && r.foe.car, tx = C0; carP(tx, 3.1, -0.2, _a); const face = mood === "throw" && foe ? Math.atan2(foe.pos.x - A.x, foe.pos.z - A.z) : toStand(A);
          if (!r.threw) walk(A, _a.x, _a.z, dt, 1.5, face); else { const d = wrap(face - A.yaw); A.yaw += clamp(d, -5 * dt, 5 * dt); }
          doff(A, dt);
          if (mood === "throw") { if (!r.threw && A.hold >= 1) { A.act = "rage"; const b = Math.sin(w * 5); A.lean = 0.12 + 0.05 * b; A.reach("r", -0.12, 1.28 + 0.1 * b, 0.6, 0.2, 0.9, 0, 0.1, 0.1, 1, "point", true); A.turn = 0; } if (r.threw) hurl(A, r, dt); }
          else if (A.hold >= 1) { A.act = "wave"; const b = Math.sin(w * 6.5); A.reach("r", -0.34 + 0.13 * b, 1.98, 0.16, 0.2, 0.1, -0.95, 0.35 * b, 1, 0, "plant", true); A.nod = -0.15; if (!A.waved) { A.waved = true; if (o.cheer) o.cheer(c.s); } }
        }
      } else if (r.driver === "walk" || A.mode !== "in") {                                   // the ambulance if he is hurt, else the truck
        const v = r.hurt && r.amb ? r.amb : r.truck, k = VEH.indexOf(v); if (k < 0) { A.vis = false; A.mode = "in"; return A; }
        A.v = v; A.vk = k; A.side = -1; back(A, dt, r.hurt ? 1.5 : 2.1); if (A.hold > 0) A.hold = 1; if (r.hurt) { A.lean = 0.3; A.nod = 0.25; }
      }
      carry(A, dt); return A;
    }
    const toStand = (A) => { const n = core.nearest(A.x, A.z, null, _n); const f = core.frame(n.s, {}); return Math.atan2(f.nx, f.nz); };      // the nearest stand is the outside one
    /* both hands to the chin bar, up and off, down to his side */
    function doff(A, dt) {
      if (A.hold >= 1 || A.v2 === "gone") return; A.hold = Math.min(1, (A.hold || 0) + dt / 1.15); const k = A.hold;
      const y = k < 0.45 ? 1.56 : lerp(1.56, 1.95, smooth((k - 0.45) / 0.3)), low = smooth((k - 0.78) / 0.22); for (const q of [1, -1]) A.reach(q > 0 ? "l" : "r", q * 0.17 * (1 - low) + low * 0.26, lerp(y, 1.02, low), lerp(0.1, 0.24, low), q, 0, 0, 0, 0.8, 0.5, "plant", true);
      A.nod = k < 0.5 ? 0.25 : -0.1; A.lid0 = [0, lerp(y + 0.06, 0.98, low), lerp(0.06, 0.26, low)]; if (k > 0.45 && A.hatOn) A.hat(false);
    }
    /* back over the shoulder, a step, and at the roof of him */
    function hurl(A, r, dt) {
      const t = A.throwT = (A.throwT || 0) + dt; A.act = "throw"; const foe = r.foe.car;
      if (t < 0.5) { const k = smooth(t / 0.5); A.twist = -0.55 * k; A.lean = -0.16 * k; A.reach("r", lerp(-0.26, -0.34, k), lerp(1.0, 1.72, k), lerp(0.2, -0.3, k), -0.6, 0.2, -0.5, 0, 0.6, 0.6, "grip", true); A.reach("l", 0.2, 1.35, 0.55 * k, 0, 1, 0, 0, 0, 1, "plant", true); A.lid0 = [lerp(-0.26, -0.36, k), lerp(0.98, 1.8, k), lerp(0.24, -0.34, k)]; A.right = true; }
      else if (t < 0.72) { const k = (t - 0.5) / 0.22; A.twist = lerp(-0.55, 0.5, k); A.lean = lerp(-0.16, 0.45, k); A.reach("r", -0.2, lerp(1.8, 1.55, k), lerp(-0.2, 0.62, k), 0, 0.7, -0.5, 0, 0.2, 1, "grip", true); A.lid0 = [-0.22, lerp(1.9, 1.66, k), lerp(-0.3, 0.6, k)]; }
      else {
        if (!A.fly && A.v2 !== "gone") {                                                   // let go: where that car will be when it gets there
          A.v2 = "gone"; PPL.world(A, -0.2, 1.62, 0.6, _b3); const T = clamp(Math.hypot(foe.pos.x - _b3.x, foe.pos.z - _b3.z) / 17, 0.25, 0.95), tx = foe.pos.x + foe.vel.x * T, tz = foe.pos.z + foe.vel.z * T, ty = foe.pos.y + 1.25;
          A.fly = { x: _b3.x, y: _b3.y, z: _b3.z, vx: (tx - _b3.x) / T, vy: (ty - _b3.y) / T + G * T / 2, vz: (tz - _b3.z) / T, rx: 9, ry: 4, t: 0, hit: false, foe: r.foe, e: r.e }; const sp = Math.hypot(A.fly.vx, A.fly.vz); if (sp > 21) { A.fly.vx *= 21 / sp; A.fly.vz *= 21 / sp; } sound("throw", A.x, A.y + 1.6, A.z, 0.6);
        }
        const k = clamp((t - 0.72) / 0.5, 0, 1); A.twist = 0.5 * (1 - k); A.lean = lerp(0.5, 0.05, smooth(k)); A.squat = 0.35 * Math.sin(k * 3.14); if (k < 0.7) A.reach("r", 0.1, lerp(1.4, 1.0, k), 0.5, 0, 0.7, -0.5, 0, -0.3, 1, "plant", true);
        if (t > 1.5) { A.act = "rage"; for (const q of [1, -1]) A.reach(q > 0 ? "l" : "r", q * 0.42, 1.25 + 0.06 * Math.sin(t * 9), 0.36, 0, -1, 0, q * 0.5, 0.2, 0.8, "plant", true); }                                    // arms out: well?
      }
    }
    const _b3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3();
    /* the helmet: in his hands, by his side, or on its way */
    function carry(A, dt) {
      const L = A.lid; if (!L) return; if (A.fly) { flight(A, dt); return; }
      const show = A.vis && !A.hatOn && A.v2 !== "gone"; L.visible = show; if (!show) return;
      if (A.hold >= 1 && !A.right) { A.reach("l", 0.3, 0.84, 0.05, 0.9, 0.1, 0, 0, -1, 0.15, "grip", true); A.lid0 = [0.33, 0.68, 0.07]; }
      const p = A.lid0; PPL.world(A, p[0], p[1], p[2], _b3); L.position.lerp(_b3, L.userData.on ? Math.min(1, 20 * dt) : 1); L.userData.on = true; L.rotation.set(A.hold >= 1 && !A.right ? 0.5 : 0, A.yaw, 0);
    }
    function flight(A, dt) {
      const f = A.fly, L = A.lid; if (f.still) return; f.t += dt; f.vy -= G * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; L.visible = true;
      const c = f.foe && f.foe.car; if (c && !f.hit && Math.hypot(f.x - c.pos.x, f.z - c.pos.z) < 1.9 && f.y < c.pos.y + 1.45) { f.hit = true; f.vx = c.vel.x * 0.55 - f.vx * 0.25; f.vz = c.vel.z * 0.55 - f.vz * 0.25; f.vy = 3.6; f.ry = 17; sound("helmet", f.x, f.y, f.z, 1); if (fx) for (let k = 0; k < 5; k++) fx.spark(f.x, f.y, f.z, c.vel.x * 0.5, c.vel.z * 0.5, c.pos.y); if (o.hit) o.hit(f.e, f.foe); }
      const g = ground(f.x, f.z) + 0.15; if (f.y < g) { f.y = g; if (f.vy < -1.2) sound("helmet", f.x, f.y, f.z, clamp(-f.vy / 9, 0.15, 0.6)); f.vy = -f.vy * 0.42; f.vx *= 0.68; f.vz *= 0.68; f.ry *= 0.6; f.rx = Math.hypot(f.vx, f.vz) / 0.15; if (Math.abs(f.vy) < 0.5) f.vy = 0; const n = core.nearest(f.x, f.z, null, _n); if (n.u > D.INNER) { const w = core.frame(n.s, {}), sl = Math.tan(w.bank || 0) * 4 * dt; f.vx -= w.nx * sl; f.vz -= w.nz * sl; } }
      const sp = Math.hypot(f.vx, f.vz); if (f.t > 1.5 && sp < 0.12 && f.vy === 0) f.still = true;
      if (sp > 0.05) { _ax.set(f.vz / sp, 0, -f.vx / sp); _q2.setFromAxisAngle(_ax, f.rx * dt); L.quaternion.premultiply(_q2); } _q2.setFromAxisAngle(_ax.set(0, 1, 0), (f.hit && f.y > g + 0.1 ? f.ry : 0) * dt); L.quaternion.premultiply(_q2); L.position.set(f.x, f.y, f.z);
    }

    // ---- what the men do about it ----------------------------------------------------------------------------------
    function look(A, x, z) { A.turn = clamp(wrap(Math.atan2(x - A.x, z - A.z) - A.yaw), -1, 1); }
    function lead(A, r, dt) {
      const h = r.help || 0, c = r.e.car, H = O.HELP, D0 = men.get(r); if (h <= 0) { if (A.mode !== "in") back(A, dt); return; }
      if (A.mode === "in" && h < H.said || A.mode === "step") return out(A, dt);
      rest(A); const yaw = c.yaw;
      if (h < H.window + 0.25) {                                                          // leaning in at the window, then the net
        carP(c, 1.42, -0.3, _a); if (walk(A, _a.x, _a.z, dt, 5.2, yaw - HALF) || A.atw) {
          A.atw = true; A.lean = 0.62; A.squat = 0.12; A.nod = 0.1; A.act = "window"; carP(c, 0.64, -0.55, _a); A.reach("r", _a.x, c.pos.y + 1.27, _a.z, 0, 1, 0, Math.sin(yaw - HALF), 0, Math.cos(yaw - HALF), "plant");
          const k = smooth((h - H.window + 0.45) / 0.5); carP(c, lerp(0.66, 0.9, k), -0.05 - 0.2 * k, _b); A.reach("l", _b.x, c.pos.y + lerp(1.2, 0.86, k), _b.z, Math.cos(yaw), 0.2, -Math.sin(yaw), 0, -0.5, 0.5, "grip");
        }
      } else if (r.driver === "climb") {                                                   // an arm for him
        carP(c, 1.72, 0.42, _a); walk(A, _a.x, _a.z, dt, 1.8, yaw - 2.35); A.act = "window"; A.lean = 0.25; A.squat = 0.18;
        if (D0 && h > H.window + 0.9) { PPL.world(D0, D0.yaw != null && Math.cos(D0.yaw - yaw) > 0 ? -0.22 : 0.22, D0.body ? PPL.hip(D0.body) + 0.42 : 1.3, 0.02, _b3); A.reach("l", _b3.x, _b3.y, _b3.z, 0.3, 0.9, 0, Math.sin(A.yaw), 0, Math.cos(A.yaw), "grip"); A.reach("r", _b3.x + 0.05, _b3.y - 0.26, _b3.z, 0, -0.9, 0, Math.sin(A.yaw), 0, Math.cos(A.yaw), "plant"); }
      } else if (r.driver === "say" && D0) {
        const sit = r.mood === "sit", a = sit ? 0.75 : 1.25; const px = D0.x + Math.cos(yaw) * (sit ? 0.1 : -a) + Math.sin(yaw) * (sit ? 0.8 : 0.9), pz = D0.z - Math.sin(yaw) * (sit ? 0.1 : -a) + Math.cos(yaw) * (sit ? 0.8 : 0.9);
        walk(A, px, pz, dt, 1.6, Math.atan2(D0.x - A.x, D0.z - A.z)); look(A, D0.x, D0.z); A.act = "say";
        if (sit && D0.sat) { A.squat = 0.72; A.lean = 0.42; PPL.world(D0, 0, 1.0, -0.12, _b3); A.reach("r", _b3.x, _b3.y, _b3.z, 0, 0.9, 0, Math.sin(A.yaw), -0.3, Math.cos(A.yaw), "plant"); }
        else if (r.threw && D0.throwT > 0.6 && D0.throwT < 2.4) { A.act = "hands"; for (const q of [1, -1]) A.reach(q > 0 ? "l" : "r", q * 0.13, 1.72, 0.02, q * 0.5, 0.8, 0, -q * 0.6, 0.3, -0.6, "plant", true); }                           // he cannot believe it either
      } else { back(A, dt, 2.4); return; }
      A.y = ground(A.x, A.z, c.s);
    }
    function second(A, r, dt) {
      const h = r.help || 0, c = r.e.car, H = O.HELP; if (h <= 0.2) { if (A.mode !== "in") back(A, dt); return; }
      if (A.mode === "in" && h < H.said - 1 || A.mode === "step") { if (A.mode === "in") { A.tool = c.damage.engine > 0.24 ? "bottle" : "broom"; A.sp = 0; } return out(A, dt); }
      rest(A); if (h > H.said + 0.4 || r.st === "tow" || r.st === "sweep") { back(A, dt); toolIn(A, 0); return; }
      if (A.tool === "bottle") {
        carP(c, -1.15, 3.35, _a); const at = walk(A, _a.x, _a.z, dt, 4.6, Math.atan2(c.pos.x - _a.x, c.pos.z - _a.z)); if (at || A.sp > 0) {
          A.sp += dt; A.act = "spray"; A.lean = 0.32; A.squat = 0.25; const w = Math.sin(A.sp * 4) * 0.2; A.yaw += clamp(wrap(Math.atan2(c.pos.x - A.x, c.pos.z - A.z) - A.yaw), -3 * dt, 3 * dt); A.twist = w;
          if (A.sp < 3.4 && fx) { if (!A.hiss) { A.hiss = true; sound("spray", A.x, A.y + 1, A.z, 0.9); } carP(c, 0.1 + w, 1.5, _b); if (Math.random() < dt * 45) fx.smoke(lerp(A.x, _b.x, 0.4 + 0.5 * Math.random()), c.pos.y + 0.95, lerp(A.z, _b.z, 0.4 + 0.5 * Math.random()), (_b.x - A.x) * 0.7, (_b.z - A.z) * 0.7, 0.85, 0.97); c.damage.engine = Math.max(0.22, c.damage.engine - dt * 0.28); }
          else { A.twist = 0; A.lean = 0.1; A.nod = 0.2; }
        }
        toolIn(A, 1);
      } else {                                                                             // round the front of it with a broom
        const k = clamp((h - 1.2) / (H.said - 1.2), 0, 1), a = lerp(-0.9, 0.95, k); carP(c, Math.sin(a) * 2.7, Math.cos(a) * 3.9 + 0.3, _a); const near = walk(A, _a.x, _a.z, dt, A.near2 ? 1.0 : 4.2, Math.atan2(_a.x - c.pos.x, _a.z - c.pos.z)); if (near) A.near2 = true;
        if (A.near2) { A.ph2 = (A.ph2 || 0) + dt * 5.2; A.act = "sweep"; A.lean = 0.3; A.twist = 0.32 * Math.sin(A.ph2); A.yaw += clamp(wrap(Math.atan2(A.x - c.pos.x, A.z - c.pos.z) - A.yaw), -3 * dt, 3 * dt); if (Math.sin(A.ph2) > 0.9 && fx && Math.random() < dt * 20) { PPL.world(A, 0.3, 0.05, 1.0, _b3); fx.dust(_b3.x, _b3.y, _b3.z, 0, 0); } }
        toolIn(A, A.near2 ? 2 : 0);
      }
      A.y = ground(A.x, A.z, c.s);
    }
    /* the tool he has: 0 carried, 1 used (the bottle's horn at the car), 2 swept with */
    function toolIn(A, use) {
      const slot = A.slot;
      if (A.mode === "in" || !A.vis) { brooms.hide(slot); bottles.hide(slot); return; }
      const fx_ = Math.sin(A.yaw), fz = Math.cos(A.yaw);
      if (A.tool === "bottle") { brooms.hide(slot); PPL.world(A, 0.2, use ? 0.86 : 0.6, use ? 0.22 : 0.05, _b3); bottles.set(slot, _b3.x, _b3.y, _b3.z, fx_, 0, fz, 0, 1, 0); A.reach("l", 0.2, (use ? 0.86 : 0.6) + 0.5, use ? 0.24 : 0.07, 0, 1, 0, 0, 0, 1, "grip", true); if (use) A.reach("r", -0.12, 1.12, 0.56, 0, 0.9, 0, 0, -0.1, 1, "grip", true); }
      else if (use === 2) { bottles.hide(slot); const w = Math.sin(A.ph2 || 0); PPL.world(A, w * 0.42, 0.09, 0.95, _b3); const bx = _b3.x, by = _b3.y, bz = _b3.z; PPL.world(A, -0.12 - w * 0.08, 1.32, 0.3, _b3); const ux = _b3.x - bx, uy = _b3.y - by, uz = _b3.z - bz; brooms.set(slot, bx, by, bz, fx_, 0, fz, ux, uy, uz); const L = Math.hypot(ux, uy, uz) / 1.35, at = (q) => [bx + ux * q / L, by + uy * q / L, bz + uz * q / L]; const p = at(0.95), q = at(0.58); A.reach("r", p[0], p[1], p[2], fx_ * 0.3, 0.5, fz * 0.3, -ux, -uy, -uz, "grip"); A.reach("l", q[0], q[1], q[2], fx_ * 0.6, 0.3, fz * 0.6, ux, uy, uz, "grip"); }
      else { bottles.hide(slot); PPL.world(A, -0.3, 0.42, 0.1, _b3); brooms.set(slot, _b3.x, _b3.y, _b3.z, fx_, 0, fz, 0.12 * fx_, 1, 0.12 * fz); A.reach("r", -0.3, 1.12, 0.17, -0.8, 0, 0.3, 0, 0.7, 0.6, "grip", true); }
    }
    function hooker(A, r, dt) {                                                               // off the wrecker, down at the hook, back up
      const w = r.wrecker, k = A.vk, f = F[k], c = r.e.car, hk = r.st === "hook", t = hk ? r.at : -1, H = O.HELP.hook;
      if (!hk && !(r.st === "tow" && A.mode !== "in")) { if (A.mode !== "in") back(A, dt, 3); return; }
      if (hk && A.mode === "in" && t < 1 || A.mode === "step") return out(A, dt);
      if (!hk || t > H - 1.9) { back(A, dt, 4.4); return; }
      rest(A); on(f, 0.62, 0, -3.75, _a); on(f, 0, 0, -4.3, _b); const at = walk(A, _a.x, _a.z, dt, 4.2, Math.atan2(_b.x - _a.x, _b.z - _a.z));
      if (at) { A.kneel = 1; A.lean = 0.6; A.nod = 0.15; A.act = "kneel"; const j = Math.sin(t * 13) * 0.03; A.reach("l", _b.x, _b.y + 0.42 + j, _b.z, 0, 0.9, 0, Math.sin(A.yaw), -0.2, Math.cos(A.yaw), "grip"); A.reach("r", _b.x, _b.y + 0.3, _b.z, 0, 0.9, 0, Math.sin(A.yaw), 0, Math.cos(A.yaw), "grip"); if (!A.clink) { A.clink = true; sound("chain", _b.x, _b.y + 0.4, _b.z, 0.8); } }
      A.y = ground(A.x, A.z, w.s);
    }
    function medic(A, r, dt) {
      const D0 = men.get(r), h = r.help || 0, H = O.HELP; if (h <= 0 || Math.hypot(A.v.x - r.e.car.pos.x, A.v.z - r.e.car.pos.z) > 32 && A.mode === "in") { if (A.mode !== "in") back(A, dt); return; }
      if (A.mode === "in" && r.driver !== "home" && r.driver !== "walk" && A.v.v < 0.5 || A.mode === "step") return out(A, dt);
      if (A.mode === "in") return; rest(A);
      if (D0 && D0.vis && D0.gotOut && r.driver !== "walk") { const q = D0.sat ? 0.72 : 1.3; walk(A, D0.x + Math.sin(D0.yaw) * q, D0.z + Math.cos(D0.yaw) * q, dt, 4, D0.yaw + Math.PI); look(A, D0.x, D0.z); if (D0.sat && Math.hypot(A.x - D0.x, A.z - D0.z) < 1) { A.kneel = 1; A.lean = 0.35; A.act = "kneel"; PPL.world(D0, 0.14, 1.1, 0.16, _b3); A.reach("r", _b3.x, _b3.y, _b3.z, 0, 0.6, 0, Math.sin(A.yaw), 0, Math.cos(A.yaw), "plant"); PPL.world(D0, 0.12, 0.72, 0.36, _b3); A.reach("l", _b3.x, _b3.y, _b3.z, 0, 0.8, 0, Math.sin(A.yaw), 0, Math.cos(A.yaw), "plant"); } }
      else if (D0 && D0.vis && r.driver === "walk") { PPL.world(D0, 0.46, 0, -0.06, _b3); PPL.go(A, _b3.x, _b3.z, dt, { v: 2.4, face: D0.yaw }); A.act = "walk"; PPL.world(D0, 0.16, 1.16, -0.06, _b3); A.reach("r", _b3.x, _b3.y, _b3.z, 0, 0.7, -0.4, Math.sin(A.yaw), 0, Math.cos(A.yaw), "plant"); }
      else { back(A, dt); return; }
      A.y = ground(A.x, A.z, r.e.car.s);
    }

    // ---- a wheel off a car ----------------------------------------------------------------------------------------------
    const loose = [];
    function wheel(e, i, v) {
      const c = e.car, s = Math.sin(c.yaw), q = Math.cos(c.yaw), sx = i & 1 ? -0.95 : 0.95, sz = i < 2 ? 1.4 : -1.4; if (loose.length >= 6) loose.shift();
      const w = { x: c.pos.x + q * sx + s * sz, z: c.pos.z - s * sx + q * sz, y: c.pos.y + 0.35, vx: c.vel.x * 1.04 + q * sx * 2.2, vz: c.vel.z * 1.04 - s * sx * 2.2, vy: 1.8, roll: 0, lie: 0, st: "roll", t: 0, h: null, s: c.s, dir: c.yaw, bounce: 0 }; loose.push(w); return w;
    }
    function wheels(dt) {
      loose.forEach((w) => {
        if (w.st === "held" && !O.picks.some((p) => p.h === w.h)) w.st = "flat"; if (w.st === "gone" || w.st === "held" || w.st === "bed") return; const n = core.nearest(w.x, w.z, w.s, _n); w.s = n.s; const u = n.u, f = core.frame(n.s, {}), g = ground(w.x, w.z, w.s) + lerp(0.35, 0.15, w.lie);
        if (w.st === "roll") {
          w.t += dt; let v = Math.hypot(w.vx, w.vz); const grass = u < D.APRON_IN - 0.5 && !(u < core.PIT.wallU && Math.abs(core.ds(0, n.s)) < 120);
          if (u > D.INNER) { const a = Math.tan(f.bank || 0) * 6.2; w.vx -= f.nx * a * dt; w.vz -= f.nz * a * dt; }                     // the low side is where it wants to go
          const drag = (grass ? 2.6 : 0.55) * dt, k = Math.max(0, 1 - drag / Math.max(1, v) * 2.2 - drag * 0.05); w.vx *= k; w.vz *= k;
          if (u > D.WALL_U - 0.4) { const vn = w.vx * f.nx + w.vz * f.nz; if (vn > 0) { w.vx -= f.nx * vn * 1.6; w.vz -= f.nz * vn * 1.6; w.vy = 1.5 + Math.min(6, vn * 0.4); sound("wheelHit", w.x, w.y, w.z, 1); } }
          w.vy -= G * dt; w.y += w.vy * dt; if (w.y < g) { const hit = -w.vy; w.y = g; w.vy = hit > 1 ? hit * 0.55 : 0; if (hit > 1.4) sound("wheelHit", w.x, w.y, w.z, clamp(hit / 8, 0.1, 0.7)); }
          v = Math.hypot(w.vx, w.vz); w.x += w.vx * dt; w.z += w.vz * dt; w.roll += v * dt / 0.35; if (v > 0.6) w.dir = Math.atan2(w.vx, w.vz);
          if (v < 2.2) { w.wob = (w.wob || 0) + dt * 6; w.lie = Math.min(1, w.lie + dt * (0.25 + w.lie * 1.8)); w.dir += dt * 2.4; if (w.lie >= 1) { w.st = "flat"; w.vx = w.vz = 0; sound("wheelHit", w.x, w.y, w.z, 0.4); if (u > D.APRON_IN + 1 && O.litter) { w.h = { s: n.s, u, x: w.x, z: w.z }; O.litter(w.h); } } }
        } else w.y = g;
      });
      loose.forEach((w, i) => {
        if (w.st === "gone") { loosePool.hide(i); return; } const a = w.lie * HALF, X = Math.cos(w.dir) * Math.cos(a), Z = -Math.sin(w.dir) * Math.cos(a), Y = Math.sin(a);     // its axle
        const hx = Math.sin(w.dir), hz = Math.cos(w.dir), qx = -hz * Y, qy = hz * X - hx * Z, qz = hx * Y, c = Math.cos(w.roll), n = -Math.sin(w.roll);      // two spokes: the way it goes, and that turned a quarter round the axle
        const fx_ = hx * c + qx * n, fy = qy * n, fz = hz * c + qz * n; loosePool.set(i, w.x, w.y, w.z, fx_, fy, fz, fy * Z - fz * Y, fz * X - fx_ * Z, fx_ * Y - fy * X);
      });
      for (let i = loose.length; i < 6; i++) loosePool.hide(i);
    }
    /* THE MAN WHO GOES AND GETS IT: a wheel, a bumper, what is left of a tire.
       Up to the long side of it, down with both hands on it, up with it, back
       to the tailgate, and in on top of the boxes. It goes home on the truck. */
    const GRIP = { carcass: 0.3, spoiler: 0.55 }, CARGO = [];
    function fetcher(A, p, dt) {
      const d = p.part, w = d || loose.find((q) => q.h === p.h), r = d ? GRIP[d.kind] || 0.42 : 0.35; if (p.at < 0) { if (A.mode !== "in") back(A, dt); return; }
      if (A.mode === "in" && p.at < 3 || A.mode === "step") return out(A, dt);
      rest(A); if (!w || w.bed || w.gone || w.st === "gone") { p.busy = false; back(A, dt, 4); return; }
      if (!p.busy) {
        let nx = A.x - w.x, nz = A.z - w.z; if (d && d.kind !== "carcass") { const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw), k = nx * sx + nz * sz < 0 ? -1 : 1; nx = sx * k; nz = sz * k; }
        const L = Math.hypot(nx, nz) || 1; if (walk(A, w.x + nx / L * 0.6, w.z + nz / L * 0.6, dt, 5, Math.atan2(-nx, -nz))) {
          A.dn = (A.dn || 0) + dt; A.squat = 0.8; A.lean = 0.75; A.act = "kneel"; both(A, w, r);
          if (A.dn > 0.45) { A.dn = 0; p.busy = true; p.up = p.over = 0; p.gx = w.x; p.gy = w.y; p.gz = w.z; p.turn = wrap((d ? d.yaw : w.dir) - A.yaw); if (d) { d.held = true; d.up = 0; } else w.st = "held"; }
        }
      } else {
        const f = F[A.vk]; let at = false; p.up = Math.min(1, p.up + dt / 0.55); const k = smooth(p.up); A.act = k < 1 ? "kneel" : "carry";
        if (p.up >= 1) { on(f, 0, 0, -3.5, _a); at = walk(A, _a.x, _a.z, dt, 4.2, f.yaw); } p.over = at ? p.over + dt / 0.7 : 0; const o = smooth(p.over);
        A.squat = 0.8 * (1 - k); A.lean = lerp(0.75, -0.05, k) + 0.3 * o; PPL.world(A, 0, lerp(0.92, 1.62, o), lerp(0.46, 0.85, o), _b3);
        w.x = lerp(p.gx, _b3.x, k); w.y = lerp(p.gy, _b3.y, k); w.z = lerp(p.gz, _b3.z, k);
        if (d) { d.up = k; d.yaw = A.yaw + p.turn; } else { p.turn += ((p.turn < 0 ? -HALF : HALF) - p.turn) * Math.min(1, 7 * dt); w.lie = Math.min(w.lie, 1 - k); w.dir = A.yaw + p.turn; }
        both(A, w, r); if (p.over >= 1) { p.busy = false; w.bed = true; if (!d) w.st = "bed"; CARGO.push({ o: w, d, k: A.vk, z: -2.65, turn: wrap((d ? d.yaw : w.dir) - f.yaw) }); sound("tire", w.x, w.y, w.z, 0.8); }
      }
      A.y = ground(A.x, A.z, A.v.s);
    }
    function both(A, w, r) { const c = Math.cos(A.yaw), s = Math.sin(A.yaw); for (const q of [1, -1]) A.reach(q > 0 ? "l" : "r", w.x + c * q * r, w.y - 0.03, w.z - s * q * r, c * q, 0, -s * q, s, -0.1, c, "plant"); }
    function cargo(dt) {                                                                           // shoved in, and along for the ride until the truck is back where it waits
      for (let i = CARGO.length - 1; i >= 0; i--) {
        const c = CARGO[i], o = c.o, v = VEH[c.k], f = F[c.k]; let n = 0; for (let j = 0; j < i; j++) if (CARGO[j].k === c.k) n++;
        if (o.gone || !v.job && !v.hold && v.v < 0.1 && Math.abs(core.ds(v.s, v.home)) < 1.5) { if (c.d) parts.sweep(o); else o.st = "gone"; CARGO.splice(i, 1); continue; }
        c.z += (-2.2 - c.z) * Math.min(1, 8 * dt); on(f, 0, 1.6 + 0.17 * n, c.z, _a); o.x = _a.x; o.y = _a.y; o.z = _a.z; if (c.d) o.yaw = f.yaw + c.turn; else { o.dir = f.yaw + c.turn; o.lie = Math.min(1, o.lie + dt * 4); }
      }
    }

    // ---- far away: the crowd's bodies ---------------------------------------------------------------------------------------
    const layer = PPL.crowd("race safety", 24), CG = CBZ.crowdGPU, orange = CG ? CG.look({ build: "m", skin: 0xc68642, shirt: 0xd8641a, sleeve: 0xd8641a, pants: 0xd8641a, shoes: 0x16181c }) : 0, hard = CG ? CG.gearCode({ helmet: 0xeceeea }) : 0;
    const CL = { window: "pitJack", spray: "pitSign", sweep: "pitSign", kneel: "pitGun", carry: "pitCarry", say: "talk", rage: "racePoint", hands: "raceHands", wave: "cheer", throw: "throw", sit: "sit", walk: "waitEasy" };
    function show(A, dt, cam, look_, gear) {
      const d = Math.hypot(A.x - cam.x, A.z - cam.z);
      if (A.job === "driver") { if (A.vis && A.body && d < (A.rig ? 95 : 85)) { if (!A.rig) A.take(A.body); } else if (A.rig) A.free(); }
      else if (A.vis && d < (A.rig ? 70 : 60)) { if (!A.rig) { const r = rigs.find((q) => !q.owner); if (r) A.take(r); } } else if (A.rig) A.free();
      A.step(dt); if (A.vis && !A.rig && layer && d < 380) layer.add(A, look_, gear, CL[A.act] || "waitEasy", A.seed);
    }

    function update(dt, camera) {
      clock += dt; vehicles(dt, camera); if (layer) layer.begin();
      if (dt > 0) {
        castCrew(); const busyMen = new Set();
        const block = (list) => { blocks.length = 0; for (const b of list) if (b) blocks.push(b); };
        const vb = (v) => (v ? (v._bk || (v._bk = { hw: 1.0, hl: 2.95 }), v._bk.x = v.x, v._bk.z = v.z, v._bk.yaw = v.yaw, v._bk) : null), cb = (e) => { const b = e._bk || (e._bk = { hw: 1.0, hl: 2.5 }); b.x = e.car.pos.x; b.z = e.car.pos.z; b.yaw = e.car.yaw; return b; };
        for (const r of O.rescues) {
          if (!r.truck) continue; block([cb(r.e), vb(r.truck), vb(r.wrecker), vb(r.amb)]); drive(r, dt);
          if (r.truck.job === r) { const [a, b] = byV.get(r.truck); busyMen.add(a).add(b); lead(a, r, dt); second(b, r, dt); }
          if (r.wrecker && r.wrecker.job === r) { const [w] = byV.get(r.wrecker); busyMen.add(w); hooker(w, r, dt); }
          if (r.amb && r.amb.job === r) { const [m] = byV.get(r.amb); busyMen.add(m); medic(m, r, dt); }
        }
        for (const p of O.picks) if (p.truck) { block([vb(p.truck)]); const [a] = byV.get(p.truck); busyMen.add(a); fetcher(a, p, dt); }
        for (const A of crew) {
          if (!busyMen.has(A)) { if (A.mode !== "in") { if (A.v.v > 3 && !A.v.hold) { A.mode = "in"; A.vis = false; } else { block([vb(A.v)]); back(A, dt, 4); } } A.atw = A.near2 = A.hiss = A.clink = false; A.dn = A.sp = 0; if (A.job === "second") toolIn(A, 0); }
          show(A, dt, camera.position, orange, hard);
        }
        for (const [r, A] of men) {
          if (A.lk == null && CG) { A.lk = CG.look({ build: "m", skin: 0xc68642, shirt: A.base, sleeve: A.base, pants: A.base, shoes: 0x16181c }); A.gr = CG.gearCode({ helmet: A.acc }); }
          if (O.rescues.indexOf(r) < 0) { if (A.vis && A.mode !== "in") { block([]); if (A.vk != null) back(A, dt, 3.4); else A.vis = false; } else A.vis = false; A.spare = (A.spare || 0) + dt; if (A.fly) flight(A, dt); if (A.spare > 8 && !A.vis) { drop(r, A); continue; } }
          show(A, dt, camera.position, A.lk, A.hatOn ? A.gr : 0); if (!A.vis && A.lid && !A.fly) A.lid.visible = false;
        }
        cargo(dt); wheels(dt);
        // a truck does not leave without its men
        for (const v of VEH) v.hold = false; for (const A of crew) if (A.mode !== "in") A.v.hold = true; for (const A of men.values()) if (A.mode === "board" || A.mode === "out" && A.v && A.vis) A.v.hold = true;
        for (const v of VEH) { v.holdT = v.hold ? (v.holdT || 0) + dt : 0; if (v.holdT > 45) v.hold = false; }
      }
      // the tow strap, once it is on
      let q = 0; for (const r of O.rescues) if (r.wrecker && r.end != null && (r.st === "tow" || r.st === "sweep") && !r.towed) { const f = F[VEH.indexOf(r.wrecker)], c = r.e.car; for (const s of [1, -1]) { on(f, s * 0.3, 0.5, -4.05, _a); carP(c, s * 0.45, r.end * 1.75, _b); const y = c.pos.y + 0.34, dx = _b.x - _a.x, dy = y - _a.y, dz = _b.z - _a.z; if (q < 4) straps.set(q++, _a.x, _a.y, _a.z, dx, dy, dz, 0, 1, 0, Math.hypot(dx, dy, dz)); } }
      for (; q < 4; q++) straps.hide(q);
      if (layer) layer.end(camera);
      for (const P of POOLS) P.flush();
    }
    function drop(r, A) { A.free(); if (A.body) A.body.away(); if (A.lid) { o.scene.remove(A.lid); A.lid.visible = false; } men.delete(r); }
    function reset() {
      for (const [r, A] of Array.from(men)) drop(r, A);
      for (const A of crew) { A.mode = "in"; A.vis = false; A.free(); A.atw = A.near2 = A.hiss = A.clink = false; A.dn = A.sp = 0; }
      loose.length = CARGO.length = 0; for (let i = 0; i < 6; i++) loosePool.hide(i); for (let i = 0; i < 2; i++) { brooms.hide(i); bottles.hide(i); } for (const f of F) f.set = null;
      for (const e of o.entries) if (e.visual) { e.visual.setDriver(true); }
    }
    reset();
    return { update, reset, wheel, pace, group, crew, men, loose };
  }
})();

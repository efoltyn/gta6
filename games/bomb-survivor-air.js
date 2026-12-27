/* ============================================================
   games/bomb-survivor-air.js — THE FIRST NIGHT: OVER THE CITY.

   You are the pilot of one heavy in a stream of six. Three sticks of six in
   the bay, three things on the ground worth them, and a crew who talk.

     THE RUN     the aimer has the target; he calls you onto it and you hold her
                 there. The wind is taking her sideways and it takes the bombs
                 too. Doors, steady, now. She jumps when they go.
     THE FLAK    the guns in the streets lead you by where you are going, so
                 the longer you fly straight the closer they get. Every round is
                 flown and bursts at its fuse; what is nearest the burst is what
                 breaks: an engine, the rudder lines, the hydraulics, a man.
     THE LIGHTS  a beam that finds you brings the others. Turn hard to lose it.
     THE FIGHTER off the harbour strip, unless you cratered it.
     HOME        on what is left: a dead engine pulls her round, a fire goes out
                 if the engineer is quick or you dive her, dead hydraulics mean
                 the legs are wound down by hand, and one may not come.
                 Or everybody out, and where you come down is where you are.

     BombAir(G) -> A { begin(), step(dt), camera(dt), over, end {...}, me }
   ============================================================ */
(function () {
  "use strict";
  window.BombAir = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp, wrap = G.wrapPi, fx = G.fx, C = G.city, K = G.plane, S = G.snd, rnd = Math.random, cam = CBZ.camera;
    const HOME = G.rects.home, HX0 = HOME.minX + 60, HX1 = HOME.maxX - 60, HZ = (HOME.minZ + HOME.maxZ) / 2;
    const A = { over: false, end: null, me: null, wing: [], t: 0 };
    const gauss = function () { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * rnd()); };
    const toward = function (fx0, fz0, tx, tz) { return Math.atan2(fx0 - tx, fz0 - tz); };
    const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _l = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
    let me = null, plane = null, crew = null;

    // ------------------------------------------------------------ talk
    /* Fragments, over the head of the man who says them when you are in the
       cockpit with him, over the aeroplane when you are looking at it. One at a
       time; what matters more cuts in. */
    let talkT = 0, talkP = 0; const said = {};
    const SPOT = { pilot: [-0.46, 1.3, -5.6], engineer: [0.46, 1.3, -5.6], aimer: [0, 0.2, -8.6], top: [0, 2.0, 1.2], tail: [0, 1.2, 11.2] };
    const anchor = { x: 0, y: 0, z: 0 };
    function say(who, text, pri, once) {
      if (!me || A.over) return false; pri = pri || 0;
      const m = crew && crew[who]; if (m && (m.gone || m.dead || (m.hurt > 0 && who !== "engineer" && pri < 5))) return false;
      if (once) { if (said[once]) return false; said[once] = 1; }
      if (talkT > 0 && pri <= talkP) return false;
      const p = plane.inDeck ? SPOT[who] : [0, 5.2, -1]; _v.set(p[0], p[1], p[2]).applyMatrix4(plane.group.matrixWorld); anchor.x = _v.x; anchor.y = _v.y; anchor.z = _v.z; anchor.who = who;
      talkT = 0.9 + text.length * 0.055; talkP = pri;
      CBZ.speech.say(anchor, text, { secs: talkT + 0.5, force: true, important: true, radio: true, ear: 4000, headY: 0 });
      S.voice(Math.max(2, Math.round(text.length / 4)), who === "aimer" ? 150 : who === "tail" ? 132 : who === "top" ? 141 : who === "engineer" ? 98 : 112);
      return true;
    }
    function stepTalk(dt) { if (talkT > 0) { talkT -= dt; const p = plane.inDeck ? SPOT[anchor.who] : [0, 5.2, -1]; if (p) { _v.set(p[0], p[1], p[2]).applyMatrix4(plane.group.matrixWorld); anchor.x = _v.x; anchor.y = _v.y; anchor.z = _v.z; } } }

    // ------------------------------------------------------------ the target indicators
    // red fires the first aeroplane over left on what matters
    const TI_N = 14, tiM = new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false, toneMapped: false }), TI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), tiM, TI_N); TI.frustumCulled = false; TI.visible = false; CBZ.scene.add(TI);
    const _m = new THREE.Matrix4(), _s = new THREE.Vector3();
    function drawTI(t) {
      const g = me && me.tgt; TI.visible = !!g; if (!g) return;
      const d = cam.position.distanceTo(_v.set(g.x, 5, g.z)), k = Math.max(0.9, d * 0.0042);
      for (let i = 0; i < TI_N; i++) { const a = i * 2.4, r = 3 + 11 * Math.sqrt(i / TI_N); _v.set(g.x + Math.cos(a) * r, (g.h || 1) * (i % 3 ? 0 : 1) + 1.2, g.z + Math.sin(a) * r); const f = 0.65 + 0.35 * Math.sin(t * (9 + i) + i * 3); _m.compose(_v, _q.identity(), _s.setScalar(k * f * (i ? 1 : 1.7))); TI.setMatrixAt(i, _m); } TI.instanceMatrix.needsUpdate = true;
    }

    // ------------------------------------------------------------ home: a strip, its flares, three lights leaning together over it
    const strip = (function () {
      const g = new THREE.Group(); CBZ.scene.add(g); const L = [], W = HOME.maxX - HOME.minX, D = HOME.maxZ - HOME.minZ, cx = (HOME.minX + HOME.maxX) / 2;
      const gr = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3a4230 })); gr.position.set(cx, 0.04, HZ); gr.receiveShadow = true; g.add(gr);
      L.push(K.box(HX1 - HX0 + 80, 0.04, 46, cx, 0.07, HZ, 0x3a3c3f)); for (let x = HX0; x < HX1; x += 60) L.push(K.box(18, 0.02, 0.8, x, 0.1, HZ, 0x9a978c));
      for (let i = 0; i < 3; i++) { const x = cx - 40 + i * 46, h = new THREE.CylinderGeometry(5, 5, 20, 14, 1, false, 0, Math.PI); h.rotateZ(Math.PI / 2); h.rotateY(Math.PI / 2); h.rotateX(0); const q = K.paint(h, 0x4b5148); q.translate(x, 0.05, HOME.minZ + 24); L.push(q); }
      L.push(K.box(9, 7.5, 9, cx + 120, 3.75, HOME.minZ + 22, 0x7a7566), K.box(5.4, 3, 5.4, cx + 120, 9, HOME.minZ + 22, 0x5a6b70), K.box(6.2, 0.3, 6.2, cx + 120, 10.6, HOME.minZ + 22, 0x4b5148));
      const mm = new THREE.Mesh(K.merge(L), new THREE.MeshLambertMaterial({ vertexColors: true })); mm.receiveShadow = true; g.add(mm);
      const n = Math.floor((HX1 - HX0) / 70) + 1, F = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffb545, fog: false, toneMapped: false }), n * 2 + 8); F.frustumCulled = false; g.add(F);
      // the vans that wait at the end of it
      const van = function (hex, white) { const Q = [K.box(2.1, 1.7, 3.6, 0, 1.75, -0.7, hex), K.box(2.0, 1.1, 1.5, 0, 1.35, 1.8, hex), K.box(1.8, 0.7, 0.1, 0, 1.95, 1.25, 0x1a2126), K.box(2.0, 0.3, 5.4, 0, 0.7, 0, 0x1c1d1f)]; for (const x of [-0.95, 0.95]) for (const z of [-1.7, 1.7]) Q.push(K.cyl(0.42, 0.42, 0.26, x, 0.42, z, 0x141516, "x", 14)); if (white) Q.push(K.box(2.14, 0.9, 0.9, 0, 1.9, -0.8, 0xd8d4c8), K.box(2.16, 0.6, 0.2, 0, 1.9, -0.8, 0xa3201a), K.box(2.16, 0.2, 0.6, 0, 1.9, -0.8, 0xa3201a)); const m = new THREE.Mesh(K.merge(Q), new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; g.add(m); return { m: m, x: 0, z: 0, yaw: 0, v: 0 }; };
      const vans = [van(0x4d5442, true), van(0x7e1d18, false)]; vans.forEach(function (v, i) { v.x = cx + 60 + i * 9; v.z = HOME.minZ + 40; v.m.position.set(v.x, 0.08, v.z); });
      const bm = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), bg = new THREE.CylinderGeometry(16, 1.5, 1300, 14, 1, true).translate(0, 650, 0);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2, b = new THREE.Mesh(bg, bm); b.position.set(cx + Math.cos(a) * 330, 0, HZ + Math.sin(a) * 330 * 0.2); b.rotation.set(-Math.sin(a) * 0.05, 0, Math.cos(a) * 0.25); b.renderOrder = 4; b.frustumCulled = false; g.add(b); }
      return { g: g, F: F, n: n, vans: vans, cx: cx, tick: function (t) { let k = 0; const d0 = cam.position.distanceTo(_v.set(cx, 0, HZ)); if (d0 > 7000) return; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = HX0 + i * 70, d = Math.hypot(cam.position.x - x, cam.position.y, cam.position.z - HZ); _v.set(x, 0.7, HZ + s * 25); _m.compose(_v, _q.identity(), _s.setScalar(Math.max(0.55, d * 0.0024) * (0.85 + 0.15 * Math.sin(t * 11 + i * 2 + s)))); F.setMatrixAt(k++, _m); } for (let i = 0; i < 8; i++) { _v.set(HX0 - 12, 0.7, HZ - 21 + i * 6); _m.compose(_v, _q, _s.setScalar(Math.max(0.55, Math.hypot(cam.position.x - HX0, cam.position.y, cam.position.z - HZ) * 0.0024))); F.setMatrixAt(k++, _m); } F.instanceMatrix.needsUpdate = true; } };
    })();

    // ------------------------------------------------------------ the others in the stream
    const SLOT = [[-70, 26, 90], [84, -18, 60], [-150, 44, 230], [140, 30, 260], [10, 62, 380]];
    const THEIRS = [{ x: -300, z: -150 }, { x: 120, z: -170 }, { x: -640, z: -590 }, { x: -560, z: -760 }, { x: -120, z: -60 }];
    const CALL = ["Able", "Baker", "Charlie", "Dog", "Easy"];
    function wingman(i) {
      const p = K.heavy({}), s = SLOT[i]; CBZ.scene.add(p.group);
      const w = { i: i, name: CALL[i], plane: p, team: "raid", up: true, pos: p.group.position, vel: new THREE.Vector3(), yaw: Math.PI / 2, bank: 0, pitch: 0, alt: 470 + s[1], spd: 112, dmg: 0, state: "in", load: 6, dropT: 0, crew: 7, chutes: 0, ph: i * 2.1, tgt: THEIRS[i], t: 0, lit: 0, litBy: 0 };
      p.group.rotation.order = "YXZ"; w.pos.set(3650 + s[2], w.alt, 100 - s[0]);
      w.hit = function (dmg, sh, q) { if (!w.up) return; if (dmg > 0) { w.dmg += dmg * 0.55; if (w.dmg > 1.1 && w.state !== "burn" && w.state !== "fall") { w.state = "burn"; w.burnT = 7 + rnd() * 9; const e = K.ENGINES[(rnd() * 4) | 0]; w.fireAt = e; w.trail = fx.smokeTrail(function () { return w.up ? p.at(e, _l) : null; }, { life: 9, size: 1.7, fire: true }); p.rpm[K.ENGINES.indexOf(e)] = 0; say("top", w.name + " is on fire.", 2); } } };
      return w;
    }
    function stepWing(w, dt) {
      if (!w.up) return; w.t += dt; const p = w.plane; let want = w.yaw, alt = w.alt + Math.sin(w.t * 0.5 + w.ph) * 5, spd = w.spd;
      if (w.state === "in") { const d = Math.hypot(w.tgt.x - w.pos.x, w.tgt.z - w.pos.z); want = toward(w.pos.x, w.pos.z, w.tgt.x, w.tgt.z); p.doors += ((d < 1900 && w.load > 0 ? 1 : 0) - p.doors) * dt; const L = C.predict(w.pos, w.vel, w.L || (w.L = {})); if (w.load > 0 && Math.hypot(L.x - w.tgt.x, L.z - w.tgt.z) < 75) { w.dropT -= dt; if (w.dropT <= 0) { w.dropT = 0.16; w.load--; C.bomb({ pos: p.at({ x: 0, y: -1.4, z: -2 + w.load * 0.8 }, _w), vel: w.vel, by: "raid" }); } } if (d < 160 || w.load <= 0) { w.state = "out"; w.outT = 0; } }
      else if (w.state === "out") { w.outT += dt; p.doors = Math.max(0, p.doors - dt * 0.6); if (w.outT > 5) want = toward(w.pos.x, w.pos.z, HX0 - 600, HZ + SLOT[w.i][0]); if (w.pos.x > HX0 - 500) { w.up = false; p.group.visible = false; w.state = "home"; A.home = (A.home || 0) + 1; } }
      else if (w.state === "burn") {
        w.burnT -= dt; w.alt -= dt * 6; alt = w.alt; want = w.yaw + 0.05; w.chuteT = (w.chuteT || 2.5) - dt;
        if (w.chuteT <= 0 && w.crew > 1) { w.chuteT = 0.8 + rnd(); w.crew--; w.chutes++; chute(w.pos, w.vel); }
        if (w.burnT <= 0) { w.state = "fall"; w.rr = (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.6); say("tail", w.name + " is going down." + (w.chutes ? " " + w.chutes + " out." : ""), 3); }
      }
      if (w.state === "fall") {
        w.pitch = Math.max(-1.15, w.pitch - dt * 0.32); w.bank += w.rr * dt; w.yaw += w.rr * 0.4 * dt; spd = w.spd = Math.min(190, w.spd + 9 * dt);
        const cp = Math.cos(w.pitch); w.vel.set(-Math.sin(w.yaw) * cp * spd, Math.sin(w.pitch) * spd, -Math.cos(w.yaw) * cp * spd); w.pos.addScaledVector(w.vel, dt);
        if (w.pos.y < Math.max(G.SEA_Y, G.groundAt(w.pos.x, w.pos.z)) + 3) crash(w);
      } else {
        const dy = wrap(want - w.yaw), r = clamp(dy * 0.8, -0.14, 0.14); w.yaw = wrap(w.yaw + r * dt); w.bank += (r * 3.6 - w.bank) * Math.min(1, dt * 1.4);
        const vy = clamp((alt - w.pos.y) * 0.4, -9, 6); w.pitch += (vy / spd - w.pitch) * dt; w.vel.set(-Math.sin(w.yaw) * spd, vy, -Math.cos(w.yaw) * spd); w.pos.addScaledVector(w.vel, dt);
      }
      p.group.rotation.set(w.pitch, w.yaw, w.bank); p.lit += (clamp(w.litBy * 0.6, 0, 1) - p.lit) * Math.min(1, dt * 6); p.update(dt); p.group.updateMatrixWorld(true);
    }
    function crash(w) {
      w.up = false; w.state = "gone"; const x = w.pos.x, z = w.pos.z, land = G.groundAt(x, z) > G.SEA_Y; w.plane.char = 1; w.plane.lit = 0; for (let i = 0; i < 4; i++) w.plane.rpm[i] = 0; w.plane.update(0.01);
      C.blast(x, 1, z, land ? 160 : 120, "wreck", {}); if (land) { C.fireAt(x, 2, z, 1.8, { fuel: 200, oil: true }); w.pos.y = G.groundAt(x, z) + 0.9; w.plane.group.rotation.set(-0.12, w.yaw, 0.2); S.rumble(cam.position.distanceTo(w.pos), 2.4); } else w.plane.group.visible = false;
    }

    // ------------------------------------------------------------ parachutes
    const chGeo = (function () { const c = new THREE.SphereGeometry(3.4, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.42); c.scale(1, 0.82, 1); c.translate(0, 4.6, 0); const L = [K.paint(c, 0xd9d6cc)]; const q = L[0].attributes.color; for (let i = 0; i < q.count; i++) { const k = (Math.floor(i / 3) % 2) ? 0.88 : 1; q.setXYZ(i, q.getX(i) * k, q.getY(i) * k, q.getZ(i) * k); } for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const r = new THREE.BoxGeometry(0.025, 5.0, 0.025); r.translate(0, 2.5, 0); r.rotateZ(-0.62); r.rotateY(a); r.translate(0, 1.4, 0); L.push(K.paint(r, 0xb8b4a8)); } return K.merge(L); })();
    const chMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), manGeo = K.merge([K.box(0.42, 0.62, 0.26, 0, 1.15, 0, 0x4a3323), K.box(0.26, 0.28, 0.26, 0, 1.62, 0, 0x3a281a), K.box(0.17, 0.85, 0.2, -0.11, 0.42, 0.04, 0x3b4250, 0.15), K.box(0.17, 0.85, 0.2, 0.11, 0.42, 0, 0x3b4250, -0.1), K.box(0.12, 0.6, 0.12, -0.3, 1.7, 0, 0x4a3323, 0, 0, 0.35), K.box(0.12, 0.6, 0.12, 0.3, 1.7, 0, 0x4a3323, 0, 0, -0.35)]);
    const CH = [];
    function chute(pos, vel) { if (CH.length > 14) return null; const g = new THREE.Group(), c = new THREE.Mesh(chGeo, chMat), b = new THREE.Mesh(manGeo, chMat); g.add(c, b); c.position.y = 1.4; c.scale.set(0.05, 0.3, 0.05); CBZ.scene.add(g); g.position.set(pos.x, pos.y - 3, pos.z); const o = { g: g, c: c, v: vel.clone().multiplyScalar(0.7), t: 0, ph: rnd() * 6 }; CH.push(o); return o; }
    function stepChutes(dt) {
      for (let i = CH.length - 1; i >= 0; i--) {
        const o = CH[i], p = o.g.position; o.t += dt; const open = clamp((o.t - 1.6) / 0.9, 0, 1), vt = open > 0 ? -6.2 : -46;
        o.v.y += (vt - o.v.y) * Math.min(1, dt * (open > 0 ? 2.4 : 0.35)); o.v.x += (C.wind.x - o.v.x) * dt * (0.3 + open * 1.6); o.v.z += (C.wind.z - o.v.z) * dt * (0.3 + open * 1.6); p.addScaledVector(o.v, dt);
        const e = 0.05 + 0.95 * open + Math.sin(clamp((o.t - 2.2) / 0.7, 0, 1) * Math.PI) * 0.16; o.c.scale.set(e, 0.3 + 0.7 * open, e); const sw = open * 0.14; o.g.rotation.set(Math.sin(o.t * 1.3 + o.ph) * sw + (1 - open) * 1.2, o.ph, Math.cos(o.t * 1.1 + o.ph) * sw);
        const gy = Math.max(G.SEA_Y, G.groundAt(p.x, p.z)); if (p.y < gy) { if (gy > G.SEA_Y && !o.down) { o.down = true; p.y = gy; o.g.children[1].visible = false; o.c.rotation.x = 1.45; o.c.position.y = 0.2; o.c.scale.set(1, 0.35, 1); } else if (gy <= G.SEA_Y) CBZ.scene.remove(o.g); CH.splice(i, 1); }
      }
    }

    // ------------------------------------------------------------ you
    const PARTS = [
      { id: "eng", n: 0, p: [-8.7, 0.4, -4.3], hp: 1.0 }, { id: "eng", n: 1, p: [-4.4, 0, -5.1], hp: 1.0 }, { id: "eng", n: 2, p: [4.4, 0, -5.1], hp: 1.0 }, { id: "eng", n: 3, p: [8.7, 0.4, -4.3], hp: 1.0 },
      { id: "lines", p: [0, 0.6, 7], hp: 1.2 }, { id: "hyd", p: [0, -0.8, -0.5], hp: 1.1 }, { id: "man", who: "engineer", p: [0.5, 0.4, -5.6], hp: 0.9 }, { id: "man", who: "aimer", p: [0, -0.5, -8.6], hp: 1.0 }, { id: "man", who: "top", p: [0, 1.6, 1.2], hp: 0.9 }, { id: "man", who: "tail", p: [0, 0.5, 11.2], hp: 0.9 },
    ];
    const NUM = ["one", "two", "three", "four"];
    function mount() {
      plane = K.heavy({ crew: true }); crew = plane.crew; CBZ.scene.add(plane.group);
      const af = CBZ.airframe.make({ preset: "bomber", groundAt: function (x, z) { return Math.max(G.SEA_Y, G.groundAt(x, z)); }, gearHeight: 1.3, bankLimit: 0.6 });
      af.launch(3700, 480, 100, Math.PI / 2, 112);
      me = A.me = { team: "raid", up: true, me: true, af: af, plane: plane, pos: af.pos, vel: af.vel, hdg: Math.PI / 2, alt: 480, turn: 0, parts: PARTS.map(function (p) { return Object.assign({}, p, { hp0: p.hp, dead: false }); }), eng: [0, 1, 2, 3].map(function () { return { ok: true, rough: 0, fire: 0, trail: null }; }), rpm: [1, 1, 1, 1], lines: 1, hyd: true, wing: 0, lit: 0, litBy: 0, jolt: new THREE.Vector3(), jr: 0, view: "chase", stick: null, sticks: 3, tgt: null, passed: 0, gearWant: 0, legs: [0, 0], leg: [true, true], state: "in", hits: 0, near: 0, lift: 0, straight: 0, bleed: 0, stickT: 0, watch: 0, cruise: 112 };
      af.throttle = 0.7; me.thrust = af.spec.maxThrust; me.drag = af.spec.dragK;
      me.hit = hurt;
      G.targets.push(me); A.wing = SLOT.map(function (s, i) { const w = wingman(i); G.targets.push(w); return w; });
      plane.stick = { x: 0, y: 0 };
    }
    /* WHAT A BURST BREAKS is what was nearest to it. No dice: the aeroplane is
       where it is and the burst is where it is. */
    function hurt(dmg, sh, q, bullet) {
      if (!me.up || me.state === "home" || me.state === "out") return;
      const k = clamp(1 - q / 60, 0, 1); me.near++; CBZ.micro.shake && CBZ.micro.shake(0.12 + 0.5 * k); me.jr += (rnd() - 0.5) * 0.5 * k; me.lift += 10 * k * (sh.y < me.pos.y ? 1 : -1);
      if (!(dmg > 0)) return;
      me.hits++; S.patter();
      _l.set(sh.x, sh.y, sh.z); plane.group.worldToLocal(_l); const bx = _l.x, by = _l.y, bz = _l.z, bl = Math.hypot(bx, by, bz) || 1, sc = Math.min(1, 9 / bl);
      plane.hole({ x: clamp(bx * sc * 1.2, -13, 13), y: 0, z: clamp(bz * sc, -5, 9) }, 0.14 + 0.22 * dmg); if (rnd() < 0.6) plane.hole({ x: clamp(bx * sc * 1.2 + (rnd() - 0.5) * 4, -13, 13), y: 0, z: clamp(bz * sc + (rnd() - 0.5) * 3, -5, 9) }, 0.1 + 0.1 * rnd());
      let best = null, bd = 1e9; for (const p of me.parts) { if (p.dead) continue; const d = Math.hypot(p.p[0] - bx * sc, p.p[1] - by * sc, p.p[2] - bz * sc) + (p.id === "man" ? 2.2 : 0); if (d < bd) { bd = d; best = p; } }
      if (!best) return; best.hp -= dmg * (bullet ? 1 : 0.62);
      if (best.id === "eng") engineHit(best); else if (best.hp <= 0) { best.dead = true; if (best.id === "lines") { me.lines = 0.35; say("tail", "Rudder's shot. She's sloppy.", 4); } else if (best.id === "hyd") { me.hyd = false; say("engineer", "Hydraulics are gone.", 4); } else wound(best.who); }
      else if (best.id === "lines") me.lines = Math.min(me.lines, 0.7);
      if (me.hits === 1) say("top", "We're hit!", 3);
    }
    function wound(who) {
      const m = crew[who]; if (!m || m.hurt > 0 || m.gone) return; m.hurt = 1; m.bleed = 0; me.wounded = (me.wounded || 0) + 1;
      say(who === "engineer" ? "pilot" : "engineer", { engineer: "Dex is hit!", aimer: "Wim's hit!", top: "Cole's hit, up top.", tail: "Bates? Bates!" }[who], 5);
      if (!me.nurse) { const n = who === "aimer" ? "engineer" : "aimer"; if (!(crew[n].hurt > 0)) me.nurse = { from: n, to: who, t: 0, k: 0 }; }
    }
    function engineHit(p) {
      const e = me.eng[p.n]; if (!e.ok && !e.fire) { if (p.hp < -0.5 && me.wing <= 0) wingFire(p); return; }
      if (p.hp > 0) { if (!e.rough) { e.rough = 1; e.trail = fx.smokeTrail(trailOf(p.n), { life: 5, size: 0.7, fire: false }); say("engineer", "Number " + NUM[p.n] + " is running rough.", 2); } return; }
      e.ok = false; p.dead = true; e.fire = 0.01; if (e.trail) e.trail.stop && e.trail.stop(); e.trail = fx.smokeTrail(trailOf(p.n), { life: 7, size: 1.5, fire: true }); crew.engineer.load = 6;
      say(crew.engineer.hurt ? "pilot" : "engineer", "Fire in number " + NUM[p.n] + "!", 5);
    }
    function trailOf(i) { const E = { x: K.ENGINES[i].x, y: K.ENGINES[i].y + 0.3, z: K.ENGINES[i].z + 2.4 }, v = new THREE.Vector3(); return function () { return me && plane.group.visible ? plane.at(E, v) : null; }; }
    function wingFire(p) { me.wing = 0.01; me.wingN = p.n; const e = me.eng[p.n]; if (e.trail) e.trail.stop && e.trail.stop(); e.trail = fx.smokeTrail(trailOf(p.n), { life: 8, size: 2.4, fire: true }); say("engineer", "The wing's burning! Dive! Blow it out!", 6); }
    function stepDamage(dt) {
      let live = 0; const sp = me.af.speed;
      for (let i = 0; i < 4; i++) {
        const e = me.eng[i], want = e.ok ? (e.rough ? 0.8 + 0.2 * Math.sin(A.t * 13 + i) * Math.sin(A.t * 3.7) : 1) : 0; me.rpm[i] += (want - me.rpm[i]) * Math.min(1, dt * (e.ok ? 3 : 0.5)); live += me.rpm[i]; plane.rpm[i] = me.rpm[i]; plane.feather[i] += ((e.ok ? 0 : 1) - plane.feather[i]) * dt * 0.7;
        if (e.fire > 0) {
          e.fire += dt; const quick = !(crew.engineer.hurt > 0) && !crew.engineer.gone;
          if (e.fire > (quick ? 4.2 : 11) || (sp > 150 && e.fire > 1.5)) { e.fire = 0; if (e.trail) e.trail.stop(); e.trail = fx.smokeTrail(trailOf(i), { life: 4, size: 0.6, fire: false }); setTimeout(function () { if (e.trail) e.trail.stop(); }, 9000); say("engineer", "It's out. Feathered.", 4); }
          else if (e.fire > 9 && me.wing <= 0) wingFire(me.parts[i]);
        }
      }
      if (me.wing > 0) {
        me.wing += dt; if (sp > 148) me.blow = (me.blow || 0) + dt;
        if (me.blow > 2.6) { me.wing = 0; me.eng[me.wingN].trail.stop(); say("engineer", "It's gone out. It's out!", 6); }
        else if (me.wing > 26 && !said.jump) { say("engineer", "She won't hold! Get out!", 7, "jump"); }
        else if (me.wing > 44) { doom(); return; }
      }
      const yaw = (me.rpm[0] * 2 + me.rpm[1] - me.rpm[2] - me.rpm[3] * 2) / 3; me.asym += (yaw - me.asym) * dt || 0; if (!(me.asym === me.asym)) me.asym = 0;
      me.live = live; me.af.spec.maxThrust = me.thrust * (0.24 + 0.76 * live / 4); me.af.spec.dragK = me.drag * (1 + plane.doors * 0.35 + (me.legs[0] + me.legs[1]) * 0.5 + (4 - live) * 0.06);
      // a man who is hit does not have all night
      for (const k in crew) { const m = crew[k]; if (m.hurt > 0 && !m.dead && !m.gone) { m.bleed += dt * (m.dressed ? 0.25 : 1); if (m.bleed > 125) { m.dead = true; say(k === "engineer" ? "aimer" : "engineer", { engineer: "Dex is gone.", aimer: "Wim's gone.", top: "Cole's gone.", tail: "Bates is gone." }[k], 5); } } }
      // somebody goes to him, when nobody is throwing them about
      const N = me.nurse; if (N && !crew[N.from].gone && !(crew[N.from].hurt > 0)) { const calm = Math.abs(me.turn) < 0.12 && !(N.from === "aimer" && plane.rack > 0 && me.state === "in"); if (calm) N.t += dt; const m = crew[N.to]; if (N.t > 9 && !m.dressed) { m.dressed = true; say(N.from, "He'll do. Get us home.", 3); } if (N.t > 14) me.nurse = null; }
    }
    function doom() { if (!me.up) return; C.flash = Math.max(C.flash, 0.6); fx.puff(me.pos.x, me.pos.y, me.pos.z, { size: 60, life: 7, color: 0x18120e }); S.bang(5, 1.2); finish("lost"); me.fall = true; }

    // ------------------------------------------------------------ the aimer
    function targets() { const L = []; for (const w of C.works) if (w.ok) L.push({ x: w.x, z: w.z, h: w.h, name: { power: "the power station", pump: "the waterworks", fuel: "the fuel tanks" }[w.id], ref: w, v: 1 }); for (const g of C.guns) if (g.ok) L.push({ x: g.x, z: g.z, h: 2, name: "that gun", ref: g, v: 0.3 }); return L; }
    function pickTarget() { let best = null, bs = -1e9; const h = me.hdg, fx0 = -Math.sin(h), fz0 = -Math.cos(h); for (const t of targets()) { const dx = t.x - me.pos.x, dz = t.z - me.pos.z, d = Math.hypot(dx, dz), s = t.v * 2 - Math.abs(d - 2200) / 3000 + (dx * fx0 + dz * fz0) / (d || 1) * 0.8; if (s > bs) { bs = s; best = t; } } me.tgt = best; me.passed = 0; me.callT = 1.5; return best; }
    const P = {};
    function aimer(dt) {
      if (plane.rack <= 0) { me.tgt = null; return; }
      if (!me.tgt || !me.tgt.ref.ok) { const again = !!me.tgt; pickTarget(); if (me.tgt) say("aimer", (again ? "Now " : "Target is ") + me.tgt.name + ".", 2); }
      const t = me.tgt; if (!t) return;
      C.predict(plane.at({ x: 0, y: -1.2, z: 0 }, _w), me.vel, P); me.mark = P;
      const vx = me.vel.x, vz = me.vel.z, v = Math.hypot(vx, vz) || 1, ux = vx / v, uz = vz / v, ex = t.x - P.x, ez = t.z - P.z, along = ex * ux + ez * uz, cross = -ex * uz + ez * ux; me.along = along; me.cross = cross;     // cross > 0: the target is to the RIGHT of where they will fall
      const need = 48;     // half a stick: the first one lands short and they walk over it
      me.callT -= dt;
      if (crew.aimer.hurt > 0 || crew.aimer.gone) return;
      if (along < -60 && along > -900 && !me.passed && me.stickT <= 0) { me.passed = 1; if (me.dropAlong == null || A.t - me.dropAt > 12) say("aimer", "Missed it. Go round.", 2); }
      if (along > 700) me.passed = 0;
      if (along > 0 && along < 3400 && me.callT <= 0 && me.stickT <= 0) {
        const c = Math.abs(cross), side = cross > 0 ? "Right" : "Left";
        if (along < need + 45 && along > need - 60 && plane.doors > 0.9 && c < 60) { if (say("aimer", "Now!", 4)) me.callT = 3; }
        else if (along < 1500 && plane.doors < 0.1 && !me.doorsWant) { if (say("aimer", "Open the doors.", 2)) me.callT = 4; }
        else if (c < 900) { const line = c > 170 ? side + ". " + side + "." : c > 34 ? side + " a little." : along < 700 ? "Steady. Steady." : "Steady."; if (say("aimer", line, 1)) me.callT = along < 700 ? 1.3 : 2.4; }
      }
    }
    function release() {
      if (me.stickT > 0 || plane.rack <= 0 || plane.doors < 0.9) return; me.stickT = 6 * 0.16; me.stickN = 6; me.dropAlong = me.along; me.dropAt = A.t; plane.thumb = 1; me.watch = 0.01; me.first = null; me.view0 = me.view;
    }
    function stepStick(dt) {
      if (!(me.stickN > 0)) { plane.thumb = Math.max(0, (plane.thumb || 0) - dt * 3); return; }
      me.stickT -= dt; const due = Math.ceil(Math.max(0, me.stickT) / 0.16);
      while (me.stickN > due) {
        const i = plane.rack - 1; plane.rack--; me.stickN--; const row = (i / 3) | 0, col = i % 3; const n = RACKN(); const b = C.bomb({ pos: plane.at({ x: -0.46 + col * 0.46, y: -1.5, z: -2.75 + row * 0.98 }, _w), vel: me.vel, by: "you", dud: n % 7 === 4 }); if (b && !me.first) me.first = b; me.last = b;
        me.lift += 1.5; S.clink(1); CBZ.micro.shake && CBZ.micro.shake(0.05);
      }
      if (me.stickN <= 0) { me.stickT = 0; me.sticks--; me.alt += 9; if (plane.rack <= 0) { say("aimer", "Bombs gone. Take us home.", 4); me.state = "out"; me.tgt = null; me.doorsWant = 0; } else say("aimer", "Bombs gone.", 3); }
    }
    let rn = 0; function RACKN() { return rn++; }
    // what his bombs did, said by the man who can see it
    C.on(function (x, y, z, W, by, h) { if (!me || by !== "you" || A.over || !h || !h.L || h.sea) return; if (!said.houses && !C.works.some(function (w) { return Math.hypot(w.x - x, w.z - z) < 45; })) { if (say("tail", "Those were houses.", 2)) said.houses = 1; } });
    C.onWork(function (w) { if (me && !A.over && w.by === "you") say("tail", { power: "The lights are going out down there.", pump: "That's the waterworks gone.", fuel: "Look at it burn." }[w.id], 4); });

    // ------------------------------------------------------------ the guns below (you are what they see)
    function stepGuns(dt) {
      for (const g of C.guns) if (g.ok) C.lay(g, dt, { base: 118, best: 78, dmg: 0.9, gap: 1.1 });
      // the heavy batteries round the harbour: nothing to see but the bursts, hung across the way in
      A.boxT = (A.boxT || 0) - dt; if (A.boxT <= 0 && me.up) { const over = Math.hypot(me.pos.x, me.pos.z + 500) < 2300; A.boxT = over ? 0.16 + rnd() * 0.5 : 0.5; if (over && rnd() < 0.85) { const a = rnd() < 0.55 ? me : A.wing[(rnd() * 5) | 0]; if (a.up) { const s = 34 + rnd() * 190; C.shell({ x: a.pos.x + a.vel.x * 0.9 + gauss() * s, y: a.pos.y + gauss() * 45, z: a.pos.z + a.vel.z * 0.9 + gauss() * s, vx: 0, vy: 0, vz: 0, fuse: 0.05 + rnd() * 0.5, r: 24, dmg: 0.75, team: "city", dark: true }); } } }
      const over = me.pos.x < 1500 && me.state !== "home"; for (const l of C.lights) l.on = me.pos.x < 2100 || A.wing.some(function (w) { return w.up && w.pos.x < 1700; });
      if (over) say("top", "Flak ahead.", 1, "flak");
    }

    // ------------------------------------------------------------ the night fighter
    let N = null;
    function scramble() {
      const strip0 = C.craters.some(function (c) { return Math.abs(c.z + 520) < 26 && c.x > -830 && c.x < -390; });
      if (strip0) { N = { gone: true, grounded: true }; return; }
      const p = K.fighter(); CBZ.scene.add(p.group); p.group.rotation.order = "YXZ"; N = { plane: p, team: "city", up: true, pos: p.group.position, vel: new THREE.Vector3(), yaw: -Math.PI / 2, pitch: 0, bank: 0, spd: 0, hp: 2.6, state: "roll", t: 0, pass: 0, aim: new THREE.Vector3(), burst: 0, rt: 0, lit: 0 };
      N.pos.set(-810, 1.9, -520); N.hit = function (d) { if (!N.up) return; N.hp -= d; fx.bit(N.pos.x, N.pos.y, N.pos.z, 0, 0, 0, { life: 0.15, s0: 0.5, s1: 2, a: 1, heat: 1, drag: 1 }); if (N.hp < 1.2 && !N.trail) N.trail = fx.smokeTrail(function () { return N.up || N.state === "fall" ? N.pos : null; }, { life: 6, size: 1, fire: N.hp <= 0.5 }); if (N.hp <= 0 && N.state !== "fall") { N.state = "fall"; say("tail", "Got him! He's going in!", 6); } }; G.targets.push(N);
    }
    function stepFighter(dt) {
      if (!N) { if (A.t > 34) scramble(); return; } if (N.gone) return;
      const p = N.plane; N.t += dt; let want = N.yaw, wy = 0, spd = 165, rate = 0.55;
      if (N.state === "roll") { N.spd = Math.min(70, N.spd + 7.5 * dt); if (N.spd >= 66) { N.state = "climb"; } spd = N.spd; }
      else if (N.state === "fall") { N.pitch = Math.max(-1.2, N.pitch - dt * 0.6); N.bank += dt * 2.2; const c = Math.cos(N.pitch); N.vel.set(-Math.sin(N.yaw) * c * 150, Math.sin(N.pitch) * 150, -Math.cos(N.yaw) * c * 150); N.pos.addScaledVector(N.vel, dt); p.group.rotation.set(N.pitch, N.yaw, N.bank); p.update(dt); if (N.pos.y < Math.max(0, G.groundAt(N.pos.x, N.pos.z)) + 2) { N.up = false; N.gone = true; p.group.visible = false; C.blast(N.pos.x, 1, N.pos.z, 60, "wreck", { soft: true }); A.fighterDown = true; } return; }
      else {
        const dx = me.pos.x - N.pos.x, dy = me.pos.y - N.pos.y, dz = me.pos.z - N.pos.z, d = Math.hypot(dx, dy, dz), ready = me.up && (me.state === "out" || A.t > 75);
        if (!me.up || N.pass >= 4 || me.pos.x > HX0 - 900) { N.state = "leave"; want = Math.PI / 2; wy = 4; }
        else if (N.state === "climb" || !ready) { const bx = me.pos.x + Math.sin(me.hdg) * 1300, bz = me.pos.z + Math.cos(me.hdg) * 1300; want = toward(N.pos.x, N.pos.z, bx, bz); wy = clamp((me.pos.y + 30 - N.pos.y) * 0.2, -10, 14); spd = 150; if (ready && d < 1700) N.state = "stalk"; }
        else if (N.state === "stalk") {     // up behind and a little below
          const bx = me.pos.x + Math.sin(me.hdg) * 60, bz = me.pos.z + Math.cos(me.hdg) * 60; const tl = d / 850, lx = me.pos.x + me.vel.x * tl, ly = me.pos.y + me.vel.y * tl, lz = me.pos.z + me.vel.z * tl; N.aim.x += (lx - N.aim.x) * Math.min(1, dt * 2.6); N.aim.y += (ly - N.aim.y) * Math.min(1, dt * 2.6); N.aim.z += (lz - N.aim.z) * Math.min(1, dt * 2.6);
          want = d > 700 ? toward(N.pos.x, N.pos.z, bx, bz) : toward(N.pos.x, N.pos.z, N.aim.x, N.aim.z); wy = clamp((me.pos.y - 6 - N.pos.y) * 0.5, -14, 14); spd = clamp(me.af.speed + (d - 170) * 0.09, 100, 178);
          const f = -(dx * Math.sin(N.yaw) + dz * Math.cos(N.yaw)) / d;
          if (d < 900) { if (say("tail", "Fighter! Behind us!", 6, "ftr" + N.pass)) { N.side = (dx * Math.cos(me.hdg) - dz * Math.sin(me.hdg)) < 0 ? "right" : "left"; } else if (d < 620 && !N.called) { N.called = say("tail", "Corkscrew " + (N.side || "left") + "! Go!", 6); } }
          if (d < 480 && f > 0.96) { N.fire = (N.fire || 0) + dt; if (N.fire > 0.35) { N.rt -= dt; if (N.rt <= 0) { N.rt = 0.07; const ax = N.aim.x - N.pos.x, ay = N.aim.y - N.pos.y, az = N.aim.z - N.pos.z, al = Math.hypot(ax, ay, az) || 1, j = 0.011; for (const s of [-1, 1]) C.shell({ x: N.pos.x + s * 0.3, y: N.pos.y, z: N.pos.z, vx: (ax / al + (rnd() - 0.5) * j) * 850, vy: (ay / al + (rnd() - 0.5) * j) * 850, vz: (az / al + (rnd() - 0.5) * j) * 850, life: 1.3, dmg: 0.17, team: "city", src: N, col: C.COL.foe, hitR: 3.4, len: 16 }); S.guns(cam.position.distanceTo(N.pos)); } } }
          if (d < 120 || (N.fire || 0) > 2.6 || f < 0.1) { N.state = "break"; N.bt = 0; N.pass++; N.fire = 0; N.called = false; N.dir = rnd() < 0.5 ? -1 : 1; }
        } else if (N.state === "break") { N.bt += dt; want = N.yaw + N.dir * 0.9; wy = -10; spd = 178; if (N.bt > 5) N.state = "climb"; }
        else { want = Math.PI / 2; }
      }
      if (N.state !== "roll") { const r = clamp(wrap(want - N.yaw) * 1.6, -rate, rate); N.yaw = wrap(N.yaw + r * dt); N.bank += (r * 1.5 - N.bank) * Math.min(1, dt * 3); if (N.state === "climb" && N.pos.y < 60) wy = 9; } else wy = 0;
      N.spd += (spd - N.spd) * Math.min(1, dt * 0.8); N.pitch += (wy / Math.max(60, N.spd) - N.pitch) * Math.min(1, dt * 2); N.vel.set(-Math.sin(N.yaw) * N.spd, wy, -Math.cos(N.yaw) * N.spd); N.pos.addScaledVector(N.vel, dt); if (N.state === "roll") N.pos.y = 1.9;
      p.group.rotation.set(N.pitch, N.yaw, N.bank); p.update(dt);
      if (N.state === "leave" && Math.hypot(N.pos.x - me.pos.x, N.pos.z - me.pos.z) > 2500) { N.up = false; N.gone = true; p.group.visible = false; }
    }
    // your gunners: they turn the turret at the rate a turret turns, and lead him
    function stepGunners(dt) {
      for (const n of ["tail", "top"]) {
        const T = plane.turret[n], m = crew[n]; let ty = 0, tp = n === "top" ? 0.15 : 0, on = false;
        if (N && N.up && !N.gone && N.state !== "roll" && !(m.hurt > 0) && !m.gone && me.up) {
          const d = N.pos.distanceTo(me.pos); if (d < 900) { const tl = d / 850; _l.set(N.pos.x + (N.vel.x - me.vel.x) * tl, N.pos.y + (N.vel.y - me.vel.y) * tl, N.pos.z + (N.vel.z - me.vel.z) * tl); plane.group.worldToLocal(_l); const o = n === "top" ? [0, 1.4, 1.2] : [0, 0.36, 11.4]; const x = _l.x - o[0], y = _l.y - o[1], z = _l.z - o[2], h = Math.hypot(x, z);
            if (n === "tail") { ty = Math.atan2(x, z); tp = -Math.atan2(y, h); on = Math.abs(ty) < 1.35 && Math.abs(tp) < 0.9; ty = clamp(ty, -1.35, 1.35); tp = clamp(tp, -0.9, 0.9); } else { ty = Math.atan2(-x, -z); tp = Math.atan2(y, h); on = tp > -0.08; tp = clamp(tp, -0.1, 1.3); } }
        }
        const r = dt * 1.25, e1 = wrap(ty - T.yaw); T.yaw = wrap(T.yaw + clamp(e1, -r, r)); T.pitch += clamp(tp - T.pitch, -r, r);
        if (on && Math.abs(e1) < 0.05) { m.rt = (m.rt || 0) - dt; m.bt = (m.bt || 0) + dt; if (m.rt <= 0 && m.bt % 1.7 < 1.1) { m.rt = 0.08; const o = n === "top" ? { x: 0, y: 1.4, z: 0.2 } : { x: 0, y: 0.36, z: 12.7 }; plane.at(o, _w); const s = Math.sin(T.yaw), c = Math.cos(T.yaw), cp = Math.cos(T.pitch), sp = Math.sin(T.pitch); if (n === "top") _l.set(-s * cp, sp, -c * cp); else _l.set(s * cp, -sp, c * cp); _l.transformDirection(plane.group.matrixWorld); const j = 0.014; C.shell({ x: _w.x, y: _w.y, z: _w.z, vx: (_l.x + (rnd() - 0.5) * j) * 850 + me.vel.x, vy: (_l.y + (rnd() - 0.5) * j) * 850 + me.vel.y, vz: (_l.z + (rnd() - 0.5) * j) * 850 + me.vel.z, life: 1.1, dmg: 0.13, team: "raid", src: me, hitR: 3.2, len: 14 }); fx.bit(_w.x, _w.y, _w.z, me.vel.x, me.vel.y, me.vel.z, { life: 0.05, s0: 0.5, s1: 1.1, a: 1, heat: 1, drag: 0 }); S.guns(cam.position.distanceTo(_w)); } }
      }
    }

    // ------------------------------------------------------------ flying her
    const ctl = G.ctlFly;
    function fly(dt) {
      const af = me.af, mv = ctl.move, x = me.up ? mv.x : 0, y = me.up ? mv.y : 0, dead = 4 - me.live;
      plane.stick.x += (x - plane.stick.x) * Math.min(1, dt * 6); plane.stick.y += (y - plane.stick.y) * Math.min(1, dt * 6);
      const agile = me.lines * (plane.rack > 0 ? 0.26 : 0.33) * (0.7 + 0.3 * me.live / 4); me.turn += (x * agile - me.turn) * Math.min(1, dt * (me.lines < 0.5 ? 1.1 : 2.4));
      const slop = me.lines < 0.5 ? Math.sin(A.t * 0.9) * 0.05 + Math.sin(A.t * 2.3) * 0.02 : 0;
      if (me.ground) return roll(dt);
      me.hdg -= (me.turn + me.asym * 0.045 + slop) * dt;
      const home = me.state !== "in", near = home && Math.hypot(me.pos.x - HX0, me.pos.z - HZ) < 3200;
      // what she can still hold: two engines and she is coming down, slowly; one, quickly
      const sink = dead < 1.5 ? 0 : dead < 2.5 ? (plane.rack > 0 ? 2.6 : 0.9) : dead < 3.5 ? 4 : 9;
      const climb = clamp(26 - dead * 8, 4, 26);
      const low = me.legs[0] > 0.6 || me.gearWant ? 3 : me.pos.x > HX0 - 400 && home ? 2 : 40;
      me.alt = clamp(me.alt - y * (y > 0 ? 46 : climb) * dt - sink * dt, G.groundAt(me.pos.x, me.pos.z) > G.SEA_Y && !near ? 45 : low, 900); if (sink > 0 && me.alt < 60 && !near) me.alt = Math.max(0, me.alt - sink * dt);
      af.throttle = me.gearWant ? 0.42 : clamp(ctl.touch ? ctl.throttle + 0.12 : 0.84 + (y > 0 ? 0 : 0.1), 0.35, 1);
      if (me.gearWant && af.speed < 78) af.throttle = 0.8; if (me.gearWant && af.speed > 92) af.throttle = 0.16;
      me.lift *= Math.exp(-dt * 2.2); me.jr *= Math.exp(-dt * 3.4);
      _v.set(af.pos.x - Math.sin(me.hdg) * 2000, me.alt, af.pos.z - Math.cos(me.hdg) * 2000); const aim = af.steerTo(_v, { gain: 2.2 }); af.holdAltitude(me.alt, aim); if (y > 0.3) aim.pitch = Math.min(aim.pitch, -0.35 * y); aim.roll = clamp(aim.roll + x * 0.35 * me.lines, -1, 1);
      af.step(dt, aim); af.pos.x += C.wind.x * 0.55 * dt; af.pos.z += C.wind.z * 0.55 * dt; af.pos.y += me.lift * dt * 0.6;
      af.applyTo(plane.group); if (me.jr) plane.group.rotateZ(me.jr * 0.25); plane.group.rotateZ(Math.sin(A.t * 1.1) * 0.006); plane.group.updateMatrixWorld(true);
      // the ground, or the sea, or a building
      const gy = Math.max(G.SEA_Y, G.groundAt(af.pos.x, af.pos.z)), h = af.pos.y - gy, onStrip = af.pos.x > HOME.minX - 20 && af.pos.x < HOME.maxX && Math.abs(af.pos.z - HZ) < 58;
      const gh = 1.35 + 2.05 * Math.max(me.legs[0], me.legs[1]);
      if (h < gh + 0.1) { if (onStrip) touch(); else if (gy <= G.SEA_Y + 0.01) ditch(); else wreck(); }
      else if (h < 60 && gy > G.SEA_Y) { const hit = CBZ.strike.sweep(af.pos.x - me.vel.x * dt * 2, af.pos.y, af.pos.z - me.vel.z * dt * 2, af.pos.x, af.pos.y - 0.6, af.pos.z, { noGround: true, pad: 4 }); if (hit) wreck(); }
    }
    function touch() {
      const af = me.af; me.ground = true; me.gt = 0; me.gs = Math.max(30, Math.hypot(me.vel.x, me.vel.z)); me.hard = Math.max(0, -me.vel.y); me.gyaw = me.hdg; me.gx = af.pos.x; me.gz = af.pos.z; me.belly = me.legs[0] < 0.9 && me.legs[1] < 0.9; me.one = !me.belly && (me.legs[0] < 0.9 || me.legs[1] < 0.9) ? (me.legs[0] < 0.9 ? -1 : 1) : 0;
      S.thud(4); CBZ.micro.shake && CBZ.micro.shake(0.35 + me.hard * 0.05); if (me.hard > 11) { wreck(); return; } if (me.hard > 6.5) say("engineer", "Easy!", 3);
      me.bounce = me.belly ? 0 : clamp(me.hard * 0.16, 0, 0.8);
    }
    // on the ground: brakes, the tail coming down, a leg that is not there
    function roll(dt) {
      me.gt += dt; const g = plane.group, belly = me.belly, grip = belly ? 9 : 6.4; me.gs = Math.max(0, me.gs - grip * dt); let drop = 0, bank = 0;
      if (me.one) { const k = clamp(1 - me.gs / 46, 0, 1); bank = me.one * 0.17 * k * k * -1; drop = 0.55 * k * k; if (k > 0.75) { me.gyaw += -me.one * dt * me.gs * 0.028; sparks(me.one * 13, 0.2, 1, dt); if (k > 0.8 && plane.rpm[me.one < 0 ? 0 : 3] > 0.05) { me.eng[me.one < 0 ? 0 : 3].ok = false; } } }
      if (belly) { sparks((rnd() - 0.5) * 8, -1, rnd() * 5 - 3, dt * 2); if (me.gs > 5) { S.scrape(me.gs / 60); CBZ.micro.shake && CBZ.micro.shake(0.05); fx.dust(me.gx + Math.sin(me.gyaw) * 9, 0.5, me.gz + Math.cos(me.gyaw) * 9, { size: 2.2 }); } for (let i = 0; i < 4; i++) if (plane.rpm[i] > 0.1) me.eng[i].ok = false; }
      me.gyaw -= ctl.move.x * dt * 0.12 * clamp(me.gs / 30, 0, 1); me.gx -= Math.sin(me.gyaw) * me.gs * dt; me.gz -= Math.cos(me.gyaw) * me.gs * dt;
      const gy = Math.max(0, G.groundAt(me.gx, me.gz)), b = me.bounce > 0.02 ? Math.abs(Math.sin(Math.min(me.gt * 2.6, Math.PI * 2))) * me.bounce * Math.exp(-me.gt * 1.2) * 3 : 0, tail = belly ? 0 : clamp(1 - me.gs / 34, 0, 1) * 0.105;
      me.pos.set(me.gx, gy + (belly ? 1.35 : 3.4) - drop + b, me.gz); g.position.copy(me.pos); g.rotation.set(tail, me.gyaw, bank); g.updateMatrixWorld(true); me.vel.set(-Math.sin(me.gyaw) * me.gs, 0, -Math.cos(me.gyaw) * me.gs);
      const off = Math.abs(me.gz - HZ) > 62 || me.gx > HOME.maxX - 8 || me.gx < HOME.minX; if (off && me.gs > 3 && G.groundAt(me.gx, me.gz) < G.SEA_Y) { ditch(); return; }
      if (me.gs <= 0.01) { me.stopT = (me.stopT || 0) + dt; for (let i = 0; i < 4; i++) if (me.stopT > 0.4 + i * 0.5) me.eng[i].ok = false; if (me.state !== "home") { me.state = "home"; me.homeT = 0; say("pilot", "That's it. Out you get.", 3); } }
    }
    function sparks(x, y, z, dt) { if (me.gs < 3) return; plane.at({ x: x, y: -1.2 + y, z: z }, _w); for (let i = 0; i < 3; i++) if (rnd() < dt * 40) fx.bit(_w.x, 0.3, _w.z, -Math.sin(me.gyaw) * me.gs * 0.5 + (rnd() - 0.5) * 8, 2 + rnd() * 5, -Math.cos(me.gyaw) * me.gs * 0.5 + (rnd() - 0.5) * 8, { life: 0.7, s0: 0.22, s1: 0.08, a: 1, heat: 1, heatTau: 2, drag: 0.6, fall: 12 }); }
    function ditch() { if (me.wet) return; me.wet = true; S.splash(5); for (let k = 0; k < 26; k++) fx.bit(me.pos.x + (rnd() - 0.5) * 24, 0.3, me.pos.z + (rnd() - 0.5) * 8, me.vel.x * 0.3 + (rnd() - 0.5) * 9, 6 + rnd() * 10, me.vel.z * 0.3 + (rnd() - 0.5) * 9, { life: 2, s0: 1.5, s1: 5, color: 0xa9b8c4, a: 0.5, drag: 0.8, fall: 16 }); me.pos.y = 0.2; plane.group.position.y = 0.2; finish(me.vel.y < -11 ? "lost" : "ditched"); }
    function wreck() { const x = me.pos.x, z = me.pos.z; plane.char = 1; C.blast(x, 2, z, 200, "wreck", {}); C.fireAt(x, 2, z, 2, { fuel: 240, oil: true }); finish("lost"); }

    // ------------------------------------------------------------ everybody out
    const canopy = new THREE.Mesh(chGeo, chMat); canopy.visible = false; CBZ.scene.add(canopy);
    let out = null;
    function bale() {
      if (out || me.ground || !me.up) return; S.bell(2); S.bell(4); me.up = false; me.state = "out"; out = { t: 0, left: ["tail", "top", "aimer", "engineer"].filter(function (k) { return !crew[k].dead; }), n: 0, saved: 0, phase: "crew" }; say("pilot", "Everybody out! Jump!", 8);
      if (me.nurse) { /* the man with him clips his line on first */ }
    }
    function stepOut(dt) {
      out.t += dt; me.af.throttle = 0.4;
      if (out.phase === "crew") {
        const due = Math.floor(out.t / 0.85); while (out.n < due && out.n < out.left.length) { const k = out.left[out.n++]; crew[k].gone = true; crew[k].group.visible = false; plane.at({ x: 0, y: -1.6, z: 5.5 }, _w); chute(_w, me.vel); out.saved++; S.crack(4); }
        if (out.n >= out.left.length && out.t > out.left.length * 0.85 + 0.8) {      // and the pilot
          const P2 = crew.pilot, ch = P2.ch; P2.gone = true; CBZ.scene.add(P2.group); P2.group.visible = true; plane.at({ x: 0.4, y: -1.8, z: 5.5 }, _w); P2.group.position.copy(_w); ch.sitting = false; ch.seatRef = null; out.g = P2.group; out.ch = ch; out.v = me.vel.clone().multiplyScalar(0.8); out.phase = "fall"; out.sky = { phase: "freefall", t: 0, tilt: 0 }; ch.skydiving = out.sky; out.yaw = me.hdg + Math.PI; me.view = "chute"; for (const e of me.eng) e.ok = false;
        }
      } else {
        const p = out.g.position, fall = out.phase === "fall"; out.pt = (out.pt || 0) + dt; out.sky.t += dt;
        const gy = Math.max(G.SEA_Y, G.groundAt(p.x, p.z)), top = platform(p); if (fall && (p.y - top < 230 || out.pt > 5)) { if (p.y - top > 260) p.y -= 0; out.phase = "canopy"; out.ct = 0; out.sky.phase = "opening"; out.sky.opening = 0; canopy.visible = true; S.crack(2); S.thud(3); }
        if (!fall) { out.ct += dt; const o = clamp(out.ct / 1.1, 0, 1); out.sky.opening = o; if (o >= 1) out.sky.phase = "canopy"; out.yaw -= ctl.move.x * dt * 0.9; const s = 5.5 + Math.max(0, ctl.move.y) * 3; const tx = C.wind.x * 0.5 + Math.sin(out.yaw) * s, tz = C.wind.z * 0.5 + Math.cos(out.yaw) * s; out.v.x += (tx - out.v.x) * dt * 1.4; out.v.z += (tz - out.v.z) * dt * 1.4; const fast = p.y - top > 150 ? -26 : -8.5; out.v.y += (fast - out.v.y) * Math.min(1, dt * 2.2); out.sky.flare = clamp(1 - (p.y - top) / 9, 0, 1); const e = 0.08 + 0.92 * o + Math.sin(clamp((out.ct - 0.7) / 0.8, 0, 1) * Math.PI) * 0.14; canopy.scale.set(e, 0.3 + 0.7 * o, e); canopy.position.set(p.x, p.y + 1.35, p.z); canopy.rotation.set(Math.sin(out.ct * 1.2) * 0.07, out.yaw, Math.cos(out.ct * 0.9) * 0.07); }
        else out.v.y += (-52 - out.v.y) * dt * 0.4;
        p.addScaledVector(out.v, dt); out.g.rotation.y = out.yaw; try { CBZ.animChar(out.ch, 0, dt); } catch (e) {}
        if (p.y <= top) { p.y = top; out.ch.skydiving = null; canopy.position.set(p.x - out.v.x * 0.5, top + 0.3, p.z - out.v.z * 0.5); canopy.rotation.set(1.35, out.yaw, 0); canopy.scale.set(1, 0.4, 1); out.phase = "down"; S.thud(3); A.landedAt = { x: p.x, z: p.z, city: G.inTown(p.x, p.z), sea: top <= G.SEA_Y + 0.01 }; if (A.landedAt.sea) S.splash(4); finish("baled"); }
      }
    }
    function platform(p) { let y = Math.max(G.SEA_Y, G.groundAt(p.x, p.z)); if (CBZ.micro.platformTop) { try { const t = CBZ.micro.platformTop(p.x, p.z, p.y + 1, y); if (isFinite(t) && t > y) y = t; } catch (e) {} } return y; }

    // she flies on without anybody in her
    function ghost(dt) {
      if (!plane.group.visible || me.wreckd) return; const af = me.af; af.throttle = 0.25; me.hdg += 0.05 * dt; me.alt -= 16 * dt; _v.set(af.pos.x - Math.sin(me.hdg) * 900, me.alt, af.pos.z - Math.cos(me.hdg) * 900); const aim = af.steerTo(_v, { gain: 2 }); aim.pitch = Math.min(aim.pitch, -0.25); af.step(dt, aim); af.applyTo(plane.group); plane.group.updateMatrixWorld(true);
      if (af.pos.y < Math.max(G.SEA_Y, G.groundAt(af.pos.x, af.pos.z)) + 2) { me.wreckd = true; plane.char = 1; const x = af.pos.x, z = af.pos.z, land = G.groundAt(x, z) > G.SEA_Y; C.blast(x, 1, z, 200, "wreck", {}); if (land) C.fireAt(x, 2, z, 2, { fuel: 200, oil: true }); else plane.group.visible = false; for (const e of me.eng) if (e.trail) e.trail.stop(); }
    }

    // ------------------------------------------------------------ on the ground at home: the crew climb out of her
    function stepHome(dt) {
      me.homeT += dt; const t = me.homeT, side = 1;
      strip.vans.forEach(function (v, i) { plane.at({ x: 9 + i * 7, y: 0, z: 9 - i * 9 }, _w); const dx = _w.x - v.x, dz = _w.z - v.z, d = Math.hypot(dx, dz), sp = Math.min(17, Math.sqrt(Math.max(0, d - 1.5) * 7)); if (d > 1.5) { const h = Math.atan2(dx, dz); v.yaw += clamp(wrap(h - v.yaw), -dt * 1.6, dt * 1.6); v.x += Math.sin(v.yaw) * sp * dt; v.z += Math.cos(v.yaw) * sp * dt; } v.m.position.set(v.x, 0.08, v.z); v.m.rotation.y = v.yaw; });
      const order = ["engineer", "aimer", "top", "tail", "pilot"].filter(function (k) { return !crew[k].dead && !crew[k].gone; });
      if (!me.climb) { me.climb = order.map(function (k, i) { return { k: k, t0: 1.6 + i * 1.05, st: 0 }; }); plane.deck(false); }
      me.climb.forEach(function (c, i) {
        const m = crew[c.k], ch = m.ch; if (t < c.t0) return;
        if (c.st === 0) { c.st = 1; CBZ.scene.add(m.group); ch.sitting = false; ch.seatRef = null; ch.pronePose = false; ch.seatBlend = null; m.group.visible = true; m.group.scale.setScalar(m.group.scale.x || 1); m.gone = true; m.sag = 0; ch.body.rotation.set(0, 0, 0); plane.at({ x: 0.9, y: 0, z: 6 }, _w); c.x = _w.x; c.z = _w.z; c.y = Math.max(0.09, plane.group.position.y - 1.0); plane.at({ x: 6.5 + i * 0.9, y: 0, z: 7.5 + (i % 2) * 1.6 }, _w); c.tx = _w.x; c.tz = _w.z; c.yaw = Math.atan2(c.tx - c.x, c.tz - c.z); S.thud(6); }
        const u = t - c.t0; let sp = 0; if (u < 0.55) { m.group.position.set(c.x, 0.09 + (c.y - 0.09) * (1 - (u / 0.55) * (u / 0.55)), c.z); ch.crouch = u > 0.4; } else { ch.crouch = u < 0.85; const hurtMan = m.hurt > 0, dx = c.tx - m.group.position.x, dz = c.tz - m.group.position.z, d = Math.hypot(dx, dz); if (u > 0.9 && d > 0.25) { sp = hurtMan ? 0.85 : 1.5; const h = Math.atan2(dx, dz); c.yaw += clamp(wrap(h - c.yaw), -dt * 4, dt * 4); m.group.position.x += Math.sin(c.yaw) * sp * dt; m.group.position.z += Math.cos(c.yaw) * sp * dt; } else if (d <= 0.25) { const h = Math.atan2(me.pos.x - m.group.position.x, me.pos.z - m.group.position.z); c.yaw += clamp(wrap(h - c.yaw), -dt * 2.4, dt * 2.4); if (hurtMan) ch.crouch = true; else ch.pose = i % 3 === 1 ? "handHip" : null; } if (hurtMan) ch.legHurt = ch.legHurt || { t: 99, sev: 0.8, side: 1 }; }
        m.group.rotation.set(0, c.yaw, 0); try { CBZ.animChar(ch, sp, dt); } catch (e) {}
      });
      if (t > 3.2 + order.length * 1.05 + 4.2) finish("home");
    }

    function finish(how) {
      if (A.over || me.finT) return; me.finT = how === "home" ? 0.4 : how === "baled" ? 3.2 : 4.5; me.how = how; me.up = false;
      if (how === "lost" || how === "ditched") { plane.deck(false); me.view = "chase"; for (const e of me.eng) e.ok = false; }
    }
    function settle() {
      const all = ["pilot", "engineer", "aimer", "top", "tail"]; let n = 0; const how = me.how;
      for (const k of all) { const m = crew[k]; if (m.dead) continue; if (how === "lost") { if (out && (k === "pilot" ? out.phase !== "crew" : out.left.indexOf(k) < out.n)) n++; continue; } if (how === "ditched") { if (!(m.hurt > 0)) n++; continue; } if (how === "baled") { if (!(m.hurt > 0) || m.dressed) n++; continue; } n++; }
      A.end = { how: how, crew: n, of: all.length, stream: A.wing.filter(function (w) { return w.state !== "gone" && w.state !== "fall" && w.state !== "burn"; }).length, streamOf: A.wing.length, fighter: !!A.fighterDown };
      A.over = true;
    }

    // ------------------------------------------------------------ your eyes
    const camP = new THREE.Vector3(), camL = new THREE.Vector3(), camU = new THREE.Vector3(0, 1, 0); let fov = 66;
    A.camera = function (dt) {
      if (!me) return; let v = me.view, want = 66; const g = plane.group, sight = G.el("sight");
      const aiming = v !== "chute" && me.up && plane.doors > 0.5 && me.tgt && me.along > -160 && me.along < 1700 && me.stickN !== 0 || (me.up && plane.doors > 0.5 && me.tgt && me.along > -160 && me.along < 1700 && !(me.watch > 0));
      if (me.watch > 0) { me.watch += dt; const lastB = me.last; if (!(lastB && lastB.on)) me.watchEnd = (me.watchEnd || 0) + dt; if ((me.watchEnd || 0) > 2.4 || me.watch > 20 || !me.up) { me.watch = 0; me.watchEnd = 0; } }
      const mode = v === "chute" ? "chute" : me.ground || !me.up ? "chase" : me.watch > 0.55 ? "fall" : aiming && !me.noSight ? "sight" : v; plane.close = mode !== "chase";
      if (mode !== me.mode) { const old = me.mode; me.mode = mode; plane.deck(mode === "deck"); sight.style.display = mode === "sight" ? "block" : "none"; if (mode === "chase" || old === "deck" || mode === "deck") { G.chase.reset(); } me.cut = 1; }
      cam.up.copy(UP);
      if (mode === "chase") { G.chase.followAir(me.af, dt, me.ground ? { back: 27, up: 6.5, air: false } : { back: 31, up: 7.6 }); if (me.ground) { _v.copy(me.pos); const a = me.gyaw + Math.PI + 0.5 + (me.homeT || 0) * 0.09; const r = me.state === "home" ? 21 : 27; camP.set(me.pos.x + Math.sin(a) * r, me.state === "home" ? 5.2 : 7, me.pos.z + Math.cos(a) * r); cam.position.lerp(camP, 1 - Math.pow(0.02, dt)); cam.lookAt(me.pos.x, 1.6, me.pos.z); } }
      else if (mode === "deck") {
        me.lookX = clamp((me.lookX || 0) + ctl.look.x * 1.1, -2.2, 2.2); if (Math.abs(ctl.look.x) < 1e-5 && Math.abs(me.lookX) > 0.01) { me.lookT = (me.lookT || 0) + dt; if (me.lookT > 1.6) me.lookX *= Math.exp(-dt * 1.4); } else me.lookT = 0;
        plane.at({ x: 0.0 + Math.sin(A.t * 6.1) * 0.004, y: 1.17 + Math.sin(A.t * 7.7) * 0.005, z: -4.32 }, camP); cam.position.copy(camP); _v.set(-Math.sin(me.lookX), -0.17, -Math.cos(me.lookX)).transformDirection(g.matrixWorld); camL.copy(camP).addScaledVector(_v, 20); camU.set(0, 1, 0).transformDirection(g.matrixWorld); cam.up.copy(camU); cam.lookAt(camL); want = 74;
      } else if (mode === "sight") {
        // down the aimer's sight: the middle of the glass is where they would land
        plane.at({ x: 0, y: -1.6, z: -9.6 }, camP); cam.position.copy(camP); const m = me.mark || P; camL.lerp(_v.set(m.x, 0, m.z), me.cut ? 1 : 1 - Math.pow(0.001, dt)); cam.lookAt(camL); want = clamp(46 - (me.along < 500 ? (500 - me.along) * 0.02 : 0), 30, 46);
      } else if (mode === "fall") {
        // out of the bay with them, all the way down
        const b = me.first && me.first.on ? me.first : me.last && me.last.on ? me.last : null; if (b) { me.fx = b.pos.x; me.fy = b.pos.y; me.fz = b.pos.z; } else { me.fy = Math.max(4, (me.fy || 4) - dt * 40); }
        plane.at({ x: 3.4, y: -4.4, z: 5 }, camP); cam.position.copy(camP); _v.set(me.fx || me.pos.x, me.fy || 0, me.fz || me.pos.z); if (me.cut) camL.copy(_v); else camL.lerp(_v, 1 - Math.pow(0.0004, dt)); cam.lookAt(camL); want = clamp(62 - me.watch * 4.2, 26, 62);
      } else if (mode === "chute") { const p = out.g.position, a = out.yaw + Math.PI; camP.set(p.x + Math.sin(a) * 8.5, p.y + 3.4, p.z + Math.cos(a) * 8.5); if (me.cut) cam.position.copy(camP); else cam.position.lerp(camP, 1 - Math.pow(0.002, dt)); cam.lookAt(p.x, p.y + 1.6, p.z); want = 70; }
      me.cut = 0; fov += (want - fov) * Math.min(1, dt * 4); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
      // a beam full in the cockpit
      const W = G.el("white"); W.style.opacity = String(Math.round(((mode === "deck" || mode === "sight") ? me.lit * 0.3 : me.lit * 0.07) * 50) / 50);
    };

    // ------------------------------------------------------------ the frame
    let promptNow = "";
    function ask(label, fn, key) { if (label === promptNow) return; promptNow = label; G.hud.prompt(label || null, fn, key); }
    A.begin = function () {
      A.t = 0; mount(); S.start(); ctl.show(true); G.scene3.mood("dusk", "dusk", 1); G.nightK = 0.6; for (const l of C.lights) l.on = false; me.asym = 0;
      say("aimer", "Coast ahead.", 1);
    };
    A.step = function (dt) {
      if (!me || A.over) return; A.t += dt; const t = A.t;
      // dusk goes to night on the way in
      const k = clamp(t / 48, 0, 1); if ((A.mk = (A.mk || 0) - dt) <= 0) { A.mk = 0.25; G.scene3.mood("dusk", "night", k * 0.86); G.nightK = 0.6 + 0.4 * k; }
      for (const a of G.targets) a.litBy = 0;
      C.step(dt); for (const a of G.targets) if (a.lit != null) { a.lit += (clamp(a.litBy * 0.55, 0, 1) - a.lit) * Math.min(1, dt * 7); }
      plane.lit = me.lit; plane.nurse = me.nurse; K.cabinLit(me.lit);
      if (me.lit > 0.5 && me.up) { me.coned = (me.coned || 0) + dt; if (me.coned > 0.4) say("top", "They've got us! Turn!", 4, "lit" + Math.floor(t / 14)); } else me.coned = 0;
      stepTalk(dt); for (const w of A.wing) stepWing(w, dt); stepChutes(dt); stepGuns(dt); stepFighter(dt); drawTI(t); strip.tick(t);
      if (me.state === "home") stepHome(dt);
      if (out) stepOut(dt);
      if (me.up || me.ground) { stepDamage(dt); if (me.ground) roll(dt); else fly(dt); aimer(dt); stepStick(dt); stepGunners(dt); buttons(dt); }
      else if (out) { stepDamage(dt); ghost(dt); }
      else if (me.how === "lost" && me.fall) { me.vel.y -= 14 * dt; me.pos.addScaledVector(me.vel, dt); plane.group.position.copy(me.pos); plane.group.rotateX(-0.4 * dt); plane.group.rotateZ(1.6 * dt); if (me.pos.y < Math.max(0, G.groundAt(me.pos.x, me.pos.z)) + 2) { me.fall = false; plane.group.visible = false; C.blast(me.pos.x, 1, me.pos.z, 200, "wreck", {}); } }
      else if (me.how === "ditched") { plane.group.position.y = Math.max(-5, plane.group.position.y - dt * 0.35); me.vel.multiplyScalar(Math.exp(-dt * 1.6)); plane.group.position.x += me.vel.x * dt; plane.group.position.z += me.vel.z * dt; plane.group.rotation.x -= dt * 0.012; }
      plane.doors += clamp((me.doorsWant ? 1 : 0) - plane.doors, -dt * (me.hyd ? 0.7 : 0.3), dt * (me.hyd ? 0.6 : 0.25));
      legs(dt); plane.update(dt); S.own(me.view !== "chute" && !(me.finT && me.how !== "home"), me.rpm, clamp((me.af.speed - 100) / 70, 0, 1));
      if (me.finT) { me.finT -= dt; if (me.finT <= 0) settle(); }
    };
    function legs(dt) {
      plane.gear[0] = me.legs[0]; plane.gear[1] = me.legs[1]; if (!me.gearWant) return;
      // pumped down in three seconds; or wound down, one and then the other
      for (let i = 0; i < 2; i++) { if (!me.leg[i]) continue; if (me.hyd) me.legs[i] = Math.min(1, me.legs[i] + dt / (3 + i * 0.5)); else if (i === 0 || me.legs[0] >= 1 || !me.leg[0]) { me.legs[i] = Math.min(1, me.legs[i] + dt / (crew.engineer.hurt ? 14 : 8)); crew.engineer.load = 1; } }
      if (me.legs[0] >= 1 && me.legs[1] >= 1) say("engineer", "Two legs down.", 3, "gear2"); else if ((!me.leg[0] || !me.leg[1]) && (me.legs[0] >= 1 || me.legs[1] >= 1)) say("engineer", (me.leg[0] ? "Right" : "Left") + " leg's stuck up!", 5, "gear1");
    }
    function buttons(dt) {
      const home = me.state === "out", dx = HX0 - me.pos.x, dz = HZ - me.pos.z, d = Math.hypot(dx, dz);
      // home: the others are ahead of you, the three lights stand over the strip
      if (home && !me.ground) { say("engineer", "Follow the lights. East.", 1, "east"); if (d < 3400) say("engineer", "There's the strip.", 2, "strip"); if (me.gearWant && d < 1500 && me.alt > 160) say("engineer", "Get her down lower.", 2, "low"); }
      const canGear = home && !me.ground && !me.gearWant && d < 4000, danger = me.wing > 6 || me.live < 1.6 || (me.wounded >= 3);
      let label = "", lit = false, act = null;
      if (canGear) { label = "WHEELS"; lit = d < 2600; act = function () { me.gearWant = 1; me.leg[0] = !(me.parts[1].hp < -0.4); me.leg[1] = !(me.parts[2].hp < -0.4); S.thud(2); say("engineer", me.hyd ? "Wheels coming down." : "Winding them down by hand.", 3); }; }
      else if (!home && plane.rack > 0 && !me.doorsWant) { label = "DOORS"; lit = me.along != null && me.along < 1900 && me.along > 0; act = function () { me.doorsWant = 1; S.thud(3); }; }
      else if (plane.rack > 0 && me.doorsWant) { label = "DROP"; lit = plane.doors > 0.9 && me.along != null && Math.abs(me.along - 48) < 60 && Math.abs(me.cross) < 60; act = release; }
      if (label !== me.lab || lit !== me.labLit) { me.lab = label; me.labLit = lit; ctl.button("fire", !!label, lit, label || "DROP"); }
      ctl.button("alt", !me.ground, false, "VIEW");
      if (danger && !me.ground) ask("JUMP", bale, "E"); else if (label && !ctl.touch) ask(label, act, "SPACE"); else ask("");
      if (ctl.tapped("fire") && act) act();
      if (ctl.tapped("use") && danger && !me.ground) bale();
      if (ctl.tapped("alt")) { if (me.mode === "sight") { me.noSight = true; me.view = "deck"; } else { me.view = me.view === "deck" ? "chase" : "deck"; me.noSight = false; } }
      if (me.doorsWant && plane.rack > 0 && me.along < -1200 && me.stickT <= 0) me.doorsWant = 0;
    }
    A.stop = function () { ask(""); G.el("sight").style.display = "none"; G.el("white").style.opacity = "0"; ctl.show(false); S.own(false, [0, 0, 0, 0], 0); TI.visible = false; strip.g.visible = false; canopy.visible = false; cam.up.copy(UP); plane.deck(false); for (const e of me.eng) if (e.trail) e.trail.stop && e.trail.stop(); if (!plane.char) plane.group.visible = false; else plane.update(0.01); for (const k in crew) crew[k].group.visible = false; for (const w of A.wing) { if (w.trail) w.trail.stop(); if (w.state !== "gone") w.plane.group.visible = false; } if (N && N.plane) { N.up = false; N.plane.group.visible = false; if (N.trail) N.trail.stop(); } G.targets.length = 0; for (const g of C.guns) { g.mark = null; g.burst = 0; } };
    A.HOME = HOME; A.release = release; A.bale = bale; A.hurt = function (d, s) { hurt(d, s, 5); }; A.fighter = function () { return N; };
    return A;
  };
})();

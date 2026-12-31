/* ============================================================
   systems/prisonhounds.js: THE DOGS.

   Two shepherds and their officer live at a block kennel outside the south
   wire (dogs lying in it, tethered). They bark at a man who comes past too
   close, which is one more reason not to. When it is known that somebody is
   out (a count that finds the bed empty, or the alarm) the officer takes the
   two leads, puts the dogs on the ground where you came through the wire and
   they work out your line from there: nose down, weaving across it, at a
   jog, with him behind them.

   THEY FOLLOW WHAT YOU DID, not where you are. Every step you take on foot
   outside the wire leaves scent. Running water takes it: the drain down the
   field has some in the bottom, and a man who walks in it leaves nothing.
   The dogs come to where the line goes in, and the officer has to choose a
   way along it; runners run for the gate, so he tries that way first, and
   only comes back if he finds nothing. A car takes it too: they are left
   turning round where the door shut.

   CLOSE, THEY DO NOT NEED THE LINE: they wind you, or see you move, he lets
   go and they come. A dog in reach takes hold and hauls you down
   (systems/predator.js, the bite on land: the same hold and the same way out
   of it as any dog in this game). Shake it off and it stands off and bays
   until it goes again. Up off the ground, or shut in a car, they sit under
   you and bark, and everybody comes to that. With an officer over you they
   are called off, and the arrest is his.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate || !CBZ.WORLD) return;
  const g = CBZ.game;
  const EZ = (CBZ.WORLD.exit && CBZ.WORLD.exit.z) || 128;
  const KX = 26, KZ = 139;                                   // the kennel, open side south
  const WALK = 1.2, JOG = 3.3, RUN = 8.4;
  const NOSE = 13, EYES = 34, PASS = 17;                     // winds you; sees you move; barks at a man passing the kennel
  const CAP = 1500;
  const hyp = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const O = () => CBZ.prisonOutside;
  const floorY = (x, z) => (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) || 0;

  /* ---- 1. THE LINE YOU LEAVE --------------------------------------------- */
  // x, z, kind: 0 a dry step, 1 a step in the water, 2 the first step out of a car
  const L = { d: new Float32Array(CAP * 3), n: 0, car: false };
  function crumb(x, z, k) {
    if (L.n >= CAP) { L.d.copyWithin(0, 300); L.n -= 100; T.i = Math.max(0, T.i - 100); }
    const o = L.n * 3; L.d[o] = x; L.d[o + 1] = z; L.d[o + 2] = k; L.n++;
  }
  function inWater(x, z, y) {
    const F = CBZ.prisonField && CBZ.prisonField.plan;
    if (!F || (y || 0) > 0.5 || Math.abs(x - F.ditchX) > 0.85 || z < F.ditchZ0 || z > F.ditchZ1) return false;
    const k = (z - F.ditchZ0 - 70) / 72;                                      // dry on the crossings
    return !(z < F.ditchZ1 - 20 && k > -0.1 && Math.abs(k - Math.round(k)) * 72 < 1.7);
  }
  // (among the bags of the trash truck he is off the ground, and he smells of nothing but trash)
  const inTruck = () => !!(CBZ.prisonTruck && CBZ.prisonTruck.riding && CBZ.prisonTruck.riding());
  function layLine() {
    const P = CBZ.player;
    if (P.driving || inTruck()) { L.car = true; return; }
    const x = P.pos.x, z = P.pos.z, o = (L.n - 1) * 3, wet = inWater(x, z, P.pos.y);
    if (L.n && hyp(x, z, L.d[o], L.d[o + 1]) < 1.15) return;
    crumb(x, z, L.car && L.n ? 2 : wet ? 1 : 0); L.car = false;
    if (wet && P.speed > 0.4) {
      if (CBZ.worldSfx) CBZ.worldSfx("splash", x, z, { y: 0, ref: 2.4, volume: 0.22 + 0.06 * Math.min(4, P.speed), gap: 0.16, pitch: 1.25 });
      if (CBZ.guardHear) CBZ.guardHear(x, z, 4 + P.speed * 1.4, { type: "splash", player: true });
    }
  }

  /* ---- 2. THE KENNEL, THE DOGS, THE LEADS --------------------------------- */
  const T = { st: "rest", t: 0, i: 0, dir: 1, cx: 0, cz: 0, r: 0, dogs: [], man: null, warn: 0, bark: 0, lost: 0, said: 0, built: false };
  let leads = null;
  const SEG = 9;
  function* build() {
    T.dogs.length = 0; T.man = null; T.st = "rest"; T.built = false; leads = null;
    const K = CBZ.prisonKit; if (!K || !CBZ.dogModel || !CBZ.addBox) return;
    const ROOT = CBZ.prisonRoot || CBZ.scene;
    // block back and three cheeks under a sheet roof, a slab in front of it
    const wall = (x, z, w, d, h) => { const m = CBZ.addBox(x, h / 2, z, w, h, d, 0x9aa3ad, { solid: true, blockLOS: true, y0: 0, y1: h }); K.skinBox(m, "concrete", 0xa3a7ab); };
    wall(KX, KZ - 1.5, 6.2, 0.2, 1.9);
    for (const s of [-3, 0, 3]) wall(KX + s, KZ - 0.4, 0.2, 2.2, 1.75);
    K.stat(new THREE.BoxGeometry(6.7, 0.06, 3.0), K.skin("steel", 0x5b6670), KX, 1.86, KZ - 0.35, { rx: 0.05 });
    K.stat(new THREE.BoxGeometry(6.6, 0.1, 5.4), K.skin("concrete", 0x9ea3a8), KX, 0.05, KZ + 1.0, { cast: false });
    for (const s of [-1, 1]) {
      const bowl = new THREE.CylinderGeometry(0.13, 0.10, 0.07, 14, 1, true); K.stat(bowl, K.skin("steel", 0xb9c0c6, 0.35), KX + s * 2.6, 0.135, KZ + 1.3, { cast: false });
      K.stat(new THREE.CircleGeometry(0.12, 14), K.skin("steel", 0x39464d, 0.2), KX + s * 2.6, 0.142, KZ + 1.3, { rx: -Math.PI / 2, cast: false });
      K.stat(new THREE.TorusGeometry(0.05, 0.009, 5, 12), K.skin("steel", 0x6b7480), KX + s * 1.5, 0.62, KZ - 1.36, { cast: false });       // the ring a lead is clipped to
    }
    K.sign("K-9", KX, 1.35, KZ - 1.62, 0.9, 0.36, Math.PI, "#f3f3ef", "#1f3a5f");
    // the water in the bottom of the drain: what it is for
    const F = CBZ.prisonField && CBZ.prisonField.plan;
    if (F) {
      let z0 = F.ditchZ0 + 0.5; const water = K.skin("steel", 0x27343a, 0.12), run = (a, b) => { if (b > a + 1) K.stat(new THREE.PlaneGeometry(1.5, b - a), water, F.ditchX, 0.03, (a + b) / 2, { rx: -Math.PI / 2, cast: false }); };
      for (let z = F.ditchZ0 + 70; z < F.ditchZ1 - 20; z += 72) { run(z0, z - 1.6); z0 = z + 1.6; }
      run(z0, F.ditchZ1 - 0.2);
    }
    // the dogs
    for (const s of [-1, 1]) {
      yield;
      const rig = CBZ.dogModel.build("shepherd", s < 0 ? 13 : 28), G = rig.group, D = rig.dims;
      const d = {
        kind: "dog", animal: true, rig: rig, group: G, pos: G.position, dims: D, home: { x: KX + s * 1.5, z: KZ + 0.75 }, ring: { x: KX + s * 1.5, y: 0.57, z: KZ - 1.34 },
        species: { id: "prison_dog", name: "Dog", danger: 0.6, scale: 0.75 * D.K, bite: 8 }, hp: 90, maxHp: 90, dead: false, ko: 0,
        heading: Math.PI / 2, faceH: Math.PI / 2, speed: 0, side: s, post: "lie", look: null, bk: 0, bark: false, sniff: 0, alert: 0, aggr: 0, shy: 0, rest: 2 + s, up: 0, out: 0,
      };
      const M = CBZ.dogModel.mouth(rig); d._jawL = M; d._jawGripL = { x: M.x - 0.03 * D.K, y: M.y - 0.02 * D.K, z: 0 };
      CBZ.dogModel.collar(rig, 0x1b1a19);
      G.userData.canid = { id: "shepherd", rig: rig, mass: D.mass, K: D.K, withers: D.withers, rng: rig.rng, P: D.row };
      G.traverse((o) => { o.userData.dynamic = true; });
      ROOT.add(G); T.dogs.push(d); home(d);
    }
    leads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 5), CBZ.cmat(0x3a2a1c), SEG * 2);
    leads.frustumCulled = false; leads.userData.dynamic = true; leads.castShadow = false; ROOT.add(leads);
    if (CBZ.spawnGuard) T.man = CBZ.spawnGuard([[KX + 4.6, KZ + 1.2], [KX - 4.6, KZ + 2.4]], 1.6, 18, 0.65, { post: "k9" });
    T.built = true;
  }
  function home(d) {
    d.pos.set(d.home.x, 0.1, d.home.z); d.heading = d.faceH = Math.PI / 2 + d.side * 0.25; d._pace = 0; d.speed = 0; d.post = "lie"; d.shy = 0; d.look = null; d.aggr = 0; d.alert = 0;
    face(d);
  }
  function face(d) { if (CBZ.faceAnimalHeading) CBZ.faceAnimalHeading(d, d.faceH); else d.group.rotation.y = -d.faceH; }

  // legs: a clamped turn, along the facing, walls stop it
  function run(d, spd, dt, hard) {
    const fd = clamp(wrap(d.heading - d.faceH), -(hard ? 8 : 4.6) * dt, (hard ? 8 : 4.6) * dt);
    d.faceH += fd;
    const s = CBZ.animalPace ? CBZ.animalPace(d, spd, wrap(d.heading - d.faceH), dt) : spd, p = d.pos;
    if (s > 0) {
      p.x += Math.cos(d.faceH) * s * dt; p.z += Math.sin(d.faceH) * s * dt;
      if (CBZ.collideSlide) { try { CBZ.collideSlide(p, 0.3, p.y, p.y + d.dims.withers); } catch (e) {} }
    }
    p.y = kennelY(p.x, p.z); d.speed = s; face(d);
  }
  function kennelY(x, z) { return Math.abs(x - KX) < 3.3 && z > KZ - 1.7 && z < KZ + 3.7 ? 0.1 : floorY(x, z); }
  function goTo(d, x, z, spd, dt, near, hard) {
    const q = hyp(x, z, d.pos.x, d.pos.z);
    if (q <= near) { d.heading = d.faceH; run(d, 0, dt, hard); return true; }
    d.heading = Math.atan2(z - d.pos.z, x - d.pos.x);
    run(d, Math.min(spd, q * 3 + 0.4), dt, hard);
    return false;
  }
  function voice(kind, d) { if (CBZ.dogVoice) CBZ.dogVoice(kind, d.pos.x, d.pos.z, 1); if (kind === "bark") d.bark = true; }
  function bay(d, dt, gap) { d.bk -= dt; if (d.bk <= 0) { d.bk = gap * (0.7 + 0.6 * d.rig.rng()); voice("bark", d); } }
  function animate(d, dt) {
    if (d._seizing) return;                                  // the bite poses it
    const c = d.c || (d.c = { limp: [0, 0, 0, 0], ground: kennelY });
    c.x = d.pos.x; c.z = d.pos.z; c.y = d.pos.y; c.heading = d.faceH;
    c.posture = d.speed > 0.3 ? "stand" : d.post; c.alert = d.alert; c.aggr = d.aggr; c.fear = 0; c.happy = d.happy || 0; c.sniff = d.sniff; c.bark = d.bark; d.bark = false;
    c.lookYaw = 0; c.lookPitch = 0;
    if (d.look) {
      const off = wrap(Math.atan2(d.look.z - d.pos.z, d.look.x - d.pos.x) - d.faceH);
      if (Math.abs(off) < 1.7) c.lookYaw = -off;
      c.lookPitch = Math.atan2((d.look.y || 0) + 1.3 - d.pos.y - 0.7, Math.max(0.8, hyp(d.look.x, d.look.z, d.pos.x, d.pos.z))) * 0.8;
    }
    c.pant = null; c.threat = d.aggr > 0.8 && d.speed < 0.3 ? 0.7 : 0; c.lunge = c.gape = c.hold = 0; c.mouthTo = null; c.idle = true;
    CBZ.dogModel.animate(d.rig, dt, c);
    if (CBZ.canid && d.rig.mouthOk && CBZ.canid.jawLocal) {
      CBZ.canid.jawLocal(d.rig, d.group, d.faceH, d._jawL);
      d._jawGripL.x = d._jawL.x - 0.03 * d.dims.K; d._jawGripL.y = d._jawL.y - 0.02 * d.dims.K; d._jawGripL.z = d._jawL.z;
    }
  }
  // the lead: from the ring or his fist to the collar, slack or tight
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _fist = new THREE.Vector3(), _n = new THREE.Vector3(), _al = new THREE.Vector3();
  function fist() {
    const p = T.man.group.position, r = T.man.group.rotation.y, s = Math.sin(r), c = Math.cos(r);
    return _fist.set(p.x + s * 0.40 - c * 0.14, p.y + 1.02, p.z + c * 0.40 + s * 0.14);
  }
  function drawLeads(held) {
    for (let k = 0; k < 2; k++) {
      const d = T.dogs[k], on = d.lead !== 0, h = d.dims.withers * 0.92;
      const ax = held ? _fist.x : d.ring.x, ay = held ? _fist.y : d.ring.y, az = held ? _fist.z : d.ring.z;
      const bx = d.pos.x + Math.cos(d.faceH) * 0.30, bz = d.pos.z + Math.sin(d.faceH) * 0.30, by = d.pos.y + (d.post === "lie" && d.speed < 0.3 ? 0.30 : h);
      const len = held ? 3.0 : 2.6, q = Math.hypot(bx - ax, by - ay, bz - az), sag = 0.5 * Math.sqrt(Math.max(0, len * len - q * q)), lo = kennelY((ax + bx) / 2, (az + bz) / 2) + 0.02;
      let px = ax, py = ay, pz = az;
      for (let i = 1; i <= SEG; i++) {
        const u = i / SEG, x = ax + (bx - ax) * u, z = az + (bz - az) * u, y = Math.max(lo, ay + (by - ay) * u - sag * 4 * u * (1 - u) * 0.8);
        _v.set(x - px, y - py, z - pz); const l = _v.length() || 1e-4;
        _p.set((x + px) / 2, (y + py) / 2, (z + pz) / 2); _q.setFromUnitVectors(_u, _v.divideScalar(l)); _s.set(1, on ? l : 0, 1);
        leads.setMatrixAt(k * SEG + i - 1, _m.compose(_p, _q, _s)); px = x; py = y; pz = z;
      }
    }
    leads.instanceMatrix.needsUpdate = true;
  }

  /* ---- 3. THE MAN ---------------------------------------------------------- */
  const fit = (gd) => !!(gd && gd.group && !gd.dead && !(gd.ko > 0));
  function say(line) { const now = g.elapsed || 0; if (T.man && now - T.said > 2.5 && CBZ.prisonSay) { T.said = now; try { CBZ.prisonSay(T.man, line, { force: true, secs: 1.8 }); } catch (e) {} } }
  // systems/prisonschedule.js dutyStep walks him when nothing hotter has him
  function manStep(gd, dt) {
    if (T.st === "rest" || T.st === "loose") return false;
    const p = gd.group.position, a = T.dogs[0];
    if (T.st === "called") {
      if (T.t < 1.2) { CBZ.guardStand(gd, dt); CBZ.guardFaceTo(gd, KX, KZ, 0.0001, dt); return true; }
      if (hyp(p.x, p.z, KX, KZ + 1.9) > 0.7 && T.got < 0.05 && T.t < 14) { CBZ.guardWalkTo(gd, KX, KZ + 1.9, 3.0, dt, 0.4); return true; }
      T.got += dt; CBZ.guardStand(gd, dt); CBZ.guardFaceTo(gd, KX, KZ - 1, 0.0001, dt);
      return true;
    }
    if (T.st === "held") { const P = CBZ.player.pos; if (hyp(p.x, p.z, P.x, P.z) > 2.2) CBZ.guardWalkTo(gd, P.x, P.z, 3.6, dt, 1.8); else { CBZ.guardStand(gd, dt); CBZ.guardFaceTo(gd, P.x, P.z, 0.0001, dt); } return true; }
    // a lead's length behind the dog that has the line
    const bx = a.pos.x - Math.cos(a.faceH) * 1.9, bz = a.pos.z - Math.sin(a.faceH) * 1.9, q = hyp(p.x, p.z, bx, bz);
    if (q > 0.5) CBZ.guardWalkTo(gd, bx, bz, clamp(1.4 + q * 1.3, 1.6, 4.6), dt, 0.35); else { CBZ.guardStand(gd, dt); CBZ.guardFaceTo(gd, a.pos.x, a.pos.z, 0.0001, dt); }
    return true;
  }
  const DUTY = { kind: "hounds", torch: true, step: manStep };

  /* ---- 4. THE HUNT ----------------------------------------------------------- */
  function set(st) { T.st = st; T.t = 0; }
  function known() {
    const o = O(); if (!o || !o.isOut || !o.isOut() || !L.n) return false;
    const SC = CBZ.prisonSchedule;
    return o.alarm() || !!(SC && SC.searching && SC.searching());
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), ray = new THREE.Raycaster();
  function sightTo(d, P) {
    if (!CBZ.losRaycast) return true;
    _a.set(d.pos.x, d.pos.y + 0.75, d.pos.z); _b.set(P.pos.x, P.pos.y + (P.prone ? 0.3 : P.crouch ? 0.9 : 1.4), P.pos.z).sub(_a);
    const q = _b.length(); if (q < 0.5) return true;
    ray.near = 0; ray.far = q - 0.3; ray.set(_a, _b.divideScalar(q));
    const h = CBZ.losRaycast(ray); return !(h && h.length);
  }
  function windsHim(d, P) {
    const q = hyp(d.pos.x, d.pos.z, P.pos.x, P.pos.z);
    if (q > EYES || P.pos.z < EZ || inTruck()) return false;
    if (inWater(P.pos.x, P.pos.z, P.pos.y) && P.speed < 0.5) return q < 4;               // down in the drain and still: they go past
    if (q < NOSE * (P.prone ? 0.7 : 1)) return true;
    const mv = P.driving ? 1 : clamp(P.speed / 5, 0, 1) * (P.crouch ? 0.45 : P.prone ? 0.2 : 1);
    if (q > EYES * mv) return false;
    return Math.abs(wrap(Math.atan2(P.pos.z - d.pos.z, P.pos.x - d.pos.x) - d.faceH)) < 1.75 && sightTo(d, P);
  }
  function letGo() {
    set("loose"); say("Get him!");
    for (const d of T.dogs) { d.lead = 0; d.shy = 0; }
    if (fit(T.man)) { T.man.investigate = { x: CBZ.player.pos.x, z: CBZ.player.pos.z, t: 14, scan: 0, type: "dogs", player: true }; T.man._returning = false; }
  }
  // where the line starts again after water or a car, from where the dog stands
  function pickUp(d, r) {
    for (let i = T.i + 1; i < L.n; i++) { const o = i * 3; if (L.d[o + 2] !== 1 && hyp(L.d[o], L.d[o + 1], d.pos.x, d.pos.z) < r) return i; }
    return -1;
  }
  function second(b, a, dt) {                                 // the other dog keeps to the flank of the first
    const h = a.faceH, x = a.pos.x - Math.cos(h) * 0.7 - Math.sin(h) * 0.95, z = a.pos.z - Math.sin(h) * 0.7 + Math.cos(h) * 0.95;
    goTo(b, x, z, Math.max(1.4, a.speed * 1.25 + 0.6), dt, 0.18, false); b.sniff = a.sniff > 0 && b.speed > 0.3 ? 0.55 : 0; b.alert = a.alert; b.post = "stand"; b.look = null;
  }
  function track(dt) {
    const a = T.dogs[0], b = T.dogs[1], man = fit(T.man) ? T.man.group.position : null;
    a.post = "stand"; a.look = null; a.aggr = b.aggr = 0;
    // on the lead: he sets how far ahead they get
    const back = man ? hyp(man.x, man.z, a.pos.x, a.pos.z) : 0, pull = clamp((4.4 - back) / 1.4, 0, 1);
    const o = T.i * 3;
    if (T.st === "track") {
      if (T.i >= L.n) { a.sniff = 0.6; run(a, 0, dt); second(b, a, dt); if (T.t > 6) { T.cx = a.pos.x; T.cz = a.pos.z; T.wet = false; set("cast"); } return; }
      if (L.d[o + 2] !== 0 && T.i > 0) { T.cx = a.pos.x; T.cz = a.pos.z; T.wet = L.d[o + 2] === 1; T.dir = 1; T.turned = false; set("cast"); say(T.wet ? "He's in the water." : "Lost it."); return; }
      const lift = (T.t % 7) > 6.1;                           // the head comes up now and then to check the air
      a.sniff = lift ? 0 : 0.85; a.alert = lift ? 0.8 : 0.3;
      const x = L.d[o], z = L.d[o + 1], q = hyp(x, z, a.pos.x, a.pos.z);
      a.heading = Math.atan2(z - a.pos.z, x - a.pos.x) + Math.sin(T.t * 2.3) * (q > 6 ? 0.15 : 0.42);
      run(a, (q > 9 ? 4.4 : JOG) * pull, dt); bay(a, dt, 6);
      if (q < 1.1) T.i++;
      else if (q < 3) { const k = T.i + 1; if (k < L.n && L.d[k * 3 + 2] === 0 && hyp(L.d[k * 3], L.d[k * 3 + 1], a.pos.x, a.pos.z) < q) T.i = k; }
    } else {                                                  // casting for it
      a.sniff = 0.9; a.alert = 0.4;
      const k = T.t > 0.5 ? pickUp(a, 5) : -1;
      if (k >= 0) { T.i = k; a.bk = 0; bay(a, dt, 0.4); set("track"); say("Here! They've got it."); return; }
      if (T.wet) {
        // along the bank, side to side over the water, the way a runner would have gone first
        const z = T.cz + T.dir * (T.t * 2.3), F = CBZ.prisonField.plan, off = Math.sin(T.t * 0.8) * 4.2;
        if (Math.abs(z - T.cz) > 130 || z > F.ditchZ1 + 3 || z < F.ditchZ0 - 3) { if (T.turned) { lost(); return; } T.turned = true; T.dir = -T.dir; T.cz = z; T.t = 0.6; if (T.dir < 0) say("Back up. Other way."); }
        goTo(a, F.ditchX + off, z, 3.4 * Math.max(0.25, pull), dt, 0.3);
      } else {
        const r = 2 + T.t * 0.6, th = T.t * 1.5;
        if (T.t > 20) { lost(); return; }
        goTo(a, T.cx + Math.cos(th) * r, T.cz + Math.sin(th) * r, 3.0 * Math.max(0.25, pull), dt, 0.3);
      }
    }
    second(b, a, dt);
  }
  function lost() { say("Gone. Take them in."); set("home"); }
  function seize(d) {
    if (!CBZ.predatorSeize || CBZ.player.dead) return;
    const P = CBZ.player, h = CBZ.predatorSeize(d, P, { style: "worry", dps: 0, hold: 9, qteMax: 3, nonLethal: true, cause: "taken down by a prison dog",
      jaw: CBZ.creatureJawPoint ? CBZ.creatureJawPoint(d) : d._jawL,
      onEnd: function (r) { d.heading = d.faceH = d.heading || d.faceH || 0; d._pace = 0; d.shy = r === "escaped" ? 5 : 3.5; T.lastBite = r; } });
    if (h) { T.bites = (T.bites || 0) + 1; voice("growl", d); if (CBZ.hurtPlayer) CBZ.hurtPlayer(7, d.pos.x, d.pos.z, { weapon: "fist", zone: "arm", power: 0.12, stun: 0.1, shake: 0.4, reacted: true, sfx: "hit" }); }
  }
  function chase(dt) {
    const P = CBZ.player, pp = P.pos, shut = !!(CBZ.outOfJaws && CBZ.outOfJaws(P)), up = pp.y - floorY(pp.x, pp.z) > 1.5 && P.grounded !== false;
    let near = 1e9, cop = null;
    for (const gd of CBZ.guards || []) if (fit(gd) && hyp(gd.group.position.x, gd.group.position.z, pp.x, pp.z) < 2.6 && Math.abs(gd.group.position.y - pp.y) < 1.2) { cop = gd; break; }
    const law = CBZ.prisonArrestPhase && CBZ.prisonArrestPhase(), esc = CBZ.jailEscortPhase && CBZ.jailEscortPhase();
    for (const d of T.dogs) {
      const q = hyp(d.pos.x, d.pos.z, pp.x, pp.z); near = Math.min(near, q);
      d.look = pp; d.sniff = 0; d.alert = 1; d.aggr = 1; d.post = "stand"; d.shy -= dt;
      if (d._seizing) { if (cop) { CBZ.predatorRelease(P, "called off"); set("held"); } continue; }
      if (P.dead || esc || law || cop) { set("held"); continue; }
      if (shut || up || d.shy > 0 || (CBZ.predatorSeized && CBZ.predatorSeized(P))) {
        // it cannot have you, or has had enough of you for a moment: round you, out of reach, telling everybody
        const th = Math.atan2(d.pos.z - pp.z, d.pos.x - pp.x) + 0.45 * d.side, r = shut ? 3.4 : 2.7;
        goTo(d, pp.x + Math.cos(th) * r, pp.z + Math.sin(th) * r, q > 6 ? RUN : 2.2, dt, 0.25, true);
        if (d.speed < 0.6) { d.heading = Math.atan2(pp.z - d.pos.z, pp.x - d.pos.x); run(d, 0, dt, true); }
        bay(d, dt, 0.75);
        if ((T.cry -= dt) <= 0) { T.cry = 2.5; if (CBZ.guardHear) CBZ.guardHear(pp.x, pp.z, 90, { type: "bark", player: true }); if (fit(T.man) && !(T.man.hunt > 0)) T.man.investigate = { x: pp.x, z: pp.z, t: 8, scan: 0, type: "dogs", player: true }; }
        continue;
      }
      if (q > 1.5) { const lead = clamp(q / RUN, 0, 0.7); goTo(d, pp.x + (P.vx || 0) * lead, pp.z + (P.vz || 0) * lead, RUN, dt, 0.9, true); if (q > 5) bay(d, dt, 1.4); if (q < 2.0 && Math.abs(wrap(Math.atan2(pp.z - d.pos.z, pp.x - d.pos.x) - d.faceH)) < 0.6) seize(d); }
      else { d.heading = Math.atan2(pp.z - d.pos.z, pp.x - d.pos.x); run(d, 0, dt, true); if (Math.abs(wrap(d.heading - d.faceH)) < 0.6) seize(d); }
    }
    // gone: too far, or a car that did not stop for them
    if (near > (shut ? 45 : 60)) { T.far = (T.far || 0) + dt; if (T.far > 2) { T.far = 0; reel(); } } else T.far = 0;
  }
  function reel() {                                           // back on the lead, back on the line
    for (const d of T.dogs) { d.lead = 1; d.aggr = 0; }
    T.i = L.n - 1; for (let i = L.n - 1; i >= 0; i--) if (hyp(L.d[i * 3], L.d[i * 3 + 1], T.dogs[0].pos.x, T.dogs[0].pos.z) < 8) { T.i = i; break; }
    set("track");
  }
  function heldTick(dt) {
    const P = CBZ.player, out = O() && O().isOut();
    for (const d of T.dogs) {
      const q = hyp(d.pos.x, d.pos.z, P.pos.x, P.pos.z); d.look = P.pos; d.alert = 1; d.aggr = 0.5; d.sniff = 0; d.post = T.t > 4 ? "sit" : "stand";
      if (q < 2.2) { d.heading = Math.atan2(d.pos.z - P.pos.z, d.pos.x - P.pos.x); run(d, 1.6, dt, true); }
      else { d.heading = Math.atan2(P.pos.z - d.pos.z, P.pos.x - d.pos.x); run(d, 0, dt, true); if (T.t < 5) bay(d, dt, 1.5); }
    }
    const busy = (CBZ.prisonArrestPhase && CBZ.prisonArrestPhase()) || (CBZ.jailEscortPhase && CBZ.jailEscortPhase()) || (CBZ.playerDowned && CBZ.playerDowned());
    if (!out) { set("home"); return; }
    if (!busy && T.t > 5 && !P.dead) letGo();                  // he got up and ran
  }
  function homeTick(dt) {
    let all = true;
    const p = CBZ.player.pos, unseen = hyp(p.x, p.z, T.dogs[0].pos.x, T.dogs[0].pos.z) > 130 && hyp(p.x, p.z, KX, KZ) > 130;
    for (const d of T.dogs) {
      d.look = null; d.sniff = 0; d.alert = 0.2; d.aggr = 0; d.lead = 1; d.post = "stand";
      if (unseen && T.t > 4) { home(d); continue; }
      const far = Math.abs(d.pos.x - d.home.x) > 0.4 || d.pos.z > d.home.z + 0.4;
      if (far) { all = false; goTo(d, d.home.x, d.pos.z > KZ + 4 ? KZ + 4.2 : d.home.z, 2.6, dt, 0.2); } else { d.heading = Math.PI / 2 + d.side * 0.25; run(d, 0, dt); }
    }
    if (all) { for (const d of T.dogs) d.post = "lie"; set("rest"); T.lost = g.elapsed || 0; }
  }
  // at the kennel, on the ring: they lie, one gets up and looks, they mark a man going by
  function restTick(dt) {
    const P = CBZ.player, q = hyp(P.pos.x, P.pos.z, KX, KZ + 1), cop = g.role === "cop";
    const loud = P.crouch ? 0.55 : P.speed > 4 ? 1.25 : 1, near = !cop && P.pos.z > EZ + 0.5 && q < PASS * loud && !P.driving && !inTruck();
    T.warn = near ? T.warn + dt : Math.max(0, T.warn - dt * 0.5);
    for (const d of T.dogs) {
      d.sniff = 0; d.aggr = 0;
      if (T.warn > 0.4 + 0.5 * (d.side > 0)) {
        d.post = "stand"; d.look = P.pos; d.alert = 1; d.aggr = q < 7 ? 1 : 0.4;
        const h = Math.atan2(P.pos.z - d.pos.z, P.pos.x - d.pos.x); d.heading = h; run(d, 0, dt); bay(d, dt, 0.9);
        T.bark -= dt;
        if (T.bark <= 0) { T.bark = 3; if (CBZ.guardHear) CBZ.guardHear(P.pos.x, P.pos.z, 40, { type: "bark", player: true }); if (fit(T.man) && !(T.man.hunt > 0) && !T.man.investigate) T.man.investigate = { x: P.pos.x, z: P.pos.z, t: 9, scan: 0, type: "dogs", player: true }; }
      } else {
        d.look = q < 40 && d.up > 0 ? P.pos : null; d.alert = 0.25; d.rest -= dt;
        if (d.rest <= 0) { d.up = d.up > 0 ? 0 : 1; d.rest = d.up ? 5 + 6 * d.rig.rng() : 14 + 22 * d.rig.rng(); }
        d.post = d.up > 0 ? (d.side > 0 ? "sit" : "stand") : "lie"; d.heading = Math.PI / 2 + d.side * 0.25; run(d, 0, dt);
      }
    }
  }
  function calledTick(dt) {
    for (const d of T.dogs) { d.post = "stand"; d.alert = 1; d.happy = 0.7; d.sniff = 0; d.look = fit(T.man) ? T.man.group.position : null; d.heading = Math.PI / 2; run(d, 0, dt); bay(d, dt, 1.6); }
    if (T.got > 1.6 || !fit(T.man)) {
      for (const d of T.dogs) { d.lead = 1; d.happy = 0; }
      T.i = 0; set("track"); say("Find him.");
    }
  }

  let poll = null;
  function reset() {
    L.n = 0; L.car = false; T.warn = 0; T.i = 0; T.got = 0; T.cry = 0; T.bites = 0; T.lastBite = null; T.said = -9;
    for (const d of T.dogs) { d.lead = 1; if (d._seizing && CBZ.predatorRelease) CBZ.predatorRelease(d, "released"); home(d); }
    set("rest"); if (fit(T.man) && T.man._duty === DUTY) T.man._duty = null;
  }
  // before entities/guards.js thinks (20): the kennel officer keeps to the dogs
  // unless he has you in front of him himself
  CBZ.onUpdate(19.92, function () {
    if (!T.built || !g || g.mode !== "escape" || !fit(T.man)) return;
    const gd = T.man, P = CBZ.player, mine = gd.group.position, d = hyp(mine.x, mine.z, P.pos.x, P.pos.z);
    if (gd.hunt > 0 && (P.pos.z < EZ || d > 48)) { gd.hunt = 0; gd._chase = null; }
    if (gd.investigate && gd.investigate.z < EZ) gd.investigate = null;
    if (T.st !== "rest" && T.st !== "loose" && !gd._duty && !(gd.hunt > 0)) { gd._duty = DUTY; gd.investigate = null; }
  });
  CBZ.onUpdate(47.2, function (dt) {
    if (!T.built || !g || g.mode !== "escape" || g.state !== "playing") return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    dt = Math.min(0.1, dt || 0);
    const P = CBZ.player, out = !!(O() && O().isOut && O().isOut());
    if (out && !P.dead && g.role !== "cop") layLine(); else if (!out && L.n) L.n = 0;
    const eye = hyp(P.pos.x, P.pos.z, T.dogs[0].pos.x, T.dogs[0].pos.z), idle = T.st === "rest";
    const show = eye < 240; for (const d of T.dogs) d.group.visible = show; leads.visible = eye < 70;
    if (idle && !out && eye > 150) return;
    T.t += dt;
    if (!out && !idle && T.st !== "home" && T.st !== "held") set("home");
    if (idle && known() && (g.elapsed || 0) - T.lost > 60) { T.got = 0; set("called"); say("Dogs out!"); }
    if (T.st === "track" || T.st === "cast" || T.st === "called") { for (const d of T.dogs) if (!P.dead && out && T.st !== "called" && windsHim(d, P)) { letGo(); break; } }
    if (T.st === "rest") restTick(dt);
    else if (T.st === "called") calledTick(dt);
    else if (T.st === "track" || T.st === "cast") track(dt);
    else if (T.st === "loose") chase(dt);
    else if (T.st === "held") heldTick(dt);
    else if (T.st === "home") homeTick(dt);
    if (!show) return;
    const on = T.st === "track" || T.st === "cast" || T.st === "home";
    if (eye < 90) for (const d of T.dogs) animate(d, dt);
    if (leads.visible) {
      const held = on && fit(T.man) && hyp(T.man.group.position.x, T.man.group.position.z, T.dogs[0].pos.x, T.dogs[0].pos.z) < 6;
      if (held) {
        fist(); const a = T.dogs[0]; _al.set(a.pos.x - _fist.x, 0, a.pos.z - _fist.z).normalize(); _n.set(_al.z, 0, -_al.x);
        if (CBZ.verbs && CBZ.verbs.touch) CBZ.verbs.touch(T.man, { key: "lead", arm: "r", kind: "handle", point: _fist, normal: _n, axis: _al, sustain: true, step: false });
      }
      drawLeads(held || on);
    }
  });
  CBZ.prisonHounds = {
    audit: function () { return { st: T.st, t: +T.t.toFixed(1), i: T.i, line: L.n, wet: !!T.wet, dir: T.dir, bites: T.bites || 0, last: T.lastBite || null, warn: +T.warn.toFixed(1),
      man: T.man && { x: +T.man.group.position.x.toFixed(1), z: +T.man.group.position.z.toFixed(1), duty: !!T.man._duty, hunt: +(T.man.hunt || 0).toFixed(1) },
      dogs: T.dogs.map((d) => ({ x: +d.pos.x.toFixed(1), z: +d.pos.z.toFixed(1), v: +d.speed.toFixed(1), post: d.post, lead: d.lead, shy: +d.shy.toFixed(1), on: !!d._seizing })) }; },
    reset: reset, _T: T, _L: L, inWater: inWater,
  };
  if (CBZ.definePrison) CBZ.definePrison("systems/prisonhounds.js", build);
})();

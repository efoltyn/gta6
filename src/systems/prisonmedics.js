/* ============================================================
   systems/prisonmedics.js — A MAN DOWN IN THE PRISON IS COME FOR.

   He used to lie there until he stood up again, and a dead man lay in the
   yard for the rest of the run. Now, for one case at a time (the living
   first):

     found    an officer who can see him walks over. Nobody saw it: a friend
              runs and fetches one; a body in a corner lies until somebody
              passes it.
     checked  the officer kneels, two fingers on the neck, then stands and
              calls it on the shoulder mic.
     cleared  he posts himself at the feet and moves people back.
     fetched  the two orderlies take the litter off its brackets in the
              infirmary and bring it at a trot, one at each end.
     loaded   litter down beside him, wounds dressed (or a sheet drawn over
              him), hands under him, across, up on a word.
     carried  the living head first to a ward bed; the dead feet first, under
              the sheet, out of everybody's sight.
     ward     Doc Mercer lifts him across, works on him (sling, head bandage,
              splint: systems/prisonhurt.js), and he lies there for hours of
              prison time. Then he gets up and goes back out wearing it.

   The litter is one rigid thing: its two bearers stand at its two ends, the
   rear man follows the front man's pull (a trailer, so it turns corners like
   one), and both pairs of hands are solved onto the poles every frame.
   Anything that breaks the crew (a fight, a gun, a cuff) sets it down.

     CBZ.prisonMedics.state()   { state, case, ward } for a probe
     CBZ.prisonMedics.call(a)   open a case on him now (a guard need not see)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now;
  const V3 = () => new THREE.Vector3();
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ease = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const HOUR = 30;                                  // s of play in one prison hour
  const name = (n) => (n && n.data && n.data.name) || "";
  const byName = (s) => (CBZ.npcs || []).find((n) => name(n) === s) || null;
  const posOf = (a) => a.group.position;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  /* ================================================================ THE LITTER
     Two ash poles 2.44 m long, 54 cm apart, a canvas bed between them, four
     folding legs that hold it 22 cm off the ground, two webbing straps. */
  const POLE_X = 0.27, HANDLE_Z = 1.10, POLE_Y = 0.22, PAD_Y = 0.235, SPAN = HANDLE_Z * 2;
  const SHEET = { nx: 12, nz: 24, w: 0.50, l: 1.14 };
  let L = null, rack = null;
  // the wall facing the door: bare from the curtain track to the sharps box, and
  // straight across the open floor from the way out
  const RACK = { x: 41.75, y: 1.32, z: 95.2 }, HANG = { x: RACK.x - 0.02, y: RACK.y - 0.03 }, STEP_X = RACK.x - 0.80;
  function bakeLitter() {
    const BGU = THREE.BufferGeometryUtils, merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
    const parts = [];
    const col = (g, hex) => {
      const c = new THREE.Color(hex), n = g.attributes.position.count, A = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { A[i * 3] = c.r; A[i * 3 + 1] = c.g; A[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(A, 3)); g.deleteAttribute("uv"); parts.push(g.index ? g.toNonIndexed() : g);
    };
    const box = (w, h, d, x, y, z, hex, ry) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); col(g, hex); };
    for (const s of [-1, 1]) {
      const p = new THREE.CylinderGeometry(0.019, 0.019, 2.44, 8); p.rotateX(Math.PI / 2); p.translate(s * POLE_X, POLE_Y, 0); col(p, 0x9a7446);
      for (const e of [-1, 1]) {
        const h = new THREE.CylinderGeometry(0.024, 0.024, 0.17, 8); h.rotateX(Math.PI / 2); h.translate(s * POLE_X, POLE_Y, e * HANDLE_Z); col(h, 0x26282b);
        box(0.03, POLE_Y - 0.03, 0.05, s * POLE_X, (POLE_Y - 0.03) / 2 + 0.012, e * 0.74, 0x53585e);
        box(0.05, 0.02, 0.12, s * POLE_X, 0.01, e * 0.74, 0x3a3e43);
      }
      box(0.03, 0.05, 1.86, s * (POLE_X + 0.006), POLE_Y + 0.004, 0, 0x5d6a4c);      // the hem the pole runs through
    }
    // canvas, sagging a finger's width between the poles
    const c = new THREE.PlaneGeometry(POLE_X * 2, 1.86, 6, 1); c.rotateX(-Math.PI / 2);
    const p = c.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, POLE_Y + 0.012 - 0.022 * (1 - Math.pow(p.getX(i) / POLE_X, 2)));
    c.computeVertexNormals(); col(c, 0x6b7a56);
    const c2 = c.clone(); const ix = c.index ? c.index.array : null;
    if (ix) { const r = Array.from(ix); for (let i = 0; i < r.length; i += 3) { const t = r[i]; r[i] = r[i + 1]; r[i + 1] = t; } c2.setIndex(r); c2.computeVertexNormals(); c2.deleteAttribute("color"); c2.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(p.count * 2), 2)); col(c2, 0x55623f); }
    for (const e of [-1, 1]) box(POLE_X * 2, 0.018, 0.03, 0, POLE_Y - 0.035, e * 0.80, 0x53585e);      // spreader bars
    const g = merge ? merge(parts, false) : parts[0];
    return g;
  }
  function build() {
    if (L) return L;
    const root = CBZ.prisonRoot || CBZ.scene;
    if (!root) return null;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat._shared = true;
    const G = new THREE.Group(); G.name = "litter"; G.userData.dynamic = true;
    const m = new THREE.Mesh(bakeLitter(), mat); m.castShadow = true; m.receiveShadow = true; G.add(m);
    // two webbing straps over whoever is on it
    const web = CBZ.cmat ? CBZ.cmat(0x2f3338) : mat, straps = new THREE.Group();
    for (const z of [0.34, -0.42]) {
      const a = new THREE.Mesh(new THREE.TorusGeometry(1, 0.02, 4, 14, Math.PI), web); a.scale.set(POLE_X + 0.015, 0.235, 1.6); a.position.set(0, POLE_Y, z); straps.add(a);
    }
    straps.visible = false; G.add(straps);
    root.add(G);
    // its brackets on the infirmary wall
    const br = new THREE.Group(); br.name = "litter rack";
    const steel = CBZ.cmat ? CBZ.cmat(0x8d959c) : mat, bg = CBZ.boxGeom ? CBZ.boxGeom : (w, h, d) => new THREE.BoxGeometry(w, h, d);
    for (const z of [-0.7, 0.7]) {
      const a = new THREE.Mesh(bg(0.02, 0.72, 0.06), steel); a.position.set(-0.01, 0, z); br.add(a);
      // an arm under each pole, turned up at the end
      for (const y of [-0.335, 0.205]) { const h = new THREE.Mesh(bg(0.28, 0.02, 0.05), steel); h.position.set(-0.14, y, z); br.add(h); const t = new THREE.Mesh(bg(0.02, 0.06, 0.05), steel); t.position.set(-0.27, y + 0.03, z); br.add(t); }
    }
    br.position.set(RACK.x, RACK.y, RACK.z); root.add(br);
    rack = br;
    L = { g: G, straps, x: 0, y: 0, z: 0, yaw: 0, up: 0, on: null, sheet: null, racked: true };
    toRack();
    return L;
  }
  // on the wall: on edge, canvas to the room. h 1 hung .. 0 flat in two men's hands
  function hung(h) {
    const e = Math.cos(L.yaw) >= 0 ? 1 : -1;
    L.g.rotation.set(0, L.yaw, e * Math.PI / 2 * h); L.g.position.set(L.x, L.y, L.z); L.g.updateMatrixWorld(true);
  }
  function toRack() {
    if (!L) return;
    L.racked = true; L.on = null; L.straps.visible = false; L.g.visible = true;
    L.x = HANG.x; L.y = HANG.y; L.z = RACK.z; L.yaw = 0; hung(1); dropSheet();
  }
  function setLitter() {
    const g = L.g; L.racked = false;
    g.rotation.set(0, L.yaw, 0); g.position.set(L.x, L.y, L.z); g.updateMatrixWorld(true);
  }

  /* ================================================================= THE SHEET
     A bedsheet laid over the body as it actually lies: a grid of cloth whose
     height at each point is the tallest thing under it, falling away from every
     limb at the slope cotton falls at. Drawn from the feet up; carried on the
     litter it hangs over the poles. */
  let sheetM = null;
  const _seg = [], _p = [];
  for (let i = 0; i < 16; i++) _p.push(V3());
  function sheetMat() { return sheetM || (sheetM = Object.assign(new THREE.MeshLambertMaterial({ color: 0xdfe3e4, side: THREE.DoubleSide }), { _shared: true })); }
  function makeSheet() {
    const g = new THREE.PlaneGeometry(1, 1, SHEET.nx, SHEET.nz); g.rotateX(-Math.PI / 2); g.deleteAttribute("uv");
    const m = new THREE.Mesh(g, sheetMat()); m.name = "sheet"; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    m.userData.dynamic = true; (CBZ.prisonRoot || CBZ.scene).add(m);
    return m;
  }
  function dropSheet() { if (L && L.sheet) { const m = L.sheet; if (m.parent) m.parent.remove(m); m.geometry.dispose(); L.sheet = null; } }
  // the body's bones as capsules (world), into _seg: [ax,ay,az,bx,by,bz,r]
  function bones(ch) {
    const P = ch.parts, J = ch.low, s = (ch.group.userData && ch.group.userData.humanScale) || (ch.model && ch.model.scale.x) || 1, pf = ch.profile || {};
    ch.group.updateMatrixWorld(true);
    const at = (o, i) => o.getWorldPosition(_p[i]);
    at(ch.head || ch.neck, 0); at(P.la, 1); at(P.ra, 2); at(P.ll, 3); at(P.rl, 4); at(J.ll, 5); at(J.rl, 6); at(J.la, 7); at(J.ra, 8);
    const shin = (pf.legLo || 0.48), fore = (pf.armLo || 0.4);
    J.ll.localToWorld(_p[9].set(0, -shin, 0.02)); J.rl.localToWorld(_p[10].set(0, -shin, 0.02));
    J.ll.localToWorld(_p[11].set(0, -shin, 0.20)); J.rl.localToWorld(_p[12].set(0, -shin, 0.20));
    J.la.localToWorld(_p[13].set(0, -fore, 0)); J.ra.localToWorld(_p[14].set(0, -fore, 0));
    _seg.length = 0;
    const seg = (a, b, r) => _seg.push(a.x, a.y, a.z, b.x, b.y, b.z, r * s);
    _p[15].copy(_p[1]).add(_p[2]).multiplyScalar(0.5);                         // between the shoulders
    seg(_p[0], _p[0], 0.21); seg(_p[1], _p[2], 0.17); seg(_p[3], _p[4], 0.17); seg(_p[15], _p[3], 0.20); seg(_p[15], _p[4], 0.20);
    seg(_p[3], _p[5], 0.12); seg(_p[4], _p[6], 0.12); seg(_p[5], _p[9], 0.10); seg(_p[6], _p[10], 0.10);
    seg(_p[9], _p[11], 0.07); seg(_p[10], _p[12], 0.07); seg(_p[1], _p[7], 0.09); seg(_p[2], _p[8], 0.09); seg(_p[7], _p[13], 0.07); seg(_p[8], _p[14], 0.07);
  }
  // where the body lies: hips, the way to the head, and which way up he is
  const lay = { x: 0, z: 0, ux: 0, uz: 1, up: 1, cx: 0, cz: 0 };
  function lieOf(ch) {
    ch.group.updateMatrixWorld(true);
    const a = (ch.head || ch.neck).getWorldPosition(_p[0]), b = ch.parts.ll.getWorldPosition(_p[1]), c = ch.parts.rl.getWorldPosition(_p[2]);
    lay.x = (b.x + c.x) / 2; lay.z = (b.z + c.z) / 2;
    let dx = a.x - lay.x, dz = a.z - lay.z; const d = Math.hypot(dx, dz) || 1;
    lay.ux = dx / d; lay.uz = dz / d;
    const e = ch.body.matrixWorld.elements; lay.up = e[9] >= -0.15 ? 1 : -1;      // his chest: at the sky, or at the ground
    lay.cx = lay.x + lay.ux * 0.02; lay.cz = lay.z + lay.uz * 0.02;
    return lay;
  }
  // fit the sheet to him: k 0..1 how far up from the feet it has been drawn
  function fitSheet(ch, k, onIt) {
    const m = L.sheet || (L.sheet = makeSheet()), pos = m.geometry.attributes.position, A = pos.array;
    const B = lieOf(ch); bones(ch);
    // toward the head is -z of the grid when he goes feet first, +z when head first: the body says
    const ux = B.ux, uz = B.uz, rx = uz, rz = -ux;
    const cx = B.x + ux * -0.02, cz = B.z + uz * -0.02, W = SHEET.w, H = SHEET.l;
    let o = 0, i = 0;
    for (let r = 0; r <= SHEET.nz; r++) for (let q = 0; q <= SHEET.nx; q++, i++) {
      let v = r / SHEET.nz, u = q / SHEET.nx * 2 - 1, bunch = 0;
      if (v > k) { bunch = Math.min(1, (v - k) * 5); v = k; }
      const along = -H + v * 2 * H, wx = cx + rx * u * W + ux * along, wz = cz + rz * u * W + uz * along;
      let h = -1e9;
      for (let s = 0; s < _seg.length; s += 7) {
        const ax = _seg[s], ay = _seg[s + 1], az = _seg[s + 2], bx = _seg[s + 3] - ax, by = _seg[s + 4] - ay, bz = _seg[s + 5] - az, R = _seg[s + 6];
        const ll = bx * bx + bz * bz, t = ll > 1e-6 ? clamp01(((wx - ax) * bx + (wz - az) * bz) / ll) : 0;
        const d = Math.hypot(wx - ax - bx * t, wz - az - bz * t), top = ay + by * t + R;
        const y = d < R * 0.7 ? top - 0.35 * d * d / R : top - 0.17 * R - (d - R * 0.7) * 1.15;
        if (y > h) h = y;
      }
      let floor = 0.012;                                                // on the ground it lies flat; on the canvas it hangs over the poles
      if (onIt > 0) floor += onIt * (Math.max(0.012, L.y + PAD_Y + 0.006 - Math.max(0, Math.abs(u * W) - POLE_X - 0.02) * 1.5) - 0.012);
      if (h < floor) h = floor;
      h += 0.006 * Math.sin(q * 2.1 + r * 0.9) + 0.012 * bunch * (1 + Math.sin(q * 5.3 + r * 3.1));
      A[o++] = wx; A[o++] = h + 0.008; A[o++] = wz;
    }
    pos.needsUpdate = true; m.geometry.computeVertexNormals();
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.visible = true;
    if (m.parent === L.g) { L.g.remove(m); (CBZ.prisonRoot || CBZ.scene).add(m); }
  }
  // once he is on the litter the cloth rides with it, unbent
  function pinSheet() {
    const m = L.sheet; if (!m || m.parent === L.g) return;
    L.g.updateMatrixWorld(true); L.g.attach(m); m.updateMatrixWorld(true);
  }

  /* ========================================================= A BODY ON ITS BACK
     put anywhere: the shared lying rig (character.js reads ch.lying), placed by
     the same sum that puts a sleeper on a mattress. */
  const spot = { x: 0, y: 0, z: 0, hx: 0, hz: 1, face: 0, len: 2.0, top: 0, kind: "litter" }, _pl = {};
  const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _e = new THREE.Euler(), _ax = V3();
  // hips over (hx, hz), head toward (ux, uz), what he lies on at `top`
  const hipOf = (ch) => (ch.hipY || 0.95) * ((ch.group.userData && ch.group.userData.humanScale) || (ch.model && ch.model.scale.x) || 1);
  function hipsTo(a, hx, hz, ux, uz, top, roll) {
    const g = a.group, hip = hipOf(a.char);
    spot.x = hx; spot.z = hz; spot.hx = ux; spot.hz = uz; spot.face = Math.atan2(uz, -ux); spot.top = top; spot.y = 0;
    g.position.set(hx - ux * hip, CBZ.propLiePlace(a, spot, _pl).y, hz - uz * hip);
    g.rotation.order = "XYZ";
    if (roll) { _e.set(0, spot.face, Math.PI / 2, "XYZ"); _qa.setFromEuler(_e); _qb.setFromAxisAngle(_ax.set(ux, 0, uz), roll); g.quaternion.copy(_qb.multiply(_qa)); }
    else g.rotation.set(0, spot.face, Math.PI / 2);
  }
  function toLying(a) {
    const ch = a.char;
    if (CBZ.bodyFall) CBZ.bodyFall.clear(a);
    if (a.dead && CBZ.prisonCorpseClear) CBZ.prisonCorpseClear(a);
    if (CBZ.moves && CBZ.moves.releaseToFall) CBZ.moves.releaseToFall(a);
    if (CBZ.propSeatRelease) CBZ.propSeatRelease(a);
    a._koFall = false; a._koRising = false; a._propLie = false;
    a._propSleepS = { back: true, flat: true, fold: false, vary: 0.5, phase: 1.2 };
    ch.sitting = false; ch.fightStance = false; ch.pose = null;
    ch.lying = { back: true, flat: true, fold: false, vary: 0.5, phase: 1.2 };
  }
  // off the litter or out of a bed, on to the ground as he lay there
  function toFloor(a) {
    const ch = a.char;
    a._borne = null; a._propSleepS = null; if (a._phys) a._phys.heldBy = null;
    a.group.rotation.order = "XYZ";
    a.group.position.y = 0.2;
    if (CBZ.bodyFall) CBZ.bodyFall.start(a, { alreadyLying: true, dead: !!a.dead, hold: true, force: 0 });
    ch.lying = null;
    if (!a.dead) { a.ko = Math.max(a.ko || 0, 6); a._koFall = true; }
    a.aiState = "wander"; a._navT = 0;
  }

  /* ============================================================== THE CREW MOVES
     Both orderlies are walked here, not by their own brain, for as long as the
     litter is theirs: the prison's navigator, the one locomotion layer. */
  const crew = { A: null, B: null, on: false };
  const O = { speed: 0, stop: 0.3, leg: false, face: null, strafe: false, nbrs: null, nbrN: 0, lod: 0, accel: 0, turnRate: 0 }, _nb = [];
  // where his next step goes: the point itself, or the navigator's way round to it. true = on the way round
  function aim(n, x, z, sp, dt, o) {
    n.target.set(x, 0, z); n._spd = sp;
    if (!(sp > 0) || (o && o.straight) || !CBZ.prisonNav || !CBZ.prisonNav.ready()) return false;
    CBZ.prisonNav.step(n, dt);
    return Math.hypot(n.target.x - x, n.target.z - z) > 0.3;
  }
  function walk(n, x, z, sp, dt, o, routed) {
    const M = CBZ.moves, p = posOf(n), m = M.motor(n);
    O.speed = sp; O.stop = routed ? 0.3 : (o && o.stop != null ? o.stop : 0.08); O.leg = routed;
    O.face = o && o.yaw != null ? o.yaw : null; O.strafe = O.face != null; O.accel = sp > 2.4 ? 4 : 0;
    O.nbrs = null; O.nbrN = 0;
    if (sp > 0 && CBZ.jailNbrs && !(o && o.straight)) { O.nbrN = CBZ.jailNbrs(p, _nb); O.nbrs = _nb; }
    M.step(m, p, n.group.rotation.y, sp > 0 ? n.target.x : p.x, sp > 0 ? n.target.z : p.z, O, dt);
    n.group.rotation.y = m.yaw;
    n._gs = Math.min(m.gs, m.speed + 0.4);
    if (n.group.visible) CBZ.animChar(n.char, n._gs, dt);
    n._restCD = now() + 5; n.pause = 0;
  }
  function bodyStep(n, x, z, sp, dt, o) {
    const M = CBZ.moves, p = posOf(n), d = Math.hypot(x - p.x, z - p.z), q = M.posture(n);
    if (q !== "stand" && q !== "transition" && sp > 0 && d > 0.2) M.stand(n);
    if (M.busy(n)) { M.reset(M.motor(n), p); return d; }
    walk(n, x, z, sp, dt, o, aim(n, x, z, sp, dt, o));
    return Math.hypot(x - p.x, z - p.z);
  }
  function seen(n) {
    const c = CBZ.camera && CBZ.camera.position; if (!c) return;
    const p = posOf(n), d = Math.hypot(p.x - c.x, p.z - c.z), r = CBZ.sightTo ? CBZ.sightTo(1.8, 2) : 250;      // (at 40 m two men blinked out from under a litter)
    const v = d < r; if (n.group.visible !== v) { n.group.visible = v; n._rigOn = v; }
  }
  // a point beside him: walk to it, then turn to (fx, fz). True once there and turned.
  function post(n, x, z, fx, fz, sp, dt, stop, straight) {
    const d = bodyStep(n, x, z, sp, dt, { stop: stop || 0.12, straight: straight && Math.hypot(x - posOf(n).x, z - posOf(n).z) < 4 });
    if (d > (stop || 0.12) + 0.14) return false;
    return turn(n, fx, fz, dt);
  }
  function turn(n, fx, fz, dt) {
    const p = posOf(n), M = CBZ.moves, want = Math.atan2(fx - p.x, fz - p.z);
    if (M.posture(n) !== "stand") return true;
    n.group.rotation.y = M.face(M.motor(n), n.group.rotation.y, want, dt);
    return Math.abs(wrap(want - n.group.rotation.y)) < 0.12;
  }
  function still(n, dt) {
    const M = CBZ.moves, p = posOf(n);
    M.reset(M.motor(n), p); n.target.set(p.x, 0, p.z); n._spd = 0; n._restCD = now() + 5;
    if (n.group.visible && !M.busy(n)) CBZ.animChar(n.char, 0, dt);
  }
  function kneel(n, fx, fz) { const p = posOf(n), M = CBZ.moves; if (M.posture(n) === "stand") M.kneel(n, { face: Math.atan2(fx - p.x, fz - p.z) }); }
  function up(n) { const M = CBZ.moves; if (M.posture(n) !== "stand" && M.posture(n) !== "transition") M.stand(n); DUTY.pose(n, null); }

  // hands on the poles: where each man's two grips are, and how far down he bends for them
  const gA = { l: V3(), r: V3(), k: 0 }, gB = { l: V3(), r: V3(), k: 0 };
  function handsOn(kA) {
    const H = CBZ.hurtPoses; if (!H) return;
    if (!(kA > 0)) { H.grips(crew.A.char, null); H.grips(crew.B.char, null); return; }
    for (const [n, G, e] of [[crew.A, gA, 1], [crew.B, gB, -1]]) {
      // both face the way they are going: his left hand (+X of the rig) is on the pole at +x of the litter
      L.g.localToWorld(G.l.set(POLE_X, POLE_Y, e * HANDLE_Z)); L.g.localToWorld(G.r.set(-POLE_X, POLE_Y, e * HANDLE_Z));
      const s = n.char.parts.la.position.x >= 0; if (!s) { const t = G.l; G.l = G.r; G.r = t; }
      G.k = kA; if (n.char.grips !== G) H.grips(n.char, G);
      if (n.char.pose !== "litterhold" && kA > 0.5) DUTY.pose(n, "litterhold");
    }
  }
  // the height the poles ride at: the shorter man's fists with his arms down
  function carryY() {
    let y = 9;
    for (const n of [crew.A, crew.B]) {
      const ch = n.char, pf = ch.profile || {}, s = (ch.group.userData && ch.group.userData.humanScale) || (ch.model && ch.model.scale.x) || 1;
      const sh = ch.parts.la.position.y * s;
      y = Math.min(y, sh - ((pf.armUp || 0.46) + (pf.armLo || 0.4)) * s * 0.99);
    }
    return Math.max(0.52, Math.min(0.8, y)) - POLE_Y;
  }
  /* THE PAIR WALKS. The front man is steered; the rear man is wherever the
     litter's other end is pulled to, kept out of the walls. */
  function pair(x, z, sp, dt, o) {
    const A = crew.A, B = crew.B, a = posOf(A), b = posOf(B), M = CBZ.moves;
    const routed = aim(A, x, z, sp, dt, o), dist = Math.hypot(x - a.x, z - a.z);
    const tx = A.target.x - a.x, tz = A.target.z - a.z, yaw0 = Math.atan2(a.x - b.x, a.z - b.z), swing = wrap(Math.atan2(tx, tz) - yaw0);
    /* THE WAY ON IS BEHIND THEM: nobody can walk that with poles in his hands.
       They turn it about its middle, the pair of them side-stepping round. */
    if (Math.hypot(tx, tz) > 0.5 && Math.abs(swing) > (L.piv ? 0.5 : 1.75)) {
      L.piv = true;
      const rate = 0.95, y = yaw0 + Math.sign(swing) * Math.min(Math.abs(swing), rate * dt), cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, h = SPAN / 2;
      a.x = cx + Math.sin(y) * h; a.z = cz + Math.cos(y) * h; b.x = cx - Math.sin(y) * h; b.z = cz - Math.cos(y) * h;
      if (CBZ.collide) { CBZ.collide(a, 0.30, 0.1, 1.6); CBZ.collide(b, 0.30, 0.1, 1.6); }
      straighten(a, b, 0.5);
      for (const n of [A, B]) { M.reset(M.motor(n), posOf(n)); n._gs = 0.95; n._restCD = now() + 5; if (n.group.visible) CBZ.animChar(n.char, n._gs, dt); }
      A.group.rotation.y = B.group.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
      B.target.set(b.x, 0, b.z);
      mid(a, b);
      return dist;
    }
    L.piv = false;
    const bx = b.x, bz = b.z;
    walk(A, x, z, sp, dt, o, routed);
    straighten(a, b, 0);
    if (CBZ.collide) { CBZ.collide(b, 0.30, 0.1, 1.6); }
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    // neither man's hips turn further off the poles than his arms allow
    const off = wrap(A.group.rotation.y - yaw); if (Math.abs(off) > 0.55) A.group.rotation.y = yaw + Math.sign(off) * 0.55;
    B.group.rotation.y = yaw;
    const v = Math.hypot(b.x - bx, b.z - bz) / Math.max(1e-3, dt);
    B._gs = (B._gs || 0) + (Math.min(4, v) - (B._gs || 0)) * Math.min(1, dt * 8);
    if (B.group.visible) CBZ.animChar(B.char, B._gs, dt);
    B._restCD = now() + 5; B.target.set(b.x, 0, b.z);
    mid(a, b);
    return Math.hypot(x - a.x, z - a.z);
  }
  // the poles do not stretch: put the two men back SPAN apart, k = how much of it the front man gives
  function straighten(a, b, k) {
    let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1, e = SPAN - l; dx /= l; dz /= l;
    a.x -= dx * e * k; a.z -= dz * e * k; b.x += dx * e * (1 - k); b.z += dz * e * (1 - k);
  }
  function mid(a, b) { L.x = (a.x + b.x) / 2; L.z = (a.z + b.z) / 2; L.yaw = Math.atan2(a.x - b.x, a.z - b.z); }

  /* =================================================================== A CASE */
  const cases = [], ward = [];
  let K = null;                     // the case the crew has
  let st = "idle", t = 0, step0 = null;
  const go = (s) => { st = s; t = 0; step0 = null; };
  const LINES = {
    stay: ["Stay down. Don't move.", "Easy. Stay down.", "Don't try and get up."],
    call: ["Medical. Man down.", "Control, medical. One down.", "Need medical out here."],
    callDead: ["Medical. He's gone.", "Control, one deceased."],
    back: ["Back up. Give him room.", "Everybody back.", "Move back. Now."],
    backYou: ["You too. Back up.", "Step back."],
    help: ["He ain't moving!", "CO! Man down!", "Somebody get over here!"],
    lift: ["On three.", "Up on three.", "Ready. Lift."],
    doc: ["Keep it still.", "Don't lie on it.", "You'll live."],
  };
  function wounded(a) {
    if (a.dead) return true;
    const V = CBZ.vitals, R = V && V.peek ? V.peek(a) : null;
    if (R && !R.dead && (R.critical || R.collapsed)) return true;
    return !!(a._beatBad && (a.ko || 0) > 0);
  }
  function eligible(a) {
    if (!a || !a.group || a._crowd || a.escaped || a._borne || a._ward || a._case || a.cuffed) return false;
    const p = posOf(a);
    if (Math.abs(p.y) > 0.7) return false;                             // up a tier, down the tunnel: not by litter
    if (a._ragSlot != null || (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(a))) return false;
    if (a._bf && a._bf.on && a._bf.t < 1.5) return false;
    return wounded(a);
  }
  function officerFor(p, max) {
    let best = null, bd = max;
    for (const g of CBZ.guards || []) {
      if (!g || !g.group || g.dead || (g.ko || 0) > 0 || g.asleep || g._escort || g._yardCase || g.kind === "warden" || g.tied || g.intimidMode) continue;
      if (g.hunt > 0 || (g._chase)) continue;
      const q = g.group.position; if (Math.abs(q.y) > 1.2) continue;
      const d = flat(q, p); if (d >= bd) continue;
      if (d > 3 && CBZ.prisonNav && CBZ.prisonNav.lineBlocked && CBZ.prisonNav.lineBlocked(q.x, q.z, p.x, p.z, 0.2)) continue;
      best = g; bd = d;
    }
    return best;
  }
  function open(a, g) {
    const C = { a, g: g || null, dead: !!a.dead, st: g ? "run" : "wait", t: 0, at: now(), back: 0 };
    a._case = C; cases.push(C); if (!a.dead) a._beatBad = true;
    if (g) { g._escort = true; g._med = C; g.investigate = null; }
    return C;
  }
  function freeOfficer(C) {
    const g = C.g; C.g = null;
    if (!g) return;
    g._med = null; g._escort = false; if (g.char && g._medPose) { g.char.pose = null; g._medPose = false; }
    if (CBZ.moves.posture(g) === "kneel") CBZ.moves.stand(g);
    g._returning = true;
  }
  function gpose(g, p) { if (g.char.pose !== p) { g.char.pose = p || null; } g._medPose = !!p; }
  function close(C, why) {
    freeOfficer(C);
    const i = cases.indexOf(C); if (i >= 0) cases.splice(i, 1);
    if (C.a._case === C) C.a._case = null;
    C.a._beatBad = false;
    C.done = why || "done";
  }

  // ---- finding him: once a second
  let pollT = 0;
  function poll() {
    const look = (a) => {
      if (!eligible(a)) return;
      const p = posOf(a);
      const g = officerFor(p, a.dead ? 15 : 24);
      if (g) { open(a, g); return; }
      // nobody in uniform saw it: one of his people runs for one
      if (a.dead || a._sentFor > now()) return;
      let run = null, bd = 15;
      for (const n of CBZ.npcs) if (n !== a && DUTY.free(n) && n.yardCar === a.yardCar && n.role !== "merchant") { const d = flat(posOf(n), p); if (d < bd) { bd = d; run = n; } }
      if (!run) return;
      a._sentFor = now() + 40;
      DUTY.say(run, LINES.help, 2);
      DUTY.give(run, { kind: "fetch", near: true, think(n, dt, D) {
        if (a._case || D.t > 35 || !eligible(a)) return null;
        const S = DUTY.nearScrew(posOf(n).x, posOf(n).z); if (!S.g || S.d > 80) return null;
        if (S.d < 2.4) {
          DUTY.say(n, LINES.help, 2);
          const g2 = S.g; if (!g2._escort && !g2._yardCase && !(g2.hunt > 0)) open(a, g2);
          return null;
        }
        return DUTY.go(n, S.g.group.position.x, S.g.group.position.z, 1.7, 2.0);
      } });
    };
    for (const n of CBZ.npcs || []) look(n);
    for (const g of CBZ.guards || []) if (g && g.dead) look(g);
  }

  // ---- the officer's part
  function officer(C, dt) {
    const g = C.g; if (!g) return;
    if (g.dead || (g.ko || 0) > 0 || g._yardCase || !g._escort || g.intimidMode || g.tied) { freeOfficer(C); if (C.st !== "clear") C.st = "wait"; return; }
    const a = C.a, B = lieOf(a.char), q = g.group.position; C.t += dt;
    const side = C.side || (C.side = ((q.x - B.x) * B.uz - (q.z - B.z) * B.ux) >= 0 ? 1 : -1);
    const sx = B.uz * side, sz = -B.ux * side;                         // off his flank, the side the officer came from
    if (C.st === "run") {
      const tx = B.x + sx * 0.72 + B.ux * 0.35, tz = B.z + sz * 0.72 + B.uz * 0.35, d = Math.hypot(tx - q.x, tz - q.z);
      if (d > 0.3 && C.t < 25) { CBZ.guardWalkTo(g, tx, tz, d > 6 ? 3.7 : 1.8, dt, 0.2); return; }
      CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, B.x + B.ux * 0.45, B.z + B.uz * 0.45, 0.01, dt);
      if ((C.f = (C.f || 0) + dt) > 0.5) { C.st = "check"; C.t = 0; CBZ.moves.kneel(g, { face: Math.atan2(B.x + B.ux * 0.45 - q.x, B.z + B.uz * 0.45 - q.z) }); }
    } else if (C.st === "check") {
      if (!CBZ.moves.busy(g)) { if (CBZ.moves.posture(g) === "kneel") gpose(g, "tend"); CBZ.guardIdle(g, dt); }
      if (C.t > 1.2 && !C.said) { C.said = 1; if (!a.dead) CBZ.prisonSay && CBZ.prisonSay(g, LINES.stay[(rng() * 3) | 0], { secs: 2, force: true }); }
      // his hand goes on the hole and stays on it
      if (!a.dead && C.t > 1.0 && CBZ.vitals && CBZ.vitals.unbandaged(a) > 0 && CBZ.vitals.bandaging(a) < 0) CBZ.vitals.bandage(g, a, { roll: true });
      if (C.t > (a.dead ? 3.2 : 4.2) && !(CBZ.vitals && CBZ.vitals.bandaging(a) >= 0 && C.t < 9)) { gpose(g, null); CBZ.moves.stand(g); C.st = "call"; C.t = 0; C.said = 0; }
    } else if (C.st === "call") {
      if (CBZ.moves.busy(g)) return;
      CBZ.guardStand(g, dt);
      if (C.t > 0.8) gpose(g, "radiocall");
      if (C.t > 1.3 && !C.said) { C.said = 1; CBZ.prisonSay && CBZ.prisonSay(g, (a.dead ? LINES.callDead : LINES.call)[(rng() * 2) | 0], { secs: 2.2, force: true }); if (CBZ.worldSfx) CBZ.worldSfx("click", q.x, q.z, { volume: 0.5 }); C.called = now(); }
      if (C.t > 3.4) { gpose(g, null); C.st = "clear"; C.t = 0; }
    } else if (C.st === "clear") {
      // at his feet, back to him, facing whoever is closest
      const tx = B.x - B.ux * 2.5 + sx * 1.0, tz = B.z - B.uz * 2.5 + sz * 1.0;
      if (Math.hypot(tx - q.x, tz - q.z) > 0.45 && C.t < 9) { CBZ.guardWalkTo(g, tx, tz, 1.5, dt, 0.25); gpose(g, null); }
      else {
        CBZ.guardStand(g, dt);
        const w = crowdIn(C, B);
        if (w) { const p = w === CBZ.player ? w.pos : posOf(w); CBZ.guardFaceTo(g, p.x, p.z, 0.01, dt); }
        else CBZ.guardFaceTo(g, q.x - B.ux, q.z - B.uz, 0.01, dt);
        gpose(g, w || C.hot > now() ? "backup" : "foldarms");
      }
      if (C.t > 150) freeOfficer(C);
    }
  }
  // everybody inside five metres goes back to six and stands there looking
  function crowdIn(C, B) {
    const t0 = now(); let near = null, nd = 3.0;
    const pp = CBZ.player && CBZ.player.pos;
    if (pp && !CBZ.player.dead && Math.abs(pp.y) < 1) { const d = Math.hypot(pp.x - B.x, pp.z - B.z); if (d < nd) { near = CBZ.player; nd = d; if (!(C.told > t0)) { C.told = t0 + 6; C.hot = t0 + 2; CBZ.prisonSay && CBZ.prisonSay(C.g, LINES.backYou[(rng() * 2) | 0], { secs: 1.8, force: true }); } } }
    if ((C.sweep || 0) > t0) return near;
    C.sweep = t0 + 0.6;
    let sent = 0;
    for (const n of CBZ.npcs) {
      if (n === C.a || n._crowd || n === crew.A || n === crew.B || !DUTY.free(n)) continue;
      const p = posOf(n), dx = p.x - B.x, dz = p.z - B.z, d = Math.hypot(dx, dz);
      if (d > 5) continue;
      sent++;
      const l = d || 1, r = 6 + rng() * 1.5, x = B.x + dx / l * r, z = B.z + dz / l * r;
      const ok = !CBZ.prisonNav || CBZ.prisonNav.standable(x, z);
      DUTY.give(n, { kind: "clear", think(m, dt, D) {
        if (D.t > 7 + r) return null;
        if (!D.there) { const v = ok ? DUTY.go(m, x, z, 0.8, 0.5) : 0; if (v > 0 && D.t < 6) return v; D.there = true; }
        const c = posOf(C.a); if (rng() < 0.01 && !D.p) { D.p = 1; DUTY.pose(m, rng() < 0.5 ? "foldarms" : null); }
        return DUTY.hold(m, c.x, c.z);
      } });
    }
    if (sent && !(C.shout > t0)) { C.shout = t0 + 5; C.hot = t0 + 2.4; CBZ.prisonSay && CBZ.prisonSay(C.g, LINES.back[(rng() * 3) | 0], { secs: 2, force: true }); }
    return near;
  }

  /* ================================================================= THE CREW */
  function crewOk(n) {
    return !!(n && n.group && !n.dead && !((n.ko || 0) > 0) && !n.escaped && !n.cuffed && !n._lawBy && !n.intimidMode && !((n.huntPlayer || 0) > 0) &&
      !n.foe && !(CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(n)));
  }
  function takeCrew() {
    const A = byName("Orderly Pratt"), B = byName("Orderly Kemp");
    if (!A || !B || !crewOk(A) || !crewOk(B)) return false;
    for (const n of [A, B]) if (n._medicFor || n._propLie || n._demand || n._duty || (CBZ.prisonTrade && CBZ.prisonTrade.partner && CBZ.prisonTrade.partner() === n)) return false;
    for (const n of [A, B]) {
      if (n._propSeat && CBZ.rest) { try { CBZ.rest.up(n, true); } catch (e) {} }
      n._borne = "crew"; n.aiState = "duty"; n.social = null; n._carErrand = null; n.pause = 0; if (n._nav) n._nav.pts = null;
      CBZ.moves.reset(CBZ.moves.motor(n), posOf(n));
    }
    crew.A = A; crew.B = B; crew.on = true; gA.k = gB.k = 0;
    return true;
  }
  function freeCrew() {
    if (!crew.on) return;
    handsOn(0);
    for (const n of [crew.A, crew.B]) { n._borne = null; DUTY.pose(n, null); if (n.aiState === "duty") { n.aiState = "wander"; n.aiTimer = 1; } if (!n.dead && !((n.ko || 0) > 0)) { const q = CBZ.moves.posture(n); if (q === "kneel") CBZ.moves.stand(n); if (q === "crouch") CBZ.moves.crouch(n, false); } }
    crew.on = false;
  }
  // it went wrong: whoever is on it goes down where he is, the litter lies where it fell
  function breakOff() {
    const a = L.on;
    freeCrew();
    if (!L.racked) { L.y = 0; setLitter(); }
    L.straps.visible = false;
    if (a) { L.on = null; if (L.sheet) { dropSheet(); } toFloor(a); }
    if (K) { const C = K; K = null; C.crew = false; if (C.g == null && C.st !== "run") C.st = "wait"; }
    L.next = "home"; go("lost");
  }
  // is it safe to send two men with a stretcher in there
  function quiet(p) {
    if (CBZ.lawSerious) { const s = CBZ.lawSerious(); if (s === "riot" || s === "weapon") return false; }
    for (const n of CBZ.npcs) if (n.aiState === "fight" && n.foe && !n.dead && flat(posOf(n), p) < 11) return false;
    return true;
  }
  const beds = () => (CBZ.propBeds || []).filter((b) => b.x > 30 && b.x < 42 && b.z > 88 && b.z < 91);
  function freeBed() {
    let b = beds().filter((q) => !q.occupant && !ward.some((w) => w.bed === q));
    if (!b.length) { let o = null; for (const w of ward) if (!o || w.until < o.until) o = w; if (o) discharge(o); b = beds().filter((q) => !q.occupant); }
    return b[b.length - 1] || null;
  }

  // the ground beside him that will take the litter, both men at its ends and a straight run in to it
  function placeFor(a) {
    const B = lieOf(a.char), ok = (x, z) => (!CBZ.prisonNav || CBZ.prisonNav.standable(x, z) ? 1 : 0), from = posOf(crew.A);
    let best = null, bs = -1e9;
    for (const f of [1, -1]) for (const s of [1, -1]) for (const off of [0.74, 0.92]) {
      const ux = B.ux * f, uz = B.uz * f, cx = B.x + B.ux * 0.05 + B.uz * s * off, cz = B.z + B.uz * 0.05 - B.ux * s * off;
      const v = 2.2 * ok(cx + ux * HANDLE_Z, cz + uz * HANDLE_Z) + 2.2 * ok(cx - ux * HANDLE_Z, cz - uz * HANDLE_Z) + 1.4 * ok(cx - ux * 2.4, cz - uz * 2.4) + ok(cx, cz) +
        ok(B.x - B.uz * s * 0.6, B.z + B.ux * s * 0.6) - 0.02 * Math.hypot(from.x - cx + ux * 2.4, from.z - cz + uz * 2.4) + (off < 0.9 ? 0.1 : 0);
      if (v > bs) { bs = v; best = { cx, cz, ux, uz, side: s, f }; }
    }
    return best;
  }

  /* EACH BEAT OF THE JOB is one function here: (dt, A, B) with `t` seconds into
     it and `step0` whatever it wants to remember. go("next") moves on. */
  const heldUp = () => !L.racked && L.y > 0.3;                          // it is in their hands, not on the ground
  function settle(a) {                                                  // the wounds are dealt with; he is awake or not, but he stays put
    const R = CBZ.vitals && CBZ.vitals.peek ? CBZ.vitals.peek(a) : null; if (!R || R.dead) return;
    R.bleeds.length = 0; R.critical = R.collapsed = false; R.critDownT = -1; R.riseT = 0; R.koT = 0; R.groggyT = 0; R.blood = Math.max(R.blood || 0, 0.62);
  }
  // nobody to carry after all: take the thing home
  function standDown() {
    K = null; L.next = "home";
    if (L.racked) { freeCrew(); go("idle"); } else go(heldUp() ? "home" : "pick");
  }
  let tryT = 0;
  const BEAT = {
    idle(dt) {
      if (L.gone || (tryT -= dt) > 0) return;                          // (the last body still lies on it in the infirmary)
      tryT = 0.8; K = null; let best = null;
      for (const C of cases) if (C.called && !C.crew && (!best || (best.dead && !C.dead))) best = C;
      if (!best) { if (!L.racked && takeCrew()) { L.next = "home"; go("pick"); } return; }
      if (!quiet(posOf(best.a)) || !takeCrew()) return;
      K = best; K.crew = true; L.next = "out";
      // the nearer man takes the nearer end
      const A = crew.A, B = crew.B, za = RACK.z + HANDLE_Z, zb = RACK.z - HANDLE_Z, zd = (n, z) => Math.hypot(posOf(n).x - STEP_X, posOf(n).z - z);
      if (L.racked && zd(A, za) + zd(B, zb) > zd(A, zb) + zd(B, za)) { crew.A = B; crew.B = A; }
      go(L.racked ? "fetch" : "pick");
    },
    lost(dt) { if (t > 12) go("idle"); },

    // both of them to the wall, one at each bracket
    fetch(dt, A, B) {
      const a1 = post(A, STEP_X, RACK.z + 0.85, RACK.x, RACK.z + 0.85, 2.6, dt), b1 = post(B, STEP_X, RACK.z - 0.85, RACK.x, RACK.z - 0.85, 2.6, dt);
      if ((a1 && b1) || t > 25) { L.x = HANG.x; L.y = HANG.y; L.z = RACK.z; L.yaw = 0; L.racked = false; go("takeoff"); }
    },
    takeoff(dt, A, B) {
      const k = ease((t - 0.45) / 1.15), cy = carryY();
      L.x = HANG.x + (STEP_X - HANG.x) * k; L.y = HANG.y + (cy - HANG.y) * k; L.z = RACK.z; hung(1 - k);
      atEnds(A, B, dt, 4, k < 0.45 ? Math.PI / 2 : L.yaw); handsOn(clamp01((t - 0.1) / 0.4));
      if (t > 1.75) { setLitter(); if (CBZ.worldSfx) CBZ.worldSfx("metal_hit", L.x, L.z, { volume: 0.25 }); go("out"); }
    },
    // back where it lives: squared to the wall, then up on the brackets
    hang(dt, A, B) {
      const W = step0 || (step0 = { x: L.x, z: L.z, y: L.y, yaw: L.yaw, to: Math.abs(wrap(L.yaw)) < Math.PI / 2 ? 0 : Math.PI }), q = ease(t / 1.1), k = ease((t - 1.2) / 1.1);
      L.yaw = W.yaw + wrap(W.to - W.yaw) * q;
      L.x = W.x + (STEP_X - W.x) * q + (HANG.x - STEP_X) * k; L.z = W.z + (RACK.z - W.z) * q; L.y = W.y + (HANG.y - W.y) * k; hung(k);
      if (t < 1.1) ends(A, B, 1, dt); else atEnds(A, B, dt, 4, k > 0.2 ? Math.PI / 2 : L.yaw);
      handsOn(clamp01((2.6 - t) / 0.3));
      if (t > 2.65) { handsOn(0); toRack(); freeCrew(); go("idle"); }
    },
    // it lies on the ground somewhere: to its two ends, and up
    pick(dt, A, B) {
      const s = Math.sin(L.yaw), c = Math.cos(L.yaw);
      const a1 = post(A, L.x + s * HANDLE_Z, L.z + c * HANDLE_Z, L.x + s * 3, L.z + c * 3, 2.4, dt), b1 = post(B, L.x - s * HANDLE_Z, L.z - c * HANDLE_Z, L.x + s, L.z + c, 2.4, dt);
      if ((a1 && b1) || t > 40) go("up");
    },
    out(dt, A) {
      if (!K) { go("home"); return; }
      const W = step0 || (step0 = { P: placeFor(K.a), leg: 0, t: 0 }), P = W.P;
      L.y = carryY() + 0.012 * Math.sin((A.char.phase || 0) * 2);
      // up behind the place first, so the last two metres are straight in beside him
      if (W.leg === 0) { if (pair(P.cx - P.ux * 2.4, P.cz - P.uz * 2.4, 2.7, dt, { stop: 0.3 }) < 0.9 || t > 90) { W.leg = 1; W.t = t; } }
      else if (pair(P.cx + P.ux * HANDLE_Z, P.cz + P.uz * HANDLE_Z, 1.35, dt, { straight: true, stop: 0.05 }) < 0.16 || t - W.t > 7) { go("set"); step0 = { P, x: L.x, z: L.z, yaw: L.yaw, y: L.y }; }
      setLitter(); handsOn(1);
    },
    set(dt, A, B) {
      const W = step0, P = W.P, k = ease(t / 0.6), kd = ease((t - 0.35) / 0.95);
      L.x = W.x + (P.cx - W.x) * k; L.z = W.z + (P.cz - W.z) * k; L.yaw = W.yaw + wrap(Math.atan2(P.ux, P.uz) - W.yaw) * k; L.y = W.y * (1 - kd);
      setLitter(); ends(A, B, k, dt); bend(A, B, t > 0.3 && t < 1.75);
      handsOn(clamp01((1.65 - t) / 0.3));
      if (t > 1.3 && !W.snd) { W.snd = 1; if (CBZ.worldSfx) CBZ.worldSfx("land", L.x, L.z, { volume: 0.35 }); }
      if (t > 1.95) { handsOn(0); go("round"); step0 = { P }; }
    },
    // round the ends of him to his other side: one man at the shoulders, one at the knees
    round(dt, A, B) {
      const W = step0, P = W.P, Q = lieOf(K.a.char), s = -P.side, lx = Q.uz * s, lz = -Q.ux * s; let all = true;
      for (const [n, end, at] of [[A, P.f, P.f > 0 ? 0.50 : -0.42], [B, -P.f, P.f > 0 ? -0.42 : 0.50]]) {
        const key = n === A ? "ga" : "gb";
        const gx = Q.x + Q.ux * end * 1.35 + lx * 0.30, gz = Q.z + Q.uz * end * 1.35 + lz * 0.30;
        if (!W[key]) { if (bodyStep(n, gx, gz, 1.5, dt, { straight: true, stop: 0.2 }) < 0.45 || t > 4) W[key] = 1; all = false; continue; }
        const fx = Q.x + Q.ux * at, fz = Q.z + Q.uz * at;
        if (!post(n, fx + lx * 0.58, fz + lz * 0.58, fx, fz, 1.5, dt, 0.12, true)) all = false;
      }
      if (!all && t < 9) return;
      for (const [n, at] of [[A, P.f > 0 ? 0.50 : -0.42], [B, P.f > 0 ? -0.42 : 0.50]]) kneel(n, Q.x + Q.ux * at, Q.z + Q.uz * at);
      go(K.a.dead ? "cover" : "dress"); step0 = { P };
    },
    dress(dt, A, B) {
      const a = K.a, V = CBZ.vitals, W = step0;
      still(A, dt); still(B, dt);
      if (a.dead) { go("cover"); step0 = W; return; }                  // he went while they had their hands on him
      if (t > 0.7) { DUTY.pose(A, "tend"); DUTY.pose(B, "tend"); }
      if (t > 0.9 && V && !W.dr) { W.dr = 1; if (V.unbandaged(a) > 0 && V.bandaging(a) < 0) V.bandage(A, a, { roll: true }); }
      if (t > 4.2) { if (V && V.dress) V.dress(a); DUTY.say(A, LINES.lift, 1.6); go("load"); step0 = W; }
    },
    // two fingers on the neck, a shake of the head; then the sheet, from the feet up
    cover(dt, A, B) {
      const a = K.a, W = step0;
      still(A, dt); still(B, dt);
      if (t > 0.7) DUTY.pose(A, "tend");
      if (t > 1.9) DUTY.pose(B, "tend");
      if (t > 1.0 && t < 2.2) for (const n of [A]) if (n.char.neck) n.char.neck.rotation.y = 0.32 * Math.sin((t - 1.0) * 9) * (1 - (t - 1.0) / 1.2);
      if (t > 2.3) { fitSheet(a.char, Math.max(0.03, ease((t - 2.3) / 1.7)), 0); if (!W.cl) { W.cl = 1; if (CBZ.worldSfx) CBZ.worldSfx("cloth", posOf(a).x, posOf(a).z, {}); } }
      if (t > 4.4) { go("load"); step0 = W; }
    },
    /* OVER. Hands go under him at the shoulders and the knees; he comes up a
       hand's breadth, across, and down on the canvas. Face down he is rolled on
       his back on the way. */
    load(dt, A, B) {
      const a = K.a, W = step0, P = W.P;
      still(A, dt); still(B, dt); DUTY.pose(A, "liftover"); DUTY.pose(B, "liftover");
      if (!W.on) {
        const Q = lieOf(a.char);
        W.x = Q.x; W.z = Q.z; W.ux = Q.ux; W.uz = Q.uz; W.roll = Q.up < 0 ? Math.PI * P.side : 0; W.on = 1;
        W.d = (Q.ux * P.ux + Q.uz * P.uz) >= 0 ? 1 : -1;               // he goes over as he lay: head toward the front of it, or the back
        toLying(a); settle(a);
        a._borne = "litter"; (a._phys || (a._phys = { kx: 0, kz: 0 })).heldBy = A;
        freeOfficer(K);
      }
      const k = ease((t - 0.3) / 1.25), hx = P.ux * W.d, hz = P.uz * W.d, gx = P.cx + hx * 0.02, gz = P.cz + hz * 0.02;
      const x = W.x + (gx - W.x) * k, z = W.z + (gz - W.z) * k; let ux = W.ux + (hx - W.ux) * k, uz = W.uz + (hz - W.uz) * k; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const top = PAD_Y * k + 0.11 * Math.sin(Math.PI * k);
      hipsTo(a, x, z, ux, uz, top, W.roll * (1 - ease(t / 0.85)));
      if (a.group.visible) { if (a.dead && a.char.lying) a.char.lying.phase = 1.2; CBZ.animChar(a.char, 0, dt); }
      if (a.dead) fitSheet(a.char, 1, ease((k - 0.45) / 0.45));
      // the hands stay with him to the last of it
      const gk = clamp01(t / 0.3) * clamp01((1.62 - t) / 0.25), aS = W.d * P.f > 0;
      under(A, gA, aS ? 0.48 : -0.40, x, z, ux, uz, top, gk); under(B, gB, aS ? -0.40 : 0.48, x, z, ux, uz, top, gk);
      if (t > 1.8) {
        /* WHICH WAY ROUND HE TRAVELS: the living go head first, so they come to
           the bed right; the dead go feet first. The litter is the same both
           ways, so it is only a matter of which end is the front. */
        const want = a.dead ? -1 : 1;
        if (W.d !== want) L.yaw = wrap(L.yaw + Math.PI);
        L.hf = want; L.on = a; setLitter();
        if (a.dead) { pinSheet(); L.straps.visible = false; } else L.straps.visible = true;
        CBZ.hurtPoses && (CBZ.hurtPoses.grips(A.char, null), CBZ.hurtPoses.grips(B.char, null));
        DUTY.pose(A, null); DUTY.pose(B, null); up(A); up(B);
        go("ends"); L.next = "haul";
      }
    },
    ends(dt, A, B) {
      ride(dt);
      const s = Math.sin(L.yaw), c = Math.cos(L.yaw);
      // the shorter way round: whoever is nearer an end has it
      if (!step0) { step0 = {}; const da = (posOf(A).x - L.x) * s + (posOf(A).z - L.z) * c, db = (posOf(B).x - L.x) * s + (posOf(B).z - L.z) * c; if (da < db) { crew.A = B; crew.B = A; return; } }
      const a1 = post(A, L.x + s * HANDLE_Z, L.z + c * HANDLE_Z, L.x + s * 4, L.z + c * 4, 1.5, dt, 0.10, true), b1 = post(B, L.x - s * HANDLE_Z, L.z - c * HANDLE_Z, L.x + s, L.z + c, 1.5, dt, 0.10, true);
      if ((a1 && b1) || t > 8) go("up");
    },
    up(dt, A, B) {
      L.y = carryY() * ease((t - 0.75) / 0.95);
      setLitter(); ends(A, B, clamp01(t / 0.5), dt); bend(A, B, t < 0.95); handsOn(clamp01((t - 0.3) / 0.4)); ride(dt);
      if (t > 1.9) go(L.next || "home");
    },
    haul(dt, A) {
      const a = K.a, W = step0 || (step0 = { leg: 0, t: 0, bed: a.dead ? null : freeBed() });
      L.y = carryY() + 0.012 * Math.sin((A.char.phase || 0) * 2);
      const b = a.dead ? null : W.bed;                                  // (he may die on the way: then it is the floor by the supply cabinet)
      const pts = !b ? [[33.4, 96], [34.6, 100.3], [38.4, 100.3]] : [[b.x - 3.4, 95.4], [b.x - 1.3, 93.0], [b.x - 0.93, 90.25 - HANDLE_Z]];
      const g = pts[Math.min(W.leg, 2)], fin = W.leg >= 2;
      const d = pair(g[0], g[1], a.dead ? 1.25 : 1.6, dt, { straight: W.leg > 0 && d2(A, g) < 6, stop: fin ? 0.06 : 0.3 });
      setLitter(); handsOn(1); ride(dt);
      if (d < (fin ? 0.16 : 0.75) || (W.leg > 0 && t - W.t > 12) || t > 200) { W.leg++; W.t = t; }
      if (W.leg < 3) return;
      if (!b) { go("down"); return; }
      go("across"); step0 = { bed: b, x: L.x, z: L.z, yaw: L.yaw }; b.occupant = a; callDoc(a, b);
    },
    // set down on the ward floor. A dead man stays there under the sheet; a live one for want of a bed
    down(dt, A, B) {
      const W = step0 || (step0 = { y: L.y });
      L.y = W.y * (1 - ease((t - 0.2) / 0.95)); setLitter(); ends(A, B, 1, dt); bend(A, B, t > 0.1 && t < 1.5); ride(dt);
      handsOn(clamp01((1.5 - t) / 0.3));
      const a = L.on, bare = !!(a && a.dead && !(L.sheet && L.sheet.parent === L.g));
      if (bare && t > 1.6) fitSheet(a.char, Math.max(0.03, ease((t - 1.6) / 1.5)), 1);       // (he went on the way here: covered now)
      if (t < (bare ? 3.4 : 1.9)) return;
      if (bare) pinSheet();
      handsOn(0);
      if (a && !a.dead) { L.on = null; L.straps.visible = false; toFloor(a); close(K, "floor"); }
      else { L.gone = { a, t: 0 }; close(K, "carried"); }
      K = null; freeCrew(); go("idle");
    },
    /* ONTO THE BED. They stand the poles in along the mattress, the Doc leans
       across and draws him over, the orderlies tip it to him. */
    across(dt, A, B) {
      const W = step0, bed = W.bed, a = L.on, k0 = ease(t / 0.8);
      L.x = W.x + (bed.x - 0.80 - W.x) * k0; L.z = W.z + (90.22 - W.z) * k0; L.yaw = W.yaw + wrap(Math.PI - W.yaw) * k0; L.y = Math.max(bed.top - POLE_Y + 0.03, carryY());
      setLitter(); ends(A, B, k0, dt); handsOn(1);
      if (!W.go) { ride(dt); if (t > 1.0 && (!W.doc || doc.at || t > 14)) { W.go = t; L.straps.visible = false; if (CBZ.worldSfx) CBZ.worldSfx("cloth", bed.x, bed.z, {}); } return; }
      const k = ease((t - W.go - 0.4) / 1.5), P = CBZ.propLiePlace(a, bed, _pb), hip = hipOf(a.char), ux = bed.hx || 0, uz = bed.hz || 0;
      const s = Math.sin(L.yaw) * L.hf * 0.02, c = Math.cos(L.yaw) * L.hf * 0.02;
      const hx = P.x + ux * hip, hz = P.z + uz * hip;
      hipsTo(a, L.x + s + (hx - L.x - s) * k, L.z + c + (hz - L.z - c) * k, ux, uz, (L.y + PAD_Y) * (1 - k) + bed.top * k + 0.05 * Math.sin(Math.PI * k), 0);
      if (a.group.visible) CBZ.animChar(a.char, 0, dt);
      if (t - W.go > 2.3) { L.on = null; toBed(a, bed); close(K, "ward"); K = null; go("back"); step0 = { bed }; }
    },
    // out of the bay the way they came: each turns round where he stands and the rear man leads
    back(dt, A, B) {
      const W = step0; L.y = carryY();
      if (!W.sw) { W.sw = 1; crew.A = B; crew.B = A; handsOn(0); L.yaw = wrap(L.yaw + Math.PI); setLitter(); return; }
      if (t < 1.0) {
        still(A, dt); still(B, dt);
        for (const n of [A, B]) n.group.rotation.y = CBZ.moves.face(CBZ.moves.motor(n), n.group.rotation.y, L.yaw, dt);
        handsOn(clamp01((t - 0.6) / 0.3)); setLitter(); return;
      }
      const d = pair(W.bed.x - 1.5, 95.2, 1.3, dt, { straight: true, stop: 0.3 }); setLitter(); handsOn(1);
      if (d < 0.6 || t > 9) go("home");
    },
    home(dt, A) {
      const W = step0 || (step0 = { leg: 0, t: 0 }); L.y = carryY() + 0.01 * Math.sin((A.char.phase || 0) * 2);
      // a call came in while it was still in their hands
      if ((tryT -= dt) <= 0) { tryT = 0.8; for (const C of cases) if (C.called && !C.crew && quiet(posOf(C.a))) { K = C; C.crew = true; L.next = "out"; go("out"); return; } }
      const g = W.leg ? [STEP_X, RACK.z - HANDLE_Z] : [STEP_X - 1.6, RACK.z + 1.2];
      const d = pair(g[0], g[1], W.leg ? 1.1 : 1.7, dt, { straight: W.leg > 0, stop: 0.1 }); setLitter(); handsOn(1);
      if (d < (W.leg ? 0.25 : 0.7) || (W.leg && t - W.t > 8) || t > 160) { W.leg++; W.t = t; }
      if (W.leg > 1) go("hang");
    },
  };
  const _pb = {};
  // a hand under him near and far: at = how far up him from the hips
  function under(n, G, at, x, z, ux, uz, top, k) {
    const H = CBZ.hurtPoses; if (!H) return;
    const p = posOf(n), cx = x + ux * at, cz = z + uz * at, d = Math.hypot(cx - p.x, cz - p.z) || 1, nx = (cx - p.x) / d, nz = (cz - p.z) / d;
    // side by side along him, just inside his near edge
    const yaw = n.group.rotation.y, lx = Math.cos(yaw), lz = -Math.sin(yaw);
    G.l.set(cx - nx * 0.12 + lx * 0.15, top + 0.07, cz - nz * 0.12 + lz * 0.15); G.r.set(cx - nx * 0.12 - lx * 0.15, top + 0.07, cz - nz * 0.12 - lz * 0.15);
    G.k = k; if (n.char.grips !== G) H.grips(n.char, G);
  }
  function crewTick(dt) {
    t += dt;
    if (crew.on) {
      seen(crew.A); seen(crew.B);
      if (!crewOk(crew.A) || !crewOk(crew.B)) { breakOff(); return; }
      if (K && !L.on && (K.a.escaped || !K.a.group || (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(K.a)))) { close(K, "gone"); handsOn(heldUp() ? 1 : 0); standDown(); return; }
    }
    BEAT[st](dt, crew.A, crew.B);
  }
  const d2 = (n, g) => Math.hypot(posOf(n).x - g[0], posOf(n).z - g[1]);
  // both men to the ends of the litter as it lies, facing the way it points
  function ends(A, B, k, dt) {
    const s = Math.sin(L.yaw), c = Math.cos(L.yaw);
    for (const [n, e] of [[A, 1], [B, -1]]) {
      const p = posOf(n), x = L.x + s * HANDLE_Z * e, z = L.z + c * HANDLE_Z * e, d = Math.hypot(x - p.x, z - p.z), q = Math.min(1, dt * 7 * Math.max(0.3, k));
      p.x += (x - p.x) * q; p.z += (z - p.z) * q;
      n.group.rotation.y += wrap(L.yaw - n.group.rotation.y) * q;
      CBZ.moves.reset(CBZ.moves.motor(n), p); n.target.set(p.x, 0, p.z); n._restCD = now() + 5;
      if (n.group.visible && !CBZ.moves.busy(n)) CBZ.animChar(n.char, Math.min(1.2, d * q / Math.max(dt, 1e-3)), dt);
    }
  }
  // the same while it is on or near the wall, facing whatever they are told to
  function atEnds(A, B, dt, r, yaw) {
    const c = Math.cos(L.yaw), q = Math.min(1, dt * r), M = CBZ.moves;
    for (const [n, e] of [[A, 1], [B, -1]]) {
      const p = posOf(n); still(n, dt);
      p.x += (STEP_X - p.x) * q; p.z += (L.z + c * HANDLE_Z * e - p.z) * q;
      n.group.rotation.y = M.face(M.motor(n), n.group.rotation.y, yaw, dt);
    }
  }
  function bend(A, B, down) { for (const n of [A, B]) if (!!n.char.crouch !== down) CBZ.moves.crouch(n, down); }
  // he rides the canvas
  function ride(dt) {
    const a = L.on; if (!a) return;
    const s = Math.sin(L.yaw) * L.hf, c = Math.cos(L.yaw) * L.hf;
    hipsTo(a, L.x + s * 0.02, L.z + c * 0.02, s, c, L.y + PAD_Y, 0);
    const v = crew.A ? crew.A.group.visible : true; if (a.group.visible !== v) { a.group.visible = v; a._rigOn = v; }
    if (v) {
      if (a.dead) { if (a.char.lying) a.char.lying.phase = 1.2; if (L.sheet && L.sheet.parent !== L.g) pinSheet(); }
      CBZ.animChar(a.char, 0, dt);
    }
    if (!a.dead) { a.ko = 2; a.aiState = "wander"; }
  }

  /* ================================================================== THE WARD */
  const doc = { n: null, at: false, a: null, bed: null };
  function callDoc(a, bed) {
    const D = byName("Doc Mercer");
    if (!D || !DUTY.free(D) || (CBZ.prisonTrade && CBZ.prisonTrade.partner && CBZ.prisonTrade.partner() === D)) { step0 && (step0.doc = false); return; }
    doc.n = D; doc.at = false; doc.a = a; doc.bed = bed; step0.doc = true;
    treat(D, a, bed);
  }
  function treat(D, a, bed) {
    DUTY.give(D, { kind: "treat", near: true, end() { doc.n = null; doc.at = false; DUTY.pose(D, null); }, think(n, dt, T) {
      const x = bed.x + 0.93, z = bed.z + 0.62;
      if (!a._ward && !a._borne) return null;
      if (!T.there) { const v = T.t < 25 ? DUTY.go(n, x, z, 1.15, 0.28) : 0; if (v > 0) return v; T.there = true; T.t0 = T.t; doc.at = true; }
      DUTY.hold(n, bed.x, bed.z - 0.25);
      if (!a._ward) { DUTY.pose(n, "tend"); return T.t - T.t0 < 25 ? 0 : null; }   // his hands are out for the draw sheet
      if (!T.w0) T.w0 = T.t;
      const w = T.t - T.w0;
      DUTY.pose(n, w < 9 ? "tend" : null);
      if (w > 4.5 && !T.done) { T.done = true; const V = CBZ.vitals; if (V && V.dress) V.dress(a); if (CBZ.prisonHurt) CBZ.prisonHurt.treat(a); if (CBZ.worldSfx) CBZ.worldSfx("cloth", x, z); }
      if (w > 9.5 && !T.said) { T.said = 1; DUTY.say(n, LINES.doc, 2); }
      return w < 11.5 ? 0 : null;
    } });
  }
  function toBed(a, bed) {
    if (a._phys) a._phys.heldBy = null;
    a._borne = null; a.ko = 0; a.group.rotation.order = "XYZ";
    settle(a); a.ko = 0; a.char.lying = null; a.aiState = "wander"; a.foe = null; a.huntPlayer = 0;
    CBZ.moves.stand(a, { instant: true });
    a._bedfast = true; a._propBed = bed; a._propLie = true; bed.occupant = a;
    CBZ.moves.lie(a, bed, { instant: true });
    const w = { a, bed, at: now(), until: now() + HOUR * (4 + rng() * 5), seen: false };
    a._ward = w; ward.push(w);
    if (CBZ.prisonHurt && !CBZ.prisonHurt.of(a)) CBZ.prisonHurt.add(a, "ribs");
  }
  function discharge(w) {
    const i = ward.indexOf(w); if (i >= 0) ward.splice(i, 1);
    const a = w.a; a._ward = null; a._bedfast = false; a._propSleepS = null;
    if (a.dead || a.escaped) { if (w.bed.occupant === a) w.bed.occupant = null; return; }
    a.hp = Math.max(a.hp || 0, (a.maxHp || 100) * 0.7);
    if (CBZ.rest && CBZ.rest.up) CBZ.rest.up(a); else if (CBZ.propStand) CBZ.propStand(a);
    if (CBZ.prisonBrain && CBZ.prisonBrain.stoodUp) CBZ.prisonBrain.stoodUp(a, 40);
  }
  function wardTick() {
    for (let i = ward.length - 1; i >= 0; i--) {
      const w = ward[i], a = w.a;
      if (a.dead || a.escaped || (a.ko || 0) > 0 || !a._propLie) { ward.splice(i, 1); a._ward = null; a._bedfast = false; if (w.bed.occupant === a) w.bed.occupant = null; continue; }
      // nobody got to him yet: the Doc comes when he can
      if (!w.seen && !doc.n) { const D = byName("Doc Mercer"); if (D && DUTY.free(D) && !(CBZ.prisonHurt && CBZ.prisonHurt.treated(a))) { w.seen = true; doc.n = D; doc.a = a; doc.bed = w.bed; treat(D, a, w.bed); } }
      if (now() > w.until) discharge(w);
    }
  }
  /* THE DEAD GO OUT WHEN NOBODY IS LOOKING: he lies under the sheet on the ward
     floor until you have left the room, and then the litter is back on the wall. */
  function goneTick(dt) {
    const G = L.gone; if (!G) return;
    const c = CBZ.player && CBZ.player.pos; G.t += dt;
    const far = !c || (Math.hypot(c.x - L.x, c.z - L.z) > 14 && !(c.x > 25 && c.x < 43 && c.z > 87 && c.z < 105));
    if (!(far && G.t > 14) || G.t < (G.ask || 0)) return;
    G.ask = G.t + 0.5;
    if (CBZ.unseen && !(CBZ.unseen({ x: L.x, z: L.z, r: 1.2, h: 0.8 }) && CBZ.unseen({ x: RACK.x, z: RACK.z, r: 1, h: 1.8 }))) return;      // (14 m off is in plain view through the door)
    const a = G.a; L.gone = null; L.on = null;
    a._borne = "gone"; a.escaped = true; a.group.visible = false; if (a._phys) a._phys.heldBy = null;
    toRack();
  }

  function reset() {
    for (const C of cases.slice()) close(C, "reset");
    cases.length = 0; ward.length = 0; K = null;
    if (crew.on) { try { freeCrew(); } catch (e) {} }
    if (L) { L.on = null; L.gone = null; toRack(); }
    for (const n of (CBZ.npcs || []).concat(CBZ.guards || [])) {
      if (!n) continue;
      if (n._borne || n._ward) {
        if (n._borne === "gone") { n.escaped = false; if (n.group) n.group.visible = true; }
        if (n._ward && n._propBed) { if (n._propBed.occupant === n) n._propBed.occupant = null; n._propBed = null; n._propLie = false; }
        if (n.char) n.char.lying = null;
        if (CBZ.moves) CBZ.moves.stand(n, { instant: true });
        if (n.group) { n.group.rotation.order = "XYZ"; n.group.rotation.x = n.group.rotation.z = 0; n.group.position.y = 0; }
        if (n._phys) n._phys.heldBy = null;
      }
      n._borne = null; n._ward = null; n._case = null; n._bedfast = false; n._beatBad = false; n._sentFor = 0; n._med = null; n._propSleepS = n._propSleepS && n._propSleepS.flat ? null : n._propSleepS;
    }
    go("idle"); doc.n = null; doc.at = false;
  }
  DUTY.onReset(reset);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { cases.length = 0; ward.length = 0; K = null; crew.on = false; L = null; rack = null; go("idle"); });

  CBZ.onUpdate(22.4, function (dt) {
    if (!DUTY.on() || !CBZ.game || CBZ.game.state !== "playing" || !CBZ.npcs || !CBZ.moves || !build()) return;
    pollT += dt;
    if (pollT > 1) { pollT = 0; poll(); wardTick(); }
    for (let i = cases.length - 1; i >= 0; i--) {
      const C = cases[i], a = C.a;
      const gone = !a.group || a.escaped || (!a._borne && !a._ward && !wounded(a)) || (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(a));
      if (gone && !(K === C && L.on === a)) { close(C, "up"); if (K === C) { if (crew.on) { handsOn(heldUp() ? 1 : 0); standDown(); } else K = null; } continue; }
      // kept down until they come for him
      if (!a.dead && !a._borne && !a._ward) { const R = CBZ.vitals && CBZ.vitals.peek ? CBZ.vitals.peek(a) : null; if (R) { R.koT = Math.max(R.koT, 2.5); R.riseT = 0; } a.ko = Math.max(a.ko || 0, 2.5); }
      if (C.dead !== !!a.dead) C.dead = !!a.dead;
      if (C.g) officer(C, dt);
      else if (C.st === "wait" && !C.called && now() - C.at > 1.5) { const g = officerFor(posOf(a), 26); if (g) { C.g = g; g._escort = true; g._med = C; C.st = "run"; C.t = 0; C.f = 0; C.at = now(); } }
      if (!C.crew && !C.g && now() - C.at > 200 && !a.dead) close(C, "nobody");
    }
    crewTick(dt);
    goneTick(dt);
  });

  CBZ.prisonMedics = {
    state() { return { state: st, t: +t.toFixed(1), who: K ? name(K.a) || K.a.name : "", cases: cases.map((c) => [name(c.a) || c.a.name, c.st, !!c.crew, c.dead]), ward: ward.map((w) => name(w.a)), litter: L ? { x: L.x, y: L.y, z: L.z, yaw: L.yaw, racked: L.racked, on: L.on ? name(L.on) || L.on.name : "", sheet: !!L.sheet } : null, crew: crew.on }; },
    call(a) { if (!a || a._case) return a && a._case; if (!a.dead) a._beatBad = true; const C = open(a, officerFor(posOf(a), 60)); return C; },
    ward, cases, reset, litter() { return L; }, crew, place: placeFor,
  };
})();

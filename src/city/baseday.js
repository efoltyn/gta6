/* ============================================================
   city/baseday.js — A DAY AT FORT BRANDT.

   Thirty-two men stood on the parade field and saluted for ever: at noon, at
   midnight, in the rain. Nobody ate in the mess, nobody slept in the barracks.
   Now they have a day (hours of the city's clock):

     06:00  out of bed, to the parade field      06:30  parade
     08:00  work, a rank to each: the motor pool, the shooting range, the
            supply yard, a run round the base; after noon each rank does another
     12:00  the mess                             13:00  parade, then work again
     17:00  parade: the flag                     17:45  the mess
     19:00  the evening, outside the barracks    22:00  asleep

   So where they are depends on when you come. At night the beds are full and
   the motor pool is empty; at noon it is the other way round. The guards (the
   gates, the towers, city/garrison.js) have no part in it: they stand.

   WHAT IS HERE  which place a man has at an hour (`place`, plain numbers off
   the base's plan, world/basekit.js), how he gets there, what his hands do
   when he is there. WHO HE IS and what happens when somebody shoots is
   island_military.js's and fortresponse.js's: a man who fights, flees or is
   ordered about has no day, and goes back to it afterwards.
   At stand-to (city/basewatch.js) everybody is up and armed, and stands where
   the alarm puts him.

   Nobody appears or vanishes in front of you: a man walks to his place, and is
   only ever put there when neither he nor it can be seen (CBZ.npcMintSafe).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  if (CBZ.CONFIG && CBZ.CONFIG.BASE_DAY == null) CBZ.CONFIG.BASE_DAY = true;

  const HOURS = [[0, "sleep"], [6, "parade"], [8, "work"], [12, "eat"], [13, "parade"], [13.75, "work2"], [17, "parade"], [17.75, "eat"], [19, "free"], [22, "sleep"]];
  function phaseAt(h) { let p = HOURS[0][1]; for (let i = 0; i < HOURS.length; i++) if (h >= HOURS[i][0]) p = HOURS[i][1]; return p; }
  const JOBS = ["motor", "range", "supply", "run"];
  function jobOf(phase, row) { return phase === "work" ? JOBS[row % 4] : phase === "work2" ? JOBS[(row + 1) % 4] : phase; }

  /* WHERE: base-local metres off the plan. u = { i, row, column }.
     -> { x, z, yaw, act } ; for "run" the place is on a lap, `s` metres round it */
  function find(P, id) { for (let i = 0; i < P.build.length; i++) if (P.build[i].id === id) return P.build[i]; return null; }
  function doorOf(b) { const s = b.door === 0 ? -1 : 1; return { x: b.x, z: b.z + s * (b.d / 2 + 1.6), yaw: s > 0 ? Math.PI : 0 }; }
  function lapOf(P) { const R = P.roads, m = function (r, k) { return (r[k + "0"] + r[k + "1"]) / 2; }; const xw = m(R.west, "x"), xn = R.north ? m(R.north, "x") : 60, z0 = m(R.main, "z") - 4, z1 = m(R.cross, "z") + 3; return [[xw, z0], [xn, z0], [xn, z1], [xw, z1]]; }
  function onLap(L, s) {
    let n = 0; const d = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); d.push(l); n += l; }
    s = ((s % n) + n) % n; for (let i = 0; i < L.length; i++) { if (s <= d[i]) { const a = L[i], b = L[(i + 1) % L.length], k = s / d[i]; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }; } s -= d[i]; }
    return { x: L[0][0], z: L[0][1], yaw: 0 };
  }
  function place(P, phase, u, lap) {
    const job = jobOf(phase, u.row), c = u.column;
    if (job === "motor") {
      const S = P.stands.filter(function (s) { return s.rank === "A" || s.rank === "B" || s.rank === "C"; }), s = S[(c * 2 + u.row) % S.length], side = c % 2 ? 1 : -1, w = (s.rect.x1 - s.rect.x0) / 2;
      return { x: s.x + side * (w + 0.7), z: s.z + ((c % 3) - 1) * 1.7, yaw: -side * Math.PI / 2, act: "fix" };
    }
    if (job === "range") {
      const b = find(P, "range"), near = b.z + b.d / 2, n = Math.floor((b.w - 4) / 4), lane = (b.w - 4) / n;
      if (c < n) return { x: b.x - b.w / 2 + 2 + (c + 0.5) * lane, z: near - 6.3, yaw: Math.PI, act: "shoot", at: { x: b.x - b.w / 2 + 2 + (c + 0.5) * lane, z: near - 8 - [25, 50, 100][c % 3] } };
      return { x: b.x - 3 + (c - n) * 2.4, z: near - 1.6, yaw: Math.PI, act: "wait" };
    }
    if (job === "supply") {
      const b = find(P, "supply"), T = P.stands.filter(function (s) { return s.rank === "supply"; })[0], z = b.z + b.d / 2 - 2.5;
      return { x: b.x - 6 + c * 1.5, z: z, yaw: 0, act: "carry", to: T ? { x: T.rect.x0 - 1.1, z: T.z + ((c % 3) - 1) * 0.8 } : { x: b.x - 6 + c * 1.5, z: z + 9 } };
    }
    if (job === "run") { const q = onLap(lapOf(P), (lap || 0) - (c >> 1) * 1.9); return { x: q.x + Math.cos(q.yaw) * (c % 2 ? 0.75 : -0.75), z: q.z - Math.sin(q.yaw) * (c % 2 ? 0.75 : -0.75), yaw: q.yaw, act: "run" }; }
    if (job === "eat") { const d = doorOf(find(P, "mess")); return { x: d.x - 4.2 + (u.i % 8) * 1.2, z: d.z + (find(P, "mess").door === 0 ? -1 : 1) * (0.4 + (u.i >> 3) * 1.1), yaw: d.yaw, act: "eat" }; }
    if (job === "sleep") { const k = ["barracks0", "barracks2", "barracks3"][u.i % 3], b = find(P, k), d = doorOf(b); const n = u.i / 3 | 0; return { x: d.x + (n % 6 - 2.5) * 0.9, z: d.z + (b.door === 0 ? -1 : 1) * (n > 5 ? 1.1 : 0), yaw: d.yaw, act: "sleep", house: k }; }
    if (job === "free") { const k = u.i >> 2, x = [-92, -58, -24, 8][k % 4], z = k < 4 ? -183.6 : -202.4, a = (u.i % 4) * Math.PI / 2 + k * 0.7; return { x: x + Math.sin(a) * 0.95, z: z + Math.cos(a) * 0.95, yaw: a + Math.PI, act: "talk" }; }
    if (job === "alarm") { const a = u.i / 32 * Math.PI * 2, r = 26 + (u.i % 3) * 8, h = P.anchors.hq; return { x: h.x + Math.cos(a) * r, z: h.z + 24 + Math.sin(a) * r * 0.55, yaw: Math.atan2(Math.cos(a), Math.sin(a)), act: "guard" }; }
    return null;                                  // parade: his own place in the ranks
  }
  /* THE MEN WHO WALK. Five pairs, day and night: three on the track inside the wire,
     a third of it apart, so that every place on it is passed every eight minutes; one
     up and down the gate road; one behind the aircraft. Always the same way round at
     the same pace, side by side: you can learn it. (Ten men strolled about at random.)
     After dark they carry lights (city/nighttorches.js). */
  const PATROL_V = 1.35;
  function beats(P) { const a = P.apron; return [P.track, P.track, P.track, [[-190, -5.6], [200, -5.6], [200, 5.6], [-190, 5.6]], [[a.x0 + 6, a.z0 + 3], [118, a.z0 + 3], [118, a.z0 + 5], [a.x0 + 6, a.z0 + 5]]]; }
  function beat(P, k, t) { const n = (k >> 1) % 5, L = beats(P)[n], len = lapLen(L), q = onLap(L, len * (n < 3 ? n / 3 : 0.1) + t * PATROL_V), o = k % 2 ? 0.65 : -0.65; return { x: q.x + Math.cos(q.yaw) * o, z: q.z - Math.sin(q.yaw) * o, yaw: q.yaw, act: "beat" }; }
  function lapLen(L) { let n = 0; for (let i = 0; i < L.length; i++) { const b = L[(i + 1) % L.length]; n += Math.hypot(b[0] - L[i][0], b[1] - L[i][1]); } return n; }
  const rules = { beat: beat, beats: beats, lapLen: lapLen, phaseAt: phaseAt, jobOf: jobOf, place: place, lapOf: lapOf, onLap: onLap };

  // ------------------------------------------------------------------
  //  the rooms (city/base_fitout.js puts the bunks and the benches here as it builds them)
  const ROOMS = CBZ.fortRooms = CBZ.fortRooms || { beds: {}, seats: [] };

  const D = { phase: "parade", t: 0, lap: 0, now: 0, box: null, runners: 0 };
  function base() { return CBZ._militaryBase || null; }
  function unseen(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 26) : true; }
  function alarm() { const S = CBZ.cityBaseStandTo, L = CBZ.cityBaseLast ? CBZ.cityBaseLast() : null; return !!(S && S.on && S.on()) || !!(L && L.level >= 3); }
  // (the general's job wants his ranks where they always stood: city/hitman_m_general.js)
  function lent(L) { for (let i = 0; i < L.length; i++) if (L[i] && L[i]._hmStaff) return true; return false; }

  function release(t) {
    kitOn(t);
    if (t._propBed || t._propLie) { if (CBZ.propWake) { try { CBZ.propWake(t); } catch (e) {} } }
    else if (t._propSeat) { if (CBZ.propStand) { try { CBZ.propStand(t); } catch (e) {} } else if (CBZ.propSeatRelease) CBZ.propSeatRelease(t); }
    t.finalGoal = null; t.path = null; t.moveOrder = null; t.poseAimBack = false; if (t._crate) { if (CBZ.carry.who(t._crate) === t.char) CBZ.carry.spill(t.char, null, t._crate); t._crate = null; } t._load = false; t._in = false; if (t._brush) t._brush.visible = false;
  }
  function put(t, x, z, y) { t.pos.x = x; t.pos.z = z; t.pos.y = y || 0; if (t.group && t.group.position !== t.pos) t.group.position.set(x, y || 0, z); if (t.target && t.target.set) t.target.set(x, 0, z); if (t._mv && CBZ.moves && CBZ.moves.reset) { try { CBZ.moves.reset(t._mv, t.pos); } catch (e) {} } }
  // (city/pednav.js leads him round what is in the way by the same target: set back to the goal every frame he stood between the two, walking on the spot)
  function walk(t, x, z, run) { const same = t._goX === x && t._goZ === z; t._goX = x; t._goZ = z; if (t.target && t.target.set && (t.target.x !== x || t.target.z !== z) && !(same && CBZ.pedNav && CBZ.pedNav.owns && CBZ.pedNav.owns(t))) { t.target.set(x, 0, z); t.path = null; } t.state = "walk"; t.pause = 0; t._boardRun = !!run; t.activityState = "return-to-post"; }
  function stand(t, yaw, dt) { t.state = "idle"; t.pause = Math.max(t.pause || 0, 1); t._boardRun = false; if (t.group && yaw != null) t.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(t.group.rotation.y, yaw, Math.min(1, dt * 7)) : yaw; }

  /* ONE MAN, ONE FRAME (island_military.js garrisonTick hands him over when he is
     neither fighting nor somebody else's). true: his day has him. */
  function tick(t, dt) {
    const U = t._squad, B = base(); if (!U || !B || !B.plan || !B.center || CBZ.CONFIG && CBZ.CONFIG.BASE_DAY === false) return false;
    const P = B.plan, cx = B.center.x, cz = B.center.z, BT = U.battery != null ? CBZ.fortBattery : null, phase = BT ? BT.phase(D.now, U, D.phase === "alarm") : D.phase;      // (the battery has a day of its own: city/battery.js)
    if (U.drive && CBZ.fortLorry && CBZ.fortLorry.man(t, U, dt)) return true;      // (he has the lorry: city/baselorry.js)
    if (U.beat != null) { if (D.phase === "alarm" ) { t.moveOrder = null; return false; } march(t, beat(P, U.beat, D.now), PATROL_V, cx, cz); relief(t, U); return true; }
    if (U.phase !== phase) {                    // not all at once: a man every third of a second
      U.wait = (U.wait == null ? (U.phase == null || D.phase === "alarm" || phase === "guns" ? 0.05 : 0.34) * U.i : U.wait) - dt; if (U.wait > 0 && U.phase != null) return U.phase !== "parade" ? act(t, U, P, cx, cz, dt) : false;
      release(t); U.phase = phase; U.wait = null; U.q = BT ? BT.place(P, phase, U) : place(P, D.phase, U, D.lap); t._drill = !BT && D.phase === "parade" ? U.drill : null; t._stationed = U.q ? { x: cx + U.q.x, z: cz + U.q.z, yaw: U.q.yaw } : U.rank;
      // neither he nor the place in sight: he is there already
      const at = t._stationed; if (Math.hypot(at.x - t.pos.x, at.z - t.pos.z) > 24 && unseen(t.pos.x, t.pos.z) && unseen(at.x, at.z)) put(t, at.x, at.z);
    }
    if (!U.q) return false;                       // on parade: island_military.js's own ranks
    return act(t, U, P, cx, cz, dt);
  }
  // he goes there; a man of the battery goes round its walls
  function go(t, U, P, x, z, cx, cz, run) { if (U.battery != null && CBZ.fortBattery) { const w = CBZ.fortBattery.way(P, t.pos.x - cx, t.pos.z - cz, x - cx, z - cz); x = cx + w.x; z = cz + w.z; } walk(t, x, z, run); }
  function act(t, U, P, cx, cz, dt) {
    const q = U.q; if (!q) return false; const x = cx + q.x, z = cz + q.z, d = Math.hypot(x - t.pos.x, z - t.pos.z);
    t.rage = null; U.there = false;
    if (q.act === "run") {
      const s = place(P, D.phase, U, D.lap); if (!s) return true; q.x = s.x; q.z = s.z; q.yaw = s.yaw; march(t, s, RUN_V, cx, cz); return true;
    }
    if (q.act === "eat" || q.act === "sleep") return indoors(t, U, q, x, z, d, cx, cz, dt);
    if (q.act === "carry") {
      const to = t._load ? { x: cx + q.to.x, z: cz + q.to.z } : { x: x, z: z }, e = Math.hypot(to.x - t.pos.x, to.z - t.pos.z); t._hold = (t._hold || 0) - dt;
      if (e > 0.7) { if (!(t._hold > 0)) go(t, U, P, to.x, to.z, cx, cz); return true; }
      stand(t, t._load ? Math.PI / 2 : Math.PI, dt); t._turn = (t._turn || 0) + dt; if (t._turn > 1.5) { t._turn = 0; t._load = !t._load; t._hold = 1.4; crate(t, !t._crate); } return true;
    }
    if (d > 0.9) { go(t, U, P, x, z, cx, cz, D.phase === "alarm" || q.run); return true; }
    stand(t, q.yaw, dt); U.there = true; t.activityState = q.act;
    if (q.act === "shoot") shoot(t, U, cx + q.at.x, cz + q.at.z, dt);
    return true;
  }
  function eatHand(now, i) { const u = ((now + i * 1.37) % (3.4 + (i % 3) * 0.7)); return u < 0.6 ? u / 0.6 * (2 - u / 0.6) : u < 1.0 ? 1 : u < 1.6 ? 1 - (u - 1) / 0.6 : 0; }
  /* INDOORS HE TAKES IT OFF: helmet, glasses, the plate carrier with everything on it.
     They sat at table and lay in bed in helmets. (The same pieces go back on: entities/combatkit.js) */
  function kitOff(t) {
    const ch = t.char, K = ch && ch._combatKit; if (t._kitOff || !ch) return; const L = []; const off = function (o) { if (o && o.parent) { L.push([o, o.parent]); o.parent.remove(o); } };
    if (K) { (K.meshes || []).forEach(off); off(K.eyewear); } t._kitOff = { K: K, L: L, out: ch.armOutZ, wear: ch.armWear }; if (K && K.armBase != null) { ch.armOutZ = K.armBase; ch.armWear = 0; } if (CBZ.headwear && CBZ.headwear.setHidden) { try { CBZ.headwear.setHidden(ch, "indoors", true); } catch (e) {} }
  }
  function kitOn(t) {
    const o = t._kitOff, ch = t.char; if (!o || !ch) return; t._kitOff = null; if (CBZ.headwear && CBZ.headwear.setHidden) { try { CBZ.headwear.setHidden(ch, "indoors", false); } catch (e) {} }
    if (ch._combatKit !== o.K) return;            // (somebody has dressed him anew since)
    for (let i = 0; i < o.L.length; i++) o.L[i][1].add(o.L[i][0]); ch.armOutZ = o.out; ch.armWear = o.wear;
  }
  /* THE TABLE BEFORE HIM: his tray, and his helmet beside it (three or four draws for all of them). */
  const MESS = { im: null, n: -1, t: 0, root: null };
  function laid(root) {
    const TH = window.THREE, BK = CBZ.baseKit; if (!TH || !BK || !BK.Batch || !CBZ.cmat) return null; const B = new BK.Batch(), P = [], c = CBZ.cmat;
    B.box(c(0x8f979b), 0, 0.008, 0, 0.36, 0.014, 0.27); B.box(c(0xb9bec0), 0, 0.018, 0.128, 0.36, 0.012, 0.012); B.box(c(0xb9bec0), 0, 0.018, -0.128, 0.36, 0.012, 0.012);
    B.add(new TH.CylinderGeometry(0.095, 0.075, 0.018, 16), c(0xe6e4dc), -0.06, 0.024, 0.01); B.box(c(0x8c5a34), -0.09, 0.043, 0.02, 0.07, 0.026, 0.05, 0.4); B.box(c(0xe2cf95), -0.03, 0.042, 0.03, 0.06, 0.026, 0.05, 1); B.box(c(0x5d7f3a), -0.06, 0.04, -0.04, 0.08, 0.02, 0.035, 0.2); B.box(c(0xc99a5b), 0.09, 0.034, 0.06, 0.09, 0.04, 0.06, 0.3);
    B.add(new TH.CylinderGeometry(0.036, 0.03, 0.085, 12), c(0xd8dcd9), 0.11, 0.058, -0.07); B.add(new TH.CylinderGeometry(0.031, 0.031, 0.006, 12), c(0x3f2413), 0.11, 0.098, -0.07);
    const tray = B.fuse(new TH.Group(), "mess-tray"); P.push([tray.geometry, tray.material, null]);
    let H = null; try { H = CBZ.headwear && CBZ.headwear.build ? CBZ.headwear.build("ballistic", { color: 0x6f6650 }) : null; } catch (e) { H = null; }
    if (H) { H.updateMatrixWorld(true); const b = new TH.Box3().setFromObject(H), k = 0.7; H.traverse(function (o) { if (o.isMesh && o.geometry) { const m = new TH.Matrix4().makeScale(k, k, k).multiply(new TH.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)).multiply(o.matrixWorld); P.push([o.geometry, o.material, m]); } }); }
    return P.map(function (q) { const im = new TH.InstancedMesh(q[0], q[1], 40); im.count = 0; im.name = "mess-table"; im.castShadow = false; im.receiveShadow = true; im.userData.dynamic = true; im.frustumCulled = false; im._at = q[2]; root.add(im); return im; });
  }
  function lay(L, Y) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root, S = ROOMS.seats.concat(ROOMS.battery || []); if (!root || !window.THREE) return; if (MESS.root !== root) { MESS.root = root; MESS.im = null; MESS.n = -1; } const near = Y && S.some(function (s) { return Math.hypot(Y.x - s.x, Y.z - s.z) < 90; });
    let n = 0, sig = 0; const T = []; if (near) for (let i = 0; i < L.length; i++) { const t = L[i]; if (t && !t.dead && t._propSeat && t._kitOff && t._squad && t._squad.q && t._squad.q.act === "eat") { T.push(t._propSeat); n++; sig += i * 31 + 7; } }
    if (sig === MESS.n) return; MESS.n = sig; if (!n) { if (MESS.im) MESS.im.forEach(function (m) { m.count = 0; m.visible = false; }); return; } if (!MESS.im && !(MESS.im = laid(root))) return;
    const TH = window.THREE, m = new TH.Matrix4(), q = new TH.Quaternion(), up = new TH.Vector3(0, 1, 0), one = new TH.Vector3(1, 1, 1), v = new TH.Vector3(), fin = new TH.Matrix4();
    MESS.im.forEach(function (im) { for (let i = 0; i < T.length && i < 40; i++) { const s = T[i], f = s.face || 0, sx = Math.sin(f), sz = Math.cos(f), hat = !!im._at, a = hat ? 0.46 : 0.44, b = hat ? 0.33 : 0; q.setFromAxisAngle(up, f + (hat ? Math.PI + ((i * 7) % 5 - 2) * 0.25 : 0)); m.compose(v.set(s.x + sx * a + sz * b, (s.y || 0) + 0.772, s.z + sz * a - sx * b), q, one); im.setMatrixAt(i, hat ? fin.multiplyMatrices(m, im._at) : m); } im.count = Math.min(40, T.length); im.visible = true; im.instanceMatrix.needsUpdate = true; });
  }
  const RUN_V = 3.1;                              // m/s: a rank running together
  // a place that moves (a rank on the run, a pair on its beat): he goes with it, and comes up to it from wherever he was
  function march(t, s, v, cx, cz) {
    const X = cx + s.x, Z = cz + s.z, far = Math.hypot(X - t.pos.x, Z - t.pos.z);
    if (far > 30) { t.moveOrder = null; walk(t, X, Z, v > 2); if (unseen(t.pos.x, t.pos.z) && unseen(X, Z)) put(t, X, Z); return; }
    const o = t.moveOrder && t.moveOrder._day ? t.moveOrder : (t.moveOrder = { _day: true, x: 0, z: 0, speed: 0, stop: 0.2, leg: true, vffX: 0, vffZ: 0, face: null, strafe: false, t: 0 });
    o.x = X; o.z = Z; o.speed = Math.min(v > 2 ? 5 : 2.6, v + Math.max(0, far - 0.8) * 0.9); o.vffX = Math.sin(s.yaw) * v; o.vffZ = Math.cos(s.yaw) * v; o.t = CBZ.now || 0; t.state = "walk"; t.pause = 0; t._boardRun = false; t.activityState = v > 2 ? "run" : "patrol";
  }
  /* THE GUARD CHANGES at six, two and ten: the pair on the gate road stops by the two
     men at the gate, takes their places, and those two walk the beat from there. */
  const SHIFTS = [6, 14, 22];
  function shiftAt(h) { let n = 2; for (let i = 0; i < SHIFTS.length; i++) if (h >= SHIFTS[i]) n = i; return n; }
  function relief(t, U) {
    if (U.beat < 6 || U.beat > 7 || !D.due || t._shift === D.shift) return; const L = CBZ.cityMilitaryPersonnel || []; let left = 0;
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (!q || q.dead || !q._handOver || q._shift === D.shift) continue; left++; if (q.rage || Math.hypot(q.pos.x - t.pos.x, q.pos.z - t.pos.z) > 48) continue;
      const Y = CBZ.player && CBZ.player.pos, near = Y && Math.hypot(Y.x - q.pos.x, Y.z - q.pos.z) < 60; t.moveOrder = null; t._squad = null; q._squad = U; q._handOver(t); t._shift = q._shift = D.shift;
      if (near && CBZ.citySay) { try { CBZ.citySay(t, i % 2 ? "I've got it. Go and eat." : "Relieving you. Anything?"); CBZ.citySay(q, i % 2 ? "About time." : "Quiet. All yours."); } catch (e) {} }
      return;
    }
    if (!left) D.due = false;
  }
  // into the house and onto his own bench or bunk; out of sight he is simply there
  function indoors(t, U, q, x, z, d, cx, cz, dt) {
    if (t._propBed || t._propLie || t._propSeat && t.state === "sit") { if (!t._kitOff) kitOff(t); t.pause = Math.max(t.pause || 0, 1); return true; }
    const L = q.act === "sleep" ? ROOMS.beds[q.house] : q.hall ? ROOMS[q.hall] : ROOMS.seats, k = L && L.length ? L[(q.act === "sleep" ? (U.i / 3 | 0) * 3 + U.i % 3 : U.i) % L.length] : null;
    if (!t._in) { if (d > 1.6) { go(t, U, base().plan, x, z, cx, cz); return true; } t._in = true; t._try = 0; }
    if (!k) { stand(t, q.yaw, dt); return true; }        // (his house is not fitted out yet: nobody is near)
    if ((t._try = (t._try || 0) - dt) > 0) return true; t._try = 1.2;
    const hid = unseen(t.pos.x, t.pos.z) && unseen(k.x, k.z), e = Math.hypot(k.x - t.pos.x, k.z - t.pos.z);
    try {
      if (q.act === "sleep") { if ((hid || e < 5) && CBZ.propSleep && !k.occupant) { if (hid) put(t, k.x, k.z, k.y); CBZ.propSleep(t, k, { instant: hid }); } else { const E = CBZ.propEntryPoint ? CBZ.propEntryPoint(k) : null; walk(t, E && E.ok ? E.x : k.x, E && E.ok ? E.z : k.z); } }
      else if (hid && CBZ.propSit && !k.occupant) { put(t, k.x, k.z, k.y); CBZ.propSit(t, k, { instant: true }); } else if (CBZ.propGoSit && !t._propSeat) CBZ.propGoSit(t, k);
    } catch (err) {}
    return true;
  }
  // a crate off the stack, in both his arms (entities/carry.js). He sets it down and it stands there; the next he takes up is
  // one that stands by him, and one is only made in his arms while nobody looks
  const SET = [];
  function crate(t, on) {
    const C = CBZ.carry, ch = t.char; if (!C || !ch) return; if (t._crate && C.who(t._crate) !== ch) t._crate = null;      // (he let it fall)
    const V = CBZ.verbs, near = (o) => o.parent && !C.who(o) && Math.hypot(o.position.x - t.pos.x, o.position.z - t.pos.z) < 2.4;
    if (on) {
      if (t._crate) return; let i = -1; for (let k = SET.length - 1; k >= 0 && i < 0; k--) if (near(SET[k])) i = k;
      const o = t._crate = i >= 0 ? SET.splice(i, 1)[0] : !CBZ.unseen || CBZ.unseen(t.pos) ? C.model("crate", { w: 0.52, d: 0.38, h: 0.30, hex: 0x5b5d3c, fill: "lid", kg: 16 }) : null; if (!o) return;
      let up = null; if (i >= 0 && V && V.pickup) try { up = V.pickup(t, o, { carry: { how: "arms" } }); } catch (e) {} if (!up) C(ch, o, { how: "arms" });
    } else if (t._crate) {
      const o = t._crate, n = SET.filter(near).length, y = t.group.rotation.y, s = Math.sin(y), c = Math.cos(y), k = 0.62 * (n >> 1) * (n & 2 ? 1 : -1), A = CBZ.city && CBZ.city.arena, root = A && A.root || CBZ.scene; t._crate = null;
      const at = { x: t.pos.x + s * 0.75 + c * k, y: (t.pos.y || 0) + 0.30 * (n & 1), z: t.pos.z + c * 0.75 - s * k, yaw: y, root: root }; SET.push(o);
      let down = null; if (V && V.putDown) try { down = V.putDown(t, o, at, { carry: true }); } catch (e) {} if (!down) C.put(o, root, at.x, at.y, at.z, y);
      if (CBZ.unseenThin) CBZ.unseenThin(SET, 10, (q) => q.parent && q, (q) => { if (q.parent) q.parent.remove(q); });
    }
  }
  function brush(t) { const TH = window.THREE; if (!D.brush) { const s = new TH.CylinderGeometry(0.016, 0.016, 1.7, 6); s.translate(0, 0.35, 0.1); D.brush = { s: s, h: new TH.BoxGeometry(0.3, 0.09, 0.1).translate(0, 1.2, 0.14), m: CBZ.cmat(0x8a6c45), b: CBZ.cmat(0x2f3a45) }; } const g = t._brush = new TH.Group(); g.add(new TH.Mesh(D.brush.s, D.brush.m), new TH.Mesh(D.brush.h, D.brush.b)); g.position.set(0, 1.12, 0.38); t.group.add(g); }
  // a round every two or three seconds, down his own lane; heard, and nobody is frightened of it
  const _aim = { pos: { x: 0, y: 0, z: 0 } }, _from = { x: 0, y: 0, z: 0 }, _to = { x: 0, y: 0, z: 0 };
  function shoot(t, U, x, z, dt) {
    const Y = CBZ.player && CBZ.player.pos; if (!Y || Math.hypot(Y.x - t.pos.x, Y.z - t.pos.z) > 320) return;
    if (CBZ.fortStores && CBZ.fortStores.ammo() === 0) return;      // (nothing left to shoot with: city/basestores.js)
    _aim.pos.x = x; _aim.pos.z = z; if (CBZ.actorAimAt) { try { CBZ.actorAimAt(t, _aim, dt); } catch (e) {} }
    if ((U.gun = (U.gun == null ? U.i * 0.37 : U.gun) - dt) > 0) return; U.gun = 1.7 + ((U.i * 7 + (U.n = (U.n | 0) + 1) * 5) % 11) * 0.21;
    _from.x = t.pos.x + Math.sin(t.group.rotation.y) * 0.8; _from.z = t.pos.z + Math.cos(t.group.rotation.y) * 0.8; _from.y = (t.pos.y || 0) + 1.45; _to.x = x + ((U.n * 13) % 7 - 3) * 0.05; _to.z = z; _to.y = 1.4;
    if (CBZ.tracer) { try { CBZ.tracer(_from, _to, { muzzleScale: 1, hit: false, shooter: t, weapon: t.weapon, brass: true }); } catch (e) {} }
    if (CBZ.gunVoice) { try { CBZ.gunVoice(t.weapon || "AK-47", Math.hypot(Y.x - t.pos.x, Y.z - t.pos.z), t.pos.x, t.pos.z); } catch (e) {} }
  }

  if (CBZ.onUpdate) {
    CBZ.onUpdate(38.69, function (dt) {
      const g = CBZ.game, B = base(); if (!g || g.mode !== "city" || !B) return; D.now += dt; D.lap += RUN_V * dt; D.runners = 0;
      if ((D.t -= dt) > 0) return; D.t = 0.5; const L = CBZ.cityMilitaryPersonnel || []; lay(L, CBZ.player && CBZ.player.pos); const h = CBZ.cityHour ? CBZ.cityHour() : 12; D.phase = lent(L) ? "parade" : alarm() ? "alarm" : phaseAt(h); const s = shiftAt(h); if (D.shift == null) { D.shift = s; for (let i = 0; i < L.length; i++) if (L[i]) L[i]._shift = s; } else if (s !== D.shift) { D.shift = s; D.due = true; }
    });
    // what his hands do: after the rig's own pose of the frame, before it is drawn
    CBZ.onUpdate(37.37, function () {
      const L = CBZ.cityMilitaryPersonnel || []; for (let i = 0; i < L.length; i++) {
        const t = L[i], U = t && t._squad; if (!U || !U.q || t.dead || !t.char || !t.char.parts || t.group.visible === false) continue; const ra = t.char.parts.ra, la = t.char.parts.la; if (!ra || !la) continue;
        const lo = t.char.low || {}, rl = lo.ra, ll = lo.la, bend = function (a, b) { if (rl) rl.rotation.x = a; if (ll) ll.rotation.x = b; };
        if (U.q.act === "fix" && U.there) { const s = D.now * 5 + U.i; ra.rotation.x = -0.85 + 0.2 * Math.sin(s); ra.rotation.z = 0.1; la.rotation.x = -0.8 + 0.08 * Math.sin(s * 0.5); la.rotation.z = -0.1; bend(-0.7 - 0.15 * Math.sin(s), -0.6); }
        else if (U.q.act === "wash" && U.there) {      // both hands on the long brush, up and down the side of her
          const s = Math.sin(D.now * 3.1 + U.i); if (!t._brush) brush(t); t._brush.visible = true; t._brush.rotation.x = -0.32 - 0.2 * s; t._brush.position.y = 1.12 + 0.16 * s; ra.rotation.x = -1.15 - 0.35 * s; la.rotation.x = -0.75 - 0.3 * s; ra.rotation.z = 0.2; la.rotation.z = -0.25; bend(-0.75 + 0.25 * s, -0.95 + 0.2 * s);
        }
        else if (U.q.act === "eat" && t._propSeat && t._kitOff) {
          // forearms on the table; every few seconds the right hand goes to his mouth and down again
          const k = eatHand(D.now, U.i); ra.rotation.x = -0.27 - 0.73 * k; ra.rotation.z = 0.12 + 0.24 * k; la.rotation.x = -0.27; la.rotation.z = -0.12; bend(-1.44 - 0.86 * k, -1.44);
        }
      }
    });
  }
  CBZ.baseDay = { rules: rules, tick: tick, release: release, eatHand: eatHand, phase: function () { return D.phase; }, lap: function () { return D.lap; }, squad: function (i, a) { return { i: i, row: a.row, column: a.column, phase: null, rank: { x: a.x, z: a.z, yaw: a.yaw }, drill: null, q: null }; },
    audit: function () { const n = {}; (CBZ.cityMilitaryPersonnel || []).forEach(function (t) { const U = t && t._squad; if (U) { const k = (U.beat != null ? "patrol" : U.q ? U.q.act : "parade") + (t._propBed ? " in bed" : t._propSeat ? " seated" : U.there ? " there" : ""); n[k] = (n[k] | 0) + 1; } }); return { hour: CBZ.cityHour ? CBZ.cityHour() : null, phase: D.phase, men: n }; } };
})();

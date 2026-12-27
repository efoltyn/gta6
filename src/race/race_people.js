/* ============================================================
   race/race_people.js — THE PEOPLE OF RACE NIGHT, and what they hold.

   The racing page boots without a single person in it. Once the first frame
   is on the screen this brings the shipped body in (core/studio.js "people":
   entities/character.js, its gait, its hands, the GPU crowd) and gives the
   page's other files one way to use it:

     R.people.load({ THREE, scene, camera, renderer })   -> Promise<bool>
     R.people.ready
     R.people.tick(dt)          the shared engine's own frame hooks
     R.people.man(opts)         a person: M (below)
     R.people.prop.*            geometry of the things they handle

   A MAN (M). Whoever directs him sets where he is and what he is doing every
   step, and he does the rest: the walk or run comes from how far he moved,
   the legs fold, the hands go to where the thing is.
     M.x M.y M.z M.yaw          where, and which way he faces
     M.kneel 0..1               one knee down      M.squat  0..1  legs folded, both feet down
     M.lean, M.twist            the back, radians  M.tuck   0..1  knees up (in the air)
     M.nod, M.turn              the head, radians (down +, to his left +)
     M.reach(side, p, n, a, pose)   this hand is on world point p; n = the way the
                                back of the hand faces, a = the way the fingers run.
                                Say it every step: a hand nobody speaks for goes back
                                to swinging by his side.
     M.still                    his feet are on nothing: he does not walk, whatever he is moved by
     M.leg(side, thigh, spread, shin)   this leg is where he puts it (thigh forward,
                                shin folded back, radians), not where the gait would
     M.hat(on)                  his helmet on his head, or off it (he has it somewhere)
     M.step(dt)                 poses the body. Call it once a frame, last.
   Nothing is ever snapped: every one of these is eased, so a job can change
   its mind between two frames and he follows it.

   The same body functions bake the GPU crowd's own clips (CLIPS below), so a
   crew down the pit road kneels to a hub the way the one in front of you does.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const T = R.people = { ready: false, loading: null };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (cur, to, rate, dt) => cur + (to - cur) * Math.min(1, rate * dt);
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  T.ease = ease; T.angle = angle; T.clamp = clamp;
  let THREE = null, H = null;
  const men = [];

  // ---- bringing them in -------------------------------------------------------------
  T.load = function (host) {
    if (T.loading) return T.loading;
    H = host; THREE = host.THREE;
    // the shared engine yields to whatever is already there: this page's scene is the scene
    CBZ.scene = host.scene; CBZ.camera = host.camera; CBZ.renderer = host.renderer;
    CBZ.CONFIG = CBZ.CONFIG || {};
    CBZ.game = Object.assign(CBZ.game || {}, { mode: "race", state: "playing", paused: false });
    if (!CBZ.studio) return (T.loading = Promise.resolve(false));
    return (T.loading = CBZ.studio.need("people").then(() => {
      if (!CBZ.stage || !CBZ.animChar) return false;
      register(); clips();
      return (T.ready = true);
    }).catch((e) => { console.warn("[race] nobody came tonight:", e && e.message); return false; }));
  };

  // the engine's own hooks (the crowd store re-cuts, the GPU crowd's clock)
  function run(list, dt) {
    if (!list) return;
    if (list._raceN !== list.length) { list.sort((a, b) => a.order - b.order); list._raceN = list.length; }
    for (let i = 0; i < list.length; i++) {
      const h = list[i]; if (h.dead) continue;
      try { h.fn(dt); } catch (e) { if ((h.fails = (h.fails || 0) + 1) >= 3) { h.dead = true; console.warn("[race] hook " + h.order + " needs the full engine:", e && e.message); } }
    }
  }
  T.tick = function (dt) {
    if (!T.ready) return;
    CBZ.now = performance.now();
    run(CBZ.updaters, dt); run(CBZ.always, dt);
  };

  // ---- the body -------------------------------------------------------------------------
  const _p = [], _n = [], _a = [];                                                     // scratch vectors, made once THREE is here
  function scratch() { if (!_p.length) for (let i = 0; i < 2; i++) { _p.push(new THREE.Vector3()); _n.push(new THREE.Vector3()); _a.push(new THREE.Vector3()); } }

  /* DOWN ON FLAT FEET: the shins lean as far as an ankle gives (13 degrees),
     the knees fold and the hips go back, as you sit down on a low box. With the
     hips kept over the ankles the shins had to lean 30 and more, the heels
     came up for it, and he hung there on his toes. Near you the legs are then
     solved onto the feet where they stand (gait.js); these angles are the same
     squat for a body too far off for that. */
  function squatLegs(ch, q) {
    const g = CBZ.gait && CBZ.gait.geo ? CBZ.gait.geo(ch) : null, P = ch.parts; if (!P || !P.ll || !P.rl) { _sink.y = _sink.z = 0; return _sink; }
    const t = g ? g.T : 0.46, s = g ? g.S : 0.46, k = g ? g.s : 1;
    const a0 = q * 1.25, b0 = Math.asin(clamp(t * Math.sin(a0) / s, -0.98, 0.98)) * 0.86, drop = t + s - t * Math.cos(a0) - s * Math.cos(b0);        // how far down
    const b = Math.min(b0, 0.23), a = Math.acos(clamp((t + s - drop - s * Math.cos(b)) / t, -0.5, 1));                                                    // the shin, and the thigh that makes up the rest
    for (const side of ["ll", "rl"]) {
      const leg = P[side], low = leg.userData.low; leg.rotation.x = -a; leg.rotation.z = (side === "ll" ? 1 : -1) * (0.05 + 0.16 * q); if (low) low.rotation.x = a + b;
      const f = leg.userData.foot; if (f) f.rotation.x = -b;
    }
    _sink.y = drop * k; _sink.z = (t * Math.sin(a) - s * Math.sin(b)) * k;
    return _sink;
  }
  const _sink = { y: 0, z: 0 };                                                         // how far the hips came down, and back: the feet do not move
  /* THE BACK GOES WHERE THE HANDS HAVE TO BE. A job says what the hands are on
     and roughly how he stands to it; what is still missing to the longer of the
     two arms he bends for. -> radians on top of his lean */
  function stoop(M, ch, down) {
    const g = CBZ.gait && CBZ.gait.geo ? CBZ.gait.geo(ch) : null; if (!g || M._kn > 0) return 0;
    const la = ch.parts.la, low = la && la.userData.low, cap = la && la.userData.cap; if (!low || !cap) return 0;
    const A = (Math.abs(low.position.y) + Math.abs(cap.position.y)) * g.s + 0.04, H = (la.position.y - g.hipY) * g.s, X = Math.abs(la.position.x) * g.s, hy = g.hipY * g.s - down.y;
    let best = 0, miss = 1e9;
    for (let n = 0; n < 16; n++) {
      const l = M._lean + n * 0.07, sy = hy + H * Math.cos(l), sz = H * Math.sin(l) - down.z; let w = 0;
      for (let i = 0; i < 2; i++) { const h = M.hands[i]; if (h.k > 0.02) w = Math.max(w, Math.hypot(h.x - (i ? -X : X), h.y - sy, h.z - sz) - A); }
      if (w > miss - 1e-4) break; miss = w; best = l - M._lean; if (w <= 0 || l > 1.3) break;
    }
    return best;
  }
  const JOB = "raceHands";
  /* the arms (and everything the arms hang from), called by animChar in the
     middle of its own frame: the legs are already where the gait put them */
  function handsPose(ch, dt, speed) {
    const M = ch._rw; if (!M) return;
    dt = Math.min(dt, 0.1); speed = speed || 0;
    const P = ch.parts, still = 1 - clamp((speed - 0.25) / 0.9, 0, 1);
    _sink.y = _sink.z = 0;
    if (M._sq > 0.01 && !(ch.kneelB > 0)) { const d = squatLegs(ch, M._sq * still); if (ch.model) { ch.model.position.y = (ch.model.userData._raceY || 0) - d.y; ch.model.position.z = -d.z; M._sunk = true; } }
    for (let i = 0; i < 2; i++) {
      const g = M.legs[i], leg = i ? P.rl : P.ll, low = leg && leg.userData.low; if (!(g.k > 0.01) || !low) continue;
      leg.rotation.x += (-g.x - leg.rotation.x) * g.k; leg.rotation.z += ((i ? -1 : 1) * g.z - leg.rotation.z) * g.k; low.rotation.x += (g.low - low.rotation.x) * g.k;
    }
    M._stoop += (stoop(M, ch, _sink) * still - M._stoop) * Math.min(1, 11 * dt);
    ch.body.rotation.x = M._lean + M._stoop; ch.body.rotation.y = M._twist; ch.body.rotation.z = M._side || 0;
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    ch.body.updateWorldMatrix(true, false);
    const run = clamp(speed / 4.5, 0, 1);
    let used = false;
    for (let i = 0; i < 2; i++) {
      const h = M.hands[i], arm = i ? P.ra : P.la, leg = i ? P.rl : P.ll, low = arm && arm.userData.low, sg = i ? -1 : 1; if (!arm || !low) continue;
      // the arm of a man on his way: against the leg of the same side, the elbow bent for running
      const sw = speed > 0.2 && leg ? -leg.rotation.x * (0.55 + 0.45 * run) : -0.06 - M._lean * 0.6;
      const r = Math.min(1, 22 * dt), loose = h.k < 0.98;
      if (loose) {
        arm.rotation.x += (sw - arm.rotation.x) * r; arm.rotation.y += (0 - arm.rotation.y) * r; arm.rotation.z += (sg * (0.1 + 0.05 * run) - arm.rotation.z) * r;
        low.rotation.x += (-(0.16 + 1.25 * run) - low.rotation.x) * r;
      }
      if (h.k > 0.02 && CBZ.charArmTo && CBZ.charArmTo.plant) {
        world(M, h.x, h.y, h.z, _p[i]); turn(M, h.nx, h.ny, h.nz, _n[i]); turn(M, h.ax, h.ay, h.az, _a[i]);
        CBZ.charArmTo.plant(ch, _p[i], i ? "r" : "l", _n[i], _a[i], h.k, h.pose);
        used = true;
      }
    }
    if (used) ch._ikPose = JOB;
  }
  handsPose.carry = true;                                                               // he keeps hold of it when he moves off
  function register() { scratch(); CBZ.charPoses = CBZ.charPoses || {}; CBZ.charPoses[JOB] = handsPose; }

  // his own frame (x to his left, z ahead) and the world's
  function world(M, x, y, z, out) { const c = Math.cos(M.yaw), s = Math.sin(M.yaw); return out.set(M.x + c * x + s * z, M.y + y, M.z - s * x + c * z); }
  function turn(M, x, y, z, out) { const c = Math.cos(M.yaw), s = Math.sin(M.yaw); return out.set(c * x + s * z, y, -s * x + c * z); }
  function local(M, wx, wy, wz, o) { const c = Math.cos(M.yaw), s = Math.sin(M.yaw), dx = wx - M.x, dz = wz - M.z; o[0] = c * dx - s * dz; o[1] = wy - M.y; o[2] = s * dx + c * dz; return o; }
  function localDir(M, x, y, z, o) { const c = Math.cos(M.yaw), s = Math.sin(M.yaw); o[0] = c * x - s * z; o[1] = y; o[2] = s * x + c * z; return o; }
  T.world = world;
  const _l = [0, 0, 0], _ln = [0, 0, 0], _la = [0, 0, 0];

  function Hand() { return { k: 0, on: false, x: 0, y: 0.9, z: 0.3, nx: 0, ny: 1, nz: 0, ax: 0, ay: 0, az: 1, tx: 0, ty: 0, tz: 0, tn: [0, 1, 0], ta: [0, 0, 1], pose: "grip" }; }
  function Leg() { return { k: 0, on: false, x: 0, z: 0, low: 0, tx: 0, tz: 0, tl: 0 }; }
  function body(ch, g) {
    const M = {
      ch, g, x: 0, y: 0, z: 0, yaw: 0, speed: 0, kneel: 0, squat: 0, lean: 0, twist: 0, tuck: 0, nod: 0, turn: 0, vis: true,
      _kn: 0, _sq: 0, _lean: 0, _twist: 0, _tuck: 0, _nod: 0, _turn: 0, _px: null, _pz: 0, _side: 0, _stoop: 0, _sunk: false,
      hands: [Hand(), Hand()], legs: [Leg(), Leg()], act: "", hatOn: true,
      leg(side, x, z, low) { const g = M.legs[side === "r" ? 1 : 0]; g.on = true; g.tx = x; g.tz = z; g.tl = low; },
      hat(on) { if (on === M.hatOn) return; M.hatOn = on; if (CBZ.headwear) CBZ.headwear.setHidden(ch, "off", !on); },
      /* side "l" or "r"; p world point {x,y,z} or his own frame when own is set */
      reach(side, px, py, pz, nx, ny, nz, ax, ay, az, pose, own) {
        const h = M.hands[side === "r" ? 1 : 0]; h.on = true; h.pose = pose || "grip";
        if (own) { h.tx = px; h.ty = py; h.tz = pz; h.tn[0] = nx; h.tn[1] = ny; h.tn[2] = nz; h.ta[0] = ax; h.ta[1] = ay; h.ta[2] = az; }
        else { local(M, px, py, pz, _l); h.tx = _l[0]; h.ty = _l[1]; h.tz = _l[2]; localDir(M, nx, ny, nz, h.tn); localDir(M, ax, ay, az, h.ta); }
      },
      put(x, y, z, yaw) { M.x = x; M.y = y; M.z = z; M.yaw = yaw; M._px = x; M._pz = z; M.speed = 0; },
      settle(dt) {
        M._kn = ease(M._kn, M.kneel, 9, dt); if (M._kn < 0.02 && M.kneel === 0) M._kn = 0; if (M._kn > 0.985 && M.kneel === 1) M._kn = 1;
        M._sq = ease(M._sq, M.squat, 10, dt);
        M._lean = ease(M._lean, M.lean, 9, dt); M._twist = ease(M._twist, M.twist, 8, dt); M._tuck = ease(M._tuck, M.tuck, 16, dt); M._nod = ease(M._nod, M.nod, 7, dt); M._turn = ease(M._turn, M.turn, 6, dt);
        for (const h of M.hands) {
          const r = Math.min(1, (h.k < 0.05 ? 60 : 20) * dt);                            // (a hand that was free goes from where it is told, it does not fly in from its last job)
          h.k = clamp(h.k + (h.on ? 1 : -1) * dt * 7, 0, 1);
          if (h.on) {
            h.x += (h.tx - h.x) * r; h.y += (h.ty - h.y) * r; h.z += (h.tz - h.z) * r;
            h.nx += (h.tn[0] - h.nx) * r; h.ny += (h.tn[1] - h.ny) * r; h.nz += (h.tn[2] - h.nz) * r;
            h.ax += (h.ta[0] - h.ax) * r; h.ay += (h.ta[1] - h.ay) * r; h.az += (h.ta[2] - h.az) * r;
          }
          h.on = false;
        }
        for (const q of M.legs) {
          const r = Math.min(1, 16 * dt); q.k = clamp(q.k + (q.on ? 1 : -1) * dt * 8, 0, 1);
          if (q.on) { q.x += (q.tx - q.x) * r; q.z += (q.tz - q.z) * r; q.low += (q.tl - q.low) * r; } else if (q.k === 0) { q.x = q.z = q.low = 0; }
          q.on = false;
        }
      },
      pose(dt, speed) {
        if (M._sunk && ch.model) { ch.model.position.y = ch.model.userData._raceY || 0; ch.model.position.z = 0; M._sunk = false; }
        ch.kneelB = M._kn; if (M._kn === 0 && ch.postureSink != null) ch.postureSink = null;
        ch.pose = JOB; ch._rw = M;
        if (M.sz != null) ch.stanceZ = M.sz - (M.squat > 0.3 && !M.kneel && !M.still ? 0.13 : 0);          // nobody gets down on his heels with his feet together: he sets them apart first
        CBZ.animChar(ch, M._tuck > 0.25 ? 0 : speed, dt);
        const P = ch.parts, u = M._tuck;
        if (u > 0.02) for (const s of ["ll", "rl"]) {                                    // off the ground: the knees come up, one ahead of the other
          const leg = P[s], low = leg.userData.low, lead = s === "ll" ? 1 : 0.62; leg.rotation.x = leg.rotation.x * (1 - u) - 1.35 * lead * u; if (low) low.rotation.x = low.rotation.x * (1 - u) + 1.5 * lead * u;
        }
        if (ch.neck) { ch.neck.rotation.x = -(M._lean + M._stoop) * 0.62 + M._nod; ch.neck.rotation.y = clamp(M._turn - M._twist, -1.25, 1.25); }
      },
      step(dt) {
        if (!(dt > 0)) return;
        track(M, dt); if (M.still) M.speed = 0; g.position.set(M.x, M.y, M.z); g.rotation.y = M.yaw; M.settle(dt);
        g.visible = M.vis; if (!M.vis) return;
        g.updateMatrixWorld(true);
        M.pose(dt, M.speed);
      },
    };
    return M;
  }

  /* somebody. o: { role, uniform:{legs,torso,arms,cap,capKind,shoes}, variant, build, parent } */
  T.man = function (o) {
    if (!T.ready) return null;
    const g = CBZ.stage.cast(o.role || "worker", { uniform: o.uniform, variant: o.variant || 0, build: o.build, beard: o.beard });
    if (!g) return null;
    const ch = g.userData.charRig; if (ch.model) ch.model.userData._raceY = ch.model.position.y;
    const M = body(ch, g); M.sz = ch.stanceZ || 0; (o.parent || H.scene).add(g); men.push(M);
    M.away = () => { const i = men.indexOf(M); if (i >= 0) men.splice(i, 1); ch.stanceZ = M.sz; CBZ.stage.drop(g); };
    return M;
  };
  T.men = men;
  T.hip = (M) => { const g = CBZ.gait && CBZ.gait.geo && M.ch ? CBZ.gait.geo(M.ch) : null; return g ? g.Lw : 0.9; };          // how high his hips are when he stands
  /* somebody with no body of his own: the same words mean the same to him, and
     the GPU crowd draws him (T.crowd below) with the clip nearest to it */
  T.stand = function () {
    const M = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, kneel: 0, squat: 0, lean: 0, twist: 0, tuck: 0, nod: 0, turn: 0, vis: true, act: "", hatOn: true, ph: 0, _px: null, _pz: 0, vx: 0, vz: 0,
      reach() {}, leg() {}, hat(on) { M.hatOn = on; }, put(x, y, z, yaw) { M.x = x; M.y = y; M.z = z; M.yaw = yaw; M._px = x; M._pz = z; M.speed = 0; }, away() {},
      step(dt) { track(M, dt); } };
    return M;
  };
  /* the same man in both: driven as data, and wearing whichever body is lent to
     him (take) while anybody is near enough to see that it is one */
  T.actor = function () {
    const A = T.stand(), F = ["x", "y", "z", "yaw", "kneel", "squat", "lean", "twist", "tuck", "nod", "turn", "vis", "still"]; A.rig = null;
    A.reach = function () { if (A.rig) A.rig.reach.apply(null, arguments); };
    A.leg = function (a, b, c, d) { if (A.rig) A.rig.leg(a, b, c, d); };
    A.hat = function (on) { A.hatOn = on; if (A.rig) A.rig.hat(on); };
    A.take = function (r) { A.rig = r; r.owner = A; r.put(A.x, A.y, A.z, A.yaw); r.hat(A.hatOn); };
    A.free = function () { const r = A.rig; if (r) { r.vis = false; r.g.visible = false; r.owner = null; A.rig = null; } };
    A.step = function (dt) { track(A, dt); const r = A.rig; if (r) { for (const k of F) r[k] = A[k]; r.step(dt); } };
    return A;
  };
  function track(M, dt) {                                                               // how fast he goes, for the feet
    if (!(dt > 0)) return; if (M._px == null) { M._px = M.x; M._pz = M.z; }
    M.vx = (M.x - M._px) / dt; M.vz = (M.z - M._pz) / dt; const v = Math.hypot(M.vx, M.vz); M._px = M.x; M._pz = M.z; if (v > 12) { M.vx = M.vz = 0; }
    M.speed = ease(M.speed, v > 12 ? 0 : v, 14, dt); if (M.speed < 0.05) M.speed = 0; M.ph = (M.ph || 0) + M.speed * dt * 0.42;
  }
  /* a GPU layer for a few dozen of them: begin(), add(M, look, gear, clip), end(camera) */
  T.crowd = function (name, cap) {
    const G = CBZ.crowdGPU; if (!G) return null; const L = G.layer({ name, cap, parent: H.scene, maxDraw: 160 }); if (!L) return null; const C = {};
    const get = (id) => C[id] || (C[id] = G.clip(id) || G.clip("idle"));
    return {
      begin() { L.begin(); }, end(cam) { L.commit(cam); },
      add(M, look, gear, id, seed, scale) {
        const gait = M.speed > 0.4, c = get(gait ? (M.speed > 2.5 ? "run" : "walk") : id), rate = gait ? M.speed * c.radPerM / 6.2832 : 1 / Math.max(0.2, c.period);
        L.add(M.x, M.y, M.z, M.yaw, look, c.index, gait ? (M.ph || 0) - rate * G.now() : seed || 0, rate, scale || 1, gait ? M.vx || 0 : 0, gait ? M.vz || 0 : 0, gear);
      },
    };
  };

  // ---- a man on his way somewhere -------------------------------------------------------------
  /* go(M, x, z, dt, o): walk or run him toward (x, z) and turn him into it.
     o.v top speed, o.by seconds he has to get there in (he hurries to make it),
     o.face the way he looks once he is there. True when he is. */
  T.go = function (M, x, z, dt, o) {
    const dx = x - M.x, dz = z - M.z, d = Math.hypot(dx, dz), W = M._go || (M._go = { v: 0 });
    let v = o && o.by != null ? clamp(d / Math.max(0.12, o.by), 1.1, (o && o.v) || 6.6) : (o && o.v) || 1.5;
    v = Math.min(v, Math.sqrt(2 * 9 * Math.max(0, d)) + 0.05);
    W.v += clamp(v - W.v, -16 * dt, 13 * dt);
    const st = Math.min(d, W.v * dt), there = d < 0.06;
    if (d > 1e-4) { M.x += dx / d * st; M.z += dz / d * st; }
    const face = d > 0.45 || o == null || o.face == null ? (d > 0.12 ? Math.atan2(dx, dz) : M.yaw) : o.face;
    const dy = angle(face - M.yaw), rate = 4 + W.v * 2.2; M.yaw += clamp(dy, -rate * dt * 2, rate * dt * 2) * (Math.abs(dy) < 0.02 ? 0 : 1);
    if (there) W.v = 0;
    return there && (o == null || o.face == null || Math.abs(angle(o.face - M.yaw)) < 0.25);
  };

  /* the way round what is in between. blocks: [{x, z, yaw, hw, hl}], a car or a
     truck each. Sets out.x, out.z to where he should head for now. */
  T.way = function (M, x, z, blocks, out) {
    out.x = x; out.z = z;
    for (const b of blocks) {
      if (!b) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.hw + 0.34, hl = b.hl + 0.34;
      const ax = c * (M.x - b.x) - s * (M.z - b.z), az = s * (M.x - b.x) + c * (M.z - b.z), bx = c * (out.x - b.x) - s * (out.z - b.z), bz = s * (out.x - b.x) + c * (out.z - b.z);
      if (Math.abs(bx) < hw && Math.abs(bz) < hl) continue;                              // (he is wanted at it: he may go to it)
      if (!cuts(ax, az, bx, bz, hw - 0.05, hl - 0.05)) continue;
      let best = 1e9, qx = 0, qz = 0;
      for (const i of [1, -1]) for (const j of [1, -1]) {
        const px = i * (hw + 0.12), pz = j * (hl + 0.12); if (cuts(ax, az, px, pz, hw - 0.05, hl - 0.05)) continue;
        const d = Math.hypot(px - ax, pz - az); if (d < 0.3) continue; const e = Math.hypot(bx - px, bz - pz) + (cuts(px, pz, bx, bz, hw - 0.05, hl - 0.05) ? 3 : 0);
        if (d + e < best) { best = d + e; qx = px; qz = pz; }
      }
      if (best < 1e9) { out.x = b.x + c * qx + s * qz; out.z = b.z - s * qx + c * qz; }
    }
    return out;
  };
  function cuts(x0, z0, x1, z1, hw, hl) {                                                // does the straight line go through the box
    let a = 0, b = 1; for (const [p, d, h] of [[x0, x1 - x0, hw], [z0, z1 - z0, hl]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(p) > h) return false; continue; } let t0 = (-h - p) / d, t1 = (h - p) / d; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; } a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return false; }
    return b > a;
  }
  /* a helmet to hold: the one off his head (the same shell), its middle at the origin */
  T.helmet = function (M, hex, accent) {
    const g = new THREE.Group(); let h = null;
    if (CBZ.headwear && CBZ.headwear.build) h = CBZ.headwear.build("race", { color: hex, accent, lod: 0 });
    if (h) { let k = 1; if (M && M.ch && M.ch.head) { const v = new THREE.Vector3(); M.g.updateMatrixWorld(true); M.ch.head.getWorldScale(v); k = v.y || 1; } h.scale.multiplyScalar(k); h.position.y = -0.29 * k; g.add(h); }
    else g.add(new THREE.Mesh(P.helmet(hex), T.propMat()));
    g.visible = false; H.scene.add(g); return g;
  };
  T.keys = function (K, t, o) {                                                          // K: [[t, {a:..,b:..}], ...], eased between
    let i = 0; while (i < K.length - 1 && t >= K[i + 1][0]) i++; const a = K[i], b = K[Math.min(i + 1, K.length - 1)], u = b === a ? 0 : clamp((t - a[0]) / (b[0] - a[0]), 0, 1), w = u * u * (3 - 2 * u);
    for (const k in a[1]) o[k] = a[1][k] + (b[1][k] - a[1][k]) * w; return o;
  };

  // ---- what the many do: clips for the GPU crowd, posed by the same functions ------------------------
  /* pose(M, t): t 0..1 through it. The rig stands at the origin, facing +z. */
  const CLIPS = {
    // in the stands
    racePoint(M, t) { const w = Math.sin(t * 6.283); M.lean = 0.1; M.reach("r", -0.12, 1.32 + w * 0.02, 0.62, 0, 1, 0, 0.05, -0.12, 1, "point", true); M.reach("l", 0.2, 1.02, 0.2, 0, 0, 1, -0.8, 0.5, 0, "plant", true); M.nod = 0.05; M.turn = w * 0.12; },
    raceHands(M, t) { const w = Math.sin(t * 6.283); M.lean = -0.04 + w * 0.03; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.115, 1.74, -0.01, s * 0.55, 0.8, 0, -s * 0.6, 0.35, -0.6, "plant", true); M.turn = w * 0.2; M.nod = 0.08; },
    // behind the wall and over it
    pitReady(M, t) { const w = Math.sin(t * 6.283); M.squat = 0.42 + w * 0.02; M.lean = 0.62 + w * 0.02; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.17, 0.62, 0.32, s * 0.25, 0.9, 0.3, -s * 0.2, -0.45, 0.8, "plant", true); M.nod = -0.1; M.turn = 0.25 * Math.sin(t * 6.283 + 1); },
    pitGun(M, t) { const w = Math.sin(t * 6.283 * 3) * 0.006; M.kneel = 1; M.lean = 0.5; M.reach("r", -0.05, 0.4 + w, 0.44, -0.9, 0.2, 0, 0, -0.35, 1, "grip", true); M.reach("l", 0.06, 0.5 + w, 0.6, 0.4, 0.9, 0, -0.75, -0.1, 0.65, "grip", true); M.nod = 0.1; },
    pitHang(M, t) { const w = Math.sin(t * 6.283) * 0.02; M.squat = 0.86; M.lean = 0.62; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.36, 0.4 + w, 0.5, s, 0.1, 0, 0, -0.1, 1, "plant", true); },
    pitJack(M, t) { const u = 0.5 - 0.5 * Math.cos(t * 6.283); M.squat = 0.2 + 0.3 * u; M.lean = 0.25 + 0.6 * u; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.07, 1.1 - 0.5 * u, 0.62 - 0.22 * u, 0, 0.8, -0.5, -s, 0, 0, "grip", true); },
    pitPour(M, t) { const w = Math.sin(t * 6.283) * 0.015; M.squat = 0.18; M.lean = 0.16; M.twist = 0.15; M.reach("r", -0.3, 1.5 + w, 0.18, -0.2, 0.75, -0.5, 0, 0.3, 0.9, "plant", true); M.reach("l", 0.02, 1.12 + w, 0.48, 0, -0.9, 0.3, -0.9, 0, 0.3, "plant", true); M.nod = 0.1; },
    pitCarry(M, t) { const w = Math.sin(t * 6.283) * 0.02; M.lean = -0.06; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.35, 0.92 + w, 0.4, s, 0, 0, 0, -0.2, 1, "plant", true); },
    pitSign(M, t) { const w = Math.sin(t * 6.283) * 0.03; M.lean = 0.12; M.reach("r", -0.16, 1.02 + w, 0.36, 0, 0.9, -0.3, 0.9, 0, 0.3, "grip", true); M.reach("l", 0.16, 1.22 + w, 0.56, 0, -0.9, 0.2, -0.9, 0, 0.3, "grip", true); },
    // the crew when their man has won it
    raceJump(M, t) { const u = Math.abs(Math.sin(t * 3.1416)); M.squat = 0.35 * (1 - u); M.lean = -0.1; M.g.position.y = 0.34 * u * u; for (const s of [1, -1]) M.reach(s > 0 ? "l" : "r", s * 0.3, 1.95, 0.08, s * 0.3, 0, -0.9, 0, 1, 0, "fist", true); },
  };
  const PERIOD = { racePoint: [2.6, 6], raceHands: [3.4, 6], pitReady: [2.2, 6], pitGun: [0.5, 6], pitHang: [1.2, 5], pitJack: [1.1, 8], pitPour: [1.6, 5], pitCarry: [1, 4], pitSign: [1.4, 6], raceJump: [0.8, 10] };
  function clips() {
    const G = CBZ.crowdGPU; if (!G || !G.addClip) return;
    for (const id in CLIPS) {
      const M0 = new WeakMap();
      G.addClip({ id, n: PERIOD[id][1], period: PERIOD[id][0], pose(ch, t) {
        let M = M0.get(ch);
        if (!M) {
          if (ch.model && ch.model.userData._raceY == null) ch.model.userData._raceY = ch.model.position.y;
          M = body(ch, ch.group); M0.set(ch, M);
        }
        if (t <= 0) {                                                                    // whatever the clip before left him in
          ch.kneelB = 0; ch.postureSink = null; ch._rw = null; ch.pose = null; if (ch.model) { ch.model.position.y = ch.model.userData._raceY || 0; ch.model.position.z = 0; } if (ch.neck) ch.neck.rotation.set(0, 0, 0);
          for (let i = 0; i < 40; i++) CBZ.animChar(ch, 0, 1 / 60);
        }
        M.kneel = M.squat = M.lean = M.twist = M.tuck = M.nod = M.turn = 0; ch.group.position.set(0, 0, 0);
        CLIPS[id](M, t);
        for (const h of M.hands) h.k = h.on ? 1 : 0;
        M.settle(10); ch.group.updateMatrixWorld(true);
        for (let i = 0; i < 2; i++) M.pose(1, 0);
      } });
    }
  }

  // ---- what they hold -------------------------------------------------------------------------------
  /* one Lambert material with vertex colours for all of it, one geometry each */
  const P = T.prop = {};
  let mat = null; const made = {};
  T.propMat = () => mat || (mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  function cyl(me, a, b, r0, r1, col, n) {                                               // a capped tube from a to b
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    const q = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]], ul = Math.hypot(u[0], u[1], u[2]); u[0] /= ul; u[1] /= ul; u[2] /= ul;
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; n = n || 10;
    const at = (c, r, k) => { const t = k / n * 6.2832, x = Math.cos(t) * r, y = Math.sin(t) * r; return [c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y]; };
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n * 6.2832, f = [u[0] * Math.cos(t) + v[0] * Math.sin(t), u[1] * Math.cos(t) + v[1] * Math.sin(t), u[2] * Math.cos(t) + v[2] * Math.sin(t)];
      me.quad(at(a, r0, k), at(a, r0, k + 1), at(b, r1, k + 1), at(b, r1, k), col, f);
      if (r0 > 0.004) me.tri(a, at(a, r0, k), at(a, r0, k + 1), col, [-d[0], -d[1], -d[2]]);
      if (r1 > 0.004) me.tri(b, at(b, r1, k), at(b, r1, k + 1), col, d);
    }
  }
  T.cyl = cyl;
  T.mesher = () => new R.track.kit.Mesher();
  function geo(name, fn) { return made[name] || (made[name] = (() => { const me = T.mesher(); fn(me, R.track.kit.rgb); return me.geometry(THREE); })()); }
  T.geo = geo;
  // the tire and rim, outer face +x, the axle through the origin (for a crew's wheels: the car's own are race_car's)
  P.wheel = () => geo("wheel", (me, c) => {
    const rub = c(0x1c1c1e), rim = c(0x33363c), yel = c(0xd8b52a);
    cyl(me, [-0.15, 0, 0], [-0.13, 0, 0], 0.31, 0.35, rub, 18); cyl(me, [-0.13, 0, 0], [0.13, 0, 0], 0.35, 0.35, rub, 18); cyl(me, [0.13, 0, 0], [0.15, 0, 0], 0.35, 0.31, rub, 18);
    cyl(me, [0.146, 0, 0], [0.153, 0, 0], 0.29, 0.29, yel, 18); cyl(me, [0.148, 0, 0], [0.156, 0, 0], 0.265, 0.262, rub, 18);
    cyl(me, [0.15, 0, 0], [0.159, 0, 0], 0.235, 0.235, rim, 16); cyl(me, [0.15, 0, 0], [0.175, 0, 0], 0.05, 0.036, c(0xb9bec6), 8);
    for (let k = 0; k < 5; k++) { const t = k / 5 * 6.2832; me.boxv([0.163, Math.sin(t) * 0.13, Math.cos(t) * 0.13], [0.008, 0, 0], [0, Math.cos(t) * 0.026, -Math.sin(t) * 0.026], [0, Math.sin(t) * 0.09, Math.cos(t) * 0.09], c(0x5a5f68)); }
  });
  // the air gun: socket at the origin pointing +z, body behind it, grip under it, the hose out of the grip
  P.gun = () => geo("gun", (me, c) => {
    cyl(me, [0, 0, -0.10], [0, 0, 0], 0.024, 0.03, c(0xb9bec6), 8); cyl(me, [0, 0, -0.30], [0, 0, -0.10], 0.055, 0.045, c(0xc22a22), 10); cyl(me, [0, 0, -0.35], [0, 0, -0.30], 0.04, 0.055, c(0x23252a), 10);
    me.boxv([0, -0.115, -0.24], [0.018, 0, 0], [0, 0.085, 0.012], [0, -0.004, 0.026], c(0x23252a)); me.boxv([0, 0.07, -0.2], [0.012, 0, 0], [0, 0.012, 0], [0, 0, 0.07], c(0x23252a));
    cyl(me, [0, -0.2, -0.25], [0, -0.24, -0.26], 0.012, 0.012, c(0xe0b01a), 6);
  });
  P.gunGrip = [0, -0.11, -0.24]; P.gunTop = [0, 0.085, -0.2];
  // the jack: the saddle over the origin, the long body out along +z, on two pairs of little wheels. The handle is its own piece
  P.jack = () => geo("jack", (me, c) => {
    const al = c(0xc9ced6), dk = c(0x2a2c31);
    for (const s of [1, -1]) me.boxv([s * 0.11, 0.095, 0.26], [0.012, 0, 0], [0, 0.045, 0], [0, 0, 0.36], al);
    me.boxv([0, 0.1, 0.52], [0.11, 0, 0], [0, 0.045, 0], [0, 0, 0.09], c(0xc22a22)); me.boxv([0, 0.13, 0.14], [0.05, 0, 0], [0, 0.02, 0.012], [0, -0.03, 0.2], al); cyl(me, [0, 0.15, 0], [0, 0.175, 0], 0.055, 0.06, dk, 10);
    for (const z of [0.0, 0.56]) for (const s of [1, -1]) cyl(me, [s * 0.125, 0.045, z], [s * 0.155, 0.045, z], 0.045, 0.045, dk, 10);
  });
  P.jackBar = () => geo("jackBar", (me, c) => { cyl(me, [0, 0, 0], [0, 0, 1.08], 0.018, 0.018, c(0xc9ced6), 8); cyl(me, [-0.2, 0, 1.08], [0.2, 0, 1.08], 0.017, 0.017, c(0x2a2c31), 8); });
  // the fuel can: the spout at the origin pointing -y, the can above it
  P.can = () => geo("can", (me, c) => {
    const red = c(0xd8352a); cyl(me, [0, 0, 0], [0, 0.16, 0], 0.03, 0.045, c(0xb9bec6), 8); cyl(me, [0, 0.16, 0], [0, 0.26, 0], 0.06, 0.15, red, 12); cyl(me, [0, 0.26, 0], [0, 0.78, 0], 0.15, 0.15, red, 12); cyl(me, [0, 0.78, 0], [0, 0.82, 0], 0.15, 0.09, red, 12);
    cyl(me, [0, 0.48, 0], [0, 0.56, 0], 0.152, 0.152, c(0xf2f2ee), 12); me.boxv([0, 0.6, -0.185], [0.015, 0, 0], [0, 0.11, 0], [0, 0, 0.012], c(0x2a2c31)); for (const y of [0.5, 0.7]) me.boxv([0, y, -0.165], [0.015, 0, 0], [0, 0.012, 0], [0, 0, 0.03], c(0x2a2c31));
    me.boxv([0, 0.83, 0], [0.09, 0, 0], [0, 0.012, 0], [0, 0, 0.014], c(0x2a2c31));
  });
  P.pole = () => geo("pole", (me, c) => { cyl(me, [0, 0, -0.4], [0, 0, 3.7], 0.017, 0.014, c(0xd9dde2), 6); });
  P.broom = () => geo("broom", (me, c) => { cyl(me, [0, 0, 0], [0, 1.35, 0], 0.014, 0.014, c(0xb98c4a), 6); me.box(0, -0.08, 0, 0.5, 0.09, 0.06, 0, c(0x2c2f34)); });
  P.bottle = () => geo("bottle", (me, c) => { cyl(me, [0, 0, 0], [0, 0.17, 0], 0.034, 0.034, c(0xe8f2f8), 8); cyl(me, [0, 0.17, 0], [0, 0.21, 0], 0.03, 0.013, c(0xe8f2f8), 8); cyl(me, [0, 0.21, 0], [0, 0.235, 0], 0.016, 0.016, c(0x2f6fd2), 8); });
  // what he wore on his head, off it: a shell, a visor (for the hand that throws it)
  P.helmet = (hex) => geo("helmet" + hex, (me, c) => {
    const N = 12, Rn = 7, col = c(hex), vis = c(0x0c0e12);
    const at = (i, j) => { const a = i / N * 6.2832, b = j / Rn * 2.3 - 0.02, r = Math.sin(b) * 0.145; return [Math.sin(a) * r * 0.94, Math.cos(b) * 0.155, Math.cos(a) * r * 1.08]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < Rn; j++) { const p = at(i + 0.5, j + 0.5); me.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), (i < 2 || i > N - 3) && j >= 3 && j < 5 ? vis : col, p); }
  });
  // the cup: a stem on a wooden foot, a bowl, two ears
  P.trophy = () => geo("trophy", (me, c) => {
    const g = c(0xe6bf4a), w = c(0x3a2416); me.box(0, 0, 0, 0.26, 0.07, 0.26, 0, w); me.box(0, 0.07, 0, 0.2, 0.05, 0.2, 0, w);
    cyl(me, [0, 0.12, 0], [0, 0.2, 0], 0.07, 0.025, g, 12); cyl(me, [0, 0.2, 0], [0, 0.32, 0], 0.025, 0.035, g, 12); cyl(me, [0, 0.32, 0], [0, 0.42, 0], 0.035, 0.12, g, 16); cyl(me, [0, 0.42, 0], [0, 0.66, 0], 0.12, 0.155, g, 16); cyl(me, [0, 0.66, 0], [0, 0.68, 0], 0.165, 0.165, g, 16);
    for (const s of [1, -1]) for (let k = 0; k < 6; k++) { const p = (t) => [s * (0.13 + Math.sin(t) * 0.1), 0.44 + (1 - Math.cos(t)) * 0.1, 0], a = k / 6 * 3.1416, b = (k + 1) / 6 * 3.1416; cyl(me, p(a), p(b), 0.011, 0.011, g, 5); }
  });
  /* a flat board or flag with something painted on it */
  T.sign = function (w, h, px, py, draw, both) {
    const cv = document.createElement("canvas"); cv.width = px; cv.height = py; draw(cv.getContext("2d"), px, py);
    const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tx, side: both === false ? THREE.FrontSide : THREE.DoubleSide })); m.userData.redraw = (fn) => { fn(cv.getContext("2d"), px, py); tx.needsUpdate = true; };
    return m;
  };
  /* POOL: n of one prop as one draw. set(i, x, y, z, fx, fy, fz, ux, uy, uz)
     puts its +z along f and its +y along u; hide(i) puts it away. */
  T.pool = function (g, n, material, parent) {
    const im = new THREE.InstancedMesh(g, material || T.propMat(), n); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const E = im.instanceMatrix.array; E.fill(0); (parent || H.scene).add(im); let dirty = true;
    return {
      mesh: im,
      set(i, x, y, z, fx, fy, fz, ux, uy, uz, len) {                                      // (len: that many times as long along f)
        let l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
        let rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx; l = Math.hypot(rx, ry, rz);
        if (l < 1e-5) { rx = Math.abs(fy) > 0.9 ? 1 : fz; ry = 0; rz = Math.abs(fy) > 0.9 ? 0 : -fx; l = Math.hypot(rx, ry, rz) || 1; }
        rx /= l; ry /= l; rz /= l;
        const o = i * 16; E[o] = rx; E[o + 1] = ry; E[o + 2] = rz; E[o + 3] = 0;
        E[o + 4] = fy * rz - fz * ry; E[o + 5] = fz * rx - fx * rz; E[o + 6] = fx * ry - fy * rx; E[o + 7] = 0;
        if (len > 0) { fx *= len; fy *= len; fz *= len; }
        E[o + 8] = fx; E[o + 9] = fy; E[o + 10] = fz; E[o + 11] = 0; E[o + 12] = x; E[o + 13] = y; E[o + 14] = z; E[o + 15] = 1; dirty = true;
      },
      hide(i) { if (E[i * 16 + 15] === 0) return; for (let k = 0; k < 16; k++) E[i * 16 + k] = 0; dirty = true; },
      flush() { if (dirty) { im.instanceMatrix.needsUpdate = true; dirty = false; } },
      color(i, hex) { im.setColorAt(i, new THREE.Color(hex)); if (im.instanceColor) im.instanceColor.needsUpdate = true; },
    };
  };
})();

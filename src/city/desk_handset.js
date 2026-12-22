/* ============================================================
   city/desk_handset.js: A RECEIVER IN A HAND.

   Seen in the page 2026-12-22 (the owner has asked for this of every take in
   the game): the President was on a call and the receiver hung in the air
   beside his face, both hands at his sides. It was put at a fixed point near
   his head and nobody told his arm.

   Now the hand does it. He leans over (or takes the step), his hand closes
   round the receiver in its cradle, it comes up WITH the hand to his ear, the
   mouthpiece at his mouth, and stays there however he turns; and it goes back
   into the cradle the same way. The ear is the rig's own ear (the neck's
   frame), so he may sit, stand, or be a woman or a taller man.

   The hand is systems/verbs_pickup.js's TOUCH, the one held contact of the
   game ("handle": closed round a bar), refreshed every frame from the lift to
   the cradle; this file only says where the receiver is and leans the body.
   First person has no body: there the touch draws the hand while it takes it
   off and puts it back, and at the ear there is nothing to see.

     CBZ.deskHandset.canReach(home, free) -> true if he can take it from here
     CBZ.deskHandset.take(hs, home, root, o) -> true, or false (out of reach)
        hs    the receiver (Object3D): its own x runs along the grip, the ear
              end +x, the mouth end -x, the cups face -y
        home  { parent, x, y, z, rx, ry } where it lies
        root  what it hangs under while it is off
        o     { free(x, z) may he stand there, onEar(), onHome() }
     CBZ.deskHandset.back()     put it back; onHome when it lies there
     CBZ.deskHandset.drop()     at once, without the hand (he is dead, or gone)
     CBZ.deskHandset.phase()    null | "reach" | "up" | "ear" | "down"
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.deskHandset) return;
  const V3 = THREE.Vector3;
  const REACH = 0.34, UP = 0.62, DOWN = 0.6, KEY = "desk-handset";
  const STEP_MAX = 0.8, LEAN_MAX = 0.95, TWIST = 0.45, SLIDE = 0.10, STAND_OFF = 0.62;
  const clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  const smooth = function (v) { v = clamp01(v); return v * v * (3 - 2 * v); };
  function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }
  let H = null;

  function rig() { return CBZ.playerChar || null; }
  function sitting() { const P = CBZ.player, ch = rig(); return !!((P && P._propSeat) || (ch && ch.sitting)); }
  function firstPerson() { return !!(CBZ.fpsActive && CBZ.fpsActive()); }

  // ---- where it lies, and where it goes on this head --------------------------
  const _hq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _e = new THREE.Euler();
  function cradle(home, p, q) {
    home.parent.updateWorldMatrix(true, false);
    p.set(home.x, home.y, home.z).applyMatrix4(home.parent.matrixWorld);
    home.parent.getWorldQuaternion(_pq);
    q.copy(_pq).multiply(_hq.setFromEuler(_e.set(home.rx || 0, home.ry || 0, 0)));
  }
  const _c = new V3(), _j = new V3(), _r = new V3(), _u = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _m = new THREE.Matrix4();
  // the ear cup on the right ear, the grip along the cheek, the mouth cup in
  // front of the mouth: all of it in the neck's own frame
  function atEar(ch, p, q) {
    const n = ch.neck, hs = (ch.profile && ch.profile.headSize) || 0.6;
    ch.group.updateMatrixWorld(true);
    n.getWorldQuaternion(_pq);
    _r.set(-1, 0, 0).applyQuaternion(_pq);                          // his right (local +X is the body's left)
    const k = n.getWorldScale(_u).x;
    _c.set(-hs * 0.46, hs * 0.47, -hs * 0.03).applyMatrix4(n.matrixWorld);      // the ear
    _j.set(-hs * 0.20, hs * 0.15, hs * 0.60).applyMatrix4(n.matrixWorld);       // a finger's width off the lips
    _x.copy(_c).sub(_j).normalize();                                // from the mouth to the ear
    _y.copy(_r).addScaledVector(_x, -_r.dot(_x)).normalize();       // the back of the grip, away from the cheek
    _z.crossVectors(_x, _y);
    q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    // the cup's face (local 0.082, -0.0215) on the ear, a hair of air between
    p.copy(_c).addScaledVector(_x, -0.082).addScaledVector(_y, 0.0215 + 0.006 * k);
  }

  // ---- can the arm get there --------------------------------------------------
  const _s = new V3(), _p = new V3(), _q = new THREE.Quaternion();
  function shoulder(ch, out) { ch.group.updateMatrixWorld(true); return ch.parts.ra.getWorldPosition(out); }
  /* The step he needs so that his hand lands with the back bent no more than a
     man bends over his desk; null when that is more than a step. */
  function plan(home, free) {
    const ch = rig(), P = CBZ.player;
    if (!ch || !ch.parts || !ch.neck || !P || !P.pos) return null;
    cradle(home, _p, _q);
    const pos = P.pos, dx = _p.x - pos.x, dz = _p.z - pos.z, d = Math.hypot(dx, dz);
    if (d > 2.4 || d < 0.05) return null;
    if (sitting()) return reachFrom(ch, pos.x, pos.z, ch.group.rotation.y) <= 1.0 ? { x: pos.x, z: pos.z, yaw: null, step: 0 } : null;
    const yaw = Math.atan2(dx, dz) + 0.24;                          // the phone ahead of the right shoulder
    let step = Math.max(0, d - STAND_OFF);
    if (step > STEP_MAX) step = STEP_MAX;
    // (a desk is in the way: as near as he can stand)
    while (step > 0 && free && !free(pos.x + dx / d * step, pos.z + dz / d * step)) step -= 0.06;
    step = Math.max(0, step);
    const x = pos.x + dx / d * step, z = pos.z + dz / d * step;
    return reachFrom(ch, x, z, yaw) <= 1.0 ? { x: x, z: z, yaw: yaw, step: step } : null;
  }
  // the share of his arm it takes from there, bent over and turned into it (1: at
  // full stretch). Asked of the rig itself, put there and back.
  function reachFrom(ch, x, z, yaw) {
    const A = CBZ.charArmTo; if (!A || !A.plantShare || !ch.body) return 9;
    const g = ch.group, b = ch.body, was = [g.position.x, g.position.z, g.rotation.y, b.rotation.x, b.rotation.y], slide = sitting() ? SLIDE : 0;
    b.position.z += slide;
    g.position.x = x; g.position.z = z; g.rotation.y = yaw; let best = 9;
    for (let l = 0; l <= LEAN_MAX + 1e-6; l += 0.15) { b.rotation.x = was[3] + l; b.rotation.y = was[4] + TWIST; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); g.updateMatrixWorld(true); best = Math.min(best, share(ch, _p, _q, 0)); }
    g.position.x = was[0]; g.position.z = was[1]; g.rotation.y = was[2]; b.rotation.x = was[3]; b.rotation.y = was[4]; b.position.z -= slide; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); g.updateMatrixWorld(true);
    return best;
  }
  /* HOW THE HAND LIES ON IT. In the cradle the fingers go over the bar; at the
     ear they slant up along it, held a little toward the mouth end. Searched on
     the rig (every slant and tilt, a man, a woman, a heavy man): so held the cup
     lands ON the ear and the elbow hangs in front, below the shoulder. Square
     across the bar the arm cannot fold that far (4 to 6 cm short), and the
     grips that did get there put the elbow up beside his head. */
  const SLANT0 = 1.05, SLANT1 = 0.26, TILT1 = -0.26, HOLD1 = -0.03;
  const _hn = new V3(), _hf = new V3(), _hp = new V3(), _hx = new V3(), _hz = new V3(), _htq = new THREE.Quaternion();
  function hold(p, q, up) {
    const k = smooth(up || 0), th = SLANT0 + (SLANT1 - SLANT0) * k;
    _hx.set(1, 0, 0).applyQuaternion(q); _htq.setFromAxisAngle(_hx, TILT1 * k);
    _hn.set(0, 1, 0).applyQuaternion(q).applyQuaternion(_htq); _hz.set(0, 0, 1).applyQuaternion(q).applyQuaternion(_htq);
    _hf.copy(_hx).multiplyScalar(Math.cos(th)).addScaledVector(_hz, Math.sin(th));
    _hp.copy(p).addScaledVector(_hx, HOLD1 * k);
  }
  function share(ch, p, q, up) { hold(p, q, up); return CBZ.charArmTo.plantShare(ch, _hp, "r", _hn, _hf, "grip"); }

  // ---- the receiver, set in the world while it is off --------------------------
  const _rq = new THREE.Quaternion();
  function put(hs, root, p, q) {
    root.updateWorldMatrix(true, false);
    hs.position.copy(root.worldToLocal(_u.copy(p)));
    root.getWorldQuaternion(_rq).invert();
    hs.quaternion.copy(_rq).multiply(q);
  }
  function home(h) {
    const hs = h.hs, o = h.home;
    if (hs.parent !== o.parent) { if (hs.parent) hs.parent.remove(hs); o.parent.add(hs); }
    hs.position.set(o.x, o.y, o.z); hs.rotation.set(o.rx || 0, o.ry || 0, 0);
  }

  // ---- the frame --------------------------------------------------------------
  const _a = new V3(), _b = new V3(), _g = new V3(), _w = new V3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qw = new THREE.Quaternion();
  const _spec = { kind: "handle", point: new V3(), normal: new V3(), along: new V3(), arm: "r", key: KEY, sustain: true, inCar: true };
  function grip(p, q, up) {
    if (!CBZ.verbs || !CBZ.verbs.touch) return null;
    hold(p, q, up); _spec.point.copy(_hp); _spec.normal.copy(_hn); _spec.along.copy(_hf);
    return CBZ.verbs.touch(CBZ.player, _spec);
  }
  /* Bent over by just what the arm still lacks. It lies ON the pose and is taken
     off again before the next one is made (rest, first thing in the frame): in
     a chair nobody else writes his back, and it added up until he was folded
     in two. */
  function rest() {
    if (!H || H.base == null) return;
    const ch = H.ch; H.base0 = H.base; H.base = null;
    if (ch && ch.body) { ch.body.rotation.x = H.base0; ch.body.rotation.y = H.baseY; ch.body.position.z -= H.slid; H.slid = 0; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
  }
  function bend(ch, x) {
    if (!H || !ch.body) return;
    if (H.base == null) { H.base = ch.body.rotation.x; H.baseY = ch.body.rotation.y; H.ch = ch; H.slid = 0; }
    ch.body.rotation.x = H.base + x;
    ch.body.rotation.y = H.baseY + TWIST * clamp01(x / 0.45);       // his shoulder comes round with it
    const sl = sitting() ? SLIDE * clamp01(x / 0.45) : 0;            // and in a chair he slides forward on it
    ch.body.position.z += sl - H.slid; H.slid = sl;
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    ch.group.updateMatrixWorld(true);
  }
  function lean(ch, p, q, w, up) {
    if (w <= 0 || !ch.body || !CBZ.charArmTo || !CBZ.charArmTo.plantShare) return;
    const at = function (x) { bend(ch, x * w); return share(ch, p, q, up); };
    if (at(0) <= 0.93) return;
    let lo = 0, hi = LEAN_MAX;
    if (at(hi) > 0.93) { h_lean(hi * w); return; }
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (at(m) > 0.93) lo = m; else hi = m; }
    at(hi); h_lean(hi * w);
  }
  function h_lean(x) { if (H) H.lean = x; }
  function tick(dt) {
    if (!H) return;
    const ch = rig(), P = CBZ.player, h = H;
    if (!ch || !ch.neck || !P || P.dead || !h.home.parent || !h.home.parent.parent) { drop(); return; }
    dt = Math.min(0.1, Math.max(0, dt || 0));
    h.t += dt; const was = h.lean; h.lean = 0;
    const fp = firstPerson();
    cradle(h.home, _a, _qa);
    // the step and the turn, while the hand goes out
    if (h.plan && h.t0 < 1) {
      h.t0 = Math.min(1, h.t0 + dt / (REACH * 0.9)); const u = smooth(h.t0);
      if (h.plan.step > 0.02) { P.pos.x = h.from.x + (h.plan.x - h.from.x) * u; P.pos.z = h.from.z + (h.plan.z - h.from.z) * u; if (ch.group.position !== P.pos) { ch.group.position.x = P.pos.x; ch.group.position.z = P.pos.z; } }
      if (h.plan.yaw != null && !fp) ch.group.rotation.y = h.yaw0 + angDiff(h.yaw0, h.plan.yaw) * u;
    }
    if (h.phase === "reach") {
      _b.copy(_a); _qw.copy(_qa);
      lean(ch, _b, _qw, smooth(h.t / REACH), 0);
      const C = grip(_b, _qw, 0);
      if (h.t < REACH + 0.06 || (C && C.w < 0.97 && h.t < REACH * 2.5)) return;
      // his hand is round it
      if (h.hs.parent !== h.root) { if (h.hs.parent) h.hs.parent.remove(h.hs); h.root.add(h.hs); }
      h.phase = "up"; h.t = 0;
      if (h.onLift) h.onLift();
    }
    if (h.phase === "up" || h.phase === "down") {
      const T = h.phase === "up" ? UP : DOWN, u0 = clamp01(h.t / T), u = h.phase === "up" ? smooth(u0) : 1 - smooth(u0);
      bend(ch, was);                                                // (his ear is where it was a frame ago)
      atEar(ch, _b, _qb);
      // out in front of the shoulder on its way, not through his chin
      shoulder(ch, _s); const yaw = ch.group.rotation.y;
      _g.set(_s.x + Math.sin(yaw) * 0.48 - Math.cos(yaw) * 0.12, (_a.y + _b.y) / 2 + 0.04, _s.z + Math.cos(yaw) * 0.48 + Math.sin(yaw) * 0.12);
      const k = 1 - u; _c.set(0, 0, 0).addScaledVector(_a, k * k).addScaledVector(_g, 2 * k * u).addScaledVector(_b, u * u);
      _p.copy(_c); _q.copy(_qa).slerp(_qb, smooth(u));
      lean(ch, _p, _q, 1, u);                                       // he straightens as far as his arm lets him
      // never further than his arm goes, never closer than it folds
      for (let i = 0; i < 4 && u > 0.03; i++) {
        const s = share(ch, _p, _q, u); shoulder(ch, _s);
        if (s > 0.955) _p.sub(_s).multiplyScalar(0.95 / s).add(_s);
        else if (s < 0.40 && u < 0.93) _p.sub(_s).multiplyScalar(Math.min(1.25, 0.41 / Math.max(0.2, s))).add(_s);
        else break;
      }
      h.up = u; h.held = true; put(h.hs, h.root, _p, _q); grip(_p, _q, u);
      if (u0 >= 1) {
        if (h.phase === "up") { h.phase = "ear"; h.t = 0; if (h.onEar) h.onEar(); }
        else { const f = h.onHome; home(h); rest(); H = null; if (f) f(); }
      }
      return;
    }
    if (h.phase === "ear") {
      atEar(ch, _p, _q);
      put(h.hs, h.root, _p, _q);
      h.up = 1; h.held = !fp; if (!fp) grip(_p, _q, 1);
    }
  }
  /* AND IT IS WHERE HIS HAND IS. The arm has just been solved (the touch, 91.6);
     what little it fell short by, the receiver gives way, not the hand. */
  function follow() {
    const h = H; if (!h || !h.held || h.phase === "reach" || firstPerson()) return;
    const ch = rig(), C = CBZ.verbs && CBZ.verbs.touchOf ? CBZ.verbs.touchOf(CBZ.player, KEY) : null, A = CBZ.charArmTo;
    if (!C || C.res == null || !(C.w > 0.9) || !A || !A.contactOf) return;
    const hand = ch.parts.ra.userData.cap, c = A.contactOf("grip"); if (!hand || !c) return;
    hand.updateWorldMatrix(true, false);
    _w.set(hand.userData.side < 0 ? -c[0] : c[0], c[1], c[2]).applyMatrix4(hand.matrixWorld).sub(_spec.point);
    if (_w.length() < 0.12) put(h.hs, h.root, _p.add(_w), _q);
  }
  function take(hs, homeAt, root, o) {
    o = o || {};
    if (H) drop();
    const p = plan(homeAt, o.free), P = CBZ.player, ch = rig();
    if (!p) return false;
    H = { hs: hs, home: homeAt, root: root, phase: "reach", t: 0, t0: 0, plan: p, from: { x: P.pos.x, z: P.pos.z }, yaw0: ch.group.rotation.y, onEar: o.onEar, onLift: o.onLift, onHome: o.onHome, free: o.free, lean: 0, slid: 0 };
    return true;
  }
  function back() {
    if (!H || H.phase === "down") return;
    const h = H, P = CBZ.player, ch = rig();
    if (h.phase === "reach") { drop(); return; }                    // it never left the cradle
    const p = plan(h.home, h.free);
    if (!p) { drop(); return; }                                     // he has been carried off
    h.phase = "down"; h.t = 0; h.t0 = 0; h.plan = p; h.from.x = P.pos.x; h.from.z = P.pos.z; h.yaw0 = ch.group.rotation.y;
  }
  function drop() { if (!H) return; rest(); const h = H, f = h.onHome; H = null; home(h); if (f) f(); }

  // after the body is animated and the verbs core (91), before the touch (91.6)
  if (CBZ.onUpdate) { CBZ.onUpdate(0.03, rest); CBZ.onUpdate(91.58, tick); CBZ.onUpdate(91.62, follow); }
  CBZ.deskHandset = {
    take: take, back: back, drop: drop,
    canReach: function (homeAt, free) { return !!plan(homeAt, free); },
    phase: function () { return H ? H.phase : null; },
    _rest: rest, _atEar: atEar, _cradle: cradle, _lean: function () { return H ? H.lean : 0; },
  };
})();

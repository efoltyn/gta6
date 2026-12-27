/* ============================================================
   city/heldroom.js: THE PEOPLE IN A ROOM A GUN HAS COME OUT IN.

   One gun levelled over a counter, and a dozen people find out about it, each
   when he does: whoever stands nearest first. A start, a look at it, and then
   what this one does about it: flat on the floor, on his knees with his hands
   behind his head, down on his heels with his arms over it, or standing there
   with both hands up; the one by the door is out of it. They stay down while the
   room is held, look up when they dare, and shake. Nobody watching them for long
   enough, one makes a run for it. When it is over they do not stand up together.

     CBZ.heldRoom.hear(ped, {x, z, y, door}, secs)
              there is a gun at (x, z). He stays held for `secs`; say it again
              to keep him. Whoever works there only shakes and looks down the
              barrel (city/keepers.js is his brain).
     CBZ.heldRoom.of(ped)     what he is doing: {act, at, ...} | null
     CBZ.heldRoom.release(ped) let go of him at once

   What a man does is his own (position-hashed when he is first seen); his body
   at it is a CBZ.verbs.work job, so whatever hurts him, grabs him or orders him
   breaks it off. Far from the camera he is put down without the hands.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.heldRoom) return;
  const V = CBZ.verbs = CBZ.verbs || {};

  const L = [];
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ease = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const turn = function (a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; };
  const now = function () { return (CBZ.now || 0) / 1000; };
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _b = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3(), _look = new THREE.Vector3(), _near = [];

  function h(p, n) {
    if (p._hrX == null) { p._hrX = p.pos.x + (p.sid || p.slice || 0) * 3.7; p._hrZ = p.pos.z; }
    return CBZ.hash01 ? CBZ.hash01(p._hrX, p._hrZ, 0x4E1D + n) : 0.5;
  }
  const staff = function (p) { return !!(p.vendor || p.staffPost || p._venueStaff); };
  const seated = function (p) { const ch = p.char; return !!(p.state === "sit" || p._propSeat || p._propBed || p._propLie || p._deskAnchor || p._npcAttached || (ch && (ch.sitting || ch.lying))); };
  const out = function (p) { return !p || p.dead || p.ko > 0 || p.inCar || p.restraint || p._phys || p._dormant || p._parked; };

  function of(p) { for (let i = 0; i < L.length; i++) if (L[i].p === p) return L[i]; return null; }

  // a body lies a metre ahead of its own feet and a metre behind them
  function blocked(x, z, y) {
    const C = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 0.3, _near) || _near : [];
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (c && x > c.minX - 0.22 && x < c.maxX + 0.22 && z > c.minZ - 0.22 && z < c.maxZ + 0.22 && (c.y0 == null || c.y0 < y + 0.5) && (c.y1 == null || c.y1 > y + 0.1)) return true; }
    for (let i = 0; i < L.length; i++) { const r = L[i]; if (r.act !== "floor" || r.lie == null) continue; const s = Math.sin(r.lie), c = Math.cos(r.lie), dx = x - r.p.pos.x, dz = z - r.p.pos.z; if (Math.abs(dx * s + dz * c) < 1.15 && Math.abs(dx * c - dz * s) < 0.55) return true; }
    return false;
  }
  function layAt(p) {
    const y = p.pos.y || 0, g = p.char && p.char.group ? p.char.group.rotation.y : 0;
    for (let i = 0; i < 9; i++) {
      const a = g + (i ? (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 0.42 : 0), s = Math.sin(a), c = Math.cos(a);
      let ok = true;
      for (let k = -1; k < 2 && ok; k++) if (k) for (let d = 0.5; d < 1.05 && ok; d += 0.45) ok = !blocked(p.pos.x + s * d * k, p.pos.z + c * d * k, y);
      if (ok) return a;
    }
    return null;
  }

  function choose(p, r) {
    if (p.child) return "crouch";
    const d = Math.hypot(p.pos.x - r.x, p.pos.z - r.z), D = r.door;
    if (D && d > 5) {
      const dd = Math.hypot(p.pos.x - D.x, p.pos.z - D.z), gd = Math.hypot(r.x - D.x, r.z - D.z);
      if (dd < 7 && dd < gd - 1.5 && h(p, 2) < 0.6) return "run";
    }
    const k = h(p, 1), nerve = p.nerve != null ? p.nerve : 0.5;
    if (nerve > 0.8 || k > 0.80) return "hands";
    if (k < 0.32) return "floor";
    return k < 0.58 ? "kneel" : "crouch";
  }

  function hear(p, src, secs) {
    if (out(p) || !p.pos || !src || p.companion || p.recruited) return null;
    let r = of(p);
    const t = now();
    if (!r) {
      if (p.rage || p.armed && !staff(p) || (p._hrRan || -99) > t - 20) return null;
      if (p.controlled && !p._keepBusy) return null;                   // somebody else has him
      const d = Math.hypot(p.pos.x - src.x, p.pos.z - src.z);
      r = { p: p, act: null, t: 0, wait: 0.16 + 0.75 * Math.pow(h(p, 3), 1.5) + Math.min(0.6, d * 0.035), stare: h(p, 4) < 0.35 ? 0.5 + 1.5 * h(p, 5) : 0.12 + 0.2 * h(p, 5),
        x: src.x, z: src.z, y: 1.35, door: src.door || null, until: 0, over: 0, up: 0, J: null, ph: 0, lie: null, nape: h(p, 6) < 0.55, own: 0,
        peekT: 1.6 + 3 * h(p, 7), peek: 0, dare: false, seen: t, patience: 7 + 20 * h(p, 8), nx: 0, ny: 0, el: 0, er: 0 };
      L.push(r);
      p._roomHeld = r;
    }
    r.x = src.x; r.z = src.z; if (src.y != null) r.y = src.y;
    r.until = Math.max(r.until, t + (secs || 1)); r.over = 0;
    return r;
  }

  function drop(r) {
    const i = L.indexOf(r); if (i >= 0) L.splice(i, 1);
    if (r.p._roomHeld === r) r.p._roomHeld = null;
  }
  // his body is his own again
  function undo(r) {
    const p = r.p, ch = p.char;
    if (!ch) return;
    if (r.act === "floor") ch.pronePose = false;
    if (r.act === "crouch" && ch.pose === "coverHead") { ch.pose = null; ch.crouch = false; }
    ch.kneelBoth = false;
    if (r.act === "hands" && !p._covered) { p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; ch.handsUp = false; if (p.state === "surrender") p.state = "idle"; }
  }
  // on his feet: he gets away from there
  function go(r, line) {
    const p = r.p;
    drop(r);
    if (out(p) || p.rage) return;
    p._hrRan = now();
    p.fear = Math.max(p.fear || 0, 6); p.alarmed = Math.max(p.alarmed || 0, 6); p.pause = 0; p.poseCower = 0;
    if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, r.x, r.z); else p.state = "flee";
    if (line && CBZ.voice && CBZ.voice.react) CBZ.voice.react(p, "seeGun", { x: r.x, z: r.z, how: "sprint" });
  }

  /* ---- his hands on the back of his own head ---- */
  function nape(r, J, k) {
    const ch = J.B.ch, n = ch && ch.neck;
    if (!n || !J.near) { J.l.off(); J.r.off(); return; }
    n.updateWorldMatrix(true, false);
    n.matrixWorld.decompose(_v, _q, _s);
    const q = _s.x || 1, t = r.t * 47, sh = 0.004 * (0.5 + 0.5 * Math.sin(r.t * 1.7 + r.wait * 9));
    _b.set(0, 0, -1).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
    for (let i = 0; i < 2; i++) {
      const H = i ? J.r : J.l, s = i ? -1 : 1;                                  // his left is his +X
      const wob = sh * Math.sin(t + i * 1.9);
      _look.set(s * 0.055, 0.17 + (i ? 0.035 : 0), -0.135).multiplyScalar(q).applyQuaternion(_q).add(_v);
      _s.set(1, 0, 0).applyQuaternion(_q);
      H.rate = 30;
      H.to(_look.x, _look.y + wob, _look.z, _b.x, _b.y, _b.z, -s * _s.x + _u.x * 0.45, -s * _s.y + _u.y * 0.45, -s * _s.z + _u.z * 0.45, "relaxed");
      if (k < 1) H.off();
    }
  }
  // the animator's own neck, turned to the gun (w 0..1)
  function eyes(r, w, pitch) {
    const p = r.p, ch = p.char, n = ch && ch.neck;
    if (!n || w <= 0.01) return;
    const yaw = ch.group.rotation.y + (ch.body ? ch.body.rotation.y : 0);
    const dx = r.x - p.pos.x, dz = r.z - p.pos.z;
    n.rotation.y += (clamp(turn(yaw, Math.atan2(dx, dz)), -1.0, 1.0) * 0.85 - n.rotation.y) * w;
    if (pitch != null) n.rotation.x += (pitch - n.rotation.x) * w;
  }
  // both hands shake: what is on top of the animator's elbows, taken off again
  function shake(r, amp) {
    const lo = r.p.char && r.p.char.low; if (!lo || !lo.la || !lo.ra) return;
    const a = amp * (0.65 + 0.35 * Math.sin(r.t * 2.1 + r.wait * 8)), l = a * Math.sin(r.t * 49 + r.wait * 20), q = a * Math.sin(r.t * 55 + r.wait * 31);
    lo.la.rotation.x += l - r.el; lo.ra.rotation.x += q - r.er; r.el = l; r.er = q;
    const la = r.p.char.parts.la, ra = r.p.char.parts.ra;
    if (la) la.rotation.z += l * 0.5; if (ra) ra.rotation.z -= q * 0.5;
  }

  /* ---- one of them, down ---- */
  function body(r, J, dt) {
    const p = r.p, ch = J.B.ch, b = J.body, t = now();
    if (!ch || !ch.group) return true;
    r.at = (r.at || 0) + dt; r.t += dt;
    p.pause = Math.max(p.pause || 0, 0.4); p.speed = 0; p.robbable = true; p.fear = Math.max(p.fear || 0, 8);
    if (p.state !== "surrender") p.state = "idle";

    // he looks up when he dares to: not with the man standing over him
    const close = Math.hypot(r.x - p.pos.x, r.z - p.pos.z) < 2.6;
    if ((r.peekT -= dt) <= 0) { r.dare = !r.dare && !close; r.peekT = r.dare ? 0.7 + 0.7 * h(p, 11 + (r.at | 0) % 7) : 2.2 + 4 * h(p, 23 + (r.at | 0) % 9); }
    if (r.over) r.dare = t > r.over - 1.2;
    r.peek = clamp(r.peek + (r.dare ? dt / 0.22 : -dt / 0.16), 0, 1);

    // the stare: he has seen it, and nothing in him moves yet
    if (r.ph === 0) {
      b.own = true;
      if (J.at) J.at.yaw = Math.atan2(r.x - p.pos.x, r.z - p.pos.z) + (h(p, 9) - 0.5) * 0.5;
      p.poseCower = Math.max(p.poseCower || 0, 0.25);
      eyes(r, ease(r.at / 0.25), -0.02);
      if (r.at < r.stare) return false;
      r.ph = 1; r.at = 0; p.poseCower = 0;
      if (r.act === "floor") { r.lie = layAt(p); if (r.lie == null) r.act = "kneel"; }
      if (J.at) J.at.yaw = r.act === "floor" ? r.lie : r.act === "crouch" ? null : J.at.yaw;
      if (h(p, 10) < 0.3 && CBZ.voice && CBZ.voice.react) CBZ.voice.react(p, "aimedAt", { x: r.x, z: r.z, how: "handsUp" });
    }

    // it is over, and he waits a while longer to be sure of it
    const up = r.over && t > r.over;
    if (r.act === "kneel") {
      b.own = false; b.kneel = up ? 0 : 1; ch.kneelBoth = !up || J.c.kneel > 0;
      b.lean = 0.12 + 0.10 * h(p, 12); b.leanMax = b.lean;
      const g = 1 - r.peek, yaw = ch.group.rotation.y;
      J.look = J.look || new THREE.Vector3();
      J.look.set(p.pos.x + Math.sin(yaw) * 0.55 * g + (r.x - p.pos.x) * (1 - g), (p.pos.y || 0) + 0.1 * g + (1 - g) * r.y, p.pos.z + Math.cos(yaw) * 0.55 * g + (r.z - p.pos.z) * (1 - g));
      b.look = J.look;
      nape(r, J, up || J.c.kneel < 0.3 ? 0 : 1);
      if (up && J.c.kneel <= 0.4) return true;
    } else if (r.act === "floor") {
      if (up) {
        if (ch.pronePose) { ch.pronePose = false; r.up = r.at; }
        b.own = r.at - r.up < 0.18; b.kneel = r.at - r.up < 0.7 ? 1 : 0; J.l.off(); J.r.off();
        if (r.at - r.up > 1.05) return true;
      } else if (!ch.pronePose) {
        b.own = false; b.kneel = 1; b.lean = 0.55; b.leanMax = 0.55;
        if (J.c.kneel > 0.8) { ch.pronePose = true; b.own = true; b.kneel = 0; r.at = 0; }
      } else {
        b.own = true; b.kneel = 0;
        if (r.nape) nape(r, J, r.at > 0.35 ? 1 : 0);
        eyes(r, ease(r.peek), -0.62);
        if (r.peek <= 0.01 && ch.neck) ch.neck.rotation.x += (0.12 - ch.neck.rotation.x) * ease(r.at / 0.4);      // his face is in his own sleeve
      }
    } else if (r.act === "crouch") {
      b.own = true;
      if (up) { undo(r); return true; }
      if (ch.pose !== "coverHead") { if (CBZ.setCharPose) CBZ.setCharPose(ch, "coverHead"); else ch.pose = "coverHead"; }
      ch.crouch = true;
      eyes(r, 0.9, 0.34 - 0.5 * ease(r.peek));
      nape(r, J, r.at > 0.12 ? 1 : 0);
    } else {
      b.own = true;
      p.surrender = true; p.surrenderT = 0.5; p.poseHandsUp = true; p.state = "surrender"; ch.handsUp = true;
      // a step or two back from it
      if (r.at < 1.6 && J.at && !r.back) {
        const dx = p.pos.x - r.x, dz = p.pos.z - r.z, d = Math.hypot(dx, dz) || 1, x = p.pos.x + dx / d * 0.7, z = p.pos.z + dz / d * 0.7;
        r.back = true;
        if (d < 7 && !blocked(x, z, p.pos.y || 0)) { J.at.x = x; J.at.z = z; J.at.speed = 0.7; }
      }
      if (J.at) J.at.yaw = Math.atan2(r.x - p.pos.x, r.z - p.pos.z);
      if (J.near) { eyes(r, 0.9, 0.02); shake(r, 0.022); }
      if (up) return true;
    }
    return false;
  }

  function begin(r) {
    const p = r.p;
    r.act = choose(p, r);
    if (r.act === "run") { go(r, true); return; }
    if (!V || !V.work) { drop(r); return; }
    if (CBZ.dropHeldProp) { try { CBZ.dropHeldProp(p, null); } catch (e) {} }
    const at = { x: p.pos.x, z: p.pos.z, yaw: null, speed: 1 };
    r.J = V.work(p, {
      key: "held", at: at, keep: true,
      tick: function (J, dt) { return body(r, J, dt); },
      end: function (J, cut) { undo(r); if (cut === "down" || cut === "stopped") drop(r); else go(r, false); },
    });
    if (!r.J) { drop(r); return; }
    r.J.at = at;
  }

  // whose eyes are on him: yours, or a man's of yours
  function watched(r) {
    const p = r.p, P = CBZ.player, t = now();
    if ((p._stickCov || -99) > t - 1) return true;
    if (!P || !P.pos || P.dead) return false;
    const y = CBZ.cam ? CBZ.cam.yaw : 0, dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    return (dx / d) * -Math.sin(y) + (dz / d) * -Math.cos(y) > 0.25;
  }

  function tick(dt) {
    if (!L.length) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const t = now(), P = CBZ.player, cam = CBZ.camera;
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i], p = r.p;
      if (!r) continue;
      if (out(p) || !p.pos) { if (r.J && !r.J.done) r.J.stop("down"); else { undo(r); drop(r); } continue; }
      if (staff(p) || seated(p)) {
        // at his post, or in his chair: all he can do is look at it
        if (t > r.until) { drop(r); continue; }
        r.t += dt;
        const ch = p.char, held = p.surrender || p.poseHandsUp;
        if (!held && !staff(p) && r.t > r.wait && !p.controlled && CBZ.cityMarkGunpoint) CBZ.cityMarkGunpoint(p, 0.8);
        if (!held || !ch || !ch.group || (cam && Math.hypot(p.pos.x - cam.position.x, p.pos.z - cam.position.z) > 26) || (V && V.workOf && V.workOf(p))) continue;
        r.own = Math.min(1, r.own + dt * 3);
        eyes(r, 0.92 * ease(r.own), 0.03); shake(r, 0.026);
        continue;
      }
      if (!r.J) {
        if (t > r.until) { drop(r); continue; }
        if ((r.t += dt) > r.wait) begin(r);
        continue;
      }
      if (r.J.done) { if (of(p) === r) drop(r); continue; }
      if (r.over === 0 && t > r.until) r.over = t + 0.8 + 3.4 * h(p, 13) + (r.act === "floor" ? 1 : 0);
      // nobody has looked this way for a while
      if (watched(r)) r.seen = t;
      else if (r.act !== "floor" && !r.over && t - r.seen > r.patience && P && P.pos && Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z) > 3.5) { r.J.stop("ran"); continue; }
      // shooting in here: whoever was on his feet is not any more
      if (r.act === "hands" && r.ph && CBZ.cityPanicAt && CBZ.cityPanicAt(p.pos.x, p.pos.z) > 1.1) { undo(r); r.act = "crouch"; r.at = 0; if (r.J.at) r.J.at.yaw = null; }
    }
  }

  CBZ.heldRoom = {
    hear: hear, of: of, tick: tick, list: L,
    release: function (p) { const r = of(p); if (!r) return; if (r.J && !r.J.done) r.J.stop("stopped"); else drop(r); },
    clear: function () { for (let i = L.length - 1; i >= 0; i--) { const r = L[i]; if (r.J && !r.J.done) r.J.stop("stopped"); else drop(r); } },
  };
  // after the bodies have been animated, ahead of the jobs that put them down (systems/verbs_work.js 91.45)
  if (CBZ.onUpdate) CBZ.onUpdate(91.4, tick);
})();

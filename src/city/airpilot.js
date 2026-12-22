/* ============================================================
   city/airpilot.js — THE MIND OF A FIGHTER PILOT.

   OWNER: "how dogfights work ... make all this way realer and cooler".
   The enemy's jet used to be a thing on rails: it turned four times round while
   you turned three, at any speed, for nothing; it always knew where you were,
   sat 210 m behind you and threw dice. Now somebody sits in it.

   HE FLIES WHAT YOU FLY. This file moves nothing. It looks, decides, and answers
   with a stick and a throttle; the aircraft is stepped by the same
   CBZ.aeroPhysics.planeStep and the same row (playeraircraft.js WING_V2.jet) as
   yours. A hard turn costs him the speed it costs you.
   HE SEES WHAT HE COULD SEE. Forward and to the sides, not behind him: for that he
   has to look round, and a rookie seldom does. What he does not see he remembers
   for a few seconds, where you were going, and then he looks for you.
   WHAT HE WANTS. Get behind you, guns on (attack). When he has turned himself slow or
   gains nothing any more: away, nose down, get the speed back, come round again (extend).
   Gone past you from behind: nose up, throttle back, let you come out in front (over).
   Somebody behind him: into that side, as hard as he can (break). Hit: down and
   away, weaving (dive). Lost you: to where you must be (search).
   A ROOKIE AND AN ACE differ in how fast they notice, how hard they dare to pull,
   how often they look round, how well they count their speed and how steady the
   gun is. Nothing else: the aeroplane is the same.

   PUBLIC: CBZ.airPilot = {
     make(skill 0..1, seed) -> pilot,
     think(pilot, me, foe, world, dt) -> { pitch, roll, yaw, thr, gun, missile, mode }
       me    { x,y,z, heading, pitch, roll, v, hp 0..1 }
       foe   { x,y,z, vx,vy,vz } or null
       world { floor (what he must stay above here and ahead), hit (he was hit since the last call),
               missile null | { eta, x,y,z } (one is on its way to him) }
     name(pilot) -> "rookie" | "pilot" | "ace" }
   Pure: no scene, no player, no Math.random. Used by city/aircraft.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.airPilot) return;
  const PI = Math.PI;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function roll(P) { P.r = (Math.imul(P.r, 1103515245) + 12345) & 0x7fffffff; return P.r / 0x7fffffff; }

  const SIGHT = 2800;                 // m
  const TAIL = -0.5;                  // cos: what lies within 60 degrees of his tail he does not see
  const FORGET = 7;                   // s until he no longer trusts where you were going

  function make(skill, seed) {
    const s = clamp(skill == null ? 0.4 : +skill, 0, 1);
    const P = { s: s, r: (((seed | 0) || 1) * 48271) & 0x7fffffff, t: 0, mode: "attack", mt: 0, side: 1, knows: -1e9,
      react: mix(0.95, 0.2, s), stick: mix(0.66, 1, s), look: mix(11, 2.4, s), steady: mix(0.05, 0.006, s), slow: mix(110, 190, s),
      seen: null, eyeT: 0, glance: 0, lookT: 0, wob: 0, circle: 0, hitT: -1e9, fearT: -1e9, dodge: 0, out: { pitch: 0, roll: 0, yaw: 0, thr: 0, gun: false, missile: false, mode: "attack" } };
    P.lookT = P.look * (0.3 + 0.7 * roll(P)); P.side = roll(P) < 0.5 ? -1 : 1; P.wob = roll(P) * 6.28;
    return P;
  }
  function go(P, m) { if (P.mode !== m) { P.mode = m; P.mt = 0; if (m === "break" || m === "extend") P.circle = 0; } }

  // ---- what he sees -------------------------------------------------------------
  const F = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, d: 1e9, ux: 0, uy: 0, uz: 0, ahead: 0, tail: 0, nose: 0, sees: false, sure: false };
  function look(P, me, foe, w, dt) {
    const cp = Math.cos(me.pitch), nx = Math.sin(me.heading) * cp, ny = Math.sin(me.pitch), nz = Math.cos(me.heading) * cp;
    F.sees = false;
    if ((P.lookT -= dt) <= 0) { P.lookT = P.look * (0.6 + 0.8 * roll(P)); P.glance = P.react + 0.4; }       // he looks round
    if (P.glance > 0) P.glance -= dt;
    if (foe) {
      const x = foe.x - me.x, y = foe.y - me.y, z = foe.z - me.z, d = Math.hypot(x, y, z) || 1, dot = (x * nx + y * ny + z * nz) / d;
      if (w.hit) { P.eyeT = 9; P.fearT = P.t; }                                                      // (rounds say where they come from)
      const can = d < SIGHT && (dot > TAIL || P.glance > 0 || w.hit);
      P.eyeT = can ? P.eyeT + dt : 0;
      if (can && P.eyeT >= P.react * (P.t - P.knows < 3 ? 0.35 : 1)) {
        F.sees = true; P.knows = P.t; const S = P.seen || (P.seen = {}); S.x = foe.x; S.y = foe.y; S.z = foe.z; S.vx = foe.vx || 0; S.vy = foe.vy || 0; S.vz = foe.vz || 0;
      }
    }
    const S = P.seen; F.sure = !!S && P.t - P.knows < FORGET; if (!S) { F.d = 1e9; return; }
    const k = Math.min(4, P.t - P.knows);
    F.vx = S.vx; F.vy = S.vy; F.vz = S.vz; F.x = S.x + S.vx * k; F.y = S.y + S.vy * k * 0.5; F.z = S.z + S.vz * k;
    const x = F.x - me.x, y = F.y - me.y, z = F.z - me.z, d = F.d = Math.hypot(x, y, z) || 1, v = Math.hypot(F.vx, F.vy, F.vz) || 1;
    F.ux = x / d; F.uy = y / d; F.uz = z / d;
    F.ahead = F.ux * nx + F.uy * ny + F.uz * nz;                         // 1: straight in front of me
    F.tail = (F.ux * F.vx + F.uy * F.vy + F.uz * F.vz) / v;              // 1: I am straight behind him
    F.v = v;
  }

  // ---- what he wants ------------------------------------------------------------
  function decide(P, me, w) {
    const v = me.v, slow = v < P.slow;
    // he is behind me, his nose on me, and I know it
    const hunted = F.sure && P.t - P.knows < 2.5 && F.ahead < 0.1 && F.tail < -0.75 && F.d < 950;
    const msl = w.missile && w.missile.eta < mix(2.2, 3.2, P.s);
    if (w.hit) { P.hitT = P.t; if (me.hp < 0.75 || roll(P) < 0.5) { go(P, "dive"); P.dodge = 0; } else go(P, "break"); return; }
    if (msl) { if (P.mode !== "break") { go(P, "break"); P.side = w.missile.side || P.side; } return; }
    if (P.mode === "dive") { if (P.mt > mix(7, 4.5, P.s)) go(P, slow ? "extend" : "attack"); return; }
    if (hunted && P.mode !== "extend") {
      if (P.mode !== "break") { go(P, "break"); P.side = Math.sin(Math.atan2(F.ux, F.uz) - me.heading) >= 0 ? 1 : -1; }
      // nobody turns for ever: an ace leaves while he still can, a rookie turns himself to a standstill
      if (slow && P.mt > mix(6, 2.5, P.s)) go(P, "extend");
      return;
    }
    if (P.mode === "break" && P.mt < 2.2) return;
    if (P.mode === "extend") { if ((v > mix(235, 290, P.s) && P.mt > 2.5) || P.mt > 7.5 || F.d > 2000) go(P, "attack"); return; }
    if (!F.sure) { go(P, "search"); return; }
    // gone past him from behind: nose up, throttle back, let him come out in front again
    if (P.mode === "over") { if (P.mt < 1.8) return; } else if (P.was > 0.5 && F.ahead < 0.2 && F.d < 260) { P.was = 0; go(P, "over"); return; }
    P.was = F.ahead > 0.6 && F.d < 500 ? F.tail : P.was * 0.9 || 0;
    // round and round and he is no further behind him than before (an ace feels that sooner)
    P.gain = Math.max((P.gain == null ? F.tail : P.gain) - P.beat * 0.03, F.tail);
    P.circle = Math.abs(P.err || 0) > 0.7 && F.tail < P.gain - 0.25 ? P.circle + P.beat : Math.max(0, P.circle - P.beat);
    if (P.circle > mix(14, 8, P.s) || (slow && P.circle > 3 && F.d > 250)) { P.gain = null; go(P, "extend"); return; }
    go(P, "attack");
  }

  // ---- hands and feet ---------------------------------------------------------------
  function steer(P, me, w, dx, dy, dz, hard, dt) {
    const O = P.out, h = Math.hypot(dx, dz) || 1, low = me.y - w.floor;
    let wantP = Math.atan2(dy, h); const err = wrap(Math.atan2(dx, dz) - me.heading), a = Math.abs(err); P.err = err;
    // a hard turn starts nose low: pulling lifts it, and the way down is speed
    if (hard && a > 0.5 && low > 220) wantP = Math.min(wantP, 0) - (low > 500 ? 0.3 : 0.2);
    // THE GROUND, before anything else
    const sink = -Math.sin(me.pitch) * me.v, room = low - sink * mix(1.6, 2.2, P.s);
    if (room < 70) wantP = Math.max(wantP, clamp((70 - room) / 160, 0.12, 0.7));
    let r = clamp(-err * 2.4, -1, 1); if (room < 0) r *= 0.35;
    let p;
    if (hard && a > 0.22 && me.pitch < wantP + 0.32) p = clamp(a * 1.4, 0.3, 1); else p = clamp((wantP - me.pitch) * 3.2, -1, 1);
    if (room < 0) p = 1;
    const k = room < 30 ? 1 : P.stick;
    O.roll = r * k; O.pitch = p * k; O.yaw = 0; void dt;
  }
  function throttle(P, me, want) { P.out.thr = me.v < want - 6 ? 1 : me.v > want + 14 ? -1 : 0; }

  function think(P, me, foe, w, dt) {
    const O = P.out; P.t += dt; P.mt += dt; O.gun = O.missile = false; w = w || {}; if (w.floor == null) w.floor = 0;
    look(P, me, foe, w, dt);
    P.beatT = (P.beatT || 0) - dt; if (P.beatT <= 0 || w.hit) { P.beat = mix(0.34, 0.12, P.s); P.beatT = P.beat; decide(P, me, w); }
    const cp = Math.cos(me.pitch), nx = Math.sin(me.heading) * cp, ny = Math.sin(me.pitch), nz = Math.cos(me.heading) * cp;
    P.wob += dt * 1.7;
    if (P.mode === "break") {
      // across: into the side he comes from (or square to the missile), and down a little
      const b = me.heading + P.side * 1.5; steer(P, me, w, Math.sin(b), me.y - w.floor > 260 ? -0.18 : 0.05, Math.cos(b), true, dt); throttle(P, me, 400);
    } else if (P.mode === "extend") {
      // away from him, a little down, everything forward
      const b = F.d < 1e8 ? Math.atan2(-F.ux, -F.uz) : me.heading, off = clamp(wrap(b - me.heading), -0.7, 0.7), q = me.heading + off;
      steer(P, me, w, Math.sin(q), me.y - w.floor > 300 ? -0.16 : 0.02, Math.cos(q), false, dt); throttle(P, me, 420);
    } else if (P.mode === "over") {
      steer(P, me, w, F.ux, 0.55, F.uz, false, dt); throttle(P, me, 150);
    } else if (P.mode === "dive") {
      if ((P.dodge -= dt) <= 0) { P.dodge = mix(1.9, 0.9, P.s); P.side = -P.side; }
      const b = me.heading + P.side * 0.8; steer(P, me, w, Math.sin(b), me.y - w.floor > 240 ? -0.5 : 0.04, Math.cos(b), false, dt); throttle(P, me, 420);
    } else if (P.mode === "search" || F.d > 1e8) {
      // to where you must be, a slow weave, a little higher
      const b = (F.d < 1e8 ? Math.atan2(F.ux, F.uz) : me.heading) + Math.sin(P.wob * 0.35) * 0.5; steer(P, me, w, Math.sin(b), 0.08, Math.cos(b), false, dt); throttle(P, me, 270);
    } else {
      // ATTACK. Behind him: the gun's lead. Beside or before him: the place he will have left, so that you end up behind.
      let x, y, z; const near = F.tail > 0.35 && F.d < 750, tof = F.d / 900;
      if (near) { x = F.x + F.vx * tof; y = F.y + F.vy * tof; z = F.z + F.vz * tof; }
      else { const lag = clamp(F.d * 0.38, 60, 420), t = clamp(F.d / 420, 0, 2.2); x = F.x + F.vx * t - F.vx / F.v * lag; y = F.y + F.vy * t * 0.4 + 25; z = F.z + F.vz * t - F.vz / F.v * lag;
        if (F.tail < -0.7 && F.ahead > 0.8) { x += Math.cos(me.heading) * 70 * P.side; z -= Math.sin(me.heading) * 70 * P.side; } }      // (nose to nose: past each other)
      x -= me.x; y -= me.y; z -= me.z; const d = Math.hypot(x, y, z) || 1, e = P.steady;
      // his hand is not a vice
      const wx = Math.sin(P.wob) * e, wy = Math.sin(P.wob * 1.31 + 1) * e;
      steer(P, me, w, x / d + Math.cos(me.heading) * wx, y / d + wy, z / d - Math.sin(me.heading) * wx, true, dt);
      // the speed that keeps him there: not past you, not left behind
      const close = -((F.vx - nx * me.v) * F.ux + (F.vy - ny * me.v) * F.uy + (F.vz - nz * me.v) * F.uz);
      let want = near ? F.v + clamp((F.d - 260) * 0.35, -70, 150) : Math.abs(P.err) > 0.8 ? mix(330, 215, P.s) : 390;      // (an ace turns at the speed that turns best)
      if (near && F.d < 320 && close > mix(120, 60, P.s)) want = F.v - 60;
      throttle(P, me, want);
      const dot = (x * nx + y * ny + z * nz) / d;
      O.gun = F.sees && near && F.d < 620 && dot > Math.cos(mix(0.075, 0.03, P.s));
      O.missile = F.sees && F.d > 260 && F.d < 1300 && F.ahead > mix(0.86, 0.94, P.s) && (F.tail > mix(-0.2, 0.3, P.s));
    }
    O.mode = P.mode; return O;
  }

  CBZ.airPilot = { make: make, think: think, name: function (P) { return P.s > 0.75 ? "ace" : P.s > 0.38 ? "pilot" : "rookie"; } };
})();

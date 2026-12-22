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
   THE GROUND TELLS HIM. Whoever is sent up hears over the radio where you are, every few
   seconds, until he sees you himself (world.told), and goes there. (His eye reaches 2800 m;
   a man who took off four kilometres from you had never seen you, knew nothing, and flew
   straight on for good: 40 to 85 km in three minutes.)
   WHAT HE WANTS. Get behind you, guns on (attack). When he has turned himself slow or
   gains nothing any more: away, nose down, get the speed back, come round again (extend).
   Gone past you from behind: nose up, throttle back, let you come out in front (over).
   Another one is already behind you: wide of you and a little higher, until it is his
   turn (cover). Somebody behind him: into that side, as hard as he can (break). Hit: down and
   away, weaving (dive). Lost you: to where you must be (search).
   A ROOKIE AND AN ACE differ in how fast they notice, how hard they dare to pull,
   how often they look round, how well they count their speed and how steady the
   gun is. Nothing else: the aeroplane is the same.

   PUBLIC: CBZ.airPilot = {
     make(skill 0..1, seed) -> pilot,
     think(pilot, me, foe, world, dt) -> { pitch, roll, yaw, thr, gun, missile, flare, mode }
       me    { x,y,z, heading, pitch, roll, v, hp 0..1 }
       foe   { x,y,z, vx,vy,vz } or null
       world { floor (what he must stay above here and ahead), hit (he was hit since the last call),
               wait (somebody else has his turn), told null | { x,y,z, vx,vy,vz } (the ground has just said where you are),
               missile null | { eta, d, side, x,y,z } (one is on its way to him) }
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

  function make(skill, seed) {
    const s = clamp(skill == null ? 0.4 : +skill, 0, 1);
    const P = { s: s, r: (((seed | 0) || 1) * 48271) & 0x7fffffff, t: 0, mode: "attack", mt: 0, side: 1, knows: -1e9,
      react: mix(0.95, 0.2, s), stick: mix(0.44, 1, s), look: mix(11, 2.4, s), steady: mix(0.085, 0.006, s), forget: mix(1.6, 9, s) /* s until he no longer trusts where you were going */, slow: mix(110, 190, s), hang: mix(150, 172, s),
      seen: null, eyeT: 0, glance: 0, lookT: 0, wob: 0, circle: 0, hitT: -1e9, fearT: -1e9, dodge: 0, out: { pitch: 0, roll: 0, yaw: 0, thr: 0, gun: false, missile: false, mode: "attack" } };
    P.lookT = P.look * (0.3 + 0.7 * roll(P)); P.side = roll(P) < 0.5 ? -1 : 1; P.wob = roll(P) * 6.28;
    return P;
  }
  function go(P, m) { if (P.mode !== m) { P.mode = m; P.mt = 0; if (m === "break" || m === "extend") P.circle = 0; } }

  // ---- what he sees -------------------------------------------------------------
  const F = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, d: 1e9, ux: 0, uy: 0, uz: 0, ahead: 0, tail: 0, nose: 0, sees: false, sure: false, told: false };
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
    if (w.told) { const T = P.told || (P.told = {}); T.x = w.told.x; T.y = w.told.y; T.z = w.told.z; T.vx = w.told.vx || 0; T.vy = w.told.vy || 0; T.vz = w.told.vz || 0; P.toldT = P.t; }
    let S = P.seen, at = P.knows; F.sure = !!S && P.t - P.knows < P.forget; F.told = false;
    if (!F.sure && P.told && (!S || P.toldT > at)) { S = P.told; at = P.toldT; F.told = true; }
    if (!S) { F.d = 1e9; return; }
    const k = Math.min(F.told ? 8 : 4, P.t - at);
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
    const msl = w.missile && P.warn > P.late && w.missile.eta < mix(2.2, 3.2, P.s);
    if (w.hit) { P.hitT = P.t; if (me.hp < 0.75 || roll(P) < 0.5) { go(P, "dive"); P.dodge = 0; } else go(P, "break"); return; }
    if (msl) { if (P.mode !== "break") { go(P, "break"); P.side = w.missile.side || P.side; } return; }
    if (P.mode === "dive") { if (P.mt > mix(4.6, 3.6, P.s) || (P.mt > 2.2 && F.d > 900)) go(P, slow ? "extend" : "attack"); return; }
    if (hunted && P.mode !== "extend") {
      if (P.mode !== "break") { go(P, "break"); P.side = Math.sin(Math.atan2(F.ux, F.uz) - me.heading) >= 0 ? 1 : -1; }
      // nobody turns for ever: an ace leaves while he still can, a rookie turns himself to a standstill
      if (slow && P.mt > mix(6, 2.5, P.s)) go(P, "extend");
      return;
    }
    if (P.mode === "break" && P.mt < 2.2) return;
    if (P.mode === "extend") { if ((v > mix(225, 270, P.s) && P.mt > 1.6) || P.mt > 5 || F.d > mix(850, 1050, P.s)) go(P, "attack"); return; }      // (back in at eight or nine hundred metres: a fight one cannot see is none)
    if (!F.sure) { go(P, "search"); return; }
    if (w.wait) { go(P, "cover"); return; } if (P.mode === "cover") { P.gain = null; P.circle = 0; go(P, "attack"); return; }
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
    // (not when he has to go up after somebody)
    if (hard && a > 0.5 && low > 220 && wantP < 0.25) wantP = Math.min(wantP, 0) - (low > 500 ? 0.3 : 0.2);
    // nobody hangs in the air: too slow is nose down, whoever is up there
    if (me.v < P.hang && low > 130) wantP = Math.min(wantP, -0.1 - (P.hang - me.v) / 160);
    // THE GROUND, before anything else
    const sink = -Math.sin(me.pitch) * me.v, room = low - sink * mix(1.6, 2.2, P.s);
    if (room < 70) wantP = Math.max(wantP, clamp((70 - room) / 160, 0.12, 0.7));
    // HE FLIES THE TURN, NOT THE ERROR: as fast as you wander across his sky, and a bit
    // more to catch up. (By the error alone he hung at your tail, twenty degrees
    // beside it, for as long as you went round.)
    const to = Math.atan2(dx, dz), los = P.lh == null || !(dt > 0) ? 0 : clamp(wrap(to - P.lh) / dt, -1.4, 1.4); P.lh = to; P.lr = (P.lr || 0) + (los - (P.lr || 0)) * Math.min(1, dt * 5);
    const need = err * 1.8 + (hard ? P.lr * mix(0.35, 1, P.s) : 0), n = Math.abs(need);
    let r = clamp(-need / 0.72, -1, 1); if (room < 0) r *= 0.35;
    let p;
    if (hard && n > 0.55 && me.pitch < wantP + 0.32) p = clamp((n - 0.35) / 0.55, 0.3, 1); else p = clamp((wantP - me.pitch) * 3.2, -1, 1);
    if (room < 0) p = 1;
    const k = room < 30 ? 1 : P.stick;
    O.roll = r * k; O.pitch = p * k; O.yaw = 0;
  }
  /* PAST YOU, NOT THROUGH YOU. Whoever is new at this pulls his nose straight at the
     nearest one; two jets nose to nose close at 500 m/s, and two fights in three ended
     as one ball of fire (the film of 2026-12-22: 22 s, full health).
     The one who has flown before gets out of the way, whatever else he wanted: he
     works out where the two of you will be nearest, and goes to the other side of it. */
  const PASS_T = 1.2, PASS_M = 40;         // s ahead, m between you (earlier or wider, and he gives his place behind you away: measured)
  function pass(P, me, w, nx, ny, nz, dt) {
    if (P.passT > 0) P.passT -= dt;
    if (F.sees && F.d < 1500) {
      const rx = F.x - me.x, ry = F.y - me.y, rz = F.z - me.z, vx = F.vx - nx * me.v, vy = F.vy - ny * me.v, vz = F.vz - nz * me.v, vv = vx * vx + vy * vy + vz * vz, t = vv > 1 ? -(rx * vx + ry * vy + rz * vz) / vv : -1;
      if (t > 0 && t < PASS_T) {
        const mx = rx + vx * t, my = ry + vy * t, mz = rz + vz * t, m = Math.hypot(mx, my, mz);
        if (m < PASS_M) {
          // away from where you will be; dead on, to his own side. Up or down as it lies, never into the ground
          const cx = nz, cz = -nx; let s = -(mx * cx + mz * cz); if (!(P.passT > 0)) P.ps = Math.abs(s) > 6 ? (s > 0 ? 1 : -1) : P.side; P.passT = 0.35;
          P.pu = my < -4 || me.y - w.floor < 160 ? 0.5 : my > 4 ? -0.35 : 0.35;
        }
      }
    }
    if (!(P.passT > 0)) return false;
    steer(P, me, w, nx + nz * P.ps * 1.6, P.pu, nz - nx * P.ps * 1.6, true, dt); P.out.roll = clamp(-P.ps, -1, 1); P.out.pitch = me.y - w.floor < 90 ? 1 : 0.9; return true;
  }
  function throttle(P, me, want) { P.out.thr = me.v < want - 6 ? 1 : me.v > want + 14 ? -1 : 0; }

  function think(P, me, foe, w, dt) {
    const O = P.out; P.t += dt; P.mt += dt; O.gun = O.missile = O.flare = false; w = w || {}; if (w.floor == null) w.floor = 0;
    look(P, me, foe, w, dt);
    P.beatT = (P.beatT || 0) - dt; if (P.beatT <= 0 || w.hit) { P.beat = mix(0.34, 0.12, P.s); P.beatT = P.beat; decide(P, me, w); }
    const cp = Math.cos(me.pitch), nx = Math.sin(me.heading) * cp, ny = Math.sin(me.pitch), nz = Math.cos(me.heading) * cp;
    P.wob += dt * 1.7;
    // THE LOCK: it has to look at you for a while before it lets go (P.lock 0..1; you hear it)
    const may = F.sees && F.d > 260 && F.d < 1500 && F.ahead > 0.9 && F.tail > mix(-0.6, 0.1, P.s) && P.mode === "attack";
    P.lock = clamp((P.lock || 0) + (may ? dt / mix(3.4, 1.8, P.s) : -dt * 1.5), 0, 1);
    // flares: an ace when they work, a rookie when he notices, which is often too late
    // (and nobody notices at once: every missile finds him looking somewhere else for a while)
    if (w.missile) { if (!(P.warn > 0)) P.late = P.react * (0.7 + 2.2 * roll(P)); P.warn = (P.warn || 0) + dt; if (P.warn > P.late && w.missile.d < mix(1500, 750, P.s) && w.missile.d > mix(60, 280, P.s) && P.t - (P.flareT == null ? -9 : P.flareT) > 2.6) { P.flareT = P.t; O.flare = true; } } else P.warn = 0;
    if (P.mode === "break") {
      // across: into the side he comes from (or square to the missile), and down a little
      const b = me.heading + P.side * 1.5; steer(P, me, w, Math.sin(b), me.y - w.floor > 260 ? -0.18 : 0.05, Math.cos(b), true, dt); throttle(P, me, 400);
    } else if (P.mode === "extend") {
      // away from him, a little down, everything forward
      const b = F.d < 1e8 ? Math.atan2(-F.ux, -F.uz) : me.heading, off = clamp(wrap(b - me.heading), -0.7, 0.7), q = me.heading + off;
      steer(P, me, w, Math.sin(q), me.y - w.floor > 300 ? -0.16 : 0.02, Math.cos(q), false, dt); throttle(P, me, 420);
    } else if (P.mode === "cover") {
      // half a kilometre off, beside where you are going, a little higher: he watches, and you see him do it
      const h = Math.atan2(-F.ux, -F.uz) + P.side * 0.7, x = F.x + F.vx * 1.5 + Math.sin(h) * 560 - me.x, y = F.y + 110 - me.y, z = F.z + F.vz * 1.5 + Math.cos(h) * 560 - me.z, d = Math.hypot(x, y, z) || 1;
      steer(P, me, w, x / d, clamp(y / d, -0.25, 0.25), z / d, false, dt); throttle(P, me, F.d > 900 ? 370 : 250);
    } else if (P.mode === "over") {
      steer(P, me, w, F.ux, 0.55, F.uz, false, dt); throttle(P, me, 150);
    } else if (P.mode === "dive") {
      if ((P.dodge -= dt) <= 0) { P.dodge = mix(1.9, 0.9, P.s); P.side = -P.side; }
      const b = me.heading + P.side * 0.8; steer(P, me, w, Math.sin(b), me.y - w.floor > 240 ? -0.5 : 0.04, Math.cos(b), false, dt); throttle(P, me, 420);
    } else if (P.mode === "search" || F.d > 1e8) {
      // to where you must be, a slow weave, a little higher
      // (told from the ground: straight there, at its height, with everything the engine has; the weave is for when he is near)
      const go = F.told && F.d < 1e8, far = go && F.d > 1500, b = (F.d < 1e8 ? Math.atan2(F.ux, F.uz) : me.heading) + Math.sin(P.wob * 0.35) * (far ? 0.06 : 0.5);
      steer(P, me, w, Math.sin(b), go ? clamp(F.uy + 0.03, -0.3, 0.32) : 0.08, Math.cos(b), go && Math.abs(wrap(b - me.heading)) > 0.5, dt); throttle(P, me, far ? 440 : 270);
    } else {
      // ATTACK. Behind him: the gun's lead. Beside or before him: the place he will have left, so that you end up behind.
      // (his rounds carry his own speed: what counts is how the other one moves against him)
      let x, y, z; const near = F.tail > 0.35 && F.d < 750, tof = F.d / 1000;
      if (near) { x = F.x + (F.vx - nx * me.v) * tof; y = F.y + (F.vy - ny * me.v) * tof; z = F.z + (F.vz - nz * me.v) * tof; }
      else { const far = F.d > 900, lag = far ? 300 : F.tail < -0.3 ? F.d * 0.3 : F.d * 0.08, t = clamp(F.d / 520, 0, 2); x = F.x + F.vx * t - F.vx / F.v * lag; y = F.y + F.vy * t * 0.5 + (far ? 25 : 0); z = F.z + F.vz * t - F.vz / F.v * lag;
        if (F.tail < -0.7 && F.ahead > 0.8) { x += Math.cos(me.heading) * 70 * P.side; z -= Math.sin(me.heading) * 70 * P.side; } }      // (nose to nose: past each other)
      x -= me.x; y -= me.y; z -= me.z; const d = Math.hypot(x, y, z) || 1, e = P.steady;
      // his hand is not a vice
      const wx = Math.sin(P.wob) * e, wy = Math.sin(P.wob * 1.31 + 1) * e;
      steer(P, me, w, x / d + Math.cos(me.heading) * wx, y / d + wy, z / d - Math.sin(me.heading) * wx, true, dt);
      // the speed that keeps him there: not past you, not left behind
      const close = -((F.vx - nx * me.v) * F.ux + (F.vy - ny * me.v) * F.uy + (F.vz - nz * me.v) * F.uz);
      let want = near ? F.v + clamp((F.d - 260) * 0.35, -70, 150) : Math.abs(P.err) > 0.8 ? mix(290, 215, P.s) : F.d < 600 ? 290 : 370;      // (an ace turns at the speed that turns best)
      if (near && F.d < 320 && close > mix(120, 60, P.s)) want = F.v - 60;
      throttle(P, me, want);
      const dot = (x * nx + y * ny + z * nz) / d;
      O.gun = F.sees && near && F.d < 620 && dot > Math.cos(mix(0.06, 0.022, P.s));
      // across his nose or straight at him: whoever knows how fires then too
      if (!near && F.sees && me.v > P.hang && P.s > 0.4 && F.d < 560 && F.d > 90) {
        const t = F.d / 1000, lx = F.x + (F.vx - nx * me.v) * t - me.x, ly = F.y + (F.vy - ny * me.v) * t - me.y, lz = F.z + (F.vz - nz * me.v) * t - me.z, l = Math.hypot(lx, ly, lz) || 1, on = (lx * nx + ly * ny + lz * nz) / l;
        if (on > Math.cos(mix(0.05, 0.03, P.s))) O.gun = true; else if (on > 0.9) steer(P, me, w, lx / l, ly / l, lz / l, true, dt);
      }
      O.missile = P.lock >= 1;
    }
    if (pass(P, me, w, nx, ny, nz, dt)) O.gun = O.gun && F.d > 220;
    O.mode = P.mode; return O;
  }

  CBZ.airPilot = { make: make, think: think, name: function (P) { return P.s > 0.75 ? "ace" : P.s > 0.38 ? "pilot" : "rookie"; } };
})();

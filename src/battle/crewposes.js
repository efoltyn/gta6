"use strict";
/* src/battle/crewposes.js — NPC War: WHAT A MACHINE'S CREW DOES WITH ITS BODY.
   Rows for the one pose registry (entities/poses.js); hulls.js climbs men out
   with the first three, mortars.js serves the tube with the rest. How far
   through the movement he is comes in on ch._climb (0..1). */
CBZ.npcwar.onBoot(function () {
  const P = CBZ.charPoses;
  if (!P || P.hatchUp) return;
  const damp = function (c, t, r, dt) {
    return c + (t - c) * (1 - Math.exp(-r * dt));
  };
  const mix = function (a, b, k) {
    return a + (b - a) * (k < 0 ? 0 : k > 1 ? 1 : k);
  };
  // both arms (swing, out, elbow) and, when given, both legs (hip, knee), lean and nod
  function set(ch, dt, r, lx, lz, le, rx, rz, re, lh, lk, rh, rk, lean, nod) {
    const p = ch.parts || {},
      J = ch.low || {};
    if (p.la) {
      p.la.rotation.x = damp(p.la.rotation.x, lx, r, dt);
      p.la.rotation.z = damp(p.la.rotation.z, lz, r, dt);
    }
    if (p.ra) {
      p.ra.rotation.x = damp(p.ra.rotation.x, rx, r, dt);
      p.ra.rotation.z = damp(p.ra.rotation.z, rz, r, dt);
    }
    if (J.la) J.la.rotation.x = damp(J.la.rotation.x, Math.min(0, le), r, dt);
    if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, Math.min(0, re), r, dt);
    if (lh != null) {
      if (p.ll) p.ll.rotation.x = damp(p.ll.rotation.x, lh, r, dt);
      if (p.rl) p.rl.rotation.x = damp(p.rl.rotation.x, rh, r, dt);
      if (J.ll) J.ll.rotation.x = damp(J.ll.rotation.x, Math.max(0, lk), r, dt);
      if (J.rl) J.rl.rotation.x = damp(J.rl.rotation.x, Math.max(0, rk), r, dt);
    }
    if (lean != null && ch.body) {
      ch.lean = damp(ch.lean || 0, lean, 10, dt);
      ch.body.rotation.x = ch.lean;
      if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, nod || 0, 12, dt);
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    }
  }
  const S = function (ch) {
    const la = ch.parts && ch.parts.la;
    return la && la.position.x < 0 ? -1 : 1;
  }; // which way is out for the left arm
  // up through the hatch: hands on the rim over his head, pull, then straight arms pressing down and a knee over the edge
  P.hatchUp = function (ch, dt) {
    const k = ch._climb || 0,
      u = k < 0.5 ? k * 2 : 1,
      v = k < 0.5 ? 0 : (k - 0.5) * 2,
      o = S(ch);
    set(
      ch,
      dt,
      18,
      mix(-2.7, -0.5, u),
      o * mix(0.25, 0.5, u),
      mix(-0.5, -1.2, u) + v * 1.1,
      mix(-2.7, -0.5, u),
      -o * mix(0.25, 0.5, u),
      mix(-0.5, -1.2, u) + v * 1.1,
      0.1,
      0.25,
      mix(0.1, -1.5, v),
      mix(0.25, 1.9, v),
      mix(0.05, 0.45, u),
      mix(-0.5, 0.1, u)
    );
  };
  // bent low over the deck, one hand down on the plate, the other out for balance; the legs go on walking
  P.hatchOver = function (ch, dt) {
    const o = S(ch);
    set(ch, dt, 12, -0.9, o * 0.5, -0.25, -0.2, -o * 0.9, -0.6, null, 0, 0, 0, 0.72, -0.45);
  };
  // off the edge: arms up as he falls, legs under him, knees giving before the ground
  P.hatchDrop = function (ch, dt) {
    const k = ch._climb || 0,
      o = S(ch);
    set(
      ch,
      dt,
      16,
      mix(-0.4, -1.1, k),
      o * mix(0.7, 1.1, k),
      -0.7,
      mix(-0.4, -1.1, k),
      -o * mix(0.7, 1.1, k),
      -0.7,
      mix(-0.9, -0.45, k),
      mix(1.3, 0.7, k),
      mix(-0.3, -0.55, k),
      mix(0.7, 0.8, k),
      mix(0.3, 0.42, k),
      mix(0.35, 0.1, k)
    );
  };
  // the gunner at the sight: one hand up on it, the other on the wheel, winding while the tube is being laid
  P.mortarLay = function (ch, dt) {
    const o = S(ch),
      w = ch._climb ? (ch._wind = (ch._wind || 0) + dt * 9) : 0;
    set(ch, dt, 10, -1.35, o * 0.12, -0.85, -1.05 + 0.16 * Math.sin(w), -o * 0.1 + 0.12 * Math.cos(w), -1.0, null, 0, 0, 0, 0.28, -0.1);
  };
  // both hands out for the bomb, bending to it
  P.mortarTake = function (ch, dt) {
    const o = S(ch);
    set(ch, dt, 14, -0.95, -o * 0.16, -0.5, -0.95, o * 0.16, -0.5, null, 0, 0, 0, 0.34, 0.12);
  };
  // over the muzzle with it, held by the body, ready to let go
  P.mortarHang = function (ch, dt) {
    const o = S(ch),
      k = ch._climb || 0;
    set(
      ch,
      dt,
      16,
      mix(-1.0, -1.72, k),
      -o * 0.2,
      mix(-0.9, -0.42, k),
      mix(-1.0, -1.72, k),
      o * 0.2,
      mix(-0.9, -0.42, k),
      null,
      0,
      0,
      0,
      mix(0.2, 0.06, k),
      mix(0.1, -0.16, k)
    );
  };
  P.mortarLay.carry = P.mortarTake.carry = P.mortarHang.carry = true;
  P.hatchUp.carry = P.hatchOver.carry = P.hatchDrop.carry = true;
});

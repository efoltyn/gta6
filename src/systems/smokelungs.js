/* ============================================================
   systems/smokelungs.js — WHAT SMOKE DOES TO WHOEVER STANDS IN IT (CBZ.smokeLungs).

   systems/smokebodies.js says what there is to breathe at a place (breath()); here
   it gets into people, him and them by the same rule:

     it builds up while they breathe it (gas bites at once, dust soon, the smoke of
     a grenade hardly) and leaves them in ten, fifteen seconds of clean air
     THEN  a hand or a sleeve goes over nose and mouth, they bend, they cough in
           fits, the walk slows to half and less; whoever is not held by something
           else goes, away from where it is thickest, not quite straight
     HE    the same body does it in third person; in his own eyes the sleeve comes up
           from below and each fit throws his head; far sounds go dull, his breath is
           near. In a burning room standing upright it takes his life after half a
           minute; low down, under the layer, he can stay
   Nothing is written on the screen.

     slow(ped)   how fast he still goes, 0..1    n   how many are in it
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !CBZ.smokeBodies || CBZ.smokeLungs) return;
  const A = CBZ.smokeAir, SB = CBZ.smokeBodies, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // how fast it gets to one, how much it harms
  const BITE = { smoke: 0.26, gas: 0.85, dust: 0.32, ball: 0.3, fall: 0.34, ash: 0.24, screen: 0.075 }, HARM = { smoke: 1, fall: 0.18, ash: 0.12 };
  const L = new Map(), out = { n: 0 };                        // ped -> { d: how much is in him, c: till the next fit, f: how long this one, away }
  function take(q, x, y, z, dt) {
    const b = SB.breath(x, y, z), k = Math.min(3, b.k), in1 = k * (BITE[b.kind] || 0.25) * dt; q.k = b.k; q.kind = b.kind;
    q.d = clamp(q.d + in1 - (k > 0.05 ? 0 : 0.085 * dt), 0, 1.6); return q;
  }
  function fit(q, dt) {                                        // true as one begins
    if (q.f > 0) q.f -= dt; if (q.d < 0.16) { q.c = 0.5 + Math.random() * 1.5; return false; } q.c -= dt; if (q.c > 0) return false;
    q.c = 1.6 + (5.5 - 4 * Math.min(1, q.d)) * Math.random(); q.f = 0.5 + 0.7 * Math.min(1, q.d); return true;
  }
  // ---- the others ---------------------------------------------------------------
  let turn = 0;
  function people(dt) {
    const P = (turn & 1) && CBZ.cityCops && CBZ.cityCops.length ? CBZ.cityCops : CBZ.cityPeds, e = CBZ.camera && CBZ.camera.position; out.n = L.size; if (!P || !e) return;
    // a tenth of them each step finds out where it stands
    if (A.list.length) for (let i = (turn++ >> 1) % 5; i < P.length; i += 5) { const p = P[i]; if (!p || p.dead || !p.pos || p.inCar || L.has(p)) continue; const dx = p.pos.x - e.x, dz = p.pos.z - e.z; if (dx * dx + dz * dz > 3600) continue; if (A.thick(p.pos.x, (p.pos.y || 0) + 1.5, p.pos.z) > 0.12) L.set(p, { d: 0.02, c: 0.6 + Math.random(), f: 0, k: 0, kind: "", go: 0.4 + Math.random(), pose: false, how: Math.random() < 0.6 ? "sleeve" : "pubCough" }); }
    L.forEach((q, p) => {
      if (p.dead || !p.pos || p.ko > 0) { off(p, q); return; }
      take(q, p.pos.x, (p.pos.y || 0) + (p.crouch ? 0.9 : 1.5), p.pos.z, dt); const ch = p.char;
      const want = q.d > 0.14 && ch && !p.aiming && !p.poseHandsUp && !p.handcuffed && !ch.aiming && !ch.sitting; if (want && !ch.pose && CBZ.setCharPose) { CBZ.setCharPose(ch, q.how); q.pose = true; if (q.how === "sleeve" && ch.setHandPose) ch.setHandPose("l", "fist"); } else if (!want && q.pose) { if (ch && ch.pose === q.how) { CBZ.setCharPose(ch, null); if (ch.setHandPose) ch.setHandPose("l", "relaxed"); } q.pose = false; } if (q.pose && ch) ch._fit = clamp(q.f * 2, 0, 1);
      // the dust stays on him: grey from head to foot when he comes out of it (city/crashfx.js dustOn)
      if (!q.grey && (q.kind === "fall" || q.kind === "dust" || q.kind === "ash")) { q.in = (q.in || 0) + dt * Math.min(1.5, q.k); if (q.in > 1.1) { q.grey = true; if (CBZ.dustOn) CBZ.dustOn(p, q.kind === "ash" ? 0x77726c : 0xb3aca0, Math.min(1, 0.55 + q.in * 0.1)); } }
      if (fit(q, dt) && CBZ.cough) { const d = Math.hypot(p.pos.x - e.x, p.pos.z - e.z); if (d < 26) CBZ.cough(q.d * 0.8, p.gender === "f" || p.sex === "f" || p.female || p.child, d); }
      q.go -= dt; if (q.go <= 0 && q.k > 0.15 && !p.controlled && !p.staffPost && CBZ.cityBrain && CBZ.cityBrain.perform) {
        q.go = 4 + Math.random() * 3; let m = null; for (const r of A.list) if (r.k > 0.05 && Math.hypot(p.pos.x - r.x, p.pos.z - r.z) < Math.max(r.hx, r.hz) && (!m || r.k > m.k)) m = r;
        // away from the middle of it, as well as he can tell
        if (m) { const a = Math.random() * 6.28, w = Math.min(6, m.hx * 0.3); try { CBZ.cityBrain.perform(p, "flee", { x: m.x + Math.sin(a) * w, z: m.z + Math.cos(a) * w, armed: false }); } catch (e2) {} }
      }
      if (q.d < 0.01 && q.k < 0.05) off(p, q);
    });
  }
  function off(p, q) { if (q.pose && p.char && p.char.pose === q.how && CBZ.setCharPose) CBZ.setCharPose(p.char, null); L.delete(p); }
  out.slow = (p) => { const q = L.get(p); return q ? 1 - 0.55 * Math.min(1, q.d) : 1; };

  // ---- he ---------------------------------------------------------------------------
  const me = { d: 0, c: 1, f: 0, k: 0, kind: "" }; let arm = 0, kick = 0, br = 0, inh = false; const _m = new THREE.Vector3();
  function him(dt) {
    const P = CBZ.player, G = CBZ.game; if (!P || !P.pos || !G || G.state !== "playing" || P.dead) { me.d = 0; arm = 0; if (P) P._smoke = 0; return; }
    const y = P.pos.y + (P.prone ? 0.35 : P.crouch ? 1.0 : 1.62), car = !!P.driving && !(P.driving.kind === "motorcycle"); take(me, P.pos.x, y, P.pos.z, (car ? dt * 0.12 : dt) * (P._dustMask ? 0.22 : 1)); P._smoke = me.d;
    if (!me.grey && (me.kind === "fall" || me.kind === "dust" || me.kind === "ash")) { me.in = (me.in || 0) + dt * Math.min(1.5, me.k); if (me.in > 1.6) { me.grey = true; if (CBZ.dustOn && CBZ.playerChar) CBZ.dustOn(P, 0xb3aca0, 0.7); } } else if (me.d < 0.02) { me.in = 0; me.grey = false; }
    if (fit(me, dt)) { if (CBZ.cough) CBZ.cough(Math.min(1, me.d), !!(CBZ.playerChar && CBZ.playerChar.female), 0); kick = 0.35 + 0.5 * Math.min(1, me.d); if (CBZ.shake) CBZ.shake(0.10 + 0.12 * me.d); if (me.d > 1.05 && HARM[me.kind] && CBZ.cityHurtPlayer && G.mode === "city") try { CBZ.cityHurtPlayer(4 * HARM[me.kind] * Math.min(1.6, me.k), null, null, "smoke", false, null, false); } catch (e) {} }
    // his head goes down with each fit and comes up again
    if (kick > 0.002 && CBZ.fps && CBZ.fps.active) { const v = Math.sin(me.f * 22) * kick * dt * 1.5; CBZ.fps.fp = clamp((CBZ.fps.fp || 0) - v, -1.3, 1.3); } kick *= Math.exp(-dt * 3.2);
    arm += ((me.d > 0.14 ? 1 : 0) - arm) * (1 - Math.exp(-dt * 4)); if (CBZ.audioMuffle) CBZ.audioMuffle(clamp(me.k * 0.35, 0, 0.75));
    if (me.d > 0.3 && CBZ.breath) { br -= dt; if (br <= 0) { inh = !inh; br = inh ? 0.75 : 1.1; if (me.f <= 0) CBZ.breath(0.12 + 0.35 * Math.min(1, me.d), inh); } }
    // the body, seen from outside: the crook of his arm over nose and mouth (entities/poses.js sleeve)
    const ch = CBZ.playerChar; if (ch && CBZ.setCharPose) { const want = arm > 0.3 && !P.driving && !(CBZ.fpsArmed && CBZ.fpsArmed()) && !(CBZ.heldItem && CBZ.heldItem.current()) && !ch.sitting; if (want && !ch.pose) { CBZ.setCharPose(ch, "sleeve"); if (ch.setHandPose) ch.setHandPose("l", "fist"); } else if (!want && ch.pose === "sleeve") { CBZ.setCharPose(ch, null); if (ch.setHandPose) ch.setHandPose("l", "relaxed"); } if (ch.pose === "sleeve") ch._fit = clamp(me.f * 2, 0, 1); }
  }
  out.fpArm = function (F) {
    const T = F && F[1]; if (!T || arm < 0.03 || (CBZ.fpsArmed && CBZ.fpsArmed()) || (T.vis && T.curl === "hold022")) return; const s = me.f > 0 ? Math.sin(me.f * 20) * 0.018 : 0;
    T.vis = true; T.hook = 0; T.curl = "relaxed"; T.x = -0.36 + 0.16 * arm; T.y = -0.42 + 0.46 * arm + s; T.z = 0.12 + 0.14 * arm; T.roll = 1.25 * arm; T.bend = 0.35 * arm;
  };
  let acc = 0;
  out.step = function (dt) { if (!(dt > 0)) return; him(dt); acc += dt; if (acc > 0.1) { if (A.list.length || L.size) people(acc); else out.n = 0; acc = 0; } };
  out.me = me; out.clear = function () { L.forEach((q, p) => off(p, q)); me.d = 0; }; CBZ.smokeLungs = out;
  if (CBZ.onAlways) CBZ.onAlways(94.72, function (dt) { out.step(Math.min(dt, 0.1)); });
})();

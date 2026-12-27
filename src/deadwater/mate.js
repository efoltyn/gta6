/* ============================================================
   src/deadwater/mate.js: Teo, who keeps the boat while you are under it.

   He does what the moment asks for and says little. What he knows is what a
   man on that deck could know: your bubbles while the light and the depth let
   him see them, the line through his hands, his watch, the sky, a fin when it
   cuts the top near enough. Pulls on the line are how he talks to you below.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, lerp, sm, ez, wrap } = DW, V3 = THREE.Vector3, B = DW.boat;
  const g = CBZ.studio.cast("civilian", { color: 0x35545c, variant: 7, uniform: { legs: 0x39424a, torso: 0x35545c, collar: 0x2b434a, arms: 0x35545c, shoes: 0x2a2a26, cap: 0x7a3b2c, capKind: "beanie" } }), rig = g.userData.charRig;
  B.group.add(g);
  const M = DW.mate = { g, rig, x: 0, z: -2, y: 0.6, yaw: Math.PI, job: "idle", spot: 0, t: 0, trust: 0.6, scared: 0, seen: {}, hand: 0, said: 0, know: { down: 0, bubbles: 0, last: 0, late: false }, tug: null, name: "Teo", k: { l: 0, r: 0 } };
  const _p = new V3(), _q = new V3(), _w = new V3(), T = { l: new V3(), r: new V3() };
  M.say = function (w, o) { o = o || {}; if (!o.force && M.t - M.said < (o.gap || 5)) return false; M.said = M.t; M.look = 1.6; CBZ.speech.say(rig.group || g, w, { secs: o.secs || Math.max(2.2, w.length * 0.065), force: !!o.force }); return true; };
  const once = (k, secs, fn) => { if (M.t - (M.seen[k] == null ? -1e9 : M.seen[k]) < secs) return false; M.seen[k] = M.t; fn(); return true; };
  M.once = once;
  const SPOTS = { rail: [-1.28, 0.62, -1.571], rail2: [1.2, 0.35, 1.571], stern: [0.35, -5.75, Math.PI], gate: [0.55, -5.85, Math.PI], winch: [0.74, -4.95, 2.55], pump: [1.02, 0.62, 1.2], helm: [-0.62, 2.86, 0], bench: [0.62, -2.2, -1.571], aft: [-0.4, -5.3, 2.9], house: [0.55, 2.3, 0.3] };

  // walk: down the aisle, through the wheelhouse door, round the gear
  function go(x, z, dt, pace) {
    const far = Math.abs(z - M.z) > 0.75, thruDoor = (M.z - 1.1) * (z - 1.1) < 0 || Math.abs(M.z - 1.1) < 0.5; let tx = far ? (thruDoor && Math.abs(M.z - 1.1) < 1.3 ? 0 : clamp(M.x, -0.55, 0.55)) : x; const lead = thruDoor && Math.abs(M.x) > 0.3 && Math.abs(M.z - 1.1) < 0.9 && Math.abs(M.z - 1.1) > 0.35; const dx = tx - M.x, dz = lead ? 0 : z - M.z, d = Math.hypot(dx, dz); if (d < 0.05) { M.v = lerp(M.v || 0, 0, ez(10, dt)); return true; }
    const v = M.v = lerp(M.v || 0, Math.min(pace || 1.35, d * 3.2), ez(7, dt)); M.x += dx / d * v * dt; M.z += dz / d * v * dt; if (d > 0.18) face(Math.atan2(dx, dz), dt, 9); return d < 0.12 && !far;
  }
  const face = (y, dt, k) => { M.yaw += wrap(y - M.yaw) * ez(k || 6, dt); };
  const to = (name, dt, pace) => { const s = SPOTS[name]; if (go(s[0], s[1], dt, pace)) { face(s[2], dt); return true; } return false; };
  // a hand sent somewhere this frame (boat frame)
  const hand = (s, x, y, z, k) => { B.W(x, y, z, T[s]); M.k[s] = k == null ? 1 : k; M["w" + s] = true; };

  /* PULLS ON THE LINE. One: I am here. Two: send the hook. Three: take it up.
     Four: haul me up. They come a beat apart and both ends feel them. */
  M.pull = function (n) { M.tug = { n, t: 0, i: 0 }; };           // he pulls, you feel it
  M.feel = function (n) {                                             // you pulled, he felt it
    M.felt = { n, t: 0.8 }; const N = B.winch;
    if (n === 2) { if (N.state === "in" || N.state === "up" && !N.item) { M.order = "lower"; M.pullBack = 1; } else M.pullBack = 1; }
    else if (n === 3) { M.order = "heave"; M.pullBack = 1; } else if (n === 4) { M.order = "haul"; }
  };
  M.jolt = function (k) { M.stagger = 0.7; M.scared = Math.min(1, M.scared + 0.2 + k); M.trust = Math.max(0, M.trust - 0.04); M.yell = 0.7; M.holed = k > 0.2; };

  function think() {
    const me = DW.me, N = B.winch, W = DW.sky; if (!me) return "idle"; const under = me.mode === "swim" && me.p.y < DW.surfY(me.p.x, me.p.z) - 0.6, near = B.dist(me.p) < 16;
    if (B.sunk) return "idle"; if (me.mode !== "swim" && (N.state === "on" || N.state === "down") && !M.order) { if (N.item && B.helmed && Math.abs(B.rec.v) > 1.4) { N.item.hook = false; N.item = null; } if (!N.item || M.t - (M.gaveUp || -99) > 40) M.order = "heave"; }    // nobody below: he gets the gear in
    if (me.mode !== "ladder" && B.anchor.drag > 0.35 && !B.helmed) return "scope"; if (me.mode === "ladder" || !(N.item && N.state === "up") && me.mode === "swim" && !under && near && B.L(me.p, _p).z < -5.5) return "ladder";
    if (M.lost && under) return "recall";
    if (N.item && N.state === "up" || M.order === "lower" || M.order === "heave" || N.state === "down" || (N.state === "up")) return "winch";
    if (B.water > 0.22 && !(under && M.order === "haul")) return "pump"; if (M.order === "haul") return "haul";
    if (under) return "tend"; if (me.mode === "swim") return "watch"; if (B.helmed && Math.abs(B.rec.v) > 1) return W.squall > 0.45 ? "house" : "rail2"; return "idle";
  }
  const IDLE = ["rail", "aft", "bench", "stern"];
  function talk(dt, under) {
    const me = DW.me, W = DW.sky, near = B.dist(me.p) < 9 && me.mode !== "swim";
    // the sky, seen coming up over the wind
    if (W.want > 0 && W.squall > 0.10 && W.squall < 0.5) once("squall", 500, () => { if (near) M.say(M.scared > 0.4 ? "I don't like that sky." : "Weather coming up behind us."); else if (under && me.p.y < -4) { M.pull(3); } });
    if (W.squall > 0.75 && near) once("blow", 300, () => M.say(B.anchor.on ? "She's snatching at the anchor." : "Get her head to it!"));
    if (DW.night() > 0.45 && near && !me.wet) once("night", 700, () => M.say(M.trust > 0.5 ? "They come up at night. Mind your lamp." : "I'd call it a day."));
    // a fin: near enough to see, on top, with light to see it by
    if (DW.life && !DW.camUnder) for (const a of DW.life.all) if (a.fin && a.p.y > -1.1 && B.dist(a.p) < 46 && DW.night() < 0.6) { once("fin" + a.id, 150, () => { M.point = { a, t: 3.2 }; const s = B.L(a.p, _p); M.say((a.kind === "orca" ? "Orcas. " : a.len > 10 ? "Mother of God. " : "Fin. ") + (Math.abs(s.z) > Math.abs(s.x) * 1.6 ? (s.z > 0 ? "Off the bow." : "Astern.") : s.x > 0 ? "Port side." : "Starboard side."), { force: a.len > 10 }); if (a.kind !== "orca") M.scared = Math.min(1, M.scared + 0.15); }); break; }
    if (DW.life && DW.life.huge && B.sound.big > 0.25 && B.helmed) once("huge", 420, () => M.say("What is that on the sounder?", { force: true }));
  }
  M.step = function (dt) {
    M.t += dt; if (M.yell > 0 && (M.yell -= dt) <= 0) M.say(M.holed ? "She's holed!" : "Something hit us!", { force: true }); const me = DW.me, N = B.winch, K = M.know; M.wl = M.wr = false;
    M.dec = (M.dec || 0) - dt; if (M.dec <= 0) { M.dec = 0.35; const j = think(); if (j !== M.job) { M.job = j; M.jt = 0; } } M.jt = (M.jt || 0) + dt; M.scared = Math.max(0, M.scared - dt * 0.004);
    const top = me ? DW.surfY(me.p.x, me.p.z) : 0, under = !!me && me.mode === "swim" && me.p.y < top - 0.6; N.crew = false; B.mateHelm = false; let crouch = 0, lean = 0, sit = 0;
    /* what he can tell about you: bubbles breaking near, in light, not too deep to lose in the chop */
    if (under) { K.down += dt; const clear = -me.p.y < 34 - 16 * DW.sky.squall && DW.night() < 0.7 && B.dist(me.p) < 60 && !me.overhead; if (clear && me.lastOut < 0.4) { K.bubbles = M.t; _w.set(me.p.x, 0, me.p.z); K.at = K.at || new V3(); K.at.lerp(_w, 0.4); } } else { if (K.down > 5 && me && me.mode !== "swim") K.down = 0; K.late = false; }
    switch (M.job) {
      case "ladder": if (to("gate", dt, 1.8) || M.z < -5.2) { crouch = 0.55; lean = 0.5; if (me.mode === "ladder" || B.L(me.p, _p).z > -8.6) { me.handPoint(_q, "l"); B.L(_q, _p); _p.y = Math.max(_p.y, 0.35); hand("l", clamp(_p.x, -0.6, 1.3), clamp(_p.y, 0.4, 1.7), clamp(_p.z, -7.1, -6.2), 0.9); } hand("r", 1.24, 1.55, -6.0, 0.8); } break;
      case "winch": if (to("winch", dt, 1.7)) { N.crew = true; hand("r", 0.76, 1.30, -5.37, 1); lean = 0.12; face(2.7, dt); if (M.order === "lower") { M.order = null; B.lower(Math.max(8, -(me ? me.p.y : -20) + 4 + 3)); } else if (M.order === "heave") { M.order = null; if (N.state === "down" || N.state === "on" || N.held) B.heave(); else if (N.item) B.heave(); }
          if (N.snag > 2.6 && N.item) { N.snag = 0; N.state = "on"; N.item.jam = true; M.pull(1); once("caught", 50, () => M.say("She's caught on something down there.")); } if (N.stall > 1.4) { N.stall = 0; N.state = "on"; M.pull(1); M.gaveUp = M.t; once("heavy", 40, () => M.say("Too heavy for her. Needs a bag on it.")); } if (N.item && N.item.lifted && N.item.p.y > -3) once("up" + N.item.id, 1e9, () => M.say(N.item.def.gold ? "Oh, look at that. Look at that." : ["There she is.", "Easy. Easy now.", "That's a good one."][(M.t | 0) % 3])); } break;
      case "scope": { if (to("helm", dt, 1.9)) { const A = B.anchor; once("drag", 60, () => { M.say("She's dragging! Giving her more line.", { force: true }); if (under) M.pull(1); }); if (A.want < 200) { A.want = Math.min(200, A.want + 9 * dt); } B.mateHelm = true; B.throttle = A.drag > 0.6 ? 0.3 : 0.12; B.steer = clamp(-wrap(Math.atan2(A.x - B.rec.pos.x, A.z - B.rec.pos.z) - B.rec.heading) * 3, -1, 1); hand("l", -0.80, 2.2, 3.36); hand("r", -0.44, 2.2, 3.36); } break; }
      case "pump": if (to("pump", dt, 1.8)) { const s = Math.sin(M.t * 7); hand("r", 1.2, 1.18 + s * 0.12, 0.95); hand("l", 1.26, 1.16 + s * 0.12, 0.9); lean = 0.35 + s * 0.12; B.pump(dt * 0.6); if (B.leak > 0) B.leak = Math.max(0, B.leak - dt * 0.00006); once("pump", 90, () => M.say(B.water > 0.6 ? "I can't keep up with it!" : "She's making water.", { force: true })); } break;
      case "haul": to("rail", dt, 2); if (me) me.hauled = 0.4; { const s = (M.t * 1.5) % 1; hand("l", -1.72, 1.45 + 0.1 * s, 0.5 + 0.0); hand("r", -1.35 - 0.35 * s, 1.35, 0.72); lean = 0.25 - 0.4 * s; } if (!under) M.order = null; break;
      case "tend": case "watch": {
        const at = K.at && M.t - K.bubbles < 25 ? K.at : me.p; B.L(at, _p); const side = under ? "rail" : _p.x > 0 ? "rail2" : "rail"; if (to(side, dt)) { face(Math.atan2(_p.x - M.x, _p.z - M.z), dt, 2); if (under) { const fd = DW.line ? DW.line.pay : 0, s = Math.sin(M.t * 1.7) * 0.03; hand("r", -1.6, 1.42 + s, 0.55, 1); hand("l", -1.38, 1.24 + fd * 0.12 - s, 0.78, 1); lean = 0.10; } }
        // his watch says one thing, the bubbles another
        if (under) { const lim = me.kit.minutes * (1 / (1 + (-me.deep) / 18)) * 60; if (K.down > lim * 0.8 && !K.late) { K.late = true; M.pull(4); M.scared = Math.min(1, M.scared + 0.2); } if (K.down > 14 && M.t - K.bubbles > 26 && -me.p.y < 26 && DW.night() < 0.5) once("nobubbles", 30, () => { M.pull(1); M.wait = 9; }); if (M.wait > 0) { M.wait -= dt; if (me.answered) { M.wait = 0; me.answered = false; M.trust = Math.min(1, M.trust + 0.02); } else if (M.wait <= 0 && me.out) M.order = "haul"; } }
        break; }
      // his line came up with nobody on it: three on the ladder with a shackle key, and again, so there is somewhere to swim to
      case "recall": if (to("gate", dt, 2.1)) { crouch = 0.4; const c = M.jt % 5.2, k = c < 1.8 ? (c % 0.6) / 0.6 : 1, up = k < 0.55 ? sm(0, 0.55, k) : 1 - sm(0.55, 0.68, k); lean = 0.42 - 0.18 * up * (c < 1.8 ? 1 : 0); hand("l", 0.62, 1.42, -6.2, 0.9); hand("r", 1.18 - 0.10 * up, 1.05 + 0.42 * up, -6.42 + 0.16 * up, 1); const beat = c < 1.8 && k > 0.68 ? Math.floor(c / 0.6) : -1; if (beat >= 0 && beat !== M.beat) { B.W(1.24, -0.4, -6.9, _p); DW.snd.clank(_p, 2.4); DW.snd.clank(_p, 0.7, "air"); } M.beat = beat; } break;
      case "rail2": to("rail2", dt); hand("l", 1.3, 1.5, 0.5, 0.6); break;
      case "house": to("house", dt, 1.6); hand("l", 1.3, 2.3, 2.6, 0.7); break;
      default: { M.idle = (M.idle || 0) - dt; if (M.idle <= 0) { M.idle = 14 + Math.random() * 22; M.spot = IDLE[(Math.random() * IDLE.length) | 0]; } if (to(M.spot || "aft", dt, 1.1)) { if (M.spot === "bench") sit = 1; else if (M.spot === "rail") { hand("l", -1.73, 1.62, 0.45, 0.8); lean = 0.14; } } if (near() && M.spot !== "rail") face(lookAt(me), dt, 1.2); break; }
    }
    // something handed up to him: he has hold of it till it is set down
    if (M.take) { const it = M.take, q = it.mesh.position; if (it.swing >= 1 || it.state !== "deck") M.take = null; else if (Math.hypot(q.x - M.x, q.z - M.z) < 1.9 && q.y > 0.3) { face(Math.atan2(q.x - M.x, q.z - M.z), dt, 9); hand("l", q.x + 0.13, q.y, q.z, 1); hand("r", q.x - 0.13, q.y, q.z, 1); lean = 0.55 * c01(1.6 - q.y); } }
    if (M.lost && !under) { M.lost = false; M.scared = Math.min(1, M.scared + 0.15); M.say(me.mode === "swim" ? "There! I see you!" : "Your line came up with nothing on it.", { force: true }); }
    if (M.point) { M.point.t -= dt; const a = M.point.a; B.L(a.p, _p); face(Math.atan2(_p.x - M.x, _p.z - M.z), dt, 7); const d = Math.hypot(_p.x - M.x, _p.z - M.z) || 1; hand("r", M.x + (_p.x - M.x) / d * 0.62, M.y + 1.35, M.z + (_p.z - M.z) / d * 0.62, sm(0, 0.4, 3.2 - M.point.t) * sm(0, 0.5, M.point.t)); if (M.point.t <= 0) M.point = null; }
    if (me) talk(dt, under);
    if (M.pullBack && !M.tug) { M.pull(M.pullBack); M.pullBack = 0; } if (M.tug) { const q = M.tug, was = q.t; q.t += dt; if (Math.floor(q.t / 0.55) > Math.floor(was / 0.55) || was === 0) { if (q.i < q.n) { q.i++; if (me && under && DW.line && DW.line.on) DW.line.jerk(q.n, q.i); } else M.tug = null; } const s = Math.max(0, Math.sin(q.t / 0.55 * 6.283)); if (M.tug) hand("r", -1.6 + 0.3 * s, 1.42 + 0.1 * s, 0.6, 1); }
    // on his feet on a moving deck
    if (M.stagger > 0) { M.stagger -= dt; const s = Math.sin(M.stagger * 9) * M.stagger; M.x = clamp(M.x + s * dt * 1.2, -1.2, 1.2); lean += s * 0.5; }
    const f = B.floorAt(M.x, M.z, M.y, 0.25); if (f > -5) M.y += (f - M.y) * ez(14, dt); if (M.z < 0.15 && M.z > -5.05) M.x = clamp(M.x, -0.86, 0.86);
    g.position.set(M.x, M.y - 0.18 * crouch - 0.12 * sit, M.z); const st = B.group.rotation; g.rotation.set(-st.x * 0.7 + 0.0, M.yaw, -st.z * 0.7, "YXZ"); CBZ.animChar(rig, M.v || 0, dt);
    M.low = (M.low || 0) + (Math.max(crouch, sit * 1.5) - (M.low || 0)) * ez(5, dt); M.bend = (M.bend || 0) + (lean - (M.bend || 0)) * ez(5, dt); const q = M.low; if (q > 0.01) for (const s of ["ll", "rl"]) { const L = rig.parts[s]; L.rotation.x = lerp(L.rotation.x, -0.95 * q, Math.min(1, q * 2)); if (L.userData.low) L.userData.low.rotation.x = lerp(L.userData.low.rotation.x, 1.35 * q, Math.min(1, q * 2)); }
    const spine = rig.body; if (spine) spine.rotation.x += M.bend; g.updateMatrixWorld(true);
    for (const s of ["l", "r"]) { if (!M["w" + s]) M.k[s] = 0; const e = M["e" + s] = (M["e" + s] || 0) + ((M["w" + s] ? M.k[s] : 0) - (M["e" + s] || 0)) * ez(9, dt); if (e > 0.02) CBZ.charArmTo(rig, T[s], s, e); }
    if (rig.head && me) { M.look = Math.max(0, (M.look || 0) - dt); if (near() || M.look > 0) { const a = clamp(wrap(lookAt(me) - M.yaw), -1, 1); DW.lookTo(M, rig, a, M.job === "tend" ? 0.35 : 0, 5, dt); } else DW.lookTo(M, rig, 0, M.job === "tend" ? 0.35 : M.job === "winch" ? 0.15 : 0, 4, dt); }
  };
  const near = () => DW.me && DW.me.mode !== "swim" && B.dist(DW.me.p) < 8, lookAt = (me) => { B.L(me.p, _p); return Math.atan2(_p.x - M.x, _p.z - M.z); };
  M.reset = function () { M.x = -0.4; M.z = -5.2; M.trust = 0.6; M.scared = 0; M.seen = {}; M.order = null; M.job = "idle"; M.said = -9; M.t = 0; M.know = { down: 0, bubbles: 0, last: 0, late: false }; M.tug = null; M.take = M.point = null; M.pullBack = M.yell = 0; M.lost = false; M.gaveUp = -99; };
});

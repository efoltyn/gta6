/* ============================================================
   entities/jostle.js: WHAT A PUSH DOES TO A BODY (CBZ.jostle).

   systems/humancontact.js says how hard two people met and what it changed;
   this shows it on one of them, in the order a body does it:
     at once      the trunk goes where it was sent and twists off the shoulder
                  that was hit (CBZ.gait.jolt, a spring), the feet catch it
                  (the root is really moved: CBZ.moves.push, or the slide)
     0.05 s       the arms go out for balance, or up if he saw it coming
     0.2 s        his head comes round to who it was (systems/facial.js looks
                  where `by` is), his shoulders after it, and if he stands
                  there, his feet
     0.4 s        a hand: sorry; both: what was that; or he holds his shoulder
   Whoever has something in his hands, aims, is cuffed or down keeps his arms.

     hit(ch, q)    q: nx, nz (world: the way he is pushed), dv (m/s it gave him),
                   vt (m/s the other went past him, along (-nz, nx)), by (the
                   other actor), did (he ran into the other), temper 0..1,
                   actor (whose rig it is), still (he was standing), you
     brace(ch, k, side)  he sees it coming: the forearms up (side 0 both, +1 la, -1 ra)
     aside(ch, x, z, by, secs)  he gives way toward (x, z): the near shoulder goes back
     tuck(ch, k, depth)  his arm k (0 la's hand, 1 ra's) is in somebody: drawn in
     arms(ch, dt, busy)  from animChar, over whatever the arms were doing
                         (busy: the arm that holds something, +1 la, -1 ra, 2 both)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const MAX = 40, live = [];
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function wrap(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }
  function dice() { const B = CBZ.bodyImpact; return ((B && B.rng) || Math.random)(); }

  const SORRY = 1, WHAT = 2, HOLD = 3;
  // the last one knocked about hard, or off his feet: whoever stands near looks (systems/facial.js); k 0..1
  const seen = { who: null, at: -1e9, k: 0 };
  function saw(who, k) {
    const now = CBZ.now || 0;
    if (k < seen.k && now - seen.at < 1500) return;
    seen.who = who; seen.at = now; seen.k = k;
  }
  function record(ch) {
    let T = ch._jos;
    if (!T) T = ch._jos = { on: false, t: 0, flail: 0, flailT: 0, fore: 0, side: 0, brace: 0, braceT: 0, braceK: 0, braceS: 0, look: 0, lookAt: 0, by: null, met: false, way: 0, twist: 0, give: 0, giveT: 0, turnT: 0, say: 0, sayAt: 0, sayT: 0, sayArm: 1, open: 0, spin: 0, tuckT: [0, 0], tuckK: [0, 0], tuck: [0, 0], actor: null };
    if (!T.on) {
      if (live.length >= MAX) finish(live.shift());
      T.on = true; T.t = 0; T.flail = T.brace = T.braceT = T.look = T.twist = T.giveT = T.turnT = T.say = 0; T.by = null; T.lookAt = T.way = 0;
      live.push(ch);
    }
    return T;
  }
  function finish(ch) {
    const T = ch && ch._jos;
    if (!T) return;
    T.on = false; T.look = T.twist = T.flail = T.brace = 0; T.say = 0; T.by = null; T.actor = null;
    T.tuck[0] = T.tuck[1] = T.tuckT[0] = T.tuckT[1] = T.tuckK[0] = T.tuckK[1] = 0;
    openHand(ch, T, 0);
  }
  // the hands: open for a gesture, their own again after it
  function openHand(ch, T, which) {
    if (T.open === which || !ch.setHandPose) return;
    if (T.open) ch.setHandPose(T.open === 2 ? "both" : T.open === 1 ? "l" : "r", "relaxed");
    if (which) ch.setHandPose(which === 2 ? "both" : which === 1 ? "l" : "r", "open");
    T.open = which;
  }

  function hit(ch, q) {
    if (!ch || !ch.group || !ch.parts) return;
    const T = record(ch), yaw = ch.group.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), dv = q.dv || 0;
    const fore = (q.nx * s + q.nz * c), side = (q.nx * c - q.nz * s), G = CBZ.gait;
    // the trunk: thrown the way it was pushed, turned by the shoulder that caught
    const twist = clamp((q.vt || 0) * 0.95, -3, 3) + (dice() - 0.5) * Math.min(2, dv);
    if (G && G.jolt) G.jolt(ch, side * dv * 1.5, fore * dv * 1.5, twist);
    if (dv > 1.2) saw(ch, clamp((dv - 1.2) / 2, 0, 0.8));
    if (dv > 0.75) {
      const k = clamp((dv - 0.55) / 1.7, 0, 1);
      if (k > T.flail || T.t > T.flailT) { T.flail = k; T.t = 0; T.flailT = 0.24 + 0.36 * k; T.fore = fore; T.side = side; T.spin = dice() * 6.28; }
    } else if (!T.flail) T.t = 0;
    if (!q.by || q.by === T.by && T.met && T.look > 0) return;
    // who was that
    const temper = q.temper == null ? 0.35 : q.temper, rude = clamp(dv / 1.6, 0, 1);
    if (dice() < 0.35 + rude) {
      T.by = q.by; T.met = true; T.actor = q.actor || null; T.lookAt = T.t + 0.16 + dice() * 0.16; T.look = (q.you ? 0.45 : 0.75) + 0.7 * rude + dice() * 0.5;
      T.turnT = q.still && dv < 2.4 ? T.look : 0;
      if (ch._fa) ch._fa.nextPick = 0;
      const at = T.lookAt + (dv > 1.2 ? 0.55 : 0.18), r = dice();
      T.say = q.you ? 0 : q.did ? (r < 0.75 - temper * 0.6 ? SORRY : 0) : temper > 0.5 ? (r < 0.3 + rude * 0.5 ? WHAT : 0) : r < 0.25 + rude * 0.35 ? HOLD : r < 0.62 ? SORRY : 0;
      T.sayAt = at; T.sayT = T.say === HOLD ? 1.3 : 0.95 + dice() * 0.35;
      // (the hand on his side of the two of them; the one that holds the shoulder is the other)
      T.sayArm = side > 0 ? -1 : 1;
      if (T.say === SORRY && dice() < 0.3) T.sayArm = -T.sayArm;
    }
  }
  // by, actor, temper: somebody who runs that close past him he looks after, turning round to it if he stands (actor), with a hand up if he is that sort
  function brace(ch, k, side, by, actor, temper) {
    if (!ch || !ch.group || !ch.parts) return;
    const T = record(ch);
    if (T.flail > 0 && T.t < T.flailT) return;
    T.braceK = T.braceT > 0 ? Math.max(k, T.braceK) : k; T.braceT = 0.16; T.braceS = side || 0;
    if (!by || T.by === by && T.look > 0 && T.actor === (actor || null)) return;
    T.by = by; T.met = false; T.actor = actor || null; T.lookAt = T.t; T.look = 1.3 + dice() * 0.8; T.turnT = actor ? 0.8 : 0; if (ch._fa) ch._fa.nextPick = 0;
    T.say = temper > 0.5 && dice() < 0.6 ? WHAT : 0; T.sayAt = T.t + 0.75; T.sayT = 1;
  }

  function aside(ch, x, z, by, secs) {
    if (!ch || !ch.group || !ch.parts) return;
    const T = record(ch), yaw = ch.group.rotation.y, side = x * Math.cos(yaw) - z * Math.sin(yaw);
    // (going to his own +X the other passes on his -X side: that shoulder back is the chest turning to -X)
    T.giveT = secs; T.give = -Math.sign(side || 1) * clamp(0.35 + Math.abs(side) * 0.35, 0.3, 0.7);
    if (by && !(T.look > 0)) { T.by = by; T.met = false; T.actor = null; T.lookAt = T.t + 0.05; T.look = secs + 0.4; T.turnT = 0; if (ch._fa) ch._fa.nextPick = 0; }
  }

  function tuck(ch, k, depth) {
    if (!ch || !ch.group || !ch.parts || !(depth > 0)) return;
    const T = record(ch);
    T.tuckT[k] = 0.22; T.tuckK[k] = Math.max(T.tuckK[k], clamp(0.35 + depth * 11, 0, 1));
  }

  // how far round he has to look, in his own frame
  function bearing(ch, by) {
    const p = by && (by.pos || (by.group && by.group.position));
    if (!p) return null;
    const g = ch.group.position;
    return wrap(Math.atan2(p.x - g.x, p.z - g.z) - ch.group.rotation.y);
  }
  function tick(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const ch = live[i], T = ch._jos;
      if (!T.on) { live.splice(i, 1); continue; }
      T.t += dt;
      const down = ch.fall && ch.fall.on;
      if (T.braceT > 0) T.braceT -= dt;
      T.brace += ((T.braceT > 0 ? T.braceK || 1 : 0) - T.brace) * (1 - Math.exp(-(T.braceT > 0 ? 17 : 7) * dt));
      for (let k = 0; k < 2; k++) {
        if (T.tuckT[k] > 0) T.tuckT[k] -= dt; else T.tuckK[k] = 0;
        T.tuck[k] += (T.tuckK[k] - T.tuck[k]) * (1 - Math.exp(-(T.tuckK[k] > T.tuck[k] ? 16 : 5) * dt));
      }
      let twist = 0;
      if (T.giveT > 0) T.giveT -= dt;
      if (T.look > 0 && T.t > T.lookAt) {
        T.look -= dt;
        let b = bearing(ch, T.by);
        if (b == null || down) T.look = 0;
        else {
          // (somebody going by behind his back does not turn him the other way round)
          if (Math.abs(b) > 2.3 && b * T.way < 0) b += b < 0 ? 6.2832 : -6.2832; else if (Math.abs(b) > 0.3) T.way = b < 0 ? -1 : 1;
          // past what a neck does, the shoulders come round
          twist = clamp(b - clamp(b, -0.75, 0.75), -0.6, 0.6) * 0.55;
          // (his legs have somewhere to go: they turn him, and the two of them pulled him five degrees each way)
          const goes = !!(CBZ.moves && CBZ.moves.turns(T.actor));
          if (T.turnT > 0 && Math.abs(b) > 0.6 && ch._gv && !ch._gv.moving && !goes && T.actor && T.actor.group && !ch.sitting && !(ch.fightStance)) {
            // ..and a man who stands there turns to him
            T.turnT -= dt;
            const k = Math.min(Math.abs(b) - 0.5, 2.6 * dt);
            T.actor.group.rotation.y += b > 0 ? k : -k;
            if (T.actor._mv) T.actor._mv.yaw = T.actor.group.rotation.y;
          }
        }
        if (T.look <= 0) T.look = 0;
      }
      if (T.giveT > 0 && !down) twist = T.give;
      T.twist += (twist - T.twist) * (1 - Math.exp(-7 * dt));
      const talks = T.say && T.t > T.sayAt && T.t < T.sayAt + T.sayT && !down;
      openHand(ch, T, talks ? T.say === WHAT ? 2 : T.say === SORRY ? T.sayArm : 0 : T.brace > 0.35 ? 2 : 0);
      if (T.say && T.t > T.sayAt + T.sayT + 0.35) T.say = 0;
      if (down || (T.t > T.flailT + 0.4 && !T.say && !(T.look > 0) && !(T.giveT > 0) && T.brace < 0.02 && T.tuck[0] < 0.01 && T.tuck[1] < 0.01 && Math.abs(T.twist) < 0.01)) { finish(ch); live.splice(i, 1); }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(11.7, function (dt) { if (live.length && dt > 0) tick(Math.min(dt, 0.1)); });

  function put(arm, low, x, y, z, e, w) {
    const r = arm.rotation;
    r.set(r.x + (x - r.x) * w, r.y + (y - r.y) * w, r.z + (z - r.z) * w);
    if (low) low.rotation.x += (Math.min(0, e) - low.rotation.x) * w;
  }
  function arms(ch, dt, busy) {
    const T = ch._jos;
    if (!T || !T.on || busy === 2) return;
    const J = ch.low || {}, t = T.t;
    const wf = T.flail > 0 ? T.flail * ease(t / 0.09) * (1 - ease((t - T.flailT) / 0.4)) : 0;
    const talk = T.say ? ease((t - T.sayAt) / 0.22) * (1 - ease((t - T.sayAt - T.sayT) / 0.35)) : 0;
    if (wf < 0.01 && T.brace < 0.01 && talk < 0.01 && T.tuck[0] < 0.01 && T.tuck[1] < 0.01) return;
    const back = Math.max(0, -T.fore), forth = Math.max(0, T.fore), sum = back + forth + Math.abs(T.side) || 1;
    for (let k = 0; k < 2; k++) {
      const sd = k ? -1 : 1, arm = sd > 0 ? ch.parts.la : ch.parts.ra, low = sd > 0 ? J.la : J.ra;
      if (!arm || busy === sd) continue;
      if (T.tuck[k] > 0.01) put(arm, low, -0.30, -sd * 0.55, sd * 0.02, -1.25, T.tuck[k]);
      if (T.brace > 0.01) {
        const w = T.brace * (T.braceS && T.braceS !== sd ? 0.45 : 1);
        put(arm, low, -0.82, -sd * 0.42, sd * 0.10, -1.72, w);
      }
      if (wf > 0.01) {
        const p = t * 10.5 + T.spin + (sd > 0 ? 0 : 2.3), a = Math.cos(p), b = Math.sin(p), low1 = Math.sign(T.side) === sd;
        // thrown back: they fly up in front and wheel; thrown on: they trail, then reach; sideways: one down to catch him, one up against it
        const trail = 1 - ease((t - 0.06) / 0.16);
        const x = (back * (-1.05 - 0.38 * a) + forth * (0.45 * trail + (1 - trail) * (-1.05 + 0.25 * a)) + Math.abs(T.side) * (low1 ? -0.22 : -0.42 - 0.2 * a)) / sum;
        const z = (back * (0.62 + 0.30 * b) + forth * (0.38 + 0.12 * b) + Math.abs(T.side) * (low1 ? 0.80 : 1.10 + 0.16 * b)) / sum;
        const e = (back * (-0.55 + 0.25 * a) + forth * (-0.42) + Math.abs(T.side) * (low1 ? -0.25 : -0.85)) / sum;
        put(arm, low, x, 0, sd * z, e, wf);
      }
      if (talk > 0.01) {
        const beat = Math.sin((t - T.sayAt) * 11) * Math.exp(-(t - T.sayAt) * 2.4);
        if (T.say === WHAT) put(arm, low, -0.34 - 0.10 * beat, sd * 0.42, sd * 0.36, -1.18 - 0.12 * beat, talk);
        else if (T.say === SORRY && sd === (busy === T.sayArm ? -busy : T.sayArm)) put(arm, low, -0.62, sd * 0.10, sd * 0.24, -1.95 - 0.10 * beat, talk);
        else if (T.say === HOLD && sd === T.sayArm) put(arm, low, -0.78, -sd * 1.02, sd * 0.02, -2.18 + 0.06 * beat, talk);
      }
    }
  }

  CBZ.jostle = { hit, seen, saw, brace, aside, tuck, arms, finish, tick, live, SORRY, WHAT, HOLD };
})();

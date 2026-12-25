/* ============================================================
   systems/wrestle.js — MEN WITH HOLD OF EACH OTHER.

   A fight between two people who mean it does not stay at arm's length. This
   is the other half of systems/verbs_strike.js (which is blows): how two men
   get hold of each other, what they do while they have hold, how one of them
   puts the other on the ground and goes down with him, and how the man
   underneath gets out.

     V.clinch(a, b)            chest to chest (both must be up and free). The
                               pair is one thing: a centre, a line, and who is
                               winning (adv, -1..1, for `a`), driven by their
                               weight, breath and skill. They shove each other
                               about and turn; blows can be thrown from inside
     V.takedown(a, b, kind)    "trip"  from the clinch: the leg goes behind his
                               "shoot" from outside: down at his legs, from up
                                       to 2.2 m. Can be stuffed (he gets his hips
                                       back: it ends as a clinch with you losing)
                               Either way he goes over backward WITH the other
                               man on him, and lands under him (V.mountFall)
     V.tieOf(a)                the hold he is in, or null
     V.breakTie(a, shove)      let go; shove = he is thrown off a step
   The man underneath (every mount, whoever made it) fights: arms up at the
   other's face and wrists, bridging; now and then he throws him off.

   Poses: entities/meleeposes.js (ch.tie, ch.under). Who decides to grab and
   what to do in there: systems/melee.js (Fighter.tieTick). Late pass at 85.5,
   right before the blows are stepped.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const V = CBZ.verbs = CBZ.verbs || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MPf = () => CBZ.meleePoses || null;
  const bod = (a) => (typeof V.body === "function" ? V.body(a) : null);
  const scaleOf = (ch) => (ch && ch.group ? ch.group.scale.x || 1 : 1);
  const ties = [];
  const AU = V.wrestleAudit = { clinches: 0, trips: 0, shots: 0, stuffed: 0, breaks: 0, escapes: 0 };
  const GAP = 0.60;               // m, root to root, chest to chest with both leaning in

  function massOf(a) { if (CBZ.bodyMass) { try { const m = CBZ.bodyMass(a); if (m > 0) return m; } catch (e) { /* no profile */ } } return 80; }
  function strength(a) {
    const F = a._vfS, c = typeof V.condition === "function" ? V.condition(a) : null;
    return Math.sqrt(massOf(a) / 80) * (0.55 + 0.45 * (F ? F.stam : 1)) * (0.8 + 0.4 * (F ? F.skill : 0.5)) * (1 - 0.35 * (c ? Math.min(1, c.daze) : 0));
  }
  function tieOf(a) { for (let i = 0; i < ties.length; i++) if (ties[i].a === a || ties[i].b === a) return ties[i]; return null; }
  V.tieOf = tieOf;
  V.ties = ties;
  // up, conscious, nobody's hands on him, a rig to hold
  function free(a, B) {
    return !!(B && B.ch && B.ch.body && B.pos && !B.dead() && !B.down() && !tieOf(a) && !(a._gnpOn) &&
      !(typeof V.held === "function" && V.held(a)) && !(typeof V.holding === "function" && V.holding(a)) && !a._apeHeld && !a._apeFlying && !B.ch.cuffed);
  }
  function rigTie(ch, foe) { const t = ch.tie = ch.tieR || (ch.tieR = { foe: null, k: 0, adv: 0, heave: 0, hook: 0, shoot: 0 }); t.foe = foe; t.k = t.adv = t.heave = t.hook = t.shoot = 0; return t; }
  function make(a, b, phase, rng) {
    const A = bod(a), B = bod(b);
    if (a === b || !free(a, A) || !free(b, B)) return null;
    if (typeof V.cancelStrike === "function") { if (phase !== "shoot") V.cancelStrike(b); V.cancelStrike(a); }
    if (V.settle) { V.settle(a); if (phase !== "shoot") V.settle(b); }
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
    const T = { a, b, A, B, phase, t: 0, k: 0, adv: 0, yaw: Math.atan2(dx, dz), spin: 0, spinTo: 0, beat: 0.25, heave: 0, hvFor: 0, rng: rng || Math.random, over: false, stuffed: false,
      ra: rigTie(A.ch, B.ch), rb: phase === "shoot" ? null : rigTie(B.ch, A.ch) };
    A.ch.fightStance = B.ch.fightStance = true;
    ties.push(T);
    return T;
  }
  function drop(T) {
    const i = ties.indexOf(T);
    if (i >= 0) ties.splice(i, 1);
    T.over = true;
    // (each lets go in his own time: the pose fades on ch.tie.k, stepped below)
    if (T.A.ch && T.A.ch.tie) fades.push(T.A.ch);
    if (T.rb && T.B.ch && T.B.ch.tie) fades.push(T.B.ch);
  }
  const fades = [];
  V.clinch = function (a, b, o) {
    const A = bod(a), B = bod(b);
    if (!A || !B || !A.pos || !B.pos || Math.hypot(A.pos.x - B.pos.x, A.pos.z - B.pos.z) > 1.7) return null;
    const T = make(a, b, "hold", o && o.rng);
    if (T) AU.clinches++;
    return T;
  };
  V.breakTie = function (a, shove) {
    const T = tieOf(a);
    if (!T) return false;
    drop(T); AU.breaks++;
    if (shove && typeof V.react === "function") {
      const o = T.a === a ? T.b : T.a, O = T.a === a ? T.B : T.A, S = T.a === a ? T.A : T.B;
      const dx = O.pos.x - S.pos.x, dz = O.pos.z - S.pos.z, d = Math.hypot(dx, dz) || 1;
      if (!O.dead() && !O.down()) V.react(o, { zone: "chest", reaction: "stagger", stagger: true, power: 0.75, dir: { x: dx / d, z: dz / d } });
    }
    return true;
  };
  V.takedown = function (a, b, kind, o) {
    if (kind === "shoot") {
      const A = bod(a), B = bod(b);
      if (!A || !B || !A.pos || !B.pos || Math.hypot(A.pos.x - B.pos.x, A.pos.z - B.pos.z) > 2.3) return null;
      const T = make(a, b, "shoot", o && o.rng);
      if (T) { AU.shots++; T.stuffed = !!(o && o.stuffed); }
      return T;
    }
    const T = tieOf(a);
    if (!T || T.phase !== "hold") return null;
    if (T.b === a) { const x = T.a, X = T.A, r = T.ra; T.a = T.b; T.A = T.B; T.ra = T.rb; T.b = x; T.B = X; T.rb = r; T.adv = -T.adv; T.yaw += Math.PI; }     // the one who throws leads
    T.phase = "trip"; T.t = 0; AU.trips++;
    return T;
  };
  // over he goes, with the other on top of him
  function fell(T, power) {
    const dir = { x: Math.sin(T.yaw), z: Math.cos(T.yaw) };
    drop(T);
    if (T.A.dead() || T.A.down()) return;
    if (T.A.ch) T.A.ch.tie = null;
    if (T.B.ch) T.B.ch.tie = null;
    if (typeof V.knockdown === "function") V.knockdown(T.b, { variant: "back", dir, ko: false, power, travel: 0.45, dur: 3.0 });
    if (typeof V.mountFall === "function") V.mountFall(T.a, T.b);
    if (CBZ.trauma && CBZ.trauma.slam) { try { CBZ.trauma.slam(T.b, 2.6 * power, { dir }); } catch (e) { /* off here */ } }
  }
  // a man already on one knee (a body shot, a leg gone): bowled over backward from there
  V.bowl = function (a, b) {
    const A = bod(a), B = bod(b), f = B && B.ch && B.ch.fall;
    if (!A || !A.pos || !f || !f.on || f.ko || (f.variant !== "kneel" && f.variant !== "liver") || !A.ch || A.down() || tieOf(a) || V.mountOf(a)) return false;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
    if (Math.hypot(dx, dz) > 1.35) return false;
    A.ch.tie = null;
    fell({ a, b, A, B, yaw: Math.atan2(dx, dz) }, 0.7);
    return true;
  };
  function lerpA(a, b, k) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return a + d * k; }
  function put(B, x, z, cap) {
    const dx = x - B.pos.x, dz = z - B.pos.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const s = Math.min(1, cap / d);
    V.moveBody(B, dx * s, dz * s);
  }
  function step(T, dt) {
    const A = T.A, B = T.B;
    T.t += dt;
    if (A.dead() || B.dead() || A.down() || B.down() || !A.ch || !B.ch || !A.ch.group.parent || !B.ch.group.parent) { drop(T); return; }
    const s = (scaleOf(A.ch) + scaleOf(B.ch)) / 1.4, gap = GAP * s;
    const ap = A.pos, bp = B.pos;
    const ra = T.ra, rb = T.rb;
    if (T.phase === "shoot") {
      // he drops his level on the way in and hits the man's thighs with a shoulder
      const dx = bp.x - ap.x, dz = bp.z - ap.z, d = Math.hypot(dx, dz) || 1e-3;
      T.yaw = Math.atan2(dx, dz);
      ra.shoot = Math.min(1, ra.shoot + dt * 6.5); ra.k = Math.min(1, ra.k + dt * 7);
      A.face(T.yaw, 1 - Math.exp(-12 * dt));
      const v = Math.min(5.2, 2.2 + T.t * 14);
      put(A, bp.x - dx / d * gap * 0.92, bp.z - dz / d * gap * 0.92, v * dt);
      if (d < gap + 0.10) {
        if (T.stuffed) {                                  // his hips went back: it is a clinch, and he has the better of it
          T.phase = "hold"; T.t = 0; T.adv = -0.45; AU.stuffed++; T.rb = rigTie(B.ch, A.ch); T.rb.k = 0.3;
        } else fell(T, 0.85);
      } else if (T.t > 0.9) drop(T);
      return;
    }
    // ---- the hold
    ra.shoot = Math.max(0, ra.shoot - dt * 4);
    T.k = Math.min(1, T.k + dt * 5.5);
    const e = T.k * T.k * (3 - 2 * T.k);
    ra.k = Math.max(ra.k, e); rb.k = Math.max(rb.k, e);
    const edge = clamp((strength(T.a) - strength(T.b)) * 1.6, -1, 1);
    T.beat -= dt;
    if (T.beat <= 0) {                                    // one of them heaves: the pair lurches that way and turns
      T.beat = 0.45 + 0.7 * T.rng();
      T.hvFor = T.rng() < 0.5 + 0.3 * edge ? 1 : -1; T.heave = 1;
      T.adv = clamp(T.adv + T.hvFor * (0.10 + 0.28 * T.rng()) + edge * 0.10, -1, 1);
      T.spinTo = (T.rng() - 0.5) * 2.6;
    }
    T.heave = Math.max(0, T.heave - dt * 2.4);
    T.spin += (T.spinTo - T.spin) * Math.min(1, dt * 4);
    const hv = Math.sin(Math.PI * clamp(T.heave, 0, 1));
    ra.adv += (T.adv - ra.adv) * Math.min(1, dt * 5); rb.adv = -ra.adv;
    ra.heave = T.hvFor > 0 ? hv : 0; rb.heave = T.hvFor < 0 ? hv : 0;
    T.yaw += T.spin * dt * (T.phase === "trip" ? 0.3 : 1);
    const fx = Math.sin(T.yaw), fz = Math.cos(T.yaw), drive = (T.adv * 0.28 + T.hvFor * hv * 0.75) * dt;
    const cx = (ap.x + bp.x) / 2 + fx * drive, cz = (ap.z + bp.z) / 2 + fz * drive, h = gap * 0.5;
    put(A, cx - fx * h, cz - fz * h, 2.4 * dt); put(B, cx + fx * h, cz + fz * h, 2.4 * dt);
    A.face(T.yaw, 1 - Math.exp(-14 * dt)); B.face(T.yaw + Math.PI, 1 - Math.exp(-14 * dt));
    if (T.phase === "trip") {
      ra.hook = Math.min(1, T.t / 0.24); ra.heave = Math.max(ra.heave, ra.hook); rb.adv = -1;
      if (T.t > 0.30) fell(T, 0.8);
    } else if (T.t > 6) V.breakTie(T.a, true);
    void lerpA;
  }

  /* ---- THE MAN UNDERNEATH. Every mount there is (V.mounts): if he is awake
     he has his hands up at the man on him, and he bridges. A strong bridge
     against a tired or dazed rider puts him off sideways onto his back; the
     man underneath is up first. */
  function stepUnder(dt) {
    const L = V.mounts;
    if (!L) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const M = L[i], tch = M.Bt && M.Bt.ch, f = tch && tch.fall;
      if (!tch || !M.Ba || !M.Ba.ch) continue;
      const awake = !!(f && f.on && !f.ko && !M.Bt.dead());
      if (!awake || (M.slide < 1 && M.fall == null)) { if (tch.under) tch.under.on = false; continue; }
      const u = tch.under || (tch.under = { on: false, foe: null, k: 0, buck: 0, t: 0, n: 0 });
      u.on = true; u.foe = M.Ba.ch;
      if (M.slide < 1) continue;                          // still going over: he has hold of the man he is falling with
      if (M.Bt.isPlayer || M.Ba.isPlayer) continue;       // (the player has his own way out)
      if (M.wrN == null) { M.wrN = 0.9 + 0.6 * M.rngW(); }
      M.wrN -= dt;
      if (M.wrN > 0 || M.leaving) continue;
      M.wrN = 0.8 + 0.9 * M.rngW();
      u.buck = 1;
      const p = clamp(0.17 + 0.45 * (strength(M.t) - strength(M.a)), 0.03, 0.5);
      if (M.rngW() < p) {
        const yaw = M.Bt.yaw(), sd = M.rngW() < 0.5 ? 1 : -1, dir = { x: Math.cos(yaw) * sd, z: -Math.sin(yaw) * sd };
        AU.escapes++;
        const a = M.a, t = M.t;
        if (typeof V.cancelStrike === "function") V.cancelStrike(a);
        V.dismount(a);
        V.knockdown(a, { variant: "back", side: sd, dir, ko: false, power: 0.7, travel: 0.7, dur: 0.35 });
        V.getUp(t);
      }
    }
  }

  function update(dt) {
    for (let i = ties.length - 1; i >= 0; i--) step(ties[i], dt);
    for (let i = fades.length - 1; i >= 0; i--) {
      const ch = fades[i], t = ch.tie;
      if (!t || tieHas(ch)) { fades.splice(i, 1); continue; }
      t.k = Math.max(0, t.k - dt * 5); t.heave = t.hook = 0;
      if (t.k <= 0) { ch.tie = null; fades.splice(i, 1); }
    }
    stepUnder(dt);
  }
  function tieHas(ch) { for (let i = 0; i < ties.length; i++) if (ties[i].A.ch === ch || (ties[i].rb && ties[i].B.ch === ch)) return true; return false; }
  // two bodies that belong against each other (a crowd solver must not push them apart)
  V.locked = function (a, b) {
    if (a._gnpOn === b || b._gnpOn === a) return true;
    const T = tieOf(a);
    if (T && (T.a === b || T.b === b)) return true;
    const S = a._verbS;
    return !!S && S === b._verbS;
  };
  // somebody (or something he is doing to somebody) has his feet: his own steering is off
  V.engaged = function (a) { return !!(a._gnpOn || a._verbS || (ties.length && tieOf(a))); };
  if (CBZ.onUpdate) CBZ.onUpdate(85.5, update);
})();

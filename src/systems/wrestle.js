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
     V.haul(a, b, o)           a fistful of his sleeve and collar, and pull: b comes
                               a step or two with it, off his balance, and is let go.
                               o.friend: his own man, dragged off somebody
                               o.up: his own man, off the floor and onto his feet
     V.pin(a, b)               from behind: both his arms, held, while somebody else
                               hits him. He heaves, and in the end gets loose
     V.guardOver(a, b, o)         a over b: a hand on the back of his neck, the other in his
                               belt, folded down under him and hurried along. b walks
                               himself (it is not a grip: his steering, or your input, is
                               his own); a keeps against his back. session.low: down on
                               the spot. V.guardOff(a) lets him up; V.wardOf(a)
                               session.up: nobody is shooting: upright, a hand on his shoulder
                               and one on his back, his own hands free
     V.knife(a, b, o)          a short blade: the last two steps in one go, the free hand
                               on his collar, and it goes in and out beside a's hip until
                               he tears loose, gets hold of the wrist, or goes down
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
  const AU = V.wrestleAudit = { clinches: 0, trips: 0, shots: 0, stuffed: 0, breaks: 0, escapes: 0, knives: 0, stabs: 0 };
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
  /* ---- ONE-SIDED HOLDS ------------------------------------------------------ */
  const hauls = [], pins = [];
  function haulOf(a) { for (let i = 0; i < hauls.length; i++) if (hauls[i].a === a) return hauls[i]; return null; }
  function pinOf(a) { for (let i = 0; i < pins.length; i++) if (pins[i].a === a || pins[i].b === a) return pins[i]; return null; }
  V.haulOf = haulOf; V.pinOf = pinOf;
  const upright = (B) => !!(B && B.ch && B.ch.body && B.pos && !B.dead() && !B.down() && !B.ch.cuffed && B.ch.group.parent);
  const child = (b) => !!(CBZ.isProtectedActor && CBZ.isProtectedActor(b));      // (nobody lays hands on one: systems/childsafe.js)
  V.haul = function (a, b, o) {
    const A = bod(a), B = bod(b);
    if (a === b || !free(a, A) || holdOf(a) || !upright(B) || tieOf(b) || knifeOf(b) || hauls.length > 11 || child(b)) return null;
    if (typeof V.held === "function" && V.held(b)) return null;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, d = Math.hypot(dx, dz);
    if (d > 1.45 || d < 0.2) return null;
    let on = 0;
    for (let i = 0; i < hauls.length; i++) if (hauls[i].b === b) on++;
    if (on > 1) return null;
    if (typeof V.cancelStrike === "function") V.cancelStrike(a);
    const rng = (o && o.rng) || Math.random, ch = A.ch;
    const rec = ch.haul || (ch.haul = { foe: null, k: 0, pull: 0, s: 1, on: false });
    // which side of him he is on, in the other man's frame: the sleeve on that side, and the
    // collar (the back of it from behind, a handful of the front of the shirt from the front)
    const yaw = B.yaw(), c = Math.cos(yaw), sn = Math.sin(yaw), lx = -(dx * c - dz * sn), lz = -(dx * sn + dz * c);
    rec.foe = B.ch; rec.on = true; rec.pull = 0; rec.k = Math.min(rec.k, 0.3); rec.side = lx >= 0 ? 1 : -1; rec.back = lz < 0.15; rec.s = rng() < 0.5 ? -1 : 1;
    const H = { a, b, A, B, rec, t: 0, hold: 0.26 + 0.22 * rng(), friend: !!(o && o.friend), up: !!(o && o.up), pulled: false, turns: o && o.friend ? 2 : 1 + (rng() < 0.4 ? 1 : 0), rng };
    hauls.push(H);
    AU.hauls = (AU.hauls || 0) + 1;
    return H;
  };
  function stepHaul(H, dt, i) {
    const A = H.A, B = H.B, r = H.rec;
    H.t += dt;
    const lost = !upright(A) || !(B.ch && B.ch.group.parent) || B.dead() || (B.down() && !H.friend) || (A.ch.hitReact && A.ch.hitReact.on && A.ch.hitReact.t < 0.05);
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, d = Math.hypot(dx, dz) || 1e-3;
    if (lost || d > 1.75 || H.t > 2.6 || H.done) { r.on = false; hauls.splice(i, 1); return; }
    r.k = Math.min(1, r.k + dt * 7);
    r.deep = H.up ? clamp((r.deep || 0) + (H.pulled ? -2.6 : 6) * dt, 0, 1) : 0;
    A.face(Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    if (!H.pulled) {
      // up to him, and hold
      if (d > 0.80) put(A, B.pos.x - dx / d * 0.76, B.pos.z - dz / d * 0.76, 2.0 * dt);
      if (r.k >= 1 && H.t > H.hold) {
        H.pulled = true; H.pt = 0;
        const ux = -dx / d, uz = -dz / d;
        if (H.up) { H.turns = 1; if (B.down() && typeof V.getUp === "function") V.getUp(H.b); return; }
        if (H.friend) {
          if (V.mountOf && V.mountOf(H.b)) V.dismount(H.b);
          if (typeof V.cancelStrike === "function") V.cancelStrike(H.b);
          const F = H.b._vfS;
          if (F) { F.gnpLeft = 0; F.calmT = 5; }
        }
        const c = !H.friend && !B.isPlayer && typeof V.condition === "function" ? V.condition(H.b) : null;
        // off his feet altogether, if there is not much left in him
        if (c && !B.down() && H.rng() < 0.12 + 0.6 * c.daze + 0.35 * c.wind + (H.turns < 2 ? 0.1 : 0)) V.knockdown(H.b, { dir: { x: ux, z: uz }, ko: false, power: 0.5, travel: 0.7, dur: 1.1 });
        else if (typeof V.react === "function" && !B.down()) V.react(H.b, { zone: "body", reaction: "stagger", stagger: true, power: H.friend ? 0.45 : 0.55 + 0.3 * H.rng(), dir: { x: ux, z: uz }, mass: clamp(strength(H.a) / strength(H.b), 0.6, 1.5) });
        if (typeof V.step === "function") V.step(H.a, ux, uz, 0.42, 0.42);
      }
    } else {
      H.pt += dt;
      r.pull = Math.min(1, r.pull + dt * 5.5);
      if (H.pt > (H.up ? 1.1 : 0.55)) {
        if (--H.turns > 0) { H.pulled = false; H.t = 0; r.pull = 0.35; H.hold = 0.18 + 0.2 * H.rng(); }
        else H.done = true;
      }
    }
  }
  V.pin = function (a, b, o) {
    const A = bod(a), B = bod(b);
    if (a === b || !free(a, A) || !free(b, B) || holdOf(a) || pinOf(b) || B.isPlayer || child(b)) return null;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, d = Math.hypot(dx, dz) || 1, yaw = B.yaw();
    if (d > 1.35 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.1) return null;       // (only from behind him)
    if (typeof V.cancelStrike === "function") { V.cancelStrike(a); V.cancelStrike(b); }
    const rng = (o && o.rng) || Math.random;
    const ra = A.ch.pin || (A.ch.pin = { foe: null, k: 0, on: false, holder: true, h: 0 }), rb = B.ch.pin || (B.ch.pin = { foe: null, k: 0, on: false, holder: false, h: 0 });
    ra.foe = B.ch; ra.holder = true; ra.on = true; rb.foe = A.ch; rb.holder = false; rb.on = true;
    const N = { a, b, A, B, ra, rb, t: 0, k: 0, beat: 0.5, h: 0, max: 2.2 + 1.8 * rng(), rng };
    pins.push(N);
    AU.pins = (AU.pins || 0) + 1;
    return N;
  };
  V.unpin = function (a) { const N = pinOf(a); if (N) N.over = true; return !!N; };
  function stepPin(N, dt, i) {
    const A = N.A, B = N.B;
    N.t += dt;
    const hr = A.ch && A.ch.hitReact;
    if (N.over || !upright(A) || !upright(B) || N.t > N.max || (hr && hr.on && hr.t < 0.05)) {
      N.ra.on = N.rb.on = false; pins.splice(i, 1);
      if (!N.over && upright(A) && upright(B)) {              // he gets an arm loose and throws him off
        const y = B.yaw();
        V.react(N.a, { zone: "body", kind: "elbow", reaction: "stagger", stagger: true, power: 0.6, dir: { x: -Math.sin(y), z: -Math.cos(y) } });
      }
      return;
    }
    N.k = Math.min(1, N.k + dt * 5);
    N.ra.k = N.rb.k = N.k * N.k * (3 - 2 * N.k);
    N.beat -= dt;
    if (N.beat <= 0) { N.beat = 0.4 + 0.5 * N.rng(); N.h = 1; N.hs = N.rng() < 0.5 ? -1 : 1; N.sp = (N.rng() - 0.5) * 1.6; }
    N.h = Math.max(0, N.h - dt * 2.2);
    const hv = Math.sin(Math.PI * N.h) * (N.hs || 1);
    N.ra.h = N.rb.h = hv;
    // they lurch about as one, the holder leaning back on his heels
    const yaw = B.yaw() + (N.sp || 0) * dt * N.h, fx = Math.sin(yaw), fz = Math.cos(yaw), s = (scaleOf(A.ch) + scaleOf(B.ch)) / 1.4;
    put(B, B.pos.x - fx * 0.25 * dt + fz * hv * 0.5 * dt, B.pos.z - fz * 0.25 * dt - fx * hv * 0.5 * dt, 1.5 * dt);
    put(A, B.pos.x - fx * 0.40 * s, B.pos.z - fz * 0.40 * s, 2.6 * dt);
    B.face(yaw, 1); A.face(yaw, 1 - Math.exp(-14 * dt));
  }
  /* ---- GETTING HIM OUT OF THERE ---------------------------------------------- */
  const wards = [];
  function wardOf(a) { for (let i = 0; i < wards.length; i++) if (wards[i].a === a) return wards[i]; return null; }
  V.wardOf = wardOf;
  const wardRec = (ch, over) => { const r = ch.ward || (ch.ward = { foe: null, k: 0, on: false, live: false, over: false, low: 0, up: 0, side: 1 }); r.over = over; r.on = true; return r; };
  // (it was called V.shield, which is verbs.js's hostage at gunpoint: loaded later it took that name away, and nobody was
  // ever held as a hostage. He stayed at the end of two fists)
  V.guardOver = function (a, b, o) {
    const had = wardOf(a);
    if (had) return had.b === b ? had : null;
    const A = bod(a), B = bod(b);
    if (a === b || !free(a, A) || holdOf(a) || !upright(B) || tieOf(b) || wards.length > 5) return null;
    if (B.ch.ward && B.ch.ward.on) return null;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
    if (Math.hypot(dx, dz) > 1.6 || Math.abs((A.pos.y || 0) - (B.pos.y || 0)) > 0.8) return null;
    if (typeof V.cancelStrike === "function") V.cancelStrike(a);
    const yaw = B.yaw(), ra = wardRec(A.ch, true), rb = wardRec(B.ch, false);
    // on whichever side of him he came up (his right: -x of his own frame)
    const side = (o && o.side) || (-dx * Math.cos(yaw) + dz * Math.sin(yaw) > 0 ? -1 : 1);
    ra.foe = B.ch; rb.foe = A.ch; ra.side = rb.side = side;
    const W = { a, b, A, B, ra, rb, k: 0, low: !!(o && o.low), up: !!(o && o.up), over: false };
    ra.up = rb.up = W.up ? 1 : 0;
    wards.push(W);
    AU.shields = (AU.shields || 0) + 1;
    return W;
  };
  V.guardOff = function (a) { const W = wardOf(a); if (W) W.over = true; return !!W; };
  function stepWard(W, dt, i) {
    const A = W.A, B = W.B, hr = A.ch && A.ch.hitReact;
    const d = A.pos && B.pos ? Math.hypot(B.pos.x - A.pos.x, B.pos.z - A.pos.z) : 9;
    if (W.over || !upright(A) || !upright(B) || d > 2.1 || (hr && hr.on && hr.t < 0.05 && hr.stagger)) { W.ra.on = W.rb.on = false; wards.splice(i, 1); return; }
    W.k = Math.min(1, W.k + dt * 3.6);
    W.ra.k = W.rb.k = Math.max(W.ra.k, W.k * W.k * (3 - 2 * W.k));
    const q = W.ra.low = W.rb.low = W.ra.low + ((W.low ? 1 : 0) - W.ra.low) * (1 - Math.exp(-7 * dt));
    const u = W.ra.up = W.rb.up = W.ra.up + ((W.up ? 1 : 0) - W.ra.up) * (1 - Math.exp(-5 * dt));
    const yaw = B.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw), s = (scaleOf(A.ch) + scaleOf(B.ch)) / 1.4, sd = W.ra.side;
    const back = (0.44 - 0.16 * q + 0.04 * u) * s, out = 0.17 * s * sd;
    put(A, B.pos.x - fx * back - fz * out, B.pos.z - fz * back + fx * out, 6.2 * dt);
    A.face(yaw + sd * 0.12, 1 - Math.exp(-12 * dt));
  }
  /* ---- A KNIFE. Nobody fences with one. ------------------------------------- */
  const knives = [], _kp = new THREE.Vector3();
  function knifeOf(a) { for (let i = 0; i < knives.length; i++) if (knives[i].a === a || knives[i].b === a) return knives[i]; return null; }
  V.knifeOf = knifeOf;
  const knf = (ch, foe, atk) => {
    const r = ch.knf || (ch.knf = { on: false, live: false, k: 0, foe: null, atk: false, grab: 0, hands: 0, lock: 0, fold: 0, jolt: 0, tw: 0, t: 0 });
    if (r.atk !== atk) r.k = 0;
    r.on = true; r.foe = foe; r.atk = atk; r.grab = r.hands = r.lock = r.fold = r.jolt = r.tw = r.t = 0;
    return r;
  };
  V.knife = function (a, b, o) {
    o = o || {};
    const A = bod(a), B = bod(b);
    if (a === b || knives.length > 9 || !free(a, A) || holdOf(a) || !upright(B) || tieOf(b) || knifeOf(b) || child(b)) return null;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, d = Math.hypot(dx, dz);
    if (d > 2.2 || d < 0.15 || Math.abs((A.pos.y || 0) - (B.pos.y || 0)) > 0.6) return null;
    if (typeof V.cancelStrike === "function") V.cancelStrike(a);
    if (V.settle) V.settle(a);
    const rng = o.rng || Math.random;
    const K = { a, b, A, B, ra: knf(A.ch, B.ch, true), rb: null, rng, phase: "in", t: 0, i: 0, n: o.n || 3 + ((rng() * 4) | 0), next: 0, yaw: Math.atan2(dx, dz), spin: 0, spinTo: 0, beat: 0, lockT: 0, locks: 0, hits: 0,
      sx: 0, sy: 0, aim: new THREE.Vector3(), so: { kind: "stab", arm: "r", lunge: false, maxLunge: 0, snap: 0, hold: true, weapon: o.weapon || null, aimV: null, onLand: o.onLand || null, onBlocked: null, onBeat: null, rng, power: 0.5, speed: 1 }, onEnd: o.onEnd || null };
    K.so.aimV = K.aim;
    K.so.onBeat = function (S) { wentIn(K, S); };
    A.ch.knifeOut = 1;
    knives.push(K);
    AU.knives++;
    return K;
  };
  // the place on him this one goes to: low, and never the same twice. The wrist is sent, so a fist short of it
  function spotOn(K) {
    const D = MPf().dims(K.B.ch), b = K.B.ch.body;
    b.updateWorldMatrix(true, false);
    K.aim.set(K.sx, D.hipY + K.sy, D.torsoD * 0.42); b.localToWorld(K.aim); _kp.copy(K.aim);
    const dx = K.A.pos.x - K.aim.x, dz = K.A.pos.z - K.aim.z, l = Math.hypot(dx, dz) || 1, f = 0.10 * scaleOf(K.A.ch) / 0.7;
    K.aim.x += dx / l * f; K.aim.z += dz / l * f; K.aim.y -= 0.02;
  }
  function wentIn(K, S) {
    const B = K.B, d = Math.hypot(B.pos.x - K.A.pos.x, B.pos.z - K.A.pos.z);
    if (!K.rb || B.dead() || B.down() || d > 1.25 * scaleOf(K.A.ch) / 0.7) return;
    spotOn(K);
    K.hits++; AU.stabs++;
    K.rb.jolt = 1; K.rb.fold = Math.min(1, K.rb.fold + 0.16 + 0.10 * K.rng());
    if (K.rng() < 0.4) K.rb.tw = clamp(K.rb.tw + (K.rng() - 0.5) * 1.6, -1, 1);
    V.landOn(S, K.b, K.sx < -0.04 && K.sy > 0.18 && K.sy < 0.36 ? "liver" : "body", _kp, false);
  }
  function endKnife(K, i) {
    K.ra.on = false; if (K.rb) K.rb.on = false;
    knives.splice(i, 1);
    if (K.onEnd) K.onEnd(K);
  }
  function stepKnife(K, dt, i) {
    const A = K.A, B = K.B, ra = K.ra, hr = A.ch && A.ch.hitReact;
    K.t += dt;
    if (!upright(A) || !(B.ch && B.ch.group.parent) || B.dead() || B.down() || (hr && hr.on && hr.t < 0.05)) { endKnife(K, i); return; }
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, d = Math.hypot(dx, dz) || 1e-3, s = (scaleOf(A.ch) + scaleOf(B.ch)) / 1.4, ux = dx / d, uz = dz / d;
    ra.t = K.t; ra.k = Math.min(1, ra.k + dt * 7);
    if (K.phase === "in") {
      A.face(Math.atan2(dx, dz), 1 - Math.exp(-14 * dt));
      ra.grab = clamp((1.10 * s - d) / (0.24 * s), 0, 1);              // (the hand goes out when he is there to be caught hold of, not before)
      put(A, B.pos.x - ux * 0.74 * s, B.pos.z - uz * 0.74 * s, Math.min(4.6, 2.4 + 12 * K.t) * dt);
      if (d < 1.25 * s && !K.rb) { K.rb = knf(B.ch, A.ch, false); track(K.rb); K.rb.tw = K.rng() < 0.5 ? -0.5 : 0.5; }
      if (K.rb) { K.rb.k = Math.min(0.7, K.rb.k + dt * 6); K.rb.hands = Math.min(0.5, K.rb.hands + dt * 3); }
      if (d < 0.86 * s) {
        K.phase = "work"; K.yaw = Math.atan2(dx, dz); ra.grab = 1;
        if (typeof V.cancelStrike === "function") V.cancelStrike(K.b);
        if (V.settle && !B.isPlayer) V.settle(K.b);
      } else if (K.t > 0.75 || d > 2.6) endKnife(K, i);
      return;
    }
    const rb = K.rb, r = K.rng;
    if (d > 1.45 * s) { endKnife(K, i); return; }                                    // (he has torn loose, or it is the player and he has gone)
    rb.t = K.t; rb.k = Math.min(1, rb.k + dt * 6); rb.jolt = Math.max(0, rb.jolt - dt * 5.5); rb.hands = Math.min(1, rb.hands + dt * 1.9);
    const lk = K.lockT > 0 ? 1 : 0;
    ra.lock += (lk - ra.lock) * Math.min(1, dt * 12); rb.lock = ra.lock;
    // the two of them together: he is going back as fast as his feet will take him, and is pulled about
    K.beat -= dt;
    if (K.beat <= 0) { K.beat = 0.35 + 0.4 * r(); K.spinTo = (r() - 0.5) * (lk ? 4.4 : 2.2); }
    K.spin += (K.spinTo - K.spin) * Math.min(1, dt * 5);
    K.yaw = lerpA(K.yaw + K.spin * dt, Math.atan2(dx, dz), Math.min(1, dt * 5));
    const fx = Math.sin(K.yaw), fz = Math.cos(K.yaw), v = lk ? 0.15 + 0.5 * Math.sin(K.t * 9) : 0.42 + 0.75 * rb.jolt, gap = (0.70 + 0.10 * rb.fold) * s;
    if (!B.isPlayer && !pinOf(K.b)) { put(B, B.pos.x + fx * v * dt, B.pos.z + fz * v * dt, 2 * dt); B.face(K.yaw + Math.PI, 1 - Math.exp(-9 * dt)); }
    put(A, B.pos.x - fx * gap, B.pos.z - fz * gap, 3.4 * dt);
    A.face(K.yaw, 1 - Math.exp(-14 * dt));
    spotOn(K);
    if (lk) {
      K.lockT -= dt;
      if (K.lockT > 0) return;
      // he rips it free, or is flung off it
      if (r() < clamp(0.42 + 0.5 * (strength(K.b) - strength(K.a)) - 0.25 * rb.fold, 0.08, 0.7)) {
        const o = K.b; endKnife(K, i);
        V.react(K.a, { zone: "chest", reaction: "stagger", stagger: true, power: 0.6, dir: { x: -ux, z: -uz } });
        if (typeof V.step === "function") V.step(o, ux, uz, 0.45, 0.32);
        AU.breaks++;
        return;
      }
      K.next = 0; K.n = Math.max(K.n, K.i + 1);
    }
    K.next -= dt;
    if (K.next > 0) return;
    if (K.i >= K.n || (K.i > 1 && !B.isPlayer && r() < 0.09)) {                      // enough: off him with the hand he had him by
      const o = K.b; endKnife(K, i);
      V.react(o, { zone: "chest", reaction: "stagger", stagger: true, power: 0.55, dir: { x: ux, z: uz } });
      if (typeof V.step === "function") V.step(K.a, -ux, -uz, 0.34, 0.34);
      return;
    }
    if (K.i > 1 && !K.locks && !B.isPlayer && r() < 0.17 + 0.15 * (1 - rb.fold)) { K.locks++; K.lockT = 0.65 + 0.7 * r(); K.beat = 0; return; }
    K.sx = (r() * 2 - 1) * 0.12; K.sy = 0.10 + 0.34 * r();
    spotOn(K);
    const per = clamp(0.23 + 0.11 * r() + 0.10 * (1 - strength(K.a)), 0.22, 0.46);
    K.so.speed = MPf().durOf("stab") / (per * 1.12); K.so.power = 0.42 + 0.26 * r();      // (the next one starts before the last is all the way back)
    if (V.strike(K.a, K.b, K.so)) { K.i++; K.next = per; } else K.next = 0.03;
  }
  function fadeHolds(dt) {
    // (a rig's hold eases off by itself once nobody has it on)
    for (let i = loose.length - 1; i >= 0; i--) {
      const r = loose[i];
      if (r.on) continue;
      r.k = Math.max(0, r.k - dt * 5); r.pull = r.pull ? Math.max(0, r.pull - dt * 5) : 0;
      if (r.grab > 0) r.grab = Math.max(0, r.grab - dt * 9);
      if (r.k <= 0) { loose.splice(i, 1); r.live = false; }
    }
  }
  const loose = [];
  const track = (r) => { if (!r.live) { r.live = true; loose.push(r); } };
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
    for (let i = hauls.length - 1; i >= 0; i--) { track(hauls[i].rec); stepHaul(hauls[i], dt, i); }
    for (let i = pins.length - 1; i >= 0; i--) { track(pins[i].ra); track(pins[i].rb); stepPin(pins[i], dt, i); }
    for (let i = knives.length - 1; i >= 0; i--) { track(knives[i].ra); stepKnife(knives[i], dt, i); }
    for (let i = wards.length - 1; i >= 0; i--) { track(wards[i].ra); track(wards[i].rb); stepWard(wards[i], dt, i); }
    if (loose.length) fadeHolds(dt);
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
    const N = pins.length ? pinOf(a) : null;
    if (N && (N.a === b || N.b === b)) return true;
    const K = knives.length ? knifeOf(a) : null;
    if (K && (K.a === b || K.b === b)) return true;
    for (let i = 0; i < wards.length; i++) if ((wards[i].a === a && wards[i].b === b) || (wards[i].a === b && wards[i].b === a)) return true;
    const S = a._verbS;
    return !!S && S === b._verbS;
  };
  // somebody (or something he is doing to somebody) has his feet: his own steering is off
  function holdOf(a) { return (pins.length && pinOf(a)) || (hauls.length && haulOf(a)) || (knives.length && knifeOf(a)) || (wards.length && wardOf(a)) || null; }
  V.holdOf = holdOf;                                      // (the pin, the haul or the knife he is in, either end of it; the man he is covering)
  V.engaged = function (a) { return !!(a._gnpOn || a._verbS || (ties.length && tieOf(a)) || holdOf(a)); };
  if (CBZ.onUpdate) CBZ.onUpdate(85.5, update);
})();

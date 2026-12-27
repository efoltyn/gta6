/* ============================================================
   systems/prisonsport.js: THE IRON AND THE BALL.

   The weight pile, the bars and the half court were built long ago and nobody
   ever touched them. This file is the men on them, and you: on systems/
   prisonlife.js's engine (who goes, how he walks there, how he is taken out of
   the middle of it) with entities/prisonposes.js's bodies.

   THE IRON. World builders push what they built onto CBZ.prisonIron:
     {kind:"bench", x, hz, hy, pad, end, parts}   the hooks are at z = hz, y = hy;
                       he lies with his head under them and his feet toward +z;
                       end = the foot end of the pad, parts = the bar's meshes
     {kind:"rack", x, z, y, parts}                 the squat rack, bar at z
     {kind:"bar", x, z, y, yaw, at}                a pull-up bar; yaw = the way it
                                                   faces, at = places along it
     {kind:"dips", x, z, y, w, yaw, from}          between parallel bars, stepped
                                                   into from `from` metres back
     {kind:"bells", x, z, at:[[x,y,z],[..]], parts}  a pair of dumbbells
   A set gets harder as it goes: what a man has in him is his own (trait), each
   rep takes a share of it, the last ones are slow and crooked, and a man with
   somebody stood over him goes until the bar stops. Then his spotter's hands
   are on it.

   THE BALL is a ball: it falls, it bounces, it comes off the iron and the
   glass the way it went in. Nobody rolls for a basket. A shot is the throw that
   would drop through the middle of the ring with his hands' error on it (more
   from far out, on tired legs, with a man in his face), and the ring decides.
   A steal is a hand that got to the ball, a block a hand that was over it. One
   on one up to three on three, loser's ball, brought back out top before it
   counts, to five. Alone he just shoots around. You can take a side.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.prisonLife) return;
  const A = CBZ.prisonLife, V3 = THREE.Vector3, HALF = Math.PI / 2, PI = Math.PI, TAU = PI * 2;
  const trait = A.trait, sfx = A.sfx, say = A.say, pick = A.pick, rnd = Math.random;
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sm = (v) => { v = c01(v); return v * v * (3 - 2 * v); };
  const mix = (a, b, t) => a + (b - a) * t;
  const LP = () => CBZ.lifePose;
  const DAY = { yard: 1, work: 1 };
  const IRON = CBZ.prisonIron = CBZ.prisonIron || [];
  const fit = (n) => trait(n, 61);

  /* ============================================================
     THE IRON
     ============================================================ */
  // the bar, wherever hands have it. tilt = metres his left hand is over his right
  function barAt(I, x, y, z, tilt) { const P = I.parts || []; for (let i = 0; i < P.length; i++) { P[i].position.set(x, y, z); P[i].rotation.z = (tilt || 0) / 0.36; } }
  function racked(I) {
    if (I.kind === "bells") { I.parts.forEach((m, i) => { m.position.set(I.at[i][0], I.at[i][1], I.at[i][2]); m.quaternion.identity(); }); return; }
    if (I.parts) barAt(I, I.x, I.hy != null ? I.hy : I.y, I.hz != null ? I.hz : I.z, 0);
  }
  function clank(I, v) { sfx("metal_hit", I.x, I.hz != null ? I.hz : I.z, { y: 1.2, ref: 9, volume: v || 0.5, pitch: 0.7, gap: 0.15 }); }
  // shuffle to a spot on his own feet, inside the kit, where no walking goes
  function* shift(L, x, z, yaw, secs) {
    const p = L.n.group.position, x0 = p.x, z0 = p.z; A.hold(L, x0, z0, yaw);
    yield* A.ramp(L, secs, (k) => { L.hold.x = mix(x0, x, k); L.hold.z = mix(z0, z, k); });
  }
  function* breathe(n, secs) { LP().play(n, "blown"); yield secs; LP().stop(n); yield 0.35; }

  /* ---- UNDER THE BAR -------------------------------------------------------
     He never leaves the spot he sat down from (F0, off the foot end): his hips
     go down onto the end of the pad and back up it, his feet stay planted and
     come in one at a time. */
  const FROM = 0.80;                                          // his hips from the hooks
  function layOut(B, I, F0) {
    const p = B.p; p.pad = I.pad; p.sit = 0; p.lie = 0; p.grab = 0; p.bar = 1; p.rack = 1; p.tilt = 0; p.strain = 0;
    p.sz = I.end - 0.12 - F0; p.hz = I.hz + FROM - F0; p.f0 = 0; p.f1 = I.hz + FROM + 0.36 - F0; p.hook = { y: I.hy, z: I.hz - F0 };
  }
  // the bar goes with the hands, once the hands have been placed
  function carryBar(I, st) {
    return function (B) { const g = B.n.group.position, z = g.z + B.p.bz; barAt(I, I.x, (g.y || 0) + B.p.by, z, B.p.tilt); st.bar = st.at; st.at.y = B.p.by; st.at.z = z; };
  }
  function* pressSet(n, L, S) {
    const I = S.I, st = S.st, F0 = I.end + 0.30;
    if (!(yield* A.go(L, I.x + 0.9, I.end + 0.75, 1.2, null, 0.25))) return false;
    if (!(yield* A.go(L, I.x, I.end + 0.46, 0.9, 0, 0.12))) return false;
    A.hold(L, I.x, F0, 0); yield 0.35;
    const B = LP().play(n, "bench"); layOut(B, I, F0); let out = false;
    try {
      yield* A.ramp(L, 0.8, (k) => { B.p.sit = k; }); sfx("cloth", I.x, I.end, { y: 0.5, ref: 2.5, volume: 0.2 });
      yield 0.2 + rnd() * 0.5;
      yield* A.ramp(L, 1.5, (k) => { B.p.lie = k; });
      yield* A.ramp(L, 0.5, (k) => { B.p.grab = k; });
      yield 0.3 + rnd() * 0.6;
      // the spotter hands it off if there is one
      const sp = st.spot && st.spot.ready ? st.spot : null;
      if (sp) { sp.k = 1; yield 0.35; }
      out = true; clank(I, 0.35); B.after = carryBar(I, st);
      yield* A.ramp(L, 0.7, (k) => { B.p.rack = 1 - k; });
      if (sp) sp.k = 0;
      const max = 6 + fit(n) * 9, side = trait(n, 81) > 0.5 ? 1 : -1;            // what he has today, and the arm that goes first
      let reps = 0, stuck = false;
      const goal = sp ? 40 : Math.max(3, Math.floor(max * 0.78));
      while (!stuck && reps < goal) {
        const f = c01((reps + 1) / max), hard = f * f * f;
        yield* A.ramp(L, 0.95 - 0.15 * hard, (k) => { B.p.bar = 1 - sm(k); B.p.strain = f * 0.4; });
        sfx("cloth", I.x, I.hz, { y: 0.8, ref: 2.5, volume: 0.15 });
        if (reps + 1 > max) {
          // it stops halfway up, and the hands come in under it
          stuck = true;
          yield* A.ramp(L, 1.1, (k) => { B.p.bar = 0.42 * sm(k); B.p.strain = 1; B.p.tilt = side * 0.045 * k; });
          const help = st.spot && st.spot.ready ? st.spot : null;
          if (help) { help.k = 1; if (rnd() < 0.7) say(help.n, pick(["Up. Up.", "It's you. All you.", "Don't you quit."]), 1.4); }
          for (let q = 0; q < 0.6; q += L.dt) { B.p.bar = 0.42 + Math.sin(q * 22) * 0.012; yield; }
          yield* A.ramp(L, help ? 1.5 : 2.6, (k) => { B.p.bar = mix(0.42, 1, sm(k)); B.p.tilt = side * 0.045 * (1 - k); });
        } else yield* A.ramp(L, 0.62 + 1.5 * hard, (k) => { B.p.bar = sm(k) - 0.10 * Math.sin(PI * k) * hard; B.p.strain = f; B.p.tilt = side * 0.03 * hard * Math.sin(PI * k); });
        reps++;
        yield hard > 0.5 ? 0.45 : 0.08;
      }
      if (st.spot && st.spot.ready) st.spot.k = 1;
      yield* A.ramp(L, 0.6, (k) => { B.p.rack = k; });
      if (st.spot) st.spot.k = 0;
      B.after = null; st.bar = null; racked(I); clank(I, 0.6); out = false;
      yield stuck ? 0.9 : 0.4;
      yield* A.ramp(L, 0.35, (k) => { B.p.grab = 1 - k; B.p.strain *= 0.95; });
      yield* A.ramp(L, 1.3, (k) => { B.p.lie = 1 - k; });
      yield 0.3 + rnd() * 1.2;
      yield* A.ramp(L, 0.75, (k) => { B.p.sit = 1 - k; });
      LP().stop(n);
    } finally { B.after = null; st.bar = null; if (out) { racked(I); clank(I, 0.8); } if (st.spot) st.spot.k = 0; }
    A.unhold(L);
    return true;
  }
  function* spotSet(n, L, S) {
    const I = S.I, st = S.st, me = st.spot = { n: n, ready: false, k: 0, sm: 0 }, Z = I.hz - 0.44;
    try {
      if (!(yield* A.go(L, I.x + 1.35, I.hz - 0.75, 1.2, null, 0.25))) return;
      if (!(yield* A.go(L, I.x, I.hz - 0.68, 0.8, 0, 0.12))) return;
      A.hold(L, I.x, Z, 0);
      const B = LP().play(n, "spot"); B.p.k = 0; B.p.bar = { y: I.hy, z: 0.44 }; me.ready = true;
      let quiet = 0;
      while (S.when[A.blockId()] && st.lift && quiet < 9) {
        me.sm += (me.k - me.sm) * Math.min(1, L.dt * 7); B.p.k = me.sm;
        const b = st.bar; B.p.bar.y += ((b ? b.y : I.hy) - B.p.bar.y) * Math.min(1, L.dt * 14); B.p.bar.z = (b ? b.z : I.hz) - Z;
        quiet = b ? 0 : quiet + L.dt;
        yield;
      }
      LP().stop(n); yield 0.3;
    } finally { if (st.spot === me) st.spot = null; A.unhold(L); }
  }
  // two men trade sets: one lies down, the other comes round the head of it
  function* bench(n, L, S) {
    const st = S.st, I = S.I; let sets = 2 + (fit(n) * 2 | 0), idle = 0;
    try {
      while (sets > 0 && idle < 16 && S.when[A.blockId()] && !A.raining()) {
        if (!st.lift) {
          idle = 0; st.lift = n; let ok = false;
          try { ok = yield* pressSet(n, L, S); } finally { if (st.lift === n) st.lift = null; }
          if (!ok) return;
          sets--;
          // off to the side to blow, and somebody else's turn
          if (yield* A.go(L, I.x + 1.45, I.hz + 1.35, 0.8, -HALF, 0.25)) yield* breathe(n, 3 + 4 * (1 - fit(n)));
        } else if (!st.spot) { idle = 0; yield* spotSet(n, L, S); }
        else { idle += L.dt; A.walk(L, I.x + 1.5, I.hz + 0.7, 0.9, -HALF, 0.3); L.stuck = 0; }
        yield;
      }
    } finally { if (st.lift === n) st.lift = null; }
  }

  /* ---- THE SQUAT RACK ------------------------------------------------------ */
  function* squat(n, L, S) {
    const I = S.I; let B = null, out = false;
    try {
      for (let set = 0; set < 2; set++) {
        if (!(yield* A.go(L, I.x, I.z + 1.15, 1.1, 0, 0.15))) return;
        yield* shift(L, I.x, I.z + 0.22, 0, 1.3);                                   // backs in under it
        B = LP().play(n, "squat"); B.p.k = 0; B.p.grab = 0;
        yield* A.ramp(L, 0.7, (k) => { B.p.grab = k; });
        let off = 0; out = true; clank(I, 0.35);
        B.after = () => { const p = B.p.pt; if (p) barAt(I, mix(I.x, p.x, off), mix(I.y, p.y, off) + 0.05 * Math.sin(PI * off), mix(I.z, p.z, off), 0); };
        yield* A.ramp(L, 0.7, (k) => { off = sm(k); L.hold.z = I.z + 0.22 + 0.24 * sm(k); });
        const max = 5 + fit(n) * 8, reps = Math.floor(max * 0.85);
        for (let r = 0; r < reps; r++) {
          const f = c01((r + 1) / max), h = f * f * f; B.p.strain = f;
          yield* A.ramp(L, 1.05, (k) => { B.p.k = k; }); yield 0.06;
          yield* A.ramp(L, 0.8 + 1.0 * h, (k) => { B.p.k = 1 - k - 0.12 * h * Math.sin(PI * k) * (1 - k); });
          yield 0.15 + 0.6 * h;
        }
        yield* A.ramp(L, 0.7, (k) => { off = 1 - sm(k); L.hold.z = I.z + 0.46 - 0.24 * sm(k); });
        B.after = null; out = false; racked(I); clank(I, 0.65);
        yield* A.ramp(L, 0.4, (k) => { B.p.grab = 1 - k; });
        LP().stop(n); yield 0.3;
        yield* shift(L, I.x, I.z + 0.95, 0, 0.8); A.unhold(L);
        if (yield* A.go(L, I.x + 1.0, I.z + 2.1, 0.8, PI, 0.3)) yield* breathe(n, 4);
        if (!S.when[A.blockId()] || A.raining()) return;
      }
    } finally { if (B) B.after = null; if (out) { racked(I); clank(I, 0.8); } }
  }

  /* ---- THE BARS ------------------------------------------------------------ */
  function* pullups(n, L, S) {
    const I = S.I, x = I.x + Math.cos(I.yaw) * S.off, z = I.z - Math.sin(I.yaw) * S.off, p = n.group.position;
    // from whichever side he walked up on
    const yaw = (p.x - x) * Math.sin(I.yaw) + (p.z - z) * Math.cos(I.yaw) > 0 ? I.yaw + PI : I.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let set = 0; set < 2 + fit(n) * 1.5; set++) {
      if (!(yield* A.go(L, x - fx * 0.12, z - fz * 0.12, 1.15, yaw, 0.14))) return;
      A.hold(L, x - fx * 0.04, z - fz * 0.04, yaw); yield 0.4;
      const B = LP().play(n, "pullup"); B.p.bar = I.y - (p.y || 0) - 0.02; B.p.z = 0.04; B.p.k = 0; B.p.grab = 0;
      yield* A.ramp(L, 0.6, (k) => { B.p.grab = k; }); sfx("metal_hit", x, z, { y: 2.2, ref: 4, volume: 0.2, pitch: 1.4 });
      yield 0.25;
      const max = 4 + fit(n) * 11;
      for (let r = 0; r < max; r++) {
        const f = c01((r + 1) / max), h = f * f * f, top = r + 1 > max - 0.99 ? 0.62 : 1; B.p.strain = f;      // (the last one does not get there)
        yield* A.ramp(L, 0.62 + 1.1 * h, (k) => { B.p.k = top * c01(sm(k) - 0.08 * Math.sin(3 * PI * k) * h); });
        yield* A.ramp(L, 0.55, (k) => { B.p.k = top * (1 - sm(k)); });
        yield 0.06 + 0.5 * h;
      }
      yield* A.ramp(L, 0.35, (k) => { B.p.grab = 1 - k; }); sfx("land", x, z, { y: 0, ref: 4, volume: 0.35 });
      LP().stop(n); yield 0.3; A.unhold(L);
      if (!(yield* A.go(L, x - fx * 1.5, z - fz * 1.5, 0.8, yaw, 0.3))) return;
      if (fit(n) < 0.6) yield* breathe(n, 5);
      else { const B2 = LP().play(n, "stretch"); yield* A.ramp(L, 6, (k) => { B2.p.k = k; }); LP().stop(n); yield 0.35; }
      if (!S.when[A.blockId()] || A.raining()) return;
    }
  }
  function* dips(n, L, S) {
    const I = S.I, fx = Math.sin(I.yaw), fz = Math.cos(I.yaw), ax = I.x - fx * I.from, az = I.z - fz * I.from;
    for (let set = 0; set < 2; set++) {
      if (!(yield* A.go(L, ax, az, 1.15, I.yaw, 0.12))) return;
      yield* shift(L, I.x, I.z, I.yaw, 0.95);                                       // in between the bars
      const B = LP().play(n, "dip"); B.p.bar = I.y - (n.group.position.y || 0); B.p.w = I.w; B.p.k = 0; B.p.grab = 0;
      yield* A.ramp(L, 0.7, (k) => { B.p.grab = k; });
      const max = 5 + fit(n) * 12;
      for (let r = 0; r < max; r++) {
        const f = c01((r + 1) / max), h = f * f * f; B.p.strain = f;
        yield* A.ramp(L, 0.7, (k) => { B.p.k = sm(k); }); yield* A.ramp(L, 0.55 + 0.9 * h, (k) => { B.p.k = 1 - sm(k); });
        yield 0.05 + 0.4 * h;
      }
      yield* A.ramp(L, 0.6, (k) => { B.p.grab = 1 - k; }); sfx("land", I.x, I.z, { y: 0, ref: 4, volume: 0.3 });
      LP().stop(n); yield 0.35;
      yield* shift(L, ax - fx * 0.15, az - fz * 0.15, I.yaw, 1.0); A.unhold(L);
      yield* breathe(n, 4);
      if (!S.when[A.blockId()] || A.raining()) return;
    }
  }
  /* ---- A PAIR OF DUMBBELLS: off the rack, a set, back where they live ------
     Each is turned with the hand exactly as it lay in it when he took hold. */
  const _q = new THREE.Quaternion(), _v = new V3(), SIDE = ["r", "l"];
  const capOf = (n, s) => { const a = n.char.parts[s === "l" ? "la" : "ra"]; return a && a.userData.cap; };
  function inFists(n, I, rel) {
    for (let i = 0; i < 2; i++) { const c = capOf(n, SIDE[i]), m = I.parts[i]; if (!c || !LP().hold(n, SIDE[i], _v)) continue; c.getWorldQuaternion(_q); if (!rel[i]) rel[i] = _q.clone().invert().multiply(m.quaternion); m.position.copy(_v); m.quaternion.copy(_q).multiply(rel[i]); }
  }
  function* curls(n, L, S) {
    const I = S.I, mid = new V3((I.at[0][0] + I.at[1][0]) / 2, I.at[0][1], I.at[0][2]), w = Math.abs(I.at[1][0] - I.at[0][0]) / 2; let got = false, B = null, rel = [null, null];
    const toRack = () => { B = LP().play(n, "reach"); B.p.both = B.p.over = true; B.p.w = w; B.p.at = mid; B.p.low = 0.18; B.p.k = 0; };
    const carry = () => inFists(n, I, rel);
    try {
      if (!(yield* A.go(L, I.x, I.z + 0.76, 1.15, PI, 0.15))) return;
      yield* shift(L, I.x, I.z + 0.56, PI, 0.4);                                    // (facing the rack, his right hand is on the +x one)
      toRack(); yield* A.ramp(L, 0.6, (k) => { B.p.k = k; });
      got = true; B.after = carry; clank(I, 0.3);
      yield* A.ramp(L, 0.5, (k) => { B.p.k = 1 - k; });
      B = LP().play(n, "curl"); B.after = carry; B.p.k = 0;
      yield* shift(L, I.x, I.z + 1.15, PI, 0.8);
      const max = 8 + fit(n) * 10;
      for (let r = 0; r < max; r++) { const f = c01((r + 1) / max); B.p.side = r % 2 ? "l" : "r"; B.p.strain = f; yield* A.ramp(L, 1.25 + 0.7 * f * f * f, (k) => { B.p.k = k; }); yield 0.05; }
      yield 0.4; yield* shift(L, I.x, I.z + 0.56, PI, 0.8);
      toRack(); B.after = carry; yield* A.ramp(L, 0.55, (k) => { B.p.k = k; });
      B.after = null; got = false; racked(I); clank(I, 0.45);
      yield* A.ramp(L, 0.4, (k) => { B.p.k = 1 - k; });
    } finally { if (B) B.after = null; if (got) { racked(I); clank(I, 0.6); } }
  }

  /* ---- YOU UNDER THE BAR -----------------------------------------------------
     Lie down, press it off the hooks, and each rep is yours: it costs more than
     the last one and a rest at the top gives none of it back. When there is
     nothing left it comes down on you, unless you racked it or somebody is
     stood there. */
  const ME = { S: null, ph: "", k: 0, reps: 0, fp: false, tired: 0, at: 0, near: null, slow: 0, F0: 0 };
  function meLift(dt) {
    const P = CBZ.player, PR = CBZ.prisonPrompt; if (!P || !P.pos || !PR) return;
    ME.tired = Math.max(0, ME.tired - dt * (ME.S ? 0 : 0.02));                      // a set takes most of a minute to come back from
    if (!ME.S) {
      ME.near = null;
      if (P.dead || P._propSeat || CBZ.game.role === "cop" || P.stun > 0.3 || YOU.in) return;
      for (const S of A.spots) {
        if (S.kind !== "bench" || S.st.lift) continue;
        const I = S.I, dx = P.pos.x - I.x, dz = P.pos.z - (I.end + 0.1);
        if (dx * dx + dz * dz < 1.4) { ME.near = S; PR("iron-lift", "@prisonLift", "Lift", { at: { x: I.x, y: 0.8, z: I.end - 0.3 }, bind: true }); return; }
      }
      return;
    }
    const S = ME.S, I = S.I, st = S.st, me = A.meBody(), g = me.group;
    // hands on him, down, dead, or marched off: it is not his any more
    if (P.dead || (P.ko || 0) > 0 || (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld()) || Math.hypot(P.pos.x - I.x, P.pos.z - ME.F0) > 0.8) { meOff(true); return; }
    P.stun = Math.max(P.stun || 0, 0.12); P.pos.x = I.x; P.pos.z = ME.F0; if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    g.position.x = I.x; g.position.z = ME.F0; g.rotation.y = 0;
    const B = LP().play(me, "bench"); if (!B) { meOff(true); return; }
    if (!B.p.hook) layOut(B, I, ME.F0);
    const p = B.p, at = { x: I.x, y: 1.25, z: I.hz + 0.5 }, sp = st.spot && st.spot.ready ? st.spot : null;
    if (ME.ph === "down") {
      ME.k += dt; p.sit = c01(ME.k / 0.7); p.lie = c01((ME.k - 0.75) / 1.2); p.grab = c01((ME.k - 1.9) / 0.4);
      if (ME.k >= 2.4) { ME.ph = "off"; ME.k = 0; clank(I, 0.35); B.after = carryBar(I, st); }
    } else if (ME.ph === "off") { ME.k += dt / 0.6; p.rack = 1 - c01(ME.k); if (ME.k >= 1) { ME.ph = "top"; ME.k = 0; } }
    else if (ME.ph === "top") {
      ME.tired = Math.min(1.1, ME.tired + dt * 0.015); p.bar = 1 - 0.02 * Math.abs(Math.sin(A.clock() * 9)) * ME.tired; p.strain = ME.tired * 0.4;
      PR("iron-press", "@prisonPress", "Press", { at: at, bind: true, group: "iron", row: 0 });
      PR("iron-rack", "@prisonRack", "Rack it", { at: at, bind: true, key: "r", group: "iron", row: 1 });
    } else if (ME.ph === "rep") {
      const f = c01(ME.tired), h = f * f * f; ME.k += dt / (1.5 + 1.6 * h);
      const k = Math.min(1, ME.k); p.strain = f; p.tilt = 0.03 * h * Math.sin(PI * k);
      p.bar = k < 0.5 ? 1 - sm(k * 2) : c01(sm(k * 2 - 1) - 0.10 * h * Math.sin(PI * (k * 2 - 1)));
      if (ME.tired > 1 && k > 0.72) { ME.ph = "stuck"; ME.k = 0; ME.at = p.bar; if (sp) { sp.k = 1; say(sp.n, pick(["I got you. Push.", "Up. Up.", "All you."]), 1.4); } }
      else if (k >= 1) { ME.reps++; ME.ph = "top"; ME.k = 0; if (ME.reps === 8 && sp) say(sp.n, pick(["Strong.", "Okay. Okay.", "Two more."]), 1.6); }
    } else if (ME.ph === "stuck") {
      ME.k += dt; p.strain = 1;
      if (sp) { p.bar = c01(ME.at + (1 - ME.at) * sm(ME.k / 1.7) + Math.sin(ME.k * 20) * 0.01); if (ME.k > 1.7) { sp.k = 0; ME.ph = "rack"; ME.k = 0; } }
      else { p.bar = c01(ME.at + Math.sin(ME.k * 20) * 0.012 - Math.max(0, ME.k - 0.6) * 0.35); p.tilt = 0.05 * c01(ME.k); if (p.bar <= 0.01) { if (CBZ.hurtPlayer) CBZ.hurtPlayer(6); else P.hp = Math.max(1, (P.hp || 100) - 6); sfx("thud", I.x, I.hz, { y: 0.8, ref: 8, volume: 0.7 }); ME.ph = "rack"; ME.k = -0.8; ME.slow = 1; } }
    } else if (ME.ph === "rack") {
      ME.k += dt / (ME.slow ? 2.0 : 0.6);
      if (ME.slow) { if (ME.k > 0) p.bar = sm(ME.k); } else p.bar += (1 - p.bar) * Math.min(1, dt * 8);
      p.tilt *= 1 - Math.min(1, dt * 3); p.rack = c01(ME.slow ? ME.k * 2 - 1 : ME.k);
      if (ME.k >= 1) { ME.ph = "up"; ME.k = 0; ME.slow = 0; B.after = null; st.bar = null; racked(I); clank(I, 0.6); }
    } else if (ME.ph === "up") { ME.k += dt; p.strain = 0; p.grab = 1 - c01(ME.k / 0.3); p.lie = 1 - c01((ME.k - 0.2) / 1.1); p.sit = 1 - c01((ME.k - 1.35) / 0.65); if (ME.k >= 2) meOff(); }
  }
  function meOff(dropped) {
    const S = ME.S; if (!S) return; ME.S = null;
    const st = S.st, me = A.meBody(), B = me.char && LP().rec(me); if (B) B.after = null;
    if (st.lift === "me") st.lift = null; st.bar = null; racked(S.I); if (dropped && ME.ph !== "down" && ME.ph !== "up") clank(S.I, 0.8);
    LP().stop(me);
    if (ME.fp && CBZ.fpsApplyView) CBZ.fpsApplyView(true); ME.fp = false;
    // the man over you counted
    if (!dropped && ME.reps >= 8 && CBZ.addGangStanding && st.spot && st.spot.n.yardCar >= 0) CBZ.addGangStanding(st.spot.n.yardCar, 2);
  }
  CBZ.prisonLift = function () {
    const S = ME.near; if (!S || ME.S || S.st.lift) return;
    const I = S.I; ME.S = S; S.st.lift = "me"; ME.ph = "down"; ME.k = 0; ME.reps = 0; ME.slow = 0; ME.F0 = I.end + 0.42;
    CBZ.player.pos.x = I.x; CBZ.player.pos.z = ME.F0;
    ME.fp = !!(CBZ.fpsActive && CBZ.fpsActive()); if (ME.fp && CBZ.fpsApplyView) CBZ.fpsApplyView(false);
    // a man who knows the pile comes round the head of it
    if (S.st.spot) return;
    let best = null, bd = 10; for (const n of CBZ.npcs || []) { if (n._crowd || !n.group || !A.free(n) || fit(n) < 0.35) continue; const d = Math.hypot(n.group.position.x - I.x, n.group.position.z - I.hz); if (d < bd && A.reach(n, I.x + 1.35, I.hz - 0.75)) { bd = d; best = n; } }
    if (best) A.start(best, "spot", spotSet, S);
  };
  CBZ.prisonPress = function () { if (ME.S && ME.ph === "top") { ME.ph = "rep"; ME.k = 0; ME.tired += 0.088; } };
  CBZ.prisonRack = function () { if (ME.S && ME.ph === "top") { ME.ph = "rack"; ME.k = 0; } };

  /* ============================================================
     THE BALL
     ============================================================ */
  const R = 0.119, G = 9.81, RIM = 0.2335, TUBE = 0.009, DRAG = 0.02;
  const H = { x: -12.6, y: 3.05, z: 85.575, bz: 85.2175 };
  const B0 = { x0: -20.0, x1: -5.2, z0: 84.1, z1: 97.8 }, TOP = 7.0;               // the lines, and how far out is "out top"
  /* M: a man in it {n, L, team, in, here, act, k, skill, legs, ...}; YOU is one too */
  const YOU = { you: true, team: 0, in: false, here: false, act: "", k: 0, skill: 0.55, legs: 0, hand: "r", ph: 0, cd: 0, nag: 0, had: false };
  const court = { ball: null, men: [], team: [[], []], mode: "", score: [0, 0], last: -1, only: -1, top: false, live: false, wait: 0, net: 0, touched: 0 };
  const posOf = (M) => (M.you ? CBZ.player.pos : M.n.group.position);
  const bodyOf = (M) => (M.you ? A.meBody() : M.n);
  let ballMat = null;
  function makeBall() {
    if (!ballMat) {
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const x = cv.getContext("2d");
      x.fillStyle = "#b8602a"; x.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 1500; i++) { x.fillStyle = i % 2 ? "rgba(90,40,12,.25)" : "rgba(230,150,90,.18)"; x.fillRect(rnd() * 256, rnd() * 128, 1.5, 1.5); }
      x.strokeStyle = "#241a14"; x.lineWidth = 2.6; x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64);
      for (const q of [0, 128, 256]) { x.moveTo(q, 0); x.lineTo(q, 128); }
      x.stroke();
      for (const q of [64, 192]) { x.beginPath(); x.ellipse(q, 64, 34, 46, 0, 0, TAU); x.stroke(); }
      ballMat = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cv) });
    }
    const m = new THREE.Mesh(new THREE.SphereGeometry(R, 22, 16), ballMat);
    m.castShadow = true; m.userData.dynamic = true; m.userData.mover = true; A.root().add(m);
    return { mesh: m, p: new V3(H.x + 1.4, R, H.z + 1.6), v: new V3(), st: "loose", who: null, by: null, to: null, t: 0, shot: false, made: false, iron: 0, floor: 0, rimT: 0 };
  }
  function bump(b, n, e) { const vn = b.v.dot(n); if (vn < 0) b.v.addScaledVector(n, -(1 + e) * vn); return -vn; }
  const _cols = [], _n = new V3();
  /* one slice of its flight. The ring is a thin steel hoop: the ball meets the
     nearest point of it, so front iron, back iron, a rattle and a clean drop
     are all the same three lines. */
  function flight(b, dt) {
    const p = b.p, v = b.v;
    v.y -= G * dt; v.multiplyScalar(1 - DRAG * dt * v.length());
    const y0 = p.y; p.addScaledVector(v, dt);
    const dx = p.x - H.x, dz = p.z - H.z, h = Math.hypot(dx, dz);
    if (Math.abs(p.y - H.y) < R + 0.03 && h > 0.02 && h < RIM + R + 0.05) {
      _n.set(dx - dx / h * RIM, p.y - H.y, dz - dz / h * RIM); const d = _n.length();
      if (d < R + TUBE && d > 1e-4) { _n.multiplyScalar(1 / d); p.addScaledVector(_n, R + TUBE - d); const hit = bump(b, _n, 0.58); b.iron = 1; if (hit > 0.2 && b.rimT <= 0) { b.rimT = 0.12; sfx("metal_hit", H.x, H.z, { y: H.y, ref: 11, volume: Math.min(0.55, 0.12 + hit * 0.07), pitch: 1.15 }); } }
    }
    // through it, and the cords have it for a moment
    if (y0 >= H.y && p.y < H.y && h < RIM - 0.06) { b.made = true; v.x *= 0.25; v.z *= 0.25; v.y *= 0.62; court.net = 1; sfx("cloth", H.x, H.z, { y: 3, ref: 9, volume: 0.5, pitch: 1.5 }); }
    if (b.made && p.y < H.y && p.y > H.y - 0.42 && h < RIM + 0.1) { v.x -= dx * 9 * dt; v.z -= dz * 9 * dt; v.y = Math.max(v.y, -3.4); }
    // the board
    if (Math.abs(p.x - H.x) < 0.92 + R && p.y > 2.9 - R && p.y < 3.97 + R && p.z < H.bz + R) {
      _n.set(p.x - Math.max(H.x - 0.92, Math.min(H.x + 0.92, p.x)), p.y - Math.max(2.9, Math.min(3.97, p.y)), p.z - Math.max(H.bz - 0.045, Math.min(H.bz, p.z))); const d = _n.length();
      if (d < R && d > 1e-4) { _n.multiplyScalar(1 / d); p.addScaledVector(_n, R - d); const hit = bump(b, _n, 0.68); b.iron = 1; if (hit > 0.4 && b.rimT <= 0) { b.rimT = 0.12; sfx("thud", H.x, H.bz, { y: 3.4, ref: 9, volume: 0.45, pitch: 1.1 }); } }
    }
    // the ground
    if (p.y < R) {
      p.y = R; const vy = -v.y;
      if (vy > 0.55) { v.y = vy * 0.76; v.x *= 0.93; v.z *= 0.93; if (vy > 1.1) sfx("thud", p.x, p.z, { y: 0, ref: 9, volume: Math.min(0.6, vy * 0.09), pitch: 1.55, gap: 0.05 }); b.floor++; }
      else { v.y = 0; const k = Math.exp(-0.55 * dt); v.x *= k; v.z *= k; if (v.x * v.x + v.z * v.z < 0.01) v.x = v.z = 0; }
    }
  }
  // everything else in the yard that is solid
  function walls(b) {
    if (!CBZ.queryCollidersNear) return;
    const p = b.p; const L = CBZ.queryCollidersNear(p.x, p.z, 0.7, _cols) || _cols;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], y0 = c.y0 == null ? 0 : c.y0, y1 = c.y1 == null ? 4 : c.y1; if (p.y > y1 + R || p.y < y0 - R) continue;
      _n.set(p.x - Math.max(c.minX, Math.min(c.maxX, p.x)), p.y - Math.max(y0, Math.min(y1, p.y)), p.z - Math.max(c.minZ, Math.min(c.maxZ, p.z))); let d = _n.length();
      if (d >= R) continue;
      if (d < 1e-4) {                                                               // its middle is inside: out by the nearest side
        const l = p.x - c.minX, r = c.maxX - p.x, f = p.z - c.minZ, k = c.maxZ - p.z, m = Math.min(l, r, f, k);
        if (m === l) { _n.set(-1, 0, 0); p.x = c.minX - R; } else if (m === r) { _n.set(1, 0, 0); p.x = c.maxX + R; } else if (m === f) { _n.set(0, 0, -1); p.z = c.minZ - R; } else { _n.set(0, 0, 1); p.z = c.maxZ + R; }
      } else { _n.multiplyScalar(1 / d); p.addScaledVector(_n, R - d); }
      if (bump(b, _n, 0.6) > 1) sfx("thud", p.x, p.z, { y: p.y, ref: 7, volume: 0.3, pitch: 1.3 });
    }
  }
  function loose(b, x, y, z, by) { b.st = "loose"; b.who = null; b.to = null; b.shot = false; b.t = 0; b.by = by || b.by; b.v.set(x || 0, y || 0, z || 0); }
  function ballStep(dt) {
    const b = court.ball; b.t += dt; b.rimT -= dt; court.touched += dt;
    if (b.st !== "held") {
      const left = Math.min(dt, 0.1), n = Math.max(1, Math.ceil(left / 0.004));
      if (b.p.y > R + 1e-3 || b.v.lengthSq() > 1e-4) {
        for (let i = 0; i < n; i++) flight(b, left / n);
        walls(b);
        b.mesh.rotation.x += b.v.z / R * dt * 0.6; b.mesh.rotation.z -= b.v.x / R * dt * 0.6;
      }
      if (b.shot && (b.made ? b.p.y < 2.55 : b.p.y < 1.6)) shotOver(b);
      if (b.floor > 0) { b.made = false; if (b.st === "air") { b.st = "loose"; b.to = null; } }
      // kicked away and nobody went for it: back on the court once you are not looking for it
      if (court.touched > 40 && b.st === "loose" && !inside(b.p, 0.6) && !A.close(b.p.x, b.p.z, 18) && !A.close(H.x, H.z + 5, 18)) { b.p.set(H.x + 1.4, R, H.z + 1.6); b.v.set(0, 0, 0); court.touched = 0; }
    }
    b.mesh.position.copy(b.p);
    const net = CBZ.prisonHoop.net;
    if (net && court.net > 0) { court.net = Math.max(0, court.net - dt * 2.2); const k = court.net; net.scale.y = 1 - 0.32 * k * Math.abs(Math.cos(k * 14)); net.scale.x = net.scale.z = 1 + 0.12 * k * Math.sin(k * 16); }
  }
  const inside = (p, m) => p.x > B0.x0 - m && p.x < B0.x1 + m && p.z > B0.z0 - m && p.z < B0.z1 + m;
  /* the throw that would drop in the middle of the ring from there: an arc high
     enough to come down through it, its speed found by throwing it (drag and
     all) until it lands there. Then his hands' error goes on it. */
  function reachOf(s, a, dy) { let x = 0, y = 0, vx = s * Math.cos(a), vy = s * Math.sin(a); for (let i = 0; i < 400; i++) { vy -= G * 0.008; const k = 1 - DRAG * 0.008 * Math.hypot(vx, vy); vx *= k; vy *= k; const y0 = y; x += vx * 0.008; y += vy * 0.008; if (vy < 0 && y <= dy) return y0 > dy ? x - vx * 0.008 * (dy - y) / (y0 - y) : 0; } return x; }
  function throwAt(from, err, out) {
    const dx = H.x - from.x, dz = H.z - from.z, d = Math.max(0.12, Math.hypot(dx, dz)), dy = H.y - from.y;
    const a = Math.min(1.36, Math.atan2(dy, d) * 0.5 + PI / 4 + 0.06); let s = Math.sqrt(G * d * d / (2 * Math.cos(a) * Math.cos(a) * Math.max(0.02, d * Math.tan(a) - dy)));
    for (let i = 0; i < 6; i++) { const e = d - reachOf(s, a, dy); if (Math.abs(e) < 0.004) break; s *= 1 + 0.5 * Math.max(-0.4, Math.min(0.4, e / d)); }
    const yaw = Math.atan2(dx, dz) + gauss() * err * 0.75, sp = s * (1 + gauss() * err * 0.62);
    return out.set(Math.sin(yaw) * Math.cos(a) * sp, Math.sin(a) * sp, Math.cos(yaw) * Math.cos(a) * sp);
  }
  function gauss() { return (rnd() + rnd() + rnd() - 1.5) * 1.15; }
  function lob(from, x, y, z, t, out) { return out.set((x - from.x) / t, (y - from.y) / t + G * t / 2, (z - from.z) / t); }

  /* ---- THE GAME ------------------------------------------------------------ */
  const SPOTS = [[0, 5.9], [-3.9, 4.6], [3.9, 4.6], [-5.4, 1.6], [5.4, 1.6], [-2.1, 2.6], [2.1, 2.6], [0, 3.9]];
  const hoopD = (p) => Math.hypot(p.x - H.x, p.z - H.z), yawTo = (p, x, z) => Math.atan2(x - p.x, z - p.z);
  const near = { M: null, d: 0 };
  // the man in it nearest a spot; team -1 anybody, else only that side
  function nearest(x, z, team, not) {
    near.M = null; near.d = 1e9; const L = court.men;
    for (let i = 0; i < L.length; i++) { const M = L[i]; if (!M.in || M === not || (team >= 0 && M.team !== team)) continue; const q = posOf(M), d = Math.hypot(q.x - x, q.z - z); if (d < near.d) { near.d = d; near.M = M; } }
    return near;
  }
  const NUM = ["nothing", "one", "two", "three", "four", "five"];
  function call(t) { const a = NUM[court.score[t]], b = NUM[court.score[1 - t]]; return a.charAt(0).toUpperCase() + a.slice(1) + (a === b ? " all." : " " + b + "."); }
  function voice(t) { for (const M of court.team[t]) if (!M.you) return M.n; return null; }
  function lineUp() {
    const men = court.men.filter((M) => M.here), k = men.length >= 6 ? 6 : men.length >= 4 ? 4 : men.length >= 2 ? 2 : 1;
    // who has sat longest plays; the sides are picked best first, turn about
    men.sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0) || a.sat - b.sat || a.t0 - b.t0);
    for (const M of court.men) { M.in = false; M.act = M.you ? "" : null; }
    court.team[0].length = court.team[1].length = 0;
    men.slice(0, k).sort((a, b) => b.skill - a.skill).forEach((M, i) => { M.in = true; M.team = i % 4 === 0 || i % 4 === 3 ? 0 : 1; court.team[M.team].push(M); M.at = null; });
    court.score[0] = court.score[1] = 0; court.last = -1; court.only = -1; court.live = true; court.mode = k === 1 ? "alone" : "game"; court.top = k > 1;
    const b = court.ball; if (b.who && !b.who.in && !b.who.you) loose(b);
  }
  function stopGame(wait) { court.live = false; court.wait = wait; }
  function give(M) {
    const b = court.ball; b.st = "held"; b.who = M; b.by = M; b.to = null; b.shot = b.made = false; b.iron = b.floor = 0; b.t = 0; court.touched = 0; court.only = -1;
    M.think = 0.25 + rnd() * 0.4; M.holdT = 0; M.ph = 0.85;
    if (M.in && court.last !== M.team) { court.top = court.mode === "game"; court.last = M.team; }
    if (M.act !== "grab" && M.act !== "board") M.act = M.you ? "" : null;
  }
  function shotOver(b) {
    b.shot = false; const by = b.by;
    if (b.made) {
      if (by && by.in && court.live && court.mode === "game") {
        if (by.offTop) { const w = voice(1 - by.team); if (w) say(w, pick(["Take it out first.", "Doesn't count. Clear it."]), 1.8); court.only = 1 - by.team; court.last = -1; return; }
        const t = by.team; court.score[t]++;
        if (court.score[t] >= 5) { gameOver(t); return; }
        const w = voice(t) || voice(1 - t); if (w) say(w, call(voice(t) ? t : 1 - t), 1.6);
        court.only = 1 - t; court.last = -1;                                        // loser's ball
      } else if (by === YOU) { nearest(b.p.x, b.p.z, -1, YOU); if (near.M && rnd() < 0.7) say(near.M.n, pick(["Okay.", "Lucky.", "He can shoot."]), 1.6); }
    } else if (by && !b.iron && by.in && court.mode === "game" && rnd() < 0.6) { const w = voice(1 - by.team); if (w) say(w, pick(["Air ball.", "Nothing but air."]), 1.4); }
  }
  function gameOver(t) {
    const w = voice(t), l = voice(1 - t); if (w) say(w, pick(["Game.", "That's five.", "Who's next?"]), 2); if (l && rnd() < 0.6) say(l, pick(["Run it back.", "One more.", "My legs are gone."]), 2);
    if (YOU.in && YOU.team === t && CBZ.addGangStanding) for (const M of court.team[t]) if (!M.you && M.n.yardCar >= 0) { CBZ.addGangStanding(M.n.yardCar, 1); break; }
    for (const M of court.men) if (M.in && !M.you) { M.games++; M.act = null; A.unhold(M.L); if (M.team !== t) M.sat = court.sat = (court.sat || 0) + 1; M.legs = Math.min(1, M.legs + 0.15); }
    stopGame(5);
  }
  function leave(M) {
    const i = court.men.indexOf(M); if (i < 0) return; court.men.splice(i, 1);
    const b = court.ball; if (b && b.who === M && !M.you) loose(b); if (b && b.to === M) b.to = null;
    if (M.in) { M.in = false; const T = court.team[M.team], k = T.indexOf(M); if (k >= 0) T.splice(k, 1); stopGame(1.2); }
    M.here = false;
  }
  function courtTick(dt) {
    if (!CBZ.prisonHoop) return;
    if (!court.ball) court.ball = makeBall();
    const men = court.men; let here = 0;
    for (let i = men.length - 1; i >= 0; i--) { const M = men[i]; if (!M.you && (!M.n._life || M.n._life !== M.L)) leave(M); else if (M.here) here++; }
    court.wait -= dt;
    if (!court.live && court.wait <= 0 && here) lineUp();
    // somebody turned up while a man was shooting around, or enough for bigger sides
    if (court.live && court.mode === "alone" && here > 1 && court.ball.st !== "air") lineUp();
    for (let i = 0; i < men.length; i++) if (men[i].here && !men[i].you) play(men[i], dt);
    meBall(dt);
    ballStep(dt);
  }
  function move(M, x, z, sp, face, far) {
    const m = far || 0; x = Math.max(B0.x0 - m, Math.min(B0.x1 + m, x)); z = Math.max(B0.z0 - m, Math.min(B0.z1 + m, z));
    A.walk(M.L, x, z, sp * (1 - 0.35 * M.legs), face, 0.22); M.L.stuck = 0;
    M.legs = c01(M.legs + M.dt * (sp > 2.4 ? 0.010 : -0.02));
  }
  function pose(M, name) { return LP().play(bodyOf(M), name); }
  function play(M, dt) {
    M.dt = dt; M.cd -= dt;
    const n = M.n, p = n.group.position, b = court.ball;
    if (M.act) { ACT[M.act](M, dt, b, p); return; }                                 // an act runs to its end
    if (!M.in || !court.live) {
      // on the side, or getting his wind between games
      if (b.who === M) loose(b);
      if (!court.live && M.in) { A.halt(M.L, null); M.legs = c01(M.legs - dt * 0.05); if (M.legs > 0.35) pose(M, "blown"); else LP().stop(n); return; }
      LP().stop(n); M.legs = c01(M.legs - dt * 0.05);
      move(M, B0.x1 - 0.2, 88 + court.men.indexOf(M) * 1.5, 1.1, -HALF); return;
    }
    if (b.who === M) { withBall(M, dt, b, p); return; }
    if (!b.who) { if (chase(M, dt, b, p)) return; LP().stop(n); }
    const o = b.who, op = o ? posOf(o) : null;
    if (o && (!o.in || o.team !== M.team)) { defend(M, dt, b, p, o, op); return; }
    // no ball: get open, and be somewhere else than he is
    LP().stop(n);
    M.cut -= dt;
    if (M.cut <= 0 || !M.at) {
      M.cut = 2.2 + rnd() * 2.5; let bs = -1e9;
      for (const s of SPOTS) { const x = H.x + s[0], z = H.z + s[1]; let v = rnd() * 1.4; if (op) v += Math.min(4, Math.hypot(x - op.x, z - op.z)) * 0.8; if (nearest(x, z, 1 - M.team).M) v += Math.min(3, near.d) * 0.7; if (v > bs) { bs = v; M.at = [x, z]; } }
    }
    const far = Math.hypot(M.at[0] - p.x, M.at[1] - p.z); move(M, M.at[0], M.at[1], far > 2.5 ? 2.9 : 1.6, op ? yawTo(p, op.x, op.z) : yawTo(p, H.x, H.z));
  }
  // nobody has it. True when it is his to go and get
  function chase(M, dt, b, p) {
    const n = M.n, d = Math.hypot(b.p.x - p.x, b.p.z - p.z), pass = b.st === "air" && !b.shot;
    if (court.only >= 0 && court.only !== M.team) return false;                     // (it went in: the other side takes it out)
    if (M.cd <= 0 && b.t > 0.12 && !b.made) {
      if (b.p.y > 0.75 && b.p.y < 1.5 && d < 0.75) { sfx("hit", b.p.x, b.p.z, { y: 1, ref: 5, volume: 0.2, pitch: 1.4 }); give(M); return true; }
      if (b.iron && b.v.y < 0 && d < 0.95 && b.p.y > 1.9 && b.p.y < 2.9) { M.act = "board"; M.k = 0; return true; }
    }
    if (M.cd <= 0 && b.st === "loose" && b.p.y <= 0.75 && d < 0.72 && b.v.lengthSq() < 49) { M.act = "grab"; M.k = 0; return true; }
    // the two nearest where it is coming down, one a side
    const t = b.p.y > 0.5 ? Math.max(0, (b.v.y + Math.sqrt(Math.max(0, b.v.y * b.v.y + 2 * G * (b.p.y - 0.9)))) / G) : 0.25, lx = b.p.x + b.v.x * t * 0.9, lz = b.p.z + b.v.z * t * 0.9;
    if (!(pass && b.to === M) && nearest(lx, lz, court.mode === "game" ? M.team : -1).M !== M) return false;
    // over the fence line or among the tables: only if there is a way to it
    if (!inside(b.p, 0.5) && (M.noWay > A.clock() || !A.reach(n, b.p.x, b.p.z))) { if (!(M.noWay > A.clock())) M.noWay = A.clock() + 3; return false; }
    if (b.shot && hoopD(p) < 3.2) { const B = pose(M, "guard"); B.p.up = Math.min(0.55, (B.p.up || 0) + dt * 2); B.p.crouch = 0; B.p.jump = 0; } else LP().stop(n);
    move(M, lx, lz, b.shot && !b.iron ? 1.9 : inside(b.p, 0.5) ? 3.3 : 2.3, null, 14);
    return true;
  }
  /* between his man and the ring, hands up, tighter on the one with the ball */
  function defend(M, dt, b, p, o, op) {
    const mates = court.team[M.team], opp = court.team[1 - M.team]; let man = o, i = mates.indexOf(M);
    if (o.in) {
      // the man on the ball is whoever is nearest it; the rest take who is left
      if (nearest(op.x, op.z, M.team).M !== M) { man = null; const on = near.M; let j = 0; for (const q of mates) { if (q === on) continue; if (q === M) break; j++; } let c = 0; for (const q of opp) { if (q === o) continue; if (c++ === j) man = q; } man = man || o; }
    } else if (nearest(op.x, op.z, -1).M !== M) { LP().stop(M.n); move(M, H.x + (i - 0.5) * 2.4, H.z + 2.2, 1.3, yawTo(p, op.x, op.z)); return; }      // (a stranger has their ball: one goes and stands in front of him)
    const q = posOf(man), dh = hoopD(q) || 1, gap = man === o ? (dh > 6 ? 1.5 : 0.95) : 1.6;
    const tx = q.x + (H.x - q.x) / dh * gap, tz = q.z + (H.z - q.z) / dh * gap, far = Math.hypot(tx - p.x, tz - p.z);
    move(M, tx, tz, far > 1.5 ? 3.2 : 2.1, yawTo(p, op.x, op.z));
    if (dh < 9 && far < 2.2) { const B = pose(M, "guard"); B.p.crouch = 0; B.p.jump = 0; B.p.up = Math.max(0, (B.p.up || 0) - dt * 3); } else LP().stop(M.n);
    if (man !== o || M.cd > 0) return;
    // he goes up: go up with him, a beat late
    if (o.act === "shoot" && o.k > 0.30 && o.k < 0.6 && far < 1.4) { M.cd = 1.2; M.wait = 0.03 + 0.18 * (1 - M.skill) * rnd(); M.act = "contest"; M.k = 0; return; }
    // a hand at the dribble. It takes a fifth of a second to get there, so a man who
    // can play goes as it leaves the palm and one who cannot goes when he sees it low
    const sees = o.ph < 0.12 ? M.skill > 0.5 : b.p.y < 0.45 && M.skill <= 0.5 + (M.wild || 0);
    if (o.in && !o.act && sees && Math.hypot(b.p.x - p.x, b.p.z - p.z) < 1.0) { M.cd = 2.6 + rnd() * 3 - M.skill; M.wild = rnd() * 0.6; if (rnd() < 0.35 + (M.skill - o.skill) * 0.5) { M.act = "poke"; M.k = 0; } }
  }
  /* did that hand get to it? The ball has to be down by the ground, within an
     arm of the thief, and on the thief's side of the man's own body. */
  function pokeAt(b, o, p, reach) {
    if (!o || b.who !== o || b.p.y > 0.5) return false;
    const q = posOf(o), d = Math.hypot(b.p.x - p.x, b.p.z - p.z); return d < reach && d < Math.hypot(q.x - p.x, q.z - p.z) + 0.05;
  }
  function knock(b, o, p, by) { const q = posOf(o), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, sx = (q.z - p.z) / l, sz = -(q.x - p.x) / l, s = (b.p.x - q.x) * sx + (b.p.z - q.z) * sz > 0 ? 1 : -1; loose(b, sx * s * 2.4 + (p.x - q.x) * 0.8, 1.3, sz * s * 2.4 + (p.z - q.z) * 0.8, by); o.cd = 0.7; sfx("hit", b.p.x, b.p.z, { y: 0.6, ref: 6, volume: 0.35, pitch: 1.3 }); }
  // walking it up: the ball lives between his palm and the floor
  function dribble(M, dt, b, p, sp, pal) {
    const T = sp > 2 ? 0.50 : 0.62, s = M.hand || "r", u0 = M.ph, u = M.ph = (M.ph + dt / T) % 1, top = 0.92;
    let y; if (u < 0.36) { const k = u / 0.36; y = mix(top, R, k * (0.55 + 0.45 * k)); } else if (u < 0.80) { const k = (u - 0.36) / 0.44; y = mix(R, top, 1 - (1 - k) * (1 - k)); } else y = top + 0.035 * Math.sin(PI * (u - 0.8) / 0.2);
    if (u0 < 0.36 && u >= 0.36) sfx("thud", b.p.x, b.p.z, { y: 0, ref: 10, volume: 0.42, pitch: 1.55, gap: 0.05 });
    if (pal) { const B = pose(M, "dribble"); B.p.side = s; B.p.hand = u < 0.36 ? 1 - u / 0.36 * 0.9 : u < 0.8 ? 0.1 + 0.75 * sm((u - 0.36) / 0.44) : 1; }
    const r = bodyOf(M).group.rotation.y, side = (s === "r" ? -1 : 1) * 0.33, f = 0.34 + sp * 0.035;
    const x = p.x + Math.cos(r) * side + Math.sin(r) * f, z = p.z - Math.sin(r) * side + Math.cos(r) * f, k = Math.min(1, dt * 18);
    b.p.x += (x - b.p.x) * k; b.p.z += (z - b.p.z) * k; b.p.y = (p.y || 0) + y; b.mesh.rotation.x += dt * 7;
  }
  const speedOf = (M) => { const m = M.n._mv; return m ? Math.hypot(m.vx || 0, m.vz || 0) : 1; };
  const _hp = new V3();
  function inBoth(M, b, dt, rate) { const B = pose(M, "holdball"); LP().world(B, 0, B.p.y || 1.18, B.p.z || 0.3, _hp); b.p.lerp(_hp, Math.min(1, dt * (rate || 16))); return B; }
  function withBall(M, dt, b, p) {
    const d = hoopD(p), foe = nearest(p.x, p.z, 1 - M.team).M, open = court.mode === "alone" || !foe ? 9 : near.d, go = (x, z, sp) => { dribble(M, dt, b, p, speedOf(M), true); move(M, x, z, sp, null); };
    M.holdT += dt; M.think -= dt;
    if (court.top) {                                                                 // out top first, after a change of hands
      if (d > TOP - 0.5) { court.top = false; M.think = 0.3; M.holdT = 0; }
      go(H.x + (p.x > H.x ? 1 : -1) * Math.min(2, Math.abs(p.x - H.x)), H.z + TOP + 0.4, 2.6); return;
    }
    if (court.mode === "alone") {
      if (!M.at) { const s = pick(SPOTS); M.at = [H.x + s[0] + rnd() - 0.5, H.z + s[1] + rnd() * 0.6]; }
      if (Math.hypot(M.at[0] - p.x, M.at[1] - p.z) > 0.5 && M.holdT < 12) { go(M.at[0], M.at[1], 1.9); M.think = 0; return; }
      A.halt(M.L, yawTo(p, H.x, H.z)); inBoth(M, b, dt);
      if (M.think < -0.9 - trait(M.n, 83)) { M.at = null; M.act = "shoot"; M.k = 0; }
      return;
    }
    if (M.think <= 0) {
      M.think = 0.28 + rnd() * 0.25;
      // how good a look is it, for him, from here, with that man there; and has somebody a better one
      const late = c01((M.holdT - 2.5) / 4), look = (M.skill * 0.5 + 0.55 - Math.max(0, d - 2) * 0.085) * mix(0.35, 1, c01((open - 0.6) / 1.4));
      let mate = null, mv = 0;
      for (const o of court.team[M.team]) {
        if (o === M || o.act) continue; const q = posOf(o), od = hoopD(q), f = nearest(q.x, q.z, 1 - M.team).M ? near.d : 4;
        const v = (o.skill * 0.5 + 0.5 - Math.max(0, od - 2) * 0.10) * mix(0.3, 1, c01((f - 0.7) / 1.6)) * (lane(p, q, M.team) ? 1 : 0.25); if (v > mv) { mv = v; mate = o; }
      }
      if (look > 0.56 - 0.36 * late || M.holdT > 8) { M.act = "shoot"; M.k = 0; return; }
      if (mate && mv > look + 0.05 && mv > 0.36 && M.holdT > 0.6) { M.act = "pass"; M.k = 0; M.to = mate; return; }
      // take him: at the ring, round whichever side he is not on, the ball in the far hand
      const a = Math.atan2(p.x - H.x, p.z - H.z), fq = foe && posOf(foe), sgn = fq ? (Math.sin(Math.atan2(fq.x - H.x, fq.z - H.z) - a) > 0 ? -1 : 1) : 1; M.hand = sgn > 0 ? "l" : "r";
      const nr = Math.max(1.5, d - 2.0), na = a + sgn * (open < 1.6 ? 0.6 : 0.2); M.at = [H.x + Math.sin(na) * nr, H.z + Math.max(0.5, Math.cos(na) * nr)];
    }
    // a man in his road slows him to a shove; past him, he goes
    const fp = foe && open < 0.95 ? posOf(foe) : null, l = M.at ? Math.hypot(M.at[0] - p.x, M.at[1] - p.z) || 1 : 1;
    const shut = fp && M.at && ((fp.x - p.x) * (M.at[0] - p.x) + (fp.z - p.z) * (M.at[1] - p.z)) / l > 0.45;
    if (M.at) go(M.at[0], M.at[1], shut ? 1.2 : open < 1.4 ? 2.9 : 2.2); else { dribble(M, dt, b, p, 0, true); A.halt(M.L); }
  }
  // is the way from one man to another open
  function lane(a, q, team) { const dx = q.x - a.x, dz = q.z - a.z, l2 = dx * dx + dz * dz || 1; for (const o of court.team[1 - team]) { const p = posOf(o), t = c01(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2); if (t > 0.08 && Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z) < 0.7) return false; } return true; }
  // the ball from his belt, down with his knees, up past his face and off his fingers
  function carryUp(g, b, k, jump) {
    const r = g.rotation.y, e = sm((k - 0.42) / 0.34), dip = Math.sin(PI * c01(k / 0.6)) * (1 - e);
    const y = 1.12 - 0.13 * dip + 1.03 * e + jump, f = 0.32 - 0.12 * e, sx = -0.06 * e;
    _hp.set(g.position.x + Math.cos(r) * sx + Math.sin(r) * f, (g.position.y || 0) + y, g.position.z - Math.sin(r) * sx + Math.cos(r) * f);
    b.p.lerp(_hp, k < 0.2 ? 0.35 : 1);
  }
  const hop = (k, h) => Math.max(0, Math.sin(PI * c01((k - 0.52) / 0.48))) * h;
  /* the nearest man against him as it leaves his hand: how far off, and is his
     hand over the ball. A man up on his toes with both arms up has 2.15 m of
     reach and whatever he jumped. */
  const press = { d: 9, block: null };
  function pressure(M, b, p) {
    press.d = 9; press.block = null; if (court.mode !== "game" || !M.in) return press;
    for (const o of court.team[1 - M.team]) {
      const q = posOf(o), up = o.you ? ((CBZ.player.pos.y || 0) > 0.12 ? 0.9 : 0.3) : o.act === "contest" ? sm(o.k * 3) : 0.15, d = Math.hypot(q.x - p.x, q.z - p.z) - 0.35 * up; if (d < press.d) press.d = d;
      if (up > 0.8 && Math.hypot(q.x - b.p.x, q.z - b.p.z) < 0.78 && 2.15 + (o.you ? q.y || 0 : o.j || 0) > b.p.y - 0.06) press.block = o;
    }
    return press;
  }
  // off his fingers, or into the hand that was there
  function release(M, b, p, err) {
    const q = pressure(M, b, p);
    if (q.block) { const o = posOf(q.block); b.floor = 0; b.iron = 0; loose(b, (p.x - o.x) * 2 + rnd() - 0.5, 1.5, (p.z - o.z) * 2.4 + 1, q.block); court.touched = 0; sfx("punch", b.p.x, b.p.z, { y: 2.2, ref: 8, volume: 0.4, pitch: 1.2 }); if (!q.block.you && rnd() < 0.6) say(q.block.n, pick(["Get that out of here.", "Not in here.", "No."]), 1.4); return false; }
    throwAt(b.p, err + 0.075 * c01((1.3 - q.d) / 0.9), b.v);
    b.st = "air"; b.who = null; b.to = null; b.by = M; b.shot = true; b.made = false; b.iron = b.floor = 0; b.t = 0; court.touched = 0; M.offTop = court.top && court.mode === "game" && M.in;
    return true;
  }
  const ACT = {
    shoot: function (M, dt, b, p) {
      const n = M.n, d = hoopD(p);
      if (M.k === 0) { A.hold(M.L, p.x, p.z, yawTo(p, H.x, H.z)); M.gone = false; sfx("step", p.x, p.z, { ref: 4, volume: 0.3 }); }
      M.k += dt / 0.80; const k = Math.min(1, M.k), jump = hop(k, 0.30 - 0.12 * M.legs), B = pose(M, "shoot"); B.p.k = k; B.p.jump = jump;
      if (b.who === M) { carryUp(n.group, b, k, jump); B.p.at = b.p; if (k >= 0.79) { release(M, b, p, 0.018 + 0.0036 * d + 0.030 * (1 - M.skill) + 0.02 * M.legs); M.cd = 0.5; } }
      else if (k < 0.79) { M.act = null; A.unhold(M.L); LP().stop(n); return; }      // knocked away from him on the way up
      else B.p.at = null;
      if (M.k >= 1.15) { A.unhold(M.L); M.act = null; LP().stop(n); sfx("land", p.x, p.z, { ref: 4, volume: 0.2 }); }
    },
    pass: function (M, dt, b, p) {
      const o = M.to; if (!o || !o.in || b.who !== M) { M.act = null; return; }
      const q = posOf(o); A.halt(M.L, yawTo(p, q.x, q.z)); M.k += dt / 0.34; const B = inBoth(M, b, dt, 22); B.p.k = sm(M.k);
      if (M.k >= 0.9) { feed(b, M, o); M.act = null; M.cd = 0.6; M.cut = 0; LP().stop(M.n); }
    },
    // bent for it on the ground
    grab: function (M, dt, b, p) {
      if (b.who && b.who !== M) { M.act = null; A.unhold(M.L); LP().stop(M.n); return; }
      if (M.k === 0) A.hold(M.L, p.x, p.z, yawTo(p, b.p.x, b.p.z));
      M.k += dt / 0.55; const B = pose(M, "reach"); B.p.both = true; B.p.w = R; B.p.low = 0.9; B.p.grip = "plant"; B.p.at = b.p; B.p.k = M.k < 0.5 ? M.k * 2 : Math.max(0, 2 - M.k * 2);
      if (!b.who && M.k > 0.42) { if (Math.hypot(b.p.x - p.x, b.p.z - p.z) < 1.0 && b.p.y < 1.2) give(M); else { M.act = null; A.unhold(M.L); LP().stop(M.n); return; } }
      if (b.who === M) { LP().world(B, 0, mix(0.35, 1.18, sm(M.k * 2 - 1)), 0.34, _hp); b.p.lerp(_hp, Math.min(1, dt * 14)); }
      if (M.k >= 1) { M.act = null; A.unhold(M.L); }
    },
    contest: function (M, dt, b, p) {
      M.wait -= dt; if (M.wait > 0) return;
      if (M.k === 0) A.hold(M.L, p.x, p.z, yawTo(p, b.p.x, b.p.z));
      M.k += dt / 0.62; const B = pose(M, "guard"); M.j = Math.max(0, Math.sin(PI * c01((M.k - 0.15) / 0.85))) * (0.2 + 0.18 * M.skill); B.p.up = sm(M.k * 3); B.p.crouch = 1; B.p.jump = M.j;
      if (M.k >= 1) { M.act = null; M.j = 0; A.unhold(M.L); sfx("land", p.x, p.z, { ref: 4, volume: 0.25 }); }
    },
    // a hand down at the bounce, and the ball is there or it is not
    poke: function (M, dt, b, p) {
      M.k += dt / 0.36; const s = Math.cos(M.n.group.rotation.y) * (b.p.x - p.x) - Math.sin(M.n.group.rotation.y) * (b.p.z - p.z) > 0 ? "l" : "r", B = pose(M, "reach");
      A.halt(M.L, yawTo(p, b.p.x, b.p.z)); B.p.side = M.k < 0.1 ? s : B.p.side || s; B.p.grip = "open"; B.p.low = 0.35; B.p.at = M.pt || (M.pt = new V3()); if (M.k < 0.5) M.pt.copy(b.p); B.p.k = Math.sin(PI * c01(M.k));
      if (M.k >= 0.5 && !M.tried) { M.tried = true; const o = b.who; if (o && o.in && o.team !== M.team && pokeAt(b, o, p, 0.72)) knock(b, o, p, M); else if (o && !o.you) o.hand = o.hand === "r" ? "l" : "r"; }
      if (M.k >= 1) { M.act = null; M.tried = false; LP().stop(M.n); }
    },
    board: function (M, dt, b, p) {
      if (M.k === 0) { A.hold(M.L, p.x + (b.p.x - p.x) * 0.5, p.z + (b.p.z - p.z) * 0.5, yawTo(p, b.p.x, b.p.z)); M.got = 0; }
      M.k += dt / 0.60; const k = M.k, J = Math.max(0, Math.sin(PI * c01((k - 0.08) / 0.75))) * 0.36, B = pose(M, "guard"); B.p.crouch = 1; B.p.jump = J; if (!M.got) B.p.up = sm(k * 4);
      if (!b.who && !b.made && k > 0.2 && k < 0.8 && Math.hypot(b.p.x - p.x, b.p.z - p.z) < 0.75 && b.p.y < 2.3 + J && b.p.y > 1.2) { sfx("hit", b.p.x, b.p.z, { y: 2, ref: 6, volume: 0.35, pitch: 1.2 }); give(M); M.got = 1; }
      if (b.who === M) { const e = sm((k - 0.4) / 0.6); LP().world(B, 0, mix(2.1 + J, 1.2, e), 0.3, _hp); b.p.lerp(_hp, Math.min(1, dt * 18)); B.p.up = 1 - e * 0.8; }
      if (k >= 1) { M.act = null; A.unhold(M.L); LP().stop(M.n); sfx("land", p.x, p.z, { ref: 4, volume: 0.3 }); }
    },
  };
  function feed(b, by, o) {
    const q = posOf(o), v = o.you ? CBZ.player.vel || _n.set(0, 0, 0) : { x: (o.n._mv || {}).vx || 0, z: (o.n._mv || {}).vz || 0 }, t = Math.max(0.3, Math.hypot(q.x - b.p.x, q.z - b.p.z) / 9);
    lob(b.p, q.x + (v.x || 0) * t * 0.7, (q.y || 0) + 1.25, q.z + (v.z || 0) * t * 0.7, t, b.v); b.st = "air"; b.who = null; b.to = o; b.by = by; b.shot = b.made = false; b.iron = b.floor = 0; b.t = 0; court.touched = 0; sfx("cloth", b.p.x, b.p.z, { y: 1.2, ref: 4, volume: 0.2 });
  }
  function* ball(n, L, S) {
    const M = { n: n, L: L, team: 0, in: false, here: false, act: null, k: 0, skill: 0.25 + 0.7 * trait(n, 77), legs: 0, games: 0, t0: A.clock(), sat: court.sat || 0, dt: 0, ph: 0, hand: "r", cd: 0, cut: 0, think: 0, holdT: 0, at: null, j: 0 };
    court.men.push(M);
    try {
      if (!(yield* A.go(L, B0.x1 - 0.6, 89 + rnd() * 5, 1.5, -HALF, 0.4))) return;
      M.here = true;
      const stay = 1 + trait(n, 78) * 3, alone = 60 + trait(n, 83) * 60;
      // his games, or his fill of shooting around; never out of the middle of one
      while (S.when[A.blockId()] && !A.raining() && (M.act || (M.in && court.live && court.mode === "game") || (M.games < stay && A.clock() - M.t0 < (M.games || court.men.length > 1 ? 240 : alone)))) yield;
      leave(M); A.unhold(L); LP().stop(n);
      if (M.games) { yield* A.go(L, B0.x1 + 1.2, 90, 1.0, -HALF, 0.4); yield* breathe(n, 4); }
    } finally { leave(M); }
  }

  /* ---- YOU AND THE BALL ------------------------------------------------------
     Take a side and you are one of them: they pass to you, guard you, box you
     out. Take the ball without one and it is somebody else's ball you have. */
  const at = { x: 0, y: 0, z: 0 }, fpv = () => !!(CBZ.fpsActive && CBZ.fpsActive());
  function meOut() { if (!YOU.here) return; leave(YOU); YOU.act = ""; }
  function meBall(dt) {
    const P = CBZ.player, b = court.ball, PR = CBZ.prisonPrompt; if (!P || !P.pos || !PR || !CBZ.playerChar) return;
    const p = P.pos, d = Math.hypot(p.x - b.p.x, p.z - b.p.z), me = A.meBody(), fp = fpv();
    YOU.cd -= dt; YOU.dt = dt;
    const off = P.dead || (P.ko || 0) > 0 || P._propSeat || ME.S || CBZ.game.role === "cop" || (CBZ.playerDowned && CBZ.playerDowned()) || (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld());
    if (off || !inside(p, 4)) { if (YOU.here) meOut(); if (off) { if (b.who === YOU) { loose(b); LP().stop(me); } YOU.act = ""; YOU.had = false; return; } }
    if (b.who === YOU) { YOU.had = true; meHolds(dt, P, p, b, me, fp, PR); return; }
    if (YOU.had) { YOU.had = false; if (YOU.act !== "shoot") LP().stop(me); }
    if (YOU.act === "shoot") {                                                       // the follow through
      YOU.k += dt / 0.8; if (YOU.k >= 1.1) { YOU.act = ""; LP().stop(me); } else if (!fp) { const B = LP().play(me, "shoot"); B.p.k = Math.min(1, YOU.k); B.p.jump = hop(YOU.k, 0.25); B.p.at = null; }
      return;
    }
    if (b.p.y - (p.y || 0) < 2.3 && b.t > 0.2 && !b.who && !(YOU.in && court.only >= 0 && court.only !== YOU.team)) {
      // thrown to you: it is in your hands
      if (b.to === YOU && d < 1.0 && b.p.y > 0.7) { give(YOU); if (CBZ.sfx) CBZ.sfx("hit"); return; }
      if (d < 1.5 && !b.made) { at.x = b.p.x; at.y = Math.max(0.4, b.p.y); at.z = b.p.z; PR("ball-take", "@prisonTakeBall", "Take ball", { at: at, bind: true, noReach: true }); return; }
    }
    if (YOU.in && b.who && b.who.team !== YOU.team && d < 1.5 && YOU.cd <= 0) { at.x = b.p.x; at.y = 1.0; at.z = b.p.z; PR("ball-steal", "@prisonStealBall", "Steal", { at: at, bind: true, noReach: true }); return; }
    if (!YOU.here && inside(p, 1.5)) for (const M of court.men) if (M.here) { const q = M.n.group.position; if (Math.hypot(q.x - p.x, q.z - p.z) < 6) { at.x = q.x; at.y = 1.5; at.z = q.z; PR("ball-play", "@prisonPlayBall", "Play", { at: at, bind: true, noReach: true }); return; } }
  }
  function meHolds(dt, P, p, b, me, fp, PR) {
    const r = aimYaw(), g = me.group; YOU.nag += dt; YOU.holdT = (YOU.holdT || 0) + dt; court.touched = 0;
    if (court.top && YOU.in && hoopD(p) > TOP - 0.5) court.top = false;
    if (YOU.act === "shoot") {
      YOU.k += dt / 0.8; const k = Math.min(1, YOU.k), j = hop(k, 0.25);
      if (!fp) { let q = (r - g.rotation.y) % TAU; if (q > PI) q -= TAU; if (q < -PI) q += TAU; g.rotation.y += q * Math.min(1, dt * 12); const B = LP().play(me, "shoot"); B.p.k = k; B.p.jump = j; B.p.at = b.p; }
      if (fp) { _hp.set(p.x + Math.sin(r) * 0.42, (p.y || 0) + mix(1.2, 1.92, sm((k - 0.3) / 0.45)) - 0.08 * Math.sin(PI * c01(k / 0.5)), p.z + Math.cos(r) * 0.42); b.p.lerp(_hp, Math.min(1, dt * 20)); } else carryUp(g, b, k, j);
      if (k >= 0.79) letFly(P, b, p, r);
      return;
    }
    const sp = P.vel ? Math.hypot(P.vel.x || 0, P.vel.z || 0) : 0;
    if (sp > 0.7) dribble(YOU, dt, b, p, sp, !fp);
    else if (fp) { _hp.set(p.x + Math.sin(r) * 0.55, (p.y || 0) + 1.2, p.z + Math.cos(r) * 0.55); b.p.lerp(_hp, Math.min(1, dt * 20)); LP().stop(me); }
    else inBoth(YOU, b, dt, 24);
    at.x = b.p.x; at.y = b.p.y + 0.2; at.z = b.p.z;
    if (hoopD(p) < 13) PR("ball-shoot", "@prisonShootBall", "Shoot", { at: at, bind: true, group: "ball", row: 0, noReach: true });
    PR("ball-pass", "@prisonPassBall", mateFor(r) ? "Pass" : "Drop", { at: at, bind: true, key: "r", group: "ball", row: 1, noReach: true });
    if (!YOU.in && YOU.nag > 14) { YOU.nag = 0; nearest(p.x, p.z, -1, YOU); if (near.M && near.d < 12) say(near.M.n, pick(hoopD(p) > 12 ? ["Hey. Bring that back.", "That's our ball."] : ["You gonna shoot it?", "Ball."]), 1.8); }
  }
  // where you are looking: the camera's way in either view
  function aimYaw() { return CBZ.cam && (fpv() || YOU.act === "shoot") ? (fpv() ? Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw)) : YOU.yaw) : CBZ.playerChar.group.rotation.y; }
  /* close to square and your hands put the line right; off by more than that and
     it goes where you were looking, as it should */
  function letFly(P, b, p, r) {
    const d = hoopD(p); let off = (r - yawTo(p, H.x, H.z)) % TAU; if (off > PI) off -= TAU; if (off < -PI) off += TAU;
    const sp = Math.min(6, P.vel ? Math.hypot(P.vel.x || 0, P.vel.z || 0) : 0); if (CBZ.sfx) CBZ.sfx("whoosh");
    if (Math.abs(off) > 1.1) { loose(b, Math.sin(r) * 5, 5.2, Math.cos(r) * 5, YOU); b.floor = 0; b.st = "air"; return; }
    if (!release(YOU, b, p, 0.014 + 0.0036 * d + 0.006 * sp)) return;
    const miss = Math.abs(off) < 0.2 ? 0 : off - Math.sign(off) * 0.2, c = Math.cos(miss), s = Math.sin(miss), x = b.v.x, z = b.v.z; b.v.x = x * c + z * s; b.v.z = -x * s + z * c;
  }
  function mateFor(r) { let best = null, bs = 0.75; const p = CBZ.player.pos; for (const M of court.men) { if (!M.here || M.you || (YOU.in && (!M.in || M.team !== YOU.team))) continue; const q = M.n.group.position, d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 12 || d < 0.8) continue; const a = Math.cos(yawTo(p, q.x, q.z) - r); if (a > bs) { bs = a; best = M; } } return best; }
  CBZ.prisonPlayBall = function () {
    if (YOU.here || !court.men.length) return;
    YOU.here = true; YOU.in = false; YOU.sat = -1; YOU.t0 = A.clock(); YOU.act = ""; YOU.skill = 0.55; court.men.push(YOU);
    nearest(CBZ.player.pos.x, CBZ.player.pos.z, -1, YOU); if (near.M) say(near.M.n, pick(["Alright. To five.", "Yeah, you're in.", "Loser's ball. To five."]), 1.8);
    stopGame(1.2);
  };
  CBZ.prisonTakeBall = function () { const b = court.ball; if (!b || b.who) return; YOU.act = ""; YOU.nag = 0; YOU.holdT = 0; give(YOU); if (CBZ.sfx) CBZ.sfx("hit"); };
  CBZ.prisonStealBall = function () {
    const b = court.ball, o = b && b.who, p = CBZ.player.pos; if (!YOU.in || !o || o.you || YOU.cd > 0) return; YOU.cd = 0.9;
    if (CBZ.sfx) CBZ.sfx("whoosh");
    if (pokeAt(b, o, p, 1.05)) knock(b, o, p, YOU); else { o.hand = o.hand === "r" ? "l" : "r"; if (rnd() < 0.35) say(o.n, pick(["Reach.", "Too slow."]), 1.2); }
  };
  CBZ.prisonShootBall = function () { const b = court.ball; if (!b || b.who !== YOU || YOU.act) return; const p = CBZ.player.pos; YOU.act = "shoot"; YOU.k = 0; YOU.yaw = yawTo(p, H.x, H.z); };
  CBZ.prisonPassBall = function () {
    const b = court.ball; if (!b || b.who !== YOU || YOU.act) return; const r = aimYaw(), M = mateFor(r); LP().stop(A.meBody());
    if (M) feed(b, YOU, M); else loose(b, Math.sin(r) * 1.2, 0.6, Math.cos(r) * 1.2, YOU);
    b.floor = 0; YOU.cd = 0.3;
  };

  /* ---- WHO WANTS IT -------------------------------------------------------- */
  A.on(function () {
    const dry = () => !A.raining();
    for (const I of IRON) {
      const st = { lift: null, spot: null, bar: null, at: { y: 0, z: 0 } }, base = { I: I, st: st, when: DAY, far: 42, ok: dry, off: 0 };
      const put = (o) => A.spot(Object.assign({}, base, { x: I.x, z: I.z }, o));
      if (I.parts) racked(I);
      if (I.kind === "bench") put({ kind: "bench", z: I.hz + 0.8, ax: I.x + 0.9, az: I.end + 0.75, cap: 3, run: bench, ok: () => st.lift !== "me" && dry(), like: (n) => 0.15 + fit(n) * 0.95 + (st.lift && !st.spot ? 0.25 : 0) });
      else if (I.kind === "rack") put({ kind: "rack", ax: I.x, az: I.z + 1.15, cap: 1, run: squat, like: (n) => fit(n) * 1.05 });
      else if (I.kind === "bar") for (const off of I.at) put({ kind: "bar", off: off, x: I.x + Math.cos(I.yaw) * off, z: I.z - Math.sin(I.yaw) * off, cap: 1, run: pullups, like: (n) => fit(n) * 1.05 });
      else if (I.kind === "dips") put({ kind: "dips", ax: I.x - Math.sin(I.yaw) * I.from, az: I.z - Math.cos(I.yaw) * I.from, cap: 1, run: dips, like: fit });
      else if (I.kind === "bells") put({ kind: "bells", az: I.z + 0.8, ax: I.x, cap: 1, run: curls, like: (n) => 0.1 + fit(n) * 0.8 });
    }
    const Q = CBZ.prisonHoop; if (!Q) return;
    H.x = Q.x; H.y = Q.y; H.z = Q.z; H.bz = Q.board.z;
    A.spot({ kind: "ball", x: H.x, z: H.z + 5, ax: B0.x1 - 0.6, az: 91, cap: 6, when: DAY, far: 70, run: ball, ok: dry, like: (n) => 0.35 + trait(n, 77) * 0.75 + (court.men.length % 2 ? 0.3 : 0) });
  });
  A.lates.push(function (dt) { courtTick(dt); meLift(dt); });
  A.resets.push(function () {
    if (ME.S) meOff(); ME.tired = 0; ME.near = null;
    for (const S of A.spots) if (S.I) { if (S.I.parts) racked(S.I); S.st.lift = S.st.spot = S.st.bar = null; }
    court.men.length = 0; court.team[0].length = court.team[1].length = 0; court.live = false; court.wait = 0; court.mode = ""; court.last = court.only = -1; court.top = false; court.sat = 0;
    YOU.in = YOU.here = YOU.had = false; YOU.act = "";
    const b = court.ball; if (b) { loose(b); b.made = false; b.iron = b.floor = 0; b.p.set(H.x + 1.4, R, H.z + 1.6); }
  });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { IRON.length = 0; CBZ.prisonHoop = null; const b = court.ball; if (b && b.mesh.parent) b.mesh.parent.remove(b.mesh); court.ball = null; });
  CBZ.prisonSport = { court: court, hoop: H, throwAt: throwAt, me: ME, you: YOU, audit: function () { const b = court.ball; return { iron: IRON.map((I) => I.kind), men: court.men.length, mode: court.mode, live: court.live, score: court.score.slice(), ball: b ? { st: b.st, p: b.p.toArray().map((v) => +v.toFixed(2)), who: b.who ? (b.who.you ? "you" : b.who.n.data && b.who.n.data.name) : null } : null, acts: court.men.map((M) => (M.in ? "" : "-") + (M.act || "run")) }; } };
})();

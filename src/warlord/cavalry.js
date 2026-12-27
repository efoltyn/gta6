/* ============================================================
   warlord/cavalry.js : THE MEN ON HORSES, ON THE SAND.

   mounts.js sells the horse, feeds it and draws the column on the march. In a
   battle its rider used to stand in the ranks like anybody else. Now he is on
   it: on the wing of the line in a troop of up to twelve, and what the troop
   does is what horses are for.

     HOLD        waits off the end of the line, horses shifting, shooting from
                 the saddle at what comes near; goes by itself for men who run
     CHARGE      walk, trot, canter, and the last sixty meters flat out, knee
                 to knee; through them, forty meters on, turns, comes again
                 while the horses have it in them
     FLANK       round the outside, then in from behind
     FALL BACK   away behind the line

   A round can hit the horse: it goes down at the speed it had, the man flies.
   A round can hit the man: the horse runs on without him, frightened, slows,
   stands. Whoever has lost his own may walk up to that one and ride again.
   Camels are not charged with: their men get down behind the line and fight on
   foot. A technical drives to where its gun reaches and shoots from there.

   The horse is units/species/horse.js, baked by war/anc_beasts.js (one draw
   for all of them); speeds, weights and prices are mounts.js KINDS.

     W.cavalry.ready() -> Promise       the animals are in
     W.cavalry.begin(api) / end()       battle.js, around a battle
     W.cavalry.step(dt)                 once a sub-step, after the men
     W.cavalry.draw(dt)                 once a frame, before the men are posed
     W.cavalry.absorb(m, dmg, imp)      what of it reaches the man
     W.cavalry.unhorse(m, imp) -> true  he was in a saddle: his fall is ours
     W.cavalry.youShot()                your round left the barrel: did it meet a horse
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, W = CBZ && CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const C = (W.cavalry = {});
  const PI = Math.PI, TAU = PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;
  const wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }, turn = (a, b, m) => a + clamp(wrap(b - a), -m, m), frac = (v) => v - Math.floor(v);
  const MB = () => W.mounts && W.mounts.battle, kindOf = (id) => (W.mounts && W.mounts.kind ? W.mounts.kind(id) : null), up = (m) => m && !m.dead && !m.fled;
  let A = null, horses = [], troops = [], herd = null, cols = {}, t = 0, B = null, thinkT = 0;
  const snd = (k, o, s, x) => { if (W.fieldSound) W.fieldSound.play(k, o.x, o.z, s, x); };

  C.ready = function () { const Z = W.war && W.war.ancBeasts; return Z && MB() ? Z.ready() : Promise.resolve(false); };
  C.has = function (list) { return !!MB() && list.some((s) => s && s.mount && kindOf(s.mount)); };

  // ============================================================ getting them there
  function horseOf(m, kind, x, z, yaw) {
    const K = kindOf(kind), h = { i: horses.length, kind, K, x, z, y: A.ground(x, z), yaw, v: 0, pitch: 0, roll: 0, st: "ok", t: 0, hp: K.hp, hp0: K.hp, wind: 1, fear: 0, rider: m, team: m ? m.team : null, coat: (A.rnd() * 7) | 0, tint: 0.82 + A.rnd() * 0.3, way: A.rnd() * 5, side: 1, near: 0 }; horses.push(h); return h;
  }
  C.begin = function (api) {
    A = api; horses = []; troops = []; cols = {}; t = 0; thinkT = 0; herd = null; B = W.war && W.war.ancBeasts; if (!MB()) return;
    for (const side of [A.sides.mine, A.sides.them]) {
      const R = A.men().filter((m) => m.side === side && m.s && m.s.mount && kindOf(m.s.mount) && m.char); if (!R.length) continue;
      const foot = A.men().filter((m) => m.side === side && !m.isYou && R.indexOf(m) < 0); let z0 = 1e9, z1 = -1e9, x0 = 0, n = 0; for (const m of foot.length ? foot : R) { z0 = Math.min(z0, m.pos.z); z1 = Math.max(z1, m.pos.z); x0 += m.pos.x; n++; } x0 /= n || 1;
      const ride = R.filter((m) => m.s.mount === "horse"), camel = R.filter((m) => m.s.mount === "camel"), tech = R.filter((m) => m.s.mount === "technical");
      camel.forEach(function (m, i) { const h = horseOf(null, "camel", x0 + side.dir * (24 + (i % 3) * 3.4), z0 + (z1 - z0) * (i + 0.5) / camel.length, A.rnd() * TAU); h.st = "held"; h.team = m.team; h.of = m; });
      const NT = Math.ceil(ride.length / 12), wings = ride.length > 7 ? 2 : 1, per = Math.ceil(ride.length / Math.max(NT, wings));
      for (let k = 0, i = 0; i < ride.length; k++, i += per) troop(side, ride.slice(i, i + per), (k & 1 ? -1 : 1), x0 + side.dir * (4 + 9 * (k >> 1)), k & 1 ? z0 : z1);
      tech.forEach(function (m, i) { const s = i & 1 ? -1 : 1; troop(side, [m], s, x0 + side.dir * 16, s > 0 ? z1 + 6 : z0 - 6, true); });
    }
    const nh = horses.filter((h) => h.kind === "horse").length; if (nh && B) { herd = B.herd("horse", A.scene, nh + 1); if (!herd) for (const h of horses) if (h.kind === "horse") { const m = h.rider; h.rider = null; h.st = "gone"; if (m) { leave(m); m.own = null; m.formed = false; m.seatX = null; } } }
    for (const k of ["camel", "technical"]) { const c = horses.filter((h) => h.kind === k).length; if (c && W.mounts.Column) { try { cols[k] = new W.mounts.Column(k + ":bare", c); cols[k].addTo(A.scene); } catch (e) { console.warn("[warlord/cavalry]", e); } } }
  };
  function troop(side, men, wing, x, z, car) {
    const T = { side, wing, men, n0: men.length, car: !!car, st: "wait", x, z: z + wing * (9 + men.length * 1.2), yaw: side.dir < 0 ? PI / 2 : -PI / 2, v: 0, t: 0, u: { side, key: side.key, men, live: men.length, troop: true, heard: null, told: true, fireT: -1, formed: false, sq: 0, x, z, form: "line" }, foe: null, rash: A.rnd(), runs: 0 }; troops.push(T); A.units().push(T.u);
    men.forEach(function (m, i) {
      const s = slot(T, i), yaw = T.yaw, h = horseOf(m, m.s.mount, T.x + Math.sin(yaw) * s.f - Math.cos(yaw) * s.r, T.z + Math.cos(yaw) * s.f + Math.sin(yaw) * s.r, yaw);
      MB().attach(m);
      if (m.unit) { const k = m.unit.men.indexOf(m); if (k >= 0) m.unit.men.splice(k, 1); } m.unit = T.u; m.formed = false; m.own = RIDE; m.ride = h; h.T = T; h.k = i; m.rad = car ? 1.5 : 0.85; if (W.line && !car) W.line.sling(m, true, 0, true); seatAt(m);
    });
  }
  const slot = (T, i) => { const n = T.men.length, per = n > 7 ? Math.ceil(n / 2) : n, row = (i / per) | 0, col = i % per, wide = Math.min(per, n - row * per); return { f: -row * 4.2, r: (col - (wide - 1) / 2) * 2.3 }; };

  // ============================================================ where the troop goes
  function heard(T) { return T.u.heard || T.side.order; }
  const foes = (T) => A.sides[T.side.key === "mine" ? "them" : "mine"];
  function front(T) {                                  // the end of their line and the end of ours
    let z = T.side.comZ, x = T.side.comX, n = 0; for (const m of A.men()) if (up(m) && m.side === T.side && !m.ride && !m.isYou && !m.routed) { n++; if (T.wing > 0 ? m.pos.z > z : m.pos.z < z) z = m.pos.z; } return { x, z: z + T.wing * (n ? 11 : 0) };
  }
  // who to go for: runners first, then the ends and the loose ones, never the middle of a thick line if there is better
  function pick(T, far) {
    let b = null, bs = 1e9; for (const q of A.men()) { if (!up(q) || q.side === T.side || q.own && !q.ride) continue; const d = hyp(q.pos.x - T.x, q.pos.z - T.z); if (d > far) continue; const s = d - (q.routed ? 60 : 0) + (q.ride ? 25 : 0) + (q.isYou ? 6 : 0) + Math.abs(wrap(Math.atan2(q.pos.x - T.x, q.pos.z - T.z) - T.yaw)) * 14; if (s < bs) { bs = s; b = q; } } return b;
  }
  function think(T) {
    const live = T.men.filter((m) => up(m) && m.ride && m.own === RIDE); T.men = T.u.men = live; T.u.live = live.length; if (!live.length) { T.dead = true; return; }
    let x = 0, z = 0; for (const m of live) { x += m.ride.x; z += m.ride.z; } T.cx = x / live.length; T.cz = z / live.length;
    const o = heard(T), foe = foes(T), spent = live.length < T.n0 * 0.4; let wind = 0; for (const m of live) wind += m.ride.wind; T.wind = wind / live.length;
    if (A.quiet()) { T.st = "wait"; T.gx = T.cx; T.gz = T.cz; T.gy = T.yaw; return; }
    if (T.car) {                                       // a gun on wheels wants distance, not contact
      const q = pick(T, 400); T.st = "wait"; if (!q) return; const d = hyp(q.pos.x - T.cx, q.pos.z - T.cz), want = o === "charge" ? 42 : o === "flank" ? 70 : o === "fallback" ? 150 : 95, a = Math.atan2(T.cx - q.pos.x, T.cz - q.pos.z) + (o === "flank" ? 0.5 * T.wing : 0.08 * T.wing); if (Math.abs(d - want) > 14) { T.gx = q.pos.x + Math.sin(a) * want; T.gz = q.pos.z + Math.cos(a) * want; T.st = "move"; T.pace = 11; } T.gy = Math.atan2(q.pos.x - T.cx, q.pos.z - T.cz); return;
    }
    if (T.st === "charge" || T.st === "through") return;                                   // nobody calls them back out of that
    if (T.st === "wheel" && t - T.t0 < 7 && hyp(T.gx - T.cx, T.gz - T.cz) > 10) return;
    const runners = foe.routing > 2 && foe.routing > foe.alive * 0.3, go = !spent && T.wind > 0.3 && (o === "charge" || o !== "fallback" && runners || o === "hold" && T.rash > 0.82 && T.runs === 0 && t > 14);
    if (go) { const q = pick(T, o === "charge" || runners ? 320 : 90); if (q) { T.st = "charge"; T.foe = q; T.t0 = t; T.runs++; if (live[0]) shout(live[0]); return; } }
    if (o === "flank" && !spent && foe.alive) {          // wide of their end, past it, and then in from where they are not looking
      const s = foe.dir, ez = foe.comZ + T.wing * 62, ex = foe.comX + s * 26; if (T.leg == null) T.leg = 0; const a = T.leg === 0 ? { x: (T.side.comX + foe.comX) / 2, z: foe.comZ + T.wing * 78 } : { x: ex, z: ez }; if (hyp(a.x - T.cx, a.z - T.cz) < 16) { if (T.leg === 0) T.leg = 1; else { const q = pick(T, 200); if (q && T.wind > 0.3) { T.st = "charge"; T.foe = q; T.t0 = t; T.runs++; T.leg = 0; if (live[0]) shout(live[0]); return; } } } T.st = "move"; T.gx = a.x; T.gz = a.z; T.gy = null; T.pace = 7.5; return;
    }
    T.leg = null; const f = o === "follow" && A.you() && !A.you().dead ? { x: A.you().pos.x + T.side.dir * 4, z: A.you().pos.z + T.wing * 13 } : front(T), bx = o === "fallback" ? T.side.anchorX + T.side.dir * 85 : f.x + T.side.dir * 5, bz = f.z + T.wing * T.men.length * 0.6; const d = hyp(bx - T.cx, bz - T.cz);
    if (d > (T.st === "move" ? 4 : 13)) { T.st = "move"; T.gx = bx; T.gz = bz; T.gy = null; T.pace = d > 60 || o === "fallback" ? 8 : d > 22 ? 4.4 : 1.9; } else { T.st = "wait"; T.gx = T.x; T.gz = T.z; T.gy = T.side.dir < 0 ? PI / 2 : -PI / 2; }
  }
  const GO = ["Go! Ride them down!", "With me! Go!", "Through them! Don't stop!"];
  function shout(m) { snd("shout", m.ride, 1.2); if (CBZ.speech && A.camDist2(m.pos) < 50 * 50 && m.team === "mine") try { CBZ.speech.say(m, GO[(Math.random() * GO.length) | 0], { secs: 1.8, headY: 2.1, ear: 50, force: true }); } catch (e) {} }
  function stepTroop(T, dt) {
    let sp = 0, want = T.yaw;
    if (T.st === "charge") {
      const q = T.foe; if (!up(q) || q.own && !q.ride) { T.foe = pick(T, 90); if (!T.foe) { wheel(T); return; } } const p = T.foe.pos, d = hyp(p.x - T.cx, p.z - T.cz); want = Math.atan2(p.x - T.cx, p.z - T.cz); const top = T.men[0] ? T.men[0].ride.K.dash * 0.74 : 11;
      sp = d > 130 ? 7.5 : d > 60 ? 9 : top; if (Math.abs(wrap(want - T.yaw)) > 0.7) sp = Math.min(sp, 4); if (d < 9) { T.st = "through"; T.t0 = t; T.dir = T.yaw; }
      T.yaw = turn(T.yaw, want, 0.75 * dt);
    } else if (T.st === "through") { sp = T.men[0] ? T.men[0].ride.K.dash * 0.7 : 10; if (t - T.t0 > 4.2) wheel(T); }
    else if (T.st === "move" || T.st === "wheel") { const d = hyp(T.gx - T.x, T.gz - T.z); if (d > 2) want = Math.atan2(T.gx - T.x, T.gz - T.z); sp = Math.min(T.pace || 4, 0.6 + d * 0.5); T.yaw = turn(T.yaw, want, (T.car ? 0.9 : 1.1) * dt); if (Math.abs(wrap(want - T.yaw)) > 1.1) sp = Math.min(sp, 2.6); if (d < 2) { sp = 0; if (T.st === "wheel") T.st = "wait"; } }
    else if (T.gy != null) T.yaw = turn(T.yaw, T.gy, 0.7 * dt);
    T.v += clamp(sp - T.v, -5 * dt, 3.0 * dt); T.x += Math.sin(T.yaw) * T.v * dt; T.z += Math.cos(T.yaw) * T.v * dt;
    // the line does not run away from the horses in it, nor stand while they go on
    if (T.cx != null) { const ex = T.cx - T.x, ez = T.cz - T.z, e = hyp(ex, ez); if (e > 7) { const k = Math.min(1, 1.4 * dt); T.x += ex * k; T.z += ez * k; } }
  }
  function wheel(T) { const a = T.yaw; T.st = "wheel"; T.t0 = t; T.gx = T.cx + Math.sin(a) * 26; T.gz = T.cz + Math.cos(a) * 26 + T.wing * 14; T.pace = 5; T.foe = null; }

  // ============================================================ one man and his horse
  function seatAt(m) {                                 // his feet, if he had them on the ground, are this far down from where he sits
    const h = m.ride, G = m.group; let sx = 0, sy = 1.5, sz = 0; if (h.kind === "horse") { const s = B && B.seat ? B.seat("horse", h._c || "stand", h._ph || 0) : null; if (s) { sx = s.x; sy = s.y; sz = s.z; } } else { const s = W.mounts.seatOf ? W.mounts.seatOf(h.kind) : null; if (s) { sy = s.y; sz = s.x || 0; } }
    const cr = Math.cos(h.roll), sr = Math.sin(h.roll), x1 = sx * cr - sy * sr, y1 = sx * sr + sy * cr, cp = Math.cos(h.pitch), sp = Math.sin(h.pitch), y2 = y1 * cp - sz * sp, z2 = y1 * sp + sz * cp, c = Math.cos(h.yaw), q = Math.sin(h.yaw);
    const hip = h.kind === "technical" ? 0 : (m._hip || (m._hip = ((m.char && m.char.hipY) || 1.28) * ((G.userData && G.userData.humanScale) || 0.7)));
    m.pos.x = h.x + x1 * c + z2 * q; m.pos.z = h.z - x1 * q + z2 * c; m.pos.y = h.y + y2 - hip; 
  }
  const RIDE = {
    step(m, dt) {
      const h = m.ride, T = h.T; if (!h || h.st === "dead") { m.own = null; return; }
      if (m.reloadT > 0) { m.reloadT -= dt; if (m.reloadT <= 0) m.mag = m.magSize; } m.cool -= dt; h.t += dt;
      if (simThink(m)) A.rout(m); h.flee = m.routed && !A.quiet();
      if (h.st === "rear") { h.v = Math.max(0, h.v - 9 * dt); if (h.t > 1.6) { h.st = "ok"; h.fear *= 0.4; } } else {
        let gx, gz, sp, want; const s = slot(T, T.men.indexOf(m) < 0 ? h.k : T.men.indexOf(m));
        if (h.flee) { want = m.side.dir > 0 ? PI / 2 : -PI / 2; want += 0.3 * Math.sin(h.i * 5.1); sp = h.K.dash * 0.72; if (Math.abs(h.x - A.cx()) > A.R() * 1.05 && (!A.inSight(m) || Math.abs(h.x - A.cx()) > A.R() * 1.3)) { h.st = "gone"; A.left(m); return; } }
        else if (h.bolt > 0) { h.bolt -= dt; want = h.boltY; sp = h.K.dash * 0.6; }
        else {
          const sn = Math.sin(T.yaw), cs = Math.cos(T.yaw); gx = T.x + sn * s.f - cs * s.r; gz = T.z + cs * s.f + sn * s.r; const ex = gx - h.x, ez = gz - h.z, along = ex * sn + ez * cs, across = ex * -cs + ez * sn, d = hyp(ex, ez);
          if (T.st === "through" || T.st === "charge" && T.v > 8.5 && hyp(T.foe ? T.foe.pos.x - h.x : 99, T.foe ? T.foe.pos.z - h.z : 99) < 26) {        // from here each man has his own man
            const q = mark(m, T); want = q ? Math.atan2(q.pos.x + (q.vx || 0) * 0.3 - h.x, q.pos.z - h.z) : T.dir != null && T.st === "through" ? T.dir : T.yaw; sp = h.K.dash * 0.76;
          } else if (T.v > 0.5) { want = T.yaw - clamp(across * 0.09, -0.5, 0.5); sp = clamp(T.v + along * 0.55, 0.4, h.K.dash * 0.8); }
          else { sp = d > 0.9 ? clamp(d * 0.8, 0.7, 4) : 0; want = d > 0.9 ? Math.atan2(ex, ez) : T.gy != null ? T.gy : T.yaw; }
        }
        if (h.wind < 0.2) sp = Math.min(sp, 6); sp *= MB().terrainMul(m);
        const rate = (h.kind === "technical" ? Math.min(1.2, h.v / 5.5) : Math.min(2.2, 6.5 / Math.max(1.6, h.v))) * dt, y0 = h.yaw; h.yaw = turn(h.yaw, want, rate); const bank = wrap(h.yaw - y0) / Math.max(1e-4, dt); h.roll += (clamp(-bank * h.v * 0.022, -0.16, 0.16) - h.roll) * Math.min(1, 5 * dt); if (Math.abs(wrap(want - h.yaw)) > 0.9) sp = Math.min(sp, 4);
        h.v += clamp(sp - h.v, -5.2 * dt, 3.6 * dt);
      }
      h.x += Math.sin(h.yaw) * h.v * dt; h.z += Math.cos(h.yaw) * h.v * dt; const px = h.x, pz = h.z; A.push(h, h.kind === "technical" ? 1.5 : 0.7); if (hyp(h.x - px, h.z - pz) > 0.05 && h.v > 3) h.v *= Math.exp(-3 * dt);
      ground(h, dt); h.way += h.v * dt; h.wind = clamp(h.wind + (h.v > 9 ? -0.055 : h.v > 5 ? -0.012 : 0.022) * dt, 0, 1); h.fear = Math.max(0, h.fear - 0.12 * dt); m.yaw = h.yaw; m.speed = h.v; m.slot = T.st === "charge" || T.st === "through" ? "push" : "march"; seatAt(m);
      if (h.v > 4.5 && !A.quiet()) strike(m, h); shoot(m, h, dt);
    },
    pose(m, dt, d2, force) {
      const h = m.ride, ch = m.char; if (!ch || !h) return; m.group.rotation.set(h.pitch * 0.5, h.yaw, h.roll * 0.6, "YXZ");
      if (h.kind === "technical") { ch.riding = null; CBZ.animChar(ch, 0, dt); aimFrom(m, h, dt, PI); return; }
      const R = ch.riding && !ch.riding.own ? ch.riding : (ch.riding = { width: 0.62, moving: false, phase: 0, airborne: false }); R.moving = h.v > 1; R.phase = (h._ph || 0) * TAU; R.airborne = h.st === "rear"; CBZ.animChar(ch, h.v, dt); if (ch.body) { ch.body.rotation.x += h.v > 8.5 ? 0.22 : h.st === "rear" ? 0.45 : 0; CBZ.lockCharacterHips(ch); ch.body.position.y += h.v > 2.5 ? 0.02 * Math.sin((h._ph || 0) * TAU * 2) : 0; } aimFrom(m, h, dt, 1.75);
    },
  };
  const simThink = (m) => { if (A.now() < (m.thinkAt || 0)) return false; m.lastThink = A.now(); m.thinkAt = A.now() + 0.3 + A.rnd() * 0.15; return true; };
  function ground(h, dt) { h.y = A.ground(h.x, h.z); const s = Math.sin(h.yaw), c = Math.cos(h.yaw), a = A.ground(h.x + s * 0.8, h.z + c * 0.8), b = A.ground(h.x - s * 0.8, h.z - c * 0.8), p = clamp(-Math.atan2(a - b, 1.6), -0.5, 0.5); h.pitch += (p - h.pitch) * Math.min(1, 7 * dt); }
  function mark(m, T) { const h = m.ride; if (h.mk && up(h.mk) && !(h.mk.own && !h.mk.ride) && hyp(h.mk.pos.x - h.x, h.mk.pos.z - h.z) < 40 && Math.abs(wrap(Math.atan2(h.mk.pos.x - h.x, h.mk.pos.z - h.z) - h.yaw)) < 0.75) return h.mk; h.mk = null; if ((h.mkT = (h.mkT || 0) - 1) > 0) return null; h.mkT = 5; let bs = 1e9; for (const q of A.men()) { if (!up(q) || q.side === m.side || q.own && !q.ride) continue; const d = hyp(q.pos.x - h.x, q.pos.z - h.z); if (d > 34) continue; const a = Math.abs(wrap(Math.atan2(q.pos.x - h.x, q.pos.z - h.z) - h.yaw)); if (a > 0.6) continue; const s = d + a * 22; if (s < bs) { bs = s; h.mk = q; } } return h.mk; }

  // half a ton arriving
  function strike(m, h) {
    const s = Math.sin(h.yaw), c = Math.cos(h.yaw), fx = h.x + s * 1.1, fz = h.z + c * 1.1, car = h.kind === "technical"; for (const q of A.men()) {
      if (!up(q) || q === m || q.side === m.side && !car) continue; const dx = q.pos.x - fx, dz = q.pos.z - fz, d2 = dx * dx + dz * dz;
      // he sees it coming. A steady man stands and shoots until it is on him; another throws himself out of its way
      if (d2 < 42 && !q.ride && !q.own && !q.isYou && !q._saw && dx * s + dz * c > 0) { q._saw = t + 4; const nerve = W.tierIndex ? W.tierIndex(q.s && q.s.tier) : 1; if (A.rnd() < 0.5 - 0.14 * nerve) { const k = dx * -c + dz * s > 0 ? 1 : -1; q.yaw = Math.atan2(-c * k, s * k); if (W.line) W.line.throwDown(q, { vx: -c * k * 3.4, vz: s * k * 3.4, up: 0.35, front: true, lie: 0.7 + A.rnd() * 0.6 }); snd("shout", q.pos, 0.7, true); continue; } } else if (q._saw && t > q._saw) q._saw = 0;
      if (d2 > (car ? 2.6 : 1.15) || h.hitAt && h.hitQ === q && t - h.hitAt < 2) continue; if (q.side === m.side) continue;
      m.speed = h.v; const dmg = MB().impact(m, q); if (!(dmg > 0)) continue; h.hitAt = t; h.hitQ = q; h.v *= car ? 0.9 : 0.8; snd("thud", h, 1.6); if (W.emit) W.emit("mounts:charge", { rider: m, victim: q, dmg });
      if (q.ride) { h.fear += 0.5; q.ride.fear += 0.7; q.ride.v *= 0.5; snd("neigh", h, 0.9); A.hurt(q, dmg * 0.35, { by: m, charge: true, raw: true }); continue; }
      if (q.isYou) { A.hurt(q, Math.min(q.hp - 4, dmg * 0.6), { by: m, charge: true, raw: true }); q.pos.x += s * 0.9; q.pos.z += c * 0.9; continue; }
      const live = q.hp - dmg > 0; if (live) { A.hurt(q, dmg, { by: m, charge: true, raw: true }); if (up(q) && W.line) W.line.throwDown(q, { vx: s * h.v * 0.62, vz: c * h.v * 0.62, up: 0.5, front: Math.cos(q.yaw - h.yaw) > 0, lie: 1.3 + A.rnd() * 1.3 }); }
      else { A.hurt(q, dmg, { by: m, charge: true, raw: true }); }
    }
  }
  // from the saddle: ahead of him, or to either side as far as a man can twist
  function shoot(m, h, dt) {
    if (A.quiet() || h.flee && A.rnd() < 0.7 || m.reloadT > 0 || h.st === "rear") return;
    if (!m.tgt || !up(m.tgt) || m.tgt.own && !m.tgt.ride || (h.tgT = (h.tgT || 0) - dt) < 0) { h.tgT = 0.7; m.tgt = A.pick(m, h.v > 5 ? 55 : 95); m.sees = m.tgt ? A.los(m, m.tgt) : false; }
    const q = m.tgt; if (!q || !m.sees || m.cool > 0) return; const d = hyp(q.pos.x - h.x, q.pos.z - h.z), a = Math.abs(wrap(Math.atan2(q.pos.x - h.x, q.pos.z - h.z) - h.yaw)); if (h.kind !== "technical" && a > 1.7) return;
    if (m._slung && W.line) W.line.sling(m, false, 0, true); A.fire(m, q, d, dt, 1 - 0.5 * Math.min(1, h.v / 9)); if (m.mag <= 0) m.reloadT = 2.6;
  }
  // reins in both hands and the rifle across his back, until there is something to shoot at
  function carry(m, dt, busy) { if (m.ride.kind === "technical") return; m._idle = busy ? 0 : (m._idle || 0) + dt; if (W.line) W.line.sling(m, m._idle > 1.4, dt, busy && m.cool < 0.15); }
  function aimFrom(m, h, dt, max) {
    const ch = m.char, q = m.tgt, on = q && up(q) && m.sees && !A.quiet() && (m.reloadT || 0) <= 0; let a = 0; if (on) { a = wrap(Math.atan2(q.pos.x - m.pos.x, q.pos.z - m.pos.z) - h.yaw); if (Math.abs(a) > max) a = null; }
    m._twist = (m._twist || 0) + (((a == null ? 0 : a) - (m._twist || 0)) * Math.min(1, 8 * dt)); if (ch.body) { if (h.kind === "technical") { m.group.rotation.set(0, h.yaw + m._twist, 0); m.yaw = h.yaw; } else ch.body.rotation.y += clamp(m._twist, -1.35, 1.35); }
    carry(m, dt, on && a != null); if (on && a != null && !m._slung && m._weaponProp && CBZ.gunHold && CBZ.gunHold.ready) { m._weaponProp.visible = true; CBZ.gunHold.ready(ch, m._weaponProp, true); }
  }

  // ============================================================ what a round does to them
  C.absorb = function (m, dmg, imp) {
    // your own round: it met him, or it met the horse (youShot), and there is no dice in it
    const h = m && m.ride; if (!A || !h || m.own !== RIDE || imp && imp.by && imp.by.isYou && !imp.explosive) return dmg; const big = imp && imp.explosive, on = big ? dmg * 0.8 : imp && (imp.headshot || imp.charge) ? 0 : A.rnd() < 0.6 ? dmg : 0; if (!on) return dmg; hitHorse(h, on, imp); return big ? dmg : dmg * 0.12;
  };
  function hitHorse(h, dmg, imp) {
    if (h.st === "dead" || h.st === "fall" || h.st === "gone" || h.st === "held" && h.kind !== "camel") return; h.hp -= dmg; if (h.kind === "technical") { if (h.hp <= 0) wreck(h, imp); return; }
    if (CBZ.gore && A.camDist2(h) < 70 * 70) try { CBZ.gore(h.x, h.y + 1.15, h.z, { amount: 0.4 }); } catch (e) {}
    if (h.hp <= 0) { topple(h, imp); return; } h.fear += dmg / 45 * (1.2 - 0.12 * tier(h.rider)); snd("neigh", h, 1); if (!h.rider) { bolt(h, imp); return; }
    if (h.fear > 0.9) { if (h.v < 4) { h.st = "rear"; h.t = 0; h.ph1 = 0; if (h.fear > 1.5 && A.rnd() < 0.55 - 0.13 * tier(h.rider)) throwOff(h, 1.6); } else { h.bolt = 1.4 + A.rnd(); h.boltY = h.yaw + (A.rnd() < 0.5 ? -1 : 1) * (0.7 + A.rnd() * 0.6); } }
  }
  const tier = (m) => (m && m.s && W.tierIndex ? W.tierIndex(m.s.tier) : 1);
  function topple(h, imp) {                             // it goes down at the speed it had, and he goes on
    const m = h.rider; h.st = "fall"; h.t = 0; h.side = A.rnd() < 0.5 ? -1 : 1; h.kick = 3 + A.rnd() * 5; snd("neigh", h, 1.2); if (m) { h.rider = null; if (MB().dismount && m.mount) MB().dismount(m, imp); off(m, h, h.v * 0.85 + 1, 0.35 + h.v * 0.03); } else if (h.of && h.of.s) h.of.s.mount = null;
  }
  function throwOff(h, sp) { const m = h.rider; if (!m) return; h.rider = null; off(m, h, -sp, 0.5); m._lost = h; bolt(h, null); }
  function off(m, h, v, lift) {                         // out of the saddle
    const y0 = Math.max(0.2, m.pos.y - A.ground(m.pos.x, m.pos.z)), s = Math.sin(h.yaw), c = Math.cos(h.yaw), k = (A.rnd() - 0.5) * 2.4; leave(m); m.yaw = h.yaw; if (W.line) W.line.throwDown(m, { vx: s * v - c * k, vz: c * v + s * k, y0, up: lift, front: v > 0, lie: 1.2 + A.rnd() * 1.4 }); else m.own = null; if (m.team === "mine") snd("shout", m.pos, 0.8, true);
  }
  function leave(m) { if (W.line) W.line.sling(m, false, 0, true); const h = m.ride, T = h && h.T; m.ride = null; m.rad = 0.45; m._twist = 0; m.routed = m.routed && !A.quiet(); if (m.char) { m.char.riding = null; if (m.char.body) m.char.body.rotation.y = 0; } if (T) { const i = T.men.indexOf(m); if (i >= 0) T.men.splice(i, 1); } let u = null, bd = 1e9; for (const q of A.units()) if (!q.troop && q.side === m.side && q.live) { const d = hyp(q.x - m.pos.x, q.z - m.pos.z); if (d < bd) { bd = d; u = q; } } m.unit = u; if (u) { m.sqSlot = u.men.length % 10; u.men.push(m); } m.mount = null; }
  C.unhorse = function (m, imp) {
    const h = m && m.ride; if (!A || !h || m.own !== RIDE) return false; h.rider = null; const y0 = Math.max(0.2, m.pos.y - A.ground(m.pos.x, m.pos.z)), s = Math.sin(h.yaw), c = Math.cos(h.yaw), k = A.rnd() < 0.5 ? -1 : 1, T = h.T; h.of = m; let dx = 0, dz = 0; if (imp && imp.by && imp.by.pos) { dx = m.pos.x - imp.by.pos.x; dz = m.pos.z - imp.by.pos.z; const l = hyp(dx, dz) || 1; dx /= l; dz /= l; }
    m.ride = null; if (m.char) m.char.riding = null; if (T) { const i = T.men.indexOf(m); if (i >= 0) T.men.splice(i, 1); } m.yaw = h.yaw; const back = dx * s + dz * c < 0.2;
    if (W.line) W.line.throwDown(m, { vx: s * h.v * 0.55 - c * k * 1.5 + dx * 1.2, vz: c * h.v * 0.55 + s * k * 1.5 + dz * 1.2, y0, up: 0.12, front: !back, dead: true }); if (CBZ.gore && A.camDist2(m.pos) < 70 * 70) try { CBZ.gore(m.pos.x, m.pos.y + 1.1, m.pos.z, { amount: 0.8, dir: { x: dx, y: 0.1, z: dz } }); } catch (e) {} if (h.kind === "technical") { h.st = "held"; h.v = 0; } else bolt(h, imp); return true;
  };
  function wreck(h, imp) { const m = h.rider; h.st = "dead"; h.v = 0; h.smoke = 14; if (m) { h.rider = null; if (MB().dismount && m.mount) MB().dismount(m, imp); off(m, h, -1.5, 0.3); } if (CBZ.sfx) CBZ.sfx("crash", { dist: Math.sqrt(A.camDist2(h)) }); }
  // nobody on it, and everything is loud
  function bolt(h, imp) { h.st = "loose"; h.t = 0; let a = h.yaw + (A.rnd() - 0.5) * 1.2; const p = imp && imp.by && imp.by.pos; if (p) a = Math.atan2(h.x - p.x, h.z - p.z) + (A.rnd() - 0.5) * 0.9; h.boltY = a; h.calm = 3.5 + A.rnd() * 4; h.T = null; snd("neigh", h, 0.9); }
  function stepLoose(h, dt) {
    h.t += dt; if (h.by && (!up(h.by) || !h.by._catch)) h.by = null; h.fear = Math.max(0, h.fear - 0.15 * dt); const run = h.t < h.calm; if (!run && h.t > h.calm + 9 && !h.by) { h.calm = 0; h.t = 10; h.boltY = h.yaw + (A.rnd() - 0.5) * 2; h.graze = 0; } let sp = run ? 9.5 * clamp((h.calm - h.t) / 2, 0.35, 1) : h.t < h.calm + 3.2 ? 1.5 : 0; if (h.by) sp = 0; const R = hyp(h.x - A.cx(), h.z - A.cz()); if (R > A.R() * 0.92) h.boltY = Math.atan2(A.cx() - h.x, A.cz() - h.z) + 0.6;
    h.yaw = turn(h.yaw, h.boltY, Math.min(2.2, 6 / Math.max(1.5, h.v)) * dt); h.v += clamp(sp - h.v, -4 * dt, 3.6 * dt); h.x += Math.sin(h.yaw) * h.v * dt; h.z += Math.cos(h.yaw) * h.v * dt; A.push(h, 0.7); h.roll *= Math.exp(-4 * dt); ground(h, dt); h.way += h.v * dt;
    if (!run && h.v < 1.7 && !h.by && (h.ask = (h.ask || 0) - dt) < 0) { h.ask = 0.8; let b = null, bd = A.quiet() ? 40 : 24; for (const q of A.men()) { if (!up(q) || q.isYou || q.ride || q.own && !q.own.lets || q.routed && h.team !== q.team || q._catch || !(q._rode || q._lost === h || A.quiet())) continue; if (!A.quiet() && q.tgt && up(q.tgt) && q.sees && hyp(q.tgt.pos.x - q.pos.x, q.tgt.pos.z - q.pos.z) < 24) continue; const d = hyp(q.pos.x - h.x, q.pos.z - h.z) - (q._lost === h ? 12 : 0); if (d < bd) { bd = d; b = q; } } if (b && (!A.quiet() || A.rnd() < 0.4)) { h.by = b; b._catch = { h, ph: "go", t: 0 }; if (W.line) W.line.rise(b); b.own = CATCH; b.formed = false; b.tgt = null; } }
  }
  // up to it slowly, a hand on the bridle, a foot up and over
  const CATCH = {
    step(m, dt) {
      const k = m._catch, h = k && k.h; if (!h || h.st !== "loose") { drop(m); return; } k.t += dt; const lx = h.x + Math.cos(h.yaw) * 0.95, lz = h.z - Math.sin(h.yaw) * 0.95;
      if (k.ph === "go") { const d = hyp(lx - m.pos.x, lz - m.pos.z); if (k.t > 14) { h.by = null; h.calm = 0; drop(m); return; } W.line.walk(m, lx, lz, d > 6 ? 5.4 : 1.5, dt, 0.25); if (d < 0.45) { k.ph = "hold"; k.t = 0; m.speed = 0; } }
      else if (k.ph === "hold") { m.speed = 0; m.yaw = turn(m.yaw, h.yaw - PI / 2, 5 * dt); if (k.t > 0.9) { if (A.quiet()) { k.ph = "stand"; k.t = 0; if (m.team !== h.team || h.of && h.of !== m) claim(m, h); return; } k.ph = "up"; k.t = 0; k.x = m.pos.x; k.z = m.pos.z; k.y = m.pos.y; snd("snort", h, 0.8); } }
      else if (k.ph === "stand") { m.speed = 0; h.v = 0; }
      else { const u = Math.min(1, k.t / 0.85), e = u * u * (3 - 2 * u); m.ride = h; seatAt(m); const X = m.pos.x, Y = m.pos.y, Z = m.pos.z; m.ride = null; m.pos.x = k.x + (X - k.x) * e; m.pos.z = k.z + (Z - k.z) * e; m.pos.y = k.y + (Y - k.y) * Math.sin(u * PI / 2) + 0.12 * Math.sin(PI * u); m.yaw = turn(m.yaw, h.yaw, 3.4 * dt); if (u >= 1) mountUp(m, h); }
    },
    pose(m, dt) { const k = m._catch, ch = m.char; if (!ch) return; m.group.rotation.set(0, m.yaw, 0); if (W.line) W.line.sling(m, true, dt); if (k && k.ph === "up") { ch.riding = { width: 0.62, moving: false, phase: 0, airborne: false }; } CBZ.animChar(ch, m.speed || 0, dt); },
  };
  function claim(m, h) { if (h.of && h.of !== m && h.of.s && h.of.s.mount === h.kind) h.of.s.mount = null; if (m.s && !m.s.mount) m.s.mount = h.kind; h.team = m.team; h.of = m; }
  function drop(m) { if (W.line) W.line.sling(m, false, 0, true); m._catch = null; m.own = null; m.formed = false; m.seatX = null; m.group.rotation.set(0, m.yaw, 0, "XYZ"); m.thinkAt = A.now(); m.target.set(m.pos.x, 0, m.pos.z); if (m.char) m.char.riding = null; }
  function mountUp(m, h) {
    claim(m, h); m._catch = null; h.by = null; h.rider = m; h.st = "ok"; h.fear = 0.2; h.flee = false; h.bolt = 0; let T = null, bd = 1e9; for (const q of troops) if (!q.dead && !q.car && q.side === m.side) { const d = hyp(q.x - h.x, q.z - h.z); if (d < bd) { bd = d; T = q; } }
    if (!T) { T = { side: m.side, wing: h.z > m.side.comZ ? 1 : -1, men: [], n0: 1, st: "wait", x: h.x, z: h.z, yaw: h.yaw, v: 0, u: { side: m.side, key: m.side.key, men: [], live: 1, troop: true, heard: m.side.order, told: true, fireT: -1, formed: false, sq: 0, x: h.x, z: h.z, form: "line" }, rash: 0.2, runs: 1 }; troops.push(T); A.units().push(T.u); } if (m.unit && !m.unit.troop) { const i = m.unit.men.indexOf(m); if (i >= 0) m.unit.men.splice(i, 1); } T.men.push(m); T.u.men = T.men; T.n0 = Math.max(T.n0, T.men.length); m.unit = T.u; h.T = T; h.k = T.men.length - 1; m.ride = h; m.own = RIDE; m.rad = 0.85; m._rode = true; m.mount = { kind: h.kind, hp: h.hp, maxHp: h.hp0, dead: false, phase: 0, t: 0 };
  }

  // ============================================================ the loop
  C.step = function (dt) {
    if (!A || !horses.length) return; t += dt; if ((thinkT -= dt) <= 0) { thinkT = 0.4; for (const T of troops) if (!T.dead) { for (const m of T.men) if (m.ride) m._rode = true; think(T); } }
    for (const T of troops) if (!T.dead) stepTroop(T, dt);
    for (const h of horses) {
      if (h.st === "loose") stepLoose(h, dt); else if (h.st === "fall") {
        h.t += dt; const k = Math.min(1, h.t / 0.6); h.v *= Math.exp(-2.1 * dt); h.x += Math.sin(h.yaw) * h.v * dt; h.z += Math.cos(h.yaw) * h.v * dt; h.y = A.ground(h.x, h.z); h.roll = h.side * 1.5 * k * k; h.pitch = 0.35 * Math.sin(PI * k); if (k >= 1 && !h.down) { h.down = true; snd("thud", h, 1.8); if (CBZ.bulletImpact && A.camDist2(h) < 8000) { _v.set(h.x, h.y + 0.05, h.z); for (let i = 0; i < 3; i++) try { CBZ.bulletImpact(_v, { x: 0, y: 1, z: 0 }, { kind: "dust", power: 3 }); } catch (e) {} } } if (h.t > h.kick) h.st = "dead";
      }
    }
    // two horses do not stand in one place
    for (let i = 0; i < horses.length; i++) { const a = horses[i]; if (a.st === "gone" || a.st === "dead" || a.st === "fall") continue; for (let j = i + 1; j < horses.length; j++) { const b = horses[j]; if (b.st === "gone" || b.st === "dead" || b.st === "fall") continue; const dx = a.x - b.x, dz = a.z - b.z, d = dx * dx + dz * dz; if (d < 2.6 && d > 1e-4) { const q = Math.sqrt(d), k = (1.61 - q) * 0.25 / q; a.x += dx * k; a.z += dz * k; b.x -= dx * k; b.z -= dz * k; } } }
    if ((C._hv = (C._hv || 0) - dt) <= 0) { let q = null, bd = 70; const e = CBZ.camera.position; for (const h of horses) if (h.v > 2.2 && h.kind !== "technical" && h.st !== "gone") { const d = hyp(h.x - e.x, h.z - e.z) * (0.6 + Math.random() * 0.8); if (d < bd) { bd = d; q = h; } } C._hv = q ? 0.06 + Math.random() * 0.05 : 0.25; if (q) snd("hoof", q, Math.min(1, q.v / 8)); }
  };
  const _v = new THREE.Vector3();
  const gait = (h) => (h.st === "rear" ? "rear" : h.st === "fall" || h.st === "dead" ? "kick" : h.v < 0.3 ? "stand" : h.v < 2.4 ? "walk" : h.v < 4.9 ? "trot" : h.v < 8.4 ? "canter" : "gallop");
  C.draw = function (dt) {
    if (!A || !horses.length) return; if (herd) herd.begin(); for (const k in cols) cols[k].begin();
    for (const h of horses) {
      if (h.st === "gone") continue; if (h.kind !== "horse") { const c = cols[h.kind]; if (c) c.place(h.x, h.y - (h.st === "dead" && h.kind === "camel" ? 0.1 : 0), h.z, h.yaw, h.v, h.way * (h.kind === "camel" ? 1.6 : 1), 0xffffff, h.st === "fall" || h.st === "dead" && h.kind === "camel" ? Math.min(1, h.t * 1.6) : 0); if (h.smoke > 0 && CBZ.bulletImpact) { h.smoke -= dt; if (Math.random() < dt * 9) { _v.set(h.x, h.y + 1.3, h.z); try { CBZ.bulletImpact(_v, { x: 0, y: 1, z: 0 }, { kind: "dust", power: 2.4 }); } catch (e) {} } } continue; }
      if (!herd) continue; const c = gait(h), K = B.clip("horse", c) || {}; if (h._c !== c) { h._c0 = h._c; h._p0 = h._ph || 0; h._w = h._c ? 1 : 0; h._c = c; if (K.once) h._ph = 0; } if (h._w > 0) h._w = Math.max(0, h._w - dt / 0.22);
      if (c === "rear") h._ph = Math.min(1, h.t / 1.6); else if (c === "kick") h._ph = h.st === "dead" ? 0.02 : h.t < 0.6 ? 0.02 : frac((h.t - 0.6) * (1.0 - 0.09 * h.t)); else if (K.stride) h._ph = frac((h._ph || 0) + dt * h.v / K.stride); else h._ph = frac((h._ph || h.i * 0.37) + dt / (K.T || 2));
      const k = Math.min(1, Math.abs(h.roll) / 1.5), lies = h.st === "fall" || h.st === "dead", upY = lies ? 0.30 * k : 0, sx = lies ? 0.62 * k * (Math.sign(h.roll) || 1) : 0; herd.add(h.x + Math.cos(h.yaw) * sx, h.y + upY, h.z - Math.sin(h.yaw) * sx, h.yaw, h.pitch, h.roll, h.coat, h._c, h._ph, h._c0, h._p0, h._w, h.tint, upY);
      if (h.v > 7 && (h.hz = (h.hz || 0) - dt) <= 0) { h.hz = 0.9; if (W.line) W.line.haze(h.x, h.z, 2.6); }
      if (h.v > 4 && Math.random() < dt * h.v * 0.35 && CBZ.bulletImpact && A.camDist2(h) < 5000) { _v.set(h.x - Math.sin(h.yaw) * 0.8, h.y + 0.05, h.z - Math.cos(h.yaw) * 0.8); try { CBZ.bulletImpact(_v, { x: 0, y: 1, z: 0 }, { kind: "dust", power: 0.9 }); } catch (e) {} }
    }
    if (herd) herd.commit(); for (const k in cols) cols[k].end();
  };
  // your round: along the barrel's line, does a horse stand in it before anything else does
  C.youShot = function (dmg) {
    if (!A || !horses.length) return; const cam = CBZ.camera, o = cam.position, d = _v.set(0, 0, -1).applyQuaternion(cam.quaternion); let best = null, bs = 170;
    for (const h of horses) { if (h.st === "gone" || h.st === "dead" || h.team === "mine" && h.rider) continue; const s = Math.sin(h.yaw), c = Math.cos(h.yaw), lies = h.st === "fall"; for (const q of [-0.45, 0.1, 0.65, 1.05]) { const cx = h.x + s * q, cy = h.y + (lies ? 0.4 : q > 1 ? 1.65 : 1.15), cz = h.z + c * q, k = (cx - o.x) * d.x + (cy - o.y) * d.y + (cz - o.z) * d.z; if (k < 0.5 || k > bs) continue; const r = h.kind === "technical" ? 0.8 : q > 1 ? 0.24 : 0.36, ex = o.x + d.x * k - cx, ey = o.y + d.y * k - cy, ez = o.z + d.z * k - cz; if (ex * ex + ey * ey + ez * ez < r * r) { bs = k; best = h; } } }
    if (!best || A.blocked(o.x, o.y, o.z, o.x + d.x * (bs - 0.6), o.y + d.y * (bs - 0.6), o.z + d.z * (bs - 0.6))) return; hitHorse(best, dmg || 30, { by: A.you() });
  };
  C.end = function () { if (herd) herd.dispose(); for (const k in cols) cols[k].dispose(); herd = null; cols = {}; horses = []; troops = []; A = null; };
  C.state = () => ({ horses, troops, herd, cols });
})();

/* ============================================================
   systems/prisonturf.js — A PIECE OF THE YARD THAT IS SOMEBODY'S.

   The cars always had a spot each; it was a random point in a circle, so six
   men on one looked like six strangers. Now:

     THE KNOT     they stand in a ring round the man who runs them, facing in,
                  and one of them faces out: he is watching for the rest.
     WALKING IN   on ground that is not yours it goes by degrees. Heads come
                  up. The talk stops, whoever is sitting gets up. One man
                  steps into your path, two come up behind his shoulders. He
                  says it. Then it is the old ladder (ai.js prisonDemand):
                  he warns, and he puts hands on you. Walk off at any point
                  and it stops there; come back and they skip the early part.
     THE OTHERS   an inmate who cuts across another car's ground gets the
                  same man in his path, and goes round, or does not.
     WHAT YOU ARE a man who respects you or is afraid of you steps off your
                  line and looks at the ground. One who likes you gives you
                  a nod. One who thinks nothing of you stays where he is.

     CBZ.prisonTurf.post(n, car)   where he stands on his car's spot
     CBZ.prisonTurf.state()        for a probe
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now;
  const PC = () => CBZ.prisonCars;
  const pos = (n) => n.group.position;
  const carOf = (n) => { const P = PC(); return P ? P.carOf(n) : -1; };
  const pick = (a) => a[(rng() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  /* ================================================================ THE KNOT
     Slot 0 is the man the rest stand round: his back to the nearest wall is
     too much to ask of a yard, so he faces the middle of it. */
  const SLOTS = 9;
  const knots = [];                                  // per car: [{x, z, yaw, n, until}]
  function knot(car) {
    if (knots[car]) return knots[car];
    const P = PC(), Y = P && P.CARS[car] && P.CARS[car].yard; if (!Y) return null;
    const NAV = CBZ.prisonNav; if (NAV && !NAV.ready()) return null;
    const ok = (x, z) => !NAV || NAV.standable(x, z);
    // the middle of it is the first bit of open floor out from the spot's own centre
    let cx = Y.x, cz = Y.z, best = -1;
    for (let i = 0; i < 25; i++) {
      const r = i ? 0.7 * Math.ceil(i / 8) * 1.1 : 0, a = i * 2.399;
      const x = Y.x + Math.cos(a) * r, z = Y.z + Math.sin(a) * r;
      let s = 0; for (let k = 0; k < 8; k++) if (ok(x + Math.cos(k * 0.785) * 1.25, z + Math.sin(k * 0.785) * 1.25)) s++;
      s -= r * 0.2; if (ok(x, z)) s += 1;
      if (s > best) { best = s; cx = x; cz = z; }
    }
    const S = [], a0 = Math.atan2(20 - cz, 0 - cx);   // toward the middle of the yard
    for (let i = 0; i < 6; i++) {
      // an open horseshoe: the head man at the back of it, the mouth toward the yard
      const a = a0 + Math.PI + (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.92), r = 1.05 + 0.18 * ((i * 7) % 3) / 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (ok(x, z)) S.push({ x, z, yaw: Math.atan2(cx - x, cz - z), n: null, until: 0, k: i });
    }
    for (let i = 0; i < 3; i++) {
      const a = a0 + [0.55, -0.7, Math.PI * 0.9][i], r = 2.5 + 0.3 * i, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (ok(x, z)) S.push({ x, z, yaw: Math.atan2(x - cx, z - cz), n: null, until: 0, k: SLOTS - 1 - i, out: true });
    }
    S.cx = cx; S.cz = cz; S.r = Y.r;
    return (knots[car] = S);
  }
  function post(n, car) {
    const S = knot(car); if (!S || !S.length) return null;
    const t = now(), lead = !!n.isLeader;
    let q = null;
    for (const s of S) if (s.n && (s.until < t || s.n.dead || s.n._ward || !s.n._carErrand || s.n._carErrand.post !== s)) s.n = null;
    if (lead) { q = S[0]; if (q.n && q.n !== n) { const o = q.n; q.n = null; if (PC().release) PC().release(o); } }
    else if (n.crewRole === "lookout") q = S.find((s) => s.out && !s.n) || null;
    if (!q) { const f = S.filter((s) => !s.n && s.k !== 0); if (!f.length) return null; q = f.length > 2 && rng() < 0.7 ? f[(rng() * Math.min(4, f.length)) | 0] : f[(rng() * f.length) | 0]; }
    const secs = (lead ? 45 : 16) + rng() * 30;
    q.n = n; q.until = t + secs + 12;
    return { x: q.x, z: q.z, yaw: q.yaw + (rng() - 0.5) * 0.3, secs, post: q };
  }

  /* ============================================================ WALKING IN ON IT */
  const LINE = {
    step: ["You lost?", "Where you going?", "This ain't your side.", "Help you with something?"],
    again: ["You again.", "We did this already.", "What did I say?"],
    go: ["Keep walking.", "That's what I thought.", "Go on."],
    demand: ["Walk around.", "Back the way you came.", "Turn around."],
    warn: ["I ain't asking twice.", "Last time I say it."],
    npc: ["Go around.", "Not through here.", "Wrong way, man."],
    npcYes: ["Alright, alright.", "My bad.", "I'm going."],
    npcNo: ["Make me.", "It's a yard. I'm walking.", "Move, then."],
    hi: ["Alright.", "What's good.", "Hey."],
    boss: ["Go ahead.", "All you.", "Excuse me."],
  };
  const mem = [];                                    // per car: how often you have been walked off it
  const T = { car: -1, rung: 0, t: 0, in: 0, blocker: null, backs: [], handed: false, out: 0, said: 0 };
  const watchers = [];

  function pl() { return CBZ.player; }
  function playerCounts() {
    const g = CBZ.game, p = pl();
    if (!p || p.dead || g.state !== "playing" || g.role === "cop" || Math.abs(p.pos.y) > 1) return false;
    if (p.driving || p._propSeat || p._propLie || (p.captureState && p.captureState !== "normal")) return false;
    if (CBZ.playerDowned && CBZ.playerDowned()) return false;
    if (CBZ.playerArmed && CBZ.playerArmed()) return false;       // a gun in the yard is a different conversation
    return !(CBZ.prisonRiot && CBZ.prisonRiot.on()) && !(CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active());
  }
  // whose ground is under him, and is it closed to him
  function groundAt(x, z, pad) {
    const P = PC(); if (!P) return -1;
    let best = -1, bd = 1e9;
    for (let i = 0; i < P.CARS.length; i++) {
      const Y = P.CARS[i].yard, S = knots[i], cx = S ? S.cx : Y.x, cz = S ? S.cz : Y.z, d = Math.hypot(x - cx, z - cz);
      if (d < Math.min(Y.r, 5) + pad && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function closedTo(car) {
    const P = PC(), mine = P.playerCar(); if (car < 0 || car === mine) return false;
    const st = CBZ.gangStanding ? CBZ.gangStanding(car) : 0;
    if (st >= 18) return false;
    return !(CBZ.gangProtection && CBZ.gangProtection(car) > 0);
  }
  const blk = () => (CBZ.prisonSchedule && CBZ.prisonSchedule.id ? CBZ.prisonSchedule.id() : "");
  // the men of that car who are standing on it now
  function holders(car, out) {
    out.length = 0; const S = knots[car]; if (!S) return out;
    for (const n of CBZ.npcs) if (n && !n._crowd && n.group && DUTY.able(n) && carOf(n) === car && n.role !== "merchant" && n.role !== "dealer" && Math.hypot(pos(n).x - S.cx, pos(n).z - S.cz) < 8.5) out.push(n);
    return out;
  }
  const _h = [];
  const nerve = (n) => ((n.personality && n.personality.nerve) || 0.5) + (n.crewRole === "enforcer" ? 0.6 : 0) + (n.isLeader ? -0.3 : 0) + (CBZ.behaviorOf ? CBZ.behaviorOf(n).init * 0.8 : 0);

  function watch(n, secs) {
    // heads come up: he turns to you where he stands and his own talk stops
    n._turfWatch = now() + secs;
    if (n.aiState === "socialize") { n.aiState = "wander"; n.social = null; }
    n.pause = Math.max(n.pause || 0, secs);
    if (watchers.indexOf(n) < 0) watchers.push(n);
  }
  function standUp(n) { if (n._propSeat && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} if (CBZ.prisonBrain && CBZ.prisonBrain.stoodUp) CBZ.prisonBrain.stoodUp(n, 20); } }

  // the man in your path: between you and what is behind him, a pace and a half off
  function blockDuty(car) {
    return { kind: "block", near: true, end(n) { if (T.blocker === n) T.blocker = null; }, think(n, dt, D) {
      if (T.car !== car || (T.rung < 3 && !T.leaving)) return null;
      const p = pl().pos, q = pos(n), S = knots[car];
      if (T.leaving) { DUTY.pose(n, null); return now() < T.leaving ? DUTY.hold(n, p.x, p.z) : null; }
      let dx = S.cx - p.x, dz = S.cz - p.z; const l = Math.hypot(dx, dz) || 1;
      // your own heading counts for more than where the middle is
      const v = T.v; if (v > 0.4) { dx = dx / l * 0.45 + T.vx / v * 0.55; dz = dz / l * 0.45 + T.vz / v * 0.55; } else { dx /= l; dz /= l; }
      const m = Math.hypot(dx, dz) || 1, r = 1.25, x = p.x + dx / m * r, z = p.z + dz / m * r, d = Math.hypot(x - q.x, z - q.z);
      if (d < 0.45 || (D.there && d < 0.9)) {
        if (!D.there) { D.there = now(); T.at = now(); DUTY.say(n, mem[car] > 0 ? LINE.again : LINE.step, 2); }
        DUTY.pose(n, "foldarms");
        return DUTY.hold(n, p.x, p.z);
      }
      if (d > 1.4) DUTY.pose(n, null);
      return d > 2.5 ? DUTY.go(n, x, z, 1.35, 0.3) : DUTY.sidle(n, x, z, 0.9, 0.3, p.x, p.z);
    } };
  }
  // the two who come up behind his shoulders
  function backDuty(car, side) {
    return { kind: "backs", near: true, end(n) { const i = T.backs.indexOf(n); if (i >= 0) T.backs.splice(i, 1); }, think(n, dt, D) {
      const b = T.blocker || T.speaker; if (T.car !== car || !b || !b.group || b.dead || (T.leaving && now() > T.leaving) || D.t > 45) return null;
      const p = pl().pos, q = pos(b); let dx = q.x - p.x, dz = q.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const x = q.x + dx * 0.75 + dz * side * 0.95, z = q.z + dz * 0.75 - dx * side * 0.95;
      if (Math.hypot(x - pos(n).x, z - pos(n).z) < (D.there ? 1.1 : 0.45)) { D.there = true; DUTY.pose(n, side > 0 ? "foldarms" : "standoff"); return DUTY.hold(n, p.x, p.z); }
      D.there = false; DUTY.pose(n, null);
      return DUTY.go(n, x, z, 1, 0.3);
    } };
  }
  function letGo(line) {
    if (T.blocker && line && T.blocker._duty) DUTY.say(T.blocker, line, 1.8);
    T.leaving = now() + 2.6;
    if (T.rung >= 3) mem[T.car] = Math.min(3, (mem[T.car] || 0) + 1);
  }
  function clearT() { for (const n of [T.blocker].concat(T.backs)) if (n && n._duty && (n._duty.kind === "block" || n._duty.kind === "backs")) DUTY.drop(n, "over"); T.car = -1; T.rung = 0; T.in = 0; T.blocker = null; T.speaker = null; T.backs.length = 0; T.handed = false; T.leaving = 0; T.out = 0; }

  let px = 0, pz = 0;
  function player(dt) {
    const p = pl().pos;
    T.vx = (T.vx || 0) + ((p.x - px) / dt - (T.vx || 0)) * 0.6; T.vz = (T.vz || 0) + ((p.z - pz) / dt - (T.vz || 0)) * 0.6; T.v = Math.hypot(T.vx, T.vz); px = p.x; pz = p.z;
    if (T.v > 12) { T.vx = T.vz = T.v = 0; }
    const b = blk(), open = b === "yard" || b === "work" || b === "";
    if (!open || !playerCounts()) { if (T.car >= 0) clearT(); return; }
    const near = groundAt(p.x, p.z, 3.2), on = groundAt(p.x, p.z, T.car >= 0 ? 0.6 : 0);
    if (T.leaving) { if (now() > T.leaving) clearT(); return; }
    if (T.car >= 0 && near !== T.car) { if (T.rung >= 3 && !T.handed) letGo(LINE.go); else if (T.handed) { T.leaving = now() + 1.5; } else clearT(); return; }
    if (near < 0 || !closedTo(near) || !knot(near)) { if (T.car >= 0 && !T.leaving) clearT(); return; }
    if (T.car < 0) { T.car = near; T.rung = 0; T.in = 0; T.handed = false; }
    const men = holders(near, _h); if (!men.length) return;
    men.sort((a, c) => Math.hypot(pos(a).x - p.x, pos(a).z - p.z) - Math.hypot(pos(c).x - p.x, pos(c).z - p.z));
    // 1. heads come up
    for (let i = 0; i < Math.min(4, men.length); i++) if (DUTY.free(men[i])) watch(men[i], 1.2);
    T.rung = Math.max(T.rung, 1);
    // a man they are afraid of gets looked at and nothing else
    let fear = 0; for (const m of men) fear += (m.playerFear || 0) + Math.max(0, (m.rep || 0) - 25) * 0.1; fear /= men.length;
    if (on !== near) { T.in = Math.max(0, T.in - dt * 0.5); if (T.rung >= 3 && !T.handed) { T.out += dt; if (T.out > 1.2) letGo(LINE.go); } return; }
    T.out = 0;
    T.in += dt * (1 + 0.6 * (mem[near] || 0)) * (T.v < 0.4 ? 1.25 : 1);
    if (fear > 5) return;
    // 2. on your feet
    if (T.in > 1.1 && T.rung < 2) { T.rung = 2; for (const m of men) standUp(m); }
    // 3. one of them steps in your way
    if (T.in > 2.4 && T.rung < 3) {
      const c = men.filter((m) => DUTY.free(m) && Math.hypot(pos(m).x - p.x, pos(m).z - p.z) < 10).sort((a, c2) => nerve(c2) - nerve(a));
      if (!c.length) return;
      T.rung = 3; T.blocker = T.speaker = c[0]; T.at = 0; DUTY.give(c[0], blockDuty(near));
      for (let i = 1; i < Math.min(3, c.length); i++) { T.backs.push(c[i]); DUTY.give(c[i], backDuty(near, i === 1 ? 1 : -1)); }
      return;
    }
    // 4. he says it once, and from there it is the ladder every demand in here climbs
    if (T.rung === 3 && !T.handed) {
      if (!T.blocker) { T.rung = 2; T.in = 1.2; return; }
      if (T.at && now() - T.at > (mem[near] ? 1.6 : 3)) {
        const m = T.blocker, PD = CBZ.prisonDemand, car = near;
        if (PD && PD.busy(m)) return;
        DUTY.drop(m, "word"); T.speaker = m; T.handed = true; T.rung = 4; mem[near] = Math.min(3, (mem[near] || 0) + 1);
        const ok = PD && PD.begin(m, "rules", { gang: m.gang, lines: { demand: [pick(LINE.demand)], warn: LINE.warn, comply: LINE.go, gaveup: ["Next time."] }, inside: () => groundAt(pl().pos.x, pl().pos.z, 0.8) === car });
        if (!ok && CBZ.requestInmateHunt) CBZ.requestInmateHunt(m, 6, "rules");
      }
    }
    // the hands are out: whoever came up with him is in it too
    if (T.handed && T.speaker && (T.speaker.huntPlayer || 0) > 0 && !T.hit) { T.hit = now(); const b2 = T.backs[0]; if (b2 && CBZ.requestInmateHunt && (mem[near] || 0) > 1) { DUTY.drop(b2, "in"); CBZ.requestInmateHunt(b2, 5, "rules"); } }
    if (T.hit && now() - T.hit > 20) T.hit = 0;
  }

  /* =========================================================== THE OTHERS' TURN
     An inmate of another car on their ground: one man, one line, and he goes
     round. If the two cars are already sour he may not. */
  let N = null, nCD = 8;
  const soon = [];                                   // done at the top of the next tick, outside anybody's own think
  function inmates(dt) {
    nCD -= dt;
    if (N) { if (!N.a._duty && !N.b._duty) { N = null; nCD = 28 + rng() * 30; } return; }
    if (nCD > 0 || T.rung >= 3) return;
    const b = blk(); if (b !== "yard" && b !== "work") return;
    const p = pl().pos;
    for (const a of CBZ.npcs) {
      if (!a || a._crowd || !a.group || a.role === "merchant" || a.role === "dealer" || !DUTY.free(a)) continue;
      const q = pos(a); if (Math.hypot(q.x - p.x, q.z - p.z) > 42 || a._propSeat) continue;
      const mine = carOf(a), car = groundAt(q.x, q.z, -0.8); if (mine < 0 || car < 0 || car === mine || !knots[car]) continue;
      if (Math.hypot(a.target.x - q.x, a.target.z - q.z) < 1.5) continue;     // he is standing there talking to somebody
      const c = holders(car, _h).filter((m) => DUTY.free(m) && !m._propSeat).sort((x, y) => nerve(y) - nerve(x)); if (!c.length) continue;
      const m = c[0]; if (Math.hypot(pos(m).x - q.x, pos(m).z - q.z) > 9) continue;
      start(a, m, car); return;
    }
    nCD = 1.5;
  }
  function start(a, m, car) {
    const S = knots[car], ten = PC().tension(carOf(a), car), sour = rng() < Math.max(0, (ten - 22) / 110) * (0.4 + (CBZ.behaviorOf ? CBZ.behaviorOf(a).init : 0.5));
    N = { a, b: m, st: 0, t: 0, sour };
    // out the way he came in, round the edge
    const q = pos(a); let ax = q.x - S.cx, az = q.z - S.cz; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    const E = { x: S.cx + ax * (S.r + 3.5) - az * 3, z: S.cz + az * (S.r + 3.5) + ax * 3 };
    DUTY.give(m, { kind: "block", think(n, dt, D) {
      if (!N || D.t > 14 || !a.group || a.dead) return null;
      const p = pos(a), d = Math.hypot(p.x - pos(n).x, p.z - pos(n).z);
      if (!D.there) { if (d > 1.7) return DUTY.go(n, p.x, p.z, 1.15, 1.5); D.there = D.t; N.st = 1; DUTY.say(n, LINE.npc, 2); }
      DUTY.pose(n, D.t - D.there < 5 ? "foldarms" : null);
      if (d > 5.5 || D.t - D.there > 8) return null;
      return DUTY.hold(n, p.x, p.z);
    } });
    DUTY.give(a, { kind: "walkedOff", think(n, dt, D) {
      if (!N || D.t > 20) return null;
      const p = pos(m);
      if (N.st === 0) { if (D.t > 8) return null; return D.t < 0.6 ? 0.6 : DUTY.hold(n, p.x, p.z); }
      if (!D.s) D.s = D.t;
      if (D.t - D.s < 2.1) { if (N.sour) DUTY.pose(n, "standoff"); return DUTY.hold(n, p.x, p.z); }
      if (!D.said) {
        D.said = 1; DUTY.say(n, N.sour ? LINE.npcNo : LINE.npcYes, 2); PC().addTension && PC().addTension(carOf(n), car, N.sour ? 3 : 1);
        if (CBZ.prisonBeef) CBZ.prisonBeef.add(n, m, 6);
      }
      if (N.sour) { if (D.t - D.s < 4) return DUTY.hold(n, p.x, p.z); DUTY.drop(m, "fight"); soon.push(() => CBZ.prisonStartFight && DUTY.able(n) && DUTY.able(m) && CBZ.prisonStartFight(n, m)); return null; }
      const v = DUTY.go(n, E.x, E.z, 0.95, 0.8); return v > 0 ? v : null;
    } });
  }

  /* ====================================================== WHAT THEY THINK OF YOU
     Twice a second, the men close in front of you as you walk. */
  let gT = 0;
  function manners(dt) {
    gT += dt; if (gT < 0.35) return; gT = 0;
    if (!playerCounts() || T.rung >= 2) return;
    const p = pl().pos, v = T.v || 0; if (v < 0.9) return;
    const hx = T.vx / v, hz = T.vz / v, t = now(), mine = PC().playerCar();
    for (const n of CBZ.npcs) {
      if (!n || n._crowd || !n.group || !DUTY.free(n) || n._propSeat || (n._manT || 0) > t) continue;
      const q = pos(n), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > 4.2 || d < 0.5) continue;
      const f = dx * hx + dz * hz, s = dx * hz - dz * hx; if (f < 0.4) continue;
      const rep = n.rep || 0, fear = n.playerFear || 0, like = (n.playerTrust || 0) >= 3 || (carOf(n) === mine && rep >= 0), scared = fear >= 4 || rep >= 40;
      if (scared && Math.abs(s) < 1.0 && f < 3.2) {
        // off your line, a pace and a half, eyes down
        n._manT = t + 14; const k = s >= 0 ? 1 : -1, tx = q.x + hz * k * 1.25, tz = q.z - hx * k * 1.25;
        if (CBZ.prisonNav && !CBZ.prisonNav.standable(tx, tz)) continue;
        const line = rng() < 0.35;
        DUTY.give(n, { kind: "giveway", near: true, think(m, dt2, D) {
          const c = pl().pos, w = D.gone ? 0 : DUTY.sidle(m, tx, tz, 0.8, 0.2, c.x, c.z); if (w > 0 && D.t < 2.5) return w;
          if (!D.gone) { D.gone = 1; if (line && rep >= 40) DUTY.say(m, LINE.boss, 1.6); }
          DUTY.hold(m, c.x, c.z); if (fear >= 4 && CBZ.npcAvert) CBZ.npcAvert(m, 0.6, c);
          return D.t < 3.4 ? 0 : null;
        } });
        return;
      }
      if (like && d < 3.4 && (n._hiT || 0) < t) {
        n._hiT = t + 70 + rng() * 60; n._manT = t + 6;
        if (CBZ.npcStare) CBZ.npcStare(n, 1.6, p);
        n._nodT = t; nodders.add(n);
        if (rng() < 0.4) DUTY.say(n, LINE.hi, 1.5);
        return;
      }
    }
  }
  // the nod itself: last thing on the neck each frame
  const nodders = new Set();
  function necks() {
    const t = now();
    for (const n of nodders) {
      const k = (t - n._nodT) / 0.75; if (k > 1 || k < 0 || !n.char || !n.char.neck) { nodders.delete(n); continue; }
      n.char.neck.rotation.x += (n._nodUp ? -1 : 1) * 0.24 * Math.sin(Math.PI * Math.min(1, k * 1.15));
    }
  }

  let acc = 0;
  CBZ.onUpdate(21.2, function (dt) {
    if (!DUTY.on() || !CBZ.game || CBZ.game.state !== "playing" || !CBZ.npcs || !pl() || !PC()) return;
    while (soon.length) { try { soon.pop()(); } catch (e) { console.warn("[turf]", e); } }
    // the ones who turned to look keep looking
    for (let i = watchers.length - 1; i >= 0; i--) { const n = watchers[i]; if (now() > (n._turfWatch || 0) || n._duty || !DUTY.able(n)) { watchers.splice(i, 1); continue; } const p = pl().pos; if (n._propSeat) { if (CBZ.npcStare && !(n._stT > now())) { n._stT = now() + 1; CBZ.npcStare(n, 1.4, p); } } else { n._faceYaw = Math.atan2(p.x - pos(n).x, p.z - pos(n).z); n._faceTTL = 0.3; n.target.set(pos(n).x, 0, pos(n).z); } }
    acc += dt; if (acc < 0.12) return; const d = acc; acc = 0;
    player(d); inmates(d); manners(d);
  });
  CBZ.onUpdate(91.2, function () { if (DUTY.on() && CBZ.npcs && CBZ.game.state === "playing") necks(); });
  // what you did on their ground is forgotten slowly: one time off a day
  let day = 0;
  DUTY.onReset(function () { clearT(); mem.length = 0; N = null; nCD = 8; watchers.length = 0; nodders.clear(); soon.length = 0; for (const S of knots) if (S) for (const s of S) s.n = null; });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { knots.length = 0; T.car = -1; N = null; });
  CBZ.onUpdate(0.6, function () { if (!DUTY.on()) return; const d = Math.floor(now() / 720); if (d !== day) { day = d; for (let i = 0; i < mem.length; i++) mem[i] = Math.max(0, (mem[i] || 0) - 1); } });

  CBZ.prisonTurf = {
    post, knot, groundAt, start,
    state() { return { car: T.car, rung: T.rung, in: +T.in.toFixed(1), blocker: T.blocker && T.blocker.data && T.blocker.data.name, backs: T.backs.length, handed: T.handed, leaving: !!T.leaving, mem: mem.slice(), npc: N ? [N.a.data && N.a.data.name, N.b.data && N.b.data.name, N.st, N.sour] : null }; },
  };
})();

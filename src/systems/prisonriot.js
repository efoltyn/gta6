/* ============================================================
   systems/prisonriot.js — THE DAY IT GOES.

   Four men fighting used to be called a riot. A riot has a cause everybody
   saw, a second when nobody moves, and one man who does:

     THE CAUSE     an inmate dead (at an officer's hands above all, or with
                   another set's blade in him), an officer down with the block
                   round him and no other near, a brawl nobody broke up. The
                   warmer the yard, the likelier. Never two in a day.
     THE QUIET     everybody in sight of it stops, gets up from the table, and
                   looks. Then somebody shouts.
     IT SPREADS    by who is next to whom. A man with rioters round him goes
                   with them or gets out, by his nerve; an officer at his
                   elbow holds him back.
     WHAT THEY DO  settle things with the other sets, throw the mess's trays,
                   stand in a crowd and dare the officers to come. Some of them
                   take the mess: the door shut and its handles tied, spare
                   mattresses dragged across the room and stood against it,
                   folding tables behind those, men leaning on the lot.
     THE LINE      officers form up abreast, order everybody down, and walk
                   forward together behind their shields. Most men's nerve goes
                   at three metres. Some run at it. At the mess they pull on
                   the door, get it open, and push until the pile goes over.
     THE END       comes by the line or by legs that will not carry them any
                   longer. Men on their knees are let up one at a time. Later,
                   three of those who were in it put the room back.

   The law side is not here: detection.js calls it a riot while on() is true,
   reinforcements.js brings the squad, the warden orders the lockdown and
   lockdown.js walks everybody who is not in it to his cell.

   CBZ.prisonRiot  { on(), at(), start({x, z, why, first, by}), end(why), state() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty || !CBZ.riotKit) return;
  const DUTY = CBZ.prisonDuty, KIT = CBZ.riotKit, now = DUTY.now, rng = DUTY.rng, P = CBZ.player;
  const DAY = 720, IN = KIT.IN, DOOR = KIT.DOOR;
  const q = (a, b) => (CBZ.qScale ? Math.round(CBZ.qScale(a, b)) : b);
  const pos = (a) => (a === P ? P.pos : a.group.position);
  const dist = (a, b) => Math.hypot(pos(a).x - pos(b).x, pos(a).z - pos(b).z);
  const flat = (a, x, z) => Math.hypot(pos(a).x - x, pos(a).z - z);
  const cars = () => CBZ.prisonCars;
  const carOf = (n) => (cars() ? cars().carOf(n) : -1);
  const inMess = (p, pad) => p.x > IN.x0 - (pad || 0) && p.x < IN.x1 + (pad || 0) && p.z > IN.z0 - (pad || 0) && p.z < IN.z1 + (pad || 0);
  const stand = (x, z) => !CBZ.prisonNav || CBZ.prisonNav.standable(x, z);
  const clear = (a, b) => !(CBZ.verbs && CBZ.verbs.lineBlocked && CBZ.verbs.lineBlocked(a.x, a.y || 0, a.z, b.x, b.z));
  const sfx = (name, x, z, volume) => { if (CBZ.worldSfx) { try { CBZ.worldSfx(name, x, z, { volume: volume || 1, ref: 12 }); } catch (e) {} } };
  const roar = (x, z, k) => { if (CBZ.crowdVoiceAt) { try { CBZ.crowdVoiceAt(x, z, { boo: 0.6, cheer: 0.5, size: Math.min(1, k), volume: 0.5 + 0.4 * k }); } catch (e) {} } };
  const pick = (a) => a[(rng() * a.length) | 0];

  const SAY = {
    officer: ["They killed him!", "He's dead! They killed him!", "You all saw that!"], blade: ["They got him! They got him!", "He's dead, man! He's dead!"],
    down: ["He's down! Go! Go!", "Now! Right now!"], brawl: ["Everybody! It's on!", "It's on! It's on!"],
    join: ["Let's go!", "That's it!", "Come on!", "Get up! Get up!"], out: ["I'm not in this.", "Come on, let's go. Let's go."],
    mess: ["Get inside! Get inside!", "The mess! Go! Go!"], door: ["Shut it! Shut it!", "Get the door!"], stack: ["Get the mattresses!", "Stack it up! Move!", "Get that table!"],
    hold: ["Hold it!", "Lean on it!", "Don't let them in!"], taunt: ["Come on in!", "Come get some!", "Where you at?", "That all you got?"],
    give: ["All right! All right!", "I'm down! I'm down!", "I'm done, man."], order: ["Get down! On the ground!", "Everybody on the ground! Now!"], again: ["Get down!", "Down! Get down!"],
    you: ["You! Get down!", "Back up! Get down!"], open: ["Open the door!", "Open it! Last time!"], push: ["Push!", "Again! Push!"], up: ["On your feet. Cells.", "Up. Walk."],
    pulled: ["What are you doing?", "Hey! Get off that!"],
  };

  let R = null, B = null, L = null, lastAt = -1e9, nextLook = 0, after = null, brawlT = 0;
  const FIGHTS = () => q(3, 6), CREW = () => q(12, 24);

  /* ================================================================== who */
  function nerveOf(n) {
    const b = CBZ.behaviorOf ? CBZ.behaviorOf(n) : { init: 0.4, retaliate: 0.5, fleeHurt: 0.4, guts: 0.5 }, t = cars() && cars().tension ? cars().tension() : 20;
    return Math.max(0, Math.min(1, 0.3 * b.init + 0.25 * (b.guts == null ? 0.5 : b.guts) + 0.2 * (1 - b.fleeHurt) + 0.2 * ((n.personality && n.personality.nerve) || 0.5) + t / 500 + (n.crewRole === "enforcer" ? 0.12 : 0)));
  }
  // staff in all but name stay out: the orderlies, the Doc, a man with a till
  function could(n) { return !!(n && n.group && !n._crowd && DUTY.able(n) && Math.abs(pos(n).y) < 1 && n.role !== "merchant" && !/^(Orderly|Doc)\b/.test((n.data && n.data.name) || "")); }
  function rec(n, st) {
    const r = { n, st, wind: 0.75 + rng() * 0.35 + 0.25 * (((n.ratings && n.ratings.toughness) || 50) / 100), nerve: nerveOf(n), car: carOf(n), rush: 0, at: now(), said: 0 };
    n._rz = r; n._rioting = st !== "out"; R.men.push(r); return r;
  }
  function leave(r, st) { r.st = st; r.n._rioting = false; }
  const live = (r) => (r.st === "in" || r.st === "bar" || r.st === "fight") && DUTY.able(r.n) && !r.n._lawBy;
  const fighting = (n) => n.aiState === "fight" || n.aiState === "flee" || !!n.foe || (n.huntPlayer || 0) > 0;
  const mine = (n) => !!(n._duty && n._duty.rz);
  function give(r, kind, D) { D.kind = kind; D.rz = true; D.near = true; return DUTY.give(r.n, D); }
  function men(f) { const o = []; if (R) for (const r of R.men) if (live(r) && (!f || f(r))) o.push(r); return o; }

  /* ============================================================== the cause */
  const SIGHT = 26;
  function witnesses(x, z) { const o = []; for (const n of CBZ.npcs || []) if (could(n) && DUTY.free(n) && flat(n, x, z) < SIGHT && clear({ x, y: 0, z }, pos(n))) o.push(n); return o; }
  function allowed() {
    const g = CBZ.game, S = CBZ.prisonSchedule, id = S && S.id ? S.id() : "";
    if (R || after && after.busy || g.state !== "playing" || now() < 90 || now() - lastAt < DAY * 1.2) return false;
    return !(id === "blackout" || id === "night" || id === "secure") && !(CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active());
  }
  function cause(why, x, z, p, by, victim) {
    if (!allowed()) return false;
    const W = witnesses(x, z), t = cars() && cars().tension ? cars().tension() : 20;
    if (W.length < 7 || rng() > p * (0.55 + t / 90)) return false;
    // the man who says it: his friend, or whoever has the least to lose
    let first = null, bs = -1; const c = victim && victim !== P ? carOf(victim) : -1;
    for (const n of W) { const s = nerveOf(n) + (c >= 0 && carOf(n) === c ? 0.35 : 0) - flat(n, x, z) * 0.01; if (s > bs) { bs = s; first = n; } }
    return start({ x, z, why, first, by, men: W, victim });
  }
  function look() {
    for (const n of CBZ.npcs || []) {
      if (!n || !n.group) continue;
      if (!n.dead) { n._rzDead = false; continue; }
      if (n._rzDead) continue; n._rzDead = true;
      if (n._crowd || now() - (n._killedAt || -1e9) > 3) continue;
      const k = n._killedBy, off = !!(k && (k.kind === "guard" || k.kind === "warden")), you = !!(k && CBZ.playerChar && k.group === CBZ.playerChar.group);
      if (cause(off ? "officer" : "blade", pos(n).x, pos(n).z, off ? 0.8 : k ? 0.28 : 0.1, you ? P : k, n)) return;
    }
    for (const g of CBZ.guards || []) {
      if (!g || !g.group) continue; const out = g.dead || (g.ko || 0) > 1;
      if (!out) { g._rzOut = false; continue; }
      if (g._rzOut) continue; g._rzOut = true;
      const p = pos(g); if (Math.abs(p.y) > 1.2) continue;
      const S = DUTY.nearScrew(p.x, p.z); if (S.d < 12) continue;
      const you = !!P && !P.dead && flat(P, p.x, p.z) < 4 && CBZ.game.role !== "cop";
      if (cause("down", p.x, p.z, g.dead ? 0.6 : 0.34, you ? P : null, null)) return;
    }
    // a brawl nobody has broken up
    const s = CBZ.lawSerious ? CBZ.lawSerious() : null, at = s === "riot" && CBZ.lawRiotAt ? CBZ.lawRiotAt() : null;
    if (!at) { brawlT = 0; return; }
    if ((brawlT += 0.5) === 4) cause("brawl", at.x, at.z, 0.6, null, null);
  }

  /* =============================================================== it begins */
  function start(o) {
    if (R || !DUTY.on() || !KIT.ready()) return false;
    const W = o.men || witnesses(o.x, o.z), first = o.first || W[0]; if (!first) return false;
    lastAt = now(); after = null;
    R = { why: o.why || "brawl", x: o.x, z: o.z, fx: o.x, fz: o.z, t0: now(), st: "quiet", hush: 1.7 + rng() * 1.2, men: [], first, by: o.by || null, n: 0, yell: 0, thin: 0, messAt: 0, lineAt: 0, rushAt: 0, told: false, peak: 0 };
    for (const n of W) if (n === first || DUTY.free(n)) {
      const r = rec(n, "hush"), lag = 0.1 + flat(n, o.x, o.z) * 0.03 + rng() * 0.45;
      if (!DUTY.free(n, "riot")) continue;
      give(r, "quiet", { think(m, dt, D) { if (!R || R.st !== "quiet") return D.t < 9 && R ? DUTY.hold(m, R.x, R.z) : null; return D.t < lag ? DUTY.hold(m) : DUTY.hold(m, R.x, R.z); } });
    }
    return true;
  }
  function breakout() {
    const f = R.first && DUTY.able(R.first) ? R.first : (R.men.find((r) => DUTY.able(r.n)) || {}).n;
    R.st = "loose"; R.loose = now(); R.first = f || null;
    if (f) { DUTY.say(f, SAY[R.why] || SAY.brawl, 2.4); }
    roar(R.x, R.z, 0.8);
    for (const r of R.men) {
      if (r.st !== "hush") continue;
      if (r.n === f || r.nerve > 0.40 + rng() * 0.28) { r.st = "in"; r.go = now() + (r.n === f ? 0 : 0.2 + rng() * 1.6); }
      else { leave(r, "out"); if (mine(r.n)) DUTY.drop(r.n, "out"); getOut(r.n); }
    }
    const k = men().length; if (k < 4) { finish("fizzled"); return; }
    R.messAt = now() + (inMess(R) ? 6 : 13) + rng() * 7; R.lineAt = now() + 7;
    if (CBZ.warden && CBZ.warden.incident) { try { CBZ.warden.incident("riot", { player: R.by === P, seen: true, at: { x: R.x, z: R.z } }); } catch (e) {} }
    if (cars() && cars().addTension && R.by && R.by !== P && R.victim) cars().addTension(carOf(R.victim), carOf(R.by), 10);
  }
  // the ones who want no part of it
  function getOut(n) {
    n._rzOut = R;
    if (rng() < 0.3) DUTY.say(n, SAY.out, 1.6);
    if (B && inMess(pos(n))) { corner(n); return; }
    DUTY.walkHome(n, { from: { x: R.x, z: R.z }, k: 1.55, near: true, kind: "out" });
  }
  // shut in with it: down against the far wall, hands where they can be seen
  function corner(n) {
    const z = pos(n).z < 14 ? 7.1 + rng() * 0.5 : 19.4 + rng(), x = -22.4 - rng() * 3.4;
    DUTY.give(n, { kind: "corner", near: true, rz: true, end(m) { if (m.char) m.char.surrender = false; }, think(m, dt, D) {
      if (!R || (!B && D.t > 4)) return null;
      if (!D.at0) { const v = DUTY.go(m, x, z, 1.5, 0.5); if (v > 0 && D.t < 9) return v; D.at0 = 1; }
      if (CBZ.moves.posture(m) !== "kneel" && now() > (D.k || 0)) { D.k = now() + 0.4; CBZ.moves.kneel(m, { face: Math.atan2(DOOR.x - pos(m).x, 14 - pos(m).z) }); }
      if (m.char) m.char.surrender = true;
      return DUTY.hold(m);
    } });
  }

  /* =============================================================== it spreads */
  function spread() {
    const act = men(); if (act.length >= CREW()) return;
    for (const n of CBZ.npcs || []) {
      if (!could(n) || n._rz && R.men.indexOf(n._rz) >= 0 || n._rzOut === R || !DUTY.free(n)) continue;
      const p = pos(n); let c = 0;
      for (const r of act) { const d = dist(r.n, n); if (d < 5.5 && Math.abs(pos(r.n).y - p.y) < 1) c += d < 2.5 ? 1.5 : 1; }
      if (!c) { n._rzP = Math.max(0, (n._rzP || 0) - 0.04); continue; }
      const v = nerveOf(n), S = DUTY.nearScrew(p.x, p.z);
      n._rzP = (n._rzP || 0) + (0.05 + 0.045 * c) * (0.5 + v) - (S.d < 5 ? 0.09 : 0);
      if (n._rzP < 1) { if (n._rzP > 0.35 && !n._propSeat) { let b = null, bd = 9; for (const r of act) { const d = dist(r.n, n); if (d < bd) { bd = d; b = r.n; } } if (b) { n._faceYaw = Math.atan2(pos(b).x - p.x, pos(b).z - p.z); n._faceTTL = 0.6; n.pause = Math.max(n.pause || 0, 0.6); } } continue; }
      n._rzP = 0;
      if (v > 0.42 + rng() * 0.26) { rec(n, "in"); if (rng() < 0.4) DUTY.say(n, SAY.join, 1.4); if (act.length + 1 >= CREW()) return; }
      else getOut(n);
    }
  }

  /* ======================================================= what each one does */
  function assign(r) {
    const n = r.n; if (r.go > now()) return;
    if (fighting(n)) { if (r.st !== "bar") r.st = "fight"; return; }
    if (r.st === "fight") r.st = "in";
    if (r.wind <= 0) { spent(r); return; }
    if (mine(n) || !DUTY.free(n, "riot")) return;
    if (r.st === "bar") { barJob(r); return; }
    const p = pos(n);
    if (B && inMess(p)) { r.st = "bar"; barJob(r); return; }
    if (rng() < 0.55 && fightCount() < FIGHTS()) { const f = rival(n, 7); if (f && CBZ.prisonStartFight) { CBZ.prisonStartFight(n, f); if (fighting(n)) { r.st = "fight"; return; } } }
    if (rng() < 0.6) { const T = KIT.tray.near(p.x, p.z, 15), v = T && (mark(n, 20) || across(n)); if (v) { throwDuty(r, T); return; } }
    mobDuty(r);
  }
  function fightCount() { let k = 0; for (const r of R.men) if (r.st === "fight" && fighting(r.n)) k++; return k; }
  function rival(n, r) {
    const PC = cars(); if (!PC || !PC.atOdds) return null; const c = carOf(n); if (c < 0) return null; let b = null, bd = r;
    for (const m of CBZ.npcs || []) { if (m === n || !could(m) || m.foe || (m._duty && !mine(m)) || (m._rz && m._rz.st === "down")) continue; const k = carOf(m); if (k < 0 || k === c || !PC.atOdds(c, k)) continue; const d = dist(n, m); if (d < bd && clear(pos(n), pos(m))) { bd = d; b = m; } }
    return b;
  }
  // who he throws at: the line, then any uniform, then you if you wear one
  function mark(n, r) {
    let b = null, bd = r; const p = pos(n);
    for (const g of CBZ.guards || []) { if (!g || !g.group || g.dead || (g.ko || 0) > 0 || Math.abs(pos(g).y - p.y) > 1.2) continue; const d = dist(n, g) - (g._line ? 5 : 0); if (d < bd && clear(p, pos(g))) { bd = d; b = g; } }
    if (P && !P.dead && CBZ.game.role === "cop" && dist(n, P) < bd && clear(p, P.pos)) b = P;
    return b;
  }
  // nobody in a uniform to throw at: another set's man across the room
  function across(n) { let b = null, bs = 1e9; const PC = cars(), c = carOf(n); if (!PC || !PC.atOdds) return null; for (const m of CBZ.npcs || []) { if (m === n || !could(m) || (m._rz && m._rz.st === "down")) continue; const k = carOf(m); if (k < 0 || c < 0 || k === c || !PC.atOdds(c, k)) continue; const d = dist(n, m); if (d < 2.6 || d > 11) continue; const s = Math.abs(d - 6) + (m._rz ? 0 : 5); if (s < bs && clear(pos(n), pos(m))) { bs = s; b = m; } } return b; }
  // in the crowd, face to the officers: a fist going, a finger, a step up and a step back
  const LOUD = ["ringpump", "ringpoint", "standoff", "ringpump"];
  function mobDuty(r) {
    const a = rng() * 6.283, d = 1.2 + Math.sqrt(rng()) * 3.0, long = 3 + rng() * 3.5, pose = pick(LOUD);
    give(r, "mob", { think(n, dt, D) {
      if (!R || !live(r)) return null;
      const S = L ? { x: L.x, z: L.z } : near(n), fx = S ? S.x : R.fx, fz = S ? S.z : R.fz;
      const x = R.fx + Math.cos(a) * d, z = R.fz + Math.sin(a) * d;
      if (!D.got) { const v = flat(n, x, z) > 0.6 && stand(x, z) ? DUTY.go(n, x, z, 1.7, 0.6) : 0; if (v > 0 && D.t < 9) return v; D.got = now(); }
      const t = now() - D.got; if (t > long) return null;
      DUTY.pose(n, pose);
      if (t > 0.6 && now() - R.yell > 2.1) { R.yell = now(); DUTY.say(n, S ? SAY.taunt : SAY.join, 1.5); }
      // up on his toes and back
      const s = Math.sin(t * 1.7 + a), p = pos(n), l = Math.hypot(fx - p.x, fz - p.z) || 1;
      if (Math.abs(s) > 0.75 && l > 4) { const k = s > 0 ? 0.8 : -0.7; return DUTY.sidle(n, p.x + (fx - p.x) / l * k, p.z + (fz - p.z) / l * k, 0.6, 0.35, fx, fz); }
      return DUTY.hold(n, fx, fz);
    } });
  }
  function near(n) { const S = DUTY.nearScrew(pos(n).x, pos(n).z); return S.g && S.d < 24 ? pos(S.g) : null; }

  // a tray, and another
  function throwDuty(r, T0) {
    const hold = []; let T = T0, loads = 1 + ((rng() * 3) | 0), n0 = r.n;
    give(r, "tray", { end() { for (const t of hold) KIT.tray.leave(t); hold.length = 0; if (n0.char) n0.char._slingK = 0; }, think(n, dt, D) {
      if (!R || !live(r) || D.t > 40) return null;
      if (D.st == null) D.st = "get";
      if (D.st === "get") {
        if (T.by || (T.st !== "stack" && T.st !== "floor")) { T = KIT.tray.near(pos(n).x, pos(n).z, 9); if (!T) { if (!hold.length) return null; D.st = "aim"; return DUTY.hold(n); } }
        // the stacks stand on a counter: from the room's side of it
        const c = T.st === "stack" ? { x: T.p.x + (T.p.x < -26 ? 0.85 : 0), z: T.p.z - (T.p.x < -26 ? 0 : 0.85) } : { x: T.p.x, z: T.p.z };
        const v = DUTY.go(n, c.x, c.z, 1.8, 0.6); if (v > 0) { DUTY.pose(n, null); return v; }
        if (!D.g0) { D.g0 = now(); if (T.st === "floor" && CBZ.moves.crouch) CBZ.moves.crouch(n, true); else DUTY.pose(n, "tend"); }
        if (now() - D.g0 < (T.st === "floor" ? 0.45 : 0.3)) return DUTY.hold(n, T.p.x, T.p.z);
        D.g0 = 0; if (CBZ.moves.crouch) CBZ.moves.crouch(n, false); DUTY.pose(n, null);
        if (KIT.tray.take(T, n)) { hold.push(T); T.tuck = hold.length > 1 ? hold.length - 2 : -1; }
        const more = hold.length < loads ? KIT.tray.near(pos(n).x, pos(n).z, 1.6) : null;
        if (more) { T = more; return DUTY.hold(n); }
        D.st = "aim"; D.a0 = now(); return DUTY.hold(n);
      }
      const M = mark(n, 24) || across(n); if (!M) return now() - (D.a0 || 0) > 5 ? null : DUTY.hold(n);
      const p = pos(n), m = pos(M), d = Math.hypot(m.x - p.x, m.z - p.z);
      if (D.st === "aim") {
        if (d > 10.5) return DUTY.go(n, m.x, m.z, 1.6, 9);
        if (d < (M.group && M.kind !== "guard" ? 2.2 : 4.2)) return DUTY.sidle(n, p.x + (p.x - m.x) / d * 2, p.z + (p.z - m.z) / d * 2, 1.2, 0.35, m.x, m.z);
        if (now() < (D.next || 0)) return DUTY.hold(n, m.x, m.z);
        D.st = "sling"; D.k = 0; DUTY.pose(n, "slingtray");
      }
      // wound up over the far hip, then all of it at once
      D.k += dt; const w = D.k < 0.42 ? 0 : Math.min(1, (D.k - 0.42) / 0.20); n.char._slingK = w;
      if (w > 0.6 && !D.gone && hold.length) {
        D.gone = 1; const t = hold.shift(), lead = d / 12.5 * 0.5, e = 0.10 + d * 0.035;
        KIT.tray.toss(t, n, m.x + (M._vx || 0) * lead + (rng() - 0.5) * 2 * e, 1.15 + (rng() - 0.4) * 0.6, m.z + (M._vz || 0) * lead + (rng() - 0.5) * 2 * e);
        r.wind -= 0.03; for (let i = 0; i < hold.length; i++) hold[i].tuck = i - 1;
      }
      if (D.k > 0.95) { D.k = 0; D.gone = 0; n.char._slingK = 0; DUTY.pose(n, null); D.next = now() + 0.5 + rng() * 0.9; D.st = "aim"; if (!hold.length) { if (rng() < 0.45) return null; const t = KIT.tray.near(p.x, p.z, 9); if (!t) return null; T = t; loads = 1; D.st = "get"; } }
      return DUTY.hold(n, m.x, m.z);
    } });
  }
  KIT.onTrayHit(function (h, by, dir, y, v) {
    if (CBZ.riotShield && CBZ.riotShield.stops(h, pos(h).x - dir.x * 0.3, y, pos(h).z - dir.z * 0.3, dir.x, 0, dir.z, "tray", Math.min(1.6, v / 9))) return "shield";
    const head = y - pos(h).y > 1.45, k = Math.min(1, v / 13);
    if (h === P) { if (CBZ.hurtPlayer) CBZ.hurtPlayer(4, P.pos.x - dir.x * 2, P.pos.z - dir.z * 2, { melee: true, blunt: "tray", power: 0.25, zone: head ? "head" : "body", stun: 0.18, shake: 0.35, by }); return null; }
    if (CBZ.verbs && CBZ.verbs.react) CBZ.verbs.react(h, { zone: head ? "head" : "body", reaction: head ? undefined : "stagger", kind: "cross", dir, power: 0.35 + 0.3 * k, stagger: true });
    if (h.hp != null) h.hp = Math.max(1, h.hp - 3);
    // another set's man takes it personally
    if (R && by && by.group && h.kind !== "guard" && h.kind !== "warden" && h._rz && live(h._rz) && carOf(h) !== carOf(by) && rng() < 0.3 && fightCount() < FIGHTS() && !fighting(h) && CBZ.prisonStartFight) CBZ.prisonStartFight(h, by);
    return null;
  });

  // out of legs. Bent double, then down where he is or off by himself
  function spent(r) {
    const n = r.n; leave(r, "spent"); n._rioting = true;
    give(r, "spent", { end() { n._rioting = false; }, think(m, dt, D) {
      if (D.t < 3.6 + r.nerve * 2.5) { DUTY.pose(m, "handsknees"); return DUTY.hold(m); }
      const S = DUTY.nearScrew(pos(m).x, pos(m).z);
      if (R && (L || S.d < 12 || B && inMess(pos(m)))) { goDown(r); return 0; }
      DUTY.walkHome(m, { from: { x: R ? R.fx : pos(m).x, z: R ? R.fz : pos(m).z }, k: 0.6 }); return 0;
    } });
  }
  // on his knees with his hands up, until he is told
  function goDown(r, by) {
    const n = r.n; r.st = "down"; n._rioting = true; r.downAt = now(); r.up = 0;
    if (n.foe) n.foe = null; if (n.aiState === "fight" || n.aiState === "flee") n.aiState = "wander";
    n.huntPlayer = 0; n._steelT = 0;
    if (rng() < 0.45) DUTY.say(n, SAY.give, 1.4);
    return give(r, "down", { hard: true, end(m) { if (m.char) m.char.surrender = false; if (r.st === "down") { r.st = "done"; m._rioting = false; } }, think(m, dt, D) {
      if (r.up) {
        if (m.char) m.char.surrender = false;
        if (!D.rose) { D.rose = now(); CBZ.moves.stand(m); }
        if (CBZ.moves.busy && CBZ.moves.busy(m)) return DUTY.hold(m);
        if (now() - D.rose < 0.7) return DUTY.hold(m);
        // the first stretch of it with his hands up, then the block has him
        if (!D.to) { D.to = DUTY.homeOf(m, pos(m).x, pos(m).z); }
        if (m.char) m.char.handsUp = now() - D.rose < 5;
        const v = now() - D.rose < 6 ? DUTY.go(m, D.to.x, D.to.z, 0.7, 0.8) : 0;
        if (v > 0) return v; if (m.char) m.char.handsUp = false; return null;
      }
      if (D.t > 150) return null;
      if (m.char && m.char.fall && m.char.fall.on) return DUTY.hold(m);            // when he has got that far up
      if (CBZ.moves.posture(m) !== "kneel" && now() > (D.k || 0)) { D.k = now() + 0.4; CBZ.moves.kneel(m, by && by.group ? { face: Math.atan2(pos(by).x - pos(m).x, pos(by).z - pos(m).z) } : {}); }
      if (m.char) m.char.surrender = true;
      return DUTY.hold(m);
    } });
  }
  // his nerve goes the other way: gone
  function bolt(r, x, z) { leave(r, "ran"); if (r.n.foe) r.n.foe = null; if (fighting(r.n)) r.n.aiState = "wander"; r.n._rzOut = R; DUTY.walkHome(r.n, { from: { x, z }, k: 1.9, near: true, kind: "bolt" }); }

  /* =============================================================== the mess */
  const doorSpec = () => (CBZ._prisonDoorSpecs || []).find((s) => s.id === "prison-canteen-door");
  function takeMess() {
    const D = doorSpec(); if (!D || !D.wedge || D.permanent() || KIT.pieces.some((x) => x.st !== "home")) return;
    // an officer in there with them: no
    if ((CBZ.guards || []).some((g) => g && g.group && !g.dead && !(g.ko > 0) && inMess(pos(g), 1))) return;
    const from = inMess({ x: R.fx, z: R.fz }) ? 0 : Math.hypot(R.fx + 19, R.fz - 14); if (from > 46) return;
    const c = men((r) => !fighting(r.n) && flat(r.n, -19, 14) < 48).sort((a, b) => (b.nerve + b.wind * 0.5 - flat(b.n, -19, 14) * 0.012) - (a.nerve + a.wind * 0.5 - flat(a.n, -19, 14) * 0.012)).slice(0, q(4, 7));
    if (c.length < 3) return;
    KIT.shove(0);
    B = { D, st: "gather", t: now(), men: c, boss: c[0].n, push: 0, jolt: 0, pulls: 0, said: 0, half: false };
    c.forEach((r, i) => { if (mine(r.n)) DUTY.drop(r.n, "mess"); r.st = "bar"; r.spot = { x: -20.5 - (i % 2) * 0.9, z: 12.2 + i * 0.7 }; });
    DUTY.say(B.boss, from > 4 ? SAY.mess : SAY.stack, 2);
    for (const n of CBZ.npcs || []) if (could(n) && inMess(pos(n)) && !n._rioting && (DUTY.free(n) || DUTY.of(n, "out"))) corner(n);
  }
  // each man takes the next thing that wants doing
  function barJob(r) {
    if (!B) { r.st = "in"; return; }
    if (B.st === "gather" || B.st === "shut") {
      const boss = r.n === B.boss, s = r.spot || (r.spot = { x: -20.6 - rng(), z: 12 + rng() * 4 });
      give(r, "getin", { think(n, dt, D) {
        if (!B || !live(r) || (B.st !== "gather" && B.st !== "shut")) return null;
        if (boss && B.st === "shut") {                                  // both leaves pulled to, and something through the handles
          const v = DUTY.go(n, -19.95, 14, 1.4, 0.35); if (v > 0) return v;
          DUTY.pose(n, B.tie ? "strain" : "haulback"); return DUTY.hold(n, DOOR.x, 14);
        }
        const v = DUTY.go(n, s.x, s.z, 2.1, 0.5); return v > 0 ? v : DUTY.hold(n, DOOR.x, 14);
      } });
      return;
    }
    if (B.st === "fell") { r.st = "in"; return; }
    const at = pos(r.n); let T = null, bd = 1e9;
    // mattresses first, tables behind them
    for (const k of ["mattress", "table"]) { if (T) break; for (const X of KIT.pieces) if (X.kind === k && !X.by && !X.want && (X.st === "home" || X.st === "floor")) { const s = KIT.standFor(X, X.st === "floor" ? "lying" : "home"), d = Math.hypot(at.x - s.x, at.z - s.z); if (d < bd) { bd = d; T = X; } } }
    if (T && B.st !== "push") { haul(r, T, "slot"); return; }
    // five on the pile; the rest behind them with whatever comes to hand
    let k = 0; for (const o of R.men) if (o !== r && live(o) && DUTY.of(o.n, "brace")) k++;
    if (k < LEAN) { brace(r); return; }
    const Y = rng() < 0.5 && KIT.tray.near(at.x, at.z, 9); if (Y && (mark(r.n, 14) || rng() < 0.4 && across(r.n))) { throwDuty(r, Y); return; }
    behind(r);
  }
  // a man and a mattress: to it, off the wall, backward across the floor with it, up on end
  function haul(r, T, to, D0) {
    T.want = r.n;
    return give(r, "haul", Object.assign({ end(n) { T.want = null; if (T.by === n && T.st === "drag") KIT.drop(T); }, think(n, dt, D) {
      if (to === "slot" && (!R || !B || B.st === "fell" || B.st === "push" && T.st !== "drag" || !live(r))) return null;
      if (!D.st) { const s = D.s || (D.s = KIT.standFor(T, T.st === "floor" ? "lying" : T.st)), v = DUTY.go(n, s.x, s.z, to === "slot" ? 1.7 : 0.85, 0.35); if (v > 0 && D.t < 25) return v; if (v > 0) return null; D.st = "get"; D.g = now(); DUTY.pose(n, "tend"); return DUTY.hold(n, s.fx, s.fz); }
      if (D.st === "get") { if (now() - D.g < 0.45) return DUTY.hold(n, D.s.fx, D.s.fz); if (!KIT.take(T, n)) return null; DUTY.pose(n, "haulback"); D.st = "drag"; D.g = now(); return DUTY.hold(n, T.fx, T.fz); }
      if (D.st === "drag") {
        if (T.by !== n) return null; if (now() - D.g < 0.75) return DUTY.hold(n, T.fx, T.fz);
        const s = D.e || (D.e = KIT.standFor(T, to)), v = DUTY.sidle(n, s.x, s.z, to === "slot" ? 1.15 : 0.7, 0.35, T.fx, T.fz);
        if (r.wind != null) r.wind -= dt * 0.012;
        if (v > 0 && now() - D.g < 30) return v;
        D.st = "up"; D.g = now(); KIT.send(T, to); return DUTY.hold(n, s.fx, s.fz);
      }
      DUTY.pose(n, now() - D.g < 0.95 ? "haulback" : "shoulderin");
      return now() - D.g < 1.7 ? DUTY.hold(n, D.e.fx, D.e.fz) : null;
    } }, D0 || {}));
  }
  const LEAN = 5;
  // in the room behind them: shouting at the door, or bent over getting his breath
  function behind(r) {
    const x = -21.0 - rng() * 1.6, z = rng() < 0.5 ? 9.9 + rng() * 1.0 : 14 + rng() * 0.6 - 0.3, pose = r.wind < 0.3 ? "handsknees" : pick(LOUD), long = 4 + rng() * 4;
    give(r, "mob", { think(n, dt, D) { if (!R || !B || B.st === "fell" || !live(r) || D.t > long + 8) return null; const v = D.on ? 0 : DUTY.go(n, x, z, 1.2, 0.7); if (v > 0) return v; D.on = D.on || now(); if (now() - D.on > long) return null; DUTY.pose(n, pose); return DUTY.hold(n, DOOR.x, 14); } });
  }
  // his weight on it
  function brace(r) {
    const z = 12.6 + ((B.men.indexOf(r) + 7) % 5) * 0.72;
    give(r, "brace", { think(n, dt, D) {
      if (!R || !B || B.st === "fell" || !live(r)) return null;
      if (B.st === "stack" && D.t > 2 && KIT.pieces.some((X) => X.st === "home" && !X.by && !X.want)) return null;
      const v = DUTY.go(n, -20.42 - B.push * 0.9, z, 1.4, 0.35); if (v > 0 && !D.on) return v;
      if (v > 0) { DUTY.pose(n, "shoulderin"); return DUTY.sidle(n, -20.42 - B.push * 0.9, z, 0.6, 0.35, DOOR.x, z); }
      D.on = 1; const hot = B.st === "pull" || B.st === "push" || B.hot > now();
      DUTY.pose(n, hot ? "shoulderin" : (((D.t + z * 3) % 7) < 3.4 ? "ringpoint" : "backup"));
      if (now() > B.said) { B.said = now() + 3.4 + rng() * 3; DUTY.say(n, hot ? SAY.hold : SAY.taunt, 1.5); }
      return DUTY.hold(n, DOOR.x, z);
    } });
  }
  // drop what no longer holds, in place
  function prune(a, keep) { let k = 0; for (let i = 0; i < a.length; i++) if (keep(a[i])) a[k++] = a[i]; a.length = k; }
  const lean = [];                                       // whoever has his shoulder in it just now
  function messTick(dt) {
    const D = B.D, t = now() - B.t; prune(B.men, live);
    for (const r of R.men) if (r.st === "bar" && B.men.indexOf(r) < 0 && live(r)) B.men.push(r);
    if (D.permanent()) { fell(); return; }
    if (B.st === "gather") {
      const inside = B.men.filter((r) => inMess(pos(r.n))).length;
      if (inside >= Math.min(3, B.men.length) && (inside === B.men.length || t > 11) || (t > 20 && inside >= 2)) { B.st = "shut"; B.t = now(); B.boss = (B.men.find((r) => inMess(pos(r.n))) || B.men[0]).n; DUTY.say(B.boss, SAY.door, 1.6); for (const r of B.men) if (mine(r.n)) DUTY.drop(r.n, "shut"); }
      else if (t > 24 || B.men.length < 2) { abandon(); }
      return;
    }
    if (B.st === "shut") {
      if ((CBZ.guards || []).some((g) => g && g.group && !g.dead && !(g.ko > 0) && inMess(pos(g), 0.6))) { abandon(); return; }
      if (flat(B.boss, -19.95, 14) < 0.9 && D.isOpen()) { D.npcSet(false); }
      if (!D.isOpen() && D.home()) { if (!B.tie) { B.tie = now(); D.wedge(true); } else if (now() - B.tie > 1.3) { B.st = "stack"; B.t = now(); DUTY.say(B.boss, SAY.stack, 1.8); for (const r of B.men) if (mine(r.n)) DUTY.drop(r.n, "stack"); } }
      else if (t > 14) abandon();
      return;
    }
    const n = KIT.slots(); lean.length = 0; for (const r of B.men) if (DUTY.of(r.n, "brace") && flat(r.n, -20.42 - B.push * 0.9, 14) < 2.6) lean.push(r);
    if (B.st === "stack" && n >= 6) B.st = "held";
    if (!B.men.length && !L) {                                          // nobody left behind it
      if (!(B.idle = B.idle || now()) || now() - B.idle < 12) return; D.wedge(false); B = null; return;
    }
    if (B.st === "push" && L) {
      let w = 0, h = 0; for (const g of L.g) if (flat(g, -18.5, 14) < 2.4) w++; for (const r of lean) { h += 0.45 + 0.55 * Math.max(0, r.wind); r.wind -= dt * 0.016; }
      // everybody at once, breathe, everybody at once
      const beat = Math.max(0, Math.sin((now() - B.t) * 2.3)); B.beat = beat;
      const v = beat * Math.max(0.05, 0.075 * w - 0.045 * h - 0.008 * n) - (1 - beat) * 0.010 * h;
      B.push = Math.max(0, Math.min(1, B.push + v * dt)); KIT.shove(B.push);
      if (beat > 0.95 && now() - (B.thud || 0) > 1.5) { B.thud = now(); sfx("thud", DOOR.x, 14, 1); }
      if (B.push >= 0.98 || n === 0) fell();
    }
  }
  function abandon() { if (!B) return; if (B.D.wedge) B.D.wedge(false); for (const r of B.men) if (r.st === "bar") { r.st = "in"; if (mine(r.n)) DUTY.drop(r.n, "abandon"); } B = null; }
  // over it goes, and the men behind it with it
  function fell() {
    const D = B.D; D.wedge(false); if (!D.permanent()) D.npcSet(true);
    for (const X of KIT.pieces) if (X.st === "slot" || X.st === "drag") KIT.topple(X);
    sfx("crash", DOOR.x - 1, 14, 0.9);
    for (const r of B.men) { if (mine(r.n)) DUTY.drop(r.n, "fell"); r.st = "in"; r.nerve -= 0.3; if (flat(r.n, -20.4 - B.push * 0.9, 14) < 2.4 && CBZ.verbs && CBZ.verbs.knockdown) CBZ.verbs.knockdown(r.n, { dir: { x: -1, z: 0 }, ko: false, dur: 1.1 + rng() * 0.8, power: 0.5 }); }
    B = null; if (L) { L.st = "in"; L.t = now(); }
  }
  // your hands on it, from inside or out
  CBZ.prisonRiotPull = function () {
    if (!B || !P || KIT.slots() === 0 || now() < (B.pulled || 0)) return false;
    B.pulls++; B.pulled = now() + 0.8; B.D.wedge(false); B.push = Math.min(1, B.push + 0.34); KIT.shove(B.push); sfx("thud", DOOR.x, 14, 0.9); if (CBZ.shake) CBZ.shake(0.2);
    for (const r of B.men) if (dist(r.n, P) < 5 && clear(pos(r.n), P.pos)) { DUTY.say(r.n, SAY.pulled, 1.6); if (r.nerve > 0.45 && CBZ.requestInmateHunt) { if (mine(r.n)) DUTY.drop(r.n, "you"); CBZ.requestInmateHunt(r.n, 9, "riot"); } break; }
    if (B.push >= 0.98) fell();
    return true;
  };
  function prompt() {
    if (!B || !P || P.dead || !CBZ.prisonPrompt || KIT.slots() < 1 || now() < (B.pulled || 0)) return;
    const d = Math.hypot(P.pos.x - (-19.9), Math.max(0, Math.abs(P.pos.z - 14) - 1.6)); if (d > 1.7 || Math.abs(P.pos.y) > 1) return;
    CBZ.prisonPrompt("riot-pile", "@prisonRiotPull", "Pull", { at: { x: -19.7, y: 1.2, z: Math.max(12.8, Math.min(15.2, P.pos.z)) }, key: "E", bind: true, d2: d * d });
  }

  /* =============================================================== the line */
  function officers() {
    const o = [];
    for (const g of CBZ.guards || []) if (g && g.group && g.group.parent && !g.dead && !(g.ko > 0) && !g.asleep && !g._escort && !g._squad && !(g._job && !g._job.soft) && !g._yardCase && !g._med && !g.tied && !(g.bribed > 0) && g.kind !== "warden" && g.intimidMode !== "scared" && !(g.hunt > 0) && Math.abs(pos(g).y) < 1.2 && flat(g, R.fx, R.fz) < 90) o.push(g);
    return o.sort((a, b) => (flat(a, R.fx, R.fz) - (a._reinf ? 30 : 0)) - (flat(b, R.fx, R.fz) - (b._reinf ? 30 : 0)));
  }
  // the response team is getting its shields (reinforcements.js): nobody walks into this without them
  function join(g, sh) {
    if (!R || R.st === "over") return;
    if (!sh) g._bare = true;                                          // (the old hand, with the spray)
    if (!L) { R.lineAt = Math.min(R.lineAt, now() + 0.2); return; }
    const max = q(4, 6), i = L.g.length < max ? -1 : L.g.findIndex((k) => !k._rshield && !k._reinf); if (L.g.length >= max && i < 0) return;
    if (i >= 0) release(L.g.splice(i, 1)[0]);
    L.g.push(g); enlist(g); order();
  }
  function form() {
    if (CBZ.reinforcements && CBZ.reinforcements.coming() && now() - R.loose < 75) { R.lineAt = now() + 1; return; }
    const o = officers(), max = q(4, 6), g = o.slice(0, Math.min(max, o.length > 3 ? o.length - 1 : o.length));   // (one stays off it for whatever else happens)
    if (g.length < (now() - R.loose > 32 ? 2 : 3)) { R.lineAt = now() + 2.5; return; }
    let sx = 0, sz = 0; for (const k of g) { sx += pos(k).x; sz += pos(k).z; } sx /= g.length; sz /= g.length;
    const F = focus(); L = { g, st: "form", t: now(), x: sx, z: sz, dx: 0, dz: 1, said: 0, shove: 0, lead: g[0], you: 0 };
    let a = Math.atan2(sz - F.z, sx - F.x), ok = false;
    if (F.door || inMess(F)) { L.x = -16.2; L.z = 14; L.dx = -1; L.dz = 0; }      // in the yard, square to the mess door
    else { for (let i = 0; i < 24 && !ok; i++) { const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3, r = 8.5 - (i % 3) * 0.8, x = F.x + Math.cos(b) * r, z = F.z + Math.sin(b) * r; if (stand(x, z) && clear({ x, y: 0, z }, { x: F.x, z: F.z })) { L.x = x; L.z = z; ok = true; } } if (!ok) { L.x = F.x + Math.cos(a) * 7; L.z = F.z + Math.sin(a) * 7; } aim(F, 9); }
    order();
    for (const k of g) enlist(k);
    DUTY.say(g[0], ["On me! Line up!", "Line! Get in line!"], 1.8); if (g[0].char) { g[0].char.pose = "radiocall"; g[0]._linePose = "radiocall"; }
  }
  function enlist(g) { g._escort = true; g._line = true; g._lined = R.t0; g.investigate = null; g._returning = false; if (g._reinf && !g._bare) { const S = KIT.shield(g, true); if (S) S.want = 0; } }
  function gpose(g, p) { if ((g._linePose || null) === (p || null)) return; if (g.char.pose === g._linePose || !g.char.pose) g.char.pose = p || null; g._linePose = p || null; }
  function release(g) { g._bare = false; if (!g._line) return; gpose(g, null); g._line = false; g._escort = false; g._returning = true; if (g._rshield) g._rshield.want = 0; }
  // from where they stand, who takes which place: nobody crosses anybody
  function order() { const nx = -L.dz, nz = L.dx; L.g.sort((a, b) => (pos(a).x * nx + pos(a).z * nz) - (pos(b).x * nx + pos(b).z * nz)); }
  function aim(F, max) {
    const dx = F.x - L.x, dz = F.z - L.z, l = Math.hypot(dx, dz) || 1, a = Math.atan2(L.dx, L.dz); let d = Math.atan2(dx / l, dz / l) - a;
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; d = Math.max(-max, Math.min(max, d)); L.dx = Math.sin(a + d); L.dz = Math.cos(a + d);
  }
  // where they are, and is it the yard or what is behind that door
  const _f = { x: 0, z: 0, n: 0, door: false };
  function focus() {
    let n = 0, x = 0, z = 0, b = 0;
    for (const r of R.men) if (live(r)) { const p = pos(r.n); if (B && B.st !== "gather" && inMess(p)) { b++; continue; } if (B && r.st === "bar") { b++; continue; } n++; x += p.x; z += p.z; }
    _f.n = n; _f.door = false;
    if (n) { _f.x = x / n; _f.z = z / n; } else if (b && B && B.st !== "gather") { _f.x = -19; _f.z = 14; _f.door = true; } else { _f.x = R.fx; _f.z = R.fz; }
    return _f;
  }
  function slotAt(i, n, o) { const s = (i - (n - 1) / 2) * 0.92; o.x = L.x - L.dz * s; o.z = L.z + L.dx * s; return o; }
  const _o = { x: 0, z: 0 };
  function walk(g, x, z, sp, dt, stop, fx, fz) {
    const d = flat(g, x, z);
    if (d > stop) { CBZ.guardWalkTo(g, x, z, sp, dt, stop * 0.6); return d; }
    CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, fx, fz, 0.01, dt); return d;
  }
  function lineTick(dt) {
    prune(L.g, (g) => { const ok = g.group && g.group.parent && !g.dead && !(g.ko > 0) && g._line && !g._yardCase && !g.tied && g.intimidMode !== "scared"; if (!ok) { release(g); if (g._rshield && (g.dead || !g.group || !g.group.parent)) KIT.shield(g, g.dead); } return ok; });
    // whoever is left of it by himself falls in again
    if (L.g.length < q(4, 6) && now() > (L.more || 0)) { L.more = now() + 1.5; const k = officers()[0]; if (k && (k._reinf || k._lined === R.t0 || L.g.length < 3)) { L.g.push(k); enlist(k); order(); } }
    if (L.g.length < 2) { for (const g of L.g) release(g); L = null; R.lineAt = now() + 5; return; }
    if (L.g.indexOf(L.lead) < 0) L.lead = L.g[0];
    const F = focus(), t = now() - L.t, n = L.g.length;
    if (L.st === "form") {
      let there = 0; for (let i = 0; i < n; i++) { const g = L.g[i]; slotAt(i, n, _o); const d = walk(g, _o.x, _o.z, flat(g, _o.x, _o.z) > 5 ? 3.7 : 2.0, dt, 0.3, F.x, F.z); if (d < 0.7) { there++; if (g._rshield) g._rshield.want = 1; gpose(g, g._rshield ? "riotline" : g === L.lead ? "ringhold" : "backup"); } else if (!(g === L.lead && t < 1.6)) gpose(g, null); }
      if (there >= Math.max(2, n - 1) && t > 2.5 || t > 14) {
        if (!L.said) { L.said = now(); DUTY.say(L.lead, F.door ? SAY.open : SAY.order, 2.4); sfx("thud", L.x, L.z, 0.6); return; }
        if (now() - L.said > 2.6) { L.st = F.door ? "door" : "walk"; L.t = now(); L.beat = 0; R.lineOn = now(); }
      }
      return;
    }
    if (L.st === "walk") {
      if (F.door) { L.st = "form"; L.t = now(); L.said = 0; L.x = -16.2; L.z = 14; L.dx = -1; L.dz = 0; order(); return; }
      if (!F.n) { L.st = "hold"; L.t = now(); return; }
      aim(F, 0.35 * dt);
      let lag = 0; const go = Math.hypot(F.x - L.x, F.z - L.z);
      for (let i = 0; i < n; i++) { const g = L.g[i]; slotAt(i, n, _o); const d = flat(g, _o.x, _o.z); lag = Math.max(lag, Math.min(d, 2)); const busy = g.char.fall && g.char.fall.on; if (busy) continue; walk(g, _o.x, _o.z, d > 1.6 ? 2.6 : 1.25, dt, 0.16, _o.x + L.dx * 4, _o.z + L.dz * 4); if (g._rshield) g._rshield.want = 1; gpose(g, g._rshield ? "riotline" : "backup"); }
      // a step together, a beat, a step together
      L.beat += dt; const step = (L.beat % 1.5) < 0.95 ? 1.05 : 0;
      if (lag < 0.9 && go > 0.8) { L.x += L.dx * step * dt; L.z += L.dz * step * dt; }
      if ((L.beat % 1.5) < dt) sfx("thud", L.x, L.z, 0.35);
      if (now() - L.said > 4.5 + rng() * 2) { L.said = now(); DUTY.say(pick(L.g), SAY.again, 1.3); }
      contact(); if (go < 1.4 && F.n < 4) { L.st = "sweep"; L.t = now(); }
      return;
    }
    if (L.st === "door") { doorTick(dt, n, t); return; }
    if (L.st === "in" || L.st === "sweep") { sweepTick(dt, F, t); return; }
    // over them, watching
    for (let i = 0; i < n; i++) { const g = L.g[i]; CBZ.guardStand(g, dt); let b = null, bd = 9; for (const r of R.men) if (r.st === "down") { const d = dist(r.n, g); if (d < bd) { bd = d; b = r.n; } } if (b) CBZ.guardFaceTo(g, pos(b).x, pos(b).z, 0.01, dt); if (g._rshield) g._rshield.want = 0; gpose(g, "foldarms"); }
    if (F.n || F.door) { L.st = "form"; L.t = now(); L.said = 0; if (!F.door) { const a = Math.atan2(pos(L.lead).z - F.z, pos(L.lead).x - F.x); L.x = F.x + Math.cos(a) * 6; L.z = F.z + Math.sin(a) * 6; aim(F, 9); } else { L.x = -16.2; L.z = 14; L.dx = -1; L.dz = 0; } order(); }
  }
  // the men in front of the shields
  function contact() {
    if (now() < (L.c || 0)) return; L.c = now() + 0.2;
    for (const r of R.men) {
      if (!live(r)) continue; const n = r.n, p = pos(n), ax = (p.x - L.x) * L.dx + (p.z - L.z) * L.dz, sx = Math.abs(-(p.x - L.x) * L.dz + (p.z - L.z) * L.dx), w = L.g.length * 0.46 + 1.4;
      if (ax < -0.8 || ax > 4 || sx > w || DUTY.of(n, "rush")) continue;
      if (!clear({ x: L.x, y: 0, z: L.z }, p)) continue;                 // a wall between them is a wall
      r.nerve -= 0.2 * (ax < 2 ? 0.75 : 0.32) * (1.15 - Math.min(1, nerveOf(n))) + 0.01;
      if (r.nerve > 0.05) { if (ax < 1.0) press(r, near1(p)); continue; }
      if (rng() < 0.62 || r.wind < 0.3 || R.behind) goDown(r, L.lead); else bolt(r, L.x, L.z);
    }
    // and you, if you are in the way of it
    if (P && !P.dead && CBZ.game.role !== "cop" && Math.abs(P.pos.y) < 1 && !(CBZ.lawStandDown && CBZ.lawStandDown())) {
      const p = P.pos, ax = (p.x - L.x) * L.dx + (p.z - L.z) * L.dz, sx = Math.abs(-(p.x - L.x) * L.dz + (p.z - L.z) * L.dx);
      if (sx < L.g.length * 0.46 + 0.5 && ax > -0.3 && ax < 6 && now() > L.you) {
        if (ax > 1.15) { L.you = now() + 3; DUTY.say(near1(p), SAY.you, 1.5); }
        else { L.you = now() + 1.8; const g = near1(p), me = CBZ.player, RS = CBZ.riotShield; bash(g);
          const his = !!RS && RS.stops(me, p.x - L.dx * 0.3, 1.1, p.z - L.dz * 0.3, L.dx, 0, L.dz, "shield", 1);
          if (!his && CBZ.hurtPlayer) CBZ.hurtPlayer(6, pos(g).x, pos(g).z, { melee: true, blunt: "shield", power: 0.35, zone: "body", stun: 0.3, by: g }); if (!his && CBZ.verbs && CBZ.verbs.knockdown && CBZ.verbs.playerActor && rng() < 0.45) CBZ.verbs.knockdown(CBZ.verbs.playerActor(), { dir: { x: L.dx, z: L.dz }, dur: 1.2, ko: false }); }
      }
    }
    // one of them runs at it
    if (now() > R.rushAt) {
      R.rushAt = now() + 3 + rng() * 3.5;
      const c = men((r) => r.nerve > 0.5 && r.wind > 0.35 && !fighting(r.n) && r.st === "in" && (() => { const d = flat(r.n, L.x, L.z); return d > 2.5 && d < 11 && clear(pos(r.n), { x: L.x, z: L.z }); })()).sort((a, b) => b.nerve - a.nerve)[0];
      if (c) rush(c, near1(pos(c.n)));
    }
  }
  function near1(p) { let b = L.g[0], bd = 1e9; for (const g of L.g) { const d = Math.hypot(pos(g).x - p.x, pos(g).z - p.z); if (d < bd) { bd = d; b = g; } } return b; }
  // the shield, if he has one (systems/verbs_strike.js finds who it meets); else his hands
  function bash(g, n, o) {
    const RS = CBZ.riotShield; if (RS && RS.held(g) && CBZ.verbs && CBZ.verbs.strike) { g._bashN = (g._bashN | 0) + 1; return CBZ.verbs.strike(g, n || null, Object.assign({ kind: ["shieldFace", "shieldEdge", "shieldFace", "shieldSweep"][g._bashN & 3] }, o)); }
    g.char.punchKind = "shove"; g.char.punchDur = 0.3; g.char.punchT = 0.3; sfx("thud", pos(g).x, pos(g).z, 0.8); return null;
  }
  // the shield in his chest: back, or over
  function press(r, g) {
    if (now() < (g._bashT || 0) || dist(r.n, g) > 1.5) return; g._bashT = now() + 0.9 + rng() * 0.7;
    const l = dist(r.n, g) || 1, dir = { x: (pos(r.n).x - pos(g).x) / l, z: (pos(r.n).z - pos(g).z) / l }, V = CBZ.verbs; r.nerve -= 0.22; r.wind -= 0.06;
    if (!V) return; if (r.n.foe) { r.n.foe = null; r.n.aiState = "wander"; r.st = "in"; }
    const over = rng() < 0.35; if (bash(g, r.n, { heavy: over, onLand(res) { if (res.reaction === "knockdown") { if (mine(r.n)) DUTY.drop(r.n, "bashed"); r.nerve = 0; } } })) return;
    if (over && V.knockdown) { if (mine(r.n)) DUTY.drop(r.n, "bashed"); V.knockdown(r.n, { dir, ko: false, dur: 1.2 + rng(), power: 0.6 }); r.nerve = 0; } else if (V.react) V.react(r.n, { zone: "body", reaction: "stagger", kind: "shove", dir, power: 0.8, stagger: true });
  }
  function rush(r, g) {
    if (!g) return; if (mine(r.n)) DUTY.drop(r.n, "rush");
    give(r, "rush", { hard: true, think(n, dt, D) {
      if (!R || !L || !live(r) || D.t > 7 || g.dead || !g._line) return null;
      const d = dist(n, g); if (d > 1.0) return DUTY.go(n, pos(g).x, pos(g).z, 2.5, 0.9);
      const V = CBZ.verbs, l = d || 1, dir = { x: (pos(g).x - pos(n).x) / l, z: (pos(g).z - pos(n).z) / l }; r.wind -= 0.25; r.rush++;
      n.char.punchKind = "shove"; n.char.punchDur = 0.3; n.char.punchT = 0.3; sfx("thud", pos(g).x, pos(g).z, 1); roar(R.fx, R.fz, 0.6);
      // a shield and a set of feet against one man's run
      if (rng() < (g._rshield ? 0.22 : 0.42)) { if (V && V.knockdown) V.knockdown(g, { dir, ko: false, dur: 1.5, power: 0.6 }); for (const o of men()) o.nerve += 0.06; if (V && V.react) V.react(n, { zone: "body", reaction: "stagger", dir: { x: -dir.x, z: -dir.z }, power: 0.4 }); }
      else { bash(g); if (V && V.react) V.react(g, { zone: "body", reaction: "stagger", dir, power: 0.45, stagger: true }); r.nerve = 0; if (V && V.knockdown) V.knockdown(n, { dir: { x: -dir.x, z: -dir.z }, ko: false, dur: 1.6 + rng(), power: 0.75 }); }
      return null;
    } });
  }
  // at the mess: a shout, a hand on it, three pulls, then the lot of them at the mattresses
  function doorTick(dt, n, t) {
    if (!B) { L.st = "in"; L.t = now(); return; }
    const D = B.D, open = D.isOpen(), pull = B.st === "stack" || B.st === "held" || B.st === "pull", i0 = L.g.indexOf(L.lead);
    if (B.st === "gather") return;
    if (B.st === "shut") { for (const g of L.g) CBZ.guardStand(g, dt); return; }
    if (pull && !open) {
      if (B.st !== "pull") { B.st = "pull"; B.t2 = now(); }
      const tt = now() - B.t2;
      for (let i = 0, k = 0; i < n; i++) { const g = L.g[i]; if (i === i0) { const d = walk(g, tt > 6.4 ? -16.7 : -18.2, 14.35, 1.8, dt, 0.3, -19, 14); if (g._rshield) g._rshield.want = 0; gpose(g, d < 0.6 && tt < 6.4 ? "strain" : null); continue; } const s = k++; walk(g, -16.5 - (s % 2) * 0.1, 14 + (s % 2 ? 1 : -1) * (0.9 + (s >> 1) * 0.9), 2.2, dt, 0.3, -19, 14); if (g._rshield) g._rshield.want = 1; gpose(g, g._rshield ? "riotline" : "backup"); }
      B.hot = now() + 2;
      const y = Math.max(0, Math.sin(tt * 4.2)); if (tt > 2.2 && tt < 6.2) { D.jolt(y); if (y > 0.97 && now() - B.jolt > 0.9) { B.jolt = now(); sfx("metal_hit", DOOR.x, 14, 1); } }
      if (tt > 2 && !B.o1) { B.o1 = 1; DUTY.say(L.lead, SAY.open, 1.8); }
      if (tt > 6.2 && !B.o2) { B.o2 = 1; D.jolt(0); D.wedge(false); D.npcSet(true); sfx("crash", DOOR.x, 14, 0.5); }
      return;
    }
    if (B.st === "pull" && now() - B.t2 > 8) { B.st = "push"; B.t = now(); DUTY.say(L.lead, SAY.push, 1.4); for (const r of B.men) if (DUTY.of(r.n, "haul") == null && mine(r.n) && !DUTY.of(r.n, "brace")) DUTY.drop(r.n, "push"); }
    // shoulder to shoulder in the doorway, the rest with their hands on the backs of those
    const k = B.st === "push" ? (B.beat || 0) : 0;
    for (let i = 0; i < n; i++) { const g = L.g[i], row = i < 4 ? 0 : 1, c = Math.min(4, n), z = row ? 14 + (i - 4 - (n - 5) / 2) * 0.9 : 14 + (i - (c - 1) / 2) * 0.80, x = -18.52 - B.push * 0.55 + row * 0.85 - k * 0.07; const d = walk(g, x, z, 1.8, dt, 0.18, x - 3, z); if (g._rshield) g._rshield.want = row ? 0 : 1; gpose(g, d < 0.6 ? "shoulderin" : g._rshield ? "riotline" : null); }
    if (B.st === "push" && now() - L.said > 3.4) { L.said = now(); DUTY.say(L.lead, SAY.push, 1.1); }
  }
  // the line is through: a man each
  function sweepTick(dt, F, t) {
    let left = 0; const got = L.got || (L.got = []);
    got.length = 0;
    for (const g of L.g) {
      if (g.char.fall && g.char.fall.on) continue;
      let b = null, bd = 30; for (const r of R.men) if (live(r) && got.indexOf(r) < 0) { const d = dist(r.n, g); if (d < bd) { bd = d; b = r; } }
      if (!b) { CBZ.guardStand(g, dt); gpose(g, "backup"); continue; }
      got.push(b); left++; const p = pos(b.n);
      walk(g, p.x, p.z, bd > 3 ? 2.6 : 1.5, dt, 0.95, p.x, p.z); if (g._rshield) g._rshield.want = 1; gpose(g, g._rshield ? "riotline" : null);
      if (bd < 3.6) { b.nerve -= dt * 0.30; if (now() - L.said > 1.6) { L.said = now(); DUTY.say(g, SAY.again, 1.2); } if (b.nerve <= 0.05) goDown(b, g); else if (bd < 1.3) press(b, g); }
    }
    if (!left || t > 45) { L.st = "hold"; L.t = now(); }
  }

  /* ================================================================ the clock */
  let acc = 0;
  CBZ.onUpdate(21.6, function (dt) {
    if (!DUTY.on() || CBZ.game.state !== "playing") return;
    if (!R) {
      if (now() > nextLook) { nextLook = now() + 0.5; look(); }
      if (!R) { if (after) afterTick(); return; }
    }
    if (R.st === "quiet") { if (now() - R.t0 > R.hush) breakout(); return; }
    if (R.st === "over") { overTick(); return; }
    prompt();
    if (B) messTick(dt);
    if (!R || R.st !== "loose") return;
    if ((acc += dt) < 0.25) return; const s = acc; acc = 0;
    let n = 0; const F = focus(); if (F.n) { R.fx += (F.x - R.fx) * 0.3; R.fz += (F.z - R.fz) * 0.3; }
    for (const r of R.men) {
      const m = r.n;
      if (!DUTY.able(m)) { if (live(r) || r.st === "in" || r.st === "fight" || r.st === "bar") { if (m.dead || m._borne || m._ward) leave(r, "gone"); } continue; }
      if (r.st === "in" || r.st === "bar" || r.st === "fight") {
        if (m._lawBy) { if (mine(m)) DUTY.drop(m, "law"); leave(r, "gone"); continue; }     // one officer has him in hand already
        n++; r.wind -= s * (r.st === "fight" ? 0.020 : r.st === "bar" ? 0.0095 : 0.0115);
        if (r.nerve <= 0 && !fighting(m) && !mine(m)) { goDown(r, L ? L.lead : null); continue; }
        assign(r);
      }
    }
    R.peak = Math.max(R.peak, n);
    if ((R.odd = !R.odd)) spread();
    if (now() - (R.noise || 0) > 3.2) { R.noise = now() + rng() * 1.5; roar(R.fx, R.fz, Math.min(1, n / 14)); }
    if (!B && !R.took && now() > R.messAt && n >= 5 && !(L && L.st !== "form" && L.st !== "walk")) { R.took = true; takeMess(); }
    if (!L && now() > R.lineAt) form();
    if (n <= 2) R.thin += s; else R.thin = 0;
    if (R.thin > 3.5 || now() - R.loose > 260) finish(L ? "line" : "spent");
  });
  // the officers move after their own brains have run (guards.js 20) and before the men do
  CBZ.onUpdate(21.7, function (dt) { if (R && L && DUTY.on() && CBZ.game.state === "playing") lineTick(dt); });

  /* ================================================================== the end */
  function finish(why) {
    if (!R || R.st === "over") return;
    R.st = "over"; R.end = now(); R.how = why; R.upAt = now() + (why === "line" ? 7 : 4); lastAt = now();
    for (const r of R.men) if (r.st === "in" || r.st === "bar" || r.st === "hush" || r.st === "fight") { if (DUTY.able(r.n) && !fighting(r.n)) { if (mine(r.n)) DUTY.drop(r.n, "over"); if (why === "fizzled") { leave(r, "out"); DUTY.walkHome(r.n, { from: { x: R.x, z: R.z }, k: 1 }); } else spent(r); } else leave(r, "gone"); }
    if (B) { B.D.wedge(false); B = null; }
    if (L) { L.st = "hold"; L.t = now(); }
  }
  function overTick() {
    // nobody holding it up any more: it comes away from the door
    if (KIT.slots() && now() - R.end > 2.5) { const D = doorSpec(); for (const X of KIT.pieces) if (X.st === "slot") KIT.topple(X); sfx("thud", DOOR.x - 1, 14, 0.9); if (D && !D.permanent()) { D.wedge(false); D.npcSet(true); } }
    const down = R.men.filter((r) => r.st === "down" && DUTY.of(r.n, "down") && !r.up);
    if (down.length && now() > R.upAt) { R.upAt = now() + 1.3 + rng(); const r = down[0]; r.up = 1; let g = null, bd = 8; for (const k of CBZ.guards || []) if (k && k.group && !k.dead && !(k.ko > 0)) { const d = dist(k, r.n); if (d < bd) { bd = d; g = k; } } if (g) DUTY.say(g, SAY.up, 1.5); }
    if (!down.length && !R.men.some((r) => r.st === "down" && DUTY.of(r.n, "down")) || now() - R.end > 90) close();
  }
  function close() {
    const list = R.men.map((r) => r.n), big = R.peak >= 5;
    for (const r of R.men) { r.n._rioting = false; if (r.n._rz === r) r.n._rz = null; }
    if (L) { for (const g of L.g.slice()) release(g); L = null; }
    R = null; after = { at: now(), men: list, busy: big, next: now() + 40 };
  }

  /* ================================================== putting the room back */
  // three of the ones who were in it, once the doors are open again
  function mess() { return KIT.pieces.filter((X) => X.st === "floor" || X.st === "slot"); }
  function afterTick() {
    if (now() < after.next) return; after.next = now() + 2;
    const S = CBZ.prisonSchedule, id = S && S.id ? S.id() : "", dark = id === "blackout" || id === "night" || id === "secure" || id === "count";
    const things = mess(), trays = KIT.tray.loose(); if (!things.length && !trays) { after = null; return; }
    if (dark || (CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active())) return;
    after.busy = false;
    let k = 0; for (const n of CBZ.npcs || []) if (DUTY.of(n, "haul") || DUTY.of(n, "tidy")) k++;
    if (k >= 3) return;
    const c = after.men.filter((n) => could(n) && DUTY.free(n) && flat(n, -19, 14) < 70).concat((CBZ.npcs || []).filter((n) => could(n) && DUTY.free(n) && flat(n, -19, 14) < 30))[0]; if (!c) return;
    const T = things.filter((X) => !X.by && !X.want)[0];
    if (T) { haul({ n: c }, T, "home"); return; }
    if (trays && !(CBZ.npcs || []).some((n) => DUTY.of(n, "tidy"))) tidy(c);
  }
  function tidy(n) {
    const hold = [], S = KIT.tray.home(); if (!S) return;
    DUTY.give(n, { kind: "tidy", end() { for (const t of hold) KIT.tray.leave(t); }, think(m, dt, D) {
      if (R || D.t > 120) return null; const p = pos(m), T = D.T && D.T.st === "floor" && !D.T.by ? D.T : (D.T = hold.length < 5 ? KIT.tray.near(p.x, p.z, 40, true) : null); void T;
      if (D.T) {
        const v = DUTY.go(m, D.T.p.x, D.T.p.z, 0.8, 0.55); if (v > 0) { D.g = 0; return v; }
        if (!D.g) { D.g = now(); CBZ.moves.crouch(m, true); } if (now() - D.g < 0.7) return DUTY.hold(m, D.T.p.x, D.T.p.z);
        CBZ.moves.crouch(m, false); KIT.tray.take(D.T, m); D.T.tuck = hold.length; hold.push(D.T); D.T = null; D.g = 0; return DUTY.hold(m);
      }
      if (!hold.length) return null;
      const v = DUTY.go(m, S.x, S.z - 0.85, 0.8, 0.4); if (v > 0) return v;
      if (now() < (D.p || 0)) return DUTY.hold(m, S.x, S.z); D.p = now() + 0.45; DUTY.pose(m, "tend"); KIT.tray.put(hold.pop()); return DUTY.hold(m, S.x, S.z);
    } });
  }

  function reset() { for (const g of CBZ.guards || []) if (g && g._line) release(g); if (B && B.D.wedge) B.D.wedge(false); R = B = L = after = null; lastAt = -1e9; brawlT = 0; acc = 0; nextLook = 0; for (const n of CBZ.npcs || []) if (n) { n._rioting = false; n._rz = n._rzOut = null; n._rzP = 0; } }
  DUTY.onReset(reset);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { R = B = L = after = null; });

  CBZ.prisonRiot = {
    on() { return !!R && R.st !== "over"; }, join,
    at() { return R && R.st === "loose" ? { x: R.fx, z: R.fz } : null; },
    start(o) { return start(Object.assign({ x: 0, z: 30, why: "brawl" }, o || {})); },
    end(why) { finish(why || "ended"); }, reset,
    state() {
      const nm = (n) => (n && n.data && n.data.name) || (n && n.kind), k = {}; if (R) for (const r of R.men) k[r.st] = (k[r.st] || 0) + 1;
      return R ? { st: R.st, why: R.why, t: +(now() - R.t0).toFixed(1), first: nm(R.first), men: k, mess: B ? { st: B.st, men: B.men.length, push: +B.push.toFixed(2), up: KIT.slots() } : null, line: L ? { st: L.st, n: L.g.length, x: +L.x.toFixed(1), z: +L.z.toFixed(1) } : null, how: R.how || null } : { st: null, after: !!after };
    },
  };
})();

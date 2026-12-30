/* ============================================================
   city/handsoff.js: SOMEBODY HAS HIS HANDS ON THE MAN THEY GUARD.

   What it was: a crowd without guns was off limits to everybody who guards
   him (city/protection.js seize, engage, handsOnly; peds.js handsForHim), and
   the posture knew only guns. So he walked into the crowd, they beat him, and
   six men drew rifles on them, held him down in a crouch as if he were being
   shot at, and watched him die.

   What it is, per man they guard, from what is really being done to him:

     1  HANDS     whoever is at him is taken off him: one of theirs to each, two
                  when there are enough. A shove that sends him back, the next
                  time to the floor; a man who is being hit turns to who hits
                  him. The shift leader has an arm round the President, on his
                  feet, and tells him which way. No gun is out.
     2  A WARNING when hands are not enough: he has lost a third of what he had,
                  or they are too many, or one of his own is down. Guns up, one
                  shout. The ones without the nerve for it let go and run.
     3  THEY SHOOT whoever still has his hands on him, a second and a half later;
                  at once when he is badly hurt or one of them has a weapon.
                  The crowd hears it (city/mob.js) and breaks.
     4  IT IS OVER when nobody has been at him for four seconds: guns away, back
                  round him, and what they did is known (a crowd saw it).

   One man with his fists is city/custody.js's (two of them take him); it is this
   file's only when that is not enough.

   PUBLIC: CBZ.handsOff = { step(key, principal, men, dt, tools) -> state | null,
                            of(key), busy(guard), mayShoot(guard, target) }
     tools (protection.js): { free(q), let(q), go(q, x, z, speed, face), say(q, line), friendly(p), over(info) }
   Check: node tools/handsoff-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const NEAR = 9, REACH = 1.75, GO = 15, QUIET = 4, WARN = 1.5;
  const ST = {}, _foes = [];
  const h01 = function (n) { const s = Math.sin(n * 91.7 + 47.3) * 24634.6345; return s - Math.floor(s); };
  const hyp = function (a, b) { return Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z); };
  const P0 = function () { return CBZ.player; };
  function isYou(a) { return !!a && (a === P0() || (a.isPlayer && a.netId == null) || (CBZ.city && a === CBZ.city.playerActor)); }
  function hpOf(b) { const p = isYou(b) && P0() ? P0() : b; return Math.max(0, (p.hp == null ? 100 : p.hp) / (p.maxHp || 100)); }
  function lying(p) {
    if (p.ko > 0 || p.restraint) return true;
    const f = p.char && p.char.fall; return !!(f && f.on && f.phase !== "getup") || !!(p._bf && p._bf.on);
  }
  function weapon(p) { return !!p.armed; }
  function at(p, body) { return p.rage === body || (isYou(body) && isYou(p.rage)); }
  function up(q) { return !!q && !q.dead && !!q.pos && !lying(q) && !q.inCar && !q._cbzSeat && !q._cbzArc && !(q._subornT > 0) && !q._turned; }
  function pick(L, k) { return L[Math.floor(h01(k) * L.length) % L.length]; }

  const SAY = {
    hands: ["Get off him!", "Back! Get back!", "Hands off him!", "Get away from him!"],
    lead: ["Stay with me, sir. Move!", "This way, sir. Keep moving!", "I've got you, sir. Go!"],
    warn: ["Get back or we shoot!", "Guns up! Get off him, now!", "Last warning! Back!"],
    shoot: ["Shoot! Get them off him!", "Open fire!"],
    over: ["Clear! Are you hurt, sir?", "He's all right! Close in on him!"],
    boss: { lead: ["Stay with me, boss. Move!", "This way, boss!"], over: ["Clear! You all right, boss?"] },
  };

  function step(key, body, men, dt, T) {
    let S = ST[key];
    const ph = hpOf(body), P = P0(), you = isYou(body);
    if (!S) S = ST[key] = { key: key, on: false, level: 0, t: 0, scan: 0, last: -99, lost: 0, hp: ph, foes: 0, shot: 0, dead: 0, warnT: 0, n: 0, men: [], said: 0 };
    S.t += dt;
    if (ph < S.hp && S.on) S.lost += S.hp - ph;
    const drop = S.hp - ph; S.hp = ph;
    if (S.on) for (let i = 0; i < S.men.length; i++) if (S.men[i]._ho && S.men[i]._hoKey === key) goTo(S, S.men[i], body, T);
    if ((S.scan -= dt) > 0) return S.on ? S : null;
    const el = 0.12; S.scan = el;
    // ---- who is at him
    _foes.length = 0; const L = CBZ.cityPeds || [], y = body.pos.y || 0; let arms = false, mob = 0;
    if (!body.dead && !(you && P && (P.dead || P.driving || P._vehicle || P._aircraft))) for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p || p.dead || p === body || !p.pos || !p.rage) continue;
      const dx = p.pos.x - body.pos.x, dz = p.pos.z - body.pos.z; if (dx > NEAR || dx < -NEAR || dz > NEAR || dz < -NEAR || Math.abs((p.pos.y || 0) - y) > 1.6) continue;
      const his = at(p, body), theirs = !his && p._hoBy && p.rage === p._hoBy; if (!his && !theirs) continue;
      if (lying(p) || p.inCar || T.friendly(p)) continue;
      if (CBZ.custody && CBZ.custody.jobOf && CBZ.custody.jobOf(p)) { if (his) mob++; continue; }
      p._hoD = Math.hypot(dx, dz) + (theirs ? 3 : 0); if (his && weapon(p) && p._hoD < 4) arms = true; _foes.push(p); if (p._mob || p._stormer) mob++;
    }
    _foes.sort(function (a, b) { return a._hoD - b._hoD; });
    const n = S.foes = _foes.length;
    // (one man with his fists, and nobody else: he is arrested, custody.js. Unless it is not working)
    const real = n > 1 || (n === 1 && (mob > 0 || (S.on ? S.level > 0 : false) || (S.alone = (S.alone || 0) + el) > 3 || drop > 0.12));
    if (!n) S.alone = 0;
    if (real) S.last = S.t;
    if (!S.on) {
      if (!real) return null;
      S.on = true; S.level = 1; S.lost = Math.max(0, drop); S.t0 = S.t; S.warnT = 0; S.dead = 0; S.shotAt = -99; S.hurt0 = ph; S.said = 0; S.fell = []; S.saidLead = S.t + 0.9;
    }
    const mine = []; let down = 0;
    for (let i = 0; i < men.length; i++) { const q = men[i]; if (!q || q.dead || q._order) continue; if (lying(q)) { if (hyp(q, body) < 12) down++; continue; } if (up(q) && hyp(q, body) < GO && Math.abs((q.pos.y || 0) - y) < 2 && !(T.free && !T.free(q))) mine.push(q); }
    S.men = mine;
    for (let i = S.fell.length - 1; i >= 0; i--) if (S.fell[i].dead) { S.dead++; if (!S.where) S.where = { x: S.fell[i].pos.x, z: S.fell[i].pos.z }; S.fell.splice(i, 1); }
    // ---- it is over
    if (S.t - S.last > QUIET || (body.dead || (you && P && P.dead))) { over(S, body, mine, T, you); return null; }
    if (!mine.length) return S;
    // ---- how bad it is
    const lead = mine.find(function (q) { return q._protRole === "shift-leader"; }) || mine[0];
    const free = mine.filter(function (q) { return q !== lead && !q._carries; });
    const bad = ph < 0.35 || arms;
    if (S.level === 1 && n && (bad || S.lost > 0.3 || ph < 0.6 && S.lost > 0.1 || (n > free.length * 2 + 1 && S.lost > 0.12) || (down > 0 && S.lost > 0.08))) {
      S.level = 2; S.warnT = S.t; const q = free[0] || lead; T.say(q, pick(SAY.warn, S.t), true);
      for (let i = 0; i < _foes.length; i++) if (!weapon(_foes[i]) && h01(i * 3.7 + S.t) < 0.4) quit(_foes[i], q, 0.15 + h01(i + S.t) * 0.9);
      if (CBZ.mob && CBZ.mob.cower) { try { CBZ.mob.cower(body.pos.x, body.pos.z, 7); } catch (e) {} }
    }
    if (S.level === 2 && n && (bad || S.t - S.warnT > WARN)) { S.level = 3; S.shotAt = S.t; T.say(free[1] || free[0] || lead, pick(SAY.shoot, S.t + 1), true); }
    // (it has let up: the guns stay up, nobody is shot who has let go)
    if (S.level === 3 && !n && S.t - S.last > 1.5) S.level = 2;
    // ---- each to his man
    const taken = new Map(); for (let i = 0; i < mine.length; i++) { const t = mine[i]._ho; if (t && _foes.indexOf(t) >= 0 && mine[i]._hoKey === key) taken.set(t, (taken.get(t) || 0) + 1); else if (mine[i]._ho) off(mine[i], T); }
    const all = n > free.length + 1 || S.level >= 3 ? free.concat(lead._carries || S.level >= 3 && n < 3 ? [] : [lead]) : free;
    for (let i = 0; i < all.length; i++) {
      const q = all[i]; let t = q._ho;
      if (t && t !== _foes[0] && taken.get(t) > 1 && !taken.get(_foes[0])) { taken.set(t, taken.get(t) - 1); t = q._ho = null; }      // (nobody is on the one who is on him)
      if (!t) {
        let b = null, bs = 1e9;
        for (let k = 0; k < n; k++) { const f = _foes[k], c = taken.get(f) || 0; if (c > 1) continue; const s = f._hoD * 1.2 + hyp(q, f) * 0.6 + c * 6; if (s < bs) { bs = s; b = f; } }
        if (!b) continue;
        t = b; taken.set(t, (taken.get(t) || 0) + 1); T.let(q); q._ho = t; q._hoKey = key; q._hoCd = 0.05 + h01(i + S.t) * 0.25;
        if (S.fell.indexOf(t) < 0) S.fell.push(t);
        if (S.said < 2 && S.t - (S.sayT || -9) > 1.1) { S.said++; S.sayT = S.t; T.say(q, pick(SAY.hands, S.t + i)); }
      }
      if (q.rage !== t || q.state !== "fight") { q.rage = t; q.state = "fight"; q.path = null; q.pause = 0; q.fear = 0; q._boardRun = false; q.alarmed = Math.max(q.alarmed || 0, 4); }
      q._mayShoot = S.level >= 3 && q.armed ? t : null;
      if (S.level >= 2) { if (!q._hoGun) { q._hoGun = true; draw(q, t); } if (q.armed && q.ammo != null && q.ammo < 6) q.ammo = 30; }
      hands(S, q, t, el, i);
    }
    if (n && lead && S.t > S.saidLead && you) { S.saidLead = S.t + 7; T.say(lead, pick(key === "player:hired" ? SAY.boss.lead : SAY.lead, S.t)); }
    return S;
  }
  /* STRAIGHT AT HIM, AT A RUN: the street brawler's way of closing in (a step, a
     look, a step) left six men standing round a beating. Never through the man
     they guard: round him. With a gun up he stands and shoots, unless the shot is
     through somebody. */
  function goTo(S, q, body, T) {
    const t = q._ho; if (!T.go || !t || t.dead || !up(q)) return;
    const dx = t.pos.x - q.pos.x, dz = t.pos.z - q.pos.z, d = Math.hypot(dx, dz) || 1, face = Math.atan2(dx, dz);
    if (q._mayShoot === t && d < 12 && !(CBZ.cityInLane && CBZ.cityInLane(q, t, d))) { T.go(q, q.pos.x, q.pos.z, 0, face); return; }
    if (d < 0.95) { T.go(q, q.pos.x, q.pos.z, 0, face); return; }
    let x = t.pos.x - dx / d * 0.8, z = t.pos.z - dz / d * 0.8;
    const bx = body.pos.x - q.pos.x, bz = body.pos.z - q.pos.z, al = (bx * dx + bz * dz) / d, s = (bx * dz - bz * dx) / d;
    if (al > 0.2 && al < d - 0.2 && Math.abs(s) < 0.75) { const w = s >= 0 ? -1 : 1; x = body.pos.x + dz / d * 1.1 * w; z = body.pos.z - dx / d * 1.1 * w; }
    T.go(q, x, z, d > 2 ? 4.6 : 2.6, d < 2.4 ? face : null);
  }
  /* HIS HANDS ON HIM. The fight itself (closing in, the blows) is the city's own
     melee; this is what a trained man does that a brawler does not: he puts him
     away from there. Back on his heels the first time, on his back the second, and
     one who has been on his back has had enough. */
  function hands(S, q, t, el, i) {
    const d = hyp(q, t); if (d > REACH || (q._hoCd -= el) > 0 || S.level >= 3 && q._mayShoot && d > 1.2) return;
    const V = CBZ.verbs, dx = t.pos.x - q.pos.x, dz = t.pos.z - q.pos.z, dir = { x: dx / (d || 1), z: dz / (d || 1) };
    t._hoBy = q; if (!weapon(t) || d < 1.2) t.rage = q;                                  // (who is hit turns to who hits him)
    const k = t._hoN = (t._hoN || 0) + 1, hard = k >= 2 || h01(k + i + S.t) < 0.35;
    q._hoCd = hard ? 1.3 + h01(i * 7 + S.t) * 0.5 : 0.95 + h01(i * 5 + S.t) * 0.4;
    let ok = false;
    try { ok = !!(V && V.strike && V.strike(q, t, { kind: "shove", light: true, power: 1 })); } catch (e) { ok = false; }
    if (hard) {
      const fell = !!(V && V.knockdown && function () { try { return V.knockdown(t, { variant: "back", dir: dir, power: 0.85, travel: 0.9, dur: 3.2 + h01(k + S.t) * 2, ko: false }); } catch (e) { return false; } }());
      if (!fell) t.ko = Math.max(t.ko || 0, 3); t.hp = Math.max(8, (t.hp || 100) - 14);
      if (!weapon(t) && h01(k * 3 + i) < 0.85) quit(t, q, 3.4); q._ho = null;
    } else if (!ok && V && V.react) { try { V.react(t, { reaction: "stagger", zone: "chest", dir: dir, power: 0.8, stagger: true }); } catch (e) {} }
  }
  function draw(q, t) {
    const B = CBZ.cityBrain; q._detWhy = "ward";
    if (B && B.unholster) { try { B.unholster(q); } catch (e) {} }
    if (CBZ.npcDrawReason) { try { CBZ.npcDrawReason(q, "order", t); } catch (e) {} }
  }
  // he has had enough: lets go, and is away from there (as soon as he is on his feet)
  const GOING = [];
  function quit(p, from, wait) { p.rage = null; p.mem = null; if (p.state === "fight" || p.state === "confront") p.state = "idle"; p._hoBy = null; GOING.push({ p: p, t: wait || 0, x: from.pos.x, z: from.pos.z }); }
  function leaveNow(dt) {
    for (let i = GOING.length - 1; i >= 0; i--) {
      const g = GOING[i], p = g.p; if (!p || p.dead || p.restraint) { GOING.splice(i, 1); continue; }
      if ((g.t -= dt) > 0) { if (p.rage && !p.rage._deadly) p.rage = null; continue; }
      if (lying(p)) { if (g.t < -8) GOING.splice(i, 1); continue; }
      GOING.splice(i, 1); p.rage = null;
      const B = CBZ.cityBrain; if (CBZ.mob && CBZ.mob.sendOff && CBZ.mob.sendOff(p, g.x, g.z)) continue;
      if (B && B.perform) { try { B.perform(p, "flee", { x: g.x, z: g.z, armed: true }); } catch (e) {} }
    }
  }
  function off(q, T) {
    q._ho = null; q._hoKey = null; q._mayShoot = null; q.moveOrder = null;
    if (q.rage) q.rage = null; if (q.state === "fight" || q.state === "confront") q.state = "walk";
    if (q._hoGun) { q._hoGun = false; q._detWhy = null; if (CBZ.npcDrawReason) { try { CBZ.npcDrawReason(q, null, null); } catch (e) {} } }
  }
  function over(S, body, mine, T, you) {
    S.on = false; S.level = 0; S.alone = 0;
    for (const q of (CBZ.cityPeds || [])) if (q && q._hoKey === S.key) off(q, T);
    for (let i = 0; i < S.fell.length; i++) { S.fell[i]._hoN = 0; S.fell[i]._hoBy = null; if (S.fell[i].dead) S.dead++; }
    const q = mine[0]; if (q && !body.dead && !(you && P0().dead)) T.say(q, pick(S.key === "player:hired" ? SAY.boss.over : SAY.over, S.t));
    if (S.shotAt > 0 || S.lost > 0.15) { if (T.over) T.over({ key: S.key, dead: S.dead, shots: S.shotAt > 0, lost: S.lost, at: S.where || { x: body.pos.x, z: body.pos.z } }); }
    S.where = null; S.fell.length = 0; S.lost = 0;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(35.79, function (dt) { if (GOING.length) leaveNow(dt || 0.016); });

  CBZ.handsOff = {
    step: step, of: function (key) { const S = ST[key]; return S && S.on ? S : null; },
    busy: function (q) { return !!q && !!q._ho; },
    mayShoot: function (q, t) { return !!q && q._mayShoot === t; },
    drop: function (key) { const S = ST[key]; if (S && S.on) { S.on = false; for (const q of (CBZ.cityPeds || [])) if (q && q._hoKey === key) off(q); } },
    audit: function () { const o = {}; for (const k in ST) { const S = ST[k]; o[k] = { on: S.on, level: S.level, foes: S.foes, lost: +S.lost.toFixed(2), men: S.men.length, dead: S.dead }; } return o; },
  };
})();

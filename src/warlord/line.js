/* ============================================================
   warlord/line.js : THE MEN IN THE LINE, when they are not shooting.

   battle.js decides who fires at whom. This file has what else a man does on
   that sand:

     orders      An order is a shout. The sections near enough hear it, their
                 leaders shout it on, the far wing has it seconds later. A
                 section whose leader has just been hit stands where it is
                 until another man takes it.
     the hurt    Not every man who goes down is dead. He lies, he crawls for
                 his own side leaving a trail, he bleeds. A man near him who
                 can be spared goes for him, drags him back and ties it off.
                 Whoever gets there in time is alive on the roster afterward.
     giving up   A runner with an enemy on top of him and nobody beside him
                 throws the rifle down and kneels.
     knocked     Ridden down, blown over: thrown, on the ground, up again.
     after       The field does not vanish with the last shot. Prisoners kneel
                 and are watched, the hurt are fetched, men sit down where
                 they stood, until you leave.

   A man doing any of these is stepped and posed from here: battle.js looks at
   m.own ({step(m, dt), pose(m, dt)}) before it does either itself.

     W.line.begin(api) / end()        battle.js, around a battle
     W.line.step(dt)                  once a sub-step
     W.line.order(side)               side.order has just been changed
     W.line.down(m, imp)  -> true     he is hurt, not dead: battle.js need not kill him
     W.line.throwDown(m, o)           off his feet
     W.line.after(won)                the shooting is over
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, W = CBZ && CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const L = (W.line = {});
  const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;
  let A = null, hurts = [], prisoners = [], t = 0, thinkT = 0, isAfter = false, won = false, afterT = 0, sat = null;

  const up = (m) => m && !m.dead && !m.fled;
  const snd = (k, m, s, x) => { if (W.fieldSound) W.fieldSound.play(k, m.pos.x, m.pos.z, s, x); };
  const dust = (m, p) => { if (CBZ.bulletImpact && A.camDist2(m.pos) < 8100) { _v.set(m.pos.x, m.pos.y + 0.05, m.pos.z); try { CBZ.bulletImpact(_v, { x: 0, y: 1, z: 0 }, { kind: "dust", power: p || 1.4 }); } catch (e) {} } };
  const _v = new THREE.Vector3();
  const face = (m, lean) => m.group.rotation.set(lean || 0, m.yaw, 0, "YXZ");
  // a body on the ground lies along the ground
  function lay(m) {
    const L0 = m._lay || (m._lay = { x: 1e9, z: 0, a: 0, p: 0, r: 0 }), x = m.pos.x, z = m.pos.z; if (hyp(x - L0.x, z - L0.z) > 0.12 || Math.abs(m.yaw - L0.a) > 0.06) {
      const s = Math.sin(m.yaw), c = Math.cos(m.yaw), G = A.ground; L0.x = x; L0.z = z; L0.a = m.yaw; L0.p = clamp(-Math.atan2(G(x + s * 0.8, z + c * 0.8) - G(x - s * 0.8, z - c * 0.8), 1.6), -0.6, 0.6); L0.r = clamp(Math.atan2(G(x + c * 0.4, z - s * 0.4) - G(x - c * 0.4, z + s * 0.4), 0.8), -0.5, 0.5);
    }
    m.group.rotation.set(L0.p, m.yaw, L0.r, "YXZ");
  }
  const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const seen = (m) => A.camDist2(m.pos) < 120 * 120;
  const free = (m) => { sling(m, false, 0, true); m.own = null; m.formed = false; m.group.rotation.set(0, m.yaw, 0, "XYZ"); m.seatX = null; m.thinkAt = A.now() + 0.1; m.lastThink = A.now(); m.target.set(m.pos.x, 0, m.pos.z); m.slot = "hold"; m.speed = 0; if (m.char) { m.char.crouch = false; if (m.char.pose === "tend" || m.char.pose === "pubDrag") m.char.pose = null; } if (isAfter && up(m) && m.team === (won ? "mine" : "them")) settle(m); };
  const rise = (m) => { const ch = m.char; if (ch && ch.fall) { if (CBZ.rigEase) CBZ.rigEase(ch, m.group); ch.fall = null; } if (ch) ch.pose = null; };
  L.rise = rise;
  const anim = (m, sp, dt) => { if (m.char && CBZ.animChar) CBZ.animChar(m.char, sp, Math.min(0.2, dt)); };
  let sayAt = 0; const said = {};
  function say(m, list, key, gap, secs) {
    if (!m || !CBZ.speech || t < sayAt || t < (said[key] || 0) || !m.group || A.camDist2(m.pos) > 46 * 46) return false;
    sayAt = t + 0.7; said[key] = t + gap; try { CBZ.speech.say(m, list[(Math.random() * list.length) | 0], { secs: secs || 1.9, headY: m.downed || m.gaveUp ? 1.1 : 2.0, ear: 46, force: true }); } catch (e) {} return true;
  }

  // ============================================================ the shout
  const CRY = {
    charge: ["Go! Go! Go!", "On your feet! Go!", "At them!"], hold: ["Hold here!", "Get down! Hold!", "Nobody moves!"], flank: ["Round the side! Move!", "Swing out! Go round!"],
    fallback: ["Back! Back!", "Pull back! Keep shooting!"], follow: ["On me!", "Close up on the boss!", "With me!"], move: ["Over there! Move!", "Shift! Over there!"],
  };
  const NEXT = ["He's down! On me!", "I've got you! On me!", "Look at me! Do what I do!"];
  // the best man still standing in it
  function leaderOf(u) {
    const l = u.lead; if (l && up(l) && !l.routed && !(l.own && !l.ride)) return l;
    let b = null, bs = -1; for (const m of u.men) if (up(m) && !m.routed && !(m.own && !m.ride)) { const s = W.tierIndex ? W.tierIndex(m.s && m.s.tier) * 10 + (m.s ? m.s.kills || 0 : 0) : m.maxHp; if (s > bs) { bs = s; b = m; } }
    if (l && l !== b && b) { u.lost = t + 1.6 + A.rnd() * 1.6; u.heir = b; }             // for that long nobody is telling them anything
    u.lead = b; return b;
  }
  L.order = function (s) {
    if (!A) return; const you = A.you(), mine = s.key === "mine", src = mine ? (you && !you.dead ? you : null) : chief(s);
    s.call = { o: s.order, t }; s.voices = src ? [{ x: src.pos.x, z: src.pos.z, t, r: mine ? 46 : 40, by: src }] : [];
    for (const u of A.units()) if (u.side === s) { if (u.heard == null) u.heard = s._was || "hold"; u.told = false; u.passAt = 0; }
    s._was = s.order; if (src) { snd("shout", src, 1.1); if (src !== you) say(src, CRY[s.order] || CRY.hold, "chief", 2); }
  };
  /* THEIR CAPTAIN GOES DOWN and for a while nobody is running it: no new order
     comes, the men who saw it lose heart, and somebody says his name. */
  L.fell = function (m) {
    if (!A || m.isYou || !m.side || m.side.chief !== m) return; const s = m.side; s.chief = null; s.mute = t + 6 + A.rnd() * 5; s.moraleMalus = (s.moraleMalus || 0) + 0.07;
    let b = null, bd = 26; for (const q of A.men()) if (up(q) && q.team === m.team && !q.isYou && !q.own) { const d = hyp(q.pos.x - m.pos.x, q.pos.z - m.pos.z); if (d < bd) { bd = d; b = q; } if (d < 12) q.nerveT = t; }
    const n = m.s && m.s.name ? String(m.s.name).split(" ")[0] : "the captain"; if (b) { say(b, ["They got " + n + "!", n + " is down!", n + "! Get up, " + n + "!"], "chiefdown" + s.key, 4, 2.2); snd("shout", b, 1.2, true); }
  };
  L.mute = (s) => !!A && t < (s.mute || 0);
  // whoever is running the other side
  function chief(s) { if (s.chief && up(s.chief) && !s.chief.routed) return s.chief; let b = null; for (const u of A.units()) if (u.side === s) { const l = leaderOf(u); if (l && (!b || l.maxHp > b.maxHp)) b = l; } s.chief = b; return b; }
  function hear() {
    for (const u of A.units()) {
      const s = u.side; if (!s.call || !u.live && !u.troop) continue; const l = leaderOf(u); if (!l) { u.heard = s.order; continue; }
      if (u.heir && t >= u.lost) { if (u.heir === l) { say(l, NEXT, "next" + s.key, 5); snd("shout", l, 0.9); } u.heir = null; }
      if (u.told) { if (u.passAt && t >= u.passAt) { u.passAt = 0; s.voices.push({ x: l.pos.x, z: l.pos.z, t, r: 44, by: l }); snd("shout", l, 0.9); if (s.key === "mine") say(l, CRY[u.heard] || CRY.hold, "pass", 1.1); } continue; }
      if (t < (u.lost || 0)) continue;
      const deaf = A.now() < (u.fireT || -1) ? 0.62 : 1;                                    // it is loud where they are
      let got = t - s.call.t > 8;                                                           // by then he sees what the rest are doing
      for (const v of s.voices) { const d = hyp(v.x - l.pos.x, v.z - l.pos.z); if (d < v.r * deaf && t > v.t + 0.25 + d / 70) { got = true; break; } }
      if (got) { u.told = true; u.heard = s.call.o; u.passAt = t + 0.5 + A.rnd() * 0.7; for (const m of u.men) m.thinkAt = Math.min(m.thinkAt || 0, A.now() + A.rnd() * 0.5); }
    }
  }

  // ============================================================ off his feet
  const THROWN = {
    step(m, dt) {
      const f = m.thr; f.t += dt; const p = m.pos, u = Math.min(1, f.t / f.T);
      if (!f.hit || Math.abs(f.vx) + Math.abs(f.vz) > 0.15) { p.x += f.vx * dt; p.z += f.vz * dt; if (A.push) A.push(p, 0.4); }
      const g = A.ground(p.x, p.z); if (u < 1) p.y = g + f.y0 * (1 - u * u) + f.up * 4 * u * (1 - u);
      else { p.y = g; if (!f.hit) { f.hit = true; snd("thud", m, 0.6 + f.y0 * 0.5); dust(m, 1.6 + f.y0); if (f.land) f.land(m); } const k = Math.exp(-7 * dt); f.vx *= k; f.vz *= k; }
      if (f.dead) return; if (!f.rise && f.t > f.lie) { f.rise = f.t; if (CBZ.meleePoses) CBZ.meleePoses.getUp(m.char); }
      if (f.rise && f.t - f.rise > f.gt) { m.thr = null; if (m.char) m.char.fall = null; free(m); if (f.then) f.then(m); }
    },
    pose(m, dt) { const f = m.thr; if (!f || f.dead && f.t > 4 && f.still) return; const u = Math.min(1, f.t / f.T); if (u < 1) face(m, (f.front ? 0.8 : -0.8) * Math.sin(PI * u) * Math.min(1, f.up + f.y0)); else lay(m); anim(m, 0, dt); if (f.t > 4) f.still = true; },
  };
  /* o: vx, vz (m/s), y0 (how high he starts), up (how high it lifts him), front
     (onto his face), dead, lie (seconds before he gets up), then(m) */
  L.throwDown = function (m, o) {
    if (!m || !m.char || !m.group || !CBZ.meleePoses) return false; const M = CBZ.meleePoses, v = o.front ? "face" : "back", T = 0.42 + 0.35 * Math.min(1.4, (o.y0 || 0) + (o.up || 0));
    if (m.aid) dropAid(m); m._catch = null; if (m.char.fall) rise(m);
    m.thr = { t: 0, T, vx: o.vx || 0, vz: o.vz || 0, y0: o.y0 || 0, up: o.up || 0, front: !!o.front, dead: !!o.dead, lie: T + (o.lie || 1.1), gt: (M.fallTimes ? M.fallTimes(v, "", 1).getup : 1.5) + 0.05, then: o.then, land: o.land };
    m.own = THROWN; m.formed = false; m.tgt = null; m.speed = 0; m.char.riding = null; m.char.crouch = false; m.char.pronePose = false; m._mv = null;
    M.startFall(m.char, { variant: v, side: A.rnd() < 0.5 ? -1 : 1, ko: !!o.dead, hold: true, rate: clamp(1 / (T + 0.35), 0.8, 1.7) }); if (o.dead) m.fall = { done: true, posed: true, tier: 0 }; return true;
  };

  // ============================================================ the hurt
  const MOAN = ["I'm hit! I'm hit!", "Help me! Somebody!", "My leg! My leg!", "Don't leave me here!", "Over here! I'm down!"], COME = ["Hold on, I'm coming!", "I've got you. I've got you.", "Stay with me!"], TIED = ["That'll hold. Stay down.", "You'll live. Keep your hand on it."];
  // lying down now, out of whatever shape he was in
  function lie(m, v, ko) { const ch = m.char, M = CBZ.meleePoses; if (CBZ.rigEase) CBZ.rigEase(ch, m.group); ch.pronePose = false; ch.fall = null; M.startFall(ch, { variant: v, side: 1, ko: !!ko, hold: true, seed: 2.1 }); for (let i = 0; i < 22; i++) CBZ.animChar(ch, 0, 1 / 15); }
  L.down = function (m, imp) {
    if (!A || isAfter || m.isYou || m.own || !m.char || !m.group || !CBZ.meleePoses || imp && (imp.headshot || imp.explosive || imp.charge)) return false;
    if (m.hp < -48 || hurts.length >= (A.coarse ? 8 : 18) || A.rnd() > 0.5) return false;
    let dx = 0, dz = 1; if (imp && imp.by && imp.by.pos) { dx = m.pos.x - imp.by.pos.x; dz = m.pos.z - imp.by.pos.z; const l = hyp(dx, dz) || 1; dx /= l; dz /= l; }
    const front = Math.sin(m.yaw) * dx + Math.cos(m.yaw) * dz > 0.2, st = A.rnd();
    m.hp = 0; m.downed = { t: 0, ph: "fall", bleed: 50 + A.rnd() * 75, rest: 2.2 + A.rnd() * 3, go: 5 + A.rnd() * 11, way: 0, help: null, saved: false, moan: 1.2 + A.rnd() * 2, pool: 0, front };
    m.own = HURT; m.onShot = finished; hurts.push(m); m.char.crouch = false; m.char.pronePose = false; m.speed = 0;
    CBZ.meleePoses.startFall(m.char, { variant: front ? "face" : "back", style: st < 0.4 ? "leg" : st < 0.7 && !front ? "hurt" : "", side: A.rnd() < 0.5 ? -1 : 1, ko: false, hold: true, rate: 0.95 }); return true;
  };
  const bleed = (m, a) => { if (CBZ.gore && A.camDist2(m.pos) < 60 * 60) try { CBZ.gore(m.pos.x, m.pos.y + 0.12, m.pos.z, { amount: a, dir: { x: 0, y: -1, z: 0 } }); } catch (e) {} };
  const HURT = {
    step(m, dt) {
      const D = m.downed; D.t += dt; m.speed = 0; if (D.dead) return;
      if (D.by) hands(m, D, dt);
      if (!D.saved && !D.by && !isAfter && !(D.help && D.ph === "drag")) { D.bleed -= dt; if (D.bleed <= 0) { gone(m); return; } }
      if (!D.saved && (D.moan -= dt) <= 0) { D.moan = 5 + A.rnd() * 9; if (m.team === "mine") say(m, MOAN, "moan", 5); snd("shout", m, 0.4, true); }
      if (D.ph === "fall") { if (D.t > 1.3) { D.ph = "lie"; D.pt = D.t; bleed(m, 0.5); } }
      else if (D.ph === "lie") {
        if (D.t - D.pt > D.rest && !D.help && !D.by && !D.saved && D.way < 0.1) { D.ph = "crawl"; const ch = m.char; if (CBZ.rigEase) CBZ.rigEase(ch, m.group); ch.fall = null; ch.pronePose = true; if (!D.front) m.yaw += PI; }      // over onto his belly
      } else if (D.ph === "crawl") {
        const s = m.side, want = Math.atan2(s.dir, 0) + 0.25 * Math.sin(m.i * 7.3); m.yaw += clamp(wrap(want - m.yaw), -0.75 * dt, 0.75 * dt);
        const v = 0.62 * Math.max(0, Math.sin(D.t * 2.1)) * clamp(D.bleed / 25, 0.3, 1); m.speed = Math.max(0.12, v); m.pos.x += Math.sin(m.yaw) * v * dt; m.pos.z += Math.cos(m.yaw) * v * dt; if (A.push) A.push(m.pos, 0.4); m.pos.y = A.ground(m.pos.x, m.pos.z); D.way += v * dt;
        if (D.way > D.pool) { D.pool += 0.7; bleed(m, 0.16); } if (D.way > D.go) { D.ph = "spent"; m.speed = 0; }
      }
      if (!D.help && !D.by && !D.saved && D.t > 1.6 && (D.ask = (D.ask || 0) - dt) <= 0) { D.ask = 0.9; fetch(m); }
    },
    pose(m, dt) { const D = m.downed; if (D.ph === "gone" && (D.g = (D.g || 0) + dt) > 1.2) return; lay(m); if (m.char) m.char.fidget = D.dead ? 0 : m.char.fidget; anim(m, m.speed || 0, dt); },
  };
  function gone(m) { const D = m.downed; D.dead = true; D.saved = false; D.ph = "gone"; D.by = null; m.onShot = null; if (m.char) { m.char.handsUp = false; if (m.char.fall) m.char.fall.ko = true; else lie(m, "face", true); } A.lost(m); if (D.help) dropAid(D.help); }
  // a round into a man who was already down
  function finished(point, dir, o) { const m = this, D = m.downed; if (!D || D.dead || !A) return; D.bleed -= o && o.head ? 1e3 : 40; if (D.bleed <= 0 || D.saved) gone(m); }
  // your own hand on it
  L.near = function (p) { let b = null, bd = 1.9; for (const m of hurts) { const D = m.downed; if (m.team !== "mine" || D.dead || D.saved || D.help || D.t < 1.4) continue; const d = D.by ? 0 : hyp(m.pos.x - Math.sin(m.yaw) * 0.9 - p.x, m.pos.z - Math.cos(m.yaw) * 0.9 - p.z); if (d < bd) { bd = d; b = m; } } return b; };
  L.tend = function (m) { const D = m.downed; if (!D || D.by || D.dead || D.saved) return false; D.by = A.you(); D.on = 0; if (D.ph === "crawl" || D.ph === "spent" || D.front) { lie(m, "back"); D.front = false; } D.ph = "lie"; D.pt = D.t; say(m, ["Boss. Boss, it's bad.", "Is it bad? Don't lie to me.", "Don't let go of it."], "boss", 3); return true; };
  const _tp = { x: 0, y: 0, z: 0 }, _tn = { x: 0, y: 1, z: 0 }, _ta = { x: 0, y: 0, z: 0 }, _ts = { kind: "palm", key: "wound", sustain: true, point: _tp, normal: _tn, along: _ta };
  function hands(m, D, dt) {
    const y = D.by, wx = m.pos.x - Math.sin(m.yaw) * 0.85, wz = m.pos.z - Math.cos(m.yaw) * 0.85, d = hyp(y.pos.x - wx, y.pos.z - wz); if (d > 2.3 || y.dead) { D.by = null; return; }
    D.on += dt; _tp.x = wx; _tp.z = wz; _tp.y = m.pos.y + 0.24 + 0.012 * Math.sin(D.on * 9); _ta.x = (wx - y.pos.x) / (d || 1); _ta.z = (wz - y.pos.z) / (d || 1); if (CBZ.verbs && CBZ.verbs.touch) CBZ.verbs.touch(CBZ.player, _ts);
    if (D.on > 3.2) { D.by = null; D.saved = true; D.pt = 1e9; m.onShot = finished; say(m, ["It's stopped. It's stopped.", "I owe you, boss.", "Go. I'll keep."], "owe", 2); }
  }
  // who can be spared for him
  function fetch(m) {
    const D = m.downed; let b = null, bd = isAfter ? 60 : 22; const busy = m.side._helpers || 0; if (!isAfter && busy >= 1 + (m.side.alive / 9 | 0)) return;
    for (const q of A.men()) { if (q.team !== m.team || q.isYou || !up(q) || q.own && !(q.own.lets && q.rest.k !== "guard") || q.routed || q.reloadT > 0) continue; const ord = q.unit ? q.unit.heard : null; if (!isAfter && (ord === "charge" || q.tgt && !q.tgt.dead && q.sees && hyp(q.tgt.pos.x - q.pos.x, q.tgt.pos.z - q.pos.z) < 26)) continue; const d = hyp(q.pos.x - m.pos.x, q.pos.z - m.pos.z) + (q.unit === m.unit ? -5 : 0); if (d < bd) { bd = d; b = q; } }
    if (!b) return; rise(b); D.help = b; b.aid = { m, ph: "go", t: 0, way: 0 }; b.own = AID; b.formed = false; b.tgt = null; b.sees = false; m.side._helpers = busy + 1; if (m.team === "mine") say(b, COME, "come", 6);
  }
  const _mo = { speed: 0, stop: 0.5, accel: 6.5, decel: 7, lod: 0, face: null, strafe: false };
  function walk(m, x, z, speed, dt, stop, look) {
    const MV = CBZ.moves, mv = MV.motor(m); _mo.speed = speed; _mo.stop = stop || 0.5; _mo.face = look == null ? null : look; _mo.strafe = look != null; _mo.lod = A.camDist2(m.pos) < 900 ? 0 : 1;
    MV.step(mv, m.pos, m.yaw, x, z, _mo, dt); if (A.push) A.push(m.pos, 0.45); m.yaw = mv.yaw; m.speed = mv.gs; A.seat(m, dt); return hyp(x - m.pos.x, z - m.pos.z);
  }
  L.walk = walk;
  function dropAid(m) { const a = m.aid; m.side._helpers = Math.max(0, (m.side._helpers || 1) - 1); if (a && a.m.downed) a.m.downed.help = null; m.aid = null; free(m); }
  const AID = {
    step(m, dt) {
      const a = m.aid, c = a && a.m, D = c && c.downed; if (!D || D.dead || m.routed) { dropAid(m); return; }
      a.t += dt; const s = m.side;
      if (a.ph === "go") { const hx = c.pos.x - Math.sin(c.yaw) * (D.ph === "crawl" || D.ph === "spent" ? -1.1 : 1.9), hz = c.pos.z - Math.cos(c.yaw) * (D.ph === "crawl" || D.ph === "spent" ? -1.1 : 1.9); if (walk(m, hx, hz, 6.0, dt, 0.4) < 0.75) { a.ph = "take"; a.t = 0; m.speed = 0; if (D.ph === "crawl" || D.ph === "spent" || D.front) { lie(c, "back"); D.front = false; } D.ph = "drag"; } }
      else if (a.ph === "take") {                       // gets behind his head, bends, has him under the arms
        m.speed = 0; const w = Math.atan2(c.pos.x - m.pos.x, c.pos.z - m.pos.z); m.yaw += clamp(wrap(w - m.yaw), -5 * dt, 5 * dt); if (a.t > 0.9) { a.ph = "drag"; a.t = 0; a.x0 = m.pos.x; a.need = isAfter ? 3 : 9 + A.rnd() * 9; }
      } else if (a.ph === "drag") {
        const back = Math.atan2(s.dir, 0), v = 1.35 * (0.75 + 0.25 * Math.sin(a.t * 6)); m.yaw += clamp(wrap(back + PI - m.yaw), -1.1 * dt, 1.1 * dt); const bx = -Math.sin(m.yaw), bz = -Math.cos(m.yaw); m.pos.x += bx * v * dt; m.pos.z += bz * v * dt; if (A.push) A.push(m.pos, 0.45); m.pos.y = A.ground(m.pos.x, m.pos.z); m.speed = v; a.way += v * dt;
        c.yaw += clamp(wrap(m.yaw - c.yaw), -2.6 * dt, 2.6 * dt); const tx = m.pos.x - bx * 1.95, tz = m.pos.z - bz * 1.95, k = Math.min(1, 9 * dt); c.pos.x += (tx - c.pos.x) * k; c.pos.z += (tz - c.pos.z) * k; c.pos.y = A.ground(c.pos.x, c.pos.z); if (a.way > D.pool) { D.pool = a.way + 0.9; bleed(c, 0.12); }
        if (a.way > a.need) { a.ph = "tie"; a.t = 0; m.speed = 0; }
      } else if (a.ph === "tie") {                      // round to his side, down on a knee, both hands on it
        if (a.t < 1.4) { const r = c.yaw + PI / 2; walk(m, c.pos.x - Math.sin(c.yaw) * 0.9 + Math.sin(r) * 0.72, c.pos.z - Math.cos(c.yaw) * 0.9 + Math.cos(r) * 0.72, 1.7, dt, 0.15); } else { m.speed = 0; const w = Math.atan2(c.pos.x - Math.sin(c.yaw) * 0.9 - m.pos.x, c.pos.z - Math.cos(c.yaw) * 0.9 - m.pos.z); m.yaw += clamp(wrap(w - m.yaw), -4 * dt, 4 * dt); }
        if (a.t > 5) { D.saved = true; D.ph = "lie"; D.pt = 1e9; if (m.team === "mine") say(m, TIED, "tied", 6); m.aid = null; s._helpers = Math.max(0, (s._helpers || 1) - 1); D.help = null; free(m); }
      }
    },
    pose(m, dt) {
      const a = m.aid, ch = m.char; if (!a || !ch) { anim(m, m.speed, dt); return; } sling(m, a.ph !== "go", dt); ch.pose = a.ph === "take" || a.ph === "drag" ? "pubDrag" : a.ph === "tie" && a.t > 1.4 ? "tend" : null; ch.crouch = a.ph === "tie" && a.t > 1.4;
      if (m.speed < 0.05 || a.ph === "drag") A.seat(m, dt); anim(m, m.speed || 0, dt);
    },
  };
  /* THE RIFLE GOES ON HIS BACK (a sidearm in its holster) and comes round again:
     the hand goes over the shoulder, and the gun changes places when it is
     there. now: no time for the reach, he is about to fire. */
  function sling(m, on, dt, now) {
    const P = m._weaponProp, ch = m.char; if (!P || !ch || !CBZ.charMounts || !!m._slung === on) { if (m._slT) m._slT = 0; return; }
    if (!now) { if (!m._slT) { m._slT = 0.34; if (CBZ.charReach) CBZ.charReach(ch, { arm: "r", dur: 0.6, high: 0.92, side: -1, kind: "holster-back" }); return; } m._slT -= dt; if (m._slT > 0) return; } m._slT = 0;
    if (on) { const long = !CBZ.holds || !CBZ.holds.hands || CBZ.holds.hands(P, { view: "tp" }) >= 2, M = CBZ.charMounts(ch), seat = M && (long ? M.back : M.hip); if (!seat || !P.parent) return; m._slung = { at: P.parent, p: P.position.clone(), q: P.quaternion.clone() }; seat.add(P); P.position.set(0, 0, 0); P.rotation.set(0, 0, 0); if (CBZ.charMountSeat) CBZ.charMountSeat(seat, P, P.position); P.visible = true; }
    else { const S = m._slung; m._slung = null; S.at.add(P); P.position.copy(S.p); P.quaternion.copy(S.q); P.visible = true; }
  }
  L.sling = sling;

  /* WHAT GETS IN A MAN'S EYES. A low sun behind the man he is shooting at, and
     the dust forty hooves or a rocket have just put up between them. A round
     from the line is worth that much less: L.sight(m, tgt) is what is left. */
  const DUST = []; let di = 0;
  L.haze = function (x, z, r) { const d = DUST[di] || (DUST[di] = { x: 0, z: 0, r: 0, t: 0 }); di = (di + 1) % 24; d.x = x; d.z = z; d.r = r; d.t = t; };
  L.sight = function (m, q) {
    if (!A) return 1; let k = 1; const dx = q.pos.x - m.pos.x, dz = q.pos.z - m.pos.z, d = hyp(dx, dz) || 1, S = CBZ.sun && CBZ.sun.position;
    if (S && S.y > 0) { const C = CBZ.sun.target ? CBZ.sun.target.position : _v.set(0, 0, 0), sx = S.x - C.x, sy = S.y - C.y, sz = S.z - C.z, h = hyp(sx, sz) || 1; if (sy / h < 0.5) k -= 0.45 * clamp((dx * sx + dz * sz) / (d * h) * 5 - 4, 0, 1) * (1 - sy / h * 2); }
    for (const p of DUST) { const a = t - p.t; if (a > 5 || a < 0) continue; const u = clamp(((p.x - m.pos.x) * dx + (p.z - m.pos.z) * dz) / (d * d), 0, 1), e = hyp(m.pos.x + dx * u - p.x, m.pos.z + dz * u - p.z); if (e < p.r && u > 0.04) { k *= 0.55 + 0.45 * a / 5; if (k < 0.3) return 0.3; } }
    return k;
  };

  // ============================================================ he has had enough
  const YIELD = ["Don't shoot! Don't shoot!", "I'm done! I'm done!", "Take it! Take the gun!", "Please! No more!"];
  const GIVE = {
    step(m, dt) { const g = m.gave; g.t += dt; m.speed = 0; if (g.look && up(g.look)) { const w = Math.atan2(g.look.pos.x - m.pos.x, g.look.pos.z - m.pos.z); if (g.t < 1.2) m.yaw += clamp(wrap(w - m.yaw), -6 * dt, 6 * dt); } if (!g.dropped && g.t > 0.45) { g.dropped = true; A.dropGun(m); } if (!g.knelt && g.t > 1.1) { g.knelt = true; if (CBZ.meleePoses) CBZ.meleePoses.startFall(m.char, { variant: "kneel", side: 1, ko: false, hold: true, rate: 0.9 }); snd("thud", m, 0.25); } },
    pose(m, dt) { const g = m.gave; if (g.t > 6 && A.camDist2(m.pos) > 60 * 60) return; face(m, 0); if (m.char) { m.char.handsUp = true; m.char.crouch = false; } anim(m, 0, dt); },
  };
  // they saw what was done to the last one who put his hands up
  const noQuarter = { mine: false, them: false };
  function shotKneeling() { const m = this; if (!m.gaveUp || !A) return; m.gaveUp = false; m.onShot = null; const i = prisoners.indexOf(m); if (i >= 0) prisoners.splice(i, 1); noQuarter[m.team] = true; m.char.handsUp = false; m.downed = { t: 9, dead: true, ph: "gone", g: -1.4 }; if (CBZ.rigEase) CBZ.rigEase(m.char, m.group); m.char.fall = null; CBZ.meleePoses.startFall(m.char, { variant: "face", side: A.rnd() < 0.5 ? -1 : 1, ko: true, hold: true }); m.own = HURT; A.lost(m); for (const q of prisoners) if (q.team === m.team) say(q, ["No! No! We gave up!", "Please! Please, no!"], "beg", 2); }
  L.giveUp = function (m, to) {
    if (!up(m) || m.isYou || !m.char || m.own && !m.own.lets) return false; if (m.aid) dropAid(m); rise(m); m.dead = true; m.gaveUp = true; m.onShot = shotKneeling; m.gave = { t: -A.rnd() * 0.5, look: to || null }; m.own = GIVE; m.formed = false; m.tgt = null; m.routed = false; m.speed = 0; prisoners.push(m); A.taken(m); say(m, YIELD, "yield" + m.team, 3); snd("shout", m, 0.6, true); return true;
  };
  // killed while he was busy with one of these: true if he is already falling
  L.died = function (m) { if (m.char) m.char.riding = null; if (m.own === THROWN && m.thr && !m.thr.rise) { m.thr.dead = true; m.thr.still = false; if (m.char && m.char.fall) { m.char.fall.ko = true; m.char.fall.hold = true; } m.fall = { done: true, posed: true, tier: 0 }; return true; } if (m.aid) dropAid(m); if (m.char && m.char.fall) m.char.fall = null; m._catch = null; m.thr = null; m.own = null; return false; };
  function surrenders() {
    for (const m of A.men()) { if (noQuarter[m.team] || !m.routed || !up(m) || m.isYou || m.own) continue; let foe = null, fd = 11, near = 0; for (const q of A.men()) { if (q === m || !up(q)) continue; const d = hyp(q.pos.x - m.pos.x, q.pos.z - m.pos.z); if (q.team !== m.team) { if (d < fd && !q.routed) { fd = d; foe = q; } } else if (d < 8 && !q.isYou) near++; } if (foe && near < 3 && A.rnd() < 0.5) L.giveUp(m, foe); }
  }

  // ============================================================ when it is over
  const OVER = ["Is that it? Is it over?", "Anybody got water?", "I counted four. Four.", "Check the ones by the rocks.", "Sit down before you fall down.", "Look at my hands."], STAY = ["Hands where I can see them.", "Stay down. Stay down.", "Nobody moves, nobody dies."];
  const REST = {
    lets: true,
    step(m, dt) {
      const r = m.rest; r.t += dt; if (r.k === "guard" && !r.p.gaveUp) { settle(m, "stroll"); return; } if (r.k === "guard") { const p = r.p, a = p.gave ? p.yaw + r.side : m.yaw, d = walk(m, p.pos.x + Math.sin(a) * 2.7, p.pos.z + Math.cos(a) * 2.7, 3.2, dt, 0.5); if (d < 0.8) { m.speed = 0; const w = Math.atan2(p.pos.x - m.pos.x, p.pos.z - m.pos.z); m.yaw += clamp(wrap(w - m.yaw), -4 * dt, 4 * dt); r.on = true; if ((r.sayT = (r.sayT || 1) - dt) < 0) { r.sayT = 14 + A.rnd() * 12; if (m.team === "mine") say(m, STAY, "stay", 9); } } return; }
      if (r.k === "stroll") { if (walk(m, r.x, r.z, 1.35, dt, 0.8) < 1.1 || r.t > r.T) { r.k = A.rnd() < 0.55 ? "sit" : "stand"; r.t = 0; r.T = 9 + A.rnd() * 16; } return; }
      m.speed = 0; if (r.t > r.T) { if (r.k === "sit") { if (!r.up) { r.up = true; if (m.char.fall) CBZ.meleePoses.getUp(m.char); r.T += 1.8; return; } m.char.fall = null; r.up = false; } r.k = "stroll"; r.t = 0; r.T = 14; const a = A.rnd() * PI * 2, d = 4 + A.rnd() * 7; r.x = m.pos.x + Math.sin(a) * d; r.z = m.pos.z + Math.cos(a) * d; }
    },
    pose(m, dt) {
      const r = m.rest, ch = m.char; if (!ch) return; if (!(m.speed > 0.05)) A.seat(m, dt); if (r.k === "sit" && !r.sat) { r.sat = true; CBZ.meleePoses.startFall(ch, { variant: "back", style: "hurt", side: 1, ko: false, hold: true, rate: 0.62 }); } if (r.k !== "sit") r.sat = false; ch.pose = r.k === "cheer" ? (m.i % 2 ? "pubFist" : "pubCheer") : null; sling(m, r.k !== "guard", dt); anim(m, m.speed || 0, dt); if (r.k === "guard" && r.on && m._weaponProp && CBZ.gunHold && CBZ.gunHold.ready) CBZ.gunHold.ready(ch, m._weaponProp, true);
    },
  };
  function settle(m, k) { if (!m.char || m.ride) return; m.rest = { k: k || (A.rnd() < 0.35 ? "cheer" : "stroll"), t: 0, T: 3 + A.rnd() * 5, x: m.pos.x + (A.rnd() - 0.5) * 10, z: m.pos.z + (A.rnd() - 0.5) * 10 }; m.own = REST; m.tgt = null; m.char.crouch = false; }
  L.after = function (w) {
    if (!A) return; isAfter = true; won = !!w; afterT = 0; const side = won ? "mine" : "them", you = A.you();
    for (const m of A.men()) { if (!up(m) || m.isYou) continue; if (m.team === side) { m.routed = false; if (!m.own) settle(m, hyp(m.pos.x - you.pos.x, m.pos.z - you.pos.z) < 45 && A.rnd() < 0.6 ? "cheer" : null); } else if (!m.ride) { let foe = null, fd = 75; for (const q of A.men()) if (up(q) && q.team === side) { const d = hyp(q.pos.x - m.pos.x, q.pos.z - m.pos.z); if (d < fd) { fd = d; foe = q; } } if (foe) L.giveUp(m, foe); } }
    let i = 0; for (const p of prisoners) if (p.team !== side && p.gave && i++ % 3 === 0) { let b = null, bd = 90; for (const q of A.men()) if (up(q) && q.team === side && !q.isYou && q.own === REST && q.rest.k !== "guard") { const d = hyp(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (d < bd) { bd = d; b = q; } } if (b) { b.rest = { k: "guard", p, side: (A.rnd() - 0.5) * 1.4, t: 0, T: 1e9 }; } }
    snd("shout", you, 1, true); for (let k = 0; k < 6; k++) { const q = A.men()[(A.rnd() * A.men().length) | 0]; if (up(q) && q.team === side) snd("shout", q, 1, true); }
  };
  L.quiet = () => isAfter;

  // ============================================================ the loop
  L.step = function (dt) {
    if (!A) return; t += dt; if (isAfter) { afterT += dt; if (afterT > 7 && A.rnd() < dt * 0.14) { const q = A.men()[(A.rnd() * A.men().length) | 0]; if (up(q) && q.own === REST) say(q, OVER, "over", 8); } return; }
    hear(); if ((thinkT -= dt) <= 0) { thinkT = 0.5; surrenders(); }
  };
  // the dead and the taken among them, for the report: {hurt:[records], ...} per side
  L.count = function (team) { const o = { saved: [], open: [], taken: [] }; for (const m of hurts) if (m.team === team && m.s && !m.downed.dead) (m.downed.saved ? o.saved : o.open).push(m.s); for (const m of prisoners) if (m.team === team && m.s) o.taken.push(m.s); return o; };
  L.begin = function (api) { A = api; hurts = []; prisoners = []; t = 0; thinkT = 1; sayAt = 0; isAfter = false; won = false; noQuarter.mine = noQuarter.them = false; DUST.length = 0; di = 0; chief(A.sides.them); for (const k in said) delete said[k]; for (const k of ["mine", "them"]) A.sides[k]._was = A.sides[k].order; if (W.fieldSound) W.fieldSound.ear(() => { const y = A && A.you(); return y ? y.pos : CBZ.camera.position; }); };
  L.end = function () { if (W.fieldSound) W.fieldSound.ear(null); A = null; hurts = []; prisoners = []; isAfter = false; };
  L.state = () => ({ hurts, prisoners, after: isAfter, t });
})();

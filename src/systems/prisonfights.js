/* ============================================================
   systems/prisonfights.js — WHAT A FIGHT LOOKS LIKE FROM ACROSS THE YARD.

   Two men used to be talking and then one of them was swinging, and forty
   others walked past it. A fight has a before, a during and an after, and all
   three are other people:

     BEFORE   he walks up to him and stands in his face. One line each. The
              men beside them who are nobody's friend move off; the ones who
              are somebody's come up behind him. Then one of four things: the
              other man folds and walks, somebody with weight steps between
              them, a screw is looking and it is put off till later, or a shove
              and it is on. (Sometimes there is no before. That is a different
              kind of man.)
     DURING   men drift in from the yard and make a ring of it, a few at a
              time, and the ring moves when the fight moves. They shout, they
              jump back when he goes down. One of them faces the other way:
              he is watching for the badge, and when he whistles the ring is
              gone. A friend may get both arms round his man and haul him off.
     AFTER    the one who won stands over him, gets his wind back with his
              hands on his knees, and walks. The rest drift off and saw
              nothing. If the other man has a friend in the yard, he goes to him.

     CBZ.prisonFights.square(n, foe)  ai.js startFight asks: true = they are
                                      squaring up first, it will come back
     CBZ.prisonFights.ring()          the ring there is now, or null
     CBZ.prisonFights.state()         for a probe
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now;
  const pos = (n) => (n === CBZ.player ? CBZ.player.pos : n.group.position);
  const V = () => CBZ.verbs || {};
  const carOf = (n) => (n === CBZ.player ? (CBZ.prisonCars ? CBZ.prisonCars.playerCar() : -1) : CBZ.prisonCars ? CBZ.prisonCars.carOf(n) : -1);
  const dist = (a, b) => { const p = pos(a), q = pos(b); return Math.hypot(p.x - q.x, p.z - q.z); };
  const pick = (a) => a[(rng() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const nerve = (n) => ((n.personality && n.personality.nerve) || 0.5);
  const temper = (n) => (CBZ.behaviorOf ? CBZ.behaviorOf(n) : { init: 0.2, retaliate: 0.7, guts: 0.5 });
  const inmate = (n) => !!(n && n.group && !n._crowd && n.kind !== "guard" && n.kind !== "warden" && n.gang != null);
  const stand = (x, z) => !CBZ.prisonNav || CBZ.prisonNav.standable(x, z);
  const riot = () => !!(CBZ.prisonRiot && CBZ.prisonRiot.on && CBZ.prisonRiot.on());

  const SAY = {
    debt: [["Where's it at?", "You're two weeks late.", "You got it or not?"], ["Friday. I told you.", "I ain't got it.", "Get in line."]],
    rat: [["Who you been talking to?", "I know what you told them."], ["I ain't said nothing.", "Who told you that?"]],
    car: [["Wrong side of the yard.", "Say that again."], ["I'll stand where I want.", "You gonna move me?"]],
    word: [["Say it to my face.", "You got something to say?"], ["You heard me.", "I said what I said."]],
    mark: [["What size are those shoes?", "You're in my spot.", "Run your pockets."], ["Get off me.", "Not today."]],
    fold: ["I don't want no trouble.", "Alright. Alright.", "You'll get it tomorrow."],
    folded: ["That's what I thought.", "Yeah. Walk.", "Keep it moving."],
    between: ["Not here.", "You want all of us locked down?", "Walk it off. Both of you."],
    later: ["Later.", "This ain't done.", "Screw. Later."],
    ring: ["Hit him!", "Get up!", "Come on!", "Work him!", "Hands up, hands up!", "Don't let him grab you!", "Body! Body!"],
    ohh: ["Ohh!", "He's hurt!", "Night night!"],
    walk: ["Screws. Walk.", "Walk, walk.", "Badge!"],
    off: ["That's enough. Come on.", "It's done. Let him go.", "Not worth the hole. Move."],
    won: ["Stay down.", "Don't come back.", "Tell somebody."],
    help: ["Get up, man. Get up.", "You good? Look at me.", "Come on, they're coming."],
  };

  /* ============================================================ BEFORE */
  let S = null;                                      // one at a time: { a, b, ph, at, why, out, mid }
  function whyOf(n, f) {
    const C = CBZ.prisonContract, B = CBZ.prisonBeef;
    if (C && C.tabWith && C.tabWith(n, f) > 0) return "debt";
    if ((f.snitchHeat || 0) > 0 || (CBZ.prisonTell && CBZ.prisonTell.on(f, n))) return "rat";
    const c = carOf(n), d = carOf(f);
    if (B && B.of(n, f) >= 8) return c !== d && c >= 0 && d >= 0 && rng() < 0.4 ? "car" : "word";
    if (c >= 0 && d >= 0 && c !== d && CBZ.prisonCars.atOdds && CBZ.prisonCars.atOdds(c, d)) return "car";
    return "mark";
  }
  function square(n, f) {
    if (S || !DUTY.on() || riot() || !inmate(n) || !inmate(f) || (n._sqOk || 0) > now()) return false;
    if (n._shankOut || (n._steelT || 0) > 0 || n._plot || n._lawBy || (n.huntPlayer || 0) > 0 || n._duty || !DUTY.able(n)) return false;
    if (f.foe || !DUTY.free(f) || dist(n, f) > 11 || dist(n, CBZ.player) > 45) return false;
    if (rng() < 0.22) return false;                  // some men do not talk first
    S = { a: n, b: f, ph: "walk", at: now(), why: whyOf(n, f), out: "", mid: { x: 0, z: 0 }, said: 0, extras: [], med: null };
    DUTY.give(n, faceDuty(true)); DUTY.give(f, faceDuty(false));
    return true;
  }
  function faceDuty(lead) {
    return { kind: "square", near: true, end(n, D, why) { if (S && !S.over && (S.a === n || S.b === n) && why !== "square") breakSquare(); }, think(n, dt, D) {
      if (!S || (S.a !== n && S.b !== n)) return null;
      const o = S.a === n ? S.b : S.a, p = pos(o), d = dist(n, o);
      if (S.ph === "back") {                          // stepping off it, eyes on him, then away
        DUTY.pose(n, D.t - (D.bk || (D.bk = D.t)) < 1.2 && S.folder === n ? "backup" : null);
        const q = pos(n), ux = (q.x - p.x) / (d || 1), uz = (q.z - p.z) / (d || 1);
        if (S.folder && S.folder !== n) return DUTY.hold(n, p.x, p.z);
        return d < 2.6 && D.t - D.bk < 2.5 ? DUTY.sidle(n, q.x + ux * 2, q.z + uz * 2, 0.6, 0.2, p.x, p.z) : DUTY.hold(n, p.x, p.z);
      }
      if (lead && d > 0.95) return S.ph === "walk" || d > 1.3 ? DUTY.go(n, p.x, p.z, d > 4 ? 1.25 : 0.85, 0.88) : DUTY.sidle(n, p.x, p.z, 0.6, 0.88, p.x, p.z);
      if (S.ph === "walk" && !lead) { if (d < 6) { DUTY.pose(n, d < 2.6 ? "standoff" : null); return DUTY.hold(n, p.x, p.z); } return DUTY.hold(n); }
      DUTY.pose(n, "standoff");
      // foreheads nearly touching, a slow push of the head at him
      if (n.char && n.char.neck) { n.char.neck.rotation.z = (lead ? 0.11 : -0.09) * Math.sin(D.t * 1.3 + (lead ? 0 : 2)); n.char.neck.rotation.x = -0.05 + 0.06 * Math.sin(D.t * 2.1 + (lead ? 0 : 1)); }
      return DUTY.hold(n, p.x, p.z);
    } };
  }
  // the men of his car who come up behind him
  function behindDuty(who, side) {
    return { kind: "behind", near: true, think(n) {
      if (!S || S.over || !who.group) return null;
      const o = who === S.a ? S.b : S.a, p = pos(who), q = pos(o), d = dist(who, o) || 1, ux = (p.x - q.x) / d, uz = (p.z - q.z) / d;
      const x = p.x + ux * 0.85 + uz * side * 0.95, z = p.z + uz * 0.85 - ux * side * 0.95, m = Math.hypot(x - pos(n).x, z - pos(n).z);
      if (m < 0.6) { DUTY.pose(n, side > 0 ? "standoff" : "foldarms"); return DUTY.hold(n, q.x, q.z); }
      DUTY.pose(n, null);
      return m > 2 ? DUTY.go(n, x, z, 1.15, 0.3) : DUTY.sidle(n, x, z, 0.8, 0.3, q.x, q.z);
    } };
  }
  // and the ones who can read it: out of the way, and a look back from there
  function clearDuty(cx, cz, far) {
    return { kind: "clear", near: true, think(n, dt, D) {
      const p = pos(n), d = Math.hypot(p.x - cx, p.z - cz) || 1;
      if (D.gx == null) {
        const a0 = Math.atan2(p.z - cz, p.x - cx);
        D.gx = p.x; D.gz = p.z;
        for (let i = 0; i < 9; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, x = cx + Math.cos(a) * far, z = cz + Math.sin(a) * far; if (stand(x, z)) { D.gx = x; D.gz = z; break; } }
        D.wait = rng() * 0.7;
      }
      if (D.t < D.wait) return DUTY.hold(n, cx, cz);
      if (!D.there) { const v = DUTY.go(n, D.gx, D.gz, d < 3.5 ? 1.35 : 0.95, 0.6); if (v > 0 && D.t < 9) return v; D.there = D.t; }
      return D.t - D.there < 3.5 ? DUTY.hold(n, cx, cz) : null;
    } };
  }
  function planSquare() {
    const a = S.a, b = S.b, ca = carOf(a), cb = carOf(b), M = S.mid, near = [];
    for (const n of CBZ.npcs) {
      if (n === a || n === b || !inmate(n) || !DUTY.free(n)) continue;
      const d = Math.hypot(pos(n).x - M.x, pos(n).z - M.z); if (d < 14) near.push({ n, d });
    }
    near.sort((x, y) => x.d - y.d);
    let na = 0, nb = 0;
    for (const { n, d } of near) {
      const c = carOf(n);
      // a man with weight in the yard, near enough, who does not want the yard shut
      if (!S.med && d < 10 && !n._propSeat && (n.isLeader || n.role === "elder" || /Timer|Professor/.test((n.data && n.data.name) || "")) && rng() < 0.55) { S.med = n; continue; }
      if (ca !== cb && c === ca && na < 2 && nerve(n) > 0.35) { DUTY.give(n, behindDuty(a, na ? -1 : 1)); S.extras.push(n); na++; continue; }
      if (ca !== cb && c === cb && nb < 2 && nerve(n) > 0.35) { DUTY.give(n, behindDuty(b, nb ? -1 : 1)); S.extras.push(n); nb++; continue; }
      if (d < 5.2) { DUTY.give(n, clearDuty(M.x, M.z, 7.2 + rng() * 2)); S.extras.push(n); }
    }
    // what he will do about it: his temperament, the odds, and what he has against him already
    const odds = CBZ.fightOdds ? CBZ.fightOdds(b, a) : 0.5, held = CBZ.prisonBeef ? Math.min(1, CBZ.prisonBeef.of(b, a) / 8) : 0;
    const up = temper(b).retaliate * (0.45 + odds * 0.85) + held * 0.5 + (nb - na) * 0.12;
    S.out = S.med && rng() < 0.75 ? "between" : rng() > Math.min(0.97, up) ? "fold" : rng() < 0.6 ? "shove" : "swing";
    S.hold = 2.3 + rng() * 1.7;
    if (S.out === "between") DUTY.give(S.med, betweenDuty());
  }
  function betweenDuty() {
    return { kind: "between", near: true, think(n, dt, D) {
      if (!S || S.over) return null;
      const M = S.mid, ax = pos(S.a), bx = pos(S.b), d = dist(S.a, S.b) || 1, ux = (bx.x - ax.x) / d, uz = (bx.z - ax.z) / d;
      const sd = D.sd || (D.sd = ((pos(n).x - M.x) * uz - (pos(n).z - M.z) * ux) >= 0 ? 1 : -1);
      const r = S.ph === "back" ? 0.1 : 0.75, x = M.x + uz * sd * r, z = M.z - ux * sd * r, m = Math.hypot(x - pos(n).x, z - pos(n).z);
      if (m > 1.1 && !D.in) return DUTY.go(n, x, z, 1.4, 0.5);
      if (!D.in) { D.in = 1; S.medIn = now(); }
      DUTY.pose(n, "ringhold");
      // side on to both of them, an arm out at each
      const v = m > 0.36 ? DUTY.go(n, x, z, 0.8, 0.3) : 0; DUTY.face(n, x - uz * sd * 3, z + ux * sd * 3);
      if (!v) n.target.set(pos(n).x, 0, pos(n).z);
      return v;
    } };
  }
  function letExtras() { if (!S) return; for (const n of S.extras) if (n._duty && (n._duty.kind === "behind" || (n._duty.kind === "clear" && S.out !== "swing" && S.out !== "shove"))) DUTY.drop(n, "square"); if (S.med && DUTY.of(S.med, "between")) DUTY.drop(S.med, "square"); }
  function breakSquare() { if (!S || S.over) return; S.over = true; letExtras(); for (const n of [S.a, S.b]) if (DUTY.of(n, "square")) DUTY.drop(n, "square"); S = null; }
  function squareTick() {
    const a = S.a, b = S.b, t = now() - S.at;
    if (!DUTY.of(a, "square") || !DUTY.of(b, "square") || a._lawBy || b._lawBy) { breakSquare(); return; }
    const p = pos(a), q = pos(b), M = S.mid; M.x = (p.x + q.x) / 2; M.z = (p.z + q.z) / 2;
    if (S.ph === "walk") {
      if (t > 10) { breakSquare(); return; }
      if (dist(a, b) < 1.0) { S.ph = "face"; S.at = now(); planSquare(); DUTY.say(a, SAY[S.why][0], 1.9); }
      return;
    }
    if (S.ph === "face") {
      if (!S.said && t > 1.45) { S.said = 1; if (S.out !== "fold") DUTY.say(b, SAY[S.why][1], 1.8); }
      const scr = DUTY.nearScrew(M.x, M.z);
      if (scr.d < 8.5 && t > 1 && S.out !== "between" && temper(a).guts < 0.8) { S.ph = "back"; S.at = now(); S.put = true; DUTY.say(a, SAY.later, 1.7); return; }
      if (S.out === "between") {
        if (S.medIn && now() - S.medIn > 0.5) { S.ph = "back"; S.at = now(); DUTY.say(S.med, SAY.between, 2.2); }
        else if (t > 6) S.out = "swing";
        return;
      }
      if (t < S.hold) return;
      if (S.out === "fold") {
        S.ph = "back"; S.at = now(); S.folder = b; DUTY.say(b, SAY.fold, 1.8);
        if (CBZ.prisonBeef) { CBZ.prisonBeef.spend(a, b); CBZ.prisonBeef.add(b, a, 5); }
        if (CBZ.prisonCars && carOf(a) >= 0 && carOf(b) >= 0 && carOf(a) !== carOf(b)) CBZ.prisonCars.addTension(carOf(a), carOf(b), 2);
        return;
      }
      if (S.out === "shove" && !S.pushed) {
        S.pushed = now();
        const B = CBZ.brain; if (!(B && B.act && B.act.verb && B.act.verb("shove", a, b)) && CBZ.prisonBrain && CBZ.prisonBrain.shove) CBZ.prisonBrain.shove(b, a);
        return;
      }
      if (S.pushed && now() - S.pushed < 0.75) return;
      // it is on
      S.over = true; letExtras(); S = null;
      DUTY.drop(a, "square"); DUTY.drop(b, "square");
      a._sqOk = now() + 3; a.foe = b;
      if (CBZ.prisonStartFight) CBZ.prisonStartFight(a, b);
      if (b.aiState === "flee" && DUTY.able(b)) { b.aiState = "fight"; b.foe = a; b.hitCD = 0.25; }      // he had his chance to walk
      return;
    }
    if (S.ph === "back" && t > (S.folder ? 1.5 : 2.4)) {
      const F = { x: M.x, z: M.z }, folder = S.folder, put = S.put;
      if (!folder && !put && CBZ.prisonBeef) for (const [x, y] of [[a, b], [b, a]]) { const w = CBZ.prisonBeef.of(x, y); CBZ.prisonBeef.spend(x, y); if (w > 2) CBZ.prisonBeef.add(x, y, w * 0.5); }
      if (!put) a._brokenUpT = b._brokenUpT = 20;
      S.over = true; letExtras(); S = null;
      DUTY.drop(a, "square"); DUTY.drop(b, "square");
      if (folder) { DUTY.walkHome(b, { from: F, k: 1.15 }); DUTY.say(a, SAY.folded, 1.7); if (CBZ.npcStare) CBZ.npcStare(a, 2.5, pos(b)); }
      else { DUTY.walkHome(b, { from: F, k: 1 }); DUTY.walkHome(a, { from: F, k: 0.9, wait: 0.5 }); }
    }
  }

  /* ============================================================ DURING */
  const SLOTS = 13;
  let R = null, ringCD = 0;
  const P = CBZ.player;
  const fighting = (n) => (n === P ? !P.dead : n.group && !n.dead && n.aiState === "fight" && n.foe);
  const flat = (n) => (n === P ? !!(CBZ.playerDowned && CBZ.playerDowned()) : !!(n.dead || (n.ko || 0) > 0));
  // the fight nearest you worth standing round: two of them, or one of them and you
  function findFight() {
    let best = null, bd = 48;
    for (const n of CBZ.npcs) {
      if (!inmate(n) || n.dead) continue;
      let f = null;
      if (n.aiState === "fight" && n.foe && inmate(n.foe)) f = n.foe;
      else if ((n.huntPlayer || 0) > 0 && !(n.ko > 0) && n._huntStyle !== "shove" && dist(n, P) < 2.6 && n.char && n.char.fightStance) f = P;
      if (!f || dist(n, f) > 3.2 || Math.abs(pos(n).y) > 1) continue;
      // nobody makes a ring round a blade: they get away from it
      if (n._shankOut || (n._steelT || 0) > 0 || f._shankOut || (f._steelT || 0) > 0) { if ((n._clrT || 0) < now()) { n._clrT = now() + 4; CBZ.prisonFights.clearOut(pos(n).x, pos(n).z, 6.5, (m) => m === n || m === f || !!m._plot); } continue; }
      const d = dist(n, P); if (d < bd) { bd = d; best = [n, f]; }
    }
    return best;
  }
  function openRing(a, b) {
    R = { a, b, x: (pos(a).x + pos(b).x) / 2, z: (pos(a).z + pos(b).z) / 2, t0: now(), men: [], slots: [], over: 0, scat: 0, jolt: 0, say: now() + 1.2, hum: now() + 1, look: null, pull: null, hpA: 0, downs: 0, turned: rng() * 6.283, pl: b === P, quiet: 0 };
    for (let i = 0; i < SLOTS; i++) R.slots.push(null);
  }
  function slotAt(i, out) { const a = R.turned + (i / SLOTS) * 6.283, r = (R.pl ? 3.5 : 3.0) + (i * 5 % 3) * 0.32 + R.jolt; out.a = a; out.x = R.x + Math.cos(a) * r; out.z = R.z + Math.sin(a) * r; return out; }
  const _s = { a: 0, x: 0, z: 0 };
  function ringDuty(i, role) {
    return { kind: "ring", near: true, slot: i, role, R, flip: 2 + rng() * 3, end(n, D) {
      if (D.R.slots[D.slot] === n) D.R.slots[D.slot] = null;
      const k = D.R.men.indexOf(n); if (k >= 0) D.R.men.splice(k, 1);
    }, think(n, dt, D) {
      const Q = D.R, p = pos(n);
      if (Q !== R || Q.scat || D.leave) {
        // it is over, or it was never happening
        if (D.leave == null) D.leave = D.t + (Q.scat ? rng() * 0.9 : 0.7 + rng() * 3);
        if (D.t < D.leave) return DUTY.hold(n, Q.x, Q.z);
        DUTY.pose(n, null);
        if (!D.H) { D.H = DUTY.homeOf(n, Q.x, Q.z); D.go = D.t; }
        const v = DUTY.go(n, D.H.x, D.H.z, Q.scat ? 1.3 : 0.85, 0.9);
        return v > 0 && D.t - D.go < 25 ? v : null;
      }
      slotAt(D.slot, _s);
      if (!stand(_s.x, _s.z)) { const j = freeSlot(n); if (j < 0) { D.leave = D.t; return 0; } Q.slots[D.slot] = null; D.slot = j; Q.slots[j] = n; slotAt(j, _s); }
      const d = Math.hypot(_s.x - p.x, _s.z - p.z);
      if (!D.in) {
        if (d < 0.6) D.in = true;
        else {
          DUTY.pose(n, null);
          // round the outside of it, never through the middle
          const cur = Math.atan2(p.z - Q.z, p.x - Q.x), da = wrap(_s.a - cur), r = Math.hypot(p.x - Q.x, p.z - Q.z);
          if (Math.abs(da) > 0.95 && r < 6.5) { const a = cur + Math.sign(da) * 0.75, q = 4.6; return DUTY.go(n, Q.x + Math.cos(a) * q, Q.z + Math.sin(a) * q, 1.35, 0.4); }
          return DUTY.go(n, _s.x, _s.z, d > 3 ? 1.5 : 1.05, 0.4);
        }
      }
      // the fight has moved: he moves with it, facing it
      if (d > 0.85 || (D.mv && d > 0.4)) { D.mv = true; return DUTY.sidle(n, _s.x, _s.z, d > 1.6 ? 1.2 : 0.85, 0.3, Q.x, Q.z); }
      D.mv = false;
      if ((D.flip -= dt) <= 0) { D.flip = 2.5 + rng() * 4; if (D.role !== "hold" && D.role !== "stone") D.role = rng() < 0.5 ? "pump" : rng() < 0.6 ? "point" : "stone2"; }
      DUTY.pose(n, D.role === "pump" ? "ringpump" : D.role === "point" ? "ringpoint" : D.role === "hold" ? "ringhold" : "foldarms");
      return DUTY.hold(n, Q.x, Q.z);
    } };
  }
  function freeSlot(n) {
    const p = pos(n), cur = Math.atan2(p.z - R.z, p.x - R.x); let best = -1, bs = 1e9;
    for (let i = 0; i < SLOTS; i++) {
      if (R.slots[i]) continue;
      slotAt(i, _s); const a = Math.abs(wrap(_s.a - cur));
      // not shoulder to shoulder while there is room
      const s = a + (R.slots[(i + 1) % SLOTS] ? 0.45 : 0) + (R.slots[(i + SLOTS - 1) % SLOTS] ? 0.45 : 0);
      if (s < bs && stand(_s.x, _s.z)) { bs = s; best = i; }
    }
    return best;
  }
  // one of them watches the other way
  function lookDuty() {
    return { kind: "ringlook", near: true, R, end(n, D) { if (D.R.look === n) D.R.look = null; }, think(n, dt, D) {
      const Q = D.R;
      if (Q !== R || Q.scat) { if (!D.H) { if (Q.scat && D.t - (D.w || (D.w = D.t)) < 0.8) { DUTY.pose(n, "whistle"); return DUTY.hold(n, Q.x, Q.z); } DUTY.pose(n, null); D.H = DUTY.homeOf(n, Q.x, Q.z); D.go = D.t; } const v = DUTY.go(n, D.H.x, D.H.z, 1.15, 0.9); return v > 0 && D.t - D.go < 25 ? v : null; }
      // on the side a screw would come from, a few paces out, his back to the fight
      if (D.a == null || (D.re = (D.re || 0) - dt) < 0) { const g = DUTY.nearScrew(Q.x, Q.z); D.re = 3; const a = g.g ? Math.atan2(g.g.group.position.z - Q.z, g.g.group.position.x - Q.x) : (D.a || 0); if (D.a == null || Math.abs(wrap(a - D.a)) > 0.9) D.a = a; }
      let x = 0, z = 0, ok = false;
      for (const o of [0, 0.4, -0.4, 0.9, -0.9]) { x = Q.x + Math.cos(D.a + o) * 6.2; z = Q.z + Math.sin(D.a + o) * 6.2; if (stand(x, z)) { ok = true; break; } }
      const d = ok ? Math.hypot(x - pos(n).x, z - pos(n).z) : 0;
      if (d > (D.in ? 1.5 : 0.5)) { D.in = false; DUTY.pose(n, null); return DUTY.go(n, x, z, d > 3 ? 1.4 : 1, 0.4); }
      D.in = true;
      const w = D.a + 0.75 * Math.sin(D.t * 0.9);                       // his head goes round the yard, and once in a while back over his shoulder
      const back = (D.t % 5.2) > 4.5;
      DUTY.hold(n, pos(n).x + Math.cos(w) * 4, pos(n).z + Math.sin(w) * 4);
      if (back && CBZ.npcStare) CBZ.npcStare(n, 0.5, { x: Q.x, y: 1.4, z: Q.z });
      return 0;
    } };
  }
  function recruit() {
    const cap = Math.round(CBZ.qScale ? CBZ.qScale(5, 9) : 8), ca = carOf(R.a), cb = carOf(R.b), c = [];
    for (const n of CBZ.npcs) {
      if (n === R.a || n === R.b || !inmate(n) || n.role === "merchant" || n.role === "dealer" || !DUTY.free(n) || (n._ringNo || 0) > R.t0) continue;
      const p = pos(n), d = Math.hypot(p.x - R.x, p.z - R.z); if (d > 19 || Math.abs(p.y) > 1 || (n._propSeat && d > 9)) continue;
      const mine = carOf(n) === ca || carOf(n) === cb;
      const w = nerve(n) * 0.8 + (mine ? 0.35 : 0) + temper(n).init * 0.4 - d * 0.012 - (n.isLeader ? 0.25 : 0) - (n._hurts ? 0.3 : 0);
      if (w < 0.34) { n._ringNo = now(); if (d < 5) DUTY.give(n, clearDuty(R.x, R.z, 9 + rng() * 3)); continue; }
      c.push({ n, w: w + rng() * 0.3 - d * 0.03, d, mine });
    }
    c.sort((x, y) => y.w - x.w);
    if (!R.look && R.men.length >= 2 && !R.pl && c.length) { let k = c.findIndex((x) => x.n.crewRole === "lookout"); if (k < 0) k = c.length - 1; const L = c.splice(k, 1)[0].n; R.look = L; DUTY.give(L, lookDuty()); }
    for (let i = 0; i < Math.min(2, c.length) && R.men.length < cap; i++) {
      const n = c[i].n, s = freeSlot(n); if (s < 0) break;
      const role = c[i].mine && rng() < 0.55 ? "hold" : n.isLeader ? "stone" : rng() < 0.55 ? "pump" : "point";
      if (DUTY.give(n, ringDuty(s, role))) { R.slots[s] = n; R.men.push(n); }
    }
  }
  // two fingers: up, over, and down again. The bank has no such thing, so it is blown here
  function whistle(x, z) {
    const C = CBZ.getAudioCtx && CBZ.getAudioCtx(), out = C && CBZ.audioSfxBus && CBZ.audioSfxBus(x, z); if (!out) return;
    const d = Math.hypot(x - P.pos.x, z - P.pos.z), t = C.currentTime + 0.02, o = C.createOscillator(), g = C.createGain(), v = 0.16 / (1 + (d / 14) * (d / 14));
    if (v < 0.004) return;
    o.type = "sine"; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(2850, t + 0.14); o.frequency.setValueAtTime(2850, t + 0.24); o.frequency.exponentialRampToValueAtTime(1900, t + 0.50);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.04); g.gain.setValueAtTime(v, t + 0.36); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.54);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
  }
  function scatter(who) {
    if (R.scat) return; R.scat = now();
    if (who) DUTY.say(who, SAY.walk, 1.8);
    if (who && who === R.look) whistle(pos(who).x, pos(who).z);
    // the two in the middle hear it as well as anybody; some of them would rather finish
    if (!R.pl && !R.pull) {
      const cool = (n) => fighting(n) && !(V().tieOf && V().tieOf(n)) && !n._gnpOn && rng() < 0.75 - temper(n).guts * 0.5;
      if (!flat(R.a) && !flat(R.b) && (cool(R.a) || cool(R.b))) part(R.a, R.b, true);
    }
  }
  // both of them off it, each his own way
  function part(a, b, quick) {
    const F = { x: R ? R.x : pos(a).x, z: R ? R.z : pos(a).z };
    for (const n of [a, b]) {
      if (n === P || !n.group || n.dead || (n.ko || 0) > 0) continue;
      if (V().cancelStrike) V().cancelStrike(n); if (n._gnpOn && V().dismount) V().dismount(n); if (V().tieOf && V().tieOf(n)) V().breakTie(n, false);
      n.foe = null; n._brokenUpT = 25; if (n.char) n.char.fightStance = false; if (n.aiState === "fight") n.aiState = "wander";
      DUTY.walkHome(n, { from: F, k: quick ? 1.3 : 0.9, wait: quick ? 0.2 + rng() * 0.4 : 1.2 + rng(), pose: quick ? null : "standoff" });
    }
  }

  /* HIS FRIEND GETS BOTH ARMS ROUND HIM. He walks backward with him; the man
     goes, facing the other way, with plenty still to say. */
  function startPull(f, n, foe) {
    if (V().cancelStrike) V().cancelStrike(n); if (n._gnpOn && V().dismount) V().dismount(n);
    n.foe = null; n._brokenUpT = 30; if (n.char) n.char.fightStance = false;
    const Q = R, L = R.pull = { f, n, foe, on: false, t: now(), end: 0 };
    DUTY.give(f, { kind: "puller", near: true, end() { L.end = L.end || now(); }, think(m, dt, D) {
      if (!DUTY.able(n) || !foe.group || L.end || D.t > 12) return null;
      const p = pos(n), q = pos(foe), d = Math.hypot(p.x - q.x, p.z - q.z) || 1, ux = (p.x - q.x) / d, uz = (p.z - q.z) / d;
      const bx = p.x + ux * 0.60, bz = p.z + uz * 0.60, g = Math.hypot(bx - pos(m).x, bz - pos(m).z);
      if (!L.on) { if (g > 0.5 && D.t < 4) return DUTY.go(m, bx, bz, 1.7, 0.36); L.on = true; D.at = D.t; DUTY.say(m, SAY.off, 2); }
      DUTY.pose(m, "pulloff");
      const s = D.t - D.at; if (s > 3.6 || d > 5.2) { L.end = now(); return null; }
      // a heave, a stop, a heave: the other man's weight is against him
      const k = 0.42 + 0.22 * Math.sin(s * 5.3), x = pos(m).x + ux * 1.4, z = pos(m).z + uz * 1.4;
      if (!stand(x, z)) { L.end = now(); return null; }
      return DUTY.sidle(m, x, z, k, 0.2, p.x, p.z);
    } });
    DUTY.give(n, { kind: "pulled", near: true, think(m, dt, D) {
      const q = pos(foe), F2 = pos(f);
      if (L.end || !DUTY.of(f, "puller")) { DUTY.pose(m, null); return null; }
      if (!L.on) { DUTY.pose(m, "standoff"); return DUTY.hold(m, q.x, q.z); }
      DUTY.pose(m, "strain");
      const p = pos(m), d = Math.hypot(q.x - p.x, q.z - p.z) || 1, x = F2.x + (q.x - p.x) / d * 0.56, z = F2.z + (q.z - p.z) / d * 0.56;
      // carried along by it: his feet only just keep up
      if (Math.hypot(x - p.x, z - p.z) > 0.1) { p.x += (x - p.x) * Math.min(1, dt * 7); p.z += (z - p.z) * Math.min(1, dt * 7); }
      DUTY.face(m, q.x, q.z); m.target.set(p.x, 0, p.z); return 0;
    } });
    if (foe !== P && DUTY.able(foe)) {
      if (V().cancelStrike) V().cancelStrike(foe); foe.foe = null; foe._brokenUpT = 30; if (foe.char) foe.char.fightStance = false; if (foe.aiState === "fight") foe.aiState = "wander";
      DUTY.give(foe, { kind: "leftit", near: true, think(m, dt, D) { if (L.end) return null; DUTY.pose(m, D.t < 1.6 ? "standoff" : (m.hp || 100) < 65 ? "handsknees" : null); return DUTY.hold(m, pos(n).x, pos(n).z); } });
    }
    void Q;
  }
  function tryPull() {
    if (R.pull || R.pl || now() - R.t0 < 5) return;
    for (const m of R.men) {
      const D = m._duty; if (!D || !D.in || D.role !== "hold") continue;
      for (const [n, f] of [[R.a, R.b], [R.b, R.a]]) {
        if (n === P || carOf(m) !== carOf(n) || carOf(m) === carOf(f) || !DUTY.able(n) || !DUTY.able(f) || n.aiState !== "fight" || (V().tieOf && V().tieOf(n)) || f._gnpOn || n._lawBy || f._lawBy) continue;
        const low = (n.hp || 100) / (n.maxHp || 100);
        // his man is losing badly, or winning by so much it is about to be a body
        const want = low < 0.55 ? 0.05 : (f.hp || 100) / (f.maxHp || 100) < 0.4 ? 0.035 : 0.004;
        if (rng() < want) { startPull(m, n, f); return; }
      }
    }
  }

  /* ============================================================ AFTER */
  function closeRing() {
    const Q = R; Q.over = now(); R = null; ringCD = 4;
    if (Q.pl || Q.pull) return;
    const down = flat(Q.a) ? Q.a : flat(Q.b) ? Q.b : null, up = down === Q.a ? Q.b : down === Q.b ? Q.a : null; if (!down) return;
    const long = now() - Q.t0;
    if (up && !flat(up) && DUTY.free(up)) {
      const say = down.dead ? null : SAY.won, F = pos(down);
      DUTY.give(up, { kind: "won", near: true, think(m, dt, D) {
        if (D.t < 1.4) { DUTY.pose(m, "standoff"); if (!D.s && D.t > 0.4) { D.s = 1; if (say && rng() < 0.6) DUTY.say(m, say, 1.8); } return DUTY.hold(m, F.x, F.z); }
        if (D.t < 1.4 + Math.min(3, long * 0.14)) { DUTY.pose(m, "handsknees"); return DUTY.hold(m); }
        DUTY.pose(m, null);
        if (!D.H) D.H = DUTY.homeOf(m, F.x, F.z);
        const v = DUTY.go(m, D.H.x, D.H.z, down.dead ? 1.35 : 0.9, 0.9); return v > 0 && D.t < 40 ? v : null;
      } });
    }
    // somebody of his comes to him, till the badge is close enough to matter
    if (!down.dead && !Q.scat) {
      const c = carOf(down); let best = null, bd = 16;
      for (const n of CBZ.npcs) if (n !== down && n !== up && inmate(n) && carOf(n) === c && c >= 0 && DUTY.able(n) && (DUTY.free(n) || DUTY.of(n, "ring")) && dist(n, down) < bd) { bd = dist(n, down); best = n; }
      if (best) sitWith(best, down);
    }
  }
  function sitWith(n, down) {
    if (down._withHim) return; down._withHim = n;
    DUTY.give(n, { kind: "sitwith", near: true, end(m) { down._withHim = null; }, think(m, dt, D) {
      const M = CBZ.moves, q = pos(down), p = pos(m), scr = DUTY.nearScrew(q.x, q.z);
      const done = !flat(down) || down._borne || down.dead || scr.d < 4.2 || D.t > 24;
      if (done) {
        if (M.posture(m) === "kneel") { DUTY.pose(m, null); M.stand(m); }
        if (!D.x) { D.x = D.t; const l = Math.hypot(p.x - q.x, p.z - q.z) || 1; D.gx = p.x + (p.x - q.x) / l * 3; D.gz = p.z + (p.z - q.z) / l * 3; }
        if (D.t - D.x < 0.9) return DUTY.hold(m);
        return D.t - D.x < 4 && scr.d < 6 ? DUTY.sidle(m, D.gx, D.gz, 0.8, 0.3, q.x, q.z) || null : null;
      }
      if (!D.at) {
        if (!D.sp) { const a = Math.atan2(p.z - q.z, p.x - q.x), g = down.group.rotation.y, side = Math.cos(a + g) > 0 ? 1 : -1; D.sp = { x: q.x + Math.cos(-g) * side * 0.85, z: q.z + Math.sin(-g) * side * 0.85 }; if (!stand(D.sp.x, D.sp.z)) D.sp = { x: q.x + Math.cos(a) * 0.9, z: q.z + Math.sin(a) * 0.9 }; }
        const v = DUTY.go(m, D.sp.x, D.sp.z, 1.5, 0.4); if (v > 0 && D.t < 10) return v;
        D.at = D.t; M.kneel(m, { face: Math.atan2(q.x - p.x, q.z - p.z) });
      }
      m.target.set(p.x, 0, p.z);
      if (D.t - D.at > 0.8) { DUTY.pose(m, "tend"); if (!D.said || D.t - D.said > 5) { D.said = D.t; DUTY.say(m, SAY.help, 1.8); } }
      return 0;
    } });
  }

  function ringTick(dt) {
    const Q = R, a = Q.a, b = Q.b;
    if (!a.group || a.escaped || (b !== P && (!b.group || b.escaped))) { R = null; ringCD = 3; return; }
    const p = pos(a), q = pos(b), k = 1 - Math.exp(-dt * 2.2), gx = (p.x + q.x) / 2, gz = (p.z + q.z) / 2;
    const sp = Math.hypot(gx - Q.x, gz - Q.z); Q.x += (gx - Q.x) * k; Q.z += (gz - Q.z) * k;
    Q.jolt += ((flat(a) || flat(b) ? 0.45 : 0) - Q.jolt) * Math.min(1, dt * (flat(a) || flat(b) ? 9 : 1.5));
    const live = b === P ? (a.huntPlayer || 0) > 0 && !flat(a) && !flat(b) && dist(a, b) < 5 : (fighting(a) && a.foe === b) || (fighting(b) && b.foe === a);
    // (whoever is on you now is the fight: they take turns)
    if (b === P && !live) { const f = findFight(); if (f && f[1] === P) { Q.a = f[0]; Q.quiet = 0; return; } }
    if (Q.pull) { if (Q.pull.end) { const L = Q.pull, F = { x: Q.x, z: Q.z }; R = null; ringCD = 5; for (const n of [L.n, L.f, L.foe]) if (n !== P && DUTY.able(n)) DUTY.walkHome(n, { from: F, k: 0.9, wait: rng() * 0.6 }); } return; }
    Q.quiet = live ? 0 : Q.quiet + dt;
    if (Q.quiet > 0.7 || sp > 3.5) { closeRing(); return; }
    if (Q.scat) { if (now() - Q.scat > 6) { R = null; ringCD = 6; } return; }
    // a man goes down
    const dn = (flat(a) ? 1 : 0) + (flat(b) ? 1 : 0);
    if (dn > Q.downs && Q.men.length) { DUTY.say(pick(Q.men), SAY.ohh, 1.3); Q.say = now() + 1.8; if (CBZ.crowdVoiceAt) CBZ.crowdVoiceAt(Q.x, Q.z, { cheer: 0.75, size: Q.men.length * 3 + 4, volume: 0.65, force: true }); }
    Q.downs = dn;
    if (now() > Q.say && Q.men.length > 1) { const m = pick(Q.men); if (m._duty && m._duty.in) DUTY.say(m, SAY.ring, 1.4); Q.say = now() + 1.5 + rng() * 2.4; }
    if (now() > Q.hum && Q.men.length > 2) { Q.hum = now() + 2 + rng() * 1.6; if (CBZ.crowdVoiceAt) CBZ.crowdVoiceAt(Q.x, Q.z, { cheer: 0.32 + 0.05 * Q.men.length, size: Q.men.length * 3, volume: 0.45 }); }
  }
  // is a badge on his way to it
  let lastD = 1e9;
  function watchScrew() {
    const g = DUTY.nearScrew(R.x, R.z), closing = g.d < lastD - 0.25; lastD = g.d;
    if (R.pl && R.a && !R.men.length) return;
    if (g.d < 7.5 || (g.d < 15.5 && closing && R.look && R.look._duty && R.look._duty.in)) scatter(R.look || (R.men.length ? pick(R.men) : null));
  }

  let acc = 0;
  CBZ.onUpdate(21.3, function (dt) {
    if (!DUTY.on() || !CBZ.game || CBZ.game.state !== "playing" || !CBZ.npcs || !CBZ.player) return;
    if (riot()) { if (S) breakSquare(); if (R) { for (const n of R.men.slice()) if (DUTY.of(n, "ring")) DUTY.drop(n, "riot"); R = null; } return; }
    if (S) squareTick();
    if (R) ringTick(dt);
    if ((acc += dt) < 0.33) return; acc = 0;
    if (!R) { if ((ringCD -= 0.33) > 0) return; const f = findFight(); if (f) { openRing(f[0], f[1]); lastD = 1e9; } return; }
    if (R.scat || R.pull) return;
    watchScrew(); if (!R || R.scat) return;
    if (now() > (R.next || R.t0 + 0.5)) { R.next = now() + 0.45 + rng() * 0.9; recruit(); }
    tryPull();
  });
  DUTY.onReset(function () { S = null; R = null; ringCD = 0; for (const n of CBZ.npcs || []) if (n) { n._sqOk = 0; n._ringNo = 0; n._withHim = null; } });

  CBZ.prisonFights = {
    square, sitWith,
    // the men who can read it get out of the way of something at (x, z). skip(n): the ones who are part of it
    clearOut(x, z, r, skip) {
      let k = 0;
      for (const n of CBZ.npcs || []) if (inmate(n) && DUTY.free(n) && Math.hypot(pos(n).x - x, pos(n).z - z) < r && !(skip && skip(n))) { DUTY.give(n, clearDuty(x, z, r + 2 + rng() * 2)); k++; }
      return k;
    },
    ring() { return R; },
    reset() { if (S) breakSquare(); R = null; },
    state() { const nm = (n) => (n === P ? "you" : n && n.data && n.data.name); return { square: S ? { a: nm(S.a), b: nm(S.b), ph: S.ph, why: S.why, out: S.out, extras: S.extras.length, med: nm(S.med) } : null, ring: R ? { a: nm(R.a), b: nm(R.b), men: R.men.length, look: nm(R.look), scat: !!R.scat, pull: R.pull ? [nm(R.pull.f), nm(R.pull.n)] : null, t: +(now() - R.t0).toFixed(1) } : null }; },
  };
})();

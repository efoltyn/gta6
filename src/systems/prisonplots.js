/* ============================================================
   systems/prisonplots.js — TROUBLE THAT TAKES DAYS.

   ai.js books why two men do not like each other (a tab that is overdue, a
   man who talks to the screws, a beating that was never answered) and until
   now the only thing that could come of it was that one of them met the other
   and swung. The bad ones do not go like that. One at a time, this walks a
   real grievance through the yard, in the open, each step a thing you can see:

     THE WARNING    the collector (or the man himself) walks up to him and says
                    it once. Some of them pay on the spot and that is the end.
     THE SIT-DOWN   the wronged man goes to whoever runs his car and they sit
                    at a table with somebody standing at the end of it. If the
                    two cars can still talk, it is the two heads who sit, a man
                    behind each. They settle it, or one of them gets up first.
     THE HIT        a blade changes hands in passing. A lookout takes a corner.
                    Two men start shouting on the far side of the yard and the
                    nearest screw goes to see. The men round him drift off, all
                    at once, for no reason. Then somebody walks up behind him.
                    A screw comes too close and it is off till later. If the man
                    is one of their own it is fists, not steel.
     THE ANSWER     his people remember who it was. That is the next one.

   It can be you. Same steps, same tells: the warning, the space opening round
   you, the man coming with one hand behind his leg. Turn round and look at him
   early enough and he may keep walking.

     CBZ.prisonPlots.state()     for a probe
     CBZ.prisonPlots.start(o)    { owner, tgt, why } put one in motion
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now, P = () => CBZ.player, PC = () => CBZ.prisonCars;
  const isP = (n) => n === CBZ.player;
  const pos = (n) => (isP(n) ? CBZ.player.pos : n.group.position);
  const carOf = (n) => (isP(n) ? (PC() ? PC().playerCar() : -1) : PC() ? PC().carOf(n) : -1);
  const dist = (a, b) => { const p = pos(a), q = pos(b); return Math.hypot(p.x - q.x, p.z - q.z); };
  const nerve = (n) => ((n.personality && n.personality.nerve) || 0.5);
  const stand = (x, z) => !CBZ.prisonNav || CBZ.prisonNav.standable(x, z);
  const yard = (p) => Math.abs(p.y || 0) < 1 && p.z > 4 && p.z < 60 && Math.abs(p.x) < 33;
  const blk = () => (CBZ.prisonSchedule && CBZ.prisonSchedule.id ? CBZ.prisonSchedule.id() : "yard");
  const open = () => { const b = blk(); return (b === "yard" || b === "work" || b === "") && !(CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active()) && !(CBZ.prisonRiot && CBZ.prisonRiot.on()); };
  const inmate = (n) => !!(n && n.group && !n._crowd && n.kind !== "guard" && n.kind !== "warden" && n.gang != null && n.role !== "merchant" && n.role !== "dealer");
  const steelOn = (n) => { const it = n && n.loadout && n.loadout.items; return !!(it && (it.indexOf("Shiv") >= 0 || it.indexOf("Shank") >= 0)); };
  const here = (n) => inmate(n) && DUTY.able(n) && yard(pos(n));

  const SAY = {
    warn: { debt: ["You're late. Everybody knows it.", "He sent me. That's how late you are."], rat: ["People are talking about you.", "Somebody told. We're asking who."], blood: ["We ain't forgot.", "You know what this is."], word: ["You owe him an apology. Out loud.", "Fix it with him. Today."] },
    pay: ["Here. That's all of it.", "Take it. We're square."],
    stall: ["Tomorrow. I got you.", "I'm working on it.", "I ain't scared of you."],
    till: ["Till tomorrow.", "That was the nice one.", "Last time it's just talking."],
    ask: { debt: ["He ain't paying.", "Two times I sent for it."], rat: ["He's been in the office twice.", "It's him. I'd put my name on it."], blood: ["You saw what they did.", "I ain't letting that sit."], word: ["He said it in front of everybody.", "He won't take it back."] },
    think: ["You sure?", "Who else knows?", "And if you're wrong?"],
    go: ["Handle it.", "Alright. Not in front of the tower.", "Tomorrow. Quiet."],
    no: ["No. Leave it.", "Not over this."],
    table1: ["Your boy has a problem.", "This is about your man."], table2: ["What's it cost me?", "He's ours. Say what you want."],
    settled: ["It's done, then.", "Alright. I'll talk to him."], walked: ["Then we got nothing to talk about.", "You said it, not me."],
    loud: ["Say it again!", "You're a liar!", "Everybody heard you!", "Get out my face!"],
    off: ["Not now.", "Later."], behind: ["Behind you.", "Watch your back."], gone: ["Walk.", "Go, go."],
  };

  let X = null, cd = 70, feud = [], clock = 0, tk = 0;
  const give = (n, D) => { D.X = X; X.cast.push(n); return DUTY.give(n, D); };
  const mine = (n, k) => { const D = DUTY.of(n, k); return D && D.X === X ? D : null; };
  function letGo(why) { if (!X) return; const c = X.cast.slice(); X.cast.length = 0; for (const n of c) { if (n._duty && n._duty.X === X) DUTY.drop(n, why || "over"); n._plot = null; } }
  function to(st, wait) { letGo("next"); X.st = st; X.at = now(); X.due = now() + (wait || 0); X.on = false; X.S = null; }
  function over(c) { letGo("over"); X = null; cd = c == null ? 90 + rng() * 130 : c; }
  // it did not come off (somebody was cuffed, knocked out, called away): again in a bit, and not for ever
  function again(secs) { X.fails++; if (X.fails > 4) over(); else to(X.st, secs || 25 + rng() * 25); }

  // the men of a car for a job, best first
  function men(car, score, skip) {
    const L = [];
    for (const n of CBZ.npcs) if (n !== X.tgt && !(skip && skip(n)) && here(n) && DUTY.free(n) && carOf(n) === car) L.push({ n, s: score(n) });
    L.sort((a, b) => b.s - a.s); return L.map((x) => x.n);
  }
  const boss = (car) => { for (const n of CBZ.npcs) if (n.isLeader && inmate(n) && !n.dead && carOf(n) === car) return n; return null; };

  /* ---------------------------------------------------------- where it starts */
  function pickCause() {
    for (let i = 0; i < feud.length; i++) if (feud[i].after < now()) { const f = feud.splice(i, 1)[0]; if (f.tgt && !f.tgt.dead && !f.tgt.escaped && f.owner && !f.owner.dead) return f; i--; }
    const C = CBZ.prisonContract, B = CBZ.prisonBeef, c = [];
    for (const n of CBZ.npcs) {
      if (!here(n) || carOf(n) < 0) continue;
      const tab = C && C.ripeTab ? C.ripeTab(n) : null;
      if (tab && here(tab.who)) c.push({ owner: n, tgt: tab.who, why: "debt", w: 1 + tab.amt * 0.04 });
      if (B) for (const b of B.list(n)) {
        if (b.w < 11 || !b.who || !b.who.group || !here(b.who)) continue;
        c.push({ owner: n, tgt: b.who, why: CBZ.prisonTell && CBZ.prisonTell.on(b.who, n) ? "rat" : "word", w: 0.4 + b.w * 0.05 });
      }
      if (n.isLeader) { const y = youNow(n); if (y) c.push({ owner: n, tgt: P(), why: y.why, w: y.w }); }
    }
    let s = 0; for (const x of c) s += x.w; if (!s) return null;
    let r = rng() * s; for (const x of c) if ((r -= x.w) <= 0) return x;
    return null;
  }
  // have you given this man's car a reason
  function youNow(L) {
    const g = CBZ.game, p = P(), car = carOf(L); if (!p || p.dead || g.role === "cop" || car === carOf(p) || !playerOut()) return null;
    if (CBZ.gangProtection && CBZ.gangProtection(car) > 0) return null;
    const st = CBZ.gangStanding ? CBZ.gangStanding(car) : 0, debt = CBZ.gangDebt ? CBZ.gangDebt(car) : 0, gr = L.playerGrudge || 0;
    if (debt >= 45) return { why: "debt", w: 0.6 + debt * 0.01 };
    if (gr >= 8 || st <= -45) return { why: "blood", w: 0.6 + gr * 0.05 };
    return null;
  }
  function playerOut() {
    const p = P(); return !!p && !p.dead && yard(p.pos) && !(p.captureState && p.captureState !== "normal") && !p._propLie && !p.driving && !(CBZ.playerDowned && CBZ.playerDowned()) && !(CBZ.playerArmed && CBZ.playerArmed());
  }
  const there = (t) => (isP(t) ? playerOut() : here(t));
  function start(o) {
    if (!o || !o.tgt || !o.owner) return false;
    if (X) over(0);
    X = { owner: o.owner, tgt: o.tgt, why: o.why || "word", car: carOf(o.owner), st: "warn", at: now(), due: now() + (o.now ? 0 : 5 + rng() * 25), on: false, fails: 0, cast: [], S: null, tries: 0, n: 0 };
    if (X.why === "blood") { X.st = "sit"; }              // nobody warns a man about that
    X.tcar = carOf(X.tgt); X.own = X.tcar === X.car && X.tcar >= 0;
    return true;
  }

  /* ---------------------------------------------------------------- talking */
  // stood in front of him (or sat across from him): eyes on him, hands down, his turn or not
  function faceTo(n, o, pose) { const q = pos(o); DUTY.pose(n, pose || null); return DUTY.hold(n, q.x, q.z); }
  function listen(who, from, pose) { return give(who, { kind: "listen", near: true, think(n, dt, D) { if (D.X !== X || !from.group || D.t > 14) return null; const d = dist(n, from); if (d > 6) return DUTY.hold(n); DUTY.pose(n, d < 2.2 ? pose : null); return DUTY.hold(n, pos(from).x, pos(from).z); } }); }
  const nods = new Map();                               // n -> { t, up }: the head, last thing each frame
  const nod = (n, no) => { if (n && n.char) nods.set(n, { t: now(), no: !!no }); };
  const talk = (n, lines, secs) => { DUTY.say(n, lines, secs || 2); nod(n); };

  const BEAT = {
    /* ------------------------------------------------------------ the warning */
    warn() {
      const T = X.tgt; if (!there(T)) return;
      if (!X.on) {
        let M = null;
        if (!isP(T) && here(X.owner) && DUTY.free(X.owner) && rng() < 0.4) M = X.owner;
        M = M || men(X.car, (n) => (n.crewRole === "collector" ? 2 : n.crewRole === "enforcer" ? 1.4 : 0) + nerve(n) - dist(n, T) * 0.02, (n) => n.isLeader)[0]; if (!M) { again(12); return; }
        X.on = true; X.M = M; X.S = { t: 0 }; const S = X.S;
        give(M, { kind: "warn", near: true, think(n, dt, D) {
          if (D.X !== X || !there(T) || D.t > 40) return null;
          const p = pos(T), d = dist(n, T);
          if (!S.met) { if (d > 1.3) return DUTY.go(n, p.x, p.z, d > 6 ? 1.15 : 0.85, 1.2); S.met = now(); talk(n, SAY.warn[X.why] || SAY.warn.word, 2.4); if (!isP(T)) S.held = listen(T, n, "foldarms"); }
          if (d > 3.5) return null;                       // he walked off in the middle of it
          DUTY.pose(n, S.pay ? "deal" : now() - S.met < 2.5 ? "standoff" : null);
          return DUTY.hold(n, p.x, p.z);
        } });
        return;
      }
      const S = X.S, M = X.M, D = mine(M, "warn");
      if (!S.met) { if (!D) again(); return; }
      const t = now() - S.met;
      if (!S.ans && t > 2.6 && !isP(T)) {
        S.ans = 1;
        if (X.why === "debt" && rng() < 0.30 + (1 - nerve(T)) * 0.35) { S.pay = 1; talk(T, SAY.pay, 2); DUTY.pose(T, "deal"); if (mine(T, "listen")) T._duty.think = (n) => (D && D.X === X && now() - S.met < 5.4 ? faceTo(n, M, "deal") : null); }
        else talk(T, SAY.stall, 2);
      }
      if (S.pay && t > 5.2) {                              // it changes hands and it is over
        const L = X.owner._tabs; if (L) for (let i = L.length - 1; i >= 0; i--) if (L[i].who === T) L.splice(i, 1);
        if (CBZ.prisonBeef) CBZ.prisonBeef.spend(X.owner, T);
        const m = M, o = T; over(); DUTY.walkHome(m, { from: pos(o), k: 0.95 }); return;
      }
      if (!S.last && t > (isP(T) ? 3 : 4.8) && !S.pay) { S.last = 1; talk(M, SAY.till, 2); }
      if (t > (isP(T) ? 4.6 : 6.6) || (!D && !S.pay)) {
        if (X.tcar >= 0 && X.car >= 0 && !X.own) PC().addTension(X.car, X.tcar, 2);
        const m = M, F = { x: pos(T).x, z: pos(T).z }; to("sit", 70 + rng() * 90); if (DUTY.free(m)) DUTY.walkHome(m, { from: F, k: 0.9 });
      }
    },

    /* ----------------------------------------------------------- the sit-down */
    sit() {
      const L = boss(X.car);
      if (!L || L === X.tgt) { to("set", 60 + rng() * 80); return; }      // nobody to ask
      if (!X.on) {
        if (!here(L) || !DUTY.free(L)) { if (now() - X.due > 90) to("set", 40); return; }
        const O = L === X.owner || !here(X.owner) || !DUTY.free(X.owner) ? men(X.car, (n) => (n.crewRole ? 1 : 0) + nerve(n) - dist(n, L) * 0.03, (n) => n === L)[0] : X.owner; if (!O) { again(15); return; }
        if (!table(L, O, "ask", 0)) { again(15); return; }
        X.on = true; return;
      }
      const r = tableTick(); if (r === "gone") { again(20); return; } if (r !== "done") return;
      // what he decided. A set that is on terms with the other one sends for its head first
      const H = X.own || isP(X.tgt) || X.tcar < 0 ? null : boss(X.tcar), ten = X.tcar >= 0 && !X.own ? PC().tension(X.car, X.tcar) : 0;
      if (X.S.no) { if (CBZ.prisonBeef) { CBZ.prisonBeef.spend(X.owner, X.tgt); if (inmate(X.owner) && !X.owner.dead) CBZ.prisonBeef.add(X.owner, X.tgt, 4); } over(); return; }
      if (H && ten < 46 && X.why !== "blood" && rng() < 0.7) to("table", 40 + rng() * 60); else to("set", 50 + rng() * 80);
    },
    // the two heads, in the open, a man behind each
    table() {
      const a = boss(X.car), b = boss(X.tcar);
      if (!a || !b || a.dead || b.dead) { to("set", 40); return; }
      if (!X.on) {
        if (!here(a) || !here(b) || !DUTY.free(a) || !DUTY.free(b)) { if (now() - X.due > 80) to("set", 30); return; }
        if (!table(a, b, "table", 1)) { again(15); return; }
        X.on = true; return;
      }
      const r = tableTick(); if (r === "gone") { again(20); return; } if (r !== "done") return;
      if (X.S.no) { PC().addTension(X.car, X.tcar, 6); to("set", 50 + rng() * 60); return; }
      PC().addTension(X.car, X.tcar, -10);
      if (X.owner._tabs) for (let i = X.owner._tabs.length - 1; i >= 0; i--) if (X.owner._tabs[i].who === X.tgt) X.owner._tabs.splice(i, 1);
      if (CBZ.prisonBeef) CBZ.prisonBeef.spend(X.owner, X.tgt);
      // his own people see to him, with their hands, and that is the price of it
      if (rng() < 0.45) { X.car = X.tcar; X.own = true; X.owner = b; to("set", 50 + rng() * 60); } else over();
    },
    set: hit,
  };

  /* A TABLE TO DO IT AT: two stools with a table between them, near whoever is
     running it. No free pair and they do it standing, a pace apart. */
  function pairNear(p, car) {
    const S = CBZ.prisonRestSeats && CBZ.prisonRestSeats.yard; if (!S) return null; let best = null, bd = 30;
    for (let i = 0; i < S.length; i++) for (let j = 0; j < S.length; j++) {
      const a = S[i], b = S[j]; if (i === j || a.occupant || b.occupant) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < 0.8 || d > 2.1 || a.face == null || b.face == null) continue;
      if ((Math.sin(a.face) * dx + Math.cos(a.face) * dz) / d < 0.85 || (Math.sin(b.face) * -dx + Math.cos(b.face) * -dz) / d < 0.85) continue;
      if (car != null && PC().seatOwner && PC().seatOwner(a) >= 0 && PC().seatOwner(a) !== car) continue;
      const q = Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z); if (q < bd) { bd = q; best = [a, b]; }
    }
    return best;
  }
  function table(a, b, script, cross) {
    const p = pos(a), q = pos(b), seats = pairNear(cross ? { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 } : p, cross ? null : carOf(a));
    let M = null;
    if (!seats) {
      const cx = cross ? (p.x + q.x) / 2 : p.x + 0.9, cz = cross ? (p.z + q.z) / 2 : p.z;
      for (let i = 0; i < 12 && !M; i++) { const r = i * 0.5, u = i * 2.4, x = cx + Math.cos(u) * r, z = cz + Math.sin(u) * r; if (stand(x, z) && stand(x + 0.6, z) && stand(x - 0.6, z)) M = { x, z }; }
      if (!M) return false;
    } else M = { x: (seats[0].x + seats[1].x) / 2, z: (seats[0].z + seats[1].z) / 2 };
    const S = X.S = { a, b, seats, M, script, step: 0, t0: 0, no: false, began: now(), stand: [] };
    for (const [n, o, i] of [[a, b, 0], [b, a, 1]]) if (!give(n, sitDuty(n, o, i))) return false;
    // whoever stands over it: one at the end of the table, or one behind each man
    const s1 = men(carOf(a), (n) => (n.crewRole === "enforcer" ? 1 : 0) + nerve(n) - dist(n, a) * 0.03, (n) => n === a || n === b)[0];
    if (s1) { S.stand.push(s1); give(s1, guardDuty(cross ? a : null, 0)); }
    if (cross) { const s2 = men(carOf(b), (n) => (n.crewRole === "enforcer" ? 1 : 0) + nerve(n) - dist(n, b) * 0.03, (n) => n === a || n === b)[0]; if (s2) { S.stand.push(s2); give(s2, guardDuty(b, 1)); } }
    return true;
  }
  function sitDuty(who, o, i) {
    return { kind: "sitdown", near: true, end(n) { if (n._propSeat && CBZ.rest) { try { CBZ.rest.up(n); } catch (e) {} } }, think(n, dt, D) {
      const S = X && D.X === X ? X.S : null; if (!S || D.t > 75 || (S.end && now() > S.end + (S.first === n ? 0 : 1.1))) return null;
      if (S.seats) {
        const s = S.seats[i];
        if (n._propSeat) { D.sat = true; D.in = D.t; return DUTY.hold(n); }
        if (D.sat || s.occupant && s.occupant !== n) return null;                  // up again, or somebody has it
        const e = CBZ.rest.approach(s);
        if (D.wait > D.t) return DUTY.hold(n, S.M.x, S.M.z);
        const v = DUTY.go(n, e.x, e.z, 1, 0.55); if (v > 0) return v;
        D.tries = (D.tries || 0) + 1; D.wait = D.t + 0.7;
        if (!CBZ.rest.sit(n, s) && D.tries > 5) { S.seats = null; }
        return 0;
      }
      const v = DUTY.go(n, S.M.x + (i ? 0.62 : -0.62), S.M.z, 1, 0.35); if (v > 0) return v;
      D.in = D.t; return faceTo(n, o, i === 1 && S.script === "table" ? "foldarms" : null);
    } };
  }
  function guardDuty(behind, i) {
    return { kind: "standover", near: true, think(n, dt, D) {
      const S = X && D.X === X ? X.S : null; if (!S || S.end || D.t > 75) return null;
      let x, z, fx, fz;
      if (behind) { const p = pos(behind), dx = p.x - S.M.x, dz = p.z - S.M.z, l = Math.hypot(dx, dz) || 1; x = p.x + dx / l * 1.15 + dz / l * 0.35; z = p.z + dz / l * 1.15 - dx / l * 0.35; fx = S.M.x; fz = S.M.z; }
      else {
        // at the end of the table, looking at the yard and not at them
        if (!D.p) { const q = S.seats ? S.seats[0] : { x: S.M.x - 0.6, z: S.M.z }, dx = q.x - S.M.x, dz = q.z - S.M.z, l = Math.hypot(dx, dz) || 1; for (const s of [1, -1]) { const px = S.M.x + dz / l * s * 1.9, pz = S.M.z - dx / l * s * 1.9; if (stand(px, pz)) { D.p = { x: px, z: pz }; break; } } if (!D.p) return null; }
        x = D.p.x; z = D.p.z; fx = x + (x - S.M.x) * 3 + Math.sin(D.t * 0.6) * 3; fz = z + (z - S.M.z) * 3 + Math.cos(D.t * 0.6) * 3;
      }
      const v = DUTY.go(n, x, z, 1, D.in ? 0.9 : 0.35); if (v > 0) { DUTY.pose(n, null); return v; }
      D.in = true; DUTY.pose(n, "foldarms"); return DUTY.hold(n, fx, fz);
    } };
  }
  // the conversation: four lines and an answer
  function tableTick() {
    const S = X.S, a = S.a, b = S.b, A = mine(a, "sitdown"), B = mine(b, "sitdown");
    if (S.end) return now() > S.end + 2.2 ? "done" : "";
    if (!A || !B) return "gone";
    if (!S.t0) { if (A.in && B.in) S.t0 = now(); else if (now() - S.began > 55) return "gone"; return ""; }
    const t = now() - S.t0, ask = S.script === "ask";
    const L = ask
      ? [[0.9, b, SAY.ask[X.why] || SAY.ask.word], [3.8, a, SAY.think], [6.6, b, null], [9.2, a, "verdict"]]
      : [[0.9, a, SAY.table1], [4.2, b, SAY.table2], [7.6, a, null], [10.2, b, "verdict"]];
    if (S.step < L.length && t > L[S.step][0]) {
      const [, who, line] = L[S.step++];
      if (line === "verdict") {
        if (ask) S.no = X.why !== "blood" && rng() < 0.22; else S.no = rng() < 0.42 + PC().tension(X.car, X.tcar) * 0.004;
        S.first = S.no && !ask ? who : b; DUTY.say(who, ask ? (S.no ? SAY.no : SAY.go) : S.no ? SAY.walked : SAY.settled, 2.2); nod(who, S.no); if (!S.no) nod(who === a ? b : a);
        S.endAt = t + 2.6;
      } else if (line) talk(who, line, 2.3); else nod(who);
    }
    if (S.endAt && t > S.endAt) S.end = now();
    return "";
  }

  /* ----------------------------------------------------------------- the hit */
  function hit() {
    const T = X.tgt;
    if (!isP(T) && (T.dead || T.escaped || T._ward)) { if (T._ward && !T.dead) { X.due = now() + 60; return; } over(); return; }
    if (!there(T)) { if (X.on) { if (!X.S.go) again(20); else after(); } return; }
    if (!X.on) { cast(); return; }
    const S = X.S, N = S.N;
    if (S.go === 2) { strikeTick(); return; }
    if (!mine(N, "runner") || (S.LO && !mine(S.LO, "lookout"))) { again(25); return; }
    const scr = DUTY.nearScrew(pos(T).x, pos(T).z), t = now() - S.at, dN = dist(N, T);
    if (S.hand) return;                                    // the blade is still changing hands
    if (!S.go) {
      if (S.D && !S.called && S.D.t0 && now() - S.D.t0 > 2.5) { S.called = now(); callScrew(S.D.x, S.D.z); }
      const quiet = scr.d > 11, ready = S.lookIn && dN < 12 && (!S.D || (S.D.t0 && now() - S.D.t0 > 5));
      if (ready && quiet && !T.foe) {
        S.go = 1; S.goAt = now();
        // and the space opens up round him
        if (CBZ.prisonFights && CBZ.prisonFights.clearOut) CBZ.prisonFights.clearOut(pos(T).x, pos(T).z, 6, (n) => n === T || X.cast.indexOf(n) >= 0);
        return;
      }
      if (t > 60) { X.tries++; if (X.tries > 3) over(); else to("set", 45 + rng() * 60); }
      return;
    }
    // on his way in
    if ((scr.d < 7 && dN > 1.8) || S.made || now() - S.goAt > 26) {
      DUTY.say(N, SAY.off, 1.5); const m = N, F = { x: pos(T).x, z: pos(T).z }; X.tries++; if (X.tries > 3) over(); else to("set", 50 + rng() * 70); if (DUTY.free(m)) DUTY.walkHome(m, { from: F, k: 1 }); return;
    }
    if (isP(T)) you(S, N, dN);
    if (dN < (isP(T) ? 1.7 : 1.15)) strike();
  }
  function callScrew(x, z) {
    let best = null, bd = 60;
    for (const g of CBZ.guards || []) if (g && g.group && !g.dead && !(g.ko > 0) && !g._escort && !g._yardCase && !g._duty && !(g.hunt > 0) && !g.investigate && !g._wardenCall && !g._medic) { const p = g.group.position, d = Math.hypot(p.x - x, p.z - z); if (Math.abs(p.y) < 1.2 && d < bd) { bd = d; best = g; } }
    if (best) best.investigate = { x, z, t: 9, scan: 0, type: "noise", looking: false, player: false };
  }
  function cast() {
    const T = X.tgt, steel = X.steel = !X.own, L = men(X.car, (n) => nerve(n) + (n.crewRole === "enforcer" ? 0.5 : 0) + (steel && steelOn(n) ? 0.7 : 0) - dist(n, T) * 0.012, (n) => n.isLeader || n === T);
    if (!L.length || (steel && L.length < 2)) { again(20); return; }
    const N = L.shift(); let k = L.findIndex((n) => n.crewRole === "lookout"); const LO = L.length ? L.splice(k < 0 ? L.length - 1 : k, 1)[0] : null;
    const S = X.S = { N, LO, D: null, at: now(), go: 0, hand: false, lookIn: !LO }; X.on = true;
    N._plot = X; if (LO) LO._plot = X;
    give(N, { kind: "runner", near: true, think: runnerThink });
    if (LO) give(LO, { kind: "lookout", near: true, think: lookThink });
    if (steel && !steelOn(N)) S.hand = !!LO;
    // two of them for the noise, if there is a screw close enough to need moving
    const scr = DUTY.nearScrew(pos(T).x, pos(T).z);
    if (scr.d < 26 && L.length >= 2) {
      const p = pos(T), g = scr.g.group.position, a0 = Math.atan2(g.z - p.z, g.x - p.x);
      for (let i = 0; i < 10 && !S.D; i++) { const a = a0 + (i % 2 ? 1 : -1) * (0.9 + Math.floor(i / 2) * 0.35), x = p.x + Math.cos(a) * 17, z = p.z + Math.sin(a) * 17; if (yard({ x, y: 0, z }) && stand(x, z) && stand(x + 1, z)) S.D = { x, z, t0: 0, a: L[0], b: L[1], line: 0 }; }
      if (S.D) for (const [n, o, i] of [[L[0], L[1], 0], [L[1], L[0], 1]]) give(n, noiseDuty(o, i));
    }
  }
  function noiseDuty(o, i) {
    return { kind: "noise", near: true, think(n, dt, D) {
      const S = X && D.X === X ? X.S : null, Q = S && S.D; if (!Q || !o.group || D.t > 80 || (S.go === 2 && now() - S.hitAt > 3)) return null;
      const v = D.in ? 0 : DUTY.go(n, Q.x + (i ? 0.45 : -0.45), Q.z, 1.05, 0.4); if (v > 0) return v;
      D.in = true; if (dist(n, o) > 1.8) return DUTY.hold(n, pos(o).x, pos(o).z);
      if (!Q.t0) Q.t0 = now();
      const k = Math.floor((now() - Q.t0) / 1.7);
      if (k > Q.line && k % 2 === i) { Q.line = k; DUTY.say(n, SAY.loud, 1.5); }
      return faceTo(n, o, (Math.floor((now() - Q.t0) / 2.6) + i) % 2 ? "ringpoint" : "standoff");
    } };
  }
  // he takes a corner between the man and the badge, and watches the badge
  function lookThink(n, dt, D) {
    const S = X && D.X === X ? X.S : null; if (!S) return null;
    const T = X.tgt, p = pos(T);
    if (S.hand) {                                         // his first job: put it in the other man's hand, in passing
      const N = S.N, d = dist(n, N);
      if (D.t > 30) { S.hand = false; X.steel = steelOn(N); return 0; }
      if (!D.met) { if (d > 0.95) return DUTY.go(n, pos(N).x, pos(N).z, 1, 0.9); D.met = D.t; }
      if (D.t - D.met < 1.3) return faceTo(n, N, "deal");
      const it = n.loadout && n.loadout.items, i = it ? it.findIndex((x) => x === "Shiv" || x === "Shank") : -1, name = i >= 0 ? it.splice(i, 1)[0] : "Shiv";
      const L = N.loadout || (N.loadout = { items: [] }); (L.items || (L.items = [])).push(name); S.hand = false;
    }
    if (D.a == null || (D.re -= dt) < 0) { const g = DUTY.nearScrew(p.x, p.z); D.re = 2.5; const a = g.g ? Math.atan2(g.g.group.position.z - p.z, g.g.group.position.x - p.x) : 0; if (D.a == null || Math.abs(Math.atan2(Math.sin(a - D.a), Math.cos(a - D.a))) > 0.8) D.a = a; }
    let x = pos(n).x, z = pos(n).z;
    for (const o of [0, 0.5, -0.5, 1, -1]) { const qx = p.x + Math.cos(D.a + o) * 7.5, qz = p.z + Math.sin(D.a + o) * 7.5; if (stand(qx, qz)) { x = qx; z = qz; break; } }
    const v = DUTY.go(n, x, z, 1, S.lookIn ? 1.8 : 0.5); if (v > 0) { DUTY.pose(n, null); return v; }
    S.lookIn = true; DUTY.pose(n, "foldarms");
    const w = D.a + 0.7 * Math.sin(D.t * 0.8); return (D.t % 6) > 5.2 ? DUTY.hold(n, p.x, p.z) : DUTY.hold(n, pos(n).x + Math.cos(w) * 4, pos(n).z + Math.sin(w) * 4);
  }
  // near him and nothing to do with him; then straight at his back at a walk
  function runnerThink(n, dt, D) {
    const S = X && D.X === X ? X.S : null; if (!S || S.go === 2) return null;
    const T = X.tgt, p = pos(T), q = pos(n), yaw = isP(T) ? (CBZ.cam && CBZ.cam.yaw != null ? CBZ.cam.yaw + Math.PI : 0) : T.group.rotation.y, bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    if (S.hand) return DUTY.hold(n, p.x, p.z);
    if (S.go === 1) {
      DUTY.pose(n, X.steel ? "palmed" : null);
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1, front = (dx * bx + dz * bz) / d < 0.25;
      // round to his back while there is room for it
      if (front && d > 2.4) { const s = dx * bz - dz * bx > 0 ? 1 : -1, x = p.x + bx * 1.2 + bz * s * 2.3, z = p.z + bz * 1.2 - bx * s * 2.3; if (stand(x, z)) return DUTY.go(n, x, z, 1.05, 0.5); }
      return DUTY.go(n, p.x, p.z, d > 3 ? 1.05 : 1.3, 0.8);
    }
    if (D.gx == null || (D.re -= dt) < 0) {
      D.re = 5 + rng() * 4; D.gx = q.x; D.gz = q.z; const a0 = Math.atan2(bz, bx);
      for (let i = 0; i < 9; i++) { const a = a0 + (rng() - 0.5) * 1.8, r = 7.5 + rng() * 2.5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (yard({ x, y: 0, z }) && stand(x, z)) { D.gx = x; D.gz = z; break; } }
    }
    const v = DUTY.go(n, D.gx, D.gz, 0.85, 0.7); if (v > 0) return v;
    // hanging about: a look at him, a look away
    return (D.t % 4) > 3.2 ? DUTY.hold(n, p.x, p.z) : DUTY.hold(n, q.x + bz * 4, q.z - bx * 4);
  }
  // it is you: somebody who likes you may say so, and a look at him in time can be enough
  function you(S, N, d) {
    const p = P(); if (!CBZ.cam || CBZ.cam.yaw == null) return;
    const q = pos(N), dx = (q.x - p.pos.x) / (d || 1), dz = (q.z - p.pos.z) / (d || 1), dot = dx * -Math.sin(CBZ.cam.yaw) + dz * -Math.cos(CBZ.cam.yaw);
    if (!S.told && d < 6.5) { S.told = 1; for (const n of CBZ.npcs) if (n !== N && inmate(n) && DUTY.able(n) && dist(n, p) < 9 && ((n.playerTrust || 0) >= 3 || (carOf(n) === carOf(p) && (n.rep || 0) >= 0)) && rng() < 0.7) { DUTY.say(n, SAY.behind, 1.8); break; } }
    if (d > 2.6 && dot > 0.86) { S.look = (S.look || 0) + 0.12; if (S.look > 0.8 && !S.rolled) { S.rolled = 1; S.made = rng() < 0.75 - nerve(N) * 0.4 + (N.playerFear || 0) * 0.04; } } else S.look = Math.max(0, (S.look || 0) - 0.06);
  }
  function strike() {
    const S = X.S, N = S.N, T = X.tgt; S.go = 2; S.hitAt = now(); S.steel = X.steel && steelOn(N);
    DUTY.pose(N, null); const i = X.cast.indexOf(N); if (i >= 0) X.cast.splice(i, 1); DUTY.drop(N, "go");
    if (S.steel) N._steelT = 12;
    N._sqOk = now() + 3;
    if (isP(T)) { if (CBZ.requestInmateHunt) CBZ.requestInmateHunt(N, 12, "plot"); return; }
    if (T._duty) DUTY.drop(T, "hit");
    if (CBZ.prisonStartFight) CBZ.prisonStartFight(N, T);
    // fists, for one of their own: two of them do it
    if (!S.steel && S.LO && DUTY.able(S.LO) && CBZ.prisonStartFight) { const M = S.LO; DUTY.drop(M, "go"); M._sqOk = now() + 3; CBZ.prisonStartFight(M, T); }
  }
  function strikeTick() {
    const S = X.S, N = S.N, T = X.tgt, t = now() - S.hitAt, flat = isP(T) ? !!(CBZ.playerDowned && CBZ.playerDowned()) || T.dead : T.dead || (T.ko || 0) > 0;
    const caught = !DUTY.able(N) || N._lawBy, stop = flat ? t > 0.6 : t > (isP(T) ? 11 : S.steel ? 5.5 : 9);
    if (caught || stop) after();
  }
  function after() {
    const S = X.S, N = S.N, T = X.tgt, F = { x: pos(T).x, z: pos(T).z }, V = CBZ.verbs || {};
    const crew = [N]; if (!S.steel && S.LO) crew.push(S.LO);
    for (const n of crew) {
      n._steelT = 0; n._plot = null;
      if (!DUTY.able(n) || n._lawBy) continue;
      if (V.cancelStrike) V.cancelStrike(n); if (n._gnpOn && V.dismount) V.dismount(n); if (V.tieOf && V.tieOf(n)) V.breakTie(n, true);
      n.foe = null; n.huntPlayer = 0; n._brokenUpT = 30; if (n.char) n.char.fightStance = false; if (n.aiState === "fight") n.aiState = "wander";
      if (n === N && S.steel) {                             // he does not keep it: it goes on the concrete and he walks
        const it = n.loadout && n.loadout.items, i = it ? it.findIndex((x) => x === "Shiv" || x === "Shank") : -1;
        if (i >= 0 && CBZ.prisonDropOne) { const q = pos(n); CBZ.prisonDropOne(it.splice(i, 1)[0], q.x, 0.8, q.z, { speed: 0.5 }); }
      }
      DUTY.walkHome(n, { from: F, k: 1.2 });
    }
    if (!isP(T) && T.foe === N && DUTY.able(T)) T._brokenUpT = Math.max(T._brokenUpT || 0, 8);
    const LO = S.LO, car = X.car, tcar = X.tcar, own = X.own;
    if (LO && LO !== N && mine(LO, "lookout")) { DUTY.say(LO, SAY.gone, 1.5); }
    if (!own && tcar >= 0 && car >= 0) {
      PC().addTension(car, tcar, S.steel ? 16 : 8);
      // whoever is left to answer it, does
      const ow = isP(T) ? null : T.dead ? boss(tcar) : T;
      if (ow && ow !== N) CBZ.prisonPlots.grudge(ow, N, "blood", 200 + rng() * 260);
    }
    over(140 + rng() * 160);
    if (LO && DUTY.free(LO)) DUTY.walkHome(LO, { from: F, k: 1.1 });
  }

  CBZ.onUpdate(21.4, function (dt) {
    if (!DUTY.on() || !CBZ.game || CBZ.game.state !== "playing" || !CBZ.npcs || !P() || !PC()) return;
    if ((clock += dt) < 0.12) return; const d = clock; clock = 0;
    if (!open()) { if (X && X.on) { X.fails = 0; if (X.S && X.S.go === 2) after(); else to(X.st, 20); } return; }
    if (!X) { cd -= d; if (cd > 0 || (tk = (tk + 1) % 20)) return; const c = pickCause(); if (c) start(c); return; }
    if (now() < X.due) return;
    if (!isP(X.tgt) && (X.tgt.dead || X.tgt.escaped)) { over(); return; }
    try { BEAT[X.st](d); } catch (e) { console.warn("[plots]", e); over(); }
  });
  CBZ.onUpdate(91.3, function () {
    if (!nods.size || !DUTY.on()) return; const t = now();
    for (const [n, o] of nods) {
      const k = (t - o.t) / (o.no ? 1.1 : 1.3); if (k > 1 || k < 0 || !n.char || !n.char.neck || n.dead) { nods.delete(n); continue; }
      const e = Math.sin(Math.PI * k);
      if (o.no) n.char.neck.rotation.y += 0.30 * e * Math.sin(k * 15); else n.char.neck.rotation.x += 0.13 * e * Math.sin(k * 11);
    }
  });
  DUTY.onReset(function () { X = null; cd = 70; feud.length = 0; nods.clear(); for (const n of CBZ.npcs || []) if (n) n._plot = null; });

  CBZ.prisonPlots = {
    start, reset() { if (X) over(60); },
    // somebody has a reason: it goes on the list, for later (one of each)
    grudge(owner, tgt, why, wait) { if (feud.length < 4 && !feud.some((f) => f.tgt === tgt) && !(X && X.tgt === tgt)) feud.push({ owner, tgt, why, after: now() + (wait || 0) }); },
    live() { return X; },
    state() { const nm = (n) => (isP(n) ? "you" : n && n.data && n.data.name); return X ? { st: X.st, on: X.on, why: X.why, owner: nm(X.owner), tgt: nm(X.tgt), due: +(X.due - now()).toFixed(1), fails: X.fails, tries: X.tries, cast: X.cast.map((n) => nm(n) + ":" + (n._duty ? n._duty.kind : "-")), go: X.S ? X.S.go : null, feud: feud.length } : { st: null, cd: +cd.toFixed(1), feud: feud.length }; },
  };
})();

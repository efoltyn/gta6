/* ============================================================
   city/president_presser.js — TWO O'CLOCK IN THE BRIEFING ROOM.
   (the President game)

   Forty-nine chairs faced a lectern and nobody ever sat in them. Every day at
   two the press corps comes in with pads, finds its chairs, and waits.

   YOU TAKE IT. The press secretary asks you upstairs, goes down ahead of you
   and says one word. They stand, they sit, the hands go up. You look at one and
   call on him: he gets to his feet, says who he works for, and asks about what
   is really happening in your country. What you answer is a public act in the
   world model (a promise can be broken, a threat is heard abroad).

   THEY REMEMBER. Each reporter has a beat, a temper and his own opinion of you.
   Duck a question and he does not sit down. Say the opposite of what you said
   last week and he has last week in his pad. Someone you never call on stops
   raising his hand and shouts instead; and when you turn to go, they all do.

   YOU DO NOT. The press secretary takes it, and what she can say for you is
   what is in the paper.

   PUBLIC  CBZ.presPresser = { on(), state(), call(), _begin(you), _stop() }
   LOAD: after city/president_body.js, city/president_westwing.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presPresser) return;
  const PG = CBZ.presGame, PO = function () { return CBZ.presidentOffice || null; }, PS = function () { return CBZ.presidentStaff || null; }, UI = function () { return CBZ.campaignUI || null; };
  const W = function () { return PG.state(); }, me = function () { const S = W(); return S ? S.c[PG.me()] : null; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const rnd = Math.random, pick = function (a) { return a[Math.floor(rnd() * a.length) % a.length]; }, LIGHT = !!CBZ.touchMode;
  const cname = function (id) { return CC.named(W().c[id]); }, cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };

  // who they are: what each one asks about first, and how hard
  const CORPS = [
    { key: "herald", outlet: "Capital Herald", beat: "truth", bite: 0.75 }, { key: "four", outlet: "Channel Four", beat: "people", bite: 0.45 }, { key: "ledger", outlet: "the Ledger", beat: "money", bite: 0.55 },
    { key: "wire", outlet: "World Wire", beat: "world", bite: 0.65 }, { key: "radio", outlet: "Radio One", beat: "people", bite: 0.30 }, { key: "sun", outlet: "the Morning Sun", beat: "money", bite: 0.85 },
  ].slice(0, LIGHT ? 4 : 6);
  const MEM = { met: null, asked: null, said: {} };       // said[k] = { st, day }

  // ---- the room, measured off its own chairs
  let RM = null;
  function room() {
    if (RM) return RM; const r = CC.room("pressroom"), cab = CC.room("cabinetroom"); if (!r || !r.landmarks.podium) return null;
    const pod = r.landmarks.podium, L = CC.seats(r.x - r.w / 2, r.x + r.w / 2, r.z - r.d / 2, r.z + r.d / 2, r.floorY); if (L.length < 6) return null;
    let sx = 0, sz = 0; for (const s of L) { sx += s.x; sz += s.z; } sx = sx / L.length - pod.x; sz = sz / L.length - pod.z; const ax = Math.abs(sx) > Math.abs(sz) ? { x: Math.sign(sx), z: 0 } : { x: 0, z: Math.sign(sz) }, sd = { x: -ax.z, z: ax.x };   // ax: from the lectern into the room
    const dep = function (s) { return (s.x - pod.x) * ax.x + (s.z - pod.z) * ax.z; }, lat = function (s) { return (s.x - pod.x) * sd.x + (s.z - pod.z) * sd.z; };
    L.sort(function (a, b) { return dep(a) - dep(b) || Math.abs(lat(a)) - Math.abs(lat(b)); });
    // the first two rows, not shoulder to shoulder
    const row0 = dep(L[0]), C = []; for (const s of L) { if (dep(s) > row0 + 1.3 || C.length >= CORPS.length) continue; const r2 = dep(s) > row0 + 0.5 ? 1 : 0; if (C.some(function (q) { return (dep(q) > row0 + 0.5 ? 1 : 0) === r2 && Math.abs(lat(q) - lat(s)) < 1.2; })) continue; C.push(s); }
    const y = r.floorY, up = y + (pod.y || 0.36), at = function (d, l, yy) { return { x: pod.x + ax.x * d + sd.x * l, y: yy, z: pod.z + ax.z * d + sd.z * l }; };
    RM = { r: r, y: y, up: up, ax: ax, sd: sd, pod: { x: pod.x, y: up, z: pod.z }, seats: C, spot: Object.assign(at(-0.72, 0, up), { face: Math.atan2(ax.x, ax.z) }), aside: Object.assign(at(-0.9, -1.75, up), { face: Math.atan2(ax.x, ax.z) }), at: at, dep: dep, lat: lat, row0: row0,
      lobby: cab ? { x: cab.landmarks.lobby.x, y: y, z: cab.landmarks.lobby.z } : null };
    // two places on the floor before the stage, off to the sides, for the cameras
    RM.lens = [[2.5, 3.1], [2.5, -2.6], [2.2, 2.4], [3.0, -3.2], [2.2, -1.9]].map(function (k) { const q = at(k[0], k[1], y); q.face = Math.atan2(pod.x - q.x, pod.z - q.z); return q; }).filter(function (q) { return PO() && PO().standableAt(q.x, q.z, y, 0.34); });
    const st = CBZ.presidency.site ? CBZ.presidency.site() : null, d = st && st.security && st.security.doors ? st.security.doors.wing : null; RM.out = d ? { x: d.x - d.nx * 5.6, y: 0.1, z: d.z - d.nz * 5.6 } : null;
    return RM;
  }
  const P = function () { return CBZ.player; };
  const atPod = function (r) { const R = room(), p = P() && P().pos; return !!(R && p && Math.abs(p.y - R.up) < 1.1 && Math.hypot(p.x - R.spot.x, p.z - R.spot.z) < (r || 1.35)); };
  const inRoom = function (pad) { const R = room(), p = P() && P().pos, b = R && R.r; return !!(b && p && Math.abs(p.y - R.y) < 1.8 && Math.abs(p.x - b.x) < b.w / 2 + (pad || 0) && Math.abs(p.z - b.z) < b.d / 2 + (pad || 0)); };

  /* WHAT THEY ASK, off the country as it stands. a and b are two ways to answer:
     { label, st (his position), act (what it does in the world) }, f what he says
     back when he has heard that one before he sits down. */
  function questions(rep) {
    const S = W(), c = me(), L = []; if (!S || !c) return L; const add = function (k, beat, w, q, a, b, more) { L.push(Object.assign({ k: k, w: w + (beat === rep.beat ? 1.6 : 0), q: q, a: a, b: b }, more || {})); };
    const foe = c.war.length ? c.war[0] : null, post = function (v, t) { return t == null ? { type: "post", v: v } : { type: "post", v: v, t: t }; };
    if (foe != null) add("war:" + foe, "world", 3.4, "How long does the war with " + cname(foe) + " last?", { label: "Until they stop", st: "hard", act: post("threaten", foe) }, { label: "Not long now", st: "soft", act: post("calm") }, { again: "How many more, sir? You have the number. We don't." });
    if (c.unrest > 30) add("street", "people", 2.2 + c.unrest / 40, "There are people in the streets tonight. What do you say to them?", { label: "I hear them", st: "soft", act: post("calm") }, { label: "They are paid to be there", st: "hard", act: post("enemies") }, { again: "They can hear you now. What do you say?" });
    if ((c.scandal || 0) > 8 || (c.heat && c.heat.scandal > 12)) add("scandal", "truth", 3, "Did you know, and when did you know it?", { label: "None of it is true", st: "deny", act: post("deny") }, { label: "I'll answer for it", st: "own", act: post("calm") }, { again: "It's a yes or a no, sir." });
    if (c.infl > 4.5) add("prices", "money", 1.8 + c.infl / 6, "Prices are up " + Math.round(c.infl) + " percent. When does it stop?", { label: "This year. My word", st: "soft", act: post("promise") }, { label: "It started abroad", st: "blame", act: null }, { again: "People are putting things back on the shelf, sir." });
    if (c.u > 6.5) add("work", "money", 1.6 + c.u / 8, Math.round(c.u) + " in a hundred have no work. What have you done for them today?", { label: "More than anyone", st: "hard", act: null }, { label: "Not enough", st: "soft", act: post("calm") });
    let worst = null, wr = -45; for (const o of S.c) if (o.alive && o.id !== c.id && c.war.indexOf(o.id) < 0 && S.rel[c.id][o.id] < wr) { wr = S.rel[c.id][o.id]; worst = o.id; }
    if (worst != null) add("rival:" + worst, "world", 2, "Is " + cname(worst) + " going to be a war?", { label: "Not if they behave", st: "hard", act: post("threaten", worst) }, { label: "No. We are talking", st: "soft", act: post("calm") });
    if (c.approval < 38) add("quit", "truth", 2.4, "You are at " + Math.round(c.approval) + " percent. Will you step down?", { label: "No", st: "hard", act: null }, { label: "Judge me in a year", st: "soft", act: post("promise") }, { again: "Is that a no?" });
    if (c.elections && c.nextElection > S.day && c.nextElection - S.day < 240) add("vote", "truth", 2, "Will the election be on the day it says on the calendar?", { label: "On that day", st: "yes", act: null }, { label: "If it is safe", st: "maybe", act: null }, { again: "So it may not be?" });
    const T = Object.keys(c.tariffs || {}).map(Number).filter(function (id) { const t = c.tariffs[id]; return t && S.c[id] && S.c[id].alive && (typeof t === "number" ? t > 0 : Object.keys(t).some(function (g) { return t[g] > 0; })); })[0];
    if (T != null) add("tariff:" + T, "money", 1.7, "Who pays the tax on goods from " + cname(T) + "? Them, or us?", { label: "They do", st: "blame", act: null }, { label: "We do, for a while", st: "own", act: null }, { again: "The shops say we do." });
    if (c.approval > 58) add("good", "people", 1.5, "You are more popular than your own dog. What are you doing right?", { label: "Listening", st: "soft", act: null }, { label: "Everything", st: "hard", act: null });
    add("debt", "money", 0.9, "Who pays back the debt, sir? You, or my kids?", { label: "We grow out of it", st: "soft", act: null }, { label: "We spend less", st: "hard", act: null });
    add("sleep", "people", 0.7, "What keeps you up at night?", { label: "The price of bread", st: "soft", act: null }, { label: "Nothing", st: "hard", act: null });
    for (const q of L) if (B && B.used[q.k]) q.w = -1; else if (MEM.said[q.k]) q.w *= 0.72;
    return L.filter(function (q) { return q.w > 0; }).sort(function (a, b) { return b.w - a.w; });
  }

  // ================================================================ THE HOUR
  let B = null;                          // the briefing that is on
  const reps = function () { return B ? B.reps : []; };
  function corps() { if (!MEM.corps) MEM.corps = CORPS.map(function (k) { const A = CC.hire({ key: "press:" + k.key + ":" + (PG.key || ""), title: "Reporter", job: "journalist", archetype: "worker", wealth: 0.4 }); A.c = k; A.beat = k.beat; A.bite = k.bite; A.like = 0.5; A.skip = 0; return A; }); return MEM.corps; }
  function begin(you) {
    const R = room(); if (B || !R || !CC.quiet() || !W()) return false; MEM.met = today();
    if (!you && !CC.near(R.pod, 36, 7)) { paper(null); return true; }       // (nobody is near enough to see it)
    B = { st: "in", you: !!you, reps: [], lens: [], used: {}, n: 0, ans: [], up: null, floor: null, boss: null };
    B.task = CC.run(hourOf, { name: "presser", keep: function () { return CC.quiet(); }, off: over }); return true;
  }
  function* hourOf() {
    const R = room(), b = B, C = corps();
    // they drift in by twos and threes, talk across the chairs, sit
    for (let i = 0; i < C.length; i++) { const A = C[i]; if (CC.live(A) || A.dead) continue; A.chair = R.seats[i]; if (!A.chair) continue; A.lastOf = null; b.reps.push(A); arrive(A, i); }
    for (let i = 0; i < (LIGHT ? 1 : 2) && i < R.lens.length; i++) { const A = CC.hire({ key: "lens:" + i + ":" + (PG.key || ""), title: "Photographer", job: "photographer", archetype: "worker", wealth: 0.35 }); A.lens = R.lens[i]; b.lens.push(A); lens(A, i); }
    // she goes down ahead of you
    const p = PS() && PS().lend ? PS().lend("press") : null;
    if (p) { const A = CC.hire({ key: "press-boss", name: p.name, gender: p.gender || "f", title: "Press Secretary" }); A.home = { x: p.pos.x, y: p.pos.y || 0, z: p.pos.z, face: p.group.rotation.y }; CC.adopt(A, p); p.staffPost = null; b.boss = A; CC.carry(A.p, "folder"); CC.walk(A, b.you ? R.aside : R.spot, null, { speed: 1.75 }); }
    const down = function () { return b.reps.filter(function (A) { return A.st === "sit"; }).length; }, need = Math.min(3, b.reps.length);
    let t = 0; b.st = "wait";
    while (t < 130) { yield 0.3; t += 0.3; if (atPod()) { b.you = true; break; } if (!b.you && down() >= need && b.boss && b.boss.st === "stand" && t > 14) break; if (b.you && !b.boss && t > 100) break; }
    if (atPod()) { b.you = true; } else if (b.you) { b.you = false; if (b.boss) yield* CC.walkS(b.boss, R.spot); }
    if (!b.you && !b.boss) { paper(null); return; }
    if (b.you) yield* enter(b, R, down); else { yield [function () { return down() >= need; }, 30]; yield* CC.sayS(b.boss, "Good afternoon. I have a few minutes and no good news.", 0.3); }
    b.st = "ask"; b.idle = 0; b.gone = 0; raise(b, true);
    const most = b.you ? 5 : 3;
    while (b.n < most) {
      yield 0.2; b.idle += 0.2;
      if (b.you) {
        if (!atPod(1.9)) { if ((b.gone += 0.2) > 1.6) break; } else b.gone = 0;
        if (b.floor) { const A = b.floor; b.floor = null; b.idle = 0; yield* question(A, b); b.n++; raise(b, true); continue; }
        if (!b.reps.some(function (A) { return A.hand && CC.fit(A); })) { if (b.idle > 1.6) break; continue; }                    // (nobody has anything left to ask)
        if (b.idle > 11) { b.idle = 2; if ((b.nag = (b.nag || 0) + 1) > 4) break; const A = pick(b.reps.filter(up)) || null; if (A) { CC.say(A, pick(["Mr. President!", "Sir! Over here!", "Mr. President, one question!"])); A.skip += 0.2; } }
      } else {
        if (atPod(1.5)) { b.you = true; if (b.boss) { CC.say(b.boss, "I'll let him tell you himself."); CC.walk(b.boss, R.aside); } b.idle = 0; continue; }         // (you walked in on her: it is yours)
        if (b.idle > 2.2) { const A = b.reps.filter(up)[0]; b.idle = 0; if (!A) break; yield* hers(A, b); b.n++; raise(b, true); }
      }
    }
    b.st = "end"; raise(b, false);
    const boss = b.boss; if (boss && CC.fit(boss)) { yield* CC.sayS(boss, b.you ? "Thank you. That's all he has time for." : "That's all. Thank you."); }
    yield* shout(b); paper(b); yield 2.5;
  }
  function arrive(A, i) {
    const R = room(), b = B; CC.run(function* () {
      yield i * 1.1; const from = [R.lobby && { x: R.lobby.x, y: R.lobby.y, z: R.lobby.z + (i % 3) * 0.8 - 0.8 }, R.out && { x: R.out.x + (i % 3) - 1, y: 0.1, z: R.out.z + i * 0.5 }], seat = { x: A.chair.x, y: A.chair.y, z: A.chair.z };
      const e = CBZ.propEntryPoint ? CBZ.propEntryPoint(A.chair) : null; if (CC.unseen(seat)) from.unshift({ x: e && e.ok ? e.x : seat.x, y: seat.y, z: e && e.ok ? e.z : seat.z, face: A.chair.face });
      let n = 0; while (!CC.come(A, from) && n++ < 40) yield 0.7; if (!CC.live(A)) return; CC.carry(A.p, "pad");
      yield* CC.sitS(A, A.chair, { pose: "presLapPad" }); if (CC.live(A) && A.st === "sit") CC.carry(A.p, "lapPad");
    }, { name: "press:" + A.c.key, keep: function () { return B === b; } });
  }
  /* THE CAMERAS: low while nothing happens, up when somebody is at the lectern, and
     the shutter goes when he lifts a hand, says something, or looks tired. */
  function lens(A, i) {
    const R = room(), b = B; CC.run(function* () {
      yield 1.5 + i; const from = [A.lens, R.lobby, R.out]; let n = 0; while (!CC.come(A, from) && n++ < 40) yield 0.7; if (!CC.live(A)) return; CC.carry(A.p, "camera"); yield* CC.walkS(A, A.lens);
      while (B && CC.fit(A)) {
        const on = B.st === "ask" || B.st === "enter" || B.st === "end", who = B.you ? P().pos : B.boss && B.boss.p && B.boss.p.pos; if (who) CC.turn(A, who);
        if (!on || !who || rnd() < 0.2) { CC.carry(A.p, "camera"); yield 1.2 + rnd() * 2; continue; }
        CC.carry(A.p, "cameraUp"); yield 0.8 + rnd() * 0.8; const k = B && B.st === "enter" ? 5 : 1 + Math.floor(rnd() * 3); for (let j = 0; j < k && CC.live(A); j++) { CC.sfx("click", A.p.pos, 0.35); yield 0.16 + rnd() * 0.12; } yield 0.6 + rnd() * 1.8;
      }
    }, { name: "lens", keep: function () { return B === b; } });
  }
  // you come round the lectern: the room gets up, she says one word, it sits
  function* enter(b, R, down) {
    b.st = "enter"; const sat = b.reps.filter(function (A) { return A.st === "sit"; }); for (const A of sat) { CC.stand(A); CC.carry(A.p, "pad"); yield 0.08 + rnd() * 0.16; }
    if (b.boss && CC.fit(b.boss)) CC.say(b.boss, sat.length ? "The President." : "They're still coming in, sir."); yield 1.6; for (const A of sat) if (CC.live(A)) CC.turn(A, P().pos); yield 0.8;
    for (const A of sat) { sitDown(A); yield 0.10 + rnd() * 0.15; } yield [function () { return down() >= Math.min(3, b.reps.length); }, 25]; yield 0.7;
  }
  function sitDown(A) { if (CC.fit(A)) CC.sit(A, A.chair, function (ok) { if (ok && CC.live(A)) CC.carry(A.p, "lapPad"); }, { pose: "presLapPad" }); }
  const up = function (A) { return CC.fit(A) && A.st === "sit" && A.hand; };
  // the hands: whoever has something to ask, the eager first; one you never call on has stopped trying
  function raise(b, on) {
    for (const A of b.reps) {
      if (!CC.live(A)) continue; const Q = on ? questions(A)[0] : null, want = on && Q && !A.done && !(A.skip > 2.5) && (Q.w > 1.2 || A.bite > 0.5); A.q = Q || null;
      if (want) { A.hand = true; const T = A; CC.run(function* () { yield (1 - T.bite) * 1.1 + rnd() * 0.5; if (B && T.hand && T.st === "sit" && CC.live(T)) CC.pose(T, "presRaise"); }, { name: "hand" }); } else { A.hand = false; if (A.st === "sit") CC.pose(A, A.skip > 2.5 ? "foldarms" : "presLapPad"); }
    }
  }
  function hush(b, A) { for (const q of b.reps) { q.hand = false; if (q !== A && q.st === "sit") CC.pose(q, "presLapPad"); if (q !== A && !q.done) q.skip += 0.22; } }
  const mine = function (line) { try { if (CBZ.speech && CBZ.speech.say) CBZ.speech.say(P(), line, { secs: CC.talkT(line) }); } catch (e) {} };
  const stay = function () { return atPod(2.4) && CC.quiet(); };
  // two answers and a way past it, on him
  function* ask(A, line, a, b2, past) {
    const U = UI(); if (!U || !U.say) return null; let r = null, open = true, pr = null; B.asking = true;
    try { pr = U.say(A.name, line, [{ id: "a", dir: "left", label: a.label }, { id: "b", dir: "right", label: b2.label }].concat(past ? [{ id: "next", dir: "down", label: past }] : []), { actor: A.p, timeout: false }); } catch (e) { pr = null; }
    if (pr && pr.then) { pr.then(function (x) { r = x || null; open = false; }); yield [function () { return !open || !stay(); }, 60]; } if (open && U.clearDialogue) { try { U.clearDialogue(); } catch (e) {} } if (B) B.asking = false; return r;
  }
  function* question(A, b) {
    const Q = questions(A)[0]; if (!Q) return; hush(b, A); A.skip = 0; A.done = true; b.used[Q.k] = 1; A.hand = false;
    CC.stand(A); CC.carry(A.p, "pad"); yield [function () { return CC.upYet(A); }, 4]; CC.turn(A, P().pos); yield 0.3;
    const old = MEM.said[Q.k], intro = A.c.outlet.replace(/^the /, "") + ", sir. "; let r = yield* ask(A, (b.n < 6 && !A.known ? A.name.split(" ")[0] + " " + A.name.split(" ").slice(-1)[0] + ", " + intro : "") + Q.q, Q.a, Q.b, "Next question"); A.known = true;
    if (r == null) { A.like -= 0.05; b.ans.push({ k: Q.k, st: "left" }); yield* seatAgain(A); return; }
    if (r === "next") {
      A.like = Math.max(0, A.like - 0.12); mine("Next question."); yield 1.4;
      if (A.bite > 0.5 || A.like < 0.35) {        // he does not sit down
        r = yield* ask(A, Q.again || "With respect, sir, I asked you something.", Q.a, Q.b, "Sit down, please"); if (r === "next" || r == null) { mine("Sit down, please."); yield 1.2; CC.say(A, pick(["Then I'll write that you didn't say.", "I'll put you down as no answer."])); A.like = Math.max(0, A.like - 0.1); b.ans.push({ k: Q.k, st: "duck", q: Q.q, by: A }); yield 1.6; yield* seatAgain(A); return; }
      } else { b.ans.push({ k: Q.k, st: "duck", q: Q.q, by: A }); yield* seatAgain(A); return; }
    }
    const X = r === "a" ? Q.a : Q.b; mine(X.label + "."); yield CC.talkT(X.label) * 0.8;
    const res = X.act ? PG.submit(Object.assign({}, X.act)) || { ok: false } : { ok: true }; let said = X.st, flip = null;
    if (!res.ok && res.why === "have") { yield* CC.sayS(A, "You promised that already, sir. We are still waiting."); A.like -= 0.06; }
    else if (old && old.st !== X.st && old.st !== "duck") {
      // he has the last time in his pad
      const was = today() - old.day, when = was <= 0 ? "This morning" : was === 1 ? "Yesterday" : "The other day"; r = yield* ask(A, when + " you said \"" + old.label + ".\" Which is it?", { label: "Things changed" }, { label: "I never said that" }, null);
      flip = r === "b" ? "deny" : r === "a" ? "own" : "left"; mine(r === "b" ? "I never said that." : r === "a" ? "Things changed." : ""); if (r) yield 1.4; if (r === "b") { PG.submit({ type: "post", v: "deny" }); CC.say(A, "I have it on tape, sir."); A.like -= 0.12; yield 2.2; } else if (r === "a") { CC.say(A, "Thank you, sir."); A.like += 0.02; yield 1.4; }
    } else { CC.say(A, X.st === "own" || X.st === "soft" ? pick(["Thank you, Mr. President.", "Thank you, sir."]) : A.bite > 0.7 ? "Is that your answer?" : "Thank you, sir."); A.like = Math.max(0, Math.min(1, A.like + (X.st === "own" ? 0.12 : X.st === "soft" ? 0.06 : -0.03))); yield 1.4; }
    MEM.said[Q.k] = { st: X.st, label: X.label, day: today() }; b.ans.push({ k: Q.k, st: said, label: X.label, q: Q.q, by: A, flip: flip }); yield* seatAgain(A);
  }
  function* seatAgain(A) { sitDown(A); yield 1.1; }
  // hers: what she is allowed to say
  function* hers(A, b) {
    const Q = questions(A)[0], S = b.boss; if (!Q || !S || !CC.fit(S)) return; hush(b, A); A.done = true; b.used[Q.k] = 1; CC.turn(S, A.p.pos); CC.say(S, A.name.split(" ")[0] + "."); yield 1.0; CC.stand(A); CC.carry(A.p, "pad"); yield 1.3; yield* CC.sayS(A, Q.q, 0.4);
    CC.turn(S, room().spot.face); yield* CC.sayS(S, CC.vary("hers", ["The President is aware of it.", "I'd refer you to what he said last week.", "He is focused on the country.", "I don't have anything on that.", "He'll have something for you soon."]), 0.3);
    if (A.bite > 0.6) { yield* CC.sayS(A, CC.vary("where", ["Where is he?", "Why isn't he here?", "Is he in the building?"]), 0.2); yield* CC.sayS(S, pick(["Working.", "Next."]), 0.2); } A.like = Math.max(0, A.like - 0.03); b.ans.push({ k: Q.k, st: "hers", q: Q.q, by: A }); yield* seatAgain(A);
  }
  // you have turned your back: they are all up
  function* shout(b) {
    const L = b.reps.filter(function (A) { return CC.fit(A) && A.st === "sit"; }).sort(function (x, y) { return y.bite + y.skip - x.bite - x.skip; }); for (const A of L) { CC.stand(A); CC.carry(A.p, "pad"); yield 0.10; }
    if (!b.you) { yield 1; return; } let n = 0; for (const A of L) { const Q = questions(A)[0]; if (!Q || n >= 3 || !inRoom(6)) break; n++; CC.turn(A, P().pos); CC.say(A, "Mr. President! " + Q.q); yield n === 1 ? 1.1 : 1.9; }
    yield 1.6; for (const A of L) if (CC.live(A)) A.skip = A.done ? 0 : A.skip + 0.5;
  }

  // ---- what is in the papers for it
  function paper(b) {
    if (!PG.news || !W()) return; let t = null; const L = b ? b.ans : [];
    const duck = L.filter(function (x) { return x.st === "duck"; }), flip = L.find(function (x) { return x.flip === "deny" || x.flip === "own"; }), loud = L.find(function (x) { return x.label && (x.st === "hard" || x.st === "deny"); }), kind = L.find(function (x) { return x.label; });
    if (!b || !b.you) t = "President stays upstairs as the press waits"; else if (flip) t = flip.flip === "deny" ? "President denies his own words to the press" : "President changes his answer: \"" + flip.label + "\""; else if (duck.length >= 2) t = "President ducks " + duck.length + " questions in one hour"; else if (loud) t = "\"" + loud.label + "\": the President faces the press"; else if (kind) t = "President to the press: \"" + kind.label + "\"";
    if (t) PG.news(t, { cat: String(me().capital || "Washington").toUpperCase() });
  }
  function over(why) {
    const b = B; if (!b) return; B = null; if (b.asking && UI() && UI().clearDialogue) { try { UI().clearDialogue(); } catch (e) {} }
    let i = 0; for (const A of b.reps) { A.hand = false; A.done = false; A.q = null; if (!CC.live(A)) continue; const X = A; if (why) X.pace = 2.7; CC.run(function* () { yield (i++) * 0.8; if (X.st === "sit") { CC.stand(X); yield 0.8; } if (CC.live(X)) CC.go(X, "press"); }, { name: "press out" }); }
    for (const A of b.lens) if (CC.live(A)) { CC.carry(A.p, "camera"); CC.go(A, "press"); }
    const S = b.boss; if (S && S.p) { const p = S.p, fin = function () { CC.drop(p); CC.release(S); if (PS() && PS().takeBack) PS().takeBack("press", p); }; if (!CC.walk(S, S.home, fin) && S.p) fin(); }
  }

  // ---- calling on somebody: from behind the lectern, the raised hand you look at
  const TGT = { x: 0, y: 0, z: 0, kind: "pressq", A: null };
  if (CBZ.interactions && CBZ.interactions.registerZone) CBZ.interactions.registerZone({ id: "pres-call-on", kind: "pressq", radius: 14, prio: 30, thumb: true, campaignSafe: true,
    find: function () {
      if (!B || B.st !== "ask" || !B.you || B.floor || B.asking || !atPod(1.9)) return null; const cam = CBZ.camera; if (!cam) return null; const e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], l = Math.hypot(fx, fz) || 1; let best = null, bs = -2;
      for (const A of B.reps) { if (!up(A)) continue; const dx = A.p.pos.x - e[12], dz = A.p.pos.z - e[14], d = Math.hypot(dx, dz) || 1, s = (dx * fx + dz * fz) / (d * l); if (s > bs) { bs = s; best = A; } }
      if (!best || bs < 0.5) return null; TGT.A = best; TGT.x = best.p.pos.x; TGT.z = best.p.pos.z; TGT.y = (best.p.pos.y || 0) + 1.35; return TGT;
    },
    options: [{ id: "pres-call-on-go", slot: "e", prio: 30, campaignSafe: true, label: function (t) { return t && t.A ? "Call on " + t.A.name.split(" ")[0] : "Call on"; }, onSelect: function (t) { if (B && B.st === "ask" && !B.floor && t && t.A && up(t.A)) { B.floor = t.A; CC.sfx("cloth", P().pos, 0.2); mine(t.A.known ? t.A.name.split(" ")[0] + "." : "Yes. You."); } } }] });

  // ---- two o'clock
  function invite() {
    const p = PS() && PS().bodyOf ? PS().bodyOf("press") : null, U = UI(); MEM.asked = today(); if (!p || p.dead || !U || !U.say || !CC.here()) { begin(false); return; }
    const A = { p: p, st: "stand" }; if (p.group) p.group.rotation.y = Math.atan2(P().pos.x - p.pos.x, P().pos.z - p.pos.z); void A; let pr = null; try { pr = U.say(p.name, "They're in their seats, sir. Do you want it, or do I?", [{ id: "go", dir: "left", label: "I'll take it" }, { id: "no", dir: "right", label: "You take it" }], { actor: p, timeout: false }); } catch (e) { pr = null; }
    if (!pr || !pr.then) { begin(false); return; } pr.then(function (r) { if (r === "go") { CC.say(p, "Keep it short, sir."); begin(true); } else { CC.say(p, "They'll ask where you are."); begin(false); } });
  }
  let tick = 3;
  CBZ.onUpdate(41.95, function (dt) {
    if ((tick -= dt || 0) > 0) return; tick = 1.3; if (B || !CC.playing() || !W() || !CC.quiet() || MEM.met === today() || MEM.asked === today()) return;
    const h = hour(); if (h < 14 || h > 17 || CC.busy() || (CBZ.presCabinet && CBZ.presCabinet.state())) return; invite();
  });
  CBZ.presPresser = { on: function () { return !!B; }, state: function () { return B ? { st: B.st, you: B.you, n: B.n, reps: B.reps.map(function (A) { return [A.c.key, A.st, !!A.hand, +A.like.toFixed(2), +A.skip.toFixed(1)]; }), lens: B.lens.map(function (A) { return [A.st, CC.holding(A.p)]; }), ans: B.ans.map(function (a) { return [a.k, a.st, a.flip || null]; }), boss: B.boss ? B.boss.st : null } : null; },
    call: function () { return begin(true); }, room: room, questions: questions, MEM: MEM, _begin: begin, _stop: function () { if (B) B.task.stop("stopped"); }, _call: function (k) { const A = reps().find(function (q) { return up(q) && (!k || q.c.key === k); }); if (A) B.floor = A; return !!A; } };
})();

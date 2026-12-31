/* ============================================================
   city/president_visit.js — THE AMBASSADOR AT THE DOOR. (the President game)

   WHAT BRINGS HIM: what you did. A peace, an alliance or a trade deal is worth
   a visit and a photograph; a tariff or a sanction brings the same man without
   the photographers, and he has read about it in the newspaper. Every country
   keeps its one ambassador, and he remembers what you told him the last time.

   WHERE: he comes through the front door of the Mansion and stops on the red
   carpet. You go down and meet him there, or the Deputy Chief walks him up to
   the Oval and gives his name. Leave him standing and he goes.

   WHAT HE WANTS is read off the world as it stands: the tariff off, the
   sanctions off, a loan, a word said out loud about the country that is
   shelling his, an alliance, a trade deal. Your word is an order: it goes
   through the same door as every other one, and your own cabinet can refuse it.

   PUBLIC  CBZ.presVisit = { on(), state(), _call(country, why), _stop() }
   LOAD: after city/president_westwing.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presVisit) return;
  const LONG = { speed: 1.6, max: 140 };                // across the grounds and up the stairs
  const { PG, WW, P, W, me, hour, today, rnd, cap, cname, LIGHT, print } = CC.kit;

  // what is worth his coat and his car: the bigger thing first
  const WHY = { peace: 5, allied: 4, deal: 3, sanction: 2, tariff: 1 };
  const GAP = 900;                                     // seconds between two visits
  const MEM = { n: -1, next: null, last: -1e9, env: {} };
  let V = null;                                        // the visit that is on

  // ================================================================ WHO HE IS
  // one ambassador a country, for as long as he lives
  function envoy(id) {
    const e = MEM.env[id] || (MEM.env[id] = { n: 0, like: 0.5, said: null, A: null });
    if (!e.A || e.A.dead) {
      e.n++; e.said = null;
      e.A = CC.hire({ key: "envoy:" + W().c[id].name + ":" + e.n + ":" + (PG.key || ""), title: "Ambassador", job: "ambassador", archetype: "professional", wealth: 0.9 });
      e.A.pace = 1.25;
    }
    return e;
  }

  // ============================================================= WHAT HE SAYS
  const HELLO = {
    peace: ["The war's over, sir. I wanted to thank you in person.", "My son's coming home, sir. A lot of people's kids are."],
    allied: ["Everybody in my country can finally sleep tonight, sir.", "People were dancing in the streets back home, sir."],
    deal: ["The first shipments are already on their way, sir.", "You've already ordered four thousand chairs from one of our factories, sir. They can't believe it."],
    tariff: ["We found out about your new tariff from the newspaper, sir. You could've called.", "Two of our factories just laid everybody off because of your tariff, sir."],
    sanction: ["You froze our embassy's bank account, sir. I had to pay for my own taxi here.", "You can't buy our medicine and we can't buy yours, sir. Who does that help?"],
  };
  function hello(v) {
    const s = v.e.said;
    if (s && s.ans === "yes") return "You kept your word last time, sir. People back home noticed.";
    if (s && s.ans === "no" && s.k === v.ask.k) return "I know I asked you this before, sir. They told me to ask again.";
    if (s && s.ans === "left") return "Last time I waited an hour for you, sir. So I brought a book.";
    return CC.vary("envoy:" + v.why, HELLO[v.why]);
  }
  /* WHAT HE ASKS FOR: the thing that hurts most, as the world has it now. act goes to the game as your order. */
  function asks(id) {
    const S = W(), c = me(), T = S.c[id], M = PG.me(), rel = S.rel[id][M], tariff = c.tariffs[id], war = T.war.find(function (x) { return x !== M && c.allies.indexOf(x) < 0; });
    if (c.sanctions.indexOf(id) >= 0) return { k: "sanction", line: "We need you to lift the sanctions, sir. That's why I'm here.", yes: "Lift them", act: { type: "sanction", t: id, on: 0 }, news: "President lifts the sanctions on " };
    if (tariff && Object.keys(tariff).some(function (k) { return tariff[k] > 0; })) return { k: "tariff", line: "We need you to drop the tariff, sir. That's all I came to ask.", yes: "Take it off", act: { type: "tariff", t: id, good: "all", v: 0 }, news: "President drops the tariff on " };
    if ((T.yld > 8 || T.crisis > 0) && c.gdp > T.gdp * 1.5 && !(c.crisis > 0)) {
      const amt = Math.max(1, Math.round(T.gdp * 0.06));
      return { k: "loan", line: "We can't pay our teachers next month, sir. Could you lend us $" + amt + " billion? We'll pay it back.", yes: "Lend it", act: { type: "bailout", t: id, amt: amt, strings: "none" }, news: "President lends $" + amt + " billion to " };
    }
    if (war != null) return { k: "word", line: "They shelled us again on Sunday, sir. " + cap(cname(war)) + ". We need you to condemn it publicly.", yes: "I'll say something tonight", act: { type: "post", v: "blame", t: war }, news: "President names " + cname(war) + " after seeing the ambassador of " };
    if (c.deals.indexOf(id) < 0 && rel > 10) return { k: "deal", line: "We'd like to sign a trade deal with you today, sir. I brought the paperwork.", yes: "Bring it in", act: { type: "accept", t: id, kind: "deal" }, news: "President agrees a trade deal with " };
    if (c.allies.indexOf(id) < 0 && rel > 45) return { k: "ally", line: "If somebody attacks us, sir, will you help us? We'd like that in writing.", yes: "We would come", act: { type: "accept", t: id, kind: "alliance" }, news: "President gives his word to defend " };
    return { k: "calm", line: "People here think we're the enemy, sir. If you'd say something nice about us, it would really help.", yes: "I'll say it", act: { type: "post", v: "calm" }, news: "President praises " };
  }

  // ================================================================ WHERE
  // the front hall in its own terms: metres in from the door, metres along the wall
  function hall() {
    const r = CC.room("statehall"), A = r && r.approach; if (!A) return null;
    return { y: r.floorY, yaw: Math.atan2(A.nx, A.nz), at: function (d, l) { return { x: A.x + A.nx * d + A.tx * l, y: r.floorY, z: A.z + A.nz * d + A.tz * l }; } };
  }
  const facing = function (q, at) { q.face = Math.atan2(at.x - q.x, at.z - q.z); return q; };
  /* THE TWO PLACES IT CAN HAPPEN: where he stops, where the others stand, and whether you are there yet. */
  function doorstep() {
    const H = hall(); if (!H) return null; const meet = H.at(3.2, 0), look = H.at(4.4, 0);
    return {
      meet: Object.assign(meet, { face: H.yaw }), aide: Object.assign(H.at(1.9, 0.9), { face: H.yaw }), host: facing(CC.clear([H.at(4.5, -1.5), H.at(4.9, -1.9), H.at(4.5, 1.5)], H.y) || H.at(5, -1), meet),
      lens: [[5.4, 2.7], [5.6, -3.0], [4.6, 3.4]].map(function (k) { return CC.clear([H.at(k[0], k[1])], H.y, 0.32); }).filter(Boolean).map(function (q) { return facing(q, look); }),
      there: function (A) { return CC.near(A.p.pos, 4.8); },
    };
  }
  function office() {
    const w = WW(), R = w && w.rooms(); if (!R || !w.onDesk(0, 0, 0)) return null;
    const chair = w.onDesk(0, 0, 0.8), pick = function (L) { const q = CC.clear(L.map(function (k) { return w.onDesk(k[0], 0, k[1]); }), R.y, 0.3); return q && facing(q, chair); };
    const meet = pick([[0.15, -1.75], [-0.35, -1.85], [0.6, -1.85]]); if (!meet) return null;
    return { meet: meet, aide: pick([[1.0, -2.6], [-1.0, -2.6]]), host: pick([[-1.65, -1.55], [-1.5, -2.1]]), lens: [pick([[1.7, -1.9], [1.5, -2.4]])].filter(Boolean), there: function () { return CC.here(); } };
  }

  // ============================================================== THE VISIT
  function call(id, why) {
    if (V || !hall()) return false; const e = envoy(id), T = W().c[id];
    MEM.last = CBZ.now || 0; const v = { id: id, why: why, e: e, st: "word", ask: null, kind: WHY[why] >= WHY.deal, lens: [], flash: 0, day: today() };
    V = v; const name = cname(id), cross = !v.kind;
    CC.summon({
      id: "house:visit:" + id + ":" + W().day, topic: "visit",
      line: "The ambassador of " + name + " is at the front door, sir. " + (cross ? "He doesn't look happy." : why === "peace" ? "He's here to talk about the peace deal. The press is here too." : "He's here for a photo with you. The press is here too.").replace(/^He /, e.A.gender === "f" ? "She " : "He "),
      yes: { label: "I'll go down", reply: "Okay, sir. He'll be in the front hall. I'll let them know.", run: function () { begin(v, false); } },
      no: { label: "Bring " + (e.A.gender === "f" ? "her" : "him") + " up", reply: "Right away, sir.", run: function () { begin(v, true); } },
      ifIgnored: function () { if (V === v) V = null; e.like = Math.max(0, e.like - 0.15); e.said = { k: null, ans: "left" }; if (T) print("Nobody comes to meet the ambassador of " + name); },
    }, function () { return V === v; });
    v.till = (CBZ.now || 0) + 150000;                  // (the message never got to you: he goes home)
    return true;
  }
  function begin(v, up) {
    if (V !== v || !CC.quiet()) { if (V === v) V = null; return; }
    v.place = up ? office() : doorstep(); if (!v.place) { V = null; return; }
    v.up = up; v.st = "coming"; v.task = CC.run(function () { return scene(v); }, { name: "visit", keep: CC.quiet, off: function (why) { over(v, why); } });
  }

  function* scene(v) {
    const E = v.e.A, street = CC.outside("mansion", 5), far = CC.outside("mansion", 9), H = hall(), B = v.place;
    host(v);
    if (v.kind) B.lens.slice(0, LIGHT ? 1 : 2).forEach(function (q, i) { film(v, q, i); });
    if (!LIGHT && v.kind && B.aide) aide(v, [far, street]);
    if (!(yield* CC.comeS(E, [street, far, H.at(0.8, 0)]))) return;
    // in from the street, and he stops where the carpet does
    const door = H.at(3.2, 0); door.face = H.yaw;
    if (!(yield* CC.walkS(E, door)) || !CC.fit(E)) return; CC.pulse(E, "presLapels", 1.1); yield 1.3;
    if (v.up && !(yield* bringUp(v, E))) return;
    v.st = "wait"; if (!(yield* waits(v, E))) return;
    v.st = "met"; v.ask = asks(v.id); if (!(yield* greet(v, E))) return;
    yield* talk(v, E);
  }
  // the Deputy Chief: at your side downstairs, or the one who shows him up
  function host(v) {
    const D = WW() && WW().staff().deputy; if (!D || !CC.fit(D) || D.busy || D.lent || D.leaving) return;
    v.host = D; D.busy = "visit"; const to = v.up ? hall().at(4.6, -0.9) : v.place.host;
    CC.run(function* () { yield* CC.standS(D); if (to) { yield* CC.walkS(D, to, { speed: 1.9 }); if (CC.fit(D) && CC.fit(v.e.A)) CC.turn(D, v.e.A.p.pos); } }, { name: "visit host", keep: function () { return V === v; } });
  }
  function film(v, q, i) {
    const A = CC.hire({ key: "lens:" + i + ":" + (PG.key || ""), title: "Photographer", job: "photographer", archetype: "worker", wealth: 0.35 }), H = hall(); v.lens.push(A);
    CC.run(function* () {
      yield 0.6 + i; if (!(yield* CC.comeS(A, [H.at(6, 5 + i), CC.outside("mansion", 6 + i)]))) return;
      CC.carry(A.p, "camera"); yield* CC.walkS(A, q);
      yield* CC.filmS(A, function () { return V === v ? { at: v.st === "met" ? P().pos : v.e.A.p && v.e.A.p.pos, hot: v.flash > 0 ? (v.flash--, 2) : v.st === "coming" ? 0 : 1 } : null; });
    }, { name: "visit lens", keep: function () { return V === v; } });
  }
  // the one who carries his papers, two steps behind
  function aide(v, from) {
    const A = v.aide = CC.hire({ key: "envoy:aide:" + v.id + ":" + (PG.key || ""), title: "Attache", job: "staff", archetype: "professional", wealth: 0.55 });
    CC.run(function* () {
      yield 1.2; if (!(yield* CC.comeS(A, from))) return; CC.carry(A.p, "folder:red"); const q = hall().at(1.9, 0.9); q.face = hall().yaw; yield* CC.walkS(A, q);
      if (!v.up) return; yield [function () { return v.st !== "coming" || v.climb; }, 90]; yield 1.4; if (CC.fit(A)) yield* CC.walkS(A, v.place.aide, LONG);
    }, { name: "visit aide", keep: function () { return V === v; } });
  }
  // up the stairs behind the Deputy, a knock, and his name
  function* bringUp(v, E) {
    const R = WW().rooms(), D = v.host && CC.fit(v.host) ? v.host : null, out = { x: R.door.out1.x, y: R.y, z: R.door.out1.z }, hold = { x: R.door.out2.x, y: R.y, z: R.door.out2.z };
    v.climb = true;
    if (D) { CC.say(D, "This way, Ambassador."); CC.walk(D, out, null, LONG); yield 1.6; }
    if (!(yield* CC.walkS(E, hold, LONG)) || !CC.fit(E)) return false;
    if (D && CC.fit(D)) {
      yield [function () { return D.st !== "walk"; }, 30]; CC.turn(D, R.door.door); yield 0.4; WW().rap(D, false); yield 1.2; yield [function () { return !CC.busy(); }, 40];
      if (CC.fit(D)) { yield* CC.walkS(D, v.place.host || R.door.inside); if (CC.fit(D) && CC.here()) { CC.say(D, "The ambassador of " + cname(v.id) + ", sir."); yield 0.6; } }
    }
    return (yield* CC.walkS(E, v.place.meet)) && CC.fit(E);
  }
  // he waits for you: he looks at the paintings, at his watch, and then at the door
  function* waits(v, E) {
    const B = v.place; let t = 0, idle = 6, said = 0; const face = B.meet.face;
    while (t < 95) {
      if (!CC.fit(E)) return false; if (B.there(E) && !CC.busy()) return true; yield 0.4; t += 0.4;
      if ((idle -= 0.4) > 0) continue; idle = 7 + rnd() * 6;
      if (rnd() < 0.5) CC.turn(E, face + (rnd() - 0.5) * 2.4); else { CC.turn(E, face); CC.pulse(E, "presLapels", 0.9); }
      if (t > 40 && said < 1) { said = 1; CC.say(E, v.kind ? "Take your time. It's a beautiful house." : "It's fine, I can wait."); } else if (t > 72 && said < 2) { said = 2; CC.say(E, "Did anybody tell @him I'm here?"); if (v.host && CC.fit(v.host)) { yield 2.6; CC.say(v.host, "@He knows, Ambassador."); } }
    }
    v.st = "left"; CC.mood(E, "angry"); CC.say(E, "Tell @him I was here."); yield 2; return false;
  }
  // to arm's length, wherever you are standing, and a hand
  function* greet(v, E) {
    for (let i = 0; i < 3 && !CC.near(E.p.pos, 1.25); i++) {
      const q = CC.beside(P().pos, E.p.pos, E.p.pos.y || 0); if (!q) break; yield* CC.walkS(E, q); if (!CC.fit(E)) return false;
    }
    CC.turn(E, P().pos); CC.say(E, "Mr. President."); yield 0.5; if (v.host && CC.fit(v.host)) CC.turn(v.host, P().pos);
    if (v.kind || v.e.like > 0.3) { if (CC.near(E.p.pos, 1.6)) { v.flash = 4; CC.mood(E, v.kind ? "smile" : "stern", 8); yield* CC.byHand(function (end) { CC.shake(E.p, P(), { end: end }); }); } } else { CC.pose(E, "foldarms"); CC.mood(E, "angry", 9); yield 1; }
    return CC.fit(E);
  }
  function* talk(v, E) {
    const Q = v.ask, stay = function () { return CC.fit(E) && CC.near(E.p.pos, 7); };
    yield* CC.sayS(E, hello(v), 0.3); if (!stay()) return;
    if (v.kind && v.aide && v.host) handOver(v);
    CC.pose(E, null); const r = yield* CC.askS(E.name, Q.line, [{ id: "yes", dir: "left", label: Q.yes }, { id: "no", dir: "right", label: "Not today" }], E.p, stay, 60);
    if (!CC.fit(E)) return; if (!r) { v.st = "walked"; v.e.said = { k: Q.k, ans: "no" }; CC.say(E, "I see. Good day, Mr. President."); yield 1.6; return; }
    const res = r === "yes" ? PG.submit(Object.assign({}, Q.act)) || { ok: false } : null; v.e.said = { k: Q.k, ans: res && res.ok ? "yes" : "no" }; v.st = "done"; v.got = !!(res && res.ok);
    if (v.got) {
      v.e.like = Math.min(1, v.e.like + 0.25); CC.mood(E, "smile", 8); v.flash = 3;
      yield* CC.sayS(E, CC.vary("envoy:yes", ["That's great news, sir. I can't wait to call home. Thank you.", "I had a whole speech prepared, sir. I guess I don't need it. Thank you!", "I didn't think you'd say yes, sir. Thank you."]));
      if (CC.near(E.p.pos, 1.6) && CC.fit(E)) yield* CC.byHand(function (end) { CC.shake(E.p, P(), { end: end }); });
    } else {
      v.e.like = Math.max(0, v.e.like - 0.15); if (!v.kind) CC.mood(E, "angry", 7);
      yield* CC.sayS(E, res ? "I know your hands are tied, sir. I'll tell them you tried." : !v.kind && v.e.like < 0.3 ? "Then we'll have to respond, sir. I'm sorry." : CC.vary("envoy:no", ["Okay. I'll tell them you listened, sir.", "Okay. Then I'll ask again in a few months, sir.", "I understand. I had to ask, sir."]));
    }
  }
  // the red folder, from his man to yours, while the two of you are looking elsewhere
  function handOver(v) {
    CC.run(function* () {
      const A = v.aide, D = v.host; yield [function () { return D.st !== "walk"; }, 20]; if (!CC.fit(A) || !CC.fit(D) || !CC.holding(A.p)) return; const q = CC.beside(D.p.pos, A.p.pos, D.p.pos.y || 0);
      if (!q || !(yield* CC.walkS(A, q)) || !CC.fit(D) || CC.hyp(A.p.pos, D.p.pos) > 1.4) return; CC.turn(A, D.p.pos); CC.turn(D, A.p.pos); yield 0.5;
      yield* CC.byHand(function (end) { CC.give(A.p, D.p, { end: end }); }); if (CC.fit(A)) CC.say(A, "If you could sign both copies, please."); yield 1.4; if (CC.fit(D)) CC.turn(D, P().pos);
    }, { name: "visit papers", keep: function () { return V === v; } });
  }
  // he goes the way he came; the papers have what the hall saw
  function over(v, why) {
    if (V === v) V = null; const E = v.e.A, of = cname(v.id); let i = 0;
    for (const A of [E, v.aide].concat(v.lens)) if (A && CC.live(A)) { const wait = why ? 0 : i++ * 0.8; if (why) A.pace = 2.6; CC.run(function* () { yield wait; if (!CC.live(A)) return; CC.pose(A, null); CC.go(A, "visit"); }, { name: "visit out" }); }
    const D = v.host; if (D && D.busy === "visit") D.busy = null;                        // (what he was given goes back to his desk with him)
    if (E.dead) { print("The ambassador of " + of + " dies at the White House"); return; }
    if (v.st === "left" || v.st === "walked") {
      v.e.like = Math.max(0, v.e.like - 0.2); if (v.st === "left") v.e.said = { k: null, ans: "left" };
      print(v.st === "left" ? "The ambassador of " + of + " leaves the White House after waiting for the President" : "President snubs the ambassador of " + of); return;
    }
    if (v.st !== "done") return;
    print(v.got ? v.ask.news + of : v.kind ? "President shakes hands with the ambassador of " + of : "The ambassador of " + of + " leaves the White House empty-handed");
    if (D) D.faith = Math.max(0, Math.min(1, D.faith + (v.got ? 0.02 : -0.01)));
  }

  // ================================================================ THE CLOCK
  // what has happened between you and them since he last looked
  function look() {
    const S = W(), M = PG.me(); let top = MEM.n;
    if (top < 0) { for (const e of S.log) if (e.n > top) top = e.n; MEM.n = Math.max(0, top); return; }
    for (const e of S.log) {
      if (e.n <= MEM.n) continue; if (e.n > top) top = e.n; if (!WHY[e.k] || e.t == null || (e.c !== M && e.t !== M)) continue;
      if ((e.k === "tariff" && !(e.v > 0)) || (WHY[e.k] < WHY.deal && e.c !== M)) continue;          // (his own country's tariffs are not his complaint)
      if (!MEM.next || WHY[e.k] >= WHY[MEM.next.why]) MEM.next = { id: e.c === M ? e.t : e.c, why: e.k, day: S.day };
    }
    MEM.n = top;
  }
  let tick = 3;
  CBZ.onUpdate(41.89, function (dt) {
    if ((tick -= dt || 0) > 0) return; tick = 2; if (!CC.playing() || !CC.seated() || !W() || !me()) return; look();
    if (V) { if (V.st === "word" && (CBZ.now || 0) > V.till) V = null; return; }
    const N = MEM.next, h = hour(); if (!N) return; const T = W().c[N.id], S = W();
    if (!T || !T.alive || me().war.indexOf(N.id) >= 0 || S.day - N.day > 400) { MEM.next = null; return; }
    if (h < 9.5 || h > 18 || (CBZ.now || 0) - MEM.last < GAP * 1000 || !CC.quiet() || CC.busy() || CC.taken()) return;
    MEM.next = null; call(N.id, N.why);
  });

  CBZ.presVisit = {
    on: function () { return !!(V && V.st !== "word"); },
    state: function () { return V ? { st: V.st, who: V.e.A.name, of: W().c[V.id].name, why: V.why, ask: V.ask && V.ask.k, up: !!V.up, host: !!V.host, lens: V.lens.length, like: V.e.like } : null; },
    _call: call, _stop: function () { if (V && V.task) V.task.stop("stopped"); V = null; },
  };
})();

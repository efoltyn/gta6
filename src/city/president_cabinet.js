/* ============================================================
   city/president_cabinet.js — THE CABINET MEETS. (the President game)

   The Cabinet Room had a table with twenty chairs and nobody ever sat on one.
   At eleven on the first morning, at half past nine after that, or when you
   tell the Chief to call them, the men and women whose names are on your
   cabinet page come through the wing's door with their folders, find their
   chairs, open what they brought and wait. They get to their feet when you
   walk in and sit when you do.

   WHAT THEY SAY is the country as it stands (president/world.js): the war you
   are in and what it costs, the yield on your bonds, the streets, the prices,
   the neighbor who hates you. Whoever owns the matter puts it; whoever loses
   by it cuts in before he has finished. Who that is, and how hard, is his
   own numbers: a hawk wants the push, a man at 30 loyalty does not hide it.
   You decide. The one you went with writes it down, the other folds his arms,
   and it is an order like any other (CBZ.presGame.submit).

   START WITHOUT ME and the Vice President takes them through it; what they
   settle on comes to your desk as folders to sign. Two of them stay behind in
   the lobby and say what they did not say at the table, until they see you.

   PUBLIC  CBZ.presCabinet = { call(why), holds(role), state(), log(), _now() }
   LOAD: after city/president_body.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presCabinet) return;
  const PG = CBZ.presGame, Pz = function () { return CBZ.presidency || null; }, PS = function () { return CBZ.presidentStaff || null; }, PO = function () { return CBZ.presidentOffice || null; };
  const W = function () { return PG.state(); }, me = function () { const S = W(); return S ? S.c[PG.me()] : null; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const pct = function (v) { return (Math.round(v * 10) / 10).toString().replace(/\.0$/, ""); };
  const cname = function (id) { return CC.named(W().c[id]); };

  // ---- the room, measured off the house itself
  let RM = null;
  function room() {
    if (RM) return RM;
    const r = CC.room("cabinetroom"), t = r && r.landmarks.cabinetTable, lob = r && r.landmarks.lobby; if (!t) return null;
    const S = CC.seats(t.x - 5.2, t.x + 5.2, t.z - 2, t.z + 2, r.floorY); if (S.length < 10) return null;
    const row = function (sg) { return S.filter(function (s) { return (s.z - t.z) * sg > 0.5; }).sort(function (a, b) { return a.x - b.x; }); };
    const A = row(-1), B = row(1), mid = function (L) { let k = 0; for (let i = 1; i < L.length; i++) if (Math.abs(L[i].x - t.x - 0.1) < Math.abs(L[k].x - t.x - 0.1)) k = i; return k; };
    let top = r.floorY + 0.76; const O = PO();
    try { const L = O.colsNear(t.x - 3, t.x + 3, t.z - 1, t.z + 1); for (const c of L) if (c && c.y1 != null && c.minX < t.x && c.maxX > t.x && c.minZ < t.z && c.maxZ > t.z && c.y1 > r.floorY + 0.5 && c.y1 < r.floorY + 1.0) top = c.y1; } catch (e) {}
    return (RM = { r: r, t: { x: t.x, y: r.floorY, z: t.z }, A: A, B: B, a0: mid(A), b0: mid(B), lobby: { x: lob.x, y: r.floorY, z: lob.z }, y: r.floorY, top: top });
  }
  function inside(p, pad) { const R = room(); if (!R || !p) return false; const w = R.r.w / 2 + (pad || 0), d = R.r.d / 2 + (pad || 0); return Math.abs(p.x - R.r.x) < w && Math.abs(p.z - R.r.z) < d && Math.abs((p.y || 0) - R.y) < 2; }
  function outside() { const s = Pz() && Pz().site ? Pz().site() : null, d = s && s.security && s.security.doors ? s.security.doors.wing : null; return d ? { x: d.x - d.nx * 5.2, y: 0.1, z: d.z - d.nz * 5.2 } : null; }

  // ---- who sits there. role: the world's word for the post; post: the Mansion's
  const POSTS = [
    { key: "vp", post: "vp", title: "Vice President", row: "B", at: 0, own: true },
    { key: "chief", post: "chief", title: "Chief of Staff", row: "B", at: 1, own: true },
    { key: "general", role: "general", post: "general", title: "General", job: "military general", archetype: "military", row: "A", at: 1 },
    { key: "treasury", role: "treasury", post: "treasury", title: "Treasury Secretary", row: "A", at: -1 },
    { key: "security", role: "security", post: "bureau", title: "Security Chief", row: "B", at: -1 },
    { key: "bank", role: "bank", title: "Central Bank Governor", row: "A", at: -2 },
    { key: "trade", role: "trade", title: "Trade Representative", row: "B", at: -2 },
  ];
  function record(P) {
    const c = me(); if (!c) return null; const cab = Pz() ? Pz().cabinet() : {};
    if (P.role && c.cab[P.role]) { const w = c.cab[P.role], h = P.post && cab[P.post]; if (h && h.dead) return null; return { name: w.name, gender: h ? h.gender : hash(w.name) < 0.5 ? "f" : "m", loyalty: w.loyalty, hawk: w.hawk, ambition: w.ambition }; }
    const h = P.post && cab[P.post]; return h && !h.dead ? { name: h.name, gender: h.gender, loyalty: h.loyalty, hawk: 0.5, ambition: P.key === "vp" ? 0.7 : 0.4 } : null;
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; }

  /* ---- THE AGENDA. Every line is read off the world as it is this minute. An item:
     { k, w (how much it presses), who, fact, want, cut (the same, broken off), a: {label, act},
       con: who loses by it, no (what he says), b: {label, act}, third: [who, line], bad: what comes back if it fails } */
  function agenda() {
    const S = W(), c = me(), L = []; if (!c) return L;
    const add = function (k, w, o) { if (w > 0) { const last = MEM.day[k]; if (last != null && S.day - last < 45) w *= 0.35; o.k = k; o.w = w; L.push(o); } };
    const open = {}; for (const m of c.matters) open[m.kind] = 1;
    if (c.war.length) {
      const t = c.war[0], T = S.c[t], att = c.posture[t] === "attack", days = Math.max(1, c.warDays | 0);
      const back = T && T.div > 0 ? c.div / Math.max(0.2, T.div) : 1;
      add("war", 9, { who: "general", fact: "Day " + days + " of the war with " + cname(t) + ". " + (back > 1.3 ? "We have the numbers." : back > 0.8 ? "Neither of us can move the other." : "They have more men than we do."),
        want: att ? "Keep the pressure on. They break before we do." : "Let me push. We take ground every week we stop waiting.", cut: att ? "Keep the pressure on. They break" : "Let me push. We take ground",
        a: { label: "Push forward", act: { type: "posture", t: t, v: "attack" } }, con: "treasury", no: "It costs more every day than the ground is worth. Offer them peace.", b: { label: "Offer peace", act: { type: "peace", t: t }, bad: "They said no to it, sir." }, third: ["security", "Their families are calling my office. All of them."] });
    }
    if (c.unrest > 18 && !open.unrest) add("unrest", 2 + c.unrest / 10, { who: "security", fact: "They were in the streets again last night. It is not only students now.", want: "I can clear every square in a night. Say the word.", cut: "I can clear every square",
      a: { label: "Clear the squares", act: { type: "crackdown" } }, con: "vp", no: "And see it on every front page in the world? Let them march. Let them talk.", b: { label: "Let them march", act: { type: "freePress" } }, third: ["general", "My soldiers are not policemen, sir."] });
    const def = c.gdp > 0 ? c.deficit / c.gdp * 100 : 0;
    if (c.yld > 5.2 || def > 3.5) add("money", 2 + Math.max(0, c.yld - 4) + Math.max(0, def - 3) * 0.6, { who: "treasury", fact: "We borrow at " + pct(c.yld) + " percent. " + (def > 0.2 ? "We spend " + pct(def) + " percent of the economy more than we take in." : "It was lower last year."),
      want: "Two points on taxes and the markets leave us alone.", cut: "Two points on taxes and",
      a: { label: "Raise taxes", act: { type: "tax", v: Math.round(c.tax) + 2 } }, con: "chief", no: "You raise taxes and you can read the polls yourself. Cut something nobody sees.", b: { label: "Cut spending", act: { type: "budget", k: c.budget.infra > 1.2 ? "infra" : "industry", v: Math.max(0, (c.budget.infra > 1.2 ? c.budget.infra : c.budget.industry) - 0.5) } }, third: ["bank", "The markets open whether we decide or not."] });
    if (c.infl > 4) add("prices", 1.5 + (c.infl - 3) * 0.7, { who: "bank", fact: "Prices are up " + pct(c.infl) + " percent on the year. Money costs " + pct(c.rate) + ".", want: "I want another point on the rate. It hurts and it works.", cut: "I want another point on the rate. It",
      a: { label: "Raise the rate", act: { type: "rate", v: c.rate + 1, free: 1 } }, con: "treasury", no: "Every point is more on our own debt. Leave it where it is.", b: { label: "Leave the rate", act: { type: "noop" } }, third: ["trade", "Factories are closing at this rate already."] });
    let foe = null, fr = -20; for (const o of S.c) if (o.alive && o.id !== c.id && c.war.indexOf(o.id) < 0 && o.gdp > c.gdp * 0.04 && S.rel[c.id][o.id] < fr && !(c.tariffs[o.id] && (c.tariffs[o.id].all || 0) >= 0.2)) { fr = S.rel[c.id][o.id]; foe = o; }
    if (foe) { const has = c.tariffs[foe.id] && c.tariffs[foe.id].all || 0; add("trade", 2.4 + Math.min(1.5, -fr / 60), { who: "trade", fact: cap(cname(foe.id)) + (foe.tariffs[c.id] ? " taxes what we sell them. We " + (has ? "tax too little back." : "let theirs in free.") : " sells here what our own people used to make."),
      want: "Put " + (has ? "twenty" : "ten") + " percent on all of it. They need us more.", cut: "Put " + (has ? "twenty" : "ten") + " percent on all of it. They",
      a: { label: "Tax their goods", act: { type: "tariff", t: foe.id, good: "all", v: has ? 0.2 : 0.1 } }, con: "bank", no: "Our own shops pay that, not them. Prices go up by spring.", b: { label: "Leave it alone", act: { type: "noop" } }, third: ["chief", "It plays well where we need it to play well."] }); }
    let pal = null, pr = 30; for (const o of S.c) if (o.alive && o.id !== c.id && c.war.indexOf(o.id) < 0 && c.deals.indexOf(o.id) < 0 && c.sanctions.indexOf(o.id) < 0 && o.gdp > c.gdp * 0.03 && S.rel[c.id][o.id] > pr) { pr = S.rel[c.id][o.id]; pal = o; }
    if (pal) add("deal", 1.7, { who: "trade", fact: cap(cname(pal.id)) + " would sign a trade deal this week. I have the paper here.", want: "It opens their market to us. I say sign it.", cut: "It opens their market to us. I",
      a: { label: "Sign the deal", act: { type: "deal", t: pal.id }, bad: "They backed out, sir. This morning." }, con: "security", no: "It opens ours to them too. Every crate of it.", b: { label: "Not this year", act: { type: "noop" } }, third: ["treasury", "I'd take the money."] });
    if (c.approval < 48) add("polls", 1.5 + (48 - c.approval) / 9, { who: "chief", fact: "You are at " + Math.round(c.approval) + " in the polls." + (c.elections && c.nextElection > S.day ? " They vote in " + Math.max(1, Math.round((c.nextElection - S.day) / 30)) + " months." : ""), want: "Put something in their hands. Half a point more on welfare.", cut: "Put something in their hands. Half",
      a: { label: "Raise welfare", act: { type: "budget", k: "welfare", v: c.budget.welfare + 0.5 } }, con: "treasury", no: "With what money? There is no money.", b: { label: "Keep the money", act: { type: "noop" } }, third: ["vp", "People remember who fed them."] });
    if (c.budget.missile < 0.6 && c.gdp > 300) add("shield", 1.1, { who: "general", fact: "If somebody fires at us tonight we stop about " + Math.round((c.md || 0) * 100) + " in a hundred.", want: "I want a real shield. It takes money and it takes years.", cut: "I want a real shield. It takes",
      a: { label: "Build the shield", act: { type: "budget", k: "missile", v: c.budget.missile + 0.4 } }, con: "vp", no: "Nobody is firing at us. Put it in the schools.", b: { label: "Fund research", act: { type: "budget", k: "research", v: c.budget.research + 0.2 } }, third: ["security", "Nobody was firing at anybody, until they were."] });
    add("roads", 0.9, { who: "treasury", fact: "The books hold. We have room for one thing this quarter.", want: "Roads and bridges. It pays for itself in ten years.", cut: "Roads and bridges. It pays",
      a: { label: "Fix the roads", act: { type: "budget", k: "infra", v: c.budget.infra + 0.3 } }, con: "general", no: "The army has trucks older than its drivers.", b: { label: "Fund the army", act: { type: "budget", k: "military", v: c.budget.military + 0.3 } }, third: ["trade", "Whatever it is, buy it here."] });
    L.sort(function (a, b) { return b.w - a.w; });
    return L.slice(0, 3);
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  const MEM = { day: {}, met: null, asked: null, sulk: null };

  // ================================================================ the hour
  let M = null;                          // { task, at: {key: A}, st, items, you, props, off }
  const holds = function (role) { if (M && M.lent[role]) return true; const h = GIVEBACK[role]; return !!h && CC.playing() && !(CC.unseen(h) || (GIVEBACK[role] = null)); };
  const GIVEBACK = {};
  function invite(why) {
    if (MEM.asked === today() && !why) return false; const O = PO(), R = room(); if (!O || !R || M) return false;
    MEM.asked = today();
    const ask = function (V) {
      O.offer({ id: "house:cabinet:" + today() + (why || ""), topic: "schedule", via: "aide", urgent: true, who: { name: V ? V.name : "Your aide", role: "aide" }, body: V && V.p || undefined, expires: 90,
        line: "The cabinet is coming in downstairs, sir. They start when you sit down.", yes: { label: "On my way", reply: "I'll tell them, sir.", run: function () { begin(true); } }, no: { label: "Start without me", reply: "I'll let the Vice President know.", run: function () { begin(false); } } });
    };
    if (CBZ.presWing && CC.here()) CBZ.presWing.fetch(ask); else ask(null);
    return true;
  }
  // yes: you are coming down; else the Vice President has the chair
  function begin(you) {
    if (M || !room() || !CC.quiet()) return false;
    MEM.met = today();
    const items = agenda(); if (!items.length) return false;
    if (!you && !close(34)) { settle(items, true); return true; }           // (nobody is near enough to see or hear it: it is held all the same)
    M = { st: "gather", you: !!you, promised: !!you, at: {}, lent: {}, items: items, props: [], left: [], hot: null, t0: 0, spots: [] };
    M.task = CC.run(meeting, { name: "cabinet", keep: function () { return CC.quiet(); }, off: over });
    return true;
  }
  const close = function (r) { const R = room(); return CC.near(R.t, r, 7); };

  function summon(P, i) {
    const R = room(), rec = record(P); if (!rec) return null;
    const L = P.row === "A" ? R.A : R.B, seat = L[(P.row === "A" ? R.a0 : R.b0) + P.at]; if (!seat) return null;
    const A = CC.hire({ key: "cab-" + P.key, name: rec.name, gender: rec.gender, title: P.title, job: P.job || P.title.toLowerCase(), archetype: P.archetype || "professional", wealth: 0.8 });
    A.P = P; A.rec = rec; A.chair = seat; A.hot = Math.max(0, Math.min(1, 0.25 + rec.hawk * 0.4 + (50 - rec.loyalty) / 70));
    if (P.own) {                              // the two who live in the wing walk down on their own feet
      const p = PS() && PS().lend ? PS().lend(P.post) : null; if (!p) return null;
      A.home = { x: p.pos.x, y: p.pos.y || 0, z: p.pos.z, face: p.group.rotation.y }; CC.adopt(A, p); A.p.controlled = true; p.staffPost = null; return A;
    }
    if (P.post && Pz() && Pz().officers && Pz().officers()[P.post]) { M.lent[P.post] = 1; if (!Pz().lendOfficer(P.post)) { delete M.lent[P.post]; return null; } }
    if (P.post) M.lent[P.post] = 1;
    A.wire = null; A.died = function () { if (P.role) { try { const h = P.post && Pz().cabinetRecord(P.post); if (h) h.dead = true; if (P.post && Pz().emit) Pz().emit("cabinet-death", { role: P.post, name: rec.name }); } catch (e) {} PG.submit({ type: "fire", role: P.role }); } };
    const o = outside(), a = (i % 3) * 0.9 - 0.9, lob = R.lobby; A.from = [{ x: lob.x, y: R.y, z: lob.z + a }, { x: lob.x + 1.0, y: R.y, z: lob.z + a }]; if (o) A.from.push({ x: o.x + a, y: 0.1, z: o.z + 0.6 * i });
    return A;
  }
  // he puts his folder down before him and opens it
  function* settleIn(A) {
    if (!(yield* CC.sitS(A, A.chair, { table: room().top }))) return false;
    unfold(A); return true;
  }
  function unfold(A) {
    const R = room(), s = A.chair, F = { x: Math.sin(s.face), z: Math.cos(s.face) }, at = { x: s.x + F.x * 0.60, y: R.top, z: s.z + F.z * 0.60 };
    const open = function () { if (!M || A.file) return; A.file = CC.put("open", at, s.face + Math.PI); M.props.push(A.file); };
    if (CC.holding(A.p)) CC.layDown(A.p, at, s.face + Math.PI, { edge: 0.05, touch: open }); else open();
  }
  function fold(A) { if (!A.file) return; const i = M ? M.props.indexOf(A.file) : -1; if (i >= 0) M.props.splice(i, 1); CC.free(A.file); A.file = null; if (CC.live(A)) { CC.sfx("paper", A.p.pos, 0.3); CC.carry(A.p, A.look); } }
  const LOOKS = ["folder", "folder:manila", "folder:red"];

  function* meeting() {
    const R = room(), all = [];
    // they come in as people do: not together, two of them already talking
    for (let i = 0; i < POSTS.length; i++) {
      const A = summon(POSTS[i], i); if (!A) continue; A.look = LOOKS[i % 3]; M.at[A.P.key] = A; all.push(A);
    }
    if (all.length < 3) return;
    M.all = all;
    for (const A of all) {
      CC.run(function* () {
        let n = 0; while (!CC.live(A) && n++ < 40) { if (CC.come(A, A.from)) break; yield 0.7; }
        if (!CC.live(A) || !M) return;
        CC.carry(A.p, A.look); yield all.indexOf(A) * 0.9 * (0.6 + A.hot);
        if (A.P.key === "treasury" || A.P.key === "trade") {                     // (a word by the end of the table first)
          const k = A.P.key === "trade" ? 1 : -1, q = { x: R.t.x + 5.9, y: R.y, z: R.t.z + k * 0.52 }; q.face = k > 0 ? Math.PI : 0;
          if (PO().standableAt(q.x, q.z, R.y, 0.3) && (yield* CC.walkS(A, q))) { yield 0.6; if (A.P.key === "treasury") CC.say(A, "Did you see the number this morning?"); else { yield 2.6; CC.say(A, "I saw it. Say nothing yet."); } yield 3.4; }
        }
        if (M && CC.fit(A)) A.in = yield* settleIn(A); else A.in = false;
      }, { name: "seat:" + A.P.key, keep: function () { return !!M && M.st !== "over"; } });
    }
    // you come down, or you do not
    const T0 = 150; let t = 0, rose = false, here = false;
    M.st = "wait";
    while (t < T0) {
      yield 0.25; t += 0.25;
      const P = CBZ.player.pos, inn = inside(P, 0.4), sat = !!(CBZ.player._propSeat && inside(CBZ.player._propSeat, 0.4)), ready = all.filter(function (A) { return A.st === "sit"; }).length;
      if (!M.you && t > 16 && ready >= Math.min(4, all.length - 1)) break;
      if (inn && !here) { here = true; M.you = true; }
      if (inn && !rose && ready >= 2) { rose = true; yield* rise(all); }
      if (sat && ready >= Math.min(3, all.length)) break;
      if (rose && M.standing && (sat || t - M.standing > 7)) sitAll(all);
      if (inn && M.standAt == null) M.standAt = t; if (inn && t - M.standAt > 26 && ready >= 3) break;        // (you take it on your feet)
      if (rose === false && here && !inn) here = false;
    }
    sitAll(all); yield [function () { return all.filter(function (A) { return A.st === "sit"; }).length >= Math.min(3, all.length); }, 14];
    M.st = "talk"; M.you = inside(CBZ.player.pos, 1.2);
    const V = M.at.vp, C = M.at.chief || V, lead = M.you ? C : V || C;
    if (lead) yield* CC.sayS(lead, M.you ? "Everybody is here, Mr. President. I'll keep them short." : M.promised ? CC.vary("late", ["He isn't coming. Let's start.", "We have waited long enough. Let's start."]) : "The President asked us to start. Let's be quick.");
    let left = 0;
    for (let i = 0; i < M.items.length; i++) {
      const I = M.items[i];
      if (M.you && !inside(CBZ.player.pos, 3)) { left += 1; if (left === 1 && C) { yield* CC.sayS(C, "We'll send the rest up to him."); M.you = false; } }
      yield* item(I, all); if (I.done == null) M.left.push(I);
      yield 1.0;
    }
    M.st = "close";
    if (M.left.length) settle(M.left, false);
    if (M.you && C && CC.fit(C)) yield* CC.sayS(C, "That is everything, Mr. President."); else if (V && CC.fit(V)) yield* CC.sayS(V, "Thank you. That's all.");
    yield* leave(all);
  }
  function* rise(all) {
    M.standing = M.task.t; const sat = all.filter(function (A) { return A.st === "sit"; });
    for (const A of sat) { CC.stand(A); A.up = true; yield 0.10 + 0.22 * hash(A.name + "up"); }
    const V = M.at.chief || M.at.vp || sat[0]; if (V) CC.say(V, "Mr. President."); yield 0.8;
    for (const A of sat) if (CC.live(A)) CC.turn(A, CBZ.player.pos);
  }
  function sitAll(all) {
    if (!M || !M.standing) return; M.standing = 0;
    for (const A of all) if (A.up) { A.up = false; CC.sit(A, A.chair, null, { table: room().top }); }
  }

  // ---- one matter: put, cut into, taken up by a third, decided
  function* item(I, all) {
    const A = M.at[I.who], B = M.at[I.con], C = M.at[I.third[0]], L = M.at.chief || M.at.vp;
    if (!A || !CC.fit(A) || A.st !== "sit") { return; }
    MEM.day[I.k] = W().day;
    listen(all, A); CC.pose(A, "presRead"); yield 0.5; CC.say(A, I.fact); yield 1.4; CC.pose(A, "presTable"); yield Math.max(0.6, CC.talkT(I.fact) - 1.2);
    const can = B && CC.fit(B) && B.st === "sit", rude = can && (B.hot > 0.42 || B.rec.loyalty < 45);
    if (rude) {
      // he does not wait for the end of it
      CC.say(A, I.cut + "..."); yield CC.talkT(I.cut) * 0.72; CC.pulse(B, "presSlap", 0.45); yield 0.35; CC.sfx("thud", B.p.pos, 0.28); CC.pose(B, "presTable"); mood(B, "angry"); CC.say(B, I.no); listen(all, B); yield CC.talkT(I.no) + 0.3;
      CC.say(A, B.rec.loyalty < 40 ? "Let me finish." : "I was not done."); mood(A, "angry"); yield 2.0;
    } else {
      yield* CC.sayS(A, I.want, 0.4); if (can) { listen(all, B); CC.pose(B, "presTable"); yield* CC.sayS(B, "With respect. " + I.no, 0.3); }
    }
    if (C && CC.fit(C) && C.st === "sit" && C !== A && C !== B) { listen(all, C); yield* CC.sayS(C, I.third[1], 0.2); }
    if (!M.you) {
      // no President in the room: they go with whoever is stronger, and it still needs a name under it
      const pro = A.rec.loyalty * 0.5 + 30 * A.rec.ambition, con = can ? B.rec.loyalty * 0.5 + 30 * B.rec.ambition : 0; I.lean = pro >= con ? "a" : "b"; const V = M.at.vp; if (V && CC.fit(V) && V !== A) yield* CC.sayS(V, I.lean === "a" ? "Write it up. He can sign it." : "Then we leave it at that."); write(I.lean === "a" ? A : B || A); return;
    }
    // it is yours
    yield [function () { return !CC.busy(); }, 20];
    for (const q of all) if (q.st === "sit" && CC.fit(q)) CC.pose(q, "presTable");
    const UI = CBZ.campaignUI, asker = L && L !== A && CC.fit(L) ? L : A; let ans = null, open = true;
    if (!UI || !UI.say) { I.done = "none"; return; }
    let pr = null; try { pr = UI.say(asker.name, "What do we do, sir?", [{ id: "a", dir: "left", label: I.a.label }, { id: "b", dir: "right", label: I.b.label }, { id: "later", dir: "down", label: "Not today" }], { actor: asker.p, timeout: false }); } catch (e) { pr = null; }
    if (!pr || !pr.then) return; M.asking = true;
    pr.then(function (r) { ans = r || "none"; open = false; if (M) M.asking = false; });
    yield [function () { return !open || !inside(CBZ.player.pos, 3.5); }, 45];
    if (open) { if (UI.clearDialogue) { try { UI.clearDialogue(); } catch (e) {} } return; }        // (you got up and went: it comes to your desk)
    if (ans !== "a" && ans !== "b") { I.done = "later"; yield* CC.sayS(asker, "Then it keeps, sir."); return; }
    I.done = ans; const O = ans === "a" ? I.a : I.b, r = PG.submit(Object.assign({}, O.act)) || { ok: false };
    const won = ans === "a" ? A : B || A, lost = ans === "a" ? B : A;
    if (!r.ok) { yield* CC.sayS(won, r.why === "refused" ? "I won't put my name to it, sir." : O.bad || "It can't be done today, sir."); if (r.why === "refused") mood(won, "angry"); return; }
    write(won); mood(won, "smile"); CC.say(won, won.rec.loyalty < 40 ? "About time." : "Yes, Mr. President."); nudge(won, 2);
    if (lost && CC.fit(lost) && lost !== won) {
      yield 1.2; nudge(lost, -3); M.lost = lost; CC.pose(lost, "foldarms"); lost.sulk = true; mood(lost, "stern");
      if (lost.hot > 0.5) { yield 0.6; CC.say(lost, lost.rec.loyalty < 35 ? "Remember who told you no." : "For the record, I was against it."); yield 2.4; }
    }
    yield 1.2;
  }
  // who is not talking: some write, one holds his chin, the one who lost keeps his arms folded
  function listen(all, spk) {
    let i = 0; for (const q of all) {
      i++; if (q === spk || q.st !== "sit" || !CC.fit(q) || q.sulk) continue; const h = hash(q.name + (M.task.t | 0) + i);
      CC.pose(q, h < 0.24 ? "presWrite" : h < 0.42 ? "presChin" : h < 0.55 ? "presRead" : h < 0.66 ? "foldarms" : "presTable");
    }
  }
  function write(A) { if (A && A.st === "sit" && CC.fit(A)) CC.pose(A, "presWrite"); }
  function mood(A, m) { try { if (CBZ.faceMood && A.p.char) CBZ.faceMood(A.p.char, m, 1, 5200); } catch (e) {} }
  function nudge(A, d) { if (A && A.P && A.P.post && PS() && PS().nudge) { try { PS().nudge(A.P.post, d); } catch (e) {} } }

  // ---- they take their folders and go; two of them stop in the lobby
  function* leave(all) {
    M.st = "leave"; const R = room(), sat = all.filter(function (A) { return A.st === "sit"; });
    for (const A of sat) { fold(A); CC.stand(A); yield 0.18 + 0.3 * hash(A.name + "go"); }
    yield 1.4;
    const guests = all.filter(function (A) { return !A.P.own && CC.fit(A); }), two = [];
    const L = M.lost && guests.indexOf(M.lost) >= 0 ? M.lost : null;
    if (L) { two.push(L); const o = guests.filter(function (A) { return A !== L; }).sort(function (a, b) { return a.rec.loyalty - b.rec.loyalty; })[0]; if (o) two.push(o); }
    for (const A of all) {
      if (!CC.fit(A)) continue;
      if (A.P.own) { home(A); yield 0.5; continue; }
      if (two.indexOf(A) >= 0 && two.length === 2) continue;
      if (hash(A.name + today()) < 0.3) CC.pulse(A, "presLapels", 0.8);
      out(A); yield 0.9;
    }
    if (two.length === 2) yield* whisper(two[0], two[1], R);
  }
  function out(A) { A.done = true; CC.go(A, "cabinet"); }
  function home(A) {
    A.done = true; const p = A.p, h = A.home, post = A.P.post, fin = function () { CC.drop(p); CC.release(A); if (PS() && PS().takeBack) PS().takeBack(post, p); };
    if (post === "vp") { fin(); return; } if (!CC.walk(A, h, fin)) { if (A.p) fin(); }
  }
  /* WHAT THEY SAY WHEN THEY THINK YOU ARE GONE */
  function* whisper(A, B, R) {
    const q = [{ x: R.lobby.x - 1.4, y: R.y, z: R.lobby.z - 0.42, face: 0 }, { x: R.lobby.x - 1.4, y: R.y, z: R.lobby.z + 0.42, face: Math.PI }];
    CC.walk(A, q[0]); yield* CC.walkS(B, q[1]); yield [function () { return A.st !== "walk"; }, 12];
    const bitter = A.rec.loyalty < 55, L = bitter ? [[A, "He didn't hear a word I said."], [B, B.rec.loyalty < 50 ? "He never does. Give it a month." : "Careful. These walls."], [A, A.rec.ambition > 0.55 ? "In a month I may not be the one leaving." : "I'm tired of being careful."]]
      : [[A, "I lost that one."], [B, "You'll win the next."], [A, "He listened, at least."]];
    if (!CC.fit(A) || !CC.fit(B)) return;
    for (const l of L) {
      if (CC.near(A.p.pos, 4.2) || (inside(CBZ.player.pos, 0) && CC.near(A.p.pos, 6))) break;
      if (!CC.fit(l[0])) return; CC.say(l[0], l[1]); yield CC.talkT(l[1]) + 0.5;
    }
    if (CC.near(A.p.pos, 5.5)) { CC.turn(A, CBZ.player.pos); CC.turn(B, CBZ.player.pos); yield 0.5; CC.say(B, "Mr. President."); CC.pulse(A, "presTug", 0.7); yield 2.0; }
    out(A); yield 0.7; out(B);
  }

  // ---- what was settled without you comes up as paper
  function settle(items, off) {
    const O = PO(), S = W(); if (!O) return; let n = 0;
    for (const I of items) {
      if (I.done != null) continue; I.done = "paper"; if (I.lean == null) I.lean = "a"; const pick = I.lean === "a" ? I.a : I.b, P = POSTS.find(function (p) { return p.key === (I.lean === "a" ? I.who : I.con); }), rec = P && record(P);
      if (pick.act.type === "noop" || !rec || n >= 2) continue; n++; MEM.day[I.k] = S.day;
      O.offer({ id: "house:minute:" + S.day + ":" + I.k, topic: "cabinet", via: "folder", kind: /money|prices|trade|deal|roads/.test(I.k) ? "economy" : "people", who: { name: rec.name, role: P.post || "aide" }, line: "", expires: 400,
        memo: { dept: "Cabinet", subject: pick.label, body: [I.fact, I.lean === "a" ? I.want : I.no], rec: "Sign" }, yes: { label: "Sign", run: function () { PG.submit(Object.assign({}, pick.act)); } }, no: { label: "Send back" } });
    }
    if (off) MEM.sulk = today();
  }

  // however it ends: the table is cleared, nobody is left standing for ever, the borrowed are given back
  function over(why) {
    const m = M; if (!m) return; M = null;
    for (const q of m.props) CC.free(q);
    if (why && m.st === "talk") for (const I of m.items) if (I.done == null) I.done = "lost";
    for (const k in m.at) { const A = m.at[k]; if (!A || A.done || !A.p) continue; A.file = null; if (why) A.pace = 2.7; if (A.st === "sit") CC.stand(A); if (A.P.own) home(A); else out(A); }
    try { const L = Pz().sitRoom() ? Pz().sitRoom().stations : []; for (const r in m.lent) { const s = L.find(function (q) { return q.role === r; }); if (s) GIVEBACK[r] = { x: s.x, y: 0.1, z: s.z }; } } catch (e) {}
    if (why && CBZ.campaignUI && CBZ.campaignUI.clearDialogue && m.asking) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
  }

  // ---- when. (and the Chief will call them whenever you say so)
  let tick = 0, wired = null;
  CBZ.onUpdate(41.9, function (dt) {
    if ((tick -= dt || 0) > 0) return; tick = 1.1; if (!CC.playing() || !W()) return;
    const ch = PS() && PS().bodyOf ? PS().bodyOf("chief") : null;
    if (ch && ch !== wired && CBZ.interactions && CBZ.interactions.registerFor) {
      wired = ch; CBZ.interactions.registerFor(ch, { id: "pres-call-cabinet", prio: 12, campaignSafe: true, label: "Call the cabinet", canShow: function () { return !M && !ch.dead && CC.quiet() && PS().bodyOf("chief") === ch; },
        onSelect: function () { MEM.asked = today(); CC.say(ch, "Right away, sir. Downstairs."); CC.run(function* () { yield 5; begin(true); }, { name: "call" }); } });
    }
    if (M || !CC.quiet() || MEM.met === today() || MEM.asked === today()) return;
    const h = hour(), from = today() === FIRST ? 11 : 9.5; if (h < from || h > from + 5 || CC.busy() || (CBZ.presPresser && CBZ.presPresser.on()) || (CBZ.presSitroom && CBZ.presSitroom.inside())) return; invite();
  });
  const FIRST = today();

  CBZ.presCabinet = { call: function () { return begin(true); }, holds: holds, state: function () { return M ? { st: M.st, you: M.you, items: M.items.map(function (i) { return [i.k, i.done || null]; }), at: Object.keys(M.at).map(function (k) { return [k, M.at[k].st]; }) } : null; },
    room: room, agenda: agenda, inside: inside, meeting: function () { return M; }, _invite: invite, _begin: begin, _stop: function () { if (M) M.task.stop("stopped"); } };
})();

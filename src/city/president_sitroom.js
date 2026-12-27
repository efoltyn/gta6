/* ============================================================
   city/president_sitroom.js — THE WATCH. (the President game)

   The Situation Room had a table for fourteen, a wall of glass with another
   game's numbers on it, and three men standing. This fills it when there is a
   reason to, and empties it when the reason is gone.

   A CRISIS is something in the world's own log with your country in it: a war
   begun, a strike on one of your cities, a ship taken, a coup put down, a bomb.
   A watch officer, two people on the telephones and one who runs between them
   come in and take their places; somebody comes up to fetch you.

   YOU COME IN: they get to their feet, he tells you what is known (every number
   is the world's), points at it on the wall, the General says what he would do,
   and you say what is done. It is an order in the world model.

   IT GOES ON WITHOUT YOU. While the room is open, everything that happens out
   there arrives by telephone: she writes it down, it is carried across to him in
   a red folder, he reads it and says it out loud. Folders and mugs pile up on
   the table. After a day of it they are grey. When it is over he shakes the
   General's hand, they clear the table and go home.

   THE WALL (presidency.js paintBoardNow asks here first) is the world map as it
   stands, the wars and what they have cost, and the last things that happened.

   PUBLIC  CBZ.presSitroom = { on(), state(), paint(board), open(k, foe), _stop() }
   LOAD: after city/president_body.js, city/president_westwing.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presSitroom) return;
  const PG = CBZ.presGame, PO = function () { return CBZ.presidentOffice || null; }, Pz = function () { return CBZ.presidency || null; }, UI = function () { return CBZ.campaignUI || null; };
  const W = function () { return PG.state(); }, me = function () { const S = W(); return S ? S.c[PG.me()] : null; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const rnd = Math.random, pick = function (a) { return a[Math.floor(rnd() * a.length) % a.length]; }, LIGHT = !!CBZ.touchMode, cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const cname = function (id) { return CC.named(W().c[id]); }, place = function (p) { const q = W().p[p]; return q ? q.name : "the coast"; };
  const men = function (n) { n = Math.max(0, Math.round(n)); if (n < 100) return String(n); const k = n < 10000 ? 50 : 1000; return String(Math.round(n / k) * k).replace(/\B(?=(\d{3})+$)/g, ","); };

  // ---- the room, as presidency.js built it
  let RM = null;
  function room() {
    let s = null; try { s = Pz() && Pz().sitRoom ? Pz().sitRoom() : null; } catch (e) { s = null; } if (!s || !s.table) return null; if (RM && RM.src === s.table) return RM;
    const T = s.table, y = s.floorY, ok = function (q, r) { return PO() && PO().standableAt(q.x, q.z, y, r || 0.32); }, first = function (L) { for (const k of L) { const q = T.spot(k[0], k[1]); if (ok(q)) return { x: q.x, y: y, z: q.z }; } return null; };
    const L = CC.seats(s.rect.minX, s.rect.maxX, s.rect.minZ, s.rect.maxZ, y), far = function (q) { let d = 9; for (const o of s.stations) d = Math.min(d, CC.hyp(o, q)); return d; };
    const head = L.slice().sort(function (a, b) { return CC.hyp(a, T.head) - CC.hyp(b, T.head); })[0] || null, C = L.filter(function (q) { return q !== head && !/sofa|bench|arm/.test(String(q.kind)); }).sort(function (a, b) { return far(b) - far(a); }), D = [];
    for (const q of C) if (D.length < 2 && !D.some(function (o) { return CC.hyp(o, q) < 1.3; })) D.push(q);
    const lead = first([[T.len / 2 + 1.25, 2.3], [T.len / 2 + 1.25, -2.3], [T.len / 2 + 0.9, 2.7], [T.len / 2 + 0.9, -2.7], [T.len / 2 + 0.2, 2.7]]), post = first([[-T.len / 2 - 1.2, 1.7], [-T.len / 2 - 1.2, -1.7], [-T.len / 2 - 1.0, 2.4], [-T.len / 2 - 0.9, -2.5]]);
    const F = { x: T.head.x - T.x, z: T.head.z - T.z }, fl = Math.hypot(F.x, F.z) || 1, wall = { x: T.x + F.x / fl * (T.len / 2 + 2.4), y: y + 1.85, z: T.z + F.z / fl * (T.len / 2 + 2.4) };
    RM = { src: T, s: s, y: y, top: y + 0.76, head: head, desks: D, lead: lead || post, post: post || lead, wall: wall, c: { x: T.x, y: y, z: T.z } };
    const S1 = Pz().site ? Pz().site() : null, d = S1 && S1.security && S1.security.doors ? S1.security.doors.main || S1.security.doors.mansion || S1.security.doors.house : null, hall = CC.room("statehall");
    RM.door = s.doorPt ? { x: s.doorPt.x, y: y, z: s.doorPt.z } : null; RM.from = [RM.door, hall ? { x: hall.x, y: hall.floorY, z: hall.z } : null, d ? { x: d.x - d.nx * 5, y: 0.1, z: d.z - d.nz * 5 } : null].filter(Boolean);
    if (RM.lead) RM.lead.face = Math.atan2(T.x - RM.lead.x, T.z - RM.lead.z); if (RM.post) RM.post.face = Math.atan2(T.x - RM.post.x, T.z - RM.post.z);
    return RM;
  }
  const inside = function () { const R = room(), p = CBZ.player && CBZ.player.pos; return !!(R && p && Math.abs(p.y - R.y) < 1.8 && R.s.inRoom(p.x, p.z)); };
  const general = function () { try { const o = Pz().officers(); return o.general && !o.general.dead ? o.general : null; } catch (e) { return null; } };

  // ================================================================ WHAT HAS HAPPENED
  let C = null, SEEN = -1, FEED = []; const MEM = { asked: {}, shut: -99 };
  // one line of it, as he would say it; null: not this room's business
  function told(e) {
    const m = PG.me(), us = e.c === m, them = e.t === m;
    if (e.k === "took") return us ? "We have " + place(e.p) + "." : e.from === m ? "We lost " + place(e.p) + "." : null;
    if (e.k === "strike") return us ? "Our planes hit " + place(e.p) + ". " + (e.lost ? e.lost + (e.lost === 1 ? " is not coming back." : " are not coming back.") : "All of them are coming home.") : them ? cap(cname(e.c)) + " hit " + place(e.p) + ". We got " + (e.lost || "none") + " of " + (e.wing || "them") + "." : null;
    if (e.k === "nuke") return e.stopped ? "It came down in the sea. God help us, it came down in the sea." : them ? place(e.p) + " is gone, sir." : us ? "It went off over " + place(e.p) + "." : cap(cname(e.c)) + " used a bomb on " + place(e.p) + ".";
    if (e.k === "war") return us || them ? cap(cname(us ? e.t : e.c)) + " and us. As of now." : null;
    if (e.k === "peace") return us || them ? "It's signed with " + cname(us ? e.t : e.c) + "." : null;
    if (e.k === "incident") return us || them ? [cap(cname(us ? e.t : e.c)) + " shot at our people on the line.", "We found a spy ring. " + cap(cname(us ? e.t : e.c)) + " pays them.", "They have one of our ships. " + cap(cname(us ? e.t : e.c)) + " does.", "One of our drones is down. " + cap(cname(us ? e.t : e.c)) + " shot it."][e.kind | 0] : null;
    if (e.k === "coupFailed") return us ? "Some of the army moved last night. They have stopped." : null;
    if (e.k === "capitulated") return us ? null : cap(cname(e.c)) + " has given up.";
    return null;
  }
  const GRAVE = { war: 5, nuke: 6, strike: 4, coupFailed: 4, incident: 2 };
  function read() {
    const S = W(), c = me(); if (!S || !c) return; const M = PG.me();
    if (SEEN < 0) { SEEN = 0; for (const e of S.log) if (e.n > SEEN) SEEN = e.n; if (c.war.length && !C) open("war", c.war[0], true); return; }
    let top = SEEN; for (const e of S.log) {
      if (!(e.n > SEEN)) continue; if (e.n > top) top = e.n; const l = told(e); if (!l) continue; const foe = e.c === M ? e.t : e.c, g = e.k === "nuke" || e.c === M || e.t === M ? GRAVE[e.k] || 0 : 0;
      if (g && (!C || g > (GRAVE[C.k] || 0) || (e.k === "war" && C.k === "war" && C.foe !== foe))) { if (!C) open(e.k === "strike" && c.war.indexOf(foe) >= 0 ? "war" : e.k, foe, false, e); else { C.k = e.k === "strike" ? C.k : e.k; C.foe = foe; C.e = e; C.brief = false; C.day = S.day; } }
      if (C && FEED.length < 5 && !(C.e === e)) FEED.push({ k: e.k, line: l, d: S.day });
    }
    SEEN = top;
    if (C && !C.done) { const war = c.war.indexOf(C.foe) >= 0; if (C.k === "war" ? !war && !c.war.length : S.day - C.day > (C.brief ? 26 : 60) && !c.war.length) C.done = C.k === "war" ? "peace" : "quiet"; else if (C.k !== "war" && c.war.length && S.day - C.day > 20) { C.k = "war"; C.foe = c.war[0]; C.brief = false; } else if (C.k === "war" && !war && c.war.length) { C.foe = c.war[0]; C.brief = false; } }
  }
  function open(k, foe, calm, e) {
    if (C) return false; C = { k: k, foe: foe, day: W().day, t0: today(), brief: false, fetched: !!calm, e: e || null, done: null, room: null, all: [], left: [], n: 0 }; return true;
  }

  // ================================================================ THE WATCH
  const JOBS = [{ key: "lead", title: "Watch Officer" }, { key: "line1", title: "Duty Officer", desk: 0 }, { key: "line2", title: "Duty Officer", desk: 1, off: LIGHT }, { key: "legs", title: "Signals Officer" }].filter(function (j) { return !j.off; });
  const shift = function () { const h = hour(); return h >= 7 && h < 19 ? "day" : "night"; };
  function at(k) { return C ? C.all.find(function (A) { return A.j.key === k && CC.fit(A); }) || null : null; }
  const grey = function () { return C ? Math.min(1, (W().day - C.day) / 160 + (hour() < 6 ? 0.4 : 0)) : 0; };
  function* watch() {
    const R = room(), c = C; if (!R || !R.lead || !R.desks.length) return; const sh = shift(), rn = c.run = (c.run | 0) + 1;
    for (const j of JOBS) { const A = CC.hire({ key: "watch:" + sh + ":" + j.key + ":" + (PG.key || ""), title: j.title, job: "military officer", archetype: "military", wealth: 0.6 }); A.j = j; A.chair = j.desk != null ? R.desks[j.desk] : null; if (j.desk != null && !A.chair) continue; c.all.push(A); report(A, c, rn); }
    let inn = false, talk = 6;
    while (c === C) {
      yield 0.4; const now = inside();
      if (now && !inn && at("lead")) { inn = true; yield* rise(c); if (!c.brief && !c.done) yield* brief(c); } else if (!now && inn) inn = false;
      if (now && !c.brief && !c.done && at("lead") && !CC.busy()) yield* brief(c);
      if (c.done) { yield* standDown(c); return; }
      if (FEED.length && CC.near(R.c, 44, 9) && at("lead") && at("lead").st === "stand") { yield* wire(FEED.shift(), c); talk = 5; continue; } if (FEED.length > 3) FEED.shift();
      if ((talk -= 0.4) <= 0) { talk = 7 + rnd() * 9; yield* busywork(c); }
    }
  }
  function report(A, c, rn) {
    const R = room(), i = c.all.length; CC.run(function* () {
      yield i * 0.8; const spot = A.chair ? { x: A.chair.x, y: R.y, z: A.chair.z, face: A.chair.face } : A.j.key === "lead" ? R.lead : R.post, here = CC.unseen(R.c) && CC.unseen(spot); let n = 0;
      while (!CC.come(A, here ? [spot].concat(R.from) : R.from) && n++ < 60) yield 0.8; if (!CC.live(A)) return;
      if (!here && A.chair) CC.carry(A.p, "folder:manila"); else if (!here) CC.carry(A.p, A.j.key === "lead" ? "folder" : "mug");
      if (A.chair) { if (yield* CC.sitS(A, A.chair, { table: R.top, instant: here && CC.unseen(spot) })) { CC.drop(A.p); lay(A, c); } } else { yield* CC.walkS(A, spot, { speed: 2.0 }); if (A.j.key === "legs") CC.drop(A.p); if (spot.face != null) CC.turn(A, spot.face); }
    }, { name: "watch:" + A.j.key, keep: function () { return c === C && c.run === rn && CC.quiet(); } });
  }
  const front = function (s, d, l) { const F = { x: Math.sin(s.face), z: Math.cos(s.face) }; return { x: s.x + F.x * d + F.z * (l || 0), y: room().top, z: s.z + F.z * d - F.x * (l || 0) }; };
  // her place at the table: the open file, the telephone
  function lay(A, c) { if (A.props) return; const s = A.chair; A.props = [CC.put("open", front(s, 0.60, 0.05), s.face + Math.PI), CC.put("phone", front(s, 0.66, -0.36), s.face + Math.PI), CC.put("handset", Object.assign(front(s, 0.66, -0.36), { y: room().top + 0.055 }), s.face + Math.PI)]; A.props[2].rotation.set(-Math.PI / 2, 0, s.face + Math.PI, "YXZ"); c.left.push.apply(c.left, A.props); }
  function pickUp(A) { if (!A.props || !CC.fit(A) || A.st !== "sit") return false; A.props[2].visible = false; CC.sfx("click", A.p.pos, 0.35); CC.carry(A.p, "handset"); return true; }
  function hangUp(A) { if (CC.live(A) && CC.holding(A.p) === "handset") { CC.drop(A.p); CC.sfx("click", A.p.pos, 0.3); } if (A.props) A.props[2].visible = true; if (A.st === "sit") CC.pose(A, "presWrite"); }
  // what a crisis leaves on a table
  function clutter(c) {
    if (c.n >= (LIGHT ? 4 : 9)) return; const R = room(), T = R.src, k = c.n++, a = (((k * 0.618) % 1) - 0.5) * T.len * 0.72, b = (k % 2 ? 1 : -1) * (0.20 + ((k * 0.37) % 1) * 0.16), q = T.spot(a, b); if (Math.hypot(q.x - T.spot(T.len / 2 - 2, 0).x, q.z - T.spot(T.len / 2 - 2, 0).z) < 0.8) return;
    c.left.push(CC.put(k % 3 === 1 ? "mug" : k % 3 === 2 ? "paper" : "shut", { x: q.x, y: R.top, z: q.z }, k * 1.9));
  }
  function* rise(c) {
    const up = c.all.filter(function (A) { return CC.fit(A) && A.st === "sit"; }); for (const A of up) { hangUp(A); CC.stand(A); yield 0.10 + rnd() * 0.12; } const L = at("lead"); if (L) { CC.turn(L, CBZ.player.pos); CC.say(L, "Mr. President."); } yield 0.9; for (const A of up) if (CC.live(A)) CC.turn(A, CBZ.player.pos); yield 0.9;
    for (const A of up) if (CC.fit(A)) { CC.sit(A, A.chair, null, { table: room().top, pose: "presWrite" }); yield 0.15; } yield 0.6;
  }

  /* THE BRIEFING: what is known, where, what the soldier wants, and your word on it. */
  function facts(c) {
    const S = W(), u = me(), F = S.c[c.foe], L = []; if (c.k === "war" && F) {
      const e = S.log.filter(function (x) { return x.k === "war" && ((x.c === u.id && x.t === F.id) || (x.t === u.id && x.c === F.id)); }).pop(), d = e ? S.day - e.d : u.warDays | 0; L.push(d < 2 ? "It started this morning. " + cap(cname(F.id)) + (e && e.c === u.id ? ". Our move, sir." : " moved first.") : "Day " + Math.round(d) + " with " + cname(F.id) + ".");
      L.push("We have lost " + men(u.dead) + " people. They have lost " + men(F.dead) + "."); const g = S.log.filter(function (x) { return x.k === "took" && ((x.c === u.id && x.from === F.id) || (x.from === u.id && x.c === F.id)); }), last = g[g.length - 1];
      if (last) L.push(told(last)); else L.push("Nobody has moved the line yet."); if (u.div < 2 || u.supply < 0.7) L.push(u.supply < 0.7 ? "The army is short of everything, sir." : "There is not much army left to send."); return L;
    }
    if (c.e) { const l = told(c.e); if (l) L.push(l); } if (F) { const r = Math.round(S.rel[u.id][F.id]); L.push(r < -50 ? "They have hated us for a while. This is not an accident." : r < 0 ? "They have not said a word about it." : "Their ambassador says it was a mistake."); if (F.nukes) L.push("And they have the bomb. I would keep that in mind."); } return L;
  }
  function choice(c) {
    const u = me(), t = c.foe, F = W().c[t], gen = u.cab.general, hawk = gen ? gen.hawk : 0.5;
    if (c.k === "war" && u.war.indexOf(t) >= 0) { const push = u.posture[t] === "attack"; return { say: push ? (hawk > 0.5 ? "We are moving. Don't stop us now." : "We are moving, and it is costing us. I'd dig in.") : hawk > 0.5 ? "Let me go forward. A week. I can break them." : "We can hold this line all year. That's my advice.",
      a: { label: push ? "Keep pushing" : "Go forward", act: { type: "posture", t: t, v: "attack" }, yes: push ? "Yes, sir." : "You'll have it by dawn, sir." }, b: { label: push ? "Dig in" : "Hold the line", act: { type: "posture", t: t, v: "hold" }, yes: "We hold, then. Yes, sir." }, d: { label: "Offer peace", act: { type: "peace", t: t }, yes: "They'll take it, sir. It's over.", wait: "It's on its way to them.", no: "They said no, sir. They laughed, actually." } }; }
    if (c.k === "coupFailed") return { say: "I can put my own men on the corners tonight. The ones I trust.", a: { label: "Do it", act: { type: "martial", on: 1 }, yes: "They'll be out by dark, sir." }, b: { label: "No soldiers", act: { type: "noop" }, yes: "Then I would sleep somewhere else tonight, sir." } };
    if (!F) return null; const n = c.k === "nuke";
    return { say: n ? "If we do nothing they will think they can do it again." : hawk > 0.5 ? "Put a carrier on their doorstep. They understand that." : "I would not start a war over it. Let the diplomats shout.", a: { label: n ? "Warn them" : "Send the carrier", act: { type: "post", v: "threaten", t: t }, yes: "She turns around tonight, sir." }, b: { label: n ? "Call for calm" : "Let it go", act: { type: "post", v: "calm" }, yes: "I'll tell them to stand easy." }, d: { label: "Cut off their trade", act: { type: "sanction", t: t, on: 1 }, yes: "The Treasury has the list. It's done." } };
  }
  function* brief(c) {
    const R = room(), L = at("lead"); if (!L) return; c.brief = true; c.briefDay = W().day; const F = facts(c), here = function () { return inside() && c === C; };
    if (L.st === "walk") yield [function () { return L.st !== "walk"; }, 8];
    for (let i = 0; i < F.length; i++) {
      if (!here() || !CC.fit(L)) { c.brief = false; return; } if (i === (F.length > 1 ? 1 : 0)) { CC.turn(L, Math.atan2(R.c.x - L.p.pos.x, R.c.z - L.p.pos.z)); CC.point(L.p, R.wall, Math.max(1.2, CC.talkT(F[i]) - 0.8), { arm: side(L, R.wall) }); } else CC.turn(L, CBZ.player.pos);
      yield* CC.sayS(L, F[i], 0.35);
    }
    const Q = choice(c), G = general(); if (!Q) return; const spk = G && !G.dead ? G : L.p; if (G) { try { G.group.rotation.y = Math.atan2(CBZ.player.pos.x - G.pos.x, CBZ.player.pos.z - G.pos.z); } catch (e) {} }
    CC.say(spk, Q.say); yield CC.talkT(Q.say) + 0.2; yield [function () { return !CC.busy(); }, 15]; if (!here() || !UI() || !UI().say) { c.brief = false; return; }
    let r = null, open = true, pr = null; c.asking = true; const opts = [{ id: "a", dir: "left", label: Q.a.label }, { id: "b", dir: "right", label: Q.b.label }]; if (Q.d) opts.push({ id: "d", dir: "down", label: Q.d.label });
    try { pr = UI().say(spk.name || "General", "Your orders, sir?", opts, { actor: spk, timeout: false }); } catch (e) { pr = null; } if (pr && pr.then) { pr.then(function (x) { r = x || null; open = false; }); yield [function () { return !open || !here(); }, 75]; } if (open && UI().clearDialogue) { try { UI().clearDialogue(); } catch (e) {} } c.asking = false;
    if (!r || !Q[r]) { if (here()) { CC.say(spk, "We'll go on as we are, sir."); yield 2; } return; }
    const X = Q[r], res = X.act.type === "noop" ? { ok: true } : PG.submit(Object.assign({}, X.act)) || { ok: false }, PS = CBZ.presidentStaff;
    if (!res.ok) { CC.say(spk, res.why === "refused" ? "No, sir. Not that. Not from me." : res.why === "have" ? "That's already done, sir." : X.no || "It can't be done today, sir."); yield 2.4; return; }
    CC.say(spk, res.pending ? X.wait || X.yes : X.yes); if (PS && PS.nudge) { try { const hawk = (me().cab.general || {}).hawk || 0.5; PS.nudge("general", (r === "a") === (hawk > 0.5) ? 2 : -2); } catch (e) {} } yield 1.4;
    // it goes out: a hand to the telephone, the runner on his feet
    const T = c.all.find(function (A) { return A.props && CC.fit(A) && A.st === "sit"; }); if (T && pickUp(T)) { yield 1.1; CC.say(T, X.act.type === "peace" ? "Get me their foreign ministry." : X.act.type === "posture" ? "This is the White House. Orders for the front." : "Put me through to the duty desk."); yield 3.4; hangUp(T); } clutter(c);
  }
  const side = function (A, q) { const f = CC.fwd(A.p), dx = q.x - A.p.pos.x, dz = q.z - A.p.pos.z; return dx * f.z - dz * f.x > 0 ? "l" : "r"; };

  /* SOMETHING COMES IN: a telephone, a pencil, a red folder across the room, his voice. */
  function* wire(ev, c) {
    const R = room(), L = at("lead"), T = pick(c.all.filter(function (A) { return A.props && CC.fit(A) && A.st === "sit"; }).concat([null])) || c.all.find(function (A) { return A.props && CC.fit(A) && A.st === "sit"; }), G = at("legs"); if (!L) return;
    if (T && pickUp(T)) {
      yield 1.4; CC.say(T, pick(["Say again. Slowly.", "Go ahead, I'm writing.", "Who confirmed it?", "How many?"])); yield 2.4; hangUp(T); yield 1.4;
      if (G && G.st === "stand") {
        // (at her shoulder, on the side the telephone is not; behind the chair if there is no room there)
        const by = [[-0.58, 0.46], [-0.66, 0.30], [-0.40, 0.66], [-0.86, 0.12]].map(function (k) { const w = front(T.chair, k[0], k[1]); return { x: w.x, y: R.y, z: w.z }; }), q = by.find(function (w) { return PO().standableAt(w.x, w.z, R.y, 0.26); }) || null;
        if (q && (yield* CC.walkS(G, q, { speed: 2.1 })) && CC.fit(T)) {
          CC.turn(G, T.chair); CC.say(T, ev.k === "nuke" || ev.k === "war" ? "Now. Go." : ev.k === "peace" || ev.k === "capitulated" ? "Read it twice. It's real." : ev.k === "incident" ? "He won't like this one." : /^We lost|hit /.test(ev.line) ? CC.vary("legs", ["It's bad. Take it.", "Straight to him."]) : CC.vary("legs", ["Take him this.", "It's confirmed. Go."])); yield 0.4; let ok = 0; const hand = Object.assign(front(T.chair, 0.02, 0.40), { y: R.top + 0.16 });
          CC.take(G.p, hand, T.chair.face, "folder:red", { end: function () { ok = 1; } }); yield [function () { return ok; }, 3];
          const n = { x: L.p.pos.x - R.c.x, z: L.p.pos.z - R.c.z }, l = Math.hypot(n.x, n.z) || 1, near = [{ x: L.p.pos.x - n.x / l * 0.95, z: L.p.pos.z - n.z / l * 0.95 }, { x: L.p.pos.x - n.z / l * 0.95, z: L.p.pos.z + n.x / l * 0.95 }, { x: L.p.pos.x + n.z / l * 0.95, z: L.p.pos.z - n.x / l * 0.95 }].find(function (k) { return PO().standableAt(k.x, k.z, R.y, 0.28); });
          if (near && CC.fit(L) && (yield* CC.walkS(G, { x: near.x, y: R.y, z: near.z }, { speed: 2.1 })) && CC.fit(L)) { CC.turn(G, L.p.pos); CC.turn(L, G.p.pos); yield 0.45; let g2 = 0; CC.drop(L.p); CC.give(G.p, L.p, { end: function () { g2 = 1; } }); yield [function () { return g2; }, 4]; yield 1.0; }
          if (CC.live(G)) { CC.drop(G.p); CC.walk(G, R.post); }
        }
      }
    }
    if (!CC.fit(L)) return; if (inside()) CC.turn(L, CBZ.player.pos); else if (general()) CC.turn(L, general().pos); CC.say(L, (inside() ? "Sir. " : "") + ev.line); yield CC.talkT(ev.line);
    if (inside() && general() && rnd() < 0.6) { CC.say(general(), ev.k === "took" && /^We have/.test(ev.line) ? "Good. Keep going." : /^We lost|is gone|hit /.test(ev.line) ? pick(["Damn it.", "How? How did they get that far?"]) : "Get it on the wall."); yield 1.8; }
    clutter(c); CC.turn(L, R.lead.face);
  }
  function* busywork(c) {
    const S = c.all.filter(function (A) { return CC.fit(A) && A.st === "sit"; }), A = S.length ? pick(S) : null, L = at("lead"), t = grey(); if (!A) return;
    if (t > 0.6 && rnd() < 0.5) { CC.pose(A, "presChin"); yield 4; if (CC.fit(A)) CC.pose(A, "presWrite"); return; }
    if (rnd() < 0.55 && pickUp(A)) { yield 1.6 + rnd() * 2; if (CC.near(A.p.pos, 13)) CC.say(A, pick(["No, I need it now.", "Then wake him up.", "Say the number again.", "Is that confirmed?"])); yield 3 + rnd() * 3; hangUp(A); return; }
    CC.pose(A, pick(["presRead", "presWrite", "presTable"])); if (L && L.st === "stand" && rnd() < 0.4 && CC.near(L.p.pos, 14)) { CC.turn(L, A.p.pos); CC.say(L, pick(["Anything?", "Check it again.", "Who is on until six?"])); yield 2; if (CC.fit(A)) CC.say(A, t > 0.5 ? pick(["Nothing, sir. I'd tell you.", "Same as an hour ago."]) : "Not yet, sir."); yield 1.8; CC.turn(L, room().lead.face); }
  }
  function* standDown(c) {
    const R = room(), L = at("lead"), G = general(); if (L && CC.near(R.c, 40, 9)) {
      CC.say(L, c.done === "peace" ? "That's it. They've stopped shooting. It's over." : "All right. We can stand down."); yield 2.6;
      if (G && c.done === "peace") { const d = { x: G.pos.x - R.c.x, z: G.pos.z - R.c.z }, l = Math.hypot(d.x, d.z) || 1, q = [{ x: G.pos.x - d.z / l * 0.95, z: G.pos.z + d.x / l * 0.95 }, { x: G.pos.x + d.z / l * 0.95, z: G.pos.z - d.x / l * 0.95 }].find(function (k) { return PO().standableAt(k.x, k.z, R.y, 0.28); }); if (q && (yield* CC.walkS(L, { x: q.x, y: R.y, z: q.z })) && !G.dead) { CC.drop(L.p); CC.turn(L, G.pos); G.group.rotation.y = Math.atan2(L.p.pos.x - G.pos.x, L.p.pos.z - G.pos.z); yield 0.6; let ok = 0; CC.shake(L.p, G, { end: function () { ok = 1; } }); yield [function () { return ok; }, 4]; CC.say(L, "General."); yield 1.4; } }
    }
    for (const A of c.all) if (CC.fit(A) && A.st === "sit") { hangUp(A); CC.stand(A); CC.carry(A.p, "folder:manila"); yield 0.5; } yield 0.8;
  }
  // however it ends: the table is cleared where nobody sees it, or with them
  function closed(c) {
    c.run = (c.run | 0) + 1;
    for (const A of c.all) { if (!A.p) continue; hangUp(A); if (A.st === "sit") CC.stand(A); A.pace = CC.quiet() ? null : 2.7; CC.go(A, "watch"); } if (c.asking && UI() && UI().clearDialogue) { try { UI().clearDialogue(); } catch (e) {} } c.asking = false;
    const L = c.left.splice(0); c.n = 0; c.all = []; for (const m of L) CC.free(m);
  }

  // ================================================================ YOU ARE WANTED
  const LINES = { war: "It's war, sir. They want you in the Situation Room.", nuke: "Somebody used a bomb, sir. Situation Room. Now.", strike: "They hit us, sir. Situation Room.", incident: "Something happened, sir. The watch wants you downstairs in the Residence.", coupFailed: "Part of the army moved last night, sir. The General is waiting downstairs." };
  const WHAT = ["There was shooting on the line, sir.", "The Bureau found a spy ring, sir.", "Somebody took one of our ships, sir.", "We lost a drone, sir. It didn't fall down by itself."];
  function fetch(c) {
    c.fetched = true; if (c.k === "incident" && MEM.last && (CBZ.now || 0) - MEM.last < 540000) return; MEM.last = CBZ.now || 0;      // (small things wait for the next time you go down)
    const O = PO(); if (!O) return; MEM.asked[c.k + ":" + c.foe] = today();
    const ask = function (V) { if (C !== c || c.done) return; O.offer({ id: "house:watch:" + c.k + ":" + c.day, topic: "security", via: "aide", urgent: true, who: { name: V ? V.name : "Your aide", role: "aide" }, body: V && V.p || undefined, expires: 90, line: c.k === "incident" && c.e && WHAT[c.e.kind | 0] ? WHAT[c.e.kind | 0] + " The watch has it downstairs." : LINES[c.k] || LINES.incident,
      yes: { label: "I'm coming", reply: "They're all in there, sir.", run: function () {} }, no: { label: "Tell the General to handle it", reply: "I'll tell him.", run: function () { c.brief = true; } } }); };
    if (CBZ.presWing && CC.here()) CBZ.presWing.fetch(ask); else ask(null);
  }
  let tick = 2, retry = 0;
  CBZ.onUpdate(42.0, function (dt) {
    if ((tick -= dt || 0) > 0) return; tick = 0.9; if (!CC.playing() || !W() || !CC.seated()) { if (C && C.task) C.task.stop("not yours"); return; }
    read(); const c = C; if (!c) return; const R = room(); if (!R) return;
    if (!c.fetched && CC.quiet() && !CC.busy() && !inside() && !(CBZ.presCabinet && CBZ.presCabinet.state()) && !(CBZ.presPresser && CBZ.presPresser.on())) { if (MEM.asked[c.k + ":" + c.foe] === today() && c.k !== "nuke") c.fetched = true; else fetch(c); }
    const near = CC.near(R.c, 58, 9);
    if (!c.task && near && CC.quiet() && (retry -= 0.9) <= 0) { retry = 8; c.task = CC.run(watch, { name: "watch", keep: function () { return CC.quiet() && c === C; }, off: function () { closed(c); c.task = null; if (c.done && C === c) { C = null; FEED = []; } } }); }
    else if (c.task && !CC.near(R.c, 84, 14) && !inside() && CC.unseen(R.c)) c.task.stop("far");
    else if (!c.task && c.done) { C = null; FEED = []; }
  });

  // ================================================================ THE WALL
  function ago(d) { const n = Math.round(W().day - d); return n <= 0 ? "Today" : n === 1 ? "1 day" : n + " days"; }
  function paint(b) {
    const S = W(), u = me(); if (!S || !u || !b || !b.cc) return false; const cc = b.cc, w = b.w, h = b.h, F = "'Helvetica Neue', Arial, sans-serif";
    const txt = function (s, x, y, px, col, bold, al, max) { cc.font = (bold ? "700 " : "500 ") + px + "px " + F; cc.fillStyle = col; cc.textAlign = al || "left"; if (max) { while (s.length > 3 && cc.measureText(s).width > max) s = s.slice(0, -2) + "\u2026"; } cc.fillText(s, x, y); };
    cc.fillStyle = "#0a111b"; cc.fillRect(0, 0, w, h); let mw = 0;
    try {
      const im = CBZ.presMap && CBZ.presMap.image(S, u.id, { theme: "night" }); if (im && im.cv) {
        const mh = h - 24; mw = Math.min(w * 0.52, mh * im.w / im.h); const kh = mw * im.h / im.w, y0 = (h - kh) / 2; cc.imageSmoothingEnabled = true; cc.drawImage(im.cv, 12, y0, mw, kh);
        const L = CBZ.presMap.labels(S, u.id, im.frame), put = []; for (const l of L) { const foe = u.war.indexOf(l.cid) >= 0; if (!l.me && !foe && put.length > 15) continue; const x = 12 + l.x * mw, y = y0 + l.y * kh; if (!l.me && !foe && put.some(function (q) { return Math.abs(q[0] - x) < 92 && Math.abs(q[1] - y) < 19; })) continue; put.push([x, y]); cc.lineWidth = 4; cc.strokeStyle = "rgba(6,10,16,.85)"; cc.font = (l.me || foe ? "700 20px " : "500 15px ") + F; cc.textAlign = "center"; cc.strokeText(l.name, x, y); cc.fillStyle = foe ? "#ff9d7a" : l.me ? "#ffe9b0" : "#c9d3e0"; cc.fillText(l.name, x, y); }
      }
    } catch (e) { mw = mw || 0; }
    const x0 = mw + 44, x1 = x0 + (w - x0) * 0.50, cw = x1 - x0 - 34, hh = hour(), hm = String(Math.floor(hh)).padStart(2, "0") + ":" + String(Math.floor((hh % 1) * 60)).padStart(2, "0");
    txt(u.war.length ? "At war" : C ? "Watch open" : "Quiet", x0, 56, 40, u.war.length ? "#ff9d7a" : "#dfe8f4", true); txt(hm, w - 24, 56, 40, "#dfe8f4", true, "right"); let y = 104;
    if (u.war.length) for (const id of u.war.slice(0, 3)) {
      const f = S.c[id], e = S.log.filter(function (x) { return x.k === "war" && ((x.c === u.id && x.t === id) || (x.t === u.id && x.c === id)); }).pop(); txt(f.short || f.name, x0, y, 28, "#ffd9c9", true, "left", cw - 110); txt("Day " + Math.max(1, Math.round(S.day - (e ? e.d : S.day - u.warDays))), x1 - 34, y, 24, "#9fb0c6", false, "right");
      txt("They lost " + men(f.dead), x0, y + 32, 22, "#c9d3e0"); txt(u.posture[id] === "attack" ? "Going forward" : "Holding", x1 - 34, y + 32, 22, "#c9d3e0", false, "right"); y += 84;
    } else { txt("Approval " + Math.round(u.approval) + "%", x0, y, 26, "#c9d3e0"); txt("Unrest " + Math.round(u.unrest), x0, y + 36, 26, "#c9d3e0"); y += 84; let worst = null; for (const o of S.c) if (o.alive && o.id !== u.id && (!worst || S.rel[u.id][o.id] < S.rel[u.id][worst.id])) worst = o; if (worst) txt("Watching " + cname(worst.id), x0, y, 26, "#c9d3e0", false, "left", cw); y += 48; }
    const f0 = h - 92; cc.fillStyle = "#24324a"; cc.fillRect(x0, f0 - 34, cw, 2); txt("Army", x0, f0, 20, "#8fa2bb"); txt(Math.round(u.div) + " div.", x0, f0 + 32, 28, "#dfe8f4", true); txt("Planes", x0 + cw * 0.36, f0, 20, "#8fa2bb"); txt(String(Math.round(u.planes)), x0 + cw * 0.36, f0 + 32, 28, "#dfe8f4", true); txt("We lost", x0 + cw * 0.72, f0, 20, "#8fa2bb"); txt(men(u.dead), x0 + cw * 0.72, f0 + 32, 28, u.dead > 0 ? "#ff9d7a" : "#dfe8f4", true);
    let k = 0; const yy = 108; for (let i = S.log.length - 1; i >= 0 && k < 6; i--) { const e = S.log[i]; if (S.day - e.d > 120) break; let l = told(e); if (!l && e.k === "war") l = cap(cname(e.c)) + " went into " + cname(e.t) + "."; if (!l) continue; const fresh = S.day - e.d < 4; txt(ago(e.d), x1, yy + k * 62, 19, "#8fa2bb"); txt(l, x1, yy + 26 + k * 62, 23, fresh ? "#ffe9b0" : "#dfe8f4", fresh, "left", w - x1 - 24); k++; } if (!k) txt("Nothing overnight", x1, yy, 24, "#8fa2bb");
    b.paint(); return true;
  }

  CBZ.presSitroom = { on: function () { return !!(C && C.task); }, state: function () { return C ? { k: C.k, foe: C.foe, brief: C.brief, done: C.done, task: !!C.task, staff: C.all.map(function (A) { return [A.j.key, A.st, A.p ? CC.holding(A.p) : null]; }), feed: FEED.length, left: C.left.length } : null; }, paint: paint, open: function (k, foe) { return open(k, foe, true); }, room: room, inside: inside, facts: facts, told: told, _feed: function (l) { FEED.push({ k: "took", line: l, d: W().day }); }, _stop: function () { if (C && C.task) C.task.stop("stopped"); C = null; } };
})();

/* ============================================================
   city/gangchat.js: YOUR GANG IS A GROUP CHAT. (Gang City, Frontier, with friends too)

   OWNER: "there should be a text group chat with all gang members. This shows the total size of the gang, allows me to set and change
   the gang's name and allows me to tell all members at once to come to me." and "without making a fake gang management tab".

   It is the first row of the telephone's Calls (city/phone.js draws it): the gang's name, and under it how many people. They write in it
   themselves what has really happened: the car one has just taken, who is dead, who hit which block, who is in or out. You write in it
   in your own words, and what they understand they do:

     come to me / everybody here / Rico come here     they come, by car if they are far (city/crewjobs.js)
     hold / stay here / guard the door / sell here / back to the house
     steal cars / Rico steal a car / rob a store
     kill NAME / hit the Vipers / peace with the Vipers
     promote NAME to Right hand / NAME is out         call us The Kings
     wear my colours / dress like me                  sell it / bring it to me / yes / no (what was asked last)

   WITH FRIENDS IN THE ROOM they can be of the gang (the list of members has them; they are asked and accept or reject), and then the
   same chat is on their telephones, and what they write is in yours.

     CBZ.gangChat = { friend: function (id) { return FR.has(id) || !!(THEIR && THEIR.id === id); }, post(from, text, choices, { secs, fn }), whisper(man, text), members(), rename(name), open(), say(text),
                      list(), size(), name(), unread(), read(), ask(), save(), restore(L) }
        from: "me", a person, or a name.  choices: [{ id, label, fn }]
   LOAD: after city/playergang.js, city/phone.js; before or after city/crewjobs.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return; const g = CBZ.game, net = CBZ.net, MOST = 60, hyp = Math.hypot;
  const clean = function (s, n) { return String(s == null ? "" : s).replace(/[<>&\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, n || 200); };
  const pg = function () { return g.playerGang && g.playerGang.founded ? g.playerGang : null; }, men = function () { return pg() && CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : []; };
  const up = function (m) { return !!(m && !m.dead && !(m.ko > 0) && !m.restraint); }, first = function (m) { return String(m && m.name || "").split(" ")[0]; }, pick = function (a) { return a[Math.random() * a.length | 0]; }, bare = function (s) { return String(s || "").replace(/^the /i, ""); };
  const live = function () { return !!(net && net.active && net.players && net.sendEv); }, tell = function (id, d) { d.e = "gang"; d.to = id; if (net.hasFeat && net.hasFeat("to")) { d.t = "ev"; net.sendTo(id, d); } else net.sendEv(d); };
  const FR = new Set(); let THEIR = null, REST = [], UNREAD = 0, V = 0, ASKED = null, SEEN = null;          // (friends of yours in it · the gang of a friend you are in · its lines · not read yet · changes · what was asked last · who was there)
  const mine = function () { return !!pg() || !!THEIR; }, L = function () { return THEIR && !pg() ? REST : pg() ? (pg().chat = pg().chat || []) : REST; };
  const nameOf = function () { return pg() ? pg().name || "The gang" : THEIR ? THEIR.name : ""; };

  // ================================================================ A LINE
  function put(e) { const l = L(); e.d = CBZ.dayCount ? CBZ.dayCount() | 0 : 0; e.h = Math.round((CBZ.citySunHour ? CBZ.citySunHour() : CBZ.cityHour ? CBZ.cityHour() : 12) * 100) / 100; l.push(e); while (l.length > MOST) l.shift(); V++; if (e.f !== "me" && !(CBZ.phoneOn && CBZ.phoneOn("chat"))) { UNREAD++; if (e.f && CBZ.phoneBuzz) CBZ.phoneBuzz(); } return e; }
  /* `choices`: what you can answer with one touch, under the line and by the thumb while it is new. The first is what happens if you say
     nothing (`secs`); `fn(id | null)`. */
  function post(from, text, choices, o) {
    if (!mine()) return null; text = clean(text, 220); if (!text) return null; o = o || {}; const who = from && typeof from === "object" ? from.name || "One of yours" : from === "me" ? "me" : clean(from, 32), e = put(o.at ? { f: who, t: text, at: { x: Math.round(o.at.x), z: Math.round(o.at.z), n: clean(o.at.name || o.at.n || "", 60) } } : { f: who, t: text });
    if (choices && choices.length) { if (ASKED) settle(null); ASKED = { e: e, set: choices.map(function (c) { return { id: c.id, label: c.label, fn: c.fn }; }), fn: o.fn, until: (CBZ.now || 0) + (o.secs || 75) * 1000, near: (CBZ.now || 0) + 16000, from: who }; }
    if (who && who !== "me" && !o.still && !(CBZ.phoneOn && CBZ.phoneOn("chat")) && CBZ.speech && CBZ.speech.phone) try { CBZ.speech.phone(first({ name: who }) + ": " + text, { secs: 4 }); } catch (x) {}
    if (pg() && live()) for (const id of FR) tell(id, { k: "say", f: who === "me" ? net.name || "The boss" : who, x: text, at: e.at }); return e;
  }
  function settle(id) { const A = ASKED; if (!A) return false; ASKED = null; V++; const c = A.set.find(function (q) { return q.id === id; }); A.e.a = c ? c.label : ""; if (c && c.fn) c.fn(); if (A.fn) A.fn(id); return true; }
  // from one man, to you alone: beside the others' chat, as any text is
  function whisper(m, text) { const P = CBZ.player; if (up(m) && P && P.pos && hyp(m.pos.x - P.pos.x, m.pos.z - P.pos.z) < 14 && CBZ.citySay && CBZ.citySay(m, text, "#ffffff", 3.6)) return true; if (CBZ.messages) CBZ.messages.in({ id: idOf(m), name: m.name || "One of yours", text: text }); else if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: m.name || "One of yours", text: text, priority: 2 }); return true; }

  // ================================================================ WHO IS IN IT
  const RANK = { lt: "Lieutenant", enforcer: "Enforcer", soldier: "Soldier", runner: "Runner", lookout: "Lookout", prospect: "Prospect", boss: "Boss" };
  function where(m) {
    const P = CBZ.player && CBZ.player.pos, d = P ? hyp(m.pos.x - P.x, m.pos.z - P.z) : 0, j = m._job && CBZ.crewJobs ? m._job.kind : ""; if (m._job && m._job.jail) return "Locked up"; if (m.ko > 0) return "Down"; if (m.restraint) return "Tied up"; if (j) return j === "cars" ? "After a car" : j === "houses" ? "In a house" : j === "stores" ? "In a store" : j === "raid" ? "On a raid" : "On the way to you";
    if (d < 25) return "With you"; const k = m._post && m._post.kind, b = m._post && m._post.lot && m._post.lot.building, z = CBZ.cityZoneAt ? CBZ.cityZoneAt(m.pos.x, m.pos.z) : null, at = b && b.name && !/abandon|derelict|vacant/i.test(b.name) ? b.name : z && z.name || ""; return (k === "door" ? "On the door" : k === "sell" ? "Selling" : k === "corner" ? "On the corner" : k === "home" ? "At home" : Math.round(d) + " m away") + (at && k && k !== "follow" ? ", " + at : "");
  }
  function members() {
    const o = [{ id: "me", name: live() && net.name || "You", rank: CBZ.givenTitle && CBZ.givenTitle.of("me") || (THEIR && !pg() ? "Friend" : "Boss"), where: "", you: true }]; if (!pg() && THEIR) { for (const n of THEIR.list || []) o.push({ id: "", name: n, rank: "", where: "" }); return o; }
    for (const id of FR) { const p = net.players.get(id); if (p) o.push({ id: "peer:" + id, name: p.name, rank: CBZ.givenTitle && CBZ.givenTitle.of(id) || "Friend", where: "", peer: id }); }
    men().forEach(function (m) { o.push({ id: idOf(m), name: m.name || "One of yours", rank: CBZ.givenTitle && CBZ.givenTitle.of(m) || RANK[m.rank] || "Soldier", where: where(m), ped: m }); });
    if (pg() && live()) for (const [id, p] of net.players) if (id !== net.id && !FR.has(id) && !p.bot) o.push({ id: "ask:" + id, name: p.name, rank: "", where: p._gAsk > (CBZ.now || 0) ? "Asked" : "Not in it", ask: id }); return o;
  }
  const IDS = new WeakMap(); let idN = 0; const idOf = function (m) { let i = IDS.get(m); if (!i) IDS.set(m, i = "man:" + ++idN); return i; }, manOf = function (id) { return men().find(function (m) { return IDS.get(m) === id; }) || null; };
  const size = function () { return pg() ? 1 + FR.size + men().length : THEIR ? THEIR.n || 2 : 0; };
  /* YOU RING ONE OF THEM (city/phone_apps.js) */
  (CBZ.phoneBook = CBZ.phoneBook || []).push({
    contacts: function () { return men().filter(function (m) { return IDS.has(m); }).map(function (m) { return { id: idOf(m), name: m.name || "One of yours", role: RANK[m.rank] || "", kind: "crew", quiet: true }; }); },
    script: function (id) { const m = manOf(id); if (!m) return null; if (!up(m) || m._job && m._job.jail) return { line: "No answer.", choices: [] }; const J = CBZ.crewJobs, ok = function (t) { return { ok: true, line: t }; }; return { line: pick(["Yeah, boss?", "Boss.", "I'm listening."]), choices: [{ id: "come", label: "Come to me", run: function () { J.come([m]); return ok("On my way."); } }].concat(CBZ.phoneApps && CBZ.phoneApps.meetChoice ? [CBZ.phoneApps.meetChoice(id, m.name || "him")] : []).concat(m._job ? [] : [{ id: "car", label: "Steal a car", run: function () { return J.steal(m, "cars") ? ok("I'll write you.") : { ok: false, why: "Not now." }; } }], [{ id: "hold", label: "Hold", run: function () { if (m._job) J.stop(m); J.hold(m); return ok("I'm staying here."); } }]) }; }
  });

  // ================================================================ THE NAME
  function rename(n) { n = clean(n, 24).replace(/^./, function (c) { return c.toUpperCase(); }); if (!n || !pg() || n === pg().name) return false; pg().name = n; if (CBZ.cityPlayerGangSync) CBZ.cityPlayerGangSync(); if (CBZ.cityTurfTagsDirty) CBZ.cityTurfTagsDirty(); if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); post("", "The gang is " + n + " now."); share(); return true; }
  function ask() { return !!(pg() && CBZ.phoneType && CBZ.phoneType({ ph: "The gang's name", value: pg().name || "", max: 24, send: function (s) { rename(s); } })); }

  /* ================================================================ WHAT YOU WRITE
     Plain words, looked for one after another. What nobody understands is only something you said. */
  // TO: written to one of them alone (city/messages.js): it is for him, and he answers there
  let TO = null; const LATER = [], later = function (s, fn) { LATER.push({ t: s, fn: fn }); }, answer = function (m, t, s) { const to = TO; if (to) { later(s != null ? s : 0.3, function () { if (up(to.m)) to.say(t); }); return; } later(s != null ? s : 1.2 + Math.random() * 2, function () { if (up(m) && !m.dead) post(m, t, null, { still: true }); }); };
  const some = function (n) { return TO ? [TO.m] : men().filter(function (m) { return up(m) && !(m._job && m._job.jail); }).slice(0, n || 99); };
  // whom it names. Two men called Sven: the one whose surname is there too, else the one who is nearer
  function named(t) {
    const L = men(), W = L.map(function (m) { return String(m.name || "").toLowerCase().split(" ").filter(function (w) { return w.length > 2 && new RegExp("(^|[^a-z])" + w.replace(/[^a-z]/g, ".") + "([^a-z]|$)").test(t); }); }), o = [];
    L.map(function (m, i) { return i; }).filter(function (i) { return W[i].length; }).sort(function (a, b) { return W[b].length - W[a].length || far(L[a]) - far(L[b]); }).forEach(function (i) { if (W[i].some(function (w) { return !o.some(function (k) { return W[k].indexOf(w) >= 0; }); })) o.push(i); }); return o.map(function (i) { return L[i]; });
  }
  function gangIn(t) { return (CBZ.cityGangs || []).find(function (q) { return q && !q.isPlayer && !q.absorbed && (t.indexOf(bare(q.name).toLowerCase()) >= 0 || bare(q.name).toLowerCase().split(" ").some(function (w) { return w.length > 3 && !/^(gang|crew|family|street|boys|north|south|east|west)$/.test(w) && t.indexOf(w.replace(/s$/, "")) >= 0; })); }) || null; }
  function somebody(t) { let o = null, d = 1e9; const P = CBZ.player.pos; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || !p.pos || !p.name || men().indexOf(p) >= 0) continue; const w = p.name.toLowerCase().split(" "); if (t.indexOf(p.name.toLowerCase()) < 0 && !(p.nameKnown && w.some(function (s) { return s.length > 2 && new RegExp("\\b" + s.replace(/[^a-z]/g, ".") + "\\b").test(t); }))) continue; const q = hyp(p.pos.x - P.x, p.pos.z - P.z); if (q < d) { d = q; o = p; } } return o; }
  function hears(raw) {
    const t = " " + raw.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' $]/g, " ").replace(/\s+/g, " ") + " ", J = CBZ.crewJobs, NM = named(t), N = TO ? [TO.m] : NM, HIM = TO ? NM.find(function (q) { return q !== TO.m; }) : N[0], has = function (re) { return re.test(t); }; if (!pg() || !J) return false;
    // what was asked last
    if (ASKED) { const A = ASKED, hit = A.set.find(function (c) { return t.indexOf(" " + c.label.toLowerCase().replace(/[^a-z0-9' $]/g, "") + " ") >= 0; }) || A.set.find(function (c) { return c.id === "sell" && has(/ sell| shop/) || c.id === "bring" && has(/ bring | keep it| i want it| come with it/) || /^(yes|bail)$/.test(c.id) && has(/ (yes|yeah|ok|okay|sure|pay|deal|fine) /) || /^(no|leave)$/.test(c.id) && has(/ (no|nah|never|leave) /); }); if (hit) { settle(hit.id); return; } }
    let m = null; const call = /^ ?(call us|call it|we are|we're|the gang is|our name is|name us) (.{2,24}?)( now| from now on)? $/.exec(t); if (call && /call|name/.test(call[1])) { const w = raw.replace(/[.!]+$/, "").replace(/^\s*\S+\s+(us|it|gang is|name is)\s+/i, "").replace(/\s+(now|from now on)$/i, ""); rename(w); return; }
    // somebody of ours: his place, or the door
    const pro = / promote | make (him|her|\w+) /.test(t) && (TO && HIM || N[0]); if (pro) { const to = /\b(?:to|my|our|a|an|the)\s+([a-z][a-z' ]{1,23})$/i.exec(raw.replace(/[.!]+$/, "")), T = to ? to[1].replace(/^(to|my|our|a|an|the)\s+/i, "").replace(/^./, function (c) { return c.toUpperCase(); }) : ""; if (T && CBZ.givenTitle) { if (CBZ.cityPlayerGangPromote) CBZ.cityPlayerGangPromote(pro); CBZ.givenTitle.set(pro, T); if (CBZ.cityPlayerGangStyle) CBZ.cityPlayerGangStyle(pro); pro._refused = 0; answer(pro, pick(["Thank you, boss.", "You won't regret it."])); } else J.promote(pro); return; }
    if (HIM && has(/ (kill|whack|shoot|finish|get rid of|take care of|clip) /)) { J.whack(HIM, true); return; } if (N[0] && has(/ (is|you're|you are|get) out | kick | fired /)) { J.kick(N[0], true); return; }
    if (has(/ (peace|truce) /) && (m = gangIn(t))) { const l = some(1)[0]; if (l) answer(l, "That's for you to settle with " + (m.bossName || "their boss") + "."); return; }
    if (has(/ (hit|attack|raid|war|go after|kill|burn|smoke|take) /) && (m = gangIn(t))) { raid(m, N); return; }
    if (has(/ (kill|get|hit|shoot|beat|whack|take out|find) /) && (m = somebody(t))) { after(m, N.length ? N : null, has(/ beat /)); return; }
    const kind = has(/ cars? | truck| ride /) ? "cars" : has(/ house| home| apartment/) ? "houses" : has(/ store| shop| market| till/) ? "stores" : ""; if (kind && has(/ (steal|take|rob|get|grab|hit|boost|break into|burgle|do) /)) { const W = (N.length ? N : men()).filter(function (k) { return up(k) && !k._job; }).sort(function (a, b) { return far(b) - far(a); }).slice(0, N.length || (has(/ (cars|houses|stores|shops|homes) /) ? 2 : 1)); let n = 0; for (const k of W) if (J.steal(k, kind)) { n++; answer(k, pick(["On it.", "I'll write when I have one.", "Going now."]), 1 + n); } if (!n && men()[0]) answer(men()[0], TO ? "Not now. I'm in the middle of something." : "Everybody's out already."); return; }
    if (has(/ (come|over here|to me|on me|here now|meet me|get here|pick me up|need you|need everybody|need everyone|everybody here|everyone here|all of you here) /) && !has(/ (stay|hold|sell|wait) here /) || has(/^ here $/)) { const W = N.length ? N : men(), C = W.filter(up), r = J.come(W), F = C.filter(function (k) { return far(k) >= 150 && !k._job || k._job && k._job.kind === "come"; }), B = C.filter(function (k) { return k._job && k._job.kind !== "come"; }), near = C.filter(function (k) { return far(k) < 150 && !k._job; }); if (!C.length) return; if (near[0]) answer(near[0], pick(["Coming.", "On my way.", "Right there."])); if (F[0]) answer(F[0], F.length > 1 ? pick(["We're getting in the car.", "Coming. Give us a few minutes."]) : pick(["Getting in the car.", "I'm out by " + (area(F[0]) || "the other side of town") + ". Coming."]), 2.6); if (B[0] && !B[0]._job.jail) answer(B[0], pick(["In the middle of something. After this.", "Can't yet. Soon as I'm done."]), 4.2); return r; }
    if (has(/ (hold|stay|wait|stand|freeze) /)) { const C = CBZ.compoundCrew, W = N.length ? N : men().filter(function (k) { return far(k) < 45; }); if (!N.length && C && C.menuEntries && C.menuEntries().some(function (e) { return e.act === "cc-post"; })) { C.menuDo("cc-post"); return; } for (const k of W) { if (k._job) J.stop(k); J.hold(k); } if (W[0]) answer(W[0], pick(["We're staying here.", "Holding."])); return; }
    if (has(/ guard | the door /)) { const W = N.length ? N : men().filter(function (k) { return up(k) && far(k) < 45; }).slice(0, 2); if (W[0]) { CBZ.cityPlayerGangTell(W, "door"); answer(W[0], "On the door."); } return; }
    if (has(/ (sell|deal|work the corner) /)) { const W = N.length ? N : men().filter(function (k) { return up(k) && !k._job; }).sort(function (a, b) { return far(a) - far(b); }).slice(0, 2); if (W[0]) { CBZ.cityPlayerGangTell(W, "sell"); answer(W[0], "We'll move it."); } return; }
    if (has(/ (go home|back home|home|back to the|house|dismissed|go back|corner) /)) { const W = N.length ? N : men(); for (const k of W) if (k._job && k._job.kind === "come") J.stop(k); const r = CBZ.cityPlayerGangTell(W.filter(function (k) { return !k._job; }), "home"); if (W[0]) answer(W[0], r && r.obey && r.obey.length && W[0]._post && W[0]._post.kind === "home" ? pick(["Heading back.", "We'll be there."]) : "Where's that? We don't have a place."); return; }
    if (has(/ my colou?rs| dress like| wear (a |the )?suits?| suits /)) { const l = some(1)[0]; if (CBZ.cityPlayerGangDress && CBZ.cityPlayerGangDress() && l) answer(l, pick(["Looks better anyway.", "Alright. We'll change."])); return; }
    if (has(/ (where|who) /)) { const W = N.length ? N : some().sort(function (a, b) { return far(b) - far(a); }).slice(0, 3); W.forEach(function (k, i) { answer(k, where(k) + ".", 1 + i * 1.3); }); return; }
    return false;
  }
  function order(m, raw, say) { if (!m || men().indexOf(m) < 0 || !up(m)) return false; TO = { m: m, say: say }; let r = false; try { r = hears(clean(raw, 220)); } catch (e) { console.error("[gang chat]", e); } TO = null; return r !== false; }
  const far = function (m) { const P = CBZ.player.pos; return hyp(m.pos.x - P.x, m.pos.z - P.z); }, area = function (m) { const z = CBZ.cityZoneAt ? CBZ.cityZoneAt(m.pos.x, m.pos.z) : null; return z && z.name || ""; };
  function raid(q, N) { const W = (N.length ? N : men()).filter(function (m) { return up(m) && !m._job; }), J = CBZ.crewJobs; if (!W.length || !J.raid) return; const n = J.raid(q, W); answer(W[0], n ? n > 1 ? pick(["We're going. All " + n + " of us.", "About time. Going now."]) : "Alone? Alright." : "We don't know where to find them.", 1.4); }
  function after(p, N, soft) { const W = (N || men()).filter(function (m) { return up(m) && !m._job; }), O = CBZ.cityOrders2; if (!W.length) return; const C = W.filter(function (m) { return hyp(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < 90; }); if (!C.length) { answer(W[0], "None of us is near " + (p.gender === "f" ? "her" : "him") + "."); return; } for (const m of C) { m.rage = p; m.state = "fight"; } if (soft && O && O.order) try { O.order({ by: "player", verb: "beat", target: p }); } catch (e) {} answer(C[0], pick(["I see " + (p.gender === "f" ? "her" : "him") + ".", "Say no more."]), 0.8); }
  function say(raw) { raw = clean(raw, 220); if (!raw || !mine()) return false; if (THEIR && !pg()) { put({ f: "me", t: raw }); tell(THEIR.id, { k: "say", x: raw }); return true; } post("me", raw); try { hears(raw); } catch (e) { console.error("[gang chat]", e); } return true; }

  // the spot you picked on the map: everybody, or one of them. Friends who are in it get the spot too
  function meet(spot, m) {
    const J = CBZ.crewJobs, W = m ? [m] : men(), n = spot.name || spot.n || ""; if (!mine()) return false; if (!m) { if (THEIR && !pg()) { put({ f: "me", t: "Meet me here.", at: { x: Math.round(spot.x), z: Math.round(spot.z), n: n } }); tell(THEIR.id, { k: "say", x: "Meet me here.", at: { x: spot.x, z: spot.z, n: n } }); return true; } post("me", "Meet me here.", null, { at: spot }); }
    if (!pg() || !J || !J.meet) return false; const r = J.meet(W, { x: spot.x, z: spot.z, name: n }), C = W.filter(up); if (!r.men || !C.length) { if (m) whisper(m, "Not now, boss."); return false; } const a = C[0], w = r.cars ? r.cars > 1 ? ["We're getting in the car.", "Driving now."] : ["Getting in the car.", "Driving now."] : ["On my way.", "Walking over."]; if (m) return pick(w); answer(a, pick(w)); return true;
  }

  /* ================================================================ WHAT HAPPENS TO THEM
     Who was there a moment ago and is not: the one nearest to it writes it. */
  function watch() {
    const M = men(), now = new Map(M.map(function (m) { return [m, m.name || "One of ours"]; })), was = SEEN; SEEN = now; if (!was || was.gang !== pg()) { now.gang = pg(); return; } now.gang = pg();
    for (const [m, n] of was) { if (now.has(m)) continue; const o = M.filter(up).sort(function (a, b) { return hyp(a.pos.x - m.pos.x, a.pos.z - m.pos.z) - hyp(b.pos.x - m.pos.x, b.pos.z - m.pos.z); })[0]; if (m.dead && o && !m._whacked) { const k = m._killer && m._killer.gang && (CBZ.cityGangs || []).find(function (q) { return q.id === m._killer.gang; }); post(o, first({ name: n }) + " is dead." + (k ? " It was the " + bare(k.name) + "." : "")); } else if (!m.dead && o && (m.arrested || m.detained || m._custody)) post(o, "They took " + first({ name: n }) + "."); }
    for (const [m, n] of now) if (!was.has(m)) post("", n + " is in."); share();
  }
  // ---- your friends in the room
  let sent = "";
  function share() { if (!live() || !pg()) return; for (const id of FR) if (!net.players.has(id)) FR.delete(id); const l = members().filter(function (m) { return !m.ask; }).map(function (m) { return m.name; }).slice(0, 40), s = nameOf() + "|" + l.join(); if (s === sent) return; sent = s; for (const id of FR) tell(id, { k: "who", n: nameOf(), c: pg().color, s: size(), l: l }); }
  function invite(id) { const p = live() && pg() && net.players.get(id); if (!p || FR.has(id)) return false; p._gAsk = (CBZ.now || 0) + 40000; tell(id, { k: "ask", n: nameOf(), c: pg().color }); V++; return true; }
  let BID = null;
  if (net && net.onEv) net.onEv("gang", function (m) {
    if (m.to != null && m.to !== net.id) return; const p = net.players.get(m.id), n = p && p.name || "A friend"; if (!p) return;
    if (m.k === "ask") { BID = { id: m.id, name: n, gang: clean(m.n, 24), until: (CBZ.now || 0) + 38000 }; if (CBZ.speech && CBZ.speech.phone) CBZ.speech.phone(n + ": Come and be one of " + BID.gang + ".", { secs: 4 }); if (CBZ.phoneBuzz) CBZ.phoneBuzz(); }
    else if (m.k === "in" && pg()) { FR.add(m.id); sent = ""; post("", n + " is in."); share(); }
    else if (m.k === "no") { p._gAsk = 0; post("", n + " said no."); }
    else if (m.k === "bye") { if (THEIR && THEIR.id === m.id) THEIR = null; if (FR.delete(m.id)) post("", n + " is out."); }
    else if (m.k === "who") { if (BID && BID.id === m.id) BID = null; if (!THEIR || THEIR.id !== m.id) REST = []; THEIR = { id: m.id, name: clean(m.n, 24), color: m.c, n: +m.s || 2, list: (Array.isArray(m.l) ? m.l : []).slice(0, 40).map(function (s) { return clean(s, 32); }).filter(function (s) { return s !== net.name; }) }; V++; }
    else if (m.k === "say") { const x = clean(m.x, 220); if (!x) return; const at = m.at && isFinite(m.at.x) && isFinite(m.at.z) ? { x: Math.round(m.at.x), z: Math.round(m.at.z), n: clean(m.at.n || "", 60) } : undefined; if (THEIR && THEIR.id === m.id && !pg()) put({ f: clean(m.f, 32), t: x, at: at }); else if (pg() && FR.has(m.id)) { put({ f: n, t: x, at: at }); for (const id of FR) if (id !== m.id) tell(id, { k: "say", f: n, x: x, at: at }); } if (CBZ.speech && CBZ.speech.phone && !(CBZ.phoneOn && CBZ.phoneOn("chat"))) CBZ.speech.phone((m.f && THEIR ? clean(m.f, 32) : n) + ": " + x, { secs: 4 }); }
  });

  // ================================================================ BY THE THUMB, WHILE IT IS NEW
  const words = function () {
    const n = CBZ.now || 0; if (BID && n < BID.until) return { name: BID.name, set: [{ id: "gc-in", label: "Accept", fn: function () { tell(BID.id, { k: "in" }); THEIR = { id: BID.id, name: BID.gang, n: 2, list: [BID.name] }; REST = []; BID = null; V++; } }, { id: "gc-no", label: "Reject", fn: function () { tell(BID.id, { k: "no" }); BID = null; } }] };
    if (!ASKED || n > ASKED.near || CBZ.phoneOn && CBZ.phoneOn()) return null; return { name: ASKED.from, set: ASKED.set.map(function (c) { return { id: "gc-" + c.id, label: c.label, fn: function () { settle(c.id); } }; }) };
  }; words.seated = true; (CBZ.dockWords = CBZ.dockWords || []).push(words);
  let slow = 0; CBZ.onUpdate(41.97, function (dt) {
    if (g.mode !== "city" || g.state !== "playing") return; dt = Math.min(dt || 0, 0.25); for (let i = LATER.length - 1; i >= 0; i--) if ((LATER[i].t -= dt) <= 0) { const f = LATER.splice(i, 1)[0].fn; f(); }
    if (ASKED && (CBZ.now || 0) > ASKED.until) settle(null); if ((slow += dt) > 1.2) { slow = 0; if (THEIR && !(live() && net.players.has(THEIR.id))) { THEIR = null; REST = []; V++; } if (pg()) watch(); else SEEN = null; }
  });

  CBZ.gangChat = {
    man: manOf, number: idOf, tell: order, meet: meet,
    post: post, whisper: whisper, members: members, rename: rename, ask: ask, say: say, invite: invite, size: size, name: nameOf, has: mine, list: function () { return L(); }, changed: function () { return V; }, open: function () { return CBZ.phoneOpen ? CBZ.phoneOpen("chat") : false; },
    asked: function () { return ASKED; }, answer: settle, unread: function () { return mine() ? UNREAD : 0; }, read: function () { UNREAD = 0; }, leave: function () { if (THEIR) { tell(THEIR.id, { k: "bye" }); THEIR = null; REST = []; V++; } },
    threat: function (id) { const m = manOf(id), s = m && CBZ.cityMemberStats ? CBZ.cityMemberStats(m) : m && m.gstat; if (!s) return ""; s.loyalty = Math.max(0, s.loyalty - 0.15); s.fear = Math.min(1, (s.fear || 0) + 0.25); return s.loyalty < 0.35 ? "Keep talking. See who's still here tomorrow." : "I had your back. Remember that."; },
    color: function () { return pg() ? pg().color : THEIR ? THEIR.color : null; }, yours: function () { return !!pg(); }, save: function () { const p = pg(); return p && p.chat && p.chat.length ? p.chat.slice(-40) : undefined; }, restore: function (l) { if (pg() && Array.isArray(l)) pg().chat = l.slice(-40); SEEN = null; }, friends: FR
  };
})();

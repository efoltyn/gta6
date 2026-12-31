/* ============================================================
   city/exile.js — THE ONE WHO SAT THERE BEFORE YOU IS STILL SOMEWHERE.

   Owner (2026-12-29): "whether president is alive and detained or killed or flees makes a difference and the president's
   relationship and yours with the generals and military matters and President might get taken in by ally and they might
   send military etc etc full circle and ability for president to be re-installed".

   A ruler who was put out of the house used to be a line in the news. He goes on now, and where he goes on is what comes next:
     HELD       by you: nobody drops anything on a house he sits in. His general rings: let him walk. No: they come for him.
     DEAD       nobody can be put back. A general who liked him comes all the same, with everything he has, and stays himself.
     FLED       with an army that likes him he is at the barracks and comes back with it. Without one he crosses a border.
     SIGNED     and walked out: he crosses it too, slower, and the army has a paper to look at.
     ABROAD     the best friend of the country takes him in. He stands in that ruler's garden, a person like any other: he can be
                talked to, paid to give it up, handed over, shot. The friend rings: give it back. No: soldiers in lorries.
   HE IS PUT BACK through the same door he left by, and whoever sits there then is out. When it was YOU who sat there, all of it is yours:
   a friend's door is open, his soldiers can be asked for, a loyal general waits for a word.
   So do two who are not you: countries lose their rulers and get them back while you are elsewhere.

   THE SIEGE  comes in that order when you are there to see it: a call, the sirens, aircraft over the forecourt, tanks on the road,
              lorries at the gate. What the army does not have does not come (polwar.js, frontier/under.js), and an army whose general was
              shot has nobody to send for the first two.

   Kept: cityWorld.exile = { c: { i: { n: [name, "m"|"f"], sid, st: held|dead|barracks|abroad|road|gone, k: host, d, by, l: how the army
         stood to him, tries, at } }, y: { i: the same of a player who sat there, you: "player" | "net:<name>" } }
   API  CBZ.exile { put(i, why, o), row(i), alive(i), host(i, not), back(i, by), answer(i, what, yes), comes(i), siege(i, who, o), took(who, o),
                    drop(i), hand(i, k), find(name), body(i), mine(), order(k, i), day(), state() }
   LOAD: after city/generals.js, city/takeover.js, city/patrons.js, city/presjunta.js, src/frontier (reads it late). No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.exile || !CBZ.onUpdate || !CBZ.takeover || !CBZ.generals) return;
  const g = CBZ.game || {}, G = CBZ.generals, TK = CBZ.takeover, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[exile]", e); return d; } };
  const F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; }, Q = function () { const f = F(); return f && f.realm; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, clock = function () { return CBZ.worldDay ? CBZ.worldDay() + (CBZ.paceTime ? CBZ.paceTime() % 1 : 0) : day(); };
  const H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, me = function () { return CBZ.player && CBZ.player.pos; }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); }, phone = !!CBZ.isMobileDevice;
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : g.cityWorld; return w ? w.exile || (w.exile = { c: {}, y: {} }) : { c: {}, y: {} }; }, row = function (i) { return book().c[i] || null; }, own = function (i) { return book().y[i] || null; };
  const wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); }, text = function (from, t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: t, priority: 2 }); }); };
  const cid = function (i) { if (Q()) return Q().id(i); const p = CBZ.polity && CBZ.polity.list ? (CBZ.polity.list("country") || []).find(function (r) { return r && r.office; }) : null; return p ? p.id : "republic"; }, rec = function (i) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(cid(i)) : null; }, seatRec = function (i) { const f = F(); return i && f ? CBZ.polity.get(f.townId(i)) : rec(0); };
  const name = function (i) { return Q() ? Q().short(i) : "the Republic"; }, holder = function (i) { const r = seatRec(i); return r && r.office ? r.office.holder || null : null; }, yours = function (i) { return holder(i) === "player" && !(i && Q() && Q().row(i).over != null); }, isNet = function (h) { return /^net:/.test(h || ""); };
  const guest = function () { return !!(CBZ.worldIsMine && !CBZ.worldIsMine()); }, near = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }, unseen = function (q) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: q.x, y: (q.y || 0) + 1.2, z: q.z }); };
  const mil = function (i) { return CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(cid(i)); }, null) : null; }, power = function (i) { const L = CBZ.terms && CBZ.terms.land; return L ? L.power(cid(i)) : 50; };
  const gone = function (p) { return !p || p.dead || p._gone || p.collected || CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0 && !p._dormant; }, him = function (e) { return e.n[1] === "f" ? "her" : "him"; }, he = function (e) { return e.n[1] === "f" ? "she" : "he"; }, Cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const ALIVE = { held: 1, barracks: 1, abroad: 1, road: 1 };

  // ================================================================ where he goes
  // who would take him in: the best friend his country had, one that has a ruler of its own (somebody's face, not yours and not his who did it)
  function host(i, not) {
    const q = Q(); if (!q) return null; let b = null, bv = 12; for (let k = 0; k < q.N; k++) { if (k === i || k === not || q.head(k) !== k) continue; const h = k ? holder(k) : holder(0); if (h === "player" || isNet(h) || k && yours(k)) continue; const f = F(), same = f.state && k && i && f.state.form(k) === f.state.form(i) ? 8 : 0, w = f.places, far = w && w[i] && w[k] ? Math.hypot(w[i][1] - w[k][1], w[i][2] - w[k][2]) / 260 : 0, v = Math.min(30, q.likes(k, i)) + (q.allied(i, k) ? 45 : 0) + same + Math.min(6, power(k) * 0.02) - far + 14 + H(i, k, 0xa11) * 14; if (v > bv) { bv = v; b = k; } } return b;
  }
  /* He is out of the house. o: { n: [name, g], sid, you: that was a player ("player" or "net:<name>"), by: who has it now, l: how the army stood to him } */
  // what the country is: his comes back with him (one who was elected is no dictator because soldiers opened the door for him)
  const form = function (i) { const f = F(), R = rec(i); return i && f ? f.state && f.state.form(i) || null : R && R.govType || null; };
  function put(i, why, o) {
    if (guest()) return !!(o && o.you === "player"); o = o || {}; const n = o.n && o.n[0] ? o.n.slice() : ["The old ruler", "m"], shelf = book()[o.you ? "y" : "c"], was = shelf[i]; if (!o.you && isNet(o.sid)) return null; if (was && was.d === day() && was.n[0] === n[0] && was.st !== "gone") return was;
    const l = o.l == null ? 50 : o.l, by = o.you && S && S.i === i ? S.who : o.by || null, who = /^(?:back:|net:)?(\d+)$/.exec(String(by || "")), k = host(i, who ? +who[1] : null), e = shelf[i] = { n: n, sid: o.sid || null, you: o.you || null, st: "gone", f: o.f || form(i), k: k, d: day(), by: by, l: Math.round(l), tries: 0, at: clock() };
    if (why === "dead") e.st = "dead"; else if (why === "held") e.st = "held"; else if (why === "fled" && l >= 58 && !G.lame(i) && by !== "army") e.st = "barracks"; else if (k != null) { e.st = "abroad"; e.at = clock() + (why === "gave" ? 0.5 : 0.15); } save();
    if (e.st === "abroad" && !e.you) later(function () { if (row(i) === e && e.st === "abroad") wire(n[0] + " has fled to " + name(k) + ", where " + rulerOf(k) + " has offered " + him(e) + " a place to stay."); }, 50); if (e.you) e.ring = clock() + 0.02; return e;
  }
  const rulerOf = function (k) { const q = Q(), h = q && q.ruler ? q.ruler(k) : null; return h && h.name || name(k); }, LATER = [], later = function (f, s) { LATER.push({ f: f, t: s }); };
  const alive = function (i) { const e = row(i); return !!(e && ALIVE[e.st]); };
  // under whatever name somebody says it: { i, e }
  function find(n) { const b = book(); for (const k in b.c) { const e = b.c[k]; if (e && ALIVE[e.st] && (e.n[0] === n || e.sid && e.sid === n || "ex:" + k === n)) return { i: +k, e: e }; } return null; }
  // the countries that were yours and are not
  const mine = function () { const b = book(), me_ = G.self(), L = []; for (const k in b.y) if (b.y[k].you === me_ && holder(+k) !== "player") L.push(+k); return L; };
  // that body, if it stands about anywhere
  function body(i) { const e = row(i); if (!e) return null; for (const p of CBZ.cityPeds || []) if (p && !p.dead && (p._exile === i || p._exRuler === i || e.sid && p._sid === e.sid) && (p.name === e.n[0] || p._exile === i)) return p; return null; }

  // ================================================================ he is back
  function back(i, by) {
    if (guest()) return true;                                                               // (the host does it: net/netnation.js)
    const e = row(i), f = F(), P = CBZ.presidency; if (!e || !ALIVE[e.st]) return false; const y = yours(i), h = holder(i), B = book();
    const p = body(i), R = rec(i), line = by === "army" ? "The army has returned " + e.n[0] + " to power in " + name(i) + "." : by != null && by !== "word" && isFinite(by) ? "Soldiers of " + name(+by) + " have returned " + e.n[0] + " to power in " + name(i) + "." : e.n[0] + " is back in power in " + name(i) + "."; e.st = "back"; if (isNet(h)) put(i, "fled", { you: h, n: [String(h).slice(4), "m"], by: by, l: G.loyal(i) });      // (another player sat there: he may come back too)
    if (i && f) {
      const q = Q(), r = q.row(i), t = f.towns && f.towns.find(function (t) { return t.id === i; }); if (r.over != null) q.free(i, "back"); r.gov = e.n.slice(); if (f.mayors) f.mayors[i] = r.gov; if (r.slain) r.slain.next = null; if (t && t.mayor && t.mayor !== p) t.mayor._stale = true;
      if (y && f.chair) f.chair.lose(i, "coup"); else { const s = seatRec(i); if (s && s.office) { if (isNet(s.office.holder)) s.office.holder = null; s.vacuum = null; if (CBZ.officials && CBZ.officials.reseat) safe(function () { CBZ.officials.reseat(f.townId(i)); }); } } if (t && p && !p.restraint) { t.mayor = p; p._exRuler = p._exile = null; }
    } else {
      if (h === "player" && P && P.oust) safe(function () { P.oust({ how: "coup", title: "THE PRESIDENT IS BACK", line: "Soldiers stormed the White House and put " + e.n[0] + " back in office. They let you go." }); }); if (R && R.office) { if (e.sid) R.office.holder = e.sid; R.vacuum = null; if (R.office.deputy === e.sid) R.office.deputy = null; }
      if (P && P.emit) safe(function () { P.emit("succession", { successor: { sid: e.sid, name: e.n[0], how: "restored" }, day: day() }); }); if (p) p._exRuler = p._exile = null;
    }
    if (R) R.approval = Math.max(46, Math.min(70, (R.approval || 50) * 0.4 + 32)); if (by != null && isFinite(by) && Q() && +by !== i) { Q().sour(i, +by, 40); if (!Q().allied(i, +by)) Q().ally(i, +by, true); } else if (by === "word" && e.k != null && Q()) Q().sour(i, e.k, 24);
    const b = tkRow(i); if (b) { b.army = null; b.open = null; } G.row(i).m = 8; G.row(i).w = null; if (B.c[i] === e) delete B.c[i]; if (e.f && form(i) !== e.f) safe(function () { if (i) f.state.seize(i, e.f, line); else { CBZ.regimes.transition(R, e.f, day(), 0); wire(line); } }); else wire(line); if (f && f.arms && f.arms.heard && i) f.arms.heard("back", i, "The old leader's back. Can you believe it?", 9); if (Q() && Q().flags) Q().flags(); save(); return true;
  }
  const tkRow = function (i) { const w = g.cityWorld; return w && w.takeover && w.takeover.c && w.takeover.c[i] || null; };
  const drop = function (i) { if (guest()) return true; const e = row(i); if (!e) return false; e.st = "gone"; const p = body(i); if (p) { p._exile = p._exRuler = null; } wire(e.n[0] + " has given up " + name(i) + " and signs whatever is put on the table."); save(); return true; };
  function dead(i, p) { const e = row(i); if (!e || e.st === "dead") return; const at = e.st, k = e.k; e.st = "dead"; const y = p && p._presByPlayer; if (at === "abroad" && k != null && !(p && p._exile === i)) wire(e.n[0] + " of " + name(i) + " is dead. " + Cap(he(e)) + " was killed before reaching the border."); else if (at === "abroad" && k != null) { wire(e.n[0] + " of " + name(i) + " was shot and killed while staying in " + name(k) + "."); const m = CBZ.terms && CBZ.terms.land.mine(); if (y && m && Q()) Q().sour(k, Q().index(m), -45); if (y && F() && F().favor && k) F().favor(k, -30, "You had somebody killed at my home. In front of my kids.", "exile" + day()); } else if (at === "held" && y) wire(e.n[0] + " of " + name(i) + " is dead. " + Cap(he(e)) + " was handcuffed at the time."); if (e.l > 45 && yours(i)) G.shaken(i, -Math.round((e.l - 35) * 0.5), "He had the last leader shot."); save(); }

  // ================================================================ the calls
  /* What is asked is on the paper as it always is (city/terms.js), so it can be done; what comes of a yes and a no is answer(), which runs where
     the world runs (the host's), whoever took the call */
  function call(i, kind) {
    const said = function (yes) { CBZ.exile.answer(i, kind, yes); };                      // (by its public name: in a guest's hand the host hears it, net/netnation.js)
    const e = kind === "word" || kind === "door" ? own(i) : row(i), O = CBZ.patrons, T = CBZ.terms; if (!e || !O || !O.offer) return false; const m = mil(i), men = Math.max(20, Math.round((m && m.soldiers || 30) * 0.4)), free = { k: "release", by: "a", x: e.sid || e.n[0], xt: "person" }, give = { k: "restore", by: "a", x: e.n[0], xt: "person", l: cid(i) }, GP = G.party(i), key = "exile:" + i + ":" + kind + ":" + e.tries, o = { key: key, id: GP.key, role: "Army of " + name(i), voice: "This is the General. Call me back right now.", yes: function () { said(1); }, no: function () { said(0); }, cannot: function () { said(0); }, miss: function () { said(0); } };
    if (kind === "free") return !!O.offer(GP, "I know you're holding " + e.n[0] + ". I've got " + men + " soldiers ready to come get " + him(e) + ". Let " + him(e) + " go and we'll leave you alone.", [free], Object.assign(o, { thanks: "Good. Just let " + him(e) + " walk out the front door.", bye: "Then we're coming in to get " + him(e) + "." }));
    if (kind === "leave") return !!O.offer(GP, e.n[0] + " is here with me, and the army's backing " + him(e) + ". You need to give up power. Walk out the front door and nobody gets hurt.", [give], Object.assign(o, { thanks: "Good. You're doing the right thing.", bye: "Then we're coming in. You had your chance." }));
    if (kind === "ally") { const k = e.k, B = T.country(cid(k)); if (!B || B.you) return false; return !!O.offer(B, (e.tries ? "I already asked you nicely. " : "") + e.n[0] + " is staying with me, and as far as I'm concerned " + he(e) + "'s still the leader of " + name(i) + ". Step down and let " + him(e) + " come back, or I'll send my army.", [give], Object.assign(o, { id: "land:" + k, role: "Leader of " + name(k), voice: "We need to talk about " + e.n[0] + ". Call me back.", thanks: "Thank you. That's the right decision.", bye: "Then my army's coming." })); }
    if (kind === "word") return !!O.offer(GP, "My soldiers don't want to work for the new guy. If you want to come back, we'll help you take the house tonight.", [{ k: "restore", by: "b", x: "other", xt: "who", l: cid(i) }], Object.assign(o, { thanks: "Good. We'll go in tonight. Stay away from the house until it's over.", bye: "Okay. I understand. Good luck.", miss: function () { } }));
    if (kind === "door") { const k = e.k; if (!O.ring) return false; return !!O.ring({ key: key, id: "land:" + k, name: rulerOf(k), role: "Leader of " + name(k), line: "I saw what happened on the news. You can stay with me as long as you need. And if you want to take your country back, I'll give you soldiers.", voicemail: "I saw the news. If you need somewhere to stay, come here.", choices: [{ id: "yes", label: "Accept", run: function () { const f = F(), s = f && f.seats && f.seats[k], M = CBZ.fullMap; if (s && M && M.setWaypoint) safe(function () { M.setWaypoint(s.x, s.z, rulerOf(k)); }); return { ok: true, line: "Good. Just come to the front gate, they'll be expecting you." }; } }, { id: "no", label: "Reject", run: function () { return { ok: true, line: "Okay. The offer stands if you change your mind." }; } }] }); }
    return false;
  }
  // (whoever sits there, here or at the other end of the wire)
  function rings(i, kind, to) { const h = to || holder(i); if (h === "player") return call(i, kind); const N = CBZ.net, K = CBZ.netNation, id = isNet(h) && K ? K.idOf(h.slice(4)) : null; if (id != null && N.sendEv) { N.sendEv({ e: "exile", op: "call", to: id, i: i, k: kind }); return true; } return false; }
  function answer(i, kind, yes) {
    const e = kind === "word" ? own(i) : row(i); if (guest()) return true; if (!e) return false; const b = tkRow(i);
    if (kind === "free") { if (yes) { const p = body(i); e.st = e.k != null ? "abroad" : "gone"; e.at = clock() + 0.3; if (p && !p.restraint && CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "exile" }); }); if (p) p._exRuler = null; G.row(i).y = Math.min(90, G.row(i).y + 12); if (b) b.army = null; wire("The new ruler of " + name(i) + " has let " + e.n[0] + " go. The army picked " + him(e) + " up outside."); save(); return true; } siege(i, "army", {}); }
    else if (kind === "leave") { if (yes) { if (e.st !== "back") back(i, "army"); } else siege(i, "army", {}); }
    else if (kind === "ally") { if (yes) { if (row(i) && e.st !== "back") back(i, String(e.k)); } else { e.tries++; e.at = clock() + 2 + H(i, day(), 0xa12) * 2; if (Q()) Q().sour(e.k, i, -20); if (power(e.k) < power(i) * 0.45) { wire(rulerOf(e.k) + " has decided not to send troops to " + name(i) + "."); e.tries = 9; } else { wire("Soldiers of " + name(e.k) + " are on the road to " + name(i) + "."); e.go = clock() + 0.12; } save(); } }
    else if (kind === "word") { if (yes) siege(i, "army", { to: e.you, quick: true }); else e.l = 40; }
    return true;
  }
  /* THE ARMY HAS MADE UP ITS MIND AGAINST WHOEVER HAS THE DESK (takeover.js armyStep): it says so first, when there is somebody it could have back */
  function comes(i) {
    if (S) return false; const e = row(i); if (e && e.st === "held" && !e.asked) { e.asked = 1; if (rings(i, "free")) return true; } if (e && e.st === "barracks" && !e.asked) { e.asked = 1; if (rings(i, "leave")) return true; }
    if (e && e.st === "dead" && yours(i)) text("General " + G.last(i), "You killed a friend of mine. We're on our way to that house, and there's no point in running."); return siege(i, "army", {});
  }

  // ================================================================ THE SIEGE
  let S = null; const AIR = { rich: "f35", poor: "f16" };
  // before the house: `side` across, `out` away from its door
  function front(i, side, out) { const f = F(); if (i && f && f.seats && f.seats[i]) { const s = f.seats[i], c = Math.cos(s.ry), n = Math.sin(s.ry); return { x: s.x + side * c + out * n, z: s.z - side * n + out * c }; } const s = CBZ.presidency && CBZ.presidency.site ? CBZ.presidency.site() : null; if (!s || !s.gate) return null; const d = s.gate.z > s.cz ? 1 : -1; return { x: s.gate.x + side, z: (s.gate.z + s.cz) / 2 + d * out }; }
  const HOUSE = function (i) { const f = F(); return i && f && f.seats && f.seats[i] ? f.seats[i] : front(i, 0, 0); };
  // the nearest of everybody who is here (a friend's house is as good a place to watch from as yours)
  function eye(q) { let b = me(), d = b ? near(b, q) : 1e9; if (CBZ.netRemoteList) for (const r of safe(function () { return CBZ.netRemoteList([]); }, []) || []) { const p = r && (r.pos || r); if (p && isFinite(p.x) && near(p, q) < d) { d = near(p, q); b = p; } } return { p: b, d: d }; }
  /* who: "army" (its own), "back:<k>" (soldiers of k). o: { to: whom they put there, else the old one or their general; quick: no aeroplanes, he is not a target } */
  const FAR = {};
  function siege(i, who, o) {
    if (guest()) return true; o = o || {}; const f = F(), r = f && f.rising, q = HOUSE(i); if (S || r && r.now || !q) return false; const e = row(i), k = who === "army" ? i : +who.slice(5), d = eye(q).d, m = mil(k) || {}, u = f && f.under && f.under.stock ? safe(function () { return f.under.stock(k); }, null) : null;
    // nobody is looking: the lorries still need their time. Whoever gets there before them sees them come
    if (d > 340) { if (FAR[i]) return false; FAR[i] = 1; wire(who === "army" ? "Army trucks have left the base in " + name(i) + "." : "A column of " + name(k) + "'s army has crossed into " + name(i) + "."); later(function () { delete FAR[i]; const h = HOUSE(i); if (h && eye(h).d <= 340 && siege(i, who, o)) return; reckon(i, who, o); }, 40); return true; }
    const inHouse = e && e.st === "held" && (function () { const p = body(i), h = TK.house(i); return p && h && near(p.pos, h) < Math.max(h.w, h.d) + 14; })(), lame = who === "army" && G.lame(i), hits = !inHouse && !lame && !o.quick;
    S = { i: i, who: who, k: k, o: o, t: 0, ph: "road", held: !!inHouse, jets: hits && (m.planes || 0) > 0 ? Math.min(phone ? 1 : 2, m.planes) : 0, rockets: hits && (u ? u.missiles : m.missiles || 0) > 0 ? 1 : 0, tanks: lame ? 0 : Math.min(phone ? 1 : 2, u ? u.tanks : (m.soldiers || 0) > 60 ? 2 : 0), f: null };
    wire(who === "army" ? "Army trucks" + (S.tanks ? " and tanks" : "") + " have left the base in " + name(i) + "." : "A column of " + name(k) + "'s army has crossed into " + name(i) + "."); if (S.jets && holder(i) === "player") later(function () { text("Your chief of staff", "I can hear jets coming in. Get away from the windows and get downstairs!"); }, 6); save(); return true;
  }
  const tone = function (on) { const W = CBZ.warHome; if (W && W.siren) safe(function () { W.siren(!!on); }); };
  function jets() { const a = front(S.i, H(S.i, day(), 0xa13) < 0.5 ? -15 : 15, 27), m = mil(S.k) || {}, b = F() && F().bases && F().bases[S.k]; if (!a || !CBZ.cityStrikeFlight) return; const ok = safe(function () { return CBZ.cityStrikeFlight({ x: a.x, z: a.z, jets: S.jets, bombs: 2, airframe: (m.soldiers || 0) > 120 ? AIR.rich : AIR.poor, from: b ? { x: b.x != null ? b.x : b.gate.x, z: b.z != null ? b.z : b.gate.z } : undefined, by: null, byPlayer: false, stateAct: true, side: "enemy", label: "the forecourt" }); }, null); if (ok) wire("Military jets are bombing the leader's house in " + name(S.i) + "."); }
  function rocket() { const f = F(), b = f && f.bases && f.bases[S.k], a = front(S.i, H(S.i, day(), 0xa14) < 0.5 ? 13 : -13, 31), m = mil(S.k); if (!a || !b || !b.at || !CBZ.cityCruiseMissile || !m) return; const q = b.at(24, 38); if (m.missiles > 0) m.missiles--; safe(function () { CBZ.cityCruiseMissile({ from: { x: q.x, z: q.z }, target: a, delay: 1, byPlayer: false, by: null, site: "town:missile" }); }); }
  function tanks() {
    const A = CBZ.army, G_ = CBZ.roadGraph, L = CBZ.frontline, at0 = front(S.i, 0, 40); if (!S.tanks || !A || !A.spawnForce || !at0) return; let from = null, to = at0, road = false; const p = eye(HOUSE(S.i)).p, f = F(), bs = f && f.bases && f.bases[S.i], R_ = CBZ.city && CBZ.city.arena && CBZ.city.arena.roads;
    // (up the road: from their own barracks, or from the border)
    const W = !G_ || !R_ || !R_.length ? null : S.k !== S.i ? L && L.warRoad ? safe(function () { return L.warRoad(cid(S.k), cid(S.i)); }, null) : null : bs && bs.gate ? safe(function () { const q = G_.route(G_.of(R_), { x: bs.gate.x, z: bs.gate.z }, at0); return q && q.ok !== false && q.pts && q.pts.length > 1 ? { P: G_.path(q.pts, q.pts.map(function () { return 0; }), null) } : null; }, null) : null;
    if (W && W.P) for (let d = 40; d < 1100 && d < W.P.len && !from; d += 40) { const q = G_.pathAt(W.P, W.P.len - d), a = near(q, at0); if (a > 170 && a < 460 && near(q, p) > 130 && unseen(q)) { from = q; road = true; } }
    if (!from) { const h = Math.atan2(to.x - HOUSE(S.i).x, to.z - HOUSE(S.i).z); for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) for (const r of [190, 230, 160]) { const q = { x: to.x + Math.sin(h + a) * r, z: to.z + Math.cos(h + a) * r }; if (from || near(q, p) < 110 || !unseen(q) || CBZ.cityWaterAt && CBZ.cityWaterAt(q.x, q.z) || CBZ.queryCollidersNear && (CBZ.queryCollidersNear(q.x, q.z, 7) || []).some(function (c) { return c && !c.disabled && c.y1 > 1.2; })) continue; from = q; } }
    if (!from) return; /* (off to the side they come from: the lorries want the middle) */ { const a = front(S.i, 27, 40), b = front(S.i, -27, 40); to = near(a, from) < near(b, from) ? a : b; }
    S.f = safe(function () { return A.spawnForce({ id: "siege:" + S.i + ":" + day(), side: S.who === "army" ? "coup" : cid(S.k), nation: cid(S.k), hostile: yours(S.i) && S.o.to !== "player" ? "always" : "never", units: ["m1_abrams*" + S.tanks], training: "pro", gun: "ak47", at: { x: from.x, z: from.z }, face: to, order: road ? { type: "route", route: [to], speed: 10 } : { type: "move", at: to } }); }, null);          // (a column keeps to the road; across a field each finds its own way)
  }
  // the lorries. In the White House with its President at home it is the storm of that house (city/presjunta.js)
  function lorries() {
    const i = S.i, f = F(), r = f && f.rising, J = CBZ.presJunta; if (!i && holder(0) === "player" && J && J.start && J.can && J.can()) { const e = row(0), S_ = S; if (safe(function () { return J.start({ general: { name: S.who === "army" ? G.of(0).name : rulerOf(S.k), sid: S.who === "army" ? G.of(0).sid : null }, done: function (kind) { S_.over = kind; if (kind !== "failure") later(function () { took(S_.who, S_.o); }, 2.5); else lost(0, S_.who); } }); }, false)) { S.live = "junta"; return true; } }
    if (r && r.rise && safe(function () { return r.rise(i, S.who, { men: 14, to: S.o.to, siege: 1 }); }, false)) { S.live = "rise"; return true; } return false;
  }
  function step(dt) {
    S.t += dt; const q = HOUSE(S.i), E = eye(q), a = S.t, f = F(); if (S.ph !== "in" && E.d > 460) { const s = S; end(); reckon(s.i, s.who, s.o); return; }
    if (S.ph === "road") { if (!S.sir && a > 14 && (S.jets || S.rockets)) { S.sir = 1; tone(true); } if (!S.rk && a > 24 && S.rockets) { S.rk = 1; rocket(); } if (!S.jt && a > 30 && S.jets) { S.jt = 1; jets(); } if (!S.tk && a > (S.jets || S.rockets ? 44 : 10)) { S.tk = 1; tanks(); } if (a > (S.jets || S.rockets ? 62 : 24)) { if (S.sir) tone(false); if (lorries()) { S.ph = "in"; S.t = 0; } else if (a > 130) { const s = S; end(); reckon(s.i, s.who, s.o); } } return; }
    if (S.ph === "in") { const on = S.live === "junta" ? !S.over && CBZ.presJunta.on !== false && S.t < 600 : !!(f && f.rising && f.rising.now && f.rising.now.i === S.i); if (!on) end(); }
  }
  // the tanks turn round, and are gone once nobody sees them
  const LEFT = []; function end() { if (S.sir) tone(false); if (S.f) LEFT.push({ f: S.f, i: S.i, t: 0 }); S = null; }
  function away(dt) { for (let n = LEFT.length - 1; n >= 0; n--) { const q = LEFT[n], A = CBZ.army, st = safe(function () { return A.status(q.f); }, null); q.t += dt; if (!st || q.f.gone) { LEFT.splice(n, 1); continue; } if (!q.off && q.t > 25) { q.off = 1; const b = F() && F().bases && F().bases[q.i], to = b && b.gate ? { x: b.gate.x, z: b.gate.z } : front(q.i, 0, 220); safe(function () { A.orderForce(q.f, { type: "route", route: [to], speed: 9 }); }); } if (q.t > 60 && (!isFinite(st.x) || near(me(), st) > 300 || q.t > 400 && unseen(st))) { safe(function () { A.disband(q.f); }); LEFT.splice(n, 1); } } }

  // where nobody is: numbers
  function reckon(i, who, o) {
    const f = F(), r = f && f.rising; if (i && r) { r.rise(i, who, Object.assign({ men: 24, far: 1 }, o)); return; } const R = rec(i), a = R && isFinite(R.approval) ? +R.approval : 50, k = who === "army" ? 0 : +who.slice(5), p = who === "army" ? Math.max(0.2, Math.min(0.88, 0.5 + (50 - a) / 110 + (o && o.to && G.ours(0, o.to) ? 0.22 : 0) - (G.lame(0) ? 0.25 : 0))) : Math.max(0.08, Math.min(0.7, power(k) / (power(k) + power(0) * 1.3))); if (H(i, day(), 0xa15) < p) took(who, o || {}); else lost(i, who);
  }
  // THE WHITE HOUSE IS THEIRS (a town's seat: frontier/rising.js seize)
  function took(who, o) {
    o = o || {}; if (o.to) { const r = TK.claim(0, o.to, { force: true, name: isNet(o.to) ? o.to.slice(4) : null }); if (r && r.ok) return true; } const e = row(0); if (e && ALIVE[e.st] && back(0, who === "army" ? "army" : who.slice(5))) return true; if (who !== "army") return lost(0, who);
    const w = G.of(0), P = CBZ.presidency, R = rec(0); if (holder(0) === "player" && P && P.oust) safe(function () { P.oust({ how: "coup", line: "The army stormed the White House and removed you from power. General " + w.name + " is running the country now." }); }); if (R && R.office) { if (CBZ.regimes && R.govType !== "dictatorship") safe(function () { CBZ.regimes.transition(R, "dictatorship", day(), 0); }); R.office.holder = w.sid; R.vacuum = null; R.approval = 38; } wire("General " + w.name + " has taken power and is about to address the nation from the White House."); save(); return true;
  }
  function lost(i, who) { const e = row(i); if (who === "army") { G.shaken(i, 6); if (yours(i)) G.row(i).y = Math.min(90, G.row(i).y + 8); wire("The coup in " + name(i) + " has failed. The army says it's loyal to the government again."); if (e && e.st === "barracks") { e.st = e.k != null ? "abroad" : "gone"; e.at = clock() + 1.5; } } else { const k = +who.slice(5); wire("Soldiers of " + name(k) + " failed to take the leader's house in " + name(i) + "."); if (Q()) { Q().sour(i, k, -30); Q().worn(k, "base", 0.12); } } save(); return false; }

  // ================================================================ in that garden: a person like any other
  let B = null;
  function garden() {
    const f = F(), p = me(); if (!f || !p) return; if (B) { const e = row(B.i); if (!B.p || B.p.dead) { if (B.p && B.p.dead) dead(B.i, B.p); rest(); return; } if (gone(B.p)) { rest(); return; } if (B.p.restraint || CBZ.custody && CBZ.custody.jobOf && CBZ.custody.jobOf(B.p)) { if (e && e.st !== "held") { e.st = "held"; B.p._exRuler = B.i; save(); } return; } if (!e || e.st !== "abroad" || near(B.p.pos, p) > 210 && unseen(B.p.pos)) rest(true); else if (near(B.p.pos, p) < 7) B.p.nameKnown = true; return; }
    const b = book(); for (const k in b.c) { const e = b.c[k]; if (!e || e.st !== "abroad" || e.k == null || clock() < e.at) continue; const s = f.seats[e.k] || (e.k ? null : HOUSE(0)); if (!s || near(s, p) > 150) continue; const q = front(e.k, -9, 11); if (!q || near(q, p) < 30 && !unseen(q) || !CBZ.cityPostNpc) continue; const y = f.height ? Math.max(0, f.height(q.x, q.z)) : 0, a = Math.atan2(front(e.k, 0, 30).x - q.x, front(e.k, 0, 30).z - q.z);
      const m = safe(function () { return CBZ.cityPostNpc(q.x, q.z, { src: "exile", kind: "civilian", job: "In exile", archetype: "executive", outfit: "suit", name: e.n[0], gender: e.n[1], aggr: 0.2, wealth: 0.8, hp: 110, y: y }); }, null); if (!m) return; m.name = e.n[0]; m.job = "In exile"; m._exile = +k; if (e.sid) m._exSid = e.sid; if (CBZ.cityPostStand) safe(function () { CBZ.cityPostStand(m, { x: q.x, z: q.z, face: a, kind: "watch", relaxed: true, minStars: 9, leash: 20, radius: 0.5, tag: "exile" }); });
      const L = []; for (const u of [-1.7, 1.7]) { const z = front(e.k, -9 + u, 10), w = f.soldier ? f.soldier(e.k, { x: z.x, z: z.z, face: a }, { src: "exile", pieces: true }) : null; if (w) { if (CBZ.cityPostStand) safe(function () { CBZ.cityPostStand(w, { x: z.x, z: z.z, face: a, kind: "sentry", minStars: 9, leash: 30, radius: 0.5, tag: "exile" }); }); L.push(w); } } B = { i: +k, p: m, L: L }; return; }
  }
  function rest(all) { const q = B; B = null; if (!q) return; for (const m of (all ? [q.p] : []).concat(q.L)) if (m && !m.dead && !m.rage) { if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(m); }); } }
  /* HANDED OVER by the one who had him in the house: two of that country's soldiers bring him to your door, and yours have the cell */
  function hand(i, k) { if (guest()) return true; const e = row(i); if (!e || !ALIVE[e.st]) return false; e.st = "road"; e.at = clock() + 0.1; e.from = k == null ? e.k : k; wire(name(e.from) + " is sending " + e.n[0] + " back to " + name(i) + " under guard."); const p = body(i); if (p && p._exile === i && unseen(p.pos)) rest(true); save(); return true; }
  function brought(i, e) {
    const f = F(), p = me(), q = HOUSE(i); if (!q || !f || !f.soldier) { e.st = "held"; return; } if (clock() < e.at) return; if (near(p, q) > 90) { if (clock() > e.at + 1) { e.st = "held"; e.cell = 1; save(); } return; }
    for (const u of [0, 14, -14, 26, -26]) { const a = front(i, u, 46); if (!unseen(a) || near(a, p) < 22) continue; const m = safe(function () { return CBZ.cityPostNpc(a.x, a.z, { src: "exile", kind: "civilian", archetype: "executive", outfit: "suit", name: e.n[0], gender: e.n[1], aggr: 0.1, hp: 100 }); }, null); if (!m) return; m.name = e.n[0]; m.nameKnown = true; m._exRuler = i; const L = [-1, 1].map(function (s) { return f.soldier(e.from, { x: a.x + s * 1.1, z: a.z, face: 0 }, { src: "exile", pieces: true }); }).filter(Boolean); e.st = "held"; if (CBZ.custody && CBZ.custody.take) safe(function () { CBZ.custody.take(m, { by: "police", verb: "arrest", subdued: true, officers: L }); }); text(rulerOf(e.from), Cap(he(e)) + "'s outside your house with my guards, just like you asked. We're even now."); save(); return; }
  }

  // ================================================================ somebody of yours asks a friend for soldiers (city/terms.js restore)
  function order(k, i, to) { if (guest()) return true; if (S || F() && F().rising && F().rising.now) return false; return siege(i, "back:" + k, { to: to || null, quick: true }); }

  // ================================================================ the clock
  function watch() {
    const b = book(), T_ = clock(); for (const k in b.y) { const i = +k, e = b.y[k]; if (holder(i) === e.you) { delete b.y[k]; save(); } else if (e.ring && T_ > e.ring) { e.ring = null; if (e.l >= 58 && e.by !== "army" && !G.lame(i)) rings(i, "word", e.you); else if (e.k != null) rings(i, "door", e.you); save(); } }
    for (const k in b.c) {
      const i = +k, e = b.c[k]; if (!e) continue;
      if (e.st === "held") { const p = body(i); if (p && p.dead) { dead(i, p); continue; } const r = CBZ.custody && CBZ.custody.get ? CBZ.custody.get(e.sid || e.n[0]) || CBZ.custody.get(e.n[0]) : null, on = e.cell || p && (p.restraint || p.hostage || CBZ.custody && CBZ.custody.jobOf && CBZ.custody.jobOf(p)) || r && /^(?:held|convicted|transit|taken)$/.test(r.status); e.out = on ? 0 : (e.out || 0) + 1; if (e.out > 25) { e.out = 0; if (r && /dead|executed|killed/.test(r.status || "")) { dead(i, p); continue; } e.st = e.k != null ? "abroad" : "gone"; e.at = T_ + 0.4; if (p) p._exRuler = null; if (e.k != null) wire(e.n[0] + " has escaped to " + name(e.k) + "."); save(); } }
      else if (e.st === "road") brought(i, e);
      if (e.go && T_ > e.go) { if (!S && !(F() && F().rising && F().rising.now)) { e.go = null; siege(i, "back:" + e.k, {}); } }
    }
    for (const p of CBZ.cityPeds || []) if (p && p.dead && p._exRuler != null && !p._exSeen) { p._exSeen = 1; const e = row(p._exRuler); if (e && ALIVE[e.st] && p.name === e.n[0]) dead(p._exRuler, p); }
  }
  function morning() {
    if (guest()) return; const b = book(), d = day(); if (b.day === d) return; b.day = d; let one = false;
    for (const k in b.c) {
      const i = +k, e = b.c[k]; if (!e) continue; const h = holder(i), pl = h === "player" || isNet(h); if (e.st === "barracks" && d - e.d >= 1 && !(tkRow(i) || {}).army) { if (pl) comes(i); else if (!one) { one = true; if (H(i, d, 0xa16) < 0.5) siege(i, "army", {}); } continue; }
      if (e.st !== "abroad" || one) { if ((e.st === "gone" || e.st === "dead") && d - e.d > 40) delete b.c[k]; continue; } const q = Q(); if (!q || q.head(e.k) !== e.k) { e.k = host(i); if (e.k == null) e.st = "gone"; continue; }
      if (e.tries >= 2) { if (e.tries > 2 || H(i, d, 0xa17) < 0.3) { e.st = "gone"; wire(e.n[0] + " has bought a house in " + name(e.k) + " and says " + he(e) + "'s done with politics."); } continue; }
      if (d - e.d < 2 || clock() < e.at) { if (H(i, d, 0xa18) < 0.4) wire(e.n[0] + ", from " + name(e.k) + ": \"I did not resign. I was carried.\""); continue; }
      if (pl) { one = true; if (!rings(i, "ally")) answer(i, "ally", 0); } else if (H(i, d, 0xa19) < 0.22 && power(e.k) > power(i) * 0.6) { one = true; e.tries++; wire("Soldiers of " + name(e.k) + " are on the road to " + name(i) + "."); siege(i, "back:" + e.k, {}); }
    } save();
  }
  if (CBZ.onNewDay) CBZ.onNewDay(function () { safe(morning); });
  // YOU are out: the army, the street, somebody's soldiers. (Voted out, tried by a court: that is no reason to come back with lorries)
  const violent = function (how) { return /coup|army|rose|street|kites|crowd|storm|house/i.test(String(how || "")) && !/resign|court|vote|count|law/i.test(String(how || "")); };
  // shot at your own desk: they swore the next one in over a stretcher. You are not dead, and the ones who liked you hear of it
  if (CBZ.onOfficialDeath) CBZ.onOfficialDeath(function (r, sid) {
    if (sid !== "player" || !r) return; const f = F(), n = f ? Q().N : 1; for (let i = 0; i < n; i++) if (r.id === (i && f ? f.townId(i) : cid(i))) { CBZ.exile.put(i, "fled", { you: "player", n: [CBZ.cityPlayerName && CBZ.cityPlayerName() || "You", CBZ.player && CBZ.player.gender || "m"], by: S && S.i === i ? S.who : "opp", l: G.loyal(i) }); return; }
  });
  let bus = false; function wireUp() { const P = CBZ.presidency; if (bus || !P || !P.on) return; bus = true; P.on("ousted", function (p) { if (p && p.victim && p.victim.kind === "player" && violent(p.how)) CBZ.exile.put(0, "fled", { you: "player", n: [p.victim.name, CBZ.player && CBZ.player.gender || "m"], by: /army|coup/.test(p.how) ? "army" : "opp", l: G.loyal(0) }); }); }
  let acc = 0, slow = 0; CBZ.onUpdate(48.46, function (dt) {
    if (g.mode !== "city" || g.state && g.state !== "playing" || !CBZ.city) return; wireUp(); if (guest()) return; dt = dt || 0; for (let n = LATER.length - 1; n >= 0; n--) if ((LATER[n].t -= dt) <= 0) { const q = LATER.splice(n, 1)[0]; safe(q.f); } if ((acc += dt) >= 0.25) { const d = acc; acc = 0; if (S) safe(function () { step(d); }); } if ((slow += dt) < 0.8) return; const d = slow; slow = 0; safe(watch); safe(garden); if (LEFT.length) safe(function () { away(d); });
  });
  if (CBZ.net && CBZ.net.onEv) CBZ.net.onEv("exile", function (m) { const N = CBZ.net; if (m.to !== N.id || m.id !== N.hostId || m.op !== "call" || !Number.isInteger(m.i) || !/^(?:free|leave|ally|word|door)$/.test(m.k)) return; safe(function () { call(m.i, m.k); }); });
  CBZ.exile = { put: put, row: row, own: own, alive: alive, host: host, back: back, answer: answer, comes: comes, siege: siege, took: took, lost: lost, drop: drop, dead: dead, hand: hand, find: find, body: body, mine: mine, order: order, call: call, front: front, eye: eye, violent: violent, day: morning, rulerOf: rulerOf, state: function () { return { S: S ? { i: S.i, who: S.who, ph: S.ph, t: Math.round(S.t), jets: S.jets, rockets: S.rockets, tanks: S.tanks, f: S.f ? 1 : 0, live: S.live || "" } : null, body: B ? { i: B.i, n: B.p.name, x: Math.round(B.p.pos.x), z: Math.round(B.p.pos.z) } : null, left: LEFT.length }; } };
})();

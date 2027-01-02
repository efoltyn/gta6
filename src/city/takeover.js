/* THE CHAIR IS A PLACE.

   A country is ruled from a desk, in a room, in a house. When whoever ruled is dead, has fled, is held or has signed, and nobody
   who fights for him stands in that house any more, the country belongs to whoever sits down there.

     THE RULER     is one person and he is somewhere: before his door by day, at the desk in the evening, in his bed at night. When it
                   starts he does what the facts let him do: a general takes the gun out of the drawer, one with a car and a free way
                   to it drives off to his barracks, everybody else hides in the room furthest from the door
     YOUR PEOPLE   whoever follows you (gang, hired security, supporters) goes for his guards, and when those are down they spread
                   through the house, a room each. Whoever finds him calls you
     FOUND         alone, he puts his hands up and makes an offer: he signs, and walks away. Yes or no. No leaves him to you:
                   cuffs, or a bullet
     THE DESK      Sit down. Then you say what the country is now
     THE ARMY      decides within minutes: by how it was paid, how you are liked and how he was. An officer comes in and says so, or
                   asks for the pay, or they come for the house (frontier/rising.js)

   Works for the seventeen countries of Frontier (0 is Juniper with the White House) and for the White House of Gang City.

     CBZ.takeover
       can(cid)               why nobody can sit down there now ("" = he can)
       claim(cid, who)        he has it. who: "player" or "net:<id>"   -> { ok, why }
       regime(cid, form)      republic | crown | junta | order | commune | company: it is so from now on
       change(cid, form)      the ruler says it. In the hour he took the house nobody contradicts him; later there are soldiers, a council,
                              a Congress                                  -> { ok, line }
       formOf(cid), odds(cid, form)   what it is; how likely it goes well (0..1)
       coup(cid, {by, men})   somebody begins one: "player", "army", "kites", "bureau", "opp", "net:<id>"   -> { ok, line }
       held(i)                somebody has that house at this moment and has not sat down yet: nobody else is sworn in meanwhile
       words()                what stands on the desk before you, or null (frontier/seats.js asks)
       storm(i, men, o)       others have the gate: through the house after him, and to the desk (frontier/rising.js)
       sweep(i, men, him)     men go through the house room by room; step(dt) -> "found" | "clear" | ""
       state()                for tools
   Saved: cityWorld.takeover.c[i] { open: {day, why, old, by}, army: {at, ask, sum, come}, was }
   Cost: a look round four times a second; the walkers (twelve at most) eight times a second while there is a scene.
   LOAD: anywhere after city/homeward.js; everything of the frontier is looked up when it is needed                                */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.takeover) return;
  const g = CBZ.game, STEP = 0.12, hyp = Math.hypot;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[takeover]", e); return d; } };
  const F = function () { return CBZ.frontier || null; }, Q = function () { const f = F(); return f && f.realm || null; }, K = function () { return CBZ.cityFirstKit; }, E = function () { return CBZ.cityErrand; };
  const P = function () { return CBZ.player; }, me = function () { return CBZ.player && CBZ.player.pos; }, you = function () { return CBZ.city && CBZ.city.playerActor || CBZ.player; };
  const day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.cityHour ? CBZ.cityHour() : 12; }, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const ledger = function () { return CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const book = function (i) { const w = ledger(); if (!w) return null; const b = w.takeover || (w.takeover = { c: {} }); return b.c[i] || (b.c[i] = {}); };
  const rec = function (i) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(i > 0 && F() ? F().townId(i) : cid(i)) : null; };
  const wire = function (t) { if (CBZ.worldIsMine && !CBZ.worldIsMine()) return; /* (the host says it to everybody) */ if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };
  const money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  const say = function (p, t, s) { if (!p || p.dead || !t) return false; const f = F(); s = s || Math.max(2.4, 1.2 + t.length * 0.05); if (f && f.speak) return !!f.speak(p, t, s); return !!(CBZ.speech && CBZ.speech.say && safe(function () { return CBZ.speech.say(p, t, { secs: s, ear: 30, force: true }); })); };
  const gone = function (p) { return !p || p.dead || p._gone || p.collected || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0 && !p._dormant && !(CBZ.cityCops && CBZ.cityCops.indexOf(p) >= 0)); };
  const inHand = function (p) { return !!(p && (p.restraint || p._custody || p.hostage || CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p))); };
  const fit = function (p) { return !gone(p) && !(p.ko > 0) && !p.surrender && !inHand(p); };
  const near = function (a, b) { return hyp(a.x - b.x, a.z - b.z); };
  const wall = function (a, b, y) { return !!(CBZ.wallBetween && CBZ.wallBetween(a.x, a.z, b.x, b.z, (y || 0) + 1.4)); };
  const unseen = function (q) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: q.x, y: (q.y || 0) + 1, z: q.z }); };
  const armed = function () { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); };
  const FORM = { republic: "Republic", crown: "Crown", junta: "Junta", order: "One party", commune: "Commune", company: "Company" }, GOV = { order: "fascism", republic: "democracy", crown: "monarchy", junta: "dictatorship", commune: "communism" };

  // ------------------------------------------------------------------ which country
  function index(c) {
    if (typeof c === "number") return c; const q = Q(); if (q && q.index) { const n = q.index(c); if (n >= 0) return n; }
    const M = /^\d+$/.test(c || "") ? +c : -1; if (M >= 0) return M; return CBZ.presidency && (c === "republic" || rec0Id() === c) ? 0 : -1;
  }
  const rec0Id = function () { const r = CBZ.polity && CBZ.polity.list ? (CBZ.polity.list("country") || []).find(function (r) { return r && r.office && (r.id === "republic" || !F()); }) : null; return r ? r.id : "republic"; };
  const cid = function (i) { return i > 0 && Q() ? Q().id(i) : rec0Id(); };
  const name = function (i) { return Q() ? Q().short(i) : (rec(0) || {}).name || "The Republic"; };
  const yours = function (i) { if (i > 0) return !!(Q() && Q().yours(i)); const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; return !!(c && c.kind === "player"); };
  const over = function (i) { return i > 0 && Q() ? Q().row(i).over : null; };

  // ------------------------------------------------------------------ the house
  const HS = {};
  function house(i) {
    if (i > 0) {
      const f = F(), s = f && f.seats && f.seats[i], b = s && s.lot && s.built && s.lot.building; if (!b) return null; let h = HS[i]; if (h && h.b === b) { if (s.desk && h.desk !== s.desk) h.desk = s.desk; return h; }
      const x = b.ox != null ? b.ox : b.x, z = b.oz != null ? b.oz : b.z, rooms = CBZ.homeward && CBZ.homeward.roomsOf ? safe(function () { return CBZ.homeward.roomsOf(b); }, []) : [];
      // (its furniture is set out from fifty metres off; who comes for the house from further away goes for the middle of that room)
      const cr = s.desk ? null : rooms.find(function (r) { return r.type === "chairroom"; }); if (!s.desk && !cr) return null;
      h = HS[i] = { i: i, b: b, lot: s.lot, desk: s.desk || { x: cr.x, y: cr.y, z: cr.z, face: s.ry, seat: null }, x: x, z: z, w: b.w / 2, d: b.d / 2, top: (b.storeys || 1) * (b.FH || 3.6), size: s.built, ry: s.ry, rooms: rooms, door: K() ? K().doorway(s.lot) : null }; return h;
    }
    const O = CBZ.presidentOffice, S = CBZ.presidency && CBZ.presidency.site ? CBZ.presidency.site() : null, D = O && O.deskPoint ? safe(O.deskPoint) : null; if (!S || !D) return null; let h = HS[0]; if (h && h.site === S) return h;
    const L = S.security && S.security.footprints || []; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const f of L) { x0 = Math.min(x0, f.minX); x1 = Math.max(x1, f.maxX); z0 = Math.min(z0, f.minZ); z1 = Math.max(z1, f.maxZ); } if (!(x1 > x0)) { x0 = D.x - 24; x1 = D.x + 24; z0 = D.z - 24; z1 = D.z + 24; }
    return HS[0] = { i: 0, site: S, desk: { x: D.x, y: D.y, z: D.z, face: D.heading, seat: null }, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: (x1 - x0) / 2, d: (z1 - z0) / 2, top: 16, size: 3, rooms: [], door: null };
  }
  const inside = function (h, p, m) { m = m || 0; return Math.abs(p.x - h.x) < h.w + m && Math.abs(p.z - h.z) < h.d + m && (p.y || 0) < h.top + 2; };
  function ruler(i) {
    if (yours(i)) return null; if (i > 0) { const f = F(), t = f && f.towns && f.towns.find(function (t) { return t.id === i; }), m = t && t.mayor; return m && !m._stale ? m : null; }
    const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; return c && c.kind === "npc" ? c.ped : null;
  }
  const rulerName = function (i) { if (i > 0) { const f = F(); return f.mayors && f.mayors[i] || ["Somebody", "m"]; } const c = CBZ.presidency.current(); return [c && c.name || "The President", c && c.ped && c.ped.gender || "m"]; };
  // whoever fights for the one who rules, or ruled, and is at the house. At the White House the men on the walls do not hold the room
  function guards(i, h) {
    const L = []; h = h || house(i); if (!h) return L; const add = function (p, r) { if (fit(p) && p.pos && L.indexOf(p) < 0 && (r ? near(p.pos, h) < r : inside(h, p.pos, 3))) L.push(p); };
    if (i > 0) { const f = F(); if (f.rulerDead && f.rulerDead.guards && !yours(i)) for (const p of f.rulerDead.guards(i)) add(p, 34); if (f.taken) { if (f.taken.guards && f.taken.guards.i === i) for (const p of f.taken.guards.men) add(p, 34); if (f.taken.now && f.taken.now.i === i) for (const p of f.taken.now.men) add(p, 34); } return L; }
    const R = CBZ.protection, d = R && R.get ? R.get("off_" + cid(0)) : null; if (d && !yours(0)) for (const p of d.memberPedRefs || []) add(p); for (const p of CBZ.cityPeds || []) if (p && p._protUnit === "mansion") add(p); return L;
  }
  const squad = function (r) { return CBZ.followerSquad ? safe(function () { return CBZ.followerSquad(r || 60); }, []).filter(function (s) { return /crew|partner|guard/.test(s.role) && fit(s.ped) && s.ped.kind !== "dog"; }).map(function (s) { return s.ped; }) : []; };

  // ------------------------------------------------------------------ is the chair free
  const OPEN = "dead held fled gave";
  function openWhy(i) {
    if (yours(i)) return ""; const b = book(i), o = b && b.open; if (o && day() - o.day <= 1 && OPEN.indexOf(o.why) >= 0) return o.why;
    const m = ruler(i), f = F(); if (i > 0 && f.rulerDead) { const s = f.rulerDead.slain(i); if (s && s.next != null) return "dead"; } if (i === 0 && CBZ.presidency.current().kind === "vacant") return "dead"; if (m && m.dead) return "dead"; if (m && inHand(m)) return "held"; return "";
  }
  function opens(i, why, by) { const b = book(i); if (!b || b.open && b.open.why === why && day() - b.open.day < 1) return; b.open = { day: day(), why: why, old: rulerName(i).slice(), by: by || "" }; b.was = liked(i); save(); }
  const liked = function (i) { const r = CBZ.polity && CBZ.polity.get(cid(i)); return r && isFinite(r.approval) ? +r.approval : 50; };
  function can(c) {
    const i = index(c), h = i >= 0 ? house(i) : null; if (i < 0) return "That country doesn't exist."; if (yours(i)) return "You already run it."; if (!h) return "You can't get to that office."; const o = openWhy(i), n = rulerName(i)[0];
    if (!o) return n + " is still in charge."; const G = guards(i, h).length; if (G) return G === 1 ? "There's still one guard left." : "There are still guards in the house."; const m = ruler(i); if (m && fit(m) && o !== "gave" && inside(h, m.pos)) return n + " is still in the house."; return "";
  }
  /* Somebody has the house and has not sat down yet. As long as he is there nobody else is sworn in (frontier/ruler_dead.js) */
  function held(i) { const h = house(i); if (!h || !me() || !openWhy(i)) return false; return !P().dead && inside(h, me(), 26) && !guards(i, h).length; }

  /* ================================================================== HE HAS IT */
  function claim(c, who, o) {
    o = o || {}; const i = index(c); if (i < 0) return { ok: false, why: "That country doesn't exist." }; const no = o.force ? "" : can(i); if (no) return { ok: false, why: no };
    const GN = CBZ.generals, loy = GN ? safe(function () { return GN.loyal(i); }, 55) : null, sid0 = ((i > 0 ? rec(i) : rec(0)) || { office: null }).office, was0 = sid0 && sid0.holder || null, b = book(i), old = b.open || { why: o.why || (o.force && !(ruler(i) || {}).dead ? "fled" : "dead"), old: o.old ? [o.old, "m"] : rulerName(i).slice() }, was = b.was == null ? liked(i) : b.was, f = F(), q = Q(); who = who || "player"; const mine = who === "player";
    const him0 = ruler(i), f0 = i > 0 ? f && f.state && f.state.form(i) : (rec(0) || {}).govType; if (i > 0) {
      const w = over(i); if (w != null) { q.free(i, "rose"); } const r = q.row(i); if (r.slain) r.slain.next = null; const sheet = /^net:/.test(who) ? who.slice(4) : "";
      // (he is nobody's clerk from now on: he does not offer to keep your books)
      const T = f.towns.find(function (t) { return t.id === i; }), m = him0 && him0.name === old.old[0] ? him0 : null; if (m && T) { T.mayor = null; m._exRuler = i; m._part = false; }
      if (mine) { if (f.chair && f.chair.win) f.chair.win(i); if (!yours(i) && m && T) T.mayor = m; if (!yours(i)) return { ok: false, why: "You can't take this one over." }; const n = CBZ.cityPlayerName ? safe(CBZ.cityPlayerName, "") : ""; r.gov = [n || "You", CBZ.player.gender || "m"]; if (f.mayors) f.mayors[i] = r.gov; }
      else { r.gov = [o.name || sheet || "A stranger", o.gender || "m"]; if (f.mayors) f.mayors[i] = r.gov; const R = rec(i); if (R && R.office) { if (yours(i) && f.chair) f.chair.lose(i, "coup"); R.office.holder = who; R.vacuum = null; } }
    } else {
      const r = rec(0), R = CBZ.presidency; if (!r || !r.office) return { ok: false, why: "You can't be sworn in today." };
      if (r.govType === "monarchy" && CBZ.regimes && CBZ.regimes.transition) safe(function () { CBZ.regimes.transition(r, "dictatorship", day(), 0); });
      if (r.office.holder && !yours(0)) { const cur = R.current(); r.office.holder = null; r.office.deputy = null; r.vacuum = day(); if (cur && cur.ped && !cur.ped.dead) cur.ped._exRuler = 0; }
      if (mine) { const p = CBZ.presidencyBegin && CBZ.presidencyBegin({ stay: !house(0) || near(me(), house(0)) > 70 }); if (!p || !p.ok) return { ok: false, why: "You can't be sworn in today." }; } else { r.office.holder = who; r.vacuum = null; }
      if (CBZ.presidentOath && CBZ.presidentOath.stop) safe(function () { CBZ.presidentOath.stop(); });
    }
    const n = old.old[0], done = { dead: n + " is dead", held: n + " has been arrested", fled: n + " has fled", gave: n + " has resigned" }[old.why] || n + " is gone";
    b.open = null; b.took = { day: day(), who: who, why: old.why, old: old.old, was: was }; const R = CBZ.polity && CBZ.polity.get(cid(i)); if (R) R.approval = Math.max(8, Math.min(92, was < 42 ? 52 + (42 - was) * 0.4 : 50 - (was - 42) * 0.55));
    const whoName = mine ? (CBZ.cityPlayerName ? safe(CBZ.cityPlayerName, "") : "") || "A stranger" : o.name || (/^net:/.test(who) ? who.slice(4) : "") || "A stranger"; wire(done + ". " + whoName + " has taken power in " + name(i) + ".");
    if (q) { for (let k = 0; k < q.N; k++) if (k !== i && q.head(k) === k) q.sour(k, i, old.why === "gave" ? -3 : -9); if (f.arms && f.arms.heard) f.arms.heard("coup", i, "Did you hear? They stormed the house and took over. Somebody new's in charge now.", 9); if (q.flags) q.flags(); }
    b.loyal = loy; if (CBZ.exile && was0 !== who) { const pl = was0 === "player" || /^net:/.test(was0 || ""); safe(function () { return CBZ.exile.put(i, pl && old.why !== "dead" ? "fled" : old.why, { n: old.old, sid: pl ? null : was0, you: pl ? was0 : null, by: who, f: f0 || null, l: loy }); }); }
    if (mine || CBZ.netNation && CBZ.netNation.isNet(who)) army(i, old, was, who); save(); return { ok: true, i: i };
  }

  // ------------------------------------------------------------------ what the country is now
  function regime(c, form) {
    const i = index(c); if (i < 0 || !FORM[form]) return { ok: false, why: "That's not an option." };
    if (i > 0) { const S = F().state, r = Q().row(i); if (S.form(i) === form) { save(); return { ok: true, line: "Nothing changes." }; } const w = S.FORMS[form].name(name(i)), g2 = r.gov && r.gov[1]; S.seize(i, form, form === "crown" ? name(i) + " has " + (g2 === "f" ? "a Queen" : "a King") + ". " + name(i) + " is now a monarchy." : form === "junta" ? "Martial law declared in " + name(i) + ". Elections are suspended." : form === "order" ? name(i) + " bans all political parties but one." : "The new government of " + name(i) + " says it's now " + w + "."); book(i).form = day(); save(); return { ok: true, line: w + "." }; }
    const r = rec(0); if (!r) return { ok: false, why: "Not today." }; if (form === "company") return { ok: false, why: "Nobody has enough money to buy Juniper." };
    if (r.govType === GOV[form]) return { ok: true, line: "Nothing changes." };
    if (form === "crown") { if (CBZ.crown && CBZ.crown.selfCrown) safe(function () { CBZ.crown.selfCrown(r, day()); }); } else if (CBZ.regimes) safe(function () { CBZ.regimes.transition(r, GOV[form], day(), form === "republic" ? 6 : -6); });
    if (Q() && Q().flags) Q().flags(); save(); return { ok: r.govType === GOV[form], line: FORM[form] + "." };
  }

  const formOf = function (c) { const i = index(c); if (i > 0) return F().state.form(i); const t = (rec(0) || {}).govType; for (const k in GOV) if (GOV[k] === t) return k; return t === "junta" ? "junta" : "republic"; };
  function odds(c, form) {
    const i = index(c); if (LIVE.fresh === i || form === "republic") return 1; if (i > 0) { const S = F().state, W = S.FORMS[form]; return Q().row(i).over != null ? 1 : W && W.vote ? 0.5 : S.decree(i) && form !== "crown" ? 1 : S.odds(i); }
    const r = rec(0) || {}, L = CBZ.presidentStaff && CBZ.presidentStaff.loyalty ? safe(function () { return +CBZ.presidentStaff.loyalty("general"); }, 50) : 50, a = isFinite(r.approval) ? +r.approval : 50; return Math.max(0.05, Math.min(0.95, 0.04 + a / 170 + (form === "commune" ? 0.2 : L / 170) + (formOf(c) === "republic" ? 0 : 0.2)));
  }
  function change(c, form) {
    const i = index(c); if (i < 0 || !FORM[form]) return { ok: false, line: "That's not an option." }; if (formOf(c) === form) return { ok: false, line: "It already is." };
    if (LIVE.fresh === i) { LIVE.fresh = null; const r = regime(c, form); return { ok: r.ok, line: r.line || r.why }; } if (i > 0) return F().state.change(i, form); if (form === "company") return { ok: false, line: "Nobody has enough money to buy Juniper." };
    const r = rec(0), ok = H(day(), form.length, 0x6e1) < odds(c, form); if (ok) { const q = regime(c, form); return { ok: q.ok, line: form === "republic" ? "It's done. People are celebrating in the streets." : form === "crown" ? "It's done, Your Majesty." : form === "commune" ? "It's done. Congress just voted to dissolve itself." : "The General's with us. Congress is shut down." }; }
    if (r) r.approval = Math.max(0, (isFinite(r.approval) ? +r.approval : 50) - 18); const C = safe(function () { return CBZ.presidency.politicsStore().congress; }, null); if (C) C.impeach = Math.min(100, (C.impeach || 0) + 35); if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: "The President tried to seize total power. The army refused, and Congress is holding an emergency session." }); }); save();
    return { ok: false, line: form === "commune" ? "Congress voted no, and now they're furious." : "The General refused, and now everybody knows you tried it." };
  }

  /* ================================================================== THE ARMY DECIDES */
  function troops(i) { const m = CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(cid(i)); }) : null; return { n: m ? Math.max(0, m.soldiers || 0) : 30, paid: m && m.readiness != null ? m.readiness : 0.5 }; }
  /* From 0 to 100. Your name there, his, how it ended, and what stands round you. A badly paid army has no reason to die for him,
     and none to stand by you either */
  function mind(i, old, was) {
    const GN = CBZ.generals, X_ = CBZ.exile && CBZ.exile.row(i); if (GN && GN.ours(i)) return 92; if (X_ && X_.st === "barracks") return 20;                // (he gave his word; or the one who sat there is standing beside him)
    const f = F(), you_ = i > 0 && f && f.chair ? safe(function () { return f.chair.regard(i); }, 0) : 0, T = troops(i); let v = 46 + you_ * 0.34 - (was - 50) * 0.55 + (0.5 - T.paid) * 16 + Math.min(14, squad(70).length * 2.5);
    v += ({ gave: 16, fled: 4, held: 0, dead: -9 }[old.why] || 0) + (GN ? GN.sway(i, book(i).loyal) : 0); return Math.max(0, Math.min(100, v + (H(i, day(), 0x7a1) - 0.5) * 14));
  }
  function army(i, old, was, who) {
    if (who && who !== "player") { if (CBZ.exile && mind(i, old, was) < 40) setTimeout(function () { safe(function () { CBZ.exile.comes(i); }); }, 90000); return; }      // (somebody else in this world: his general rings him, city/exile.js)
    const b = book(i), v = mind(i, old, was), T = troops(i), sum = Math.round(Math.max(20, T.n) * 90 / 500) * 500; b.army = { v: Math.round(v), t: 0, at: v >= 40 ? 14 : 70 + H(i, day(), 0x7a2) * 120, how: v >= 62 ? "yours" : v >= 40 ? "pay" : "come", sum: Math.min(sum, i ? 24000 : 180000) }; LIVE.army = i;
  }
  const officer = function (i, h) {
    const w = h.door, f = F(); if (!w || !f || !f.soldier) return null; const L = [{ x: w.out.x + (w.out.x - w.door.x) * 5, z: w.out.z + (w.out.z - w.door.z) * 5 }, { x: w.out.x + w.nz * 14, z: w.out.z - w.nx * 14 }, { x: w.out.x - w.nz * 14, z: w.out.z + w.nx * 14 }];
    for (const q of L) { q.y = f.height ? Math.max(0, f.height(q.x, q.z)) : 0; if (near(q, me()) < 6 || !unseen(q)) continue; const GN = CBZ.generals, p = GN && !GN.lame(i) ? GN.mint(i, q, { src: "realm" }) : f.soldier(i, q, { job: "Captain", name: null }); if (p) { if (p._general == null) p.job = "Captain"; else { p.nameKnown = true; GN.row(i).met = 1; } return p; } } return null;
  };
  function armyStep(i, dt) {
    const b = book(i), A = b && b.army, h = house(i); if (!A || !yours(i)) { if (b) b.army = null; LIVE.army = -1; LIVE.cap = null; return; } A.t += dt; if (A.t < A.at || P().dead) return; const f = F(), C = LIVE.cap;
    if (A.how === "come") { b.army = null; LIVE.army = -1; LIVE.cap = null; save(); if (CBZ.exile) safe(function () { CBZ.exile.comes(i); }); else if (i > 0 && f.rising && f.rising.rise) { wire("Army trucks have left the base in " + name(i) + "."); safe(function () { f.rising.rise(i, "army"); }); } else if (i === 0) safe(function () { comeForPresident(); }); return; }
    if (i === 0 || !h || near(me(), h) > 60 && A.t > A.at + 40) { byPhone(i, A); return; }
    if (!C) { const near_ = near(me(), h) < 60, p = near_ ? officer(i, h) : null; if (p) { LIVE.cap = { p: p, r: null, ph: "in" }; return; } if (A.t >= A.at + 40) byPhone(i, A); return; }
    if (gone(C.p) || C.p.rage) { b.army = null; LIVE.army = -1; LIVE.cap = null; if (gone(C.p)) army(i, { why: "dead", old: ["", "m"] }, 80); return; }
    if (C.ph === "in") { if (!C.r) C.r = trip(C.p, h, function () { const p = me(); return { x: p.x, y: p.y || 0, z: p.z }; }, 1.7); const s = C.r.tick(dt); if (near(C.p.pos, me()) < 3 && !wall(C.p.pos, me(), C.p.pos.y) || s) { C.ph = "said"; E().stand(C.p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(C.p, me().x, me().z, 1); tell(i, A, C.p); } return; }
    if (C.ph === "said" && (C.t = (C.t || 0) + dt) > 26) { E().free(C.p); if (CBZ.cityPostStand && h.door) CBZ.cityPostStand(C.p, { x: h.door.out.x + 2, z: h.door.out.z, face: h.ry, kind: "watch", relaxed: true, minStars: 9, leash: 60, radius: 0.5, tag: "ruler" }); if (A.how === "pay" && !A.paid) refuse(i); b.army = null; LIVE.army = -1; LIVE.cap = null; save(); }
  }
  function refuse(i) { const A = book(i).army; if (!A) return; A.how = "come"; A.t = 0; A.at = 60 + H(i, day(), 0x7a3) * 90; LIVE.army = i; if (LIVE.cap) { const p = LIVE.cap.p; LIVE.cap = null; if (!gone(p)) { E().free(p); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "army" }); }); } } }
  function tell(i, A, p) {
    const speak = function (t) { say(p, t, 6); };
    if (A.how === "yours") { speak("The army's with you. My soldiers will guard the house starting tonight."); const m = CBZ.polwar && CBZ.polwar.militaryOf ? CBZ.polwar.militaryOf(cid(i)) : null; if (m) m.readiness = Math.min(1, (m.readiness == null ? 0.5 : m.readiness) + 0.05); save(); return; }
    const pay = function () { const q = Q(), cash = q.money(i); if (cash >= A.sum) q.pay(i, A.sum); else if (CBZ.city && CBZ.city.spend && (g.cash || 0) >= A.sum - cash && CBZ.city.spend(A.sum - cash)) q.pay(i, cash); else { say(p, "You don't have the money? Then I can't help you.", 4); refuse(i); return; } A.paid = 1; if (CBZ.generals) CBZ.generals.paid(i, A.sum); else q.worn(i, "base", -0.1); say(p, "Thank you. You've got the army behind you.", 4); if (LIVE.cap) LIVE.cap.t = 22; save(); };
    const line = "My soldiers haven't been paid in months. Give me " + money(A.sum) + " to pay them and we'll back you."; speak(line);
    CBZ.interactions.then(p, [{ id: "army-yes", label: "Accept", fn: pay }, { id: "army-no", label: "Reject", fn: function () { say(p, "Okay. I'll tell them you said no. They won't take it well.", 3); refuse(i); } }], { name: p.name, reach: 6, secs: 24, armed: true });
  }
  // the same two sentences when he is not in the room: the general rings, and what is said yes to is paid out of the treasury
  function byPhone(i, A) {
    const b = book(i), GN = CBZ.generals, O = CBZ.patrons; b.army = null; LIVE.army = -1; LIVE.cap = null; save(); if (!GN || !O || !O.offer) return; const P_ = GN.party(i); GN.row(i).met = 1;
    if (A.how === "yours") { if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: P_.name, text: GN.ours(i) ? "I kept my word. The army's with you now." : "The army's with you. My soldiers will guard the house starting tonight.", priority: 2 }); const m = CBZ.polwar && CBZ.polwar.militaryOf ? CBZ.polwar.militaryOf(cid(i)) : null; if (m) m.readiness = Math.min(1, (m.readiness == null ? 0.5 : m.readiness) + 0.05); return; }
    const no = function () { b.army = { v: A.v, t: 0, at: 45, how: "come", sum: 0 }; LIVE.army = i; save(); };
    O.offer(P_, "Look, my soldiers haven't been paid in months, and they don't know you. If you can come up with " + money(A.sum) + " to pay them, they'll back you.", [{ k: "money", by: "a", n: A.sum, x: "treasury" }], { key: "army:" + i + ":" + day(), id: "gen:" + i, role: "Army of " + name(i), voice: "We need to talk about whether the army's going to back you. Call me.", thanks: "Thank you. You've got the army behind you.", bye: "Okay. I'll tell them you said no. They won't take it well.", yes: function () { GN.paid(i, A.sum); }, no: no, miss: no, cannot: no });
  }
  // Juniper's own soldiers against the man who sat down there: the lorries at the gate (city/presjunta.js)
  function comeForPresident() { const J = CBZ.presJunta, c = CBZ.presidency.cabinet ? CBZ.presidency.cabinet() : null; if (J && J.start && c && c.general && !c.general.dead) J.start({ general: { name: c.general.name, sid: c.general.sid } }); }

  /* ================================================================== SOMEBODY WALKS THROUGH THAT HOUSE
     from wherever he is: to the door, in at it, room by room and up its stair (city/homeward.js houseWay). tick(dt) -> true: there,
     null: there is no way, false: he is walking */
  function trip(p, h, to, speed) {
    const T = { p: p, h: h, speed: speed || 1.6, r: null, t: 0, leg: 0 }, at = typeof to === "function" ? to : function () { return to; };
    // (a car at the kerb or a cart before the steps: past it on one side, and if that is shut on the other)
    function toDoor(dt, o) {
      const d = near(p.pos, o); if (T.nd == null || d < T.nd - 0.3) { T.nd = d; T.ns = 0; } else T.ns += dt;
      if (T.ns > 1.4 && !T.by) { const n = T.k = (T.k || 0) + 1, u = d || 1, ux = (o.x - p.pos.x) / u, uz = (o.z - p.pos.z) / u, s = (n & 1 ? 1 : -1) * (n < 3 ? 3 : 4.5), x = p.pos.x - uz * s, z = p.pos.z + ux * s; T.by = [{ x: x, z: z }, { x: x + ux * Math.min(5.5, u), z: z + uz * Math.min(5.5, u) }]; T.bt = 0; }
      if (T.by) { const b = T.by[0]; T.bt += dt; if (near(p.pos, b) < 0.9 || T.bt > 4) { T.by.shift(); T.bt = 0; if (!T.by.length) { T.by = null; T.nd = null; T.ns = 0; } } else { E().go(p, b.x, b.z, T.speed > 2.4); return; } }
      E().go(p, o.x, o.z, T.speed > 2.4);
    }
    T.tick = function (dt) {
      if (gone(p)) return null; T.t += dt; const q = at(), w = h.door, HW = CBZ.homeward, goalIn = inside(h, q, 0.2); let out = !inside(h, p.pos, 0.2);
      // (in the doorway he is neither in nor out: he goes on the way he was going till he is well through)
      if (w) { const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz, l = Math.abs((p.pos.x - w.door.x) * w.nz - (p.pos.z - w.door.z) * w.nx); if (n < 0) out = true;                       // (the porch is not the house)
        if (l < 1.6 && Math.abs(n) < 1.7) { if (goalIn && T.way === 1 && n < 1.1) out = true; else if (!goalIn && T.way === 2 && n > -0.9) out = false; } T.way = goalIn && out ? 1 : !goalIn && !out ? 2 : 0; }
      if (out && goalIn) { if (!w) { E().go(p, q.x, q.z, T.speed > 2.4); return near(p.pos, q) < 1; } T.r = null; const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz, l = Math.abs((p.pos.x - w.door.x) * w.nz - (p.pos.z - w.door.z) * w.nx); if (n > -0.4 || l < 0.9 && n > -3.2) T.at = 1; else if (l > 2.6 || n < -4.5) T.at = 0; if (!T.at) toDoor(dt, w.out); else E().through(p, w.inside, Math.min(2.6, T.speed), w); return T.t > 60 ? null : false; }
      if (out) { E().go(p, q.x, q.z, T.speed > 2.4); return near(p.pos, q) < 1.2 ? true : T.t > 90 ? null : false; }
      const end = goalIn ? q : w ? { x: w.inside.x, y: p.pos.y || 0, z: w.inside.z } : q; if (w && !goalIn) { const s = near(p.pos, w.inside); if (s < 1.2 || (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz < 1.1) { E().through(p, w.out, Math.min(2.6, T.speed), w); return false; } end.y = floorOf(h, 0); }
      if (!h.b || !HW) { E().go(p, end.x, end.z, T.speed > 2.4); return near(p.pos, end) < 1 ? true : T.t > 40 ? null : false; }
      if (!T.r || typeof to === "function" && near(T.to, end) > 2.2) { T.to = { x: end.x, y: end.y, z: end.z }; const L = safe(function () { return HW.houseWay(h.b, { x: p.pos.x, y: p.pos.y || 0, z: p.pos.z }, end); }); if (!L) return null; T.r = { p: p, pts: L, i: 0, leg: 0, speed: T.speed }; }
      T.acc = (T.acc || 0) + dt; let s = false; while (T.acc >= STEP && s === false) { T.acc -= STEP; s = HW.walk(T.r, 0.7); } if (s === null && T.again !== 1) { T.again = 1; T.r = null; return false; } return s;
    };
    return T;
  }
  const floorOf = function (h, k) { const r = h.rooms.find(function (r) { return r.k === k; }); return r ? r.y : h.desk.y || 0; };

  /* THEY GO THROUGH THE HOUSE, a room each, the one nearest to him first, till somebody stands before him or every room has been seen */
  function sweep(i, men, him) {
    const h = house(i); if (!h) return null; const R = h.rooms.filter(function (r) { return !/wc|store|bath|closet/.test(r.type); }), S = { h: h, men: [], left: R.slice(), him: him, found: null, t: 0 };
    S.add = function (p) { if (S.men.some(function (m) { return m.p === p; })) return; S.men.push({ p: p, T: null, t: 0 }); p._houseRun = true; };
    for (const p of men) S.add(p);
    S.step = function (dt) {
      S.t += dt; for (const m of S.men) {
        const p = m.p; if (!fit(p) || p.rage || p._sicOn) { m.T = null; continue; } if (him && !gone(him) && !S.found && near(p.pos, him.pos) < 5.5 && Math.abs((p.pos.y || 0) - (him.pos.y || 0)) < 1.5 && !wall(p.pos, him.pos, p.pos.y)) { S.found = p; E().stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, him.pos.x, him.pos.z, 1); return "found"; }
        if (S.found && m.p === S.found) continue;
        if (!m.T && S.left.length) { let b = 0, bd = 1e9; for (let k = 0; k < S.left.length; k++) { const r = S.left[k], d = hyp(r.x - p.pos.x, r.z - p.pos.z) + Math.abs(r.y - (p.pos.y || 0)) * 3; if (d < bd) { bd = d; b = k; } } m.r = S.left.splice(b, 1)[0]; m.T = trip(p, h, { x: m.r.x, y: m.r.y, z: m.r.z }, 2.3); m.t = 0; if (H(m.r.x, m.r.z, 0x7b1) < 0.5) say(p, ["Check that room!", "Upstairs, go!", "Check every room!"][Math.floor(H(m.r.z, m.r.x, 0x7b2) * 3)], 1.8); }
        else if (m.T) { m.t += dt; const s = m.T.tick(dt); if (s || s === null || m.t > 24) { m.T = null; E().stand(p); if (!S.left.length) m.done = 1; } }
      }
      return !S.left.length && S.men.every(function (m) { return !m.T; }) ? "clear" : "";
    };
    S.end = function (keep) { S.men = S.men.filter(function (m) { if (m.p === keep) return true; free(m.p); return false; }); };
    return S;
  }

  /* ================================================================== THE SCENE: the house you are near */
  const LIVE = { X: null, army: -1, cap: null };
  const evening = function () { const h = hour(); return h >= 23 || h < 6.5 ? "bed" : h >= 20.5 || h < 7.5 ? "desk" : ""; };
  function bedOf(h) { if (!CBZ.propNearestBed) return null; const m = h.rooms.find(function (r) { return r.type === "bed" && r.r.master; }) || h.rooms.find(function (r) { return r.type === "bed"; }); return m ? CBZ.propNearestBed(m.x, m.z, 6, m.y) : null; }
  /* AT NIGHT HE IS IN HIS HOUSE, at the desk till eleven, then in his bed (a small house has none: he sleeps on, at the desk). Set
     down there while nobody sees it, like every other move of his (frontier/taken.js rulerHome) */
  function atHome(X, h, m) {
    const w = evening(); if (!w || X.i === 0 || X.alarm || yours(X.i) || over(X.i) != null && !m || !m || m.dead || inHand(m) || m.rage || F().taken.now && F().taken.now.i === X.i) { if (m && m._night) { up(m); } return; }
    const bed = w === "bed" ? bedOf(h) : null, q = bed || h.desk, y = bed ? floorOf(h, 1) : h.desk.y; if (m._night === (bed ? "bed" : "desk")) return;
    const p = F().rulerHome(X.i, { x: q.x + (bed ? Math.cos(bed.face || 0) * 1.1 : 0), y: y, z: q.z + (bed ? -Math.sin(bed.face || 0) * 1.1 : 0) }, 0.4); if (!p) return; m._part = true; m._chair = 0; m._night = bed ? "bed" : "desk"; if (m.pos.y !== y && CBZ.cityFloorPed) safe(function () { CBZ.cityFloorPed(m, y); });
    m.controlled = false; m._navOk = false; m.moveOrder = null; if (bed) safe(function () { CBZ.propSleep(m, bed, { instant: true }); }); else if (h.desk.seat) safe(function () { CBZ.propSit(m, h.desk.seat, { instant: true }); });
  }
  function up(m) { m._night = null; if (m._propLie || m._propSeat || m._propBed) safe(function () { CBZ.propStand(m); }); }

  function begins(X, why) {
    if (X.alarm) return; X.alarm = 1; X.t = 0; X.why = why; const m = ruler(X.i), h = X.h; if (!m || !fit(m)) return; const wasNight = m._night; up(m); m._part = true; m._chair = 0; m._takeover = true; if (m.controlled) E().free(m);
    if (inside(h, m.pos) && near(m.pos, me()) < 26) say(m, wasNight === "bed" ? "Who's there? Guards!" : "Guards! Get in here!", 2.6); X.plan = plan(X, m);
  }
  // what he does now follows from what there is: his office, his men, his car, who stands in his way
  function plan(X, m) {
    const i = X.i, h = X.h, G = guards(i, h).length; if (i === 0) return "hide"; const form = F().state ? F().state.form(i) : "republic"; if (form === "junta" && over(i) == null) return "stand";
    const c = X.car; if (c && !c.dead && !c.player && !c.stolen) { const mine = near(c.pos, m.pos), his = near(c.pos, me()); if (mine < his + 6 && (!inside(h, m.pos) || !inside(h, me(), 4)) && G > 0) return "car"; } return "hide";
  }
  const hideAt = function (X, m) {
    const h = X.h, w = h.door, from = w ? w.inside : { x: h.x, z: h.z }; let b = null, bd = -1; for (const r of h.rooms) { if (/hall|landing|chairroom|waiting/.test(r.type) || r.w < 1.4 || r.d < 1.2) continue; const d = hyp(r.x - from.x, r.z - from.z) + r.k * 14 + (/bath|store|wc|wardrobe/.test(r.type) ? 4 : 0) + H(r.x, day(), 0x7b3) * 5; if (d > bd) { bd = d; b = r; } }
    if (!b) return { x: h.desk.x, y: h.desk.y, z: h.desk.z }; let q = { x: b.x, y: b.y, z: b.z }, qd = -1; const R = b.r; for (const s of [0.12, 0.88]) for (const t of [0.12, 0.88]) { const c = b.at(R.d0 + (R.d1 - R.d0) * s, R.t0 + (R.t1 - R.t0) * t), dd = Math.min.apply(null, (R.doors || []).map(function (o) { const a = b.at(o.wall === "front" ? R.d0 : o.wall === "back" ? R.d1 : o.a, o.wall === "lo" ? R.t0 : o.wall === "hi" ? R.t1 : o.a); return hyp(a.x - c.x, a.z - c.z); }).concat(9)); if (dd > qd) { qd = dd; q = { x: c.x, y: b.y, z: c.z }; } } return q;
  };
  function gunFor(m) { if (m.armed && m.weapon) return; m.armed = true; m.weapon = "Pistol"; m.ammo = 24; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(m); }); }
  function him(X, m, dt) {
    const h = X.h, p = me(); if (gone(m)) return; if (inHand(m)) { if (!X.said) { X.said = 1; opens(X.i, "held", "player"); } return; } if (m.ko > 0) return;
    if (m.surrender || X.up) { if (X.up) { hands(m, true); m.surrenderT = Math.max(m.surrenderT || 0, 1.5); m.surrender = true; m.state = "surrender"; m.rage = null; X.up += dt; const seen = near(p, m.pos) < 16 || X.S && X.S.found && !gone(X.S.found) && near(X.S.found.pos, m.pos) < 10; X.lone = seen ? 0 : (X.lone || 0) + dt; if (X.lone > 25) { X.up = 0; X.asked = 0; X.lone = 0; hands(m, false); m.surrender = false; m.surrenderT = 0; m.state = "walk"; X.T = null; X.plan = "hide"; X.hide = null; } else if (!X.asked && near(p, m.pos) < 6 && !P().dead) offer(X, m); else if (X.asked === 1 && (X.askT += dt) > 36) X.asked = 0; } return; }        // (nobody answered him: he says it again)
    if (X.leaves) { if (X.T) { const s = X.T.tick(dt); if (s || s === null) { X.T = null; m._takeover = false; m._part = false; E().free(m); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(m, { tag: "ruler" }); }); } } return; }
    // found: somebody with a gun stands before him, and nobody else does
    const F_ = found(X, m); if (F_ && X.raid) { caught(X, m, F_.by); return; } if (F_ && (X.plan !== "stand" || m.hp != null && m.hp < 45 || F_.n > 2)) { give(X, m, F_.by); return; }
    if (X.plan === "stand") { gunFor(m); if (m.rage && !m.rage.dead) return; const s = near(p, m.pos) < 22 && Math.abs((p.y || 0) - (m.pos.y || 0)) < 1.6 && !P().dead && !wall(m.pos, p, m.pos.y); if (s) { E().free(m); if (!X.cry) { X.cry = 1; say(m, "Get out of my house!", 2.2); } m.rage = you(); m.state = "fight"; return; } if (near(m.pos, h.desk) > 1.6) { if (!X.T) X.T = trip(m, h, { x: h.desk.x, y: h.desk.y, z: h.desk.z }, 2.6); if (X.T.tick(dt) === null) X.T = null; } else { X.T = null; E().stand(m); if (h.door && CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(m, h.door.inside.x, h.door.inside.z, 1); } return; }
    if (X.plan === "car") { drive(X, m, dt); return; }
    if (!X.hide) X.hide = hideAt(X, m); if (near(m.pos, X.hide) > 0.9 || Math.abs((m.pos.y || 0) - X.hide.y) > 1) { if (!X.T) X.T = trip(m, h, X.hide, 2.7); if (X.T.tick(dt) === null) { X.T = null; X.hide = { x: m.pos.x, y: m.pos.y || 0, z: m.pos.z }; } } else { X.T = null; E().stand(m); if (m.char) m.char.pose = "coverHead"; }
  }
  const hands = function (m, on) { m.poseHandsUp = on; if (m.char) { m.char.handsUp = on; m.char.surrender = on; if (m.char.pose === "coverHead") m.char.pose = null; } };
  function found(X, m) {
    if (guards(X.i, X.h).some(function (p) { return near(p.pos, m.pos) < 9; })) return null; let by = null, n = 0; const sees = function (q, r) { return near(q, m.pos) < r && Math.abs((q.y || 0) - (m.pos.y || 0)) < 1.6 && !wall(q, m.pos, m.pos.y); };
    if (!P().dead && sees(me(), 4.6) && (armed() || X.alarm)) { by = "you"; n++; } if (X.S) for (const q of X.S.men) if (fit(q.p) && sees(q.p.pos, 6)) { by = by || q.p; n++; } return by ? { by: by, n: n } : null;
  }
  function give(X, m, by) {
    X.up = 0.01; X.T = null; X.asked = 0; m.rage = null; if (m._propLie || m._propSeat) safe(function () { CBZ.propStand(m); }); E().stand(m); if (m.armed) { m.armed = false; m.weapon = null; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(m); }); } hands(m, true); m.surrender = true; m.surrenderT = 3; m.state = "surrender"; if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(m, me().x, me().z, 1);
    if (by && by !== "you") { say(by, "In here! I've got " + (m.gender === "f" ? "her" : "him") + "!", 3); X.S.found = by; } else say(m, "Don't shoot! Please! I don't have a gun!", 2.4);
  }
  function offer(X, m) {
    X.asked = 1; X.askT = 0; const i = X.i, sig = i ? "Okay, okay! I'll sign the country over to you. Just let me walk out of here." : "Okay, okay! I'll resign right now, in writing. Just let me walk out of here."; say(m, sig, 5.5);
    CBZ.interactions.then(m, [{ id: "ruler-yes", label: "Accept", fn: function () { opens(i, "gave", "player"); X.up = 0; X.leaves = 1; hands(m, false); m.surrender = false; m.surrenderT = 0; m.state = "walk"; m.rage = null; say(m, "There. It's signed. It's all yours.", 3.4); X.T = X.h.door ? trip(m, X.h, { x: X.h.door.out.x - X.h.door.nx * 9, y: 0, z: X.h.door.out.z - X.h.door.nz * 9 }, 1.8) : null; wire(rulerName(i)[0] + " has resigned as leader of " + name(i) + "."); if (i === 0 && CBZ.presidency.oust) safe(function () { CBZ.presidency.oust({ how: "resigned", why: "men with guns in the house" }); }); } },
      { id: "ruler-no", label: "Reject", bad: true, fn: function () { X.asked = 2; say(m, "Then what do you want? Just tell me!", 2.6); opens(i, "held", "player"); } }], { name: m.name, reach: 7, secs: 30, armed: true });
  }
  // his car stands at the kerb, and he knows where his barracks are
  function drive(X, m, dt) {
    const c = X.car, V = F() && F().convoy; if (!c || c.dead || c.player || c.stolen) { X.plan = "hide"; X.T = null; return; } const seat = m._cbzSeat || m.inCar === c || c.npcDriver === m;
    if (seat) { if (!X.off) { X.off = 1; const b = F().bases && F().bases[X.i], to = b && b.gate ? b.gate : { x: X.h.x + 900, z: X.h.z }; c.npcDriver = m; if (V) V.go(c, to, 27); say(m, "Drive! Drive!", 2); } if (near(c.pos, X.h) > 330 || near(c.pos, me()) > 260) { opens(X.i, "fled"); X.fled = 1; wire(rulerName(X.i)[0] + " has left " + name(X.i) + " by car. It isn't clear where they're headed."); m._takeover = false; if (unseen(c.pos)) { if (V) { V.goneMan(m); V.goneCar(c); } } } return; }
    if (near(m.pos, c.pos) > 3.2) { if (inside(X.h, m.pos, 0.2)) { if (!X.T) X.T = trip(m, X.h, { x: c.pos.x, y: 0, z: c.pos.z }, 2.8); if (X.T.tick(dt) === null) { X.plan = "hide"; X.T = null; } } else { X.T = null; E().go(m, c.pos.x, c.pos.z, true); } return; }
    if (!m._cbzArc && !(X.hop > 0)) { X.hop = 3; m.state = "walk"; m.path = null; if (V) { V.aboard({ car: c, crew: [m] }, m, "driver"); c.npcDriver = m; } } X.hop = Math.max(0, (X.hop || 0) - dt);
  }

  /* his car, as long as you are about: at the kerb left of his gate, where the others' lorry stands on its day (taken.js) */
  function park(X) {
    if (X.i === 0 || X.car || X.noCar || yours(X.i) || over(X.i) != null || !F().roadmen) return; const h = X.h, c = Math.round(Math.cos(h.ry)), n = Math.round(Math.sin(h.ry)), s = F().seats[X.i], q = { x: s.x - 9 * c + 33.2 * n, z: s.z + 9 * n + 33.2 * c }; if (near(q, me()) < 30 || !(F().offstage ? F().offstage(q) : unseen(q))) return;
    X.car = safe(function () { return F().roadmen.make(q.x, q.z, h.ry - Math.PI / 2, h.size > 2 ? "Adler Massiv" : h.size > 1 ? "Adler Kanzler" : "Bison Eldorado", h.size > 2 ? 0x101214 : 0x23303c); }) || null; if (X.car) X.car._ruler = X.i; else X.noCar = 1;
  }

  function scene(i) { const h = house(i); return h ? LIVE.X = { i: i, h: h, t: 0, alarm: 0, plan: "", hp: null, n: -1, tick: 0 } : null; }
  function over_(X) {
    LIVE.X = null; if (X.S) X.S.end(); if (X.W) X.W.forEach(function (w, p) { p._sicOn = null; if (w.T) free(p); }); const m = ruler(X.i); if (m) { if (m._night) m._night = null; if (m._takeover || m._part) { m._takeover = false; m._part = false; } if (!m.dead && !inHand(m) && X.alarm) { hands(m, false); m.surrender = false; m.surrenderT = 0; E().free(m); } } if (X.car && !X.car.player && !X.car.owned && !X.car.stolen && CBZ.cityScrapCar && unseen(X.car.pos)) CBZ.cityScrapCar(X.car);
  }
  // he is his own man again
  function free(p) { p._houseRun = false; if (!gone(p) && !p._cbzWait) { p.moveOrder = null; p._keepThrough = false; p.controlled = false; p._navOk = false; } }
  // somebody means harm: what counts is what they see, not what you think
  function trouble(X) {
    const h = X.h, i = X.i, p = me(), m = ruler(i), G = guards(i, h), pl = you(), R = F() && F().rising; if (yours(i)) return ""; if (R && R.now && R.now.i === i && R.now.st !== "gather") return "rising"; const mine = squad(70);
    if (!P().dead && armed() && inside(h, p)) return "gun"; for (const q of G) if (q.rage && (q.rage === pl || q.rage === P() || mine.indexOf(q.rage) >= 0)) return "fight"; for (const q of mine) if (q.rage && G.indexOf(q.rage) >= 0 || q._sicOn && G.indexOf(q._sicOn) >= 0) return "fight";
    // (one of them is hit: whoever fired, they all go for their guns)
    for (const q of G) { const v = q.hp == null ? 100 : q.hp; if (q._houseHp != null && v < q._houseHp - 0.5 && near(p, h) < 120) { q._houseHp = v; return "shot"; } q._houseHp = v; }
    if (m && !m.dead) { const v = m.hp == null ? 100 : m.hp; if (X.hp != null && v < X.hp - 0.5 && near(m.pos, h) < 60) return "hurt"; X.hp = v; } if (m && m.dead && near(m.pos, h) < 60) return "dead"; if (X.n >= 0 && G.length < X.n && near(p, h) < 90) { X.n = G.length; return "guard"; } X.n = G.length;
    if (m && m._night && inside(h, p) && !P().dead && near(p, m.pos) < 4.2 && Math.abs((p.y || 0) - (m.pos.y || 0)) < 1.6 && !wall(p, m.pos, m.pos.y)) return "night"; return "";
  }
  function yoursFight(X, dt) {
    const L = squad(80), G = guards(X.i, X.h), W = X.W || (X.W = new Map());
    // who sees one of them shoots at him; who does not runs there, in at the door if he is inside
    if (G.length) for (const p of L) {
      let w = W.get(p); const foe = p._sicOn && fit(p._sicOn) ? p._sicOn : p.rage && fit(p.rage) ? p.rage : null; if (p._cbzWait || p._cbzSeat || p._cbzArc) continue;
      if (!w) W.set(p, w = { T: null, t: H(p.pos.x, p.pos.z, 0x7b7) * 0.6, on: null }); w.t -= dt; if (w.t <= 0) {
        w.t = 0.5; let b = null, bd = 90, seen = null, sd = 34; for (const q of G) { const d = near(q.pos, p.pos); if (d < bd) { bd = d; b = q; } if (d < sd && !wall(p.pos, q.pos, p.pos.y)) { sd = d; seen = q; } }
        if (seen) { if (w.T || w.on !== seen || !foe) { if (w.T) { w.T = null; free(p); } w.on = seen; if (p.companion) p._sicOn = seen; else { p.rage = seen; p.state = "fight"; } p.fear = 0; if (p.ammo != null && p.ammo < 12) p.ammo = 60; } }
        else if (b && (!foe || G.indexOf(foe) >= 0) && (!w.T || w.on !== b)) { p.rage = null; p._sicOn = null; w.on = b; p._houseRun = true; w.T = trip(p, X.h, function () { return b.pos; }, 3); }
      }
      if (w.T) { const r = w.T.tick(dt); if (r || r === null) { w.T = null; w.on = null; w.t = r ? 0 : 3; free(p); } }
    } else if (W.size) { W.forEach(function (w, p) { p._sicOn = null; if (w.T) { w.T = null; free(p); } }); W.clear(); }
    if ((X.tick -= dt) <= 0) {
      X.tick = 0.8;
      if (G.length && L.length && !X.cry2) { X.cry2 = 1; say(L[0], "Go, go! Take the gate!", 2); }
      const foe = L.concat(P().dead ? [] : [you()]); for (const q of G) if (!q.rage || q.rage.dead) { let b = null, bd = 60; for (const f of foe) { const d = near(f.pos, q.pos); if (d < bd) { bd = d; b = f; } } if (b) { if (q._post && CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(q, "fight"); }); q.controlled = false; q.staffPost = null; q.rage = b; q.state = "fight"; } }
    }
    if (!G.length && !X.S && L.length && X.h.b && near(me(), X.h) < 60) { X.S = sweep(X.i, L.slice(0, 8), ruler(X.i)); if (X.S) say(L[0], "We've got the gate! Get inside and check every room!", 2.6); }
    if (X.S && !X.S.over) { const s = X.S.step(dt); if (s === "found") { const m = ruler(X.i); if (m && !m.dead && !X.up && !X.leaves && !inHand(m)) give(X, m, X.S.found); } else if (s === "clear") { X.S.over = 1; X.S.end(X.up ? X.S.found : null); if (!X.up) say(L[0], openWhy(X.i) ? "That's all of them. It's yours, boss." : "Nobody's here, boss.", 3); } }
    // (who found him stands by him till it is settled, and calls you)
    if (X.S && X.S.over && X.S.men.length) { const p = X.S.found; if (!X.up) X.S.end(); else if (fit(p) && near(me(), p.pos) > 9 && (X.call = (X.call || 0) + dt) > 9) { X.call = 0; say(p, ["In here, boss!", "He's in here! What do you want us to do with him?"][H(X.t | 0, 0, 0x7b9) < 0.5 ? 0 : 1].replace("He is", ruler(X.i) && ruler(X.i).gender === "f" ? "She is" : "He is").replace("with him", ruler(X.i) && ruler(X.i).gender === "f" ? "with her" : "with him"), 3); } }
  }
  /* OTHERS COME FOR HIM (frontier/rising.js: the opposition, the Kites, his own army, the Bureau's men). The gate is behind them: through the
     house, a room each, till they have him; then one of them sits down at that desk.  o: { kill, line, done(how, man) } */
  function storm(i, men, o) {
    let X = LIVE.X; if (X && X.i !== i) { over_(X); X = null; } if (!X) X = scene(i); if (!X) return false; begins(X, "rising"); if (X.S) X.S.end(); X.S = sweep(i, men, ruler(i)); if (!X.S) return false; X.alarm = 1; X.raid = { o: o || {}, ph: "in", t: 0, men: men }; return true;
  }
  function caught(X, m, by) {
    const R = X.raid; if (R.ph !== "in") return; R.ph = "him"; R.t = 0; R.by = by && by.pos ? by : null; if (R.o.kill) { say(R.by, m.gender === "f" ? "Here she is!" : "Here he is!", 1.8); E().stand(m); hands(m, true); return; }
    give(X, m, R.by || "you"); X.asked = 2; R.gave = 1;
  }
  function raidStep(X, dt) {
    const R = X.raid, m = ruler(X.i), L = R.men.filter(fit); R.t += dt; if (!L.length) { X.raid = null; X.S.end(); R.o.done && R.o.done("beaten"); return; }
    const fin = function (how, p) { X.raid = null; X.S.end(); X.up = 0; if (R.o.done) R.o.done(how, p); };
    if (R.ph === "in") { const s = X.S.step(dt); if (s === "found" && m && fit(m)) { caught(X, m, X.S.found); return; } if (s === "clear" || R.t > (m ? 75 : 16) || m && m.dead) { R.how = m && m.dead ? "dead" : "empty"; R.ph = "desk"; R.t = 0; } return; }
    if (R.ph === "him") {
      if (!m || m.dead) { R.how = "dead"; R.ph = "desk"; R.t = 0; return; }
      if (R.o.kill) { const by = fit(R.by) ? R.by : L[0]; if (R.t > 1.6 && (R.shot = (R.shot || 0) - dt) <= 0) { R.shot = 0.7; E().stand(by); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(by, m.pos.x, m.pos.z, 1); shot(by, m); if (R.t > 2.4 && CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(m, { from: by, attacker: by, weapon: by.weapon || "Rifle", cause: "shot" }, "shot"); }); } return; }
      if (R.t > 1.5 && !R.word) { R.word = 1; say(m, "I'll sign it! I'll sign it! Don't shoot!", 3); } if (R.t > 5) { opens(X.i, "gave", R.o.who); X.up = 0; X.leaves = 1; m.surrender = false; m.surrenderT = 0; m.state = "walk"; const w = X.h.door; X.T = w ? trip(m, X.h, { x: w.out.x - w.nx * 26, y: 0, z: w.out.z - w.nz * 26 }, 1.7) : null; R.how = "gave"; R.ph = "desk"; R.t = 0; } return;
    }
    // the desk
    if (!R.head || !fit(R.head)) { R.head = L.filter(function (p) { return !p.rage; })[0]; R.T = null; if (!R.head) { if (R.t > 40) fin(R.how, L[0]); return; } X.S.men = X.S.men.filter(function (q) { return q.p !== R.head; }); } const p = R.head, D = X.h.desk; if (p.rage) return;
    if (!R.sat) { if (!R.T) R.T = trip(p, X.h, { x: D.x, y: D.y, z: D.z }, 1.9); const s = R.T.tick(dt); if (s || s === null || near(p.pos, D) < 1.1 || R.t > 45) { R.sat = 1; R.t = 0; p.controlled = true; if (D.seat && !D.seat.occupant && CBZ.propSit) safe(function () { CBZ.propSit(p, D.seat); }); if (R.o.line) say(p, R.o.line, 4); } return; }
    if (R.t > 5) fin(R.how, p);
  }
  const shot = function (p, m) { const mz = { x: p.pos.x + (m.pos.x - p.pos.x) * 0.2, y: (p.pos.y || 0) + 1.4, z: p.pos.z + (m.pos.z - p.pos.z) * 0.2 }; if (CBZ.muzzleFlash) safe(function () { CBZ.muzzleFlash(mz, {}); }); if (CBZ.sfxAt) safe(function () { CBZ.sfxAt("report", p.pos.x, p.pos.z); }); };
  let acc = 0, slow = 0, WAS = null;
  function step(dt) {
    const w = g.cityWorld || null; if (w !== WAS) { WAS = w; LIVE.X = null; LIVE.cap = null; LIVE.army = -1; const b = w && w.takeover && w.takeover.c; if (b) for (const k in b) if (b[k].army) LIVE.army = +k; }
    // (he sits: he looks over the desk at the room)
    const lk = LIVE.look; if (lk) { lk.t += dt; const m = CBZ.moves; if (P()._propSeat !== lk.s && lk.t > 1 || lk.t > 9) LIVE.look = null; else if (lk.t > 0.4 && !(m && m.busy && m.busy(P()))) { LIVE.look = null; if (CBZ.cam && lk.s.face != null) { CBZ.cam.yaw = lk.s.face + Math.PI; CBZ.cam.pitch = 0; } } }
    if (LIVE.army >= 0) armyStep(LIVE.army, dt); const p = me(); let X = LIVE.X; if (X && (near(p, X.h) > (X.i ? 330 : 420) || house(X.i) !== X.h)) { over_(X); X = null; }
    if ((slow -= dt) <= 0) { slow = 0.5; if (!X) { const f = F(), n = f && f.seats ? f.seats.length : 1; let b = -1, bd = 210; for (let i = 0; i < n; i++) { if (i > 0 && !f.seats[i]) continue; const q = i > 0 ? f.seats[i] : house(0); if (!q) continue; const d = near(p, q); if (d < bd) { bd = d; b = i; } } if (b >= 0) X = scene(b); } if (X) { const m = ruler(X.i); if (!X.alarm) { atHome(X, X.h, m); park(X); const t = trouble(X); if (t) begins(X, t); } else if (!X.up && !X.leaves && X.t > 40 && !yours(X.i) && !guards(X.i, X.h).some(function (q) { return q.rage; }) && near(p, X.h) > 110 && !openWhy(X.i)) { over_(X); return; } } }
    if (!X || !X.alarm) return; X.t += dt; if (X.raid) { const q = ruler(X.i); if (q && !X.fled) him(X, q, dt); if (X.raid) raidStep(X, dt); return; } if (yours(X.i)) { if (X.S && !X.S.over) { X.S.over = 1; X.S.end(); } return; } const m = ruler(X.i); if (m && m.dead) { if (!X.killed) { X.killed = 1; opens(X.i, "dead", m._byYou ? "player" : ""); } } else if (m && !X.fled) him(X, m, dt); yoursFight(X, dt);
  }
  CBZ.onUpdate(48.36, function (dt) { if (g.mode !== "city" || g.state && g.state !== "playing" || !me() || !E() || !K()) return; if (CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest()) return; if ((acc += dt || 0) < STEP) return; const d = Math.min(acc, 0.3); acc = 0; safe(function () { step(d); }); });

  /* ================================================================== AT THE DESK */
  function atDesk() { const p = me(); if (!p || P().dead || P().driving) return -1; const X = LIVE.X, h = X && X.h; if (!h || Math.abs(p.x - h.desk.x) > 2.6 || Math.abs(p.z - h.desk.z) > 2.6 || Math.abs((p.y || 0) - (h.desk.y || 0)) > 1.6) return -1; return X.i; }
  const spot = function (i) { const h = house(i); return { id: "chair-" + i, x: h.desk.x, y: (h.desk.y || 0) + 0.9, z: h.desk.z, i: i }; };
  function sit(i) {
    const h = house(i), S = h.desk.seat || (CBZ.propSeats || []).reduce(function (b, s) { const d = near(s, h.desk); return d < 1.6 && (!b || d < near(b, h.desk)) ? s : b; }, null); if (S && !S.occupant && CBZ.propSit) { safe(function () { CBZ.propSit(P(), S); }); LIVE.look = { t: 0, s: S }; }
    const r = claim(i, "player"); if (!r.ok) { if (CBZ.city && CBZ.city.note) CBZ.city.note(r.why, 3); return; } if (CBZ.sfx) safe(function () { CBZ.sfx("door"); }); const L = squad(60); if (L.length) { const X = LIVE.X; if (X && X.S) X.S.end(); say(L[0], "It's yours, boss. What do you want us to tell everyone?", 4); post(i, L); } ask(i);
  }
  // what is it now? He says it (city/sayline.js), in the hour in which nobody contradicts him; or he leaves it as it was
  function ask(i) {
    LIVE.fresh = i; setTimeout(function () { if (LIVE.fresh === i) LIVE.fresh = null; }, 240000);
    CBZ.interactions.then(spot(i), [{ id: "chair-say", label: "Speak", fn: function () { if (CBZ.sayLine) setTimeout(function () { CBZ.sayLine.open(null, ["This is a republic now", "This is a kingdom now", "We are communists from today"]); }, 60); } }, { id: "chair-keep", label: "Leave it as it is", fn: function () { LIVE.fresh = null; } }], { name: "What is " + name(i) + " now?", reach: 3.4, secs: 90, armed: true });
  }
  // your people hold the house from now on: the door, the gate, the hall
  function post(i, L) {
    const h = house(i), w = h.door; if (!w) return; const n = { x: w.nx, z: w.nz }, Q_ = [{ x: w.out.x - n.z * 2.2 - n.x, z: w.out.z + n.x * 2.2 - n.z }, { x: w.out.x + n.z * 2.2 - n.x, z: w.out.z - n.x * 2.2 - n.z }, { x: w.inside.x + n.x * 0.6 - n.z * 1.2, z: w.inside.z + n.z * 0.6 + n.x * 1.2 }];
    L.slice(0, 3).forEach(function (p, k) { const q = Q_[k]; p.rage = null; if (CBZ.followerOrder) CBZ.followerOrder(p, "wait", { x: q.x, z: q.z }); });
  }
  function words() {
    const i = atDesk(); if (i < 0 || yours(i) || can(i)) return null; return { name: name(i), set: [{ id: "chair-sit", label: "Sit down", fn: function () { sit(i); } }] };
  }
  // the White House has no desk words of its own for a stranger. (Those of the seats ask words() themselves: frontier/seats.js)
  const words0 = function () { return atDesk() === 0 ? words() : null; };
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { return CBZ.touchMode === false ? null : words0(); });
  function wireUp() { const I = CBZ.interactions; if (!I || !I.registerFixtures) return false; I.registerFixtures({ id: "chair-desk", kind: "chair-desk", prio: 14, list: function () { return words0() ? [spot(0)] : null; }, reach: 3, dot: 0.1, name: function () { const w = words0(); return w ? w.name : ""; }, verbs: [{ id: "chair-sit0", slot: "e", prio: 14, label: function () { return "Sit down"; }, canShow: function () { return !!words0(); }, onSelect: function () { const w = words0(); if (w) w.set[0].fn(); } }] }); return true; }
  if (!wireUp()) setTimeout(wireUp, 0);

  /* ================================================================== SOMEBODY BEGINS ONE
     by: "player" (those who want him gone there, and yours), "opp", "army", "kites", "bureau", "net:<id>". It is men with guns at that
     house: before your eyes when you are there, a matter of numbers when you are not (frontier/rising.js) */
  function coup(c, o) {
    o = o || {}; const i = index(c), by = o.by || "opp"; if (i < 0) return { ok: false, line: "That country doesn't exist." }; const R = F() && F().rising;
    if (i === 0) { if (by === "army" && CBZ.exile) return CBZ.exile.siege(0, "army", { to: o.to || null }) ? { ok: true, line: "There are already trucks on the way there." } : { ok: false, line: "Not now." }; const J = CBZ.presJunta; if (by === "army" && yours(0) && J && J.start) { comeForPresident(); return { ok: true, line: "There are already trucks on the way there." }; } const p = CBZ.presidentPublic; if (p && p.protest) { p.protest(Math.max(8, Math.min(30, o.men || 18)), o.why || "whoever sits in that house", "armed", 0.7); return { ok: true, line: "They're almost at the gate." }; } return { ok: false, line: "Nobody's willing to go." }; }
    if (!R || !R.rise) return { ok: false, line: "Nobody's willing to go." }; if (R.now) return { ok: false, line: "You're already attacking somewhere else." }; const who = by === "player" || by === "opp" ? "opp:" + i : by; return R.rise(i, who, { men: o.men || 0, by: by }) ? { ok: true, line: "They're on their way." } : { ok: false, line: "Not now." };
  }

  CBZ.takeover = { byPhone: byPhone, can: can, claim: claim, regime: regime, change: change, formOf: formOf, odds: odds, coup: coup, held: held, words: words, sweep: sweep, storm: storm, trip: trip, house: house, guards: guards, ruler: ruler, open: opens, openWhy: openWhy, index: index, mind: mind,
    state: function () { const X = LIVE.X, m = X && ruler(X.i); return { at: X ? X.i : -1, alarm: X ? X.alarm : 0, why: X ? X.why || "" : "", plan: X ? X.plan : "", up: !!(X && X.up), him: m && m.pos ? { name: m.name, x: Math.round(m.pos.x), y: Math.round((m.pos.y || 0) * 10) / 10, z: Math.round(m.pos.z), dead: !!m.dead, night: m._night || "" } : null, guards: X ? guards(X.i, X.h).length : 0, open: X ? openWhy(X.i) : "", can: X ? can(X.i) : "", squad: squad(80).length, sweep: X && X.S ? { left: X.S.left.length, men: X.S.men.length, over: !!X.S.over } : null, army: LIVE.army >= 0 ? book(LIVE.army).army : null, landed: CBZ.landing && CBZ.landing.state ? CBZ.landing.state() : null }; } };
})();

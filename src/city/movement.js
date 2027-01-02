/* ============================================================
   city/movement.js   CBZ.movement: YOU CAN BE ONE OF THEM.

   The ten groups of this country (city/politics.js) stand in front of the
   White House and shout (city/causes.js, city/standoff.js). Until now they
   did that at you, when you were President, and were nowhere else. When you
   are not, they are people you can walk up to.

     MEET     Each group has a square or a park of its own and is there every
              day, in the morning or in the afternoon: somebody with a name is
              standing in front of them, talking, with two people who watch him.
     JOIN     Say so to any one of them, there or at the White House.
     RISE     Supporter, Organizer, Captain, Deputy (city/factions.js counts
              it): stand with them, pay in, break up the meetings of the people
              they cannot stand, kill those people's leader.
     LEAD     Either the leader gives it to you, because you have done more
              for it than he has, or he dies and you are the one they look at.
              Shoot him yourself before anybody there knows you, and you are
              out, with his guards behind you.
     THE HOUSE  A leader can call everybody out to the White House, with
              whatever rifles he has bought. It is the crowd at the gate and the
              crowd in the house that a President has to fear (president_public
              .js, president_storm.js), only now it is yours. If they get him
              the country is yours (city/takeover.js claim), of the kind your
              people want, and it is they who govern with you (politics.js).

   Saved as cityWorld.movement; your rank is with every other rank you hold.
   Everybody's own in a shared room; the crowds stand where the host's world
   is, and a guest sees them.

     CBZ.movement.leads()    the group you lead, or null
     CBZ.movement.mine()     the group you are in, or null
     CBZ.movement.of(ped)    the group this person is out here with, or null
     CBZ.movement.where(id)  { name, x, z, face, from, to } where and when they meet
     CBZ.movement.join(id, ped), storm(), over(how)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.game || !CBZ.factions || CBZ.movement) return;
  const g = CBZ.game, hyp = Math.hypot;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[movement]", e); return d; } };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const C = function () { return CBZ.causes; }, Po = function () { return CBZ.politics; }, FX = CBZ.factions, M = function () { return CBZ.mob; }, Pub = function () { return CBZ.presidentPublic; };
  const P = function () { return CBZ.player; }, you = function () { return CBZ.city && CBZ.city.playerActor || CBZ.player; };
  const day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.cityHour ? CBZ.cityHour() : 12; };
  const guest = function () { return !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim()); };
  const pres = function () { return CBZ.presidency && CBZ.presidency.current ? safe(function () { return CBZ.presidency.current(); }, null) : null; };
  const inOffice = function () { const c = pres(); return !!c && c.kind === "player"; };
  const ids = function () { return C() ? C().ids : []; }, get = function (id) { return C().get(id); };
  const org = function (id) { return "mv-" + id; }, cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); }, many = function (n) { return (Math.round(n / 100) * 100).toLocaleString("en-US"); };
  const text = function (from, t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: t, priority: 2 }); return 1; }); };
  const wire = function (t) { if (CBZ.worldIsMine && !CBZ.worldIsMine()) return; if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); return 1; }); };
  const say = function (p, t, s) { if (p && !p.dead && t && CBZ.citySay) CBZ.citySay(p, t, "#f2e6c8", s || Math.max(2.4, 1.2 + t.length * 0.05)); };
  const unseen = function (x, z) { return !CBZ.leave || CBZ.leave.unseen({ x: x, y: 0, z: z }); };
  const foes = function (a, b) { const q = Po(); return !!q && a !== b && (q.affinity(a, b) + q.affinity(b, a)) / 2 <= -0.4; };
  const worst = function (id) { const q = Po(); return ids().filter(function (k) { return k !== id && !banned(k); }).sort(function (a, b) { return q.affinity(id, a) + q.affinity(a, id) - q.affinity(id, b) - q.affinity(b, id); }); };
  let _bt = -1e9, _b = {};
  function banned(id) { const t = CBZ.now || 0; if (Math.abs(t - _bt) > 2000) { _bt = t; _b = {}; for (const q of safe(function () { return Po().groups(); }, [])) if (q.banned) _b[q.id] = 1; } return !!_b[id]; }

  // ---------------------------------------------------------------- what is kept
  /* m[id]: n    which of their leaders this is (the first, the one after him ...)
            big  how many more people than usual come when they are called (1 = as many as there are of them)
            guns rifles in somebody's garage
     job: what the leader has asked you for; stood: the last day you stood with them; heard: you know where they are to be found */
  let B = null;
  const fresh = function () { return { v: 1, m: {}, job: null, stood: -1, due: -1, heard: 0, try: -9 }; };
  const kept = CBZ.cityKeep ? CBZ.cityKeep("movement", function () { return B; }) : function () {};
  function book() { const v = kept(); if (v !== undefined) { B = v && v.v === 1 ? v : fresh(); drop(true); } return B || (B = fresh()); }
  const row = function (id) { const b = book(); return b.m[id] || (b.m[id] = { n: 0, big: 1, guns: 0 }); };
  const keep = function () { if (CBZ.cityWorldMarkDirty) CBZ.cityWorldMarkDirty(); };

  // ---------------------------------------------------------------- the ranks
  const need = function (orders, bodies, contrib) { return { orders: orders, bodies: bodies, contrib: contrib, served: 0 }; }, RANKS = [
    { key: "supporter", pip: "Supporter" },
    { key: "organizer", pip: "Organizer", need: need(1, 0, 0) },
    { key: "captain", pip: "Captain", need: need(3, 2, 0) },
    { key: "deputy", pip: "Deputy", need: need(6, 5, 2000) },
    { key: "leader", pip: "Leader", locked: true },
  ], CAPTAIN = 2, DEPUTY = 3, LEADER = 4, NAMED = { orders: 9, bodies: 8 };
  function declare() {
    for (const id of ids()) FX.declare({ id: org(id), name: get(id).name, short: get(id).name, kind: "movement", color: get(id).color, ranks: RANKS, hostileTo: ids().filter(function (k) { return k !== id; }).map(org) });
  }
  const mine = function () { for (const id of ids()) if (FX.isMember(org(id))) return id; return null; };
  const tier = function (id) { return id ? FX.tier(org(id)) : -1; }, leads = function () { const id = mine(); return id && tier(id) === LEADER ? id : null; };
  const word = function (k) { return ["Supporter", "Organizer", "Captain", "Deputy", "Leader"][k] || ""; };
  // who stands in front of them: the same person, by name and by face, till something happens to him
  const stream = function (k) { return CBZ.seedStream ? CBZ.seedStream("movement:" + k) : Math.random; };
  function person(id, n, what) { const r = stream(id + ":" + n + ":" + what), f = r() < 0.4 ? "f" : "m"; return { name: CBZ.cityMintName ? CBZ.cityMintName(r, f) : "Somebody", gender: f }; }
  const leader = function (id) { return person(id, row(id).n, "lead"); }, second = function (id) { return person(id, row(id).n, "second"); };
  // whoever answers for them when you ring: their leader, and your deputy once that is you
  const voice = function (id) { return leads() === id ? second(id) : leader(id); };

  // ---------------------------------------------------------------- where they are to be found
  const spots = function () { const q = Pub(); return q && q.places ? safe(function () { return q.places().rallies; }, []) : []; };
  function where(id) {
    const L = spots(), i = ids().indexOf(id); if (!L.length || i < 0) return null; const s = L[i % L.length], k = Math.floor(i / L.length) % 3;
    return { name: s.name, x: s.x, z: s.z, face: s.face || 0, from: [9, 13, 17][k], to: [12.5, 16.5, 20][k] };
  }
  const clock = function (h) { const n = Math.floor(h), q = (n + 11) % 12 + 1; return q + (h % 1 ? ":30" : "") + (n < 12 ? " in the morning" : n < 17 ? " in the afternoon" : " in the evening"); };
  const on = function (w) { const h = hour(); return !!w && h >= w.from && h < w.to; };
  const whereWords = function (id) { const w = where(id); return w ? w.name + ", every day from " + clock(w.from) + " till " + clock(w.to) : "nowhere right now"; };
  function pin(id) { const w = where(id), F = CBZ.fullMap; if (w && F && F.setWaypoint) safe(function () { F.setWaypoint(w.x, w.z, get(id).name); return 1; }); }

  // ================================================================ THE MEETING
  /* One of them stands at a time: the one you are near. Nobody sees it come or go: it is there when you get there. */
  let L = null;                                       // { id, mob, w, lead, guards, sayT, fled }
  const SEE = 170, GONE = 260;
  function body(id, who, x, z, face, o) {
    const p = safe(function () { return CBZ.cityPostNpc(x, z, Object.assign({ name: who.name, gender: who.gender, rng: stream(id + ":" + who.name), pin: true, face: face, src: "movement", kind: "civilian", archetype: "professional", aggr: 0.3, wealth: 0.5, allowVisibleSpawn: true }, o)); }, null);
    if (p) { p.name = who.name; p._cause = id; } return p;
  }
  function form(id, w) {
    const m = M(), S = CBZ.standoff; if (!m || !S || m.list().some(function (q) { return hyp(q.centroid.x - w.x, q.centroid.z - w.z) < 70; })) return;
    const share = safe(function () { return Po().groups().filter(function (q) { return q.id === id; })[0].share; }, 0.06), n = Math.round(clamp((50 + share * 500) * Math.sqrt(row(id).big), 50, 320));
    const sx = Math.sin(w.face), cz = Math.cos(w.face), sp = S.spec(id, { at: { x: w.x + sx * 6, z: w.z + cz * 6, face: w.face + Math.PI }, side: "supporters", size: n, here: true, warm: true, top: 0.3, itch: 0.0001 });
    const mob = m.form(Object.assign(sp, { kind: "rally", place: w.name, full: n, seed: 1 + (stream(id + ":" + day())() * 1e9 | 0), throng: false, width: 16 })); if (!mob) return;
    L = { id: id, mob: mob, w: w, lead: null, guards: [], sayT: 4, fled: false, stood: 0 };
    const gun = { armed: true, weapon: "Pistol", aggr: 0.9, kind: "security", pose: "foldarms" }, r = function (k) { return person(id, row(id).n, "guard" + k); };
    if (leads() !== id) { L.lead = body(id, leader(id), w.x, w.z, w.face); if (L.lead) L.lead._leads = id; }
    else { L.lead = body(id, second(id), w.x - cz * 2, w.z + sx * 2, w.face); }
    for (const k of [-1, 1]) { const q = body(id, r(k), w.x + cz * 2.6 * k - sx * 0.8, w.z - sx * 2.6 * k - cz * 0.8, w.face, gun); if (q) L.guards.push(q); }
  }
  function drop(now) {
    const q = L; L = null; if (!q) return;
    if (q.mob && M()) M().disperse(q.mob, false);
    for (const p of [q.lead].concat(q.guards)) if (p && !p.dead) { p.staffPost = null; if (now || !CBZ.leave) { p.controlled = false; p.state = "walk"; } else CBZ.leave.go(p, { tag: "movement" }); }
  }
  // his guards, when you have drawn on him
  function guardsUp() {
    if (!L || L.up) return; L.up = true;
    for (const p of L.guards) if (!p.dead) { p.staffPost = null; p.controlled = false; p.rage = you(); p.huntPlayer = 1; p.state = "fight"; p.ammo = Math.max(p.ammo || 0, 60); }
    if (L.guards[0]) say(L.guards[0], "Gun! Get down!", 2);
  }
  function tickMeeting(dt) {
    const p = P(); if (!p || !p.pos || guest()) return;
    if (!L) {
      let best = null, bd = SEE; for (const id of ids()) { if (banned(id)) continue; const w = where(id); if (!on(w)) continue; const d = hyp(w.x - p.pos.x, w.z - p.pos.z); if (d < bd) { bd = d; best = { id: id, w: w }; } }
      if (best && (bd > 110 || unseen(best.w.x + Math.sin(best.w.face) * 8, best.w.z + Math.cos(best.w.face) * 8) || CBZ.cardUp)) form(best.id, best.w);
      return;
    }
    const d = hyp(L.w.x - p.pos.x, L.w.z - p.pos.z), ms = M().get(L.mob), id = L.id;
    if (L.lead && L.lead.dead && !L.over) { L.over = true; if (L.lead._leads) fell(id, false); }
    if (L.lead && !L.lead.dead && L.hp != null && L.lead.hp < L.hp - 1 && (L.lead.rage === you() || d < 40)) guardsUp(); L.hp = L.lead ? L.lead.hp : null;
    if (!ms || ms.stage === "disperse" || L.over) { if (!L.fled) { L.fled = true; if (d < 90) brokenUp(id); } }
    if (d > GONE || !on(L.w) || L.fled && d > 120) { drop(false); return; }
    if (L.fled) return;
    if (d < 34 && mine() === id) { L.stood += dt; if (L.stood > 45 && book().stood !== day()) { book().stood = day(); credit("orders", 1); say(L.lead, "Good to see you here. That's what this is about: people who show up.", 4); } }
    if ((L.sayT -= dt) <= 0 && d < 60 && L.lead && !L.lead.dead) { L.sayT = 9 + Math.random() * 7; const A = get(id), W = C().wantsOf(id, 4), t = Math.random(); say(L.lead, t < 0.5 && W.length ? cap(W[(Math.random() * W.length) | 0].plea) : A.yell[(Math.random() * A.yell.length) | 0], 4); if (t > 0.4) M().react("cheer", L.mob); }
  }

  // ================================================================ IN, AND UP
  const of = function (p) { return p && !p.dead && p._cause || null; };
  function join(id, ped) {
    if (inOffice() || !FX.join(org(id), "street", { quiet: true })) return false;
    const A = get(id); book().job = null; book().heard = 1; keep();
    say(ped, "You're with us? Good. We meet at " + (where(id) || {}).name + ". Talk to " + leader(id).name + ".", 4.5);
    if (CBZ.cityFeed) CBZ.cityFeed("You joined the " + A.low, "#ffd166");
    text(leader(id).name, "I heard you joined us. Come and stand with us: " + whereWords(id) + ". Call me if you want to do more than that.");
    return true;
  }
  function credit(kind, n) {
    const id = mine(); if (!id) return; const was = tier(id); if (was === LEADER) { row(id).big = Math.min(4, row(id).big + 0.04 * n); keep(); return; }
    FX.credit(org(id), kind, n); const k = tier(id);
    if (k > was) text(leader(id).name, k === DEPUTY ? "You're my deputy now. If something happens to me, this is yours." : k === CAPTAIN ? "I'm making you a captain. People here listen to you, so be careful what you tell them." : "You've earned this. You're an organizer now.");
    const m = FX.membership(org(id)), c = m && m.credits; if (k === DEPUTY && c.orders >= NAMED.orders && c.bodies >= NAMED.bodies) lead(id, leader(id).name + " stepped down and named you leader. Everybody I talked to is fine with it. So what do we do now?");
    keep();
  }
  function lead(id, words) {
    FX.promote(org(id), "leader"); book().job = null; row(id).n++; keep();
    text(second(id).name, words); wire("The " + get(id).low + " have a new leader: " + (CBZ.cityPlayerName ? safe(CBZ.cityPlayerName, "a stranger") : "a stranger") + ".");
    if (L && L.id === id && L.lead) L.lead._leads = null;
  }
  /* THEIR LEADER IS DEAD. by: it was you. Whoever they know well enough is the next one; a stranger with a gun is not */
  function fell(id, by) {
    const A = get(id), old = leader(id).name, k = mine() === id ? tier(id) : -1, j = book().job;
    wire(old + ", who led the " + A.low + ", is dead.");
    if (k >= DEPUTY || k >= CAPTAIN && by) { lead(id, by ? "I know what you did. So does everybody else. Nobody's going to say anything, because nobody wants to be next. It's yours." : old + " is dead. You were the deputy, so that's it: it's you."); return; }
    row(id).n++; row(id).big = Math.max(0.4, row(id).big * 0.7);
    if (by && k >= 0) { FX.expel(org(id), "They saw you shoot " + old + "."); text(leader(id).name, "You killed " + old + " in front of all of us. If I see you again you're dead."); }
    else if (by && mine() && foes(mine(), id)) { credit("bodies", 1); credit("orders", 1); if (j && j.k === "hit" && j.id === id) done(j, "He's dead? I saw it on the news and I still didn't believe it."); else if (leads() !== mine()) text(voice(mine()).name, "Was that you? " + old + "? I'm not asking. But thank you."); }
    keep();
  }
  function killed(p) {
    if (!p) return; const id = p._cause, me = mine(); if (p._leads) { if (L && L.lead === p) L.over = true; const q = p._leads; p._leads = null; fell(q, true); return; }
    if (!me) return;
    if (id === me) { if (leads() === me) { row(me).big = Math.max(0.3, row(me).big - 0.06); keep(); } else { FX.expel(org(me), "You killed one of their own."); text(leader(me).name, "You shot one of ours. We're done. Don't come back."); keep(); } return; }
    const c = pres(), G = c && c.kind === "npc" && Po() && Po().coalition ? safe(function () { return Po().coalition(); }, null) : null;
    if (id ? foes(me, id) : !!(p._protUnit && G && G.ids.indexOf(me) < 0)) credit("bodies", 1);
  }
  const rank0 = CBZ.cityRankEvent;
  CBZ.cityRankEvent = function (type, d) { if (type === "kill" && d && d.ped) safe(function () { killed(d.ped); return 1; }); return rank0 ? rank0.apply(this, arguments) : null; };

  // ---------------------------------------------------------------- what he wants from you
  function ask() {
    const id = mine(), b = book(); if (!id) return null; if (b.job) return b.job;
    const k = tier(id), W = worst(id).filter(function (q) { return foes(id, q) && where(q); }), foe = W[(day() + b.stood + 7) % Math.max(1, Math.min(3, W.length))], c = (FX.membership(org(id)) || {}).credits || {};
    b.job = k >= DEPUTY && (c.contrib || 0) < 2000 || !foe ? { k: "pay", n: 1000 * (k + 1) } : k >= CAPTAIN || (c.bodies || 0) >= 2 ? { k: "hit", id: foe } : { k: "crash", id: foe };
    b.job.t = day(); keep(); return b.job;
  }
  function jobWords(j) {
    if (!j) return ""; if (j.k === "pay") return "We need money. Signs, buses, lawyers. Can you get us " + money(j.n) + "?";
    const A = get(j.id); return j.k === "hit" ? leader(j.id).name + " has the " + A.low + " believing every word. I don't want to hear that voice again. You know what I'm asking. " + cap(whereWords(j.id)) + "." : "The " + A.low + " are at " + whereWords(j.id) + ". I want them to go home. I don't care how you do it.";
  }
  function done(j, words) { const me = mine(); if (!me) return; book().job = null; text(voice(me).name, words); credit("orders", 1); if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(5); keep(); }
  function brokenUp(id) { const me = mine(), j = book().job; row(id).big = Math.max(0.4, row(id).big - 0.05); if (j && j.k === "crash" && j.id === id) done(j, "They ran like rabbits. Somebody filmed it. I've watched it six times."); else if (me === id && leads() !== me) text(leader(id).name, "What happened today? Everybody ran. Are you okay?"); }
  function pay(n) {
    const id = mine(); if (!id || !(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return { ok: false, line: "You don't have that much." }; const j = book().job;
    if (leads() === id) { row(id).big = Math.min(4, row(id).big + n / 25000); keep(); return { ok: true, line: "Flyers, buses, sandwiches. We'll have " + many(strength(id)) + " people by the weekend." }; }
    credit("contrib", n); if (j && j.k === "pay" && n >= j.n) { book().job = null; credit("orders", 1); } return { ok: true, line: "Thank you. I mean it. That pays for a lot of buses." };
  }

  // ================================================================ THE HOUSE
  const strength = function (id) { return Math.round(C().souls(id) * row(id).big); }, RIFLES = 20, PRICE = 24000;
  function canStorm() {
    const id = leads(), K = Pub() && Pub()._gate, c = pres(), h = hour(); if (!id) return "You don't lead anybody."; if (inOffice()) return "You're already in there.";
    if (guest()) return "You can only do that in your own country."; if (!K || !c || c.kind !== "npc" || !K.pen()) return "There's nobody in the White House right now.";
    if (day() - book().try < 2) return "They need a day or two. Half of them are still in the hospital."; if (h < 7.5 || h > 19) return "Nobody's going to come out at this hour. Call me in the daytime."; if (K.prot.active) return "There's already a crowd at the gate. Wait till they've gone home."; return "";
  }
  function storm() {
    const no = canStorm(); if (no) return { ok: false, line: no };
    const id = leads(), K = Pub()._gate, c = pres(), T = K.gateTurn(), r = row(id), n = clamp(strength(id), 1800, 60000);
    const sp = CBZ.standoff.spec(id, { at: { x: T.at.x, z: T.at.z, face: T.face }, side: "opposition", size: n, aspect: T.aspect, bar: T.bar, top: 1, itch: 0.02, secs: 80, first: 40 });
    sp.bow = T.bow; if (!K.start({ why: { key: "coup:" + id, what: "the President", w: 1, t: K.now() }, form: sp, coup: id, arms: r.guns })) return { ok: false, line: "We can't get near the place. The street's closed." };
    book().try = day(); book().him = c.name; r.guns = 0; keep();
    const s = CBZ.presidency.site && CBZ.presidency.site(), F = CBZ.fullMap; if (s && s.gate && F && F.setWaypoint) safe(function () { F.setWaypoint(s.gate.x, s.gate.z, "The White House"); return 1; });
    return { ok: true, line: "Okay. We're going. " + cap(many(n)) + " people, and they'll all want to see you there. Be at the gate." };
  }
  /* WHAT CAME OF IT (president_public.js stormEnds; "lost": they went home from the gate) */
  const FORM = { com: "commune", fas: "order", nazi: "order", nat: "junta", mon: "crown" };
  function over(how) {
    const id = leads(); if (!id) return; const r = row(id), A = get(id), him = book().him || "The President", why = { killed: "dead", ousted: "gave", gave: "gave", empty: "fled" }[how], from = second(id).name;
    if (!why) {
      r.big = Math.max(0.5, r.big * (how === "hidden" ? 0.85 : 0.6)); keep();
      wire("The " + A.low + " tried to take the White House. The President is still there."); text(from, how === "hidden" ? "We went through that whole house and didn't find him. They're going home. I'm sorry." : "It's over. They were shooting at us from the roof. I don't know how many we lost. Stay off the street for a while."); return;
    }
    const q = CBZ.takeover ? CBZ.takeover.claim(0, "player", { force: true, why: why, old: him }) : null;
    if (!q || !q.ok) { text(from, "We had the house, and then nobody knew what to do with it. " + (q && q.why || "")); return; }
    if (FORM[id]) safe(function () { return CBZ.takeover.regime(0, FORM[id]); });
    r.big = Math.min(4, r.big + 0.5); keep();
    wire(A.name + " take the White House. " + (CBZ.cityPlayerName ? safe(CBZ.cityPlayerName, "Their leader") : "Their leader") + " is the new head of state."); text(from, "We did it. I'm standing in the Oval Office and I can't stop laughing. Get in here. It's your desk.");
  }

  // ================================================================ WHAT YOU CAN SAY TO THEM
  let wired = false;
  function wireUp() {
    const I = CBZ.interactions; if (wired || !I || !I.register || !C() || !Po()) return; wired = true; declare();
    const V = function (id, slot, prio, label, can, run) { I.register("ped:civ", { id: id, slot: slot, prio: prio, anyone: true, forceYes: true, campaignSafe: true, label: label, canShow: function (p) { const k = of(p); return !!k && !inOffice() && !!can(p, k); }, onSelect: function (p) { run(p, of(p)); } }); };
    V("mv-join", "e", 62, function (p) { return "Join the " + get(of(p)).low; }, function (p, k) { return mine() !== k && !banned(k); }, function (p, k) { join(k, p); });
    V("mv-job", "e", 62, "Ask for work", function (p, k) { return p._leads === k && mine() === k && leads() !== k; }, function (p) { say(p, jobWords(ask()), 7); });
    V("mv-pay", "k", 61, function () { return "Give " + money(500); }, function (p, k) { return p._leads === k && mine() === k && (g.cash || 0) >= 500; }, function (p) { say(p, pay(500).line, 3); });
  }
  const pick = function (label, run) { return { label: label, run: run }; };
  const LOOK = "mv:look";
  (CBZ.phoneBook = CBZ.phoneBook || []).push({
    contacts: function () {
      if (!C() || inOffice()) return []; const id = mine(), out = [];
      if (id) { const w = voice(id), k = tier(id); out.push({ id: "mv:" + id, name: w.name, role: get(id).name + (k === LEADER ? ", your deputy" : ", leader"), kind: "leader" }); }
      else if (book().heard) out.push({ id: LOOK, name: person("town", 0, "reporter").name, role: "Reporter, politics", kind: "press" }); return out;
    },
    script: function (s) {
      if (!C()) return null;
      if (s === LOOK) return { line: "You want to know who's who? They all meet somewhere. Who are you looking for?", choices: ids().filter(function (k) { return !banned(k) && where(k); }).map(function (k) { return pick(get(k).name, function () { pin(k); return { ok: true, line: "The " + get(k).low + "? " + cap(whereWords(k)) + ". " + leader(k).name + " runs it. I put it on your map." }; }); }) };
      const m = /^mv:(\w+)$/.exec(s), id = m && m[1]; if (!id || mine() !== id) return null; const r = row(id), at = pick("Where you meet", function () { pin(id); return { ok: true, line: cap(whereWords(id)) + ". I put it on your map." }; });
      if (leads() !== id) { const j = book().job; return { line: j ? jobWords(j) : tier(id) >= DEPUTY ? "Talk to me." : "Hey. Are you coming tomorrow?", choices: [j ? j.k === "pay" ? pick("Give " + money(j.n), function () { return pay(j.n); }) : pick("Show me where", function () { pin(j.id); return { ok: true, line: "It's on your map." }; }) : pick("Ask for work", function () { return { ok: true, line: jobWords(ask()) }; }), at, pick("Leave", function () { FX.leave(org(id), "You left"); book().job = null; keep(); return { ok: true, line: "Okay. I'm sorry to hear that. Take care of yourself." }; })] }; }
      return { line: "We've got about " + many(strength(id)) + " people who'll come if you call" + (r.guns ? ", and " + r.guns + " rifles in my garage" : ", and nothing to fight with") + ". What do you want to do?", choices: [
        pick("Take the White House", storm), pick("Buy rifles " + money(PRICE), function () { if (r.guns >= 200) return { ok: false, line: "I've got nowhere left to put them." }; if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(PRICE))) return { ok: false, line: "That's " + money(PRICE) + " for twenty, and you don't have it." }; r.guns += RIFLES; keep(); return { ok: true, line: "Twenty more. My wife thinks they're fishing rods." }; }),
        pick("Get people " + money(5000), function () { return pay(5000); }), at, pick("Step down", function () { FX.leave(org(id), "You stepped down"); r.n++; keep(); return { ok: true, line: "Are you sure? Okay. I'll take it from here." }; })] };
    },
  });

  // ---------------------------------------------------------------- the days
  let acc = 0, looked = false;
  // (the card stays up till it is known whether they stand where you left off, and they stand there)
  (CBZ.cardWaits = CBZ.cardWaits || []).push(function () { return g.mode === "city" && !looked && !!C() && !guest(); });
  function tick(dt) {
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; if (g.mode !== "city" || g.state !== "playing") return;
    wireUp(); if (!wired) return; const b = book(), id = mine(), lead_ = leads(), t = day();
    tickMeeting(d); looked = true;
    // (somebody who leads thousands of people is not poor: they pay in, a little each, every day)
    if (b.due < 0) b.due = t; if (t > b.due) { b.due = t; if (lead_ && CBZ.city && CBZ.city.addCash) { const n = Math.round(strength(lead_) * 0.35 / 50) * 50; CBZ.city.addCash(n); if (CBZ.cityFeed) CBZ.cityFeed("Your people paid in " + money(n), "#ffd166"); } }
    // you walk past one of them, and know from then on that they are there
    if (!b.heard && L && !inOffice() && P() && hyp(L.w.x - P().pos.x, L.w.z - P().pos.z) < 70) { b.heard = 1; keep(); text(person("town", 0, "reporter").name, "Was that you at " + L.w.name + "? I write about politics for the paper. Call me if you ever want to know who these people are and where to find them."); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(47.4, tick);

  CBZ.movement = { leads: leads, mine: mine, of: of, where: where, join: join, storm: storm, canStorm: canStorm, over: over, leader: leader, second: second, strength: strength, ask: ask, pay: pay,
    state: function () { return { mine: mine(), tier: tier(mine()), rank: word(tier(mine())), leads: leads(), book: JSON.parse(JSON.stringify(book())), meeting: L ? { id: L.id, mob: L.mob, place: L.w.name, lead: L.lead && L.lead.name, dead: !!(L.lead && L.lead.dead), guards: L.guards.length, fled: L.fled } : null }; },
    _live: function () { return L; }, _credit: credit };
})();

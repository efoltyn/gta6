/* ============================================================
   city/standoff.js   CBZ.standoff: TWO CROWDS, ONE STREET, AND YOU.

   Two movements that want the opposite of each other (city/causes.js: who
   they are and what they are out there for) come to the White House on the
   same day. They stand on either side of the road before the gate and look at
   each other across it: from the microphone, or from the balcony, one is on
   your left and one is on your right.

   YOU MAY TAKE A SIDE, OR NOT. Your chief of staff asks you (in the office she
   takes you to the balcony to see it first; elsewhere it is the telephone), or
   you walk down and say it into the microphone yourself, or you have the
   captain clear one of them.
     BACK ONE   They are yours from that second: they cheer, and they stand
                between you and the others. The others are furious, at them and
                at you. Then you are asked what you mean to do for them: sign
                it now, or promise it. What was promised is remembered.
     STAY OUT   Both are told to go home, and most of them do.
     SAY NOTHING They get louder, then bottles, then they are at each other.
                Whoever is left standing turns round and faces the gate.

   The place, the racks, the officers and the clock of a protest are
   city/president_public.js's; the bodies are city/mob.js's. This is what two
   named crowds do between them.

     CBZ.standoff.start(gateId, acrossId, {here})   on your left, on your right
     CBZ.standoff.due(T, hour)      is there one today (president_public tickProtest)
     CBZ.standoff.tick(ms, T, dt)   while it is on
     CBZ.standoff.pick("gate" | "across" | "none"), give(wantId | null), clear("gate" | "across")
     CBZ.standoff.beats(), ways()   what he can say at the microphone; to his chief of staff
     CBZ.standoff.keep(R)           who turns out for an order of his that others are shouting about
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.standoff) return;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { if (CBZ.CONFIG && CBZ.CONFIG.DEBUG) console.warn("[standoff]", e); return d; } };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const K = function () { return CBZ.presidentPublic && CBZ.presidentPublic._gate; }, C = function () { return CBZ.causes; }, M = function () { return CBZ.mob; };
  const D = function () { const k = K(); return k && k.prot.active ? k.prot.duel || null : null; };
  const GAP = 15;                                    // metres of road between them
  const SHOUT = 0.0009;                              // how fast the sight of the others works them up, a second: some three minutes till somebody throws something
  const mobOf = function (side) { const P = K().prot; return side === "gate" ? P.mob : P.rival; };
  const get = function (side) { const id = mobOf(side); return id && M() ? M().get(id) : null; };
  const who = function (side) { const d = D(); return d ? C().get(side === "gate" ? d.gate : d.across) : null; };
  const other = function (side) { return side === "gate" ? "across" : "gate"; };
  const here = function (q) { return !!q && q.stage !== "disperse"; };
  const The = function (A) { return "The " + A.low; };
  // "The monarchists want you to be king. They also want a border wall."
  const asks = function (id) { const A = C().get(id), W = C().wantsOf(id); return W.length ? The(A) + " want " + W[0].you + "." + (W[1] ? " They also want " + W[1].you + "." : "") : ""; };
  const wanted = function () { return C().wanted([].map.call(arguments, function (id) { return { name: C().get(id).name, wants: C().wantsOf(id).map(function (q) { return q.what; }) }; })); };
  const news = function (h, sub) { const O = CBZ.presidentOffice; if (O && O.news) safe(function () { O.news(h, { kind: "story", sub: sub || "" }); }); };

  // ---------------------------------------------------------------- the crowd, as mob.js wants it
  function spec(id, o) {
    const Q = C().crowd(id, { signs: o.signs }), A = C().get(id), W = C().wantsOf(id), k = K();
    return { cause: id, name: A.name, low: A.low, wants: o.signs ? null : W.map(function (q) { return q.what; }), kit: Q.kit, flags: Q.flags, nation: Q.nation, flag: k.nation(), yell: A.yell, cheer: A.cheer, groups: Q.groups, color: Q.color,
      slogans: Q.slogans, chants: Q.slogans.map(k.chantOf), violent: Q.violent, at: { x: o.at.x, z: o.at.z }, face: o.at.face, aspect: o.aspect || 1, side: o.side, size: o.size, full: Math.round(o.size * 1.15),
      kind: o.side === "opposition" ? "protest" : "rally", place: "the White House", hold: true, throng: true, quiet: true, anger: 0.3, itch: o.itch || SHOUT, temper: { top: o.top || 0.42, rise: 0.0022 }, warm: !!o.warm, share: o.share || 1, bar: o.bar || null, bow: o.bow || null,
      arrive: o.here ? null : { secs: o.secs || 55, first: o.first || 24 } };
  }
  // the reason a named crowd is at his gate, in the ledger's words (president_public.js WHY)
  function reason(id) { const W = C().wantsOf(id); return { key: "cause:" + id, what: W.length ? C().list(W, "over") : "you", w: 0.4, t: K().now() }; }

  function start(a, b, o) {
    o = o || {}; const k = K(), m = M(); if (!k || !m || !m.faceOff || !C() || k.prot.active) return false;
    if (!a || !b) { const p = C().pair(); if (!p) return false; a = p.gate; b = p.across; }
    if (!C().wantsOf(a).length || !C().wantsOf(b).length) return false;
    const pen = k.pen(); if (!pen) return false;
    const na = o.size || C().souls(a, b), nb = o.size || C().souls(b, a), F = m.faceOff(pen.at, pen.out, pen.along, na, nb, GAP);
    const d = { gate: a, across: b, pick: null, t0: k.now(), gave: null, turned: false, fought: false, both: false, aspect: F.aspect };
    if (!k.start({ why: reason(a), here: !!o.here, duel: d, form: spec(a, { at: F.a, aspect: F.aspect, side: "opposition", size: na, share: na / (na + nb), here: o.here }) })) return false;
    k.prot.rival = m.form(spec(b, { at: F.b, aspect: F.aspect, side: "supporters", size: nb, share: nb / (na + nb), here: o.here })); k.prot.rivalN = nb;
    if (!k.prot.rival) { k.prot.duel = null; return true; }
    const A = C().get(a), B = C().get(b); C().seen([a, b].sort(function (x, y) { return C().ids.indexOf(x) - C().ids.indexOf(y); }).join("-"));
    if (!o.here) { news(A.name + " and " + B.low + " are both heading to the White House", wanted(a, b)); k.says("duel", "Sir, we've got " + A.low + " coming up one side of the street and " + B.low + " coming up the other."); }
    return true;
  }

  /* WHEN. In daylight, whether or not the country is angry at him: these are not there because of something he did. The first
     is in the street already when he takes office (his street stood empty for two minutes: "I see no crowd anymore"), then one walks up every few days of play; not in the middle of a case against him. */
  let next = null, of = null;
  function due(T, h) {
    const k = K(); if (!k || !C() || !M() || !M().faceOff) return false; const P = k.prot;
    if (of !== P.pres) { of = P.pres; next = P.tookT; }
    if (next == null || T < next || h <= 7.5 || h >= 19) return false;
    if (P.endedAt != null && T - P.endedAt < k.sec(45)) return false;
    if (CBZ.removal && CBZ.removal.on && safe(CBZ.removal.on, false) || k.curfew()) return false;
    next = T + k.sec(520 + 260 * Math.random());
    return start(null, null, { here: P.endedAt == null && T - P.tookT < k.sec(12) });
  }

  // (kept with the life: president_public.js gateSave)
  const keepNext = function (v, who) { if (who !== undefined) { next = v == null ? null : v; of = who; } return next; };
  // one is on its way within minutes: whoever only wants to talk about what he inherited can wait for it
  const soon = function (T, h) { const k = K(); return next != null && of === k.prot.pres && next - T < k.sec(150) && h > 7.5 && h < 19 && !k.curfew() && !(CBZ.removal && CBZ.removal.on && safe(CBZ.removal.on, false)) && !!C().pair(0); };

  // ---------------------------------------------------------------- how angry
  function top(side) {
    const d = D(), k = K(), A = side === "gate" ? d.gate : d.across, v = (C().crowd(A) || {}).violent || 0.14, h = k.heavy();
    if (d.pick === "none") return 0.32;
    if (d.pick === side) return 0.34;
    if (d.pick) return clamp(0.42 + v - (k.now() - d.pickT) / k.sec(420) * 0.3, 0.34, 0.8);
    if (d.turned) return clamp(0.52 + v * 0.3 + h * h * 0.36, 0, 0.95);
    return clamp(0.36 + v * 0.4 + h * h * 0.36, 0, 0.95);
  }

  // the captain tells him how they took it, and not while he is still talking to them
  function tell(key, line) { const d = D(); if (K().prot.speech && d) (d.lines = d.lines || []).push([key, line]); else K().says(key, line); }

  // ---------------------------------------------------------------- he takes a side
  function pick(side) {
    const d = D(), k = K(), m = M(); if (!d || d.pick || !m) return false;
    if (side !== "none" && !here(get(side))) return false;
    const A = who("gate"), B = who("across"); d.pick = side; d.pickT = k.now(); k.answered();
    if (side === "none") {
      if (B) C().neither(d.gate, d.across);
      for (const s of ["gate", "across"]) { const id = mobOf(s); if (!id) continue; m.provoke(id, -0.12, 0); m.temper(id, { top: 0.32, itch: 0.0001 }); m.react("boo", id); }
      if (!d.fought) tell("d:none", "Some of them are booing, sir, but they're starting to pack up."); d.homeT = k.now() + k.sec(24);
      return true;
    }
    const w = who(side), l = who(other(side)), wid = mobOf(side), lid = mobOf(other(side));
    C().back(w.id, l ? l.id : null); m.stance(wid, true, true); m.temper(wid, { top: 0.34, itch: 0.0044, wait: 12 }); m.react("cheer", wid); m.hearten(wid, 0.4);
    if (lid && here(m.get(lid))) { m.stance(lid, false, false); m.provoke(lid, 0.1, 0); m.temper(lid, { top: top(other(side)), rise: 0.007, itch: 0.0044, wait: 12 }); m.react("boo", lid); tell("d:mad", The(l) + " just heard what you said, sir. They're really angry."); }
    k.prot.why = side === "gate" ? null : reason(d.gate);
    return true;
  }
  /* WHAT THEY GET FOR IT. It is signed now (the game's own order, with its price and its enemies), or it is promised, and
     city/causes.js keeps count of the days. */
  function give(w) {
    const d = D(), k = K(), m = M(), id = d ? d.pick === "across" ? d.across : d.gate : null; if (!d || !d.pick || d.pick === "none" || d.gave) return false;
    const W = C().wantsOf(id), one = w ? W.filter(function (q) { return q.id === w; })[0] : null, crowd = mobOf(d.pick), A = C().get(id); d.gave = one ? one.id : "promise";
    if (one) {
      const r = C().grant(id, one.id);
      if (r.ok) { if (crowd) { m.react("cheer", crowd); m.hearten(crowd, 0.3); } tell("d:got", r.wait ? "They're going crazy out here, sir." : "They got what they came for, sir. They're hugging each other out here."); d.homeT = k.now() + k.sec(75); return true; }
      C().promise(id, one.id); tell("d:cant", (r.why ? r.why.replace(/[.\s]*$/, ". ") : "") + "I told them they'll have to wait a few days for that one, sir."); return false;
    }
    if (W.length) { C().promise(id, W[0].id); tell("d:owe", "The " + A.low + " are going to hold you to that, sir. They want to see it in the next few days."); }
    d.homeT = k.now() + k.sec(75); return true;
  }
  // the police go at one of them, and only that one
  function clear(side) {
    const d = D(), k = K(), m = M(), id = mobOf(side), q = get(side); if (!d || !here(q)) return { ok: false, why: "They're already gone, sir." };
    const A = who(side), pen = k.pen(), gp = pen.gate, f = side === "gate" ? 1 : -1, cx = q.centroid.x, cz = q.centroid.z;
    for (const s of [-4, 0, 4]) safe(function () { m.lob(gp.x + pen.out.x * 5 + pen.along.x * f * 3, 1.7, gp.z + pen.out.z * 5 + pen.along.z * f * 3, cx + pen.out.x * s, cz + pen.out.z * s, "gas"); });
    d.clearing = { id: id, side: side, t: k.now() + k.sec(6), x: gp.x + pen.out.x * 6, z: gp.z + pen.out.z * 6 };
    if (k.prot.captain) k.say(k.prot.captain, "Masks on! Clear the " + A.low + " out of here!", "#ffd6b0", 3);
    if (!k.act("clear-protest")) k.scandal(3); C().cleared(A.id); k.gassed();
    return { ok: true, cmd: "clear" };
  }

  // ---------------------------------------------------------------- what he is asked
  const backWay = function (side) { const A = who(side); return { id: side, label: "Back " + A.short, reply: "Okay, sir. I'll get a statement out right now.", run: function () { if (pick(side)) D().forAt = K().now() + K().sec(5); } }; };
  const outWay = function () { return { id: "none", label: "Stay out", reply: "Okay, sir. I'll ask both of them to go home.", run: function () { pick("none"); } }; };
  // the three of them, as they stand in front of him: left, neither, right
  function ways() { const d = D(); return !d || d.pick || !here(get("gate")) || !here(get("across")) ? null : [backWay("gate"), outWay(), backWay("across")]; }
  function chief() { const S = CBZ.presidentStaff; if (S && S.has && !safe(function () { return S.has("chief"); }, false)) return null; const p = S && S.person ? safe(function () { return S.person("chief"); }, null) : null; return { name: p && p.name || "Chief of Staff", role: "chief" }; }
  // is he at his desk, and is nobody in there with him already (then the telephone on it rings)
  const desk = function () { const O = CBZ.presidentOffice, a = O && O.audit ? safe(function () { return O.audit(); }, null) : null; return a && a.inOffice ? (a.aide && a.aideRole === "chief" ? "chief" : a.aide || a.aideQueue ? "busy" : "free") : ""; };
  function offer(o) { const O = CBZ.presidentOffice, w = chief(); return O && O.offer && w ? safe(function () { return O.offer(Object.assign({ via: desk() === "free" ? "aide" : "phone", kind: "security", urgent: true, now: true, topic: "crowd", who: w, wait: 30 }, o)); }, null) : null; }
  function ask() {
    const d = D(), L = ways(); if (!L || d.asked) return; d.asked = true; K().prot.told.chief = true;
    offer({ id: "standoff:" + Math.floor(d.t0 * 1000), expires: 80, line: "Sir, there are two crowds outside the gate, and they hate each other. " + asks(d.gate) + " " + asks(d.across) + " Do you want to back one of them?",
      yes: L[0], also: [L[2]], no: L[1] });
  }
  function whatFor() {
    const d = D(); if (!d || !d.pick || d.pick === "none" || d.gave || d.askedFor || K().prot.speech) return; d.askedFor = true; const A = who(d.pick), W = C().wantsOf(A.id); if (!W.length) { d.gave = "none"; return; }
    const w = function (q) { return { id: q.id, label: q.label, reply: "Okay, sir. I'll tell them.", run: function () { give(q.id); } }; };
    offer({ id: "standoff:for:" + Math.floor(d.t0 * 1000), expires: 70, line: "The statement's out, sir. The " + A.low + " want to know what you're going to do for them.",
      yes: w(W[0]), also: W[1] ? [w(W[1])] : [], no: { label: "Promise later", reply: "I'll tell them it's coming, sir.", run: function () { give(null); } }, ifIgnored: function () { if (D() === d) give(null); } });
  }
  /* AT THE MICROPHONE. a: on the left, c: in the middle, b: on the right (president_public.js runGateBeat) */
  function promiseBeat() {
    const d = D(); if (!d || !d.pick || d.pick === "none" || d.gave) return null; d.askedFor = true;
    const A = who(d.pick), W = C().wantsOf(A.id), of = function (q) { return { label: q.label, say: q.say, react: "roar", run: function () { give(q.id); } }; }; if (!W.length) return null;
    return { line: "I know what you came here for.", a: of(W[0]), c: W[1] ? of(W[1]) : null, b: { label: "Promise later", say: "You're going to get what you came for. Just give me a few days.", react: "roar", run: function () { give(null); } } };
  }
  function beats() {
    const d = D(); if (!d) return null;
    if (!d.pick) {
      if (!here(get("gate")) || !here(get("across"))) return null;            // (there is one crowd now: it has its own questions)
      const of = function (side) { const A = who(side); return { label: "Back " + A.short, say: A.back, react: "roar", run: function () { pick(side); }, next: promiseBeat }; };
      return [{ line: "I can see all of you out there, and I can hear both sides.", a: of("gate"), b: of("across"),
        c: { label: "Stay out", say: "I'm not taking a side here. I want everybody to go home, and I want everybody to get there safe.", react: "boo", run: function () { pick("none"); } } }];
    }
    const p = promiseBeat(); if (p) return [p];
    if (d.pick === "none" || !here(get("gate")) && !here(get("across"))) return [];
    if (d.pick === "across" && here(get("gate"))) return null;
    return [{ line: "Thank you all for coming out.", a: { label: "Thank", say: "I won't forget who stood with me today.", react: "cheer", run: function () { const id = mobOf(d.pick); if (id) M().hearten(id, 0.2); } }, b: { label: "Send them home", say: "It's time to go home now. Take care of each other.", react: "cheer", run: function () { d.homeT = K().now(); } } }];
  }

  // ---------------------------------------------------------------- the hours of it
  // nobody stands between them and his gate any more: the same people turn round, and it is him they are here about
  function turn(side) {
    const d = D(), k = K(), P = k.prot, m = M(), id = mobOf(side), A = who(side); if (!d || d.turned || !id) return;
    if (side === "across") { if (P.mob) m.disperse(P.mob, true); P.mob = id; P.rival = null; d.gate = d.across; P.mobLine = null; }
    d.across = null; d.turned = true; P.rival = null; P.why = reason(d.gate); P.told.chief = false; P.souls = P.came = (m.get(id) || {}).size || P.came; const T = k.gateTurn();
    m.stance(id, false, false); m.turnTo(id, T); m.temper(id, { top: top("gate"), rise: 0.0026 });
    k.says("d:turn", "The " + A.low + " have the street to themselves now, sir. They've turned around, and they're looking at us."); news(A.name + " turn to face the White House", wanted(A.id));
  }
  // SOMEBODY ELSE'S GATE: he backs whoever governs with him, and if both of them do, or neither, he wants them gone
  function theirs(d) {
    const P = CBZ.politics, v = P && P.coalition ? safe(function () { return P.coalition(); }, null) : null, a = !!v && v.ids.indexOf(d.gate) >= 0, b = !!v && v.ids.indexOf(d.across) >= 0, s = a === b ? "none" : a ? "gate" : "across";
    pick(s); if (s !== "none") { d.gave = "theirs"; d.homeT = K().now() + K().sec(90); } news(s === "none" ? "President asks both crowds at the White House to go home" : "President backs the " + who(s).low + " outside the White House", s === "none" ? "" : "The " + who(other(s)).low + " are furious");
  }
  function tick(ms, T, dt) {
    const d = D(), k = K(), m = M(); if (!d) return; const P = k.prot, g = ms, r = P.rival ? m.get(P.rival) : null;
    if (d.lines && d.lines.length && !P.speech && T >= (d.lineT || 0)) { const q = d.lines.shift(); d.lineT = T + k.sec(4); k.says(q[0], q[1]); }
    if (d.forAt && T >= d.forAt) { d.forAt = 0; whatFor(); }
    if (d.clearing && T >= d.clearing.t) { const q = d.clearing; d.clearing = null; m.disperse(q.id, true, { x: q.x, z: q.z }); const w = mobOf(other(q.side)); if (w) m.react("cheer", w); }
    if (d.turned) { if ((d.tt = (d.tt || 0) - dt) <= 0) { d.tt = 1; m.temper(P.mob, { top: top("gate") }); } return; }
    if ((d.tt = (d.tt || 0) - dt) <= 0) { d.tt = 1; m.temper(P.mob, { top: top("gate") }); if (P.rival) m.temper(P.rival, { top: top("across") }); }
    const G = here(g), R = here(r);
    if (!k.home() && !d.pick && d.both && T > d.askAt + k.sec(25)) theirs(d);
    if (!d.both && G && R && g.size > g.total * 0.7 && r.size > r.total * 0.7) { d.both = true; d.askAt = T + k.sec(d.asked ? 0 : 5); }
    // (in the office she comes in and shows it to him from the balcony: city/president_show.js. Otherwise, and if he would not look, she asks)
    if (d.both && !d.pick && !d.asked && T >= d.askAt && k.home() && !P.speech) { const SH = CBZ.presidentShow, s = SH && SH.state ? SH.state() : null; d.askAt = T + k.sec(3);
      if (s && (s.ph || s.wait)) { /* she is on her way in, or he is out there with her */ }
      else if (!d.shown && SH && SH.start && desk()) { if (SH.start(true)) d.shown = true; else if ((d.tries = (d.tries || 0) + (desk() === "chief" ? 1 : 5)) > 26) d.shown = true; }      // (somebody is in there with him: a quarter of a minute at the door, a minute when it is the Chief himself, who tells him when he is through)
      else ask(); }
    if (G && R && d.both) k.peace(g, r, dt, who("gate"), who("across"));
    if (G && R && g.fighting && !d.fought) {
      d.fought = true; d.lines = null; const A = who("gate"), B = who("across");
      if (!k.asks("between", The(A) + " and the " + B.low + " are fighting each other, sir! " + (P.wallLost ? "I can send another squad in between them." : "Do you want us to get in between them?"), "Split them", "Let them fight", function (yes) { if (yes && !k.order("between").ok) k.says("nomen", "I can't get anybody in there, sir. There's no way through."); })) k.says("clash", The(A) + " and the " + B.low + " are fighting each other, sir! It's all over the street!");
      k.shock(d.pick ? -1 : -0.6); if (d.pick && d.pick !== "none") k.why("clash", "the people hurt outside the White House", 0.35);
    }
    if (G && R && g.apart) { if (!d.apartT) d.apartT = T; } else d.apartT = 0;
    if (d.fought && G !== R && !d.over) {
      d.over = true; const won = G ? "gate" : "across", W = who(won), L = who(other(won)); d.homeT = 0;
      k.says("d:won", "The " + L.low + " ran, sir. The " + W.low + " have the street. There are a lot of people hurt out here."); k.shock(-0.8);
      if (d.pick === won) k.why("beaten:" + L.id, "the " + L.low + " who got beaten up", 0.4);
    }
    // one of them is gone. His own go home happy; anybody else is here for him now
    if (G !== R) {
      const left = G ? "gate" : "across";
      if (d.pick === left || d.pick === "none") { if (!d.homeT) d.homeT = T + k.sec(50); }
      else { turn(left); return; }
    }
    // kept apart for a while with nothing more to shout about: whoever he turned down leaves first
    if (d.pick && d.pick !== "none" && G && R && d.apartT && T - d.apartT > k.sec(70) && !g.fighting) { const l = mobOf(other(d.pick)); d.apartT = 0; if (other(d.pick) === "across") m.disperse(l, false); else { m.disperse(l, false); } k.says("d:leave", "The " + who(other(d.pick)).low + " are giving up, sir. They're going home."); }
    if (d.homeT && T >= d.homeT && !(G && R && g.fighting) && !(d.pick !== "none" && G && R)) { if (R) m.disperse(P.rival, false); d.done = true; k.end("end"); }
  }
  // the crowd at the gate has gone and the other one is still in the street (president_public.js, before it calls it a day)
  function heir() { const d = D(), r = d && !d.turned && !d.done ? get("across") : null; if (!r || !here(r)) return false; if (d.pick === "across" || d.pick === "none") { M().disperse(mobOf("across"), false); return false; } turn("across"); return true; }

  /* AN ORDER HAS ITS PEOPLE TOO. When a crowd has shouted about something he did for a while, whoever likes it best turns out
     for it, under their own name (causes.js keepers): the curfew has its blackshirts, the war its nationalists. */
  function keep() {
    const k = K(), P = k.prot, W = C() ? C().keepers(P.why, k.crisis()) : null; if (!W || P.duel) return null;
    const n = Math.round(clamp(C().souls(W.id), (P.souls || 2000) * 0.45, (P.souls || 2000) * 1.2)), at = k.across(n); if (!at) return null;
    const id = M().form(spec(W.id, { at: at, side: "supporters", size: n, signs: W.signs, warm: true, secs: 95, first: 30, itch: 0.0044, top: 0.5 })); if (!id) return null;
    const A = C().get(W.id); k.came(id, n, A, W.what); return id;
  }

  CBZ.standoff = { start: start, due: due, keepNext: keepNext, soon: soon, tick: tick, pick: pick, give: give, clear: clear, beats: beats, ways: ways, keep: keep, heir: heir, reason: reason, spec: spec, asks: asks,
    on: function () { return !!D(); }, side: function (s) { return who(s); }, names: function () { const d = D(); return d && d.across ? [who("gate"), who("across")] : null; },
    state: function () { const d = D(); return d ? Object.assign({}, d, { left: get("gate"), right: get("across") }) : null; }, _next: function (v) { if (v != null) { next = v; of = K().prot.pres; } return next; } };
})();

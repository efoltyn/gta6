/* ============================================================
   city/packet.js: THE HUSTLER'S FIRST PACKET, and that of a life drawn at random. (Gang City)

   Read as the Hustler: three parcels for a hundred and ninety dollars, "the man at the
   pawnbroker's pays better", and from the second day on the same three parcels. The
   selling, the regulars, the trap house, the crews and their corners all stood there,
   and no step led from the one to the other.

     THE TEN       the day after his three parcels the errand man has something bigger:
                   ten packets, on credit. He sells them to people, with the word that is
                   on them already (Sell). Half of it goes back the same evening
     NOT BROUGHT   and the man who collects comes for it (city/firstpeople.js): once with
                   words, then not
     TWICE         and he is told where the packets come from, and whose corner this is
     THE CREW'S    sends one man to him, to talk: work for us, or a third, or it is a
                   short street. What comes of it is what there was (city/playergang.js,
                   city/racket.js)

   Saved with the life (w.packet).
   API  CBZ.packet { words(p, m): what can be said to him about it (firstpeople.js), hail(m), state() }
   Flag: CONFIG.PACKET (?cfg_PACKET=0)
   LOAD: after city/firstpeople.js (its people), careers.js, economy.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.packet) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.PACKET == null) CFG.PACKET = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; };
  const WHAT = "Weed", TEN = 10, DUES = 100, MINE = { hustler: 1, random: 1 };                  // (and whoever began as nobody in particular)
  /* { since: the day his three were done, ask, no: the day he said no, out: { day, owe, told }, paid: times, last: the day of the last ten, late: times,
       knows, man: the day somebody comes, gid, end: "in" | "third" | "mine" } */
  function book() { const w = K.ledger(); return CFG.PACKET !== false && w && w.originPlayed && MINE[w.origin] && !CBZ.frontier && CBZ.cityEcon ? w.packet || (w.packet = {}) : null; }
  const has = function () { return (g.cityInv && g.cityInv[WHAT]) | 0; }, cash = function () { return Math.floor(g.cash || 0); };
  const price = function () { const E = CBZ.cityEcon; return Math.max(20, Math.round((E.streetPrice ? K.safe(function () { return E.streetPrice(WHAT); }, 60) : 60) / 5) * 5); };
  const up1 = function (s) { return s.replace(/^./, function (c) { return c.toUpperCase(); }); };
  const nameOf = function (l) { return String(l && l.building && l.building.name || "").trim(); };
  const pin = function (lot, label) { const w = lot && K.doorway(lot), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, label); }, 0); };
  const man = function () { const w = K.ledger(); return w && w.first && w.first.man || null; };

  /* ---- WHOSE CORNER, AND WHERE IT COMES FROM */
  function crew(m) { let b = null, bd = 420; for (const c of CBZ.cityGangs || []) { if (!c || c.id === "player" || c.wiped) continue; for (const l of c.turf || []) { const d = Math.hypot(l.cx - m.x, l.cz - m.z); if (d < bd) { bd = d; b = c; } } } return b; }
  function trap(m) { const a = A(); let b = null, bd = 1e9; for (const l of (a && a.lots) || []) { if (!l || l.demolished || l.kind !== "drugs" || !K.doorway(l)) continue; const d = Math.hypot(l.cx - m.x, l.cz - m.z); if (d < bd) { bd = d; b = l; } } return b; }
  const short = function (c) { return String(c && c.name || "them").replace(/^the /i, ""); };

  /* ---- WHAT IS SAID TO HIM */
  const open = function (B) { return !B.out && B.since != null && day() > B.since && B.last !== day() && B.no !== day() && !(K.ledger().first && K.ledger().first.owed && K.ledger().first.owed.kept); };
  function words(p, m) {
    const B = book(); if (!B || !p || !m) return null; const say = function (l, t) { K.say(p, l, t); };
    if (B.out) {
      const L = [], owe = B.out.owe;
      if (cash() >= owe) L.push({ id: "pack-half", label: "Your half, " + money(owe), fn: function () { half(B, m, say); } });
      else L.push({ id: "pack-wait", label: "I'm not done yet", fn: function () { say(hour() >= 19 ? "Then hurry. They count at midnight." : "The day's long. Don't come without it.", 3.4); } });
      if (has() >= TEN) L.push({ id: "pack-back", label: "Take them back", fn: function () { if (!CBZ.cityEcon.take(WHAT, TEN)) return; B.out = null; B.last = day(); K.save(); say("All ten. All right. Not everybody can.", 3.4); } });
      return { only: true, set: L };
    }
    if (!open(B)) return null;
    if (B.ask !== day()) return { set: [{ id: "pack-more", label: B.paid ? "Ten more" : "Anything bigger?", fn: function () { B.ask = day(); K.save(); say(B.paid ? "Same as before. Half's mine, tonight." : "Ten packets. People give you " + money(price()) + " for one. Half's mine, tonight.", 5); } }] };
    return { only: true, set: [{ id: "pack-yes", label: "Give me the ten", fn: function () { takes(B, say); } }, { id: "pack-no", label: "Not me", fn: function () { B.no = day(); K.save(); say("Then parcels. Parcels are honest.", 3); } }] };
  }
  function takes(B, say) {
    if (CBZ.cityEcon.add(WHAT, TEN) === false) { say("Your pockets are full. Come back with room in them.", 3.2); return; }
    B.out = { day: day(), owe: Math.round(price() * TEN / 20) * 10 }; B.last = day(); g.career = "dealer"; if (CBZ.sfx) CBZ.sfx("pickup"); K.save();
    say(B.paid ? "You know how it goes." : "Ask people. Not the ones who look at your shoes: they're police.", 4.4);
  }
  function half(B, m, say) {
    const n = B.out.owe; if (!CBZ.city.spend(n)) return; B.out = null; B.paid = (B.paid | 0) + 1; if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.city.addRespect) CBZ.city.addRespect(5); K.save();
    if (B.paid === 2 && !B.knows) {
      const t = trap(m), c = crew(m); B.knows = 1; B.gid = c ? c.id : null; B.man = c ? day() + 1 : null; K.save(); say(t ? "You don't need me. They come from " + nameOf(t) + "." : "You don't need me any more, you know.", 4);
      if (t) pin(t, nameOf(t)); if (c) setTimeout(function () { if (!K.gone(pOf())) K.say(pOf(), "This corner's the " + short(c) + "'. I pay them. They've seen you.", 4.4); }, 4600); return;
    }
    say(B.paid === 1 ? up1(short_(n)) + ". You're quick. Tomorrow, ten more." : "Good. Tomorrow.", 3.6);
  }
  const short_ = function (n) { return n === 300 ? "three hundred" : n % 100 === 0 && n < 1000 ? K.num(n / 100) + " hundred" : money(n); };
  let WHO = null; const pOf = function () { return WHO; };
  // how he calls him over, when there is this between them
  function hail(m, p) { WHO = p || WHO; const B = book(); if (!B) return ""; if (B.out) return B.out.day === day() && hour() < 19 ? "How's it going? Any left?" : "You've got something for me."; return open(B) && !B.paid && B.ask == null ? "You're good on your feet. I've got something bigger." : ""; }

  /* ---- THE EVENING, AND THE MAN THEY SEND */
  function turns(B) {
    const m = man(), w = K.ledger(); if (B.since == null) { if (m && m.all >= 3) { B.since = day(); K.save(); } return; }
    if (!B.out) return; const who = m && m.name || "The corner";
    if (B.out.day === day()) { if (hour() >= 20 && hour() < 24 && !B.out.told && K.free()) { B.out.told = 1; K.save(); if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: who, text: "It's getting late. " + money(B.out.owe) + ". I'm still here.", priority: 2 }); }, 0); if (m && CBZ.fullMap && CBZ.fullMap.setWaypoint) K.safe(function () { CBZ.fullMap.setWaypoint(m.x, m.z, K.first(who)); }, 0); } return; }
    // a night has gone by: it is not his money any more
    const n = B.out.owe, F = w.first || (w.first = {}), was = F.owed; B.out = null; B.late = (B.late | 0) + 1; B.no = day(); g.cityDebt = (g.cityDebt || 0) + n;
    F.owed = { k: "shark", day: day() - 1, n: 1, strikes: 0, sent: was ? was.sent | 0 : 0, kept: n }; K.save(); if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: who, text: "You didn't come. It wasn't only mine. They've sent somebody.", priority: 2 }); }, 0); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  let S = null, lived = 0;                                                // { p, c, ph, t, go, more }
  const gang = function (id) { return CBZ.cityGangById ? CBZ.cityGangById(id) : (CBZ.cityGangs || []).filter(function (c) { return c.id === id; })[0] || null; };
  function sent(B, d) {
    if (!S) {
      if (B.man == null || day() < B.man || hour() < 10.5 || hour() > 22 || lived < 45 || !K.free() || !K.outside() || B.out && hour() > 20) return; const c = gang(B.gid), p0 = P().pos; if (!c || c.wiped) { B.man = null; return; }
      const q = K.spot({ x: p0.x, y: p0.y || 0, z: p0.z }, 22, 42, day() * 2.1), p = q && K.person(q, { k: "crewman", seed: "crewman:" + c.id + ":" + day(), outfit: "gang:" + c.id, aggr: 0.7, hp: 140 }); if (!p) return; K.keys(p); S = { p: p, c: c, ph: "come", t: 0, go: 0 }; return;
    }
    const p = S.p, me = P(), D = hyp(p.pos, me.pos); S.t += d; if (K.gone(p)) { if (p.dead) { B.man = day() + 1; B.end = "mine"; if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(S.c.id, 0.4); K.save(); } S = null; return; }
    if (K.upset(p)) { if (S.t > 60) S = null; return; }
    if (S.ph === "come") { if (D > 95 || S.t > 80) { K.off(p); S = null; return; } if (D < 2.6 && K.free()) { K.stand(p, me.pos); K.say(p, B.end === "third" ? "It's been a week." : "You're selling on our ground.", 3); S.ph = "ask0"; S.t = 0; return; } if ((S.go -= d) <= 0) { S.go = 0.6; CBZ.cityErrand.go(p, me.pos.x, me.pos.z); } return; }
    K.stand(p, me.pos); if (S.ph === "ask0" && S.t > 3) { S.ph = "ask"; S.t = 0; K.say(p, B.end === "third" ? money(DUES) + "." : "Somebody says you pay on time. That's rare.", 3.4); return; }
    if (S.ph === "ask" && (D > 12 || S.t > 40)) { K.say(p, "We'll talk. You're easy to find.", 3); B.man = day() + 1; K.save(); S.ph = "bye"; S.t = 0; }
    if (S.ph === "bye" && S.t > 3.4) { if (S.more) { K.say(p, S.more, 4.4); S.more = null; S.t = 0; return; } K.off(p); S = null; }
  }
  const bye = function (l, more) { K.say(S.p, l, 3.8); S.more = more || null; S.ph = "bye"; S.t = 0; };
  K.TALKS.push({ who: function () { return S && S.ph === "ask" && K.free() && K.level(S.p) && hyp(S.p.pos, P().pos) < 5 ? S.p : null; }, name: function () { return short(S.c); }, set: function () {
    const B = book(), c = S.c, L = []; if (!B) return L; const no = { id: "crew-no", label: "It's my corner", fn: function () { const p = S.p; B.end = "mine"; B.man = null; K.save(); K.say(p, "Then it's a short street.", 2.6); if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.5); S.ph = "gone"; setTimeout(function () { if (!K.gone(p)) K.fights(p, true); }, 1500); S = null; } };
    if (!S.asked && B.end !== "third") return [{ id: "crew-what", label: "What do you want?", fn: function () { S.asked = 1; S.t = 0; K.say(S.p, "Work for us, and it's yours. Or a third of it's ours.", 4.4); } }, no];
    if (CBZ.cityProspectGang) L.push({ id: "crew-in", label: "I'll work for you", fn: function () { B.end = "in"; B.man = null; K.save(); const ok = K.safe(function () { return CBZ.cityProspectGang(c); }, false); bye(ok === false ? "Not today. Ask one of us when you mean it." : "Then come round. Do what they ask you.", "And knock on a few doors. A shop pays to be left alone."); } });
    if (cash() >= DUES) L.push({ id: "crew-third", label: "Here's " + money(DUES), fn: function () { if (!CBZ.city.spend(DUES)) return; S.p.cash = (S.p.cash | 0) + DUES; B.end = "third"; B.man = day() + 7; if (CBZ.sfx) CBZ.sfx("coin"); K.save(); bye("Good. Nobody touches you here for a week.", "The shops pay us, too. That's where the money is."); } }); else L.push({ id: "crew-poor", label: "I haven't got it", fn: function () { B.man = day() + 1; K.save(); bye("Tomorrow, then."); } });
    L.push(no); return L;
  } });

  let acc = 0, WAS = null;
  CBZ.onUpdate(46.73, function (dt) {
    if (CFG.PACKET === false || g.mode !== "city" || CBZ.frontier) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; S = null; WHO = null; lived = 0; } if (g.state !== "playing" || !w || !MINE[w.origin]) return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || P().dead || !CBZ.cityErrand) return; const B = book(); if (!B) return; turns(B); sent(B, d);
  });
  CBZ.packet = { words: words, hail: hail, state: function () { const B = book(); return B ? Object.assign({ has: has(), there: S ? S.ph : "" }, B) : null; } };
})();

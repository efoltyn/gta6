/* ============================================================
   city/fare.js: YESTERDAY'S FARE. (the Captain, Gang City)

   Read as the Captain: a charter, a cargo, a day's fishing, a wreck, and all of it there
   at any hour of any day. The work was good and none of it was tomorrow.

     THE FIRST FARE  he lands says on the quay: the same place, tomorrow at six. He will
                     have something with him, and pays double
     AT SIX          the mate says it is time. Not there by half past nine, and it is in the
                     paper what became of him
     ON THE QUAY     he stands at the edge with a case, and two men come running
     ASHORE          he says what is in it, or does not; the next morning the Herald does
     HIS FRIENDS     every second day after that somebody stands on a quay at six who
                     would rather not be seen on the road. Not all of them are followed

   The voyage itself is captain.js's charter. Saved with the life (w.fare).
   API  CBZ.fare (city/captain.js asks)
     offer(docks)          the table's charter today is this one: { from, to, name, fare, fetch } | null
     tick(voyage, boat, d) while it is under way: he, and who is after him
     ashore(voyage, off)   somebody has been landed
     lost(voyage)          it came to nothing
     state()
   Flag: CONFIG.FARE (?cfg_FARE=0)
   LOAD: after city/firstpeople.js (its people); captain.js asks at run time
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.fare) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.FARE == null) CFG.FARE = true;
  const day = K.day, hour = K.hour, hyp = K.hyp, P = function () { return CBZ.player; }, E = function () { return CBZ.cityErrand; }, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const SIX = 18, FROM = 15.5, TILL = 21.5, MOST = 3600;
  /* { k: how many of them so far, day: the day he waits, at: the quay's name, name, g, age, wears, fare, chased: 1, asked: day, no, how: "safe" | "lost" | "left", paper: the day it is printed } */
  function book() { const w = K.ledger(); return CFG.FARE !== false && w && w.originPlayed && w.origin === "captain" && !CBZ.frontier ? w.fare || (w.fare = { k: 0 }) : null; }
  const due = function (B) { return !!(B && B.day != null && B.day === day() && !B.how && !B.no); }, ST = function () { return CBZ.captainState ? K.safe(CBZ.captainState, null) : null; };
  const first = function (B) { return K.first(B.name || "") || (B.g === "f" ? "her" : "him"); };
  const news = function (text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "news", from: "The Herald", text: text, priority: 2 }); }, 0); };
  let DOCKS = [];
  const dock = function (n) { for (const d of DOCKS) if (d.name === n) return d; return null; };

  function offer(ds) {
    DOCKS = ds || DOCKS; const B = book(); if (!due(B) || hour() < FROM || hour() > TILL) return null; const from = dock(B.at); if (!from) return null;
    const W = DOCKS.filter(function (d) { return d.walk && d !== from; }); if (!W.length) return null; const to = W[Math.floor(H(B.k, 3, 0x7c1) * W.length) % W.length]; return { from: from, to: to, name: B.name, fare: B.fare, fetch: true };
  }

  /* ---- ON THE QUAY */
  let AFTER = [];                                                          // who is after him: { p, t, on }
  function tick(v, boat, d) {
    const B = book(), q = v.from && (v.from.quay || v.from); if (!B || !q || !boat || !boat.pos) return; const D = Math.hypot(boat.pos.x - q.x, boat.pos.z - q.z);
    if (!v.ped) {
      if (D > 260) return; let at = { x: q.x, y: K.floor(q.x, q.z), z: q.z };
      // (he stands there before one can see a man at that distance; whoever looks at the place all the way in finds him coming
      //  round a corner, and captain.js walks him to the edge)
      if (!K.unseen(at)) { if (D > 135) return; at = K.spot(at, 14, 36, (v.look = (v.look || 0) + 0.7)); if (!at) return; }
      const p = K.person(at, { k: "fare", seed: "fare:" + B.k + ":" + B.name, name: B.name, gender: B.g, age: B.age, outfit: B.wears, aggr: 0.1, hp: 230, wealth: 0.6 }); if (!p) return; p.nameKnown = true; v.ped = p; K.stand(p, boat.pos); if (p.char && K.parcel) K.parcel(p.char); return;
    }
    if (v.ped.dead) return; const st = v.m && v.m.stageId ? v.m.stageId() : null;
    // they have waited for a boat to come in
    if (B.chased && !v.seen && st === "board" && D < 30) {
      v.seen = 1; for (let i = 0; i < 2; i++) { const s = K.spot({ x: q.x, y: K.floor(q.x, q.z), z: q.z }, 24, 46, 1.7 + i * 2.6 + B.k), p = s && K.person(s, { k: "after" + i, seed: "after:" + B.k + ":" + i, outfit: "leather", aggr: 0.85, hp: 130 }); if (p) AFTER.push({ p: p, t: 0, on: 0 }); }
      if (AFTER.length) { K.say(v.ped, "Those two. Go. Go!", 2.6); }
    }
    for (let i = AFTER.length - 1; i >= 0; i--) {
      const a = AFTER[i], p = a.p; if (K.gone(p) || p.ko > 0) { AFTER.splice(i, 1); continue; } a.t += d; const m = v.aboard ? boat : v.ped, r = Math.hypot(p.pos.x - m.pos.x, p.pos.z - m.pos.z);
      if (!a.on && r < 17) { a.on = 1; if (!i) K.say(p, "That's him! On the boat!", 2.4); K.fights(p, true); if (!v.aboard) p.rage = v.ped; }           // (him first; whoever takes him away after that)
      else if (a.on && v.aboard && p.rage === v.ped) K.fights(p, true);
      else if (!a.on && (a.go = (a.go || 0) - d) <= 0) { a.go = 0.7; E().go(p, q.x, q.z, true); }
      if (r > 95) { if (p.rage) { p.rage = null; p.state = "walk"; } K.off(p); AFTER.splice(i, 1); }
    }
  }

  /* ---- ASHORE */
  function wait(B, k, at, who) { B.k = k; B.day = day() + (k > 1 ? 2 : 1); B.at = at; B.no = 0; B.how = null; B.asked = -1; B.name = who.name; B.g = who.g; B.age = who.age; B.wears = who.wears; B.fare = Math.min(MOST, who.fare); B.chased = k === 1 || H(k, 5, 0x7c2) < 0.55 ? 1 : 0; K.save(); }
  const TELL = ["Names. Who was paid, and by which ship.", "My mother's silver. And the paper that says it's mine.", "Nothing. It's what they think is in it.", "The other half of a map. Don't laugh."];
  let LAND = null;                                                         // { p, t, B }
  function ashore(v, off) {
    const B = book(), p = v && v.ped, to = off && off.to; if (!B || !p || p.dead || !to || !to.walk) return; if (p.char && v.fetch && K.parcel) K.parcel(null);
    if (v.fetch) { B.how = "safe"; B.paper = B.k === 1 ? day() + 1 : null; LAND = { p: p, t: 0, end: 1 }; K.keys(p); K.stand(p, P().pos); setTimeout(function () { if (!K.gone(p)) K.say(p, "You never saw a case, did you?", 3.4); }, 3800); K.save(); return; }
    if (B.k) return;
    // the first of them all
    wait(B, 1, to.name, { name: p.name || "Aldo Reyes", g: p.gender === "f" ? "f" : "m", age: p.age || 44, wears: p.outfit && p.outfit.id || "suit", fare: Math.max(700, Math.round((off.fare || 400) * 2 / 50) * 50) });
    K.stand(p, P().pos); setTimeout(function () { if (!K.gone(p)) K.say(p, "Same quay, tomorrow at six.", 3.2); }, 3800); setTimeout(function () { if (!K.gone(p)) K.say(p, "I'll have something with me. I pay double.", 3.6); if (!K.gone(p)) K.off(p); }, 7600);
  }
  K.TALKS.push({ who: function () { const p = LAND && LAND.end && LAND.t > 4.5 ? LAND.p : null; return p && !K.gone(p) && K.free() && hyp(p.pos, P().pos) < 16 ? p : null; }, name: function () { return K.first(LAND.p.name); }, set: function () { const B = book(), end = function (l) { const p = LAND.p; LAND = null; K.say(p, l, 4); setTimeout(function () { if (!K.gone(p)) K.off(p); }, 4600); }; return [{ id: "fare-what", label: "What's in it?", fn: function () { end(TELL[((B ? B.k : 1) - 1) % TELL.length]); } }, { id: "fare-none", label: "What case?", fn: function () { end("That's right."); if (CBZ.city.addRespect) CBZ.city.addRespect(5); } }]; } });
  function lost(v) { const B = book(); if (!B || !v || !v.fetch || B.how) return; B.how = "lost"; B.paper = day() + 1; K.save(); if (K.parcel) K.parcel(null); }

  /* ---- THE DAY */
  let lived = 0, acc = 0, WAS = null;
  function turns(B) {
    if (!DOCKS.length && CBZ.captainDocks) DOCKS = K.safe(CBZ.captainDocks, []);
    const s = ST(), h = hour();
    if (B.paper != null && day() >= B.paper && h >= 8) { const l = B.how === "safe" ? "The harbour's books are in our hands. Eleven names, two of them policemen. Pages two to six." : "A man was taken out of the water off " + String(B.at || "the harbour") + ". There was a chain on his wrist, and nothing on the chain."; B.paper = null; K.save(); if (B.g === "f") news(l.replace("A man", "A woman").replace(/ his /g, " her ")); else news(l); return; }
    // the next one: a friend of the last
    if (B.how === "safe" && B.paper == null && B.day != null && day() > B.day && DOCKS.length) { const W = DOCKS.filter(function (d) { return d.walk; }), k = B.k + 1; if (W.length) { const sex = H(k, 1, 0x7c3) < 0.5 ? "f" : "m", nm = CBZ.cityMintName && CBZ.seedStream ? K.safe(function () { return CBZ.cityMintName(CBZ.seedStream("fare:" + k), sex); }, "") : ""; wait(B, k, W[Math.floor(H(k, 2, 0x7c3) * W.length) % W.length].name, { name: nm || (sex === "f" ? "Vera Lind" : "Milan Kos"), g: sex, age: 26 + Math.floor(H(k, 4, 0x7c3) * 40), wears: sex === "f" ? "blouse" : "suit", fare: 900 + 100 * Math.floor(H(k, 6, 0x7c3) * 12) }); B.day = day() + 1; K.save(); } return; }
    if (B.day == null || B.how) return;
    if (day() > B.day || day() === B.day && h > TILL && !(s && s.voyage && s.voyage.fetch)) { B.how = "left"; B.paper = B.day + 1; K.save(); return; }
    if (!due(B) || h < FROM || B.asked === day() || !s || s.voyage || !K.free()) return;
    // the mate has not forgotten
    const m = s.mate, UI = CBZ.campaignUI, at = B.at, who = B.k === 1 ? "That man from yesterday".replace("man", B.g === "f" ? "woman" : "man") : "One of his friends"; B.asked = day(); K.save();
    if (m && s.aboard && UI && UI.say) { const r = UI.say(m, (h < SIX - 0.5 ? "Six o'clock, skipper. " : "It's six, skipper. ") + who + ", at " + at + ". Do we go?", [{ id: "yes", label: "We go" }, { id: "no", label: "Not for that" }], { actor: m, cinematic: true, timeout: 18 }); if (r && r.then) r.then(function (c) { if (c === "yes") { if (CBZ.captainFetch) CBZ.captainFetch(); } else if (c === "no") { const Q = book(); if (Q) { Q.no = 1; Q.how = "left"; Q.paper = Q.day + 1; K.save(); } if (CBZ.speech) CBZ.speech.say(m, "All right. He'll find somebody. Or he won't.", { secs: 3.4, force: true }); } }); }
    else if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: m && m.name || "The mate", text: "Six o'clock, " + at + ". " + who + ". She's ready when you are.", priority: 2 }); }, 0);
  }
  CBZ.onUpdate(46.69, function (dt) {
    if (CFG.FARE === false || g.mode !== "city" || CBZ.frontier) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; AFTER = []; LAND = null; lived = 0; } if (g.state !== "playing" || !w || w.origin !== "captain") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (LAND) { LAND.t += d; if (K.gone(LAND.p) || LAND.t > 40) { if (!K.gone(LAND.p)) K.off(LAND.p); LAND = null; } } const B = book(); if (!B || !P() || P().dead || lived < 10) return; turns(B);
  });
  CBZ.fare = { offer: offer, tick: tick, ashore: ashore, lost: lost, docks: function (ds) { DOCKS = ds || DOCKS; }, state: function () { const B = book(); return B ? Object.assign({ after: AFTER.length }, B) : null; } };
})();

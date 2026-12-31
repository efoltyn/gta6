/* ============================================================
   city/payback.js: THE MARKED MAN AND WHO PAID. (Gang City)

   Read as the Marked man: a quarter of a million on his head, twelve who try, and then
   a voice says it is off. After that he was a man in a suit with nothing to do, in a
   city that had stopped looking at him. Nobody had told him who, or why.

     WHO PAID       Leonard Krall has lunch before the casino, two men with him. Shoot
                    him; take what he has on him and forget it; or stand there with a gun
                    in your hand and ask who sold him your picture
     WHO SOLD IT    Conrad Thiele, before the tower in the evening. He sells faces, out
                    of a case. If Krall is dead or paid you, he knows that you are coming
     TILL THEN      somebody a day has not heard that it is off
     WHO TOOK IT    Ines, who has been on his telephone since the first minute. She wants
                    to be seen now. She gave them an old one. And she has work: the same
                    files the Hitman gets (city/hitman.js), out of her hand

   Saved with the life (w.payer). Four looks a second, and only near those doors.
   API  CBZ.payback { off(): the last of them is down (city/firstpeople.js), state() }
   Flag: CONFIG.PAYBACK (?cfg_PAYBACK=0)
   LOAD: after city/firstpeople.js (its people)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.payback) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.PAYBACK == null) CFG.PAYBACK = true;
  const day = K.day, hour = K.hour, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; };
  const KRALL = "Leonard Krall", THIELE = "Conrad Thiele", HUSH = 15000, THERE = 95;
  const post = function (from, text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); }, 0); };
  const pin = function (lot, label) { const w = lot && K.doorway(lot), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, label); }, 0); };
  const gun = function () { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); };
  // (past midnight it is still the same evening: the sun's day turns at six)
  const late = function () { const h = hour(); return h < 6 ? h + 24 : h; };

  /* { n: 0 not off yet | 1 Krall | 2 Thiele | 3 Ines writes | 4 she has work, at: when it was called off (days), krall: "dead" | "paid" | "talked",
       thiele: "dead" | "gave", asked, kase: "hers" | "his", ines: "dead" | "in" | "out", stray: the last day one came, jobs } */
  function book() { const w = K.ledger(); return CFG.PAYBACK !== false && w && w.originPlayed && w.origin === "wick" && !K.away() ? w.payer || (w.payer = { n: 0 }) : null; }

  /* ---- WHERE: the same doors every time */
  let AD = null;
  function places() {
    const a = A(); if (!a) return null; if (AD && AD.a === a) return AD; const p = P().pos, mt = CBZ.cityMegaTower && CBZ.cityMegaTower(), M = CBZ.cityFindMotelLot ? K.safe(CBZ.cityFindMotelLot, null) : null, from = M || { cx: p.x, cz: p.z };
    const near = function (kind) { let b = null, bd = 1e9; for (const l of a.lots || []) { if (!l || l.demolished || l.kind !== kind || !l.building || !l.building.door || !K.beside(l)) continue; const d = Math.hypot(l.cx - from.cx, l.cz - from.cz); if (d < bd) { bd = d; b = l; } } return b; };
    const lunch = near("casino") || near("restaurant") || near("food") || near("bar"), tower = mt && mt.lot && mt.lot.building && mt.lot.building.door ? mt.lot : near("bank"); if (!lunch || !tower) return null;
    return (AD = { a: a, lunch: lunch, tower: tower, motel: M && K.doorway(M) ? M : near("bar") || lunch });
  }
  const name = function (l) { return String(l && l.building && l.building.name || "").trim() || "the usual place"; };
  function told(B) {
    const D = places(); if (!D) return;
    if (B.n === 1) { post("Ines", "I got it called off, and I know who paid for it. " + KRALL + ". He has lunch at " + name(D.lunch) + " from noon to three. " + (hour() > 14.5 ? "Tomorrow, then. " : "") + "He doesn't know that we know."); pin(D.lunch, KRALL); }
    if (B.n === 2) {
      const at = name(D.tower) + ", outside, after eight";
      post("Ines", B.krall === "talked" ? THIELE + ", then. " + at + ". He doesn't know you're coming." : B.krall === "paid" ? "You took his money? Fine, he'll leave you alone. He got your picture from " + THIELE + ". " + at + ". Krall probably warned him." : "Krall's dead. It's all over the news. He got your picture from " + THIELE + ". " + at + ". He's probably heard."); pin(D.tower, THIELE);
    }
  }

  /* ---- THE MEN WHO STAND BESIDE THEM */
  const MEN = [];
  function beside(p, n, who) { for (let i = 0; i < n; i++) { const s = i % 2 ? -1 : 1, f = p.group && p.group.rotation ? p.group.rotation.y : 0, r = 1.5 + (i >> 1) * 1.1, w = K.person({ x: p.pos.x + Math.cos(f) * r * s, y: p.pos.y || 0, z: p.pos.z - Math.sin(f) * r * s }, { k: who + i, seed: who + i, outfit: i % 2 ? "collector" : "henchman", aggr: 0.85, hp: 140 }); if (w) { MEN.push({ p: w, who: who, dx: Math.cos(f) * r * s, dz: -Math.sin(f) * r * s }); K.stand(w, null); } } }
  const up = function (who) { return MEN.filter(function (m) { return m.who === who && !K.gone(m.p) && !(m.p.ko > 0); }); };
  function sicced(who) { for (const m of up(who)) if (!m.p.rage) K.fights(m.p, true); }
  function guards() {
    for (let i = MEN.length - 1; i >= 0; i--) { const m = MEN[i], b = CO.men[m.who]; if (K.gone(m.p)) { MEN.splice(i, 1); continue; } if (K.upset(m.p)) { sicced(m.who); continue; } if (!b) { if (!m.p.rage) { K.off(m.p); MEN.splice(i, 1); } continue; } if (K.upset(b.p) || b.p.ko > 0) sicced(m.who); }
  }

  /* ---- WHAT BECOMES OF IT */
  function done(B, k, how, wait) { if (B[k]) return; B[k] = how; B.n++; B.tell = 1; B.wait = wait || 5; K.save(); }
  function gave(B) { done(B, "thiele", "gave", 8); B.kase = "his"; if (CBZ.sfx) CBZ.sfx("pickup"); quiet(B); }
  // nobody has his face any more
  function quiet(B) { const w = K.ledger(), Q = w.first && w.first.price; if (Q && Q.late) w.first.price = null; B.clean = day(); if (CBZ.city.addRespect) CBZ.city.addRespect(30); K.save(); }

  const CO = K.company({
    krall: { name: KRALL, g: "m", age: 58, wears: "suit", tough: 1, near: THERE, here: function () { const B = book(); return !!B && B.n === 1 && hour() >= 12 && hour() < 15.2; }, at: function () { const D = places(); return D ? K.beside(D.lunch) : null; },
      came: function (p) { beside(p, 2, "krall"); }, says: function () { return gun() ? ["Easy, easy. Nobody do anything stupid. ... It's you.", "It was just business. I called it off."] : ["It's you. ... Look, it was just business.", "I called it off. You cost me a lot of money."]; },
      down: function (p) { const B = book(); if (B && B.n === 1) done(B, "krall", "dead", 40); },
      ask: function () { const B = book(); if (!B || B.krall) return []; return [
        ["Ask who", "", function (m) { if (!gun()) { m.used["Ask who"] = 0; return ["Why would I tell you? You don't even have a gun."]; } done(B, "krall", "talked", 6); return ["His name's Conrad Thiele. He sells pictures of people.", "He's outside the tower after eight. Now put that away."]; }],
        ["Take bribe", "", function () { CBZ.city.addCash(HUSH); if (CBZ.sfx) CBZ.sfx("coin"); done(B, "krall", "paid", 9); return ["Here's fifteen thousand. It's all I have on me.", "You can count it somewhere else."]; }],
        ["Attack", "Yeah, that's what I figured. Boys, get him.", function () { setTimeout(function () { sicced("krall"); }, 900); }]]; } },
    thiele: { name: THIELE, g: "m", age: 41, wears: "leather", tough: 1, near: THERE, here: function () { const B = book(); return !!B && B.n === 2 && late() >= 20 && late() < 26; }, at: function () { const D = places(); return D ? K.beside(D.tower) : null; },
      came: function (p) { beside(p, book().krall === "talked" ? 2 : 4, "thiele"); }, says: function () { return book().krall === "talked" ? ["Do I know you? ... Oh. Yeah, I do.", "I know everybody's face. That's how I make a living."] : ["They said you'd come. I recognize you.", "Everybody does. I sold them your picture."]; },
      down: function () { const B = book(); if (B && B.n === 2) { done(B, "thiele", "dead", 12); B.kase = "his"; quiet(B); } },
      ask: function () { const B = book(), m = CO.men.thiele; if (!B || B.thiele || !m) return []; const L = []; if (!m.asked) L.push(["Accuse", "I paid four hundred dollars for it. It was a good picture.", function (x) { x.asked = 1; }]); else L.push(["Ask who", "It was a woman. She didn't even try to get more money out of me."]);
        L.push(["Demand photos", "", function (x) { if (gun()) { gave(B); return ["Take it! Take the whole case!", "They're just pictures."]; } setTimeout(function () { sicced("thiele"); }, 900); x.fought = 1; return ["Get him out of here, would you?"]; }]); return L; } },
    ines: { name: "Ines", g: "f", age: 38, wears: "blouse", known: true, near: THERE, here: function () { const B = book(); return !!B && B.n >= 4 && B.ines !== "dead" && late() >= 18 && late() < 25; }, at: function () { const D = places(); return D ? K.beside(D.motel) : null; },
      says: function () { const B = book(), S = jobs(); if (!B.ines) return ["You're taller than you looked in the picture."]; if (B.ines === "out") return ["Did you change your mind?"]; return S && S.state() ? ["You've already got a job. Go read the file."] : ready() ? [B.jobs ? "You're still here. Good. I've got another one for you." : "I've got a name for you."] : ["I don't have anything tonight. Go get some sleep."]; },
      down: function (p) { const B = book(); if (B && p.dead) { B.ines = "dead"; K.save(); } },
      ask: function () { const B = book(), m = CO.men.ines, L = []; if (!B || !m) return [];
        if (!B.ines && !m.asked) { L.push(["Accuse", ["He paid me four hundred dollars. I hadn't eaten in days.", "I gave him an old picture of you. That's why it took them so long to find you."]]); if (B.kase === "his") L.push(["Give case", "There are forty-one people in here. I'm going to warn them.", function () { B.kase = "hers"; B.thanks = day() + 2; K.save(); }]); L.push(["Ask for work", ["I've got work for you. It's quiet and it pays well.", "You already know what it's like to have somebody after you."], function (x) { x.asked = 1; }]); return L; }
        const S = jobs(); if (S && S.state()) return [];
        if (ready()) L.push(["Accept", "", give]); if (!B.ines) L.push(["Reject", "Okay. If you change your mind, I'm here in the evenings.", function () { B.ines = "out"; K.save(); }]); return L; } },
  });

  /* ---- THE FILES. The small ones first, then those the Hitman gets, one after the other */
  const jobs = function () { return CBZ.hitmanJobs || null; };
  function ready() { const S = jobs(); return S && S.next && CBZ.hitmanStart && !S.state() ? K.safe(function () { const B = book(); return S.next(B && (B.jobs | 0) % 2 ? null : "small") || S.next(null); }, null) : null; }
  function give() {
    const B = book(), id = ready(), S = id && K.safe(function () { return CBZ.hitmanStart({ job: id, now: true }); }, null); if (!S) return ["I heard he left the city. Try tomorrow."];
    B.ines = "in"; B.jobs = (B.jobs | 0) + 1; K.save(); return [B.jobs < 2 ? "Here. Don't read it here. The money'll be in a bag when you're done." : "Here. Same deal as before."];
  }

  /* ---- THE DAYS */
  let lived = 0;
  function turns(B, d) {
    if (P().dead) return;
    if (B.tell) { if ((B.wait -= d) > 0 || !K.free()) return; B.tell = 0; K.save(); if (B.n < 3) { told(B); return; } if (CBZ.speech && CBZ.speech.phone) CBZ.speech.phone(B.thiele === "dead" ? "That was the last of them. Nobody's got your picture now." : "He left town. Nobody's got your picture now.", { secs: 3.6 }); return; }
    if (B.n < 3 && B.n > 0) {
      // (a day has gone by and he has not been: where, once more)
      const at = B.n === 1 ? 11.2 : 19; if (B.told !== day() && day() > (B.at | 0) && hour() >= at && hour() < at + 4 && K.free() && lived > 20) { B.told = day(); K.save(); const D = places(); if (D) { post("Ines", B.n === 1 ? "Krall's having lunch again today. It's the same place, from noon." : "Thiele's out there tonight, after eight."); pin(B.n === 1 ? D.lunch : D.tower, B.n === 1 ? KRALL : THIELE); } }
      // somebody has not heard
      if (B.stray !== day() && day() > (B.at | 0) && hour() > 9 + (CBZ.hash01 ? CBZ.hash01(day(), 3, 0x7a1) : 0.4) * 9 && lived > 60 && CBZ.cityFirst && !(K.ledger().first && K.ledger().first.price)) { B.stray = day(); K.save(); CBZ.cityFirst.hunt(1, false, true); }
    }
    if (B.n === 3 && day() > (B.clean | 0) && hour() >= 16.5 && hour() < 22 && K.free()) { B.n = 4; K.save(); const D = places(); post("Ines", "It's quiet now, isn't it? I'll be outside " + name(D && D.motel) + " from six. I'd like to talk. You know what I look like."); if (D) pin(D.motel, "Ines"); }
    if (B.thanks && day() >= B.thanks && hour() > 9) { B.thanks = 0; K.save(); post("Unknown number", "Somebody warned me to move and told me why. We're safe now. I don't know who you are, but thank you."); }
  }

  let acc = 0, WAS = null;
  CBZ.onUpdate(46.74, function (dt) {
    if (CFG.PAYBACK === false || g.mode !== "city" || K.away()) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; AD = null; lived = 0; MEN.length = 0; CO.clear(); } if (g.state !== "playing" || !w || w.origin !== "wick") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || !CBZ.cityErrand) return; const B = book(); if (!B || !B.n) return; turns(B, d); if (P().dead || B.n < 3 && B.tell) { guards(); if (B.tell) CO.tick(d); return; } CO.tick(d); guards();
    // his men are down, and he has a case in his hand and nobody in front of him
    const t = CO.men.thiele; if (t && B.n === 2 && t.fought && !up("thiele").length && !K.gone(t.p)) { K.say(t.p, "Take it! They're just pictures! Take it!"); gave(B); }
  });
  CBZ.payback = {
    off: function () { const B = book(); if (!B || B.n) return; B.n = 1; B.at = day(); B.tell = 1; B.wait = 32; K.save(); },
    state: function () { const B = book(); return B ? Object.assign({ there: Object.keys(CO.men), men: MEN.length, next: B.n >= 4 ? ready() : null }, B) : null; } };
})();

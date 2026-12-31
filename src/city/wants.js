/* ============================================================
   city/wants.js: WHAT SOMEBODY WANTS DONE. (Gang City, Frontier)

   Owner: "the game should be player and reaction to player ... someone needing you to kill their husband
   or the president or vice president or a rich guy". No errand with a past, no chain: ONE person wants ONE
   thing, says it in a line or two with a price, and stands there. Accept, Reject, or something else done to
   them. Then the world answers what he does.

     WHO        somebody of this street, who walks up to him (one in a day at most: peds.js cityMayCome)
     THE MARK   a real person of this world with a trade, a home and a round (city/hitman.js hitmanBind), the
                rich one with the guns he keeps about him (city/power.js), the Vice President the country really
                has (city/presidency.js), at his lunch, with his detail
     THE MONEY  is on them: half before, half after. Rob her for it, and it is the same money

     HE DOES IT         the rest is paid: by telephone, or behind some house, and there it may be two men with
                        guns instead. If anybody saw him she may talk, and then it is the police
                        (city/missed.js accuse). Whoever loved the dead man looks for him by himself (missed.js)
     HE DOES NOT        a call the next day; the day after they have found somebody else, who does it, and a man
                        comes for the half he was given
     HE TELLS THE MAN   "Somebody wants you dead." A rich one pays more, for her instead. A poor one packs
     HE TELLS A POLICEMAN  a little money, and they fetch her
     REJECT             she asks somebody else

   IT GOES WRONG, once in three, and not for whoever is quick: two to seven minutes after his yes
     he knows   somebody told him. He has friends or more men about him from then on, and they have seen the face. A
                ruler's soldiers shoot on sight, the Vice President's detail calls it in
     she is dead   he was quicker, and nobody pays. Then his men come for what the other one was given. If it was
                her husband, the police look for him
     she is caught   she rings: so much, and she never saw him. Else she tells them who was paid

   NOT ONLY THE DEAD
     ride    he has to be somewhere, and the police or a crew's car is behind him. With the police behind you he does
             not get out; a crew shoots at the car (city/gangs.js cityGangHunt, city/errand.js along)
     night   two men come for somebody at eleven: stand at that door. They offer you money to walk away
     debt    somebody owes, and half is yours. The debtor answers for himself (city/playergang.js cityDebtWords). Keep it
             all, and a man comes for the other half
     body    a dead man behind some house has to disappear: a dumpster, the water, the open country (city/thedead.js).
             Found, she is fetched, and she talks

   WHO IS GREATER THAN A RICH MAN
     ruler      (Frontier) the ruler of one of the small countries: his neighbour wants it, a general who has lost, a widow. He stands
                before his house by day, with soldiers. What his death does: src/frontier/ruler_dead.js
     president  his own Vice President wants the chair, on the telephone. Then he sits in it, and keeps his word, or sends two men,
                or gives away who did it. A policeman may be told who paid (city/pres_dead.js)

   BY TELEPHONE. To a man with a name it comes that way too, every other day at most: Accept, Reject, or ring back later.

   A NEW WANT is a row of KINDS: { open(B): may it come, find(): { who, mark, pay, dep, line, where, d } | null }. With
   begin(who) when he has said Accept, step(dt), rows(ped), no() and stop(l) it runs by itself; what it has to know after
   a reload stands in `d`. What they say is two short sentences and the price, never three.

   API  CBZ.wants { at() (he is at it: nobody begins with something else), state(), live() (the record itself, for tools), force(kind), ring(kind), KINDS, end(why), owes(sum, line, men, days) }        Kept with the life: w.wants
   Flag: CONFIG.WANTS (?cfg_WANTS=0)      LOAD: after firstpeople.js, hitman.js, missed.js, presidency.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.wants) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.WANTS == null) CFG.WANTS = true;
  const hyp = K.hyp, money = K.money, safe = K.safe, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; }, E = function () { return CBZ.cityErrand; };
  const now = function () { return CBZ.dayTime ? +CBZ.dayTime() || 0 : K.day() + K.hour() / 24; }, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  // (the world's day begins at six in the morning, core/daynight.js dayTime: eleven at night is seventeen hours into it. Written as 23/24 the two men came at five)
  const tonight = function (h) { return Math.floor(now()) + (h + 18) % 24 / 24; };
  const book = function () { const w = K.ledger(); return CFG.WANTS !== false && w ? w.wants || (w.wants = { n: 0, done: 0, last: -9 }) : null; };
  const roll = function (salt) { const B = book(); return hash((B ? B.n : 0) + 1.7, K.day() + 0.3, salt); };
  const up50 = function (n) { return Math.round(n / 50) * 50; }, pick = function (L, salt) { return L[Math.min(L.length - 1, Math.floor(roll(salt) * L.length))]; };
  const msg = function (from, text) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: from === "City Desk" ? "news" : "messages", from: from, text: text, priority: 2 }); }, 0); };
  const gets = function (n) { if (n > 0 && CBZ.city && CBZ.city.addCash) { CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); } };
  const woman = function (p) { return p.gender === "f" || p.female === true; };
  const grown = function (p) { return !p.child && !p.kid && !(CBZ.cityIsChild && CBZ.cityIsChild(p)); };
  // somebody of the street who can stop for a word: nobody at his work, nobody's man
  // (nor whoever another part of the town leads just then, or is inside a house: her way to him began behind a wall)
  const about = function (p) { return p && !p.dead && p.pos && E().fit(p, true) && p.frontierMayor == null && grown(p) && !p.isFamily && !p._post && !p.guard && !p.culled && !p._part && !p._hitMark && !p._sid && !K.upset(p) && K.level(p) && !(CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(p.pos.x, p.pos.z)); };
  // (nobody asks this of the man who holds the country)
  const rules = function () { const Z = CBZ.presidency; return !!(Z && Z.seat && safe(function () { return Z.seat(); }, null)); };
  const near = function (p, r) { return !!p && !!p.pos && hyp(p.pos, P().pos) < r && K.level(p); }, alive = function (p) { return !!p && !p.dead && !K.gone(p); };
  const say = function (p, t, s) { K.say(p, t, s); };
  const of = function (m, t) { return m && woman(m) ? t.replace(/\bHe\b/g, "She").replace(/\bhe\b/g, "she").replace(/\bhim\b/g, "her") : t; };          // (said of a woman)

  /* ---- THE MARKS */
  function whereOf(p) {
    const J = p.job && CBZ.cityJobs && CBZ.cityJobs[p.job], t = p.job && CBZ.cityJobTitle ? safe(function () { return CBZ.cityJobTitle(p.job); }, "") : "", up = t ? String(t).charAt(0).toUpperCase() + String(t).slice(1) : "";
    const h = safe(function () { return CBZ.cityHomeOf ? CBZ.cityHomeOf(p) : null; }, null), en = CBZ.cityEcon, d = h && h.district != null && en && en.districtName ? safe(function () { return en.districtName(h.district); }, "") : "", till = J && J.hours ? J.hours[1] % 24 : null;
    // (one thing about him, the one that finds him)
    if (up && !/^resident$/i.test(up)) return up + (till != null ? ", till " + (till % 12 || 12) + (till < 12 ? " in the morning" : "") : "") + ".";
    return d && d !== "the city" ? "Lives " + (/^(down|up)town$/i.test(d) ? d.toLowerCase() : /island|waterfront|docks/i.test(d) ? "on the " + d.replace(/^the /i, "") : "in " + d.replace(/^The /, "the ")) + "." : of(p, "I'll text you where to find him.");
  }
  // (FAR: somebody anywhere, with a telephone. ghost: one who is only a voice, or not about any more)
  let FAR = false; const ghost = function (name, g0) { return { name: name, gender: g0, pos: { x: 1e6, y: 0, z: 1e6 }, ghost: true }; };
  function caller(test) {
    const L0 = [], had = (book() || {}).who || [], look = function (p) { if (p && !p.dead && p.pos && p.kind === "civilian" && grown(p) && !p.gang && !p.vendor && !p.vagrant && !p.isFamily && p.frontierMayor == null && !p.staffPost && !p._post && !p.guard && !p._crowd && !p._part && !p._hitMark && !p._sid && !p.companion && !p.recruited && /\s/.test(p.name || "") && had.indexOf(p.name) < 0 && hyp(p.pos, P().pos) > 60 && (!test || test(p))) L0.push(p); };
    if (CBZ.cityPersonsEach) CBZ.cityPersonsEach(look); else (CBZ.cityPeds || []).forEach(look); return L0.length ? L0[Math.floor(roll(0x3a7) * L0.length) % L0.length] : null;
  }
  // (by the way she has to walk, not by the air: whoever stood seventeen metres off across the street went round by the crossing, and was given up on the way)
  const wayTo = function (p) { const q = P().pos, a = A(), L0 = a && CBZ.cityByCorners && hyp(p.pos, q) > 14 ? safe(function () { return CBZ.cityByCorners(p.pos.x, p.pos.z, { x: q.x, z: q.z }, a); }, null) : null; if (!L0) return hyp(p.pos, q); let n = 0, o = p.pos; for (const v of L0) { n += hyp(o, v); o = v; } return n; };
  const asker = function (test) {
    if (FAR) return caller(test); const B = book(), had = B && B.who || [], L0 = [];
    for (const p of CBZ.cityPeds || []) { if (!p || !p.pos || p.dead || hyp(p.pos, P().pos) > 80 || !about(p) || had.indexOf(p.name) >= 0 || test && !test(p)) continue; const d = hyp(p.pos, P().pos); if (d >= 9) L0.push([d + hash(p.pos.x, p.pos.z, 0x3a1) * 30 + (p._crowd ? 60 : 0), p]); }
    let b = null, bs = 190; for (const q of L0.sort(function (x, y) { return x[0] - y[0]; }).slice(0, 6)) { const n = wayTo(q[1]); if (n < bs) { bs = n; b = q[1]; } } return b;
  };
  // (a man with a name and a life of his own: not a post, not a uniform)
  // (nor one with a price on his head already: who shoots him is paid that as well, and this husband was worth 24,000 more than she had said)
  const lives = function (p) { return p && !p.gang && p.frontierMayor == null && !(p.bounty > 0) && !p._sid && !p.staffPost && !p._post && !p.guard && !p.vendor && p.kind === "civilian" && /\s/.test(p.name || "") && !/guard|officer|security|sentinel|driver$/i.test(p.name); };
  const bind = function (tier, o) { const c = CBZ.hitmanBind ? safe(function () { return CBZ.hitmanBind(tier, o); }, null) : null; return c && c.ped && !c.ped.dead ? c.ped : null; };
  const KINDS = {
    /* her husband, or the man who robs him in their own business */
    husband: { far: true, open: function () { return true; }, find: function () {
      const who = asker(null); if (!who) return null; const f = woman(who), mate = who.partner && !who.partner.dead && who.partner.pos && !who.partner.gang && hyp(who.partner.pos, who.pos) > 40 ? who.partner : null;
      const mark = f && mate && !woman(mate) && lives(mate) ? mate : (function () { for (let i = 0; i < 9; i++) { const m = bind(0, { male: true, minDist: 70, salt: 11 + i * 7 }); if (lives(m)) return m; } return null; })(); if (!mark || mark === who) return null;
      const pay = up50(1500 + (who.wealth || 0.3) * 3500 + roll(0x11) * 900);
      return { who: who, mark: mark, pay: pay, dep: up50(pay * 0.4), line: f ? pick(["I need my husband gone. I'll pay you to kill him.", "My husband beats me, and the police won't do anything. I'll pay you to kill him."], 0x12) : pick(["My business partner's been stealing from me. I'll pay you to kill him.", "It's my brother-in-law. I'll pay you to kill him."], 0x13), where: whereOf(mark) };
    } },
    /* somebody with money and guns about him */
    rich: { far: true, open: function (B) { return B.done >= 1 || (g.respect | 0) >= 12; }, find: function () {
      let mark = bind(1); if (mark && (mark.gang || mark._sid || mark.bounty > 0)) mark = null;
      if (!mark) { let bs = 0.7; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || p.gang || p.vendor || p._sid || p._hitMark || p.bounty > 0 || !p.pos || !grown(p) || p.kind !== "civilian") continue; const w = (p._milli ? 1 : 0) + (p.wealth || 0); if (w > bs && hyp(p.pos, P().pos) > 60) { bs = w; mark = p; } } }
      if (!mark) return null; const who = asker(function (p) { return (p.wealth || 0) > 0.35 && p !== mark && p.partner !== mark; }) || asker(function (p) { return p !== mark; }); if (!who) return null;
      const guns = CBZ.powerGuardsOf ? (safe(function () { return CBZ.powerGuardsOf(mark); }, null) || []).length : 0, pay = up50(14000 + guns * 3500 + roll(0x21) * 9000);
      return { who: who, mark: mark, pay: pay, dep: up50(pay * 0.3), meet: true, line: mark.name + of(mark, pick([" stole my company. I'll pay you to kill him.", " owes me two million dollars. I'll pay you to kill him."], 0x22)), where: guns ? K.num(Math.min(19, guns)).replace(/^./, function (c) { return c.toUpperCase(); }) + (guns > 1 ? " armed guards are" : " armed guard is") + " always with him." : of(mark, "He's got security with him."), ring: !guns };
    } },
    /* the one the country really has, at his lunch */
    vp: { far: true, open: function (B) { return (B.done >= 3 || (g.respect | 0) >= 60) && !!vice(); }, find: function () {
      const v = vice(), lot = v && table(); if (!lot) return null; const who = asker(function (p) { return !woman(p); }); if (!who) return null;
      return { who: who, mark: null, vp: { name: v.name, sid: v.sid, l: [Math.round(lot.cx), Math.round(lot.cz)] }, name: v.name, pay: 250000, dep: 40000, meet: true, line: "I want you to kill the Vice President.", where: "He eats at " + String(lot.building.name || "his table") + " every day from one to two thirty. He'll have security." };
    } },
    /* one of the small countries' rulers */
    ruler: { far: true, open: function (B) { return !!lands() && (B.done >= 1 || (g.respect | 0) >= 20); }, find: function () {
      const Fr = lands(), Q = Fr.realm, me = P().pos, h = Q.at(me.x, me.z), man = function (i) { const t = Fr.towns && Fr.towns[i], m = t && t.mayor; return i > 0 && m && !m.dead && !m._part && !Q.yours(i) ? m : null; }, free = function (i) { return Q.of(i).over == null; }, C0 = [];
      const hates = function (a) { if (!man(a) || !free(a)) return; const w = Q.friends(a).worst; if (w && w[1] <= -28 && man(w[0]) && free(w[0])) C0.push({ a: a, b: w[0], who: man(a), k: 1, waits: !FAR, line: man(w[0]).name + ", in " + Q.short(w[0]) + "." }); };
      if (FAR) for (let i = 1; i < Q.N; i++) hates(i);
      else {
        const m = man(h); if (m && hyp(m.pos, me) < 70 && K.level(m) && !K.upset(m)) hates(h);
        const w = Fr.rulerDead.beaten(h); if (w && man(w.by) && Fr.soldier) C0.push({ a: -1, b: w.by, who: null, k: 0.6, line: "My country lost everything because of " + man(w.by).name + "." });
        if (m) { const p = asker(woman); if (p) C0.push({ a: -1, b: h, who: p, k: 0, line: (free(h) ? "The mayor" : "The governor") + " had my husband killed." }); }
      }
      const c = C0[Math.floor(roll(0xe1) * C0.length) % Math.max(1, C0.length)]; if (!c) return null; const mark = man(c.b);
      if (!c.who) { const s0 = K.spot({ x: me.x, y: me.y || 0, z: me.z }, 16, 40, now() * 2.7); c.who = s0 && Fr.soldier(h, s0, { name: CBZ.cityMintName && CBZ.seedStream ? safe(function () { return CBZ.cityMintName(CBZ.seedStream("general:" + h + ":" + K.day()), "m"); }, "") || "Tom Hale" : "Tom Hale" }); if (!c.who) return null; }
      const pay = c.k ? up50((9000 + 21000 * Q.of(c.b).wealth + 8000 * Q.size(c.b, "house")) * c.k) : up50(1800 + roll(0xe2) * 2200), n = Fr.rulerDead.men(c.b);
      return { who: c.who, waits: !!c.waits, mark: mark, ruler: c.b, from: c.a, pay: pay, dep: up50(pay * 0.35), line: c.line + of(mark, " I'll pay you to kill him."), where: "He's usually outside his house during the day, in " + Q.short(c.b) + (n ? ", with " + K.num(n) + " soldiers" : "") + "." };
    } },
    /* the first man of the country. The second one rings */
    president: { far: true, open: function (B) { return FAR && (B.done >= 4 || (g.respect | 0) >= 90) && !!vice() && !!first(); }, find: function () {
      const v = vice(), p = first(); if (!v || !p) return null;
      return { who: ghost(v.name, v.gender === "f" ? "f" : "m"), mark: p.ped || null, pres: p.sid, by: v.sid, name: p.name, pay: 1000000, dep: 100000, meet: true, line: "I want you to kill the President.", where: "He's at the White House. Don't let them see a gun or they'll start shooting." };
    } },
    /* away from here, with somebody behind him */
    ride: { open: function () { return !P().driving && !!carBy(26); }, find: function () {
      const who = asker(null), Fr = CBZ.frontier, to = who && (Fr && Fr.places ? house(900, 6500, 2400, 0xa0) : house(320, 1500, 640, 0xa0)); if (!to) return null;
      // (from one town to the next it is the town he says)
      if (Fr && Fr.places) { let b = 420; for (const q of Fr.places) { const r = Math.hypot(q[1] - to.x, q[2] - to.z); if (r < b) { b = r; to.name = String(q[0]); } } to.r = 500 + to.r * 0.25; } const G = crews(), law = !G.length || roll(0xa1) < 0.5, gang = law ? null : G[Math.floor(roll(0xa2) * G.length) % G.length];
      return { who: who, run: true, pay: up50((law ? 700 : 550) + to.r * 0.8 + roll(0xa3) * 300), dep: 0, line: (law ? "The police are after me, please, I need a ride. " : "They're right behind me, I need a ride! ") + "Get me to " + to.name + ".", d: { law: law, gang: gang ? gang.id : "", x: to.x, z: to.z, name: to.name } };
    }, begin: function (w) { L.way = E().along(w); say(w, "Your car. Go!", 2); pinOn({ x: L.d.x, z: L.d.z }, L.d.name, L.line); }, step: ride, no: caught, stop: function (l) { if (l.hunt) l.hunt.life = Math.min(l.hunt.life, 8); if (l.way && l.who && l.who._cbzSeat) l.way.off(); } },
    /* two men at eleven */
    night: { open: function () { const h = K.hour(); return h >= 11 && h < 21; }, find: function () {
      const who = asker(null), l = who && CBZ.cityHomeOf ? safe(function () { return CBZ.cityHomeOf(who); }, null) : null, r = l ? Math.hypot(l.cx - P().pos.x, l.cz - P().pos.z) : 1e9, at = who && (l && r > 25 && r < 450 && K.beside(l) ? { l: l } : house(50, 380, 160, 0xb0)); if (!at) return null;
      const n = String(at.l.building && at.l.building.name || ""), pay = up50(600 + (who.wealth || 0.3) * 900 + roll(0xb1) * 400); return { who: who, pay: pay, dep: up50(pay * 0.35), line: "Two guys are coming to hurt me tonight. Can you stay by my door?", where: "Eleven o'clock" + (n && !/abandon|derelict/i.test(n) ? ", " + n : "") + ".", d: { l: [Math.round(at.l.cx), Math.round(at.l.cz)], g: woman(who) ? "f" : "m", at: tonight(23), bribe: up50(pay * 1.3) } };
    }, begin: function (w) { say(w, money(L.dep) + " now, and the rest when it's over.", 2.6); L.then = [2.8, L.where]; L.left = 7; const q = spotOf(L.d); if (q) pinOn(q, "Eleven o'clock", L.line); }, step: night, rows: function (p) { return L.men && L.s === "word" && p === L.men[0] ? [{ label: "Accept", fn: sold }, { label: "Reject", fn: stays }] : []; }, no: caught, stop: function (l) { (l.men || []).forEach(function (p) { if (alive(p) && !p.rage) K.off(p); }); } },
    /* somebody owes */
    debt: { open: function () { return !!CBZ.cityDebtWords; }, find: function () {
      const who = asker(null); if (!who) return null; let m = null; for (let i = 0; i < 9 && !m; i++) { const q = bind(0, { male: true, minDist: 60, salt: 21 + i * 7 }); if (lives(q) && q !== who) m = q; } if (!m) return null;
      const sum = up50(900 + (m.wealth || 0.3) * 3000 + roll(0xc1) * 1200); return { who: who, mark: m, pay: up50(sum / 2), dep: 0, line: "This guy owes me money. If you get it back, you can keep half.", where: whereOf(m), d: { sum: sum } };
    }, begin: function (w) { L.mark.cash = L.d.sum; L.mark.robbed = false; say(w, L.name + ". " + L.where, 5); L.left = 7; pinOn(L.mark, L.name, L.line); }, step: debt, rows: owing },
    /* a dead man behind a house */
    body: { open: function (B) { return !!CBZ.theDead && (B.done >= 1 || (g.respect | 0) >= 8); }, find: function () {
      const who = asker(null), at = who && house(70, 340, 170, 0xd0, behind); if (!at) return null; const q = behind(at.l), pay = up50(1700 + roll(0xd1) * 1500);
      return { who: who, pay: pay, dep: up50(pay * 0.4), line: "There's a body behind " + at.name + ". I need you to get rid of it.", d: { x: q.x, z: q.z, name: at.name } };
    }, begin: function (w) { say(w, money(L.dep) + ". Don't let anybody see you.", 3); L.left = 7; pinOn({ x: L.d.x, z: L.d.z }, "Behind " + L.d.name, L.line); }, step: body, tip: "Somebody wants a body gone" },
  };
  const lands = function () { const Fr = CBZ.frontier; return Fr && Fr.realm && Fr.rulerDead && Fr.towns ? Fr : null; };
  const first = function () { const Z = CBZ.presidency, c = Z && Z.current ? safe(function () { return Z.current(); }, null) : null; return c && c.kind === "npc" && c.sid ? c : null; };
  const own = function (l) { return !!(l && KINDS[l.k] && KINDS[l.k].step); };          // (one that runs by itself: not a hit)
  const crews = function () { return (CBZ.cityGangs || []).filter(function (q) { return q && !q.isPlayer && !q.playerOwned && q.turf && q.turf.length && !(CBZ.cityAreAllied && CBZ.cityAreAllied("player", q.id)); }); };
  const carBy = function (r) { for (const c of CBZ.cityCars || []) if (c && !c.dead && c.pos && (c.owned || c.stolen) && hyp(c.pos, P().pos) < r) return c; return null; };
  // a house with a name about so far from here
  function house(r0, r1, want, salt, test) {
    const me = P().pos, a = A(), n0 = (book() || {}).n | 0; let b = null, bs = 1e9;
    for (const l of (a && a.lots) || []) {
      const n = l && !l.demolished && l.building && l.building.name; if (!n || /abandon|derelict/i.test(n)) continue; const r = Math.hypot(l.cx - me.x, l.cz - me.z); if (r < r0 || r > r1) continue;
      const s = Math.abs(r - want) / want + hash(l.cx, l.cz + n0, salt) * 0.7; if (s >= bs) continue; const w = K.doorway(l); if (!w || test && !test(l)) continue; bs = s; b = { l: l, x: w.out.x, z: w.out.z, r: r, name: String(n) };
    } return b;
  }
  // the ground at the back of it, away from the street door
  function behind(l) {
    const w = K.doorway(l), b = l.building; if (!w) return null; const cx = b.ox != null ? b.ox : l.cx, cz = b.oz != null ? b.oz : l.cz, m = (Math.abs(w.nx) > 0.5 ? b.w || l.w || 14 : b.d || l.d || 14) / 2 + 1.9, q = { x: cx + w.nx * m, z: cz + w.nz * m }; q.y = K.floor(q.x, q.z);
    return Math.abs(q.y - K.floor(w.out.x, w.out.z)) > 1.5 || CBZ.cityVehicleBlockedAt && CBZ.cityVehicleBlockedAt(q.x, q.z, 0.8) || CBZ.cityWaterAt && CBZ.cityWaterAt(q.x, q.z) || CBZ.roadSegmentAt && CBZ.roadSegmentAt(q.x, q.z, 1) ? null : q;
  }
  function vice() { const Z = CBZ.presidency, r = Z && Z.cabinetRecord ? safe(function () { return Z.cabinetRecord("vp"); }, null) : null; return r && r.name && !r.dead && !r.vacant ? r : null; }
  // where he has his lunch: the same table every day
  function table() { let b = null, bs = -1e9; const me = P().pos, a = A(); for (const l of (a && a.lots) || []) { if (!l || l.demolished || !/^(food|bar|restaurant)$/.test(l.kind || "") || !l.building || !l.building.name || !K.doorway(l)) continue; const d = Math.hypot(l.cx - me.x, l.cz - me.z); if (d < 70 || d > 900) continue; const s = hash(Math.round(l.cx), Math.round(l.cz), 0x77) - Math.abs(d - 260) / 500; if (s > bs) { bs = s; b = l; } } return b; }

  /* ---- THE ONE THAT IS OPEN */
  let L = null, coolT = 60, lived = 0, M = null;                          // L { k, who, mark, name, pay, dep, line, where, ph, t, at, vp, seen }
  function pinOff() { if (M) { const m = M; M = null; safe(function () { (m.retire || m.cancel).call(m, "over"); }, 0); } }
  function pinOn(at, label, brief) {
    pinOff(); if (!CBZ.mission || !CBZ.mission.start) return;
    M = safe(function () { return CBZ.mission.start({ id: "want:" + (book() || {}).n, title: label, giver: L && L.known ? L.who.name : "Somebody", brief: brief, reward: L ? L.pay - L.dep : 0, pay: false, announce: false, goal: "manual", at: at, label: label, color: 0xff5b5b, failOnDeath: false, failOnBust: false, failOnModeExit: false }); }, null); if (M && M.inert) M = null;
  }
  /* A PHONE keeps the street past ninety metres as records, off the roster: whoever had asked was "gone" there, and nobody was paid for a man shot three
     blocks away. She stays whole till it is over (city/peds.js cityPersonWake), and only her death is the end of it. */
  // (the same for a figure the street has only lent: city/streetlife.js busy)
  function whole(p, on) { if (p && !p.ghost && CBZ.cityPersonWake) safe(function () { CBZ.cityPersonWake(p, on); }, 0); }
  function letGo(p) { if (!p) return; p._part = null; if (!p.dead && !p.rage) { E().free(p); p.pause = 0; } }
  // over, and what there was to tidy away
  const ear = function (p, n) { const e = CBZ.cityEar; if (e) { if (n) e.take(p, n); else e.drop(p); } };
  const place = function () { const Fr = L.ruler != null && lands(), q = Fr && Fr.seatFront(L.ruler), M0 = L.pres && CBZ.presidency.site ? safe(function () { return CBZ.presidency.site(); }, null) : null, r = M0 && M0.rect; return q ? { x: q.x, z: q.z } : r ? { x: (r.x0 != null ? (r.x0 + r.x1) / 2 : (r.minX + r.maxX) / 2), z: (r.z0 != null ? (r.z0 + r.z1) / 2 : (r.minZ + r.maxZ) / 2) } : L.mark || spotOf(L.vp); };
  // (who pays for a ruler is in that country's book till it is done, or off: it may come out)
  const bids = function (l, on) { const Fr = l && l.ruler != null && lands(); if (Fr) safe(function () { Fr.rulerDead.bid(l.ruler, on ? l.from : -1, on ? l.who.name : ""); }, 0); };
  function end(why) { if (!L) return; const l = L, B = book(); L = null; if (l.ruler != null && l.known && !(l.mark && l.mark.dead)) bids(l, false); ear(l.who, 0); whole(l.who, false); pinOff(); if (own(l) && KINDS[l.k].stop) KINDS[l.k].stop(l); letGo(l.who); friendsOff(); if (l.knows && l.mark) whole(l.mark, false); if (l.mark) l.mark._hitMark = false; if (B) { B.live = null; B.why = why; } coolT = 240; K.save(); }
  function keep() { const B = book(); if (B && L) B.live = L.k === "ride" ? null : { d: L.d || null, s: L.s === "back" ? "back" : "", k: L.k, who: L.who && L.who.name, name: L.name, pay: L.pay, dep: L.dep, at: L.at, ph: L.ph, vp: L.vp || null, ruler: L.ruler, from: L.from, pres: L.pres, by: L.by, meet: !!L.meet, wrong: L.wrong || null, knows: L.knows ? 1 : 0, g: woman(L.who) ? "f" : "m" }; K.save(); }

  function open(kind) {
    const B = book(); if (!B) return false; const can = kind ? [kind] : Object.keys(KINDS).filter(function (q) { return q !== B.kind && (!FAR || KINDS[q].far) && KINDS[q].open(B); });
    // (hits first: half of all that comes is one, and the biggest that can be is asked before the others)
    const hits = can.filter(function (q) { return !KINDS[q].step; }).reverse(), rest = can.filter(function (q) { return KINDS[q].step; }), from = hits.length && (!rest.length || roll(0x31) < 0.5) ? hits : rest, k = from === hits ? hits.filter(function (q, i) { return i === hits.length - 1 || roll(0x32 + i) < 0.55; })[0] : rest[Math.floor(roll(0x35) * rest.length) % Math.max(1, rest.length)];
    const o = k && safe(function () { return KINDS[k].find(); }, null); if (!o) return false;
    B.n++; L = Object.assign({ k: k, ph: "come", t: 0, go: 0, name: o.mark ? o.mark.name : o.name, at: now() }, o); const w = L.who; if (!L.waits) w._part = "want"; if (FAR) { L.ph = "ring"; L.phone = true; } else if (!L.waits) { ear(w, 125); whole(w, true); E().hold(w); } w.cash = Math.max(w.cash | 0, L.pay); if (L.mark) L.mark._hitMark = true; wire(w); if (L.mark) wire(L.mark); return true;
  }
  /* ---- BY TELEPHONE (city/phone_apps.js ring). Not picked up, it is in his calls, and he can ring back till the evening */
  function rings(kind) {
    const A0 = CBZ.phoneApps, B = book(); if (!B || !A0 || !A0.ring || L) return false; FAR = true; let ok = false; try { ok = open(kind); } finally { FAR = false; } if (!ok) return false;
    const l = L, who = l.from >= 0 ? l.who.name : "Unknown number", mine = function (f) { return function () { if (L !== l || l.ph !== "ring") return { ok: false, why: "Never mind. I found somebody else." }; return f(); }; };
    B.kind = l.k; B.who = (B.who || []).concat(l.who.name).slice(-24);
    A0.ring({ key: "want:" + B.n, id: "want:" + B.n, name: who, role: "", line: l.line + " " + money(l.pay) + ".", voicemail: "", choices: [
      { id: "yes", label: "Accept", run: mine(function () { accept(); return { ok: true, line: money(l.dep) + " now, and the rest when it's done." }; }) },
      { id: "no", label: "Reject", run: mine(function () { reject(); return { ok: true, line: "Okay. Then we never had this conversation." }; }) }] }); return true;
  }
  /* Accept and Reject stand beside the hands (city/interactions.js `offer`), so that he can as well do something else to them */
  const keepWord = function (t) { if (CBZ.cityVerbWord && CBZ.cityVerbWord.keep) CBZ.cityVerbWord.keep(t); return t; };
  function wire(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor || p._wantRows) return; p._wantRows = true;
    ["e", "i"].forEach(function (slot, i) { const at = function () { return rows(p)[i] || null; };
      I.registerFor(p, { id: "want-" + i, slot: slot, prio: 90 - i, offer: true, campaignSafe: true, label: function () { const r = at(); return r ? keepWord(r.label) : ""; }, canShow: function () { return !!at(); }, onSelect: function () { const r = at(); if (r) r.fn(); } }); });
  }
  function rows(p) {
    if (!L || !p || p.dead || p.rage || p.ko > 0 || !near(p, 5)) return [];
    if (L.ph === "ask" && p === L.who) return [{ label: "Accept", fn: accept }, { label: "Reject", fn: reject }];
    if (L.ph === "on" && own(L)) return KINDS[L.k].rows ? KINDS[L.k].rows(p) : [];
    if (L.ph === "turn" && p === L.mark) return [{ label: "Accept", fn: turned }, { label: "Reject", fn: unturned }];
    if (L.ph === "on" && p === L.mark && !L.told && !K.upset(p)) return [{ label: "Warn", fn: tell }];
    return [];
  }

  /* ---- IT GOES WRONG */
  const WRONG = { husband: ["knows", "dead", "caught"], rich: ["knows", "dead", "caught"], vp: ["knows", "caught"], ruler: ["knows"], turned: ["knows"] };
  const fate = function () { const W = WRONG[L.k]; return W && roll(0xf1) < 0.34 ? { w: W[Math.floor(roll(0xf2) * W.length) % W.length], at: now() + 0.035 + roll(0xf3) * 0.11 } : null; };
  function wrong() {
    const q = L.wrong, w = L.who, B = book(); if (!q || L.knows || now() < q.at || !B) return false;
    if (q.w === "knows") { L.knows = L.told = true; msg(w.name, of(L.mark, "Somebody warned him. " + (L.vp || L.ruler != null || CBZ.powerIs && CBZ.powerIs(L.mark) ? "They know what you look like now." : "He's got people with him now."))); if (L.ruler != null && lands()) lands().rulerDead.warn(L.ruler); keep(); return false; }
    // (what happens to her happens where nobody is looking. He stands beside her: then a little later)
    if (!w.ghost && (hyp(w.pos, P().pos) < 60 || !w._dormant && !K.unseen(w.pos))) { q.at = now() + 0.003; return false; }
    const name = w.name, m = L.mark, f = woman(w), hers = !!m && w.partner === m && !m.dead, dep = L.dep, n = up50(Math.max(400, dep * 0.7));
    if (q.w === "dead") {
      safe(function () { CBZ.cityKillPed(w, { fromX: w.pos.x + 2, fromZ: w.pos.z, byPlayer: false }, "shot"); }, 0); msg("City Desk", name + " was found shot. " + (hers ? "Police are looking for " + (f ? "her husband" : "his wife") + "." : "Nobody has been arrested."));
      if (hers) fetched(m); else if (!B.debt && dep > 0) B.debt = { n: dep, at: now() + 0.05, guns: L.meet ? 2 : 1, line: "You took money to kill " + L.name + "." };
      end("they shot the one who asked"); return true;
    }
    if (B.talks) return false; const t = B.talks = { name: name, at: now() + 0.3, type: "attempted-murder" }, still = function (go) { return function () { return B.talks !== t || now() > t.at ? { ok: false, why: "It's too late. I already told them everything." } : go(); }; };
    end("the police have the one who asked"); if (CBZ.cityStationIntake) safe(function () { CBZ.cityStationIntake(w); }, 0); const A0 = CBZ.phoneApps; if (!A0 || !A0.ring) return true;
    A0.ring({ key: "want-cell:" + B.n, id: "want-cell:" + B.n, name: name, role: "", line: "I got arrested. Send me " + money(n) + " for a lawyer and I won't tell them about you.", voicemail: "", choices: [
      { id: "yes", label: "Accept", run: still(function () { if (!CBZ.city.spend(n)) return { ok: false, why: "You don't have " + money(n) + "." }; B.talks = null; K.save(); return { ok: true, line: "Thank you. I won't say anything." }; }) },
      { id: "no", label: "Reject", run: still(function () { t.at = now() + 0.01; K.save(); return { ok: true, line: "Then I'm telling them everything." }; }) }] }); return true;
  }
  /* HE IS NOT ALONE ANY MORE. Whoever had guns about him already (city/power.js) has the same men, and they shoot at the face; whoever had none has
     three friends from now on, in what they wear to work, who go where he goes */
  let FR = null;                                                          // { m, was: what the street called him }
  function friends() {
    const m = L.mark; if (!L.knows || L.vp || L.ruler != null || !alive(m) || !CBZ.powerPrincipal) return; whole(m, true);
    if (!CBZ.powerIs(m)) {
      const t = m.job && CBZ.cityJobTitle ? String(safe(function () { return CBZ.cityJobTitle(m.job); }, "") || "") : "";
      FR = { m: m, was: m.vipTitle, lvl: m.vipLvl }; safe(function () { CBZ.powerPrincipal(m, { tier: 2, org: "house", lawful: false, role: t ? t.charAt(0).toUpperCase() + t.slice(1) : "Resident", looks: { src: "want:friend", kind: "civilian", archetype: "resident", job: m.job || "resident", wealth: 0.35 }, words: { 1: ["That's him."], 2: ["That's him."], 3: ["He said you'd come."] }, overrides: { detail: 3, challenge: 22, warn: 13 } }); }, 0);
    }
    CBZ.powerAlert(m, 20, m._pHitT != null && (CBZ.now || 0) - m._pHitT < 12000);
  }
  function friendsOff() { const q = FR; FR = null; if (!q || q.m.dead) return; if (CBZ.powerDissolve) CBZ.powerDissolve(q.m); q.m.vipTitle = q.was; q.m.vipLvl = q.lvl; }

  function accept() {
    ear(L.who, 6); whole(L.who, true);
    const w = L.who, Q = KINDS[L.k]; L.known = true; w.nameKnown = true; w.cash = Math.max(0, (w.cash | 0) - L.dep); gets(L.dep);
    L.ph = "on"; L.at = now(); L.t = 0; if (Q.step) { Q.begin(w); keep(); return; } bids(L, true); L.wrong = fate();
    if (L.phone) { const t = (L.pres || L.vp ? "" : L.name + ". ") + L.where; msg(L.from >= 0 ? w.name : "Unknown number", t); L.left = 0; w._part = null; } else { say(w, money(L.dep) + " now. You'll get the rest when it's done.", 3); L.then = [2.8, (L.vp ? "" : L.name + ". ") + L.where]; L.left = 7; }
    // (what she says of him is so: a man of that money who had nobody has two from now on, his own)
    if (L.ring && L.mark && CBZ.powerPrincipal) safe(function () { CBZ.powerPrincipal(L.mark, { tier: 2, org: "house", lawful: false, role: "Businessman" }); }, 0);
    pinOn(place(), L.name, L.line); keep();
  }
  function reject() { const w = L.who, m = own(L) ? null : L.mark, B = book(); if (KINDS[L.k].no) KINDS[L.k].no(); if (!L.phone) say(w, pick(["Okay. Then you never saw me.", "Okay. Forget I asked."], 0x41), 2.6); if (B && m && roll(0x42) < 0.35) B.other = { name: m.name, at: now() + 0.6 }; end("no"); }
  function spotOf(v) { const a = A(), l = v && v.l && ((a && a.lots) || []).filter(function (q) { return Math.round(q.cx) === v.l[0] && Math.round(q.cz) === v.l[1]; })[0], w = l && K.doorway(l); return w ? { x: w.out.x, z: w.out.z, lot: l } : null; }

  /* ---- "SOMEBODY WANTS YOU DEAD" */
  const ownsMuch = function (m) { return (m.wealth || 0) > 0.6 || !!m._milli || !!(CBZ.powerIs && CBZ.powerIs(m)); };
  function tell() {
    const m = L.mark, rich = ownsMuch(m), c = Math.max(m.cash | 0, rich ? up50(L.pay * 0.7) : 0); L.told = true; m.cash = c; E().stand(m); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(m, P().pos.x, P().pos.z, 3);
    if (rich && !L.who.dead) { L.ph = "turn"; L.t = 0; ear(m, 26); L.more = up50(Math.max(L.pay * 1.6, L.ruler != null ? 15000 : 0)); say(m, L.who.name + " sent you? I'll pay you " + money(L.more) + " to kill " + (woman(L.who) ? "her" : "him") + " instead.", 5); return; }
    const n = Math.min(c, 40 + Math.floor(roll(0x51) * 160)); m.cash -= n; gets(n); say(m, "Thank you. I'm leaving town. Nobody's ever going to see me again.", 3.4);
    m._hitMark = false; E().free(m); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(m, { tag: "want" }); }, 0); fled();
  }
  function fled() { L.ph = "lost"; L.at = now(); L.lost = of(L.mark, "He's gone. You warned him, didn't you?"); pinOff(); keep(); }
  function turned() {
    const m = L.mark, w = L.who, dep = Math.min(m.cash | 0, up50(L.more * 0.4)), more = L.more, B = book(); m.cash -= dep; gets(dep); say(m, "Good. Now go.", 2); m.nameKnown = true; m._hitMark = false; E().free(m); letGo(w); whole(w, false); whole(m, true); w._hitMark = true;
    const l0 = L; bids(l0, false);
    L = { k: "turned", ruler: l0.from >= 0 ? l0.from : null, from: l0.ruler != null ? l0.ruler : -1, who: m, mark: w, name: w.name, pay: more, dep: dep, line: w.name + " tried to have him killed, so now he's paying you to return the favor.", where: "", ph: "on", t: 0, at: now(), known: true, told: true, meet: false }; if (B) B.n++; bids(L, true); L.wrong = fate(); pinOn(L.ruler != null ? place() : w, w.name, L.line); keep();
  }
  function unturned() { const m = L.mark, B = book(); if (alive(m) && !K.upset(m)) { say(m, "Fine. I'll take care of it myself.", 2.6); E().free(m); } if (m) m._hitMark = false; if (B && roll(0x52) < 0.6 && !L.who.dead) B.other = { name: L.who.name, at: now() + 0.5 }; fled(); }

  /* ---- A POLICEMAN HEARS IT */
  let cop = null, copT = 0;
  // what there is to tell him: who wants somebody dead, or who paid for the President
  const tip = function () {
    if (L && L.ph === "on") return !own(L) || KINDS[L.k].tip ? { t: own(L) ? KINDS[L.k].tip : "Somebody wants a man dead", fn: informed } : null; const q = !L && CBZ.presDead && CBZ.presDead.debtor();
    return q ? { t: q.name + " paid for it", fn: function () { if (CBZ.presDead.told()) say(cop, "The President?! Okay, I need you to write down everything you know.", 4); } } : null;
  };
  function police(d) {
    if ((copT -= d) > 0) return; copT = 0.5; cop = null; if ((g.wanted | 0) > 0 || !tip()) return;
    for (const c of CBZ.cityCops || []) if (c && !c.dead && c.pos && !c.curTarget && !c.npcTarget && near(c, 4)) { cop = c; break; } if (!cop || cop._wantCop) return; const c = cop, I = CBZ.interactions; if (!I || !I.registerFor) return; c._wantCop = true;
    I.registerFor(c, { id: "want-cop", slot: "i", prio: 70, offer: true, campaignSafe: true, label: function () { const q = tip(); return q ? keepWord(q.t) : ""; }, canShow: function () { return cop === c && !!tip(); }, onSelect: function () { const q = tip(); if (q) q.fn(); } });
  }
  function informed() {
    const c = cop, w = L && L.who; if (!c || !w) return; const n = L.vp ? 5000 : L.meet ? 1500 : 300, dep = L.dep, guns = L.meet ? 2 : 1; say(c, w.name + "? Okay, we'll pick " + (woman(w) ? "her" : "him") + " up. Here's " + money(n) + " for the tip.", 4); gets(n);
    if (alive(w)) { w.npcWanted = Math.max(w.npcWanted | 0, 1); if (CBZ.cityLaw && CBZ.cityLaw.radio) safe(function () { CBZ.cityLaw.radio(w); }, 0); } if (L.body && CBZ.theDead) safe(function () { CBZ.theDead.tell(L.body, c); }, 0); const B = book(); end("police"); if (B && dep > 0 && roll(0x61) < 0.45) B.debt = { n: dep, at: now() + 0.7, guns: guns, line: "You took the money and then went to the cops." }; K.save();
  }

  /* ---- IT IS DONE */
  function done() {
    const w = L.who, B = book(); pinOff(); B.done++; L.t = 0; L.seen = (g.wanted | 0) > 0; if (w.dead) { end("nobody left to pay"); return; }
    L.ph = "paid"; L.wait = 9 + roll(0x71) * 16; L.rest = Math.max(0, L.pay - L.dep); keep();
  }
  function pays() {
    const w = L.who, B = book();
    // (the man who sits in that chair now. He keeps his word, or two men do it for him, or he tells the country that he knows who it was)
    if (L.pres) { const r = roll(0x74); L.word = r < (L.seen ? 0.35 : 0.5) ? "keeps" : r < (L.seen ? 0.62 : 0.78) ? "men" : "tells"; if (L.word === "tells") { if (CBZ.presDead) CBZ.presDead.owes({ sid: L.by, name: w.name }); if (B) B.talks = { name: w.name, at: now() + 0.02, line: "President " + w.name.split(" ").pop() + ": \"We know who shot him.\"" }; end("he told them who it was"); return; } }
    const q = L.meet ? quiet() : null;
    if (!q) { msg(w.name, pick(["I just heard it on the news. I sent you the other " + money(L.rest) + ". Don't ever call me.", of(L.mark, "He's dead. ") + "I sent you the other " + money(L.rest) + ". Don't contact me again."], 0x72)); w.cash = Math.max(0, (w.cash | 0) - L.rest); gets(L.rest); after(); return; }
    // the bigger the money, the less it is sent by telephone: behind some house, and what stands there may be something else
    L.ph = "meet"; L.at = now(); L.q = q; L.false = L.word ? L.word === "men" : roll(0x73) < (L.vp ? 0.45 : 0.3); msg(w.name, "It's done? Good. Come pick up the rest of your money. " + (q.name ? "I'll have someone waiting by " + q.name + ". Come alone." : "Come alone.")); pinOn({ x: q.q.x, z: q.q.z }, money(L.rest), "Pick up your money"); keep();
  }
  function quiet() { const me = P().pos, a = A(); let b = null, bs = 1e9; for (const l of (a && a.lots) || []) { if (!l || l.demolished || !l.building || !K.doorway(l)) continue; const d = Math.hypot(l.cx - me.x, l.cz - me.z); if (d < 80 || d > 320) continue; const s = Math.abs(d - 150) + hash(l.cx, l.cz, 0x81) * 120; if (s < bs) { bs = s; b = l; } } const q = b && K.beside(b), n = b && b.building.name; return q ? Object.assign(q, { name: n && !/abandon|derelict/i.test(n) ? n : "" }) : null; }
  let MEN = [];
  function meeting(d) {
    const q = L.q, me = P(), D = hyp(q.q, me.pos); if (now() - L.at > 1) { msg(L.who.name, "You never showed up, so I'm keeping the money."); MEN.forEach(K.off); MEN = []; after(); return; }
    if (!MEN.length) { if (D < 75 && (L.tryT = (L.tryT || 0) - d) <= 0) { L.tryT = 1; for (let i = 0; i < (L.false ? 2 : 1); i++) { const at = { x: q.q.x + i * 1.1, z: q.q.z + i * 0.6, y: q.q.y }, p = K.bring(at, q.w, q.b, { k: "want" + i, seed: "want:" + (book() || {}).n + ":" + i, aggr: L.false ? 0.8 : 0.3, hp: 130, outfit: "suit" }); if (p) { p._part = "want"; p._at = at; MEN.push(p); } } }
      // (nobody could come: then it is sent after all)
      if (D < 9 && (L.none = (L.none || 0) + d) > 16) { msg(L.who.name, "My guy couldn't make it, so I sent you the " + money(L.rest) + ". Don't contact me again."); gets(L.rest); after(); } return; }
    const m = MEN.filter(alive); if (!m.length || m.some(function (p) { return p.rage; })) { MEN = []; after(); return; }
    for (const p of m) if (!K.going(p, p._at, d)) K.stand(p, me.pos);
    if (L.met) { if ((L.met += d) > 2.4) { m.forEach(function (p) { if (L.false) K.fights(p, true); else K.off(p); }); MEN = []; after(); } return; }
    if (hyp(m[0].pos, me.pos) > 5 || !K.level(m[0])) return; L.met = 0.01; if (L.false) say(m[0], "You know too much.", 2); else { say(m[0], money(L.rest) + ". It's all there.", 3); gets(L.rest); }
  }
  // what is left of it: whoever was seen may be named by her
  function after() {
    const w = L.who, B = book(); if (L.ruler != null) { end("done"); return; }            // (what comes out of that, the country finds out itself: ruler_dead.js)
    if (L.pres) { if (L.word === "men" && CBZ.presDead) CBZ.presDead.owes({ sid: L.by, name: w.name }); end("done"); return; }
    if (B && !w.dead && roll(0x91) < (L.seen ? 0.6 : 0.1)) B.talks = { name: w.name, at: now() + 0.8 + roll(0x92) * 0.5 }; end("done");
  }

  /* ---- IT IS NOT DONE */
  function owes() { const B = book(); if (B && L.dep > 0) B.debt = { n: L.dep, at: now() + 0.5, guns: L.meet ? 2 : 1, line: "You took money for a job you didn't do." }; }
  function undone() {
    const t = now() - L.at, w = L.who; if (!w || w.dead) { end("the one who asked is dead"); return; }
    if (L.ph === "lost") { if (t > 0.35) { msg(w.name, L.lost + " I want my " + money(L.dep) + " back."); owes(); end("told him"); } return; }
    if (t > 1 && !L.asked) { L.asked = true; msg(w.name, L.vp ? "I just saw him on TV, alive and well. What am I paying you for?" : "He's still alive. What am I paying you for?"); keep(); }
    if (t > 2) { msg(w.name, "I'm giving the job to somebody else. I want my " + money(L.dep) + " back."); const B = book(); if (B && L.mark && !L.vp) B.other = { name: L.mark.name, at: now() + 0.3 }; owes(); end("too late"); }
  }

  /* ---- WHO COMES FOR THE HALF THAT WAS PAID */
  let D = null;
  function collector(B, d) {
    if (!D) {
      const q = B.debt; if (!q || now() < q.at || !K.free() || !K.outside() || lived < 30) return; const me = P().pos, s = K.spot({ x: me.x, y: me.y || 0, z: me.z }, 20, 40, now() * 3.1); if (!s) return; const L0 = [];
      for (let i = 0; i < q.guns; i++) { const p = K.person({ x: s.x + i * 1.2, z: s.z, y: s.y }, { k: "wantdebt" + i, seed: "wantdebt:" + Math.round(q.at * 100) + ":" + i, aggr: 0.75, hp: 130 }); if (p) { p._part = "want"; L0.push(p); } } if (!L0.length) return; D = { men: L0, q: q, ph: "come", t: 0, go: 0 }; B.debt = null; K.save(); return;
    }
    const me = P(), m = D.men.filter(alive), guns = D.q.guns > 1; D.t += d; if (!m.length) { D = null; return; } if (m.some(function (p) { return K.upset(p); })) { for (const p of m) if (!K.upset(p)) K.fights(p, guns); D = null; return; }
    const p = m[0], r = hyp(p.pos, me.pos);
    if (D.ph === "come") { if (r > 100 || D.t > 80) { m.forEach(K.off); B.debt = Object.assign({}, D.q, { at: now() + 0.2 }); D = null; return; } if (r < 2.8 && !me.driving) { D.ph = "ask"; D.t = 0; say(p, D.q.line + " " + money(D.q.n) + ".", 3.4); } else if ((D.go -= d) <= 0) { D.go = 0.6; m.forEach(function (x) { E().go(x, me.pos.x, me.pos.z); }); } return; }
    m.forEach(function (x) { K.stand(x, me.pos); }); if (D.t > 12 || r > 8) { say(p, "Wrong answer.", 1.8); m.forEach(function (x) { K.fights(x, guns); }); D = null; }
  }
  K.TALKS.push({ who: function () { return D && D.ph === "ask" && alive(D.men[0]) && near(D.men[0], 5) ? D.men[0] : null; }, name: function () { return ""; }, set: function () { const n = D.q.n, R = []; if ((g.cash | 0) >= n) R.push({ id: "want-back", label: "Pay " + money(n), fn: function () { if (!CBZ.city.spend(n)) return; say(D.men[0], "Smart.", 2); D.men.forEach(K.off); D = null; if (CBZ.sfx) CBZ.sfx("coin"); } }); R.push({ id: "want-no", label: "Refuse", fn: function () { D.t = 99; } }); return R; } });

  /* ---- A DRIVE, A NIGHT, A DEBT, A BODY */
  const hand = function (n, t) { const w = L.who; w.cash = Math.max(0, (w.cash | 0) - n); gets(n); say(w, t, 3); };
  const finish = function () { const B = book(); if (B) B.done++; end("done"); };
  const one = function (n, line) { const B = book(); if (B && !B.debt && n > 0) B.debt = { n: n, at: now() + 0.6, guns: 1, line: line }; };
  const fetched = function (w) { w.npcWanted = Math.max(w.npcWanted | 0, 1); if (CBZ.cityLaw && CBZ.cityLaw.radio) safe(function () { CBZ.cityLaw.radio(w); }, 0); };
  // whom nobody helped: the police have him, or the others do
  function caught() { const w = L && L.who, B = book(); if (!alive(w)) return; if (L.d && L.d.law) fetched(w); else if (B) B.other = { name: w.name, at: L.d && L.d.at ? Math.max(now() + 0.05, L.d.at) : now() + 0.05 }; }

  function ride(d) {
    const w = L.who, q = L.d, me = P();
    if (L.out) { if (w.dead) { end("he is dead"); return; } if ((L.out += d) < 1.2 || w._cbzArc || w._cbzSeat && L.out < 8) return; hand(L.pay, money(L.pay) + ". You never saw me, okay?"); finish(); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(w, { tag: "want" }); }, 0); return; }
    const r = L.way.tick(d), D = hyp(q, me.pos), far = hyp(w.pos, me.pos); if (r === "dead") { end("he is dead"); return; } if (r === "gone") { end("they have him"); return; }
    if (far > (r === "ride" ? 60 : 130) || r === "run" && L.way.t > 80) { if (r === "ride") L.way.off(); caught(); end("left behind"); return; } if (r !== "ride") return; const c = L.way.car;
    if (!L.rode) { L.rode = true; if (q.law) { if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(110, { x: me.pos.x, z: me.pos.z, type: "getaway", instant: true }); }, 0); say(w, "They saw us! Go, go!", 2.4); } else say(w, "That's them! Go, go!", 2.4); }
    // (two cars at the most, one after the other, and none that comes when he is nearly there)
    if (!q.law && (!L.hunt || L.hunt.stoodDown || !L.hunt.crew.length) && (L.cars || 0) < 2 && D > 160 && (L.hT = (L.hT || 0) - d) <= 0) { L.hT = 5; const G = crews().filter(function (x) { return x.id === q.gang; })[0], h = G && CBZ.cityGangHunt ? safe(function () { return CBZ.cityGangHunt(G, 90); }, null) : null; if (h) { L.hunt = h; L.cars = (L.cars || 0) + 1; } }
    if (D > 17 || !c || Math.abs(c.v || 0) > 1.5) return; if (q.law && (g.wanted | 0) > 0) { if ((L.nT = (L.nT || 0) - d) <= 0) { L.nT = 9; say(w, "I'm not getting out while they're still behind us!", 2.4); } return; }
    L.out = 0.01; L.way.off();
  }

  function sold() { const p = L.men[0]; ear(p, 0); gets(L.d.bribe); L.s = "sold"; L.wt = 0; say(p, "Smart. Now get out of here.", 2.2); }
  function stays() { const p = L.men[0]; ear(p, 0); say(p, "Fine. Then you're dead too.", 1.8); L.s = "fight"; L.men.forEach(function (x) { if (alive(x)) K.fights(x, true); }); }
  const onto = function (L0, w) { L.s = "fight"; L0.forEach(function (p) { K.fights(p, true); p.rage = w; }); };
  function night(d) {
    const q = L.d, s = L.spot || (L.spot = (function () { const l = spotOf(q); return l && K.beside(l.lot); })()), me = P(); let w = L.who; if (!s) { end("the house is gone"); return; }
    const left = (q.at - now()) * 24, D = hyp(s.q, me.pos), shot = function () { msg("City Desk", w.name + " was found shot at home. Nobody has been arrested."); one(L.dep, "You said you'd protect me."); end("was not there"); };
    // (not about any more, or a life opened again: out of the own door, when it is time)
    if (!w.dead && K.gone(w)) { const n = person(w.name) || (left < 1.6 && D < 130 ? K.bring(s.q, s.w, s.b, { k: "wantwho", seed: "wantwho:" + w.name, name: w.name, gender: q.g, aggr: 0.2 }) : null); if (!n) { if (left < -1) shot(); return; } n.nameKnown = true; n._part = "want"; whole(n, true); w = L.who = n; }
    if (L.fell) { L.fell = false; if (L.men) { if (alive(w)) caught(); end("they got past him"); return; } }
    const F = L.men && L.men.filter(function (p) { return alive(p) && !(p.ko > 0) && !p.surrender && !E().flees(p); });
    if (w.dead) { if (F) F.forEach(function (p) { p.rage = null; }); if (L.s === "sold" || L.took) one(q.bribe, "They paid you off, didn't they?"); end("dead at the door"); return; } if (left > 1.6) return;
    // at home from half past nine on
    if (!L.home) { if (hyp(w.pos, s.q) < 1.3) L.home = true; else if (!K.upset(w)) { if (hyp(w.pos, me.pos) > 70 && K.unseen(w.pos) && K.unseen(s.q)) { w.pos.set(s.q.x, s.q.y || 0, s.q.z); if (w.group && w.group.position !== w.pos) w.group.position.copy(w.pos); } else K.going(w, s.q, d); } } else if (!K.upset(w)) K.stand(w, D < 14 ? me.pos : s.w.out);
    if (left > 0) return;
    if (!L.men) {
      if (D > 60) { if ((left < -1 || D > 150) && hyp(w.pos, me.pos) > 80 && K.unseen(w.pos)) { safe(function () { CBZ.cityKillPed(w, { fromX: w.pos.x + 2, fromZ: w.pos.z, byPlayer: false }, "shot"); }, 0); shot(); } return; }
      const a = K.spot({ x: s.w.out.x, z: s.w.out.z, y: s.q.y || 0 }, 22, 42, now() * 5.3); if (!a) return; const M0 = [];
      for (let i = 0; i < 2; i++) { const p = K.person({ x: a.x + i * 1.2, z: a.z, y: a.y }, { k: "wantnight" + i, seed: "wantnight:" + Math.round(q.at * 100) + ":" + i, aggr: 0.8, hp: 130 }); if (p) { p._part = "want"; wire(p); M0.push(p); } } if (M0.length) { L.men = M0; L.s = "come"; L.go = 0; } return;
    }
    if (!F.length) { const n = L.pay - L.dep; if (hyp(w.pos, me.pos) < 14) hand(n, money(n) + ". Thank you."); else { msg(w.name, "I don't think they're coming back. Thank you. " + money(n) + "."); gets(n); } finish(); return; }
    if (L.s === "fight" || F.some(K.upset)) { if (L.s !== "fight") { L.s = "fight"; F.forEach(function (p) { if (!K.upset(p)) K.fights(p, true); }); } else if (D > 45) F.forEach(function (p) { if (p.rage && p.rage !== w) p.rage = w; }); return; }
    const p = F[0], r = hyp(p.pos, me.pos);
    if (L.s === "come") { if (L.wt > 0 || hyp(p.pos, w.pos) < 4.5 || r < 3.5 && hyp(p.pos, w.pos) < 12) {
      // (he comes up to him before he says it: from six metres off there was nothing by the thumb to answer with, and they shot)
      if (r >= 10) onto(F, w); else if (r > 3.2 && (L.wt = (L.wt || 0) + d) < 7) { ear(p, 3); if ((L.go -= d) <= 0) { L.go = 0.5; E().go(p, me.pos.x, me.pos.z); F.slice(1).forEach(function (x) { K.stand(x, me.pos); }); } }
      else { L.men = F; L.s = "word"; L.wt = 0; ear(p, 14); say(p, "Walk away and we'll pay you. " + money(q.bribe) + ".", 5); } } else if ((L.go -= d) <= 0) { L.go = 0.7; F.forEach(function (x, i) { E().go(x, s.w.out.x + i * 1.1, s.w.out.z + i * 0.7); }); } return; }
    F.forEach(function (x) { K.stand(x, L.s === "sold" ? w.pos : me.pos); }); L.wt += d; if (L.s === "word") { if (L.wt > 12 || r > 14) stays(); return; } if (L.wt > 9 || D > 14) { L.took = true; onto(F, w); }
  }

  function debt(d) {
    const m = L.mark, w = L.who, q = L.d, half = q.sum - L.pay, t = now() - L.at; if (w.dead) { end("the one who asked is dead"); return; }
    // (she stops for him when he comes with it)
    if (L.s === "back") { if (near(w, 7) && !K.upset(w)) { L.stood = true; K.stand(w, P().pos); } else if (L.stood) { L.stood = false; if (!K.upset(w)) E().free(w); } if (t > 1) { msg(w.name, "He says you've got the money you owe him."); one(half, "That money wasn't yours to keep."); end("kept it"); } return; }
    if (m.robbed || (m.cash | 0) < q.sum * 0.3) { L.s = "back"; L.at = now(); m._hitMark = false; if (!m.dead && !m.rage) E().free(m); pinOn(w, w.name, money(half) + " of that isn't yours."); keep(); return; }
    if (K.gone(m) && !m.dead) { const n = person(L.name); if (n) { L.mark = n; wire(n); n.cash = Math.max(n.cash | 0, q.sum); } else if ((L.goneT = (L.goneT || 0) + d) > 20) { msg(w.name, "I heard the guy left town. Forget it."); end("left town"); } return; }
    if (L.owe && L.owe.said === 1 && hyp(m.pos, P().pos) > 10) { L.owe.said = 0; if (!m.rage) E().free(m); } if (t > 2) { msg(w.name, "Forget it. I found somebody else to do it."); end("too late"); }
  }
  function owing(p) {
    const half = L.d.sum - L.pay; if (p === L.who) return L.s === "back" && (g.cash | 0) >= half ? [{ label: "Pay " + money(half), fn: function () { if (!CBZ.city.spend(half)) return; say(p, "You got all of it. Nice work.", 2.4); finish(); } }] : [];
    if (p !== L.mark || L.s === "back" || p.surrender || p.robbed || E().flees(p)) return []; const T = L.owe || (L.owe = { said: 0, held: 0 }); T.mark = p; const W = CBZ.cityDebtWords(T); return W ? W.set : [];
  }

  function body(d) {
    const q = L.d, w = L.who, D = hyp(q, P().pos), p = L.body; if (w.dead) { end("the one who asked is dead"); return; }
    const found = function () { msg(w.name, "They found the body. The police are at my door!"); fetched(w); const B = book(); if (B) B.talks = { name: w.name, at: now() + 0.5 }; end("found"); };
    if (!p) {
      if (now() - L.at > 1) { found(); return; } if (D > 105) return; const at = { x: q.x, z: q.z, y: K.floor(q.x, q.z) }; if (!K.unseen(at)) return; const m = K.person(at, { k: "wantbody", seed: "wantbody:" + (book() || {}).n, aggr: 0.1, hp: 100, outfit: "suit" }); if (!m) return;
      m._part = "want"; E().free(m); safe(function () { CBZ.cityKillPed(m, { fromX: q.x + 1, fromZ: q.z, byPlayer: false }, "bled out"); }, 0); L.body = m; return;
    }
    if (p._found || p._copSecured || p.collected || p._morgueClaimed || !L.moved && now() - L.at > 1) { found(); return; }
    // (he has lain there since before you came, and nobody has looked behind the house yet: his minutes begin when you lift him)
    if (!L.moved) { p._morgueDeathAt = g.elapsed || 0; p._askT = (g.elapsed || 0) + 3; if (hyp(p.pos, q) > 4 || p._inTrunk || p._hid) L.moved = true; return; }
    const hid = p._hid && !p._hid.open, wet = CBZ.waterSubmergence && CBZ.waterSubmergence(p.pos.x, (p.pos.y || 0) + 0.35, p.pos.z) > 0.5, held = p._phys && p._phys.heldBy || CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(p);
    if (held || p._inTrunk || !(hid || wet || wild(p.pos))) { L.sure = 0; return; } if ((L.sure = (L.sure || 0) + d) < 4) return;
    const B = book(), n = L.pay - L.dep; msg(w.name, "I checked and the body's gone. Thank you. " + money(n) + "."); w.cash = Math.max(0, (w.cash | 0) - n); gets(n); if (B && hid && roll(0xd4) < 0.4) B.talks = { name: w.name, at: now() + 1.2 }; finish();
  }
  // out where nobody walks: no house and no road
  function wild(q) { if (CBZ.roadSegmentAt && CBZ.roadSegmentAt(q.x, q.z, 25)) return false; const a = A(); for (const l of (a && a.lots) || []) if (l && !l.demolished && Math.abs(l.cx - q.x) < 90 && Math.abs(l.cz - q.z) < 90) return false; return true; }

  /* ---- WHAT THE DAYS DO BY THEMSELVES */
  const person = function (name) { let b = null; if (!name) return null; const look = function (p) { if (p && p.name === name && !p.dead) { b = p; return true; } }; if (CBZ.cityPersonsEach) CBZ.cityPersonsEach(look); else (CBZ.cityPeds || []).some(look); if (b && b._dormant) whole(b); return b; };
  function days(B) {
    const o = B.other; if (o && now() > o.at) { const m = person(o.name); if (!m || hyp(m.pos, P().pos) > 90 && K.unseen(m.pos)) { B.other = null; if (m) m._hitMark = false; if (m && CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(m, { fromX: m.pos.x + 2, fromZ: m.pos.z, byPlayer: false }, "shot"); }, 0); msg("City Desk", o.name + " was found shot. Nobody has been arrested."); K.save(); } }
    const t = B.talks; if (t && now() > t.at && K.free()) { B.talks = null; msg("City Desk", t.line || "Police have arrested " + t.name + ", who told them who did it."); if (CBZ.cityMissed && CBZ.cityMissed.accuse) CBZ.cityMissed.accuse(t.type || "murder", P().pos); K.save(); }
  }

  /* ---- THE VICE PRESIDENT AT HIS LUNCH: he is there from one to half past two, with his detail */
  let V = null;
  function lunchOver() { const p = V && V.p; V = null; if (!p) return; if (CBZ.powerDissolve) safe(function () { CBZ.powerDissolve(p); }, 0); if (!p.dead) K.off(p); }
  function lunch(d) {
    const v = L && L.vp; if (!v || L.ph !== "on") { lunchOver(); return; }
    if (V && V.p.dead) { V = null; done(); return; } const r = vice(); if (!r || r.sid !== v.sid) { V = null; done(); return; }
    const h = K.hour(), there = h >= 13 && h < 14.5, s = L.spot || (L.spot = spotOf(v)); if (!s) return;
    // (they have the face by now: nobody of his has to shoot, it is on the radio)
    if (V && L.knows && !L.spotted && near(V.p, 20) && !P().driving) { const q = (CBZ.powerGuardsOf ? CBZ.powerGuardsOf(V.p) : []).filter(alive)[0]; if (q) { L.spotted = true; say(q, "That's the one. Get down on the ground!", 3); if (CBZ.cityRaiseStars) safe(function () { CBZ.cityRaiseStars(3, "attempted-murder"); }, 0); } }
    if (V) { if (K.gone(V.p)) { V = null; L.mark = null; return; } if (!there && !V.p.rage) { lunchOver(); L.mark = null; return; } if (!K.upset(V.p) && !K.going(V.p, V.at, d)) K.stand(V.p, V.face); return; }
    // (from two hundred and forty metres on: his detail takes its places where nobody watches it come, city/power.js)
    if (!there || hyp(s, P().pos) > 240 || (L.vT = (L.vT || 0) - d) > 0) return; L.vT = 2; const q = K.beside(s.lot), p = q && K.bring(q.q, q.w, q.b, { k: "vp", seed: "vp:" + v.sid, name: v.name, outfit: "suit", age: 58, wealth: 0.95, hp: 140, aggr: 0.1 }); if (!p) return;
    p.nameKnown = true; if (v.sid) p._sid = v.sid; p._hitMark = true; V = { p: p, at: q.q, face: { x: q.w.out.x - q.w.nx * 6, z: q.w.out.z - q.w.nz * 6 } }; L.mark = p; wire(p); if (CBZ.powerPrincipal) safe(function () { CBZ.powerPrincipal(p, { tier: L.knows ? 5 : 4, org: "state", lawful: true, role: "Vice President" }); }, 0); pinOn(p, L.name, L.line);
  }

  /* ---- THE STEP, four times a second */
  function step(d) {
    const B = book(), me = P(); if (!B || !me || !me.pos) return; if (me.dead) { if (L) L.fell = true; return; } days(B); collector(B, d); police(d); lunch(d); if (coolT > 0) coolT -= d;
    if (!L) {
      // (a save opened with one in it: it goes on if both are still about)
      if (B.live && lived > 6) { const q = B.live, w = person(q.who) || (q.k !== "debt" ? ghost(q.who, q.g || q.d && q.d.g) : null), m = q.vp ? null : person(q.name); B.live = null; if (q.k === "night" && q.d && q.d.at % 1 > 0.9) q.d.at -= 0.25; if (w && KINDS[q.k] && (m || q.vp || q.pres || q.ruler != null || KINDS[q.k].step && q.k !== "debt") && q.ph === "on") { L = { d: q.d || null, s: q.s || "", go: 0, k: q.k, who: w, mark: m, name: q.name, pay: q.pay, dep: q.dep, at: q.at, vp: q.vp, ph: "on", t: 0, known: true, line: "Half up front.", where: "", meet: !!q.meet, ruler: q.ruler, from: q.from, pres: q.pres, by: q.by, wrong: q.wrong || null, knows: !!q.knows, told: !!q.knows }; if (m) { m._hitMark = true; wire(m); } pinOn(q.s === "back" ? w : q.ruler != null || q.pres ? place() : m || spotOf(q.vp || q.d) || q.d, q.s === "back" ? w.name : q.name || q.d && q.d.name || "Eleven o'clock", L.line); keep(); } return; }
      // (every other day, to a man with a name; and not on a day somebody has come to him)
      if (coolT <= 0 && lived > 140 && B.rang !== K.day() && B.last !== K.day() && (B.done >= 2 || (g.respect | 0) >= 25) && K.hour() > 10.5 && K.hour() < 21.5 && !((g.wanted | 0) > 0) && !(CBZ.cityNoTime && CBZ.cityNoTime()) && !rules()) { B.rang = K.day(); if (hash(K.day(), 3.7, 0x3b1) < 0.5 && rings()) return; }
      const h = K.hour(); if (coolT > 0 || lived < 100 || B.last === K.day() || h < 9.5 || h > 23 || rules() || !K.free() || !K.outside() || D || CBZ.hitmanJobs && CBZ.hitmanJobs.state && safe(function () { return CBZ.hitmanJobs.state(); }, null)) return; if (CBZ.cityMayCome && !CBZ.cityMayCome("want")) { coolT = 20; return; }
      if (!open()) coolT = 25; return;
    }
    L.t += d; const w = L.who;
    if (L.ph === "ring") { if (L.t > 300 || L.mark && L.mark.dead) end("nobody rang back"); return; }
    if (L.ph === "come" || L.ph === "ask") {
      /* WHOEVER HAS BEEN SENT TO HIM waits till the street is quiet, and is not called away by anything (he is led: city/errand.js). What comes to
         nothing, because they shoot too long or somebody has hurt him, is not lost: another comes the same day. */
      const later = function (why) { B.last = -9; if (CBZ.cityCameNot) CBZ.cityCameNot("want"); end(why); coolT = 120; };
      if (L.waits && L.ph === "come" && !w.dead && L.t < 300 && !(L.mark && L.mark.dead) && (w._dormant || K.upset(w))) return;
      if (K.gone(w) || K.upset(w) || L.mark && L.mark.dead) { later("something came between"); return; } const r = hyp(w.pos, me.pos), loud = !!(CBZ.cityNoTime && CBZ.cityNoTime());
      if (loud && L.waits && L.ph === "come") return; if (loud) { E().stand(w); ear(w, 30); L.t -= d; if ((L.loud = (L.loud || 0) + d) > 60) later("too loud"); return; }
      // (a ruler does not run after a stranger. He stands before his house, chair.js, and says it to whoever comes up to him)
      if (L.ph === "come" && L.waits) { if (r > 150 || L.t > 300) { later("he never went up to him"); return; } const e = CBZ.cityEar && CBZ.cityEar.who(); if (r > 3.6 || !K.free() || e && e !== w) return; }
      else if (L.ph === "come") {
        if (r > 110 || L.t > 120) { later("lost him"); return; }
        if (r < 2.6) { E().stand(w); if (!K.free()) return; } else {
          // (no way to him: whoever has stood on one spot for twenty-five seconds, longer than any light, does not walk at a wall for a minute. Somebody else comes)
          if (!L.from0 || hyp(L.from0, w.pos) > 1.5) { L.from0 = { x: w.pos.x, z: w.pos.z }; L.slow = 0; } else if ((L.slow += d) > 25) { later("no way to him"); coolT = 6; return; }
          if ((L.go -= d) <= 0) { L.go = 0.6; E().go(w, me.pos.x, me.pos.z, !!L.run); } return; }
      }
      if (L.ph === "come") {
        E().stand(w); w._part = "want"; L.ph = "ask"; L.t = 0; ear(w, 28); B.last = K.day(); B.kind = L.k; B.who = (B.who || []).concat(w.name).slice(-24); if (CBZ.cityMayCome) { ear(w, 0); CBZ.cityMayCome("want", true, w); ear(w, 28); } say(w, L.line + " " + money(L.pay) + ".", 5); return;
      }
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(w, me.pos.x, me.pos.z, 1); if (L.t > 26 || r > 9) { say(w, "Forget it.", 1.8); end("walked off"); } return;
    }
    if (L.ph === "turn") { if (K.gone(L.mark) || K.upset(L.mark) || L.t > 25 || !near(L.mark, 9)) unturned(); return; }
    if (L.then && (L.then[0] -= d) <= 0) { const t = L.then[1]; L.then = null; if (alive(w)) say(w, t, 5); } if (L.left > 0 && (L.left -= d) <= 0) letGo(w);
    if (L.ph === "on") {
      if (own(L)) { KINDS[L.k].step(d); return; }
      if (L.pres) { const c = first(); if (GONE === L.pres || c && c.sid !== L.pres || L.mark && L.mark.dead) { done(); return; } undone(); return; }
      if (L.ruler != null) {
        const Fr = lands(), t = Fr && Fr.towns[L.ruler], m = t && t.mayor; if (!Fr) return; if (L.mark && L.mark.dead) { done(); return; } if (m && m !== L.mark && m.name === L.name) { L.mark = m; m._hitMark = true; wire(m); }
        else if (m && m.name !== L.name && !m.dead) { msg(w.name, L.name + " is out of that house. Keep it."); end("not there any more"); return; }
        if (wrong()) return;
        undone(); return;
      }
      if (L.mark && L.mark.dead) { done(); return; }
      if (L.mark && K.gone(L.mark) && !L.vp) { const m = person(L.name); if (m) { L.mark = m; m._hitMark = true; wire(m); } else if ((L.goneT = (L.goneT || 0) + d) > 20) { msg(w.name, "I heard he left town. Keep the money, and don't call me again."); end("left town"); return; } }
      if (wrong()) return; friends(); undone(); return;
    }
    if (L.ph === "lost") { undone(); return; } if (L.ph === "paid") { if ((g.wanted | 0) > 0) L.seen = true; if (L.t > L.wait) pays(); return; } if (L.ph === "meet") meeting(d);
  }
  // (the President's death is told by presidency.js)
  let GONE = null, heardP = false; const hear = function () { const Z = CBZ.presidency; if (heardP || !Z || !Z.onAssassinated) return; heardP = true; Z.onAssassinated(function (e) { GONE = e && e.victim && e.victim.sid || null; }); };
  let acc = 0, WAS = null;
  CBZ.onUpdate(46.77, function (dt) {
    if (CFG.WANTS === false || g.mode !== "city" || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; if (L && L.mark) L.mark._hitMark = false; L = null; D = null; V = null; MEN = []; M = null; lived = 0; coolT = 60; } if (g.state !== "playing" || !w || !E()) return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; hear(); step(d);
  });
  // somebody else he has robbed or cheated sends for it as well: owes(sum, what is said, how many men, in how many days)
  const sends = function (n, line, men, days) { const B = book(); if (B && !B.debt && n > 0) { B.debt = { n: up50(n), at: now() + (days || 0.5), guns: men || 1, line: line }; K.save(); } };
  // he is at it: somebody is on her way to him or stands there, or he is where it is done. Nobody begins with something else then (city/peds.js mayCome)
  const atIt = function () {
    if (!L) return false; if (L.ph !== "on") return L.ph !== "ring" && L.ph !== "paid" && L.ph !== "lost"; const me = P().pos, q = L.d, c = L.k === "night" ? L.spot && L.spot.q || spotOf(q) : q && q.x != null ? q : L.mark && L.mark.pos;
    return L.k === "ride" || !!L.moved || !!c && hyp(c, me) < 60 && (L.k !== "night" || (q.at - now()) * 24 < 2);
  };
  // whoever paid him has been fetched, and tells them in so many days who it was
  const talks = function (name, days) { const B = book(); if (B && !B.talks) { B.talks = { name: name, at: now() + (days || 0.3) }; K.save(); } };
  CBZ.wants = { KINDS: KINDS, owes: sends, talks: talks, at: atIt, end: end, rows: rows, state: function () { return L ? { k: L.k, ph: L.ph, who: L.who, mark: L.mark, name: L.name, pay: L.pay, dep: L.dep, q: L.q || null, vp: L.vp || null } : null; }, collector: function () { return D; }, live: function () { return L; }, force: function (k) { if (L) end("tools"); coolT = 0; lived = Math.max(lived, 101); return open(k); }, ring: function (k) { if (L) end("tools"); coolT = 0; return rings(k); } };
})();

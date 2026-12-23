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

   A NEW WANT is a row of KINDS: { open(B): may it come, find(): { who, mark, pay, dep, line, where } | null }.

   API  CBZ.wants { state(), force(kind), KINDS, end(why), owes(sum, line, men, days) }        Kept with the life: w.wants
   Flag: CONFIG.WANTS (?cfg_WANTS=0)      LOAD: after firstpeople.js, hitman.js, missed.js, presidency.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.wants) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.WANTS == null) CFG.WANTS = true;
  const hyp = K.hyp, money = K.money, safe = K.safe, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; }, E = function () { return CBZ.cityErrand; };
  const now = function () { return CBZ.dayTime ? +CBZ.dayTime() || 0 : K.day() + K.hour() / 24; }, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const book = function () { const w = K.ledger(); return CFG.WANTS !== false && w ? w.wants || (w.wants = { n: 0, done: 0, last: -9 }) : null; };
  const roll = function (salt) { const B = book(); return hash((B ? B.n : 0) + 1.7, K.day() + 0.3, salt); };
  const up50 = function (n) { return Math.round(n / 50) * 50; }, pick = function (L, salt) { return L[Math.min(L.length - 1, Math.floor(roll(salt) * L.length))]; };
  const msg = function (from, text) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: from === "City Desk" ? "news" : "messages", from: from, text: text, priority: 2 }); }, 0); };
  const gets = function (n) { if (n > 0 && CBZ.city && CBZ.city.addCash) { CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); } };
  const woman = function (p) { return p.gender === "f" || p.female === true; };
  const grown = function (p) { return !p.child && !p.kid && !(CBZ.cityIsChild && CBZ.cityIsChild(p)); };
  // somebody of the street who can stop for a word: nobody at his work, nobody's man
  const about = function (p) { return p && !p.dead && p.pos && p.kind === "civilian" && grown(p) && !p.gang && !p.vendor && !p.vagrant && !p.isFamily && !p.staffPost && !p._post && !p.guard && !p.companion && !p.recruited && !p.controlled && !p.inCar && !p._parked && !p.culled && !p._part && !p._hitMark && !p._powerOf && !p._sid && !(p.ko > 0) && !K.upset(p) && K.level(p); };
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
    return d && d !== "the city" ? "Lives " + (/^(down|up)town$/i.test(d) ? d.toLowerCase() : /island|waterfront|docks/i.test(d) ? "on the " + d.replace(/^the /i, "") : "in " + d.replace(/^The /, "the ")) + "." : of(p, "I'll send you where he is.");
  }
  const asker = function (test) { let b = null, bs = 1e9; const B = book(), had = B && B.who || []; for (const p of CBZ.cityPeds || []) { if (!about(p) || had.indexOf(p.name) >= 0 || test && !test(p)) continue; const d = hyp(p.pos, P().pos); if (d < 9 || d > 80) continue; const s = d + hash(p.pos.x, p.pos.z, 0x3a1) * 30; if (s < bs) { bs = s; b = p; } } return b; };
  // (a man with a name and a life of his own: not a post, not a uniform)
  // (nor one with a price on his head already: who shoots him is paid that as well, and this husband was worth 24,000 more than she had said)
  const lives = function (p) { return p && !p.gang && !(p.bounty > 0) && !p._sid && !p.staffPost && !p._post && !p.guard && !p.vendor && p.kind === "civilian" && /\s/.test(p.name || "") && !/guard|officer|security|sentinel|driver$/i.test(p.name); };
  const bind = function (tier, o) { const c = CBZ.hitmanBind ? safe(function () { return CBZ.hitmanBind(tier, o); }, null) : null; return c && c.ped && !c.ped.dead ? c.ped : null; };
  const KINDS = {
    /* her husband, or the man who robs him in their own business */
    husband: { open: function () { return true; }, find: function () {
      const who = asker(null); if (!who) return null; const f = woman(who), mate = who.partner && !who.partner.dead && who.partner.pos && !who.partner.gang && hyp(who.partner.pos, who.pos) > 40 ? who.partner : null;
      const mark = f && mate && !woman(mate) && lives(mate) ? mate : (function () { for (let i = 0; i < 9; i++) { const m = bind(0, { male: true, minDist: 70, salt: 11 + i * 7 }); if (lives(m)) return m; } return null; })(); if (!mark || mark === who) return null;
      const pay = up50(1500 + (who.wealth || 0.3) * 3500 + roll(0x11) * 900);
      return { who: who, mark: mark, pay: pay, dep: up50(pay * 0.4), line: f ? pick(["My husband. I want him dead.", "My husband hits me. I want him dead."], 0x12) : pick(["My partner is robbing me. I want him dead.", "My brother-in-law. I want him dead."], 0x13), where: whereOf(mark) };
    } },
    /* somebody with money and guns about him */
    rich: { open: function (B) { return B.done >= 1 || (g.respect | 0) >= 12; }, find: function () {
      let mark = bind(1); if (mark && (mark.gang || mark._sid || mark.bounty > 0)) mark = null;
      if (!mark) { let bs = 0.7; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || p.gang || p.vendor || p._sid || p._hitMark || p.bounty > 0 || !p.pos || !grown(p) || p.kind !== "civilian") continue; const w = (p._milli ? 1 : 0) + (p.wealth || 0); if (w > bs && hyp(p.pos, P().pos) > 60) { bs = w; mark = p; } } }
      if (!mark) return null; const who = asker(function (p) { return (p.wealth || 0) > 0.35 && p !== mark && p.partner !== mark; }) || asker(function (p) { return p !== mark; }); if (!who) return null;
      const guns = CBZ.powerGuardsOf ? (safe(function () { return CBZ.powerGuardsOf(mark); }, null) || []).length : 0, pay = up50(14000 + guns * 3500 + roll(0x21) * 9000);
      return { who: who, mark: mark, pay: pay, dep: up50(pay * 0.3), meet: true, line: mark.name + of(mark, pick([" took my company. I want him dead.", " owes me two million. I want him dead."], 0x22)), where: guns ? K.num(Math.min(19, guns)).replace(/^./, function (c) { return c.toUpperCase(); }) + (guns > 1 ? " men" : " man") + " with him, armed." : of(mark, "He doesn't walk alone."), ring: !guns };
    } },
    /* the one the country really has, at his lunch */
    vp: { open: function (B) { return (B.done >= 3 || (g.respect | 0) >= 60) && !!vice(); }, find: function () {
      const v = vice(), lot = v && table(); if (!lot) return null; const who = asker(function (p) { return !woman(p); }); if (!who) return null;
      return { who: who, mark: null, vp: { name: v.name, sid: v.sid, l: [Math.round(lot.cx), Math.round(lot.cz)] }, name: v.name, pay: 250000, dep: 40000, meet: true, line: "The Vice President. I want him dead.", where: "He eats at " + String(lot.building.name || "his table") + " from one to half past two. He isn't alone." };
    } },
  };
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
  function letGo(p) { if (!p) return; p._part = null; if (!p.dead && !p.rage) { E().free(p); p.pause = 0; } }
  // over, and what there was to tidy away
  const ear = function (p, n) { const e = CBZ.cityEar; if (e) { if (n) e.take(p, n); else e.drop(p); } };
  function end(why) { if (!L) return; const l = L, B = book(); L = null; ear(l.who, 0); pinOff(); letGo(l.who); if (l.mark) l.mark._hitMark = false; if (B) { B.live = null; B.why = why; } coolT = 240; K.save(); }
  function keep() { const B = book(); if (B && L) B.live = { k: L.k, who: L.who && L.who.name, name: L.name, pay: L.pay, dep: L.dep, at: L.at, ph: L.ph, vp: L.vp || null }; K.save(); }

  function open(kind) {
    const B = book(); if (!B) return false; const can = kind ? [kind] : ["vp", "rich", "husband"].filter(function (q) { return KINDS[q].open(B); }), k = can.filter(function (q, i) { return i === can.length - 1 || roll(0x31 + i) < 0.55; })[0], o = k && safe(function () { return KINDS[k].find(); }, null); if (!o) return false;
    B.n++; B.who = (B.who || []).concat(o.who.name).slice(-24); L = Object.assign({ k: k, ph: "come", t: 0, go: 0, name: o.mark ? o.mark.name : o.name, at: now() }, o); const w = L.who; w._part = "want"; ear(w, 80); w.cash = Math.max(w.cash | 0, L.pay); if (L.mark) L.mark._hitMark = true; wire(w); if (L.mark) wire(L.mark); return true;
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
    if (L.ph === "turn" && p === L.mark) return [{ label: "Accept", fn: turned }, { label: "Reject", fn: unturned }];
    if (L.ph === "on" && p === L.mark && !L.told && !K.upset(p)) return [{ label: "Somebody wants you dead", fn: tell }];
    return [];
  }

  function accept() {
    ear(L.who, 6);
    const w = L.who; L.known = true; w.nameKnown = true; w.cash = Math.max(0, (w.cash | 0) - L.dep); gets(L.dep);
    L.ph = "on"; L.at = now(); L.t = 0; say(w, money(L.dep) + ". The rest when it's done.", 3); L.then = [2.8, (L.vp ? "" : L.name + ". ") + L.where]; L.left = 7;
    // (what she says of him is so: a man of that money who had nobody has two from now on, his own)
    if (L.ring && L.mark && CBZ.powerPrincipal) safe(function () { CBZ.powerPrincipal(L.mark, { tier: 2, org: "house", lawful: false, role: "Businessman" }); }, 0);
    pinOn(L.mark || spotOf(L.vp), L.name, L.line); keep();
  }
  function reject() { const w = L.who, m = L.mark, B = book(); say(w, pick(["Then you never saw me.", "Forget my face."], 0x41), 2.6); if (B && m && roll(0x42) < 0.35) B.other = { name: m.name, at: now() + 0.6 }; end("no"); }
  function spotOf(v) { const a = A(), l = v && ((a && a.lots) || []).filter(function (q) { return Math.round(q.cx) === v.l[0] && Math.round(q.cz) === v.l[1]; })[0], w = l && K.doorway(l); return w ? { x: w.out.x, z: w.out.z, lot: l } : null; }

  /* ---- "SOMEBODY WANTS YOU DEAD" */
  const ownsMuch = function (m) { return (m.wealth || 0) > 0.6 || !!m._milli || !!(CBZ.powerIs && CBZ.powerIs(m)); };
  function tell() {
    const m = L.mark, rich = ownsMuch(m), c = Math.max(m.cash | 0, rich ? up50(L.pay * 0.7) : 0); L.told = true; m.cash = c; E().stand(m); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(m, P().pos.x, P().pos.z, 3);
    if (rich && alive(L.who)) { L.ph = "turn"; L.t = 0; ear(m, 26); L.more = up50(L.pay * 1.6); say(m, L.who.name + "? Kill " + (woman(L.who) ? "her" : "him") + " instead. " + money(L.more) + ".", 5); return; }
    const n = Math.min(c, 40 + Math.floor(roll(0x51) * 160)); m.cash -= n; gets(n); say(m, "Then I was never here. Thank you.", 3.4);
    m._hitMark = false; E().free(m); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(m, { tag: "want" }); }, 0); fled();
  }
  function fled() { L.ph = "lost"; L.at = now(); L.lost = of(L.mark, "He is gone. You told him."); pinOff(); keep(); }
  function turned() {
    const m = L.mark, w = L.who, dep = Math.min(m.cash | 0, up50(L.more * 0.4)), more = L.more, B = book(); m.cash -= dep; gets(dep); say(m, "Then go.", 2); m.nameKnown = true; m._hitMark = false; E().free(m); letGo(w); w._hitMark = true;
    L = { k: "turned", who: m, mark: w, name: w.name, pay: more, dep: dep, line: w.name + " wanted him dead. Now it is the other way round.", where: "", ph: "on", t: 0, at: now(), known: true, told: true, meet: false }; if (B) B.n++; pinOn(w, w.name, L.line); keep();
  }
  function unturned() { const m = L.mark, B = book(); if (alive(m) && !K.upset(m)) { say(m, "I'll see to it myself, then.", 2.6); E().free(m); } if (m) m._hitMark = false; if (B && roll(0x52) < 0.6 && alive(L.who)) B.other = { name: L.who.name, at: now() + 0.5 }; fled(); }

  /* ---- A POLICEMAN HEARS IT */
  let cop = null, copT = 0;
  function police(d) {
    if ((copT -= d) > 0) return; copT = 0.5; cop = null; if (!L || L.ph !== "on" || (g.wanted | 0) > 0) return;
    for (const c of CBZ.cityCops || []) if (c && !c.dead && c.pos && !c.curTarget && !c.npcTarget && near(c, 4)) { cop = c; break; } if (!cop || cop._wantCop) return; const c = cop, I = CBZ.interactions; if (!I || !I.registerFor) return; c._wantCop = true;
    I.registerFor(c, { id: "want-cop", slot: "i", prio: 70, offer: true, campaignSafe: true, label: function () { return keepWord("Somebody wants a man dead"); }, canShow: function () { return cop === c && !!L && L.ph === "on"; }, onSelect: informed });
  }
  function informed() {
    const c = cop, w = L && L.who; if (!c || !w) return; const n = L.vp ? 5000 : L.meet ? 1500 : 300, dep = L.dep, guns = L.meet ? 2 : 1; say(c, w.name + "? We'll fetch " + (woman(w) ? "her" : "him") + ". " + money(n) + ".", 4); gets(n);
    if (alive(w)) { w.npcWanted = Math.max(w.npcWanted | 0, 1); if (CBZ.cityLaw && CBZ.cityLaw.radio) safe(function () { CBZ.cityLaw.radio(w); }, 0); } const B = book(); end("police"); if (B && roll(0x61) < 0.45) B.debt = { n: dep, at: now() + 0.7, guns: guns, line: "You took money, and then you went to the police." }; K.save();
  }

  /* ---- IT IS DONE */
  function done() {
    const w = L.who, B = book(); pinOff(); B.done++; L.t = 0; L.seen = (g.wanted | 0) > 0; if (!alive(w)) { end("nobody left to pay"); return; }
    L.ph = "paid"; L.wait = 9 + roll(0x71) * 16; L.rest = Math.max(0, L.pay - L.dep); keep();
  }
  function pays() {
    const w = L.who, q = L.meet ? quiet() : null;
    if (!q) { msg(w.name, pick(["I heard it on the radio. " + money(L.rest) + ". Don't ever call me.", of(L.mark, "He is dead. ") + money(L.rest) + ", like I said. We never met."], 0x72)); w.cash = Math.max(0, (w.cash | 0) - L.rest); gets(L.rest); after(); return; }
    // the bigger the money, the less it is sent by telephone: behind some house, and what stands there may be something else
    L.ph = "meet"; L.at = now(); L.q = q; L.false = roll(0x73) < (L.vp ? 0.45 : 0.3); msg(w.name, "Come and get the rest. " + (q.name ? "By " + q.name + ", alone." : "Alone.")); pinOn({ x: q.q.x, z: q.q.z }, money(L.rest), "The rest of it."); keep();
  }
  function quiet() { const me = P().pos, a = A(); let b = null, bs = 1e9; for (const l of (a && a.lots) || []) { if (!l || l.demolished || !l.building || !K.doorway(l)) continue; const d = Math.hypot(l.cx - me.x, l.cz - me.z); if (d < 80 || d > 320) continue; const s = Math.abs(d - 150) + hash(l.cx, l.cz, 0x81) * 120; if (s < bs) { bs = s; b = l; } } const q = b && K.beside(b), n = b && b.building.name; return q ? Object.assign(q, { name: n && !/abandon|derelict/i.test(n) ? n : "" }) : null; }
  let MEN = [];
  function meeting(d) {
    const q = L.q, me = P(), D = hyp(q.q, me.pos); if (now() - L.at > 1) { msg(L.who.name, "You didn't come. Then it's mine."); MEN.forEach(K.off); MEN = []; after(); return; }
    if (!MEN.length) { if (D < 75 && (L.tryT = (L.tryT || 0) - d) <= 0) { L.tryT = 1; for (let i = 0; i < (L.false ? 2 : 1); i++) { const at = { x: q.q.x + i * 1.1, z: q.q.z + i * 0.6, y: q.q.y }, p = K.bring(at, q.w, q.b, { k: "want" + i, seed: "want:" + (book() || {}).n + ":" + i, aggr: L.false ? 0.8 : 0.3, hp: 130, outfit: "suit" }); if (p) { p._part = "want"; p._at = at; MEN.push(p); } } }
      // (nobody could come: then it is sent after all)
      if (D < 9 && (L.none = (L.none || 0) + d) > 16) { msg(L.who.name, "My man didn't get through. " + money(L.rest) + ". Now forget me."); gets(L.rest); after(); } return; }
    const m = MEN.filter(alive); if (!m.length || m.some(function (p) { return p.rage; })) { MEN = []; after(); return; }
    for (const p of m) if (!K.going(p, p._at, d)) K.stand(p, me.pos);
    if (L.met) { if ((L.met += d) > 2.4) { m.forEach(function (p) { if (L.false) K.fights(p, true); else K.off(p); }); MEN = []; after(); } return; }
    if (hyp(m[0].pos, me.pos) > 5 || !K.level(m[0])) return; L.met = 0.01; if (L.false) say(m[0], "You know too much.", 2); else { say(m[0], money(L.rest) + ". Count it at home.", 3); gets(L.rest); }
  }
  // what is left of it: whoever was seen may be named by her
  function after() { const w = L.who, B = book(); if (B && alive(w) && roll(0x91) < (L.seen ? 0.6 : 0.1)) B.talks = { name: w.name, at: now() + 0.8 + roll(0x92) * 0.5 }; end("done"); }

  /* ---- IT IS NOT DONE */
  function owes() { const B = book(); if (B && L.dep > 0) B.debt = { n: L.dep, at: now() + 0.5, guns: L.meet ? 2 : 1, line: "You took money for something." }; }
  function undone() {
    const t = now() - L.at, w = L.who; if (!w || w.dead) { end("the one who asked is dead"); return; }
    if (L.ph === "lost") { if (t > 0.35) { msg(w.name, L.lost + " I want my " + money(L.dep) + " back."); owes(); end("told him"); } return; }
    if (t > 1 && !L.asked) { L.asked = true; msg(w.name, L.vp ? "He had his lunch again today." : "Still breathing. What did I pay you for?"); keep(); }
    if (t > 2) { msg(w.name, "Somebody else does it now. I want my " + money(L.dep) + " back."); const B = book(); if (B && L.mark && !L.vp) B.other = { name: L.mark.name, at: now() + 0.3 }; owes(); end("too late"); }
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
  K.TALKS.push({ who: function () { return D && D.ph === "ask" && alive(D.men[0]) && near(D.men[0], 5) ? D.men[0] : null; }, name: function () { return ""; }, set: function () { const n = D.q.n, R = []; if ((g.cash | 0) >= n) R.push({ id: "want-back", label: "Here's " + money(n), fn: function () { if (!CBZ.city.spend(n)) return; say(D.men[0], "Smart.", 2); D.men.forEach(K.off); D = null; if (CBZ.sfx) CBZ.sfx("coin"); } }); R.push({ id: "want-no", label: "Come and take it", fn: function () { D.t = 99; } }); return R; } });

  /* ---- WHAT THE DAYS DO BY THEMSELVES */
  const person = function (name) { for (const p of CBZ.cityPeds || []) if (p && p.name === name && !p.dead) return p; return null; };
  function days(B) {
    const o = B.other; if (o && now() > o.at) { const m = person(o.name); if (!m) B.other = null; else if (hyp(m.pos, P().pos) > 90 && K.unseen(m.pos)) { B.other = null; m._hitMark = false; if (CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(m, { fromX: m.pos.x + 2, fromZ: m.pos.z, byPlayer: false }, "shot"); }, 0); msg("City Desk", m.name + " was found shot. Nobody has been arrested."); K.save(); } }
    const t = B.talks; if (t && now() > t.at && K.free()) { B.talks = null; msg("City Desk", "Police have arrested " + t.name + ", who has told them who was paid."); if (CBZ.cityMissed && CBZ.cityMissed.accuse) CBZ.cityMissed.accuse("murder", P().pos); K.save(); }
  }

  /* ---- THE VICE PRESIDENT AT HIS LUNCH: he is there from one to half past two, with his detail */
  let V = null;
  function lunchOver() { const p = V && V.p; V = null; if (!p) return; if (CBZ.powerDissolve) safe(function () { CBZ.powerDissolve(p); }, 0); if (!p.dead) K.off(p); }
  function lunch(d) {
    const v = L && L.vp; if (!v || L.ph !== "on") { lunchOver(); return; }
    if (V && V.p.dead) { V = null; done(); return; } const r = vice(); if (!r || r.sid !== v.sid) { V = null; done(); return; }
    const h = K.hour(), there = h >= 13 && h < 14.5, s = L.spot || (L.spot = spotOf(v)); if (!s) return;
    if (V) { if (K.gone(V.p)) { V = null; L.mark = null; return; } if (!there && !V.p.rage) { lunchOver(); L.mark = null; return; } if (!K.upset(V.p) && !K.going(V.p, V.at, d)) K.stand(V.p, V.face); return; }
    // (from two hundred and forty metres on: his detail takes its places where nobody watches it come, city/power.js)
    if (!there || hyp(s, P().pos) > 240 || (L.vT = (L.vT || 0) - d) > 0) return; L.vT = 2; const q = K.beside(s.lot), p = q && K.bring(q.q, q.w, q.b, { k: "vp", seed: "vp:" + v.sid, name: v.name, outfit: "suit", age: 58, wealth: 0.95, hp: 140, aggr: 0.1 }); if (!p) return;
    p.nameKnown = true; if (v.sid) p._sid = v.sid; p._hitMark = true; V = { p: p, at: q.q, face: { x: q.w.out.x - q.w.nx * 6, z: q.w.out.z - q.w.nz * 6 } }; L.mark = p; wire(p); if (CBZ.powerPrincipal) safe(function () { CBZ.powerPrincipal(p, { tier: 4, org: "state", lawful: true, role: "Vice President" }); }, 0); pinOn(p, L.name, L.line);
  }

  /* ---- THE STEP, four times a second */
  function step(d) {
    const B = book(), me = P(); if (!B || !me || !me.pos || me.dead) return; days(B); collector(B, d); police(d); lunch(d); if (coolT > 0) coolT -= d;
    if (!L) {
      // (a save opened with one in it: it goes on if both are still about)
      if (B.live && lived > 6) { const q = B.live, w = person(q.who), m = q.vp ? null : person(q.name); B.live = null; if (w && (m || q.vp) && q.ph === "on") { L = { k: q.k, who: w, mark: m, name: q.name, pay: q.pay, dep: q.dep, at: q.at, vp: q.vp, ph: "on", t: 0, known: true, line: "Half is paid.", where: "", meet: q.k === "rich" || q.k === "vp" }; if (m) { m._hitMark = true; wire(m); } pinOn(m || spotOf(q.vp), q.name, L.line); keep(); } return; }
      const h = K.hour(); if (coolT > 0 || lived < 100 || B.last === K.day() || h < 9.5 || h > 23 || rules() || !K.free() || !K.outside() || D || CBZ.hitmanJobs && CBZ.hitmanJobs.state && safe(function () { return CBZ.hitmanJobs.state(); }, null)) return; if (CBZ.cityMayCome && !CBZ.cityMayCome("want")) { coolT = 20; return; }
      if (open()) { B.last = K.day(); if (CBZ.cityMayCome) { ear(L.who, 0); CBZ.cityMayCome("want", true, L.who); ear(L.who, 80); } } else coolT = 25; return;
    }
    L.t += d; const w = L.who;
    if (L.ph === "come" || L.ph === "ask") {
      if (K.gone(w) || K.upset(w) || CBZ.cityNoTime && CBZ.cityNoTime() || L.mark && L.mark.dead) { end("not now"); return; } const r = hyp(w.pos, me.pos);
      if (L.ph === "come") { if (r > 110 || L.t > 75) { B.last = -9; end("lost him"); return; } if (r < 2.6 && K.free()) { E().stand(w); L.ph = "ask"; L.t = 0; ear(w, 28); say(w, L.line + " " + money(L.pay) + ".", 5); return; } if ((L.go -= d) <= 0) { L.go = 0.6; E().go(w, me.pos.x, me.pos.z); } return; }
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(w, me.pos.x, me.pos.z, 1); if (L.t > 26 || r > 9) { say(w, "Forget it.", 1.8); end("walked off"); } return;
    }
    if (L.ph === "turn") { if (K.gone(L.mark) || K.upset(L.mark) || L.t > 25 || !near(L.mark, 9)) unturned(); return; }
    if (L.then && (L.then[0] -= d) <= 0) { const t = L.then[1]; L.then = null; if (alive(w)) say(w, t, 5); } if (L.left > 0 && (L.left -= d) <= 0) letGo(w);
    if (L.ph === "on") {
      if (L.mark && L.mark.dead) { done(); return; }
      if (L.mark && K.gone(L.mark) && !L.vp) { const m = person(L.name); if (m) { L.mark = m; m._hitMark = true; wire(m); } else if ((L.goneT = (L.goneT || 0) + d) > 20) { msg(w.name, "Left town, they say. Keep it, and lose my number."); end("left town"); return; } }
      undone(); return;
    }
    if (L.ph === "lost") { undone(); return; } if (L.ph === "paid") { if ((g.wanted | 0) > 0) L.seen = true; if (L.t > L.wait) pays(); return; } if (L.ph === "meet") meeting(d);
  }
  let acc = 0, WAS = null;
  CBZ.onUpdate(46.77, function (dt) {
    if (CFG.WANTS === false || g.mode !== "city" || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; if (L && L.mark) L.mark._hitMark = false; L = null; D = null; V = null; MEN = []; M = null; lived = 0; coolT = 60; } if (g.state !== "playing" || !w || !E()) return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; step(d);
  });
  // somebody else he has robbed or cheated sends for it as well: owes(sum, what is said, how many men, in how many days)
  const sends = function (n, line, men, days) { const B = book(); if (B && !B.debt && n > 0) { B.debt = { n: up50(n), at: now() + (days || 0.5), guns: men || 1, line: line }; K.save(); } };
  CBZ.wants = { KINDS: KINDS, owes: sends, end: end, rows: rows, state: function () { return L ? { k: L.k, ph: L.ph, who: L.who, mark: L.mark, name: L.name, pay: L.pay, dep: L.dep, q: L.q || null, vp: L.vp || null } : null; }, collector: function () { return D; }, force: function (k) { if (L) end("tools"); coolT = 0; lived = Math.max(lived, 101); return open(k); } };
})();

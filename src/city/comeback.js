/* ============================================================
   city/comeback.js: THE EXECUTIVE'S WAY BACK UP. (Gang City)

   Read as the Executive: ten million gone in five seconds, a quarter of a million owed,
   and then a street in which nothing had to do with him ever again. The fiftieth floor
   stood empty over the city for the rest of his life.

     DAY TWO        Howard Pell rings. He kept his chair, at Apex now. They would take
                    Sterling back, in pieces: three things they cannot get themselves
     THE BANKER     Martin Crewe, on the bank's steps at noon. He signed something forty
                    families will lose their homes over. Carry something for him and he
                    gives up the file; or say you know about his Thursdays
     THE WIDOW      Ruth Ames, at her door. Her husband's shares lie in a drawer and she
                    does not know what they are worth. Tell her, or do not
     THE RIVAL      Victor Sloan, before the casino in the evening, a man beside him. He
                    holds the lease of the fiftieth floor. Buy it, take it, or show him
                    the letter Mrs. Ames kept, if she had a reason to give it to you
     THE STEPS      Pell stands at the foot of the tower; what is brought to him comes off
                    the debt. While he is worth something to them no collector comes
     THE FLOOR      Apex's man stands behind his desk. It is his chair again, and pays him
                    every day at that desk; or he sets it alight, and nobody owes anybody
                    anything: the papers were up there

   PEOPLE REMEMBER. Three doors, each straight or crooked. Mrs. Ames has a grandson.
   Crewe talks to the paper. Whoever was crooked twice hears upstairs that he is one of
   them now, and the lawyers cost him part of every day.

   Saved with the life (w.back).
   API  CBZ.comeback { working(), state() }
   Flag: CONFIG.COMEBACK (?cfg_COMEBACK=0)
   LOAD: after city/firstpeople.js (its people), origins.js, structural.js, mission.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.comeback) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.COMEBACK == null) CFG.COMEBACK = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; };
  const OFF = { crewe: 60000, straight: 40000, cheap: 90000, sloan: 60000 }, LEASE = 12000, DRAW = 1500, LAWYER = 350, THERE = 95;
  const post = function (from, text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); }, 0); };
  const pin = function (lot, label) { const w = lot && K.doorway(lot), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, label); }, 0); };

  // { n: 0 not rung | 1 Crewe | 2 Ames | 3 Sloan | 4 go up | 5 over, has: it is in his coat, did: { crewe, ames, sloan: "s" | "c" }, end: "his" | "burnt" }
  function book() { const w = K.ledger(); return w && w.originPlayed && w.origin === "exec" && !CBZ.frontier ? w.back || (w.back = { n: 0, has: 0, did: {} }) : null; }
  const crooked = function (B) { let n = 0; for (const k in B.did) if (B.did[k] === "c") n++; return n; };

  /* ---- THE ADDRESSES: the same ones every time, off the city as it stands */
  let AD = null;
  function places() {
    const a = A(); if (!a) return null; if (AD && AD.a === a) return AD; const mt = CBZ.cityMegaTower && CBZ.cityMegaTower(), tower = mt && mt.lot; if (!tower || !tower.building || !tower.building.execOffice) return null;
    const near = function (list, ok, want) { let b = null, bd = 1e9; for (const l of list || []) { if (!l || l.demolished || !l.building || !l.building.door || l === tower || !ok(l)) continue; const d = Math.abs(Math.hypot(l.cx - tower.cx, l.cz - tower.cz) - want); if (d < bd) { bd = d; b = l; } } return b; };
    const kind = function (k) { return function (l) { return l.kind === k; }; }, home = function (l) { const h = l.building.home; return !!h && !h.listed && !h.flagship; };
    AD = { a: a, tower: tower, bank: near(a.lots, kind("bank"), 0), home: near(a.homeLots, home, 230), child: near(a.homeLots, home, 120), club: near(a.lots, kind("casino"), 0) || near(a.lots, kind("bar"), 0) }; if (AD.child === AD.home) AD.child = near(a.homeLots, function (l) { return home(l) && l !== AD.home; }, 120);
    return AD;
  }
  const where = function (lot) { const Z = CBZ.cityZillow, r = lot && Z && Z.listingForLot ? K.safe(function () { return Z.listingForLot(lot); }, null) : null, ad = lot && lot.address; return ad ? ad.num + " " + ad.street : r && r.address ? String(r.address).replace(/,\s*$/, "") : lot && lot.building && lot.building.name || "the usual place"; };
  // what he is told to do now: on the phone, and the map has it
  function told(B) {
    const D = places(); if (!D) return;
    if (B.has) { post("Howard Pell", "I'm down at the tower's door. Bring it."); pin(D.tower, "Howard Pell"); return; }
    if (B.n === 1) { post("Howard Pell", "Martin Crewe, the bank, " + where(D.bank) + ". He stands on the steps from eleven till four. The Harmon file."); pin(D.bank, "Martin Crewe"); }
    if (B.n === 2) { post("Howard Pell", "Ruth Ames, " + where(D.home) + ". A widow. Four thousand shares in a drawer, and we need them."); pin(D.home, "Ruth Ames"); }
    if (B.n === 3) { post("Howard Pell", "Victor Sloan has the lease of fifty. He's outside " + (D.club.building.name || "the casino") + " from six. He doesn't go alone."); pin(D.club, "Victor Sloan"); }
    if (B.n === 4) { post("Howard Pell", "Fiftieth floor. Graves is waiting. I'll stay down here."); pin(D.tower, "The fiftieth floor"); }
  }
  function off(n, B) { g.cityDebt = Math.max(0, (g.cityDebt || 0) - n); post("Apex Brokerage", "Received. " + money(n) + " off your balance. " + money(g.cityDebt) + " outstanding."); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); B.has = 0; B.n++; B.wait = 0; K.save(); }
  const coat = function (B, how, who) { B.did[who] = how; B.has = 1; K.save(); if (CBZ.sfx) CBZ.sfx("pickup"); told(B); };

  /* ---- THE CALL */
  let CALL = null, lived = 0;
  function rings(dt) {
    const B = book(); if (CALL) { if ((CALL.t -= dt) > 0) return; const l = CALL.L.shift(); if (l) { if (CBZ.speech && CBZ.speech.phone) CBZ.speech.phone(l, { secs: 3.4 }); CALL.t = 3.7; return; } CALL = null; B.n = 1; K.save(); told(B); return; }
    if (!B || B.n || lived < 8 || day() < 1 || hour() < 9.5 || hour() > 20 || !K.free() || !places() || CBZ.mission && CBZ.mission.busy && CBZ.mission.busy()) return;
    if (!((g.cityDebt || 0) > 0)) { B.n = 5; B.end = "paid"; K.save(); return; }               // (he has paid it himself: nobody up there wants anything of him)
    CALL = { t: 0.1, L: ["Marcus? It's Howard. Howard Pell. I'm at Apex now.", "They'd take you back. In pieces. I talked to them.", "There are three things they can't get themselves.", "You get them, and it comes off what you owe."] };
  }

  /* ---- what one carries for Crewe */
  let RUN = null; const running = function () { return !!(RUN && RUN.alive && RUN.alive()); };
  function carries(m) {
    const D = places(), B = book(), to = D.child && K.doorway(D.child), at = { x: m.q.x, z: m.q.z }; if (!to || !CBZ.mission || !CBZ.mission.start) return ["Never mind. Take the file. Take it."]; if (CBZ.mission.busy && CBZ.mission.busy()) return ["You've got your hands full. Come back after."];
    RUN = CBZ.mission.start({ id: "crewe", title: "For Martin Crewe", giver: "Crewe", announce: false, stages: [
      { id: "there", text: "To his daughter's door", goal: "reach", at: { x: to.out.x, z: to.out.z }, label: "His daughter", radius: 3.4, onDone: function () { K.putDown({ x: to.out.x, z: to.out.z }); if (CBZ.sfx) CBZ.sfx("pickup"); } },
      { id: "back", text: "Back to Crewe", goal: "reach", at: at, label: "Martin Crewe", radius: 5, onDone: function () { B.ran = 1; K.parcel(null); K.save(); } }] });
    K.parcel(CBZ.playerChar || null); return ["Leave it at her door. She won't open to me.", "It's her mother's. She should have it."];
  }

  /* ---- WHO STANDS WHERE */
  let guard = null; const working = function (n) { const B = book(); return !!B && B.n === n && !B.has; };
  const CO = K.company({
    pell: { name: "Howard Pell", g: "m", age: 49, wears: "suit", known: true, near: THERE, here: function () { const B = book(); return !!B && B.n > 0 && B.n < 4 && !!B.has && hour() >= 7.5 && hour() < 23; }, at: function () { return K.beside(places().tower); },
      says: function () { const n = book().n; return [n === 1 ? "Marcus. You look terrible. Have you got it?" : n === 2 ? "That was quick. Show me." : "Is that what I think it is?"]; },
      ask: function () { const B = book(), n = B.n; if (!B.has) return []; return [["Here", "", function () {
        const c = B.did, slice = n === 1 ? OFF.crewe : n === 2 ? (c.ames === "c" ? OFF.cheap : OFF.straight) : OFF.sloan, L = n === 1 ? [c.crewe === "c" ? "How did you get it out of him? No. Don't tell me." : "He just gave it to you? Crewe? Well."] : n === 2 ? [c.ames === "c" ? "Two hundred. My God, Marcus. They'll love you." : "Nine thousand? They'd have given her two."] : ["That's it. That's the lease. They have nobody else now."];
        off(slice, B); L.push(n < 3 ? "The next one I'll write you." : "Go up. Graves wants to see you himself."); setTimeout(function () { const Q = book(); if (Q && !Q.has) told(Q); }, 5200); return L; }], ["Why are you doing this?", "You gave me my first chair. I count, too."]]; } },
    crewe: { name: "Martin Crewe", g: "m", age: 55, wears: "suit", near: THERE, here: function () { return working(1) && hour() >= 11 && hour() < 16.5; }, at: function () { const D = places(); return D.bank ? K.beside(D.bank) : null; },
      says: function () { const B = book(); return running() ? ["Her door. Then come back to me."] : B.ran ? ["She took it in? I saw the light go on, from here.", "Then take the file. I'll say I lost it."] : ["I'm at lunch. Do I know you?"]; },
      ask: function () { const B = book(); if (running()) return []; if (B.ran) return [["The file", "Forty families. Tell somebody, if you ever can.", function () { coat(B, "s", "crewe"); }]];
        return [["Apex sent me. The Harmon file", ["Forty families out by spring. I signed it.", "I'll give it to you. Do one thing for me first."], function (m) { m.asked = 1; }]].concat(CO.men.crewe && CO.men.crewe.asked ? [["What thing?", "", carries]] : [], [["Your wife should know about Thursdays", "You're all the same. There. Take it. Take it.", function () { coat(B, "c", "crewe"); B.paper = day() + 2; K.save(); }]]); } },
    ames: { name: "Ruth Ames", g: "f", age: 74, wears: "blouse", near: THERE, here: function () { return working(2) && hour() >= 8 && hour() < 20; }, at: function () { const D = places(); return D.home ? K.beside(D.home) : null; },
      says: function () { return ["If it's about the roof, I can't pay before March."]; },
      ask: function () { const B = book(), m = CO.men.ames; if (!m || !m.asked) return [["It's about your husband's shares", ["The paper in his drawer? Is that worth something?"], function (q) { q.asked = 1; }]];
        return [["Nine thousand dollars", ["That much? And you come here and tell me that?", "Take this too. A Mr. Sloan wrote it to my husband."], function () { B.letter = 1; coat(B, "s", "ames"); }], ["Two hundred, if you're lucky", "Then take them. They're only in my way.", function () { coat(B, "c", "ames"); B.grandson = day() + 1; K.save(); }]]; } },
    sloan: { name: "Victor Sloan", g: "m", age: 47, wears: "suit", tough: 1, near: THERE, here: function () { return working(3) && (hour() >= 18 || hour() < 2); }, at: function () { const D = places(); return D.club ? K.beside(D.club) : null; },
      came: function (p) { if (book().did.crewe === "s" && hour() >= 22) return; const q = { x: p.pos.x + 1.3, z: p.pos.z + 0.9 }; guard = K.person(q, { k: "dunn", seed: "dunn", name: "Ed Dunn", outfit: "security", aggr: 0.8, hp: 150 }); if (guard) K.stand(guard, null); },
      says: function () { return ["Sterling. I heard you jumped."]; },
      down: function () { const B = book(); if (B && B.n === 3 && !B.has) coat(B, "c", "sloan"); },
      ask: function () { const B = book(), L = []; if (B.letter) L.push(["Mrs. Ames kept your letter", ["Give me that. Here's your lease. Get out of my sight."], function () { B.letter = 0; coat(B, "s", "sloan"); }]);
        if (!CO.men.sloan || !CO.men.sloan.asked) L.push(["What do you want for the lease?", money(LEASE) + ". Cash. You'd never have it.", function (m) { m.asked = 1; }]); else if ((g.cash || 0) >= LEASE) L.push(["Here's twelve thousand", "Well. There you are. Enjoy the view.", function () { if (CBZ.city.spend(LEASE)) coat(B, "s", "sloan"); }]);
        L.push(["Hand it over", "Dunn. Show Mr. Sterling the way home.", function (m) { const w = guard && !guard.dead ? guard : m.p; setTimeout(function () { if (!K.gone(w)) K.fights(w, w === guard); }, 900); }]); return L; } },
    graves: { name: "Mr. Graves", g: "m", age: 60, wears: "suit", known: true, near: 60, here: function () { const B = book(); return !!B && B.n === 4; }, at: function () { const o = places().tower.building.execOffice; return { q: { x: o.spawn.x, z: o.spawn.z, y: o.floorY }, floorY: o.floorY }; },          // (he is up there before the lift is)
      says: function () { const B = book(), c = crooked(B); return [c >= 2 ? "Mr. Sterling. You did well. You're one of us now." : c ? "Mr. Sterling. Not all of it was pretty." : "You did it the long way. We noticed.", c ? "The chair is yours. The lawyers come off the top." : "The chair is yours. What's left, the firm pays."]; },
      ask: function () { const B = book(); return [["It's my chair", ["Then sit down. There's an envelope here every day."], function () { g.cityDebt = 0; B.n = 5; B.end = "his"; B.paid = day() - 1; const w = K.ledger(); if (w.first) w.first.owed = null; if (CBZ.city.addRespect) CBZ.city.addRespect(40); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); K.save(); }], ["Keep it. Get out", "", burn]]; } },
  });
  function onFloor() { const D = places(), o = D && D.tower.building.execOffice, p = P(); return !!(o && p && p.pos && Math.abs((p.pos.y || 0) - o.floorY) < 2.2 && Math.hypot(p.pos.x - D.tower.cx, p.pos.z - D.tower.cz) < 60); }

  /* ---- OR BURNT. The papers were up there: what he owed, and the forty families */
  let FIRE = null;
  function burn(m) {
    const D = places(), o = D.tower.building.execOffice, B = book(), THREE = window.THREE; B.n = 5; B.end = "burnt"; g.cityDebt = 0; const w = K.ledger(); if (w.first) w.first.owed = null; K.save(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.structure && CBZ.structure.burnFloor) K.safe(function () { CBZ.structure.burnFloor(D.tower, Math.round(o.floorY / (D.tower.building.FH || 3.2))); }, 0);
    const root = A() && A().root; FIRE = { t: 0, f: [] }; if (THREE && root && CBZ.carFlame) for (const q of [[-0.7, 0], [0.1, 0.15], [0.8, -0.1]]) { const G = new THREE.Group(), f = CBZ.carFlame.make([[-0.12, 0, 0], [0.12, 0, 0]]); G.position.set(o.desk.x + q[0], o.floorY + 0.8, o.desk.z + q[1]); G.rotation.x = Math.PI / 2; G.add(f); root.add(G); FIRE.f.push({ G: G, f: f }); }
    if (CBZ.cityCrime) K.safe(function () { CBZ.cityCrime(90, { x: o.desk.x, z: o.desk.z, type: "arson" }); }, 0); if (CBZ.city.addRespect) CBZ.city.addRespect(60);
    setTimeout(function () { post("Howard Pell", "I can see it from the street. All of it. I'm out of a job. Thank you, Marcus."); }, 9000);
    return ["You're out of your mind. You're out of your mind!"];
  }
  function flames(dt) { if (!FIRE) return; FIRE.t += dt; const k = Math.min(1, FIRE.t / 2.5) * (FIRE.t > 50 ? Math.max(0, 1 - (FIRE.t - 50) / 6) : 1); for (const q of FIRE.f) CBZ.carFlame.set(q.f, k, k, dt, -1e4); if (FIRE.t > 56) { for (const q of FIRE.f) if (q.G.parent) q.G.parent.remove(q.G); FIRE = null; } }

  /* ---- AND WHAT COMES OF IT */
  function envelope() { const B = book(), D = places(); if (!B || B.end !== "his" || !onFloor() || B.paid === day()) return null; const o = D.tower.building.execOffice; return hyp(o.desk, P().pos) < 2.6 ? Math.max(400, DRAW - LAWYER * crooked(B)) : null; }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { if (CFG.COMEBACK === false || g.mode !== "city") return null; const n = envelope(); return n ? { name: "Sterling Capital", set: [{ id: "firm-draw", label: "Take the envelope, " + money(n), fn: take }] } : null; });
  function take() { const n = envelope(), B = book(); if (!n) return; B.paid = day(); CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); K.save(); }
  let wired = false; const DESK = { pos: { x: 0, y: 0, z: 0 }, x: 0, z: 0 };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "firm-desk", kind: "firmdesk", radius: 2.6, prio: 8, driving: false, find: function () { if (!envelope()) return null; const o = places().tower.building.execOffice; DESK.x = DESK.pos.x = o.desk.x; DESK.z = DESK.pos.z = o.desk.z; DESK.pos.y = o.floorY + 0.9; return DESK; }, options: [{ id: "firm-draw", slot: "e", prio: 5, campaignSafe: true, label: function () { return "Take the envelope, " + money(envelope() || 0); }, canShow: function () { return !!envelope(); }, onSelect: take }] });
    if (I.describe) I.describe("firmdesk", function () { return { label: "Sterling Capital", note: "" }; });
  }
  let SON = null;
  function after(dt) {
    const B = book(), p = P(); if (!B) return;
    if (B.paper && day() >= B.paper && hour() >= 8) { B.paper = 0; K.save(); if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "news", from: "The Herald", text: "Banker resigns over the Harmon file. \"I was blackmailed,\" says Crewe. He names Marcus Sterling.", priority: 2 }); }, 0); if (CBZ.city.addRespect) CBZ.city.addRespect(-10); }
    if (SON) { if (K.gone(SON) || !SON.rage && (SON._t = (SON._t || 0) + dt) > 90) SON = null; else if (!SON.rage && SON._w == null) { const D = hyp(SON.pos, p.pos); if (D > 110) { if (CBZ.cityUnpostNpc) K.safe(function () { CBZ.cityUnpostNpc(SON); }, 0); SON = null; B.grandson = day(); return; } if (D < 2.6) { SON._w = 1; K.stand(SON, p.pos); K.say(SON, "You gave my grandmother two hundred dollars."); setTimeout(function () { if (SON) K.fights(SON, false); }, 2600); } else if ((SON._g = (SON._g || 0) - dt) <= 0) { SON._g = 0.6; CBZ.cityErrand.go(SON, p.pos.x, p.pos.z); } } return; }
    if (B.grandson && day() >= B.grandson && hour() >= 10 && hour() < 22 && K.free() && K.outside() && lived > 40) { const q = K.spot({ x: p.pos.x, y: p.pos.y || 0, z: p.pos.z }, 22, 40, day() * 1.7); if (q) SON = K.person(q, { k: "grandson", seed: "grandson", name: "Danny Ames", outfit: "hoodie", aggr: 0.85, hp: 120 }); if (SON) { B.grandson = 0; K.save(); } }
  }

  let acc = 0, WAS = null;
  CBZ.onUpdate(46.7, function (dt) {
    if (CFG.COMEBACK === false || g.mode !== "city" || CBZ.frontier) return; flames(dt); const w = g.cityWorld || null; if (w !== WAS) { WAS = w; CALL = null; RUN = null; AD = null; SON = null; guard = null; lived = 0; CO.clear(); } if (g.state !== "playing" || !w || w.origin !== "exec") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || P().dead || !CBZ.cityErrand) return; rings(d); wire(); after(d); const B = book(); if (!B || !places()) return; if (guard && (guard.dead || guard.ko > 0) && CO.men.sloan && B.n === 3 && !B.has) { K.say(CO.men.sloan.p, "Take it! Take it, then."); coat(B, "c", "sloan"); } if (guard && !(CO.men.sloan) && !guard.rage) { if (!guard.dead) K.off(guard); guard = null; } CO.tick(d);
  });
  CBZ.comeback = { working: function () { const B = CFG.COMEBACK === false ? null : book(); return !!(B && B.n > 0 && B.n < 5); }, state: function () { const B = book(), D = B && places(); return B ? { n: B.n, has: B.has, did: B.did, end: B.end || "", at: D ? { bank: where(D.bank), home: where(D.home), child: where(D.child), club: D.club && D.club.building.name } : null, there: Object.keys(CO.men), son: !!SON } : null; } };
})();

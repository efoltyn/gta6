/* ============================================================
   city/comeback.js: THE EXECUTIVE'S FLOOR. (Gang City)

   Ten million gone in five seconds, a quarter of a million owed, and the fiftieth floor stands over the city.

     PELL       writes on the second day: "Victor Sloan has the lease of your floor. Get it, and your debt is gone."
     SLOAN      stands before the casino in the evening with a man beside him. Buy it, or take it
     THE FLOOR  Pell waits at the foot of the tower. Then it is his chair again, and pays him every day at that desk
     OR FIRE    the papers of what he owes are up there. "Burn papers", with Pell or without him: nobody owes anybody
                anything, the police come, and there is no chair

   Saved with the life (w.back { n: 1 he has been told, since, has: it is in his coat, end: "his" | "burnt" | "paid", paid: day }).
   API  CBZ.comeback { working(), state() }
   Flag: CONFIG.COMEBACK (?cfg_COMEBACK=0)
   LOAD: after city/firstpeople.js (its people), origins.js, structural.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.comeback) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.COMEBACK == null) CFG.COMEBACK = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; };
  const LEASE = 12000, DRAW = 1500, DAYS = 3;
  const post = function (from, text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); }, 0); };
  const pin = function (lot, label) { const w = lot && K.doorway(lot), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, label); }, 0); };
  function book() { const w = K.ledger(); if (!w || !w.originPlayed || w.origin !== "exec" || CBZ.frontier) return null; const B = w.back || (w.back = { n: 0, has: 0 }); if (B.did) { delete B.did; if (!B.end) { B.n = 0; B.has = 0; } } return B; }

  /* ---- THE ADDRESSES: the same ones every time, off the city as it stands */
  let AD = null;
  function places() {
    const a = A(); if (!a) return null; if (AD && AD.a === a) return AD; const mt = CBZ.cityMegaTower && CBZ.cityMegaTower(), tower = mt && mt.lot; if (!tower || !tower.building || !tower.building.execOffice) return null;
    const near = function (k) { let b = null, bd = 1e9; for (const l of a.lots || []) { if (!l || l.demolished || !l.building || !l.building.door || l === tower || l.kind !== k) continue; const d = Math.hypot(l.cx - tower.cx, l.cz - tower.cz); if (d < bd) { bd = d; b = l; } } return b; };
    return (AD = { a: a, tower: tower, club: near("casino") || near("bar") });
  }

  let lived = 0, guard = null;
  function told() {
    const B = book(); if (!B || B.n || B.end || lived < 8 || day() < 1 || hour() < 9.5 || hour() > 20 || !K.free() || !places() || !places().club) return;
    if (!((g.cityDebt || 0) > 0)) { B.end = "paid"; K.save(); return; }                         // (he has paid it himself: nobody up there wants anything of him)
    B.n = 1; B.since = day(); K.save(); post("Howard Pell", "Victor Sloan has the lease of your floor. Get it, and your debt is gone."); pin(places().club, "Victor Sloan");
  }
  function got() { const B = book(); if (!B || B.has || B.end) return; B.has = 1; K.save(); if (CBZ.sfx) CBZ.sfx("pickup"); post("Howard Pell", "Bring it to the tower. I'm at the door."); pin(places().tower, "Howard Pell"); }
  const his = function () { const B = book(); g.cityDebt = 0; B.has = 0; B.end = "his"; B.paid = day() - 1; const w = K.ledger(); if (w.first) w.first.owed = null; if (CBZ.city.addRespect) CBZ.city.addRespect(40); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); K.save(); };

  /* ---- WHO STANDS WHERE */
  const CO = K.company({
    pell: { name: "Howard Pell", g: "m", age: 49, wears: "suit", known: true, here: function () { const B = book(); return !!B && !B.end && !!B.has && hour() >= 7.5 && hour() < 23; }, at: function () { return K.beside(places().tower); },
      says: function () { return ["Marcus. Have you got it?"]; }, ask: function () { const B = book(); return B && B.has ? [["Hand it over", "Your debt is gone. Go up, it's your chair.", his]] : []; } },
    sloan: { name: "Victor Sloan", g: "m", age: 47, wears: "suit", tough: 1, here: function () { const B = book(); return !!B && B.n === 1 && !B.has && !B.end && (hour() >= 18 || hour() < 2); }, at: function () { return K.beside(places().club); },
      came: function (p) { guard = K.person({ x: p.pos.x + 1.3, z: p.pos.z + 0.9 }, { k: "dunn", seed: "dunn", name: "Ed Dunn", outfit: "security", aggr: 0.8, hp: 150 }); if (guard) K.stand(guard, null); },
      says: function () { return ["Sterling. I heard you jumped."]; }, down: got,
      ask: function () { const L = [["Demand lease", "Show him the way home.", function (m) { const w = guard && !guard.dead ? guard : m.p; setTimeout(function () { if (!K.gone(w)) K.fights(w, w === guard); }, 900); }]]; if ((g.cash || 0) >= LEASE) L.unshift(["Buy lease " + money(LEASE), "Enjoy the view.", function () { if (CBZ.city.spend(LEASE)) got(); }]); return L; } },
  });
  function onFloor() { const D = places(), o = D && D.tower.building.execOffice, p = P(); return !!(o && p && p.pos && Math.abs((p.pos.y || 0) - o.floorY) < 2.2 && Math.hypot(p.pos.x - D.tower.cx, p.pos.z - D.tower.cz) < 60); }

  /* ---- OR BURNT. The papers of what he owes are up there */
  let FIRE = null;
  function burn() {
    const D = places(), o = D.tower.building.execOffice, B = book(), THREE = window.THREE; B.end = "burnt"; B.has = 0; g.cityDebt = 0; const w = K.ledger(); if (w.first) w.first.owed = null; K.save(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.structure && CBZ.structure.burnFloor) K.safe(function () { CBZ.structure.burnFloor(D.tower, Math.round(o.floorY / (D.tower.building.FH || 3.2))); }, 0);
    const root = A() && A().root; FIRE = { t: 0, f: [] }; if (THREE && root && CBZ.carFlame) for (const q of [[-0.7, 0], [0.1, 0.15], [0.8, -0.1]]) { const G = new THREE.Group(), f = CBZ.carFlame.make([[-0.12, 0, 0], [0.12, 0, 0]]); G.position.set(o.desk.x + q[0], o.floorY + 0.8, o.desk.z + q[1]); G.rotation.x = Math.PI / 2; G.add(f); root.add(G); FIRE.f.push({ G: G, f: f }); }
    if (CBZ.cityCrime) K.safe(function () { CBZ.cityCrime(90, { x: o.desk.x, z: o.desk.z, type: "arson" }); }, 0); if (CBZ.city.addRespect) CBZ.city.addRespect(60);
    if (B.n) setTimeout(function () { post("Howard Pell", "I can see it from the street. I'm out of a job."); }, 9000);
  }
  function flames(dt) { if (!FIRE) return; FIRE.t += dt; const k = Math.min(1, FIRE.t / 2.5) * (FIRE.t > 50 ? Math.max(0, 1 - (FIRE.t - 50) / 6) : 1); for (const q of FIRE.f) CBZ.carFlame.set(q.f, k, k, dt, -1e4); if (FIRE.t > 56) { for (const q of FIRE.f) if (q.G.parent) q.G.parent.remove(q.G); FIRE = null; } }

  /* ---- THE DESK: what it pays him, or the match */
  const desk = function () { const D = places(), o = D && onFloor() && D.tower.building.execOffice; return o && hyp(o.desk, P().pos) < 2.6 ? o : null; };
  const pays = function () { const B = book(); return !!B && B.end === "his" && B.paid !== day() && !!desk(); }, burns = function () { const B = book(); return !!B && !B.end && (g.cityDebt || 0) > 0 && !!desk(); };
  function take() { if (!pays()) return; book().paid = day(); CBZ.city.addCash(DRAW); if (CBZ.sfx) CBZ.sfx("coin"); K.save(); }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { if (CFG.COMEBACK === false || g.mode !== "city") return null; return pays() ? { name: "", set: [{ id: "firm-draw", label: "Take " + money(DRAW), fn: take }] } : burns() ? { name: "", set: [{ id: "firm-burn", label: "Burn papers", fn: burn }] } : null; });
  let wired = false; const DESK = { pos: { x: 0, y: 0, z: 0 }, x: 0, z: 0 };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "firm-desk", kind: "firmdesk", radius: 2.6, prio: 8, driving: false, find: function () { if (!pays() && !burns()) return null; const o = places().tower.building.execOffice; DESK.x = DESK.pos.x = o.desk.x; DESK.z = DESK.pos.z = o.desk.z; DESK.pos.y = o.floorY + 0.9; return DESK; }, options: [
      { id: "firm-draw", slot: "e", prio: 5, campaignSafe: true, label: function () { return "Take " + money(DRAW); }, canShow: pays, onSelect: take }, { id: "firm-burn", slot: "e", prio: 4, bad: true, campaignSafe: true, label: "Burn papers", canShow: burns, onSelect: burn }] });
    if (I.describe) I.describe("firmdesk", function () { return { label: "His desk", note: "" }; });
  }

  let acc = 0, WAS = null;
  CBZ.onUpdate(46.7, function (dt) {
    if (CFG.COMEBACK === false || g.mode !== "city" || CBZ.frontier) return; flames(dt); const w = g.cityWorld || null; if (w !== WAS) { WAS = w; AD = null; guard = null; lived = 0; CO.clear(); } if (g.state !== "playing" || !w || w.origin !== "exec") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || P().dead || !CBZ.cityErrand) return; told(); wire(); const B = book(); if (!B || !places()) return;
    if (guard && (guard.dead || guard.ko > 0) && CO.men.sloan && !B.has) { K.say(CO.men.sloan.p, "Take it! Take it, then."); got(); }
    if (guard && !CO.men.sloan && !guard.rage) { if (!guard.dead) K.off(guard); guard = null; } CO.tick(d);
  });
  // (while he may still bring it, nobody comes to collect: city/firstpeople.js)
  CBZ.comeback = { working: function () { const B = CFG.COMEBACK === false ? null : book(); return !!(B && !B.end && B.n === 1 && (B.has || day() - (B.since || 0) < DAYS)); }, state: function () { const B = book(), D = B && places(); return B ? { n: B.n, has: B.has, end: B.end || "", club: D && D.club && D.club.building.name, there: Object.keys(CO.men) } : null; } };
})();

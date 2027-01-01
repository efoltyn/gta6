/* ============================================================
   city/gangblood.js: WHOSE HOUSE, WHOSE WIFE, WHOSE MONEY. (Gang City, Frontier)

   OWNER: "you might break into a random mansion and start stealing but then you realize it's a gang leader's house as many guys with
   big guns are there and then you are at war with a gang, or you rob a rich woman and it's a gang leader's wife, or you get mugged by
   gang members but then follow them and they lead you to the leader's mansion and you rob him".

   Nothing here is announced. It is there, and somebody says it to you when it is too late.

     HIS PEOPLE    a boss with a house (city/gangmansion.js) has a wife or a husband, a grown son or daughter, a brother. They shop, eat, go
                   out: she is driven, with a man beside her; the son drives himself; the brother takes one man along.
     THE MONEY     what the crew has in the house is in the house: a canvas bag by the desk (city/inventory.js cashBags), and the rest, a
                   million or more, in the steel safe (city/housesafe.js). It is their treasury; what you carry off is missing there.
     THE MUGGERS   the pair that waits in the dark (city/nightstreet.js) is, in a crew's part of town, of that crew. They have a car
                   round the corner; from you they drive to the block, and with the bag from there to the boss.
     THE WRONG     (wrong) you took from there, shot there, or laid a hand on one of his. It is added up. The evening after, a car of
                   theirs comes to where you are, one gets out and names the sum. Pay, and it is over. Do not, and two cars come,
                   every other evening, until it is settled (city/terms.js can settle it too) or there is no boss.

     CBZ.gangBlood   wrong(gang, what, amount)  settle(gangId)  harmed(ped, lethal)  owed(gangId)  kin(gangId)
                     street(x, z)  crew(gang, x, z, n)  away(pack)     (nightstreet.js)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, M = CBZ && CBZ.gangMansion;
  if (!M) return;
  const g = CBZ.game, K = M.kit, hyp = Math.hypot, PI = Math.PI, H01 = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; };
  const str = K.str, up = K.up, say = K.say, first = K.first, dist = K.dist;
  const me = function () { return CBZ.player; }, actor = function () { return CBZ.city && CBZ.city.playerActor; }, money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  const E = function () { return CBZ.cityErrand; };

  // ================================================================ HIS PEOPLE
  const KIN = { wife: 1, child: 2, brother: 3 };
  const NAMES = { f: ["Lucia", "Carmen", "Valentina", "Teresa", "Gianna", "Marisol", "Denise", "Renata", "Alicia", "Simone"], m: ["Nico", "Rafael", "Dante", "Luis", "Vince", "Marcus", "Paulie", "Andre", "Tomas", "Leon"] };
  const surname = function (q) { const p = String(q.bossName || q.boss && q.boss.name || "").trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : ""; };
  const bossF = function (q) { return !!(q.boss && (q.boss.gender === "f" || q.boss.sex === "f")); };
  const sexOf = function (q, k) { return k === "wife" ? bossF(q) ? "m" : "f" : H01(str(q.id), KIN[k], 0x7a1) < 0.5 ? "f" : "m"; };
  const word = function (q, k) { const f = sexOf(q, k) === "f"; return k === "wife" ? f ? "wife" : "husband" : k === "child" ? f ? "daughter" : "son" : f ? "sister" : "brother"; };
  const nameOf = function (q, k) { const L = NAMES[sexOf(q, k)]; return (L[Math.floor(H01(str(q.id), KIN[k], 0x7a2) * L.length) % L.length] + " " + surname(q)).trim(); };
  const DAY = {
    wife: [[10.5, "home"], [12.5, "shop"], [14, "meal"], [17, "home"], [19, "shop"], [24, "home"]],
    child: [[12.5, "home"], [16, "shop"], [21, "home"], [24, "club"]],
    brother: [[11, "home"], [16, "hq"], [18, "shop"], [20, "home"], [24, "club"]],
  };
  // what they are doing at this hour; at war they stay behind the wall
  function wants(p) { const q = p.gang, h = K.own(p, p.salt + 4); if (q.wrong && q.wrong.visits > 0) return "home"; for (const r of DAY[p.kind]) if (h < r[0]) return r[1] === "home" || r[1] === "hq" || K.spot(q, r[1], p.salt) ? r[1] : "home"; return "home"; }
  function born(p, at) {
    const q = p.gang, k = p.kind, f = sexOf(q, k), A = CBZ.city.arena, m = CBZ.cityPostNpc(at.x, at.z, {
      src: "gangblood", pin: false, parent: A.root, rng: CBZ.seedStream ? CBZ.seedStream("gangblood:" + q.id + k) : undefined, name: nameOf(q, k), gender: f, archetype: k === "wife" ? f === "f" ? "mobwife" : "exec" : f === "f" ? "heiress" : "exec", job: k === "brother" ? "in the family business" : "", wealth: 0.94,
      age: k === "child" ? 19 + Math.floor(H01(str(q.id), 5, 0x7a3) * 7) : undefined, aggr: k === "brother" ? 0.7 : 0.1, armed: k === "brother", weapon: k === "brother" ? "Pistol" : null, ammo: k === "brother" ? 36 : 0, cash: 400 + Math.round(1100 * H01(str(q.id), KIN[k] + K.today(), 0x7a4)) });
    if (!m) return null; m._kin = k; m.isFamily = true; m.gangFamily = q.id; m.protectGang = q.id; m.protectedBy = q.boss || null; m._house = q.id; m.snitch = 0; m.controlled = true; p.who = m; return m;
  }
  const kinKind = function (name, his, crew) {
    M.kind(name, { cars: 1, crew: crew, his: his, vip: function (p) { return p.who && !p.who.dead ? p.who : null; }, make: born, want: wants, stay: browse,
      model: function (p) { return name === "wife" ? ["Adler Kanzler", 0xd9d6cd] : name === "child" ? [CBZ.FRONTIER ? "Bison Frontier" : "Falcone Stradale", 0x8a1414] : null; },
      fold: function (p, left) { const m = p.who; p.who = null; if (m && !m.dead) K.LEFT.push({ man: m }); },
      over: function (p) { return !K.houseOf(p.gang) || p.gang.kin && p.gang.kin[name] != null; } });
  };
  kinKind("wife", [0, "rearR"], [[0, "driver", "soldier"], [0, "shotgun", "enforcer"]]); kinKind("child", [0, "driver"], []); kinKind("brother", [0, "driver"], [[0, "shotgun", "soldier"]]);
  // in the shop: from one rail to the next, while somebody is there to see it
  function browse(p, L, b, dt) {
    if (p.at !== "shop" || !b || b.rage || b._chair || p.held > 0) return false; const w = p.pl && p.pl.w; if (!w || dist(b.pos, me().pos) > 60) return false; if ((p.look = (p.look || 0) - dt) > 0) return false; p.look = 7 + 6 * H01(p.t, b.pos.x, 0x7a5);
    const a = 1 + 3.5 * H01(b.pos.x, p.look, 0x7a6), s = (H01(b.pos.z, p.look, 0x7a7) - 0.5) * 6, q = { x: w.inside.x + w.nx * a - w.nz * s, z: w.inside.z + w.nz * a + w.nx * s }; if (K.clear(q.x, q.z, 0.35)) E().go(b, q.x, q.z, false); return false;
  }
  /* A HAND ON ONE OF THEM (city/peds.js: robbed, struck down, killed). They tell you whose they are; the ones with them do not talk. */
  function harmed(m, lethal) {
    const q = K.gangOf(m && m.protectGang); if (!q || q.isPlayer) return false; const k = m._kin, p = m._ride;
    if (lethal) { if (k) { (q.kin || (q.kin = {}))[k] = K.today(); } wrong(q, "killed", 0); }
    else if (!m._toldWhose) { m._toldWhose = true; const w = k ? word(q, k) : m.famRole ? "family" : "family"; setTimeout(function () { say(m, w === "family" ? "Do you know who my family is?" : "Do you know whose " + w + " I am?", 3.4); setTimeout(function () { if (say(m, (q.bossName || first(q)) + ". Remember the name.", 3.4) && q.wrong) q.wrong.told = true; }, 3600); }, 500); wrong(q, "robbed", m._took || 0); }
    if (p && M.parties.indexOf(p) >= 0 && actor()) { p.foe = actor(); p.hot = 16; for (const o of p.men) if (up(o) && dist(o.pos, m.pos) < 60) { o.rage = actor(); o.state = "fight"; } }
    if (!lethal) { m.controlled = false; m._chair = null; if (k === "brother" && m.armed) { m.rage = actor(); m.state = "fight"; } } const b = q.boss; if (b && !b.dead && b.pos && dist(b.pos, m.pos) < 40 && actor()) { b.rage = actor(); b.state = "fight"; }
    return true;
  }

  /* ================================================================ THE WRONG
     gang.wrong = { sum, what, told, next (clock), visits, no }: saved with the crew (city/gangs.js). */
  const PRICE = { stole: 5000, shot: 12000, robbed: 8000, killed: 60000 };
  function evening(n) { const c = K.clock(); let t = (K.today() + (n || 0)) * 24 + 12.4; while (t < c + 2.5) t += 24; return t; }                 // (half past six; the clock counts from six in the morning)
  function wrong(q, what, n) {
    q = typeof q === "string" ? K.gangOf(q) : q; if (!q || q.isPlayer || q.absorbed) return; const W = q.wrong || (q.wrong = { sum: 0, what: what, told: false, next: evening(), visits: 0, no: 0, had: {} });
    if (!W.had) W.had = {}; if (!W.had[what] || what === "killed") { W.had[what] = 1; W.sum += PRICE[what] || 5000; if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(q.id, what === "killed" ? -80 : -45); if (g.cityMembership && g.cityMembership.gangId === q.id && CBZ.cityLeaveGang) try { CBZ.cityLeaveGang(); } catch (e) {} }
    if (n > 0) W.sum += Math.round(n * 1.5); if (what === "killed") { W.what = what; W.no = Math.max(W.no, 1); } q.hostility = Math.max(q.hostility || 0, 3); if (q.playerFriendly && CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(q.id, false); if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(q.id, 1);
    if (CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists() && CBZ.cityAtWar && !CBZ.cityAtWar("player", q.id) && CBZ.citySetRelation) CBZ.citySetRelation("player", q.id, "war");
    // whose house it was, from the man who runs at you
    const S = M.sites.get(q.id); if (!W.told && S && me() && me().pos && K.inside(S.G.land, me().pos, -14)) { W.told = true; setTimeout(function () { const m = K.menOf(S).sort(function (a, b) { return dist(a.pos, me().pos) - dist(b.pos, me().pos); })[0]; if (m && say(m, "You know whose house this is? " + (q.bossName || first(q)) + "'s!", 3.4)) M.learn(q, 2); }, 2600); }
  }
  // it is over: paid, or agreed
  function settle(id) { const q = typeof id === "string" ? K.gangOf(id) : id; if (!q) return false; const had = !!q.wrong; q.wrong = null; q.hisDead = 0; q.hisBoss = null; q.hostility = 0; q.provoke = 0; if (CBZ.cityGangAddStanding && (q.standing || 0) < -10) CBZ.cityGangAddStanding(q.id, -10 - q.standing); if (CBZ.cityAtWar && CBZ.cityAtWar("player", q.id) && CBZ.citySetRelation) CBZ.citySetRelation("player", q.id, "neutral"); for (const p of M.parties) if (p.gang === q && (p.kind === "visit" || p.kind === "hit")) { p.back = true; p.foe = null; p.hot = 0; } for (const m of q.members || []) if (m.rage && m.rage === actor()) { m.rage = null; m.state = "walk"; } const S = M.sites.get(q.id); if (S && S.foe === actor()) { S.hot = 0; S.foe = null; S.warn = 0; } return had; }

  /* ---- THEY COME TO YOU. A car draws up, one of them walks over and says what it costs. "hit": two cars, and nobody says anything. */
  const you = function (p, leg) { if (leg !== "you") return null; const P = me().pos; if (!p.goal || hyp(p.goal.x - P.x, p.goal.z - P.z) > 45) p.goal = { leg: "you", lot: null, w: null, x: P.x, z: P.z, G: null }; return p.goal; };
  const outside = function () { const P = me(); return !!(P && P.pos && !P.dead && !P._aircraft && !(CBZ.aloft && CBZ.aloft(20)) && Math.abs(P.pos.y) < 4); };
  const chase = function (p) { const P = me().pos, o = p.goal; return !p.back && !!o && hyp(o.x - P.x, o.z - P.z) > 60; };
  const COME = { want: function (p) { return p.back ? "hq" : "you"; }, place: you, chase: chase, over: function (p) { return p.back && p.at === "hq" && p.ph === "stay"; } };
  M.kind("visit", Object.assign({ cars: 1, crew: [[0, "driver", "soldier"], [0, "shotgun", "lt"], [0, "rearL", "soldier"]], stay: visit, out: drawn }, COME));
  M.kind("hit", Object.assign({ cars: 2, crew: [[0, "driver", "soldier"], [0, "shotgun", "enforcer"], [0, "rearL", "soldier"], [1, "driver", "soldier"], [1, "shotgun", "enforcer"], [1, "rearL", "soldier"]], stay: shoot, out: drawn }, COME));
  function drawn(p, L) { for (const m of L) if (m.inCar && !(p.kind === "visit" && m._seat[1] === "driver")) { if (p.t - p.tOut > 0.4) { p.tOut = p.t; K.out(p, m); } return; } p.ph = "stay"; p.t = 0; p.held = 0; }
  function shoot(p, L, b, dt) {
    if (p.at !== "you" || p.back) return false; const P = me(), d = p.cars[0] ? dist(p.cars[0].pos, P.pos) : 99; p.wait1 = (p.wait1 || 0) + dt; if (P.dead || p.wait1 > 150) { p.back = true; if (P.dead && p.gang.wrong) p.gang.wrong.sum = Math.round(p.gang.wrong.sum * 0.5); return false; }
    if (d > 110 && p.wait1 > 6 && L.every(function (m) { return !m.rage || dist(m.pos, P.pos) > 70; })) { for (const m of L) { m.rage = null; } p.to = "you"; p.goal = null; p.ph = "load"; p.t = 0; return true; }
    if (d < 90 && actor()) { p.foe = actor(); p.hot = 16; } return true;
  }
  function visit(p, L, b, dt) {
    if (p.at !== "you" || p.back) return false; const q = p.gang, W = q.wrong, P = me(), m = L.find(function (o) { return o._seat[1] === "shotgun"; }), o = L.find(function (k) { return k._seat[1] === "rearL"; }); p.wait1 = (p.wait1 || 0) + dt; if (o && !o._post) K.stand(p, o);
    if (!W || !up(m) || P.dead) { p.back = true; return false; } if (p.said) return true;
    const d = dist(m.pos, P.pos); if (d > 70 && p.wait1 < 200 && P.driving) { p.ph = "load"; p.to = "you"; p.goal = null; p.t = 0; return true; }
    if (p.wait1 > 110) { p.back = true; W.next = evening(1); return false; } if (!outside() || d > 60) { if (!m._post) K.stand(p, m); return true; }
    if (d > 3) { if (m._post) CBZ.cityPostRelease(m, "off"); m.controlled = true; const a = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z); E().go(m, P.pos.x + Math.sin(a) * 2.2, P.pos.z + Math.cos(a) * 2.2, false); return true; }
    E().stand(m); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(m, P.pos.x, P.pos.z, 0.6); p.said = true; const sum = Math.round(W.sum / 500) * 500, boss = q.bossName || first(q);
    const say1 = W.what === "killed" ? "You killed blood of " + boss + "'s. He'll take " + money(sum) + " for it, once." : W.what === "robbed" ? "You put your hands on " + boss + "'s family. That's " + money(sum) + "." : "That was " + boss + "'s house. He wants " + money(sum) + "."; W.visits++; W.told = true; M.learn(q, 2);
    M.question(m, say1, [{ id: "pay", label: "Accept" }, { id: "no", label: "Reject" }], function (k) {
      if (k === "pay") { const have = (g.cash || 0) + (g.cityBank || 0); if (have < sum) { say(m, "You don't have it. Tomorrow evening, then. All of it.", 3.4); W.next = evening(1); if (++W.no > 1) W.no = 2; } else { const c = Math.min(g.cash || 0, sum); if (c > 0) CBZ.city.addCash(-c); if (sum > c) g.cityBank = (g.cityBank || 0) - (sum - c); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); q.treasury = (q.treasury || 0) + sum; say(m, "Smart. He'll forget your face.", 3); settle(q); } }
      else { say(m, k === "no" ? "I'll tell him you said that." : "So that's how it is.", 3); W.no++; W.next = evening(1); price(W); } p.back = true; p.held = 0;
    }, 14);
    return true;
  }
  // a price on you: the ones who do it for money read about it too (city/firstpeople.js hunt)
  function price(W) { if (W.no >= 2 && CBZ.cityFirst && CBZ.cityFirst.hunt && CBZ.cityFirst.state && !CBZ.cityFirst.state().price) try { CBZ.cityFirst.hunt(2); } catch (e) {} }
  function due(q) {
    const W = q.wrong; if (!W || K.clock() < W.next || M.parties.some(function (p) { return p.gang === q && (p.kind === "visit" || p.kind === "hit"); })) return; const P = me(); if (!P || P.dead || !outside() || g.cityArrest || CBZ.cityQuiet && !CBZ.cityQuiet()) { W.next = K.clock() + 0.5; return; }
    // the first time he names a price, and again after every second time they came to kill
    const kill = W.no > 0 && W.visits % 3 !== 0 || W.what === "killed" && W.visits === 0 && W.no > 0 && !W.shot, h = K.hqOf(q); if (!h) return; if (kill) { W.visits++; W.shot = 1; } W.next = evening(kill ? 2 : 1);
    const p = K.party(q, kill ? "hit" : "visit"); p.to = "you"; K.go(p); if (!p.P) return; p.s = Math.max(0, p.P.len - 700);
  }

  // ================================================================ THE MONEY IN THE HOUSE
  function store(S) {
    const q = S.gang, r = S.rec; if (S.bags || !S.G || !CBZ.cashBags || dist({ x: r.lot.cx, z: r.lot.cz }, me().pos) > 130) return; const b = r.lot.building; S.bags = [];
    // it stands on the floor beside the safe, wherever nothing else does; in a house without one, at a desk or an upstairs chair
    const safe = CBZ.cityHouse && CBZ.cityHouse.spot ? CBZ.cityHouse.spot(r.lot, "safe") : null; let at = null;
    if (safe && safe.fx != null) for (const c of [[0.2, 0.95], [0.2, -0.95], [0.75, 1.05], [0.75, -1.05], [1.5, 0.6], [1.5, -0.6], [1.9, 0]]) {
      const x = safe.x - safe.fx * c[0] - safe.fz * c[1], z = safe.z - safe.fz * c[0] + safe.fx * c[1], R = 0.36;
      if (!(CBZ.colliders || []).some(function (o) { return o.minX < x + R && o.maxX > x - R && o.minZ < z + R && o.maxZ > z - R && !(o.y1 < safe.y + 0.05) && !(o.y0 > safe.y + 0.7); })) { at = { x: x, y: safe.y, z: z }; break; }
    }
    if (!at) { const seats = (CBZ.propSeats || []).filter(function (s) { return s.lot && (s.lot.estateOf === r.lot || s.lot === r.lot && K.indoors(r, s)); }), d = seats.find(function (s) { return /desk|office/i.test(s.kind); }) || seats.find(function (s) { return s.y > 2; }) || seats[0], x = (d ? d.x : b.x) + 0.74, z = (d ? d.z : b.z) + 0.88; at = { x: x, y: d && d.floor != null ? d.floor : floorAt(x, z, d && d.y != null ? d.y : 3), z: z }; }
    if (q.houseCash == null) q.houseCash = CBZ.houseSafeOf && CBZ.houseSafeOf(r.lot) || Math.max(6000, Math.min(1500000, Math.round((q.treasury || 0) * 0.6))); if (q.houseCash < 1) return;
    const o = CBZ.cashBags.spawn(at.x, at.y, at.z, Math.min(q.houseCash, 400000), { src: "ganghouse", srcName: "cash" }); if (o) S.bags.push(o);
  }
  const floorAt = function (x, z, y) { let t = 0; for (const p of CBZ.platforms || []) if (x > p.minX && x < p.maxX && z > p.minZ && z < p.maxZ && p.top <= y + 0.3 && p.top > t) t = p.top; return t; };
  function count(S) {
    if (!S.bags) return; const L = CBZ.cashBags.list(); for (let i = S.bags.length - 1; i >= 0; i--) { const b = S.bags[i], n = b.amount || 0; if (L.indexOf(b) >= 0 && !b.carried && !b.held) continue; S.bags.splice(i, 1); const v = b._was || n; S.gang.houseCash = Math.max(0, (S.gang.houseCash || 0) - v); S.gang.treasury = Math.max(0, (S.gang.treasury || 0) - v); S.stole = (S.stole || 0) + v; if (S.eyes) { wrong(S.gang, "stole", v); S.stole = 0; } }
    for (const b of S.bags) b._was = b.amount;
  }
  function left(S) { if (!S.bags) return; const p = me() && me().pos; for (const b of S.bags) if (!b.carried && p && hyp(b.x - p.x, b.z - p.z) > 100) CBZ.cashBags.take(b); S.bags = null; }
  // the man with the bag has come in with it
  function brought(p, m) { const q = p.gang, n = Math.round(m.cash || 0); if (n > 0) { m.cash = 0; q.treasury = (q.treasury || 0) + n; if (q.houseCash != null) q.houseCash += n; const S = M.sites.get(q.id); if (S && S.bags && S.bags[0]) { S.bags[0].amount += n; if (CBZ.cashBags.redraw) try { CBZ.cashBags.redraw(S.bags[0]); } catch (e) {} } } }

  /* ================================================================ THE MUGGERS
     Whose street this is, and whether a car of theirs can stand near it unseen. */
  M.kind("mug", { cars: 1, crew: [[0, "driver", "soldier"], [0, "shotgun", "runner"], [0, "rearL", "runner"]], out: K.carryIn,
    place: function (p, leg) { return leg === "street" ? p.street : null; },
    want: function (p) { if (p.at === "street") return "hq"; if (p.at === "hq" && !p.done) return K.houseOf(p.gang) ? "home" : "hq"; p.done = true; return "hq"; },
    over: function (p) { return p.done && p.at === "hq" && p.ph === "stay"; } });
  function street(x, z) {
    let q = null, d = 1300; for (const c of K.crews()) { const h = K.hqOf(c); if (!h || c.playerFriendly || g.cityMembership && g.cityMembership.gangId === c.id || M.parties.some(function (p) { return p.gang === c && p.kind === "mug"; })) continue; for (const l of [h].concat(c.turf || [])) { const v = hyp(l.cx - x, l.cz - z); if (v < d) { d = v; q = c; } } } if (!q) return null;
    const P = me().pos; for (const o of [[55, 0], [0, 55], [-55, 0], [0, -55], [80, 80], [-80, 80], [80, -80], [-80, -80]]) { const k = K.kerb({ x: x + o[0], z: z + o[1] }); if (!k || hyp(k.x - P.x, k.z - P.z) < 45 || hyp(k.x - x, k.z - z) > 170 || !K.unseen(k.x, k.z) || (CBZ.cityCars || []).some(function (c) { return c && c.pos && hyp(c.pos.x - k.x, c.pos.z - k.z) < 6; })) continue; const c = K.wheels({ gang: q, kind: "mug" }, 0, k.x, k.z, k.h); if (c) { K.park(c); return { gang: q, car: c, at: { leg: "street", lot: null, w: null, x: k.x, z: k.z, k: k } }; } }
    return null;
  }
  function crew(o, x, z, n) { const L = []; for (let i = 0; i < n; i++) { const m = CBZ.cityPostNpc(x + i * 0.8, z + 0.4 * i, Object.assign(CBZ.cityGangMan.opts(o.gang, i ? "runner" : "soldier"), { src: "gangblood:mug", pin: false, parent: CBZ.city.arena.root, armed: false, weapon: null, ammo: 0, aggr: 0.8 })); if (m) { CBZ.cityGangMan.join(m, o.gang, i ? "runner" : "soldier"); L.push(m); } } return L; }
  // they have what they came for, or they have had enough: to the car
  function away(k) {
    const o = k.crew, L = (k.men || []).filter(function (m) { return m && !m.dead && !m.restraint && !m.surrender; }); if (!o) return false; k.crew = null; if (!K.carOk(o.car) || !L.length) { for (const m of k.men || []) if (m && !m.dead) K.LEFT.push({ man: m }); K.LEFT.push({ car: o.car }); return false; }
    const p = K.party(o.gang, "mug", { at: "street", to: "hq", ph: "load", live: true, ready: true, run: true, street: o.at, pl: o.at, cars: [o.car] }), seats = [[0, "driver", "soldier"], [0, "shotgun", "runner"], [0, "rearL", "runner"]], rich = L.slice().sort(function (a, b) { return (b.cash || 0) - (a.cash || 0); })[0], rest = L.filter(function (m) { return m !== rich; });
    // the one with the money sits beside the driver
    (rest.length ? [rest[0], rich].concat(rest.slice(1)) : [rich]).slice(0, 3).forEach(function (m, i) { m.rage = null; m.state = "walk"; m._mugFleeT = 0; if (m === rich) { m._bag = true; } K.enter(p, m, seats[i]); }); return true;
  }

  // ================================================================ EACH DAY, EACH SECOND
  const PEOPLE = CBZ.deviceClass === "phone" || CBZ.isMobileDevice ? ["wife", "child"] : ["wife", "child", "brother"];
  CBZ.gangBlood = {
    each: function (q, r) { if (r) for (const k of PEOPLE) if (!(q.kin && q.kin[k] != null) && !M.parties.some(function (p) { return p.gang === q && p.kind === k; })) { const p = K.party(q, k, { at: "home", salt: KIN[k] }), t = wants(p); if (K.place(q, t, p)) p.at = t; } due(q); },
    tick: function () { for (const S of M.sites.values()) { store(S); count(S); } },
    left: left, reset: function () {}, brought: brought, wrong: wrong, settle: settle, harmed: harmed, street: street, crew: crew, away: away,
    owed: function (id) { const q = K.gangOf(id); return q && q.wrong ? Math.round(q.wrong.sum) : 0; },
    kin: function (id) { const q = K.gangOf(id); return q ? PEOPLE.map(function (k) { const p = M.parties.find(function (o) { return o.gang === q && o.kind === k; }); return { is: word(q, k), name: nameOf(q, k), dead: !!(q.kin && q.kin[k] != null), at: p ? p.at : "", ph: p ? p.ph : "", ped: p && p.who || null }; }) : []; },
  };
})();

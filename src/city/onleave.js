/* ============================================================
   city/onleave.js: AFTER A BATTLE THEY DRINK.

   For three days after a battle of this country's war (city/frontline.js) three men
   who were in it are in every open bar you come by, in what they came down in. They
   say what it cost, and it is what it cost (the war's own log).

   THE ONE WITH THE RIFLE has had enough of it, and too much of the other thing: he
   sells it for a third of what a shop takes, one after each battle.
   THE ONE WHO WILL NOT GO BACK stands outside round the corner, in a coat that is not
   his. After a battle that was lost there is one. He pays to be driven out of town: he
   gets in with you like anybody of yours (city/boarding.js), and gets out when the town
   is a mile and more behind him and you stop.

   Cost: up to four people while you are within ninety metres of an open bar in those
   three days; else a look a second.
   PUBLIC: CBZ.onLeave = { state(), step(dt) }
   LOAD: after city/frontline.js, city/boarding.js, city/propuse.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ;
  if (!CBZ || CBZ.onLeave) return;
  const NEAR = 90, FAR = 150, DAYS = 3, RIFLE = 900, HIS = 60, RIDE = 700, AWAY = 1500;       // m, m, world days after a battle, $, rounds, $, m
  const B = { lot: null, men: [], out: null, armed: null, battle: null, said: 0 };
  let acc = 0, T = 0, sayT = 0, R = null, soldFor = null, rodeFor = null;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function home() { return CBZ.warroom && CBZ.warroom.home ? CBZ.warroom.home() : "republic"; }
  function gone(p) { return !p || p.dead || p.ko > 0; }
  function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function unseen(x, z, r) { const P = you(); return !P || Math.hypot(P.x - x, P.z - z) > r && (!CBZ.npcMintSafe || safe(function () { return CBZ.npcMintSafe(x, z, r); }, true)); }
  function say(p, s) { if (!gone(p) && CBZ.citySay) safe(function () { CBZ.citySay(p, s, null, { force: true, secs: Math.max(2.8, s.length * 0.066) }); }); }
  // the last battle of our war, if it is fresh: { war, n (which one), ours, theirs, won, lost }
  function battle() {
    const W = CBZ.polwar, id = home(), w = W && W.activeWarFor ? W.activeWarFor(id) : null; if (!w || !w.log) return null; const L = w.log.filter(function (l) { return l.kind === "battle" && l.dead; }), l = L[L.length - 1]; if (!l || day() - l.day > DAYS) return null;
    const foe = w.sides[0] === id ? w.sides[1] : w.sides[0]; return { war: w.id, n: L.length, ours: l.dead[id] | 0, theirs: l.dead[foe] | 0, won: l.winner === id, lost: l.winner === foe };
  }
  function bar(P) {
    const A = CBZ.city && CBZ.city.arena, L = A && A.shopLots || []; let best = null, bd = NEAR;
    for (let i = 0; i < L.length; i++) { const l = L[i]; if (!l || l.kind !== "bar" || l.demolished || !l.building || !l.building.door) continue; const d = Math.hypot(l.cx - P.x, l.cz - P.z); if (d < bd && (!CBZ.cityShopOpenNow || CBZ.cityShopOpenNow(l))) { bd = d; best = l; } } return best;
  }
  function man(x, z, o) {
    const A = CBZ.city && CBZ.city.arena; if (!CBZ.cityPostNpc || !A || !A.root) return null; const p = safe(function () { return CBZ.cityPostNpc(x, z, Object.assign({ parent: A.root, job: "soldier on leave", archetype: "military", kind: "civilian", gender: "m", wealth: 0.3, aggr: 0.3, hp: 130 }, o)); }, null); if (p) p._campaignTarget = true; return p;
  }
  function come(l, b) {
    const w = CBZ.cityErrand && CBZ.cityErrand.wayIn ? safe(function () { return CBZ.cityErrand.wayIn(l); }, null) : null, q = w && w.inside; if (!q || !unseen(q.x, q.z, 22)) return; const nx = w.nx || 0, nz = w.nz || 0;
    B.lot = l; B.men = []; B.out = B.armed = null; B.battle = b; B.said = 0; B.outSaid = B.no = false;
    for (let i = 0; i < 3; i++) {
      const s = (i - 1) * 0.9, x = q.x + nx * (1.2 + i * 0.5) + nz * s, z = q.z + nz * (1.2 + i * 0.5) - nx * s, gun = i === 1 && soldFor !== b.war + ":" + b.n, p = man(x, z, { src: "war:leave", armed: gun, weapon: gun ? "Rifle" : null, floorY: l.building.y0 || l.building.baseY || 0 }); if (!p) continue;
      p.milRank = "private"; p.organization = "military"; B.men.push(p); if (gun) { B.armed = p; wireGun(p); }
      if (!(CBZ.propSeatNpc && safe(function () { return CBZ.propSeatNpc(p, 9, "stool"); }, null))) p.staffPost = { x: x, z: z, face: Math.atan2(-nx, -nz) };
    }
    // round the corner: a man in somebody else's coat
    if (b.lost && rodeFor !== b.war + ":" + b.n && !R) { const o = w.out, x = o.x + nz * 7.5 - nx * 0.6, z = o.z - nx * 7.5 - nz * 0.6; if (unseen(x, z, 22)) { const p = man(x, z, { src: "war:ran", archetype: "worker", job: "from the front", armed: false, face: Math.atan2(-nx, -nz), pin: true }); if (p) { B.out = p; wireRide(p, b); } } }
  }
  function send(p) { if (p && !p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }
  function leave() { B.men.forEach(send); if (B.out && !(R && R.p === B.out)) send(B.out); B.lot = null; B.men = []; B.out = B.armed = null; }

  // ---- the rifle ----------------------------------------------------------------------------------
  function keep(s) { const V = CBZ.cityVerbWord; if (V && V.keep) V.keep(s); return s; }
  function wireGun(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor) return;
    I.registerFor(p, { id: "leave-rifle", offer: true, slot: "e", prio: 52, campaignSafe: true, label: keep("Buy rifle " + money(RIFLE)), canShow: function () { return !gone(p) && B.armed === p && !p.rage; }, onSelect: function () {
      if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(RIFLE)) { say(p, "Nine hundred. I know what they cost now."); return; }
      B.armed = null; soldFor = B.battle.war + ":" + B.battle.n; p.cash = (p.cash | 0) + RIFLE; p.armed = false; p.weapon = null; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(p); }); if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Rifle"); if (CBZ.fpsAddAmmo) CBZ.fpsAddAmmo(HIS, "carbine"); if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); });
      say(p, "I'll say I lost it in the river."); } });
  }
  // ---- the way out of town ----------------------------------------------------------------------------
  function wireRide(p, b) {
    const I = CBZ.interactions; if (!I || !I.registerFor) return;
    I.registerFor(p, { id: "leave-ride", offer: true, slot: "e", prio: 52, campaignSafe: true, label: keep("Accept"), canShow: function () { return !gone(p) && !R && !p.rage && B.outSaid && !B.no; }, onSelect: function () {
      R = { p: p, x: p.pos.x, z: p.pos.z, t: T, told: false }; rodeFor = b.war + ":" + b.n; p.staffPost = null; p.companion = true; p._leaveRide = true; p.state = "walk"; say(p, "Any road but that one."); } });
    I.registerFor(p, { id: "leave-no", offer: true, slot: "i", prio: 51, campaignSafe: true, label: keep("Reject"), canShow: function () { return !gone(p) && !R && !p.rage && B.outSaid && !B.no; }, onSelect: function () { B.no = true; say(p, "Then you didn't see me."); } });
  }
  function ride() {
    const p = R.p, P = you(); if (gone(p) || p.rage || !p.companion) { if (p) { p.companion = false; p._leaveRide = false; } R = null; return; }
    const d = Math.hypot(p.pos.x - R.x, p.pos.z - R.z), car = CBZ.player._vehicle, v = car ? Math.abs(car.v || 0) : 0; if (T - R.t > 600 || d2(p.pos, P) > 160) { p.companion = false; R = null; return; }      // (you drove off without him)
    if (d < AWAY) return; if (!R.told) { R.told = true; say(p, "Here is good. Anywhere here."); }
    if (v > 1.2) return; const his = R; R = null; p.companion = false; p._leaveRide = false; if (CBZ.boarding && CBZ.boarding.alight && p._cbzSeat) safe(function () { CBZ.boarding.alight(p); });
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(RIDE); if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); }); say(p, "You never saw me. " + money(RIDE) + "."); if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(his.p, { tag: "war:ran" }); });
  }

  function speak(P) {
    if (T < sayT || CBZ.player.driving) return; const b = B.battle, L = [];
    if (B.out && !R && !gone(B.out) && d2(B.out.pos, P) < 6 && !B.outSaid) { B.outSaid = true; sayT = T + 8; say(B.out, "I won't go back up there. Drive me out of town. " + money(RIDE) + "."); return; }
    if (b.ours > 0) L.push("We left " + b.ours + " up there. I knew " + (b.ours > 4 ? "four" : "one") + " of them."); else L.push("Nobody of ours fell. Nobody. Drink."); if (b.theirs > 0) L.push(b.theirs > b.ours ? "They had it worse. " + b.theirs + " of them, on the road." : b.theirs + " of theirs lie up there too."); L.push(b.won ? "We held them. This time." : b.lost ? "They're further down that road than they were yesterday." : "And nobody moved a metre.");
    if (B.said >= L.length) return; let q = null, bd = 6; for (const p of B.men) { if (gone(p) || p.rage || p.state === "flee") continue; const d = d2(p.pos, P); if (d < bd) { bd = d; q = p; } } if (!q) return; say(q, L[B.said++]); sayT = T + 10;
  }
  function step(dt) {
    T += dt; acc += dt; if (acc < 0.5) return; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") { if (B.lot) leave(); R = null; return; } const P = you(); if (!P) return; if (R) ride();
    if (B.lot) { const d = Math.hypot(B.lot.cx - P.x, B.lot.cz - P.z), shut = CBZ.cityShopOpenNow && !CBZ.cityShopOpenNow(B.lot), b = battle(); if (d > FAR || (shut || !b) && unseen(B.lot.cx, B.lot.cz, 25)) { leave(); B.outSaid = false; return; } if (d < 40) speak(P); return; }
    const b = battle(); if (!b) return; const l = bar(P); if (l) come(l, b);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.51, step);
  CBZ.onLeave = { step: step, state: function () { return { bar: B.lot && B.lot.building.name, men: B.men.length, rifle: !!B.armed, ran: !!B.out, ride: !!R, battle: battle() }; }, B: B };
})();

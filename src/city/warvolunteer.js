/* ============================================================
   city/warvolunteer.js: THE WAR OF A MAN WITH A PISTOL AND AN OLD CAR.

   A war is not only the President's. While his country has one and he holds no
   office, there is a table by the door of the town hall, on the other side of it
   from the names of the dead, and a sergeant behind it. (The first word of it is
   the news: city/polwar.js.)

   SIGNING     what it pays is on the paper: so much for every battle he stands in,
               more if they win it, and the rifle is his. With the police after him
               nobody writes him down. The front is marked on his map.
   GOING       in his own car, on the war's own road. Until he has the rifle in his
               hands he is nobody's enemy up there.
   THE LINE    behind our own men stands a sergeant. He walks up, gives him the rifle,
               a plate carrier and a hundred and twenty rounds, and says how things
               stand (every number is the war's own). From then on the others shoot at
               him and ours do not (city/frontline.js sided). They do not wait for
               tomorrow either: one battle follows the other while he is there.
   A BATTLE    he was in it if he was at the line for forty-five seconds of it (or for
               two fifths of a short one). The sergeant pays when it is over, and knows
               how many of the dead are his (city/armyrealm.js "yours").
   A WOUND     who goes down there is carried out: the army pays the hospital and the
               day, and his part is done. He can sign again.
   ONE OF OURS shoot one dead and it is over, without a dollar.
   BETWEEN     he may go home. The sergeant writes when it starts, and from the town
               he is there before the lines meet.
   HOME        three battles without him and he is struck off. When the war is over who
               stood in it has more coming, keeps the rifle, and is in the news.

   One record, saved with the city. Cost: nothing without a war; a look four times a
   second with one.
   PUBLIC: CBZ.warVolunteer = { side(), at(war), duty(), stops(war), war(), state(), sign(), step(dt) }
   LOAD: after city/warcalled.js (the hall), city/frontvisit.js (the place).
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || CBZ.warVolunteer) return;
  const PAY = 800, WON = 400, BACK_HOME = 1000, ROUNDS = 120, MORE = 60;       // $, $, $, rounds with the rifle, rounds after a battle
  const LINE_R = 420, STOOD = 45, PART = 0.4, MISSES = 3, GRACE = 240;         // m, s, of a short one, battles, s to get there
  const SITE_R = 700, UP_R = 1500, BEHIND = 230;                               // m: the sergeant is put there; "he is up there"; behind our men
  const NUM = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
  let V = null, T = 0, acc = 0, W = null, desk = null, man = null, site = null, siteT = 0, said = [], saidT = 0, bus = false, down = null, shout = -99, callW = null, callT = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function PW() { return CBZ.polwar || null; }
  function FL() { return CBZ.frontline || null; }
  function office() { return !!(CBZ.warroom && CBZ.warroom.nation && CBZ.warroom.nation()); }
  function home() { return V?.home || CBZ.factions?.militaryCountry?.() || CBZ.warroom?.home?.() || "republic"; }
  function war() { const w = !office() && PW() && PW().activeWarFor ? PW().activeWarFor(home()) : null; return w && !w.ended ? w : null; }
  function foeOf(w) { return w.sides[0] === home() ? w.sides[1] : w.sides[0]; }
  function nameOf(id) { const r = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; return String(r && r.name || id).replace(/^(?:the )?(?:\w+ )?(?:republic|kingdom|federation|emirate|state|union) of /i, ""); }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function metres(m) { const k = Math.round(m / 100) / 10; return m < 950 ? Math.max(50, Math.round(m / 50) * 50) + " metres" : k === 1 ? "a kilometre" : k + " kilometres"; }
  function stars() { return CBZ.cityStars ? +safe(CBZ.cityStars, 0) || 0 : 0; }
  function unseen(x, z, r) { const P = you(); return !P || Math.hypot(P.x - x, P.z - z) > r && (!CBZ.npcMintSafe || safe(function () { return CBZ.npcMintSafe(x, z, r); }, true)); }
  function sergeant() { return "Sergeant " + V.serg; }
  function gone(p) { return !p || p.dead || p.ko > 0; }

  // ---- what is said ------------------------------------------------------------------------------
  // the sergeant himself when he is by, else his voice on the phone; one line after the other
  function tell(list, who) { said = list.slice(); saidT = 0; said.who = who || null; }
  function talk(dt) {
    if (!said.length || (saidT -= dt) > 0) return; const s = said.shift(), P = you(), p = said.who && !gone(said.who) ? said.who : !gone(man) ? man : null, S = CBZ.speech; if (!S) return;
    saidT = Math.max(2.8, s.length * 0.066);
    if (p && P && d2(p.pos, P) < 45 && S.say) safe(function () { return S.say(p, s, { force: true, secs: saidT }); });
    else if (S.phone && V) safe(function () { return S.phone(s, { name: sergeant(), secs: saidT }); });
  }
  function wrote(s) { if (CBZ.city && CBZ.city.note) safe(function () { CBZ.city.note(s, 5, { from: V ? sergeant() : "The recruiting office", app: "messages" }); }); }
  function pay(n) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); if (V) V.got += n; if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); }); }
  function mark(p, label) { const M = CBZ.fullMap; if (M && M.setWaypoint && p) safe(function () { M.setWaypoint(p.x, p.z, label, { exact: true }); }); }
  // his own mark is his own: ours is only moved while it is still ours
  function ours() { const M = CBZ.fullMap, q = M && M.waypoint ? safe(function () { return M.waypoint("city"); }, null) : null; return q && (q.label === "The front" || q.label === "Our line") ? q : null; }

  // ---- the table at the town hall -------------------------------------------------------------------
  function paper(cv) {
    const x = CBZ.warCalled && CBZ.warCalled.sheet ? CBZ.warCalled.sheet(cv, 640, 300) : null; if (!x) return;
    x.fillStyle = "#ece6d6"; x.fillRect(0, 0, 640, 300); x.strokeStyle = "#2b2721"; x.lineWidth = 6; x.strokeRect(10, 10, 620, 280); x.fillStyle = "#1c1915"; x.textAlign = "center";
    x.font = "bold 78px Georgia, serif"; x.fillText("MEN WANTED", 320, 104); x.font = "36px Georgia, serif"; x.fillText("for the front", 320, 154);
    x.font = "bold 40px Georgia, serif"; x.fillText(money(PAY) + " a battle", 320, 214); x.font = "32px Georgia, serif"; x.fillText("You can keep the rifle.", 320, 260);
  }
  function putDesk(at) {
    const A = CBZ.city && CBZ.city.arena; if (!A || !A.root || !THREE || typeof document === "undefined" || !CBZ.cityPostNpc) return;
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 300; if (!cv.getContext || !cv.getContext("2d")) return; paper(cv);
    const y = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(at.x, at.z, 80); }, 0) || 0 : 0, G = new THREE.Group(), ink = function (h) { return CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }); }, tex = new THREE.CanvasTexture(cv);
    const box = function (w, h, d, x, yy, z, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, yy, z); o.castShadow = o.receiveShadow = true; G.add(o); };
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; G.name = "war-desk"; const cloth = ink(0x4a5030), wood = ink(0x5a4229);
    box(1.7, 0.04, 0.72, 0, 0.75, 0, wood); box(1.72, 0.6, 0.02, 0, 0.46, 0.355, cloth); box(0.05, 0.73, 0.62, -0.78, 0.365, 0, wood); box(0.05, 0.73, 0.62, 0.78, 0.365, 0, wood);       // (top, the cloth before it, two trestles)
    box(0.3, 0.035, 0.22, -0.2, 0.787, -0.06, ink(0xd9d2c0)); box(0.22, 0.012, 0.3, 0.25, 0.776, -0.04, ink(0xf0ebdd));                                                                  // (the list, a sheet)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.54), new THREE.MeshLambertMaterial({ map: tex })); f.position.set(0, 0.46, 0.368); G.add(f);
    G.position.set(at.x, y, at.z); G.rotation.y = at.h; A.root.add(G);
    let col = null; if (CBZ.colliders && CBZ.orientedCollider) { col = CBZ.orientedCollider(at.x, at.z, 0.86, 0.38, at.h, y, y + 0.78); if (col) { col.tag = "war:desk"; CBZ.colliders.push(col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    const p = CBZ.cityPostNpc(at.x - Math.sin(at.h) * 0.85, at.z - Math.cos(at.h) * 0.85, { src: "war:desk", parent: A.root, job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Pistol", aggr: 0.2, hp: 150, gender: "m", face: at.h, pin: true });
    desk = { G: G, tex: tex, col: col, p: p, x: at.x, z: at.z, h: at.h, called: false }; if (!p) return;
    p.milRank = "sergeant"; p.organization = "military"; p._campaignTarget = true; const I = CBZ.interactions, VW = CBZ.cityVerbWord, price = "Enlist " + money(PAY); if (VW && VW.keep) VW.keep(price); if (!I || !I.registerFor) return;
    I.registerFor(p, { id: "war-sign", offer: true, slot: "e", prio: 60, campaignSafe: true, label: price, canShow: function () { return !gone(p) && !!war() && !V; }, onSelect: function () { sign(p); } });
    I.registerFor(p, { id: "war-where", offer: true, slot: "e", prio: 58, campaignSafe: true, label: "Ask the way", canShow: function () { return !gone(p) && !!V && V.stage === "road"; }, onSelect: function () { tell([where()], p); goThere(); } });
  }
  function dropDesk() {
    const k = desk; desk = null; if (!k) return; if (k.G.parent) k.G.parent.remove(k.G); k.tex.dispose(); k.G.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    const i = k.col && CBZ.colliders ? CBZ.colliders.indexOf(k.col) : -1; if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    if (k.p && !k.p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(k.p); });
  }
  // the second word after the news of the war itself: where one signs. Once a war, a minute into it
  function called(w) {
    if (!w || !W || W.warCall === w.id) return; if (callW !== w.id) { callW = w.id; callT = T; return; } if (T - callT < 60) return; W.warCall = w.id;
    if (!V && CBZ.cityFeed) CBZ.cityFeed("The army's looking for volunteers. Sign up at the town hall door, " + money(PAY) + " a battle.", null, { app: "news", from: "City Desk" });
  }
  function table(w, P) {
    if (desk) {
      const d = d2(desk, P); if ((!w || d > 200) && CBZ.unseen({ x: desk.x, z: desk.z, r: 1.6, h: 2 })) { dropDesk(); return; }
      if (w && !V && !desk.called && d < 11 && !gone(desk.p)) { desk.called = true; tell(["We're at war with " + nameOf(foeOf(w)) + ". " + money(PAY) + " a battle, and you get to keep the rifle."], desk.p); }
      return;
    }
    if (!w || !CBZ.warCalled || !CBZ.warCalled.hall) return; const at = safe(function () { return CBZ.warCalled.hall(-1, P); }, null); if (at && d2(at, P) < 150 && unseen(at.x, at.z, 30)) putDesk(at);
  }

  // ---- signing --------------------------------------------------------------------------------------
  function front(w) { return FL() && FL().frontAt ? safe(function () { return FL().frontAt(w.sides[0], w.sides[1], w.fronts[0].position); }, null) : null; }
  // behind our own men: at their start line if they are to go across, nearer the front if they dig in. Before the
  // armies have left that is read off the same plan they will leave with (a guess put him four hundred metres wrong)
  function digs(w) { const F = FL(), C = camp(w); return C && C.spec ? C.spec[C.spec.hold].id === home() : safe(function () { const s = F.specFor(w, CBZ.worldDay ? CBZ.worldDay() : 0, { red: home() }); return s ? s.hold === "red" : true; }, true); }
  function place(w) {
    const F = FL(); if (!F || !F.placeOf) return null; const holds = digs(w);
    const s = CBZ.frontVisit && CBZ.frontVisit.site ? safe(function () { return CBZ.frontVisit.site(w, home(), holds); }, null) : null; return s || safe(function () { return F.placeOf(w, home(), (holds ? F.HOLD_BACK : F.ATTACK_BACK) + BEHIND); }, null);
  }
  function where() { const w = war(), q = w && (site || place(w)), P = you(); return q && P ? "They stand " + metres(d2(q, P)) + " from here. It's on your map." : "They're still on the road. It's on your map."; }
  function goThere() { const w = war(), q = w && (site = place(w)); if (q) mark(q, "The front"); }
  function sign(p) {
    const w = war(); if (!w || V) return false;
    if (stars() > 0) { tell(["Not with the police after you. Come back when you've lost them."], p); return false; }
    const r = CBZ.seedStream ? CBZ.seedStream("volunteer:" + w.id + ":" + (CBZ.worldDay ? CBZ.worldDay() : 0)) : function () { return 0.4; }, n = CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(r, "m"); }, "") : "";
    V = { war: w.id, home: home(), foe: foeOf(w), stage: "road", serg: String(n || "Tom Hale").split(" ").pop(), k: 0, kb: 0, fought: 0, missed: 0, got: 0, n: -1, here: 0, secs: 0, on: false, late: false, t: T };
    goThere(); tell([CBZ.warLorry && CBZ.warLorry.waits() ? "Okay, you're signed up. The truck leaves when you get on, or you can drive yourself." : "Okay, you're signed up. The trucks have already left, so you'll have to drive yourself.", where() + " Ask for " + sergeant() + "."], p); save(); return true;
  }

  // ---- at the line --------------------------------------------------------------------------------------
  function stand(p, x, z, face) { if (CBZ.cityPostStand) CBZ.cityPostStand(p, { x: x, z: z, face: face, kind: "detail", radius: 0.7, relaxed: true, tag: "front", job: "soldier" }); else p._post = { x: x, z: z, fx: Math.sin(face), fz: Math.cos(face) }; }
  function send(p) { if (!p || p.dead) return; if (CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(p, "front"); }); if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }
  function behind(w, P, dt, far) {
    if ((siteT -= dt) <= 0) {
      siteT = far ? 20 : 4; const q = place(w); if (q && (!site || d2(site, q) > 160)) { site = q; if (V.stage === "road" && ours()) mark(site, "The front"); }
    }
    if (man && (man.dead || site && d2(man.pos, site) > 330 && unseen(man.pos.x, man.pos.z, 60))) { send(man); man = null; }
    if (!site || man && !man.dead || d2(P, site) > SITE_R || !CBZ.cityPostNpc || !unseen(site.x, site.z, 70)) return;
    const A = CBZ.city && CBZ.city.arena; if (!A) return;
    man = CBZ.cityPostNpc(site.x, site.z, { src: "war:sergeant", parent: A.root, job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Rifle", aggr: 0.3, hp: 170, gender: "m", face: site.h != null ? site.h : 0 });
    if (!man) return; man.milRank = "sergeant"; man.organization = "military"; man._front = true; man._campaignTarget = true; stand(man, site.x, site.z, Math.atan2(P.x - site.x, P.z - site.z));
  }
  // our own men, the nearest that are not still on the road
  function line(w) { const s = safe(function () { return FL().status(); }, null), P = you(); let best = null, bd = 1e9; (s && s.columns || []).forEach(function (c) { if (c.side !== home() || c.moving || !(c.men > 0)) return; const d = d2(c, P); if (d < bd) { bd = d; best = c; } }); return best || safe(function () { return FL().placeOf(w, home(), FL().HOLD_BACK); }, null); }
  function meets(w, P, dt) {
    if (gone(man) || CBZ.player.driving || CBZ.player._aircraft || down) return; const p = man, d = d2(P, p.pos);
    if (V.stage === "line") return;
    if (d < 34 && d > 2.8) { if ((V.walkT = (V.walkT || 0) - dt) <= 0) { V.walkT = 0.8; stand(p, P.x + (p.pos.x - P.x) / d * 2.1, P.z + (p.pos.z - P.z) / d * 2.1, Math.atan2(P.x - p.pos.x, P.z - p.pos.z)); } return; }
    if (d > 3.6) return;
    V.stage = "line"; V.t = T; stand(p, p.pos.x, p.pos.z, Math.atan2(P.x - p.pos.x, P.z - p.pos.z));
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Rifle"); if (CBZ.fpsAddAmmo) CBZ.fpsAddAmmo(ROUNDS, "carbine"); const me = CBZ.player; if (CBZ.cityEquipArmor && !((me._armor || 0) >= 90)) { CBZ.cityEquipArmor("plateCarrier"); CBZ.cityEquipArmor("helmet"); }
    const s = safe(function () { return FL().status(); }, {}), of = function (mine) { return (s.columns || []).filter(function (c) { return (c.side === home()) === mine && c.men > 0; }); }, them = of(false), us = line(w), L = ["You're the volunteer, right? Here, take this. It's loaded."];
    let bd = 1e9, n = 0; them.forEach(function (c) { bd = Math.min(bd, d2(c, P)); n += c.men; });
    if (s.phase === "fight") L.push("They're attacking right now! " + n + " of them, " + metres(bd) + " down that road."); else if (n) L.push("Nothing yet. " + n + " of them on that road, the nearest " + metres(bd) + " off."); else L.push("There's nobody on that road yet.");
    L.push("Get behind cover with the others, and shoot anybody who isn't one of ours."); tell(L, p); if (us) mark(us, "Our line"); save();
  }

  // ---- a battle ------------------------------------------------------------------------------------------
  function camp(w) { const C = FL() && FL().campaigns ? FL().campaigns()[w.id] : null; return C || null; }
  function battle(w, P, dt) {
    const C = camp(w); if (!C) return;
    if (C.phase === "fight" && C.spec) {
      if (V.n !== C.battles || !V.on) { if (V.n !== C.battles) { V.here = V.secs = V.kb = 0; V.late = T - V.t < GRACE && V.stage === "road"; if (!V.late && !(d2(P, C.spec) < 700)) wrote("They're coming down the road now. We need you up here!"); } V.n = C.battles; V.on = true; }
      V.secs += dt; if (V.stage === "line" && !down && d2(P, C.spec) < LINE_R) V.here += dt; return;
    }
    if (!V.on) return; V.on = false; over(w);
  }
  function over(w) {
    const L = (w.log || []).filter(function (l) { return l.kind === "battle"; }), l = L[L.length - 1], won = !!l && l.winner === home(), lost = !!l && !!l.winner && !won;
    if (V.here < Math.min(STOOD, V.secs * PART) || V.here <= 0) {
      if (V.late || down) return; V.missed++;                                                  // (it began while he was still on his way)
      if (V.missed >= MISSES) { wrote("You signed up and didn't show, so I took your name off the list."); quit(); } else save(); return;
    }
    const n = PAY + (won ? WON : 0); V.fought++; V.missed = 0; pay(n); if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(5);
    const F = CBZ.factions; if (F && F.isMember && F.isMember("army") && F.credit) safe(function () { F.credit("army", "orders", 1); });
    tell([(won ? "They're gone. " : lost ? "We can't hold it! Fall back up the road! " : "We held them. ") + (V.kb ? (NUM[V.kb] || V.kb) + " of them " + (V.kb === 1 ? "is" : "are") + " yours. " : "") + "That's " + money(n) + ".", "They'll be back. Reload while you can. You can go home if you need to, and I'll text you when it starts."]);
    if (CBZ.fpsAddAmmo) CBZ.fpsAddAmmo(MORE, "carbine"); V.kb = 0; save();
  }
  function listen() {
    const A = CBZ.army; if (bus || !A || !A.on) return; bus = true;
    A.on(function (e) {
      if (!e || e.type !== "yours" || !e.data) return;
      const F = CBZ.factions;
      if (e.data.dead && e.data.nation && F?.militaryCountry?.() === e.data.nation) {
        F.expel("army", "You killed one of our own soldiers.");
        return;
      }
      if (!V || V.stage !== "line") return;
      if (e.data.nation === V.foe) { if (e.data.dead) { V.k++; V.kb++; } return; }
      if (e.data.nation !== home()) return;
      if (e.data.dead) { tell(["You just killed one of ours! Get out of here!"]); wrote("You're off the list. Don't come back here."); quit(true); }
      else if (T - shout > 12) { shout = T; tell(["He's one of ours! Watch where you're shooting!"]); }
    });
  }

  // ---- how it ends --------------------------------------------------------------------------------------
  function quit(keepSaid) { V = null; site = null; if (!keepSaid) said = []; const q = ours(), M = CBZ.fullMap; if (q && M.clearWaypoint) safe(function () { M.clearWaypoint("city"); }); save(); }
  function wounded(P) {
    if (CBZ.player.dead) { if (!down && V.stage === "line" && site && d2(P, site) < UP_R) down = { fought: V.on }; return; }
    if (!down) return; const n = down.fought ? PAY : 0, bill = +(CBZ.game && CBZ.game._lastBill) || 0; down = null; if (n + bill > 0) pay(n + bill);
    wrote("They carried you out under fire. The army paid your hospital bill" + (n ? ", and " + money(n) + " for the day" : "") + ". You've done enough."); if (n) V.fought++; news(); quit();
  }
  function news() {
    if (!V.fought || !CBZ.news || !CBZ.news.push) return; const n = CBZ.game && CBZ.game.playerName || CBZ.player && CBZ.player.name, c = V.fought === 1 ? "one battle" : (NUM[V.fought] || String(V.fought)).toLowerCase() + " battles";
    safe(function () { CBZ.news.push((n || "A volunteer") + " is back from the " + nameOf(V.foe) + " front", { sub: "He stood in " + c + (V.k > 2 ? " and " + (NUM[V.k] || V.k).toString().toLowerCase() + " enemy soldiers were killed by him" : ""), cat: "WAR", key: "volunteer:" + V.war }); });
  }
  function peace(w) {
    if (V.on) { V.on = false; over(w); if (!V) return; }                                          // (the last battle ended the war)
    if (V.fought) { pay(BACK_HOME); if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(10 * V.fought); wrote((w && w.winner === home() ? "It's over! They surrendered!" : "It's over. We lost the war, but not because of you.") + " You can keep the rifle. " + money(BACK_HOME) + " for coming home."); news(); }
    else wrote("The war's over. We don't need you up there anymore."); quit(true);
  }

  // ---- the book ------------------------------------------------------------------------------------------
  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w) w.volunteer = V && { w: V.war, h: V.home, f: V.foe, s: V.stage, g: V.serg, k: V.k, b: V.fought, m: V.missed, d: V.got }; }
  function load() { const o = W && W.volunteer; V = o && o.w ? { war: o.w, home: o.h || "republic", foe: o.f, stage: o.s === "line" ? "line" : "road", serg: o.g || "Hale", k: o.k | 0, kb: 0, fought: o.b | 0, missed: o.m | 0, got: o.d | 0, n: -1, here: 0, secs: 0, on: false, late: false, t: T } : null; site = null; down = null; said = []; send(man); man = null; }

  function look(dt) {
    const P = you(), w = war(); if (!P) return; called(w); table(w, P); talk(dt); if (!V) { if (man && unseen(man.pos.x, man.pos.z, 60)) { send(man); man = null; } return; }
    if (office()) { quit(); return; }                                                               // (now it is his war altogether)
    const O = PW().warOf ? PW().warOf(V.war) : null; if (!O) { quit(); return; }
    wounded(P); if (!V) return; if (O.ended || !w) { peace(O); return; }
    behind(w, P, dt, !!site && d2(P, site) > 2600); battle(w, P, dt); if (V) meets(w, P, dt);
  }
  function step(dt) {
    T += dt; acc += dt; if (acc < 0.25) return; const s = acc; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") return;
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; load(); } listen(); look(s);      // (another life: another name on the list)
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.49, step);

  CBZ.warVolunteer = {
    step: step, sign: function () { return sign(null); },
    discharge: function () { if (V) quit(); },
    // on the war's road: where the lorry sets him down, and where it goes on to (city/warlorry.js)
    stops: function (w) { const F = FL(); if (!w || !F || !F.placeOf) return null; const b = digs(w) ? F.HOLD_BACK : F.ATTACK_BACK; return safe(function () { return { stop: F.placeOf(w, home(), b + BEHIND), end: F.placeOf(w, home(), b + 50) }; }, null); },
    war: war,
    // whose rifle he has: the side whose table he signed at (city/warroom.js home). Two towns at war have two tables
    country: function () { return V ? V.home : null; },
    // he shoots because he was told to: at the line, with the rifle they gave him (city/wanted.js: that is no crime)
    duty: function () { const P = you(); return !!(V && V.stage === "line" && site && P && d2(P, site) < 1100); },
    side: function () { return V && V.stage === "line" && !office() ? home() : null; },
    at: function (w) { const P = you(), q = V && w && V.war === w.id ? front(w) : null; return !!(q && P && d2(P, q) < UP_R); },
    state: function () { return V ? { war: V.war, foe: V.foe, stage: V.stage, sergeant: V.serg, killed: V.k, fought: V.fought, missed: V.missed, got: V.got, here: Math.round(V.here), man: man, site: site, desk: desk && desk.p } : { stage: null, desk: desk && desk.p, table: desk && { x: desk.x, z: desk.z, h: desk.h } }; },
  };
})();

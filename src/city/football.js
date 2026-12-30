/* ============================================================
   city/football.js: THE NUCLEAR BRIEFCASE IS A THING, AND WHOEVER HAS IT HAS IT.

   Owner (2026-12-30): "if my security with nuclear briefcase is knocked people
   should try to steal it like anything else and I president too should be able to
   pick it up anyone can and order a nuke with it just like Pres can now".

   ONE CASE A COUNTRY, and it is a bag like every other bag (city/inventory.js
   cashBags, make "football"): it is carried in a hand, set down, thrown, put in a
   trunk, left on the road. In it are the handset, the options and the codes; who
   holds it open can send the bomber, on the same map the President has.

     THE AIDE   one of the men round the President carries it and does not fight
                (`_carries`: systems/actorweapons.js, city/brain_protection.js).
     HE FALLS   killed, knocked out, on his back, seized, cuffed, fired, or he has
                to draw: it lies where he stood.
     HIS MEN    the nearest free one runs for it, by the doors and the stairs, and
                is the aide from then on.
     THIEVES    so does whoever of the people round there has it in him: the ones
                who stormed the house, an angry man in a crowd, a gang's man.
                Who has it runs; the guards shoot at whoever has it.
     YOU        President or not: Pick up, and in your hands: Nuke, Put down,
                Throw. Not the President, and they come after you for it.
     THE CODES  are changed five minutes after it was lost (or a minute after the
                President says so: "change the codes"). Then the old case is a
                case, and the men have a new one.
     GONE       a thief who got clear with it: it is known to be missing. One who
                came for the state uses it, if the codes still hold.

   IN A ROOM the machine that runs his men runs his case; the others are told where
   it lies and in whose hand it is ("nukecase"), and pick it up like anybody.

   PUBLIC: CBZ.football = { mesh(), order(), leaves(ped, why), of(country),
             holder(country), yours(), hear(text), audit() }
   LOAD: after inventory.js, warroom.js, protection.js, sayline.js, net.js.
   Check: node tools/football-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || CBZ.football) return;
  const g = CBZ.game || (CBZ.game = {});
  const HOW = { how: "hang", side: "l", keep: true };
  const REACH = 0.95, CODES = 300, SOONER = 45, OPEN_S = 1.1, CLOSE_S = 0.8, CLEAR = 75, USE_IT = 70;
  const CASES = new Map(), OLD = []; let clock = 0, acc = 0, nth = 0;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const h01 = function (n) { const s = Math.sin(n * 57.3 + 11.7) * 18743.137; return s - Math.floor(s); };
  const hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const P0 = function () { return CBZ.player; }, net = function () { return CBZ.net && CBZ.net.active ? CBZ.net : null; };
  const W = function () { return CBZ.warroom; }, B = function () { return CBZ.cashBags; }, PR = function () { return CBZ.protection; };
  const mat = function (hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); };
  const you = function () { return CBZ.city && CBZ.city.playerActor || P0(); };
  const isYou = function (p) { return !!p && (p === P0() || p === you() || (p.isPlayer && p.netId == null)); };      // (another player is a player too, but not you)
  function say(p, t) { if (p && !p.dead && CBZ.citySay) safe(function () { CBZ.citySay(p, t, "#dfe7ff", 3); }); }
  function news(h, o) { if (CBZ.news && CBZ.news.push) safe(function () { CBZ.news.push(h, Object.assign({ kind: "breaking", cat: "STATE", phone: true }, o)); }); }

  /* THE CASE. The real one is an aluminium attache case in a black leather jacket:
     about 46 x 34 x 13 cm, and a stub of antenna by the handle. The hard case
     everybody else has (city/carryitems.js), with a lid that swings
     (userData.lid); inside the black book of options, the secure handset in its
     cradle, the card with the codes. It lies on its back; the handle is on +X. */
  const CASE = { shell: 0x17181b, W: 0.34, L: 0.46, HB: 0.086, HL: 0.040, kg: 9 };
  function mesh() {
    const I = CBZ.carryItems, bake = CBZ.itemAssetBaked; if (!THREE || !I || !bake) return null;
    const box = function (g0, w, h, d, x, y, z, hex) { const b = new THREE.Mesh(CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d), mat(hex)); b.position.set(x, y, z); g0.add(b); };
    const inside = function (g0, q) {
      const y = q.y0;
      box(g0, q.x1 - q.x0, 0.003, q.z1 - q.z0, 0, y + 0.0015, 0, 0x3a3d44);
      box(g0, 0.24, 0.026, 0.17, 0.02, y + 0.016, -0.115, 0x0b0b0d); box(g0, 0.232, 0.020, 0.004, 0.02, y + 0.016, -0.0285, 0xd9d4c3); box(g0, 0.10, 0.0012, 0.05, 0.05, y + 0.0296, -0.115, 0x7a1c1c);
      box(g0, 0.075, 0.020, 0.185, 0.05, y + 0.013, 0.105, 0x24262b); box(g0, 0.046, 0.022, 0.172, 0.05, y + 0.030, 0.105, 0x101113);
      for (const s of [-1, 1]) box(g0, 0.056, 0.014, 0.040, 0.05, y + 0.040, 0.105 + s * 0.066, 0x1a1b1e);
      box(g0, 0.085, 0.002, 0.055, -0.085, y + 0.004, 0.115, 0xe6e1d2); box(g0, 0.085, 0.0006, 0.012, -0.085, y + 0.0054, 0.125, 0x7a1c1c);
      box(g0, 0.012, 0.050, 0.012, 0.155, y + 0.055, -0.19, 0x101113);
    };
    const base = bake("football:base", null, null, Object.assign({ kind: "stashcase", part: "base", inside }, CASE)), lid = bake("football:lid", null, null, Object.assign({ kind: "stashcase", part: "lid" }, CASE));
    if (!base || !lid) return null;
    lid.position.set(-CASE.W / 2, 0.007 + CASE.HB, 0); base.add(lid);
    base.name = "nuclear-football"; lid.name = "football-lid"; base.userData.lid = lid; base.userData.lidOpen = -1.75;
    return base;
  }

  // ================================================================ whose, and who has it
  /* the President whose men are here: { us, men, body } */
  function ring() {
    const us = safe(function () { return W().nation(); }, null), P = PR(); if (!P) return null;
    if (us) { const d = safe(function () { return P.get("off_" + us); }, null); return d && d.memberPedRefs ? { us: us, men: d.memberPedRefs, body: you(), yours: true } : null; }
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return null;
    const r = P.npcRing ? safe(P.npcRing, null) : null; return r && r.men.length && r.us ? r : null;
  }
  function lying(p) { const f = p.char && p.char.fall; return p.ko > 0 || !!(f && f.on && f.phase !== "getup") || !!(p._bf && p._bf.on); }
  const able = function (q) { return !!q && !q.dead && !!q.pos && !lying(q) && !q.restraint && !q.cuffed && !q.surrender && !q.inCar && !q._cbzSeat; };
  // may this man take it: on his feet, a hand free, nobody he is fighting
  function freeHands(q, now) {
    if (!able(q) || !q.group || q.rage || q.state === "fight" || q._order || q._ho || q._custodyJob || (q._subornT || 0) > 0) return false;
    if (!now && CBZ.gunDiscipline && CBZ.gunDiscipline.drawn(q)) return false;
    return !(q._carries && q._carries.what !== "football");
  }
  function liveBag(c) { const b = c.bag; if (b && !b.dead && b.mesh && B() && CBZ.loads.all().indexOf(b) >= 0) return b; c.bag = null; return null; }
  function newBag(c, x, y, z) {
    if (!B()) return null; const b = B().spawn(x, y, z, 0, { empty: true, make: "football", srcName: "the case" }); if (!b) return null;
    b.nuke = c.us; b.void = false; return (c.bag = b);
  }
  // off whoever has it (nowhere yet)
  function off(c) {
    const p = c.by, b = liveBag(c); if (c.op) endOp(c);
    if (p && p !== "you" && p.pid == null && p._carries && p._carries.what === "football") p._carries = null;
    if (b && p !== "you") { const ch = CBZ.carry && CBZ.carry.who(b.mesh); if (ch) CBZ.carry.drop(ch, b.mesh, { leave: true }); }
    c.by = null; c.ch = null;
  }
  /* INTO SOMEBODY'S HAND. `up`: he bends to it and takes it; otherwise it is his already. */
  function into(c, p, up) {
    const b = liveBag(c) || newBag(c, p.pos.x, p.pos.y || 0, p.pos.z); if (!b) return false;
    if (b.car && B().free) B().free(b);
    c.by = p; b.carried = true; b.air = false; b._cbzBy = p; b.x = p.pos.x; b.y = p.pos.y || 0; b.z = p.pos.z;
    p._carries = { what: "football", release: function (why) { if (c.by === p) fall(c, why); } };
    if (up && p.char && CBZ.verbs && CBZ.verbs.pickup) { c.ch = p.char; CBZ.verbs.pickup(p, b.mesh, { carry: HOW }); }
    else hold(c);
    return true;
  }
  // in the hand of the body he is drawn with now (near and far he has two)
  function hold(c) {
    const p = c.by, b = liveBag(c), ch = p && p.char; if (!b || !p || p === "you" || !CBZ.carry) return;
    if (c.ch && c.ch !== ch && CBZ.carry.has(c.ch, b.mesh)) CBZ.carry.drop(c.ch, b.mesh, { leave: true });
    c.ch = ch || null; if (!ch) { if (b.mesh.parent) b.mesh.parent.remove(b.mesh); return; }
    if (!CBZ.carry.has(ch, b.mesh) && !(CBZ.verbs && CBZ.verbs.pickupOf && CBZ.verbs.pickupOf(p))) CBZ.carry(ch, b.mesh, HOW);
    b.x = p.pos.x; b.y = p.pos.y || 0; b.z = p.pos.z;
  }
  // IT LIES THERE: out of his hand, from where it was in it
  function fall(c, why) {
    const p = c.by, b = liveBag(c); if (!b) { off(c); return; }
    if (c.op) endOp(c); const at = p && p !== "you" && p.pos ? p.pos : b, yaw = p && p.group ? p.group.rotation.y : 0;
    if (p && p !== "you" && p.pid == null && p._carries && p._carries.what === "football") p._carries = null;
    c.by = null; c.ch = null; c.thief = null; b.by = null;
    if (b.mesh.userData.lid) b.mesh.userData.lid.rotation.z = 0;
    if (CBZ.carry && CBZ.carry.who(b.mesh)) { const soft = why === "left" || why === "fired"; B().fall(b, soft ? 0 : Math.cos(yaw) * 0.8, soft ? 0 : 0.5, soft ? 0 : -Math.sin(yaw) * 0.8); }
    else B().lay(b, at.x, safe(function () { return CBZ.groundAt(at.x, at.z, (at.y || 0) + 0.5); }, at.y || 0), at.z, yaw);
    onGround(c, why);
  }
  function onGround(c, why) { standDown(c); if (c.fetch) release(c.fetch); c.downAt = clock; c.drop = ++nth; c.why = why || ""; c.fetch = c.runs = null; if (c.lostAt == null && c.own) lost(c, why); tell(c, "down"); }
  function lost(c, why) { c.lostAt = clock; c.codesAt = clock + CODES; c.told = false; if (why !== "left" && why !== "fired") c.saidLost = false; }
  function found(c) { c.lostAt = null; c.codesAt = 0; c.told = false; c.saidLost = true; c.fetch = c.runs = c.thief = null; c.outT = 0; standDown(c); }

  // ================================================================ his men
  function release(q) { if (!q) return; q._errand = null; if (PR() && PR().errand) PR().errand(q, null); }
  // guns away, back round him
  function standDown(c) { for (const q of c.hunt || []) { q._mayShoot = null; if (q._drewFor) { q._drewFor = null; q._detWhy = null; if (CBZ.npcDrawReason) safe(function () { CBZ.npcDrawReason(q, null, null); }); } if (q.state === "flee") q.state = "walk"; if (q.rage && (q.rage === c.after)) { q.rage = null; if (q.state === "fight") q.state = "walk"; } release(q); } c.hunt = []; c.after = null; }
  function lead(R) { return R.men.find(function (q) { return able(q) && q._protRole === "shift-leader"; }) || R.men.find(able) || null; }
  // it lies there: the nearest one who can runs for it
  // (hands on the President: he comes before the case, and only who has it at his feet picks it up)
  const inFight = function (R) { return !!(CBZ.handsOff && CBZ.handsOff.of(R.yours ? "player:pres" : "pres:npc")); };
  function fetch(c, R, dt) {
    const b = c.bag, back = c.lastYou && R.yours && hyp(P0().pos, b) < 3.2;                       // (you put it down yourself and stand over it)
    if (clock - c.downAt < (back ? 6 : c.why === "killed" ? 1.1 : 0.7)) return;
    let q = c.fetch; if (q && (!able(q) || q._ho || R.men.indexOf(q) < 0 || q._order || q.rage)) { release(q); q = c.fetch = null; }
    if (!q) {
      let bs = inFight(R) ? 3 : 90; for (const m of R.men) { if (!freeHands(m, true)) continue; const s = hyp(m.pos, b) + Math.abs((m.pos.y || 0) - b.y) * 4 + (m._protRole === "shift-leader" ? 9 : 0); if (s < bs) { bs = s; q = m; } }
      if (!q) return; c.fetch = q; q._errand = b; if (hyp(q.pos, b) > 3 && !(c.calledT > clock)) { c.calledT = clock + 12; say(q, ["I've got the case!", "The case! I'm on it!", "Going for the case!"][nth % 3]); }
    }
    if (hyp(q.pos, b) < REACH && Math.abs((q.pos.y || 0) - b.y) < 1.2) { c.fetch = null; release(q); if (into(c, q, true)) { found(c); tell(c, "home"); } return; }
    PR().errand(q, b.x, b.y, b.z, dt);
  }
  /* WHO ELSE WOULD: whoever is near it and has it in him. Asked once each time it
     falls. The house's own people, officers and soldiers of the state do not. */
  function nerve(p, c) {
    if (!able(p) || p.child || p.kind === "cop" || p._protUnit || p._presStaff || p.staffPost || p.companion || p.recruited || p.isAnimal || p.animal || (PR() && PR().friendly && PR().friendly(p))) return 0;
    if (p._stormer || p._coup || p.militant || p.faction === "cell" || p._kite) return 1;
    if (p.kind === "gang" || p.gang) return 0.45;
    if (p._mob) { const m = CBZ.mob && CBZ.mob.get && CBZ.mob.get(p._mob); return p.rage || m && m.anger > 0.6 ? 0.5 : 0.05; }
    return (p.aggr || 0) > 0.7 ? 0.35 : p.vagrant ? 0.2 : 0.015;
  }
  function thieves(c, R, dt) {
    const b = c.bag; let p = c.runs;
    if (p && (!able(p) || hyp(p.pos, b) > 24)) p = c.runs = null;
    if (!p && (c.lookT || 0) < clock) {
      c.lookT = clock + 0.4; const L = CBZ.cityPeds || []; let bs = 15;
      for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || !q.pos || q.dead) continue; const d = hyp(q.pos, b); if (d >= bs || Math.abs((q.pos.y || 0) - b.y) > 1.4 || q._fbRoll === c.drop) continue; const n = nerve(q, c); if (n <= 0) continue; q._fbRoll = c.drop; if (h01(nth * 3.1 + i * 0.77) < n) { bs = d; p = q; } }
      if (p) { c.runs = p; p.rage = null; p.fear = 0; if (CBZ.mob && CBZ.mob.sendOff) safe(function () { CBZ.mob.sendOff(p, b.x, b.z); }); }
    }
    if (!p) return;
    if (hyp(p.pos, b) < REACH) { c.runs = null; if (c.fetch) { release(c.fetch); c.fetch = null; } if (!into(c, p, true)) return; c.thief = p; c.outT = 0; c.runT = 0; standDown(c); tell(c, "ped", p); alarm(c, R, p); return; }
    p.state = "walk"; PR().order(p, b.x, b.z, 4.6, null, false, 0, 0, 0.3);
  }
  function alarm(c, R, who) {
    if (c.saidLost && c.after) return; c.saidLost = true; const q = R && lead(R); if (!q) return;
    say(q, R.yours ? "They've got the case, sir! Codes change in five minutes!" : ["He's got the case! Stop him!", "The case! Stop that man!"][nth % 2]);
    const seen = isYou(who) && !R.yours; if (seen && CBZ.cityRaiseStars) safe(function () { CBZ.cityRaiseStars(5, "Nuclear briefcase stolen"); });
    // (another player's hands: he is told on his own machine, where his stars and his news are)
    const n = net(); if (n && who && who.netId != null && !isYou(who)) n.sendEv({ e: "nukecase", c: c.us, s: "hunt", to: who.netId, x: 0, y: 0, z: 0 });
    if (seen || (c.bag && hyp(P0().pos, c.bag) < 200)) news("Nuclear briefcase stolen", { sub: seen ? "The Secret Service is after the thief" : "Taken from the President's own guard", at: { x: c.bag.x, z: c.bag.z }, key: "case:" + c.drop });
  }
  // he has it in his hand: they stop him, whoever he is
  function chase(c, R, body, dt) {
    if (c.after !== body) { standDown(c); c.after = body; }
    if ((c.huntT || 0) < clock) {
      c.huntT = clock + 0.35; const L = c.hunt = (c.hunt || []).filter(function (q) { return able(q) && R.men.indexOf(q) >= 0 && !q._ho; }), up = R.men.filter(able).length, most = inFight(R) ? 0 : Math.max(1, Math.min(4, up - 2));
      while (L.length > most) { const q = L.pop(); q._mayShoot = null; if (q.rage === body) { q.rage = null; q.state = "walk"; } release(q); }
      if (L.length < most) { const F = R.men.filter(function (q) { return able(q) && !q._ho && !q._order && L.indexOf(q) < 0 && q._protRole !== "shift-leader" && hyp(q.pos, body.pos) < 80; }).sort(function (a, b) { return hyp(a.pos, body.pos) - hyp(b.pos, body.pos); }); while (L.length < most && F.length) L.push(F.shift()); }
      for (const q of L) {
        q._errand = c.bag; q._mayShoot = body; q.fear = 0;
        if (!q._drewFor) { q._drewFor = body; q._detWhy = "ward"; if (CBZ.cityBrain && CBZ.cityBrain.unholster) safe(function () { CBZ.cityBrain.unholster(q); }); if (CBZ.npcDrawReason) safe(function () { CBZ.npcDrawReason(q, "order", body); }); }
        if (q.armed && q.ammo != null && q.ammo < 6) q.ammo = 30;
      }
    }
    for (const q of c.hunt) {
      const d = hyp(q.pos, body.pos), sees = d < 24 && Math.abs((q.pos.y || 0) - (body.pos.y || 0)) < 2.5 && !(CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, body.pos.x, body.pos.z, (q.pos.y || 0) + 1.4));
      if (sees) { if (q.rage !== body || q.state !== "fight") { PR().errand(q, null); q._errand = c.bag; q.rage = body; q.state = "fight"; q.path = null; } if (d > 9) PR().order(q, body.pos.x, body.pos.z, 4.8, null, false, 0, 0, 6); else if (q.moveOrder) PR().order(q, q.pos.x, q.pos.z, 0, Math.atan2(body.pos.x - q.pos.x, body.pos.z - q.pos.z), false, 0, 0, 0.6); }
      else { if (q.rage === body) { q.rage = null; q.state = "walk"; } PR().errand(q, body.pos.x, body.pos.y || 0, body.pos.z, dt); }
    }
  }
  function run(c, R, dt) {
    const p = c.thief; if ((c.runT -= dt) <= 0) { c.runT = 2.2; p.rage = null; p.surrender = false; const q = c.hunt && c.hunt[0] || R && R.body, at = q && q.pos ? q.pos : c.bag; if (CBZ.cityFleeFrom) safe(function () { CBZ.cityFleeFrom(p, at.x, at.z); }); p.state = "flee"; p.fear = Math.max(p.fear || 0, 5); }
    let near = P0() && P0().pos ? hyp(P0().pos, p.pos) : 999; if (R) for (const q of R.men) if (!q.dead) near = Math.min(near, hyp(q.pos, p.pos));
    c.outT = near > CLEAR ? (c.outT || 0) + dt : 0;
    if (c.outT > 5 || p._gone || p._removed || (CBZ.cityPeds || []).indexOf(p) < 0) away(c, p, R);
  }
  // he got clear with it
  function away(c, p, R) {
    const state = !!(p._stormer || p._coup || p.militant || p.faction === "cell" || p._kite); standDown(c); off(c); const b = c.bag; if (b) B().take(b); c.bag = null; c.thief = null; c.gone = { at: clock, use: state && !c.void ? clock + USE_IT : 0 };
    news("The nuclear briefcase is missing", { sub: state ? "The men who took it came for the state" : "The thief got away with it", key: "gone:" + c.drop }); tell(c, "away");
    if (R && R.yours) { say(lead(R), "We lost him, sir. He still has the case."); if (CBZ.politics && CBZ.politics.event) safe(function () { CBZ.politics.event("case-lost", { all: -4, scandal: 14 }); }); }
  }
  // the men who took it had a use for it: the house it was taken from
  function used(c) {
    const at = safe(function () { const p = CBZ.presidentOffice.palace ? CBZ.presidentOffice.palace(c.us) : null; return p && p.x != null ? p : null; }, null) || c.home; c.gone.use = 0; if (!at) return;
    const r = safe(function () { return W().order("nuke", { nation: c.us, target: { x: at.x, z: at.z, label: "the capital", nation: c.us } }); }, null); if (r && r.ok) news("Stolen nuclear briefcase used", { sub: "A bomber has its orders and will not answer", key: "used:" + c.drop });
  }
  /* THE CODES ARE CHANGED: the old case is a case, wherever it is, and his men have
     another. */
  function changed(c, R) {
    c.void = false; const b = liveBag(c); if (b) { b.void = true; if (c.op) endOp(c); if (c.by && c.by !== "you" && c.by.pid == null) { c.by._carries = null; b.old = c.by; } OLD.push(b); tell(c, "void"); }
    standDown(c); c.bag = null; c.by = null; c.ch = null; c.gone = null; found(c); if (R && R.yours) say(lead(R), "The codes are changed, sir. That case is dead.");
  }

  // ================================================================ every frame
  function caseOf(us, own) { let c = CASES.get(us); if (!c) CASES.set(us, c = { us: us, own: false, bag: null, by: null, ch: null, op: null, hunt: [], lostAt: null, codesAt: 0, downAt: 0, drop: 0 }); if (own) c.own = true; return c; }
  function drop(c) { standDown(c); if (c.fetch) release(c.fetch); off(c); const b = liveBag(c); if (b) B().take(b); CASES.delete(c.us); }
  function tick(dt) {
    const R = ring(); if (R) caseOf(R.us, true);
    // it is in your hands or it is not: the hands know (city/inventory.js)
    const mine = B() && B().carried ? B().carried() : null;
    for (const c of [...CASES.values()]) {
      const b = liveBag(c), here = R && R.us === c.us ? R : null;
      if (c.own && !here && !c.lostAt && c.by !== "you") { drop(c); continue; }                                    // (no President here any more, or no men)
      if (here && here.body && here.body.pos && CBZ.presidentOffice && !c.home) c.home = { x: here.body.pos.x, z: here.body.pos.z };
      if (b && b === mine && c.by !== "you") { const was = c.by; if (was && was !== "you" && was._carries) was._carries = null; c.by = "you"; c.ch = null; c.lastYou = true; c.thief = c.runs = null; if (c.fetch) { release(c.fetch); c.fetch = null; } standDown(c); tell(c, "up"); if (here && here.yours) { c.lostAt = null; c.codesAt = 0; } else if (c.own && c.lostAt == null) lost(c, "taken"); c.saidLost = false; }
      else if (c.by === "you" && b !== mine) { c.by = null; if (c.op) endOp(c); if (b && !b.car && !b.carried) { c.wait = true; } else if (b && b.car) { c.inCar = true; } }
      if (c.wait && b && !b.air && !b.carried) { c.wait = false; onGround(c, "put down"); }
      if (c.inCar && b && !b.car && !b.carried) { c.inCar = false; onGround(c, "put down"); }
      const p = c.by;
      if (p && p !== "you") {
        if (p.pid != null) { const r = CBZ.netRemoteActor && CBZ.netRemoteActor(p.pid); if (!r || !net()) { if (c.own || net() && net().isHost()) fallOf(c, r); } else { p.char = r.char; p.pos = r.pos; p.group = r.group; hold(c); if (r.dead) { p.gone = (p.gone || 0) + dt; if (p.gone > 2.5) fallOf(c, r); } } }
        else if (!able(p) && !(p.inCar || p._cbzSeat)) fall(c, p.dead ? "killed" : "down");
        else if (here && c.thief !== p && here.men.indexOf(p) < 0) fall(c, "left");
        else hold(c);
      }
      if (c.op) tickOp(c, dt);
      if (!c.own) continue;
      if (c.gone) { if (c.gone.use && clock > c.gone.use) used(c); }
      if (c.lostAt != null && c.codesAt && clock > c.codesAt) { changed(c, here); continue; }
      if (!here) continue;
      if (c.thief) { run(c, here, dt); if (c.thief) chase(c, here, c.thief, dt); continue; }
      if (c.by === "you") { if (!here.yours && !P0().dead) { alarm(c, here, you()); chase(c, here, you(), dt); } continue; }
      if (c.by && c.by.pid != null) { const r = CBZ.netRemoteActor && CBZ.netRemoteActor(c.by.pid); if (r && !r.dead && r.pos) { if (!c.after) alarm(c, here, r); chase(c, here, r, dt); } continue; }
      if (c.by || c.gone || c.wait || c.inCar) continue;
      if (b) { if (b.carried || b.air) continue; fetch(c, here, dt); if (!c.by) thieves(c, here, dt); continue; }
      // first issue: one who is not the shift leader (he runs the detail)
      if ((c.issueT || 0) > clock) continue; c.issueT = clock + 1;
      let want = null, wd = 1e9; for (const q of here.men) { if (!freeHands(q)) continue; const d = (here.yours ? 0 : hyp(q.pos, here.body.pos)) + (q._protRole === "shift-leader" ? 1e4 : 0); if (d < wd) { wd = d; want = q; } } if (want) { into(c, want, false); found(c); }
    }
    for (let i = OLD.length - 1; i >= 0; i--) { const b = OLD[i]; if (b.dead) { OLD.splice(i, 1); continue; } const q = b.old; if (q && (q.dead || lying(q) || (CBZ.cityPeds || []).indexOf(q) < 0)) { b.old = null; if (CBZ.carry && CBZ.carry.who(b.mesh)) B().fall(b, 0.3, 0.2, 0.2); else b.carried = false; } }
  }
  function fallOf(c, r) { const b = liveBag(c), at = r && r.pos || c.by && c.by.pos || b; if (b && CBZ.carry && CBZ.carry.who(b.mesh)) CBZ.carry.drop(CBZ.carry.who(b.mesh), b.mesh, { leave: true }); c.by = null; c.ch = null; if (b && at) { B().lay(b, at.x, at.y || 0, at.z, 0); onGround(c, "down"); } }

  // ================================================================ the order it is for
  /* THE CASE COMES UP AND OPENS in the hands of whoever has it, the map comes up, a
     spot is picked with the blast drawn on it, Launch or close. The President's
     goes through the button of the Situation Room (Congress, the act, the verdict of
     the country); anybody else's goes straight to the bomber. */
  function nuke(c) {
    const b = c && liveBag(c), w = W(); if (!b || c.op || !c.by || !w) return false; const mine = c.by === "you", ch = mine ? CBZ.playerChar : c.by.char, pres = w.nation() === c.us, tell1 = function (t) { if (mine) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, 2.4); } else say(c.by, t); };
    if (b.void) { tell1("The codes were changed."); return false; }
    const ready = w.can("nuke", { nation: c.us, load: false, target: { x: 0, z: 0, label: "", nation: null } }); if (!ready.ok) { tell1(w.missingLine("nuke", c.us) || ready.why); return false; }
    c.op = { phase: "open", t: 0, who: c.by, ch: ch, pres: pres }; if (CBZ.carry && CBZ.carry.has(ch, b.mesh)) { CBZ.carry.as(ch, b.mesh, "out"); CBZ.carry.open(ch, b.mesh, 1); } if (!mine) say(c.by, "Sir."); return true;
  }
  function endOp(c) { const op = c.op; c.op = null; if (!op) return; if (op.phase === "pick" && CBZ.fullMap && CBZ.fullMap.picking && CBZ.fullMap.picking()) CBZ.fullMap.close(false); const b = liveBag(c); if (b && CBZ.carry && CBZ.carry.has(op.ch, b.mesh)) CBZ.carry.as(op.ch, b.mesh, "hang", op.who === "you" ? B().hold(b, op.ch) : HOW); }
  function shut(c, op) { op.phase = "close"; op.t = 0; const b = liveBag(c); if (b && CBZ.carry && CBZ.carry.has(op.ch, b.mesh)) CBZ.carry.open(op.ch, b.mesh, 0); }
  function tickOp(c, dt) {
    const op = c.op, b = liveBag(c), w = W(), ok = function () { return c.op === op && c.by === op.who && !!liveBag(c) && !c.bag.void && !P0().dead && (op.who === "you" || able(op.who) && w.nation() === c.us); };
    if (!b || !ok()) { if (b && CBZ.carry && CBZ.carry.has(op.ch, b.mesh)) CBZ.carry.open(op.ch, b.mesh, 0); endOp(c); return; }
    op.t += dt;
    if (op.phase === "open" && op.t >= OPEN_S) {
      op.phase = "pick";
      const r = w.pick("nuke", { nation: c.us, holds: ok,
        onPick: function (tg) {
          if (!ok()) return; const pres = w.nation() === c.us, r1 = pres ? w.press("nuke", tg) : w.order("nuke", { nation: c.us, target: tg }), line = r1 && r1.ok ? r1.line || "Yes, sir." : r1 && r1.why || "Not now.";
          if (op.who === "you") { if (CBZ.city && CBZ.city.note) CBZ.city.note(line, 2.6, { from: "Strategic Command", app: "messages" }); } else say(op.who, line);
          if (r1 && r1.ok && !pres) { tell(c, "fired"); news("A stolen case has ordered a nuclear strike", { sub: tg.label || "", key: "case-used:" + c.drop }); }
          shut(c, op);
        }, onCancel: function () { if (c.op === op) shut(c, op); } });
      if (!r || !r.ok) { const t = r && r.why || "Not now."; if (op.who === "you") { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, 2.2); } else say(op.who, t); shut(c, op); }
    } else if (op.phase === "close" && op.t >= CLOSE_S) endOp(c);
  }
  const yours = function () { for (const c of CASES.values()) if (c.by === "you" && liveBag(c)) return c; return null; };
  const aides = function (p) { for (const c of CASES.values()) if (c.by === p && c.own && !c.thief) return c; return null; };

  // ================================================================ the room
  function tell(c, s, p) {
    const n = net(); if (!n || c.hush) return; const b = c.bag;
    if (s === "ped" && !(n.isHost() && p && p.nid)) return;                                          // (a body only this machine has)
    n.sendEv({ e: "nukecase", c: c.us, s: s, n: p && p.nid || 0, x: b ? +b.x.toFixed(2) : 0, y: b ? +b.y.toFixed(2) : 0, z: b ? +b.z.toFixed(2) : 0, r: b ? +(b.rot || 0).toFixed(2) : 0, v: b && b.void ? 1 : 0 });
  }
  function heard(m) {
    const n = net(); if (!n || typeof m.c !== "string" || !Number.isFinite(m.x + m.y + m.z)) return; let c = CASES.get(m.c); const act = CBZ.netRemoteActor && CBZ.netRemoteActor(m.id);
    if (m.s === "fired") { if (n.isHost() && W().spent) W().spent(m.c, "nuke"); return; }
    if (m.s === "hunt") {
      if (m.to !== n.id || safe(function () { return W().nation(); }, null) === m.c) return; if (CBZ.cityRaiseStars) safe(function () { CBZ.cityRaiseStars(5, "Nuclear briefcase stolen"); });
      news("Nuclear briefcase stolen", { sub: "The Secret Service is after the thief", key: "case:hunt" }); return;
    }
    if (!c) { if (m.s === "home" || m.s === "away" || m.s === "void") return; c = caseOf(m.c, false); }
    c.hush = true;
    const clear = function () { if (c.by === "you") { const b = liveBag(c); if (b) B().free(b); } off(c); };
    if (m.s === "down") { if (c.by !== "you" || c.own) { clear(); const b = liveBag(c) || newBag(c, m.x, m.y, m.z); if (b) { B().lay(b, m.x, m.y, m.z, m.r || 0); b.void = !!m.v; } c.thief = c.runs = null; c.wait = false; if (c.own) onGround(c, "put down"); } }
    else if (m.s === "up" && act) { if (c.by === "you" && m.id > n.id) { c.hush = false; tell(c, "up"); return; } clear(); if (c.fetch) { release(c.fetch); c.fetch = null; } standDown(c); const b = liveBag(c) || newBag(c, m.x, m.y, m.z); if (b) { if (b.car) B().free(b); b.carried = true; c.by = { pid: m.id, char: act.char, pos: act.pos, group: act.group }; c.wait = c.inCar = false; if (c.own && c.lostAt == null) lost(c, "taken"); c.saidLost = false; hold(c); } }
    else if (m.s === "ped") { const q = CBZ.netPuppetByNid && CBZ.netPuppetByNid(m.n); clear(); const b = liveBag(c); if (q && q.char && b) { b.carried = true; c.by = { pid: null, char: q.char, pos: q.pos, group: q.group, dead: false }; c.by.pup = q; } }
    else if (m.s === "home" || m.s === "away") { clear(); const b = liveBag(c); if (b && !c.own) { B().take(b); CASES.delete(c.us); } }
    else if (m.s === "void") { const b = liveBag(c); if (b && !c.own) { b.void = true; OLD.push(b); CASES.delete(c.us); } }
    c.hush = false;
  }

  // ================================================================ words
  // the President says so: "change the codes" (said to anybody, or to nobody)
  function hear(s) {
    if (!/\b(change|void|kill|cancel|scrap|new)\b[^.!?]*\bcodes?\b/i.test(String(s || ""))) return false; const R = ring(); if (!R || !R.yours) return false; const c = CASES.get(R.us), q = lead(R); if (!c || !q) return false;
    if (c.lostAt == null) { say(q, "We have the case, sir."); return true; } c.codesAt = Math.min(c.codesAt, clock + SOONER); say(q, "Changing them now, sir. Under a minute."); return true;
  }
  function wire() {
    const I = CBZ.interactions; if (!I || !I.register || !B() || !B().MAKES) return false;
    I.register("cashbagheld", { id: "case-nuke", slot: "k", prio: 104, bad: true, label: "Nuke", canShow: function (b) { return !!(b && b.make === "football" && !b.void && (function (c) { return c && c.bag === b && !c.op; })(yours())); }, onSelect: function () { nuke(yours()); } });
    I.register("ped", { id: "football-nuke", slot: "e", prio: 46, campaignSafe: true, bad: true, label: "Nuke", canShow: function (p) { const c = p && p._carries && p._carries.what === "football" ? aides(p) : null; return !!(c && !c.op && !p.dead && W() && W().nation() === c.us); }, onSelect: function (p) { nuke(aides(p)); } });
    if (CBZ.sayLine && CBZ.sayLine.hear) CBZ.sayLine.hear(function (s) { return hear(s); });
    if (CBZ.net && CBZ.net.onEv) { CBZ.net.onEv("nukecase", heard); CBZ.net.on("join", function () { for (const c of CASES.values()) if (c.own || c.by === "you") { if (c.by === "you") tell(c, "up"); else if (c.bag && !c.by && c.lostAt != null) tell(c, "down"); else if (c.thief) tell(c, "ped", c.thief); } }); }
    return true;
  }
  let wired = false;
  CBZ.onUpdate(46.35, function (dt) {
    if (g.mode !== "city") { if (CASES.size) for (const c of [...CASES.values()]) drop(c); return; }
    if (g.state !== "playing") return; if (!wired) wired = wire(); if (!wired) return;
    clock += dt; acc += dt; if (acc < 0.03) return; const d = acc; acc = 0; tick(d);
  });

  CBZ.football = {
    mesh: mesh, hear: hear,
    // the order, by whoever has the case of the country you hold
    order: function () { const us = safe(function () { return W().nation(); }, null), c = us && CASES.get(us) || yours(); return !!c && nuke(c); },
    // he is no longer his man: it goes down where he stands, the next one takes it
    leaves: function (p, why) { const c = aides(p); if (c) fall(c, why || "left"); return !!c; },
    of: function (us) { return CASES.get(us) || null; }, yours: yours,
    holder: function (us) { const c = CASES.get(us); return c ? c.by === "you" ? you() : c.by && c.by.pid == null ? c.by : null : null; },
    nerve: nerve,
    audit: function () { const o = {}; CASES.forEach(function (c, k) { const b = c.bag; o[k] = { own: c.own, by: c.by === "you" ? "you" : c.by ? c.by.pid != null ? "player " + c.by.pid : c.by.name || "somebody" : null, thief: !!c.thief, lies: b && !b.carried && !b.car ? [+b.x.toFixed(1), +b.y.toFixed(1), +b.z.toFixed(1)] : null, fetch: c.fetch && c.fetch.name || null, runs: c.runs && c.runs.name || null, hunt: (c.hunt || []).length, codes: c.codesAt ? Math.round(c.codesAt - clock) : null, gone: !!c.gone, op: c.op && c.op.phase || null }; }); return o; },
  };
})();

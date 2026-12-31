/* THE ONES INSIDE.

   A ruler is not only brought down by those who stand before the gate. The men in his own house can do it, and they do it for a reason
   that was there to be seen:

     THE COURT     there is a paper with his name on it (CBZ.insiders.order: a charge, a law he broke, a council's vote). Two officers
                   come to the desk with it
     THE CAPTAIN   the army has not been paid, or thinks nothing of him: an officer and a man of the guard. They take him away, and if
                   they hate him they do not
     HIS GUARD     badly paid, and he is not liked out there either: one of his own says so to his face, with a gun
     A MINISTER    who has had enough, in the room with him (the White House)

   THE DAY BEFORE somebody notices: a word on the phone, from one who still likes him. Pay the men, make up with the minister, leave the
   country: if the reason is gone in the morning, nobody comes.

   FOR THE PLAYER they walk in through the door, up to him: "Get up." Accept: hands, cuffs, out past everybody. Reject, or a gun in his
   hand, and it is settled in that room. FOR ANYBODY ELSE the same thing before his eyes when he is there, and in the news when he is not.

     CBZ.insiders  { order(cid, why): a court wants him, off(cid): it does not any more, facts(i), reason(i), begin(i, kind), state() }
   Saved: cityWorld.insiders { c: { i: { k, due, order: {why, day}, rest } }, last }
   LOAD: anywhere after city/takeover.js                                                                                          */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.insiders) return;
  const g = CBZ.game, hyp = Math.hypot, F = function () { return CBZ.frontier || null; }, Q = function () { return F() && F().realm || null; }, TK = function () { return CBZ.takeover; }, E = function () { return CBZ.cityErrand; };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[insiders]", e); return d; } };
  const day = function () { return CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, me = function () { return CBZ.player && CBZ.player.pos; }, you = function () { return CBZ.city && CBZ.city.playerActor || CBZ.player; };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : null; return w ? w.insiders || (w.insiders = { c: {}, last: day() }) : null; }, row = function (i) { const b = book(); return b ? b.c[i] || (b.c[i] = {}) : {}; }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const cid = function (i) { return Q() ? Q().id(i) : "republic"; }, yours = function (i) { if (i) return !!(Q() && Q().yours(i) && Q().row(i).over == null); const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; return !!(c && c.kind === "player"); };
  const name = function (i) { return Q() ? Q().short(i) : "the capital"; }, wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };
  const text = function (from, t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: t, priority: 2 }); }); };
  const gone = function (p) { return !p || p.dead || CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0 && !p._dormant && !(CBZ.cityCops && CBZ.cityCops.indexOf(p) >= 0); }, fit = function (p) { return !gone(p) && !(p.ko > 0) && !p.restraint && !p.surrender; };
  const near = function (a, b) { return hyp(a.x - b.x, a.z - b.z); }, unseen = function (q) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: q.x, y: (q.y || 0) + 1, z: q.z }); }, wall = function (a, b) { return !!(CBZ.wallBetween && CBZ.wallBetween(a.x, a.z, b.x, b.z, (a.y || 0) + 1.4)); };
  const say = function (p, t, s) { if (gone(p)) return; s = s || 3; if (F() && F().speak) F().speak(p, t, s); else if (CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(p, t, { secs: s, ear: 30, force: true }); }); };
  const face = function (p, q) { if (CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, q.x, q.z, 1); }); }, armed = function () { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); };

  // ================================================================ how things stand, 0 to 100
  // (what the general has seen himself, and what he thinks of you: city/generals.js)
  const mood = function (i) { const G = CBZ.generals; return G ? safe(function () { return G.bias(i); }, 0) : 0; };
  function facts(i) {
    const P = CBZ.politics, r = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(cid(i)) : null, liked = r && isFinite(r.approval) ? +r.approval : 50, o = { liked: liked, army: 60, guard: 60, minister: 60, role: null, court: row(i).order || null };
    if (!i && yours(0) && P && P.instLoyalty) {
      o.army = Math.max(0, Math.min(100, safe(function () { return P.instLoyalty("army"); }, 60) + mood(0))); o.guard = safe(function () { return P.instLoyalty("ss"); }, 60); const S = CBZ.presidentStaff;
      if (S && S.loyalty) for (const c of CBZ.presidency.CABINET_ROLES || []) if (S.has(c.key)) { const v = S.loyalty(c.key); if (v < o.minister) { o.minister = v; o.role = c.key; } }
      return o;
    }
    const m = CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(cid(i)); }) : null, paid = m && m.readiness != null ? m.readiness : 0.5, f = F(), reg = yours(i) && f && f.chair && f.chair.regard ? safe(function () { return f.chair.regard(i); }, 0) : 0, cash = Q() && Q().money ? Q().money(i) : 1, war = CBZ.polwar && CBZ.polwar.activeWarFor && CBZ.polwar.activeWarFor(cid(i));
    o.army = 46 + (paid - 0.5) * 70 + (liked - 50) * 0.35 + reg * 0.15 - (cash <= 0 ? 16 : 0) - (war && m && m.soldiers < (m.seedSoldiers || 1) * 0.5 ? 12 : 0) + mood(i);
    const rr = Q() && i ? Q().row(i) : null; o.guard = 56 + (cash > 0 ? 8 : -30) + (liked - 50) * 0.4 + reg * 0.1 - (rr && rr.bid ? 26 : 0); for (const k of ["army", "guard"]) o[k] = Math.max(0, Math.min(100, o[k])); return o;
  }
  // who comes, if it were today: null, nobody has a reason
  function reason(i) { const f = facts(i); if (f.court) return "court"; if (f.army < 24) return "general"; if (f.guard < 24) return "guard"; if (f.role && f.minister < 16) return "minister"; return null; }
  const kills = function (i, k) { const f = facts(i); return k === "minister" || k === "general" && f.army < 12 || k === "guard" && (f.guard < 10 || !!(Q() && i && Q().row(i).bid)); };

  /* A COURT WANTS HIM. Whoever writes the paper (laws, a council, a charge) says so here; the officers come by themselves */
  function order(c, why) { const i = TK() ? TK().index(c) : 0; if (i < 0) return false; const r = row(i); r.order = { why: why || "crimes in office", day: day() }; if (r.k !== "court") { r.k = "court"; r.due = day() + 1; tell(i, "court"); } save(); return true; }
  function off(c) { const i = TK() ? TK().index(c) : 0; if (i < 0) return; const r = row(i); r.order = null; if (r.k === "court") r.k = null; save(); }
  function tell(i, k) {
    if (yours(i)) {
      if (k === "court") { wire("Judges in " + name(i) + " have issued a warrant for the leader's arrest."); text("Your clerk", "Sir, a judge just signed a warrant for your arrest. The police are going to come to the house with it. I'm so sorry. I thought you should hear it from me first."); }
      else if (k === "general") text("Your cook", "Sir, I don't want to cause trouble, but some of the officers were talking in the kitchen last night and they went quiet when I walked in. They're angry they haven't been paid. Please be careful.");
      else if (k === "guard") text("Your cook", "Sir, one of your guards asked me what time you're usually alone. I didn't tell him anything, but it scared me. I think you should know.");
      else text("Your secretary", "Sir, I found out someone in your cabinet just bought a gun. I don't want to put the name in a text. Please be careful today.");
    } else if (k === "court") wire("Judges in " + name(i) + " have issued a warrant for the leader's arrest.");
  }

  // ================================================================ every day somebody counts
  function morning() {
    const b = book(), d = day(); if (!b || !TK()) return; const N = Q() ? Q().N : 1; if (b.last == null || b.last > d) b.last = d;
    for (let i = 0; i < N; i++) {
      const r = row(i); if (r.rest != null && d < r.rest && !r.order) continue; if (i && Q().row(i).over != null) { r.k = null; continue; }
      let k = reason(i); if (k === "guard" && !i && yours(0) && CBZ.removal && CBZ.removal.on()) k = null;      // (his agents let Congress do it)
      if (!k) { r.k = null; continue; }
      if (yours(i)) { if (r.k !== k) { r.k = k; r.due = d + (k === "court" ? 1 : 4); tell(i, k); save(); } continue; }
      // somebody else's: one in the whole world at a time, and not every week
      if (X || !i && !(CBZ.presidency && CBZ.presidency.current().kind === "npc")) continue; if (k !== "court" && (d - b.last < 14 || H(i, d, 0x9c1) > 0.12)) continue; if (F() && F().rising && F().rising.now || F() && F().taken && F().taken.now) continue; r.k = k; r.due = d; b.last = d; save();
    }
  }

  // ================================================================ THE ROOM
  let X = null, acc = 0, slow = 0;
  const mint = function (i, k, q, n) {
    let p = null; if (k === "court") { p = CBZ.citySpawnCop ? safe(function () { return CBZ.citySpawnCop(q.x, q.z, false); }) : null; if (p && p.pos) { p.pos.x = q.x; p.pos.z = q.z; } } else if (F() && F().soldier) p = F().soldier(i, { x: q.x, z: q.z, face: 0 }); if (p) p._insider = 1; return p;
  };
  // two or three who belong to that house; the officers of the court come up the road
  function hands_(i, k, h) {
    let L = []; if (k !== "court") { L = i && F().rulerDead ? F().rulerDead.guards(i).filter(fit) : TK().guards(0, h).filter(fit); L.sort(function (a, b) { return near(a.pos, me() || h) - near(b.pos, me() || h); }); L = L.slice(0, 3); }
    if (!L.length && h.door) { const w = h.door, C_ = []; for (const s of [0, 1, -1, 2, -2]) for (const r of [30, 44, 60]) C_.push({ x: w.out.x - w.nx * r - w.nz * s * 12, z: w.out.z - w.nz * r + w.nx * s * 12 }); const q = C_.find(function (q) { return unseen(q) && (!me() || near(q, me()) > 24); }); if (q) for (let n = 0; n < 2; n++) { const p = mint(i, k, { x: q.x + n * 1.3, z: q.z }, n); if (p) L.push(p); } }
    return L;
  }
  function begin(i, k, o) {
    const h = TK() && TK().house(i); if (!h || X) return false; const mine = yours(i), him = mine ? null : TK().ruler(i); if (!mine && (!him || him.dead || him._scene || him.restraint)) return false; let L;
    if (k === "minister") { const b = CBZ.presidentStaff && CBZ.presidentStaff.bodyOf ? CBZ.presidentStaff.bodyOf(facts(0).role) : null; if (!b || !b.pos || near(b.pos, me()) > 12) return false; L = [b]; } else L = hands_(i, k, h);
    if (!L.length) return false; X = { i: i, k: k, h: h, mine: mine, him: him, L: L, ph: "come", t: 0, kill: o && o.kill != null ? o.kill : kills(i, k), T: [] };
    for (const p of L) { if (p._post && CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(p, "insider"); }); E().hold(p); p._insider = 1; p.rage = null; } if (him) him._scene = "insiders"; return true;
  }
  const at = function () { return X.mine ? me() : X.him.pos; };
  const lead = function () { return X.L.find(fit) || null; };
  const WORD = { court: ["I have a warrant for your arrest. Put your hands where I can see them.", "Please don't make this harder than it has to be."], general: ["Get up. The army's with us. It's over.", "Don't bother calling for help. We sent your guards home."], guard: ["Get up. We've been guarding you for weeks without getting paid. We're done.", "Don't reach for that drawer. I know there's a gun in it."], minister: ["You've ruined this country, and nobody else had the guts to stop you."] };
  const shot = function (p, q) { const m = { x: p.pos.x + (q.x - p.pos.x) * 0.2, y: (p.pos.y || 0) + 1.4, z: p.pos.z + (q.z - p.pos.z) * 0.2 }; if (CBZ.muzzleFlash) safe(function () { CBZ.muzzleFlash(m, {}); }); if (CBZ.sfxAt) safe(function () { CBZ.sfxAt("report", p.pos.x, p.pos.z); }); };
  const fightYou = function () { for (const p of X.L) if (fit(p)) { E().free(p); p.controlled = false; p.rage = you(); p.state = "fight"; p.pause = 0; p.alarmed = 12; } };
  // who sits there afterwards: the officers their captain, the court whoever is next
  function gone_(how, quiet) {
    const i = X.i, k = X.k, f = F(), P = CBZ.presidency, mine = X.mine, was = mine ? "The leader" : X.him.name, r = row(i); r.order = null; r.k = null; r.rest = day() + 24; const why = r.why;
    const t = { held: { court: was + " of " + name(i) + " has been arrested on a court's order.", general: "The army has arrested the leader of " + name(i) + ".", guard: "The leader of " + name(i) + " has been locked up by their own guards." }, dead: { court: was + " of " + name(i) + " was shot resisting arrest.", general: was + " of " + name(i) + " was shot and killed by an army officer.", guard: was + " of " + name(i) + " was shot and killed by a guard.", minister: was + " was shot and killed by a member of the cabinet." }, fled: { court: was + " of " + name(i) + " is on the run from an arrest warrant." } }[how]; const line = t && t[k] || was + " of " + name(i) + " has been forced from power."; if (!quiet && (how !== "held" || !i || k === "court")) wire(line);      // (the army says itself that it is there: frontier/rising.js)
    if (!i) { if (P && P.oust) safe(function () { P.oust({ how: k === "general" || k === "guard" ? "coup" : "removed", why: why || line, line: line }); }); }
    else if (k === "court") { if (mine) { if (f.chair && f.chair.lose) safe(function () { f.chair.lose(i, "court"); }); } else { TK().open(i, how, "court"); if (f.rulerDead && f.rulerDead.next) safe(function () { f.rulerDead.next(i); }); } }
    else { if (!mine) TK().open(i, how, "army"); if (f.rising && f.rising.seize) safe(function () { f.rising.seize(i, "army", {}); }); }
    save();
  }
  function ends(ok) { if (!X) return; for (const p of X.L) { p._insider = 0; if (gone(p) || p.rage) continue; E().free(p); if (!X.job && !ok && CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "insiders" }); }); } if (X.him) X.him._scene = null; const r = row(X.i); if (r.rest == null || r.rest <= day()) r.rest = day() + (ok ? 24 : 16); r.k = null; X = null; save(); }
  // people at the gate who see it
  function crowd() { const h = X.h, w = h.door; if (!w || X.seen) return; X.seen = []; for (const p of (CBZ.cityPeds || []).filter(function (p) { return p !== X.him && X.L.indexOf(p) < 0 && E().fit(p) && !p._post && near(p.pos, h) < 90 && !p.recruited; }).slice(0, CBZ.isMobileDevice ? 3 : 6)) { const k = X.seen.length; E().hold(p); E().go(p, w.out.x - w.nx * (13 + k % 2) - w.nz * (k - 2.5) * 1.5, w.out.z - w.nz * (13 + k % 2) + w.nx * (k - 2.5) * 1.5); X.seen.push(p); } }
  function step(dt) {
    X.t += dt; const p = lead(), q = at(), d = p && q ? near(p.pos, q) : 1e9;
    if (X.mine && (CBZ.player.dead || !q)) { if (X.ph !== "out") gone_("dead"); ends(true); return; }
    if (!X.mine && X.ph !== "out" && X.ph !== "after" && gone(X.him)) { gone_("dead"); X.ph = "after"; X.t = 0; return; }
    if (!p && X.ph !== "after") { if (X.mine || X.ph !== "out") { wire("An attempt to overthrow the leader of " + name(X.i) + " has failed. " + X.L.length + " of " + (X.k === "court" ? "the officers" : "the guards") + " are dead."); } ends(false); return; }
    if (X.ph === "come") {
      if (X.mine && near(q, X.h) > 70) { X.away = (X.away || 0) + dt; if (X.away > 8) { ends(false); row(X.i).k = X.k; row(X.i).rest = day(); return; } }
      X.L.forEach(function (m, k) { if (!fit(m) || m.rage) return; if (near(m.pos, q) < 2.6 + k * 0.7 && !wall(m.pos, q)) { E().stand(m); face(m, q); return; } const T = X.T[k] || (X.T[k] = TK().trip(m, X.h, function () { return at(); }, 1.8)); if (T.tick(dt) === null) X.T[k] = null; });
      const first = X.L.findIndex(function (m) { return fit(m) && near(m.pos, q) < 3.2 && !wall(m.pos, q); }); if (first > 0) { const m = X.L.splice(first, 1)[0], T = X.T.splice(first, 1)[0]; X.L.unshift(m); X.T.unshift(T); return; }        // (who stands before him first is the one who says it)
      if (d < 3.2 && !wall(p.pos, q) || X.t > 80 && d < 12) { X.ph = "say"; X.t = 0; X.n = 0; if (X.him) { E().hold(X.him); E().stand(X.him); face(X.him, p.pos); } } else if (X.t > 110) ends(false); return;
    }
    if (X.ph === "say") {
      face(p, q); if (!X.n) { X.n = 1; if (CBZ.syncActorWeapon && !X.kill) p.poseAimBack = true; say(p, X.k === "court" && X.mine ? (CBZ.player.gender === "f" ? "Ma'am. " : "Sir. ") + WORD.court[0] : WORD[X.k][0], 3.6); }
      if (X.kill) { if (X.t > 1.6) p.poseAimBack = true; if (X.t > 2.4) { X.ph = "fire"; X.t = 0; X.n = 0; } if (X.mine && armed() && X.t > 1) fightYou(), X.ph = "fight", X.t = 0; return; }
      if (X.mine) {
        if (X.n === 1 && X.t > 1.2) { X.n = 2; const S = X; S.ask = { name: S.k === "court" ? "Arrest" : "Give up", set: [{ id: "in-yes", label: "Accept", fn: function () { S.ans = 1; CBZ.interactions.then(null); } }, { id: "in-no", label: "Reject", fn: function () { S.ans = 2; CBZ.interactions.then(null); } }] }; CBZ.interactions.then(p, S.ask.set, { name: S.ask.name, reach: 8, secs: 14, armed: true }); }
        if (X.t > 7 && X.n === 2) { X.n = 3; say(X.L.filter(fit)[1] || p, WORD[X.k][1], 3); }
        if (X.ans === 1) { const P = CBZ.player, m = CBZ.moves; if ((P._propSeat || m && m.busy && m.busy(P)) && (X.up = (X.up || 0) + dt) < 4) { if (P._propSeat && !X.rise && CBZ.propStand) { X.rise = 1; safe(function () { CBZ.propStand(P); }); } return; }        // (out of the chair first: nobody is cuffed sitting down)
          // (and the cuffs want an arm's reach: round the desk to him, or the taking lapsed and he was left standing there)
          if (d > 9) { fightYou(); X.ph = "fight"; X.t = 0; return; } X.go = (X.go || 0) + dt; if (d > 1.15 && X.go < 16) { p.poseAimBack = false; if (!X.near) X.near = TK().trip(p, X.h, function () { return at(); }, 1.8); if (X.near.tick(dt) === null) X.near = null; return; }
          E().stand(p); face(p, q); yield_(p, d > 1.6); return; }
         if (X.ans === 2 || X.t > 15 || armed() && X.t > 3 && X.n > 1 || d > 9) { say(p, X.k === "court" ? "He's got a gun! Get down!" : "Fine. Have it your way.", 2); fightYou(); X.ph = "fight"; X.t = 0; }
        return;
      }
      if (X.t > 2.6 && X.n === 1) { X.n = 2; say(X.him, H(X.i, day(), 0x9c4) < 0.5 ? "Do you know who I am? You can't do this!" : "Okay. Okay. Can I at least get my coat?", 2.6); if (X.him.char) X.him.char.handsUp = true; } if (X.t > 5) { gone_("held"); take(p); } return;
    }
    if (X.ph === "fire") {
      if ((X.shots = (X.shots || 0) - dt) <= 0) { X.shots = 0.65; shot(p, q); if (X.mine) { if (CBZ.cityHurtPlayer) safe(function () { CBZ.cityHurtPlayer(26, p.pos.x, p.pos.z, "shot by " + p.name, false, p, false); }); } else if (X.t > 0.5 && CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(X.him, { fromX: p.pos.x, fromZ: p.pos.z, force: 5, attacker: p, byPlayer: false }, "gunshot"); }); }
      if (X.mine && X.t > 0.6) { fightYou(); X.ph = "fight"; X.t = 0; } else if (!X.mine && X.him.dead) { gone_("dead"); X.ph = "after"; X.t = 0; } return;
    }
    if (X.ph === "fight") { if (near(q, X.h) > 130) { gone_("fled"); ends(true); } else if (X.t > 150) ends(false); return; }
    if (X.ph === "out") { crowd(); if (!X.him || gone(X.him) || X.him.inCar || near(X.him.pos, X.h) > 120 || X.t > 120) { if (X.seen) for (const c of X.seen) if (!gone(c)) E().free(c); ends(true); } return; }
    if (X.ph === "after" && X.t > 6) { say(p, X.k === "court" ? "Call the judge. Tell him we've got him." : "Tell everyone outside it's over.", 3); ends(true); }
  }
  // he lets them: hands, cuffs, down the steps
  function yield_(p, far) {
    const k = X.k; gone_("held"); crowd(); for (const m of X.L) m.poseAimBack = false; const h = CBZ.cityArrestTake && !far ? safe(function () { return CBZ.cityArrestTake(p, { scripted: true, surrender: true }); }, false) : false; if (!h && CBZ.cityBust) safe(function () { CBZ.cityBust({ cop: p, peaceful: true }); });
    if (F() && F().speak) say(X.L.filter(fit)[1], k === "court" ? "Watch your step." : "Take him out the front. Let everybody see it.", 3); X.job = 1; const seen = X.seen; ends(true); if (seen) setTimeout(function () { for (const c of seen) if (!gone(c)) E().free(c); }, 45000);
  }
  function take(p) {
    const m = X.him, L = X.L.filter(fit).slice(0, 2), w = X.h.door, f = F(); X.ph = "out"; X.t = 0; E().free(m); let car = null; if (X.i && f && f.roadmen && f.roadmen.make && w) { const S = f.seats[X.i], c = Math.round(Math.cos(S.ry)), n = Math.round(Math.sin(S.ry)), q = { x: S.x + 9 * c + 33.2 * n, z: S.z - 9 * n + 33.2 * c }; if (unseen(q)) car = f.roadmen.make(q.x, q.z, S.ry + Math.PI / 2, "Bison Rampart", X.k === "court" ? 0x20262e : 0x4a5238); }
    for (const q of L) q.poseAimBack = false; X.job = CBZ.custody && CBZ.custody.take ? safe(function () { return CBZ.custody.take(m, { by: X.k === "court" ? "police" : "army", verb: "arrest", subdued: true, officers: L, unit: car ? { car: car, driver: null } : undefined }); }) : null; if (!X.job && w) { E().hold(m); E().go(m, w.out.x - w.nx * 30, w.out.z - w.nz * 30); }
  }

  // ---------------------------------------------------------------- it is today
  function due(i) {
    const r = row(i), d = day(), mine = yours(i); if (!r.k || d < r.due) return; if (reason(i) !== r.k) { r.k = null; if (mine) text("Your cook", "Sir, whatever you did, it worked. Everybody's in a better mood and nobody's whispering in my kitchen anymore."); save(); return; }
    const h = TK().house(i), p = me(); if (!p) return; const close = h && near(p, h) < (mine ? Math.max(h.w, h.d) + 4 : 130) && (!mine || !CBZ.player.driving);
    if (close) { if (begin(i, r.k)) { r.due = d; return; } if (mine && d < r.due + 3) return; }
    if (mine) {
      // he does not come home. They wait two days, then they have the house, and the paper is out for him
      if (d < r.due + (r.k === "minister" ? 1e9 : 3)) return; X = { i: i, k: r.k, h: h, mine: true, him: null, L: [] }; const court = r.k === "court", why = r.order && r.order.why; gone_("held"); wire("Soldiers have taken over the leader's house in " + name(i) + ". The leader wasn't home at the time."); if (court && CBZ.presidency && CBZ.presidency.charge) safe(function () { CBZ.presidency.charge(why || "Crimes in office"); }); X = null; return;
    }
    if (h && near(p, h) < 260 && !unseen({ x: h.x, y: 1, z: h.z })) return; const m = TK().ruler(i), dead = kills(i, r.k); X = { i: i, k: r.k, h: h, mine: false, him: m || { name: F() && F().mayors && F().mayors[i] ? F().mayors[i][0] : "The ruler" }, L: [] };
    if (dead && i && F().rulerDead && F().rulerDead.fall) { safe(function () { F().rulerDead.fall(i, "at the desk by " + (r.k === "general" ? "an officer" : "a guard"), m); }); } gone_(dead ? "dead" : "held", dead && i); X = null;
  }
  CBZ.onUpdate(48.38, function (dt) {
    if (g.mode !== "city" || g.state && g.state !== "playing" || !TK() || !E() || !me()) return; if (CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest()) return;
    if ((acc += dt || 0) >= 0.12) { const d = Math.min(acc, 0.3); acc = 0; if (X) safe(function () { step(d); }); } if ((slow += dt || 0) < 1) return; slow = 0; if (X || !book()) return; const b = book(); for (const k in b.c) { if (X) break; safe(function () { due(+k); }); }
  });
  if (CBZ.onNewDay) CBZ.onNewDay(function () { safe(morning); });
  CBZ.insiders = { busy: function () { return !!X; }, words: function () { return X && X.mine && X.ph === "say" && X.ask && !X.ans ? X.ask : null; },        // (at his desk too, where the desk's own words would stand before it)
     order: order, off: off, facts: facts, reason: reason, begin: begin, morning: morning, due: due, row: row, state: function () { return X ? { i: X.i, k: X.k, ph: X.ph, t: +X.t.toFixed(1), mine: X.mine, kill: X.kill, men: X.L.map(function (p) { return { n: p.name, x: +p.pos.x.toFixed(1), z: +p.pos.z.toFixed(1), y: +(p.pos.y || 0).toFixed(1), dead: !!p.dead, rage: !!p.rage }; }) } : null; } };
})();

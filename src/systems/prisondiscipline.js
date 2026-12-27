/* ============================================================
   systems/prisondiscipline.js: WHAT IT COSTS HIM TO BE CAUGHT.

   THE WRITE-UP. Every time he is cuffed the officer writes down what happened,
     and what he writes is what was seen: who had eyes on it, who swung first,
     what was in his pockets, whether he fought the cuffs (S.witness, taken as
     the cuffs go on; systems/capture.js). A first small one is a line in his
     file and the time behind his own door. Anything worse, or a second one, is
     a hearing.
   THE HEARING. An officer comes to the door for him. He may refuse; then they
     hear it without him. Otherwise: chains, the room off the segregation hall,
     a stool, Captain Doyle, a tape running. The report is read out, he answers
     it, and the captain decides on what he actually has. A man who was jumped
     and says so walks. A man nobody saw says so and walks, once. A lie the
     officer was standing next to costs more than the truth.
   SEGREGATION, in hours of the prison's own clock. A steel door, a bunk, the
     pipe, and what comes to the door: the tray through the slot at meals, by
     the officer whose range it is; one hour a day in a cage outside; the man in
     the next cell, whom he can hear. Lie down and the time goes.
     WHAT CAN BE DONE WITH IT: the neighbor knows this prison and talks to a man
     who shares his bread. The range officer wears the cell keys at the height
     of the slot, and he looks down when he sets a tray. He counts them later.
   OUT OF IT with those keys he is a man out of segregation: the first officer
     who sees him knows it, and there is no second hearing.

   The record is CBZ.prisonStory.rec; systems/prisonboard.js decides on it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, S = CBZ && CBZ.prisonStory;
  if (!S) return;
  const g = CBZ.game, player = CBZ.player, PI = Math.PI;
  const intake = function () { return CBZ.prisonIntake; };
  const inv = function () { return g.inventory || {}; };

  /* ==========================================================
     1. THE REPORT
     ========================================================== */
  // who threw first, read when the offense is written and not when he is cuffed
  let seen = { stamp: -1, starter: null, foe: null }, jumped = -1e9, pollT = 0;
  function starterNow() { const s = CBZ.prisonFightStarter && CBZ.prisonFightStarter(); return s === "player" ? "me" : s ? "him" : null; }
  CBZ.onUpdate(30.62, function (dt) {
    if ((pollT -= dt) > 0) return; pollT = 0.2;
    if (g.mode !== "escape" || g.state !== "playing") return;
    const o = CBZ.prisonOffenseNow && CBZ.prisonOffenseNow(), who = starterNow();
    if (who === "him") jumped = g.elapsed || 0;
    if (o && o.stamp !== seen.stamp) seen = { stamp: o.stamp, starter: who, foe: CBZ.prisonFightFoe && CBZ.prisonFightFoe() || null };
    looseTick();
  });
  S.witness = function (off, escaped, gd) {
    if (!S.plain() || !S.rec) return null;
    const same = off && seen.stamp === off.stamp, foe = same ? seen.foe : CBZ.prisonFightFoe && CBZ.prisonFightFoe() || null;
    const kind = escaped ? "escape" : off ? off.kind : "minor";
    return {
      kind: kind, t: S.hours(), saw: off && off.seenBy ? S.nameOf(off.seenBy) : "", by: S.nameOf(gd), starter: same ? seen.starter : starterNow(),
      foe: S.nameOf(foe).replace(/^the /i, ""), down: !!(foe && (foe.dead || foe.ko > 0)), dead: !!(foe && foe.dead), resisted: !!(off && off.resisted),
      zone: CBZ.restrictedZoneAt && CBZ.restrictedZoneAt(player.pos) || "", found: CBZ.escapePlan && CBZ.escapePlan.contraband ? CBZ.escapePlan.contraband() : [],
      jumped: (g.elapsed || 0) - jumped < 600,
    };
  };
  const BLADES = /shiv|razor|hatchet|blade|gun|rifle|baton/i, KEYS = /key/i;
  function thing(k) { return k === "Shiv" ? "a shank" : /^(a|an|the) /i.test(k) ? k.toLowerCase() : (/^[aeiou]/i.test(k) ? "an " : "a ") + k.toLowerCase(); }
  // the one thing in his pockets that matters most
  function worst(list) { return list.find(function (k) { return BLADES.test(k); }) || list.find(function (k) { return KEYS.test(k); }) || list[0] || ""; }
  function charge(W) {
    if (W.dead && W.kind !== "restricted") return "A man is dead";
    if (W.kind === "escape") return "Escape";
    if (W.kind === "assault") return "Assault on staff";
    if (W.kind === "fight") return "Fighting";
    if (W.found.length) return "Contraband";
    return W.kind === "restricted" ? W.zone ? "In " + W.zone : "Out of place" : "Disorderly";
  }
  const upheld = function (w) { return w.verdict === "seg" || w.verdict === "restricted"; };

  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const num = function (n) { return n <= 20 ? words[n] : n === 24 ? "twenty-four" : "twenty-" + words[n - 20]; };
  S.num = num;

  // capture.js, once he is behind his own door (or, at the top of the ladder, caught going over)
  S.filed = function (W, gd) {
    if (!W || !S.rec || !S.plain() || S.busy()) return;
    const rec = S.rec, before = rec.writeups.filter(upheld).length;
    const w = { t: W.t, line: charge(W), kind: W.kind, verdict: "pending", hours: 0, plea: "", W: W };
    rec.writeups.push(w);
    if (loose) {                                                          // he was in segregation this morning
      const left = Math.max(0, Math.ceil(loose.until - S.hours())); loose = null;
      w.verdict = "seg"; w.hours = Math.min(24, left + 6);
      S.play("seg", straightBack(w, gd), { skip: null });
      return;
    }
    const grave = W.dead || W.kind === "escape" || W.kind === "assault" || W.found.some(function (k) { return BLADES.test(k) || KEYS.test(k); }) || W.kind === "fight" && (W.down || W.starter === "me") || before > 0 || rec.warned > 0;
    if (!grave) {
      w.verdict = "warned"; rec.warned = (rec.warned || 0) + 1;
      if (gd && !gd.dead && CBZ.prisonSay) CBZ.prisonSay(gd, "That goes in your file. The next one, you see the captain.", { force: true, secs: 3.6 });
      return;
    }
    S.play("hearing", hearing(w, gd), { custody: false, skip: function () { if (w.verdict === "pending") settle(w, "silent"); if (w.verdict === "seg") S.play("seg", serve(w.hours, false), { skip: null }); else home(w); } });
  };

  /* ==========================================================
     2. THE DECISION. Nothing is rolled: what he is charged with, what
        anybody saw of it, what he says, what is already in the file, and the
        captain's own temper (the same all run).
     ========================================================== */
  const BASE = { minor: 1.6, restricted: 3, fight: 3, assault: 7, escape: 10 };
  function decide(W, plea, rec) {
    const prior = rec.writeups.filter(upheld), gravest = W.dead ? 14 : (BASE[W.kind] || 2);
    let pts = gravest + (W.down && !W.dead ? 1.5 : 0), why = "";
    const item = worst(W.found);
    if (item) pts += BLADES.test(item) ? 3 : KEYS.test(item) ? 3 : 1.2;
    const eyes = !!(W.saw || W.kind === "assault" || W.kind === "escape" || W.found.length);
    const liar = !!rec.liar;
    let proof = eyes ? 1 : 0.55, lied = false;
    if (plea === "own") { proof = 0.62; why = "You said so yourself. That counts for something."; }
    else if (plea === "him") {
      if (W.starter === "him" && W.saw) { proof = W.dead ? 0.5 : W.down ? 0.25 : 0; why = proof ? "He came at you. You didn't stop when he did." : "He came at you and you covered up."; }
      else if (W.starter === "me" && W.saw) { lied = true; proof = 1.3; }
      else if (liar) { proof = 0.8; why = "I've heard you tell it before."; }
      else { proof = 0.4; why = "Nobody can tell me different."; }
    } else if (plea === "deny") {
      if (eyes) { lied = true; proof = 1.3; }
      else if (liar) { proof = 0.8; why = "You told me that last time."; }
      else { proof = 0; why = "I can't hang a man on that."; }
    } else if (plea === "scared") {
      if (W.jumped) { proof = 0.55; why = "I read the report on who's been at you."; }
      else { lied = true; proof = 1.2; }
    } else if (plea === "lost") {
      if (prior.some(function (w) { return w.kind === "restricted"; }) || W.found.length) { lied = true; proof = 1.2; }
      else { proof = 0.5; why = "Big place. Learn it."; }
    } else if (plea === "absent") proof = Math.max(1, proof) * 1.25;
    pts = pts * proof;
    if (proof > 0) {
      if (W.resisted) pts += 1.5;
      for (const w of prior) pts += w.kind === W.kind ? 1.4 : 0.6;
      pts *= rec.temper || 1;
    }
    if (lied) why = "And don't lie to me. He was standing right there.";
    const hours = pts < 1.3 ? 0 : pts < 3.2 ? -1 : Math.max(4, Math.min(24, Math.round(pts * 1.9)));
    return { verdict: hours === 0 ? "dismissed" : hours < 0 ? "restricted" : "seg", hours: Math.max(0, hours), why: why, lied: lied };
  }
  S.decide = decide;
  function settle(w, plea) {
    const d = decide(w.W, plea, S.rec);
    w.plea = plea; w.verdict = d.verdict; w.hours = d.hours; if (d.lied) S.rec.liar = true;
    return d;
  }
  // what he can say to it, given what it is
  function pleas(W) {
    if (W.dead) return [["own", '"I did it."'], ["him", '"It was him or me."'], ["silent", '"Nothing to say."']];
    if (W.kind === "fight") return [["own", '"I swung on him."'], ["him", '"He came at me."'], ["deny", '"Ask who saw it."']];
    if (W.kind === "assault") return [["own", '"I lost my head."'], ["deny", '"I never touched him."'], ["silent", '"Nothing to say."']];
    if (W.kind === "escape") return [["own", '"You\'d have tried it too."'], ["silent", '"Nothing to say."']];
    if (W.found.length) return [["own", '"It\'s mine."'], ["scared", '"I carry it because they keep coming for me."'], ["deny", '"Somebody put it on me."']];
    if (W.kind === "restricted") return [["own", '"I knew where I was."'], ["lost", '"I got turned around."'], ["silent", '"Nothing to say."']];
    return [["own", '"That was me."'], ["deny", '"Ask who saw it."']];
  }
  // what the officer has to say about it: only what he saw
  function testimony(W) {
    const out = [], he = W.foe || "the other man";
    if (W.kind === "fight") out.push(!W.saw ? "" : W.starter === "me" ? "He threw the first one. I was looking right at them." : W.starter === "him" ? "It was " + he + " who started it. I saw him come." : "They were already swinging when I turned around.");
    else if (W.kind === "assault") out.push("He put his hands on me.");
    else if (W.kind === "escape") out.push("I took him at the wire. He wasn't lost.");
    else if (W.kind === "restricted") out.push(W.saw ? W.zone ? "He was in " + W.zone + ". He's got no business there." : "He was where he's got no business being." : "");
    else out.push(W.saw ? "I told him twice." : "");
    if (W.down && W.kind === "fight") out.push(W.dead ? "He didn't get up." : "They carried " + he + " to the infirmary.");
    if (W.found.length) out.push("He had " + thing(worst(W.found)) + " on him.");
    if (W.resisted) out.push("And he fought me on the cuffs.");
    return out.filter(Boolean);
  }

  /* ==========================================================
     3. THE HEARING
     ========================================================== */
  const CAPTAIN = { name: "Captain Doyle", wear: false, look: { legs: 0x1b2230, torso: 0xe6e8e4, collar: 0xe6e8e4, arms: 0xe6e8e4, skin: 0xc68d68, hair: 0x9b9b95, shoes: 0x111419 } };
  // the officer who does the walking: the one who took him if he can be had
  function hand(gd) {
    const m = S.mouth(1.4, 0), p = gd && gd.group && gd.group.position, near = p && m && Math.hypot(p.x - m.x, p.z - m.z) < 24 && !(CBZ.wallBetween && CBZ.wallBetween(p.x, p.z, m.x, m.z, 0.9));
    return near && S.adopt(gd) || m && S.adopt(S.officer(m.x, m.z, 24, true)) || S.cast("o:hall", { name: "Officer Pike" });
  }
  function* toDoor(o, first) {
    const m = S.mouth(0.75, 0), far = S.mouth(1.4, 9); if (!m) return;
    if (!o.src) o.place(far.x, far.z, 0, far.y); o.y = m.y;
    o.go([[S.mouth(1.4, 0).x, S.mouth(1.4, 0).z], [m.x, m.z]], first ? 1.5 : 1.3, m.yaw); yield [o.at, 16];
    o.look = player; S.sfx("metal_hit", m, { ref: 5, volume: 0.4 });
  }
  // the irons: he gives his hands up at the bars, or at the slot
  function* ironed(o, x, y, z, fx, fz, wx, wz) {
    const me = S.me; me.take().go([[wx, wz]], 1.2, Math.atan2(fx, fz)); yield [me.at, 8];
    me.ch._custAt = { x: x, y: y, z: z, fx: fx, fz: fz }; me.ch._custOut = 0; me.pose = "custSlot";
    yield [function (dt) { me.ch._custOut = Math.min(1, me.ch._custOut + dt * 2.2); return me.ch._custOut >= 1; }, 1];
    if (o) { o.ch._custAt = { x: x + fx * 0.14, y: y, z: z + fz * 0.14, fx: -fx, fz: -fz }; o.pose = "custCounter"; }
    yield 0.6; S.sfx("reload", { x: x, z: z }, { ref: 5, volume: 0.9 }); yield 0.35;
    if (o) o.pose = null; S.chain(true);
  }
  function* hearing(w, gd) {
    const W = w.W, me = S.me, I = intake(), R = I && I.R, rec = S.rec;
    if (!R || !S.mouth(1)) { settle(w, "absent"); return; }
    if (!rec.temper) rec.temper = [0.86, 1, 1.14][Math.floor(Math.random() * 3)];
    // ---- behind his own door while they get the room ready
    if (CBZ.prisonHoleHold) CBZ.prisonHoleHold(90);
    yield 7;
    let o = hand(gd); yield* toDoor(o, true);
    o.say("Captain wants to hear about it. Give me your hands.", 3.4);
    const m = S.mouth(0), door = { x: m.x, y: m.y + 1.12, z: m.z };
    const a = S.ask([{ verb: "Give him your hands", at: door, near: 4 }, { verb: '"I\'m not going."', at: door, near: 9 }]);
    yield [a, 16]; S.unask();
    if (a.pick !== 0) {
      o.say("Then they hear it without you."); yield 1.6; o.look = null; const away = S.mouth(1.4, 10); o.go([[S.mouth(1.4, 0).x, S.mouth(1.4, 0).z], [away.x, away.z]], 1.5); yield 11;
      const d = settle(w, "absent"); yield* toDoor(o);
      o.say(d.verdict === "seg" ? "They heard it. " + cap(num(w.hours)) + " hours in segregation. Up." : d.verdict === "dismissed" ? "Captain threw it out. Your door's open." : "It's in the file. You keep to your cell.", 3.6);
      yield 1.8;
      if (d.verdict === "seg") { S.setCustody(true); S.fade(1, 0.5); yield S.black; S.drop(o); if (CBZ.prisonHoleOver) CBZ.prisonHoleOver(0); yield* serve(w.hours, false); } else home(w);
      return;
    }
    // ---- in chains, across the prison
    S.setCustody(true); const back = S.mouth(-0.62); yield* ironed(o, m.x, m.y + 1.02, m.z, -Math.sin(back.yaw), -Math.cos(back.yaw), back.x, back.z);
    if (CBZ.prisonHoleOver) CBZ.prisonHoleOver(0);
    yield 0.5; S.fade(1, 0.5); yield S.black;
    const H = R.hearing, T = R.desk, seatAt = R.chairs[1], stool = R.stool;
    S.prop(I.doors.hearing); me.take(); S.put(H.dx, H.z1 + 2.2, PI, 0); me.y = 0;
    o.y = 0; o.place(H.dx + 0.7, H.z1 + 3.8, PI, 0);
    const cp = S.cast("o:captain", CAPTAIN); cp.sit({ x: seatAt.x, y: 0, z: seatAt.z, face: 0, kind: "chair", cushion: seatAt.cushion, floorBelow: 0 }, true);
    cp.ch.sitPose = "custTable"; cp.ch._custAt = { x: T.x, y: T.top, z: T.z - T.d / 2 + 0.06, fx: 0, fz: 1 }; cp.ch._custLook = false;
    folder(true);
    yield 0.2; S.fade(0, 0.7);
    o.say("In. Sit on the stool.");
    const sit = S.ask({ verb: "Sit down", at: { x: stool.x, y: 0.6, z: stool.z }, near: 1.9 });
    let t = 0; me.free();
    yield function (dt) { t += dt; S.shadow(o, 1.5, 0.6); if (t > 9 && !sit() && t - dt <= 9) o.say("The stool."); return sit() || t > 18; };
    S.unask(); me.take().go([[stool.x - 0.8, stool.z + 0.1], [stool.x - 0.55, stool.z - 0.6]], 1.0); yield [me.at, 7];
    me.sit({ x: stool.x, y: 0, z: stool.z, face: PI, kind: "stool", cushion: stool.cushion, floorBelow: 0, entry: { x: stool.x, z: stool.z - 0.55 }, exit: { x: stool.x, z: stool.z - 0.55 } });
    me.ch.sitPose = "custLap"; me.ch._custHead = 0;
    yield [function () { return !me.busy(); }, 5]; S.eye(true);
    S.prop(I.doors.hearing, false); o.go([[H.x1 - 1.2, H.z1 - 1.6], [H.x1 - 1.1, T.z + 1.1]], 1.3, -PI * 0.6);
    // ---- the report
    cp.look = player; cp.ch._custLook = true; S.sfx("click", T, { ref: 4 });
    cp.say("This is on tape. " + S.weekday(W.t) + ", " + S.clock(W.t) + ". " + w.line + ".", 4); yield 3.6;
    yield [o.at, 4];
    const mine = o.src && (!W.saw || W.saw === S.nameOf(o.src)), says = testimony(W), who = mine ? o : cp;
    if (!says.length) { cp.say("Nobody on my staff saw it.", 2.8); yield 2.6; }
    else if (!mine) { cp.ch._custLook = false; cp.say((W.saw || W.by || "The officer") + " wrote it up.", 2.2); yield 2.0; }
    else o.look = cp;
    for (const line of says) { who.say(mine ? line : line.replace(/^(He put his hands on) me\./, "$1 him.").replace(/fought me/, "fought him").replace(/^I took him/, "Taken").replace(/^I told/, "Told"), 3); yield 2.7; }
    // ---- and what he says to it
    cp.ch._custLook = true; o.look = player; cp.say("Well?", 2);
    const P = pleas(W), at = { x: stool.x, y: 1.28, z: stool.z - 0.75 };
    const q = S.ask(P.map(function (p) { return { verb: p[1], at: at }; }));
    yield [q, 22]; S.unask();
    const plea = q.pick < 0 ? "silent" : P[q.pick][0], d = settle(w, plea);
    if (d.lied) { o.look = cp; if (mine) { o.say("That's not what happened."); yield 1.6; } }
    cp.ch._custLook = false; cp.ch.sitPose = "custWrite";                     // he writes before he says it
    let scr = 0; yield [function (dt) { if ((scr -= dt) <= 0) { scr = 0.3; S.sfx("cloth", T, { ref: 3, volume: 0.25, gap: 0.1 }); } return false; }, 2.6];
    cp.ch.sitPose = "custTable"; cp.ch._custLook = true;
    const V = d.verdict === "dismissed" ? "Thrown out." : d.verdict === "restricted" ? "Guilty. You stay behind your door tonight, and it goes in the file." : "Guilty. " + cap(num(w.hours)) + " hours in segregation.";
    if (d.why) { cp.say(d.why, 2.8); yield 2.5; } cp.say(V, 3.4); S.sfx("metal_hit", T, { ref: 3, volume: 0.35 }); yield 2.2;
    // ---- up, and out by the door he came in at
    o.go([[stool.x + 1.2, stool.z + 0.5]], 1.4, PI); o.say("Up.");
    const up = S.ask({ verb: "Stand up", at: { x: stool.x, y: 1.1, z: stool.z - 0.6 } }); yield [up, 6]; S.unask();
    S.eye(false); S.aim(Math.atan2(H.dx - stool.x, H.z1 - stool.z) + PI, 0.24); me.rise(); me.pose = "custChained"; yield [function () { return !me.busy(); }, 4];
    S.prop(I.doors.hearing); cp.look = null; cp.ch._custLook = false;
    if (d.verdict === "seg") {
      const room = function (x, z) { return x > 60 && x < 84 && z < 27; };
      yield* S.walkTo([H.dx, H.z1 + 1.8], 1.1, o, ["Out."], room);
      yield* S.walkTo([SX - 0.6, H.z1 + 1.6], 1.8, o, ["Left. Along the wall.", "Keep walking."], room);
      yield* S.walkTo([SX, FRONT + 1.6], 1.2, o, ["Along here. On your left.", "Keep walking."], room);
      folder(false); yield* serve(w.hours, true, o);
      return;
    }
    yield* S.walkTo([H.dx, H.z1 + 1.4], 1.1, o, ["Out."], function () { return true; });
    S.fade(1, 0.5); yield S.black; folder(false);
    const g1 = S.mouth(1.3, 0), g2 = S.mouth(1.5, 0.9); me.take(); S.chain(false);
    if (d.verdict === "dismissed" && !curfew()) { S.put(g1.x, g1.z, g1.yaw, g1.y); o.place(S.mouth(1.8, 1.2).x, S.mouth(1.8, 1.2).z, g1.yaw, g1.y); }
    else { S.home(); o.place(g2.x, g2.z, g1.yaw, g2.y); }
    o.y = g2.y; S.fade(0, 0.6); me.free();
    o.say(d.verdict === "dismissed" ? "Go on, then." : "That door stays shut tonight."); home(w, true); yield 2.4;
  }
  function curfew() { const h = CBZ.prisonSchedule ? CBZ.prisonSchedule.hour() : 12; return h >= S.block("secure", 21) || h < S.block("wake", 5); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  // back in his own cell: the door shut on him a while longer, or a clean slate
  function home(w, walked) {
    if (!walked) S.home();
    if (w.verdict === "dismissed") { if (CBZ.prisonHoleOver) CBZ.prisonHoleOver(15); }
    else if (CBZ.prisonHoleHold) CBZ.prisonHoleHold(24);
  }

  /* HIS FILE, on the table in front of whoever is deciding: a tab with his
     number and the picture they took of him (systems/prisonarrival.js). */
  let file = null;
  function folder(on) {
    const R = intake() && intake().R; if (!R) return;
    if (!file && on) {
      const CK = CBZ.corridorKit, p = new CK.Paint(); file = new THREE.Group(); file.userData.dynamic = file.userData.mover = true;
      p.box(-0.125, 0.006, 0, 0.25, 0.006, 0.34, 0xc9a86a); p.box(0.13, 0.006, 0, 0.25, 0.006, 0.34, 0xc9a86a); p.box(0.13, 0.011, 0, 0.22, 0.004, 0.3, 0xeceae0);
      for (let i = 0; i < 9; i++) p.box(0.12 - (i % 3) * 0.012, 0.0135, -0.11 + i * 0.026, 0.17 - (i % 3) * 0.024, 0.0006, 0.004, 0x3a3f47);
      p.box(-0.125, 0.011, 0.11, 0.2, 0.004, 0.07, 0xeceae0); p.mesh(file, true);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.19), new THREE.MeshLambertMaterial({ color: 0xb9bdb6 })); pic.rotation.set(-PI / 2, 0, PI); pic.position.set(-0.125, 0.0105, -0.045); file.add(pic); file.pic = pic;
    }
    if (!file) return;
    if (on) {
      const m = file.pic.material; if (S.photo && S.photo.taken && m.map !== S.photo.rt.texture) { m.map = S.photo.rt.texture; m.color.set(0xffffff); m.needsUpdate = true; }
      (CBZ.prisonRoot || CBZ.scene).add(file); file.position.set(R.desk.x, R.desk.top + 0.026, R.desk.z - 0.05); file.rotation.y = 0;
    } else if (file.parent) file.parent.remove(file);
  }
  S.folder = folder;

  /* ==========================================================
     4. SEGREGATION. The third cell of the north row.
     ========================================================== */
  const FRONT = 6, SX = 75.05, SLOT_Y = 1.02, CELL = { x0: 71.5, x1: 77.3, z0: -1.9, z1: 5.92 }, BUNK = { x: 72.9, z: -0.4 }, PIPE = { x: 75.7, z: -1.0, wall: -1.85 };
  const CAGE = { x0: 72.0, x1: 78.0, z0: -11.4, z1: -4.3 }, DOOR = "prison-seg-0-2";
  const VOICE = { pos: { x: 76.9, y: 0.7, z: -1.7 }, data: { name: "Tate" } };
  function segDoor() { const L = CBZ.corridorKit && CBZ.corridorKit.doors || []; for (let i = L.length - 1; i >= 0; i--) if (L[i].id === DOOR) return L[i]; return null; }
  let slotG = null, trayG = null, breadM = null;
  // the pass in the door, let down: a dark opening and the flap lying out as a shelf
  function slot(on) {
    if (!slotG && on) {
      const p = new CBZ.corridorKit.Paint(); slotG = new THREE.Group(); slotG.userData.dynamic = slotG.userData.mover = true;
      p.box(0, 0, 0, 0.34, 0.12, 0.118, 0x0b0d10); p.box(0, -0.068, -0.13, 0.34, 0.012, 0.15, 0x5b6572); for (const s of [-1, 1]) p.box(s * 0.168, -0.03, -0.12, 0.006, 0.07, 0.012, 0x9aa2aa);
      p.mesh(slotG, true);
    }
    if (!slotG) return;
    if (on) { (CBZ.prisonRoot || CBZ.scene).add(slotG); slotG.position.set(SX, SLOT_Y, FRONT); } else if (slotG.parent) slotG.parent.remove(slotG);
    S.sfx("metal_hit", { x: SX, z: FRONT }, { ref: 5, volume: on ? 0.55 : 0.8 });
  }
  function tray() {
    if (trayG) return trayG;
    const p = new CBZ.corridorKit.Paint(); trayG = new THREE.Group(); trayG.userData.dynamic = trayG.userData.mover = true;
    p.box(0, 0, 0, 0.32, 0.012, 0.23, 0xa8764a); for (const s of [-1, 1]) { p.box(s * 0.157, 0.012, 0, 0.008, 0.022, 0.23, 0x9c6b42); p.box(0, 0.012, s * 0.112, 0.32, 0.022, 0.008, 0x9c6b42); }
    p.box(0.02, 0.012, 0, 0.006, 0.018, 0.22, 0x9c6b42); p.box(-0.07, 0.012, -0.01, 0.17, 0.018, 0.006, 0x9c6b42);
    p.box(-0.07, 0.016, 0.05, 0.13, 0.018, 0.075, 0x8a5a34); p.box(-0.07, 0.015, -0.06, 0.13, 0.016, 0.07, 0x7f9a4a); p.cyl(0.1, 0.035, -0.055, 0.03, 0.06, 0xd9dcd8, 12);
    p.mesh(trayG, true);
    const q = new CBZ.corridorKit.Paint(), b = new THREE.Group(); q.box(0, 0, 0, 0.09, 0.035, 0.085, 0xd9b988); q.box(0, 0.019, 0, 0.084, 0.006, 0.079, 0xa8743c); q.mesh(b, true); b.position.set(0.09, 0.026, 0.05); trayG.add(b); breadM = b;
    return trayG;
  }
  function put(o, x, y, z, ry) { const root = CBZ.prisonRoot || CBZ.scene; if (o.parent !== root) root.add(o); o.position.set(x, y, z); o.rotation.set(0, ry || 0, 0); o.visible = true; }
  // the man whose range it is; a relief if he is not fit for it
  function ranger() {
    for (const gd of CBZ.guards || []) if (gd && gd.post === "segregation") { const A = S.adopt(gd); if (A) return A; }
    const A = S.cast("o:range", { name: "Officer Pike" }); A.place(86, 20, -PI / 2); return A;
  }
  function* toSlot(o, sp) { const z = Math.max(16, Math.min(24, o.pos.z)); o.go([[SX + (o.pos.x > SX ? 1 : -1) * 0.6, z], [SX, FRONT + 4], [SX, FRONT + 0.78]], sp || 1.35, PI); yield [o.at, 45]; }
  function leave(o) { if (!o || o.gone) return; o.hold = null; o.pose = null; o.look = null; o.go([[SX, FRONT + 4], [SX + 3, 20]], 1.35); }
  function takeKeys(o) {
    const L = o.src && o.src.loadout, i = L && L.items ? L.items.indexOf("Cell Key") : -1; if (i >= 0) L.items.splice(i, 1);
    if (CBZ.econ && CBZ.econ.addItem) CBZ.econ.addItem("Cell Key", 1); S.sfx("cloth", { x: SX, z: FRONT }, { ref: 3, volume: 0.5 });
  }
  function giveBack(o) {
    if (inv()["Cell Key"] > 0) { inv()["Cell Key"]--; if (CBZ.refreshInventory) CBZ.refreshInventory(); }
    const L = o && o.src && o.src.loadout; if (L && L.items && L.items.indexOf("Cell Key") < 0) L.items.push("Cell Key");
  }

  /* one stay. ST = { until, keys, seen, bread, caged } */
  function* serve(hours, walked, o) {
    const me = S.me, rec = S.rec, door = segDoor(), ST = { until: S.hours() + hours, keys: 0, bread: 0, day: -1 };
    S.skipping(null); S.setCustody(true); rec.seg++; rec.segHours = (rec.segHours || 0) + hours; loose = null;
    S.onEnd(function () { if (slotG && slotG.parent) slotG.parent.remove(slotG); if (trayG && trayG.parent) trayG.parent.remove(trayG); });
    if (!o || o.gone) o = ranger();
    if (!walked) {
      if (!S.dark()) { S.fade(1, 0.5); yield S.black; }
      me.take(); S.chain(true); S.put(SX, FRONT + 1.7, PI, 0); o.place(SX + 1.5, FRONT + 2.6, PI, 0); o.y = 0; S.fade(0, 0.7);
    }
    // ---- in, the door, and his hands back
    if (door) S.prop(door); S.sfx("key", { x: SX, z: FRONT }, { ref: 5 });
    o.say("In you go."); me.free();
    let t = 0; yield function (dt) { t += dt; if (player.pos.z > FRONT - 1.2) S.shadow(o, 1.6, 0.5); return player.pos.z < FRONT - 1.3 || t > 12; };
    if (player.pos.z > FRONT - 1.3) { me.take().go([[SX, FRONT + 1], [SX, FRONT - 1.8]], 1.2); yield [me.at, 8]; }
    S.hold(CELL); if (door) S.prop(door, false); S.sfx("door_close", { x: SX, z: FRONT }, { ref: 8, volume: 1 });
    o.go([[SX, FRONT + 0.78]], 1.2, PI); yield 1.0; slot(true); o.say("Hands. Through the slot.");
    const give = S.ask({ verb: "Hands through the slot", at: { x: SX, y: SLOT_Y, z: FRONT - 0.1 }, near: 4 }); yield [give, 9]; S.unask();
    me.take().go([[SX, FRONT - 0.55]], 1.2, 0); yield [me.at, 7];
    me.ch._custAt = { x: SX, y: SLOT_Y - 0.02, z: FRONT, fx: 0, fz: 1 }; me.ch._custOut = 1; me.pose = "custSlot"; o.ch._custAt = { x: SX, y: SLOT_Y, z: FRONT + 0.16, fx: 0, fz: -1 }; o.pose = "custCounter";
    yield 1.0; S.sfx("reload", { x: SX, z: FRONT }, { ref: 5 }); S.chain(false); me.pose = null; o.pose = null; yield 0.4; slot(false);
    S.setCustody(false); me.free();
    o.say("You're out " + when(ST.until) + "."); yield 1.8; leave(o); yield [o.at, 9]; S.drop(o);
    yield* stay(ST);
  }
  // the time, and whatever comes to the door in it, until it is served or he is out of there
  function* stay(ST) {
    for (;;) {
      const ev = coming(S.hours(), ST);
      yield* idle(ev.t, ST);
      if (S.held()) { if (ev.what === "out") { yield* release(ST); return; } if (ev.what === "yard") yield* yard(ST); else yield* meal(ST); }
      if (!S.held()) { S.hold(null); loose = { until: ST.until, called: false }; return; }
    }
  }
  function when(t) {
    const day = function (u) { return Math.floor((u + 6) / 24); }, d = day(t) - day(S.hours()), h = (t + 6) % 24;
    if (d === 1 && h < 5) return h < 1 ? "at midnight" : "tonight, at " + S.clock(t);
    return d <= 0 ? "at " + S.hourWord(h) + (h >= 18 ? " tonight" : "") : (d === 1 ? "tomorrow" : S.weekday(t)) + " at " + S.clock(t);
  }
  // what comes to the door next: a meal, his hour out, or the end of it
  function coming(now, ST) {
    const L = [{ t: ST.until, what: "out" }], add = function (h, what) { L.push({ t: S.next(h, now), what: what }); };
    for (const h of [S.block("wake", 5) + 0.6, S.block("mess", 11.5) + 0.5, S.block("supper", 17) + 0.5]) add(h, "meal");
    add(9, "yard"); L.sort(function (a, b) { return a.t - b.t; });
    return L[0];
  }

  /* THE TIME IN BETWEEN is his: pace, lie down, or get down by the pipe. */
  function* idle(until, ST) {
    const me = S.me, done = function () { return S.hours() >= until || !S.held(); };
    while (!done()) {
      const a = S.ask([{ verb: ST.bread ? "Pass him the bread" : S.rec.pipe ? "Talk to Tate" : "Listen at the pipe", at: { x: PIPE.x, y: 0.95, z: PIPE.wall + 0.2 }, near: 1.35, key: "e" }, { verb: "Lie down", at: { x: BUNK.x, y: 0.8, z: BUNK.z }, near: 1.5, key: "e" }]);
      yield function () { return a() || done(); }; S.unask();
      if (a.pick === 0) yield* pipe(ST); else if (a.pick === 1) yield* lie(until, ST);
    }
  }
  function* lie(until, ST) {
    const bed = CBZ.propNearestBed && CBZ.propNearestBed(BUNK.x, BUNK.z, 2, 0), MV = CBZ.moves;
    if (!bed || !CBZ.propSleep(player, bed, { lieOnly: true })) return;
    yield [function () { return !MV.busy(player); }, 7];
    const up = S.ask({ verb: "Get up", at: { x: BUNK.x, y: 1.0, z: BUNK.z }, key: "e" });
    yield [up, 2.6];
    if (up.pick < 0) {
      S.fade(1, 1.4); yield [function () { return up() || S.black(); }, 2];
      if (up.pick < 0) {
        S.unask(); const from = S.hours(); S.skipTo(until - 0.02); const slept = Math.max(0, S.hours() - from);
        player.hp = Math.min(player.maxHp || 100, (player.hp || 0) + slept * 3); if (g.tired != null) g.tired = Math.max(0, g.tired - slept * 9);
        yield 0.4;
      }
      S.fade(0, 1.2);
    }
    S.unask(); CBZ.propWake(player); yield [function () { return !MV.busy(player); }, 6];
  }

  /* THE PIPE. The wall between the two toilets is hollow and the chase carries
     a voice. He is the man from the bus if there was a bus, and he has not
     forgotten which way you spoke to him. */
  function hear(line, secs) { if (CBZ.speech && CBZ.speech.say) CBZ.speech.say(VOICE, line, { headY: 0, wall: true, ear: 9, force: true, secs: secs || 3.2 }); else if (CBZ.prisonSay) CBZ.prisonSay(VOICE, line, { force: true, secs: secs || 3.2 }); return secs || 3.2; }
  const SMALL = ["Slept?", "They count your steps, some of them. I count theirs.", "That's the wagon. Hear the one bad wheel?", "Last man in there sang. Not well."];
  // his own story, a piece at a time, to a man who asks. It is not for sale and it does not come round twice
  const TALE = [
    ["Nobody asks that. Yeah. I'm all right.", 3],
    ["Twenty-two years, March. First ten I was angry. Then I got tired of carrying it.", 4.4],
    ["I had a boat. Eighteen foot. My brother sold it to pay the lawyer.", 4],
    ["You get out, you eat a peach standing up, over a sink. That's all I'd do. Every day.", 4.6],
    ["I was on your side of this pipe once. Man on mine talked me through it. So there you go.", 4.8],
  ];
  function* pipe(ST) {
    const me = S.me, rec = S.rec, P = rec.pipe || (rec.pipe = { n: 0, bond: rec.tate === "warm" ? 1 : 0, owed: 0 });
    me.take().go([[PIPE.x, PIPE.wall + 0.72]], 1.1, PI); yield [me.at, 6];
    me.ch._custWall = { x: PIPE.x, z: PIPE.wall, nx: 0, nz: 1 }; me.pose = "custPipe"; yield 0.7;
    if (ST.bread) {
      ST.bread = 0; P.bond++; P.owed++; P.fed = (P.fed || 0) + 1; S.sfx("cloth", PIPE, { ref: 3 }); yield 0.8;
      yield hear(["That's bread. That's real bread. All right.", "Again? Eat your own supper, man.", "You keep doing that, I'll owe you my name."][Math.min(2, P.fed - 1)], 3);
    } else if (!P.n) {
      if (rec.tate === "cold") yield hear("I know that voice. Suit yourself, I said.", 3); else yield hear(rec.tate ? "That's you. From the bus. Tate." : "Somebody in two? I'm Tate. Been in here since " + S.weekday(S.hours() - 72) + ".", 3.4);
    } else if (!P.owed && P.bond < 1) yield hear(SMALL[P.n % SMALL.length]);
    P.n++;
    const at = { x: PIPE.x, y: 1.1, z: PIPE.wall + 0.3 };
    let told = 0, hungry = false, dry = false;
    for (let i = 0; i < 4 && S.held(); i++) {
      const L = [];
      if (!hungry && !dry) L.push(["know", '"What do you know?"']);
      if (told < 2 && (P.asked || 0) < TALE.length) L.push(["him", P.asked ? '"Go on. I\'m listening."' : '"You all right in there?"']);
      if (!L.length) { yield hear("Get some sleep. I'm not going anywhere.", 2.8); break; }
      const a = S.ask(L.map(function (x) { return { verb: x[1], at: at }; }).concat([{ verb: "Get up", at: at, key: "r" }]));
      yield [a, 14]; S.unask(); const what = a.pick >= 0 && L[a.pick] ? L[a.pick][0] : "";
      if (what === "know") {
        if (!P.owed && P.bond < 1) { hungry = true; yield hear("I know I'm hungry. Bring me your bread and ask me again.", 3.6); continue; }
        // (the one that is worth the most to a man in this cell comes first)
        if (P.bond >= 1 && !P.look && !(rec.grab < 0)) { P.look = 1; P.owed = Math.max(0, P.owed - 1); yield hear("Your officer wears his keys on the slot side. Watches your face till he sets the tray, then he looks at the tray.", 5.2); continue; }
        const f = S.fact(["cells", "grilles", "gate", "money", "cage", "map", "lights"]);
        if (f) { P.owed = Math.max(0, P.owed - 1); if (!P.owed) P.bond = Math.max(1, P.bond) - (P.bond > 1 ? 0 : 1); yield hear(f, 4.6); } else { dry = true; yield hear("You've had all I've got.", 2.6); }
      } else if (what === "him") {
        const T = TALE[P.asked || 0]; P.asked = (P.asked || 0) + 1; told++; if (P.asked === 1 || P.asked === TALE.length) P.bond++;
        yield hear(T[0], T[1]);
      }
      else break;
    }
    me.pose = null; me.ch.lean = 0; yield 0.25; me.free();
  }

  /* THE TRAY. He walks up the range, lets the slot down and sets it on the
     shelf. While he is looking at you there is nothing to be done. */
  function* meal(ST) {
    const me = S.me, rec = S.rec, o = ranger(), T = tray(); breadM.visible = true;
    o.look = null; o.hold = { o: T, x: 0, y: 0.45, z: 0.42 }; o.pose = "custTray"; o.ch._custTrayAt = null; put(T, o.pos.x, 1, o.pos.z);
    yield* toSlot(o); if (o.gone) { T.visible = false; return; }
    if (CBZ.moves.posture(player) === "lie") CBZ.propWake(player);
    if (ST.keys) { o.hold = null; o.pose = null; T.visible = false; yield* counted(o, ST); return; }
    S.sfx("key", { x: SX, z: FRONT }, { ref: 5, volume: 0.6 }); yield 0.4; slot(true); o.say("Tray.");
    o.ch._custTrayAt = { x: SX, y: SLOT_Y, z: FRONT + 0.1 }; o.ch._custLook = true; o.look = player;
    const wary = rec.grab < 0, inAt = { x: SX, y: SLOT_Y + 0.05, z: FRONT - 0.1 };
    const a = S.ask([{ verb: "Take the tray", at: inAt, near: 1.7, key: "e" }].concat(wary ? [] : [{ verb: "Take his keys", at: { x: SX + 0.22, y: SLOT_Y - 0.05, z: FRONT }, near: 1.25, key: "q" }]));
    let t = 0, down = false;
    yield function (dt) {
      t += dt; if (o.gone) return true;
      const u = t % 3.6; down = !wary && u > 1.9 && u < 3.1; o.ch._custLook = !down; o.look = down ? null : player;     // (his eyes)
      return a() || t > 15;
    };
    S.unask(); if (o.gone) { T.visible = false; slot(false); return; }
    if (a.pick === 1) {
      me.take().go([[SX + 0.05, FRONT - 0.5]], 1.6, 0); me.ch._custAt = { x: SX + 0.14, y: SLOT_Y - 0.02, z: FRONT, fx: 0, fz: 1 }; me.ch._custOut = 0.2; me.pose = "custSlot";
      const saw = !down; yield [function (dt) { me.ch._custOut = Math.min(1, me.ch._custOut + dt * 3.4); return me.ch._custOut >= 1; }, 0.6];
      if (saw) {
        o.pose = null; o.hold = null; T.visible = false; o.ch._custAt = { x: SX + 0.14, y: SLOT_Y, z: FRONT + 0.12, fx: 0, fz: -1 }; o.pose = "custCounter"; S.sfx("metal_hit", { x: SX, z: FRONT }, { ref: 7, volume: 1 }); if (CBZ.shake) CBZ.shake(0.3);
        o.say("Hands! You want to lose them?", 3); rec.grab = -1; ST.until += 4;
        rec.writeups.push({ t: S.hours(), line: "Reaching for an officer's keys", kind: "assault", verdict: "seg", hours: 4, plea: "" });
        yield 0.9; me.pose = null; o.pose = null; slot(false); yield 0.5; o.say("Four more hours. And no tray.", 3); yield 1.6; me.free(); leave(o); yield [o.at, 9]; S.drop(o); return;
      }
      takeKeys(o); ST.keys = 1; rec.grab = 1; me.ch._custOut = 0; yield 0.35; me.pose = null;
      o.ch._custLook = true; o.look = player; yield 0.9;
    } else if (a.pick < 0) { o.say("Not hungry. Fine."); yield 1.0; o.ch._custTrayAt = null; slot(false); leaveWith(o, T); yield [o.at, 9]; T.visible = false; S.drop(o); return; }
    // ---- in through the door, and he sits down to it
    me.take().go([[SX, FRONT - 0.62]], 1.3, 0); yield [me.at, 6];
    me.ch._custTrayAt = { x: SX, y: SLOT_Y, z: FRONT - 0.12 }; me.ch._custLook = false; me.pose = "custTray"; yield 0.45;
    o.hold = null; o.ch._custTrayAt = null; o.pose = null; me.hold = { o: T, x: 0, y: 0.45, z: 0.42 }; me.ch._custTrayAt = null; yield 0.3;
    slot(false); leave(o);
    me.go([[SX - 1.2, 3.2], [BUNK.x + 0.1, 0.75]], 1.25, 0); yield [me.at, 9];
    const top = benchTop();
    me.pose = null; me.sit({ x: BUNK.x, y: 0, z: BUNK.z + 0.3, face: 0, kind: "bench", cushion: top, floorBelow: 0, entry: { x: BUNK.x, z: 0.55 }, exit: { x: BUNK.x, z: 0.6 } }); me.ch.sitPose = "custEat"; me.hold = { o: T, x: 0, y: 0.23, z: 0.35 };
    yield [function () { return !me.busy(); }, 5];
    const keep = S.ask({ verb: "Save the bread for next door", at: { x: BUNK.x, y: 1.05, z: BUNK.z + 0.75 } });
    yield [keep, 6.5]; S.unask(); if (keep.pick >= 0) { ST.bread = 1; breadM.visible = false; S.sfx("cloth", BUNK, { ref: 3 }); yield 2.2; } else breadM.visible = false;
    g._oocHunger = Math.min(100, (g._oocHunger == null ? 60 : g._oocHunger) + (ST.bread ? 28 : 42)); player.hunger = g._oocHunger; player.hp = Math.min(player.maxHp || 100, (player.hp || 0) + 10);
    me.rise(); me.hold = null; put(T, BUNK.x + 1.15, 0.02, BUNK.z + 0.5, 0.4); yield [function () { return !me.busy(); }, 4];
    me.free(); if (!o.gone) { yield [o.at, 6]; S.drop(o); }
  }
  function benchTop() { const b = CBZ.propNearestBed && CBZ.propNearestBed(BUNK.x, BUNK.z, 2, 0); return b && b.top > 0.3 ? b.top - (b.y || 0) : 0.62; }
  function leaveWith(o, T) { o.pose = "custTray"; o.hold = { o: T, x: 0, y: 0.45, z: 0.42 }; o.look = null; o.go([[SX, FRONT + 4], [SX + 3, 20]], 1.35); }

  /* HE HAS COUNTED HIS KEYS. */
  function* counted(o, ST) {
    const me = S.me, door = segDoor(); ST.keys = 0;
    o.look = player; o.say("There were four keys on this ring. Face the wall.", 3.6); yield 1.4;
    S.setCustody(true); me.take(); if (CBZ.moves.posture(player) !== "stand") CBZ.propWake(player, { instant: true });
    me.go([[SX - 0.6, 2.4], [SX - 0.6, CELL.z0 + 0.72]], 1.3, PI); yield [me.at, 8]; me.ch._custWall = { x: SX - 0.6, z: CELL.z0 + 0.05, nx: 0, nz: 1 }; me.ch._custIn = 0; me.pose = "custWall";
    if (door) S.prop(door); S.sfx("key", { x: SX, z: FRONT }, { ref: 5 }); yield 0.8;
    o.go([[SX, FRONT - 1], [SX - 0.6, CELL.z0 + 1.36]], 1.5, PI); yield [o.at, 9]; yield* S.pat(o, me.ch, null, 3.2);
    const had = inv()["Cell Key"] > 0; if (had) { giveBack(o); S.sfx("key", player.pos, { ref: 4 }); }
    S.standUp(o); ST.until += 6; S.rec.grab = -1; S.rec.writeups.push({ t: S.hours(), line: "An officer's keys", kind: "assault", verdict: "seg", hours: 6, plea: "" });
    o.say(had ? "Six more hours." : "I'll find it. Six more hours.", 3); o.go([[SX - 0.4, 3], [SX, FRONT + 0.9]], 1.4, PI); yield [o.at, 9];
    if (door) S.prop(door, false); S.sfx("door_close", { x: SX, z: FRONT }, { ref: 8 }); me.pose = null; S.setCustody(false); me.free(); leave(o); yield [o.at, 9]; S.drop(o);
  }

  /* ONE HOUR IN A CAGE. Mesh on four sides and over the top, the sky through
     it, and the man from the next cell in the next cage, with a face. */
  function* yard(ST) {
    const me = S.me, rec = S.rec, o = ranger(); yield* toSlot(o); if (o.gone) return;
    if (CBZ.moves.posture(player) === "lie") CBZ.propWake(player);
    if (ST.keys) { yield* counted(o, ST); return; }
    slot(true); o.look = player; o.say("Your hour outside. Hands.");
    const a = S.ask({ verb: "Hands through the slot", at: { x: SX, y: SLOT_Y, z: FRONT - 0.1 }, near: 2.4, key: "e" }); yield [a, 15]; S.unask();
    if (a.pick < 0) { o.say("Suit yourself."); slot(false); leave(o); yield [o.at, 9]; S.drop(o); return; }
    S.setCustody(true); yield* ironed(o, SX, SLOT_Y - 0.02, FRONT, 0, 1, SX, FRONT - 0.55); slot(false); S.fade(1, 0.5); yield S.black;
    const cx = 74.4, tx = cx + 6.8; me.take(); S.put(cx, -9.4, 0, 0); S.chain(false); S.hold(CAGE); S.setCustody(false);
    o.place(cx + 0.9, -13.2, 0, 0); o.look = null; o.pose = null;
    const P = rec.pipe || (rec.pipe = { n: 0, bond: rec.tate === "warm" ? 1 : 0, owed: 0 }), tate = S.cast("c:2", { name: "Tate", at: [tx, -8, 0] });
    S.fade(0, 0.8); me.free(); let t = 0, leg = 0, near = 0;
    const mesh = { x: CAGE.x1 + 0.05, y: 1.35, z: -8 };
    const pace = function (dt) {
      t += dt; near = player.pos.x > CAGE.x1 - 1.4 ? near + dt : 0;
      if (near > 0.3) { if (Math.hypot(tate.pos.x - (CAGE.x1 + 1.0), tate.pos.z - player.pos.z) > 0.8) tate.go([[CAGE.x1 + 1.0, Math.max(-10.6, Math.min(-5, player.pos.z))]], 1.2, -PI / 2); tate.look = player; mesh.z = player.pos.z; }
      else if (tate.at()) { leg ^= 1; tate.look = null; tate.go([[tx, leg ? -5 : -10.8]], 1.05); }
    };
    for (let said = 0; t < 34 && said < 3;) {
      const q = S.ask([{ verb: P.met ? "Talk to Tate" : "Go over to him", at: mesh, near: 2.0, key: "e" }]);
      yield function (dt) { pace(dt); return q() || t > 34; }; S.unask(); if (q.pick < 0) break;
      if (!P.met) { P.met = 1; P.bond++; tate.say(rec.tate === "cold" ? "So that's what you look like when you want company." : "So you've got a face.", 3); }
      else if (P.bond >= 3 && !P.gift && CBZ.econ && CBZ.econ.addItem) {
        P.gift = 1; tate.say("Put your hand down by the post. Don't look at it.", 3); yield [function (dt) { pace(dt); return false; }, 1.4];
        me.take().go([[CAGE.x1 - 0.42, player.pos.z]], 1, PI / 2); yield [me.at, 3]; const z = player.pos.z; tate.go([[CAGE.x1 + 0.55, z]], 1, -PI / 2); yield [tate.at, 4];
        for (const A of [me, tate]) { const s = A === me ? 1 : -1; A.ch._custAt = { x: CAGE.x1, y: 0.86, z: z, fx: s, fz: 0 }; A.ch._custOut = 0.35; A.pose = "custSlot"; }
        yield 1.1; CBZ.econ.addItem("Handcuff Key", 1); S.sfx("click", player.pos, { ref: 3, volume: 0.5 }); me.pose = tate.pose = null; me.free(); tate.say("Fits every pair in here. I'm too old to run.", 3.6);
      } else {
        const f = said < 2 && P.bond >= 1 ? S.fact() : "";                 // (two things worth having in an hour, to a friend)
        tate.say(f || (said ? "Hour goes quick, doesn't it." : "Look up. That's what it's for."), 4.2); said++; if (!f) said = 3;
      }
      const s0 = t; yield function (dt) { pace(dt); return t - s0 > 3.4; };
    }
    yield function (dt) { pace(dt); return t > 34; };                     // (the rest of it is his: the fence, the sky, the walk)
    player.hp = Math.min(player.maxHp || 100, (player.hp || 0) + 8);
    o.go([[cx, -12.4]], 1.3, 0); o.say("Time."); yield 2.2; S.setCustody(true); S.fade(1, 0.5); yield S.black;
    S.drop(tate); if (S.next(10) - S.hours() < 1) S.skipTo(S.next(10)); me.take(); S.put(SX, 3.4, PI, 0); S.hold(CELL); o.place(SX, FRONT + 0.9, PI, 0); S.fade(0, 0.8); S.sfx("door_close", { x: SX, z: FRONT }, { ref: 8 });
    S.setCustody(false); me.free(); leave(o); yield [o.at, 9]; S.drop(o);
  }

  /* DONE. The door, and he walks out of it. */
  function* release(ST) {
    const me = S.me, door = segDoor(), o = ranger(); yield* toSlot(o, 1.5);
    if (CBZ.moves.posture(player) !== "stand") { CBZ.propWake(player); yield [function () { return !CBZ.moves.busy(player); }, 5]; }
    if (ST.keys) { yield* counted(o, ST); if (S.hours() < ST.until) { yield* stay(ST); return; } }
    o.look = player; o.say("That's your time. Door.", 2.6); S.sfx("key", { x: SX, z: FRONT }, { ref: 5 }); if (door) S.prop(door); o.go([[SX + 1.5, FRONT + 1.4]], 1.2, -PI / 2);
    S.hold(CELL); let t = 0; yield function (dt) { t += dt; if (t > 14 && t - dt <= 14) o.say("Unless you like it."); return player.pos.z > FRONT + 0.7 || t > 26; };
    if (player.pos.z < FRONT + 0.7) { me.take().go([[SX, FRONT - 1], [SX, FRONT + 1.4]], 1.3); yield [me.at, 8]; }
    S.hold(null); S.setCustody(true); if (CBZ.prisonHoleOver) CBZ.prisonHoleOver(15);
    if (S.rec.pipe && S.rec.pipe.bond > 0) { yield 0.6; hear("Two! Eat something hot for me.", 3); }
    yield* S.walkTo([SX - 3.2, 19.5], 1.3, o, ["Out that way.", "Come on."], function () { return true; });
    S.fade(1, 0.5); yield S.black; const m = S.mouth(1.4, 0); if (m && !curfew()) { me.take(); S.put(m.x, m.z, m.yaw, m.y); } else S.home(); S.fade(0, 0.7);
  }
  /* OUT OF IT, on his own: nobody knows until somebody sees him. */
  let loose = null;
  function looseTick() {
    if (!loose || !S.plain()) return;
    if (S.hours() > loose.until + 6) { loose = null; return; }
    if (loose.called || S.busy() || !CBZ.guardWatching) return;
    const p = player.pos, w = CBZ.guardWatching(p.x, p.y || 0, p.z);
    if (!w) return;
    loose.called = true; if (CBZ.prisonSay) CBZ.prisonSay(w, "He's supposed to be in seg!", { force: true, secs: 2.6 });
    if (CBZ.prisonOffense) CBZ.prisonOffense("restricted", { severity: 3, seenBy: w });
  }
  function* straightBack(w, gd) {
    S.setCustody(false); if (CBZ.prisonHoleHold) CBZ.prisonHoleHold(60); yield 5;
    const o = hand(gd); yield* toDoor(o, true); o.say("You know the way. " + cap(num(w.hours)) + " hours.", 3); yield 1.8;
    S.setCustody(true); S.fade(1, 0.5); yield S.black; S.drop(o); if (CBZ.prisonHoleOver) CBZ.prisonHoleOver(0); yield* serve(w.hours, false);
  }
  S.segregate = function (hours) { return S.plain() && S.play("seg", serve(hours, false), { skip: null }); };

  S.resets.push(function () { loose = null; jumped = -1e9; seen = { stamp: -1, starter: null, foe: null }; folder(false); if (trayG && trayG.parent) trayG.parent.remove(trayG); });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { file = slotG = trayG = breadM = null; });
})();

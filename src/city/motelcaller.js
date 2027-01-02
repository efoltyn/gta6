/* ============================================================
   city/motelcaller.js: SOMEBODY AT THE DOOR AT TWO IN THE NIGHT.
   (a motel room you paid for: Gang City, Frontier)

   Owner: "cool things at motels and apartments once sleeping is needed, because
   nighttime is dark and you can get robbed, beat up, killed, attacked."

   A night in a motel can be broken off (city/nightstreet.js sleep() asks plan()
   before the clock moves). You wake, it is dark, and it is one of these. Nobody
   comes without a reason that is in the world already:

     hunters  the crew or the man you robbed who is after you
     police   you are wanted. A cheap clerk tells them sooner; the good one rings
              you first, and you have the length of the walk. At three stars one
              of them stands behind the bathroom window
     thief    he tries a cheap lock because he thinks nobody is in
     help     the woman next door (city/motelnight.js), and then the man
     askers   two men who look for whoever is next door

   WHAT YOU DO IS YOUR BODY AND THE DOOR: open it; say nothing; stand where a man
   who comes in does not look first and be out behind his back; go out at the back
   (the bathroom window). Only the askers want an answer in words: two rows on the
   door. They see what a man in a doorway sees: in front of them, not through a
   wall, and it takes them a moment to turn round.

   YOUR OWN FLAT is the same night (city/homedoor.js): the corridor instead of the
   walk, rooms to look in instead of one, and the door you chose.

   They knock three times, then they stop knocking: a hollow door gives after two
   kicks, a good one after three, the chain after six.

   IN THE WARDROBE OR UNDER THE BED (city/hiding.js) you are out of their sight. One
   who saw you go in comes for you; else he looks into it or he does not.

   One call at a time, five ticks a second while it is on, nothing otherwise.

   API  CBZ.cityMotelCaller
     plan(room, r)      -> { kind, note, tired? } | null   (a night's own hash)
     start(call, who)   they are at the door now
     asks(door)         do the men at this door want to know something
     answer(tell)       true: "Next door."  false: "Nobody here."
     at(door)           is somebody at this door now
     away()             "This is my motel." to men who came for a guest, or to a
                        man at a lock (city/motelwatch.js): they go, or they do not
     live()             the call, for tools
     drop()             it is over, they go (tools, a new game)
   Flag: CONFIG.MOTEL_CALLERS (?cfg_MOTEL_CALLERS=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.MOTEL_CALLERS == null) CFG.MOTEL_CALLERS = true;
  const N = function () { return CBZ.cityMotelNight && CBZ.cityMotelNight.kit; };
  const you = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const nightNo = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const roll = function (lot, salt) { return CBZ.hash01 ? CBZ.hash01(lot.cx + nightNo() * 2.31, lot.cz - nightNo() * 1.17, salt) : 0.99; };
  const hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };

  // in the room's own metres (city/motel.js U: the door x 1.0..1.9 in the front wall at z = 3.8, the bathroom behind x = 0.25, z < -1.6)
  const OUT = [[1.45, 4.75], [0.35, 5.0], [2.5, 5.2]], SILL = [1.4, 3.1], ROOM = [0.75, 1.2], DEEP = [0.75, -0.6], BATH = [0.75, -2.25], TUB = [-0.45, -2.35], BED = [0.3, 1.1];
  const BACK = [1.2, -5.6];                                 // behind the bathroom window (city/motelwindow.js)
  const KNOCK = 4.2, LAST = 3;

  const SAY = {
    hunters: ["Open it. You know who this is.", "We can wait. You can't.", "All right. We're coming in."],
    owed: ["Give it back.", "I know it was you. I know you're in there.", "All right. I'm coming in."],
    police: ["Police. Open the door.", "We know you're in there. Open the door.", "Last time. Then we open it."],
    help: ["Please. Open the door.", "Please. He's asleep. He won't be long.", "Please."],
    askers: ["Open up. We're looking for somebody.", "We heard the bed. Which room is he in?", "You want us to look for ourselves?"],
    him: ["I know she's in there.", "Open this door.", "You want to be part of this?"],
  };

  /* ---- before the clock moves: does somebody come tonight, and who */
  function recIn(lot, label) { const M = lot && lot.building && lot.building.motelOf; return (M && M.lets && M.lets.filter(function (r) { return r.label === label; })[0]) || null; }
  function plan(room, r) {
    if (CFG.MOTEL_CALLERS === false || !room || !room.lot || !N() || K) return null;
    const lot = room.lot, home = room.grade === "home", rec = room.rec || recIn(lot, room.label), cheap = room.grade !== "good", W = (g.wanted | 0) || (CBZ.cityMissed && CBZ.cityMissed.wants() ? 2 : 0);          // (somebody told them about you: city/missed.js)
    if (!rec || rec.x == null || !rec.door) return null;
    if (r.event === "door") return r.warned ? null : { kind: "hunters", rec: rec, lot: lot, note: "Somebody is at the door." };
    const T = CBZ.cityMotelNight.tonight(lot), near = T && !T.gone ? T.kind : "", NB = CBZ.cityNeighbours;
    if (home) {
      // (they ask in the corridor first: what do the neighbours say about you, city/neighbours.js)
      if (W > 0 && roll(lot, 0x7c1) < 0.15 + 0.15 * W + (NB ? NB.police(lot) : 0)) return { kind: "police", rec: rec, lot: lot, note: "Somebody is at the door." };
      if (near === "couple" && !T.quiet && roll(lot, 0x7c2) < 0.45) return { kind: "help", rec: rec, lot: lot, note: "Somebody is at the door, quietly." };
      if (near === "bag" && roll(lot, 0x7c3) < 0.7) return { kind: "askers", rec: rec, lot: lot, note: "Somebody is at the door." };
      // a burglar tries a block where people have something, and a lock that looks like nothing
      return !r.event && roll(lot, 0x7c4) < [0.1, 0.04, 0.02][room.level | 0] ? { kind: "thief", rec: rec, lot: lot, note: "Something scratches at the lock." } : null;
    }
    if (W > 0 && roll(lot, 0x7c1) < 0.2 + 0.15 * W + (cheap ? 0.2 : 0)) return { kind: "police", rec: rec, lot: lot, wait: cheap ? 0.6 : 14, note: cheap ? "Somebody is at the door." : "The phone rings. It's the clerk: police, and they have your name." };
    if (!cheap) return null;
    if (near === "couple" && !T.quiet && roll(lot, 0x7c2) < 0.45) return { kind: "help", rec: rec, lot: lot, note: "Somebody is at the door, quietly." };
    if ((near === "bag" || near === "hiding") && roll(lot, 0x7c3) < 0.5) return { kind: "askers", rec: rec, lot: lot, note: "Somebody is at the door." };
    // (a voice behind the door: he goes on to the next one, city/nightradio.js)
    if (r.event === "tried" && roll(lot, 0x7c4) < (CBZ.nightRadio && CBZ.nightRadio.on(rec) ? 0.12 : 0.6)) return { kind: "thief", rec: rec, lot: lot, note: "Something scratches at the lock." };
    return null;
  }

  /* ---- the call that is on */
  let K = null;
  const HIRED = {
    thief: function (h) { return { job: "burglar", archetype: "thug", wealth: 0.1, aggr: 0.4, armed: h < 0.3, weapon: h < 0.3 ? "Knife" : undefined }; },
    askers: function () { return { job: "collector", archetype: "gangster", wealth: 0.5, aggr: 0.7, armed: true, weapon: "Pistol" }; },
  };
  function hire(call, i, o, from) {
    if (!CBZ.cityPostNpc) return null;
    const r = call.rec, q = from || N().at(r, (r.out || OUT)[i]); let p = null;
    try { p = CBZ.cityPostNpc(q.x, q.z, Object.assign({ floorY: from ? from.y : r.gy, face: Math.atan2(-r.nx, -r.nz), src: "motel-caller", gender: "m", rng: CBZ.seedStream ? CBZ.seedStream("motel-caller:" + Math.round(r.x) + ":" + Math.round(r.z) + ":" + nightNo() + ":" + i) : undefined }, o)); } catch (e) { p = null; }
    if (p) { p.controlled = true; p._navOk = false; p.state = "idle"; p.path = null; p._motelCaller = 1; if (p.armed && CBZ.actorHolster) { try { CBZ.actorHolster(p, true); } catch (e) {} } }
    return p;
  }
  function officer(call, i) {
    if (!CBZ.citySpawnCop) return null;
    const r = call.rec, q = N().at(r, (r.out || OUT)[i]); let c = null; try { c = CBZ.citySpawnCop(q.x, q.z, false); } catch (e) { c = null; }
    if (!c || !c.pos) return null;
    c.pos.x = q.x; c.pos.z = q.z; c.pos.y = r.gy || 0; if (c.group && c.group.position !== c.pos) c.group.position.set(q.x, c.pos.y, q.z);
    stand(c, q, Math.atan2(-r.nx, -r.nz)); return c;
  }
  // an officer walks to his post (city/police.js): moving him is moving it. He stops 0.8 m short of one, so it lies that much further on
  function stand(c, q, face, near) {
    if (face == null) face = Math.atan2(q.x - c.pos.x, q.z - c.pos.z);
    const P0 = c._post, was = c._callAt; if (P0 && was && Math.hypot(was.x - q.x, was.z - q.z) < 0.2) { P0.fx = Math.sin(face); P0.fz = Math.cos(face); return; }
    const d = hyp(c.pos, q), k = d > 0.9 && !near ? 0.75 / d : 0; c._callAt = { x: q.x, z: q.z };
    const s = { x: q.x + (q.x - c.pos.x) * k, z: q.z + (q.z - c.pos.z) * k, fx: Math.sin(face), fz: Math.cos(face), relaxed: true, kind: "watch", tag: "motel:warrant", job: "police officer" };
    try { c._post = CBZ.cityPostStand ? CBZ.cityPostStand(c, s) : Object.assign({ mount: null, mountT: 0 }, s); } catch (e) { c._post = Object.assign({ mount: null, mountT: 0 }, s); }
  }
  const wants = function () { return !(g.wanted | 0) && CBZ.cityMissed ? CBZ.cityMissed.wants() : null; };
  function start(call, who) {
    if (!call || K || !N()) return false;
    const k = { kind: call.kind, r: call.rec, lot: call.lot, d: call.rec.door, men: [], cops: call.kind === "police", ph: "wait", t: 0, wait: call.wait != null ? call.wait : 0.6, raps: 0, n: 0, next: 0, kicks: 0, turn: 0, told: null, lines: SAY[call.kind] || [], hired: false, log: [], watch: !!call.watch, onEnd: call.onEnd || null, out: call.rec.out || OUT, sill: call.rec.sill || SILL };
    const h = roll(call.lot, 0x7c9); k.h = h;
    if (k.kind === "police") { const c = wants(); if (c) { k.about = c; k.lines = ["Police. It's about " + c.n + "."].concat(SAY.police.slice(1)); } }
    if (k.kind === "hunters") {
      const A = CBZ.city && CBZ.city.arena; k.men = (who || []).filter(function (p) { return p && !p.dead; }); k.gang = !!(k.men[0] && k.men[0].gang); if (!k.gang) k.lines = SAY.owed;
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i], q = N().at(k.r, k.out[i % 3]); p.pos.x = q.x; p.pos.z = q.z; p.pos.y = (!k.r.flat || k.r.house) && A && A.groundHeightAt ? +A.groundHeightAt(q.x, q.z) || k.r.gy || 0 : k.r.gy || 0; if (p.group && p.group.position !== p.pos) p.group.position.set(p.pos.x, p.pos.y, p.pos.z); p.path = null; p.rage = null; if (k.r.flat && !k.r.house && CBZ.cityFloorPed) CBZ.cityFloorPed(p, k.r.gy); }
    } else if (k.kind === "police") { for (let i = 0; i < 2; i++) { const c = officer(call, i); if (c) k.men.push(c); }
      // three stars: one of them goes round the back first
      if ((g.wanted | 0) >= 3 && (!k.r.flat || k.r.back)) { const c = officer(call, 2); if (c) { const q = N().at(k.r, k.r.back || BACK); c.pos.x = q.x; c.pos.z = q.z; if (c.group && c.group.position !== c.pos) c.group.position.set(q.x, c.pos.y, q.z); c._post = null; k.back = c; k.men.push(c); } } }
    else if (HIRED[k.kind]) { k.hired = true; if (!k.watch) for (let i = 0; i < (k.kind === "thief" ? 1 : 2); i++) { const p = hire(call, i, HIRED[k.kind](h)); if (p) k.men.push(p); } }
    else if (k.kind === "help") { const T = CBZ.cityMotelNight.take(call.lot); if (T && T.length === 2) { k.men = [T[1]]; k.him = T[0]; const q = N().at(k.r, OUT[0]); T[1].pos.x = q.x; T[1].pos.z = q.z; } }
    if (!k.men.length && !k.watch) return false;
    K = k;
    // not your door, and you stand outside it: they come from somewhere you do not see and walk up
    if (k.watch) phase("come");
    return true;
  }
  /* to the yard before the door (r2): each put down where nobody sees him, near if there is such a place, at the edge of
     the dark if there is none, and then the way anybody walks (city/errand.js) */
  function come() {
    const ask = K.kind === "askers", r2 = ask ? neighbour() : K.r, n = ask ? 2 : 1; if (!r2) { done("no room"); return; }
    if (K.men.length < n) { const q = comesFrom(r2), p = q && hire({ rec: K.r }, K.men.length, HIRED[K.kind](K.h), q); if (p) K.men.push(p); }
    let here = 0;
    K.men.forEach(function (p, i) {
      const q = N().at(r2, [2.6 + i * 1.2, 11.5]), d = hyp(p.pos, q); if (d < 1.6 || d < 14 && hyp(p.pos, r2) < 12) here++;
      if (d > 14 && CBZ.cityErrand) { p.moveOrder = null; CBZ.cityErrand.go(p, q.x, q.z); } else N().move(p, q, 1.7, null);
    });
    if (K.men.length && here === K.men.length && (here === n || K.t > 40) || K.t > 120) { if (K.men.length) phase(ask ? "next" : "wait"); else done("no room"); }
  }
  function comesFrom(r) {
    const A = CBZ.city && CBZ.city.arena, V = CBZ.cityNav, gy = r.gy || 0, late = K.t > 6; let last = null;
    for (const d of late ? [16, 26, 38, 52, 68, 84] : [16, 26, 38, 52]) for (let i = 0; i < 9; i++) {
      const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.33, q = N().at(r, [Math.sin(a) * d, 4 + Math.cos(a) * d]); q.y = A && A.groundHeightAt ? +A.groundHeightAt(q.x, q.z) || 0 : gy;
      if (Math.abs(q.y - gy) > 3 || V && V.indoorLotAt && V.indoorLotAt(q.x, q.z)) continue;
      if (!CBZ.npcMintSafe || CBZ.npcMintSafe(q.x, q.z)) return q;
      last = q;
    }
    return K.t > 30 ? last : null;
  }

  // ---- small things
  function go(p, r, q, v, face) { const w = N().at(r, q); if (K.cops) { stand(p, w, face); return hyp(p.pos, w); } return N().move(p, w, v, face); }
  // one place after the other: [[room, place], ...]; how far he still is from the last
  function route(p, key, way, v, face) {
    const L = K.legs || (K.legs = {}); let i = L[key] || 0; const d = go(p, way[i][0], way[i][1], v, i === way.length - 1 ? face : null);
    if (d < 0.5 && i < way.length - 1) L[key] = ++i;
    return i === way.length - 1 ? d : 99;
  }
  function lead() { return K.men[0]; }
  function speak(p, line, soft) { K.log.push(K.kind + ": " + line); N().speak(p, line, !soft); }
  function phase(ph) { K.ph = ph; K.t = 0; K.log.push("[" + ph + "]"); }
  function rap(vol) { if (CBZ.sfxAt) CBZ.sfxAt("hit", K.d.x, K.d.z, { volume: vol || 0.5 }); }
  function youIn() { const P = CBZ.player; return !!(P && P.pos && !P.dead && N().inRoom(K.r, P.pos)); }
  function sees(p) {
    const P = CBZ.player; if (!P || P.dead || !P.pos || p.dead) return false;
    const dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 7 || Math.abs((P.pos.y || 0) - (p.pos.y || 0)) > 2) return false;
    const yaw = p.group ? p.group.rotation.y : p.yaw || 0; if (d > 0.8 && (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d < 0.5) return false;       // (it is dark in there, and he looks where he walks)
    return !(CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, P.pos.x, P.pos.z, (p.pos.y || 0) + 1.5, { skip: K.d.col }));
  }
  function letAll(run, keep) {
    for (const p of K.men) {
      if (keep && keep.indexOf(p) >= 0) { N().letGo(p); continue; }        // (he is not finished with you)
      if (K.cops) { if (CBZ.cityPostRelease) { try { CBZ.cityPostRelease(p, "motel"); } catch (e) {} } p._post = null; if (!(g.wanted | 0)) p.giveUp = true; continue; }
      N().letGo(p); if (!p.dead && !p.rage && (K.hired || run) && CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(p, { tag: "motel-caller", run: !!run }); } catch (e) {} }
    }
    if (K.him && K.men.indexOf(K.him) < 0) N().letGo(K.him);
  }
  function done(why, run, keep) { K.log.push("[over: " + why + "]"); letAll(run, keep); const k = K; LAST_CALL = { kind: k.kind, why: why, log: k.log }; K = null; if (k.r.flat && CBZ.cityNeighbours) CBZ.cityNeighbours.after(k.lot, k.kind, why, k.told); if (k.onEnd) k.onEnd(why, k.men.slice(), k.prey || null); }
  let LAST_CALL = null;
  function fight(why) { const men = K.men.slice(), pa = you(); if (K.him && men.indexOf(K.him) < 0) men.push(K.him); done(why, false, men); for (const p of men) if (p && !p.dead) { if (CBZ.actorHolster && p._holstered) { try { CBZ.actorHolster(p, false); } catch (e) {} } p.controlled = false; p.moveOrder = null; p.rage = pa; p.state = "fight"; } }
  function threat(p, kind, lines, take) {
    done(kind === "rob" ? "he wants money" : "words at the door", false, [p]);
    if (CBZ.cityLadder) CBZ.cityLadder.begin(p, kind, { take: take, patience: [kind === "rob" ? 30 : 8, 6, 4], leaveR: 0, lines: lines, inside: kind === "turf" ? function () { return hyp(p.pos, CBZ.player.pos) < 6; } : undefined, onAct: kind === "turf" ? function () { p.rage = you(); p.state = "fight"; return true; } : undefined });
  }

  /* ---- the door is open, or they have you: what each of them came for */
  function found(p) {
    if (K.kind === "police") {
      if (K.about) { if (!(g.wanted | 0)) CBZ.cityMissed.accuse(CBZ.cityMissed.charge(K.about), p.pos); CBZ.cityMissed.cleared(K.about); }
      speak(p, "Hands! Let me see your hands!"); done("they have you"); return; }        // (with stars on you an officer without a post arrests you: city/police.js)
    if (K.kind === "hunters") { if (K.gang) fight("they have you"); else threat(p, "rob", { demand: ["Give it back."], warn: ["I know it was you."], show: ["Last chance."] }, Math.min(g.cash | 0, Math.max(40, Math.round((g.cash | 0) * 0.5)))); return; }
    if (K.kind === "thief") {
      if (p.armed && K.h < 0.3 && (g.cash | 0) > 0) { threat(p, "rob", { demand: ["Easy. The money, and I'm gone."], warn: ["Don't make me."], show: ["The money. Now."] }, Math.min(g.cash | 0, 300)); return; }
      speak(p, youIn() ? "They said it was empty!" : "Wrong door. That's all. Wrong door."); done("he runs", true); return;
    }
    if (K.kind === "askers") { speak(p, K.told === false ? "Nobody here, he says." : "Not him."); toNext(); }
  }
  // the player opened it himself
  function answered() {
    if (K.kind === "help") { speak(lead(), "Shut it. Please, shut it."); phase("shelter"); return; }
    if (K.kind === "askers") { if (K.told == null) { speak(lead(), "Which room is he in?"); phase("talk"); } return; }
    if (K.kind === "police" && !(g.wanted | 0) && !K.about) { speak(lead(), "Wrong room. Go back to bed."); done("the wrong man"); return; }
    if (sees(lead())) found(lead()); else phase("in");
  }
  // nobody said anything
  function silent() {
    if (K.kind === "help") { phase("fetched"); return; }
    const loud = CBZ.nightRadio && CBZ.nightRadio.on(K.r); if (K.heard) speak(lead(), loud ? "I can hear your radio." : "It just went off. Somebody is in there.");
    if (K.kind === "askers" && !K.heard && K.h < 0.5) { speak(lead(), "He's next door, then."); toNext(); return; }
    phase("force");
  }

  /* ---- the men who look for him next door */
  function neighbour() { const M = CBZ.cityMotelNight.placeOf(K.lot); return M && M.next ? M.next : null; }
  function toNext() {
    const r2 = neighbour(), T = CBZ.cityMotelNight.tonight(K.lot); if (!r2 || !T || T.gone) { done("he is gone"); return; }
    K.kicks = 0; K.next = 0; phase("next");
  }
  function next(dt) {
    const r2 = neighbour(), M = K.men; if (!r2) { done("no room"); return; }
    let there = 0; for (let i = 0; i < M.length; i++) if (go(M[i], r2, (r2.out || OUT)[i], 1.7, Math.atan2(-r2.nx, -r2.nz)) < 0.9) there++;
    if (there < 1 && K.t < 14) return;
    if ((K.next -= dt) > 0) return; K.next = 1.4; K.kicks++;
    if (K.kicks < 2) { boot(r2.door, lead(), false); return; }
    boot(r2.door, lead(), true, function () { r2.door.forced = true; N().swing(r2, true); }); const H = CBZ.cityMotelNight.take(K.lot) || [], him = H[0], a = lead(); K.prey = him || null; phase("reckon");
    speak(a, "There you are."); if (!him) return;
    for (const p of M) { if (CBZ.actorHolster) { try { CBZ.actorHolster(p, false); } catch (e) {} } p.controlled = false; p.moveOrder = null; p.rage = him; p.state = "fight"; }
    if (CBZ.actorHolster && him.armed) { try { CBZ.actorHolster(him, false); } catch (e) {} }
    him.controlled = false; him.moveOrder = null; if (him.armed) { him.rage = a; him.state = "fight"; } else him.state = "flee";
  }
  function reckon() {
    const H = K.prey, up = K.men.filter(function (p) { return !p.dead && !(p.ko > 0); });
    if (!up.length) { done("he is still there"); return; }
    if (H && !H.dead && !(H.ko > 0) && K.t < 25 && hyp(H.pos, K.d) < 45) return;
    const got = CBZ.cityMotelNight.takeBag(K.lot, up[0]); for (const p of up) { p.rage = null; p.state = "walk"; }
    speak(up[0], got ? "Got it. Go." : "That's him. Go."); done(got ? "they have the bag" : "they have him", true);
  }

  /* ---- the woman next door */
  function shelter(dt) {
    const w = lead(), him = K.him, r = K.r;
    // in, and through to the bathroom (in a flat: the way there is, city/pednav.js)
    if (!r.flat) route(w, "her", [[r, SILL], [r, BATH], [r, TUB]], 2.4, Math.atan2(r.nz, -r.nx));
    else if (!K.herIn) K.herIn = go(w, r, r.sill, 2.4, null) < 0.5;
    else { const q = N().at(r, r.look[r.look.length - 1]); if (hyp(w.pos, q) > 1 && CBZ.cityErrand) { w.moveOrder = null; CBZ.cityErrand.go(w, q.x, q.z); } else N().move(w, w.pos, 0, Math.atan2(r.nx, r.nz)); }
    if (!him || him.dead || him.ko > 0) { thanks(w); return; }
    if (K.t < 7) return;
    // out of his own door and along the walk
    const r2 = neighbour(); if (r2) N().swing(r2, true);
    if (route(him, "him", (r2 ? [[r2, r2.sill || SILL], [r2, (r2.out || OUT)[0]]] : []).concat([[r, K.out[0]]]), 1.8, Math.atan2(-r.nx, -r.nz)) > 0.6 && K.t < 18) return;
    if (K.d.open) { speak(him, "Where is she?"); const h = him, wo = w; threat(h, "turf", { demand: ["Send her out."], warn: ["This is not your business."], show: ["Move."] }); N().letGo(wo); return; }
    if ((K.next -= dt) > 0) return; K.next = KNOCK;
    if (K.turn < SAY.him.length) { K.raps = 3; speak(him, SAY.him[K.turn++]); return; }
    speak(him, "Keep her, then."); N().letGo(him); if (CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(him, { tag: "motel-caller" }); } catch (e) {} } K.him = null;
  }
  function thanks(w) { speak(w, "Thank you. I've got a sister in town.", true); N().swing(K.r, true); K.him = null; done("she got away", true); }
  function fetched() {
    const r2 = neighbour(), w = lead(); if (!r2) { done("they went back"); return; }
    // he comes out for her, and they go back in
    const O = r2.out || OUT, IN = r2.sill || SILL, RM = r2.room || ROOM;
    N().swing(r2, true); const a = route(K.him, "him", [[r2, IN], [r2, O[0]], [r2, O[1]]], 1.6, Math.atan2(r2.nz, -r2.nx)); if (a > 1 && K.t < 9 && !K.told) return;
    if (!K.told) { K.told = true; K.t = 0; speak(K.him, "Get inside. Now."); }
    const b = route(w, "her", [[r2, O[0]], [r2, IN], [r2, r2.via || RM]], 1.2, null); const c = b < 9 ? route(K.him, "back", [[r2, O[0]], [r2, IN]], 1.2, null) : 99;
    if ((b < 0.6 && c < 0.6) || K.t > 16) { N().swing(r2, false); const T = [K.him, w]; K.him = null; K.men = []; const lot = K.lot; done("they went back"); CBZ.cityMotelNight.back(lot, T); }
  }

  /* ---- five times a second */
  function step(dt) {
    const r = K.r, d = K.d, P = CBZ.player, a = lead(), face = Math.atan2(-r.nx, -r.nz); K.t += dt;
    if (!P || P.dead || !P.pos || hyp(P.pos, r) > (K.watch ? 90 : 60)) { done("you are gone"); return; }
    if (K.raps > 0) { K.raps--; rap(0.5); }
    // (you stand between them and his door: they look at you before they go on)
    if (K.watch && K.ph === "next" && !K.said && hyp(P.pos, a.pos) < 3.2 && (K.stare = (K.stare || 0) + dt) < 9) { for (const p of K.men) N().move(p, p.pos, 0, Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z)); if (!K.asked) { K.asked = true; speak(a, "Not you we came for. Step aside."); } return; }
    if (K.ph !== "reckon") {
      // somebody was hit, or runs: this is over and it is a fight
      const hurt = K.men.concat(K.him || []).filter(function (p) { return p.dead || p.ko > 0 || p.rage || p.surrender || (!K.cops && (p.state === "fight" || p.state === "flee")); })[0];
      if (hurt) { if (K.kind === "thief" || K.kind === "help" || K.kind === "police") done("it came to blows", K.kind === "thief"); else fight("it came to blows"); return; }
    }
    if (K.ph === "reckon") { reckon(); return; }
    if (K.ph === "come") { come(); return; }
    if (K.ph === "next") { next(dt); return; }
    if (K.ph === "shelter") { shelter(dt); return; }
    if (K.ph === "fetched") { fetched(); return; }
    if (K.back) go(K.back, r, r.back || BACK, 1.4, r.back ? r.backFace : Math.atan2(-r.nz, r.nx) + (r.nx ? 0.3 : -0.3));
    if (d.street && !d.open) d.street.noAuto = true;          // (it opens when you open it, not because you stand behind it)
    if (K.ph !== "in") for (let i = 0; i < K.men.length; i++) if (K.men[i] !== K.back) go(K.men[i], r, K.out[i % 3], 1.4, K.ph === "pick" && K.t % 3.2 > 2.3 ? face + Math.PI : face);      // (a man at a lock looks over his shoulder)

    if (K.ph === "wait") { if (K.t >= K.wait) phase(K.kind === "thief" ? "pick" : "knock"); return; }
    // you came out to them, or they see you outside
    if (!youIn() && K.kind !== "help" && K.kind !== "askers" && K.men.some(sees)) { found(K.men.filter(sees)[0]); return; }
    if (K.ph === "knock") {
      if (d.open) { answered(); return; }
      if ((K.next -= dt) > 0) return;
      if (K.n >= LAST) { silent(); return; }
      if (!K.n) K.heard = !!(CBZ.nightRadio && CBZ.nightRadio.on(K.r)); K.next = KNOCK; K.raps = K.kind === "help" ? 2 : 4; speak(a, K.lines[K.n++], K.kind === "help"); return;
    }
    if (K.ph === "talk") { if (K.t > 12) toNext(); return; }
    if (K.ph === "pick") {
      if (d.open) { found(a); return; }
      if ((K.next -= dt) <= 0) { K.next = 1.1; if (CBZ.sfxAt) CBZ.sfxAt("switch", d.x, d.z, { volume: 0.5 }); }
      const lv = level(); if (lv > 1 ? K.t > 10 : false) { done("the lock held"); return; }
      if (K.t > (lv ? 20 : 9)) { force(); phase("in"); }
      return;
    }
    if (K.ph === "force") {
      if (d.open) { answered(); return; }
      if ((K.next -= dt) > 0) return; K.next = 1.4; K.kicks++;
      const lv = level(), need = r.flat ? [3, 6, 16][lv] : d.thin ? 2 : d.chain ? 6 : 3; if (K.cops && r.flat) K.kicks++;        // (they brought a ram)
      if (lv > 1 && !K.cops && K.kicks >= 8) { speak(a, "It's steel. Leave it."); done("the door held"); return; }
      // somebody lives beside you, and he hears it
      if (r.flat && !K.cops && !K.heard && K.kicks >= 2) { K.heard = true; const n = CBZ.cityNeighbours && CBZ.cityNeighbours.hears(K.lot); if (n) { if (n.ped) speak(n.ped, "I've called the police! They're coming!"); else if (CBZ.city && CBZ.city.note) CBZ.city.note((n.name || "Somebody") + ", through the wall: \u201cI've called the police!\u201d", 3); speak(a, "Go. Go!"); done("a neighbour called the police", true); return; } }
      if (K.kicks >= need) { K.next = 9; const k0 = K; boot(d, a, true, function () { if (K === k0) { force(); phase("in"); } }); }
      else boot(d, a, false);
      return;
    }
    if (K.ph === "in") { if (r.flat) search(a, dt); else inside(a, dt); }
  }
  /* he comes in: to the middle of the room, looks ahead, then round, then the bathroom. The other stays in the doorway */
  const level = function () { return K.r.flat && CBZ.cityHomeDoor ? CBZ.cityHomeDoor.level(K.lot) : 0; };
  // his boot on the door (city/interior_programs.js cityUnitDoors.kick); a door that is not one of those is only heard
  function boot(d, who, gives, then) { const U = CBZ.cityUnitDoors; if (U && U.kick && d && (d.mesh || d.leaf) && !d.open && who) { U.kick(d, who, gives, then); return; } const q = d && d.street, BD = CBZ.bodyDoors; if (q && q.pivot && !q.open && who && BD && BD.kick) { BD.kick(who, q, gives, then); return; }
    if (CBZ.sfxAt) CBZ.sfxAt("punch", d.x, d.z, { volume: 1 }); if (then) then(); }
  function force() { K.d.forced = true; K.d.forcedNight = nightNo(); N().swing(K.r, true); if (K.r.flat && CBZ.cityHomeDoor) CBZ.cityHomeDoor.broken(K.lot); }
  /* a flat has rooms: he goes from one to the next the way anybody walks there (city/pednav.js), stops in each and looks round.
     The other one stands in the doorway */
  // you are in the wardrobe, or under the bed (city/hiding.js): does he think of it
  function peek(a, dt) {
    const H = CBZ.hiding; if (!H || !H.in()) return "";
    return H.look(a, K.kind, function (p, w) { if (K.cops) stand(p, w, null, true); else if (K.r.flat && CBZ.cityErrand) { p.moveOrder = null; CBZ.cityErrand.go(p, w.x, w.z); } else N().move(p, w, 1.7, null); }, dt);
  }
  function search(a, dt) {
    const r = K.r, L = K.legs || (K.legs = { i: -1, t: 0, at: false }), into = Math.atan2(-r.nx, -r.nz);
    for (let i = 1; i < K.men.length; i++) if (K.men[i] !== K.back) go(K.men[i], r, K.t < 3 ? K.out[i % 3] : [0, 0.35], 1.4, into);
    for (const p of K.men) if (sees(p)) { found(p); return; }
    const h = L.i >= 0 || K.t > 2 ? peek(a, dt) : ""; if (h) { if (h === "found") found(a); return; }
    L.t += dt; const q = L.i < 0 ? K.sill : r.look[L.i];
    if (!q && r.up && youIn() && (CBZ.player.pos.y || 0) > r.gy + 1.8) {
      // nobody down here, and a board creaks overhead
      if (K.kind === "thief") { speak(a, "Somebody's up there."); done("he runs", true); return; }
      speak(a, K.cops ? "He's upstairs!" : "He's upstairs. Go!"); if (K.cops) done("they have you"); else if (K.gang) fight("they have you"); else found(a); return;
    }
    if (!q) { if (K.kind === "thief") done("he found nothing"); else { speak(a, "Nobody. He's gone."); done("they found nobody"); } return; }
    const w = N().at(r, q), d = hyp(a.pos, w);
    if (L.at) { if (K.cops) stand(a, a.pos, into + L.t * 2.6); else N().move(a, a.pos, 0, into + L.t * 2.6); if (L.t > 1.6) { L.i++; L.t = 0; L.at = false; } return; }
    if (d < 1.1 || L.t > 7) { L.at = L.i >= 0; if (!L.at) L.i = 0; L.t = 0; return; }
    if (K.cops && L.i >= 0) stand(a, w, null, true); else if (L.i < 0 || !CBZ.cityErrand) go(a, r, q, 2, null); else { a.moveOrder = null; CBZ.cityErrand.go(a, w.x, w.z); }
  }
  function inside(a, dt) {
    const h = K.t > 1.6 ? peek(a, dt) : ""; if (h) { K.t -= dt; if (h === "found") found(a); return; }
    const r = K.r, into = Math.atan2(-r.nx, -r.nz), t = K.t, thief = K.kind === "thief", v = thief ? 1.1 : 2.2;
    const leg = t < 1.6 ? [SILL, into] : t < 3.4 ? [ROOM, into] : t < 5.2 ? [thief ? BED : ROOM, into + Math.PI] : t < 7 ? [DEEP, into] : t < 9 ? [BATH, Math.atan2(-r.nz, r.nx)] : null;
    for (let i = 1; i < K.men.length; i++) if (K.men[i] !== K.back) go(K.men[i], r, t < 3 ? OUT[i % 3] : [1.45, 4.25], 1.4, into);
    if (leg) { go(a, r, leg[0], v, leg[1]); for (const p of K.men) if (sees(p)) { found(p); return; } return; }
    if (K.kind === "askers") { speak(a, "Nobody. Next door, then."); toNext(); return; }
    if (thief) { done("he found nothing"); return; }
    speak(a, "He's out the back."); done("they found nobody");
  }

  function asks(d) { return !!(K && d && d === K.d && K.kind === "askers" && K.told == null && (K.ph === "knock" && K.n > 0 || K.ph === "talk" || K.ph === "force")); }
  function answer(tell) {
    if (!K || K.kind !== "askers" || K.told != null) return false;
    K.told = !!tell; const a = lead();
    if (tell) { speak(a, "Next door. Go back to sleep."); toNext(); return true; }
    if (K.h < 0.6) { speak(a, "Then you saw nobody. Us neither."); done("they believed you"); return true; }
    speak(a, "Then you won't mind if we look."); phase(K.d.open ? "in" : "force"); return true;
  }

  /* whose motel it is. What a gun in your hand, your name and your people are worth
     to two men who did not come for you */
  function away() {
    if (!K || !K.watch || K.said || K.ph === "reckon" || !K.men.length) return false;
    K.said = true; const a = lead(), P = CBZ.player, gun = !!(CBZ.cityHasGun && CBZ.cityHasGun() && !g.cityHolstered), name = Math.min(1, (g.respect || 0) / 200);
    let crew = 0; const L = CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() || [] : []; for (const m of L) if (m && !m.dead && m.pos && hyp(m.pos, P.pos) < 14) crew++;
    if (K.kind === "thief") { speak(a, "All right! I'm going!"); done("he runs", true); return true; }
    if (0.3 + (gun ? 0.25 : 0) + name * 0.3 + Math.min(0.4, crew * 0.2) > K.h) { speak(a, "We didn't know it was yours."); done("they left"); return true; }
    speak(a, "Then he's your problem too."); fight("it came to blows"); return false;
  }

  let acc = 0;
  CBZ.onUpdate(39.36, function (dt) {
    if (!K) return;
    if (g.mode !== "city" || g.state !== "playing") { K = null; return; }
    if ((acc += dt || 0.016) < 0.2) return; const s = acc; acc = 0; step(s);
  });
  CBZ.cityMotelCaller = { plan: plan, start: start, asks: asks, answer: answer, away: away, at: function (d) { return !!(K && d && d === K.d && !d.open && K.ph !== "wait" && K.ph !== "next" && K.ph !== "reckon"); }, live: function () { return K; }, drop: function () { if (K) { K.onEnd = null; done("called off", true); } }, last: function () { return LAST_CALL; } };
})();

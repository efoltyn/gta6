/* ============================================================
   city/chase.js — SOMEBODY ROBBED A SHOP, AND HE IS GETTING AWAY.

   Owner (2026-12-21): "think about what makes Gang City great, which is the
   ability to extort businesses, steal stuff from businesses, go chase down
   people who stole from a business that you're extorting."

   There were two robbers in the city and neither could be chased. A rival
   crew's man (city/racket.js) walked to the counter, was handed the drawer,
   and strolled home at a walk; the street director's robber
   (city/scenedirector.js) fired a shot, took nothing, and ran from a point.
   This file is the one robbery a person commits, whoever sent him:

     CASE    he walks to the shop and in at the door
     HOLD    a gun on the keeper, whose hands go up, while the drawer empties:
             real money, out of the shop's own balance (CBZ.cityTill.take), and
             the envelope the keeper had put by for you with it
             (CBZ.cityRacketEnvelopeTaken)
     RUN     the owner calls you: who, where, which way. He runs like a person:
             he has somewhere to be (his car, a motel room, a crew house, the
             road out of town), he looks back, he runs himself out of breath
     CAR     his own car, parked round the corner; he leaves it when it is
             wrecked, boxed in, or he is where he was going
     HIDE    a let room at a motel (city/motel.js), door shut behind him. The
             clerk knows which one. He sits tight, then slips away
     CORNER  no way on and you on top of him: a man with a gun and the nerve
             fights; anybody else puts his hands up, and the money is yours to
             take off him
     and the end of it is one of: down or caught (the cash is on his body, in
     his pocket, or in your hand), taken by the LAW (and
     the shop has its money back), or GONE, and the money with him.

   WHAT YOU DO WITH IT IS YOURS TO DECIDE. The money you took off him is known
   for what it is (CBZ.cityThief.recovered()): hand it back over the counter
   and that owner is yours; keep it, and he hears about it.

   He is a body on the city's own roster, walked by the city's own navigator:
   ped.controlled with _navOk (city/pednav.js routes him round walls and
   through doors), his target and his gait written here, nothing else about him
   replaced. In a fight or with his hands up he is handed back to his own brain.

   API  CBZ.cityThief.start(lot, { ped, gang, home, by }) -> run | null
        CBZ.cityThief.live()        the runs that are on now
        CBZ.cityThief.recovered()   [{ lot, amt, day }]: a shop's money you hold
        CBZ.cityThief.giveBack(lot) hand it over the counter -> dollars
        CBZ.cityThief.near(lot)     a run whose thief is holed up in this motel
   Flag: CONFIG.THIEF_RUNS (?cfg_THIEF_RUNS=0).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.THIEF_RUNS == null) CFG.THIEF_RUNS = true;

  // seconds and metres, in one place
  const T = {
    WALK_MAX: 45, HOLD: [2.6, 4.2], SPRINT: 14, SPRINT_K: 1, WIND_K: 0.72,     // he can sprint this long, then this much slower
    SEES: 32, LOSE_R: 130, LOSE_T: 16, CORNER_R: 3.4, HIDE_T: [95, 150], CAR_R: 55, OFF_ROAD: 9, HOLE_R: 420, MAX_T: 260,
  };
  let _st = null, _s = 0x51f3;
  function rng() { if (!_st && CBZ.seedStream) { try { _st = CBZ.seedStream("thief"); } catch (e) {} } if (_st) return _st(); _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  const pick = function (a) { return a[(rng() * a.length) | 0]; };
  const span = function (a) { return a[0] + rng() * (a[1] - a[0]); };
  const hyp = function (ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); };
  function on() { return CFG.THIEF_RUNS !== false && g && g.mode === "city"; }
  function arena() { return (CBZ.city && CBZ.city.arena) || null; }
  function P() { return CBZ.player; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function dayNow() { try { return (CBZ.worldDay ? CBZ.worldDay() : CBZ.paceDay ? CBZ.paceDay() : 0) | 0; } catch (e) { return 0; } }
  function money(n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); }
  function say(p, line, secs) { if (p && !p.dead && CBZ.citySay) { try { CBZ.citySay(p, line, "#ffd9a8", secs || 2.4); } catch (e) {} } }
  function shopName(lot) { return (lot.building && lot.building.name) || "the shop"; }
  function compass(dx, dz) { return ["south", "southeast", "east", "northeast", "north", "northwest", "west", "southwest"][Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) & 7]; }

  const RUNS = [], WON = [];

  /* ---- who does it ---------------------------------------------------------
     Somebody off the street who would: hard up, bold, on his own. Never a
     child, a crew's man (he has his own reasons), anybody posted, hired, wanted
     or in the middle of something. */
  const E = function () { return CBZ.cityErrand; };
  const fit = function (p) { return E().fit(p) && !p._thief; };
  function cast(lot, r) {
    let best = null, bs = -Infinity;
    const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!fit(p)) continue;
      const d = hyp(p.pos.x, p.pos.z, lot.cx, lot.cz);
      if (d > (r || 75) || d < 9) continue;
      const s = (p.aggr || 0) * 2 - (p.wealth || 0.4) * 1.5 - d * 0.008 + rng() * 0.4;
      if (s > bs) { bs = s; best = p; }
    }
    return best;
  }

  /* ---- where he is going ---------------------------------------------------- */
  function carFor(ped) {
    let best = null, bd = T.CAR_R;
    for (const c of CBZ.cityCars || []) {
      if (!c || c.dead || c.player || c.ai || c.npcDriver || c.owned || c._cineLocked || c._raceCar || c.airClass || c.aircraft || !c.pos || Math.abs(c.v || 0) > 0.3) continue;
      if (CBZ.isMarineHull && CBZ.isMarineHull(c)) continue;
      if (CBZ.roadSegmentAt && !CBZ.roadSegmentAt(c.pos.x, c.pos.z, T.OFF_ROAD)) continue;
      const d = hyp(c.pos.x, c.pos.z, ped.pos.x, ped.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function motelFor(x, z, far) {
    let best = null, bd = T.HOLE_R;
    const L = CBZ.cityMotels ? CBZ.cityMotels() : [];
    for (const m of L) {
      if (!m.M) continue;
      const d = hyp(m.lot.cx, m.lot.cz, x, z);
      if (d < (far || 26) || d > bd) continue;
      const r = CBZ.cityMotelRoomFree ? CBZ.cityMotelRoomFree(m.lot) : null;
      if (r && r.door) { bd = d; best = { lot: m.lot, room: r }; }
    }
    return best;
  }
  // the road out: the way from the shop that has you least in it
  function roadOut(run) {
    const p = run.ped.pos, you = P() && P().pos, a0 = you ? Math.atan2(p.x - you.x, p.z - you.z) : rng() * 6.28;
    const A = arena();
    for (let k = 0; k < 7; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55, q = { x: p.x + Math.sin(a) * 150, z: p.z + Math.cos(a) * 150 };
      if (CBZ.cityWaterAt && CBZ.cityWaterAt(q.x, q.z)) continue;
      if (A && A.clampToCity) { try { A.clampToCity(q, 4); } catch (e) {} }
      // (a corner of the street there, not whatever house stands on the spot)
      const it = A && A.nearestIntersection && A.xLines && q.x > A.minX && q.x < A.maxX && q.z > A.minZ && q.z < A.maxZ ? A.nearestIntersection(q.x, q.z) : null;
      if (it && it.x != null) { const hx = (it.hx || 7) + 1, hz = (it.hz || 7) + 1; q.x = it.x + (q.x < it.x && it.x - hx > A.minX ? -hx : hx); q.z = it.z + (q.z < it.z && it.z - hz > A.minZ ? -hz : hz); }
      if (hyp(q.x, q.z, p.x, p.z) > 60) return q;
    }
    return { x: p.x + Math.sin(a0) * 80, z: p.z + Math.cos(a0) * 80 };
  }
  function plan(run) {
    const p = run.ped.pos;
    if (run.home) return { kind: "home", x: run.home.x, z: run.home.z };
    const c = !run.car && !run.dumped ? carFor(run.ped) : null;
    if (c && rng() < 0.6) return toCar(c);
    const m = motelFor(p.x, p.z);
    if (m && !run.hid && rng() < 0.75) return { kind: "motel", lot: m.lot, room: m.room, x: m.room.walk.x, z: m.room.walk.z };
    return away(run);
  }
  /* AT THE DOOR, not at the middle of a solid car: the navigator keeps a man off
     whatever he is sent into, so he circled it at four metres and never got in.
     The driver's door, or the other side if a wall stands against that one. */
  function toCar(c) {
    const S = CBZ.carSeats, d = S && S.of && S.of(c) && (S.of(c).doors || []).filter(function (q) { return q.seats.indexOf("driver") >= 0; })[0];
    const h = c.heading || 0, lx = d ? Math.abs(d.x) + 0.6 : 1.6, lz = d ? d.zc : 0.2, side = d ? d.side || 1 : 1;
    const at = function (s) { return { x: c.pos.x + s * lx * Math.cos(h) + lz * Math.sin(h), z: c.pos.z - s * lx * Math.sin(h) + lz * Math.cos(h) }; };
    const shut = function (q) { return (CBZ.colliders || []).some(function (b) { return b.minX < q.x + 0.3 && b.maxX > q.x - 0.3 && b.minZ < q.z + 0.3 && b.maxZ > q.z - 0.3 && (b.y1 == null || b.y1 > 0.5) && !(b.y0 > 1.8) && b.veh !== c.group; }); };
    const a = at(side), q = shut(a) && !shut(at(-side)) ? at(-side) : a;
    return { kind: "car", car: c, x: q.x, z: q.z };
  }
  function away(run) { const q = roadOut(run); return { kind: "road", x: q.x, z: q.z }; }

  /* ---- moving him: city/errand.js walks him; a runner's gait is "flee" ------- */
  function hold(p) { E().hold(p); p.surrender = false; }
  function go(p, x, z, gait) { p.surrender = false; E().go(p, x, z, gait !== "walk"); }
  function through(p, q, v, w) { p.surrender = false; E().through(p, q, v || 2.2, w); }
  function stand(p) { E().stand(p); }
  function release(run) {
    const p = run.ped;
    if (p) { E().free(p); if (run.base != null) p.baseSpeed = run.base; run.base = null; p._thief = null; }
    if (run.room && run.roomLot && CBZ.cityMotelHold) CBZ.cityMotelHold(run.roomLot, run.room.label, null);
  }
  function seesYou(run) {
    const you = P(), p = run.ped;
    if (!you || you.dead || !you.pos) return false;
    const d = hyp(you.pos.x, you.pos.z, p.pos.x, p.pos.z);
    if (d > T.SEES) return false;
    return d < 7 || !CBZ.clearLineOfFire || CBZ.clearLineOfFire(p.pos.x, (p.pos.y || 0) + 1.5, p.pos.z, you.pos.x, (you.pos.y || 0) + 1.3, you.pos.z);
  }
  function dist(run) { const you = P(); return you && you.pos ? hyp(you.pos.x, you.pos.z, run.ped.pos.x, run.ped.pos.z) : Infinity; }

  /* ---- the call ------------------------------------------------------------- */
  function looks(p) { return p.gender === "f" || p.female ? "a woman" : "a man"; }
  function where(run) { return "heading " + compass(run.plan.x - run.ped.pos.x, run.plan.z - run.ped.pos.z) + (run.plan.kind === "car" ? " to a car" : run.car ? " in a car" : " on foot"); }
  /* THE PIN IS PUT DOWN ONCE AND MOVED. Setting a waypoint says so on the
     screen and lays a route; doing that every second he ran flashed "Waypoint
     set" the whole way down the street. After the first it is only slid along,
     and if you have put a pin of your own down since, that one is left alone. */
  function mark(run, exact, fresh) {
    const F = CBZ.fullMap; if (!F || !F.setWaypoint || !run.mine) return;
    const at = exact ? run.ped.pos : run.last, now = F.waypoint ? F.waypoint("city") : null;
    if (run.pin && !fresh) {
      if (now !== run.pin) return;
      run.pin.x = at.x; run.pin.z = at.z; run.pin.label = exact ? "Thief" : "Thief, last seen";
      return;
    }
    try { run.pin = F.setWaypoint(at.x, at.z, exact ? "Thief" : "Thief, last seen", { exact: true }) || { x: at.x, z: at.z }; } catch (e) {}
  }
  function call(run) {
    if (!run.mine || !CBZ.city || !CBZ.city.note) return;
    const who = run.gang ? "One of the " + (run.gang.name || "crew") : cap(looks(run.ped)) + " with a gun";
    CBZ.city.note(who + " just took " + money(run.loot) + " out of my drawer" + (run.envelope > 0 ? ", " + money(run.envelope) + " of it yours" : "") + ". " + cap(where(run)) + ".", 5,
      { from: (CBZ.cityRacketOwnerName ? CBZ.cityRacketOwnerName(run.lot) : "The owner") + " · " + shopName(run.lot), app: "biz", urgent: true });
    mark(run, true);
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ---- start ----------------------------------------------------------------- */
  function start(lot, o) {
    o = o || {};
    if (!on() || !E() || !lot || !lot.building || lot.demolished || !(CBZ.cityTill && CBZ.cityTill.points(lot).indexOf("register") >= 0)) return null;
    if (RUNS.some(function (r) { return r.lot === lot || (o.ped && r.ped === o.ped); }) || RUNS.length >= 2) return null;
    const way = E().wayIn(lot), ped = o.ped || cast(lot);
    if (!way || !ped) return null;
    const run = { lot: lot, ped: ped, gang: o.gang || null, by: o.by || (o.gang ? o.gang.id : "npc"), home: o.home || null, way: way, phase: "case", t: 0, all: 0, leg: 0,
      loot: 0, envelope: 0, breath: T.SPRINT, base: ped.baseSpeed || 1.7, last: { x: ped.pos.x, z: ped.pos.z }, seenT: 0, lostT: 0, lookT: 2, planT: 0, plan: null, car: null, mine: false, entry: null };
    // (as long as the walk is: with forty-five seconds for any of them four in five never got to the counter)
    run.walkMax = Math.min(170, T.WALK_MAX + hyp(ped.pos.x, ped.pos.z, way.out.x, way.out.z) * 1.5 / Math.max(1, ped.baseSpeed || 1.4));
    ped._thief = run;
    if (!ped.armed) { ped.armed = true; ped.weapon = ped.weapon || "Pistol"; ped.ammo = Math.max(ped.ammo | 0, 12); if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} } }
    ped.nerve = ped.nerve || 0.5;
    go(ped, way.out.x, way.out.z, "walk");
    RUNS.push(run);
    return run;
  }

  /* ---- the counter ------------------------------------------------------------ */
  function empty(run) {
    const lot = run.lot, p = run.ped;
    const r = CBZ.cityTill.take(lot, { point: "register", frac: 0.8 + rng() * 0.2, by: run.gang ? run.gang.name : "thief", rob: true });
    if (CBZ.cityRegisters && CBZ.cityRegisters.popForLot) { try { CBZ.cityRegisters.popForLot(lot); } catch (e) {} }
    run.envelope = CBZ.cityRacketEnvelopeTaken ? (CBZ.cityRacketEnvelopeTaken(lot) | 0) : 0;
    run.loot = ((r && r.taken) | 0) + run.envelope;
    run.had = (p.cash | 0); p.cash = run.had + run.loot; p.robbed = false;
    p._rkLoot = run.loot;
    run.mine = !!(CBZ.cityRacketMine && CBZ.cityRacketMine(lot));
    if (CBZ.cityNpcOffense) { try { CBZ.cityNpcOffense(p, 70, "armed-robbery"); } catch (e) {} }
    if (CBZ.cityAlarm) CBZ.cityAlarm(run.way.door.x, run.way.door.z, 20, 1, p);
    if (CBZ.cityTagWitnesses) { try { CBZ.cityTagWitnesses(run.way.door.x, run.way.door.z, 60, "robbery", p); } catch (e) {} }
    if (lot.building.vendor && CBZ.cityKeeper && CBZ.cityKeeper.robbedBy) CBZ.cityKeeper.robbedBy(lot.building.vendor, p);
    run.plan = plan(run); run.phase = "run"; run.t = 0; run.leg = 0;
    run.last = { x: p.pos.x, z: p.pos.z };
    // the ledger: who, when, how much; the crew that is paid to stop it answers
    if (!(run.loot > 0)) return;                                   // an empty drawer: he runs all the same, and there is nothing to call about
    if (CBZ.cityRacketRobbed) run.entry = CBZ.cityRacketRobbed(lot, run.by, run.loot, p, run.gang) || null;
    call(run);
  }

  /* THE STREET SEES HIM. A man comes out of a shop with a gun in his hand at a run, and the people on the pavement
     (streetlife.js, the card's as well as the near ones) strolled on through him. Those by the door scatter; after
     that whoever he is about to run into gets out of his way, and the gap goes down the street with him. */
  function street(run, r, secs, ax, az) { const C = CBZ.crowds; if (C && C.panic) { try { C.panic(run.ped.pos.x + (ax || 0), run.ped.pos.z + (az || 0), r, { secs: secs }); } catch (e) {} } }

  /* ---- how it ends ------------------------------------------------------------- */
  function end(run, how) {
    const i = RUNS.indexOf(run);
    if (i < 0) return;
    RUNS.splice(i, 1);
    release(run);
    const p = run.ped;
    if (run.car) leaveCar(run);
    run.how = how;
    if (how === "gone" && p) { p.cash = Math.max(0, (p.cash | 0) - onHim(run)); p._rkLoot = 0; }      // spent, stashed, over the county line
    if (how === "law") { p.cash = Math.max(0, (p.cash | 0) - run.loot); p._rkLoot = 0; if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(run.lot, run.loot); }
    if (run.gang && how === "home") { run.gang.treasury = Math.min(8000, (run.gang.treasury || 0) + run.loot); p.cash = Math.max(0, (p.cash | 0) - run.loot); p._rkLoot = 0; }
    if (run.loot > 0 && CBZ.cityRacketChaseOver) { try { CBZ.cityRacketChaseOver(run.lot, how, run.loot, p, run.entry); } catch (e) {} }
    if (run.mine && (how === "gone" || how === "home" || how === "law") && CBZ.fullMap && CBZ.fullMap.clearWaypoint && run.pin && (!CBZ.fullMap.waypoint || CBZ.fullMap.waypoint("city") === run.pin)) { try { CBZ.fullMap.clearWaypoint("city"); } catch (e) {} }
  }
  // what he still has of it, over what was in his pocket when he walked in
  function onHim(run) { return Math.max(0, Math.min(run.loot, (run.ped.cash | 0) - (run.had | 0))); }
  function won(run, n) {
    const L = WON.filter(function (w) { return w.lot === run.lot; })[0];
    if (L) { L.amt += n; L.day = dayNow(); } else WON.push({ lot: run.lot, amt: n, day: dayNow(), mine: run.mine });
  }
  // the money has come off him, and you are the one standing there
  function yours(run) {
    won(run, run.loot);
    if (CBZ.city && CBZ.city.note) CBZ.city.note("That's " + money(run.loot) + " of " + shopName(run.lot) + "'s. Give it back, or keep it.", 4);
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(run.way.out.x, run.way.out.z, shopName(run.lot), { exact: true }); } catch (e) {} }
    end(run, "caught");
  }

  /* ---- the car ------------------------------------------------------------------ */
  function takeCar(run, c) {
    if (!c || c.dead || c.player || c.npcDriver || !CBZ.cityNpcTakeCar) return false;
    release(run); run.ped._thief = run;
    let ok = false;
    try { ok = CBZ.cityNpcTakeCar(run.ped, c, null, { pad: T.OFF_ROAD }); } catch (e) { ok = false; }
    if (!ok) { run.dumped = true; return false; }
    run.car = c; run.phase = "car"; run.t = 0; run.stuck = 0; run.at = { x: c.pos.x, z: c.pos.z };
    const m = motelFor(c.pos.x, c.pos.z, 120), q = m && !run.hid ? { x: m.lot.cx, z: m.lot.cz, m: m } : roadOut(run);
    run.plan = q.m ? { kind: "motel", lot: q.m.lot, room: q.m.room, x: q.m.room.walk.x, z: q.m.room.walk.z } : { kind: "road", x: q.x, z: q.z };
    if (CBZ.cityRouteDrive) CBZ.cityRouteDrive(c, { mode: "goto", goalX: run.plan.x, goalZ: run.plan.z, topV: 17, offRoadTopV: 9, stopDist: 7, allowOffRoad: true });
    return true;
  }
  function leaveCar(run) {
    const c = run.car; run.car = null; run.dumped = true;
    if (!c) return;
    c._routeDrive = null;
    if (c.npcDriver === run.ped && CBZ.cityNpcLeaveCar) { try { CBZ.cityNpcLeaveCar(c); } catch (e) {} }
    if (!c.player) { c.ai = false; c.v = 0; c.abandoned = true; }
  }

  /* ---- hiding, and being found ----------------------------------------------- */
  function doors(run, open) { const D = CBZ.cityUnitDoors, d = run.room && run.room.door; if (D && d && !!d.open !== open) { try { D.setOpen(d, open, "body", run.ped); } catch (e) {} } }
  function corner(run) {
    const p = run.ped;
    run.phase = "corner"; run.t = 0;
    release(run); p._thief = run;
    if (CBZ.cityMotelHold && run.room) CBZ.cityMotelHold(run.roomLot, run.room.label, p);
    run.fights = !!(p.armed && (p.nerve || 0.4) * 0.6 + (p.aggr || 0.4) * 0.6 + (run.gang ? 0.25 : 0) > 0.52 + rng() * 0.3);
    if (run.fights) { p.rage = PA(); p.state = "fight"; p.fear = 0; say(p, pick(["Back off!", "You should've let it go!", "Stay back!"])); }
    else give(run);
  }
  function give(run) {
    const p = run.ped;
    p.controlled = false; p.rage = null;
    if (CBZ.citySurrender) CBZ.citySurrender(p, { hold: 30, pause: 1, fear: 10, toward: PA(), disarm: true, panic: false });
    p.robbable = true; p.robbed = false; run.gaveT = 0; run.fights = false;
    say(p, pick(["Okay! Okay. It's all here.", "Don't. Take it. Take it all.", "All right, you got me."]), 3);
  }

  /* ---- the tick: one body a frame's worth of work a run ------------------------ */
  function step(run, dt) {
    const p = run.ped, you = P();
    run.t += dt; run.all += dt;
    if (!p || !p.pos || (CBZ.cityPeds.indexOf(p) < 0 && !p.dead && !p._dormant && !run.car)) return end(run, "gone");
    if (p.dead) {
      // the cash is on the body. Whoever goes through his pockets has it.
      if (run.phase === "case") return end(run, "stopped");
      if (!run.downT) { run.downT = 1; run.cashDown = p.cash | 0; if (run.mine) mark(run, true); }
      run.downT += dt;
      if ((p.cash | 0) < run.cashDown || p.collected || p.looted) return dist(run) < 14 ? yours(run) : end(run, "down");
      if (run.downT > 90) return end(run, "down");
      return;
    }
    // robbed, frisked, or he handed it over: his own money is not the shop's, and what leaves his pocket is the shop's first
    if (run.loot > 0) {
      const left = onHim(run), near = dist(run) < 14;
      if (!left) return near ? yours(run) : end(run, "gone");
      if (left < run.loot) { if (near) won(run, run.loot - left); run.loot = left; p._rkLoot = left; }        // only some of it: he still has the rest
    }
    if (run.all > T.MAX_T && run.phase !== "corner") return end(run, "gone");
    // the law has him: what he had on him goes back where it came from
    if (p.restraint || (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p))) return end(run, run.loot > 0 ? "law" : "stopped");

    const d = dist(run), sees = seesYou(run);
    if (run.loot > 0) {
      if (d < 45 && (sees || d < 16)) { run.last.x = p.pos.x; run.last.z = p.pos.z; run.lostT = 0; run.seenT += dt; if (run.mine && !(run.pinT > run.all)) { run.pinT = run.all + 1.2; mark(run, true); } }
      else { run.lostT += dt; if (run.mine && run.lostT > 3 && run.pin && run.pin.label === "Thief") mark(run, false); }
      // out of reach and out of sight for long enough: he has got away
      if (d > T.LOSE_R && run.lostT > T.LOSE_T && run.phase !== "hide" && run.phase !== "corner") return end(run, run.plan && run.plan.kind === "home" ? "home" : "gone");
    }

    if (run.phase === "case") {
      if (p.ko > 0 || p.rage || p.surrender) return end(run, "stopped");
      const w = run.way, leg = [w.out, w.inside, w.counter][run.leg], left = hyp(p.pos.x, p.pos.z, leg.x, leg.z);
      if (run.leg === 1) through(p, leg, 0, w); else go(p, leg.x, leg.z, "walk");
      if (left < (run.leg === 2 ? 1.4 : run.leg === 1 ? 0.5 : 0.9)) {
        if (run.leg < 2) run.leg++;
        else { run.phase = "hold"; run.t = 0; run.holdFor = span(T.HOLD); stand(p); say(p, pick(["Open the drawer.", "Money. Now.", "Everything in the till. Quick."])); }
      }
      if (run.t > run.walkMax) return end(run, "stopped");
      return;
    }
    if (run.phase === "hold") {
      const v = run.lot.building.vendor;
      stand(p);
      if (v && !v.dead) {
        if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, v.pos.x, v.pos.z, 0.4);
        // the gun comes out and stays on the keeper (as city/stickup.js's crew hold a room)
        if (CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(p, "order", 3);
        if (CBZ.actorAimAt) { try { CBZ.actorAimAt(p, v, dt); } catch (e) {} }
        if (!v.surrender && CBZ.citySurrender) CBZ.citySurrender(v, { hold: 3, fear: 9, toward: p, panic: false });
      }
      if (p.ko > 0) return end(run, "stopped");
      if (run.t >= run.holdFor) empty(run);
      return;
    }
    if (p.ko > 0) { run.breath = Math.max(run.breath, 2); return; }                 // knocked down: he is up again when he is up

    if (run.phase === "run") {
      // out the way he came in, then for wherever he has in mind
      if (run.leg === 0) { go(p, run.way.inside.x, run.way.inside.z); if (hyp(p.pos.x, p.pos.z, run.way.inside.x, run.way.inside.z) < 1 || run.t > 8) run.leg = 1; return; }
      if (run.leg === 1) { through(p, run.way.out, run.base * 2.2, run.way); if (hyp(p.pos.x, p.pos.z, run.way.out.x, run.way.out.z) < 0.9 || run.t > 13) { run.leg = 2; street(run, 13, 6); } return; }
      if ((run.partT = (run.partT || 0) - dt) <= 0) { run.partT = 0.5; const q = p._mv; street(run, 3.6, 2.5, q ? q.vx * 0.9 : 0, q ? q.vz * 0.9 : 0); }
      // his wind: he sprints while he has it, then he labours, and gets a little back
      const pressed = sees && d < 26;
      run.breath += pressed || run.t < 6 ? -dt : dt * 0.35;
      run.breath = Math.max(-3, Math.min(T.SPRINT, run.breath));
      p.baseSpeed = run.base * (run.breath > 0 ? T.SPRINT_K : T.WIND_K) * (run.base < 1.9 ? 1.9 / run.base : 1);
      const pl = run.plan;
      // (the last steps to a car's door are a straight line, as a doorway is: the navigator gives a parked car a wide berth)
      if (pl.kind === "car" && hyp(p.pos.x, p.pos.z, pl.x, pl.z) < 5.5) through(p, pl, 4); else go(p, pl.x, pl.z);
      // a look over the shoulder: a stride of slowing, and if you are there, that is what he does about it
      if ((run.lookT -= dt) <= 0) {
        run.lookT = 2.2 + rng() * 2.4; run.looks = (run.looks | 0) + 1;
        if (sees) { say(p, pick(["He's still there.", "Come on, come on.", "Leave me alone!"]), 1.6); if (d < 12 && pl.kind !== "car" && rng() < 0.5) run.planT = 0; }
      }
      const left = hyp(p.pos.x, p.pos.z, pl.x, pl.z);
      if (pl.kind === "car" && (pl.car.player || pl.car.dead || pl.car.npcDriver || hyp(pl.car.pos.x, pl.car.pos.z, pl.x, pl.z) > 3)) { run.dumped = true; run.plan = plan(run); return; }
      if (pl.kind === "car" && left < 1.3) { if (!takeCar(run, pl.car)) run.plan = plan(run); return; }
      if (pl.kind === "motel" && left < 1.6) {
        // nobody goes to ground with you watching him do it
        if (sees && d < 22) { run.hid = true; run.plan = away(run); return; }
        run.room = pl.room; run.roomLot = pl.lot; run.phase = "hide"; run.t = 0; run.leg = 0; run.hideFor = span(T.HIDE_T);
        if (CBZ.cityMotelHold) CBZ.cityMotelHold(pl.lot, pl.room.label, p);
        return;
      }
      if (pl.kind === "home" && left < 6) return end(run, "home");
      if (pl.kind === "road" && left < 8) { run.plan = plan(run); if (run.plan.kind === "road" && run.lostT > 6) return end(run, "gone"); }
      // stopped dead: by a wall he cannot get round, or by you
      // (by the ground he covers, not by the speed he means to have: he ran on the spot against a wall for six seconds)
      if ((run.pace = (run.pace || 0) + dt) >= 0.5) { const w = run.was || p.pos, gone = hyp(p.pos.x, p.pos.z, w.x, w.z); run.stuck = gone > 0.3 * run.pace ? 0 : (run.stuck || 0) + run.pace; run.was = { x: p.pos.x, z: p.pos.z }; run.pace = 0; }
      if (run.stuck > 2.5) { run.stuck = 0; run.tries = (run.tries | 0) + 1; run.plan = away(run); if (d < 14 || run.tries > 4) return corner(run); }
      if (d < T.CORNER_R && run.breath < 1.5 && you && !you.driving) return corner(run);
      return;
    }

    if (run.phase === "car") {
      const c = run.car;
      if (!c || c.dead || c.player || c.npcDriver !== p) { run.car = null; run.dumped = true; run.phase = "run"; run.leg = 2; run.t = 0; run.plan = plan(run); return; }
      const v = Math.abs(c.v || 0);
      run.stuck = v < 1.2 ? (run.stuck || 0) + dt : 0;
      const left = hyp(c.pos.x, c.pos.z, run.plan.x, run.plan.z);
      const hurt = (c.engineHp != null && c.engineHp < 35) || c._fuse > 0;
      if (left < 16 || run.stuck > 3.5 || hurt) {
        const pl = run.plan;
        leaveCar(run);
        run.phase = "run"; run.leg = 2; run.t = 0; run.stuck = 0; run.breath = T.SPRINT;
        run.plan = pl.kind === "motel" && left < 60 ? pl : plan(run);
        if (d < 40) say(p, pick(["Out, out!", "Damn it!"]), 1.4);
      }
      return;
    }

    if (run.phase === "hide") {
      const r = run.room, way = [r.walk, r.step, r.hide];
      if (!r.door || !run.roomLot.building.motelOf) return end(run, "gone");
      if (run.leg < 3) {
        doors(run, true);
        if (run.leg === 0) go(p, way[0].x, way[0].z); else through(p, way[run.leg], 2.6);
        if (hyp(p.pos.x, p.pos.z, way[run.leg].x, way[run.leg].z) < 0.8 || run.t > 9) { run.leg++; if (run.leg === 3) { doors(run, false); run.t = 0; } }
        return;
      }
      stand(p);
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, r.step.x, r.step.z, 0.4);
      if (r.door.open && d < 9) return corner(run);                                  // the door went, and it is you
      if (d < 3 && sees) return corner(run);
      if (run.t > run.hideFor) {
        // quiet outside: he slips away. You in the court: he waits.
        if (d < 35) { run.hideFor += 20; if (run.hideFor > 320) return corner(run); return; }
        doors(run, true); run.hid = true; run.phase = "slip"; run.leg = 1; run.t = 0; return;
      }
      return;
    }
    if (run.phase === "slip") {                                                    // out of the room again, the door shut behind him
      const r = run.room, q = run.leg ? r.step : r.walk;
      through(p, q, 2);
      if (hyp(p.pos.x, p.pos.z, q.x, q.z) < 0.6 || run.t > 8) {
        if (run.leg) { run.leg = 0; return; }
        doors(run, false);
        if (CBZ.cityMotelHold) CBZ.cityMotelHold(run.roomLot, r.label, null);
        run.room = null; run.phase = "run"; run.leg = 2; run.t = 0; run.breath = T.SPRINT; run.plan = plan(run);
      }
      return;
    }

    if (run.phase === "corner") {
      if (run.fights) {
        // hurt, or out of rounds, he has had enough; you gone, he runs again
        if (p.hp < (p.maxHp || 100) * 0.4 || (p.ammo != null && p.ammo <= 0)) give(run);
        else if (d > 34) { run.phase = "run"; run.leg = 2; run.t = 0; run.breath = T.SPRINT * 0.6; run.plan = plan(run); }
        else if (!p.rage) { p.rage = PA(); p.state = "fight"; }
        return;
      }
      // hands up: walk away from him and he takes his chance
      run.gaveT = (run.gaveT || 0) + (d > 16 ? dt : -run.gaveT);
      if (run.gaveT > 3) { p.surrender = false; p.poseHandsUp = false; if (p.char) { p.char.surrender = false; p.char.handsUp = false; } p.surrenderT = 0; run.phase = "run"; run.leg = 2; run.t = 0; run.breath = T.SPRINT; run.plan = plan(run); }
    }
  }

  CBZ.onUpdate(33.4, function (dt) {
    if (!RUNS.length) return;
    if (!on() || g.state !== "playing") return;
    for (let i = RUNS.length - 1; i >= 0; i--) { try { step(RUNS[i], Math.min(0.1, dt)); } catch (e) { if (window.console) console.error("[thief]", e); end(RUNS[i], "gone"); } }
  });

  /* ---- the verbs ------------------------------------------------------------------
     On him, with his hands up or on the floor: take it. At his motel's desk:
     the clerk saw him come in. */
  let wired = false;
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.register || !CBZ.cityCounterAsk) return;
    wired = true;
    I.register("ped:civ", { id: "thief-take", slot: "e", prio: 95,
      label: function (p) { return "Take " + money(p._thief ? p._thief.loot : 0); },
      canShow: function (p) { const r = p && p._thief; return !!(r && r.loot > 0 && !p.dead && (p.surrender || p.ko > 0)); },
      onSelect: function (p) {
        const r = p._thief; if (!r) return;
        const n = Math.min(r.loot, p.cash | 0);
        p.cash = Math.max(0, (p.cash | 0) - n);
        if (n > 0 && CBZ.city) CBZ.city.addCash(n);
        if (CBZ.sfx) CBZ.sfx("coin");
        r.loot = n; yours(r);
      } });
    CBZ.cityCounterAsk(function (v, lot, kind, add) {
      if (kind !== "motel") return;
      const r = near(lot);
      if (r) add("motel-seen", "Anybody just come in?", function (vv) {
        r.last.x = r.ped.pos.x; r.last.z = r.ped.pos.z; mark(r, true, true);
        say(vv, "Paid cash, wouldn't look at me. Room " + r.room.label + ".", 3.4);
      });
    });
  }
  CBZ.onUpdate(38.7, function () { if (!wired) wire(); });

  function near(lot) { return RUNS.filter(function (r) { return r.phase === "hide" && r.roomLot === lot; })[0] || null; }
  CBZ.cityThief = {
    start: start, live: function () { return RUNS.slice(); }, near: near, tune: T,
    recovered: function () { return WON.slice(); },
    toCar: toCar,
    owes: function (lot) { const w = WON.filter(function (q) { return q.lot === lot; })[0]; return w ? w.amt : 0; },
    giveBack: function (lot) {
      const i = WON.findIndex(function (q) { return q.lot === lot; });
      if (i < 0 || !g) return 0;
      const n = Math.min(WON[i].amt, g.cash | 0);
      if (!(n > 0)) return 0;
      WON.splice(i, 1);
      g.cash -= n;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return n;
    },
    forget: function (lot) { const i = WON.findIndex(function (q) { return q.lot === lot; }); return i >= 0 ? WON.splice(i, 1)[0] : null; },
    reset: function () { for (const r of RUNS.slice()) { release(r); } RUNS.length = 0; WON.length = 0; },
  };
})();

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
        CBZ.cityThief.send(ped, [men])  yours after him -> how many go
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
    SEES: 32, LOSE_R: 130, LOSE_T: 16, LATE_T: 60, CAR_T: 50, CORNER_R: 3.4, HIDE_T: [95, 150], CAR_R: 55, OFF_ROAD: 9, HOLE_R: 420, MAX_T: 260,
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
  // which of Frontier's drawn towns a place is in, -1 for none (its streets bend: frontier/law.js knows the way over them)
  function townAt(x, z) {
    const F = CBZ.frontier; if (!F || !F.streetNodes || !F.streetDrive || !F.places) return -1;
    let best = -1, bd = 420; for (let i = 0; i < F.places.length; i++) { const q = F.places[i], d = hyp(q[1], q[2], x, z); if (d < bd && F.layoutOf(i)) { bd = d; best = i; } }
    return best;
  }
  function drive(c, x, z, more) {
    const t = townAt(c.pos.x, c.pos.z);
    if (t >= 0) { try { const rd = CBZ.frontier.streetDrive(c, t, { x: x, z: z }, 17, 7); if (rd && rd.route) return Object.assign(rd, more || {}); } catch (e) {} }
    return CBZ.cityRouteDrive ? CBZ.cityRouteDrive(c, Object.assign({ mode: "goto", goalX: x, goalZ: z, topV: 17, offRoadTopV: 9, stopDist: 7, allowOffRoad: true }, more || {})) : null;
  }
  // the road out: the way from the shop that has you least in it
  function roadOut(run, other) {
    const p = run.ped.pos, you = P() && P().pos, a0 = (other ? Math.atan2(p.x - run.plan.x, p.z - run.plan.z) : you ? Math.atan2(p.x - you.x, p.z - you.z) : rng() * 6.28);
    const A = arena(), t = townAt(p.x, p.z), far = run.phase === "car" || run.car ? [150, 700] : [70, 260];
    if (t >= 0) {      // out of a town: down one of its own streets, whichever has you least in it
      let best = null, bs = -1e9;
      for (const n of CBZ.frontier.streetNodes(t)) { const d = hyp(n[0], n[1], p.x, p.z); if (d < far[0] || d > far[1]) continue; const s = Math.cos(Math.atan2(n[0] - p.x, n[1] - p.z) - a0) * 120 + d * 0.15 + rng() * 25; if (s > bs) { bs = s; best = n; } }
      if (best) return { x: best[0], z: best[1] };
    }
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
    if (CBZ.cityShopOpenNow && !CBZ.cityShopOpenNow(lot)) return null;                     // (shut: there is nobody to hold up. Who comes by night breaks in, and that is another trade)
    if (RUNS.some(function (r) { return r.lot === lot || (o.ped && r.ped === o.ped); }) || RUNS.filter(function (r) { return !r.gang === !o.gang; }).length >= 2) return null;       // (two of the street's own, two a crew sends)
    const way = E().wayIn(lot), ped = o.ped || cast(lot) || cast(lot, 140);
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
    run.took = run.loot; run.had = (p.cash | 0); p.cash = run.had + run.loot; p.robbed = false;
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
    call(run);
    if (CBZ.cityRacketRobbed) run.entry = CBZ.cityRacketRobbed(lot, run.by, run.loot, p, run.gang) || null;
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
    if (how === "law" && run.helped && run.entry) run.entry._helped = true;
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

  // on along his way, from a place nobody sees to another: where he would have been by now
  function hop(run) {
    const p = run.ped, L = CBZ.leave; if (L && L.unseen && !L.unseen(p.pos)) return false;
    const W = (p.path || []).slice(0, 4).concat([{ x: run.plan.x, z: run.plan.z }]); let x = p.pos.x, z = p.pos.z;
    for (const q of W) {
      const dx = q.x - x, dz = q.z - z, l = Math.hypot(dx, dz); if (l < 0.5) continue;
      for (const m of [9, 14, 20]) {
        const k = Math.min(1, m / l), nx = x + dx * k, nz = z + dz * k;
        if (hyp(nx, nz, p.pos.x, p.pos.z) < 5 || CBZ.npcMintSafe && !CBZ.npcMintSafe(nx, nz, 24)) continue;
        const t = { x: nx, y: p.pos.y || 0, z: nz }; if (CBZ.collide) { try { CBZ.collide(t, 0.5, t.y + 0.25, t.y + 1.7); } catch (e) {} } if (Math.abs(t.x - nx) + Math.abs(t.z - nz) > 0.05) continue;
        let y = p.pos.y || 0; if (CBZ.groundAt) { try { const g0 = CBZ.groundAt(nx, nz, y + 1.5); if (isFinite(g0)) y = g0; } catch (e) {} }
        p.pos.set(nx, y, nz); if (p.group && p.group.position !== p.pos) p.group.position.set(nx, y, nz); if (CBZ.bodyTeleported) CBZ.bodyTeleported(p); if (p._mv && CBZ.moves && CBZ.moves.reset) CBZ.moves.reset(p._mv, p.pos);
        p.path = null; p._errandTo = null; run.was = null; run.pace = 0; return true;
      }
      x = q.x; z = q.z;
    }
    return false;
  }

  /* ---- the car ------------------------------------------------------------------ */
  function takeCar(run, c) {
    if (!c || c.dead || c.player || c.npcDriver || !CBZ.cityNpcTakeCar) return false;
    release(run); run.ped._thief = run;
    let ok = false;
    try { ok = CBZ.cityNpcTakeCar(run.ped, c, null, { pad: T.OFF_ROAD }); } catch (e) { ok = false; }
    if (!ok) { run.dumped = true; return false; }
    run.car = c; run.phase = "car"; run.t = 0; run.stuck = 0; run.topV = 0; run.carAt = null; run.turned = false; run.rammed = 0; run.flatT = 0;
    const m = motelFor(c.pos.x, c.pos.z, 120), q = m && !run.hid ? { x: m.lot.cx, z: m.lot.cz, m: m } : roadOut(run);
    run.plan = q.m ? { kind: "motel", lot: q.m.lot, room: q.m.room, x: q.m.room.walk.x, z: q.m.room.walk.z } : { kind: "road", x: q.x, z: q.z };
    drive(c, run.plan.x, run.plan.z);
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
  // `who` has him: you, or one of yours (no name given, it is you)
  function corner(run, who) {
    const p = run.ped; who = who || PA();
    run.phase = "corner"; run.t = 0; run.who = who;
    release(run); p._thief = run;
    if (CBZ.cityMotelHold && run.room) CBZ.cityMotelHold(run.roomLot, run.room.label, p);
    // (two men with their guns out are more than one)
    const more = Math.max(0, MEN.filter(function (m) { return m.run === run && !m.ped.dead && hyp(m.ped.pos.x, m.ped.pos.z, p.pos.x, p.pos.z) < 12; }).length - 1);
    run.fights = !!(p.armed && (p.nerve || 0.4) * 0.6 + (p.aggr || 0.4) * 0.6 + (run.gang ? 0.25 : 0) > 0.52 + more * 0.2 + rng() * 0.3);
    if (run.fights) { p.rage = who; p.state = "fight"; p.fear = 0; say(p, pick(["Back off!", "You should've let it go!", "Stay back!"])); }
    else give(run);
  }
  function give(run) {
    const p = run.ped;
    p.controlled = false; p.rage = null;
    if (CBZ.citySurrender) CBZ.citySurrender(p, { hold: 30, pause: 1, fear: 10, toward: run.who || PA(), disarm: true, panic: false });
    p.robbable = true; p.robbed = false; run.gaveT = 0; run.fights = false;
    say(p, pick(["Okay! Okay. It's all here.", "Don't. Take it. Take it all.", "All right, you got me."]), 3);
  }

  /* ---- your own men ------------------------------------------------------------------
     THE TWO OF YOURS WHO GO AFTER HIM (city/racket.js posse). They were given a rage and shot him in the street: the
     money lay on the body until somebody else had it, the shop never saw a dollar, and the owner asked what he was
     paying you for. They run him down now, make him give it up (or fight him, if he will have it so), and walk it
     back to the counter it came from. Meet the man with it on the way and it is yours to take off him. */
  const MEN = [];
  const label = function (m) { return m.name || "Your man"; };
  function tell(m, line, secs) { if (CBZ.city && CBZ.city.note) CBZ.city.note(line, secs || 3, { from: label(m) }); }
  function tailed(run) { const q = run.ped.pos; if (run.all - (run.lawAt == null ? -9 : run.lawAt) < 4) return true; return MEN.some(function (m) { return m.run === run && m.ph !== "home" && !m.ped.dead && hyp(m.ped.pos.x, m.ped.pos.z, q.x, q.z) < 70; }); }
  function send(ped, list, shop) {
    const run = RUNS.filter(function (r) { return r.ped === ped; })[0]; if (!run) return 0;
    let n = 0;
    for (const p of list || []) {
      if (!p || MEN.some(function (m) { return m.ped === p; })) continue;
      MEN.push({ ped: p, run: run, lot: run.lot, way: run.way, ph: "after", t: 0, all: 0, goT: 0, carry: 0, env: 0, base: p.baseSpeed || 1.6, from: { x: p.pos.x, z: p.pos.z }, was: null, still: 0, shop: !!shop, post: p._post || null });
      p._post = null; E().hold(p); p.rage = null; p.baseSpeed = Math.max(2.15, p.baseSpeed || 0); n++;
      if (n === 1) say(p, pick(["On him.", "I see him. Come on.", "We got it."]), 1.8);
    }
    return n;
  }
  function done(m, i) {
    const p = m.ped; MEN.splice(i, 1);
    if (!p) return;
    p.baseSpeed = m.base; if (m.post && !p.dead) p._post = m.post;                                     // (a guard goes back to his door)
    if (!p.dead) { E().free(p); if (p.state === "flee" || p.state === "fight" && !p.rage) p.state = "walk"; }
  }
  function next(m, ph) { m.ph = ph; m.t = 0; m.goT = 0; }
  // after a man who runs: by the streets while he is a block off, then straight at him
  function pursue(m, q, dt) {
    const p = m.ped; if ((m.goT -= dt) > 0) return;
    const d = hyp(p.pos.x, p.pos.z, q.x, q.z); m.goT = d > 25 ? 1.1 : d > 10 ? 0.35 : 0.12;
    E().go(p, q.x, q.z, true);
  }
  function drawOn(m, dt) { const p = m.ped, t = m.run.ped; E().stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, t.pos.x, t.pos.z, 0.4); if (CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(p, "order", 1.5); if (p.armed && CBZ.actorAimAt) { try { CBZ.actorAimAt(p, t, dt); } catch (e) {} } }
  function grab(m) {
    const run = m.run, t = run.ped, n = onHim(run); if (!(n > 0)) return false;
    t.cash = Math.max(0, (t.cash | 0) - n); t._rkLoot = 0; if (t.deadLoot && !t.deadLoot.looted) t.deadLoot.cash = Math.max(0, (t.deadLoot.cash | 0) - n);
    m.carry = n; m.env = Math.min(run.envelope | 0, n); m.entry = run.entry; m.whole = n >= run.took; run.loot = 0; run.men = true;
    if (!t.dead && CBZ.cityFleeFrom) { t.surrender = false; t.surrenderT = 0; t.poseHandsUp = false; if (t.char) { t.char.surrender = false; t.char.handsUp = false; } }
    end(run, "men");
    if (!t.dead && !(t.ko > 0) && CBZ.cityFleeFrom) CBZ.cityFleeFrom(t, m.ped.pos.x, m.ped.pos.z);
    if (!m.shop) tell(m.ped, "Got him. " + money(n) + ". Walking it back to " + shopName(m.lot) + ".", 4);
    for (const o of MEN) if (o !== m && o.run === run) next(o, "home");
    return true;
  }
  function mate(m, i, dt) {
    const p = m.ped, run = m.run, live = RUNS.indexOf(run) >= 0; m.t += dt; m.all += dt;
    if (!p || p.dead || CBZ.cityPeds.indexOf(p) < 0) { if (m.carry > 0 && p) p.cash = (p.cash | 0) + m.carry; return done(m, i); }        // (what he had of it is on him)
    if (p.ko > 0) return;
    if (p.restraint || p.inCar || m.all > 330) return done(m, i);
    if (m.ph === "after") {
      if (!live) return next(m, "home");
      const t = run.ped, d = hyp(p.pos.x, p.pos.z, t.pos.x, t.pos.z);
      if (run.phase === "car") { if (m.t > 5 && d > 45) { if (!run.toldCar) { run.toldCar = true; tell(p, "He had a car. We lost him, " + where(run) + ".", 3.4); } return next(m, "home"); } }
      else if (run.phase === "run" && d < 26) run.chased = 0.5;
      if (run.phase === "corner" || t.dead || t.ko > 0 || t.surrender) { if (d > (t.dead || t.ko > 0 ? 1.5 : 2.4)) return pursue(m, t.pos, dt); return next(m, run.fights && !t.dead && !(t.ko > 0) ? "fight" : "take"); }
      if (run.phase === "hide" && run.leg >= 3) { const q = run.room.step; pursue(m, q, dt); if (hyp(p.pos.x, p.pos.z, q.x, q.z) < 1.7) { doors(run, true); corner(run, p); } return; }
      if (d < 1.9 && run.phase === "run") { corner(run, p); return next(m, run.fights ? "fight" : "take"); }
      pursue(m, { x: t.pos.x + (t._mv ? t._mv.vx * 0.4 : 0), z: t.pos.z + (t._mv ? t._mv.vz * 0.4 : 0) }, dt);
      if (m.all > 100) { tell(p, "Lost him.", 2.4); next(m, "home"); }
      return;
    }
    if (m.ph === "fight") {
      const t = run.ped;
      if (!live) return next(m, "home");
      if (t.dead || t.ko > 0 || t.surrender || run.phase !== "corner") { p.rage = null; E().hold(p); return next(m, "after"); }
      if (p.controlled) { E().free(p); } if (!p.rage) { p.rage = t; p.state = "fight"; }
      return;
    }
    if (m.ph === "take") {
      const t = run.ped, d = hyp(p.pos.x, p.pos.z, t.pos.x, t.pos.z);
      if (!live) return next(m, "home");
      if (run.fights && !t.dead && !(t.ko > 0) && !t.surrender) return next(m, "fight");
      if (!t.dead && !(t.ko > 0) && !t.surrender && run.phase !== "corner") return next(m, "after");
      if (d > 1.7) { if (m.t > 8) next(m, "after"); return pursue(m, t.pos, dt); }
      drawOn(m, dt); run.gaveT = 0;
      if (m.t > 1.8 && !grab(m)) next(m, "home");
      return;
    }
    if (m.ph === "bring") {
      const w = m.way, v = m.lot.building.vendor, leg = [w.out, w.inside, w.counter][m.leg | 0], left = hyp(p.pos.x, p.pos.z, leg.x, leg.z);
      // the shop has shut meanwhile: he does not stand before a locked door till morning
      if ((m.leg | 0) < 2 && left < 3 && CBZ.cityShopOpenNow && !CBZ.cityShopOpenNow(m.lot)) {
        if (m.shop) { if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(m.lot, m.carry); } else { g.cityBank = (g.cityBank || 0) + m.carry; won({ lot: m.lot, mine: true }, m.carry); tell(p, "They've shut. The " + money(m.carry) + " is in your account. They'll want it in the morning.", 4); }
        m.carry = 0; return next(m, "home");
      }
      if ((m.leg | 0) === 1) E().through(p, leg, 0, w); else E().go(p, leg.x, leg.z);
      if (left < (m.leg === 2 ? 1.4 : m.leg === 1 ? 0.5 : 0.9)) {
        if ((m.leg | 0) < 2) m.leg = (m.leg | 0) + 1;
        else if (v && !v.dead && !v._keepFree) {
          E().stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, v.pos.x, v.pos.z, 0.4);
          if (!m.at) m.at = m.t; if (m.t - m.at < 1.2) return;
          if (m.shop) { if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(m.lot, m.carry); if (CBZ.cityRacketChaseOver) CBZ.cityRacketChaseOver(m.lot, "guard", m.carry, null, m.entry); if (v && !v.surrender) say(v, "Good man. Put it there.", 2.4); }
          else if (CBZ.cityRacketBrought) CBZ.cityRacketBrought(m.lot, m.carry, m.env, p, m.entry, m.whole); else if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(m.lot, m.carry);
          m.carry = 0; return next(m, "out");
        } else if (m.t > 20 && m.shop) { if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(m.lot, m.carry); m.carry = 0; return next(m, "out"); }
        else if (m.t > 20) { tell(p, "Nobody at the counter. The " + money(m.carry) + " is in your account.", 3.4); g.cityBank = (g.cityBank || 0) + m.carry; m.carry = 0; return next(m, "out"); }
      }
      if (m.t > 200 && m.shop) { if (CBZ.cityTill.deposit) CBZ.cityTill.deposit(m.lot, m.carry); m.carry = 0; next(m, "home"); }
      else if (m.t > 200) { g.cityBank = (g.cityBank || 0) + m.carry; tell(p, "Couldn't get back there. The " + money(m.carry) + " is in your account.", 3.4); m.carry = 0; next(m, "home"); }
      return;
    }
    if (m.ph === "out") { const w = m.way, q = m.gone ? w.out : w.inside; if (m.gone) E().through(p, q, 0, w); else E().go(p, q.x, q.z); if (hyp(p.pos.x, p.pos.z, q.x, q.z) < 0.9 || m.t > 9) { if (m.gone) return next(m, "home"); m.gone = true; m.t = 0; } return; }
    // back where he was
    if (m.carry > 0) { m.leg = 0; return next(m, "bring"); }
    if (p.companion) return done(m, i);
    E().go(p, m.from.x, m.from.z);
    if (hyp(p.pos.x, p.pos.z, m.from.x, m.from.z) < 2.5 || m.t > 90) done(m, i);
  }

  // he lies there with the money on him: the shop rings you, if it is one of yours
  function fell(run, dead) {
    const p = run.ped, d = dist(run); if (!run.mine || !(run.loot > 0) || d < 12 || d > 340 || !(CBZ.city && CBZ.city.note)) return;
    CBZ.city.note((dead ? "He's dead, " : "He's down in the street, ") + (d < 28 ? "right there" : Math.round(d / 10) * 10 + " m " + compass(p.pos.x - CBZ.player.pos.x, p.pos.z - CBZ.player.pos.z)) + ". The money's still on him.", 4, { from: shopName(run.lot), app: "biz" });
  }
  // the man at the shop's door goes and gets it, unless you are standing over him: then it is between you and the shop
  function fetch(run, t) {
    if (run.fetched || t < 5 || !(run.loot > 0) || dist(run) < 7 || !CBZ.cityShopGuardOf) return;
    const q = CBZ.cityShopGuardOf(run.lot, 45); run.fetched = true;
    if (q && hyp(q.pos.x, q.pos.z, run.ped.pos.x, run.ped.pos.z) < 60 && !MEN.some(function (m) { return m.run === run; })) send(run.ped, [q], true);
  }

  /* ---- the tick: one body a frame's worth of work a run ------------------------ */
  function step(run, dt) {
    const p = run.ped, you = P();
    run.t += dt; run.all += dt;
    if (!p || !p.pos || (CBZ.cityPeds.indexOf(p) < 0 && !p.dead && !p._dormant && !run.car)) return end(run, "gone");
    if (p.dead) {
      // the cash is on the body. Whoever goes through his pockets has it.
      if (run.phase === "case") return end(run, "stopped");
      if (!run.deadT) { run.deadT = 1; run.cashDown = p.cash | 0; if (run.mine) mark(run, true); fell(run, true); }
      run.deadT += dt; fetch(run, run.deadT);
      if ((p.cash | 0) < run.cashDown || p.collected || p.looted) return dist(run) < 14 ? yours(run) : end(run, "down");
      if (run.deadT > 90) return end(run, "down");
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
    if (run.phase === "corner" && run.loot > 0) run.helped = true;
    if (p.restraint || (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p))) return end(run, run.loot > 0 ? "law" : "stopped");

    // (he is where his car is: his own place was brought along only on the frames somebody could see it, and the pin and
    // whoever was after him went to where that had left him)
    if (run.phase === "car" && run.car && run.car.npcDriver === p && p.pos.set) { p.pos.set(run.car.pos.x, run.car.pos.y || 0, run.car.pos.z); }
    const d = dist(run), sees = seesYou(run);
    if (run.loot > 0) {
      if (d < 45 && (sees || d < 16)) { run.last.x = p.pos.x; run.last.z = p.pos.z; run.lostT = 0; run.seenT += dt; if (run.mine && !(run.pinT > run.all)) { run.pinT = run.all + 1.2; mark(run, true); } }
      else { run.lostT += dt; if (run.mine && run.lostT > 3 && run.pin && run.pin.label === "Thief") mark(run, false); }
      // out of reach and out of sight for long enough: he has got away
      // (you were across town when the owner rang: that is not having lost him. He has a minute's start then, and
      // while one of yours is behind him he has not got away from anybody)
      if (d < 90) run.near = true;
      // (and to a car you have to go for your own first: with sixteen seconds he was gone before you had the door open.
      // While he drives, people on the way ring in where they saw him go by)
      const late = run.mine ? (!run.near ? T.LATE_T : run.phase === "car" || run.dumped ? T.CAR_T : T.LOSE_T + 6) : T.LOSE_T;
      if (run.phase === "car" && run.mine && d < 340 && (run.ringT = (run.ringT || 0) - dt) <= 0) { run.ringT = 5; run.last.x = p.pos.x; run.last.z = p.pos.z; mark(run, false); }
      if (d > T.LOSE_R && run.lostT > late + (p.ko > 0 ? 60 : 0) && !tailed(run) && run.phase !== "hide" && run.phase !== "corner") return end(run, run.plan && run.plan.kind === "home" ? "home" : "gone");
    }

    if (run.phase === "case") {
      if (p.ko > 0 || p.rage || p.surrender) return end(run, "stopped");
      const w = run.way, leg = [w.out, w.inside, w.counter][run.leg], left = hyp(p.pos.x, p.pos.z, leg.x, leg.z);
      if (run.leg === 1) through(p, leg, 0, w); else go(p, leg.x, leg.z, "walk");
      if (left < (run.leg === 2 ? 1.4 : run.leg === 1 ? 0.5 : 0.9)) {
        if (run.leg < 2) run.leg++;
        else { run.phase = "hold"; run.t = 0; run.holdFor = span(T.HOLD); stand(p); say(p, pick(["Open the drawer.", "Money. Now.", "Everything in the till. Quick."])); }
      }
      /* HE GIVES IT UP WHEN HE GETS NOWHERE, not when the walk is long: with a clock on the whole way one was called
         off inside the club, two steps from its bar, after a hundred seconds of red lights. */
      const w0 = run.stoodAt; run.stood = !w0 || hyp(p.pos.x, p.pos.z, w0.x, w0.z) > 2 ? 0 : (run.stood || 0) + dt;
      if (!run.stood) run.stoodAt = { x: p.pos.x, z: p.pos.z };
      if (run.leg === 1 && run.stood > 7 && (run.again | 0) < 2) { run.again = (run.again | 0) + 1; run.leg = 0; run.stood = 0; run.stoodAt = null; return; }      // held up in the doorway: a step back and at it again
      if (run.stood > 35 || run.t > run.walkMax * 2) return end(run, "stopped");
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
    /* DOWN, by a car, a bullet, a fist, whoever's: he gets up when he gets up, and with a hole in him that is a minute
       (systems/vitals.js: until he has bound it). The money lies there with him, and nobody told you. The street rings
       in where he is; once up he has not the wind he had. */
    if (p.ko > 0) {
      run.downT = (run.downT || 0) + dt; run.breath = Math.max(Math.min(run.breath, run.downT > 4 ? 4 : T.SPRINT), 2); run.stuck = 0; run.was = null;
      if (run.mine && run.phase === "run" && run.downT > 2.5 && d < 340) {
        run.last.x = p.pos.x; run.last.z = p.pos.z;
        if (!run.toldDown) { run.toldDown = true; mark(run, false); fell(run, false); }
      }
      if (run.phase === "run") fetch(run, run.downT);
      return;
    }
    if (run.downT > 0) { run.downT = 0; run.toldDown = false; run.lostT = 0; }

    if (run.phase === "run") {
      // out the way he came in, then for wherever he has in mind
      if (run.leg === 0) { go(p, run.way.inside.x, run.way.inside.z); if (hyp(p.pos.x, p.pos.z, run.way.inside.x, run.way.inside.z) < 1 || run.t > 8) run.leg = 1; return; }
      if (run.leg === 1) { through(p, run.way.out, run.base * 2.2, run.way); if (hyp(p.pos.x, p.pos.z, run.way.out.x, run.way.out.z) < 0.9 || run.t > 13) { run.leg = 2; street(run, 13, 6); } return; }
      if ((run.partT = (run.partT || 0) - dt) <= 0) { run.partT = 0.5; const q = p._mv; street(run, 3.6, 2.5, q ? q.vx * 0.9 : 0, q ? q.vz * 0.9 : 0); }
      // his wind: he sprints while he has it, then he labours, and gets a little back
      const pressed = sees && d < 26 || (run.chased = (run.chased || 0) - dt) > 0;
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
      if (pl.kind === "road" && left < 8) { run.plan = plan(run); if (run.plan.kind === "road" && run.lostT > (run.mine && !run.near ? T.LATE_T : 6) && !tailed(run)) return end(run, "gone"); }
      // stopped dead: by a wall he cannot get round, or by you
      // (by the ground he covers, not by the speed he means to have: he ran on the spot against a wall for six seconds)
      if ((run.pace = (run.pace || 0) + dt) >= 0.5) { const w = run.was || p.pos, gone = hyp(p.pos.x, p.pos.z, w.x, w.z); run.stuck = gone > 0.3 * run.pace ? 0 : (run.stuck || 0) + run.pace; run.was = { x: p.pos.x, z: p.pos.z }; run.pace = 0; }
      /* STOPPED DEAD. With you or anybody at his heels he is cornered. With nobody near and nobody looking he is as good
         as further on: whatever holds his body (a wall, a corner of a shelf, a body the phone does not step at that
         distance) holds nobody who can see it, and he comes on where his way goes. He stood on one spot for as long as
         you were eighty metres off, and gave himself up to an empty street. */
      if (run.stuck > 2.5) {
        run.stuck = 0; run.tries = (run.tries | 0) + 1;
        const by = d < 30 || tailed(run);
        if (d < 14 || run.tries > 4 && by) return corner(run, d < 30 ? null : (MEN.filter(function (m) { return m.run === run && !m.ped.dead; })[0] || {}).ped);
        if (d > 30 && hop(run)) return;
        run.plan = away(run);
        if (run.tries > 9 && !by) return end(run, "gone");
      }
      if (d < T.CORNER_R && run.breath < 1.5 && you && !you.driving) return corner(run);
      // an officer at his elbow: he gives up to him as he would to you (they ran beside him shouting, and he ran on)
      if ((run.copT = (run.copT || 0) - dt) <= 0) {
        run.copT = 0.3; let near = null;
        for (const c of CBZ.cityCops || []) if (c && !c.dead && c.pos && c.npcTarget === p) { const q = hyp(c.pos.x, c.pos.z, p.pos.x, p.pos.z); if (q < 60) run.lawAt = run.all; if (q < 26) run.chased = 0.5; if (q < 3.4) near = c; }
        if (near && (run.breath < 6 || (run.byCop = (run.byCop || 0) + 1) > 4)) return corner(run, near);
      }
      return;
    }

    if (run.phase === "car") {
      const c = run.car;
      if (!c || c.dead || c.player || c.npcDriver !== p) { run.car = null; run.dumped = true; run.phase = "run"; run.leg = 2; run.t = 0; run.plan = plan(run); return; }
      /* IS HE GETTING ANYWHERE. By the ground the car covers, never by its speed: held up behind somebody it backs a
         length and comes on again, and at the edge of town it leans on the edge at eight metres a second, and neither
         ever read as standing (page r66: a minute and a quarter on one spot, forty metres from the player). Three
         seconds within five metres: with you or a man of yours about he is out of it and on his feet; with nobody
         near he turns and tries the other way, once. */
      const v = Math.abs(c.v || 0), w = run.carAt; if (!w || hyp(c.pos.x, c.pos.z, w.x, w.z) > 5) { run.carAt = { x: c.pos.x, z: c.pos.z }; run.stuck = 0; } else run.stuck = (run.stuck || 0) + dt;
      const left = hyp(c.pos.x, c.pos.z, run.plan.x, run.plan.z), close = d < 45 || tailed(run);
      // put off the road: as soon as it has come to rest. A burst tyre: he limps on, and gives it up
      run.topV = Math.max(run.topV || 0, v); const spun = !!(c._crash && c._crash.on) || c.wreckT > 0; if (spun && (run.topV > 5 || c._crash && c._crash.hard > 4)) run.rammed = 3; else if (run.rammed > 0) run.rammed -= dt;
      let flats = 0; for (let b = c._flats | 0; b; b >>= 1) flats += b & 1;
      if (flats && c._routeDrive) c._routeDrive.topV = flats > 1 ? 5.5 : 9;
      run.flatT = flats ? (run.flatT || 0) + dt * flats : 0;
      const hurt = (c.engineHp != null && c.engineHp < 35) || c._fuse > 0 || (run.rammed > 0 && !spun && v < 2.5 && close) || run.flatT > 9 || (flats && d < 14 && v < 7);
      // (out of a row of parked cars it takes a length back and one forward, and a touch of the next man's bumper: two of two gave the car up there)
      const slow = run.topV > 5 ? 3 : 8;
      if (run.stuck > slow && !close && !run.turned && !hurt && left >= 16) {
        run.turned = true; run.stuck = 0; run.carAt = null; const q = roadOut(run, true); run.plan = { kind: "road", x: q.x, z: q.z };
        const rd = drive(c, q.x, q.z, { revT: 1.35, revSign: rng() < 0.5 ? -1 : 1 }); if (rd && !rd.route) rd.dirty = true;
        return;
      }
      if (spun) return;
      if (left < 16 || run.stuck > slow || hurt) {
        const pl = run.plan;
        leaveCar(run);
        run.phase = "run"; run.leg = 2; run.t = 0; run.stuck = 0; run.carAt = null; run.breath = T.SPRINT;
        run.plan = pl.kind === "motel" && left < 60 ? pl : plan(run);
        if (d < 40) say(p, pick(["Out, out!", "Damn it!"]), 1.4);
        if (run.mine && d < 220 && CBZ.city && CBZ.city.note && left >= 16) CBZ.city.note("He's left the car. " + cap(where(run)) + ".", 3, { from: shopName(run.lot), app: "biz" });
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
      // (how far off is the one who has him: you, or the man of yours who ran him down)
      const w = run.who && run.who !== PA() && run.who.pos && !run.who.dead ? hyp(run.who.pos.x, run.who.pos.z, p.pos.x, p.pos.z) : 1e9, held = Math.min(d, w);
      if (run.fights) {
        // hurt, or out of rounds, he has had enough; you gone, he runs again
        if (p.hp < (p.maxHp || 100) * 0.4 || (p.ammo != null && p.ammo <= 0)) give(run);
        else if (held > 34) { run.phase = "run"; run.leg = 2; run.t = 0; run.breath = T.SPRINT * 0.6; run.plan = plan(run); }
        else if (!p.rage) { p.rage = run.who && !run.who.dead ? run.who : PA(); p.state = "fight"; }
        return;
      }
      // hands up: walk away from him and he takes his chance. Or let him stand there: nobody keeps his hands up for good.
      // (they came down after thirty seconds, and he strolled about and talked to people with your money for two minutes)
      const up = p.surrender || p.ko > 0 || p.restraint || MEN.some(function (m) { return m.run === run && m.ph === "take"; });
      run.downHands = up ? 0 : (run.downHands || 0) + dt;
      run.gaveT = (run.gaveT || 0) + (held > 16 ? dt : -run.gaveT);
      if (run.gaveT > 3 || run.downHands > 0.8) {
        if (run.downHands > 0.8) { run.downHands = 0; if (held < 20) say(p, pick(["You're not going to do anything.", "I'm walking. Don't follow me."]), 1.8); }
        E().hold(p); p.surrender = false; p.poseHandsUp = false; if (p.char) { p.char.surrender = false; p.char.handsUp = false; } p.surrenderT = 0; run.phase = "run"; run.leg = 2; run.t = 0; run.breath = T.SPRINT; run.plan = plan(run); }
    }
  }

  CBZ.onUpdate(33.4, function (dt) {
    if (!RUNS.length && !MEN.length) return;
    if (!on() || g.state !== "playing") return;
    for (let i = MEN.length - 1; i >= 0; i--) { try { mate(MEN[i], i, Math.min(0.1, dt)); } catch (e) { if (window.console) console.error("[thief men]", e); done(MEN[i], i); } }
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
    // your man with the money on his way back to the shop
    const carrier = function (p) { return p ? MEN.filter(function (m) { return m.ped === p && m.carry > 0 && !m.shop; })[0] || null : null; };
    I.register("ped:civ", { id: "thief-mate", slot: "e", prio: 94,
      label: function (p) { const m = carrier(p); return "Take " + money(m ? m.carry : 0) + " off him"; },
      canShow: function (p) { return !!carrier(p); },
      onSelect: function (p) {
        const m = carrier(p); if (!m) return; const n = m.carry; m.carry = 0;
        if (CBZ.city) CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin");
        won({ lot: m.lot, mine: true }, n); say(p, "All yours, boss.", 2); next(m, "home");
        if (CBZ.city && CBZ.city.note) CBZ.city.note("That's " + money(n) + " of " + shopName(m.lot) + "'s. Give it back, or keep it.", 4);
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
    start: start, send: send, men: function () { return MEN.slice(); }, live: function () { return RUNS.slice(); }, near: near, tune: T,
    recovered: function () { return WON.slice(); },
    toCar: toCar,
    // where he was last seen running to, while he is about; and the man you have standing there with his hands up
    last: function (p) { const r = RUNS.filter(function (q) { return q.ped === p; })[0]; return r ? { x: r.last.x, z: r.last.z } : null; },
    holding: function () { return RUNS.filter(function (r) { return r.phase === "corner" && !r.fights && (!r.who || r.who === PA()) && dist(r) < 12; })[0] || null; },
    owes: function (lot) { const w = WON.filter(function (q) { return q.lot === lot; })[0]; return w ? w.amt : 0; },
    giveBack: function (lot) {
      const i = WON.findIndex(function (q) { return q.lot === lot; });
      if (i < 0 || !g) return 0;
      const n = Math.min(WON[i].amt, (g.cash | 0) + (g.cityBank | 0)), purse = g.cash | 0;                    // (what he has not got on him comes out of his account: your man put it there)
      if (n > purse) { const short = n - purse; g.cityBank -= short; g.cash = purse + short; }
      if (!(n > 0)) return 0;
      WON.splice(i, 1);
      g.cash -= n;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return n;
    },
    forget: function (lot) { const i = WON.findIndex(function (q) { return q.lot === lot; }); return i >= 0 ? WON.splice(i, 1)[0] : null; },
    reset: function () { for (const r of RUNS.slice()) { release(r); } RUNS.length = 0; WON.length = 0; for (let i = MEN.length - 1; i >= 0; i--) done(MEN[i], i); },
  };
})();

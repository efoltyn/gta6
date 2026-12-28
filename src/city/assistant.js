/* ============================================================
   city/assistant.js — SOMEBODY BRINGS YOUR CAR.

   OWNER (2026-12-12): "when i order a car it can go inside a building, fix
   this to make it get dropped at my house garage or ON THE STREET near my
   location not inside a building, and also add to my contacts the ability
   to call my assistant to bring my car or any vehicle i have to pick me up,
   or a helicopter to pick me up too which goes to the nearest helipad but i
   need to own the helicopter or car first".

   The old delivery put the car 9 m in front of the camera and only asked
   whether a wall stood on that one point, so the middle of a lobby passed.
   Nothing here is put down where you are looking. A car comes the way a car
   comes: a person drives it in on the road network, pulls in at the kerb of
   the street nearest you (or onto the drive of your house), gets out and
   walks off. A helicopter is flown in by a pilot on the same flight physics
   you fly (playeraircraft.js CBZ.airFerry) and set down on the nearest pad.

   WHO
     your assistant   one person, the same one every time (the name, face and
                      clothes are kept in the world save). Drives your cars.
     your pilot       the same, for your helicopters.
     a courier        whoever the dealer sends with a car you just bought.

   WHERE A CAR STANDS (CBZ.cityKerbSpot)
     The kerb lane of a street near you: not a highway, not a closed or
     reserved road, clear of every junction box and both segment ends, over
     land, no wall or prop on the body's length (vehicles.js
     vehicleBlockedAt, the test a car's own body uses), no car within a car
     length, on your side of the street when there is a choice.

   WHERE IT COMES FROM
     A car of yours standing within 600 m is driven from where it stands
     (somebody gets in when nobody is watching it). One farther away, or
     shut in a lock-up, or on the drive of a house you are nowhere near, is
     fetched: it leaves where it was (out of sight), and after the drive time
     from there it turns into a lane 110-240 m from you, out of sight, and is
     driven the rest of the way.

   A helicopter standing in the open flies from where it stands. One in a
   hangar is taken out of sight and comes in from beyond the skyline.

   PADS (CBZ.cityHelipads)
     the penthouse tower's roof deck, every pad you built on your land, and,
     for the head of state, the government pads.

     CBZ.cityAssistant.script()          the phone call (phone_apps.js)
     CBZ.cityAssistant.vehicles()        what can be brought, nearest first
     CBZ.cityAssistant.deliverNew(spec, {dest:"kerb"|"home"})   a bought car
     CBZ.cityAssistant.deliverHeli(spec) a bought helicopter, to the nearest pad
     CBZ.cityAssistant.dropNear(spec)    heavy armour, left round the corner
     CBZ.cityAssistant.busy() / cancel() / stats()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.cityAssistant) return;
  const g = CBZ.game;

  const ERR = [];
  const STATS = { started: 0, parked: 0, landed: 0, failed: 0, fetched: 0, lastFail: "" };
  let seq = 0;

  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function here() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function inCity() { return !!(g && g.mode === "city" && CBZ.city && CBZ.city.arena); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function carAlive(c) { return !!(c && !c.dead && !c._scrapped && CBZ.cityCars && CBZ.cityCars.indexOf(c) >= 0); }
  function modelOf(c) { return (c && c.model && c.model.name) || "car"; }
  function floorAt(x, z) { return CBZ.floorAt ? (+safe(function () { return CBZ.floorAt(x, z); }, 0) || 0) : 0; }
  function unseen(x, z, min, y) {
    if (!CBZ.npcTransitionSafe) return true;
    return !!safe(function () { return CBZ.npcTransitionSafe(x, z, { minDistance: min == null ? 30 : min, y: y }); }, true);
  }
  function gps(x, z, label) {
    const A = CBZ.phoneApps;
    if (A && A.gps) safe(function () { A.gps(x, z, label); });
  }
  function text(from, msg) {
    if (CBZ.cityPhoneNotify) safe(function () { CBZ.cityPhoneNotify({ text: msg, from: from, app: "messages" }); });
  }
  function isPresident() { const A = CBZ.phoneApps; return !!(A && A.isPresident && safe(A.isPresident, false)); }
  function isHeliSpec(s) {
    if (!s) return false;
    if (s.kind === "heli") return true;
    if (s.airframeType === "heli" || s.airframeType === "vip") return true;
    return /^(uh60|ah64)/.test(String(s.unitId || ""));
  }

  /* ---------------- the people who work for you -------------------------- */
  const MEM = {};
  // the world save's own ledger (never loaded from here: a read on the title
  // screen would pin a stale one, city/worldstate.js)
  function book() {
    const W = g && g.cityWorld;
    if (!W || typeof W !== "object") return MEM;
    return W.yourPeople || (W.yourPeople = {});
  }
  function idOf(role) {
    const B = book();
    return B[role] || (B[role] = { seed: (Math.random() * 2147483647) | 0 });
  }
  function nameOf(role) { const id = book()[role]; return (id && id.name) || null; }
  const JOB = { assistant: "personal assistant", pilot: "pilot", courier: "delivery driver", ferry: "pilot" };
  function mint(role, x, z, y) {
    if (!CBZ.cityPostNpc) return null;
    const o = { job: JOB[role] || "driver", allowVisibleSpawn: true, src: "assistant:" + role };
    const keep = role === "assistant" || role === "pilot";
    if (keep) {
      const id = idOf(role);
      if (CBZ.seedStream) { const r = safe(function () { return CBZ.seedStream("yours:" + role + ":" + id.seed); }, null); if (r) o.rng = r; }
      if (id.name) o.name = id.name;
      if (id.gender) o.gender = id.gender;
      if (id.skin != null) o.skin = id.skin;
      if (id.outfit != null) o.outfit = id.outfit;
    }
    const p = safe(function () { return CBZ.cityPostNpc(x, z, o); }, null);
    if (!p) return null;
    if (y != null && p.pos) { p.pos.y = y; if (p.group) p.group.position.y = y; }
    p._yours = role;
    p._spawnHidden = false;
    if (keep) {
      const id = idOf(role);
      if (!id.name) { id.name = p.name; id.gender = p.gender; id.skin = p.skin; id.outfit = p.outfit; }
    }
    return p;
  }
  function letGo(p) {
    if (!p) return;
    p._yours = null; p.staffPost = null;
    if (!p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); });
  }
  function walkOff(p, from) {
    if (!p || p.dead || !p.pos) return;
    p.staffPost = null;
    const me = here() || from || p.pos;
    let ax = p.pos.x - me.x, az = p.pos.z - me.z;
    const n = Math.hypot(ax, az) || 1; ax /= n; az /= n;
    const x = p.pos.x + ax * 45, z = p.pos.z + az * 45;
    if (CBZ.cityPedWalkTo) safe(function () { CBZ.cityPedWalkTo(p, x, z); });
    else if (p.target && p.target.set) { p.target.set(x, 0, z); p.state = "walk"; p.pause = 0; }
  }

  /* ---------------- the kerb ------------------------------------------- */
  const _near = [];
  function inJunction(x, z, roads, self, pad) {
    for (let i = 0; i < roads.length; i++) {
      const o = roads[i];
      if (!o || o === self || !!o.vertical === !!self.vertical) continue;
      const hw = (o.w || 18) / 2 + (pad != null ? pad : 5), hl = (o.len || 0) / 2 + 2;
      if (o.vertical) { if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) <= hl) return true; }
      else if (Math.abs(z - o.z) < hw && Math.abs(x - o.x) <= hl) return true;
    }
    return false;
  }
  function spotClear(x, z, h, ignore, halfW, halfL, self) {
    const B = CBZ.cityVehicleBlockedAt;
    const fx = Math.sin(h), fz = Math.cos(h);
    const n = Math.max(1, Math.ceil(halfL / 2.1));
    if (B) {
      for (let k = -n; k <= n; k++) {
        const t = (k / n) * halfL;
        if (safe(function () { return B(x + fx * t, z + fz * t, halfW, ignore); }, true)) return false;
      }
    } else if (CBZ.cityWaterAt && safe(function () { return CBZ.cityWaterAt(x, z); }, false)) return false;
    const me = here();
    if (me && Math.hypot(me.x - x, me.z - z) < halfL + 1.5) return false;
    // a car standing in that stretch of kerb lane (traffic driving past is
    // not in the way: it is gone by the time this one pulls in). A car pulls
    // in forwards out of its lane: the kerb behind the spot is its run-in, so
    // a car parked there (closer than a car length and a bit) blocks it too
    const gap = halfL * 2 + 0.8, runIn = halfL * 2 + 9, side = halfW * 2 + 0.4;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c === ignore || c.dead || !c.pos) continue;
      if (Math.abs(c.v || 0) > 0.6 && c.ai) continue;
      const dx = c.pos.x - x, dz = c.pos.z - z;
      const al = dx * fx + dz * fz;
      if (al < gap && al > -runIn && Math.abs(dx * fz - dz * fx) < side) return false;
    }
    for (let i = 0; i < ERR.length; i++) {
      const s = ERR[i].spot;
      if (s && ERR[i] !== self && Math.hypot(s.x - x, s.z - z) < gap) return false;
    }
    return true;
  }
  // the nearest clear kerb to (x,z); opts: ignore (a car), unseen, min, reach, halfW, halfL
  const RUNUP = [-1, -0.5, 1];
  function kerbSpot(x, z, opts) {
    opts = opts || {};
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.roads || !CBZ.roadsNear) return null;
    const reach = opts.reach || 160;
    const roads = CBZ.roadsNear(x, z, reach, _near).slice();
    const halfW = opts.halfW || 1.05, halfL = opts.halfL || 2.3;
    let best = null, bs = 1e18;
    const all = opts.all ? [] : null;     // every road side's nearest good spot
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || r.district === "highway" || r.elevated || r.deckLo != null || r.noTraffic || (r.len || 0) < 30) continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const L = CBZ.roadLanes ? CBZ.roadLanes(r) : { width: r.w || 18, medianHalf: 0, laneW: 3.6 };
      const half = (L.width || r.w || 18) / 2;
      const lat0 = Math.max(L.medianHalf + L.laneW * 0.5, half - halfW - 0.2);
      const lats = [lat0, Math.max(L.medianHalf + L.laneW * 0.5, lat0 - 0.8)];
      const hl = (r.len || 0) / 2 - 9;
      if (hl < 4) continue;
      const at = r.vertical ? z - r.z : x - r.x;
      const mySide = r.vertical ? (x >= r.x ? 1 : -1) : (z >= r.z ? 1 : -1);
      for (let s = -1; s <= 1; s += 2) {
        // the direction whose lanes run along this kerb (everyone drives on the right)
        const dir = r.vertical ? -s : s;
        const h = r.vertical ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        for (let k = 0; k < 13; k++) {
          const step = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 6;
          const along = Math.max(-hl, Math.min(hl, at + step));
          let hit = false;
          for (let li = 0; li < lats.length && !hit; li++) {
            const lat = lats[li];
            const px = r.vertical ? r.x + s * lat : r.x + along;
            const pz = r.vertical ? r.z + along : r.z + s * lat;
            const d = Math.hypot(px - x, pz - z);
            if (opts.min && d < opts.min) continue;
            const score = d + (s !== mySide ? 10 : 0) + li * 0.5;
            if (!all && score >= bs) continue;
            // the car comes in straight: a stretch with no crossing behind
            // the spot (a car parked fresh out of a turn stands crooked)
            let crook = inJunction(px, pz, roads, r);
            for (let q = 0; q < RUNUP.length && !crook; q++) {
              const a2 = along + dir * RUNUP[q] * (RUNUP[q] < 0 ? halfL + 14 : halfL + 3);
              if (Math.abs(a2) > (r.len || 0) / 2) { crook = true; break; }
              crook = inJunction(r.vertical ? px : r.x + a2, r.vertical ? r.z + a2 : pz, roads, r, 1.5);
            }
            if (crook) continue;
            if (!spotClear(px, pz, h, opts.ignore, halfW, halfL, opts.self)) continue;
            if (opts.unseen && !unseen(px, pz, opts.min || 25)) continue;
            const spot = { x: px, z: pz, heading: h, road: r, side: s, score: score };
            if (all) {
              // one road can come back from roadsNear more than once: one entry a kerb
              let dup = false;
              for (let q = 0; q < all.length && !dup; q++) dup = Math.abs(all[q].x - px) < 1.5 && Math.abs(all[q].z - pz) < 1.5 && all[q].heading === h;
              if (!dup) all.push(spot);
            }
            if (score < bs) { best = spot; bs = score; }
            hit = true;
          }
          if (hit) break;
        }
      }
    }
    if (all) return all.sort(function (a, b) { return a.score - b.score; });
    return best;
  }
  /* THE KERB THE CAR CAN GET TO. The nearest kerb can be a long way round
     for the car: the far side of a closed street, the lane that runs the
     other way past a block with no turn. Each road side's nearest good spot
     is scored by the drive the router would really give the car, plus the
     walk to it from where you stand, and the cheapest wins. */
  const WALK_COST = 4;                    // a metre you walk is worth four the car drives
  function reachableKerb(car, x, z, opts) {
    const list = kerbSpot(x, z, Object.assign({}, opts, { all: true }));
    if (!list || !list.length) return null;
    if (!car || !car.pos || !CBZ.cityRouteLength) return list[0];
    let best = null, bs = 1e18;
    for (let i = 0; i < list.length && i < 6; i++) {
      const c = list[i];
      if (c.score > list[0].score + 60) break;
      const len = safe(function () { return CBZ.cityRouteLength(car, c.x, c.z); }, null);
      const cost = (len == null ? Math.hypot(c.x - car.pos.x, c.z - car.pos.z) * 3 : len) + c.score * WALK_COST;
      if (cost < bs) { bs = cost; best = c; }
    }
    return best || list[0];
  }
  CBZ.cityKerbSpot = kerbSpot;

  // a lane out of sight, 110-240 m from the spot, toward where the car is coming from
  function approachSpawn(spot, from) {
    if (!CBZ.roadPick) return null;
    let best = null, bs = -1e9;
    for (let n = 0; n < 6; n++) {
      const p = safe(function () {
        return CBZ.roadPick({ near: { x: spot.x, z: spot.z }, minDist: 110, maxDist: 240, unseen: true, spacing: 9, tries: 30 });
      }, null);
      if (!p || p.road.district === "highway") continue;
      if (!unseen(p.x, p.z, 60)) continue;
      const score = from ? -Math.hypot(p.x - from.x, p.z - from.z) : -Math.abs(Math.hypot(p.x - spot.x, p.z - spot.z) - 150);
      if (score > bs) { bs = score; best = p; }
    }
    return best;
  }

  /* ---------------- a car body ----------------------------------------- */
  function paint(car, spec) {
    if (spec.mods && CBZ.cityRestoreCarMods) safe(function () { CBZ.cityRestoreCarMods(car, spec); });
    if (spec.color != null && CBZ.cityRecolorCar) {
      const p = function (cc) { safe(function () { CBZ.cityRecolorCar(cc, spec.color); }); };
      if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(car, p); else p(car);
    }
  }
  // a car of yours, nobody in it (vehicles.js seats a crew in every car it
  // makes near the camera; for this one call it decides none: storage.js putBody)
  function spawnCar(spec, x, z, h) {
    const CF = CBZ.CONFIG, had = CF ? CF.VEHICLE_REAL_GLASS : undefined;
    let car = null;
    if (CF) CF.VEHICLE_REAL_GLASS = false;
    try {
      if (spec.tanker && CBZ.spawnFuelTanker) car = CBZ.spawnFuelTanker(x, z, h, { persist: true, ai: false });
      else if (CBZ.citySpawnOwnedCar) car = CBZ.citySpawnOwnedCar(x, z, spec.name);
    } catch (e) { car = null; }
    if (CF) { if (had === undefined) delete CF.VEHICLE_REAL_GLASS; else CF.VEHICLE_REAL_GLASS = had; }
    if (!car) return null;
    if (CBZ.carOccupancyClear) safe(function () { CBZ.carOccupancyClear(car); });
    car.owned = true; car.stolen = false; car._persist = true; car.ai = false; car.v = 0;
    car.heading = h;
    if (car.pos) { car.pos.x = x; car.pos.z = z; }
    if (car.group) { car.group.position.x = x; car.group.position.z = z; car.group.rotation.y = h; }
    paint(car, spec);
    return car;
  }

  /* ============================================================
     CAR ERRANDS
     phase  board   a car of yours nearby: somebody gets in (out of sight)
            away    being fetched from far / a lock-up: the drive time
            drive   on the road to the kerb (or the drive)
            park    stopped: the driver gets out
            leave   the driver walks off and goes on with the day
     ============================================================ */
  function target(e) {
    const me = here(); if (!me) return null;
    if (e.dest === "home" && e.stand) return { x: e.stand.x, z: e.stand.z, heading: e.stand.heading, home: true };
    return reachableKerb(e.car, me.x, me.z, { ignore: e.car, self: e });
  }
  const KERB_STRAIGHT = 13;               // metres of kerb line run straight before the spot
  function kerbApproach(e, c, rd) {
    const RG = CBZ.roadGraph;
    if (!RG || !RG.path || !RG.projectS) return;
    const sp = e.spot, fx = Math.sin(sp.heading), fz = Math.cos(sp.heading);
    const rx = c.pos.x - sp.x, rz = c.pos.z - sp.z;
    const along = rx * fx + rz * fz;                          // < 0: behind the spot
    if (along > -(KERB_STRAIGHT + 6) || along < -40) return;
    const cfx = Math.sin(c.heading || 0), cfz = Math.cos(c.heading || 0);
    if (cfx * fx + cfz * fz < 0.8) return;                   // still turning in from a side street
    const ex = sp.x - fx * KERB_STRAIGHT, ez = sp.z - fz * KERB_STRAIGHT;
    const lead = Math.min(8, (-along - KERB_STRAIGHT) * 0.4);
    const pts = [{ x: c.pos.x, z: c.pos.z }, { x: c.pos.x + cfx * lead, z: c.pos.z + cfz * lead }, { x: ex, z: ez }, { x: sp.x, z: sp.z }];
    const P = safe(function () { return RG.path(pts, [0, 6, 8, 0], null); }, null);
    if (!P || !(P.len > 4)) return;
    rd.route = { P: P, capC: P.caps(8, 3.2, 4.5, 1), kind: "terrain", tx: sp.x, tz: sp.z, at: CBZ.now || 0, ver: 0 };
    rd.s = RG.projectS(P, c.pos.x, c.pos.z, 0, Math.min(P.len, 6));
    rd.dirty = false; rd.passLat = 0; rd.passT = 0;
    e.kerbRoute = rd.route;                                    // a new spot or a replan gets its own
  }
  function startDrive(e) {
    const c = e.car;
    // the kerb again now the car is real: which one it can get to cheapest
    if (!e.spot || !e.spot.home) { const s = target(e); if (s) e.spot = s; }
    if (!e.spot) return false;
    e.aim = { x: here().x, z: here().z };
    c.ai = true; c.owned = true; c.stolen = false; c._persist = true; c._yoursErrand = e.id;
    c.abandoned = false; c.pullover = 0; c.baseV = Math.max(c.baseV || 0, 11);
    if (CBZ.cityWakeCar) safe(function () { CBZ.cityWakeCar(c); });
    CBZ.cityRouteDrive(c, { mode: "goto", goalX: e.spot.x, goalZ: e.spot.z, topV: 13, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true });
    e.phase = "drive"; e.t = 0; e.best = 1e9; e.stall = 0; e.replans = 0; e.rref = null;
    // the longest it may take: a city crossing at a crawl, then it stops where it is
    e.limit = 60 + Math.hypot(c.pos.x - e.spot.x, c.pos.z - e.spot.z) / 3;
    return true;
  }
  /* THE DRIVER WALKS UP AND GETS IN. Put down where nobody sees a body
     appear (CBZ.npcMintSafe: off screen, or behind something solid), then
     the same door beats a companion uses (city/boarding.js: to the handle,
     the door, in over the sill). A car nobody is watching gets its driver
     at the door; a watched one, from round a corner 15-30 m off. */
  function mintSpotFor(c) {
    const h = c.heading || 0, lx = Math.cos(h), lz = -Math.sin(h);    // the driver's side
    const fx = Math.sin(h), fz = Math.cos(h);
    const ok = function (x, z) {
      if (CBZ.cityWaterAt && safe(function () { return CBZ.cityWaterAt(x, z); }, false)) return false;
      if (CBZ.cityVehicleBlockedAt && safe(function () { return CBZ.cityVehicleBlockedAt(x, z, 0.45, c); }, true)) return false;
      if (Math.abs(floorAt(x, z) - (c.pos.y || 0)) > 1.5) return false;
      return CBZ.npcMintSafe ? !!safe(function () { return CBZ.npcMintSafe(x, z, 14); }, false) : unseen(x, z, 14);
    };
    const near = [[lx * 2.4, lz * 2.4], [lx * 2.4 - fx * 3, lz * 2.4 - fz * 3], [-lx * 2.6, -lz * 2.6], [-fx * 4.5, -fz * 4.5]];
    for (let i = 0; i < near.length; i++) {
      const x = c.pos.x + near[i][0], z = c.pos.z + near[i][1];
      if (ok(x, z)) return { x: x, z: z };
    }
    for (let ring = 15; ring <= 30; ring += 7.5) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const x = c.pos.x + Math.cos(a) * ring, z = c.pos.z + Math.sin(a) * ring;
        if (ok(x, z)) return { x: x, z: z };
      }
    }
    return null;
  }
  function sendDriver(e) {
    const c = e.car;
    if (!CBZ.boarding || !CBZ.boarding.board) return false;
    const at = mintSpotFor(c);
    if (!at) return false;
    const p = mint(e.who, at.x, at.z, floorAt(at.x, at.z));
    if (!p) return false;
    p.state = "walk"; p.pause = 0;
    const ok = !!safe(function () { return CBZ.boarding.board(p, c, { slot: "driver", role: "driver" }); }, false);
    if (!ok) { letGo(p); return false; }
    e.driver = p; e.phase = "walkin"; e.t = 0; e.tries = (e.tries || 0) + 1;
    return true;
  }
  function seated(p, c) { return !!(p && p._cbzSeat && p._cbzSeat.veh === c && !p._cbzArc); }
  function takeWheel(e) {
    const c = e.car, p = e.driver;
    c.npcDriver = p; p.inCar = c;
    if (e.release) { safe(e.release); e.release = null; }
    return startDrive(e);
  }
  function endErrand(e, why) {
    const i = ERR.indexOf(e); if (i >= 0) ERR.splice(i, 1);
    e.phase = "done"; e.why = why;
    if (e.car && e.car._yoursErrand === e.id) e.car._yoursErrand = null;
    if (e.body && e.body._yoursErrand === e.id) e.body._yoursErrand = null;
    if (why !== "done" && why !== "landed") { STATS.failed++; STATS.lastFail = why; }
  }
  function stopCar(c) {
    if (!c || !carAlive(c)) return;
    if (c._routeDrive && CBZ.cityClearRouteDrive) safe(function () { CBZ.cityClearRouteDrive(c, false); });
    c._routeDrive = null;
    if (!c.player) { c.ai = false; c.v = 0; c.vx = 0; c.vz = 0; }
  }
  function driverOut(e) {
    const p = e.driver, c = e.car;
    if (!p || p.dead) return;
    if (c && c.npcDriver === p) c.npcDriver = null;
    getOut(p);
    goes(p);
  }
  // out of the car through the door (or off the walk to it)
  function getOut(p) {
    if (p && (p._cbzSeat || p._cbzArc) && CBZ.boarding && CBZ.boarding.alight) safe(function () { CBZ.boarding.alight(p); });
  }
  function failCar(e, why, msg) {
    const c = e.car;
    stopCar(c);
    if (msg && c && carAlive(c)) gps(c.pos.x, c.pos.z, e.label);
    driverOut(e);
    if (msg) text(e.from, msg);
    endErrand(e, why);
  }

  function stepCar(e, dt) {
    const me = here(); if (!me) return;
    const P = CBZ.player;
    e.t += dt;
    if (e.phase === "away") {
      /* NOTHING HAS MOVED YET. The record stays in its lock-up or on its
         drive, and the body (if one is out) stays where it stands, until the
         car can turn into a lane near you: an errand called off or failed
         leaves your car exactly where it was. */
      const body = e.bodyNow ? safe(e.bodyNow, null) : null;
      if (body && (body === P._vehicle || body.player)) return endErrand(e, "taken");
      if (e.t < e.eta || e.t < (e.nextTry || 0)) return;
      e.nextTry = e.t + 1;
      e.spot = target(e);
      if (!e.spot) { if (e.t > e.eta + 30) failCar(e, "no kerb", "There's nowhere to stop near you."); return; }
      const sp = approachSpawn(e.spot, e.src);
      if (!sp) { if (e.t > e.eta + 40) return failCar(e, "no lane", "Couldn't get through. Try again in a bit."); return; }
      if (body && carAlive(body)) {
        // the body it was leaves where it stood, once nobody is looking at it
        if (!unseen(body.pos.x, body.pos.z, 30)) { if (e.t > e.eta + 60) return failCar(e, "watched", "It's still where you left it."); return; }
      }
      if (e.release) { safe(e.release); e.release = null; }
      if (body && carAlive(body) && CBZ.cityScrapCar) safe(function () { CBZ.cityScrapCar(body); });
      const c = spawnCar(e.spec, sp.x, sp.z, sp.heading);
      if (!c) return failCar(e, "spawn", "Couldn't get the " + e.label + " out.");
      e.car = c; c._yoursErrand = e.id; e.phase = "board"; e.t = 0; e.fetched = true;
      STATS.fetched++;
      return;
    }
    const c = e.car;
    if (!carAlive(c)) return failCar(e, "lost", null);
    if (c === P._vehicle || c.player) {
      // you got in (the driver was pulled out, or you took it at the kerb)
      if (e.driver && !e.driver._cbzSeat) goes(e.driver);
      return endErrand(e, "taken");
    }
    if (e.phase === "board") {
      if (e.t < 2 || e.t < (e.nextTry || 0)) return;
      if (CBZ.cityWakeCar) safe(function () { CBZ.cityWakeCar(c); });
      if (!c._occFrame && e.t < 8) return;               // the cabin is still being built
      if (sendDriver(e)) return;
      e.nextTry = e.t + 1.5;
      if (e.t > (e.fetched ? 12 : 45)) {
        if (e.fetched) return dropInstead(e);           // no way in (no cabin): left round the corner
        return failCar(e, "no way in", "Can't get to the " + e.label + " right now.");
      }
      return;
    }
    const drv = e.driver;
    if (e.phase === "walkin") {
      if (!drv || drv.dead) return failCar(e, "driver", null);
      if (seated(drv, c)) {
        if (!takeWheel(e)) return failCar(e, "no kerb", "There's nowhere to stop near you.");
        return;
      }
      if (!drv._cbzArc && !drv._cbzSeat) {
        // the walk gave up (blocked): once more, then call it
        if ((e.tries || 0) < 3 && CBZ.boarding && CBZ.boarding.board && safe(function () { return CBZ.boarding.board(drv, c, { slot: "driver", role: "driver" }); }, false)) { e.tries++; return; }
        return failCar(e, "walk", "Couldn't get to the " + e.label + ".");
      }
      if (e.t > 75) return failCar(e, "walk", "Couldn't get to the " + e.label + ".");
      return;
    }
    if (e.phase === "drive") {
      if (!drv || drv.dead || drv.inCar !== c) {
        // nobody at the wheel any more (shot, dragged out): it stops where it is
        return failCar(e, "driver", drv && drv.dead ? null : "Something happened. The " + e.label + " is marked.");
      }
      if (c.npcDriver !== drv) c.npcDriver = drv;
      // you moved on: a new kerb near where you are now
      if (!e.spot.home && Math.hypot(me.x - e.aim.x, me.z - e.aim.z) > 50 && e.t - (e.retT || 0) > 4) {
        const s = target(e);
        if (s) { e.spot = s; e.aim = { x: me.x, z: me.z }; e.retT = e.t; e.best = 1e9; e.limit = e.t + 60 + Math.hypot(c.pos.x - s.x, c.pos.z - s.z) / 3; CBZ.cityRouteDrive(c, { mode: "goto", goalX: s.x, goalZ: s.z, topV: 13, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true }); }
      }
      const d = Math.hypot(c.pos.x - e.spot.x, c.pos.z - e.spot.z);
      // somebody else stopped in it while it came: the next clear one along
      if (!e.spot.home && d < 35 && d > 4 && e.t - (e.chkT || 0) > 1) {
        e.chkT = e.t;
        if (!spotClear(e.spot.x, e.spot.z, e.spot.heading, c, 1.05, 2.3, e)) {
          // the next clear one near YOU: picked round the old spot, every
          // re-pick walked the kerb further down the street from you
          const s = target(e);
          if (s) { e.spot = s; CBZ.cityRouteDrive(c, { mode: "goto", goalX: s.x, goalZ: s.z, topV: 9, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true }); }
        }
      }
      if (!c._routeDrive) CBZ.cityRouteDrive(c, { mode: "goto", goalX: e.spot.x, goalZ: e.spot.z, topV: 13, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true });
      c.ai = true;
      const rd = c._routeDrive;
      // THE LAST STRETCH IS ALONG THE KERB. The router brings the car down
      // its lane and its route ends at the spot, so the car swerved into the
      // kerb in the last few metres and stopped mid-swerve, nose in, tail in
      // the lane. A driver pulls in early and finishes straight: from 14-40 m
      // out, coming the kerb's way, its own path bends onto the kerb line and
      // runs straight along it to the spot (the run-in spotClear kept clear).
      if (!e.spot.home && rd && rd.route && rd.route !== e.kerbRoute && !rd.arrived) kerbApproach(e, c, rd);
      const slow = Math.abs(c.v || 0) < 0.7;
      if ((d < 3.2 && slow) || (rd && rd.arrived && d < 7 && slow)) {
        stopCar(c);
        e.phase = "park"; e.t = 0;
        return;
      }
      // PROGRESS IS ALONG THE ROUTE. A car going round the block (a one-way
      // street, no U-turn on a narrow road) gets further away first; the
      // straight line said it was stuck and parked it a street over.
      const rem = rd && rd.route && rd.route.P ? Math.max(0, rd.route.P.len - (rd.s || 0)) : d;
      if (!rd || rd.route !== e.rref) {
        e.rref = rd ? rd.route : null; e.best = rem; e.stall = 0;
        // the time it may take is the drive it has: a keep-out (the airport,
        // a base, the government blocks) can send it a kilometre round for a
        // kerb 300 m off as the crow flies, and it is still on its way
        if (rd && rd.route) e.limit = Math.max(e.limit || 0, e.t + 60 + rem / 4);
      }
      if (rem < e.best - 1) { e.best = rem; e.stall = 0; } else e.stall += dt;
      if (e.t > e.limit && d > 8) { stopCar(c); e.phase = "park"; e.t = 0; e.short = true; return; }
      if (e.stall > 22) {
        e.stall = 0; e.replans++;
        if (d < 30 || e.replans > 2) {
          // as close as it gets: it stops here
          stopCar(c);
          e.phase = "park"; e.t = 0; e.short = d > 8;
          return;
        }
        CBZ.cityRouteDrive(c, { mode: "goto", goalX: e.spot.x, goalZ: e.spot.z, topV: 11, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true });
      }
      return;
    }
    if (e.phase === "park") {
      c.ai = false; c.v = 0;
      if (e.t < 0.9) return;
      c.owned = true; c.stolen = false; c._persist = true;
      driverOut(e);
      STATS.parked++;
      const where = e.spot && e.spot.home ? "on your drive" : (e.short ? "as close as I could get" : "out front");
      text(e.from, "The " + e.label + " is " + where + ".");
      if (e.short || dist(c.pos, me) > 60) gps(c.pos.x, c.pos.z, e.label);
      endErrand(e, "done");
    }
  }
  // the courier could not drive it in (no seat in it): left at a kerb round
  // the corner, where nobody saw it arrive
  function dropInstead(e) {
    const c = e.car, me = here();
    if (e.driver) { letGo(e.driver); e.driver = null; }
    const s = me && kerbSpot(me.x, me.z, { ignore: c, unseen: true, min: 25, reach: 200, halfW: 1.4, halfL: 5.2 });
    if (!s || !carAlive(c) || !unseen(c.pos.x, c.pos.z, 30)) return failCar(e, "drop", "It's parked a couple of streets over. It's marked.");
    c.heading = s.heading; c.pos.x = s.x; c.pos.z = s.z;
    if (c.group) { c.group.position.x = s.x; c.group.position.z = s.z; c.group.rotation.y = s.heading; }
    c.ai = false; c.v = 0;
    gps(s.x, s.z, e.label);
    text(e.from, "The " + e.label + " is parked round the corner. It's marked.");
    endErrand(e, "done");
  }

  /* PEOPLE GOING ABOUT THEIR DAY. A driver out of the car walks off down
     the street and is let go of once nobody can see him go. A pilot on a
     roof stays by the bird (staffPost holds his height there: a walk would
     take him off the edge) and is let go of the same way. */
  const LEAVING = [];
  function stepLeaving(dt) {
    for (let i = LEAVING.length - 1; i >= 0; i--) {
      const L = LEAVING[i], p = L.p;
      L.t += dt;
      if (!p || p.dead || !p.pos || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0)) { LEAVING.splice(i, 1); continue; }
      if (p._cbzArc || p._cbzSeat) {                               // still getting out
        if (!p._cbzArc && L.t > 4 && (L.t % 4) < dt) getOut(p);
        continue;
      }
      if (p._occCar || p.inCar) { LEAVING.splice(i, 1); continue; } // somebody put him back in a car
      if (!L.stay && !L.walked) { L.walked = true; walkOff(p); }
      if (L.t > 6 && unseen(p.pos.x, p.pos.z, 22, p.pos.y + 1)) { letGo(p); LEAVING.splice(i, 1); }
      else if (!L.stay && L.t > 6 && (L.t % 20) < dt) walkOff(p);
    }
  }
  function goes(p, stay) {
    if (!p || p.dead || LEAVING.some(function (L) { return L.p === p; })) return;
    // up on a roof or a deck, nobody walks: he stands where he is
    if (p.pos && !p._cbzSeat && !p._cbzArc && p.pos.y - floorAt(p.pos.x, p.pos.z) > 2.5) {
      stay = true;
      p.staffPost = { x: p.pos.x, z: p.pos.z, face: p.group ? p.group.rotation.y : 0 };
      p.state = "idle"; p.speed = 0;
    }
    LEAVING.push({ p: p, t: 0, stay: !!stay });
  }

  /* ============================================================
     HELICOPTERS
     ============================================================ */
  function padY(x, z, y) {
    if (y != null && isFinite(y)) return y;
    if (CBZ.surfaceTopAt) { const s = safe(function () { return CBZ.surfaceTopAt(x, z, 1e6, 0); }, null); if (s != null && isFinite(s)) return s; }
    return floorAt(x, z);
  }
  function helipads() {
    const out = [];
    const hp = CBZ.cityHelipad ? safe(CBZ.cityHelipad, null) : null;
    if (hp && isFinite(hp.x)) out.push({ x: hp.x, z: hp.z, y: hp.y, r: hp.r || 8, name: "the tower roof" });
    const K = CBZ.compoundKit;
    if (K && K.helipads) safe(function () { K.helipads().forEach(function (p) { out.push({ x: p.x, z: p.z, y: p.y, r: p.r, name: "your pad" }); }); });
    if (isPresident()) {
      (CBZ.govComplexes || []).forEach(function (s) {
        const L = s && s.layout;
        const h = L && (L.helipad || L.heli);
        if (h && isFinite(h.x)) out.push({ x: h.x, z: h.z, y: null, r: h.r || 10, name: (s.name || "the official") + " pad" });
      });
    }
    return out;
  }
  CBZ.cityHelipads = helipads;
  function nearestPad(x, z) {
    let best = null, bd = 1e18;
    helipads().forEach(function (p) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    });
    if (best) { best.y = padY(best.x, best.z, best.y); best.d = bd; }
    return best;
  }
  function padTaken(pad, craft) {
    // another bird standing on it
    const list = [];
    const h = CBZ.airOwnedHeli && CBZ.airOwnedHeli();
    if (h && h !== craft) list.push(h.pos);
    (CBZ.cityMilitaryVehicles || []).forEach(function (r) { if (r && r.kind === "heli" && !r.destroyed && r.pos && (!craft || r !== craft.sourceRec)) list.push(r.pos); });
    for (let i = 0; i < list.length; i++) if (Math.hypot(list[i].x - pad.x, list[i].z - pad.z) < (pad.r || 8)) return true;
    return false;
  }

  function startFerry(e, craftOrRec, air) {
    const pad = e.pad;
    const pilotRole = e.who === "courier" ? "ferry" : "pilot";
    const pos = craftOrRec.pos || (craftOrRec.group && craftOrRec.group.position);
    const p = mint(pilotRole, pos.x, pos.z, pos.y);
    const o = {
      to: { x: pad.x, y: pad.y, z: pad.z }, pilot: p, air: air || null,
      onLanded: function () { landed(e); },
      onFail: function (f, why) {
        e.ferry = null;
        goes(e.pilot, e.onRoof);
        if (why === "cancelled") return;               // cancel() ends the errand itself
        if (why !== "taken") text(e.from, "Had to put down. It's marked.");
        if (f && f.craft && f.craft.pos) gps(f.craft.pos.x, f.craft.pos.z, e.label);
        endErrand(e, "ferry " + why);
      },
    };
    if (craftOrRec.kind === "heli" && craftOrRec.group && craftOrRec.pos && craftOrRec.maxHp != null) o.craft = craftOrRec; else o.rec = craftOrRec;
    const h = CBZ.airFerry ? safe(function () { return CBZ.airFerry(o); }, null) : null;
    if (!h) { letGo(p); return false; }
    e.ferry = h; e.pilot = p; e.phase = "fly"; e.t = 0;
    return true;
  }
  /* A HELICOPTER THAT IS NOT YOURS COMES FOR YOU (the army's, for the head of
     state): the same pilot, pads and flight; `onStand(craft, rec)` once it stands.
     spec = { unitId, name, src: {x, z} where it is kept, from: who tells you } */
  function sendHeli(spec, onStand) {
    if (current()) return { ok: false, why: "There is one on its way already." };
    const r = bringHeli({ kind: "heli", label: spec.name, spec: { name: spec.name, unitId: spec.unitId }, src: spec.src }, "army", spec.from);
    if (r.ok) ERR[ERR.length - 1].onStand = onStand;
    return r;
  }
  function landed(e) {
    STATS.landed++;
    const p = e.pilot, c = e.ferry && e.ferry.craft;
    e.phase = "landed"; e.t = 0; e.ferry = null;
    e.onRoof = !!(p && p.pos && p.pos.y - floorAt(p.pos.x, p.pos.z) > 2.5);
    if (p && !p.dead && p.pos) {
      // he waits by the bird (on a roof the posted-staff rule holds his height)
      p.staffPost = { x: p.pos.x, z: p.pos.z, face: c ? c.heading || 0 : 0 };
      p.state = "idle"; p.speed = 0;
    }
    e.craft = c;
    if (e.onStand) { const f = e.onStand; e.onStand = null; safe(function () { f(c, c && c.sourceRec); }); }
    const onPad = c && c.pos && Math.hypot(c.pos.x - e.pad.x, c.pos.z - e.pad.z) < (e.pad.r || 8) + 6;
    if (onPad) { text(e.from, "The " + e.label + " is on " + (e.pad.name || "the pad") + "."); gps(e.pad.x, e.pad.z, e.label); }
    else if (c && c.pos) { text(e.from, "Had to put the " + e.label + " down short of the pad. It's marked."); gps(c.pos.x, c.pos.z, e.label); }
  }
  function stepHeli(e, dt) {
    const me = here(); if (!me) return;
    e.t += dt;
    if (e.phase === "away") {
      if (e.spawning) { if (e.t - e.spawnT > 30) { e.spawning = false; failHeli(e, "Couldn't get it up."); } return; }
      if (e.t < e.eta) return;
      // the body in the hangar leaves once nobody is looking in at it
      const body = e.body && e.body.group && e.body.group.parent && !e.body.taken ? e.body : null;
      if (body && !unseen(body.pos.x, body.pos.z, 40, body.pos.y + 1)) { if (e.t > e.eta + 90) failHeli(e, "It's still in the hangar."); return; }
      // it comes in from beyond the skyline, out of sight, flying
      const pad = e.pad;
      let bx = (e.src ? e.src.x : pad.x + 1) - pad.x, bz = (e.src ? e.src.z : pad.z) - pad.z;
      const bn = Math.hypot(bx, bz) || 1; bx /= bn; bz /= bn;
      let at = null;
      for (let k = 0; k < 8 && !at; k++) {
        const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45;
        const ca = Math.cos(a), sa = Math.sin(a);
        const dx = bx * ca - bz * sa, dz = bx * sa + bz * ca;
        const x = pad.x + dx * 380, z = pad.z + dz * 380;
        if (unseen(x, z, 120, floorAt(x, z) + 60)) at = { x: x, z: z };
      }
      if (!at) { if (e.t > e.eta + 60) return failHeli(e, "Can't get in there right now."); return; }
      const sp = e.spec;
      e.spawning = true; e.spawnT = e.t;
      let done = false;
      const go = function (rec) {
        if (done) return; done = true; e.spawning = false;
        if (!rec || e.phase !== "away") return;
        // it is out: the hangar's record and the body standing in it go
        if (e.release) { safe(e.release); e.release = null; }
        if (body && CBZ.airStowProp) safe(function () { CBZ.airStowProp(body); });
        e.body = null;
        rec.owned = true; rec.hot = false; rec.reboard = true;
        if (!startFerry(e, rec, at)) failHeli(e, "Couldn't get it up.");
      };
      const rec = CBZ.citySpawnMilitaryUnit ? safe(function () {
        return CBZ.citySpawnMilitaryUnit(sp.unitId || sp.airframeType || "heli", at.x, at.z, Math.atan2(pad.x - at.x, pad.z - at.z), {
          hot: false, name: sp.name, civilAirframe: sp.airframeType || null, onReady: go,
        });
      }, null) : null;
      if (rec) go(rec);
      return;
    }
    if (e.phase === "fly") {
      if (!e.ferry) return;
      if (e.pilot && e.pilot.dead) return;           // the ferry sets it down on its own
      return;
    }
    if (e.phase === "landed") {
      const c = e.craft, p = e.pilot;
      const P = CBZ.player;
      const boarded = c && P && P._aircraft === c;
      const recTaken = c && c.sourceRec && c.sourceRec.taken;
      if (p && !p.dead && !e.saidHi && dist(p.pos, me) < 6 && Math.abs(p.pos.y - me.y) < 3) {
        e.saidHi = true; e.hiT = e.t;
        if (CBZ.citySay) safe(function () { CBZ.citySay(p, e.who === "army" ? "After you, sir." : "She's fuelled. All yours.", "#ffffff", 2.4); });
      }
      if (boarded || recTaken || (e.saidHi && e.t - e.hiT > 4) || e.t > 600 || dist(me, e.pad) > 500) {
        goes(p, e.onRoof);
        endErrand(e, "landed");
      }
    }
  }
  function failHeli(e, msg) {
    goes(e.pilot, e.onRoof);
    if (msg) text(e.from, msg);
    endErrand(e, "heli");
  }

  /* ============================================================
     WHAT YOU OWN, AND WHAT CAN BE BROUGHT
     ============================================================ */
  function busyCar(c) { return !!(c && c._yoursErrand); }
  function vehicles() {
    const out = [], me = here();
    if (!me || !inCity()) return out;
    const P = CBZ.player;
    const seen = new Set();
    const H = CBZ.cityHome;
    if (H && H.driveCars) {
      safe(function () { return H.driveCars(); }, []).forEach(function (d) {
        if (d.car) seen.add(d.car);
        if (busyCar(d.car)) return;
        const at = d.car ? d.car.pos : d.stand;
        if (!at) return;
        out.push({ kind: "car", label: d.name, car: d.car, spec: { name: d.name, color: d.color, mods: d.mods }, src: { x: at.x, z: at.z },
          release: function () { H.leaveDrive(d.rec); }, where: "drive",
          bodyNow: function () { const l = H.driveCars(); for (let i = 0; i < l.length; i++) if (l[i].rec === d.rec) return l[i].car; return null; } });
      });
    }
    const S = CBZ.cityStorage;
    if (S && S.storedSummary) {
      safe(function () { return S.storedSummary(); }, []).forEach(function (s) {
        if (s.kind === "car") {
          if (s.car) seen.add(s.car);
          if (s.hot || busyCar(s.car)) return;
          out.push({ kind: "car", label: s.name, car: null, body: s.car, spec: { name: s.name, color: s.color, mods: s.mods }, src: s.at || (s.car && s.car.pos),
            release: function () { S.release(s.rec); }, where: "lockup",
            bodyNow: function () { const l = S.storedSummary(); for (let i = 0; i < l.length; i++) if (l[i].rec === s.rec) return l[i].car; return null; } });
        } else if (s.kind === "air" && isHeliSpec(s)) {
          out.push({ kind: "heli", label: s.name, body: s.body, spec: { name: s.name, unitId: s.unitId, airframeType: s.airframeType }, src: s.at,
            release: function () { S.release(s.rec); }, where: "hangar" });
        }
      });
    }
    (CBZ.cityCars || []).forEach(function (c) {
      if (!c || c.dead || !c.owned || c.stolen || c.player || c === P._vehicle || seen.has(c) || busyCar(c) || c._lockupRec || c.ai) return;
      if (c._custodyUnit || c._emergency || c.airClass || c._raceCar) return;
      out.push({ kind: "car", label: modelOf(c), car: c, spec: { name: modelOf(c), color: c.color, mods: c.mods }, src: { x: c.pos.x, z: c.pos.z }, where: "street" });
    });
    const hc = CBZ.airOwnedHeli ? CBZ.airOwnedHeli() : null;
    if (hc && !hc._ferry) out.push({ kind: "heli", label: hc.displayName ? titleCase(hc.displayName) : "helicopter", craft: hc, src: { x: hc.pos.x, z: hc.pos.z }, where: "pad" });
    (CBZ.cityMilitaryVehicles || []).forEach(function (r) {
      if (!r || r.kind !== "heli" || !r.owned || r.hot || r.destroyed || r.taken || r._ferry || r._storedAirEntry || !r.group || !r.group.parent) return;
      out.push({ kind: "heli", label: (r.model && r.model.name) || "helicopter", rec: r, src: { x: r.pos.x, z: r.pos.z }, where: "open" });
    });
    out.forEach(function (v) { v.d = v.src ? Math.hypot(v.src.x - me.x, v.src.z - me.z) : 1e9; });
    out.sort(function (a, b) { return a.d - b.d; });
    return out;
  }
  function titleCase(s) { return String(s).toLowerCase().replace(/\b[a-z]/g, function (m) { return m.toUpperCase(); }).replace(/\bIi\b/g, "II"); }
  function etaWords(s) { return s < 45 ? "Be right there." : s < 100 ? "About a minute." : s < 200 ? "A couple of minutes." : "A few minutes."; }

  function bringCar(v, who) {
    const me = here(); if (!me) return { ok: false, why: "Where are you?" };
    const out = v.car || v.body;
    if (out && carAlive(out) && dist(out.pos, me) < 60) {
      gps(out.pos.x, out.pos.z, v.label);
      return { ok: true, line: "It's right there by you." };
    }
    const e = { id: ++seq, kind: "car", who: who || "assistant", from: "Assistant", label: v.label, spec: v.spec, src: v.src,
      release: v.release || null, bodyNow: v.bodyNow || null, dest: "kerb", phase: "away", t: 0, eta: 0, car: null, driver: null, spot: null };
    if (v.car && carAlive(v.car) && dist(v.car.pos, me) < 600 && v.where !== "lockup") {
      e.car = v.car; e.phase = "board";
      v.car._yoursErrand = e.id;
    } else {
      // fetched from where it is kept: the drive time from there
      if (!e.bodyNow && v.car) { const c0 = v.car; e.bodyNow = function () { return carAlive(c0) ? c0 : null; }; }
      e.eta = Math.max(6, Math.min(90, (v.src ? Math.hypot(v.src.x - me.x, v.src.z - me.z) : 600) / 12.5 - 12));
    }
    ERR.push(e); STATS.started++;
    const n = nameOf("assistant");
    e.from = n || "Assistant";
    const eta = e.phase === "board" ? (v.d || 0) / 10 + 8 : e.eta + 16;
    return { ok: true, line: "On my way with the " + v.label + ". " + etaWords(eta) };
  }
  function bringHeli(v, who, from) {
    const me = here(); if (!me) return { ok: false, why: "Where are you?" };
    const pad = nearestPad(me.x, me.z);
    if (!pad) return { ok: false, why: "There's no pad to land on." };
    const src = v.craft ? v.craft.pos : v.rec ? v.rec.pos : v.src;
    if (src && Math.hypot(src.x - pad.x, src.z - pad.z) < (pad.r || 8) + 3) {
      gps(pad.x, pad.z, v.label);
      return { ok: true, line: "It's sitting on " + pad.name + ". " + Math.round(pad.d) + " m from you." };
    }
    if (padTaken(pad, v.craft || null)) return { ok: false, why: "Something's parked on " + pad.name + "." };
    const e = { id: ++seq, kind: "heli", who: who || "pilot", from: from || nameOf("assistant") || "Assistant", label: v.label, pad: pad, src: v.src,
      spec: v.spec || null, phase: "away", t: 0, eta: 0 };
    if (v.craft || v.rec) {
      if (!startFerry(e, v.craft || v.rec, null)) return { ok: false, why: "The pilot can't get it up right now." };
    } else {
      e.release = v.release || null;
      e.body = v.body && v.body.group && v.body.group.parent ? v.body : null;
      e.eta = Math.max(5, Math.min(80, (v.src ? Math.hypot(v.src.x - pad.x, v.src.z - pad.z) : 1500) / 40 - 8));
    }
    ERR.push(e); STATS.started++;
    gps(pad.x, pad.z, v.label + " · pad");
    const far = pad.d > 400 ? " Nearest pad is " + Math.round(pad.d) + " m from you." : "";
    return { ok: true, line: "Pilot's bringing the " + v.label + " to " + pad.name + "." + far };
  }

  function current() {
    for (let i = 0; i < ERR.length; i++) if (ERR[i].who !== "courier") return ERR[i];
    return null;
  }
  function cancel() {
    const e = current(); if (!e) return false;
    if (e.kind === "car") {
      if (e.phase === "board" || e.phase === "away" || e.phase === "walkin") {
        if (e.phase === "walkin" && e.driver) { getOut(e.driver); goes(e.driver); }
        if (e.car) e.car._yoursErrand = null;
        endErrand(e, "cancelled");
        return true;
      }
      if (e.phase === "drive") { failCar(e, "cancelled", null); return true; }
      return false;
    }
    if (e.kind === "heli") {
      if (e.ferry && e.ferry.cancel && e.ferry.cancel()) { endErrand(e, "cancelled"); return true; }
      if (e.phase === "away") { endErrand(e, "cancelled"); return true; }
    }
    return false;
  }
  /* ---------------- the phone call --------------------------------------- */
  function script() {
    if (CBZ.phoneMeet?.active("assistant")) return {line:"We’re still meeting, right?",choices:[]};
    const who = nameOf("assistant");
    const busy = current();
    if (busy) {
      return { line: busy.kind === "heli" ? "The " + busy.label + " is on its way." : "On my way with the " + busy.label + ".",
        choices: [{ id: "cancel", label: "Call it off", run: function () { return cancel() ? { ok: true, line: "Okay. Leaving it." } : { ok: false, why: "Nearly there now." }; } }] };
    }
    const list = vehicles();
    if (!list.length) return { line: "You don't own anything I can bring.", choices: [] };
    const cars = list.filter(function (v) { return v.kind === "car"; });
    const helis = list.filter(function (v) { return v.kind === "heli"; });
    const choices = [];
    cars.slice(0, 3).forEach(function (v, i) {
      choices.push({ id: "car" + i, label: "Bring " + v.label, run: function () { return bringCar(v, "assistant"); } });
    });
    if (helis.length) {
      const v = helis[0];
      choices.push({ id: "heli", label: "Send the " + v.label, run: function () { return bringHeli(v, "pilot"); } });
    }
    void who;
    return { line: "Which one?", choices: choices };
  }

  /* ---------------- what the dealer sends -------------------------------- */
  // a bought car: a courier drives it to the kerb near you, or onto your drive
  function deliverNew(spec, opts) {
    opts = opts || {};
    const me = here(); if (!me || !inCity()) return { ok: false, msg: "Delivery only in the city." };
    // A motorcycle has no cabin for the courier's car boarding job.
    // Reserve a clear, unseen bay before charging. A failed search leaves
    // the money with the buyer and no bike stranded in a traffic lane.
    const bike = CBZ.cityEcon?.carByName?.(spec.name)?.body === "motorcycle";
    if (bike && opts.dest !== "home") {
      const s = kerbSpot(me.x,me.z,{unseen:true,min:25,reach:220,halfW:.52,halfL:1.2});
      if (!s) return {ok:false,msg:"No free space nearby."};
      const c = spawnCar(spec,s.x,s.z,s.heading);
      if (!c) return {ok:false,msg:"No delivery available."};
      return {ok:true,msg:spec.name + " is parked nearby.",gps:s};
    }
    const e = { id: ++seq, kind: "car", who: "courier", from: "Carvana", label: spec.name, spec: spec, src: null,
      dest: "kerb", phase: "away", t: 0, eta: 8, car: null, body: null, driver: null, spot: null };
    if (opts.dest === "home") {
      const H = CBZ.cityHome;
      const drives = H && H.drives ? safe(H.drives, []) : [];
      let best = null;
      drives.forEach(function (d) { if (d.free > 0 && (!best || Math.hypot(d.stands[0].x - me.x, d.stands[0].z - me.z) < Math.hypot(best.stands[0].x - me.x, best.stands[0].z - me.z))) best = d; });
      if (!best) return { ok: false, msg: "No free space on your drive." };
      const stand = best.stands[best.used] || best.stands[0];
      if (bike || Math.hypot(stand.x - me.x, stand.z - me.z) > 260) {
        // you are nowhere near: it is on the drive when you get home
        if (!H.keepOnDrive(best.lot, spec)) return { ok: false, msg: "No free space on your drive." };
        return { ok: true, msg: spec.name + " is on your drive at home.", gps: stand };
      }
      e.dest = "home"; e.stand = stand;
    }
    ERR.push(e); STATS.started++;
    return { ok: true, msg: e.dest === "home" ? "Driver's bringing it to your drive." : "Driver's bringing it to you." };
  }
  function deliverHeli(spec) {
    const r = bringHeli({ kind: "heli", label: spec.name, spec: spec, src: null }, "courier", "Carvana");
    return r.ok ? { ok: true, msg: r.line } : { ok: false, msg: r.why };
  }
  // heavy armour comes on a transporter and is left at a kerb nearby, out of sight
  function dropNear(spec) {
    const me = here(); if (!me || !inCity() || !CBZ.citySpawnMilitaryUnit) return { ok: false, msg: "Heavy transport unavailable." };
    const s = kerbSpot(me.x, me.z, { unseen: true, min: 25, reach: 220, halfW: 2.2, halfL: 5.5 });
    if (!s) return { ok: false, msg: "No street near you to leave it on." };
    const rec = safe(function () { return CBZ.citySpawnMilitaryUnit(spec.unitId, s.x, s.z, s.heading, { hot: false, name: spec.name }); }, null);
    void rec;
    gps(s.x, s.z, spec.name);
    return { ok: true, msg: spec.name + " is parked round the corner. It's marked." };
  }

  /* ---------------- the frame -------------------------------------------- */
  CBZ.onUpdate(41, function (dt) {
    if (!inCity()) {
      if (ERR.length) ERR.length = 0;
      if (LEAVING.length) LEAVING.length = 0;
      return;
    }
    if (g.state !== "playing") return;
    for (let i = ERR.length - 1; i >= 0; i--) {
      const e = ERR[i];
      try { if (e.kind === "car") stepCar(e, dt); else stepHeli(e, dt); }
      catch (err) { endErrand(e, "error " + (err && err.message)); }
    }
    stepLeaving(dt);
  });

  CBZ.cityAssistant = {
    script: script, vehicles: vehicles, busy: function () { return !!current(); }, cancel: cancel,
    deliverNew: deliverNew, deliverHeli: deliverHeli, sendHeli: sendHeli, dropNear: dropNear, isHeli: isHeliSpec,
    name: function () { return nameOf("assistant"); },
    meet: function () {
      if (current()) return {refusal:"I'm on a delivery."};
      const active = LEAVING.find(l=>l.p?._yours==="assistant" && !l.p.dead);
      if (active) LEAVING.splice(LEAVING.indexOf(active),1);
      const at = !active && here(), q = at && mintSpotFor({pos:at});
      const p = active?.p || (q && mint("assistant",q.x,q.z,floorAt(q.x,q.z)));
      if (p) p.staffPost = null;
      return p ? {ped:p, name:p.name, exit:goes} : null;
    },
    errands: function () { return ERR.map(function (e) { return { id: e.id, kind: e.kind, who: e.who, phase: e.phase, label: e.label, spot: e.spot, pad: e.pad, car: e.car || null, t: e.t }; }); },
    stats: function () { return Object.assign({}, STATS, { live: ERR.length, leaving: LEAVING.length }); },
  };
})();

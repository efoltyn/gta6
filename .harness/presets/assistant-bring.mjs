/* YOUR ASSISTANT — cars and helicopters brought to you (city/assistant.js).
   Owner 2026-12-12: "when i order a car it can go inside a building ... make
   it get dropped at my house garage or ON THE STREET near my location ... add
   to my contacts the ability to call my assistant to bring my car or any
   vehicle i have ... or a helicopter ... which goes to the nearest helipad".
     1. order-here    Carvana "deliver to me" while you face a building (the
                      old drop point, 9 m ahead, is inside it)
     2. assistant-car a car of yours 250-400 m away: Assistant -> Bring it
     3. heli-inbound  your helicopter 600-900 m away: Assistant -> Send it,
                      in flight to the tower's roof pad
     4. heli-landed   the same flight, set down on the pad
   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

async function stageAssistant(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const P = CBZ.player;
  const DT = 1 / 15;
  let simT = 0;
  const step = (n) => {
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(DT); } catch (_) {}
      simT += DT;
      if (P) { P.dead = false; P.hp = 100; }
    }
  };
  const floorAt = (x, z) => (CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0);
  const inside = (x, z) => (CBZ.airspace && CBZ.airspace.recordsAt ? CBZ.airspace.recordsAt(x, 1.2, z, 0, []).length : 0);
  const face = (fx, fz) => {
    const yaw = Math.atan2(fx, fz);
    P.yaw = yaw;
    if (CBZ.cam) CBZ.cam.yaw = yaw + Math.PI;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = yaw;
  };
  const putPlayer = (x, z) => {
    P.pos.set(x, floorAt(x, z), z);
    if (P.vel) P.vel.set(0, 0, 0);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
  };
  const AS = () => CBZ.cityAssistant || null;
  const errs = () => (AS() && AS().errands ? AS().errands() : []);
  // step until done() or the caps; every phase change is logged with its game time
  const trace = [];
  const drives = {};
  // every body in flight (grapple.js owns it until it lands): a body that
  // never meets a floor is the one that used to freeze the game
  const airCensus = () => {
    const out = [];
    for (const [nm, L] of [["ped", CBZ.cityPeds], ["cop", CBZ.cityCops], ["bot", CBZ.bots]]) {
      for (const a of L || []) {
        const p = a && a._phys; if (!p || !p.air) continue;
        const q = a.group ? a.group.position : a.pos; if (!q) continue;
        const sp = Math.hypot(p.vx || 0, p.vy || 0, p.vz || 0);
        let fl = null, top = null;
        try { fl = CBZ.floorAt ? CBZ.floorAt(q.x, q.z, q.y) : null; top = CBZ.floorAt ? CBZ.floorAt(q.x, q.z, 1e4) : null; } catch (_) {}
        out.push({ k: nm, sp: +sp.toFixed(1), x: Math.round(q.x), y: +(+q.y).toFixed(1), z: Math.round(q.z), fl: fl == null ? null : +(+fl).toFixed(1), top: top == null ? null : +(+top).toFixed(1), dead: !!a.dead, who: a._yours || a.job || a.role || "" });
      }
    }
    return out.sort((a, b) => b.sp - a.sp);
  };
  // how far a parked car stands off the line of its road (0 = parallel to the kerb)
  const kerbAngle = (c) => {
    const seg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(c.pos.x, c.pos.z, 0.5) : null;
    if (!seg) return null;
    const ax = seg.vertical ? 0 : Math.PI / 2;
    let d = Math.abs(((c.heading || 0) - ax) % Math.PI);
    if (d > Math.PI / 2) d = Math.PI - d;
    return +(d * 180 / Math.PI).toFixed(1);
  };
  const runUntil = (done, maxSteps, wallMs, each) => {
    const end = Date.now() + wallMs, t0 = simT;
    const deadNow = () => (CBZ.cityPeds || []).filter((q) => q && q.dead).length;
    const dead0 = deadNow();
    const fin = (r) => { r.pedsDied = deadNow() - dead0; return r; };
    let last = "";
    for (let k = 0; k < maxSteps; k++) {
      let d = false; try { d = done(); } catch (_) {}
      if (d) return fin({ done: true, sim: +(simT - t0).toFixed(1) });
      if (Date.now() > end) return fin({ done: false, capped: "wall", sim: +(simT - t0).toFixed(1) });
      if (each) each();
      if (window.__timeFrames) {
        // every updater timed on every step; a step slower than 400 ms is kept with its top three
        for (const list of [CBZ.updaters, CBZ.always]) for (const u of list || []) {
          if (!u || u.fn.__tm) continue;
          const f0 = u.fn, key = String(u.source || "?") + " @" + u.order;
          const w = function () { const t1 = performance.now(); try { return f0.apply(this, arguments); } finally { const T = window.__stepT; if (T) T[key] = (T[key] || 0) + performance.now() - t1; } };
          w.__tm = true; w.__f0 = f0; u.fn = w;
        }
        window.__stepT = {};
      }
      const tStep = performance.now();
      step(1);
      if (window.__timeFrames) {
        const ms = performance.now() - tStep;
        S.slowN = (S.slowN || 0) + (ms > 400 ? 1 : 0); S.stepsN = (S.stepsN || 0) + 1; S.stepMs = (S.stepMs || 0) + ms;
        if (ms > 400 && (S.slow = S.slow || []).length < 10) {
          const T = window.__stepT || {};
          let vmax = 0; for (const c of CBZ.cityCars || []) if (c && !c.player && Math.abs(c.v || 0) > vmax) vmax = Math.abs(c.v || 0);
          S.slow.push([+(simT - t0).toFixed(1), Math.round(ms), Object.keys(T).map((q) => [q, Math.round(T[q])]).sort((a, b) => b[1] - a[1]).slice(0, 3), +vmax.toFixed(1), airCensus().slice(0, 2)]);
        }
      }
      // how the drive went: metres covered, time stopped, time reversing, route length
      for (const e of errs()) {
        if (e.phase !== "drive" || !e.car) continue;
        const c = e.car, D = drives[e.id] || (drives[e.id] = { who: e.who, t: 0, m: 0, stopped: 0, rev: 0, route: 0, fast: 0, behind: 0, crow: e.spot ? Math.round(Math.hypot(c.pos.x - e.spot.x, c.pos.z - e.spot.z)) : -1 });
        const v = c.v || 0;
        D.t += DT; D.m += Math.abs(v) * DT;
        if (Math.abs(v) < 1) D.stopped += DT;
        if (v < -0.2) D.rev += DT;
        if (v > 10) D.fast += DT;
        const rd = c._routeDrive;
        if (rd && rd.route && rd.route.P && rd.route.P.len > D.route) D.route = Math.round(rd.route.P.len);
        // every kerb it was sent to, and how far that kerb was from you
        if (e.spot && e.spot !== D._spot) { D._spot = e.spot; (D.spots = D.spots || []).push([+(simT - t0).toFixed(1), Math.round(Math.hypot(e.spot.x - P.pos.x, e.spot.z - P.pos.z))]); }
      }
      const ph = errs().map((e) => e.who + ":" + e.phase).join(",");
      if (ph !== last) { trace.push((simT - t0).toFixed(1) + "s " + (ph || "none")); last = ph; }
    }
    return fin({ done: false, capped: "steps", sim: +(simT - t0).toFixed(1) });
  };
  const wall0 = Date.now();

  let S = window.__assist;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);
    if (CBZ.dayPhase) CBZ.dayPhase(0.36);
    CBZ.game.cash = 20000000;
    CBZ.game.cityOwnsHeli = false;
    if (CBZ.wanted) CBZ.wanted = 0;
    step(20);
    S = window.__assist = { notes: [], kills: [] };
    // every death, its cause, and how far the nearest errand car was
    const kp = CBZ.cityKillPed;
    if (kp) CBZ.cityKillPed = function (ped, imp, cause) {
      try {
        let near = null;
        const L = CBZ.cityAssistant ? CBZ.cityAssistant.errands() : [];
        for (const e of L) if (e.car && ped && ped.pos) { const d = Math.hypot(e.car.pos.x - ped.pos.x, e.car.pos.z - ped.pos.z); if (!near || d < near.d) near = { d: +d.toFixed(1), v: +(e.car.v || 0).toFixed(1), who: e.who }; }
        if (ped && !ped.dead) S.kills.push({ cause: String(cause || (imp && imp.cause) || "?"), errandCar: near, job: ped.job || ped.role || "" });
      } catch (_) {}
      return kp.apply(this, arguments);
    };
  }
  const g = CBZ.game;
  const sub = input.subject.id;
  const cam = CBZ.camera;
  cam.aspect = (input.width || 1280) / Math.max(1, input.height || 760);
  cam.fov = 60; cam.near = 0.1;
  const metrics = {};
  const notes = [];

  if (sub === "soak") {
    // the city left to run where the helicopter stages stand you: no errand,
    // the same clock on both sides, every slow step kept (and the first one
    // past 2 s profiled down to the CBZ function)
    const pad = CBZ.cityHelipad ? CBZ.cityHelipad() : null;
    const by = pad && CBZ.roadPick({ near: { x: pad.x, z: pad.z }, maxDist: 140, spacing: 4, tries: 60 });
    if (by) putPlayer(by.x + 0.5, by.z + 0.5); else if (pad) putPlayer(pad.x + 40, pad.z + 40);
    step(10);
    // who marks the collision grid dirty (each mark is a full grid rebuild on
    // the next sweep), and the collider count as it goes
    const dirtyBy = {}, colN = [];
    const md = CBZ.markCollidersDirty;
    if (md) CBZ.markCollidersDirty = function () {
      const st = String(new Error().stack || "").split("\n").slice(2, 4).map((l) => l.trim().replace(/^at /, "").replace(/https?:\/\/[^/]+\//, "").replace(/\?v=[^:]*/, "")).join(" < ");
      dirtyBy[st] = (dirtyBy[st] || 0) + 1;
      return md.apply(this, arguments);
    };
    const sc = CBZ.sweepCircle, longest = [];
    CBZ.sweepCircle = function (from, to, radius) {
      const t1 = performance.now();
      try { return sc.apply(this, arguments); } finally {
        const ms = performance.now() - t1;
        if (ms > 3 && longest.length < 6) {
          const st = String(new Error().stack || "").split("\n").slice(2, 3).map((l) => l.trim().replace(/^at /, "").replace(/https?:\/\/[^/]+\//, "").replace(/\?v=[^:]*/, "")).join("");
          longest.push({ ms: +ms.toFixed(1), len: +Math.hypot((to.x || 0) - (from.x || 0), (to.z || 0) - (from.z || 0)).toFixed(2), r: radius, from: [Math.round(from.x), Math.round(from.z)], by: st, cols: (CBZ.colliders || []).length });
        }
      }
    };
    let k0 = 0;
    const run = runUntil(() => false, 4500, 420000, () => { if (++k0 % 150 === 0) colN.push([Math.round(k0 / 15), (CBZ.colliders || []).length]); });
    CBZ.markCollidersDirty = md; CBZ.sweepCircle = sc;
    notes.push("dirty marks by caller: " + JSON.stringify(Object.keys(dirtyBy).map((q) => [q, dirtyBy[q]]).sort((a, b) => b[1] - a[1]).slice(0, 8)));
    notes.push("colliders over time [s, n]: " + JSON.stringify(colN));
    notes.push("slow sweeps: " + JSON.stringify(longest));
    notes.push("run: " + JSON.stringify(run));
    metrics.simSeconds = run.sim;
    metrics.soakMeanMs = S.stepsN ? Math.round(S.stepMs / S.stepsN) : 0;
    metrics.soakSlowSteps = S.slowN || 0;
    if (pad) { cam.position.set(pad.x + 30, pad.y + 18, pad.z + 30); cam.lookAt(pad.x, pad.y, pad.z); }
  } else if (sub === "order-here") {
    // a pavement spot facing a building, the old drop point (9 m ahead) inside it
    const A = CBZ.city.arena;
    const roads = (A.roads || []).filter((r) => r && r.len > 80 && r.len < 1500 && r.district !== "highway" && !r.elevated);
    let found = null;
    for (let i = 0; i < roads.length && !found; i++) {
      const r = roads[i];
      for (let t = -0.3; t <= 0.3 && !found; t += 0.1) {
        for (let side = -1; side <= 1 && !found; side += 2) {
          const half = (r.w || 18) / 2;
          const along = r.len * t;
          const px = r.vertical ? r.x + side * (half + 2.4) : r.x + along;
          const pz = r.vertical ? r.z + along : r.z + side * (half + 2.4);
          const fx = r.vertical ? side : 0, fz = r.vertical ? 0 : side;
          const tx = px + fx * 9, tz = pz + fz * 9;
          if (inside(px, pz) || !inside(tx, tz)) continue;
          if (CBZ.cityWaterAt && (CBZ.cityWaterAt(px, pz) || CBZ.cityWaterAt(tx, tz))) continue;
          if (CBZ.pointBlocked && CBZ.pointBlocked(tx, tz, 2.2)) continue;      // the old test would have refused it
          if (Math.abs(floorAt(px, pz)) > 3) continue;
          found = { x: px, z: pz, fx, fz, road: r };
        }
      }
    }
    if (!found) return { ok: false, err: "no pavement facing a building" };
    putPlayer(found.x, found.z); face(found.fx, found.fz); step(10);
    S.spot = found;
    // the city's own traffic over ten seconds: how fast lane cars go, with
    // whatever crowds the day has up (crowdstore.js used to stop every
    // commuter car past 6 m/s while any crowd stood anywhere)
    {
      let sum = 0, n = 0, over6 = 0;
      for (let k = 0; k < 150; k++) {
        step(1);
        for (const c of CBZ.cityCars || []) {
          if (!c || c.dead || !c.ai || c._sleep || !c.road || c._routeDrive || c.parked) continue;
          sum += Math.abs(c.v || 0); n++; if (c.v > 6) over6++;
        }
      }
      metrics.trafficMeanSpeed = n ? +(sum / n).toFixed(2) : 0;
      metrics.trafficShareOver6 = n ? +(over6 / n).toFixed(2) : 0;
      metrics.crowdPeople = CBZ.crowds && CBZ.crowds.live ? CBZ.crowds.live() : 0;
    }
    const before = new Set(CBZ.cityCars);
    const list = CBZ.phoneApps.carvanaList("cars");
    const item = list[Math.min(2, list.length - 1)];
    const res = CBZ.phoneApps.carvanaBuy(item.id, "here");
    notes.push("carvanaBuy: " + JSON.stringify(res));
    S.orderName = item.name;
    // the courier drives it in (AFTER); the old drop is instant (BEFORE)
    let courierCar = null;
    const run = runUntil(() => !errs().some((e) => e.who === "courier"), 1800, 200000, () => {
      face(found.fx, found.fz);
      const e = errs().find((q) => q.who === "courier" && q.car); if (e) courierCar = e.car;
    });
    notes.push("run: " + JSON.stringify(run));
    step(30);
    // the courier's own car (any other new owned car, a drive's respawn, is logged)
    const others = CBZ.cityCars.filter((c) => !before.has(c) && c.owned && !c.dead && c !== courierCar);
    if (others.length) notes.push("other new owned cars: " + JSON.stringify(others.map((c) => [Math.round(c.pos.x), Math.round(c.pos.z), c.name || c.model || "", c._driveLot ? "drive" : ""])));
    const car = courierCar;
    S.orderCar = car;
    metrics.delivered = car ? 1 : 0;
    if (car) {
      metrics.insideBuilding = inside(car.pos.x, car.pos.z) ? 1 : 0;
      metrics.onStreet = CBZ.roadSegmentAt && CBZ.roadSegmentAt(car.pos.x, car.pos.z, 0.5) ? 1 : 0;
      metrics.kerbAngle = kerbAngle(car);
      metrics.metresFromYou = +Math.hypot(car.pos.x - P.pos.x, car.pos.z - P.pos.z).toFixed(1);
      metrics.driverInCar = car.npcDriver && !car.npcDriver.dead ? 1 : 0;
    }
    metrics.simSeconds = +simT.toFixed(1);
    if (car) notes.push("car at " + car.pos.x.toFixed(1) + "," + car.pos.z.toFixed(1) + " you at " + P.pos.x.toFixed(1) + "," + P.pos.z.toFixed(1));
    // from across the street, looking back at you and the building: the car
    // (AFTER) between; BEFORE, where the drop point is (in the building)
    const tgt = car ? car.pos : { x: found.x + found.fx * 9, z: found.z + found.fz * 9 };
    const mx = (P.pos.x + tgt.x) / 2, mz = (P.pos.z + tgt.z) / 2;
    const span = Math.max(10, Math.hypot(P.pos.x - tgt.x, P.pos.z - tgt.z));
    // the street side: away from the building you faced
    const sx = -found.fx, sz = -found.fz;
    cam.position.set(mx + sx * (span * 0.8 + 14) + sz * 6, floorAt(mx, mz) + 7 + span * 0.25, mz + sz * (span * 0.8 + 14) - sx * 6);
    cam.lookAt(mx + found.fx * 2, floorAt(mx, mz) + 1.5, mz + found.fz * 2);
  } else if (sub === "assistant-car") {
    // you on the pavement where the long way round showed up (14.8, -760.5);
    // a car of yours parked down the street, 250-400 m away
    putPlayer(14.8, -760.5); step(10);
    // a lane 250-400 m off (right-hand traffic: a vertical road's +z lane
    // sits on its -x side, a horizontal road's +x lane on its +z side)
    let near = null;
    for (const r of (CBZ.city.arena.roads || [])) {
      if (!r || r.district === "highway" || r.elevated || r.noTraffic || (r.len || 0) < 40) continue;
      const d = Math.hypot(r.x - P.pos.x, r.z - P.pos.z);
      if (d < 250 || d > 400) continue;
      const L = CBZ.roadLanes ? CBZ.roadLanes(r) : { medianHalf: 0, laneW: 3.6 };
      const off = (L.medianHalf || 0) + (L.laneW || 3.6) * 0.5;
      const x = r.vertical ? r.x - off : r.x, z = r.vertical ? r.z : r.z + off;
      if (inside(x, z) || (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z))) continue;
      if (CBZ.cityVehicleBlockedAt && CBZ.cityVehicleBlockedAt(x, z, 1.2, null)) continue;
      if (!near || Math.abs(d - 320) < Math.abs(near.d - 320)) near = { x, z, d, heading: r.vertical ? 0 : Math.PI / 2 };
    }
    if (!near) return { ok: false, err: "no far lane" };
    const cars = CBZ.cityEcon && CBZ.cityEcon.CARS ? CBZ.cityEcon.CARS : [];
    const model = (cars.find((c) => c && c.name !== S.orderName && /sedan|coupe|suv/i.test(c.body || "")) || cars[5] || {}).name;
    const CF = CBZ.CONFIG, had = CF.VEHICLE_REAL_GLASS; CF.VEHICLE_REAL_GLASS = false;
    const mine = CBZ.citySpawnOwnedCar(near.x, near.z, model);
    if (had === undefined) delete CF.VEHICLE_REAL_GLASS; else CF.VEHICLE_REAL_GLASS = had;
    if (!mine) return { ok: false, err: "spawn owned car" };
    if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(mine);
    mine.heading = near.heading; mine.owned = true; mine._persist = true; mine.ai = false;
    if (mine.group) mine.group.rotation.y = near.heading;
    S.farCar = mine;
    step(15);
    let picked = null;
    if (AS()) {
      CBZ.phoneApps.call("assistant");
      const conv = CBZ.phoneApps.conv();
      const ch = conv && conv.choices ? conv.choices : [];
      notes.push("call: " + (conv && conv.line) + " | " + ch.map((c) => c.label || c).join(" / "));
      const want = ch.find((c) => String(c.label || "").indexOf(model) >= 0);
      if (want) { picked = CBZ.phoneApps.choose(want.id); notes.push("reply: " + (picked && picked.line)); }
      try { CBZ.phoneApps.hangup(); } catch (_) {}
    } else notes.push("no Assistant contact");
    metrics.contact = AS() ? 1 : 0;
    let t0 = simT;
    // every kerb the assistant could pick, and the drive the router gives each
    {
      const list = CBZ.cityKerbSpot ? CBZ.cityKerbSpot(P.pos.x, P.pos.z, { ignore: mine, all: true }) : [];
      notes.push("kerbs [x, z, score, route m]: " + JSON.stringify((list || []).slice(0, 8).map((k) => [Math.round(k.x), Math.round(k.z), +k.score.toFixed(1), CBZ.cityRouteLength ? Math.round(CBZ.cityRouteLength(mine, k.x, k.z) || -1) : null])));
      notes.push("car at " + Math.round(mine.pos.x) + "," + Math.round(mine.pos.z) + " heading " + (+mine.heading).toFixed(2));
    }
    let routeLogged = false;
    const run = runUntil(() => !errs().some((e) => e.who === "assistant"), 6000, 420000, () => {
      const e = errs().find((q) => q.who === "assistant" && q.phase === "drive" && q.car);
      const rd = e && e.car._routeDrive;
      if (!routeLogged && rd && rd.route && rd.route.P) {
        routeLogged = true;
        const P2 = rd.route.P, pts = [];
        const stride = Math.max(1, Math.floor(P2.n / 28));
        for (let i = 0; i < P2.n; i += stride) pts.push([Math.round(P2.x[i]), Math.round(P2.z[i])]);
        pts.push([Math.round(P2.x[P2.n - 1]), Math.round(P2.z[P2.n - 1])]);
        notes.push("route kind " + rd.route.kind + " len " + Math.round(P2.len) + " to " + Math.round(e.spot.x) + "," + Math.round(e.spot.z) + " via " + JSON.stringify(pts));
      }
    });
    notes.push("run: " + JSON.stringify(run));
    const e0 = errs()[0];
    if (e0) notes.push("still: " + JSON.stringify({ phase: e0.phase, t: e0.t, spot: e0.spot && [e0.spot.x, e0.spot.z], car: e0.car && [e0.car.pos.x, e0.car.pos.z] }));
    step(45);
    metrics.simSeconds = +(simT - t0).toFixed(1);
    const c = mine;
    metrics.parked = AS() && !errs().length && c && Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z) < 60 ? 1 : 0;
    metrics.metresFromYou = +Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z).toFixed(1);
    metrics.insideBuilding = inside(c.pos.x, c.pos.z) ? 1 : 0;
    const seg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(c.pos.x, c.pos.z, 0.5) : null;
    if (seg) metrics.kerbGap = +(((seg.w || 18) / 2) - Math.abs(seg.vertical ? c.pos.x - seg.x : c.pos.z - seg.z)).toFixed(2);
    metrics.kerbAngle = kerbAngle(c);
    metrics.driverInCar = c.npcDriver && !c.npcDriver.dead ? 1 : 0;
    notes.push("stats: " + JSON.stringify(AS() ? AS().stats() : null));
    // the car at the kerb, you beside it
    const mx = (P.pos.x + c.pos.x) / 2, mz = (P.pos.z + c.pos.z) / 2;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    cam.position.set(c.pos.x - fx * 11 + fz * 5, floorAt(c.pos.x, c.pos.z) + 5.5, c.pos.z - fz * 11 - fx * 5);
    cam.lookAt(mx, floorAt(mx, mz) + 0.8, mz);
  } else if (sub === "heli-inbound" || sub === "heli-landed") {
    const pad = CBZ.cityHelipad ? CBZ.cityHelipad() : null;
    if (!pad) return { ok: false, err: "no tower pad" };
    if (!S.heli) {
      // you, on the street by the tower; your helicopter out across town
      const by = CBZ.roadPick({ near: { x: pad.x, z: pad.z }, maxDist: 140, spacing: 4, tries: 60 });
      if (by) putPlayer(by.x + 0.5, by.z + 0.5);
      else putPlayer(pad.x + 40, pad.z + 40);
      step(10);
      // what a frame costs here: every updater timed over 30 steps
      if (window.__timeFrames) {
        const T = {};
        const wrap = (list) => { for (const u of list || []) { if (!u || u.fn.__tm) continue; const f0 = u.fn, k = String(u.source || "?") + " @" + u.order; const w = function () { const t0 = performance.now(); try { return f0.apply(this, arguments); } finally { T[k] = (T[k] || 0) + performance.now() - t0; } }; w.__tm = true; w.__f0 = f0; u.fn = w; } };
        const unwrap = (list) => { for (const u of list || []) if (u && u.fn && u.fn.__tm) u.fn = u.fn.__f0; };
        wrap(CBZ.updaters); wrap(CBZ.always);
        const t0 = performance.now();
        step(30);
        const wall = performance.now() - t0;
        unwrap(CBZ.updaters); unwrap(CBZ.always);
        const top = Object.keys(T).map((k) => [k, Math.round(T[k])]).sort((a, b) => b[1] - a[1]).slice(0, 8);
        metrics.msPerStep = Math.round(wall / 30);
        notes.push("frame cost (ms over 30 steps): " + JSON.stringify(top));
        notes.push("moving AI cars: " + (CBZ.cityCars || []).filter((c) => c && c.ai && !c.dead && Math.abs(c.v || 0) > 1).length + ", crowd " + (CBZ.crowds && CBZ.crowds.live ? CBZ.crowds.live() : 0));
      }
      let far = null;
      for (const r of (CBZ.city.arena.roads || [])) {
        if (!r || r.district === "highway" || r.elevated || (r.len || 0) < 40) continue;
        const d = Math.hypot(r.x - pad.x, r.z - pad.z);
        if (d < 450 || d > 750) continue;
        if (CBZ.cityWaterAt && CBZ.cityWaterAt(r.x, r.z)) continue;
        if (inside(r.x, r.z)) continue;
        if (!far || Math.abs(d - 600) < Math.abs(far.d - 600)) far = { x: r.x, z: r.z, d, heading: r.vertical ? 0 : Math.PI / 2 };
      }
      if (!far) return { ok: false, err: "no far spot" };
      const rec = CBZ.citySpawnMilitaryUnit("heli", far.x, far.z, far.heading, { hot: false, civilAirframe: "heli", name: "Utility Helicopter" });
      if (!rec) return { ok: false, err: "spawn heli" };
      S.heli = rec; S.heliFrom = { x: far.x, z: far.z };
      step(5);
      if (AS()) {
        CBZ.phoneApps.call("assistant");
        const conv = CBZ.phoneApps.conv();
        const ch = conv && conv.choices ? conv.choices : [];
        notes.push("call: " + (conv && conv.line) + " | " + ch.map((c) => c.label || c).join(" / "));
        const want = ch.find((c) => c.id === "heli");
        if (want) { const r = CBZ.phoneApps.choose(want.id); notes.push("reply: " + (r && r.line)); }
        try { CBZ.phoneApps.hangup(); } catch (_) {}
      } else notes.push("no Assistant contact");
      S.heliT0 = simT;
    }
    metrics.contact = AS() ? 1 : 0;
    const fer = () => (CBZ.airFerries ? CBZ.airFerries() : []);
    const heliErr = () => errs().find((e) => e.kind === "heli") || null;
    if (sub === "heli-inbound") {
      // into the flight: until it is past halfway
      const run = runUntil(() => {
        const f = fer()[0];
        if (f && f.craft && Math.hypot(f.craft.pos.x - pad.x, f.craft.pos.z - pad.z) < 300 && f.phase === "cruise") return true;
        return !heliErr();
      }, 1200, 200000);
      notes.push("run: " + JSON.stringify(run));
      const f = fer()[0];
      notes.push("errands: " + JSON.stringify(errs().map((e) => ({ kind: e.kind, phase: e.phase }))));
      if (f && f.craft) {
        const c = f.craft;
        metrics.inFlight = 1;
        metrics.altitudeAGL = +(c.pos.y - floorAt(c.pos.x, c.pos.z)).toFixed(1);
        metrics.speed = +Math.hypot(c.vx, c.vz).toFixed(1);
        metrics.toPad = +Math.hypot(c.pos.x - pad.x, c.pos.z - pad.z).toFixed(0);
        notes.push("ferry phase: " + f.phase);
        const h = c.heading;
        cam.position.set(c.pos.x - Math.sin(h) * 26 + Math.cos(h) * 9, c.pos.y + 7, c.pos.z - Math.cos(h) * 26 - Math.sin(h) * 9);
        cam.lookAt(c.pos.x + Math.sin(h) * 30, c.pos.y - 6, c.pos.z + Math.cos(h) * 30);
      } else {
        metrics.inFlight = 0;
        cam.position.set(pad.x + 30, pad.y + 18, pad.z + 30); cam.lookAt(pad.x, pad.y, pad.z);
      }
      metrics.simSeconds = +(simT - (S.heliT0 || 0)).toFixed(1);
    } else {
      const run = runUntil(() => { const e = heliErr(); return !e || e.phase === "landed"; }, 2400, 220000);
      notes.push("run: " + JSON.stringify(run));
      step(20);
      const rec = S.heli;
      const e = heliErr();
      notes.push("errand: " + JSON.stringify(e ? { phase: e.phase } : null) + " stats: " + JSON.stringify(AS() ? AS().stats() : null));
      const at = rec && rec.pos ? rec.pos : null;
      metrics.landedOnPad = at && Math.hypot(at.x - pad.x, at.z - pad.z) < (pad.r || 8) && Math.abs(at.y - pad.y) < 4 ? 1 : 0;
      if (at) { metrics.offPadMetres = +Math.hypot(at.x - pad.x, at.z - pad.z).toFixed(2); metrics.heightOverPad = +(at.y - pad.y).toFixed(2); }
      const pilots = (CBZ.cityPeds || []).filter((p) => p && p._yours === "pilot" && !p.dead);
      metrics.pilotStanding = pilots.filter((p) => !p._npcAttached && Math.abs(p.pos.y - pad.y) < 3).length;
      metrics.simSeconds = +(simT - (S.heliT0 || 0)).toFixed(1);
      const ang = 0.8;
      cam.position.set(pad.x + Math.cos(ang) * 24, pad.y + 10, pad.z + Math.sin(ang) * 24);
      cam.lookAt(pad.x, pad.y + 1.5, pad.z);
    }
  }

  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  const canvas = CBZ.renderer && CBZ.renderer.domElement;
  for (const ch of Array.from(document.body.children)) {
    if (ch === canvas || (canvas && ch.contains && ch.contains(canvas))) continue;
    ch.style.visibility = "hidden";
  }
  if (CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true;
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const p = cam.position;
  notes.push("trace: " + trace.join(" | "));
  { const air = airCensus(); metrics.bodiesInFlight = air.length; if (air.length) notes.push("in flight: " + JSON.stringify(air.slice(0, 5))); }
  if (S.stepsN) { notes.push("steps: " + S.stepsN + ", mean " + Math.round(S.stepMs / S.stepsN) + " ms, over 400 ms: " + (S.slowN || 0)); S.stepsN = 0; S.stepMs = 0; S.slowN = 0; }
  if (S.slow && S.slow.length) { notes.push("slow steps [t, ms, top updaters ms, fastest car]: " + JSON.stringify(S.slow)); S.slow.length = 0; }
  if (S.kills.length) { notes.push("deaths: " + JSON.stringify(S.kills)); S.kills.length = 0; }
  for (const k in drives) {
    const D = drives[k]; delete D._spot;
    for (const f of ["t", "m", "stopped", "rev", "fast"]) D[f] = Math.round(D[f]);
    notes.push("drive " + JSON.stringify(D));
  }
  notes.push("wall " + ((Date.now() - wall0) / 1000).toFixed(0) + " s for " + simT.toFixed(0) + " game s total");
  return { ok: true, cam: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], metrics, notes };
}

export default {
  id: "assistant-bring",
  title: "Your assistant: cars to the kerb, helicopters to the pad",
  description: "Carvana's 'deliver to me' and the Assistant contact. A car is driven in on the roads by a real person, parked at the kerb of the nearest street, and the driver gets out and walks off; a helicopter is flown in by a pilot on the game's own flight step and set down on the nearest pad.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1280, height: 760 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326 },
  stageTimeoutMs: 900000,
  initScript: function () { window.__timeFrames = true; },
  metrics: {
    trafficMeanSpeed: { label: "City traffic mean speed (m/s)", better: "higher" },
    trafficShareOver6: { label: "Traffic share above 6 m/s", better: "higher" },
    crowdPeople: { label: "Crowd people up in the city" },
    delivered: { label: "Car delivered" },
    insideBuilding: { label: "Car inside a building", better: "lower" },
    onStreet: { label: "Car standing on a street" },
    metresFromYou: { label: "Metres from you" },
    driverInCar: { label: "Driver still in the car", better: "lower" },
    contact: { label: "Assistant contact" },
    parked: { label: "Brought and parked" },
    kerbGap: { label: "Car centre to road edge (m)" },
    inFlight: { label: "Helicopter in flight" },
    altitudeAGL: { label: "Height over ground (m)" },
    speed: { label: "Speed (m/s)" },
    toPad: { label: "Metres to pad" },
    landedOnPad: { label: "Landed on the pad" },
    offPadMetres: { label: "Off pad centre (m)" },
    heightOverPad: { label: "Height over pad deck (m)" },
    pilotStanding: { label: "Pilot out, standing on the roof" },
    simSeconds: { label: "Game seconds" },
    kerbAngle: { label: "Angle off the kerb line (deg)", better: "lower" },
    soakMeanMs: { label: "Soak: mean wall ms per step", better: "lower" },
    soakSlowSteps: { label: "Soak: steps over 400 ms", better: "lower" },
    bodiesInFlight: { label: "Bodies in flight at the end", better: "lower" },
    msPerStep: { label: "Wall ms per sim step at the pad", better: "lower" },
  },
  subjects: [
    { id: "order-here", label: "Carvana 'Deliver to me', standing in front of a building",
      focus: "BEFORE: the car is put 9 m ahead, inside the building. AFTER: a driver brings it on the road and parks at the kerb, then walks off." },
    { id: "assistant-car", label: "Assistant: bring my car from 300 m away",
      focus: "Somebody walks to your parked car, drives it here on the streets, parks at the kerb and walks off." },
    { id: "heli-inbound", label: "Assistant: send my helicopter (in flight)",
      focus: "A pilot flies your helicopter in, over the roofs, toward the nearest pad (the tower roof)." },
    { id: "heli-landed", label: "Assistant: send my helicopter (landed)",
      focus: "Set down on the tower's roof pad; the pilot stands by it." },
    { id: "soak", label: "The city left running five minutes (no errand)",
      focus: "Step cost over time, same spot and clock on both sides." },
  ],
  stage: stageAssistant,
};

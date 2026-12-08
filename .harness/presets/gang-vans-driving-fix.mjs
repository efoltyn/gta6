/* .harness/presets/gang-vans-driving-fix.mjs
   Before/After verification of Gang City gang van / drive-by driving AI:
   - Road-first spawning & right-hand lane route following (no random off-road spawns / drunk weaving)
   - Hunting around a city block without leaving the road to slam/grind into building walls
   - Controlled off-road pursuit onto open passable ground (Ackermann turn radius + obstacle feelers + tactical standoff)
   - Clean post-pursuit road re-entry (no sideways crabbing back to a stale car.road)
   - Close-up street view of a gang van rounding a corner in lane with steering wheels & crew */

const subjects = [
  {
    id: "gang-van-road-approach",
    label: "Gang Drive-By — Street Spawn & Road Approach",
    focus: "Overhead view after 10 s of a live cityGangDriveby() targeting a rival block. Green trail = on real road; orange = off-road; red dots = wall collisions. BEFORE: broken roadPick filter drops to off-road beeline or wanders off-route with drunk 0.85 m sway. AFTER: spawns in the right-hand lane facing the target, follows streets cleanly around corners, and slows smoothly during the pass.",
    shot: "gang-van-road-approach",
  },
  {
    id: "gang-van-hunt-around-block",
    label: "Gang Van Pursuit Around a Building Block (55 m)",
    focus: "Gang van hunting a target standing 55 m away around a city block of buildings (10 s sim). BEFORE: advanceRoadRage abandons the road immediately and floors straight into the building wall, bouncing/spinning with frozen wheels. AFTER: routes cleanly down the street around the intersection corner in the right-hand lane with zero wall grinding.",
    shot: "gang-van-hunt-around-block",
  },
  {
    id: "gang-van-offroad-pursuit",
    label: "Gang Van Off-Road Pursuit onto Open City Park Grass",
    focus: "Target standing on open passable off-road park grass ~24 m off the nearest street (12 s sim). BEFORE: van blasts backwards out of its own cargo hold or spins wildly, slamming walls/curbs at high speed. AFTER: stays on the street until the park edge, peels off-road cleanly onto the grass at controlled off-road speed (~8 m/s) around park trees, and holds a tactical firing standoff.",
    shot: "gang-van-offroad-pursuit",
  },
  {
    id: "gang-van-standdown-rejoin",
    label: "Post-Pursuit Stand-Down — Rejoining the Nearest Road",
    focus: "Gang van stood down while off-road inside an open city park ~22 m from the street after a chase (9 s sim). BEFORE: stale car.road from a distant street plus cargo-hold self-collision crabs/throws the van across sidewalks into buildings. AFTER: drives cleanly off the grass onto the nearest open road, aligns into the right-hand lane (offSegment=0), and merges into traffic.",
    shot: "gang-van-standdown-rejoin",
  },
  {
    id: "gang-van-closeup-corner",
    label: "Gang Van Close-Up — Lane Alignment, Steering & Crew",
    focus: "Low three-quarter street view of a gang van rounding a downtown corner during a live drive-by pass. AFTER: real Bison Hauler van in gang paint with armed crew seated, cleanly positioned inside the right-hand lane, front wheels visibly steered into the turn, zero drunk weaving or curb clipping.",
    shot: "gang-van-closeup-corner",
  },
];

async function stageGangVansFix(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__gangVansOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__gangVansSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.cityGangs && CBZ.cityGangs.length) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.cityGangs && CBZ.cityGangs.length;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    if (CBZ.cityOriginCancelIntro) CBZ.cityOriginCancelIntro();
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);

    // Warm up sim briefly so traffic & gangs settle cleanly
    for (let i = 0; i < 15; i++) CBZ.stepSim(1 / 30);

    const overlay = document.createElement("div");
    overlay.id = "__gangVansOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99999;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#fff;";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    const trailGroup = new THREE.Group();
    trailGroup.name = "__gangVansTrail";
    CBZ.scene.add(trailGroup);

    S = window.__gangVansSeq = { overlay, trailGroup };
  }

  const A = CBZ.city.arena;
  const P = CBZ.player;
  const camera = CBZ.camera;
  const subject = input.subject;

  // Clear previous visual trail markers
  while (S.trailGroup.children.length) {
    const ch = S.trailGroup.children.pop();
    if (ch.geometry) try { ch.geometry.dispose(); } catch (_) {}
    if (ch.material) try { ch.material.dispose(); } catch (_) {}
  }

  // Helper: drop any lingering test driveby cars so each shot starts clean
  function clearTestCars() {
    const cars = CBZ.cityCars || [];
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      if (c && (c._testVan || c._driveby)) {
        c.dead = true; c.ai = false; c._routeDrive = null; c.roadRageTarget = null;
        if (c.group && c.group.parent) c.group.parent.remove(c.group);
        cars.splice(i, 1);
      }
    }
    try { CBZ.stepSim(1 / 30); } catch (_) {}
  }

  function addMarker(x, z, color, radius, height) {
    const gy = CBZ.cityCarGroundY ? (+CBZ.cityCarGroundY(x, z) || 0) : 0;
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(radius || 0.7, radius || 0.7, height || 0.35, 12),
      new THREE.MeshBasicMaterial({ color: color })
    );
    m.position.set(x, gy + (height || 0.35) * 0.5 + 0.12, z);
    S.trailGroup.add(m);
  }

  function addTrail(samples) {
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.15) continue;
      const gy = CBZ.cityCarGroundY ? (+CBZ.cityCarGroundY((a.x + b.x) * 0.5, (a.z + b.z) * 0.5) || 0) : 0;
      const col = b.wall ? 0xff2b2b : (b.onRoad ? 0x1ee68a : 0xff9b26);
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.22, len + 0.2),
        new THREE.MeshBasicMaterial({ color: col })
      );
      bar.position.set((a.x + b.x) * 0.5, gy + 0.25, (a.z + b.z) * 0.5);
      bar.rotation.y = Math.atan2(dx, dz);
      S.trailGroup.add(bar);
      if (b.wall) addMarker(b.x, b.z, 0xff2222, 0.9, 1.4);
    }
    if (samples.length) {
      addMarker(samples[0].x, samples[0].z, 0x38bdf8, 1.3, 1.6); // blue = start
    }
  }

  function wrapA(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // Helper: spawn a fresh Bison Hauler gang van at a specific road placement with a live driver
  function spawnPlacedGangVan(gang, road, along, dirSign, laneIdx) {
    const v = !!road.vertical;
    const lane = CBZ.roadLaneCenter ? CBZ.roadLaneCenter(road, dirSign, laneIdx || 0) : ((v ? -dirSign : dirSign) * 2.2);
    const x = v ? road.x + lane : road.x + along;
    const z = v ? road.z + along : road.z + lane;
    const heading = v ? (dirSign > 0 ? 0 : Math.PI) : (dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
    let model = (CBZ.cityEcon && CBZ.cityEcon.carByName) ? CBZ.cityEcon.carByName("Bison Hauler") : null;
    model = Object.assign({}, model || { body: "van", detailStyle: "van" }, { color: (gang && gang.color) || 0xc0392b });
    const car = CBZ.cityMakeCar(x, z, heading, v, model, 0.9);
    if (!car) return null;
    if (CBZ.roadPlace) CBZ.roadPlace(car, { road, x, z, dirSign, lane, laneIdx: laneIdx || 0, vertical: v, heading });
    else { car.road = road; car.vertical = v; car.dirSign = dirSign; car.lane = lane; car.laneIdx = laneIdx || 0; car.heading = heading; }
    car.ai = true; car.baseV = 14; car.v = 8; car._driveby = true; car._testVan = true;
    // Real driver seated so advanceRoadRage / dead-driver checks are live
    let drv = null;
    try {
      if (CBZ.cityMakePed) {
        drv = CBZ.cityMakePed(x, z, {
          rng: Math.random, parent: A.root, kind: "gang", gang: gang.id,
          outfit: gang.color, armed: true, weapon: "SMG", controlled: true, allowVisibleSpawn: true,
        });
      }
    } catch (_) { drv = null; }
    if (drv) {
      if (CBZ.cityPeds && CBZ.cityPeds.indexOf(drv) < 0) CBZ.cityPeds.push(drv);
      if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car);
      if (CBZ.carOccupancySeat) CBZ.carOccupancySeat(car, "driver", drv, { armed: true });
      drv.inCar = car;
      car.npcDriver = drv;
    } else {
      car.npcDriver = { pos: car.pos, dead: false };
    }
    return car;
  }

  function movePlayerTo(x, z) {
    if (!P || !P.pos) return;
    const gy = CBZ.cityCarGroundY ? (+CBZ.cityCarGroundY(x, z) || 0) : 0;
    P.pos.set(x, gy, z);
    P.vy = 0; P.grounded = true; P.speed = 0;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(P);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
  }

  function liftCamClear(x, y, z) {
    let outY = y;
    const lots = (A && A.lots) || [];
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      if (!l || l.kind === "park" || !isFinite(l.cx) || !isFinite(l.cz)) continue;
      const hw = ((l.w || 40) * 0.5) + 6, hd = ((l.d || 40) * 0.5) + 6;
      if (Math.abs(x - l.cx) <= hw && Math.abs(z - l.cz) <= hd) {
        const b = l.building || {};
        const bh = Math.max(+(b.h || 0), +(b.topY || 0), (b.storeys || 0) * 5.0, 48);
        if (bh >= outY - 8) outY = Math.max(outY, bh + 16);
      }
    }
    if (CBZ.queryCollidersNear) {
      const buf = [];
      CBZ.queryCollidersNear(x, z, 5.0, buf);
      for (let i = 0; i < buf.length; i++) {
        const c = buf[i];
        if (!c || c.minX == null) continue;
        if (x >= c.minX - 3.5 && x <= c.maxX + 3.5 && z >= c.minZ - 3.5 && z <= c.maxZ + 3.5) {
          if (c.maxY != null && c.maxY >= outY - 4) outY = Math.max(outY, c.maxY + 14);
        }
      }
    }
    return outY;
  }

  function findOpenPark() {
    const lots = (A && A.lots) || [];
    let best = null, bestArea = 0;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      if (!l || l.kind !== "park" || !isFinite(l.cx) || !isFinite(l.cz)) continue;
      const area = (l.w || 0) * (l.d || 0);
      if (area > bestArea) { bestArea = area; best = l; }
    }
    return best;
  }

  function findClearParkPoint(park, nearX, nearZ) {
    const cx0 = nearX != null ? nearX : park.cx;
    const cz0 = nearZ != null ? nearZ : park.cz;
    const blocked = (x, z) => CBZ.cityVehicleBlockedAt ? CBZ.cityVehicleBlockedAt(x, z, 1.8) : false;
    if (!blocked(cx0, cz0)) return { x: cx0, z: cz0 };
    for (let r = 3; r <= 18; r += 3) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const px = cx0 + Math.cos(a) * r, pz = cz0 + Math.sin(a) * r;
        if (Math.abs(px - park.cx) < (park.w || 40) * 0.42 && Math.abs(pz - park.cz) < (park.d || 40) * 0.42 && !blocked(px, pz)) {
          return { x: px, z: pz };
        }
      }
    }
    return { x: cx0, z: cz0 };
  }

  function runAndRecord(car, secs, dt) {
    const steps = Math.round(secs / dt);
    const samples = [];
    let onRoadFrames = 0, totalFrames = 0, wallHits = 0, maxYawDeg = 0, wheelRolled = 0;
    let prevH = car.heading || 0;
    for (let i = 0; i < steps; i++) {
      CBZ.stepSim(dt);
      if (!car || car.dead || !car.pos) break;
      totalFrames++;
      const seg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(car.pos.x, car.pos.z, 2.5) : null;
      if (seg) onRoadFrames++;
      const dh = Math.abs(wrapA((car.heading || 0) - prevH)) / dt * 57.2958;
      if (i > 1 && dh > maxYawDeg) maxYawDeg = dh;
      prevH = car.heading || 0;
      const hitWall = !!(car._wallHit && car._wallHit.count > 0 && car._wallHit.pen > 0.04);
      if (hitWall) wallHits++;
      if (car._wheelRolled) wheelRolled++;
      if (i % 4 === 0 || hitWall) {
        samples.push({ x: car.pos.x, z: car.pos.z, onRoad: !!seg, wall: hitWall });
      }
    }
    return {
      samples,
      onRoadPct: totalFrames ? Math.round((onRoadFrames / totalFrames) * 100) : 0,
      wallHits,
      maxYawDeg: Math.round(maxYawDeg),
      wheelRolledPct: totalFrames ? Math.round((wheelRolled / totalFrames) * 100) : 0,
    };
  }

  // Pick a TRUE interior downtown intersection (far from water, surrounded by city blocks)
  const its = A.intersections || [];
  let midIt = { x: 0, z: 0 };
  let bestItScore = 1e9;
  for (let i = 0; i < its.length; i++) {
    const it = its[i];
    if (!it || !isFinite(it.x) || !isFinite(it.z)) continue;
    let nearWater = false;
    if (CBZ.cityWaterAt) {
      for (const [ox, oz] of [[0,0],[70,0],[-70,0],[0,70],[0,-70],[55,55],[-55,-55]]) {
        if (CBZ.cityWaterAt(it.x + ox, it.z + oz)) { nearWater = true; break; }
      }
    }
    if (nearWater) continue;
    const sc = Math.hypot(it.x, it.z);
    if (sc < bestItScore) { bestItScore = sc; midIt = it; }
  }
  const gangs = CBZ.cityGangs || [];
  const gang0 = gangs[0] || { id: 0, name: "Gang", color: 0xe03b3b };
  const gang1 = gangs[1] || gang0;

  // Find a horizontal and vertical downtown road meeting right at (nearX, nearZ)
  function findGridRoad(vertical, nearX, nearZ) {
    let best = null, bd = 1e9;
    for (const r of (A.roads || [])) {
      if (!r || !!r.vertical !== !!vertical || r.len < 80) continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const perp = vertical ? Math.abs(r.x - nearX) : Math.abs(r.z - nearZ);
      const along = vertical ? Math.abs(r.z - nearZ) : Math.abs(r.x - nearX);
      if (along > r.len * 0.48) continue;
      const d = perp + along * 0.05;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  let cx = 0, cy = 45, cz = 45, ax = 0, ay = 0, az = 0;
  let facts = {};

  if (subject.shot === "gang-van-road-approach") {
    clearTestCars();
    // Target a true interior downtown street corner; put player nearby on dry sidewalk
    const tx = midIt.x + 10, tz = midIt.z;
    movePlayerTo(tx + 28, tz + 28);
    camera.position.set(tx, liftCamClear(tx, 75, tz + 28), tz + 28);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld(true);

    const beforeIds = new Set((CBZ.cityCars || []).slice());
    let spawned = false;
    for (let k = 0; k < 6 && !spawned; k++) {
      spawned = !!CBZ.cityGangDriveby(gang0, { x: tx, z: tz }, gang1);
    }
    let dbCar = null;
    for (const c of (CBZ.cityCars || [])) {
      if (c && c._driveby && !beforeIds.has(c)) { dbCar = c; break; }
    }
    if (!dbCar) {
      for (const c of (CBZ.cityCars || [])) { if (c && c._driveby) { dbCar = c; break; } }
    }
    addMarker(tx, tz, 0xfacc15, 1.8, 2.2); // yellow = target corner
    if (dbCar) {
      dbCar._testVan = true;
      const spawnRoad = dbCar.road ? 1 : 0;
      const rec = runAndRecord(dbCar, 9.0, 1 / 30);
      addTrail(rec.samples);
      const midX = (dbCar.pos.x + tx) * 0.5, midZ = (dbCar.pos.z + tz) * 0.5;
      // Place camera right above the street corridor so skyscrapers never block the shot
      cx = midX; cz = tz + 14;
      cy = liftCamClear(cx, 66, cz);
      ax = midX; ay = 1; az = midZ;
      const audit = CBZ.drivebyAudit ? CBZ.drivebyAudit() : {};
      facts = {
        spawnOnRoad: spawnRoad,
        onRoadPct: rec.onRoadPct + "%",
        wallHits: rec.wallHits,
        maxYawDeg: rec.maxYawDeg,
        auditInTraffic: audit.inTraffic ?? "?",
        auditOffRoad: audit.offRoad ?? "?",
        speed: +(dbCar.v || 0).toFixed(1),
      };
    } else {
      cx = tx + 25; cy = liftCamClear(tx + 25, 65, tz + 30); cz = tz + 30; ax = tx; ay = 0; az = tz;
      facts = { spawned: 0 };
    }
  } else if (subject.shot === "gang-van-hunt-around-block") {
    clearTestCars();
    // Interior downtown block: van approaches midIt from west on E-W street,
    // target stands on the N-S cross-street sidewalk 42m north (separated by a real city block!).
    const hRoad = findGridRoad(false, midIt.x, midIt.z);
    const vRoad = findGridRoad(true, midIt.x, midIt.z);
    const ix = vRoad ? vRoad.x : midIt.x;
    const iz = hRoad ? hRoad.z : midIt.z;
    const tx = ix + 7.2, tz = iz - 42; // on the N-S sidewalk north of the corner, behind the building block
    movePlayerTo(tx, tz);
    const along = Math.max(-hRoad.len * 0.42, Math.min(hRoad.len * 0.42, (ix - 38) - hRoad.x));
    const van = spawnPlacedGangVan(gang0, hRoad, along, 1, 0);
    const PA = (CBZ.city && CBZ.city.playerActor) ? (typeof CBZ.city.playerActor === "function" ? CBZ.city.playerActor() : CBZ.city.playerActor) : { pos: P.pos, isPlayer: true, dead: false };
    van.roadRageTarget = PA;
    van.roadRageT = 14;
    addMarker(tx, tz, 0xfacc15, 1.8, 2.4);

    camera.position.set(ix - 15, liftCamClear(ix - 15, 58, iz - 15), iz - 15);
    camera.lookAt(ix, 0, iz - 20);
    camera.updateMatrixWorld(true);

    const rec = runAndRecord(van, 12.5, 1 / 30);
    addTrail(rec.samples);
    const finalDist = Math.hypot(van.pos.x - tx, van.pos.z - tz);
    cx = ix - 26; cz = iz + 30;
    cy = liftCamClear(cx, 66, cz);
    ax = ix - 4; ay = 1; az = iz - 22;
    facts = {
      onRoadPct: rec.onRoadPct + "%",
      wallHits: rec.wallHits,
      maxYawDeg: rec.maxYawDeg,
      finalDist: +finalDist.toFixed(1) + "m",
      endSpeed: +(van.v || 0).toFixed(1),
    };
  } else if (subject.shot === "gang-van-offroad-pursuit") {
    clearTestCars();
    // Open downtown city park: van starts on the bordering street facing TOWARD the park,
    // target stands out on open flat park grass ~24m off the road!
    const park = findOpenPark();
    const pPt = park ? findClearParkPoint(park, park.cx, park.cz) : { x: midIt.x - 25, z: midIt.z - 25 };
    const tx = pPt.x, tz = pPt.z;
    let nearR = null, bd = 1e9;
    for (const r of (A.roads || [])) {
      if (!r || r.len < 40) continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const d = r.vertical ? Math.abs(r.x - tx) + Math.max(0, Math.abs(tz - r.z) - r.len * 0.5)
                           : Math.abs(r.z - tz) + Math.max(0, Math.abs(tx - r.x) - r.len * 0.5);
      if (d < bd) { bd = d; nearR = r; }
    }
    movePlayerTo(tx, tz);
    // Spawn 28m down the bordering street pointing TOWARD the park target
    const targetAlong = nearR.vertical ? (tz - nearR.z) : (tx - nearR.x);
    const half = nearR.len * 0.44;
    let al0 = targetAlong - 28, dir0 = 1;
    if (al0 < -half) { al0 = Math.min(half, targetAlong + 28); dir0 = -1; }
    const van = spawnPlacedGangVan(gang0, nearR, al0, dir0, 0);
    const PA = (CBZ.city && CBZ.city.playerActor) ? (typeof CBZ.city.playerActor === "function" ? CBZ.city.playerActor() : CBZ.city.playerActor) : { pos: P.pos, isPlayer: true, dead: false };
    van.roadRageTarget = PA;
    van.roadRageT = 18;
    addMarker(tx, tz, 0xfacc15, 1.8, 2.4);

    camera.position.set(tx, liftCamClear(tx, 60, tz + 30), tz + 30);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld(true);

    const rec = runAndRecord(van, 14.0, 1 / 30);
    addTrail(rec.samples);
    const finalDist = Math.hypot(van.pos.x - tx, van.pos.z - tz);
    const offRoadReached = !CBZ.roadSegmentAt || !CBZ.roadSegmentAt(van.pos.x, van.pos.z, 2.0);
    const midX = (van.pos.x + tx) * 0.5, midZ = (van.pos.z + tz) * 0.5;
    cx = midX - 24; cz = midZ + 32;
    cy = liftCamClear(cx, 62, cz);
    ax = midX; ay = 1; az = midZ;
    facts = {
      wentOffRoad: offRoadReached ? "yes" : "no",
      wallHits: rec.wallHits,
      maxYawDeg: rec.maxYawDeg,
      finalDist: +finalDist.toFixed(1) + "m",
      endSpeed: +(van.v || 0).toFixed(1),
    };
  } else if (subject.shot === "gang-van-standdown-rejoin") {
    clearTestCars();
    // Place gang van off-road on open city park grass ~22m from the bordering street,
    // with stale car.road pointing to a DIFFERENT street across town!
    const park = findOpenPark();
    const pPt = park ? findClearParkPoint(park, park.cx, park.cz) : { x: midIt.x - 25, z: midIt.z - 25 };
    const bxc = pPt.x, bz = pPt.z;
    // Pick a stale road far from the park so BEFORE tries to crab sideways across blocks!
    let staleRoad = findGridRoad(false, midIt.x, midIt.z);
    for (const r of (A.roads || [])) {
      if (!r || r.vertical || r.len < 80) continue;
      if (Math.abs(r.z - bz) > 70) { staleRoad = r; break; }
    }
    let model = (CBZ.cityEcon && CBZ.cityEcon.carByName) ? CBZ.cityEcon.carByName("Bison Hauler") : null;
    model = Object.assign({}, model || { body: "van", detailStyle: "van" }, { color: gang0.color || 0xc0392b });
    const van = CBZ.cityMakeCar(bxc, bz, Math.PI * 0.5, false, model, 0.9);
    van.road = staleRoad;
    van.vertical = !!staleRoad.vertical;
    van.dirSign = 1;
    van.lane = 2.2; van.laneIdx = 0;
    van.ai = true; van.baseV = 11; van.v = 4; van._testVan = true;
    const PA = (CBZ.city && CBZ.city.playerActor) ? (typeof CBZ.city.playerActor === "function" ? CBZ.city.playerActor() : CBZ.city.playerActor) : { pos: P.pos, isPlayer: true, dead: false };
    van.npcDriver = { pos: van.pos, dead: false };
    van.roadRageTarget = PA;
    van.roadRageT = 0.01;

    camera.position.set(bxc - 18, liftCamClear(bxc - 18, 56, bz + 26), bz + 26);
    camera.lookAt(bxc, 0, bz);
    camera.updateMatrixWorld(true);

    const rec = runAndRecord(van, 12.0, 1 / 30);
    addTrail(rec.samples);
    const endSeg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(van.pos.x, van.pos.z, 3.0) : null;
    const audit = CBZ.roadTrafficAudit ? CBZ.roadTrafficAudit() : {};
    const midX = (bxc + van.pos.x) * 0.5, midZ = (bz + van.pos.z) * 0.5;
    cx = midX - 22; cz = midZ + 32;
    cy = liftCamClear(cx, 62, cz);
    ax = midX; ay = 1; az = midZ;
    facts = {
      rejoinedRoad: endSeg ? "yes" : "no",
      offSegment: audit.offSegment ?? "?",
      wallHits: rec.wallHits,
      maxYawDeg: rec.maxYawDeg,
      endSpeed: +(van.v || 0).toFixed(1),
    };
  } else if (subject.shot === "gang-van-closeup-corner") {
    clearTestCars();
    // Close-up shot of a gang van rounding an interior downtown corner in the right lane
    const hRoad = findGridRoad(false, midIt.x, midIt.z);
    const vRoad = findGridRoad(true, midIt.x, midIt.z);
    const ix = vRoad ? vRoad.x : midIt.x;
    const iz = hRoad ? hRoad.z : midIt.z;
    const tx = ix + 7.2, tz = iz - 42;
    movePlayerTo(tx, tz);
    const along = Math.max(-hRoad.len * 0.42, Math.min(hRoad.len * 0.42, (ix - 24) - hRoad.x));
    const van = spawnPlacedGangVan(gang0, hRoad, along, 1, 0);
    const PA = (CBZ.city && CBZ.city.playerActor) ? (typeof CBZ.city.playerActor === "function" ? CBZ.city.playerActor() : CBZ.city.playerActor) : { pos: P.pos, isPlayer: true, dead: false };
    van.roadRageTarget = PA;
    van.roadRageT = 10;

    camera.position.set(ix + 10, 6, iz + 12);
    camera.lookAt(ix, 1.5, iz);
    camera.updateMatrixWorld(true);

    const rec = runAndRecord(van, 4.4, 1 / 30);
    const h = van.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h);
    const rx = -fz, rz = fx;
    const vy = (van.group ? van.group.position.y : 0) + 1.2;
    // Pick a front 3/4 camera spot that is guaranteed outside any building collider
    const cands = [
      [van.pos.x + fx * 7.2 + rx * 4.2, vy + 2.4, van.pos.z + fz * 7.2 + rz * 4.2],
      [van.pos.x + fx * 7.2 - rx * 4.2, vy + 2.4, van.pos.z + fz * 7.2 - rz * 4.2],
      [van.pos.x - fx * 7.5 + rx * 3.5, vy + 2.8, van.pos.z - fz * 7.5 + rz * 3.5],
      [van.pos.x + fx * 4.5, vy + 5.5, van.pos.z + fz * 4.5],
    ];
    let picked = cands[0];
    if (CBZ.queryCollidersNear) {
      const buf = [];
      for (const cc of cands) {
        CBZ.queryCollidersNear(cc[0], cc[2], 1.5, buf);
        let hit = false;
        for (const col of buf) {
          if (col && col.minX != null && cc[0] >= col.minX - 0.8 && cc[0] <= col.maxX + 0.8 &&
              cc[2] >= col.minZ - 0.8 && cc[2] <= col.maxZ + 0.8 &&
              (col.maxY == null || col.maxY >= cc[1] - 0.5)) { hit = true; break; }
        }
        if (!hit) { picked = cc; break; }
      }
    }
    cx = picked[0]; cy = picked[1]; cz = picked[2];
    ax = van.pos.x; ay = vy; az = van.pos.z;
    const seg = CBZ.roadSegmentAt ? CBZ.roadSegmentAt(van.pos.x, van.pos.z, 2.5) : null;
    facts = {
      model: (van.model && van.model.name) || "van",
      onRoad: seg ? "yes" : "no",
      wallHits: rec.wallHits,
      steerDeg: Math.round((van._aiSteer || 0) * 57.3),
      wheelsPct: rec.wheelRolledPct + "%",
      speed: +(van.v || 0).toFixed(1),
    };
  }

  if (Array.isArray(CBZ.always)) {
    for (const a of CBZ.always) {
      if (a && a.order >= 95) { try { a.fn(0); } catch (_) {} }
    }
  }
  // Apply our shot camera AFTER CBZ.always so an active origin intro camera can never override Shot 1
  camera.position.set(cx, cy, cz);
  camera.lookAt(ax, ay, az);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  for (const ch of camera.children) ch.visible = false;
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:52px;left:22px;padding:4px 10px;border-radius:7px;background:rgba(10,16,23,.68);font-size:20px;font-weight:800;letter-spacing:-.015em;max-width:740px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:22px;padding:6px 10px;border-radius:7px;background:rgba(10,16,23,.62);color:#e4eef6;font-size:11.5px;font-weight:550;max-width:700px;line-height:1.4";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}=${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;bottom:20px;left:22px;padding:7px 11px;border-radius:7px;background:rgba(10,16,23,.84);font:600 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#dce8f2";
  return { ok: true, facts };
}

export default {
  id: "gang-vans-driving-fix",
  title: "Gang City — Gang Van & Drive-By Driving AI (Road-First + Smart Off-Road)",
  description: "Replaces erratic straight-line/wall-grinding gang van driving and stale-road crabbing with road-first roadGraph routing, Ackermann turn-rate physics, obstacle feelers, reverse-unstick, controlled off-road pursuit, and clean road re-entry.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageGangVansFix,
};

/* MILITARY BASE & AIRPORT FENCES — UNIFIED SOLID + KNOCK-DOWNABLE
   Before/after verification preset for Gang City.
   Verifies:
     1. Fort Brandt military base fence: looks like security chain-link with
        barbed-wire outriggers, stops walking on foot, and cars/tanks knock
        panels flat onto the ground and drive right over them (BEFORE: rigid
        unbreakable wall, bare box posts).
     2. Walking on foot across knocked-down Fort Brandt fence panels works
        cleanly while adjacent standing panels still block walking.
     3. Halloran Field airport fence: walking on foot is blocked solidly
        (BEFORE: zero collider, walk straight through).
     4. Halloran Field airport fence: driving a car knocks panels flat onto
        the ground and drives right over them (BEFORE: phases straight through
        an untouched standing fence).
     5. Cape Harbor Regional (rotated airport): exact oriented colliders block
        walking on foot and fold flat along the rotated fence normal when
        driven through. */

const subjects = [
  {
    id: "mil-fence-car-smash",
    label: "Fort Brandt Military Base — Car Knocks Down & Drives Over Fence",
    focus: "Driving a sedan straight into Fort Brandt's east perimeter fence. BEFORE: rigid unbreakable static collider stops the car dead on the outside against bare grey posts. AFTER: unified barbed-wire chain-link panels fold flat onto the ground and the car drives right over them into the base.",
    shot: "mil-fence-car-smash",
    phase: 0.30,
  },
  {
    id: "mil-fence-walk-over",
    label: "Fort Brandt Military Base — Walk Over Fallen Fence (Standing Still Blocks)",
    focus: "Walking on foot across the knocked-down Fort Brandt breach while verifying adjacent intact panels still block walking. BEFORE: fence stays standing and blocks the player outside. AFTER: player walks cleanly over the flattened chain-link panels while intact panels remain solid.",
    shot: "mil-fence-walk-over",
    phase: 0.30,
  },
  {
    id: "airport-fence-foot-solid",
    label: "Halloran Field Airport — Intact Fence Blocks Walking Through",
    focus: "Walking on foot straight toward Halloran Field's south perimeter fence. BEFORE: zero collision — player walks straight through the fence onto the airport. AFTER: per-bay solid colliders stop the player cleanly at the chain-link.",
    shot: "airport-fence-foot-solid",
    phase: 0.30,
  },
  {
    id: "airport-fence-car-smash",
    label: "Halloran Field Airport — Car Knocks Down & Drives Over Fence",
    focus: "Driving a sedan straight into Halloran Field's perimeter fence. BEFORE: car phases straight through an untouched standing fence with zero reaction. AFTER: contacted fence panels fold flat onto the ground and the car drives cleanly over them.",
    shot: "airport-fence-car-smash",
    phase: 0.30,
  },
  {
    id: "capeharbor-rotated-fence-smash",
    label: "Cape Harbor Regional (Rotated) — Oriented Fence Blocks Foot, Folds Under Car",
    focus: "Testing the rotated Cape Harbor Regional airfield fence (yaw 196 deg). BEFORE: walk and drive straight through an untouched standing fence. AFTER: exact oriented colliders block walking on foot and fold flat along the rotated normal when driven through.",
    shot: "capeharbor-rotated-fence-smash",
    phase: 0.30,
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms, stepMs) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (fn()) return true; } catch (_) {}
      await wait(stepMs || 150);
    }
    return false;
  };

  const setBanner = (lines) => {
    let el = document.getElementById("__baDiagOverlay");
    if (!lines || !lines.length) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "__baDiagOverlay";
      el.style.cssText =
        "position:fixed;left:16px;bottom:16px;z-index:99999;pointer-events:none;" +
        "padding:10px 14px;border-radius:8px;border:1px solid rgba(130,220,175,0.7);" +
        "background:rgba(10,13,18,0.88);color:#f3f6fa;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;" +
        "box-shadow:0 6px 20px rgba(0,0,0,0.45);max-width:760px;";
      document.body.appendChild(el);
    }
    el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  };

  const hideHud = (keepCanvasOnly) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__baDiagOverlay" || child.id === "__fenceFrame") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  const clearKeys = () => {
    if (!CBZ.keys) return;
    for (const k of ["w", "a", "s", "d", "shift", " ", "e", "f"]) CBZ.keys[k] = false;
  };

  const tick = (n, dt, phase, onStep) => {
    const step = dt || 1 / 30;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      if (CBZ.game) { CBZ.game.invuln = 999; CBZ.game.wanted = 0; CBZ.game.heat = 0; }
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
    }
  };

  const ensureExitVehicle = () => {
    clearKeys();
    if (CBZ.player && CBZ.player.driving) {
      if (CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} }
      if (CBZ.cityExitArmor) { try { CBZ.cityExitArmor(); } catch (_) {} }
    }
    if (CBZ.player) { CBZ.player.driving = false; CBZ.player._vehicle = null; CBZ.player._aircraft = null; }
  };

  const spawnAndDriveCar = (x, z, heading, ticks) => {
    ensureExitVehicle();
    const model = (CBZ.cityEcon && CBZ.cityEcon.carByName && (CBZ.cityEcon.carByName("SUV") || CBZ.cityEcon.carByName("Sedan"))) || null;
    const car = CBZ.cityMakeCar(x, z, heading, false, model, 0);
    if (!car) return null;
    car.ai = false; car.road = null; car.v = 0; car.vx = 0; car.vz = 0;
    car.heading = heading;
    car.pos.set(x, 0.1, z);
    if (car.group) { car.group.position.copy(car.pos); car.group.rotation.y = heading; }
    CBZ.player.pos.set(x, 0.2, z);
    CBZ.cityEnterVehicle(car, { instant: true });
    tick(4, 1 / 30, sub.phase || 0.30);
    CBZ.keys.w = true;
    tick(ticks || 75, 1 / 30, sub.phase || 0.30);
    CBZ.keys.w = false;
    tick(18, 1 / 30, sub.phase || 0.30); // let fallen fence finish settling onto ground
    return car;
  };

  // Walk player in world direction (dirX, dirZ) by setting camera yaw so W moves along (dirX, dirZ)
  const walkPlayer = (sx, sz, dirX, dirZ, ticks) => {
    ensureExitVehicle();
    const P = CBZ.player;
    P.pos.set(sx, 0.15, sz);
    P.vy = 0; P.vx = 0; P.vz = 0; P.speed = 0;
    // In physics.js, W moves along (-sin(cam.yaw), -cos(cam.yaw))
    const camYaw = Math.atan2(-dirX, -dirZ);
    if (CBZ.cam) { CBZ.cam.yaw = camYaw; CBZ.cam.pitch = 0.12; }
    tick(4, 1 / 30, sub.phase || 0.30);
    CBZ.keys.w = true;
    tick(ticks || 50, 1 / 30, sub.phase || 0.30, () => {
      if (CBZ.cam) CBZ.cam.yaw = camYaw;
    });
    CBZ.keys.w = false;
    tick(6, 1 / 30, sub.phase || 0.30);
    return { x: P.pos.x, y: P.pos.y, z: P.pos.z };
  };

  const countKnocked = (id) => {
    if (!CBZ.cityFenceAudit) return 0;
    const a = CBZ.cityFenceAudit();
    if (!id) return a.knocked;
    return (a.byId && a.byId[id] && a.byId[id].knocked) || 0;
  };

  const renderFrom = async (cx, cy, cz, lx, ly, lz) => {
    const cam = CBZ.camera;
    // Force fence group visibility update at the new camera position (>250 ms culler period)
    cam.position.set(cx, cy, cz);
    cam.lookAt(lx, ly, lz);
    cam.updateMatrixWorld(true);
    await wait(280);
    if (CBZ.stepSim) { try { CBZ.stepSim(1 / 120); } catch (_) {} }
    cam.position.set(cx, cy, cz);
    cam.lookAt(lx, ly, lz);
    cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") { try { CBZ.skySync(); } catch (_) {} }
    hideHud(true);
    CBZ.renderer.render(CBZ.scene, cam);
    let frame = document.getElementById("__fenceFrame");
    if (!frame) {
      frame = document.createElement("img");
      frame.id = "__fenceFrame";
      document.body.appendChild(frame);
    }
    frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:99990;pointer-events:none;";
    frame.src = CBZ.renderer.domElement.toDataURL("image/png");
    await frame.decode();
    await wait(80);
  };

  let S = window.__fencePresetSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")), 300000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
    }
    if (CBZ.game.mode !== "city" && CBZ.setMode) CBZ.setMode("city");
    if (CBZ.game.state !== "playing" && CBZ.startRun) CBZ.startRun();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, error: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.30);
    tick(20, 1 / 30, 0.30);
    await wait(150);

    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const fbx = -620 + (mOff.dx || 0), fbz = -700 + (mOff.dz || 0);
    const aOff = (CBZ.worldOff && CBZ.worldOff("airport")) || { dx: 0, dz: 0 };
    const aMinX = -900 + (aOff.dx || 0), aMinZ = -280 + (aOff.dz || 0);
    const chOff = (CBZ.worldOff && CBZ.worldOff("capeharbor")) || { dx: 0, dz: 0 };
    const chApX = 430 + (chOff.dx || 0) + 380, chApZ = 175 + (chOff.dz || 0) + 625;
    const chYaw = 0.28 + Math.PI;

    S = window.__fencePresetSeq = {
      fbx, fbz, milEastX: fbx + 240, milTestZ: fbz + 95,
      aMinX, aMinZ, airSouthZ: aMinZ + 27,
      chApX, chApZ, chYaw,
    };
  }

  const phase = sub.phase != null ? sub.phase : 0.30;
  setBanner(null);

  // =========================================================================
  // SHOT 1: Fort Brandt Military Base — Car Smashes Through & Drives Over Fence
  // =========================================================================
  if (sub.shot === "mil-fence-car-smash") {
    const fx = S.milEastX, fz = S.milTestZ;
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fx, fz, 700); } catch (_) {} }
    tick(10, 1 / 30, phase);

    // 1) Foot check from inside base tarmac walking east (+X) into intact east fence
    const footRes = walkPlayer(fx - 3.0, fz - 18, 1, 0, 45);
    const footBlocked = footRes.x < fx - 0.1;

    // 2) Drive a car from inside Fort Brandt (fx - 11) east (+X) through east fence
    const k0 = countKnocked("military:perimeter");
    const car = spawnAndDriveCar(fx - 11, fz, Math.PI / 2, 95);
    const carEndX = car ? car.pos.x : fx - 11;
    const crossed = carEndX > fx + 2.0;
    const kDelta = countKnocked("military:perimeter") - k0;

    // 3) Bonus blast check 45 m south on the east fence
    let blastKnocked = 0;
    if (CBZ.cityPropsBlast) {
      const kb0 = countKnocked("military:perimeter");
      CBZ.cityPropsBlast(fx - 1.5, 1.0, fz + 45, 7.0, 2.2, { byPlayer: true });
      tick(18, 1 / 30, phase);
      blastKnocked = countKnocked("military:perimeter") - kb0;
    }

    S.milCar = car;
    setBanner([
      `<b>Fort Brandt Military Base — East Perimeter Fence</b>`,
      `Foot vs Intact Fence: ${footBlocked ? "BLOCKED (solid)" : "PHASED THRU"} | Car Crossed Fence: ${crossed ? "YES (drove over)" : "NO (stopped dead!)"}`,
      `Panels Knocked by Car: ${kDelta} | Blast Knockdown: ${blastKnocked} | Car X: ${carEndX.toFixed(1)} (fence X: ${fx.toFixed(1)})`,
    ]);
    await renderFrom(fx - 11.5, 4.6, fz + 11.5, fx + 2.5, 1.1, fz);
    return {
      ok: true,
      metrics: { footBlocked: footBlocked ? 1 : 0, carCrossed: crossed ? 1 : 0, knockedByCar: kDelta, blastKnocked, carEndX: +carEndX.toFixed(2) },
    };
  }

  // =========================================================================
  // SHOT 2: Fort Brandt — Walk Over Knocked-Down Breach vs Intact Fence
  // =========================================================================
  if (sub.shot === "mil-fence-walk-over") {
    const fx = S.milEastX, fz = S.milTestZ;
    // Park car slightly further past the breach so the flattened fence is clearly visible
    if (S.milCar && S.milCar.pos && S.milCar.pos.x > fx + 1) {
      ensureExitVehicle();
      S.milCar.pos.x = fx + 10.5;
      if (S.milCar.group) S.milCar.group.position.copy(S.milCar.pos);
    }
    // Walk player straight from inside (fx - 3.2) east (+X) across the knocked-down breach
    const walkOver = walkPlayer(fx - 3.2, fz, 1, 0, 55);
    const walkedOver = walkOver.x > fx + 1.0;
    // Also verify intact panel 18 m away still blocks walking
    const intactProbe = { x: fx - 0.1, z: fz - 18, y: 0.1 };
    if (CBZ.collide) CBZ.collide(intactProbe, 0.38, 0.42, 1.75);
    const intactStillSolid = Math.abs(intactProbe.x - (fx - 0.1)) > 0.05;

    setBanner([
      `<b>Fort Brandt — Walking Over Knocked-Down Fence Breach</b>`,
      `Walk Over Fallen Fence: ${walkedOver ? "YES (clear pass)" : "NO (blocked!)"} | Adjacent Standing Fence Solid: ${intactStillSolid ? "YES" : "NO"}`,
      `Player X: ${walkOver.x.toFixed(1)} (started ${(fx - 3.2).toFixed(1)}, fence at ${fx.toFixed(1)})`,
    ]);
    await renderFrom(fx - 7.5, 3.2, fz + 8.5, fx + 1.5, 0.9, fz);
    return {
      ok: true,
      metrics: { walkedOver: walkedOver ? 1 : 0, intactStillSolid: intactStillSolid ? 1 : 0, playerX: +walkOver.x.toFixed(2) },
    };
  }

  // =========================================================================
  // SHOT 3: Halloran Field Airport — Standing Fence Blocks Walking Through
  // =========================================================================
  if (sub.shot === "airport-fence-foot-solid") {
    // South airside fence at AIR_S = A_MINZ + 27: flat airport access corridor on
    // the south side, flat runway strip on the north side.
    const ax = S.aMinX + 420, az = S.airSouthZ;
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(ax, az, 700); } catch (_) {} }
    tick(10, 1 / 30, phase);

    // Walk straight north (+Z) toward Halloran's airside fence at z = az
    const res = walkPlayer(ax, az - 3.2, 0, 1, 55);
    const footBlocked = res.z < az - 0.1;

    // Also verify outer perimeter fence at A_MINZ is solid
    const perimProbe = { x: ax, z: S.aMinZ - 0.1, y: 0.1 };
    if (CBZ.collide) CBZ.collide(perimProbe, 0.38, 0.42, 1.75);
    const perimSolid = Math.abs(perimProbe.z - (S.aMinZ - 0.1)) > 0.05;

    setBanner([
      `<b>Halloran Field Airport — Standing Airside Fence vs Player On Foot</b>`,
      `Foot Blocked by Airside Fence: ${footBlocked ? "YES (solid!)" : "NO — WALKED RIGHT THROUGH!"} | Outer Perimeter Solid: ${perimSolid ? "YES" : "NO"}`,
      `Player Z: ${res.z.toFixed(2)} (started ${(az - 3.2).toFixed(1)}, fence at ${az.toFixed(1)})`,
    ]);
    await renderFrom(ax + 6.5, 2.8, az - 6.5, ax, 1.2, az + 1.0);
    return {
      ok: true,
      metrics: { footBlocked: footBlocked ? 1 : 0, perimSolid: perimSolid ? 1 : 0, playerZ: +res.z.toFixed(2) },
    };
  }

  // =========================================================================
  // SHOT 4: Halloran Field Airport — Car Knocks Down & Drives Over Fence
  // =========================================================================
  if (sub.shot === "airport-fence-car-smash") {
    const ax = S.aMinX + 460, az = S.airSouthZ;
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(ax, az, 700); } catch (_) {} }
    tick(8, 1 / 30, phase);

    const k0 = countKnocked("halloran:airside");
    const car = spawnAndDriveCar(ax, az - 12, 0, 72); // heading 0 = +Z into south airside fence
    const carEndZ = car ? car.pos.z : az - 12;
    const crossed = carEndZ > az + 2.0;
    const kDelta = countKnocked("halloran:airside") - k0;

    // Also verify walking over the knocked-down airport fence works cleanly
    const walkOver = walkPlayer(ax, az - 3.0, 0, 1, 50);
    const walkedOver = walkOver.z > az + 0.8;
    // Restore camera-nice view (keep car parked just beyond the fallen panels)
    if (car && car.pos && car.pos.z > az + 1) {
      car.pos.z = Math.max(car.pos.z, az + 8.5);
      if (car.group) car.group.position.copy(car.pos);
    }

    const rba = CBZ.roadBlockAudit ? CBZ.roadBlockAudit() : null;
    setBanner([
      `<b>Halloran Field Airport — Car Knocks Down & Drives Over Airside Fence</b>`,
      `Car Crossed: ${crossed ? "YES" : "NO"} | Panels Knocked Flat: ${kDelta} | Walk Over Fallen: ${walkedOver ? "YES" : "NO"}`,
      `Car Z: ${carEndZ.toFixed(1)} (fence Z: ${az.toFixed(1)}) | Road Crossings: ${rba ? (rba.crossingsRemaining || 0) : "n/a"}`,
    ]);
    await renderFrom(ax + 11.5, 4.6, az - 11.0, ax, 1.1, az + 2.5);
    return {
      ok: true,
      metrics: {
        carCrossed: crossed ? 1 : 0,
        knockedByCar: kDelta,
        walkedOver: walkedOver ? 1 : 0,
        carEndZ: +carEndZ.toFixed(2),
      },
    };
  }

  // =========================================================================
  // SHOT 5: Cape Harbor Regional (Rotated Airport) — Oriented Fence Test
  // =========================================================================
  if (sub.shot === "capeharbor-rotated-fence-smash") {
    const apX = S.chApX, apZ = S.chApZ, yaw = S.chYaw;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const toW = (lx, lz) => ({ x: apX + lx * cY + lz * sY, z: apZ - lx * sY + lz * cY });
    // Landside/airside fence is local [90.3, 212, 525, 212]; flat airport ground on
    // BOTH sides (extent z: -92..322). Local -Z points inward into airside!
    const inX = -sY, inZ = -cY;
    const fPt = toW(230, 212);
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fPt.x, fPt.z, 700); } catch (_) {} }
    tick(12, 1 / 30, phase);

    // 1) Foot check on rotated fence 18 m further east (lx = 248, starting lz = 215.2 walking -Z)
    const fFootStart = toW(248, 215.2);
    const footRes = walkPlayer(fFootStart.x, fFootStart.z, inX, inZ, 50);
    const fdx = footRes.x - apX, fdz = footRes.z - apZ;
    const footLocalZ = fdx * sY + fdz * cY;
    const footBlocked = footLocalZ > 212.1;

    // 2) Drive a car inward along local -Z from lz = 224 through rotated fence at lz = 212
    const k0 = countKnocked("capeharbor-air:fence");
    const cStart = toW(230, 224);
    const driveHeading = Math.atan2(inX, inZ);
    const car = spawnAndDriveCar(cStart.x, cStart.z, driveHeading, 74);
    const cdx = (car ? car.pos.x : cStart.x) - apX, cdz = (car ? car.pos.z : cStart.z) - apZ;
    const carLocalZ = cdx * sY + cdz * cY;
    const crossed = carLocalZ < 210.0;
    const kDelta = countKnocked("capeharbor-air:fence") - k0;

    setBanner([
      `<b>Cape Harbor Regional (Rotated Airfield) — Oriented Knock-Downable Fence</b>`,
      `Foot Blocked: ${footBlocked ? "YES (solid!)" : "NO (phased thru!)"} | Car Crossed: ${crossed ? "YES" : "NO"} | Panels Knocked: ${kDelta}`,
      `Car Local Z: ${carLocalZ.toFixed(1)} (fence at 212.0) | Foot Local Z: ${footLocalZ.toFixed(2)}`,
    ]);
    const camW = toW(241.5, 223.5), lookW = toW(230, 209.5);
    await renderFrom(camW.x, 4.6, camW.z, lookW.x, 1.1, lookW.z);
    return {
      ok: true,
      metrics: {
        footBlocked: footBlocked ? 1 : 0,
        carCrossed: crossed ? 1 : 0,
        knockedByCar: kDelta,
        carLocalZ: +carLocalZ.toFixed(2),
      },
    };
  }

  return { ok: false, error: "unknown shot: " + sub.shot };
}

export default {
  id: "base-airport-fences",
  title: "Military Base & Airport Fences — Solid & Knock-Downable",
  defaultBefore: "origin/main",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (unified knock-downable fences)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageAll,
};

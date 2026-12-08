/* GANG CITY CAR DRIVERS OVERHAUL
   Before/after visual verification preset comparing Gang City's car drivers:
     1. Civilian sedan driver close-up (windshield 3/4 view — sculpted human vs 5-box Lego blob)
     2. Side-window driver profile (verifying arms & hands gripping the steering wheel, neck/profile/hair)
     3. Police Interceptor patrol cruiser driver (uniformed officer with peaked cap, badge, tie, shades)
     4. SWAT Armored Truck (BearCat) driver (ballistic helmet, goggles, balaclava, plate carrier — zero grey glow, zero civilians)
     5. Fire Engine & Ambulance emergency drivers (firefighter helmet + turnout stripes, EMS uniform)
     6. Busy downtown intersection (6 civilian cars within 15 m — rig promotion budget & zero Lego drivers) */

const subjects = [
  {
    id: "civilian-driver-closeup",
    label: "01 · Civilian Traffic Driver — Windshield Close-Up",
    focus: "Close front-3/4 look through a civilian sedan's windshield in traffic. BEFORE: 5 flat chalky-grey BoxGeometry cubes (floating square head, no face/hair/neck, straight-down stick arms). AFTER: sculpted human using character.js head/face/hair, layered jacket/collar/seatbelt, and arms gripping the steering wheel.",
    shot: "civilian-driver-closeup",
  },
  {
    id: "driver-side-profile",
    label: "02 · Driver Side-Window Profile — Arms on Steering Wheel",
    focus: "Close side-window view into the driver's seat. BEFORE: boxy Lego torso with straight vertical box arms hanging down beside the body and a gap under the cube head. AFTER: anatomically contoured head/neck/hair/shoulders, bent elbows, forearms reaching forward, and curled hands holding the steering wheel.",
    shot: "driver-side-profile",
  },
  {
    id: "police-cruiser-driver",
    label: "03 · Police Patrol Cruiser — Uniformed Officer Driver",
    focus: "Close windshield look into a Police Interceptor cruiser. BEFORE: chalky grey-washed square Lego cube (emissive 0x5a5f68 washes out dark navy). AFTER: uniformed police officer with sculpted face, peaked police cap with silver shield, navy shirt, tie, chest badge, epaulettes, and hands on the wheel (0 civilians).",
    shot: "police-cruiser-driver",
  },
  {
    id: "swat-bearcat-driver",
    label: "04 · SWAT Armored Truck — Tactical Operator Driver",
    focus: "Close windshield look into a SWAT BearCat. BEFORE: dark helmet washed into a glowing light-grey Lego square by flat emissive. AFTER: dark ballistic tactical helmet, smoked goggles, matte balaclava, MOLLE plate carrier vest, and gloved hands gripping the wheel (0 civilians).",
    shot: "swat-bearcat-driver",
  },
  {
    id: "fire-ems-drivers",
    label: "05 · Fire Engine & Ambulance — Emergency Drivers",
    focus: "Fire Engine and Ambulance parked side-by-side in traffic mode. BEFORE: identical flat grey-blue Lego blocks. AFTER: firefighter with traditional helmet/brass shield & hi-vis turnout stripes, and paramedic in navy EMS uniform with reflective shoulder bands.",
    shot: "fire-ems-drivers",
  },
  {
    id: "intersection-six-cars",
    label: "06 · Downtown Intersection — 6 Near Traffic Cars",
    focus: "Six civilian traffic cars queued within 15 m of the player. BEFORE: OCC_RIG_CARS=3 leaves half the cars right in front of you as chalky Lego cubes. AFTER: up to 8 near cars promote to full live character rigs (and every remaining car uses the sculpted human mesh) — zero Lego drivers anywhere.",
    shot: "intersection-six-cars",
  },
];

async function stageCarDrivers(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      if (child.id === "__carDriversOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__carDriversSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const btn = document.getElementById("playBtn");
      if (btn) btn.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.32); } catch (_) {} // crisp bright afternoon sun angled onto front windshields
    window.requestAnimationFrame = function () { return 0; };
    await wait(500);
    for (let i = 0; i < 45; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }

    const cam = new T.PerspectiveCamera(34, 16 / 10, 0.05, 2000);
    const overlay = document.createElement("div");
    overlay.id = "__carDriversOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;" +
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__carDriversSeq = { cam, overlay, cars: [], savedCars: [] };
    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          S.cam.aspect = r.domElement.width / r.domElement.height;
          S.cam.updateProjectionMatrix();
          try { if (CBZ.skyDome && CBZ.skyDome.parent) CBZ.skyDome.parent.position.copy(S.cam.position); } catch (_) {}
          r.render(CBZ.scene, S.cam);
        } catch (_) {}
      },
    };
  }

  hideHud();
  const sub = input.subject || {};
  const paintOverlay = (facts) => {
    const q = (k) => S.overlay.querySelector("[data-" + k + "]");
    const side = q("side"), name = q("name"), focus = q("focus"), f = q("facts");
    side.textContent = input.side === "before" ? (input.beforeLabel || "BEFORE") : (input.afterLabel || "AFTER");
    side.style.cssText = "position:absolute;left:18px;top:14px;font:700 13px/1 sans-serif;letter-spacing:.14em;padding:7px 10px;border-radius:4px;background:" +
      (input.side === "before" ? "#8d2323" : "#1f6f3a");
    name.textContent = sub.label || sub.id || "";
    name.style.cssText = "position:absolute;left:18px;top:44px;font:700 19px/1.2 sans-serif";
    focus.textContent = sub.focus || "";
    focus.style.cssText = "position:absolute;left:18px;right:18px;top:70px;font:400 12px/1.35 sans-serif;opacity:.88;max-width:820px";
    f.textContent = facts || "";
    f.style.cssText = "position:absolute;left:18px;right:18px;bottom:14px;font:500 12px/1.3 monospace;opacity:.92";
  };

  // Pick a clear road point facing sunlight (south-east / south) so windshields are brightly illuminated
  const A = CBZ.city && CBZ.city.arena;
  let sx = 0, sz = 0, heading = 0, vertical = true;
  if (A && A.roads && A.roads.length) {
    const r = A.roads[0];
    sx = r.x; sz = r.z; vertical = !!r.vertical;
    heading = vertical ? 0 : Math.PI / 2;
  }
  const sy = (CBZ.floorAt && CBZ.floorAt(sx, sz)) || 0;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading);

  // Clean up previously staged cars
  for (const old of S.cars) {
    try { if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(old); } catch (_) {}
    if (old && old.group && old.group.parent) old.group.parent.remove(old.group);
    if (CBZ.cityCars) { const i = CBZ.cityCars.indexOf(old); if (i >= 0) CBZ.cityCars.splice(i, 1); }
  }
  S.cars.length = 0;

  // Move any nearby ambient cars out of our stage zone so they never photobomb the shots
  for (const c of (CBZ.cityCars || [])) {
    if (!c || !c.pos) continue;
    if (Math.hypot(c.pos.x - sx, c.pos.z - sz) < 28) {
      c.pos.x += rx * 65;
      c.pos.z += rz * 65;
      if (c.group) c.group.position.set(c.pos.x, c.pos.y || 0, c.pos.z);
    }
  }

  const spawnStaged = (model, ox, oz, extraHeading, flags) => {
    const px = sx + fx * oz + rx * ox;
    const pz = sz + fz * oz + rz * ox;
    const h = heading + (extraHeading || 0);
    const car = CBZ.cityMakeCar(px, pz, h, vertical, model, 0.2);
    if (!car) return null;
    car.ai = true;
    car.v = 0;
    car.baseV = 0;
    if (flags) Object.assign(car, flags);
    if (car.group) car.group.visible = true;
    car._stagePos = { x: px, y: (CBZ.floorAt && CBZ.floorAt(px, pz)) || sy, z: pz, h };
    S.cars.push(car);
    return car;
  };

  const EK = CBZ.emergencyKit;
  const sedanModel = { name: "Bison Vista", brand: "bison", maker: "VLT", value: 3800, color: 0x3c6fd6, s: 1.05, body: "sedan", detailStyle: "tesla-3", designStyle: "vista" };
  const coupeModel = { name: "Adler 901 Turbo", brand: "adler", maker: "VLT", value: 69000, color: 0xc93535, s: 0.96, body: "coupe", detailStyle: "porsche", designStyle: "adler901" };
  const suvModel   = { name: "Bison Frontier", brand: "bison", maker: "VLT", value: 12000, color: 0x44505e, s: 1.15, body: "suv", detailStyle: "suv", designStyle: "frontier" };
  const cabModel   = { name: "Metro Cab", brand: "bison", value: 3000, color: 0xf2c43d, s: 1.0, body: "sedan", detailStyle: "tesla-3", livery: "taxi", designStyle: "cab" };
  const muscleModel = { name: "Bison Stampede", brand: "bison", maker: "VLT", value: 17000, color: 0x262a33, s: 1.08, body: "muscle", detailStyle: "muscle", designStyle: "stampede" };
  const hatchModel = { name: "Kotori Pip", brand: "kotori", maker: "KAI", value: 2800, color: 0x4b9468, s: 0.95, body: "hatch", detailStyle: "hatch", designStyle: "pip" };
  const policeModel = (EK && EK.models && EK.models.interceptor && EK.models.interceptor[0]) ||
    { name: "Police Interceptor", value: 4200, color: 0x111317, body: "suv", detailStyle: "interceptor", livery: "police", unit: "12" };
  const swatModel = (EK && EK.models && EK.models.bearcat) ||
    { name: "SWAT Armored Truck", value: 12000, color: 0x15181b, body: "truck", detailStyle: "bearcat", armor: 0.6, s: 1 };
  const fireModel = (EK && EK.models && EK.models.firetruck) ||
    { name: "Fire Engine", value: 195000, color: 0xb3121a, body: "truck", detailStyle: "firetruck", livery: "fire", s: 1 };
  const ambModel = (EK && EK.models && EK.models.ambulance) ||
    { name: "Ambulance", value: 78000, color: 0xf2f4f6, body: "van", detailStyle: "ambulance", livery: "ambulance", s: 1 };

  let simCamFar = true;
  let camPos = null, camLook = null;

  if (sub.shot === "civilian-driver-closeup") {
    // Two civilian cars side by side; keep CBZ.camera 50m away so we inspect occGeo directly
    spawnStaged(sedanModel, -1.25, 0, 0.04);
    spawnStaged(suvModel,    1.25, 0.2, -0.04);
    camPos  = new T.Vector3(sx + fx * 4.5 + rx * 0.45, sy + 1.54, sz + fz * 4.5 + rz * 0.45);
    camLook = new T.Vector3(sx + fx * 0.05 + rx * 0.35, sy + 1.12, sz + fz * 0.05 + rz * 0.35);
  } else if (sub.shot === "driver-side-profile") {
    spawnStaged(sedanModel, 0, 0, 0);
    // Car local +X (driver's left side) is (+rx, +rz) = (+cos h, -sin h)
    camPos  = new T.Vector3(sx + fx * 0.85 + rx * 2.35, sy + 1.36, sz + fz * 0.85 + rz * 2.35);
    camLook = new T.Vector3(sx + fx * 0.05 + rx * 0.35, sy + 1.04, sz + fz * 0.05 + rz * 0.35);
  } else if (sub.shot === "police-cruiser-driver") {
    simCamFar = false; // inside 24m to ALSO verify 0 civilian peds promoted into police cruiser
    spawnStaged(policeModel, 0, 0, 0, { _patrolCar: true });
    camPos  = new T.Vector3(sx + fx * 3.3 + rx * 1.15, sy + 1.56, sz + fz * 3.3 + rz * 1.15);
    camLook = new T.Vector3(sx + fx * 0.15 + rx * 0.36, sy + 1.24, sz + fz * 0.15 + rz * 0.36);
  } else if (sub.shot === "swat-bearcat-driver") {
    simCamFar = false; // inside 24m to verify 0 civilians promoted into SWAT van
    spawnStaged(swatModel, 0, 0, 0, { _swatVan: true });
    camPos  = new T.Vector3(sx + fx * 4.2 + rx * 1.25, sy + 2.22, sz + fz * 4.2 + rz * 1.25);
    camLook = new T.Vector3(sx + fx * 0.35 + rx * 0.45, sy + 1.88, sz + fz * 0.35 + rz * 0.45);
  } else if (sub.shot === "fire-ems-drivers") {
    spawnStaged(fireModel, -1.75, 0.0, 0.04, { _emergency: true });
    spawnStaged(ambModel,   1.85, 0.3, -0.04, { _emergency: true });
    camPos  = new T.Vector3(sx + fx * 6.8 + rx * 0.55, sy + 2.22, sz + fz * 6.8 + rz * 0.55);
    camLook = new T.Vector3(sx + fx * 0.5 + rx * 0.45, sy + 1.72, sz + fz * 0.5 + rz * 0.45);
  } else {
    // 6 civilian cars queued at an intersection within 15 m of camera
    simCamFar = false;
    spawnStaged(sedanModel,  -2.2,  1.2,  0.02);
    spawnStaged(coupeModel,   0.0,  0.4,  0.00);
    spawnStaged(cabModel,     2.2,  1.0, -0.03);
    spawnStaged(suvModel,    -2.2, -4.4,  0.01);
    spawnStaged(muscleModel,  0.0, -5.0,  0.00);
    spawnStaged(hatchModel,   2.2, -4.6, -0.02);
    camPos  = new T.Vector3(sx + fx * 7.2 + rx * 0.3, sy + 2.15, sz + fz * 7.2 + rz * 0.3);
    camLook = new T.Vector3(sx - fx * 1.2,            sy + 1.10, sz - fz * 1.2);
  }

  // Park player off to the side out of frame (52m away on simCamFar shots so
  // stepSim camera stays past occRigD and tests occGeo directly on both sides)
  const playerOff = simCamFar ? 52 : 28;
  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(sx + rx * playerOff, sy + 0.05, sz + rz * playerOff);
    CBZ.player.vy = 0; CBZ.player.grounded = true; CBZ.player.speed = 0;
  }

  S.cam.position.copy(camPos);
  S.cam.lookAt(camLook);
  S.cam.updateProjectionMatrix();
  S.cam.updateMatrixWorld(true);

  // Position CBZ.camera far (for direct occGeo inspection) or near (for promotion test)
  const simCamPos = simCamFar
    ? new T.Vector3(sx + rx * 52, sy + 4, sz + rz * 52)
    : camPos.clone();

  const steps = simCamFar ? 30 : 90;
  for (let i = 0; i < steps; i++) {
    for (const c of S.cars) {
      c.pos.set(c._stagePos.x, c._stagePos.y, c._stagePos.z);
      c.heading = c._stagePos.h;
      c.v = 0; c.ai = true;
      if (c.group) c.group.visible = true;
    }
    if (CBZ.camera) CBZ.camera.position.copy(simCamPos);
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    try { CBZ.stepSim(1 / 60); } catch (_) {}
    if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.wanted = 0; }
  }
  // Ensure staged cars are visible (never proxied) for crisp inspection
  for (const c of S.cars) {
    if (c._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(c);
    if (c.group) c.group.visible = true;
  }

  // Measure metrics
  let driverTris = 0, promotedRigs = 0, civilianInService = 0;
  for (const c of S.cars) {
    if (c.occ && c.occ.seats) {
      for (const st of c.occ.seats) {
        if (st.ped) {
          promotedRigs++;
          if ((c._swatVan || c._patrolCar || c._emergency) && !st.ped.swat && st.ped.kind !== "cop") civilianInService++;
        } else if (st.blob && st.blob.geometry && st.blob.geometry.attributes && st.blob.geometry.attributes.position) {
          const g = st.blob.geometry;
          const cnt = g.index ? g.index.count : g.attributes.position.count;
          driverTris += Math.round(cnt / 3);
        }
      }
    }
  }
  const audit = CBZ.carOccupancyAudit ? CBZ.carOccupancyAudit() : {};
  const metrics = {
    driverTris,
    promotedRigs,
    civilianInService,
    rigCap: audit.rigCap || 0,
  };
  paintOverlay(
    `stagedCars=${S.cars.length}  promotedRigs=${promotedRigs}  rigCap=${metrics.rigCap}  ` +
    `blobDriverTris=${driverTris}  civilianInService=${civilianInService}`
  );
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics };
}

export default {
  id: "car-drivers-fix",
  title: "Gang City: Realistic Car Drivers Overhaul",
  description: "Replaces the 5-box chalky Lego-man car occupant meshes with anatomically sculpted humans (real character.js head/face/hair + headwear.js hats/helmets + layered outfits/seatbelts + hands on wheel), removes chalky emissive wash, and fixes rig promotion budget/deadlock.",
  viewport: { width: 1280, height: 800 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    driverTris: { label: "sculpted driver mesh triangles", unit: "tris", better: "higher" },
    promotedRigs: { label: "promoted full character rigs in staged cars", unit: "count", better: "higher" },
    civilianInService: { label: "civilian peds in service vehicles", unit: "count", better: "lower" },
  },
  subjects,
  stage: stageCarDrivers,
};

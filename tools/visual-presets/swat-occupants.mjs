/* SWAT van & police cruiser occupancy, for ba / tools/visual-compare.mjs.

   Stages a live SWAT Armored Truck (BearCat) and a Police Interceptor patrol
   cruiser within 12 m of the camera (inside OCC_RIG_D = 24 m) with ai = true,
   steps the sim so vehicles.js syncOccupants / occPromote runs, and checks:
     1) Zero civilian peds are drafted/spawned into SWAT vans or patrol cars.
     2) The seated silhouettes visible through the glass wear SWAT/police
        uniforms rather than bright civilian street shirts. */

const subjects = [
  {
    id: "swat-van-cab",
    label: "SWAT Armored Truck — cab & windshield (within 24 m)",
    kind: "swat",
    focus: "Before: occPromote drafts/spawns random civilian peds into the SWAT van's front seats. After: 0 civilians promoted; dark tactical SWAT silhouettes behind the glass.",
  },
  {
    id: "patrol-cruiser-cab",
    label: "Police Patrol Cruiser — cab & windshield (within 24 m)",
    kind: "police",
    focus: "Before: occPromote drafts/spawns random civilian peds into the police interceptor. After: 0 civilians promoted; navy-uniformed police silhouettes behind the glass.",
  },
];

async function stageSwatOcc(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
      child.style.visibility = "hidden";
    }
  };

  let S = window.__swatOccSeq;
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
      if (CBZ.game.state === "playing") return true;
      const button = document.getElementById("playBtn");
      if (button) button.click();
      return CBZ.game.state === "playing";
    }, 120000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(700);
    for (let i = 0; i < 45; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; try { CBZ.stepSim(1 / 60); } catch (_) {} }

    const cam = new T.PerspectiveCamera(36, 16 / 10, 0.05, 2000);
    S = window.__swatOccSeq = { cam, cars: [] };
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
  const sub = input.subject;
  const EK = CBZ.emergencyKit;
  const model = sub.kind === "swat"
    ? ((EK && EK.models && EK.models.bearcat) || { name: "SWAT Armored Truck", value: 12000, color: 0x15181b, body: "truck", detailStyle: "bearcat", armor: 0.6, s: 1 })
    : ((EK && EK.models && EK.models.interceptor && EK.models.interceptor[0]) || { name: "Police Interceptor", value: 4200, color: 0x111317, body: "suv", detailStyle: "interceptor", livery: "police", unit: "12" });

  // Place on a clear street road point and put camera + player right beside it
  // (within OCC_RIG_D = 24 m so syncOccupants attempts promotion).
  const A = CBZ.city && CBZ.city.arena;
  let sx = 0, sz = 0, heading = 0, vertical = false;
  if (A && A.roads && A.roads.length) {
    const r = A.roads[0];
    sx = r.x; sz = r.z; vertical = !!r.vertical;
    heading = vertical ? 0 : Math.PI / 2;
  }
  const sy = (CBZ.floorAt && CBZ.floorAt(sx, sz)) || 0;
  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(sx + 8, sy + 0.05, sz + 8);
    CBZ.player.vy = 0; CBZ.player.grounded = true; CBZ.player.speed = 0;
  }

  // Clear previously staged car
  for (const old of S.cars) {
    if (old && old.group && old.group.parent) old.group.parent.remove(old.group);
    if (CBZ.cityCars) { const idx = CBZ.cityCars.indexOf(old); if (idx >= 0) CBZ.cityCars.splice(idx, 1); }
  }
  S.cars.length = 0;

  const car = CBZ.cityMakeCar(sx, sz, heading, vertical, model, 0.2);
  if (!car) return { ok: false, err: "cityMakeCar failed" };
  car.ai = true;
  car.v = 0;
  car.baseV = 0;
  if (sub.kind === "swat") car._swatVan = true;
  else car._patrolCar = true;
  S.cars.push(car);

  // Put CBZ.camera within 10 m so syncOccupants's d2 < OCC_RIG_D2 triggers
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading);
  const dist = sub.kind === "swat" ? 5.6 : 4.6;
  const side = sub.kind === "swat" ? 2.4 : 1.9;
  const eyeY = sub.kind === "swat" ? 2.25 : 1.65;
  const aimY = sub.kind === "swat" ? 1.55 : 1.12;
  S.cam.position.set(sx + fx * dist + rx * side, sy + eyeY, sz + fz * dist + rz * side);
  S.cam.lookAt(sx + fx * 0.6, sy + aimY, sz + fz * 0.6);
  S.cam.updateProjectionMatrix();
  S.cam.updateMatrixWorld(true);
  if (CBZ.camera) CBZ.camera.position.copy(S.cam.position);

  // Step 90 frames (1.5 s) so syncOccupants / occPromote runs multiple times
  for (let i = 0; i < 90; i++) {
    car.pos.set(sx, sy, sz);
    car.v = 0;
    car.ai = true;
    if (CBZ.camera) CBZ.camera.position.copy(S.cam.position);
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    try { CBZ.stepSim(1 / 60); } catch (_) {}
  }

  let civilianRigs = 0;
  if (car.occ && car.occ.seats) {
    for (const st of car.occ.seats) {
      if (st.ped && !st.ped.swat && st.ped.kind !== "cop") civilianRigs++;
    }
  }
  const metrics = { civilianRigs };
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics };
}

export default {
  id: "swat-occupants",
  title: "Gang City: No Civilians in SWAT & Police Vehicles",
  description: "Verifies that vehicles.js never drafts/spawns civilian peds into SWAT Armored Trucks or Police Patrol Cruisers within promotion range (24 m), and uses uniform silhouettes.",
  viewport: { width: 1280, height: 800 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    civilianRigs: { label: "civilian peds spawned in service vehicle", unit: "count", better: "lower" },
  },
  subjects,
  stage: stageSwatOcc,
};

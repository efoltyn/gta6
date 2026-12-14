/* CAR-FRONT CLIMBING vs VAULTING SEPARATION
   Before/after visual preset comparing origin/main (16e7b44c) vs our fix:
     1. Diagonal sidewalk approach onto front hood (W+Space, no Shift):
        BEFORE: vaults all the way across the car to the street (y=0.00m).
        AFTER: hops cleanly ONTO the front hood (y~0.85m).
     2. Front headlight corner-graze (center slightly outside hw, W+Space):
        BEFORE: zero-width center ray misses corner -> can't climb onto hood (y=0.00m).
        AFTER: corner-graze catches front corner and hops cleanly ONTO the hood (y~0.85m).
     3. Pickup truck front hood climb (Bison Rampart):
        BEFORE: inBed height check falsely fires on front hood (< wallY - 0.04) and shoves player off.
        AFTER: hops cleanly onto the 1.26m pickup front hood and stays solidly planted.
     4. Standstill jump right against front bumper (Space -> W mid-air):
        BEFORE: weak AIR_STEER (0.7) fails to clear bumper -> drops back to street (y=0.00m).
        AFTER: responsive takeoff steer hops smoothly ONTO the hood (y~0.85m).
     5. Sprint car vault preserved (Shift+W+Space side-on across sedan):
        BOTH: athletic two-beat lazy / hood-slide vault clears the car cleanly.

   Run from worktree:
     ba --preset car-front-climbing --before-ref origin/main
*/

const subjects = [
  {
    id: "front-diagonal",
    shot: "front-diagonal",
    label: "1. Diagonal Approach Onto Front Hood (W + Space, No Shift)",
    focus: "BEFORE: walking diagonally from the sidewalk onto the front fender vaults you all the way across to the far street (y=0.00m). AFTER: hops cleanly ONTO the hood (y~0.85m).",
  },
  {
    id: "front-corner-graze",
    shot: "front-corner-graze",
    label: "2. Front Headlight Corner-Graze Onto Hood (W + Space)",
    focus: "BEFORE: body blocked at front headlight corner, center ray misses hull -> can't get onto hood (y=0.00m). AFTER: catches corner and hops cleanly ONTO the hood (y~0.85m).",
  },
  {
    id: "pickup-front-hood",
    shot: "pickup-front-hood",
    label: "3. Pickup Truck Front Hood Climb (Bison Rampart)",
    focus: "BEFORE: front hood height (< bed wallY) falsely triggered rear-bed cavity collision. AFTER: hops cleanly onto the 1.26m pickup hood and stays solidly planted.",
  },
  {
    id: "standstill-front-jump",
    shot: "standstill-front-jump",
    label: "4. Standstill Jump at Front Bumper (Space → W Mid-Air)",
    focus: "BEFORE: weak AIR_STEER (0.7) can't carry a dead-stop jump over the bumper (drops back to y=0.00m). AFTER: responsive takeoff steer lands squarely ONTO the hood.",
  },
  {
    id: "sprint-car-vault",
    shot: "sprint-car-vault",
    label: "5. Vaulting Preserved — Sprint (Shift + W + Space) Across Car",
    focus: "Regression check: holding Shift while jumping side-on at a parked car still performs the full athletic lazy / hood-slide vault over the car.",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__carFrontDiag;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 240000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    try { localStorage.clear(); } catch (_) {}
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    let clickedPlay = false;
    const playing = await until(() => {
      if (CBZ.game.state === "paused") {
        const res = document.getElementById("resumeBtn");
        if (res) res.click();
        CBZ.game.state = "playing";
      }
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar) return true;
      if (!clickedPlay || CBZ.game.state === "menu" || CBZ.game.state === "title") {
        const btn = document.getElementById("playBtn");
        if (btn) { btn.click(); clickedPlay = true; }
      }
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar;
    }, 180000, 350);
    if (!playing) return { ok: false, err: "never reached playing" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.32); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(600);
    for (let i = 0; i < 45; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60); }

    const YARD = { x: 960, z: 960 };
    const gy = CBZ.floorAt ? (CBZ.floorAt(YARD.x, YARD.z, 0) || 0) : 0;
    for (let i = CBZ.colliders.length - 1; i >= 0; i--) {
      const c = CBZ.colliders[i];
      if (!c) continue;
      const cx = (c.minX + c.maxX) * 0.5, cz = (c.minZ + c.maxZ) * 0.5;
      if (Math.abs(cx - YARD.x) > 30 || Math.abs(cz - YARD.z) > 30) continue;
      if (c.ref && c.ref.visible !== false) c.ref.visible = false;
      CBZ.colliders.splice(i, 1);
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();

    const pad = new T.Mesh(
      new T.BoxGeometry(40, 0.2, 40),
      new T.MeshStandardMaterial({ color: 0x626b75, roughness: 0.94, metalness: 0.02 })
    );
    pad.position.set(YARD.x, gy - 0.1, YARD.z);
    pad.receiveShadow = true;
    CBZ.scene.add(pad);

    try {
      if (CBZ.player) { CBZ.player.weapon = null; CBZ.player.curWeapon = 0; }
      if (CBZ.weapons) CBZ.weapons.active = null;
      if (CBZ.selectWeapon) CBZ.selectWeapon(-1);
    } catch (_) {}

    const badge = document.createElement("div");
    badge.id = "__carFrontBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);

    S = window.__carFrontDiag = {
      YARD, gy, badge, realRender: CBZ.renderer.render,
      tempCars: [], lockYaw: Math.PI,
    };
  }

  CBZ.renderer.render = S.realRender;
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;

  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
    if (child.id === "__carFrontBadge") continue;
    child.style.visibility = "hidden";
  }

  while (S.tempCars.length) {
    const car = S.tempCars.pop();
    if (car && car.occ && Array.isArray(car.occ.seats)) {
      for (const seat of car.occ.seats) {
        if (seat && seat.blob && seat.blob.parent) seat.blob.parent.remove(seat.blob);
        if (seat && seat.ped && seat.ped.group && seat.ped.group.parent) seat.ped.group.parent.remove(seat.ped.group);
      }
      car.occ.seats.length = 0;
      car.occ = null;
    }
    if (car && car.npcDriver) {
      const dg = car.npcDriver.group || (car.npcDriver.rig && car.npcDriver.rig.group);
      if (dg && dg.parent) dg.parent.remove(dg);
      car.npcDriver = null;
    }
    if (car && car.group && car.group.parent) car.group.parent.remove(car.group);
    const idx = CBZ.cityCars ? CBZ.cityCars.indexOf(car) : -1;
    if (idx >= 0) CBZ.cityCars.splice(idx, 1);
  }
  if (CBZ.cityCars) {
    for (const c of CBZ.cityCars) {
      if (!c || !c.pos) continue;
      if (Math.hypot(c.pos.x - S.YARD.x, c.pos.z - S.YARD.z) < 28) {
        c.pos.x += 80;
        if (c.group) c.group.position.x = c.pos.x;
      }
    }
  }
  if (CBZ.cityPeds) {
    for (const ped of CBZ.cityPeds) {
      if (!ped || !ped.pos) continue;
      if (Math.hypot(ped.pos.x - S.YARD.x, ped.pos.z - S.YARD.z) < 28) {
        ped.pos.x += 90;
        if (ped.group) ped.group.position.x = ped.pos.x;
      }
    }
  }
  if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();

  const P = CBZ.player, R = CBZ.playerChar;

  function setBadge(title, sub, lines) {
    const htmlLines = (lines || []).map((l) => `<div style="font-size:12.5px;margin-top:3px;opacity:.95">${l}</div>`).join("");
    S.badge.innerHTML =
      `<div style="background:rgba(12,16,22,.78);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:10px 14px;max-width:540px">` +
      `<div style="font-size:14px;font-weight:700;letter-spacing:.2px">${title}</div>` +
      (sub ? `<div style="font-size:12px;color:#93c5fd;margin-top:2px">${sub}</div>` : "") +
      htmlLines + `</div>`;
  }

  function clearKeys() {
    for (const k of ["w", "a", "s", "d", " ", "shift", "control", "c"]) CBZ.keys[k] = false;
  }

  function resetPlayer(lx, ly, lz, camYaw) {
    clearKeys();
    if (CBZ.characterTraversal && CBZ.characterTraversal.cancel) {
      CBZ.characterTraversal.cancel(P, R, false, "preset-reset");
    }
    P._traversal = null; P._traverseSurface = null; P._rideCar = null;
    P._velX = 0; P._velZ = 0; P._noGrabT = 0; P._stepLag = 0; P._ceilDuck = false;
    P.crouch = false; P.prone = false; P.sprint = false;
    P.dead = false; P.driving = false; P.ko = 0; P.stun = 0;
    P.hp = 100; P.stamina = 100;
    P.vy = 0; P.speed = 0; P.grounded = true;
    P.pos.set(S.YARD.x + lx, S.gy + ly, S.YARD.z + lz);
    P._velPx = P.pos.x; P._velPz = P.pos.z; P._velAt = CBZ.now || 0;
    R.group.position.copy(P.pos);
    R.group.rotation.set(0, Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw)), 0);
    R.group.visible = true;
    R.traversePose = null; R.landPose = null; R.airPose = null;
    S.lockYaw = camYaw;
    if (CBZ.cam) { CBZ.cam.fp = false; CBZ.cam.yaw = camYaw; }
    if (CBZ.setPlayerVisible) CBZ.setPlayerVisible(true);
  }

  function stepFrames(n, dt) {
    dt = dt || (1 / 60);
    for (let i = 0; i < n; i++) {
      if (CBZ.cam && S.lockYaw != null) CBZ.cam.yaw = S.lockYaw;
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.feelDt = dt;
      CBZ.stepSim(dt);
    }
  }

  function spawnCar(modelName, lx, lz, heading) {
    const wx = S.YARD.x + lx, wz = S.YARD.z + lz;
    const car = CBZ.citySpawnOwnedCar(wx, wz, modelName);
    if (!car) throw new Error("Failed to spawn car: " + modelName);
    car.pos.set(wx, S.gy, wz);
    car.heading = heading;
    car.v = 0; car.vx = 0; car.vz = 0; car.baseV = 0;
    car.ai = false; car.player = false; car._proxy = false;
    if (car.occ && Array.isArray(car.occ.seats)) {
      for (const seat of car.occ.seats) {
        if (seat && seat.blob && seat.blob.parent) seat.blob.parent.remove(seat.blob);
      }
      car.occ.seats.length = 0;
    } else {
      car.occ = { hx: 0, hz: 0, seats: [] };
    }
    if (car.group) {
      car.group.position.set(wx, S.gy, wz);
      car.group.rotation.set(0, heading, 0);
      car.group.visible = true;
      car.group.updateMatrixWorld(true);
    }
    S.tempCars.push(car);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    stepFrames(2);
    car.pos.set(wx, S.gy, wz);
    car.heading = heading;
    car.v = 0; car.vx = 0; car.vz = 0;
    if (car.group) {
      car.group.position.set(wx, S.gy, wz);
      car.group.rotation.set(0, heading, 0);
    }
    return car;
  }

  function look(cx, cy, cz, tx, ty, tz, fov) {
    const cam = new T.PerspectiveCamera(fov || 42, W / H, 0.1, 400);
    cam.position.set(S.YARD.x + cx, S.gy + cy, S.YARD.z + cz);
    cam.lookAt(S.YARD.x + tx, S.gy + ty, S.YARD.z + tz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    return cam;
  }

  let customCam = null;
  let metrics = {};
  let note = "";

  if (shot === "front-diagonal") {
    spawnCar("Bison Vista", 0, 3.5, Math.PI); // nose at z = 1.155
    resetPlayer(1.50, 0, 1.45, Math.PI * 0.68); // diagonal ~55° into front fender/hood
    CBZ.keys.w = true;
    stepFrames(4);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    CBZ.keys.w = false;
    stepFrames(55);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onHood = relY >= 0.70 && P.grounded;
    metrics = { diagHoodY: onHood ? relY : 0 };
    note = `y=${relY}m onHood=${onHood} pos=(${(P.pos.x - S.YARD.x).toFixed(2)},${(P.pos.z - S.YARD.z).toFixed(2)})`;
    setBadge("1. Diagonal Approach Onto Front Hood", "Bison Vista · W + Space from sidewalk angle (no Shift)", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> · On hood: <b>${onHood ? "YES" : "NO (vaulted to street)"}</b>`,
    ]);
    customCam = look(4.5, 2.35, -0.3, 0, 1.15, 2.2, 42);
  } else if (shot === "front-corner-graze") {
    spawnCar("Bison Vista", 0, 3.5, Math.PI); // nose at z = 1.155, hw = 0.925
    resetPlayer(1.08, 0, 0.45, Math.PI); // grazing front headlight corner
    CBZ.keys.w = true;
    stepFrames(4);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    CBZ.keys.w = false;
    stepFrames(55);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onHood = relY >= 0.70 && P.grounded;
    metrics = { cornerHoodY: onHood ? relY : 0 };
    note = `y=${relY}m onHood=${onHood} pos=(${(P.pos.x - S.YARD.x).toFixed(2)},${(P.pos.z - S.YARD.z).toFixed(2)})`;
    setBadge("2. Front Headlight Corner-Graze Onto Hood", "Bison Vista · Shoulder at front corner, W + Space", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> · On hood: <b>${onHood ? "YES" : "NO (blocked at corner)"}</b>`,
    ]);
    customCam = look(4.2, 2.25, -0.6, 0.3, 1.10, 1.8, 42);
  } else if (shot === "pickup-front-hood") {
    spawnCar("Bison Rampart", 0, 4.0, Math.PI); // pickup nose faces -Z at z = 1.075
    resetPlayer(0, 0, 0.35, Math.PI);
    CBZ.keys.w = true;
    stepFrames(5);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    CBZ.keys.w = false;
    stepFrames(55);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onHood = relY >= 1.18 && P.grounded;
    metrics = { pickupHoodY: onHood ? relY : 0 };
    note = `y=${relY}m onHood=${onHood} pos=(${(P.pos.x - S.YARD.x).toFixed(2)},${(P.pos.z - S.YARD.z).toFixed(2)})`;
    setBadge("3. Pickup Truck Front Hood Climb", "Bison Rampart · Front grille/hood (1.26 m) via W + Space", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> · On pickup hood: <b>${onHood ? "YES" : "NO"}</b>`,
    ]);
    customCam = look(4.8, 2.55, -0.3, 0, 1.45, 2.3, 42);
  } else if (shot === "standstill-front-jump") {
    spawnCar("Bison Vista", 0, 3.5, Math.PI); // nose at z = 1.155
    resetPlayer(0, 0, 0.72, Math.PI); // standing dead still right against front bumper
    CBZ.keys[" "] = true;
    stepFrames(1);
    CBZ.keys[" "] = false;
    CBZ.keys.w = true;
    for (let i = 0; i < 45; i++) {
      stepFrames(1);
      if (P.grounded && P.pos.y > S.gy + 0.65) break;
    }
    CBZ.keys.w = false;
    stepFrames(18);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onHood = relY >= 0.70 && P.grounded;
    metrics = { standHoodY: onHood ? relY : 0 };
    note = `y=${relY}m onHood=${onHood} pos=(${(P.pos.x - S.YARD.x).toFixed(2)},${(P.pos.z - S.YARD.z).toFixed(2)})`;
    setBadge("4. Standstill Jump at Front Bumper", "Bison Vista · Dead stop, Space then W mid-air", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> · Landed on hood: <b>${onHood ? "YES" : "NO"}</b>`,
    ]);
    customCam = look(4.2, 2.25, -0.3, 0, 1.10, 2.0, 42);
  } else if (shot === "sprint-car-vault") {
    spawnCar("Bison Vista", 0, 3.5, Math.PI);
    resetPlayer(1.85, 0, 3.5, Math.PI / 2); // W moves -X across car width
    CBZ.keys.w = true;
    CBZ.keys.shift = true;
    stepFrames(8);
    CBZ.keys[" "] = true;
    stepFrames(1);
    CBZ.keys[" "] = false;
    let vaulted = !!(P._traversal && P._traversal.kind === "vault");
    for (let i = 0; i < 60 && P._traversal; i++) {
      if (P._traversal.kind === "vault") vaulted = true;
      stepFrames(1);
      if (R.traversePose && R.traversePose.t >= 0.45) break;
    }
    const relY = +(P.pos.y - S.gy).toFixed(2);
    metrics = { sprintVaultOk: vaulted ? 1 : 0 };
    note = `vaulted=${vaulted} midY=${relY} style=${R.traversePose ? R.traversePose.style : "none"}`;
    setBadge("5. Vaulting Preserved — Sprint Car Vault", "Bison Vista · Shift + W + Space side-on", [
      `Vault triggered: <b>${vaulted ? "YES (" + (R.traversePose ? R.traversePose.style : "done") + ")" : "NO"}</b> · Mid-vault Y: <b>${relY.toFixed(2)} m</b>`,
    ]);
    customCam = look(0.4, 2.35, -0.5, 0, 1.50, 3.5, 44);
  }

  if (customCam) {
    if (!CBZ.scene.background || (CBZ.scene.background.isColor && CBZ.scene.background.getHex() === 0)) {
      CBZ.scene.background = new T.Color(0x9bc4e6);
    }
    if (CBZ.skySync) CBZ.skySync();
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, customCam);
    CBZ.renderer.render = function () {};
  }

  return { ok: true, note, metrics };
}

export default {
  id: "car-front-climbing",
  title: "Car-Front Climbing vs Sprint Vaulting Separation",
  description: "Fixes climbing onto the front of any car (diagonal sidewalk approach, headlight corner-graze, pickup front hood, and dead-stop Space->W bumper jump) with an athletic hop-onto arc and zero accidental vaults, while keeping Shift+Space side-on car vaulting and wall vaulting 100% intact.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 300000,
  metrics: {
    diagHoodY: { label: "1. Diagonal front-fender climb height (m, target ~0.85)", better: "higher" },
    cornerHoodY: { label: "2. Front headlight corner-graze climb height (m, target ~0.85)", better: "higher" },
    pickupHoodY: { label: "3. Pickup truck front hood climb height (m, target ~1.26)", better: "higher" },
    standHoodY: { label: "4. Standstill Space->W front bumper jump height (m, target ~0.85)", better: "higher" },
    sprintVaultOk: { label: "5. Shift+Space side-on car vault preserved (1=yes)", better: "higher" },
  },
  subjects,
  stage: stageAll,
};

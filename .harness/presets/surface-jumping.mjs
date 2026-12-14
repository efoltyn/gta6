/* SURFACE JUMPING & VEHICLE CLIMBING REALISM
   Before/after visual preset comparing origin/main vs our root-cause fixes:
     1. Jump into pickup truck bed (Bison Rampart):
        BEFORE: monolithic 1.93m car collider + long-axis rejection keeps player on street (y=0.00m).
        AFTER: real hollow pickup bed (0.92m ribbed floor, 1.28m walls/tailgate) — player hops cleanly inside!
     2. Climb from pickup bed up onto the 1.93m cab roof:
        BEFORE: cannot enter bed or stand on truck (y=0.00m).
        AFTER: climbs cleanly from bed floor onto the cab roof (y=1.93m).
     3. Jump onto sedan hood & walk up windshield onto roof (Bison Vista):
        BEFORE: monolithic box blocks at front bumper (y=0.00m).
        AFTER: jumps onto contoured hood and walks smoothly up raked windshield to the 1.44m roof.
     4. Normal ballistic jump onto a 1.05m noStep crate:
        BEFORE: 0.96m jump apex + noStep face block drops player back to street (y=0.00m).
        AFTER: airborne knee-tuck clears lip and lands squarely on top (y=1.05m).
     5. Running vault over waist wall (preservation check):
        BOTH: existing parkour vaulting over thin barriers stays crisp and intact.

   Run from worktree:
     ba --preset surface-jumping --before-ref origin/main
*/

const subjects = [
  {
    id: "pickup-bed",
    shot: "pickup-bed",
    label: "1. Jump Into Pickup Truck Bed (Bison Rampart)",
    focus: "BEFORE: giant monolithic car box blocks player outside tailgate at street level (y=0.00m). AFTER: hops over 1.28m tailgate and lands cleanly inside hollow ribbed truck bed (y=0.92m).",
  },
  {
    id: "pickup-cab",
    shot: "pickup-cab",
    label: "2. Climb From Pickup Bed Onto Cab Roof",
    focus: "BEFORE: cannot enter bed or stand on pickup (stuck at y=0.00m). AFTER: enters bed, then climbs directly up onto the 1.93m cab roof.",
  },
  {
    id: "sedan-roof",
    shot: "sedan-roof",
    label: "3. Jump Onto Sedan Hood & Walk Up Windshield to Roof",
    focus: "BEFORE: stopped at front bumper on the street (y=0.00m). AFTER: lands on contoured hood and walks smoothly up raked windshield onto the 1.44m roof.",
  },
  {
    id: "crate-jump",
    shot: "crate-jump",
    label: "4. Normal Ballistic Jump Onto 1.05m Crate (No Vault)",
    focus: "BEFORE: jump apex (0.96m) falls short of 1.05m noStep crate; player bounces off face back to y=0.00m. AFTER: airborne knee-tuck lands squarely on top at y=1.05m.",
  },
  {
    id: "vault-wall",
    shot: "vault-wall",
    label: "5. Existing Vaulting Preserved — Waist-High Barrier",
    focus: "Regression check: running W+Space across a 0.95m thin barrier still triggers a crisp parkour vault right over to the far side.",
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

  let S = window.__surfJumpDiag;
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
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.32); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(600);
    for (let i = 0; i < 45; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60); }

    // Open sunlit yard clear of buildings & traffic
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
    badge.id = "__surfJumpBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);

    S = window.__surfJumpDiag = {
      YARD, gy, badge, realRender: CBZ.renderer.render,
      tempMeshes: [], tempCols: [], tempCars: [],
    };
  }

  CBZ.renderer.render = S.realRender;
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;

  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
    if (child.id === "__surfJumpBadge") continue;
    child.style.visibility = "hidden";
  }

  // Clean up previous shot's props, colliders, and spawned vehicles
  while (S.tempMeshes.length) {
    const m = S.tempMeshes.pop();
    if (m && m.parent) m.parent.remove(m);
  }
  while (S.tempCols.length) {
    const c = S.tempCols.pop();
    const idx = CBZ.colliders.indexOf(c);
    if (idx >= 0) CBZ.colliders.splice(idx, 1);
  }
  while (S.tempCars.length) {
    const car = S.tempCars.pop();
    if (car && car.occ && Array.isArray(car.occ.seats)) {
      for (const seat of car.occ.seats) {
        if (seat && seat.blob && seat.blob.parent) seat.blob.parent.remove(seat.blob);
        if (seat && seat.ped && seat.ped.group && seat.ped.group.parent) seat.ped.group.parent.remove(seat.ped.group);
        if (seat && seat.ped && CBZ.cityPeds) {
          const pi = CBZ.cityPeds.indexOf(seat.ped);
          if (pi >= 0) CBZ.cityPeds.splice(pi, 1);
        }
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
  // Hide any nearby ambient peds so the test pad stays clean
  if (CBZ.cityPeds) {
    for (const ped of CBZ.cityPeds) {
      if (!ped || !ped.pos) continue;
      if (Math.hypot(ped.pos.x - S.YARD.x, ped.pos.z - S.YARD.z) < 28) {
        ped.pos.x += 90;
        if (ped.group) ped.group.position.x = ped.pos.x;
      }
    }
  }
  // Keep any stray ambient traffic away from the test yard
  if (CBZ.cityCars) {
    for (const c of CBZ.cityCars) {
      if (!c || !c.pos) continue;
      if (Math.hypot(c.pos.x - S.YARD.x, c.pos.z - S.YARD.z) < 28) {
        c.pos.x += 80;
        if (c.group) c.group.position.x = c.pos.x;
      }
    }
  }
  if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();

  const P = CBZ.player, R = CBZ.playerChar;

  function setBadge(title, sub, lines) {
    const htmlLines = (lines || []).map((l) => `<div style="font-size:12.5px;margin-top:3px;opacity:.95">${l}</div>`).join("");
    S.badge.innerHTML =
      `<div style="background:rgba(12,16,22,.78);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:10px 14px;max-width:520px">` +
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
    P._traversal = null;
    P._traverseSurface = null;
    P._rideCar = null;
    P._velX = 0; P._velZ = 0;
    P._noGrabT = 0;
    P._stepLag = 0;
    P._ceilDuck = false;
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
    // Run 2 idle ticks so car physics/suspension settles cleanly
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

  function addBox(w, h, d, lx, ly, lz, color, extra) {
    const mat = new T.MeshStandardMaterial({ color: color || 0xb5864c, roughness: 0.78, metalness: 0.06 });
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(S.YARD.x + lx, S.gy + ly + h * 0.5, S.YARD.z + lz);
    m.castShadow = true; m.receiveShadow = true;
    CBZ.scene.add(m);
    S.tempMeshes.push(m);
    const col = Object.assign({
      minX: S.YARD.x + lx - w * 0.5, maxX: S.YARD.x + lx + w * 0.5,
      minZ: S.YARD.z + lz - d * 0.5, maxZ: S.YARD.z + lz + d * 0.5,
      y0: S.gy + ly, y1: S.gy + ly + h,
      ref: m, _city: true,
    }, extra || {});
    CBZ.colliders.push(col);
    S.tempCols.push(col);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return { mesh: m, col };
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

  if (shot === "pickup-bed") {
    const truck = spawnCar("Bison Rampart", 0, 4.0, 0); // tail at z = +1.075, bed z in [1.15, 3.22], floor=0.92, wall=1.28
    resetPlayer(0, 0, 0.25, Math.PI); // cam.yaw = PI => W moves +Z toward tailgate
    CBZ.keys.w = true;
    stepFrames(6);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    stepFrames(55);
    CBZ.keys.w = false;
    stepFrames(25);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const inBed = relY >= 0.80 && relY <= 1.15 && P.pos.z > S.YARD.z + 1.10 && P.pos.z < S.YARD.z + 3.30;
    metrics = { pickupBedY: relY, pickupBedIn: inBed ? 1 : 0 };
    note = `y=${relY}m inBed=${inBed} grounded=${P.grounded}`;
    setBadge("1. Jump Into Pickup Truck Bed", "Bison Rampart · W + Space from behind tailgate", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> (bed floor: 0.92 m) · Inside bed: <b>${inBed ? "YES" : "NO (stuck on street)"}</b>`,
    ]);
    customCam = look(4.4, 2.55, -0.4, 0, 1.25, 2.5, 42);
  } else if (shot === "pickup-cab") {
    const truck = spawnCar("Bison Rampart", 0, 4.0, 0);
    resetPlayer(0, 0, 0.25, Math.PI);
    // Step 1: Hop into bed
    CBZ.keys.w = true;
    stepFrames(6);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    CBZ.keys.w = false;
    stepFrames(58);
    // Step 2: Walk forward inside bed to cab rear bulkhead and climb onto cab roof
    CBZ.keys.w = true;
    stepFrames(24);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    CBZ.keys.w = false;
    stepFrames(65);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onCab = relY >= 1.75 && P.grounded;
    metrics = { pickupCabY: P.grounded ? relY : 0, pickupCabOn: onCab ? 1 : 0 };
    note = `y=${relY}m onCab=${onCab} grounded=${P.grounded}`;
    setBadge("2. Climb From Pickup Bed Onto Cab Roof", "Bison Rampart · Bed (0.92 m) → Cab Roof (1.93 m)", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> (cab roof: 1.93 m) · On cab roof: <b>${onCab ? "YES" : "NO"}</b>`,
    ]);
    customCam = look(5.2, 3.45, 0.4, 0, 2.15, 3.6, 44);
  } else if (shot === "sedan-roof") {
    const sedan = spawnCar("Bison Vista", 0, 3.6, Math.PI); // nose faces -Z toward player
    resetPlayer(0, 0, 0.25, Math.PI); // W moves +Z onto hood -> windshield -> roof
    CBZ.keys.w = true;
    stepFrames(10);
    CBZ.keys[" "] = true;
    stepFrames(2);
    CBZ.keys[" "] = false;
    // Keep walking forward up the hood & windshield onto the roof
    stepFrames(58);
    CBZ.keys.w = false;
    stepFrames(18);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onRoof = relY >= 1.25;
    metrics = { sedanRoofY: relY, sedanRoofOn: onRoof ? 1 : 0 };
    note = `y=${relY}m onRoof=${onRoof} grounded=${P.grounded}`;
    setBadge("3. Jump Onto Sedan Hood & Walk Up Windshield", "Bison Vista · Hood → Windshield → 1.44 m Roof", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> (sedan roof: 1.44 m) · On car roof: <b>${onRoof ? "YES" : "NO"}</b>`,
    ]);
    customCam = look(4.4, 2.35, 0.6, 0, 1.35, 3.5, 42);
  } else if (shot === "crate-jump") {
    addBox(2.4, 1.05, 2.0, 0, 0, 2.0, 0xb5864c, { noStep: true }); // front face at z = +1.0
    resetPlayer(0, 0, -0.35, Math.PI); // approach along +Z
    // Build forward run momentum, then release W for 1 frame on Space press so pure
    // ballistic jump fires (no traversal shortcut), then hold W in mid-air to land on top.
    CBZ.keys.w = true;
    stepFrames(11);
    CBZ.keys.w = false;
    CBZ.keys[" "] = true;
    stepFrames(1);
    CBZ.keys[" "] = false;
    CBZ.keys.w = true;
    for (let i = 0; i < 45; i++) {
      stepFrames(1);
      if (P.grounded && P.pos.y > S.gy + 0.8) break;
    }
    CBZ.keys.w = false;
    stepFrames(18);
    const relY = +(P.pos.y - S.gy).toFixed(2);
    const onCrate = relY >= 0.98 && P.grounded && !P._traversal;
    metrics = { crateJumpY: onCrate ? relY : 0, crateJumpOn: onCrate ? 1 : 0 };
    note = `y=${relY}m onCrate=${onCrate} grounded=${P.grounded} trav=${!!P._traversal}`;
    setBadge("4. Normal Ballistic Jump Onto 1.05 m Crate", "Pure Space jump (no vault) onto a noStep surface", [
      `Player feet height: <b>${relY.toFixed(2)} m</b> (crate top: 1.05 m) · Landed cleanly on top: <b>${onCrate ? "YES" : "NO"}</b>`,
    ]);
    customCam = look(4.4, 2.55, -0.5, 0, 1.45, 1.85, 44);
  } else if (shot === "vault-wall") {
    addBox(4.0, 0.95, 0.45, 0, 0, 2.0, 0x8a939e, {});
    resetPlayer(0, 0, 0.55, Math.PI);
    CBZ.keys.w = true;
    stepFrames(8);
    CBZ.keys[" "] = true;
    stepFrames(1);
    CBZ.keys[" "] = false;
    let vaulted = !!(P._traversal && P._traversal.kind === "vault");
    for (let i = 0; i < 60 && P._traversal; i++) {
      if (P._traversal.kind === "vault") vaulted = true;
      stepFrames(1);
      if (R.traversePose && R.traversePose.t >= 0.48) break;
    }
    const relY = +(P.pos.y - S.gy).toFixed(2);
    metrics = { vaultPreserved: vaulted ? 1 : 0, vaultMidY: relY };
    note = `vaulted=${vaulted} midY=${relY} style=${R.traversePose ? R.traversePose.style : "none"}`;
    setBadge("5. Vaulting Preserved — Running Vault Over Barrier", "0.95 m thin concrete wall · W + Space", [
      `Vault triggered: <b>${vaulted ? "YES (" + (R.traversePose ? R.traversePose.style : "done") + ")" : "NO"}</b> · Mid-vault root Y: <b>${relY.toFixed(2)} m</b>`,
    ]);
    customCam = look(3.6, 1.85, 0.6, 0, 1.15, 2.0, 44);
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
  id: "surface-jumping",
  title: "Surface Jumping, Pickup Beds & Vehicle Climbing Realism",
  description: "Makes normal jumping and climbing onto or inside any surface realistic — hollow pickup truck beds (with solid side walls, tailgate, and moving-truck carry), contoured car hoods/windshields/roofs, airborne knee-tuck onto crates/tables/ledges, and edge catches on cars and static platforms — while preserving existing parkour vaulting.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 300000,
  metrics: {
    pickupBedY: { label: "1. Pickup bed landing height (m, target 0.92)", better: "higher" },
    pickupCabY: { label: "2. Pickup cab roof height (m, target 1.93)", better: "higher" },
    sedanRoofY: { label: "3. Sedan roof height after hood->windshield walk (m, target 1.44)", better: "higher" },
    crateJumpY: { label: "4. Ballistic jump onto 1.05m crate height (m, target 1.05)", better: "higher" },
    vaultPreserved: { label: "5. Running vault over waist wall preserved (1=yes)", better: "higher" },
  },
  subjects,
  stage: stageAll,
};

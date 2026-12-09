async function stageCarWindows(input) {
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
      if (child.id === "__carWinOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__carWinSeq;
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
    overlay.id = "__carWinOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;" +
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__carWinSeq = { cam, overlay, cars: [], savedCars: [] };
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
    car.ai = true; car.v = 0; car.baseV = 0;
    if (flags) Object.assign(car, flags);
    if (car.group) car.group.visible = true;
    car._stagePos = { x: px, y: (CBZ.floorAt && CBZ.floorAt(px, pz)) || sy, z: pz, h };
    S.cars.push(car);
    return car;
  };
  const sedanModel = { name: "Bison Vista", brand: "bison", maker: "VLT", value: 3800, color: 0x3c6fd6, s: 1.05, body: "sedan", detailStyle: "tesla-3", designStyle: "vista" };
  const suvModel   = { name: "Bison Frontier", brand: "bison", maker: "VLT", value: 12000, color: 0x44505e, s: 1.15, body: "suv", detailStyle: "suv", designStyle: "frontier" };

  const near = sub.shot !== "blob-driver";            // near = the seat is a real rig already
  const car = spawnStaged(sub.shot === "windscreen" ? suvModel : sedanModel, 0, 0, 0);
  const pin = () => {
    for (const c of S.cars) {
      c.pos.set(c._stagePos.x, c._stagePos.y, c._stagePos.z);
      c.heading = c._stagePos.h; c.v = 0; c.ai = true; c.wreckT = 0;
      if (c.group) c.group.visible = true;
    }
  };
  const simCam = near ? new T.Vector3(sx + rx * 6, sy + 1.6, sz + rz * 6) : new T.Vector3(sx + rx * 60, sy + 4, sz + rz * 60);
  const step = (n, keepPinned) => {
    for (let i = 0; i < n; i++) {
      if (keepPinned) pin();
      if (CBZ.camera) CBZ.camera.position.copy(simCam);
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.wanted = 0; }
    }
  };
  if (CBZ.player && CBZ.player.pos) {
    const po = near ? 9 : 60;
    CBZ.player.pos.set(sx + rx * po, sy + 0.05, sz + rz * po);
  }
  step(near ? 120 : 30, true);
  if (car && car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);

  // the driver seat, and where its head is in the world right now
  const seat = car && car.occ && car.occ.seats && car.occ.seats.find((s) => s.slot === "driver");
  const headW = new T.Vector3();
  let who = "none";
  if (seat && seat.ped && seat.ped.char && seat.ped.char.head) { seat.ped.char.head.getWorldPosition(headW); who = "rig"; }
  else if (seat && seat.blob) { seat.blob.updateWorldMatrix(true, false); headW.set(0, 0.84, -0.03).applyMatrix4(seat.blob.matrixWorld); who = "blob"; }

  // the muzzle: 3.2 m off the driver's door (or 5 m ahead for the windscreen), shoulder height
  let muzzle, aim = headW.clone();
  if (sub.shot === "windscreen") {
    muzzle = new T.Vector3(headW.x + fx * 5.5, headW.y + 0.25, headW.z + fz * 5.5);
  } else {
    // the driver's door side: the side the seat is on
    const side = car ? Math.sign((headW.x - car.pos.x) * rx + (headW.z - car.pos.z) * rz) || -1 : -1;
    muzzle = new T.Vector3(headW.x + rx * side * 3.2, headW.y + 0.15, headW.z + rz * side * 3.2);
    if (sub.shot === "door-panel") aim = new T.Vector3(headW.x, headW.y - 0.62, headW.z);   // chest height through the door skin
  }
  const dir = aim.clone().sub(muzzle).normalize();
  const hasHook = typeof CBZ.fpsTraceShot === "function";
  const victim = seat && seat.ped;
  let res = null;
  const weapon = sub.shot === "windscreen" ? "carbine" : "sidearm";
  let diag = "";
  if (victim) {
    const hp = headW, o = muzzle;
    const t = hp.clone().sub(o).dot(dir), miss = o.clone().addScaledVector(dir, t).distanceTo(hp);
    const ch = victim.char || {};
    diag = ` esc=${!!victim.escaped} grp=${!!victim.group} chLying=${!!ch.lying} fall=${!!(ch.fall && ch.fall.on)}:${ch.fall && ch.fall.phase} bf=${!!(victim._bf && victim._bf.on)} propLie=${!!victim._propLie} ko=${victim.ko || 0} mode=${CBZ.game.mode}` + diag;
    diag += ` listed=${(CBZ.cityPeds || []).indexOf(victim)} dead0=${!!victim.dead} lying=${!!(victim.ko > 0 || victim.down)} vis=${victim.group && victim.group.visible} att=${!!victim._npcAttached} inCar=${!!victim.inCar} kind=${victim.kind || ""} headT=${t.toFixed(2)} miss=${miss.toFixed(3)}`;
    if (CBZ.carGlassRay) { const g = CBZ.carGlassRay(car, o.x, o.y, o.z, dir.x, dir.y, dir.z, 0); diag += g ? ` gIn=${g.tIn.toFixed(2)} gOut=${g.tOut.toFixed(2)} thr=${g.through}` : " g=null"; }
  }
  if (hasHook) {
    for (let k = 0; k < 3; k++) {          // three rounds, the same line
      res = CBZ.fpsTraceShot(weapon, muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z);
      diag += ` [${k}:${res.kind}${res.bare ? "@" + res.bare.dist + (res.bare.inCar ? "c" : "") : "-"} car=${res.carT} d=${res.dist && res.dist.toFixed(2)}]`;
    }
  }
  const p = (seat && seat.ped) || victim;
  const dead = !!(p && p.dead);
  const hurt = !!(p && (p.dead || (p.hp != null && p.maxHp != null && p.hp < p.maxHp) || (p.hp != null && p.hp < 100)));
  step(50, false);
  if (car && car.group) car.group.visible = true;

  // camera: outside the shot side looking at the struck window + the seat
  if (sub.shot === "windscreen") {
    S.cam.position.set(muzzle.x + rx * 1.4, muzzle.y + 0.2, muzzle.z + rz * 1.4);
  } else {
    S.cam.position.set(muzzle.x + fx * 1.6 - dir.x * 0.6, muzzle.y + 0.35, muzzle.z + fz * 1.6 - dir.z * 0.6);
  }
  S.cam.lookAt(car ? new T.Vector3(car.pos.x, headW.y - 0.25, car.pos.z) : headW);
  S.cam.updateMatrixWorld(true);
  const metrics = {
    driverDead: dead ? 1 : 0,
    driverHurt: hurt ? 1 : 0,
    glassPanes: res ? res.glass : 0,
  };
  paintOverlay(`seat=${who}  weapon=${weapon}  hook=${hasHook}  struck=${res ? res.kind : "-"}  glass=${metrics.glassPanes}  ` +
    `driverHurt=${metrics.driverHurt}  driverDead=${metrics.driverDead}  driverOut=${seat && seat.gone ? 1 : 0}` + diag);
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics, who, res, diag };
}

const subjects = [
  { id: "side-window-rig", shot: "side-window-rig", label: "01 · 9mm through the driver's side window (near car, real body in the seat)",
    focus: "Three 9mm rounds from 3 m outside the driver's door at his head. BEFORE: the car's bounding box stops every round at the glass; the driver is untouched. AFTER: the rounds go through the window (spider-web in the pane) and hit him; a dead driver drops out and the car is abandoned." },
  { id: "blob-driver", shot: "blob-driver", label: "02 · Same shot on a car past the real-body ring (driver drawn as one cheap mesh)",
    focus: "The seat becomes its real body the moment a round reaches it, so a far driver is just as shootable." },
  { id: "windscreen", shot: "windscreen", label: "03 · M4 through the windscreen of an SUV",
    focus: "Rifle rounds from in front, over the hood, through the windscreen into the driver." },
  { id: "door-panel", shot: "door-panel", label: "04 · Control: 9mm into the door below the window",
    focus: "Under the beltline the door is still cover: the panel takes the round and the driver is not hit." },
];

export default {
  id: "car-window-shots",
  title: "Gang City: shoot people through car windows",
  description: "Rounds that meet a car through its glass carry into the cabin and hit whoever is seated there; door skins and roofs stay cover.",
  viewport: { width: 1280, height: 800 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    driverDead: { label: "driver killed by the shot", unit: "count", better: "higher" },
    driverHurt: { label: "driver hit", unit: "count", better: "higher" },
    glassPanes: { label: "car panes the round went through", unit: "count", better: "higher" },
  },
  subjects,
  stage: stageCarWindows,
};

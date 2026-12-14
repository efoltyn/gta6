/* CAR GLASS SHATTER, WORLD GLASS REALISM & COP CAR EXIT — before/after preset
   Captures 8 paired subjects proving all parts of the fix against origin/main:
     1. windshield-shot1-spiderweb   — 1st shot into curved car windshield (laminated spiderweb + cabin glass spray)
     2. windshield-blowout-midair    — 3rd shot blows laminated windshield out (115 ms mid-air burst of 3D Fresnel shards)
     3. windshield-broken-remnants   — Aftermath: open windshield frame lined with 3D crystal jagged remnants + glass carpet
     4. side-window-tempered-shatter — 1st 9mm shot shatters tempered door window explosively (safety-glass dice + remnants)
     5. bus-shelter-tempered-shatter — Street bus shelter tempered glass 135 ms mid-shatter + 3D frame teeth
     6. cop-exit-200ms               — Shot patrol cruiser at t=0.22s: BEFORE glitched out on frame 1; AFTER reacting inside
     7. cop-exit-950ms-climbout      — Same patrol cruiser at t=0.95s: AFTER door swung open & officer climbing out over sill
     8. cop-exit-2400ms-deployed     — Same patrol cruiser at t=2.40s: AFTER officers deployed with cruiser doors left open

   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

const subjects = [
  {
    id: "windshield-shot1-spiderweb",
    shot: "windshield-shot1-spiderweb",
    label: "01 · Car Windshield — Shot 1 Laminated Spiderweb & Cabin Glass Spray",
    focus: "85 ms after 1 round hits a sedan windshield. BEFORE: tiny flat decal + concrete chips; windshield unbroken. AFTER: crisp 512px laminated Hertzian spiderweb crater + sparkling directional glass spray & micro-glints flying into the cabin.",
  },
  {
    id: "windshield-blowout-midair",
    shot: "windshield-blowout-midair",
    label: "02 · Car Windshield — Blowout Mid-Air Burst (115 ms)",
    focus: "115 ms after the 3rd shot blows out the laminated windshield. BEFORE: windshield STILL completely intact with tiny flat dots (never breaks!). AFTER: curved windshield explodes into tumbling 3D Fresnel glass shards, safety-glass spray, and gleaming perimeter frame remnants.",
  },
  {
    id: "windshield-broken-remnants",
    shot: "windshield-broken-remnants",
    label: "03 · Car Windshield — Broken Opening, A-Pillar Remnants & Glass Carpet",
    focus: "1.4 s after windshield blowout. BEFORE: intact unbroken windshield still sitting on the car. AFTER: wide-open broken windshield lined with crisp crystal 3D jagged remnants along A-pillars/roof/cowl, with sparkling glass settled on hood & asphalt.",
  },
  {
    id: "side-window-tempered-shatter",
    shot: "side-window-tempered-shatter",
    label: "04 · Car Side Window — Single-Shot Tempered Safety-Glass Shatter (115 ms)",
    focus: "115 ms after 1 single 9mm round strikes the driver door window. BEFORE: tiny flat decal + concrete chips on intact window. AFTER: instant explosive tempered glass cascade of faceted safety-glass cubelets & Fresnel shards erupting from ONLY that door pane, with door-sill remnants.",
  },
  {
    id: "bus-shelter-tempered-shatter",
    shot: "bus-shelter-tempered-shatter",
    label: "05 · Street Bus Shelter — Tempered Glass Shatter & Frame Remnants (135 ms)",
    focus: "135 ms after shooting a street-level tempered bus shelter glass panel. BEFORE: standard plate shatter without safety-glass dice. AFTER: dense tempered safety-glass cubelet + Fresnel wedge waterfall with 3D jagged crystal remnants seated flush in the shelter frame.",
  },
  {
    id: "cop-exit-200ms",
    shot: "cop-exit-200ms",
    label: "06 · Cop Car Shot — t = 0.22 s (Reaction Inside, No Frame-1 Glitch)",
    focus: "0.22 s after shooting a stopped patrol cruiser's windshield. BEFORE: officer ALREADY glitched/teleported full-size outside CLOSED cruiser doors on frame 1! AFTER: laminated spiderweb on windshield, siren/bar lit, officer still inside reacting & unbuckling (0 teleported outside).",
  },
  {
    id: "cop-exit-950ms-climbout",
    shot: "cop-exit-950ms-climbout",
    label: "07 · Cop Car Shot — t = 0.95 s (Door Open, Staggered Climb-Out)",
    focus: "0.95 s after shooting the patrol cruiser. BEFORE: officer already running around outside a car with magically closed doors. AFTER: real cruiser door swung open (~1 rad), officer visibly climbing out over the sill ducking under the roofline.",
  },
  {
    id: "cop-exit-2400ms-deployed",
    shot: "cop-exit-2400ms-deployed",
    label: "08 · Cop Car Shot — t = 2.40 s (Officers Deployed, Door Left Open)",
    focus: "2.40 s after shooting the patrol cruiser. BEFORE: officer standing beside an intact cruiser with closed doors. AFTER: officers cleanly deployed on foot with sidearms drawn, cruiser door realistically left open behind them as tactical cover, windshield cracked.",
  },
];

async function stageCarGlassAndCopExit(input) {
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
      if (child.id === "__cgceOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const hidePlayer = () => {
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;
  };
  const tick = (n, dt) => {
    const h = dt || (1 / 60);
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        try { CBZ.game.state = "playing"; } catch (_) {}
      }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(h); } catch (_) {}
      if (CBZ.player) { CBZ.player.dead = false; CBZ.player.hp = 100; }
    }
  };
  const debrisActiveCount = () => {
    const s = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : null;
    return s ? ((s.live || 0) + (s.grit || 0)) : 0;
  };

  let S = window.__cgceSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'),
      360000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      if (CBZ.game.state === "paused" && CBZ.city && CBZ.city.arena) { CBZ.game.state = "playing"; return true; }
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 600000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => {
      const c = document.getElementById("bootload");
      return !c || getComputedStyle(c).display === "none";
    }, 30000, 50);
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(350);
    tick(60);

    const cam = new T.PerspectiveCamera(40, (input.width || 1280) / (input.height || 760), 0.05, 1800);
    const overlay = document.createElement("div");
    overlay.id = "__cgceOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;" +
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    const A = CBZ.city && CBZ.city.arena;
    let sx = 0, sz = 0, heading = 0, vertical = true;
    if (A && A.roads && A.roads.length) {
      const r = A.roads[0];
      sx = r.x; sz = r.z; vertical = !!r.vertical;
      heading = vertical ? 0 : Math.PI / 2;
    }
    const sy = (CBZ.floorAt && CBZ.floorAt(sx, sz)) || 0;

    S = window.__cgceSeq = {
      cam, overlay, sx, sy, sz, heading, vertical,
      sedan: null, sideCar: null, cruiser: null, cruiserBasis: null, cruiserFiredT: 0,
    };
    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          S.cam.aspect = r.domElement.width / Math.max(1, r.domElement.height);
          S.cam.updateProjectionMatrix();
          try { if (CBZ.skyDome && CBZ.skyDome.parent) CBZ.skyDome.parent.position.copy(S.cam.position); } catch (_) {}
          r.render(CBZ.scene, S.cam);
        } catch (_) {}
      },
    };
  }

  hideHud();
  const sub = input.subject || {};
  const paintOverlay = (factsText) => {
    const q = (k) => S.overlay.querySelector("[data-" + k + "]");
    const side = q("side"), name = q("name"), focus = q("focus"), f = q("facts");
    side.textContent = input.side === "before" ? (input.beforeLabel || "BEFORE") : (input.afterLabel || "AFTER");
    side.style.cssText = "position:absolute;left:18px;top:14px;font:700 13px/1 sans-serif;letter-spacing:.14em;padding:7px 10px;border-radius:4px;background:" +
      (input.side === "before" ? "#8d2323" : "#1f6f3a");
    name.textContent = sub.label || sub.id || "";
    name.style.cssText = "position:absolute;left:18px;top:44px;font:700 18px/1.2 sans-serif";
    focus.textContent = sub.focus || "";
    focus.style.cssText = "position:absolute;left:18px;right:18px;top:69px;font:400 12px/1.35 sans-serif;opacity:.88;max-width:860px";
    f.textContent = factsText || "";
    f.style.cssText = "position:absolute;left:18px;right:18px;bottom:14px;font:500 12px/1.3 monospace;opacity:.94;background:rgba(0,0,0,.48);padding:5px 8px;border-radius:4px";
  };

  const setCam = (cx, cy, cz, tx, ty, tz, fov) => {
    S.cam.fov = fov || 38;
    S.cam.position.set(cx, cy, cz);
    S.cam.up.set(0, 1, 0);
    S.cam.lookAt(tx, ty, tz);
    S.cam.updateProjectionMatrix();
    S.cam.updateMatrixWorld(true);
    if (CBZ.camera) {
      CBZ.camera.fov = S.cam.fov;
      CBZ.camera.aspect = S.cam.aspect;
      CBZ.camera.position.copy(S.cam.position);
      CBZ.camera.lookAt(tx, ty, tz);
      CBZ.camera.updateProjectionMatrix();
      CBZ.camera.updateMatrixWorld(true);
    }
    try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  };

  const clearNearbyAmbient = (cx, cz, keepList) => {
    for (const c of (CBZ.cityCars || [])) {
      if (!c || !c.pos || (keepList && keepList.indexOf(c) >= 0)) continue;
      if (Math.hypot(c.pos.x - cx, c.pos.z - cz) < 26) {
        c.pos.x += 65; c.pos.z += 20;
        if (c.group) c.group.position.set(c.pos.x, c.pos.y || 0, c.pos.z);
      }
    }
  };
  const removeStagedCar = (car) => {
    if (!car) return;
    try { if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car); } catch (_) {}
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
    if (CBZ.cityCars) { const i = CBZ.cityCars.indexOf(car); if (i >= 0) CBZ.cityCars.splice(i, 1); }
  };

  const countOpenDoors = (car) => {
    if (!car) return 0;
    let n = 0;
    const doors = CBZ.carDoors ? CBZ.carDoors(car) : null;
    if (doors && doors.length) {
      for (const d of doors) {
        const g = CBZ.carDoorGroup ? CBZ.carDoorGroup(car, d.id) : null;
        if (g && g.parent && Math.abs(g.rotation.y || 0) > 0.12) n++;
      }
      if (n > 0) return n;
    }
    const f = car.group;
    const bag = f && f.userData && f.userData._cbzDoorLeaves;
    if (bag) {
      for (const k in bag) {
        const lv = bag[k];
        if (!lv) continue;
        if (lv.real && (lv.t || 0) > 0.12) n++;
        else if (!lv.real && lv.visible && Math.abs(lv.rotation.y || 0) > 0.12) n++;
      }
    }
    return n;
  };

  const paneMapOf = (car) => (car && CBZ.carGlass && CBZ.carGlass.paneList ? CBZ.carGlass.paneList(car) : null);
  const glassBrokenCount = (car) => {
    const pm = paneMapOf(car);
    if (!pm) return 0;
    let n = 0;
    for (const k in pm) if (pm[k] && pm[k].broken) n++;
    return n;
  };
  const paneState = (car, id) => {
    const pm = paneMapOf(car);
    return (pm && pm[id]) || null;
  };

  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  const rx = Math.cos(S.heading), rz = -Math.sin(S.heading);
  const metrics = {};
  let factsLine = "";

  if (sub.shot === "windshield-shot1-spiderweb") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeStagedCar(S.sedan); S.sedan = null;
    removeStagedCar(S.sideCar); S.sideCar = null;
    clearNearbyAmbient(S.sx, S.sz, []);
    const sedanModel = { name: "Bison Vista", brand: "bison", maker: "VLT", value: 3800, color: 0x203b66, s: 1.05, body: "sedan", detailStyle: "tesla-3", designStyle: "vista" };
    const car = CBZ.cityMakeCar(S.sx, S.sz, S.heading, S.vertical, sedanModel, 0.2);
    car.ai = false; car.v = 0; car.baseV = 0;
    if (car.group) car.group.visible = true;
    S.sedan = car;
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.driving = false;
      CBZ.player.pos.set(S.sx + fx * 6.5 + rx * 2.5, S.sy, S.sz + fz * 6.5 + rz * 2.5);
    }
    hidePlayer();
    setCam(S.sx + fx * 3.6 + rx * 1.55, S.sy + 1.55, S.sz + fz * 3.6 + rz * 1.55, S.sx + fx * 0.45, S.sy + 1.05, S.sz + fz * 0.45, 36);
    tick(25);
    if (car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);
    car.pos.set(S.sx, S.sy, S.sz); car.heading = S.heading; car.v = 0;
    if (car.group) { car.group.position.set(S.sx, S.sy, S.sz); car.group.rotation.y = S.heading; car.group.visible = true; }

    const aim = new T.Vector3(S.sx + fx * 0.65 + rx * 0.22, S.sy + 1.18, S.sz + fz * 0.65 + rz * 0.22);
    const muz = new T.Vector3(S.sx + fx * 5.2 + rx * 0.45, S.sy + 1.38, S.sz + fz * 5.2 + rz * 0.45);
    const dir = aim.clone().sub(muz).normalize();
    const res = CBZ.fpsTraceShot ? CBZ.fpsTraceShot("sidearm", muz.x, muz.y, muz.z, dir.x, dir.y, dir.z) : null;
    tick(5);
    setCam(S.sx + fx * 3.25 + rx * 1.35, S.sy + 1.52, S.sz + fz * 3.25 + rz * 1.35, S.sx + fx * 0.55, S.sy + 1.08, S.sz + fz * 0.55, 34);
    const ws = paneState(car, "windshield");
    metrics.windshieldCracked = ws && (ws.hits > 0 || ws.crazed || ws.broken) ? 1 : 0;
    metrics.windshieldBroken = ws && ws.broken ? 1 : 0;
    metrics.activeDebris = debrisActiveCount();
    factsLine = `shot1  hits=${ws ? ws.hits : 0}  crazed=${ws && ws.crazed ? 1 : 0}  broken=${metrics.windshieldBroken}  debris=${metrics.activeDebris}  glassHits=${res ? res.glass : 0}`;
  } else if (sub.shot === "windshield-blowout-midair") {
    const car = S.sedan;
    if (!car) return { ok: false, err: "missing staged sedan" };
    hidePlayer();
    const aim1 = new T.Vector3(S.sx + fx * 0.65 - rx * 0.12, S.sy + 1.17, S.sz + fz * 0.65 - rz * 0.12);
    const aim2 = new T.Vector3(S.sx + fx * 0.65 + rx * 0.06, S.sy + 1.20, S.sz + fz * 0.65 + rz * 0.06);
    const muz = new T.Vector3(S.sx + fx * 5.2 + rx * 0.2, S.sy + 1.36, S.sz + fz * 5.2 + rz * 0.2);
    if (CBZ.fpsTraceShot) {
      const d1 = aim1.clone().sub(muz).normalize();
      CBZ.fpsTraceShot("carbine", muz.x, muz.y, muz.z, d1.x, d1.y, d1.z);
      tick(3);
      const d2 = aim2.clone().sub(muz).normalize();
      CBZ.fpsTraceShot("carbine", muz.x, muz.y, muz.z, d2.x, d2.y, d2.z);
    }
    tick(7);
    setCam(S.sx + fx * 3.55 + rx * 1.65, S.sy + 1.62, S.sz + fz * 3.55 + rz * 1.65, S.sx + fx * 0.52, S.sy + 1.08, S.sz + fz * 0.52, 36);
    const ws = paneState(car, "windshield");
    metrics.windshieldBroken = ws && ws.broken ? 1 : 0;
    metrics.brokenPanes = glassBrokenCount(car);
    metrics.activeDebris = debrisActiveCount();
    factsLine = `blowout(115ms)  windshieldBroken=${metrics.windshieldBroken}  brokenPanes=${metrics.brokenPanes}  activeDebris=${metrics.activeDebris}`;
  } else if (sub.shot === "windshield-broken-remnants") {
    const car = S.sedan;
    if (!car) return { ok: false, err: "missing staged sedan" };
    hidePlayer();
    tick(85);
    setCam(S.sx + fx * 2.75 + rx * 1.28, S.sy + 1.50, S.sz + fz * 2.75 + rz * 1.28, S.sx + fx * 0.45, S.sy + 1.04, S.sz + fz * 0.45, 34);
    const ws = paneState(car, "windshield");
    metrics.windshieldBroken = ws && ws.broken ? 1 : 0;
    metrics.hasTeethRemnants = ws && ws.teeth ? 1 : 0;
    factsLine = `aftermath(1.4s)  windshieldBroken=${metrics.windshieldBroken}  frameTeeth=${metrics.hasTeethRemnants}`;
  } else if (sub.shot === "side-window-tempered-shatter") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeStagedCar(S.sedan); S.sedan = null;
    clearNearbyAmbient(S.sx, S.sz, []);
    const suvModel = { name: "Bison Frontier", brand: "bison", maker: "VLT", value: 12000, color: 0x26313d, s: 1.12, body: "suv", detailStyle: "suv", designStyle: "frontier" };
    const car = CBZ.cityMakeCar(S.sx, S.sz, S.heading, S.vertical, suvModel, 0.2);
    car.ai = false; car.v = 0; car.baseV = 0;
    if (car.group) car.group.visible = true;
    S.sideCar = car;
    hidePlayer();
    setCam(S.sx + rx * 3.4 + fx * 1.35, S.sy + 1.48, S.sz + rz * 3.4 + fz * 1.35, S.sx + fx * 0.15, S.sy + 1.12, S.sz + fz * 0.15, 36);
    tick(20);
    if (car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);
    car.pos.set(S.sx, S.sy, S.sz); car.heading = S.heading; car.v = 0;
    if (car.group) { car.group.position.set(S.sx, S.sy, S.sz); car.group.rotation.y = S.heading; car.group.visible = true; }

    const aim = new T.Vector3(S.sx + rx * 0.72 + fx * 0.18, S.sy + 1.24, S.sz + rz * 0.72 + fz * 0.18);
    const muz = new T.Vector3(S.sx + rx * 3.8 + fx * 0.35, S.sy + 1.28, S.sz + rz * 3.8 + fz * 0.35);
    const dir = aim.clone().sub(muz).normalize();
    if (CBZ.fpsTraceShot) CBZ.fpsTraceShot("sidearm", muz.x, muz.y, muz.z, dir.x, dir.y, dir.z);
    tick(7);
    setCam(S.sx + rx * 3.35 + fx * 1.45, S.sy + 1.48, S.sz + rz * 3.35 + fz * 1.45, S.sx + rx * 0.25 + fx * 0.12, S.sy + 1.10, S.sz + rz * 0.25 + fz * 0.12, 36);
    const ws = paneState(car, "windshield");
    const brokenN = glassBrokenCount(car);
    metrics.sideWindowBroken = brokenN > 0 && !(ws && ws.broken) ? 1 : 0;
    metrics.windshieldIntact = !(ws && ws.broken) ? 1 : 0;
    metrics.activeDebris = debrisActiveCount();
    factsLine = `side-1shot(115ms)  brokenPanes=${brokenN}  windshieldIntact=${metrics.windshieldIntact}  activeDebris=${metrics.activeDebris}`;
  } else if (sub.shot === "bus-shelter-tempered-shatter") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeStagedCar(S.sideCar); S.sideCar = null;
    hidePlayer();
    // Pick a street-level bus shelter glass panel (props.js: y ~ 1.19, hh ~ 0.99, kind === "view")
    const recs = CBZ.cityGlassRecs || [];
    let best = null, bestScore = 1e9;
    for (let i = 0; i < recs.length; i++) {
      const gp = recs[i];
      if (!gp || gp.shattered) continue;
      if (Math.min(gp.hw, gp.hd) > 0.06) continue;
      if (gp.y < 0.85 || gp.y > 1.55 || gp.hh < 0.85 || gp.hh > 1.15) continue;
      const pw = Math.max(gp.hw, gp.hd) * 2;
      if (pw < 1.0 || pw > 2.2) continue;
      const d = Math.hypot(gp.x, gp.z);
      if (d < bestScore) { bestScore = d; best = gp; }
    }
    if (!best) {
      for (let i = 0; i < recs.length; i++) {
        const gp = recs[i];
        if (!gp || gp.shattered || gp.yaw) continue;
        const pw = Math.max(gp.hw, gp.hd) * 2, ph = gp.hh * 2;
        if (pw < 1.0 || ph < 1.2 || gp.y < 1.0 || gp.y > 2.6) continue;
        const d = Math.hypot(gp.x, gp.z);
        if (d < bestScore) { bestScore = d; best = gp; }
      }
    }
    if (!best) return { ok: false, err: "no bus shelter / street glass found" };
    const horiz = best.hd <= best.hw;
    const yc = best.yc != null ? best.yc : 1, ys = best.ys != null ? best.ys : 0;
    const nx = horiz ? ys : yc, nz = horiz ? yc : -ys;
    const ux = horiz ? yc : ys, uz = horiz ? -ys : yc;
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(best.x + nx * 3.8, 0, best.z + nz * 3.8);
    setCam(best.x + nx * 3.2 + ux * 0.9, best.y + 0.25, best.z + nz * 3.2 + uz * 0.9, best.x, best.y, best.z, 42);
    tick(6);
    if (CBZ.cityShatterRay) {
      CBZ.cityShatterRay(best.x + nx * 2.2, best.y + 0.05, best.z + nz * 2.2, -nx, 0, -nz, 4.0, true, { directPlayer: true });
    }
    tick(8);
    setCam(best.x + nx * 3.2 + ux * 0.9, best.y + 0.25, best.z + nz * 3.2 + uz * 0.9, best.x, best.y, best.z, 42);
    metrics.paneShattered = best.shattered ? 1 : 0;
    metrics.frameTeeth = (best.teethIds && best.teethIds.length) ? best.teethIds.length : 0;
    metrics.activeDebris = debrisActiveCount();
    factsLine = `bus-shelter(133ms)  style=${best.glassStyle || "plate"}  shattered=${metrics.paneShattered}  frameTeeth=${metrics.frameTeeth}  activeDebris=${metrics.activeDebris}`;
  } else if (sub.shot === "cop-exit-200ms" || sub.shot === "cop-exit-950ms-climbout" || sub.shot === "cop-exit-2400ms-deployed") {
    const keepPlayerFacingCruiser = () => {
      const car = S.cruiser, B = S.cruiserBasis;
      if (!car || !B || !CBZ.player || !CBZ.player.pos) return;
      const px = car.pos.x + B.fx * 7.5 + B.rx * 4.2, pz = car.pos.z + B.fz * 7.5 + B.rz * 4.2;
      const py = (CBZ.floorAt && CBZ.floorAt(px, pz)) || B.y;
      CBZ.player.driving = false;
      CBZ.player.pos.set(px, py, pz); CBZ.player.vy = 0; CBZ.player.grounded = true;
      // Keep the real game camera looking straight at the cruiser during stepSim so
      // pedinstance.js NEVER frustum-culls the officers' instanced uniform meshes!
      if (CBZ.cam) {
        CBZ.cam.yaw = Math.atan2(-(car.pos.x - px), -(car.pos.z - pz));
        CBZ.cam.pitch = -0.05;
      }
      hidePlayer();
    };
    const tickWithFacing = (n) => {
      for (let i = 0; i < n; i++) {
        keepPlayerFacingCruiser();
        tick(1);
      }
    };

    if (sub.shot === "cop-exit-200ms") {
      if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
      if (CBZ.cityWantedReset) CBZ.cityWantedReset();
      if (CBZ.player && CBZ.player.pos) {
        CBZ.player.driving = false;
        CBZ.player.pos.set(S.sx + fx * 10, S.sy, S.sz + fz * 10);
      }
      const findCruiser = () => (CBZ.cityCars || []).filter(
        (c) => c && c._patrolCar && !c.dead && !c.player && c.ai && c.road && !c._unitResp && !c.police
      );
      for (let w = 0; w < 35 && !findCruiser().length; w++) tick(60);
      const list = findCruiser();
      if (!list.length) return { ok: false, err: "no patrol cruiser on street" };
      const car = list[0];
      S.cruiser = car;
      car._pullHoldT = 99;
      for (let w = 0; w < 24 && (car.v || 0) > 0.25; w++) tick(15);
      car.v = 0;
      const ch = car.heading || 0;
      const cfx = Math.sin(ch), cfz = Math.cos(ch), crx = Math.cos(ch), crz = -Math.sin(ch);
      const cy = car.pos.y || 0;
      S.cruiserBasis = { fx: cfx, fz: cfz, rx: crx, rz: crz, y: cy };
      clearNearbyAmbient(car.pos.x, car.pos.z, [car]);
      if (car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);

      tickWithFacing(20);
      if (CBZ.cityWantedReset) CBZ.cityWantedReset();
      car._pullHoldT = 99;

      // Aim cleanly through the cruiser's actual windshield height (center-right so we crack
      // the windshield without insta-killing the driver before we capture his climb-out!)
      const ci = CBZ.carCabinInfo ? CBZ.carCabinInfo(car) : null;
      const wsY = ci ? (ci.beltY + (ci.roofY - ci.beltY) * 0.56) : (cy + ((car.dims && car.dims.height) || 1.8) * 0.72);
      const wsZ = ci ? (ci.zFront - 0.10) : 0.65;
      const px = CBZ.player.pos.x, py = CBZ.player.pos.y, pz = CBZ.player.pos.z;
      const muz = new T.Vector3(px, py + 1.55, pz);
      const wsAim1 = new T.Vector3(car.pos.x + cfx * wsZ - crx * 0.14, cy + wsY, car.pos.z + cfz * wsZ - crz * 0.14);
      const wsAim2 = new T.Vector3(car.pos.x + cfx * wsZ - crx * 0.30, cy + wsY + 0.04, car.pos.z + cfz * wsZ - crz * 0.30);
      if (CBZ.fpsTraceShot) {
        const d1 = wsAim1.clone().sub(muz).normalize();
        CBZ.fpsTraceShot("sidearm", muz.x, muz.y, muz.z, d1.x, d1.y, d1.z);
        const d2 = wsAim2.clone().sub(muz).normalize();
        CBZ.fpsTraceShot("sidearm", muz.x, muz.y, muz.z, d2.x, d2.y, d2.z);
      }
      // Ensure BEFORE (where windshield glass hits did not call cityPoliceUnitHit) also registers the shot
      if (!car._unitResp && CBZ.cityDamageCar) {
        const pt = { x: car.pos.x + cfx * 1.4, y: cy + 0.9, z: car.pos.z + cfz * 1.4 };
        CBZ.cityCrime(120, { x: px, z: pz, type: "shots-fired" });
        CBZ.cityDamageCar(car, 4.2, { byPlayer: true, crumple: false, point: pt, normal: { x: cfx, y: 0, z: cfz }, cal: 1 });
      }
      tickWithFacing(13);
      S.cruiserFiredT = 13;
    } else if (sub.shot === "cop-exit-950ms-climbout") {
      tickWithFacing(44);
      S.cruiserFiredT += 44;
    } else {
      tickWithFacing(88);
      S.cruiserFiredT += 88;
    }

    const car = S.cruiser, B = S.cruiserBasis;
    if (!car || !B) return { ok: false, err: "missing staged cruiser" };
    const wide = sub.shot === "cop-exit-2400ms-deployed" ? 1.18 : 1.0;
    setCam(
      car.pos.x + B.fx * 5.6 * wide + B.rx * 4.1 * wide,
      B.y + 2.15 * wide,
      car.pos.z + B.fz * 5.6 * wide + B.rz * 4.1 * wide,
      car.pos.x, B.y + 1.05, car.pos.z,
      40
    );

    const unitCops = (CBZ.cityCops || []).filter((c) => c && !c.dead && c._unitCar === car);
    const alightingNow = unitCops.filter((c) => !!(c._exitingCar || (CBZ.moves && CBZ.moves.carBeat && CBZ.moves.carBeat(c)))).length;
    const fullyOut = unitCops.filter((c) => !c._exitingCar && !c._inUnitSeat && !(CBZ.moves && CBZ.moves.carBeat && CBZ.moves.carBeat(c))).length;
    const openDoors = countOpenDoors(car);
    const phase = (car._unitResp && car._unitResp.phase) || "none";
    const ws = paneState(car, "windshield");
    const elapsedMs = Math.round((S.cruiserFiredT / 60) * 1000);

    metrics.elapsedMs = elapsedMs;
    metrics.officersFullyOut = fullyOut;
    metrics.officersAlighting = alightingNow;
    metrics.cruiserDoorsOpen = openDoors;
    metrics.windshieldCracked = ws && (ws.hits > 0 || ws.crazed || ws.broken) ? 1 : 0;
    factsLine = `t=${elapsedMs}ms  phase=${phase}  fullyOut=${fullyOut}  climbingOut=${alightingNow}  openDoors=${openDoors}  wsHits=${ws ? ws.hits : 0}  wsCrazed=${ws && ws.crazed ? 1 : 0}`;
  }

  paintOverlay(factsLine);
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics, factsLine };
}

export default {
  id: "car-glass-and-cop-exit",
  title: "Gang City: Car & World Glass Shatter Realism + Staged Cop Car Exit",
  description: "Verifies laminated windshield spiderweb/blowout + crystal 3D perimeter frame remnants, single-shot tempered car door glass shatter, street tempered glass, and realistic staggered police cruiser exit (no frame-1 teleport).",
  beforeLabel: "BEFORE · origin/main",
  afterLabel: "AFTER · glass + cop exit",
  viewport: { width: 1280, height: 760 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageCarGlassAndCopExit,
};

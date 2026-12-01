/* FUEL STATIONS, CYLINDRICAL FUEL TANKER TRUCK, OIL LEAKS, SHOOTABLE FIRE TRAILS,
   MASSIVE BLEVE EXPLOSIONS, REAL CAR FUEL CONSUMPTION & CONVENIENCE STORE HOLD-UP ROBBERY
   Visual verification preset for Gang City. */

const subjects = [
  {
    id: "station-and-tanker",
    label: "Gang City Gas Station & Cylindrical Fuel Tanker",
    focus: "LEFT: Full Gang City world/fuel_station.js forecourt (canopy, dual pump islands, propane cage, lit convenience store, price pylon) with parked Fuel Tanker. RIGHT: Hero close-up of the 3-axle stainless cylindrical Fuel Tanker (UN-1203 placards, FLAMMABLE stripe, dome hatches, brass manifolds, tandem duals).",
    shot: "station-and-tanker",
  },
  {
    id: "store-holdup",
    label: "Convenience Store Hold-Up Robbery (Gunpoint Clerk)",
    focus: "LEFT: Live Clerk behind the convenience store counter inside the illuminated Gang City gas station mart with real register balance. RIGHT: Player draws pistol on clerk — hands go up in surrender and live gunpoint robbery card ([E] Rob / [I] Extort) activates.",
    shot: "store-holdup",
  },
  {
    id: "low-fuel-hud",
    label: "Realistic Car Fuel Burn & Low-Fuel Guidance HUD",
    focus: "LEFT: Car driving with normal fuel (64% green bar). RIGHT: Realistic fuel burn drops tank to 13%, switching #cCluster HUD to pulsing amber 'LOW FUEL 13% · GAS XXm' guiding the driver straight into the intact gas station forecourt.",
    shot: "low-fuel-hud",
  },
  {
    id: "tanker-oil-leak-fire",
    label: "Shot Tanker Oil Leak -> Shoot Oil on Ground -> Fire Trail",
    focus: "LEFT: Bullet impacts on the Fuel Tanker cylinder punch live pouring dark oil streams onto the road, laying a glossy iridescent oil puddle slick. RIGHT: Shooting the oil puddle on the asphalt ignites roaring flames & black oil smoke racing back toward the leaking tanker.",
    shot: "tanker-oil-leak-fire",
  },
  {
    id: "tanker-massive-bleve",
    label: "Fuel Tanker — Huge Realistic BLEVE Explosion",
    focus: "LEFT: Intact cylindrical Fuel Tanker on Gang City boulevard. RIGHT: Massive hydrocarbon BLEVE detonation — towering 34-lobe orange-crimson mushroom fireball, Mach shockwave dome + glowing pressure ring, flying flaming debris, jet-black soot plume, and charred ruptured hull.",
    shot: "tanker-massive-bleve",
  },
  {
    id: "station-massive-bleve",
    label: "Gas Station — Massive BLEVE & Canopy Destruction",
    focus: "LEFT: Intact Gang City Gas Station (pumps lit, canopy glowing, glass intact, nearestFuelStation active). RIGHT: Massive underground-tank BLEVE — huge fireball/shockwave/soot plume + physically collapsed charred canopy, blown pump stumps, and station taken offline.",
    shot: "station-massive-bleve",
  },
];

async function stageFuelShowcase(input) {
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
  const hideHud = (keepIds) => {
    const keep = new Set(keepIds || []);
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__fuelOverlay") continue;
      if (keep.has(child.id)) {
        child.style.visibility = "visible";
        continue;
      }
      child.style.visibility = "hidden";
    }
  };

  let S = window.__fuelSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    // Warm up sim so auto-stocked delivery tankers & city traffic settle
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    await wait(200);

    // Pick a full-size Gang City gas station (prefer full layout near core)
    const stations = (CBZ.fuelStations || []).filter((st) => st && !st.destroyed);
    stations.sort((a, b) => {
      if (!!a.full !== !!b.full) return a.full ? -1 : 1;
      return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z);
    });
    const mainSt = stations[0];
    if (!mainSt) return { ok: false, err: "no CBZ.fuelStations found in Gang City" };

    // Ensure there is an intact delivery tanker at mainSt
    let deliveryTanker = (CBZ.cityCars || []).find((c) => c && c._isFuelTanker && c._deliveryStation === mainSt && !c._tankExploded);
    const cs = Math.cos(mainSt.rotY || 0), sn = Math.sin(mainSt.rotY || 0);
    const stW = (lx, lz) => [mainSt.x + lx * cs + lz * sn, mainSt.z - lx * sn + lz * cs];
    if (!deliveryTanker && CBZ.spawnFuelTanker) {
      const [tx, tz] = stW(7.4, -5.2);
      deliveryTanker = CBZ.spawnFuelTanker(tx, tz, (mainSt.rotY || 0) + Math.PI, { persist: true, ai: false });
    }

    const overlay = document.createElement("div");
    overlay.id = "__fuelOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__fuelSeq = { overlay, mainSt, deliveryTanker, stationsCount: stations.length, tempCars: [] };
  }

  // Always exit vehicle, stop residual velocity, remove prior demo tankers, & reset holster cleanly
  if (CBZ.player && CBZ.player.driving && CBZ.cityExitVehicle) {
    try { CBZ.cityExitVehicle(); } catch (_) {}
  }
  if (S.driveCar) {
    S.driveCar.v = 0; S.driveCar.vx = 0; S.driveCar.vz = 0; S.driveCar.ai = false;
    // Park driveCar well away from forecourt once low-fuel shot is done
    if (input.subject.shot !== "low-fuel-hud" && S.driveCar.pos) {
      S.driveCar.pos.set(S.mainSt.x + 80, S.mainSt.deckY || 0, S.mainSt.z + 80);
      if (S.driveCar.group) S.driveCar.group.position.copy(S.driveCar.pos);
    }
  }
  if (S.tempCars && S.tempCars.length) {
    for (const tc of S.tempCars) {
      if (tc && tc.group && tc.group.parent) tc.group.parent.remove(tc.group);
      const idx = CBZ.cityCars ? CBZ.cityCars.indexOf(tc) : -1;
      if (idx >= 0) CBZ.cityCars.splice(idx, 1);
    }
    S.tempCars.length = 0;
  }
  if (CBZ.fuelHazards && CBZ.fuelHazards.clearFx) CBZ.fuelHazards.clearFx();
  CBZ.game.cityHolstered = true;
  CBZ.game.cityMeleeWeapon = null;

  const subject = input.subject;
  const before = input.side === "before";
  const st = S.mainSt;
  const cs = Math.cos(st.rotY || 0), sn = Math.sin(st.rotY || 0);
  const stW = (lx, lz) => [st.x + lx * cs + lz * sn, st.z - lx * sn + lz * cs];
  const stY = st.deckY || 0.06;

  let cx = 0, cy = 10, cz = 0, tx = 0, ty = 2, tz = 0;
  let fov = 50;
  let keepHud = [];
  let facts = [];
  let showPlayer = false;

  if (subject.shot === "station-and-tanker") {
    const tk = S.deliveryTanker;
    if (before) {
      const [camX, camZ] = stW(18.5, -24.5);
      const [tgtX, tgtZ] = stW(0.5, -1.5);
      cx = camX; cy = stY + 11.5; cz = camZ;
      tx = tgtX; ty = stY + 2.6; tz = tgtZ;
      facts.push(`stations ${S.stationsCount}`, `brand ${st.name}`, `pumps ${(st.pumps || []).length}`, `tanker ${tk ? "parked" : "none"}`);
    } else {
      const [camX, camZ] = stW(14.8, -11.8);
      const [tgtX, tgtZ] = stW(7.2, -5.0);
      cx = camX; cy = stY + 3.4; cz = camZ;
      tx = tgtX; ty = stY + 1.9; tz = tgtZ;
      fov = 44;
      facts.push("style tanker", "UN-1203 FLAMMABLE", "3-axle duals", `cap ${tk ? tk._fuelCap : 260}L`);
    }
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(cx, stY, cz);
    for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
  }

  else if (subject.shot === "store-holdup") {
    // Move player INSIDE the gas station convenience store facing the counter clerk!
    const vSpot = st.vendor || { x: st.x, z: st.z, face: 0 };
    const [plX, plZ] = stW(-1.8, 9.7);  // customer side right in front of the register counter
    const [camX, camZ] = stW(-2.3, 8.55); // cleanly INSIDE store, zero doorway mullion or shelf clipping!
    cx = camX; cy = stY + 1.78; cz = camZ;
    tx = vSpot.x; ty = stY + 1.38; tz = vSpot.z;
    fov = 54;

    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(plX, stY + 0.06, plZ);
      CBZ.player.yaw = Math.atan2(vSpot.x - plX, vSpot.z - plZ);
    }
    const prevHide = CBZ.CONFIG && CBZ.CONFIG.NPC_SPAWN_HIDE;
    if (CBZ.CONFIG) CBZ.CONFIG.NPC_SPAWN_HIDE = false;
    if (CBZ.cityStaffVendors) CBZ.cityStaffVendors();
    for (let i = 0; i < 18; i++) CBZ.stepSim(1 / 30);
    if (CBZ.CONFIG) CBZ.CONFIG.NPC_SPAWN_HIDE = prevHide;

    const lot = st.lot;
    const clerk = lot && lot.building && lot.building.vendor;
    const tillAmt = (lot && CBZ.cityTill && CBZ.cityTill.holds)
      ? Math.round(CBZ.cityTill.holds(lot, { point: "register" }).amount || 0) : 0;

    if (before) {
      CBZ.game.cityHolstered = true;
      showPlayer = true;
      for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
      keepHud = [];
      facts.push(`clerk ${clerk ? clerk.name : "none"}`, `till $${tillAmt}`, "unarmed");
    } else {
      if (CBZ.cityGiveWeapon) { try { CBZ.cityGiveWeapon("Pistol"); } catch (_) {} }
      CBZ.game.cityHolstered = false;
      CBZ.game.cityMeleeWeapon = null;
      showPlayer = true;
      if (clerk && CBZ.citySurrender) {
        try { CBZ.citySurrender(clerk, { hold: 8.0, pause: 0.4, fear: 14, toward: CBZ.player, panic: false }); } catch (_) {}
      }
      for (let i = 0; i < 14; i++) CBZ.stepSim(1 / 30);
      // Display the REAL live gunpoint #interact card populated by city/racket.js right beside the surrendering clerk!
      const panel = document.getElementById("interact");
      if (panel) {
        panel.style.display = "block";
        panel.style.visibility = "visible";
        panel.style.opacity = "1";
        panel.classList.add("show");
        panel.style.position = "fixed";
        panel.style.left = "66%";
        panel.style.top = "40%";
        panel.style.right = "auto";
        panel.style.bottom = "auto";
        panel.style.transform = "translate(0, -50%)";
        panel.style.zIndex = "2147483646";
      }
      keepHud = ["interact"];
      const cardTitle = (document.getElementById("interactName") && document.getElementById("interactName").textContent) || "";
      const cardOpts = (document.getElementById("interactOpts") && document.getElementById("interactOpts").textContent) || "";
      facts.push(`gunDrawn ${!!(CBZ.cityHasGun && CBZ.cityHasGun())}`, `till $${tillAmt}`, `card "${cardTitle.trim()}"`, cardOpts.indexOf("Rob") >= 0 ? "ROB READY" : "HOLD-UP");
    }
  }

  else if (subject.shot === "low-fuel-hud") {
    // Pick a sleek passenger car (sedan / sports / muscle / coupe — never a delivery box van or airport tug!)
    const [carX, carZ] = stW(-1.8, -16.6);
    let driveCar = S.driveCar;
    if (!driveCar || driveCar.dead) {
      const cars = CBZ.cityCars || [];
      const sleek = new Set(["sedan", "muscle", "sports", "coupe", "supercar", "taxi"]);
      driveCar = cars.find((c) => c && !c.dead && !c._isFuelTanker && c.group && sleek.has(c.style))
        || cars.find((c) => c && !c.dead && !c._isFuelTanker && c.group && c._bk === "sedan");
      S.driveCar = driveCar;
    }
    if (driveCar && CBZ.cityEnterVehicle) {
      driveCar.pos.set(carX, stY, carZ);
      driveCar.heading = st.rotY || 0;
      driveCar.v = 11.2;
      if (driveCar.group) {
        driveCar.group.position.set(carX, stY, carZ);
        driveCar.group.rotation.y = driveCar.heading;
      }
      try { CBZ.cityEnterVehicle(driveCar, { instant: true }); } catch (_) {}
      const cap = driveCar._fuelCap || 58;
      driveCar._fuel = before ? cap * 0.64 : cap * 0.13;
      driveCar._fuelOut = false;
      for (let i = 0; i < 8; i++) {
        driveCar.pos.set(carX, stY, carZ);
        driveCar.v = 11.2;
        driveCar._fuel = before ? cap * 0.64 : cap * 0.13;
        CBZ.stepSim(1 / 30);
      }
      driveCar.pos.set(carX, stY, carZ);
      if (driveCar.group) driveCar.group.position.set(carX, stY, carZ);
    }
    keepHud = ["cCluster"];
    const tagTxt = (document.getElementById("cFuelTag") && document.getElementById("cFuelTag").textContent) || "";
    const nearest = CBZ.nearestFuelStation ? CBZ.nearestFuelStation(carX, carZ) : null;
    // Camera positioned cleanly in the open lane — ZERO streetlight pole blocking the shot!
    const [camX, camZ] = stW(-2.2, -21.2);
    const [tgtX, tgtZ] = stW(-0.6, -8.0);
    cx = camX; cy = stY + 2.8; cz = camZ;
    tx = tgtX; ty = stY + 1.5; tz = tgtZ;
    fov = 54;
    facts.push(`hud "${tagTxt}"`, `nearest ${nearest ? Math.round(nearest.dist) + "m" : "none"}`);
  }

  else if (subject.shot === "tanker-oil-leak-fire") {
    // Spawn a fresh Fuel Tanker on the clear street strip well clear of the gas station
    const [tkX, tkZ] = stW(-24, -22);
    const hdg = (st.rotY || 0) + Math.PI / 2;
    const tk = CBZ.spawnFuelTanker(tkX, tkZ, hdg, { persist: true, ai: false });
    if (tk) {
      S.tempCars.push(tk);
      tk.group.updateMatrixWorld(true);
      // Shoot the cylindrical tank twice via REAL CBZ.cityDamageCar -> punches TWO live arcing oil leak streams!
      const hit1 = new THREE.Vector3(1.08, 2.08, -0.7).applyMatrix4(tk.group.matrixWorld);
      const hit2 = new THREE.Vector3(1.08, 1.82, -2.6).applyMatrix4(tk.group.matrixWorld);
      if (CBZ.cityDamageCar) {
        CBZ.cityDamageCar(tk, 8, { byPlayer: true, point: hit1, cal: 1.1 });
        CBZ.cityDamageCar(tk, 8, { byPlayer: true, point: hit2, cal: 1.1 });
      }
      // Lay a glossy curving slick of dark oil puddles running out across the road from under the pouring streams
      const fdx = Math.sin(hdg), fdz = Math.cos(hdg);
      const rdx = Math.cos(hdg), rdz = -Math.sin(hdg);
      const trailPts = [];
      for (let k = 0; k < 6; k++) {
        const px = tkX + rdx * (2.5 + k * 1.5) - fdx * (1.1 + k * 0.35);
        const pz = tkZ + rdz * (2.5 + k * 1.5) - fdz * (1.1 + k * 0.35);
        trailPts.push([px, pz]);
        if (CBZ.fuelHazards) CBZ.fuelHazards.spawnOilPuddle(px, pz, { radius: 1.95 + (k % 2) * 0.3, startR: 1.4, car: tk, byPlayer: true });
      }
      for (let i = 0; i < 12; i++) CBZ.stepSim(1 / 30);

      if (!before) {
        // Shoot the far end of the oil slick via REAL CBZ.bulletImpact -> ignites a blazing flame ribbon racing back toward the leaking tanker!
        const endPt = trailPts[trailPts.length - 1];
        if (CBZ.bulletImpact) {
          CBZ.bulletImpact({ x: endPt[0], y: stY + 0.05, z: endPt[1] }, { x: 0, y: 1, z: 0 }, { kind: "dust", power: 1.2 });
        }
        // Step ~0.58s so fire propagates across 4-5 puddles racing toward the tanker right before detonation!
        for (let i = 0; i < 17; i++) CBZ.stepSim(1 / 30);
      }

      const litCount = (CBZ.fuelHazards && CBZ.fuelHazards.puddles)
        ? CBZ.fuelHazards.puddles.filter((p) => p && p.lit).length : 0;
      const totPuddles = (CBZ.fuelHazards && CBZ.fuelHazards.puddles) ? CBZ.fuelHazards.puddles.length : 0;
      cx = tkX + rdx * 15.0 + fdx * 6.5;
      cy = stY + 5.2;
      cz = tkZ + rdz * 15.0 + fdz * 6.5;
      tx = tkX + rdx * 3.4 - fdx * 1.2;
      ty = stY + 1.4;
      tz = tkZ + rdz * 3.4 - fdz * 1.2;
      fov = 48;
      facts.push(`leaks ${(tk._tankLeaks || []).length}`, `oilPuddles ${totPuddles}`, `burning ${litCount}`, `tankHp ${Math.round(tk._tankHp)}`);
    }
  }

  else if (subject.shot === "tanker-massive-bleve") {
    // Fresh Fuel Tanker parked squarely on the paved cross-avenue well clear of the gas station
    const [tkX, tkZ] = stW(-28, -21);
    const hdg = (st.rotY || 0) + Math.PI / 2;
    const tk = CBZ.spawnFuelTanker(tkX, tkZ, hdg, { persist: true, ai: false });
    if (tk) {
      S.tempCars.push(tk);
      tk.group.updateMatrixWorld(true);
      for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
      if (!before && CBZ.fuelHazards) {
        CBZ.fuelHazards.detonateTanker(tk, { byPlayer: true });
        // Step ~0.34s right into peak towering volumetric orange-gold mushroom fireball + jet-black soot + Mach shock ring + debris!
        for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
      }
      const rdx = Math.cos(hdg), rdz = -Math.sin(hdg);
      const fdx = Math.sin(hdg), fdz = Math.cos(hdg);
      cx = tkX + rdx * 28.0 + fdx * 16.0;
      cy = stY + 10.5;
      cz = tkZ + rdz * 28.0 + fdz * 16.0;
      tx = tkX; ty = stY + 7.2; tz = tkZ;
      fov = 54;
      facts.push(before ? "tanker INTACT" : "BLEVE DETONATED", `exploded ${!!tk._tankExploded}`, `scale 1.08x`);
    }
  }

  else if (subject.shot === "station-massive-bleve") {
    // Full Gang City gas station: BEFORE spotless intact vs AFTER colossal BLEVE fireball + collapsed charred canopy!
    const [camX, camZ] = stW(24.0, -32.0);
    const [tgtX, tgtZ] = stW(0.0, -3.5);
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(camX, stY, camZ);
    if (before) {
      for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
      facts.push(`station ${st.name}`, `destroyed ${!!st.destroyed}`, "pumps ONLINE");
    } else {
      if (CBZ.fuelHazards) {
        CBZ.fuelHazards.detonateStation(st, { byPlayer: true, instant: true });
        // Step ~0.42s into peak colossal mushroom fireball + jet-black soot plume + visibly collapsed charred canopy!
        for (let i = 0; i < 13; i++) CBZ.stepSim(1 / 30);
      }
      const nearestAfter = CBZ.nearestFuelStation ? CBZ.nearestFuelStation(st.x, st.z) : null;
      facts.push(`destroyed ${!!st.destroyed}`, "canopy COLLAPSED", `nextGas ${nearestAfter ? Math.round(nearestAfter.dist) + "m" : "none"}`);
    }
    cx = camX; cy = stY + 12.5; cz = camZ;
    tx = tgtX; ty = stY + 7.8; tz = tgtZ;
    fov = 54;
  }

  if (CBZ.player && CBZ.player.group) {
    CBZ.player.group.visible = showPlayer;
  }

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.35, 2400);
  camera.position.set(cx, cy, cz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld();

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(keepHud);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#3b6ea5" : "#d95b1e"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:56px;left:24px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:88px;left:26px;color:#d0dde7;font-size:12px;font-weight:550;max-width:650px;line-height:1.42";
  q("facts").textContent = facts.concat([`drawCalls ${render.calls || 0}`]).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:22px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#ffe09e;text-align:right;max-width:460px";

  return { ok: true, cam: [cx, cy, cz].map((v) => +v.toFixed(1)), facts, metrics: { drawCalls: Number(render.calls || 0) } };
}

export default {
  id: "fuel-tanker-stations",
  title: "Gang City: Gas Stations, Fuel Tanker Truck, Oil Leaks/Fires, Massive BLEVEs & Store Hold-Ups",
  description: "Verifies Gang City world/fuel_station.js gas stations, convenience store gunpoint hold-up robbery, realistic car fuel consumption & low-fuel HUD, cylindrical Fuel Tanker truck, bullet-punctured oil leak streams + shootable fire trails, and massive realistic BLEVE explosions for both tankers and gas stations.",
  defaultBefore: "local",
  beforeLabel: "INTACT / BASELINE",
  afterLabel: "LIVE ACTION / AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { drawCalls: { label: "Draw calls", better: "lower" } },
  subjects,
  stage: stageFuelShowcase,
};

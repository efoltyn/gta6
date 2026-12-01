/* SIGNS, BILLBOARDS, PHONE APPS (ZILLOW & CARVANA), HANGAR/GARAGE STORAGE, AND DRIVABLE INDOOR CARS
   Before/after visual verification preset for Gang City. */

const subjects = [
  {
    id: "street-signs",
    label: "Intersection Signs, Street Blades & House Numbers",
    focus: "Close-up of a downtown intersection street-name blade, traffic signage, and adjacent shopfront/house numbers. BEFORE: horizontally mirrored street blades/STOP signs and squished 0-9 house numbers. AFTER: crisp readable street signs, right-side speed limits, and clean proud house numbers.",
    shot: "street-signs",
  },
  {
    id: "shop-signs-billboards",
    label: "Building Signs, Billboards & Sidewalk Ads",
    focus: "Downtown commercial avenue looking across storefront signs (Meridian Trust / shops), core-avenue & rooftop billboards, and sidewalk A-frames. BEFORE: billboards disabled by CITY_STREET_CLUTTER=false, F.door header piercing shop signs, zero A-frames. AFTER: clear storefront signs, glowing roadside/rooftop/wall billboards, and crisp sidewalk ads.",
    shot: "shop-signs-billboards",
  },
  {
    id: "first-floor-cars",
    label: "Dealership First-Floor Showroom Cars (Drivable)",
    focus: "Inside Premium Autos first-floor showroom looking at the display fleet. BEFORE: static merged realCarVisual scenery meshes (0 drivable CBZ.cityCars inside). AFTER: real live drivable CBZ.cityCars resting on the floor slab with windscreen price stickers.",
    shot: "first-floor-cars",
  },
  {
    id: "phone-zillow",
    label: "3D Phone — Zillow Real Estate, Land & Hangars App",
    focus: "In-hand 3D smartphone displaying the Zillow app. BEFORE: 4-app home screen with no Zillow app and parks/land unbuyable. AFTER: Zillow app listing city properties, open land parcels, garages, and airport hangars with Buy / Build Hangar / Build Garage.",
    shot: "phone-zillow",
  },
  {
    id: "phone-carvana",
    label: "3D Phone — Carvana All-Vehicles Store",
    focus: "In-hand 3D smartphone displaying the Carvana app. BEFORE: 4-app home screen with no Carvana app. AFTER: Carvana app letting the player browse and buy any car, supercar, bike, military tank, aircraft, or boat with instant delivery or garage/hangar storage.",
    shot: "phone-carvana",
  },
  {
    id: "hangar-garage-storage",
    label: "Owned Hangar Built on Land + Persistent Plane & Tank",
    focus: "Player-owned cleared land parcel with a built Hangar storing an F-35 fighter and an M1 Abrams tank. BEFORE: no buildable hangar piece and tanks/planes are not persisted in hangars. AFTER: real architectural hangar on owned land with stored aircraft & tank persisting in w.storage.",
    shot: "hangar-garage-storage",
  },
];

async function stageAll(input) {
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
  const hideHud = (keepCanvasOnly) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__sasOverlay") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  let S = window.__sasSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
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
    // Warm up city sim so worldstate hydrates, THEN credit funds cleanly
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    CBZ.game.cash = Math.max(CBZ.game.cash || 0, 50000000);
    CBZ.game.cityBank = Math.max(CBZ.game.cityBank || 0, 50000000);
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (_) {} }
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__sasOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__sasSeq = { overlay };
  }

  const A = CBZ.city.arena;
  const subject = input.subject;
  const facts = {};
  let useLiveCam = false;
  let cx = 0, cy = 8, cz = 0, tx = 0, ty = 3, tz = -20;

  // Ensure generous funds stay intact across shots
  CBZ.game.cash = Math.max(CBZ.game.cash || 0, 50000000);
  CBZ.game.cityBank = Math.max(CBZ.game.cityBank || 0, 50000000);
  // Always close phone between shots
  if (CBZ.phoneClose) { try { CBZ.phoneClose(); } catch (_) {} }
  if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;

  if (subject.shot === "street-signs") {
    // Pick a central signalized intersection with street-name blades
    const blades = (A && A._signalBlades) || [];
    const b0 = blades[Math.floor(blades.length * 0.25)] || blades[0];
    if (b0) {
      // b0 has x, y, z, nx, nz (facing normal)
      const nx = b0.nx || 0, nz = b0.nz || 1;
      tx = b0.x; ty = (b0.y || 5.4) - 0.1; tz = b0.z;
      cx = tx + nx * 6.5 - nz * 1.4;
      cy = ty - 0.6;
      cz = tz + nz * 6.5 + nx * 1.4;
    } else {
      cx = 10; cy = 4.8; cz = 18; tx = 0; ty = 5.2; tz = 0;
    }
    facts.signalBlades = blades.length;
    facts.adBoards = (CBZ.cityAdBoards || []).length;
  } else if (subject.shot === "shop-signs-billboards") {
    // Aim down a main commercial avenue with a shopfront (bank/carlot/bar) + billboard in view
    const lots = (A && A.shopLots) || (A && A.lots) || [];
    const boards = CBZ.cityAdBoards || [];
    const bigBoard = boards.find((b) => b.kind === "bill" || b.kind === "wall" || b.kind === "roof");
    const bankLot = lots.find((l) => l && l.building && (l.kind === "bank" || l.kind === "bar" || l.kind === "casino") && l.building.door);
    const targetLot = bankLot || lots.find((l) => l && l.building && l.building.shop && l.building.door);
    if (bigBoard) {
      tx = bigBoard.x; ty = (bigBoard.y || 0) + (bigBoard.kind === "roof" ? 3.5 : 8.5); tz = bigBoard.z;
      // Stand back 26m along a clear road/avenue direction
      const d = (targetLot && targetLot.building && targetLot.building.door) || null;
      if (targetLot && Math.hypot(targetLot.cx - tx, targetLot.cz - tz) < 70 && d) {
        const onx = -(d.nx || 0), onz = -(d.nz || -1);
        tx = (d.x + bigBoard.x) * 0.5;
        ty = 5.5;
        tz = (d.z + bigBoard.z) * 0.5;
        cx = tx + onx * 24 + onz * 10;
        cy = 7.5;
        cz = tz + onz * 24 - onx * 10;
      } else {
        const dir = bigBoard.mesh ? new THREE.Vector3(0, 0, 1).applyQuaternion(bigBoard.mesh.getWorldQuaternion(new THREE.Quaternion())) : new THREE.Vector3(0, 0, 1);
        cx = tx + dir.x * 22 + dir.z * 8;
        cy = Math.max(4.5, ty - 2.5);
        cz = tz + dir.z * 22 - dir.x * 8;
      }
    } else if (targetLot && targetLot.building && targetLot.building.door) {
      const d = targetLot.building.door;
      const onx = -(d.nx || 0), onz = -(d.nz || -1);
      tx = d.x; ty = 3.6; tz = d.z;
      cx = d.x + onx * 16 + onz * 6;
      cy = 4.6;
      cz = d.z + onz * 16 - onx * 6;
    }
    facts.totalAdBoards = boards.length;
    facts.billboards = boards.filter((b) => b.kind === "bill" || b.kind === "small" || b.kind === "roof" || b.kind === "wall").length;
    facts.aframes = (A && A._kerbFurniture && A._kerbFurniture.aframe) || 0;
  } else if (subject.shot === "first-floor-cars") {
    const lots = (A && A.shopLots) || (A && A.lots) || [];
    const carlot = lots.find((l) => l && l.kind === "carlot" && l.building && l.building.door);
    if (carlot) {
      const b = carlot.building, d = b.door;
      const inx = d.nx || 0, inz = d.nz || 1;
      const tx0 = carlot.cx, tz0 = carlot.cz;
      // Place camera just outside/inside the showroom bay looking at the first-floor fleet
      cx = d.x - inx * 4.5 + inz * 2.2;
      cy = 2.1;
      cz = d.z - inz * 4.5 - inx * 2.2;
      tx = tx0; ty = 1.0; tz = tz0;
      if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(d.x + inx * 2, 0.14, d.z + inz * 2);
      for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
      const cars = CBZ.cityCars || [];
      let inside = 0;
      const hw = (b.w || 20) * 0.52, hd = (b.d || 20) * 0.52;
      for (const c of cars) {
        if (!c || !c.pos || c.dead) continue;
        if (Math.abs(c.pos.x - carlot.cx) <= hw && Math.abs(c.pos.z - carlot.cz) <= hd && (c.pos.y || 0) < 2.2) inside++;
      }
      // Also check Mega-Tower deck cars
      let deckInside = 0;
      const mt = CBZ.cityMegaTower ? CBZ.cityMegaTower() : null;
      if (mt && mt.lot && mt.lot.building) {
        const mb = mt.lot.building;
        for (const c of cars) {
          if (!c || !c.pos || c.dead) continue;
          if (Math.abs(c.pos.x - mt.lot.cx) <= (mb.w || 30) * 0.52 && Math.abs(c.pos.z - mt.lot.cz) <= (mb.d || 30) * 0.52 && (c.pos.y || 0) < 2.5) deckInside++;
        }
      }
      facts.showroomDrivable = inside;
      facts.megaDeckDrivable = deckInside;
      facts.indoorDrivableCars = inside + deckInside;
    } else {
      facts.indoorDrivableCars = 0;
    }
  } else if (subject.shot === "phone-zillow" || subject.shot === "phone-carvana") {
    useLiveCam = true;
    // Stand on a nice downtown street looking down the avenue with the 3D phone raised
    const lots = (A && A.shopLots) || [];
    const ref = lots[0] || { cx: 0, cz: 0 };
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set((ref.cx || 0) + 18, 0.2, (ref.cz || 0) + 18);
      if (CBZ.cam) { CBZ.cam.yaw = 0.6; CBZ.cam.pitch = -0.05; }
    }
    const wantApp = subject.shot === "phone-zillow" ? "zillow" : "carvana";
    const hasApp = !!(CBZ.phoneApps && ((wantApp === "zillow" && CBZ.phoneApps.zillowList) || (wantApp === "carvana" && CBZ.phoneApps.carvanaList)));
    if (CBZ.phoneOpen) CBZ.phoneOpen(hasApp ? wantApp : "home");
    for (let i = 0; i < 12; i++) CBZ.stepSim(1 / 30);
    if (subject.shot === "phone-zillow") {
      const z = CBZ.cityZillow;
      const list = (z && z.listings && z.listings()) || [];
      facts.zillowApp = hasApp ? 1 : 0;
      facts.buyableListings = list.filter((r) => z.canBuy && z.canBuy(r)).length;
      facts.buyableLand = list.filter((r) => r.category === "land" && z.canBuy && z.canBuy(r)).length;
    } else {
      const list = (CBZ.phoneApps && CBZ.phoneApps.carvanaList) ? CBZ.phoneApps.carvanaList("all") : [];
      facts.carvanaApp = hasApp ? 1 : 0;
      facts.carvanaCatalog = list.length;
    }
  } else if (subject.shot === "hangar-garage-storage") {
    // On AFTER: buy a park/land parcel via Zillow, build a real hangar on it, store an F-35 + M1 Abrams inside!
    const Z = CBZ.cityZillow;
    const isOwnedRec = (r) => !!(r && ((Z && Z.isOwned && Z.isOwned(r)) || (CBZ.cityOwnsLot && CBZ.cityOwnsLot(r.lot))));
    const canBuyRec = (r) => !!(r && Z && (Z.canBuy ? Z.canBuy(r) : (r.legal && r.marketable !== false && !isOwnedRec(r))));
    const list = (Z && Z.listings && Z.listings()) || [];
    let landRec = list.find((r) => r.category === "land" && r.lot && r.lot.isLandParcel && (isOwnedRec(r) || canBuyRec(r)));
    if (!landRec) landRec = list.find((r) => r.category === "land" && (isOwnedRec(r) || canBuyRec(r)) && (r.lot.w || 24) >= 22 && (r.lot.d || 24) >= 22);
    if (!landRec) landRec = list.find((r) => r.category === "land") || list[0];
    let builtHangar = 0, storedAir = 0, storedArmor = 0;
    if (landRec && Z) {
      if (!isOwnedRec(landRec) && canBuyRec(landRec) && Z.buy) {
        try { Z.buy(landRec.id); } catch (_) {}
      }
      if (CBZ.cityPlots && CBZ.cityPlots.sync) CBZ.cityPlots.sync();
      const plot = CBZ.cityPlots && CBZ.cityPlots.ofLot ? CBZ.cityPlots.ofLot(landRec.lot) : null;
      if (plot && CBZ.compoundKit && CBZ.compoundKit.buildHangarOnPlot) {
        try { CBZ.compoundKit.buildHangarOnPlot(plot, { free: false }); } catch (_) {}
      }
      for (let i = 0; i < 15; i++) CBZ.stepSim(1 / 30);
      const hangars = (CBZ.compoundKit && CBZ.compoundKit.hangars) ? CBZ.compoundKit.hangars() : [];
      builtHangar = hangars.length;
      if (hangars.length && CBZ.cityStorage && CBZ.cityStorage.storeVehicleInHangar) {
        const H = hangars[0];
        if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(H.x - (H.ix || 0) * 12, 0.2, H.z - (H.iz || 1) * 12);
        if (CBZ.milModels && CBZ.milModels.load) {
          try { await CBZ.milModels.load(["f35", "m1_abrams"]); } catch (_) {}
        }
        try {
          CBZ.cityStorage.storeVehicleInHangar(H.key || ("ckh:" + Math.round(H.x) + "," + Math.round(H.z)), { kind: "air", id: "f35", name: "F-35A Lightning II", unitId: "f35", airKind: "jet" });
          CBZ.cityStorage.storeVehicleInHangar(H.key || ("ckh:" + Math.round(H.x) + "," + Math.round(H.z)), { kind: "armor", id: "m1_abrams", name: "M1 Abrams", unitId: "m1_abrams" });
        } catch (_) {}
        for (let i = 0; i < 65; i++) CBZ.stepSim(1 / 30);
        await wait(250);
      }
      const st = CBZ.cityStorage && CBZ.cityStorage.state ? CBZ.cityStorage.state() : {};
      storedAir = (st.storedAir || []).length;
      storedArmor = (st.storedArmor || []).length;
      // Frame the hangar opening from the front!
      const H0 = hangars[0];
      if (H0) {
        // ix, iz points INTO the hangar; stand OUTSIDE looking IN
        const ix = H0.ix || 0, iz = H0.iz || 1;
        const ax = H0.ax || 1, az = H0.az || 0;
        tx = H0.x; ty = 3.2; tz = H0.z;
        cx = H0.x - ix * 24 + ax * 10;
        cy = 9.0;
        cz = H0.z - iz * 24 + az * 10;
      } else {
        tx = landRec.lot.cx; ty = 2; tz = landRec.lot.cz;
        cx = tx + 24; cy = 11; cz = tz + 24;
      }
    }
    facts.builtHangars = builtHangar;
    facts.storedAir = storedAir;
    facts.storedArmor = storedArmor;
  }

  if (!useLiveCam) {
    if (CBZ.player && CBZ.player.pos && subject.shot !== "first-floor-cars") {
      CBZ.player.pos.set(cx, 0.2, cz);
    }
    for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
  }

  let camera;
  if (useLiveCam && CBZ.camera) {
    camera = CBZ.camera;
    camera.updateMatrixWorld(true);
  } else {
    const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
    camera = new THREE.PerspectiveCamera(50, aspect, 0.35, 2400);
    camera.position.set(cx, cy, cz);
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld(true);
  }

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:660px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = { ...facts, drawCalls: Number(render.calls || 0) };
  return { ok: true, cam: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "signs-apps-storage-cars",
  title: "Gang City: Signs/Billboards, Zillow & Carvana Apps, Hangar/Garage Storage & Drivable Indoor Cars",
  description: "Fixes mirrored/blocked signs & restores billboards, makes all first-floor/indoor cars drivable with glass smash-out, adds Zillow & Carvana apps to the 3D phone, adds buyable/buildable hangars & garages, and implements GTA-style persistent storage for planes, tanks, and vehicles.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    billboards: { label: "Billboards active", better: "higher" },
    indoorDrivableCars: { label: "First-floor drivable cars", better: "higher" },
    zillowApp: { label: "Zillow app on phone", better: "higher" },
    carvanaApp: { label: "Carvana app on phone", better: "higher" },
    builtHangars: { label: "Buildable hangars on land", better: "higher" },
    storedAir: { label: "Persisted hangar aircraft", better: "higher" },
    storedArmor: { label: "Persisted hangar armor", better: "higher" },
  },
  subjects,
  stage: stageAll,
};

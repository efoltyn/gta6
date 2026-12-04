/* FLOATING SECURITY CAMERAS FIX, PHONE CAMS APP & MULTI-SCREEN SECURITY ROOMS
   Before/after visual verification preset for Gang City.
   Covers:
     1) Precinct 13 entrance camera (1.9m floating in air -> flush on solid brick pier)
     2) The Spire Mega-Tower entrance camera (floating inside 13m hangar bay -> flush on flanking pier)
     3) Street-lamp camera close-up (crooked 30-deg floating bracket -> 360-deg dual-band shaft clamp)
     4) Airport terminal site-pole camera close-up (tilted 5.6cm above cap -> level flange flush on cap)
     5) 3D Smartphone Security Cams app (live 3D video feeds of owned buildings & places)
     6) The Spire Mega-Tower Floor 2 Security Control Room (6-screen wall + 3 console monitors + NVR racks)
     7) Sentinel Security storefront 6-screen surveillance wall (static grey -> 6 distinct live CCTV feeds) */

const subjects = [
  {
    id: "precinct-floating-cam",
    label: "Precinct 13 — Entrance Security Camera",
    focus: "Front entrance of Precinct 13. BEFORE: wall camera steps 1.9 m out into thin air over the steps at a crooked 23-degree tilt. AFTER: strictly vertical wall plate bolted flush against the solid brick pier beside the doorway.",
    shot: "precinct-cam",
  },
  {
    id: "megatower-hangar-cam",
    label: "The Spire Mega-Tower — Entrance Security Camera",
    focus: "Ground-floor hangar bay entrance of The Spire Mega-Tower. BEFORE: camera hangs alone in empty air dead-center inside the 13 m x 5.6 m open hangar doorway. AFTER: bolted flush onto the flanking structural pier watching the hangar apron.",
    shot: "megatower-cam",
  },
  {
    id: "street-lamp-cam",
    label: "Downtown Street-Lamp Camera — Shaft Clamp Close-Up",
    focus: "Side-profile close-up of a downtown street-lamp CCTV camera. BEFORE: crooked 30-degree wall plate floating in air off the tapered pole. AFTER: dual 360-degree steel banding straps clamped flush around the lamp shaft with horizontal arm.",
    shot: "lamp-cam",
  },
  {
    id: "airport-pole-cam",
    label: "Airport Terminal — Site Pole Camera Cap Close-Up",
    focus: "Side-profile close-up of the Airport Terminal CCTV pole top. BEFORE: adaptor collar tilted 30 degrees and floating 5.6 cm above the pole cap in air. AFTER: level adaptor flange seated 0.00 m flush on top of the pole cap.",
    shot: "pole-cam",
  },
  {
    id: "phone-cams-app",
    label: "3D Smartphone — Live Security Cams App (Owned Places)",
    focus: "3D smartphone held in hand. BEFORE: 6-app home screen with no way to view security cameras. AFTER: new Security Cams app streaming live 3D camera footage from buildings and places you own, with Prev/Next/GPS controls and camera list.",
    shot: "phone-cams",
  },
  {
    id: "megatower-security-room",
    label: "Big Building — Multi-Screen Security Control Room",
    focus: "Floor 2 of The Spire Mega-Tower (and Floor 1 of tall office/civic towers). BEFORE: generic apartment floor with no surveillance room. AFTER: dedicated Security Control Room with a 6-screen live CCTV wall, 3-screen console desk, and NVR server racks showing 6 distinct live camera feeds.",
    shot: "sec-room",
  },
  {
    id: "bank-security-room",
    label: "Meridian Trust Bank — Floor 1 Security Control Room",
    focus: "Upstairs Floor 1 of Meridian Trust Bank (and every tall office/civic tower). BEFORE: plain meeting room with one dead blue panel. AFTER: dedicated Security Control Room with a 6-screen live CCTV monitor bank, 3-monitor console desk, and blinking NVR server racks.",
    shot: "tower-secroom",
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
      if (child.id === "__cctvOverlay") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  let S = window.__cctvSeq;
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
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
    await wait(150);

    const overlay = document.createElement("div");
    overlay.id = "__cctvOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__cctvSeq = { overlay };
  }

  const A = CBZ.city.arena;
  const subject = input.subject;
  const before = input.side === "before";

  if (CBZ.phoneClose) { try { CBZ.phoneClose(); } catch (_) {} }
  if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;

  const lots = (A && A.lots) || [];
  const shopLots = (A && A.shopLots) || lots;
  const findDowntownShop = (kind) => {
    const cands = shopLots.filter((l) => l && l.building && (l.kind === kind || (l.building.shop && l.building.shop.kind === kind)));
    cands.sort((a, b) => Math.hypot(a.cx, a.cz + 700) - Math.hypot(b.cx, b.cz + 700));
    return cands[0] || null;
  };

  let cx = 0, cy = 8, cz = 0, tx = 0, ty = 3, tz = -20, fov = 48;
  let usePlayerCam = false;
  let needFeedsAt = null;

  if (subject.shot === "precinct-cam") {
    const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
    const px = st ? st.x : -240;
    const pz = st ? st.z : -1035.7;
    // Frame both the old floating spot (px, 3.15, pz + 1.9) and the new solid brick-pier mount (px - 2.55, 3.15, pz)
    tx = px - 1.25; ty = 3.15; tz = pz + 0.7;
    cx = px - 6.8; cy = 3.45; cz = pz + 4.8;
    fov = 45;
  } else if (subject.shot === "megatower-cam") {
    const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const lot = mt && mt.lot;
    const b = lot && lot.building;
    const door = b && b.door;
    if (lot && b && door) {
      const bx = b.ox != null ? b.ox : lot.cx, bz = b.oz != null ? b.oz : lot.cz;
      const ddx = door.x - bx, ddz = door.z - bz;
      let ox = 0, oz = 1;
      if (Math.abs(ddx) >= Math.abs(ddz)) { ox = ddx > 0 ? 1 : -1; oz = 0; }
      else { ox = 0; oz = ddz > 0 ? 1 : -1; }
      const hD = (Math.abs(ox) > 0.5 ? b.w : b.d) / 2;
      const fx = bx + ox * hD, fz = bz + oz * hD;
      const txx = -oz, tzz = ox;
      // Frame both the open hangar center (where BEFORE floats in empty air at x=-26)
      // and the solid structural pier at +txx * 7.6 (where AFTER mounts flush at x=-33.6).
      tx = fx + txx * 3.8; ty = 3.45; tz = fz + tzz * 3.8;
      cx = fx + ox * 9.8 + txx * 11.2; cy = 3.85; cz = fz + oz * 9.8 + tzz * 11.2;
    } else {
      tx = -29.8; ty = 3.45; tz = -712.0;
      cx = -37.2; cy = 3.85; cz = -702.2;
    }
    fov = 46;
  } else if (subject.shot === "lamp-cam") {
    // Tight side-profile close-up of the downtown street lamp at (9.8, -838.6)
    const lx = 9.8, lz = -838.6;
    const ctr = (A && A.center) || { x: 0, z: -700 };
    const yaw = Math.atan2(ctr.x - lx, ctr.z - lz);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = fz, rz = -fx; // perpendicular side-profile direction
    tx = lx + fx * 0.22; ty = 5.18; tz = lz + fz * 0.22;
    cx = lx + rx * 1.45 + fx * 0.35; cy = 5.22; cz = lz + rz * 1.45 + fz * 0.35;
    fov = 40;
  } else if (subject.shot === "pole-cam") {
    // Tight side-profile close-up of the Airport Terminal CCTV pole cap at (-287, 4.18, -18)
    const sp = (A && A.airportSpawn) || (CBZ.city && CBZ.city.airportSpawn) || { x: -290, z: -14, yaw: Math.PI };
    const px = sp.x + 3, pz = sp.z - 4;
    const yaw = sp.yaw != null ? sp.yaw : Math.PI;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = fz, rz = -fx;
    tx = px + fx * 0.04; ty = 4.28; tz = pz + fz * 0.04;
    cx = px + rx * 1.18 + fx * 0.16; cy = 4.26; cz = pz + rz * 1.18 + fz * 0.16;
    fov = 40;
  } else if (subject.shot === "phone-cams") {
    // Grant the player ownership of flagship properties so the Cams app showcases
    // real owned buildings & places with live 3D camera feeds!
    const Z = CBZ.cityZillow;
    const listings = (Z && Z.listings) ? Z.listings() : [];
    const bankRec = listings.find((r) => r && r.lot && r.lot.kind === "bank");
    const gunRec = listings.find((r) => r && r.lot && r.lot.kind === "guns");
    const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
    if (CBZ.game) CBZ.game.cash = Math.max(CBZ.game.cash || 0, 90000000);
    if (Z && Z.buy) {
      try { if (bankRec && (!Z.isOwned || !Z.isOwned(bankRec))) Z.buy(bankRec.id, true); } catch (_) {}
      try { if (gunRec && (!Z.isOwned || !Z.isOwned(gunRec))) Z.buy(gunRec.id, true); } catch (_) {}
    }
    if (mt && mt.lot) {
      CBZ.game.cityOwnsHangar = true;
      CBZ.game.cityHome = { lot: mt.lot, home: mt.lot.building && mt.lot.building.home };
    }
    // Stand on sunlit downtown avenue looking north toward the skyline
    cx = 6; cy = 1.8; cz = -790;
    tx = 6; ty = 4.5; tz = -740;
    fov = 56;
    usePlayerCam = true;
  } else if (subject.shot === "sec-room") {
    // Inside Floor 2 of The Spire Mega-Tower looking straight at the 6-screen live
    // surveillance wall + 3-screen operator console desk + 42U NVR server racks!
    const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const lot = mt && mt.lot;
    const b = lot && lot.building;
    const FH = (b && b.FH) || 3.2;
    const fy = 2 * FH;
    const bx = (b && b.ox != null) ? b.ox : (lot ? lot.cx : -26);
    const bz = (b && b.oz != null) ? b.oz : (lot ? lot.cz : -726);
    const ld = (b && b.localDoor) || { x: 0, z: (b && b.d ? b.d / 2 : 14), nx: 0, nz: -1 };
    const inx = ld.nx || 0, inz = ld.nz != null ? ld.nz : -1;
    const txx = -inz, tzz = inx;
    const halfD = (Math.abs(inx) > 0.5 ? (b ? b.w : 26) : (b ? b.d : 26)) / 2 - 0.8;
    const stairShift = (b && b.hasStairs && b.stairW) ? (b.stairW / 2) : 0;
    const rcx = bx + stairShift;
    const wallX = rcx + inx * (halfD - 0.35);
    const wallZ = bz + inz * (halfD - 0.35);
    tx = wallX; ty = fy + 1.48; tz = wallZ;
    cx = wallX - inx * 4.55 + txx * 1.15;
    cy = fy + 1.85;
    cz = wallZ - inz * 4.55 + tzz * 1.15;
    fov = 58;
    needFeedsAt = { x: cx, y: cy, z: cz };
  } else if (subject.shot === "tower-secroom") {
    // Inside Floor 1 of Meridian Trust Bank (or nearest tall commercial building with >= 4 storeys)
    const targetLot = findDowntownShop("bank")
      || lots.find((l) => l && l.building && (l.building.storeys || 0) >= 4 && (l.kind === "office" || l.kind === "bank"));
    if (targetLot && targetLot.building) {
      const b = targetLot.building;
      const FH = b.FH || 3.2;
      const fy = FH;
      const bx = b.ox != null ? b.ox : targetLot.cx;
      const bz = b.oz != null ? b.oz : targetLot.cz;
      const ld = b.localDoor || { x: 0, z: (b.d || 14) / 2, nx: 0, nz: -1 };
      const inx = ld.nx || 0, inz = ld.nz != null ? ld.nz : -1;
      const txx = -inz, tzz = inx;
      const halfD = (Math.abs(inx) > 0.5 ? (b.w || 16) : (b.d || 16)) / 2 - 0.8;
      const stairShift = (b.hasStairs && b.stairW) ? (b.stairW / 2) : 0;
      const rcx = bx + stairShift;
      const wallX = rcx + inx * (halfD - 0.35);
      const wallZ = bz + inz * (halfD - 0.35);
      tx = wallX; ty = fy + 1.48; tz = wallZ;
      cx = wallX - inx * 4.45 + txx * 1.0;
      cy = fy + 1.82;
      cz = wallZ - inz * 4.45 + tzz * 1.0;
    }
    fov = 58;
    needFeedsAt = { x: cx, y: cy, z: cz };
  }

  if (CBZ.player && CBZ.player.pos) {
    const py = subject.shot === "sec-room" ? (cy - 1.65) : 0.2;
    CBZ.player.pos.set(cx, py, cz);
  }
  for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 30);

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  let renderCam = null;

  if (usePlayerCam && CBZ.camera) {
    renderCam = CBZ.camera;
    renderCam.fov = fov;
    renderCam.aspect = aspect;
    renderCam.position.set(cx, cy, cz);
    renderCam.lookAt(tx, ty, tz);
    renderCam.updateProjectionMatrix();
    renderCam.updateMatrixWorld(true);
    if (CBZ.phoneOpen) {
      const hasCams = !before && !!(CBZ.phoneApps && CBZ.phoneApps.camsList);
      CBZ.phoneOpen(hasCams ? "cams" : "home");
      if (hasCams && CBZ._phoneView) CBZ._phoneView({ app: "cams", camTab: "owned" });
      for (let i = 0; i < 3; i++) CBZ.stepSim(1 / 30);
      // Re-aim CBZ.camera cleanly after stepSim so the background avenue is crisp
      renderCam.position.set(cx, cy, cz);
      renderCam.lookAt(tx, ty, tz);
      renderCam.updateMatrixWorld(true);
      if (hasCams && CBZ.cctvRenderNow) {
        try { CBZ.cctvRenderNow({ pos: renderCam.position }); } catch (_) {}
      }
    }
  } else {
    renderCam = new THREE.PerspectiveCamera(fov, aspect, 0.2, 2400);
    renderCam.position.set(cx, cy, cz);
    renderCam.lookAt(tx, ty, tz);
    renderCam.updateMatrixWorld(true);
    if (needFeedsAt && CBZ.cctvRenderNow) {
      try { CBZ.cctvRenderNow({ pos: needFeedsAt }); } catch (_) {}
    }
  }

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, renderCam);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const info = (CBZ.cctvInfo && CBZ.cctvInfo()) || {};
  const ownedCount = (CBZ.phoneApps && CBZ.phoneApps.camsOwnedCount) ? CBZ.phoneApps.camsOwnedCount() : 0;
  const facts = {
    cams: info.cameras || (CBZ.cctvCameras ? CBZ.cctvCameras.length : 0),
    screens: info.screens || (CBZ.cctvScreens ? CBZ.cctvScreens.length : 0),
    channels: info.channels || 1,
    ownedCams: ownedCount,
  };

  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:720px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:680px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = {
    cctvChannels: Number(info.channels || 1),
    cctvScreens: Number(info.screens || (CBZ.cctvScreens ? CBZ.cctvScreens.length : 0)),
    ownedPhoneCams: Number(ownedCount),
    drawCalls: Number(render.calls || 0),
  };
  return { ok: true, cam: [renderCam.position.x, renderCam.position.y, renderCam.position.z].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "cctv-phone-secrooms",
  title: "Gang City: Flush Security Cameras, Phone Cams App & Multi-Screen Security Rooms",
  description: "Fixes every floating security camera across Gang City (Precinct 13, Mega-Tower hangar bay, Town shops, street-lamp clamps, pole caps, and gunstore interior mounts); adds a live 3D Security Cams app to the in-hand smartphone for all owned buildings & places; and installs 6-channel live multi-screen Security Control Rooms inside big buildings and Sentinel Security.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    cctvChannels: { label: "Simultaneous live CCTV channels", better: "higher" },
    cctvScreens: { label: "Live CCTV screens in buildings", better: "higher" },
    ownedPhoneCams: { label: "Owned-property phone cams", better: "higher" },
  },
  subjects,
  stage: stageAll,
};

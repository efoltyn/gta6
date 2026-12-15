/* ============================================================================
   Visual comparison preset: Roofs, Bureau HQ Ground & Z-Fighting, Parachute Roof
   Landing, Floating Bomb Debris & Bombed-Store Interior Pop-Up.

   Compares origin/main (BEFORE) against fix/roofs-zfight-bureau-debris (AFTER)
   across 8 target shots:
     1. kingsport-exurb-roof      (2-st gable exurb metrohouse invisible roof -> full roof)
     2. countryside-hip-roof      (2-st hip countryside house floating hip-caps -> full hip roof)
     3. metro-brickhouse-flat-roof (3-st flat-roof brickhouse floating rakeBoards -> parapet)
     4. bureau-hq-ground-parking  (Bureau HQ campus ground + parking sea overview)
     5. bureau-hq-parking-grazing (Bureau HQ low grazing z-fighting & drive lines)
     6. bureau-hq-parachute-roof  (Parachute canopy landing on Bureau HQ 24m main roof)
     7. bombed-village-debris     (Bombed village settled rubble vs floating chunks/canopy/soot)
     8. bombed-store-walkin       (Walking into bombed downtown store: rubble vs popped-up interior)
============================================================================ */

const subjects = [
  {
    id: "kingsport-exurb-roof",
    label: "Kingsport Exurb Roadside House (2-Storey Gable)",
    focus: "2-storey metrohouse exurb roof renders solid shingled courses instead of being carved invisible with floating rake boards.",
  },
  {
    id: "countryside-hip-roof",
    label: "Countryside Roadside House (2-Storey Hip)",
    focus: "2-storey countryside hip roof renders complete hip slopes instead of empty roof void framed only by corner hip caps.",
  },
  {
    id: "metro-brickhouse-flat-roof",
    label: "Flat-Roof Brickhouse Metro Rowhouse (3-Storey)",
    focus: "Promoted flat-roof brickhouse rowhouse renders a crisp perimeter parapet instead of orphaned floating gable trim.",
  },
  {
    id: "bureau-hq-ground-parking",
    label: "Bureau Headquarters Campus Ground & Parking Sea",
    focus: "Textured campus turf, brushed concrete, connected flagstone plaza, kerbed treed parking islands, and flush non-shadow stripes replace flat plastic ground.",
  },
  {
    id: "bureau-hq-parking-grazing",
    label: "Bureau HQ Grazing Parking Lot & Service Lane",
    focus: "Eliminates exact coplanar tarmac overlaps, misaligned outside edge lines, and distant parking-lot z-fighting flicker.",
  },
  {
    id: "bureau-hq-parachute-roof",
    label: "Parachute Landing on Bureau HQ Roof (24 m)",
    focus: "Player descends under canopy and touches down cleanly onto Bureau HQ's 24 m main slab roof instead of being dragged off or killed.",
  },
  {
    id: "bombed-village-debris",
    label: "Bombed Village Settled Rubble (Ruvu Village)",
    focus: "Blast-damaged village huts and clinic settle cleanly onto the ground without floating anchored wall chunks, loose canopies, or dangling cracks.",
  },
  {
    id: "bombed-store-walkin",
    label: "Walking Into Bombed Clothing Store Footprint",
    focus: "Demolished downtown store footprint stays clean rubble when walked into instead of popping up lazy interior walls, racks, and counters.",
  },
];

async function stageRoofsBureauDebris(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "no CBZ/THREE" };

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__roofsBureauDebrisState;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
        document.querySelector('[data-mode="city"]'),
      300000, 200
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
    }
    const modeBtn = document.querySelector('.mode-btn[data-mode="city"]');
    if (modeBtn) modeBtn.click();
    await wait(250);
    let playClicked = false;
    const playing = await until(() => {
      const st = CBZ.game && CBZ.game.state;
      if (st === "playing") return true;
      if (st === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        const rbtn = document.getElementById("resumeBtn");
        if (rbtn && CBZ.game.state === "paused") rbtn.click();
        return CBZ.game.state === "playing";
      }
      if (st === "title" && CBZ.bootComplete !== false && !playClicked) {
        const button = document.getElementById("playBtn");
        if (button) { button.click(); playClicked = true; }
      }
      return CBZ.game && CBZ.game.state === "playing";
    }, 240000, 150);
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };
    await until(() => {
      const card = document.getElementById("bootload");
      return !card || getComputedStyle(card).display === "none" || !card.isConnected;
    }, 60000, 200);
    try {
      const card = document.getElementById("bootload");
      if (card) card.style.display = "none";
      if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide();
    } catch (_) {}
    try {
      if (typeof CBZ.setQualityLevel === "function") {
        CBZ.setQualityLevel(((CBZ.qualityLabels && CBZ.qualityLabels.length) || 5) - 1);
      }
    } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(400);
    S = window.__roofsBureauDebrisState = {};
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      child.style.visibility = "hidden";
    }
  };
  const setPlayerVisible = (vis) => {
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); else if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = !!vis;
    if (CBZ.camera && CBZ.camera.children) {
      for (const child of CBZ.camera.children) {
        let isViewModel = false;
        if (child && child.traverse) child.traverse((o) => { if (o && o.isMesh && o.renderOrder >= 999) isViewModel = true; });
        if (isViewModel) child.visible = false;
      }
    }
  };

  try { if (typeof CBZ.dayPhase === "function") CBZ.dayPhase(0.32); } catch (_) {}

  const gy = (x, z) => {
    try {
      if (typeof CBZ.cityGroundHeightAt === "function") {
        const y = CBZ.cityGroundHeightAt(x, z);
        if (Number.isFinite(y)) return y;
      }
    } catch (_) {}
    return 0;
  };

  const cities = Array.isArray(CBZ.metroCities) ? CBZ.metroCities : [];
  const metroById = (id) => cities.find((c) => c && c.id === id) || null;
  const arena = CBZ.city && CBZ.city.arena ? CBZ.city.arena : null;
  const lots = (arena && arena.lots) || [];
  const regions = (arena && arena.regions) || [];
  const govSites = Array.isArray(CBZ.govComplexes) ? CBZ.govComplexes : [];
  const agency = govSites.find((g) => g && g.id === "agency") || { cx: -320, cz: 420, hx: 154, hz: 132 };

  const resolvePose = (subjId) => {
    if (subjId === "kingsport-exurb-roof") {
      const m = metroById("kingsport") || cities[0];
      const P = m && m.plan;
      if (P && P.bldgs) {
        const pads = P.pads || [];
        const onPad = (x, z) => pads.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
        for (const b of P.bldgs) {
          if (!b || b.type !== "house" || b.farm || onPad(b.x, b.z)) continue;
          const st = Math.round(b.storeys || 2);
          if (st < 2) continue;
          const fnx = Math.sin(b.rot || 0), fnz = Math.cos(b.rot || 0);
          const ax = -fnz, az = fnx;
          const cx = b.x + fnx * 20 + ax * 14, cz = b.z + fnz * 20 + az * 14;
          const y = gy(b.x, b.z);
          return { x: cx, y: y + 12.5, z: cz, ax: b.x, ay: y + 5.8, az: b.z, fov: 56, air: false };
        }
      }
      return { x: -4100, y: 12.5, z: 980, ax: -4120, ay: 5.5, az: 1000, fov: 56, air: false };
    }

    if (subjId === "countryside-hip-roof") {
      const mc = CBZ.metroCountryside;
      const CP = mc && mc.plan;
      const MF = CBZ.metroFabric;
      if (CP && CP.bldgs) {
        for (let i = 0; i < CP.bldgs.length; i++) {
          const b = CP.bldgs[i];
          if (!b || b.type !== "house" || b.farm) continue;
          let st = Math.round(b.storeys || 1), isHip = (b.roof === "hip");
          if (MF && MF.houseSpec) {
            try {
              const Sp = MF.houseSpec(CP, i);
              if (Sp) { st = Sp.st; isHip = !!Sp.hip; }
            } catch (_) {}
          }
          if (st < 2 || !isHip) continue;
          const fnx = Math.sin(b.rot || 0), fnz = Math.cos(b.rot || 0);
          const ax = -fnz, az = fnx;
          const cx = b.x + fnx * 19 + ax * 13, cz = b.z + fnz * 19 + az * 13;
          const y = gy(b.x, b.z);
          return { x: cx, y: y + 12.5, z: cz, ax: b.x, ay: y + 5.8, az: b.z, fov: 56, air: false };
        }
      }
      return { x: 678, y: 12, z: -2328, ax: 660, ay: 5.5, az: -2320, fov: 56, air: false };
    }

    if (subjId === "metro-brickhouse-flat-roof") {
      for (const m of cities) {
        const P = m && m.plan;
        if (!P || !P.bldgs) continue;
        for (const b of P.bldgs) {
          if (!b || b.type !== "row" || b.shop) continue;
          if (b.v && b.v.painted) continue;
          if (b.roof !== "flat") continue;
          const st = Math.round(b.storeys || 3);
          if (st < 2 || st > 4) continue;
          const fnx = Math.sin(b.rot || 0), fnz = Math.cos(b.rot || 0);
          const ax = -fnz, az = fnx;
          const cx = b.x + fnx * 16 + ax * 12, cz = b.z + fnz * 16 + az * 12;
          const y = gy(b.x, b.z);
          return { x: cx, y: y + st * 3.3 + 5.8, z: cz, ax: b.x, ay: y + st * 3.1, az: b.z, fov: 54, air: false };
        }
      }
      return { x: 0, y: 16, z: 22, ax: 0, ay: 10, az: 0, fov: 54, air: false };
    }

    if (subjId === "bureau-hq-ground-parking") {
      const cx = agency.cx, cz = agency.cz;
      const y = gy(cx, cz);
      // Elevated 3/4 view across East Entrance drive, flagstone plaza, and South parking lots
      return { x: cx + 108, y: y + 48, z: cz + 92, ax: cx - 12, ay: y + 1.0, az: cz + 14, fov: 62, air: true };
    }

    if (subjId === "bureau-hq-parking-grazing") {
      const cx = agency.cx, cz = agency.cz;
      const y = gy(cx, cz);
      // Low grazing view right over approach drive + west parking lot + service lane junction
      return { x: cx + 44, y: y + 3.2, z: cz + 18, ax: cx - 58, ay: y + 0.6, az: cz + 2, fov: 58, air: false };
    }

    if (subjId === "bureau-hq-parachute-roof") {
      const cx = agency.cx - 20, cz = agency.cz - 44; // Main slab center
      const y = gy(cx, cz);
      // Frame the player touching down on Bureau HQ's 24m main slab roof
      return {
        x: cx + 22, y: y + 29.5, z: cz + 24,
        ax: cx, ay: y + 24.4, az: cz,
        fov: 58, air: true,
        dropX: cx, dropZ: cz, roofY: y + 24.0,
      };
    }

    if (subjId === "bombed-village-debris") {
      let rx = -4360, rz = -1560;
      for (const cd of CBZ.COUNTRIES || []) {
        const s = (cd.settlements || []).find((q) => q && (q.id === "mbeya_east" || /Ruvu/i.test(q.name || "")));
        if (s && isFinite(s.cx) && isFinite(s.cz)) { rx = s.cx; rz = s.cz; break; }
      }
      if (rx === -4360) {
        const rv = regions.find((r) => r && /Ruvu/i.test(r.name || ""));
        if (rv && isFinite(rv.minX)) { rx = (rv.minX + rv.maxX) * 0.5; rz = (rv.minZ + rv.maxZ) * 0.5; }
      }
      const y = gy(rx, rz);
      return { x: rx + 26, y: y + 18, z: rz + 34, ax: rx, ay: y + 2.0, az: rz, fov: 62, air: true, villageCx: rx, villageCz: rz };
    }

    if (subjId === "bombed-store-walkin") {
      const lot = arena && arena.clothingLot
        ? arena.clothingLot
        : lots.find((l) => l && l.building && l.building.shop && (l.building.shop.kind === "clothing" || l.building.shop.kind === "guns"));
      if (lot) {
        const y = gy(lot.cx, lot.cz);
        const b = lot.building || {};
        const dr = b.door || { nx: 0, nz: 1 };
        // Stand slightly inside / facing across the bombed store footprint
        return {
          x: lot.cx + dr.nx * ((b.d || 14) * 0.35),
          y: y + 1.85,
          z: lot.cz + dr.nz * ((b.d || 14) * 0.35),
          ax: lot.cx - dr.nx * 5,
          ay: y + 1.6,
          az: lot.cz - dr.nz * 5,
          fov: 68, air: false,
          storeLotCx: lot.cx, storeLotCz: lot.cz, storeKind: (b.shop && b.shop.kind) || "clothing",
        };
      }
      return { x: 0, y: 1.85, z: 10, ax: 0, ay: 1.6, az: -10, fov: 68, air: false };
    }

    return null;
  };

  const subj = input.subject;
  const camPose = (input.referenceStage && input.referenceStage.camera) || resolvePose(subj.id);
  if (!camPose) return { ok: false, err: "no pose for " + subj.id };

  const P = CBZ.player;
  const camera = CBZ.camera;
  const park = (px, py, pz, grounded) => {
    if (!P || !P.pos) return;
    P.driving = false;
    P.dead = false;
    P.hp = 100;
    P.pos.set(px != null ? px : camPose.x, py != null ? py : (camPose.air ? camPose.y : camPose.y - 1.6), pz != null ? pz : camPose.z);
    P.grounded = grounded != null ? grounded : !camPose.air;
    const vy = camPose.air ? -6 : 0;
    if (P.vel && P.vel.set) P.vel.set(0, vy, 0);
    if (typeof P.vy === "number") P.vy = vy;
  };
  const aim = () => {
    if (!camera) return;
    camera.aspect = input.width / input.height;
    camera.fov = camPose.fov || 60;
    camera.position.set(camPose.x, camPose.y, camPose.z);
    camera.lookAt(camPose.ax, camPose.ay, camPose.az);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    try { if (typeof CBZ.skySync === "function") CBZ.skySync(); } catch (_) {}
  };
  const tickWithPark = (frames, px, py, pz, grounded) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0;
      CBZ.slowmo = 0;
      park(px, py, pz, grounded);
      aim();
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
    park(px, py, pz, grounded);
  };
  const tickFree = (frames) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0;
      CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
  };
  const sig = () => {
    let a = null;
    try { a = CBZ.metroAudit ? CBZ.metroAudit() : null; } catch (_) {}
    if (!a) return "none";
    return [a.tileBuilds, a.tileDrops, a.farBuilds, a.kitBuilds || 0, a.farMap ? 1 : 0].join("/");
  };

  // Settle city/metro/gov streamers around shot focus first
  const parkX = camPose.dropX != null ? camPose.dropX : (camPose.villageCx != null ? camPose.villageCx : (camPose.storeLotCx != null ? camPose.storeLotCx : camPose.ax));
  const parkZ = camPose.dropZ != null ? camPose.dropZ : (camPose.villageCz != null ? camPose.villageCz : (camPose.storeLotCz != null ? camPose.storeLotCz : camPose.az));
  const t0 = Date.now();
  let last = "", still = 0, rounds = 0;
  while (rounds < 20 && Date.now() - t0 < 25000) {
    tickWithPark(15, parkX, camPose.y, parkZ, false);
    await wait(250);
    rounds++;
    const s = sig();
    if (s === last) still++; else { still = 0; last = s; }
    if (rounds >= 4 && still >= 3) break;
  }

  const metrics = {};

  if (subj.id === "bureau-hq-parachute-roof") {
    // Settle Bureau HQ first, then drop player from y = roofY + 6.5 under open parachute canopy
    tickWithPark(20, camPose.dropX, camPose.roofY + 6.5, camPose.dropZ, false);
    P.hp = 100; P.dead = false; P.grounded = false;
    P.pos.set(camPose.dropX, camPose.roofY + 6.5, camPose.dropZ);
    P.vy = -4;
    if (P.vel && P.vel.set) P.vel.set(0, -4, 0);
    try {
      if (CBZ.cityBailOut) {
        CBZ.cityBailOut({ pos: { x: P.pos.x, y: P.pos.y, z: P.pos.z }, vel: { x: 0, y: -2, z: 0 }, yaw: 0 });
        if (CBZ.cityChuteDeploy) CBZ.cityChuteDeploy();
      }
    } catch (_) {}
    tickFree(150);
    const chuteNow = CBZ.cityChuteState ? CBZ.cityChuteState() : null;
    metrics.chuteStillActiveAfterLanding = chuteNow ? 1 : 0;
    metrics.playerGroundedOnRoof = P.grounded ? 1 : 0;
    metrics.playerFinalY = +P.pos.y.toFixed(2);
    metrics.playerHpAfterLanding = +(P.hp || 0).toFixed(1);
    setPlayerVisible(true);
  } else if (subj.id === "bombed-village-debris") {
    // Bomb all lots in the village neighborhood via real explosions + demolition
    const vx = camPose.villageCx != null ? camPose.villageCx : camPose.ax;
    const vz = camPose.villageCz != null ? camPose.villageCz : camPose.az;
    // Wait until citystream has built village lots nearby
    for (let r = 0; r < 12; r++) {
      const builtLots = lots.filter((l) => l && l.building && l.building.colliders && l.building.colliders.length && Math.hypot(l.cx - vx, l.cz - vz) < 130);
      if (builtLots.length >= 4) break;
      tickWithPark(12, vx, camPose.y, vz, false);
    }
    const nearLots = lots.filter((l) => l && l.building && Math.hypot(l.cx - vx, l.cz - vz) < 130);
    for (const l of nearLots) {
      const ly = gy(l.cx, l.cz);
      try {
        if (CBZ.cityExplosion) CBZ.cityExplosion(l.cx, l.cz, 18, 25, { noAudio: true });
        else if (CBZ.collapse && CBZ.collapse.damage) CBZ.collapse.damage(l, { x: l.cx, y: ly + 1.5, z: l.cz }, 16, 120);
        if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) CBZ.cityDemolition.destroy(l, { quiet: true });
      } catch (_) {}
    }
    tickFree(120);
    park(camPose.x, camPose.y, camPose.z, false);
    setPlayerVisible(false);
  } else if (subj.id === "bombed-store-walkin") {
    // Find the target store lot, stream it in briefly, demolish to debris, then walk inside
    const targetLot = lots.find((l) => l && Math.hypot(l.cx - camPose.storeLotCx, l.cz - camPose.storeLotCz) < 5)
      || (arena && arena.clothingLot)
      || lots.find((l) => l && l.building && l.building.shop && l.building.shop.kind === camPose.storeKind);
    if (targetLot) {
      const ly = gy(targetLot.cx, targetLot.cz);
      // Stand briefly outside the store so its shell + door frame exist
      tickWithPark(12, camPose.x, ly + 0.1, camPose.z, true);
      try {
        if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) CBZ.cityDemolition.destroy(targetLot, { quiet: false });
      } catch (_) {}
      tickFree(36);
      // Now walk player right inside the bombed store footprint for 60 frames so lazy loaders fire!
      tickWithPark(60, targetLot.cx, ly + 0.1, targetLot.cz, true);
    }
    setPlayerVisible(false);
  } else {
    tickWithPark(18);
    setPlayerVisible(false);
  }

  hideHud();
  aim();
  try { CBZ.renderer.render(CBZ.scene, camera); } catch (_) {}

  return { ok: true, camera: camPose, metrics };
}

export default {
  id: "roofs-bureau-debris",
  title: "Roofs, Bureau HQ Ground & Z-Fighting, Parachute Roof Landing, Bombed Village & Stores",
  description: "Verifies repaired pitched/flat roofs on metro/countryside houses & brickhouse rows, textured & non-flickering Bureau HQ campus & parking lots, parachute roof landing on Bureau HQ 24 m slab, settled village bomb debris, and suppression of lazy interior pop-ups inside bombed stores.",
  beforeLabel: "Before (origin/main)",
  afterLabel: "After (fix/roofs-zfight-bureau-debris)",
  pairNote: "Seed 90210, noon sky, top quality tier, frozen rAF driven deterministically via CBZ.stepSim; AFTER reuses BEFORE's camera pose and executes identical physics/collapse/chute sequences.",
  method: "Boots Gang Life, settles metro/countryside/govcomplex streamers, captures roofs and Bureau HQ ground/z-fighting, simulates parachute descent onto Bureau HQ roof, bombs village & downtown store and walks inside bombed footprint.",
  defaultFocus: "All six world-polish fixes verified side-by-side against origin/main.",
  viewport: { width: 1280, height: 720 },
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  readyExpression: "document.getElementById('playBtn') && document.querySelector('.mode-btn[data-mode=\"city\"]')",
  metricsNote: "Measured live during the photographed simulation stage.",
  metrics: {
    chuteStillActiveAfterLanding: { label: "Chute still stuck active after landing on Bureau HQ roof", better: "lower" },
    playerGroundedOnRoof: { label: "Player grounded cleanly on Bureau HQ roof", better: "higher" },
    playerFinalY: { label: "Player Y after parachute touchdown (m)", better: "higher" },
    playerHpAfterLanding: { label: "Player HP after parachute roof landing", better: "higher" },
  },
  subjects,
  stage: stageRoofsBureauDebris,
};

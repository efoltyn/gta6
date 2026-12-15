/* ============================================================================
   Visual comparison preset: House Road Access
   Compares origin/main (BEFORE) against fix/house-road-access (AFTER) across
   10 key disconnected-lot, backward-farmstead, fence-in-road, collector-sidewalk,
   kerbed-town-driveway, link-road-collision, village-footpath, and biome shots:
     1. metro-exurb-farmstead     (Kingsport exurb farmstead)
     2. metro-exurb-house         (Kingsport / metro exurb house)
     3. countryside-road-fence    (Countryside house fence & drive vs highway)
     4. countryside-farmstead     (Countryside farmhouse drive reach to highway)
     5. metro-collector-sidewalk  (Karvel collector-street fences & driveways)
     6. kerbed-town-driveways     (Dry Gulch dropped granite kerb & footway apron)
     7. town-link-collision       (Cape Harbor incoming link road vs Main St)
     8. village-footpaths         (Ruvu Village low oblique footpaths & tracks)
     9. snow-lodge-road           (Mount Mercy Alpine Ski Lodge concrete spur)
    10. desert-motel-apron        (Saltlands Roadside Motel asphalt aprons)

   Matches lod-shell-parity.mjs's headless-safe boot, auto-unpause, frozen rAF,
   non-boolean P._aircraft handling, and real-time metro/town streamer settle.
============================================================================ */

const subjects = [
  {
    id: "metro-exurb-farmstead",
    label: "Metro Exurb Farmstead (Kingsport)",
    focus: "Exurb farmstead rotated to face its street with full driveway/yard instead of facing 180 deg backwards without road access.",
  },
  {
    id: "metro-exurb-house",
    label: "Metro Exurb Roadside House (Kingsport)",
    focus: "Exurb roadside house promotes with fenced front yard and driveway connecting to rural street instead of bare void.",
  },
  {
    id: "countryside-road-fence",
    label: "Countryside Roadside House (Fence/Drive vs Road)",
    focus: "Countryside house with tight setback keeps its front fence behind the verge and ends its driveway flush at the highway edge.",
  },
  {
    id: "countryside-farmstead",
    label: "Countryside Farmstead (Driveway to Highway)",
    focus: "Countryside farmhouse driveway reaches the highway edge seamlessly instead of stopping 4.5 m short in open grass.",
  },
  {
    id: "metro-collector-sidewalk",
    label: "Metro Collector Street Suburb (Karvel)",
    focus: "Suburb house fences sit cleanly behind the collector sidewalk with raised driveways bridging sidewalk + rolled kerb to asphalt.",
  },
  {
    id: "kerbed-town-driveways",
    label: "Kerbed Town Driveways (Dry Gulch)",
    focus: "Inner residential town houses receive real streetKit dropped granite kerbs and footway crossing aprons instead of unbroken kerbs.",
  },
  {
    id: "town-link-collision",
    label: "Mini-City Link Road Entry (Cape Harbor)",
    focus: "Gated Main Street entry with keep-clear corridor removes the church placed across Cape Harbor's incoming link road.",
  },
  {
    id: "village-footpaths",
    label: "Foreign Village Footpaths (Ruvu Village)",
    focus: "Low oblique over Ruvu Village showing east-gate track connection and compound footpaths meeting tracks cleanly.",
  },
  {
    id: "snow-lodge-road",
    label: "Mount Mercy Alpine Ski Lodge Access Spur",
    focus: "Dedicated 9 m concrete access spur from Pinecrest Road reaches the Alpine Ski Lodge entrance across the snow.",
  },
  {
    id: "desert-motel-apron",
    label: "Saltlands Roadside Motel Highway Aprons",
    focus: "Twin asphalt driveway aprons close the 10.15 m sand gap between Saltlands Highway and the Roadside Motel car park.",
  },
];

async function stageHouseRoadAccess(input) {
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

  let S = window.__houseRoadAccessState;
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
    S = window.__houseRoadAccessState = {};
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
  const hidePlayerPresentation = () => {
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); else if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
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

  const nearestStreet = (P, x, z, kinds) => {
    let best = null, bd = 1e9;
    for (const s of (P && P.streets) || []) {
      if (!s.pts || s.pts.length < 2) continue;
      if (kinds && kinds.indexOf(s.k) < 0) continue;
      const n = s.closed ? s.pts.length : s.pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length];
        const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const qx = a.x + dx * t, qz = a.z + dz * t;
        const d = Math.hypot(x - qx, z - qz);
        if (d < bd) {
          bd = d;
          const L = Math.hypot(dx, dz) || 1;
          best = { s, qx, qz, ux: dx / L, uz: dz / L, d };
        }
      }
    }
    return best;
  };

  const resolvePose = (subjId) => {
    if (subjId === "metro-exurb-farmstead") {
      const m = metroById("kingsport") || cities[0];
      const P = m && m.plan;
      if (P && P.bldgs) {
        for (const b of P.bldgs) {
          if (!b || b.type !== "house" || !b.farm) continue;
          const st = nearestStreet(P, b.x, b.z, ["rural", "art"]);
          if (!st) continue;
          const cx = st.qx + st.ux * 22, cz = st.qz + st.uz * 22;
          const y = gy(cx, cz);
          return { x: cx, y: y + 14, z: cz, ax: b.x + 8, ay: gy(b.x, b.z) + 2.5, az: b.z, fov: 62, air: true };
        }
      }
      return { x: -4450, y: 15, z: 982, ax: -4471, ay: 2.5, az: 1005, fov: 62, air: true };
    }

    if (subjId === "metro-exurb-house") {
      const m = metroById("kingsport") || cities[0];
      const P = m && m.plan;
      if (P && P.bldgs) {
        const pads = P.pads || [];
        const onPad = (x, z) => pads.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
        for (const b of P.bldgs) {
          if (!b || b.type !== "house" || b.farm || onPad(b.x, b.z)) continue;
          const st = nearestStreet(P, b.x, b.z, ["rural", "art"]);
          if (!st || st.d > 42) continue;
          const cx = st.qx + st.ux * 18, cz = st.qz + st.uz * 18;
          const y = gy(cx, cz);
          return { x: cx, y: y + 8, z: cz, ax: (b.x + st.qx) * 0.5, ay: gy(b.x, b.z) + 1.5, az: (b.z + st.qz) * 0.5, fov: 60, air: false };
        }
      }
      return { x: -4100, y: 8, z: 980, ax: -4120, ay: 1.5, az: 1000, fov: 60, air: false };
    }

    if (subjId === "countryside-road-fence") {
      const mc = CBZ.metroCountryside;
      const CP = mc && mc.plan;
      if (CP && CP.bldgs) {
        let best = null, bd = 1e9;
        for (const b of CP.bldgs) {
          if (!b || b.type !== "house" || b.farm || !b.drive) continue;
          const d = Math.hypot(b.drive.x - b.x, b.drive.z - b.z);
          if (d < bd) { bd = d; best = b; }
        }
        if (best) {
          const fnx = Math.sin(best.rot || 0), fnz = Math.cos(best.rot || 0);
          const ax = -fnz, az = fnx;
          const cx = best.drive.x + ax * 18 + fnx * 5, cz = best.drive.z + az * 18 + fnz * 5;
          const y = gy(cx, cz);
          return { x: cx, y: y + 4.5, z: cz, ax: best.drive.x - fnx * 4, ay: gy(best.x, best.z) + 1.2, az: best.drive.z - fnz * 4, fov: 60, air: false };
        }
      }
      return { x: 678, y: 5, z: -2328, ax: 660, ay: 1.5, az: -2320, fov: 60, air: false };
    }

    if (subjId === "countryside-farmstead") {
      const mc = CBZ.metroCountryside;
      const CP = mc && mc.plan;
      if (CP && CP.bldgs) {
        for (const b of CP.bldgs) {
          if (!b || b.type !== "house" || !b.farm) continue;
          const fnx = Math.sin(bestRot(b)), fnz = Math.cos(bestRot(b));
          const ax = -fnz, az = fnx;
          const edgeX = b.x + fnx * 20, edgeZ = b.z + fnz * 20;
          const cx = edgeX + ax * 20 + fnx * 4, cz = edgeZ + az * 20 + fnz * 4;
          const y = gy(cx, cz);
          return { x: cx, y: y + 6.5, z: cz, ax: b.x + fnx * 12, ay: gy(b.x, b.z) + 1.5, az: b.z + fnz * 12, fov: 60, air: false };
        }
      }
      return { x: 0, y: 7, z: 0, ax: 15, ay: 1.5, az: 0, fov: 60, air: false };
    }

    if (subjId === "metro-collector-sidewalk") {
      const m = metroById("karvel") || metroById("citynorth") || cities[0];
      const P = m && m.plan;
      if (P && P.streets && P.bldgs) {
        for (const s of P.streets) {
          if (s.k !== "col" || !s.pts || s.pts.length < 3) continue;
          const p = s.pts[Math.floor(s.pts.length * 0.4)], q = s.pts[Math.floor(s.pts.length * 0.4) + 1];
          const dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1;
          const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
          let nearH = null;
          for (const b of P.bldgs) {
            if (!b || b.type !== "house") continue;
            if (Math.hypot(b.x - p.x, b.z - p.z) < 28) { nearH = b; break; }
          }
          if (!nearH) continue;
          const side = ((nearH.x - p.x) * nx + (nearH.z - p.z) * nz) >= 0 ? 1 : -1;
          const fnx = Math.sin(nearH.rot || 0), fnz = Math.cos(nearH.rot || 0);
          const kerbX = nearH.x + fnx * (nearH.d / 2 + 6.5), kerbZ = nearH.z + fnz * (nearH.d / 2 + 6.5);
          const cx = p.x - ux * 22 + nx * side * ((s.w || 14) / 2 - 2.0);
          const cz = p.z - uz * 22 + nz * side * ((s.w || 14) / 2 - 2.0);
          const y = gy(cx, cz);
          return { x: cx, y: y + 5.2, z: cz, ax: kerbX, ay: gy(kerbX, kerbZ) + 0.6, az: kerbZ, fov: 62, air: false };
        }
      }
      return { x: 4700, y: 5, z: -1350, ax: 4720, ay: 1.0, az: -1350, fov: 62, air: false };
    }

    if (subjId === "kerbed-town-driveways") {
      const home = lots.find((l) => l && l.town === "Dry Gulch" && l.kind === "home" && !l.fringe && l.parcel && l.building && l.building.door)
        || lots.find((l) => l && l.town && l.kind === "home" && !l.fringe && l.parcel && l.building && l.building.door);
      if (home) {
        const d = home.building.door;
        // towngen.js doorPt carries outward normal toward street (lt.door.nx, lt.door.nz)
        const ox = d.nx, oz = d.nz, tx = -oz, tz = ox;
        const kerbX = home.cx + ox * ((oz ? home.parcel.d : home.parcel.w) * 0.5 + 1.2);
        const kerbZ = home.cz + oz * ((oz ? home.parcel.d : home.parcel.w) * 0.5 + 1.2);
        const cx = kerbX + ox * 14 + tx * 9, cz = kerbZ + oz * 14 + tz * 9;
        const y = gy(cx, cz);
        return { x: cx, y: y + 3.8, z: cz, ax: kerbX - ox * 3, ay: gy(kerbX, kerbZ) + 0.4, az: kerbZ - oz * 3, fov: 58, air: false };
      }
      return { x: 5605, y: 4, z: 2537, ax: 5605, ay: 1, az: 2560, fov: 60, air: false };
    }

    if (subjId === "town-link-collision") {
      let off = { dx: 60, dz: 2920 };
      try { if (typeof CBZ.worldOff === "function") off = CBZ.worldOff("capeharbor") || off; } catch (_) {}
      const cx = 430 + (off.dx || 0), cz = 175 + (off.dz || 0);
      // Link enters north side of Cape Harbor along x = cx around cz - 140
      const camX = cx + 22, camZ = cz - 235;
      const y = gy(camX, camZ);
      return { x: camX, y: y + 18, z: camZ, ax: cx, ay: gy(cx, cz) + 4, az: cz - 115, fov: 60, air: true };
    }

    if (subjId === "village-footpaths") {
      let rx = null, rz = null;
      for (const cd of CBZ.COUNTRIES || []) {
        const s = (cd.settlements || []).find((q) => q && (q.id === "mbeya_east" || /Ruvu/i.test(q.name || "")));
        if (s && isFinite(s.cx) && isFinite(s.cz)) { rx = s.cx; rz = s.cz; break; }
      }
      if (rx == null) {
        const rv = regions.find((r) => r && /Ruvu/i.test(r.name || ""));
        rx = rv && isFinite(rv.minX) ? (rv.minX + rv.maxX) * 0.5 : -4360;
        rz = rv && isFinite(rv.minZ) ? (rv.minZ + rv.maxZ) * 0.5 : -1560;
      }
      const y = gy(rx, rz);
      return { x: rx + 26, y: y + 58, z: rz + 46, ax: rx, ay: y + 1, az: rz, fov: 62, air: true };
    }

    if (subjId === "snow-lodge-road") {
      const lodge = lots.find((l) => l && l.kind === "lodge" && l.district === "snow");
      const lx = lodge ? lodge.cx : 360, lz = lodge ? lodge.cz : -3650;
      const camX = lx + 65, camZ = lz + 42;
      const y = gy(camX, camZ);
      return { x: camX, y: y + 22, z: camZ, ax: lx + 25, ay: gy(lx, lz) + 2, az: lz + 8, fov: 64, air: true };
    }

    if (subjId === "desert-motel-apron") {
      const dm = lots.find((l) => l && l.kind === "motel" && l.district === "desert");
      const mx = dm ? dm.cx : 5783, mz = dm ? dm.cz : 2563;
      const camX = mx - 28, camZ = mz - 36;
      const y = gy(camX, camZ);
      return { x: camX, y: y + 9.5, z: camZ, ax: mx + 2, ay: gy(mx, mz) + 1.5, az: mz - 6, fov: 62, air: false };
    }

    return null;
  };

  function bestRot(b) { return +b.rot || 0; }

  const subj = input.subject;
  const camPose = (input.referenceStage && input.referenceStage.camera) || resolvePose(subj.id);
  if (!camPose) return { ok: false, err: "no pose for " + subj.id };

  const P = CBZ.player;
  const camera = CBZ.camera;
  const park = () => {
    if (!P || !P.pos) return;
    P.driving = false;
    P.dead = false;
    P.hp = 100;
    if (camPose.air) {
      P.pos.set(camPose.x, camPose.y, camPose.z);
      P.grounded = false;
      if (P.vel && P.vel.set) P.vel.set(0, -6, 0);
      if (typeof P.vy === "number") P.vy = -6;
    } else {
      P.pos.set(camPose.x, camPose.y - 1.6, camPose.z);
      P.grounded = true;
      if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
      if (typeof P.vy === "number") P.vy = 0;
    }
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
  const tick = (frames) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0;
      CBZ.slowmo = 0;
      park();
      aim();
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
    park();
  };
  const sig = () => {
    let a = null;
    try { a = CBZ.metroAudit ? CBZ.metroAudit() : null; } catch (_) {}
    if (!a) return "none";
    return [a.tileBuilds, a.tileDrops, a.farBuilds, a.kitBuilds || 0, a.farMap ? 1 : 0].join("/");
  };

  const t0 = Date.now();
  let last = "", still = 0, rounds = 0;
  while (rounds < 24 && Date.now() - t0 < 30000) {
    tick(18);
    await wait(300);
    rounds++;
    const s = sig();
    if (s === last) still++; else { still = 0; last = s; }
    if (rounds >= 5 && still >= 3) break;
  }
  tick(18);
  hidePlayerPresentation();
  hideHud();
  aim();
  try { CBZ.renderer.render(CBZ.scene, camera); } catch (_) {}

  const metrics = {};
  try {
    if (subj.id === "metro-exurb-farmstead" || subj.id === "metro-exurb-house") {
      let refused = 0;
      const m = metroById("kingsport");
      const MH = CBZ.metroHomes;
      if (m && m.plan && MH && MH.lotLocal) {
        for (let i = 0; i < m.plan.bldgs.length; i++) {
          const b = m.plan.bldgs[i];
          if (b && b.type === "house" && !MH.lotLocal(m, i)) refused++;
        }
      }
      metrics.kingsportRefusedHouses = refused;
    }
    if (subj.id === "kerbed-town-driveways") {
      const sk = CBZ.streetKit;
      let totalDrops = 0;
      if (sk && Array.isArray(sk.surfaces)) {
        for (const sf of sk.surfaces) if (sf && sf.stats) totalDrops += sf.stats.driveways || 0;
      }
      metrics.townDroppedKerbs = totalDrops;
    }
  } catch (_) {}

  return { ok: true, camera: camPose, metrics };
}

export default {
  id: "house-road-access",
  title: "Gang City House Road Access & Driveways",
  description: "Fixes disconnected biome houses/cabins/lodges, backward/roadless metro exurbs & farmsteads, countryside fences/driveways, collector-street sidewalks, kerbed town dropped kerbs, mini-city link collisions, village footpaths, and desert motel aprons.",
  beforeLabel: "Before (origin/main)",
  afterLabel: "After (fix/house-road-access)",
  pairNote: "Seed 90210, noon sky, top quality tier, frozen rAF driven deterministically via CBZ.stepSim + real-time streamer settle; AFTER reuses BEFORE's camera pose.",
  method: "Boots Gang Life, resolves each house/village/biome road-access test site, settles metro & city streamers, renders one frame, and records runtime road-access metrics.",
  defaultFocus: "Connects every house, farmstead, town lot, village hut, cabin, lodge, and roadside motel cleanly to real drivable streets and driveways.",
  viewport: { width: 1280, height: 720 },
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  readyExpression: "document.getElementById('playBtn') && document.querySelector('.mode-btn[data-mode=\"city\"]')",
  metricsNote: "Evaluated identically on BEFORE and AFTER during the photographed stage.",
  metrics: {
    kingsportRefusedHouses: { label: "Kingsport refused / roadless houses", better: "lower" },
    townDroppedKerbs: { label: "StreetKit town driveway kerb drops", better: "higher" },
  },
  subjects,
  stage: stageHouseRoadAccess,
};

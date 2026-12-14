/* FLOATING WINDOWSILLS / ROOF PIECES, RUBBLE PHYSICS, PREMATURE CRUSH & PLANE CRASH WRECK/PILOT
   Before/after visual & quantitative verification preset for Gang City.
   Covers:
     1. Demolished Downtown Building — zero floating window frames, sills, mullions, or parallax interior room slabs
     2. Demolished Rubble Mound — ground-level rigid-body gravity settling (zero levitating blocks)
     3. Collapsed 4-Storey Brick Building — zero floating roof beams, zero floating window frames, grounded rubble
     4. Collapsed 5-Storey Brownstone — zero floating frames, COM overturning torque & drop-and-tip settling
     5. Collapsing Building Crush Timing — standing right beside a falling building BEFORE debris lands (no early ghost crush)
     6. Plane Crash Wreckage & Pilot Physics — no fake ground paper/stone spam, charred wreck preserved, pilot flung/ragdolled instead of instantly teleporting upright on the ground */

const subjects = [
  {
    id: "demolition-no-floating-sills",
    label: "Demolished Downtown Building — Zero Floating Windowsills & Rooms",
    focus: "Demolishes a real downtown dressed building and views the lot from street to sky. BEFORE: 1,166 floating instanced window frames, sills, mullions, and parallax room slabs hang in empty sky. AFTER: 0 floating window frames/sills/rooms and grounded rubble.",
    shot: "demolition-no-floating-sills",
    phase: 0.30,
  },
  {
    id: "demolition-rubble-physics",
    label: "Demolition Rubble Mound — Ground-Level Gravity Settling",
    focus: "Low street-level view across the demolished rubble pile. BEFORE: floating window frames/rooms overhead and blocks levitating over coarse heightfield cells. AFTER: clean sky and rigid-body settled blocks resting firmly on the ground and each other.",
    shot: "demolition-rubble-physics",
    phase: 0.30,
  },
  {
    id: "collapse-brick-aftermath",
    label: "Collapsed 4-Storey Brick Building — Zero Floating Roof or Windowsills",
    focus: "Full structural collapse of a 4-storey brick office building via CBZ.structure.forceCollapse(). BEFORE: 666 floating white window frames/sills, lone standing wall sliver, and high floating pieces. AFTER: 0 floating frames/sills and cleanly settled rubble.",
    shot: "collapse-brick-aftermath",
    phase: 0.30,
  },
  {
    id: "collapse-brownstone-settle",
    label: "Collapsed 5-Storey Brownstone — Multi-Point Slab & Rubble Physics",
    focus: "Full collapse of a 5-storey masonry brownstone after settling. BEFORE: 237 floating black window frames hanging 5 storeys up in mid-air. AFTER: 0 floating frames and multi-point COM-stabilized rubble.",
    shot: "collapse-brownstone-settle",
    phase: 0.30,
  },
  {
    id: "collapse-no-early-crush",
    label: "Building Collapse Crush Timing — Alive Until Debris Actually Hits",
    focus: "Player stands right beside a 4-storey building as it starts collapsing (1.4s in, slabs still mid-air above). BEFORE: structural.js killInside() instant-kills the player on swap BEFORE a single slab lands. AFTER: player stays alive until real falling chunks physically strike their 3D position.",
    shot: "collapse-no-early-crush",
    phase: 0.30,
  },
  {
    id: "plane-crash-wreck-and-pilot",
    label: "Plane Crash — Real Charred Wreckage & Pilot Crash Physics",
    focus: "Crashes a piloted F-35A jet at 65 m/s into a downtown street (with real damage enabled). BEFORE: spawns fake ground paper cards / grey stone chips, deletes/glitches the jet, and instantly teleports the pilot standing upright alive on the pavement. AFTER: charred grounded jet wreck with metallic sparks and pilot physically flung/ragdolled from the crash.",
    shot: "plane-crash-wreck-and-pilot",
    phase: 0.30,
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms, stepMs) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (fn()) return true; } catch (_) {}
      await wait(stepMs || 200);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const el of Array.from(document.body.children)) {
      if (el === canvas || (canvas && el.contains && el.contains(canvas))) continue;
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      el.style.setProperty("display", "none", "important");
    }
  };
  const keepSafe = (allowDeath) => {
    const g = CBZ.game, P = CBZ.player;
    if (!allowDeath && P) { P.dead = false; P.hp = 100; P.surrender = false; P.crouch = false; }
    if (g) {
      g.busted = false;
      if (!allowDeath) g.invuln = 999;
      g.wanted = 0; g.heat = 0;
      if (!allowDeath && g.state !== "playing") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
    }
  };
  const tick = (n, dt, phase, allowDeath) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepSafe(allowDeath);
      try { CBZ.stepSim(step); } catch (_) {}
      keepSafe(allowDeath);
    }
  };
  const advance = (sec, phase, allowDeath) => {
    const steps = Math.max(1, Math.round(sec / (1 / 15)));
    tick(steps, sec / steps, phase, allowDeath);
  };

  let S = window.__rubbleFloatRig;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")), 300000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
    }
    if (CBZ.game.mode !== "city" && CBZ.setMode) CBZ.setMode("city");
    if (CBZ.game.state !== "playing" && CBZ.startRun) CBZ.startRun();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.city.arena.lots && CBZ.city.arena.lots.length > 0) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.city.arena.lots && CBZ.city.arena.lots.length > 0;
    }, 240000, 300);
    if (!playing) return { ok: false, error: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    await wait(1200);
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);
    tick(20, 1 / 30, 0.30, false);

    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return { ok: false, error: "arena missing" };
    const cx = A.center ? A.center.x : 0, cz = A.center ? A.center.z : -700;
    const gy = (x, z) => {
      try {
        if (A.groundDecalY) { const v = +A.groundDecalY(x, z); if (isFinite(v)) return v; }
        if (CBZ.floorAt) { const v = +CBZ.floorAt(x, z, 2.5); if (isFinite(v)) return v; }
      } catch (_) {}
      return 0;
    };

    const lots = (A.lots || []).filter((l) => {
      const b = l && l.building;
      return b && b.group && !b.park && !b.fuelStation && !l.demolished &&
        b.w >= 10 && b.d >= 10 && b.w <= 30 && b.d <= 30 &&
        (b.storeys || 0) >= 3 && (b.storeys || 0) <= 5;
    }).sort((a, b) =>
      (a.building.storeys - b.building.storeys) ||
      (Math.hypot(a.building.ox - cx, a.building.oz - cz) - Math.hypot(b.building.ox - cx, b.building.oz - cz))
    );

    // Find an open downtown intersection for the plane ground-crash test
    let bestV = null, bestD = 1e9;
    for (const r of (A.roads || [])) {
      if (!r || !r.vertical) continue;
      const d = Math.hypot(r.x - cx, r.z - cz);
      if (d < bestD) { bestD = d; bestV = r; }
    }
    let bestH = null, bestHD = 1e9;
    const vx = bestV ? bestV.x : cx, vz = bestV ? bestV.z : cz;
    for (const r of (A.roads || [])) {
      if (!r || r.vertical) continue;
      const d = Math.abs(r.z - vz);
      if (d < bestHD) { bestHD = d; bestH = r; }
    }

    S = window.__rubbleFloatRig = { A, gy, lots, demoLot: null, openX: vx, openZ: bestH ? bestH.z : vz };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const P = CBZ.player, cam = CBZ.camera;
  const setCam = (ex, ey, ez, lx, ly, lz, fov) => {
    if (CBZ.cineCam) { try { CBZ.cineCam.active = false; } catch (_) {} }
    cam.fov = fov || 56;
    cam.aspect = (input.width || 1280) / (input.height || 720);
    cam.position.set(ex, ey, ez);
    cam.lookAt(lx, ly, lz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };
  const revivePlayerAt = (x, y, z, yaw) => {
    if (CBZ.game) {
      CBZ.game.invuln = 0; CBZ.game.busted = false;
      if (CBZ.game.state !== "playing") { try { if (CBZ.setState) CBZ.setState("playing"); else CBZ.game.state = "playing"; } catch (_) {} }
    }
    if (CBZ.cityRagdollClear && CBZ.city && CBZ.city.playerActor) { try { CBZ.cityRagdollClear(CBZ.city.playerActor); } catch (_) {} }
    P.dead = false; P.hp = P.maxHp || 200; P._armor = 0; P._death = null; P._aircraft = null; P.driving = false;
    if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.vx = P._phys.vy = P._phys.vz = 0; }
    P.pos.set(x, y, z); P.vy = 0; P.grounded = true; P.yaw = yaw || 0;
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (_) {} }
    if (CBZ.setFPS) { try { CBZ.setFPS(false); } catch (_) {} }
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.visible = true;
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.rotation.set(0, yaw || 0, 0);
    }
  };

  const countFloatingWorldPoolInsts = (b, yMin) => {
    const baseHw = b.w * 0.5 + 0.38, baseHd = b.d * 0.5 + 0.38;
    const hw = baseHw + 1.55, hd = baseHd + 1.55;
    const h = b.h || ((b.storeys || 4) * (b.FH || 3.2)) || 14;
    const yLo = (yMin != null ? yMin : 1.5), yHi = (b.gy || 0) + h + 16;
    const neighbors = [];
    for (const l of (S.A.lots || [])) {
      const ob = l && l.building;
      if (!ob || ob === b || l.demolished || ob._tornDown) continue;
      if (Math.abs(ob.ox - b.ox) > hw + 28 || Math.abs(ob.oz - b.oz) > hd + 28) continue;
      neighbors.push({ ox: ob.ox, oz: ob.oz, hw: (ob.w || 10) * 0.5 + 0.35, hd: (ob.d || 10) * 0.5 + 0.35 });
    }
    let count = 0;
    const root = S.A.root;
    for (const ch of (root.children || [])) {
      if (!ch || !ch.isInstancedMesh || !ch.visible || !ch.instanceMatrix) continue;
      const u = ch.userData || {};
      if (!u.glassPool && !u.masonryPool && !u.worldSpacePool && u.litCapacity == null) continue;
      const arr = ch.instanceMatrix.array;
      const n = Math.min(ch.instanceMatrix.count || 0, ch.count || 0);
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        if (arr[o] === 0 && arr[o + 5] === 0 && arr[o + 10] === 0) continue;
        const px = arr[o + 12], py = arr[o + 13], pz = arr[o + 14];
        if (py < yLo || py > yHi) continue;
        const dx = Math.abs(px - b.ox), dz = Math.abs(pz - b.oz);
        if (dx > hw || dz > hd) continue;
        if ((dx > baseHw || dz > baseHd) && neighbors.some((nb) => Math.abs(px - nb.ox) <= nb.hw && Math.abs(pz - nb.oz) <= nb.hd)) continue;
        count++;
      }
    }
    return count;
  };

  const auditFloatingRubble = (ox, oz, w, d, baseY) => {
    let highMeshes = 0, maxPeakY = 0;
    const box = new THREE.Box3();
    const meshes = [];
    CBZ.scene.traverse((o) => {
      if (!o || !o.isMesh || !o.visible || !o.geometry) return;
      let isRub = false, cur = o;
      while (cur) {
        const ud = cur.userData;
        if (ud && (ud.debrisRubble || ud.debrisPiece || ud.debrisMerged || ud.cbzCollapseShell || ud.debrisOwner != null)) { isRub = true; break; }
        if (cur.name === "collapseBody" || cur.name === "debrisBucket") { isRub = true; break; }
        cur = cur.parent;
      }
      if (!isRub) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat && mat.transparent && mat.opacity < 0.75) return;
      o.updateMatrixWorld(true);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      if (box.max.x < ox - w * 0.9 || box.min.x > ox + w * 0.9 ||
          box.max.z < oz - d * 0.9 || box.min.z > oz + d * 0.9) return;
      const minRel = box.min.y - baseY, maxRel = box.max.y - baseY;
      if (maxRel > maxPeakY) maxPeakY = maxRel;
      if (minRel > 0.85) highMeshes++;
      meshes.push(o);
    });
    const rc = new THREE.Raycaster();
    const ro = new THREE.Vector3(), rd = new THREE.Vector3(0, -1, 0);
    let overhangSpots = 0, maxOverhangM = 0, highCols = 0;
    for (let ix = 0; ix < 9; ix++) {
      for (let iz = 0; iz < 9; iz++) {
        const x = ox + ((ix / 8) - 0.5) * (w * 0.95);
        const z = oz + ((iz / 8) - 0.5) * (d * 0.95);
        ro.set(x, baseY + 35, z); rc.set(ro, rd);
        const hits = meshes.length ? rc.intersectObjects(meshes, false) : [];
        if (!hits.length) continue;
        const airUnder = hits[hits.length - 1].point.y - baseY;
        if (airUnder > 0.45) { overhangSpots++; if (airUnder > maxOverhangM) maxOverhangM = airUnder; }
        if (hits[0].point.y - baseY > 3.2) highCols++;
      }
    }
    return {
      highFloatingMeshes: highMeshes,
      highRemnantColumns: highCols,
      floatingOverhangSpots: overhangSpots,
      maxAirUnderRubbleM: +maxOverhangM.toFixed(2),
      peakRubbleHeightM: +maxPeakY.toFixed(2),
    };
  };

  const makePadBuilding = (x0, z0, w, d, storeys, style) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(140, 0.2, 140), new THREE.MeshLambertMaterial({ color: 0x454950 }));
    pad.position.set(x0, -0.1, z0); S.A.root.add(pad);
    if (CBZ.platforms) CBZ.platforms.push({ minX: x0 - 70, maxX: x0 + 70, minZ: z0 - 70, maxZ: z0 + 70, y: 0 });
    const building = CBZ.cityMakeBuilding(S.A.root, x0, z0, w, d, storeys, 0xc2ad95, 1, { facade: "office", dress: { style } });
    const lot = { cx: x0, cz: z0, w: w + 4, d: d + 4, building, kind: "office" };
    if (CBZ.structure && CBZ.structure.extraLots) CBZ.structure.extraLots.push(lot);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return lot;
  };

  const runCollapsePad = async (x0, z0, w, d, storeys, style) => {
    const lot = makePadBuilding(x0, z0, w, d, storeys, style);
    const b = lot.building;
    revivePlayerAt(x0 + w + 20, 0, z0 + d + 20, 0);
    if (CBZ.structure && CBZ.structure.forceCollapse) CBZ.structure.forceCollapse(lot, { byPlayer: true });
    const liveJob = () => {
      if (!CBZ.collapse || !CBZ.collapse.debug) return null;
      const dbg = CBZ.collapse.debug();
      if (!dbg || !dbg.jobs || !dbg.jobs.length) return null;
      let best = dbg.jobs[0], bd = 1e9;
      for (const j of dbg.jobs) { const dd = Math.hypot(j.x - x0, j.z - z0); if (dd < bd) { bd = dd; best = j; } }
      return best;
    };
    const tStart = Date.now();
    for (let t = 0; t < 13.5; t += 0.3) {
      advance(0.3, phase, false);
      await wait(4);
      const j = liveJob();
      if (!j && t > 1.5) break;
      if (Date.now() - tStart > 35000) break;
    }
    advance(2.4, phase, false);
    return b;
  };

  const shotId = sub.shot || sub.id;
  const phase = sub.phase != null ? sub.phase : 0.30;
  const metrics = {};

  if (shotId === "demolition-no-floating-sills" || shotId === "demolition-rubble-physics") {
    if (!S.demoLot) {
      const lot = S.lots[1] || S.lots[0];
      if (!lot) return { ok: false, error: "no downtown lot" };
      const b = lot.building;
      revivePlayerAt(b.ox + b.w * 0.5 + 22, S.gy(b.ox, b.oz), b.oz + b.d * 0.5 + 22, 0);
      if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) CBZ.cityDemolition.destroy(lot, { quiet: true });
      advance(1.5, phase, false);
      S.demoLot = lot;
    }
    const b = S.demoLot.building;
    const baseY = S.gy(b.ox, b.oz);
    const floatingTrim = countFloatingWorldPoolInsts(b, baseY + 1.2);
    const audit = auditFloatingRubble(b.ox, b.oz, b.w, b.d, baseY);
    if (shotId === "demolition-no-floating-sills") {
      setCam(b.ox + b.w * 0.72, baseY + 4.2, b.oz + b.d * 0.78, b.ox, baseY + 4.8, b.oz, 58);
      Object.assign(metrics, { floatingWindowFrames: floatingTrim, floatingOverhangSpots: audit.floatingOverhangSpots, maxAirUnderRubbleM: audit.maxAirUnderRubbleM });
    } else {
      setCam(b.ox + b.w * 0.58, baseY + 1.65, b.oz + b.d * 0.62, b.ox - 1.0, baseY + 0.75, b.oz - 1.0, 52);
      Object.assign(metrics, { floatingWindowFrames: floatingTrim, floatingOverhangSpots: audit.floatingOverhangSpots, maxAirUnderRubbleM: audit.maxAirUnderRubbleM, peakRubbleHeightM: audit.peakRubbleHeightM });
    }
  } else if (shotId === "collapse-brick-aftermath") {
    const b = await runCollapsePad(6000, 6000, 16, 14, 4, "brick");
    const audit = auditFloatingRubble(b.ox, b.oz, b.w, b.d, 0);
    const floatingTrim = countFloatingWorldPoolInsts(b, 1.5);
    setCam(b.ox + 18, 8.5, b.oz + 20, b.ox, 2.2, b.oz, 56);
    Object.assign(metrics, {
      floatingWindowFrames: floatingTrim,
      highFloatingMeshes: audit.highFloatingMeshes,
      highRemnantColumns: audit.highRemnantColumns,
      floatingOverhangSpots: audit.floatingOverhangSpots,
      maxAirUnderRubbleM: audit.maxAirUnderRubbleM,
      peakRubbleHeightM: audit.peakRubbleHeightM,
    });
  } else if (shotId === "collapse-brownstone-settle") {
    const b = await runCollapsePad(6350, 6000, 14, 12, 5, "brownstone");
    const audit = auditFloatingRubble(b.ox, b.oz, b.w, b.d, 0);
    const floatingTrim = countFloatingWorldPoolInsts(b, 1.5);
    setCam(b.ox + 15.5, 6.2, b.oz + 17.5, b.ox, 1.8, b.oz, 54);
    Object.assign(metrics, {
      floatingWindowFrames: floatingTrim,
      highFloatingMeshes: audit.highFloatingMeshes,
      highRemnantColumns: audit.highRemnantColumns,
      floatingOverhangSpots: audit.floatingOverhangSpots,
      maxAirUnderRubbleM: audit.maxAirUnderRubbleM,
      peakRubbleHeightM: audit.peakRubbleHeightM,
    });
  } else if (shotId === "collapse-no-early-crush") {
    // Player stands 0.75 m outside the wall of a 24 m wide building — safely clear of
    // the building wall collider, yet strictly inside BEFORE's 0.55*w (13.2 m) killInside
    // instant-death box! Trigger forceCollapse with REAL damage enabled (allowDeath = true)
    // and step 1.45s (just after onSwap, while upper floors are still mid-air above!).
    const lot = makePadBuilding(6700, 6000, 24, 16, 4, "brick");
    const b = lot.building;
    const px = b.ox + b.w * 0.5 + 0.75, pz = b.oz;
    revivePlayerAt(px, 0, pz, -Math.PI * 0.5);
    if (CBZ.structure && CBZ.structure.forceCollapse) CBZ.structure.forceCollapse(lot, { byPlayer: true });
    // Advance 1.32s so preShudder (1.15s) just finished and swap fired — upper floors are still intact overhead and nothing has landed on the player!
    advance(1.32, phase, true);
    const diedEarly = P.dead ? 1 : 0;
    const hpRemaining = Math.max(0, Math.round(P.hp || 0));
    setCam(px + 7.2, 3.0, pz + 8.5, px - 1.4, 2.0, pz, 56);
    Object.assign(metrics, {
      aliveBeforeDebrisLands: diedEarly ? 0 : 1,
      crushedEarly: diedEarly,
      playerHpBeforeImpact: hpRemaining,
    });
  } else if (shotId === "plane-crash-wreck-and-pilot") {
    if (CBZ.cityBlastFxReset) { try { CBZ.cityBlastFxReset(); } catch (_) {} }
    const x = S.openX, z = S.openZ, gy = S.gy(x, z);
    if (CBZ.milModels && CBZ.milModels.load) { try { await CBZ.milModels.load(["jet"]); } catch (_) {} }
    revivePlayerAt(x - 10, gy, z - 10, 0);
    // Board a real player jet and crash it into the street at 65 m/s with real player damage enabled!
    const craft = CBZ.airParkFlyable ? CBZ.airParkFlyable({ kind: "jet", x, y: gy + 5.5, z: z - 6, heading: 0, armed: false }) : null;
    if (craft) {
      if (CBZ.airBoard) CBZ.airBoard(craft);
      craft.pos.set(x, gy + 3.2, z);
      craft.heading = 0; craft.pitch = -0.35; craft.roll = 0.15;
      craft.vx = 0; craft.vy = -18; craft.vz = 62;
      craft.speed = craft.airspeed = 65;
      craft.onGround = false; craft.destroyed = false;
      if (craft.group) { craft.group.position.copy(craft.pos); craft.group.visible = true; }
      P._aircraft = craft; P.driving = true;
      P.pos.copy(craft.pos);
    }
    if (CBZ.game) CBZ.game.invuln = 0;
    if (CBZ.cityCrashPlayerAircraft) {
      CBZ.cityCrashPlayerAircraft({ x, y: gy + 0.5, z, nx: 0, nz: -1 });
    }
    // Step 1.35s so the initial blast flash clears into smoke, revealing the charred grounded wreck and flung/ragdolled pilot!
    advance(1.35, phase, true);
    // Audit fake paper cards on an open-ground crash, charred wreck meshes, & pilot standing upright teleport bug
    let paperCards = 0, charredWreckMeshes = 0;
    const _wp = new THREE.Vector3();
    CBZ.scene.traverse((o) => {
      if (!o || !o.isMesh || !o.visible || !o.geometry) return;
      if (o.geometry.type === "PlaneGeometry" && o.material && o.material.userData && o.material.userData.debrisKind === "foliage") {
        o.getWorldPosition(_wp);
        if (Math.hypot(_wp.x - x, _wp.z - z) < 40) paperCards++;
      }
      let isCharred = false, cur = o;
      while (cur) {
        if (cur.userData && cur.userData.charred) { isCharred = true; break; }
        cur = cur.parent;
      }
      if (isCharred) {
        o.getWorldPosition(_wp);
        if (Math.hypot(_wp.x - x, _wp.z - z) < 60) charredWreckMeshes++;
      }
    });
    const pilotStandingTeleport = (!P.dead && P.grounded && !(P._phys && (P._phys.air || P._phys.down > 0))) ? 1 : 0;
    const pilotPhysReacted = (P.dead || (P._phys && (P._phys.air || P._phys.down > 0))) ? 1 : 0;
    // Camera down the open north-south street centerline (unobstructed view of the intersection, wreck & flung pilot)
    setCam(x + 2.2, gy + 5.2, z - 20.5, x + 0.6, gy + 1.3, z + 3.5, 56);
    Object.assign(metrics, {
      pilotPhysicallyReacted: pilotPhysReacted,
      pilotTeleportedStanding: pilotStandingTeleport,
      fakeGroundPaperCards: paperCards,
      charredWreckMeshes: charredWreckMeshes,
    });
  }

  if (CBZ.playerChar && CBZ.playerChar.group && P && !P.dead && !P._aircraft) {
    CBZ.playerChar.group.visible = true;
    CBZ.playerChar.group.position.copy(P.pos);
  }
  hideHud();
  try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  return { ok: true, metrics };
}

export default {
  id: "rubble-floating-physics",
  title: "Gang City — Zero Floating Windowsills/Roofs, Rubble Physics, Crush Timing & Plane Crash Physics",
  description: "Before/after verification of (1) removing all floating window frames/sills/parallax rooms & roof scraps, (2) gravity-settled rubble physics, (3) fixing premature building-collapse crush kills, and (4) eliminating fake plane-crash debris & instant-standing pilot teleport.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (rubble, crush & plane crash fixes)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 360000,
  pairNote: "Identical seed (90210), identical daylight phase (0.30), identical camera framing and sim timing.",
  method: "Demolishes a downtown building and collapses brick/brownstone buildings to measure floating window frames/rooms and rubble overhang; checks player survival beside a collapsing building before debris physically lands; crashes a piloted F-35A jet at 65 m/s to audit pilot physics, fake paper cards, and charred wreckage.",
  subjects,
  stage: stageAll,
};

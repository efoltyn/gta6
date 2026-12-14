/* FALLEN BUILDING RUBBLE COLLIDERS + AIRCRAFT NEAR-BUILDING COLLISIONS
   Before/after visual & quantitative verification preset for Gang City.
   Covers:
     1. Collapsed Building Rubble — walking/climbing over fallen building debris (no floating on invisible air)
     2. Demolition Rubble Mound — walking/climbing over snapped demolition rubble (no fake central invisible box)
     3. Helicopter Near Building — flying a helicopter down a downtown avenue past buildings & sidewalk props
     4. Jet Plane Near Building — flying a jet along a downtown building facade past sidewalk props
     5. Jet Banked Past Rotated Building — flying past a 45-deg rotated building corner (OBB vs bloated AABB) */

const subjects = [
  {
    id: "rubble-collapse-walk",
    label: "Fallen Building Rubble — Player Climbing Over Debris",
    focus: "After a real multi-storey building collapses via forceCollapse(), scans the fallen rubble footprint comparing walkGroundAt() vs downward raycast onto actual visible rubble meshes. BEFORE: coarse hollow/tilted AABBs float the player in empty air. AFTER: player stands solidly on real visible rubble or ground.",
    shot: "rubble-collapse-walk",
    phase: 0.30,
  },
  {
    id: "rubble-demolition-mound",
    label: "Demolition Rubble Pile — Player Walking Across Mound",
    focus: "After a building lot snaps to demolition rubble, places the player in an open gap between visible rubble blocks inside the footprint. BEFORE: player floats in mid-air on the fake central invisible box collider. AFTER: player stands directly on asphalt / visible rubble.",
    shot: "rubble-demolition-mound",
    phase: 0.30,
  },
  {
    id: "heli-fly-near-building",
    label: "Helicopter Flying Near Downtown Building (~10m AGL)",
    focus: "Flies a helicopter down a downtown street beside a building facade, clearing the wall cleanly while passing over real sidewalk streetlamps/trees/hydrants. BEFORE: hits invisible 18m sidewalk prop pillars and explodes in mid-air. AFTER: flies smoothly past intact.",
    shot: "heli-fly-near-building",
    phase: 0.30,
  },
  {
    id: "plane-fly-near-building",
    label: "Jet Plane Flying Near Downtown Building (~12m AGL)",
    focus: "Flies an F-35A jet along a downtown building facade over real sidewalk props. BEFORE: clips invisible 18m sidewalk prop pillars and explodes as if it hit the building. AFTER: clears the facade cleanly intact.",
    shot: "plane-fly-near-building",
    phase: 0.30,
  },
  {
    id: "plane-rotated-building-obb",
    label: "Jet Passing 45° Rotated Building Corner (OBB Accuracy)",
    focus: "Flies a banked jet ~5m clear of a 45°-rotated building facade (inside its axis-aligned world AABB corner). BEFORE: sweepWorld ignores collider yaw and detonates the jet in empty air. AFTER: exact OBB collision passes cleanly while direct wall strikes still crash.",
    shot: "plane-rotated-building-obb",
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
  const keepSafe = () => {
    const g = CBZ.game, P = CBZ.player;
    if (P) { P.dead = false; P.hp = 100; P.surrender = false; P.crouch = false; }
    if (g) {
      g.busted = false; g.invuln = 999; g.wanted = 0; g.heat = 0;
      if (g.state !== "playing") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
    }
  };
  const tick = (n, dt, phase) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepSafe();
      try { CBZ.stepSim(step); } catch (_) {}
      keepSafe();
    }
  };
  const advance = (sec, phase) => {
    const steps = Math.max(1, Math.round(sec / (1 / 15)));
    const dt = sec / steps;
    tick(steps, dt, phase);
  };

  let S = window.__rubbleAirRig;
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
    tick(24, 1 / 30, 0.30);

    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return { ok: false, error: "arena missing" };
    const cx = A.center ? A.center.x : 0, cz = A.center ? A.center.z : -700;
    const gy = (x, z) => {
      try {
        if (A.groundDecalY) { const v = +A.groundDecalY(x, z); if (isFinite(v)) return v; }
        if (CBZ.floorAt) { const v = +CBZ.floorAt(x, z); if (isFinite(v)) return v; }
      } catch (_) {}
      return 0;
    };

    // Pick 2 compact 3-4 storey downtown lots so real collapse settles fast on BOTH sides
    const lots = (A.lots || []).filter((l) => {
      const b = l && l.building;
      return b && b.group && !b.park && !b.fuelStation && !l.demolished &&
        b.w >= 10 && b.d >= 10 && b.w <= 30 && b.d <= 30 &&
        (b.storeys || 0) >= 3 && (b.storeys || 0) <= 5;
    }).sort((a, b) =>
      (a.building.storeys - b.building.storeys) ||
      (Math.hypot(a.building.ox - cx, a.building.oz - cz) - Math.hypot(b.building.ox - cx, b.building.oz - cz))
    );

    // Find a downtown building lot with real sidewalk prop colliders (y1 == null, small footprint:
    // streetlamps, trees, hydrants, bins, signs) running along its street side, and clear airspace above them!
    let aveSetup = null;
    const allCols = CBZ.colliders || [];
    for (const l of (A.lots || [])) {
      const b = l && l.building;
      if (!b || b.park || b.fuelStation || !b.group || !(b.h >= 14) || l.demolished) continue;
      if (Math.hypot(b.ox - cx, b.oz - cz) > 420) continue;
      for (const side of [1, -1]) {
        const wallX = b.ox + side * (b.w * 0.5);
        // Check that there is NO other tall building within 16m of wallX on `side`
        let corridorClear = true;
        for (const o of (A.lots || [])) {
          const ob = o && o.building;
          if (!ob || ob === b || ob.park || !(ob.h >= 6)) continue;
          if (Math.abs(ob.oz - b.oz) > (ob.d + b.d) * 0.5 + 26) continue;
          const distSide = side > 0 ? (ob.ox - ob.w * 0.5) - wallX : wallX - (ob.ox + ob.w * 0.5);
          if (distSide > -1 && distSide < 16.5) { corridorClear = false; break; }
        }
        if (!corridorClear) continue;
        // Count small sidewalk prop colliders (lamps, hydrants, trees, signs) along this street edge
        let bestProp = null, propCount = 0;
        for (let i = 0; i < allCols.length; i++) {
          const c = allCols[i];
          if (!c || c.y1 != null) continue;
          const cw = c.maxX - c.minX, cd = c.maxZ - c.minZ;
          if (!(cw > 0.05 && cw < 2.2 && cd > 0.05 && cd < 2.2)) continue;
          const px = (c.minX + c.maxX) * 0.5, pz = (c.minZ + c.maxZ) * 0.5;
          if (Math.abs(pz - b.oz) > b.d * 0.5 + 14) continue;
          const off = (px - wallX) * side;
          if (off >= 2.0 && off <= 9.5) {
            propCount++;
            if (!bestProp || Math.abs(off - 5.5) < Math.abs(((bestProp.minX + bestProp.maxX) * 0.5 - wallX) * side - 5.5)) {
              bestProp = c;
            }
          }
        }
        if (propCount > 0 && bestProp) {
          const px = (bestProp.minX + bestProp.maxX) * 0.5;
          const propOff = (px - wallX) * side;
          // Choose flight line over the sidewalk prop while keeping >= 6.8m from the building wall
          const flyOff = Math.max(6.8, Math.min(9.5, propOff + 0.8));
          aveSetup = { lot: l, side, wallX, propX: px, propZ: (bestProp.minZ + bestProp.maxZ) * 0.5, flyX: wallX + side * flyOff, propCount };
          break;
        }
      }
      if (aveSetup) break;
    }
    if (!aveSetup) {
      const fallbackLot = lots[2] || lots[0];
      const b = fallbackLot.building;
      aveSetup = { lot: fallbackLot, side: 1, wallX: b.ox + b.w * 0.5, propX: b.ox + b.w * 0.5 + 5.0, propZ: b.oz, flyX: b.ox + b.w * 0.5 + 7.2, propCount: 0 };
    }

    S = window.__rubbleAirRig = { A, gy, lots, aveSetup, tempMeshes: [] };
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
  const clearAircraftAndTemps = () => {
    if (S.activeCraft && CBZ.airUnpark) { try { CBZ.airUnpark(S.activeCraft); } catch (_) {} }
    S.activeCraft = null;
    if (P && P._aircraft && CBZ.cityExitAircraft) { try { CBZ.cityExitAircraft(); } catch (_) {} }
    if (P) { P._aircraft = null; P.driving = false; P._vehicle = null; }
    if (CBZ.cityBlastFxReset) { try { CBZ.cityBlastFxReset(); } catch (_) {} }
    for (const m of S.tempMeshes) {
      if (m && m.parent) m.parent.remove(m);
      if (m && m.col && CBZ.colliderRemoveMany) { try { CBZ.colliderRemoveMany([m.col]); } catch (_) {} }
    }
    S.tempMeshes.length = 0;
  };
  const spawnAndBoardCraft = async (kind, x, y, z, heading) => {
    if (kind === "jet" && CBZ.milModels && CBZ.milModels.load) {
      try { await CBZ.milModels.load(["jet"]); } catch (_) {}
    }
    if (!CBZ.airParkFlyable) return null;
    const c = CBZ.airParkFlyable({ kind, x, y, z, heading, armed: false });
    if (!c) return null;
    S.activeCraft = c;
    if (CBZ.airBoard) CBZ.airBoard(c);
    c.pos.set(x, y, z);
    c.heading = heading; c.pitch = 0; c.roll = 0;
    c.onGround = false; c.destroyed = false;
    if (c.group) { c.group.position.copy(c.pos); c.group.visible = true; }
    return c;
  };

  // Scan the rubble footprint: compare highest walkable collider top vs real downward raycast onto visible rubble meshes
  const scanRubbleAirGaps = (ox, oz, w, d) => {
    const meshes = [];
    const isRubbleObj = (o) => {
      let cur = o;
      while (cur) {
        const ud = cur.userData;
        if (ud && (ud.debrisRubble || ud.debrisPiece || ud.debrisMerged || ud.cbzCollapseShell || ud.debrisOwner != null)) return true;
        if (cur.name === "collapseBody" || cur.name === "debrisBucket") return true;
        cur = cur.parent;
      }
      return false;
    };
    CBZ.scene.traverse((o) => {
      if (!o || !o.isMesh || !o.visible || !o.geometry) return;
      if (!isRubbleObj(o)) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat && mat.transparent && mat.opacity < 0.75) return;
      o.updateMatrixWorld(true);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (bb.max.x < ox - w * 0.85 || bb.min.x > ox + w * 0.85 || bb.max.z < oz - d * 0.85 || bb.min.z > oz + d * 0.85) return;
      meshes.push(o);
    });
    const rc = new THREE.Raycaster();
    const ro = new THREE.Vector3(), rd = new THREE.Vector3(0, -1, 0);
    let total = 0, raised = 0, airFloat = 0, maxGap = 0, sumGap = 0;
    let worstPt = { x: ox, z: oz, walkY: S.gy(ox, oz), visY: S.gy(ox, oz), gap: 0 };
    let openGapPt = null;
    const nx = 9, nz = 9;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const fx = (ix / (nx - 1)) - 0.5;
        const fz = (iz / (nz - 1)) - 0.5;
        const x = ox + fx * (w * 0.86);
        const z = oz + fz * (d * 0.86);
        const baseY = S.gy(x, z);
        let walkY = baseY;
        const nearCols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 0.25, []) : [];
        for (let k = 0; k < nearCols.length; k++) {
          const c = nearCols[k];
          if (!c || c.noStep || c.y1 == null || c.y1 <= walkY || c.y1 > baseY + 14) continue;
          const bw = c.yaw ? c.hw * 2 : (c.maxX - c.minX);
          const bd = c.yaw ? c.hd * 2 : (c.maxZ - c.minZ);
          if (bw < 0.25 || bd < 0.25) continue;
          if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
          if (c.yaw && c.hw != null) {
            const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
            const rx = x - c.cx, rz = z - c.cz;
            const lx = rx * co - rz * si, lz = rx * si + rz * co;
            if (lx < -c.hw || lx > c.hw || lz < -c.hd || lz > c.hd) continue;
          }
          walkY = c.y1;
        }
        const wg = CBZ.walkGroundAt ? CBZ.walkGroundAt(x, z, walkY + 0.05) : baseY;
        if (wg > walkY) walkY = wg;

        ro.set(x, 30, z);
        rc.set(ro, rd);
        const hits = meshes.length ? rc.intersectObjects(meshes, false) : [];
        let visY = baseY;
        for (const h of hits) {
          if (h.point.y <= walkY + 0.5 && h.point.y > visY) { visY = h.point.y; break; }
        }
        total++;
        // Record a deterministic open gap near the inner center (inside demolition's old 0.30*W box)
        if (!openGapPt && Math.abs(fx) <= 0.28 && Math.abs(fz) <= 0.28 && visY <= baseY + 0.25) {
          openGapPt = { x, z, walkY, visY, gap: Math.max(0, walkY - visY) };
        }
        if (walkY > baseY + 0.25) {
          raised++;
          const gap = Math.max(0, walkY - visY);
          if (gap > 0.35) { airFloat++; sumGap += gap; }
          if (gap > maxGap) {
            maxGap = gap;
            worstPt = { x, z, walkY, visY, gap };
          }
        }
      }
    }
    return {
      total, raised, airFloat, meshCount: meshes.length,
      maxGap: +maxGap.toFixed(2),
      avgFloatGap: airFloat ? +(sumGap / airFloat).toFixed(2) : 0,
      worstPt, openGapPt,
    };
  };

  const placePlayerAt = (x, z, yaw) => {
    const baseY = S.gy(x, z);
    let y = baseY;
    for (let py = 12; py >= baseY; py -= 0.35) {
      const wy = CBZ.walkGroundAt ? CBZ.walkGroundAt(x, z, py) : baseY;
      if (wy > y) y = wy;
    }
    P.pos.set(x, y, z);
    P.vy = 0; P.grounded = true;
    P.yaw = yaw || 0;
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (_) {} }
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.visible = true;
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.rotation.y = yaw || 0;
    }
    tick(6, 1 / 30, 0.30);
    return P.pos.y;
  };

  const shotId = sub.shot || sub.id;
  const phase = sub.phase != null ? sub.phase : 0.30;
  const metrics = {};

  if (shotId === "rubble-collapse-walk") {
    clearAircraftAndTemps();
    const x0 = 6000, z0 = 6000;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(140, 0.2, 140),
      new THREE.MeshLambertMaterial({ color: 0x454950 })
    );
    pad.position.set(x0, -0.1, z0);
    S.A.root.add(pad);
    S.tempMeshes.push(pad);
    const padPlat = { minX: x0 - 70, maxX: x0 + 70, minZ: z0 - 70, maxZ: z0 + 70, y: 0 };
    if (CBZ.platforms) CBZ.platforms.push(padPlat);
    const building = CBZ.cityMakeBuilding(S.A.root, x0, z0, 16, 14, 4, 0xc2ad95, 1, { facade: "office", dress: { style: "brick" } });
    const lot = { cx: x0, cz: z0, w: 20, d: 18, building, kind: "office" };
    if (CBZ.structure && CBZ.structure.extraLots) CBZ.structure.extraLots.push(lot);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    const b = building;
    const t0 = Date.now();
    placePlayerAt(b.ox + b.w * 0.5 + 18, b.oz + b.d * 0.5 + 18, 0);
    if (CBZ.structure && CBZ.structure.forceCollapse) {
      CBZ.structure.forceCollapse(lot, { byPlayer: true });
    } else if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) {
      CBZ.cityDemolition.destroy(lot, { quiet: true });
    }
    const tForce = Date.now() - t0;
    const liveJob = () => {
      if (!CBZ.collapse || !CBZ.collapse.debug) return null;
      const d = CBZ.collapse.debug();
      if (!d || !d.jobs || !d.jobs.length) return null;
      let best = d.jobs[0], bd = 1e9;
      for (const j of d.jobs) {
        const dd = Math.hypot(j.x - b.ox, j.z - b.oz);
        if (dd < bd) { bd = dd; best = j; }
      }
      return best;
    };
    const SLICE = 0.3, CAP = 12;
    let slicesDone = 0, lastPhase = -1;
    for (let t = 0; t < CAP; t += SLICE) {
      advance(SLICE, phase);
      slicesDone++;
      await wait(4);
      const j = liveJob();
      lastPhase = j ? j.phase : -1;
      if (!j && t > 1.2) break;
      if (Date.now() - t0 > 35000) break;
    }
    const tLoop = Date.now() - t0;
    advance(0.8, phase);
    const tScan0 = Date.now();
    const scan = scanRubbleAirGaps(b.ox, b.oz, b.w, b.d);
    const tScan = Date.now() - tScan0;
    const pt = scan.airFloat > 0 ? scan.worstPt : (scan.openGapPt || { x: b.ox + b.w * 0.14, z: b.oz + b.d * 0.12 });
    const py = placePlayerAt(pt.x, pt.z, 0.6);
    setCam(P.pos.x + 6.8, P.pos.y + 2.5, P.pos.z + 7.4, P.pos.x, P.pos.y + 0.70, P.pos.z, 54);
    Object.assign(metrics, {
      rubbleMeshes: scan.meshCount,
      rubbleColsRaised: scan.raised,
      invisibleAirSpots: scan.airFloat,
      maxAirGapM: scan.maxGap,
      avgAirGapM: scan.avgFloatGap,
      playerFootY: +py.toFixed(2),
    });
  } else if (shotId === "rubble-demolition-mound") {
    clearAircraftAndTemps();
    const lot = S.lots[1] || S.lots[0];
    if (!lot) return { ok: false, error: "no second lot" };
    const b = lot.building;
    placePlayerAt(b.ox + b.w * 0.5 + 18, b.oz + b.d * 0.5 + 18, 0);
    if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) {
      CBZ.cityDemolition.destroy(lot, { quiet: true });
    }
    advance(1.2, phase);
    const scan = scanRubbleAirGaps(b.ox, b.oz, b.w, b.d);
    // Stand player in the exact same deterministic open gap inside the inner 30% zone on BOTH sides!
    const pt = scan.openGapPt || (scan.airFloat > 0 ? scan.worstPt : { x: b.ox + b.w * 0.16, z: b.oz + b.d * 0.14 });
    const py = placePlayerAt(pt.x, pt.z, -0.7);
    // Frame from elevated 3/4 view centered on the player's actual settled feet
    setCam(P.pos.x + 7.8, P.pos.y + 3.2, P.pos.z + 8.4, P.pos.x, P.pos.y + 0.75, P.pos.z, 54);
    Object.assign(metrics, {
      rubbleColsRaised: scan.raised,
      invisibleAirSpots: scan.airFloat,
      maxAirGapM: scan.maxGap,
      avgAirGapM: scan.avgFloatGap,
      playerFootY: +py.toFixed(2),
    });
  } else if (shotId === "heli-fly-near-building" || shotId === "plane-fly-near-building") {
    clearAircraftAndTemps();
    const isHeli = shotId === "heli-fly-near-building";
    const { lot, side, wallX, propX, propZ, flyX } = S.aveSetup;
    const b = lot.building;
    // Fly cleanly beside the building wall (wallClearance >= 6.8m) directly over the real sidewalk prop!
    const craftFlyX = isHeli ? flyX : (wallX + side * Math.max(7.2, Math.abs(propX - wallX) + 0.8));
    const flyY = S.gy(craftFlyX, b.oz) + (isHeli ? 10.0 : 12.2);
    const zStart = Math.min(b.oz - b.d * 0.5, propZ) - 26;
    const zEnd = Math.max(b.oz + b.d * 0.5, propZ) + 22;

    const craft = await spawnAndBoardCraft(isHeli ? "heli" : "jet", craftFlyX, flyY, zStart, 0);
    let exploded = 0, hits = 0;
    if (craft) {
      craft.pos.set(craftFlyX, flyY, zStart);
      craft.heading = 0; craft.pitch = 0; craft.roll = isHeli ? 0 : 0.35;
      craft.vx = 0; craft.vy = 0; craft.vz = isHeli ? 22 : 55;
      craft.speed = craft.airspeed = craft.vz;
      craft.onGround = false; craft.destroyed = false;
      if (craft.group) { craft.group.position.copy(craft.pos); craft.group.visible = true; }
      P._aircraft = craft; P.driving = true;
      P.pos.copy(craft.pos);
    }
    const steps = 42;
    const from = new THREE.Vector3(), to = new THREE.Vector3();
    let finalZ = zEnd;
    for (let i = 0; i < steps; i++) {
      const z0 = zStart + (zEnd - zStart) * (i / steps);
      const z1 = zStart + (zEnd - zStart) * ((i + 1) / steps);
      from.set(craftFlyX, flyY, z0);
      to.set(craftFlyX, flyY, z1);
      const testCraft = craft || {
        kind: isHeli ? "heli" : "jet", airClass: isHeli ? "heli" : "jet",
        heading: 0, pitch: 0, roll: isHeli ? 0 : 0.35,
        speed: isHeli ? 22 : 55, vx: 0, vy: 0, vz: isHeli ? 22 : 55,
        group: new THREE.Group(), sourceRec: null, pos: from,
      };
      const h = CBZ.cityAircraftSweepProbe ? CBZ.cityAircraftSweepProbe(testCraft, from, to) : null;
      if (h) {
        hits++;
        exploded = 1;
        finalZ = z0 + (z1 - z0) * h.t;
        if (craft) {
          craft.pos.set(craftFlyX, flyY, finalZ);
          if (craft.group) craft.group.position.copy(craft.pos);
          if (CBZ.cityCrashPlayerAircraft) CBZ.cityCrashPlayerAircraft(h);
          else if (CBZ.cityExplosion) CBZ.cityExplosion(h.x, h.z, { power: 2.2, radius: 10, y: h.y, kind: "aircraft" });
        }
        tick(8, 1 / 25, phase);
        break;
      }
      if (craft) {
        craft.pos.copy(to);
        craft.vx = 0; craft.vy = 0; craft.vz = isHeli ? 22 : 55;
        craft.speed = craft.airspeed = craft.vz;
        if (craft.group) { craft.group.position.copy(craft.pos); craft.group.rotation.set(0, 0, craft.roll || 0); }
        P.pos.copy(craft.pos);
      }
    }
    const camZ = exploded ? finalZ : propZ;
    if (!exploded && craft) {
      craft.pos.set(craftFlyX, flyY, propZ);
      if (craft.group) { craft.group.position.copy(craft.pos); craft.group.rotation.set(0, 0, craft.roll || 0); }
    }
    setCam(craftFlyX + side * 16, flyY + 4.5, camZ - 22, craftFlyX - side * 2.5, flyY - 1.0, camZ + 4, 58);
    Object.assign(metrics, {
      survived: exploded ? 0 : 1,
      phantomCrash: exploded,
      phantomHits: hits,
      wallClearanceM: +(Math.abs(craftFlyX - wallX)).toFixed(1),
    });
  } else if (shotId === "plane-rotated-building-obb") {
    clearAircraftAndTemps();
    const ox = S.aveSetup.wallX + 260, oz = S.aveSetup.propZ - 260;
    const baseY = S.gy(ox, oz);
    const hw = 10, hd = 10, h = 42, yaw = Math.PI / 4; // 45° rotated tower: world AABB extends 14.14m vs real wall at 10m!
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(hw * 2, h, hd * 2),
      new THREE.MeshLambertMaterial({ color: 0x6f7b8a })
    );
    mesh.position.set(ox, baseY + h * 0.5, oz);
    mesh.rotation.y = yaw;
    S.A.root.add(mesh);
    const col = CBZ.orientedCollider(ox, oz, hw, hd, yaw, baseY, baseY + h);
    col.ref = mesh;
    if (CBZ.colliderAdd) CBZ.colliderAdd(col); else CBZ.colliders.push(col);
    mesh.col = col;
    S.tempMeshes.push(mesh);

    const flyY = baseY + 22;
    const from = new THREE.Vector3(ox + 12.2, flyY, oz + 19);
    const to = new THREE.Vector3(ox + 12.2, flyY, oz + 9.0);

    const craft = await spawnAndBoardCraft("jet", from.x, from.y, from.z, Math.PI);
    const probeCraft = craft || {
      kind: "jet", airClass: "jet", heading: Math.PI, pitch: 0, roll: 0.75,
      speed: 55, vx: 0, vy: 0, vz: -55, group: new THREE.Group(), sourceRec: null, pos: from,
    };
    if (craft) {
      craft.heading = Math.PI; craft.pitch = 0; craft.roll = 0.75;
      craft.vx = 0; craft.vy = 0; craft.vz = -55; craft.speed = craft.airspeed = 55;
      craft.pos.copy(from); craft.onGround = false;
      if (craft.group) { craft.group.position.copy(from); craft.group.rotation.order = "YXZ"; craft.group.rotation.set(0, Math.PI, 0.75); }
      P._aircraft = craft; P.driving = true;
    }
    const nearPassHit = CBZ.cityAircraftSweepProbe ? CBZ.cityAircraftSweepProbe(probeCraft, from, to) : null;
    const directHit = CBZ.cityAircraftSweepProbe ? CBZ.cityAircraftSweepProbe(
      probeCraft, new THREE.Vector3(ox, flyY, oz + 25), new THREE.Vector3(ox, flyY, oz)
    ) : null;

    if (nearPassHit) {
      if (craft) {
        craft.pos.set(nearPassHit.x, nearPassHit.y, nearPassHit.z);
        if (craft.group) craft.group.position.copy(craft.pos);
        if (CBZ.cityCrashPlayerAircraft) CBZ.cityCrashPlayerAircraft(nearPassHit);
      }
      tick(8, 1 / 25, phase);
    } else if (craft) {
      craft.pos.set(ox + 12.2, flyY, oz + 11.2);
      if (craft.group) craft.group.position.copy(craft.pos);
    }
    // Side-elevated angle along the 45° diagonal face so the ~5m air gap between jet and wall is unmistakably visible
    setCam(ox + 30, flyY + 11, oz + 2, ox + 6, flyY - 1, oz + 12, 56);
    Object.assign(metrics, {
      survivedNearPass: nearPassHit ? 0 : 1,
      phantomObbCrash: nearPassHit ? 1 : 0,
      directWallHitStillWorks: directHit ? 1 : 0,
    });
  }

  hideHud();
  try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  return { ok: true, metrics };
}

export default {
  id: "rubble-and-aircollide",
  title: "Gang City — Fallen Building Rubble Colliders & Aircraft Near-Building Collisions",
  description: "Before/after verification of (1) walking/climbing over fallen building debris without floating on invisible air, and (2) flying helicopters and jets near buildings without phantom explosions.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (rubble & air-collide fixes)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 420000,
  pairNote: "Identical seed (90210), identical daylight phase (0.30), identical camera framing and flight paths.",
  method: "Collapses a downtown building and snaps a demolition lot to measure walkGroundAt() vs visible-mesh raycast air gaps across the rubble; then flies a helicopter and jet along downtown avenues over real sidewalk props and past a 45° rotated tower to verify zero phantom near-building crashes while direct wall hits still crash.",
  subjects,
  stage: stageAll,
};

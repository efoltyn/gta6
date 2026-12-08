/* PRESIDENT SECURITY SPAWNS, SMART PRESIDENT CONSEQUENCES,
   DOORWAY RAGDOLL STABILITY & FALLEN-BODY WALL COLLISIONS

   Before/after preset verifying all 4 fixes:
     1. Oval Office doorway corpse stability (no flickering / jamb clipping / door slamming through corpse)
     2. President Mode security never spawns or teleports inside camera view
     3. Sitting President gets political & institutional consequences, not GTA wanted stars
     4. Fallen & killed bodies collide cleanly against exterior building walls (no head clipping)

   Run:
     cd /Users/elifoltyn/harness/out/gta6/wt-president-security-spawn
     ba president-security-doorway-fix --before-ref origin/main
*/

const subjects = [
  {
    id: "oval-doorway-corpse",
    shot: "oval-doorway-corpse",
    label: "1. Oval Office Doorway — Corpse Stability & Jamb Clearance",
    focus: "BEFORE: corpse in open Oval doorway clips head into the jamb wall and flickers/oscillates when the door tries to close. AFTER: corpse settles cleanly through the opening with low jitter, head clear of jambs, and door stays propped open.",
  },
  {
    id: "security-no-inview-spawn",
    shot: "security-no-inview-spawn",
    label: "2. Mansion Courtyard — Zero In-View Security Spawns/Teleports",
    focus: "BEFORE: hired/deployed Secret Service guards and detail pop or teleport directly inside camera view. AFTER: 0 in-view materializations or teleports; security enters from out-of-sight cover.",
  },
  {
    id: "president-smart-consequences",
    shot: "president-smart-consequences",
    label: "3. Sitting President — Scandal & Impeachment Instead of Wanted Stars",
    focus: "BEFORE: sitting President gets GTA street WANTED stars on top-right HUD. AFTER: 0 street wanted stars; immediate scandal surge, Secret Service/police loyalty shock & breaking news.",
  },
  {
    id: "fallen-body-wall-collider",
    shot: "fallen-body-wall-collider",
    label: "4. Building Exterior Wall — Fallen/Killed Body Colliders",
    focus: "BEFORE: killed and knocked-down NPCs clip heads and upper torsos straight into building walls. AFTER: swept bone colliders keep both killed and knocked-down bodies cleanly outside the wall.",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, err: "missing CBZ/THREE" };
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
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

  let S = window.__presFixTest;
  if (!S) {
    const booted = await until(() => CBZ.bootComplete && CBZ.game && document.getElementById("playBtn"), 180000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    if (CBZ.setCityOrigin) CBZ.setCityOrigin("president", true);
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.click();

    const playing = await until(() => {
      const bl = document.getElementById("bootload");
      const blGone = !bl || getComputedStyle(bl).display === "none" || parseFloat(getComputedStyle(bl).opacity || "1") < 0.05;
      return (
        blGone &&
        CBZ.game.mode === "city" &&
        CBZ.game.state === "playing" &&
        CBZ.city && CBZ.city.arena &&
        CBZ.presidentOffice && CBZ.presidentOffice.audit && CBZ.presidentOffice.audit().built
      );
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    await wait(2200);

    const badge = document.createElement("div");
    badge.id = "__presFixBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);
    S = window.__presFixTest = { badge, realRender: CBZ.renderer.render };
  }

  CBZ.renderer.render = S.realRender;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;
  let customCam = null;
  let note = "";
  let metrics = {};

  function look(ex, ey, ez, tx, ty, tz, fov) {
    const c = new THREE.PerspectiveCamera(fov || 56, W / H, 0.12, 900);
    c.position.set(ex, ey, ez);
    c.lookAt(tx, ty, tz);
    c.updateMatrixWorld(true);
    return c;
  }
  function rooms() { try { return CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; } catch (_) { return []; } }
  function mansion() {
    const L = CBZ.govComplexes || [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion") return L[i];
    return null;
  }
  function isSecurity(p) {
    if (!p) return false;
    if (p.kind === "cop" || p.swat) return true;
    return !!(p._protUnit || p._protRole || p.archetype === "security" ||
      p._presPublic || p._presOfficer || p._presRaid || p._occupySrc === "motorcade" ||
      p.organization === "military" || p.role === "ss" || p.role === "guard" || p.role === "security");
  }
  function placePlayer(x, y, z, yaw, camYaw, camPitch) {
    const P = CBZ.player;
    if (!P || !P.pos) return;
    P.pos.set(x, y, z);
    if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.set(x, y, z);
      if (yaw != null) CBZ.playerChar.group.rotation.y = yaw;
    }
    if (CBZ.cam && camYaw != null) {
      CBZ.cam.yaw = camYaw;
      CBZ.cam.pitch = camPitch != null ? camPitch : 0.06;
    }
  }
  function pickLivePed(excludeSet, preferNear, nonSecurityOnly) {
    const peds = CBZ.cityPeds || [];
    let best = null, bestScore = Infinity;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p._parked || p.inCar || p.culled || !p.pos || !p.char || !p.group) continue;
      if (excludeSet && excludeSet.has(p)) continue;
      if ((p.ko || 0) > 0 || (p._bf && p._bf.on)) continue;
      if (nonSecurityOnly && isSecurity(p)) continue;
      let sc = preferNear ? Math.hypot(p.pos.x - preferNear.x, p.pos.z - preferNear.z) : i;
      if (isSecurity(p)) sc += 300;
      if (sc < bestScore) { bestScore = sc; best = p; }
    }
    return best;
  }
  function placePed(p, x, y, z, yaw) {
    if (!p) return;
    p.controlled = true; p.staffPost = null; p._propSeat = null; p._propLie = null;
    p.path = null; p.finalGoal = null; p.state = "idle"; p.pause = 8; p.speed = 0;
    if (p.pos && p.pos.set) p.pos.set(x, y, z);
    if (p.vel && p.vel.set) p.vel.set(0, 0, 0);
    if (p.target && p.target.set) p.target.set(x, y, z);
    if (p.group) {
      p.group.visible = true;
      p.group.position.set(x, y, z);
      if (yaw != null) p.group.rotation.y = yaw;
      p.group.updateMatrixWorld(true);
    }
    if (p.char && p.char.group && p.char.group !== p.group) {
      p.char.group.position.set(x, y, z);
      if (yaw != null) p.char.group.rotation.y = yaw;
      p.char.group.updateMatrixWorld(true);
    }
  }
  const _projV = new THREE.Vector3();
  function inLiveCameraView(wx, wy, wz) {
    const cam = CBZ.camera;
    if (!cam) return false;
    cam.updateMatrixWorld(true);
    const cp = cam.position;
    const dx = wx - cp.x, dy = wy - cp.y, dz = wz - cp.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.4 || dist > 120) return false;
    _projV.set(wx, wy, wz).project(cam);
    if (_projV.z <= 0 || _projV.z >= 1) return false;
    if (Math.abs(_projV.x) > 0.96 || Math.abs(_projV.y) > 0.96) return false;
    if (CBZ.rayColliders) {
      const hit1 = CBZ.rayColliders(cp.x, cp.y, cp.z, dx, dy, dz, 0.96);
      const hit2 = CBZ.rayColliders(cp.x, cp.y, cp.z, dx, (wy + 0.55) - cp.y, dz, 0.96);
      if (hit1 && hit2) return false;
    }
    return true;
  }

  /* ======================================================================
     SHOT 1: OVAL OFFICE DOORWAY CORPSE STABILITY + JAMB CLEARANCE
     ====================================================================== */
  if (shot === "oval-doorway-corpse") {
    const D = CBZ.presidentOffice && CBZ.presidentOffice.doorway ? CBZ.presidentOffice.doorway() : null;
    const oval = rooms().find((r) => r && r.key === "ovaloffice");
    const floorY = (oval && oval.floorY != null) ? oval.floorY : (CBZ.player ? CBZ.player.pos.y : 0);

    let maxFrameJumpCm = 0;
    let oscReversals = 0;
    let doorSlammed = 0;
    let headClippedJamb = 0;
    let ped = null;

    if (D) {
      const doorCols = [];
      if (CBZ.bodyDoors && CBZ.bodyDoors.near) CBZ.bodyDoors.near(D.door.x, D.door.z, 2.0, doorCols);
      const ovalDoor = doorCols.find((c) => c && c._bd && (c.y0 == null || Math.abs(c.y0 - floorY) < 1.8)) || doorCols[0] || null;

      // Open the Oval Office door via bodyDoors (same as walking out of the Oval Office)
      placePlayer(D.door.x - D.ox * 0.55, floorY, D.door.z - D.oz * 0.55, Math.atan2(D.ox, D.oz), Math.atan2(-D.ox, -D.oz), 0.14);
      if (CBZ.bodyDoors && CBZ.bodyDoors.ahead) {
        try { CBZ.bodyDoors.ahead(CBZ.player, D.door.x - D.ox * 0.35, D.door.z - D.oz * 0.35, D.ox, D.oz, 0.4, 1.4); } catch (_) {}
      }
      if (ovalDoor && CBZ.bodyDoors && !CBZ.bodyDoors.isOpen(ovalDoor)) {
        try { ovalDoor._bd.p.set(ovalDoor._bd.rec, true); } catch (_) {}
      } else if (CBZ.presidentOffice.openDoorAt) {
        CBZ.presidentOffice.openDoorAt(D.door.x, D.door.z, floorY, 2.0);
      }
      await wait(400);

      // Position a civilian NPC right in front of the open Oval Office doorway at a diagonal angle
      // so shoulders/head engage the doorway jambs as they collapse backward through the opening
      ped = pickLivePed(null, D.door, true) || pickLivePed(null, D.door, false);
      if (ped) {
        const px = D.door.x - D.ox * 0.22;
        const pz = D.door.z - D.oz * 0.22;
        const diagYaw = Math.atan2(-D.ox, -D.oz) + 0.65;
        placePed(ped, px, floorY, pz, diagYaw);
        await wait(120);

        // Step the player ~2.2m back inside the Oval Office (clear of bodyDoors' 1.6m living-player pad
        // so ONLY the corpse across the threshold keeps the door propped open)
        placePlayer(D.door.x - D.ox * 2.2, floorY, D.door.z - D.oz * 2.2, Math.atan2(D.ox, D.oz), Math.atan2(-D.ox, -D.oz), 0.18);

        // Kill ped backward into the open doorway (byPlayer:false so Shot 3 starts clean)
        if (CBZ.cityKillPed) {
          CBZ.cityKillPed(ped, {
            fromX: D.door.x - D.ox * 2.2,
            fromZ: D.door.z - D.oz * 2.2,
            byPlayer: false,
            force: 3,
          }, "beaten");
        }
        // Let the collapse land cleanly (~1.1s), then measure post-landing doorway stability
        await wait(1100);

        // Sample post-impact settle frames (~1.5s) to catch doorway flicker / oscillation / door re-slam
        const headV = new THREE.Vector3();
        let prevRx = null, prevRz = null, prevHx = null, prevHz = null;
        let prevDrx = 0, prevDrz = 0, prevDhx = 0, prevDhz = 0;
        const tEnd = performance.now() + 1550;
        while (performance.now() < tEnd) {
          await nextFrame();
          if (ped.group) ped.group.updateMatrixWorld(true);
          const rx = ped.group ? ped.group.position.x : ped.pos.x;
          const rz = ped.group ? ped.group.position.z : ped.pos.z;
          let hx = rx, hz = rz;
          if (ped.char && ped.char.head && ped.char.head.getWorldPosition) {
            ped.char.head.getWorldPosition(headV);
            hx = headV.x; hz = headV.z;
          }
          if (prevRx != null) {
            const drx = rx - prevRx, drz = rz - prevRz;
            const dhx = hx - prevHx, dhz = hz - prevHz;
            const j = Math.max(Math.hypot(drx, drz), Math.hypot(dhx, dhz)) * 100;
            if (j > maxFrameJumpCm) maxFrameJumpCm = j;
            if (Math.hypot(drx, drz) > 0.012 && Math.hypot(prevDrx, prevDrz) > 0.012 && (drx * prevDrx + drz * prevDrz) < 0) oscReversals++;
            if (Math.hypot(dhx, dhz) > 0.015 && Math.hypot(prevDhx, prevDhz) > 0.015 && (dhx * prevDhx + dhz * prevDhz) < 0) oscReversals++;
            prevDrx = drx; prevDrz = drz; prevDhx = dhx; prevDhz = dhz;
          }
          prevRx = rx; prevRz = rz; prevHx = hx; prevHz = hz;
          if (ovalDoor && (CBZ.colliders || []).indexOf(ovalDoor) >= 0) doorSlammed = 1;
        }

        // Check final settled head vs doorway jamb walls (did head clip through the jamb wall?)
        if (ped.group) ped.group.updateMatrixWorld(true);
        const rx = ped.group ? ped.group.position.x : ped.pos.x;
        const rz = ped.group ? ped.group.position.z : ped.pos.z;
        if (ped.char && ped.char.head && ped.char.head.getWorldPosition && CBZ.rayColliders) {
          ped.char.head.getWorldPosition(headV);
          const hit = CBZ.rayColliders(rx, floorY + 0.25, rz, headV.x - rx, 0, headV.z - rz, 1);
          if (hit) headClippedJamb = 1;
        }
      }

      const tx = -D.oz, tz = D.ox;
      const ex = D.door.x - D.ox * 2.15 + tx * 0.85;
      const ez = D.door.z - D.oz * 2.15 + tz * 0.85;
      customCam = look(ex, floorY + 2.15, ez, D.door.x + D.ox * 0.1, floorY + 0.30, D.door.z + D.oz * 0.1, 54);
    }

    metrics = {
      doorwayMaxJitterCm: Math.round(maxFrameJumpCm * 10) / 10,
      doorwayFlickerReversals: oscReversals,
      doorwayHeadInWall: headClippedJamb,
      doorSlammedOnCorpse: doorSlammed,
    };
    note = `max jump: ${metrics.doorwayMaxJitterCm} cm | flicker reversals: ${oscReversals} | head in jamb wall: ${headClippedJamb ? "YES" : "NO"} | door slammed: ${doorSlammed ? "YES" : "NO"}`;

  /* ======================================================================
     SHOT 2: PRESIDENT SECURITY NEVER SPAWNS OR TELEPORTS IN VIEW
     ====================================================================== */
  } else if (shot === "security-no-inview-spawn") {
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate);
    const o = (pen && pen.out) || { x: 0, z: 1 };

    const groundX = gp ? (gp.x - o.x * 21.5) : 0;
    const groundZ = gp ? (gp.z - o.z * 21.5) : 0;
    const groundY = (CBZ.floorAt ? CBZ.floorAt(groundX, groundZ) : 0) + 0.02;
    const porchX = gp ? (gp.x - o.x * 26) : 0;
    const porchZ = gp ? (gp.z - o.z * 26) : 0;
    const porchY = (CBZ.floorAt ? CBZ.floorAt(porchX, porchZ) : 0) + 1.9;
    const lookYaw = Math.atan2(o.x, o.z);
    const camYaw = Math.atan2(-o.x, -o.z);
    // Ensure enough cash so hire()/deployGuard() always executes on both BEFORE and AFTER
    if (CBZ.game && (CBZ.game.cash || 0) < 5000) CBZ.game.cash = 5000;

    // Settle camera outdoors facing the Mansion gate first so camera matrices are live
    placePlayer(groundX, groundY, groundZ, lookYaw, camYaw, 0.06);
    await wait(450);

    const tracked = new Map();
    function scanAll(recordEvents, events) {
      const lists = [CBZ.cityPeds || [], CBZ.cityCops || []];
      for (let li = 0; li < lists.length; li++) {
        const L = lists[li];
        for (let i = 0; i < L.length; i++) {
          const p = L[i];
          if (!p || p.dead || !p.pos || !isSecurity(p)) continue;
          const vis = !p._spawnHidden && !(p.group && p.group.visible === false) && !p._parked && !p.culled;
          const x = p.pos.x, y = p.pos.y || 0, z = p.pos.z;
          const prev = tracked.get(p);
          if (!prev) {
            tracked.set(p, { x, y, z, vis });
            // Ignore seamless GPU-crowd -> full-rig LOD handoff (already visibly walking on screen)
            if (recordEvents && vis && p._mob == null && inLiveCameraView(x, y + 1.0, z)) {
              events.inViewSpawns++;
              events.who.push("spawn:" + (p._protRole || p.job || p.kind || "sec"));
            }
          } else {
            if (recordEvents) {
              if (!prev.vis && vis && p._mob == null && inLiveCameraView(x, y + 1.0, z)) {
                events.inViewSpawns++;
                events.who.push("pop:" + (p._protRole || p.job || p.kind || "sec"));
              } else if (prev.vis && vis) {
                const jump = Math.hypot(x - prev.x, z - prev.z);
                if (jump > 2.0 && (inLiveCameraView(x, y + 1.0, z) || inLiveCameraView(prev.x, prev.y + 1.0, prev.z))) {
                  events.inViewTeleports++;
                  events.who.push("tp:" + (p._protRole || p.job || p.kind || "sec"));
                }
              }
            }
            prev.x = x; prev.y = y; prev.z = z; prev.vis = vis;
          }
        }
      }
    }

    const events = { inViewSpawns: 0, inViewTeleports: 0, who: [] };
    scanAll(false, events);

    const t0 = performance.now();
    let steppedUp = false, hired = false, deployedGuard = false, orderedShield = false;
    while (performance.now() - t0 < 3600) {
      const el = performance.now() - t0;
      // Step up onto the Mansion porch (|dy| > 1.5m) while camera is outdoors looking forward —
      // this triggered BEFORE's mid-air behind-player Secret Service teleport swarm!
      if (!steppedUp && el > 450) {
        steppedUp = true;
        placePlayer(porchX, porchY, porchZ, lookYaw, camYaw, 0.08);
      }
      if (!hired && el > 1000) {
        hired = true;
        try { if (CBZ.protection && CBZ.protection.hire) CBZ.protection.hire(); } catch (_) {}
      }
      if (!deployedGuard && el > 1500) {
        deployedGuard = true;
        try { if (CBZ.statecraft && CBZ.statecraft.deployGuard) CBZ.statecraft.deployGuard(); } catch (_) {}
      }
      if (!orderedShield && el > 2050) {
        orderedShield = true;
        try { if (CBZ.presidentPublic && CBZ.presidentPublic.gateOrder) CBZ.presidentPublic.gateOrder("shield"); } catch (_) {}
      }
      await nextFrame();
      scanAll(true, events);
    }

    metrics = {
      inViewSecurityPops: events.inViewSpawns + events.inViewTeleports,
    };
    note = `in-view spawns/pop-ins: ${events.inViewSpawns} | in-view teleports: ${events.inViewTeleports} | total pops: ${metrics.inViewSecurityPops}` +
      (events.who.length ? " (" + events.who.slice(0, 4).join(", ") + ")" : "");

  /* ======================================================================
     SHOT 3: PRESIDENT GETS POLITICAL CONSEQUENCES, NOT GTA WANTED STARS
     ====================================================================== */
  } else if (shot === "president-smart-consequences") {
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate);
    const o = (pen && pen.out) || { x: 0, z: 1 };
    const t = (pen && pen.along) || { x: 1, z: 0 };

    const ax = gp ? gp.x + o.x * 9.0 + t.x * 2.5 : 0;
    const az = gp ? gp.z + o.z * 9.0 + t.z * 2.5 : 0;
    const ay = (CBZ.floorAt ? CBZ.floorAt(ax, az) : 0) + 0.02;
    placePlayer(ax, ay, az, Math.atan2(o.x, o.z), Math.atan2(-o.x, -o.z), 0.08);
    await wait(350);

    const wPol = (CBZ.cityWorldEnsure && CBZ.cityWorldEnsure().politics) || (CBZ.game && CBZ.game.cityPolitics) || null;
    const Pol = CBZ.politics || null;
    const scandalBefore = wPol ? (+wPol.scandal || 0) : 0;
    const ssBefore = Pol && Pol.instLoyalty ? Pol.instLoyalty("ss") : 85;
    const policeBefore = Pol && Pol.instLoyalty ? Pol.instLoyalty("police") : 85;

    // Pick a civilian (non-security) deterministically on both BEFORE and AFTER
    const victim = pickLivePed(null, { x: ax, z: az }, true) || pickLivePed(null, { x: ax, z: az }, false);
    if (victim) {
      const vx = ax + o.x * 2.4, vz = az + o.z * 2.4;
      const vy = (CBZ.floorAt ? CBZ.floorAt(vx, vz) : 0) + 0.02;
      placePed(victim, vx, vy, vz, Math.atan2(-o.x, -o.z));
      await wait(120);
      if (CBZ.cityKillPed) {
        CBZ.cityKillPed(victim, { fromX: ax, fromZ: az, byPlayer: true, force: 3 }, "shot");
      }
    }
    if (CBZ.cityCrime) {
      CBZ.cityCrime(250, { x: ax, z: az, type: "murder", instant: true });
      CBZ.cityCrime(90, { x: ax, z: az, type: "assault", instant: true });
    }
    if (CBZ.cityForceWanted) {
      try { CBZ.cityForceWanted(3, "murder"); } catch (_) {}
    }

    await wait(1400);

    const wantedStars = (CBZ.game && CBZ.game.wanted) | 0;
    const scandalAfter = wPol ? (+wPol.scandal || 0) : 0;
    const ssAfter = Pol && Pol.instLoyalty ? Pol.instLoyalty("ss") : 85;
    const policeAfter = Pol && Pol.instLoyalty ? Pol.instLoyalty("police") : 85;
    const scandalDelta = Math.round(scandalAfter - scandalBefore);
    const loyaltyDrop = Math.round(Math.max(0, (ssBefore - ssAfter) + (policeBefore - policeAfter)));
    const presAudit = CBZ.presidency && CBZ.presidency.audit ? CBZ.presidency.audit() : null;
    const congImp = Pol && Pol.congress ? (Pol.congress().impeach | 0) : 0;

    metrics = {
      presidentWantedStars: wantedStars,
      scandalDelta: scandalDelta,
      loyaltyDrop: loyaltyDrop,
    };
    note = `wanted stars: ${wantedStars} | scandal: +${scandalDelta} (${Math.round(scandalAfter)}%) | SS: ${Math.round(ssAfter)} | Police: ${Math.round(policeAfter)} | impeach: ${congImp}` +
      (presAudit && presAudit.impeachDay != null ? " | ARTICLES FILED" : "");

  /* ======================================================================
     SHOT 4: FALLEN & KILLED BODIES COLLIDE AGAINST EXTERIOR BUILDING WALLS
     ====================================================================== */
  } else if (shot === "fallen-body-wall-collider") {
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate) || { x: 0, z: 0 };

    let wall = null;
    const cols = CBZ.colliders || [];
    let bestDist = Infinity;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c._out || c.yaw || c.door || c._bd || c.noWall || c.passable || c.trigger) continue;
      const y0 = c.y0 != null ? c.y0 : 0;
      const y1 = c.y1 != null ? c.y1 : 12;
      if (y0 > 0.35 || y1 < 5.0) continue;
      const sx = c.maxX - c.minX, sz = c.maxZ - c.minZ;
      const thinX = sx >= 0.14 && sx <= 1.2 && sz >= 6.0;
      const thinZ = sz >= 0.14 && sz <= 1.2 && sx >= 6.0;
      if (!thinX && !thinZ) continue;
      const cx = 0.5 * (c.minX + c.maxX), cz = 0.5 * (c.minZ + c.maxZ);
      const dist = Math.hypot(cx - gp.x, cz - gp.z);
      if (dist < 22 || dist > 200 || dist >= bestDist) continue;
      const sides = thinX ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
      for (let si = 0; si < sides.length; si++) {
        const nx = sides[si][0], nz = sides[si][1];
        const faceX = thinX ? (nx > 0 ? c.maxX : c.minX) : cx;
        const faceZ = thinZ ? (nz > 0 ? c.maxZ : c.minZ) : cz;
        const testX = faceX + nx * 1.6, testZ = faceZ + nz * 1.6;
        const fy = CBZ.floorAt ? CBZ.floorAt(testX, testZ) : 0;
        if (Math.abs(fy) > 0.5) continue;
        // Require open sky overhead at testX,testZ (true exterior sidewalk, not an interior room!)
        const hasRoof = CBZ.rayColliders && CBZ.rayColliders(testX, fy + 1.5, testZ, 0, 14, 0, 1);
        if (hasRoof) continue;
        const blocked = CBZ.rayColliders && (
          CBZ.rayColliders(faceX + nx * 0.25, fy + 0.6, faceZ + nz * 0.25, nx * 2.8, 0, nz * 2.8, 1) ||
          CBZ.rayColliders(testX - nz * 2.2, fy + 0.6, testZ + nx * 2.2, nz * 4.4, 0, -nx * 4.4, 1)
        );
        if (blocked) continue;
        const hitsWall = CBZ.rayColliders && CBZ.rayColliders(faceX + nx * 0.8, fy + 0.5, faceZ + nz * 0.8, -nx * 1.8, 0, -nz * 1.8, 1);
        if (!hitsWall) continue;
        bestDist = dist;
        wall = { c, faceX, faceZ, nx, nz, tx: -nz, tz: nx, fy };
        break;
      }
    }

    let maxPenCm = 0;
    let bodyCrossedWall = 0;

    if (wall) {
      const px = wall.faceX + wall.nx * 4.5, pz = wall.faceZ + wall.nz * 4.5;
      placePlayer(px, wall.fy + 0.02, pz, Math.atan2(-wall.nx, -wall.nz), Math.atan2(wall.nx, wall.nz), 0.1);

      const used = new Set();
      const pedKill = pickLivePed(used, { x: wall.faceX, z: wall.faceZ }, true) || pickLivePed(used, { x: wall.faceX, z: wall.faceZ }, false);
      if (pedKill) used.add(pedKill);
      const pedKO = pickLivePed(used, { x: wall.faceX, z: wall.faceZ }, true) || pickLivePed(used, { x: wall.faceX, z: wall.faceZ }, false);

      const faceOutYaw = Math.atan2(wall.nx, wall.nz);
      // Place pedKill 0.58m outside wall (falls flat backward — head at -1.0m would plunge 42cm INSIDE building without swept unwall!)
      if (pedKill) {
        const kx = wall.faceX + wall.nx * 0.58 - wall.tx * 0.95;
        const kz = wall.faceZ + wall.nz * 0.58 - wall.tz * 0.95;
        placePed(pedKill, kx, wall.fy, kz, faceOutYaw);
      }
      // Place pedKO 0.42m outside wall (knocked down via melee knockdown — head plunges 58cm INSIDE building without unwall!)
      if (pedKO) {
        const ox = wall.faceX + wall.nx * 0.42 + wall.tx * 0.95;
        const oz = wall.faceZ + wall.nz * 0.42 + wall.tz * 0.95;
        placePed(pedKO, ox, wall.fy, oz, faceOutYaw);
      }
      await wait(160);

      if (pedKill && CBZ.cityKillPed) {
        CBZ.cityKillPed(pedKill, {
          fromX: pedKill.pos.x + wall.nx * 2.5,
          fromZ: pedKill.pos.z + wall.nz * 2.5,
          byPlayer: false,
          force: 4,
        }, "beaten");
      }
      if (pedKO && CBZ.verbs && CBZ.verbs.knockdown) {
        CBZ.verbs.knockdown(pedKO, {
          dir: { x: -wall.nx, z: -wall.nz },
          ko: true,
          dur: 8,
          power: 0.9,
        });
      }

      await wait(1650);

      const headV = new THREE.Vector3();
      const SKULL_R = 0.14;
      const checkBody = (p) => {
        if (!p || !p.char) return;
        if (p.group) p.group.updateMatrixWorld(true);
        const rx = p.group ? p.group.position.x : p.pos.x;
        const rz = p.group ? p.group.position.z : p.pos.z;
        const ry = p.group ? p.group.position.y : (p.pos.y || wall.fy);
        let hx = rx, hy = ry + 0.25, hz = rz;
        if (p.char.head && p.char.head.getWorldPosition) {
          p.char.head.getWorldPosition(headV);
          hx = headV.x; hy = headV.y; hz = headV.z;
        }
        // Signed clearance of skull surface outside wall face (< 0 means skull clipped into wall!)
        const headOut = (hx - wall.faceX) * wall.nx + (hz - wall.faceZ) * wall.nz - SKULL_R;
        const rootOut = (rx - wall.faceX) * wall.nx + (rz - wall.faceZ) * wall.nz - SKULL_R;
        const penHead = Math.max(0, -headOut) * 100;
        const penRoot = Math.max(0, -rootOut) * 100;
        if (penHead > maxPenCm) maxPenCm = penHead;
        if (penRoot > maxPenCm) maxPenCm = penRoot;
        if (CBZ.rayColliders) {
          const rY = Math.max(wall.fy + 0.22, ry + 0.22);
          const hY = Math.max(wall.fy + 0.22, hy);
          const hit = CBZ.rayColliders(rx, rY, rz, hx - rx, hY - rY, hz - rz, 1);
          if (hit || headOut < -0.02) bodyCrossedWall++;
        }
      };
      checkBody(pedKill);
      checkBody(pedKO);

      const ex = wall.faceX + wall.nx * 2.85 - wall.tx * 2.75;
      const ez = wall.faceZ + wall.nz * 2.85 - wall.tz * 2.75;
      customCam = look(ex, wall.fy + 1.95, ez, wall.faceX + wall.nx * 0.25, wall.fy + 0.35, wall.faceZ + wall.nz * 0.25, 54);
    }

    metrics = {
      wallPenetrationCm: Math.round(maxPenCm * 10) / 10,
      bodiesClippingWall: bodyCrossedWall,
    };
    note = `max skull depth into wall: ${metrics.wallPenetrationCm} cm | bodies clipping wall: ${bodyCrossedWall}/2`;
  }

  if (customCam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, customCam);
    CBZ.renderer.render = function () {};
  }

  S.badge.innerHTML =
    `<div style="display:inline-block;padding:5px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#1f8a5b"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</div>` +
    `<div style="margin-top:6px;font-size:18px;font-weight:800;max-width:660px">${input.subject.label}</div>` +
    `<div style="margin-top:3px;font-size:12px;color:#d6e3ec;max-width:680px;background:rgba(0,0,0,.55);padding:4px 8px;border-radius:5px">${note}</div>`;

  return { ok: true, metrics };
}

export default {
  id: "president-security-doorway-fix",
  title: "President Security Spawns, Political Consequences, Doorway Ragdoll & Wall Colliders",
  description: "Eliminates in-view security spawns/teleports in President Mode, replaces street wanted stars for the sitting President with scandal/loyalty/impeachment consequences, stops doorway ragdoll flickering & door re-slamming onto corpses, and restores swept wall/building colliders on killed and knocked-down humans.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  metrics: {
    doorwayMaxJitterCm: { label: "Oval doorway corpse max frame jump (cm)", better: "lower" },
    doorwayFlickerReversals: { label: "Doorway ping-pong flicker reversals", better: "lower" },
    doorwayHeadInWall: { label: "Corpse head clipped into doorway jamb (0 = clear)", better: "lower" },
    doorSlammedOnCorpse: { label: "Open door slammed onto corpse (0 = stayed open)", better: "lower" },
    inViewSecurityPops: { label: "Security spawns/teleports inside camera view", better: "lower" },
    presidentWantedStars: { label: "Sitting President GTA wanted stars", better: "lower" },
    scandalDelta: { label: "Presidential scandal surge on crime", better: "higher" },
    loyaltyDrop: { label: "Secret Service & police loyalty shock", better: "higher" },
    wallPenetrationCm: { label: "Fallen skull penetration into building wall (cm)", better: "lower" },
    bodiesClippingWall: { label: "Bodies clipping exterior building wall (of 2)", better: "lower" },
  },
  subjects,
  stage: stageAll,
};

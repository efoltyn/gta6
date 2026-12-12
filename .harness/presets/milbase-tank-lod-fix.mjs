/* MILITARY BASE AUDIO, TANK ARMOR, TANK HOMING SELF-LOCK & HIGH-ALT / CLOSE-APPROACH LOD FIXES
   Before/after visual & quantitative verification preset for Gang City.
   Covers all five user-reported bugs:
     1. Military base parts missing from high up in the air (only appearing when lowering)
     2. Military base overhead LOD culling (hangars/shelters/tower/fleet culled by metroBuiltCoversXY & b.r<22)
     3. Map parts appearing from afar and disappearing when getting close (BUILT ready=1 vs 3D farcull hole)
     4. Tank homing locking onto the tank the player is driving
     5. Player getting shot & killed inside a tank + fake/cartoon military-base bullet/cannon audio */

const subjects = [
  {
    id: "milbase-high-altitude-approach",
    label: "Fort Brandt From High Altitude — Full Base Visible Without Lowering",
    focus: "Flying an F-35 at y=560 m approaching Fort Brandt after a normal downtown spawn (no manual preload). BEFORE: citystream view() returns 0 above 260 m and workFrame skips lm:island_military.js above 80–140 m, so ONLY 7 generic far-replay boxes appear — no runway, no hangars, no shelters, no tower, no fuel farm, no parked jets/tanks until you lower. AFTER: Fort Brandt streams in cleanly from high altitude with runway, hangars, shelters, tower, fuel farm, and parked fleet visible.",
    shot: "milbase-high-altitude-approach",
    phase: 0.30,
  },
  {
    id: "milbase-overhead-lod",
    label: "Fort Brandt Overhead at 620 m — Hangars, Shelters, Tower & Fleet Intact",
    focus: "High-altitude overhead view (y=620 m) directly above Fort Brandt after the base is built. BEFORE: farcull's 800 m metroBuiltCoversXY falsely marks Fort Brandt batch-wall/batch-inert hangars, shelters, tower, and fuel farm as BUILT-covered and culls them at ~480 m, while b.r<22 erases parked jets/tanks above 520 m. AFTER: exact per-building batch ownership + keepFar keeps every hangar, shelter, tower, fuel farm, and parked aircraft/tank solidly rendered.",
    shot: "milbase-overhead-lod",
    phase: 0.30,
  },
  {
    id: "map-close-approach-no-disappear",
    label: "Map Approach From Aloft — Zero Disappearing Buildings Up Close",
    focus: "Flying at y=580 m directly over Downtown Gang City (inside S.detail ~480 m horizontally). BEFORE: metro.js sets BUILT ready=1 whenever rec.grp is inScene (ignoring farcull), so BUILT's 2D shader discards every building underneath you while farcull hides the near shells by 3D distance — leaving a giant empty hole where buildings appear from afar and disappear when getting close. AFTER: BUILT syncs synchronously with farcull visibility (ready=0 whenever near is hidden), eliminating the disappearing hole completely.",
    shot: "map-close-approach-no-disappear",
    phase: 0.32,
  },
  {
    id: "tank-homing-no-self-lock",
    label: "Tank Main Gun Homing — Never Locks Onto Your Own Tank",
    focus: "Driving a Fort Brandt M1A2 Abrams tank in third-person chase cam with missile lock-on active and aiming ahead past the turret. BEFORE: lockon.js military vehicle loop never excludes the player's own driven armor, so the chase cam looks straight through your Abrams (>9 m away) and locks the red homing square onto YOUR OWN TANK. AFTER: own driven armor is excluded from lock-on candidates and locks cleanly onto external targets only.",
    shot: "tank-homing-no-self-lock",
    phase: 0.30,
  },
  {
    id: "tank-armor-bullets-and-audio",
    label: "Tank Armor Protection vs Gunfire + Realistic Military Base Audio",
    focus: "Taking concentrated rifle, AK-47, and gunship MG fire while driving the M1A2 Abrams (live HP, invuln=0), plus auditing bullet/cannon/ricochet audio cues. BEFORE: bullets pass straight through the Abrams, bleeding and killing the driver; tank cannon plays cloth 'whoosh', ricochet uses a 0.38 s Q=7 cartoon whistle, and ghost:true bypasses all cooldowns. AFTER: bullets spark off the steel hull with metallic armor_hit audio and 0 HP/wound damage; realistic dry supersonic crack, restrained ricochet, deep tank_cannon boom, and ghost cooldown throttling.",
    shot: "tank-armor-bullets-and-audio",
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
      await wait(stepMs || 150);
    }
    return false;
  };

  const setHudVisible = (show) => {
    const ids = ["hud", "cityHud", "minimap", "controls", "hint", "wantWrap", "weaponHud", "vitalsHud"];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) el.style.visibility = show ? "" : "hidden";
    }
  };

  const setBanner = (lines) => {
    let el = document.getElementById("__baDiagOverlay");
    if (!lines || !lines.length) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "__baDiagOverlay";
      el.style.cssText =
        "position:fixed;left:16px;bottom:16px;z-index:99999;pointer-events:none;" +
        "padding:10px 14px;border-radius:8px;border:1px solid rgba(255,214,80,0.65);" +
        "background:rgba(10,13,18,0.86);color:#f3f6fa;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;" +
        "box-shadow:0 6px 20px rgba(0,0,0,0.45);max-width:620px;";
      document.body.appendChild(el);
    }
    el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  };

  const keepSafe = (invulnOn) => {
    const g = CBZ.game, P = CBZ.player;
    if (P && invulnOn) {
      P.dead = false;
      if (P.hp < 180) P.hp = 200;
    }
    if (g) {
      g.busted = false;
      if (invulnOn) g.invuln = 999;
      if (g.state === "paused" || g.state === "busted") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
    }
  };

  const tick = (n, dt, phase, invulnOn, onStep) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepSafe(invulnOn);
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
      keepSafe(invulnOn);
    }
  };

  const aimCamera = (px, py, pz, tx, ty, tz) => {
    const cam = CBZ.camera;
    if (!cam) return;
    cam.position.set(px, py, pz);
    cam.lookAt(tx, ty, tz);
    cam.updateMatrixWorld(true);
    if (CBZ.sightPublish) { try { CBZ.sightPublish(); } catch (_) {} }
  };

  const isAncVisible = (o, root) => {
    let p = o, n = 0;
    while (p && n++ < 20) {
      if (p.visible === false) return false;
      if (p === root) return true;
      p = p.parent;
    }
    return false;
  };

  const countFortVisible = () => {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const jobs = CBZ.streamJobs || [];
    const fj = jobs.find((j) => j && j.name && j.name.indexOf("island_military") >= 0);
    let fortBaseFound = 0, fortBaseVis = 0, fortMeshesVis = 0, fortTrisVis = 0;
    let fortBatchVis = 0;
    if (root) {
      root.traverse((o) => {
        if (o.name === "fort-brandt") {
          fortBaseFound = 1;
          if (isAncVisible(o, root)) fortBaseVis = 1;
          o.traverse((c) => {
            if (c.isMesh && isAncVisible(c, root)) {
              fortMeshesVis++;
              const g = c.geometry;
              if (g && g.attributes && g.attributes.position) {
                fortTrisVis += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
              }
            }
          });
        }
        if ((o.name === "batch-inert" || o.name === "batch-wall") && isAncVisible(o, root)) {
          const g = o.geometry;
          if (g && g.boundingSphere) {
            const c = g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
            const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
            const bx = -620 + (mOff.dx || 0), bz = -700 + (mOff.dz || 0);
            if (c.x >= bx - 300 && c.x <= bx + 300 && c.z >= bz - 300 && c.z <= bz + 300) {
              fortBatchVis++;
              fortMeshesVis++;
            }
          }
        }
      });
    }
    const fleetRecs = (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.records) ? CBZ.fortBrandtFleet.records() : [];
    let fleetVis = 0;
    for (const r of fleetRecs) {
      if (r && r.group && r.group.parent && isAncVisible(r.group, root)) fleetVis++;
    }
    return {
      fortJobState: fj ? fj.state : "inline",
      fortBaseFound,
      fortBaseVis,
      fortBatchVis,
      fortMeshesVis,
      fortFleetTotal: fleetRecs.length,
      fortFleetVis: fleetVis,
    };
  };

  // Boot Gang City once per page
  let S = window.__milLodSeq;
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
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, error: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(250);
    // Resolve Fort Brandt's real world coordinates via CBZ.worldOff("military")
    // (authored [-620, -700] shifted by worldplan.js to [-3160, -2350]) and Downtown's center.
    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const fbx = -620 + (mOff.dx || 0), fbz = -700 + (mOff.dz || 0);
    const ctr = (CBZ.city && CBZ.city.arena && CBZ.city.arena.center) || { x: 0, z: 0 };
    S = window.__milLodSeq = { fbx, fbz, cx: ctr.x, cz: ctr.z };
  }

  const phase = sub.phase != null ? sub.phase : 0.30;
  if (CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
  const P = CBZ.player;
  const g = CBZ.game;
  setBanner(null);

  const exitAnyVehicle = () => {
    if (CBZ.cityArmorActive && CBZ.cityArmorActive() && CBZ.cityExitArmor) {
      try { CBZ.cityExitArmor(); } catch (_) {}
    }
    if (P && P._aircraft && CBZ.cityPlayerAircraftExit) {
      try { CBZ.cityPlayerAircraftExit(); } catch (_) {}
    }
    if (P && P._vehicle && CBZ.cityExitVehicle) {
      try { CBZ.cityExitVehicle(); } catch (_) {}
    }
  };

  const spawnF35At = async (x, y, z, heading, spd) => {
    if (CBZ.citySpawnStolenJet) {
      for (let t = 0; t < 40; t++) {
        let c = null;
        try { c = CBZ.citySpawnStolenJet(x, z, heading, { owned: true }); } catch (_) {}
        if (c) {
          c.pos.set(x, y, z);
          c.heading = heading;
          c.pitch = 0; c.roll = 0;
          c.speed = spd; c.airspeed = spd; c.throttle = spd; c.thr = 0.8;
          c.vx = Math.sin(heading) * spd; c.vy = 0; c.vz = Math.cos(heading) * spd;
          c.onGround = false; c.stalled = false;
          if (c.group) { c.group.position.copy(c.pos); c.group.rotation.set(0, heading, 0); }
          P.pos.set(x, y, z); P.speed = spd; P.vy = 0; P.grounded = false;
          return c;
        }
        await wait(120);
        tick(2, 1 / 20, phase, true);
      }
    }
    return null;
  };

  // =========================================================================
  // SHOT 1: Fort Brandt approached at high altitude (560 m) — NO manual streamEnsure!
  // =========================================================================
  if (sub.shot === "milbase-high-altitude-approach") {
    exitAnyVehicle();
    g.wanted = 0; g.heat = 0;
    const ax = S.fbx + 360, az = S.fbz + 320;
    const hdg = Math.atan2(S.fbx - ax, S.fbz - az);
    // Put player in an F-35 flying high & fast toward Fort Brandt from downtown!
    await spawnF35At(ax, 560, az, hdg, 95);
    const holdHighAir = () => {
      const c = P._aircraft;
      if (c) {
        c.pos.set(ax, 560, az);
        c.heading = hdg;
        c.pitch = -0.15; c.roll = 0;
        c.speed = 95; c.airspeed = 95;
        c.vx = Math.sin(hdg) * 95; c.vy = 0; c.vz = Math.cos(hdg) * 95;
        c.onGround = false; c.stalled = false;
        if (c.group) c.group.position.copy(c.pos);
      }
      P.pos.set(ax, 560, az);
      P.speed = 95; P.vy = 0; P.grounded = false;
    };
    // Step ~3.5 seconds of real wall-clock + sim time so streamers & farcull & fleet tick honestly
    for (let s = 0; s < 32; s++) {
      tick(2, 1 / 20, phase, true, holdHighAir);
      await wait(110);
    }
    // Give async unit model loads a moment to finish parking aircraft & tanks on the apron
    for (let s = 0; s < 30; s++) {
      tick(3, 1 / 20, phase, true, holdHighAir);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state && CBZ.fortBrandtFleet.state() === "ready") break;
      await wait(80);
    }
    setHudVisible(false);
    aimCamera(S.fbx + 360, 540, S.fbz + 330, S.fbx, 8, S.fbz);
    await wait(300);
    tick(4, 1 / 20, phase, true, () => { holdHighAir(); aimCamera(S.fbx + 360, 540, S.fbz + 330, S.fbx, 8, S.fbz); });
    aimCamera(S.fbx + 360, 540, S.fbz + 330, S.fbx, 8, S.fbz);
    const craft = P._aircraft;
    if (craft && craft.group) craft.group.visible = false;
    const stats = countFortVisible();
    setBanner([
      `<b>Fort Brandt @ 540 m Altitude (Natural High-Alt Approach)</b>`,
      `Stream Job: ${stats.fortJobState} | Base Visible: ${stats.fortBaseVis ? "YES" : "NO"} | Batched Base Meshes: ${stats.fortBatchVis}`,
      `Visible Base Meshes: ${stats.fortMeshesVis} | Parked Fleet Visible: ${stats.fortFleetVis}/${stats.fortFleetTotal}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    if (craft && craft.group) craft.group.visible = true;
    return { ok: true, metrics: stats };
  }

  // =========================================================================
  // SHOT 2: Fort Brandt directly overhead at 620 m (even AFTER base is built!)
  // =========================================================================
  if (sub.shot === "milbase-overhead-lod") {
    exitAnyVehicle();
    g.wanted = 0; g.heat = 0;
    // Ensure Fort Brandt & fleet are built on BOTH sides to isolate farcull / metroBuiltCoversXY!
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(S.fbx, S.fbz, 750); } catch (_) {} }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    P.pos.set(S.fbx, 4, S.fbz);
    for (let s = 0; s < 35; s++) {
      tick(2, 1 / 20, phase, true);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state() === "ready") break;
      await wait(90);
    }
    // Now climb to 620 m directly over Fort Brandt in an aircraft
    const ox = S.fbx + 90, oz = S.fbz + 230;
    await spawnF35At(ox, 620, oz, Math.PI, 80);
    const holdOverhead = () => {
      const c = P._aircraft;
      if (c) {
        c.pos.set(ox, 620, oz);
        c.speed = 80; c.airspeed = 80; c.vx = 0; c.vy = 0; c.vz = -80;
        c.onGround = false; c.stalled = false;
        if (c.group) c.group.position.copy(c.pos);
      }
      P.pos.set(ox, 620, oz);
      P.speed = 80; P.vy = 0; P.grounded = false;
    };
    for (let s = 0; s < 16; s++) {
      tick(2, 1 / 20, phase, true, () => { holdOverhead(); aimCamera(ox, 620, oz, S.fbx, 6, S.fbz - 20); });
      await wait(160);
    }
    setHudVisible(false);
    aimCamera(ox, 620, oz, S.fbx, 6, S.fbz - 20);
    const craft = P._aircraft;
    if (craft && craft.group) craft.group.visible = false;
    const stats = countFortVisible();
    setBanner([
      `<b>Fort Brandt Directly Overhead @ 620 m</b>`,
      `Base Visible: ${stats.fortBaseVis ? "YES" : "NO"} | Batched Hangars/Shelters/Tower: ${stats.fortBatchVis}`,
      `Total Base Meshes Visible: ${stats.fortMeshesVis} | Parked Fleet Visible: ${stats.fortFleetVis}/${stats.fortFleetTotal}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    if (craft && craft.group) craft.group.visible = true;
    return { ok: true, metrics: stats };
  }

  // =========================================================================
  // SHOT 3: Flying over Downtown at 660 m — "appears from afar, disappears up close"
  // =========================================================================
  if (sub.shot === "map-close-approach-no-disappear") {
    exitAnyVehicle();
    g.wanted = 0; g.heat = 0;
    const dx0 = S.cx + 110, dz0 = S.cz + 140;
    await spawnF35At(dx0, 660, dz0, Math.PI * 1.25, 70);
    const holdCityHigh = () => {
      const c = P._aircraft;
      if (c) {
        c.pos.set(dx0, 660, dz0);
        c.speed = 70; c.airspeed = 70; c.vx = -40; c.vy = 0; c.vz = -40;
        c.onGround = false; c.stalled = false;
        if (c.group) c.group.position.copy(c.pos);
      }
      P.pos.set(dx0, 660, dz0);
      P.speed = 70; P.vy = 0; P.grounded = false;
    };
    // Let farcull (4Hz, 4 slices = 1s) + metro sweep run completely at this altitude
    for (let s = 0; s < 18; s++) {
      tick(2, 1 / 20, phase, true, () => { holdCityHigh(); aimCamera(dx0, 660, dz0, S.cx, 12, S.cz); });
      await wait(160);
    }
    setHudVisible(false);
    aimCamera(dx0, 660, dz0, S.cx, 12, S.cz);
    const craft = P._aircraft;
    if (craft && craft.group) craft.group.visible = false;

    // Audit every BUILT building within 360 m horizontally (inside S.detail ~476 m!):
    // If near is hidden by farcull WHILE rec.ready >= 0.5, BOTH near and far are invisible -> VANISHED!
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const recs = CBZ.metroBuiltRecords ? CBZ.metroBuiltRecords() : [];
    let nearZoneTotal = 0, hiddenNearCount = 0, vanishedBothCount = 0, farCoveredCount = 0;
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (!r || r.gone) continue;
      const hd = Math.hypot(r.x - dx0, r.z - dz0);
      if (hd > 360) continue;
      nearZoneTotal++;
      const grpVis = !!(r.grp && isAncVisible(r.grp, root));
      const bw = r.grp && r.grp.userData && r.grp.userData._batchWalls;
      let wallsVis = grpVis;
      if (bw && bw.length) {
        for (let k = 0; k < bw.length; k++) if (!bw[k] || !bw[k].parent || !isAncVisible(bw[k], root)) wallsVis = false;
      }
      if (!wallsVis) {
        hiddenNearCount++;
        if (r.ready >= 0.5) vanishedBothCount++;
        else farCoveredCount++;
      }
    }
    setBanner([
      `<b>Close Aerial Pass Over Downtown @ 660 m (Inside S.detail)</b>`,
      `Buildings Under Plane (<360 m): ${nearZoneTotal} | Near Hidden by Farcull: ${hiddenNearCount}`,
      `VANISHED (Both Near & Far Missing): ${vanishedBothCount} | Covered by BUILT Far Copy: ${farCoveredCount}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    if (craft && craft.group) craft.group.visible = true;
    return {
      ok: true,
      metrics: { nearZoneTotal, hiddenNearCount, vanishedBothCount, farCoveredCount },
    };
  }

  // =========================================================================
  // SHOT 4: Driving Fort Brandt Abrams Tank — Homing Must NEVER Self-Lock
  // =========================================================================
  if (sub.shot === "tank-homing-no-self-lock") {
    exitAnyVehicle();
    g.wanted = 0; g.heat = 0;
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(S.fbx, S.fbz, 750); } catch (_) {} }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    P.pos.set(S.fbx + 140, 2, S.fbz - 56);
    for (let s = 0; s < 35; s++) {
      tick(2, 1 / 20, phase, true);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state() === "ready") break;
      await wait(90);
    }
    const mil = CBZ.cityMilitaryVehicles || [];
    const tank = mil.find((v) => v && v.kind === "tank" && !v.destroyed && v.group && v.group.parent);
    if (!tank) return { ok: false, error: "no Abrams tank found at Fort Brandt" };
    // Board the Abrams tank & roll forward 12 m into the open motor-pool lane so
    // the chase cam looks straight over OUR tank toward the base (isolating self-lock cleanly!)
    CBZ.cityDriveArmor(tank);
    const h = tank.heading || 0;
    tank.pos.x += Math.sin(h) * 12;
    tank.pos.z += Math.cos(h) * 12;
    tank.group.position.copy(tank.pos);
    P.pos.copy(tank.pos);
    if (CBZ.lockonHomingSet) CBZ.lockonHomingSet(true);
    if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI; CBZ.cam.pitch = 0.08; }
    setHudVisible(true);
    let sawOwnLocked = 0, sawOwnTarget = 0;
    for (let s = 0; s < 40; s++) {
      tick(2, 1 / 20, phase, true, () => {
        if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI; CBZ.cam.pitch = 0.08; }
      });
      const lt = CBZ.lockonTarget ? CBZ.lockonTarget() : null;
      if (lt && lt.obj && (lt.obj === tank || (lt.obj.group && lt.obj.group === tank.group))) sawOwnLocked = 1;
      await wait(25);
    }
    // Inspect lockon target + DOM squares
    const st = CBZ.lockonState ? CBZ.lockonState() : null;
    const lt = CBZ.lockonTarget ? CBZ.lockonTarget() : null;
    if (lt && lt.obj && (lt.obj === tank || (lt.obj.group && lt.obj.group === tank.group))) sawOwnTarget = 1;
    // Also check if any lock-on square sits right on our tank's projected screen center
    const ownCenter = tank.pos.clone(); ownCenter.y += 1.6;
    ownCenter.project(CBZ.camera);
    const ownSx = (ownCenter.x * 0.5 + 0.5) * 100;
    const ownSy = (-ownCenter.y * 0.5 + 0.5) * 100;
    let squareOnOwnTank = 0;
    document.querySelectorAll(".lock-sq").forEach((el) => {
      if (el.style.display === "none" || el.style.opacity === "0") return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0) return;
      const cx = ((r.left + r.right) * 0.5 / window.innerWidth) * 100;
      const cy = ((r.top + r.bottom) * 0.5 / window.innerHeight) * 100;
      if (Math.hypot(cx - ownSx, cy - ownSy) < 8) squareOnOwnTank = 1;
    });
    const ownLocked = (sawOwnLocked || sawOwnTarget || squareOnOwnTank) ? 1 : 0;
    setBanner([
      `<b>M1A2 Abrams Homing Lock-On Check</b>`,
      `Platform: ${st ? st.platform || "tank" : "?"} | Active Candidates: ${st ? st.candidates : 0} | Lock State: ${st ? st.state : "?"}`,
      `Self-Locking Own Tank: ${ownLocked ? "YES (BUG!)" : "NO (FIXED!)"} | Target: ${lt ? lt.kind + (ownLocked ? " [SELF]" : " [EXTERNAL]") : "none"}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        ownTankLocked: ownLocked,
        squareOnOwnTank,
        lockCandidates: st ? (st.candidates || 0) : 0,
        lockStateLocked: st && st.locked ? 1 : 0,
      },
    };
  }

  // =========================================================================
  // SHOT 5: Tank Armor Protection vs Bullets + Realistic Audio Audit
  // =========================================================================
  if (sub.shot === "tank-armor-bullets-and-audio") {
    if (!(CBZ.cityArmorActive && CBZ.cityArmorActive())) {
      if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(S.fbx, S.fbz, 750); } catch (_) {} }
      if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
      for (let s = 0; s < 20; s++) {
        tick(2, 1 / 20, phase, true);
        if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state() === "ready") break;
        await wait(80);
      }
      const mil = CBZ.cityMilitaryVehicles || [];
      const tank = mil.find((v) => v && v.kind === "tank" && !v.destroyed && v.group && v.group.parent);
      if (tank) CBZ.cityDriveArmor(tank);
    }
    const tank = CBZ.cityArmorRec ? CBZ.cityArmorRec() : null;
    if (!tank) return { ok: false, error: "no driven tank for armor test" };

    // Disable invuln completely — real live damage test inside the tank!
    g.invuln = 0;
    P.dead = false;
    P.hp = 200;
    P.maxHp = 200;
    if (CBZ.vitals && CBZ.vitals.heal) { try { CBZ.vitals.heal(P); } catch (_) {} }
    const hpBefore = P.hp;

    // 1. Fire 15 lethal rifle / AK-47 / gunship MG bullets directly at the player inside the tank!
    const tx = tank.pos.x + 14, tz = tank.pos.z + 10;
    for (let i = 0; i < 12; i++) {
      if (CBZ.cityHurtPlayer) {
        CBZ.cityHurtPlayer(28, tx, tz, i % 3 === 0 ? "raked by a gunship" : "killed in the street", i === 4, "a military soldier", false, { kind: "bullet", cal: 1.0 });
      }
    }
    // Also test a melee/bite hit while inside the tank
    if (CBZ.cityHurtPlayer) {
      CBZ.cityHurtPlayer(25, tx, tz, "beaten in the street", false, "a soldier", false, { kind: "fist" });
    }
    const hpAfter = P.hp;
    const hpLost = Math.max(0, Math.round(hpBefore - hpAfter));
    const playerDead = P.dead ? 1 : 0;
    const armProt = CBZ.cityArmorProtection ? CBZ.cityArmorProtection() : null;
    const hasArmorProtection = armProt && armProt.armored && armProt.heavy ? 1 : 0;

    // 2. Audit audio system: tank_cannon, armor_hit, ballistic fx realism, ghost cooldown throttling
    try { if (CBZ.initAudio) CBZ.initAudio(); } catch (_) {}
    const am = CBZ.audioManifest || {};
    const hasTankCannonCue = !!(am.effects && am.effects.tank_cannon) ? 1 : 0;
    const hasArmorHitCue = !!(am.effects && am.effects.armor_hit) ? 1 : 0;
    const realisticBallisticAudio = !!(am.guns && am.guns.ricochet && am.guns.ricochet.ballistic && am.guns.bullet_snap && am.guns.bullet_snap.ballistic) ? 1 : 0;
    let ghostBurstGated = 0;
    if (CBZ.soundAudit) {
      const a0 = CBZ.soundAudit();
      const beforeGate = (a0 && a0.cues && a0.cues.bullet_snap && a0.cues.bullet_snap.gated) || 0;
      // Fire 8 simultaneous ghost bullet_snap calls in the same millisecond (like 8 QRF soldiers!)
      for (let k = 0; k < 8; k++) { try { CBZ.sfx("bullet_snap", { dist: 4, ghost: true, volume: 0.7 }); } catch (_) {} }
      const a1 = CBZ.soundAudit();
      const afterGate = (a1 && a1.cues && a1.cues.bullet_snap && a1.cues.bullet_snap.gated) || 0;
      ghostBurstGated = afterGate - beforeGate;
    }

    // Visual: frame the Abrams tank with fresh metallic bullet sparks bouncing off its side plate
    const h = tank.heading || 0;
    if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.55; CBZ.cam.pitch = 0.24; }
    // Fire one fresh spark burst on the hull right before render
    if (CBZ.bulletImpact) {
      try {
        CBZ.bulletImpact({ x: tank.pos.x + 1.8, y: tank.pos.y + 1.6, z: tank.pos.z + 0.5 }, { x: 1, y: 0.3, z: 0 }, { kind: "spark", power: 1.4 });
        CBZ.bulletImpact({ x: tank.pos.x + 1.7, y: tank.pos.y + 1.9, z: tank.pos.z - 0.8 }, { x: 1, y: 0.4, z: 0 }, { kind: "spark", power: 1.2 });
      } catch (_) {}
    }
    tick(2, 1 / 60, phase, false);
    setHudVisible(true);
    setBanner([
      `<b>M1A2 Abrams Under Live Fire (13 Rounds, invuln=0) + Audio Audit</b>`,
      `Player HP: ${Math.round(hpAfter)}/${hpBefore} (Lost: ${hpLost}) | Dead: ${playerDead ? "WASTED! (BUG)" : "ALIVE (PROTECTED)"}`,
      `Armor API: ${hasArmorProtection ? "HEAVY RHA" : "NONE"} | tank_cannon: ${hasTankCannonCue ? "OK" : "MISSING"} | armor_hit: ${hasArmorHitCue ? "OK" : "MISSING"} | Ballistic FX: ${realisticBallisticAudio ? "REAL" : "CARTOON"} | Ghost Throttled: ${ghostBurstGated}/7`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        hpBefore,
        hpAfter: Math.round(hpAfter),
        hpLost,
        playerDead,
        hasArmorProtection,
        hasTankCannonCue,
        hasArmorHitCue,
        realisticBallisticAudio,
        ghostBurstGated,
      },
    };
  }

  return { ok: false, error: "unknown shot: " + sub.shot };
}

export default {
  id: "milbase-tank-lod-fix",
  title: "Gang City — Military Base Audio, Tank Armor & Self-Lock, High-Alt Base & Close-Approach LOD",
  description: "Before/after verification of all five reported fixes: Fort Brandt high-altitude visibility & overhead LOD, zero disappearing buildings on aerial approach, tank homing excluding own driven tank, tank armor protecting driver from bullets/death, and realistic military base ballistic/cannon audio.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (all 5 bugs fixed)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 420000,
  pairNote: "Identical seed (90210), identical Fort Brandt & downtown coordinates, identical live tank fire test.",
  method: "Boots Gang City deterministically in streamed mode, tests natural high-altitude approach to Fort Brandt, overhead Fort Brandt LOD, close aerial pass over Downtown, M1A2 Abrams chase-cam lock-on, and live gunfire + audio audit inside the Abrams.",
  subjects,
  stage: stageAll,
};

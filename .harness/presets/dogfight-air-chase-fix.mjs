/* 5★ AIR COMBAT, DOGFIGHT AI, MISSILE EXPIRY, HELICOPTER CAPS & FLIGHT CAMERA FIXES
   Before/after visual & quantitative verification preset for Gang City.
   Covers:
     1. B-2 5★ Pursuit — [C] Key Rear View vs Dormant BOMB CAM Hijack
     2. 5★ Fighter Jet Dogfight — Real 3D Intercept, Contrails, Afterburners, RWR & Air Radar
     3. Missed Missiles in Empty Sky — Clean Burnout vs Floating Ground-Dust Smoke & Shake
     4. Helicopter Speed & Ceiling Cap — Helicopters Can Never Catch a Fast B-2 Bomber
     5. F-35 5★ Dogfight & Long-Range Lock-On — Active Multi-Jet Combat & HUD Telemetry */

const subjects = [
  {
    id: "b2-c-key-rear-view",
    label: "B-2 5★ Pursuit — [C] Check-Six Rear View vs Dumb BOMB CAM Hijack",
    focus: "Flying the B-2 Spirit at 5★ wanted while holding [C] to check six behind the tail. BEFORE: [C] hijacks the camera into the dormant BOMB CAM 68–96 m in FRONT of the bomber staring backward/down at empty streets with a 'BOMB CAM' badge even when zero bombs are dropped. AFTER: [C] smoothly swings into a true check-six rear view past the B-2's tail showing pursuing 5★ F-35 fighters with twin white contrails, glowing afterburners, RWR markers, and expanded airborne radar.",
    shot: "b2-c-key-rear-view",
    phase: 0.30,
  },
  {
    id: "dogfight-5star-pursuit-view",
    label: "5★ Fighter Jet Dogfight — 3D Intercept, Contrails, Radar & RWR",
    focus: "Flying the B-2 over downtown at 5★ after Fort Brandt scrambles interceptors. BEFORE: F-35s creep flat at y=52 m (95 m/s, slower than the B-2!) targeting y=1.2 — completely invisible far below with zero contrails, zero radar blips (96 m foot radar), and zero RWR indicators. AFTER: 5★ F-35s climb into true 3D pursuit at bomber altitude matching speed with twin white contrails, bright afterburners, on-screen/edge RWR diamonds, and rotating fighter chevrons on the expanded 580 m airborne radar.",
    shot: "dogfight-5star-pursuit-view",
    phase: 0.28,
  },
  {
    id: "missed-missiles-empty-sky",
    label: "Missed Missiles in Empty Sky — Clean Burnout vs Floating Smoke Clouds",
    focus: "Firing 4 air-to-air missiles straight ahead into clear open sky from a flying B-2 and advancing 4.2 s past the old 3.2 s timer. BEFORE: every missed missile self-destructs on NOTHING in thin air, calling detonate() -> volfx.heavyBlast() to spawn giant floating brown-grey dirt/soot clouds + concrete clods + unattenuated shake(1.2) in empty sky. AFTER: missiles burn out cleanly, coast dark, and expire quietly with ZERO floating explosion smoke and ZERO phantom shake.",
    shot: "missed-missiles-empty-sky",
    phase: 0.30,
  },
  {
    id: "heli-cannot-catch-bomber",
    label: "Helicopter Speed & Ceiling Cap vs Fast B-2 Bomber",
    focus: "Elevated side-profile view after flying the B-2 at 205 m/s (240 m altitude) for 8 seconds under 5★ pursuit with both Air-1 and the Apache gunship active. BEFORE: helicopters had no horizontal speed cap in orbit phase and unbounded altitude climb (rubber-banding >120 m/s and climbing to 260+ m alongside the B-2!). AFTER: Air-1 (<=46 m/s) and Apache (<=54 m/s) stay strictly capped at honest rotorcraft speed and low urban overwatch altitude, falling far behind while F-35s take over the chase.",
    shot: "heli-cannot-catch-bomber",
    phase: 0.32,
  },
  {
    id: "f35-dogfight-combat-lockon",
    label: "F-35 5★ Air-to-Air Dogfight — Active Pursuit, Contrails & Long-Range Lock-On",
    focus: "Piloting an F-35A at 5★ in an active 3D dogfight over downtown with enemy F-35 interceptors banking across the sky at altitude. BEFORE: short 430 m lock-on cutoff, slow 95 m/s flat-altitude enemy passes that immediately RTB, no contrails, no radar blips, no RWR HUD. AFTER: 900 m air-to-air lock-on envelope, dynamic 3D combat maneuvering, twin contrails, wide airborne radar, and live RWR threat markers.",
    shot: "f35-dogfight-combat-lockon",
    phase: 0.36,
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

  const keepSafeAndWanted = (stars) => {
    const g = CBZ.game, P = CBZ.player;
    if (P) {
      P.dead = false; P.hp = 200; P.surrender = false; P.surrenderT = 0;
      if (P._aircraft) {
        P._aircraft.destroyed = false;
        if (P._aircraft.hp < P._aircraft.maxHp * 0.5) P._aircraft.hp = P._aircraft.maxHp;
      }
    }
    if (g) {
      g.busted = false; g.invuln = 999;
      if (g.state === "paused" || g.state === "busted" || g.state === "dead") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
      if (stars > 0) {
        if ((g.wanted | 0) < stars) {
          if (CBZ.cityRaiseStars) { try { CBZ.cityRaiseStars(stars, "airspace incursion"); } catch (_) {} }
          else if (CBZ.cityAddStars) { try { CBZ.cityAddStars(stars, "airspace incursion"); } catch (_) {} }
        }
        const th = CBZ.CITY && CBZ.CITY.starHeat && CBZ.CITY.starHeat[stars];
        if (th != null && (g.heat || 0) < th + 80) g.heat = th + 120;
        if ((g.wanted | 0) < stars) g.wanted = stars;
        if (P && P.pos) g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now || 0 };
      } else {
        g.wanted = 0; g.heat = 0;
      }
    }
  };

  const holdCraftLevel = (craft, vx, vy, vz, x, y, z, heading) => {
    if (!craft) return;
    if (x != null) craft.pos.x = x;
    if (y != null) craft.pos.y = y;
    if (z != null) craft.pos.z = z;
    if (heading != null) craft.heading = heading;
    craft.pitch = 0; craft.roll = 0;
    craft.vx = vx; craft.vy = vy; craft.vz = vz;
    const spd = Math.hypot(vx, vy, vz);
    craft.speed = spd;
    craft.airspeed = spd;
    craft.throttle = spd;
    craft.thr = Math.max(0.55, Math.min(1, spd / 240));
    craft.stalled = false;
    craft.onGround = false;
    if (craft.group) {
      craft.group.position.copy(craft.pos);
      craft.group.rotation.order = "YXZ";
      craft.group.rotation.set(0, craft.heading, 0);
    }
    const P = CBZ.player;
    if (P && P.pos) { P.pos.copy(craft.pos); P.speed = craft.speed; P.vy = 0; P.grounded = false; }
  };

  const tick = (n, dt, phase, stars, onStep) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepSafeAndWanted(stars);
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
      keepSafeAndWanted(stars);
    }
  };

  // Boot Gang City once per page
  let S = window.__dogfightSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")), 300000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
      CBZ.CONFIG.POLICE_HELI_SLOW_RESPONSE = false;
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
    await wait(300);
    // Stream Fort Brandt + ensure parked fleet & B-2 exist cleanly on BOTH before & after
    const sl = CBZ.cityStreamLandmarks && CBZ.cityStreamLandmarks["fort-brandt"];
    const fbx = sl ? sl.x : -620, fbz = sl ? sl.z : -700;
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fbx, fbz, 750); } catch (_) {} }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    if (CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (_) {} }
    // Step while Fort Brandt's fleet & B-2 finish building
    for (let k = 0; k < 45; k++) {
      tick(4, 1 / 20, 0.30, 0);
      const hasF35 = (CBZ.cityMilitaryVehicles || []).some((v) => v && v.kind === "plane" && !v.b2 && (v.unitId === "f35" || (v.group && v.group.userData && v.group.userData.unitId === "f35")));
      const hasHeli = (CBZ.cityMilitaryVehicles || []).some((v) => v && v.kind === "heli" && v.group && v.group.userData && typeof v.group.userData.unitDrive === "function");
      const b2r = CBZ.strategicB2Rec && CBZ.strategicB2Rec();
      if (hasF35 && hasHeli && b2r) break;
      await wait(40);
    }
    const A = CBZ.city && CBZ.city.arena;
    const cx = (A && A.center) ? A.center.x : 0;
    const cz = (A && A.center) ? A.center.z : -700;
    S = window.__dogfightSeq = { A, cx, cz, fbx, fbz };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  // Helper: cleanly reset air state + mount player in B-2 or F-35 over downtown
  const resetAir = () => {
    try { if (CBZ.camLookBack) CBZ.camLookBack(false); } catch (_) {}
    try { window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyC", key: "c", bubbles: true })); } catch (_) {}
    try { if (CBZ.cityClearAircraft) CBZ.cityClearAircraft(); } catch (_) {}
    try { if (CBZ.cityClearChopper) CBZ.cityClearChopper(); } catch (_) {}
    try { if (CBZ.cityWantedReset) CBZ.cityWantedReset(); } catch (_) {}
    try {
      const P = CBZ.player;
      if (P && P._aircraft && CBZ.cityPlayerAircraftExit) CBZ.cityPlayerAircraftExit();
    } catch (_) {}
    tick(4, 1 / 20, sub.phase || 0.30, 0);
  };

  const startB2OverCity = (x, y, z, heading, speed) => {
    if (CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (_) {} }
    let b2rec = CBZ.strategicB2Rec && CBZ.strategicB2Rec();
    if (!b2rec) {
      b2rec = (CBZ.cityMilitaryVehicles || []).find((v) => v && (v.b2 || (v.model && /b-?2/i.test(v.model.name || ""))));
    }
    if (!b2rec || !CBZ.cityAirborneStart) return null;
    b2rec.taken = false;
    const craft = CBZ.cityAirborneStart(b2rec, { alt: y, speed: speed, heading: heading, pitch: 0 });
    if (!craft) return null;
    const vx = Math.sin(heading) * speed, vz = Math.cos(heading) * speed;
    holdCraftLevel(craft, vx, 0, vz, x, y, z, heading);
    if (CBZ.cam) {
      CBZ.cam.yaw = heading + Math.PI;
      CBZ.cam.pitch = 0.08;
    }
    return craft;
  };

  const startF35OverCity = async (x, y, z, heading, speed) => {
    // Prefer an owned/stolen F-35 via citySpawnStolenJet so Fort Brandt keeps all 5 fighters for 5★ AI!
    if (CBZ.citySpawnStolenJet) {
      for (let t = 0; t < 40; t++) {
        const c = CBZ.citySpawnStolenJet(x, z, heading, { owned: true });
        if (c) {
          const vx = Math.sin(heading) * speed, vz = Math.cos(heading) * speed;
          holdCraftLevel(c, vx, 0, vz, x, y, z, heading);
          if (CBZ.cam) { CBZ.cam.yaw = heading + Math.PI; CBZ.cam.pitch = 0.06; }
          return c;
        }
        await wait(120);
        tick(2, 1 / 20, sub.phase || 0.34, 0);
      }
    }
    // Fallback: grab a parked F-35 from Fort Brandt if script load path differed
    const rec = (CBZ.cityMilitaryVehicles || []).find((v) => v && v.kind === "plane" && !v.b2 && !v.taken);
    if (rec && CBZ.cityAirborneStart) {
      const c = CBZ.cityAirborneStart(rec, { alt: y, speed: speed, heading: heading, pitch: 0 });
      if (c) {
        holdCraftLevel(c, Math.sin(heading) * speed, 0, Math.cos(heading) * speed, x, y, z, heading);
        if (CBZ.cam) { CBZ.cam.yaw = heading + Math.PI; CBZ.cam.pitch = 0.06; }
        return c;
      }
    }
    return null;
  };

  // Keep player flying on a smooth sweeping cruise path above downtown so jets chase cleanly
  const steerCruise = (craft, alt, spd, baseHeading) => {
    let tAcc = 0;
    return (i, dt) => {
      tAcc += dt;
      // gentle S-curve heading so chase looks dynamic & stays near downtown
      const h = baseHeading + Math.sin(tAcc * 0.12) * 0.22;
      craft.heading = h;
      craft.pitch = 0;
      craft.roll = -Math.cos(tAcc * 0.12) * 0.14;
      craft.speed = spd;
      craft.airspeed = spd;
      craft.throttle = spd;
      craft.thr = Math.max(0.65, Math.min(1, spd / 240));
      craft.stalled = false;
      craft.vx = Math.sin(h) * spd;
      craft.vy = (alt - craft.pos.y) * 1.5;
      craft.vz = Math.cos(h) * spd;
      craft.pos.y += (alt - craft.pos.y) * Math.min(1, dt * 3);
      if (craft.hp < craft.maxHp * 0.65) craft.hp = craft.maxHp * 0.85;
    };
  };

  const setHudVisible = (keepPlayHud) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const keepIds = new Set(["cityRadar", "cityFlightHud", "cityAirRwr", "cityStratHud", "cityStars", "cityWanted", "cityHud", "lockonHud"]);
    for (const el of Array.from(document.body.children)) {
      if (el === canvas || (canvas && el.contains && el.contains(canvas))) continue;
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      if (keepPlayHud && (keepIds.has(el.id) || (el.querySelector && (el.querySelector("#cityRadar") || el.querySelector("#cityStars"))))) {
        el.style.removeProperty("display");
      } else {
        el.style.setProperty("display", "none", "important");
      }
    }
  };

  const setFreeCam = (ex, ey, ez, lx, ly, lz, fov) => {
    if (CBZ.cam && CBZ.cam.pos) CBZ.cam.pos.set(ex, ey, ez);
    CBZ.camera.fov = fov || 62;
    CBZ.camera.updateProjectionMatrix();
    CBZ.camera.position.set(ex, ey, ez);
    CBZ.camera.lookAt(lx, ly, lz);
    CBZ.camera.updateMatrixWorld(true);
  };

  const metrics = {};
  const phase = sub.phase || 0.30;
  resetAir();

  // =========================================================================
  // 1) B-2 5★ PURSUIT — PRESSING [C] (CHECK-SIX REAR VIEW vs BOMB CAM HIJACK)
  // =========================================================================
  if (sub.shot === "b2-c-key-rear-view") {
    const craft = startB2OverCity(S.cx - 80, 225, S.cz + 380, Math.PI, 170);
    if (!craft) return { ok: false, error: "failed to airborne-start B-2" };
    // Clear any stale bomb cam impact state so this tests the dormant idle [C] bug
    const pilot = steerCruise(craft, 225, 170, Math.PI);
    // Run 34 seconds of real 5★ pursuit so Fort Brandt F-35s scramble & close onto our six
    for (let s = 0; s < 340; s++) {
      tick(2, 1 / 20, phase, 5, pilot);
      if (s % 40 === 0) await wait(10);
      const resp = CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse();
      const airJets = (resp && resp.jets || []).filter((j) => j.y > 25 && (j.phase === "dogfight" || j.phase === "intercept" || j.phase === "attack" || j.phase === "inbound"));
      if (s > 160 && airJets.length >= 1) {
        const minD = Math.min(...airJets.map((j) => Math.hypot(j.x - craft.pos.x, j.y - craft.pos.y, j.z - craft.pos.z)));
        if (minD < 340) break;
      }
    }
    // Simulate user holding [C] while flying the B-2!
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyC", key: "c", bubbles: true }));
    tick(24, 1 / 20, phase, 5, pilot);

    const bombCam = CBZ.strategicBombCameraState ? CBZ.strategicBombCameraState() : { active: false };
    const resp = CBZ.cityMilitaryAirResponse ? CBZ.cityMilitaryAirResponse() : { jets: [] };
    const camPos = CBZ.camera.position;
    const camDir = new THREE.Vector3();
    CBZ.camera.getWorldDirection(camDir);
    const b2Fwd = new THREE.Vector3(Math.sin(craft.heading), 0, Math.cos(craft.heading));
    const lookBackDot = +(camDir.x * b2Fwd.x + camDir.z * b2Fwd.z).toFixed(3); // negative = looking behind tail
    const camAheadOfB2 = +((camPos.x - craft.pos.x) * b2Fwd.x + (camPos.z - craft.pos.z) * b2Fwd.z).toFixed(1);
    const jets = resp.jets || [];
    const nearJet = jets.reduce((best, j) => {
      const d = Math.hypot(j.x - craft.pos.x, j.y - craft.pos.y, j.z - craft.pos.z);
      return (!best || d < best.d) ? { j, d } : best;
    }, null);
    Object.assign(metrics, {
      bombCamHijacked: bombCam && bombCam.active ? 1 : 0,
      camAheadOfB2M: camAheadOfB2,
      camPitchLookY: +camDir.y.toFixed(3),
      lookBackDot: lookBackDot,
      activeJets: jets.length,
      nearestJetDistM: nearJet ? +nearJet.d.toFixed(1) : -1,
      nearestJetAltM: nearJet ? +nearJet.j.y.toFixed(1) : -1,
    });
    setHudVisible(true);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics };
  }

  // =========================================================================
  // 2) 5★ FIGHTER JET DOGFIGHT — 3D INTERCEPT, CONTRAILS, RADAR & RWR
  // =========================================================================
  if (sub.shot === "dogfight-5star-pursuit-view") {
    const craft = startB2OverCity(S.cx + 120, 220, S.cz + 420, Math.PI, 165);
    if (!craft) return { ok: false, error: "failed to airborne-start B-2" };
    const pilot = steerCruise(craft, 220, 165, Math.PI);
    let maxJetSpd = 0, maxJetAlt = 0;
    let prevJetPos = null;
    for (let s = 0; s < 380; s++) {
      tick(2, 1 / 20, phase, 5, pilot);
      const resp = CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse();
      const j0 = resp && resp.jets && resp.jets[0];
      if (j0) {
        if (j0.y > maxJetAlt) maxJetAlt = j0.y;
        if (prevJetPos && j0.y > 20) {
          const sp = Math.hypot(j0.x - prevJetPos.x, j0.y - prevJetPos.y, j0.z - prevJetPos.z) / 0.1;
          if (sp > maxJetSpd && sp < 600) maxJetSpd = sp;
        }
        prevJetPos = { x: j0.x, y: j0.y, z: j0.z };
      }
      if (s % 40 === 0) await wait(10);
      const th = CBZ.cityAirThreats && CBZ.cityAirThreats();
      const dog = th && th.jets && th.jets.filter((j) => j.phase === "dogfight" && j.dist < 320);
      if (s > 190 && dog && dog.length >= 1) break;
    }
    const resp = CBZ.cityMilitaryAirResponse ? CBZ.cityMilitaryAirResponse() : { jets: [] };
    const jets = resp.jets || [];
    const th = CBZ.cityAirThreats ? CBZ.cityAirThreats() : null;
    const nearJet = jets.reduce((best, j) => {
      const d = Math.hypot(j.x - craft.pos.x, j.y - craft.pos.y, j.z - craft.pos.z);
      return (!best || d < best.d) ? { j, d } : best;
    }, null);

    // Frame from ahead-flank of the B-2 looking BACK past the B-2's tail toward
    // the pursuing 5★ fighter(s) so BOTH our bomber AND the chasing F-35s + contrails are framed!
    const fx = Math.sin(craft.heading), fz = Math.cos(craft.heading);
    const rx = Math.cos(craft.heading), rz = -Math.sin(craft.heading);
    let ex = craft.pos.x + fx * 42 + rx * 22;
    let ey = craft.pos.y + 12;
    let ez = craft.pos.z + fz * 42 + rz * 22;
    let lx = craft.pos.x - fx * 90;
    let ly = craft.pos.y - 4;
    let lz = craft.pos.z - fz * 90;
    if (nearJet && nearJet.d < 600) {
      // Align camera on the line from nearJet through the B-2 so both aircraft sit cleanly in frame!
      const dx = craft.pos.x - nearJet.j.x, dz = craft.pos.z - nearJet.j.z;
      const hd = Math.hypot(dx, dz) || 1;
      const ux = dx / hd, uz = dz / hd;
      ex = craft.pos.x + ux * 46 - uz * 16;
      ey = craft.pos.y + 11;
      ez = craft.pos.z + uz * 46 + ux * 16;
      lx = craft.pos.x * 0.35 + nearJet.j.x * 0.65;
      ly = craft.pos.y * 0.35 + nearJet.j.y * 0.65;
      lz = craft.pos.z * 0.35 + nearJet.j.z * 0.65;
    }
    setFreeCam(ex, ey, ez, lx, ly, lz, 60);
    // Re-sync HUD/RWR projection to this camera frame
    tick(1, 1 / 60, phase, 5, pilot);
    setFreeCam(ex, ey, ez, lx, ly, lz, 60);

    const rwrEl = document.getElementById("cityAirRwr");
    const rwrVisible = !!(rwrEl && rwrEl.style.display === "block");
    Object.assign(metrics, {
      activeJets: jets.length,
      maxJetSpeedMs: +maxJetSpd.toFixed(1),
      maxJetAltM: +maxJetAlt.toFixed(1),
      b2AltM: +craft.pos.y.toFixed(1),
      nearestJetDistM: nearJet ? +nearJet.d.toFixed(1) : -1,
      nearestJetAltGapM: nearJet ? +Math.abs(craft.pos.y - nearJet.j.y).toFixed(1) : -1,
      hasAirThreatsApi: th ? 1 : 0,
      rwrOverlayActive: rwrVisible ? 1 : 0,
    });
    setHudVisible(true);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics };
  }

  // =========================================================================
  // 3) MISSED MISSILES IN EMPTY SKY — NO FLOATING SMOKE / NO PHANTOM BLAST
  // =========================================================================
  if (sub.shot === "missed-missiles-empty-sky") {
    const craft = startB2OverCity(S.cx, 220, S.cz + 260, Math.PI, 120);
    if (!craft) return { ok: false, error: "failed to airborne-start B-2" };
    // Clear wanted so ONLY our 4 test missiles are in the sky (clean, controlled test!)
    keepSafeAndWanted(0);
    tick(6, 1 / 20, phase, 0);

    // Measure peak shake during missile flight & expiration
    let peakShake = 0;
    const origShake = CBZ.shake;
    CBZ.shake = function (amt) {
      if (amt > peakShake) peakShake = amt;
      if (origShake) return origShake.apply(this, arguments);
    };

    const statsBefore = CBZ.cityMissileStats ? CBZ.cityMissileStats() : null;
    const vfBefore = CBZ.volfx && CBZ.volfx.stats ? CBZ.volfx.stats() : null;
    const mStart = { x: craft.pos.x, y: craft.pos.y, z: craft.pos.z };
    // Launch 4 missiles ahead & gently upward into empty open sky!
    const dirs = [
      [-0.08, 0.14, -0.98],
      [-0.02, 0.12, -0.99],
      [0.03, 0.13, -0.99],
      [0.09, 0.15, -0.98],
    ];
    let launched = 0;
    for (let k = 0; k < dirs.length; k++) {
      const d = dirs[k];
      if (CBZ.cityFireMissile && CBZ.cityFireMissile(
        mStart.x + (k - 1.5) * 6, mStart.y + 1, mStart.z - 16,
        d[0], d[1], d[2],
        { byPlayer: true, site: "air:jet-missile", munition: "aam", baseSpeed: 120 }
      )) launched++;
    }

    // Step 4.2 seconds (past BEFORE's 3.2 s self-destruct and AFTER's motor burn!)
    // Actually step 6.8 seconds so AFTER's missiles also fully expire quietly!
    const freezePilot = (i, dt) => {
      holdCraftLevel(craft, 0, 0, 0, mStart.x, mStart.y, mStart.z, Math.PI);
    };
    let midVolPuffs = 0;
    for (let s = 0; s < 136; s++) {
      tick(1, 1 / 20, phase, 0, freezePilot);
      if (s === 74) {
        // Right after BEFORE's 3.2s self-destruct window (3.7 s)
        const vs = CBZ.volfx && CBZ.volfx.stats ? CBZ.volfx.stats() : null;
        if (vs) midVolPuffs = (vs.livePuffs || vs.puffs || vs.active || 0);
      }
    }
    CBZ.shake = origShake;

    // Count active blast/smoke cloud meshes or volfx puffs left hanging in mid-air
    const statsAfter = CBZ.cityMissileStats ? CBZ.cityMissileStats() : null;
    const vfAfter = CBZ.volfx && CBZ.volfx.stats ? CBZ.volfx.stats() : null;
    let skySmokeMeshes = 0;
    if (CBZ.scene) {
      CBZ.scene.traverse((o) => {
        if (!o || !o.visible || !o.position) return;
        // Count visible volfx/explosion smoke sprites/clouds floating at high altitude (>80m) ahead of plane
        if (o.position.y > 120 && o.position.z < mStart.z - 100 && o.position.z > mStart.z - 1400 &&
            (o.isSprite || (o.isMesh && o.material && o.material.transparent && o.material.opacity > 0.08))) {
          skySmokeMeshes++;
        }
      });
    }
    // Frame the exact empty sky patch ~480 m ahead (where BEFORE's 150 m/s * 3.2 s = 480 m blasts hang!)
    setFreeCam(mStart.x, mStart.y + 8, mStart.z - 220, mStart.x, mStart.y + 62, mStart.z - 520, 56);
    Object.assign(metrics, {
      launched: launched,
      detonatedInEmptySky: statsAfter && statsBefore ? (statsAfter.detonated - statsBefore.detonated) : -1,
      expiredQuietly: statsAfter && statsBefore ? (statsAfter.expiredQuietly - statsBefore.expiredQuietly) : -1,
      peakPhantomShake: +peakShake.toFixed(2),
      midVolPuffs: midVolPuffs,
      vfEndLive: vfAfter ? (vfAfter.livePuffs || vfAfter.puffs || vfAfter.active || 0) : -1,
      skySmokeMeshes: skySmokeMeshes,
    });
    setHudVisible(false);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics };
  }

  // =========================================================================
  // 4) HELICOPTER SPEED & CEILING CAP vs FAST B-2 BOMBER
  // =========================================================================
  if (sub.shot === "heli-cannot-catch-bomber") {
    // Start player on ground briefly at 5★ so Air-1 + Apache spawn & reach orbit over downtown,
    // THEN climb/accelerate in B-2 to 240 m / 205 m/s and race north for 8 seconds!
    const craft = startB2OverCity(S.cx, 65, S.cz + 200, Math.PI, 45);
    if (!craft) return { ok: false, error: "failed to airborne-start B-2" };
    // First bring Air-1 & Apache right into orbit near downtown
    const hoverWait = () => holdCraftLevel(craft, 0, 0, -25, S.cx, 55, S.cz + 200, Math.PI);
    for (let s = 0; s < 220; s++) {
      tick(2, 1 / 20, phase, 5, hoverWait);
      if (s % 40 === 0) await wait(10);
      const a1 = CBZ.cityChopperPos && CBZ.cityChopperPos();
      const resp = CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse();
      const gh = resp && resp.helicopter;
      if (a1 && gh && gh.phase === "orbit") break;
    }
    // Now climb to 245 m and accelerate to 205 m/s northbound for 8 seconds!
    holdCraftLevel(craft, 0, 0, -205, S.cx, 245, S.cz + 180, Math.PI);
    let prevA1 = CBZ.cityChopperPos ? CBZ.cityChopperPos() : null;
    let prevGh = (CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse().helicopter) || null;
    let maxA1Spd = 0, maxGhSpd = 0, maxA1Alt = 0, maxGhAlt = 0;
    const sprintB2 = (i, dt) => {
      craft.heading = Math.PI; craft.pitch = 0; craft.roll = 0;
      craft.speed = 205; craft.airspeed = 205; craft.throttle = 205; craft.thr = 0.9; craft.stalled = false;
      craft.vx = 0; craft.vy = 0; craft.vz = -205;
      craft.pos.y = 245;
    };
    for (let s = 0; s < 160; s++) {
      tick(1, 1 / 20, phase, 5, sprintB2);
      const a1 = CBZ.cityChopperPos ? CBZ.cityChopperPos() : null;
      const gh = (CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse().helicopter) || null;
      if (a1 && prevA1) {
        const sp = Math.hypot(a1.x - prevA1.x, a1.z - prevA1.z) / 0.05;
        if (sp > maxA1Spd && sp < 800) maxA1Spd = sp;
        if (a1.y > maxA1Alt) maxA1Alt = a1.y;
      }
      if (gh && prevGh) {
        const sp = Math.hypot(gh.x - prevGh.x, gh.z - prevGh.z) / 0.05;
        if (sp > maxGhSpd && sp < 800) maxGhSpd = sp;
        if (gh.y > maxGhAlt) maxGhAlt = gh.y;
      }
      prevA1 = a1 ? { x: a1.x, y: a1.y, z: a1.z } : prevA1;
      prevGh = gh ? { x: gh.x, y: gh.y, z: gh.z } : prevGh;
    }
    const a1End = CBZ.cityChopperPos ? CBZ.cityChopperPos() : null;
    const ghEnd = (CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse().helicopter) || null;
    const a1Sep = a1End ? Math.hypot(a1End.x - craft.pos.x, a1End.z - craft.pos.z) : -1;
    const ghSep = ghEnd ? Math.hypot(ghEnd.x - craft.pos.x, ghEnd.z - craft.pos.z) : -1;
    // Identical camera anchored ahead-flank of the B-2 looking back past its tail
    // toward Air-1/Apache: in BEFORE Air-1 rides right beside/above the B-2 at ~200m;
    // in AFTER the B-2 soars high ahead while Air-1/Apache drop far behind & low!
    setFreeCam(
      craft.pos.x + 56, craft.pos.y + 16, craft.pos.z - 52,
      craft.pos.x - 10, craft.pos.y - 26, craft.pos.z + 240,
      62
    );

    Object.assign(metrics, {
      b2SpeedMs: 205,
      b2AltM: +craft.pos.y.toFixed(1),
      air1MaxHorizSpdMs: +maxA1Spd.toFixed(1),
      air1MaxAltM: +maxA1Alt.toFixed(1),
      air1SepDistM: +a1Sep.toFixed(1),
      apacheMaxHorizSpdMs: +maxGhSpd.toFixed(1),
      apacheMaxAltM: +maxGhAlt.toFixed(1),
      apacheSepDistM: +ghSep.toFixed(1),
    });
    setHudVisible(false);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics };
  }

  // =========================================================================
  // 5) F-35 5★ AIR-TO-AIR DOGFIGHT & LONG-RANGE LOCK-ON
  // =========================================================================
  if (sub.shot === "f35-dogfight-combat-lockon") {
    const craft = await startF35OverCity(S.cx, 200, S.cz + 360, Math.PI, 195);
    if (!craft) return { ok: false, error: "failed to spawn F-35" };
    const pilot = steerCruise(craft, 200, 195, Math.PI);
    let airDamageTaken = 0;
    const hpStart = craft.hp;
    for (let s = 0; s < 360; s++) {
      tick(2, 1 / 20, phase, 5, pilot);
      if (craft.hp < hpStart) airDamageTaken += (hpStart - craft.hp);
      if (s % 40 === 0) await wait(10);
      const th = CBZ.cityAirThreats && CBZ.cityAirThreats();
      const close = th && th.jets && th.jets.filter((j) => j.phase === "dogfight" && j.dist < 300);
      if (s > 170 && close && close.length >= 1) break;
    }
    const resp = CBZ.cityMilitaryAirResponse ? CBZ.cityMilitaryAirResponse() : { jets: [] };
    const jets = resp.jets || [];
    const j0 = jets[0] || null;
    // Turn the player's F-35 cleanly toward the nearest chasing fighter so the
    // shot shows head-on / turning fighter-vs-fighter dogfight + lock-on HUD!
    if (j0) {
      const hTo = Math.atan2(j0.x - craft.pos.x, j0.z - craft.pos.z);
      craft.heading = hTo;
      craft.vx = Math.sin(hTo) * 195; craft.vz = Math.cos(hTo) * 195;
      if (CBZ.cam) { CBZ.cam.yaw = hTo + Math.PI; CBZ.cam.pitch = 0.05; }
      tick(12, 1 / 20, phase, 5, () => {
        craft.heading = hTo; craft.pitch = 0; craft.roll = 0.22;
        craft.speed = 195; craft.vx = Math.sin(hTo) * 195; craft.vy = 0; craft.vz = Math.cos(hTo) * 195;
      });
    }
    const lock = CBZ.lockonState ? CBZ.lockonState() : null;
    const th = CBZ.cityAirThreats ? CBZ.cityAirThreats() : null;
    Object.assign(metrics, {
      activeJets: jets.length,
      nearestJetDistM: j0 ? +Math.hypot(j0.x - craft.pos.x, j0.y - craft.pos.y, j0.z - craft.pos.z).toFixed(1) : -1,
      nearestJetAltM: j0 ? +j0.y.toFixed(1) : -1,
      lockActive: lock && (lock.locked || lock.acquiring || lock.target) ? 1 : 0,
      rwrJets: th ? th.jets.length : 0,
      rwrMissiles: th ? th.missiles.length : 0,
      airCombatDamageEvents: airDamageTaken > 0 ? 1 : 0,
    });
    setHudVisible(true);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics };
  }

  return { ok: false, error: "unknown shot: " + sub.shot };
}

export default {
  id: "dogfight-air-chase-fix",
  title: "Gang City — 5★ Air Combat, Dogfight AI, Missile Expiry, Helicopter Caps & Flight Camera",
  description: "Before/after verification of B-2 [C] check-six camera (removing dormant BOMB CAM hijack), 5★ F-35 3D dogfight AI + contrails + airborne radar/RWR, clean empty-sky missile burnout (zero floating smoke/shake), and helicopter speed/ceiling caps against fast planes.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (real 3D dogfight + clean flight cam + no floating smoke)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0, cfg_POLICE_HELI_SLOW_RESPONSE: 0 },
  stageTimeoutMs: 420000,
  pairNote: "Identical seed (90210), identical starting coordinates, identical B-2 / F-35 airframes and 5★ escalation.",
  method: "Boots Gang City deterministically, starts airborne in the Fort Brandt B-2 Spirit and F-35A, triggers 5★ military pursuit, and tests [C] rear-view vs BOMB CAM hijack, 5★ fighter 3D dogfight pursuit/contrails/RWR/radar, empty-sky missile burnout, and helicopter speed/ceiling limits against a 205 m/s bomber.",
  subjects,
  stage: stageAll,
};

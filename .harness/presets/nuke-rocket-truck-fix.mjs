/* NUKE & ROCKET LAUNCHER TRUCK — PICKING & ATTACKING FIX
   Before/after verification preset for Gang City.
   Covers:
     1. President Mode Nuke Target Board opening cleanly from Executive Mansion
        (before Fort Brandt's lazy bombers have streamed in)
     2. Nuclear Sortie Order — zero ReferenceError (nuclearChannelBusy),
        bomber launch, flight, B61 drop, and mushroom cloud detonation
     3. Patriot M903 Truck — Map Fire Control UI & blast rings on a forward 220m target
     4. Patriot M903 Truck — Clicking Launch queues auto-launch, closes map,
        emplaces, slews 360°, fires PAC-3 missile, and shows on-screen #cityLauncherHud
     5. HIMARS M142 Rocket Launcher Truck — Fire Control map support + rapid 6-rocket
        ripple salvo & live #cityLauncherHud telemetry */

const subjects = [
  {
    id: "nuke-picker-mansion",
    label: "President Mode — Opening Nuke Target Board From Executive Mansion",
    focus: "Standing at the Executive Mansion (~2.5 km from Fort Brandt) as President and opening the Nuke Target Board. BEFORE: warroom.hasMeans('nuke') is false and warroom.pick('nuke') refuses ('Every bomber we have is in the air, sir.') because Fort Brandt's lazy bombers haven't streamed in yet — map never opens. AFTER: hasMeans('nuke') is true, Target Board opens immediately with blast rings, clear prompt, and picked target.",
    shot: "nuke-picker-mansion",
  },
  {
    id: "nuke-sortie-detonation",
    label: "President Mode — Nuclear Sortie Launch, Bomber Flight & Mushroom Cloud",
    focus: "Clicking Launch on the Nuke Target Board (ordering a nuclear sortie on Downtown). BEFORE: strategicSortie() throws ReferenceError: nuclearChannelBusy is not defined (or warroom refuses); zero bomber launch, zero detonation. AFTER: Bomber scrambles cleanly from Fort Brandt, flies gear-up to the aimpoint, drops B61, and detonates a towering mushroom cloud right over the target.",
    shot: "nuke-sortie-detonation",
  },
  {
    id: "patriot-fire-control-map",
    label: "Patriot M903 Truck — Fire Control Map Designating Forward 220 m Target",
    focus: "Commanding a Fort Brandt Patriot M903 truck and opening [M] to designate a forward target 220 m ahead of the nose. BEFORE: No blast rings, misleading '[L-CLICK]' Launch button label, and forward/close target is unfireable (rear ±110° arc & 400 m minimum lockouts). AFTER: Crisp blast rings, clean 'LAUNCH PATRIOT' button, and Enter/Launch confirmation.",
    shot: "patriot-fire-control-map",
  },
  {
    id: "patriot-launch-world",
    label: "Patriot M903 Truck — Launch Click Closes Map, Slews 360° & Fires PAC-3",
    focus: "Immediately after clicking #fullMapLaunch on the forward 220 m target. BEFORE: firePatriot() returns false silently (out of rear arc + <400 m + emplacing), mode.js drops the refusal text, map stays stuck open, 0 missiles launch. AFTER: Auto-launch queues and closes map immediately, truck emplaces swiftly, slews 360° forward, fires live PAC-3 missile, and shows #cityLauncherHud.",
    shot: "patriot-launch-world",
  },
  {
    id: "himars-map-and-salvo",
    label: "HIMARS M142 Rocket Truck — Fire Control Map & Rapid 6-Rocket Ripple Salvo",
    focus: "Commanding the Fort Brandt M142 HIMARS rocket launcher truck, picking a 240 m target on [M], and launching. BEFORE: [M] has zero fire control (plain pedestrian GPS, no Launch button), clicking fire fails silently ('Laying the pod.' dropped), and salvo cadence is 5 s/rocket with 150 s reload. AFTER: HIMARS ROCKET FIRE CONTROL map launches smoothly, pod lays rapidly, and multiple GMLRS rockets streak skyward in a 0.42 s ripple.",
    shot: "himars-map-and-salvo",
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
        "position:fixed;left:16px;bottom:16px;z-index:2147483647;pointer-events:none;" +
        "padding:10px 14px;border-radius:8px;border:1px solid rgba(255,214,80,0.75);" +
        "background:rgba(10,13,18,0.90);color:#f3f6fa;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;" +
        "box-shadow:0 6px 20px rgba(0,0,0,0.55);max-width:760px;";
      document.body.appendChild(el);
    }
    el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  };

  const tick = (n, dt, phase, onStep) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      if (CBZ.game) { CBZ.game.invuln = 999; CBZ.game.wanted = 0; CBZ.game.heat = 0; }
      if (CBZ.player) CBZ.player.hp = 100;
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
    }
  };

  const renderNow = () => {
    try {
      if (typeof CBZ.skySync === "function") CBZ.skySync();
      if (CBZ.renderer && CBZ.scene && CBZ.camera) CBZ.renderer.render(CBZ.scene, CBZ.camera);
    } catch (_) {}
  };

  const findBoardable = (match) => {
    const list = CBZ.cityMilitaryVehicles || [];
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || v.destroyed || !v.group || !v.group.parent) continue;
      if (match(v)) return v;
    }
    return null;
  };

  let S = window.__nukeRocketSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")),
      300000
    );
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
      CBZ.CONFIG.GOV_OFFICE = true;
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
    await until(() => {
      const c = document.getElementById("bootload");
      return !c || getComputedStyle(c).display === "none";
    }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(13.2); } catch (_) {} }
    window.requestAnimationFrame = function () { return 0; };
    await wait(200);

    // Swear player in as President of the Republic right at the Executive Mansion
    // (far from Fort Brandt, BEFORE Fort Brandt's lazy fleet has streamed in!)
    const rep = CBZ.polity && CBZ.polity.get ? CBZ.polity.get("republic") : null;
    if (rep && rep.office) {
      rep.office.holder = (CBZ.officials && CBZ.officials.PLAYER_SID) || "player";
    }
    // Stand in Downtown / Executive Mansion area (~2.2 km from Fort Brandt)
    const tx0 = 260, tz0 = -40;
    if (CBZ.player && CBZ.player.pos) {
      const gy = CBZ.floorAt ? (CBZ.floorAt(tx0, tz0) || 0) : 0;
      CBZ.player.pos.set(tx0, gy, tz0);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    }
    tick(6, 1 / 30, 0.30);
    S = window.__nukeRocketSeq = {
      // Open bay / south coast ~1.55 km from Downtown core (~3.0 km from Fort Brandt):
      // full real bomber sortie + B61 drop + mushroom cloud with Downtown skyline intact
      // and zero 7-minute dense-skyscraper collapse lag.
      nukeTarget: { x: -180, z: 1550, label: "South Bay" },
      pickOpened: false,
      orderResult: null,
      orderThrew: "",
      patriot: null,
      himars: null,
      fortReady: false,
    };
  }

  setBanner(null);

  // =========================================================================
  // SHOT 1: President Mode — Opening Nuke Target Board from Executive Mansion
  // =========================================================================
  if (sub.shot === "nuke-picker-mansion") {
    const fleetStateBefore = CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state ? CBZ.fortBrandtFleet.state() : "unknown";
    const hasMeans = CBZ.warroom && CBZ.warroom.hasMeans ? !!CBZ.warroom.hasMeans("nuke") : false;
    let pickRes = null;
    let pickedTarget = null;
    try {
      pickRes = CBZ.warroom.pick("nuke", {
        onPick(tg) {
          pickedTarget = tg;
          try {
            S.orderResult = CBZ.warroom.order("nuke", { target: tg });
          } catch (e) {
            S.orderThrew = String(e && e.message || e);
          }
        },
      });
    } catch (e) {
      pickRes = { ok: false, why: "THREW: " + String(e && e.message || e) };
    }
    const mapOpen = !!(CBZ.fullMap && CBZ.fullMap.active);
    S.pickOpened = mapOpen;
    if (mapOpen && CBZ.fullMap.pickSpot) {
      CBZ.fullMap.pickSpot(S.nukeTarget.x, S.nukeTarget.z);
      CBZ.fullMap.draw();
    }
    await wait(80);
    const launchBtn = document.getElementById("fullMapLaunch");
    const launchVisible = !!(launchBtn && !launchBtn.hidden);
    const launchEnabled = !!(launchBtn && !launchBtn.disabled);
    const titleTxt = (document.getElementById("fullMapTitle") || {}).textContent || "";
    const readoutTxt = (document.getElementById("fullMapReadout") || {}).textContent || "";
    const hintTxt = (document.getElementById("fullMapPlaceHint") || {}).textContent || "";
    setBanner([
      `<b>President Mode — Open Nuke Target Board (From Executive Mansion, Fort Brandt=${fleetStateBefore})</b>`,
      `warroom.hasMeans("nuke"): <b>${hasMeans ? "TRUE (Red Phone shows Nuke)" : "FALSE (Nuke HIDDEN!)"}</b> | Target Board Open: <b>${mapOpen ? "YES" : "NO — REFUSED!"}</b>`,
      mapOpen
        ? `Board: "${titleTxt}" | Readout: "${readoutTxt}" | Launch Button: ${launchVisible && launchEnabled ? "ENABLED" : "DISABLED"}`
        : `Refusal: "${(pickRes && pickRes.why) || "none"}" (bombers not streamed yet at 2.5 km!)`,
    ]);
    renderNow();
    return {
      ok: true,
      metrics: {
        hasMeansNuke: hasMeans ? 1 : 0,
        targetBoardOpen: mapOpen ? 1 : 0,
        launchReady: (launchVisible && launchEnabled) ? 1 : 0,
      },
    };
  }

  // =========================================================================
  // SHOT 2: President Mode — Nuclear Sortie Launch, Flight & Detonation
  // =========================================================================
  if (sub.shot === "nuke-sortie-detonation") {
    let orderRes = null;
    let errMsg = "";
    const launchBtn = document.getElementById("fullMapLaunch");
    if (S.pickOpened && CBZ.fullMap && CBZ.fullMap.active && launchBtn && !launchBtn.disabled) {
      launchBtn.click();
      orderRes = S.orderResult;
      errMsg = S.orderThrew;
    } else {
      // On BEFORE, Shot 1 couldn't even open the Target Board: also test
      // strategicNuclearSortie directly (with B-2 forced) to expose the
      // nuclearChannelBusy ReferenceError crash!
      try {
        orderRes = CBZ.warroom.order("nuke", { target: S.nukeTarget });
      } catch (e) {
        errMsg = String(e && e.message || e);
      }
      if (!orderRes || !orderRes.ok) {
        // Also probe CBZ.strategicNuclearSortie directly so we verify the crash
        try {
          if (CBZ.milModels && CBZ.milModels.load) await CBZ.milModels.load(["b2_spirit"]);
          if (CBZ.strategicEnsureB2) CBZ.strategicEnsureB2();
          tick(4, 1 / 30, 0.30);
          const direct = CBZ.strategicNuclearSortie({ x: S.nukeTarget.x, z: S.nukeTarget.z, byPlayer: true });
          if (direct && !direct.ok) errMsg = errMsg || direct.why;
        } catch (e) {
          errMsg = String(e && e.message || e);
        }
      }
    }
    if (CBZ.fullMap && CBZ.fullMap.active) CBZ.fullMap.close(false);

    // Give async unit script loading + sortie takeoff, flight, B61 drop & detonation time
    let sortieAirborne = false;
    let released = false;
    let detonated = false;
    let postDetS = 0;
    const tx = S.nukeTarget.x, tz = S.nukeTarget.z;

    for (let step = 0; step < 320; step++) {
      // Yield wall-clock time so async b52.js / b2_spirit.js scripts load and CDP stays responsive
      if (step < 40 && !sortieAirborne) await wait(50);
      else if (step % 6 === 0) await wait(2);
      tick(4, 1 / 15, 0.30); // ~0.267 s sim per iteration (up to 85 s sim)
      let st = null;
      try { st = CBZ.strategicSortieState ? CBZ.strategicSortieState() : null; } catch (e) { errMsg = errMsg || String(e.message || e); }
      if (st && st.active) {
        sortieAirborne = true;
        if (st.phase === "egress") released = true;
      }
      const nf = CBZ.nukeFxDebug ? CBZ.nukeFxDebug() : null;
      if (nf && (nf.activeCount > 0 || !!nf.live)) {
        detonated = true;
        postDetS += 4 / 15;
        if (postDetS >= 6.0) break;
      }
      if (!sortieAirborne && step >= 45 && !(orderRes && orderRes.ok)) break;
    }

    // Frame ground zero from ~1.35 km away looking across the water at the rising mushroom cloud
    const camX = tx + 960, camZ = tz + 960, camY = 250;
    if (CBZ.scene && CBZ.scene.fog && CBZ.sightAirFar) {
      const af = CBZ.sightAirFar(900);
      CBZ.scene.fog.far = af;
      CBZ.scene.fog.near = Math.round(af * 0.22);
    }
    const nfEl = document.getElementById("nukeFlash");
    if (nfEl) nfEl.style.opacity = "0";
    if (CBZ.camera) {
      CBZ.camera.fov = 54; CBZ.camera.near = 2; CBZ.camera.far = 35000;
      CBZ.camera.position.set(camX, camY, camZ);
      CBZ.camera.lookAt(tx, 230, tz);
      CBZ.camera.updateProjectionMatrix();
      CBZ.camera.updateMatrixWorld(true);
      // 1 micro-tick so nukefx raymarch shader updates camera uniforms cleanly
      tick(1, 1 / 240, 0.30);
      CBZ.camera.position.set(camX, camY, camZ);
      CBZ.camera.lookAt(tx, 230, tz);
      CBZ.camera.updateMatrixWorld(true);
    }
    renderNow();
    setBanner([
      `<b>Nuclear Sortie Order — Bomber Launch, B61 Drop & Detonation</b>`,
      `Order Accepted: <b>${orderRes && orderRes.ok ? "YES" : "NO"}</b> | Bomber Airborne: <b>${sortieAirborne ? "YES" : "NO"}</b> | Bomb Released: <b>${released ? "YES" : "NO"}</b> | Mushroom Cloud: <b>${detonated ? "DETONATED!" : "NONE"}</b>`,
      errMsg ? `Error: <span style="color:#ff7b72">${errMsg}</span>` : `Line: "${(orderRes && orderRes.line) || "Sortie complete"}"`,
    ]);
    return {
      ok: true,
      metrics: {
        orderAccepted: (orderRes && orderRes.ok) ? 1 : 0,
        sortieAirborne: sortieAirborne ? 1 : 0,
        nukeReleased: released ? 1 : 0,
        nukeDetonated: detonated ? 1 : 0,
      },
    };
  }

  // Helper: move to Fort Brandt and wait for Patriot & HIMARS trucks to spawn
  async function ensureFortBrandtTrucks() {
    if (S.fortReady && S.patriot && S.himars) return true;
    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const fbx = -620 + (mOff.dx || 0), fbz = -700 + (mOff.dz || 0);
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fbx, fbz, 900); } catch (_) {} }
    if (CBZ.milModels && CBZ.milModels.load) {
      try { await CBZ.milModels.load(["patriot_launcher", "m270_mlrs"]); } catch (_) {}
    }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(fbx + 120, 2, fbz - 56);
    for (let s = 0; s < 50; s++) {
      tick(2, 1 / 20, 0.30);
      S.patriot = findBoardable((v) => v.kind === "patriot" || v.unitId === "patriot_launcher");
      S.himars = findBoardable((v) => v.kind === "mlrs" || v.unitId === "m270_mlrs");
      if (S.patriot && S.himars) break;
      await wait(80);
    }
    // Fallback: spawn via citySpawnMilitaryUnit if either truck wasn't on a stand
    if (!S.patriot && CBZ.citySpawnMilitaryUnit) {
      S.patriot = CBZ.citySpawnMilitaryUnit("patriot_launcher", fbx + 40, fbz - 40, 0, { hot: true });
      tick(4, 1 / 20, 0.30);
    }
    if (!S.himars && CBZ.citySpawnMilitaryUnit) {
      S.himars = CBZ.citySpawnMilitaryUnit("m270_mlrs", fbx + 70, fbz - 40, 0, { hot: true });
      tick(4, 1 / 20, 0.30);
    }
    S.fortReady = !!(S.patriot && S.himars);
    return S.fortReady;
  }

  // =========================================================================
  // SHOT 3: Patriot M903 Truck — Fire Control Map Designating Forward 220m Target
  // =========================================================================
  if (sub.shot === "patriot-fire-control-map") {
    if (CBZ.cityNukeFxAbort) { try { CBZ.cityNukeFxAbort(); } catch (_) {} }
    if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(13.2); } catch (_) {} }
    const ok = await ensureFortBrandtTrucks();
    if (!ok || !S.patriot) return { ok: false, error: "no Patriot launcher found at Fort Brandt" };
    if (CBZ.cityArmorActive && CBZ.cityArmorActive()) CBZ.cityExitArmor();
    if (CBZ.fullMap && CBZ.fullMap.active) CBZ.fullMap.close(false);
    if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) CBZ.fullMap.clearWaypoint();

    CBZ.cityDriveArmor(S.patriot);
    tick(4, 1 / 20, 0.30);
    // Target 220 m DIRECTLY AHEAD of the Patriot truck's nose!
    // (BEFORE: fails BOTH rear ±110° arc check AND 400 m minimum slant range!)
    const h = S.patriot.heading || 0;
    const tx = S.patriot.pos.x + Math.sin(h) * 220;
    const tz = S.patriot.pos.z + Math.cos(h) * 220;
    S.patriotTarget = { x: tx, z: tz };

    CBZ.fullMap.open();
    if (CBZ.fullMap.view) {
      CBZ.fullMap.view.ox = (S.patriot.pos.x + tx) * 0.5;
      CBZ.fullMap.view.oz = (S.patriot.pos.z + tz) * 0.5;
      CBZ.fullMap.view.z = 7.5;
    }
    CBZ.fullMap.setWaypoint(tx, tz);
    CBZ.fullMap.draw();
    await wait(60);

    const launchBtn = document.getElementById("fullMapLaunch");
    const btnText = launchBtn ? launchBtn.textContent : "";
    const titleTxt = (document.getElementById("fullMapTitle") || {}).textContent || "";
    const readoutTxt = (document.getElementById("fullMapReadout") || {}).textContent || "";
    const fc = CBZ.fullMap.patriotContext ? !!CBZ.fullMap.patriotContext() : false;

    setBanner([
      `<b>Patriot M903 — Fire Control Map (Forward Target 220 m Ahead of Nose)</b>`,
      `Title: "${titleTxt}" | Launch Button: "${btnText}" | Fire Control: ${fc ? "YES" : "NO"}`,
      `Readout: "${readoutTxt}" (Target is directly ahead & <400 m — blocked on BEFORE!)`,
    ]);
    return {
      ok: true,
      metrics: {
        patriotFireControl: fc ? 1 : 0,
        launchBtnHasMisleadingLClick: /L-CLICK/i.test(btnText) ? 1 : 0,
      },
    };
  }

  // =========================================================================
  // SHOT 4: Patriot M903 Truck — Clicking Launch Closes Map, Slews 360° & Fires!
  // =========================================================================
  if (sub.shot === "patriot-launch-world") {
    const beforeAudit = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : { launches: 0 };
    const beforeLaunches = beforeAudit.launches || 0;
    const launchBtn = document.getElementById("fullMapLaunch");
    if (launchBtn) launchBtn.click();
    await wait(50);
    const mapClosed = !(CBZ.fullMap && CBZ.fullMap.active);

    // Step sim so Patriot emplaces, raises rack, slews 360° forward, and launches!
    // Capture right after missile leaves the canister (~0.45 s into flight so rocket + plume are vivid!)
    let launched = false;
    let postLaunchT = 0;
    for (let i = 0; i < 140; i++) {
      tick(2, 1 / 20, 0.30); // 0.1 s per loop (up to 14 s)
      const au = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : { launches: 0 };
      if ((au.launches || 0) > beforeLaunches) {
        launched = true;
        postLaunchT += 0.1;
        if (postLaunchT >= 0.45) break;
      }
    }

    const pat = S.patriot;
    const h = pat ? (pat.heading || 0) : 0;
    const hudEl = document.getElementById("cityLauncherHud");
    const hudVis = !!(hudEl && hudEl.style.display !== "none" && hudEl.textContent);
    const hudText = hudEl ? hudEl.textContent : "(none — all status notes dropped!)";

    // Frame the Patriot truck looking forward along its firing arc toward the missile
    if (pat && CBZ.camera) {
      const fx = Math.sin(h), fz = Math.cos(h);
      const rx = fz, rz = -fx;
      CBZ.camera.position.set(pat.pos.x - fx * 16 + rx * 14, pat.pos.y + 8.5, pat.pos.z - fz * 16 + rz * 14);
      CBZ.camera.lookAt(pat.pos.x + fx * 30, pat.pos.y + 14, pat.pos.z + fz * 30);
      CBZ.camera.updateMatrixWorld(true);
    }
    renderNow();
    setBanner([
      `<b>Patriot M903 — After Clicking Launch on Forward 220 m Target</b>`,
      `Map Closed On Launch: <b>${mapClosed ? "YES" : "NO (STUCK OPEN!)"}</b> | PAC-3 Missile Launched: <b>${launched ? "YES!" : "NO (0 FIRED!)"}</b>`,
      `On-Screen HUD (#cityLauncherHud): <b>${hudVis ? hudText : "MISSING (notes silently dropped)"}</b>`,
    ]);
    return {
      ok: true,
      metrics: {
        patriotMapClosedOnLaunch: mapClosed ? 1 : 0,
        patriotLaunchedForward220m: launched ? 1 : 0,
        patriotHudVisible: hudVis ? 1 : 0,
      },
    };
  }

  // =========================================================================
  // SHOT 5: HIMARS M142 Rocket Launcher Truck — Map Fire Control & 6-Rocket Salvo
  // =========================================================================
  if (sub.shot === "himars-map-and-salvo") {
    const ok = await ensureFortBrandtTrucks();
    if (!ok || !S.himars) return { ok: false, error: "no HIMARS rocket truck found at Fort Brandt" };
    if (CBZ.fullMap && CBZ.fullMap.active) CBZ.fullMap.close(false);
    if (CBZ.cityArmorActive && CBZ.cityArmorActive()) CBZ.cityExitArmor();
    if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) CBZ.fullMap.clearWaypoint();

    CBZ.cityDriveArmor(S.himars);
    tick(4, 1 / 20, 0.30);
    const h = S.himars.heading || 0;
    const tx = S.himars.pos.x + Math.sin(h) * 240;
    const tz = S.himars.pos.z + Math.cos(h) * 240;

    // Open [M] in HIMARS to test map fire-control support!
    CBZ.fullMap.open();
    const himarsFireControl = CBZ.fullMap.patriotContext ? !!CBZ.fullMap.patriotContext() : false;
    const mapTitle = (document.getElementById("fullMapTitle") || {}).textContent || "";
    CBZ.fullMap.setWaypoint(tx, tz);
    CBZ.fullMap.draw();
    await wait(40);
    const launchBtn = document.getElementById("fullMapLaunch");
    const launchBtnAvailable = !!(launchBtn && !launchBtn.hidden && !launchBtn.disabled);

    const beforeAudit = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : { launches: 0 };
    const beforeLaunches = beforeAudit.launches || 0;
    let mapClosedOnLaunch = false;
    if (launchBtnAvailable) {
      launchBtn.click();
      await wait(40);
      mapClosedOnLaunch = !(CBZ.fullMap && CBZ.fullMap.active);
    } else {
      // BEFORE: map has NO Launch button for HIMARS! Close map and try direct fire.
      CBZ.fullMap.close(false);
      if (CBZ.cityArmorFire) { try { CBZ.cityArmorFire(); } catch (_) {} }
    }

    // Step 4.2 s of sim so HIMARS lays pod and ripples its rapid 6-rocket salvo!
    let rocketsFired = 0;
    for (let i = 0; i < 42; i++) {
      tick(2, 1 / 20, 0.30); // 4.2 s total
      const au = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : { launches: 0 };
      rocketsFired = Math.max(rocketsFired, (au.launches || 0) - beforeLaunches);
      if (rocketsFired >= 4) {
        // Capture right in the middle of the multi-rocket salvo with trails lighting the sky!
        tick(3, 1 / 20, 0.30);
        const au2 = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : { launches: 0 };
        rocketsFired = Math.max(rocketsFired, (au2.launches || 0) - beforeLaunches);
        break;
      }
    }

    const hm = S.himars;
    const hudEl = document.getElementById("cityLauncherHud");
    const hudVis = !!(hudEl && hudEl.style.display !== "none" && hudEl.textContent);
    const hudText = hudEl ? hudEl.textContent : "(none — all status notes dropped!)";

    if (hm && CBZ.camera) {
      const fx = Math.sin(h), fz = Math.cos(h);
      const rx = fz, rz = -fx;
      CBZ.camera.position.set(hm.pos.x - fx * 15 + rx * 13, hm.pos.y + 7.5, hm.pos.z - fz * 15 + rz * 13);
      CBZ.camera.lookAt(hm.pos.x + fx * 32, hm.pos.y + 18, hm.pos.z + fz * 32);
      CBZ.camera.updateMatrixWorld(true);
    }
    renderNow();
    setBanner([
      `<b>HIMARS M142 Rocket Launcher Truck — Map Fire Control & Rapid Ripple Salvo</b>`,
      `[M] Fire Control: <b>${himarsFireControl ? `YES ("${mapTitle}")` : `NO (Plain "${mapTitle}", NO Launch button!)`}</b> | Launch Closed Map: <b>${mapClosedOnLaunch ? "YES" : "NO"}</b>`,
      `Rockets Fired Within 4.2 s: <b>${rocketsFired}</b> | HUD: ${hudVis ? hudText : "MISSING"}`,
    ]);
    return {
      ok: true,
      metrics: {
        himarsFireControl: himarsFireControl ? 1 : 0,
        himarsLaunchBtnAvailable: launchBtnAvailable ? 1 : 0,
        himarsRocketsFiredIn4s: rocketsFired,
        himarsHudVisible: hudVis ? 1 : 0,
      },
    };
  }

  return { ok: false, error: "unknown shot: " + sub.shot };
}

export default {
  id: "nuke-rocket-truck-fix",
  title: "Gang City — Nuke & Rocket Launcher Truck Picking & Attacking Fix",
  description: "Before/after verification of President Mode Nuke target picking & nuclear sortie launch/detonation, Patriot M903 map fire control & 360° auto-launch, and HIMARS M142 rocket truck map fire control & rapid 6-rocket salvo.",
  beforeLabel: "BEFORE (origin/main — crashes, missing fire control & lockouts)",
  afterLabel: "AFTER (clean target picking, nuclear sortie & responsive rocket trucks)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 360000,
  pairNote: "Identical seed, coordinates, camera framing, and Fort Brandt vehicles between origin/main (BEFORE) and the fix (AFTER).",
  method: "Boots Gang City, tests President Mode Nuke picking & sortie launch from the Executive Mansion, then boards Fort Brandt's Patriot M903 and HIMARS M142 trucks to test map fire control, auto-emplacing launch, 360° traverse, rapid salvo ripple, and live launcher HUD.",
  subjects,
  stage: stageAll,
};

/* ============================================================
   systems/state.js — screen/state machine, reset, win, and the
   button wiring for title / pause / win screens.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const { player, playerChar, el, cam } = CBZ;
  const g = CBZ.game;

  let pausedAt = 0;   // when the pause card came up (resumeGame's double-tap guard)
  const screens = {
    title: document.getElementById("title"),
    pause: document.getElementById("pause"),
    // the prison's end (systems/escapeend.js): one line on black
    end: document.getElementById("escEnd"),
    survwin: document.getElementById("survwin"),
    survlose: document.getElementById("survlose"),
  };
  const roleButtons = Array.from(document.querySelectorAll(".role-btn"));

  let titleArtReleased = false;
  // the world that is being built behind the menu (THE WORLD IS BUILT, below)
  const MB = { it: null, state: "off", ms: 0, pieces: 0, long: [], step: "", began: 0, built: 0, linked: 0, touched: 0, down: false, hold: false };
  /* The loop stands still while there is half a world, and goes on standing while the whole
     one waits for PLAY: the menu is a page with a picture on it and needs none of it, and
     what the city calls every frame would begin its day round nobody (its first calls alone
     are 0.7 s on the Mac). Whoever leaves the menu lets it go. */
  function menuHold() { MB.hold = true; CBZ.loopHold = true; }
  function menuFree() { if (MB.hold) { MB.hold = false; CBZ.loopHold = false; } }
  // what is left of it, for whoever cannot wait: PLAY, or another mode
  function* menuRest() {
    const it = MB.it; if (!it) return;
    MB.it = null; MB.state = "taken"; menuFree();          // (behind the card it stands still all the same: present)
    while (!it.next().done) yield;
  }

  function syncTitleArt(showTitle) {
    if (!CBZ.isMobileDevice || !screens.title) return;
    // (the loading screen is still coming up over it, core/loadscreen.js: when it is closed)
    if (!showTitle && CBZ.loadScreen && CBZ.loadScreen.coming()) { setTimeout(function () { if (bootBusy || g.state !== "title") syncTitleArt(false); }, 260); return; }
    if (!showTitle && !titleArtReleased) {
      titleArtReleased = true;
      const imgs = screens.title.querySelectorAll("img.mode-art");
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        const s = im.getAttribute("src");
        if (s && !im.dataset.src) im.dataset.src = s;
        im.removeAttribute("src");
      }
      screens.title.style.setProperty("--hero", "none");
      screens.title.style.setProperty("--hero-lo", "none");
    } else if (showTitle && titleArtReleased) {
      titleArtReleased = false;
      const imgs = screens.title.querySelectorAll("img.mode-art");
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        if (im.dataset.src && !im.getAttribute("src")) im.setAttribute("src", im.dataset.src);
      }
      screens.title.style.removeProperty("--hero");
      screens.title.style.removeProperty("--hero-lo");
    }
  }

  // on a menu: the loading screen of what PLAY would load gets ready (core/loadscreen.js warm; for a game of another page the menu asks itself)
  function cardAhead() { if (CBZ.bootMeter && g.state !== "playing" && g.state !== "paused" && !(CBZ.menu && CBZ.menu.away())) CBZ.bootMeter.ahead(g.mode); }

  // Continue is the normal Play action on a returning life. Only a real
  // selection may override the active character read from the primary store.
  function refreshContinue(sync) {
    const b = document.getElementById("playBtn");
    if (!b || b.getAttribute("aria-busy") === "true") return;
    const city = g.mode === "city" && !CBZ.menu?.away?.() && !CBZ.presGame?.on;
    const id = city && CBZ.cityContinueOrigin?.();
    if (id && sync && !g.cityOriginPicked && !g.cityOriginPlanePicked && g.cityOrigin !== id) setOrigin(id);
    if (id && id === g.cityOrigin && !(id === "pilot" && (g.cityOriginPlanePicked || g.cityOriginPicked))) {
      if (b.textContent === "Play") b.textContent = "Continue";
    } else if (b.textContent === "Continue") b.textContent = "Play";
  }

  // A solo trip from Pause to the title leaves a complete, playable scene
  // in this document. Freeze it exactly like the menu prebuild. A reload,
  // another character or a room still goes through the saved-world path.
  let heldCity = null;
  function canHoldCity() {
    return g.mode === "city" && CBZ.city?.built && CBZ.city.arena && !CBZ.cardUp && !bootBusy &&
      !g._citySaveBlocked && !g._cityGameOver && !g.busted && !CBZ.player.dead && CBZ.player.hp > 0 &&
      !CBZ.net?.joining && !CBZ.net?.active && !CBZ.jailHost?.on && !CBZ.presGame?.on &&
      !CBZ.cityCampaignActive?.() && CBZ.cityWorldCanSwitch?.() && !CBZ.renderer?.getContext?.()?.isContextLost?.();
  }
  function sameCity() {
    return heldCity && CBZ.bootComplete && g.state === "title" && !CBZ.menu?.away?.() && !looked && MB.hold && CBZ.loopHold && canHoldCity() &&
      !g.cityOriginPicked && !g.cityOriginPlanePicked && g.cityOrigin === heldCity.origin &&
      heldCity.arena === CBZ.city.arena && heldCity.world === g.cityWorld && heldCity.world === CBZ.cityWorldPreview() &&
      CBZ.cityContinueOrigin() === heldCity.origin && !CBZ.countrySetup?.hasDraft?.();
  }
  /* THE PAUSE CARD. Alone, it stops the world. With others in the room the world is theirs
     too, and it goes on behind the card: only his hands are off it (systems/input.js). Who
     comes in, or goes, while the card is up changes which of the two it is. */
  const shared = () => !!(g.mode === "city" && CBZ.net?.active && CBZ.net.players.size);
  CBZ.pauseUp = false;
  CBZ.onAlways(0.5, function () { if (CBZ.pauseUp && (g.state === "playing") !== shared()) setState("paused"); });
  function setState(s) {
    if (s === "title" && g.mode === "city" && (g.state === "paused" || g.state === "playing")) {
      const saved = CBZ.cityContinueSave?.();
      if (saved && g.state === "paused" && canHoldCity() && !CBZ.loopHold && !padThere()) {
        heldCity = {arena:CBZ.city.arena, world:g.cityWorld, origin:g.cityOrigin};
        menuHold();
      }
    } else if (s !== "title") heldCity = null;
    if (s !== "title") menuFree();
    else if (CBZ.jailHost && CBZ.jailHost.on) CBZ.jailHost.leave();
    const card = s === "paused", priorState = g.state;
    if (card && shared()) s = "playing";
    if (card && !CBZ.pauseUp) {
      pausedAt = performance.now();
      CBZ.pauseUp = true;
      // (every key, stick and trigger is let go)
      dispatchEvent(new Event("blur"));
      for (const button of [0, 2]) document.dispatchEvent(new MouseEvent("mouseup", { button, bubbles: true }));
      if (document.pointerLockElement) document.exitPointerLock();
    }
    CBZ.pauseUp = card;
    g.state = s;
    CBZ.playLog?.log("state",s,priorState);
    cardAhead();
    document.body.classList.toggle("state-playing", s === "playing" && !card);
    // the ARENA modes (survival + gungame) share one pair of result cards
    // (#survwin/#survlose); each fills/relabels them at show time. The
    // prison ends on #escEnd, won or lost.
    const arena = g.mode === "survival" || g.mode === "sharksim" || g.mode === "gungame";
    const prisonEnd = (s === "won" && !arena) || (s === "lost" && g.mode === "escape");
    screens.title.classList.toggle("hidden", s !== "title");
    syncTitleArt(s === "title");
    if (s === "title" && CBZ.menu) CBZ.menu.sync();
    if (s === "title" && CBZ.bootComplete) refreshContinue(true);
    if (s === "title" && CBZ.cityOriginMarks) { try { CBZ.cityOriginMarks(); } catch (e) {} }      // (which stories hold a life)
    screens.pause.classList.toggle("hidden", !card);
    if (card && CBZ.cityLivesOnPause) { try { CBZ.cityLivesOnPause(); } catch (e) {} }
    if (screens.end) screens.end.classList.toggle("hidden", !prisonEnd);
    if (screens.survwin) screens.survwin.classList.toggle("hidden", !(s === "won" && arena));
    if (screens.survlose) screens.survlose.classList.toggle("hidden", !(s === "lost" && !prisonEnd));
  }

  function setRole(role) {
    g.role = role === "cop" ? "cop" : "inmate";
    roleButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.role === g.role));
  }

  // whatever the last scene hid is back: you, the inmates, the officers
  function showCast() {
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
    for (const n of CBZ.npcs || []) if (n.group && !n._crowd) n.group.visible = !n.escaped;
    for (const o of CBZ.guards || []) if (o.group) o.group.visible = true;
  }

  /* CHOOSING A GAME ON THE MENU IS A LOOK, NOT A BUILD. A tile used to run the
     whole of setMode: a tap on Prison Escape while Gang City was being built
     behind the menu finished the city first (half a minute on a phone) and
     then built the jail, behind a card, to show a picture. Now the tile only
     says which game it is (looking): the classes, g.mode, nothing standing
     behind the menu. PLAY builds it, behind the one card that is up anyway
     (startRun runs the full setMode first when `looked`), and a half built
     city waits, untouched, until somebody wants it or something else is
     played. `stood` is the mode whose world was last really entered: what
     that one borrowed is given back when the next is entered, not on the way
     past. */
  let looking = false, looked = false, stood = null;
  const setMode = CBZ.steps(function* (id) {           // (a build that can stop: config.js)
    const look = looking;
    if (!look) {
      if (MB.it) yield* menuRest(); else menuFree();     // (half a world is left to nobody)
      if (MB.state === "waiting") MB.state = "off";
    }
    // Momentary hit-stop / finisher slow-mo must never survive an arrest,
    // escape, retry, or mode transition.
    CBZ.hitstop = 0;
    CBZ.slowmo = 0;
    const prev = looked && stood ? stood : g.mode;
    looked = look;
    // the jail that stands in a country (frontier/jail.js): whatever else is asked for, he is out of it first
    if (CBZ.jailHost && CBZ.jailHost.on && id !== "escape") CBZ.jailHost.leave();
    const hosted = !!(CBZ.jailHost && CBZ.jailHost.on);
    // "gungame" is only a real destination while modes/gungame.js registered
    // it (GUNGAME_V1) — otherwise the button falls back to escape, exactly
    // like the pre-mode stub did.
    g.mode = id === "survival" ? "survival"
      : (id === "city" ? "city"
      // sharksim is string-matched like survival, never registry-checked:
      // this file parses (and boot calls setMode) before modes/shark_sim.js
      // has had the chance to register its descriptor.
      : (id === "sharksim" ? "sharksim"
      : (id === "archipelago" ? "archipelago"
      : (id === "gungame" && CBZ.modes.gungame ? "gungame" : "escape"))));
    // leaving GUN GAME must scrub everything it borrowed: bots out of the
    // shared npc/bot lists, the prison cast un-hidden, rung weapons wiped.
    // Runs BEFORE the root-visibility lines below so they settle the final
    // look for the mode we are ENTERING.
    if (!look && prev === "gungame" && g.mode !== "gungame" && CBZ.gungameExit) { try { CBZ.gungameExit(); } catch (e) { console.error("[gungame exit]", e); } }
    // leaving the ARCHIPELAGO takes its islands, sea and crowd down before
    // the next mode stands its own (world/archipelago.js)
    if (!look && prev === "archipelago" && g.mode !== "archipelago" && CBZ.archipelagoExit) { try { CBZ.archipelagoExit(); } catch (e) { console.error("[archipelago exit]", e); } }
    if (g.mode !== "escape" && !look) showCast();
    // sharksim keeps the island HUD family: body carries BOTH mode-survival
    // (what hud.css keys the island chrome on) and its own mode-sharksim.
    document.body.classList.toggle("mode-survival", CBZ.islandModeOn(g.mode));
    document.body.classList.toggle("mode-sharksim", g.mode === "sharksim");
    document.body.classList.toggle("mode-archipelago", g.mode === "archipelago");
    document.body.classList.toggle("mode-city", g.mode === "city");
    document.body.classList.toggle("mode-gungame", g.mode === "gungame");
    if (CBZ.menu) CBZ.menu.sync(!look);
    if (CBZ.bootComplete && g.state === "title") refreshContinue(true);
    if (look) {
      if (CBZ.prisonRoot) CBZ.prisonRoot.visible = false;
      if (CBZ.surv && CBZ.surv.arena) CBZ.surv.arena.root.visible = false;
      if (CBZ.city && CBZ.city.arena) CBZ.city.arena.root.visible = false;
      if (CBZ.bootComplete) menuHold();                  // (nothing stands behind the picture: no frames)
      return;
    }
    stood = g.mode;
    const m = CBZ.modes[g.mode];
    if ((g.mode === "survival" || g.mode === "sharksim" || g.mode === "archipelago" || g.mode === "city" || g.mode === "gungame") && m && m.build) { try { yield* CBZ.stepped(m.build, m); } catch (e) { console.error("[mode build]", e); } }
    // GUN GAME borrows worlds it never builds: the prison stays visible when
    // its JAIL map is chosen, the disaster island when ISLAND is (the match
    // reset re-applies this per the picker; CBZ.gungameWorlds is the truth).
    const ggw = g.mode === "gungame" && CBZ.gungameWorlds ? CBZ.gungameWorlds() : null;
    // The prison is built the first time a mode shows it (core/prisonlazy.js).
    // Every caller that goes on to startRun() gets a built jail; a card or a black screen takes it a builder at a time.
    if (g.mode === "escape" || (ggw && ggw.jail)) {
      if (CBZ.bootComplete && CBZ.prisonSteps) yield* CBZ.prisonSteps(hosted); else if (CBZ.ensurePrison) CBZ.ensurePrison(hosted);
    }
    if (CBZ.prisonRoot) {
      CBZ.prisonRoot.visible = g.mode === "escape" || !!(ggw && ggw.jail);
      // batched on first show (core/batch.js); before the page's load event
      // the load pass does it, so only a later switch needs the nudge
      if (CBZ.prisonRoot.visible && CBZ.ensurePrisonBatched && document.readyState === "complete") yield* CBZ.stepped(CBZ.ensurePrisonBatched, null);
    }
    if (!CBZ.islandModeOn(g.mode) && CBZ.surv && CBZ.surv.arena) CBZ.surv.arena.root.visible = !!(ggw && ggw.island);
    if (g.mode !== "city" && CBZ.city && CBZ.city.arena) CBZ.city.arena.root.visible = hosted;
    // When entering Prison Escape from Gang City on mobile, shed heavy city
    // proxy/atlas/canvas/streamed GPU state so the prison never runs under
    // Gang City's peak memory footprint (returning to city restores cleanly).
    if (!hosted && CBZ.isMobileDevice && prev === "city" && g.mode === "escape") {
      try { if (CBZ.cityStreamParkAllForEscape) CBZ.cityStreamParkAllForEscape(); } catch (e) {}
      try { if (CBZ.carInstances && CBZ.carInstances.releaseAll) CBZ.carInstances.releaseAll(); } catch (e) {}
      try { if (CBZ.pedInstance && CBZ.pedInstance.teardown) CBZ.pedInstance.teardown(); } catch (e) {}
      try { if (CBZ.texFreeSweepNow) CBZ.texFreeSweepNow(); } catch (e) {}
      try { if (CBZ.lookTex && CBZ.lookTex.sweep) CBZ.lookTex.sweep(); } catch (e) {}
    }
    // leaving city cleanly cancels any in-progress WASTED/spectate state so the
    // kill-cam HUD + global respawn listeners can't leak into another mode.
    if (g.mode !== "city" && CBZ.cityDeathReset) CBZ.cityDeathReset();
  });
  CBZ.setMode = setMode;

  // (a build that can stop, config.js CBZ.steps: inside the mode's own reset)
  const resetGame = CBZ.steps(function* () {
    if (CBZ.bootStep) CBZ.bootStep("boot:reset");
    CBZ.hitstop = 0;
    CBZ.slowmo = 0;
    const mode = g.mode === "survival" ? "survival" : (g.mode === "sharksim" ? "sharksim" : (g.mode === "archipelago" ? "archipelago" : (g.mode === "city" ? "city" : (g.mode === "gungame" ? "gungame" : "escape"))));
    showCast();
    if (CBZ.clearGore) CBZ.clearGore();   // wipe blood/gibs from the prior match
    g.detection = 0; g.invuln = 0; g.elapsed = 0;
    document.body.classList.toggle("mode-survival", CBZ.islandModeOn(mode));
    document.body.classList.toggle("mode-sharksim", mode === "sharksim");
    document.body.classList.toggle("mode-archipelago", mode === "archipelago");
    document.body.classList.toggle("mode-city", mode === "city");
    document.body.classList.toggle("mode-gungame", mode === "gungame");
    if (mode === "escape") {
    const role = g.role === "cop" ? "cop" : "inmate";
    g.cigs = 0; g.caughtCount = 0; g.trades = 0; g.hasKey = false;
    g.strikeHeatFloor = 0; g.cellWatch = false;   // three-strikes arc (systems/capture.js)
    // ---- THE SENTENCE (games/jail.js -> systems/capture.js) ----
    // A prison run that STARTED with an arrest carries a stretch to serve; a
    // plain "escape again" carries none and is the pure escape game it always
    // was. The handoff is a consumed pair, never a second sentence formula:
    // games/jail.js's transport stamps _jailSentenceIn/_jailBailIn, this reset
    // takes them exactly once, and capture.js runs the clock down.
    g.jailSentence = (g._jailSentenceIn | 0) || 0;
    g.jailBail = (g._jailBailIn | 0) || 0;
    g._jailSentenceIn = 0; g._jailBailIn = 0;
    g.jailServed = 0;
    g.complaints = 0; g.role = role;
    g.gangStanding = [0, 0];
    g.gangDebt = [0, 0];
    g.gangProtection = [0, 0];
    g.gangJob = null;
    g.lowProfileT = 0;
    g.racketProtectionT = 0; g.racketDebt = 0; g.racketStanding = 0;
    g.blockRumor = null; g.watcherDirectorT = 0; g.watcherLast = null; g.gossipHuddleT = 0; g.gangTierT = [0, 0]; g.debtDemandT = null;

    g.witnessReportT = 0; g.snitchReports = 0; g.lastKnown = null; g.caseSearchCD = 0;
    g.caseFile = { heat: 0, reports: [], lastSource: "", lastType: "", corrupt: 0 };
    // g.snitchIntelT is GONE (2026-08-04). It was a 30-second countdown whose
    // only reader was a #gangHud chip; the fact it stood in for — WHICH inmate
    // you have made as a rat — lives on the actor as `snitchKnown` now
    // (entities/ai.js, JAIL_SNITCH_KNOWLEDGE) and is reset with the roster.
    g.inventory = {}; g.koLog = {}; g.stealsDone = 0;
    g.kos = 0; g.deaths = 0; g.gossipNoticeT = 0; g.gangNoticeT = 0;
    if (CBZ.econ.reseed) CBZ.econ.reseed();   // fresh prison every run (no identical carnage)
    el.cigText.textContent = "0";
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory(role);
    // THE OFFICER'S BELT: sidearm + taser (above) and the duty torch, so the
    // bar shows a light for the night rounds. Cuffs and the pat-down are the
    // card's verbs on the man himself; the doors know the badge (role checks).
    if (role === "cop") g.inventory["Guard Torch"] = 1;
    CBZ.refreshInventory();
    el.bar.style.width = "0%";
    CBZ.setObjective("");   // nobody tells you the way out (owner, 2026-09-28); an officer has a sergeant (systems/prisonshift.js)

    const spawn = role === "cop" ? CBZ.COP_SPAWN : CBZ.SPAWN;
    player.pos.copy(spawn); player.vy = 0; player.grounded = true;
    player.hp = 100; player.dead = false; player.ko = 0;
    player.stun = 0; player.subdue = 0; player.gang = null; player.captureState = "normal"; player.captureT = 0;
    // Escape has no stamina updater of its own. Always start it full so a
    // depleted city/survival save cannot leak into jail, while physics also
    // treats jail sprint as unlimited for the duration of the run.
    player.stamina = (CBZ.SURV && CBZ.SURV.staminaMax) || 100;
    player.sprint = false; player.crouch = false;
    if (CBZ.applyPlayerRole) CBZ.applyPlayerRole(role);
    if (player._bandMesh) player._bandMesh.visible = false; // drop gang colours
    if (playerChar.cuffed) playerChar.cuffed = false;
    playerChar.group.position.copy(spawn);
    playerChar.group.rotation.x = 0; playerChar.group.rotation.z = 0;   // a ragdolled death leaves the group at any angle
    cam.yaw = 0; cam.pitch = CBZ.CAM_DEFAULT_PITCH || 0.28;
    if (CBZ.resetZoom) CBZ.resetZoom();
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
    if (CBZ.killstreakReset) CBZ.killstreakReset();

    const keycard = CBZ.keycard;   // built with the prison (core/prisonlazy.js)
    keycard.collected = false; keycard.group.visible = true;
    keycard.group.scale.setScalar(1); keycard.ring.visible = true;
    if (CBZ.escapePlan) CBZ.escapePlan.reset();   // grate welded, nothing carried over (systems/escapeplan.js)

    CBZ.coins.forEach((c) => {
      c.collected = false; c.anim = 0; c.group.visible = true;
      c.group.scale.setScalar(1); c.group.position.y = c.baseY;
      if (c.ring) c.ring.visible = true;
    });

    if (CBZ.door && CBZ.door.reset) CBZ.door.reset(); else CBZ.closeDoor();

    // reset the armory door (world/gunroom.js owns how: it swings now)
    if (CBZ.armory) {
      const a = CBZ.armory;
      if (a.reset) a.reset();
      if (a.resetSlots) a.resetSlots();
    }

    CBZ.guards.forEach((gd) => {
      gd.wi = 0; gd.alert = 0; gd.bribed = 0; gd.ko = 0; gd.dead = false; gd.hp = null; gd.rep = 0; gd.quest = null; gd.investigate = null; gd.state = "patrol";
      // radio-window + gunpoint state (detection.js / intimidate.js): a new
      // run unties every screw and forgets every call, landed or pending.
      gd.tied = false; gd.radioT = null; gd._radioed = false; gd.intimidMode = null; gd.intimidT = 0; gd.poseHandsUp = false; gd._gunpointCD = 0;
      if (gd.char) gd.char.handsUp = false;
      gd.group.position.copy(gd.start); gd.group.rotation.z = 0; gd.flashlightOn = false; gd.flashlightReason = ""; gd.wedge.visible = false;
    });
    CBZ.npcs.forEach((n) => {
      n.bribed = 0; n.ko = 0; n.rep = 0; n.quest = null; n._loot = 0;
      n.group.rotation.z = 0;
    });
    if (CBZ.aiReset) CBZ.aiReset();
    if (CBZ.resetCrowd) CBZ.resetCrowd();
    
    // reset breaker box and security cameras
    if (CBZ.breaker) {
      const b = CBZ.breaker;
      b.sabotaged = false;
      b.timer = 0;
      b.light.material.color.setHex(0x39ff88);
      b.light.material.emissive.setHex(0x14c258);
      if (CBZ.ceilingLamp) {
        CBZ.ceilingLamp.material.color.setHex(0xffe9a8);
        CBZ.ceilingLamp.material.emissive.setHex(0xffcf66);
      }
    }
    if (CBZ.resetCameras) CBZ.resetCameras();
    } // end escape-only reset

    const m = CBZ.modes[mode];
    if (m && m.reset) { try { yield* CBZ.stepped(m.reset, m, [g]); } catch (e) { console.error("[mode reset]", e); } }

    CBZ.hideHint();
  });

  function setText(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }

  function fillSurvResult(win) {
    const st = (CBZ.surv && CBZ.surv.stats) || { placement: 1, total: 1, disastersSurvived: 0 };
    const time = CBZ.fmtTime(g.elapsed);
    if (win) {
      // GUN GAME shares this card and relabels it (CBZ.gungameFillResult);
      // survival reclaims its own copy every time it fills — same discipline
      // styleLossCard() already applies to the loss card.
      const box = screens.survwin;
      const logo = box && box.querySelector(".logo");
      if (logo) logo.textContent = "VICTORY ROYALE";
      setText("swPlace", "#1"); setText("swTotal", "of " + st.total);
      setText("swTime", time); setText("swDis", st.disastersSurvived);
      const timeEl = document.getElementById("swTime"), disEl = document.getElementById("swDis");
      if (timeEl && timeEl.nextElementSibling) timeEl.nextElementSibling.textContent = "Survived";
      if (disEl && disEl.nextElementSibling) disEl.nextElementSibling.textContent = "Disasters";
      // OFF THE ISLAND ON THE BOAT is the other way this ends (modes/surv_evac.js)
      if (CBZ.survEvac) { CBZ.survEvac.wipe(box); if (g.mode === "survival") CBZ.survEvac.fill(box); }
    } else {
      setText("slPlace", "#" + (st.placement || 1)); setText("slTotal", "of " + st.total);
      setText("slTime", time); setText("slDis", st.disastersSurvived);
    }
  }

  // the #survlose card is the arena modes' loss card (survival, sharksim,
  // gungame each relabel it). The prison never shows it: its losses end on
  // #escEnd (systems/escapeend.js).
  function styleLossCard() {
    const box = screens.survlose;
    if (!box) return;
    const logo = box.querySelector(".logo");
    const sub = box.querySelector(".sub");
    const timeEl = document.getElementById("slTime");
    const disEl = document.getElementById("slDis");
    const againBtn = document.getElementById("loseAgainBtn");
    if (againBtn) againBtn.textContent = "Try Again";
    if (logo) logo.textContent = "ELIMINATED";
    if (sub && g.mode === "survival") sub.textContent = "";
    if (timeEl && timeEl.nextElementSibling) timeEl.nextElementSibling.textContent = "Survived";
    if (disEl && disEl.nextElementSibling) disEl.nextElementSibling.textContent = "Disasters";
  }

  function loseGame(reason) {
    if (g.state === "won" || g.state === "lost") return;
    // THE PRISON: a death, a transfer, the cop going down. One line on black
    // (systems/escapeend.js), no sting on top of the body hitting the floor.
    if (g.mode === "escape") {
      if (CBZ.jailHost && CBZ.jailHost.lost(reason)) return;
      setState("lost");
      ensureStreetsBtn(false);
      if (CBZ.escapeEnd) CBZ.escapeEnd.show("lost", reason);
      return;
    }
    setState("lost"); if (CBZ.sfx) CBZ.sfx("ko");
    // GUN GAME: a bot finished the ladder first — its own fill owns the card
    // (ladder standings, not disaster placement).
    if (g.mode === "gungame") { if (CBZ.gungameFillResult) CBZ.gungameFillResult(false); return; }
    // SHARK SIM: a dead shark has no battle-royale placement and survived no
    // disasters — modes/shark_sim.js fills the ladder run's own numbers. It is
    // also the ONLY card that mode has: shark sim cannot be won (see winGame).
    if (g.mode === "sharksim" && CBZ.sharkSimFillResult) { CBZ.sharkSimFillResult(); return; }
    fillSurvResult(false);
    styleLossCard();
  }
  CBZ.loseGame = loseGame;

  function winGame(reason, actor) {
    if (g.state === "won" || CBZ.cityJailCrossing && CBZ.cityJailCrossing()) return;   // (or he is on his way out already)
    if (CBZ.jailHost && CBZ.jailHost.on) { CBZ.jailHost.out(reason); return; }
    // BROUGHT HERE FROM GANG CITY, AND BROKE OUT: no end card. You come out
    // over the wall into the city you were taken from, in the jumpsuit, with
    // the manhunt on (city/prison_bridge.js cityJailBreakout).
    if (g.mode === "escape" && g.cityWorld && g._cityArrestRun && CBZ.cityJailBreakout) {
      if (CBZ.cityEvent) { try { CBZ.cityEvent("jail-escape", { respect: 4, panic: 2 }, { noWanted: true }); } catch (e) {} }
      if (CBZ.cityJailBreakout(reason)) return;
    }
    setState("won");
    // the prison ends quietly (systems/escapeend.js); the arenas keep their sting
    if (g.mode !== "escape" && CBZ.sfx) CBZ.sfx("win");
    // SHARK SIM CANNOT BE WON, so it is not handled here. It used to end the
    // run with a victory card the moment the megalodon ate an orca — taking
    // the sea away as the reward for reaching the top of the food chain. The
    // ladder ends at the megalodon and the game just keeps going now; the only
    // resolution is the shark dying (loseGame above). Nothing in that mode
    // reaches winGame: survival's own last-one-standing check is gated to
    // g.mode === "survival" precisely so a restocked beach can never hand the
    // shark an unearned win (modes/survival.js).
    if (g.mode === "survival") { fillSurvResult(true); if (CBZ.recordSurvWin) CBZ.recordSurvWin(); return; }
    // GUN GAME: the player landed the final rung's kill — the shared win card
    // shows the ladder result (gungame.js owns the fill).
    if (g.mode === "gungame") { if (CBZ.gungameFillResult) CBZ.gungameFillResult(true); return; }
    // paroled, or his time done: he went out by the front gate, and nobody is looking for him
    letOut = reason === "parole" || reason === "served";
    if (g.mode === "escape" && g.cityWorld && CBZ.cityEvent && !letOut) {
      CBZ.cityEvent("jail-escape", { respect: 4, panic: 2 }, { noWanted: true });
    }
    // THE END LINE is written BEFORE the escape is banked, so "a new best"
    // compares against the record this run was trying to beat.
    if (CBZ.escapeEnd) CBZ.escapeEnd.show("won", reason, actor);
    // BACK TO THE STREETS: if a city run exists, breaking out of jail can drop you
    // straight back into the open city as an ESCAPED CONVICT (3 star floor, harder
    // cops: wanted.js/mode.js read g.escapedConvict).
    ensureStreetsBtn(g.mode === "escape" && !!g.cityWorld);
    if (CBZ.recordWin && reason !== "parole") CBZ.recordWin();        // (let out is not an escape: no time to beat)
  }

  // lazily create (once) the "BACK TO THE STREETS" button on the prison's end
  // screen, right after Play Again, and show/hide it per call. Same look
  // (.btn) and same debounced wiring (bindButton) as the other buttons.
  let streetsBtn = null, letOut = false;
  function ensureStreetsBtn(show) {
    if (!streetsBtn) {
      const again = document.getElementById("escEndAgain");
      if (!again || !again.parentNode) return;
      streetsBtn = document.createElement("button");
      streetsBtn.id = "backToStreetsBtn";
      streetsBtn.className = again.className || "btn";
      streetsBtn.type = "button";
      streetsBtn.textContent = "Back to the Streets";
      again.parentNode.insertBefore(streetsBtn, again.nextSibling);
      bindButton("backToStreetsBtn", function () {
        g.escapedConvict = !letOut;
        g._breakoutJumpsuit = !letOut;              // out in the orange (city/mode.js)
        // YOU BROKE OUT — you did not walk out. The sentence dies with the wall
        // you went over, and your property stays in the precinct evidence
        // locker (city/wanted.js): only serving it or making bail opens that.
        g.jailSentence = 0; g._jailSentenceIn = 0; g._jailBailIn = 0;
        if (CBZ.arrestCount && !letOut) CBZ.arrestCount("escapes");
        // Human-facing button: the switch to CITY builds the world and the
        // start populates it — one presented operation, one meter, so this
        // path can never freeze the result screen with nothing on it.
        if (CBZ.bootComplete && bootMeterOn() && !bootBusy) {
          present("city", false, CBZ.steps(function* () { yield* setMode.steps("city"); yield* startRun.steps(); }));
        } else {
          setMode("city");
          if (CBZ.startRun) CBZ.startRun();
        }
      });
    }
    streetsBtn.classList.toggle("hidden", !show);
  }

  CBZ.setState = setState;
  CBZ.setRole = setRole;
  CBZ.resetGame = resetGame;
  CBZ.winGame = winGame;

  // ---- button wiring ----
  roleButtons.forEach((btn) => {
    btn.addEventListener("click", () => setRole(btn.dataset.role));
  });
  setRole(g.role || "inmate");
  // (the tiles are systems/title_library.js's; it calls presentModeSwitch)
  // A GUN GAME boot (?mode=, START_MODE or the remembered game) cannot be
  // answered yet: modes/gungame.js registers ~25 scripts later, and setMode
  // would normalise it to escape, pulling index.html's first-paint
  // body.mode-gungame back off and painting the prison card until then.
  // Leave it pending; gungame.js answers it the moment it registers, and
  // main.js falls back to escape if it never does (GUNGAME_V1 off).
  if (g.mode === "gungame" && !CBZ.modes.gungame) CBZ.gungameBootPending = true;
  else setMode(g.mode || "escape");

  // ---- CITY: character-origin picker (index.html #originSelect, city/
  // origins.js applies the pick at run-start). Selection just lives on
  // g.cityOrigin for the session — no persistence hook needed here; city/
  // origins.js reads it once per city reset and stamps its own choice onto
  // the world ledger the first time a character is actually started.
  const originButtons = Array.from(document.querySelectorAll(".origin-btn"));
  const planeWrap = document.getElementById("originPlaneWrap");
  const planeSelect = document.getElementById("originPlaneSelect");
  const boatWrap = document.getElementById("originBoatWrap");
  const boatSelect = document.getElementById("originBoatSelect");
  const rollLine = document.getElementById("originRollLine");

  // THE ROSTER IS THE REGISTRY, NOT A LITERAL. This used to read
  // `(id === "barfly" || id === "tenant") ? id : "exec"` — a hand-kept list of
  // exactly the three stories that existed the day it was written, which
  // silently swallowed every story added afterwards and dropped the player
  // back onto the exec. city/origins.js exports cityOriginNormalize() off its
  // OWN registry keys, so a tenth story is valid here the moment it registers.
  function normalize(id) {
    if (CBZ.cityOriginNormalize) return CBZ.cityOriginNormalize(id);
    // The title is usable before the full origin registry has streamed in.
    return originButtons.some(btn => btn.dataset.origin === id) ? id : "exec";
  }

  // THE AIRCRAFT SUB-SELECT — only the PILOT story opens in the air, so the
  // list only appears for it. Filled from CBZ.cityOriginPlanes(), which reads
  // the live registry militaryvehicles.js keeps; at the TITLE SCREEN the world
  // has not been built yet and that registry is empty, so we show the canonical
  // set as labels and let origins.js resolve a name to a real airframe at
  // run-start (it falls back to any flyable if the pick did not build).
  // These strings must match what the builders actually register as
  // `model.name` — strategic.js "B-2 SPIRIT"; Fort Brandt's NPC War units by
  // their manifest names (src/units/manifest.js: "F-35", "B-52", "AH-64
  // Apache", "UH-60 Black Hawk", "A400M"); island_airport.js "Airliner" /
  // "Private Jet". They are only the TITLE-SCREEN labels (the world is not
  // built yet); origins.js resolves the chosen name against the live registry
  // at run-start (loading Fort Brandt's fleet if the pick stands there) and
  // matches case-insensitively, so a drift here costs a fallback to another
  // airframe rather than a crash.
  const FALLBACK_PLANES = ["B-2 SPIRIT", "B-52", "F-35", "AV-8B Harrier II", "F-16 Fighting Falcon", "F-15 Eagle", "Rafale", "AH-64 Apache", "UH-60 Black Hawk", "A400M", "Airliner", "Private Jet"];

  // ONE SUB-SELECT, TWO STORIES. The pilot picks an airframe and the captain
  // picks a hull (owner, 2026-08-12: "captain like pilot should let me select
  // any boat in start menu"), and the strip of buttons, the active class, the
  // click binding and the "nothing chosen yet -> adopt what is highlighted"
  // rule are the same in both. Written once, so the second one cannot drift
  // from the first — the exact fault THE ROSTER IS THE REGISTRY note above
  // describes, one level up.
  //   rows: [{ id, label }]  ·  get(): current id  ·  set(id)
  function renderSub(host, rows, get, set) {
    if (!host) return;
    const chosen = get() || (rows[0] && rows[0].id) || null;
    host.innerHTML = "";
    rows.forEach((r) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "origin-plane-btn" + (r.id === chosen ? " active" : "");
      b.textContent = r.label || r.id;
      b.addEventListener("click", () => {
        set(r.id, true);
        Array.from(host.children).forEach((c) => c.classList.toggle("active", c === b));
      });
      host.appendChild(b);
    });
    if (chosen && !get()) set(chosen, false);
  }
  function renderPlanes() {
    // Always include the full built-in aircraft roster (military + civilian)
    // plus any additional live-registered airframes: returning to the title
    // screen after playing downtown leaves Fort Brandt's military fleet
    // unstreamed, so reading only live records dropped B-2 SPIRIT / F-35 / B-52.
    const live = CBZ.cityOriginPlanes ? CBZ.cityOriginPlanes() : [];
    const seen = new Set();
    const names = [];
    const pushName = (n) => {
      if (!n) return;
      const k = String(n).trim().toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      names.push(n);
    };
    for (let i = 0; i < FALLBACK_PLANES.length; i++) pushName(FALLBACK_PLANES[i]);
    for (let i = 0; i < live.length; i++) pushName(live[i].name);
    renderSub(planeSelect, names.map((n) => ({ id: n, label: n })),
      () => (CBZ.cityOriginPlane && CBZ.cityOriginPlane()) || null,
      (n, fromClick) => {
        if (CBZ.setCityOriginPlane) CBZ.setCityOriginPlane(n);
        if (fromClick) { g.cityOriginPlanePicked = true; refreshContinue(false); }
      });
  }
  // THE BOAT LIST IS ALREADY TRUE AT THE TITLE SCREEN, which is why there is
  // no FALLBACK_BOATS beside FALLBACK_PLANES: water_hulls.js registers its
  // fleet at parse time, so CBZ.cityOriginBoats() answers with real hulls and
  // real lengths before a world exists. cityOriginBoatKey() resolves the
  // default (the working trawler the Captain card describes), so the button
  // lit here is the boat city/captain.js will actually put you on.
  function renderBoats() {
    const rows = CBZ.cityOriginBoats ? CBZ.cityOriginBoats() : [];
    renderSub(boatSelect, rows,
      () => (CBZ.cityOriginBoatKey && CBZ.cityOriginBoatKey()) || null,
      (k) => { if (CBZ.setCityOriginBoat) CBZ.setCityOriginBoat(k); });
  }

  // `picked` = the player physically clicked a story card. origins.js has
  // always distinguished a real pick from a picker SYNC (its peekLedger sets
  // the active card from the save and its own comment says "picker sync only —
  // no 'picked' intent") — but the intent flag it describes was never actually
  // built, so origins.js could not tell "the player chose the Pilot" from "the
  // picker is showing the Pilot because that is who is on record". That is the
  // whole bug: choosing a story silently adopted your existing life instead of
  // starting one. CBZ.setCityOrigin (the sync path) passes nothing; only the
  // click handler below passes true.
  function setOrigin(id, picked) {
    g.cityOrigin = normalize(id);
    if (picked) {
      g.cityOriginPicked = true;
      if (g.cityOrigin !== "pilot") g.cityOriginPlanePicked = false;
      refreshContinue(false);
    }
    originButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.origin === g.cityOrigin));
    if (planeWrap) {
      const wantPlane = g.cityOrigin === "pilot";
      planeWrap.style.display = wantPlane ? "" : "none";
      if (wantPlane) {
        if (picked) g.cityOriginPlanePicked = true;
        renderPlanes();
      }
    }
    if (boatWrap) {
      const wantBoat = g.cityOrigin === "captain";
      boatWrap.style.display = wantBoat ? "" : "none";
      if (wantBoat) renderBoats();
    }
  }
  CBZ.setCityOrigin = setOrigin;
  originButtons.forEach((btn) => {
    // picking another character here is a GTA5-style SWITCH (city/origins.js
    // vaults the active character's ledger and activates this one) — never a
    // reset, so a plain click is all the intent we need.
    btn.addEventListener("click", () => {
      // RE-ROLL: clicking "Roll The Dice" while it is ALREADY selected rolls a
      // new life rather than doing nothing, so the player can shop for a start
      // they like. The roll is persisted by origins.js onto the character's
      // ledger, so it is only re-rollable until the run actually begins.
      if (btn.dataset.origin === "random" && g.cityOrigin === "random" && CBZ.cityOriginRoll) {
        const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
        const comp = CBZ.cityOriginRoll();
        if (w) w.originRoll = comp;
        if (rollLine && CBZ.cityOriginDescribe) rollLine.textContent = CBZ.cityOriginDescribe(comp);
        g.cityOriginPicked = true;
        return;
      }
      setOrigin(btn.dataset.origin, true);   // true = a REAL pick, not a sync
    });
  });
  setOrigin(g.cityOrigin || "exec");

  function bindButton(id, fn) {
    const btn = document.getElementById(id);
    if (!btn) return;
    let last = 0;
    const run = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      const t = performance.now();
      if (t - last < 180) return;
      last = t;
      fn(e);
    };
    btn.addEventListener("click", run);
    btn.addEventListener("pointerup", run);
  }

  const startRun = CBZ.steps(function* (enteringRoom) {
    // Never start on a partially-parsed game: the PLAY button exists in the
    // DOM long before the last script tag runs, and a start in that window
    // builds a fraction of the world (late-tag landmasses never register)
    // which main.js then stomps back to "title". main.js sets bootComplete
    // as the very first thing it does.
    if (!CBZ.bootComplete) return;
    if (looked) yield* setMode.steps(g.mode);            // (chosen on the menu: here it is built)
    /* INTO A ROOM (net/netui.js): the line is laid while the world is built. Only who he is
       there, host or guest, has to be known before the people are put into it. Refused, and
       he is back at the title with the world standing. */
    // An early welcome or refusal can arrive before the card's first paint.
    const room = g.mode === "city" && CBZ.net && (enteringRoom === true || CBZ.net.joining);
    if (MB.it) yield* menuRest(); else menuFree();
    // (the world only: the streets round him come once it is known where he stands, and not twice)
    if (room && !(CBZ.city && CBZ.city.built)) yield* CBZ.stepped(CBZ.modes.city.build, null);
    if (room) {
      for (const t = performance.now(); (CBZ.net.joining || !saveIn) && performance.now() - t < 20000;) {
        // The next step depends on a browser callback. End this build slice now.
        waitingForRoom = true;
        try { yield; } finally { waitingForRoom = false; }
      }
      if (!CBZ.net.active) { MB.state = "built"; setTimeout(menuTurn, 500); return; }
    }
    // Release title keyart bitmaps BEFORE buildCity/resetGame peak on mobile
    syncTitleArt(false);
    CBZ.initAudio(); yield* resetGame.steps(); setState("playing");
    screens.title.classList.add("hidden");
    // CITY origin intro: city/mode.js's reset() (just run inside resetGame())
    // already called CBZ.cityOriginApply and knows whether a fresh character's
    // one-time scripted opening scene is active this run. Same jail-style
    // cinematic (front reveal -> orbit -> FP push-in), armed exactly like
    // escape mode; a returning character (no intro) behaves as before —
    // CBZ.startIntro() still fires but camera.js's own FPS-already-active
    // check neutralizes it instantly (unchanged legacy behavior).
    const cityIntro = g.mode === "city" && CBZ.cityOriginIntroActive && CBZ.cityOriginIntroActive();
    const campaignEscapeTP = g.mode === "escape" && !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive());
    // Where the camera lands when the reveal ends is the hands' call
    // (systems/fpsmode.js CBZ.viewForHands): armed lands in first person,
    // empty-handed in third, in every mode — nothing to arm here.
    let introOpts = cityIntro && CBZ.cityOriginIntroOpts ? CBZ.cityOriginIntroOpts() : undefined;
    if (campaignEscapeTP) introOpts = Object.assign({}, introOpts || {}, { keepThirdPerson: true });
    // A normal CITY sandbox start is already placed and camera-initialized by
    // city/mode.js. Do not launch the generic prison/origin reveal and rely on
    // fpsmode to cancel it one frame later: that produced a visible far-camera
    // flash and made a direct test start feel like another forced intro. Real
    // authored origin scenes and explicit prison runs still use the cinematic.
    const plainCitySandbox = g.mode === "city" && !cityIntro && !campaignEscapeTP;
    // BROUGHT IN FROM GANG CITY (city/wanted.js's arrest cut): you fade up in
    // your cell as a new arrival, not on the prison's aerial opening.
    const arrestIntake = g.mode === "escape" && !!g._arrestIntake;
    g._arrestIntake = false;
    // a prison run that is NOT an arrest from Gang City is the plain escape game
    if (g.mode === "escape" && !arrestIntake) g._cityArrestRun = false;
    // GUN GAME opens on its own start (modes/gungame_match.js: the pistol made
    // ready, three lights, the horn), and stands you facing the way out. The
    // reveal took those three seconds over from outside your head, and turns the
    // look right round as it ends: the match began nose to the wall behind you.
    // THE PRISON'S OWN OPENING (systems/prisonstory.js): a man's first run comes in on the bus
    const broughtIn = g.mode === "escape" && !arrestIntake && !!(CBZ.prisonStory && CBZ.prisonStory.begin());
    if (!plainCitySandbox && !arrestIntake && !broughtIn && g.mode !== "gungame") CBZ.startIntro(introOpts);
    CBZ.requestLock();
  });
  CBZ.startRun = startRun;

  // =======================================================================
  //  BOOT SCREEN — CITY_BOOT_SCREEN
  // =======================================================================
  // Measured 2026-08-04 (tools/load-profile.mjs, desktop, no CPU throttle):
  // a CITY start is ONE synchronous 26-31 s main-thread task — buildCity plus
  // the 39 landmass builders that city/worldmap.js runs in a single unyielding
  // for-loop — followed by ~13 s more before the first frame, where three
  // compiles ~107 programs. Until that build is sliced (LOAD-NOTES.md has the
  // teardown and the plan) the tab is genuinely frozen, and with NOTHING
  // painted it reads as a hung page — which is exactly what a phone kills.
  //
  // This does not make the build one millisecond faster. It paints a REAL
  // progress meter first and hands the thread over only after that meter is
  // on screen, so the freeze happens behind a percentage that keeps counting.
  // The drawing and the arithmetic live in core/loadscreen.js (a worker thread
  // paints straight through a blocked main thread), the plan in systems/
  // bootprogress.js: checkpoints weighted by what each step actually cost on
  // THIS machine last run. They are the
  // `CBZ.bootStep(...)` calls in city/world.js, city/worldmap.js (one per
  // landmass builder) and city/mode.js.
  //
  // CBZ.startRun itself is UNTOUCHED and still fully synchronous: every tool,
  // probe and gate in tools/ calls it and asserts on the world immediately
  // after it returns. Only the human-facing buttons route through here.
  // `?cfg_CITY_BOOT_SCREEN=0` → the buttons call startRun() directly, as before.
  if (CBZ.CONFIG.CITY_BOOT_SCREEN == null) CBZ.CONFIG.CITY_BOOT_SCREEN = true;

  let bootBusy = false;

  function bootMeterOn() {
    return CBZ.CONFIG.CITY_BOOT_SCREEN !== false && CBZ.bootMeter && CBZ.CONFIG.BOOT_METER !== false;
  }

  // The tail of the load nobody could see: startRun() returns with the world
  // built but NOT drawn — the first frames compile ~107 shader programs and
  // block for seconds more (LOAD-NOTES.md: ~13 s). Hiding the card after two
  // frames handed the player a frozen game and called it loaded. Hold the
  // meter until frames are actually cheap (3 in a row under 90 ms), with a
  // hard 25 s cap so a genuinely slow GPU still gets its game back.
  function waitForCheapFrames(done) {
    // (three steps of the line: the first frame, the frames till they are cheap, the last look)
    let at = ""; const step = function (k) { if (k !== at && CBZ.bootStep) CBZ.bootStep(at = k); };
    step("boot:frame");
    /* NOTHING IS BEING DRAWN, SO THERE ARE NO FRAMES TO GET CHEAP. With
       ?cfg_RENDER_FRAMES=0 (core/loop.js) the page produces no frames at all,
       and requestAnimationFrame is scheduled against frame production — the
       tick below would simply never be called again and the card would sit
       there until its 25 s deadline, which cannot be reached either because
       reaching it also needs a callback. Hand over immediately instead. */
    if (CBZ.CONFIG.RENDER_FRAMES === false) { done(); return; }
    /* "CHEAP" WAS AN ABSOLUTE NUMBER, AND A PHONE NEVER REACHES IT. What this
       wait exists for is the first-draw work (programs compiled, geometry and
       textures uploaded). On the phone profile (4x CPU) Gang City's steady
       frame is over 90 ms, so the card sat to its 25 s cap every time:
       measured boot:frames = 26.7 s of a 64 s load, most of it the game
       already drawing at its normal rate behind the card. So the card also
       lets go once that work has visibly stopped: five frames in a row in
       which the renderer compiled no program and uploaded no geometry or
       texture. */
    // (?cfg_BOOT_CARD_V2=0: the old rule, for an A/B). Declared here, before
    // sig() and the deadline read it: inside tick() it was out of their scope
    // and the first sig() threw, so the card never closed.
    const V2 = CBZ.CONFIG.BOOT_CARD_V2 !== false;
    const info = CBZ.renderer && CBZ.renderer.info;
    /* WHAT "STILL" MEANS. It counted geometries too, and in the streamed city
       the geometry count never holds still: the crowd's rigs, the streamer's
       nearby jobs and the far cells it parks change it every frame for as
       long as you play (phone profile: 581 -> 740 over the first frames,
       still climbing when the card hit its cap). The first-draw cost the card
       hides is the PROGRAMS (a synchronous compile is the long frame) and the
       textures; a geometry upload is a few ms. So the card waits for those to
       stop, and on a phone or tablet a 15 s cap (the old 25 s was the whole
       wait every time, the game drawing behind the card). */
    const sig = function () {
      if (!info) return "";
      return (info.programs ? info.programs.length : 0) + "|" + (V2 ? "" : info.memory.geometries + "|") + info.memory.textures;
    };
    /* AS CHEAP AS THIS DEVICE GETS. A quarter-speed phone never draws a frame under 90 ms,
       and "still" never comes while core/fxwarm.js links its programs one by one in the
       background: such a phone would sit under the card to its cap. The first frames cost
       seconds and fall; three in a row within half as much again as the cheapest of the
       last eight are what play will be like, and the card goes. */
    const last8 = [];
    let cheap = 0, n = 0, prev = performance.now(), lastSig = sig(), still = 0;
    const cap = CBZ.isMobileDevice && V2 ? 15000 : 25000;
    let deadline = prev + cap;
    // THE FIRST FRAME COMES IN TURNS while the card is up (core/loop.js, CBZ.cardUp: 1
    // until it is whole, 2 after). None of them counts as a frame, and the cap runs from
    // the end of the last: it ran from the end of the build, a slow phone's first frame
    // alone was longer than that, and the card went up over two frames of five seconds
    // each. (A first frame that never comes: a minute, and the card goes.)
    CBZ.cardUp = 1;
    const first = prev + 60000;
    /* AND UNTIL WHAT IS IN VIEW CAN BE DRAWN. In play nothing waits for a program that is
       still with the driver: what needs it is left out (core/fxwarm.js, job 4), and on
       a phone that was half a person, or the ground. When all else is done and something
       in view is still left out, the world stands still behind the card (CBZ.cardStill,
       core/loop.js) until nothing is: CBZ.programsReady says how long at most. */
    let since = prev;
    CBZ.cardStill = false;
    // what is better made here than in the street (config.js CBZ.beforePlay): 60 ms of it
    // a frame, and no more than three seconds in all
    // (not into a room: somebody is there already, and may be shooting. The card goes when the
    // first picture is whole and all in it can be drawn; the rest is made when it is wanted.)
    const room = CBZ.net && CBZ.net.active;
    let left = CBZ.beforePlayStep && !room ? 1 : 0, spent = 0;
    // One full update and draw establishes the spawn. The map, portraits
    // and other preparation jobs can then yield to input independently of
    // frame production. Previously every 60 ms of preparation cost another
    // whole simulation and render, often hundreds of milliseconds on a phone.
    let warmStarted = false;
    function warmTurn() {
      if (!CBZ.cardWarming) return;
      const begin = performance.now();
      try {
        do { left = CBZ.beforePlayStep(); } while (left && performance.now() - begin < 32);
      } catch (e) { left = 0; console.error("[beforePlay]", e); }
      spent += performance.now() - begin;
      CBZ.warmCitySlice?.();
      if (left && spent < 3000 && CBZ.cardUp === 2 && g.state === "playing" && performance.now() < deadline) {
        setTimeout(warmTurn, 0);
      } else {
        CBZ.cardWarming = false;
        left = 0;
        prev = performance.now();
      }
    }
    let settle = 0, sn = 0, put = false;
    let most = 0, standBy = 0;
    (function tick() {
      const t = performance.now(), d = t - prev; prev = t;
      if (CBZ.cardUp === 1 && g.state === "playing" && t < first) { deadline = t + cap; since = t; lastSig = sig(); requestAnimationFrame(tick); return; }
      n++; if (at === "boot:frame") step("boot:frames");
      if (left && !warmStarted && g.mode === "city" && g.state === "playing" && CBZ.cardUp === 2) {
        warmStarted = CBZ.cardWarming = true;
        warmTurn();
      }
      if (CBZ.cardWarming) { requestAnimationFrame(tick); return; }
      cheap = d < 90 ? cheap + 1 : 0;
      last8.push(d); if (last8.length > 8) last8.shift();
      const calm = last8.length >= 3 && Math.max.apply(null, last8.slice(-3)) <= Math.min.apply(null, last8) * 1.5;
      const s = sig();
      still = (s === lastSig) ? still + 1 : 0; lastSig = s;
      if (left && spent < 3000) { do left = CBZ.beforePlayStep(); while (left && performance.now() - t < 60); prev = performance.now(); spent += prev - t; if (left && t < deadline) { requestAnimationFrame(tick); return; } }
      // (the people of the town are still coming in: city/peds.js)
      if (t < deadline && CBZ.citySpawnBusy && CBZ.citySpawnBusy()) { cheap = still = last8.length = 0; requestAnimationFrame(tick); return; }
      // (the President not yet at his desk: he was seen on his lawn, and then lifted off it. A little longer than the rest, at the most)
      const PO = CBZ.presidentOffice; if (PO && PO.starting && t < deadline + 30000 && PO.starting()) { cheap = still = last8.length = 0; requestAnimationFrame(tick); return; }
      // (and whoever stands near him has a body: it opened on the street and its crowd came in person by person. city/mob.js, city/streetlife.js, city/president_public.js)
      const stood = CBZ.mob ? CBZ.mob.bodies() : 0; if (stood > most) { most = stood; standBy = t + 30000; }      // (half a minute without anybody new is the limit, not half a minute: a slow phone makes them slowly)
      if (t < Math.max(deadline + 30000, standBy) && g.mode === "city" && g.state === "playing" && CBZ.cardWaits && CBZ.cardWaits.some(function (f) { return f(); })) { cheap = still = last8.length = 0; requestAnimationFrame(tick); return; }
      // Once the first few city pictures are up, link pending programs
      // without another complete simulation between batches. Run real frames
      // again before exposing controls, including on slower desktops.
      const city = V2 && g.mode === "city" && !room;
      if (CBZ.cardStill || settle || room && n >= 2 || city && n >= 3 || (cheap >= 3 && n >= 4) || (V2 && calm && n >= 5) || (info && (V2 ? still >= 4 && n >= 5 : still >= 5 && n >= 6)) || t > deadline) {
        if (g.state === "playing" && !(settle > 0) && CBZ.programsReady && !CBZ.programsReady(t - since)) { CBZ.cardStill = true; step("boot:look"); requestAnimationFrame(tick); return; }
        /* AND ITS FIRST SECOND. While everything stood still for the driver nothing was brought in; with the first steps after
           it the streets, the rooms and the people of a second came at once, five hundred buffers a picture, in eleven pictures
           of a tenth of a second and more, and he watched that (looks/r162, 0 to 1.2 s). Those steps are made here: till three
           of them run are cheap or as cheap as this device gets, two seconds at the most. Then the driver is asked once more. */
        if (g.state === "playing" && (CBZ.isMobileDevice || city || room) && settle >= 0) {
          if (CBZ.cardStill || !settle) { step("boot:look"); CBZ.cardStill = false; settle = t; sn = 0; last8.length = 0; cheap = 0; requestAnimationFrame(tick); return; }
          if (++sn < (CBZ.isMobileDevice ? 6 : 4) || !(cheap >= 3 && Math.max.apply(null, last8.slice(-3)) < 45 || sn >= 5 && calm) && t - settle < 2000) { requestAnimationFrame(tick); return; }
          settle = -1; requestAnimationFrame(tick); return;
        }
        // (and what was made for all this and lies on a shelf now is packed: core/heldpack.js put)
        if (!put && g.state === "playing" && CBZ.held && CBZ.held.put && !(put = CBZ.held.put(40))) { requestAnimationFrame(tick); return; }
        CBZ.cardUp = 0; CBZ.cardStill = false; if (CBZ.beforePlayDrop) CBZ.beforePlayDrop(); done(); return; }
      requestAnimationFrame(tick);
    })();
  }

  // One presented heavy operation: paint the card, hand the thread over only
  // once it is actually on screen (core/loadscreen.js shown(): a fraction of a
  // second, so the press still counts as his for pointer lock), hold it until
  // frames are cheap again.
  // `gate` (optional, a promise): waited out BEHIND the card before the work
  // runs: the city's shipped terrain bakes (core/bakecache.js CBZ.
  // bakeShipReady, capped), which the one synchronous build cannot use if
  // they land after it starts. Its wait is the meter's "boot:bakes" step.
  function present(mode, work, gate) {
    bootBusy = true;
    if (CBZ.sunForLife) CBZ.sunForLife(true);                            // (core/quality.js: does a phone's sun cast in this one)
    syncTitleArt(false);
    CBZ.bootMeter.show(mode);
    CBZ.loopHold = true;                                                 // (the title behind the card is not drawn any more: the card's picture gets those turns; run() lets go)
    const built = function () {
      waitForCheapFrames(function () {
        CBZ.bootMeter.finish(function () { bootBusy = false; });
      });
    };
    /* THE BUILD IN PIECES (config.js CBZ.steps). It was one task of 10 s in the city and 7
       in Frontier on a Mac, 49 and 34 at a quarter of its speed, and a phone may take a
       page that is silent for so long for a dead one. After every piece past a fifteenth
       of a second the browser has its turn (the card moves where no worker draws it, a
       touch is answered); the game's own loop stands still between them (core/loop.js
       loopHold: nothing walks through half a world). */
    const slice = CBZ.net && CBZ.net.joining && !CBZ.isMobileDevice ? 200 : 66;
    // it did not come up: that is said, with a way on. (It was the title again, without a word.)
    const failed = function () {
      if (g.state === "playing") { built(); return; }
      CBZ.loopHold = false; bootBusy = false; CBZ.bootMeter.fail({ back: function () { CBZ.bootMeter.hide(); setState("title"); } });
    };
    const run = function () {
      if (!work.steps) { MB.hold = false; CBZ.loopHold = false; try { work(); } catch (e) { failed(); throw e; } built(); return; }
      const it = work.steps(), door = typeof MessageChannel === "function" ? new MessageChannel() : null;
      const again = door ? function () { door.port2.postMessage(0); } : function () { setTimeout(turn, 0); };
      const over = function () { CBZ.loopHold = false; if (door) door.port1.close(); built(); };
      const turn = function () {
        const t0 = performance.now();
        try {
          do {
            if (it.next().done) { over(); return; }
            if (waitingForRoom) { setTimeout(turn, 4); return; }
          } while (performance.now() - t0 < (CBZ.net && CBZ.net.joining ? 24 : slice));
        }
        catch (e) { if (door) door.port1.close(); CBZ.loopHold = false; failed(); throw e; }
        again();
      };
      if (door) door.port1.onmessage = turn;
      MB.hold = false; CBZ.loopHold = true;              // (the card's now, no longer the menu's)
      turn();
    };
    // (into a room: the message comes after the picture this frame makes, which has the card in it)
    if (CBZ.net && CBZ.net.joining && !gate) { requestAnimationFrame(function () { const d = new MessageChannel(); d.port1.onmessage = function () { d.port1.close(); run(); }; d.port2.postMessage(0); }); return; }
    // (the build may take the thread for good: not before the card's picture is on the screen)
    CBZ.loadScreen.shown(function () {
      if (!gate) { run(); return; }
      if (CBZ.bootStep) CBZ.bootStep("boot:bakes");
      Promise.resolve(gate).then(run, run);
    });
  }
  // an unbuilt city's gate: its shipped terrain bakes
  function cityBakesGate() {
    return CBZ.bakeShipReady && !(CBZ.city && CBZ.city.built) ? CBZ.bakeShipReady() : null;
  }

  /* THE WORLD IS BUILT WHILE HE READS THE MENU. The build comes in pieces (config.js
     CBZ.steps), and the first half minute on this page is a man choosing who he will be.
     So it begins when the page has come to rest, and goes on whenever he does: nothing of
     it runs while a finger is on the glass or was there a quarter of a second ago, nor
     while the page is out of sight. PLAY takes over what is left, behind the card. What it
     builds is the world for the choice that stands there (the last life, or the default);
     another choice finds it built all the same and its own corner is streamed in, as for
     every second life. When it stands, the graphics driver gets its programs, a few at a
     time. The game's loop stands still for as long as there is half a world.
       ?cfg_MENU_BUILD=0 off      CBZ.menuBuild() what it has done, the longest pieces first */
  if (CBZ.CONFIG.MENU_BUILD == null) CBZ.CONFIG.MENU_BUILD = true;
  const QUIET = 250, PIECE = 8;
  CBZ.menuBuild = function () { return { state: MB.state, step: MB.step, ms: Math.round(MB.ms), pieces: MB.pieces, began: MB.began, built: MB.built, linked: MB.linked, dressed: MB.dressed || 0, looked: MB.looked || 0, long: MB.long.slice() }; };
  ["pointerdown", "touchstart", "mousedown"].forEach(function (k) { addEventListener(k, function () { MB.down = true; MB.touched = performance.now(); }, { capture: true, passive: true }); });
  ["pointerup", "pointercancel", "touchend", "touchcancel", "mouseup"].forEach(function (k) { addEventListener(k, function () { MB.down = false; MB.touched = performance.now(); }, { capture: true, passive: true }); });
  ["wheel", "scroll", "keydown"].forEach(function (k) { addEventListener(k, function () { MB.touched = performance.now(); }, { capture: true, passive: true }); });
  function menuOn() {
    return CBZ.CONFIG.MENU_BUILD !== false && CBZ.CONFIG.RENDER_FRAMES !== false && CBZ.bootComplete && !bootBusy && g.state === "title" && g.mode === "city" &&
      (!CBZ.menu || CBZ.menu.sure()) && bootMeterOn() && CBZ.modes && CBZ.modes.city && CBZ.modes.city.early && !padThere();
  }
  // (a gamepad's button is read by the loop that would stand still)
  function padThere() { if (CBZ.menu && CBZ.menu.pad) return false; try { const L = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < L.length; i++) if (L[i]) return true; } catch (e) {} return false; }
  function menuQuiet() { return !MB.down && !document.hidden && performance.now() - MB.touched > QUIET; }
  function piece(what, d) {
    MB.ms += d; MB.pieces++;
    if (d > 40) { MB.long.push([Math.round(d), what]); MB.long.sort(function (x, y) { return y[0] - x[0]; }); if (MB.long.length > 40) MB.long.length = 40; }
  }
  // small ones one after the other, until a turn has had its few milliseconds. true: no more
  function several(what, f) {
    const t0 = performance.now();
    for (let b = t0; ;) { let over = true; try { over = f(); } catch (e) { console.error("[menu build] " + what, e); } const n = performance.now(); piece(what, n - b); b = n; if (over) return true; if (n - t0 >= PIECE) return false; }
  }
  function menuStep() {
    const b = performance.now(); let done = true;
    try { done = MB.it.next().done; } catch (e) { MB.it = null; MB.state = "failed"; menuFree(); console.error("[menu build]", e); return; }
    piece(MB.step || "people", performance.now() - b);
    if (done) { MB.it = null; MB.state = "built"; MB.built = Math.round(performance.now()); }
  }
  function menuTurn() {
    if (MB.state === "building") {
      if (!MB.it) return;
      if (!menuOn() || !menuQuiet()) { if (padThere()) menuFree(); setTimeout(menuTurn, 60); return; }
      menuHold();
      const t0 = performance.now();
      do menuStep(); while (MB.it && performance.now() - t0 < PIECE);
      setTimeout(menuTurn, 4);
      return;
    }
    if (MB.state !== "built" && MB.state !== "ready" || g.state !== "title") return;
    if (heldCity) { if (padThere()) menuFree(); return; }
    if (!menuOn()) { if (padThere() || g.mode !== "city" && !looked) menuFree(); setTimeout(menuTurn, 500); return; }
    menuHold();
    if (MB.state === "ready") {
      // (somebody else is chosen now, who begins elsewhere: that corner too)
      const C = CBZ.city;
      if (C && C.startMoved && menuQuiet() && C.startMoved()) { MB.it = C.goThere(); MB.step = "elsewhere"; MB.look = undefined; MB.state = "building"; setTimeout(menuTurn, 16); }
      else setTimeout(menuTurn, 500);
      return;
    }
    if (!menuQuiet()) { setTimeout(menuTurn, 120); return; }
    /* (a computer's sound takes a third of a second to open, and it did so inside the press on
       PLAY; it waits, silent, for that press now. An iPhone wants to be asked in the press.) */
    if (MB.sound === undefined) { MB.sound = !CBZ.isMobileDevice && !!CBZ.initAudio; if (MB.sound) { const b = performance.now(); try { CBZ.initAudio(); } catch (e) {} piece("sound", performance.now() - b); setTimeout(menuTurn, 16); return; } }
    // (what the card would make before the first step, config.js CBZ.beforePlay: here there is time)
    if (CBZ.beforePlayStep && !MB.shelf) { several("shelf", function () { if (!CBZ.beforePlayStep()) MB.shelf = true; return MB.shelf; }); setTimeout(menuTurn, 16); return; }
    const A = CBZ.city && CBZ.city.arena, link = !!(CBZ.programsAhead && CBZ.programsAhead(A && A.root));
    // (the first people's clothes are cut meanwhile: city/outfits.js cityDressRehearsal)
    if (MB.cast === undefined) MB.cast = CBZ.cityDressRehearsal ? CBZ.cityDressRehearsal() : null;
    if (MB.cast) { if (several("dress", function () { return MB.cast.next().done; })) { MB.cast = null; MB.dressed = Math.round(performance.now()); } }
    // (then the start is drawn once, unseen: city/mode.js lookRound)
    if (!link && !MB.cast) {
      if (MB.look === undefined) MB.look = CBZ.city && CBZ.city.lookRound ? CBZ.city.lookRound() : null;
      if (MB.look) { const b = performance.now(); if (MB.look.next().done) { MB.look = null; MB.looked = Math.round(performance.now()); } piece("look", performance.now() - b); }
    }
    if (link || MB.cast || MB.look) setTimeout(menuTurn, 16);              // (a program a turn is taken over from the driver: at sixty a second)
    else { MB.state = "ready"; MB.linked = Math.round(performance.now()); setTimeout(menuTurn, 500); }
  }
  function cityStartReady() {
    const save = CBZ.cityWorldStoreReady?.(6000);
    return Promise.all([save, cityBakesGate()]).then(() => {
      if (g.mode === "city" && g.state === "title") refreshContinue(true);
    });
  }
  function menuBegin() {
    if (MB.state !== "off" || !CBZ.modes) return;
    if (!menuOn() || CBZ.city && CBZ.city.built) { if (g.state === "title" && !(CBZ.city && CBZ.city.built)) setTimeout(menuBegin, 1000); return; }
    MB.state = "waiting";
    // (the player's own save says where he begins, the shipped ground spares half the work)
    cityStartReady().then(function () {
      if (MB.state !== "waiting") return;
      if (!menuOn() || CBZ.city && CBZ.city.built) { MB.state = "off"; setTimeout(menuBegin, 1000); return; }
      MB.it = CBZ.modes.city.early(); MB.state = "building"; MB.began = Math.round(performance.now());
      menuTurn();
    });
  }
  if (CBZ.bootStep) { const f = CBZ.bootStep; CBZ.bootStep = function (k) { MB.step = k || "terrain"; return f.apply(this, arguments); }; }
  // Start the independent store read and the existing incremental city build
  // as soon as registrations finish. Artwork and other subresources may
  // finish later. An immediate press takes over the same in-flight work.
  function menuReady() {
    if (g.mode === "city" && !CBZ.menu?.many && !CBZ.presGame?.on) {
      CBZ.cityWorldStoreReady?.(0).then(() => {
        if (!bootBusy && g.state === "title") refreshContinue(true);
      });
      setTimeout(menuBegin, 0);
    } else setTimeout(menuBegin, 1200);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", menuReady, {once:true});
  else setTimeout(menuReady, 0);
  /* Nothing of a world shows through the menu's picture. Whatever stands
     behind it (the jail, of a page that opened on it) is drawn for a few
     seconds, which makes the graphics driver's programs, and then no more:
     a phone lying on its menu stays cold. PLAY lets it go. */
  addEventListener("load", function () { setTimeout(function () { if (CBZ.menu && CBZ.menu.many && CBZ.bootComplete && g.state === "title" && !bootBusy && !padThere()) menuHold(); }, 4000); });

  // a tile on the menu (systems/title_library.js): see CHOOSING A GAME above
  function presentModeSwitch(id) {
    if (bootBusy || g.state === "playing" || g.state === "paused") return false;
    // (Gun Game before its script is in: it answers for itself when it is, modes/gungame.js)
    CBZ.gungameBootPending = id === "gungame" && !CBZ.modes.gungame && !CBZ.bootComplete;
    if (CBZ.gungameBootPending) { g.mode = id; return true; }
    looking = true;
    try { setMode(id); } finally { looking = false; }
    return true;
  }
  CBZ.presentModeSwitch = presentModeSwitch;

  // The presented start: paint, then build. Same guards as startRun so a tap
  // during boot still can't build a half-registered world.
  function startRunPresented() {
    if (sameCity()) {
      CBZ.initAudio();
      setState("playing");
      CBZ.requestLock();
      return;
    }
    startPresented(g.mode, startRun);
  }
  // into a room (net/netui.js), from whatever game stands on this page
  /* (somebody waits there: neither the shipped ground nor the save is waited for before the
     building begins. The ground is used if it comes in time, the save is in before he is put
     into the world: startRun) */
  let saveIn = true, waitingForRoom = false;
  CBZ.enterRoom = function () { startPresented("city", CBZ.steps(function* () { if (g.mode !== "city") yield* setMode.steps("city"); yield* startRun.steps(true); }), true); };
  function startPresented(mode, run, now) {
    if (!CBZ.bootComplete || bootBusy || mode === "city" && g._citySaveBlocked) return;
    heldCity = null;
    // THE PERMISSIONS ARE TAKEN INSIDE THE TAP. Everything below defers the
    // start (two frames for the meter, the save store, a 30 s build), and
    // iOS Safari only opens an AudioContext, and a browser only grants
    // pointer lock, while the user's gesture is still live. So both are
    // asked for here, synchronously, before anything waits; startRun's own
    // calls afterwards are then no-ops (a running context, a held lock).
    if (CBZ.initAudio) { try { CBZ.initAudio(); } catch (e) {} }
    if (CBZ.requestLock) { try { CBZ.requestLock(); } catch (e) {} }
    // A CITY RUN STARTS ON THE REAL SAVE. sqlite comes up asynchronously
    // (seconds on an iPad: the OPFS worker and the wasm), and a Play pressed
    // before it settled ran on the stale localStorage mirror (city/
    // worldstate.js cityWorldStoreReady). Wait for it, capped, then start.
    // The Isles save to the same ledger (world/isles_save.js): the same wait.
    // An unbuilt city also waits for its shipped terrain bakes (core/
    // bakecache.js, capped), behind the card when there is one: the build is
    // one synchronous task and a file that lands after it starts cannot help.
    if ((mode === "city" || mode === "archipelago") && CBZ.cityWorldStoreReady) {
      if (now && bootMeterOn()) {
        saveIn = false; const got = function () { saveIn = true; }; CBZ.cityWorldStoreReady(6000).then(got, got);
        present(mode, run); return;
      }
      // (both are waited for behind the card: PLAY answers when it is pressed, not when the save is in)
      const gate = mode === "city" ? cityStartReady() : CBZ.cityWorldStoreReady(6000);
      if (bootMeterOn()) { present(mode, run, gate); return; }
      bootBusy = true; const go = function () { bootBusy = false; run(); }; gate.then(go, go);
      return;
    }
    if (!bootMeterOn()) { run(); return; }
    present(mode, run);
  }
  CBZ.startRunPresented = startRunPresented;

  bindButton("playBtn", startRunPresented);
  bindButton("resumeBtn", resumeGame);
  bindButton("escEndAgain", startRunPresented);
  // survival result screens
  bindButton("survAgainBtn", startRunPresented);
  bindButton("loseAgainBtn", startRunPresented);
  bindButton("survMenuBtn", () => setState("title"));
  bindButton("loseMenuBtn", () => setState("title"));
  CBZ.canvas.addEventListener("click", () => {
    if (CBZ.surv && CBZ.surv.spectating) return;
    if (CBZ.pauseUp) resumeGame();
    else if (g.state === "playing") CBZ.requestLock();
  });

  /* ---- RESUME — THE STATE FLIPS FIRST, THE MOUSE FOLLOWS ------------------
     The pause card used to have exactly one way out: CBZ.requestLock(), and
     nothing else. The state only came back to "playing" when the browser
     GRANTED pointer lock and camera.js's pointerlockchange handler noticed.
     Chrome refuses that request in the common cases — for about a second
     after the Escape that exited the lock, on any call without a fresh user
     activation (Escape itself is the one key that never counts as one), on
     a touch screen where requestLock() returns before asking, after a GL
     context restore (systems/glcontext.js "Tap to continue") — and a refused
     request fires pointerlockerror, which nobody listened to. Every refusal
     was a pause card that would not go away: Resume clicked, nothing.

     Now resuming is a state change and the lock is a best-effort follow-up.
     If the lock is refused the world is running with a free cursor, the small
     hint below says so, and the next click on the canvas or key press (both
     are user activations) retries it. Escape on the pause card resumes too,
     the way every other game does it; opening Settings is its own button. */
  let lastLockTry = 0;
  function resumeGame() {
    if (!CBZ.pauseUp || CBZ.settingsOpen) return false;
    setState("playing");
    lastLockTry = performance.now();
    CBZ.requestLock();
    return true;
  }
  CBZ.resumeGame = resumeGame;

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat) return;
    if (!CBZ.pauseUp || CBZ.settingsOpen) return;
    // The Escape that exits pointer lock is swallowed by the browser and never
    // reaches the page, so the pause it caused cannot bounce here — but a fast
    // double-tap on a browser that does deliver it must not un-pause instantly.
    if (performance.now() - pausedAt < 300) return;
    e.preventDefault();
    resumeGame();
  });

  // A refused lock heals on the next real input. mousedown on the canvas
  // already retries (above); a key press is a user activation too, so the
  // first W after a refused resume takes the mouse back without a click.
  document.addEventListener("keydown", (e) => {
    if (CBZ.touchMode || g.state !== "playing" || CBZ.pauseUp || cam.locked) return;
    if (e.key === "Escape" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (CBZ.settingsOpen || CBZ.cityMenuOpen || CBZ.invOpen || (CBZ.fullMap && CBZ.fullMap.active)) return;
    if (CBZ.surv && CBZ.surv.spectating) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    const t = performance.now();
    if (t - lastLockTry < 900) return;
    lastLockTry = t;
    CBZ.requestLock();
  });

  // The hint: playing, desktop, no menu, no lock → "Click to capture the mouse".
  // Shown only after a resume or a refused request, never at a fresh start (the
  // title→game transition has its own click), and cleared on the lock event.
  let lockHint = null, lockHintT = 0;
  function showLockHint(on) {
    if (on && !lockHint) {
      lockHint = document.createElement("div");
      lockHint.id = "lockHint";
      lockHint.textContent = "Click to capture the mouse";
      lockHint.style.cssText = "position:fixed;left:18px;top:20px;z-index:40;padding:7px 10px;" +
        "border-radius:10px;background:rgba(9,14,24,.82);color:#e6ecf5;font:600 14px/1.3 Fredoka,system-ui,sans-serif;" +
        "pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.4)";
      document.body.appendChild(lockHint);
    }
    if (lockHint) lockHint.style.display = on ? "block" : "none";
  }
  function lockHintWanted() {
    return !CBZ.touchMode && g.state === "playing" && !CBZ.pauseUp && !cam.locked && !CBZ.settingsOpen && !CBZ.cityMenuOpen &&
      !CBZ.invOpen && !(CBZ.fullMap && CBZ.fullMap.active) && !(CBZ.surv && CBZ.surv.spectating) &&
      !(CBZ.cityCam && CBZ.cityCam.death) && !g.busted && !(CBZ.player && CBZ.player.dead);
  }
  document.addEventListener("pointerlockerror", () => { lockHintT = performance.now() + 250; });
  document.addEventListener("pointerlockchange", () => { if (document.pointerLockElement === CBZ.canvas) showLockHint(false); });
  CBZ.onAlways(99.7, function () {
    if (!lockHintT) return;
    if (performance.now() < lockHintT) return;
    const want = performance.now() < lockHintT + 3300 && lockHintWanted();
    showLockHint(want);
    if (!want) lockHintT = 0;
  });
})();

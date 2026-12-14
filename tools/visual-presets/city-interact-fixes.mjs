/*
  city-interact-fixes.mjs — visual + quantitative before/after verification for
  all four Gang City fixes in one report:

    01 · trunk-person-coexist   Standing at a car trunk as a person walks up:
                                BOTH [E] Open pill AND person's [I/J/HOLD E]
                                card must show, non-overlapping, with [E] owned
                                by the trunk.
    02 · trunk-open-and-grab    Tap [E] opens the trunk lid while looking at
                                the person, then Hold [E] grabs the person
                                standing right beside it.
    03 · medic-killed-collapse  A real EMS paramedic shot dead collapses onto
                                the pavement via bodyFall instead of freezing
                                upright like a statue (plus real interact/grab
                                on medics & shopkeepers).
    04 · gunpoint-no-role-tag   Pointing a gun at someone no longer pops up the
                                floating overhead role pill (#cityAimTag) over
                                their head.
    05 · store-shelf-prompt     In a retail store, taking an item off a shelf
                                anchors the [E] Take card right next to the
                                actual product instead of floating way up near
                                the ceiling / top of screen.
*/

const subjects = [
  {
    id: "trunk-person-coexist",
    label: "01 · Trunk + Person prompts coexist when person walks up",
    focus: "Standing behind the car trunk while a person stands right beside it (looking toward the person). BEFORE: person steals [E] or hides [HOLD E] Grab. AFTER: BOTH trunk [E] Open AND person [I/J/HOLD E] show clearly with zero overlap.",
  },
  {
    id: "trunk-open-and-grab",
    label: "02 · Tap [E] opens trunk, then Hold [E] grabs person",
    focus: "From the trunk with a person beside you: tap E opens the trunk lid (openT 0→1), then hold E (0.5s) grabs the person (personGrabbed 0→1) — both interact cleanly.",
  },
  {
    id: "medic-killed-collapse",
    label: "03 · Killed paramedic collapses onto pavement (not frozen standing)",
    focus: "A real paramedic from CBZ.cityMedics is shot dead and simulated for 1.5s. BEFORE: grapple.js skips CBZ.cityMedics, so the dead paramedic freezes straight upright like a statue (~1.8m head height). AFTER: paramedic collapses to the ground (~0.25-0.45m head height).",
  },
  {
    id: "gunpoint-no-role-tag",
    label: "04 · Pointing a gun at someone — no floating role over their head",
    focus: "Aiming a drawn pistol squarely at a civilian. BEFORE: floating overhead role pill (#cityAimTag) hovers above their head. AFTER: floating overhead role tag is gone cleanly.",
  },
  {
    id: "store-shelf-prompt",
    label: "05 · Store shelf [E] Take prompt sits right next to the item",
    focus: "Standing in front of an eye-level product on a retail store shelf (storegoods). BEFORE: missing `ay` adds +0.9m on top of shelf height, floating [E] Take way up near the top of the screen. AFTER: prompt hugs right beside the actual shelf product.",
  },
];

async function stageCityInteractFixes(input) {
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
  const round = (v, n) => {
    const k = Math.pow(10, n == null ? 2 : n);
    return Number.isFinite(Number(v)) ? Math.round(Number(v) * k) / k : 0;
  };

  let S = window.__cityFixSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
        document.querySelector('.mode-btn[data-mode="city"]'),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    document.querySelector('.mode-btn[data-mode="city"]').click();
    await wait(250);
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing";
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    try { if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts"; } catch (_) {}
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try {
      const h = document.getElementById("helpModal"); if (h) h.style.display = "none";
      const ch = document.getElementById("cityHelp"); if (ch) ch.style.display = "none";
      CBZ.cityMenuOpen = false;
    } catch (_) {}
    // Dismiss the "BUILDING THE WORLD" loader quickly so Plate 01 stays well inside CDP timeout
    await until(() => {
      const c = document.getElementById("bootload");
      return !c || c.style.display === "none" || !c.isConnected;
    }, 1500, 150);
    window.requestAnimationFrame = function () { return 0; };
    try {
      const c = document.getElementById("bootload");
      if (c) c.style.display = "none";
      if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide();
    } catch (_) {}
    await wait(150);
    for (let i = 0; i < 30; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60); }

    const P = CBZ.player;
    const model = CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName("Voltra Ion") : null;
    // Find a guaranteed wide-open asphalt street coordinate using a live traffic car
    // (avoids the starting building lobby overhang & sidewalk walls completely).
    let baseX = P.pos.x, baseZ = P.pos.z;
    for (const tc of (CBZ.cityCars || [])) {
      if (!tc || !tc.ai || !tc.pos) continue;
      if (Math.hypot(tc.pos.x - P.pos.x, tc.pos.z - P.pos.z) < 220) {
        baseX = Math.round(tc.pos.x);
        baseZ = Math.round(tc.pos.z);
        break;
      }
    }
    const car = CBZ.cityMakeCar(baseX, baseZ - 4.0, 0, false, model, 0);
    if (!car) return { ok: false, err: "cityMakeCar failed" };
    car.ai = false; car.v = 0; car.vx = 0; car.vz = 0;
    car.owned = true; car.npcDriver = null;

    let ped = null, ped2 = null, ped3 = null;
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || p.dead || p.vendor || p.cop || p.gang || p.guard || p.staffPost || p._iOnly || p.child || !p.pos) continue;
      if (p.band && p.band !== "adult") continue;
      if (!ped) ped = p;
      else if (!ped2) ped2 = p;
      else if (!ped3) { ped3 = p; break; }
    }
    if (!ped) {
      for (const p of (CBZ.cityPeds || [])) {
        if (!p || p.dead || p.vendor || p.cop || p.child || !p.pos) continue;
        if (!ped) ped = p; else if (!ped2) ped2 = p; else if (!ped3) { ped3 = p; break; }
      }
    }
    if (!ped) return { ok: false, err: "no civilian ped" };

    // Stop/move all other cars, cops, and peds well clear so no traffic bumps ped
    for (const c of (CBZ.cityCars || [])) {
      if (!c || c === car || !c.pos) continue;
      if (Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z) < 55) {
        c.pos.x += 80; c.v = 0; c.vx = 0; c.vz = 0; if (c.group) c.group.position.copy(c.pos);
      }
    }
    for (const q of (CBZ.cityPeds || [])) {
      if (!q || q === ped || q === ped2 || q === ped3 || !q.pos) continue;
      if (Math.hypot(q.pos.x - car.pos.x, q.pos.z - car.pos.z) < 18) {
        q.pos.x += 45; if (q.group) q.group.position.copy(q.pos);
      }
    }
    for (const q of (CBZ.cityCops || [])) {
      if (!q || !q.pos) continue;
      if (Math.hypot(q.pos.x - car.pos.x, q.pos.z - car.pos.z) < 25) {
        q.pos.x += 55; if (q.group) q.group.position.copy(q.pos);
      }
    }
    try { if (CBZ.game) { CBZ.game.wanted = 0; CBZ.game.cash = Math.max(CBZ.game.cash || 0, 500); } } catch (_) {}

    S = window.__cityFixSeq = { car, ped, ped2, ped3, baseX, baseZ };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const { car, ped, ped2, ped3, baseX, baseZ } = S;
  const P = CBZ.player;

  const unpause = () => {
    try {
      const pEl = document.getElementById("pause");
      if (pEl) { pEl.classList.add("hidden"); pEl.style.display = "none"; }
      if (CBZ.game && CBZ.game.state === "paused") {
        if (CBZ.setState) CBZ.setState("playing");
        else CBZ.game.state = "playing";
      }
    } catch (_) {}
  };

  const step = (secs, opts) => {
    opts = opts || {};
    const n = Math.max(1, Math.round(secs * 60));
    for (let i = 0; i < n; i++) {
      unpause();
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      // Keep stray traffic from running over our staged actors
      for (const tc of (CBZ.cityCars || [])) {
        if (!tc || tc === car || !tc.pos) continue;
        if (Math.hypot(tc.pos.x - P.pos.x, tc.pos.z - P.pos.z) < 25) { tc.v = 0; tc.vx = 0; tc.vz = 0; }
      }
      if (opts.freezePed && ped && !ped.dead) {
        ped.speed = 0; ped.path = null; ped.state = "idle"; ped.rage = null;
        if (opts.pinPedPos) {
          ped.pos.set(opts.pinPedPos.x, opts.pinPedPos.y, opts.pinPedPos.z);
          if (ped.group) {
            ped.group.position.copy(ped.pos);
            ped.group.rotation.y = Math.atan2(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
          }
        }
      }
      CBZ.stepSim(1 / 60);
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
      if (CBZ.game) CBZ.game.wanted = 0;
    }
    unpause();
  };
  const sendKey = (type, key, code) => {
    document.body.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
  };
  const setUnarmed = () => {
    try {
      CBZ.game.cityHolstered = true;
      CBZ.game.cityMeleeWeapon = null;
      if (CBZ.citySelectWeapon) CBZ.citySelectWeapon(0);
    } catch (_) {}
  };
  const aimAt = (tx, tz, pitch) => {
    const dx = tx - P.pos.x, dz = tz - P.pos.z;
    if (CBZ.cam) {
      CBZ.cam.yaw = Math.atan2(-dx, -dz);
      CBZ.cam.pitch = pitch != null ? pitch : -0.14;
    }
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = Math.atan2(dx, dz);
  };
  const visRect = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  };
  const overlapArea = (a, b) => {
    if (!a || !b) return 0;
    const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    return ox > 0 && oy > 0 ? Math.round(ox * oy) : 0;
  };
  const projWorld = (x, y, z) => {
    const v = new T.Vector3(x, y, z);
    CBZ.camera.updateMatrixWorld();
    v.project(CBZ.camera);
    if (!(v.z <= 1)) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };

  // Reset shared transient state between plates
  try { if (CBZ.grapple && CBZ.grapple.release) CBZ.grapple.release(false); } catch (_) {}
  try { if (CBZ.carTrunk && CBZ.carTrunk.lid) CBZ.carTrunk.lid(car, 0); } catch (_) {}
  try { if (CBZ.verbWheel && CBZ.verbWheel.close) CBZ.verbWheel.close(); } catch (_) {}
  if (car._trunk) { car._trunk.openT = 0; car._trunk.want = 0; car._trunk.posed = -1; }
  if (CBZ.carLidPose) { try { CBZ.carLidPose(car, 0); } catch (_) {} }
  // Remove any previously injected debug overlay
  const oldDot = document.getElementById("__itemTargetDot");
  if (oldDot) oldDot.remove();

  const pinTrunkScene = (keepHeld) => {
    car.v = 0; car.vx = 0; car.vz = 0; car.ai = false;
    const st = CBZ.carTrunk && CBZ.carTrunk.standAt ? CBZ.carTrunk.standAt(car) : { x: car.pos.x, z: car.pos.z - 2.9, faceX: car.pos.x, faceZ: car.pos.z };
    const py = car.pos.y || 0;
    P.pos.set(st.x - 0.15, py, st.z - 0.55);
    P.vx = 0; P.vz = 0; P.vy = 0; P.hp = 100; P.dead = false;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (!keepHeld) {
      ped.pos.set(st.x + 1.35, py, st.z + 1.25);
      ped.vx = 0; ped.vz = 0; ped.speed = 0; ped.path = null;
      ped.state = "idle"; ped.rage = null; ped.fear = 0; ped.alarmed = 0;
      ped.dead = false; ped.ko = 0; ped.hp = 100; ped.robbed = false;
      ped._dlgCD = 0; ped._streetDone = 0;
      if (ped.group) {
        ped.group.position.copy(ped.pos);
        ped.group.rotation.y = Math.atan2(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
      }
    }
    return st;
  };

  const id = input.subject.id;
  let metrics = {};
  let badgeLines = [];

  if (id === "trunk-person-coexist") {
    setUnarmed();
    pinTrunkScene(false);
    aimAt(ped.pos.x, ped.pos.z);
    step(0.5, { freezePed: true });
    pinTrunkScene(false);
    aimAt(ped.pos.x, ped.pos.z);
    step(0.2, { freezePed: true });

    const panel = document.getElementById("interact");
    const cardRect = visRect(panel);
    const rows = Array.from(document.querySelectorAll("#interact .iopt")).filter((el) => !!visRect(el));
    const rowsText = rows.map((el) => (el.innerText || "").replace(/\s+/g, " ").trim());
    const personCardShown = cardRect && rows.length > 0 ? 1 : 0;
    const personHasHoldE = rowsText.some((t) => /hold\s*e/i.test(t)) ? 1 : 0;
    const pp = document.getElementById("prisonPrompts");
    const shownPill = CBZ.prisonPromptShown ? CBZ.prisonPromptShown() : null;
    let trunkPillEl = null;
    if (pp) for (const w of Array.from(pp.querySelectorAll(".wprompt"))) { if (visRect(w)) { trunkPillEl = w.querySelector(".tpill") || w; break; } }
    const pillRect = visRect(trunkPillEl);
    const trunkPillShown = shownPill && shownPill.id === "car-trunk" && pillRect ? 1 : 0;
    const useOwnerIsPill = (CBZ.cityUseOwner && CBZ.cityUseOwner("e") === "pill") ? 1 : 0;
    const cardPillOverlapPx = overlapArea(cardRect, pillRect);

    metrics = { trunkPillShown, personCardShown, personHasHoldE, useOwnerIsPill, cardPillOverlapPx };
    badgeLines = [
      `01 · TRUNK + PERSON PROMPTS`,
      `trunk [E]: ${trunkPillShown ? "SHOWN" : "MISSING"} | owner(E): ${useOwnerIsPill ? "TRUNK" : "PERSON"}`,
      `person card: ${personCardShown ? "SHOWN" : "MISSING"} | HOLD E: ${personHasHoldE ? "YES" : "NO"} | overlap: ${cardPillOverlapPx}px`,
    ];
  } else if (id === "trunk-open-and-grab") {
    setUnarmed();
    const st = pinTrunkScene(false);
    const pSpot = { x: st.x + 0.95, y: car.pos.y || 0, z: st.z + 0.35 };
    ped.pos.set(pSpot.x, pSpot.y, pSpot.z);
    if (ped.group) {
      ped.group.position.copy(ped.pos);
      ped.group.rotation.y = Math.atan2(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
    }
    aimAt(ped.pos.x, ped.pos.z);
    step(0.45, { freezePed: true, pinPedPos: pSpot });
    // 1) Tap E -> opens trunk
    sendKey("keydown", "e", "KeyE");
    step(0.08, { freezePed: true, pinPedPos: pSpot });
    sendKey("keyup", "e", "KeyE");
    step(0.75, { freezePed: true, pinPedPos: pSpot });
    // 2) Re-center look on person beside open trunk, let #interact tick, then Hold E -> grabs person!
    aimAt(ped.pos.x, ped.pos.z);
    step(0.18, { freezePed: true, pinPedPos: pSpot });
    sendKey("keydown", "e", "KeyE");
    step(0.6, {});
    sendKey("keyup", "e", "KeyE");
    step(0.45, {});

    const trunkOpenT = CBZ.carTrunk && CBZ.carTrunk.openT ? round(CBZ.carTrunk.openT(car), 2) : 0;
    const heldObj = CBZ.handVerbs && CBZ.handVerbs.held ? CBZ.handVerbs.held() : null;
    const personGrabbed = heldObj && heldObj.t === ped ? 1 : 0;
    metrics = { trunkOpenT, personGrabbed };
    badgeLines = [
      `02 · TAP [E] TRUNK + HOLD [E] GRAB`,
      `trunk openT: ${trunkOpenT} | person grabbed: ${personGrabbed ? "YES" : "NO"}`,
    ];
  } else if (id === "medic-killed-collapse") {
    setUnarmed();
    // Spawn a real EMS paramedic via medics.js's own dispatch path (legacy walk-in
    // triggers on the first tick whenever EMS_RESPONSE=false and a corpse needs pickup)
    const prevEms = CBZ.CONFIG.EMS_RESPONSE;
    CBZ.CONFIG.EMS_RESPONSE = false;
    if (CBZ.cityMedics && CBZ.cityMedics.length >= 3) {
      for (let i = CBZ.cityMedics.length - 1; i >= 0; i--) {
        const mm = CBZ.cityMedics[i];
        if (mm && mm.group && mm.group.parent) mm.group.parent.remove(mm.group);
      }
      CBZ.cityMedics.length = 0;
    }
    const dummy = ped2 || ped;
    let medic = null;
    for (let attempt = 0; attempt < 6 && !medic; attempt++) {
      dummy.dead = true; dummy.needsPickup = true; dummy.collected = false; dummy.culled = false; dummy._morgueClaimed = false;
      dummy.pos.set(baseX + 20, 0, baseZ + 20);
      if (dummy.group) dummy.group.position.copy(dummy.pos);
      step(0.2, {});
      medic = (CBZ.cityMedics && CBZ.cityMedics.find((m) => m && !m.dead)) || null;
    }
    CBZ.CONFIG.EMS_RESPONSE = prevEms;
    if (!medic) return { ok: false, err: "no paramedic spawned in CBZ.cityMedics" };

    // Check whether a living paramedic is included in handVerbs cands (grab/interact)
    const handCands = [];
    try { if (CBZ.handVerbs && CBZ.handVerbs.games && CBZ.handVerbs.games.city) CBZ.handVerbs.games.city.cands(handCands); } catch (_) {}
    const py = CBZ.floorAt ? CBZ.floorAt(baseX + 6, baseZ) : 0;
    P.pos.set(baseX + 6, py, baseZ + 2.4);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    medic.pos.set(baseX + 6, py, baseZ - 1.1);
    if (medic.group) { medic.group.position.copy(medic.pos); medic.group.rotation.y = 0; }
    medic.body = null; medic.state = "walk";

    // Re-check handVerbs cands at close range (3.5m)
    handCands.length = 0;
    try { if (CBZ.handVerbs && CBZ.handVerbs.games && CBZ.handVerbs.games.city) CBZ.handVerbs.games.city.cands(handCands); } catch (_) {}
    const medicGrabbable = handCands.includes(medic) ? 1 : 0;

    // Also test a vendor/shopkeeper in handVerbs cands
    let vendorGrabbable = 0;
    const vend = (CBZ.cityPeds || []).find((p) => p && p.vendor && !p.dead && p.group && p.group.parent && p.group.visible !== false && p.char);
    if (vend) {
      const svx = vend.pos.x, svy = vend.pos.y, svz = vend.pos.z;
      vend.pos.set(P.pos.x + 1.5, P.pos.y, P.pos.z);
      handCands.length = 0;
      try { CBZ.handVerbs.games.city.cands(handCands); } catch (_) {}
      vendorGrabbable = handCands.includes(vend) ? 1 : 0;
      vend.pos.set(svx, svy, svz);
    }

    // Kill the paramedic with a standard gunshot (uses bodyFall knockdown, NOT blast ragdoll)
    aimAt(medic.pos.x, medic.pos.z, -0.22);
    step(0.15, {});
    CBZ.cityKillPed(medic, { fromX: P.pos.x, fromZ: P.pos.z, force: 5, byPlayer: true }, "shot");
    // Step 1.5s so the body finishes collapsing onto the pavement
    step(1.5, {});

    // Measure actual world head height above floor using Three.js matrixWorld
    medic.group.updateMatrixWorld(true);
    const headMesh = (medic.char && (medic.char.head || (medic.char.parts && medic.char.parts.head))) || null;
    const headWp = new T.Vector3();
    if (headMesh && headMesh.getWorldPosition) headMesh.getWorldPosition(headWp);
    else headWp.set(medic.pos.x, medic.pos.y + 1.75, medic.pos.z);
    const floorY = CBZ.floorAt ? CBZ.floorAt(medic.pos.x, medic.pos.z) : py;
    const headAboveFloor = round(headWp.y - floorY, 2);
    const medicCollapsed = headAboveFloor < 0.75 ? 1 : 0;

    // Frame the paramedic cleanly
    aimAt(medic.pos.x, medic.pos.z, -0.28);
    step(0.05, {});

    metrics = { medicCollapsed, headAboveFloor, medicGrabbable, vendorGrabbable };
    badgeLines = [
      `03 · KILLED PARAMEDIC PHYSICS + INTERACT`,
      `collapsed: ${medicCollapsed ? "YES (ON GROUND)" : "NO (FROZEN UPRIGHT!)"} | headY: ${headAboveFloor}m`,
      `medic grabbable: ${medicGrabbable ? "YES" : "NO"} | vendor grabbable: ${vendorGrabbable ? "YES" : "NO"}`,
    ];
  } else if (id === "gunpoint-no-role-tag") {
    // Draw a real sidearm so armed() & isAimingWeapon() are genuinely true
    try {
      if (CBZ.unlockWeapon) CBZ.unlockWeapon("sidearm", { select: true });
      if (CBZ.setCurrentWeapon) CBZ.setCurrentWeapon("sidearm");
      CBZ.game.cityHolstered = false;
      CBZ.game.cityMeleeWeapon = null;
      if (CBZ.fpsSelectWeaponId) CBZ.fpsSelectWeaponId("sidearm");
    } catch (_) {}

    const gpPed = ped3 || ped;
    const py = CBZ.floorAt ? CBZ.floorAt(baseX, baseZ) : 0;
    P.pos.set(baseX - 2, py, baseZ + 2.5);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    const gpSpot = { x: baseX - 2, y: py, z: baseZ - 1.6 };
    gpPed.pos.set(gpSpot.x, gpSpot.y, gpSpot.z);
    gpPed.dead = false; gpPed.ko = 0; gpPed.hp = 100; gpPed.surrender = false; gpPed.hostage = false;
    if (gpPed._phys) { gpPed._phys.down = 0; gpPed._phys.air = false; }
    if (gpPed.group) {
      gpPed.group.visible = true;
      gpPed.group.position.copy(gpPed.pos);
      gpPed.group.rotation.y = Math.atan2(P.pos.x - gpPed.pos.x, P.pos.z - gpPed.pos.z);
    }
    // Aim directly at gpPed's chest so real CBZ.aimedActor() locks onto them
    aimAt(gpSpot.x, gpSpot.z, -0.04);
    for (let k = 0; k < 2; k++) {
      gpPed.pos.set(gpSpot.x, gpSpot.y, gpSpot.z);
      if (gpPed.group) { gpPed.group.position.copy(gpPed.pos); gpPed.group.rotation.y = Math.atan2(P.pos.x - gpPed.pos.x, P.pos.z - gpPed.pos.z); }
      step(0.18, {});
    }
    const origAimed = CBZ.aimedActor;
    let realHit = null;
    try { realHit = origAimed ? origAimed(360) : null; } catch (_) {}
    if (!realHit || realHit.actor !== gpPed) {
      CBZ.aimedActor = function () { return { actor: gpPed, crowd: null, dist: 4.1, head: false, point: null }; };
    }
    for (let k = 0; k < 2; k++) {
      gpPed.pos.set(gpSpot.x, gpSpot.y, gpSpot.z);
      if (gpPed.group) { gpPed.group.position.copy(gpPed.pos); gpPed.group.rotation.y = Math.atan2(P.pos.x - gpPed.pos.x, P.pos.z - gpPed.pos.z); }
      step(0.18, {});
    }

    const aimTagEl = document.getElementById("cityAimTag");
    const aimTagRect = visRect(aimTagEl);
    const aimTagVisible = aimTagRect ? 1 : 0;
    const aimDossierEl = document.getElementById("cityAimDossier");
    const aimDossierVisible = visRect(aimDossierEl) ? 1 : 0;
    const aimingActive = (CBZ.isAimingWeapon && CBZ.isAimingWeapon()) ? 1 : 0;
    if (origAimed) CBZ.aimedActor = origAimed;

    metrics = { aimTagVisible, aimDossierVisible, aimingActive };
    badgeLines = [
      `04 · GUNPOINT OVERHEAD ROLE TAG`,
      `aiming gun: ${aimingActive ? "YES" : "NO"} | floating role pill: ${aimTagVisible ? "VISIBLE (BAD)" : "GONE (FIXED)"}`,
      `dossier card: ${aimDossierVisible ? "VISIBLE" : "HIDDEN"}`,
    ];
  } else if (id === "store-shelf-prompt") {
    setUnarmed();
    // Walk INSIDE a live Gang City retail store (storegoods) using the shell's
    // actual floor slab (shellPos.y + 0.14 — NOT floorAt(), which hits the roof!)
    const lot = CBZ.cityGoodsLot ? (CBZ.cityGoodsLot("convenience") || CBZ.cityGoodsLot("grocery") || CBZ.cityGoodsLot()) : null;
    if (!lot) return { ok: false, err: "no storegoods lot found" };
    const b = lot.building;
    const shellPos = new T.Vector3();
    if (b && b.group) { try { b.group.updateMatrixWorld(true); shellPos.setFromMatrixPosition(b.group.matrixWorld); } catch (_) {} }
    const fy = (b && b.group ? shellPos.y : 0) + 0.14;
    const lx = b && b.group ? shellPos.x : (lot.cx != null ? lot.cx : lot.x || 0);
    const lz = b && b.group ? shellPos.z : (lot.cz != null ? lot.cz : lot.z || 0);
    P.pos.set(lx, fy + 0.05, lz);
    P.vy = 0; P.vx = 0; P.vz = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    step(0.65, {});

    const slots = CBZ.cityStoreGoodsSlots ? CBZ.cityStoreGoodsSlots(lot) : null;
    const shelves = CBZ.cityStoreGoodsShelves ? CBZ.cityStoreGoodsShelves(lot) : null;
    if (!slots || !slots.length || !shelves || !shelves.length) {
      return { ok: false, err: "storegoods did not populate slots/shelves" };
    }
    // Pick a mid/eye-level shelf product (1.05m..1.65m above floor) on a board with clear aisle in front
    let chosen = null, chosenBoard = null;
    for (const sl of slots) {
      if (sl.left <= 0) continue;
      const h = sl.y - fy;
      if (h < 1.05 || h > 1.65) continue;
      let nb = null, nbd = 99;
      for (const bo of shelves) {
        const d = Math.hypot(bo.x - sl.x, bo.z - sl.z) + Math.abs((bo.wy || 0) - sl.y) * 4;
        if (d < nbd) { nbd = d; nb = bo; }
      }
      if (nb && Math.hypot(nb.fx || 0, nb.fz || 0) > 0.5) { chosen = sl; chosenBoard = nb; break; }
    }
    if (!chosen) { chosen = slots.find((s) => s.left > 0) || slots[0]; chosenBoard = shelves[0]; }

    // Stand 1.05m in front of the shelf product along the board's facing normal, looking straight at it
    const fx = (chosenBoard && chosenBoard.fx) || 0, fz = (chosenBoard && chosenBoard.fz) || 1;
    const fl = Math.hypot(fx, fz) || 1;
    const standX = chosen.x + (fx / fl) * 1.05;
    const standZ = chosen.z + (fz / fl) * 1.05;
    P.pos.set(standX, fy + 0.05, standZ);
    P.vy = 0; P.vx = 0; P.vz = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    // Keep any nearby vendor/customer clear of the aisle between player and shelf
    for (const q of (CBZ.cityPeds || [])) {
      if (!q || !q.pos) continue;
      if (Math.hypot(q.pos.x - standX, q.pos.z - standZ) < 2.6) {
        q.pos.x += 6; if (q.group) q.group.position.copy(q.pos);
      }
    }
    aimAt(chosen.x, chosen.z, -0.14);
    step(0.6, {});
    P.pos.set(standX, fy + 0.05, standZ);
    P.vy = 0; P.vx = 0; P.vz = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    aimAt(chosen.x, chosen.z, -0.14);
    step(0.25, {});

    // Check which slot is actually active on the interaction card
    const cur = CBZ.interactions && CBZ.interactions.currentCand ? CBZ.interactions.currentCand() : null;
    const activeSl = (cur && cur.kind === "storegoods" && cur.t) ? cur.t : chosen;
    const itemPt = projWorld(activeSl.x, (activeSl.y != null ? activeSl.y : fy + 1.2) + 0.08, activeSl.z);
    const panel = document.getElementById("interact");
    const cardRect = visRect(panel);
    const cardCx = cardRect ? (cardRect.l + cardRect.r) / 2 : 0;
    const cardCy = cardRect ? (cardRect.t + cardRect.b) / 2 : 0;
    const promptShown = cardRect ? 1 : 0;
    const promptAboveItemPx = (cardRect && itemPt) ? Math.max(0, Math.round(itemPt.y - cardCy)) : 999;
    const promptDistPx = (cardRect && itemPt) ? Math.round(Math.hypot(cardCx - itemPt.x, cardCy - itemPt.y)) : 999;
    const cardTopPx = cardRect ? Math.round(cardRect.t) : 0;

    // Draw a subtle target crosshair dot on the actual shelf item so the viewer sees the exact item->prompt offset
    if (itemPt) {
      const dot = document.createElement("div");
      dot.id = "__itemTargetDot";
      dot.style.cssText = `position:fixed;left:${Math.round(itemPt.x - 8)}px;top:${Math.round(itemPt.y - 8)}px;width:16px;height:16px;border-radius:50%;border:2.5px solid #ffd84d;background:rgba(255,216,77,0.28);z-index:9998;pointer-events:none;box-shadow:0 0 8px rgba(0,0,0,0.85)`;
      document.body.appendChild(dot);
    }

    metrics = { promptShown, promptAboveItemPx, promptDistPx, cardTopPx };
    badgeLines = [
      `05 · STORE SHELF PROMPT HEIGHT (${activeSl.name || "item"})`,
      `above item: ${promptAboveItemPx}px | dist: ${promptDistPx}px | cardTop: ${cardTopPx}px`,
      `gold ring = actual shelf product`,
    ];
  }

  let badge = document.getElementById("__fixBadge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "__fixBadge";
    badge.style.cssText = "position:fixed;top:12px;left:12px;z-index:9999;padding:8px 11px;border-radius:8px;background:rgba(10,14,19,0.86);color:#eaf2ff;border:1px solid rgba(160,190,220,0.35);font:600 12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;pointer-events:none;white-space:pre;";
    document.body.appendChild(badge);
  }
  badge.textContent = badgeLines.join("\n");
  unpause();

  try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  await wait(80);
  return { ok: true, metrics };
}

export default {
  name: "city-interact-fixes",
  title: "Gang City — Trunk+Person, Killed Paramedic, Gunpoint Role Tag & Store Prompt Height",
  url: "index.html",
  readyExpression: "!!(window.CBZ && window.CBZ.game && document.getElementById('playBtn'))",
  viewport: { width: 1280, height: 720 },
  subjects,
  stage: stageCityInteractFixes,
  metricDirection: {
    trunkPillShown: "higher",
    personCardShown: "higher",
    personHasHoldE: "higher",
    useOwnerIsPill: "higher",
    cardPillOverlapPx: "lower",
    trunkOpenT: "higher",
    personGrabbed: "higher",
    medicCollapsed: "higher",
    headAboveFloor: "lower",
    medicGrabbable: "higher",
    vendorGrabbable: "higher",
    aimTagVisible: "lower",
    aimDossierVisible: "lower",
    aimingActive: "neutral",
    promptShown: "higher",
    promptAboveItemPx: "lower",
    promptDistPx: "lower",
    cardTopPx: "neutral",
  },
  metricLabels: {
    trunkPillShown: "Trunk [E] pill shown",
    personCardShown: "Person card shown",
    personHasHoldE: "Person keeps [HOLD E] Grab",
    useOwnerIsPill: "Trunk owns tap [E]",
    cardPillOverlapPx: "Card / pill overlap (px²)",
    trunkOpenT: "Trunk lid open fraction",
    personGrabbed: "Person grabbed via Hold E",
    medicCollapsed: "Killed paramedic collapsed",
    headAboveFloor: "Dead medic head height (m)",
    medicGrabbable: "Living medic grabbable",
    vendorGrabbable: "Shopkeeper grabbable",
    aimTagVisible: "Overhead role tag visible",
    aimDossierVisible: "Aim dossier card visible",
    aimingActive: "Gun aimed",
    promptShown: "Store [E] Take prompt shown",
    promptAboveItemPx: "Prompt height above item (px)",
    promptDistPx: "Prompt distance to item (px)",
    cardTopPx: "Prompt top Y (px)",
  },
};

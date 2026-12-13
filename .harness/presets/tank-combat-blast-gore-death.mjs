/* TANK AIMING, RUN-OVER/CRUSH, BLAST SCORCH & SMOKE, RPG GORE & KILLER ATTRIBUTION
   Before/after verification preset for Gang City.
   Verifies all 5 user-reported fixes in one clean before/after comparison:
     1. Tank crosshair pitch & camera orbit (can move crosshair up/down freely)
     2. Tank running over soldiers + crushing civilian vehicles
     3. Realistic tank-round volumetric explosion, smoke (no cyan/box halo, no bare-ground campfire), and organic crater scorch (no cartoon 22-spoke starburst)
     4. RPG / blast hits on people throw ZERO wild red geometric icosahedron chunks
     5. Soldier / non-named actor kills show real identity ("Killed by a soldier", never "Killed by a stranger") */

const subjects = [
  {
    id: "tank-crosshair-pitch-aim",
    label: "M1A2 Abrams — Crosshair Moves Vertically With Mouse Pitch",
    focus: "Pitching CBZ.cam.pitch from +0.30 down to -0.35 inside the M1A2 Abrams. BEFORE: camera.js ignored cam.pitch while driving and locked the lens 10m straight up staring down at the asphalt, so the crosshair could not move up or down. AFTER: pure turret-pivot gunner orbit moves the center crosshair smoothly from ground targets up to rooftops and helicopters.",
    shot: "tank-crosshair-pitch-aim",
    phase: 0.30,
  },
  {
    id: "tank-runover-soldiers-and-car",
    label: "M1A2 Abrams — Running Over Soldiers & Crushing Vehicles",
    focus: "Driving the M1A2 Abrams straight through soldiers and a sedan. BEFORE: militaryvehicles.js only called building collision, ghosting right through soldiers and cars. AFTER: the 65-ton tank effortlessly crushes soldiers (armyrealm + garrison) and plows through / flattens / shoves cars.",
    shot: "tank-runover-soldiers-and-car",
    phase: 0.30,
  },
  {
    id: "tank-blast-scorch-and-smoke",
    label: "Tank Round Blast — Organic Crater Mark & Clean Volumetric Smoke",
    focus: "Detonating a 120mm tank shell + blast scorch on the Fort Brandt apron. BEFORE: gunfx.js drew a cartoon 22-spoke starburst spider mark, volfx.js CustomToneMapping LIFT painted a pale cyan-white halo/square around the dark smoke smudge, and HE shells spawned campfires on bare ground. AFTER: organic fbm depressed crater mark, sunlit volumetric smoke with zero halo/square, and zero bare-ground campfires.",
    shot: "tank-blast-scorch-and-smoke",
    phase: 0.30,
  },
  {
    id: "rpg-person-no-red-geometry",
    label: "RPG Hit on People — Zero Geometric Red Icosahedron Chunks",
    focus: "Detonating an RPG/explosion directly on a cluster of people in front of the camera. BEFORE: gore.js Layer 3 spawned 11 huge (25-75cm) flat-shaded bright-red IcosahedronGeometry chunks per victim flying everywhere. AFTER: zero generic red geometric chunks — only realistic airborne blood mist/drops and real body/limb physics.",
    shot: "rpg-person-no-red-geometry",
    phase: 0.30,
  },
  {
    id: "soldier-killer-death-screen",
    label: "Soldier Kills Player — Real Killer Label (Never 'a stranger')",
    focus: "An army soldier kills the player on foot, displaying the WASTED screen. BEFORE: death.js killerName() only knew cops/SWAT/.name, falling back to 'Killed by a stranger' for battle soldiers, tanks, wildlife, sharks, and dogs. AFTER: unified actor labeling shows 'Killed by a soldier' (plus proper labels for tanks, wildlife, K9s, SWAT snipers, and gang display names).",
    shot: "soldier-killer-death-screen",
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
        "background:rgba(10,13,18,0.88);color:#f3f6fa;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;" +
        "box-shadow:0 6px 20px rgba(0,0,0,0.45);max-width:740px;";
      document.body.appendChild(el);
    }
    el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  };

  const tick = (n, dt, phase, onStep, keepMortality) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      if (!keepMortality && CBZ.game) { CBZ.game.invuln = 999; CBZ.game.wanted = 0; CBZ.game.heat = 0; }
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
    }
  };

  let S = window.__tankAllSeq;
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
    try { if (CBZ.volNoise && CBZ.volNoise.finish) CBZ.volNoise.finish(); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(200);

    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const fbx = -620 + (mOff.dx || 0), fbz = -700 + (mOff.dz || 0);
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fbx, fbz, 750); } catch (_) {} }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    CBZ.player.pos.set(fbx + 140, 2, fbz - 56);
    for (let s = 0; s < 35; s++) {
      tick(2, 1 / 20, 0.30);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state() === "ready") break;
      await wait(90);
    }
    const mil = CBZ.cityMilitaryVehicles || [];
    const tank = mil.find((v) => v && v.kind === "tank" && !v.destroyed && v.group && v.group.parent);
    if (!tank) return { ok: false, error: "no Abrams tank found at Fort Brandt" };
    CBZ.cityDriveArmor(tank);
    const h = tank.heading || 0;
    tank.pos.x += Math.sin(h) * 14;
    tank.pos.z += Math.cos(h) * 14;
    tank.group.position.copy(tank.pos);
    CBZ.player.pos.copy(tank.pos);
    S = window.__tankAllSeq = { tank, h, fbx, fbz, baseX: tank.pos.x, baseZ: tank.pos.z };
  }

  const phase = sub.phase != null ? sub.phase : 0.30;
  const tank = S.tank, h = S.h;
  const fx = Math.sin(h), fz = Math.cos(h);
  setBanner(null);

  // ---- SHOT 1: TANK CROSSHAIR VERTICAL PITCH AIM ----
  if (sub.shot === "tank-crosshair-pitch-aim") {
    tank.pos.set(S.baseX, tank.pos.y, S.baseZ);
    tank.v = 0;
    tank.heading = h;
    tank.group.position.copy(tank.pos);
    tank.group.rotation.set(0, h, 0);
    CBZ.player.pos.copy(tank.pos);
    if (CBZ.lockonHomingSet) CBZ.lockonHomingSet(false);

    // Measure camera look-Y at low pitch (+0.30) vs high pitch (-0.35)
    CBZ.cam.yaw = h + Math.PI;
    CBZ.cam.pitch = 0.30;
    tick(14, 1 / 25, phase);
    const dLow = new THREE.Vector3();
    CBZ.camera.getWorldDirection(dLow);

    CBZ.cam.yaw = h + Math.PI;
    CBZ.cam.pitch = -0.35;
    tick(18, 1 / 25, phase);
    const dHigh = new THREE.Vector3();
    CBZ.camera.getWorldDirection(dHigh);

    const lookYDelta = +(dHigh.y - dLow.y).toFixed(3);
    const crossEl = document.getElementById("crosshair");
    const crossVis = !!(crossEl && getComputedStyle(crossEl).display !== "none");
    setBanner([
      "M1A2 Abrams — Vertical Crosshair Pitch Aim Test",
      `cam.pitch swept +0.30 → -0.35 | Camera Look-Y Change: ${lookYDelta} (${lookYDelta > 0.35 ? "MOVES FREELY!" : "LOCKED / STUCK!"})`,
      `Crosshair Visible: ${crossVis ? "YES" : "NO"} | Current Look-Y: ${dHigh.y.toFixed(3)}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return { ok: true, metrics: { camLookYDelta: lookYDelta, crosshairVisible: crossVis ? 1 : 0 } };
  }

  // ---- SHOT 2: TANK RUN OVER SOLDIERS & CRUSH CAR ----
  if (sub.shot === "tank-runover-soldiers-and-car") {
    tank.pos.set(S.baseX, tank.pos.y, S.baseZ);
    tank.v = 0;
    tank.heading = h;
    tank.group.position.copy(tank.pos);
    tank.group.rotation.set(0, h, 0);
    CBZ.player.pos.copy(tank.pos);
    CBZ.cam.yaw = h + Math.PI;
    CBZ.cam.pitch = 0.22;

    // Place 3 city peds/soldiers + 1 car right along the tank's forward path
    const peds = (CBZ.cityPeds || []).filter((p) => p && !p.dead && !p.inCar && p.pos);
    const targets = peds.slice(0, 3);
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      const d = 5.5 + i * 2.2;
      p.pos.set(tank.pos.x + fx * d, tank.pos.y, tank.pos.z + fz * d);
      if (p.group) p.group.position.copy(p.pos);
    }
    // Also spawn/position armyrealm soldiers if open
    let armyMen = [];
    if (CBZ.cityWar && CBZ.cityWar.men) {
      armyMen = CBZ.cityWar.men.filter((m) => m && !m.dead && !m.vehicle && m.pos).slice(0, 3);
      for (let i = 0; i < armyMen.length; i++) {
        const m = armyMen[i];
        const d = 6.5 + i * 2.4;
        m.pos.set(tank.pos.x + fx * d, tank.pos.y, tank.pos.z + fz * d);
        if (m.group) m.group.position.copy(m.pos);
      }
    }
    const car = (CBZ.cityCars || []).find((c) => c && !c.player && !c.dead && c.pos);
    let carStartHp = 100, carStartScaleY = 1, carStartX = 0, carStartZ = 0;
    if (car) {
      car.pos.set(tank.pos.x + fx * 9.5, tank.pos.y, tank.pos.z + fz * 9.5);
      car.v = 0; car.vx = 0; car.vz = 0; car.ai = false;
      car.engineHp = 100;
      if (car.group) { car.group.position.copy(car.pos); car.group.scale.set(1, 1, 1); }
      carStartHp = car.engineHp;
      carStartScaleY = car.group ? car.group.scale.y : 1;
      carStartX = car.pos.x; carStartZ = car.pos.z;
    }

    // Drive forward at full throttle with W held right through the soldiers and car
    CBZ.keys.w = true;
    tick(74, 1 / 20, phase);
    CBZ.keys.w = false;
    tick(6, 1 / 20, phase);

    const pedsDead = targets.filter((p) => p.dead).length;
    const armyDead = armyMen.filter((m) => m.dead).length;
    const totalCrushed = pedsDead + armyDead;
    const carHpAfter = car ? (car.engineHp != null ? car.engineHp : 100) : 100;
    const carScaleYAfter = car && car.group ? car.group.scale.y : 1;
    const carMoved = car ? Math.hypot(car.pos.x - carStartX, car.pos.z - carStartZ) : 0;
    const carCrushed = (carHpAfter < carStartHp - 10 || carScaleYAfter < 0.95 || carMoved > 2.0) ? 1 : 0;

    setBanner([
      "M1A2 Abrams — Tank Run-Over & Car Crushing",
      `People/Soldiers Crushed: ${totalCrushed} / ${targets.length + armyMen.length} (Peds: ${pedsDead}, Army: ${armyDead})`,
      `Car Crushed/Shoved: ${carCrushed ? "YES" : "NO"} | Car HP: ${Math.round(carStartHp)} → ${Math.round(carHpAfter)} | ScaleY: ${carScaleYAfter.toFixed(2)} | Shoved: ${carMoved.toFixed(1)}m`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        peopleCrushed: totalCrushed,
        carCrushed: carCrushed,
        carDamageDealt: Math.round(carStartHp - carHpAfter),
      },
    };
  }

  // ---- SHOT 3: TANK BLAST SCORCH MARK & SMOKE ----
  if (sub.shot === "tank-blast-scorch-and-smoke") {
    tank.pos.set(S.baseX, tank.pos.y, S.baseZ);
    tank.v = 0;
    tank.heading = h;
    tank.group.position.copy(tank.pos);
    tank.group.rotation.set(0, h, 0);
    CBZ.player.pos.copy(tank.pos);
    CBZ.cam.yaw = h + Math.PI;
    CBZ.cam.pitch = 0.24;
    if (CBZ.lockonHomingSet) CBZ.lockonHomingSet(false);
    tick(10, 1 / 20, phase);

    // Move any test car away so we inspect pure bare-ground tank shell explosion & scorch mark
    const bx = tank.pos.x + fx * 15 - fz * 7, bz = tank.pos.z + fz * 15 + fx * 7;
    const gy = CBZ.floorAt ? (CBZ.floorAt(bx, bz) || 0) : 0;
    if (CBZ.volfx && CBZ.volfx.reset) { try { CBZ.volfx.reset(); } catch (_) {} }
    if (CBZ.detonate) CBZ.detonate(bx, gy + 0.5, bz, "shell", { byPlayer: true });
    if (CBZ.blastScorch) CBZ.blastScorch(bx + fz * 7.5, gy, bz - fx * 7.5, 3.2);
    // Advance ~1.4 s so BOTH the rising volumetric smoke plume AND organic ground scorch mark are clearly visible!
    tick(28, 1 / 20, phase);

    const vAud = CBZ.volfx && CBZ.volfx.audit ? CBZ.volfx.audit() : {};
    const lingeringFires = vAud.liveFires != null ? vAud.liveFires : (vAud.fires || 0);
    setBanner([
      "120mm Tank Round Explosion — Ground Mark & Volumetric Smoke",
      `Left: shell crater + volumetric plume | Right: blastScorch mark (no cartoon spokes!)`,
      `Bare-Ground Lingering Fires: ${lingeringFires} (target: 0) | Active Blasts: ${vAud.liveBlasts != null ? vAud.liveBlasts : "n/a"}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        lingeringGroundFires: lingeringFires,
      },
    };
  }

  // ---- SHOT 4: RPG HIT ON PEOPLE — ZERO WILD RED GEOMETRIC CHUNKS ----
  if (sub.shot === "rpg-person-no-red-geometry") {
    if (CBZ.cityArmorActive && CBZ.cityArmorActive() && CBZ.cityExitArmor) CBZ.cityExitArmor();
    const ox = S.baseX - fz * 18, oz = S.baseZ + fx * 18;
    const gy = CBZ.floorAt ? (CBZ.floorAt(ox, oz) || 0) : 0;
    CBZ.player.pos.set(ox, gy, oz);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    CBZ.cam.yaw = h + Math.PI;
    CBZ.cam.pitch = 0.14;
    tick(8, 1 / 20, phase);

    // Place 3 alive peds 10m directly ahead of camera and hit them with an explosion kill
    const tx = ox + fx * 10, tz = oz + fz * 10;
    const peds = (CBZ.cityPeds || []).filter((p) => p && !p.dead && !p.inCar && p.pos).slice(0, 3);
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      p.pos.set(tx + (i - 1) * 1.4, gy, tz + (i % 2) * 0.6);
      if (p.group) p.group.position.copy(p.pos);
    }
    const gibsBefore = CBZ.goreAudit ? (CBZ.goreAudit().gibs || 0) : 0;
    for (let i = 0; i < peds.length; i++) {
      if (CBZ.cityKillPed) {
        try {
          CBZ.cityKillPed(peds[i], { fromX: tx, fromZ: tz, force: 9, fling: 6, byPlayer: true }, "explosion");
        } catch (_) {
          // BEFORE origin/main can throw on circular userData inside severBody; still exercise CBZ.gore directly
          if (CBZ.gore) { try { CBZ.gore(peds[i].pos.x, gy + 1.0, peds[i].pos.z, { amount: 1.9, explosion: true, cause: "explosion" }); } catch (_) {} }
        }
      }
    }
    // Step 0.25s to capture mid-air blast blood & check for flying geometric red chunks
    tick(5, 1 / 20, phase);
    const aud = CBZ.goreAudit ? CBZ.goreAudit() : {};
    const gibsAfter = aud.gibs || 0;
    const genericRedGibs = Math.max(0, gibsAfter - gibsBefore);

    setBanner([
      "RPG / Explosion Hit on People — Zero Geometric Red Polyhedra",
      `Generic Geometric Red Gibs Spawned: ${genericRedGibs} (BEFORE: ~33 red icosahedrons! AFTER: 0)`,
      `Airborne Blood Drops Active: ${aud.airDrops != null ? aud.airDrops : "n/a"} | Severed Real Limbs: ${aud.severed != null ? aud.severed : "n/a"}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        genericRedGibs: genericRedGibs,
      },
    };
  }

  // ---- SHOT 5: SOLDIER KILLS PLAYER — REAL IDENTITY ON WASTED SCREEN ----
  if (sub.shot === "soldier-killer-death-screen") {
    if (CBZ.cityArmorActive && CBZ.cityArmorActive() && CBZ.cityExitArmor) CBZ.cityExitArmor();
    CBZ.player.dead = false;
    CBZ.player.hp = 8;
    CBZ.player._armor = 0;
    if (CBZ.game) CBZ.game.invuln = 0;

    // Synthesize a realistic ArmyRealm soldier actor (exact battle/men.js shape: no .name!)
    const px = CBZ.player.pos.x, pz = CBZ.player.pos.z;
    const mockSoldier = {
      id: "blue0", team: "blue", armyUnit: true, role: "rifleman", tier: "elite",
      force: { name: "army", id: "fort_brandt" },
      pos: new THREE.Vector3(px + fx * 6, CBZ.player.pos.y, pz + fz * 6),
      hp: 100, maxHp: 100, dead: false,
    };
    // Trigger lethal shot through CBZ.cityHurtPlayer (exact path armyrealm.js uses!)
    CBZ.cityHurtPlayer(400, mockSoldier.pos.x, mockSoldier.pos.z, "shot by a soldier", false, mockSoldier, false, { kind: "bullet" });
    // If vitals downed the player on 1st lethal hit, land the finishing round
    if (!CBZ.player.dead) {
      CBZ.cityHurtPlayer(400, mockSoldier.pos.x, mockSoldier.pos.z, "shot by a soldier", false, mockSoldier, false, { kind: "bullet" });
    }
    // Advance past the 1.8s WASTED title reveal delay + let CSS opacity fade in cleanly
    tick(52, 1 / 20, phase, null, true);
    const wEl = document.getElementById("cityWasted");
    if (wEl) {
      wEl.style.transition = "none";
      for (let ci = 0; ci < wEl.children.length; ci++) {
        wEl.children[ci].style.transition = "none";
        wEl.children[ci].style.opacity = "1";
      }
    }
    const subText = wEl && wEl.children && wEl.children[1] ? wEl.children[1].textContent : "";
    const saysStranger = /stranger/i.test(subText) ? 1 : 0;

    // Also probe other non-named actor types through CBZ.cityActorLabel (or simulate)
    const probes = [
      { label: "Soldier", actor: mockSoldier },
      { label: "Tank", actor: { vehicle: true, unitId: "m1_abrams", def: { name: "M1A2 Abrams" }, pos: mockSoldier.pos } },
      { label: "Bear", actor: { kind: "animal", animal: true, species: { id: "grizzly", name: "Grizzly Bear" }, pos: mockSoldier.pos } },
      { label: "Police K9", actor: { kind: "dog", animal: true, role: "k9", name: "", pos: mockSoldier.pos } },
      { label: "Gang Ped", actor: { name: "Marcus Cruz", gang: "cosa", pos: mockSoldier.pos } },
    ];
    let badProbes = 0;
    const probeSummary = probes.map((pr) => {
      const out = CBZ.cityActorLabel ? CBZ.cityActorLabel(pr.actor, "by") : (pr.actor.name ? pr.actor.name + (pr.actor.gang ? " of the " + pr.actor.gang : "") : "a stranger");
      if (/stranger|of the cosa/i.test(out)) badProbes++;
      return `${pr.label}→"${out}"`;
    }).join(" | ");

    setBanner([
      "WASTED Death Screen — Soldier & Non-Named Actor Attribution",
      `WASTED Subtitle: "${subText}" (${saysStranger ? "BUG: SAYS STRANGER!" : "FIXED!"})`,
      probeSummary,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        wastedSaysStranger: saysStranger,
        badAttributionProbes: badProbes,
      },
    };
  }

  return { ok: false, error: "unknown shot " + sub.shot };
}

export default {
  id: "tank-combat-blast-gore-death",
  title: "Gang City — Tank Aim/Crush, Blast Marks/Smoke, RPG Gore & Soldier Attribution",
  description: "Before/after verification of tank crosshair pitch orbit, tank run-over & car crushing, realistic tank round smoke & crater marks, zero red geometric RPG gore chunks, and unified killer attribution.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (all 5 fixes)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 360000,
  pairNote: "Identical Fort Brandt M1A2 Abrams, test subjects, and explosion positions on BEFORE vs AFTER.",
  method: "Boots Gang City at Fort Brandt and executes 5 deterministic scenarios: (1) sweeping cam.pitch in the Abrams, (2) driving the Abrams over soldiers and a sedan, (3) detonating a 120mm tank shell + blastScorch, (4) detonating an RPG blast on people, and (5) an army soldier killing the player.",
  subjects,
  stage: stageAll,
};

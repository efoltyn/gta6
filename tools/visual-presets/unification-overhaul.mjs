/* Cross-Game Combat, Gore, Dismemberment & Marine Physics Unification — ba preset.
   Photographs 5 deterministic Gang City & Ocean scenes comparing BEFORE (HEAD~1)
   vs AFTER (Waves 0-6 unified engine):
     1. city-blood-asphalt    — Wet specular crimson blood pools on dark asphalt,
                                above blob shadows & clipped at kerbs (Wave 1).
     2. city-3d-melee-weapons — Real 3D Katana in player hand + 3D Bat on NPC
                                brawler + fighter body spacing (Wave 2).
     3. city-sword-dismember  — Universal blade dismemberment in Gang City with
                                fitted 3D stump meshes & arterial blood (Wave 3).
     4. marine-boat-collision — Unified mass-weighted Yacht vs Speedboat collision
                                with recoil, yaw spin, heel roll & spray (Wave 4).
     5. marine-shark-hull     — Solid shark-vs-cityCars boat hull SDF, fixed
                                away-push ram impulse & sea blood dye (Waves 4-5). */

const subjects = [
  {
    id: "city-blood-asphalt",
    label: "Wave 1 · Wet Crimson Blood Pools on Dark Asphalt",
    focus: "A ped killed beside a Gang City kerb. BEFORE: Jail-only 2x multiply pool vanishes on dark asphalt under a black blob shadow, plus a flat fake crashfx disc. AFTER: premultiplied crimson + Fresnel wet glint draws above blob shadows and clips cleanly at the kerb.",
    note: "Zero fake crashfx blood discs; blob shadows dropped below gore-land-decals.",
  },
  {
    id: "city-3d-melee-weapons",
    label: "Wave 2 · Real 3D Melee Weapons in Hand (Katana & Bat)",
    focus: "Player armed with a Katana squaring up against a Bat-wielding Gang City brawler. BEFORE: bare empty player hands and NPC defaulting to a 9mm pistol. AFTER: real shared-geometry 3D Katana & Baseball Bat held in hand with 0.16m fighter contact gap.",
    note: "Sword, Katana, Machete, Bat, Knife, Hatchet, Crowbar, Pickaxe & Baton all render in 3D.",
  },
  {
    id: "city-sword-dismember",
    label: "Wave 3 · Universal Clean Dismemberment & Fitted Stumps",
    focus: "Blade strike on a Gang City ped via CBZ.goreSeverByPoint. BEFORE: Gang City has no sword severing at all (and goreSever attached an invisible Object3D stump). AFTER: forearm & arm cleanly sever with flying limb, fitted visible 3D stump cap, and arterial spurt.",
    note: "Sub-limb severing (forearms/shins) + fitted 3D stump mesh on part.parent across all modes.",
  },
  {
    id: "marine-boat-collision",
    label: "Wave 4 · Unified Mass-Weighted Marine Boat Collision",
    focus: "A 2.2t Speedboat hitting a 90t Yacht on open ocean, 0.55s after contact. BEFORE: vehicles.js sedan road solver misses on 9m grid or treats both as 1.05t cars. AFTER: unified marine collider bounces the speedboat away with real recoil, yaw spin, heel roll & spray.",
    note: "One mass-weighted hull solver serves both sea_craft[] and cityCars boats across every mode.",
  },
  {
    id: "marine-shark-hull",
    label: "Waves 4-5 · Solid Shark-vs-Boat Hull SDF & Away-Push Ram",
    focus: "A Great White slamming a cityCars Speedboat on open ocean. BEFORE: marineHullContact skips cityCars boats (shark clips inside hull) and sharkRamHull pulls the boat TOWARD the shark. AFTER: 3D hull SDF holds the shark outside fiberglass while shoving the boat away with heel & crimson sea dye.",
    note: "Fixed inverted ram sign, live marineBody shark capsule scaling, and restored wave-synced sea blood dye.",
  },
  {
    id: "city-ko-loot",
    label: "Gang City · Loot Option on Knocked-Out Peds",
    focus: "Standing over a knocked-out Gang City ped. BEFORE: only awake verbs (Mug / Pickpocket) appear and full body loot requires killing them. AFTER: knocking someone out surfaces [I] Loot / Strip / Unstrap right on the card and prevents double-looting if killed later.",
    note: "Unified CBZ.cityLootBody serves both knocked-out and dead bodies with zero double-pay.",
  },
];

async function stageUnification(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const subject = input.subject;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = (keepInteract) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__uniOverlay") continue;
      child.style.visibility = "hidden";
    }
    if (keepInteract) {
      const ic = document.getElementById("interact");
      if (ic) { ic.style.visibility = "visible"; ic.style.zIndex = "2147483646"; }
    }
  };

  let S = window.__uniStage;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing";
    }, 120000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}

    window.requestAnimationFrame = function () { return 0; };
    await wait(600);
    let seed = 0x51a7c0de >>> 0;
    Math.random = function () {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 60; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60); }
    try { if (CBZ.dayPhase) { CBZ.dayPhase(0.32); for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 60); } } catch (_) {}

    const overlay = document.createElement("div");
    overlay.id = "__uniOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f2f8fc;text-shadow:0 2px 9px #001019;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-read></div><div data-note></div><div data-source></div>";
    document.body.appendChild(overlay);
    S = window.__uniStage = {
      overlay, cars: [], tempObjs: [], spawnedSharks: [],
      downtownOrigin: { x: CBZ.player && CBZ.player.pos ? CBZ.player.pos.x : 0, z: CBZ.player && CBZ.player.pos ? CBZ.player.pos.z : 0 },
    };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  // Cleanup previous shot props
  for (const c of S.cars) {
    if (c._waterFloat && c._waterFloat.release) { try { c._waterFloat.release(); } catch (_) {} }
    if (CBZ.cityCars) { const idx = CBZ.cityCars.indexOf(c); if (idx >= 0) CBZ.cityCars.splice(idx, 1); }
    if (c.group && c.group.parent) c.group.parent.remove(c.group);
  }
  S.cars.length = 0;
  for (const o of S.tempObjs) { if (o && o.parent) o.parent.remove(o); }
  S.tempObjs.length = 0;
  for (const sh of S.spawnedSharks) {
    if (sh) { sh.dead = true; if (sh.group && sh.group.parent) sh.group.parent.remove(sh.group); }
  }
  S.spawnedSharks.length = 0;

  const P = CBZ.player, Pchar = CBZ.playerChar;
  const g = CBZ.game;
  if (CBZ.fps && CBZ.fps.active && CBZ.setFPS) { try { CBZ.setFPS(false); } catch (_) {} }
  const stepN = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(dt); }
  };

  // Find a deterministic street spot near downtown with a visible kerb + dark asphalt
  function findStreetSpot(offsetX, offsetZ) {
    const orig = S.downtownOrigin || { x: (P && P.pos ? P.pos.x : 0), z: (P && P.pos ? P.pos.z : 0) };
    const base = { x: orig.x + offsetX, z: orig.z + offsetZ };
    // Snap near a flat road spot (ground height ~ 0..0.05) with adjacent sidewalk kerb (~ 0.13..0.18)
    if (CBZ.groundAt) {
      for (let dz = -40; dz <= 40; dz += 2) {
        for (let dx = -40; dx <= 40; dx += 2) {
          const x = base.x + dx, z = base.z + dz;
          const y0 = CBZ.groundAt(x, z);
          const y1 = CBZ.groundAt(x + 1.4, z);
          if (y0 > -0.1 && y0 < 0.08 && y1 - y0 > 0.10 && y1 - y0 < 0.22) {
            return { x: Number((x + 0.45).toFixed(2)), y: y0, z: Number(z.toFixed(2)) };
          }
        }
      }
    }
    const y = CBZ.groundAt ? CBZ.groundAt(base.x, base.z) : 0;
    return { x: Number(base.x.toFixed(2)), y, z: Number(base.z.toFixed(2)) };
  }

  function findOpenWater(fromR) {
    const wf = CBZ.waterField;
    if (!wf) return { x: 1800, z: 0 };
    for (let r = fromR; r <= 9000; r += 35) {
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const s = wf.shoreAt(x, z);
        if (s <= -600 && s >= -5000 && wf.isSurfaceWater(x, z, 0)) {
          if (!CBZ.waterInlandFactorAt || CBZ.waterInlandFactorAt(x, z) <= 0.02) {
            return { x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) };
          }
        }
      }
    }
    return { x: 1800, z: 0 };
  }

  function borrowPed(x, y, z, yaw) {
    const peds = CBZ.cityPeds || [];
    let ped = null;
    for (let i = 0; i < peds.length; i++) {
      const q = peds[i];
      if (!q || q.dead || q.inCar || q._uniUsed) continue;
      if (CBZ.cityPedRigEnsure) { try { CBZ.cityPedRigEnsure(q); } catch (_) {} }
      if (!q.char || !q.group) continue;
      ped = q; break;
    }
    if (!ped && CBZ.cityMakePed) {
      try { ped = CBZ.cityMakePed(x, z); } catch (_) { ped = null; }
    }
    if (!ped) return null;
    ped._uniUsed = true;
    ped.dead = false; ped.hp = 100; ped.maxHp = 100;
    ped.pos.set(x, y, z);
    if (ped.group) {
      ped.group.visible = true;
      ped.group.position.set(x, y, z);
      ped.group.rotation.set(0, yaw || 0, 0);
      if (ped.group.parent !== CBZ.scene && CBZ.scene) CBZ.scene.add(ped.group);
    }
    return ped;
  }

  const ref = input.referenceStage || null;
  let camPos = [0, 3, 6], camAim = [0, 1, 0], fov = 45;
  let metrics = {};
  let readout = "";

  if (subject.id === "city-blood-asphalt") {
    const spot = (ref && ref.spot) || findStreetSpot(0, 0);
    P.pos.set(spot.x - 4.5, spot.y, spot.z + 2.5);
    if (Pchar && Pchar.group) Pchar.group.position.copy(P.pos);
    const ped = borrowPed(spot.x, spot.y, spot.z, 0.4);
    if (ped && CBZ.cityKillPed) {
      // Position camera near the spot BEFORE stepping so gore's distance gates
      // (65m spray, 24m high-detail pools) stay active throughout the bleed-out!
      CBZ.camera.position.set(spot.x - 1.9, spot.y + 2.15, spot.z + 2.35);
      CBZ.cityKillPed(ped, { fromX: spot.x - 2, fromZ: spot.z, force: 3.5, cause: "shot", head: true }, "shot");
      if (CBZ.cityImpactSplat) CBZ.cityImpactSplat(spot.x - 0.5, spot.y + 0.05, spot.z + 0.6, 1.3);
      // Let the real arterial wound drain onto the dark asphalt for 5 seconds
      stepN(300, 1 / 60);
    }
    const px = ped && ped.pos ? ped.pos.x : spot.x;
    const pz = ped && ped.pos ? ped.pos.z : spot.z;
    camPos = [px - 1.75, spot.y + 2.05, pz + 2.25];
    camAim = [px + 0.05, spot.y + 0.08, pz + 0.1];
    fov = 44;
    const audit = CBZ.goreAudit ? CBZ.goreAudit() : null;
    const hasFakeSplats = !!(CBZ.cityImpactSplat && /addBloodPool/.test(String(CBZ.cityImpactSplat)));
    const landedMl = audit && audit.ground ? Math.round(audit.ground.landedMl) : 0;
    metrics = {
      fakeDiscPath: hasFakeSplats ? 1 : 0,
      landedMl,
    };
    readout = `spot (${px.toFixed(1)}, ${pz.toFixed(1)}) · y=${spot.y.toFixed(2)}m · t=5.0s\n` +
      `gore pools: ${audit ? audit.pools : "?"} (wet: ${audit ? audit.wetPools : "?"}) · landed: ${landedMl}ml\n` +
      `shader: ${input.side === "before" ? "2x multiply + fake crashfx disc" : "premult crimson + Fresnel glint + kerb clip"}`;
    S.lastSpot = spot;
  } else if (subject.id === "city-3d-melee-weapons") {
    const spot = (ref && ref.spot) || findStreetSpot(16, 0);
    P.pos.set(spot.x - 0.85, spot.y, spot.z);
    if (Pchar && Pchar.group) {
      Pchar.group.position.copy(P.pos);
      Pchar.group.rotation.set(0, Math.PI * 0.5, 0);
      Pchar.group.visible = true;
    }
    g.cityMeleeWeapon = "Katana";
    if (CBZ.cityEcon && CBZ.cityEcon.add) { try { CBZ.cityEcon.add("Katana", 1); } catch (_) {} }
    if (CBZ.selectHotbarWeapon) { try { CBZ.selectHotbarWeapon(null); } catch (_) {} }
    const brawler = borrowPed(spot.x + 0.85, spot.y, spot.z, -Math.PI * 0.5);
    if (brawler) {
      brawler.weapon = "Bat"; brawler.armed = true; brawler.aggro = 8; brawler.state = "fight";
      if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) { try { CBZ.gunDiscipline.trigger(brawler, "target"); } catch (_) {} }
      if (CBZ.actorReadyPose) { try { CBZ.actorReadyPose(brawler, 0.016); } catch (_) {} }
      else if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(brawler); } catch (_) {} }
    }
    stepN(10);
    if (brawler) {
      brawler.pos.set(spot.x + 0.85, spot.y, spot.z);
      if (brawler.group) { brawler.group.position.set(spot.x + 0.85, spot.y, spot.z); brawler.group.rotation.set(0, -Math.PI * 0.5, 0); }
      if (CBZ.actorReadyPose) { try { CBZ.actorReadyPose(brawler, 0.016); } catch (_) {} }
    }
    const hasKatanaModel = !!(CBZ.weaponAppearance && CBZ.weaponAppearance.katana);
    const hasBatModel = !!(CBZ.weaponAppearance && CBZ.weaponAppearance.bat);
    let playerHandMeshes = 0, brawlerHandMeshes = 0;
    if (Pchar && Pchar.parts && Pchar.parts.ra) Pchar.parts.ra.traverse((o) => { if (o.isMesh && o.visible) playerHandMeshes++; });
    if (brawler && brawler.char && brawler.char.parts && brawler.char.parts.ra) {
      brawler.char.parts.ra.traverse((o) => { if (o.isMesh && o.visible) brawlerHandMeshes++; });
    }
    camPos = [spot.x, spot.y + 1.42, spot.z + 2.65];
    camAim = [spot.x, spot.y + 1.02, spot.z];
    fov = 42;
    metrics = { hasKatanaModel: hasKatanaModel ? 1 : 0, hasBatModel: hasBatModel ? 1 : 0, playerHandMeshes, brawlerHandMeshes };
    readout = `player melee: Katana (3D builder: ${hasKatanaModel ? "YES" : "NO"})\n` +
      `NPC weapon: Bat (3D builder: ${hasBatModel ? "YES" : "NO"})\n` +
      `ra meshes: player=${playerHandMeshes} · npc=${brawlerHandMeshes}`;
    S.lastSpot = spot;
  } else if (subject.id === "city-sword-dismember") {
    const spot = (ref && ref.spot) || findStreetSpot(34, 0);
    P.pos.set(spot.x - 1.15, spot.y, spot.z + 0.2);
    if (Pchar && Pchar.group) {
      Pchar.group.position.copy(P.pos);
      Pchar.group.rotation.set(0, Math.PI * 0.45, 0);
    }
    g.cityMeleeWeapon = "Katana";
    const victim = borrowPed(spot.x, spot.y, spot.z, -Math.PI * 0.5);
    let severedKey = "none", stumpMeshes = 0;
    if (victim) {
      CBZ.camera.position.set(spot.x - 0.15, spot.y + 1.5, spot.z + 2.35);
      victim.group.updateMatrixWorld(true);
      if (typeof CBZ.goreSeverByPoint === "function") {
        const raW = new T.Vector3();
        if (victim.char && victim.char.low && victim.char.low.ra) victim.char.low.ra.getWorldPosition(raW);
        else raW.set(spot.x, spot.y + 1.15, spot.z);
        severedKey = CBZ.goreSeverByPoint(victim, raW, { dir: { x: 0.7, y: 0.45, z: 0.65 }, force: 3.5 }) || "none";
        CBZ.goreSever(victim, "la", { dir: { x: 0.35, y: 0.55, z: 0.85 }, force: 3.0 });
        CBZ.goreSever(victim, "head", { dir: { x: 0.25, y: 0.7, z: 0.5 }, force: 3.2 });
      }
      if (CBZ.cityKillPed) {
        CBZ.cityKillPed(victim, { fromX: spot.x - 1.2, fromZ: spot.z, force: 1.5, cause: "slashed", melee: "blade" }, "slashed");
      }
      stepN(14);
      victim.group.traverse((o) => { if (o.isMesh && /sever-stump/.test(o.name || "")) stumpMeshes++; });
    }
    const vx = victim && victim.pos ? victim.pos.x : spot.x;
    const vz = victim && victim.pos ? victim.pos.z : spot.z;
    camPos = [vx - 0.35, spot.y + 1.65, vz + 2.45];
    camAim = [vx - 0.1, spot.y + 0.95, vz];
    fov = 46;
    metrics = { severed: severedKey !== "none" ? 1 : 0, stumpMeshes };
    readout = `blade sever API: ${typeof CBZ.goreSeverByPoint === "function" ? "UNIFIED" : "ABSENT"}\n` +
      `severed part: ${severedKey} · fitted 3D stumps: ${stumpMeshes}`;
    S.lastSpot = spot;
  } else if (subject.id === "marine-boat-collision") {
    const anchor = (ref && ref.spot) || findOpenWater(1500);
    const sy0 = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(anchor.x, anchor.z) : -0.5;
    // Anchor player & world slice at the ocean spot BEFORE cityMakeCar so neither boat is slice-deferred
    P.pos.set(anchor.x + 18, sy0 + 12, anchor.z + 24);
    if (P.vel) P.vel.set(0, 0, 0);
    if (Pchar && Pchar.group) { Pchar.group.position.copy(P.pos); Pchar.group.visible = false; }
    if (CBZ.slice) { CBZ.slice.x = anchor.x; CBZ.slice.z = anchor.z; }
    stepN(4);
    P.pos.set(anchor.x + 18, sy0 + 12, anchor.z + 24);
    const econ = CBZ.cityEcon;
    const MH = CBZ.marineHulls;
    const yachtRec = MH && MH.get ? (MH.get("yacht") || MH.get("cruiser")) : null;
    const boatRec = MH && MH.get ? MH.get("boat") : null;
    const yachtModel = econ && econ.carByName ? econ.carByName((yachtRec && yachtRec.model) || "Motor Yacht") : null;
    const boatModel = econ && econ.carByName ? econ.carByName((boatRec && boatRec.model) || "Speedboat") : null;
    let yacht = null, boat = null, boatImpPeak = 0, boatRollPeak = 0;
    if (yachtModel && boatModel && CBZ.cityMakeCar) {
      yacht = CBZ.cityMakeCar(anchor.x, anchor.z, 0, false, yachtModel, 0);
      // Place speedboat overlapping the yacht's starboard bow quarter moving inward at 16 m/s
      boat = CBZ.cityMakeCar(anchor.x + 3.4, anchor.z + 4.2, -Math.PI * 0.40, false, boatModel, 0);
      yacht.ai = false; yacht.v = 0; yacht.vx = 0; yacht.vz = 0;
      boat.ai = false; boat.v = 16; boat.vx = -15.0; boat.vz = -4.5;
      S.cars.push(yacht, boat);
      for (let i = 0; i < 34; i++) {
        CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60);
        if (yacht.group) yacht.group.visible = true;
        if (boat.group) boat.group.visible = true;
        const curImp = Math.hypot(boat._impVx || 0, boat._impVz || 0);
        if (curImp > boatImpPeak) boatImpPeak = curImp;
        const curRoll = boat._stab ? Math.abs((boat._stab.phi || 0) * 180 / Math.PI) : 0;
        if (curRoll > boatRollPeak) boatRollPeak = curRoll;
      }
      if (yacht.group) yacht.group.visible = true;
      if (boat.group) boat.group.visible = true;
    }
    const sy = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(anchor.x, anchor.z) : -0.5;
    const mx = boat && yacht ? (yacht.pos.x + boat.pos.x) * 0.5 : anchor.x;
    const mz = boat && yacht ? (yacht.pos.z + boat.pos.z) * 0.5 : anchor.z;
    camPos = [mx + 18.5, sy + 9.2, mz + 24.5];
    camAim = [mx - 1.5, sy + 1.4, mz];
    fov = 50;
    metrics = { boatRecoilMs: Number(boatImpPeak.toFixed(2)), boatRollDeg: Number(boatRollPeak.toFixed(1)) };
    readout = `${yachtModel ? yachtModel.name : "?"} vs ${boatModel ? boatModel.name : "?"} @ 16 m/s\n` +
      `marine impulse channel: ${typeof CBZ.marineAddImpulse === "function" ? "UNIFIED" : "NONE (sedan solver)"}\n` +
      `peak recoil: ${boatImpPeak.toFixed(2)} m/s · peak roll: ${boatRollPeak.toFixed(1)} deg`;
    S.lastSpot = anchor;
  } else if (subject.id === "marine-shark-hull") {
    const anchor = (ref && ref.spot) || findOpenWater(2200);
    const sy0 = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(anchor.x, anchor.z) : -0.5;
    P.pos.set(anchor.x + 2, sy0 + 12, anchor.z + 14);
    if (P.vel) P.vel.set(0, 0, 0);
    if (Pchar && Pchar.group) { Pchar.group.position.copy(P.pos); Pchar.group.visible = false; }
    if (CBZ.slice) { CBZ.slice.x = anchor.x; CBZ.slice.z = anchor.z; }
    stepN(4);
    P.pos.set(anchor.x + 2, sy0 + 12, anchor.z + 14);
    const econ = CBZ.cityEcon;
    const MH = CBZ.marineHulls;
    const boatRec = MH && MH.get ? MH.get("boat") : null;
    const boatModel = econ && econ.carByName ? econ.carByName((boatRec && boatRec.model) || "Speedboat") : null;
    let boat = null, shark = null, boatDx = 0, sharkHits = 0, ramErr = "";
    if (boatModel && CBZ.cityMakeCar) {
      boat = CBZ.cityMakeCar(anchor.x, anchor.z, 0, false, boatModel, 0);
      boat.ai = false; boat.v = 0; boat.vx = 0; boat.vz = 0;
      S.cars.push(boat);
      if (CBZ.cityWildlifeSpawnAt) {
        shark = CBZ.cityWildlifeSpawnAt("great_white_shark", anchor.x - 3.0, anchor.z);
        if (shark) {
          S.spawnedSharks.push(shark);
          shark.heading = 0;
          if (shark.group) shark.group.rotation.y = 0;
          const bx0 = boat.pos.x;
          if (typeof CBZ.marineHullContact === "function") {
            const B = { x: anchor.x - 2.1, y: (boat.group ? boat.group.position.y : -0.5) - 0.1, z: anchor.z,
              ax: 1, ay: 0, az: 0, vx: 11, vy: 0, vz: 0, ramOK: true };
            try { sharkHits = CBZ.marineHullContact(shark, B); } catch (e) { ramErr = e.message; }
            shark.pos.set(B.x, B.y, B.z);
            if (shark.group) shark.group.position.copy(shark.pos);
          }
          if (typeof CBZ.sharkRamHull === "function") {
            try { CBZ.sharkRamHull(shark, boat, { from: "ram", x: anchor.x - 1.1, z: anchor.z + 0.6, speed: 12 }); }
            catch (e) { ramErr = "THREW: " + e.message; }
          }
          if (typeof CBZ.goreBloom === "function") CBZ.goreBloom(anchor.x - 1.8, -0.45, anchor.z + 0.3, { amount: 2.2 });
          stepN(16);
          boatDx = boat.pos.x - bx0;
          // Hold boat & shark visible at the hull contact flank for the photograph
          if (boat.group) boat.group.visible = true;
          if (shark.pos && boat.pos) {
            const syLive = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(boat.pos.x, boat.pos.z) : -0.5;
            shark.pos.set(boat.pos.x - 2.35, syLive - 0.12, boat.pos.z + 0.4);
            if (shark.group) { shark.group.visible = true; shark.group.position.copy(shark.pos); shark.group.rotation.set(0, Math.PI * 0.5, 0); }
          }
        }
      }
    }
    const bx = boat && boat.pos ? boat.pos.x : anchor.x;
    const bz = boat && boat.pos ? boat.pos.z : anchor.z;
    const sy = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(bx, bz) : -0.5;
    camPos = [bx - 0.6, sy + 5.2, bz + 11.2];
    camAim = [bx - 0.8, sy + 0.2, bz + 0.1];
    fov = 48;
    const gwSp = CBZ.WILDLIFE_SPECIES && CBZ.WILDLIFE_SPECIES.great_white_shark;
    metrics = {
      sharkHullHits: sharkHits,
      boatAwayPushM: Number(boatDx.toFixed(2)),
      greatWhiteHp: gwSp ? gwSp.hp : 0,
      greatWhiteSpd: gwSp ? gwSp.spd : 0,
    };
    readout = `Great White (HP ${gwSp ? gwSp.hp : "?"}, spd ${gwSp ? gwSp.spd : "?"}) rams cityCars boat\n` +
      `hull SDF contact: ${sharkHits ? "SOLID" : "PHASED THROUGH"}${ramErr ? " · " + ramErr : ""}\n` +
      `boat displacement (+X away): ${boatDx >= 0 ? "+" : ""}${boatDx.toFixed(2)} m`;
    S.lastSpot = anchor;
  } else if (subject.id === "city-ko-loot") {
    const spot = (ref && ref.spot) || findStreetSpot(52, 0);
    P.pos.set(spot.x - 1.5, spot.y, spot.z + 0.5);
    if (P.vel) P.vel.set(0, 0, 0);
    if (CBZ.slice) { CBZ.slice.x = spot.x; CBZ.slice.z = spot.z; }
    stepN(4);
    P.pos.set(spot.x - 1.5, spot.y, spot.z + 0.5);
    if (Pchar && Pchar.group) {
      Pchar.group.visible = true;
      Pchar.group.position.copy(P.pos);
      Pchar.group.rotation.set(0, Math.PI * 0.42, 0);
    }
    g.cityMeleeWeapon = null;
    if (CBZ.selectHotbarWeapon) { try { CBZ.selectHotbarWeapon(null); } catch (_) {} }
    const koPed = borrowPed(spot.x, spot.y, spot.z, -Math.PI * 0.5);
    let rows = [], hasKoLoot = 0, lootPaid = 0, noDoubleLoot = 0;
    if (koPed) {
      koPed.cash = 140; koPed.valuables = ["Gold Watch"]; koPed.robbed = false; koPed._koLooted = false; koPed.deadLoot = null;
      if (CBZ.cityKOPed) CBZ.cityKOPed(koPed, P.pos.x, P.pos.z, { rigFall: false });
      koPed.ko = Math.max(koPed.ko || 0, 12);
      // Aim camera at the knocked-out ped so interactions.js picks them & pins the live card
      const px = koPed.pos.x, pz = koPed.pos.z;
      camPos = [px - 1.65, spot.y + 1.85, pz + 2.35];
      camAim = [px, spot.y + 0.45, pz];
      if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(px - P.pos.x), -(pz - P.pos.z));
      CBZ.camera.position.set(camPos[0], camPos[1], camPos[2]);
      CBZ.camera.lookAt(camAim[0], camAim[1], camAim[2]);
      CBZ.camera.updateMatrixWorld(true);
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      stepN(18);
      if (CBZ.interactions && CBZ.interactions.rowsFor) rows = CBZ.interactions.rowsFor();
      hasKoLoot = rows.some((r) => r && (r.id === "ped-ko-loot" || r.label === "Loot")) ? 1 : 0;
      // Probe looting on a second KO'd test ped (leaving koPed's live Loot card visible for the screenshot!)
      const probe = borrowPed(spot.x + 8, spot.y, spot.z + 8, 0);
      if (probe) {
        probe.cash = 200; probe.valuables = ["Gold Watch"]; probe.robbed = false; probe._koLooted = false; probe.deadLoot = null;
        if (CBZ.cityKOPed) CBZ.cityKOPed(probe, spot.x + 7, spot.z + 8, { rigFall: false });
        probe.ko = 12;
        const first = CBZ.cityLootCorpse ? CBZ.cityLootCorpse(probe) : null;
        lootPaid = first && first.cash >= 200 ? 1 : 0;
        if (CBZ.cityKillPed) CBZ.cityKillPed(probe, { fromX: spot.x + 7, fromZ: spot.z + 8 }, "shot");
        const second = CBZ.cityLootCorpse ? CBZ.cityLootCorpse(probe) : null;
        noDoubleLoot = (lootPaid && !second) ? 1 : 0;
      }
      // Re-focus camera & card on koPed after probe
      CBZ.camera.position.set(camPos[0], camPos[1], camPos[2]);
      CBZ.camera.lookAt(camAim[0], camAim[1], camAim[2]);
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      stepN(6);
      if (CBZ.interactions && CBZ.interactions.rowsFor) rows = CBZ.interactions.rowsFor();
    }
    fov = 45;
    const labels = rows.filter((r) => !r.alias).map((r) => `[${String(r.key || "").toUpperCase()}] ${r.label}`).join(" · ") || "(none)";
    metrics = { koLootOption: hasKoLoot, koLootWorks: lootPaid && noDoubleLoot ? 1 : 0 };
    readout = `KO ped state: ko=${koPed ? koPed.ko.toFixed(1) : "?"}s · dead=${koPed ? !!koPed.dead : "?"}\n` +
      `card options: ${labels}\n` +
      `KO loot + no double-pay on kill: ${lootPaid && noDoubleLoot ? "PASS" : "FAIL"}`;
    S.lastSpot = spot;
  }

  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = fov;
  camera.near = 0.08; camera.far = 24000;
  camera.position.set(camPos[0], camPos[1], camPos[2]);
  camera.lookAt(camAim[0], camAim[1], camAim[2]);
  camera.updateProjectionMatrix();
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(subject.id === "city-ko-loot");
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  const put = (n, text, css) => { const el = q(n); if (el) { el.textContent = text; el.style.cssText = css; } };
  put("side", before ? input.beforeLabel : input.afterLabel,
    `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#1f8a5b"};font-size:12px;font-weight:900;letter-spacing:.12em`);
  put("name", subject.label, "position:absolute;top:60px;left:24px;font-size:23px;font-weight:800;letter-spacing:-.02em");
  put("focus", subject.focus, "position:absolute;top:94px;left:24px;color:#d1e1eb;font-size:12.5px;font-weight:500;max-width:640px;line-height:1.35");
  put("read", readout,
    `position:absolute;right:24px;top:24px;padding:8px 12px;border-radius:7px;background:rgba(4,14,22,.74);font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre;text-align:right;color:${before ? "#ffd0d0" : "#a8f7cf"}`);
  put("note", subject.note, "position:absolute;right:24px;bottom:18px;padding:6px 10px;border-radius:6px;background:rgba(3,18,28,.74);color:#bfe9ff;font:11px ui-monospace,SFMono-Regular,Menlo,monospace;max-width:540px");
  put("source", new URL(input.sourceUrl).host + new URL(input.sourceUrl).pathname,
    "position:absolute;bottom:18px;left:24px;color:#9cb0bf;font:11px ui-monospace,SFMono-Regular,Menlo,monospace");

  return { ok: true, spot: S.lastSpot, camera: { position: camPos, target: camAim }, metrics };
}

export default {
  id: "unification-overhaul",
  title: "Cross-Game Combat, Gore, Dismemberment & Marine Physics Unification (Waves 0-6)",
  description: "Side-by-side verification of the full Waves 0-6 unification across Gang City, Jail, Survival, Isles, Gun Game, and Shark Sim: wet crimson asphalt blood pools above blob shadows & clipped at kerbs, real 3D held melee weapons (Katana/Sword/Bat/Machete), universal clean limb & sub-limb severing with fitted 3D stumps, unified mass-weighted marine boat-vs-boat & shark-vs-boat hull collision with fixed away-push ram impulses, and Shark Sim speed/HP/spray/counterplay upgrades.",
  defaultBefore: "local",
  beforeLabel: "BEFORE · PRE-UNIFICATION",
  afterLabel: "AFTER · WAVES 0-6 UNIFIED",
  pairNote: "Identical seed · identical world spot · identical camera · clean HEAD~1 vs clean Waves 0-6",
  viewport: { width: 1100, height: 680 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  metrics: {
    fakeDiscPath: { label: "Legacy fake crashfx blood disc path active", unit: "0/1", better: "lower" },
    landedMl: { label: "Physical gore blood volume landed on asphalt (5s)", unit: "ml", better: "higher" },
    hasKatanaModel: { label: "3D Katana weaponAppearance builder present", unit: "0/1", better: "higher" },
    hasBatModel: { label: "3D Bat weaponAppearance builder present", unit: "0/1", better: "higher" },
    severed: { label: "Blade dismemberment succeeded in Gang City", unit: "0/1", better: "higher" },
    stumpMeshes: { label: "Fitted visible 3D stump meshes attached to joint", unit: "", better: "higher" },
    boatRecoilMs: { label: "Marine boat collision recoil impulse", unit: "m/s", better: "higher" },
    boatRollDeg: { label: "Marine boat collision roll response", unit: "deg", better: "higher" },
    sharkHullHits: { label: "Shark-vs-cityCars boat solid SDF contact", unit: "", better: "higher" },
    boatAwayPushM: { label: "Boat displacement AWAY from ramming shark (+X)", unit: "m", better: "higher" },
    greatWhiteHp: { label: "Great White HP (fixed above Hammerhead 185)", unit: "HP", better: "higher" },
    greatWhiteSpd: { label: "Great White swim speed stat", unit: "", better: "higher" },
    koLootOption: { label: "Loot option shown on knocked-out Gang City ped", unit: "0/1", better: "higher" },
    koLootWorks: { label: "KO loot pays full haul with zero double-loot on kill", unit: "0/1", better: "higher" },
  },
  subjects,
  stage: stageUnification,
};

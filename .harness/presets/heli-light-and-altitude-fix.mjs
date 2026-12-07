/* HELICOPTER SEARCHLIGHTS, ALTITUDE & GROUND-SHOOTING FIXES
   Before/after visual verification preset for Gang City.
   Covers:
     1. Daytime Police Air-1 — realistic altitude & subtle sunlit searchlight vs fake vertical yellow cone from 85–150 m
     2. Nighttime Police Air-1 — volumetric Fresnel-faded xenon beam + belly lens glare + 3D street illumination
     3. Nighttime Searchlight Pool Close-Up — soft elliptical xenon cookie on groundDecalY vs hard yellow polygon at y=0.07
     4. Nighttime Building Occlusion — slanted raycast stops beam on facade/roof vs stabbing through/disconnected
     5. Air-1 4★ Engaged Combat View — close-support 42 m AGL orbit + firing-altitude gate vs stratospheric sniping
     6. 5★ Military Gunship (Apache) at Night — nose-turret volumetric searchlight + 48 m tactical CAS orbit */

const subjects = [
  {
    id: "air1-day-altitude-light",
    label: "Daytime Air-1 — Flight Altitude & Sunlit Searchlight",
    focus: "Clear midday 4★ pursuit looking north up Main St toward orbiting Air-1. BEFORE: tiny helicopter at 85–150 m AGL dangling a fake flat solid yellow cylinder straight down (60–130 m away from the hard yellow polygon pool) at full opacity in noon sunlight. AFTER: descended cleanly to ~42 m AGL close-support orbit with a crisp white belly lens glare and whisper-subtle sunlit volumetric haze aimed directly into the street pool.",
    shot: "air1-day-altitude-light",
    phase: 0.28,
  },
  {
    id: "air1-night-volumetric-beam",
    label: "Nighttime Air-1 — Volumetric Xenon Beam & Street Illumination",
    focus: "Nighttime 4★ pursuit framing the player, parked cruiser, and orbiting Air-1 over the avenue. BEFORE: disconnected vertical yellow plastic funnel high overhead + flat hard-edged yellow circle on asphalt with zero 3D lighting. AFTER: atmospheric xenon-white volumetric beam anchored on Air-1's belly gimbal aiming directly into a soft elliptical pool with real 3D PointLight illumination and directional lens glare.",
    shot: "air1-night-volumetric-beam",
    phase: 0.88,
  },
  {
    id: "air1-night-pool-closeup",
    label: "Nighttime Searchlight Pool — Soft Elliptical Cookie & Curb Grounding",
    focus: "Elevated close-up of Air-1's spotlight pool landing across asphalt, crosswalk, and curb beside a patrol car. BEFORE: sharp 22-sided flat yellow disc hardcoded at y=0.07 slicing under sidewalks with zero radial falloff or 3D lighting. AFTER: soft Gaussian xenon cookie stretched elliptically along the beam's slant angle on groundDecalY, lighting up the asphalt markings, curb, and car bodywork.",
    shot: "air1-night-pool-closeup",
    phase: 0.88,
  },
  {
    id: "air1-night-building-occlusion",
    label: "Nighttime Searchlight — Building Wall & Roof Occlusion",
    focus: "Elevated open-avenue view while Air-1 orbits east of a downtown building and tracks the player tucked beside its shaded west wall. BEFORE: searchlight ignores intervening walls (cone hangs straight down under the hull while the flat yellow disc sits on the street behind solid masonry). AFTER: slanted CBZ.losRaycast terminates the volumetric shaft cleanly on the struck roof/facade with ZERO light bleeding through onto the player.",
    shot: "air1-night-building-occlusion",
    phase: 0.88,
  },
  {
    id: "air1-engaged-combat-view",
    label: "Air-1 4★ Combat Orbit — Close-Support Altitude & Shooting Envelope",
    focus: "Golden-hour over-the-shoulder view up the avenue toward engaged Air-1 at 4★. BEFORE: distant speck 85–150 m up (130–240 m slant) sniping ground targets with a carbine even before descending. AFTER: dramatic ~42 m AGL tactical orbit (~60 m slant) where the crew and door gunner are visible, shootable with rifles/RPGs, and strictly blocked from firing above 56 m height.",
    shot: "air1-engaged-combat-view",
    phase: 0.48,
  },
  {
    id: "gunship-5star-night-attack",
    label: "5★ Military Gunship (Apache) — Volumetric Searchlight & CAS Orbit",
    focus: "Nighttime 5★ military escalation with Fort Brandt's AH-64 Apache gunship orbiting downtown. BEFORE: high-altitude 95–165 m orbit (187–300 m slant) dangling a disconnected straight-down yellow tube while firing from crazy height. AFTER: swoops down to ~48 m AGL (~67 m orbit) with nose-turret volumetric searchlight, TADS lens glare, and strict close-air-support firing envelope.",
    shot: "gunship-5star-night-attack",
    phase: 0.86,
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
  const keepPlayerSafeAndWanted = (n) => {
    const g = CBZ.game, P = CBZ.player;
    if (P) {
      P.dead = false; P.hp = 100; P.surrender = false; P.surrenderT = 0; P.crouch = false;
    }
    if (g) {
      g.busted = false; g.invuln = 999;
      if (g.state === "paused" || g.state === "busted" || g.state === "dead") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
    }
    // Keep foot cops back >= 22 m so nobody arrests/busts the stationary player mid-capture
    if (P && P.pos && CBZ.cityCops) {
      for (let i = 0; i < CBZ.cityCops.length; i++) {
        const c = CBZ.cityCops[i];
        if (!c || c.dead || c._airPilot || !c.pos) continue;
        c._arrestingPlayer = false; c._arresting = false;
        const dx = c.pos.x - P.pos.x, dz = c.pos.z - P.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 22) {
          const ang = d > 0.1 ? Math.atan2(dz, dx) : (i * 1.7);
          c.pos.x = P.pos.x + Math.cos(ang) * 28;
          c.pos.z = P.pos.z + Math.sin(ang) * 28;
          if (c.group) c.group.position.set(c.pos.x, c.pos.y, c.pos.z);
        }
      }
    }
    if (n && g) {
      const reason = n >= 5 ? "military escalation" : "staged pursuit";
      if ((g.wanted | 0) < n) {
        if (CBZ.cityRaiseStars) { try { CBZ.cityRaiseStars(n, reason); } catch (_) {} }
        else if (CBZ.cityAddStars) { try { CBZ.cityAddStars(n, reason); } catch (_) {} }
      }
      const th = CBZ.CITY && CBZ.CITY.starHeat && CBZ.CITY.starHeat[n];
      if (th != null && (g.heat || 0) < th + 50) g.heat = th + 80;
      if ((g.wanted | 0) < n) g.wanted = n;
      if (P && P.pos) g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now || 0 };
    }
  };
  const tick = (n, dt, phase, wantStars) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepPlayerSafeAndWanted(wantStars);
      try { CBZ.stepSim(step); } catch (_) {}
      keepPlayerSafeAndWanted(wantStars);
    }
  };

  let S = window.__heliFixSeq;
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
    await wait(400);
    tick(25, 1 / 30, 0.28, 0);

    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return { ok: false, error: "arena missing" };
    const cx = A.center ? A.center.x : 0, cz = A.center ? A.center.z : -700;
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
    const openX = vx;
    const openZ = bestH ? bestH.z : vz;
    const gy = (x, z) => {
      try {
        if (A.groundDecalY) { const v = +A.groundDecalY(x, z); if (isFinite(v)) return v; }
        if (CBZ.floorAt) { const v = +CBZ.floorAt(x, z); if (isFinite(v)) return v; }
      } catch (_) {}
      return 0;
    };

    // Place a parked patrol car on the intersection flank for 3D light reference
    let propCar = null;
    try {
      if (CBZ.cityMakeCar) {
        propCar = CBZ.cityMakeCar(openX + 5.2, openZ + 4.5, 0, { kind: "sedan" });
        if (propCar) {
          propCar.ai = false; propCar.v = 0; propCar.reckless = false;
          if (CBZ.cityMarkCruiser) try { CBZ.cityMarkCruiser(propCar); } catch (_) {}
        }
      }
    } catch (_) {}

    // Pick the VERY CLOSEST solid building right on a corner of this intersection
    let occLot = null, occD = 1e9;
    for (const lot of (A.lots || [])) {
      const b = lot && lot.building;
      if (!b || b.park) continue;
      const h = +b.h || ((+b.storeys || 0) * (+b.FH || 3.2));
      if (h < 10 || h > 60) continue;
      const lx = isFinite(+b.ox) ? +b.ox : +lot.cx;
      const lz = isFinite(+b.oz) ? +b.oz : +lot.cz;
      const d = Math.hypot(lx - openX, lz - openZ);
      if (d > 10 && d < 65 && d < occD) {
        occD = d;
        occLot = { x: lx, z: lz, w: +b.w || +lot.w || 18, d: +b.d || +lot.d || 18, h };
      }
    }

    S = window.__heliFixSeq = { A, openX, openZ, gy, propCar, occLot };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const A = S.A, P = CBZ.player, cam = CBZ.camera;
  const setPlayer = (x, z) => {
    const y = S.gy(x, z);
    P.pos.set(x, y, z);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (_) {} }
    if (CBZ.game) CBZ.game.cityLastKnown = { x, z, t: CBZ.now || 0 };
  };
  const setCam = (ex, ey, ez, lx, ly, lz, fov) => {
    if (CBZ.cineCam) { try { CBZ.cineCam.active = false; } catch (_) {} }
    cam.fov = fov || 64;
    cam.aspect = (input.width || 1280) / (input.height || 720);
    cam.position.set(ex, ey, ez);
    cam.lookAt(lx, ly, lz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };
  const findSearchlightMetrics = (heliPos) => {
    let coneObj = null, poolObj = null, glareObj = null;
    const cones = [], pools = [], glares = [];
    A.root.traverse((o) => {
      if (!o || !o.visible) return;
      if (o.name === "heli-searchlight-cone") cones.push(o);
      else if (o.name === "heli-searchlight-pool") pools.push(o);
      else if (o.name === "heli-searchlight-glare") glares.push(o);
      else if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xfff3c0) {
        if (o.geometry && o.geometry.type === "CylinderGeometry") cones.push(o);
        else if (o.geometry && o.geometry.type === "CircleGeometry") pools.push(o);
      }
    });
    const wp = new THREE.Vector3();
    let bestCD = 1e9;
    for (const c of cones) {
      c.getWorldPosition(wp);
      const d = heliPos ? Math.hypot(wp.x - heliPos.x, wp.z - heliPos.z) : 0;
      if (d < bestCD) { bestCD = d; coneObj = c; }
    }
    let bestPD = 1e9;
    for (const p of pools) {
      p.getWorldPosition(wp);
      const d = Math.hypot(wp.x - P.pos.x, wp.z - P.pos.z);
      if (d < bestPD) { bestPD = d; poolObj = p; }
    }
    let bestGD = 1e9;
    for (const gl of glares) {
      gl.getWorldPosition(wp);
      const d = heliPos ? Math.hypot(wp.x - heliPos.x, wp.z - heliPos.z) : 0;
      if (d < bestGD) { bestGD = d; glareObj = gl; }
    }
    let coneFootErrM = -1, coneOpacity = -1, poolY = -1;
    const poolW = new THREE.Vector3();
    if (poolObj) { poolObj.getWorldPosition(poolW); poolY = +poolW.y.toFixed(2); }
    if (coneObj && poolObj) {
      coneObj.updateMatrixWorld(true);
      const foot = new THREE.Vector3();
      if (coneObj.name === "heli-searchlight-cone") {
        foot.set(0, 1, 0).applyMatrix4(coneObj.matrixWorld);
        coneOpacity = +(coneObj.material.uniforms && coneObj.material.uniforms.uOpacity ? coneObj.material.uniforms.uOpacity.value : 0).toFixed(3);
      } else {
        foot.set(0, -0.5, 0).applyMatrix4(coneObj.matrixWorld);
        coneOpacity = +(coneObj.material.opacity || 0).toFixed(3);
      }
      coneFootErrM = +foot.distanceTo(poolW).toFixed(1);
    }
    return {
      coneFootErrM, coneOpacity, poolY,
      hasGlare: !!(glareObj && glareObj.visible),
      poolPos: poolObj ? [+poolW.x.toFixed(1), +poolW.y.toFixed(2), +poolW.z.toFixed(1)] : null,
    };
  };

  const settleAir1North = (phase) => {
    setPlayer(S.openX, S.openZ);
    const t0 = Date.now();
    let settled = 0;
    for (let step = 0; step < 900 && Date.now() - t0 < 70000; step++) {
      setPlayer(S.openX, S.openZ);
      tick(2, 1 / 20, phase, 4);
      const hp = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (!hp) continue;
      const dx = hp.x - P.pos.x, dz = hp.z - P.pos.z, hd = Math.hypot(dx, dz);
      if (hd < 210 && hp.y > 24) {
        settled++;
        if (settled >= 85 && dz > 18 && Math.abs(dx) < dz * 0.55) break;
      }
    }
    return CBZ.cityChopperPos && CBZ.cityChopperPos();
  };

  const frameAvenueNorth = (hp, backZ, camH, lookUp, fov) => {
    const py = P.pos.y || 0;
    const ex = S.openX - 1.4;
    const ez = S.openZ - backZ;
    const ey = Math.max(S.gy(ex, ez) + camH, py + camH);
    const lx = S.openX + Math.max(-14, Math.min(14, (hp.x - S.openX) * 0.35));
    const lz = S.openZ + 32;
    const ly = py + lookUp;
    setCam(ex, ey, ez, lx, ly, lz, fov || 68);
  };

  const shotId = sub.shot || sub.id;
  const phase = sub.phase != null ? sub.phase : 0.88;
  const metrics = {};

  if (shotId === "air1-day-altitude-light" || shotId === "air1-night-volumetric-beam" || shotId === "air1-engaged-combat-view") {
    const hp = settleAir1North(phase);
    if (!hp) return { ok: false, error: "Air-1 not spawned" };
    if (shotId === "air1-engaged-combat-view") {
      frameAvenueNorth(hp, 18, 2.1, 23, 68);
    } else {
      frameAvenueNorth(hp, 26, 2.8, 24, 68);
    }
    const gndY = S.gy(hp.x, hp.z);
    const agl = +(hp.y - gndY).toFixed(1);
    const horiz = +Math.hypot(hp.x - P.pos.x, hp.z - P.pos.z).toFixed(1);
    const slant = +Math.hypot(horiz, hp.y - (P.pos.y || 0)).toFixed(1);
    const slm = findSearchlightMetrics(hp);
    const spec = CBZ.heliSpec ? CBZ.heliSpec("police") : null;
    const highFireAllowed = CBZ.heliCanFire
      ? (CBZ.heliCanFire(P.pos.x + 60, (P.pos.y || 0) + 120, P.pos.z, P, spec ? spec.maxFireDy : 56, spec ? spec.gunRange : 95, 62) ? 1 : 0)
      : 1;
    Object.assign(metrics, {
      aglM: agl, horizM: horiz, slantM: slant,
      coneFootErrM: slm.coneFootErrM, coneOpacity: slm.coneOpacity,
      hasGlare: slm.hasGlare ? 1 : 0, highFireBlocked: highFireAllowed ? 0 : 1,
      nightAmount: +(CBZ.nightAmount || 0).toFixed(2),
    });
  } else if (shotId === "air1-night-pool-closeup") {
    settleAir1North(phase);
    // Keep player right beside the parked cruiser on the intersection crosswalk
    setPlayer(S.openX + 2.8, S.openZ + 2.5);
    tick(30, 1 / 20, phase, 4);
    const hp = CBZ.cityChopperPos && CBZ.cityChopperPos();
    const slm = findSearchlightMetrics(hp);
    const px = slm.poolPos ? slm.poolPos[0] : P.pos.x;
    const pz = slm.poolPos ? slm.poolPos[2] : P.pos.z;
    const py = S.gy(px, pz);
    setCam(S.openX - 6.5, py + 12.0, S.openZ - 16.0, px + 1.2, py + 0.6, pz + 1.0, 52);
    Object.assign(metrics, {
      poolY: slm.poolY, coneFootErrM: slm.coneFootErrM,
      nightAmount: +(CBZ.nightAmount || 0).toFixed(2),
    });
  } else if (shotId === "air1-night-building-occlusion") {
    const B = S.occLot;
    if (!B) return { ok: false, error: "no occlusion building found" };
    // Stand player on the open-avenue side of the corner building, and wait
    // until Air-1 orbits to the OPPOSITE side so the building stands squarely
    // between Air-1 and the player!
    const sideX = S.openX >= B.x ? 1 : -1;
    const px = B.x + sideX * (B.w * 0.5 + 4.2);
    const pz = B.z;
    setPlayer(px, pz);
    const t0 = Date.now();
    for (let step = 0; step < 650 && Date.now() - t0 < 55000; step++) {
      setPlayer(px, pz);
      tick(2, 1 / 20, phase, 4);
      const hp = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (!hp) continue;
      if ((hp.x - B.x) * sideX < -12 && Math.abs(hp.z - B.z) < 42 && hp.y > 24) break;
    }
    const hp2 = CBZ.cityChopperPos && CBZ.cityChopperPos();
    // Place camera squarely over the WIDE OPEN intersection corner opposite B
    // (guaranteed zero skyscrapers beside the lens), framing BOTH the building's
    // rooftop/facade catching Air-1's beam AND the shaded avenue curb beside P!
    const camX = S.openX + sideX * 6.0;
    const camZ = S.openZ + 10.0;
    const camY = Math.max(22.0, B.h + 10.0);
    setCam(camX, camY, camZ, B.x, B.h * 0.75, B.z, 66);
    const slm = findSearchlightMetrics(hp2);
    const painted = CBZ.cityChopperPaints ? (CBZ.cityChopperPaints() ? 1 : 0) : -1;
    Object.assign(metrics, {
      coneFootErrM: slm.coneFootErrM, poolY: slm.poolY,
      paintedThroughWall: painted, buildingH: +B.h.toFixed(1),
    });
  } else if (shotId === "gunship-5star-night-attack") {
    // Stage on open Brandt Road just outside Fort Brandt using the real
    // worldOff("military") coordinates: briefly visit the base so citystream.js
    // builds it and parks its AH-64 Apaches, then step to bx + 480 (> BOARD_VIEW
    // 420 m) so the Apache scrambles immediately and flies straight overhead!
    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const bx = -620 + mOff.dx, bz = -700 + mOff.dz;
    setPlayer(bx + 180, bz);
    for (let w = 0; w < 80; w++) {
      setPlayer(bx + 180, bz);
      tick(2, 1 / 20, phase, 0);
      if (w % 10 === 0) await wait(50);
      if (CBZ.cityMilitaryPersonnel && CBZ.cityMilitaryPersonnel.length > 0 && CBZ._militaryBase) break;
    }
    if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.ensure) {
      try { await CBZ.fortBrandtFleet.ensure(); } catch (_) {}
    }
    const stageX = bx + 480, stageZ = bz;
    setPlayer(stageX, stageZ);
    for (let k = 0; k < 240; k++) {
      setPlayer(stageX, stageZ);
      tick(1, 1 / 20, phase, 5);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state && CBZ.fortBrandtFleet.state() === "ready") break;
      if (k % 20 === 0) await wait(20);
    }
    const t0 = Date.now();
    let settled = 0;
    for (let step = 0; step < 900 && Date.now() - t0 < 85000; step++) {
      setPlayer(stageX, stageZ);
      tick(2, 1 / 20, phase, 5);
      const r = CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse();
      const gh = r && r.helicopter;
      if (gh && gh.phase === "orbit") {
        settled++;
        const dx = gh.x - P.pos.x, dz = gh.z - P.pos.z;
        if (settled >= 85 && dz > 18 && Math.abs(dx) < dz * 0.65) break;
      }
      if (step % 50 === 0) await wait(15);
    }
    const resp = CBZ.cityMilitaryAirResponse && CBZ.cityMilitaryAirResponse();
    const gh = resp && resp.helicopter;
    if (!gh) {
      const fState = CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state ? CBZ.fortBrandtFleet.state() : "none";
      const helis = (CBZ.cityMilitaryVehicles || []).filter((v) => v && v.kind === "heli").length;
      const troops = (CBZ.militaryPersonnel ? CBZ.militaryPersonnel() : (CBZ.cityMilitaryPersonnel || [])).length;
      return { ok: false, error: "military gunship not spawned (stars=" + (CBZ.game && CBZ.game.wanted) + ", fState=" + fState + ", helis=" + helis + ", troops=" + troops + ")" };
    }
    const py = P.pos.y || 0;
    const ex = stageX - 2.0, ez = stageZ - 30.0;
    const ey = Math.max(S.gy(ex, ez) + 3.2, py + 3.2);
    setCam(ex, ey, ez, stageX + Math.max(-18, Math.min(18, (gh.x - stageX) * 0.35)), py + 26, stageZ + 34, 68);
    const gndY = S.gy(gh.x, gh.z);
    const agl = +(gh.y - gndY).toFixed(1);
    const horiz = +Math.hypot(gh.x - P.pos.x, gh.z - P.pos.z).toFixed(1);
    const slant = +Math.hypot(horiz, gh.y - (P.pos.y || 0)).toFixed(1);
    const slm = findSearchlightMetrics(gh);
    const ha = CBZ.heliAudit ? CBZ.heliAudit() : null;
    Object.assign(metrics, {
      gunshipAglM: agl, gunshipHorizM: horiz, gunshipSlantM: slant,
      coneFootErrM: slm.coneFootErrM, coneOpacity: slm.coneOpacity,
      hasGlare: slm.hasGlare ? 1 : 0, belowRoofline: ha ? ha.belowRoofline : -1,
    });
  }

  hideHud();
  try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  return { ok: true, metrics };
}

export default {
  id: "heli-light-and-altitude-fix",
  title: "Gang City — Helicopter Searchlights, Altitude & Ground-Engagement Fixes",
  description: "Before/after comparison of police Air-1 and 5★ military gunship searchlight beams, building occlusion, ground pool illumination, flight altitudes, and ground-firing envelope.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (volumetric lights + tactical altitude)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0, cfg_POLICE_HELI_SLOW_RESPONSE: 0 },
  stageTimeoutMs: 420000,
  pairNote: "Identical seed (90210), identical weather/dayPhase, identical open-avenue camera lens.",
  method: "Boots Gang City with deterministic stepSim clock, escalates to 4★ (Air-1) and 5★ (Apache gunship) using the game's real flight AI and unmodified altitude specs, and photographs daytime, nighttime, close-up pool, building occlusion, combat posture, and gunship attack runs.",
  subjects,
  stage: stageAll,
};

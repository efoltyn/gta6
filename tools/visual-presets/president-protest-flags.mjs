/* ============================================================================
   Visual comparison preset: President Mode Protesters Outside Gates,
   En-Masse Gate Overrun & Gun Looting, and Flag/Sign Holding (Stand/Walk/Run).

   Compares origin/main (BEFORE) against fix/president-protest-overrun-flags (AFTER)
   across 7 shots:
     1. balcony-reporters-no-protesters (No protest signs/flags inside gates by reporters)
     2. protesters-outside-gates        (Protesters clamped cleanly outside gate & fence)
     3. gate-overrun-storming-gunloot   (Gate arm open, stormers flooding in & looting fallen gun)
     4. sign-holding-standing           (Two-hand grip locked on sign pole, natural elbows)
     5. sign-holding-walking            (Hands stay on sign while walking instead of floating)
     6. flag-holding-standing-walking   (Right fist locked on flagstick standing & walking)
     7. flag-sign-running-fleeing       (Fleeing drops flag/sign cleanly; charging holds tucked)
============================================================================ */

const subjects = [
  {
    id: "balcony-reporters-no-protesters",
    label: "Executive Mansion Carriage Court During Balcony Address",
    focus: "Inside the gates near broadcast press cameras and velvet ropes: press/guests stay calm without protest picket signs or rally flags.",
  },
  {
    id: "protesters-outside-gates",
    label: "Protesters Outside Executive Mansion Gate & Barricades",
    focus: "Protesters form strictly outside the 26 m gate and perimeter fence behind bike racks and security officers instead of spilling inside.",
  },
  {
    id: "gate-overrun-storming-gunloot",
    label: "Gate Overrun: En-Masse Storm, Security Combat & Gun Looting",
    focus: "Once gate security is overrun, barrier arms lift and bollards drop as protesters surge inside, loot fallen security weapons, and hunt the President.",
  },
  {
    id: "sign-holding-standing",
    label: "Protest Sign Holding — Standing In Place",
    focus: "Both fists clamp squarely onto the placard pole after hip-lock with natural below-shoulder elbows and board cleanly above head.",
  },
  {
    id: "sign-holding-walking",
    label: "Protest Sign Holding — Walking (1.4 m/s)",
    focus: "Walking protesters keep both fists holding the placard pole smoothly in stride instead of dropping their arms while the sign floats in mid-air.",
  },
  {
    id: "flag-holding-standing-walking",
    label: "Flag Holding — Standing & Walking Side-by-Side",
    focus: "Right fist locks tightly onto the flagstick in both standing (wrist wave) and walking (left arm free-swing) instead of detaching or teleporting to the knee.",
  },
  {
    id: "flag-sign-running-fleeing",
    label: "Flag & Sign — Running / Charging & Fleeing Drop",
    focus: "Fleeing/cowering protesters drop flags and signs onto the ground with full cloth instead of dragging them beside their knees, while charging flag-bearers tuck cleanly.",
  },
];

async function stagePresidentProtestFlags(input) {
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

  let S = window.__presProtestFlagsState;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
        document.querySelector('[data-mode="city"]'),
      300000, 200
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
    }
    const modeBtn = document.querySelector('.mode-btn[data-mode="city"]');
    if (modeBtn) modeBtn.click();
    await wait(250);
    let playClicked = false;
    const playing = await until(() => {
      const st = CBZ.game && CBZ.game.state;
      if (st === "playing") return true;
      if (st === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        const rbtn = document.getElementById("resumeBtn");
        if (rbtn && CBZ.game.state === "paused") rbtn.click();
        return CBZ.game.state === "playing";
      }
      if (st === "title" && CBZ.bootComplete !== false && !playClicked) {
        const button = document.getElementById("playBtn");
        if (button) { button.click(); playClicked = true; }
      }
      return CBZ.game && CBZ.game.state === "playing";
    }, 240000, 150);
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };
    await until(() => {
      const card = document.getElementById("bootload");
      return !card || getComputedStyle(card).display === "none" || !card.isConnected;
    }, 60000, 200);
    try {
      const card = document.getElementById("bootload");
      if (card) card.style.display = "none";
      if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide();
    } catch (_) {}
    try {
      if (typeof CBZ.setQualityLevel === "function") {
        CBZ.setQualityLevel(((CBZ.qualityLabels && CBZ.qualityLabels.length) || 5) - 1);
      }
    } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(400);
    S = window.__presProtestFlagsState = { spawnedProps: [] };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      child.style.visibility = "hidden";
    }
  };
  const setPlayerVisible = (vis) => {
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); else if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = !!vis;
    if (CBZ.camera && CBZ.camera.children) {
      for (const child of CBZ.camera.children) {
        let isViewModel = false;
        if (child && child.traverse) child.traverse((o) => { if (o && o.isMesh && o.renderOrder >= 999) isViewModel = true; });
        if (isViewModel) child.visible = false;
      }
    }
  };

  try { if (typeof CBZ.dayPhase === "function") CBZ.dayPhase(0.32); } catch (_) {}

  const gy = (x, z) => {
    try {
      if (typeof CBZ.cityGroundHeightAt === "function") {
        const y = CBZ.cityGroundHeightAt(x, z);
        if (Number.isFinite(y)) return y;
      }
    } catch (_) {}
    return 0;
  };

  const govSites = Array.isArray(CBZ.govComplexes) ? CBZ.govComplexes : [];
  const mansion = govSites.find((g) => g && g.id === "execmansion") || { cx: -2175, cz: -4416, rect: { minX: -2299, maxX: -2051, minZ: -4538, maxZ: -4294 } };
  const CX = mansion.cx, CZ = mansion.cz;
  const GZ = (mansion.rect && mansion.rect.maxZ != null) ? mansion.rect.maxZ : (CZ + 122);

  const P = CBZ.player;
  const camera = CBZ.camera;
  const park = (px, py, pz, grounded) => {
    if (!P || !P.pos) return;
    P.driving = false; P.dead = false; P.hp = 100;
    P.pos.set(px, py, pz);
    P.grounded = grounded !== false;
    if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    if (typeof P.vy === "number") P.vy = 0;
  };
  const aim = (camPose) => {
    if (!camera) return;
    camera.aspect = input.width / input.height;
    camera.fov = camPose.fov || 58;
    camera.position.set(camPose.x, camPose.y, camPose.z);
    camera.lookAt(camPose.ax, camPose.ay, camPose.az);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    try { if (typeof CBZ.skySync === "function") CBZ.skySync(); } catch (_) {}
  };
  const tickWithPark = (frames, camPose, px, py, pz) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      park(px != null ? px : camPose.x, py != null ? py : gy(camPose.x, camPose.z) + 0.1, pz != null ? pz : camPose.z, true);
      aim(camPose);
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
  };
  const tickFree = (frames, camPose) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      aim(camPose);
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
  };

  // Helper to spawn a crisp full-rig demo NPC using live cityPostNpc + presidentPublic.props
  const cleanupDemoPeds = () => {
    for (const p of S.spawnedProps) {
      try { if (p._pubProp && p._pubProp.parent) p._pubProp.parent.remove(p._pubProp); } catch (_) {}
      try { if (CBZ.cityKillPed && !p.dead) CBZ.cityKillPed(p); } catch (_) {}
      try { if (p.group && p.group.parent) p.group.parent.remove(p.group); } catch (_) {}
    }
    S.spawnedProps.length = 0;
  };
  cleanupDemoPeds();

  const spawnActor = (x, z, yaw, propKind, roleLabel) => {
    const y = gy(x, z);
    let ped = null;
    try {
      if (CBZ.cityPostNpc) {
        ped = CBZ.cityPostNpc(x, z, {
          role: roleLabel || "protester",
          kind: "protester",
          y: y,
          face: yaw,
          armed: false,
          controlled: true,
        });
      }
    } catch (_) {}
    if (!ped) return null;
    ped.controlled = true;
    ped.pos.set(x, y, z);
    ped.face = yaw;
    if (ped.group) {
      ped.group.position.set(x, y, z);
      ped.group.rotation.y = yaw;
    }
    if (CBZ.presidentPublic && CBZ.presidentPublic.props) {
      try {
        if (propKind === "sign") CBZ.presidentPublic.props.sign(ped, "ENOUGH");
        else if (propKind === "flag") CBZ.presidentPublic.props.flag(ped);
      } catch (_) {}
    }
    S.spawnedProps.push(ped);
    return ped;
  };

  const subj = input.subject;
  const resolvePose = (id) => {
    if (id === "balcony-reporters-no-protesters") {
      const y = gy(CX, CZ);
      return { x: CX + 13, y: y + 4.8, z: CZ + 9, ax: CX, ay: y + 1.8, az: CZ - 3, fov: 58 };
    }
    if (id === "protesters-outside-gates") {
      const y = gy(CX, GZ);
      return { x: CX + 28, y: y + 16, z: GZ + 38, ax: CX, ay: y + 1.5, az: GZ + 2, fov: 62 };
    }
    if (id === "gate-overrun-storming-gunloot") {
      const y = gy(CX, GZ);
      return { x: CX + 18, y: y + 10.5, z: GZ + 12, ax: CX, ay: y + 1.4, az: GZ - 12, fov: 62 };
    }
    if (id === "sign-holding-standing" || id === "sign-holding-walking") {
      const px = CX + 90, pz = CZ + 30;
      const y = gy(px, pz);
      return { x: px + 2.1, y: y + 1.65, z: pz + 2.6, ax: px, ay: y + 1.35, az: pz, fov: 50, spotX: px, spotZ: pz };
    }
    if (id === "flag-holding-standing-walking") {
      const px = CX + 90, pz = CZ + 40;
      const y = gy(px, pz);
      return { x: px + 1.2, y: y + 1.75, z: pz + 3.4, ax: px, ay: y + 1.45, az: pz, fov: 54, spotX: px, spotZ: pz };
    }
    if (id === "flag-sign-running-fleeing") {
      const px = CX + 90, pz = CZ + 50;
      const y = gy(px, pz);
      return { x: px + 1.6, y: y + 1.75, z: pz + 3.6, ax: px, ay: y + 1.25, az: pz, fov: 54, spotX: px, spotZ: pz };
    }
    return null;
  };

  const camPose = (input.referenceStage && input.referenceStage.camera) || resolvePose(subj.id);
  if (!camPose) return { ok: false, err: "no pose for " + subj.id };

  // Stream Executive Mansion in smoothly first
  const settleX = camPose.spotX != null ? camPose.spotX : CX;
  const settleZ = camPose.spotZ != null ? camPose.spotZ : GZ;
  for (let r = 0; r < 8; r++) {
    tickWithPark(14, camPose, settleX, gy(settleX, settleZ) + 0.1, settleZ);
    await wait(120);
    if (govSites.find((g) => g && g.id === "execmansion" && g.built)) break;
  }

  const metrics = {};

  const flushRender = (camPose, frames = 8) => {
    aim(camPose);
    for (let i = 0; i < frames; i++) {
      try { CBZ.renderer.render(CBZ.scene, camera); } catch (_) {}
    }
  };

  if (subj.id === "balcony-reporters-no-protesters") {
    try {
      if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset();
      if (CBZ.presidentPublic && CBZ.presidentPublic._startNow) CBZ.presidentPublic._startNow("speech");
    } catch (_) {}
    tickWithPark(40, camPose, CX, gy(CX, CZ + 2) + 0.1, CZ + 2);
    let insideSigns = 0, insideFlags = 0;
    try {
      const st = CBZ.presidentPublic && CBZ.presidentPublic._state ? CBZ.presidentPublic._state() : null;
      const mem = (st && st.crowd && st.crowd.members) || [];
      for (const m of mem) {
        if (!m) continue;
        if (m._sign) insideSigns++;
        else if (m._pubProp) insideFlags++;
      }
      if (!insideSigns && !insideFlags && Array.isArray(CBZ.cityPeds)) {
        for (const p of CBZ.cityPeds) {
          if (!p || !p.pos || p.dead) continue;
          if (Math.abs(p.pos.x - CX) < 25 && Math.abs(p.pos.z - CZ) < 25) {
            if (p._sign) insideSigns++;
            else if (p._pubProp) insideFlags++;
          }
        }
      }
    } catch (_) {}
    metrics.insideGateSignFlags = insideSigns + insideFlags;
    setPlayerVisible(false);
  } else if (subj.id === "protesters-outside-gates") {
    try {
      if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset();
      if (CBZ.presidentPublic && CBZ.presidentPublic._protestNow) CBZ.presidentPublic._protestNow(6000);
    } catch (_) {}
    tickWithPark(45, camPose, CX, gy(CX, GZ + 12) + 0.1, GZ + 12);
    setPlayerVisible(false);
  } else if (subj.id === "gate-overrun-storming-gunloot") {
    try {
      if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset();
      if (CBZ.presidentPublic && CBZ.presidentPublic._protestNow) CBZ.presidentPublic._protestNow(6000);
    } catch (_) {}
    tickWithPark(20, camPose, CX, gy(CX, GZ) + 0.1, GZ);
    // Drop fallen security weapons right in the gate storm path
    try {
      const ly = gy(CX + 1, GZ + 4);
      if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(CX + 1, GZ + 4, "SMG", 60, { y: ly, fromDeath: true });
      if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(CX - 2, GZ + 3, "Rifle", 60, { y: ly, fromDeath: true });
    } catch (_) {}
    try {
      if (CBZ.presidentPublic && CBZ.presidentPublic._stormGate) {
        CBZ.presidentPublic._stormGate();
      } else {
        const st = CBZ.presidentPublic && CBZ.presidentPublic._state ? CBZ.presidentPublic._state() : null;
        if (st && st.prot && st.prot.mob && CBZ.mob && CBZ.mob.provoke) {
          CBZ.mob.provoke(st.prot.mob, 1.0, 2.0);
        }
        if (CBZ.cityExplosion) CBZ.cityExplosion(CX, GZ + 18, 8, 2, { noAudio: true });
      }
    } catch (_) {}
    tickWithPark(160, camPose, CX, gy(CX, GZ) + 0.1, GZ);
    let armedCount = 0, stormerCount = 0;
    try {
      const st = CBZ.presidentPublic && CBZ.presidentPublic._state ? CBZ.presidentPublic._state() : null;
      const ar = (st && st.prot && st.prot.stormers) || [];
      stormerCount = ar.length;
      for (const p of ar) if (p && !p.dead && p.armed) armedCount++;
    } catch (_) {}
    metrics.activeStormers = stormerCount;
    metrics.armedGunLootedStormers = armedCount;
    setPlayerVisible(false);
  } else if (subj.id === "sign-holding-standing") {
    try { if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset(); } catch (_) {}
    tickWithPark(6, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    const p = spawnActor(camPose.spotX, camPose.spotZ, 0.25, "sign");
    for (let i = 0; i < 65; i++) {
      if (p && p.char) { p.char.pose = "pubPlacard"; CBZ.animChar(p.char, 0, 1 / 60); }
      tickWithPark(1, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    }
    setPlayerVisible(false);
  } else if (subj.id === "sign-holding-walking") {
    try { if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset(); } catch (_) {}
    tickWithPark(6, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    const p = spawnActor(camPose.spotX, camPose.spotZ, 0.25, "sign");
    for (let i = 0; i < 55; i++) {
      if (p && p.char) {
        p.char.pose = "pubPlacard";
        p.pos.z += Math.cos(0.25) * 1.4 * (1 / 60);
        p.pos.x += Math.sin(0.25) * 1.4 * (1 / 60);
        if (p.group) p.group.position.copy(p.pos);
        CBZ.animChar(p.char, 1.4, 1 / 60);
      }
      tickWithPark(1, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    }
    if (p) {
      camPose.x = p.pos.x + 2.1; camPose.z = p.pos.z + 2.6; camPose.ax = p.pos.x; camPose.az = p.pos.z;
    }
    setPlayerVisible(false);
  } else if (subj.id === "flag-holding-standing-walking") {
    try { if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset(); } catch (_) {}
    tickWithPark(6, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    const pStand = spawnActor(camPose.spotX - 0.85, camPose.spotZ, 0.15, "flag");
    const pWalk = spawnActor(camPose.spotX + 0.85, camPose.spotZ - 1.2, 0.15, "flag");
    for (let i = 0; i < 55; i++) {
      if (pStand && pStand.char) { pStand.char.pose = "pubFlag"; CBZ.animChar(pStand.char, 0, 1 / 60); }
      if (pWalk && pWalk.char) {
        pWalk.char.pose = "pubFlag";
        pWalk.pos.z += 1.4 * (1 / 60);
        if (pWalk.group) pWalk.group.position.copy(pWalk.pos);
        CBZ.animChar(pWalk.char, 1.4, 1 / 60);
      }
      tickWithPark(1, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    }
    setPlayerVisible(false);
  } else if (subj.id === "flag-sign-running-fleeing") {
    try { if (CBZ.presidentPublic && CBZ.presidentPublic._reset) CBZ.presidentPublic._reset(); } catch (_) {}
    tickWithPark(6, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    const pRun = spawnActor(camPose.spotX - 0.9, camPose.spotZ - 3.0, 0.15, "flag");
    const pFlee = spawnActor(camPose.spotX + 0.9, camPose.spotZ - 3.0, 0.15, "flag");
    if (pFlee) {
      try {
        if (CBZ.presidentPublic && CBZ.presidentPublic.props && CBZ.presidentPublic.props.lower) {
          CBZ.presidentPublic.props.lower(pFlee);
        }
        pFlee.state = "flee";
        if (CBZ.dropHeldProp) CBZ.dropHeldProp(pFlee, null);
      } catch (_) {}
    }
    for (let i = 0; i < 55; i++) {
      if (pRun && pRun.char) {
        pRun.char.pose = "pubFlag";
        pRun.pos.z += 4.2 * (1 / 60);
        if (pRun.group) pRun.group.position.copy(pRun.pos);
        CBZ.animChar(pRun.char, 4.2, 1 / 60);
      }
      if (pFlee && pFlee.char) {
        pFlee.pos.z += 4.2 * (1 / 60);
        if (pFlee.group) pFlee.group.position.copy(pFlee.pos);
        CBZ.animChar(pFlee.char, 4.2, 1 / 60);
      }
      tickWithPark(1, camPose, camPose.spotX + 2, gy(camPose.spotX + 2, camPose.spotZ) + 0.1, camPose.spotZ);
    }
    if (pRun) {
      camPose.x = pRun.pos.x + 2.4; camPose.z = pRun.pos.z + 3.0; camPose.ax = (pRun.pos.x + (pFlee ? pFlee.pos.x : pRun.pos.x)) * 0.5; camPose.az = pRun.pos.z;
    }
    setPlayerVisible(false);
  }

  hideHud();
  flushRender(camPose, 10);

  return { ok: true, camera: camPose, metrics };
}

export default {
  id: "president-protest-flags",
  title: "President Mode: Protesters Outside Gates, Gate Overrun & Flag/Sign Holding",
  description: "Verifies protesters stay outside Executive Mansion gates away from reporters until overrunning security en masse to loot fallen guns and hunt the President, and fixes flag and sign holding across standing, walking, and running/fleeing.",
  beforeLabel: "Before (origin/main)",
  afterLabel: "After (fix/president-protest-overrun-flags)",
  pairNote: "Seed 90210, noon sky, top quality tier, frozen rAF driven deterministically via CBZ.stepSim & CBZ.animChar.",
  method: "Boots Gang Life at the Executive Mansion, runs balcony speech, gate protest, gate overrun with fallen security gun looting, and standing/walking/running/fleeing sign & flag poses.",
  defaultFocus: "Protesters outside gates until overrun, security gun-looting stormers, and locked fist-to-pole sign & flag animation.",
  viewport: { width: 1280, height: 720 },
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  readyExpression: "document.getElementById('playBtn') && document.querySelector('.mode-btn[data-mode=\"city\"]')",
  metricsNote: "Measured live during the photographed simulation stage.",
  metrics: {
    insideGateSignFlags: { label: "Protest signs/flags inside gates during balcony briefing", better: "lower" },
    activeStormers: { label: "Active storming protester rigs inside overrun", better: "higher" },
    armedGunLootedStormers: { label: "Stormers armed by looting fallen security guns", better: "higher" },
  },
  subjects,
  stage: stagePresidentProtestFlags,
};

/* SHARK SIM CLEANUP — before/after for:
   1. Removing the fake floating red stump mesh (stumpGeo) when a limb comes off
   2. Removing floating underwater blood clouds (gore.plume / gore-film)
   3. Removing fake flying splash pellets & cone sheets (world-water-spray / crown)
   4. Slowing down shark swimming, turning, breaching, and biting cadence
   5. Fixing beach swimmer rig-pool starvation so coastal swimmers stay rigged & biteable */

const subjects = [
  {
    id: "bite-and-stump",
    label: "Swimmer Bite — No Floating Stump or Blood Clouds",
    focus: "Shark bites and severs a swimmer's limb inside the pier swim zone. BEFORE: fake red faceted stump floating above the body and blurry dark-red blood clouds lingering in the water. AFTER: clean body without floating red stump, zero blood clouds, zero splash pellets.",
    shot: "bite-and-stump",
  },
  {
    id: "breach-no-pellets",
    label: "Shark Surface & Breach — No Fake Splash Pellets",
    focus: "Shark breaks the surface and breaches near the swim buoys. BEFORE: hundreds of tiny dot/oval splash pellets and torn cone sheets flying off the shark. AFTER: smooth water-surface ripples only, zero airborne splash pellets.",
    shot: "breach-no-pellets",
  },
  {
    id: "bite-pacing",
    label: "Slower Weighty Swimming & Biting Cadence",
    focus: "Measured shark cruise/sprint speed, bite duration, and distance covered in 2 s of swimming, photographed mid-bite with jaws open. BEFORE: frantic 10.8 m/s cruise, 16.8 m/s sprint, 0.84 s chomp. AFTER: weighty ~5.5 m/s cruise, ~8.0 m/s sprint, ~1.45 s bite.",
    shot: "bite-pacing",
  },
];

async function stageSharkCleanup(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 200);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__sharkCleanupOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const countStumpMeshes = () => {
    let n = 0;
    if (!CBZ.scene) return 0;
    CBZ.scene.traverse((o) => {
      if (o.isMesh && o.visible && (o.layers.mask & 1) && o.material &&
          o.material.flatShading && o.material.vertexColors && o.material.side === T.DoubleSide) {
        n++;
      }
    });
    return n;
  };

  let D = window.__sharkCleanup;
  if (!D) {
    const booted = await until(() => CBZ.bootComplete && CBZ.game && CBZ.stepSim, 300000);
    if (!booted) return { ok: false, err: "never booted" };
    const playing = await until(() => {
      if (CBZ.game.mode !== "sharksim") {
        const mb = document.querySelector('[data-mode="sharksim"]');
        if (mb) mb.click();
      }
      if (CBZ.game.state === "playing" && CBZ.sharkSim && CBZ.sharkSim.on && CBZ.sharkSim.shark && CBZ.bots && CBZ.bots.length > 5) return true;
      if (CBZ.game.state === "title" && CBZ.startRun) CBZ.startRun();
      const pb = document.getElementById("playBtn");
      if (pb && CBZ.game.state !== "playing") pb.click();
      return false;
    }, 240000, 250);
    if (!playing) return { ok: false, err: "never reached sharksim playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = () => 0;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w" }));

    // Step 45 frames so sea_scene, rigPool, and water field settle
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 60);
    const overlay = document.createElement("div");
    overlay.id = "__sharkCleanupOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    D = window.__sharkCleanup = { overlay, targetBot: null };
  }

  const subject = input.subject;
  const S = CBZ.sharkSim.shark;
  const P = CBZ.player;
  const A = CBZ.surv.arena;
  const wl = CBZ.sharkSim.waterline;
  const szA = CBZ.sharkSeaScene && CBZ.sharkSeaScene.swimZone
    ? (CBZ.sharkSeaScene.swimZone.a0 + CBZ.sharkSeaScene.swimZone.a1) * 0.5
    : Math.atan2(S.pos.z - A.center.z, S.pos.x - A.center.x);

  const facts = {};
  let camPos = null, camLook = null;

  if (subject.shot === "bite-and-stump") {
    // Move shark into the swim zone near the pier & buoys so rigPool assigns real rigs here
    const sx0 = A.center.x + Math.cos(szA) * (wl + 20.5);
    const sz0 = A.center.z + Math.sin(szA) * (wl + 20.5);
    const sy0 = CBZ.citySeaHeightAt(sx0, sz0) - 0.6;
    S.pos.set(sx0, sy0, sz0); P.pos.set(sx0, sy0, sz0);
    CBZ.camera.position.set(sx0 + 8, sy0 + 4, sz0 + 8);
    CBZ.camera.updateMatrixWorld(true);
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 60);

    // Pick a coastal swimmer (prefer already rigged) and place them in swimming depth inside the buoy zone
    const coast = CBZ.bots.filter((b) => b && !b.dead && !b._aboard);
    coast.sort((a, b) => Math.hypot(a.pos.x - sx0, a.pos.z - sz0) - Math.hypot(b.pos.x - sx0, b.pos.z - sz0));
    let b = coast.find((x) => x.char) || coast[0];
    const bx = A.center.x + Math.cos(szA) * (wl + 15.5);
    const bz = A.center.z + Math.sin(szA) * (wl + 15.5);
    const bsy = CBZ.citySeaHeightAt(bx, bz);
    b.pos.set(bx, bsy - 0.65, bz);
    b.target.set(bx, 0, bz);
    if (b.char && b.char.group) b.char.group.position.set(bx, bsy - 0.65, bz);
    for (let i = 0; i < 18; i++) {
      b.pos.set(bx, bsy - 0.65, bz);
      CBZ.stepSim(1 / 60);
    }

    // Face shark right at the swimmer and swim in to bite & sever!
    const head = Math.atan2(bz - sz0, bx - sx0);
    if (CBZ.cityMountedHeading) CBZ.cityMountedHeading(head);
    CBZ.cam.yaw = Math.atan2(-(bx - sx0), -(bz - sz0));
    CBZ.cam.pitch = 0.24;
    CBZ.keys.w = true;
    for (let i = 0; i < 240; i++) {
      if (!b.dead) {
        const dx = b.pos.x - S.pos.x, dz = b.pos.z - S.pos.z;
        CBZ.cam.yaw = Math.atan2(-dx, -dz);
      }
      CBZ.stepSim(1 / 60);
      if (b.dead) break;
    }
    CBZ.keys.w = false;
    // Ensure a limb sever happened (in case a single bite didn't roll sever on the same limb)
    if (b.dead && b.char && CBZ.goreSever) {
      CBZ.goreSever(b, "ll", { dir: { x: Math.cos(head), y: 0.2, z: Math.sin(head) }, by: S });
    }
    // Step 45 frames (~0.75s) so corpse settles and any clouds/stumps are clearly visible
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 60);
    D.targetBot = b;

    const sy = CBZ.citySeaHeightAt(b.pos.x, b.pos.z);
    const outX = Math.cos(szA), outZ = Math.sin(szA);
    const tanX = -outZ, tanZ = outX;
    camPos = new T.Vector3(b.pos.x + outX * 4.5 + tanX * 2.2, sy + 2.6, b.pos.z + outZ * 4.5 + tanZ * 2.2);
    camLook = new T.Vector3(b.pos.x, sy + 0.05, b.pos.z);

    const ga = CBZ.goreAudit ? CBZ.goreAudit() : {};
    const gf = CBZ.goreFilmAudit ? CBZ.goreFilmAudit() : {};
    const wf = CBZ.waterFxAudit ? CBZ.waterFxAudit() : {};
    facts.stumpMeshes = countStumpMeshes();
    facts.bloodPuffs = Number(gf.puffs || ga.puffs || 0);
    facts.bloodFilms = Number(gf.films || ga.slicks || 0);
    facts.splashDrops = Number(wf.drops || 0);
    facts.swimmerKilled = b.dead ? 1 : 0;
  } else if (subject.shot === "breach-no-pellets") {
    // Move shark to clear swim-zone water, sprint + rise to breach and capture mid-arc/splash!
    const ang = szA + 0.06;
    const sx0 = A.center.x + Math.cos(ang) * (wl + 20);
    const sz0 = A.center.z + Math.sin(ang) * (wl + 20);
    const sy0 = CBZ.citySeaHeightAt(sx0, sz0) - 0.55;
    S.pos.set(sx0, sy0, sz0); P.pos.set(sx0, sy0, sz0);
    const head = ang + Math.PI * 0.5;
    if (CBZ.cityMountedHeading) CBZ.cityMountedHeading(head);
    CBZ.cam.yaw = Math.atan2(-Math.cos(head), -Math.sin(head));
    CBZ.cam.pitch = 0.14;
    CBZ.keys.w = true; CBZ.keys.shift = true; CBZ.keys[" "] = true;
    let peakDrops = 0, peakCrowns = 0;
    for (let i = 0; i < 42; i++) {
      CBZ.stepSim(1 / 60);
      const wf = CBZ.waterFxAudit ? CBZ.waterFxAudit() : {};
      if ((wf.drops || 0) > peakDrops) peakDrops = wf.drops;
      if ((wf.crowns || 0) > peakCrowns) peakCrowns = wf.crowns;
    }
    CBZ.keys[" "] = false;
    // Also trigger a surface bite/splash event right at the shark to expose any pellet bursts
    if (CBZ.waterSplashAt) CBZ.waterSplashAt(S.pos.x, CBZ.citySeaHeightAt(S.pos.x, S.pos.z), S.pos.z, 2.2);
    for (let i = 0; i < 8; i++) {
      CBZ.stepSim(1 / 60);
      const wf = CBZ.waterFxAudit ? CBZ.waterFxAudit() : {};
      if ((wf.drops || 0) > peakDrops) peakDrops = wf.drops;
      if ((wf.crowns || 0) > peakCrowns) peakCrowns = wf.crowns;
    }
    CBZ.keys.w = false; CBZ.keys.shift = false;

    const sy = CBZ.citySeaHeightAt(S.pos.x, S.pos.z);
    const fx = Math.cos(S.heading || 0), fz = Math.sin(S.heading || 0);
    camPos = new T.Vector3(S.pos.x - fx * 6.5 - fz * 4.5, Math.max(sy + 2.0, S.pos.y + 1.8), S.pos.z - fz * 6.5 + fx * 4.5);
    camLook = new T.Vector3(S.pos.x, Math.max(sy, S.pos.y * 0.7 + sy * 0.3), S.pos.z);

    const wf = CBZ.waterFxAudit ? CBZ.waterFxAudit() : {};
    facts.splashDrops = Number(wf.drops || 0);
    facts.peakDrops = peakDrops;
    facts.peakCrowns = peakCrowns;
  } else if (subject.shot === "bite-pacing") {
    // Measure 2 seconds of straight cruise swimming + live bite duration & speed specs
    const ang = szA + 0.14;
    const sx0 = A.center.x + Math.cos(ang) * (wl + 36);
    const sz0 = A.center.z + Math.sin(ang) * (wl + 36);
    const sy0 = CBZ.citySeaHeightAt(sx0, sz0) - 0.9;
    S.pos.set(sx0, sy0, sz0); P.pos.set(sx0, sy0, sz0);
    const head = ang + Math.PI * 0.5;
    if (CBZ.cityMountedHeading) CBZ.cityMountedHeading(head);
    CBZ.cam.yaw = Math.atan2(-Math.cos(head), -Math.sin(head));
    CBZ.cam.pitch = 0.18;
    // Settle to stop first
    CBZ.keys.w = false; CBZ.keys.shift = false; CBZ.keys[" "] = false;
    for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 60);
    const xStart = S.pos.x, zStart = S.pos.z;
    CBZ.keys.w = true;
    for (let i = 0; i < 120; i++) CBZ.stepSim(1 / 60);
    const dist2s = Math.hypot(S.pos.x - xStart, S.pos.z - zStart);
    CBZ.keys.w = false;

    // Trigger an open-jaw bite and step to full gape (~42% of bite duration)
    const biteDur = CBZ.aquaticBiteDuration ? CBZ.aquaticBiteDuration(S, "survivor", null) : 0;
    if (CBZ.cityMountedAnimalAttack) CBZ.cityMountedAnimalAttack(true);
    const gapeFrames = Math.max(4, Math.round(biteDur * 0.42 * 60));
    for (let i = 0; i < gapeFrames; i++) CBZ.stepSim(1 / 60);

    const rd = CBZ.cityRideDefinition ? CBZ.cityRideDefinition(S.species) : {};
    const fx = Math.cos(S.heading || 0), fz = Math.sin(S.heading || 0);
    camPos = new T.Vector3(S.pos.x + fx * 3.0 - fz * 2.4, S.pos.y + 0.25, S.pos.z + fz * 3.0 + fx * 2.4);
    camLook = new T.Vector3(S.pos.x + fx * 0.7, S.pos.y + 0.05, S.pos.z + fz * 0.7);

    facts.cruiseMs = +(rd.cruise || 0).toFixed(2);
    facts.sprintMs = +(rd.sprint || 0).toFixed(2);
    facts.biteDurS = +biteDur.toFixed(2);
    facts.dist2sM = +dist2s.toFixed(1);
  }

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new T.PerspectiveCamera(50, aspect, 0.25, 1600);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.updateMatrixWorld(true);

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => D.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:660px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  return { ok: true, metrics: facts };
}

export default {
  id: "shark-cleanup",
  title: "Shark Sim: Remove Floating Stump, Blood Clouds & Fake Splashes + Slower Pacing",
  description: "Removes the floating red stump geometry, floating underwater blood clouds/films, and airborne splash pellets/crowns; slows down shark swimming, turning, breaching, and biting cadence; fixes beach swimmer rig-pool starvation.",
  defaultBefore: "local",
  beforeLabel: "BEFORE (LIVE GH-PAGES)",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "sharksim", seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    stumpMeshes: { label: "Floating red stump meshes", better: "lower" },
    bloodPuffs: { label: "Underwater blood cloud puffs", better: "lower" },
    bloodFilms: { label: "Water blood blotch films", better: "lower" },
    splashDrops: { label: "Airborne splash pellets", better: "lower" },
    peakDrops: { label: "Peak breach splash pellets", better: "lower" },
    swimmerKilled: { label: "Swimmer killed & severed", better: "higher" },
    cruiseMs: { label: "Shark cruise speed (m/s)", better: "lower" },
    biteDurS: { label: "Bite duration (s)", better: "higher" },
    dist2sM: { label: "2 s swim distance (m)", better: "lower" },
  },
  subjects,
  stage: stageSharkCleanup,
};

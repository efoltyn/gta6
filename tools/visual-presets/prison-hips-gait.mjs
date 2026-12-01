/* Prison player hips + walk & run animation visual preset for `ba`.
   Photographs the live prison player (CBZ.playerChar) across:
     - Standing hips close-up: front-3/4, side profile, back-3/4, back
     - Walk cycle (2.2 m/s): side mid-stride, 3/4 mid-stride, back mid-stride
     - Run / sprint cycle (6.2 m/s): side mid-stride, 3/4 mid-stride, back mid-stride
   Drives the REAL player forward in the yard via animChar + gait.js so the
   planted-foot IK, hip-root follow, arm pump, torso lean, bob and hip/thigh
   join are photographed live in motion. */

const subjects = [
  { id: "hips-front-3q", label: "Hips · standing front 3/4", mode: "stand", view: "front3q",
    focus: "Standing front-3/4 close-up of waist, hips, groin and upper thighs." },
  { id: "hips-side", label: "Hips · standing side profile", mode: "stand", view: "side",
    focus: "Standing side profile: waist-to-hip taper, glute/seat volume, and thigh join." },
  { id: "hips-back-3q", label: "Hips · standing back 3/4", mode: "stand", view: "back3q",
    focus: "Standing back-3/4 close-up: glute contour, hip-to-thigh continuity, no mechanical joint seam." },
  { id: "hips-back", label: "Hips · standing back", mode: "stand", view: "back",
    focus: "Standing back view: natural seat shape flowing into the hamstrings without diaper bulge or flat cut." },
  { id: "walk-side", label: "Walk · side mid-stride", mode: "walk", speed: 2.1, steps: 42, view: "sideFull",
    focus: "Walk cycle (2.1 m/s) side profile at peak stride: leg swing, knee bend, heel-toe plant, arm counter-swing, torso posture, hip-to-thigh join under flexion." },
  { id: "walk-3q", label: "Walk · 3/4 mid-stride", mode: "walk", speed: 2.1, steps: 56, view: "front3qFull",
    focus: "Walk cycle (2.1 m/s) front-3/4: stride width, arm swing, hip twist and weight shift." },
  { id: "walk-back", label: "Walk · back mid-stride", mode: "walk", speed: 2.1, steps: 42, view: "backFull",
    focus: "Walk cycle (2.1 m/s) from behind (gameplay camera angle): hip/glute motion, leg separation, arm clearance." },
  { id: "run-side", label: "Run · side mid-stride", mode: "run", speed: 6.2, steps: 34, view: "sideFull",
    focus: "Run/sprint cycle (6.2 m/s) side profile at peak stride: forward lean, knee drive, heel kick, 90° runner arm pump, and hip/thigh seam under deep flexion." },
  { id: "run-3q", label: "Run · 3/4 mid-stride", mode: "run", speed: 6.2, steps: 46, view: "front3qFull",
    focus: "Run/sprint cycle (6.2 m/s) front-3/4: athletic lean, shoulder/hip counter-rotation, arm drive, leg alignment." },
  { id: "run-back", label: "Run · back mid-stride", mode: "run", speed: 6.2, steps: 34, view: "backFull",
    focus: "Run/sprint cycle (6.2 m/s) from behind (gameplay camera angle): hip stability, glute/thigh continuity during extension, runner posture." },
];

async function stageHipsGait(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const groundAt = (x, z) => {
    try {
      const y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
      return Number.isFinite(y) ? y : 0;
    } catch (_) { return 0; }
  };
  const setHud = (visible) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__hipsGaitOverlay") continue;
      child.style.visibility = visible ? "" : "hidden";
    }
  };

  let S = window.__hipsGaitGallery;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="escape"]'),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    document.querySelector('[data-mode="escape"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const button = document.getElementById("playBtn");
      if (button) button.click();
      return CBZ.game.state === "playing";
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    await until(() => {
      const card = document.getElementById("bootload");
      return !card || getComputedStyle(card).display === "none";
    }, 20000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(400);
    for (let i = 0; i < 15; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60);
    }
    if (!CBZ.playerChar) return { ok: false, err: "missing playerChar" };

    const overlay = document.createElement("div");
    overlay.id = "__hipsGaitOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-meta></div>";
    document.body.appendChild(overlay);
    S = window.__hipsGaitGallery = { overlay };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const subject = input.subject;
  const ch = CBZ.playerChar;
  if (CBZ.invOpen && CBZ.toggleInventory) CBZ.toggleInventory();
  try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
  try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
  if (CBZ.dayPhase) CBZ.dayPhase(0.25);
  if (CBZ.game) { CBZ.game.prisonHolstered = true; CBZ.game.cityHolstered = true; }
  if (CBZ.applyPlayerRole) CBZ.applyPlayerRole("inmate");
  if (CBZ.prisonOutfitSyncNow) CBZ.prisonOutfitSyncNow();

  for (const a of [...(CBZ.guards || []), ...(CBZ.npcs || [])]) {
    if (a && a.group) a.group.visible = false;
  }

  // Start on the open asphalt walkway in the yard, facing +Z
  const x0 = 0, z0 = 24;
  const y0 = groundAt(x0, z0);
  ch.group.visible = true;
  ch.group.position.set(x0, y0, z0);
  ch.group.rotation.set(0, 0, 0);
  ch.phase = 0;
  ch.bob = 0; ch.lean = 0; ch.sway = 0;
  ch.crouch = false; ch.aimingPose = false; ch.carryPose = false;
  if (ch._gv) { ch._gv.init = false; ch._gv.px = null; ch._gv.pz = null; ch._gv.w = 0; }
  if (CBZ.player) {
    CBZ.player.pos.set(x0, y0, z0); CBZ.player.vy = 0; CBZ.player.grounded = true;
    CBZ.player.dead = false; CBZ.player.hp = 100;
  }

  const dt = 1 / 60;
  if (subject.mode === "stand") {
    for (let i = 0; i < 20; i++) {
      CBZ.animChar(ch, 0, dt);
    }
  } else {
    const spd = subject.speed || 2.1;
    const n = subject.steps || 42;
    // Drive the live rig forward at constant speed so gait.js measures real ground velocity
    for (let i = 0; i < n; i++) {
      ch.group.position.z += spd * dt;
      ch.group.position.y = groundAt(ch.group.position.x, ch.group.position.z);
      if (CBZ.player) CBZ.player.pos.copy(ch.group.position);
      CBZ.animChar(ch, spd, dt);
    }
  }
  ch.group.updateMatrixWorld(true);

  const px = ch.group.position.x, py = ch.group.position.y, pz = ch.group.position.z;
  setHud(false);
  const cams = {
    front3q:     { x: px + 1.05, y: py + 1.02, z: pz + 1.75, ax: px, ay: py + 0.90, az: pz, fov: 30 },
    side:        { x: px + 2.05, y: py + 1.02, z: pz + 0.05, ax: px, ay: py + 0.90, az: pz, fov: 30 },
    back3q:      { x: px + 1.15, y: py + 1.02, z: pz - 1.65, ax: px, ay: py + 0.90, az: pz, fov: 30 },
    back:        { x: px,        y: py + 1.05, z: pz - 2.15, ax: px, ay: py + 0.92, az: pz, fov: 30 },
    sideFull:    { x: px + 3.45, y: py + 1.15, z: pz + 0.10, ax: px, ay: py + 0.95, az: pz, fov: 34 },
    front3qFull: { x: px + 2.10, y: py + 1.25, z: pz + 2.75, ax: px, ay: py + 0.98, az: pz, fov: 34 },
    backFull:    { x: px + 0.25, y: py + 1.28, z: pz - 3.35, ax: px, ay: py + 0.98, az: pz, fov: 34 },
  };
  const locked = input.referenceStage && input.referenceStage.camera;
  const cam = locked || cams[subject.view || "side"];
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = cam.fov || 32; camera.near = 0.15; camera.far = 20000;
  camera.position.set(cam.x, cam.y, cam.z);
  camera.lookAt(cam.ax, cam.ay, cam.az);
  camera.updateProjectionMatrix();
  if (typeof CBZ.skySync === "function") CBZ.skySync();

  const before = input.side === "before";
  const q = (name) => S.overlay.querySelector(`[data-${name}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:22px;font-size:22px;font-weight:800;letter-spacing:-.02em";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:23px;width:440px;color:#c0cfda;font-size:11px;line-height:1.35;font-weight:600";
  const llx = ch.parts && ch.parts.ll ? (ch.parts.ll.rotation.x * 57.3).toFixed(0) : "0";
  const rlx = ch.parts && ch.parts.rl ? (ch.parts.rl.rotation.x * 57.3).toFixed(0) : "0";
  const klx = ch.low && ch.low.ll ? (ch.low.ll.rotation.x * 57.3).toFixed(0) : "0";
  const krx = ch.low && ch.low.rl ? (ch.low.rl.rotation.x * 57.3).toFixed(0) : "0";
  const leanDeg = ((ch.lean || 0) * 57.3).toFixed(1);
  q("meta").textContent = `MODE ${subject.mode.toUpperCase()} · hip L/R ${llx}°/${rlx}° · knee ${klx}°/${krx}° · lean ${leanDeg}°`;
  q("meta").style.cssText = "position:absolute;top:134px;left:23px;color:#f2c86d;font-size:10px;font-weight:800;letter-spacing:.08em";

  CBZ.renderer.render(CBZ.scene, camera);
  return {
    ok: true,
    camera: { x: cam.x, y: cam.y, z: cam.z, ax: cam.ax, ay: cam.ay, az: cam.az, fov: cam.fov || 32 },
    metrics: {},
  };
}

export default {
  id: "prison-hips-gait",
  title: "Prison Player — Hips Anatomy & Walk / Run Gait Before / After",
  description: "First-principles inspection of the prison player's hip/pelvis/glute/thigh join at rest and under live walk (2.1 m/s) and run (6.2 m/s) locomotion.",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1000, height: 680 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 81526 },
  stageTimeoutMs: 420000,
  pairNote: "Same Escape mode · seed · live playerChar · camera · lighting · driven stride",
  subjects,
  stage: stageHipsGait,
};

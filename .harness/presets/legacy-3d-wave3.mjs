/* LEGACY 3D WAVE 3 — before/after for:
   1. Fort Brandt Military Airbase (basekit.js)
   2. Kingsport Container Terminal (kingsport_docks.js)
   3. Halloran Field Airside GSE (airside.js) */

const subjects = [
  {
    id: "fort-brandt",
    label: "Fort Brandt — Military Airbase Structures",
    focus: "BEFORE: 100% flat untextured MeshLambertMaterial boxes for hangars, HAS vaults, and ATC tower. AFTER: PBR corrugated steel & weathered concrete materials, architectural trim, and framed glazing.",
    shot: "fort-brandt",
  },
  {
    id: "kingsport-docks",
    label: "Kingsport Container Terminal",
    focus: "BEFORE: flat untextured BoxGeometry cranes, smooth untextured shipping containers, and flat transit sheds. AFTER: PBR corrugated containers & sheds, braced gantry crane booms/stays, and glazed crane cabs.",
    shot: "kingsport-docks",
  },
  {
    id: "airside-gse",
    label: "Halloran Field — Airside GSE Ramp",
    focus: "BEFORE: flat Lambert-shaded GSE box-trucks on disc wheels. AFTER: PBR-shaded GSE fleet with proper rimmed wheels, bumpers, headlights, grilles, and cab trim.",
    shot: "airside-gse",
  },
];

async function stageWave3(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__wave3Overlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__wave3Seq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30);
    await wait(250);

    const overlay = document.createElement("div");
    overlay.id = "__wave3Overlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__wave3Seq = { overlay };
  }

  const subject = input.subject;
  let cx = 0, cy = 20, cz = 0, tx = 0, ty = 5, tz = 0;

  if (subject.shot === "fort-brandt") {
    // Fort Brandt X:[-3400..-2920], Z:[-2600..-2100] — apron/hangars/ATC tower view
    tx = -3150; ty = 10; tz = -2315;
    cx = -3055; cy = 32; cz = -2220;
  } else if (subject.shot === "kingsport-docks") {
    // Kingsport Container Terminal cranes & stacks
    tx = -2980; ty = 14; tz = 4660;
    cx = -2870; cy = 38; cz = 4745;
  } else if (subject.shot === "airside-gse") {
    // Halloran Field apron looking across parked GSE/airliners
    tx = -205; ty = 3; tz = -50;
    cx = -168; cy = 11; cz = -16;
  }

  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(cx, 0, cz);
    if (CBZ.player.group) CBZ.player.group.visible = false;
  }
  for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new window.THREE.PerspectiveCamera(50, aspect, 0.4, 2400);
  camera.position.set(cx, cy, cz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld();

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:660px;line-height:1.45";
  q("facts").textContent = `drawCalls ${render.calls || 0}`;
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  return { ok: true, cam: [cx, cy, cz].map((v) => +v.toFixed(1)), metrics: { drawCalls: Number(render.calls || 0) } };
}

export default {
  id: "legacy-3d-wave3",
  title: "Gang City: Legacy 3D Cleanup — Wave 3",
  description: "Upgrades Fort Brandt Military Airbase (basekit.js), Kingsport Container Terminal (kingsport_docks.js), Halloran Field Airside GSE (airside.js), plus stragglers & dead fallbacks.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · WAVE 3",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { drawCalls: { label: "Draw calls", better: "lower" } },
  subjects,
  stage: stageWave3,
};

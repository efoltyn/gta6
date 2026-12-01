/* LEGACY 3D WAVE 2 — before/after for:
   1. Highway Suspension Bridge Towers (highways.js)
   2. Lowport Harbour Moored Fishing Boats (lowport_harbour.js)
   3. Farmland Roadside Farm Stand & Coop (biome_farmland.js) */

const subjects = [
  {
    id: "bridge-tower",
    label: "Mercy River Suspension Bridge Towers",
    focus: "BEFORE: two bare square BoxGeometry columns + two flat crossbeams holding up Newton-solved catenary cables. AFTER: tapered steel suspension towers with concrete pier footings, multi-tier portal struts, diagonal X-bracing, and cable saddles.",
    shot: "bridge-tower",
  },
  {
    id: "lowport-boats",
    label: "Lowport Harbour — Moored Fishing Boats",
    focus: "BEFORE: flat BoxGeometry hull + 3-sided prism bow + untextured box wheelhouse. AFTER: flared curved hull, gunwale rails, glazed wheelhouse with framed windows & brow, navigation mast, and life rings.",
    shot: "lowport-boats",
  },
  {
    id: "farm-stand",
    label: "Coyle Valley — Roadside Farm Stand",
    focus: "BEFORE: literally two bare BoxGeometry blocks (walls + flat overhang). AFTER: timber-framed farm stand with pitched corrugated roof, counter overhang, produce crates, and corner posts.",
    shot: "farm-stand",
  },
];

async function stageWave2(input) {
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
      if (child.id === "__wave2Overlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__wave2Seq;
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
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
    await wait(250);

    const overlay = document.createElement("div");
    overlay.id = "__wave2Overlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__wave2Seq = { overlay };
  }

  const subject = input.subject;
  let cx = 0, cy = 20, cz = 0, tx = 0, ty = 5, tz = 0;
  const facts = {};

  if (subject.shot === "bridge-tower") {
    // Mercy River Bridge 3 at X:[1450..1679], Z:-100
    tx = 1565; ty = 14; tz = -100;
    cx = 1615; cy = 22; cz = -42;
  } else if (subject.shot === "lowport-boats") {
    // Lowport Harbour moored boats along the east quay/jetties
    tx = 8845; ty = 1.5; tz = -548;
    cx = 8872; cy = 11.5; cz = -530;
  } else if (subject.shot === "farm-stand") {
    // Coyle Valley roadside farm stand: ROAD_X = 2560, standX = 2574, standZ = -1290 - 16 = -1306
    tx = 2574; ty = 2.0; tz = -1306;
    cx = 2556; cy = 5.0; cz = -1292;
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
  id: "legacy-3d-wave2",
  title: "Gang City: Legacy 3D Cleanup — Wave 2",
  description: "Upgrades Highway suspension bridge towers, Lowport Harbour fishing boats, Coyle Valley farm stand/coop, airside Follow-Me van, and removes bare-box desert/camp junk.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · UPGRADED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { drawCalls: { label: "Draw calls", better: "lower" } },
  subjects,
  stage: stageWave2,
};

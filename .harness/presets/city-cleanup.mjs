/* CITY CLEANUP — before/after for:
   1. Deleting County Jail (un-burying City Beach, Pier & Floating Dock)
   2. Moving City Hall out of the West Harbour Moat onto dry land
   3. Upgrading Halloran Field's ARFF Fire Station + replacing primitive Crash Tenders
      with high-craft PBR fire engines from emergencykit.js */

const subjects = [
  {
    id: "beach-pier",
    label: "City Beach & Pier (County Jail Removed)",
    focus: "Looking north across City Beach, boardwalk, pier, and floating dock. BEFORE: County Jail and its 18 m asphalt approach road cut straight through the middle of the beach and bury the pier head & dock. AFTER: clean beach, open harbour water, intact pier and dock.",
    shot: "beach-pier",
  },
  {
    id: "city-hall-moat",
    label: "West Harbour Moat & City Hall",
    focus: "Looking west across the West Harbour Moat from Downtown. BEFORE: City Hall and its approach road sit directly inside the harbour moat. AFTER: clear harbour water with City Hall moved onto dry land.",
    shot: "city-hall-moat",
  },
  {
    id: "arff-station",
    label: "Halloran Field — ARFF Fire Station & Firetrucks",
    focus: "Close-up of the runway fire station and the firetrucks parked in its open bays. BEFORE: flat pasted-box station and 30-line BoxGeometry crash tenders. AFTER: trimmed architectural ARFF station with high-craft PBR fire engines.",
    shot: "arff-station",
  },
];

async function stageCleanup(input) {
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
      if (child.id === "__cleanupOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__cleanupSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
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
    if (CBZ.dayPhase) CBZ.dayPhase(0.28); // crisp morning sun
    // Step 2s so airside spawns the firetrucks in the ARFF bays
    for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30);
    await wait(300);

    const overlay = document.createElement("div");
    overlay.id = "__cleanupOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__cleanupSeq = { overlay };
  }

  const subject = input.subject;
  let cx = 0, cy = 20, cz = -860, tx = -30, ty = 0, tz = -920;
  const facts = {};

  if (subject.shot === "beach-pier") {
    // Elevated angle from Downtown boardwalk looking north over beach, pier, and moat
    cx = -95; cy = 34; cz = -828;
    tx = -28; ty = 0; tz = -928;
    const hasJail = !!(CBZ.govComplexes && CBZ.govComplexes.find((c) => c.id === "countyjail"));
    facts.countyJailPresent = hasJail ? 1 : 0;
  } else if (subject.shot === "city-hall-moat") {
    // Elevated angle looking west across West Harbour Moat
    cx = -155; cy = 42; cz = -620;
    tx = -265; ty = 6; tz = -690;
    const ch = CBZ.govComplexes && CBZ.govComplexes.find((c) => c.id === "cityhall");
    facts.cityHallX = ch ? Math.round(ch.cx) : 0;
  } else if (subject.shot === "arff-station") {
    // Aim straight at Halloran Field's ARFF Fire Station bays & parked firetrucks
    const ap = (CBZ.airports && CBZ.airports[0]) || null;
    const fire = ap && ap.fire;
    if (fire && fire.bays && fire.bays.length) {
      const b0 = fire.bays[0];
      const h = b0.heading || 0;
      const fx = Math.sin(h), fz = Math.cos(h);
      const sx = Math.cos(h), sz = -Math.sin(h);
      tx = fire.x != null ? fire.x : b0.x;
      ty = 3.2;
      tz = fire.z != null ? fire.z : b0.z;
      cx = tx + fx * 26 + sx * 12;
      cy = 9.5;
      cz = tz + fz * 26 + sz * 12;
      facts.fireX = Math.round(tx);
      facts.fireZ = Math.round(tz);
    } else {
      cx = -300; cy = 12; cz = -120; tx = -320; ty = 3; tz = -150;
    }
  }

  // Position player near camera so LOD / streaming keeps the subject crisp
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
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = { ...facts, drawCalls: Number(render.calls || 0) };
  return { ok: true, cam: [cx, cy, cz].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "city-cleanup",
  title: "Gang City: Overlap Removal + ARFF Firetrucks Upgrade",
  description: "Deletes County Jail (un-burying City Beach, Pier & Floating Dock), moves City Hall clear of the West Harbour Moat, and upgrades Halloran Field's ARFF Fire Station & primitive Crash Tenders.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · CLEANED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    countyJailPresent: { label: "County Jail present", better: "lower" },
    drawCalls: { label: "Draw calls", better: "lower" },
  },
  subjects,
  stage: stageCleanup,
};

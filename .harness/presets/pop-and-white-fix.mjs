/* POP-IN, WHITE-IN-DISTANCE & ROAD REALISM — before/after for:
   1. East Annex roads: blinding white sidewalks + fake tarmac + flat lawn + white poles + fog-split stadium
      → downtown-grade streetkit asphalt, scored concrete sidewalks, raised 3D granite curbs, 3D island grass, metallic poles, crisp stadium
   2. East Annex Bridge: blinding white concrete/pylons/cables + grey tarmac → realistic bridge asphalt, concrete, steel
   3. Backcountry Meadow & Halloran Airport: zero 3D grass (freed vertex colors) + chalk-white hangars/terminal + chalk-white distant downtown
      → lush 3D meadow grass, realistic sRGB/linear airport structures, crisp distant skyline
   4. Downtown Spawn (Cinder St): blinding white street poles + early 160 m fog wash → metallic poles + crisp 480 m fog start
   5. Goldspire Town Square: early streaming pop-in & bare park lawn → seamless 1153 m keepR + invalidated 3D park grass */

const subjects = [
  {
    id: "east-annex-road",
    label: "East Annex Road, Sidewalks, Grass & Stadium",
    focus: "East Annex Avenue looking east toward the Speedway. BEFORE: blinding white flat sidewalks, fake light-grey tarmac, 0 island grass blades, white lamp poles, washed-out stadium. AFTER: dark streetkit asphalt, scored concrete footways, 3D granite curbs, 3D grass, galvanized steel poles, crisp stadium.",
    x: 320, z: -700, yaw: -Math.PI / 2, pitch: -0.06,
  },
  {
    id: "annex-bridge",
    label: "East Annex Bridge — Deck, Walkways & Pylons",
    focus: "Looking east across the East Annex cable-stayed bridge. BEFORE: blinding white walkways, parapets, steel pylons & cables over grey tarmac. AFTER: realistic dark asphalt deck, linear-calibrated concrete walkways & architectural steel.",
    x: 175, z: -700, yaw: -Math.PI / 2, pitch: -0.04,
  },
  {
    id: "airport-meadow",
    label: "Backcountry Meadow, Halloran Airport & Skyline",
    focus: "Backcountry meadow looking north at Halloran Airport and Downtown. BEFORE: zero 3D grass blades (vertex colors freed), chalk-white hangars & terminal, chalk-white distant skyline. AFTER: full 3D meadow grass, realistic steel/concrete airport, crisp atmospheric skyline.",
    x: -450, z: 150, yaw: 0, pitch: -0.05,
  },
  {
    id: "downtown-spawn",
    label: "Downtown Spawn (Cinder St) — Poles & Fog Start",
    focus: "Looking north down Cinder St from spawn. BEFORE: blinding white street lamp poles and 160 m fogNear washing mid-distance towers pale. AFTER: realistic metallic galvanized poles and clean 480 m fogNear clarity.",
    x: 10, z: -700, yaw: 0, pitch: -0.05,
  },
  {
    id: "goldspire-town",
    label: "Goldspire Town Square — Park Grass & Horizon",
    focus: "Standing in Goldspire Town Square looking north. BEFORE: narrow 449 m stream keepR and delayed town grass. AFTER: expanded 1153 m keepR and lush 3D park grass immediately after splat paint.",
    x: 150, z: 1370, yaw: 0, pitch: -0.08,
  },
];

async function stagePopAndWhite(input) {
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
      if (child.id === "__popWhiteOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__popWhiteSeq;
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
    if (CBZ.dayPhase) CBZ.dayPhase(0.32); // clear midday sun so white-in-distance & sidewalks read honestly
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__popWhiteOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__popWhiteSeq = { overlay };
  }

  const sub = input.subject;
  const A = CBZ.city && CBZ.city.arena;
  const cam = CBZ.camera;
  const py = A && A.groundHeightAt ? (A.groundHeightAt(sub.x, sub.z) || 0) : 0;

  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(sub.x, py, sub.z);
    if (CBZ.player.group) CBZ.player.group.visible = false;
  }
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}

  // Settle using the REAL CBZ.camera so grassfield, sight, farcull, metro, and cityground all converge
  cam.rotation.order = "YXZ";
  for (let i = 0; i < 50; i++) {
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(sub.x, py, sub.z);
    cam.position.set(sub.x, py + 2.2, sub.z);
    cam.rotation.set(sub.pitch || -0.06, sub.yaw || 0, 0);
    cam.updateMatrixWorld(true);
    CBZ.stepSim(1 / 30);
  }
  cam.position.set(sub.x, py + 2.2, sub.z);
  cam.rotation.set(sub.pitch || -0.06, sub.yaw || 0, 0);
  cam.updateMatrixWorld(true);
  if (typeof CBZ.sightPublish === "function") CBZ.sightPublish();
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, cam);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const gStats = CBZ.grassField && CBZ.grassField.stats ? CBZ.grassField.stats() : null;
  const fogNear = CBZ.scene && CBZ.scene.fog ? Math.round(CBZ.scene.fog.near) : 0;
  const keepR = CBZ.slice && CBZ.slice.keepR ? Math.round(CBZ.slice.keepR()) : 0;
  const grassBlades = gStats ? (gStats.blades || 0) : 0;
  const grassR = gStats && gStats.tier ? (gStats.tier.R || 0) : 0;

  const facts = {
    grassBlades,
    grassR: grassR + "m",
    fogNear: fogNear + "m",
    keepR: keepR + "m",
  };

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:740px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#d6e4ee;font-size:12.5px;font-weight:550;max-width:720px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = {
    grassBlades,
    grassRadiusM: grassR,
    fogNearM: fogNear,
    streamKeepRM: keepR,
    drawCalls: Number(render.calls || 0),
  };
  return { ok: true, cam: [sub.x, +(py + 2.2).toFixed(1), sub.z], metrics };
}

export default {
  id: "pop-and-white-fix",
  title: "Gang City: Eliminate Pop-In, White-in-Distance & Fake Roads",
  description: "Upgrades East Annex roads & bridge to downtown streetkit realism, restores 3D grass on backcountry meadows & East Annex with wider smooth fade-in, eliminates sRGB/linear white-outs & mid-distance fog-split wash, and expands stream/metro/hardware radii out of player view.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    grassBlades: { label: "3D Grass Blades", better: "higher" },
    grassRadiusM: { label: "Grass Radius (m)", better: "higher" },
    fogNearM: { label: "Fog Start (m)", better: "higher" },
    streamKeepRM: { label: "Stream Keep Radius (m)", better: "higher" },
    drawCalls: { label: "Draw Calls", better: "lower" },
  },
  subjects,
  stage: stagePopAndWhite,
};

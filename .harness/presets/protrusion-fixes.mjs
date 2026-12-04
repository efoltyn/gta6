/* PROTRUSION & CLIPPING FIXES — before/after for all 6 systemic protrusion bugs:
   1. Downtown Spawn outdoor escalator stabbing 3.2 m through corner Freeland County building
   2. Halloran Airport Terminal escalator crashing through glass balustrade + 3-sided cage into TSA X-ray conveyor
   3. East Annex Bridge west portal, solid curbs & railings jutting 11 m into Downtown's East Ring Road
   4. Homeless camp fire barrel & shopping cart spilling over curb into Downtown street lane
   5. Capitol colonnade cornice & parapet beams stabbing into 2nd-floor wing windows
   6. Downtown crossroad stunt ramp blocking 4-way intersection & aimed at corner signal pole */

const subjects = [
  {
    id: "downtown-escalator",
    label: "Downtown Spawn (Cinder St) — Protruding Escalator Removed",
    focus: "Cinder St corner right at spawn. BEFORE: hardcoded 9 m outdoor escalator bank & floating 4.6 m deck stab 3.2 m through the Freeland County building onto the sidewalk, swallowing the FOR SALE sign. AFTER: clean corner building facade and unobstructed sidewalk.",
    cam: [4, 3.0, -696], target: [16, 2.2, -714],
  },
  {
    id: "airport-escalator",
    label: "Halloran Terminal — Escalator, Balustrade & TSA Clearance",
    focus: "Halloran Airport Terminal mezzanine. BEFORE: escalator crashes through solid glass balustrade, capped by a 3-sided closed railing cage colliding into protruding TSA X-ray rollers. AFTER: clean balustrade opening, open flush top landing, and recessed TSA concourse.",
    cam: [-231.5, 6.8, 22.5], target: [-240.5, 4.4, 10.5],
  },
  {
    id: "bridge-portal-in-road",
    label: "East Annex Bridge — West Portal & Curbs Clear of Ring Road",
    focus: "Downtown East Ring Road at Verde Ave & Cinder St. BEFORE: 5.2 m concrete bridge portal, solid curb walls, and railings start 11 m too far west directly inside the city intersection. AFTER: open intersection with bridge portal & barriers starting cleanly at the eastern curb.",
    cam: [142, 6.0, -692], target: [162, 2.2, -701],
  },
  {
    id: "homeless-camp-in-road",
    label: "Downtown Street Camp — Cart & Fire Barrel Off Carriageway",
    focus: "Brine St block edge. BEFORE: camp anchored to lot.w/2 (mid-sidewalk), pushing burning fire barrel and shopping cart over the curb into the street lane. AFTER: camp anchored to building wall with street carriageway completely clear.",
    cam: [-109, 5.2, -607], target: [-95, 1.5, -621],
  },
  {
    id: "capitol-colonnade",
    label: "The Capitol — Colonnade Cornice Flush With Wing Facade",
    focus: "Capitol Senate Wing colonnade joint. BEFORE: +0.5 m cornice & parapet overhang applied along the abutting long axis, stabbing through 2nd-floor wing windows. AFTER: flush stone cornice joining cleanly at the wing wall.",
    cam: [2247, 7.6, -4476], target: [2254, 5.5, -4487.5],
  },
  {
    id: "crossroad-stunt-ramp",
    label: "Meridian Ave & Cinder St — Crossroad Stunt Ramp Removed",
    focus: "4-way intersection at Meridian Ave & Cinder St. BEFORE: wooden stunt ramp on vertical posts sitting across the stop bar/crosswalk aimed at the corner signal pole. AFTER: clear urban intersection (ramps placed only on open non-crossroad stretches).",
    cam: [-166, 5.2, -700], target: [-152, 1.5, -715],
  },
];

async function stageProtrusions(input) {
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
      if (child.id === "__protrusionOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__protrusionSeq;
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
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena &&
          CBZ.city.arena.root && CBZ.city.arena.root.userData &&
          CBZ.city.arena.root.userData.shells && CBZ.city.arena.root.userData.shells.length >= 30) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return false;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30);
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__protrusionOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__protrusionSeq = { overlay };
  }

  const sub = input.subject;
  const A = CBZ.city && CBZ.city.arena;
  const cam = CBZ.camera;
  const [cx, cy, cz] = sub.cam;
  const [tx, ty, tz] = sub.target;

  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(cx, 0, cz);
    if (CBZ.player.group) CBZ.player.group.visible = false;
  }
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}

  for (let i = 0; i < 30; i++) {
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(cx, 0, cz);
    cam.position.set(cx, cy, cz);
    cam.lookAt(tx, ty, tz);
    cam.updateMatrixWorld(true);
    CBZ.stepSim(1 / 30);
  }
  cam.position.set(cx, cy, cz);
  cam.lookAt(tx, ty, tz);
  cam.updateMatrixWorld(true);
  if (typeof CBZ.sightPublish === "function") CBZ.sightPublish();
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, cam);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  // Live protrusion counters
  const escCount = CBZ.cityEscalators ? CBZ.cityEscalators().length : 0;
  const downtownEsc = CBZ.cityEscalators
    ? CBZ.cityEscalators().filter((e) => e.footprint && Math.hypot((e.footprint.minX + e.footprint.maxX) * 0.5, (e.footprint.minZ + e.footprint.maxZ) * 0.5 + 700) < 60).length
    : 0;
  const SK = CBZ.streetKit;
  const crossRamps = (CBZ.cityStuntJumps || []).filter((r) => SK && SK.regionAt && SK.regionAt(r.x, r.z) === 0).length;

  const facts = {
    downtownEscalators: downtownEsc,
    crossroadRamps: crossRamps,
    totalEscalators: escCount,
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

  return {
    ok: true,
    cam: [cx, cy, cz],
    metrics: {
      downtownEscalators: downtownEsc,
      crossroadRamps: crossRamps,
      drawCalls: Number(render.calls || 0),
    },
  };
}

export default {
  id: "protrusion-fixes",
  title: "Gang City: Eliminate Building, Road & Landmark Protrusions",
  description: "Removes the rogue Downtown Spawn outdoor escalator stabbing through Freeland County, opens & aligns Halloran Terminal's escalator/balustrade/TSA concourse, pulls East Annex Bridge's west portal & curbs clear of Downtown's East Ring Road, anchors homeless camps to building walls off traffic lanes, flushes Capitol colonnade beams clear of wing windows, and clears stunt ramps out of urban intersections.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    downtownEscalators: { label: "Downtown Protruding Escalators", better: "lower" },
    crossroadRamps: { label: "Urban Crossroad Ramps", better: "lower" },
    drawCalls: { label: "Draw Calls", better: "lower" },
  },
  subjects,
  stage: stageProtrusions,
};

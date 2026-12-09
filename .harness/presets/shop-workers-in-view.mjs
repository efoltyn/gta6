/* SHOP WORKERS ARE THERE BEFORE YOU ARE (owner 2026-12-09)
   "when you go to places like saltlands ... the workers at stores only spawn
   in when you get inside the store, it looks like a ghost town from running
   or driving up".

   Each subject clears a shop's clerk, puts the player out past the drawn band
   facing the shop, and moves him straight in at a run (6.5 m/s) or a drive
   (22 m/s) to just inside the door, stepping the real sim the whole way. It
   records where the clerk was first POSTED (a body exists) and first DRAWN
   (his rig is on screen), then pictures the counter from the doorway with
   the game camera's own view of who is drawn.

   A desert-town shop is used when one is built (Saltlands and the other
   towngen towns); otherwise the nearest shop with a counter.

     ba shop-workers-in-view --before-ref origin/main
*/

const subjects = [
  { id: "run-up", shot: "run", label: "1. Running up to a shop", focus: "Clerk posted and drawn before you reach the door, never popped in front of you." },
  { id: "drive-up", shot: "drive", label: "2. Driving up to a shop (22 m/s)", focus: "Same at road speed: the counter is staffed when you pull up." },
  { id: "open-street", shot: "street", label: "3. People ahead at the edge of the draw distance", focus: "Bodies on screen between 60% and 100% of the drawn band: drawn, not held invisible." },
];

async function stage(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  let S = window.__shopWorkers;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 240000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    let clickedPlay = false;
    const playing = await until(() => {
      if (CBZ.game.state === "paused") { const res = document.getElementById("resumeBtn"); if (res) res.click(); CBZ.game.state = "playing"; }
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player) return true;
      if (!clickedPlay || CBZ.game.state === "menu" || CBZ.game.state === "title") { const btn = document.getElementById("playBtn"); if (btn) { btn.click(); clickedPlay = true; } }
      return false;
    }, 180000, 350);
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    CBZ.qualityAuto = false; CBZ.qualityLocked = true;
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.30); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(500);
    for (let i = 0; i < 30; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 30); }
    const badge = document.createElement("div");
    badge.id = "__shopBadge";
    badge.style.cssText = "position:fixed;top:12px;left:12px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);
    S = window.__shopWorkers = { badge, realRender: CBZ.renderer.render, used: [] };
  }
  CBZ.renderer.render = S.realRender;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
    if (child.id === "__shopBadge") continue;
    child.style.visibility = "hidden";
  }
  function setBadge(title, sub, lines) {
    const tagBg = before ? "#9e2b2b" : "#1f7a44";
    const rows = (lines || []).map((l) => "<div style='font-size:12px;margin-top:2px'>" + l + "</div>").join("");
    S.badge.innerHTML = "<div style='display:inline-block;background:rgba(12,16,22,.86);border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:9px 13px;max-width:600px'>" +
      "<div style='display:flex;gap:8px;align-items:center;margin-bottom:4px'><span style='background:" + tagBg + ";color:#fff;font-weight:700;font-size:11px;padding:2px 7px;border-radius:4px'>" + (before ? "BEFORE" : "AFTER") + "</span>" +
      "<span style='font-weight:700;font-size:14px'>" + title + "</span></div><div style='font-size:12px;color:#d6e0ec'>" + sub + "</div>" + rows + "</div>";
  }

  const P = CBZ.player, A = CBZ.city.arena;
  const band = CBZ.pedDrawBand ? CBZ.pedDrawBand() : { vis: Math.sqrt(95 * 95), preVis: 103 };
  const visR = band.vis || 95;
  const ground = (x, z) => (CBZ.groundAt ? CBZ.groundAt(x, z, 0) : 0) || 0;
  const camYawTo = (dx, dz) => Math.atan2(-dx, -dz);   // forward = (-sin yaw, -cos yaw)
  function place(x, z, yaw) {
    P.pos.set(x, ground(x, z), z);
    P.vx = 0; P.vy = 0; P.vz = 0; P.speed = 0; P.grounded = true; P.driving = false; P.inCar = false;
    P.dead = false; P.hp = Math.max(P.hp || 100, 100);
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = 0.06; }
    if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.y = yaw + Math.PI; }
  }
  function step(n, dt) { for (let i = 0; i < n; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(dt || 1 / 30); } }
  function drawn(p) { return !!(p && p.group && p.group.visible !== false && !p._spawnHidden && p.group.parent); }

  // ---- the shop: a desert town's first, else the nearest with a counter ----
  function doorOf(b) {
    const d = b.localDoor || b.door;
    return d && d.x != null ? d : null;
  }
  function pickShop() {
    const L = (A.shopLots || []).filter((l) => l && l.building && l.building.vendorSpot && !l.demolished && doorOf(l.building) && S.used.indexOf(l) < 0);
    if (!L.length) return null;
    const desert = L.filter((l) => /salt|desert|gulch|mesa|dune/i.test((l.building.name || "") + " " + (l.name || "") + " " + (l.biome || "") + " " + (l.town || "")));
    const pool = desert.length ? desert : L;
    let best = null, bd = Infinity;
    for (const l of pool) {
      const vs = l.building.vendorSpot, d = Math.hypot(vs.x - P.pos.x, vs.z - P.pos.z);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }

  let metrics = {}, note = "", cam = null;

  if (shot === "run" || shot === "drive") {
    const lot = pickShop();
    if (!lot) return { ok: false, err: "no shop with a counter and a door in this arena" };
    S.used.push(lot);
    const b = lot.building, vs = b.vendorSpot, dr = doorOf(b);
    let ox = dr.x - vs.x, oz = dr.z - vs.z;
    const L0 = Math.hypot(ox, oz) || 1; ox /= L0; oz /= L0;            // counter -> door, i.e. out of the shop
    // clear the counter (both sides start with nobody posted)
    if (b.vendor && CBZ.cityDespawnPed) { try { CBZ.cityDespawnPed(b.vendor); } catch (_) {} b.vendor = null; }
    const START = 185, speed = shot === "run" ? 6.5 : 22, dt = 1 / 30;
    const sx = dr.x + ox * START, sz = dr.z + oz * START;
    const yaw = camYawTo(-ox, -oz);
    place(sx, sz, yaw);
    step(20, dt);
    if (b.vendor && CBZ.cityDespawnPed) { try { CBZ.cityDespawnPed(b.vendor); } catch (_) {} b.vendor = null; }
    let postedAt = -1, drawnAt = -1, s = START;
    while (s > -1.2) {
      s -= speed * dt;
      const x = dr.x + ox * s, z = dr.z + oz * s;
      P.pos.set(x, ground(x, z), z);
      P.speed = speed; P.vx = -ox * speed; P.vz = -oz * speed;
      if (CBZ.cam) CBZ.cam.yaw = yaw;
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
      step(1, dt);
      const v = b.vendor, dC = Math.hypot(vs.x - P.pos.x, vs.z - P.pos.z);
      if (v && postedAt < 0) postedAt = dC;
      if (v && drawnAt < 0 && drawn(v)) drawnAt = dC;
    }
    P.speed = 0; P.vx = 0; P.vz = 0;
    step(8, dt);
    const v = b.vendor;
    const atDoor = drawn(v) ? 1 : 0;
    metrics = { postedAtM: +postedAt.toFixed(1), drawnAtM: +drawnAt.toFixed(1), drawnAtDoor: atDoor };
    // the picture: from the doorway at eye height, at the counter
    const W = canvas.width || 1180, H = canvas.height || 700;
    const ex = dr.x + ox * 1.6, ez = dr.z + oz * 1.6, ey = ground(ex, ez) + 1.65;
    cam = new T.PerspectiveCamera(58, W / H, 0.1, 4000);
    cam.position.set(ex, ey, ez);
    cam.lookAt(vs.x, ground(vs.x, vs.z) + 1.25, vs.z);
    cam.updateMatrixWorld(true);
    const name = (b.name || lot.name || lot.kind || "shop");
    setBadge(input.subject.label, name + " — " + (shot === "run" ? "ran" : "drove") + " in from " + START + " m, facing the counter (drawn band " + Math.round(visR) + " m)", [
      "Clerk posted at: <b>" + (postedAt < 0 ? "never" : postedAt.toFixed(0) + " m") + "</b> &nbsp; first drawn at: <b>" + (drawnAt < 0 ? "never" : drawnAt.toFixed(0) + " m") + "</b>",
      "At the door: <b>" + (atDoor ? "clerk behind the counter" : "counter EMPTY (" + (v ? "posted, not drawn" : "nobody posted") + ")") + "</b>",
    ]);
    note = name + " posted=" + postedAt.toFixed(0) + " drawn=" + drawnAt.toFixed(0) + " door=" + atDoor;
  }

  if (shot === "street") {
    // the game camera as it stands after the drives: count everybody on the
    // padded screen in the band's outer part, drawn or held undrawn
    step(15, 1 / 30);
    const camG = CBZ.camera;
    camG.updateMatrixWorld(true);
    const v3 = new T.Vector3();
    let inView = 0, shown = 0;
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || !p.pos || p.inCar || p.culled) continue;
      const d = Math.hypot(p.pos.x - camG.position.x, p.pos.z - camG.position.z);
      if (d < visR * 0.6 || d > visR) continue;
      v3.set(p.pos.x, (p.pos.y || 0) + 1.0, p.pos.z).applyMatrix4(camG.matrixWorldInverse);
      if (v3.z > -0.1) continue;
      v3.applyMatrix4(camG.projectionMatrix);
      if (Math.abs(v3.x) > 1 || Math.abs(v3.y) > 1) continue;
      if (CBZ.npcOccluded && CBZ.npcOccluded(p.pos.x, p.pos.y || 0, p.pos.z, camG)) continue;
      inView++;
      if (drawn(p)) shown++;
    }
    metrics = { heldInvisible: inView - shown, drawnInBandEdge: shown };
    setBadge(input.subject.label, "Unoccluded bodies on screen at " + Math.round(visR * 0.6) + "-" + Math.round(visR) + " m from the camera", [
      "On screen: <b>" + inView + "</b> &nbsp; drawn: <b>" + shown + "</b> &nbsp; held invisible: <b>" + (inView - shown) + "</b>",
    ]);
    note = "inView=" + inView + " drawn=" + shown;
  }

  if (cam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, cam);
    CBZ.renderer.render = function () {};
  } else {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, CBZ.camera);
    CBZ.renderer.render = function () {};
  }
  return { ok: true, note, metrics };
}

export default {
  id: "shop-workers-in-view",
  title: "Shop workers are there before you are",
  description: "Clerks and posted staff are put at their stations from past the drawn band and fade in at its edge when you are looking, instead of being posted at 55 m and held invisible while the camera faces them.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 420000,
  metrics: {
    postedAtM: { label: "Clerk posted at (m from counter)", better: "higher" },
    drawnAtM: { label: "Clerk first drawn at (m from counter)", better: "higher" },
    drawnAtDoor: { label: "Clerk drawn when you reach the door (1 = yes)", better: "higher" },
    heldInvisible: { label: "On-screen bodies held invisible at the band edge", better: "lower" },
    drawnInBandEdge: { label: "On-screen bodies drawn at the band edge", better: "higher" },
  },
  subjects,
  stage,
};

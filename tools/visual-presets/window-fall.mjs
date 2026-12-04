/* Gang City, Executive mode: OUT OF THE WINDOW, and THE WINDOWS THEMSELVES.

   OWNER (2026-12-03): "falling out of a window in gang city and how you can
   land stupidly and fake and you can land on a window sill etc and how fake it
   looks and how the windows in executive mode in gang city theres some weird
   gray slabs on some of the windows".

   Plates, one deterministic city (seed 90326), same cameras on both sides:
     exec-piers   eye level in the executive suite on storey 50, looking down
                  the curtain wall: the navy wall piers between window groups
                  (BEFORE) vs cased columns (AFTER)
     exec-out     out of the suite's glass at the neighbouring towers: their
                  windows as grey painted cards vs rooms you can see into
     exec-night   the same view out after dark: lit rooms vs glowing cards
     fall         the floor-50 glass shot out, the player stepped off the sill
                  and HOLDING TOWARD THE BUILDING the whole way down (the
                  player's way to "land on a sill"). Metrics say where he
                  ended up, how fast he was going, and whether a ledge grab
                  happened. The frame is 1.5 s after he stops.

   Run:  ba --preset window-fall --before https://efoltyn.github.io/gta6/gang-city.html --only before
         (publish)
         ba --preset window-fall --reuse-before <dir> --after https://efoltyn.github.io/gta6/gang-city.html

   HARNESS TRAP: stage() is serialized into the page by toString(); nothing in
   module scope is reachable inside it. Every knob rides on input.subject. */

const subjects = [
  { id: "exec-piers", label: "Executive suite, storey 50: the curtain wall from the desk", view: "piers", phase: 0.3,
    focus: "BEFORE: window bays filled with flat dark slabs flush with the glass. AFTER: the same piers cased like the corner columns." },
  { id: "exec-out", label: "Out of the suite's glass at the towers next door", view: "out", phase: 0.3,
    focus: "Every window of the neighbouring towers. BEFORE: a grey painted card 12 cm behind the glass, or nothing. AFTER: a room with depth you look down into." },
  { id: "exec-night", label: "Night: the same view out of the suite", view: "out", phase: 0.72,
    focus: "Lit rooms in the towers below: ceilings, floors and walls that move with the view vs flat glowing cards." },
  { id: "fall", label: "Shot out the glass on 50, stepped off, holding toward the building", view: "fall", phase: 0.3,
    focus: "Where does he end up? BEFORE can grab a lower sill at any speed and walk away. AFTER: no steering in the air, no grab past a one-metre drop, and the body hits the street with the speed it fell at." },
];

async function stageWindowFall(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const tick = (n, phase, keepAlive, each) => {
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { if (CBZ.dayPhase && phase != null) CBZ.dayPhase(phase); } catch (_) {}
      if (each) each(i);
      try { CBZ.stepSim(1 / 60); } catch (_) {}
      if (keepAlive && CBZ.player) { CBZ.player.dead = false; CBZ.player.hp = 100; }
    }
  };

  let S = window.__windowFall;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
      document.querySelector('[data-mode="city"]'), 360000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing";
    }, 180000, 300);
    if (!playing) return { ok: false, error: "never reached playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    window.requestAnimationFrame = function () { return 0; };
    await wait(700);
    tick(120, 0.3, true);
    const A = CBZ.city && CBZ.city.arena;
    const L = ((A && A.lots) || []).concat((A && A.shopLots) || [], (A && A.homeLots) || []);
    let b = null;
    for (const lot of L) if (lot && lot.building && lot.building.execOffice && lot.building.execOffice.floorY != null) { b = lot.building; break; }
    if (!b) return { ok: false, error: "no executive floor in this city" };
    if (b.execOffice.ensure) try { b.execOffice.ensure(); } catch (_) {}
    S = window.__windowFall = { b, hidden: [], E: b.execOffice };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }
  const b = S.b, E = S.E, Y = E.floorY, camera = CBZ.camera, P = CBZ.player;
  const W = b.w, D = b.d, ox = b.ox, oz = b.oz;
  for (const el of S.hidden) el.style.visibility = "";
  S.hidden = [];
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.style.visibility !== "hidden") { child.style.visibility = "hidden"; S.hidden.push(child); }
    }
  };
  const hidePlayer = (hide) => {
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = !hide;
    for (const child of (camera.children || [])) {
      let vm = false;
      if (child && child.traverse) child.traverse((o) => { if (o && o.isMesh && o.renderOrder >= 999) vm = true; });
      if (vm) child.visible = false;
    }
  };
  const shoot = (cam) => {
    camera.aspect = input.width / input.height; camera.fov = cam.fov || 60; camera.near = 0.05;
    camera.far = Math.max(1600, camera.far || 1600);
    camera.position.set(cam.x, cam.y, cam.z); camera.up.set(0, 1, 0);
    camera.lookAt(cam.ax, cam.ay, cam.az);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
    hideHud();
    try { if (CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true; } catch (_) {}
    CBZ.renderer.render(CBZ.scene, camera);
  };
  const result = { ok: true, subject: sub.id };
  const sp = E.spawn || { x: ox, z: oz };

  if (sub.view === "piers" || sub.view === "out") {
    // stand at the desk; the curtain wall runs along +z/-z, the corner office looks +x
    P.driving = false; P.pos.set(sp.x, Y, sp.z); P.vy = 0; P.grounded = true;
    hidePlayer(true);
    const eye = Y + 1.62;
    const cam = sub.view === "piers"
      ? { x: sp.x - 1.0, y: eye, z: sp.z, ax: sp.x - 14, ay: eye - 0.2, az: oz + D / 2, fov: 66 }
      : { x: ox + W / 2 - 1.6, y: eye, z: sp.z, ax: ox + W / 2 + 60, ay: Y - 45, az: sp.z + 25, fov: 62 };
    tick(150, sub.phase, true, () => { P.pos.set(sp.x, Y, sp.z); camera.position.set(cam.x, cam.y, cam.z); });
    hidePlayer(true);
    shoot(cam);
    result.camera = cam;
    result.metrics = { storeyY: +Y.toFixed(1) };
    return result;
  }

  if (sub.view === "street") {
    const gx = ox + W / 2 + 34, gz = oz - D * 0.2;
    P.driving = false; P.pos.set(gx, 0.2, gz); P.grounded = false;
    hidePlayer(true);
    const cam = { x: gx, y: 1.7, z: gz, ax: ox + W / 2, ay: 26, az: oz + 4, fov: 62 };
    tick(240, sub.phase, true, () => { camera.position.set(cam.x, cam.y, cam.z); });
    hidePlayer(true);
    shoot(cam);
    result.camera = cam;
    result.metrics = {};
    return result;
  }

  // ---- THE FALL --------------------------------------------------------------
  // shoot out three bays of floor-50 glass on the +x face from inside
  const inX = ox + W / 2 - 1.2, fz = oz - D * 0.25;
  let broken = 0;
  if (CBZ.cityShatterRay) {
    for (let dz = -1.6; dz <= 1.6; dz += 0.4) for (let dy = 0.9; dy <= 2.5; dy += 0.4) {
      try { if (CBZ.cityShatterRay(inX, Y + dy, fz + dz, 1, 0, 0, 3, 3)) broken++; } catch (_) {}
    }
  }
  tick(20, sub.phase, true);
  if (CBZ.game) CBZ.game.invuln = 0;
  const keys = CBZ.keys || (CBZ.keys = {});
  const yawToWall = Math.PI / 2;           // forward = (-sin, -cos) = -x: back at the building
  const startX = ox + W / 2 + 0.55;
  P.driving = false; P.dead = false; P.hp = 100;
  P.pos.set(startX, Y + 0.62, fz); P.vy = 0; P.grounded = false; P._fallPeak = 0;
  P._velX = 1.4; P._velZ = 0; P._velAt = CBZ.now || 0; P._velPx = P.pos.x; P._velPz = P.pos.z;
  const travStats = () => (CBZ.characterTraversal && CBZ.characterTraversal.stats) ? CBZ.characterTraversal.stats() : { catches: 0 };
  const c0 = travStats().catches || 0;
  let minVy = 0, landedAt = -1, landedY = null, landedV = 0, frames = 0, minDx = 1e9, maxDx = -1e9;
  hidePlayer(false);
  for (let i = 0; i < 60 * 14; i++) {
    frames++;
    if (CBZ.cam) CBZ.cam.yaw = yawToWall;
    keys["w"] = landedAt < 0;
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    try { if (CBZ.dayPhase) CBZ.dayPhase(sub.phase); } catch (_) {}
    if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
    try { CBZ.stepSim(1 / 60); } catch (_) {}
    const dx = P.pos.x - (ox + W / 2);
    if (dx < minDx) minDx = dx; if (dx > maxDx) maxDx = dx;
    if (P.vy < minVy) minVy = P.vy;
    if (landedAt < 0 && i > 5 && (P.grounded || P._traversal || P.dead)) {
      landedAt = i; landedY = P.pos.y; landedV = P._fellSpeed || -minVy;
    }
    if (landedAt >= 0 && i - landedAt > 90) break;
  }
  keys["w"] = false;
  const catches = (travStats().catches || 0) - c0;
  const bx = P.pos.x, by = P.pos.y, bz = P.pos.z;
  hidePlayer(false);
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
  const cam = { x: bx + 7.5, y: by + 3.2, z: bz + 5.5, ax: bx, ay: by + 0.4, az: bz, fov: 58 };
  shoot(cam);
  result.camera = cam;
  result.metrics = {
    panesBroken: broken,
    startHeight_m: +(Y + 0.62).toFixed(1),
    endedAtHeight_m: +by.toFixed(1),
    storeysFallen: +(((Y + 0.62) - by) / (b.FH || 3.2)).toFixed(1),
    ledgeGrabs: catches,
    impactSpeed_ms: +(landedV || 0).toFixed(1),
    peakFallSpeed_ms: +(-minVy).toFixed(1),
    closestToFacade_m: +minDx.toFixed(2),
    farthestOut_m: +maxDx.toFixed(2),
    dead: !!P.dead,
    secondsToStop: landedAt >= 0 ? +(landedAt / 60).toFixed(2) : null,
  };
  return result;
}

export default {
  id: "window-fall",
  title: "Gang City Executive: out of the window, and the windows",
  description: "The executive suite's curtain wall, the towers seen from it, tower windows at night from the street, and a fall from the shot-out floor-50 glass with the stick held toward the building.",
  beforeLabel: "BEFORE · live site",
  afterLabel: "AFTER · live site",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 900000,
  pairNote: "Same seed, same cameras, same clock on both sides. Peds and traffic are live.",
  method: "Boots Gang City like a player (Executive origin, storey 50 of the flagship), freezes rAF and drives CBZ.stepSim. The fall: three bays of floor-50 glass broken by cityShatterRay, the player placed just outside the sill moving out at 1.4 m/s, W held with the camera facing the building until he stops; metrics read off CBZ.player and the traversal audit.",
  subjects,
  stage: stageWindowFall,
};

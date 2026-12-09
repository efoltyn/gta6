/* Gang City: SHOOT A POLICE CAR / RAM A POLICE CAR.
   OWNER (2026-12-09): "shooting a police car or crashing your car into a
   police car doesn't give instant stars". Causes: a patrol cruiser's officers
   were never actors (nothing could see through them), a bullet or a ram into
   a car charged no crime at all, and a report an officer made himself still
   went through the heat ladder (a 3-star "Assaulting an Officer" came to 40
   heat = 0 stars under a 300-heat first star).
   This preset finds a real patrol cruiser on the street, stops it with the
   lane AI's own brake hold, then:
     shot: the player on foot ~10 m ahead of it; the two calls fpsmode.js makes
           for a pistol round that hits a car (cityCrime "shots-fired" +
           cityDamageCar byPlayer with the hit point), then 4 s of sim;
     ram:  the player in a sedan 22 m behind it, throttle held at ~40 mph into
           its back bumper (the real car-car crash pass), then 4 s of sim.
   Metrics: stars the instant it happens, stars 4 s later, the charge, the
   cruiser's light bar, officers standing out of it, whether it chases.
   Run: ba --preset police-car-hit --before-ref origin/main
   HARNESS TRAP: stage() is serialized; nothing in module scope is reachable. */
async function stagePoliceCarHit(input) {
  const CBZ = window.CBZ;
  if (!CBZ) return { ok: false, error: "no CBZ" };
  const subject = (input.subject && (input.subject.id || input.subject)) || "shot";
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budget, stepMs) => { const d = Date.now() + budget; while (Date.now() < d) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); } return false; };
  if (CBZ.game && CBZ.game.state === "paused" && CBZ.game.mode === "city") CBZ.game.state = "playing";
  if (!(CBZ.game && CBZ.game.state === "playing")) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'), 360000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.GANG_PERSIST = false;
    document.querySelector('[data-mode="city"]').click();
    // HARNESS TRAP: 180 s was not enough for a city boot while another
    // session's Chrome shared the Mac (the after side timed out with no
    // exception). A failure now says where the boot stood.
    // HARNESS TRAP: headless Chrome drops pointer lock, systems/camera.js
    // pauses the game ("paused", city built) and Play does not resume it;
    // the second run of this preset stopped exactly there. Unpause by hand.
    const playing = await until(() => { if (CBZ.game.state === "playing") return true; if (CBZ.game.state === "paused") { CBZ.game.state = "playing"; return true; } const b = document.getElementById("playBtn"); if (b) b.click(); return CBZ.game.state === "playing"; }, 600000, 300);
    if (!playing) {
      const bl = document.getElementById("bootload");
      return { ok: false, error: "never reached playing", state: CBZ.game.state, mode: CBZ.game.mode, boot: bl ? (bl.textContent || "").slice(0, 160) : "no bootload", playBtn: !!document.getElementById("playBtn") };
    }
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
  }
  if (!window.__pchFrozen) { window.requestAnimationFrame = function () { return 0; }; window.__pchFrozen = true; }
  // stepSim runs no updaters unless the state is "playing": re-assert it (pointer-lock pause, above)
  const step = async (ms) => { const n = Math.max(1, Math.round(ms / 1000 * 60)); for (let i = 0; i < n; i++) { CBZ.hitstop = 0; if (CBZ.game.state === "paused") CBZ.game.state = "playing"; try { CBZ.stepSim(1 / 60); } catch (_) {} if (i % 6 === 5) await wait(8); } };
  const g = CBZ.game, P = CBZ.player;
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} await step(500); }
  await step(1000);
  // a patrol cruiser on its lane (the pool tops up one per 1.1 s maintain beat)
  const cruisers = () => (CBZ.cityCars || []).filter((c) => c && c._patrolCar && !c.dead && !c.player && c.ai && c.road && !c._unitResp && !c.police && !c._pchUsed);
  for (let i = 0; i < 45 && !cruisers().length; i++) await step(1000);
  const list = cruisers();
  if (!list.length) return { ok: false, error: "no patrol cruiser on the street" };
  const car = list[0];
  car._pchUsed = true;
  // stop it where it is: the lane AI's own foot-on-the-brake hold (pullout.js)
  car._pullHoldT = 99;
  for (let i = 0; i < 20 && (car.v || 0) > 0.3; i++) await step(250);
  const h = car.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
  const ground = (x, z) => (CBZ.groundAt ? CBZ.groundAt(x, z, (P.pos.y || 0) + 2) : 0) || 0;
  const barLit = () => { const b = car._rbBar; return !!(b && ((b.red && b.red.visible) || (b.blue && b.blue.visible))); };
  const officersOut = () => (CBZ.cityCops || []).filter((c) => c && !c.dead && c._unitCar === car).length;
  const label = () => g.cityCrimeLabel || "none";
  let s0 = 0, s1 = 0, l1 = "none", contact = null, mine = null, notes = [];
  if (subject === "ram") {
    const model = CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName("Voltra Ion") : null;
    const mx = car.pos.x - fx * 22, mz = car.pos.z - fz * 22;
    try { mine = CBZ.cityMakeCar(mx, mz, h, !!car.vertical, model, 0); } catch (e) { notes.push("make: " + (e && e.message)); }
    if (!mine) return { ok: false, error: "no car for the player" };
    mine.ai = false; mine.v = 0; mine.owned = true;
    P.pos.set(mx + rx * 2.2, ground(mx + rx * 2.2, mz + rz * 2.2), mz + rz * 2.2); P.vy = 0; P.grounded = true;
    await step(300);
    try { CBZ.cityEnterVehicle(mine); } catch (e) { notes.push("enter: " + (e && e.message)); }
    for (let i = 0; i < 40 && !(P.driving && P._vehicle === mine); i++) await step(200);
    if (!(P.driving && P._vehicle === mine)) return { ok: false, error: "player never got in", notes };
    if (CBZ.cityWantedReset) CBZ.cityWantedReset();
    car._pullHoldT = 99;
    mine.pos.x = mx; mine.pos.z = mz; mine.heading = h; mine.v = 17;   // ~40 mph (the sim unit is ~2.4 mph)
    s0 = g.wanted | 0;
    CBZ.keys.w = true;
    for (let i = 0; i < 180; i++) {
      await step(1000 / 60);
      const d = Math.hypot(mine.pos.x - car.pos.x, mine.pos.z - car.pos.z);
      if (!contact && (d < 5.2 || (g.wanted | 0) > s0)) { contact = { t: +(i / 60).toFixed(2), closing: +(mine.v || 0).toFixed(1) }; }
      if (contact) { await step(100); break; }
    }
    CBZ.keys.w = false; CBZ.keys.s = true;
    s1 = g.wanted | 0; l1 = label();
    await step(1200); CBZ.keys.s = false;
    await step(2800);
  } else {
    const px = car.pos.x + fx * 10 + rx * 3, pz = car.pos.z + fz * 10 + rz * 3;
    P.pos.set(px, ground(px, pz), pz); P.vy = 0; P.grounded = true;
    if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(car.pos.x - px), -(car.pos.z - pz));
    await step(1500);
    if (CBZ.cityWantedReset) CBZ.cityWantedReset();
    car._pullHoldT = 99;
    s0 = g.wanted | 0;
    // the two calls fpsmode.js makes for a pistol round that hits a car
    const toP = { x: P.pos.x - car.pos.x, z: P.pos.z - car.pos.z }, tl = Math.hypot(toP.x, toP.z) || 1;
    const point = { x: car.pos.x + toP.x / tl * 0.95, y: (car.pos.y || 0) + 1.0, z: car.pos.z + toP.z / tl * 0.95 };
    CBZ.cityCrime(120, { x: P.pos.x, z: P.pos.z, type: "shots-fired" });
    CBZ.cityDamageCar(car, 4.2, { byPlayer: true, crumple: true, point: point, normal: { x: toP.x / tl, y: 0, z: toP.z / tl }, cal: 1 });
    s1 = g.wanted | 0; l1 = label();
    await step(4000);
  }
  const s4 = g.wanted | 0;
  const metrics = {
    starsAtOnce: s1, starsAfter4s: s4, charge: l1,
    cruiserBarLit: barLit(), officersOutOfCruiser: officersOut(),
    cruiserChasing: !!car._pursuit, cruiserSpeed: +(car.v || 0).toFixed(1),
  };
  if (contact) metrics.ramClosing = contact.closing;
  // frame: three-quarter from beside the scene, both the player and the cruiser in it
  const A = subject === "ram" && mine ? mine.pos : P.pos;
  const mx = (A.x + car.pos.x) / 2, mz = (A.z + car.pos.z) / 2;
  const span = Math.max(8, Math.hypot(A.x - car.pos.x, A.z - car.pos.z));
  const cam = { x: mx + rx * (span * 0.9 + 6) - fx * 4, y: (car.pos.y || 0) + 5.5, z: mz + rz * (span * 0.9 + 6) - fz * 4 };
  const frame = () => {
    CBZ.camera.aspect = input.width / input.height; CBZ.camera.updateProjectionMatrix();
    CBZ.camera.position.set(cam.x, cam.y, cam.z);
    CBZ.camera.lookAt(mx, (car.pos.y || 0) + 0.9, mz);
    CBZ.camera.updateMatrixWorld(true);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  };
  for (const el of Array.from(document.body.children)) { if (el !== CBZ.renderer.domElement && !(el.contains && el.contains(CBZ.renderer.domElement))) el.style.visibility = "hidden"; }
  const cap = document.createElement("div");
  cap.style.cssText = "position:fixed;left:12px;top:10px;z-index:99999;font:600 18px/1.35 -apple-system,Helvetica,sans-serif;color:#fff;background:rgba(0,0,0,.62);padding:8px 12px;border-radius:6px;visibility:visible";
  cap.textContent = (subject === "ram" ? "Rammed a patrol car at " + (contact ? contact.closing : "?") + " u/s" : "One pistol round into a patrol car") +
    " | stars at once: " + s1 + " (" + l1 + ") | after 4 s: " + s4 + " | bar " + (metrics.cruiserBarLit ? "ON" : "off") +
    " | officers out: " + metrics.officersOutOfCruiser + (metrics.cruiserChasing ? " | chasing" : "");
  document.body.appendChild(cap);
  frame();
  window.__cbzVisualCompare = { render: frame };
  return { ok: true, metrics, notes };
}
export default {
  id: "police-car-hit",
  title: "Gang City: shoot a police car, ram a police car",
  description: "A real patrol cruiser, stopped on its lane. One pistol round into it from 10 m; a sedan driven into its back at ~40 mph. Stars the instant it happens and 4 s later, the charge, the light bar, officers out.",
  beforeLabel: "BEFORE · origin/main", afterLabel: "AFTER",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 900000,
  method: "Boots Gang City like a player with requestAnimationFrame frozen and the sim stepped by hand, waits for a patrol cruiser (police.js spawnPatrolCar), holds it with the lane AI's _pullHoldT brake, then either makes fpsmode.js's two calls for a pistol hit on a car or drives the player's own sedan into it with the W key held (the real car-car crash pass). Reads g.wanted, g.cityCrimeLabel, the cruiser's _rbBar and the officers standing out of it.",
  subjects: [
    { id: "shot", label: "One pistol round into a patrol car", focus: "Stars at once? Does the crew react?" },
    { id: "ram", label: "Ramming a patrol car at ~40 mph", focus: "Stars at once? Does the unit come after you?" },
  ],
  stage: stagePoliceCarHit,
};

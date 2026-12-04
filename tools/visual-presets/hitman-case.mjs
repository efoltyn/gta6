/* Gang City hitman motel: OPEN THE CASE, PRESS E.
   OWNER (2026-12-03): "when I open the hitman's briefcase I can't pick up the
   guns inside it". The case opened on an overview with no verb, where E shut
   it; a gun could only be taken after stepping to it with A/D. This preset
   does what a player does: walk up, Open, press E once, wait. Metrics: which
   of the four case guns you are carrying after. The frame is the game's own
   inspect camera on the case.
   Run: ba --preset hitman-case --before https://efoltyn.github.io/gta6/gang-city.html
   HARNESS TRAP: stage() is serialized; nothing in module scope is reachable. */
async function stageHitmanCase(input) {
  const CBZ = window.CBZ;
  if (!CBZ) return { ok: false, error: "no CBZ" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budget, step) => { const d = Date.now() + budget; while (Date.now() < d) { try { if (test()) return true; } catch (_) {} await wait(step || 250); } return false; };
  const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'), 360000);
  if (!booted) return { ok: false, error: "never booted" };
  if (CBZ.CONFIG) CBZ.CONFIG.GANG_PERSIST = false;
  document.querySelector('[data-mode="city"]').click();
  const playing = await until(() => { if (CBZ.game.state === "playing") return true; const b = document.getElementById("playBtn"); if (b) b.click(); return CBZ.game.state === "playing"; }, 180000, 300);
  if (!playing) return { ok: false, error: "never reached playing" };
  await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
  window.requestAnimationFrame = function () { return 0; };
  const step = async (ms) => { const n = Math.round(ms / 1000 * 60); for (let i = 0; i < n; i++) { CBZ.hitstop = 0; try { CBZ.stepSim(1 / 60); } catch (_) {} if (i % 6 === 5) await wait(16); } };
  await step(1500);
  const room = CBZ.hmRoom && CBZ.hmRoom.ensure();
  if (!room || !CBZ.hmRoom.gunCase) return { ok: false, error: "no hitman room" };
  const P = CBZ.player;
  const ids = ["sniper", "shotgun", "sidearm", "smg"];
  for (const id of ids) try { if (CBZ.lockWeapon) CBZ.lockWeapon(id); } catch (_) {}
  P.driving = false; P.pos.set(room.spawn.x, P.pos.y, room.spawn.z);
  const gy = CBZ.groundAt ? CBZ.groundAt(room.spawn.x, room.spawn.z, P.pos.y + 1) : P.pos.y;
  P.pos.y = gy; P.vy = 0; P.grounded = true;
  await step(800);
  CBZ.hmRoom.gunCase.open();
  await step(1500);
  // the one press a player makes after the case opens
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", bubbles: true }));
  window.dispatchEvent(new KeyboardEvent("keyup", { key: "e", code: "KeyE", bubbles: true }));
  await step(7000);
  const have = ids.filter((id) => CBZ.hasWeapon && CBZ.hasWeapon(id));
  const caseStillOpen = !!CBZ.hmRoom.gunCase.isOpen();
  CBZ.camera.aspect = input.width / input.height; CBZ.camera.updateProjectionMatrix();
  for (const el of Array.from(document.body.children)) { if (el !== CBZ.renderer.domElement && !(el.contains && el.contains(CBZ.renderer.domElement))) el.style.visibility = "hidden"; }
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  return { ok: true, metrics: { gunsTakenWithOnePressOfE: have.length, carrying: have.join(" ") || "none", caseStillOpen } };
}
export default {
  id: "hitman-case",
  title: "Hitman motel: open the case, press E once",
  description: "Walk up to the case, Open, press E one time, wait. How many of the case's four guns are you carrying?",
  beforeLabel: "BEFORE · live", afterLabel: "AFTER",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 900000,
  method: "Boots Gang City like a player, builds the motel room, places the player at its spawn with the four case guns not owned, calls the room's own gunCase.open(), dispatches one E keydown, steps the sim 7 s with real time between frames (the take timers are real-time), reads CBZ.hasWeapon.",
  subjects: [{ id: "case", label: "One press of E after opening the case", focus: "Did the guns come out?" }],
  stage: stageHitmanCase,
};

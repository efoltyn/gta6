/* tools/frontier-renner-page.js: Renner's house in the cove, in the real page. One expression that returns JSON (await it):
   index.html?mode=city&frontier=1&seed=90210, after PLAY. It steps the game itself, nothing waits on the clock.
     window.__rn = "rise"     coming over the hill on the drive, the house below
                   "sea"      from the channel, as a boat sees it
                   "gate"     before the gate
                   "court"    inside, the front door
                   "terrace"  by the pool, the water in front
                   "night"    the rise again at ten at night, "terracenight"                                */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, R = F.renner, what = String(window.__rn || "rise"), night = /night$/.test(what), key = what === "night" ? "rise" : what.replace(/night$/, "");
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } }, W = F.rennerDrive(), r = W[Math.floor(W.length * 0.8)];
  const V = { rise: [r.x - R.x, r.z - R.z, -10, 6], sea: [-73 - 14, 40, -30, -2], gate: [72, -31, 44, -26], court: [18, -8, -26, -4], terrace: [-50, 14, -66, -30] }[key]; if (!V) return JSON.stringify({ error: "rise, sea, gate, court, terrace, night, terracenight" });
  if (C.setFPS) C.setFPS(false); C.cityHour(night ? 22 : 11.5); C.game.wanted = 0; C.game.heat = 0;
  const put = (x, z) => { P.pos.set(R.x + x, key === "sea" ? 0.3 : F.height(R.x + x, R.z + z), R.z + z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); }, look = (x, z, p) => { const y = Math.atan2(R.x + x - P.pos.x, R.z + z - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = p; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  put(V[0], V[1]); look(2 * V[0] - V[2], 2 * V[1] - V[3], 0.05); await step(7); put(V[0], V[1]); look(V[2], V[3], key === "rise" ? 0.16 : 0.05); await step(1);
  const near = C.cityPeds.filter((p) => !p.dead && Math.hypot(p.pos.x - R.x, p.pos.z - R.z) < 100); return JSON.stringify({ scene: what, at: [P.pos.x, P.pos.y, P.pos.z].map(Math.round), built: !!R.built, people: near.length, jobs: near.map((p) => p.job).slice(0, 12) });
})()

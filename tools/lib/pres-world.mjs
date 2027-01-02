// The whole game in node, nothing drawn, in Frontier with a White House in it: as its
// President ("president") or as somebody else ("street", the President is an NPC).
// Used by tools/football-check.mjs and tools/handsoff-check.mjs.
import { loadGame, startRun } from "./city-node.mjs";
export async function presWorld(origin, device = "desktop", frontier = true) {
  const W = loadGame({ frontier, search: "seed=90210", device }), C = W.CBZ; let played = 0, bad = 0, n = 0;
  C.onUpdate(0.001, (dt) => { played += dt; });
  const sim = async (sec, each) => { const from = played; while (played - from < sec) { await W.play(1); if (each && each(played - from) === false) break; } return played - from; };
  const until = async (sec, f) => { let hit = false; await sim(sec, () => !(hit = !!f())); return hit; };
  globalThis.Path2D ||= class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} addPath() {} quadraticCurveTo() {} bezierCurveTo() {} ellipse() {} };
  await startRun(W, { origin }); await W.play(12); C.renderer.render = () => {}; await sim(2);
  const ok = (v, t, more) => { n++; if (!v) bad++; W.print((v ? "ok   " : "FAIL ") + t + (more != null && (!v || process.env.V) ? "   " + (typeof more === "string" ? more : JSON.stringify(more)) : "")); return !!v; };
  const end = (name) => { const e = W.errors.map(String).filter((x) => !/Failed to parse URL/.test(x)).slice(0, 3); ok(!e.length, "no errors in the game", e.join(" | ").slice(0, 400)); W.print(name + ": " + (n - bad) + "/" + n); process.exit(bad ? 1 : 0); };
  // the President and his men on the road in front of the house
  const street = async (x = 770, z = -752) => {
    const P = C.player, y = C.groundAt(x, z, 2), men = C.protection.get("off_republic").memberPedRefs; P.pos.set(x, y, z); P.hp = P.maxHp || 100; await sim(0.2);
    men.forEach((q, i) => { const a = i * Math.PI / 3; q.staffPost = null; q._protIndoor = null; C.presidentOffice.walkCancel(q); q._secWay = null; q.controlled = false; q.ko = 0; q.pos.set(x + Math.sin(a) * 2.6, y, z + Math.cos(a) * 2.6); C.moves.reset(C.moves.motor(q), q.pos); });
    await sim(1.5); return men;
  };
  const person = (x, z, o) => { const p = C.cityMakePed(x, z, () => 0.51, Object.assign({ job: "citizen", armed: false, allowVisibleSpawn: true }, o)); p.pos.set(x, C.groundAt(x, z, 2), z); if (p.group && !p.group.parent) C.scene.add(p.group); if (C.cityPeds.indexOf(p) < 0) C.cityPeds.push(p); return p; };
  return { W, C, sim, until, ok, end, street, person };
}

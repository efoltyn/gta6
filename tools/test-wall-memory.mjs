/* A walker remembers how far the nearest wall is and does not ask the grid in every picture (entities/gait.js nearWall).
   His feet must come down where they do when he asks every time: the same walk twice, past the same walls, to the last bit.
        node tools/test-wall-memory.mjs */
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const { CBZ: C, THREE: T, print } = loadGame({ device: "desktop" });
C.loopHold = true;
const root = new T.Group(); C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing" });
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0, clampToCity() {} };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// house fronts and posts, from touching his way to far off it
for (let i = 0; i < 60; i++) { const x = (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 4), z = i * 3 + rnd() * 2, w = 0.1 + rnd(); C.colliders.push({ minX: x - (x < 0 ? w : 0), maxX: x + (x < 0 ? 0 : w), minZ: z, maxZ: z + 0.1 + rnd() * 2.5, y0: 0, y1: 0.4 + rnd() * 3 }); }
C.markCollidersDirty();
const ask = C.queryCollidersInto; let asked = 0;
C.queryCollidersInto = function () { asked++; return ask.apply(this, arguments); };
function walk(forget) {
  const random = Math.random; Math.random = () => 0.5; C.now = 1000; asked = 0; const out = [];
  try {
    const ch = C.makeCharacter({ build: "m", skin: 0xaa7755, torso: 0x233973, arms: 0x233973, legs: 0x333333, shoes: 0x111111 }); root.add(ch.group); ch.phase = 0;
    if (C.walkStyle) C.walkStyle.know(ch, { style: "easy", seed: 1 });      // (the same walker twice: no two people are dealt quite the same walk)
    for (let i = 0; i < 3000; i++) {
      const v = 1.2 + 2.5 * (i > 1500 ? 1 : 0), t = i / 60;
      C.now += 1000 / 60; ch.group.position.z = (ch.group.position.z || 0) + v / 60; ch.group.position.x = 0.3 * Math.sin(t * 0.7); ch.group.rotation.y = Math.atan2(0.21 * Math.cos(t * 0.7), v);
      C.camera.position.set(ch.group.position.x, 2, ch.group.position.z - 5);
      if (forget && ch._gv) ch._gv.wg = 0;
      C.animChar(ch, v, 1 / 60);
      for (const F of ch._gv.feet) out.push(F.ax, F.ay, F.az, F.cx, F.cz);
      out.push(ch.parts.ll.rotation.x, ch.parts.rl.rotation.x, ch.low.ll.rotation.x, ch.low.rl.rotation.x);
    }
    ch.group.removeFromParent();
  } finally { Math.random = random; }
  return { out, asked };
}
const a = walk(true), b = walk(false);
let worst = 0; for (let i = 0; i < a.out.length; i++) worst = Math.max(worst, Math.abs(a.out[i] - b.out[i]));
print({ pictures: 3000, asked: a.asked, "asked with a memory": b.asked, worst });
assert.equal(a.out.length, b.out.length); assert(a.out.every(Number.isFinite)); assert.equal(worst, 0, "his feet came down somewhere else"); assert(b.asked < a.asked * 0.9);

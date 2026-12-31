// Compare sampled routes with the previous point-by-point implementation.
// Exercise door permissions and obstacles moving during a window rebuild.
import fs from "node:fs";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../src/systems/navgrid.js", import.meta.url), "utf8");
const referenceSrc = src.replace(/  function cellBlocked\([\s\S]*?  function inWindow\(/, `  function standable(x, z) {
    if (!blocked) return true;
    const j = ix(x), k = iz(z);
    if (j < 0 || j >= nx || k < 0 || k >= nz) return true;
    const id = k * nx + j;
    if (blocked[id]) return false;
    return !(dgrid && dgrid[id]) || doorOk(dgrid[id]);
  }
  function inWindow(`).replace("if (cellBlocked(ix(x), iz(z))) return true;", "if (!standable(x, z)) return true;");
assert.notEqual(referenceSrc, src);

let seed = 12282;
const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
const points = Array.from({ length: 4096 }, () => [random()*100-50, random()*100-50, 3+(random()*12|0), random()<0.5]);
const rays = Array.from({ length: 8192 }, () => [random()*16-8, random()*14-7, random()*20-10, random()*54-27, 0.75]);

function check(source) {
  const door = { _bd: 1, key: 3, minX: -2, maxX: 2, minZ: -7, maxZ: -6.9 };
  const walls = [];
  for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
    if (j || k) walls.push({ minX: j*20-5.5, maxX: j*20+5, minZ: k*20-7, maxZ: k*20+7 });
  }
  const CBZ = {
    colliders: [...walls, door],
    game: { mode: "city", elapsed: 1 },
    bodyDoors: {
      passable: (p, c) => c.free || p?.key === c.key,
      near(x, z, r, out) { out.length = 0; out.push(door); },
    },
  };
  new Function("window", source)({ CBZ, performance });
  const nav = CBZ.navGrid, out = [];
  const focus = () => nav.focus(0, 0, 60, { coarseOver: 34 });
  assert.equal(nav.lineBlocked(0, 0, 0, -12), false);
  focus();
  for (let s = 0; s < 3; s++) {
    door.free = s === 1;
    assert.equal(nav.lineBlocked(0, 0, 0, -12), !door.free);
    if (s) {
      const w = walls[s], x = w.minX + 0.5, z = w.minZ + 3;
      assert.equal(nav.standable(x, z), false);
      w.minX += 2;
      w.maxX += 2;
      CBZ.navVoidsVersion = s;
      CBZ.game.elapsed++;
      focus();
      assert.equal(nav.standable(x, z), false); // Previous window still serves while rebuilding.
      for (let i = 0; i < 10 && nav.version() === s; i++) focus();
      assert.equal(nav.version(), s + 1);
      assert.equal(nav.standable(x, z), true);
    }
    for (const p of points) out.push(nav.nearestFree(...p));
    for (const ray of rays) out.push(nav.lineBlocked(...ray));
    for (let i = 0; i < 60; i++) {
      out.push(nav.plan({ x: 0, z: 1 }, { x: points[i][0], z: points[i][1] }, { actor: { key: i%4 } }));
    }
    out.push(nav.version());
  }
  return out;
}

const reference = check(referenceSrc);
assert.deepStrictEqual(check(src), reference);
console.log(reference.length, "navigation results matched");

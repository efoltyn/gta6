// Exercise real city rigs and the instance pass directly, with no renderer or scene builder.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
const frontier = !process.argv.includes('--city'),
  reference = process.argv.includes('--reference');
const device = process.argv.includes('--desktop') ? 'desktop' : 'phone';
const { CBZ: C, errors, print } = loadGame({ device, frontier });
C.game.mode = 'city';
C.game.state = 'playing';
C.player.pos.set(0, 0, 0);
C.cardUp = 1;
C.camera.position.set(0, 1.5, 4);
C.camera.lookAt(0, 1.5, -5);
C.camera.updateMatrixWorld();
C.programTicket = undefined;
C.cityPedsNear = () => actors;
C.viewOcclusionValid = () => false;
const tick = C.always.find((x) => x.order === 96 && x.fn.name === 'tick').fn;
const actors = Array.from({ length: 64 }, (_, i) => {
  const x = ((i % 8) - 3.5) * 0.7,
    z = -6 - Math.floor(i / 8) * 0.9;
  const a = C.cityMakePed(x, z, C.seedStream('crowd-pool-' + i), { gender: i % 2 ? 'f' : 'm', rigSeed: 4751 + i });
  a.group.visible = true;
  a.group.position.set(x, 0, z);
  a.culled = false;
  C.scene.add(a.group);
  a._poseHeld = false;
  return a;
});
// Enable NPOT page dimensions but leave uploads on CPU for inspection.
C.renderer = { capabilities: { isWebGL2: true } };
function frame() {
  C._matrixOwnStamp = (C._matrixOwnStamp || 0) + 1;
  tick(1 / 60);
}
for (let i = 0; i < 50; i++) frame();
const pools = new Set();
function check(label) {
  const d = C.pedInstanceAudit(),
    m = C.pedInstanceMatrixCheck();
  let people = 0,
    live = 0,
    draw = 0,
    paged = 0,
    bytes = 0;
  for (const a of actors) {
    let seen = 0;
    a.group.traverse((o) => {
      const r = o._pinst;
      if (!r || r.dead) return;
      const p = r.pool;
      pools.add(p);
      if (r.parked) {
        if (!reference) assert.equal(r.slot, -1);
        return;
      }
      assert.equal(a.culled, false);
      assert.ok(r.hidden && r.slot >= 0 && r.slot < p.mesh.count);
      seen++;
      live++;
      const c = o.material.color,
        ic = p.mesh.instanceColor.array;
      if (c) for (let j = 0; j < 3; j++) assert.equal(ic[3 * r.slot + j], Math.fround([c.r, c.g, c.b][j]));
      if (r.ps) {
        paged++;
        for (let j = 0; j < 4; j++) assert.equal(p.uv.array[4 * r.slot + j], Math.fround(r.ps.uv[j]));
      }
    });
    if (seen) people++;
  }
  for (const p of pools) {
    if (!p.mesh) continue;
    bytes +=
      p.mesh.instanceMatrix.array.byteLength + p.mesh.instanceColor.array.byteLength + (p.uv?.array.byteLength || 0);
    if (p.paged && device === 'phone' && !reference) {
      const c = p.page.cls;
      assert.equal(c.PW, c.sw * c.cols);
      assert.equal(c.PW, p.page.tex.image.width);
    }
    if (!p.mesh.visible) continue;
    draw += p.mesh.count;
    if (!reference) assert.equal(p.mesh.count, p.unparked);
    const slots = p.recs.filter((r) => !r.parked).map((r) => r.slot);
    assert.equal(new Set(slots).size, slots.length);
  }
  print(
    JSON.stringify({
      device,
      frontier,
      label,
      people,
      live,
      draw,
      paged,
      bytes,
      pageMB: d.pageMB,
      slots: d.pageSlots,
      capacity: d.capacity,
      pools: d.poolsTotal,
      split: d.splitRigs,
      matrixBad: m.mismatched,
      errors: errors.length,
    }),
  );
  assert.equal(people, actors.filter((a) => !a.culled).length);
  assert.equal(m.mismatched, 0);
  assert.equal(d.splitRigs, 0);
  assert.equal(d.blackPools, 0);
  if (!reference) assert.equal(draw, live);
  assert.equal(errors.length, 0);
}
check('full');
for (const [label, n] of [
  ['leave', 16],
  ['return', 42],
  ['empty', 0],
  ['all', 64],
]) {
  actors.forEach((a, i) => {
    a.culled = (i * 13 + 7) % 64 >= n;
    a._poseHeld = i % 3 === 0;
    if (!a._poseHeld) a.group.rotation.y += 0.025;
  });
  frame();
  check(label);
  frame();
  check(label + '-next');
}
// Force the same bodies through promoted/deferred arm, hair, torso and leg
// geometry. Repeatedly change which rigs are drawn, including frozen poses.
for (const lod of [2, 1]) {
  actors.forEach((a) => a.char.setHandLod(lod));
  for (let i = 0; i < 20; i++) frame();
  check('lod-' + lod);
  for (let t = 0; t < 12; t++) {
    actors.forEach((a, i) => {
      a.culled = (i * 13 + t * 5) % 64 >= 40;
      a.dead = i % 9 === 0;
      a.deadT = 6;
      if (!a.dead) a.group.position.x += 0.002;
    });
    frame();
    check('rotating-' + lod + '-' + t);
  }
  actors.forEach((a) => {
    a.culled = a.dead = false;
  });
  frame();
  check('restored-' + lod);
}
const paged = [...pools].filter((p) => p.paged && p.mesh);
assert.ok(paged.length);
let freed = 0,
  shared = 0;
for (const p of paged)
  p.geo.addEventListener('dispose', () => {
    freed++;
    if (p.geo.index || Object.keys(p.geo.attributes).join() !== 'pinUv') shared++;
  });
C.CONFIG.PED_INSTANCED = false;
frame();
print(JSON.stringify({ label: 'teardown', paged: paged.length, freed }));
assert.equal(C.pedInstanceAudit().poolsTotal, 0);
if (!reference) {
  assert.equal(freed, paged.length);
  assert.equal(shared, 0);
}

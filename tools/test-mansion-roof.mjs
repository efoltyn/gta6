// Check both actual counter-sniper stands against the rendered Executive Mansion
// in isolation. A coplanar mat and lead walk flicker as the replay camera moves.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';

const frontier = process.argv.includes('--frontier');
const {CBZ, THREE, print} = loadGame({device: 'phone', frontier});
const root = new THREE.Group(), cx = 770, cz = -900;
CBZ.city.arena = {root, roads: [], lots: [], groundHeightAt() { return 0; }};
const def = CBZ.govComplexDefs.find(d => d.id === 'execmansion');
const rect = {minX: cx - def.hx, maxX: cx + def.hx, minZ: cz - def.hz, maxZ: cz + def.hz};
const site = {id: def.id, def, cx, cz, rect, roads: []};
const build = def.build({root, rect, cx, cz, site, city: CBZ.city.arena});
while (!build.next().done) {} // finish the site's incremental geometry build
root.updateMatrixWorld(true);

const {posts} = site.security.roof;
assert.equal(posts.length, 4);
const down = new THREE.Vector3(0, -1, 0);
const ray = new THREE.Raycaster(undefined, down, 0, 1);
let samples = 0;
for (const p of posts) {
  const tag = p.team + ' ' + p.role;
  const platform = CBZ.platforms.filter(s => p.x >= s.minX && p.x <= s.maxX &&
    p.z >= s.minZ && p.z <= s.maxZ && s.top <= p.y + 0.1);
  for (const [dx, dz] of [[0, 0], [-0.2, 0], [0.2, 0], [0, -0.2], [0, 0.2]]) {
    ray.ray.origin.set(p.x + dx, p.y + 0.5, p.z + dz);
    const hits = ray.intersectObject(root, true).filter(h => h.face.normal.y > 0.99);
    const mat = hits.find(h => h.object.name.startsWith('mansion-roof-stands-') &&
      h.object.material.color.getHex() === 0x24272b);
    const lead = hits.find(h => h.object.name === 'house');
    assert.ok(mat && lead, tag + ' must stand on the mat over the mansion roof');
    const gap = mat.point.y - lead.point.y;
    assert.ok(gap > 0.019 && gap < 0.021, tag + ' mat above roof by ' + gap + ' m');
    assert.ok(Math.abs(p.y - mat.point.y) < 1e-4, tag + ' spawn height matches the mat');
    assert.ok(Math.abs(Math.max(...platform.map(s => s.top)) - mat.point.y) < 1e-4,
      tag + ' physical floor matches the mat');
    samples++;
  }
}
print((frontier ? 'Frontier' : 'Gang City') + ' mansion roof: ' + samples +
  ' raycasts, 4 posts, 20 mm mat separation, spawn and walk heights aligned');

// Compare body volume and wound placement across indexed and expanded meshes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './lib/city-node.mjs';
const { CBZ: C, THREE: T, print } = loadGame({ device: 'phone', frontier: process.argv.includes('--frontier') });
const source = readFileSync(new URL('../src/systems/wounds.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('  const _ra = new THREE.Vector3()'), source.indexOf('  function localNearest('));
const cast = new Function('THREE', code + '\nreturn localRay;')(T);
const sphere = new T.SphereGeometry(0.137, 48, 22);
const suit = new T.CylinderGeometry(0.15, 0.12, 0.51, 23, 8);
function volume(g) {
  const body = new T.Group();
  body.add(new T.Mesh(g));
  return C.charArmTo.bodyVolume({ body });
}
for (const g of [sphere, suit]) {
  const a = volume(g), b = volume(g.toNonIndexed());
  assert.deepEqual(a.D, b.D);
  assert.deepEqual(a.kit.D, b.kit.D);
  const saved = a.D.slice();
  volume(new T.BoxGeometry(1, 1, 1));
  assert.deepEqual(a.D, saved);
}
// An interleaved attribute takes the exhaustive triangle path.
const slow = suit.clone();
function reset() {
  const a = suit.attributes.position;
  const data = new T.InterleavedBuffer(a.array.slice(), 3);
  slow.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0));
  slow.setIndex(suit.index.clone());
}
function hit(g, o, d) {
  const h = cast(g, o, d, 2);
  return h && [h.t, h.tri, ...h.p.toArray(), ...h.n.toArray()];
}
let tested = 0;
for (let phase = 0; phase < 3; phase++) {
  if (phase === 1) {
    const a = suit.attributes.position, p = a.array.slice();
    for (let i = 1; i < p.length; i += 3) p[i] += 0.095;
    a.array = p; // Replace without bumping version.
  }
  if (phase === 2) suit.index.array = suit.index.array.slice().reverse();
  reset();
  for (let i = 0; i < 640; i++) {
    const a = (i % 40) * Math.PI / 20, x = Math.sin(a), z = Math.cos(a);
    const o = new T.Vector3(x, ((i / 40 | 0) - 8) / 24, z);
    const d = new T.Vector3(-x, i % 3 ? 0 : 0.018, -z).normalize();
    assert.deepEqual(hit(suit, o, d), hit(slow, o, d));
    tested++;
  }
}
print({ tested });

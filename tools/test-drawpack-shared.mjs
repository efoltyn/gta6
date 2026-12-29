// A second mesh begins sharing a packed geometry during a frame. Both draws must
// see the original index, even after an intervening nested render (e.g. a mirror).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fakeGL, fakeCanvas} from './lib/fake-gl.mjs';

globalThis.self = globalThis;
const T = createRequire(import.meta.url)('../src/vendor/three.r187.js');
const source = readFileSync(new URL('../src/core/drawpack.js', import.meta.url), 'utf8');
for (const deviceClass of ['desktop', 'phone']) for (const mirror of [false, true]) {
  const gl = fakeGL({parallel:false});
  const renderer = new T.WebGLRenderer({canvas: fakeCanvas(gl), context: gl});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(70, 1, .1, 100);
  camera.position.z = 5;
  const CBZ = {renderer, camera, scene, deviceClass, CONFIG:{DRAW_PACK_STAND:false}, game:{mode:'city'}};
  new Function('window', source)({CBZ, THREE:T});
  const g = new T.PlaneGeometry(16, 2, 56, 30), original = g.index;
  const a = new T.Mesh(g, new T.MeshBasicMaterial()), b = new T.Mesh(g, a.material);
  a.position.x = -1; b.position.x = 1;
  scene.add(a);
  CBZ.drawPack.tune.meshMs = 100;
  const attrs = self.__cbzGLAttr.get(gl), calls = [];
  gl.drawElements = (mode, n, type, off) => {
    const size = attrs.get(g.index)?.size;
    calls.push([n, size]);
    assert(size >= n * 2 + off, deviceClass + ' drawing ' + n + ' uint16 indices from ' + size + ' bytes');
  };
  for (let i = 0; i < 4; i++) renderer.render(scene, camera);
  const picks = g._cbzPk?.i;
  assert(picks && picks.array.length === 1, 'precondition: GPU-resident packed index');
  assert.equal(g.index, original);
  let nested = 0;
  if (mirror) a.onBeforeRender = () => {
    if (!nested++) renderer.render(new T.Scene(), camera.clone());
  };
  scene.add(b);
  calls.length = 0;
  renderer.render(scene, camera);
  assert.equal(nested, mirror ? 1 : 0);
  assert.deepEqual(calls, [[10080, 20160], [10080, 20160]]);
  assert.equal(g.index, original);
  assert.equal(g.drawRange.count, Infinity);
  assert.equal(attrs.get(picks), undefined);
  for (let i = 0; i < 3; i++) renderer.render(scene, camera);
  assert.equal(calls.length, 8);
  console.log('PASS', deviceClass, calls.length, mirror ? 'shared draws with nested camera,' : 'shared draws,', calls[0][0], 'indices in', calls[0][1], 'bytes');
}

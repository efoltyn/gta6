// Run the actual street-prop baker against compressed and mixed meshes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './lib/city-node.mjs';
const { THREE: T } = loadGame({ frontier: true, device: 'phone' });
const source = readFileSync('src/city/props.js','utf8');
const bake = Function('THREE', 'return ' + source.match(/function wholeSource\(T\) \{[\s\S]*?\n  \}/)[0])(T);
const root = new T.Group();
assert.equal(bake(root), null);
root.position.set(13, 2, -400);
root.rotation.set(.12, .7, .2);
const pole = new T.CylinderGeometry(.07,.1,6,12);
const a = pole.attributes;
a.normal = new T.BufferAttribute(Int8Array.from(a.normal.array, x=>Math.round(127*x)),3,true);
a.color = new T.BufferAttribute(new Uint8Array(a.position.count*3).fill(127),3,true);
const foot = new T.BoxGeometry(.4,.2,.4).toNonIndexed();
for (const key of ['normal','uv']) foot.deleteAttribute(key);
const mats = [new T.MeshStandardMaterial(), new T.MeshStandardMaterial()];
root.add(new T.Mesh(pole, mats[0]), new T.Mesh(foot, mats[1]));
root.children[0].scale.set(.8,1,1.3);
const baked = bake(root), geo=baked.geometry;
assert.deepEqual(baked.material,mats);
let v=0;
for(const [id,m] of root.children.entries()){
  const g=m.geometry, a=g.attributes, n=(g.index||a.position).count;
  const nm=new T.Matrix3().getNormalMatrix(m.matrixWorld);
  assert.deepEqual(geo.groups[id],{start:v,count:n,materialIndex:id});
  for(let i=0;i<n;i++,v++){
    const j=g.index?g.index.getX(i):i;
    const read=k=>new T.Vector3().fromBufferAttribute(geo.attributes[k],v);
    assert.ok(read('position').distanceTo(m.localToWorld(new T.Vector3().fromBufferAttribute(a.position,j)))<.00003);
    const normal=a.normal?new T.Vector3().fromBufferAttribute(a.normal,j).applyNormalMatrix(nm):new T.Vector3(0,1,0);
    assert.ok(read('normal').distanceTo(normal)<.00001);
    assert.ok(read('color').distanceTo(new T.Vector3().setScalar(id?1:127/255))<.00001);
    for(const k of ['getX','getY']) assert.equal(geo.attributes.uv[k](v),a.uv?a.uv[k](j):0);
  }
}
assert.equal(geo.attributes.position.count,v);
assert.ok(pole.index && pole.attributes.normal.array instanceof Int8Array);
process.stdout.write(['PASS pole geometry',v,'vertices'].join(' ') + '\n');

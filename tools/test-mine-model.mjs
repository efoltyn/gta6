// Verify the hand model, floor pose, icon and the shop/bag model together.
import { loadGame } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../assets/icons/items/',import.meta.url);
const {icons}=JSON.parse(readFileSync(new URL('index.json',root)));
const icon=icons['mine|proximity mine'];
assert.equal(readFileSync(new URL(icon,root)).toString('ascii',8,12),'WEBP');
for (const frontier of [false,true]) {
  const {CBZ:C, THREE:T}=loadGame({frontier,device:frontier?'phone':'desktop'});
  const a=C.buildProximityMine(T), b=C.cityMineMesh(), item=C.itemAsset('Proximity Mine');
  assert.equal(C.itemKind('Proximity Mine',{throwable:true}),'mine');
  assert.equal(item.userData.itemAsset,'mine');
  assert.equal(item.children[0].children[0].geometry,a.children[0].geometry);
  assert.equal(b.children.length,3);
  const u=a.userData;
  assert.equal(u.thick,.05);
  assert.equal(u.radius,.095);
  for (const axis of [new T.Vector3(0,1,0),new T.Vector3(0,-1,0),new T.Vector3(1,0,0)]) {
    a.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis);
    a.position.copy(axis).multiplyScalar(u.thick/2);
    const box=new T.Box3().setFromObject(a);
    assert(Math.abs(Math.min(box.min.dot(axis),box.max.dot(axis)))<1e-6);
  }
  for(const obj of [item,C.itemAssetBaked(null,'Proximity Mine')]) {
    const box=new T.Box3().setFromObject(obj);
    assert(Math.abs(box.min.y)<1e-6&&Math.abs(box.max.y-.05)<1e-6);
  }
  const cold=u.ring.material;
  assert(C.setMineArmed(a,true));
  assert.notEqual(cold,u.ring.material);
  assert.equal(cold,b.userData.ring.material);
  assert(u.ring.material.color.r>u.ring.material.color.b);
  u.led.visible=false;
  assert(u.ring.visible&&b.userData.led.visible);
  C.setMineArmed(a,false);
  assert.equal(cold,u.ring.material);
  process.stdout.write([frontier?'Frontier':'Gang City','PASS',icon,a.children.reduce((n,m)=>n+m.geometry.index.count/3,0),'triangles'].join(' ')+'\n');
}

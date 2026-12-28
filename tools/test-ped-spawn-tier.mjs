// Real character and wardrobe construction with no world, RAF or browser.
// Run --reference and the default in separate processes for cold timings.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const flag = name => process.argv.includes("--"+name);
const reference=flag("reference"), device=flag("phone")?"phone":"desktop", frontier=flag("frontier");
const {CBZ:C,errors,print}=loadGame({device,frontier});
C.game.mode="city";
C.player.pos.set(0,0,0);
const count=flag("full")?56:18;
function make(i) {
  const r=C.seedStream("spawn-tier:"+i);
  const opts=[
    {},{archetype:"tourist"},{job:"construction worker"},{job:"cab driver"},
    {archetype:"vagrant"},{archetype:"merchant"},{archetype:"dealer"},
    {job:"security guard"},{job:"pilot"},{job:"soldier"},{age:8},{age:68},
    {archetype:"tycoon"},{job:"street vendor"},{job:"cashier"},
    {archetype:"professional"},{job:"mechanic"},{job:"nurse"}
  ][i%18];
  return C.cityMakePed(65+i,5,r,{...opts,gender:i%2?"f":"m",rigSeed:3067+i});
}
function build(old) {
  C.cardUp=old?0:1;
  return Array.from({length:count},(_,i)=>make(i));
}
const start=performance.now(), a=build(reference);
const first=Math.round(performance.now()-start);
const b=build(!reference);
const near=reference?a:b, far=reference?b:a;
function signature(p) {
  const result=[];
  p.group.traverseVisible(o=>{
    if(!o.isMesh) return;
    const g=o.geometry;
    result.push([o.name,g.attributes.position.count,g.index?.count,Object.keys(g.attributes).sort()]);
  });
  return result;
}
for (let i=0;i<count;i++) {
  const n=near[i],f=far[i];
  for (const k of ["name","job","gender","skin","weapon","baseSpeed","cash","_castFit","_fitSeed","_made"]) assert.deepEqual(n[k],f[k],k+" "+i);
  assert.equal(f.char.parts.ll.userData.main.userData.limb.lod,2);
  const detail=signature(n);
  n.char.setHandLod(2);
  assert.deepEqual(signature(f),signature(n),"far "+i);
  f.char.setHandLod(1);
  assert.deepEqual(signature(f),detail,"near "+i);
}
C.cardUp=1;
const close=C.cityMakePed(3,4,C.seedStream("close"),{rigSeed:2222});
assert.equal(close.char.parts.ll.userData.main.userData.limb.lod,1);
assert.deepEqual(errors,[]);
print({device,frontier,count,reference,first});

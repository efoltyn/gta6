// Hold the runner just outside contact distance to isolate anticipation.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
function run(speed, floor=0) {
  const pos = new THREE.Vector3(0,0,-40), player = {pos,velX:0,velZ:0};
  const C = {game:{mode:"city",state:"playing"},city:{},cityPeds:[],cityCops:[],player,
    camera:{position:pos}, scene:new THREE.Scene(),deviceClass:"desktop",CONFIG:{CROWD_CAP:200},
    floorAt:()=>0,onUpdate(){},onAlways(){},onReset(){},cityPostNpc(x,z,o) {
      const group = new THREE.Group(); group.position.set(x,0,z); group.rotation.y=o.face;
      const p={group,pos:group.position,kind:"civilian",state:"idle",char:{},hp:100};
      C.cityPeds.push(p); return p;
    }};
  const ctx=vm.createContext({window:{CBZ:C,THREE},CBZ:C,THREE,console,Math,performance});
  for (const file of ["entities/crowdstore","city/mob"])
    vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
  const M=C.mob,S=C.crowds.S,id=M.form({at:{x:0,z:0},face:0,size:16,seed:33,kind:"protest",hold:true,quiet:true,anger:.05});
  const step = n=>{for(let k=0;k<n;k++){C.crowds._step(1/15);M._step(1/15);}};
  step(30);
  const rows=Array.from(M.group(id).rows);
  const i=rows.filter(i=>!M._agents().arole[i] && M.rigOf(i)).sort((a,b)=>S.z[a]-S.z[b])[0];
  assert.ok(i!=null);
  const x=S.x[i], z=S.z[i];
  pos.set(x-.23,floor,z-1.45);player.velZ=speed;
  step(6);
  const move=M.rigOf(i)?.moveOrder;
  pos.z+=10;player.velZ=0;step(50);
  return {move,ended:!M.rigOf(i)?.moveOrder?.strafe};
}
// (everybody near him is a whole body, and what he does is the order he is given)
const order=r=>{const m={...r.move};delete m.t;return m;};
const still=run(0), behind=run(6), away=run(-6), above=run(6,4);
console.log({still:order(still),behind:order(behind)});
assert.deepEqual(order(above),order(still));
assert.deepEqual(order(away),order(still));
assert.ok(behind.move.strafe && behind.move.speed>0 && Math.abs(behind.move.x-still.move.x)>.14 && Math.abs(behind.move.face)>2.4 && behind.ended);

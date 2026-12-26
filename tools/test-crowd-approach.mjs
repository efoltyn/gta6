// Hold the runner just outside contact distance to isolate anticipation.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
function run(speed, rigged=false, floor=0) {
  const pos = new THREE.Vector3(0,0,-40), player = {pos,velX:0,velZ:0};
  const C = {game:{mode:"city",state:"playing"},city:{},cityPeds:[],cityCops:[],player,
    camera:{position:pos}, scene:new THREE.Scene(),deviceClass:"desktop",CONFIG:{MOB_RIGS:rigged?20:0,CROWD_CAP:200},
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
  const i=rows.filter(i=>!M._agents().arole[i] && (!rigged||M.rigOf(i))).sort((a,b)=>S.z[a]-S.z[b])[0];
  assert.ok(i!=null);
  const x=S.x[i], z=S.z[i], yaw=S.yaw[i];
  pos.set(x-.23,floor,z-1.45);player.velZ=speed;
  step(6);
  const move=M.rigOf(i)?.moveOrder, dx=S.x[i]-x, turn=Math.abs(Math.atan2(Math.sin(S.yaw[i]-yaw),Math.cos(S.yaw[i]-yaw)));
  pos.z+=10;player.velZ=0;step(50);
  return {dx,turn,move,back:S.x[i]-x,ended:!M.rigOf(i)?.moveOrder?.strafe};
}
const still=run(0), behind=run(6), away=run(-6), above=run(6,false,4), rig=run(6,true);
console.log({still,behind,away,above,rig});
assert.deepEqual(above,still);
assert.deepEqual(away,still);
assert.ok(behind.dx>still.dx+.14 && behind.turn>1.2);
assert.ok(Math.abs(behind.back)<Math.abs(behind.dx));
assert.ok(rig.move.strafe && rig.move.speed>0 && Math.abs(rig.move.face)>2.4 && rig.ended);

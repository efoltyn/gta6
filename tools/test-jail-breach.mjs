// CPU geometry tests with the real city builder and ordnance chain.
import {loadGame,bootCity} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
if(!process.argv[2]){
  for(const name of ["Frontier","GangCity"]) {
    const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{stdio:"inherit"});
    assert.equal(r.status,0);
  }
  process.exit();
}
const name=process.argv[2],frontier=name==="Frontier";
const G=loadGame({device:"phone",frontier}),C=G.CBZ,T=G.THREE;
const A=bootCity(G,{passes:false}), F=C.frontier;
C.game.state="playing";
const stand=(x,z)=>C.player.pos.set(x,.12,z);
const tick=(n,t=.2)=>C.updaters.filter(u=>u.order===n).forEach(u=>u.fn(t));
function blocked(x,z){
  const q=new T.Vector3(x,.12,z);
  C.collide(q,.38,.45,1.78);
  return Math.hypot(q.x-x,q.z-z)>.001;
}
function walk(a,b){
  for(let i=0;i<=96;i++){
    const x=a.x+(b.x-a.x)*i/96,z=a.z+(b.z-a.z)*i/96;
    assert.ok(!blocked(x,z),"blocked "+x+" "+z);
  }
}
if(frontier){
  const J=F.prisons.find(j=>j.A===A);
  assert.ok(J);
  stand(J.x,J.z+153);
  tick(41.93);
  const x=J.x+70,z=J.z-122;
  stand(x,z-5);
  C.camera.position.copy(C.player.pos);
  if(C.slice?.stream&&C.streamTick)for(let i=0;i<900&&!C.streamTick(true,40);i++);
  assert.ok(blocked(x,z-.5));
  C.cityExplosion(x,z,{noDamage:true});
  assert.ok(!J.hole);
  C.detonate(x,1,z,"shell",{byPlayer:true});
  assert.equal(J.hole.x,x);
  assert.ok(!blocked(x,z)&&blocked(x-20,z));
  walk({x,z:z-4},{x,z:z+4});
  C.contactBreach(J.x+102,1,z,{lb:5,contact:true,byPlayer:true,kind:"c4"});
  assert.ok(!blocked(J.x+102,z));
  assert.ok(J.S.filter(s=>s.gate).every(s=>!s.up));
  G.print("Red Bluff outer wall, C4 gate and shell hole passed",J.down,"panels");
  const H=C.jailHost;
  const enter=H.enter({as:"intruder",at:{x:70,z:-110}});
  for(let i=0;i<5000;i++)if(enter.next().done)break;
  assert.ok(H.on&&H.vehicleGateOpen);
  walk({x:70,z:-120},{x:70,z:-112});
  assert.ok(blocked(50,-116));
  walk({x:102,z:-120},{x:102,z:-96});
  G.print("Red Bluff live prison wall and double gate passed");
}else{
  const D=C.jailDesk(),panel=A.root.getObjectByName("Holding wing rear panel");
  assert.ok(D&&panel);
  const {x,z}=D.wall;
  stand(D.x,D.z);
  C.camera.position.copy(C.player.pos);
  if(C.slice?.stream&&C.streamTick)for(let i=0;i<900&&!C.streamTick(true,40);i++);
  assert.ok(!blocked(D.x,D.z)&&blocked(D.x,D.z-2)&&blocked(x,z));
  walk({x:x+4,z:D.z+14},{x:x+4,z:D.z});
  walk({x:x+4,z:D.z},D);
  stand(D.x,D.z);
  C.cityExplosion(x,z,{noDamage:true});
  assert.ok(!D.breached&&panel.visible);
  const check=()=>{
    assert.ok(D.breached&&!panel.visible&&!blocked(x,z));
    assert.ok(blocked(x+2.8,z));
    for(const cell of D.cells)walk(cell,D.out);
  };
  C.detonate(x,1,z,"shell",{byPlayer:true});
  check();
  tick(41.91,121);check();
  stand(x+200,z);tick(41.91,119);check();
  tick(41.91,2);assert.ok(blocked(x,z)&&panel.visible&&!D.breached);
  C.contactBreach(x,1,z,{lb:5,contact:true,byPlayer:true,kind:"c4"});
  check();
  G.print("Precinct 13 visiting counter, five escape paths, tank, repair and C4 passed");
}

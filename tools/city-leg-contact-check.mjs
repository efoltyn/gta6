// Exercise the real character, arrest timeline, and collision grid at 60 Hz.
import assert from "node:assert/strict";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";

const dt = 1/60;
const v = loadVerbsVM({mode:"city"});
const {CBZ:C, THREE} = v;
const ch = C.playerChar, player = C.player, arrest = C.arrest;
const q = new THREE.Vector3();
let seed = 777;
Math.random = () => ((seed = (seed*1103515245+12345) & 0x7fffffff) / 0x7fffffff);

// Measure the rendered sole and toe, including the child outsole mesh.
function shoes(rig) {
  rig.group.updateMatrixWorld(true);
  let y = Infinity, z = -Infinity;
  for (const shoe of rig.skinSlots.shoes) shoe.traverseVisible(m => {
    if (!m.isMesh) return;
    const a = m.geometry.attributes.position;
    for (let i=0; i<a.count; i++) {
      q.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
      y = Math.min(y,q.y);
      z = Math.max(z,q.z);
    }
  });
  assert.ok(Number.isFinite(y+z));
  return {y,z};
}

const wall = (minZ,maxZ) => v.world({colliders:[{minX:-20,maxX:20,minZ,maxZ,y0:0,y1:3}]});
wall(.34,.38);
let toe = -Infinity, knee = -Infinity;
for (const yaw of [0,.6,1.1,Math.PI,-.8]) {
  for (const speed of [2,5,8]) {
    C.gait.reset(ch);
    ch.group.rotation.y = yaw;
    for (let i=0; i<125; i++) {
      ch.group.position.z = player.pos.z = Math.min(0,(i-72)*speed*dt);
      C.now += dt*1000;
      C.animChar(ch,speed,dt);
      if (i<64) continue;
      const shoe = shoes(ch);
      toe = Math.max(toe,shoe.z);
      for (const key of ["ll","rl"]) knee = Math.max(knee,ch.low[key].matrixWorld.elements[14]+.08);
      assert.ok(shoe.y > -.03, "sinking at wall");
    }
    assert.ok(!ch._gv.tread && ch._gv.v < .05, "running in place at a wall");
  }
}
console.log("Furthest toe and knee against wall at 0.34 m",toe,knee);
assert.ok(toe <= .34 && knee <= .34);

v.world({});
ch.group.rotation.set(0,0,0);
C.meleePoses.startFall(ch,{variant:"face",hold:true,seed:1});
for (let i=0; i<90; i++) C.animChar(ch,0,dt);
wall(-.65,-.61);
C.bodyFall.unwall(ch,ch.group,ch.group.position);
shoes(ch);
assert.ok(ch.feet.ll.matrixWorld.elements[14] > -.61, "foot on far side of thin wall");
const rest = ch.group.position.z;
C.bodyFall.unwall(ch,ch.group,ch.group.position);
assert.ok(Math.abs(rest-ch.group.position.z)<.001, "body keeps sliding");

v.clearActors();
v.world({});
ch.fall.on = false;
ch.fall.phase = "";
C.gait.reset(ch);
C.CITY = {staminaMax:100};
delete C.vitals; // Delayed fall path
player.pos.set(0,0,3);
ch.group.position.copy(player.pos);
player.stamina = 100;
player._wind = 1;
v.actors.push({char:ch,pos:player.pos,dead:false,name:"player"});
const cop = v.actor({x:0,z:0,name:"cop"});
cop.kind = "cop";
C.cityCops = [cop];
function frames(n) {
  for (let i=0; i<n; i++) {
    C.game.elapsed = (C.game.elapsed || 0)+dt;
    v.frame(dt);
  }
}
frames(4);
arrest.tase(cop,{chance:1});
frames(20);
const h = arrest.take(cop,{subdued:true,goal:()=>({x:0,z:12})});
assert.ok(h && !h.cuffS.ground);
const phases = new Set();
let lowest = Infinity, officer = Infinity;
for (let i=0; i<500; i++) {
  frames(1);
  if (h.cuffS?.ground && h.phase==="cuffing") phases.add(ch.fall.phase);
  if (h.phase==="escort") phases.add("escort");
  lowest = Math.min(lowest,shoes(ch).y);
  officer = Math.min(officer,shoes(cop.char).y);
}
console.log("Lowest shoe heights during arrest (m)",lowest,officer);
assert.deepEqual(v.errors,[]);
for (const phase of ["down","getup","escort"]) assert.ok(phases.has(phase),phase);
assert.ok(lowest > -.02 && officer > -.02);
// Fall one phase later, after the officer has lined up for a standing cuff.
h.cancel();
arrest.unsubdue();
C.verbs.setCuffs(C.verbs.playerActor(),false);
player.pos.set(0,0,3);
ch.group.position.copy(player.pos);
cop.pos.set(0,0,0);
cop.char.group.position.copy(cop.pos);
const late = arrest.take(cop,{subdued:true,force:true}).cuffS;
for (let i=0; i<150 && late.phase==="approach"; i++) frames(1);
assert.equal(late.phase,"align");
C.meleePoses.startFall(ch,{variant:"face",hold:true,seed:1});
for (let i=0; i<150; i++) {
  frames(1);
  assert.ok(late.ground && shoes(ch).y > -.02);
}
assert.ok(!late.done && ["contact","drive"].includes(late.phase));
assert.deepEqual(v.errors,[]);
console.log("City leg contact passed");

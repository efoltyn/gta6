// Actual aircraft and vehicle rigs, C4 contacts and damage, headless runway.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const G=loadGame({device:process.argv.includes('--phone')?'phone':'desktop',frontier:process.argv.includes('--frontier')});
const {CBZ:C,THREE:T}=G;
const root=new T.Group();
C.scene.add(root);
C.city.arena={root,roads:[],lots:[],groundHeightAt:()=>0};
Object.assign(C,{vehicleRoot:()=>root, floorAt:()=>0,cityCrime:null, cityAlarm:null,cityShatter:null,cityPostEvent:null});
C.game.mode='city'; C.game.state='playing'; C.game.elapsed=2;
C.player ||= {pos:new T.Vector3()};
C.player.pos=new T.Vector3(); C.studio ||= {}; C.studio.root='src/'; C.loopHold=true;
const ids=['harrier','ah64_apache','m1_abrams'];
const ready=C.milModels.load(ids);
for(let i=0;i<100&&!ids.every(id=>C.milModels.has(id));i++) await G.play(1);
await ready;
const H=C.heldItem, tick=C.always.find(a=>a.order===53.7).fn;
const bag=C.econ.itemStore(); C.econ.itemStore=()=>bag;
bag.count=()=>5; bag.take=()=>true;
const blasts=[];
C.contactBreach=(x,y,z,opts)=>blasts.push({x,y,z,opts});
for(const id of ids) {
  const m=C.citySpawnMilitaryUnit(id,0,0,0,{y:0});
  assert.ok(m,id);
  m.group.updateWorldMatrix(true,true);
  let h;
  const d=new T.Vector3(-1,0,0);
  for(let i=0; i<8 && !h; i++) {
    const o=new T.Vector3(20,1+i*.25,0);
    const q=H.surface(o,d,20);
    if(q?.ref===m && q.kind==='machine') h=q;
  }
  assert.ok(h,id+' no visible panel');
  const pl=C.heldItemModel.placement(h,20);
  assert.ok(C.cityC4PlantAt(pl),[C.cityC4Count(),C.modeHas("blast"),C.game.mode,pl?.stick].join(" "));
  const brick=m.group.children.find(o=>o.userData.c4Placed);
  assert.ok(brick,id+' failed to follow');
  const local=brick.position.clone();
  m.pos.set(5,2,1); m.group.rotation.set(.22,.5,-.17);
  const where=m.group.localToWorld(local);
  // The machine's old blocker may still overlap the scene. Normal splash
  // must still reach nearby hardware, once per machine.
  let neighbor;
  if(id==='harrier'){
    neighbor=C.citySpawnMilitaryUnit('ah64_apache',where.x,where.z,0,{y:where.y-.1});
    C.markCollidersDirty();
  }
  C.cityC4Detonate(); tick(.1);
  if(neighbor){assert.ok(neighbor.destroyed,'nearby hardware'); neighbor.group.removeFromParent();}
  const hit=blasts.at(-1);
  assert.ok(hit?.opts.contact && where.distanceTo(hit)<.001);
  if(id==='harrier')assert.ok(m.destroyed);
  process.stdout.write([id,h.point.x.toFixed(3),m.destroyed?'wrecked':'survived'].join(' ')+'\n');
  m.group.removeFromParent(); C.cityMilitaryVehicles.length=C.colliders.length=0; C.markCollidersDirty();
}
assert.equal(blasts.length,ids.length);

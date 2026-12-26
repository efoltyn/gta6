// Run with --frontier and/or --phone to exercise each game and its lazy cabin build.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--phone") ? "phone" : "desktop";
const game = loadGame({frontier, device}), {CBZ:C, THREE:T} = game, AF = C.airframes;
const arena = C.city.arena = {root:new T.Group(), minX:-5000, maxX:5000, minZ:-5000, maxZ:5000, roads:[], lots:[], shopLots:[], groundHeightAt:()=>0};
C.scene.add(arena.root);
Object.assign(C.game, {mode:"city", state:"playing"});
const report = {game:frontier?"Frontier":"Gang City",device};
function close(a,b,eps=1e-4) { assert.ok(Math.abs(a-b) < eps, a+" vs "+b); }
function visible(o) { return o.visible && (!o.parent || visible(o.parent)); }
function hits(root, p, d, far=5) {
  const ray = new T.Raycaster(new T.Vector3(...p), new T.Vector3(...d).normalize(), .001, far);
  return ray.intersectObject(root, true).filter(h=>visible(h.object));
}
function sight(root, pos) {
  let passed=0;
  assert.ok(hits(root,pos,[0,-.055,1],10).every(h=>h.object.material.transparent),root.name+" descent sightline");
  for (const slope of [-.1,0,.08,.18]) for (const dx of [-.5,-.25,0,.2,.4]) {
    const blocked = hits(root, pos, [dx,slope,1]).some(h=>!h.object.material.transparent);
    if (dx===0 && slope>=0) assert.ok(!blocked,root.name+" straight-ahead view");
    if (!blocked) passed++;
  }
  assert.ok(passed >= 16,root.name+" "+passed+"/20 clear");
  return passed;
}
function stats(root) {
  let triangles=0,draws=0;
  root.traverseVisible(o=>{
    if (!o.isMesh) return;
    const g=o.geometry;
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite),root.name+" finite "+o.name);
    triangles+=(g.index?.count || g.attributes.position.count)/3;
    draws++;
  });
  return {triangles,draws};
}

for (const [variant,seatCount] of Object.entries({civil:3,police:3,news:2,medical:1,vip:4})) {
  const g=AF.build("heli",{variant});
  arena.root.add(g);
  AF.lodTick(.23,new T.Vector3());
  g.updateMatrixWorld(true);
  const rig=AF.rig(g), spec=AF.cabin(g);
  assert.equal(spec.seats.length,seatCount);
  assert.equal(spec.pilots.length,2);
  assert.equal(g.userData.airframe,"heli-"+variant);
  assert.ok(rig.int.length);
  const eye=g.userData.cockpit?.eye || {x:-.42,y:.69,z:1.62};
  report[variant]={...stats(g),clear:sight(g,[eye.x,eye.y,eye.z])};
  close(new T.Box3().setFromObject(g,true).min.y,-g.userData.belly,.003);
  for (const id of ["L","R","PAX"]) {
    const side=id==="R"?-1:1,door=rig.doors[id],z=door.spec.z;
    const p=[side*.76,.644,z],d=[side,0,0];
    const closed=hits(g,p,d,.93);
    assert.equal(closed.length,1,variant+" "+id+" pane count");
    assert.ok(closed[0].object.material.transparent);
    AF.poseDoor(g,id,1);g.updateMatrixWorld(true);
    assert.equal(hits(g,p,d,.93).length,0,variant+" "+id+" clearing");
    const box=new T.Box3().setFromObject(door.node,true);
    if(id==="PAX") assert.ok(box.max.z<z);
    else assert.ok((side>0?box.min.x:-box.max.x)>.94);
    AF.poseDoor(g,id,0);g.updateMatrixWorld(true);
  }
  // No sky slots between cabin windows or behind the last row.
  for(const s of [-1,1]) {
    const z=variant==="vip"?.45:.18;
    assert.ok(hits(g,[s*.77,.586,z],[s,0,0],.72).some(h=>!h.object.material.transparent));
  }
  assert.ok(hits(g,[0,.845,.97],[0,0,-1],2.55).some(h=>!h.object.material.transparent));
  if(variant==="vip") {
    assert.equal(rig.gear.length,3);
    for(const leg of rig.gear) close(new T.Box3().setFromObject(leg,true).min.y,-1.085);
    AF.poseGear(g,0);assert.ok(rig.gear.every(x=>!x.visible));
    AF.poseGear(g,1);assert.ok(rig.gear.every(x=>x.visible));
  }
  AF.animate(g,{rotor:0,running:false},1/60);
  close(rig.rotors[0].rotation.y,0);
  for(let i=0;i<80;i++) AF.animate(g,{rotor:1,power:1},1/60);
  close(rig.rotors[1].rotation.y-rig.rotors[0].rotation.y,Math.PI/2);
  close(rig.trotors[1].rotation.x-rig.trotors[0].rotation.x,Math.PI/2);
  close(rig.trotors[0].rotation.x,5.6*rig.rotors[0].rotation.y);
  assert.ok(rig.disc.material.opacity>0 && rig.disc.material.opacity<=.071);
  AF.lodTick(.23,new T.Vector3(0,0,350));
  const distant=stats(g);
  report[variant].farDraws=distant.draws;
  assert.ok(distant.draws < 26 && distant.triangles < 19000);
  assert.ok(rig.doors.PAX.node.children.every(o=>!o.visible));
  AF.lodTick(.23,new T.Vector3());
  assert.ok(rig.doors.PAX.node.children.every(o=>o.visible));
  arena.root.remove(g);AF.dispose(g);
}

for(const f of ["unitkit","manifest","kit/vehicle","kit/hull","kit/loft","vehicles/ah64_apache","vehicles/uh60_black_hawk"]) {
  const path="src/units/"+f+".js";vm.runInThisContext(fs.readFileSync(path,"utf8"),{filename:path});
}
for(const kind of ["heli","attackHeli"]) {
  const g=C.milModels[kind]().group, r=g.userData.rig.state, eye=g.userData.cockpit.eye;
  g.updateMatrixWorld(true);
  report[kind]={...stats(g),clear:sight(g,[eye.x,eye.y,eye.z])};
  assert.equal(r.rpm,0);assert.ok(!r.disc.visible && !r.tdisc.visible);
  const a=r.rotA;
  for(let i=0;i<145;i++) g.userData.unitDrive({thr:.52,speed:0,agl:0},1/120);
  assert.ok(r.rpm>.55 && r.rpm<1 && r.disc.visible && r.tdisc.visible && r.rotA!==a);
  g.userData.unitDrive({thr:.68,speed:30,agl:80},1/30);
  assert.ok(!g.userData.unitVeh._animErr);
}
// Load both military units first. A showroom helicopter used to become an Apache.
for (const id of ["heli","vip"]) {
  const v=C.citySpawnMilitaryUnit(id,100,200,0,{civilAirframe:id,name:"Purchase",y:0});
  const u=v.group.userData;
  assert.equal(u.airframe,id==="vip"?"heli-vip":"heli-civil");
  assert.ok(u.unarmed);
  close(u.canopySill.z,AF.rig(v.group).doors.R.spec.z);
  close(v.group.position.y,u.belly);
}
// Ride the real taxi from dispatch through boarding to an elevated destination.
C.floorAt=x=>x>70?6:0;
C.fullMap={waypoint:()=>({x:150,z:110})};
C.game.cityOwnsHeli=true;
const P=C.player;
P.pos.set(0,0,0);
C.playerChar=C.makeCharacter({});
assert.ok(C.cityCallChopper());
let taxi;
C.cityPlayerAirEnumTargets(c=>{taxi=c;});
const taxiStep=C.updaters.find(t=>t.order===42.5 && String(t.fn).includes("updateChopper")).fn;
function until(test) {
  for(let n=0;n<1200;n++){taxiStep(1/30);if(test()) return;}
  assert.fail("Stalled taxi at "+taxi.phase);
}
until(()=>taxi.phase==="landed" && taxi.door===1);
const af=taxi.group.userData.airframe;
close(taxi.pos.y+af.position.y,af.userData.belly);
assert.equal(AF.rig(af).doors.PAX.t,1);
P.pos.copy(taxi.pos);P.pos.y=0;
until(()=>taxi.phase==="ride" && taxi.door===0 && taxi.pos.y>24);
assert.ok(C.playerChar.sitting && C.playerChar.seatRef.cushion===AF.cabin(af).cushion);
const seat=AF.cabin(af).seats[1];
const anchor=new T.Vector3(seat.x,af.position.y+af.userData.cabin.floorTop,seat.z).applyQuaternion(taxi.group.quaternion).add(taxi.pos);
close(P.pos.distanceTo(anchor),0);
assert.ok(af.userData.pilot?.visible);
until(()=>taxi.phase==="leaving");
assert.ok(!C.game.cityChopperRide && P.grounded && taxi.door===1);
close(taxi.pos.y,7);close(P.pos.y,6);
assert.ok(!C.playerChar.sitting && !C.playerChar.seatRef);
assert.ok(Math.hypot(P.pos.x-taxi.pos.x,P.pos.z-taxi.pos.z)>1.6);
until(()=>taxi.door===0 && taxi.pos.y>10);
report.taxi="landed, boarded, flew, disembarked, departed";
C.cityClearPlayerAir();
assert.ok(!af.parent);
// The optional campaign shares the airframe and retains its scripted
// touchdown times. Exercise both transitions through the real director.
C.game.cityOrigin="contract";
C.CONFIG.CITY_HITMAN_CAMPAIGN=true;
C.cityHelipad=()=>({x:12,y:46,z:17});
const director=C.updaters.find(t=>t.order===36.85 && t.fn.name==="update").fn;
const playScene=(phase,ticks)=>{
  C.cityCampaignRestore({version:1,phase});
  for(let i=0;i<ticks;i++) director(1/60);
  return arena.root.children.find(o=>o.userData.transient && o.userData.airframe);
};
const story=playScene("prologue_drop",215);
const transport=story.userData.airframe;
assert.equal(transport.userData.airframe,"heli-civil");
close(story.position.y,46);
close(transport.position.y,transport.userData.belly);
assert.ok(story.userData.mainRotor.rotation.y>10);
close(story.userData.tailRotor.rotation.x,story.userData.mainRotor.rotation.y*5.6);
assert.equal(AF.rig(transport).doors.PAX.t,1);
const insertion=playScene("spy_airport_insertion",250);
assert.ok(!story.parent && !transport.parent);
assert.ok(insertion && AF.rig(insertion.userData.airframe).doors.PAX.t>.9);
report.campaign="skids on pad, crossed rotors, boarding door, insertion";
game.print(JSON.stringify(report));

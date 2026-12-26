// node tools/test-ammo-salvage.mjs [--frontier] [--phone]
// Real city death, pickup, inventory and FPS code. Drive the hand callback
// and transport explicitly so simultaneous claims and replays are repeatable.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({device,frontier}), C=G.CBZ, T=G.THREE;
assert.equal(!!C.FRONTIER,frontier);
assert.ok(C.citySalvage);
if (!C.net._evHandlers.salvage) C.always.find(s=>s.order===46.1 && s.fn.name==="bind").fn();
assert.equal(C.net._evHandlers.salvage.length,1);
C.game.mode="city"; C.game.state="playing";
const root = new T.Group();
C.city.arena={root,roads:[],lots:[],shopLots:[],minX:-200,maxX:200,minZ:-200,maxZ:200,groundHeightAt:()=>0};
C.scene.add(root);
C.player.pos.set(0,0,0);
C.weaponInventory.length=0;
C.currentWeaponId=null;
C.fpsResetWeapons();
const S=C.citySalvage, p=C.player.pos, notices=[];
let hands=0;
C.city.note=t=>notices.push(t);
const realTake=C.verbs.pickup;
const instant=C.verbs.pickup=(actor,object,opts)=>{
  hands++;
  realTake(actor,object,{...opts,instant:true});
  opts.onTaken(); // replay a stale hand callback on purpose
};
const actor=(weapon,ammo,kind="cop")=>({pos:p.clone(),dead:true,kind,armed:true,weapon,ammo});
const drop=(w,n,kind)=>{
  const body=actor(w,n,kind), size=C.cityDrops.length;
  assert.equal(C.cityDeathDrop(body,{force:true}),true);
  assert.equal(C.cityDeathDrop(body,{force:true}),false);
  assert.equal(C.cityDrops.length,size+1);
  const d=C.cityDrops.at(-1);
  assert.equal(d.body,body); assert.equal(body._gunDrop,d);
  assert.ok(d.mesh?.parent);
  return d;
};
const slot=id=>C.FPS_WEAPONS.findIndex(w=>w.id===id);
const load=id=>[C.fps.rounds[slot(id)],C.fps.reserves[slot(id)]];
for (const kind of ["ped","cop"]) {
  const a=actor("Pistol",9,kind);
  Object.assign(a,{dead:false,hp:20,target:p.clone(),group:new T.Group(),char:null});
  if(kind==="cop") C.cityHurtCop(a,200,{cause:"gun"});
  else C.cityKillPed(a,{},"gun");
  assert.equal(a.dead,true);
  assert.equal(C.cityDrops.length,1);
  assert.equal(a._gunDrop.ammo,9);
  assert.equal(C.cityDeathDrop(a),false);
  C.cityRemoveDrop(a._gunDrop);
}
const pistol=drop("Pistol",7);
assert.equal(S.tryPickup(pistol),true);
assert.deepEqual(load("sidearm"),[7,0]);
assert.equal(C.currentWeaponId,"sidearm");
assert.equal(pistol.mesh.parent,null);
assert.equal(pistol.body._gunDrop,null);
assert.equal(C.cityDrops.length,0);
assert.equal(S.tryPickup(pistol),false);

C.fps.reloading=0.72;
const empty=drop("Shotgun",0,"security");
p.y=3.4; assert.equal(S.tryPickup(empty),false); p.y=0;
C.player.driving=true; assert.equal(S.tryPickup(empty),false); C.player.driving=false;
assert.equal(C.cityPedTakeDrop({dead:false},0),false);
assert.equal(S.tryPickup(empty),true);
assert.deepEqual(load("shotgun"),[0,0]);
assert.equal(C.fps.reloading,0.72); C.fps.reloading=0;
S.tryPickup(drop("Shotgun",4));
assert.deepEqual(load("shotgun"),[0,4]);
assert.deepEqual(load("sidearm"),[7,0]);
assert.equal(C.currentWeaponId,"sidearm");
S.tryPickup(drop("SMG",11));
assert.deepEqual(load("smg"),[11,0]);
S.tryPickup(drop("SMG",9));
assert.deepEqual(load("smg"),[11,0]);
assert.deepEqual(load("sidearm"),[7,9]);
assert.ok(notices.some(t=>t.includes("+9 rounds")));
assert.equal(S.rounds("Knife",40),0);
assert.equal(S.rounds("Carbine",999),C.weaponById("carbine").mag);
assert.equal(S.rounds("Pistol",undefined),C.weaponById("sidearm").mag);
assert.equal(S.rounds("Bazooka",30),2);
const first=drop("Carbine",4);
const rival={pos:p.clone(),dead:false,armed:false};
assert.equal(C.cityPedTakeDrop(rival,0),true);
assert.equal(rival.ammo,4);assert.equal(S.tryPickup(first),false);
rival.dead=true;
C.cityDeathDrop(rival,{force:true});
rival.deadLoot={looted:false,cash:0,items:[]};
assert.ok(C.cityLootCorpse(rival));
assert.equal(C.cityLootCorpse(rival),null);
assert.deepEqual(load("carbine"),[4,0]);
assert.equal(C.cityDrops.length,0);

const ko=actor("Pistol",3);ko.dead=false;ko.ko=10;ko.deadLoot={looted:false,cash:0,items:[]};
C.cityLootCorpse(ko);
assert.equal(ko.armed,false);
assert.deepEqual(load("sidearm"),[7,12]);
ko.dead=true; C.cityDeathDrop(ko,{force:true});
assert.equal(C.cityDrops.length,0);
const soldier={armyUnit:true,armed:true,wid:"carbine",mag:6,pos:p.clone()};
assert.equal(S.infantry({...soldier,vehicle:true}),false);
const realm={CBZ:{npcwar:{onBoot(){}},citySalvage:S}};
vm.runInNewContext(fs.readFileSync("src/battle/damage.js","utf8"),realm);
soldier._weaponProp=new T.Group();
root.add(soldier._weaponProp);
realm.dropRifle(soldier,null);
assert.equal(soldier._weaponProp,null);
realm.dropRifle(soldier,null);
assert.equal(C.cityDrops.length,1);
S.tryPickup(C.cityDrops[0]); assert.deepEqual(load("carbine"),[4,6]);

let grab;
C.verbs.pickup=(a,o,opts)=>{grab=opts.onTaken;};
const claim=drop("SMG",5);
assert.equal(S.tryPickup(claim),true);
assert.equal(S.tryPickup(claim),false);
assert.equal(C.cityPedTakeDrop(rival,0),false);
assert.deepEqual(load("sidearm"),[7,12]);
grab();grab();
assert.deepEqual(load("sidearm"),[7,17]);
C.verbs.pickup=instant;

// Exercise the production walk-over loop, not only the pickup entry point.
const tick=C.updaters.find(u=>u.order===34 && u.fn.toString().includes("citySalvage"));
assert.ok(tick);
const pending=actor("Rifle",5,"security"); pending.inCar=true;
assert.equal(C.cityDeathDrop(pending),false);
assert.equal(C.cityDrops.length,0);
pending.inCar=false;
assert.equal(C.cityDeathDrop(pending),true);
const wall=C.wallBetween;
C.wallBetween=()=>true;
tick.fn(1/60); assert.equal(C.cityDrops.length,1);
C.wallBetween=wall;
tick.fn(1/60); assert.equal(C.cityDrops.length,0);
assert.deepEqual(load("carbine"),[4,11]);
const deadOfficer=actor("Pistol",9);
deadOfficer._mobGunDropped=true;
C.cityDeathDrop(deadOfficer,{force:true});
assert.equal(C.cityDrops.length,0);

// Forced disarm, aborted hand animation, guest interference.
C.verbs.pickup=(a,o,opts)=>{o.visible=false;grab=opts.onTaken;};
const interrupted=drop("Shotgun",2);
assert.ok(S.tryPickup(interrupted));
C.player.dead=true; grab(); C.player.dead=false;
assert.equal(interrupted.mesh.visible,true);
assert.equal(interrupted._taking,false);
C.verbs.pickup=instant;
S.tryPickup(interrupted);
assert.deepEqual(load("shotgun"),[0,6]);

const n=C.net,wire=[], guest={x:3,y:0,z:0}, observer={x:8,y:0,z:0};
n.id=n.hostId=1;n.active=true;
n.players=new Map([[1,{}],[2,{}],[3,{}]]);
n.sendEv=m=>wire.push({...m,id:1});
C.netRemoteActor=id=>({way:{last:()=>id===2?guest:observer}});
const contested=drop("Pistol",10);
p.x=2; assert.equal(S.tryPickup(contested),false);
for(let j=0;j<90;j++){contested.t+=1/60;S.tryPickup(contested);}
assert.equal(wire.filter(m=>m.op==="show").length,4);
p.x=1;guest.x=.1;
assert.equal(S.tryPickup(contested),true);
assert.equal(C.cityDrops.length,0);
assert.equal(wire.filter(m=>m.op==="take").length,1);
assert.equal(wire.filter(m=>m.op==="gone" && m.to===3).length,1);
assert.deepEqual(load("sidearm"),[7,17]);
const pay=wire.find(m=>m.op==="take");
assert.equal(pay.to,2);
n.id=2;
C.cityDropWeapon(0,0,"Pistol",7,{y:0});
assert.equal(C.cityDrops.length,0);
const receive=n._evHandlers.salvage[0],mark=root.children.length;
receive(wire.find(m=>m.to===2 && m.op==="show"));
assert.equal(root.children.length,mark+1);
receive({...pay,id:3});receive({...pay,to:3});receive({...pay,a:999});
assert.deepEqual(load("sidearm"),[7,17]);
receive(pay);receive(pay);
assert.deepEqual(load("sidearm"),[7,27]);
assert.equal(root.children.length,mark);
// Large fights cost one remote track read per peer per sweep. A distant
// battlefield should not generate one reliable event per guest and rifle.
n.id=1;guest.x=110;observer.x=150;p.x=95;
let reads=0;
C.netRemoteActor=id=>({way:{last:()=>{reads++;return id===2?guest:observer;}}});
const traffic=wire.length;
for(let j=0;j<64;j++) C.cityDropWeapon(j%8,Math.floor(j/8),"Carbine",12,{y:0});
tick.fn(1/60);
assert.equal(reads,2);
assert.equal(wire.length,traffic);
assert.equal(C.cityDrops.length,64);
for(const d of C.cityDrops.slice()) C.cityRemoveDrop(d);
n.active=false;

const guns=C.FPS_WEAPONS.filter(w=>w.holdClass!=="melee");
for(const w of guns){
  C.weaponInventory.length=0;
  C.currentWeaponId=null;
  C.fpsResetWeapons();
  const count=S.rounds(w.id,w.mag+1);
  assert.ok(count>0,w.id);
  const recovered=C.fpsRecoverWeapon(w.id,count);
  assert.ok(recovered?.first,w.id);
  assert.equal(load(w.id).reduce((a,b)=>a+b),count,w.id);
}
G.print(JSON.stringify({frontier,device,hands,guns:guns.length,farDrops:64,reads,wire:wire.map(m=>[m.op,m.to]),last:notices.at(-1),status:"PASS"}));

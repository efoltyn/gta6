// A saved deed should pay once, keep inventory segregated and reject stale UI.
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
let owned,builds=0,dispose=0,locker,change,saves=0,gps;
const pos={x:0,y:0,z:55};
const C={
  cityPlots:{byId:key=>owned?.id===key?owned:null, save(){saves++;},onChange:f=>change=f,addPanelSection(){}},
  city:{arena:{root:{}}}, game:{cash:4600},player:{pos},cityHasGun:()=>true,
  fps:{reserves:[90,7],weapon:0},fpsAddAmmo:n=>C.fps.reserves[C.fps.weapon]+=n,
  cityLair:{canBuild:s=>s.side!==0,build:()=>({entry:{x:16.5,z:12.7},stash:{x:16.4,y:-4.5,z:-9.1},dispose:()=>dispose++})},
  cityMakeBuilding(root,x,z,w,d,storeys){builds++;return {w,d,storeys};},
  cityEstate:{plan:()=>({w:26,d:23,color:0,opts:{}}),dress(){}},
  citySetWaypoint:(x,z,name)=>gps=name,interactions:{registerZone:l=>locker=l}
};
vm.runInNewContext(readFileSync(new URL("../src/city/development.js",import.meta.url),"utf8"),{window:{CBZ:C}});
const D=C.cityProjects;
const plot=data=>({id:"p",name:"Home",center:{x:0,z:0},front:{side:0},lot:{w:48,d:48,cx:0,cz:0,isLandParcel:true},data});
owned=plot({});
const acts=D.actions(owned), dig=acts.find(a=>a.label.startsWith("Underground"));
assert(!dig.run().ok);assert.equal(gps,"Home");
pos.z=22;
assert(!dig.run().ok);assert.equal(C.game.cash,4600);
C.game.cash=60000;
assert(dig.run().ok);assert(!dig.run().ok);
assert.equal(C.game.cash,55200);assert.equal(owned.data.cellar.side,1);
const area=(x,z)=>({minX:x-1,minZ:z-1,maxX:x+1,maxZ:z+1});
assert(D.reserved(owned,area(16,12)));assert(!D.reserved(owned,area(-17,-17)));
const tower=acts.find(a=>a.label.startsWith("Build Glass Tower"));
assert(tower.run().ok);assert(!tower.run().ok);assert.equal(C.game.cash,8700);
assert(D.reserved(owned,area(0,0)));assert.equal(owned.lot._raised.storeys,16);
const find=()=>locker.find(pos.x,pos.z);
Object.assign(pos,{x:16.4,z:-9.1});assert(!find());
pos.y=-4.5;
const old=find();assert(old);
const pick=(id,t=find())=>locker.options.find(o=>o.id==="locker-"+id).onSelect(t);
assert(pick("cash-store"));assert.equal(C.game.cash,7700);
assert(pick("ammo-store"));assert.equal(C.fps.reserves[0],30);
C.fps.weapon=1;
assert(!pick("ammo-take"));assert.equal(C.fps.reserves[1],7);
const data=JSON.parse(JSON.stringify(owned.data));
D.reset();D.reset();assert.equal(dispose,1);assert(!find());
owned=plot(data);
change({type:"load",plot:owned});change({type:"load",plot:owned});
assert.equal(builds,2);assert.equal(C.game.cash,7700);assert(!pick("cash-take",old));
assert(pick("cash-take"));assert(!pick("cash-take"));
C.fps.weapon=0;
assert(pick("ammo-take"));assert(!pick("ammo-take"));
assert.equal(C.game.cash,8700);assert.equal(C.fps.reserves[0],90);
const stale=find(),sale=owned;owned=null;
assert(!pick("cash-store",stale));assert(!D.actions(sale).length);assert(!dig.run().ok);
change({type:"sell",plot:sale});assert.equal(dispose,2);assert(!find());
assert.equal(saves,6);console.log("PASS deed ownership, grade, budget, stacking, locker, gun slots, reload, disposal and stale actions");

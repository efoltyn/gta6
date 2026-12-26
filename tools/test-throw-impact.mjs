// A real player grip, throw, airborne ragdoll and its wall/ground contacts.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
const v=loadVerbsVM({mode:"city"}),C=v.CBZ,V=C.verbs,T=v.THREE;
v.ctx.setInterval=()=>{};C.CONFIG.RAGDOLL_ANY_MODE=true;
const scene=new T.Scene();scene.add(C.playerChar.group);
C.city={playerActor:V.playerActor()};C.interactions=new Proxy({},{get(){return ()=>{}}});
for(const f of ["systems/trauma","city/ragdoll","city/restrain"])vm.runInContext(readFileSync(new URL('../src/'+f+'.js',import.meta.url),'utf8'),v.ctx,{filename:f});
v.updaters.sort((a,b)=>a.order-b.order);
assert(C.cityThrowStart);
const start=C.cityThrowStart,slam=C.trauma.slam;
let impacts=[],started;
C.cityThrowStart=(p,k)=>{started=k;start(p,k)};
C.trauma.slam=(p,s,o)=>{impacts.push([s.toFixed(2),!!o.wall]);return slam(p,s,o)};
for(const hz of [30,60,120])for(const wall of [0,1.1,2.4]){
 v.clearActors();v.world({colliders:wall?[{minX:-3,maxX:3,minZ:wall,maxZ:wall+.5,y0:0,y1:4}]:[]});
 const b=v.actor({x:0,z:.78,yaw:Math.PI,bot:true});
 C.player.pos.set(0,0,0);C.playerChar.group.position.copy(C.player.pos);
 C.playerChar.group.rotation.set(0,0,0);C.cam={yaw:Math.PI,pitch:0};
 b.target=new T.Vector3(); scene.add(b.group); C.cityPeds=[b];C.cityCops=[];
 const step=()=>{C.animChar(C.playerChar,0,1/hz);v.frame(1/hz)};
 for(let j=0;j<12;j++)step();
 started=null;impacts=[];
 const s=V.grab(C.player,b,{struggle:0});
 for(let j=0;j<3*hz&&s?.phase!=="hold";j++)step();
 assert.equal(s.phase,"hold");assert(V.release(s,"throw"));
 for(let j=0;j<4*hz;j++)step();
 assert.deepEqual(v.errors,[]);
 assert.equal(started,wall?"wall":"open");
 const hp=100-b.hp;
 console.log({hz,wall,hp,impacts});
 assert(impacts.length>0);
 assert(wall===0 ? hp>0 && hp<8 : wall<2 ? hp>6 && hp<15 : hp>15 && hp<=38);
 scene.remove(b.group);
}

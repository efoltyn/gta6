// Exercise the actual city death path. Synthetic shots enter through the
// same impact bus and hit records as combat. No images or browser required.
import {loadGame,bootCity} from "./lib/city-node.mjs";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import vm from "node:vm";
import assert from "node:assert/strict";
if(!process.argv[2]){
  for(const w of ["GangCity","Frontier"])assert.equal(spawnSync(process.execPath,[fileURLToPath(import.meta.url),w],{stdio:"inherit"}).status,0);
  process.exit();
}
const name=process.argv[2],G=loadGame({device:"phone",frontier:name==="Frontier"});
const C=G.CBZ,T=G.THREE,R=C.killReplay,P=C.player,g=C.game;
const read=s=>readFileSync(new URL("../src/"+s+".js",import.meta.url),"utf8");
C.studio ||= {}; C.studio.root="src/";
C.army.io.text=async rel=>readFileSync(new URL("../src/"+rel,import.meta.url),"utf8");
const A=bootCity(G,{passes:false});
g.state="playing";C.cityWorldEnsure();g.cash=5000;
const run=rel=>vm.runInThisContext(readFileSync(new URL("../src/"+rel,import.meta.url),"utf8"),{filename:rel});
if(!C.unitKit)run("units/unitkit.js");
if(!C.UNIT_MANIFEST)run("units/manifest.js");
if(!C.unitKit.has("m1_abrams")){
  for(const rel of C.UNIT_MANIFEST.m1_abrams.needs||[])run(rel);
  run(C.unitKit.fileOf("m1_abrams"));
}
const tank=C.milModels.build("m1_abrams",{seed:1});
assert.ok(tank,"Abrams rig");
const eye=new T.Vector3(0,1.3,-700),pt=eye.clone();
const position=new T.Vector3(0,.1,-1900);
const by={group:tank.group,pos:position,vehicle:true,name:"Abrams",kind:"tank",team:"red",def:{name:"Abrams"}};
by.group.position.copy(position);C.scene.add(by.group);
const fire=read("battle/fire"),page=read("city/armypage");
const land=vm.runInNewContext(page.slice(page.indexOf("const ARMY_JOIN"))+"\n"+fire.slice(fire.indexOf("function rocketLand("))+"\nrocketLand",
 {CBZ:C,console,HOST:{groundAt:()=>0},rocketBlast:()=>6,spawnTotal:0});
const dt=1/60, replayFrame=C.always.find(a=>a.order===53.72).fn,deathTick=dt=>{for(const a of C.updaters)if(a.order===13)a.fn(dt);};
const now=()=>Number(process.hrtime.bigint())*1e-6;
function reset(){
  C.cityDeathReset();P.dead=false;P.hp=1;P._armor=0;P.driving=false;P.grounded=true;
  g.invuln=0;g.citySpawnPoint={x:5,z:-695};P.pos.set(0,.1,-700);
  C.playerChar.group.position.copy(P.pos);C.playerChar.group.visible=true;
  C.camera.position.copy(P.pos);C.camera.position.y+=1.95;
}
reset();
C.camera.aspect=name==="Frontier"?390/844:16/9;C.camera.fov=48;C.camera.updateProjectionMatrix();
const round={mun:"m830a1",by,vel:new T.Vector3(0,0,500),pos:pt,w:{blastRadius:6,blastPower:3}};
function path(r,kind){
  for(let i=0;i<242;i++){
    const u=i/242;
    R.sample(r,pt.set(0,2.2-.9*u+20*u*(1-u),position.z+6+1194*u),kind);
  }
  pt.copy(eye);
}
const start=now();
for(let i=0;i<300;i++){round.replay=null;path(round,"Shell");}
G.print(name,"sample µs per projectile step",((now()-start)*1000/(242*300)).toFixed(3));
assert.ok(round.replay.n<=192);
const pre=C.scene.onBeforeRender,post=C.scene.onAfterRender;
const setup=[];
for(const k of ["capture","begin"]){
  const fn=R[k];R[k]=(...args)=>{const start=now(),v=fn(...args);setup.push([k,(now()-start).toFixed(3)]);return v;};
}
const t=now();land(round,null,null);
G.print("detonation and replay setup ms",(now()-t).toFixed(2),setup,R.state()?.total,"m",R.state()?.n,"points");
if(!R.active())G.print(G.errors.slice(-2),G.warns.slice(-2));
assert.ok(P.dead);assert.ok(R.active());assert.equal(R.state().kind,"Shell");
assert.ok(R.state().total>1194&&R.state().total<1195);
const frames=[];
let left=1e6,hi=0,drawn=0;
const root=C.scene.getObjectByName("Fatal shot replay");
assert.ok(root);
for(let i=0;i<520&&R.active();i++){
  if(i<55){
    C.now+=dt*1e3;
    for(const a of C.updaters)if(a.order===10||a.order===25||a.order===37.9)a.fn(dt);
  }
  deathTick(dt);const begin=now();replayFrame(dt);frames.push(now()-begin);
  const s=R.state();if(!s)break;
  assert.ok(s.left<=left);left=s.left;hi=Math.max(hi,s.position.y);
  if(s.left>5&&s.left<s.total-5){
    const screen=s.position.clone().project(C.camera);
    if(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1)drawn++;
  }
  if(i===12){
    const source=by.pos.clone();source.y+=1.3;
    const screen=source.project(C.camera);
    G.print("Shooter projection",screen.toArray());
    assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1);

    const a=by.group.visible,p=C.playerChar.group.visible;
    C.scene.onBeforeRender(null,null,C.camera);assert.equal(by.group.visible,false);assert.equal(C.playerChar.group.visible,false);
    C.scene.onAfterRender(null,null,C.camera);assert.equal(by.group.visible,a);assert.equal(C.playerChar.group.visible,p);
  }
}
if(left>0)G.print(R.state(),G.errors.slice(-2),G.warns.slice(-2));assert.equal(left,0);assert.ok(hi>6);assert.ok(drawn>150,drawn);
assert.equal(root.parent,null);assert.equal(C.scene.onBeforeRender,pre);assert.equal(C.scene.onAfterRender,post);
frames.sort((a,b)=>a-b);G.print("flight",frames.length,"frames",drawn,"in view, median / p95 ms",frames[Math.floor(frames.length*.5)].toFixed(3),frames[Math.floor(frames.length*.95)].toFixed(3));
for(let i=0;i<170;i++)deathTick(dt);
assert.ok(!P.dead&&P.hp>0);assert.equal(C.cityCam.death,null);
reset();
const person=C.cityPostNpc(0,-723,{name:"Vera West",gender:"f",job:"civilian",armed:true,weapon:"Pistol",allowVisibleSpawn:true});
assert.ok(person);
const shot={kind:"bullet",wkey:"sidearm",origin:new T.Vector3(0,1.53,-722),point:new T.Vector3(0,1.2,-700)};
const fireAtPlayer=()=>C.cityHurtPlayer(250,0,-723,"gunned down",false,person,false,shot);
fireAtPlayer();if(!P.dead)fireAtPlayer();
assert.equal(R.state()?.kind,"Bullet");
for(let i=0;i<70;i++)replayFrame(dt);
assert.ok(R.state().left>0&&R.state().left<R.state().total);
R.stop();assert.equal(R.active(),false);
for(let i=0;i<170;i++)deathTick(dt);
assert.equal(P.dead,false);
reset();C.cityHurtPlayer(9999,0,0,"fell to the pavement",false,null,false);
assert.equal(R.active(),false);
reset();C.CONFIG.CITY_PERMADEATH=true;
round.replay=null;path(round,"Missile");
C.cityHurtPlayer(9999,0,-700,"caught in an explosion",false,by,false,{kind:"blast",replay:round.replay,point:eye});
assert.ok(R.active());R.stop();for(let i=0;i<170;i++)deathTick(dt);
assert.ok(P.dead&&g._cityGameOver);
G.print("PASS",name,"trajectory, impact, cleanup, respawn, bullet skip, no fake attribution, permanent death");

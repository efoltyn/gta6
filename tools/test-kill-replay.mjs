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
const by={group:tank.group,rig:tank.group.userData.rig,pos:position,vehicle:true,name:"Abrams",kind:"tank",team:"red",def:{name:"Abrams"}};
by.group.position.copy(position);C.scene.add(by.group);
const fire=read("battle/fire"),page=read("city/armypage");
const land=vm.runInNewContext(page.slice(page.indexOf("const ARMY_JOIN"))+"\n"+fire.slice(fire.indexOf("function rocketLand("))+"\nrocketLand",
 {CBZ:C,console,HOST:{groundAt:()=>0},rocketBlast:()=>6,spawnTotal:0});
const dt=1/60, replayFrame=C.always.find(a=>a.order===53.72).fn,recordFrame=C.always.find(a=>a.order===53.71).fn,deathTick=dt=>{for(const a of C.updaters)if(a.order===13)a.fn(dt);};
// (the page here keeps no listeners and finds nothing by its id: the buttons and the card are caught as they are made)
const made=[],create=document.createElement;
document.createElement=tag=>{const e=create(tag);made.push(e);if(tag==="button"){const on=[];e.addEventListener=(k,f)=>{if(k==="click")on.push(f);};e.click=()=>on.forEach(f=>f({}));}return e;};
const card=()=>made.find(e=>e.id==="deathCard"),up=()=>card()?.style.display==="flex";
const all=e=>[e,...e.children.flatMap(all)];
const words=()=>all(card()).filter(e=>["B","SPAN"].includes(e.tagName)).map(e=>e.textContent).join(" | ");
const button=word=>all(card()).find(e=>e.tagName==="BUTTON"&&e.textContent.startsWith(word));
// one frame of a death, as the game runs it
const live=n=>{for(let i=0;i<n;i++){deathTick(dt);recordFrame(dt);replayFrame(dt);C.scene.onAfterRender?.(null,null,C.camera);}};
function toCard(){for(let i=0;i<1500&&!up();i++)live(1);assert.ok(up(),"the card comes");}
// it waits for him, however long, and only he ends it
function getUp(){live(900);assert.ok(P.dead&&up(),"nobody is sent to the hospital by a clock");button("Respawn").click();live(40);assert.ok(!P.dead&&P.hp>0,"up again");assert.ok(!up()&&!R.active()&&!document.body.classList.contains("city-dead"));}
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
for(let i=0;i<900&&!R.held();i++){
  if(i<55){
    C.now+=dt*1e3;
    for(const a of C.updaters)if(a.order===10||a.order===25||a.order===37.9)a.fn(dt);
  }
  deathTick(dt);recordFrame(dt);const begin=now();replayFrame(dt);frames.push(now()-begin);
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

    // (gone from the frame's turn on, for whoever gathers people into shared draws; there again after the picture)
    assert.equal(by.group.visible,false);assert.equal(C.playerChar.group.visible,false);
    C.scene.onBeforeRender(null,null,C.camera);assert.equal(by.group.visible,false);
    C.scene.onAfterRender(null,null,C.camera);assert.equal(by.group.visible,true);assert.equal(C.playerChar.group.visible,true);
    // the way it came: on the screen, some points wide, however far off
    const lines=root.children.filter(m=>m.renderOrder>=58);assert.equal(lines.length,3);
  }
  C.scene.onAfterRender(null,null,C.camera);
}
if(left>0)G.print(R.state(),G.errors.slice(-2),G.warns.slice(-2));assert.equal(left,0);assert.ok(hi>6);assert.ok(drawn>150,drawn);
// the last picture stays, with the whole line in it; the card comes over it and waits
assert.ok(frames.length>360,"six seconds at least");assert.ok(R.active()&&root.parent);
{const line=root.children.find(m=>m.renderOrder===60);assert.ok(line.visible&&line.geometry.drawRange.count>=60);}
toCard();assert.ok(/abrams/i.test(words()),words());assert.ok(/Shell/.test(words())&&/1195 m|1194 m/.test(words()),words());
for(let i=0;i<3;i++){button("Replay").click();assert.ok(!up()&&R.running());live(30);assert.ok(R.running());R.skip();toCard();}
getUp();
assert.equal(root.parent,null);assert.equal(C.scene.onBeforeRender,pre);assert.equal(C.scene.onAfterRender,post);
frames.sort((a,b)=>a-b);G.print("flight",frames.length,"frames",drawn,"in view, median / p95 ms",frames[Math.floor(frames.length*.5)].toFixed(3),frames[Math.floor(frames.length*.95)].toFixed(3));
assert.equal(C.cityCam.death,null);
reset();
const person=C.cityPostNpc(0,-723,{name:"Vera West",gender:"f",job:"civilian",armed:true,weapon:"Pistol",allowVisibleSpawn:true});
assert.ok(person);
const shot={kind:"bullet",wkey:"sidearm",origin:new T.Vector3(0,1.53,-722),point:new T.Vector3(0,1.2,-700)};
const fireAtPlayer=()=>C.cityHurtPlayer(250,0,-723,"gunned down",false,person,false,shot);
for(let i=0;i<12&&!P.dead;i++)fireAtPlayer();
assert.equal(R.state()?.kind,"Bullet");
for(let i=0;i<150;i++)live(1);
assert.ok(R.state().left>0&&R.state().left<R.state().total);
const bulletScene=C.scene.getObjectByName("Fatal shot replay");
assert.equal(bulletScene.children.filter(m=>m.renderOrder>=58).length,0);
const tail=bulletScene.children.flatMap(c=>c.children).find(c=>c.geometry?.type==="ConeGeometry" && c.parent.parent===bulletScene && c.material?.opacity===.48);
assert.ok(tail && tail.material.depthTest && tail.scale.z<=.55 && tail.parent.visible);
for(let i=0;i<450&&R.state().left>0;i++)live(1);
assert.equal(tail.parent.visible,false);
assert.ok(R.state().position.distanceTo(shot.point)<.0001);
toCard();assert.ok(/^Vera West/.test(words()),words());assert.ok(/\b23 m|\b22 m/.test(words()),words());G.print("card:",words());
// watch him as he is now, and back to the last picture when he is gone
assert.notEqual(button("Watch").style.display,"none");button("Watch").click();live(30);
assert.equal(C.cityCam.death.spectate,person);assert.ok(!root.parent&&R.active()&&!R.running());
person.culled=true;live(30);assert.equal(C.cityCam.death.spectate,null);assert.ok(R.held());person.culled=false;
getUp();
// the round you bleed to death of: not the last thing that happened, but what killed you
reset();P.hp=60;C.cityHurtPlayer(14,0,-723,"gunned down",false,person,false,shot);assert.ok(!P.dead);
C.cityKillPlayer("bled out",{shot:null,attacker:person});toCard();assert.ok(!/bled out.*bled out/.test(words()),words());G.print("card:",words());getUp();
if(C.vitals.bleeding){reset();P.hp=60;for(let i=0;i<12&&!P.dead&&!C.vitals.bleeding(P);i++){C.now+=700;C.cityHurtPlayer(6,0,-723,"gunned down",false,person,false,shot);}
  if(!P.dead){assert.ok(C.vitals.bleeding(P));C.vitals.peek(P).blood=C.vitals.K.BLOOD_DEAD-.01;for(let i=0;i<9000&&!P.dead;i++){C.now+=dt*1e3;C.vitals.tick(dt);}}
  assert.ok(P.dead,"bleeds to death");assert.equal(R.state()?.kind,"Bullet");toCard();assert.ok(/22 m/.test(words())&&/^Vera West/.test(words()),words());G.print("card:",words());getUp();}
/* EVERY DEATH HAS ONE. What was kept of the last seconds is played, and who did it is on the card, by name. */
const alive=n=>{for(let i=0;i<n;i++){recordFrame(dt);}};
const die=(...a)=>{for(let i=0;i<12&&!P.dead;i++)C.cityHurtPlayer(...a);assert.ok(P.dead,a[3]);};
reset();alive(120);die(9999,0,0,"fell to the pavement",false,null,false);
assert.equal(R.state()?.kind,"Scene");toCard();assert.ok(!/killed by/i.test(words()),words());G.print("card:",words());getUp();
const bear=C.cityPostNpc(1.4,-699,{name:"Rosa Lind",gender:"f",job:"baker",allowVisibleSpawn:true});
reset();C.cityHurtPlayer(.5,1.4,-699,"beaten to death",false,bear,false);
for(let i=0;i<100;i++){bear.group.position.x=1.4+i*.01;alive(1);}
die(250,1.4,-699,"beaten to death",false,bear,false);
const ghosts=()=>C.scene.getObjectByName("Fatal shot replay").children.filter(g=>g.isGroup&&g.hist);
assert.equal(ghosts().length,2,"you and whoever it was");
{const g=ghosts().find(g=>g.hist.root===bear.group);replayFrame(dt);const x=g.mid.x;live(100);assert.ok(g.mid.x>x+.2,"they move as they moved: "+x+" "+g.mid.x);}
toCard();assert.ok(/^Rosa Lind/.test(words())&&/beat you/.test(words()),words());G.print("card:",words());getUp();
// the car that ran you over, and nobody's name when nobody drove it
const wreck=new T.Group();wreck.add(new T.Mesh(new T.BoxGeometry(2,1.4,4),new T.MeshBasicMaterial()));wreck.position.set(0,.7,-730);C.scene.add(wreck);
const auto={group:wreck,pos:wreck.position,model:{name:"Sedan"}};
reset();for(let i=0;i<60;i++){R.watch(wreck,true,1);wreck.position.z=-730+i*.5;alive(1);}
die(250,0,-701,"run over",false,null,false,{car:auto,speed:20});
assert.ok(ghosts().some(g=>g.rigid),"the car is in it");live(60);
toCard();assert.ok(/^Sedan/.test(words())&&/ran you over/.test(words())&&/45 mph/.test(words()),words());G.print("card:",words());
getUp();wreck.removeFromParent();
// nobody is only what he is
for(const o of [{job:"cia officer",kind:"security",name:"Tom Hale"},{job:"undercover agent",kind:"security"},{job:"hitman",kind:"security"},{job:"agent",organization:"secret service",kind:"security"},{job:"swat",kind:"cop",swat:true,name:"Ian Boyd"},{kind:"cop"},{armyUnit:true,force:"junta",kind:"soldier"},{armyUnit:true,force:"us_army",kind:"soldier"},{armed:true}]){
  const w=C.cityWho(Object.assign(o,{pos:{x:0,y:0,z:0}})),again=C.cityWho(o);
  assert.ok(/^\p{Lu}[\p{L}'.-]+( \p{Lu}[\p{L}'.-]*)+$/u.test(w.name)&&!/^(an?|the|security|agent|gunman|police|soldier)$/i.test(w.name.split(" ").pop()),JSON.stringify([o.job,w.name,w.what]));
  assert.equal(again.name,w.name);G.print("name:",w.name,"/",w.what);
}
reset();
// Host emits through real netactors and netseen. JSON roundtrip into the
// guest's own handlers. Separate boom caches emulate independent browsers.
reset();
const net=C.net,wire=[],send=net.sendEv,lookup=C.netPuppetByNid;
net.active=true;net.id=net.hostId=1;net.players.set(2,{id:2,name:"Guest"});
net.sendEv=m=>wire.push(JSON.parse(JSON.stringify({...m,id:1})));
net._handlers.state[0]({id:2,n:1,hp:1,p:[0,.1,-700]});
const remote=C.netRemoteActor(2);
person.nid=87531;
remote.netHurt(999,0,-723,"gunned down by police",{by:person,origin:shot.origin,at:shot.point,wkey:"smg"});
const npc=wire.pop();assert.equal(npc.shot.n,person.nid);assert.equal(npc.shot.w,"smg");
const soldier={...person,nid:null,team:"red",wid:"ak47",i:17};
remote.netHurt(999,0,-723,"shot by soldier",{by:soldier,origin:shot.origin,at:shot.point});
const infantry=wire.pop();
const host={CBZ:{game:g,killReplay:R,netRemoteActor:C.netRemoteActor,detonate(){},
  net:{...net,on:(k,f)=>{if(k==="welcome")host.welcome=f;},onEv(){}}},THREE:T,performance,console};
host.window=host;
vm.runInNewContext(read("net/netseen"),host);
host.welcome();
Object.assign(by,{unitId:"m1_abrams",i:1});
const boom=(p,z=-700)=>host.CBZ.detonate(0,1.3,z,"m830a1",{by,replay:p});
boom(round.replay);boom(round.replay);boom({...round.replay,_netSeq:undefined});
assert.equal(wire.length,2);assert.notEqual(wire[0].seq,wire[1].seq);
assert.equal(wire[0].shot.v.length,36);assert.equal(wire[0].shot.r.length,2);assert.ok(JSON.stringify(wire[0]).length<512);
boom({...round.replay,_netSeq:undefined},400);assert.ok(!wire.pop().shot);
net.id=2;C.netPuppetByNid=id=>id===person.nid?person:null;
const recv=m=>net._evHandlers[m.e][0](m);
assert.deepEqual(npc.by,["Vera West","",person.nid]);assert.equal(infantry.by[0],"Vera West");
recv({...npc,id:7});assert.ok(!P.dead&&P.hp===1);
// who it was comes over the wire by name: with a round, with fists, and as nothing but words
for(const [m,name] of [[npc,"Vera West"],[{...npc,shot:undefined,reason:"beaten by police",by:["Officer Lind","Police",0]},"Officer Lind"],[{...npc,shot:undefined,reason:"shot",by:["<b>x</b>"+"y".repeat(90),7,"q"]},"Bxb"],[{...npc,by:["SWAT Officer Montgomery-Abernathy","SWAT",0]},"SWAT Officer Montgomery-Abernathy"]]){
  reset();for(let i=0;i<12&&!P.dead;i++)recv(m);assert.ok(P.dead);toCard();assert.ok(words().startsWith(name)&&!/[<>]/.test(words())&&words().length<120,words());assert.ok(!/Stranger/.test(words()));G.print("guest's card:",words());getUp();
}
reset();
assert.ok(!R.unpack({...npc,shot:{...npc.shot,n:551}}));
assert.ok(!R.unpack({...wire[0],shot:{...wire[0].shot,v:Array(39).fill(0)}}));
assert.ok(!R.unpack({...wire[0],shot:{...wire[0].shot,u:"__proto__"}}));
assert.ok(!R.unpack({...wire[0],id:3}));
let posed=false;
const aim=C.actorAimAt;
C.actorAimAt=(a,...args)=>{aim(a,...args);if(a.wid==="ak47"&&a._weaponProp?.visible)posed=true;};
function verifyRelease(auto){
  const actor=C.scene.getObjectByName("Fatal shot replay").children[0],assets=new Set(),shared=new Set();
  for(const mesh of actor.children){
    const src=mesh._posePart;
    for(const o of [src.geometry,...[src.material].flat()])shared.add(o);
    for(const o of [mesh.geometry,...[mesh.material].flat()])assets.add(o);
  }
  let released=0,borrowed=0;
  const drop=()=>released++,bad=()=>borrowed++;
  for(const o of shared)o.addEventListener("dispose",bad);
  for(const o of assets)if(!shared.has(o))o.addEventListener("dispose",drop);
  if(auto)for(let i=0;i<500&&R.active();i++)replayFrame(dt);
  R.stop();
  for(const o of shared)o.removeEventListener("dispose",bad);
  assert.equal(borrowed,0);assert.equal(released,[...assets].filter(o=>!shared.has(o)).length);
  G.print("Replay release",released,"owned assets, preserved",shared.size,"sources");
}
const stage=C.stage,kit=C.combatKit;
for(const m of [npc,infantry,infantry]){
  reset();
  if(posed){
    const known=R.unpack(m),a=R.capture(known.by,known.hit,false);
    C.stage={...stage,cast(){throw Error("not installed");}};
    C.combatKit={...kit,roleFor(){return "rifle";},wear(){throw Error("not installed");}};
    P.dead=true;assert.ok(R.begin(a,"Soldier"));
  }else for(let i=0;i<12&&!P.dead;i++)recv(m);      // (one in forty survives a second round, down as he is)
  if(!R.active())G.print("Failed shot",m,G.warns.slice(-4));
  assert.equal(R.state()?.kind,"Bullet");replayFrame(dt);verifyRelease(false);
}
C.stage=stage;C.combatKit=kit;
reset();
C.actorAimAt=aim;
assert.ok(posed,"army replay rig aims with a visible rifle");
const detonate=C.detonate;
let blasts=0;C.detonate=(...args)=>{blasts++;return detonate(...args);};
recv(wire[0]);recv(wire[0]);assert.equal(blasts,1);
assert.equal(R.state()?.kind,"Shell");assert.ok(R.state().total>1194);
assert.ok(R.state().n<=13);verifyRelease(true);
recv(wire[1]);assert.equal(blasts,2);
C.detonate=detonate;C.netPuppetByNid=lookup;net.active=false;net.sendEv=send;
G.print("PASS guest cop, infantry, shell, duplicate suppression, burst, malformed and non-host rejection. Packet bytes",JSON.stringify(npc).length,JSON.stringify(wire[0]).length);
reset();C.CONFIG.CITY_PERMADEATH=true;
round.replay=null;path(round,"Missile");
C.cityHurtPlayer(9999,0,-700,"caught in an explosion",false,by,false,{kind:"blast",replay:round.replay,point:eye});
assert.ok(R.active());R.stop();for(let i=0;i<460;i++)deathTick(dt);
assert.ok(P.dead&&g._cityGameOver);
G.print("PASS",name,"trajectory, impact, the line, the card that waits, again and again, watch, respawn, fall, fists, car, names, permanent death");

#!/usr/bin/env node
// Real projectile pool, sweeps and observer code. Only collision candidates,
// visual sinks and damage are stubbed. No browser or whole city build.
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import * as THREE from "three";
const read = name => readFileSync(new URL("../src/" + name + ".js", import.meta.url),"utf8");
const C = { game:{mode:"city"}, CONFIG:{}, onUpdate() {} };
const ctx = vm.createContext({ CBZ:C, THREE, document:{addEventListener(){}}, console });
ctx.window=ctx;
for (const file of ["weapons/weapon-data","weapons/ballistics"]) vm.runInContext(read(file),ctx);
const V=THREE.Vector3;
let actor, surface, wall, glass, streaks, impacts;
function scenario() {
  actor=surface=wall=Infinity;
  glass=[]; streaks=[]; impacts=[];
  C.groundAt=()=>0;
}
const wallDistance=(o,d,l)=>wall>o.x && wall<=o.x+d.x*l ? {distance:(wall-o.x)/d.x} : null;
Object.assign(ctx, {
  newLand:()=>({}),nextIsTracer:()=>true,tracerColorOf:()=>1,boreOf:()=>9,econHands:()=>false,
  wallDistance, faceNormalOf:()=>null,roundFeedback(){},
  landRound(w,h,d,o,cal,acc,len){ impacts.push({...h,last:len}); },
  resolveShot(w,d,o,l){
    const wh=wallDistance(o,d,l);
    const hit=actor>=o.x && actor<=o.x+l*d.x && actor<wall;
    const dist=hit ? (actor-o.x)/d.x : wh ? wh.distance : l;
    return {actor:hit, wall:!!wh&&!hit, dist, point:o.clone().addScaledVector(d,dist)};
  }
});
C.surfaceHit=(x,y,z,dx,dy,dz,len)=>surface>x && surface<=x+dx*len ? {distance:(surface-x)/dx} : null;
C.cityShatterRay=(x,y,z,dx,dy,dz,len)=>glass.push(x+dx*len);
C.roundStreak=(x,y,z,u,v,w)=>streaks.push(new V(u,v,w));
C.bulletImpact=p=>impacts.push({ground:true,point:p.clone()});
const code=read("systems/fpsmode");
vm.runInContext(code.slice(code.indexOf("  function onShield("),code.indexOf("  function landRound("))+
  code.slice(code.indexOf("  const GRAV = 9.81;"), code.indexOf("  /* ONE ROUND, FROM HERE"))+
  "\nObject.assign(CBZ,{launchBullet,updateBullets});",ctx);
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+" vs "+b);
const guns=C.FPS_WEAPONS.filter(w=>w.v0&&!w.melee&&!w.nonlethal&&!w.explosive&&!w.pellets);
assert(guns.length>=12);
let err=0, count=0;
for (const w of guns) {
  const dist=Math.min(400,w.range*0.98);
  for (const hz of [10,20,30,60,90,120,144,240]) {
    const probe=C.fpsBallisticProbe(w.id,dist,1/hz);
    assert.ok(probe.ballistic,w.id);
    near(probe.travel,dist);
    near(probe.tof,C.ballistics.tof(w.v0,w.dragK,dist));
    near(probe.drop,C.ballistics.drop(w.v0,w.dragK,dist));
    err=Math.max(err,Math.abs(probe.drop-C.ballistics.drop(w.v0,w.dragK,dist)));
    scenario();
    const o=new V(0,6,0),d=new V(1,0,0);
    const b=C.launchBullet(w,o,d,1,true);
    const r={w,t:0,x:0,y:6,z:0,vx:w.v0,vy:0,vz:0,max:w.range,dist:0};
    actor=dist;
    for(let i=0;i<hz*4 && b.live;i++){
      const t=1/hz,n=Math.min(6,Math.ceil(t*30));
      C.updateBullets(t);
      for(let j=0;j<n;j++)C.fpsStepObserved(r,t/n,true);
      if(b.live) {near(r.x,b.x); near(r.y,b.y); near(r.dist,b.dist);}
    }
    assert.equal(impacts.length,1);
    const h=impacts[0];
    assert(h.actor&&h.suppressed);
    near(h.point.x,dist);
    near(6-h.point.y,probe.drop,0.003);
    near(h.muzzle.x,o.x); near(h.muzzle.y,o.y);
    assert(h.dist>=dist-1e-6);
    assert(streaks.at(-1).equals(h.point));
    count++;
  }
}
const w=C.weaponById("carbine");
for(const hz of [10,30,60,120,240]) {
  for(const what of ["bench","wall","body","slope","range","tunnel"]) {
    scenario();
    const start=new V(0,what==="tunnel"?-4:1,0),d=new V(1,0,0);
    if(what==="slope")C.groundAt=x=>x*0.4;
    if(what==="bench")surface=2.39;
    if(what==="wall")wall=2.4;
    if(what==="body")surface=2.91;
    actor=what==="range"?2.89:2.87;
    const b=C.launchBullet({...w,range:2.88},start,d,1);
    C.updateBullets(1/hz);
    assert(!b.live);
    const last=streaks.at(-1).x;
    if(what==="range") {
      assert.equal(impacts.length,0); near(last,2.88,0.0001);near(glass.at(-1),last);
    } else {
      assert.equal(impacts.length,1);
      const h=impacts[0];
      if(what==="bench"){assert(h.visible&&!h.actor);near(last,2.39);}
      else if(what==="wall"){assert(h.wall&&!h.actor);near(last,2.4);}
      else if(what==="slope"){assert(h.ground);near(last,2.5,0.002);near(glass.at(-1),last);}
      else {assert(h.actor);near(last,2.87);}
    }
    count++;
  }
}
assert(!C.fpsBallisticProbe("shotgun",25).ballistic);
C.game.mode="escape";assert(!C.fpsBallisticProbe("sidearm",25).ballistic);
C.CONFIG.WEAPON_BALLISTICS=false;assert(!C.fpsBallisticProbe("sniper",100).ballistic);
console.log(JSON.stringify({count,guns:guns.length,maxDropError:err}));

// Fixed cadence through variable frame lengths. No replay of missed
// shots when a tab recovers. The reticle uses this same projection.
Object.assign(ctx,{bipodActive:()=>false, STANCE_SPREAD:{stand:1},stanceOf:()=>"stand",aimHeld:false,fps:{active:true}});
C.player={grounded:true,speed:0};
vm.runInContext(code.slice(code.indexOf("  function shotCone("),code.indexOf("  function shoot(late"))+
  "\nObject.assign(CBZ,{shotCone,nextShotDelay});",ctx);
const steady=C.shotCone(w,0,0);
near(steady,w.spread);
C.player.speed=6; assert(C.shotCone(w,0,0)>steady); C.player.speed=0;
assert(C.shotCone(w,0.4,steady)>steady);
ctx.aimHeld=true;
C.sights={fpAdsK:()=>0.5}; near(C.shotCone(w,0,0),steady*0.7);
C.sights.fpAdsK=()=>1; near(C.shotCone(w,0,0),steady*0.4);
C.gunModsSpreadMul=()=>0.5; near(C.shotCone(w,0,0),steady*0.2);
const data=[];
for(const hz of [24,30,60,90,120,144]){
  for(const gun of guns.filter(x=>x.auto)) {
    const span=gun.interval;
    function rounds(carry){
      let cd=span,n=0;
      for(let i=0;i<hz*6;i++){
        const dt=1/hz, late=Math.max(0,dt-cd);
        cd=Math.max(0,cd-dt);
        if(cd===0){n++;cd=carry ? C.nextShotDelay(span,late) : span;}
      }
      return n;
    }
    assert(Math.abs(rounds(true)-6/span)<=1.001);
    if(gun.id==="carbine") data.push({hz,before:rounds(false),after:rounds(true)});
    assert.equal(C.nextShotDelay(span,2),span);
  }
}
console.log(JSON.stringify({carbineSixSecondCadence:data}));

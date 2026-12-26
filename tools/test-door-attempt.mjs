// Real third-person IK on the city and Frontier player, including low frame rates.
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

let hits=0,maxHand=0,maxBoot=0;
for(const scale of [.88,1,1.12]){
  const v=loadVerbsVM({mode:"city"}),{ctx,CBZ:C,THREE:T,updaters}=v;
  for(const file of ["systems/verbs_pickup","city/door_attempt"])vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
  const {player:p,verbs:V}=C,ch=C.playerChar=C.makeCharacter({build:"m",stature:scale,physique:"average",skin:0xcc9988,hair:0x352820,torso:0x123456,arms:0x123456,collar:0x234567,legs:0x333333,shoes:0x222222});
  const early=updaters.find(u=>u.order===9.95).fn;
  const timers=updaters.filter(u=>[86,91.55,91.58,91.6].includes(u.order)).sort((a,b)=>a.order-b.order);
  function frame(dt){
    C.now+=1000*dt;C.feelDt=dt;early(dt);
    ch.group.position.copy(p.pos);C.animChar(ch,0,dt);
    for(const {fn} of timers)fn(dt);
  }
  const pt=new T.Vector3();
  assert.equal(C.doorAttempt({x:0,z:99},false,false),false);
  p.driving=true;assert.equal(C.doorAttempt({x:0,z:p.pos.z+1},true,true),false);p.driving=false;
  for(const fps of [30,60])for(const d of [.58,1.31])for(const kick of [false,true])for(const gives of [false,true]){
    C.FRONTIER=fps===30;
    const dt=1/fps;
    p.pos.set(2,0,7);ch.group.rotation.y=-.7;
    const at={x:2+d,y:kick ? .88*scale : 1.03,z:7};
    frame(dt);
    let count=0,miss=Infinity,maxPitch=-10,minPitch=10,face=0,freeze=0,callAt;
    assert.ok(C.doorAttempt(at,kick,gives,ok=>{count++;assert.equal(ok,gives);callAt=C.now;}));
    assert.equal(C.doorAttempt(at,kick,gives),false);
    for(let i=0;i<fps*1.7;i++){
      frame(dt);
      const touch=V.touchOf(p);
      if(kick&&ch.kickT>0){
        C.meleePoses.strikePoint(ch,"kick",ch.kickLeg,pt);
        freeze=Math.max(freeze,ch.freezeT||0);
      }else if(touch&&touch.w>.97){
        maxPitch=Math.max(maxPitch,ch.body.rotation.x);minPitch=Math.min(minPitch,ch.body.rotation.x);
      }
      if(callAt===C.now){
        face=Math.sin(ch.group.rotation.y);
        miss=kick?pt.distanceTo(at):(touch?.res??Infinity);
      }
    }
    assert.equal(count,1);assert.ok(face>.92);
    assert.ok(!V.touchOf(p)&&!(ch.kickT>0));
    assert.ok(miss<(kick ? .09 : .03),JSON.stringify({fps,scale,d,kick,gives,miss}));
    if(kick){maxBoot=Math.max(maxBoot,miss);assert.equal(freeze>0,!gives);}
    else {maxHand=Math.max(maxHand,miss);if(!gives)assert.ok(maxPitch-minPitch>.065);}
    // Idle passes cannot move the player or fire the callback again.
    const home=p.pos.clone();frame(dt);assert.equal(count,1);assert.equal(home.distanceTo(p.pos),0);
    hits++;
  }
}
console.log("PASS",hits,"door attempts at 30 and 60 fps; max on-contact error (metres)",{maxHand,maxBoot});

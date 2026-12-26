// Real aircraft asset load, preparation and animation through netactors.
// Stub only the root and use the Node harness's clock and model script loader.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const baseline=process.argv.includes("--baseline");
const G=loadGame({device:"phone",frontier:process.argv.includes("--frontier")});
const {CBZ:C,THREE:T}=G;
C.studio ||= {};C.studio.root="src/";
C.loopHold=true;C.game.mode="city";
const root=new T.Group();C.scene.add(root);C.city.arena={root};
const N=C.net;N.active=true;
const tick=C.always.find(a=>a.order===46.2).fn;
const post=C.always.find(a=>a.order===52.1).fn;
let sent;N.send=m=>{if(m.fly) sent=m;};
const state=N._handlers.state.find(f=>f.toString().includes("getR("));
const leave=N._handlers.leave.find(f=>f.toString().includes("dropCar("));
assert.ok(tick&&state&&leave);
const clock=()=>Number(process.hrtime.bigint())/1e6;
let n=0;
function send(id,type,x){
  N.players.set(id,{id,name:"Pilot "+id});
  state({id,n:n+=25,p:[x,730,20],fly:[type,x,730,20,0,0,0,1,184],hp:200});
  return C.netRemoteActor(id);
}
function inspect(r){
  const obj=r.carVis;
  if(!obj)return {model:null};
  let triangles=0;
  obj.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;});
  return {model:obj.userData.unitId||C.airframes.rig(obj)?.id||obj.name,triangles,crew:obj.userData.pilot?.visible};
}
const result=[];
for(const [id,wire,model] of [[11,"jet","f35"],[12,"b2_spirit","b2_spirit"],
  [13,"a400m","a400m"],[14,"b52","b52"],[15,"heli-ah64_apache","ah64_apache"],
  [16,"heli-uh60_black_hawk","uh60_black_hawk"],
  [30,"f35","f35"],[31,"harrier","harrier"],[32,"f16","f16"],[33,"f15","f15"],[34,"rafale","rafale"]]){
  const r=send(id,wire,id*10);
  const times=[];let first,full;
  for(let i=0;i<160;i++){
    const t=clock();tick(1/60);times.push(clock()-t);
    if(!i)first=inspect(r);
    if(r.carVis?.userData.unitId===model){full=i;break;}
    await G.play(1);
  }
  const final=inspect(r);
  const spin=clock();for(let i=0;i<120;i++)tick(1/60);
  const ms=(clock()-spin)/120;
  result.push({wire,first,final,full,firstMs:times[0],peakMs:Math.max(...times),animationMs:ms});
  if(!baseline){
    assert.equal(final.model,model);
    assert.equal(final.crew,true);
    if (["harrier","f15","f16","rafale"].includes(model)) {
      assert.ok(r.carVis.userData.rig.state.stores.length===4);
      assert.ok(final.triangles>6500 && final.triangles<18000);
    } else assert.ok(final.triangles>8000);
    assert.ok(first.triangles>0);
    assert.ok(r.carVis.parent===root&&root.children.length===1);
    assert.equal(r.at.x,id*10);assert.equal(r.at.y,730);
    C.camera.position.copy(r.at);C.camera.position.z-=15;
    C.always.find(a=>a.order===46.35).fn(1/60);
    assert.ok(r.tag.position.y>r.at.y+r.carVis.userData.aircraftDims.height);
    const stateWas=C.game.state;
    C.game.state="playing";C.wallDt=.1;
    const heli=wire.startsWith("heli-");
    C.player._aircraft={group:r.carVis,pos:r.at,speed:184,kind:heli?"heli":"jet",airClass:heli?"heli":"jet"};
    if(heli){
      const st=r.carVis.userData.rig.state, angle=st.rotA;
      tick(1/60);assert.ok(Math.abs(st.rotA-angle)>.1, model+" moving rotor");
    }
    assert.equal(r.carVis.userData.unitVeh.speed,184);
    const gs=r.carVis.userData.rig.state;
    if(model==="a400m")assert.ok(gs.gear<.05,"Atlas gear stowed");
    if(model==="b52")assert.ok(gs.gearUp>.95,"bomber gear stowed");
    const lean=r.carVis.userData.rig.state.lean;
    if(model==="b2_spirit"){
      assert.ok(lean);
      r.carVis.rotation.y=.6;
      lean.rotation.z=.4;
    }
    post(.1);
    assert.equal(sent.fly.length,9);
    assert.equal(sent.fly[0],model==="harrier" ? "harrier_e00" : heli ? wire : model);
    if (C.isFighterUnit(model) && wire!=="jet") {
      const original=r.carVis, history=r.fly.motion;
      for(const power of [1,.45,0]){
        Object.assign(C.player._aircraft,{thr:power,afterburner:power,vector:power});
        post(.1);
        state({id,n:n+=25,p:[id*10,730,20],fly:sent.fly,hp:200});
        for(let i=0;i<24;i++)tick(1/60);
        assert.ok(r.carVis===original && r.fly.motion===history,"reloaded "+sent.fly[0]+" "+r.fly.type);
        const command=model==="harrier"?gs.vector:gs.abK;
        assert.ok(Math.abs(command-power)<.04,model+" exhaust "+command+" at "+power);
      }
    }
    if(model==="b2_spirit"){
      const wanted=r.carVis.quaternion.clone().multiply(lean.quaternion);
      const received=new T.Quaternion().fromArray(sent.fly,4).normalize();
      assert.ok(received.angleTo(wanted)<.003);
      state({id,n:n+=25,p:[id*10,730,20],fly:sent.fly,hp:200});
      tick(1/60);
      const shown=r.carVis.quaternion.clone().multiply(lean.quaternion);
      assert.ok(shown.angleTo(wanted)<.003);
    }
    C.player._aircraft=null;C.game.state=stateWas;
  }
  leave({id});N.players.delete(id);
  assert.equal(root.children.length,0);
}
if(!baseline){
  // Purchases and airport stands wrap civil wings with the nose on +X.
  // Their peer has a +Z rig. Compare the actual visible bodies end to end.
  const oldGame=C.game.state; C.game.state="playing"; C.wallDt=.1;
  C.floorAt=()=>30;
  for(const type of ["single","bizjet","turboprop","narrowbody","widebody","heli-civil","heli-vip","heli-news","heli-medical","heli-police"]){
    const heli=type.startsWith("heli-");
    const group=heli?C.airframes.build("heli",{variant:type.slice(5)}):C.airframes.build(type,{noseX:true});
    const own=C.airframes.rig(group);
    const target=new T.Quaternion().setFromEuler(new T.Euler(-.13,.7,.41,"YXZ"));
    group.quaternion.copy(target);
    if(!heli)group.quaternion.multiply(own.inner.quaternion.clone().invert());
    C.player._aircraft={group,pos:group.position.set(45,730,70),speed:86,kind:heli?"heli":"jet",airClass:heli?"heli":"prop"};
    post(.1);
    assert.equal(sent.fly[0],type);
    assert.equal(sent.fly.length,9);
    const r=send(17,type,45);
    state({id:17,n:n+=25,p:[45,730,70],fly:sent.fly,hp:200});
    tick(1/60);
    const rig=C.airframes.rig(r.carVis);
    assert.equal(rig.id,type);
    assert.equal(r.carVis.userData.pilot?.visible,true,type+" occupied flight deck");
    assert.ok(rig.inner.quaternion.angleTo(target)<.003,type+" level body axis");
    assert.equal(rig.state.gear,0);
    for(let i=0;i<20;i++)tick(1/60);
    if(heli)assert.ok(rig.state.rspin>0);
    else assert.ok(rig.state.ail>.1,type+" aileron follows bank");
    state({id:17,n:n+=25,p:[45,30,70],fly:[type,45,30,70,0,0,0,1,0],hp:200});
    for(let i=0;i<450;i++)tick(1/60);
    assert.equal(rig.state.gear,1);
    assert.ok(r.afs.landing&&r.afs.agl===0);
    result.push({wire:type,attitude:"matched",gear:"down"});
    C.player._aircraft=null;C.airframes.dispose(group);
    leave({id:17});N.players.delete(17);
  }
  C.game.state=oldGame;
  // A B-2 and two fighter pilots may share assets but never one rig or pose.
  const b=send(22,"b2_spirit",112), f=send(23,"f35",123), wing=send(24,"f35",124);
  for(let i=0;i<90;i++){
    tick(1/60);
    if([b,f,wing].every(r=>r.carVis?.userData.unitId))break;
  }
  assert.deepEqual([b,f,wing].map(r=>r.carVis.userData.unitId),["b2_spirit","f35","f35"]);
  assert.notEqual(f.carVis,wing.carVis);
  assert.notEqual(f.carVis.userData.unitVeh,wing.carVis.userData.unitVeh);
  const old=f.carVis;
  send(23,"b2_spirit",225);tick(1/60);
  assert.equal(old.parent,null);
  for(const id of [22,23,24]){leave({id});N.players.delete(id);}
  tick(1/60);
  assert.equal(root.children.length,0);
}
assert.deepEqual(G.errors,[]);
G.print(JSON.stringify(result,null,2));

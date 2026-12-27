// Jet in level flight. Vary work between the physics sample and packet send,
// keeping both the speed and network transit fixed. No browser or relay.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import rooms from "../src/net/rooms.js";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
function pilot(type="b2_spirit") {
  let now=0;
  const ticks=new Map(),on=(order,fn)=>ticks.set(order,fn);
  const pos=new THREE.Vector3(0,500,0),group=new THREE.Group();
  group.userData.unitId=type;
  const player={pos,hp:100,_aircraft:{group,pos,speed:232}};
  const C={player,game:{mode:"city",state:"playing"},onAlways:on,onUpdate:on,
    city:{arena:{root:new THREE.Group()}},airframes:{rig:()=>null},
    milModels:{has:()=>true,build:()=>({group:new THREE.Group()})}};
  const ctx=vm.createContext({window:{CBZ:C},THREE,performance:{now:()=>now},
    document:{addEventListener(){}},setTimeout(){},addEventListener(){},console});
  for(const file of ["net","netactors"])
    vm.runInContext(readFileSync(new URL("../src/net/"+file+".js",import.meta.url),"utf8"),ctx);
  const net=C.net,packets=[];
  Object.assign(net,{active:true,id:1,hostId:1,sendEv(){},send(m){
    const bytes=rooms.packState(JSON.stringify(m),true);
    assert.ok(bytes,"compact state including integer timestamp");
    const state=JSON.parse(rooms.unpackState(bytes));
    assert.equal(state.n,m.n);
    packets.push({...state,id:2});
  }});
  net.players.set(2,{name:"Pilot"});net.tune.hz=30;
  return {C,net,packets,clock(t){now=t;},
    send(frame,t,z){now=t;C.now=frame;pos.z=z;C.wallDt=1/30;ticks.get(52.1)(1/30);},
    draw(t){now=t;C.wallDt=1/60;ticks.get(.02)?.();ticks.get(46.2)(1/60);
      return C.netRemoteActor(2)?.carVis?.position.z;}};
}
function run(type,work,timed) {
  const local=pilot(type),peer=pilot(),arrival=[],errors=[];
  const transit=45,step=232/60;
  for(let i=0;i<301;i++){
    const frame=1000+i*1000/30,post=frame+work[i%work.length];
    local.send(frame,post,i*step*2);
    arrival.push(post+transit);
  }
  assert.equal(local.packets.length,301);
  let j=0,previous,next=1300;
  for(let i=0;i<600;i++){
    const t=1000+i*1000/60;
    while(arrival[j]<=t){
      peer.clock(arrival[j]);peer.net._handlers.state[0](local.packets[j]);
      if(timed&&arrival[j]>=next){
        peer.net._evHandlers.airtime[0]({id:2,to:1,d:transit});next=arrival[j]+1800;
      }
      j++;
    }
    const z=peer.draw(t);
    if(t>=2000)errors.push(Math.abs(z-previous-step));
    previous=z;
  }
  const worst=Math.max(...errors);
  console.log(type,{timed,peakWork:Math.max(...work),worstStepError:worst});
  assert.ok(worst<.08,"remote movement must stay within integer timestamp and cm position precision");
}
for(const timed of [true,false]){
  run("b2_spirit",[2,11,4,3,14,2,10,2,2,7],timed);
  run("f35",[2,20,5,2,30,4,15,7],timed);
}

// One clock for everything he says: the beat of the picture he was moved in. The wall
// clock still controls idle heartbeats, and stands in when that beat is missing or stale.
const {C,packets,send}=pilot(),plane=C.player._aircraft;
send(101.6,118,1);
send(101.6,150,2);  // repeated physics time
send(101.6,150,3);  // repeated wall time too
send(undefined,201,4);
send(7000,235,5);   // synthetic clock ahead of the wire
send(244,500,6);    // newer than the last packet, but stale
C.game.state="paused";
send(244,749,6);
assert.equal(packets.length,6);
send(244,750,6);
C.game.state="playing";
C.player._aircraft=null;
send(765,790,7);
C.player._aircraft=plane;
send(780,812,8);    // never rewind from a foot pose
send(822.6,850,9);
C.player._aircraft=null;C.player.driving=true;
C.net.carModel=m=>m.name;C.net.carPaint=()=>0;
C.player._vehicle={pos:C.player.pos,model:{name:"Bison Vista"},heading:0,v:20};
send(855,880,10);
assert.ok(packets.at(-1).car);
assert.deepEqual(packets.map(m=>m.n),[102,150,151,201,235,500,750,765,780,823,855]);

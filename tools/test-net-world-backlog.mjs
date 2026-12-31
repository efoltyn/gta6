// Drive the guest callbacks and real tracks before rendering. No WebGL or peer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = name => readFileSync(new URL("../src/net/"+name+".js",import.meta.url),"utf8");
const flag = process.argv.indexOf("--before");
class Vec { set(x,y,z){Object.assign(this,{x,y,z});return this;} }
class Group { position=new Vec();rotation={};visible=true;userData={}; }
function run(src,gap=405) {
  let now=100,built=0,removed=0,falls=0;
  const tick=new Map(), root={add(g){g.parent=this;},remove(g){removed++;g.parent=null;}};
  const CBZ={game:{mode:"city",state:"playing",wanted:0},player:{pos:{x:0,y:0,z:0}},
    city:{arena:{root}},onAlways:(n,f)=>tick.set(n,f),cardUp:true,deviceClass:"phone",
    makeCharacter(){built++;return {group:new Group()};}, cityMaterializeCar(){},
    cityRagdollNet(p){falls++; p._ragSlot=0;return true;}};
  const socket={};
  const ctx=vm.createContext({WebSocket:function(){return socket;},location:{protocol:"http:",host:"local"},window:{CBZ,addEventListener(){}},addEventListener(){},setTimeout(){},setInterval(){},console,performance:{now:()=>now},
    THREE:{Group,Vector3:Vec,Matrix4:Vec,Quaternion:Vec,Color:Vec}});
  vm.runInContext(read("net"),ctx);
  vm.runInContext(src,ctx);
  const n=CBZ.net;
  n.connect({url:"ws://local"}); n.sendEv=()=>{};
  const join = () => socket.onmsgobj({t:"welcome",id:2,hostId:1,players:[]});
  join();
  let latest=0; n.on("world",m=>{latest=m.n;});
  function ev(k,m){for(const f of n._evHandlers[k]||[])f(m);}
  function world(t,pd=[],cr=[],w=2){
    socket.onmsgobj({t:"world",n:t,pd,cp:[],cr,w});
  }
  function draw(){tick.get(46.3)(1/30);}
  const row=(i,hp=100,fl=0,x=i%20)=>[i,x,0,0,0,fl,hp];
  const rows=()=>Array.from({length:160},(_,i)=>row(1+i));
  const cars=()=>Array.from({length:25},(_,i)=>[i+500,30+i,50,0,0]);
  world(100,rows(),cars());draw();
  const first=CBZ.netPuppetByNid(44),car=CBZ.netPuppetCar(504);
  assert(first&&car);
  // The previous idle refresh was lost. The first partial world on
  // return must not discard everyone in the next packet in the backlog.
  for(now=200;now<=4100;now+=100)world(now,[row(1)]);
  now=4100+gap;
  world(4200,[row(1)]);
  const evictions=removed;
  CBZ.cardUp=false;world(4300,rows(),cars());draw();
  const present=CBZ.netPuppetList([]).length;
  CBZ.cardUp=true;draw(); // drain the remaining build queue to count the work
  const kept=first===CBZ.netPuppetByNid(44) && car===CBZ.netPuppetCar(504);
  const builds=built;
  // Newer movement arrived first. Older packet is still current for #2.
  world(4600,[row(1,54,2,3),row(171,42,0,6)],[],4);
  world(4500,[row(1,100,12,4),row(2,36),row(171,90,4,7)],[],1);
  assert.equal(latest,4600);
  draw();
  const p=CBZ.netPuppetByNid(1),pending=CBZ.netPuppetByNid(171);
  const state=[p.hp,p.ko,p.armed,p.ch.handsUp,p.way.last().x,CBZ.netPuppetByNid(2).hp,
    pending.hp,pending.ko,pending.way.last().x,CBZ.game.wanted];
  // Launch before a rig becomes visible, a cancelled launch and an expired launch.
  const rag=nid=>ev("rag",{id:1,nid,p:[0,1,0],d:[0,0,1],at:[5,0,2],sd:71});
  world(4700,[row(172),row(173)]);rag(172);rag(173);
  ev("meta",{gone:[173,4]});
  world(4650,[row(4)]);
  draw();draw();
  assert(!CBZ.netPuppetByNid(4));
  const played=falls;
  rag(174);now+=1001;world(5800,[row(173),row(174)]);draw();
  const stale=falls-played;
  for(let i=0;i<70;i++){now+=100;world(5900+i*100,[row(1)]);}
  assert.equal(CBZ.netPuppetByNid(44),null,"absent entities still expire");
  rag(175);for(const f of n._handlers._offline||[])f({});
  join(); world(150,[row(175)]);draw();
  assert.equal(falls,played,"expired, gone and cleared falls never replay");
  return {gap,evictions,present,builds,kept,state,played,stale};
}
for(const gap of [331,405,5200]){
  if(flag>0)console.log("before",JSON.stringify(run(readFileSync(process.argv[flag+1],"utf8"),gap)));
  const after=run(read("networld"),gap);
  console.log("after",JSON.stringify(after));
  assert.deepEqual(after,{gap,evictions:0,present:160,builds:160,kept:true,state:[54,0,false,true,3,36,42,0,6,4],played:1,stale:0});
}

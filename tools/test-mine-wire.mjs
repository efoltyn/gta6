// Exercise the real join and mineView handlers via an in-process socket.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const frontier=process.argv.includes('--frontier'), phone=process.argv.includes('--phone');
const {CBZ:C,THREE:T}=loadGame({frontier,device:phone?'phone':'desktop'});
const g=C.game, n=C.net, sent=[];
const update=C.always.find(a=>a.order===53.7).fn;
Object.assign(g,{state:'playing',mode:'city',elapsed:1,cityInv:{'Proximity Mine':3}});
Object.assign(C.player,{pos:new T.Vector3(),driving:false,dead:false});
Object.assign(C,{sfx:null,cityCrime:null,worldActors:()=>[],netRemoteList:()=>{}});
C.city.note=()=>{};
globalThis.WebSocket=class {
  readyState=1;
  send(data){const m=JSON.parse(data);if(m.e==='mineView')sent.push(m);}
};
n.connect({url:'ws://fixture.invalid'});
n.active=true;n.id=1;
const receive=m=>n.ws.onmessage({data:JSON.stringify({...m,id:2})});
const views=()=>C.scene.children.filter(o=>o.name==='proximity_mine'&&!o.userData.c4Placed);
const join=()=>receive({t:'join',name:'Peer'});
join();
for (const x of [0,5,8]) assert.ok(C.cityMinePlantAt({stick:'ground',pos:{x,y:.025,z:0},normal:{x:0,y:1,z:0}}));
for(let i=0;i<23;i++){g.elapsed+=.1;update(.1);}
assert.equal(sent.length,6);
sent.splice(0).forEach(receive);
assert.equal(views().length,3);
assert.ok(views().every(o=>o.userData.armed));
receive({t:'leave'});
assert.equal(views().length,0);
g.state='paused';
join();
assert.equal(sent.length,3,'Replay all armed mines immediately while paused');
sent.splice(0).forEach(receive);
assert.deepEqual(views().map(o=>o.position.x).sort(),[0,5,8]);
assert.ok(views().every(o=>o.userData.armed));
g.state='playing';update(.1);
assert.equal(sent.length,0,'Resume must not duplicate stationary mines');
C.cityClearC4();
sent.forEach(receive);
assert.equal(views().length,0);
process.stdout.write(JSON.stringify({phone,frontier,pausedReplay:3,staleProps:0})+'\n');

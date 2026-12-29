// Exercise the same counter card the player gets rather than calling hire().
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes('--frontier');
const {CBZ:C,THREE:T,print,clock}=loadGame({frontier,device:frontier?'phone':'desktop'});
const root=new T.Group(),I=C.interactions, g=C.game;
C.scene.add(root);
Object.assign(g,{mode:'city',state:'playing',cash:5000});
C.city.arena={root,lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
C.cityWorldEnsure();C.player.pos.set(0,0,0);C.citySunHour=()=>12;
const clerk=C.cityMakePed(0,-1,()=>.51,{job:"clerk",armed:false,allowVisibleSpawn:true});
root.add(clerk.group);
const firm={kind:'security',name:'Bayfront Security',building:{shop:{name:'Bayfront Security',kind:'security'}}};
clerk.vendor=firm;clerk.kind='vendor';
const c={kind:'ped',layers:['ped:vendor','ped'],t:clerk,d:1};
const card=()=>I.cardOf(c)?.set||[];
const rows=()=>card().map(o=>[o.id,o.label]);
function choose(id){
  const words=card(), opt=words.find(o=>o.id===id||o.label===id);
  assert(opt,'Missing '+id+' among '+JSON.stringify(rows()));
  opt.fn(); C.now+=250;
}
const details=()=>C.protection.details().filter(d=>d.principal.kind==='player');
C.now=1000;g.cash=5000;
let line='';
C.citySay=(v,text)=>{if(v===clerk)line=text};
for(const hook of C.updaters)if(hook.order===38.5)hook.fn(1/60);
choose('Hire guard');
assert.equal(card().length,3);
choose('detail-1');assert.ok(line.includes('$18'),line);
choose('detail-decline');assert.equal(g.cash,5000);
choose('Hire guard');choose('detail-1');choose('detail-accept');
const det=details()[0];
assert.equal(det.memberCount,1);assert.equal(det.fundingSource,'wallet');assert.equal(det.gearTier,1);
assert.equal(g.cash,5000-Math.round(550*(1-(C.cityWealth.tierPerk('bodyguardDisc')||0))));
choose('Hire guard');assert.equal(card().length,2);choose('detail-1');assert.ok(line.includes('$36'));
choose('detail-accept');assert.equal(det.memberCount,2);
g.cash=0;choose('Hire guard');choose('detail-1');choose('detail-accept');
assert.equal(det.memberCount,2);assert.equal(g.cash,0);
const sheriff={vendor:{kind:'security',name:'Sheriff',building:{shop:{name:'Sheriff',kind:'security'}}}};
assert(!C.cityCounterRows(sheriff).some(r=>r.id==='hire-detail'));
// Embody both licensed guards offstage, approach the same counter and
// check the real roster, without replacing the detail lookup.
C.camera.position.set(0,2,0);C.camera.lookAt(0,1,-3);
const n=C.protection.spawnMembers(det,C.city.arena,0,600,()=>.5);
assert.equal(n,2);
C.player.pos.z=599;C.now+=800;
clock.skew+=800;  // the nearby roster refreshes twice per second
assert(C.cityOrders2.hasSecurity());
assert(det.memberPedRefs.every(q=>q._protUnit===det.id&&q.armed));
C.net ||= {};C.net.noSim=()=>true;C.now+=800;
assert(!C.cityCounterRows(clerk).some(r=>r.id==='hire-detail'));
print('PASS',frontier?'Frontier':'Gang City','two paid guards, disclosure, decline, tier, insufficient cash and sheriff');

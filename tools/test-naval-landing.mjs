// Run the ship, cargo, city damage and naval controllers together. --world uses actual waterfront.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has=k=>process.argv.includes('--'+k);
const phone=has('phone'),frontier=has('frontier'),defend=has('defend');
let seed=47;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const G=loadGame({device:phone?'phone':'desktop',frontier,search:'seed=90210'});
const {CBZ:C,THREE:T}=G;
const P=C.player,g=C.game,N=C.navalLanding;
Object.assign(g,{mode:'city',cityOrigin:'exec',cityOriginPicked:true,state:'playing'});
C.loopHold=true;C.studio||={};C.studio.root='src/';
const pending=C.milModels.load(['m1_abrams']);
for(let i=0;i<130&&!C.milModels.has('m1_abrams');i++)await G.play(1);
await pending;
let ship;
if(has('world')){
 C.city.build();g.state='playing';C.spawnCityTraffic(0);
 ship=C.cityBerth.byId('naval-cutter').occupant;
}else{
 const root=new T.Group();C.scene.add(root);
 C.city.arena={root,xLines:[],zLines:[],roads:[],lots:[],shopLots:[],minX:-500,maxX:500,minZ:-500,maxZ:500,groundHeightAt:()=>0};
 Object.assign(C,{vehicleRoot:()=>root,cityWaterAt:(x,z)=>z<0,citySeaBedDepth:()=>20,citySeaHeightAt:()=>0,floorAt:()=>0,builtTopAt:()=>-Infinity});
 C.cityWorldEnsure();
 ship=C.citySpawnNaval('cutter',40,-32,-Math.PI/2);
}
assert(ship && N);
C.cityWakeCar(ship);P.pos.copy(ship.pos);P.driving=ship.player=true;P._vehicle=ship;P.dead=false;
const notes=[];C.city.note=s=>notes.push(s);
const step=(n,key)=>C.updaters.find(a=>a.order===n && String(a.fn).includes(key)).fn;
const ticks=[step(9.4,'tickRamp'),step(9.5,'activeMode'),step(12.68,'rollOff'),N.step,step(12.7,'H.vehicles'),
 ...(has('waves')?[step(37,'knockable'),step(38.5,'hullSeakeep')]:[]),step(38.8,'nMarine'),step(38.81,'syncMounted')];
const dt=1/(phone?30:60);
if(frontier&&has('ports')){
 const F=C.frontier,layout=F.layoutOf;let planned=0;
 F.layoutOf=i=>{planned++;return layout(i);};
 const ports=F.havens();F.layoutOf=layout;
 assert.equal(planned,0,"Harbour lookup synchronously planned distant streets");
 assert(ports.length>0);
 for(const p of ports){
  const d=layout(p.town).def;
  assert.equal(d,F.townDefinition(p.town));
  assert.equal(p.piers.length,d.piers?.length||0);
 }
}
const startPin=C.fullMap?.setWaypoint?.(12,14,"Home",{exact:true});
assert(N.offer(ship));const t0=performance.now();assert(N.begin(ship,defend),'No safe shore');
G.print('course',N.state().r,(performance.now()-t0).toFixed(1),'ms');
const phases=[],times=[],q=N.state(),drawn=new Set();
let peakDraws=0,unloadMs=0;
for(let n=0;n<115/dt;n++){
 g.elapsed+=dt;C.now+=dt*1000;
 if(q.phase!==phases.at(-1)){
  phases.push(q.phase);
  G.print(n*dt,q.phase,'health',q.lander?.engineHp,q.escort?.engineHp,q.guard?.engineHp,'troops',q.team.length,q.beach.length,'hits',q.hits);
 }
 if(q.phase==='done')break;
 const support=!defend && q.phase==='land';
 const goal=defend?q.lander:support?q.beach.find(a=>!a.dead&&!a.ko&&a.hp>0):q.guard;
 if(goal && (q.phase==='crossing'||support) && !goal.dead){
  C.camera.position.copy(ship.pos);C.camera.position.y+=6;
  C.camera.lookAt(goal.pos.x,goal.pos.y+1,goal.pos.z);
  C.camera.updateMatrixWorld(true);
  if(Math.abs(n*dt-1)<dt*2 || (support && q.t<.05))ship.heading=ship.group.rotation.y=Math.atan2(goal.pos.x-ship.pos.x,goal.pos.z-ship.pos.z);
  if(!has('passive'))C.cityNavalTrigger(true);
 }else C.cityNavalTrigger(false);
 // Let the actual queued wardrobe steps run on the same frame budget as the game.
 if(has("dress")){
  const start=performance.now();
  do {
   const job=q.revealing.find(a=>a._tailorJ&&!a._tailorJ.done)?._tailorJ;
   if(!job)break;
   const part=job.it.next();if(part.done)job.done=true;
  } while(performance.now()-start<5);
  if(performance.now()-start>16)G.print("tailor",n,(performance.now()-start).toFixed(1));
  if(q.phase==="crossing" && q.t>12 && n%30===0){
   for(const a of q.team.concat(q.beach)){
    const hw=a.char._hw;
    assert(a.char._combatKit && hw?.active===hw?.layers.armor && hw?.layers.outfit?.kind==="milcap","Soldier missing issued helmet or reserve cap");
   }
  }
 }
 const t=performance.now();for(const tick of ticks)tick(dt);times.push(performance.now()-t);if(times.at(-1)>16)G.print('slow',q.phase,n,q.step,times.at(-1).toFixed(1));
 if(q.phase==="unload")unloadMs=Math.max(unloadMs,times.at(-1));
 const before=drawn.size;
 for(const a of q.beach)if(a._weaponProp?.visible)drawn.add(a);
 peakDraws=Math.max(peakDraws,drawn.size-before);
}
G.print({firstDraws:drawn.size,peakDraws,unloadMs});
times.sort((a,b)=>a-b);
G.print({notes,team:q.team.map(p=>p.hp),beach:q.beach.map(p=>p.hp),result:N.result(),p95:times[Math.floor(times.length*.95)],max:times.at(-1)});
assert(phases.includes('crossing'));assert(N.result());
if(!has('passive')){
 if(defend){assert.equal(N.result().winner,'shore');assert(!N.result().landed);}
 else {
  assert(N.result().landed);assert(q.tank&&!q.tank._heldBy);
  if(!has("world")){
   assert(drawn.size>0,"Shore defenders never drew a weapon");
   assert(peakDraws<=2,"Shore defenders drew together on the same tick");
  }
  assert.equal(N.result().phase,'land');
  assert(['landing','shore'].includes(N.result().winner));
  assert(q.team.concat(q.beach).some(a=>a.hp<110),'Opposing squads must exchange live fire');
 }
}
if(startPin)assert.equal(C.fullMap.waypoint('city')?.label,'Home');
for(let n=0;n<24/dt;n++)for(const tick of ticks)tick(dt);
assert.equal(N.state(),null);
assert(!C.cityMilitaryVehicles.includes(q.tank));assert(!C.cityCars.some(b=>b._navalMission&&!b.dead&&!b._reap));
G.print('complete',frontier,phone,defend);

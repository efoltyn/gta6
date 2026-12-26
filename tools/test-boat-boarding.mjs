// node tools/test-boat-boarding.mjs [--desktop] [--frontier]
// A level open sea, production hulls, swim solver, moving platforms and helm zone.
// Drive the actual touch verb or desktop Space edge. Use synthetic hull movement
// to control translation, pitch, yaw and roll during every boarding attempt.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const device=process.argv.includes('--desktop')?'desktop':'phone';
const frontier=process.argv.includes('--frontier');
const G=loadGame({device,frontier}),C=G.CBZ,T=G.THREE,R=C.marineHulls,P=C.player;
const root=new T.Group(), dt=1/40,results=[],failures=[];
C.scene.add(root);
Object.assign(C.game,{mode:'city',state:'playing',elapsed:0});
C.city.arena={root,minX:-20,maxX:20,minZ:-20,maxZ:20,roads:[],lots:[]};
C.city.note=()=>{};
Object.assign(C,{cityWaterAt:()=>true,citySeaHeightAt:()=>0,cityWaterDepthAt:()=>60,
  waterSample:(x,z,o)=>Object.assign(o,{y:0}),floorAt:()=>0,waterHit:null,waterField:{isSurfaceWater:()=>true,shoreAt:()=>-120},
  hullAfloat:()=>true,vehicleInWorld:()=>true,keys:{},now:5000});
C.cityCars.length=0;
const tick=n=>C.updaters.find(u=>u.order===n&&(n!==9.4||u.fn.toString().includes("deckScanT"))).fn(dt);
tick(37.36);
const zone=C.boatHelmZone, wheel=zone.options[0];
const space=G.listeners.find(([type,fn])=>type==='keydown'&&fn.toString().includes('climbVerb'))?.[1];
const press=()=>device==='phone'?C.citySwimClimbOut():space({key:' '});
let entries=0,aborts=0;
C.cityEnterVehicle=c=>{entries++;P.driving=true;P._vehicle=c;};
C.cityExitVehicle=()=>{P.driving=false;P._vehicle=null};
for (const row of R.listAll()){
  const key=row.key, group=R.build(key), spec=row.spec;
  const boat={group,detailStyle:key,pos:group.position,heading:1.12,v:1.4,_hullSpec:spec,
    _stab:{wet:true},owned:true,model:{body:'boat',detailStyle:key,name:key}};
  group.position.set(400,0,600);group.rotation.order='YXZ';group.rotation.y=boat.heading;
  root.add(group);C.cityCars.push(boat);
  C.now+=2000;
  P.pos.set(400,0,600);P.vy=0;P.dead=false;P.driving=false;
  C._matrixOwnStamp=(C._matrixOwnStamp||0)+1;
  tick(9.4);tick(9.5);
  const rig=boat._deckRig;
  function frame(){
    C.now+=dt*1000;C.game.elapsed+=dt;C._matrixOwnStamp++;
    tick(9.4);tick(9.5);tick(9.9);
    const t=C.game.elapsed;
    boat.heading+=dt*.04;
    group.position.x+=Math.sin(boat.heading)*boat.v*dt;
    group.position.z+=Math.cos(boat.heading)*boat.v*dt;
    group.position.y=.04*Math.sin(t*2);
    group.rotation.set(.004*Math.sin(t),boat.heading,.012*Math.cos(t*2),'YXZ');
    tick(38.8);tick(45.8);
  }
  try{
    assert(rig?.active,'missing physical deck');
    const startZ=Math.min(-spec.loa/2,...rig.decks().filter(d=>!d.off&&d.top<1.9).map(d=>d.z-d.hd))-.55;
    const start=()=>{
      rig.worldOf(key==='freighter'?-11.9:0,0,key==='freighter'?-45.3:startZ,P.pos);
      P.grounded=false;
      assert(C.citySwimBegin({y:-1.45}));
      frame();
      assert.equal(C.citySwimState().climbVerb,'Climb aboard');
      assert.equal(zone.find(P.pos.x,P.pos.z),null);
      press();frame();
      assert(P._swim&&C.citySwimming(),'instant warp to deck');
      assert(!C.citySwimState().climb,'unconsumed action');
    };
    if(key==='yacht'||key==='jetski'){
      start();frame();C.keys.control=true;frame();C.keys.control=false;
      for(let i=0;i<52;i++)frame();
      assert(P._swim,'failed to let go');aborts++;
    }
    boat.npcDriver={alive:true};
    start();
    let frames=0;
    while(C.citySwimming()&&frames<270){frame();frames++}
    assert(frames>=20&&frames<270,'duration '+frames);
    assert(!P.driving&&P.grounded&&!P._swim&&boat.npcDriver.alive,'lost player or displaced driver');
    assert(rig.contains(P.pos.x,P.pos.y,P.pos.z),'missed moving deck');
    const a=rig.localOf(P.pos.x,P.pos.y,P.pos.z,{});
    for(let i=0;i<24;i++)frame();
    const b=rig.localOf(P.pos.x,P.pos.y,P.pos.z,{});
    assert(!P._swim&&C.movingPlatformRiding()===rig,'not kept on deck');
    const slide=Math.hypot(a.x-b.x,a.z-b.z);
    assert(slide<.02,'deck slide '+slide);
    boat.npcDriver=null;
    P._vehicle=boat;P.driving=true;
    assert(C.boatStandUp(boat),'stand up');
    const near=()=>zone.find(P.pos.x,P.pos.z);
    const card=near();
    assert(card?.car===boat&&!card.transfer,'helm inaccessible');
    boat.npcDriver={alive:true};
    assert(!near(),'offered occupied wheel');
    wheel.onSelect(card);
    assert(!P.driving,'stale card hijacked driver');
    boat.npcDriver=null;
    const remote={kind:"remote",ref:{}};
    assert(C.carSeats.claim(boat,"driver",remote));
    wheel.onSelect(card);assert(!P.driving&&!near(),'remote driver displaced');
    assert.equal(C.carSeats.occupant(boat,"driver"),remote);
    C.carSeats.release(boat,"driver");
    P.pos.x+=6;wheel.onSelect(card);P.pos.x-=6;
    assert(!P.driving,'stale card from out of reach');
    wheel.onSelect(card);assert(P.driving&&P._vehicle===boat,'could not choose helm');
    C.cityExitVehicle();
    results.push({key,frames,slide:+slide.toFixed(5)});
  }catch(e){
    failures.push([key,e.stack?.split('\n').slice(0,5)]);
  }finally{
    C.keys.control=false;
    C.cityCars.length=0;root.remove(group);tick(9.4);
    if(rig?.active)failures.push([key,'orphan rig']);
  }
}
G.print(JSON.stringify({device,frontier,entries,aborts,results,failures},null,2));
assert.equal(failures.length,0);
assert.equal(entries,22);assert.equal(aborts,2);

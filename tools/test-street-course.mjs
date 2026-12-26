// Run in Node. --desktop for 60 Hz, --frontier for Frontier, --world to
// exercise the generated roads + spawned traffic instead of the flat rig.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"), device=process.argv.includes("--desktop")?"desktop":"phone";
const world=process.argv.includes("--world"), dt=device==="phone"?1/30:1/60;
const model=process.argv.find(x=>x.startsWith("--model="))?.slice(8) || "Voltra Ion";
const {CBZ:C,THREE:T,print}=loadGame({device,frontier,search:"seed=90210"});
const P=C.player, g=C.game, S=C.streetCourse;
Object.assign(g,{mode:"city",cityOrigin:"exec",cityOriginPicked:true});
const tick=(order,mark)=>C.updaters.find(u=>u.order===order && String(u.fn).includes(mark)).fn;
const ai=tick(37,"activeCars"), player=tick(11,"carDynamics");
function advance() { C.now+=dt*1000; g.elapsed+=dt; }
function stop(q) {
  const c=q.rival, before=c.pos.clone(), heading=c.heading;
  S.stop(q); S.stop(q);
  assert(!c._streetCourse && !c._routeDrive && c.driver===q.driver && c.ai);
  assert.equal(c.pos.distanceTo(before),0);
  assert.equal(c.heading,heading);
}

if (world) {
  C.city.build(); g.state="playing"; C.spawnCityTraffic(80);
  const cars=C.cityCars.filter(c=>c.ai && c.road);
  const options=[];
  for(const c of cars) {
    const p={pos:c.pos.clone(),heading:c.heading,v:0,dims:c.dims,player:true};
    p.pos.x+=Math.sin(c.heading)*16; p.pos.z+=Math.cos(c.heading)*16;
    const q=S.plan(p,c); if(q) options.push(q);
  }
  const q=options.sort((a,b)=>b.distance-a.distance)[0];
  assert(q && q.distance>=200);
  const c=q.rival, start=c.pos.clone();
  C.cityWakeCar(c);
  const car=C.citySpawnOwnedCar(q.player.pos.x,q.player.pos.z,"Bison Vista");
  C.cityWakeCar(car);
  Object.assign(car,{heading:c.heading,player:true,ai:false,v:0});
  q.player=car;
  P.pos.copy(car.pos); C.camera.position.copy(car.pos); C.camera.position.y+=2;
  assert(S.start(q));
  let aligned=null;
  for(let i=0;i<40/dt&&!q.winner;i++){
    advance();
    C.cityStepRouteDrive(c,dt,C.city.arena);
    S.step(q,dt,aligned!==null && i*dt>=aligned+3);
    if(q.aligned && aligned===null) aligned=i*dt;
  }
  print({device,frontier,world,segments:C.city.arena.roads.length,cars:cars.length,eligible:options.length,
    model:c.model.name,start:start.toArray(),finish:q.finish,aligned,time:q.rivalTime,metres:q.distance,v:c.v,reason:q.reason});
  assert(aligned<7 && q.winner==="rival" && q.reason==="finish");
  stop(q);
} else {
  const root=new T.Group();
  C.scene.add(root);
  const road=(vertical,lanes)=>({vertical,x:vertical?0:-2000,z:vertical?0:-2000,w:lanes===1?11:20,
    len:2000,laneW:3.6,lanesPerDir:lanes,grid:true});
  const A=road(true,1), B=road(false,2);
  C.city.arena={root,minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,xLines:[0],zLines:[-2000],lots:[],shopLots:[],
    roads:[A,B],intersections:[],ROAD:11,nearestIntersection:()=>null,groundHeightAt:()=>0};
  Object.assign(C,{vehicleRoot:()=>root,cityWaterAt:()=>false,groundAt:()=>0,floorAt:()=>0,builtTopAt:()=>-Infinity,
    cityMenuOpen:false,touchMode:device==="phone"});
  Object.assign(g,{state:"playing",cityInv:{},wanted:0,cash:2000,elapsed:1,cityGarage:[]});
  Object.assign(P,{hp:100,dead:false,driving:false}); P.pos.set(-1.8,0,0);
  C.cityWorldEnsure();
  C.city.playerActor={isPlayer:true,pos:P.pos};
  const p=C.citySpawnOwnedCar(-1.8,0,model), c=C.cityMakeCar(-1.8,-16,0,true,C.cityEcon.carByName(model),.7);
  C.cityWakeCar(p); C.cityWakeCar(c);
  assert(C.cityEnterVehicle(p,{instant:true}));
  function reset(r=A,d=1,gap=16,rolling=0) {
    const lane=C.roadLaneCenter(r,d,0), raw=gap?lane:C.roadLaneCenter(r,-d,0);
    const heading=r.vertical?(d<0?Math.PI:0):d*Math.PI/2;
    for(const car of [c,p]){
      const val=car===c?raw:lane, s=car===c?-d*gap:0, v=car===c&&gap?9:rolling;
      car.pos.set(r.x+(r.vertical?val:s),0,r.z+(r.vertical?s:val));
      Object.assign(car,{heading,v,vx:v*Math.sin(heading),vz:v*Math.cos(heading),road:r,lane:val,dirSign:d,vertical:r.vertical,
        baseV:15,_dyn:null,_yawRate:0,_dynLast:null});
    }
    P.pos.copy(p.pos); C.camera.position.copy(p.pos); C.camera.position.y+=2;
  }
  const runs=[];
  for(const [r,d,rolling] of [[A,1,0],[A,-1,4],[B,1,8],[B,-1,0]]) {
    reset(r,d,16,rolling);
    const q=S.plan(p,c);
    assert(q&&!q.aligned && S.start(q) && !S.start(q));
    let min=Infinity,t=null;
    for(let i=0;i<17/dt;i++) {
      advance();
      p.pos.x+=p.vx*dt; p.pos.z+=p.vz*dt; P.pos.copy(p.pos);
      const was=c.pos.clone();
      ai(dt); S.step(q,dt,false);
      assert(!q.winner && !q.green && !c.wreckT);
      assert(c.pos.distanceTo(was)<(Math.abs(c.v)+1)*dt+.25);
      const along=Math.abs((c.pos.x-p.pos.x)*q.fx+(c.pos.z-p.pos.z)*q.fz);
      const side=Math.abs((c.pos.x-p.pos.x)*q.fz-(c.pos.z-p.pos.z)*q.fx);
      const lateral=(p.dims.width+c.dims.width)/2+Math.abs(Math.sin(c.heading-p.heading))*c.dims.length/2;
      min=Math.min(min,Math.max(side-lateral,along-(p.dims.length+c.dims.length)/2));
      if(q.aligned && t===null) t=i*dt;
      if(t!==null && i*dt>=t+10) break;
    }
    assert(q.aligned && t!==null && t<7 && min>.03,`unsafe or late approach: ${t}, ${min}`);
    assert(Math.abs(p.v-c.v)<.15);
    runs.push([q.fx,q.fz,rolling,+t.toFixed(2),+min.toFixed(2)]);
    stop(q);
    assert(Math.sign(c.lane)===Math.sign(C.roadLaneCenter(r,d,0)));
  }
  reset();
  const blocker={pos:new T.Vector3(1.8,0,32),heading:Math.PI,v:10};
  C.cityCars.push(blocker); assert(!S.plan(p,c),"oncoming traffic"); C.cityCars.pop();
  c.pos.z=-9; assert(!S.plan(p,c),"no space to pull around");
  reset(); A.median=true; assert(!S.plan(p,c),"divided"); A.median=false;
  c.pos.z=926; p.pos.z=942; assert(!S.plan(p,c),"dead end");
  reset(); c.heading=Math.PI; assert(!S.plan(p,c),"oncoming rival");
  reset(); c._streetHandover=true; assert(!S.plan(p,c),"already surrendering"); c._streetHandover=null;
  reset(); const cut=C.roadPointOpen;
  C.roadPointOpen=(x,z)=>z<65; assert(!S.plan(p,c),"closed stretch"); C.roadPointOpen=cut;
  function green() {
    reset(A,1,0);
    const q=S.plan(p,c); assert(q && q.aligned && S.start(q));
    S.step(q,dt,true); assert(q.green); return q;
  }
  let q=green(); p.pos.z=q.distance+1; S.step(q,dt,true);
  assert(q.winner==="rival" && q.reason==="course","teleport"); stop(q);
  q=green(); p.pos.x=-8; for(let i=0;i<1/dt;i++) S.step(q,dt,true);
  assert(q.winner==="rival" && q.reason==="course","off road"); stop(q);
  q=green(); const replacement=C.cityRouteDrive(c,{mode:"goto",goalX:0,goalZ:80});
  S.step(q,dt,true); S.stop(q); assert(c._routeDrive===replacement && !c._streetCourse,"new job survives");
  C.cityClearRouteDrive(c,false);
  for(const offset of [0,.014]) {
    q=green(); p.v=c.v=q.distance/16.013; // Both noses cross within the same 30 or 60 Hz tick.
    for(let i=0;i<25/dt&&!q.winner;i++) {
      p.pos.z+=dt*p.v; c.pos.z+=dt*(c.v+offset);
      S.step(q,dt,true);
    }
    assert.equal(q.winner,offset?"rival":"draw","sub-frame stripe");
    assert(Math.abs(q.playerTime-16.013)<1e-6);
    stop(q);
  }
  const results=[];
  for (const delay of [0,.9,-1]) {
    q=green();
    if(delay<0) { q.pace=1; q.reaction=0; }
    for(let i=0;i<36/dt&&!q.winner;i++) {
      C.keys.w=q.elapsed>=delay;
      advance(); player(dt); ai(dt); S.step(q,dt,true);
    }
    C.keys.w=false;
    results.push({delay,winner:q.winner,time:+q.elapsed.toFixed(3),lead:+(q.playerM-q.rivalM).toFixed(3),speed:p.v,opponent:c.v});
    assert.equal(q.reason,"finish");
    if (delay<0) {
      assert(Math.abs(q.playerM-q.rivalM)<1,"same throttle, same distance");
      assert(Math.abs(p.v-c.v)<.15,"same throttle, same speed");
    } else assert.equal(q.winner,delay>0?"rival":"player");
    stop(q);
  }
  // A stopped car encountered after the lights must not be removed, phased
  // through, or clipped by the back of the passing racer as it returns.
  q=green();
  const parked=C.cityMakeCar(1.8,87,0,true,C.cityEcon.carByName("Bison Vista"),.4);
  C.cityWakeCar(parked);
  Object.assign(parked,{road:A,ai:false,abandoned:true,v:0,parked:true});
  let clearance=Infinity;
  for(let i=0;i<32/dt&&!q.winner;i++) {
    advance(); ai(dt); S.step(q,dt,true);
    if(Math.abs(c.pos.z-parked.pos.z)<=(c.dims.length+parked.dims.length)/2) {
      const gap=Math.abs(c.pos.x-parked.pos.x)-(c.dims.width+parked.dims.width)/2-Math.abs(Math.sin(c.heading))*c.dims.length/2;
      clearance=Math.min(clearance,gap);
    }
  }
  assert(q.winner==="rival" && q.reason==="finish" && clearance>0 && clearance<5,`clearance ${clearance}`);
  assert.equal(parked.pos.z,87);
  stop(q);
  print({device,frontier,world,model,runs,results,clearance});
}
print("PASS");

// The five marked bays at Precinct 13 are a reserve, not spawn points for
// individual calls. A car keeps its fleet number when it leaves the yard.
(function(C){
  "use strict";
  const g=C.game;
  let arena=null, slots=[],patrol=[],clock=0;
  const usable=c=>c&&!c.dead&&!c._exploded&&!c._onFire&&!c._smoking&&!c.player&&!c.stolen&&!c.owned&&
    !c._reap&&(c.crumple||0)<.4&&C.cityCars?.includes(c);
  function bind(){
    const A=C.city?.arena;
    if(A===arena)return;
    arena=A;clock=0;patrol=[];
    const bays=C.cityPrecinctSite?.()?.yard?.bays||[];
    slots=bays.map((bay,i)=>({bay,van:i===bays.length-1,id:"police:13:bay:"+i,car:null}));
  }
  function exists(){
    if(g.mode!=="city"||!C.cityAddParkedCar||C.net?.noSim?.())return false;
    bind();return !!(arena&&slots.length);
  }
  function mark(c,id){
    c._fleetId=id;c.police=true;c._cruiser=true;
    c._lawOrigin=C.landAt?.(c.pos.x,c.pos.z)||"republic";
    return c;
  }
  const ready=q=>usable(q.car)&&q.car._propParked&&!q.car._unitResp&&!q.car._crewIn&&
    Math.hypot(q.car.pos.x-q.bay.x,q.car.pos.z-q.bay.z)<4;
  function park(q){
    if(!q||q.car)return;
    const b=q.bay;
    if(C.cityCars?.some(c=>c.pos&&!c.dead&&Math.hypot(c.pos.x-b.x,c.pos.z-b.z)<3.2))return;
    const car=C.cityAddParkedCar(b.x,b.z,b.heading,{model:q.van?C.citySwatModel():C.cityCruiserModel()});
    if(!car)return;
    q.car=mark(car,q.id);
    const dress=()=>{C.cityMarkCruiser(car);if(car._rbBar)C.emergencyKit?.dark?.(car._rbBar);};
    if(C.cityWhenCarBuilt)C.cityWhenCarBuilt(car,dress);else dress();
  }
  function take(van,x,z){
    if(!exists())return null;
    const dest=C.landAt?.(x,z);
    let q;
    for (const s of slots) {
      if (s.van!==van||!ready(s)||(dest&&s.car._lawOrigin!==dest))continue;
      if(C.carBomb?.start(s.car))continue;
      (C.cityDispatchCar || C.cityWakeCar)?.(s.car);
      q=s;break;
    }
    if(!q)return null;
    const c=q.car;

    c.ai=true;c.abandoned=false;c._propParked=false;
    c._parkX=c._parkZ=c._parkH=null;c._crewIn=true;
    if(!van)C.carOccupancyReseat?.(c);
    c.baseV=14;c.v=0;c.road=null;
    return c;
  }
  // Release through the open (+z) side before asking the street router.
  // The first turn from a bay into a perpendicular street used to put a
  // police vehicle straight into the neighbouring parked unit.
  function route(c,x,z,top=19){
    const q=slots.find(s=>s.car===c);
    const exit=C.cityPrecinctSite?.()?.kerb+3;
    const leaving=q&&c.pos.z<exit&&Math.abs(c.pos.x-q.bay.x)<5;
    const goalX=leaving?q.bay.x:x,goalZ=leaving?exit+8:z;
    let route;
    // A call on the precinct's own street must not snap to an opposite
    // one-way lane behind the car. Lead into the near lane at the kerb.
    const front=q&&!leaving&&Math.abs(c.pos.z-exit)<2&&Math.abs(z-exit-8)<6&&Math.abs(x-c.pos.x)<95;
    if((leaving||front)&&C.roadGraph?.path){
      const pts=[{x:c.pos.x,z:c.pos.z}];
      if(front&&Math.abs(x-c.pos.x)>12)pts.push({x:c.pos.x,z:exit+8});
      pts.push({x:goalX,z:goalZ});
      const P=C.roadGraph.path(pts,pts.map(()=>7),null);
      route={P,capC:P.caps(11,6,6,1),kind:"road",tx:goalX,tz:goalZ,at:C.now||0,ver:0};
    }
    c._routeDrive=null;
    C.cityRouteDrive?.(c,{route,mode:"goto",goalX,goalZ,topV:leaving?11:top,
      offRoadTopV:leaving?10:6,allowOffRoad:!!leaving,stopDist:leaving?1:5,
      heed:false,passThrough:!!leaving});
    c._yardExit=leaving?exit:null;
  }
  function tick(dt){
    if(g.state!=="playing"||!exists())return;
    for(const q of slots){
      const c=q.car;
      if(c?._yardExit==null||c.pos.z<c._yardExit||!usable(c))continue;
      c._yardExit=null;
      const goal=c._unitResp?.call||c._swatVan&&{x:c.destX,z:c.destZ};
      if(goal)route(c,goal.x,goal.z);
    }
    if((clock-=dt)>0)return;
    clock=.23;
    park(slots.find(q=>!q.car));
  }
  C.onUpdate(34.94,tick);
  C.responseFleet={exists,take,route,
    patrolRoom(n){return !exists()||patrol.length<n;},
    patrolCar(c){if(exists()){mark(c,"police:13:patrol:"+patrol.length);patrol.push(c);}},
    reset(){slots=[];patrol=[];arena=null;}
  };
  C.cityPoliceFleet=()=>{
    bind();
    return {slots:slots.map(q=>({id:q.id,car:q.car,van:q.van,ready:!!ready(q)})),
      available:slots.filter(q=>!q.van&&ready(q)).length,patrol:patrol.filter(usable),
      lost:slots.filter(q=>q.car&&!usable(q.car)).length+patrol.filter(c=>!usable(c)).length};
  };
  C.cityPoliceDispatch=(x,z,o={})=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return null;
    if(o.alarm&&C.netIncident?.("sensor",x,z))return null;
    const actor=o.actor;
    return C.cityPoliceCall?.({...o,x,z,dispatch:true,last:o.last||(actor?()=>actor.pos:null)})||null;
  };
})(window.CBZ);

/* The law outside Juniper: every drawn town has its sheriff.

   There was one police station in the world, and everybody who answered a call
   walked there from it: three stars in Red Bluff, and the nearest officer was two
   kilometres off, on foot. Now the call is answered from the office nearest to you
   (towns.js `law`), by as many as a small office has, out of its own door. Two
   deputies stand on its step, their cruiser is at the kerb, and one car goes round
   the town. Juniper keeps its precinct, and with it the chief, the helicopter and
   the armoured truck: those come from the city, and take as long as that takes.

     F.lawPlan(i)              where town i's law stands (checks read it), or null
     F.lawStation(p, stars)    the office that answers for p, as city/police.js
                               spawnCop reads a station; .full when nobody is left
     F.deputize(cop, station)  one of its men
     F.lawBeat(near)           a place on a road in this town for a patrol car to
                               start from, when it has none                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const REACH=900,OUT=[0,2,3,5,7,9],PLANS={};
  F.lawPlan=i=>{
    if(i in PLANS)return PLANS[i];const L=F.layoutOf(i),l=L&&L.lots.find(l=>l.pick&&l.pick.law);if(!l)return PLANS[i]=null;
    const d=l.door,tx=-d.nz,tz=d.nx,lane=L.lanes.find(s=>s.name===l.street),H=l.laneGap;let ux=tx,uz=tz,bd=1e9;
    if(lane)for(let k=1;k<lane.pts.length;k++){const a=lane.pts[k-1],b=lane.pts[k],m=Math.hypot((a[0]+b[0])/2-l.laneTarget.x,(a[1]+b[1])/2-l.laneTarget.z);if(m<bd){bd=m;const n=Math.hypot(b[0]-a[0],b[1]-a[1])||1;ux=(b[0]-a[0])/n;uz=(b[1]-a[1])/n;}}
    // the cruiser: at the kerb a little way along, on the side the street has room; on a highway, off the road in front of the office
    const park=(L.def.park||[]).map(q=>[F.places[i][1]+q[0],F.places[i][2]+q[1]]),solid=L.lots.concat(L.dead),spot=s=>{const x=l.laneTarget.x+ux*s+d.nx*(lane?1.25:-Math.min(2.4,H*.5)),z=l.laneTarget.z+uz*s+d.nz*(lane?1.25:-Math.min(2.4,H*.5));return{x,z,face:Math.atan2(ux,uz),free:park.every(q=>Math.hypot(q[0]-x,q[1]-z)>5.6)&&!solid.some(o=>Math.abs(o.cx-x)<o.w/2+2.6&&Math.abs(o.cz-z)<o.d/2+2.6)&&(!F.coast||F.coast(x,z)>3)};};
    const car=[6.5,-6.5,9,-9,12,-12].map(spot).find(q=>q.free)||null;
    return PLANS[i]={town:i,name:l.pick.name,lot:l,x:d.x,z:d.z,
      posts:[-1,1].map(s=>({x:d.x+tx*s*2.3+d.nx*1.5,z:d.z+tz*s*2.3+d.nz*1.5,fx:d.nx,fz:d.nz})),
      inside:{x:d.x-d.nx*2.4,z:d.z-d.nz*2.4},out:{x:d.x+d.nx*2.6,z:d.z+d.nz*2.6,nx:d.nx,nz:d.nz},car};
  };
  F.lawAt=(x,z)=>{
    let best=null,bd=REACH;for(let i=0;i<F.places.length;i++){const [,px,pz]=F.places[i];if(Math.abs(px-x)>REACH+400||Math.abs(pz-z)>REACH+400)continue;const p=F.lawPlan(i);if(!p)continue;const d=Math.hypot(p.x-x,p.z-z);if(d<bd){bd=d;best=p;}}
    const pc=C.cityPrecinct&&C.cityPrecinct();return best&&pc&&Math.hypot(pc.x-x,pc.z-z)<bd?null:best;
  };
  const mine=(p,posted)=>(C.cityCops||[]).filter(c=>!c.dead&&c._office===p.town&&!!c._post===!!posted);
  F.lawStation=(pos,stars)=>{
    const p=F.lawAt(pos.x,pos.z);if(!p)return null;const l=p.lot;
    return{x:p.x,z:p.z,name:p.name,sheriff:p,inside:p.inside,out:p.out,full:mine(p,false).length>=OUT[Math.max(0,Math.min(5,stars|0))],
      lot:{cx:l.cx,cz:l.cz,building:{door:{x:p.x,z:p.z,nx:l.door.nx,nz:l.door.nz},h:4.2}}};
  };
  F.deputize=(c,st)=>{c._office=(st.sheriff||st).town;c.job="sheriff's deputy";c.name="Deputy";return c;};
  if(!window.THREE)return;
  const THREE=window.THREE,g=C.game;
  // a road point in this town nobody is looking at, 130 to 320 m from you: null when a car is on its rounds already
  F.lawBeat=near=>{
    const P=C.player&&C.player.pos,p=P&&F.lawAt(P.x,P.z),A=C.city&&C.city.arena;if(!p||!A||!A.roads||Math.hypot(p.x-P.x,p.z-P.z)>420||near(p.x,p.z,480*480))return null;
    for(const r of A.roads){
      if(Math.abs(r.x-p.x)>700&&!(!r.vertical&&r.len>700)||Math.abs(r.z-p.z)>700&&!(r.vertical&&r.len>700))continue;const h=(r.len||0)/2-8;
      for(const s of [-180,180,-240,240,-140,140,-300,300]){const x=r.vertical?r.x:p.x+s,z=r.vertical?p.z+s:r.z;if(r.vertical?Math.abs(z-r.z)>h||Math.abs(x-p.x)>260:Math.abs(x-r.x)>h||Math.abs(z-p.z)>260)continue;const d=Math.hypot(x-P.x,z-P.z);if(d<130||d>420||(C.npcMintSafe&&!C.npcMintSafe(x,z,40)))continue;return{x,z,vertical:!!r.vertical};}
    }
    return null;
  };
  // ---- the two on the step, and their car
  const POSTS=new Map();let t=0;
  function stand(p,k,A){
    const q=p.posts[k];if(C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,24))return null;
    const c=C.citySpawnCop(q.x,q.z,false);if(!c)return null;c.pos.set(q.x,A.groundHeightAt?A.groundHeightAt(q.x,q.z)||0:0,q.z);if(c.group)c.group.rotation.y=Math.atan2(q.fx,q.fz);F.deputize(c,p);
    c._post=C.cityPostStand?C.cityPostStand(c,{x:q.x,z:q.z,fx:q.fx,fz:q.fz,relaxed:true,kind:"watch",tag:"sheriff:"+p.town+":"+k,job:"sheriff's deputy"}):{x:q.x,z:q.z,fx:q.fx,fz:q.fz,mount:null,mountT:0,relaxed:true};return c;
  }
  function cruiser(p){
    if(!C.cityMakeCar||!p.car)return null;let c=null;try{c=C.cityMakeCar(p.car.x,p.car.z,p.car.face,false,C.cityCruiserModel?C.cityCruiserModel():null,.28);}catch(e){}
    if(!c)return null;c.ai=false;c.v=0;c.baseV=0;c.road=null;c._cruiser=true;c._propParked=true;if(C.cityMarkCruiser){try{C.cityMarkCruiser(c);}catch(e){}}
    const dark=q=>{const b=q._rbBar;if(b)for(const k of ["red","blue","mid"])if(b[k])b[k].visible=false;};if(C.cityWhenCarBuilt)C.cityWhenCarBuilt(c,dark);else dark(c);return c;
  }
  C.onUpdate&&C.onUpdate(41.7,dt=>{
    if(g.mode!=="city"||(t-=dt)>0)return;t=1.4;const A=C.city&&C.city.arena,P=C.player&&C.player.pos;if(!A||!P||!C.citySpawnCop||!C.cityCops||!F.lawPlan)return;
    for(let i=0;i<F.places.length;i++){
      const [,px,pz]=F.places[i];if(Math.abs(px-P.x)>1300||Math.abs(pz-P.z)>1300){const S=POSTS.get(i);if(S)leave(S);continue;}
      const p=F.lawPlan(i);if(!p)continue;let S=POSTS.get(i);if(!S||S.A!==A)POSTS.set(i,S={A,men:[null,null],wait:[0,0],car:null,cw:0});
      const d=Math.hypot(p.x-P.x,p.z-P.z);if(d>560){leave(S);continue;}if(d>330)continue;
      for(let k=0;k<2;k++){const c=S.men[k];if(c&&!c.dead&&!c.culled&&C.cityCops.indexOf(c)>=0)continue;if(c){S.men[k]=null;S.wait[k]=c.dead?240:3;}if((S.wait[k]-=1.4)>0)continue;S.men[k]=stand(p,k,A);}
      const c=S.car;if(c&&!c.dead&&!c.player&&C.cityCars.indexOf(c)>=0)continue;if(c){S.car=null;S.cw=300;}if((S.cw-=1.4)>0||!p.car||C.npcMintSafe&&!C.npcMintSafe(p.car.x,p.car.z,30)||C.cityCars.some(o=>o&&!o.dead&&Math.hypot(o.pos.x-p.car.x,o.pos.z-p.car.z)<4.6))continue;S.car=cruiser(p);
    }
  });
  function leave(S){for(let k=0;k<2;k++){const c=S.men[k];if(c&&!c.dead){if(c._post&&C.cityPostRelease){try{C.cityPostRelease(c,"off");}catch(e){}}if(C.cityDismissCop)C.cityDismissCop(c);}S.men[k]=null;S.wait[k]=0;}const c=S.car;if(c&&!c.player&&!c.owned&&!c.stolen&&C.cityScrapCar&&C.cityCars.indexOf(c)>=0)C.cityScrapCar(c);S.car=null;S.cw=0;}
  F.lawPosts=()=>POSTS;
})(window.CBZ);

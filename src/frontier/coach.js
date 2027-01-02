/* The coach. Whoever has no car had no country: twelve hundred metres to the next town, and the one coach there was put him
   down and would not take him.

   THREE LINES, ALL FROM RIVERGATE, five times a day each, the last of them through the night, and every other one the other way
   round. Twelve dollars wherever one goes. At each stop a pole, in most towns a shelter, and on it when the next one comes.

   IT IS ALWAYS SOMEWHERE. Where a coach is at this hour is arithmetic (F.coachAt), and costs nothing. Two or three hundred metres
   from him, where he does not see it come, it is a car like every other (coach_body.js, the city's own route driver), with somebody
   at the wheel and people in it; past sight again it is arithmetic. If he is in it, it stays real, wherever it goes.

   IN IT. He gets in, he looks out of the window, he gets out: in a town, or anywhere, if he asks. Or he sleeps, and then he wakes
   two towns on. At night they are sometimes woken earlier: a car across the road, and a voice at the door (roadmen.js has the men
   and their truck; what happens to a whole coach of people happens here). There is an old woman with a ring.

     F.coachLines, F.coachPlan(line, way)        the stops in their order, and the way between them; pure
     F.coachAt(line, way, hours)                 {stand | way, s}: where one is, so long after it left; pure
     F.coachNext(key, now)                       which come to this stop, soonest first; pure
     F.coachSigns(A)                             the poles and the shelters (called with the first stop: first_hour.js)
     F.coach                                     { live: the one that is a car now, first(s), step(dt), sleep(), heldUp(S), brings(town, make, down) }
   Kept with the first hour: F.first.coach { free, held, bag, kind, rides }                                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier,RG=C&&C.roadGraph;if(!F||!RG||!F.places)return;
  const hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,g=C.game||{};
  const LANE=5.4,BAY=8.9,WAIT=12.5,DOOR=4.4,FARE=12,V=15.5,STAND=24,SPH=120,TOP=17,OVER=2;        // (OVER: whoever drives a line to its end stands two metres before it)
                   // metres off the middle of the highway; seconds; an hour is a hundred and twenty of them
  // ---------------------------------------------------------------- the lines. W: where the road to the White House meets the highway
  const W={x:673.6,z:-700,name:"Meadow Road"},node=k=>k==="W"?W:{x:F.places[k][1],z:F.places[k][2]};
  const name=k=>k==="W"?W.name:F.towns&&F.towns[k]&&F.towns[k].name||F.places[k][0];
  const LINES=F.coachLines=[{id:"east",name:"East line",seq:[14,0,"W",1,8,9,2,0]},{id:"west",name:"West line",seq:[14,13,3,6,15,2,0]},{id:"south",name:"South line",seq:[14,10,7,5,7,11,4,12,13]}];
  const LEAVES=[5,9,13,17,21];                                                                       // (o'clock, at Rivergate)
  const wayOf=(l,k)=>(k+l)%2?1:-1,right=u=>[-u[1],u[0]];
  /* Where it halts: before the crossing in the middle of a town, on the side it drives on, as near as there is room for the people
     who wait: no house, no side street, no motel's court. */
  const clearAt=(k,x,z,r)=>{
    if(k==="W"||k===0||!F.layoutOf)return true;const L=F.layoutOf(k);if(!L)return true;
    for(const l of L.lots.concat(L.dead||[]))if(Math.abs(l.cx-x)<(l.w||12)/2+r&&Math.abs(l.cz-z)<(l.d||l.w||12)/2+r)return false;
    for(const l of L.lanes)for(let i=1;i<l.pts.length;i++){const a=l.pts[i-1],b=l.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],q=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/q));if(hyp(x-a[0]-dx*t,z-a[1]-dz*t)<l.half+r)return false;}
    for(const m of (F.motels||[]).concat(F.crewLots||[]))if(Math.abs(m.x-x)<15+r&&Math.abs(m.z-z)<15+r)return false;for(const p of F.plots||[])if(Math.abs(p.x-x)<24+r&&Math.abs(p.z-z)<24+r)return false;
    return F.coast?F.coast(x,z)>r+1:true;
  };
  const spots=new Map();
  function halt(k,u){
    const key=k+":"+(u[0]>0?"E":u[0]<0?"W":u[1]>0?"S":"N");let q=spots.get(key);if(q)return q;const n=node(k),r=right(u),at=t=>({x:n.x-u[0]*(t-DOOR)+r[0]*WAIT,z:n.z-u[1]*(t-DOOR)+r[1]*WAIT});
    let t=30;for(const c of [30,36,42,48,54,62,70,80,92,106,120,136])if((()=>{const p=at(c);return clearAt(k,p.x+r[0]*.6,p.z+r[1]*.6,1.5);})()){t=c;break;}
    const p=at(t);q={key,node:k,u,t,x:n.x-u[0]*t+r[0]*BAY,z:n.z-u[1]*t+r[1]*BAY,h:Math.atan2(u[0],u[1]),wait:p,shelter:{x:p.x+r[0]*4.5,z:p.z+r[1]*4.5}};spots.set(key,q);return q;
  }
  const plans=new Map();
  F.coachPlan=(l,way)=>{
    const id=l+(way>0?"+":"-");let P=plans.get(id);if(P)return P;const seq=way>0?LINES[l].seq:[LINES[l].seq[0],...LINES[l].seq.slice(1).reverse()],n=seq.length,U=seq.map((k,j)=>{const a=node(seq[(j+n-1)%n]),b=node(k),d=hyp(b.x-a.x,b.z-a.z)||1;return[Math.round((b.x-a.x)/d),Math.round((b.z-a.z)/d)];});
    const S=seq.map((k,j)=>halt(k,U[j])),legs=S.map((a,j)=>{
      const b=S[(j+1)%n],u=a.u,v=b.u,N=node(a.node),ru=right(u),rv=right(v),pts=[[a.x,a.z]],rad=[0],add=(x,z,r)=>{pts.push([x,z]);rad.push(r||0);},same=u[0]*v[0]+u[1]*v[1];
      if(same>.5)add(a.x+u[0]*24-ru[0]*(BAY-LANE),a.z+u[1]*24-ru[1]*(BAY-LANE),30);
      else if(same<-.5){const R=9.3;for(let i=0;i<=10;i++){const f=i/10*Math.PI,s=-a.t+5+Math.sin(f)*R,o=R*Math.cos(f);add(N.x+u[0]*s+ru[0]*o,N.z+u[1]*s+ru[1]*o,0);}add(N.x-u[0]*(a.t+24)-ru[0]*LANE,N.z-u[1]*(a.t+24)-ru[1]*LANE,30);}
      else{const o=ru[0]*v[0]+ru[1]*v[1]>0?2.2:LANE;add(N.x+ru[0]*BAY+rv[0]*o,N.z+ru[1]*BAY+rv[1]*o,14);}      // (to the right it swings out over the middle: eleven metres do not go round a corner)
      add(b.x-v[0]*30-rv[0]*(BAY-LANE),b.z-v[1]*30-rv[1]*(BAY-LANE),30);add(b.x-v[0]*6,b.z-v[1]*6,20);add(b.x+v[0]*OVER,b.z+v[1]*OVER);
      const p=RG.path(pts.map(q=>({x:q[0],z:q[1]})),rad,null);return{p,len:p.len-OVER};});
    // the timetable: [comes, goes] in hours after it has left Rivergate; the last entry is Rivergate again
    const T=[[0,0]];let t=0;for(let j=0;j<n;j++){t+=(legs[j].len/V+14)/SPH;const c=t;t+=STAND/SPH;T.push([c,t]);}
    P={line:l,way,seq,stops:S,legs,T,total:T[n][0]};plans.set(id,P);return P;
  };
  F.coachAt=(l,way,e)=>{
    const P=F.coachPlan(l,way),n=P.stops.length;if(e<-STAND/SPH||e>P.total+STAND/SPH)return null;
    for(let j=0;j<=n;j++){const a=P.T[j],s=P.stops[j%n];if(e<=(j===0?0:a[1]))return e>=a[0]-(j===0?1:0)?{P,j:j%n,last:j===n,stand:true,x:s.x,z:s.z,h:s.h}:null;if(j===n)return null;
      const b=P.T[j+1];if(e<b[0]){const L=P.legs[j],q=L.p,d=L.len*(e-a[1])/(b[0]-a[1]),o=RG.pathAt(q,d);return{P,j,stand:false,s:d,x:o.x,z:o.z,h:o.h};}}
    return null;
  };
  // the East line of nine o'clock stands on the road to the White House at a quarter past ten, as it always has
  const shift=()=>{const P=F.coachPlan(0,1);return 10.26-9-P.T[P.seq.indexOf("W")][0];},leave=(l,k)=>LEAVES[k]+(l===0?shift():l===2?.6:0);
  const day=()=>C.dayCount?C.dayCount()|0:0,clock=()=>C.citySunHour?C.citySunHour():C.cityHour?C.cityHour():12,abs=h=>(h+18)%24,now=()=>day()*24+abs(clock());
  const runs=t=>{const L=[],d=Math.floor(t/24);for(let l=0;l<3;l++)for(let D=d-1;D<=d+1;D++)LEAVES.forEach((q,k)=>L.push({l,k,d:D,way:wayOf(l,k),t0:D*24+abs(leave(l,k)),id:l+"."+D+"."+k}));return L;};
  F.coachNext=(key,t)=>{const L=[];for(const r of runs(t)){const P=F.coachPlan(r.l,r.way);P.stops.forEach((s,j)=>{if(s.key!==key)return;const at=r.t0+(j===0?0:P.T[j][0]);if(at>t-.02&&at<t+24)L.push({at,run:r,j});});}return L.sort((a,b)=>a.at-b.at);};
  F.coachStops=()=>{for(let l=0;l<3;l++)for(const w of [1,-1])F.coachPlan(l,w);return[...spots.values()];};
  const hm=t=>C.clock?C.clock.textAt(t+6):"";
  F.coachTimes=(key,n)=>F.coachNext(key,0).filter(q=>q.at<24).sort((a,b)=>(a.at+6)%24-(b.at+6)%24).slice(0,n||4).map(q=>hm(q.at)).join("   ");
  const toward=(q,n)=>{const S=F.coachPlan(q.run.l,q.run.way).stops,o=[];for(let k=1;k<=S.length&&o.length<(n||3);k++){const s=name(S[(q.j+k)%S.length].node);if(!o.includes(s))o.push(s);if((q.j+k)%S.length===0)break;}return o;};

  // ================================================================ from here on there is something to see
  const THREE=window.THREE;if(!THREE||!C.onUpdate)return;
  const phone=C.deviceClass==="phone"||!!C.isMobileDevice,D=()=>F.first||(F.first={}),X=()=>D().coach||(D().coach={}),save=()=>{try{F.save&&F.save();}catch(e){}},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3.5);};
  const say=(p,t,s)=>!!(p&&!p.dead&&F.speak&&F.speak(p,t,s||4)),unseen=(x,z)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:F.height(x,z),z}),dark=()=>{const h=clock();return h>=20.5||h<5.4;};
  const W0={live:null,world:null,acc:0,rob:0,words:[]},K=F.coach={get live(){return W0.live;},get car(){return W0.live&&W0.live.car;}};
  const you=()=>C.player,aboard=()=>{const L=W0.live,P=you();return!!(L&&P&&P.driving&&P._vehicle===L.car);};

  // ---------------------------------------------------------------- the poles, and a roof where there is room for one
  F.coachSigns=A=>{
    const S=F.coachStops(),taken=new Set(["14:W","W:E"]),towns=new Set([14,"W"]);                          // (these two stand already: dress.js, first_hour.js)
    const parts=[],col=(geo,hex)=>{const c=new THREE.Color(hex),n=geo.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([c.r,c.g,c.b],i*3);geo.setAttribute("color",new THREE.BufferAttribute(a,3));parts.push(geo.toNonIndexed());};
    col(new THREE.CylinderGeometry(.045,.05,2.75,8).translate(0,1.37,0),0x4c5559);col(new THREE.CylinderGeometry(.16,.2,.1,8).translate(0,.05,0),0x3a4044);col(new THREE.BoxGeometry(.4,.55,.06).translate(0,1.45,.05),0xd8d2c0);col(new THREE.BoxGeometry(.3,.045,.01).translate(0,1.66,.082),0x2f5a4c);for(let i=0;i<7;i++){col(new THREE.BoxGeometry(.07,.016,.01).translate(-.12,1.58-i*.045,.082),0x3c423f);col(new THREE.BoxGeometry(.1+(i*37%5)*.02,.016,.01).translate(.02+(i*37%5)*.01,1.58-i*.045,.082),0x6a6f69);}col(new THREE.BoxGeometry(.44,.6,.05).translate(0,1.45,.03),0x2f5a4c);
    const pos=[],nor=[],cl=[];for(const p of parts){pos.push(...p.attributes.position.array);nor.push(...p.attributes.normal.array);cl.push(...p.attributes.color.array);}const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));geo.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));geo.setAttribute("color",new THREE.Float32BufferAttribute(cl,3));
    const cv=document.createElement("canvas");cv.width=128;cv.height=128;const c=cv.getContext("2d");c.fillStyle="#2f5a4c";c.fillRect(0,0,128,128);c.strokeStyle="#e9e2cc";c.lineWidth=6;c.strokeRect(7,7,114,114);c.fillStyle="#e9e2cc";c.textAlign="center";c.textBaseline="middle";c.font="700 30px Georgia, serif";c.fillText("COACH",64,50);c.font="700 17px Georgia, serif";c.fillText("RIVERGATE",64,86);const tex=new THREE.CanvasTexture(cv);if(THREE.SRGBColorSpace)tex.colorSpace=THREE.SRGBColorSpace;
    const plate=new THREE.InstancedMesh(new THREE.BoxGeometry(.64,.64,.115),new THREE.MeshLambertMaterial({map:tex}),S.length),pole=new THREE.InstancedMesh(geo,F.vcMat?F.vcMat(false):(F._vcMat||(F._vcMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}))),S.length),m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),one=new THREE.Vector3(1,1,1);
    S.forEach((s,i)=>{
      const r=right(s.u),x=s.wait.x+r[0]*.7-s.u[0]*1.7,z=s.wait.z+r[1]*.7-s.u[1]*1.7,y=Math.max(0,F.height(x,z));q.setFromAxisAngle(up,s.h);pole.setMatrixAt(i,m.compose(new THREE.Vector3(x,y,z),q,one));plate.setMatrixAt(i,m.compose(new THREE.Vector3(x,y+2.5,z),q,one));
      const k={minX:x-.08,maxX:x+.08,minZ:z-.08,maxZ:z+.08,y0:y,y1:y+2.8,ref:null};C.standing?.mark(k,"busstop",{arm:.5,tall:2.9});if(C.colliderAdd)C.colliderAdd(k);else C.colliders.push(k);
      if(taken.has(s.key)||towns.has(s.node)||s.node===0||!F.shelter)return;const b=s.shelter;if(![[-2.6,-1.5],[2.6,-1.5],[-2.6,1.6],[2.6,1.6],[0,0]].every(([a,e])=>clearAt(s.node,b.x+s.u[0]*a+r[0]*e,b.z+s.u[1]*a+r[1]*e,.7)))return;
      towns.add(s.node);F.shelter(A,b.x,b.z,Math.atan2(r[0],r[1]),String(name(s.node)).toUpperCase(),"COACH   "+F.coachTimes(s.key,3));});
    for(const [o,n] of [[pole,"coach poles"],[plate,"coach plates"]]){o.name=n;o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();o.frustumCulled=true;o.matrixAutoUpdate=false;A.root.add(o);}
    if(C.markCollidersDirty)C.markCollidersDirty();
  };

  // on the map: one in every town, with the hour of the next (life.js F.destinations asks)
  (F.timetabled=F.timetabled||[]).push(()=>{const o=[],done=new Set(),t=now();for(const s of [...spots.values()].sort((a,b)=>(b.key==="14:W"||b.key==="W:E")-(a.key==="14:W"||a.key==="W:E"))){if(done.has(s.node))continue;done.add(s.node);const q=F.coachNext(s.key,t)[0];o.push({x:s.wait.x,z:s.wait.z,label:"Coach stop",icon:"transit",note:q?hm(q.at)+" to "+toward(q,2).join(", "):"",kind:"place"});}return o;});

  // ---------------------------------------------------------------- the one that is a car
  const doorAt=(c,o)=>{const h=c.heading||0,q=F.COACH.doorAt,x=q.x-(o||0);return{x:c.pos.x+x*Math.cos(h)+q.z*Math.sin(h),z:c.pos.z-x*Math.sin(h)+q.z*Math.cos(h)};};
  const local=(c,x,z)=>{const h=c.heading||0;return{x:c.pos.x+x*Math.cos(h)+z*Math.sin(h),z:c.pos.z-x*Math.sin(h)+z*Math.cos(h)};};
  const driver=L=>{const p=L.car.npcDriver;return p&&!p.dead?p:null;},tell=(L,t,s)=>{const p=driver(L);if(!(p&&say(p,t,s)))note(t,s);};
  function put(c,x,z,h,v){c.pos.x=x;c.pos.z=z;const y=C.cityGroundHeightAt?C.cityGroundHeightAt(x,z):Math.max(0,F.height(x,z));if("y" in c.pos)c.pos.y=y;c.heading=h;c.v=v;c.vx=Math.sin(h)*v;c.vz=Math.cos(h)*v;if(c.group){c.group.position.set(x,y,z);c.group.rotation.set(0,h,0);}}
  // its own line, laid for it to the next stop: it slows in good time, as whoever has people standing in the gangway does
  function lay(L,s0){
    const c=L.car,leg=L.P.legs[L.j],p=leg.p,cap=p.caps(TOP,2.6,2.2,1);L.cap=cap;for(let i=0;i<p.n;i++)cap[i]=Math.min(cap[i],Math.sqrt(2*1.5*Math.max(0,p.len-p.s[i]))+.5);L.free=Float64Array.from(cap);L.hold=null;
    const e=p.n-1;c.ai=true;c.road=null;c.abandoned=false;c._propParked=false;c._routeDrive=null;L.s=s0||0;C.cityRouteDrive(c,{mode:"goto",goalX:p.x[e],goalZ:p.z[e],topV:TOP,offRoadTopV:TOP,heed:true,pull:2.2,brakeA:7,stopDist:0,allowOffRoad:true,route:{P:p,capC:cap,kind:"road",calm:true,tx:p.x[e],tz:p.z[e],at:C.now||0,ver:0},s:L.s,dirty:false});
    if(c._routeDrive){c._routeDrive.s=L.s;c._routeDrive.dirty=false;}
  }
  // stop there, before the next town: somebody has asked for it, or there is something in the road
  function stopAt(L,s){const p=L.P.legs[L.j].p,c=L.cap;s=Math.min(s,p.len);L.hold=s;for(let i=0;i<p.n;i++)c[i]=p.s[i]>=s-1?0:Math.min(L.free[i],Math.sqrt(2*2.6*Math.max(0,s-1-p.s[i]))+.3);}
  const goOn=L=>{L.cap.set(L.free);L.hold=null;const r=L.car._routeDrive;if(!r)lay(L,L.s);L.phase="drive";L.t=0;if(C.sfxAt)C.sfxAt("door_close",L.car.pos.x,L.car.pos.z,{});};
  function make(run,q){
    const c=C.cityMakeCar&&C.cityMakeCar(q.x,q.z,q.h,false,F.COACH,.1,F.COACH.color);if(!c||!c.pos)return null;c._persist=true;c._coach=run.id;c.npcWanted=0;
    const L=W0.live={car:c,run,P:q.P,j:q.j,phase:q.stand?"stand":"drive",t:0,s:q.s||0,still:0,last:!!q.last};c.onStopAsked=()=>{if(L.phase==="drive"){stopAt(L,(c._routeDrive?c._routeDrive.s:L.s)+Math.max(26,(c.v||0)*(c.v||0)/4.4));tell(L,["Here? There's nothing out here. But okay, it's your stop.","You want to get off here? In the dark? Okay. Be careful."][Math.floor(H(day(),L.run.k,0x77)*2)],3.5);}};
    put(c,q.x,q.z,q.h,q.stand?0:13);
    // (standing, it stands at the end of the leg it has come by)
    if(q.stand){const j=(q.j+q.P.stops.length-1)%q.P.stops.length;L.j=j;lay(L,q.P.legs[j].len);L.j=q.j;}else lay(L,q.s);
    return L;
  }
  function let_(L,gone){const c=L.car;for(const a of ASK)if(a.L===L){const p=a.ped;a.L=null;a.ped=null;if(p&&!p.dead){if(p._occSeat){p._occSeat.ped=null;p._occSeat.gone=true;}if(p._npcAttached&&C.npcLife&&C.npcLife.detach)try{C.npcLife.detach(p,{parent:C.city.arena.root,state:"idle"});}catch(e){}p.inCar=null;if(C.cityUnpostNpc)C.cityUnpostNpc(p);}}W0.live=null;if(!c)return;c.onStopAsked=null;if(gone){if(C.carOccupancyClear)try{C.carOccupancyClear(c);}catch(e){}if(C.cityScrapCar)C.cityScrapCar(c);}else c._persist=false;}
  // somewhere he does not see it come
  function look(close){
    const p=you().pos,t=now(),R=C.trafficRing?C.trafficRing():null,near=Math.max(phone?200:240,R?R.floor:0),far=near+260;let best=null,bd=far;
    for(const r of runs(t)){if(r.id===X().lost)continue;const q=F.coachAt(r.l,r.way,t-r.t0);if(!q)continue;const d=hyp(q.x-p.x,q.z-p.z);if(d<bd&&(d>near||close&&d>45||d>75&&unseen(q.x,q.z))){bd=d;best={r,q};}}
    if(best&&!(C.cityCars||[]).some(c=>c&&!c.dead&&c.pos&&hyp(c.pos.x-best.q.x,c.pos.z-best.q.z)<9))make(best.r,best.q);
  }
  // its door stands open while it stands (the leaf itself: city/buses.js doorHold)
  function door(L){if(/stand|hail|held/.test(L.phase)&&C.busKit.doorHold)C.busKit.doorHold(L.car,0,.25);}
  // who is on his way through it, and has not got there yet
  const going=p=>!!(p&&(p._cbzArc||C.moves&&C.moves.carBeat&&C.moves.carBeat(p))),through=c=>!!(c._lanes&&c._lanes.some(l=>l&&l.some(e=>e.R.seq===e.Q)))||!!(C.boarding&&C.boarding.playerCar&&C.boarding.playerCar()===c);
  const leaves=L=>{const r=L.run,P=L.P;return r.t0+(L.j===0&&!L.last?0:P.T[L.j===0?P.stops.length:L.j][1]);};
  // somebody has got where he wanted to go: he steps down and walks off
  function oneOut(L){
    const c=L.car,p=you().pos;if(!c.occ||hyp(c.pos.x-p.x,c.pos.z-p.z)>70||!C.carOccupantsReal||!C.carOccupantStepOut)return;const st=c.occ.seats.filter(s=>s.slot!=="driver"&&!s.gone&&!ASK.some(a=>a.ped&&a.ped===s.ped));if(!st.length||H(L.run.d*7+L.run.k,L.j,0x71)>.62)return;
    const who=C.carOccupantsReal(c,st[st.length-1].slot)[0];if(!who||who===c.npcDriver)return;C.carOccupantStepOut(c,who,{state:"walk",stumble:false});W0.off={who,t:1};
  }
  function arrive(L){
    const n=L.P.stops.length;L.j=(L.j+1)%n;L.last=L.j===0;L.phase="stand";L.t=0;L.car.v=0;if(C.sfxAt)C.sfxAt("door_open",L.car.pos.x,L.car.pos.z,{});
    const s=name(L.P.stops[L.j].node);if(aboard())tell(L,s+". "+(L.last?"We'll be leaving again in two minutes.":["Watch your step.","Two minutes.","Anybody for "+s+"?"][Math.floor(H(L.j,L.run.d,0x73)*3)]),3.4);oneOut(L);
  }
  const again=(L,t0)=>{const k=(L.run.k+1)%LEAVES.length,d=L.run.d+(k?0:1);L.run={l:L.run.l,k,d,way:L.run.way,t0,id:L.run.l+"."+d+"."+k+"r"};};
  function depart(L){
    if(L.last){again(L,now());L.last=false;}                                                           // (the same way round: it stands where that round begins)
    L.phase="drive";L.t=0;lay(L,0);
  }
  function step(L,dt){
    const c=L.car,P=you(),p=P.pos,me=aboard(),d=hyp(c.pos.x-p.x,c.pos.z-p.z),v=Math.abs(c.v||0);L.t+=dt;
    if(c.dead||c.player||c._scrapped||c.stolen||!(C.cityCars||[]).includes(c)){X().lost=L.run.id;save();let_(L,false);return;}
    if(c.occ&&!c._deferred&&!c._shed&&!c.npcDriver&&C.carSeats&&!C.carSeats.occupant(c,"driver")){X().lost=L.run.id;let_(L,false);return;}
    door(L,dt);if(L.phase==="held"){if(Q&&Q.yours)yours(L,dt);else heldStep(L,dt);return;}
    if(!me&&L.phase!=="hail"&&d>(phone?430:560)&&unseen(c.pos.x,c.pos.z)){let_(L,true);return;}
    if(ASK.length)seatThem(L,d);
    const r=c._routeDrive;if(r)L.s=r.s||L.s;
    if(L.phase==="drive"){
      const len=L.P.legs[L.j].len;if(!r){lay(L,L.s);return;}
      const M=F.roadmen;if(M&&M.mode==="trap"&&M.at&&L.hold==null){const q=RG.projectS(L.P.legs[L.j].p,M.at.x,M.at.z,L.s,Math.min(len,L.s+260));if(q>L.s+8&&hyp(M.at.x-c.pos.x,M.at.z-c.pos.z)<120){stopAt(L,q-13);L.trap=true;if(me)tell(L,"What's going on up there?",2.6);}}
      if(L.trap!=null){if(!M||!/trap|coach/.test(M.mode)){L.trap=null;goOn(L);}return;}                                                    // (they come to the door: roadmen.js, and then heldUp)
      if(L.hold!=null&&L.s>L.hold-4&&v<.4){L.phase="hail";L.t=0;if(C.sfxAt)C.sfxAt("door_open",c.pos.x,c.pos.z,{});return;}
      if(len-L.s<1.4&&v<.6||len-L.s<-.6){arrive(L);return;}
      if(v<.35){if((L.still+=dt)>25&&!me&&unseen(c.pos.x,c.pos.z)){let_(L,true);}}else L.still=0;return;
    }
    if(L.phase==="hail"){if(through(c)&&L.t<40)return;if(!me&&L.t>1.2&&d>5||L.t>(L.quick?2.5:16)){L.quick=false;goOn(L);}return;}
    // at a stop: until its time has come, and until whoever is getting in is in
    if(L.phase==="stand"){if(ASK.length&&letDown(L,dt)||through(c)&&L.t<70)return;const near=!me&&!P.driving&&hyp(doorAt(c).x-p.x,doorAt(c).z-p.z)<4.5;if(L.wait!=null){if((L.wait-=dt)<0){L.wait=null;depart(L);}return;}
      if(me?L.t>7:(L.t>13&&(now()>=leaves(L)||L.t>STAND+6)&&(!near||L.t>40)))depart(L);}
  }

  /* SOMEBODY COMES BY COACH (asked for by the Marked man's hunters). F.coach.brings(town, make, down): on the next one that stops there
     he sits, gets out, and is theirs. `make()` gives the person, or null if nobody is to come after all; it is called while the coach is
     far off or out of sight, wherever the body is made it is in its seat in the same step. `down(ped)` when he stands on the pavement
     and nobody holds him; `down(null)` if it came to nothing. -> false when none stops there in the next five hours of the day (ten minutes
     of play). Two to a coach. A coach that is given up on the way gives him back and asks again on the next. */
  const ASK=[],SOON=5;
  const comes=t=>{let b=null;for(const s of F.coachStops())if(s.node===t){const q=F.coachNext(s.key,now()+.03)[0];if(q&&(!b||q.at<b))b=q.at;}const L=W0.live,n=L&&L.P.stops.length;if(L&&L.phase==="drive"&&L.P.stops[(L.j+1)%n].node===t)b=Math.min(b==null?1e9:b,now()+.4);return b;};
  K.brings=(town,make,down)=>{const at=comes(town);if(at==null||at-now()>SOON||typeof make!=="function")return false;ASK.push({town,make,down:down||(()=>{}),till:at+SOON+1,ped:null,L:null});return true;};
  const drop=(a,p)=>{const i=ASK.indexOf(a);if(i>=0)ASK.splice(i,1);try{a.down(p||null);}catch(e){console.error("[coach] down",e);}};
  // into a chair, once it is a body and not only a place on the road
  function seatThem(L,d){
    const c=L.car,n=L.P.stops.length,to=L.P.stops[(L.j+1)%n].node;if(L.phase!=="drive"||c._deferred||c._shed||!c.occ||!C.carOccupancySeat||!(d>40||unseen(c.pos.x,c.pos.z)))return;let on=ASK.filter(a=>a.L===L).length;
    for(const a of ASK.slice()){if(on>=2)return;if(a.ped||a.town!==to)continue;const s=seatFor(c);if(!s)return;let p=null;try{p=a.make();}catch(e){console.error("[coach] make",e);}if(!p){drop(a,null);continue;}
      if(!C.carOccupancySeat(c,s.id,p,{armed:!!p.armed})){if(C.cityUnpostNpc)C.cityUnpostNpc(p);continue;}a.ped=p;a.L=L;a.out=0;on++;}
  }
  // he gets up when it has stopped, the next one after him
  function letDown(L,dt){
    let one=false;for(const a of ASK.slice()){if(a.L!==L)continue;const p=a.ped;if(!p||p.dead||p._gone){drop(a,null);continue;}if(L.P.stops[L.j].node!==a.town)continue;
      if(!a.out){if(one||L.t<1.6)continue;one=true;a.out=.01;if(C.carOccupantStepOut)C.carOccupantStepOut(L.car,p,{state:"idle",stumble:false});p.controlled=true;}
      else if((a.out+=dt)>1.3&&!going(p)||a.out>25){p.controlled=false;drop(a,p);}one=true;}
    return ASK.some(a=>a.L===L&&a.town===L.P.stops[L.j].node);
  }
  // ---------------------------------------------------------------- getting in
  const seatFor=c=>{const S=C.carSeats,m=S&&S.of(c);if(!m)return null;let b=null,bs=-1;for(const s of m.seats){if(s.isDriver||S.occupant(c,s.id))continue;const by=s.id.replace(/W|A/,q=>q==="W"?"A":"W"),k=(s.window?4:0)+(S.occupant(c,by)?0:2)+(s.side<0?1:0)+(s.row>=2&&s.row<=5?1:0)-s.row*.05;if(k>bs){bs=k;b=s;}}return b;};
  const armed=()=>!!(C.cityHasGun&&C.cityHasGun());
  K.getIn=()=>{
    const L=W0.live,x=X();if(!L||aboard()||you()._doorArc)return false;const c=L.car;if(armed()){tell(L,"Whoa, put the gun away or you're not getting on.",3.2);return false;}if((x.ban||0)>day()){tell(L,"I know who you are. You're not getting on my bus.",3);return false;}if((g.wanted|0)>1){tell(L,"You're the one on the news. Step away from the door.",3.4);return false;}
    const ride=!!(L.paid||x.free);if(!ride&&(g.cash||0)<FARE){tell(L,"It's twelve dollars. If you don't have it I can't let you on.",3.4);return false;}const s=seatFor(c);if(!s){tell(L,"Sorry, we're full. You'll have to catch the next one.",2.6);return false;}
    // (up the steps, along the gangway and into it; what he pays he pays when he is in)
    const sat=()=>{if(W0.live!==L||!C.cityRideVehicle||!C.cityRideVehicle(c,s.id,{quiet:true}))return false;if(!ride){if(C.city&&C.city.addCash)C.city.addCash(-FARE);else g.cash-=FARE;if(C.sfx)C.sfx("coin");}L.paid=true;L.t=Math.max(L.t,3);x.rides=(x.rides||0)+1;save();
    const to=toward({run:L.run,j:L.j},3);tell(L,x.free&&x.rides>1&&!L.hi?"Hey, it's you! Your money's no good here. Sit anywhere you want.":(x.rides===1?"Sit anywhere you like. ":"")+to.join(", ")+".",4);L.hi=true;return true;};
    return!!(C.boardingRide&&C.boardingRide(c,s.id,sat))||sat();
  };
  // ---------------------------------------------------------------- asleep. Two towns on; or not so far
  let veil=null;
  K.veil=(then,hold)=>{if(typeof document==="undefined"||!document.body||!document.body.appendChild||K.instant){then();return;}if(!veil){veil=document.createElement("div");veil.style.cssText="position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .55s;z-index:60";document.body.appendChild(veil);}veil.style.opacity="1";setTimeout(()=>{try{then();}catch(e){console.error("[coach]",e);}setTimeout(()=>{veil.style.opacity="0";},hold||900);},620);};
  const rest=h=>{if(C.advanceClock&&h>0)C.advanceClock(h/24);if(g.tired!=null)g.tired=Math.max(0,g.tired-h*(100/8));};
  K.maySleep=()=>{const L=W0.live;return!!(L&&aboard()&&L.phase==="drive"&&L.hold==null&&!K.asleep&&L.P.legs[L.j].len-L.s>90&&!(F.roadmen&&F.roadmen.mode&&F.roadmen.mode!=="left")&&(g.wanted|0)<1);};
  K.sleep=()=>{
    if(!K.maySleep())return false;const L=W0.live,x=X();K.asleep=true;
    K.veil(()=>{
      K.asleep=false;if(W0.live!==L||!aboard())return;const n=L.P.stops.length,T=L.P.T,left=(L.P.legs[L.j].len-L.s)/V/SPH,a=(L.j+1)%n,t1=left,t2=L.j+2<=n?T[L.j+2][0]-T[L.j+1][0]:T[1][0];
      // a car across the road, and it is dark: once in a few nights
      const at=now()+t1+t2*.5,h=(at+6)%24,night=h>=20.5||h<5.2;if(night&&day()-(x.held==null?-9:x.held)>=3&&F.roadmen&&!F.roadmen.mode&&(K.force||H(day(),L.run.id.length+L.run.k,0x7a)<.55)&&awake(L,t1,t2))return;
      const k=(L.j+2)%n;rest(t1+t2);L.last=false;if(L.j+2>n){again(L,now()-L.P.T[1][0]);L.j=1;}else{L.j=k;L.last=k===0;}const s=L.P.stops[L.j];put(L.car,s.x,s.z,s.h,0);const J=L.j;L.j=(J+n-1)%n;lay(L,L.P.legs[L.j].len);L.j=J;L.phase="stand";L.t=1;seat(L);
      note("You slept through "+name(L.P.stops[a].node)+". This is "+name(s.node)+", "+hm(now())+".",5);save();
    },1100);return true;
  };
  // (over the end of its round: it has turned meanwhile, and gone on)
  const seat=L=>{const P=you(),c=L.car;P.pos.set(c.pos.x,c.group?c.group.position.y:0,c.pos.z);if(C.cam)C.cam.yaw=(c.heading||0)+Math.PI;};
  function awake(L,t1,t2){
    // on the leg after the next town, where nobody lives
    const n=L.P.stops.length,j=(L.j+1)%n;if(L.j+1>=n)return false;const p=L.P.legs[j].p,M=F.roadmen;for(const f of [.42,.5,.34,.58,.28,.64]){const s=p.len*f,q=RG.pathAt(p,s),e=RG.pathAt(p,Math.min(p.len,s+260));if(Math.abs(q.h-e.h)>.05||(F.packPeopled?F.packPeopled(q.x,q.z,110)||F.packPeopled(e.x,e.z,40):false))continue;
      const was=L.j;L.j=j;put(L.car,q.x,q.z,q.h,12);lay(L,s);const R=M.road(L.car.pos,L.car.heading);if(!R||!M.trap(R,{force:true,far:108,side:LANE-.6})){L.j=was;continue;}
      rest(t1+t2*f);L.phase="drive";L.t=0;seat(L);X().held=day();save();return true;}
    return false;
  }

  // ---------------------------------------------------------------- everybody off (roadmen.js has stopped it, with him in it or beside it)
  let Q=null;
  const RING="That was my mother's ring.",hands=(p,on)=>{if(p&&p.char)p.char.handsUp=!!on;},errand=(p,x,z,run)=>{if(C.cityErrand&&C.cityErrand.go)C.cityErrand.go(p,x,z,!!run);},money=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;};
  const face=(p,x,z)=>{if(p.group)p.group.rotation.y=Math.atan2(x-p.pos.x,z-p.pos.z);};
  K.heldUp=S=>{
    const L=W0.live;if(!L||L.phase==="held"||!S||!S.at||hyp(S.at.x-L.car.pos.x,S.at.z-L.car.pos.z)>45)return false;const c=L.car,all=C.carOccupantsReal?C.carOccupantsReal(c):[],men=S.menNow();if(!men.length)return false;
    L.phase="held";L.t=0;L.s=c._routeDrive?c._routeDrive.s:L.s;stopAt(L,L.s);X().held=day();S.mode="coach";S.t=0;S.car=c;Q={S,t:0,k:0,at:0,phase:"off",line:[],inside:all.filter(p=>p!==c.npcDriver).slice(0,5),loot:0,mine:0,ring:null,me:aboard()||hyp(c.pos.x-you().pos.x,c.pos.z-you().pos.z)<18};
    for(const m of men)S.draws(m);say(men[0],"Everybody off the bus! Now! Wallets, phones, jewelry, all of it on the ground!",5);W0.words=[];offer(men[0]);if(C.cityHudDirty)C.cityHudDirty();return true;
  };
  // where they stand: along the side with the door, their backs to it
  const spot=(c,i)=>local(c,-2.9,2.2-i*1.35);
  function heldStep(L,dt){
    const q=Q,c=L.car,P=you(),p=P.pos;if(!q){L.phase="hail";L.t=0;return;}const S=q.S,men=S.menNow();q.t+=dt;q.at+=dt;const dr=driver(L);hands(dr,!/over|won/.test(q.phase));if(c._routeDrive)c.v=Math.min(c.v,.2);
    for(const m of q.line){if(m.dead||going(m))continue;const o=spot(c,m._line);if(q.phase==="over"||q.phase==="won"||q.phase==="fight")continue;m.controlled=true;if(hyp(m.pos.x-o.x,m.pos.z-o.z)>.7)errand(m,o.x,o.z);else{const e=local(c,-9,2.2-m._line*1.35);face(m,e.x,e.z);hands(m,true);m.state="idle";m.speed=0;}}
    if(!/over|won|fight/.test(q.phase)){
      if(!men.length){q.phase="won";q.at=0;}else if(S.mode==="fight"||men.some(m=>m.rage)||S.men.some(m=>m&&m.dead)||q.t>.8&&!aboard()&&armed()&&C.isAimingWeapon&&C.isAimingWeapon()){if(S.mode!=="fight")S.fight();q.phase="fight";q.at=0;for(const m of q.line){hands(m,false);const o=local(c,2.6,1.5-m._line*1.2);errand(m,o.x,o.z,true);}}
    }
    const A=men[0],B=men[1];
    if(A&&/off|line|you/.test(q.phase)){const d=doorAt(c,1.3);const who=q.phase==="off"?d:q.phase==="line"&&q.line[q.k]?local(c,-4.3,2.2-q.k*1.35):q.phase==="you"&&!aboard()?{x:p.x+(A.pos.x-p.x)/(hyp(A.pos.x-p.x,A.pos.z-p.z)||1)*1.6,z:p.z+(A.pos.z-p.z)/(hyp(A.pos.x-p.x,A.pos.z-p.z)||1)*1.6}:d;S.walk(A,who.x,who.z);S.aim(A);if(B){const b=local(c,-6.5,-3.2);S.walk(B,b.x,b.z);S.aim(B);}}
    if(q.phase==="off"){
      if(q.at>1.25&&q.inside.length){q.at=0;const m=q.inside.shift();if(!m.dead){m._line=q.line.length;q.line.push(m);if(C.carOccupantStepOut)C.carOccupantStepOut(c,m,{state:"idle",stumble:false});if(!q.ring&&m.gender==="f")q.ring=m;}return;}
      if(!q.inside.length){if(aboard()){if(!q.a1&&q.at>4){q.a1=1;say(A,"You, by the window. Get off the bus.",3);}else if(q.at>10){say(A,"Don't make me come in there and get you.",2.5);if(C.cityExitVehicle)C.cityExitVehicle();if(C.cityHurtPlayer)try{C.cityHurtPlayer(9,A.pos.x,A.pos.z,"dragged out of a coach");}catch(e){}q.at=0;}}
        else{q.phase="line";q.at=0;q.k=0;if(!q.ring)q.ring=q.line[1]||q.line[0]||null;}}
      return;
    }
    if(!aboard()&&q.me&&/line|you/.test(q.phase)&&hyp(p.x-c.pos.x,p.z-c.pos.z)>26){say(A,"One of them's running! Forget it, he dropped his bag.",3);q.me=false;}
    if(q.phase==="line"){
      const m=q.line[q.k];if(!m){q.phase=q.me?"you":"go";q.at=0;if(q.me)say(A,"And you?",3);return;}if(m.dead||going(m)&&q.at<16){if(m.dead)q.k++;return;}
      if(m===q.ring&&!q.kept){if(!q.r0){if(q.at<1.6)return;q.r0=1;q.at=0;say(m,RING+" Please, not that. You can have everything else.",4);return;}if(q.at>2.2&&!q.r1){q.r1=1;say(A,"Take the ring off or I'll cut it off.",3.4);}if(q.at>8.5){q.took=true;q.kept=true;q.loot+=140;say(m,"...",2);if(C.sfx)C.sfx("coin");q.k++;q.at=0;}return;}
      if(q.at>2.1){q.at=0;q.loot+=20+Math.floor(H(q.k,day(),0x7b)*70);if(C.sfxAt)C.sfxAt("coin",m.pos.x,m.pos.z,{});if(q.k!==1)say(m,["Here, take it! Take it!","That's all I've got, I swear.","Please, I have kids.","Please."][q.k%4],2.4);q.k++;}
      return;
    }
    if(q.phase==="you"){if(q.at>11){say(A,"Hurry it up!",2);K.give(1);}return;}
    if(q.phase==="go"){q.phase="over";q.at=0;S.got=0;A&&(A.cash=(A.cash||0)+q.loot+q.mine,A._coachLoot=true);say(A,"Nobody move until we're gone. Anybody follows us, they're dead.",4);S.leave();return;}
    // ---- they are gone, or they lie there
    if(q.phase==="fight"){if(!men.length){q.phase="won";q.at=0;}else if(q.at>45&&S.mode!=="fight"){q.phase="over";q.at=0;}return;}
    if(q.phase==="won"&&!q.thank&&q.at>2){q.thank=1;const x=X();x.free=true;save();if(q.mine)money(q.mine);const w=q.line.find(m=>!m.dead);say(w||dr,q.took&&q.ring===w?"You got my ring back! Oh, thank you. Thank you, sweetheart.":"Is it over? Are they gone?",5);if(q.mine)note("Your $"+Math.round(q.mine)+" were still in his coat.",4);}
    if(q.phase==="over"||q.phase==="won"){
      const far=q.phase==="won"||!men.length||men.every(m=>hyp(m.pos.x-c.pos.x,m.pos.z-c.pos.z)>34||m.inCar)&&S.mode!=="board";if(!far&&q.at<30)return;if(q.back==null){q.back=0;q.at=0;tell(L,q.phase==="won"?"You ride free from now on. I mean it, any bus, any time. Okay everybody, back on!":"Okay, everybody back on the bus. Take your time. Is anybody hurt?",5);for(const m of q.line)hands(m,false);}
      // (what stands across the road is pushed off it; and if he has taken it, it is gone)
      const k=S.decoy;if(k&&!k.dead&&!k.player&&k.pos&&!q.clear){const r=right(L.P.legs[L.j].p.x?[Math.sin(c.heading||0),Math.cos(c.heading||0)]:[0,1]),o=(k.pos.x-c.pos.x)*r[0]+(k.pos.z-c.pos.z)*r[1];if(o<5.4){k.pos.x+=r[0]*.9*dt;k.pos.z+=r[1]*.9*dt;if(k.group&&k.group.position!==k.pos){k.group.position.x=k.pos.x;k.group.position.z=k.pos.z;}q.at=Math.min(q.at,22);}else q.clear=true;}
      // in again, one after the other
      inAgain(L,q,dt);
      if(q.line.every(m=>m.dead||m._in)&&(aboard()||q.at>26||hyp(p.x-c.pos.x,p.z-c.pos.z)>30)||q.at>60){dismiss(q);L.paid=L.paid||q.me;Q=null;L.phase="hail";L.t=0;L.trap=null;L.quick=true;}
      else if(!q.ask&&q.at>9&&!aboard()&&q.me){q.ask=1;tell(L,q.phase==="won"?"Are you coming?":"Are you getting back on, or are you going after them?",3.5);}
    }
  }
  /* THE OTHER WAY ROUND. He stands before it with a gun, on the road or at a stop. They get out as they did for the others; what each
     has, he has to go and take. There is a box beside the driver with the day's fares in it. No driver of the line forgets the face. */
  const box=L=>FARE*(5+Math.floor(H(L.run.d,L.run.k,0x7d)*7)+L.j*2);
  K.may=()=>{const L=W0.live,c=L&&L.car,P=you(),p=P&&P.pos;if(!L||Q||!armed()||P.driving||P.dead||L.phase==="held"||Math.abs(c.v||0)>.6)return null;const n=local(c,0,6.2),d=doorAt(c);return hyp(d.x-p.x,d.z-p.z)<4.5?d:hyp(n.x-p.x,n.z-p.z)<9?n:null;};
  K.rob=()=>{
    if(!K.may())return false;const L=W0.live,c=L.car,all=C.carOccupantsReal?C.carOccupantsReal(c):[],p=you().pos;L.phase="held";L.t=0;L.s=c._routeDrive?c._routeDrive.s:L.s;stopAt(L,L.s);
    Q={yours:true,t:0,at:0,phase:"off",line:[],inside:all.filter(q=>q!==c.npcDriver).slice(0,5),ring:null,box:box(L),took:0};X().ban=day()+2;X().rob=day();save();tell(L,"Easy, easy! We don't want any trouble, okay?",3.5);
    if(C.cityCrime)try{C.cityCrime(55,{x:p.x,z:p.z,type:"robbery"});}catch(e){}return true;
  };
  const L0=()=>day()*3+(W0.live?W0.live.run.k:0),has=m=>m===Q.ring?140:20+Math.floor(H(m._line,L0(),0x7b)*70);
  const take=(m,no)=>{if(!Q||!Q.yours||m._bare)return;m._bare=true;if(no){Q.spared=true;say(m,"Thank you for letting me keep it. Really, thank you.",4);X().kind=day();return;}const n=has(m);money(n);Q.took+=n;if(C.sfx)C.sfx("coin");say(m,m===Q.ring?"...":["Here, take it! Take it!","That's all I've got, I swear.","Please, I have kids.","Please."][m._line%4],2.4);};
  const cash=()=>{const L=W0.live;if(!Q||!Q.box||!L)return;const n=Q.box;Q.box=0;money(n);Q.took+=n;if(C.sfx)C.sfx("coin");tell(L,"That's all the fares from today. It's twelve bucks a person, that's all there is.",3.5);};
  function yours(L,dt){
    const q=Q,c=L.car,P=you(),p=P.pos;q.t+=dt;q.at+=dt;const dr=driver(L);if(!dr){Q=null;L.phase="hail";return;}hands(dr,q.phase!=="back");if(c._routeDrive)c.v=Math.min(c.v,.2);
    if(q.phase!=="back")for(const m of q.line){if(m.dead||going(m))continue;const o=spot(c,m._line);m.controlled=true;if(hyp(m.pos.x-o.x,m.pos.z-o.z)>.7)errand(m,o.x,o.z);else{const e=local(c,-9,2.2-m._line*1.35);face(m,e.x,e.z);hands(m,true);m.state="idle";m.speed=0;}}
    if(q.phase==="off"){
      if(q.at>1.1&&q.inside.length){q.at=0;const m=q.inside.shift();if(!m.dead){m._line=q.line.length;m._bare=false;q.line.push(m);if(C.carOccupantStepOut)C.carOccupantStepOut(c,m,{state:"idle",stumble:false});if(!q.ring&&m.gender==="f")q.ring=m;
          if(C.interactions&&C.interactions.registerFor&&!m._coachWord){m._coachWord=true;const on=()=>!!(Q&&Q.yours&&Q.line.includes(m)&&!m._bare&&Q.phase!=="back");C.interactions.registerFor(m,{id:"coach-take",slot:"e",prio:131,forceYes:true,campaignSafe:true,label:()=>m===(Q&&Q.ring)?"Take ring":"Rob",canShow:on,onSelect:()=>take(m)});C.interactions.registerFor(m,{id:"coach-keep",slot:"q",prio:130,forceYes:true,campaignSafe:true,label:()=>"Leave ring",canShow:()=>on()&&m===Q.ring,onSelect:()=>take(m,true)});}}return;}
      if(!q.inside.length){q.phase="line";q.at=0;}
    }
    if(q.ring&&!q.said&&!q.ring._bare&&!going(q.ring)&&hyp(q.ring.pos.x-p.x,q.ring.pos.z-p.z)<3.2){q.said=true;say(q.ring,RING+" Take the money, but please let me keep this.",4);}
    const gone=P.driving||P.dead||hyp(p.x-c.pos.x,p.z-c.pos.z)>17,all=q.line.every(m=>m._bare||m.dead)&&!q.box;q.done=all?(q.done||0)+dt:0;
    if(q.phase==="line"&&(gone&&q.at>1||q.done>5||q.at>70)){q.phase="back";q.at=0;q.back=0;for(const m of q.line)hands(m,false);tell(L,"Get in! Go, go, go!",2.5);}
    if(q.phase==="back"){inAgain(L,q,dt,true);if(q.line.every(m=>m.dead||m._in)||q.at>30){dismiss(q);Q=null;L.phase="hail";L.t=0;L.trap=null;L.quick=true;}}
  }
  // in again, one after the other; who does not come by then stays behind and walks
  function inAgain(L,q,dt,run){const c=L.car;if((q.back+=dt)<=.5)return;q.back=0;for(const m of q.line){if(m.dead||m._in)continue;const o=doorAt(c,.2);if(hyp(m.pos.x-o.x,m.pos.z-o.z)>1.5&&q.at<24){errand(m,o.x,o.z,run||q.at>12);continue;}const s=seatFor(c);if(s&&C.carOccupancySeat){m._cbzArc=null;const sit=()=>{C.carSeats.releaseRef(c,m);return!m.dead&&!!C.carOccupancySeat(c,s.id,m,{armed:false});};C.carSeats.claim(c,s.id,{kind:"npc",ref:m});if(C.boardingBoard&&C.boardingBoard(m,c,s.id,ok=>{m._boardOwn=false;if(ok)sit();else C.carSeats.releaseRef(c,m);})){m._boardOwn=true;m._in=true;}else if(sit())m._in=true;}break;}}
  const dismiss=q=>{for(const m of q.line){if(!m._in&&!m.dead){m.controlled=false;if(C.leave&&C.leave.go)C.leave.go(m,{tag:"coach"});}m._in=m._line=null;}};
  // what he can say to it
  K.give=all=>{
    const q=Q;if(!q||q.phase!=="you")return;const A=q.S.menNow()[0],cash=Math.floor(g.cash||0);let n=0;
    if(all)n=Math.min(900,Math.round(cash*(all===1?1:.7)));else{const lucky=H(day(),cash,0x7c)<(cash<150?.8:.45);if(lucky)n=Math.min(cash,4);else{n=Math.min(1500,cash);if(C.cityHurtPlayer)try{C.cityHurtPlayer(12,A.pos.x,A.pos.z,"hit with a pistol");}catch(e){}}say(A,lucky?"Four dollars? That's all you've got? Jesus. Keep it.":"What's this in your shoe? You think I'm stupid?",4);}
    if(n>0){money(-n);q.mine+=n;if(C.sfx)C.sfx("coin");}if(all)say(A,n>40?"Smart move.":"That's it? Wow, you're broke.",3);q.phase="go";q.at=-1.6;
  };
  K.spare=()=>{const q=Q;if(!q||q.phase!=="line"||q.kept||!q.r1||(g.cash||0)<80)return;money(-80);q.loot+=80;q.kept=true;q.k++;q.at=0;X().kind=day();save();say(q.S.menNow()[0],"Eighty bucks? That ring's not even worth twenty. Deal. You can keep it, grandma.",4.5);};
  const words=()=>{
    const q=Q,L=W0.live;if(q&&q.yours){if(q.phase==="back")return null;const p=you().pos,m=q.line.filter(m=>!m._bare&&!m.dead).sort((a,b)=>hyp(a.pos.x-p.x,a.pos.z-p.z)-hyp(b.pos.x-p.x,b.pos.z-p.z))[0],d=doorAt(L.car);
      if(m&&hyp(m.pos.x-p.x,m.pos.z-p.z)<2.6)return m===q.ring?{name:"",set:[{id:"coach-take",label:"Take ring",fn:()=>take(m)},{id:"coach-keep",label:"Leave ring",fn:()=>take(m,true)}]}:{name:m.nameKnown&&m.name||"",set:[{id:"coach-take",label:"Rob",fn:()=>take(m)}]};
      return q.box&&hyp(d.x-p.x,d.z-p.z)<3?{name:"",set:[{id:"coach-box",label:"Take cash box",fn:cash}]}:null;}
    if(q&&L&&L.phase==="held"){const n=q.S.menNow().length,who="";
      if(q.phase==="off"&&aboard()&&!q.inside.length)return{name:who,set:[{id:"coach-out",label:"Get out",fn:()=>C.cityVehicleGetOut&&C.cityVehicleGetOut()}]};
      if(q.phase==="line"&&q.r1&&!q.kept&&(g.cash||0)>=80)return{name:"",set:[{id:"coach-ring",label:"Pay $80",fn:K.spare}]};
      if(q.phase==="you")return{name:who,set:[{id:"coach-give",label:"Give money",fn:()=>K.give(2)},{id:"coach-hide",label:"Hide money",fn:()=>K.give(0)}]};return null;}
    if(K.may())return{name:"Coach",set:[{id:"coach-rob",label:"Rob coach",fn:K.rob}]};
    if(armed())return null;
    // its door stands open, and he stands before it: that comes before whoever waits beside him
    if(L&&!q&&!you().driving&&!you().dead&&/stand|hail/.test(L.phase)){const p=you().pos,d=doorAt(L.car);if(!you()._doorArc&&hyp(d.x-p.x,d.z-p.z)<4)return{name:"Coach to "+toward({run:L.run,j:L.j},2).join(", "),set:[{id:"coach-in",label:X().free||L.paid?"Get in":"Get in $"+FARE,fn:K.getIn}]};}
    return K.maySleep()?{name:"To "+toward({run:L.run,j:L.j},2).join(", then "),set:[{id:"coach-sleep",label:"Sleep",fn:K.sleep}]}:null;
  };
  K.words=words;
  // at the stop, with nothing there yet: the next two (whoever asks him something meanwhile comes before)
  const waits=()=>{const P=you();if(K.asleep||P.driving||P.dead||(P._fighting||0)>0||(g.wanted|0)>0||Q||aboard())return null;const s=stopBy(2.6);if(!s||standsAt(s))return null;const L=F.coachNext(s.key,now()+.05).slice(0,2);return L.length?{name:"Next coach",set:L.map((q,i)=>({id:i?"coach-wait2":"coach-wait",label:hm(q.at)+", "+toward(q,1)[0],fn:()=>K.wait(s,q)}))}:null;};
  function offer(m){if(!m||m._coachWord||!C.interactions||!C.interactions.registerFor)return;m._coachWord=true;for(const i of [0,1])C.interactions.registerFor(m,{id:"coach-word"+i,slot:i?"q":"e",prio:131-i,forceYes:true,campaignSafe:true,label:()=>(words()||{set:[]}).set[i]?.label||"",canShow:()=>!!(Q&&!m.dead&&words()&&words().set[i]),onSelect:()=>{const w=words();if(w&&w.set[i])w.set[i].fn();}});}

  // ---------------------------------------------------------------- waiting for it
  const stopBy=r=>{const p=you().pos;let b=null,bd=r||6;for(const s of spots.values()){const d=Math.min(hyp(s.wait.x-p.x,s.wait.z-p.z),hyp(s.shelter.x-p.x,s.shelter.z-p.z));if(d<bd){bd=d;b=s;}}return b;};
  const standsAt=s=>{const L=W0.live;return!!(L&&L.phase==="stand"&&L.P.stops[L.j]===s&&hyp(L.car.pos.x-s.x,L.car.pos.z-s.z)<6);};
  K.wait=(s,q)=>{
    if(K.asleep)return;const d=q.at-now()-.24;if(d<=0){note("It's almost here",2);return;}K.asleep=true;
    K.veil(()=>{K.asleep=false;const L=W0.live;if(L&&!aboard())let_(L,true);let h=d;
      // (a night on a bench is a night outdoors: city/nightstreet.js says what comes of it)
      const N=C.nightStreet,at=clock(),n=d>1.2&&(at>=21||at<4.5)&&N&&N.sleep?(()=>{try{return N.sleep({kind:"ground",x:you().pos.x,z:you().pos.z});}catch(e){return null;}})():null;
      if(n&&n.broken&&n.phase!=null&&C.dayPhase){h=Math.min(d,(((n.phase-C.dayPhase())%1+1)%1)*24);}if(C.advanceClock)C.advanceClock(h/24);if(n&&n.after)try{n.after();}catch(e){}if(n&&n.note)note(n.note,4);else if(d>.5)note(hm(now())+". Here it comes",3.5);look(true);},700);
  };
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const D=C.dockWords=C.dockWords||[],mine=()=>C.touchMode===false?null:words();mine.seated=mine.armed=true;D.unshift(mine);let wt=0,wv=null;D.push(()=>{if(C.touchMode===false)return null;if(wt--<=0){wt=6;wv=waits();}return wv;});
    if(F.localNews)F.localNews.push(["coachring",14,()=>X().kind!=null&&day()-X().kind<9,"Mrs. Amery's telling everybody about the guy who paid those robbers eighty dollars so she could keep her ring. Was that you?"],["coachwon",14,()=>!!X().free,"You're the one who stopped those guys on the night bus! My sister was on there. Thank you."]);
    const next=(r,i)=>{const L=F.coachNext(r.s.key,now()+.05);return L[i]||null;},long=q=>"Wait for the "+hm(q.at)+" to "+toward(q,1)[0];
    I.registerFixtures({id:"coach",kind:"coach",prio:12,list:()=>{
        const L=W0.live,P=you(),p=P&&P.pos,o=[];if(!p||P.driving||P.dead||P._doorArc)return null;const rob=K.may();if(rob)o.push({w:"rob",x:rob.x,y:1.3,z:rob.z});else if(L&&(/stand|hail/.test(L.phase)&&!Q||Q&&Q.yours&&Q.box)){const d=doorAt(L.car);if(hyp(d.x-p.x,d.z-p.z)<4)o.push({w:Q?"box":"in",x:d.x,y:1.3,z:d.z});}
        const s=stopBy();if(s&&!standsAt(s)&&!o.length)o.push({w:"stop",s,x:s.wait.x,y:1.4,z:s.wait.z});return o.length?o:null;},
      reach:()=>5.5,dot:()=>-1,name:r=>{if(r.w==="rob")return"The coach";if(r.w==="box")return"Beside the driver";if(r.w==="in")return"The coach to "+toward({run:W0.live.run,j:W0.live.j},2).join(", ");const q=next(r,0);return q?LINES[q.run.l].name+", "+hm(q.at)+": "+toward(q,3).join(", "):"Coach stop";},
      verbs:[{id:"coach-in",slot:"e",prio:12,label:()=>X().free||W0.live&&W0.live.paid?"Get in":"Get in $"+FARE,canShow:r=>r.w==="in",onSelect:()=>K.getIn()},{id:"coach-rob",slot:"e",prio:13,label:()=>"Rob coach",canShow:r=>r.w==="rob",onSelect:()=>K.rob()},{id:"coach-box",slot:"e",prio:13,label:()=>"Take cash box",canShow:r=>r.w==="box",onSelect:cash},
        {id:"coach-wait",slot:"e",prio:11,label:r=>long(next(r,0)),canShow:r=>r.w==="stop"&&!!next(r,0)&&(g.wanted|0)<1,onSelect:r=>K.wait(r.s,next(r,0))},
        {id:"coach-wait2",slot:"q",prio:10,label:r=>long(next(r,1)),canShow:r=>r.w==="stop"&&!!next(r,1)&&(g.wanted|0)<1,onSelect:r=>K.wait(r.s,next(r,1))}]});
    if(typeof addEventListener==="function")addEventListener("keydown",e=>{if(e.repeat||(e.key||"").toLowerCase()!=="e"||C.cityMenuOpen||!you()||!you().driving)return;const w=words();if(w){e.preventDefault();w.set[0].fn();}});
  }

  // a new life begins with it at the kerb: it has put him down, and goes
  K.first=s=>{const P=F.coachPlan(0,1),j=P.seq.indexOf("W"),q=P.stops[j],r={l:0,k:1,d:day(),way:1,t0:now()-P.T[j][0],id:"0."+day()+".1"};if(W0.live)let_(W0.live,true);W0.world=C.city&&C.city.arena;const L=make(r,{P,j,stand:true,x:q.x,z:q.z,h:q.h});if(L){L.wait=s;}return L;};
  K.anew=()=>{ASK.length=0;Q=null;K.asleep=false;if(W0.live)let_(W0.live,true);D().coach=null;};
  K.step=dt=>{
    const A=C.city&&C.city.arena;if(W0.world!==A){W0.world=A;W0.live=null;Q=null;W0.off=null;ASK.length=0;}const L=W0.live;if(L)step(L,dt);
    const o=W0.off;if(o&&!going(o.who)&&(o.t-=dt)<0){W0.off=null;if(!o.who.dead&&C.leave&&C.leave.go)C.leave.go(o.who,{tag:"coach"});}
    if((W0.acc+=dt)<.5)return;W0.acc=0;wire();if(!W0.live&&!K.asleep)look();for(const a of ASK.slice())if(!a.ped&&now()>a.till)drop(a,null);
  };
  C.onUpdate(41.875,dt=>{if(!C.city||!C.city.arena||!you()||!you().pos||g.mode!=="city"||g.state&&g.state!=="playing")return;K.step(Math.min(dt||0,.1));});
})(window.CBZ);

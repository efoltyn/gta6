/* They come for your town. What he holds somebody else wants, and he does not live round the corner: he has to drive.

   At night, now and then, a crew of another town gets into a truck. The night desk of the motel there sees it, and rings. From
   then on he has as long as the road is. If he is there, they get out before his house and it is fought (city/gangs.js
   cityGangLand); if he is not, it is counted, and somebody tells him.

   On the way they are four men in a truck on an empty road. Whoever stands across it, or shoots, has them out there and not before
   his house; if they are too few afterwards they go home, and the town reads it in the morning.

   Only for a town where he has a house: one that is his because its shops pay him stays quiet. One clock for everybody who comes
   for what is his (gangs.js asks cityGangComeBy); by day, or with nobody to send, it is left to the crews round the corner.

     F.byHighway(a, b)      the highways from one place to another, as corners [{x,z}, ...]; pure
     F.laneOf(pts, side)    those corners as one drives them, on the right-hand side; pure
     F.comersWho(o)         who comes for which house, or null: { gang, lot, town, from, n }; pure
     F.comers               { on: the ones on the road now, set(who), step(dt), end(word) }
   Kept with the first hour: F.first.comers { log: [[day, town, crew, from, word, men]] }                                    */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.routes||!F.places)return;
  const hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,LANE=5.4,FAR=2900,LEAST=2,MOST=5,V=16.5,TOP=19;
  // ---------------------------------------------------------------- the road, as corners: every crossing and every end of a highway is one
  let net=null;
  function nodes(){
    if(net)return net;const N=[],R=F.routes.map(([a,b,u,v])=>({v:a===u,c:a===u?a:b,lo:a===u?Math.min(b,v):Math.min(a,u),hi:a===u?Math.max(b,v):Math.max(a,u),on:[]})),at=(x,z)=>{let k=N.findIndex(n=>hyp(n.x-x,n.z-z)<1);if(k<0){k=N.length;N.push({x,z,to:[]});}return k;};
    for(const r of R)for(const t of [r.lo,r.hi])r.on.push(at(r.v?r.c:t,r.v?t:r.c));for(const a of R)if(a.v)for(const b of R)if(!b.v&&b.c>=a.lo-1&&b.c<=a.hi+1&&a.c>=b.lo-1&&a.c<=b.hi+1){const k=at(a.c,b.c);a.on.push(k);b.on.push(k);}
    for(const r of R){const L=[...new Set(r.on)].sort((p,q)=>r.v?N[p].z-N[q].z:N[p].x-N[q].x);for(let i=1;i<L.length;i++){N[L[i-1]].to.push(L[i]);N[L[i]].to.push(L[i-1]);}}
    return net={N,R};
  }
  const onto=(p)=>{let b=null,bd=1e9;for(const r of nodes().R){const x=r.v?r.c:Math.max(r.lo,Math.min(r.hi,p.x)),z=r.v?Math.max(r.lo,Math.min(r.hi,p.z)):r.c,d=hyp(x-p.x,z-p.z);if(d<bd){bd=d;b={x,z,r,d};}}return b;};
  F.byHighway=(a,b)=>{
    const {N}=nodes(),A=onto(a),B=onto(b);if(!A||!B)return null;const same=(p,r)=>Math.abs((r.v?p.x:p.z)-r.c)<1&&(r.v?p.z>=r.lo-1&&p.z<=r.hi+1:p.x>=r.lo-1&&p.x<=r.hi+1);
    if(A.r===B.r||same(A,B.r)||same(B,A.r))return bent([{x:A.x,z:A.z},{x:B.x,z:B.z}]);
    const D=N.map(n=>same(n,A.r)?hyp(n.x-A.x,n.z-A.z):1e9),P=N.map(()=>-1),done=N.map(()=>false);let best=-1,bd=1e9;
    for(;;){let k=-1,kd=1e9;for(let i=0;i<N.length;i++)if(!done[i]&&D[i]<kd){kd=D[i];k=i;}if(k<0||kd>=bd)break;done[k]=true;if(same(N[k],B.r)){const d=kd+hyp(N[k].x-B.x,N[k].z-B.z);if(d<bd){bd=d;best=k;}}for(const j of N[k].to){const d=kd+hyp(N[j].x-N[k].x,N[j].z-N[k].z);if(d<D[j]){D[j]=d;P[j]=k;}}}
    if(best<0)return null;const W=[];for(let k=best;k>=0;k=P[k])W.unshift({x:N[k].x,z:N[k].z});const L=[{x:A.x,z:A.z},...W,{x:B.x,z:B.z}].filter((p,i,q)=>!i||hyp(p.x-q[i-1].x,p.z-q[i-1].z)>2);
    // (straight on is no corner)
    return bent(L.filter((p,i)=>!i||i===L.length-1||Math.abs((L[i+1].x-p.x)*(p.z-L[i-1].z)-(L[i+1].z-p.z)*(p.x-L[i-1].x))>1));
  };
  // and the road between two corners is not a ruler: its own curves, between them (world.js F.way)
  function bent(L){
    if(!F.way)return L;const O=[L[0]];
    for(let i=1;i<L.length;i++){
      const a=L[i-1],b=L[i],up=Math.abs(a.x-b.x)<1,n=F.routes.findIndex(([x,z,u,v])=>up?x===u&&Math.abs(x-a.x)<1&&Math.min(a.z,b.z)>=Math.min(z,v)-1&&Math.max(a.z,b.z)<=Math.max(z,v)+1:z===v&&Math.abs(z-a.z)<1&&Math.min(a.x,b.x)>=Math.min(x,u)-1&&Math.max(a.x,b.x)<=Math.max(x,u)+1);
      if(n>=0){const s=up?a.z:a.x,e=up?b.z:b.x,lo=Math.min(s,e),hi=Math.max(s,e),P=F.wayLine(n,24).filter(p=>{const t=up?p.z:p.x;return t>lo+2&&t<hi-2;});if(e<s)P.reverse();for(const p of P)O.push({x:p.x,z:p.z});const q=F.wayPoint(n,e);O.push({x:q.x,z:q.z});}else O.push(b);
    }
    const f=F.onWay(L[0].x,L[0].z);O[0]={x:f.x,z:f.z};return O;
  }
  F.laneOf=(W,side)=>{const o=side||LANE,U=[];for(let i=1;i<W.length;i++){const d=hyp(W[i].x-W[i-1].x,W[i].z-W[i-1].z)||1;U.push([(W[i].x-W[i-1].x)/d,(W[i].z-W[i-1].z)/d]);}const r=u=>[-u[1],u[0]];
    return W.map((p,i)=>{const a=U[Math.max(0,i-1)],b=U[Math.min(U.length-1,i)],ra=r(a),rb=r(b);const q=o/Math.max(.3,1+ra[0]*rb[0]+ra[1]*rb[1]);return i===0||i===W.length-1?{x:p.x+(i?ra:rb)[0]*o,z:p.z+(i?ra:rb)[1]*o}:{x:p.x+(ra[0]+rb[0])*q,z:p.z+(ra[1]+rb[1])*q};});};
  const length=W=>W.reduce((s,p,i)=>i?s+hyp(p.x-W[i-1].x,p.z-W[i-1].z):0,0);

  // ---------------------------------------------------------------- who, and for which house
  const townOf=F.townOfLot=l=>{const m=l&&/^frontier(\d+)$/.exec(typeof l.district==="string"?l.district:"");return m?+m[1]:l&&l.grid&&l.plan?0:-1;};
  const spare=q=>(q.bench||[]).reduce((s,b)=>s+Math.max(0,(b.ranks||[]).length-1),0);
  /* o: { houses, crews, friends(id), took: whom he took his ground from, day }. The one he took it from if they can still send
     somebody, else whoever is near and has most against him. Two of them at least, and nobody from the same town. */
  F.comersWho=o=>{
    let b=null,bs=-1e9;for(const q of o.crews||[]){
      if(!q||q.isPlayer||q.absorbed||q.playerFriendly||q.kind==="militia"||q.warRemain>0||o.friends&&o.friends(q.id))continue;const n=spare(q);if(n<LEAST)continue;
      for(const l of o.houses){const t=townOf(l);if(t<0||(q.turf||[]).some(k=>townOf(k)===t))continue;
        for(const k of q.turf||[]){const f=townOf(k),m=(q.bench||[]).find(e=>e.lot===k);if(f<0||f===t||!m)continue;const W=F.byHighway({x:k.cx,z:k.cz},{x:l.cx,z:l.cz});if(!W)continue;const d=length(W);if(d>FAR)continue;
          const s=-d/100+(o.took===q.id?26:0)+(q.hostility||0)*6-(q.standing||0)*.12+H(o.day||0,f*17+t,0xca1)*9;if(s>bs){bs=s;b={gang:q,lot:l,town:t,from:f,start:k,n:Math.min(MOST,n,3+(q.hostility>1||o.took===q.id?2:H(t,o.day||0,0xca2)<.5?1:0)),W,len:d};}}}}
    return b;
  };

  // ================================================================ on the road
  if(!C.onUpdate||!C.roadGraph)return;
  const RG=C.roadGraph,g=C.game||{},phone=C.deviceClass==="phone"||!!C.isMobileDevice,X=()=>{const D=F.first||(F.first={});return D.comers||(D.comers={log:[]});},save=()=>{try{F.save&&F.save();}catch(e){}},day=()=>C.dayCount?C.dayCount()|0:0,hrs=()=>day()*24+((C.cityHour?C.cityHour():12)+18)%24,clock=()=>C.citySunHour?C.citySunHour():12,dark=()=>{const h=clock();return h>=20.2||h<4.6;};
  const crew=q=>"the "+String(q&&q.name||"others").replace(/^the /i,""),Crew=q=>"T"+crew(q).slice(1),town=i=>F.towns&&F.towns[i]&&F.towns[i].name||F.places[i][0],NUM=["","one","two","three","four","five","six"],unseen=(x,z)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:F.height(x,z),z});
  const ring=(from,text)=>{if(C.phoneNotify)try{C.phoneNotify({app:"messages",from,text,priority:2});}catch(e){}},desk=i=>{const m=(F.motels||[]).find(q=>q.town===i);return m?m.name+", night desk":"Somebody in "+town(i);};
  const me=()=>(C.cityGangs||[]).find(q=>q&&q.isPlayer),houses=()=>{const pg=me();return pg&&pg.turf?pg.turf.filter(l=>l&&!l.demolished&&townOf(l)>=0):[];};
  const K=F.comers={on:null,why:""};let LEFT=[],acc=0,world=null,told=null;
  // the last of the way: to the kerb before the house. Most crew houses stand by the highway; to the others it is a street or two
  function way(w){
    const e=onto({x:w.lot.cx,z:w.lot.cz}),by=e&&e.d<46,L=F.laneOf(w.W),n=L.length,a=L[n-2],b=L[n-1],d=hyp(b.x-a.x,b.z-a.z);
    // (before the house it goes over onto the edge of the road)
    if(by&&d>70){const u=[(b.x-a.x)/d,(b.z-a.z)/d];L.splice(n-1,1,{x:b.x-u[0]*34,z:b.z-u[1]*34,r:30},{x:b.x-u[1]*3.2,z:b.z+u[0]*3.2});}
    const p=RG.path(L.map(q=>({x:q.x,z:q.z})),L.map((q,i)=>i&&i<L.length-1?q.r||10:0),null);return{p,by,len:p.len};
  }
  K.set=w=>{
    if(!w||K.on)return false;const Y=way(w);world=C.city&&C.city.arena;K.on=Object.assign({},w,Y,{phase:"far",t:0,h:hrs(),s:0,men:[],car:null,at:0,seen:false});K.why="";
    ring(desk(w.from),["Hey, "+NUM[w.n]+" guys from "+crew(w.gang)+" just got in a truck outside my place, and they've got guns. I heard one of them say "+town(w.town)+". I think they're coming for your house.","I just saw a truck leave with "+NUM[w.n]+" guys from "+crew(w.gang)+" in it. They asked me how far it is to "+town(w.town)+". Don't you have a house there?"][Math.floor(H(day(),w.from,0xca3)*2)]);return true;
  };
  C.cityGangComeBy=()=>{
    if(K.on||!dark()||(g.wanted|0)>=3||C.player&&C.player.dead||!C.cityGangMuster||!C.cityGangLand)return false;const L=houses();if(!L.length)return false;
    return K.set(F.comersWho({houses:L,crews:C.cityGangs||[],friends:id=>!!(C.cityAreAllied&&C.cityAreAllied("player",id)),took:g.playerGang&&g.playerGang.tookFrom,day:day()}));
  };
  const up=m=>m&&!m.dead&&!(m.ko>0)&&!m.restraint&&!m.surrender&&!m._gone,living=R=>R.men.filter(up),actor=()=>C.city&&C.city.playerActor;
  // how it ended, for whoever talks about it tomorrow
  function finish(word){const R=K.on;if(!R)return;K.on=null;K.why=word;if(/held|lost|stopped|turned/.test(word)){const x=X();x.log.push([day(),R.town,String(R.gang.name||"").replace(/^the /i,""),R.from,word,R.n]);if(x.log.length>8)x.log.shift();talk();save();}
    if(R.car)LEFT.push(R.car);if(R.men.length&&C.cityGangRelease)C.cityGangRelease(R.men.filter(m=>m&&!m.dead));}
  K.end=finish;
  function counted(R){
    const L=R.lot,M=living(R),his=(C.cityPlayerGangMembers?C.cityPlayerGangMembers():[]).filter(m=>up(m)&&m._post&&m._post.kind!=="follow"&&(m._post.lot===L||hyp((m._post.x!=null?m._post.x:m.pos.x)-L.cx,(m._post.z!=null?m._post.z:m.pos.z)-L.cz)<70)).length;
    const r=C.cityGangCount?C.cityGangCount({gang:R.gang,n:M.length||R.n,men:M.length?M:null,lot:L}):{word:"held",his:[]};R.men=[];
    // (whoever of his is alive rings by himself, gangs.js. If nobody is, somebody else has seen the door)
    if(r.word==="lost"&&his<=r.his.length)ring(desk(R.town),his?"There was a big shootout at your place. "+Crew(R.gang)+" are in there now. I'm sorry, I don't think any of your people made it.":"Somebody moved into your place tonight. It's "+crew(R.gang)+". There was nobody there to stop them.");finish(r.word);}
  const drive=(R,s)=>{const c=R.car,p=R.p,cap=p.caps(TOP,3.2,3.2,1),e=p.n-1;for(let i=0;i<p.n;i++)cap[i]=Math.min(cap[i],Math.sqrt(2*2.4*Math.max(0,p.len-p.s[i]))+.6);F.roadmen.roll(c);R.s=s;C.cityRouteDrive(c,{mode:"goto",goalX:p.x[e],goalZ:p.z[e],topV:TOP,offRoadTopV:TOP,heed:true,pull:3,brakeA:8,stopDist:0,allowOffRoad:true,route:{P:p,capC:cap,kind:"road",calm:true,tx:p.x[e],tz:p.z[e],at:C.now||0,ver:0},s,dirty:false});if(c._routeDrive){c._routeDrive.s=s;c._routeDrive.dirty=false;}};
  // the truck, where he does not see it come
  function appear(R,o){const c=F.roadmen&&F.roadmen.make&&F.roadmen.make(o.x,o.z,o.h,"Bison Rampart",[0x2c3136,0x4a3a2e,0x37422f,0x5a2f2a][Math.floor(H(R.from,R.town,0xca4)*4)]);if(!c)return;c._persist=true;R.car=c;R.phase="road";c.heading=o.h;c.v=14;drive(R,R.s);}
  /* The men themselves. Until the truck has a body there is a painted one at the wheel (a phone builds it from sixty metres); then they
     come off their town's list, and whoever dies from here on is missing there. */
  function man_(R){
    if(R.men.length||R.tried)return;const c=R.car;if(c._deferred||c._shed||!c._occFrame||!C.carOccupancySeat)return;R.tried=true;const S=C.carSeats&&C.carSeats.of(c),L=S?S.seats.slice().sort((a,b)=>(b.isDriver?1:0)-(a.isDriver?1:0)||a.row-b.row):[];
    R.men=C.cityGangMuster(R.gang,Math.min(R.n,L.length||1),{x:c.pos.x,y:c.pos.y||0,z:c.pos.z})||[];if(!R.men.length)return;if(C.carOccupancyClear)C.carOccupancyClear(c);R.men.forEach((m,k)=>{m.controlled=true;if(C.actorHolster)C.actorHolster(m,true);if(!L[k]||!C.carOccupancySeat(c,L[k].id,m,{armed:true,spawned:false}))m._walks=true;});if(R.men[0])c.npcDriver=R.men[0];
  }
  const sits=(m,c)=>m.inCar===c||m._occCar===c||m._cbzSeat&&m._cbzSeat.veh===c;
  // (they were painted yet when it burnt: they are missing at home all the same)
  function missing(R){let n=R.n;for(const b of R.gang.bench||[])while(n>0&&b.ranks.length>1){b.ranks.shift();n--;}}
  // what stands in front of it: he, his car, or any car nobody sits in
  const ahead=(c,q)=>{const x=q.x-c.pos.x,z=q.z-c.pos.z,h=c.heading||0,f=x*Math.sin(h)+z*Math.cos(h);return f>0&&f<17&&Math.abs(x*Math.cos(h)-z*Math.sin(h))<5;},bars=c=>ahead(c,C.player.pos)||(C.cityCars||[]).some(o=>o&&o!==c&&o.pos&&(o.player||!o.ai&&!(o.npcDriver&&!o.npcDriver.dead))&&ahead(c,o.pos));
  const pose=(m,p)=>{if(m.char&&C.setCharPose&&m.char.pose!==p)C.setCharPose(m.char,p);};
  // one after another, the driver last. -> true: they stand
  function out(R,each){
    const c=R.car,inside=c?R.men.filter(m=>!m.dead&&sits(m,c)):[];if(inside.length){if(R.at>.55){R.at=0;const m=inside[inside.length-1];if(C.carOccupantStepOut)C.carOccupantStepOut(c,m,{state:"idle",stumble:false});m.inCar=null;m.controlled=true;if(m._holstered&&C.actorHolster)C.actorHolster(m,false);}return false;}
    let all=true;for(const m of R.men){if(m.dead||!F.kerbAfoot(m)&&R.at<6){all=all&&!!m.dead;continue;}if(each&&!m._met){m._met=true;each(m);}}return all;
  }
  /* He has them on the road. The truck rolls out if there is nobody left at the wheel; who can, gets out and fights him there. */
  function meet(R,why){const c=R.car;R.phase="meet";R.at=0;R.t0=R.t;R.why=why;R.away=0;for(const m of R.men)m._met=false;if(c&&!c.dead){const d=c.npcDriver,v=Math.abs(c.v||0);if(C.cityClearRouteDrive)C.cityClearRouteDrive(c,false);c._routeDrive=null;c.ai=false;c._crewIn=false;if(d&&!up(d)||v>1){c.npcDriver=null;c._runaway=v>1;c.wreckT=v>1?4:0;}else F.roadmen.stop(c);}}
  const attack=m=>{m.controlled=false;pose(m,"stand");const a=actor();if(a){m.rage=a;m.state="fight";}};
  // nobody left to fight on the road: back into the truck, if it still goes, and on to where they were going
  function again(R){
    const c=R.car,L=living(R);if(!c||c.dead||c.player||c.owned||c.stolen||!L.length||(c.occ&&c.occ.seats||[]).some(s=>s.ped&&s.ped.dead)||!unseen(c.pos.x,c.pos.z)||!L.every(m=>unseen(m.pos.x,m.pos.z)))return false;
    const S=C.carSeats&&C.carSeats.of(c),Q=S?S.seats.slice().sort((a,b)=>(b.isDriver?1:0)-(a.isDriver?1:0)||a.row-b.row):[];R.men=L;R.n=L.length;for(const [k,m] of L.entries()){m.rage=null;m.state="idle";m.controlled=true;if(Q[k])C.carOccupancySeat(c,Q[k].id,m,{armed:true,spawned:false});}c.npcDriver=L[0];R.phase="road";R.still=0;R.at=0;drive(R,R.s);return true;
  }
  function step(R,dt){
    const P=C.player,p=P.pos,L=R.lot,home=hyp(L.cx-p.x,L.cz-p.z),h=hrs(),slept=Math.max(0,(h-R.h)*120-dt);R.h=h;R.t+=dt;R.at+=dt;
    if(R.phase!=="fight"&&!houses().includes(L)){finish("gone");return;}                                 // (it is not his any more: somebody else was quicker)
    if(R.phase==="far"){
      if(slept>20){R.s=Math.min(R.len,R.s+V*slept);R.at+=slept;}                                         // (he has slept: they have not)
      R.s=Math.min(R.len,R.s+V*dt);const o=RG.pathAt(R.p,R.s),d=hyp(o.x-p.x,o.z-p.z),near=phone?205:235;if(d<470&&(d>near||d>80&&unseen(o.x,o.z))){appear(R,o);return;}
      if(R.s>=R.len){if(home>420)counted(R);else if(d>30&&unseen(o.x,o.z))appear(R,o);else if(R.at>R.len/V+60)counted(R);}return;
    }
    const c=R.car;
    if(R.phase==="road"||R.phase==="street"){
      if(!c||c._scrapped){finish("away");return;}const d=hyp(c.pos.x-p.x,c.pos.z-p.z),v=Math.abs(c.v||0);
      // it burns, it is his, there is nobody at the wheel, or somebody is out of it already
      if(c.dead||c.player){if(R.men.length)meet(R,"car");else{if(c.dead)missing(R);finish("stopped");}return;}
      if(R.men.length&&(!up(R.men[0])||R.men.some(m=>!m.dead&&!m._walks&&!sits(m,c)))){meet(R,"shot");return;}
      if(c._routeDrive&&R.phase==="road")R.s=c._routeDrive.s||R.s;if(d<75||d<160&&!R.men.length&&!R.tried&&!c._deferred&&C.unseen(c.group))man_(R);
      if(d>540&&F.vehicleHidden(c)){if(C.cityScrapCar)C.cityScrapCar(c);R.car=null;const M=R.men;R.men=[];R.tried=false;if(M.length&&C.cityGangRelease){R.n=Math.max(1,M.filter(m=>!m.dead).length);C.cityGangRelease(M);}if(R.phase==="street")R.s=R.len;R.phase="far";R.at=0;return;}
      if(R.phase==="road"&&!R.by&&R.len-R.s<26&&F.streetDrive){R.phase="street";R.at=0;const b=L.building,q=b&&b.door||L.door||{x:L.cx,z:L.cz};c._routeDrive=null;F.streetDrive(c,R.town,{x:q.x+(q.nx||0)*7,z:q.z+(q.nz||0)*7},11,12);return;}
      const there=R.phase==="road"?R.len-R.s<3&&v<1:hyp(c.pos.x-L.cx,c.pos.z-L.cz)<32&&v<.8||R.at>70;if(there){F.roadmen.stop(c);R.phase="out";R.at=0;man_(R);if(!R.men.length&&!R.tried)R.phase="wait";return;}
      // something is across the road. If it is he, they get out; if not, they get round it, or it is as if they had walked the rest
      R.still=v<.7?(R.still||0)+dt:0;if(R.still>3.4&&d<60&&R.men.length&&bars(c)){if(F.speak)F.speak(R.men[1]||R.men[0],["That's him! Everybody out!","There he is! Go, go, go!"][R.town%2],3);meet(R,"barred");return;}if(R.still>24){R.still=0;if(home>420)counted(R);else{F.roadmen.stop(c);R.phase="out";R.at=0;man_(R);}}
      return;
    }
    if(R.phase==="meet"){
      if(c&&!c.dead&&!c.player){const v=Math.abs(c.v||0);if(v>1.2&&R.at<6&&R.men.some(m=>!m.dead&&sits(m,c)))return;if(c._runaway||v>0){c._runaway=false;c.wreckT=0;F.roadmen.stop(c);}}
      const stand=out(R,attack),O=living(R);if(!O.length){finish(R.men.every(m=>m.dead)?"stopped":"turned");return;}if(!stand)return;
      // two of four are down: nobody dies on a road for another town's house
      if(R.men.length>2&&O.length<=R.men.length/2||R.men.length<=2&&O.length<R.men.length||R.t-R.t0>150){for(const m of O){m.rage=null;m.state="flee";m.fear=8;}finish("turned");return;}
      const d=hyp((c||O[0]).pos.x-p.x,(c||O[0]).pos.z-p.z);R.away=d>150||P.dead?(R.away||0)+dt:0;if(R.away>5){if(again(R))return;if(R.away>50)finish("turned");}return;
    }
    // (its body is not there yet: he stands far off. They get out when it is, or he goes away and it is counted)
    if(R.phase==="wait"){if(home>420){counted(R);return;}man_(R);if(R.men.length){R.phase="out";R.at=0;}else if(R.at>40)counted(R);return;}
    if(R.phase==="out"){if(!out(R))return;R.phase="walk";}
    if(R.phase==="walk"){
      for(const m of R.men){m.controlled=false;m._walks=false;}const sent=R.men.length;R.men=living(R);if(!R.men.length){finish(sent?"held":"away");return;}const ok=C.cityGangLand({gang:R.gang,men:R.men,lot:L,done:(w,m)=>{if(K.on===R)finish(w==="away"&&m?m.word:w);}});if(!ok){finish("away");return;}R.phase="fight";R.at=0;return;
    }
    if(R.phase==="fight"&&R.at>260)finish("held");
  }
  // what stands about afterwards goes when nobody looks: a truck he has taken is his
  function sweep(){const p=C.player.pos;LEFT=LEFT.filter(c=>{if(!c||c.player||c.owned||c.stolen||c._scrapped)return false;if(hyp(c.pos.x-p.x,c.pos.z-p.z)>150&&F.vehicleHidden(c)){if(C.cityScrapCar)C.cityScrapCar(c);return false;}return true;});}
  K.step=dt=>{if(LEFT.length)sweep();if(K.on)step(K.on,dt);};
  /* What is said of it in the morning: in the town they came for, and in the one they came from (locals.js tells each line twice) */
  const NEWS=F.localNews||null;let SAYS=[];
  function talk(){
    if(!NEWS)return;for(const q of SAYS){const i=NEWS.indexOf(q);if(i>=0)NEWS.splice(i,1);}SAYS=[];
    for(const [d,t,name,from,word,n] of X().log){const has=()=>houses().some(l=>townOf(l)===t),on=()=>day()>d&&day()<=d+5&&(word==="held"?has():word!=="lost"||!has()),many=NUM[n]||"some",a=town(from),b=town(t);
      const here={held:"The "+name+" drove all the way from "+a+" last night to take your house. We were on the floor the whole time. I'm glad you held them off.",lost:"I hate to tell you, but some guys from "+a+" took over your house last night. It was over in a couple of minutes.",stopped:"I heard you stopped that truck from "+a+" last night before it got here. Thank you. Seriously.",turned:"I heard you got the "+name+" to turn around last night. That took guts."}[word];
      const there={stopped:"The "+name+" sent "+many+" guys to "+b+" the other night and none of them came back. Everybody's talking about it.",turned:"The "+name+" went out to hit some place in "+b+" the other night. They came right back. Something scared them off.",lost:"The "+name+" took over a house in "+b+". They were buying everybody drinks to celebrate.",held:"The "+name+" tried to take a house in "+b+" and got sent home."}[word];
      if(here)SAYS.push(["come"+d+"_"+t,t,on,here]);if(there)SAYS.push(["went"+d+"_"+from,from,on,there]);}
    NEWS.push(...SAYS);
  }
  K.anew=()=>{const R=K.on;K.on=null;if(R){if(R.car)LEFT.push(R.car);if(R.men.length&&C.cityGangRelease)C.cityGangRelease(R.men);}};
  C.onUpdate(41.88,dt=>{const A=C.city&&C.city.arena;if(!A||!C.player||!C.player.pos||g.mode!=="city"||g.state&&g.state!=="playing")return;if(world!==A){world=A;K.on=null;LEFT=[];told=null;}const l=F.first&&F.first.comers||null;if(l!==told){told=l;talk();}if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;K.step(t);});
})(window.CBZ);

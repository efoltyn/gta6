/* THEY COME HOME FROM WORK. Who works in his own town walks (city/streetlife.js). The others work in another one
   (city/residents.js hours().by): half of them have a car, and it stands at the kerb before the house while they are in it;
   the others come with the coach (coach.js) and walk from the stop.

     home   a car turns into the street, pulls in before his house, he gets out and goes in at his door
     out    he comes out in the morning, gets in, and drives off
     coach  he sits in the next one that stops here, steps down, and is somebody in the street

   One car on the road at a time and four at the kerbs, in the town he is in; made and taken away where nobody looks. Stolen,
   it is gone for three days.     F.commuters: what it is doing (page scripts read it)                                    */
(function(C){
  "use strict";
  const F=C&&C.frontier,RS=C&&C.residents;if(!F||!RS||!C.homeward||!F.kerbFor)return;
  const hyp=Math.hypot,g=C.game||{},H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.citySunHour?C.citySunHour():12;
  const MODELS=["Kotori Pip","Bison Vista","Kotori Kaze","Bison Frontier","Bison Rampart"],PAINT=[0x7a2f2a,0x2f4a63,0xb9b8b0,0x2c2e31,0x55624a,0x9a8a68];
  const CARS=new Map(),V=F.commuters={phase:"",cars:CARS,car:null,man:null,key:null,asked:-1};      // CARS: home id -> { car, key, gone }
  const unseen=p=>!C.leave||C.leave.unseen(p),mint=(x,z,d)=>!C.npcMintSafe||C.npcMintSafe(x,z,d),fine=c=>!!c&&!c.dead&&!c._exploded&&!c._scrapped&&!c.stolen&&!c.player&&(C.cityCars||[]).includes(c);
  const lotOf=(i,h)=>{const L=F.layoutOf(i);return L&&L.lots.find(l=>Math.abs(l.cx-h.bx)<1&&Math.abs(l.cz-h.bz)<1)||null;},kerb=(i,h)=>{const l=lotOf(i,h);return l?F.kerbFor(F.layoutOf(i),l):null;};
  const free=(s,own)=>!(C.cityCars||[]).some(c=>c&&!c.dead&&c!==own&&c.pos&&hyp(c.pos.x-s.x,c.pos.z-s.z)<6);
  const make=(h,x,z,ry)=>{const c=C.cityAddParkedCar&&C.cityAddParkedCar(x,z,ry,{modelName:MODELS[Math.floor(H(h.bx,h.bz,0xd1)*MODELS.length)],color:PAINT[Math.floor(H(h.bx,h.bz,0xd2)*PAINT.length)],force:true});if(!c||!c.pos)return null;c._persist=true;c._crewIn=true;return c;};
  const park=c=>{c._routeDrive=null;c.ai=false;c.v=c.vx=c.vz=0;c.road=null;c._propParked=true;c._persist=true;c.npcDriver=null;};
  const scrap=c=>{if(c&&!c.player&&!c.stolen&&C.cityScrapCar)C.cityScrapCar(c);};
  // the man himself, made where he is wanted
  function body(k,x,z){const q=RS.parse(k),w=q&&RS.who(q.h,q.i);if(!w||!C.cityPostNpc)return null;const m=C.cityPostNpc(x,z,{src:"commuter",kind:"civilian",archetype:"worker",name:w.name||undefined,gender:w.gender,job:RS.job(k)||undefined,allowVisibleSpawn:true,rng:C.seedStream?C.seedStream("tenant:"+q.h.id+(q.i?":"+q.i:"")):undefined});if(!m)return null;RS.body(k,m);C.homeward.dress(m,k);return m;}
  const gone=(m,k)=>{if(RS.body(k)===m||RS.body(k)===true)RS.body(k,null);if(m&&!m.dead&&C.cityUnpostNpc){if(m._cbzSeat&&C.boarding)C.boarding.alight(m,{silent:true});m._res=null;C.cityUnpostNpc(m);}};
  // whoever of this town goes to work this way: [home, i]
  let list=null,of=null,at=-1;
  function who(i,p){const L=RS.around(p.x,p.z);if(of!==L){of=L;list=[];for(const h of L)if(h.kind==="house"||h.kind==="flat")for(let k=0;k<h.n;k++){const o=RS.hours(h,k);if(o.by)list.push([h,k,o]);}}return list;}
  const due=q=>{const a=RS.at(q[0],q[1]),h=hour(),t=h<6?h+24:h;return a.what==="way"&&t>=q[2].b-.01||a.in&&t>q[2].b&&t<q[2].b+.5;};
  const nobody=(h,k)=>RS.alive(h,k)&&!RS.body(RS.key(h,k));

  // ---------------------------------------------------------------- by car: home
  function comes(i,p){
    for(const q of who(i,p)){const [h,k,o]=q;if(o.by!=="car"||h.kind!=="house"||CARS.has(h.id)||hyp(h.bx-p.x,h.bz-p.z)>120||!due(q)||!nobody(h,k))continue;
      const s=kerb(i,h);if(!s||hyp(s.x-p.x,s.z-p.z)<9||!free(s))continue;const c0=F.cornerFor(i,s.via,p,50,320);if(!c0)continue;const c=make(h,c0.x,c0.z,c0.face);if(!c)return;
      const key=RS.key(h,k);RS.body(key,true);CARS.set(h.id,{car:c,key,gone:-9});Object.assign(V,{phase:"go",car:c,man:null,key,h,i,s,t:0,ask:1.2,still:0,x:c.pos.x,z:c.pos.z});F.streetDrive(c,i,{x:s.x,z:s.z,via:s.via},10,1.6);return;}
  }
  function seat(){const c=V.car;if(V.man||!c.occ||!c._occFrame||!C.carOccupancySeat)return!!V.man;const S=c.occ.seats.find(q=>q.slot==="driver");if(S&&S.ped&&S.ped._res!==V.key)return false;const m=body(V.key,c.pos.x,c.pos.z);if(!m)return false;m.controlled=true;if(!C.carOccupancySeat(c,"driver",m)){gone(m,V.key);RS.body(V.key,true);return false;}V.man=m;for(const o of c.occ.seats)if(o.ped!==m){o.gone=true;if(o.blob)o.blob.visible=false;}return true;}
  const end=()=>{V.phase="";V.car=V.man=V.key=null;};
  const quit=()=>{const c=V.car,m=V.man,k=V.key,h=V.h;if(m)m.controlled=false;else if(RS.body(k)===true)RS.body(k,null);const q=CARS.get(h.id);if(q&&!fine(c))q.gone=day();if(m&&!m.dead&&!m.rage&&C.streetLife&&!m._cbzSeat&&!C.streetLife.join(m,k)&&C.leave)C.leave.go(m,{tag:"commuter",remove:b=>gone(b,k)});end();};
  function step(dt,p){
    const c=V.car,m=V.man,s=V.s;V.t+=dt;if(!fine(c)||m&&(m.dead||m.rage||m.ko>0||m.surrender||m.state==="fight"||m.restraint)){quit();return;}
    if(V.phase==="go"||V.phase==="away"){
      if(V.phase==="go")seat();const to=V.phase==="go"?s:V.to,d=hyp(c.pos.x-to.x,c.pos.z-to.z),turn=!!(C.cityRouteTurning&&C.cityRouteTurning(c));
      if((V.ask-=dt)<=0){V.ask=1.2;V.still=hyp(c.pos.x-V.x,c.pos.z-V.z)<1.2&&!turn?V.still+1.2:0;V.x=c.pos.x;V.z=c.pos.z;if(!c._routeDrive&&d>4&&V.still<4)F.streetDrive(c,V.i,V.phase==="go"?{x:s.x,z:s.z,via:d>24?s.via:null}:to,10,V.phase==="go"?1.6:6);}
      if(V.phase==="away"){if(unseen(c.pos)&&hyp(c.pos.x-p.x,c.pos.z-p.z)>70||V.t>150&&unseen(c.pos)){CARS.delete(V.h.id);gone(m,V.key);scrap(c);end();}return;}
      if(!turn&&(d<2.4||d<12&&V.still>2)||V.still>9||V.t>120){if(d>14){if(unseen(c.pos)){CARS.delete(V.h.id);if(m)gone(m,V.key);else RS.body(V.key,null);scrap(c);end();}return;}park(c);V.phase="stop";V.t=0;}return;
    }
    if(V.phase==="stop"){
      if(!m){if(!seat()){if(V.t>4){RS.body(V.key,null);end();}return;}}                                                      // (so far off that a car has no body in it: he is in)
      const q=V.man;if(V.t<.8)return;V.phase="out";V.t=0;if(C.carOccupantStepOut)C.carOccupantStepOut(c,q,{stumble:false,leaveOpen:false});return;
    }
    if(V.phase==="out"){if(!m._cbzArc&&!m._cbzSeat&&!m._npcAttached&&!m._boardOwn&&V.t>.6||V.t>12){m.inCar=null;if(!C.homeward.enter(m,V.key)){quit();return;}end();}return;}
    // ---- and out again in the morning
    const E=C.cityErrand,a=c.heading||0,side={x:c.pos.x+Math.cos(a)*1.7,z:c.pos.z-Math.sin(a)*1.7};
    if(V.phase==="to"){if(hyp(m.pos.x-side.x,m.pos.z-side.z)>1.1&&V.t<30){E.go(m,side.x,side.z);return;}E.free(m);m.controlled=true;V.phase="in";V.t=0;V.ask=0;return;}
    if(V.phase==="in"){
      if(m._cbzSeat&&m._cbzSeat.veh===c&&!m._cbzArc){c.npcDriver=m;m.inCar=c;c.abandoned=false;c._propParked=false;V.to=F.cornerFor(V.i,s,p,90,400)||{x:s.x+s.fx*160,z:s.z+s.fz*160};F.streetDrive(c,V.i,V.to,11,6);V.phase="away";V.t=0;V.still=0;V.ask=1.2;V.x=c.pos.x;V.z=c.pos.z;return;}
      if((V.ask-=dt)<=0){V.ask=2;if(!m._cbzArc&&C.boarding)C.boarding.board(m,c,{slot:"driver",role:"driver"});}if(V.t>20)quit();
    }
  }
  C.homeward.drives=(m,k)=>{const q=RS.parse(k),r=q&&CARS.get(q.h.id),p=C.player&&C.player.pos;if(V.phase||!r||r.key!==k||!fine(r.car)||!p)return false;const i=F.townHere?F.townHere(q.h.bx,q.h.bz):-1,s=i>=0&&kerb(i,q.h);if(!s||RS.at(q.h,q.i).what==="out"&&H(q.h.bx,day(),0xd4)<.5)return false;
    Object.assign(V,{phase:"to",car:r.car,man:m,key:k,h:q.h,i,s,t:0,ask:0,still:0});RS.body(k,m);m._res=k;return true;};

  // ---------------------------------------------------------------- the cars before the houses, while their people are in
  function stands(i,p){
    let n=0;for(const [id,r] of CARS){if(r.car===V.car)continue;if(r.gone>=0){if(day()-r.gone>3)CARS.delete(id);continue;}if(!fine(r.car)){r.gone=day();r.car=null;continue;}n++;const c=r.car,q=RS.parse(r.key),d=hyp(c.pos.x-p.x,c.pos.z-p.z);
      // (he has gone while nobody looked: so has it)
      if((d>230||q&&!RS.at(q.h,q.i).in&&!RS.body(r.key)&&d>30)&&unseen(c.pos)){CARS.delete(id);scrap(c);}}
    if(i<0||n>=4)return;for(const [h,k,o] of who(i,p)){if(o.by!=="car"||h.kind!=="house"||CARS.has(h.id)||hyp(h.bx-p.x,h.bz-p.z)>150||!RS.at(h,k).in||!RS.alive(h,k))continue;const s=kerb(i,h);if(!s||hyp(s.x-p.x,s.z-p.z)<35||!free(s)||!mint(s.x,s.z,30)||!unseen(s))continue;const c=make(h,s.x,s.z,Math.atan2(s.fx,s.fz));if(c){park(c);CARS.set(h.id,{car:c,key:RS.key(h,k),gone:-9});}return;}
  }
  // ---------------------------------------------------------------- by coach
  function coach(i,p){
    const t=day()*24+Math.floor(hour()/2),K=F.coach;if(!K||!K.brings||V.asked===t)return;for(const q of who(i,p)){const [h,k,o]=q;if(o.by!=="coach"||!due(q)||!nobody(h,k))continue;const key=RS.key(h,k);V.asked=t;
      if(K.brings(i,()=>{if(RS.body(key)&&RS.body(key)!==true||!RS.alive(h,k))return null;const P=C.player.pos;return body(key,P.x+260,P.z);},m=>{if(!m){if(RS.body(key)===true)RS.body(key,null);return;}m.controlled=false;if(!(C.streetLife&&C.streetLife.join(m,key))&&C.leave)C.leave.go(m,{tag:"coach",remove:b=>gone(b,key)});}))RS.body(key,true);return;}
  }
  let acc=0,sec=0,world=null;
  C.onUpdate(41.84,dt=>{
    const A=C.city&&C.city.arena,p=C.player&&C.player.pos;if(!A||!p||g.mode!=="city"||g.state&&g.state!=="playing")return;if(world!==A){world=A;CARS.clear();end();V.asked=-1;}
    acc+=Math.min(dt||0,.1);if(acc<.12)return;const t=acc;acc=0;if(V.phase)step(t,p);if((sec-=t)>0)return;sec=1.5;const i=F.townHere?F.townHere(p.x,p.z):-1;stands(i,p);if(i<0)return;if(!V.phase)comes(i,p);coach(i,p);
  });
})(window.CBZ);

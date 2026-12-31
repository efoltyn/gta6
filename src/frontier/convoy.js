/* A LORRY FULL OF RIFLES ON AN EMPTY ROAD, and those who have heard of it. (What is in it, and whose it is: arms.js)

   A load that comes past you is there: a Longhauler with its crates, a soldier at the wheel, a pickup with a gun behind it if the
   country has one to spare. Or it is you at the wheel (gunrun.js). Somebody may want it: the Kites, whom nobody sells to; a
   country at war with whoever is to get it; once in a long while a gang. One of their pickups stands across the road, the
   other comes up behind. They do not want you, they want what you drive: leave it and walk away, and they let you walk.

   WHO TAKES IT HAS IT. They open the first crate where it stands, and the pistols they came with lie in the ditch. Two of them
   carry some over to their own bed, one climbs into your cab, and then it all drives off, on a road, to a place you can find.
   Shoot the man at the wheel and it is yours again. If they get home with it, it is theirs: arms.js lose().

     F.convoy.mine(j, car, o)   you drive it: job j in this car (o.plane: an aeroplane's hold)        F.convoy.drop()  no longer
     F.convoy.run               yours, { j, car, plane, rigs, frac, X }        F.convoy.pass   somebody else's, near you
     F.convoy.raid              the one that is on: { who, kind, st: "come"|"take"|"off", rigs, run }
     F.convoy.raidNow(run, q)   q: { who, kind }                               F.convoy.rig(who, at, h, o)   a pickup, its men, its gun
   LOAD: after arms.js, roadmen.js, taken.js, city/gunmount.js, city/militants.js                                              */
(function(C){
  "use strict";
  const F=C&&C.frontier,A=F&&F.arms,S=F&&F.roadmen,L=C&&C.loads;if(!A||!S||!L||!F.soldier)return;
  const g=C.game||{},Q=F.realm,{hypot,max,min,round,sin,cos,PI}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[convoy]",e);return d;}},phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const P=()=>C.player,me=()=>C.player&&C.player.pos,you=()=>C.city&&C.city.playerActor,D=(a,b)=>hypot(a.x-b.x,a.z-b.z),ok=m=>!!m&&!m.dead&&!m._gone&&!(m.ko>0)&&!m.restraint&&!/surrender/.test(m.state||""),say=(m,t,s)=>!!(ok(m)&&F.speak(m,t,s||3));
  const unseen=(x,z)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:max(0,F.height(x,z))+1.2,z}),note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3);},pick=L_=>L_[(N++)%L_.length];let N=0;
  const V={run:null,pass:null,raid:null,cool:0};F.convoy=V;

  // ---------------------------------------------------------------- a pickup, whoever's it is: driver, gun, two more
  /* HIS MEN ARE MADE BEFORE THE TRUCK IS THERE. A pickup was set down with its four men in one step: four bodies, their clothes, their kit and
     their guns, a tenth of a second each on a phone. ready(w, k, n, at): are the men k .. k + n - 1 of w made? It has them made a piece at a time
     (city/occupy.js cityPostAhead) and says no meanwhile, for four seconds at the most; man() then takes them as they are. */
  const POOL=new Map();
  function ready(w,k,n,at){
    if(!C.cityPostAhead)return true;const t=performance.now();let all=true;
    for(let j=k;j<k+n;j++){const key=w+"|"+j;let e=POOL.get(key);if(!e||t-e.at>3e4){if(POOL.size>15)POOL.delete(POOL.keys().next().value);POOL.set(key,e={H:{},t});}if(t-e.at>4e3)e.t=t;e.at=t;if(t-e.t<4e3&&!man(w,at.x,at.z,j,"",e.H))all=false;}return all;}
  function man(w,x,z,k,role,ask){
    let H_=ask||null;if(!ask){const e=POOL.get(w+"|"+k);if(e){POOL.delete(w+"|"+k);if(e.H.J&&e.H.J.done)H_=e.H;}}const post=ask?C.cityPostAhead.bind(null,ask):H_?C.cityPostSoon.bind(null,H_):C.cityPostNpc;
    const gun=A.gunOf(w,k)||(typeof w==="number"?"Rifle":w==="kites"?"AK-47":k%3?"SMG":"AK-47"),K=C.militants;let p=null;
    if(typeof w==="number")p=F.soldier(w,{x,z},{src:"arms",weapon:gun,allowVisibleSpawn:true,pieces:true},H_,!!ask);
    else if(C.cityPostNpc){const G=w==="kites"?null:(C.cityGangs||[]).find(q=>"gang:"+q.id===w);p=safe(()=>post(x,z,Object.assign({src:"arms",gender:"m",aggr:.75,armed:true,weapon:gun,hp:130,wealth:.2,behavior:"defensive",allowVisibleSpawn:true},G?{kind:"gang",gang:G.id,faction:G.id,outfit:G.color,archetype:"gangster",job:"gang soldier"}:/^opp:/.test(w)?{kind:"civilian",archetype:"laborer",outfit:k%2?"hoodie":"work",job:""}:w==="bureau"||/^net:/.test(w)?{kind:"civilian",archetype:"office",outfit:k%2?"casual":"work",job:"contractor",hp:150}:{kind:"civilian",archetype:"militant",job:"militant"})),null);
      if(ask)return p!==false;if(p&&!G)p.organization=w==="kites"?K&&K.ORG||"cell":w;if(p&&C.syncActorWeapon)safe(()=>C.syncActorWeapon(p));}
    if(ask)return p!==false;if(p){p.ammo=max(p.ammo||0,240);p._arms=w;p._role=role;p._goalCD=1e9;p.baseSpeed=max(p.baseSpeed||0,2.9);}return p;}
  const sits=p=>!!p&&(p._npcAttached||p._mount);
  function aboard(r,p,role){
    if(!p)return false;const c=r.car;if(r.crew.indexOf(p)<0)r.crew.push(p);if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"aboard"));p._role=role;p.rage=null;p.controlled=true;p.inCar=c;p.state="idle";
    if(role==="gun"){if(r.mount&&safe(()=>C.gunMount.man(r.mount,p),false))return true;role=p._role="rearR";}
    const in_=safe(()=>C.carOccupancySeat&&C.carOccupancySeat(c,role,p,{armed:true,spawned:false}),false);if(!in_&&p.group)p.group.visible=false;p._rideHid=!in_;       // (no cabin on this body yet: he rides unseen)
    if(role==="driver"){c.npcDriver=p;c.driver={aggr:.95};c.abandoned=false;}return true;}
  function out(r,p,side){
    const c=r.car;if(!p)return;const h=c.heading||0,s=side||(p._role==="driver"?1:-1),w=(c.dims&&c.dims.width||2)/2+.9,x=c.pos.x+cos(h)*w*s,z=c.pos.z-sin(h)*w*s;
    if(r.mount&&r.mount.gunner===p)safe(()=>C.gunMount.leave(r.mount));if(p._occSeat){p._occSeat.ped=null;p._occSeat.gone=true;p._occSeat=null;p._occCar=null;}
    if(p._npcAttached&&C.cityUnseat)safe(()=>C.cityUnseat(p,{state:p.dead?"dead":"walk",x,z,ground:true}));else if(p._rideHid&&p.pos&&p.pos.set&&!p.dead)p.pos.set(x,max(0,F.height(x,z)),z);
    p._rideHid=false;p.inCar=null;if(c.npcDriver===p)c.npcDriver=null;if(!p.dead){p.controlled=false;if(p.group)p.group.visible=true;p._holstered=false;p._gunHidden=false;if(C.syncActorWeapon)safe(()=>C.syncActorWeapon(p));}}
  // o: { gun, men, rounds, k, color }
  function rig(w,q,h,o){
    o=o||{};const c=S.make(q.x,q.z,h,"Bison Rampart",o.color!=null?o.color:typeof w==="number"?0x4b5537:w==="kites"?[0xa89468,0x8d8266,0x6f6a55][N++%3]:0x1b1d20);if(!c)return null;c._armsOf=w;c._military=true;c._crewIn=true;c.stolen=false;c.owned=false;if(C.carOccupancyClear)safe(()=>C.carOccupancyClear(c));
    const r={w,car:c,crew:[],mount:null,mode:"",best:1e9,tick:0};if(o.gun&&C.gunMount)r.mount=safe(()=>C.gunMount.fit(c,{on:"bed",rounds:o.rounds||240,shield:true}),null);
    ["driver",...(r.mount?["gun"]:[]),"shotgun","rearR"].slice(0,o.men==null?3:o.men).forEach((s,k)=>aboard(r,man(w,q.x,q.z,k+(o.k||0),s),s));return r;}
  // (a lorry or whatever else is there already gets its men the same way)
  const wrap=(w,car)=>({w,car,crew:[],mount:null,mode:"lead",best:1e9,tick:0});
  const live=r=>r.crew.filter(ok),driver=r=>{const p=r.car.npcDriver;return ok(p)&&p.inCar===r.car&&r.crew.includes(p)?p:null;};
  function go(c,to,v,o){S.roll(c);if(C.cityRouteDrive)C.cityRouteDrive(c,Object.assign({topV:v,offRoadTopV:min(v,15),allowOffRoad:true,stopDist:5,dirty:true,heed:false},to.target?{mode:"pursuit",target:to.target}:{mode:"goto",goalX:to.x,goalZ:to.z},o||{}));c._armsTo=to.target||to;}
  const keep=(c,to,v,o)=>{const q=c._armsTo,t=to.target||to;if(!c._routeDrive||!q||(to.target?q!==t:hypot(q.x-t.x,q.z-t.z)>9))go(c,to,v,o);else c._routeDrive.topV=v;};
  const halt=c=>S.stop(c);
  function goneMan(p){if(!p)return;S.fell(p);if(p._mount)safe(()=>C.gunMount.leave(p._mount));if(p._occSeat){p._occSeat.ped=null;p._occSeat.gone=true;p._occSeat=null;}if(p.dead)return;if(p._npcAttached&&C.cityUnseat)safe(()=>C.cityUnseat(p,{state:"walk"}));p.inCar=null;if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"off"));if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(p));}
  function goneCar(c){if(!c||c.player||c.owned||c.stolen)return;for(const b of L.inCar(c))L.gone(b);if(c._gunMount&&C.gunMount)safe(()=>C.gunMount.off(c._gunMount));if(C.cityScrapCar)safe(()=>C.cityScrapCar(c));}
  // what is over goes when nobody looks: LEFT, men and cars, each on its own
  const LEFT=[];
  const leave=(r,run)=>{for(const p of r.crew)LEFT.push({p});if(r.car&&(!run||r.car!==run.car))LEFT.push({c:r.car});};
  function sweep(all){const p=me();for(let i=LEFT.length-1;i>=0;i--){const q=LEFT[i],o=q.p||q.c;if(!o||q.p&&(o._gone||o.dead)||q.c&&(o.dead||o.player||o.owned||o.stolen)){LEFT.splice(i,1);continue;}const d=D(o.pos,p);if(all||d>(q.p?80:150)&&unseen(o.pos.x,o.pos.z)){if(q.p)goneMan(o);else goneCar(o);LEFT.splice(i,1);}}}

  // ---------------------------------------------------------------- where they come from: across the road before him, and out of his mirror
  const people=(x,z)=>F.packPeopled?F.packPeopled(x,z,60):false,free=(x,z)=>!(C.cityCars||[]).some(c=>c&&!c.dead&&c.pos&&hypot(c.pos.x-x,c.pos.z-z)<14)&&!(C.cityWaterAt&&C.cityWaterAt(x,z));
  function spots(run){
    const c=run.car,p=c.pos,h=c.heading||0,B=C.pedDrawBand?C.pedDrawBand():null,far=max(phone?170:215,B?B.post+10:0),O=[],fine=q=>free(q.x,q.z)&&(run.plane||!people(q.x,q.z))&&unseen(q.x,q.z)&&(!C.npcMintSafe||C.npcMintSafe(q.x,q.z,60)),R=run.plane?null:S.road(p,h);
    if(R){const q=R.at(far,.6),e=R.at(-(phone?130:165),2.6);if(q.in&&fine(q))O.push({x:q.x,z:q.z,h:R.h+1.2,block:1});if(e.in&&fine(e))O.push({x:e.x,z:e.z,h:R.h});}
    for(let k=0;k<14&&O.length<2;k++){const a=h+PI+(k%2?1:-1)*((k+1)>>1)*.42,d=far*.8+(k%3)*35,q={x:p.x+sin(a)*d,z:p.z+cos(a)*d};if(run.plane&&!run.plane(q))continue;if(fine(q)&&O.every(o=>D(o,q)>40))O.push({x:q.x,z:q.z,h:Math.atan2(p.x-q.x,p.z-q.z)});}
    return O.slice(0,phone&&run.rigs.length>1?1:2);}
  function raidNow(run,q){
    if(V.raid||!run||!run.car||run.car.dead)return false;const O=spots(run);if(!O.length||!O.map((s,k)=>ready(q.who,k*4,phone?3:4,s)).every(Boolean))return false;const X={run,who:q.who,kind:q.kind,rigs:[],st:"come",t:0,lone:0,tick:0};
    O.forEach((s,k)=>{const r=rig(q.who,s,s.h,{gun:q.kind!=="gang",men:phone?3:4,k:k*4});if(!r)return;X.rigs.push(r);if(s.block){r.mode="block";halt(r.car);const d=live(r).filter(m=>/shotgun|rear/.test(m._role));d.forEach((m,i)=>{out(r,m,i?1:-1);S.walk(m,s.x+(i?4:-3),s.z+(i?-3:4));});}else r.mode="chase";});
    if(!X.rigs.length)return false;V.raid=run.X=X;X.word=0;return true;}

  // ---------------------------------------------------------------- the men who guard it, if there are any
  const all=X=>X.rigs.reduce((L_,r)=>L_.concat(live(r)),[]),guards=run=>run.rigs.reduce((L_,r)=>L_.concat(live(r)),[]);
  const atWheel=run=>P().driving&&P()._vehicle===run.car||run.air&&!!P()._aircraft&&(P()._aircraft===run.car||P()._aircraft.group===run.car.group);
  function front(run,from){let b=null,bd=1e9;const q=[...guards(run)];if(run.yours&&!P().dead){const y=you();if(y&&y.pos&&D(y.pos,run.car.pos)<130)q.push(y);}for(const p of q){const d=D(p.pos,from)-(p===you()?25:0);if(d<bd){bd=d;b=p;}}return b;}
  function rage(m,foe){if(!foe||m._carry)return;if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"fight"));m.controlled=false;m.rage=foe;m.state="fight";}
  const near1=(L_,p,r)=>{let b=null,bd=r||1e9;for(const m of L_){const d=D(m.pos,p);if(d<bd){bd=d;b=m;}}return b;};

  // the new guns: whoever stands there takes one out of the first crate
  function open_(X){const c=X.run.car,b=held(X.run).find(b=>b.goods.id==="rifles");if(!b)return;const at=c.pos;let n=0;for(const m of all(X))if(!sits(m)&&D(m.pos,at)<45&&!/Rifle|LMG/.test(m.weapon||"")){m.weapon=["Rifle","Rifle","LMG"][n++%3];m.armed=true;m.ammo=300;if(C.syncActorWeapon)safe(()=>C.syncActorWeapon(m));}if(n){L.gone(b);X.opened=n;}}
  const held=run=>L.all().filter(b=>!b.dead&&b.goods&&b.goods.job===run.j.id&&!b.goods.burnt&&(run.air?b._heldBy||D(b,run.car.pos)<14&&!b.car:b.car===run.car));
  // what of it is still with it
  function left(run){const l={};for(const b of held(run))l[b.goods.id]=(l[b.goods.id]||0)+1;if(run.cargo)for(const q of run.cargo)if(q.rec&&!q.rec.dead&&!q.rec.destroyed&&!q.lost)l[q.k]=(l[q.k]||0)+1;return l;}

  function over(why){
    const X=V.raid;if(!X)return;V.raid=null;X.run.X=null;X.st="over";X.why=why;V.cool=60;V.last={why,who:X.who,t:0};for(const r of X.rigs){if(why!=="beaten")for(const m of live(r))if(!sits(m)&&C.leave&&C.leave.go){m.rage=null;m.controlled=false;safe(()=>C.leave.go(m,{tag:"arms"}));}leave(r,X.run);}
    if(V.on)V.on(why,X);}
  // home with it
  const home=X=>{if(typeof X.who==="number")return A.gate(X.who);const c=X.run.car.pos;if(X.who==="kites"){const L_=(C.militants&&C.militants.camps||[]).filter(q=>!q.dead);if(L_.length){const q=near1(L_.map(q=>({pos:{x:q.x,z:q.z},q})),c);return{x:q.pos.x+20,z:q.pos.z+20};}}let b=null,bd=1e9;F.places.forEach((q,i)=>{const d=hypot(q[1]-c.x,q[2]-c.z);if(i!==16&&d>700&&d<bd){bd=d;b=q;}});return{x:b[1],z:b[2]};};

  function take(X){
    X.st="take";X.t2=0;const c=X.run.car;c.owned=false;c.stolen=false;const by=m=>!sits(m)&&D(m.pos,c.pos)<60,men=all(X).filter(by);for(const r of X.rigs)if(r.car&&!r.car.dead&&D(r.car.pos,c.pos)<90){halt(r.car);for(const m of live(r))if(/shotgun|rear/.test(m._role)&&sits(m)){out(r,m);men.push(m);}}
    // (those who stood across the road farther on come back to it)
    else if(r.car&&!r.car.dead&&!r.car.player){for(const m of live(r))if(!sits(m)&&D(m.pos,r.car.pos)<30){m.rage=null;aboard(r,m,!driver(r)?"driver":m._role);}if(driver(r))go(r.car,{x:c.pos.x-sin(c.heading||0)*14,z:c.pos.z-cos(c.heading||0)*14},22);}
    if(!men.length)hop(X,men);
    for(const m of men){m.rage=null;m.state="idle";m.controlled=true;}const lead=men[0]||all(X)[0];say(lead,typeof X.who==="number"?pick(["Open one up and check it.","Secure the truck. You two, start unloading."]):X.who==="kites"?pick(["Look at all this! Open one up!","Holy shit, look at that. Everybody grab one!"]):pick(["Jackpot. Grab one, all of you.","Yo, these are brand new."]),3.6);
    const bed=X.rigs.map(r=>r.car).find(q=>q&&!q.dead&&!q.player&&D(q.pos,c.pos)<60),two=men.slice(1,3);if(bed&&two.length&&!X.run.air&&L.inCar(c).length){X.j=F.carryOff(two,c,bed,4,()=>{X.done=true;});}else X.wait=X.run.air?16:7;}
  // nobody on his feet: whoever drove here gets out
  function hop(X,men){const c=X.run.car;for(const r of X.rigs)if(r.car!==c&&!r.car.dead&&D(r.car.pos,c.pos)<60){const m=driver(r)||live(r).find(sits);if(m){halt(r.car);out(r,m);m.rage=null;m.controlled=true;men.push(m);return m;}}return null;}
  // one climbs into the cab
  function wheel(X){
    const c=X.run.car,men=all(X).filter(m=>!sits(m)&&!m._carry);X.wh=X.wh||{t:0,r:wrap(X.who,c)};const m=X.wh.m&&ok(X.wh.m)?X.wh.m:X.wh.m=near1(men,c.pos,80)||hop(X,men);if(!m)return false;X.wh.t+=.1;const h=c.heading||0,z=c._bk==="semi"||c.style==="semi"?5.2:.6,q={x:c.pos.x+cos(h)*2+sin(h)*z,z:c.pos.z-sin(h)*2+cos(h)*z};
    if(D(m.pos,q)>2.2&&X.wh.t<11){S.walk(m,q.x,q.z);return false;}if(D(m.pos,q)>9&&!unseen(m.pos.x,m.pos.z)&&X.wh.t<24)return false;
    for(const r of X.rigs)r.crew=r.crew.filter(p=>p!==m);if(C.carOccupancyClear)safe(()=>C.carOccupancyClear(c));aboard(X.wh.r,m,"driver");X.rigs.push(X.wh.r);X.wh.r.mode="gone";return true;}

  function step(X,dt){
    const run=X.run,c=run.car,p=me(),men=all(X);X.t+=dt;if(!men.length){over("beaten");return;}if(!c||c.dead||c.destroyed){over("burnt");return;}
    const cp=c.pos,foe=front(run,cp),here=near1(men,cp),hd=here?D(here.pos,cp):1e9,mine=run.yours&&(atWheel(run)||!P().dead&&D(p,cp)<30);
    if(X.st==="come"){
      for(const r of X.rigs){const q=r.car,dr=driver(r),d=D(q.pos,cp),v=Math.abs(c.v||0);r.best=min(r.best,d);
        if(q.dead||q.player){for(const m of live(r))if(sits(m)||m._rideHid)out(r,m);r.mode="foot";}
        if(r.mode==="block"&&(r.best<55&&d>r.best+24||X.t>45&&d>90))r.mode="chase";
        if(!X.word&&d<130&&foe){X.word=1;say(live(r).find(m=>!sits(m))||dr,X.who==="kites"?pick(["Stop! Get out and walk away!","That's ours! Stop!"]):typeof X.who==="number"?pick(["Stop! Get out of the truck!","That truck's not getting to "+Q.short(run.j.b)+"!"]):pick(["Out of the truck! Now!","We only want the truck!"]),3.4);}
        if(r.mode==="chase"&&dr){if((r.tick-=dt)>0)continue;r.tick=.5;const slow=v<2.5;if(d<(slow?27:13)){if(!r.halt){r.halt=true;halt(q);if(slow)for(const m of live(r))if(/shotgun|rear/.test(m._role)&&sits(m))out(r,m);}}else{r.halt=false;keep(q,mine&&atWheel(run)?{target:you()}:{x:cp.x-sin(c.heading||0)*9,z:cp.z-cos(c.heading||0)*9},d>80?30:slow?10:max(9,v+(d>30?4:0)),{ram:X.kind==="gang"&&atWheel(run)});}}
        for(const m of live(r))if(!sits(m)&&!m._rideHid&&foe){const f=D(m.pos,foe.pos);if(f<(r.mode==="block"?105:120)&&(!m.rage||m.rage.dead||m.rage!==foe&&D(m.rage.pos||cp,m.pos)>60))rage(m,foe);else if(f>150&&m.rage)m.rage=null;}
        if(!dr&&!r.mount&&r.mode==="chase")r.mode="foot";
      }
      // nobody stands by it any more: it is theirs. (Who walks away from it is let go)
      const lone=!foe||!guards(run).length&&!atWheel(run)&&(P().dead||D(p,cp)>34);if(lone&&hd<75&&!atWheel(run)){if((X.lone+=dt)>3)take(X);}else X.lone=0;
      if(hd>(run.air?700:430)||X.t>280)over("lost");return;}
    // (somebody comes back for it)
    if(foe&&D(foe.pos,cp)<30&&X.st==="take")for(const m of men)if(!sits(m)&&!m.rage)rage(m,foe);
    if(X.st==="take"){X.t2+=dt;if(X.t2>4&&!X.opened)open_(X);
      if(run.yours&&atWheel(run)&&Math.abs(c.v||0)>3){X.st="come";X.lone=0;c.owned=true;for(const r of X.rigs)r.halt=false;say(here,"He has it! After him!");return;}
      if(!(X.done||X.wait&&X.t2>X.wait||X.t2>42))return;
      if(run.air){const l=left(run);for(const r of X.rigs)if(!driver(r)){const m=live(r)[0];if(m)aboard(r,m,"driver");}if(unseen(cp.x,cp.z)||P().dead){finish(X,l);}else if(X.t2>70)finish(X,A.cut(l,.5));return;}
      if(!wheel(X)&&X.t2<75)return;X.st="off";X.t2=0;X.to=home(X);if(X.wh&&X.wh.r.crew.length)go(c,X.to,18);
      for(const r of X.rigs){if(r===X.wh.r||r.car.dead||r.car.player)continue;const L_=live(r);L_.forEach(m=>{if(!sits(m)&&D(m.pos,r.car.pos)<40&&!m.rage)aboard(r,m,!driver(r)?"driver":r.mount&&!r.mount.gunner?"gun":m._role==="driver"||m._role==="gun"?"shotgun":m._role);});if(driver(r))go(r.car,X.to,19);}
      return;}
    if(X.st==="off"){X.t2+=dt;const w=X.wh&&X.wh.r,d=w&&driver(w);
      if(!d||c.player){if(c.npcDriver&&!ok(c.npcDriver))c.npcDriver=null;if(!c.player)halt(c);if(run.yours)c.owned=true;X.st="come";X.t=0;X.lone=-6;X.wh=null;X.done=false;X.wait=0;for(const r of X.rigs){r.mode=r.mode==="gone"?"foot":"chase";r.halt=false;}if(run.yours&&!c.player)note("They stopped. Go!",2.4);return;}
      if((X.tick-=dt)<=0){X.tick=1.5;keep(c,X.to,18);for(const r of X.rigs)if(r!==w&&driver(r)){const q=foe&&run.yours&&!P().dead&&D(r.car.pos,p)<140&&P().driving;keep(r.car,q?{target:you()}:X.to,19);}}
      const far=D(cp,p);if(D(cp,X.to)<70||far>(phone?420:520)&&unseen(cp.x,cp.z)||X.t2>400)finish(X,left(run));}
  }
  function finish(X,l){
    const run=X.run,c=run.car,j=run.j;A.lose(j,X.who,l);over("taken");if(run.cargo)for(const q of run.cargo)q.lost=true;if(run===V.pass){for(const r of run.rigs)leave(r,null);V.pass=null;}if(run===V.run)V.run=null;for(const b of held(run))b.goods.job=0;if(!run.air)LEFT.push({c});}

  // ---------------------------------------------------------------- yours
  V.mine=(j,car,o)=>{o=o||{};const b=o.goal||A.gate(j.b),run=V.run={j,car,yours:true,air:!!o.air,plane:o.plane||null,cargo:o.cargo||null,rigs:o.rigs||[],goal:b,d0:max(200,D(car.pos,b)),frac:0,tick:0,raids:[]},q=A.thief(j,2)||(H(j.id,4,0xc51)<.45?{who:"kites",kind:"kites"}:null);
    if(q){run.raids.push({at:run.air?.9:.16+H(j.id,5,0xc52)*.34,q});if(!run.air&&H(j.id,6,0xc53)<.34)run.raids.push({at:.7,q:A.thief(j,9)||q});}return run;};
  V.drop=()=>{const run=V.run;if(!run)return;V.run=null;if(V.raid&&V.raid.run===run)over("done");for(const r of run.rigs)leave(r,run);return run;};
  function mineStep(run,dt){
    const c=run.car;if(!c||c.dead||c.destroyed){V.run=null;if(V.raid&&V.raid.run===run)over("burnt");A.lose(run.j,null,null);for(const r of run.rigs)leave(r,null);return;}
    run.frac=max(run.frac,1-D(c.pos,run.goal)/run.d0);if((run.tick-=dt)<=0&&!V.raid&&run.raids.length){run.tick=1.5;const q=run.raids[0];if(run.air?run.down:run.frac>=q.at&&run.frac<.93&&Math.abs(c.v||0)>5&&!people(c.pos.x,c.pos.z)){if(raidNow(run,q.q)){run.raids.shift();if(V.on)V.on("raid",V.raid);}}else if(!run.air&&run.frac>.93)run.raids.shift();}
    escort(run,dt);}
  // whoever drives behind it keeps behind it, and stops where it stops
  function escort(run,dt){
    const c=run.car,v=Math.abs(c.v||0),X=V.raid&&V.raid.run===run?V.raid:null,L_=X?all(X):[];run.rigs.forEach((r,k)=>{if(r.car===c||r.car.dead||r.car.player)return;const dr=driver(r),d=D(r.car.pos,c.pos),gap=17+k*15;
      if(X)for(const m of live(r))if(!sits(m)&&!m._rideHid){const f=near1(L_,m.pos,110);if(f&&(!m.rage||m.rage.dead))rage(m,f);}
      if((r.tick-=dt)>0)return;r.tick=.5;
      if(v<2&&d<gap+22){if(!r.halt){r.halt=true;halt(r.car);}if(X&&near1(L_,c.pos,100))for(const m of live(r))if(/shotgun|rear/.test(m._role)&&sits(m))out(r,m);return;}
      if(!X)for(const m of live(r))if(!sits(m)&&!m._rideHid&&!m.rage&&D(m.pos,r.car.pos)<30)aboard(r,m,m._role);
      if(dr&&v>2){r.halt=false;const h=c.heading||0;keep(r.car,run.yours&&atWheel(run)?{target:you()}:run.goal,d>gap+40?30:d>gap+8?v+4:d<gap-4?max(3,v-4):max(4,v));}});}

  // ---------------------------------------------------------------- somebody else's, on the road you are on
  function pass(){
    const p=me();for(const j of A.jobs()){if(j.st!=="road"||j.air||j.real)continue;const q=A.at(j),d=D(q,p);if(d<(phone?190:240)||d>(phone?330:460)||people(q.x,q.z)||!unseen(q.x,q.z)||C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,70))continue;
      const o={x:-cos(q.h)*2.8,z:sin(q.h)*2.8},at={x:q.x+o.x,z:q.z+o.z};if(!free(at.x,at.z))continue;if(!(j.kind==="techs"?[0,1,2].slice(0,min(phone?2:3,j.load.techs||0)).map(k=>ready(j.a,k*3,2,at)).every(Boolean):[ready(j.a,1,2,at),!(Q.size(j.a,"base")>1)||ready(j.a,4,3,at)].every(Boolean)))return;const goal=A.gate(j.b),rigs=[];let c=null;
      if(j.kind==="techs"){for(let k=0;k<(phone?2:3)&&k<(j.load.techs||0);k++){const r=rig(j.a,{x:at.x-sin(q.h)*k*17,z:at.z-cos(q.h)*k*17},q.h,{gun:1,men:2,k:k*3});if(r)rigs.push(r);}c=rigs[0]&&rigs[0].car;}
      else{c=C.cityPlaceSemi&&C.cityPlaceSemi(at.x,at.z,q.h,"arms");if(c){c._military=true;const r=wrap(j.a,c);aboard(r,man(j.a,at.x,at.z,1,"driver"),"driver");aboard(r,man(j.a,at.x,at.z,2,"shotgun"),"shotgun");rigs.push(r);A.load(c,j);if(Q.size(j.a,"base")>1){const e=rig(j.a,{x:at.x-sin(q.h)*19,z:at.z-cos(q.h)*19},q.h,{gun:1,men:3,k:4});if(e)rigs.push(e);}}}
      if(!c)continue;const run=V.pass={j,car:c,rigs,goal,d0:max(200,D(c.pos,goal)),frac:0,t:0,cargo:j.kind==="techs"?rigs.map(r=>({k:"techs",rec:r.car})):null,hp:0};j.real=1;run.hp=sum(run);go(c,goal,15);return;}}
  const sum=run=>guards(run).reduce((s,p)=>s+(p.hp||0),0);
  function passStep(run,dt){
    const c=run.car,p=me(),j=run.j;run.t+=dt;const X=V.raid&&V.raid.run===run?V.raid:null,end=()=>{V.pass=null;for(const r of run.rigs)leave(r,null);LEFT.push({c});};
    if(!c||c.dead){A.lose(j,null,null);end();return;}
    // you have it: whoever drives it, drives it
    if(c.player||run.cargo&&run.rigs.some(r=>r.car.player)){V.pass=null;if(X)over("lost");for(const r of run.rigs){for(const m of live(r))if(r.car.player)out(r,m);leave(r,run);for(const m of live(r))rage(m,you());}A.lose(j,"you",null);if(F.favor){F.favor(j.a,-9,"You stole one of our trucks.","arms");F.favor(j.b,-8,"You stole a shipment that was coming to us.","arms");}return;}
    const d=D(c.pos,p),hp=sum(run);if(hp<run.hp-1&&!X&&d<140&&!run.war){run.war=1;run.quiet=0;}run.hp=hp;
    if(run.war){run.quiet+=dt;halt(c);for(const r of run.rigs){if(r.car!==c)halt(r.car);for(const m of live(r))if(m._role!=="gun"){if(sits(m)||m._rideHid)out(r,m);if(!m.rage)rage(m,you());}}if(!guards(run).length){run.war=0;run.lone=1;}else if(run.quiet>45&&d>150){run.war=0;for(const r of run.rigs)for(const m of live(r)){m.rage=null;aboard(r,m,!driver(r)?"driver":m._role);}go(c,run.goal,15);}}
    else if(!X&&!run.lone){const w=run.rigs[0];if(!driver(w)&&live(w)[0])aboard(w,live(w)[0],"driver");if((run.tick=(run.tick||0)-dt)<=0){run.tick=1.5;if(driver(w))keep(c,run.goal,15);}}
    if(X&&X.st==="come"){                                       // under fire: he drives on for a while, then he does not
      const w=run.rigs[0],n=near1(all(X),c.pos),k=n?D(n.pos,c.pos):1e9;run.hot=(run.hot||0)+(k<70?dt:0);if(run.hot>9||!driver(w)){if(!run.stood){run.stood=1;halt(c);for(const m of live(w))if(sits(m)||m._rideHid)out(w,m);}for(const m of live(w))if(!m.rage||m.rage.dead)rage(m,near1(all(X),m.pos));}}
    if(!X&&run.stood&&guards(run).length){run.stood=0;run.hot=0;for(const m of live(run.rigs[0])){m.rage=null;aboard(run.rigs[0],m,!driver(run.rigs[0])?"driver":"shotgun");}}
    escort(run,dt);
    if(j.trap&&!X&&run.t>9&&!run.war&&d<300&&(run.try=(run.try||0)-dt)<=0){run.try=2;const q={who:j.trap.who,kind:j.trap.kind};if(raidNow(run,q))delete j.trap;}
    if(X)return;
    // out of sight: a number again, as far along as it has come
    if(D(c.pos,run.goal)<55){j.real=0;if(guards(run).length)A.land(j,left(run));else A.lose(j,null,null);end();return;}
    if(d>(phone?380:540)&&unseen(c.pos.x,c.pos.z)||run.t>420&&unseen(c.pos.x,c.pos.z)){j.real=0;const l=A.line(j),k=1-D(c.pos,run.goal)/max(1,D(A.gate(j.a),run.goal));j.t0=C.worldDay()-j.days*max(.02,min(.98,k));if(!guards(run).length)A.lose(j,null,null);void l;for(const r of run.rigs){for(const m of r.crew)goneMan(m);if(r.car!==c)goneCar(r.car);}goneCar(c);V.pass=null;}
  }

  let acc=0,world=null,look=0;
  C.onUpdate(41.88,dt=>{
    const A_=C.city&&C.city.arena,p=me();if(!A_||!p||g.mode!=="city"||g.state&&g.state!=="playing"||!C.polity)return;if(world!==A_){world=A_;for(const j of A.jobs())delete j.real;V.run=V.pass=V.raid=null;LEFT.length=0;}
    dt=min(dt||0,.1);const X=V.raid;
    // the guns on the beds, every frame: theirs at whoever guards it, his at them
    if(X){for(const r of X.rigs){const m=r.mount;if(!m||m.dead||!ok(m.gunner)||m.you)continue;const f=X.st==="take"?null:front(X.run,r.car.pos);if(f&&D(f.pos,r.car.pos)<150)C.gunMount.serve(m,f,dt,{range:135});else C.gunMount.trigger(m,false);}
      for(const r of X.run.rigs){const m=r.mount;if(!m||m.dead||!ok(m.gunner)||m.you)continue;const f=near1(all(X),r.car.pos,170);if(f)C.gunMount.serve(m,f,dt,{range:160});else C.gunMount.trigger(m,false);}}
    else if(V.pass&&V.pass.war)for(const r of V.pass.rigs){const m=r.mount;if(m&&!m.dead&&ok(m.gunner)&&!m.you&&!P().dead)C.gunMount.serve(m,you(),dt,{range:130});}
    if((acc+=dt)<.1)return;const t=acc;acc=0;if(V.cool>0)V.cool-=t;if(V.raid)safe(()=>step(V.raid,t));if(V.run)safe(()=>mineStep(V.run,t));if(V.pass)safe(()=>passStep(V.pass,t));
    if((look-=t)<=0){look=1.2;sweep(false);if(!V.pass&&!V.raid&&!(V.run&&phone)&&!P().dead&&!P()._aircraft)safe(pass);}
  });
  Object.assign(V,{raidNow,rig,wrap,man,ready,aboard,out,rage,live,driver,guards,all,left,held,halt,go,keep,leave,sweep,goneMan,goneCar,over,sits,near:near1,atWheel,on:null});
})(window.CBZ);

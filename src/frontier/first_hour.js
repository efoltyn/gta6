/* The first hour of a new life in Frontier. Nobody explains anything.

   He comes by coach. It puts him down at a quarter past ten where the road to the White House turns off, with forty
   dollars, and drives on. There it stands, under the mountain, at the end of its avenue; down the highway, half a
   kilometre back, are the first houses of Juniper and the sign of a motel.

     THE LOAD      a woman, a pickup with four cases in its bed, and two men who want them. She walks up to him: three
                   hundred to Rivergate, now, a hundred of it in his hand.
                     Accept       he drives and she sits beside him, and then there are two lights in the mirror
                                  (roadmen.js follow). What is still in the bed at the gate of Rivergate is what she pays for
                     Reject       she drives it herself, and is gone
                     or he takes the truck with what is in it, with her or without: it is worth nine hundred, the police
                                  are told, the two men are still behind it, and one day two others come for the money
                                  (city/wants.js owes)
     Ray           stands by Rivergate's motel with a car for sale, for about what one has. It is not his car.
     the night     comes nineteen minutes after the coach. A bed is thirty dollars.

     F.arrive(game)    city/origins.js: a new life begins here
     F.viewReach(x,z)  the open meadow between the stop and the white house (world.js clearance)
     F.load            the scene: {phase, ped, car, left()} (tools)
   Kept with the life: F.first { load: "" | done | lost | left | robbed | dead | wreck, ray, ... }                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game||{},S=F.stop={x:648,z:-683,purse:40,fare:300,now:100},RIVER=14,NEW={came:false,load:"",ride:-9,ray:null,quill:null,tale:null,boat:null,voss:null,north:null,desert:null,coach:null},D=F.first=Object.assign({},NEW);
  F.viewReach=(x,z)=>{const ax=236,az=-694,bx=716,bz=-862,t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(z-az)*(bz-az))/((bx-ax)**2+(bz-az)**2)));return Math.hypot(x-ax-(bx-ax)*t,z-az-(bz-az)*t)-24;};
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.2);},save=()=>{try{F.save&&F.save();}catch(e){}},pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},take=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true),$=n=>"$"+Math.round(n).toLocaleString("en-US");
  let fresh=null;
  // (whom one robbed or shot in another life is alive in this one)
  F.anewAll=()=>{for(const k of ["renner","vane"])if(F[k]&&F[k].anew)F[k].anew();if(F.localsAnew)F.localsAnew();if(F.tradeAnew)F.tradeAnew();if(F.captivesAnew)F.captivesAnew();if(F.shiftAnew)F.shiftAnew();if(F.coach&&F.coach.anew)F.coach.anew();if(F.comers&&F.comers.anew)F.comers.anew();if(F.dogsAnew)F.dogsAnew();if(F.quillAnew)F.quillAnew();};
  // the first hour as it is for somebody else: his own, or none (lives.js)
  F.firstAs=q=>{if(F.load&&F.load.clear)F.load.clear();for(const k in D)delete D[k];Object.assign(D,NEW,q||{});if(F.data)F.data.first=D;};
  F.arrive=game=>{if(F.asLife)F.asLife("exec");if(F.load)F.load.clear();const p=C.player.pos;p.set(S.x+7.6,.05,S.z-1.4);game.cash=S.purse;Object.assign(D,NEW,{came:true});if(F.data)F.data.first=D;F.anewAll();
    fresh={t:0};save();return{x:p.x,z:p.z};};

  // ---------------------------------------------------------------- the stop, drawn
  if(!window.THREE)return;
  let A=null;
  const stopPaint=L=>({conc:L.conc(0x9c978c),steel:L.paint(0x4c5559),green:L.paint(0x2f5a4c),cream:L.paint(0xd9cfb4),glass:L.glass(),wood:L.paint(0x7b6042),dark:L.paint(0x22262a),lamp:L.glow(0xffe2ae,1.1),red:L.paint(0x9c3a2c),paper:L.paint(0xd8d2c0)});
  // a coach shelter, open to the road (ry 0: the road lies north of it): three walls, a bench, a timetable, a lamp
  F.shelter=(A,x,z,ry,name,times)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,x,0,z,ry),M=stopPaint(L),w=(a,b)=>K.w(a,b);
    const LT=C.deviceClass==="phone",b=(k,x,y,z,w,h,d,rx)=>K.box(k,x,y,z,w,h,d,0,rx||0);
    // six posts on shoes, a rail at the knee and one at the head, glass between them; the back boarded to the knee
    b("conc",0,.045,-.05,5.9,.09,3);
    for(const px of [-2.5,0,2.5])for(const z of px?[-1.1,1.05]:[1.05]){b("dark",px,1.28,z,.08,2.42,.08);if(!LT)b("dark",px,.11,z,.2,.03,.2);}
    for(const y of LT?[2.38]:[.62,2.38])b("dark",0,y,1.05,4.94,.06,.06);
    for(const s of [-1,1]){b("glass",s*1.25,1.5,1.05,2.4,1.68,.02);b("glass",s*2.5,1.42,.02,.02,1.7,1.9);if(!LT)for(const y of [.52,2.3])b("dark",s*2.5,y,-.02,.05,.05,2.1);b("green",s*2.5,.31,.02,.04,.36,1.9);
      if(!LT)b("cream",s*1.25,1.42,1.034,2.3,.07,.004);}
    for(let i=0;i<(LT?1:4);i++)b("green",0,LT?.34:.17+i*.115,1.05,4.9,LT?.48:.1,.03);
    // the roof: a thin tray falling to the back, its ribs, a gutter with its pipe, a deep board along the front for the name
    const pitch=.075;b("cream",0,2.6,-.12,5.8,.05,2.9,pitch);if(!LT)b("steel",0,2.655,-.12,5.86,.03,2.96,pitch);
    if(!LT)for(let i=0;i<9;i++){b("steel",-2.8+i*.7,2.685,-.12,.04,.04,2.94,pitch);if(i%2)b("dark",-2.8+i*.7,2.55,-.1,.05,.07,2.7,pitch);}
    b("green",0,2.66,-1.6,5.9,.3,.07);if(!LT){b("steel",0,2.5,1.36,5.86,.09,.1);b("steel",2.72,1.3,1.33,.07,2.36,.07);}
    b("green",0,2.99,-1.6,3.75,.42,.1);if(!LT)for(const x of [-1.5,1.5])b("dark",x,2.95,-1.5,.06,.5,.06);
    // the bench: slats on cast feet, an arm in the middle so that nobody sleeps on it
    for(let i=0;i<(LT?1:4);i++)b("wood",-.3,.47,LT?.7:.53+i*.115,3.4,.04,LT?.44:.095);for(let i=0;i<(LT?1:2);i++)b("wood",-.3,LT?.84:.75+i*.17,.95+(LT?0:i*.03),3.4,LT?.3:.13,.035,.12);
    for(const x of [-1.8,-.3,1.2]){b("dark",x,.25,.7,.05,.4,.36);if(!LT){b("dark",x,.7,.93,.05,.5,.05,.12);b("dark",x,.66,.66,.05,.04,.46);}}
    K.solid(-2.6,2.6,.95,1.15,0,2.5);for(const s of [-1,1])K.solid(s*2.5-.08,s*2.5+.08,-1,1,0,2.4);K.solid(-2,1.4,.5,.95,0,.5);
    b("lamp",0,2.5,0,1.5,.05,.16);if(!LT)b("dark",0,2.545,0,1.6,.05,.22);
    // the times in their frame, the map beside them, the bin by the post
    b("dark",1.9,1.5,1.0,.92,1.2,.04);b("paper",1.9,1.5,.975,.8,1.08,.02);b("green",1.9,1.93,.96,.72,.14,.014);
    for(let i=0;i<(LT?2:8);i++)for(const [x,w] of LT?[[0,.6]]:[[-.24,.12],[.08,.38]])b("dark",1.9+x,1.76-i*(LT?.34:.095),.962,w,.03,.01);
    if(!LT){b("red",1.62,1.06,.962,.1,.05,.012);b("dark",1.9,1.06,.962,.34,.05,.01);}
    K.cyl("green",-2.95,.48,-1.0,.21,.19,.78,LT?6:10);if(!LT)K.cyl("dark",-2.95,.89,-1.0,.225,.225,.05,10);K.solid(-3.17,-2.73,-1.22,-.78,0,.92);
    F.finishPaint(K,M,{lamp:false,glass:false});const l=w(0,-1.4),p=w(0,-1.66),q=w(0,-1.66);F.lightAt?.(A,l[0],3,l[1],0);
    F.board?.(A,name,3.6,.42,p[0],2.92,p[1],Math.PI+ry,"#2f5a4c","#e9e2cc");F.board?.(A,times,2.4,.2,q[0],2.58,q[1],Math.PI+ry,"#e9e2cc","#2a2e30");
  };
  F.firstStop=(arena,sign)=>{
    A=arena;const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,S.x,0,S.z,0),b=(k,x,y,z,w,h,d,ry,rx,rz)=>K.box(k,x,y,z,w,h,d,ry,rx,rz);
    const M=stopPaint(L);
    F.patch?.(A.root,[{x:S.x+9,z:S.z-1.6,w:42,d:8}],"slabs");
    F.shelter(A,S.x,S.z,0,"MEADOW ROAD","COACH   "+(F.coachTimes?F.coachTimes("W:E",3):"10.15"));
    // the pole with the sign, a bin
    K.cyl("steel",-4.6,1.5,-1.2,.05,.05,3,8);b("red",-4.6,2.7,-1.2,.62,.62,.05);b("cream",-4.6,2.7,-1.235,.4,.12,.01);K.cyl("dark",3.6,.45,.5,.26,.22,.9,10);K.solid(3.3,3.9,.2,.8,0,.9);
    F.finishPaint(K,M,{lamp:false,glass:false});
    // (the coach itself, and every other stop it has: coach.js)
    if(F.coachSigns)try{F.coachSigns(A);}catch(e){console.error("[coach stops]",e);}
    if(C.markCollidersDirty)C.markCollidersDirty();
  };
  // ---------------------------------------------------------------- the load
  const N=F.load={ped:null,car:null,phase:"",t:0,off:0,hop:0,in:false,hunt:0,huntT:0},CASES=4,L=()=>C.loads,B=()=>C.boarding&&C.boarding.board?C.boarding:null;
  N.left=()=>N.car&&L()?L().inCar(N.car).filter(b=>b.goods&&b.goods.of==="hers").length:0;
  // A NEW LIFE: nobody and nothing of the last one stands about
  N.clear=()=>{const p=N.ped;if(p){if(p._npcAttached&&C.npcLife)C.npcLife.detach(p,{parent:A&&A.root,state:"idle"});p.inCar=null;if(p.dead)p.collected=true;if(C.cityUnpostNpc)C.cityUnpostNpc(p);}drop();
    if(R.car&&!R.car._scrapped&&C.cityScrapCar)C.cityScrapCar(R.car);R.car=null;Object.assign(N,{ped:null,car:null,phase:"",t:0,off:0,hop:0,in:false,hunt:0,huntT:0,rolls:false});};
  // the truck and what is in it, gone together
  function drop(){const c=N.car;if(!c)return;if(L())for(const b of L().inCar(c))if(b.goods&&b.goods.of==="hers")L().gone(b);if(!c._scrapped&&C.cityScrapCar)C.cityScrapCar(c);N.car=null;}
  // (he is spoken to by her: nobody else begins meanwhile, city/peds.js)
  const ear=(p,n)=>{const e=C.cityEar;if(e)n?e.take(p,n):e.drop(p);};
  const gate=()=>{const T=F.towns&&F.towns[RIVER],l=T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="GATE NEWS & TOBACCO");return l&&l.building.door;};
  // the way, on the map: to Rivergate while the job is on, and off it when it is over
  const MARK="Rivergate, the newsstand",way=on=>{const M=C.fullMap,q=gate();if(!M||!q)return;const w=M.waypoint&&M.waypoint();if(on){if(!w&&M.setWaypoint)M.setWaypoint(q.x,q.z,MARK,{exact:true});}else if(w&&Math.hypot(w.x-q.x,w.z-q.z)<8&&M.clearWaypoint)M.clearWaypoint();};
  function meet(){
    if(N.ped)return true;const p=C.cityPostNpc&&C.cityPostNpc(S.x+17.5,S.z-1.0,{src:"first:load",face:-Math.PI/2,archetype:"resident",kind:"civilian",name:"Dana Marsh",gender:"f",age:36,outfit:"denim_jacket",wealth:.35,aggr:.25});if(!p)return false;N.ped=p;p.controlled=true;p.state="idle";p.speed=0;p.cash=Math.max(p.cash|0,S.fare);
    // (her nose to the road and to the west, where Rivergate is, and nothing before it: she stood along the kerb, and whoever gave it gas took the shelter with him)
    const c=N.car=C.cityAddParkedCar?C.cityAddParkedCar(S.x+20.5,S.z-3.4,-Math.PI*.75,{modelName:"Bison Rampart",color:0x5f7a68,force:true}):null;
    if(c){c._persist=true;if(L())for(let i=0;i<CASES;i++){const b=L().put(c.pos.x,.6,c.pos.z,{id:"medicine",of:"hers"});if(b&&!L().hand(b,c,L().place(c),0))L().gone(b);}}
    N.phase="come";N.t=0;ear(p,64);return true;
  }
  const aboard=()=>N.ped&&N.ped._cbzSeat&&N.ped._cbzSeat.veh===N.car,seat=()=>aboard()&&N.ped._cbzSeat.id;
  function out(){const p=N.ped;N.in=false;if(aboard()&&B())B().alight(p);}
  // round the truck, the door, and in: the city's own way of getting into a car (city/boarding.js)
  function board(dt,slot){const m=N.ped,c=N.car,b=B();m.controlled=true;if(!b||m._cbzArc)return;if((N.hop+=dt)<1)return;N.hop=0;if(Math.hypot(m.pos.x-c.pos.x,m.pos.z-c.pos.z)<13)b.board(m,c,{slot,role:slot==="driver"?"driver":"partner",run:true});else if(C.cityErrand)C.cityErrand.go(m,c.pos.x,c.pos.z,true);}
  // she takes the wheel, and is gone
  function goes(word,why){const m=N.ped;ear(m,0);way(0);if(word)say(m,word,3);N.phase="off";N.t=0;N.hop=1;N.rolls=false;N.in=false;if(why)D.load=why;D.ride=day();if(N.car&&!N.car.player)N.car.owned=false;save();}
  function robbed(){const c=N.car,n=N.left();N.phase="over";D.load="robbed";D.ride=day();if(c){c.owned=false;c.stolen=true;}way(0);say(N.ped,"That's my truck! Stop!",4);if(aboard())out();if(C.cityCrime){try{C.cityCrime(60,{x:C.player.pos.x,z:C.player.pos.z,type:"gta",instant:true});}catch(e){}}if(C.wants&&C.wants.owes)C.wants.owes(200+n*240,"That truck wasn't yours.",2,.7);save();}
  F.loadYes=()=>{const m=N.ped,c=N.car;if(N.phase!=="ask"||!c)return;ear(m,0);N.phase="go";N.t=0;N.off=0;N.hop=1;c.owned=true;c.stolen=false;m.cash=Math.max(0,(m.cash|0)-S.now);pay(S.now);N.best=1e9;N.warn=0;N.near=false;N.wait=0;way(1);say(m,$(S.now)+" now, and the rest when we get there. You drive.",3);save();};
  F.loadNo=()=>{if(N.phase==="ask")goes("Okay, then I've got to go.","left");};
  function loadTick(dt){
    const p=C.player.pos,m=N.ped,c=N.car;if(!N.phase||N.phase==="over"||!m)return;N.t+=dt;const d=Math.hypot(m.pos.x-p.x,m.pos.z-p.z);
    if(m.dead){way(0);N.phase="over";D.load="dead";if(c&&!c.player)c.owned=false;save();return;}
    if(!c||c.dead||c.exploded||c._scrapped||c._sold){if(aboard())out();way(0);N.phase="over";D.load="wreck";m.controlled=false;if(c&&c._sold)robbed();else say(m,"My truck! Do you have any idea what that was worth?",4);save();return;}
    if(N.phase==="come"||N.phase==="ask"){
      if(c.player){robbed();return;}if(m.rage||C.cityErrand.flees(m)||m.restraint){N.phase="over";m.controlled=false;D.load="left";save();return;}
      if(N.phase==="come"){if(N.t<1.6)return;if(d<2.7){if(C.cityErrand)C.cityErrand.stand(m);N.phase="ask";N.t=0;ear(m,42);say(m,"Two guys are trying to steal my truck. Can you drive it to Rivergate for me? "+$(S.fare)+".",5);}else if(d>70||N.t>60)goes("","left");else if((N.hop-=dt)<=0){N.hop=.6;if(C.cityErrand)C.cityErrand.go(m,p.x,p.z,d>8);}return;}
      if(m.group)m.group.rotation.y=Math.atan2(p.x-m.pos.x,p.z-m.pos.z);if(N.t>40||d>14)goes("Forget it. I'll drive it myself.","left");return;
    }
    if(N.phase==="go"){
      if(N.in&&!m._cbzSeat)N.in=false;if(!N.in){if(aboard())N.in=true;else{board(dt,"shotgun");if(c.player&&!m._cbzArc&&d>26){robbed();return;}return;}}
      // (he got in on her side: he is the one who drives)
      if(c.player&&C.carSeats&&C.carSeats.seatOf&&C.citySeatShift&&C.carSeats.seatOf(c,C.player)&&C.carSeats.seatOf(c,C.player)!=="driver")C.citySeatShift({to:"driver",quiet:true});
      const M=F.roadmen,v=Math.abs(c.v||0);if(M&&/hold|take/.test(M.mode))N.off=0;
      const q=gate(),e=q?Math.hypot(c.pos.x-q.x,c.pos.z-q.z):1e9;
      // (she waits. She only takes the wheel herself when he has plainly gone somewhere else)
      if(!c.player){N.at2=false;if(/hold|take|fight/.test(M&&M.mode||""))return;N.off+=dt;if(N.off>(N.wait?55:22)*(N.wait+1)&&d>5&&d<60&&N.wait<3){N.wait++;say(m,N.wait===1?"Are you coming? It's the newsstand in Rivergate.":"We need to get going before those two find us.",3.4);}if(d>90&&N.off>40||N.off>240&&d>6)goes("You know what? I'll drive it myself.","left");return;}N.off=0;
      if(!N.at2){N.at2=true;way(1);}
      // the wrong way: she says so, and then she wants out, and it is a stolen truck
      if(e<N.best)N.best=e;if(e>N.best+260&&N.warn<1){N.warn=1;say(m,"This isn't the way to Rivergate. Turn around.",3.6);}if(e>N.best+520&&N.warn<2){N.warn=2;say(m,"Hey! Where are you taking me? Let me out!",3.6);}if(e>N.best+760||N.warn>1&&v<1.5){robbed();return;}if(e<N.best+120)N.warn=0;
      if(e<130&&!N.near){N.near=true;say(m,"It's the newsstand up there. Pull over anywhere out front.",3.6);}
      // the two men: behind him on the open road, once he is under way, and once more if he shook them off
      if(M&&M.follow&&!M.mode&&v>7&&N.hunt<2&&N.left()&&(N.huntT-=dt)<=0){N.huntT=1;const q=M.road(p,c.heading||0);if(q&&M.follow(q)){N.hunt++;N.huntT=45;say(m,N.hunt>1?"There they are again!":"That's them, behind us. Don't stop.",3.6);}}
      if(e<36&&v<2.2){const n=N.left(),w=Math.round((S.fare-S.now)*n/CASES);if(w)pay(w);goes(n===CASES?$(w)+". You're a lifesaver. Thank you!":n?$(w)+". That's all I can give you for what's left.":"They got all of it. I'm sorry, I can't pay you with nothing to sell.",n?"done":"lost");}return;
    }
    if(N.phase==="off"){
      if(c.player){if(N.t>25||Math.hypot(c.pos.x-(N.at?N.at.x:c.pos.x),c.pos.z-(N.at?N.at.z:c.pos.z))>45){N.at=null;robbed();}else if(!N.at)N.at={x:c.pos.x,z:c.pos.z};return;}N.at=null;
      if(!N.rolls){if(seat()==="driver"&&!m._cbzArc){N.rolls=true;c.npcDriver=m;m.inCar=c;c.abandoned=false;const h=c.heading||0;if(F.roadmen&&F.roadmen.roll)F.roadmen.roll(c);if(C.cityRouteDrive)C.cityRouteDrive(c,{mode:"goto",goalX:p.z>-100?2400:-1200,goalZ:p.z>-100?600:-620,topV:18,offRoadTopV:9,allowOffRoad:true,stopDist:6,dirty:true});N.h=h;}else if(aboard()&&!m._cbzArc){if((N.hop+=dt)>1){N.hop=0;B()&&B().alight(m);}}else board(dt,"driver");}
      const e=Math.hypot(c.pos.x-p.x,c.pos.z-p.z);if(e>(N.rolls&&N.t<=200?150:60)&&F.vehicleHidden(c)&&(aboard()||!C.leave||C.leave.unseen(m.pos))){N.phase="over";if(C.cityUnpostNpc)C.cityUnpostNpc(m);N.ped=null;drop();}
    }
  }

  // ---------------------------------------------------------------- Ray, and a car
  const R=F.ray={ped:null,car:null,post:false,bar:false,find:0,no:-9,said:-9},HE=()=>F.same("ray",{name:"Ray",gender:"m",age:34,outfit:"tracksuit",wealth:.3,aggr:.2});
  const motel=()=>{const q=F.places[RIVER];let b=null,bd=420;for(const m of C.cityMotels?C.cityMotels():[]){const d=m.lot&&m.lot.building&&m.lot.building.door;if(!d)continue;const e=Math.hypot(d.x-q[1],d.z-q[2]);if(e<bd){bd=e;b=d;}}return b;};
  F.rayPrice=cash=>Math.max(60,Math.min(450,Math.floor(cash*.92/5)*5));
  function ray(){
    const d=motel();if(!d||!C.cityStaffPost)return;R.post=true;const tx=-d.nz,tz=d.nx,at=(o,l)=>({x:d.x-d.nx*o+tx*l,z:d.z-d.nz*o+tz*l}),a=at(8.5,7),c=at(9,10.2);R.at=a;R.lot=c;
    C.cityStaffPost({venue:"first",id:"first:ray",x:a.x,z:a.z,face:Math.atan2(-d.nx,-d.nz),near:90,far:170,job:null,archetype:"hustler",alive:()=>{const h=hour();return h>=9&&h<19.5&&!(D.ray&&D.ray.sold!=null)&&!(D.tale&&(D.tale.s!=="paid"||D.tale.day===day()));},opts:HE(),after:p=>{R.ped=F.part(p);}});
  }
  // (his place in the bar: once the bar stands. A town is built when one comes near it; asked for at the start there was
  // no room yet, and he was never in it)
  function rayBar(){
    if(!C.cityStaffPost)return;const b=(()=>{const T=F.towns&&F.towns[RIVER];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE PORTCULLIS");})();if(b&&C.interiorDoorPost){const q=C.interiorDoorPost(b.building,4,1.8)||C.interiorDoorPost(b.building,3.2,-1.8);if(q){R.bar=true;C.cityStaffPost({venue:"first",id:"first:ray2",x:q.x,z:q.z,face:q.face,near:60,far:120,job:null,archetype:"hustler",alive:()=>{const h=hour();return(h>=19||h<1)&&!!(D.ray&&D.ray.hot&&!D.ray.even)&&!(D.tale&&(D.tale.s!=="paid"||D.tale.day===day()));},opts:F.same("ray",Object.assign({occlusion:true},HE())),after:p=>{R.ped=F.part(p);}});}}
  }
  function rayTick(dt){
    if(!R.post)ray();if(!R.bar)rayBar();if(!R.post)return;const p=C.player.pos,he=R.ped;
    if(he&&!he.dead&&he.pos&&R.car&&!(D.ray&&D.ray.sold!=null)&&R.said!==day()&&!C.player.driving&&Math.hypot(he.pos.x-p.x,he.pos.z-p.z)<4){R.said=day();say(he,"That one. "+$(F.rayPrice(g.cash||0))+" and it's yours. It runs great.",4);}
    if(!R.car&&!(D.ray&&D.ray.sold!=null)&&Math.hypot(p.x-R.lot.x,p.z-R.lot.z)<(C.sight?C.sight().far+60:150)&&hour()>=9&&hour()<19.5&&C.cityAddParkedCar&&C.unseen({x:R.lot.x,z:R.lot.z,r:3,waited:R.wait=(R.wait||0)+dt}))R.car=C.cityAddParkedCar(R.lot.x,R.lot.z,Math.PI,{modelName:"Bison Stampede",color:0xc7702c,force:true})||null;
    // somebody in uniform looks at the number plate
    const c=R.car,q=D.ray;
    // (found, it goes back to the director: as soon as he is out of it and nobody looks, it is gone)
    if(c&&q&&q.hot&&!c.player&&!c._arrestRide&&Math.hypot(c.pos.x-p.x,c.pos.z-p.z)>25&&(!C.leave||C.leave.unseen(c.pos))){R.car=null;c._persist=false;if(C.cityScrapCar)C.cityScrapCar(c);return;}
    if(!c||!q||q.sold==null||q.hot||!c.player)return;if((R.find-=dt)>0)return;R.find=.7;const see=C.brain&&C.brain.perception&&C.brain.perception.sees,me=C.city&&C.city.playerActor;if(!see||!me)return;
    for(const k of C.cityCops||[])if(!k.dead&&Math.abs(k.pos.x-p.x)<30&&Math.abs(k.pos.z-p.z)<30&&see(k,me,{range:26,fovHalf:1.4})){q.hot=true;c.owned=false;c.stolen=true;save();say(k,"That car was reported stolen! Get out of the vehicle!",4.5);if(C.cityRaiseStars)try{C.cityRaiseStars(1,"stolen car");}catch(e){}return;}
  }

  // ---------------------------------------------------------------- what one can say
  const sells=()=>!(F.rayAsks&&F.rayAsks())&&!!R.car&&!(D.ray&&D.ray.sold!=null)&&R.no!==day()&&R.said===day();
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&!m.rage&&Math.hypot(m.pos.x-px,m.pos.z-pz)<r;
    F.fixtures({id:"first-hour",kind:"firsthour",prio:10,
      list:(ctx,px,pz)=>{const o=[];if(C.player.driving)return null;if(N.phase==="ask"&&near(N.ped,px,pz,5))o.push({who:"ask",ped:N.ped,x:N.ped.pos.x,y:1.2,z:N.ped.pos.z});if(near(R.ped,px,pz,4))o.push({who:"ray",ped:R.ped,x:R.ped.pos.x,y:1.2,z:R.ped.pos.z});
return o.length?o:null;},
      reach:()=>5,dot:()=>-.2,name:()=>"",
      verbs:[
        {id:"load-yes",slot:"e",prio:14,label:()=>"Accept",canShow:r=>r.who==="ask",onSelect:()=>F.loadYes()},
        {id:"load-no",slot:"q",prio:13,label:()=>"Reject",canShow:r=>r.who==="ask",onSelect:()=>F.loadNo()},
        {id:"ray-yes",slot:"e",prio:12,label:()=>"Accept",canShow:r=>r.who==="ray"&&sells(),onSelect:r=>{const n=F.rayPrice(g.cash||0);if((g.cash||0)<n||!take(n)){say(r.ped,"Come back when you've got at least sixty bucks.");return;}D.ray={sold:day(),paid:n};if(R.car){R.car.owned=true;R.car.stolen=false;R.car._persist=true;}save();say(r.ped,"Pleasure doing business. I'd stay away from cops in that thing.",4);}},
        {id:"ray-no",slot:"q",prio:11,label:()=>"Reject",canShow:r=>r.who==="ray"&&sells(),onSelect:r=>{R.no=day();say(r.ped,"Suit yourself. Enjoy walking.",2.4);}},
        {id:"first-money",slot:"e",prio:12,bad:true,label:()=>"My money",canShow:r=>r.who==="ray"&&!(F.rayAsks&&F.rayAsks())&&!!(D.ray&&D.ray.hot&&!D.ray.even),onSelect:r=>{const q=D.ray,gun=!!(C.cityHasGun&&C.cityHasGun());if(!gun&&q.asked!==day()){q.asked=day();save();say(r.ped,"What money? I don't know what you're talking about.");return;}q.even=true;save();pay(gun?q.paid+80:q.paid);say(r.ped,gun?"Okay, okay! Take it! Take all of it!":"Fine, here's your money. Now leave me alone.",4);}},
      ]});
  }
  let acc=0,loaded=false;
  if(C.onUpdate)C.onUpdate(41.86,dt=>{
    if(!A||!C.player||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;dt=Math.min(dt||0,.1);
    if(!loaded&&F.data){loaded=true;if(F.data.first&&F.data.first!==D&&!fresh)Object.assign(D,F.data.first);F.data.first=D;if(C.cityStaffVenue)C.cityStaffVenue("first",{stations:3,note:"Ray"});}
    if(fresh){
      // the first frame: the coach at the kerb, a truck behind it, and he looks across the meadow at the white house
      if(fresh.t===0){if(F.coach&&F.coach.first)F.coach.first(4.5);meet();const p=C.player.pos,y=Math.atan2(770-p.x,-930-p.z);if(C.cam){C.cam.yaw=y+Math.PI;C.cam.pitch=.04;}if(C.playerChar)C.playerChar.group.rotation.y=y;}
      fresh.t+=dt;if(fresh.t>.6){meet();fresh=null;}
    }
    loadTick(dt);if((acc+=dt)<.5)return;const t=acc;acc=0;wire();rayTick(t);
  });
})(window.CBZ);

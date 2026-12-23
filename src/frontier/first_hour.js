/* The first hour of a new life in Frontier. Nobody explains anything.

   He comes by coach. It puts him down at a quarter past ten where the road to the White House
   turns off, with forty dollars, and drives on. There it stands, under the mountain, at the
   end of its avenue; down the highway, half a kilometre back, are the first houses of Juniper
   and the sign of a motel. Beside an old pickup waits a woman with her
   hand in plaster and the post for Rivergate, and asks whether he can drive.

     Nell Ferris, 60   sells papers and tobacco in Rivergate. Sixty dollars for the drive, and
                       she talks about what they pass, once, as somebody does who is from there:
                       the motel, who pays, who is lonely, and to be inside by dark. After that
                       one knows a face, and it has work on the mornings of the coach.
                       Whoever has no car takes hers for the day, and brings it back that night.
                       Or one takes her truck and leaves her in the road. Or gets out at the lights
                       and leaves her sitting in it: she waits a minute, calls, gets out, takes the
                       coach, and is behind her counter in the morning. She has not forgotten.
     Ray               stands by Rivergate's motel with a car for sale, for about what one has.
                       It is not his car.
     the night         comes nineteen minutes after the coach. A bed is thirty dollars.

     F.arrive(game)    city/origins.js: a new life begins here
     F.viewReach(x,z)  the open meadow between the stop and the white house (world.js clearance)
     F.nellSays(x,z)   which of her lines belongs to this place on the road                      */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game||{},S=F.stop={x:648,z:-683,purse:40,fare:60},RIVER=14,NEW={came:false,nell:"",ride:-9,post:null,ray:null,truck:null,back:null,lent:null,fare:null,fifth:null,quill:null,tale:null,boat:null,voss:null,lens:null,north:null,desert:null},D=F.first=Object.assign({},NEW);
  F.viewReach=(x,z)=>{const ax=236,az=-694,bx=716,bz=-862,t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(z-az)*(bz-az))/((bx-ax)**2+(bz-az)**2)));return Math.hypot(x-ax-(bx-ax)*t,z-az-(bz-az)*t)-24;};
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.2);},save=()=>{try{F.save&&F.save();}catch(e){}},pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},take=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true),$=n=>"$"+Math.round(n).toLocaleString("en-US");
  let fresh=null;
  F.arrive=game=>{if(F.nell)F.nell.clear();const p=C.player.pos;p.set(S.x+7.6,.05,S.z-1.4);game.cash=S.purse;Object.assign(D,NEW,{came:true});if(F.data)F.data.first=D;for(const k of ["renner","vane"])if(F[k]&&F[k].anew)F[k].anew();if(F.localsAnew)F.localsAnew();if(F.tradeAnew)F.tradeAnew();if(F.northAnew)F.northAnew();if(F.desertAnew)F.desertAnew();if(F.shiftAnew)F.shiftAnew();if(F.dogsAnew)F.dogsAnew();if(F.fifthAnew)F.fifthAnew();if(F.quillAnew)F.quillAnew();if(F.bargainsAnew)F.bargainsAnew();                       // (whom one robbed or shot in another life is alive in this one)
    fresh={t:0};save();return{x:p.x,z:p.z};};

  /* ---- WHAT SHE SAYS, AND WHERE. [where, line]: said once, in this order, when the car is there */
  const ROAD=F.nellRoad=[
    [(x,z)=>x>300,"Through the town, then left at the lights. ... That is the President's, yes. One may look. Keep off his grass, they are quick."],
    [(x,z)=>x<196&&x>60&&z<-640,"The motel. Thirty for the small room. You will want that by dark."],
    [(x,z)=>x<52&&z<-640,"The bank. And over there the pawnbroker. Mostly the same customers."],
    [(x,z)=>x<60&&z>-560&&z<-120,"Since autumn there are men in the desert with a black kite on their cars. If you see smoke out east, go round."],
    [(x,z)=>z>-60&&z<230,"If you want to earn: Holub. He sits in THE HIRING HALL in Southport, one till five. I never asked him what for."],
    [(x,z)=>z>270&&z<450,"And there is an old lady on a rock, out west, past Westhaven. Vane. She likes a new face. God knows she sees few."],
    [(x,z)=>z>470,"Rivergate. Wind your window up. It is the shop with the papers outside."]];
  F.nellSays=(x,z,k)=>{for(let i=k||0;i<ROAD.length;i++)if(ROAD[i][0](x,z))return i;return -1;};

  // ---------------------------------------------------------------- the stop, drawn
  if(!window.THREE)return;
  const THREE=window.THREE;let A=null,coach=null,box=null;
  const stopPaint=L=>({conc:L.conc(0x9c978c),steel:L.paint(0x4c5559),green:L.paint(0x2f5a4c),cream:L.paint(0xd9cfb4),glass:L.glass(),wood:L.paint(0x7b6042),dark:L.paint(0x22262a),lamp:L.glow(0xffe2ae,1.1),red:L.paint(0x9c3a2c),paper:L.paint(0xd8d2c0)});
  // a coach shelter, open to the road (ry 0: the road lies north of it): three walls, a bench, a timetable, a lamp
  F.shelter=(A,x,z,ry,name,times)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,x,0,z,ry),M=stopPaint(L),w=(a,b)=>K.w(a,b);
    for(const s of [-1,1])K.box("steel",s*2.5,1.25,-1.1,.09,2.5,.09);K.box("green",0,1.2,1.05,5.1,2.4,.1);for(const s of [-1,1]){K.box("green",s*2.5,.45,0,.09,.9,2.1);K.box("glass",s*2.5,1.6,0,.03,1.4,2);K.box("steel",s*2.5,2.36,0,.09,.09,2.2);}K.box("cream",0,2.56,-.15,5.7,.14,2.9);K.box("green",0,2.56,-1.62,5.7,.26,.06);
    K.box("wood",-.3,.46,.7,3.4,.07,.46);K.box("wood",-.3,.84,.93,3.4,.36,.05);for(const x of [-1.8,-.3,1.2])K.box("steel",x,.23,.7,.06,.46,.42);K.solid(-2.6,2.6,.95,1.15,0,2.5);for(const s of [-1,1])K.solid(s*2.5-.08,s*2.5+.08,-1,1,0,2.4);K.solid(-2,1.4,.5,.95,0,.5);K.box("lamp",0,2.44,0,.9,.06,.22);
    K.box("paper",1.9,1.5,.98,.8,1.1,.03);K.box("dark",1.9,1.86,.955,.6,.14,.02);for(let i=0;i<5;i++)K.box("dark",1.9,1.62-i*.11,.955,.56,.03,.02);
    F.finishPaint(K,M,{lamp:false,glass:false});const l=w(0,-1.4),p=w(0,-1.62),q=w(0,-1.66);F.lightAt?.(A,l[0],3,l[1],0);
    F.board?.(A,name,3.6,.42,p[0],2.92,p[1],Math.PI+ry,"#2f5a4c","#e9e2cc");F.board?.(A,times,2.4,.2,q[0],2.58,q[1],Math.PI+ry,"#e9e2cc","#2a2e30");
  };
  F.firstStop=(arena,sign)=>{
    A=arena;const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,S.x,0,S.z,0),b=(k,x,y,z,w,h,d,ry,rx,rz)=>K.box(k,x,y,z,w,h,d,ry,rx,rz);
    const M=stopPaint(L);
    F.patch?.(A.root,[{x:S.x+9,z:S.z-1.6,w:42,d:8}],"slabs");
    F.shelter(A,S.x,S.z,0,"WHITE HOUSE ROAD","COACH  10.15  DAILY");
    // the pole with the sign, a bin, a crate with yesterday's papers, tufts of grass at the wall
    K.cyl("steel",-4.6,1.5,-1.2,.05,.05,3,8);b("red",-4.6,2.7,-1.2,.62,.62,.05);b("cream",-4.6,2.7,-1.235,.4,.12,.01);K.cyl("dark",3.6,.45,.5,.26,.22,.9,10);K.solid(3.3,3.9,.2,.8,0,.9);b("wood",-3.7,.22,.6,.7,.44,.5);b("paper",-3.7,.47,.6,.5,.08,.36,.2);
    F.finishPaint(K,M,{lamp:false,glass:false});
    // the post for Rivergate, on the kerb
    {const k=new O.Frame(new THREE.Group(),0,0,0,0);k.box("wood",0,.24,0,.8,.48,.56);k.box("paper",0,.52,0,.62,.1,.42,.1);k.box("paper",.06,.61,.02,.5,.08,.36,-.12);for(const s of [-.41,.41])k.box("dark",s,.32,0,.02,.06,.2);box=F.finishPaint(k,M,{});box.name="the post";box.userData.dynamic=true;box.traverse(o=>{o.matrixAutoUpdate=true;});box.position.set(S.x+13.4,.02,S.z-2.2);box.visible=false;A.root.add(box);}
    // ---- the coach: eleven metres of it, cream over green
    {const k=new O.Frame(new THREE.Group(),0,0,0,0),B=(m,x,y,z,w,h,d,ry,rx,rz)=>k.box(m,x,y,z,w,h,d,ry,rx,rz);B("green",0,1.02,0,2.5,1.0,10.9);B("cream",0,2.45,0,2.5,.5,10.9);B("cream",0,2.78,0,2.3,.2,10.6);B("dark",0,1.86,0,2.42,.72,10.7);for(let i=0;i<9;i++)for(const s of [-1,1])B("cream",s*1.235,1.86,-4.9+i*1.22,.05,.74,.12);B("red",0,1.5,0,2.53,.07,10.92);B("dark",0,1.95,5.46,2.2,1.0,.05);B("dark",0,1.95,-5.46,1.9,.7,.05);B("cream",0,2.6,5.48,1.5,.24,.03);B("dark",0,.5,0,2.3,.2,10.4);B("steel",0,.62,5.55,2.4,.24,.16);B("steel",0,.62,-5.55,2.4,.24,.16);for(const s of [-1,1]){B("lamp",s*.92,.98,5.47,.3,.22,.04);B("red",s*1.0,1.05,-5.47,.2,.3,.04);B("steel",s*1.42,2.1,5.2,.05,.42,.24);}B("steel",1.26,1.5,3.9,.03,1.9,.95);B("dark",1.275,1.75,3.9,.02,1.2,.8);B("green",0,2.98,-1.4,1.6,.24,2.2);
      const G=F.finishPaint(k,M,{glass:false,lamp:false});const wh=[];for(const z of [3.3,-3.0])for(const s of [-1,1]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,.3,16).rotateZ(Math.PI/2),M.dark),h=new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,.32,8).rotateZ(Math.PI/2),M.steel);w.add(h);w.position.set(s*1.08,.5,z);G.add(w);wh.push(w);}
      F.board&&(()=>{const m=F.board({root:G},"RIVERGATE LINES",3.4,.3,1.262,1.12,-.6,Math.PI/2,"#2f5a4c","#e9e2cc"),n=F.board({root:G},"RIVERGATE LINES",3.4,.3,-1.262,1.12,-.6,-Math.PI/2,"#2f5a4c","#e9e2cc");void m;void n;})();
      G.name="the coach";G.userData.dynamic=true;G.traverse(o=>{o.matrixAutoUpdate=true;o.userData.dynamic=true;});G.rotation.y=Math.PI/2;G.visible=false;A.root.add(G);coach={G,wh,x:0,v:0,on:false,wait:0,col:{minX:0,maxX:0,minZ:S.z-10.9,maxZ:S.z-8.2,y0:0,y1:3,ref:null},day:-1};}
    if(C.markCollidersDirty)C.markCollidersDirty();
  };
  // it stands at the kerb, shuts its door, and pulls out east, past the turn to the white house
  const deck=(x,z)=>C.cityGroundHeightAt?C.cityGroundHeightAt(x,z):0;       // (the highway's asphalt lies nine centimetres high)
  function coachIn(wait){if(!coach)return;const c=coach;c.on=true;c.x=S.x-3.5;c.v=0;c.wait=wait;c.day=day();c.G.visible=true;c.G.position.set(c.x,deck(c.x,S.z-9.5),S.z-9.5);solid(true);}
  function solid(on){const c=coach.col;if(on){c.minX=coach.x-5.5;c.maxX=coach.x+5.5;if(!coach.has){coach.has=true;C.colliderAdd?C.colliderAdd(c):C.colliders.push(c);}}else if(coach.has){coach.has=false;if(C.colliderRemove)C.colliderRemove(c);else{const i=C.colliders.indexOf(c);if(i>=0)C.colliders.splice(i,1);}}}
  function coachTick(dt){
    const c=coach;if(!c)return;const p=C.player.pos;
    if(!c.on){const h=hour();if(h>=10.05&&h<10.3&&c.day!==day()&&Math.hypot(p.x-S.x,p.z-S.z)<700&&(!C.npcMintSafe||C.npcMintSafe(S.x-3.5,S.z-9.5,30)))coachIn(26);return;}
    if((c.wait-=dt)>0)return;if(c.has){solid(false);if(C.sfxAt)C.sfxAt("door_close",c.x+4,S.z-8,{});}
    // (somebody stands before it: it waits)
    const dx=p.x-c.x;if(dx>4&&dx<11+c.v*1.1&&Math.abs(p.z-(S.z-9.5-c.out*4))<2.2){c.v=Math.max(0,c.v-dt*9);}else c.v=Math.min(21,c.v+dt*(c.v<6?1.5:1.1));
    c.x+=c.v*dt;c.out=Math.max(0,Math.min(1,(c.x-S.x+1)/26));const e=c.out*c.out*(3-2*c.out);c.G.position.set(c.x,deck(c.x,S.z-9.5-e*2.6),S.z-9.5-e*2.6);c.G.rotation.y=Math.PI/2+Math.sin(c.out*Math.PI)*.10;for(const w of c.wh)w.rotation.x+=c.v*dt/.5;
    if(c.x>1500||Math.hypot(p.x-c.x,p.z-S.z)>900){c.on=false;c.G.visible=false;}
  }

  // ---------------------------------------------------------------- Nell
  const N=F.nell={ped:null,car:null,phase:"",t:0,said:0,k:0,off:0};
  // A NEW LIFE: nobody and nothing of the last one stands about (each arrival had put another of her, and another truck, beside the first)
  N.clear=()=>{const p=N.ped;if(p){if(p._npcAttached&&C.npcLife)C.npcLife.detach(p,{parent:A&&A.root,state:"idle"});p.inCar=null;if(p.dead)p.collected=true;if(C.cityUnpostNpc)C.cityUnpostNpc(p);}
    for(const c of [N.car,R.car])if(c&&!c._scrapped&&C.cityScrapCar)C.cityScrapCar(c);R.car=null;Object.assign(N,{ped:null,car:null,phase:"",t:0,said:0,k:0,off:0,in:false,has:false,hop:0,wait:false,home:null,lift:0,tell:0,fast:false,pause:0,call:0,hurt:false});if(box)box.visible=false;};
  const shop=()=>{const T=F.towns&&F.towns[RIVER];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="GATE NEWS & TOBACCO");};
  // (nobody talks to her through the window)
  F.inNells=(x,z)=>{const l=shop(),d=l&&F.doorIn(l.building);return !d||(x-d.x)*d.nx+(z-d.z)*d.nz>-.4;};
  const looks={name:"Nell Ferris",gender:"f",age:60,outfit:"denim_jacket",wealth:.25,aggr:.05};
  const dress=(p,row)=>{F.body.mark("nell",row,p);p.nameKnown=row==="shop";p._nell=1;const la=p.char&&p.char.low&&p.char.low.la;if(la&&!p._cast){const m=new THREE.Mesh(new THREE.LatheGeometry([[.050,.146],[.066,.140],[.069,.10],[.066,0],[.058,-.10],[.055,-.138],[.040,-.146]].reverse().map(q=>new THREE.Vector2(q[0],q[1])),18),new THREE.MeshLambertMaterial({color:0xe6e2d6}));m.position.y=-.14;la.add(m);p._cast=m;p.char.badArm=1;}};
  function meet(){
    if(N.ped&&F.body.of("nell")===N.ped)return true;const p=C.cityPostNpc&&C.cityPostNpc(S.x+15.2,S.z-1.0,F.same("nell",Object.assign({src:"first:nell",face:-Math.PI/2,archetype:"resident",kind:"civilian"},looks)));if(!p)return false;N.ped=p;dress(p,"stop");p.controlled=true;p.state="idle";p.speed=0;
    if(!N.car||N.car._scrapped)N.car=C.cityAddParkedCar?C.cityAddParkedCar(S.x+20.5,S.z-3.4,-Math.PI/2,{modelName:"Bison Rampart",color:0x5f7a68,force:true}):null;if(N.car)N.car._persist=true;if(box){box.position.set(S.x+13.4,.02,S.z-2.2);box.visible=true;}N.phase="wait";N.t=0;N.said=0;return true;
  }
  const sit=()=>{const p=N.ped,c=N.car;if(!p||!c||!C.npcLife||!C.carSeatPlacement)return false;const s=C.carSeatPlacement(c,"shotgun")||C.carSeatPlacement(c,"rearR");if(!s||!C.npcLife.attach(p,s.parent,s.anchor))return false;p.inCar=c;p.controlled=true;N.in=true;if(box){box.visible=false;N.has=true;}return true;};
  const out=()=>{const p=N.ped,c=N.car;if(!p||!N.in)return;if(aboard()&&B()&&C.boarding.alight(p)){N.in=false;return;}if(p._npcAttached&&C.npcLife)C.npcLife.detach(p,{parent:A.root,state:"walk"});p.inCar=null;const h=c&&c.heading!=null?c.heading:0,x=(c?c.pos.x:p.pos.x)-Math.cos(h)*1.9,z=(c?c.pos.z:p.pos.z)+Math.sin(h)*1.9;p.pos.set(x,0,z);if(p.group){p.group.position.set(x,0,z);p.group.visible=true;}N.in=false;};
  // round the truck, the door, and in beside him: the city's own way of getting into a car (city/boarding.js). Nobody
  // else has her in the meantime: given to the street she took fright and ran off along the road
  const B=()=>C.boarding&&C.boarding.board?C.boarding:null,aboard=()=>N.ped&&N.ped._cbzSeat&&N.ped._cbzSeat.veh===N.car;
  function board(dt){
    const m=N.ped,c=N.car,b=B();m.controlled=true;if(!b){if((N.hop=(N.hop||0)+dt)>2.1&&c.player)sit();return;}
    if(aboard()){N.in=true;if(box){box.visible=false;N.has=true;}return;}if(m._cbzArc)return;if((N.hop=(N.hop||0)+dt)<1)return;N.hop=0;
    if(Math.hypot(m.pos.x-c.pos.x,m.pos.z-c.pos.z)<13)b.board(m,c,{slot:"shotgun",role:"partner",run:false});
  }
  const goHome=(x,z)=>{const p=N.ped;if(!p)return;p.controlled=false;if(C.cityPostStand)C.cityPostStand(p,{x,z,kind:"watch",relaxed:true,minStars:9,tag:"first:nell",radius:.8});};
  F.nellYes=()=>{if(N.phase!=="wait")return;N.phase="go";N.t=0;N.k=0;if(N.car){N.car.owned=true;N.car.stolen=false;}N.ped.nameKnown=true;(N.ped._calls=N.ped._calls||[]).push("Nell");N.hop=1;say(N.ped,"Nell. Thank God. It pulls to the right. So did my husband.",4.5);if(box)N.lift=.001;save();};
  function robbed(){N.phase="robbed";D.nell="robbed";const c=N.car;if(c){c.owned=false;c.stolen=true;}say(N.ped,"That is my truck! That is MY TRUCK!",5);if(C.cityCrime){try{C.cityCrime(60,{x:C.player.pos.x,z:C.player.pos.z,type:"gta",instant:true});}catch(e){}}if(N.ped)goHome(S.x+1,S.z-.6);save();}
  function there(){
    N.phase="there";N.t=0;D.nell="friend";D.ride=day();save();pay(S.fare);say(N.ped,"Sixty, as I said. Inside by eight. I mean that.",5);out();const l=shop(),d=l&&F.doorIn(l.building);if(d)N.home=[d.x-d.nx*1.1,d.z-d.nz*1.1];
  }
  function nellTick(dt){
    const p=C.player.pos,m=N.ped,c=N.car;if(!N.phase||!m)return;if(m.dead){if(N.phase!=="over"){N.phase="over";D.nell="dead";if(c&&!c.player)c.owned=false;save();}return;}
    N.t+=dt;const d=Math.hypot(m.pos.x-p.x,m.pos.z-p.z);
    if(N.phase==="wait"){
      if(m.group&&d<30)m.group.rotation.y=Math.atan2(p.x-m.pos.x,p.z-m.pos.z);
      if(c&&c.player){robbed();return;}
      if(N.said===0&&N.t>3.2&&d<14){N.said=1;say(m,"You. Can you drive?",4);}else if(N.said===1&&N.t>10&&d<14){N.said=2;say(m,"My hand is in plaster and the post will not walk to Rivergate. Sixty dollars. It is ten minutes.",6.5);}else if(N.said===2&&d>34&&N.t>16){N.said=3;say(m,"Suit yourself. There is not another coach till tomorrow.",4.5);}
      // she does not stand there for ever: at noon somebody else drives her
      if(hour()>12.5&&hour()<22&&d>120){N.phase="over";D.nell="met";D.ride=day();save();if(C.cityUnpostNpc)C.cityUnpostNpc(m);if(c&&!c.player&&C.cityScrapCar)C.cityScrapCar(c);if(box)box.visible=false;}return;
    }
    if(N.phase==="go"){
      if(!c||c.dead||c.exploded||c._scrapped||c._sold){out();if(c&&c._sold)robbed();else{N.phase="over";say(m,"Thirty years I had that truck.",5);D.nell="wreck";save();}return;}
      if(N.in&&m._cbzSeat==null&&B())N.in=false;                                              // (he got out for a moment and she with him)
      if(!N.in){board(dt);if(c.player&&!m._cbzArc&&!aboard()&&d>26){robbed();return;}if(c.player&&!N.in&&Math.abs(c.v||0)>2&&!N.wait){N.wait=true;say(m,"Wait. WAIT! I am not in yet!",3);}if(!N.in)return;}
      // (he got in on her side: he is the one who drives)
      if(c.player&&C.carSeats&&C.carSeats.seatOf&&C.citySeatShift&&C.carSeats.seatOf(c,C.player)&&C.carSeats.seatOf(c,C.player)!=="driver")C.citySeatShift({to:"driver",quiet:true});
      // he has got out and left her sitting there: she calls after him, twice, and then she does not wait
      if(!c.player){N.off+=dt;if(C.player.dead||C.player._cityArrested)N.hurt=true;if(N.in&&d>5&&N.off>9&&!N.call){N.call=1;say(m,"Hello? ... It does not drive itself.",4);}else if(N.in&&N.off>40&&N.call===1){N.call=2;say(m,"I am sitting in the middle of the road here!",4);}
        if(N.off>70){out();c.owned=false;N.phase="left";N.t=0;D.nell=N.hurt?"met":"left";D.ride=day();if(!N.hurt)say(m,"I could have walked by now.",5);save();}return;}N.off=0;N.call=0;
      const reads=!!(C.controls&&C.controls.open&&C.controls.open());if(reads)N.pause=Math.max(N.pause||0,1.2);   // (she waits until he has read how one drives)
      const x=c.pos.x,z=c.pos.z;if((N.pause=(N.pause||0)-dt)<=0){const i=F.nellSays(x,z,N.k);if(i>=0){N.k=i+1;N.pause=9;say(m,ROAD[i][1],6.5);}}
      const v=Math.abs(c.v||0);if(v>34&&!N.fast&&!reads){N.fast=true;N.pause=5;say(m,"It is post. It is not a heart.",3.5);}
      const l=shop(),q=l&&l.building.door;if(q&&Math.hypot(x-q.x,z-q.z)<21&&v<1.4)there();return;
    }
    // LEFT IN THE ROAD: to the kerb, where the coach stops for somebody it has known for thirty years. What stands about of hers she sends for
    if(N.phase==="left"){
      if(m._cbzArc||m._cbzSeat)return;
      if(c&&c.player){if(d<16&&N.t<90&&!m._cbzArc){if(m._post&&C.cityPostRelease)try{C.cityPostRelease(m,"done");}catch(e){}N.phase="go";N.off=0;N.call=0;N.hop=1;D.nell="";c.owned=true;save();say(m,"Oh. Now he is in a hurry.",4);}else{robbed();N.phase="over";}return;}
      if(!N.kerb){const h=c&&c.heading||0,s=c?5.2:0;N.kerb=[m.pos.x-Math.cos(h)*s,m.pos.z+Math.sin(h)*s];goHome(N.kerb[0],N.kerb[1]);}
      if(N.t>6&&N.call<3&&d<14){N.call=3;say(m,"The coach stops for me. It will not stop for you.",4.5);}
      if(N.t>15&&d>26&&(!C.leave||C.leave.unseen(m.pos))){N.phase="over";N.kerb=null;if(C.cityUnpostNpc)C.cityUnpostNpc(m);N.ped=null;}return;}
    if(N.phase==="there"){if(N.home&&!m._cbzArc&&!m._cbzSeat){goHome(N.home[0],N.home[1]);N.home=null;}if(c&&c.owned&&!c._scrapped){const l=shop(),q=l&&l.building.door;if(!c.player){c.owned=false;c.stolen=false;}else if(q&&Math.hypot(c.pos.x-q.x,c.pos.z-q.z)>45){robbed();N.phase="over";}}
      if(N.t>25&&Math.hypot(m.pos.x-p.x,m.pos.z-p.z)>12&&(!C.leave||C.leave.unseen(m.pos))){N.phase="over";if(C.cityUnpostNpc)C.cityUnpostNpc(m);N.ped=null;}}
  }

  // ---------------------------------------------------------------- Ray, and a car
  const R=F.ray={ped:null,car:null,post:false,bar:false,find:0},HE=()=>F.same("ray",{name:"Ray",gender:"m",age:34,outfit:"tracksuit",wealth:.3,aggr:.2});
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
    if(!R.post)ray();if(!R.bar)rayBar();if(!R.post)return;const p=C.player.pos;
    if(!R.car&&!(D.ray&&D.ray.sold!=null)&&Math.hypot(p.x-R.lot.x,p.z-R.lot.z)<(C.sight?C.sight().far+60:150)&&hour()>=9&&hour()<19.5&&C.cityAddParkedCar&&(!C.sightMayStand||C.sightMayStand(R.lot.x,R.lot.z,3,R.wait=(R.wait||0)+dt)))R.car=C.cityAddParkedCar(R.lot.x,R.lot.z,Math.PI,{modelName:"Bison Stampede",color:0xc7702c,force:true})||null;
    // somebody in uniform looks at the number plate
    const c=R.car,q=D.ray;
    // (found, it goes back to the director: as soon as he is out of it and nobody looks, it is gone)
    if(c&&q&&q.hot&&!c.player&&!c._arrestRide&&Math.hypot(c.pos.x-p.x,c.pos.z-p.z)>25&&(!C.leave||C.leave.unseen(c.pos))){R.car=null;c._persist=false;if(C.cityScrapCar)C.cityScrapCar(c);return;}
    if(!c||!q||q.sold==null||q.hot||!c.player)return;if((R.find-=dt)>0)return;R.find=.7;const see=C.brain&&C.brain.perception&&C.brain.perception.sees,me=C.city&&C.city.playerActor;if(!see||!me)return;
    for(const k of C.cityCops||[])if(!k.dead&&Math.abs(k.pos.x-p.x)<30&&Math.abs(k.pos.z-p.z)<30&&see(k,me,{range:26,fovHalf:1.4})){q.hot=true;c.owned=false;c.stolen=true;save();say(k,"That is the bank director's car. OUT of it!",4.5);if(C.cityRaiseStars)try{C.cityRaiseStars(1,"stolen car");}catch(e){}return;}
  }

  // ---------------------------------------------------------------- what one can say
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&!m.rage&&Math.hypot(m.pos.x-px,m.pos.z-pz)<r;
    F.fixtures({id:"first-hour",kind:"firsthour",prio:10,
      list:(ctx,px,pz)=>{const o=[];if(C.player.driving)return null;if(N.phase==="wait"&&near(N.ped,px,pz,5))o.push({who:"ask",ped:N.ped,x:N.ped.pos.x,y:1.2,z:N.ped.pos.z});if(near(N.keep,px,pz,4.2)&&F.inNells(px,pz))o.push({who:"nell",ped:N.keep,x:N.keep.pos.x,y:1.2,z:N.keep.pos.z});if(near(R.ped,px,pz,4))o.push({who:"ray",ped:R.ped,x:R.ped.pos.x,y:1.2,z:R.ped.pos.z});
        if(D.post===1&&box&&box.visible&&Math.hypot(box.position.x-px,box.position.z-pz)<2.6)o.push({who:"box",x:box.position.x,y:.6,z:box.position.z});return o.length?o:null;},
      reach:()=>5,dot:()=>-.2,name:r=>({ask:"A woman with a truck",nell:"Nell Ferris",ray:"A man by a car",box:"The post"})[r.who],
      verbs:[
        {id:"first-yes",slot:"e",prio:13,label:()=>"I can drive",canShow:r=>r.who==="ask",onSelect:()=>F.nellYes()},
        {id:"first-post",slot:"e",prio:12,label:()=>"Anything to fetch?",canShow:r=>r.who==="nell"&&!D.post,onSelect:r=>{if(D.nell==="robbed"){say(r.ped,"You. ... Buy something or get out.");return;}if(D.nell==="wreck"){say(r.ped,"On what? You drove it into a wall.");return;}if(D.nell==="sold"){say(r.ped,"Not by you.");return;}if(D.nell==="cold"){say(r.ped,"Somebody else fetches it now.");return;}if(D.nell==="left"){if(D.ride===day()||hour()>14){say(r.ped,"You have some nerve. Not today.");return;}D.post=1;D.fare=30;save();say(r.ped,"You left me sitting at a crossing with forty letters. ... The post is at the stop by half past ten. Thirty, this time. And I count them.",6.5);return;}if(D.ride===day()||hour()>14){say(r.ped,"Tomorrow. The coach comes at a quarter past ten.");return;}D.post=1;save();say(r.ped,"The post is at the stop in Juniper by half past ten. Forty-five. In whatever you drive.",5);}},
        {id:"first-give",slot:"e",prio:12,label:()=>"Here is the post",canShow:r=>r.who==="nell"&&D.post===2,onSelect:r=>{const n=D.fare||45,made=D.nell==="left";D.post=null;D.fare=null;D.ride=day();if(made||D.nell==="met")D.nell="friend";save();pay(n);say(r.ped,made?"Forty. I counted. ... Thirty. So you do arrive, now and then.":"Not even wet. Forty-five.");}},
        // whoever has no car: hers, for the day
        {id:"first-truck",slot:"q",prio:11,label:()=>"I have no car",canShow:r=>r.who==="nell"&&D.post===1&&D.truck==null&&/friend|met/.test(D.nell)&&!mine(),onSelect:r=>{F.nellLends();save();say(r.ped,"Then take mine, it is outside. It pulls to the right. I want it back tonight.",5.5);}},
        {id:"first-back",slot:"q",prio:11,label:()=>"Your truck is outside",canShow:r=>r.who==="nell"&&D.truck!=null&&D.post==null&&(D.truck!==day()||hour()>(D.lent||0)+.7)&&home(N.car),onSelect:r=>{got();say(r.ped,"So it is. With all its wheels.");}},
        {id:"first-who",slot:"q",prio:9,label:()=>"Who pays around here?",canShow:r=>r.who==="nell"&&D.nell==="friend",onSelect:r=>{N.tell=(N.tell||0)+1;say(r.ped,["Holub. THE HIRING HALL, Southport. One till five.","The old lady on Vane Rock pays in kindness. It is a currency. The road goes when the tide comes, six o'clock.","Somebody in this town pays for everything. That is what is wrong with it.","There are two parties a week at a house south of Southport. In a good suit one eats for nothing."][(N.tell-1)%4],5.5);}},
        {id:"first-box",slot:"e",prio:12,label:()=>"Take the post",canShow:r=>r.who==="box",onSelect:()=>{D.post=2;box.visible=false;save();}},
        {id:"first-buy",slot:"e",prio:12,label:()=>"That one, "+$(F.rayPrice(g.cash||0)),canShow:r=>r.who==="ray"&&!!R.car&&!(D.ray&&D.ray.sold!=null),onSelect:r=>{const n=F.rayPrice(g.cash||0);if((g.cash||0)<n||!take(n)){say(r.ped,"Come back with sixty.");return;}D.ray={sold:day(),paid:n};if(R.car){R.car.owned=true;R.car.stolen=false;R.car._persist=true;}save();say(r.ped,"Goes like a dream. The papers come by post.",4.5);}},
        {id:"first-money",slot:"e",prio:12,bad:true,label:()=>"My money",canShow:r=>r.who==="ray"&&!!(D.ray&&D.ray.hot&&!D.ray.even),onSelect:r=>{const q=D.ray,gun=!!(C.cityHasGun&&C.cityHasGun());if(!gun&&q.asked!==day()){q.asked=day();save();say(r.ped,"What money? ... Who are you?");return;}q.even=true;save();pay(gun?q.paid+80:q.paid);say(r.ped,gun?"All right! All right. And what I have on me. Take it.":"You are a bore, you know that? Here.",4);}},
      ]});
  }
  // she stands in her shop, every day from eight to seven
  let kept=false;function keep(){const l=shop();if(kept||!l||!C.interiorDoorPost||!C.cityStaffPost)return;const q=C.interiorDoorPost(l.building,3,1.7)||C.interiorDoorPost(l.building,3.4,-1.7)||C.interiorDoorPost(l.building,4.4,0);if(!q)return;kept=true;C.cityStaffPost({venue:"first",id:"first:nell",x:q.x,z:q.z,face:q.face,near:60,far:120,job:null,archetype:"resident",alive:()=>{const h=hour();return(h>=8&&h<19||!!(F.fifthLamp&&F.fifthLamp()))&&/friend|robbed|left|met|wreck|sold|cold/.test(D.nell)&&(N.phase==="over"||!N.phase||N.phase==="robbed"&&D.ride!==-9)&&F.body.may("nell","shop");},opts:F.same("nell",Object.assign({occlusion:true,kind:"civilian"},looks)),after:p=>{N.keep=p;dress(p,"shop");}});}

  /* HER TRUCK FOR A DAY. It stands before the shop, or is put there where nobody looks; it is his till the night,
     and at half past seven in the morning she looks out of the window. There: well. Not there: he has stolen it. */
  const R2={t:0},door=()=>{const l=shop();return l&&l.building.door;},home=c=>{const d=door();return !!(d&&c&&!c._scrapped&&!c.dead&&!c.exploded&&!c.player&&c.pos&&Math.hypot(c.pos.x-d.x,c.pos.z-d.z)<70);};
  // (has he one of his own about? her truck is for somebody who came on foot)
  F.nellLends=()=>{if(mine())return false;D.truck=day();D.lent=hour();D.back=null;R2.t=0;return true;};
  const mine=()=>{const p=C.player.pos;return (C.cityCars||[]).some(c=>c&&c!==N.car&&(c.owned||c===R.car&&D.ray&&!D.ray.hot)&&!c.dead&&c.pos&&Math.hypot(c.pos.x-p.x,c.pos.z-p.z)<60);};
  function got(b){D.truck=null;D.back=b||null;if(N.car){N.car.owned=false;N.car.stolen=false;}save();}
  function truckTick(t){
    const p=C.player.pos,k=N.keep;
    if(D.back&&D.nell!=="friend")D.back=null;if(D.back&&k&&!k.dead&&!k._gone&&Math.hypot(k.pos.x-p.x,k.pos.z-p.z)<4.5){D.back=null;save();say(k,"It was outside this morning. I looked before I put the kettle on.",5);}
    // (left somewhere, she has it fetched)
    if(D.truck==null){const c=N.car;if(c&&!c.player&&!c._scrapped&&N.phase==="over"&&/left|met/.test(D.nell)&&!home(c)&&Math.hypot(c.pos.x-p.x,c.pos.z-p.z)>60&&(!C.leave||C.leave.unseen(c.pos))){N.car=null;c._persist=false;if(C.cityScrapCar)C.cityScrapCar(c);}return;}
    let c=N.car;if(c&&c._scrapped)c=N.car=null;
    if(!c){const d=door(),q=d&&F.kerbAt&&F.kerbAt(RIVER,"GATE NEWS & TOBACCO");if(!q||Math.hypot(d.x-p.x,d.z-p.z)>150)return;
      for(const s of [0,7,-7,14,-14,22,-22]){const x=q.x+q.fx*s,z=q.z+q.fz*s;if((R2.t<20&&C.npcMintSafe&&!C.npcMintSafe(x,z,9))||(C.cityCars||[]).some(o=>o&&!o.dead&&o.pos&&Math.hypot(o.pos.x-x,o.pos.z-z)<6))continue;c=N.car=C.cityAddParkedCar?C.cityAddParkedCar(x,z,Math.atan2(q.fx,q.fz),{modelName:"Bison Rampart",color:0x5f7a68,force:true}):null;if(c)c._persist=true;break;}
      R2.t+=t;if(!c)return;}
    if(D.truck===day()||hour()<7.5){if(!c.owned&&!c._sold){c.owned=true;c.stolen=false;}return;}
    // the morning after
    if(home(c)){got(true);return;}
    D.truck=null;c.owned=false;if(c.dead||c.exploded)D.nell="wreck";else{D.nell="robbed";c.stolen=true;}save();
  }

  let acc=0,loaded=false;
  if(C.onUpdate)C.onUpdate(41.86,dt=>{
    if(!A||!C.player||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;dt=Math.min(dt||0,.1);
    if(!loaded&&F.data){loaded=true;if(F.data.first&&F.data.first!==D&&!fresh)Object.assign(D,F.data.first);F.data.first=D;if(C.cityStaffVenue)C.cityStaffVenue("first",{stations:3,note:"Nell and Ray"});}
    if(fresh){
      // the first frame: the coach at the kerb, she by her truck, and he looks across the meadow at the white house
      if(fresh.t===0){coachIn(4.5);meet();const p=C.player.pos,y=Math.atan2(770-p.x,-930-p.z);if(C.cam){C.cam.yaw=y+Math.PI;C.cam.pitch=.04;}if(C.playerChar)C.playerChar.group.rotation.y=y;}
      fresh.t+=dt;if(fresh.t>.6){meet();fresh=null;}
    }
    coachTick(dt);nellTick(dt);if((acc+=dt)<.5)return;const t=acc;acc=0;wire();keep();rayTick(t);truckTick(t);
    if(D.post===1&&box&&!box.visible&&hour()>=10.3&&hour()<18){box.position.set(S.x+3.2,.02,S.z-1.6);box.visible=true;}
  });
})(window.CBZ);

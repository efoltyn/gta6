/* Two people who want to know what he does in the south.

   ADA QUILL is the City Marshal of Rivergate, 52, the one Casimir Renner never bought. By day she stands beside
   her own door. Whoever brought the white van to the cove is called over: a white van went down there, he drove it,
   and in Renner's study lies a book in which he writes down who pays and who looks the other way. Bring it, and she
   has seen no van. She gives him four days. After that her deputies have been told what he looks like.

   RAY sees everybody who talks to her. He stands across the street that afternoon, and in the evening he sits in THE
   PORTCULLIS, and it costs four hundred that he forgets it, for a week. Or he is driven to Westhaven, tonight. Or the
   marshal hears where the man is who sells other people's cars. Or nothing: then he sells it, before midnight, and in
   the south they know where he has been.

   Kept with the first hour: F.first.quill {told, until, s}, F.first.tale {day, s}
     F.taleStep(T, d, n)   what the night does with it by itself (n: the hour, 24 and more after midnight)
     F.raySees()  he stands across the street;  F.raySells()  he waits in the bar (first_hour.js asks both)
     F.marshal    {ped}, F.rayRide {phase, ped, car}                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first)return;
  const D=F.first,N=F.nell,g=C.game||{},RIVER=14,WEST=3,PRICE=400,DAYS=4,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},$=n=>"$"+Math.round(n).toLocaleString("en-US"),spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true);
  const R=()=>F.renner&&F.renner.D,V=F.rayRide={phase:"",t:0,ped:null,car:null,hop:0},M=F.marshal={ped:null},ray={ped:null};
  F.taleStep=(T,d,n)=>{
    if(!T)return null;
    if(T.s==="asked"&&(d>T.day||n>=24)){T.s="sold";return"sold";}
    if(T.s==="paid"&&d>=T.until){T.s="asked";T.day=d;T.again=(T.again||0)+1;return"again";}
    return null;
  };
  const price=()=>PRICE+200*((D.tale&&D.tale.again)||0);
  F.raySees=()=>{const T=D.tale,h=hour();return !!T&&T.s==="asked"&&T.day===day()&&h>=8&&h<19;};
  F.raySells=()=>{const T=D.tale,n=late();return !!T&&(T.s==="asked"||T.s==="paid"&&T.day===day())&&T.day===day()&&n>=19&&n<25&&!V.phase;};
  F.quillAnew=()=>{if(V.ped&&V.ped._cbzSeat&&C.boarding&&C.boarding.alight)try{C.boarding.alight(V.ped);}catch(e){}Object.assign(V,{phase:"",t:0,ped:null,car:null,hop:0});step=0;t0=0;};

  // ---------------------------------------------------------------- she
  const TELL=["A white van went down to the cove this week. You drove it.","Renner writes everything down. Who pays, how much, and who looks the other way. There is a book, in his study.","Nobody ever asked me to look the other way. ... Bring it here, and I have seen no van."];
  let step=0,t0=0,hail=0;
  const due=()=>{const r=R();return !D.quill&&!!r&&(r.done||0)>=1&&(r.last==null||r.last<day())&&r.book!=="law"&&!r.gone;};
  function quill(dt){
    const m=M.ped,p=C.player.pos;if(!m||m.dead||m._gone||m.rage||!m.pos||(g.wanted|0)>0)return;const n=hyp(m.pos.x-p.x,m.pos.z-p.z);hail-=dt;
    if(D.quill&&D.quill.owes&&n<5&&!C.player.driving){const w=D.quill.owes;D.quill.owes=0;if(C.city&&C.city.addCash)C.city.addCash(w);if(C.sfx)C.sfx("coin");save();say(m,"Three thousand, and there is no receipt. ... It was the letters that did it. He had them painted new in spring.",6.5);return;}
    if(due()&&!step&&n<17&&n>4&&hail<=0&&!C.player.driving){hail=14;m._faceT=2;say(m,"You. A word.",3);}
    if(n>5.2||C.player.driving){t0=0;return;}if(!due()&&!step)return;if((t0+=dt)<(step?5.4:.8))return;t0=0;
    say(m,TELL[step],step?6.4:4.6);if(++step>2){step=0;D.quill={told:day(),until:day()+DAYS,s:"asked",ask:true};D.tale={day:day(),s:"asked"};save();}
  }
  // four days, and no book: whoever of her people sees him has a pen with him
  let look=0;
  function pen(dt){
    const q=D.quill;if(!q||q.s==="done"||q.s==="taken"||day()<=q.until||(look-=dt)>0)return;look=1;const r=R();if(r&&(r.book==="law"||r.gone)){q.s="done";save();return;}
    const p=C.player.pos,a=C.city&&C.city.playerActor,see=C.brain&&C.brain.perception&&C.brain.perception.sees;if(!a||!see||C.player.dead||(g.wanted|0)>0)return;
    for(const k of C.cityCops||[])if(!k.dead&&k._office===RIVER&&hyp(k.pos.x-p.x,k.pos.z-p.z)<26&&see(k,a,{range:24,fovHalf:1.3})){q.s="taken";save();say(k,"That is the one with the van. The marshal has a pen for him!",4.5);if(C.cityRaiseStars)try{C.cityRaiseStars(2,"accessory");}catch(e){}return;}
  }
  // the book is on her table (renner_after.js pays for it)
  F.quillBook=m=>{if(D.quill){D.quill.s="done";D.quill.ask=false;}g._pettyBustN=0;save();if(m)say(m,"Voss too. On every fourth page. ... I have never seen a van in my life.",6);};

  // ---------------------------------------------------------------- he
  // whoever of his cars stands near enough to take somebody along in
  const wheels=p=>{let b=null,bd=16;for(const c of C.cityCars||[]){if(!c||c.dead||!c.pos||!(c.owned||c===N.car&&D.truck!=null||c.player))continue;const d=hyp(c.pos.x-p.x,c.pos.z-p.z);if(d<bd){bd=d;b=c;}}return b;};
  function off(){const m=V.ped,c=V.car;if(!m)return;if(m._cbzSeat&&C.boarding&&C.boarding.alight&&C.boarding.alight(m))return;if(m._npcAttached&&C.npcLife)C.npcLife.detach(m,{parent:C.city.arena.root,state:"walk"});m.inCar=null;if(c&&c.pos&&!m._cbzArc){const h=c.heading||0;m.pos.set(c.pos.x-Math.cos(h)*1.9,0,c.pos.z+Math.sin(h)*1.9);}}
  const stay=(m,x,z)=>{m.controlled=false;if(C.cityPostStand)C.cityPostStand(m,{x,z,kind:"watch",relaxed:true,minStars:9,tag:"first:ray",radius:.8});};
  function rideTick(dt){
    const m=V.ped,c=V.car,p=C.player.pos;if(!V.phase)return;V.t+=dt;if(!m||m.dead||m._gone){V.phase="";return;}
    if(V.phase==="ride"){
      const in_=!!(m._cbzSeat&&m._cbzSeat.veh===c);if(!c||c.dead||c.exploded||c._scrapped){off();V.phase="over";V.t=0;return;}
      if(!in_){m.controlled=true;if(!m._cbzArc&&(V.hop+=dt)>1){V.hop=0;if(hyp(m.pos.x-c.pos.x,m.pos.z-c.pos.z)<14&&C.boarding&&C.boarding.board)C.boarding.board(m,c,{slot:"shotgun",role:"partner",run:false});}if(V.t>70){say(m,"I have changed my mind. I like it here.",4);D.tale.s="asked";V.phase="over";V.t=0;stay(m,m.pos.x,m.pos.z);save();}return;}
      V.t=Math.min(V.t,5);const q=F.places[WEST],d=hyp(c.pos.x-q[1],c.pos.z-q[2]);
      if(!V.said&&hyp(c.pos.x,c.pos.z-600)>420){V.said=1;say(m,"I sold a man his own car once. He said it felt familiar.",5.5);}
      if(c.player){V.left=0;}else if((V.left=(V.left||0)+dt)>45&&d>260){off();say(m,"So this is where. ... I know people here too, you know.",5);D.tale.s="asked";V.phase="over";V.t=0;save();return;}
      if(d<230&&Math.abs(c.v||0)<1.4){off();D.tale.s="gone";V.phase="over";V.t=0;save();say(m,"Westhaven. They sell cars here, I have heard. Honestly, even. ... You have never seen me.",6.5);}return;
    }
    if(V.phase==="over"){if(!m._cbzArc&&!m._cbzSeat&&!m._post)stay(m,m.pos.x+1.2,m.pos.z);if(V.t>12&&hyp(m.pos.x-p.x,m.pos.z-p.z)>24&&(!C.leave||C.leave.unseen(m.pos))){if(C.cityUnpostNpc)C.cityUnpostNpc(m);V.phase="";V.ped=null;}}
  }
  // what he says when he sees him come by: once across the street, once at the bar
  let said="";
  function talk(){
    const T=D.tale,m=ray.ped,p=C.player.pos;if(!T||T.s!=="asked"||!m||m.dead||m._gone||!m.pos||V.phase||C.player.driving)return;const k=T.day+(late()>=19?"b":"a")+(T.again||0);if(said===k||hyp(m.pos.x-p.x,m.pos.z-p.z)>5)return;said=k;
    say(m,late()<19?(D.ray&&D.ray.sold!=null?"No hard feelings about the car. ... ":"")+"That was a long talk you had. In the south they pay for a talk like that.":T.again?"A week. How it flies. I am beginning to remember.":"I have an appointment on the telephone at midnight. Unless something comes up.",6);
  }

  // ---------------------------------------------------------------- the posts
  let posted=false,bar=false;const ROWS=[];
  function posts(){
    if(!C.cityStaffPost)return;const s=F.lawPlan&&F.lawPlan(RIVER);
    if(!posted&&s){posted=true;const d=s.lot.door,tx=-d.nz,tz=d.nx,K=s.lot.laneTarget,gap=Math.max(1.6,(K.x-s.x)*d.nx+(K.z-s.z)*d.nz),L=F.layoutOf(RIVER).lanes.find(q=>q.name===s.lot.street),w=(L?L.half:4.4)*2,at=(o,l)=>({x:s.x+d.nx*o+tx*l,z:s.z+d.nz*o+tz*l}),a=at(1.35,4.3),b=at(gap+w+1.1,-5.5);M.at=a;M.across=b;
      C.cityStaffPost({venue:"first",id:"first:quill",x:a.x,z:a.z,face:Math.atan2(d.nx,d.nz),near:90,far:170,job:null,archetype:"professional",alive:()=>{const h=hour();return h>=8&&h<19.5;},opts:F.same("quill",{name:"Ada Quill",gender:"f",age:52,outfit:"usmarshal",wealth:.5,aggr:.3,organization:"state",hp:140}),after:p=>{M.ped=F.part(p);p.job="city marshal";p.nameKnown=true;}});
      ROWS.push(C.cityStaffPost({venue:"first",id:"first:ray3",x:b.x,z:b.z,face:Math.atan2(-d.nx,-d.nz),near:90,far:170,job:null,archetype:"hustler",alive:()=>F.raySees()&&!V.phase,opts:F.same("ray",{name:"Ray",gender:"m",age:34,outfit:"tracksuit",wealth:.3,aggr:.2}),after:p=>{ray.ped=F.part(p);}}));}
    if(!bar&&C.interiorDoorPost){const T=F.towns&&F.towns[RIVER],l=T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE PORTCULLIS"),q=l&&(C.interiorDoorPost(l.building,4,1.8)||C.interiorDoorPost(l.building,3.2,-1.8));if(q){bar=true;
      ROWS.push(C.cityStaffPost({venue:"first",id:"first:ray4",x:q.x,z:q.z,face:q.face,near:60,far:120,job:null,archetype:"hustler",alive:()=>F.raySells(),opts:F.same("ray",{name:"Ray",gender:"m",age:34,outfit:"tracksuit",wealth:.3,aggr:.2,occlusion:true}),after:p=>{ray.ped=F.part(p);}}));}}
  }

  // ---------------------------------------------------------------- what one can say
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<r,row=(who,m)=>({who,ped:m,x:m.pos.x,y:1.2,z:m.pos.z});
    F.fixtures({id:"quill",kind:"quill",prio:10,
      list:(ctx,px,pz)=>{const o=[];if(C.player.driving)return null;if(near(M.ped,px,pz,4.6))o.push(row("she",M.ped));if(D.tale&&!V.phase&&near(ray.ped,px,pz,4.6))o.push(row("ray",ray.ped));return o.length?o:null;},
      reach:()=>5,dot:()=>-.3,name:r=>r.who==="she"?"Ada Quill":"Ray",
      verbs:[
        {id:"quill-yes",slot:"e",prio:13,label:()=>"I'll bring it",canShow:r=>r.who==="she"&&!!D.quill&&!!D.quill.ask,onSelect:r=>{D.quill.ask=false;D.quill.yes=true;save();say(r.ped,"Not in the street, with everybody watching. My door is open. ... Four days.",6);}},
        {id:"quill-no",slot:"q",prio:12,label:()=>"What van?",canShow:r=>r.who==="she"&&!!D.quill&&!!D.quill.ask,onSelect:r=>{D.quill.ask=false;save();say(r.ped,"A white one. Think about it. I have a pen, and you have four days.",5);}},
        {id:"quill-book",slot:"e",prio:15,label:()=>"Renner's book",canShow:r=>r.who==="she"&&!!R()&&R().book==="you"&&!!F.rennerLaw,onSelect:r=>{F.rennerLaw();F.quillBook(r.ped);}},
        {id:"quill-ray",slot:"q",prio:11,bad:true,label:()=>"The man who sells the cars",canShow:r=>{const T=D.tale;return r.who==="she"&&!(D.quill&&D.quill.ask)&&!!T&&/asked|paid/.test(T.s);},onSelect:r=>{D.tale.s="jail";g._pettyBustN=0;save();say(r.ped,"Ray? Three years I have been looking for that telephone number. ... There was a ticket with your name on it. I cannot find it.",6.5);if(C.city&&C.city.note)C.city.note("By evening his chair in THE PORTCULLIS is empty.",4);}},
        {id:"ray-pay",slot:"e",prio:13,label:()=>"Forget it. "+$(price()),canShow:r=>r.who==="ray"&&D.tale.s==="asked"&&(g.cash||0)>=price(),onSelect:r=>{if(!spend(price()))return;D.tale.s="paid";D.tale.until=day()+7;save();say(r.ped,"What talk? ... See. For a week I am good at this.",4.5);}},
        {id:"ray-ride",slot:"q",prio:12,label:()=>"You are leaving town. Get in",canShow:r=>r.who==="ray"&&D.tale.s==="asked",onSelect:r=>{const c=wheels(r.ped.pos);if(!c){say(r.ped,"In what? On your back?",3);return;}if(r.ped._post&&C.cityPostRelease)try{C.cityPostRelease(r.ped,"done");}catch(e){}r.ped.staffPost=null;for(const q of ROWS)if(q&&q.ped===r.ped)q.ped=null;Object.assign(V,{phase:"ride",t:0,hop:1,ped:r.ped,car:c,said:0,left:0});D.tale.s="ride";save();say(r.ped,"Now? ... Westhaven, then. I have an aunt there who does not know me.",5);}},
      ]});
  }
  if(F.localNews)F.localNews.push(["quill",RIVER,()=>!!(D.quill&&D.quill.s==="asked"),"The marshal had you by the sleeve. We all looked at our shoes."],["rayjail",RIVER,()=>!!(D.tale&&D.tale.s==="jail"),"They have fetched Ray. He was in the middle of selling somebody his own bicycle."]);

  let acc=0;
  if(C.onUpdate)C.onUpdate(41.856,dt=>{
    if((acc+=Math.min(dt||0,.1))<.25)return;const t=acc;acc=0;if(!D.came||!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;wire();rideTick(t);
    const T=D.tale;if(T&&T.s==="ride"&&!V.phase)T.s="asked";if(T&&/asked|paid/.test(T.s)&&ray.ped&&ray.ped.dead)T.s="dead";
    const e=V.phase==="ride"?null:F.taleStep(D.tale,day(),late());
    if(e){if(e==="sold"){const r=R();if(r&&!r.gone){r.trust=0;r.cold=day()+5;r.work=null;r.hunt={until:day()+3,sent:0};if(F.renner.life)F.renner.life.pass=null;}}save();}
    const p=C.player.pos;if(Math.abs(p.x)>420||Math.abs(p.z-600)>420)return;posts();quill(t);pen(t);talk();
  });
})(window.CBZ);

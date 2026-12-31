/* Two people who want to know what he does in the south.

   ADA QUILL is the City Marshal of Rivergate, the one Casimir Renner never bought. By day she stands beside her own door. Whoever has
   worked for him is called over, once: she wants his book, the one in which he writes down who pays, and it is six thousand
   (renner_after.js). Accept, Reject; it lies in his study either way.

   RAY sees everybody who talks to her. That afternoon he stands across the street, in the evening he sits in THE PORTCULLIS, and it
   costs four hundred that he forgets it, for a week. Not paid, he sells it before midnight, and in the south they know where he has
   been. Or the marshal hears where the man is who sells other people's cars.

   Kept with the life: F.first.quill {told, s, owes}, F.first.tale {day, s}
     F.taleStep(T, d, n)   what the night does with it by itself (n: the hour, 24 and more after midnight)
     F.raySees()  he stands across the street;  F.raySells()  he waits in the bar (first_hour.js asks both)
     F.marshal    {ped}                                                                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first)return;
  const D=F.first,g=C.game||{},RIVER=14,PRICE=400,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},$=n=>"$"+Math.round(n).toLocaleString("en-US"),spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true);
  const R=()=>F.renner&&F.renner.D,M=F.marshal={ped:null},ray={ped:null};
  F.taleStep=(T,d,n)=>{
    if(!T)return null;
    if(T.s==="asked"&&(d>T.day||n>=24)){T.s="sold";return"sold";}
    if(T.s==="paid"&&d>=T.until){T.s="asked";T.day=d;T.again=(T.again||0)+1;return"again";}
    return null;
  };
  const price=()=>PRICE+200*((D.tale&&D.tale.again)||0);
  F.raySees=()=>{const T=D.tale,h=hour();return !!T&&T.s==="asked"&&T.day===day()&&h>=8&&h<19;};
  F.raySells=()=>{const T=D.tale,n=late();return !!T&&(T.s==="asked"||T.s==="paid"&&T.day===day())&&T.day===day()&&n>=19&&n<25;};
  F.quillAnew=()=>{asks=false;said="";};

  // ---------------------------------------------------------------- she
  let hail=0,asks=false;
  const due=()=>{const r=R();return !D.quill&&!!r&&(r.done||0)>=1&&r.book!=="law"&&!r.gone;};
  function quill(dt){
    const m=M.ped,p=C.player.pos;if(!m||m.dead||m._gone||m.rage||!m.pos||(g.wanted|0)>0||C.player.driving){asks=false;return;}const n=hyp(m.pos.x-p.x,m.pos.z-p.z);hail-=dt;
    if(D.quill&&D.quill.owes&&n<5){const w=D.quill.owes;D.quill.owes=0;if(C.city&&C.city.addCash)C.city.addCash(w);if(C.sfx)C.sfx("coin");save();say(m,$(w)+". And we never had this conversation.",4);return;}
    if(!due()){asks=false;return;}
    if(!asks&&n<17&&n>4&&hail<=0){hail=14;m._faceT=2;say(m,"Hey, you. Can I talk to you for a second?",3);}
    if(n<4.6&&!asks){asks=true;say(m,"Renner keeps a ledger of everybody who pays him. If you can get it for me, I'll give you $6,000.",5);}else if(n>9)asks=false;
  }
  const told=s=>{asks=false;D.quill={told:day(),s};D.tale={day:day(),s:"asked"};save();};
  // the book is on her table (renner_after.js pays for it)
  F.quillBook=m=>{if(D.quill)D.quill.s="done";g._pettyBustN=0;save();if(m)say(m,"Voss is in here too? He's on almost every page. Son of a bitch.",4);};

  // ---------------------------------------------------------------- he: once across the street, once at the bar
  let said="";
  function talk(){
    const T=D.tale,m=ray.ped,p=C.player.pos;if(!T||T.s!=="asked"||!m||m.dead||m._gone||!m.pos||C.player.driving)return;const k=T.day+(late()>=19?"b":"a")+(T.again||0);if(said===k||hyp(m.pos.x-p.x,m.pos.z-p.z)>5)return;said=k;
    say(m,"I saw you talking to the marshal. Give me "+$(price())+" and I won't tell Renner.",5);
  }

  // ---------------------------------------------------------------- the posts
  let posted=false,bar=false;const HE=()=>F.same("ray",{name:"Ray",gender:"m",age:34,outfit:"tracksuit",wealth:.3,aggr:.2});
  function posts(){
    if(!C.cityStaffPost)return;const s=F.lawPlan&&F.lawPlan(RIVER);
    if(!posted&&s){posted=true;const d=s.lot.door,tx=-d.nz,tz=d.nx,K=s.lot.laneTarget,gap=Math.max(1.6,(K.x-s.x)*d.nx+(K.z-s.z)*d.nz),L=F.layoutOf(RIVER).lanes.find(q=>q.name===s.lot.street),w=(L?L.half:4.4)*2,at=(o,l)=>({x:s.x+d.nx*o+tx*l,z:s.z+d.nz*o+tz*l}),a=at(1.35,4.3),b=at(gap+w+1.1,-5.5);M.at=a;M.across=b;
      C.cityStaffPost({venue:"first",id:"first:quill",x:a.x,z:a.z,face:Math.atan2(d.nx,d.nz),near:90,far:170,job:null,archetype:"professional",alive:()=>{const h=hour();return h>=8&&h<19.5;},opts:F.same("quill",{name:"Ada Quill",gender:"f",age:52,outfit:"usmarshal",wealth:.5,aggr:.3,organization:"state",hp:140}),after:p=>{M.ped=F.part(p);p.job="city marshal";p.nameKnown=true;}});
      C.cityStaffPost({venue:"first",id:"first:ray3",x:b.x,z:b.z,face:Math.atan2(-d.nx,-d.nz),near:90,far:170,job:null,archetype:"hustler",alive:()=>F.raySees(),opts:HE(),after:p=>{ray.ped=F.part(p);}});}
    if(!bar&&C.interiorDoorPost){const T=F.towns&&F.towns[RIVER],l=T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE PORTCULLIS"),q=l&&(C.interiorDoorPost(l.building,4,1.8)||C.interiorDoorPost(l.building,3.2,-1.8));if(q){bar=true;
      C.cityStaffPost({venue:"first",id:"first:ray4",x:q.x,z:q.z,face:q.face,near:60,far:120,job:null,archetype:"hustler",alive:()=>F.raySells(),opts:Object.assign(HE(),{occlusion:true}),after:p=>{ray.ped=F.part(p);}});}}
  }

  // ---------------------------------------------------------------- what one can say
  F.rayAsks=()=>!!D.tale&&D.tale.s==="asked";                                                     // (he wants money for his silence: until that is settled he sells nobody a car, first_hour.js)
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<r,row=(who,m)=>({who,ped:m,x:m.pos.x,y:1.2,z:m.pos.z}),wants=()=>!!D.tale&&D.tale.s==="asked";
    F.fixtures({id:"quill",kind:"quill",prio:10,
      list:(ctx,px,pz)=>{const o=[];if(C.player.driving)return null;if(near(M.ped,px,pz,4.6))o.push(row("she",M.ped));if(wants()&&near(ray.ped,px,pz,4.6))o.push(row("ray",ray.ped));return o.length?o:null;},
      reach:()=>5,dot:()=>-.3,name:r=>r.who==="she"?"Ada Quill":D.ray&&D.ray.sold!=null?"Ray":"",
      verbs:[
        {id:"quill-yes",slot:"e",prio:13,label:()=>"Accept",canShow:r=>r.who==="she"&&asks&&due(),onSelect:r=>{told("asked");say(r.ped,"It should be in his study. Bring it straight to me.",4);}},
        {id:"quill-no",slot:"q",prio:12,label:()=>"Reject",canShow:r=>r.who==="she"&&asks&&due(),onSelect:r=>{told("no");say(r.ped,"Okay. If you change your mind, you know where to find me.",3.4);}},
        {id:"quill-book",slot:"e",prio:15,label:()=>"Hand in book",canShow:r=>r.who==="she"&&!(asks&&due())&&!!R()&&R().book==="you"&&!!F.rennerLaw,onSelect:r=>{F.rennerLaw();F.quillBook(r.ped);}},
        {id:"quill-ray",slot:"q",prio:11,bad:true,label:()=>"Report Ray",canShow:r=>r.who==="she"&&!(asks&&due())&&!!D.tale&&/asked|paid/.test(D.tale.s),onSelect:r=>{D.tale.s="jail";g._pettyBustN=0;save();say(r.ped,"Ray, the used car guy? I'll have him picked up.",4);}},
        {id:"ray-forget",slot:"e",prio:13,label:()=>"Accept",canShow:r=>r.who==="ray"&&(g.cash||0)>=price(),onSelect:r=>{if(!spend(price()))return;D.tale.s="paid";D.tale.until=day()+7;save();say(r.ped,"Okay, I didn't see anything. That's good for a week.",3.4);}},
        {id:"ray-sell",slot:"q",prio:12,label:()=>"Reject",canShow:r=>r.who==="ray",onSelect:r=>{D.tale.day=day()-1;save();say(r.ped,"Okay. Don't say I didn't warn you.",2.6);}},
      ]});
  }
  if(F.localNews)F.localNews.push(["rayjail",RIVER,()=>!!(D.tale&&D.tale.s==="jail"),"The marshal arrested Ray. He was right in the middle of selling some guy a stolen car."]);

  let acc=0;
  if(C.onUpdate)C.onUpdate(41.856,dt=>{
    if((acc+=Math.min(dt||0,.1))<.25)return;const t=acc;acc=0;if(!D.came||!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;wire();
    const T=D.tale;if(T&&/asked|paid/.test(T.s)&&ray.ped&&ray.ped.dead)T.s="dead";
    const e=F.taleStep(T,day(),late());
    if(e){if(e==="sold"){const r=R();if(r&&!r.gone){r.trust=0;r.cold=day()+5;r.work=null;r.hunt={until:day()+3,sent:0};if(F.renner.life)F.renner.life.pass=null;}}save();}
    const p=C.player.pos;if(Math.abs(p.x)>420||Math.abs(p.z-600)>420)return;posts();quill(t);talk();
  });
})(window.CBZ);

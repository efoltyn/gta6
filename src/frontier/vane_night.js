/* A house without a lock, and what it does to whoever robs it. (Vane Rock, steps 4 and 5)

   WHAT THERE IS: the table silver, her pearls, old bonds in the library safe, and over
   the fire the portrait, worth the least. Nobody shoots. The safe opens on a date, and the
   date is on the one grave that is empty.

   SHE, AT THREE IN THE NIGHT, takes you for Edmund. Say yes and send her to bed, and she
   tells nobody; say no, and in the morning she tells Ames.

   THE WEST. They have eaten her bread there for sixty years. If anybody saw you, the shops
   of Westhaven and Orchard Row do not serve you for a week and their sheriffs do not wait
   for a second look. If she is dead by your hand, it is a month, and nobody asks who saw.

     F.vaneMorning(D, day)  what the staff find at half past six: a pure step over what is kept
     P.D                    {kind, took, fresh, wrong, heard, gone, ...}                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,g=C.game||{},WEST=[3,13],D=P.D={kind:0,took:{},fresh:[],wrong:null,heard:false,seen:false,read:false,visit:-1,nice:-1,night:-1,dawn:null,gone:null,safe:9000};
  const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)C.citySay(p,t,null,s||3.6);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3.6);},save=()=>{try{F.save&&F.save();}catch(e){}},add=(n,k)=>{const E=C.cityEcon;if(E&&E.add)E.add(n,k||1);if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  const GOODS={silver:["Table Silver",2600],jewels:["Pearl Necklace",4200],portrait:["Portrait of a Captain",600]};
  P.goods=()=>{const T=C.cityEcon&&C.cityEcon.ITEMS;if(T)for(const k in GOODS)if(!T[GOODS[k][0]])T[GOODS[k][0]]={value:GOODS[k][1],tag:"valuable"};};
  F.vaneMorning=(D,d)=>{
    const out=[];if(D.dawn===d)return out;D.dawn=d;
    if(D.gone&&D.gone.why==="killed"&&!D.gone.found){D.gone.found=d;D.wrong={day:d,seen:true,dead:true};out.push("dead");}
    else if(D.fresh.length){D.wrong={day:d,seen:!!(D.seen||D.heard),what:D.fresh.slice(),dead:false};D.fresh=[];out.push(D.wrong.seen?"known":"robbed");}
    D.seen=D.heard=false;return out;
  };
  P.shunned=(D,d)=>!!(D.wrong&&D.wrong.seen&&d-D.wrong.day<(D.wrong.dead?30:7));
  P.taken=what=>{if(D.took[what])return;D.took[what]=day();D.fresh.push(what);save();};

  // ---- places in the house, in the world
  let S=null,L=null,at=null,sf=null;
  function build(){
    L=P.life;S=L&&L.S;const lot=S&&S.shells.house,b=lot&&lot.building,h=b&&b._house;if(!h)return;if(!P.base)P.base=JSON.stringify(D);if(F.data){if(F.data.vane)Object.assign(D,F.data.vane);F.data.vane=D;}P.goods();
    lot.took=k=>!!D.took[k];const W=(k,q)=>{const p=h.F.P(q.d,q.t);return{x:b.ox+p.x,y:h.floors[k].y,z:b.oz+p.z};},room=(k,t)=>h.floors[k].rooms.find(r=>r.type===t),dr=room(0,"drawing");
    at={silver:()=>h.silverAt&&W(0,h.silverAt),jewels:()=>h.jewelAt&&W(1,h.jewelAt),portrait:()=>W(0,{d:(dr.d0+dr.d1)/2,t:dr.t1-.5})};L.house={x0:b.ox-b.w/2,x1:b.ox+b.w/2,z0:b.oz-b.d/2,z1:b.oz+b.d/2};
    const s=h.spots.safe;if(C.citySafe&&s){const q=W(0,s);sf=S.safe=C.citySafe({parent:S.A.root,lx:q.x,ly:q.y+.02,lz:q.z,yaw:h.F.yaw(-s.fd,0),gy:0,floorY:q.y,grade:"floor",of:Math.max(1,D.safe),refillDays:1e9,name:"The library safe",id:"vane-safe"});if(sf){sf._bal=D.safe;sf.group.userData.dynamic=true;sf.group.traverse(o=>{o.matrixAutoUpdate=true;});const was=C.onSafeOpened;C.onSafeOpened=(q,how,n)=>{if(was)was(q,how,n);if(q===sf&&n>0){D.safe=0;P.taken("bonds");}};}}
    wire();
  }
  const near=(q,px,pz,y,r)=>q&&Math.abs(q.x-px)<r&&Math.abs(q.z-pz)<r&&Math.abs(q.y-y)<1.7;
  function wire(){
    const I=C.interactions;if(!I||!I.registerFixtures)return;const X=P.x,Z=P.z;
    I.registerFixtures({id:"vane",kind:"vane",prio:9,
      list:(ctx,px,pz)=>{if(!at||Math.abs(px-X)>110||Math.abs(pz-Z)>95)return null;const y=C.player.pos.y||0,o=[],m=L.her,st=L.staff.butler;
        if(m&&!m.dead&&!(m.ko>0)&&Math.hypot(m.pos.x-px,m.pos.z-pz)<3.6&&Math.abs((m.pos.y||0)-y)<1.8&&P.now().she!=="bed")o.push({who:"her",ped:m,x:m.pos.x,y:(m.pos.y||0)+1.2,z:m.pos.z});
        if(st&&!st.dead&&P.now().staff&&D.visit!==day()&&Math.hypot(st.pos.x-px,st.pos.z-pz)<3.6)o.push({who:"butler",ped:st,x:st.pos.x,y:1.3,z:st.pos.z});
        for(const k in at)if(!D.took[k]&&near(at[k](),px,pz,y,k==="portrait"?2.2:1.9)){const q=at[k]();o.push({who:"take",what:k,x:q.x,y:q.y+(k==="portrait"?1.9:1),z:q.z});}
        if(sf&&!sf.open&&D.read&&near(sf,px,pz,y,2.2))o.push({who:"date",x:sf.x,y:sf.y+.5,z:sf.z});const G=P.graves;if(Math.hypot(X+G[0]+2.4-px,Z+G[1]+1-pz)<3.4)o.push({who:"grave",x:X+G[0],y:y+.8,z:Z+G[1]});return o.length?o:null;},
      reach:()=>3.6,dot:()=>-.1,name:r=>({her:"Honora Vane",butler:"Ames",date:"The library safe",grave:"The graves",take:r.what==="silver"?"The table silver":r.what==="jewels"?"Her pearls":"The portrait"})[r.who],
      verbs:[
        {id:"vane-yes",slot:"e",prio:13,label:()=>"It's me. Go back to bed",canShow:r=>r.who==="her"&&asking(),onSelect:r=>P.answer(true)},
        {id:"vane-no",slot:"q",prio:13,label:()=>"I'm not Edmund",canShow:r=>r.who==="her"&&asking(),onSelect:r=>P.answer(false)},
        {id:"vane-greet",slot:"e",prio:11,label:()=>"Good day, Mrs Vane",canShow:r=>r.who==="her"&&!asking()&&!P.now().alone,onSelect:r=>P.greet(r.ped)},
        {id:"vane-visit",slot:"e",prio:12,label:()=>"I've come to see Mrs Vane",canShow:r=>r.who==="butler",onSelect:r=>{D.visit=day();const s=P.now().she;say(r.ped,P.shunned(D,day())?"You have a face like an oak door. Out.":({place:"She is at table. Do go in.",glass:"In the glasshouse, behind the garden wall.",letters:"In the morning room, on the left.",bench:"She is having her tea on the terrace.",chair:"In the morning room, on the left."})[s]||"She is not down yet.");if(P.shunned(D,day()))D.visit=-1;save();}},
        {id:"vane-take",slot:"e",prio:10,bad:true,label:r=>r.what==="silver"?"Take the silver":r.what==="jewels"?"Take her pearls":"Take him off the wall",canShow:r=>r.who==="take",onSelect:r=>{P.taken(r.what);add(GOODS[r.what][0],1);note({silver:"The table silver. V and an anchor on every handle.",jewels:"Pearls, warm from the lamp.",portrait:"It leaves a dark square on the wall."}[r.what],3.4);if(C.cityCrime){try{C.cityCrime(140,{x:C.player.pos.x,z:C.player.pos.z,type:"burglary"});}catch(e){}}redraw(r.what);}},
        {id:"vane-date",slot:"e",prio:11,bad:true,label:()=>"Try the date on the stone",canShow:r=>r.who==="date",onSelect:()=>{if(C.citySafeOpen)C.citySafeOpen(sf,"key");note("9, 11, and the year. It opens.",3);}},
        {id:"vane-read",slot:"e",prio:9,label:()=>"Read the stones",canShow:r=>r.who==="grave",onSelect:()=>{D.read=true;save();note(D.gone&&D.gone.why==="died"?"EDMUND VANE. TAKEN BY THE SEA. And beside him, new: HONORA. SHE SAW IT BURN.":"EDMUND VANE. TAKEN BY THE SEA ON THE NINTH OF NOVEMBER. The earth before the stone has never been opened.",6);}},
      ]});
  }
  // what is gone is gone from the room as well
  function redraw(what){const lot=S&&S.shells.house;if(!lot||!C.fitoutRebuild)return;const k=what==="jewels"?1:0;setTimeoutSafe(()=>{try{C.fitoutRebuild(lot.building,k);}catch(e){}});}
  const later=[];function setTimeoutSafe(f){later.push({t:.1,f});}

  // ---- three in the night
  const asking=()=>!!(L&&L.ask&&L.ask.t<40&&!L.ask.done);
  P.answer=yes=>{
    const m=L.her,a=L.ask;if(!a||a.done)return;a.done=true;D.night=day();
    if(yes){D.kind+=1;say(m,["You're late. The lamp is out again, Edmund.","Your supper is in the oven. Mind the stairs.","Did you see the light? No. No, of course not."][D.kind%3],4.5);}
    else{D.heard=true;say(m,"No. ... No, of course you're not. Forgive me.",4.5);}
    a.leave=5;save();
  };
  P.greet=m=>{
    const d=day();if(P.shunned(D,d)){say(m,"I know who you are now. Please go.");return;}if(D.nice!==d){D.nice=d;D.kind+=.5;}D.visit=d;save();
    if(P.topic){const t=P.topic(D,d);if(t){say(m,t,6);return;}}
    say(m,["You must be from the harbour office. No? Sit down anyway.","Tam will give you a geranium. Everybody goes home with a geranium.","At my age one is glad of any face that is not Ames."][d%3],4.5);
  };
  P.watch=(l,d,t)=>{
    if(!at){build();if(!at)return;}for(let i=later.length-1;i>=0;i--)if((later[i].t-=t)<=0){const f=later[i].f;later.splice(i,1);f();}
    const p=C.player,a=C.city&&C.city.playerActor,m=L.her,H=L.house;if(!a||p.dead)return;
    if(m&&m.dead&&!D.gone){D.gone={why:m._pHitT!=null?"killed":"died",day:day()};L.ask=null;save();if(P.lost)P.lost(D.gone);}
    const inside=p.pos.x>H.x0&&p.pos.x<H.x1&&p.pos.z>H.z0&&p.pos.z<H.z1,gun=!!(C.cityHasGun&&C.cityHasGun()),dist=m&&!m.dead?Math.hypot(m.pos.x-p.pos.x,m.pos.z-p.pos.z):99,level=m&&Math.abs((m.pos.y||0)-(p.pos.y||0))<1.8;
    // by day somebody of the house sees a man who has asked nobody, with her things in his hands
    if(d.staff&&inside&&D.fresh.length&&!D.seen)for(const k in L.staff){const s=L.staff[k];if(s&&!s.dead&&Math.hypot(s.pos.x-p.pos.x,s.pos.z-p.pos.z)<9){D.seen=true;say(s,"What have you got there? Madam! MADAM!");if(C.cityRaiseStars)try{C.cityRaiseStars(2,"burglary");}catch(e){}break;}}
    if(!m||m.dead||!level||!inside||dist>(d.walk?7.5:6)||m._gone){if(L.ask&&L.ask.done)done(t);else if(L.ask&&dist>14)L.ask=null,free(m);return;}
    if(d.she==="bed")return;
    if(gun&&dist<5&&!L.old){L.old=1;say(m,"Put that away, boy. I am eighty-one.");}
    if(d.walk&&!L.ask&&D.night!==day()){L.ask={t:0,done:false};if(L.walk)L.walk.held=true;say(m,"Edmund? ... Edmund, is that you?",5);}
    if(L.ask){L.ask.t+=t;if(m.group&&!L.ask.done)m.group.rotation.y=Math.atan2(p.pos.x-m.pos.x,p.pos.z-m.pos.z);if(L.ask.done)done(t);else if(L.ask.t>40){D.heard=true;L.ask.done=true;L.ask.leave=1;say(m,"You are not he. ... Take what you came for. Leave me the picture.",5);save();}return;}
    // the evening, alone: she hears somebody in the house
    if(d.alone&&!d.walk&&L.heardOn!==day()&&D.visit!==day()){L.heardOn=day();D.heard=true;say(m,"Ames? ... Who is there? There is money in the hall drawer, if that is what it is.",5);save();}
  };
  function free(m){if(L.walk)L.walk.held=false;void m;}
  // answered: she goes up, and stays there till morning
  function done(t){const a=L.ask;if((a.leave-=t)>0)return;const h=S.shells.house.building,p=h._house,m=L.her;if(m&&!m.dead&&m._post&&!a.up){a.up=true;const q=p.F.P(p.g.dS+.2,(p.g.lane[0]+p.g.lane[1])/2-1.4);m._post.x=h.ox+q.x;m._post.z=h.oz+q.z;L.walk=null;return;}if(a.up&&(a.out=(a.out||0)+t)>14){L.ask=null;L.abed=day();}}
  const plain=P.now;P.now=()=>{const d=plain();if(L&&L.abed===day()&&d.she==="walk"){d.she="bed";d.walk=d.up=false;}return d;};

  // ---- half past six: they come over the causeway and find it
  function morning(ev){
    const where=C.player.pos,west=WEST.some(i=>{const q=F.places[i];return Math.abs(where.x-q[1])<500&&Math.abs(where.z-q[2])<500;});
    if(ev==="dead")note("Westhaven has its flags at half-mast. Honora Vane was found this morning.",6);
    else if(ev==="known")note("Somebody robbed Honora Vane in the night, and the west has his description.",5.5);
    else note("Honora Vane's house has been robbed. In Westhaven they talk of nothing else.",5);
    if(west&&ev!=="robbed"&&C.cityRaiseStars)try{C.cityRaiseStars(ev==="dead"?3:2,"robbery");}catch(e){}save();
  }
  // ---- the west: no service, and a sheriff who knows the face
  let wrapped=false,look=0,told=-1;
  const west=v=>{const l=v&&v.vendor;if(!l)return false;for(const i of WEST){const T=F.towns&&F.towns[i];if(T&&T.shops&&T.shops.includes(l))return true;}return false;};
  P.refuses=v=>{if(!P.shunned(D,day())||!west(v))return false;const n=(C.now||0);if(!v._vaneSaid||n-v._vaneSaid>6000){v._vaneSaid=n||1;say(v,D.wrong.dead?"She paid for my mother's burial. Get out of my shop.":"Not to you. Not after the Vane house.");}return true;};
  if(C.onUpdate)C.onUpdate(41.871,dt=>{
    if(!wrapped&&typeof C.cityVendorRefuses==="function"){wrapped=true;const was=C.cityVendorRefuses,f=v=>was(v)||P.refuses(v);for(const k in was)f[k]=was[k];C.cityVendorRefuses=f;}
    if((look-=dt||0)>0)return;look=2;if(!at&&P.life)build();if(!L||!at)return;const p=C.player&&C.player.pos,d=day(),h=C.cityHour?C.cityHour():12;if(!p)return;
    // (they find it whether you are still about or a hundred kilometres off)
    if(h>=6.5&&h<18&&(!g.mode||g.mode==="city")){const ev=F.vaneMorning(D,d);if(ev.length)morning(ev[0]);}
    if(g.mode&&g.mode!=="city"||!P.shunned(D,d)||(g.wanted|0)>0||g.cityMasked)return;
    if(!WEST.some(i=>{const q=F.places[i];return Math.abs(p.x-q[1])<300&&Math.abs(p.z-q[2])<300;}))return;
    // a deputy who has him in sight does not wait for a second look
    const see=C.brain&&C.brain.perception&&C.brain.perception.sees,a=C.city&&C.city.playerActor;if(!see||!a)return;for(const c of C.cityCops||[])if(!c.dead&&Math.abs(c.pos.x-p.x)<45&&Math.abs(c.pos.z-p.z)<45&&see(c,a,{range:32,fovHalf:1.3})){if(told!==d){told=d;say(c,D.wrong.dead?"That's him. That's the one who killed the old lady!":"You. The Vane house. Don't you move!");}if(C.cityRaiseStars)try{C.cityRaiseStars(D.wrong.dead?3:2,"robbery");}catch(e){}break;}
  });
})(window.CBZ);

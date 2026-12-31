/* A house without a lock, and what it does to whoever robs it. (Vane Rock)

   WHAT THERE IS: the table silver, her pearls, a painting, and money in the library safe. She opens it for a gun.
   By day somebody of the house sees a stranger and sends him out, and rings the police if he stays. In the evening
   and at three in the night she is alone, and she hears him.

   THE WEST. They have eaten her bread there for sixty years. If anybody saw you, the shops of Westhaven and Orchard
   Row do not serve you for a week and their sheriffs do not wait for a second look. If she is dead by your hand, it
   is a month, and nobody asks who saw.

     F.vaneMorning(D, day)  what the staff find at half past six: a pure step over what is kept
     P.D                    { took, fresh, wrong, heard, seen, gone, safe, job, paid, told, mine }                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,g=C.game||{},WEST=[3,13],D=P.D={took:{},fresh:[],wrong:null,heard:false,seen:false,dawn:null,gone:null,safe:9000};
  const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||3.6);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3.6);},save=()=>{try{F.save&&F.save();}catch(e){}},add=(n,k)=>{const E=C.cityEcon;if(E&&E.add)E.add(n,k||1);if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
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
    const s=h.spots.safe;if(C.citySafe&&s){const q=W(0,s);sf=S.safe=C.citySafe({parent:S.A.root,lx:q.x,ly:q.y+.02,lz:q.z,yaw:h.F.yaw(-s.fd,0),gy:0,floorY:q.y,grade:"floor",of:Math.max(1,D.safe),refillDays:1e9,name:"The library safe",id:"vane-safe"});if(sf){sf._bal=D.safe;sf.group.userData.dynamic=true;sf.group.traverse(o=>{o.matrixAutoUpdate=true;});const was=C.onSafeOpened;C.onSafeOpened=(q,how,n)=>{if(was)was(q,how,n);if(q===sf&&n>0){D.safe=Math.max(0,D.safe-n);P.taken("bonds");save();}};}}
    wire();
  }
  const near=(q,px,pz,y,r)=>q&&Math.abs(q.x-px)<r&&Math.abs(q.z-pz)<r&&Math.abs(q.y-y)<1.7;
  function wire(){
    const I=C.interactions;if(!I||!I.registerFixtures)return;const X=P.x,Z=P.z;
    F.fixtures({id:"vane",kind:"vane",prio:9,
      list:(ctx,px,pz)=>{if(!at||Math.abs(px-X)>110||Math.abs(pz-Z)>95)return null;const y=C.player.pos.y||0,o=[],m=L.her;
        if(m&&!m.dead&&!(m.ko>0)&&Math.hypot(m.pos.x-px,m.pos.z-pz)<3.6&&Math.abs((m.pos.y||0)-y)<1.8&&P.now().she!=="bed")o.push({who:"her",ped:m,x:m.pos.x,y:(m.pos.y||0)+1.2,z:m.pos.z});
        for(const k in at)if(!D.took[k]&&near(at[k](),px,pz,y,k==="portrait"?2.2:1.9)){const q=at[k]();o.push({who:"take",what:k,x:q.x,y:q.y+(k==="portrait"?1.9:1),z:q.z});}
        return o.length?o:null;},
      reach:()=>3.6,dot:()=>-.1,name:r=>r.who==="her"?"Honora Vane":"",
      verbs:[
        {id:"vane-safe",slot:"q",prio:12,bad:true,label:()=>"Demand money",canShow:r=>r.who==="her"&&!!sf&&!sf.open&&!sf.told&&D.safe>0,onSelect:r=>{D.heard=true;save();if(!(C.cityHasGun&&C.cityHasGun())){say(r.ped,"I don't take threats from you. Get out of my house.",3);return;}say(r.ped,"It's in the library. Take it and go.",3.6);sf.told=true;}},
        {id:"vane-take",slot:"e",prio:10,bad:true,label:r=>r.what==="silver"?"Take silver":r.what==="jewels"?"Take pearls":"Take painting",canShow:r=>r.who==="take",onSelect:r=>{P.taken(r.what);add(GOODS[r.what][0],1);if(C.cityCrime){try{C.cityCrime(140,{x:C.player.pos.x,z:C.player.pos.z,type:"burglary"});}catch(e){}}redraw(r.what);}},
      ]});
  }
  // what is gone is gone from the room as well
  function redraw(what){const lot=S&&S.shells.house;if(!lot||!C.fitoutRebuild)return;const k=what==="jewels"?1:0;setTimeoutSafe(()=>{try{C.fitoutRebuild(lot.building,k);}catch(e){}});}
  const later=[];function setTimeoutSafe(f){later.push({t:.1,f});}

  // ---- a stranger in the house
  let out=0;
  P.watch=(l,d,t)=>{
    if(!at){build();if(!at)return;}for(let i=later.length-1;i>=0;i--)if((later[i].t-=t)<=0){const f=later[i].f;later.splice(i,1);f();}
    const p=C.player,a=C.city&&C.city.playerActor,m=L.her,H=L.house;if(!a||p.dead)return;
    if(m&&m.dead&&!D.gone){D.gone={why:m._pHitT!=null?"killed":"died",day:day()};save();if(P.lost)P.lost(D.gone);}
    const inside=p.pos.x>H.x0&&p.pos.x<H.x1&&p.pos.z>H.z0&&p.pos.z<H.z1,gun=!!(C.cityHasGun&&C.cityHasGun()),dist=m&&!m.dead?Math.hypot(m.pos.x-p.pos.x,m.pos.z-p.pos.z):99,level=m&&Math.abs((m.pos.y||0)-(p.pos.y||0))<1.8;
    // by day somebody of the house sees a man who has asked nobody, with her things in his hands
    if(d.staff&&inside&&D.fresh.length&&!D.seen)for(const k in L.staff){const s=L.staff[k];if(s&&!s.dead&&Math.hypot(s.pos.x-p.pos.x,s.pos.z-p.pos.z)<9){D.seen=true;say(s,"What are you doing with that? Mrs. Vane! MRS. VANE!");if(C.cityRaiseStars)try{C.cityRaiseStars(2,"burglary");}catch(e){}break;}}
    // (nobody has asked him in: a word, and after half a minute the police)
    if(!d.staff||!inside)out=0;else{let s=null;for(const k in L.staff){const q=L.staff[k];if(q&&!q.dead&&!q.rage&&Math.hypot(q.pos.x-p.pos.x,q.pos.z-p.pos.z)<9)s=q;}
      if(s||out>0){if(!out&&s)say(s,"This is a private home. You need to leave.",3);out+=t;if(out>30&&out<1e6){out=1e6;D.seen=true;if(s)say(s,"I've called the police. They're on their way.",3);if(C.cityCrime){try{C.cityCrime(40,{x:p.pos.x,z:p.pos.z,type:"trespass",instant:true});}catch(e){}}}}}
    if(!m||m.dead||m._gone||!level||!inside||d.she==="bed"||dist>(d.walk?7.5:6))return;
    if(gun&&dist<5&&!L.old){L.old=1;say(m,"Put that gun away. I'm eighty-one years old.");}
    // she is alone, and there is somebody in the house
    if(d.alone&&L.heardOn!==day()){L.heardOn=day();D.heard=true;say(m,"Who's there? Take what you want and go.",4);save();}
  };

  // ---- half past six: they come over the causeway and find it
  function morning(ev){
    const where=C.player.pos,west=WEST.some(i=>{const q=F.places[i];return Math.abs(where.x-q[1])<500&&Math.abs(where.z-q[2])<500;});
    if(ev==="dead")note("Honora Vane, 81, was found dead in her Westhaven home this morning. Police say she was murdered.",6);
    else if(ev==="known")note("Honora Vane was robbed in her home last night. Police have released a description of the suspect.",5.5);
    else note("Honora Vane's house in Westhaven was robbed last night. Police have no suspects.",5);
    if(west&&ev!=="robbed"&&C.cityRaiseStars)try{C.cityRaiseStars(ev==="dead"?3:2,"robbery");}catch(e){}save();
  }
  // ---- the west: no service, and a sheriff who knows the face
  let wrapped=false,look=0,told=-1;
  const west=v=>{const l=v&&v.vendor;if(!l)return false;for(const i of WEST){const T=F.towns&&F.towns[i];if(T&&T.shops&&T.shops.includes(l))return true;}return false;};
  P.refuses=v=>{if(!P.shunned(D,day())||!west(v))return false;const n=(C.now||0);if(!v._vaneSaid||n-v._vaneSaid>6000){v._vaneSaid=n||1;say(v,D.wrong.dead?"She paid for my mother's funeral, you son of a bitch. Get out of my store.":"I heard what you did at the Vane house. I'm not selling you anything.");}return true;};
  if(C.onUpdate)C.onUpdate(41.871,dt=>{
    if(!wrapped&&typeof C.cityVendorRefuses==="function"){wrapped=true;const was=C.cityVendorRefuses,f=v=>was(v)||P.refuses(v);for(const k in was)f[k]=was[k];C.cityVendorRefuses=f;}
    if((look-=dt||0)>0)return;look=2;if(!at&&P.life)build();if(!L||!at)return;const p=C.player&&C.player.pos,d=day(),h=C.cityHour?C.cityHour():12;if(!p)return;
    // (they find it whether you are still about or a hundred kilometres off)
    if(h>=6.5&&h<18&&(!g.mode||g.mode==="city")){const ev=F.vaneMorning(D,d);if(ev.length)morning(ev[0]);}
    if(g.mode&&g.mode!=="city"||!P.shunned(D,d)||(g.wanted|0)>0||g.cityMasked)return;
    if(!WEST.some(i=>{const q=F.places[i];return Math.abs(p.x-q[1])<300&&Math.abs(p.z-q[2])<300;}))return;
    // a deputy who has him in sight does not wait for a second look
    const see=C.brain&&C.brain.perception&&C.brain.perception.sees,a=C.city&&C.city.playerActor;if(!see||!a)return;for(const c of C.cityCops||[])if(!c.dead&&Math.abs(c.pos.x-p.x)<45&&Math.abs(c.pos.z-p.z)<45&&see(c,a,{range:32,fovHalf:1.3})){if(told!==d){told=d;say(c,D.wrong.dead?"That's him. That's the one who killed the old lady!":"Hey! You're wanted for the Vane murder! Don't move!");}if(C.cityRaiseStars)try{C.cityRaiseStars(D.wrong.dead?3:2,"robbery");}catch(e){}break;}
  });
})(window.CBZ);

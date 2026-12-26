/* THE CHAIR. From somebody who came on a coach to the one in the White House.

   Every town has a mayor, and he stands in his town. One asks him for his chair, the way one asks for anything.

     HE LAUGHS, or he is afraid: it is what the town thinks of you (F.regard), and he knows it before you do.
     THE COUNT    at noon the next day, before him, on the street. Whoever is about comes, and they put up a hand. What
                  you did is why: the truck you got through, the shop you robbed. Somebody says it out loud.
                  Who does not come has lost
     A MAYOR      the shops send him their share every morning, light or heavy; the sheriff loses a paper for him once a
                  day; the town is called what he says. And when it has had enough of him it wants its count: noon
                  tomorrow, he stands where the other one stood
     THREE TOWNS  the governor of the state can count, and clears his desk
     EIGHT        the Senate sits till four. The White House, at noon; the door is open (city/presidency.js, all of it)

   F.regard(i) is somebody else's (locals.js and what one did); until it is there the numbers below stand in for it.

     F.count(i, r)     { pct, sure } the count as a value; r: what the town thinks, -100..100
     F.yours()         [i] the towns whose chair is his
     F.favor(i, n, line, key)  he did something for somebody there: n points at the count, and who says it says `line`
     F.keeps(id)       no other vote is held over this office (city/elections.js)
     F.chair           { state(), ask(i), call(i, day), win(i), lose(i, why) }
   Kept with the life: cityWorld.chair { t: { i: { s, day, mood, tax } }, paid, gov, oath }                              */
(function(C){
  "use strict";
  const F=C&&C.frontier,K=C&&C.cityFirstKit;if(!F||!K||!F.places||!C.onUpdate)return;
  const g=C.game||{},CFG=C.CONFIG=C.CONFIG||{};if(CFG.FRONTIER_CHAIR==null)CFG.FRONTIER_CHAIR=true;
  const {abs,max,min,round,floor,hypot}=Math,E=()=>C.cityErrand,P=()=>C.player,day=K.day,hour=K.hour,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  const TOWNS=3,EIGHT=8,SHARE=22,NOON=12,LATE=13.6,WAIT=3;                      // towns to a governor, to a President; $ a shop a day; the hours of a count; days before he is heard again
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1),he=()=>P()&&P().gender==="f"?"her":"him",name=i=>F.name(i),seat=i=>C.polity&&C.polity.get(F.townId(i)),SID="player";
  const life=()=>{const w=K.ledger();return CFG.FRONTIER_CHAIR!==false&&w&&w.originPlayed?w:null;};
  const book=()=>{const w=life();return w?w.chair||(w.chair={t:{}}):null;},T=i=>{const B=book();return B&&(B.t[i]||(B.t[i]={}));};
  const holds=r=>!!(r&&r.office&&r.office.holder===SID),rules=()=>holds(C.polity&&C.polity.get("republic"));
  F.yours=()=>F.places.map((p,i)=>i).filter(i=>holds(seat(i)));
  F.keeps=id=>{const r=C.polity&&C.polity.get(id);return holds(r)&&(r.kind==="city"||r.kind==="state");};
  const post=(from,text)=>{if(C.phoneNotify)K.safe(()=>C.phoneNotify({app:"messages",from,text,priority:2}),0);};
  const pin=(x,z,l)=>{const M=C.fullMap;if(M&&M.setWaypoint)K.safe(()=>M.setWaypoint(x,z,l),0);};
  const mayor=i=>{const t=F.towns&&F.towns[i],p=t&&t.mayor;return p&&!p.dead&&p.pos&&!K.gone(p)?p:null;},spot=i=>{const q=F.seatFront&&F.seatFront(i);if(q)return q;const t=F.towns[i],at=t.layout&&t.layout.def.mayor;return{x:t.x+(at?at.x:t.id?8.2:12.5),z:t.z+(at?at.z:t.id?-13:-18)};};
  const shops=i=>((F.towns[i]||{}).shops||[]).filter(l=>l&&l.building&&l.building.vendorSpot&&!l.demolished).length;

  // ---------------------------------------------------------------- what a town thinks of him: [points, said for or against]
  const DEEDS=[
    [15,()=>F.first&&F.first.north&&F.first.north.s==="home"?35:0,"Caleb Reeve is home. That was him."],
    [7,()=>F.first&&F.first.desert&&F.first.desert.s==="home"?35:0,"He got Nora's brother out of a cage."],
    [14,()=>F.first&&F.first.load==="done"?22:0,"He got that truck through. Two men were behind it."],[14,()=>F.first&&/robbed|dead|wreck/.test(F.first.load||"")?-45:0,"That was Dana Marsh's truck."]];
  function own(i){
    const L=[],M=F.data&&F.data.locals||{};let faces=0;for(const k in M){const r=M[k];if(r&&!r.dead&&(r.n||0)>=3&&(k.indexOf("keeper:"+i+":")===0||r.town===i))faces++;}
    if(faces)L.push([min(28,faces*4),"I know him. He is about here a good deal."]);const bad=F.badName&&F.badName(i);if(bad)L.push([-40,"And who robbed "+bad+"?"]);
    for(const [t,f,s] of DEEDS)if(t===i){const n=K.safe(f,0);if(n)L.push([n,s]);}
    const deed=(F.plots||[]).some((p,k)=>F.data&&Number.isInteger(F.data.deeds[k])&&hypot(p.x-F.places[i][1],p.z-F.places[i][2])<420);if(deed)L.push([14,"He built here. He could have built anywhere."]);return L;
  }
  const reasons=i=>{const R=F.regard&&F.regard!==regard?K.safe(()=>F.regard(i),null):null,L=R&&Array.isArray(R.why)?R.why.slice():own(i),t=T(i)||{},m=t.mood||0;for(const k in t.good||{})L.push(t.good[k]);if(R!=null&&typeof R==="number")L.push([R,""]);if(m)L.push([m,m>0?"It is going well enough as it is.":"He takes, and we pay."]);return L;};
  function regard(i){return max(-100,min(100,reasons(i).reduce((a,q)=>a+q[0],0)));}
  // what he did for somebody there, once a thing: [points, what is said of it]
  F.favor=(i,n,s,k)=>{const t=T(i);if(!t)return;(t.good||(t.good={}))[k||s]=[n,s];K.save();};
  const best=(i,s)=>reasons(i).filter(q=>q[0]*s>0&&q[1]).sort((a,b)=>(b[0]-a[0])*s)[0];
  /* THE COUNT. A mayor is liked for himself (from -6 to 26, always the same man), and half the street does not care:
     nobody has a hundred. Whoever governs the state has it easier there. */
  F.count=(i,r,o)=>{o=o||{};const his=o.mine?0:round(-6+32*H(i,3,0xc41)),pct=max(6,min(94,50+(r-his+(o.gov?15:0)+(o.mine?6:0))*.62));return{pct:round(pct),sure:pct>62?1:pct<38?-1:0};};
  const count=i=>{const s=C.polity.stateOf(F.townId(i));return F.count(i,regard(i)-(reasons(i).some(q=>q[0]>0)?0:22),{mine:holds(seat(i)),gov:holds(s)});};      // (whom nobody knows nobody wants)

  // ---------------------------------------------------------------- he asks
  const who=()=>{const p=P()&&P().pos;if(!p||!life()||rules()||!K.free())return-1;let b=-1,bd=4.4;for(const t of F.towns||[]){const m=mayor(t.id);if(!m||booked(m)||K.upset(m)||!K.level(m))continue;const d=hypot(m.pos.x-p.x,m.pos.z-p.z);if(d<bd){bd=d;b=t.id;}}return b;};
  const said=(i,l,s)=>{const m=mayor(i);if(m&&l){m._faceT=2;K.say(m,l,s||max(2.6,1.3+l.length*.05));}};
  const HAVE=n=>"$"+round(n).toLocaleString("en-US");
  function rowsFor(i){
    const t=T(i),m=mayor(i);if(!t||!m||S||booked(m))return[];const d=day();
    // (somebody else's soldiers are in the town: it is not his to give: realm.js)
    {const o=F.realm&&F.realm.of(i).over;if(o!=null&&!holds(seat(i)))return[{id:"chair-over",label:"Ask who rules",fn(){said(i,F.realm.short(o)+". I only sign what comes from there.");}}];}
    const after=(...L)=>F.then(m,L,{name:K.first(m.name),secs:25}),rename={id:"chair-name",label:"Rename town",fn(){if(F.renameVerb)F.renameVerb.onSelect(m);}};
    if(holds(seat(i))){
      // what comes in, and then what he wants to do about it; how they feel
      const tax=(id,label,n,l)=>({id,label,fn(){t.tax=n;said(i,l);K.save();}}),income=()=>{
        said(i,t.tax===0?"Nothing, since you let them off.":cap(K.num(min(99,max(1,shops(i)))))+" shops, "+HAVE(due(i))+" a day. It is in your account by nine.");
        const up=tax("chair-more","Double tax",2,"They'll pay. They won't forget it, though."),none=tax("chair-none","Drop tax",0,"All of it? ... I'll tell them who said so.");
        after(...(t.tax===2?[tax("chair-take","Lower tax",1,"Good. I was tired of the looks."),none]:t.tax===0?[tax("chair-take","Tax shops",1,"They expected it. I'll go round.")]:[up,none]));},
        mood=()=>{const c=count(i),w=best(i,c.pct<50?-1:1);said(i,w?w[1]+(c.pct<50?" I hear that every day.":" I hear that a lot."):c.pct<50?"Quiet. I don't like it quiet.":"Nobody complains. That's a good day.");};
      return[{id:"chair-ask-him",label:"Ask",fn(){after({id:"chair-in",label:"Income",fn:income},{id:"chair-how",label:"Mood",fn:mood});}},rename];
    }
    if(t.s==="called"||t.s==="recall"){const l=t.day>d?"Tomorrow at noon.":hour()<NOON?"At noon.":"Now?";return[{id:"chair-when",label:"Ask when",fn(){said(i,l+" Here, where you're standing.");}},rename];}
    if(t.day!=null&&t.s==="lost"&&d-t.day<WAIT)return[{id:"chair-lost",label:"Ask why",fn(){const w=best(i,-1);said(i,w?w[1]+" Mend that, and come back.":"They've said it. Give them a few days and a reason.");}},rename];
    return[{id:"chair-ask",label:"Run for mayor",fn(){const c=count(i),w=best(i,c.sure<0?-1:1);
      said(i,c.sure>0?"I know. They told me before you did. ... What do I do with myself then?":c.sure<0?"My chair! "+(w?w[1]+" ":"Nobody here knows your name. ")+"Go on, though. Ask them.":"Do you. It squeaks. You'd have to ask them, not me.");
      after({id:"chair-vote",label:"Call vote",fn(){call(i,d+1);said(i,"Tomorrow at noon, then. Here. Whoever wants to come, comes.");}});}},
      {id:"chair-talk",label:"Ask odds",fn(){const c=count(i),w=best(i,c.pct<50?-1:1);said(i,w?w[1]:"Nothing. You could be anybody.");}},rename];
  }
  K.TALKS.push({low:()=>true,who:()=>{const i=who(),m=i>=0?mayor(i):null;if(!m)return null;K.keys(m);return rowsFor(i).length?m:null;},name:()=>{const i=who();return i>=0?K.first(mayor(i).name):"";},set:()=>{const i=who();return i<0?[]:rowsFor(i);}});
  // is he offering that himself just now (life.js hangs "Rename" on him for everybody who has no other business with him)
  F.chairTalks=p=>{if(booked(p))return true;const i=who();return i>=0&&mayor(i)===p&&rowsFor(i).some(r=>r.id==="chair-name");};
  // (one is chosen in one's own time, the town comes at noon)
  function call(i,d,s){const t=T(i);t.s=s||"called";t.day=d;t.told=null;K.save();const q=spot(i);pin(q.x,q.z,name(i)+", at noon");}

  /* HE IS THERE TO BE SPOKEN TO. A mayor strolled about his town like everybody else, at a stroller's pace: whoever came up to
     him had two seconds of him, and no word stood on the glass by then (the page, r85). By day he is before his own door, and
     when somebody comes up to him he stops, and looks at him, until that one goes. */
  // his door is in view, and he is somewhere else: then he was in the house, and comes out of it
  function comesOut(t,q){
    const m=t.mayor,s=F.seats&&F.seats[t.id],w=s&&s.lot&&s.built&&K.doorway(s.lot);if(!w||!m||m.dead||m._via||m._part||!m._dormant&&hypot(m.pos.x-q.x,m.pos.z-q.z)<45)return;
    if(F.rulerHome(t.id,{x:w.inside.x,z:w.inside.z,y:K.floor(w.inside.x,w.inside.z)},45))m._via={x:w.out.x,z:w.out.z,t:0};
  }
  // The visitor and the man outside the hall are the same person. The chair must
  // neither call him home mid-drive nor lend him to a vote while he is away.
  let visit=null;
  const booked=m=>!!visit&&visit.ped===m&&visit.world===g.cityWorld;
  function reserve(i,travel){
    const t=F.towns&&F.towns[i],m=t&&t.mayor,q=F.seatFront&&F.seatFront(i);
    if(!m||!q||!m.pos||!E()||m.dead||m._stale||m._part||m._via||m.inCar||m._npcAttached||m._custody||C.custody?.holds?.(m)||K.upset(m)||
       visit&&visit.world===g.cityWorld||S&&S.i===i||F.taken&&F.taken.now&&F.taken.now.i===i||
       F.under&&F.under.sheltered(i)||F.realm&&F.realm.head(i)!==i)return null;
    if(travel){
      if(!K.offstage(m.pos))return null;
      if(m._dormant&&C.cityPersonWake)C.cityPersonWake(m);
    }else if(hypot(m.pos.x-q.x,m.pos.z-q.z)>5||!K.level(m)||m.group&&m.group.visible===false)return null;
    if(m._dormant||K.gone(m))return null;
    const saved={_recKeep:m._recKeep,_presGuest:m._presGuest,_headOf:m._headOf,_iOnly:m._iOnly,_in9:m._in9,_off9:m._off9};
    const ticket=visit={ped:m,world:g.cityWorld,release(){
      if(visit!==ticket)return;
      visit=null;
      if(ticket.world!==g.cityWorld)return;
      const car=m._mcCar,k=C.motorcade&&C.motorcade.kit;
      if(travel)C.presidentOffice?.walkCancel?.(m);
      if(travel&&car&&k&&k.unseat)k.unseat(m,car.pos.x,car.pos.z);
      Object.assign(m,saved);
      if(m.group&&!m._dormant&&!m.collected)m.group.visible=true;
      if(m.dead||m._custody||m.inCar||K.gone(m)||K.upset(m)||C.custody?.holds?.(m))return;
      if(travel&&t.mayor===m&&F.rulerHome){
        q.y=K.floor(q.x,q.z);
        F.rulerHome(i,q,2);
        m._recKeep=saved._recKeep;
      }
      E().free(m);
    }};
    m._chair=0;m._recKeep=true;
    K.stand(m,travel?null:P().pos);
    if(travel){m._headOf=F.realm.id(i);m._iOnly=true;if(m.group)m.group.visible=true;}
    return ticket;
  }
  F.meetingHost=i=>reserve(i,false);
  F.visitGuest=cid=>{const i=F.realm?F.realm.index(cid):-1;return i>0?reserve(i,true):{};};
  function attend(d){
    const p=P().pos,h=hour();for(const t of F.towns){
      if(booked(t.mayor))continue;
      // he comes to the house: its ruler is at it by day, awake, and the only one of him (taken.js rulerHome)
      if(F.rulerHome&&F.seatFront&&!(F.taken&&F.taken.now&&F.taken.now.i===t.id)){const q=F.seatFront(t.id),dq=q?hypot(p.x-q.x,p.z-q.z):1e9;if(dq<190&&h>=7.5&&h<20.5){if((t._home=(t._home||0)-d)<=0){t._home=1.5;if(!F.rulerHome(t.id,q,45))comesOut(t,q);}}else if(dq>260&&t._home!=null){t._home=null;F.rulerRest(t.id);}}
      const m=mayor(t.id);if(!m||m._part||F.taken&&F.taken.now&&F.taken.now.i===t.id)continue;         // (he is on his way to somebody with something to say: city/wants.js)
      if(m._via&&!K.upset(m)){K.going(m,spot(t.id),d);continue;}const D=hypot(m.pos.x-p.x,m.pos.z-p.z);if(D>140||K.upset(m)||m.ko>0){if(m._chair){m._chair=0;if(!K.upset(m))E().free(m);}continue;}
      if(D<(m._chair===2?9:6.5)&&K.level(m)&&!P().driving&&!P().dead){m._chair=2;K.stand(m,p);continue;}
      if(h<7.5||h>=20.5){if(m._chair){m._chair=0;E().free(m);}continue;}
      const q=spot(t.id),far=hypot(m.pos.x-q.x,m.pos.z-q.z);if(far<(m._chair===1?1.6:1.1)){if(m._chair!==3){m._chair=3;K.stand(m,null);}}else if(m._chair!==3||far>3){m._chair=1;if((m._chairT=(m._chairT||0)-d)<=0){m._chairT=1.5;E().go(m,q.x,q.z);}}
    }
  }

  // ---------------------------------------------------------------- noon
  let S=null;                                                              // { i, t, ph, L: [{ p, x, z, yes, up }], n, k, me: he is the one they judge }
  const near=(q,r)=>{const p=P().pos;return hypot(p.x-q.x,p.z-q.z)<r;};
  function gather(i){
    const q=spot(i),m=mayor(i);if(!m||booked(m))return false;const f=m.group?m.group.rotation.y:0,c=count(i),phone=!!C.isMobileDevice,most=phone?9:13;
    const near=(C.cityPeds||[]).filter(p=>p!==m&&!booked(p)&&E().fit(p)&&hypot(p.pos.x-q.x,p.pos.z-q.z)<75&&abs((p.pos.y||0)-(m.pos.y||0))<2.5).sort((a,b)=>hypot(a.pos.x-q.x,a.pos.z-q.z)-hypot(b.pos.x-q.x,b.pos.z-q.z)).slice(0,most);
    // too few in the street: they come round the corner, or out of nowhere one looks at
    for(let k=near.length;k<5;k++){const s=K.spot({x:q.x,y:m.pos.y||0,z:q.z},16,44,k*1.3+i*.7),p=s&&K.person(s,{k:"voter",seed:"voter:"+i+":"+k,gender:H(i,k,0xc42)<.5?"f":"m",outfit:"denim_jacket",aggr:.2});if(p)near.push(p);}
    if(!(near.length%2))near.pop();if(near.length<3)return false;const n=near.length,yes=max(c.pct>50?floor(n/2)+1:0,min(c.pct>50?n-1:floor(n/2),round(n*c.pct/100)));
    const L=near.map((p,k)=>{const a=f+(k-(n-1)/2)*(2.5/max(1,n-1)),r=4.6+(k%2)*1.7;return{p,x:q.x+Math.sin(a)*r,z:q.z+Math.cos(a)*r,yes:false,up:0};});
    L.map((v,k)=>({v,h:H(k,i*7+day(),0xc43)})).sort((a,b)=>a.h-b.h).forEach((e,k)=>{e.v.yes=k<yes;});
    S={i,t:0,ph:"come",L,n,k:0,yes,pct:c.pct,mine:holds(seat(i)),q};for(const v of L){E().hold(v.p);E().go(v.p,v.x,v.z);}E().hold(m);E().go(m,q.x,q.z);return true;
  }
  function over(){if(!S)return;const L=S;S=null;for(const v of L.L)if(!K.gone(v.p)&&!K.upset(v.p)){if(v.p._first)K.off(v.p);else E().free(v.p);}const m=mayor(L.i);if(m){E().free(m);m._chair=0;}}
  const ph=(n)=>{S.ph=n;S.t=0;S.k=0;};
  function step(d){
    S.t+=d;const m=mayor(S.i),i=S.i,you=P().pos;if(!m||K.upset(m)||S.L.filter(v=>K.gone(v.p)||K.upset(v.p)).length>S.n/2){over();const t=T(i);t.s="lost";t.day=day();K.save();return;}
    if(S.ph==="come"){
      let there=0;for(const v of S.L){if(K.gone(v.p))continue;if(hypot(v.p.pos.x-v.x,v.p.pos.z-v.z)<1.1){there++;K.stand(v.p,m.pos);}else if((v.go=(v.go||0)-d)<=0){v.go=1;E().go(v.p,v.x,v.z);}}
      if(hypot(m.pos.x-S.q.x,m.pos.z-S.q.z)<1.4)K.stand(m,you);else if((S.go=(S.go||0)-d)<=0){S.go=1;E().go(m,S.q.x,S.q.z);}
      if(!near(S.q,22)){if((S.off=(S.off||0)+d)>40){over();lose(i,"away");}return;}S.off=0;
      if(there>=S.n-1&&S.t>4||S.t>32){ph("ask");K.say(m,S.mine?"You know why we're here. Who wants to keep "+he()+"?":"You know why we're here. Who wants "+he()+" in that chair?",3.6);}return;
    }
    for(const v of S.L)if(!K.gone(v.p))K.stand(v.p,S.ph==="ask"||S.ph==="for"?you:m.pos);K.stand(m,S.ph==="end"?you:S.L[floor(S.t)%S.n].p.pos);
    const speaks=s=>{const v=S.L.filter(q=>q.yes===(s>0)&&!K.gone(q.p))[0],w=best(i,s);if(v)K.say(v.p,w?w[1]:s>0?"Why not. It can't squeak any louder.":"I don't know "+he()+". Do you know "+he()+"?",3.4);};
    if(S.ph==="ask"&&S.t>2.6){ph("for");}
    else if(S.ph==="for"){if(S.k===0&&S.t>1.6){S.k=1;if(S.yes)speaks(1);}if(S.k===1&&S.t>5.2){S.k=2;K.say(m,(S.yes?cap(K.num(S.yes)):"Nobody")+". And who doesn't?",2.6);}if(S.t>7.4)ph("against");}
    else if(S.ph==="against"){if(S.k===0&&S.t>1.6){S.k=1;if(S.yes<S.n)speaks(-1);}if(S.k===1&&S.t>5.2){S.k=2;const n=S.n-S.yes,w=S.yes>n;K.say(m,(n?cap(K.num(n)):"Nobody")+". "+(S.mine?w?"Then you stay where you are.":"Then that's that. I'll have the key back.":w?"Well. The key sticks. You have to lift the door.":"Then I'll sit down again."),4.2);}if(S.t>9){const w=S.yes>S.n-S.yes;over();if(w)win(i);else lose(i,"count");}}
  }
  // the hands, after every pose of the frame
  let V=null;
  function hands(dt){
    if(!S||S.ph!=="for"&&S.ph!=="against"&&!S.L.some(v=>v.up>0))return;const A=C.charArmTo;if(!A||!window.THREE)return;V=V||new THREE.Vector3();
    for(const v of S.L){const p=v.p,on=!K.gone(p)&&(S.ph==="for"&&v.yes||S.ph==="against"&&!v.yes&&S.t>.7);v.up=max(0,min(1,v.up+(on?dt/.55:-dt/.45)));if(!(v.up>0)||K.gone(p)||!p.char||!p.char.parts||!p.char.parts.ra)continue;
      const k=v.up*v.up*(3-2*v.up),h=p.group.rotation.y;K.safe(()=>{p.char.parts.ra.getWorldPosition(V);V.x+=Math.sin(h)*.16;V.z+=Math.cos(h)*.16;V.y+=.62;A(p.char,V,"r",k);},0);}
  }
  C.onUpdate(91.71,dt=>hands(min(.1,dt||0)));

  // ---------------------------------------------------------------- won, lost, and what comes of it
  function win(i){
    const t=T(i),was=holds(seat(i));t.s="yours";t.day=day();if(was){K.save();return;}t.tax=1;const r=C.cityRun&&C.cityRun.swearIn?C.cityRun.swearIn(F.townId(i),{quiet:true}):null;if(!r||!r.ok){t.s="";K.save();return;}
    const m=mayor(i);if(m)m.job="Clerk of "+name(i);const n=F.yours().length;K.save();if(C.city&&C.city.addRespect)C.city.addRespect(15);
    if(n===1)post(m?m.name:"The clerk","I'll keep the books, if you let me. The shops send their share in the morning. The sheriff knows.");
  }
  function lose(i,why){
    const t=T(i),mine=holds(seat(i)),m=mayor(i);t.s="lost";t.day=day();if(mine){const r=seat(i);r.office.holder=null;r.vacuum=null;if(C.officials&&C.officials.reseat)K.safe(()=>C.officials.reseat(F.townId(i)),0);if(m)m.job="Mayor of "+name(i);}
    K.save();if(why==="away")post(m?m.name:name(i),mine?"They waited an hour for you. Then they gave me the chair back.":"They waited an hour. That counted too.");
  }
  const due=i=>{const t=T(i)||{},x=t.tax==null?1:t.tax;return shops(i)*SHARE*x;};
  function morning(B){
    const L=F.yours(),d=day();if(B.paid===d||hour()<8.5||hour()>20||!L.length)return;const first=B.paid==null;B.paid=d;let sum=0;
    for(const i of L){const t=T(i);sum+=due(i);t.mood=max(-90,min(30,(t.mood||0)+(t.tax===2?-12:t.tax===0?4:t.mood>0?-1:1)));}
    for(const s of ["liberty","frostback","amber","coast"]){const r=C.polity.get(s);if(holds(r))for(let i=0;i<F.places.length;i++)if(!L.includes(i)&&C.polity.get(F.townId(i))&&C.polity.get(F.townId(i)).parent===s)sum+=shops(i)*6;}
    if(!first&&sum>0){g.cityBank=(g.cityBank||0)+round(sum);if(C.cityHudDirty)C.cityHudDirty();post(L.length>1?"The clerks":(mayor(L[0])||{}).name||"The clerk",(L.length>1?cap(K.num(L.length))+" towns, ":name(L[0])+", ")+HAVE(sum)+". It's in your account.");}
    // it has had enough of him
    for(const i of L){const t=T(i);if(F.realm&&F.realm.of(i).over!=null)continue;                 // (taken by force: they do not vote, they rise: realm.js)
      if(F.state&&F.state.decree(i)&&count(i).pct>=22)continue;                                  // (a king is not counted. He is thrown out, later)
      if(t.s!=="recall"&&count(i).pct<38&&d-(t.day||0)>=WAIT){call(i,d+1,"recall");post((mayor(i)||{}).name||name(i),"They want their count. Noon tomorrow, before my door. It was your door.");break;}}
    K.save();
  }
  let lost=-1,paper=0;
  function sheriff(d){                                                      // in his own town, once a day
    const i=F.townHere?F.townHere(P().pos.x,P().pos.z):-1,w=g.wanted|0;if(i<0||!w||w>2||!holds(seat(i))||lost===day()||P().dead||g.cityCopKills>0){paper=0;return;}if((paper+=d)<7)return;paper=0;lost=day();
    if(C.city&&C.city.clearWanted)C.city.clearWanted();const t=T(i);t.mood=(t.mood||0)-6;K.save();if(C.speech&&C.speech.phone)K.safe(()=>C.speech.phone("Sheriff here. I've lost the paper with your name on it. I only lose one a day, Mayor.",{secs:4.4,name:"The sheriff"}),0);
  }
  /* THREE TOWNS, AND EIGHT. Nobody announces it: the one who has the office rings, because he can count as well. */
  function higher(B){
    const L=F.yours(),d=day(),h=hour();if(rules()||h<9||h>21||!K.free())return;
    if(L.length>=TOWNS&&!B.gov){B.gov={day:d+1};K.save();return;}
    if(B.gov&&B.gov.day!=null&&!B.gov.id&&d>=B.gov.day&&L.length>=TOWNS){
      const n={};for(const i of L){const s=C.polity.stateOf(F.townId(i));if(s)n[s.id]=(n[s.id]||0)+1;}const id=Object.keys(n).sort((a,b)=>n[b]-n[a])[0],r=C.polity.get(id);if(!r)return;const was=r.office.holder&&C.officials&&C.officials.identityOf?C.officials.identityOf(r.office.holder).name:"";
      const o=C.cityRun&&C.cityRun.swearIn(id,{quiet:true});if(!o||!o.ok)return;B.gov.id=id;K.save();post(was||"The governor's office","Three towns have your name on the door. I can count. I cleared my desk last night. You are governor of "+r.name+", and the driver takes sugar.");return;}
    if(L.length>=EIGHT&&!B.oath){B.oath={day:d+1};K.save();post("The Speaker of the Senate","Eight towns. We sat till four, and in the end nobody had anything else to say. The White House, tomorrow at noon. The door will be open.");const q=(F.capitals||[]).find(s=>s.id==="execmansion");if(q)pin(q.x,q.gate+8,"The White House, noon");return;}
    if(B.oath&&!B.oath.done&&d>=B.oath.day&&h>=NOON&&L.length>=EIGHT){const q=(F.capitals||[]).find(s=>s.id==="execmansion"),p=P().pos;if(q&&hypot(p.x-q.x,p.z-(q.gate+6))<18&&C.presidencyBegin){const r=C.presidencyBegin();if(r&&r.ok){B.oath.done=1;K.save();if(C.city&&C.city.big)C.city.big("THE NEW PRESIDENT WALKS IN THROUGH THE GATE");}}}
  }

  let acc=0,WAS=null,lived=0;
  C.onUpdate(48.2,dt=>{
    if(CFG.FRONTIER_CHAIR===false||g.mode!=="city"||g.state&&g.state!=="playing"){return;}const w=g.cityWorld||null;if(w!==WAS){if(visit&&visit.world!==w)visit=null;WAS=w;S=null;lived=0;}
    if((acc+=dt||0)<.25)return;const d=acc;acc=0;lived+=d;const p=P();if(!p||!p.pos||!w||!F.towns||!F.towns.length||!C.polity||!E())return;const B=book();if(!B)return;
    if(S){step(d);return;}if(p.dead)return;attend(d);sheriff(d);if(lived<12)return;morning(B);higher(B);
    for(const k in B.t){const i=+k,t=B.t[k];if(t.s!=="called"&&t.s!=="recall")continue;const q=spot(i),h=hour(),dd=day();
      if(dd===t.day&&h>=8&&t.told!==dd&&h<NOON){t.told=dd;K.save();const m=mayor(i);post(m?m.name:name(i),"Noon, before my door in "+name(i)+". They're all talking about it.");pin(q.x,q.z,name(i)+", at noon");}
      if(dd===t.day&&h>=NOON-.05&&h<LATE&&near(q,24)&&!p.driving&&!p._aircraft&&!(g.wanted>0)){if(!gather(i))continue;return;}
      if(dd>t.day||dd===t.day&&h>=LATE){lose(i,"away");return;}}
  });
  F.chair={state:()=>{const B=book();return B?{t:B.t,yours:F.yours(),gov:B.gov||null,oath:B.oath||null,now:S?{i:S.i,ph:S.ph,n:S.n,yes:S.yes}:null}:null;},regard,reasons,call,win,lose,rows:rowsFor,step};
})(window.CBZ);

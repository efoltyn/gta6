/* THE CHAIR. From somebody who came on a coach to the one in the White House.

   Every town has a mayor, and he stands before his hall. Whoever wants the chair puts his name down on the board beside
   that door (city/running.js), and has four hours to be known: who he has asked, the boards his face is on, the steps he
   has spoken from.

     THE MAYOR    has the card everybody has. What he wants he says himself, and there are two answers to it (greets).
                  (He had three buttons: Rename town, Run for mayor, Call vote. The owner: "a great example of really stupid".)
     THE COUNT    before him, on the street, at the hour on the board. Whoever is about comes, and they put up a hand. What
                  you did is why: the truck you got through, the shop you robbed. Somebody says it out loud.
                  Who does not come has lost
     THE NAME     of the town is on the signs at its limits, and only its mayor has the paint for them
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
     F.chair           { state(), run(i), race(), quit(i), call(i, at), win(i), lose(i, why) }   at: hours since the world began
   Kept with the life: cityWorld.chair { t: { i: { s, day, mood, tax } }, paid, gov, oath }                              */
(function(C){
  "use strict";
  const F=C&&C.frontier,K=C&&C.cityFirstKit;if(!F||!K||!F.places||!C.onUpdate)return;
  const g=C.game||{},CFG=C.CONFIG=C.CONFIG||{};if(CFG.FRONTIER_CHAIR==null)CFG.FRONTIER_CHAIR=true;
  const {abs,max,min,round,floor,hypot}=Math,E=()=>C.cityErrand,P=()=>C.player,day=K.day,hour=K.hour,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  const TOWNS=3,EIGHT=8,SHARE=22,CAMPAIGN=4,OPEN=1.6,REST=3,WAIT=3;     // towns to a governor, to a President; $ a shop a day; hours of a campaign (two minutes each), of a count, before he is heard again; days between two recalls
  // hours since the world began, and what a clock shows then (a day begins at six: core/daynight.js)
  const now=()=>(C.dayTime?C.dayTime():0)*24,hr=a=>((a+6)%24+24)%24,at_=a=>C.clock?C.clock.textAt(hr(a)).replace(":00",""):round(hr(a))+":00";
  // so many hours from now, on the hour, while people are about
  const slot=n=>{let a=Math.ceil(now()+n-.15);const h=hr(a);if(h>21||h<8)a+=(9-h+24)%24;return a;}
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
    [15,()=>F.first&&F.first.north&&F.first.north.s==="home"?35:0,"He's the one who got Caleb Reeve home."],
    [7,()=>F.first&&F.first.desert&&F.first.desert.s==="home"?35:0,"He got Nora's brother out of that camp alive."],
    [14,()=>F.first&&F.first.load==="done"?22:0,"He got Dana's truck through with two guys chasing it."],[14,()=>F.first&&/robbed|dead|wreck/.test(F.first.load||"")?-45:0,"He lost Dana Marsh's truck."]];
  function own(i){
    const L=[],M=F.data&&F.data.locals||{};let faces=0;for(const k in M){const r=M[k];if(r&&!r.dead&&(r.n||0)>=3&&(k.indexOf("keeper:"+i+":")===0||r.town===i))faces++;}
    if(faces)L.push([min(28,faces*4),"I see him around here all the time. He's a nice guy."]);const bad=F.badName&&F.badName(i);if(bad)L.push([-40,"Didn't he rob "+bad+"?"]);
    for(const [t,f,s] of DEEDS)if(t===i){const n=K.safe(f,0);if(n)L.push([n,s]);}
    const deed=(F.plots||[]).some(p=>p.building&&hypot(p.x-F.places[i][1],p.z-F.places[i][2])<420);if(deed)L.push([14,"He could've built his house anywhere, and he built it here."]);return L;
  }
  const reasons=i=>{const R=F.regard&&F.regard!==regard?K.safe(()=>F.regard(i),null):null,L=R&&Array.isArray(R.why)?R.why.slice():own(i),t=T(i)||{},m=t.mood||0;for(const k in t.good||{})L.push(t.good[k]);if(R!=null&&typeof R==="number")L.push([R,""]);if(m)L.push([m,m>0?"Things are going fine the way they are.":"He takes our money and we don't see anything for it."]);return L;};
  function regard(i){return max(-100,min(100,reasons(i).reduce((a,q)=>a+q[0],0)));}
  // what he did for somebody there, once a thing: [points, what is said of it]
  F.favor=(i,n,s,k)=>{const t=T(i);if(!t)return;(t.good||(t.good={}))[k||s]=[n,s];K.save();};
  const best=(i,s)=>reasons(i).filter(q=>q[0]*s>0&&q[1]).sort((a,b)=>(b[0]-a[0])*s)[0];
  /* THE COUNT. A mayor is liked for himself (from -6 to 26, always the same man), and half the street does not care:
     nobody has a hundred. Whoever governs the state has it easier there. */
  F.count=(i,r,o)=>{o=o||{};const his=o.mine?0:round(-6+32*H(i,3,0xc41)),pct=max(6,min(94,50+(r-his+(o.gov?15:0)+(o.mine?6:0))*.62));return{pct:round(pct),sure:pct>62?1:pct<38?-1:0};};
  const count=i=>{const s=C.polity.stateOf(F.townId(i));return F.count(i,regard(i)-(reasons(i).some(q=>q[0]>0)?0:22),{mine:holds(seat(i)),gov:holds(s)});};      // (whom nobody knows nobody wants)

  /* ---------------------------------------------------------------- he speaks to you
     A MAYOR IS ANYBODY, to the hand: the same card everybody in the street has. He had three rows of his own (Rename town,
     Run for mayor, Call vote) and was a menu on legs. What he wants he says himself, when you come up to him, and there are
     two answers to it: yes and no. Mostly he wants nothing, and says that. */
  const said=(i,l,s)=>{const m=mayor(i);if(m&&l){m._faceT=2;K.say(m,l,s||max(2.6,1.3+l.length*.05));}};
  const HAVE=n=>"$"+round(n).toLocaleString("en-US");
  let Q_=null;                                                              // the question that is open: { i, m, yes, no, left }
  function asks(i,line,yes,no,yl,nl){const m=mayor(i);if(!m)return;K.keys(m);said(i,line,4.5);Q_={i,m,yes,no,yl:yl||"Accept",nl:nl||"Reject",left:22};}
  const answer=ok=>{const q=Q_;Q_=null;if(q)K.safe(()=>(ok?q.yes:q.no)(),0);},open_=()=>Q_&&!K.gone(Q_.m)&&!K.upset(Q_.m)&&K.free()&&hypot(Q_.m.pos.x-P().pos.x,Q_.m.pos.z-P().pos.z)<5.5&&K.level(Q_.m)?Q_:null;
  K.TALKS.push({who:()=>{const q=open_();return q?q.m:null;},name:()=>Q_?(holds(seat(Q_.i))?"":"Mayor ")+Q_.m.name:"",set:()=>Q_?[{id:"chair-yes",label:Q_.yl,fn:()=>answer(true)},{id:"chair-no",label:Q_.nl,fn:()=>answer(false)}]:[]});
  function greets(i){
    const t=T(i),m=mayor(i);if(!t||!m||S||Q_||booked(m)||rules()||!K.free()||g.wanted>0)return;const n=now();if(m._greeted!=null&&n-m._greeted<2.5&&n>=m._greeted)return;m._greeted=n;
    const c=count(i),w=best(i,c.pct<50?-1:1),h=H(i,floor(n/3),0xc45),out=F.realm&&F.realm.of(i).over;
    if(holds(seat(i))){                                                     // the clerk, about the money
      const x=t.tax==null?1:t.tax,mood=w?w[1]+" ":"",set=(v,l)=>()=>{t.tax=v;said(i,l);K.save();};
      if(c.pct<42&&x)asks(i,mood+"The shops are hurting. If you dropped the tax for a while it'd help a lot. You want me to do that?",set(x===2?1:0,"Great, I'll let them know today. They'll be happy about it."),()=>said(i,"Okay. I'll keep collecting, but I'm going to hear about it."));
      else if(x===1&&h<.6)asks(i,mood+HAVE(due(i))+" a day from the shops right now. We could double it, but they're not going to like it. You want to?",set(2,"Okay. I'll post it today. Expect some angry calls."),()=>said(i,"Good, I think that's the right call."));
      else if(!x)asks(i,"We've had no money coming in since you dropped the tax. You want to go back to the old rate?",set(1,"They knew it was coming. I'll tell them today."),()=>said(i,"Okay, you're the mayor."));
      else said(i,mood||"It's been quiet. No complaints today.");return;}
    if(out!=null){said(i,F.realm.short(out)+" runs this town now. I just sign what they send me, so I can't help you.");return;}
    if(t.s==="called"&&!t.bid&&c.pct>18){                                   // he would rather buy the chair than count for it
      t.bid=1;K.save();const n_=round((300+c.pct*14)/50)*50;
      asks(i,(c.pct>=50?"Look, you're going to win this, and I'd like to keep my job. ":"You're going to lose, so let's save each other the trouble. ")+HAVE(n_)+" in cash if you drop out of the race.",()=>{if(C.city&&C.city.addCash)C.city.addCash(n_);said(i,"Smart. I'll take your name off the ballot.");quit(i);if(C.running)C.running.done(seat(i),false,"bought");},()=>said(i,"Okay, then we'll let people vote. "+cap(at_(t.at))+", here."));return;}
    if(t.s==="called"){said(i,c.sure>0?"Honestly, I think you've got this. People like you.":c.sure<0?"You? "+(w?w[1]:"Nobody here even knows who you are."):"It's close. I couldn't tell you who's going to win.");return;}
    const sum=100+round(h*6)*50;
    if(!(t.good||{}).road&&h>.45&&(g.cash|0)>=sum){asks(i,"The road into town is full of potholes and we can't afford to fix it. "+HAVE(sum)+" would cover it. Would you be willing to help out?",()=>{if(!(C.city&&C.city.spend&&C.city.spend(sum))){said(i,"With what?");return;}F.favor(i,16,"He paid to fix the road with his own money.","road");said(i,"Wow, thank you. I'll make sure everyone knows it was you.");},()=>said(i,"That's okay. I had to ask."));return;}
    said(i,w?w[1]:h<.25?"You're new here, right? Shop around, talk to people. That's how you get to know a town like this.":name(i)+" is pretty quiet most of the time. Let me know if you need anything.");
  }
  // (his talk with anybody else waits: a visit, a question of his own)
  F.chairTalks=p=>booked(p)||!!Q_&&Q_.m===p;
  function call(i,at,s){const t=T(i);t.s=s||"called";t.at=at;t.day=day();t.told=null;K.save();const q=spot(i);if(s)pin(q.x,q.z,name(i)+", "+at_(at));}
  // he has put his name down. One town at a time: nobody stands on two squares at one hour
  const racing=()=>{const B=book();if(!B)return-1;for(const k in B.t)if(/^(called|recall)$/.test(B.t[k].s||""))return +k;return-1;};
  function run(i){
    const t=T(i),r=racing();if(!t||S)return{ok:false,why:"Not now."};if(holds(seat(i)))return{ok:false,why:"You're already the mayor."};
    {const o=F.realm&&F.realm.of(i).over;if(o!=null)return{ok:false,why:F.realm.short(o)+" picks who runs this place. There's no election."};}
    if(r>=0)return{ok:false,why:r===i?"You're already on the ballot.":"You're already running in "+name(r)+"."};
    if(t.s==="lost"&&t.at!=null&&now()-t.at<REST&&now()>=t.at)return{ok:false,why:"You just lost here. You can run again at "+at_(t.at+REST)+"."};
    call(i,slot(CAMPAIGN));return{ok:true,at:t.at};
  }
  function quit(i){const t=T(i);if(!t||t.s!=="called")return false;t.s="";t.at=null;K.save();return true;}
  function race(){const i=racing();if(i<0)return null;const t=T(i),c=count(i),m=mayor(i);return{i,at:t.at,when:cap(at_(t.at)),hours:max(0,t.at-now()),pct:c.pct,recall:t.s==="recall",mine:holds(seat(i)),name:name(i),rival:m,spot:spot(i),counting:!!(S&&S.i===i)};}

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
      if(D<(m._chair===2?9:6.5)&&K.level(m)&&!P().driving&&!P().dead){m._chair=2;K.stand(m,p);if(D<5.2&&!(m.talkBusy>0))greets(t.id);continue;}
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
    const speaks=s=>{const v=S.L.filter(q=>q.yes===(s>0)&&!K.gone(q.p))[0],w=best(i,s);if(v)K.say(v.p,w?w[1]:s>0?"Sure, why not? Can't be worse than what we've got.":"I don't know "+he()+". Do you know "+he()+"?",3.4);};
    if(S.ph==="ask"&&S.t>2.6){ph("for");}
    else if(S.ph==="for"){if(S.k===0&&S.t>1.6){S.k=1;if(S.yes)speaks(1);}if(S.k===1&&S.t>5.2){S.k=2;K.say(m,(S.yes?cap(K.num(S.yes)):"Nobody")+". Okay, and who's against?",2.6);}if(S.t>7.4)ph("against");}
    else if(S.ph==="against"){if(S.k===0&&S.t>1.6){S.k=1;if(S.yes<S.n)speaks(-1);}if(S.k===1&&S.t>5.2){S.k=2;const n=S.n-S.yes,w=S.yes>n;K.say(m,(n?cap(K.num(n)):"Nobody")+". "+(S.mine?w?"That settles it. You're staying on as mayor.":"That settles it. I'll take the keys back.":w?"Well, congratulations. Here are the keys. The front door sticks, so give it a push.":"Thank you, everybody. I'll get back to work."),4.2);}if(S.t>9){const w=S.yes>S.n-S.yes;over();if(w)win(i);else lose(i,"count");}}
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
    const t=T(i),was=holds(seat(i));t.s="yours";t.day=day();t.at=now();if(was){K.save();return;}t.tax=1;const r=C.cityRun&&C.cityRun.swearIn?C.cityRun.swearIn(F.townId(i),{quiet:true}):null;if(!r||!r.ok){t.s="";K.save();return;}
    const m=mayor(i);if(m)m.job="Clerk of "+name(i);const n=F.yours().length;K.save();if(C.city&&C.city.addRespect)C.city.addRespect(15);
    if(n===1)post(m?m.name:"The clerk","Congratulations, Mayor. I'm happy to stay on and do the books. The shops pay their taxes in the morning, and I let the sheriff know you're in charge now.");
    if(C.running)C.running.done(seat(i),true);
  }
  function lose(i,why){
    const t=T(i),mine=holds(seat(i)),m=mayor(i),ran=t.s==="called",X=C.exile,G=C.generals;/* thrown out, not voted out: he may come back (city/exile.js) */if(mine&&X&&/coup|rose|kites/.test(why||""))K.safe(()=>X.put(i,"fled",{you:"player",n:[C.cityPlayerName&&C.cityPlayerName()||"You",P()&&P().gender||"m"],by:why==="rose"?"opp":"army",l:G?G.loyal(i):50}),0);t.s="lost";t.day=day();t.at=now();if(mine){const r=seat(i);r.office.holder=null;r.vacuum=null;if(C.officials&&C.officials.reseat)K.safe(()=>C.officials.reseat(F.townId(i)),0);if(m)m.job="Mayor of "+name(i);}
    K.save();if(why==="away")post(m?m.name:name(i),mine?"People waited an hour and you never showed up for the vote. They reelected me.":"People waited an hour and you never showed up for the vote, so you lost.");
    if(ran&&C.running)C.running.done(seat(i),false,why);
  }
  const due=i=>{const t=T(i)||{},x=t.tax==null?1:t.tax;return shops(i)*SHARE*x;};
  function morning(B){
    const L=F.yours(),d=day();if(B.paid===d||hour()<8.5||hour()>20||!L.length)return;const first=B.paid==null;B.paid=d;let sum=0;
    for(const i of L){const t=T(i);sum+=due(i);t.mood=max(-90,min(30,(t.mood||0)+(t.tax===2?-12:t.tax===0?4:t.mood>0?-1:1)));}
    for(const s of ["liberty","frostback","amber","coast"]){const r=C.polity.get(s);if(holds(r))for(let i=0;i<F.places.length;i++)if(!L.includes(i)&&C.polity.get(F.townId(i))&&C.polity.get(F.townId(i)).parent===s)sum+=shops(i)*6;}
    if(!first&&sum>0){g.cityBank=(g.cityBank||0)+round(sum);if(C.cityHudDirty)C.cityHudDirty();post(L.length>1?"The clerks":(mayor(L[0])||{}).name||"The clerk",(L.length>1?cap(K.num(L.length))+" towns, ":name(L[0])+", ")+HAVE(sum)+" in taxes today. I put it in your account.");}
    // it has had enough of him
    for(const i of L){const t=T(i);if(F.realm&&F.realm.of(i).over!=null)continue;                 // (taken by force: they do not vote, they rise: realm.js)
      if(F.state&&F.state.decree(i)&&count(i).pct>=22)continue;                                  // (a king is not counted. He is thrown out, later)
      if(t.s!=="recall"&&count(i).pct<38&&d-(t.day||0)>=WAIT){const at=slot(3);call(i,at,"recall");post((mayor(i)||{}).name||name(i),"People are calling for a recall election. "+cap(at_(at))+" outside the mayor's house. You should be there.");break;}}
    K.save();
  }
  let lost=-1,paper=0;
  function sheriff(d){                                                      // in his own town, once a day
    const i=F.townHere?F.townHere(P().pos.x,P().pos.z):-1,w=g.wanted|0;if(i<0||!w||w>2||!holds(seat(i))||lost===day()||P().dead||g.cityCopKills>0){paper=0;return;}if((paper+=d)<7)return;paper=0;lost=day();
    if(C.city&&C.city.clearWanted)C.city.clearWanted();const t=T(i);t.mood=(t.mood||0)-6;K.save();if(C.speech&&C.speech.phone)K.safe(()=>C.speech.phone("Hey Mayor, it's the sheriff. I made that warrant of yours go away. I can't do that every time, so please be careful.",{secs:4.4,name:"The sheriff"}),0);
  }
  /* THREE TOWNS, AND EIGHT. Nobody announces it: the one who has the office rings, because he can count as well. */
  function higher(B){
    const L=F.yours(),d=day(),h=hour();if(rules()||h<9||h>21||!K.free())return;
    if(L.length>=TOWNS&&!B.gov){B.gov={at:now()+1};K.save();return;}
    if(B.gov&&!B.gov.id&&now()>=(B.gov.at||0)&&L.length>=TOWNS){
      const n={};for(const i of L){const s=C.polity.stateOf(F.townId(i));if(s)n[s.id]=(n[s.id]||0)+1;}const id=Object.keys(n).sort((a,b)=>n[b]-n[a])[0],r=C.polity.get(id);if(!r)return;const was=r.office.holder&&C.officials&&C.officials.identityOf?C.officials.identityOf(r.office.holder).name:"";
      const o=C.cityRun&&C.cityRun.swearIn(id,{quiet:true});if(!o||!o.ok)return;B.gov.id=id;K.save();post(was||"The governor's office","You're mayor of three towns now, so the job's yours. My office is packed up. Congratulations, you're the governor of "+r.name+". Good luck.");return;}
    if(L.length>=EIGHT&&!B.oath){B.oath={at:slot(2)};K.save();post("The Speaker of the House","You've won eight towns, and Congress voted last night to make you President. We'd like to swear you in at the White House, "+at_(B.oath.at)+". Congratulations.");const q=(F.capitals||[]).find(s=>s.id==="execmansion");if(q)pin(q.x,q.gate+8,"The White House, "+at_(B.oath.at));return;}
    if(B.oath&&!B.oath.done&&now()>=(B.oath.at||0)&&L.length>=EIGHT){const q=(F.capitals||[]).find(s=>s.id==="execmansion"),p=P().pos;if(q&&hypot(p.x-q.x,p.z-(q.gate+6))<18&&C.presidencyBegin){const r=C.presidencyBegin();if(r&&r.ok){B.oath.done=1;K.save();if(C.city&&C.city.big)C.city.big("THE NEW PRESIDENT ARRIVES AT THE WHITE HOUSE");}}}
  }

  let acc=0,WAS=null,lived=0;
  C.onUpdate(48.2,dt=>{
    if(CFG.FRONTIER_CHAIR===false||g.mode!=="city"||g.state&&g.state!=="playing"){return;}const w=g.cityWorld||null;if(w!==WAS){if(visit&&visit.world!==w)visit=null;WAS=w;S=null;lived=0;}
    if((acc+=dt||0)<.25)return;const d=acc;acc=0;lived+=d;const p=P();if(!p||!p.pos||!w||!F.towns||!F.towns.length||!C.polity||!E())return;const B=book();if(!B)return;
    if(Q_&&((Q_.left-=d)<=0||S||!open_()&&(Q_.off=(Q_.off||0)+d)>4))Q_=null;
    if(S){step(d);return;}if(p.dead)return;attend(d);sheriff(d);if(lived<12)return;morning(B);higher(B);
    for(const k in B.t){const i=+k,t=B.t[k];if(t.s!=="called"&&t.s!=="recall")continue;const q=spot(i),n=now();if(t.at==null)t.at=slot(2);      // (a life saved when a count was always at noon)
      if(n>=t.at-1&&n<t.at&&!t.told){t.told=1;K.save();const m=mayor(i);post(m?m.name:name(i),cap(at_(t.at))+", outside my place in "+name(i)+". That's the vote. Don't be late.");pin(q.x,q.z,name(i)+", "+at_(t.at));}
      if(n>=t.at-.05&&n<t.at+OPEN&&near(q,24)&&!p.driving&&!p._aircraft&&!(g.wanted>0)){if(!gather(i))continue;return;}
      if(n>=t.at+OPEN){lose(i,"away");return;}}
  });
  F.chair={state:()=>{const B=book();return B?{t:B.t,yours:F.yours(),gov:B.gov||null,oath:B.oath||null,now:S?{i:S.i,ph:S.ph,n:S.n,yes:S.yes}:null}:null;},regard,reasons,count,run,race,quit,spot,mayor,at:at_,now,call,win,lose,asking:()=>Q_&&{i:Q_.i,yes:Q_.yl,no:Q_.nl},answer,greets,step};
})(window.CBZ);

/* THE BUREAU RINGS.

   Juniper does not send its army when a ruler somewhere is not to its liking. It looks for somebody who would like the work.

     THE CALL      a man called Hale, with no badge: there is somebody in that house whom his own house wants gone. Money, a truck of
                   rifles, and sixteen men who know how to use them. Accept or Reject
     THE TRUCK     stands at the edge of that town with the crates in it. He drives it up to the ruler's house, and when it stops there
                   the men are in the street (frontier/rising.js, "bureau"), and what is in the truck is theirs
     AFTERWARDS    the house is taken: the rest of the money, and a new one there who thanks Juniper. Or he sits down at that desk
                   himself (city/takeover.js): then he has the country, and Hale has his name
     AGAINST HIM   he rules, and Juniper cannot stand him any more: Hale rings once. A tribute, and it is forgotten. Reject, and two
                   days later the same men come for him

   Everybody who hears of it holds it against Juniper. (Gang City has its own Bureau, city/agency.js.)
     F.bureau  { call(i), warn(i), deal(), morning(), state() }     Saved: cityWorld.bureau { deal, next, warned: {i: day} }
   LOAD: after rising.js, arms.js, roadmen.js                                                                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.rising||!F.arms||!F.seats)return;
  const g=C.game||{},hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.worldDay?C.worldDay()|0:0,short=Q.short,pp=()=>C.player&&C.player.pos,D=(a,b)=>hyp(a.x-b.x,a.z-b.z);
  const MEN=16,LOAD={rifles:5,ammo:3},ID="bureau:hale",WHO="Hale";
  let spare={};const book=()=>{const w=C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;return w?w.bureau||(w.bureau={deal:null,next:null,warned:{}}):spare;},save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  const text=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:WHO,text:t,priority:2}));},$=n=>"$"+Math.round(n).toLocaleString("en-US"),pin=(q,t)=>{if(C.fullMap&&C.fullMap.setWaypoint)safe(()=>C.fullMap.setWaypoint(q.x,q.z,t));},own=i=>Q.yours(i)&&Q.row(i).over==null;
  const unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:1,z:q.z}),men=()=>C.followerSquad?safe(()=>C.followerSquad(1e4),[]).filter(s=>/crew|partner|guard/.test(s.role)).length:0;
  // somebody who could do it: people of his own, or a gun and a name
  const able=()=>men()>=1||(C.cityHasGun&&C.cityHasGun()||(g.cityKills|0)>4)&&(g.cityRespect||0)+(g.cash||0)/200>60;
  // whom Juniper cannot stand, the worst first. Its own house has to be somebody else's: whoever is President there gives such orders himself
  const thorn=()=>{let b=-1,v=-24;for(let i=1;i<Q.N;i++){if(i===16||own(i)||Q.row(i).over!=null||Q.head(i)!==i||Q.row(i).bureau!=null&&day()-Q.row(i).bureau<60)continue;const l=Q.likes(0,i)-(F.state.form(i)==="commune"?18:0)-(F.state.decree(i)?6:0);if(l<v){v=l;b=i;}}return b;};
  const fee=i=>Math.round((9000+Q.size(i,"house")*4000+Math.max(0,-Q.likes(0,i))*60)/1000)*1000;

  // ================================================================ THE CALL
  function call(i){
    const A=C.phoneApps,b=book();if(!A||!A.ring||b.deal||own(0)||i<1)return false;const n=F.mayors&&F.mayors[i]?F.mayors[i][0]:"the ruler",f=fee(i);
    A.ring({key:"hale:"+i+":"+day(),id:ID,name:"Unknown",role:"No number",line:"You don't know me. "+n+" is running "+short(i)+", and the people I work for want somebody else in charge. "+$(f)+". We supply a truck full of rifles and "+MEN+" men. You drive the truck to the mayor's house and they'll do the rest. Interested?",
      voicemail:"You don't know me, but I've got a job for you in "+short(i)+" that pays "+$(f)+". I need an answer today, so call me back.",
      choices:[{id:"hale-yes",label:"Accept",run(){if(own(i)||book().deal)return{ok:false,why:"That offer's gone."};const half=Math.round(f/2);if(C.city&&C.city.addCash)C.city.addCash(half);book().deal={i,day:day(),fee:f-half,ph:"truck"};save();return{ok:true,line:$(half)+" now and the same again when it's done. The truck's parked just outside "+short(i)+" with the keys in it. And if anyone asks, we never talked."};}},
        {id:"hale-no",label:"Reject",run(){book().next=day()+26;save();return{ok:true,line:"Understood. Do yourself a favor and don't mention this call to anyone."};}}]});
    b.next=day()+14;save();return true;
  }
  // he rules, and they have had enough of him
  function warn(i){
    const A=C.phoneApps,b=book();if(!A||!A.ring||!own(i))return false;const sum=Math.max(2000,Math.min(6e4,Math.round(Q.money(i)*.2/500)*500));b.warned[i]=day();save();
    const no=()=>{const w=book();w.come={i,day:day()+2};save();};
    A.ring({key:"hale:warn:"+i+":"+day(),id:ID,name:"Unknown",role:"No number",line:"I'm calling on behalf of some people in the Juniper government. They're tired of the trouble "+short(i)+" has been causing. They want "+$(sum)+" and a public statement of support. Do that and this goes away.",
      voicemail:"This is about "+short(i)+" and Juniper. We were hoping to settle this over the phone. Since you didn't pick up, we'll do it another way.",onMissed:no,
      choices:[{id:"hale-pay",label:"Accept",run(){if(!Q.pay(i,sum))return{ok:false,why:"You don't have "+$(sum)+" in the treasury."};if(Q.earn)Q.earn(0,sum);Q.sour(0,i,34);Q.sour(i,0,10);return{ok:true,line:"Good decision. We'll leave you alone now."};}},
        {id:"hale-dare",label:"Reject",run(){no();return{ok:true,line:"Okay, I'll pass that along. I'd get some more security if I were you."};}}]});
    return true;
  }

  // ================================================================ THE TRUCK
  let T=null;
  /* Off the street at the edge of the town, on dry open ground a car can leave, where nobody looks */
  function berth(i){
    const s=F.seats[i],R=C.roadGraph,A=C.city&&C.city.arena,G=R&&R.of&&A&&A.roads?R.of(A.roads):null;if(!s||!G)return null;let best=null,v=1e9;
    for(const q of G.segs){if(q.r&&q.r.access==="service")continue;for(let t=12;t<q.len-12;t+=24){const x=q.ax+q.ux*t,z=q.az+q.uz*t,d=hyp(x-s.x,z-s.z);if(d<170||d>520)continue;const w=(q.r&&(q.r.w||q.r.width)||9)/2+2.4,c={x:x-q.uz*w,z:z+q.ux*w,h:Math.atan2(q.ux,q.uz)};if(C.cityWaterAt&&C.cityWaterAt(c.x,c.z)||!unseen(c)||pp()&&D(c,pp())<60)continue;const L=C.queryCollidersNear?C.queryCollidersNear(c.x,c.z,4.5):null;if(L&&L.some(b=>b&&!b.disabled&&b.y1>.4))continue;const k=Math.abs(d-300);if(k<v){v=k;best=c;}}}
    return best;
  }
  function truck(){
    const q=book().deal;if(!q||q.ph!=="truck")return;const i=q.i;
    if(!T||T.dead||T._reap||!T.group){
      if(T&&(T.dead||T._reap)){q.lost=1;T=null;}if(q.lost){book().deal=null;save();text("We heard the truck got destroyed. The deal's off. You can keep what we already paid you.");return;}
      const at=F.seats[i];if(!at||!pp()||D(pp(),at)>900){if(!q.pin){q.pin=1;pin(at,"Truck in "+short(i));save();}return;}
      const b=berth(i);if(!b)return;const c=F.roadmen.make(b.x,b.z,b.h,"Bison Rampart",0x2b3138);if(!c)return;safe(()=>F.arms.load(c,{id:"hale",a:0,b:i,load:LOAD}));c.owned=true;c._lent=1;T=c;pin(b,"The truck");text("The truck's ready, I sent you the location. Drive it to the mayor's house and stop just outside the gate.");return;
    }
    const s=F.seats[i],mine=C.player.driving&&C.player._vehicle===T;if(mine&&!q.on){q.on=1;pin(s,"Mayor's house, "+short(i));save();}
    // there: it stops before the house, and they are in the street
    if(q.on&&D(T.pos,s)<64&&Math.abs(T.v||0)<1.5){q.ph="go";q.t=0;F.arms.give("bureau",safe(()=>F.arms.aboard(T,{id:"hale"}),LOAD),0);save();text("We see you. Get out of the truck and find some cover.");}
  }
  // ================================================================ AND THEN
  function go(){
    const q=book().deal;if(!q||q.ph!=="go")return;const i=q.i,r=Q.row(i);q.t=(q.t||0)+1;
    if(!q.up){if(F.rising.now){if(q.t>200)q.up=1;return;}if(F.rising.rise(i,"bureau",{men:MEN})){q.up=1;q.at=day();save();}else if(q.t>60){book().deal=null;save();text("We're calling it off. Somebody else is already at the house. Keep the money we paid you.");}return;}
    if(F.rising.now)return;
    if(own(i)){book().deal=null;Q.sour(0,i,-40);save();text("Putting yourself in charge wasn't the deal. My bosses are furious, and they know exactly who you are.");book().warned[i]=day()-6;return;}
    if(r.bureau!=null&&r.bureau>=(q.at||0)-1||C.takeover&&C.takeover.openWhy(i)){if(C.city&&C.city.addCash)C.city.addCash(q.fee);book().deal=null;book().next=day()+30;save();text($(q.fee)+" just hit your account. The new government in "+short(i)+" is much easier to work with. Nice job.");return;}
    book().deal=null;book().next=day()+40;save();text("It failed. They're all dead, and those rifles can be traced back to us. Don't call me again.");
  }

  function morning(){
    const b=book(),d=day();if(!F.on||!Q.row||!Q.row(1))return;if(b.next==null){b.next=d+7;save();}
    if(b.deal){if(d-b.deal.day>5&&b.deal.ph==="truck"&&!b.deal.on){b.deal=null;b.next=d+30;save();text("We paid you half and you never moved the truck. We're not going to forget that.");}return;}
    for(let i=1;i<Q.N;i++)if(own(i)&&Q.likes(0,i)<=-30&&!own(0)&&(b.warned[i]==null||d-b.warned[i]>18)&&!b.come){warn(i);return;}
    if(b.come&&d>=b.come.day){const i=b.come.i;b.come=null;save();if(own(i)&&!F.rising.now)F.rising.rise(i,"bureau",{men:MEN+4});return;}
    if(d<b.next||!able()||F.rising.now)return;const i=thorn();if(i>0)call(i);
  }
  if(C.onNewDay)C.onNewDay(()=>safe(morning));
  let acc=0;if(C.onUpdate)C.onUpdate(48.39,dt=>{if((acc+=dt||0)<1)return;acc=0;if(!F.on||g.mode!=="city"||C.net&&C.net.guest&&C.net.guest())return;const q=book().deal;if(!q){T=null;return;}if(q.ph==="truck")safe(truck);else safe(go);});
  F.bureau={call,warn,thorn,morning,berth,deal:()=>book().deal,book,state:()=>({deal:book().deal,next:book().next,come:book().come||null,truck:T&&T.pos?{x:Math.round(T.pos.x),z:Math.round(T.pos.z)}:null})};
})(window.CBZ);

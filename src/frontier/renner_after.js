/* What follows. (Renner's, step 6)

   He knows at the next evening count what is missing (renner_take.js P.noticed).
     Stolen, nobody seen      for five days twice the men at the gate, the kitchen and the quay,
                              and the barkeepers of the coast talk about it.
     Stolen, and your face    two men and a car look for you in his four towns for three days.
                              They ask their way: where you were a quarter of a minute ago is
                              where they go. Harbour Marshal Voss sees nothing: he is paid.
     The ledger               give it back (money, and peace); or he pays every week, an envelope
                              at THE ANCHOR & CHAIN, and the third time two men sit there instead;
                              or take it to Rivergate's marshal, the one he never bought.
     A shop of his pays you   after the second evening without it he sends the same two men.
     He is gone               shot, or fetched by the marshal. Three days nobody collects: whoever
                              asks first has the shops. Then Marek Holub sits at the desk.

     F.rennerNext(D, day)     what the days themselves change; a pure step over what is kept   */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,g=C.game||{},COAST=[12,4,11,5],HOLD=3,RIVER=14;
  const day=()=>C.dayCount?C.dayCount()|0:0,note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3.4);},pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},
    say=(p,t)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,3);},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US");
  F.rennerNext=(D,d)=>{
    const out=[];if(D.gone&&!D.heir&&!D.end&&d-D.gone.day>=HOLD){D.heir=true;D.gone=null;D.cash=Math.round(D.cash*.4);out.push("heir");}
    if(D.hunt&&d>D.hunt.until){D.hunt=null;out.push("quiet");}if(D.guard!=null&&d>D.guard)D.guard=null;return out;
  };
  // the house without him (renner.js asks for the hour, this says who is still there)
  const plain=P.now;P.now=()=>{const d=plain();if(P.D&&P.D.gone||P.life&&P.life.dead&&!(P.D&&P.D.heir)){d.he="gone";d.party=d.partyNight=d.cards=d.count=false;d.away=true;}return d;};
  P.stopped=()=>!!(P.D&&P.D.gone);
  P.owner=()=>P.D&&P.D.heir?["Marek Holub","m"]:["Casimir Renner","m"];
  P.noticed=l=>{
    const D=P.D,d=day();if(D.gone)return;if(l.seen){D.trust=0;D.work=null;if(P.life)P.life.pass=null;}           // (a man of his who was seen at it is not one any more)
    D.guard=d+5;D.owed=(D.owed||0)+l.cash+l.watches*2000+l.cars*20000+(l.book?6000:0);D.talk={day:d,what:l.book?"book":l.cars?"cars":l.watches&&!l.cash?"watches":"cash"};
    if(l.seen)hunt(3);save();
  };
  const hunt=n=>{const D=P.D;D.hunt={until:day()+n,sent:D.hunt?D.hunt.sent:0};};
  P.killed=()=>{const D=P.D;if(D.heir){D.heir=false;D.end=true;}D.gone={why:"dead",day:day()};D.hunt=null;D.squeeze=null;save();};
  P.onAlarm=()=>{};

  // ---- the men who come looking
  const H={men:[],car:null,t:0,ask:0,cool:20,town:-1};P.hunters=H;
  const live=()=>H.men.filter(m=>m&&!m.dead&&!m._gone&&!(m.ko>0));
  function clear(force){for(const m of H.men)if(m&&!m.dead&&(force||!C.leave||C.leave.unseen(m.pos))){if(C.cityPostRelease)C.cityPostRelease(m,"off");if(C.cityUnpostNpc)C.cityUnpostNpc(m);}const c=H.car;if(c&&!c.player&&!c.owned&&!c.stolen&&C.cityScrapCar)C.cityScrapCar(c);H.men=[];H.car=null;}
  const townAt=(x,z)=>COAST.find(i=>{const q=F.places[i];return Math.abs(q[1]-x)<360&&Math.abs(q[2]-z)<420;});
  function man(x,z,name){
    const m=C.cityPostNpc&&C.cityPostNpc(x,z,{src:"renner:hunter",kind:"security",faction:"renner",archetype:"security",behavior:"defensive",reactivity:.9,outfit:"suit",aggr:.8,armed:true,weapon:"SMG",hp:140,name,wealth:.5});if(!m)return null;
    m.ammo=90;m._rennerHunter=1;m.job="Renner's man";if(C.cityPostStand)C.cityPostStand(m,{x,z,kind:"guard",relaxed:true,minStars:9,leash:160,tag:"renner:hunter",job:"Renner's man",threat:()=>H.seen>0?C.city&&C.city.playerActor:null});return m;
  }
  function come(i,p){
    const N=F.streetNodes?F.streetNodes(i):[];let best=null;for(let k=0;k<N.length;k++){const n=N[(k*7)%N.length],d=Math.hypot(n[0]-p.x,n[1]-p.z);if(d>62&&d<150&&(!best||d<best.d)&&(!C.npcMintSafe||C.npcMintSafe(n[0],n[1],20)))best={x:n[0],z:n[1],d};}
    if(!best)return false;const a=Math.atan2(p.x-best.x,p.z-best.z);if(C.cityAddParkedCar)H.car=C.cityAddParkedCar(best.x,best.z,a,{modelName:"Adler Kanzler",color:0x101215});
    const s=[Math.cos(a)*1.7,-Math.sin(a)*1.7];H.men=[man(best.x+s[0],best.z+s[1],"Kessler"),man(best.x-s[0],best.z-s[1],"Brandt")].filter(Boolean);H.town=i;H.t=0;H.ask=0;H.seen=0;return H.men.length>0;
  }
  function seek(t){
    const D=P.D,p=C.player&&C.player.pos,a=C.city&&C.city.playerActor;if(!p||!a)return;const L=live();
    if(!L.length){if(H.men.length){if(H.men.some(m=>m&&m.dead)&&D.hunt){D.hunt.sent++;H.cool=240;if(D.hunt.sent>=3){D.hunt=null;D.talk={day:day(),what:"enough"};}save();}if(H.car&&!H.car.player&&Math.hypot(H.car.pos.x-p.x,H.car.pos.z-p.z)<150){if(!H.men.some(m=>m&&m.dead))return;}clear();}
      if((H.cool-=t)>0||!D.hunt||C.player.dead)return;const i=townAt(p.x,p.z);if(i==null||F.rennerZone(p.x,p.y||0,p.z)!=="out")return;H.cool=come(i,p)?0:6;return;}
    H.t+=t;const far=Math.min(...L.map(m=>Math.hypot(m.pos.x-p.x,m.pos.z-p.z)));if(far>240||C.player.dead||!D.hunt&&!(H.seen>0)){if(far>90||C.player.dead){clear();H.cool=60;}return;}
    // they ask: where you were a while ago is where they go
    if((H.ask-=t)<=0){H.ask=15;const j=(C.hash01?C.hash01(H.t,p.x,0x33):.5)*6.28;L.forEach((m,k)=>{const q=m._post;if(q){q.x=p.x+Math.cos(j+k*2)*9;q.z=p.z+Math.sin(j+k*2)*9;}});}
    if(H.seen>0){H.seen-=t;return;}const see=C.brain&&C.brain.perception&&C.brain.perception.awareness;if(!see)return;const masked=!!g.cityMasked;
    for(const m of L)if(see(m,a,t,{range:masked?9:26,fovHalf:1.1,reason:1,speed:C.player.speed||0})>=1){H.seen=60;say(m,["That's him. That's the one.","Renner sends his regards."][H.t%2|0]);break;}
  }

  // ---- what is said across the bars of the coast
  const TALK={cash:"Somebody broke into Renner's house. He's got people asking around.",book:"I heard somebody stole a ledger from Renner. He's offering a lot of money to get it back.",cars:"Somebody stole one of Renner's cars right out of his driveway!",watches:"Somebody stole Renner's watches. He's been calling every pawn shop in town.",enough:"I heard Renner gave up looking for you. He lost too many guys."};
  P.tell=(D,d,now,h)=>D.gone?(D.gone.why==="law"?"The marshal arrested Renner. Does that mean I don't have to pay anybody now?":"Renner's dead. This is the first week in years nobody's come around for money."):D.heir&&h<.5?"Holub took over for Renner. We're still paying, and he's even ruder about it.":D.hunt&&h<.6?"Two guys were in here looking for you. I didn't tell them anything.":D.talk&&d-D.talk.day<4?TALK[D.talk.what]:now.partyNight&&now.n<21?"Renner's throwing a party tonight at eight. You'd need a suit to get in.":h<.3?"Renner goes into town every day at one and gets home at five. Same time every day.":h<.45?"Everybody on this street pays Renner. If you don't, he sends somebody.":null;
  const told={};function talk(){const p=C.player.pos,i=townAt(p.x,p.z);if(i==null||!P.shops)return;const D=P.D,d=day(),key=d+(D.gone?"g":D.hunt?"h":"")+(D.talk?D.talk.what:"");      // (once a day, and again when there is something new)
    for(const l of P.shops()){const v=l.building&&l.building.vendor;if(!v||v.dead||!v.pos||told[l.building.name]===key||Math.hypot(v.pos.x-p.x,v.pos.z-p.z)>4.5||v._ladder||v.surrender||C.cityHasGun&&C.cityHasGun())continue;told[l.building.name]=key;const t=P.tell(P.D,d,P.now(),C.hash01?C.hash01(l.cx,l.cz+d,0x77):.2);if(t)say(v,t);return;}}

  // ---- one's dealings with him: at his gate, at the bar, in Rivergate
  const spot=(name)=>{for(const i of COAST){const T=F.towns&&F.towns[i],l=T&&T.shops&&T.shops.find(l=>l.building&&l.building.name===name);if(l)return l;}return null;};
  let wired=false,envelope=null;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"renner-deal",kind:"rennerdeal",prio:9,
      list:(ctx,px,pz)=>{const D=P.D,L=P.life,o=[];if(!D||!L)return null;const q=L.gateman;if(q&&!q.dead&&!q.rage&&!(L.alarm>0)&&Math.hypot(q.pos.x-px,q.pos.z-pz)<6&&(D.book==="you"||D.hunt||D.owed>0&&D.hunt))o.push({who:"gate",ped:q,x:q.pos.x,y:1.3,z:q.pos.z});
        if(D.squeeze&&day()>=D.squeeze.next){envelope=envelope||spot("THE ANCHOR & CHAIN");const v=envelope&&envelope.building.vendor;if(v&&!v.dead&&Math.hypot(v.pos.x-px,v.pos.z-pz)<4.5)o.push({who:"bar",ped:v,x:v.pos.x,y:1.2,z:v.pos.z});}
        if(D.book==="you"&&F.lawPlan){const s=F.lawPlan(RIVER);if(s&&Math.hypot(s.x-px,s.z-pz)<7)o.push({who:"law",x:s.x,y:1.2,z:s.z});}return o.length?o:null;},
      reach:r=>r.who==="law"?6:5.2,dot:()=>-.4,name:r=>r.ped&&C.cityPersonTitle&&C.cityPersonTitle(r.ped)||(r.who==="law"?"Marshal Quill":r.ped&&r.ped.name||""),
      verbs:[
        {id:"renner-return",slot:"e",prio:12,label:()=>"Return ledger",canShow:r=>r.who==="gate"&&P.D.book==="you"&&!P.D.gone,onSelect:r=>{const D=P.D;D.book="his";D.hunt=null;D.squeeze=null;D.owed=0;D.guard=null;P.life.shownOut=0;pay(2500);say(r.ped,"Wait here. Okay, he says thanks, and he wants you to forget you ever saw it.");save();}},
        {id:"renner-squeeze",slot:"q",prio:12,bad:true,label:()=>"Blackmail him",canShow:r=>r.who==="gate"&&P.D.book==="you"&&!P.D.squeeze&&!P.D.gone,onSelect:r=>{const D=P.D;D.squeeze={next:day()+1,n:0};D.hunt=null;say(r.ped,"I'll tell him. You can pick up the money at the Anchor and Chain starting tomorrow. Ask the bartender.");save();}},
        {id:"renner-peace",slot:"e",prio:11,label:()=>"Pay "+$(price()),canShow:r=>r.who==="gate"&&!!P.D.hunt&&P.D.book!=="you",onSelect:r=>{const D=P.D,n=price();if((g.cash||0)<n){say(r.ped,"You don't have enough on you.");return;}if(C.city&&C.city.spend?!C.city.spend(n):!((g.cash-=n)>=0))return;D.hunt=null;D.owed=0;D.guard=null;P.life.shownOut=0;clear();say(r.ped,"Okay. He says you're even.");save();}},
        {id:"renner-envelope",slot:"e",prio:12,label:()=>"Collect money",canShow:r=>r.who==="bar",onSelect:r=>{const D=P.D,q=D.squeeze;q.n++;q.next=day()+7;if(q.n>=3){D.squeeze=null;hunt(4);say(r.ped,"I'm so sorry. They made me tell them you'd be here.");const p=C.player.pos;H.cool=0;if(!come(townAt(p.x,p.z),p)){H.cool=1;}H.seen=0;H.ask=0;}else{pay(1800);say(r.ped,q.n===1?"Somebody left this envelope for you. I don't want to know what it is.":"Here's another one. The guys who dropped it off were asking what you look like.");}save();}},
        {id:"renner-law",slot:"e",prio:12,label:()=>"Hand in ledger",canShow:r=>r.who==="law"&&P.D.book==="you",onSelect:()=>{F.rennerLaw();if(F.quillBook)F.quillBook(null);}},
      ]});
  }
  // the ledger goes to Rivergate's marshal (at her door, or into her hand: marshal.js)
  F.rennerLaw=how=>{const D=P.D,boat=how==="boat";if(!boat)D.book="law";D.gone={why:"law",day:day()};D.hunt=null;D.squeeze=null;D.guard=null;clear();if(P.life.man&&!P.life.man.dead&&C.cityUnpostNpc&&(!C.leave||C.leave.unseen(P.life.man.pos)))C.cityUnpostNpc(P.life.man);if(!boat)pay(6000);note(boat?"Two people on the south coast were arrested overnight, and one of them's a cop. The marshal in Rivergate wants to talk to you.":"\"Voss is in here too? Son of a bitch.\" By that night two people on the south coast are under arrest, and one of them's a cop.",7);save();};
  const price=()=>Math.max(1500,Math.min(60000,Math.round((P.D.owed||2000)*1.5/100)*100));
  let acc=0,last=-1;
  if(C.onUpdate)C.onUpdate(41.895,dt=>{
    if((acc+=dt||0)<.5)return;const t=acc;acc=0;const D=P.D;if(!D||!P.life||!C.player||g.mode&&g.mode!=="city")return;wire();const d=day();
    if(d!==last){last=d;const ev=F.rennerNext(D,d);if(ev.includes("heir")){P.life.dead=false;P.life.man=null;note("Word from Southport: Marek Holub has moved into Renner's house.",4);}
      // a shop that has begun to pay you instead: he lets it pass once
      if(P.lost&&P.lost.length&&!D.gone){D.short=(D.short||0)+1;if(D.short===2&&!D.hunt){hunt(2);D.talk={day:d,what:"cash"};}}else D.short=0;if(ev.length)save();}
    seek(t);talk();
  });
})(window.CBZ);

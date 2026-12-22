/* Casimir Renner and his house: who is where, at what hour.

   He is 58. He moves freight at Southport, and he takes his share of every bar and
   pawnbroker on the coast. His days are regular; whoever watches the house for one
   knows them. Out at one with half his men, back at five. The kitchen is let in at
   half past ten. The staff leave at nine, the dogs come out at ten. On two nights a
   week he has people in till two, and the dogs stay locked up.

     F.rennerDay(hour, weekday)  the whole timetable, as a value (0 Monday)
     F.rennerLife(S)             people, dogs, the bays (estate_south.js calls it once)
   The people outside are posts (city/citystaff.js), the ones inside belong to the
   room they stand in (city/fitout.js): real bodies, made when you come near, kept
   only while somebody is there to see them.                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,PEOPLE={renner:["Casimir Renner","m"],keeper:["Edda Marsh","f"],cook:["Tobias Kern","m"],maid:["Lene Vogt","f"],driver:["Marek Holub","m"],clerk:["Philippa Crane","f"],gardener:["Old Sorley","m"],marshal:["Harbour Marshal Voss","m"]};
  F.rennerDay=(h,wd)=>{
    const n=h<6?h+24:h,party=wd===4||wd===5,away=n>=13&&n<17,late=party?26.5:21;
    return {n,party:party&&n>=20&&n<26,partyNight:party,away,
      he:n<8?"bed":n<9.5?"table":n<13?"desk":away?"away":n<20?"lounge":party?(n<26?"party":"bed"):n<21.5?"table":wd===3&&n<24?"cards":n<23.5?"lounge":"bed",
      staff:n>=7&&n<late,cards:wd===3&&n>=21.5&&n<24,night:n>=19||n<7,delivery:n>=10.5&&n<11.3,count:n>=18.5&&n<21,
      dogs:n>=(party?26.5:22)||n<7};
  };
  const wd=()=>((C.dayCount?C.dayCount()|0:0)+1)%7,hour=()=>C.cityHour?C.cityHour():12;
  P.now=()=>F.rennerDay(hour(),wd());
  /* ---- the posts outside: [id, x, z, face, when, what]. A round is a list of points
     walked in turn; between two of them nothing stands in the way. */
  const E=Math.PI/2,W=-Math.PI/2,more=()=>!!(P.D&&P.D.guard!=null&&!P.D.gone);
  P.posts=[
    ["gate",53.4,-24.4,E,()=>true,{kind:"checkpoint",arm:"SMG"}],
    ["door",-20.3,-1.6,E,d=>!d.away,{kind:"guard",arm:"Pistol"}],
    ["landing",-70.8,37.4,W,d=>d.night,{kind:"watch",arm:"Shotgun"}],
    ["salon",-24.6,17.4,Math.PI,d=>d.party,{kind:"guard",arm:"Pistol"}],
    ["bays",3,43.6,Math.PI,d=>!d.away&&d.n>=17||d.night,{kind:"watch",arm:"Pistol"}],
    ["roundN",26,-36,0,()=>true,{kind:"guard",arm:"SMG",leash:70,round:[[34,-37],[4,-48],[-26,-50],[-62,-47],[-66.6,-30],[-62,-47],[-26,-50],[4,-48]]}],
    ["roundS",28,30,0,d=>!d.away,{kind:"guard",arm:"SMG",leash:70,round:[[31,29],[31,-6],[27.5,-22],[31,-6],[31,29],[2,29],[-4,41],[-46,44],[-66,49],[-46,44],[-4,41],[2,29]]}],
    // twice the men, for as long as he expects you back (renner_after.js)
    ["gate2",53.4,-35.8,E,()=>more(),{kind:"checkpoint",arm:"Carbine"}],
    ["kitchen",-17.4,-53.4,Math.PI,()=>more(),{kind:"guard",arm:"Shotgun"}],
    ["quay",-70.6,8,W,()=>more(),{kind:"watch",arm:"SMG"}],
    ["wall",31.6,-53.4,W,()=>more(),{kind:"guard",arm:"Shotgun"}],
  ];
  P.hands=[
    ["gardener",-24,-50.2,.4,d=>d.staff&&d.n<17,"gardener","farmer"],
    ["driver",8,46.6,Math.PI*.9,d=>!d.away&&d.staff&&d.n<20&&!(P.D&&P.D.heir),"driver","driver"],
  ];
  /* ---- inside: the seat or spot a room offers (estate_rooms.js) -> who has it, when */
  const man=(job,when)=>({job,when,outfit:"security",arm:"Pistol"}),he=k=>[{who:"renner",when:d=>d.he===k,outfit:k==="party"?"tuxedo":k==="bed"?"street":"suit"}];
  P.inside={
    "den:desk":he("desk"),"lounge:sofa":he("lounge"),"dining16:head":he("table"),"cards:head":he("cards"),"master:bed":he("bed"),"party:bar":he("party"),
    "cards:1":[{who:"marshal",job:"harbour marshal",outfit:"mariner",when:d=>d.cards&&!(P.D&&P.D.book==="law")}],
    "cards:3":[{job:"shipbroker",outfit:"suit",when:d=>d.cards}],
    "party:barman":[{job:"barman",outfit:"waiter",when:d=>d.party}],
    "kitchen:island":[{who:"cook",job:"cook",outfit:"chef",when:d=>d.staff&&d.n<21}],
    "hall:stand":[{who:"keeper",job:"housekeeper",outfit:"waiter",when:d=>d.staff}],
    "staffroom:seat":[{who:"maid",job:"maid",outfit:"waiter",when:d=>d.staff&&d.he!=="table"}],
    "dining16:stand":[{who:"maid",job:"maid",outfit:"waiter",when:d=>d.he==="table"}],
    "guards:screens":[man("watchman",()=>true)],
    "guards:table0":[man("off shift",d=>!d.away&&(!d.night||d.n>=23||d.n<7))],
    "guards:table1":[man("off shift",d=>!d.away&&d.n>=8)],
    "guards:sofa":[man("off shift",d=>d.night&&d.n<23)],
    "count:stool":[{who:"clerk",job:"bookkeeper",outfit:"office",when:d=>d.count}],
    "count:stand":[man("watchman",d=>d.count)],
  };
  const guard=(ped,q,o)=>{ped._renner=1;ped._rennerPost=q;ped.ammo=60;if(C.cityPostStand)C.cityPostStand(ped,{x:q.x,z:q.z,face:q.face,kind:o.kind||"guard",relaxed:true,job:"Renner's man",tag:"renner:"+o.id,minStars:9,leash:o.leash,threat:(a,r)=>P.threat?P.threat(a,r):null});};
  const looks=(w,x)=>Object.assign({kind:"security",faction:"renner",archetype:"security",behavior:"defensive",reactivity:.8,outfit:"security",aggr:.62,armed:true,weapon:w,wealth:.45,hp:130},x);
  F.rennerLife=S=>{
    const X=P.x,Z=P.z,life=P.life={S,man:null,dead:false,dogs:[],loose:null,rounds:[]};
    if(C.cityStaffPost&&C.cityStaffVenue){
      C.cityStaffVenue("renner",{stations:P.posts.length+P.hands.length,note:"the men at Renner's gate and walls"});
      const live=f=>()=>!!f(P.now());
      P.posts.forEach(([id,x,z,face,when,o])=>{const q={x:X+x,z:Z+z,face};C.cityStaffPost({venue:"renner",id:"renner:"+id,x:q.x,z:q.z,face,near:150,far:240,job:"Renner's man",alive:live(when),opts:looks(o.arm,{pin:false}),after:p=>{guard(p,q,Object.assign({id},o));if(id==="gate")life.gateman=p;if(o.round){life.rounds=life.rounds.filter(r=>r.id!==id);life.rounds.push({id,p,o,k:0,wait:0});}}});});
      P.hands.forEach(([who,x,z,face,when,job,outfit])=>C.cityStaffPost({venue:"renner",id:"renner:"+who,x:X+x,z:Z+z,face,near:140,far:230,job,archetype:"laborer",alive:live(when),opts:F.same("renner:"+who,{name:PEOPLE[who][0],gender:PEOPLE[who][1],age:who==="gardener"?70:36,outfit,wealth:.35,aggr:.12}),after:p=>{F.part(p);p._rennerStaff=who;if(who==="driver")life.driver=p;}}));
    }
    if(P.party)P.party(S);
    // the rooms ask who sits here
    for(const n in S.shells)S.shells[n].people=(k,r,tag,spot)=>{
      for(const q of P.inside[r.type+":"+tag]||[]){const him=q.who==="renner",w=him&&P.owner?P.owner():PEOPLE[q.who],arms=!!q.arm;
        k.B.person({x:spot.x,z:spot.z,face:spot.face||0,seat:spot.seat||null,bed:spot.bed||null,pose:q.pose||null,job:q.job||"freight",when:()=>!(him&&life.dead)&&!!q.when(P.now())&&(!q.who||!F.body||F.body.may("renner:"+q.who,r.type+":"+tag)),
          opts:(o=>w?F.same("renner:"+q.who+(him&&P.D&&P.D.heir?":heir":""),o):o)(Object.assign(arms?looks(q.arm,{}):{wealth:him?1:.4,aggr:him?.3:.1,outfit:q.outfit},w?{name:w[0],gender:w[1],age:him?(P.D&&P.D.heir?36:58):{keeper:55,clerk:44,marshal:51}[q.who]}:q.gender?{gender:q.gender}:{},him?{hp:120}:{},spot.up?{floorY:k.plan.tops[0]+spot.up}:{})),
          after:p=>{if(q.who&&F.body)F.body.mark("renner:"+q.who,r.type+":"+tag,p);if(him){life.man=p;p._rennerHimself=true;}else if(arms){p._renner=1;p.ammo=40;}else p._rennerStaff=q.who||q.job;}});}
    };
    // whose lamps are on: his own rooms while he is up or the house is at work, the salon on its nights, the lodge always
    const lit={house:d=>d.staff&&d.n>=17||d.he!=="bed"&&d.he!=="away",salon:d=>d.party,lodge:()=>true};
    for(const n in lit)if(S.shells[n])S.shells[n].lit=()=>lit[n](P.now());
    if(C.onUpdate)C.onUpdate(41.9,tick);
  };
  let acc=0;
  function tick(dt){
    const L=P.life;if(!L||!C.player||C.game&&C.game.mode&&C.game.mode!=="city")return;acc+=dt||0;if(acc<.25)return;const t=acc;acc=0;
    const p=C.player.pos,far=Math.max(Math.abs(p.x-P.x),Math.abs(p.z-P.z));
    if(far>260)return;
    const d=P.now();if(L.man&&L.man.dead&&!L.dead){L.dead=true;if(P.killed)P.killed(L.man);}
    // the rounds: on to the next point when he has stood at this one
    for(const r of L.rounds){const b=r.p,q=b&&b._post;if(!q||b.dead||b.rage||q.left||b._ladder)continue;const R=r.o.round,to=P.sendTo&&P.sendTo(L,r),g=to?[to.x-P.x,to.z-P.z]:R[r.k%R.length];q.x=P.x+g[0];q.z=P.z+g[1];if(Math.hypot(b.pos.x-q.x,b.pos.z-q.z)<2.5){const n=R[(r.k+1)%R.length],l=Math.hypot(n[0]-g[0],n[1]-g[1])||1;q.fx=(n[0]-g[0])/l;q.fz=(n[1]-g[1])/l;r.wait+=t;if(r.wait>2.5+3*(C.hash01?C.hash01(r.k,g[0],0x71):.5)){r.k++;r.wait=0;}}}
    if(far<150)dogs(L,d);
    if(P.watch)P.watch(L,d,t);
  }
  // ---- four dogs: in their runs by day, in the grounds at night with the runs standing open
  function dogs(L,d){
    const S=L.S;if(!C.citySpawnDog||!S.pens)return;
    if(L.dogs.length<S.pens.length){const i=L.dogs.length,n=S.pens[i],a=i*1.7,x=d.dogs?P.x-4+Math.cos(a)*26:n.x,z=d.dogs?P.z+Math.sin(a)*26:n.z;if(C.npcMintSafe&&!C.npcMintSafe(x,z,6))return;L.dogs.push(C.citySpawnDog({x,z,role:"guard",breed:i%2?"mastiff":"shepherd",seed:4100+i,home:{x:n.x,z:n.z},homeRadius:1.8,gang:"renner"})||{dead:true});L.loose=null;return;}
    const loose=d.dogs||L.alarm>0,mine=!!(L.pass&&/hand|friend/.test(L.pass.kind)&&!(L.alarm>0));if(L.trusted!==mine){L.trusted=mine;for(const q of L.dogs)if(q&&!q.dead)q.trust=mine?1:0;}                   // (they know who brings them their meat)
    if(L.loose===loose)return;L.loose=loose;
    S.pens.forEach((n,i)=>{const q=L.dogs[i];n.gate.rotation.y=loose?-1.9:0;n.gate.updateMatrixWorld(true);if(n.live===loose){n.live=!loose;if(loose){if(C.colliderRemove)C.colliderRemove(n.col);}else if(C.colliderAdd)C.colliderAdd(n.col);}if(q&&!q.dead){q.home=loose?{x:P.x-8,z:P.z}:{x:n.x,z:n.z};q.homeRadius=loose?50:1.8;L.trusted=null;}});
  }
})(window.CBZ);

/* Her nephew wants her dead. (Vane Rock)

   Julian Vane sits in THE DIPSTICK in Westhaven from noon till late. He is her only relation, and the house is worth
   more than the town. "My aunt. I want her dead. $15,000." Accept, Reject.
     done         he pays, and the house stands on the phone's market
     warn her     she wants him instead, and she has more money
     neither      nothing happens. She is eighty-one                                                               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,D=P.D,g=C.game||{},PRICE=280000,FEE=15000,MORE=20000;Object.assign(D,{job:"",paid:null,told:false,mine:false});       // job: "" | death | him | no
  const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US"),pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  const ear=(p,n)=>{const e=C.cityEar;if(e)n?e.take(p,n):e.drop(p);},hears=p=>{const e=C.cityEar&&C.cityEar.who();return !e||e===p;};
  // ---- the deed
  const lot=()=>P.built&&P.built.shells.house,rec=()=>C.cityZillow&&C.cityZillow.recById?C.cityZillow.recById("vane-house"):null;
  function home(owned){const l=lot(),b=l&&l.building,A=P.built&&P.built.A;if(!b)return null;if(!b.home)b.home={id:"vane-house",name:"Vane House",price:PRICE,tier:5,listed:!owned,owned:!!owned,door:b.door,floorY:0,beds:4,sqft:7800,blurb:"A stone house on its own rock. Causeway, boathouse, light tower."};if(A&&A.homeLots&&!A.homeLots.includes(l))A.homeLots.push(l);return b.home;}
  P.sell=()=>{const l=lot();if(!l)return;l.forSale=true;home(false);const r=rec();if(r){r.marketable=true;r.homeListed=true;r.name="Vane House";r.base=r.value=PRICE;r.address="Vane Rock, by Westhaven";}};
  const mine=()=>{const l=lot();return !!(l&&C.cityOwnsLot&&(()=>{try{return C.cityOwnsLot(l);}catch(e){return false;}})());};

  // a new life: she is alive, the tower is dark, the house is hers (first_hour.js)
  P.anew=()=>{if(F.data)delete F.data.vane;if(!P.base)return;for(const k in D)delete D[k];Object.assign(D,JSON.parse(P.base));if(F.data)F.data.vane=D;const l=lot(),b=l&&l.building,r=rec(),A=P.built&&P.built.A,L=P.life;if(l){l.forSale=false;if(b)b.home=null;if(A&&A.homeLots){const i=A.homeLots.indexOf(l);if(i>=0)A.homeLots.splice(i,1);}}if(r){r.marketable=false;r.homeListed=false;r.ownerId=r.initialOwnerId;if(g.cityRealtyOwned)delete g.cityRealtyOwned[r.id];}if(L){L.heardOn=-1;L.her=null;L.old=0;}asks="";const s=P.built&&P.built.safe;if(s){s.open=false;s._bal=D.safe;}};
  // ---- him
  const bar=()=>{const T=F.towns&&F.towns[3];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE DIPSTICK");};
  let him=null,posted=false,wired=false,asks="";                     // asks: whose question stands there, "him" | "her"
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"vane-julian",kind:"vanejulian",prio:9,
      list:(ctx,px,pz)=>{const o=[];if(him&&!him.dead&&!him._gone&&!him.rage&&Math.hypot(him.pos.x-px,him.pos.z-pz)<4)o.push({who:"julian",ped:him,x:him.pos.x,y:1.2,z:him.pos.z});
        const L=P.life,m=L&&L.her,y=C.player.pos.y||0;if(m&&!m.dead&&!m._gone&&P.now().she!=="bed"&&Math.hypot(m.pos.x-px,m.pos.z-pz)<3.4&&Math.abs((m.pos.y||0)-y)<1.8)o.push({who:"her",ped:m,x:m.pos.x,y:(m.pos.y||0)+1.1,z:m.pos.z});return o.length?o:null;},
      reach:()=>4,dot:()=>-.2,name:r=>r.who==="her"?"Honora Vane":"Julian Vane",
      verbs:[
        {id:"julian-yes",slot:"e",prio:12,label:()=>"Accept",canShow:r=>r.who==="julian"&&asks==="him"&&!D.job,onSelect:r=>{asks="";ear(r.ped,0);D.job="death";save();say(r.ped,"She lives out on Vane Rock. The staff go home at six, so she's alone after that.",4);}},
        {id:"julian-no",slot:"q",prio:11,label:()=>"Reject",canShow:r=>r.who==="julian"&&asks==="him"&&!D.job,onSelect:r=>{asks="";ear(r.ped,0);D.job="no";save();say(r.ped,"Then forget I said anything.",3);}},
        {id:"julian-buy",slot:"e",prio:10,label:()=>"Buy house "+$(price()),canShow:r=>r.who==="julian"&&!!D.gone&&!mine()&&(D.job!=="death"||!!D.paid),onSelect:r=>{const l=lot();P.sell();if(C.cityZillow&&C.cityZillow.buyByLot&&C.cityZillow.buyByLot(l)){D.mine="bought";save();say(r.ped,"It's yours.",2.6);}else say(r.ped,"You don't have enough.",2.6);}},
        {id:"vane-warn",slot:"e",prio:12,label:()=>"Warn her",canShow:r=>r.who==="her"&&D.job==="death"&&!D.told,onSelect:r=>{D.told=true;asks="her";save();ear(r.ped,28);say(r.ped,"My nephew Julian sent you, didn't he? I'll pay you "+$(MORE)+" to kill him instead.",5);}},
        {id:"vane-yes",slot:"e",prio:13,label:()=>"Accept",canShow:r=>r.who==="her"&&asks==="her",onSelect:r=>{asks="";ear(r.ped,0);D.job="him";save();say(r.ped,"You'll find him at the Dipstick, in Westhaven. He's there every night.",4);}},
        {id:"vane-no",slot:"q",prio:12,label:()=>"Reject",canShow:r=>r.who==="her"&&asks==="her",onSelect:r=>{asks="";ear(r.ped,0);D.job="no";save();say(r.ped,"Then get out of my house.",3);}},
      ]});
  }
  const price=()=>{const r=rec();return r&&C.cityZillow.buyPriceOf?C.cityZillow.buyPriceOf("vane-house"):PRICE;};
  // what he wants, once he is near enough; and what is paid, when it is done
  function talk(){
    const p=C.player,near=m=>m&&!m.dead&&!m._gone&&!m.rage&&!(m.ko>0)&&!p.driving&&Math.hypot(m.pos.x-p.pos.x,m.pos.z-p.pos.z)<4.2;
    if(asks==="him"&&!near(him)||asks==="her"&&!near(P.life.her))asks="";
    if(near(him)&&hears(him)&&!asks&&!(g.wanted|0)){
      if(D.gone&&D.gone.why==="killed"&&D.gone.found&&D.job==="death"&&!D.paid){D.paid=day();save();pay(FEE);say(him,$(FEE)+". We're done. Don't ever talk to me again.",4.5);}
      else if(!D.job&&!D.gone){asks="him";ear(him,28);say(him,"I need somebody to kill my aunt. I'll pay you "+$(FEE)+".",5);}
    }
    if(D.job==="him"&&him&&him.dead&&D.hd==null){D.hd=day();save();}
    if(D.job==="him"&&D.hd!=null&&!D.paid&&!D.gone&&day()>D.hd){D.paid=day();save();pay(MORE);if(C.phoneNotify)C.phoneNotify({app:"messages",from:"Honora Vane",text:"I saw the news about Julian. I've sent you the "+$(MORE)+" we agreed on.",priority:2});}
  }
  let acc=0,ready=false;
  if(C.onUpdate)C.onUpdate(41.872,dt=>{
    if((acc+=dt||0)<1)return;acc=0;const L=P.life,p=C.player&&C.player.pos;if(!L||!L.house||!p||g.mode&&g.mode!=="city")return;wire();
    if(!ready){ready=true;if(D.job&&typeof D.job!=="string")D.job="";if(D.mine)home(true);else if(D.gone)P.sell();}talk();                      // (as it was when one stopped playing)
    if(!posted){const l=bar();if(l&&C.interiorDoorPost&&C.cityStaffPost){const at=C.interiorDoorPost(l.building,3.6,-1.9)||C.interiorDoorPost(l.building,3,1.9)||C.interiorDoorPost(l.building,4.6,0);if(at){posted=true;                                                         // (once the bar stands)
      C.cityStaffPost({venue:"vane",id:"vane:julian",x:at.x,z:at.z,face:at.face,near:60,far:120,job:null,archetype:"laborer",alive:()=>{const h=C.cityHour?C.cityHour():12;return h>=12||h<1;},opts:F.same("julian",{name:"Julian Vane",gender:"m",age:41,outfit:"suit",wealth:.4,aggr:.05,occlusion:true}),after:q=>{him=F.part(q);P.julian=q;}});}}}
    if(D.gone&&!D.mine&&(D.gone.why!=="killed"||D.gone.found)&&!(lot()&&lot().forSale))P.sell();
  });
})(window.CBZ);

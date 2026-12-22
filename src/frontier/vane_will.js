/* Julian, and whose house it is in the end. (Vane Rock, step 7)

   Julian Vane, 41, sits in THE DIPSTICK in Westhaven from noon till late. He is her only
   relation and he owes money to Renner. He has two offers for somebody who does not know her:
     frighten her   three nights; she would go into the home in Westhaven. $4,000
     or worse       $15,000. (OFFER: one word takes it out of the game)
   Either way he sells: Vane House stands on the phone's market, and he takes the money.

   Or tell her what he said. She writes to her lawyer in the morning. And if the light burns
   and you have been good to her, there comes a night, a week or so later, when she does not
   wake; and the house is yours, with Ames in it, and the light on the ceiling.

     F.vaneFate(D, day)   what the days bring by themselves: a pure step over what is kept */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const OFFER=true;                                       // the second offer: false, and Julian never makes it
  const P=F.vane,D=P.D,g=C.game||{},PRICE=280000,FEE={fright:4000,death:15000};Object.assign(D,{jul:D.jul||0,job:D.job||null,paid:D.paid||null,told:!!D.told,mine:D.mine||false});
  let last=-1;const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4);},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US"),pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  F.vaneFate=(D,d)=>{
    if(D.gone)return null;
    if(D.job&&D.job.k==="fright"&&D.job.n>=3&&d>D.job.last)return{why:"left",day:d};
    // a week after the light, and well thought of: in her sleep
    if(D.light&&D.kind>=(D.told?5:6)&&d-(D.litOn||0)>=6)return{why:"died",day:d,staff:true};
    return null;
  };
  // ---- the deed
  const lot=()=>P.built&&P.built.shells.house,rec=()=>C.cityZillow&&C.cityZillow.recById?C.cityZillow.recById("vane-house"):null;
  function home(owned){const l=lot(),b=l&&l.building,A=P.built&&P.built.A;if(!b)return null;if(!b.home)b.home={id:"vane-house",name:"Vane House",price:PRICE,tier:5,listed:!owned,owned:!!owned,door:b.door,floorY:0,beds:4,sqft:7800,blurb:"A stone house on its own rock. Causeway, boathouse, light tower."};if(A&&A.homeLots&&!A.homeLots.includes(l))A.homeLots.push(l);return b.home;}
  P.sell=()=>{const l=lot();if(!l)return;l.forSale=true;home(false);const r=rec();if(r){r.marketable=true;r.homeListed=true;r.name="Vane House";r.base=r.value=PRICE;r.address="Vane Rock, by Westhaven";}};
  P.give=()=>{const l=lot();if(!l)return;l.forSale=true;const h=home(true);h.owned=true;h.listed=false;const r=rec();if(r){r.name="Vane House";r.base=r.value=PRICE;r.ownerId="player";r.boughtAt=0;(g.cityRealtyOwned=g.cityRealtyOwned||{})[r.id]=true;}D.mine="left";save();};
  const mine=()=>{const l=lot();return !!(l&&C.cityOwnsLot&&(()=>{try{return C.cityOwnsLot(l);}catch(e){return false;}})());};

  // a new life: she is alive, the tower is dark, the house is hers (first_hour.js)
  P.anew=()=>{if(F.data)delete F.data.vane;if(!P.base)return;for(const k in D)delete D[k];Object.assign(D,JSON.parse(P.base));if(F.data)F.data.vane=D;const l=lot(),b=l&&l.building,r=rec(),A=P.built&&P.built.A,L=P.life;if(l){l.forSale=false;if(b)b.home=null;if(A&&A.homeLots){const i=A.homeLots.indexOf(l);if(i>=0)A.homeLots.splice(i,1);}}if(r){r.marketable=false;r.homeListed=false;r.ownerId=r.initialOwnerId;if(g.cityRealtyOwned)delete g.cityRealtyOwned[r.id];}if(L){L.ask=null;L.abed=-1;L.her=null;L.old=0;}last=-1;const s=P.built&&P.built.safe;if(s){s.open=false;s._bal=D.safe;}};
  // ---- him
  const bar=()=>{const T=F.towns&&F.towns[3];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE DIPSTICK");};
  let him=null,posted=false,wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"vane-julian",kind:"vanejulian",prio:9,
      list:(ctx,px,pz)=>{const o=[];if(him&&!him.dead&&!him._gone&&!him.rage&&Math.hypot(him.pos.x-px,him.pos.z-pz)<4)o.push({who:"julian",ped:him,x:him.pos.x,y:1.2,z:him.pos.z});
        const L=P.life,m=L&&L.her,y=C.player.pos.y||0;if(m&&!m.dead&&!m._gone&&P.now().she!=="bed"&&Math.hypot(m.pos.x-px,m.pos.z-pz)<3.4&&Math.abs((m.pos.y||0)-y)<1.8)o.push({who:"her",ped:m,x:m.pos.x,y:(m.pos.y||0)+1.1,z:m.pos.z});return o.length?o:null;},
      reach:()=>4,dot:()=>-.2,name:r=>r.who==="her"?"Honora Vane":"Julian Vane",
      verbs:[
        {id:"julian-hello",slot:"e",prio:11,label:()=>"You're her nephew?",canShow:r=>r.who==="julian"&&D.jul===0,onSelect:r=>{D.jul=1;save();say(r.ped,D.gone?"I was. Buy me something.":"The only one. She sits on a rock worth more than this town and dines with a dead man. And I owe a man in Southport who keeps dogs.",6);}},
        {id:"julian-fright",slot:"e",prio:11,bad:true,label:()=>"And if she were frightened? "+$(FEE.fright),canShow:r=>r.who==="julian"&&D.jul===1&&!D.job&&!D.gone,onSelect:r=>{D.job={k:"fright",n:0,last:-1};save();say(r.ped,"Three nights. She walks at three, you know. A voice would do it. There is a nice home in Westhaven, with a view of a car park.",6);}},
        {id:"julian-worse",slot:"q",prio:10,bad:true,label:()=>"What if she fell? "+$(FEE.death),canShow:r=>OFFER&&r.who==="julian"&&D.jul===1&&!D.gone&&(!D.job||D.job.k!=="death"),onSelect:r=>{D.job={k:"death"};save();say(r.ped,"I did not say that. ... It is a steep stair. I did not say that either.",5);}},
        {id:"julian-pay",slot:"e",prio:13,label:()=>D.gone&&D.gone.why==="killed"?"It's done":"She's gone",canShow:r=>r.who==="julian"&&!!D.gone&&!!D.job&&!D.paid&&(D.gone.why==="killed"&&(D.gone.found||0)>0||D.gone.why==="left"),onSelect:r=>{const n=D.gone.why==="killed"?(D.job.k==="death"?FEE.death:0):FEE.fright;D.paid=day();save();if(n)pay(n);say(r.ped,D.gone.why==="killed"?(n?"Take it. Take it and never sit at my table again.":"I said frightened. I said FRIGHTENED! Get away from me."):"She took the photographs and left the piano. Here.",5.5);}},
        {id:"julian-buy",slot:"e",prio:12,label:()=>"I'll take the house. "+$(price()),canShow:r=>r.who==="julian"&&!!D.gone&&D.gone.why!=="died"&&!mine()&&(!D.job||!!D.paid),onSelect:r=>{const l=lot();P.sell();const ok=C.cityZillow&&C.cityZillow.buyByLot?C.cityZillow.buyByLot(l):false;if(ok){D.mine="bought";save();say(r.ped,"Yours, then. Mind the tide. I never could.");}else say(r.ped,"That is not enough. Not nearly.");}},
        {id:"vane-warn",slot:"e",prio:12,label:()=>"Your nephew wants you gone",canShow:r=>r.who==="her"&&D.jul>=1&&!D.told&&!D.gone&&!(P.life.ask&&!P.life.ask.done),onSelect:r=>{D.told=true;D.kind+=1;if(D.job)D.job=null;save();say(r.ped,"Julian was always a hungry child. ... I shall write to Mr Pell in the morning.",5.5);}},
        {id:"vane-fright",slot:"q",prio:14,bad:true,label:()=>"Get out of this house, old woman",canShow:r=>r.who==="her"&&!!D.job&&D.job.k==="fright"&&P.now().alone&&D.job.last!==day(),onSelect:r=>{const j=D.job;j.n++;j.last=day();D.heard=true;D.kind=Math.max(0,D.kind-2);const a=P.life.ask;if(a)a.done=true,a.leave=2;save();say(r.ped,["Edmund? You never spoke to me so.","I know you are not he. I know it. Go away!","Yes. Yes. I will go. In the morning I will go."][Math.min(2,j.n-1)],5.5);}},
      ]});
  }
  const price=()=>{const r=rec();return r&&C.cityZillow.buyPriceOf?C.cityZillow.buyPriceOf("vane-house"):PRICE;};
  let acc=0,ready=false;
  if(C.onUpdate)C.onUpdate(41.872,dt=>{
    if((acc+=dt||0)<1)return;acc=0;const L=P.life,p=C.player&&C.player.pos;if(!L||!L.house||!p||g.mode&&g.mode!=="city")return;wire();
    if(!ready){ready=true;if(D.mine==="left")P.give();else if(D.gone&&D.gone.why!=="died")P.sell();else if(D.mine)home(true);}                      // (as it was when one stopped playing)
    if(!posted){const l=bar();if(l&&C.interiorDoorPost&&C.cityStaffPost){const at=C.interiorDoorPost(l.building,3.6,-1.9)||C.interiorDoorPost(l.building,3,1.9)||C.interiorDoorPost(l.building,4.6,0);if(at){posted=true;                                                         // (once the bar stands)
      C.cityStaffPost({venue:"vane",id:"vane:julian",x:at.x,z:at.z,face:at.face,near:60,far:120,job:null,archetype:"laborer",alive:()=>{const h=C.cityHour?C.cityHour():12;return(h>=12||h<1)&&D.mine!=="left";},opts:F.same("julian",{name:"Julian Vane",gender:"m",age:41,outfit:"suit",wealth:.4,aggr:.05,occlusion:true}),after:q=>{him=F.part(q);P.julian=q;}});}}}
    const h=C.cityHour?C.cityHour():12,d=day();
    // at half past six in the morning, whatever the night has brought
    if(h>=6.5&&h<18&&last!==d){last=d;const f=F.vaneFate(D,d);if(f){D.gone=f;save();
      if(f.why==="died"){P.give();note("Honora Vane did not wake this morning. The light was on her ceiling. Her lawyer has a letter: the house is for the one who lit it.",9);if(C.city&&C.city.big)C.city.big("VANE HOUSE IS YOURS");}
      else{P.sell();note("Honora Vane has moved into the home at Westhaven. Vane House is for sale.",6);}}
      else if(D.gone&&D.gone.why==="killed"&&D.gone.found&&!(lot()&&lot().forSale))P.sell();}
  });
})(window.CBZ);

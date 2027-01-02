/* What he wants done. (Renner's)

   Marek Holub drives him to town at one and drinks a coffee at THE HIRING HALL until five; evenings he is at the bays.
   Whoever comes near him hears it, one thing at a time. Accept, Reject:

     the van      it stands by the port road with something in it. To the ring at the house. $900. (Sell it, or let a day
                  go by, and you have stolen it from him.) There is a grey car to come back with. (Keep it, and he asks.)
     the debt     one of his bars has not paid. A fifth of what you get is yours. (Or keep it all.)

   After the first the gate opens for you, the dogs know you and nobody asks what you want in the yard; the study and the
   counting room stay shut. After the fourth he asks you in on a Thursday. All of it ends the evening he misses something
   and it was you.

     F.rennerJob(done, day)   which is next: a pure choice                               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,g=C.game||{},SOUTH=12;
  const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4);},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US"),
    pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  F.rennerJob=(done,d)=>done%2===0?"van":"envelope";
  // where it stands: at the kerb where the port road ends, clear of the houses (and seventeen metres short of the power pole:
  // it stood with its nose to that, and whoever drove off drove into it)
  P.vanAt=()=>{const q=F.places[SOUTH];return{x:q[1]+7.8,z:q[2]+111,face:Math.PI};};
  const hall=()=>{const T=F.towns&&F.towns[SOUTH];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="THE HIRING HALL");};
  const goto=(x,z,label)=>{const M=C.fullMap;if(M&&M.setWaypoint){try{M.setWaypoint(x,z,label,{exact:true});}catch(e){}}};
  const W=P.work={van:null,marek:null,grey:null};
  // what nobody is to look at: rifles, and what goes in them. It is worth more than he pays
  const LOAD=["rifles","rifles","ammo","rifles","ammo","rifles"],inIt=c=>C.loads?C.loads.inCar(c).filter(b=>b.goods.of==="renner").length:0;
  function stow(c){const X=C.loads;W.had=0;if(!X)return;for(const id of LOAD){const b=X.put(c.pos.x,.6,c.pos.z,{id,of:"renner"});if(!b)break;if(!X.hand(b,c,X.place(c),0)){X.gone(b);break;}W.had++;}}
  // he is wronged: whatever you were to him, you are not
  P.wronged=(why)=>{const D=P.D;D.work=null;D.trust=0;if(P.life)P.life.pass=null;D.owed=(D.owed||0)+(why==="van"?9000:3000);D.hunt={until:day()+3,sent:0};D.talk={day:day(),what:why==="van"?"cars":"cash"};save();};
  // what he would say now: { kind, shop, town, x, z }
  P.offer=()=>{
    const D=P.D,kind=F.rennerJob(D.done||0,day());if(kind==="van"){const a=P.vanAt();return{kind,x:a.x,z:a.z};}
    const L=(P.shops?P.shops():[]).filter(l=>l.building.name!=="THE HIRING HALL"),l=L[Math.floor((C.hash01?C.hash01(day(),D.done||0,0x91):.5)*L.length)];if(!l)return null;const d=l.building.door;return{kind,shop:l.building.name,town:l.town||"",x:d?d.x:l.cx,z:d?d.z:l.cz};
  };
  P.start=o=>{
    const w=P.D.work={kind:o.kind,day:day(),got:0};if(o.kind==="van")W.van=null;else{w.shop=o.shop;w.town=o.town;}goto(o.x,o.z,o.kind==="van"?"The van":o.shop);
    save();return w;
  };
  // the grey car: it stands in the court when you come with the van, and it is yours as far as the hall
  const GREY=[25.5,9,Math.PI];
  function grey(D,p){
    const c=W.grey;if(!D.lift){return;}if(!c||c._scrapped){D.lift=null;W.grey=null;save();return;}
    const gx=P.x+P.wall.x1,gz=P.z+P.gate.z;if(c.player&&Math.hypot(c.pos.x-gx,c.pos.z-gz)<26)P.openGate(6);
    const l=hall(),d=l&&l.building.door;if(d&&!c.player&&Math.hypot(c.pos.x-d.x,c.pos.z-d.z)<45){c.owned=false;c.stolen=false;c._persist=false;D.lift=null;W.grey=null;save();return;}
    if(c.dead||c.exploded||c._sold||day()>D.lift.day&&P.now().n>9){const at=Math.hypot(c.pos.x-P.x,c.pos.z-P.z)<70;D.lift=null;W.grey=null;c.owned=false;if(at)return save();c.stolen=true;P.wronged("cash");note("Marek Holub wants to know where the gray car is.",3.4);}
  }
  P.finish=(n)=>{const D=P.D;D.work=null;D.done=(D.done||0)+1;D.trust=(D.trust||0)+1;D.last=day();pay(n);save();};
  // what the keeper of that bar has in the drawer: half of it, he keeps the rest and says so
  P.ask=l=>{const D=P.D;let n=0;try{n=C.cityTill&&C.cityTill.take?C.cityTill.take(l,{frac:.5,by:"renner"}).taken||0:0;}catch(e){}D.work.got=n||0;D.work.asked=true;save();return n;};
  // the pass a man of his has: the yard always; the cards on a Thursday once he trusts you
  // (and whoever brings the van is let through with it, the first time too: they asked him who had let him in)
  P.standing=(D,d)=>D&&D.work&&D.work.kind==="van"&&D.work.in&&!D.gone&&!D.hunt?"hand":!D||D.gone||D.hunt||!(D.trust>0)?null:D.trust>=4&&d.cards?"friend":"hand";

  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"renner-work",kind:"rennerwork",prio:9,
      list:(ctx,px,pz)=>{const D=P.D,o=[];if(!D||D.gone)return null;const m=marek();if(m&&Math.hypot(m.pos.x-px,m.pos.z-pz)<4.6)o.push({who:"marek",ped:m,x:m.pos.x,y:1.2,z:m.pos.z});
        const w=D.work;if(w&&w.kind==="envelope"&&!w.asked)for(const l of P.shops?P.shops():[])if(l.building.name===w.shop){const v=l.building.vendor;if(v&&!v.dead&&Math.hypot(v.pos.x-px,v.pos.z-pz)<4.6)o.push({who:"keeper",lot:l,ped:v,x:v.pos.x,y:1.2,z:v.pos.z});}return o.length?o:null;},
      reach:()=>4.6,dot:()=>-.3,name:r=>r.who==="marek"?"Marek Holub":"The keeper",
      verbs:[
        {id:"renner-yes",slot:"e",prio:13,label:()=>"Accept",canShow:r=>r.who==="marek"&&!!asks&&!P.D.work,onSelect:r=>{const o=asks;asks=null;ear(r.ped,0);P.start(o);say(r.ped,o.kind==="van"?"Get it done today. And don't look in the back.":"Bring the money straight to me.",3.4);}},
        {id:"renner-no",slot:"q",prio:12,label:()=>"Reject",canShow:r=>r.who==="marek"&&!!asks&&!P.D.work,onSelect:r=>{asks=null;ear(r.ped,0);P.D.no=day();save();say(r.ped,"Then get out of my face.",2.6);}},
        {id:"renner-paid",slot:"e",prio:12,label:()=>"Pay "+$(P.D.work.got),canShow:r=>r.who==="marek"&&!!P.D.work&&P.D.work.kind==="envelope"&&P.D.work.asked,onSelect:r=>{const D=P.D,n=D.work.got;if((g.cash||0)<n){say(r.ped,"You don't have it on you. Where is it?");return;}if(n>0&&!(C.city&&C.city.spend?C.city.spend(n):((g.cash-=n)>=0)))return;D.cash+=n;P.finish(Math.max(250,Math.round(n*.2)));say(r.ped,D.trust===1?"Good. I'll tell the guys at the gate to let you in from now on.":"Good.");}},
        {id:"renner-askfor",slot:"e",prio:12,label:()=>"Demand money",canShow:r=>r.who==="keeper",onSelect:r=>{const n=P.ask(r.lot);if(n>0){pay(n);say(r.ped,"That's half of everything I've got. "+$(n)+".");}else say(r.ped,"I don't have it! Look in the register, it's empty!");}},
      ]});
  }
  const cap=s=>String(s||"").replace(/^THE /,"").toLowerCase().replace(/(^|[\s-])[a-z]/g,c=>c.toUpperCase());
  const marek=()=>{for(const m of [W.marek,P.life&&P.life.driver])if(m&&!m.dead&&!m._gone&&m.pos&&!m.rage&&!(m.ko>0))return m;return null;};
  P.marek=marek;
  // he says what he wants to whoever comes near him, once: nobody has to ask
  let asks=null,nerve=-1;const ear=(p,n)=>{const e=C.cityEar;if(e)n?e.take(p,n):e.drop(p);},hears=p=>{const e=C.cityEar&&C.cityEar.who();return !e||e===p;};
  function wants(D,p){
    const m=marek(),near=m&&!C.player.driving&&Math.hypot(m.pos.x-p.x,m.pos.z-p.z)<4.2;if(!near){asks=null;return;}if(asks||D.work||D.gone||D.no===day()||D.cold>day()||(g.wanted|0)>0||!hears(m))return;
    if(D.hunt){if(nerve!==day()){nerve=day();say(m,"You've got some nerve showing up here.");if(P.hunters)P.hunters.cool=0;}return;}
    const o=P.offer();if(!o)return;asks=o;ear(m,28);say(m,o.kind==="van"?"There's a white van parked on the port road. Drive it up to the house and I'll give you $900.":"The "+cap(o.shop)+" hasn't paid this week. Go get the money and you can keep twenty percent.",5);
  }
  let acc=0,posted=false;
  if(C.onUpdate)C.onUpdate(41.898,dt=>{
    if((acc+=dt||0)<.5)return;acc=0;const D=P.D,p=C.player&&C.player.pos;if(!D||!p||!P.life||g.mode&&g.mode!=="city")return;wire();grey(D,p);wants(D,p);
    // his table at the hiring hall, from one to five
    if(!posted){const l=hall();if(l&&C.interiorDoorPost&&C.cityStaffPost){const at=C.interiorDoorPost(l.building,4,1.8)||C.interiorDoorPost(l.building,3.2,-1.8)||C.interiorDoorPost(l.building,5,0);if(at){posted=true;                                                        // (once the hall stands: asked for before, there was no room yet and he was never there)
      C.cityStaffPost({venue:"renner",id:"renner:marek-town",x:at.x,z:at.z,face:at.face,near:60,far:120,job:"driver",archetype:"laborer",alive:()=>{const d=P.now();return d.n>=13&&d.n<17&&!D.gone&&!D.heir;},opts:F.same("renner:driver",{name:"Marek Holub",gender:"m",age:36,outfit:"driver",wealth:.35,aggr:.12,occlusion:true}),after:q=>{W.marek=F.part(q);q._rennerStaff="driver";}});}}}
    const d=P.now(),s=P.standing(D,d),L=P.life;if(s&&!(L.pass&&L.pass.kind==="guest"))L.pass={kind:s};else if(!s&&L.pass&&(L.pass.kind==="hand"||L.pass.kind==="friend"))L.pass=null;
    const w=D.work;if(!w)return;
    if(day()-w.day>=(w.kind==="van"?1:2)&&d.n>9&&d.n<24){if(w.kind==="envelope"&&!w.asked){D.work=null;save();return;}P.wronged(w.kind==="van"?"van":"cash");if(w.kind==="van"&&W.van){W.van.owned=false;W.van.stolen=true;W.van=null;}note("You took too long. Marek Holub's given up on you.",3.4);return;}
    if(w.kind!=="van")return;const a=P.vanAt(),c=W.van;
    if(!c){if(Math.hypot(p.x-a.x,p.z-a.z)<(C.sight?C.sight().far+60:170)&&C.cityAddParkedCar&&C.unseen({x:a.x,z:a.z,r:3,waited:W.wait=(W.wait||0)+.5}))W.van=C.cityAddParkedCar(a.x,a.z,a.face,{modelName:"Bison Hauler",color:0xe9e7e0,force:true})||null;if(W.van){W.van.owned=true;W.van.stolen=false;W.van._persist=true;stow(W.van);}return;}      // (he was told to take it: no theft)
    if(c._sold||c._scrapped||c.dead||c.exploded){W.van=null;P.wronged("van");return;}
    if(c.player&&!w.in){w.in=true;goto(P.x+P.wall.x1+12,P.z+P.gate.z,"Renner's");P.openGate&&P.openGate(4);}
    if(w.in&&!W.grey&&!D.lift&&C.cityAddParkedCar&&Math.hypot(p.x-P.x,p.z-P.z)>150&&C.unseen({x:P.x+GREY[0],z:P.z+GREY[1],r:3,waited:W.wait=(W.wait||0)+.5})){const q=W.grey=C.cityAddParkedCar(P.x+GREY[0],P.z+GREY[1],GREY[2],{modelName:"Bison Vista",color:0x7d8286,force:true})||null;if(q)q._persist=true;}
    if(!c.pos)return;const gx=P.x+P.wall.x1,gz=P.z+P.gate.z;if(c.player&&Math.hypot(c.pos.x-gx,c.pos.z-gz)<26)P.openGate(6);
    if(Math.hypot(c.pos.x-P.x-P.court.x,c.pos.z-P.z-P.court.z)<18&&!(c.player&&Math.abs(c.v||0)>1.5)){W.van=null;c.owned=false;
      // (they count what is in it)
      const n=inIt(c);if(W.had&&n<W.had){say(L.gateman,n?"There were "+W.had+" crates in here. Where are the rest?":"It's empty! Where is it?",5);for(const b of C.loads.inCar(c))if(b.goods.of==="renner")C.loads.gone(b);P.wronged("van");return;}
      const first=!(D.trust>0),q=W.grey;if(q&&!q._scrapped&&!q.dead){D.lift={day:day()};q.owned=true;q.stolen=false;goto((hall()||{building:{door:p}}).building.door.x,(hall()||{building:{door:p}}).building.door.z,"The hiring hall");}
      P.finish(900);say(L.gateman,D.lift?"Here's your $900. Take the gray car back to the hiring hall.":first?"Here's your $900. Nice work.":"Here's your $900. Leave the keys in it.",6);}
  });
})(window.CBZ);

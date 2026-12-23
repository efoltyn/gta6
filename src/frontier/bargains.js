/* What they offer him. Three people who want the same thing for different money.

     VOSS, the harbour marshal, stands beside his door in Southport by day and sits at Renner's card table on
     Thursdays. Whoever goes to him with what he knows has gone to Renner. Whoever brings him the ledger has
     brought it back.
     HOLUB knows who has been over to the rock. The lens of its lamp stands in a pawnbroker's window in Cape Harbor,
     and that pawnbroker pays Renner: eighteen hundred dollars if it goes on standing there, and it costs exactly
     that to buy. When the light burns and a boat has turned round, it is the same money to put it out.
     JULIAN owes Renner. A rock with a slip for a boat, half a mile from the road, and nobody on it who sees anything:
     when the old lady is gone it goes to a freight company, unless somebody else buys it within three days.

   Kept with the first hour: F.first.voss {day, s}, F.first.lens {s, day}; F.vane.D.rock                      */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first||!F.renner||!F.vane)return;
  const D=F.first,X=F.vane,Y=F.renner,g=C.game||{},SOUTH=12,SUM=1800,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true);
  const running=()=>!!Y.D&&!Y.D.gone,boat=()=>D.boat||(D.boat={});
  F.bargainsAnew=()=>{said=-1;};
  F.lensTaken=()=>!!(D.lens&&D.lens.s==="sold");

  // ---------------------------------------------------------------- Voss
  let voss=null,vpost=false;
  function office(){
    const s=!vpost&&C.cityStaffPost&&F.lawPlan&&F.lawPlan(SOUTH);if(!s)return;vpost=true;const d=s.lot.door,x=s.x+d.nx*1.35-d.nz*4.3,z=s.z+d.nz*1.35+d.nx*4.3;F.vossAt={x,z};
    C.cityStaffPost({venue:"first",id:"first:voss",x,z,face:Math.atan2(d.nx,d.nz),near:90,far:170,job:null,archetype:"professional",alive:()=>{const h=hour();return h>=9&&h<18.5&&running()&&Y.D.book!=="law"&&(!F.body||F.body.may("renner:marshal","office"));},opts:F.same("renner:marshal",{name:"Harbour Marshal Voss",gender:"m",age:51,outfit:"mariner",wealth:.6,aggr:.25,hp:130}),after:p=>{voss=p;if(F.body)F.body.mark("renner:marshal","office",p);else F.part(p);p.job="harbour marshal";p.nameKnown=true;}});
  }
  // by the evening it has been told on
  function told(){const v=D.voss;if(!v||v.done||!(day()>v.day||late()>=20.5))return;v.done=true;const R=Y.D;if(R&&!R.gone){R.trust=0;R.cold=day()+5;R.work=null;R.hunt={until:day()+3,sent:0};if(Y.life)Y.life.pass=null;}save();}

  // ---------------------------------------------------------------- Holub, and what he brings up by himself
  let said=-1;
  const lens=()=>running()&&(Y.D.done||0)>=1&&!Y.D.hunt&&(X.D.ask||0)>=2&&!X.D.light&&!(X.D.parts&&X.D.parts.lens)&&!X.D.gone,dark=()=>running()&&!!X.D.light&&D.boat&&D.boat.dark!=null&&!D.boat.asked;
  function holub(){
    const m=Y.marek&&Y.marek(),p=C.player.pos;if(!m||!m.pos||C.player.driving||hyp(m.pos.x-p.x,m.pos.z-p.z)>4.4||said===day())return;
    if(lens()&&!D.lens){said=day();D.lens={s:"asked",day:day()};save();say(m,"You have been over to the rock. ... There is a lens in a window in Cape Harbor. Somebody would like it to go on standing there. Eighteen hundred.",7);}
    else if(dark()){said=day();D.boat.asked=true;D.boat.offer=true;save();say(m,"A boat turned round this week. That is two thousand six hundred, and he can add. ... Put it out. Eighteen hundred. After that he sends somebody with an iron bar.",7.5);}
  }

  // ---------------------------------------------------------------- the rock, when she is gone
  let rpost=false;
  function rock(){
    const v=X.D;if(v.rock||!v.gone||v.gone.why==="died"||v.mine||!running()||day()-v.gone.day<3)return;v.rock=day();save();if(C.city&&C.city.note)C.city.note("Vane Rock has been sold to a freight company in Southport.",5);
  }
  function men(){
    if(rpost||!X.D.rock||!C.cityStaffPost)return;rpost=true;[[4,-3.4],[4,3.4]].forEach(([a,b],i)=>C.cityStaffPost({venue:"first",id:"first:rock"+i,x:X.x+X.way.x1+a,z:X.z+b,face:Math.PI/2,near:110,far:200,job:"Renner's man",archetype:"security",alive:()=>!!X.D.rock&&running(),opts:{kind:"security",faction:"renner",outfit:"security",aggr:.6,armed:true,weapon:"SMG",wealth:.4,hp:130},after:p=>{p._renner=1;p.ammo=60;p.job="Renner's man";guard=p;if(C.cityPostStand)C.cityPostStand(p,{x:p.pos.x,z:p.pos.z,face:Math.PI/2,kind:"checkpoint",relaxed:true,minStars:9,tag:"first:rock",job:"Renner's man"});}}));
  }
  let guard=null;

  // ---------------------------------------------------------------- what one can say
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<r,row=(who,m)=>({who,ped:m,x:m.pos.x,y:1.2,z:m.pos.z});
    F.fixtures({id:"bargains",kind:"bargains",prio:10,
      list:(ctx,px,pz)=>{const o=[];if(C.player.driving)return null;const m=Y.marek&&Y.marek(),q=F.marshal&&F.marshal.ped,j=X.julian;if(near(voss,px,pz,4.6))o.push(row("voss",voss));if(near(m,px,pz,4.6))o.push(row("holub",m));if(near(q,px,pz,4.6))o.push(row("quill",q));if(near(j,px,pz,4.2))o.push(row("julian",j));if(near(guard,px,pz,4.6)&&X.D.rock)o.push(row("guard",guard));
        const S=X.built,t=S&&S.tower;if(t&&X.D.light&&(C.player.pos.y||0)>t.top-1&&hyp(t.x-px,t.z-pz)<4)o.push({who:"lamp",x:t.x,y:t.top+1.4,z:t.z});return o.length?o:null;},
      reach:()=>5,dot:()=>-.3,name:r=>({voss:"Harbour Marshal Voss",holub:"Marek Holub",quill:"Ada Quill",julian:"Julian Vane",guard:"A man on the causeway",lamp:"The lantern"})[r.who],
      verbs:[
        {id:"voss-tell",slot:"e",prio:12,label:()=>"I want to report somebody",canShow:r=>r.who==="voss"&&!D.voss&&((Y.D.done||0)>=1||!!(D.fifth&&D.fifth.told!=null)),onSelect:r=>{D.voss={day:day(),s:"told"};save();say(r.ped,"Who? ... Yes. ... Yes. How is that spelled? ... This is most helpful. Go home now, and speak to nobody. I mean that kindly.",7);}},
        {id:"voss-book",slot:"q",prio:13,label:()=>"Renner's book",canShow:r=>r.who==="voss"&&Y.D.book==="you",onSelect:r=>{Y.D.book="his";D.voss={day:day(),s:"book"};save();say(r.ped,"Where did you ... No. Do not tell me. I shall see that it gets to the right place.",6);}},
        {id:"lens-stays",slot:"e",prio:13,bad:true,label:()=>"It stays there. "+$(SUM),canShow:r=>r.who==="holub"&&!!D.lens&&D.lens.s==="asked"&&lens(),onSelect:r=>{D.lens.s="sold";Y.D.cash=Math.max(0,(Y.D.cash||0)-SUM);save();pay(SUM);say(r.ped,"Good. It is a nice window.",3.5);}},
        {id:"lens-hers",slot:"q",prio:12,label:()=>"She wants her light",canShow:r=>r.who==="holub"&&!!D.lens&&D.lens.s==="asked"&&lens(),onSelect:r=>{D.lens.s="no";save();say(r.ped,"She is eighty-one. What does she want to see out there? ... As you like.",5);}},
        {id:"lens-back",slot:"q",prio:11,label:()=>"I have changed my mind. "+$(SUM),canShow:r=>r.who==="holub"&&!!D.lens&&D.lens.s==="sold"&&lens()&&(g.cash||0)>=SUM,onSelect:r=>{if(!spend(SUM))return;D.lens.s="no";Y.D.cash=(Y.D.cash||0)+SUM;save();say(r.ped,"People do. It is seldom good for them.",4);}},
        {id:"light-out",slot:"e",prio:13,label:()=>"It is dark. "+$(SUM),canShow:r=>r.who==="holub"&&!!D.boat&&!!D.boat.offer&&D.boat.out!=null&&!X.D.light,onSelect:r=>{D.boat.offer=false;D.boat.out=null;D.boat.dark=null;Y.D.cash=Math.max(0,(Y.D.cash||0)-SUM);save();pay(SUM);say(r.ped,"I saw. One sees it from everywhere, when it is not there.",4.5);}},
        {id:"lamp-out",slot:"q",prio:10,bad:true,label:()=>"Put it out",canShow:r=>r.who==="lamp",onSelect:()=>{X.D.light=false;X.D.saidLit=false;boat().out=day();if(D.boat.dark!=null)D.boat.dark=null;save();if(C.city&&C.city.note)C.city.note("It ticks as it cools. Below, a window goes light, and then dark again.",5);}},
        {id:"quill-boat",slot:"q",prio:12,label:()=>"A boat without a lamp",canShow:r=>r.who==="quill"&&!!D.boat&&!!D.boat.known&&!(D.quill&&(D.quill.ask||D.quill.boat))&&running(),onSelect:r=>{D.quill=Object.assign({told:day(),until:day(),s:"asked"},D.quill);D.quill.boat=true;if(D.quill.s==="asked")D.quill.until=Math.max(D.quill.until,day())+10;save();say(r.ped,X.lit&&X.lit()?"And a light on the rock again, I hear. Then "+(F.nextBoat()==="tonight"?"tonight":"on "+F.nextBoat())+" I shall be standing under the cliff with a flask of coffee.":"Mondays and Thursdays. ... Without a lamp all I see is a piece of the night in the shape of a boat. I should need light for that. A great deal of it.",7);}},
        {id:"julian-who",slot:"e",prio:12,label:()=>"Who wants the rock?",canShow:r=>r.who==="julian"&&X.D.jul>=1&&!X.D.who&&!X.D.gone,onSelect:r=>{X.D.who=true;if(!boat().known)D.boat.known="julian";save();say(r.ped,"A man in the south. He needs a place where a boat can lie and nobody asks. And I need somebody who does not ask either.",6.5);}},
        {id:"rock-whose",slot:"e",prio:9,label:()=>"Whose is it now?",canShow:r=>r.who==="guard",onSelect:r=>say(r.ped,"A company's. There is nothing to see. There is less to see every day.",4.5)},
      ]});
  }
  const NAMES=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  F.nextBoat=()=>{const w=F.weekday?F.weekday():(day()+1)%7;for(let k=0;k<7;k++){const q=(w+k)%7;if(F.boatNight&&F.boatNight(q)&&!(k===0&&late()>22.5))return k===0?"tonight":NAMES[q];}return"Thursday";};
  if(F.localNews)F.localNews.push(["rock",3,()=>!!X.D.rock,"A freight company has bought the rock. It has put two men on the causeway. They do not wave."],["voss",12,()=>!!(D.voss&&D.voss.done),"You were at the harbour marshal's? By the front door? Oh, dear."]);

  let acc=0;
  if(C.onUpdate)C.onUpdate(41.858,dt=>{
    if((acc+=Math.min(dt||0,.1))<.5)return;acc=0;if(!D.came||!C.player||!C.player.pos||!Y.D||!X.D||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;wire();office();told();holub();rock();men();
  });
})(window.CBZ);

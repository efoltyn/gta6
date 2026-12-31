/* Voss, the harbour marshal of Southport. He stands beside his door by day and sits at Renner's card table on Thursdays.

   Whoever reports Renner to him has told Renner. Whoever brings him Renner's book has brought it back. By the evening
   there are men out for him (renner_after.js hunt).

   Kept with the first hour: F.first.voss {day, s, done}                                                            */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first||!F.renner)return;
  const D=F.first,Y=F.renner,g=C.game||{},SOUTH=12,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);};
  const running=()=>!!Y.D&&!Y.D.gone;

  let voss=null,vpost=false;
  function office(){
    const s=!vpost&&C.cityStaffPost&&F.lawPlan&&F.lawPlan(SOUTH);if(!s)return;vpost=true;const d=s.lot.door,x=s.x+d.nx*1.35-d.nz*4.3,z=s.z+d.nz*1.35+d.nx*4.3;F.vossAt={x,z};
    C.cityStaffPost({venue:"first",id:"first:voss",x,z,face:Math.atan2(d.nx,d.nz),near:90,far:170,job:null,archetype:"professional",alive:()=>{const h=hour();return h>=9&&h<18.5&&running()&&Y.D.book!=="law"&&(!F.body||F.body.may("renner:marshal","office"));},opts:F.same("renner:marshal",{name:"Harbour Marshal Voss",gender:"m",age:51,outfit:"mariner",wealth:.6,aggr:.25,hp:130}),after:p=>{voss=p;if(F.body)F.body.mark("renner:marshal","office",p);else F.part(p);p.job="harbour marshal";p.nameKnown=true;}});
  }
  // by the evening it has been told on
  function told(){const v=D.voss;if(!v||v.done||!(day()>v.day||late()>=20.5))return;v.done=true;const R=Y.D;if(R&&!R.gone){R.trust=0;R.cold=day()+5;R.work=null;R.hunt={until:day()+3,sent:0};if(Y.life)Y.life.pass=null;}save();}

  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"voss",kind:"voss",prio:10,
      list:(ctx,px,pz)=>voss&&!voss.dead&&!voss._gone&&!(voss.ko>0)&&!voss.rage&&!C.player.driving&&hyp(voss.pos.x-px,voss.pos.z-pz)<4.6?[{who:"voss",ped:voss,x:voss.pos.x,y:1.2,z:voss.pos.z}]:null,
      reach:()=>5,dot:()=>-.3,name:()=>"Harbour Marshal Voss",
      verbs:[
        {id:"voss-tell",slot:"e",prio:12,label:()=>"Report Renner",canShow:()=>!D.voss&&(Y.D.done||0)>=1,onSelect:r=>{D.voss={day:day(),s:"told"};save();say(r.ped,"Smuggling, huh? How do you spell your name? Okay. Go home, I'll look into it.",5);}},
        {id:"voss-book",slot:"q",prio:13,label:()=>"Renner's book",canShow:()=>Y.D.book==="you",onSelect:r=>{Y.D.book="his";D.voss={day:day(),s:"book"};save();say(r.ped,"I'll make sure this gets to the right person.",4);}},
      ]});
  }
  if(F.localNews)F.localNews.push(["voss",12,()=>!!(D.voss&&D.voss.done),"You reported it to Voss? Oh no. Voss works for the smugglers!"]);

  let acc=0;
  if(C.onUpdate)C.onUpdate(41.858,dt=>{
    if((acc+=Math.min(dt||0,.1))<.5)return;acc=0;if(!D.came||!C.player||!C.player.pos||!Y.D||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;wire();office();told();
  });
})(window.CBZ);

/* Somebody's brother. Two people who stand where everybody sees them, and each wants one thing.

   ALMA REEVE   on Widows' Row in Red Bluff, across from the prison. Caleb lifts iron in the yard behind the wall, from eight to half
                past six. Four thousand if he gets out. The wall comes down for a keg one sets against it and lights (prison.js,
                goods.js); they sell them in Iron Pass, six hundred, and nobody asks. He runs with the others and looks for a car;
                seven hundred metres from there he gets out, and she pays by telephone.
                Or the officer at the gate hears of it: fifteen hundred, and Caleb is gone from the yard.
   NORA PIKE    before the fuel company in Mesa Verde. They have Eddie in a cage, in one of the camps in the sand
                (city/militantdeeds.js: a lock one breaks, and men who hear it). Three thousand if he comes home alive.

   Accept, Reject; whoever says no is asked again another day.
   Kept with the life: F.first.north { s: yes | no | out | home | dead | told, day, back }, F.first.desert { s: yes | no | free | home | dead, day, back, camp }

     F.place { clear, door, by, first }   a place beside a door of a town where nothing stands (shift.js)
     F.comesAlong(ped)                    somebody who comes along: on foot to your car, in by its door, out where you say
     F.yardMan(i)                         who number i in the prison yard is (prison.js)                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,L=C&&C.loads;if(!F||!F.first||!L||!F.places)return;                                 // (F.fixtures comes later: life.js)
  const D=F.first,g=C.game||{},hyp=Math.hypot,PASS=9,BLUFF=8,MESA=7,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||4.5)),ok=m=>m&&!m.dead&&!m._gone&&!(m.ko>0)&&m.pos,E=()=>C.cityErrand;
  const pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true),rings=(from,text)=>{if(C.phoneNotify)try{C.phoneNotify({app:"messages",from,text,priority:2});}catch(e){}},mark=(x,z,t)=>{const M=C.fullMap;if(M&&M.setWaypoint)try{M.setWaypoint(x,z,t);}catch(e){}};
  const st=k=>D[k]&&D[k].s||"",set=(k,s)=>{D[k]=Object.assign(D[k]||{},{s,day:day()});save();};
  const W=F.captives={alma:null,nora:null,otto:null,caleb:null,eddie:null,run:null,at:null,asks:{}};

  // ---------------------------------------------------------------- where they stand
  const clear=(x,z,r)=>!(C.colliders||[]).some(c=>x>c.minX-r&&x<c.maxX+r&&z>c.minZ-r&&z<c.maxZ+r&&!(c.y0>2)&&!(c.y1<.3));
  const door=(i,f)=>{const lay=F.layoutOf&&F.layoutOf(i),l=lay&&lay.lots.find(f);return l?{x:l.door.x,z:l.door.z,nx:l.door.nx,nz:l.door.nz}:null;},by=(d,s)=>({x:d.x+d.nx*1.5-d.nz*s,z:d.z+d.nz*1.5+d.nx*s,face:Math.atan2(d.nx,d.nz)});
  // the first of these places where nothing stands
  const first=(L0,f)=>{for(const q of L0){const p=f(q);if(clear(p.x,p.z,.32))return p;}return f(L0[0]);};
  F.place={clear,door,by,first};
  let posted=0;
  function post(){
    if(posted||!C.cityStaffPost)return;const at=(d,L0)=>d&&first(L0,s=>by(d,s)),A={alma:at(door(BLUFF,l=>l.pick.lotKind==="home"&&l.street==="Widows' Row"&&/trailer/i.test(l.pick.name)),[1.7,-1.7,2.4,-2.4]),otto:at(door(PASS,l=>l.pick.name==="BLASTING SUPPLY"),[1.9,-1.9,2.6,-2.6,1.3]),nora:at(door(MESA,l=>l.pick&&l.pick.name==="COMPANY FUEL"),[2.1,-2.1,3,-3])};
    if(!A.alma||!A.otto||!A.nora)return;posted=1;W.at=A;const put=(id,h0,h1,o)=>C.cityStaffPost({venue:"first",id:"first:"+id,x:A[id].x,z:A[id].z,face:A[id].face,near:95,far:180,job:null,archetype:"resident",alive:()=>{const h=hour();return h>=h0&&h<h1;},opts:F.same(id,o),after:p=>{F.part(p);W[id]=p;}});
    put("alma",7,21,{name:"Alma Reeve",gender:"f",age:46,outfit:"work",wealth:.6,aggr:.2,hp:120});put("nora",6.5,20.5,{name:"Nora Pike",gender:"f",age:38,outfit:"work",wealth:.4,aggr:.25,hp:110});put("otto",7.5,20,{name:"Otto Lind",gender:"m",age:63,outfit:"work",wealth:.45,aggr:.15,hp:110});
  }

  /* ---------------------------------------------------------------- SOMEBODY COMES ALONG. On foot to whichever car you mean, in by its door,
     out where you say. tick(dt) -> run | door | ride | dead | gone                                                                      */
  F.comesAlong=m=>{
    const R={m,car:null,hop:0,t:0};
    const wheels=()=>{if(C.player.driving&&C.player._vehicle)return C.player._vehicle;let b=null,bd=40;for(const c of C.cityCars||[]){if(!c||c.dead||!c.pos||!(c.owned||c.stolen))continue;const d=hyp(c.pos.x-m.pos.x,c.pos.z-m.pos.z);if(d<bd){bd=d;b=c;}}return b;};
    R.off=()=>{const c=R.car;if(m._cbzSeat&&C.boarding&&C.boarding.alight&&C.boarding.alight(m))return;if(m._npcAttached&&C.npcLife)C.npcLife.detach(m,{parent:C.city.arena.root,state:"walk"});m.inCar=null;if(c&&c.pos&&!m._cbzArc){const h=c.heading||0;m.pos.set(c.pos.x-Math.cos(h)*1.9,0,c.pos.z+Math.sin(h)*1.9);if(m.group){m.group.visible=true;if(m.group.position!==m.pos)m.group.position.copy(m.pos);}}};
    // the seat beside you, or one behind it if somebody sits there. (And if that somebody is you, alone in the car: you move over to the wheel)
    const free=c=>{if(C.cityPaxAboard&&C.cityPaxAboard(c)&&!(C.cityPaxChauffeured&&C.cityPaxChauffeured(c))&&C.citySeatShift)try{C.citySeatShift({to:"driver",quiet:true});}catch(e){}const S=C.carSeats;if(!S||!S.of||!S.occupant)return"shotgun";const q=S.of(c);for(const id of ["shotgun","rearR","rearL"])if(q&&q.byId[id]&&!S.occupant(c,id))return id;return"shotgun";};
    R.tick=dt=>{
      R.t+=dt;if(!m||m.dead)return"dead";if(m._gone||m.restraint||m.surrender)return"gone";m.controlled=true;m.fear=Math.min(m.fear||0,20);if(m._cbzArc||m._cbzSeat){if(m.state==="flee")m.state="walk";}if(m._cbzArc)return"door";
      if(m._cbzSeat){R.car=m._cbzSeat.veh;if(!R.car||R.car.dead){R.off();R.t=0;return"run";}return"ride";}
      const c=wheels(),p=C.player.pos,v=c?Math.abs(c.v||0):0,d=c?hyp(c.pos.x-m.pos.x,c.pos.z-m.pos.z):1e9;if(c&&d<13&&v<2){if((R.hop+=dt)>1){R.hop=0;m.state="walk";m.path=null;m.alarmed=0;                                    /* (whoever runs for his life opens no car door: boarding.js. He is told to run by the word that also means flee) */
        if(C.boarding&&C.boarding.board)C.boarding.board(m,c,{slot:free(c),role:"partner",run:true});}}
      else if(E()){const q=c&&d<120?c.pos:p;if(hyp(q.x-m.pos.x,q.z-m.pos.z)>3)E().go(m,q.x,q.z,true);}return"run";
    };
    return R;
  };
  // the one who is out: with him until he is where he wants to be, or has been taken again
  function along(dt){
    const w=W.run;if(!w)return;const m=w.m,k=w.k,p=C.player.pos,back=()=>{D[k].s="yes";D[k].back=day()+1;save();m.controlled=false;if(E())E().free(m);W.run=null;rings(w.who,"They have him again.");};
    if(w.left!=null){if((w.left+=dt)>1&&!m._cbzArc&&!m._cbzSeat&&!w.walks){w.walks=1;m.controlled=false;if(E())E().free(m);if(C.leave&&C.leave.go)C.leave.go(m,{tag:"captives"});}if(w.left>12&&(!C.leave||C.leave.unseen(m.pos))||w.left>200||m.dead){if(!m.dead&&C.cityUnpostNpc)C.cityUnpostNpc(m);W.run=null;}return;}
    const now=w.way.tick(dt),c=w.way.car;if(now==="dead"){set(k,"dead");W.run=null;rings(w.who,"He's dead. I know it was you who was with him.");return;}if(now==="gone"||now==="run"&&w.way.t>75&&hyp(m.pos.x-p.x,m.pos.z-p.z)>(k==="north"?70:210)){back();return;}
    if(now!=="ride"||!c||Math.abs(c.v||0)>1.5||!w.there(c.pos))return;w.way.off();w.left=0;set(k,"home");pay(w.sum);say(m,w.bye,3.5);if(!(ok(W[w.id])&&hyp(W[w.id].pos.x-p.x,W[w.id].pos.z-p.z)<30&&say(W[w.id],w.thanks,4.5)))rings(w.who,w.rings);
  }

  // ---------------------------------------------------------------- the wall
  F.yardMan=i=>i===8?{opts:F.same("caleb",{name:"Caleb Reeve",gender:"m",age:31,outfit:"inmate",wealth:.1,aggr:.3,hp:130}),on:()=>!/out|home|dead|told/.test(st("north"))&&!(D.north&&D.north.back>day()),after:p=>{W.caleb=F.part(p);p.nameKnown=/yes/.test(st("north"));}}:null;
  function wall(){
    const m=W.caleb;if(W.run||st("north")!=="yes"||!m)return;const J=(F.prisons||[]).find(j=>j.hole&&j.run),r=J&&J.run.find(r=>r.b===m);if(!r||r.leg<2)return;J.run.splice(J.run.indexOf(r),1);set("north","out");const q=F.places[BLUFF];
    W.run={k:"north",id:"alma",m,way:F.comesAlong(m),there:c=>hyp(c.x-q[1],c.z-q[2])>700,sum:4000,bye:"Here's good. You never saw me.",who:"Alma Reeve",thanks:"He's out. "+$(4000)+".",rings:"He rang me. "+$(4000)+". Thank you."};m.controlled=true;say(m,"Alma sent you? Where's the car?",3.5);
  }
  // ---------------------------------------------------------------- the cage
  const camps=()=>(C.militants&&C.militants.camps||[]).filter(c=>c&&!c.dead),MD=()=>C.militantDeeds;
  const EDDIE={job:"tanker driver",get opts(){return F.same("eddie",{kind:"civilian",name:"Eddie Pike",gender:"m",age:33,outfit:"coveralls",wealth:.2,aggr:.15,hp:130});},help:["Hey. Hey! Over here!","They hear the lock. Be quick.","Get me out of here!"],after:p=>{W.eddie=F.part(p);},free:p=>{W.eddie=p;set("desert","free");const n=W.at&&W.at.nora;W.run={k:"desert",id:"nora",m:p,way:F.comesAlong(p),there:c=>!!n&&hyp(c.x-n.x,c.z-n.z)<45,sum:3000,bye:"Home.",who:"Nora Pike",thanks:"Eddie! Take it. Take it, all of it.",rings:"He's here. "+$(3000)+". I don't know what to say."};say(p,"My sister's in Mesa Verde. Go!",3.5);}};
  function caged(){
    const L0=camps(),q=D.desert;if(!q||!L0.length||!MD()||!MD().hold||(C.militants.camps||[]).some(c=>{const h=MD().captive(c);return h&&h.who;}))return null;let c=L0.find(c=>c.id===q.camp);if(!c){c=L0[Math.floor(H(day(),7,0xf11)*L0.length)%L0.length];q.camp=c.id;save();}MD().hold(c,EDDIE);return c;
  }

  // ---------------------------------------------------------------- what is said
  const gate=()=>{for(const J of F.prisons||[]){const p=J.guards&&J.guards[3]&&J.guards[3].ped;if(ok(p))return p;}return null;},KEG=600,TIP=1500;
  const WANT={alma:{k:"north",line:"My brother's behind that wall. "+$(4000)+" if you get him out.",no:"Then keep walking.",yes:()=>{const o=W.at.otto;mark(o.x,o.z,"Blasting supply");return"He's in the yard till half past six. They sell powder in Iron Pass.";}},
    nora:{k:"desert",line:"They have my brother in a cage, out in the sand. "+$(3000)+" if he comes home alive.",no:"Then keep driving.",yes:()=>{const c=caged();if(c)mark(c.x,c.z,"The cage");return c?"Two pickups, eight or ten men. I'll show you where.":"I'll find out which camp. Come back tomorrow.";}}};
  const open=id=>{const q=D[WANT[id].k];return !q||!q.s||q.s==="no"&&q.day!==day();};
  function asks(){for(const id of ["alma","nora"]){const m=W[id],p=C.player.pos,d=ok(m)&&!m.rage?hyp(m.pos.x-p.x,m.pos.z-p.z):99;if(d>8)W.asks[id]=false;else if(d<4.6&&!W.asks[id]&&!C.player.driving&&open(id)){W.asks[id]=true;say(m,WANT[id].line,5);}}}
  let wired=false;
  const WORDS={id:"captives",kind:"captives",prio:12,
    list:(ctx,px,pz)=>{if(C.player.driving)return null;const o=[],add=(who,m)=>{if(ok(m)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<4.6)o.push({who,ped:m,x:m.pos.x,y:1.2,z:m.pos.z});};for(const id of ["alma","nora"])if(W.asks[id]&&open(id))add(id,W[id]);add("otto",W.otto);if(st("north")==="yes")add("gate",gate());return o.length?o:null;},
    reach:()=>5,dot:()=>-.3,name:r=>r.ped&&r.ped.nameKnown&&r.ped.name||"",
    verbs:[
      {id:"captives-yes",slot:"e",prio:13,label:()=>"Accept",canShow:r=>!!WANT[r.who],onSelect:r=>{const w=WANT[r.who];set(w.k,"yes");r.ped.nameKnown=true;say(r.ped,w.yes(),5);}},
      {id:"captives-no",slot:"q",prio:12,label:()=>"Reject",canShow:r=>!!WANT[r.who],onSelect:r=>{const w=WANT[r.who];set(w.k,"no");W.asks[r.who]=false;say(r.ped,w.no,3);}},
      {id:"captives-keg",slot:"e",prio:12,bad:true,label:()=>"A keg with a fuse, "+$(KEG),canShow:r=>r.who==="otto"&&(g.cash||0)>=KEG&&!L.carried(),onSelect:r=>{const p=C.player.pos,b=L.put(p.x,p.y||0,p.z,{how:"keg",name:"a keg with a fuse in it",charge:true,mine:true,job:true});if(!b||!spend(KEG)){if(b)L.gone(b);return;}L.pickup(b);say(r.ped,"Eighteen seconds. Use them for walking.",4);}},
      {id:"captives-tell",slot:"q",prio:12,label:()=>"Somebody will blow up your wall",canShow:r=>r.who==="gate",onSelect:r=>{set("north","told");pay(TIP);say(r.ped,"Reeve's sister? He'll sleep somewhere else tonight. "+$(TIP)+".",5);rings("Alma Reeve","They've moved him. You told them.");}},
    ]};
  if(F.localNews)F.localNews.push(["wall",BLUFF,()=>st("north")==="home","Somebody took a wall away over there. He was in a car before the dust came down."],["cage",MESA,()=>st("desert")==="home","Nora Pike has her brother back. He eats for three."]);
  F.captivesAnew=()=>{W.run=null;W.caleb=W.eddie=null;W.asks={};for(const c of camps()){const h=MD()&&MD().captive(c);if(h&&h.who){if(h.post)h.post.lost=true;MD().goods(c).captive=null;}}};
  let acc=0,slow=0;
  C.onUpdate(41.859,dt=>{
    if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;if(!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!C.city||!C.city.arena)return;
    if(!wired&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}post();asks();wall();along(t);if((slow-=t)>0)return;slow=1;
    // (a life opened again with one of them half way home: they had him again before you were awake)
    if(st("desert")==="free"&&!W.run){D.desert.s="yes";save();}if(st("north")==="out"&&!W.run){D.north.s="yes";save();}if(st("desert")==="yes"&&!(D.desert.back>day()))caged();
  });
  Object.assign(W,{words:WORDS,st,set,caged,gate,open});
})(window.CBZ);

/* The north road: a mill, a powder shop and a wall. Timberline, Iron Pass, Red Bluff.

   ALMA REEVE runs the mill in Timberline. She wants six bundles of planks in Red Bluff, before a trailer on Widows' Row; the
     roofs there are none of her business and she pays for them all the same.
   RUTH HARKER lives in that trailer. She takes them in, and has something to go back: they read what a man writes in there,
     so he put it in his hat.
   CALEB REEVE, thirty-one, lifts iron in the yard behind the wall. Nine years, for saying a number out loud from a box, before
     the gate of the mine. Four thousand dollars, says his sister, if he eats his supper in Timberline.
   OTTO LIND sells powder in Iron Pass. He asks nothing, and he says so.

   The wall was always made of lengths that come down (prison.js). Now somebody stands behind it. He is out between eight and
   half past six; what brings it down is a keg one carries there, sets down and lights (goods.js); he runs with the others,
   and then he looks for a car. If there is none, he is back behind it the next morning.
   Or one goes to the officer at the gate and tells him what is coming: fifteen hundred, and Caleb is gone from the yard.

   Kept with the first hour: F.first.north { s: load | letter | asked | no | yes | out | home | dead | told, day }            */
(function(C){
  "use strict";
  const F=C&&C.frontier,L=C&&C.loads;if(!F||!F.first||!F.crates||!L)return;
  const D=F.first,g=C.game||{},hyp=Math.hypot,MILL=15,PASS=9,BLUFF=8,WAGE=200,FEE=4000,CHARGE=600,TELL=1500,N=6;
  const day=()=>C.dayCount?C.dayCount()|0:0,save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||5)),st=()=>D.north&&D.north.s||"",set=s=>{D.north=Object.assign(D.north||{},{s,day:day()});save();};
  const pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true),note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4);},E=()=>C.cityErrand;
  const W=F.north={alma:null,ruth:null,otto:null,caleb:null,mode:"",t:0,car:null,hop:0,home:null},ok=m=>m&&!m.dead&&!m._gone&&!(m.ko>0)&&m.pos;

  // ---------------------------------------------------------------- where they stand
  const clear=(x,z,r)=>!(C.colliders||[]).some(c=>x>c.minX-r&&x<c.maxX+r&&z>c.minZ-r&&z<c.maxZ+r&&!(c.y0>2)&&!(c.y1<.3));
  const beside=(S,a,b)=>{const c=Math.cos(S.ry),s=Math.sin(S.ry);return{x:S.x+a*c+b*s,z:S.z-a*s+b*c};};
  const doorOf=(i,f)=>{const lay=F.layoutOf&&F.layoutOf(i),l=lay&&lay.lots.find(f);return l?{x:l.door.x,z:l.door.z,nx:l.door.nx,nz:l.door.nz}:null;},by=(d,s)=>({x:d.x+d.nx*1.5-d.nz*s,z:d.z+d.nz*1.5+d.nx*s,face:Math.atan2(d.nx,d.nz)});
  // the first of these places where nothing stands
  const first=(L0,f)=>{for(const q of L0){const p=f(q);if(clear(p.x,p.z,.32))return p;}return f(L0[0]);};
  F.place={clear,door:doorOf,by,first};
  F.northAt=()=>{
    const S=F.tradeAt&&F.tradeAt[MILL],o=doorOf(PASS,l=>l.pick.name==="BLASTING SUPPLY"),r=doorOf(BLUFF,l=>l.pick.lotKind==="home"&&l.street==="Widows' Row"&&/trailer/i.test(l.pick.name)),a=S&&first([[3.1,.8],[3.1,1.8],[2.2,2],[-3.4,1.4],[0,2.4]],q=>Object.assign(beside(S,q[0],q[1]),{q}));
    return{alma:a&&{x:a.x,z:a.z,face:S.ry,next:beside(S,a.q[0]+(a.q[0]<0?-1.2:1.2),a.q[1]+.2)},otto:o&&first([1.9,-1.9,2.6,-2.6,1.3],s=>by(o,s)),ruth:r&&Object.assign(first([1.7,-1.7,2.4,-2.4],s=>by(r,s)),{door:r})};
  };
  let posted=0;
  function post(){
    if(posted||!C.cityStaffPost||!F.tradeAt||!F.tradeAt[MILL])return;const A=F.northAt();if(!A.alma||!A.otto||!A.ruth)return;posted=1;W.at=A;const hour=()=>C.cityHour?C.cityHour():12,put=(id,q,o,alive,after)=>C.cityStaffPost({venue:"first",id:"first:"+id,x:q.x,z:q.z,face:q.face,near:95,far:180,job:null,archetype:"resident",alive,opts:F.same(id,o),after:p=>{F.part(p);p.nameKnown=true;after(p);}});
    put("alma",A.alma,{name:"Alma Reeve",gender:"f",age:46,outfit:"work",wealth:.6,aggr:.2,hp:120},()=>{const h=hour();return h>=7&&h<19.5;},p=>{W.alma=p;p.job="owner of the mill";});
    put("otto",A.otto,{name:"Otto Lind",gender:"m",age:63,outfit:"work",wealth:.45,aggr:.15,hp:110},()=>{const h=hour();return h>=7.5&&h<20;},p=>{W.otto=p;p.job="blasting supply";});
    put("ruth",A.ruth,{name:"Ruth Harker",gender:"f",age:58,wealth:.2,aggr:.1},()=>{const h=hour();return h>=7&&h<21;},p=>{W.ruth=p;p.job="Widows' Row";});
    put("calebhome",{x:A.alma.next.x,z:A.alma.next.z,face:A.alma.face},CALEB("work"),()=>st()==="home"&&!W.mode&&hour()>=7&&hour()<19,p=>{W.home=p;p.job="at the mill";});
  }
  const CALEB=outfit=>({name:"Caleb Reeve",gender:"m",age:31,outfit,wealth:.1,aggr:.3,hp:130});
  // the yard asks who number eight is (prison.js): the one at the iron
  F.yardMan=i=>i===8?{opts:F.same("caleb",CALEB("inmate")),on:()=>!/out|home|dead|told/.test(st())&&!W.mode&&!(D.north&&D.north.back>day()),after:p=>{W.caleb=F.part(p);p.nameKnown=!!st();}}:null;

  // ---------------------------------------------------------------- six bundles, and where they are to go
  const mine=()=>L.all().filter(b=>b.goods&&b.goods.north&&!b.dead&&!b.goods.sold),atRuth=()=>{const q=W.at&&W.at.ruth;return q?mine().filter(b=>!b.car&&!b.carried&&hyp(b.x-q.x,b.z-q.z)<13):[];};
  function give(){
    const S=F.tradeAt[MILL],c=F.crates.carBy(S.x,S.z,9,true),n0=mine().length;for(let k=n0;k<N;k++){const p=beside(S,-1.1+(k%3)*.7,1.25),b=L.put(p.x,S.y+((k/3)|0)*L.H,p.z,{how:"planks",name:"a bundle for Widows' Row",north:1,job:true},{rot:S.ry});if(!b)break;if(c&&L.room(c,L.place(c))>0)L.hand(b,c,L.place(c),.2+k*.4);}
  }

  // ---------------------------------------------------------------- he is over the wall, or rather through it
  /* SOMEBODY COMES ALONG. On foot to whichever car you mean, in by its door, out where you say; and in a van with a load he
     lies in front of it, where nobody looks who does not unload (desert_road.js). tick(dt) -> run | door | ride | dead | gone */
  F.comesAlong=(m,o)=>{
    const R={m,car:null,hop:0,t:0,back:false};o=o||{};
    const wheels=()=>{if(C.player.driving&&C.player._vehicle)return C.player._vehicle;let b=null,bd=40;for(const c of C.cityCars||[]){if(!c||c.dead||!c.pos||!(c.owned||c.stolen))continue;const d=hyp(c.pos.x-m.pos.x,c.pos.z-m.pos.z);if(d<bd){bd=d;b=c;}}return b;};
    R.off=()=>{const c=R.car;R.back=false;if(m._cbzSeat&&C.boarding&&C.boarding.alight&&C.boarding.alight(m))return;if(m._npcAttached&&C.npcLife)C.npcLife.detach(m,{parent:C.city.arena.root,state:"walk"});m.inCar=null;if(c&&c.pos&&!m._cbzArc){const h=c.heading||0;m.pos.set(c.pos.x-Math.cos(h)*1.9,0,c.pos.z+Math.sin(h)*1.9);if(m.group){m.group.visible=true;if(m.group.position!==m.pos)m.group.position.copy(m.pos);}}};
    // the seat beside you, or one behind it if somebody sits there. (And if that somebody is you, alone in the car: you move over to the wheel)
    const free=c=>{if(C.cityPaxAboard&&C.cityPaxAboard(c)&&!(C.cityPaxChauffeured&&C.cityPaxChauffeured(c))&&C.citySeatShift)try{C.citySeatShift({to:"driver",quiet:true});}catch(e){}const S=C.carSeats;if(!S||!S.of||!S.occupant)return"shotgun";const q=S.of(c);for(const id of ["shotgun","rearR","rearL"])if(q&&q.byId[id]&&!S.occupant(c,id))return id;return"shotgun";};
    // behind eight crates in a van: in by the back
    const hide=c=>{if(!o.hide||L.place(c)!=="cab"||L.inCar(c).length<8||!C.npcLife||!C.carSeatPlacement)return false;const s=C.carSeatPlacement(c,"shotgun")||C.carSeatPlacement(c,"driver");return!!(s&&C.npcLife.attach(m,s.parent,{x:0,y:.6,z:.1,yaw:0,pose:"sit",state:"sit"}));};
    R.tick=dt=>{
      R.t+=dt;if(!m||m.dead)return"dead";if(m._gone||m.restraint||m.surrender)return"gone";m.controlled=true;m.fear=Math.min(m.fear||0,20);if(m._cbzArc||m._cbzSeat){if(m.state==="flee")m.state="walk";}if(m._cbzArc)return"door";
      if(m._cbzSeat||R.back){if(m._cbzSeat)R.car=m._cbzSeat.veh;if(!R.car||R.car.dead){R.off();R.t=0;return"run";}return"ride";}
      const c=wheels(),p=C.player.pos,v=c?Math.abs(c.v||0):0;
      if(c&&o.hide&&L.place(c)==="cab"&&L.inCar(c).length>=8&&v<2){const q=F.crates.tail(c);if(hyp(q.x-m.pos.x,q.z-m.pos.z)<1.6){if(hide(c)){R.car=c;R.back=true;m.inCar=c;if(C.sfx)C.sfx("door_close");return"ride";}}else if(hyp(q.x-m.pos.x,q.z-m.pos.z)<60){if(E())E().go(m,q.x,q.z,true);return"run";}}
      const d=c?hyp(c.pos.x-m.pos.x,c.pos.z-m.pos.z):1e9;if(c&&d<13&&v<2){if((R.hop+=dt)>1){R.hop=0;m.state="walk";m.path=null;m.alarmed=0;                                    /* (whoever runs for his life opens no car door: boarding.js. He is told to run by the word that also means flee) */
        if(C.boarding&&C.boarding.board)C.boarding.board(m,c,{slot:free(c),role:"partner",run:true});}}
      else if(E()){const q=c&&d<120?c.pos:p;if(hyp(q.x-m.pos.x,q.z-m.pos.z)>3)E().go(m,q.x,q.z,true);}return"run";
    };
    return R;
  };
  const out=w=>{W.mode="";W.t=0;W.why=w;W.way=null;};
  function ride(dt){
    const m=W.caleb,p=C.player.pos;
    if(!W.mode){const J=(F.prisons||[]).find(j=>j.hole&&j.run),r=J&&m&&J.run.find(r=>r.b===m);if(!r||st()==="told"||r.leg<2)return;J.run.splice(J.run.indexOf(r),1);W.mode="run";W.t=0;W.said=0;W.way=F.comesAlong(m);if(st()==="yes"||st()==="asked"){set("out");say(m,hyp(m.pos.x-p.x,m.pos.z-p.z)<40?"Alma sent you? ... Where is the car?":"Which way? Which way?",5);}m.controlled=true;return;}
    W.t+=dt;const now=W.mode==="there"?"":W.way.tick(dt),c=W.way.car;W.car=c;if(!m||m.dead){if(st()==="out")set("dead");out("dead");return;}
    const again=()=>{D.north=Object.assign(D.north||{},{s:st()==="out"?"yes":st(),back:day()+1});save();};if(m._gone||m.restraint||m.surrender){again();out("caught");return;}
    if(W.mode==="run"){
      if(now==="ride"){W.mode="ride";W.t=0;say(m,"Drive. Drive! Which way is north?",4);return;}
      // (nobody came: he is a man in orange on an open field)
      if(W.t>75&&hyp(m.pos.x-p.x,m.pos.z-p.z)>70){again();m.controlled=false;if(E())E().free(m);out("caught");note("They have him again. He will be in the yard tomorrow.",5);}return;
    }
    if(W.mode==="ride"){
      const a=W.at&&W.at.alma;if(now==="run"){W.mode="run";W.t=0;return;}if(!c)return;
      if(!W.said&&W.t>16){W.said=1;say(m,"I said forty-one. That was the number. Forty-one men, and they had written down nine.",7);}else if(W.said===1&&W.t>60){W.said=2;say(m,"What does it smell of, up there? Still of resin?",5);}
      if(a&&hyp(c.pos.x-a.x,c.pos.z-a.z)<26&&Math.abs(c.v||0)<1.5){W.way.off();W.mode="there";W.t=0;}return;
    }
    if(W.mode==="there"){
      const a=W.at.alma;if(m._cbzArc)return;m.controlled=true;const d=hyp(a.next.x-m.pos.x,a.next.z-m.pos.z);if(d>1.3&&E()&&W.t<25){E().go(m,a.next.x,a.next.z,d>8);return;}
      if(st()==="out"){set("home");pay(FEE);if(!say(W.alma,"You are thin. ... You are thin, and you are here. Go in, there is soup.",7))note("There is an envelope in the wood, with four thousand in it.",5);}
      if(W.t>40&&(!C.leave||C.leave.unseen(m.pos))){if(C.cityUnpostNpc)C.cityUnpostNpc(m);W.caleb=null;out("home");}
    }
  }

  // ---------------------------------------------------------------- what is said
  const LINES={alma:{"":["Mind the saw. It does not mind you.",4],load:["Six bundles, to Widows' Row in Red Bluff. Ask for Ruth.",4.5],no:["Then you have not heard it from me.",4],yes:["He is behind that wall and I am sawing planks.",5],out:["Where is he? Where is my brother?",4],home:["He eats for three. It is a pleasure to look at.",5],dead:["Do not come here again.",4],told:["They moved him in the night. Somebody had told them something. ... Was that you?",6]},
    ruth:{"":["The roof lets the rain in where the children sleep. Otherwise we cannot complain.",5.5],load:["Planks? From Alma? Then put them down here, by the door.",4.5],yes:["Between eight and half past six they let them out. He lifts iron by the south wall. Nobody walks along the outside of it; I have stood there long enough to know.",9],out:["Did you hear that? The whole row heard that.",4.5],home:["You did not do that. I did not see you. Thank you.",5],dead:["He had good hands. He made the steps here.",5],told:["The iron lies there and nobody lifts it.",5]},
    otto:{"":["Powder, fuse, caps. The door is open, the smoking is outside.",5],yes:["I do not want to know which wall.",4],home:["I read about a wall. It is good that I do not ask.",5],out:["I read about a wall. It is good that I do not ask.",5]}};
  LINES.ruth.letter=["Give it to her soon.",3];LINES.ruth.asked=LINES.ruth[""];LINES.ruth.no=LINES.ruth[""];
  const line=(w,p)=>{const q=LINES[w][st()]||LINES[w][""];say(p,q[0],q[1]);};
  const gate=()=>{for(const J of F.prisons||[]){const p=J.guards&&J.guards[3]&&J.guards[3].ped;if(ok(p))return p;}return null;};
  let wired=false;
  const WORDS={id:"north",kind:"north",prio:12,
    list:(ctx,px,pz)=>{if(C.player.driving)return null;const o=[],add=(who,m,r)=>{if(ok(m)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<(r||4.6))o.push({who,ped:m,x:m.pos.x,y:1.2,z:m.pos.z});};add("alma",W.alma);add("ruth",W.ruth);add("otto",W.otto);add("home",W.home);if(st()==="yes")add("gate",gate());return o.length?o:null;},
    reach:()=>5,dot:()=>-.3,name:r=>({alma:"Alma Reeve",ruth:"Ruth Harker",otto:"Otto Lind",home:"Caleb Reeve",gate:"Prison officer"})[r.who],
    verbs:[
      {id:"north-work",slot:"e",prio:12,label:()=>"Is there something to drive?",canShow:r=>r.who==="alma"&&!st(),onSelect:r=>{set("load");give();say(r.ped,"Six bundles, to Red Bluff. Widows' Row, a trailer, a woman called Ruth. The roofs there are none of my business. Two hundred, when it is done.",8.5);}},
      {id:"north-again",slot:"e",prio:12,label:()=>"They are gone",canShow:r=>r.who==="alma"&&st()==="load"&&mine().length<N&&D.north.day!==day(),onSelect:r=>{D.north.day=day();save();give();say(r.ped,"Then take them again. Wood is what I have.",4);}},
      {id:"north-letter",slot:"e",prio:12,label:()=>"I have a letter for you",canShow:r=>r.who==="alma"&&st()==="letter",onSelect:r=>{set("asked");pay(WAGE);say(r.ped,"... That is my brother's hand. Nine years, because he stood on a box before the mine and said a number out loud. ... Four thousand, if he eats his supper here. In Iron Pass there is a man who sells powder and does not ask.",12);}},
      {id:"north-yes",slot:"e",prio:12,label:()=>"I will bring him",canShow:r=>r.who==="alma"&&/asked|no/.test(st()),onSelect:r=>{set("yes");if(W.caleb)W.caleb.nameKnown=true;say(r.ped,"Ruth knows when they are let out. ... And do not stand near it.",5.5);}},
      {id:"north-no",slot:"q",prio:10,label:()=>"Not for that",canShow:r=>r.who==="alma"&&st()==="asked",onSelect:r=>{set("no");say(r.ped,"No. ... No, of course. Thank you for the planks.",5);}},
      {id:"north-planks",slot:"e",prio:13,label:()=>"From Alma",canShow:r=>r.who==="ruth"&&st()==="load"&&atRuth().length>=Math.min(4,N),onSelect:r=>{for(const b of atRuth()){b.goods.sold="Widows' Row";b.goods.ts=0;}set("letter");say(r.ped,"She does not forget us. ... Here. From the yard, for her. They read what he writes, so he had it in his hat.",7.5);}},
      {id:"north-charge",slot:"e",prio:12,bad:true,label:()=>"Something for a wall. $"+CHARGE,canShow:r=>r.who==="otto"&&st()==="yes"&&(g.cash||0)>=CHARGE&&!L.carried(),onSelect:r=>{const p=C.player.pos,b=L.put(p.x,p.y||0,p.z,{how:"keg",name:"a keg with a fuse in it",charge:true,mine:true,job:true});if(!b||!spend(CHARGE)){if(b)L.gone(b);return;}L.pickup(b);say(r.ped,"Set it down against it. Light it. You have eighteen seconds, and one uses them for walking. ... Good day.",8);}},
      {id:"north-gate",slot:"q",prio:12,label:()=>"There will be a hole in your wall",canShow:r=>r.who==="gate",onSelect:r=>{set("told");pay(TELL);say(r.ped,"Whose brother? ... Yes. He will sleep somewhere else tonight. This is for you, and we have never spoken.",7);}},
      {id:"north-say",slot:"e",prio:7,label:r=>r.who==="home"?"How is it?":"Good day",canShow:r=>r.who!=="gate",onSelect:r=>{if(r.who==="home")say(r.ped,["Resin. I had it right.","I count them. When they go in, and when they come out. Every evening the same number."][day()%2],5.5);else line(r.who,r.ped);}},
    ]};
  if(F.localNews)F.localNews.push(["north",BLUFF,()=>st()==="home","They say he was in a car before the dust came down. The whole row slept well."],["northm",MILL,()=>st()==="home","There is a new man at the mill who stops to smell the planks."],["northp",PASS,()=>st()==="home","Somebody took a wall away in Red Bluff. Down here they drink to walls."],["northt",MILL,()=>st()==="told","Alma does not say good morning any more. Not to you."]);
  F.northAnew=()=>{for(const b of mine())L.gone(b);out("");W.caleb=W.home=null;};
  let acc=0;
  C.onUpdate(41.859,dt=>{
    if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;if(!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!C.city||!C.city.arena)return;
    if(!wired&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}post();ride(t);
  });
  Object.assign(W,{give,atRuth,ride,words:WORDS,st,set,gate});
})(window.CBZ);

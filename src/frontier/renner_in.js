/* Ways into Renner's, and what his men make of you there.

     1 the gate      a man on it who knows faces. On a party night a good suit goes through.
     2 the kitchen   the steel door in the north wall stands open while the delivery is in
                     (half past ten to a quarter past eleven). Work clothes belong there.
     3 the wall      a stack of railway sleepers lies against it behind the kennels.
     4 the water     the landing. By day nobody stands on it.
     5 the gate, with something heavy.

   WHERE you are and WHO you are for them decides it, nothing else: rennerMay() is one
   table. A stranger is seen the way everyone here sees (systems/brain.js: range, angle,
   walls, the dark). The first time an unarmed man is shown out by the collar. With a gun
   in the hand, or a second time, or with one of them down, it is an alarm.

     F.rennerZone(x, y, z)          what part of the place this is
     F.rennerMay(zone, pass, day)   may he be here, on that word                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,W=P.wall,g=C.game||{};
  const inn=(q,u,v,m)=>Math.abs(u-q.x)<=q.w/2+m&&Math.abs(v-q.z)<=q.d/2+m;
  F.rennerZone=(x,y,z)=>{
    const u=x-P.x,v=z-P.z;if(y>9)return"out";
    if(u>W.x0-19&&u<W.x0&&Math.abs(v-P.landing.z)<2.6)return"landing";
    if(u<W.x0-1||u>W.x1||v<W.z0||v>W.z1)return u>W.x1&&u<W.x1+16&&Math.abs(v-P.gate.z)<9?"gate":"out";
    for(const n of ["house","salon","lodge"])if(inn(P[n],u,v,-.2)){const b=P.built&&P.built.shells[n]&&P.built.shells[n].building,p=b&&b._house;if(!p)return n;const lx=x-b.ox,lz=z-b.oz,d=p.F.dOf(lx,lz),t=p.F.tOf(lx,lz);let k=0;for(let i=1;i<p.floors.length;i++)if(y>p.floors[i].y-1)k=i;if(k)return"upstairs";for(const r of p.floors[k].rooms){const c=r.cor;if(d>=r.d0-.1&&d<=r.d1+.1&&t>=r.t0-.1&&t<=r.t1+.1||c&&d>=c.d0&&d<=c.d1&&t>=c.t0&&t<=c.t1)return n==="house"?r.type:n+":"+r.type;}return n;}
    if(inn(P.garage,u,v,0))return"garage";if(inn(P.kennels,u,v,.6))return"kennels";
    if(v<-22.5&&u<-6)return u<-46?"terrace":"kitchenyard";if(u<-42.5)return"terrace";return"yard";
  };
  const OPEN={gate:1,out:1};
  const MAY={
    guest:{yard:1,terrace:1,landing:1,hall:1,lounge:1,dining16:1,cards:1,wc:1,salon:1,"salon:party":1,"salon:wc":1},
    kitchen:{kitchenyard:1,kitchen:1,store:1,staffroom:1},
    hand:{yard:1,terrace:1,landing:1,kitchenyard:1,garage:1,kennels:1,hall:1,kitchen:1,staffroom:1,"lodge:guards":1,"lodge:bunks":1,"lodge:wc":1,lodge:1},
  };
  F.rennerMay=(zone,pass,d)=>!!(OPEN[zone]||pass==="guest"&&d.party&&MAY.guest[zone]||pass==="kitchen"&&d.staff&&MAY.kitchen[zone]||(pass==="hand"||pass==="friend")&&MAY.hand[zone]||pass==="friend"&&(zone==="cards"||zone==="lounge"||zone==="wc"));
  const FORMAL={suit:1,tuxedo:1,dress:1,designer:1},WORK={chef:1,waiter:1,coveralls:1,hivis:1,vendor:1,valet:1,driver:1,janitor:1};
  P.dressed=w=>!!w&&!w.cop&&!!(w.formal||FORMAL[w.id]);P.working=w=>!!w&&!w.cop&&!!WORK[w.id];
  const worn=()=>g.cityWornOutfit||null,me=()=>C.city&&C.city.playerActor,armed=()=>!!(C.cityHasGun&&C.cityHasGun()),say=(p,t)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,2.6);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3);};

  // ---- the gate and the steel door move
  P.openGate=s=>{const L=P.life;if(L&&!L.broken)L.gateT=Math.max(L.gateT||0,s||9);};
  function doors(L,d,dt){
    const S=L.S;if(L.gateT>0)L.gateT-=dt;
    if(S.gate&&!L.broken){const to=L.gateT>0?1:0,at=L.gateK||0;if(at!==to){const k=L.gateK=to>at?Math.min(1,at+dt*.55):Math.max(0,at-dt*.55),q=k*k*(3-2*k);S.gate.position.z=P.z+P.gate.z-q*(P.gate.half*2+.1);S.gate.updateMatrixWorld(true);const shut=k<.45;if(shut!==(L.gateShut!==false)){L.gateShut=shut;if(shut)C.colliderAdd&&C.colliderAdd(S.gateCol);else C.colliderRemove&&C.colliderRemove(S.gateCol);}}}
    if(S.svc){const to=d.delivery&&!(L.alarm>0)||L.svcT>0?1:0,at=L.svcK||0;if(L.svcT>0)L.svcT-=dt;if(at!==to){L.svcK=to>at?Math.min(1,at+dt*1.2):Math.max(0,at-dt*1.2);S.svc.g.rotation.y=-L.svcK*1.75;S.svc.g.updateMatrixWorld(true);const shut=L.svcK<.4;if(shut!==(L.svcShut!==false)){L.svcShut=shut;if(shut)C.colliderAdd&&C.colliderAdd(S.svc.col);else C.colliderRemove&&C.colliderRemove(S.svc.col);}}}
  }
  // something heavy, fast enough: the sheet comes off its rail and lies in the drive
  function ram(L){
    const p=C.player,S=L.S;if(L.broken||L.gateShut===false||!p.driving||!S.gate)return;const c=p._vehicle||p.vehicle||p.car,v=Math.abs(c&&c.speed!=null?c.speed:c&&c.v!=null?c.v:p.speed||0),dx=Math.abs(p.pos.x-P.x-W.x1),dz=Math.abs(p.pos.z-P.z-P.gate.z);
    if(v<8.5||dz>P.gate.half+.4||dx>3.4+v*.12)return;L.broken=true;L.away=0;S.gate.rotation.z=1.42*(p.pos.x>P.x+W.x1?1:-1);S.gate.position.x=P.x+W.x1+(p.pos.x>P.x+W.x1?-.3:.3);S.gate.position.y=.12;S.gate.updateMatrixWorld(true);C.colliderRemove&&C.colliderRemove(S.gateCol);if(C.shake)C.shake(.7);if(C.sfx)C.sfx("crash");P.alarm(null,"The gate!");
  }
  function mend(L){const S=L.S;L.broken=false;L.gateShut=true;L.gateK=0;S.gate.rotation.z=0;S.gate.position.set(P.x+W.x1,0,P.z+P.gate.z);S.gate.updateMatrixWorld(true);C.colliderAdd&&C.colliderAdd(S.gateCol);}

  // ---- the alarm: every man of his is told, the dogs are let out
  P.alarm=(by,line)=>{const L=P.life;if(!L)return;const fresh=!(L.alarm>0);L.alarm=45;L.pass=null;L.lastSeen={x:C.player.pos.x,z:C.player.pos.z};if(fresh){L.alarms=(L.alarms||0)+1;if(by)say(by,line||"He's on the property! Over there!");if(C.cityPostAlert)C.cityPostAlert(P.x,P.z,110);
    // (the ones at the screens and the cards get up)
    for(const q of men)if(q._renner&&!q._post&&!q.dead&&!(q.ko>0)){try{if(C.propStand&&(q._propSeat||q._propBed))C.propStand(q);}catch(e){}q.staffPost=null;q.rage=me();q.state="fight";q.alarmed=12;}
    if(P.onAlarm)P.onAlarm(L);}};
  P.threat=(a,rec)=>{const L=P.life,p=me();if(!L||!(L.alarm>0)||!p||p.dead||C.player.dead)return null;const x=p.pos.x-P.x,z=p.pos.z-P.z;if(x<W.x0-45||x>W.x1+45||z<W.z0-45||z>W.z1+45)return null;const n=Math.hypot(p.pos.x-a.pos.x,p.pos.z-a.pos.z);return n<(L.seenBy===a?70:46)?p:null;};
  const LINES={demand:["Stop there. Who let you in?","This is private property. You need to leave."],warn:["Get out of here, now.","I'm not going to tell you again."],show:["Keep your hands where I can see them and start walking.","Turn around and start walking."],showGun:["Put it down!","Drop it!"],act:["That's it."],comply:["Good. Don't come back."]};
  let lookT=0,menT=0;const men=[];
  P.watch=(L,d,t)=>{
    const p=C.player,a=me();if(!a||p.dead){L.alarm=0;return;}
    const y=p.pos.y||0,zone=F.rennerZone(p.pos.x,y,p.pos.z);L.zone=zone;
    if(L.pass&&(L.pass.kind==="guest"&&!d.party||L.pass.kind==="kitchen"&&!d.staff))L.pass=null;
    if(L.broken){const far=Math.hypot(p.pos.x-P.x,p.pos.z-P.z);L.away=far>200?(L.away||0)+t:0;if(L.away>90)mend(L);}
    if((menT-=t)<=0){menT=1;men.length=0;for(const q of C.cityPeds||[])if((q._renner||q._rennerStaff)&&q.pos&&!q._gone&&Math.abs(q.pos.x-P.x)<100&&Math.abs(q.pos.z-P.z)<90)men.push(q);}
    // one of them down, or shooting at you already: nobody asks any more
    for(const q of men){if(q._renner&&!q._rennerCounted&&(q.dead||q.ko>0)&&zone!=="out"){q._rennerDown=1;}if(q._renner&&q.rage&&q.rage===a&&!(L.alarm>0))P.alarm(q);}
    for(const q of men)if(q._rennerDown&&!q._rennerCounted)for(const o of men)if(o!==q&&o._renner&&!o.dead&&!(o.ko>0)&&Math.hypot(o.pos.x-q.pos.x,o.pos.z-q.pos.z)<9&&Math.abs((o.pos.y||0)-(q.pos.y||0))<2){q._rennerCounted=1;L.look=90;say(o,"Man down! By the "+(F.rennerZone(q.pos.x,q.pos.y||0,q.pos.z).replace(/^.*:/,"")||"wall")+"!");break;}
    if(L.look>0)L.look-=t;if(L.grace>0){L.grace-=t;if(!armed())return;}
    const gun=armed(),ok=F.rennerMay(zone,L.pass&&L.pass.kind,d)&&!(gun&&zone!=="out"&&zone!=="gate"),range=(d.night?30:42)*(L.look>0||L.alarm>0?1.4:1),see=C.brain&&C.brain.perception&&C.brain.perception.awareness;
    if(L.alarm>0){let seen=false;for(const q of men)if(q._renner&&!q.dead&&see&&C.brain.perception.sees(q,a,{range:70,fovHalf:3.2})){seen=true;L.seenBy=q;break;}L.alarm=seen&&zone!=="out"?45:L.alarm-t*(zone==="out"?2.2:1);if(seen)L.lastSeen={x:p.pos.x,z:p.pos.z};if(L.alarm<=0){L.alarm=0;L.look=120;L.seenBy=null;}return;}
    if(ok||!see){L.shown=null;return;}
    // in his own men's black, at a distance, you are one of them
    const w=worn(),black=!!w&&w.id==="security"&&!gun;
    for(const q of men){
      if(q.dead||q.ko>0||q._ladder||q.surrender||q.state==="flee")continue;const n=Math.hypot(q.pos.x-p.pos.x,q.pos.z-p.pos.z);if(black&&n>3.4||n>range)continue;if(Math.abs((q.pos.y||0)-y)>2.6)continue;
      if(see(q,a,t,{range,fovHalf:q._renner?1.15:1.0,reason:1,speed:p.speed||0})<1)continue;
      if(!q._renner){if(q._cried)continue;q._cried=1;say(q,q._rennerStaff==="cook"?"You! Out of my kitchen!":"There's somebody in the house!");L.look=60;if(++L.cries>1||gun)P.alarm(q);else L.lastSeen={x:p.pos.x,z:p.pos.z};continue;}
      if(gun||L.shownOut>0||zone==="count"||/count|upstairs|den|guns/.test(zone)){P.alarm(q);return;}
      if(men.some(m=>m._ladder))continue;
      if(C.cityLadder)C.cityLadder.begin(q,"trespass",{armed:true,lines:LINES,inside:()=>!F.rennerMay(F.rennerZone(p.pos.x,p.pos.y||0,p.pos.z),L.pass&&L.pass.kind,P.now()),outDir:()=>{const x=P.x+W.x1+8-p.pos.x,z=P.z+P.gate.z-p.pos.z,l=Math.hypot(x,z)||1;return{x:x/l,z:z/l};},
        onAct:(m,r)=>{L.shownOut=(L.shownOut||0)+1;L.grace=16;P.openGate(14);if(armed()||r&&r.act==="shoot"||L.shownOut>1){P.alarm(m,"Enough!");return true;}return false;},onEnd:()=>{L.shownOut=(L.shownOut||0)+1;P.openGate(12);}});
      else P.alarm(q);
      return;
    }
  };
  // where they last saw you is where the man on the round goes next (renner.js asks before each leg)
  P.sendTo=(L,r)=>L.lastSeen&&(L.alarm>0||L.look>70)&&r.id==="roundN"&&Math.abs(L.lastSeen.x-P.x)<70&&Math.abs(L.lastSeen.z-P.z)<54?L.lastSeen:null;

  // ---- what one can say at the gate, and at the steel door
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"renner-gate",kind:"rennergate",prio:8,
      list:(ctx,px,pz)=>{const L=P.life;if(!L||L.alarm>0||Math.abs(px-P.x)>90||Math.abs(pz-P.z)>80)return null;const o=[];const q=L.gateman;if(q&&!q.dead&&!(q.ko>0)&&!q.rage&&!q._ladder&&Math.hypot(q.pos.x-px,q.pos.z-pz)<6)o.push({who:"gate",ped:q,x:q.pos.x,y:1.2,z:q.pos.z});const s=P.service;if(Math.abs(P.x+s.x-px)<3&&Math.abs(P.z+W.z0-pz)<3)o.push({who:"door",x:P.x+s.x,y:1.2,z:P.z+W.z0});return o.length?o:null;},
      reach:r=>r.who==="gate"?5.4:2.6,dot:()=>-.2,name:r=>r.who==="gate"?C.cityPersonTitle&&C.cityPersonTitle(r.ped)||r.ped.name||"":"Kitchen door",
      verbs:[
        {id:"renner-expected",slot:"e",prio:9,label:()=>"Ask to enter",canShow:r=>r.who==="gate"&&!(P.life.pass&&P.life.pass.kind!=="kitchen"),onSelect:r=>{const L=P.life,d=P.now(),w=worn();
          if(L.pass){P.openGate(12);return;}if(armed()){say(r.ped,"You're not coming in here with a gun.");return;}
          if(!d.partyNight){say(r.ped,d.away?"He's not here. He's in town every afternoon.":"Nobody gets in without an invitation.");return;}if(!d.party){say(r.ped,d.n<20?"The party starts at eight. You'll need to dress up.":"It's over. Go home.");return;}
          if((L.shownOut||0)>0){say(r.ped,"No way. We already threw you out once.");return;}if(!P.dressed(w)){say(r.ped,"Dressed like that? No.");return;}
          L.pass={kind:"guest"};P.openGate(14);say(r.ped,"Good evening. Follow the lights, the party's on your left.");}},
        {id:"renner-in",slot:"e",prio:9,label:()=>"Open gate",canShow:r=>r.who==="gate"&&!!P.life.pass&&P.life.pass.kind!=="kitchen",onSelect:()=>P.openGate(14)},
        {id:"renner-whose",slot:"q",prio:7,label:()=>"Ask owner",canShow:r=>r.who==="gate"&&!(P.D&&P.D.book==="you"),onSelect:r=>{const d=P.now();say(r.ped,["This is Mr. Renner's house. Move along.",d.away?"He's not home until five. Move along.":"Somebody who doesn't want visitors.",d.partyNight?"There's a party tonight. Not for you.":"This is a private road, buddy."][(C.dayCount?C.dayCount():0)%3]);}},
        {id:"renner-delivery",slot:"e",prio:9,label:()=>"Deliver",canShow:r=>r.who==="door"&&!P.life.pass,onSelect:()=>{const L=P.life,d=P.now();if(!d.delivery){note(d.staff?"Nobody answers. Deliveries come at 10:30 in the morning.":"Nobody answers. The kitchen's empty right now.",3);return;}if(armed()||!P.working(worn())){note("The cook takes one look at your clothes and won't let you in. You need work clothes.",3);return;}L.pass={kind:"kitchen"};L.svcT=12;note("\"Just put it on the table. And wipe your feet.\"",3);}},
      ]});
  }
  let clock=0;
  if(C.onUpdate)C.onUpdate(41.88,dt=>{
    const L=P.life,p=C.player&&C.player.pos;if(!L||!p||g.mode&&g.mode!=="city")return;wire();if(Math.abs(p.x-P.x)>230||Math.abs(p.z-P.z)>230)return;
    if((clock-=dt)<=0){clock=.5;L.day=P.now();L.cries=L.cries||0;}
    doors(L,L.day||P.now(),dt);ram(L);
    // a guest with his word given, or his own people: the gate does not make them wait
    if(L.pass&&L.pass.kind!=="kitchen"&&!L.broken&&Math.hypot(p.x-P.x-W.x1,p.z-P.z-P.gate.z)<9)P.openGate(4);
  });
  if(C.onNewDay)C.onNewDay(()=>{const L=P.life;if(L){L.shownOut=0;L.cries=0;L.pass=L.pass&&/hand|friend/.test(L.pass.kind)?L.pass:null;}});
})(window.CBZ);

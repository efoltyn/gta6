/* Who wants it off you, on the road between two towns. (What it is: goods.js. What it is worth: trade.js)

   By night there is a car across the road, and a man who waves. Whoever stops for him learns that there are three of them.
   Or somebody at the yard has seen what you loaded: two lights in the mirror that stay as far off as they are, and when you
   stop, they stop. They want what is in the back, not you. They carry it over to their own pickup, half a dozen crates of it
   and no more, for a road is not a place to stay; and then it is on THEIR truck, on the same road, and you know where it goes.

   What one can do: let them. Drive on, with holes in it. Draw. Or let them load, and go after them. The militants at their
   block take it the same way (city/militantroad.js), and theirs stands beside the road until somebody fetches it.

   And by day the lorries that keep these towns alive drive there too, with what the next town has not got. Nobody guards them.

     F.carryOff(men, from, to, most, done)   by hand, crate by crate: from a car to a car or to a place
     F.roadRoll(o)                           what waits for him, a pure step: {night, load, tip, m} -> "" | "trap" | "follow"
     F.roadmen                               the one that is on now                                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier,L=C&&C.loads;if(!F||!F.crates||!L)return;
  const g=C.game||{},K=F.crates,G=F.GOODS,hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const hour=()=>C.citySunHour?C.citySunHour():12,day=()=>C.dayCount?C.dayCount()|0:0,dark=()=>{const h=hour();return h>=20.5||h<5.4;},say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||3.2)),unseen=(x,z)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:F.height(x,z),z});
  const S=F.roadmen={mode:"",men:[],truck:null,decoy:null,t:0,cool:90,m:0,n:0,tip:0,why:""};
  const worth=c=>c?L.inCar(c).reduce((s,b)=>s+(b.goods.id?G[b.goods.id].worth:60),0):0;
  const ok=m=>m&&!m.dead&&!m._gone&&!(m.ko>0)&&!m.restraint&&!/surrender|flee/.test(m.state||""),men=()=>S.men.filter(ok);
  const peopled=(x,z,m)=>F.packPeopled?F.packPeopled(x,z,m):F.places.some(q=>hyp(q[1]-x,q[2]-z)<330+m);

  /* ---------------------------------------------------------------- by hand. Every man goes to the tail of the one, takes the last crate in both
     arms, goes to the tail of the other, sets it down in it. One who is shot lets it fall where he stands.                                 */
  const JOBS=[];
  F.carryOff=(who,from,to,most,done)=>{const j={who:who.filter(Boolean),from,to,left:most,done,t:0,n:0};for(const m of j.who)m._carry={leg:0,at:0};JOBS.push(j);return j;};
  const walk=(m,x,z)=>{if(!m._post&&C.cityPostStand){m.controlled=false;C.cityPostStand(m,{x,z,kind:"watch",relaxed:true,minStars:9,leash:400,radius:.45,tag:"roadmen"});}if(m._post){m._post.x=x;m._post.z=z;}};
  const pose=(m,p)=>{if(m&&m.char&&C.setCharPose&&m.char.pose!==p)C.setCharPose(m.char,p);};
  const fell=m=>{for(const b of L.all())if(b.by===m){const p=m.pos;L.down(b,p.x+.4,Math.max(0,F.height(p.x,p.z)),p.z,b.rot);return b;}return null;};
  const near=(p,q)=>hyp(p.x-q.x,p.z-q.z);
  function carry(j,dt){
    j.t+=dt;const car=!!j.to.pos,tb=car?K.tail(j.to):j.to;let busy=0;
    for(const m of j.who){const q=m._carry;if(!q)continue;if(!ok(m)||m.rage){fell(m);m._carry=null;continue;}
      busy++;const a=q.leg?tb:K.tail(j.from),d=near(m.pos,a);if(d>1.5){walk(m,a.x,a.z);q.at=0;continue;}if((q.at+=dt)<.45)continue;q.at=0;
      if(!q.leg){const b=j.left>0&&near(j.from.pos,j.p0||(j.p0={x:j.from.pos.x,z:j.from.pos.z}))<3&&L.inCar(j.from).filter(b=>!b.fly).sort((a,b)=>b.slot-a.slot)[0];if(!b||!L.arms(b,m)){m._carry=null;busy--;continue;}j.left--;q.b=b;q.leg=1;}
      else{const b=q.b;if(b&&b.by===m){const y=Math.max(0,F.height(a.x,a.z));if(car){L.down(b,m.pos.x,y+1,m.pos.z,b.rot);if(!L.hand(b,j.to,L.place(j.to),0))L.down(b,a.x+(j.n%3)*.6,y,a.z,b.rot);}else L.down(b,a.x+(j.n%3)*.64,y+((j.n/3|0)%3)*L.H,a.z+((j.n/9)|0)*.5,b.rot);b.goods.taken=true;j.n++;}q.leg=0;q.b=null;}
    }
    if(!busy||j.t>78){for(const m of j.who){fell(m);m._carry=null;}JOBS.splice(JOBS.indexOf(j),1);if(j.done)j.done(j);}
  }

  // ---------------------------------------------------------------- the road he is on: which, and which way
  function road(p,h){for(const [n,[a0,b0,u,v]] of (F.routes||[]).entries()){const along=a0!==u,W=F.way(n),t0=along?p.x:p.z;if(W.bends.some(q=>q[1]>t0-300&&q[0]<t0+300))continue;/* (they lie in wait where a man sees them too late, and the car across the road stands square to it: not in a curve) */const a=along?a0:a0+W.off(t0),b=along?b0+W.off(t0):b0,o=along?Math.abs(p.z-b):Math.abs(p.x-a),t=along?p.x:p.z,lo=Math.min(along?a0:b0,along?u:v),hi=Math.max(along?a0:b0,along?u:v);if(o>13||t<lo||t>hi)continue;const s=(along?Math.sin(h):Math.cos(h))<0?-1:1;return{along,s,c:along?b:a,t,lo,hi,at:(n,side)=>{const q=t+s*n;return along?{x:q,z:b+(side||0)*s,in:q>lo+20&&q<hi-20}:{x:a-(side||0)*s,z:q,in:q>lo+20&&q<hi-20};},h:along?s*Math.PI/2:s>0?0:Math.PI};}return null;}
  function make(x,z,h,name,color){const c=C.cityAddParkedCar&&C.cityAddParkedCar(x,z,h,{modelName:name,color,force:true});if(!c||!c.pos)return null;c._persist=true;c.npcDriver=null;if(c._deferred)try{C.cityDispatchCar(c);}catch(e){}return c;}
  // (the three who lie in wait are made a piece at a time before the car across the road is there: manReady, city/occupy.js cityPostAhead)
  const AHEAD=[];
  const manReady=p=>{if(!C.cityPostAhead)return true;if(!AHEAD.length)AHEAD.push({},{},{});return AHEAD.map((H_,k)=>man(p.x,p.z,k,H_)).every(Boolean);};
  function man(x,z,k,ask){const W=["Shotgun","Pistol","Pistol"][k%3],H_=!ask&&AHEAD[k]&&AHEAD[k].J&&AHEAD[k].J.done?AHEAD[k]:null,post=ask?C.cityPostAhead.bind(null,ask):H_?C.cityPostSoon.bind(null,H_):C.cityPostNpc,m=C.cityPostNpc&&post(x,z,{src:"roadmen",kind:"civilian",archetype:"laborer",outfit:["hoodie","work","hoodie"][k%3],aggr:.75,armed:true,weapon:W,hp:105,wealth:.2,behavior:"defensive"});if(ask)return m!==false;if(H_)AHEAD[k]={};if(!m)return null;F.part(m);m.ammo=30;m.job="highwayman";m._roadman=1;if(C.actorHolster)C.actorHolster(m,true);walk(m,x,z);return m;}
  const gone=m=>{if(!m)return;fell(m);if(m.dead)return;if(C.cityPostRelease)try{C.cityPostRelease(m,"off");}catch(e){}if(C.cityUnpostNpc)C.cityUnpostNpc(m);};
  const roll=c=>{c._propParked=false;c._crewIn=true;c.ai=true;c.abandoned=false;c.road=null;};
  const drive=(c,to,v)=>{roll(c);if(C.cityRouteDrive)C.cityRouteDrive(c,Object.assign({topV:v||17,offRoadTopV:9,allowOffRoad:true,stopDist:6,dirty:true},to.target?{mode:"pursuit",target:to.target}:{mode:"goto",goalX:to.x,goalZ:to.z}));};
  const stop=c=>{if(C.cityClearRouteDrive)C.cityClearRouteDrive(c,false);c._routeDrive=null;c.ai=false;c.v=0;c.vx=0;c.vz=0;c.road=null;c._propParked=true;};
  function end(why){for(const j of JOBS.slice())if(j.mine){j.done=null;for(const m of j.who){fell(m);m._carry=null;}JOBS.splice(JOBS.indexOf(j),1);}S.why=why;S.mode="left";S.t=0;S.cool=dark()?300:420;}
  // what is left of it goes when nobody looks: men who live walk off, a car nobody took is gone in the morning
  function clear(all){
    const p=C.player.pos,away=(o,n)=>all||!o||hyp(o.x-p.x,o.z-p.z)>n&&unseen(o.x,o.z);let left=0;
    S.men=S.men.filter(m=>{if(!m||m._gone||m.dead)return false;if(away(m.pos,60)){gone(m);return false;}left++;return true;});
    for(const k of ["truck","decoy"]){const c=S[k];if(!c)continue;if(c.player||c.owned||c.stolen||c.dead){S[k]=null;continue;}if(all||away(c.pos,130)&&F.vehicleHidden(c)){for(const b of L.inCar(c))L.gone(b);if(C.cityScrapCar)C.cityScrapCar(c);S[k]=null;}else left++;}
    if(!left)S.mode="";
  }

  // ---------------------------------------------------------------- what the next half kilometre holds
  F.roadRoll=o=>{if(!(o.m>=420))return"";const r=H(o.k*3.7+o.d*17,o.k,0xf01);if(o.tip&&o.load>250)return r<.5?"follow":"";if(o.night)return r<(o.load>200?.36:.05)?(H(o.k,o.d,0xf02)<.62?"trap":"follow"):"";return o.load>1500&&r<.09?"follow":"";};
  // o: {force: he cannot see (he sleeps), far: how far on, side: how far to the right it stands} (coach.js)
  function trap(R,o){
    o=o||{};const B=C.pedDrawBand?C.pedDrawBand():null,n=o.far||Math.max(phone?165:200,B?B.post+8:0),q=R.at(n,o.side||2.2),b=R.at(n-17,10.8),e=R.at(n+46)     /* (past the last man one can see: nearer, on a phone, nobody may come into being before him, and no car ever stood there) */;if(!q.in||peopled(q.x,q.z,130)||!e.in||!o.force&&(C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,60)||!unseen(q.x,q.z)))return false;
    if((C.cityCars||[]).some(c=>c&&!c.dead&&c.pos&&hyp(c.pos.x-q.x,c.pos.z-q.z)<16))return false;
    S.decoy=make(q.x,q.z,R.h+1.25,"Bison Vista",0x6b6f73);S.truck=make(b.x,b.z,R.h+.1,                                                           /* (its tail to whoever stops: a dozen steps from yours, and its nose to the road out) */
      "Bison Rampart",[0x3a3f38,0x5c4a3a,0x2f3a46][S.n%3]);if(!S.decoy||!S.truck){clear(true);return false;}
    const w=R.at(n-5,1),u=R.at(n-17,13.4),v=R.at(n-11,13.2);S.men=[man(w.x,w.z,1),man(u.x,u.z,0),man(v.x,v.z,2)].filter(Boolean);if(S.men.length<2){clear(true);return false;}
    S.at={x:q.x,z:q.z};S.mode="trap";S.t=0;S.R=R;S.best=1e9;return true;
  }
  function follow(R){
    const q=R.at(-(phone?120:150),2.4);if(!q.in||peopled(q.x,q.z,20)||!unseen(q.x,q.z))return false;const c=make(q.x,q.z,R.h,"Bison Rampart",0x24282c);if(!c)return false;S.truck=c;S.men=[];S.mode="follow";S.t=0;S.near=0;S.R=R;drive(c,{target:C.city.playerActor},20);return true;
  }
  const actor=()=>C.city&&C.city.playerActor;
  function aim(m){m.poseAimBack=true;if(C.gunDiscipline&&C.gunDiscipline.trigger)try{C.gunDiscipline.trigger(m,"ward",3);}catch(e){}}
  const draws=m=>{if(m._holstered&&C.actorHolster)C.actorHolster(m,false);aim(m);};
  function fight(){for(const m of men()){m._carry=null;fell(m);pose(m,"stand");m.poseAimBack=false;if(m._holstered&&C.actorHolster)C.actorHolster(m,false);m.controlled=false;if(C.cityPostRelease&&m._post)C.cityPostRelease(m,"fight");m.rage=actor();m.state="fight";}S.mode="fight";S.t=0;}
  function hold(){
    if(F.coach&&F.coach.heldUp&&F.coach.heldUp(S))return;                                             // (a whole coach of people: coach.js)
    S.mode="hold";S.t=0;const p=C.player.pos,c=S.car=yours(),L0=men();S.p0={x:p.x,z:p.z};for(const m of L0){draws(m);pose(m,"stand");}offers(L0[0]);
    say(L0[1]||L0[0],worth(c)?["Hands where I can see them! We just want what's in the back!","Stay in the car! Hands on the wheel! This'll only take a minute."][S.n%2]:"Hands where I can see them! Give me your money!",4);if(C.cityHudDirty)C.cityHudDirty();
  }
  const yours=()=>{if(C.player.driving&&C.player._vehicle)return C.player._vehicle;const p=C.player.pos;let b=null,bd=16;for(const c of C.cityCars||[])if(c&&!c.dead&&c!==S.truck&&c!==S.decoy&&c.pos&&(c.owned||c.stolen||L.inCar(c).some(q=>q.goods.mine))){const d=hyp(c.pos.x-p.x,c.pos.z-p.z);if(d<bd){bd=d;b=c;}}return b;};
  function takeIt(){
    if(S.mode!=="hold")return;const c=S.car,L0=men();if(!L0.length)return;
    if(!c||!L.inCar(c).length){const n=Math.min(600,Math.round((g.cash||0)*.6));if(n>0){if(C.city.addCash)C.city.addCash(-n);L0[0].cash=(L0[0].cash||0)+n;if(C.sfx)C.sfx("coin");}say(L0[0],n>20?"That'll do. Get out of here.":"You've got nothing? You've got to be kidding me.");leave();return;}
    S.mode="take";S.t=0;const two=L0.slice(-2),j=F.carryOff(two,c,S.truck,6,q=>{if(S.mode!=="take")return;S.got=q.n;if(!men().length)return;say(men()[0],q.n>=4||!q.left?"That's enough! Get in!":q.n?"Leave the rest! Get in!":"Forget it. Get in!");leave();});j.mine=true;const m=L0.find(q=>!two.includes(q));if(m)draws(m);
  }
  // into their pickup and off, the way you came from or the way you were going: the further town
  // (whoever was painted at the wheel while it drove behind you is one of the two who got out: the seat is theirs again)
  function leave(){const c=S.truck;S.mode="board";S.t=0;S.ask=0;S.sat=false;if(c){c._crewIn=false;c.npcDriver=null;if(C.carOccupancyClear)try{C.carOccupancyClear(c);}catch(e){}}for(const m of men()){m.poseAimBack=false;pose(m,"stand");}if(!c||c.dead){end("no truck");return;}}
  const SEATS=["driver","shotgun","rearR"];
  function board(dt){
    const c=S.truck,L0=men();if(!c||c.dead||!L0.length){end("nobody left");return;}const sits=m=>m._cbzSeat&&m._cbzSeat.veh===c&&!m._cbzArc;
    if((S.ask-=dt)<=0){S.ask=2;L0.slice(0,3).forEach((m,k)=>{if(sits(m)||m._cbzArc)return;if(C.boarding&&C.boarding.board&&near(m.pos,c.pos)<5.5){if(m._post&&C.cityPostRelease)C.cityPostRelease(m,"board");m.controlled=true;C.boarding.board(m,c,{slot:SEATS[k],role:k?"partner":"driver"});}else{const h=c.heading||0,s=k%2?-1:1;walk(m,c.pos.x+Math.cos(h)*2*s,c.pos.z-Math.sin(h)*2*s);}});}
    // (who is at the door and does not get in by it gets in all the same)
    if(S.t>10&&!S.sat){S.sat=true;L0.slice(0,3).forEach((m,k)=>{if(sits(m)||near(m.pos,c.pos)>6)return;if(m._cbzArc&&C.boarding&&C.boarding.alight)try{C.boarding.alight(m);}catch(e){}if(m._post&&C.cityPostRelease)C.cityPostRelease(m,"board");m.controlled=true;m.inCar=c;let ok2=false;try{ok2=!!(C.carOccupancySeat&&C.carOccupancySeat(c,SEATS[k],m,{armed:true,spawned:false}));}catch(e){}if(ok2)m._cbzSeat=m._cbzSeat||{veh:c,id:SEATS[k]};});}
    if(sits(L0[0])&&(L0.slice(1,3).every(sits)||S.t>12)||S.t>20){
      const d=L0[0];if(!sits(d)&&!unseen(d.pos.x,d.pos.z)){say(d,"Leave it! Run!");for(const m of L0){if(sits(m)&&C.boarding&&C.boarding.alight)try{C.boarding.alight(m);}catch(e){}if(m._post&&C.cityPostRelease)C.cityPostRelease(m,"run");m.controlled=false;if(C.leave&&C.leave.go)C.leave.go(m,{tag:"roadmen"});}end("on foot");return;}S.men=S.men.filter(m=>{if(sits(m)||!ok(m))return true;if(unseen(m.pos.x,m.pos.z)){gone(m);return false;}return true;});
      c.npcDriver=d;d.inCar=c;c.abandoned=false;const R=S.R,far=R?R.at((S.n%2?-1:1)*1400):{x:c.pos.x+900,z:c.pos.z};S.goal={x:Math.max(-3500,Math.min(5000,far.x)),z:Math.max(-3800,Math.min(2800,far.z))};drive(c,S.goal,17);S.mode="off";S.t=0;S.tick=0;}
  }
  function step(dt){
    const P=C.player,p=P.pos,c=S.truck,L0=men(),me=P.driving&&P._vehicle,v=me?Math.abs(me.v||0):P.speed||0;S.t+=dt;
    if(P.dead&&!/left|off/.test(S.mode)){end("he is dead");return;}if(S.mode==="coach")return;
    if(/trap|hold|take|board/.test(S.mode)){if(!L0.length){end("all of them");return;}if(L0.some(m=>m.rage)||L0.length<S.men.filter(Boolean).length&&S.men.some(m=>m&&m.dead)){fight();return;}
      if(S.mode!=="trap"&&S.mode!=="board"&&S.t>.6&&C.cityHasGun&&C.cityHasGun()&&C.isAimingWeapon&&C.isAimingWeapon()){fight();return;}}
    if(S.mode==="trap"){
      const m=L0[0],d=hyp(S.at.x-p.x,S.at.z-p.z);S.best=Math.min(S.best,d);if(d<95&&m){if(C.charPoses&&C.charPoses.kinWave)pose(m,"kinWave");if((S.shout=(S.shout||0)-dt)<=0){S.shout=5;say(m,["Stop! Please, stop!","My car won't start! Can you help me?","Hey! Hey! Over here!"][S.n++%3]);}}
      if(d<30&&v<1.4){if((S.stop=(S.stop||0)+dt)>.7){S.stop=0;hold();}return;}S.stop=0;
      // (past them: they had hoped for somebody kinder)
      if(S.best<34&&d>S.best+16&&v>4){say(L0[1]||m,"After him!");S.men.forEach((q,k)=>{if(k&&ok(q)){draws(q);q.rage=actor();q.controlled=false;q.state="fight";}});end("drove through");return;}
      if(d>420||S.t>150)end("he never came");return;
    }
    if(S.mode==="follow"){
      if(!c||c.dead||c.player){end("their car is gone");return;}const d=hyp(c.pos.x-p.x,c.pos.z-p.z);if(d>330||S.t>200){end("lost him");return;}
      if(peopled(p.x,p.z,-20)&&S.t>8||(g.wanted|0)>1){end("lamps");return;}                        // (a town: they turn off)
      if((S.tick=(S.tick||0)-dt)<=0){S.tick=.6;const r=c._routeDrive;if(d<13&&v<2.5||d<9){if(!S.halt){S.halt=true;stop(c);S.t=Math.max(S.t,9);}}else{S.halt=false;if(!r)drive(c,{target:actor()},20);if(c._routeDrive)c._routeDrive.topV=d>75?26:v<2.5?9:d<48?Math.max(7,v-1.5):Math.max(9,v+1.5);}}
      if(S.halt){if(v>4){S.halt=false;drive(c,{target:actor()},20);return;}if((S.near+=dt)>1){S.near=0;const h=c.heading||0;for(let k=0;k<2;k++){let m=null;const s=k?-1:1;if(C.carOccupancySeat&&c._occFrame){m=man(c.pos.x+Math.cos(h)*2*s,c.pos.z-Math.sin(h)*2*s,k);if(m){if(C.cityPostRelease)C.cityPostRelease(m,"in");m.controlled=true;if(C.carOccupancySeat(c,k?"shotgun":"driver",m)&&C.carOccupantStepOut)C.carOccupantStepOut(c,m,{stumble:false,leaveOpen:false});m.controlled=false;}}else m=man(c.pos.x+Math.cos(h)*2*s,c.pos.z-Math.sin(h)*2*s,k);if(m)S.men.push(m);}if(C.carOccupancyClear&&!c._occFrame)C.carOccupancyClear(c);if(S.men.length)hold();else end("nobody in it");}}
      return;
    }
    if(S.mode==="hold"){
      // one at your door, one at the back of it
      const w=S.car||{pos:p,heading:0},h=w.heading||0,a={x:w.pos.x+Math.cos(h)*2.1,z:w.pos.z-Math.sin(h)*2.1},b=S.car?K.tail(S.car):{x:p.x+2,z:p.z};L0.forEach((m,k)=>{if(m._post)walk(m,k?b.x+(k-1)*1.4:a.x,k?b.z:a.z);aim(m);});
      if(hyp(p.x-S.p0.x,p.z-S.p0.z)>11&&v>3){say(L0[0],"Shoot the tires! Shoot the tires!");L0.forEach(draws);L0.forEach(m=>{m.rage=actor();m.controlled=false;m.state="fight";});end("drove off");return;}
      if(S.t>(P.driving?6:12))takeIt();return;
    }
    if(S.mode==="take"){if(S.car&&S.car.player&&v>4){say(L0[0],"Forget it, he's gone!");for(const j of JOBS)if(j.mine)j.left=0;leave();}else if(S.t>90)leave();return;}
    if(S.mode==="board"){board(dt);return;}
    if(S.mode==="off"){
      const d=c?hyp(c.pos.x-p.x,c.pos.z-p.z):0,m=c&&c.npcDriver;if(!c||c.dead||c.player||!m||m.dead||m.ko>0||m.inCar!==c&&S.t>2){for(const q of L0){if(q.inCar)q.inCar=null;}end("stopped them");return;}
      if((S.tick-=dt)<=0){S.tick=1.2;if(!c._routeDrive)drive(c,S.goal,17);}if((d>460||S.t>240)&&F.vehicleHidden(c)){for(const b of L.inCar(c))L.gone(b);const kept=S.got;end("away with it");if(kept&&C.city.note)C.city.note("They got away with "+(kept>1?kept+" crates":"a crate")+".",3);}return;
    }
    if(S.mode==="fight"){if(!L0.length)end("all of them");else if(S.t>40||Math.min(...L0.map(m=>near(m.pos,p)))>110)end("he got away");return;}
    if(S.mode==="left"&&S.t>3)clear(P.dead);
  }

  /* ---------------------------------------------------------------- a lorry by day: from the town that makes it to the one that has none
     (Six to eight crates in an open bed and one man at the wheel. If it gets there, that town has them.)                              */
  const V=F.haul={car:null,t:0,wait:40,n:0};
  function lorry(dt,p,R){
    const c=V.car;if(!c){if((V.wait-=dt)>0||dark()||!R||S.mode||(g.wanted|0)>0)return;V.wait=20;const side=V.n%2?1:-1,q=R.at(Math.max(230,Math.min(460,(C.sight?C.sight().far:0)+8)),side>0?-2.8:2.8);         // (coming towards you, or before you on the same road: one catches up with it)
      if(!q.in||peopled(q.x,q.z,60)||!unseen(q.x,q.z)||C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,80))return;
      const h=R.h+(side>0?Math.PI:0),e=R.at(side>0?-1600:1900),i=F.trade.near(e.x,e.z),w=F.trade.want(i).filter(x=>x.have<=5)[0];if(!w)return;const k=make(q.x,q.z,h,V.n%3===1?"Bison Hauler":"Bison Rampart",[0xb9b8b0,0x7a2f2a,0x3f6b57,0xc9a23a][V.n%4]);if(!k)return;V.n++;
      const n=5+Math.floor(H(V.n,day(),0xf03)*4);for(let j=0;j<n;j++){const b=L.put(q.x,.6,q.z,{id:w.id,of:"haul"});if(!b)break;if(!L.hand(b,k,L.place(k),0)){L.gone(b);break;}}V.car=k;V.t=0;V.to=i;V.goal={x:F.places[i][1],z:F.places[i][2]};drive(k,V.goal,14);V.wait=150;return;}
    V.t+=dt;if(c.dead||c.player||c.stolen||!c._crewIn&&V.t>5&&!c.npcDriver&&!c._routeDrive){V.car=null;V.wait=260;return;}
    const d=hyp(c.pos.x-p.x,c.pos.z-p.z),there=hyp(c.pos.x-F.places[V.to][1],c.pos.z-F.places[V.to][2])<150;if(d>150&&(d>430||there||V.t>200)&&F.vehicleHidden(c)){const B=L.inCar(c);if(B.length&&B[0].goods.id&&B[0].goods.of==="haul")F.trade.sold(V.to,B[0].goods.id,B.length);for(const b of B)L.gone(b);if(C.cityScrapCar)C.cityScrapCar(c);V.car=null;V.wait=170;}
  }

  // ---------------------------------------------------------------- the word on the man at your door, and the clock
  let wired=false,acc=0,world=null;
  // (at the wheel nothing is asked of him: who sits still has said yes, and there is no room for a word between the pedals. On foot it stands by the thumb)
  const word=()=>S.car&&L.inCar(S.car).length?"Give cargo":"Give money";
  function offers(m){if(!m||m._roadWord||!C.interactions||!C.interactions.registerFor)return;m._roadWord=true;C.interactions.registerFor(m,{id:"road-let",slot:"e",prio:130,forceYes:true,campaignSafe:true,label:word,canShow:()=>S.mode==="hold"&&!m.dead,onSelect:takeIt});}
  C.onUpdate(41.87,dt=>{
    const A=C.city&&C.city.arena,p=C.player&&C.player.pos;if(!A||!p||g.mode!=="city"||g.state&&g.state!=="playing")return;if(world!==A){world=A;S.men=[];S.truck=S.decoy=null;S.mode="";V.car=null;JOBS.length=0;}
    if((acc+=Math.min(dt||0,.1))<.1)return;const t=acc;acc=0;if(!wired){wired=true;(C.dockWords=C.dockWords||[]).push(()=>S.mode==="hold"&&S.t>.6&&!C.player.driving?{name:"",set:[{id:"road-let",label:word(),fn:takeIt}]}:null);}
    for(const j of JOBS.slice())carry(j,t);if(S.mode){step(t);}
    const c=C.player.driving&&C.player._vehicle,v=c?Math.abs(c.v||0):0,R=c&&v>6?road(p,c.heading||0):null;lorry(t,p,R);if(S.mode)return;
    if(S.cool>0)S.cool-=t*(S.tip&&S.cool>25?6:1);if(S.tip>0)S.tip-=t;if(!R||peopled(p.x,p.z,40))return;S.m+=v*t;if(S.m<420||S.cool>0)return;
    if(S.due!=null){if(!manReady(p)&&(S.due-=t)>0)return;}
    const w=worth(c),k=S.due!=null?"trap":F.roadRoll({m:S.m,night:dark(),load:w,tip:S.tip>0,k:++S.n,d:day()});if(k==="trap"&&S.due==null&&!manReady(p)){S.due=4;return;}S.due=null;S.m=0;if(F.coach&&F.coach.car===c){if(k)trap(R,{side:4.8});}else if(k==="trap")trap(R)||follow(R);else if(k==="follow")follow(R);if(S.mode)S.tip=0;
  });
  // somebody at the yard counts what you load (goods.js)
  F.roadTip=cost=>{if(cost>=380&&H(day()*3.1,++S.n,0xf04)<(dark()?.6:.28))S.tip=400;};
  Object.assign(S,{trap,follow,hold,takeIt,step,road,worth,clear,end,jobs:JOBS,menNow:men,draws,aim,walk,fight,leave,make,roll,stop,pose,fell});
})(window.CBZ);

/* A COUNTRY HAS FALLEN, and one sees it on the steps of its house.

   Whoever comes there within a day finds a lorry at the kerb and four soldiers of the other flag. The one who ruled is on the
   porch with the hands up. It begins when he is near enough to see it, and it goes one of three ways:
     led out    cuffed, down the walk by the arm, into their lorry and away (city/custody.js)
     shot       on the lawn, with people looking on
     flees      across the lawn, and they shoot after whoever runs
   Whoever shoots the soldiers instead has a friend on those steps, and a country that knows his face.
   If it is HIS war, they hold the ruler there until he says: Arrest, Release, Keep mayor, Execute. Then somebody has to sit at the desk
   for him, and whom he names decides what comes in and how long the town puts up with it (realm.js GOV).
   After that two of them stand at the gate as long as the other flag flies, somebody else sits at the desk, and the town says what
   it has seen. It is on the news the same minute, for whoever was somewhere else.

     F.taken         { now: the scene | null, start(i), guards, decide(how, i), name(kind, i) }
     F.fell(i)       { day, by, how, old: [name, gender], seen } or null: how it fell last
   The fall itself is realm.js conquer(by, i); saved there: r[i].fell, r[i].gov (who sits there now: [name, gender])
   LOAD: after realm.js, seats.js, roadmen.js, chair.js                                                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.seats)return;
  const g=C.game||{},hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,E=()=>C.cityErrand,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,row=i=>{const w=C.cityWorldEnsure?C.cityWorldEnsure():null;return w&&w.realm&&w.realm.r[i]||null;},save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  const S=F.seats,at=(i,x,z)=>{const s=S[i],c=Math.round(Math.cos(s.ry)),n=Math.round(Math.sin(s.ry)),q={x:s.x+x*c+z*n,z:s.z-x*n+z*c};q.y=F.height?Math.max(0,F.height(q.x,q.z)):0;return q;},unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:(q.y||0)+1,z:q.z}),pp=()=>C.player&&C.player.pos,far=q=>{const p=pp();return p?hyp(p.x-q.x,p.z-q.z):1e9;};
  /* OFF THE STAGE: behind something, or further than anybody is drawn (peds.js pedDrawBand post, a hundred metres on a phone). `unseen` alone calls a
     place in front of him seen up to two hundred: whoever came up the straight road to Red Bluff looked at the gate all the way, and nobody stood there */
  const off_=C.cityFirstKit?C.cityFirstKit.offstage:unseen;F.offstage=off_;
  const say=(p,t,s)=>!!(p&&!p.dead&&F.speak&&F.speak(p,t,s||3.4)),gone=p=>!p||p.dead||(C.cityPeds&&!C.cityPeds.includes(p)&&!p._dormant),      // (asleep, far from everybody, is not gone: peds.js)
    up=p=>!gone(p)&&!(p.ko>0),face=(p,q)=>{if(C.cityPedFaceTo)safe(()=>C.cityPedFaceTo(p,q.x,q.z,1));},hands=(p,on)=>{if(p&&p.char){p.char.handsUp=!!on;p.char.surrender=!!on;}};
  const short=i=>Q.short(i),she=q=>q&&q[1]==="f";
  // ---------------------------------------------------------------- what their soldiers wear: each its own cloth, tape in the first colour of the flag on both arms
  const colour=i=>{const f=Q.LAND[i]&&Q.LAND[i].flag;return parseInt((f?f.colors.find(q=>q!=="#f4f1e8"&&q!=="#16181c")||f.colors[0]:"#b1202f").slice(1),16);};
  // (the cloth itself is each army's own: town_bases.js C.armyKits, which combatkit.js asks)
  // (H: the asker's note of this post, for whoever asks on a beat: he is made a piece at a time first, and there is nobody till then, H.J: city/occupy.js cityPostSoon)
  // (ask: is he ready, only that; the next F.soldier with the same H is him: city/occupy.js cityPostAhead)
  F.soldier=(by,q,o,H_,ask)=>{
    if(ask&&!C.cityPostAhead)return true;const p=C.cityPostNpc?safe(()=>(ask?C.cityPostAhead.bind(null,H_):H_&&C.cityPostSoon?C.cityPostSoon.bind(null,H_):C.cityPostNpc)(q.x,q.z,Object.assign({src:"realm",kind:"civilian",job:"soldier",archetype:"soldier",gender:"m",aggr:.8,wealth:.3,armed:true,weapon:F.arms&&F.arms.gunOf(by,Math.floor(H(q.x,q.z,0x502)*35))==="LMG"?"LMG":"Rifle",hp:130,behavior:"defensive"},o||{})),null):null;if(ask)return p!==false;if(!p)return null;
    p.organization="army:"+Q.id(by);p._land=by;p.ammo=Math.max(p.ammo||0,90);
    // (o.pieces: far off or not out of the door yet, he is dressed a piece at a time: core/loop.js inPieces)
    const K=C.combatKit,look={loadout:"rifleman",nation:Q.id(by),mark:colour(by),seed:Math.floor(H(q.x,q.z,0x501)*1e6)},gun=()=>{if(C.syncActorWeapon)safe(()=>C.syncActorWeapon(p));};
    if(p.char&&K&&o&&o.pieces&&K.wearSteps&&C.inPieces)C.inPieces((function*(){yield*K.wearSteps(p.char,look);yield 0;gun();})(),{name:"a soldier's kit",soon:true});
    else{if(p.char&&K)safe(()=>K.wear(p.char,look));gun();}
    if(q.face!=null&&p.group)p.group.rotation.y=q.face;return p;};
  const post=(p,q)=>{if(gone(p))return;p.controlled=false;if(C.cityPostStand)safe(()=>C.cityPostStand(p,{x:q.x,z:q.z,face:q.face,kind:"watch",relaxed:true,minStars:9,leash:60,radius:.5,tag:"realm"}));if(p._post){p._post.x=q.x;p._post.z=q.z;}},off=p=>{if(gone(p))return;if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"off"));if(C.cityUnpostNpc)C.cityUnpostNpc(p);};

  // ---------------------------------------------------------------- it falls: the names, the news, the chair
  const HOW=["led","shot","fled"];
  F.fell=i=>{const r=row(i);return r&&r.fell||null;};
  const mint=(i,d,k)=>{const f=H(i,d,0x60+k)<.4?"f":"m",rng=C.seedStream?C.seedStream("governor:"+i+":"+d):()=>H(i,d,0x77);return[C.cityMintName?safe(()=>C.cityMintName(rng,f),"")||"Sam Holt":"Sam Holt",f];};
  let BASE=null;
  function names(){if(!F.mayors)return;if(!BASE)BASE=F.mayors.slice();for(let i=1;i<Q.N;i++){const r=row(i);F.mayors[i]=r&&r.gov||BASE[i];}}
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));};
  const talk=(i,by,L)=>{const P=C.presidency;if(P&&P.emit)safe(()=>P.emit("realm",{holler:L}));};
  Q.on.push((what,o)=>{
    const {by,i}=o,r=row(i);if(!r)return;names();const old=(F.mayors&&F.mayors[i]||["the mayor","m"]).slice(),me=Q.yours(by),mine=C.polity&&safe(()=>C.polity.get(F.townId(i)).office.holder==="player",false);
    if(what==="taken"){
      const h=H(i*7+by,day(),0x5a1),arms=Q.LAND[by].arms,how=me?"ask":h<arms*.45?"shot":h<arms*.45+.34?"fled":"led";
      r.fell={day:day(),by,how,old,seen:false};r.gov=me?old:mint(i,day(),1);if(me)r.gk="old";if(how==="shot")Q.stir(i,-15);names();if(mine&&F.chair&&F.chair.lose)safe(()=>F.chair.lose(i,"war"));if(me&&F.chair&&F.chair.win)safe(()=>F.chair.win(i));else if(C.officials&&C.officials.reseat)safe(()=>C.officials.reseat(F.townId(i)));
      wire(short(by)+" has taken "+short(i)+" and raised its flag over the mayor's house.");talk(i,by,[{kind:"press",text:short(by)+" has taken "+short(i)+"."},{kind:"citizen",text:"There are soldiers all over "+short(i)+". They just went into the mayor's house."},{kind:"citizen",text:"Are we next? Because it feels like we're next."}]);
    }else if(what==="freed"){
      r.fell=null;r.gov=mint(i,day(),2);names();if(mine&&F.chair&&F.chair.lose)safe(()=>F.chair.lose(i,"rose"));if(C.officials&&C.officials.reseat)safe(()=>C.officials.reseat(F.townId(i)));if(T.now&&T.now.i===i)end();
      wire(o.why==="rose"?short(i)+" has driven out "+short(by)+"'s soldiers after an uprising.":short(by)+" has pulled its soldiers out of "+short(i)+".");talk(i,by,[{kind:"press",text:short(i)+" is free again."}]);
    }
    const t=F.towns&&F.towns[i];if(t&&t.mayor)t.mayor._stale=true;news();save();
  });
  // what one hears of it: in the town itself, and in the one that did it (locals.js tells each line twice)
  let SAYS=[];
  const TOLD={led:n=>"They brought "+n[0]+" out the front door in handcuffs and put them in a truck. Nobody knows where they went.",shot:n=>"They shot "+n[0]+" right there on the front lawn, in broad daylight. My son saw the whole thing.",fled:n=>n[0]+" got away. Took off running across the lawn. I would've done the same.",ask:n=>"They've got "+n[0]+" on the porch with hands up. I think they're waiting for orders.",kept:n=>"They let "+n[0]+" stay in office. He just does whatever they tell him now.".replace("He",n[1]==="f"?"She":"He"),free:n=>"They let "+n[0]+" go. I couldn't believe it.",saved:n=>"Somebody shot four of the soldiers at the mayor's house, and "+n[0]+" got away. The rest of them are still up at the base."};
  function news(){
    const N=F.localNews;if(!N)return;for(const q of SAYS){const k=N.indexOf(q);if(k>=0)N.splice(k,1);}SAYS=[];
    for(let i=1;i<Q.N;i++){const f=F.fell(i);if(!f)continue;const on=()=>day()<=f.day+9;SAYS.push(["fell"+f.day+"_"+i,i,on,TOLD[f.how](f.old)],["over"+f.day+"_"+i,i,on,"I guess we're part of "+short(f.by)+" now. They changed the flag the first day, and then they raised our taxes."],["took"+f.day+"_"+i,f.by,on,short(i)+" belongs to us now, apparently. I don't remember voting for that."]);}
    N.push(...SAYS);
  }

  /* THE RULER IS THERE, AND THERE IS ONE OF HIM. A mayor far from the player is a line in a list (peds.js: asleep), or he sits in a
     car somewhere, or he walks about his town: whoever came to his house found nobody, and a scene that wanted him made a second one.
     He is woken instead, taken out of whatever he sits in, and set down where he belongs, if neither place is looked at.
     -> him, standing there and held; null: not now (he is seen, or in somebody's hands) */
  F.rulerHome=(i,q,near)=>{
    const t=F.towns&&F.towns[i],m=t&&t.mayor;if(!m||m.dead||!m.pos||!q||m._takeover)return null;const away=hyp(m.pos.x-q.x,m.pos.z-q.z);
    if(!m._dormant&&away<(near||3)&&!m.inCar)return m;if(m.restraint||m._custody||m.rage||m.ko>0||m.hostage||m.surrender)return null;
    if(!m._dormant&&!off_(m.pos)||!off_(q)||far(q)<12)return null;
    if(C.cityPersonWake)safe(()=>C.cityPersonWake(m,true));if(m._dormant)return null;
    const c=m.inCar||m._occCar;if(m._npcAttached&&C.npcLife&&C.npcLife.detach)safe(()=>C.npcLife.detach(m,{parent:C.city.arena.root,state:"idle"}));
    if(c&&typeof c==="object"){if(c.npcDriver===m)c.npcDriver=null;for(const st of c.occ&&c.occ.seats||[])if(st.ped===m){if(C.carSeats&&C.carSeats.release)safe(()=>C.carSeats.release(c,st.slot));st.ped=null;st.gone=true;}}m.inCar=null;m._occCar=null;m._occSeat=null;m.enterT=0;m._goalKind=null;
    if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"home"));E().hold(m);m.pos.set(q.x,q.y||0,q.z);if(m.group)m.group.visible=true;if(C.bodyTeleported)safe(()=>C.bodyTeleported(m));E().stand(m);return m;};
  // (and his sleep is his own again when nobody is near)
  F.rulerRest=i=>{const t=F.towns&&F.towns[i],m=t&&t.mayor;if(m&&!m.dead&&m._recKeep&&C.cityPersonWake)safe(()=>C.cityPersonWake(m,false));};

  // ================================================================ the scene
  const T=F.taken={now:null,guards:null};
  T.start=i=>{const f=F.fell(i),s=S[i];if(!f||!s||T.now)return false;
    const t=F.towns&&F.towns[i];let m=t&&t.mayor;const spot=at(i,0,3.4),men=[[1.2,3],[-1.2,3],[3.6,21.5],[-3.6,21.5]].map(q=>at(i,q[0],q[1]));if([spot,...men].some(q=>!unseen(q)||far(q)<26))return false;
    // (the four who hold the porch are made first, a piece at a time)
    const pre=T.pre&&T.pre.i===i?T.pre:T.pre={i,H:men.map(()=>({})),t:performance.now()},w_={pieces:true};if(performance.now()-pre.t<4e3&&!men.map((q,k)=>F.soldier(f.by,q,w_,pre.H[k],true)).every(Boolean))return false;T.pre=null;
    // the one who ruled is on the porch: the body that stood there all the time, if it is still there
    if(m&&m.dead&&m.name===f.old[0]){f.seen=true;save();return false;}                                 // (he was dead before they came)
    if(m&&!gone(m)&&m.name===f.old[0]){m=F.rulerHome(i,spot,1.2);if(!m)return false;}else m=C.cityFirstKit?C.cityFirstKit.person(spot,{k:"ruler",seed:"ruler:"+i,name:f.old[0],gender:f.old[1],outfit:"suit",aggr:.1,wealth:.8}):null;if(!m)return false;
    if(m.pos&&m.pos.set)m.pos.set(spot.x,spot.y,spot.z);if(C.bodyTeleported)safe(()=>C.bodyTeleported(m));E().stand(m);hands(m,true);m._scene="taken";if(f.how==="ask")verbs(m);
    const X=T.now={i,f,m,ph:"wait",at:spot,t:0,see:0,men:men.map((q,k)=>F.soldier(f.by,Object.assign(q,{face:s.ry}),w_,pre.H[k].J&&pre.H[k].J.done?pre.H[k]:null)).filter(Boolean),car:null,crowd:[],n:0};for(const p of X.men){p._scene="taken";E().stand(p);}
    const c=at(i,9,33.2),h=s.ry+Math.PI/2;if(F.roadmen&&F.roadmen.make&&unseen(c))X.car=F.roadmen.make(c.x,c.z,h,"Bison Rampart",0x4a5238);return true;};
  const alive=X=>X.men.filter(up);
  function gather(X){for(const p of (C.cityPeds||[]).filter(p=>p!==X.m&&!X.men.includes(p)&&E().fit(p)&&hyp(p.pos.x-S[X.i].x,p.pos.z-S[X.i].z)<110).slice(0,C.isMobileDevice?3:5)){const k=X.crowd.length,q=at(X.i,(k%2?-1:1)*(4.4+k*1.1),28.6+(k%3)*.8);E().hold(p);E().go(p,q.x,q.z);X.crowd.push({p,q});}}
  function end(){const X=T.now;T.now=null;if(!X)return;if(X.m)X.m._scene=null;for(const c of X.crowd)if(!gone(c.p))E().free(c.p);X.f.seen=true;const r=row(X.i);if(r&&r.fell)r.fell.how=X.f.how;news();save();
    // two of them stay at the gate
    const L=alive(X);T.guards={i:X.i,men:L.slice(0,2)};L.forEach((p,k)=>{p._scene=null;if(k<2)post(p,Object.assign(at(X.i,k?-3.6:3.6,21.5),{face:S[X.i].ry}));else if(C.leave&&C.leave.go){E().free(p);C.leave.go(p,{tag:"realm"});}});
    if(X.car&&!X.car._custodyUnit)LEFT.push(X.car);}
  const LEFT=[];
  const shoot=(p,m)=>{face(p,m.pos);if(p.char&&C.gunDiscipline)p.poseAimBack=true;const mz={x:p.pos.x+(m.pos.x-p.pos.x)*.18,y:(p.pos.y||0)+1.4,z:p.pos.z+(m.pos.z-p.pos.z)*.18};if(C.muzzleFlash)safe(()=>C.muzzleFlash(mz,{}));if(C.sfxAt)safe(()=>C.sfxAt("report",p.pos.x,p.pos.z));else if(C.sfx)safe(()=>C.sfx("report"));};
  T.step=dt=>{
    const X=T.now;if(!X)return;const {i,f,m}=X,d=far(m.pos),L=alive(X);X.t+=dt;
    // nobody else has a hand in it while it lasts: whoever moved him, he stands where he stood
    if(/wait|ask/.test(X.ph)&&!m.dead&&(m.inCar||!m.controlled||hyp(m.pos.x-X.at.x,m.pos.z-X.at.z)>1.5)&&!m.restraint){X.lost=(X.lost||0)+1;if(m.rage||m.state==="fight")m.rage=null;if(!F.rulerHome(i,X.at,1.2)){E().hold(m);E().go(m,X.at.x,X.at.z);}else{E().stand(m);hands(m,true);}}
    if(far(S[i])>330&&X.ph==="ask")X.ph="wait";if(far(S[i])>330&&X.ph!=="wait"&&X.ph!=="over"){X.ph="over";X.t=4.5;}
    if(far(S[i])>330&&X.ph==="wait"){m._scene=null;hands(m,false);E().free(m);F.rulerRest(i);for(const p of X.men)off(p);if(X.car&&C.cityScrapCar)C.cityScrapCar(X.car);T.now=null;return;}                                    // (he has turned round: it waits for him)
    // somebody has shot them off the steps
    if(X.ph!=="over"&&!L.length&&!m.dead){f.how="saved";hands(m,false);{const more=Q.size(i,"base")>0;say(m,more?"You got all four of them. Thank you. But there are more at the base, and this isn't over until they're gone.":"You got all four of them. Thank you. I have to get out of here before more of them show up.",5);if(more&&d<90&&C.fullMap&&C.fullMap.setWaypoint&&F.bases&&F.bases[i]){const q=F.bases[i].gate||F.bases[i];safe(()=>C.fullMap.setWaypoint(q.x,q.z,"The base in "+short(i)));}}if(F.favor&&C.player&&!C.player.dead&&d<90){F.favor(i,30,"He shot the soldiers who were arresting our mayor.","saved"+f.day);F.favor(f.by,-30,"He killed four of our soldiers in "+short(i)+".","saved"+f.day);}E().free(m);if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"realm"}));X.ph="over";X.t=0;return;}
    for(const c of X.crowd)if(!gone(c.p)&&!c.p.rage&&c.p.state!=="flee"){if(hyp(c.p.pos.x-c.q.x,c.p.pos.z-c.q.z)<1.2){E().stand(c.p);face(c.p,m.pos);}}
    if(X.ph==="wait"){if(!X.crowd.length&&X.t>.5)gather(X);for(const p of L)if(!p.rage)face(p,X.men.indexOf(p)<2?m.pos:at(i,p===X.men[2]?3.6:-3.6,40));X.see=d<62&&!unseen(m.pos)||d<34?X.see+dt:0;if(X.see>.9){X.ph=f.how;X.t=0;X.n=0;if(m.rage||m.dead){X.ph="over";}else say(L[0],{ask:she(f.old)?"We've got her, sir. What do you want us to do?":"We've got him, sir. What do you want us to do?",led:"Walk down the steps, nice and slow.",shot:"By order of "+short(f.by)+".",fled:"Hands on the wall!"}[f.how],3);}return;}
    if(X.ph==="ask"){if(!m.dead&&d<8&&!X.n){X.n=1;say(m,"So you're the one behind this.",2.4);}return;}
    if(X.ph==="kept"){hands(m,false);if(X.t>.4&&!X.n){X.n=1;say(m,"Fine. I'll do what you say, as long as nobody here gets hurt.",3.6);}if(X.t>4){E().free(m);m._stale=false;X.ph="over";X.t=0;}return;}
    if(X.ph==="free"){hands(m,false);if(!X.n){X.n=1;say(m,H(i,f.day,0x5a4)<.5?"You're letting me go? Okay. Okay, I'm going.":"You won't hear from me again. I promise.",3.4);}if(X.t>3){m._scene=null;E().free(m);if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"realm"}));X.ph="over";X.t=0;}return;}
    if(X.ph==="led"){
      if(!X.n){X.n=1;hands(m,false);X.job=C.custody&&C.custody.take?safe(()=>C.custody.take(m,{by:"army",verb:"arrest",subdued:true,officers:X.men.slice(0,2).filter(up),unit:X.car&&!X.car.dead?{car:X.car,driver:up(X.men[3])?X.men[3]:null}:undefined}),null):null;if(!X.job){const q=at(i,9,32);E().go(m,q.x,q.z);for(const p of L.slice(0,2))E().go(p,q.x,q.z);}}
      if(X.n===1&&X.t>6){X.n=2;say(X.crowd[0]&&X.crowd[0].p,she(f.old)?"Where are you taking her?":"Where are you taking him?");}
      if(gone(m)||m.inCar&&X.t>12||far(m.pos)>150||X.t>100){if(!X.job&&!gone(m)&&C.leave&&C.leave.go){E().free(m);safe(()=>C.leave.go(m,{tag:"realm"}));}X.ph="over";X.t=0;}return;
    }
    if(X.ph==="shot"){
      const q=at(i,-7.5,9),A=[at(i,-8.3,14.6),at(i,-6.7,14.6)];if(!X.n){X.n=1;E().go(m,q.x,q.z);for(const k of [0,1])if(up(X.men[k]))E().go(X.men[k],A[k].x,A[k].z);}
      if(m.dead){X.ph="over";X.t=0;return;}
      if(X.n===1&&(hyp(m.pos.x-q.x,m.pos.z-q.z)<1&&X.t>4||X.t>14)){X.n=2;X.t=0;E().stand(m);hands(m,true);face(m,A[0]);for(const k of [0,1])if(up(X.men[k])){E().stand(X.men[k]);face(X.men[k],m.pos);X.men[k].poseAimBack=true;}say(m,H(i,f.day,0x5a3)<.5?"You can't do this. I was elected!":"Please don't do this. I have kids.",2.6);}
      else if(X.n===2&&X.t>3){X.n=3;for(const k of [0,1])if(up(X.men[k])){shoot(X.men[k],m);X.men[k].poseAimBack=false;}hands(m,false);const w=X.men.find(up);if(C.cityKillPed)safe(()=>C.cityKillPed(m,{fromX:w?w.pos.x:A[0].x,fromZ:w?w.pos.z:A[0].z,force:6,fling:2,attacker:w||null,byPlayer:false},"gunshot"));if(!m.dead){m.dead=true;m.hp=0;}for(const c of X.crowd)if(!gone(c.p)){E().free(c.p);c.p.state="flee";c.p.fear=9;}}
      return;
    }
    if(X.ph==="fled"){
      if(!X.n){X.n=1;hands(m,false);const q=at(i,-38,44);E().go(m,q.x,q.z,true);say(L[1]||L[0],"Stop! Stop!",2);}
      if(X.n===1&&X.t>1.3){X.n=2;for(const p of L.slice(0,2)){E().free(p);p.rage=m;p.state="fight";}}
      if(m.dead){f.how="shot";X.ph="over";X.t=0;}else if(gone(m)||X.t>9||far(m.pos)>140){for(const p of L)if(p.rage===m){p.rage=null;p.state="walk";}if(!gone(m)){E().free(m);m.state="flee";if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"realm"}));}X.ph="over";X.t=0;}return;
    }
    if(X.ph==="over"&&X.t>5)end();
  };

  // ================================================================ his word. (It is his war: they hold the ruler on the porch until he says)
  const text=(from,t)=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from,text:t,priority:2}));};
  T.decide=(k,i,late)=>{
    const f=F.fell(i),r=row(i);if(!f||!r)return false;const n=f.old[0];f.how=k;const X=T.now&&T.now.i===i?T.now:null;if(X&&!late){X.ph=k;X.t=0;X.n=0;}
    if(k==="kept"){r.gk="old";r.gov=f.old.slice();Q.stir(i,10);}else{r.gk="soldier";r.gov=mint(i,day(),3);}
    if(k==="shot"){Q.stir(i,-15);if(F.favor)F.favor(i,-30,"He had "+n+" shot on the front lawn.","word"+f.day);for(let q=0;q<Q.N;q++)if(q!==f.by&&q!==i)Q.sour(f.by,q,-4);}
    if(k==="free"){Q.stir(i,8);if(F.favor)F.favor(i,12,"He let "+n+" go when he didn't have to.","word"+f.day);}if(k==="led")Q.stir(i,-4);
    names();news();if(late)text("The captain in "+short(i),"We took "+n+" into custody, sir. We didn't hear from you, so we went by the book.");if(k!=="kept")text("The captain in "+short(i),"I've put one of my officers in charge of "+short(i)+" for now. If you want someone else, you can pick them at the mayor's desk there.");save();return true;};
  // whom he sets down there instead: a soldier, a trader, the doctor (realm.js GOV)
  T.name=(k,i)=>{const r=row(i);if(!r||r.over==null||!Q.GOV[k])return"";const f=H(i,day(),k.length)<.4?"f":"m",rng=C.seedStream?C.seedStream("named:"+i+":"+k+":"+day()):null;r.gk=k;r.gov=[C.cityMintName&&rng?safe(()=>C.cityMintName(rng,f),"")||"Sam Holt":"Sam Holt",f];Q.stir(i,k==="doctor"?6:-3);names();const t=F.towns&&F.towns[i];if(t&&t.mayor)t.mayor._stale=true;save();return r.gov[0];};
  const word=()=>{const X=T.now,p=pp();if(!X||X.ph!=="ask"||!p||C.player.dead||C.player.driving||X.m.dead||far(X.m.pos)>6)return null;const go=k=>()=>T.decide(k,X.i);return{name:X.m.name,set:[{id:"word-led",label:"Arrest",fn:go("led")},{id:"word-spare",label:"Spare",fn(){F.then(X.m,[{id:"word-free",label:"Release",fn:go("free")},{id:"word-kept",label:"Keep mayor",fn:go("kept")}],{armed:true,reach:7,secs:30});}},{id:"word-shot",label:"Execute",fn:go("shot")}]};};
  T.word=word;word.armed=true;(C.dockWords=C.dockWords||[]).unshift(word);
  const verbs=m=>{if(!m||m._wordVerb||!C.interactions||!C.interactions.registerFor)return;m._wordVerb=true;["e","q","q"].forEach((slot,n)=>C.interactions.registerFor(m,{id:"word"+n,slot,prio:135-n,forceYes:true,campaignSafe:true,label:()=>{const w=word();return w&&w.set[n]?w.set[n].label:"";},canShow:()=>!!(T.now&&T.now.m===m&&word()),onSelect:()=>{const w=word();if(w&&w.set[n])w.set[n].fn();}}));};

  // ================================================================ afterwards: two at the gate, and somebody else at the desk
  function guards(){
    const G=T.guards;if(G){const s=S[G.i],r=row(G.i),d=far(s);G.men=G.men.filter(p=>!gone(p));if(!r||r.over==null||d>240){for(const p of G.men)if(d>240||unseen(p.pos))off(p);if(!G.men.length||d>240)T.guards=null;return;}if(!G.men.length){r.down=day();T.guards=null;}return;}
    for(let i=1;i<Q.N;i++){const s=S[i],r=s&&row(i);if(!r||r.over==null||r.down===day()||far(s)>170||F.fell(i)&&!F.fell(i).seen&&day()<=F.fell(i).day+1)continue;const q=[3.6,-3.6].map(x=>Object.assign(at(i,x,21.5),{face:s.ry}));if(q.some(p=>!unseen(p)||far(p)<14))return;if(!T.gate||T.gate.i!==i)T.gate={i,H:q.map(()=>({})),men:[]};const M=T.gate;q.forEach((p,k)=>{if(M.men[k])return;const m=F.soldier(r.over,p,{pieces:true},M.H[k]);if(m){M.men[k]=m;post(m,p);}else if(!M.H[k].J)M.men[k]=0;});if(q.some((p,k)=>M.men[k]==null))return;T.gate=null;T.guards={i,men:M.men.filter(Boolean)};return;}
  }
  function chairs(){                                                             // whoever sits there by the book also stands there
    for(const t of F.towns||[]){const i=t.id,r=i&&row(i),m=t.mayor,s=S[i];if(r&&m&&F.under&&F.under.sheltered(i)&&!Q.yours(i)){if(!gone(m)&&unseen(m.pos)&&far(m.pos)>30&&!(T.now&&T.now.i===i)){r.gov=r.gov||F.mayors&&F.mayors[i]&&F.mayors[i].slice();m._stale=true;if(C.cityUnpostNpc)C.cityUnpostNpc(m);}continue;}      // (he is under the ground: under.js)
      if(!r||!s||!r.gov||!m||m.name===r.gov[0]&&!m._stale||T.now&&T.now.i===i||r.over!=null&&F.fell(i)&&!F.fell(i).seen&&day()<=F.fell(i).day+1&&far(s)<400)continue;
      const q=F.seatFront(i);q.y=F.height?Math.max(0,F.height(q.x,q.z)):0;if(!gone(m)&&(!unseen(m.pos)||m.name===r.gov[0])){if(m.name===r.gov[0])m._stale=false;continue;}if(!unseen(q)||far(q)>260&&!gone(m))continue;
      if(!gone(m)&&C.cityUnpostNpc)C.cityUnpostNpc(m);const p=C.cityFirstKit&&C.cityFirstKit.person(q,{k:"governor",seed:"governor:"+i+":"+r.gov[0],name:r.gov[0],gender:r.gov[1],outfit:"suit",aggr:.15,wealth:.85});if(!p)return;
      p.job=(r.over!=null?"Governor of ":"Mayor of ")+short(i);p.nameKnown=true;p.frontierMayor=i;p._gov=true;t.mayor=p;E().free(p);return;}
  }
  // the street has an opinion, once in a while, near him
  let barkT=20;const BARK=[["Keep your head down. Don't stare at them.","I hate seeing that flag up there.","They showed up at four in the morning. Trucks everywhere.","Careful what you say. They've got people listening."],["We used to vote for our mayor. Now they just send us one.","Honestly, not much changed for me. But my kid's school has soldiers out front.","My brother left to join the guys fighting them. I haven't heard from him."]];
  function bark(dt){const p=pp();if(!p||(barkT-=dt)>0)return;barkT=9;const i=Q.at(p.x,p.z),r=i>0?row(i):null;if(!r||r.over==null||C.player.driving)return;const f=F.fell(i),L=BARK[f&&day()<=f.day+2?0:1],q=(C.cityPeds||[]).find(q=>E().fit(q)&&hyp(q.pos.x-p.x,q.pos.z-p.z)<11&&hyp(q.pos.x-p.x,q.pos.z-p.z)>2&&q._barked!==day());if(!q)return;q._barked=day();if(say(q,L[Math.floor(H(q.pos.x,q.pos.z,0x5a7)*L.length)],3.2))barkT=38;}

  let acc=0,WAS=null,slow=0;
  if(C.onUpdate)C.onUpdate(48.33,dt=>{
    if(g.mode!=="city"||g.state&&g.state!=="playing"||!E()||!pp())return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;T.now=null;T.guards=null;names();news();}
    if((acc+=dt||0)<.2)return;const d=acc;acc=0;if(T.now)T.step(d);bark(d);if((slow+=d)<1)return;slow=0;
    for(let k=LEFT.length-1;k>=0;k--){const c=LEFT[k];if(!c||c.player||c.owned||c.stolen||c.dead)LEFT.splice(k,1);else if(far(c.pos)>150&&unseen(c.pos)){if(C.cityScrapCar)C.cityScrapCar(c);LEFT.splice(k,1);}}
    if(!T.now&&!(C.worldIsMine&&!C.worldIsMine()))for(let i=1;i<Q.N;i++){const f=F.fell(i);if(!f||f.seen||!S[i])continue;if(day()>f.day+1){f.seen=true;if(f.how==="ask")T.decide("led",i,true);continue;}const q=far(S[i]);if(q<185&&q>40&&T.start(i))break;}
    guards();chairs();
  });
})(window.CBZ);

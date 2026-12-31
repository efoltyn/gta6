/* A CROWD WITH NOTHING IN ITS HANDS GOES HOME IN THE EVENING. One with rifles does not.

   Every country has some who want its ruler gone; how many is how little he is liked (state.js liked). They have a leader, a
   telephone, and what they can carry out of the magazine behind the base at night, or out of a lorry somebody sells them.

     THE BREAK-IN   at night, a pickup at the base gate, four men, the door of the ammunition house. Near you it happens before you
                    and the soldiers there shoot back; far from you it is a line in the paper and a number (arms.js "opp:<i>")
     THE RISING     when there are rifles enough, late one afternoon, they stand before the house of whoever rules, and this time
                    they are armed. His soldiers are two, four or six (ruler_dead.js). Whoever is left standing has the country
     THE KITES      the same with trucks. What they take on the roads (convoy.js) comes to this: with two hundred rifles more than
                    they have men they look for a country that is weak, and drive to its palace
     JUNIPER        has a real one: the crowd at the White House (city/president_public.js) opens fire on the gate and goes through
                    it with rifles, floor by floor (city/president_storm.js)
   Who falls is gone, his successor sits there the same evening, and a country under another flag is free of it.
     THE ARMY       his own, in its own cloth: when it is not paid, or against whoever took the desk from the one it liked (city/takeover.js)
     THE BUREAU     men without a badge in dark pickups, a week after somebody in Juniper has rung somebody
     net:<id>       another player's people
   When the gate is theirs they go through the house, room by room, till they have him, and one of them sits down at the desk.

     F.rising.armed(i)          rifles in the hands of those who want i's ruler gone (men that have one)
     F.rising.leader(i)         [name, "m"|"f"]                F.rising.rise(i, who, {men, by})   now: "opp:<i>", "kites", "army", "bureau", "net:<id>", "back:<k>" (soldiers of k bring back who sat there: city/exile.js); o.to: whom they seat
     F.rising.breakIn(i)        now                            F.rising.now, .theft    what is on near you
     F.rising.seize(i, who)     it is theirs                   F.rising.spent(i, k)    that share of it is shot away
   LOAD: after convoy.js, gunrun.js, ruler_dead.js, state.js, chair.js                                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,A=F&&F.arms,V=F&&F.convoy,L=C&&C.loads;if(!A||!V||!F.state||!F.rulerDead||!F.seats)return;
  const g=C.game||{},Q=F.realm,M=F.moves,short=Q.short,{hypot,max,min,round,floor,sin,cos}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[rising]",e);return d;}},phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const P=()=>C.player,me=()=>C.player&&C.player.pos,you=()=>C.city&&C.city.playerActor,D=(a,b)=>hypot(a.x-b.x,a.z-b.z),day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),ok=m=>!!m&&!m.dead&&!m._gone&&!(m.ko>0),say=(m,t,s)=>!!(ok(m)&&F.speak(m,t,s||3)),pick=L_=>L_[(N++)%L_.length],unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:max(0,F.height(q.x,q.z))+1.3,z:q.z});let N=0;
  const B=()=>{const b=Q.book();return b.rise||(b.rise={d:{},k:-9,day:-1});},row=i=>B().d[i]||(B().d[i]={r:-9,t:-9,on:0}),opp=i=>"opp:"+i,liked=i=>F.state.liked(i),wire=A.wire,heard=A.heard;
  const R=F.rising={now:null,theft:null};
  // (the White House is no lot of a town: those who come for it stand before its gate. frontier/seats.js has the other sixteen)
  const gate0=()=>{const s=C.presidency&&C.presidency.site?C.presidency.site():null;return s&&s.gate?{i:0,x:s.gate.x,z:s.gate.z,ry:s.gate.z>s.cz?0:Math.PI}:null;};
  // the nearest of those who are here: the house may be a friend's, and his eyes are as good as yours
  const eye=i=>{const s=seat(i);let b=me(),d=b?D(b,s):1e9;if(C.netRemoteList)for(const r of safe(()=>C.netRemoteList([]),[])||[]){const q=r&&(r.pos||r);if(q&&Number.isFinite(q.x)&&D(q,s)<d){d=D(q,s);b=q;}}return b;};
  const armed=i=>A.guns(opp(i));
  // (the same person until he sits in the house himself)
  const leader=i=>{const r=row(i),n=r.n||0,f=H(i,n,0xf31)<.4?"f":"m",rng=C.seedStream?C.seedStream("opposition:"+i+":"+n):()=>H(i,n,0xf32);return r.who||(r.who=[C.cityMintName?safe(()=>C.cityMintName(rng,f),"")||"Ines Vale":"Ines Vale",f]);};
  const town=i=>i?(F.towns||[]).find(t=>t.id===i):{mayor:C.takeover&&C.takeover.ruler?C.takeover.ruler(0):null},seat=i=>i?F.seats[i]:gate0(),troops=i=>{const m=C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null;return m?max(0,m.soldiers||0)*(m.readiness==null?.5:m.readiness):30;};

  // ---------------------------------------------------------------- it is theirs
  const kind=w=>w==="kites"||w==="army"||w==="bureau"?w:/^net:/.test(w)?"net":/^back:/.test(w)?"back":"opp",from=w=>+w.slice(5);
  function seize(i,who,o){
    const k=kind(who),EX=C.exile,to_=o&&o.to;if(!i){if(EX&&(k==="army"||k==="back"))return EX.took(who,o);if(k==="net"&&C.takeover)return!!C.takeover.claim(0,who,{force:true,name:o&&o.name}).ok;const Z=C.presidency;if(Z&&Z.oust)safe(()=>Z.oust({how:"street",why:"men with rifles at the gate"}));return true;}
    // whom they came for: you, a friend, or the one who sat there before
    if(to_&&C.takeover){const q=C.takeover.claim(i,to_,{force:true,name:/^net:/.test(to_)?to_.slice(4):null});if(q.ok)return true;}if((k==="army"||k==="back")&&EX&&EX.alive(i)&&EX.back(i,k==="army"?"army":String(from(who)))){save();return true;}if(k==="back"){EX&&EX.lost(i,who);return false;}
    const r=Q.row(i),was=(F.mayors&&F.mayors[i]||["Nobody"])[0],over=r.over,you_=Q.yours(i)&&over==null,TK=C.takeover,old_=(F.mayors&&F.mayors[i]||["Nobody","m"]).slice(),G_=C.generals,loy=G_?safe(()=>G_.loyal(i),50):50,s0=C.polity&&C.polity.get(F.townId(i)),sid0=s0&&s0.office&&s0.office.holder||null,m0=(town(i)||{}).mayor,dead0=!!(m0&&m0.dead&&m0.name===old_[0]||r.slain&&r.slain.old&&r.slain.old[0]===old_[0]);
    if(k==="net"&&TK){const q=TK.claim(i,who,{force:true,name:o&&o.name});return!!q.ok;}
    const mint=(key,g_)=>{const rng=C.seedStream?C.seedStream(key+":"+i+":"+day()):()=>.5;return[C.cityMintName?safe(()=>C.cityMintName(rng,g_),"")||"Adar Senn":"Adar Senn",g_];};
    // (nobody to bring back: then the general stays where he sits. He has been to that desk often enough, on the other side of it)
    const top=k==="army"&&G_?G_.of(i):null,n=top?[top.name,top.g]:k==="opp"?leader(i).slice():mint(k==="kites"?"emir":k,k==="bureau"&&H(i,day(),0xf46)<.4?"f":"m");
    if(over!=null&&Q.free)safe(()=>Q.free(i));r.gov=n;if(F.mayors)F.mayors[i]=n;if(r.slain)r.slain.next=null;const t=town(i);if(t&&t.mayor)t.mayor._stale=true;if(you_&&F.chair&&F.chair.lose)safe(()=>F.chair.lose(i,k==="opp"?"rose":"coup"));else if(C.officials&&C.officials.reseat)safe(()=>C.officials.reseat(F.townId(i)));
    const f0_=F.state.form(i),f=k==="kites"||k==="army"?"junta":k==="opp"&&liked(i)<25&&H(i,day(),0xf33)<.4?"commune":"republic";
    const text={kites:"The Kites have taken over "+short(i)+". Their leader, "+n[0]+", is speaking from the balcony of the mayor's house.",opp:"Rebels led by "+n[0]+" have taken over in "+short(i)+". "+was+" has been removed from power.",army:"The army has overthrown the government in "+short(i)+". General "+n[0]+" is now in charge.",bureau:short(i)+" has a new government. "+n[0]+" thanked Juniper for its support."}[k];
    if(F.state.form(i)!==f)F.state.seize(i,f,text);else wire(text);
    const p=C.polity&&C.polity.get?C.polity.get(Q.id(i)):null;if(p)p.approval={kites:24,army:38,bureau:34}[k]||62;Q.worn(i,"base",k==="army"?.1:.35);
    if(k==="kites"){r.kites=day();for(let q=0;q<Q.N;q++)if(q!==i&&Q.head(q)===q)Q.sour(q,i,-22);const s=A.has("kites");A.give(i,{rifles:round(s.rifles*.4),ammo:round(s.ammo*.4),rockets:round(s.rockets*.4)});spent_("kites",.6);}
    else if(k==="bureau"){Q.sour(i,0,45);for(let q=1;q<Q.N;q++)if(q!==i&&Q.head(q)===q&&F.state.decree(q))Q.sour(q,0,-6);r.bureau=day();}
    else if(k==="opp"){spent_(who,.55);const q=row(i);q.who=null;q.n=(q.n||0)+1;if(o&&o.by==="player"&&F.favor)F.favor(i,30,"He fought alongside us the night we took the mayor's house.","rose"+day());}
    if(top&&G_.row){const w=G_.row(i);w.k++;w.n=null;w.m=6;w.w=null;}if(EX&&!you_)safe(()=>EX.put(i,dead0?"dead":H(i,day(),0xf47)<.35?"held":"fled",{n:old_,sid:/^net:/.test(sid0||"")?null:sid0,you:/^net:/.test(sid0||"")?sid0:null,by:who,f:f0_,l:k==="army"?20:loy}));
    heard("in",i,{kites:"The Kites run this place now. They came by my shop and told me to stay open, so I'm open.",opp:"I was there that night. I'd never held a gun in my life. I still have it at home, so don't tell anyone.",army:"I woke up at five in the morning and there were army trucks everywhere. Then some general was on the radio saying he's in charge.",bureau:"Those guys who took over didn't have any badges on, but they were pros. Somebody paid for that."}[k],9);Q.flags();save();return true;}
  const spent_=(who,k)=>{const s=A.has(who);A.take(who,{rifles:s.rifles*k,ammo:s.ammo*k,rockets:s.rockets*k});};
  function failed(i,who){if(C.exile&&(kind(who)==="back"||kind(who)==="army")){C.exile.lost(i,who);if(kind(who)==="army")Q.worn(i,"base",.3);save();return;}if(kind(who)==="opp"||who==="kites")spent_(who,.7);const p=C.polity&&C.polity.get?C.polity.get(Q.id(i)):null;if(p)p.approval=max(0,(p.approval==null?50:p.approval)-4);const k=kind(who);wire({kites:"The Kites attacked the mayor's house in "+short(i)+" and were driven back.",bureau:"Unidentified gunmen attacked the mayor's house in "+short(i)+". Their rifles were made in Juniper."}[k]||"An armed uprising in "+short(i)+" has failed. Guards killed or drove off the attackers.");if(k==="bureau"){Q.sour(i,0,-50);for(let q=1;q<Q.N;q++)if(q!==i&&Q.head(q)===q)Q.sour(q,0,-7);}
    heard("no",i,k==="kites"?"The Kites came in with trucks and got torn up. Some of those trucks were still burning this morning.":k==="opp"?"My neighbor went with them that night. He never came home.":"Did you hear the shooting at the mayor's house? They were still cleaning up blood this morning.",8);save();}
  // where nobody looks it is a matter of numbers
  function reckon(i,who,o){
    const k=kind(who),men=o&&o.men||0,G_=C.generals,s=troops(i)*(k==="kites"?1.5:k==="opp"?.5+liked(i)/70:1)*(1+Q.size(i,"house")*.12);
    // the soldiers in the barracks do not fight each other: what counts is who pays them and how he is liked
    const m=C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null,ready=m&&m.readiness!=null?m.readiness:.5,n=k==="opp"||k==="kites"?A.guns(who)+men:men||24;
    const pw=q=>C.terms?C.terms.land.power(Q.id(q)):50,p=k==="army"?max(.15,min(.92,.45+(50-liked(i))/110+(.5-ready)*.5+(o&&o.to&&G_&&G_.ours(i,o.to)?.22:0)-(G_&&G_.lame(i)?.22:0))):k==="back"?max(.1,min(.82,pw(from(who))/(pw(from(who))+pw(i))*1.15)):k==="bureau"||k==="net"?max(.12,min(.88,n*2.4/(n*2.4+s*(.4+liked(i)/90)))):max(.12,min(.86,n/(n+s*2)));if(H(i,day(),0xf34)<p)seize(i,who,o);else failed(i,who);}

  // ================================================================ before the house, with you there
  const spot=(i,x,z)=>{const s=seat(i),c=round(cos(s.ry)),n=round(sin(s.ry));return{x:s.x+x*c+z*n,z:s.z-x*n+z*c,face:s.ry+Math.PI};},guards=i=>i?F.rulerDead.guards?F.rulerDead.guards(i).filter(ok):[]:C.takeover&&C.takeover.guards?safe(()=>C.takeover.guards(0),[]).filter(ok):[];
  function one(i,q,k,gun){const m=safe(()=>C.cityPostNpc&&C.cityPostNpc(q.x,q.z,{src:"rising",kind:"civilian",archetype:["laborer","worker","student"][k%3],outfit:["work","hoodie","casual"][k%3],gender:H(i,k,0xf35)<.3?"f":"m",aggr:.95,armed:!!gun,weapon:gun||null,hp:100,wealth:.25,behavior:"defensive"}),null);if(!m)return null;F.part(m);m.organization=opp(i);m._rise=1;m.baseSpeed=2.1+H(i,k,0xf36)*.7;if(gun){m.ammo=240;if(C.syncActorWeapon)safe(()=>C.syncActorWeapon(m));}return m;}
  const WHEELS={kites:1,army:1,bureau:1,net:1,back:1},trucks=S=>S.kind==="kites"?phone?2:3:min(phone?2:4,max(2,round((S.o.men||12)/4)));
  function rise(i,who,o){
    o=o||{};if(R.now||!seat(i))return false;const s=seat(i),d=o.far?1e9:D(s,eye(i)),b=row(i),k_=kind(who);if(k_==="opp"){b.r=day();b.on=0;}if(d>340||F.taken.now){reckon(i,who,o);return true;}
    const cap=WHEELS[k_]?0:phone?9:18,g_=max(4,round((A.guns(who)+(o.men||0)*3)/5)),n=cap?max(cap,min(phone?20:42,g_)):0;R.now={i,who,kind:k_,o,st:"gather",t:0,n,cap,armed:min(n,g_),men:[],rigs:[],q:0,tick:0,did:{}};if(k_==="opp")wire("An armed crowd is marching on the mayor's house in "+short(i)+".");save();return true;}
  const DIRS=[0,.7,-.7,1.25,-1.25];
  function come(S){                                            // out of the side streets, two at a time, where he does not look
    const i=S.i,p=eye(i);
    if(WHEELS[S.kind]){if(S.q>=trucks(S)||S.t<S.q*3.5)return;for(const a of DIRS){const s=seat(i),h=s.ry+a,q={x:s.x+sin(h)*(170+S.q*20),z:s.z+cos(h)*(170+S.q*20)};if(D(q,p)<70||!unseen(q)||C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,50)||C.cityWaterAt&&C.cityWaterAt(q.x,q.z))continue;if(!V.ready(S.kind==="army"?i:S.kind==="back"?from(S.who):S.who,S.q*4,4,q))return;const r=V.rig(S.kind==="army"?i:S.kind==="back"?from(S.who):S.who,q,h+Math.PI,{gun:S.kind==="kites"||(S.kind==="army"||S.kind==="back")&&S.q===0?1:0,men:4,k:S.q*4,color:S.kind==="bureau"?[0x1b1d20,0x2a2c30,0x23303c][S.q%3]:null});if(!r)continue;const to=spot(i,(S.q-1)*8,30);V.go(r.car,to,16);r.to=to;S.rigs.push(r);S.q++;return;}S.miss=(S.miss||0)+1;if(S.miss>90)S.q=9;return;}
    if(S.men.length>=S.n||S.q>900||S.men.filter(ok).length>=S.cap)return;S.q++;                       // (so many at a time; where one falls the next one comes up the street)
    for(const a of DIRS){const k=S.men.length,s=seat(i),h=s.ry+a+H(k,S.q,0xf36)*.4,l=52+H(S.q,k,0xf37)*36,q={x:s.x+sin(h)*l,z:s.z+cos(h)*l};if(D(q,p)<22||!unseen(q)||C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,20)||C.collide&&stuck(q))continue;const m=one(i,q,k,k<S.armed?A.gunOf(S.who,k)||"Rifle":null);if(!m)continue;const w=spot(i,(k%7-3)*2.1+(k/7|0)*.8,26+(k/7|0)*2.3);m._to=w;F.roadmen.walk(m,w.x,w.z);S.men.push(m);return;}}
  const V3=window.THREE?new window.THREE.Vector3():null,stuck=q=>{if(!V3)return false;V3.set(q.x,max(0,F.height(q.x,q.z)),q.z);const x=V3.x,z=V3.z;safe(()=>C.collide(V3,.45));return hypot(V3.x-x,V3.z-z)>.1;};
  const WORDS={army:["This is the army! Drop your weapons!","We just want your boss! Nobody else has to die!"],bureau:["Take the gate first, then the doors!","Watch the back! Don't let anyone out!"],back:["You're not our leader! Get out here!","We only want the one in charge! Everybody else can go!"],net:["That's the house. Go!","Take the gate!"]},CRY=["Get out here!","You should've listened to us!","We've got guns too now!","We're done asking nicely!"],KCRY=["This house is ours now! Run!","Go tell your boss we're here!"];
  // (who sits in a truck is where the truck is)
  const at=(S,m)=>{const r=V.sits(m)&&S.rigs.find(r=>r.crew.includes(m));return r?r.car.pos:m.pos;};
  const crowd=S=>S.men.concat(...S.rigs.map(r=>r.crew)).filter(ok),near1=V.near;
  function step(dt){
    const S=R.now,i=S.i;S.t+=dt;const s=seat(i),C_=crowd(S),G=guards(i),him=(town(i)||{}).mayor,p=eye(i),near=D(p,s);
    if(near>460){finish(S,null);return;}if(S.st==="gather"){come(S);for(const r of S.rigs)if(r.to&&!r.there){const d_=D(r.car.pos,r.to);if(d_<(r.bd==null?1e9:r.bd)-1.5){r.bd=d_;r.slow=0;}else r.slow=(r.slow||0)+dt;if(d_<11||r.slow>9&&d_<130){r.there=1;V.halt(r.car);if(d_>13)for(const m of V.live(r))if(m._role!=="gun"){V.out(r,m);(S.foot=S.foot||[]).push([m,r.to.x+(r.n=(r.n||0)+1)*1.3-2.6,r.to.z]);}}}if(S.foot)for(const [m,x,z] of S.foot)if(ok(m)&&!m.rage&&!V.sits(m)){const d_=hypot(m.pos.x-x,m.pos.z-z);if(d_>1.4){m.controlled=false;m.moveOrder={x,z,speed:3.5,stop:1.1,t:C.now};}}
      /* (the road is shut, by a wreck or a tank: the last hundred metres on foot) */
      if((S.tick-=dt)<=0&&C_.length>3){S.tick=WHEELS[S.kind]?16:6;say(near1(C_,s)||C_[0],pick(S.who==="kites"?KCRY:WORDS[S.kind]||CRY),3);}
      const here=C_.filter(m=>D(at(S,m),s)<44).length;if(S.start==null)S.start=G.length;if(here>=max(3,(S.cap||5)*.6)||S.t>75&&here>2||here>1&&(G.length<S.start||S.men.some(m=>m.dead)||G.some(q=>q.rage&&C_.includes(q.rage)))){S.st="fight";S.t=0;}else if(S.t>120)finish(S,null);return;}
    // whoever has a rifle shoots at whoever guards him; if you rule here, that is you
    const hd=C.polity&&C.polity.get(i?F.townId(i):Q.id(0)),nh=hd&&hd.office&&/^net:/.test(hd.office.holder||"")&&C.netNation?C.netNation.idOf(hd.office.holder.slice(4)):null,friend=nh!=null&&C.netRemoteActor?safe(()=>C.netRemoteActor(nh),null):null,mine=Q.yours(i)&&Q.row(i).over==null&&!(S.o&&S.o.to==="player"),you_=mine&&!P().dead&&D(me(),s)<70?you():friend&&!friend.dead&&friend.pos&&D(friend.pos,s)<70?friend:null,own=mine&&C.followerSquad&&near<90?safe(()=>C.followerSquad(70),[]).map(q=>q.ped).filter(p=>ok(p)&&p.weapon&&!p.restraint):[],foes=(you_?G.concat(you_):G).concat(own);
    if(S.st==="fight"){
      if(!S.did.shot){S.did.shot=1;if(C.cityPanicRaise)safe(()=>C.cityPanicRaise(s.x,s.z,1.4));say(C_[0],S.kind!=="opp"?"Now!":"They've got guns! Shoot!",2.6);for(const r of S.rigs)for(const m of V.live(r))if(m._role!=="gun")V.out(r,m);for(const m of S.men)if(ok(m)&&!m.weapon){m.controlled=false;if(C.leave&&C.leave.go&&m!==S.men[0])safe(()=>C.leave.go(m,{tag:"rising"}));}}
      if((S.tick-=dt)<=0){S.tick=.7;const F_=C_.filter(m=>m.weapon);for(const m of F_)if(!V.sits(m)&&(!m.rage||m.rage.dead)){const f=near1(foes,m.pos,120);if(f)V.rage(m,f);}for(const q of G)if(!q.rage||q.rage.dead){const f=near1(F_,q.pos,120);if(f)V.rage(q,f);}}
      const F_=C_.filter(m=>m.weapon);if(!foes.length){S.st="in";S.t=0;storms(S,F_);return;}
      const more=S.cap&&S.men.length<S.n&&S.q<900;if(more)come(S);if(!more&&F_.length<max(2,(S.cap||8)*.2)||more&&!C_.length&&S.t>20||S.t>200)finish(S,false);return;}
    if(S.st==="in"){
      if(foes.some(f=>f!==you_)||you_&&D(p,s)<45&&!S.walks){S.st="fight";return;}if(S.walks){if(S.over)finish(S,S.over!=="beaten");else if(S.t>200)finish(S,true);return;}
      if(S.t>5&&!S.did.him){S.did.him=1;const m=near1(C_.filter(q=>!V.sits(q)),s);if(ok(him)&&D(him.pos,s)<60&&S.who==="kites"&&m)V.rage(m,him);else say(m,S.who==="kites"?"We got him. Get our flag up there.":"He's gone! We did it!",3.6);}
      if(S.t>11||S.t>7&&him&&him.dead)finish(S,true);}}
  /* THE GATE IS THEIRS: up to six of them go in after him (city/takeover.js storm), the others stand before the house. The Kites shoot him, and
     so does a street that has had enough of him; everybody else lets him sign and walk away */
  const DESK={kites:"We got him. Get our flag up there.",opp:"Go tell everybody outside. It's over!",army:"House is secure. Let the General know.",back:"House is clear. Bring the car around.",bureau:"It's done. Tell them they can send the new guy in.",net:"We've got the house."};
  function storms(S,F_){
    const L_=F_.filter(m=>!V.sits(m)),TK=C.takeover,men=L_.slice(0,phone?4:6);for(const m of L_)m.rage=null;S.walks=false;S.over=null;if(!men.length)return;
    if(TK&&TK.storm)S.walks=safe(()=>TK.storm(S.i,men,{kill:S.who==="kites"||S.kind==="opp"&&liked(S.i)<18,who:S.who,line:DESK[S.kind],done(how){S.over=how||"clear";}}),false);
    if(!S.walks){const w=spot(S.i,0,3.2);men.slice(0,3).forEach((m,k)=>F.roadmen.walk(m,w.x+k-1,w.z));}}
  function finish(S,won){
    R.now=null;const i=S.i;if(won==null){const alive=crowd(S).length;if(S.st==="gather")reckon(i,S.who,S.o);else if(guards(i).length||!alive)failed(i,S.who);else seize(i,S.who,S.o);}else if(won)seize(i,S.who,S.o);else failed(i,S.who);
    for(const m of S.men)if(ok(m)){m.rage=null;if(won){if(m._post)m._post.leash=40;V.leave({crew:[m]},null);}else{m.controlled=false;if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"rising"}));V.leave({crew:[m]},null);}}for(const r of S.rigs)V.leave(r,null);}

  // ================================================================ the magazine, at night
  const HAUL=i=>({rifles:5+round(H(i,day(),0xf38)*7),ammo:5+round(H(i,day(),0xf39)*6),rockets:H(i,day(),0xf3a)<.3?2:0});
  function gone(i,l){
    A.give(opp(i),l);row(i).t=day();const m=C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null;if(m)m.readiness=max(.1,(m.readiness==null?.5:m.readiness)-.12);
    wire("Masked men broke into an army weapons depot in "+short(i)+" last night and stole "+l.rifles*12+" rifles.");heard("steal",i,"You hear about the break-in at the base? Somebody left a door open for them. My brother's a guard there, and he just bought a new car. I'm not asking.",7);save();}
  function breakIn(i){
    const b=F.bases&&F.bases[i];if(!b||!b.size||R.theft)return false;const d=D(b.gate,me());row(i).t=day();if(d>380||d<45||P().dead){gone(i,HAUL(i));return true;}
    let r=null;for(const z of [-150,-120,-180]){const q=b.at(28,z),h=Math.atan2(b.gate.x-q.x,b.gate.z-q.z);if(!unseen(q)||C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,60)||C.cityWaterAt&&C.cityWaterAt(q.x,q.z))continue;r=V.rig(opp(i),q,h,{gun:0,men:4,color:0x2a2c30});if(r)break;}
    if(!r){gone(i,HAUL(i));return true;}const to=b.at(20,-20);V.go(r.car,to,17,{stopDist:3});
    // the second truck does not carry anything: it stands across from the gate and keeps heads down
    const q2={x:r.car.pos.x+(r.car.pos.x-to.x)*.12,z:r.car.pos.z+(r.car.pos.z-to.z)*.12},r2=unseen(q2)?V.rig(opp(i),q2,r.car.heading||0,{gun:1,men:2,color:0x4a4640,k:4}):null;if(r2)V.go(r2.car,b.at(4,-27),17);R.theft={i,r,r2,b,to,st:"come",t:0,left:8,got:{rifles:0,ammo:0},door:b.at(18.2,-14.6),pile:[]};
    // one of the guards is their man: he has put eight of them out by the road. (They are crates: whoever is there first has them)
    for(let k=0;k<8;k++){const q=b.at(17+(k%4)*.72,-13.6),y=max(0,F.height(q.x,q.z)),e=L.put(q.x,y+(k>>2)*L.H,q.z,{id:k%2?"ammo":"rifles",of:"arms"});if(e)R.theft.pile.push(e);}R.theft.left=R.theft.pile.length;for(const m of r.crew)m.baseSpeed=3.7;return true;}
  function theft(dt){
    const T=R.theft,r=T.r,c=r.car,men=V.live(r);T.t+=dt;const end=l=>{R.theft=null;for(const b of T.pile)if(!b.dead&&!b.carried&&!b.car)L.gone(b);V.leave(r,null);if(T.r2)V.leave(T.r2,null);if(l)gone(T.i,l);};
    // you are gone: what nobody watches goes as it goes on any other night, if one of them was still on his feet
    const far=!c.player&&D(c.pos,me())>420;if(far&&T.up){if(unseen(c.pos))end(T.st==="off"?{rifles:T.got.rifles*3,ammo:T.got.ammo*3}:HAUL(T.i));return;}if(!far)T.up=men.length;       // (the count is from when you were there: far from you men are put away, not shot)
    if(T.r2&&!T.r2.there&&D(T.r2.car.pos,T.b.at(4,-27))<9){T.r2.there=1;V.halt(T.r2.car);}if(!men.length||c.player||T.st==="in"&&T.t>40&&!T.got.rifles&&!T.got.ammo&&!men.some(m=>D(m.pos,T.door)<34)){end(null);wire("Guards stopped a break-in at an army weapons depot in "+short(T.i)+" last night.");return;}
    const G=(T.b.men||[]).map(q=>q.p).filter(p=>ok(p)&&D(p.pos,c.pos)<75);
    if(T.st==="come"){if(D(c.pos,T.to)<6||T.t>12&&Math.abs(c.v||0)<.4&&D(c.pos,T.to)<30||T.t>35){V.halt(c);T.st="in";T.t=0;const h=c.heading||0,s=(T.door.x-c.pos.x)*cos(h)-(T.door.z-c.pos.z)*sin(h)>0?1:-1;men.forEach((m,k)=>{V.out(r,m,s);if(!m.dead&&m.pos.set)m.pos.set(m.pos.x+sin(h)*(k-1)*1.3,m.pos.y,m.pos.z+cos(h)*(k-1)*1.3);m._loot=null;});/* (on the side of the crates: their own truck is not in the way) */say(men[0],"There's the stuff, by the road. Load it up.",2.6);}return;}
    if(T.st==="in"){
      // (nobody hears them at first)
      const heard_=T.t>20||men.length<T.n0||men.some(m=>m.rage);if(T.n0==null)T.n0=men.length;if(heard_&&(T.tick=(T.tick||0)-dt)<=0){T.tick=.8;for(const q of G)if(!q._npcAttached&&(!q.rage||q.rage.dead)){const f=near1(men,q.pos,60);if(f)V.rage(q,f);}}
      men.forEach((m,k)=>{if(V.sits(m))return;const f=heard_?near1(G,m.pos,45):null;if(k<2&&f||f&&D(f.pos,m.pos)<16){if(!m.rage||m.rage.dead){F.roadmen.fell(m);m._loot=null;F.roadmen.pose(m,"stand");V.rage(m,f);}return;}
        m.rage=null;const q=m._loot||(m._loot={leg:0,at:0}),a=q.leg?F.crates.tail(c):T.door,d=D(m.pos,a);if(d>(q.leg?3.2:2)){F.roadmen.walk(m,a.x,a.z);if((q.stuck=(q.stuck||0)+dt)<(q.leg&&d<9?1.6:22))return;}q.stuck=0;if((q.at+=dt)<.7)return;q.at=0;
        if(!q.leg){let b=null;while(T.pile.length&&!b){b=T.pile.pop();if(b.dead||b.carried||b.car||D(b,T.door)>6)b=null;}T.left=T.pile.length;if(!b){m._loot={leg:2};return;}if(!L.arms(b,m))return;F.roadmen.pose(m,"carryBox");q.b=b;q.leg=1;}
        else if(q.leg===1){const b=q.b;F.roadmen.pose(m,"stand");if(b&&b.by===m){L.down(b,m.pos.x,(m.pos.y||0)+1,m.pos.z,b.rot);if(L.hand(b,c,L.place(c),0))T.got[b.goods.id]=(T.got[b.goods.id]||0)+1;}q.leg=0;q.b=null;}});
      const n=T.got.rifles+T.got.ammo;if(T.left<=0&&n&&men.every(m=>!m._loot||m._loot.leg!==1)||heard_&&n>3||T.t>95){for(const m of men){F.roadmen.fell(m);F.roadmen.pose(m,"stand");m._loot=null;}if(!n){end(null);return;}T.st="off";T.t=0;say(men[0],"That's enough! Get in!",2);if(T.r2&&V.driver(T.r2)){const q=T.b.at(28,-900);V.go(T.r2.car,{x:max(-3400,min(4800,q.x)),z:max(-3700,min(2700,q.z))},20);}men.forEach((m,k)=>V.aboard(r,m,["driver","shotgun","rearR","rearL"][k]));const a=T.b.at(28,-900);V.go(c,{x:max(-3400,min(4800,a.x)),z:max(-3700,min(2700,a.z))},20);}
      return;}
    if(!V.driver(r)){if(men[0]&&T.t<60)V.aboard(r,men[0],"driver");}if(T.t>140&&unseen(c.pos))end({rifles:T.got.rifles*3,ammo:T.got.ammo*3});}

  // ================================================================ each day: who breaks in, who rises, and where the Kites drive to
  // (nobody is liked every week: some rulers have a bad one, and yours is as bad as you made it)
  const mood=i=>liked(i)-(Q.yours(i)?0:30*H(i,floor((day()+i)/8),0xf40));
  function morning(){
    const d=day(),b=B();for(let i=0;i<Q.N;i++){if(i===16)continue;const r=row(i),l=mood(i),n=armed(i);
      if(l<46&&d-r.t>5&&n<150&&H(i,d,0xf41)<(46-l)/100*.4+.01)r.night=d;
      if(i&&n>=60&&l<50&&d-r.r>9&&H(i,d,0xf42)<.04+(50-l)/160)r.on=d;
      if(!i&&n>=48&&l<50&&C.presidentPublic&&C.presidentPublic.protest&&d-r.r>6&&H(0,d,0xf43)<.4)r.on=d;}
    // two hundred rifles for which they have no men any more: somebody has a palace
    if(A.guns("kites")>=200&&d-b.k>12&&H(d,7,0xf44)<.34){let w=-1,v=1e9;for(let i=1;i<Q.N;i++){if(i===16||Q.head(i)!==i||Q.row(i).kites!=null&&d-Q.row(i).kites<30)continue;const s=troops(i)*(1+Q.size(i,"base"))+H(i,d,0xf45)*25;if(s<v){v=s;w=i;}}if(w>0){b.k=d;b.kat=[w,d];}}}
  function clock(){
    const b=B(),d=day(),h=hour();if(b.day<0||b.day>d)b.day=d;if(b.day<d&&h>=6){b.day=d;morning();save();}
    for(let i=0;i<Q.N;i++){const r=b.d[i];if(!r)continue;if(r.night!=null&&(h>=22.5||h<4||d>r.night)){const b=F.bases&&F.bases[i];if(b&&b.size&&!R.theft&&D(b.gate,me())<380&&![V.ready(opp(i),0,4,b.gate),V.ready(opp(i),4,2,b.gate)].every(Boolean))return;r.night=null;breakIn(i);return;}
      if(r.on&&(h>=17||d>r.on)){r.on=0;r.r=d;if(!i){const p=C.presidentPublic;if(p&&p.protest)safe(()=>p.protest(18,"the rifles you never counted","armed",.6));return;}rise(i,opp(i));return;}}
    if(b.kat&&(h>=5.5||d>b.kat[1])){const w=b.kat[0];b.kat=null;rise(w,"kites");}}

  // ================================================================ his telephone: he pays better than Fitch, and says when
  const talks=i=>i!==16&&(armed(i)>0||mood(i)<40)&&Q.head(i)===i,inTown=i=>D({x:F.places[i][1],z:F.places[i][2]},me())<430;
  let DEAL=null;
  (C.phoneBook=C.phoneBook||[]).push({
    contacts(){const o=[];for(let i=0;i<Q.N&&o.length<3;i++)if(talks(i)&&(inTown(i)||row(i).met))o.push({id:"opp:"+i,name:leader(i)[0],role:"Opposition, "+short(i),kind:"leader"});return o;},
    script(s){const m=/^opp:(\d+)$/.exec(s);if(!m)return null;const i=+m[1],r=row(i),n=armed(i),G=F.gunrun,car=G&&inTown(i)?G.yours():null,L_=car?G.forSale(car).filter(b=>A.IDS.includes(b.goods.id)):[],S=[];if(Q.yours(i))return{line:"You're the one in charge here. I've got nothing to say to you.",choices:[]};r.met=1;
      if(L_.length){const v=round(L_.reduce((q,b)=>q+F.GOODS[b.goods.id].worth*.66,0)/50)*50;S.push({id:"opp-sell",label:"Sell guns",run(){DEAL={i,car,v,t:0};return{ok:true,line:"$"+v.toLocaleString("en-US")+" for the lot. Leave the car right there and take a walk. We'll handle the rest."};}});}
      if(n>=48&&i)S.push({id:"opp-now",label:"Rise now",run(){if(R.now)return{ok:false,why:"There's already a fight going on. Let it finish first."};r.on=day();const h=hour();if(h>=17||h<1)return{ok:true,line:"Okay. We're doing it tonight. Stay clear of the mayor's house."};return{ok:true,line:"Okay. We go at five, when the offices close. Stay clear of the mayor's house."};}});
      return{line:n>=48?"There's about "+round(n/10)*10+" of us now, and everybody's armed. We're ready when you say so.":n?"A few of us have rifles, but it's not enough. If we tried it now we'd all get killed.":"We've got plenty of people handing out flyers and nobody with a gun. "+(mood(i)<30?"If we had weapons, people would join us.":"And I don't think many people would join us yet."),choices:S};}});
  function deal(dt){const q=DEAL;if(!q)return;q.t+=dt;if(!q.car||q.car.dead||q.car.player||q.t>240){DEAL=null;return;}if(D(q.car.pos,me())<18||!unseen(q.car.pos))return;DEAL=null;const L_=F.gunrun.forSale(q.car).filter(b=>A.IDS.includes(b.goods.id)),l={};if(!L_.length)return;for(const b of L_){l[b.goods.id]=(l[b.goods.id]||0)+1;L.gone(b);}A.give(opp(q.i),l);if(C.city.addCash)C.city.addCash(q.v);if(C.sfx)C.sfx("coin");if(C.city.note)C.city.note("$"+q.v.toLocaleString("en-US")+" under the mat.",3);}

  let acc=0,world=null,t1=0;
  C.onUpdate(48.37,dt=>{
    const W=C.city&&C.city.arena;if(!W||!me()||g.mode!=="city"||g.state&&g.state!=="playing"||!C.polity)return;if(world!==W){world=W;R.now=R.theft=null;DEAL=null;}
    if(R.now)for(const r of R.now.rigs){const m=r.mount;if(!m||m.dead||!ok(m.gunner)||m.you)continue;const f=R.now.st==="fight"?near1(guards(R.now.i),r.car.pos,120):null;if(f)C.gunMount.serve(m,f,dt,{range:110});else C.gunMount.trigger(m,false);}
    const t2=R.theft&&R.theft.r2,m2=t2&&t2.mount;if(m2&&!m2.dead&&ok(m2.gunner)&&!m2.you){const f=R.theft.st==="in"?near1((R.theft.b.men||[]).map(q=>q.p).filter(p=>ok(p)&&(p.rage||p.state==="fight")),t2.car.pos,95):null;if(f)C.gunMount.serve(m2,f,dt,{range:95});else C.gunMount.trigger(m2,false);}
    if((acc+=min(dt||0,.1))<.15)return;const t=acc;acc=0;if(R.now)safe(()=>step(t));if(R.theft)safe(()=>theft(t));deal(t);if((t1-=t)<=0){t1=2;if(!R.now&&!R.theft&&!(C.worldIsMine&&!C.worldIsMine()))safe(clock);}});
  Object.assign(R,{armed,mood,leader,rise,breakIn,seize,reckon,spent:(i,k)=>spent_(opp(i),k==null?.6:k),morning,clock,row,liked,troops,finish});
})(window.CBZ);

/* A WAR THAT LANDS.

   Two countries with a road between them meet on it (city/frontline.js, town_wars.js). Port Dawn has the sea round it: whoever wants it
   comes by ship, and nothing of his army is on that island before the beach is his.

     THE BEACH    one stretch of sand, found once in the running world (city/naval.js course: deep water up to it, dry land behind it).
                  The war's road begins there and ends at the island's base, so front, columns, spec and map need nothing new.
     THE LANDING  comes first, a day after the war was declared. He is on the shore or off it: landing craft, a tank, two patrol boats,
                  marines against the men at their bags (naval.js war). He is somewhere else: counted, from the same armies. Thrown back
                  into the sea they come again three days later; three times and it is over.
     FROM THE AIR a country with aeroplanes sends one over while the boats run in: eight men out of both doors, under parachutes, onto the
                  short field behind the ruler's house, and they go for the house (city/takeover.js storm).
     THE TOWN FALLS   on the island and on the mainland alike: before the other flag goes up, the winner's column drives in from the war's
                  road, tanks first, up to the house. Whoever stops it has saved the town.

     CBZ.landing  { gate(id, foe), first(war), thrown(war, side), enter(q, dt), drop(o), beach(), sea(war), state() }
   LOAD: after town_wars.js, city/naval.js, city/takeover.js                                                                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||!F.places[16]||C.landing)return;
  const ISLE=16,AGAIN=3,TRIES=3,hyp=Math.hypot,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  const PW=()=>C.polwar,Q=()=>F.realm||null,idx=id=>Q()&&Q().index?Q().index(id):-1,id=i=>Q().id(i),short=i=>i<0?"The enemy":Q().short(i),day=()=>C.worldDay?C.worldDay():0,pp=()=>C.player&&C.player.pos,far=q=>{const p=pp();return p&&q?hyp(p.x-q.x,p.z-q.z):1e9;};
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},unseen=q=>!C.leave||!C.leave.unseen||safe(()=>C.leave.unseen({x:q.x,y:(q.y||0)+1.2,z:q.z}),true),up=p=>!!(p&&!p.dead&&p.pos&&!(p.ko>0)&&p.group&&p.group.parent);
  const mine=()=>C.warroom&&C.warroom.nation?safe(()=>C.warroom.nation(),null):null,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  let spare={};const book=()=>{const w=C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;return w?w.landing||(w.landing={}):spare;};

  // ================================================================ THE BEACH
  let B=null,hunt=null;
  function*search(){
    const s=F.seats&&F.seats[ISLE],b=F.bases&&F.bases[ISLE],g=b&&(b.gate||b),N=C.navalLanding,W=(x,z)=>!!(C.cityWaterAt&&C.cityWaterAt(x,z));if(!s||!g||!N)return;let best=null,sc=1e9;
    const havens=safe(()=>F.havens(),[])||[],m={x:(s.x+g.x)/2,z:(s.z+g.z)/2};
    for(let k=0;k<20;k++){const a=k*Math.PI/10;let r=120;while(r<2600&&!(W(m.x+Math.sin(a)*r,m.z+Math.cos(a)*r)&&W(m.x+Math.sin(a)*(r+90),m.z+Math.cos(a)*(r+90))))r+=30;yield;if(r>=2600)continue;
      const q={x:m.x+Math.sin(a)*(r+90),z:m.z+Math.cos(a)*(r+90)},c=safe(()=>N.course({pos:q,heading:a+Math.PI}),null);yield;if(!c)continue;
      const d=hyp(c.x-g.x,c.z-g.z),pier=havens.reduce((v,p)=>Math.min(v,hyp((p.x||0)-c.x,(p.z||0)-c.z)),1e9),v=Math.abs(d-750)+(pier<260?400:0)+(hyp(c.x-s.x,c.z-s.z)<260?500:0);if(v<sc){sc=v;best=c;}}
    if(best)B={r:best,x:best.x,z:best.z};
  }
  const beach=()=>B;
  // ---------------------------------------------------------------- whose war is one over the sea
  const sea=w=>!!w&&w.sides.some(s=>idx(s)===ISLE),them=w=>w.sides.find(s=>idx(s)!==ISLE);
  // where an army that comes from over there gets onto the island (frontline.js gateOf): undefined, not a war of this kind
  const gate=(a,b)=>idx(b)!==ISLE||idx(a)===ISLE?undefined:B?{x:B.x+Math.sin(B.r.h)*26,z:B.z+Math.cos(B.r.h)*26,base:true,sea:true}:null;
  const rec=w=>{const b=book();if(!b[w.id]){b[w.id]={ok:0,n:0,next:(w.startedDay||0)+1};const f=w.fronts&&w.fronts[0];if(f&&!f.collapsedSide)f.position=w.sides[0]===them(w)?.03:.97;}return b[w.id];};
  const place=(w,p)=>{const f=w.fronts[0];if(f)f.position=w.sides[0]===them(w)?p:1-p;};

  // ================================================================ THE LANDING
  let OP=null;
  const men=s=>Math.max(0,Math.floor((PW().militaryOf(s)||{}).soldiers||0));
  /* The beach is not theirs yet: nobody of their army is on the island (true: wait). Asked by frontline.js muster and town_wars.js day. */
  function first(w){
    if(!sea(w)||w.ended)return false;const s=rec(w);if(s.ok)return false;if(OP)return true;if(day()<s.next)return true;
    if(B&&far(B)<1350&&C.game&&C.game.mode==="city"&&!(C.net&&C.net.guest&&C.net.guest())){begin(w);if(OP)return true;if((s.wait=(s.wait||0)+1)<40)return true;}
    s.wait=0;counted(w);return!s.ok;
  }
  function counted(w){
    const a=them(w),b=w.sides.find(s=>s!==a),S=C.smallWar,na=Math.min(40,men(a)),nb=Math.min(30,men(b)),f=S&&S.force?[S.force(a,na,false,b),S.force(b,nb,true,a)]:[na,nb*1.3],r=(H(idx(a)*7+rec(w).n,w.startedDay|0,0x1a4)+H(idx(b)*5+rec(w).n,day(),0x1a5)-1)*1.2,won=Math.log((f[0]+1)/(f[1]+1))*1.4+.35+r>0;
    ends(w,won,Math.round(na*(won?.12:.3)),Math.round(nb*(won?.28:.1)),false);
  }
  function ends(w,won,deadA,deadB,seen){
    const s=rec(w),a=them(w),b=w.sides.find(q=>q!==a),A=idx(a);s.n++;s.day=day();for(const [q,n] of [[a,deadA],[b,deadB]])if(n>0&&PW().casualties)safe(()=>PW().casualties(q,n));
    const t=won?short(A)+"'s troops have landed at Port Dawn. "+(deadA+deadB)+" soldiers were killed on the beach.":short(A)+" tried to land at Port Dawn and was beaten back. It lost "+deadA+" soldiers.";
    w.log.push({day:day(),kind:"battle",text:t,winner:won?a:b,dead:{[a]:deadA,[b]:deadB},watched:!!seen});wire(t);
    if(won){s.ok=1;place(w,.1);}else if(s.n>=TRIES)PW().endWar(w.id,a,"a truce");else{s.next=day()+AGAIN;place(w,.03);}
    save();
  }
  // each side in its own country's cloth
  const kit=(a,b)=>(p,side)=>{const s=side==="landing"?a:b,i=idx(s),K=C.combatKit;p.organization="army:"+s;p._land=i;p._nobody=true;if(p.char&&K&&K.wear)safe(()=>K.wear(p.char,{loadout:"rifleman",nation:s,seed:(p.id|0)%997}));if(C.syncActorWeapon)safe(()=>C.syncActorWeapon(p));};
  function begin(w){
    const a=them(w),b=w.sides.find(s=>s!==a),N=C.navalLanding,A=idx(a);if(!N||!N.war)return;
    const r=N.war({r:B.r,kit:kit(a,b),done(winner,o){
      const X=OP;OP=null;if(!X)return;if(winner==="cancel"){rec(w).wait=99;counted(w);return;}
      const won=winner==="landing",T=o.team.filter(up),S=o.beach.filter(up);ends(w,won,Math.max(0,6-T.length),Math.max(0,X.shore-S.length),true);
      if(won)hold(T,o.tank);else{leave(T);hold(S,null);}
    }});
    if(!r)return;OP={w,a,b,t:0,shore:5};wire(short(A)+"'s warships are off Port Dawn and troops are heading for the beach.");
    const me=mine();if(me===b&&C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:"The captain",text:"Enemy ships are off the beach and they're landing troops. We're heading down there now. Please stay inside.",priority:2}));
    if(C.sfxAt&&B)safe(()=>C.sfxAt("siren",B.x,B.z));
  }
  // they have the beach, and stay on it until nobody looks: then they are with the rest of the army
  const HELD=[];
  function hold(L,tank){for(const [k,p] of L.entries()){const u=(k-(L.length-1)/2)*4.6,h=B.r.h,q={x:B.x+Math.sin(h)*17+Math.cos(h)*u,z:B.z+Math.cos(h)*17-Math.sin(h)*u};if(C.cityPostStand)safe(()=>C.cityPostStand(p,{x:q.x,z:q.z,face:h,kind:"watch",leash:40,radius:.6,minStars:9,tag:"landing"}));}if(L.length||tank)HELD.push({L,tank,t:0});}
  const leave=L=>{for(const p of L)if(up(p)){if(C.leave&&C.leave.go)safe(()=>C.leave.go(p,{tag:"landing"}));}};
  function wane(dt){for(let i=HELD.length-1;i>=0;i--){const q=HELD[i];q.t+=dt;q.L=q.L.filter(p=>up(p));if(q.t<60)continue;q.L=q.L.filter(p=>{if(far(p.pos)<140||!unseen(p.pos)||p.rage)return true;safe(()=>C.cityDespawnPed(p));return false;});if(q.tank&&q.tank.group&&far(q.tank.pos)>200&&unseen(q.tank.pos)&&!q.tank.taken){safe(()=>{const t=q.tank,L=C.cityMilitaryVehicles,k=L.indexOf(t);if(t.collider&&C.colliderRemove)C.colliderRemove(t.collider);t.group.removeFromParent();if(k>=0)L.splice(k,1);});q.tank=null;}if(!q.L.length&&(!q.tank||q.tank.dead||q.tank.destroyed||q.tank.taken))HELD.splice(i,1);}}
  // the line has gone back to the sand (polwar.js pushFront): on the island that is not the end of a country, it is the end of a landing
  function thrown(w,side){if(!sea(w)||side!==them(w))return false;const s=rec(w),f=w.fronts[0];f.collapsedSide=null;if(++s.n>=TRIES){PW().endWar(w.id,side,"a truce");wire(short(idx(side))+" has given up on Port Dawn and pulled out its last troops.");return true;}s.ok=0;s.next=day()+AGAIN;place(w,.03);wire("Defenders have pushed "+short(idx(side))+"'s troops off the beach at Port Dawn.");save();return true;}

  // ================================================================ FROM THE AIR
  const EXTRA=C.cityAirExtras||(C.cityAirExtras=[]);let P=null;
  const V=62,ALT=150,GAP=.55;
  // open ground near a house, big enough for eight men and their parachutes: on the island the short field behind it, elsewhere the first empty place
  function zone(i){
    const s=F.seats[i];if(i===ISLE){const f=F.airports&&F.airports.find(a=>a.id==="air-dawn");if(f)return{x:s.x+18,z:(f.rect.maxZ+s.z)/2<s.z-60?f.rect.maxZ-34:s.z-120,h:Math.PI/2};}
    for(let k=0;k<48;k++){const a=k*2.4,r=70+k*3.4,q={x:s.x+Math.sin(a)*r,z:s.z+Math.cos(a)*r};let ok=1;for(let u=-80;ok&&u<=80;u+=20)for(const v of [-10,0,10]){const x=q.x+Math.sin(a)*u+Math.cos(a)*v,z=q.z+Math.cos(a)*u-Math.sin(a)*v;const L=C.queryCollidersNear?C.queryCollidersNear(x,z,5):null;if(L&&L.some(c=>c&&!c.disabled&&c.y1>1.2)||C.cityWaterAt&&C.cityWaterAt(x,z)){ok=0;break;}}if(ok)return{x:q.x,z:q.z,h:a};}
    return null;
  }
  /* o: { by, i, n, done(how) } an aeroplane comes in from the edge of sight, eight men go out over the field, and up to the house */
  function drop(o){
    if(P||!C.airWound||!C.airWound.jump||!C.milModels||!F.soldier||!F.seats[o.i])return false;const z=zone(o.i);if(!z)return false;
    const p=pp(),s=p&&(p.x-z.x)*Math.sin(z.h)+(p.z-z.z)*Math.cos(z.h)>0?-1:1,h=s>0?z.h:z.h+Math.PI,n=Math.min(8,o.n||8),L=Math.max(2300,Math.min(7000,(C.sight?C.sight().reach:0)+500));      // (over his head, not into his face: from behind the place to him)
    P={o,z,h,n,d:-L,men:[],out:0,jumped:0,t:0,pos:{x:0,y:0,z:0},group:null,hp:420,radius:12,kind:"lift",base:(F.height?Math.max(0,F.height(z.x,z.z)):0)+ALT,land:0,
      hurt(k){if(!P||P.dead)return;P.hp-=k||0;if(P.hp<=0){P.dead=1;P.vy=0;}}};
    EXTRA.push(P);C.milModels.load(["a400m"]).catch(()=>{});return true;
  }
  function fly(dt){
    const q=P;q.t+=dt;q.d+=V*dt;const sn=Math.sin(q.h),cs=Math.cos(q.h);if(q.dead){q.vy-=7*dt;q.base+=q.vy*dt;}
    q.pos.x=q.z.x+sn*q.d;q.pos.z=q.z.z+cs*q.d;q.pos.y=q.base+(Math.abs(q.d)>1200?(Math.abs(q.d)-1200)*.12:0);
    const M=C.milModels;if(!q.group&&!q.none&&M.has&&M.has("a400m")){const m=safe(()=>M.build("a400m",{seed:7,nation:id(q.o.by)}),null),r=C.city&&C.city.arena&&C.city.arena.root;if(m&&m.group&&r){m.group.userData.keepFar=m.group.userData.dynamic=true;r.add(m.group);q.group=m.group;q.veh=m.veh;}else q.none=1;}
    const half=(q.n-1)/2*GAP*V+40;                                                             // (a man still flies on a little with it)
    // the men get up while it is still far out: they are in the hull, nobody sees them made
    if(!q.dead&&q.men.length<q.n&&q.d>-900&&(q.mk=(q.mk||0)-dt)<=0){q.mk=.8;const m=F.soldier(q.o.by,{x:q.pos.x,z:q.pos.z,face:q.h},{src:"landing",pieces:true},q.H||(q.H={}));if(!m&&q.H.J)q.mk=.1;else if(m){m.inCar=true;m.state="pilot";m.controlled=true;m._chute=true;m.group.visible=false;q.men.push(m);}else q.n--;}
    for(let k=q.out;k<q.men.length;k++){const m=q.men[k];m.pos.x=q.pos.x;m.pos.z=q.pos.z;m.pos.y=q.pos.y;m.group.position.set(q.pos.x,q.pos.y,q.pos.z);m.group.visible=false;}
    if(!q.dead&&q.out<q.men.length&&q.d>-half+q.out*GAP*V){const m=q.men[q.out],side=q.out%2?-1:1;q.out++;m.controlled=false;C.airWound.jump(m,q.pos.x+cs*side*3.4-sn*9,q.pos.y+1.6,q.pos.z-sn*side*3.4-cs*9,sn*V*.55+cs*side*2,-1,cs*V*.55-sn*side*2);q.last=q.t;}
    if(q.group){q.group.position.set(q.pos.x,q.pos.y,q.pos.z);q.group.rotation.y=q.h;q.group.rotation.z=q.dead?Math.min(1.2,(q.roll=(q.roll||0)+dt*.3)):0;q.group.rotation.x=q.dead?.35:0;const u=q.group.userData.unitDrive;if(q.veh&&q.veh.actx)q.veh.actx.doors=q.out<q.n&&q.d>-half-260&&q.d<half+60?1:0;if(u)safe(()=>u({thr:.8,speed:V,agl:q.pos.y,vy:0},dt));}
    if(q.dead){if((q.sm=(q.sm||0)-dt)<=0){q.sm=.08;if(C.cityCrashSmoke)safe(()=>C.cityCrashSmoke(q.pos.x,q.pos.y,q.pos.z));}if(q.pos.y<4){const G=q.group;if(G&&C.airBreak&&safe(()=>C.airBreak.crash(G,{x:q.pos.x,y:2,z:q.pos.z,vx:sn*V,vy:q.vy,vz:cs*V}),null))q.group=null;if(C.cityAirWreck)safe(()=>C.cityAirWreck(q.pos.x,2,q.pos.z,false));for(const m of q.men.slice(q.out))safe(()=>C.cityDespawnPed(m));q.men=q.men.slice(0,q.out);strip(q);q.gone=1;}}
    else if(q.d>2500&&!q.gone&&(q.d>9000||!q.group||C.unseenAge(q,{x:q.pos.x,y:q.pos.y-5,z:q.pos.z,r:22,h:13}))){strip(q);q.gone=1;for(const m of q.men.slice(q.out))safe(()=>C.cityDespawnPed(m));q.men=q.men.slice(0,q.out);}
    // on the ground: they look round for each other, then for the house
    for(const m of q.men)if(!m._chute&&!m._down&&!m.dead){m._down=1;if(C.cityErrand){C.cityErrand.hold(m);C.cityErrand.stand(m);}}
    const L=q.men.filter(m=>!m.dead);if(q.last&&!q.landed&&q.out>=q.men.length&&(L.every(m=>m._down)||q.t-q.last>60)){q.landed=q.t;}
    if(q.landed&&!q.sent&&q.t-q.landed>2){q.sent=1;const R=L.filter(up);if(R[0]&&F.speak)safe(()=>F.speak(R[0],"Move, move! The mayor's house is straight ahead!",3));q.o.go?q.o.go(R):0;}
    if(q.gone&&(q.sent||!L.length)){if(!q.sent&&q.o.go)q.o.go([]);P=null;}
  }
  function strip(q){const G=q.group;q.group=null;if(G){if(G.parent)G.parent.remove(G);if(C.disposeTree)safe(()=>C.disposeTree(G));}const k=EXTRA.indexOf(q);if(k>=0)EXTRA.splice(k,1);}
  // the eight and the house. They have it: the country is theirs, whatever still stands at the front
  function assault(w,by,i){
    return R=>{
      if(R.length<2){for(const p of R)leave([p]);return;}
      const T=C.takeover,line=short(by)+" is in charge here now.",how=T&&T.storm&&T.storm(i,R,{who:"army:"+id(by),line,done(k){
        const L=R.filter(up);if(k==="beaten"||!L.length||w.ended)return;SEIZED[i]={k,L};PW().endWar(w.id,id(i),"front collapse");wire("Paratroopers from "+short(by)+" have taken the mayor's house in "+short(i)+".");}});
      if(!how)for(const p of R)if(C.cityErrand)C.cityErrand.free(p);
    };
  }
  const SEIZED={};
  if(Q()&&Q().on)Q().on.push((what,o)=>{const s=o&&SEIZED[o.i];if(!s||what!=="taken")return;delete SEIZED[o.i];const f=F.fell&&F.fell(o.i);if(f&&s.k!=="gave"){f.how=s.k==="dead"?"shot":"fled";f.seen=true;}const T=F.taken,S=F.seats[o.i];
    s.L.filter(up).forEach((p,k)=>{if(k<2&&T&&!T.guards){if(k===1)T.guards={i:o.i,men:s.L.filter(up).slice(0,2)};if(C.cityPostStand){const c=Math.cos(S.ry),n=Math.sin(S.ry),x=k?-3.6:3.6,z=21.5;safe(()=>C.cityPostStand(p,{x:S.x+x*c+z*n,z:S.z-x*n+z*c,face:S.ry,kind:"watch",relaxed:true,minStars:9,leash:60,radius:.5,tag:"realm"}));}}else leave([p]);});});

  // ================================================================ THE COLUMN DRIVES IN
  /* town_wars.js falls: the town has lost its war, and before the flag changes they have to get to the house. q: { by, i, war, t, col } is
     kept with the city. true: they are still on their way. "stopped": they never got there */
  const COLS=[];
  function enter(q,dt){
    const s=F.seats[q.i];if(!s||q.done||SEIZED[q.i])return false;const c=q.live;
    if(!c){
      if(q.tried||far(s)>850||!C.army||!C.army.spawnForce||C.net&&C.net.guest&&C.net.guest())return false;q.wait=(q.wait||0)+dt;
      const L=C.frontline,G=C.roadGraph,O=safe(()=>L.warRoad(id(q.by),id(q.i)),null),A=[];
      if(O&&G){for(let d=170;d<900;d+=60){const p=G.pathAt(O.P,Math.max(0,O.P.len-d));A.push(p);}}
      const k=(x,z)=>{const c=Math.cos(s.ry),n=Math.sin(s.ry);return{x:s.x+x*c+z*n,z:s.z-x*n+z*c};},to=k(4,33.2),from=A.find(p=>far(p)>150&&unseen(p)&&hyp(p.x-to.x,p.z-to.z)>90);
      if(!from){if(q.wait>25)q.tried=1;return q.wait<=25;}
      const m=PW().militaryOf(id(q.by))||{},tanks=Math.min(2,F.under?safe(()=>F.under.stock(q.by).tanks,0):0),un=(tanks?["m1_abrams*"+tanks]:[]).concat(safe(()=>L.unitsFor(id(q.by),14,m),["men*14"]).filter(u=>!(tanks&&/abrams/.test(u))));
      const me=mine(),f=safe(()=>C.army.spawnForce({id:"enter:"+q.i+":"+(q.war||day()),side:id(q.by),nation:id(q.by),hostile:me===id(q.i)?"always":"never",units:un,training:"pro",gun:"ak47,ak47,lmg",at:{x:from.x,z:from.z},face:to,order:{type:"route",route:[to],speed:11}}),null);
      if(!f){q.tried=1;return false;}Object.defineProperty(q,"live",{value:{f,t:0,to},configurable:true,enumerable:false});wire(short(q.by)+"'s column is driving into "+short(q.i)+".");return true;
    }
    c.t+=dt;const st=safe(()=>C.army.status(c.f),null);if(c.f.gone||!st){q.tried=1;delete q.live;return false;}if(!st.ready)return c.t<60;
    if(st.men<=0||st.men<=st.fled+st.routed){COLS.push(c);q.done=1;if(st.killed&&PW().casualties)PW().casualties(id(q.by),st.killed);wire(short(q.i)+" has stopped "+short(q.by)+"'s convoy before it could reach the mayor's house.");return"stopped";}
    if(hyp(st.x-c.to.x,st.z-c.to.z)<38||st.arrived||c.t>140){COLS.push(c);q.done=1;safe(()=>C.army.orderForce(c.f,{type:"hold",at:{x:st.x,z:st.z},face:c.to}));if(st.killed&&PW().casualties)PW().casualties(id(q.by),st.killed);return false;}
    return true;
  }
  // it stays in the street as long as somebody looks at it
  function parked(dt){for(let i=COLS.length-1;i>=0;i--){const c=COLS[i];c.t+=dt;if(c.f.gone){COLS.splice(i,1);continue;}const st=safe(()=>C.army.status(c.f),null);if(!st||!st.ready||(c.end=(c.end||0)+dt)<90||far(st)<420||!unseen(st))continue;safe(()=>C.army.disband(c.f));COLS.splice(i,1);}}

  // ================================================================
  let acc=0,wait=20;
  function step(dt){
    if(P)fly(Math.min(.1,dt));acc+=dt;if(acc<.25)return;const s=acc;acc=0;if(!F.on||!C.city||!C.city.arena)return;
    if(!B){if(hunt){if(hunt.next().done){hunt=null;wait=B?0:90;}}else if((wait-=s)<=0&&C.navalLanding&&C.navalLanding.course&&F.bases&&F.bases[ISLE])hunt=search();}
    if(OP){OP.t+=s;if(!OP.air&&OP.t>9){OP.air=1;const w=OP.w,A=idx(OP.a),m=PW().militaryOf(OP.a)||{};if((m.planes||0)>=2&&F.seats[ISLE])safe(()=>drop({by:A,i:ISLE,n:C.isMobileDevice?5:8,go:assault(w,A,ISLE)}));}
      if(!(C.navalLanding.state()||{}).war){const w=OP.w;OP=null;if(!w.ended&&!rec(w).ok)counted(w);}}
    if(HELD.length)wane(s);if(COLS.length)parked(s);
  }
  if(C.onUpdate)C.onUpdate(46.45,step);
  if(C.onNewDay)C.onNewDay(()=>{const b=book(),W=PW()&&PW().allWars?PW().allWars():null;if(W)for(const k in b)if(!W.some(w=>w.id===k&&!w.ended))delete b[k];});
  C.landing={gate,first,thrown,enter,drop,assault,zone,beach,sea,them:w=>them(w),begin,step,find(){for(const _ of search());return B;},
    state:()=>OP?{at:"beach",by:OP.a,on:OP.b,t:Math.round(OP.t),phase:(C.navalLanding.state()||{}).phase||null,air:P?{out:P.out,men:P.men.length}:null}:P?{at:"air",by:id(P.o.by),on:id(P.o.i),out:P.out,men:P.men.length}:COLS.length?{at:"street"}:null};
})(window.CBZ);

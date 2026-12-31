/* EYES IN THE AIR: who knows what about whom, and what falls out of the air on it.

   NOBODY KNOWS WHERE ANYTHING IS until somebody has looked. A bunker is a heap of earth, missiles stand behind a wall, and a country that
   wants to hit either has to have seen it. Seen by a drone the player flies himself (systems/quadcopter.js), by his own eyes when he
   stands there or flies over it, or by one that is sent. What was seen is on the map with the day it was seen; soldiers go
   somewhere else after two days, a launcher after four, a bunker stays.

   A COUNTRY SENDS THEM TOO, by a word at the desk (state.js "Drones"):
     Scout     one with a camera goes over their base. The more guns they have, the fewer come back
     Strike    eight with warheads, at what has been seen: missiles, aircraft, armour, guns, soldiers. Only in a war.
   The others do both, to each other and to the player's country. Whoever stands near sees them come and can shoot them down: each that
   falls short is one that does not go off. What they hit is hit for real where somebody is near, by the book where nobody is.
   A BOMB for bunkers (city/warroom.js, under.js) needs the place first.

     F.recon
       things(i)            what there is to find at i: [{ k, x, z, n }]     k: bunker missiles planes armour ammo guns radar troops
       seen(i)              what the player may know of i, his own eyes and those of his countries: [{ k, x, z, n, d }]
       knows(a, i, k)       does country a know of i's k
       scout(a, i) strike(a, i, k)   -> { ok, line }        may(what, a, i) "" or why not        kinds(a, i) what a could strike
       live()               what flies now, for the map: [{ x, z, kind, ours }]
   Kept in realm.js's book: eyes { "a>i" | "p>i": [[k, x, z, n, day], ...] }
   LOAD: after under.js, moves.js, state.js, systems/quadcopter.js                                                                */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!Q||!F.bases||!F._bases)return;
  const {abs,min,max,round,floor,hypot,sin,cos,PI}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,N=Q.N,short=Q.short,B=F.bases;
  const mil=i=>C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null,war=i=>C.polwar&&C.polwar.activeWarFor?C.polwar.activeWarFor(Q.id(i)):null,foe=i=>F.moves?F.moves.foe(i):-1,has=(m,k)=>floor(m/Math.pow(2,k))%2===1;
  const book=()=>{const b=Q.book();return b.eyes||(b.eyes={});},save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},tell=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:"Chief of staff",text:t}));};
  const LAST={bunker:999,missiles:5,planes:5,armour:4,ammo:12,guns:12,radar:12,troops:3},NAME={bunker:"bunker",missiles:"missiles",planes:"aircraft",armour:"armour",ammo:"ammunition",guns:"guns",radar:"radar",troops:"soldiers"},ORDER=["bunker","missiles","planes","armour","ammo","guns","radar","troops"];
  // which of the drawn things is what (base_shapes.js: module, part)
  const PARTS=[{13:"guns",14:"guns"},{9:"radar",11:"ammo",16:"planes",17:"armour",18:"armour",21:"guns",22:"guns"},{5:"planes",6:"planes",7:"planes",8:"planes",15:"guns",16:"planes",17:"planes",18:"planes",19:"missiles",20:"missiles",21:"missiles",22:"missiles",23:"missiles",24:"missiles"}],MOD=["post","camp","field"];
  const EMPTY=/hangar|shelter/;

  // ================================================================ what there is to find
  function things(i){
    const b=B[i],L=[];if(!b||!b.size)return L;const U=F.under,u=U&&U.of(i),m=mil(i)||{},deep=!!(U&&U.ready(i));
    if(u&&U.site){const g=U.site(i);L.push({k:"bunker",x:g.x,z:g.z,n:1,y:2});}
    const spot={};for(let q=0;q<b.size;q++)for(const p of C.baseShapes[MOD[q]].parts){const k=PARTS[q][p.id];if(!k||!has(b.here[q],p.id)||has(b.hurt[q],p.id)||EMPTY.test(p.name)&&!(m.planes>0&&!deep))continue;const key=k+round(p.x/9)+","+round(p.z/9);if(spot[key])continue;const w=b.at(p.x,p.z);L.push(spot[key]={k,x:w.x,z:w.z,n:1,y:2.5});}
    const pads=L.filter(q=>q.k==="missiles");if(pads.length)pads.forEach((q,k)=>{q.n=deep?0:max(0,floor(((m.missiles||0)+pads.length-1-k)/pads.length));});
    // the men: where they stand if somebody is near, else by the huts
    const G=F._bases.G,A=G&&G.a&&G.a.b===b?G.a:null;let shown=0;
    if(A)for(const f of A.F){const s=safe(()=>C.army.status(f),null);if(s&&s.ready&&s.alive>0){shown+=s.alive;L.push({k:"troops",x:s.x,z:s.z,n:s.alive,y:1});}}
    const rest=round((m.soldiers||0)-shown);if(rest>4){const w=b.size>1?b.at(24,74):b.at(20,31);L.push({k:"troops",x:w.x,z:w.z,n:rest,y:2});}
    return L.filter(q=>q.n>0);}

  // ================================================================ what is known
  const row=key=>{const E=book();return E[key]||(E[key]=[]);};
  function mark(who,i,q){const L=row(who+">"+i),d=day(),o=L.find(e=>e[0]===q.k&&(q.k==="bunker"||hypot(e[1]-q.x,e[2]-q.z)<(q.k==="troops"?26:9)));if(o){const fresh=o[4]!==d;o[1]=round(q.x);o[2]=round(q.z);o[3]=q.n;o[4]=d;return fresh?1:0;}L.push([q.k,round(q.x),round(q.z),q.n,d]);return 2;}
  const fresh=e=>day()-e[4]<=LAST[e[0]];
  function seen(i){const E=book(),out=[];for(const key in E){const [a,b]=key.split(">");if(+b!==i||a!=="p"&&!Q.yours(+a))continue;for(const e of E[key]){if(!fresh(e))continue;const o=out.find(q=>q.k===e[0]&&hypot(q.x-e[1],q.z-e[2])<12);if(o){if(e[4]>o.d){o.d=e[4];o.n=e[3];}}else out.push({k:e[0],x:e[1],z:e[2],n:e[3],d:e[4]});}}return out;}
  const knows=(a,i,k)=>{if(a===i)return true;if(Q.yours(a))return seen(i).some(q=>q.k===k);return(book()[a+">"+i]||[]).some(e=>e[0]===k&&fresh(e));};
  function forget(){const E=book();for(const key in E){E[key]=E[key].filter(fresh);if(!E[key].length)delete E[key];}}
  // gone from there: it is taken off everybody's map
  function lost(i,k,x,z){const E=book();for(const key in E)if(+key.split(">")[1]===i)E[key]=E[key].filter(e=>!(e[0]===k&&hypot(e[1]-x,e[2]-z)<14));}
  const list=L=>{const n={};for(const q of L)n[q.k]=(n[q.k]||0)+q.n;const w=ORDER.filter(k=>n[k]).map(k=>k==="bunker"?"the bunker":k==="radar"||k==="ammo"||k==="armour"?NAME[k]:k==="planes"?"aircraft":k==="troops"?"about "+max(5,round(n[k]/5)*5)+" soldiers":n[k]+" "+(n[k]===1?NAME[k].replace(/s$/,""):NAME[k]));return w.length<2?w[0]||"":w.slice(0,-1).join(", ")+" and "+w[w.length-1];};

  /* THE LENS FINDS IT. A thing in the middle of the picture, near enough and not behind a hill, for as long as it takes to understand
     what it is: a gun half a second, a heap of earth with a gate in it two. From then on it is on the map. */
  const NEED={bunker:1.6,missiles:.8,planes:.5,armour:.5,ammo:1.1,guns:.4,radar:.5,troops:.7},HELD=new Map();let T=null,tT=0,tN=-1,said=null,saidT=0;
  function look(eye,dir,reach,dt){
    let i=-1,bd=reach+260;for(const b of B){if(!b||!b.size||Q.yours(b.i))continue;const d=hypot(b.x-eye.x,b.z-eye.z);if(d<bd){bd=d;i=b.i;}}if(i<0)return;
    if((tT-=dt)<=0||tN!==i){tT=1.2;tN=i;T=things(i);}
    for(const q of T){const y=F.height(q.x,q.z)+(q.y||2),dx=q.x-eye.x,dy=y-eye.y,dz=q.z-eye.z,d=hypot(dx,dy,dz)||1,key=i+q.k+round(q.x/8)+","+round(q.z/8);if(d>reach||(dx*dir.x+dy*dir.y+dz*dir.z)/d<.90){continue;}
      if(d>60&&C.clearLineOfFire&&!safe(()=>C.clearLineOfFire(eye.x,eye.y,eye.z,q.x,y+1.5,q.z),true))continue;const h=HELD.get(key);if(h===true)continue;const t=(h||0)+dt*(d<reach*.45?1.7:1);if(t<NEED[q.k]){HELD.set(key,t);continue;}
      HELD.set(key,true);const r=mark("p",i,q);if(r){if(!said||said.i!==i)said={i,L:[]};said.L.push(q);saidT=1.4;if(C.sfx)safe(()=>C.sfx("click",{volume:.35}));}}
  }
  let heldDay=-1;
  // his own eyes: on foot when he stands before it, from an aeroplane when he flies over
  const EY={x:0,y:0,z:0},DR={x:0,y:0,z:0};let V=null;
  function own(dt){if(C.quad&&C.quad.on)return;const P=C.player,c=C.camera;if(!P||!P.pos||P.dead||!c)return;const air=!!P._aircraft,p=P.pos;let near=false;for(const b of B)if(b&&b.size&&hypot(b.x-p.x,b.z-p.z)<(air?700:330))near=true;if(!near)return;V=V||new window.THREE.Vector3();c.getWorldDirection(V);EY.x=c.position.x;EY.y=c.position.y;EY.z=c.position.z;look(EY,V,air?520:95,dt);}
  if(C.quad)C.quad.watch.push((q,dt)=>{const d=C.quad.look();EY.x=q.pos.x;EY.y=q.pos.y;EY.z=q.pos.z;look(EY,d,q.kind==="scout"?300:150,dt);shotAt(q,dt);});

  /* THEY HEAR IT, AND SHOOT AT IT. At eighty metres four screaming propellers are hard to miss and hard to hit: high, fast and not
     straight on is how one comes home. Soldiers who are there, no others. */
  let gunT=0;
  function shotAt(q,dt){
    if(q.downed||(gunT-=dt)>0)return;gunT=.28;const i=F.baseAt(q.pos.x,q.pos.z),G=F._bases.G,b=B.reduce((m,b)=>b&&b.size&&hypot(b.x-q.pos.x,b.z-q.pos.z)<360&&(!m||hypot(b.x-q.pos.x,b.z-q.pos.z)<hypot(m.x-q.pos.x,m.z-q.pos.z))?b:m,null);if(!b||Q.yours(b.i))return;const mine=lead(),at=!!war(b.i)&&(mine<0||foe(b.i)===mine);if(!at&&i<0)return;
    q.warn=(q.warn||0)+.28;if(!at&&q.warn<5)return;const men=[];for(const w of b.men||[])if(w.p&&!w.p.dead&&!(w.p.ko>0))men.push(w.p);if(G&&G.a&&G.a.b===b)for(const f of G.a.F){const s=safe(()=>C.army.status(f),null);if(s&&s.ready)for(let k=0;k<min(4,s.alive);k++)men.push({x:s.x+(Math.random()-.5)*6,y:F.height(s.x,s.z),z:s.z+(Math.random()-.5)*6});}
    let best=null,bd=q.kind==="scout"?95:130;for(const p of men){const e=p.pos||p;const d=hypot(e.x-q.pos.x,(e.y||0)-q.pos.y,e.z-q.pos.z);if(d<bd&&Math.random()<.6){bd=d;best=e;}}if(!best)return;
    const v=hypot(q.vel.x,q.vel.y,q.vel.z),hit=Math.random()<.16*(1-bd/150)*(1-min(.8,v/38)),s=hit?.1:.8+Math.random()*2.2,a=Math.random()*6.28,from={x:best.x,y:(best.y||0)+1.45,z:best.z},to={x:q.pos.x+cos(a)*s,y:q.pos.y+sin(a)*s*.7,z:q.pos.z+sin(a)*s};
    if(C.tracer)safe(()=>C.tracer(from,to,{npc:true}));if(C.sfx)safe(()=>C.sfx("shoot",{dist:bd,volume:.6}));if(hit)q.hurt(5);}

  // ================================================================ sent by a country
  const COST={scout:1500,strike:4000},EIGHT=8,JOBS=[],lead=()=>F.moves&&F.moves.mine?F.moves.mine():-1,you=()=>C.player&&C.player.pos&&!C.player.dead?C.player.pos:null;
  const guns=i=>things(i).filter(q=>q.k==="guns").length;
  function may(k,a,i){if(!B[i]||!B[i].size||a===i)return"There's nothing there to look at.";if(Q.of(a).over!=null)return"We do what "+short(Q.of(a).over)+" says.";if(Q.money(a)<COST[k])return"We can't afford that right now.";if(JOBS.some(j=>j.a===a&&j.i===i&&j.k===k))return"They're already on their way.";if(k==="strike"&&foe(a)!==i)return"We're not at war with them, sir.";if(k==="strike"&&!kinds(a,i).length)return"We don't have any targets yet. Send a scout drone first.";return"";}
  const known=(a,i)=>Q.yours(a)?seen(i):(book()[a+">"+i]||[]).filter(fresh).map(e=>({k:e[0],x:e[1],z:e[2],n:e[3],d:e[4]})),kinds=(a,i)=>["missiles","planes","armour","guns","ammo","troops"].filter(k=>known(a,i).some(q=>q.k===k&&q.n>0));
  // out of his gate, or from over the hill where the other's country begins
  function from(a,i){const g=B[a]&&B[a].size?B[a].gate:{x:F.places[a][1],z:F.places[a][2]},t=B[i],dx=g.x-t.x,dz=g.z-t.z,d=hypot(dx,dz)||1,r=min(d,430);return{x:t.x+dx/d*r,z:t.z+dz/d*r};}
  const near=(x,z,r)=>{const p=you();return!!p&&hypot(p.x-x,p.z-z)<r;};
  function scout(a,i){const no=may("scout",a,i);if(no)return{ok:false,line:no};if(!Q.pay(a,COST.scout))return{ok:false,line:"We can't afford that right now."};JOBS.push({k:"scout",a,i,t:Q.yours(a)?24:1+H(a,i,day())*30});return{ok:true,line:"The drone's up. Anything it spots will show up on your map."};}
  function strike(a,i,k){const no=may("strike",a,i);if(no)return{ok:false,line:no};const L=known(a,i).filter(q=>q.k===k);if(!L.length)return{ok:false,line:"We haven't spotted any of those yet."};if(!Q.pay(a,COST.strike))return{ok:false,line:"We can't afford that right now."};JOBS.push({k:"strike",a,i,what:k,L:L.map(q=>({x:q.x,z:q.z})),t:Q.yours(a)?14:1+H(i,a,day()+7)*40});return{ok:true,line:"Eight drones launched. They'll be there in a couple of minutes."};}
  // the pictures come home, or they do not
  function pictures(j){
    const n=guns(j.i),shot=H(j.a*17+j.i,day(),0x8b1+JOBS.length)<min(.55,.08+n*.09),L=things(j.i).filter(q=>H(round(q.x),round(q.z),day())<(q.k==="bunker"?.75:q.k==="troops"?.95:.88)),got=shot?L.slice(0,floor(L.length*.4)):L;for(const q of got)mark(j.a,j.i,q);save();
    if(Q.yours(j.a)){const w=list(got);tell(shot?"Our drone got shot down over "+short(j.i)+"."+(w?" Before that it spotted "+w+".":" It didn't get anything useful."):w?"The pictures from "+short(j.i)+" are in and on your map. It found "+w+"."+(got.some(q=>q.k==="bunker")||!(F.under&&F.under.of(j.i))?"":" There's something underground there too, but we can't find the entrance."):"The pictures came back and there's nothing there. Just an empty yard.");}
    else if(Q.yours(j.i))tell(shot?"We shot down a drone over the base. It belongs to "+short(j.a)+".":"Someone flew a drone over our base this morning. It wasn't one of ours.");
    if(shot&&foe(j.a)!==j.i)Q.sour(j.i,j.a,-9);}
  /* what one of them does when it arrives. The blast takes what stands there (town_bases.js); the book takes the rest */
  function toll(j,n){
    const m=mil(j.i);if(!m||!n)return"";const deep=!!(F.under&&F.under.ready(j.i)),k=j.what;let s="";
    if(k==="missiles"&&!deep){const d=min(m.missiles||0,Math.ceil(n/3));m.missiles-=d;s=d?d+(d===1?" missile":" missiles"):"";}else if(k==="planes"&&!deep){const d=min(m.planes||0,Math.ceil(n/4));m.planes-=d;s=d?d+" aircraft":"";}
    else if(k==="troops"){const d=min(m.soldiers||0,round(n*1.6));m.soldiers-=d;if(C.polwar.casualties)safe(()=>C.polwar.casualties(Q.id(j.i),0));s=d+" soldiers";}else if(k==="armour"){m.readiness=max(.1,(m.readiness==null?.5:m.readiness)-.03*n);s="armour";}else if(k==="guns")s="guns";else if(k==="ammo"){m.readiness=max(.1,(m.readiness==null?.5:m.readiness)-.05*n);s="the ammunition";}
    return s;}
  function arrive(j){
    const live=near(B[j.i].x,B[j.i].z,620);j.n=0;j.left=EIGHT;const done=(how,q)=>{j.left--;if(how==="hit"){j.n++;lost(j.i,j.what,q.to.x,q.to.z);}if(j.left<=0)over(j);};
    if(live){const f=from(j.a,j.i),t=B[j.i];for(let k=0;k<EIGHT;k++){const g=j.L[k%j.L.length],w=(k%4-1.5)*9;C.quad.send({kind:"fpv",from:{x:f.x-(t.z-f.z)/430*w,z:f.z+(t.x-f.x)/430*w},to:{x:g.x+(H(k,1,3)-.5)*5,z:g.z+(H(k,2,3)-.5)*5},by:Q.id(j.a),alt:13+k%3*4,speed:25+k%4,wait:floor(k/2)*1.5+k%2*.5,frag:j.what==="troops"||k%3===2,seed:H(k,j.i,5)*9,done});}return;}
    const g=guns(j.i);for(let k=0;k<EIGHT;k++){if(H(k*7+j.a,day(),0x8b5)<min(.6,.12+g*.1))continue;j.n++;const q=j.L[k%j.L.length];F._bases.blast(q.x,q.z,{power:1.15,radius:4});lost(j.i,j.what,q.x,q.z);}j.left=0;over(j);}
  function over(j){const s=toll(j,j.n);save();const a=short(j.a),b=short(j.i);if(Q.yours(j.a))tell(j.n?j.n+" of the eight got through to "+b+(s?": "+s+".":".")+(s?"":" It didn't destroy anything."):"None of them got through to "+b+".");else if(Q.yours(j.i))tell("Drones from "+a+". "+(EIGHT-j.n)+" of eight were shot down."+(s?" We lost "+s+".":""));else wire(a+" has sent drones over "+b+". "+(j.n?j.n+" of the eight hit their targets.":"All of them were shot down."));}

  // ================================================================ the others, a day of it
  function daily(){
    forget();heldDay=day();HELD.clear();
    const L=C.polwar&&C.polwar.allWars?C.polwar.allWars():[];for(const w of L)for(const [p,q] of [[0,1],[1,0]]){const a=Q.index(w.sides[p]),i=Q.index(w.sides[q]);if(a<0||i<0||Q.yours(a)||Q.of(a).over!=null)continue;
      const k=kinds(a,i);if(k.length&&H(a*13+i,day(),0x8c1)<.34)strike(a,i,k[floor(H(a,i,day())*k.length)%k.length]);else if((!k.length||!knows(a,i,"bunker"))&&H(a*13+i,day(),0x8c2)<.45)scout(a,i);}
    // and in peace whoever does not trust the other
    const a=1+floor(H(day(),3,0x8c3)*(N-1)),i=lead();if(i>=0&&a!==i&&!Q.yours(a)&&Q.of(a).over==null&&Q.likes(a,i)<-25&&H(day(),4,0x8c4)<.3)scout(a,i);}

  // one that is on its way and one that is over a base are there to be seen, if somebody is there to see them
  function watched(j){if(j.shown||j.k!=="scout"||!C.quad||!near(B[j.i].x,B[j.i].z,520))return;j.shown=true;const f=from(j.a,j.i);j.fly=C.quad.send({kind:"scout",from:f,to:{x:B[j.i].x,z:B[j.i].z},by:Q.id(j.a),alt:46,stay:26,done(how){j.fly=null;j.t=0;j.down=how==="down";}});}
  let acc=0,last=-1;
  C.onUpdate&&C.onUpdate(41.998,dt=>{
    if(!C.FRONTIER)return;
    if(!C.game||C.game.mode!=="city"||C.game.state!=="playing")return;own(dt);if(saidT>0&&(saidT-=dt)<=0&&said){const w=list(said.L);if(w&&C.city&&C.city.note)C.city.note(short(said.i)+": "+w+". On the map.",3.2);said=null;save();}
    if((acc+=dt||0)<.5)return;const s=acc;acc=0;const d=day();if(d!==last){if(last>=0)daily();last=d;}
    for(const j of JOBS.slice()){if(j.left>0)continue;if(j.fly)continue;watched(j);if(j.fly)continue;if((j.t-=s)>0)continue;if(j.k==="scout"){JOBS.splice(JOBS.indexOf(j),1);if(j.down){if(Q.yours(j.i))tell("That drone's down. I can see where it crashed.");continue;}pictures(j);}else if(j.left==null)arrive(j);}
    for(let k=JOBS.length-1;k>=0;k--)if(JOBS[k].left===0)JOBS.splice(k,1);});

  // for the map: all that fly now, and those sent out of sight where they would be by now
  function live(){const L=[];if(C.quad)for(const q of C.quad.all)if(!(q.wait>0)&&!q.downed)L.push({x:q.pos.x,z:q.pos.z,yaw:q.yaw,kind:q.kind,me:q===C.quad.on,ours:!!q.mine||q.by!=null&&Q.yours(Q.index(q.by))});
    for(const j of JOBS)if(Q.yours(j.a)&&!j.fly&&j.left==null){const g=B[j.a]&&B[j.a].size?B[j.a].gate:{x:F.places[j.a][1],z:F.places[j.a][2]},t=j.k==="scout"?24:14,u=min(1,max(0,1-j.t/t));L.push({x:g.x+(B[j.i].x-g.x)*u,z:g.z+(B[j.i].z-g.z)*u,yaw:Math.atan2(B[j.i].x-g.x,B[j.i].z-g.z),kind:j.k==="scout"?"scout":"fpv",ours:true});}return L;}
  const ago=d=>{const n=day()-d;return n<=0?"seen today":n===1?"seen yesterday":"seen "+n+" days ago";};
  F.recon={things,seen,known,knows,scout,strike,may,kinds,live,mark,ago,NAME,LAST,jobs:JOBS,day:daily,look};
})(window.CBZ);

/* TWO TOWNS AT WAR.

   Sixteen countries can have eight wars at once, and the battle core has room for two armies (city/armyrealm.js). So a war in
   Frontier is COUNTED where nobody sees it, and REAL where he is.

     COUNTED   every third day (city/polity.js) the two fight for a stretch of the road between their gates. Who wins is a matter
               of men, of how ready they are, of aeroplanes, of who has dug in, and a little of luck. The dead come off both
               armies, the front moves, both get tired: the same books a real battle writes (city/frontline.js apply).
     REAL      he comes within 1,400 m of the front: they are there, where the count has them, and from then on it is the battle
               core's. He goes away: what fell is written down, and the count goes on.
     ON THE ROAD   along the way from a gate to its front lorries with men come by, now and then, from behind him to before him.
     THE END   the front is at a gate, or an army is no army any more: the town has fallen (realm.js conquer: the other flag, the
               other's word, the money). Both too tired, or sixty days without an end: everybody goes home and nothing
               is taken.

   WHO DECLARES IT: a ruler, at his desk or on the telephone (src/frontier/moves.js), or two of them fall out by themselves (below).
     CBZ.smallWar = { takes(war), day(war, d), near(war), state(), step(dt), quarrel(d, Q, r), free(i, his) }        polwar.js and frontline.js ask it
   LOAD: after city/frontline.js, realm.js, town_bases.js                                                                    */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||C.smallWar)return;
  const NEAR=1400,AWAY=2300,EVERY=3,LONGEST=60,LEFT=.16,hyp=Math.hypot,max=Math.max,min=Math.min,exp=Math.exp,log=Math.log;
  const safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},PW=()=>C.polwar,FL=()=>C.frontline,R=()=>F.realm||null,idx=id=>R()&&R().index?R().index(id):-1,town=id=>idx(id)>0,you=()=>C.player&&C.player.pos?C.player.pos:null;
  const his=w=>{const n=C.warroom&&C.warroom.nation?C.warroom.nation():null;return!!n&&w.sides.indexOf(n)>=0;},signed=w=>{const V=C.warVolunteer,s=V&&V.state?V.state():null;return!!(s&&s.stage&&s.war===w.id);};
  const front=w=>safe(()=>FL().frontAt(w.sides[0],w.sides[1],w.fronts[0].position),null);
  let S=0;function hash(w,d,k){let h=2166136261;const s=w.id+":"+w.sides.join()+":"+d+":"+k;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);h^=h>>>13;h=Math.imul(h,0x5bd1e995);return((h^(h>>>15))>>>0)/4294967296;}
  // is he where he would see it: then it is real (further out once it is, so that it does not flicker between the two)
  function near(w){const p=you(),q=p&&front(w);return!!q&&hyp(q.x-p.x,q.z-p.z)<(FL().campaigns()[w.id]?AWAY:NEAR);}
  // every war of this map is counted when he is not there, the President's own never
  function takes(w){return!!(F.on&&w&&!w.ended&&(town(w.sides[0])||town(w.sides[1])||idx(w.sides[0])===0||idx(w.sides[1])===0)&&!his(w)&&!FL().campaigns()[w.id]);}

  // ---------------------------------------------------------------- a day of it, on paper
  const men=id=>max(0,Math.floor((PW().militaryOf(id)||{}).soldiers||0)),seed=id=>max(1,(PW().militaryOf(id)||{}).seedSoldiers||1);
  /* How strong n of them are. A trained man counts for one and a half; an aeroplane over the field for a tenth of all of them, eight at
     most; an ally sends some. Who holds has had time to dig. */
  function force(id,n,holds,foe){const m=PW().militaryOf(id)||{};let help=0;const r=R(),i=idx(id);if(r&&i>=0&&r.allied)for(let k=0;k<F.places.length;k++)if(k!==i&&r.allied(i,k))help+=.06;return n*(.5+(m.readiness||.5))*(1+.1*min(8,m.planes||0))*(F.under&&i>=0&&F.under.ready(i)?1+.03*F.under.stock(i).tanks:1)*(1+min(.3,help))*(holds?1.3:1)*(F.walls&&foe&&idx(foe)>=0?(q=>q&&q.by===idx(id)?1+.35*F.walls.cover(q.by,q.to):1)(F.walls.of(idx(id),idx(foe))):1);}      // (behind his own wall: walls.js)
  function fight(w,d){
    const L=FL(),q=safe(()=>L.specFor(w,d,{red:w.sides[0]}),null);if(!q)return null;const a=force(q.red.id,q.red.n,q.hold==="red",q.blue.id),b=force(q.blue.id,q.blue.n,q.hold==="blue",q.red.id),x=log((a+1)/(b+1))*1.5+(hash(w,d,1)+hash(w,d,2)-1)*1.5,won=x>0?"red":"blue",lost=x>0?"blue":"red",k=min(1,Math.abs(x)/1.6);
    const share=t=>t===lost?.24+.2*k+.08*hash(w,d,3):.16-.08*k+.06*hash(w,d,4),dead={},fled={};for(const t of ["red","blue"]){dead[t]=min(q[t].n,Math.round(q[t].n*share(t)));fled[t]=t===lost?Math.round((q[t].n-dead[t])*.2*k):0;}
    w.counted=(w.counted||0)+1;L.apply(w,q,{nth:min(5,w.counted),winner:won,dead,fled,watched:false});return won;
  }
  function day(w,d){
    if(w.ended)return true;const a=w.sides[0],b=w.sides[1];
    // an army that is none any more has nothing between the enemy and home
    for(const [id,other] of [[a,b],[b,a]])if(men(id)<max(4,seed(id)*LEFT)&&men(other)>men(id)){PW().endWar(w.id,id,C.landing&&C.landing.sea(w)&&C.landing.them(w)===id?"a truce":"front collapse");return true;}
    if(d-w.startedDay>LONGEST){truce(w);return true;}
    if(C.landing&&C.landing.first(w))return true;                                     // (an island: first the beach, landings.js)
    if((d-w.startedDay)%EVERY===1)fight(w,d);return true;
  }
  function truce(w){const p=w.fronts[0]?w.fronts[0].position:.5;PW().endWar(w.id,p>=.5?w.sides[1]:w.sides[0],"a truce");}

  // ---------------------------------------------------------------- real, because he is there
  function raise(w){
    const L=FL(),q=safe(()=>L.specFor(w,C.worldDay?C.worldDay():0,{red:w.sides[0]}),null);if(!q||!q.red.n||!q.blue.n)return false;const pt=t=>L.placeOf(w,q[t].id,q.hold===t?L.HOLD_BACK:L.ATTACK_BACK);
    const side=t=>{const p=pt(t);return{id:q[t].id,cmd:null,dead:0,fled:0,f:[[Math.round(p.x),Math.round(p.z),q[t].units.join(","),0]]};};
    w.camp={ph:"march",n:w.counted||0,hold:q.hold,mine:false,red:side("red"),blue:side("blue")};return L.raise(w);
  }
  let acc=0,roadT=60,col=null;
  function step(dt){
    if(col)passing(dt);acc+=dt;if(acc<1)return;const s=acc;acc=0;if(!F.on||!C.game||C.game.mode!=="city"||!PW()||!PW().allWars||!FL()||!FL().raise||!R())return;falls(s);listen();const L=PW().allWars(),A=FL().campaigns();let real=null;
    for(const w of L){if(A[w.id]){real=w;if(!his(w)&&!near(w)&&!(signed(w)&&C.warVolunteer.at&&C.warVolunteer.at(w)))FL().fold(w);}}
    // (one at a time: the core has room for two armies)
    if(!Object.keys(FL().campaigns()).length)for(const w of L)if(!his(w)&&near(w)){raise(w);break;}
    if((roadT-=s)<=0){roadT=20;if(!col&&!Object.keys(FL().campaigns()).length)for(const w of L)if(send(w))break;}
  }

  // ---------------------------------------------------------------- lorries on their way up
  /* He is on the war's own road, between a gate and its front: a few hulls with men come from behind, pass him and are gone up the
     road. Out of sight when they start, out of sight when they are taken away. */
  function send(w){
    const p=you(),O=safe(()=>FL().warRoad(w.sides[0],w.sides[1]),null),G=C.roadGraph;if(!p||!O||!G||!C.army||!C.army.spawnForce)return false;const s=G.projectS(O.P,p.x,p.z),q=G.pathAt(O.P,s);if(hyp(q.x-p.x,q.z-p.z)>140)return false;
    const f=front(w),fs=G.projectS(O.P,f.x,f.z),t=s<fs?0:1,id=w.sides[t],up=t?-1:1,home=t?O.s1:O.s0,from=t?min(home,s+820):max(home,s-820),to=t?max(fs+240,s-1100):min(fs-240,s+1100);if((to-from)*up<500||Math.abs(from-s)<330)return false;
    const a=G.pathAt(O.P,from),b=G.pathAt(O.P,to),un=safe(()=>FL().unitsFor(id,min(22,max(8,Math.round(men(id)*.12))),PW().militaryOf(id)),null);if(!un||C.npcMintSafe&&!safe(()=>C.npcMintSafe(a.x,a.z,300),true))return false;
    const force=safe(()=>C.army.spawnForce({id:w.id+":road:"+(++S),side:id,nation:id,hostile:"never",units:un,training:"pro",gun:"ak47,ak47,ak47,lmg",at:{x:a.x,z:a.z},face:{x:q.x,z:q.z},order:{type:"route",route:[{x:b.x,z:b.z}],speed:17}}),null);if(!force)return false;col={f:force,t:0,w:w.id};roadT=170+90*hash(w,Math.floor(S),9);return true;
  }
  function passing(dt){col.t+=dt;const p=you(),st=safe(()=>C.army.status(col.f),null);if(col.f.gone){col=null;return;}const far=st&&st.ready&&p?hyp(st.x-p.x,st.z-p.z):0;if(col.t>30&&(far>760&&(!C.npcMintSafe||safe(()=>C.npcMintSafe(st.x,st.z,300),true))||col.t>240&&far>420)){safe(()=>C.army.disband(col.f));col=null;}}

  // ---------------------------------------------------------------- what the end of it means
  let heard=false;
  function listen(){
    const P=C.presidency;if(heard||!P||!P.on)return;heard=true;P.on("war-ended",e=>{if(!e||e.reason!=="front collapse")return;const by=idx(e.winner),i=idx(e.loser);if(i===0&&R().holds)for(const k of R().holds(0))free(k);if(by<0||i<=0||!R().conquer)return;      // (nobody moves into the White House: Juniper loses what it had taken)
      // the town has fallen. Some of theirs stay to hold it, most of what was left of its army goes home without its rifles
      const w=PW().militaryOf(e.winner),l=PW().militaryOf(e.loser),stay=min(w.soldiers,60,max(6,Math.round(w.soldiers*.18)));w.soldiers=max(0,w.soldiers-stay);l.soldiers=stay;w.planes=(w.planes||0)+Math.floor((l.planes||0)/2);l.planes=0;w.missiles=(w.missiles||0)+(l.missiles||0);l.missiles=0;due().push({by,i,war:e.warId,t:0});falls(0);});
  }
  /* The other one's soldiers go up to the house (src/frontier/taken.js) when the shooting in front of it is over, not through the middle
     of it. Where he does not see any of it they are there at once. (Kept with the city, for whoever leaves the game in that minute.) */
  let spare=[];const due=()=>{const w=C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;return w?w.townFall||(w.townFall=[]):spare;};
  function falls(dt){const FALL=due();for(let k=FALL.length-1;k>=0;k--){const q=FALL[k],c=FL()&&FL().campaigns()[q.war];q.t+=dt;if(c&&q.t<90&&(q.t<8||c.phase==="fight"||["red","blue"].some(t=>c.side[t].forces.some(f=>{const s=safe(()=>C.army.status(f),null);return!!(s&&s.contact&&!f.gone);}))))continue;
    // (he is there: they drive in under his eyes before the flag changes, landings.js)
    const on=C.landing?safe(()=>C.landing.enter(q,dt),false):false;if(on===true)continue;FALL.splice(k,1);if(on!=="stopped")safe(()=>R().conquer(q.by,q.i));}}
  /* A country at peace fills its ranks again: a man in eighty a day up to what it had, if the treasury pays for his boots. (Juniper's
     upkeep polwar.js takes; and who rules there himself calls up his own.) */
  const refill=(i,d)=>{const m=PW().militaryOf(R().id(i));if(!m||PW().activeWarFor(R().id(i))||!i&&R().yours(0))return;if(i){const pay=Math.round(m.soldiers*.5+(m.planes||0)*15+(m.missiles||0)*3);if(!R().pay(i,pay)){m.readiness=max(.1,m.readiness-.04);return;}m.readiness=min(.9,m.readiness+.005);}if(m.soldiers<m.seedSoldiers&&d%2&&R().pay(i,120))m.soldiers+=max(1,Math.round(m.seedSoldiers/40));};
  /* A TOWN THAT WAS TAKEN IS HELD BY MEN, and it is free again when they are gone:
       shot out of its base, by whoever it was (town_bases.js says so the moment the last one falls)
       called home: whoever is at war and has lost a third of his army fetches the men from one town he holds, the one with the fewest,
         once in a war; and with no army left he holds nothing */
  function free(i,his){const m=PW()&&PW().militaryOf(R().id(i));if(!R().free||R().of(i).over==null)return false;if(m)m.soldiers=max(m.soldiers,4);if(!safe(()=>R().free(i),false))return false;if(his&&F.favor)safe(()=>F.favor(i,45,"He drove the occupying soldiers out of our base."));return true;}
  function held(i){
    const by=R().of(i).over,B=R().id(by),m=PW().militaryOf(B);if(!m)return;const left=m.soldiers/max(1,m.seedSoldiers),w=PW().activeWarFor(B),n=k=>(PW().militaryOf(R().id(k))||{}).soldiers||0;
    if(left>=.3){if(!w||w.fetched===by||left>.67||!R().holds||R().holds(by).some(k=>n(k)<n(i)))return;w.fetched=by;}
    const g=n(i);if(free(i)){m.soldiers+=g;(PW().militaryOf(R().id(i))||{}).soldiers=4;}
  }
  let last=-1;if(C.onNewDay)C.onNewDay(d=>{if(C.worldIsMine&&!C.worldIsMine()||!F.on||!R()||!R().of||!PW()||d===last)return;last=d;for(let i=0;i<F.places.length;i++){if(i&&R().of(i).over!=null)held(i);else refill(i,d);}});

  // ---------------------------------------------------------------- how it comes to one
  /* TWO OF THEM FALL OUT. Three pieces of news, two days apart (five minutes), then the one's army is on the other's road: the first
     time after half an hour of play, then one every hour or so. Which two: who cannot stand each other, who is near, who has the
     rifles for it, and rather the country he lives in than two he has never been to. Whoever rules a country himself makes his own
     quarrels (src/frontier/moves.js). city/polwar.js asks every day; Q is its record. */
  const FIRST=[10,16],AGAIN=[18,30],STEP=2,MANY=2,SOUR=[-12,-12,-8],kesh="kesh",nm=s=>idx(s)>=0?R().short(idx(s)):"Kesh";
  const TELL=[(a,b)=>a+" is turning back every truck coming from "+b+".",(a,b)=>"Two soldiers from "+b+" were shot at the border. "+a+" says they'd crossed onto its side.",(a,b)=>a+" is calling up its reserves and moving troops to the border."];
  const full=s=>men(s)>=seed(s)*.5,span=(r,q)=>q[0]+Math.round(r*(q[1]-q[0])),busy=()=>PW().allWars().filter(w=>idx(w.sides[0])>=0||idx(w.sides[1])>=0).length;
  const may=(a,b)=>F.moves?!F.moves.may("war",a,b):R().of(a).over==null&&R().of(b).over==null&&!R().allied(a,b)&&!PW().activeWarFor(R().id(a))&&!PW().activeWarFor(R().id(b));
  /* The last eight pairs do not come again so soon, and who has just had one wants no other. */
  const key=(a,b)=>min(a,b)+"|"+max(a,b);
  function pair(r,Q){
    const past=Q.past||(Q.past=[]),two=past.slice(-3).join("|").split("|"),tired=i=>two.includes(""+i)?22:0;
    const n=F.places.length,L=[],home=C.warroom&&C.warroom.home?idx(safe(()=>C.warroom.home(),"")):-1,his=[...Array(n).keys()].map(i=>R().yours(i)),ok=[...Array(n).keys()].map(i=>!his[i]&&full(R().id(i)));
    for(let a=0;a<n;a++)for(let b=0;b<n;b++){const x=r();if(a===b||!ok[a]||!ok[b]||!may(a,b)||past.includes(key(a,b)))continue;const p=F.places[a],q=F.places[b],arms=R().LAND&&R().LAND[a]?R().LAND[a].arms:.5;if(force(R().id(a),men(R().id(a)),false)<.6*force(R().id(b),men(R().id(b)),true))continue;L.push([R().likes(a,b)+x*45+hyp(p[1]-q[1],p[2]-q[2])/70-24*arms-(a===home||b===home?26:0)+tired(a)+tired(b),R().id(a),R().id(b)]);}
    if(ok[0]&&F.fortAdar&&C.relations&&!PW().activeWarFor(kesh)&&!PW().activeWarFor("republic")&&!past.includes(key(-1,0))&&PW().militaryOf(kesh)&&full(kesh))L.push([C.relations.get("republic",kesh)+r()*45+10-(home===0?26:0),kesh,"republic"]);
    L.sort((a,b)=>a[0]-b[0]);for(const q of L.slice(0,6))if(safe(()=>FL().warRoad(q[1],q[2]),null))return[q[1],q[2]];return null;
  }
  function quarrel(d,Q,r){
    if(Q.at==null){Q.at=d+span(r(),Q.n?AGAIN:FIRST);Q.foe=null;return;}if(d<Q.at)return;const off=()=>{Q.foe=Q.on=null;Q.at=null;Q.n++;};
    if(!Q.foe){if(busy()>=MANY){Q.at=d+4;return;}const p=pair(r,Q);if(!p){Q.at=d+5;return;}Q.foe=p[0];Q.on=p[1];Q.step=0;Q.past.push(key(idx(p[0]),idx(p[1])));while(Q.past.length>8)Q.past.shift();}
    const a=idx(Q.foe),b=idx(Q.on);if(b<0||a>=0&&(!may(a,b)||R().yours(a))||a<0&&(PW().activeWarFor(Q.foe)||PW().activeWarFor(Q.on))){off();return;}      // (they have found something else, or made it up)
    if(Q.step<TELL.length){if(a>=0&&R().sour)R().sour(a,b,SOUR[Q.step]);else if(C.relations&&C.relations.event)C.relations.event(Q.foe,Q.on,"border",-SOUR[Q.step]*2);if(C.cityFeed)C.cityFeed(TELL[Q.step](nm(Q.foe),nm(Q.on)),"#ff9a5e",{app:"news",from:"City Desk"});Q.step++;Q.at=d+STEP;return;}
    off();if(a>=0&&F.moves)F.moves.act("war",a,b,true);else PW().declareWar(a>=0?R().id(a):kesh,R().id(b),{});
  }
  if(C.onUpdate)C.onUpdate(46.4,step);
  F.warsRun=true;                                                                // (moves.js: the others may declare war, it comes to an end by itself)
  C.smallWar={quarrel,free,takes,day,near:w=>near(w),step,fight,force,state:()=>({counted:PW()?PW().allWars().filter(takes).map(w=>w.sides.join("-")+" "+(w.fronts[0]?w.fronts[0].position.toFixed(2):"?")):[],real:Object.keys(FL()?FL().campaigns():{}),column:col?col.w:null})};
})(window.CBZ);

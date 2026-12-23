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

   WHO DECLARES IT is the state's affair (src/frontier/realm.js, countries_talk). This file only fights it.
     CBZ.smallWar = { takes(war), day(war, d), near(war), state(), step(dt) }        polwar.js and frontline.js ask it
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
  function force(id,n,holds){const m=PW().militaryOf(id)||{};let help=0;const r=R(),i=idx(id);if(r&&i>=0&&r.allied)for(let k=0;k<F.places.length;k++)if(k!==i&&r.allied(i,k))help+=.06;return n*(.5+(m.readiness||.5))*(1+.1*min(8,m.planes||0))*(1+min(.3,help))*(holds?1.3:1);}
  function fight(w,d){
    const L=FL(),q=safe(()=>L.specFor(w,d,{red:w.sides[0]}),null);if(!q)return null;const a=force(q.red.id,q.red.n,q.hold==="red"),b=force(q.blue.id,q.blue.n,q.hold==="blue"),x=log((a+1)/(b+1))*1.5+(hash(w,d,1)+hash(w,d,2)-1)*1.5,won=x>0?"red":"blue",lost=x>0?"blue":"red",k=min(1,Math.abs(x)/1.6);
    const share=t=>t===lost?.24+.2*k+.08*hash(w,d,3):.16-.08*k+.06*hash(w,d,4),dead={},fled={};for(const t of ["red","blue"]){dead[t]=min(q[t].n,Math.round(q[t].n*share(t)));fled[t]=t===lost?Math.round((q[t].n-dead[t])*.2*k):0;}
    w.counted=(w.counted||0)+1;L.apply(w,q,{nth:min(5,w.counted),winner:won,dead,fled,watched:false});return won;
  }
  function day(w,d){
    if(w.ended)return true;const a=w.sides[0],b=w.sides[1];
    // an army that is none any more has nothing between the enemy and home
    for(const [id,other] of [[a,b],[b,a]])if(men(id)<max(4,seed(id)*LEFT)&&men(other)>men(id)){PW().endWar(w.id,id,"front collapse");return true;}
    if(d-w.startedDay>LONGEST){truce(w);return true;}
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
    if(col)passing(dt);acc+=dt;if(acc<1)return;const s=acc;acc=0;if(!F.on||!C.game||C.game.mode!=="city"||!PW()||!PW().allWars||!FL()||!FL().raise||!R())return;listen();const L=PW().allWars(),A=FL().campaigns();let real=null;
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
    const P=C.presidency;if(heard||!P||!P.on)return;heard=true;P.on("war-ended",e=>{if(!e||e.reason!=="front collapse")return;const by=idx(e.winner),i=idx(e.loser);if(by<0||i<=0||!R().conquer)return;
      // the town has fallen. Some of theirs stay to hold it, most of what was left of its army goes home without its rifles
      const w=PW().militaryOf(e.winner),l=PW().militaryOf(e.loser),stay=min(Math.round(w.soldiers*.18),60);w.soldiers=max(0,w.soldiers-stay);l.soldiers=stay;w.planes=(w.planes||0)+Math.floor((l.planes||0)/2);l.planes=0;w.missiles=(w.missiles||0)+(l.missiles||0);l.missiles=0;safe(()=>R().conquer(by,i));});
  }
  /* A country at peace fills its ranks again: a man in eighty a day up to what it had, if the treasury pays for his boots. */
  let last=-1;if(C.onNewDay)C.onNewDay(d=>{if(!F.on||!R()||d===last)return;last=d;for(let i=1;i<F.places.length;i++){const id=R().id(i),m=PW()&&PW().militaryOf(id);if(!m||PW().activeWarFor(id))continue;const pay=Math.round(m.soldiers*.5+(m.planes||0)*15+(m.missiles||0)*3);if(!R().pay(i,pay)){m.readiness=max(.1,m.readiness-.04);continue;}m.readiness=min(.9,m.readiness+.005);if(m.soldiers<m.seedSoldiers&&R().pay(i,120)&&d%2)m.soldiers+=max(1,Math.round(m.seedSoldiers/40));}});
  if(C.onUpdate)C.onUpdate(46.4,step);
  C.smallWar={takes,day,near:w=>near(w),step,fight,force,state:()=>({counted:PW()?PW().allWars().filter(takes).map(w=>w.sides.join("-")+" "+(w.fronts[0]?w.fronts[0].position.toFixed(2):"?")):[],real:Object.keys(FL()?FL().campaigns():{}),column:col?col.w:null})};
})(window.CBZ);

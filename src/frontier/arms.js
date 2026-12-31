/* GUNS THAT GO SOMEWHERE. One country sells rifles to another, or gives them to a friend at war: until now a number went up in the
   one and down in the other the same second. Now it is a load. Thirty-six crates in a Longhauler, three pickups with a gun on the
   bed, or tanks in the belly of an Atlas; it stands at the seller's gate, it is on the road for some hours, and it arrives, or
   somebody else has it. Whoever has it has it: the army it was meant for grows by what came, the Kites on their hills carry
   what did not.

   Who sells: friends (a pact), and those who trade and like each other. Whom he is at war with gets nothing. The ruler of a
   country says it at his desk or down the line (moves.js: Send rifles, Sell weapons), the others do it by themselves (day()).
   A driver is somebody's own soldier, or you (gunrun.js).

     F.arms.order(a, b, o)    a load from a to b. o: { kind: "guns"|"techs"|"tanks", gift, air, you } -> the job
     F.arms.jobs()            all that is on its way: { id, a, b, kind, load, st: "wait"|"road"|"you"|"done"|"lost", t0, days, air }
     F.arms.land(j, load)     it has come: what of it did          F.arms.lose(j, who, load)   it has not, and who has it
     F.arms.give(who, load)   who: a country's number, "kites", "gang:<id>", "opp:<i>" (those who want country i's ruler gone)
     F.arms.has(who)          { rifles, ammo, rockets, techs, tanks }    F.arms.take(who, load)
     F.arms.guns(who)         how many men that arms    F.arms.gunOf(who, k)  what the k-th of them carries
     F.arms.at(j)             where it is this minute   F.arms.path(p, q)     the road between two points, as a line
     F.arms.load(car, j)      the crates, by hand of nobody, in the back of it
     F.arms.thief(j, salt)    who would like to have it, or null      F.arms.on   [(what, o)] sold, landed, lost, armed
   Kept in the city's record beside the realm (realm.js book().arms). LOAD: after moves.js, goods.js, roadmen.js                  */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.moves||!F.GOODS)return;
  const g=C.game||{},{hypot,max,min,round,floor}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[arms]",e);return d;}},N=Q.N,short=Q.short,M=F.moves,G=F.GOODS,L=C.loads;
  const day=()=>C.dayCount?C.dayCount()|0:0,now=()=>C.worldDay?C.worldDay():day()+(C.cityHour?C.cityHour():12)/24,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),me=()=>C.player&&C.player.pos,far=q=>{const p=me();return p?hypot(p.x-q.x,p.z-q.z):1e9;},unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:(F.height?max(0,F.height(q.x,q.z)):0)+1.5,z:q.z});
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},heard=(k,i,t,n)=>{const S=F.localNews,d=day();if(S)S.push(["arms"+k+"_"+i,i,()=>day()<=d+(n||6),t]);};

  // ---------------------------------------------------------------- what is in it
  G.rifles={n:"rifles",one:"rifles",from:[],cost:0,worth:9000,kg:52,eats:0,wares:0,how:"guns",burn:2,tone:0xffffff,arms:1};
  G.ammo={n:"ammunition",one:"ammunition",from:[],cost:0,worth:2200,kg:46,eats:0,wares:0,how:"ammo",burn:3,tone:0xffffff,arms:1};
  G.rockets={n:"rockets",one:"rockets",from:[],cost:0,worth:14000,kg:40,eats:0,wares:0,how:"rockets",burn:3,tone:0xffffff,arms:1};
  const IDS=["rifles","ammo","rockets"],MEN={rifles:12,rockets:2};
  if(F.crates&&F.crates.looks){
    const W=.56,D=.40,OLV=0x4b5537,OLB=0x3d462d,ROPE=0xa8946a,STEEL=0x3a3e40,YEL=0xc9a43a;
    const box=(T,a,b)=>{T.box(a,0,.165,0,W,.33,D);T.box(b,0,.345,0,W+.012,.05,D+.012);for(const x of [-.19,.19]){T.box(b,x,.18,D/2+.006,.05,.36,.012);T.box(b,x,.18,-D/2-.006,.05,.36,.012);}for(const s of [-1,1]){T.box(ROPE,s*(W/2+.012),.2,0,.022,.03,.2);T.box(ROPE,s*(W/2+.008),.23,.09,.016,.07,.02);T.box(ROPE,s*(W/2+.008),.23,-.09,.016,.07,.02);}for(const x of [-.12,.12])T.box(STEEL,x,.33,D/2+.014,.045,.07,.01);};
    Object.assign(F.crates.looks,{
      // long guns: on its side in white, a rifle and a number, as they are painted through a tin
      guns(T){box(T,OLV,OLB);for(const s of [-1,1]){const z=s*(D/2+.0145);T.box(0xd9d4bf,0,.2,z,.2,.016,.003);T.box(0xd9d4bf,-.07,.185,z,.05,.026,.003);T.box(0xd9d4bf,.01,.178,z,.016,.036,.003);T.box(0xd9d4bf,.045,.19,z,.012,.02,.003);T.box(0xd9d4bf,.02,.11,z,.12,.022,.003);}},
      // tins of cartridges in a frame: the yellow line says what they are
      ammo(T){T.slats(0x8c7448,0x75603a,.16);for(let i=0;i<2;i++)for(let j=0;j<2;j++){const x=-.132+i*.264,z=-.092+j*.184;T.box(j?0x4a5434:0x454f31,x,.19,z,.245,.3,.165);T.box(0x39422a,x,.35,z,.25,.028,.17);T.box(STEEL,x,.375,z,.12,.014,.02);T.box(YEL,x,.25,z+(j?1:-1)*.0845,.245,.022,.003);}},
      rockets(T){for(let i=0;i<3;i++)for(let y=0;y<2;y++){T.can(0x55603f,0,.09+y*.17,-.13+i*.13,.06,W-.03,10,null,1);for(const s of [-1,1])T.can(0x26282a,s*(W/2-.02),.09+y*.17,-.13+i*.13,.064,.035,10,null,1);}for(const x of [-.16,.16])for(const y of [.01,.175,.345])T.box(0x75603a,x,y,0,.05,.025,D);T.box(YEL,0,.35,0,.12,.01,.1);}
    });
  }
  // the load as it is written: so many crates, so many machines. FULL is one lorry of it
  const FULL={guns:{rifles:20,ammo:12,rockets:4},techs:{techs:3,ammo:4},tanks:{tanks:1,ammo:4}};
  const NAME={guns:"rifles and ammunition",techs:"gun trucks",tanks:"tanks"};
  const sum=(l,f)=>IDS.reduce((s,k)=>s+(l[k]||0)*f(k),0),worth=l=>sum(l,k=>G[k].worth)+(l.techs||0)*62e3+(l.tanks||0)*9e5,none=l=>!l||!["rifles","ammo","rockets","techs","tanks"].some(k=>l[k]>0);

  // ---------------------------------------------------------------- the book
  const book=()=>{const B=Q.book();if(!B.arms)B.arms={s:{},j:[],n:0};return B.arms;};
  const has=w=>Object.assign({rifles:0,ammo:0,rockets:0,techs:0,tanks:0},book().s[w]);
  // so many men have a rifle and something to put into it
  const guns=w=>{const s=has(w);return min(s.rifles*MEN.rifles+s.rockets*MEN.rockets,s.ammo*30+s.rifles*4);};
  const gunOf=(w,k)=>{const s=has(w);return k%7===3&&s.rockets>0||k%5===4&&s.rifles>3?"LMG":s.rifles>0?k%2?"AK-47":"Rifle":null;};
  const troops=i=>C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null,ON=[],tell=(w,o)=>{for(const f of ON)safe(()=>f(w,o));};
  function give(w,l,from){
    if(none(l))return;if(typeof w==="number"){
      // an army: men for whom there was no rifle, and those who had one shoot with it now and then
      const m=troops(w),k=min(1.6,worth(l)/worth(FULL.guns));if(m){m.soldiers=round((m.soldiers||0)+max(4,(m.soldiers||0)*.08)*min(1,(l.rifles||0)/20));m.readiness=min(1,(m.readiness==null?.5:m.readiness)+.1*min(1,k));m.heavy=(m.heavy||0)+(l.tanks||0);}
    }
    const s=book().s[w]=has(w);for(const k in l)s[k]=(s[k]||0)+(l[k]||0);
    if(w==="kites")kites(l);tell("armed",{who:w,load:l,from:from==null?-1:from});save();}
  function take(w,l){const s=book().s[w]=has(w);for(const k in l)s[k]=max(0,s[k]-(l[k]||0));save();}
  /* the Kites: twelve rifles stood in each camp. Men come for a rifle: the camps fill up again, and their pickups are more (militantroad.js) */
  function kites(l){
    const K=C.militants;if(!K||!K.camps||!K.camps.length)return;let n=(l.rifles||0)*MEN.rifles;const cs=K.camps.filter(c=>!c.dead);
    for(const c of cs){c.goods=c.goods||null;if(c.goods)c.goods.rifles=(c.goods.rifles||0)+round((l.rifles||0)*MEN.rifles/cs.length);c.purse=(c.purse||0)+round(worth(l)*.02/cs.length);
      for(const m of c.men||[])if(!m.alive&&!m.ped&&n>0){m.alive=true;n--;}
      const T=c.group&&c.group.trucks;if(T)for(const t of T)if(!t.alive&&!t.car&&(l.techs||0)>0){t.alive=true;t.men=t.men||4;t.rounds=300;t.shield=true;l.techs--;}}}

  // ---------------------------------------------------------------- the road between two points, as a line one can walk along
  const LINES=new Map();
  function path(p,q){
    const key=[p.x,p.z,q.x,q.z].map(v=>round(v)).join();let l=LINES.get(key);if(l)return l;const mid=F.byHighway?safe(()=>F.byHighway(p,q),null):null,P=[{x:p.x,z:p.z},...(mid||[]).map(v=>({x:v.x,z:v.z})),{x:q.x,z:q.z}];let s=0;const S=[0];for(let i=1;i<P.length;i++)S.push(s+=hypot(P[i].x-P[i-1].x,P[i].z-P[i-1].z));
    l={P,S,len:s,road:!!mid,at(d){d=max(0,min(s,d));let i=1;while(i<P.length-1&&S[i]<d)i++;const a=P[i-1],b=P[i],k=(d-S[i-1])/max(.01,S[i]-S[i-1]);return{x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,h:Math.atan2(b.x-a.x,b.z-a.z)};}};
    if(LINES.size>60)LINES.clear();LINES.set(key,l);return l;}
  const gate=i=>{const b=F.bases&&F.bases[i];return b?b.gate:{x:F.places[i][1],z:F.places[i][2]};},line=j=>path(gate(j.a),gate(j.b));
  const at=j=>{if(j.st==="wait"||j.st==="you")return gate(j.a);const k=max(0,min(1,(now()-j.t0)/j.days));if(j.air){const a=gate(j.a),b=gate(j.b);return{x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,h:0,air:true};}const l=line(j);return l.at(l.len*k);};

  // ---------------------------------------------------------------- who would like to have it
  const island=i=>i===16;
  const HATES=j=>{const L_=[];for(const i of [j.b,j.a]){const e=M.foe(i);if(e>=0&&e!==j.a&&e!==j.b&&!L_.includes(e))L_.push(e);}return L_;};
  function thief(j,salt){
    const r=H(j.id*13+(salt||0),j.a*17+j.b,0xa51),K=C.militants,near=(K&&K.camps||[]).filter(c=>!c.dead),l=j.air?null:line(j);let k=0;
    if(near.length)k=l?near.some(c=>{for(let s=0;s<=l.len;s+=200){const p=l.at(s);if(hypot(p.x-c.x,p.z-c.z)<900)return true;}return false;})?.34:.14:.2;
    const E=HATES(j),e=E.length?.36:0,gangs=.05;if(r<e)return{who:E[floor(r/e*E.length)%E.length],kind:"army"};if(r<e+k)return{who:"kites",kind:"kites"};if(r<e+k+gangs){const q=(C.cityGangs||[]).filter(q=>q&&q.id&&!q.dead);if(q.length)return{who:"gang:"+q[floor(H(j.id,3,0xa52)*q.length)].id,kind:"gang"};}return null;}
  const whoName=w=>typeof w==="number"?short(w):w==="kites"?"the Kites":/^gang:/.test(w)?((C.cityGangs||[]).find(q=>"gang:"+q.id===w)||{name:"a gang"}).name:/^opp:/.test(w)?"the opposition in "+short(+w.slice(4)):String(w);

  // ---------------------------------------------------------------- a load is ordered, it goes, it comes
  function order(a,b,o){
    o=o||{};const B=book(),kind=o.kind||"guns",air=!!(o.air||kind==="tanks"),l=air?hypot(F.places[a][1]-F.places[b][1],F.places[a][2]-F.places[b][2]):path(gate(a),gate(b)).len;
    const j={id:++B.n,a,b,kind,load:Object.assign({},FULL[kind]),air:air?1:0,gift:o.gift?1:0,st:"wait",t0:now()+(o.you?0:.12+H(B.n,a,0xa53)*.2),days:max(.05,l/(air?60e3:21e3)),by:o.you?"you":""};
    B.j.push(j);while(B.j.length>14){const k=B.j.findIndex(q=>q.st==="done"||q.st==="lost");B.j.splice(k<0?0:k,1);}tell("sold",j);save();return j;}
  const cut=(l,k)=>{const o={};for(const q in l)o[q]=round(l[q]*k);return o;};
  function land(j,l){
    if(j.st==="done"||j.st==="lost")return;j.st="done";j.end=day();l=l||j.load;give(j.b,l,j.a);Q.sour(j.b,j.a,j.gift?6:3);tell("landed",{j,load:l});
    if(H(j.id,1,0xa54)<.5)heard(j.id,j.b,"The army got a big shipment of guns from "+short(j.a)+" last night. My cousin helped unload it.");save();}
  function lose(j,who,l){
    if(j.st==="done"||j.st==="lost")return;j.st="lost";j.end=day();j.who=who;l=l||j.load;if(who!=null&&who!=="you"&&!none(l))give(who,l,j.a);const n=whoName(who);
    wire(who==null||who==="you"?"A shipment of "+NAME[j.kind]+" from "+short(j.a)+" to "+short(j.b)+" has gone missing.":typeof who==="number"?short(who)+" has seized a shipment of "+NAME[j.kind]+" headed for "+short(j.b)+".":n[0].toUpperCase()+n.slice(1)+" have hijacked a shipment of "+NAME[j.kind]+" on its way to "+short(j.b)+".");
    if(typeof who==="number"){Q.sour(j.b,who,-14);Q.sour(j.a,who,-10);}
    if(!j.gift)Q.sour(j.b,j.a,-4);tell("lost",{j,who,load:l});save();}

  /* THE LEDGER GOES ON WITHOUT YOU. What nobody is near to is a number with a place; once on its way it is asked whether somebody
     lies in wait, and where. Whoever is near sees the lorry itself (convoy.js), and then nothing is asked: it happens. */
  function roll(){
    for(const j of book().j){if(j.st==="wait"&&!j.by&&now()>=j.t0){j.st="road";j.t0=now();const q=thief(j,1);if(q&&H(j.id,j.b,0xa55)<.62)j.trap={at:.25+H(j.id,5,0xa56)*.5,who:q.who,kind:q.kind};}
      if(j.st!=="road"||j.real)continue;const k=(now()-j.t0)/j.days;
      if(j.trap&&k>=j.trap.at){const w=j.trap,guard=min(.5,.18+Q.size(j.a,"base")*.09);delete j.trap;if(H(j.id,7,0xa57)>guard){lose(j,w.who,cut(j.load,.6+H(j.id,8,0xa58)*.4));continue;}if(H(j.id,9,0xa59)<.6)heard(j.id,j.b,"Somebody tried to hijack that army truck from "+short(j.a)+". It made it here, but it was full of holes.");}
      if(k>=1)land(j);}}
  // the others, each morning: a friend at war first, then whoever pays and is liked
  function day_(){
    const d=day(),L_=[],busy=(a,b)=>book().j.some(j=>j.a===a&&j.b===b&&j.st!=="done"&&j.st!=="lost");
    for(let a=0;a<N;a++){if(Q.head(a)!==a||Q.yours(a)&&a)continue;for(let b=0;b<N;b++){if(a===b||Q.head(b)!==b||island(a)||island(b)||busy(a,b)||M.foe(a)===b)continue;const v=Q.likes(a,b),al=Q.allied(a,b),need=M.foe(b)>=0?1:0;if(!al&&!(M.trades(a,b)&&v>=8))continue;if(sellable(a,b)!=="")continue;L_.push([a,b,(al?1.6:.7)*(need?3:1)*(.4+Q.LAND[a].arms)]);}}
    const n=H(d,1,0xa5a)<.7?1:0;for(let i=0;i<n&&L_.length;i++){let r=H(d,2+i,0xa5b)*L_.reduce((s,q)=>s+q[2],0),k=0;while(k<L_.length-1&&(r-=L_[k][2])>0)k++;const [a,b]=L_.splice(k,1)[0];sell(a,b);}}

  // ---------------------------------------------------------------- the two words of a ruler
  const PRICE={guns:18e3,techs:24e3,tanks:42e3};
  const sellable=(a,b)=>M.foe(a)===b?"We're at war with them.":!Q.allied(a,b)&&!(M.trades(a,b)&&Q.likes(a,b)>=8)?"They don't trust us enough to buy weapons from us.":Q.money(b)<PRICE.guns*1.2?"They can't afford it.":book().j.some(j=>j.a===a&&j.b===b&&/wait|road|you/.test(j.st))?"We've already got a shipment on its way to them.":"";
  const kindFor=(a,b)=>{const h=H(a*7+b,day(),0xa5c);return Q.money(b)>PRICE.tanks*1.3&&h<.14&&Q.size(a,"base")>1?"tanks":Q.money(b)>PRICE.techs*1.3&&h<.42?"techs":"guns";};
  function sell(a,b,kind){if(sellable(a,b)!=="")return null;kind=kind||kindFor(a,b);if(!Q.pay(b,PRICE[kind]))return null;Q.earn(a,PRICE[kind]);const e=M.foe(b);if(e>=0&&e!==a)Q.sour(e,a,-11);const j=order(a,b,{kind});if(e>=0||kind!=="guns"||H(j.id,2,0xa5d)<.4)wire(short(a)+" sells "+NAME[kind]+" to "+short(b)+".");return j;}

  // ---------------------------------------------------------------- crates that are there
  // (from the front of the hold to the back; `skip` crates of it are gone already)
  function load(car,j){
    if(!L||!car)return 0;const w=L.place(car),p=car.pos||car.group.position;let n=0;if(!w)return 0;const R=[];for(const k of IDS)for(let i=0;i<(j.load[k]||0);i++)R.push(k);R.sort((a,b)=>H(R.length,a.length,1)-H(R.length,b.length,1));
    for(const id of R){const b=L.put(p.x,(p.y||0)+1.2,p.z,{id,of:"arms",job:j.id});if(!b)break;if(!L.hand(b,car,w,-9)){L.gone(b);break;}n++;}return n;}
  const aboard=(car,j)=>{const l={};if(L&&car)for(const b of L.inCar(car))if(b.goods.job===j.id&&!b.goods.burnt)l[b.goods.id]=(l[b.goods.id]||0)+1;return l;};
  const count=l=>IDS.reduce((s,k)=>s+(l[k]||0),0);

  let acc=0;
  if(C.onUpdate)C.onUpdate(48.36,dt=>{if(g.mode!=="city"||g.state&&g.state!=="playing"||!C.polity)return;if(C.worldIsMine&&!C.worldIsMine())return;if((acc+=dt||0)<2)return;acc=0;roll();const B=book(),d=day();if(B.day==null||B.day>d)B.day=d;else if(B.day<d&&(C.cityHour?C.cityHour():12)>=7){B.day=d;day_();save();}});
  F.arms={order,jobs:()=>book().j,job:id=>book().j.find(j=>j.id===id)||null,land,lose,give,has,take,guns,gunOf,at,path,line,gate,load,aboard,count,cut,worth,thief,whoName,sell,sellable,roll,day:day_,on:ON,FULL,NAME,PRICE,IDS,wire,heard,_none:none};
})(window.CBZ);

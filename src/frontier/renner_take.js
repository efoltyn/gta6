/* What there is to take at Renner's, and where it came from.

   THE MONEY IS REAL. Every evening at half past six his share comes in out of the drawers
   of the bars and pawnbrokers of four towns (city/shops.js, the one ledger of what a shop
   has): a fifth of what is in each, so a shop robbed at noon sends little and one that
   pays somebody else sends nothing. Freight adds its own. Philippa Crane counts it on the
   steel table till nine, with a man beside her; then it goes into the safe in the study.
   On Monday morning the week goes to the bank in Rivergate. So: fullest on Sunday night.

   The safe is the city's own (city/bank.js): a charge, his key, or he himself with his
   hands up. In it lies the ledger too. Watches in the dressing room, five cars in the bays.

     F.rennerBook(D, now)   the money moved on to `now` ({day, hour}); a pure step over D
     P.D                    what is kept between sessions: {cash, table, ev, book, ...}      */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,g=C.game||{},KIND={bar:1,pawn:1,club:1,stripclub:1},COAST=[12,4,11,5],FREIGHT=650,SHARE=.2;
  const D=P.D={cash:4200,table:0,ev:null,bank:null,book:"his",watch:-9,loss:null};
  const save=()=>{try{F.save&&F.save();}catch(e){}},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3);};
  P.shops=()=>{const L=[];for(const i of COAST){const T=F.towns&&F.towns[i];if(T&&T.shops)for(const l of T.shops)if(KIND[l.kind]&&!l.demolished)L.push(l);}return L;};
  // one evening's round
  P.collect=()=>{let n=FREIGHT;const lost=[],hers=F.fifthPays&&F.fifthPays();for(const l of P.shops().concat(hers?[hers]:[])){                                      // (and Nell, since they put her window in: fifth.js)
    if(D.free&&D.free[l.building&&l.building.name]>0||C.cityRacketMine&&C.cityRacketMine(l)){lost.push(l);continue;}let t=0;try{t=C.cityTill&&C.cityTill.take?C.cityTill.take(l,{frac:SHARE,by:"renner"}).taken||0:0;}catch(e){}n+=t;}P.lost=lost;return Math.round(n);};
  F.rennerBook=(D,now,collect)=>{
    const ev=now.hour>=18.5||now.hour<6?now.day:now.day-1,mon=wd=>((wd+1)%7)===0;if(D.ev==null){D.ev=ev;D.bank=now.day;return[];}const done=[];
    // Monday's run to the bank stands between Sunday's count and Monday's
    for(let k=Math.max(D.ev+1,ev-7);k<=ev;k++){D.cash+=D.table;D.table=0;if(mon(k)&&D.bank<k){D.bank=k;D.cash=Math.round(D.cash*.12);done.push("bank");}if(!P.stopped||!P.stopped(k))D.table=collect(k);done.push("count");}
    if(ev>D.ev)D.ev=ev;if(mon(now.day)&&now.hour>=10&&D.bank<now.day){D.bank=now.day;D.cash=Math.round((D.cash+D.table)*.12);D.table=0;done.push("bank");}
    if(D.table>0&&!(now.hour>=18.5&&now.hour<21&&now.day===ev)){D.cash+=D.table;D.table=0;done.push("safe");}
    return done;
  };
  // a new life: nobody has robbed him yet, nobody is dead (first_hour.js)
  P.anew=()=>{if(F.data)delete F.data.renner;if(!P.base)return;for(const k in D)delete D[k];Object.assign(D,JSON.parse(P.base));if(F.data)F.data.renner=D;const l=P.life;if(l){l.dead=false;l.man=null;l.alarm=l.look=l.shownOut=0;l.pass=null;l.alarmed=false;}for(const q of F.parked||[])if(q.renner&&q.gone){q.gone=0;q.car=null;}};
  const loss=()=>D.loss||(D.loss={cash:0,watches:0,cars:0,book:false,seen:false});
  P.took=(what,n)=>{const l=loss();if(what==="book")l.book=true;else l[what]=(l[what]||0)+(n||1);const L=P.life;if(L&&(L.alarm>0||L.alarmed))l.seen=true;save();};

  let S=null,L=null,sf=null,where=null;
  function build(){
    if(!P.base)P.base=JSON.stringify(D);if(F.data){if(F.data.renner)Object.assign(D,F.data.renner);F.data.renner=D;}                 // (kept with the towns' names and deeds: places.js)
    L=P.life;S=L.S;const T=window.THREE,b=S.shells.house&&S.shells.house.building,p=b&&b._house;if(!p||!T)return;where={};
    const at=(type,k,b,p)=>{const r=p.floors[k].rooms.find(q=>q.type===type);if(!r)return null;const q=p.F.P((r.d0+r.d1)/2,(r.t0+r.t1)/2);return{x:b.ox+q.x,y:p.floors[k].y,z:b.oz+q.z,r};};
    where.watches=at("wardrobe",1,b,p);
    const s=p.spots.safe;if(C.citySafe&&s){const q=p.F.P(s.d,s.t);sf=S.safe=C.citySafe({parent:S.A.root,lx:b.ox+q.x,ly:p.floors[0].y+.02,lz:b.oz+q.z,yaw:p.F.yaw(-s.fd,0),gy:0,floorY:p.floors[0].y,grade:"office",of:1,refillDays:1e9,name:"Renner's safe",id:"renner-safe"});
      if(sf){sf.group.userData.dynamic=true;sf.group.traverse(o=>{o.matrixAutoUpdate=true;});
        // (he need not be led to it: with his hands up in the same room he says the numbers)
        sf.keeper=()=>{const m=L.man;if(!m||m.dead||!m.pos||!(m.surrender||m.gunpoint||m.poseHandsUp||m.char&&m.char.handsUp))return null;return Math.hypot(m.pos.x-sf.x,m.pos.z-sf.z)<7&&Math.abs(m.pos.y-sf.y)<2?Object.create(m,{_keepBusy:{value:1},pos:{value:{x:sf.x,y:sf.y,z:sf.z}}}):null;};}}
    const lb=S.shells.lodge&&S.shells.lodge.building,lp=lb&&lb._house;if(lp)where.table=at("count",0,lb,lp);
    // the money on the table: bundles, as many as there is
    if(where.table){const G=new T.BoxGeometry(.16,.055,.075),m=new T.InstancedMesh(G,new T.MeshLambertMaterial({color:0x7f9a72}),64),o=new T.Object3D();for(let i=0;i<64;i++){const r=i%16,h=Math.floor(i/16);o.position.set(where.table.x+(r%2?.1:-.14)+(C.hash01?C.hash01(i,3,9)-.5:0)*.03,where.table.y+.93+h*.058,where.table.z-.62+Math.floor(r/2)*.18);o.rotation.y=(C.hash01?C.hash01(i,5,9)-.5:0)*.3;o.updateMatrix();m.setMatrixAt(i,o.matrix);}m.count=0;m.visible=false;m.name="Renner's money";m.frustumCulled=false;m.userData.dynamic=true;S.A.root.add(m);S.stacks=m;}
    const was=C.onSafeOpened;C.onSafeOpened=(q,how,n)=>{if(was)was(q,how,n);if(q===sf){D.cash=0;if(n>0)P.took("cash",n);}};
    if(C.interactions&&C.interactions.registerFixtures)C.interactions.registerFixtures({id:"renner-take",kind:"rennertake",prio:8,thumb:"armed",
      list:(ctx,px,pz)=>{if(!where||Math.abs(px-P.x)>70||Math.abs(pz-P.z)>60)return null;const y=C.player.pos.y||0,o=[],near=(q,r)=>q&&Math.abs(q.x-px)<r&&Math.abs(q.z-pz)<r&&Math.abs(q.y-y)<1.6;
        if(D.table>0&&near(where.table,2.6))o.push({who:"table",x:where.table.x,y:where.table.y+1,z:where.table.z});if(near(where.watches,2.2)&&day()-D.watch>=7)o.push({who:"watches",x:where.watches.x,y:where.watches.y+1,z:where.watches.z});
        if(sf&&sf.open&&D.book==="his"&&near(sf,2.4))o.push({who:"book",x:sf.x,y:sf.y+.8,z:sf.z});return o.length?o:null;},
      reach:()=>2.7,dot:()=>.1,name:r=>({table:"The day's money",watches:"His watches",book:"A ledger"})[r.who],
      verbs:[{id:"renner-money",slot:"e",prio:9,bad:true,label:()=>"Take "+cash(D.table),canShow:r=>r.who==="table",onSelect:()=>{const n=D.table;D.table=0;P.took("cash",n);if(C.cashBags&&C.cashBags.payout)C.cashBags.payout(C.player.pos.x,where.table.y,C.player.pos.z,n,{src:"renner-table",srcName:"Renner's table",spread:.5,cap:4,onFloor:false});else if(C.city&&C.city.addCash)C.city.addCash(n);crime(180);show();}},
        {id:"renner-watches",slot:"e",prio:9,bad:true,label:()=>"Take the watches",canShow:r=>r.who==="watches",onSelect:()=>{D.watch=day();C.cityEcon&&C.cityEcon.add&&C.cityEcon.add("Rolex",5);P.took("watches",5);note("Five watches, still wound. He will know before breakfast.",3.4);crime(120);}},
        {id:"renner-ledger",slot:"e",prio:10,bad:true,label:()=>"Take the ledger",canShow:r=>r.who==="book",onSelect:()=>{D.book="you";P.took("book");note("Names, dates, sums, in his own hand. The harbour marshal is on every fourth page.",5);crime(60);}}]});
  }
  const cash=n=>"$"+Math.round(n).toLocaleString("en-US"),day=()=>C.dayCount?C.dayCount()|0:0,crime=n=>{if(C.cityCrime){try{C.cityCrime(n,{x:C.player.pos.x,z:C.player.pos.z,type:"burglary"});}catch(e){}}if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  function show(){const m=S&&S.stacks;if(!m)return;const n=Math.min(64,Math.ceil(D.table/70));if(m.count!==n){m.count=n;m.visible=n>0;m.instanceMatrix.needsUpdate=true;}}
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.89,dt=>{
    if((acc+=dt||0)<1)return;acc=0;if(g.mode&&g.mode!=="city"||!P.life)return;if(!S){build();if(!S)return;}
    const now={day:day(),hour:C.cityHour?C.cityHour():12},ev=F.rennerBook(D,now,P.collect);
    if(ev.length){save();if(ev.includes("count")&&D.loss){const l=D.loss;D.loss=null;if(P.noticed)P.noticed(l);save();}}
    show();if(sf&&!sf.open){sf.of=Math.max(1,D.cash);sf._bal=D.cash;}
    // his key is in his pocket (city/keys.js: whoever goes through it has it)
    if(L.man&&!L.man._rennerKey&&C.cityKeys&&C.cityKeys.givePed){L.man._rennerKey=1;try{C.cityKeys.givePed(L.man,"renner-safe","Renner's safe");}catch(e){}}
    if(L.alarm>0)L.alarmed=true;else if(L.zone==="out"||L.zone===undefined){if(L.alarmed&&D.loss)D.loss.seen=true;L.alarmed=false;}
    // a car that is not in its bay and not coming back
    for(const q of F.parked||[])if(q.renner&&q.car&&q.car.pos&&!q.gone&&(q.car.player||q.car.stolen||q.car.owned)&&Math.hypot(q.car.pos.x-q.x,q.car.pos.z-q.z)>20){q.gone=1;P.took("cars",1);}
  });
})(window.CBZ);

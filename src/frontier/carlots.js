/* Westhaven: cars standing for sale out of doors, and the auction yard.

   THE FORECOURT. A dealer's floor cars are real cars you walk up to and buy
   (city/dealership.js); a town that lives from cars has most of them outside.
   A shop with `sale: {k, cars}` (towns.js) has them in rows before its front:
   real cars, on the dealer's own list, with his sticker in the windscreen. So
   you can buy one, finance one, or get in and drive it off the lot, which is
   stealing it. k: what he asks, against the catalogue (a used lot asks less).

   THE AUCTION. Ten cars in a row on a fenced yard. Nothing is shown and no car
   slides about: the auctioneer walks the row, as they do at a country sale, and
   the buyers walk with him. Each buyer has his own limit for each car. You bid
   standing at it. A car of your own (or not of your own) parked in the marked
   bay goes under the hammer next; one without papers fetches half.

     F.forecourts(A, town, lay, PARKED)          plans the rows (dress.js)
     F.forecourtDress(K, A, town, lay, clear)    poles, flags, lamps
     F.auctionYard(A, town, at, PARKED)          plans it, posts its people
     F.auctionDress(K, A, town, at)              the fence, the stand, the hut
     F.auctions                                  the yards (checks read them)    */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,SALE=[],YARDS=F.auctions=[],g=C.game;
  const money=n=>"$"+String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,",");
  const model=(name,k)=>{const E=C.cityEcon,m=E&&E.carByName?E.carByName(name):null;return m&&k&&k!==1?Object.assign({},m,{value:Math.max(400,Math.round(m.value*k/50)*50)}):m;};
  const PAINTS=[0x8f3a30,0x3f5a78,0xb9b8b0,0x2c2e31,0x6e7a5a,0x9a8a68,0x51606a,0x7a5a3c,0xc2b89a];

  // ---- the forecourts
  // rows from the road in; the walk to the door is left open down the middle
  F.forecourtSpots=l=>{
    const nx=l.door.nx,nz=l.door.nz,tx=-nz,tz=nx,run=nx?l.d:l.w,out=[];
    for(const o of [16.4,6.6])for(let j=0;3.9+j*3.2<run/2+4.6;j++)for(const s of [1,-1])out.push({x:l.door.x+nx*o+tx*s*(3.9+j*3.2),z:l.door.z+nz*o+tz*s*(3.9+j*3.2),face:Math.atan2(nx,nz)});
    return out;
  };
  F.forecourts=(A,town,lay,PARKED)=>{
    // the ground they stand on: paved from the shop's front to the road
    const paved=lay.lots.filter(l=>l.pick&&l.pick.sale).map(l=>{const nx=l.door.nx,nz=l.door.nz,run=(nx?l.d:l.w)+14;return{x:l.door.x+nx*11,z:l.door.z+nz*11,w:nx?23:run,d:nx?run:23};});
    if(paved.length&&F.patch)F.patch(A.root,paved,"tarmac");
    for(const l of lay.lots){
      const s=l.pick&&l.pick.sale;if(!s)continue;
      F.forecourtSpots(l).slice(0,s.cars.length).forEach((p,i)=>{
        const name=s.cars[i],q={x:p.x,z:p.z,face:p.face+(H(p.x,p.z,0x5a1)-.5)*.05,model:name,make:()=>model(name,s.k),color:s.k<1?PAINTS[(H(p.x,p.z,0x5a2)*PAINTS.length)|0]:null,A,car:null,lot:l};
        PARKED.push(q);SALE.push(q);
      });
    }
  };
  const v=new THREE.Vector3();
  // his list has them as soon as his shop and the car both stand (either can be raised again as you come and go)
  function list(q,A){
    const c=q.car;if(!c||!c.group||c.dead||c.owned||c.player||c._showroomBought)return;
    const L=q.live&&q.live.building?q.live:(q.live=(A.shopLots||[]).find(l=>l.kind==="carlot"&&Math.abs(l.cx-q.lot.cx)<1&&Math.abs(l.cz-q.lot.cz)<1)),b=L&&L.building,own=b&&b.group&&b.group.parent&&C.cityShowroomCars?C.cityShowroomCars(b.group):null;
    if(!own||own.some(r=>r.car===c))return;
    b.group.updateMatrixWorld(true);b.group.worldToLocal(v.set(q.x,0,q.z));
    own.push({b,group:b.group,kind:"carlot",model:c.model,color:c.color,lx:v.x,ly:.05,lz:v.z,ang:q.face-(b.group.rotation.y||0),floorY:0,soldT:0,stock:1000+Math.floor(H(q.x,q.z,0x5a3)*8999),spawned:true,car:c,x:q.x,y:0,z:q.z,lot:L});
  }
  // a string of flags from pole to pole, sagging
  function bunting(K,s,e,col){
    const D=Math.hypot(e[0]-s[0],e[1]-s[1]),n=Math.round(D/.95),ry=Math.atan2(e[0]-s[0],e[1]-s[1]),f=t=>[s[0]+(e[0]-s[0])*t,6-.6*4*t*(1-t),s[1]+(e[1]-s[1])*t];
    for(let i=0;i<8;i++){const p=f(i/8),q=f((i+1)/8);K.rod("wire",p[0],p[1],p[2],q[0],q[1],q[2],.012,3);}
    for(let i=1;i<n;i++){const p=f(i/n),t=new THREE.BufferGeometry(),c=Math.cos(ry-Math.PI/2)*.19,z=-Math.sin(ry-Math.PI/2)*.19;
      t.setAttribute("position",new THREE.Float32BufferAttribute([-c,0,-z, c,0,z, 0,-.42,0, c,0,z, -c,0,-z, 0,-.42,0],3));t.computeVertexNormals();t.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(12),2));t.translate(p[0],p[1]-.02,p[2]);K.put(col[i%3],t);}
  }
  F.forecourtDress=(K,A,town,lay,clear)=>{
    const O=C.outskirts,x0=town.x,z0=town.z;
    for(const l of lay.lots){
      if(!(l.pick&&l.pick.sale))continue;
      const nx=l.door.nx,nz=l.door.nz,tx=-nz,tz=nx,run=(nx?l.d:l.w)/2+6.4,at=(a,o)=>[l.door.x-x0+tx*a+nx*o,l.door.z-z0+tz*a+nz*o],P=[];
      for(const o of [2.2,20.4])for(const s of [-1,1]){
        const [x,z]=at(s*run,o);if(!clear(x+x0,z+z0,.3)){P.push(null);continue;}P.push([x,z]);
        K.cyl("steel",x,3.1,z,.07,.09,6.2,8);K.solid(x-.12,x+.12,z-.12,z+.12,0,6.2);
        K.box("steel",x-tx*s*.5,6.1,z-tz*s*.5,nx?.08:1.1,.08,nx?1.1:.08);K.box("lampOn",x-tx*s*.95,6.02,z-tz*s*.95,nx?.3:.55,.1,nx?.55:.3);
        F.lightAt(A,x+x0-tx*s*.95,6,z+z0-tz*s*.95,0);
      }
      // strings of flags from pole to pole, sagging
      const col=[["clC","clA","amberC"],["blue","clA","clC"],["tealB","amberC","clA"]][Math.floor(H(l.cx,l.cz,0x5a4)*3)];
      // (over the names on the showroom's brand wall, not across them: strung high, and none along the wall itself)
      for(const [a,b] of [[0,1],[2,3],[0,2],[1,3]]){const s=P[a],e=P[b];if(!s||!e)continue;const o=q=>Math.abs((q[0]+x0-l.door.x)*nx+(q[1]+z0-l.door.z)*nz);if(o(s)<4&&o(e)<4)continue;
        bunting(K,s,e,col);
      }
      // white lines between the cars
      for(const o of [16.4,6.6])for(let j=0;3.9+j*3.2<run-1.8;j++)for(const s of [1,-1]){const [x,z]=at(s*(3.9+j*3.2+1.6),o);K.box("clA",x,.034,z,nx?4.6:.09,.006,nx?.09:4.6);}
    }
  };

  // ---- the auction yard: its middle at {x, z}, the gate north. Two rows of cars nose to
  // nose across an aisle, a way straight in from the gate between them, the crowd in the aisle
  const N=12,W=24,DP=16,HOURS=[9,18],BAY=[18.4,-11];
  const at=(Y,x,z)=>({x:Y.x+x,z:Y.z+z}),slotX=i=>{const j=i%6;return j<3?-3.5-(2-j)*3.75:3.5+(j-3)*3.75;};
  // row 0 against the stand, noses north; row 1 with its back to the gate. `nose`: where the bonnet ends, `s`: the way it looks
  const slot=i=>i<6?{x:slotX(i),z:5.1,nose:2.7,s:-1,face:Math.PI}:{x:slotX(i),z:-7.7,nose:-5.3,s:1,face:0};
  const RUN=["Bison Vista","Kotori Pip","Bison Rampart","Bison Stampede","Bison Hauler","Kotori Kaze","Metro Cab","Bison Frontier","Kotori Sprout","Adler 901 Turbo","Bison Eldorado","Voltra Ion","Bison Apex","Bison Rampart"];
  const step=p=>p<1500?50:p<5000?100:p<20000?500:1000,round=p=>Math.max(200,Math.round(p/step(p))*step(p));
  F.auctionYard=(A,town,d,PARKED)=>{
    const Y={A,town,x:town.x+d.x,z:town.z+d.z,lots:[],bids:[],crew:null,cur:null,phase:"idle",t:0,price:0,next:0,leader:null,going:0,you:false,day:-1};
    for(let i=0;i<N;i++){
      const S=slot(i),p=at(Y,S.x,S.z),name=RUN[(i+Math.floor(H(p.x,p.z,0x5b0)*RUN.length))%RUN.length],k=.5+.45*H(p.x,p.z,0x5b1);
      const q={x:p.x,z:p.z,face:S.face,model:name,make:()=>model(name,k),color:PAINTS[(H(p.x,p.z,0x5b2)*PAINTS.length)|0],A,car:null,i,sold:false,yard:Y};Y.lots.push(q);PARKED.push(q);
    }
    YARDS.push(Y);
    if(F.patch)F.patch(A.root,[{x:Y.x,z:Y.z,w:W*2+2,d:DP*2+2}],"gravel");
    if(C.cityStaffPost){
      if(C.cityStaffVenue)C.cityStaffVenue("auction"+town.id,{stations:16,note:"the auction at "+town.name});
      const post=(id,x,z,face,job,o)=>{const p=at(Y,x,z);return C.cityStaffPost(Object.assign({venue:"auction"+town.id,id:"auction"+town.id+":"+id,x:p.x,z:p.z,face,near:120,far:230,job,archetype:"laborer",opts:{wealth:.4,aggr:.2}},o));};
      const S=slot(2);Y.crew={man:post("man",S.x-1.7,S.nose-.8,Math.PI,"auctioneer",{archetype:"professional",opts:{wealth:.6,aggr:.2}}),clerk:post("clerk",S.x+1.8,S.nose-1,Math.PI,"auction clerk"),
        buyers:[0,1,2,3,4,5,6,7].map(k=>{const p=spot(2,k);return post("b"+k,p.x,p.z,0,["car dealer","farmer","mechanic","car dealer","rancher","scrap dealer","driver","car dealer"][k],{archetype:"resident",opts:{wealth:.35+k*.05,aggr:.25}});})};
    }
    return Y;
  };
  // where buyer k stands for car i: two loose ranks in front of it
  function spot(i,k){const S=slot(i);return{x:S.x+(k-3.5)*.86+(k%2)*.3,z:S.nose+S.s*(3.9+(k%2)*1.25+(k%3)*.22)};}
  const E=()=>C.cityErrand,up=p=>p&&p.ped&&!p.ped.dead&&!(p.ped.ko>0)&&!p.ped.rage&&!p.ped.surrender&&p.ped.state!=="flee"?p.ped:null;
  const say=(p,t,s)=>{const b=up(p);if(b&&C.citySay){try{C.citySay(b,t,null,{secs:s||1.7,force:true});}catch(e){}}};
  // send somebody to stand somewhere; he is pinned there again when he arrives
  function send(Y,p,x,z,face){const w=at(Y,x,z);p.goal={x:w.x,z:w.z,face};p.x=w.x;p.z=w.z;p.face=face;}
  function walk(p){
    const b=up(p),q=p&&p.goal;if(!b||!q)return true;
    const d=Math.hypot(b.pos.x-q.x,b.pos.z-q.z);
    if(d<.7){if(b._auction){E().free(b);b._auction=false;}b.staffPost={x:q.x,z:q.z,face:q.face};b.state="idle";b.speed=0;p.goal=null;return true;}
    b._auction=true;b.staffPost=null;E().go(b,q.x,q.z,false);return false;                       // (his post comes off while he walks: it holds him where it is)
  }
  const funds=()=>(g.cash||0)+(g.cityBank||0);
  function pay(n){if(funds()<n)return false;const c=Math.min(g.cash||0,n);g.cash=(g.cash||0)-c;if(n>c)g.cityBank=(g.cityBank||0)-(n-c);if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();return true;}
  const here=q=>q&&q.car&&q.car.group&&!q.car.dead&&!q.car.player&&!q.car.owned===!q.yours&&Math.hypot(q.car.pos.x-q.x,q.car.pos.z-q.z)<3.4;
  const worth=q=>{const c=q.car;let k=1;if(C.cityVehicleCondition){try{k=(C.cityVehicleCondition(c)||{}).valueMul||1;}catch(e){}}const v=(c.model&&c.model.value)||1500;return Math.max(300,(q.hot&&C.carWorth?C.carWorth.street(v):v)*k*(q.hot?.5:1));};
  const limit=(Y,q,k)=>worth(q)*(.52+.5*H(q.x*1.3+k*7.7,q.z+Y.day*3.1,0x5b3+q.i));
  function start(Y,q){
    Y.cur=q;Y.phase="walk";Y.t=0;Y.leader=null;Y.you=false;Y.going=0;Y.price=0;Y.next=round(worth(q)*.34);
    const lx=q.x-Y.x,flip=q.bay?-1:1,z=q.z-Y.z;
    if(q.bay){send(Y,Y.crew.man,lx-2.4,z,Math.PI/2);send(Y,Y.crew.clerk,lx-2.4,z+1.6,Math.PI/2);Y.crew.buyers.forEach((p,k)=>send(Y,p,lx-4.6-(k%2)*1.2,z+(k-3.5)*.95,Math.PI/2));}
    else{const S=slot(q.i);send(Y,Y.crew.man,lx-1.75,S.nose+S.s*.8,S.face);send(Y,Y.crew.clerk,lx+1.8,S.nose+S.s,S.face);Y.crew.buyers.forEach((p,k)=>{const s=spot(q.i,k);send(Y,p,s.x,s.z,S.face-Math.PI);});}
  }
  function sold(Y){
    const q=Y.cur,n=Y.price,c=q.car;Y.phase="rest";Y.t=0;
    if(!Y.leader){say(Y.crew.man,"No sale. Next car.",2);q.passed=true;return;}
    say(Y.crew.man,Y.you?"Sold! "+money(n)+", to you.":"Sold! "+money(n)+".",2.4);q.sold=true;
    if(Y.you){
      if(!pay(n)){say(Y.crew.man,"You don't have the money? Okay, next car.",2.4);q.sold=false;q.passed=true;return;}
      c.owned=true;c.stolen=false;c._persist=true;c._showroomBought=true;if(C.city&&C.city.note)C.city.note("The "+c.model.name+" is yours for "+money(n)+". Keys are in it.",4);if(C.cityWorldCommit)C.cityWorldCommit();
    }else if(q.bay){
      const cut=Math.round(n*.9);c.owned=false;c._hammered=true;if(C.city&&C.city.addCash)C.city.addCash(cut);if(C.city&&C.city.note)C.city.note(c.model.name+" sold for "+money(n)+". "+money(cut)+" to you, the yard keeps the rest.",5);Y.gone=c;
    }
  }
  function tick(Y,dt){
    const you=C.player,p=you&&you.pos,M=Y.crew&&Y.crew.man;if(!p||!M)return;
    const d=Math.hypot(p.x-Y.x,p.z-Y.z),day=C.worldDay?C.worldDay()|0:0,h=C.cityHour?C.cityHour():12;
    if(day!==Y.day&&d>60){Y.day=day;for(const q of Y.lots){q.passed=false;if(q.sold){q.sold=false;if(q.car&&q.car.group&&!q.car.owned&&!q.car.player&&here(q)&&C.cityScrapCar)C.cityScrapCar(q.car);q.car=null;}}}
    if(Y.gone&&d>70){const c=Y.gone;Y.gone=null;if(!c.player&&!c.owned&&C.cityScrapCar)C.cityScrapCar(c);}
    if(d>75||h<HOURS[0]||h>=HOURS[1]||!up(M)){if(Y.you&&d>75)Y.you=false,Y.leader=null;if(Y.phase!=="idle"){Y.phase="idle";for(const q of [M,Y.crew.clerk,...Y.crew.buyers])if(q.ped&&q.ped._auction){E().free(q.ped);q.ped._auction=false;}}return;}
    Y.t+=dt;
    if(Y.phase==="idle"||(Y.phase==="rest"&&Y.t>3.2)){const q=(Y.bay&&here(Y.bay)&&!Y.bay.sold&&!Y.bay.passed?Y.bay:null)||[2,3,8,9,1,7,4,10,0,6,5,11].map(i=>Y.lots[i]).find(q=>q&&!q.sold&&!q.passed&&here(q));if(q)start(Y,q);else if(Y.phase==="rest"&&!Y.done){Y.done=day;say(M,"That's the lot for today. See you in the morning.",3);}return;}
    if(!Y.cur||(Y.phase!=="rest"&&!here(Y.cur))){Y.phase="rest";Y.t=1;return;}                  // somebody drove it away
    if(Y.phase==="walk"){
      let n=0;for(const q of [M,Y.crew.clerk,...Y.crew.buyers])if(walk(q))n++;
      if((!M.goal&&n>=6&&Y.t>2)||Y.t>22){Y.phase="bid";Y.t=0;Y.wait=2.6;for(const q of [Y.crew.clerk,...Y.crew.buyers])q.goal&&walk(q);say(M,(Y.cur.bay?(Y.cur.hot?"No papers on this one. ":"Fresh in. "):"Lot "+(Y.cur.i+1)+". ")+Y.cur.car.model.name+". Who'll give me "+money(Y.next)+"?",3);}
      return;
    }
    if(Y.phase!=="bid")return;
    for(const q of [Y.crew.clerk,...Y.crew.buyers])if(q.goal)walk(q);
    if(Y.t<Y.wait)return;Y.t=0;Y.n=(Y.n|0)+1;
    const can=Y.crew.buyers.map((b,k)=>[b,k]).filter(([b,k])=>up(b)&&b!==Y.leader&&limit(Y,Y.cur,k)>=Y.next);
    if(can.length&&!(Y.going>0&&H(Y.n,Y.price,0x5b5)<.45)){
      const [b]=can[Math.floor(H(Y.n*1.7,Y.price*.01,0x5b4)*can.length)];Y.leader=b;Y.you=false;Y.going=0;Y.price=Y.next;Y.next=round(Y.price+step(Y.price)*(Y.price<4000?1:2));
      say(b,money(Y.price)+".",1.3);if(b.ped)b.ped._gest=1;Y.wait=1.5+H(Y.n,Y.price,0x5b6)*1.6;if(Y.n%2)Y.call=.8;
    }else{
      Y.going++;Y.wait=2.1;if(Y.going===1)say(M,Y.price?money(Y.price)+" once.":"Anybody? "+money(Y.next)+"?",1.9);else if(Y.going===2)say(M,Y.price?money(Y.price)+" twice.":"Last call.",1.9);else sold(Y);
    }
  }
  F.auctionBid=Y=>{                                                       // your hand goes up
    if(!Y||Y.phase!=="bid"||Y.you||funds()<Y.next)return false;
    Y.leader="you";Y.you=true;Y.price=Y.next;Y.next=round(Y.price+step(Y.price)*(Y.price<4000?1:2));Y.going=0;Y.t=0;Y.wait=2.4;say(Y.crew.man,money(Y.price)+", thank you. Do I hear "+money(Y.next)+"?",2.2);if(C.sfx)C.sfx("click");return true;
  };
  F.auctionEnter=(Y,car)=>{if(!Y||!car||car._hammered)return false;Y.bay={x:car.pos.x,z:car.pos.z,i:90,car,bay:true,hot:!car.owned,yours:!!car.owned,sold:false};say(Y.crew&&Y.crew.man,"One more in the bay. We'll take it next.",2.4);if(C.city&&C.city.note)C.city.note("It goes under the hammer next. The yard keeps a tenth.",4);return true;};
  F.auctionBay=Y=>{const b=at(Y,BAY[0],BAY[1]);let best=null,bd=4;for(const c of C.cityCars||[]){if(!c||!c.pos||c.dead||c.player||c._hammered||!c.group||Y.lots.some(q=>q.car===c))continue;const d=Math.hypot(c.pos.x-b.x,c.pos.z-b.z);if(d<bd){bd=d;best=c;}}return best;};
  let wired=false,acc=0;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    I.registerFixtures({id:"auctionlot",kind:"auctionlot",prio:9,thumb:true,
      list:(ctx,px,pz)=>{const o=[];for(const Y of YARDS){if(Math.hypot(px-Y.x,pz-Y.z)>40)continue;if(Y.phase==="bid"&&Y.cur&&Y.cur.car&&Math.hypot(px-Y.cur.x,pz-Y.cur.z)<9)o.push({Y,bid:true,x:Y.cur.x,y:0,z:Y.cur.z});const c=F.auctionBay(Y);if(c&&!(Y.bay&&Y.bay.car===c&&!Y.bay.passed))o.push({Y,car:c,x:c.pos.x,y:0,z:c.pos.z});}return o.length?o:null;},
      reach:r=>r.bid?8.5:4,dot:()=>-1,name:r=>r.bid?r.Y.cur.car.model.name+(r.Y.price?", "+money(r.Y.price)+(r.Y.you?" (yours)":""):""):r.car.model?r.car.model.name:"Car",
      verbs:[{id:"auction-bid",slot:"e",prio:9,label:r=>"Bid "+money(r.Y.next),canShow:r=>!!r.bid&&!r.Y.you&&funds()>=r.Y.next,onSelect:r=>F.auctionBid(r.Y)},
        {id:"auction-enter",slot:"e",prio:8,label:()=>"Auction car",canShow:r=>!!r.car,onSelect:r=>F.auctionEnter(r.Y,r.car)}]});
  }
  C.onUpdate&&C.onUpdate(41.86,dt=>{
    if(g.mode!=="city"||!(SALE.length||YARDS.length))return;const A=C.city&&C.city.arena,p=C.player&&C.player.pos;if(!A||!p)return;
    for(const Y of YARDS)if(Y.A===A)tick(Y,Math.min(.1,dt));
    if((acc-=dt)>0)return;acc=1;wire();
    for(const q of SALE)if(q.A===A&&q.car&&Math.abs(p.x-q.x)+Math.abs(p.z-q.z)<220)list(q,A);
  });

  // ---- what it is built of
  F.auctionDress=(K,A,town,d)=>{
    const X=d.x,Z=d.z,box=(k,x,y,z,w,h,e,ry,rx,rz)=>K.box(k,X+x,y,Z+z,w,h,e,ry,rx,rz),solid=(a,b,c,e,h)=>K.solid(X+a,X+b,Z+c,Z+e,0,h);
    // the fence: posts, two rails and wire; the gate in the north
    const rail=(x1,z1,x2,z2)=>{const L=Math.hypot(x2-x1,z2-z1),n=Math.round(L/3),ax=x1!==x2;for(let i=0;i<=n;i++)box("timber",x1+(x2-x1)*i/n,.75,z1+(z2-z1)*i/n,.12,1.5,.12);for(const y of [.5,.95,1.38])box(y>1?"plank":"plankB",(x1+x2)/2,y,(z1+z2)/2,ax?L:.05,.15,ax?.05:L);solid(Math.min(x1,x2)-.08,Math.max(x1,x2)+.08,Math.min(z1,z2)-.08,Math.max(z1,z2)+.08,1.45);};
    rail(-W,-DP,-5.5,-DP);rail(5.5,-DP,W,-DP);rail(-W,DP,W,DP);rail(-W,-DP,-W,DP);rail(W,-DP,W,DP);
    for(const s of [-1,1]){box("timber",s*5.5,2.9,-DP,.3,5.8,.3);solid(s*5.5-.16,s*5.5+.16,-DP-.16,-DP+.16,5.8);}box("plankB",0,5.2,-DP,11.6,1.3,.12);box("timber",0,5.92,-DP,11.9,.14,.3);
    // the stand: three steps of plank under a tin roof, along the south fence, close behind the row
    for(let j=0;j<3;j++){box("plank",0,.45+j*.42,10.4+j*1.1,27,.08,.9);box("plankB",0,.24+j*.42,9.98+j*1.1,27,.4,.05);}solid(-13.5,13.5,9.9,13.2,1.2);
    for(let i=0;i<5;i++){const x=-13.4+i*6.7;box("timber",x,2.42,13.6,.18,4.84,.18);box("timber",x,2.27,9.6,.18,4.54,.18);solid(x-.1,x+.1,9.5,9.7,4.4);}box("tin",0,4.7,11.6,28.4,.07,5.4,0,-.075);
    // the hut where you pay, the board with the running order, a table with the coffee
    F.hut(K,{x:X-19.4,z:Z-12,w:6.4,d:3.2,h:2.7,face:"z+",at:1.8,dw:1,dh:2.1,wall:"clD",leaf:"clC",iron:"dark",floor:"plank",windows:[["front",-.8,2.2,1.2,2.2]]});box("roofD",-19.4,2.9,-12,6.9,.14,3.8);box("plank",-20.2,1.12,-10.2,2.4,.07,.5);box("lampOn",-20.2,2.55,-10.34,1.8,.1,.12);
    for(const s of [-1,1])box("timber",-10+s*1.5,1.3,-14,.12,2.6,.12);box("dark",-10,1.8,-14,3.1,1.7,.07);for(let i=0;i<7;i++){box("clA",-10.95,2.42-i*.2,-13.955,.5,.07,.01);box("paper",-9.6,2.42-i*.2,-13.955,1.5-.3*H(i,3,9),.07,.01);}solid(-11.6,-8.4,-14.1,-13.9,2.7);
    box("plank",-17,.78,-7.4,1.8,.06,.7);for(const s of [-1,1])box("timber",-17+s*.8,.39,-7.4,.07,.78,.6);K.cyl("steel",X-17.4,.98,Z-7.4,.14,.14,.36,10);for(let i=0;i<5;i++)K.cyl("clA",X-16.9+i*.13,.85,Z-7.3+(i%2)*.12,.035,.03,.09,6);solid(-17.9,-16.1,-7.8,-7,.8);
    // the bay: painted off, a board on a post
    {const [bx,bz]=BAY;for(const s of [-1,1])box("amberC",bx+s*1.75,.036,bz,.12,.008,6.2);for(const s of [-1,1])box("amberC",bx,.036,bz+s*3.1,3.6,.008,.12);box("timber",bx+3,1.2,bz+2.6,.1,2.4,.1);box("amberC",bx+3,2.1,bz+2.66,1.5,.8,.05);box("dark",bx+3,2.2,bz+2.7,1.1,.12,.01);box("dark",bx+3,1.98,bz+2.7,.8,.1,.01);}
    // lot numbers on stakes, a rope along each row to keep the hands off, flags over the aisle, lamps on tall poles
    for(let i=0;i<N;i++){const S=slot(i),x=S.x+1.86,z=S.nose-S.s*.5;box("timber",x,.5,z,.05,1,.05);box("clA",x,.95,z+S.s*.03,.34,.26,.02);}
    const P=[[-13.4,-5.4],[13.4,-5.4],[-13.4,2.8],[13.4,2.8]];
    for(const [x,z] of [[-W+1,-5],[W-1,-5],...P]){K.cyl("steel",X+x,3.1,Z+z,.08,.1,6.2,8);K.solid(X+x-.12,X+x+.12,Z+z-.12,Z+z+.12,0,6.2);box("lampOn",x,6.1,z,.7,.14,.35);F.lightAt(A,town.x+X+x,6,town.z+Z+z,0);}
    for(const [a,b] of [[0,3],[1,2],[0,1],[2,3]])bunting(K,[X+P[a][0],Z+P[a][1]],[X+P[b][0],Z+P[b][1]],["blue","clA","amberC"]);
  };
  F.auctionSize={w:W,d:DP,n:N,slotX,slot,spot,bay:BAY};
})(window.CBZ);

/* A crate, and what is done with it. (What it is worth: trade.js. Who wants it off you: roadmen.js)

   Bought where it is made, off the pallets by the road. It is a thing from then on: in your arms, in the boot, two high in a
   pickup's bed with a strap over it, three high in a van, on the pavement before a shop. It rides, it is thrown off when the
   car goes over, it burns with it, a round goes into it. Drums of fuel and kegs of powder do what drums and kegs do.
   Whoever takes it has it: a man who robs you puts it on his own truck, and there you can fetch it back.

   ONE SET OF RULES. How a thing is carried, put down, thrown, stowed and lost on the road is city/inventory.js's, the rules
   of the money bags (CBZ.loads); the boxes of the town's van (city/nightgoods.js), what stands in a container at the port
   (port.js) and a parcel somebody hands you across a counter (city/careers.js) are crates of this kind too.

   A crate's own: goods = { id: one of F.GOODS, or w + q: a ware of the shops and how many; name; mine; sold: to whom; t0 }

     L.look(goods)               what one weighs and how big it is in the arms (entities/carry.js)
     L.model(goods)              one of it by itself, for the eyes of the one who carries it
     F.crates                    { near, at, sell(lot), offer(lot), unload(car), fill(i, car), harm(b), stands }          */
(function(C){
  "use strict";
  const F=C&&C.frontier,THREE=window.THREE,L=C&&C.loads;if(!F||!F.trade||!THREE||!L)return;
  const G=F.GOODS,T=F.trade,g=C.game||{},hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,phone=C.deviceClass==="phone"||!!C.isMobileDevice,NEAR=phone?64:120;
  const hour=()=>C.citySunHour?C.citySunHour():C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h>=21||h<6.5;},sky=()=>C.dayTime?C.dayTime():(C.dayCount?C.dayCount():0),note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3);},$=n=>"$"+Math.round(n).toLocaleString("en-US"),sfx=n=>{if(C.sfx)try{C.sfx(n);}catch(e){}};
  const P=()=>C.player,me=()=>C.player&&C.player.pos,say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||3.4));

  /* ---------------------------------------------------------------- WHAT IT LOOKS LIKE. One sort, one draw, however many lie about.
     The foot of it is 0; 56 wide, 40 deep, 37 high.                                                                              */
  const col=new THREE.Color(),W=.56,D=.40,TALL=.37;
  function shape(draw){
    const Q=[],N=[],K=[],put=(g,c)=>{g=g.index?g.toNonIndexed():g;const a=g.attributes.position.array,n=g.attributes.normal.array;col.setHex(c);for(let i=0;i<a.length;i++){Q.push(a[i]);N.push(n[i]);}for(let i=0;i<a.length/3;i++)K.push(col.r,col.g,col.b);g.dispose();};
    const T={box(c,x,y,z,w,h,d,ry,rz,rx){const q=new THREE.BoxGeometry(w,h,d);if(rx)q.rotateX(rx);if(rz)q.rotateZ(rz);if(ry)q.rotateY(ry);q.translate(x,y,z);put(q,c);},
      can(c,x,y,z,r,h,n,r2,lie,hollow){const q=new THREE.CylinderGeometry(r2==null?r:r2,r,h,n||10,1,!!hollow);if(lie)q.rotateZ(Math.PI/2);q.translate(x,y,z);put(q,c);},
      ball(c,x,y,z,r){const q=new THREE.IcosahedronGeometry(r,0);q.translate(x,y,z);put(q,c);},
      // an open crate of slats
      slats(a,b,h){for(const s of [-1,1]){for(let i=0;i<3;i++)T.box(i%2?a:b,0,.06+i*(h-.06)/2.4,s*(D/2-.012),W,.085,.02);for(let i=0;i<3;i++)T.box(i%2?b:a,s*(W/2-.012),.06+i*(h-.06)/2.4,0,.02,.085,D-.04);for(const q of [-1,1])T.box(b,s*(W/2-.03),h/2,q*(D/2-.03),.045,h,.045);}T.box(b,0,.02,0,W-.03,.025,D-.03);}};
    draw(T);const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(Q,3));o.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));o.setAttribute("color",new THREE.Float32BufferAttribute(K,3));o.computeBoundingSphere();return o;
  }
  const PLA=0xb08a58,PLB=0x94714a,LOOKS={
    apples(T){T.slats(PLA,PLB,.29);for(let i=0;i<18;i++){const a=i%6,b=(i/6)|0;T.ball(H(a,b,3)<.24?0x8fa63c:H(a,b,5)<.5?0xb3352a:0x9c2620,-.215+a*.086+(b%2)*.02,.285+H(a,b,7)*.03,-.12+b*.12,.052);}},
    fish(T){T.box(0x8fa9b4,0,.12,0,W,.24,D);T.box(0xe8f0f2,0,.242,0,W-.05,.02,D-.05);for(let i=0;i<7;i++){const x=-.21+i*.07,q=H(i,2,9)*.5-.25;T.box(i%2?0x9aa7ab:0x7e8f96,x,.262,0,.05,.03,.27,q);T.box(0x5d6e76,x+Math.sin(q)*.15,.262,Math.cos(q)*.15,.055,.012,.05,q);}},
    planks(T){for(let y=0;y<5;y++)for(let i=0;i<3;i++)T.box((i+y)%3?0xc7a067:0xb18a52,0,.036+y*.071,-.125+i*.125,W+.02+H(i,y,4)*.02,.064,.118);for(const x of [-.17,.17])T.box(0x2c2e30,x,.182,0,.03,.372,.384);},
    jars(T){T.slats(PLA,PLB,.2);for(let i=0;i<4;i++)for(let j=0;j<3;j++){const x=-.19+i*.127,z=-.115+j*.115;T.can(0xd08a1e,x,.16,z,.047,.2,7,null,0,1);T.can(0xc9c2ae,x,.272,z,.046,.03,7);}},
    rounds(T){T.slats(PLA,PLB,.13);for(let i=0;i<2;i++)for(let j=0;j<3;j++)T.can((i+j)%2?0xe0b04a:0xd59c36,-.135+i*.27,.055+j*.108,0,.128,.1,16);},
    // (white: it takes its colour from what is in it)
    case(T){T.box(0xffffff,0,TALL/2,0,W,TALL,D);for(const y of [.03,TALL-.03])T.box(0xb8b8b8,0,y,0,W+.012,.045,D+.012);for(const s of [-1,1]){T.box(0xb8b8b8,s*(W/2-.02),TALL/2,0,.05,TALL,D+.012);T.box(0x3a3a3a,s*(W/2+.008),TALL*.62,0,.014,.05,.13);}T.box(0xe9e4d4,.08,TALL*.52,D/2+.007,.2,.13,.004);},
    scrap(T){T.box(0x4c5356,0,.12,0,W,.24,D);T.box(0x33383a,0,.232,0,W+.02,.025,D+.02);for(let i=0;i<13;i++){const c=[0xb06a38,0xc67b45,0x8a4f2a,0x5f9078][i%4];T.can(c,(H(i,1,2)-.5)*.42,.26+H(i,3,4)*.05,(H(i,5,6)-.5)*.28,.016,.2+H(i,7,8)*.14,6,null,i%2);T.box(c,(H(i,9,2)-.5)*.4,.25,(H(i,8,6)-.5)*.27,.08,.05,.07,i);}},
    drum(T){T.can(0x2f5a8c,0,TALL/2,0,.195,TALL-.01,16);for(const y of [.02,.13,.24,TALL-.015])T.can(0x244669,0,y,0,.203,.022,16);T.can(0x1b1e22,.09,TALL+.003,.05,.028,.02,8);T.box(0xd8a42c,0,.185,.196,.13,.1,.012);},
    chest(T){T.box(0x4a5236,0,.17,0,W,.34,D);T.box(0x3b422a,0,.345,0,W+.02,.05,D+.02);for(const x of [-.18,.18])T.box(0x2a2d25,x,.18,0,.04,.37,D+.026);for(const s of [-1,1])T.box(0x9a8a62,s*(W/2+.012),.2,0,.02,.04,.15);T.box(0xcfc7a4,0,.2,D/2+.012,.17,.07,.006);},
    bottles(T){T.slats(PLA,PLB,.25);T.box(0xb79a5c,0,.12,0,W-.06,.16,D-.06);for(let i=0;i<5;i++)for(let j=0;j<3;j++){const x=-.2+i*.1,z=-.11+j*.11;T.can(i%2===j%2?0x9b7a22:0x6d5a1c,x,.24,z,.034,.14,6,.026,0,1);T.can(0x7c6a2a,x,.335,z,.018,.07,5,.012);}},
    keg(T){T.can(0x6d4a2c,0,.09,0,.15,.18,14,.185);T.can(0x6d4a2c,0,.275,0,.185,.18,14,.15);for(const [y,r] of [[.03,.158],[.12,.183],[.25,.183],[.34,.158]])T.can(0x26282a,0,y,0,r,.03,14);T.box(0xb3352a,0,.185,.185,.12,.11,.014);T.can(0x3a2a1c,0,.368,0,.13,.01,14);},
    carton(T){T.box(0xa98358,0,.17,0,.5,.34,.36);T.box(0xc9b48a,0,.17,0,.504,.344,.06);T.box(0xe9e4d4,.13,.2,.182,.14,.1,.004);},
    // any of them from twenty-five metres off: a box, in the colour of the most of it
    far(T){T.box(0xffffff,0,.17,0,W-.02,.34,D-.02);},
    // the end of a fuse, burning
    spark(T){for(let i=0;i<7;i++)T.box(i%2?0xffd27a:0xff8a2a,(H(i,1,3)-.5)*.13,TALL+.05+H(i,2,3)*.16,(H(i,3,3)-.5)*.13,.022,.022,.05,H(i,4,3)*6,0,H(i,5,3)*3);T.box(0xfff2c8,0,TALL+.03,0,.03,.06,.03);},
    // the strap over whatever stands in an open bed
    strap(T){for(const x of [-.15,.15]){T.box(0xd8851f,x,TALL+.008,0,.045,.012,D+.03);for(const s of [-1,1])T.box(0xd8851f,x,TALL/2,s*(D/2+.012),.045,TALL+.02,.012);}T.box(0x33363a,.15,TALL*.55,D/2+.024,.06,.09,.02);}
  };
  const IM={},q0=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),v0=new THREE.Vector3(),m0=new THREE.Matrix4(),m1=new THREE.Matrix4(),UP=new THREE.Vector3(0,1,0),thin=new THREE.Vector3(.35,1,1);let MAT=null;
  function im(how){
    let q=IM[how];const A=C.city&&C.city.arena,root=A&&A.root||C.scene;if(!q){MAT=MAT||new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true});q=IM[how]={g:shape(LOOKS[how]||LOOKS.case),m:null,n:0,cap:0};}
    if(!q.m||q.m.parent!==root){if(q.m&&q.m.parent)q.m.parent.remove(q.m);const cap=Math.max(80,q.cap);q.m=new THREE.InstancedMesh(q.g,MAT,cap);q.cap=cap;q.m.name="crates: "+how;q.m.count=0;q.m.visible=false;q.m.frustumCulled=false;q.m.userData.dynamic=true;q.m.userData.transient=true;q.m.castShadow=false;q.m.receiveShadow=!phone;q.m.setColorAt(0,col.setHex(0xffffff));root.add(q.m);}
    return q;
  }
  const put=(how,m,tone)=>{const q=im(how);if(q.n>=q.cap)return;q.m.setMatrixAt(q.n,m);q.m.setColorAt(q.n++,tone);};
  const toneOf=(gd,k)=>{const t=gd.tone||(gd.id&&G[gd.id].tone)||0xffffff,h=.93+.09*H(k,3,0xe1);return col.setHex(t).multiplyScalar(gd.burnt?.25:h);};
  const FAR={apples:0xa66a40,fish:0xa9bcc4,planks:0xb8925b,jars:0xb8843c,rounds:0xc49a50,scrap:0x6f5646,drum:0x2b527d,chest:0x454c32,bottles:0x9d8048,keg:0x5a4030,carton:0xa98358,case:0},FARD=phone?25:45,farTone=(gd,how)=>{const c=gd.id&&G[gd.id].tone||FAR[how]||0xb0a890;return col.setHex(c).multiplyScalar(gd.burnt?.25:1);};
  const KG={apples:12,fish:14,planks:16,jars:12,rounds:12,case:14,scrap:22,drum:24,chest:20,bottles:14,keg:18,carton:9},BOX={drum:[.40,TALL,.40],keg:[.37,TALL,.37],carton:[.50,.34,.36]};
  L.look=gd=>{const k=howOf(gd);return{kg:KG[k]||12,box:BOX[k]||[W,TALL,D],disc:k==="drum"||k==="keg"?1:0};};
  const TINT={};L.model=gd=>{const q=im(howOf(gd)),c=toneOf(gd,0),k=c.getHexString(),m=TINT[k]||(TINT[k]=MAT.clone());m.color.copy(c);return new THREE.Mesh(q.g,m);};
  const howOf=gd=>gd.how||(gd.id&&G[gd.id].how)||"carton",shown=o=>{for(let q=o;q;q=q.parent)if(q.visible===false)return false;return true;};
  // where crate k stands on a stand's two pallets: two by two on each, then the next four
  const pile=(S,k,o)=>{const l=(k/8)|0,i=k%8,x=(i<4?-.7:.7)+((i%2)-.5)*.6,z=(((i%4)/2|0)-.5)*.44,j=(H(k,S.i,0xe2)-.5)*.09,c=Math.cos(S.ry),s=Math.sin(S.ry);o.x=S.x+x*c+z*s;o.z=S.z-x*s+z*c;o.y=S.y+.13+l*L.H;o.rot=S.ry+j;return o;};
  let drew=0;
  function draw(){
    const cam=C.camera&&C.camera.position,p=me();if(!p)return;const cx=cam?cam.x:p.x,cz=cam?cam.z:p.z,e=C.camera&&C.camera.matrixWorld&&C.camera.matrixWorld.elements,lx=e?-e[8]:0,lz=e?-e[10]:0;for(const k in IM)IM[k].n=0;let any=0;const behind=(x,z,d)=>d>6&&(x-cx)*lx+(z-cz)*lz<-2.5;
    for(const b of L.all()){
      const gd=b.goods;if(!gd||!b.mesh||b.dead)continue;if(!b.carried&&Math.abs(b.x-cx)+Math.abs(b.z-cz)>NEAR*1.4&&!b.car)continue;const o=b.mesh;
      if(!o.visible)continue;o.updateWorldMatrix(true,false);v0.setFromMatrixPosition(o.matrixWorld);const dd=hyp(v0.x-cx,v0.z-cz);if(dd>NEAR||behind(v0.x,v0.z,dd))continue;
      if(b.carried&&!shown(o))continue;                  // (through his own eyes: L.model)
      if(dd>FARD&&!(gd.lit>0)){put("far",o.matrixWorld,farTone(gd,howOf(gd)));any++;continue;}
      put(howOf(gd),o.matrixWorld,toneOf(gd,parseInt(b.id.slice(3),10)||0));any++;
      if(gd.lit>0&&(gd.lit*14|0)%2){m1.copy(o.matrixWorld);put("spark",m1,col.setHex(0xffffff).multiplyScalar(1.6));}
      if(b.where==="trunk"&&b.car&&!b.fly&&b.car._bagCargo&&b.car._bagCargo.trunk&&b.car._bagCargo.trunk.kind==="bed")put("strap",/drum|keg/.test(howOf(gd))?m1.copy(o.matrixWorld).scale(thin):o.matrixWorld,col.setHex(0xffffff));
    }
    const q={};for(const i in STANDS){const S=STANDS[i],d=hyp(S.x-cx,S.z-cz);if(d>NEAR||behind(S.x,S.z,d))continue;const n=left(S),gd={id:S.id};for(let k=0;k<n;k++){pile(S,k,q);m0.compose(v0.set(q.x,q.y,q.z),q0.setFromAxisAngle(UP,q.rot),one);if(d>FARD)put("far",m0,farTone(gd,howOf(gd)));else put(howOf(gd),m0,toneOf(gd,k+S.i*31));}any+=n;}
    if(!any&&!drew)return;drew=any;for(const k in IM){const q=IM[k];if(!q.m)continue;q.m.count=q.n;q.m.visible=q.n>0;if(q.n){q.m.instanceMatrix.needsUpdate=true;q.m.instanceColor.needsUpdate=true;}}
  }

  // ---------------------------------------------------------------- where it is made
  const STANDS={},BOARDS={};F.tradeAt=STANDS;
  F.tradeStand=(o,p,s)=>{const i=o.town,id=F.goodOf(i);if(!id)return;const x=o.x0+p.x,z=o.z0+p.z;STANDS[i]={i,id,x,z,y:Math.max(0,F.height(x,z)),ry:o.ry,A:o.A,post:STANDS[i]&&STANDS[i].post||null};
    const g0=G[id];if(F.board&&o.A&&o.A.root)F.board(o.A,(g0.n+"  "+$(g0.cost)).toUpperCase(),1.5,.36,o.x0+s.x-Math.cos(o.ry)*.0,STANDS[i].y+1.78,o.z0+s.z,o.ry,"#d9cfb4","#3a2c1c");};
  F.tradeBoard=(o,p)=>{if(!BOARDS[o.town]||BOARDS[o.town].main!==true)BOARDS[o.town]={i:o.town,x:o.x0+p.x,z:o.z0+p.z,ry:o.ry,A:o.A,main:true};};
  // by night most of it is under lock: three are out
  const left=S=>late()?Math.min(3,T.left(S.i)):T.left(S.i),hand=S=>{const p=S.post&&S.post.ped;return p&&!p.dead&&!p._gone&&!(p.ko>0)?p:null;};
  const long=c=>(c._visualDims||c.dims||c.group&&c.group.userData&&c.group.userData.vehicleDims||{}).length||4.7;let lastCar=null;
  const tail=c=>{const a=c.heading||0,l=long(c);return{x:c.pos.x-Math.sin(a)*l/2,z:c.pos.z-Math.cos(a)*l/2};};
  // whatever stands with its back to this place and has room: the one you came in first
  function carBy(x,z,r,room){
    const last=lastCar;let b=null,bd=1e9;for(const c of C.cityCars||[]){if(!c||c.dead||!c.pos||c.player||!c.group||Math.abs(c.pos.x-x)>r+8||Math.abs(c.pos.z-z)>r+8||Math.abs(c.v||0)>.6)continue;if(!(c.owned||c.stolen||c===last)&&(c.npcDriver&&!c.npcDriver.dead||C.carNpcDriven&&C.carNpcDriven(c)))continue;
      const t=tail(c);let d=hyp(t.x-x,t.z-z);if(d>r)continue;if(room&&!(L.room(c,L.place(c))>0))continue;if(c===last)d-=20;else if(c.owned)d-=10;if(d<bd){bd=d;b=c;}}return b;
  }
  const many=S=>{const c=S.c=carBy(S.x,S.z,8.5,true);return c?Math.min(L.room(c,L.place(c)),left(S),Math.floor((g.cash||0)/G[S.id].cost)):0;};
  const pay=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true);
  const word=c=>{const k=c&&L.place(c)==="trunk"&&C.carTrunk&&C.carTrunk.of?C.carTrunk.of(c):null;return !c?"":k?k.kind==="bed"?"bed":"trunk":"van";};
  F.crateFresh=b=>{const s=b.goods.id&&G[b.goods.id].spoil;return s?Math.max(.25,1-Math.max(0,(sky()-(b.goods.t0||sky()))*24-s*.4)/s):1;};
  // the last of them the man of the stand takes over himself: out of his arms on to the car
  const up=S=>{const l=S.lift;S.lift=null;if(!l||l.b.dead||!l.b.by)return;const p=l.b.by.pos,y=Math.max(0,F.height(p.x,p.z));L.down(l.b,p.x,y+.9,p.z,l.b.rot);if(!L.hand(l.b,l.c,l.w,0))L.down(l.b,p.x+.6,y,p.z,l.b.rot);};
  function buy(S,n,c){
    n=Math.min(n,left(S));const id=S.id,cost=n*G[id].cost,p=me();if(!(n>0)||!p||!pay(cost))return 0;const far=left(S);T.bought(S.i,n);sfx("coin");
    const q={},w=c?L.place(c):null,m=hand(S);let k=0;up(S);for(;k<n;k++){pile(S,far-1-k,q);const b=L.put(q.x,q.y,q.z,{id,mine:true,t0:sky()},{rot:q.rot});if(!b)break;if(!c)L.pickup(b);else if(m&&k===n-1&&L.arms(b,m))S.lift={t:.9+n*.34,c,b,w};else if(!L.hand(b,c,w,.15+k*.34))break;}
    if(m&&c){say(m,n>5?"Back it up a little. That is good.":"Mind your fingers.");}else if(m)say(m,"There you are.");if(c&&w==="trunk"&&L.lidShut(c)&&C.carTrunk&&C.carTrunk.lid)C.carTrunk.lid(c,1);if(c&&F.roadTip)F.roadTip(cost);save();return k;
  }
  // who would give most for it today, and is not at the other end of the country
  F.tradeWhere=(id,from)=>{const a=F.places[from],L0=F.places.map((p,i)=>i!==from&&T.uses(i).includes(id)?{i,h:T.have(i,id),p:T.pay(i,id,0),d:hyp(p[1]-a[1],p[2]-a[2])}:null).filter(Boolean).sort((x,y)=>(y.p-y.d*.012*G[id].worth/40)-(x.p-x.d*.012*G[id].worth/40));return L0[0]||null;};
  const tells=S=>{const w=F.tradeWhere(S.id,S.i);if(!w)return"Everybody has enough of it today.";const n=F.name?F.name(w.i):F.places[w.i][0];return w.h<=0?"They have none in "+n+". "+$(w.p)+" for the first one.":n+" would give "+$(w.p)+" today.";};

  // ---------------------------------------------------------------- to whom it goes
  const nameOf=l=>(l&&l.building&&l.building.name)||"the shop",nice=n=>String(n).toLowerCase().replace(/(^|[\s'&-])([a-z])/g,(m,a,b)=>a+(a==="'"?b:b.toUpperCase()));
  function shopsBy(x,z,r){const o=[];for(const l of F.tradeShops(T.near(x,z))){const d=l.building&&l.building.door;if(d&&hyp(d.x-x,d.z-z)<r&&T.buys(l).length)o.push(l);}return o.sort((a,b)=>hyp(a.building.door.x-x,a.building.door.z-z)-hyp(b.building.door.x-x,b.building.door.z-z));}
  // what stands at this shop's door, or is in your arms before him, and he would have
  const atDoor=l=>{const d=l.building.door,B=T.buys(l),mine=L.carried();return L.all().filter(b=>b.goods&&!b.dead&&b.goods.id&&!b.goods.sold&&!b.car&&!b.air&&!b.by&&(b===mine||!b.carried&&hyp(b.x-d.x,b.z-d.z)<17)&&B.includes(b.goods.id));};
  function offer(l,L0){const B=L0||atDoor(l),i=T.townOf(l),n={};let s=0;for(const b of B){const k=n[b.goods.id]=(n[b.goods.id]||0)+1;s+=T.pay(i,b.goods.id,k-1,late())*F.crateFresh(b)*(b.goods.hurt?.5:1);}return{n:B.length,pay:Math.round(s),B,of:n};}
  function sell(l){
    const o=offer(l),i=T.townOf(l),v=l.building.vendor;if(!o.n)return 0;const lit=v&&!v.dead&&me()&&hyp(v.pos.x-me().x,v.pos.z-me().z)<30;
    for(const b of o.B){if(b===L.carried())L.drop();b.goods.sold=nameOf(l);b.goods.mine=false;b.goods.lot=l;b.goods.ts=0;}const had=T.uses(i).filter(id=>o.of[id]&&T.have(i,id)<=0);for(const id in o.of)T.sold(i,id,o.of[id]);if(F.did&&!o.B.some(b=>b.goods.taken)){for(const id in o.of)for(let k=0;k<o.of[id];k++)F.did(i,id);for(const id of had)F.did(i,"no:"+id);}       /* (what he brought is remembered of him: regard.js) */
    if(C.city&&C.city.addCash)C.city.addCash(o.pay);else g.cash=(g.cash||0)+o.pay;sfx("coin");
    const old=o.B.some(b=>F.crateFresh(b)<.6),line=old?"This has seen better days. "+$(o.pay)+", because I have nothing else.":late()?"At this hour? "+$(o.pay)+". You are an angel.":had.length?"Finally! "+$(o.pay)+". Leave it there, I will bring it in.":o.n>6?$(o.pay)+". That is all I can use for a while.":$(o.pay)+". Leave it there.";
    if(!(lit&&say(v,line,4)))note(late()?"The money was behind the meter. "+$(o.pay)+".":nice(nameOf(l))+": "+$(o.pay)+".",3.4);save();return o.pay;
  }
  // off the car, in stacks on the side the door is
  function unload(c,l){
    const B=L.inCar(c).filter(b=>!b.fly&&(!l||!b.goods.id||T.buys(l).includes(b.goods.id))).sort((a,b)=>b.slot-a.slot),t=tail(c),a=c.heading||0,d=l&&l.building.door,bx=-Math.sin(a),bz=-Math.cos(a);if(!B.length)return 0;
    let sx=Math.cos(a),sz=-Math.sin(a);if(d&&(d.x-t.x)*sx+(d.z-t.z)*sz<0){sx=-sx;sz=-sz;}const n=Math.ceil(B.length/3);
    B.forEach((b,k)=>{const r=(k/3)|0,x=t.x+bx*(.95+((r/3)|0)*.5)+sx*(.35+(r%3)*.66),z=t.z+bz*(.95+((r/3)|0)*.5)+sz*(.35+(r%3)*.66),y=Math.max(0,F.height(x,z))+(k%3)*L.H,w={x:b.x,y:b.y,z:b.z};const rot=a+(H(k,n,0xe3)-.5)*.12;L.down(b,w.x,w.y,w.z,rot);b.arc={x:w.x,y:w.y,z:w.z,tx:x,ty:y,tz:z,t:-k*.24};b.air=false;});
    if(L.lidShut(c)&&C.carTrunk&&C.carTrunk.lid)C.carTrunk.lid(c,1);return B.length;
  }
  function arcs(dt){for(const b of L.all()){const q=b.arc;if(!q)continue;if(b.car||b.carried||b.dead){b.arc=null;continue;}q.t+=dt/.5;const s=Math.max(0,Math.min(1,q.t)),e=s*s*(3-2*s);b.x=q.x+(q.tx-q.x)*e;b.z=q.z+(q.tz-q.z)*e;b.y=q.y+(q.ty-q.y)*e+Math.sin(s*Math.PI)*.35;b.mesh.position.set(b.x,b.y,b.z);b.ay=b.y+.2;if(s>=1){b.arc=null;b.y=q.ty;sfx("thud");}}}

  // ---------------------------------------------------------------- what is written on the notice board: three lines, today's
  let SHEET=null;
  function sheet(p){
    let B=null,bd=46;for(const i in BOARDS){const d=hyp(BOARDS[i].x-p.x,BOARDS[i].z-p.z);if(d<bd){bd=d;B=BOARDS[i];}}if(!B){if(SHEET)SHEET.m.visible=false;return;}
    const W0=T.want(B.i).filter(q=>q.have<=4).slice(0,3),key=B.i+"|"+W0.map(q=>q.id+q.pay).join();if(!SHEET){const c=document.createElement("canvas");c.width=512;c.height=352;const t=new THREE.CanvasTexture(c);if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;SHEET={c,t,key:"",m:new THREE.Mesh(new THREE.PlaneGeometry(1.24,.85),new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.18}))};SHEET.m.name="what is wanted";SHEET.m.userData.dynamic=true;}
    const m=SHEET.m;if(m.parent!==B.A.root)B.A.root.add(m);m.visible=true;m.position.set(B.x,Math.max(0,F.height(B.x,B.z))+1.45,B.z);m.rotation.y=B.ry;if(SHEET.key===key)return;SHEET.key=key;
    const x=SHEET.c.getContext("2d");x.fillStyle="#e6dfc8";x.fillRect(0,0,512,352);x.fillStyle="#8c2f22";x.textAlign="center";x.textBaseline="middle";x.font="800 58px 'Arial Narrow', Arial, sans-serif";x.fillText(W0.length?"WANTED HERE":"NOTHING SHORT",256,46,480);x.fillStyle="#22262a";x.fillRect(28,82,456,4);
    W0.forEach((q,k)=>{x.font="700 60px 'Arial Narrow', Arial, sans-serif";x.textAlign="left";x.fillText(G[q.id].n,30,134+k*82,310);x.textAlign="right";x.fillText($(q.pay),482,134+k*82,150);});SHEET.t.needsUpdate=true;
  }
  const reads=B=>{const W0=T.want(B.i).filter(q=>q.have<=4).slice(0,3);if(!W0.length)return"Nothing wanted here today.";const q=W0[0],n=F.places[G[q.id].from][0];return"They want "+W0.map(q=>G[q.id].n+" ("+$(q.pay)+")").join(", ").replace(/, ([^,]*)$/," and $1")+". "+G[q.id].n.charAt(0).toUpperCase()+G[q.id].n.slice(1)+(/s$/.test(G[q.id].n)?" are":" is")+" made in "+n+".";};

  // Juniper has streets of its own making: its board stands at the first clear corner by the crossing
  function first(){
    /* (on the pavement, both its posts: the first corner it was given had one of them in the gutter. The footway there is two metres between
       the kerb and the houses, so it stands along it in the half metre by the kerb, where the lamps and the bins are, and not at a crossing.
       Four looks, each a little less particular than the one before: a town has a board) */
    const q=F.places[0],A=C.city.arena,W=(C.colliders||[]).filter(c=>Math.abs((c.minX+c.maxX)/2-q[1])<90&&Math.abs((c.minZ+c.maxZ)/2-q[2])<90&&!(c.y0>2)&&!(c.y1<.3)),lots=(A.lots||[]).filter(l=>l&&l.w&&Math.abs(l.cx-q[1])<120&&Math.abs(l.cz-q[2])<120),near=(A.roads||[]).filter(r=>r&&Math.abs(r.x-q[1])<(r.vertical?60:400)&&Math.abs(r.z-q[2])<(r.vertical?400:60));
    const road=(x,z,m)=>near.some(r=>{const w=(r.w||12)/2+m,l=(r.len||0)/2;return r.vertical?Math.abs(x-r.x)<w&&Math.abs(z-r.z)<l:Math.abs(z-r.z)<w&&Math.abs(x-r.x)<l;}),free=(x,z,a,b)=>!lots.some(l=>Math.abs(x-l.cx)<l.w/2+.1&&Math.abs(z-l.cz)<l.d/2+.1)&&!W.some(c=>x>c.minX-a&&x<c.maxX+a&&z>c.minZ-b&&z<c.maxZ+b);
    const N=near.find(r=>r.vertical&&Math.abs(r.x-q[1])<4),edge=Math.max(11,((N&&N.w)||26)/2);
    for(const [k,cz,ax,bz] of [[.12,5,.5,1.5],[.05,3.5,.35,1.2],[0,1.4,.25,1.05],[-9,0,.15,.6]])for(let n=0;n<30;n++)for(const [a,b] of [[1,-1],[1,1],[-1,1],[-1,-1]])for(const o of [edge+.45,edge+.7,edge+1,edge+1.5,edge+2.4]){const u=16+n*1.6,x=q[1]+a*o,z=q[2]+b*u;if(k>-9&&(road(x,z,k)||cz&&(road(x+a*.6,z-cz,0)||road(x+a*.6,z+cz,0)))||!free(x,z,ax,bz))continue;const G0=new THREE.Group(),bx=(c,w,h,d,X,Y,Z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshLambertMaterial({color:c}));m.position.set(X,Y,Z);G0.add(m);};for(const s of [-1,1])bx(0x463a2e,.1,2.1,.1,s*.9,1.05,0);bx(0x564b3c,1.8,1,.05,0,1.45,0);bx(0x463a2e,2.1,.06,.36,0,2.12,.05);
      const ry=a>0?-Math.PI/2:Math.PI/2;G0.name="notice board";G0.position.set(x,Math.max(0,F.height(x,z)),z);G0.rotation.y=ry;A.root.add(G0);BOARDS[0]={i:0,x:x+Math.sin(ry)*.05,z:z+Math.cos(ry)*.05,ry,A,main:true};if(C.colliderAdd)C.colliderAdd({minX:x-.12,maxX:x+.12,minZ:z-.95,maxZ:z+.95,y0:0,y1:2,ref:G0});return;}
    BOARDS[0]=null;delete BOARDS[0];tried=true;
  }
  let tried=false,turned=-1;
  // ---------------------------------------------------------------- the words, on the things
  const label=gd=>gd.name||(gd.id?G[gd.id].one:gd.q>1?gd.q+" x "+gd.w:gd.w||"a crate"),cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  function list(ctx,px,pz){
    const p=me(),o=[];if(!p||P().dead||P().driving)return null;const mine=L.carried();
    if(mine){const s=L.spotNear(px,pz,p.y),l=mine.goods.id?shopsBy(px,pz,17).find(l=>T.buys(l).includes(mine.goods.id)):null;o.push({k:"held",id:"held",b:mine,s:s&&(L.room(s.car,s.where)>0||s.where==="trunk"&&L.lidShut(s.car))?s:null,l,x:px,y:(p.y||0)+1.1,z:pz});return o;}
    for(const i in STANDS){const S=STANDS[i];if(hyp(S.x-px,S.z-pz)<9.5){const m=hand(S),his=!!m&&hyp(m.pos.x-px,m.pos.z-pz)<4.5;                                     // (what he sells is said to him; nobody there: to the crates)
      if(hyp(S.x-px,S.z-pz)<3.4&&!his)o.push({k:"stand",id:"stand"+i,S,x:S.x,y:S.y+.6,z:S.z});if(his)o.push({k:"stand",S,ped:m,x:m.pos.x,y:1.3,z:m.pos.z});
      // (standing at the open back of it, which is where one stands)
      const c=his?null:carBy(px,pz,2.6,true);if(c&&hyp(tail(c).x-S.x,tail(c).z-S.z)<8.5){const t=tail(c);o.push({k:"stand",id:"tail"+i,S,x:t.x,y:(c.pos.y||0)+.9,z:t.z,atCar:c});}}}
    for(const i in BOARDS){const B=BOARDS[i];if(hyp(B.x-px,B.z-pz)<2.8)o.push({k:"board",B,x:B.x,y:1.4,z:B.z});}
    let near=null,nd=2.6;for(const b of L.all()){if(!b.goods||b.car||b.carried||b.air||b.dead||b.arc||Math.abs(b.y-(p.y||0))>2)continue;const d=hyp(b.x-px,b.z-pz)-(b.y-(p.y||0))*.12;if(d<nd){nd=d;near=b;}}      // (the top one of the stack)
    if(near)o.push({k:"crate",b:near,l:near.goods.id&&!near.goods.sold?shopsBy(near.x,near.z,17).find(l=>T.buys(l).includes(near.goods.id)):null,x:near.x,y:near.y+.2,z:near.z});
    let cb=null,cd=3;for(const q of L.all()){const c=q.goods&&!q.fly&&q.car;if(!c||c.player||Math.abs(c.v||0)>1||Math.abs(c.pos.x-px)>9||Math.abs(c.pos.z-pz)>9||Math.abs((c.pos.y||0)-(p.y||0))>2.4)continue;const t=tail(c),d=Math.min(hyp(t.x-px,t.z-pz),hyp(q.x-px,q.z-pz)+.3);if(d<cd-.01||cb&&c===cb.car&&q.slot>cb.slot){cd=Math.min(cd,d);cb=q;}}      // (from its tail: five crates stand at the front of a bed, three metres in, and nobody could say a word to them)
    const b=cb;if(b){const t=tail(b.car),bs=L.inCar(b.car),l=shopsBy(t.x,t.z,24).find(l=>bs.some(q=>q.goods.id&&T.buys(l).includes(q.goods.id)))||null;o.push({k:"car",b,c:b.car,n:bs.length,l,x:t.x,y:(b.car.pos.y||0)+1,z:t.z});}
    return o.length?o:null;
  }
  // whose it is: yours, a shop's that has paid, or somebody else's
  const theft=b=>{const gd=b.goods;if(gd.mine||gd.job)return;const l=gd.lot;if(l&&gd.sold){const i=T.townOf(l);if(gd.id){const q=T.book().have[i];if(q[gd.id]>0){q[gd.id]--;T.changed(i);}}}gd.mine=true;gd.sold=null;gd.lot=null;if(C.cityCrime)C.cityCrime(gd.id&&G[gd.id].worth>100?24:12,{x:b.x,z:b.z,type:"theft"});};
  const full=r=>r.S.many=many(r.S),stood=()=>!late();
  const asked=r=>!!(r.ped&&F.shift&&F.shift.ask&&F.shift.ask.ped===r.ped);                             // (he has made an offer: it stands alone)
  let wired=false;const wire=()=>{if(wired||!C.interactions||!C.interactions.registerFixtures)return;wired=true;F.fixtures(WORDS);};
  const WORDS=({id:"goods",kind:"goods",prio:11,list,reach:r=>r.k==="held"?9:r.ped?4.5:3.4,dot:r=>r.k==="held"?-1:-.35,
    name:r=>r.k==="stand"?cap(G[r.S.id].n)+", "+$(G[r.S.id].cost)+" a crate":r.k==="board"?"Notice board":cap(label(r.b.goods))+(r.k==="car"&&r.n>1?", and "+(r.n-1)+" more":r.b.goods.sold?", sold":""),
    verbs:[
      {id:"goods-fill",slot:"e",prio:14,label:r=>{const n=r.S.many||full(r);return"Load "+n+", "+$(n*G[r.S.id].cost);},canShow:r=>r.k==="stand"&&!asked(r)&&stood()&&full(r)>0,onSelect:r=>{const n=full(r);if(r.S.c)buy(r.S,n,r.S.c);}},
      {id:"goods-one",slot:"q",prio:12,label:r=>"Buy "+$(G[r.S.id].cost),canShow:r=>r.k==="stand"&&!asked(r)&&stood()&&left(r.S)>0&&!r.atCar&&(g.cash||0)>=G[r.S.id].cost,onSelect:r=>{buy(r.S,1,null);}},
      // by night there is nobody to pay, and three of them are still out
      {id:"goods-steal",slot:"q",prio:12,bad:true,label:()=>"Take crate",canShow:r=>r.k==="stand"&&!r.ped&&!r.atCar&&!stood()&&left(r.S)>0,onSelect:r=>{const q=pile(r.S,left(r.S)-1,{}),b=L.put(q.x,q.y,q.z,{id:r.S.id,mine:true,t0:sky()},{rot:q.rot});if(!b)return;T.bought(r.S.i,1);L.pickup(b);if(C.cityCrime)C.cityCrime(18,{x:q.x,z:q.z,type:"theft"});}},
      // what one asks him: who buys it, and whether he has work (shift.js)
      {id:"goods-ask",slot:"r",prio:10,label:()=>"Ask",canShow:r=>r.k==="stand"&&!!r.ped&&!asked(r),next:r=>{const buyers=()=>{say(r.ped,tells(r.S),4.5);};if(!(F.shift&&F.shift.asks&&F.shift.asks())){buyers();return[];}return[{id:"goods-where",label:"Buyers",fn:buyers},{id:"shift-work",label:"Work",fn:()=>F.shift.want(r.S.i,r.ped)}];}},
      {id:"goods-read",slot:"e",prio:9,label:()=>"Read board",canShow:r=>r.k==="board",onSelect:r=>note(reads(r.B),7)},
      {id:"goods-sell",slot:"e",prio:15,label:r=>{const o=offer(r.l);return"Sell "+(o.n>1?o.n+", ":"it, ")+$(o.pay);},canShow:r=>!!r.l&&(r.k==="crate"||r.k==="held")&&offer(r.l).n>0,onSelect:r=>sell(r.l)},
      {id:"goods-up",slot:"q",prio:12,label:()=>"Pick up",canShow:r=>r.k==="crate",onSelect:r=>{theft(r.b);L.pickup(r.b);}},
      {id:"goods-open",slot:"r",prio:11,label:()=>"Open crate",canShow:r=>(r.k==="crate"||r.k==="held")&&!!r.b.goods.w,onSelect:r=>{theft(r.b);open(r.b);}},
      {id:"goods-unload",slot:"e",prio:14,label:()=>"Unload",canShow:r=>r.k==="car"&&!!r.l&&!r.b.goods.lot,onSelect:r=>{for(const b of L.inCar(r.c))theft(b);unload(r.c,r.l);}},
      {id:"goods-out",slot:"q",prio:12,label:()=>"Take crate",canShow:r=>r.k==="car",onSelect:r=>{theft(r.b);L.pickup(r.b);}},
      {id:"goods-all",slot:"r",prio:8,label:()=>"Unload all",canShow:r=>r.k==="car"&&!r.l&&r.n>1,onSelect:r=>{for(const b of L.inCar(r.c))theft(b);unload(r.c,null);}},
      {id:"goods-in",slot:"k",prio:14,label:r=>r.s.where==="trunk"&&L.lidShut(r.s.car)?"Open "+word(r.s.car):r.s.where==="trunk"?"Load "+word(r.s.car):L.place(r.s.car)==="cab"?"Load van":"Load seat",canShow:r=>r.k==="held"&&!!r.s,onSelect:r=>{const s=r.s;if(s.where==="trunk"&&L.lidShut(s.car)){if(C.carTrunk&&C.carTrunk.lid)C.carTrunk.lid(s.car,1);return;}if(L.load(s.car,s.where)===true)sfx("thud");}},
      {id:"goods-down",slot:"e",prio:13,label:()=>"Put down",canShow:r=>r.k==="held",onSelect:()=>L.drop()},
      // powder has a fuse: it is lit where it stands, and then one is somewhere else
      {id:"goods-light",slot:"r",prio:10,bad:true,label:()=>"Light fuse",canShow:r=>r.k==="crate"&&!r.b.goods.lit&&(r.b.goods.id==="powder"||!!r.b.goods.charge),onSelect:r=>{theft(r.b);r.b.goods.lit=r.b.goods.charge?18:10;r.b.goods.tick=0;sfx("switch");note(r.b.goods.charge?"Eighteen seconds.":"Ten seconds.",2.6);}},
      {id:"goods-throw",slot:"i",prio:7,label:()=>"Throw",canShow:r=>r.k==="held"&&!(r.s&&r.l&&offer(r.l).n>0),     /* (at a buyer's door with the car open beside it there are three other things to do with it) */onSelect:()=>L.throw()}]});
  // a box of the shops' wares: into the pockets, one after another
  function open(b){const gd=b.goods;if(!gd.w||!C.cityEcon)return;L.gone(b);C.cityEcon.add(gd.w,gd.q||1);sfx("pickup");note((gd.q>1?gd.q+" x ":"")+gd.w+".",2.6);chips(b,0xa98358,2);if(C.cityHudDirty)C.cityHudDirty();}
  // at his counter too, with one in your arms or a stack before his door
  F.tradeCounter=(lot,add,speak)=>{const i=T.townOf(lot);if(i<0||!T.buys(lot).length)return;const o=offer(lot);if(o.n)add("goods-sell","Sell "+(o.n>1?o.n+", ":"crate, ")+$(o.pay),()=>sell(lot));add("goods-need","Ask needs",vv=>speak(vv,F.tradeSays(lot,late())));};

  // ---------------------------------------------------------------- what can happen to it
  let bits=null;
  function chips(b,c,n){if(!C.cityDebrisAdopt)return;bits=bits||new THREE.BoxGeometry(1,1,1);const A=C.city&&C.city.arena;if(!A)return;for(let k=0;k<n;k++){const m=new THREE.Mesh(bits,new THREE.MeshLambertMaterial({color:c}));m.scale.set(.3+.2*H(k,b.x,1),.07,.03);m.position.set(b.x,b.y+.2,b.z);A.root.add(m);const a=H(k,b.z,2)*6.28;C.cityDebrisAdopt(m,Math.cos(a)*2,1.6+H(k,3,4)*2,Math.sin(a)*2);}}
  /* A blow or a flame: `hard` from a fall (metres a second), 0 from a round, -1 from fire. */
  const BRIT={jars:4.5,bottles:4.5,fish:9,apples:7,rounds:9,case:9,carton:9,chest:12,planks:99,scrap:99,drum:9,keg:10};
  function harm(b,hard,by){
    const gd=b.goods;if(!gd||b.dead)return;const d=gd.id?G[gd.id]:gd.charge?{burn:3}:{},how=howOf(gd),x=b.x,y=b.y,z=b.z,car=b.car;
    if(hard>0&&hard<(BRIT[how]||9))return;
    if(d.burn>=2&&(hard<=0||hard>BRIT[how]*1.25)){const two=d.burn===3;L.gone(b);if(two&&C.cityExplosion)C.cityExplosion(x,z,gd.soft?{y:y+.4,power:.6,radius:4.5,byPlayer:false,cause:"powder"}:gd.charge?{y:y+.4,power:1.9,radius:8,byPlayer:!!by,cause:"powder"}:{y:y+.3,power:.8,radius:5.5,byPlayer:!!by,cause:"powder"});else if(C.blastFire)C.blastFire(x,y,z,9,1.1);if(car&&!car.dead&&C.cityCarIgnite)C.cityCarIgnite(car,!!by);return;}
    if(hard===-1||gd.hurt||hard>0&&/jars|bottles/.test(how)){chips(b,hard===-1?0x1c1a18:0x94714a,3);if(hard===-1&&d.burn&&C.blastFire&&!car)C.blastFire(x,y,z,6,.7);L.gone(b);return;}
    gd.hurt=1;chips(b,0x94714a,1);sfx("thud");
  }
  L.landed=(b,hard)=>harm(b,hard,true);
  function shot(p,by){if(!p)return;for(const b of L.all())if(b.goods&&!b.dead&&Math.abs(b.x-p.x)<.42&&Math.abs(b.z-p.z)<.42&&p.y>b.y-.1&&p.y<b.y+.5){harm(b,0,by);return;}}
  function blast(x,z,o){const R=((o&&o.radius)||6)*((o&&o.power)||1)*.7;for(const b of L.all().slice())if(b.goods&&!b.dead){const d=hyp(b.x-x,b.z-z);if(d<R)SOON.push({b,t:.12+.03*(SOON.length%9),w:d<R*.6?-1:0});}}
  const SOON=[];
  // a fuse burns down: quicker to hear the shorter it is
  function fuses(dt){for(const b of L.all().slice()){const gd=b.goods;if(!gd||!(gd.lit>0)||b.dead)continue;gd.lit-=dt;if((gd.tick-=dt)<=0){gd.tick=Math.max(.16,Math.min(1,gd.lit*.12));sfx("click");}if(gd.lit<=0)harm(b,0,true);}}
  function hook(){const f=C.bulletImpact;if(f&&!f._crates){const w=function(pos){const r=f.apply(this,arguments);try{shot(pos,true);}catch(e){}return r;};Object.assign(w,f);w._crates=true;C.bulletImpact=w;}const e=C.cityExplosion;if(e&&!e._crates){const w=function(x,z,o){const r=e.apply(this,arguments);try{blast(+x,+z,o);}catch(_){}return r;};Object.assign(w,e);w._crates=true;C.cityExplosion=w;}}

  /* ---------------------------------------------------------------- twice a second: what it weighs, what burns, what a shop has
     carried in, and what of it is yours when you come back tomorrow                                                             */
  const LADEN=new Set();let acc=0,saved="",world=null;
  const save=()=>{const d=F.data;if(!d||!d.trade)return;const M=L.all().filter(b=>b.goods&&b.goods.mine&&b.goods.id&&!b.dead).slice(0,40).map(b=>b.goods.id),k=M.join();if(k===saved)return;saved=k;d.trade.mine=M;try{F.save&&F.save();}catch(e){}};
  function second(dt){
    hook();wire();const now=new Map();for(const b of L.all())if(b.goods&&b.car)now.set(b.car,(now.get(b.car)||0)+(b.goods.id?G[b.goods.id].kg:9));
    for(const c of now.keys())LADEN.add(c);for(const c of LADEN){const kg=now.get(c)||0;if(kg!==(c._crateKg||0)){c.loadKg=Math.max(0,(c.loadKg||0)-(c._crateKg||0)+kg);c._crateKg=kg;}if(!kg)LADEN.delete(c);}
    for(const b of L.all().slice()){const gd=b.goods;if(!gd||b.dead)continue;const c=b.car;
      if(c&&(c._onFire||c._exploded||c.dead)){gd.fire=(gd.fire||0)+dt;const f=gd.id&&G[gd.id].burn||0;if(c._exploded||gd.fire>(f===3?2.5:f===2?4:f?6:12)+H(b.slot,1,0xe4)*2)harm(b,-1,c._burnByPlayer);else gd.burnt=gd.fire>3;}
      if(gd.sold){gd.ts=(gd.ts||0)+dt;if(gd.ts>35&&!b.car&&!b.carried&&(!C.leave||!C.leave.unseen||C.leave.unseen({x:b.x,y:b.y,z:b.z})))L.gone(b);}}
    save();const p=me(),d0=T.book().day;if(p&&d0!==turned){if(turned!==-1)T.changed(T.near(p.x,p.z));turned=d0;}if(p){if(!BOARDS[0]&&!tried&&hyp(p.x-F.places[0][1],p.z-F.places[0][2])<170)first();sheet(p);}
  }
  // it stands in the way: of him, who walks round it, and of a car, which does not
  function solid(p){
    const me0=C.player,c=me0.driving&&me0._vehicle,v=c?Math.abs(c.v||0):0;if(c&&v<3)return;const h=c?c.heading||0:0,cs=Math.cos(h),sn=Math.sin(h),l=c?long(c)/2+.25:0;
    for(const b of L.all()){if(!b.goods||b.car||b.carried||b.air||b.arc||b.dead)continue;const dx=b.x-p.x,dz=b.z-p.z;if(dx*dx+dz*dz>(c?16:.36)||Math.abs(b.y-(p.y||0))>1.2)continue;
      if(c){if(Math.abs(dx*cs-dz*sn)<1.2&&Math.abs(dx*sn+dz*cs)<l){L.hurl(b,c);harm(b,v,true);}}
      else{const d=hyp(dx,dz)||.01,k=.56-d;if(k>0){p.x-=dx/d*k;p.z-=dz/d*k;}}}
  }
  // a new day in the same life: what you had stands where you are (a car is not kept with its load)
  function back(){const d=F.data&&F.data.trade,M=d&&d.mine,p=me();if(!M||!M.length||!p)return;const x=p.x+1.6,z=p.z+1.2,y=Math.max(0,F.height(x,z));M.slice(0,40).forEach((id,k)=>{if(G[id])L.put(x+((k/3|0)%4)*.66,y+(k%3)*L.H,z+((k/12)|0)*.5,{id,mine:true,t0:sky()},{});});}
  C.onUpdate(41.86,dt=>{
    const A=C.city&&C.city.arena,p=me();if(g.mode!=="city"||!A||!p||g.state&&g.state!=="playing")return;if(world!==A){world=A;lastCar=null;tried=false;delete BOARDS[0];back();}if(C.player.driving&&C.player._vehicle)lastCar=C.player._vehicle;
    for(let i=SOON.length-1;i>=0;i--)if((SOON[i].t-=dt)<=0){const q=SOON[i];SOON.splice(i,1);harm(q.b,q.w,true);}
    arcs(dt);solid(p);fuses(dt);for(const i in STANDS){const S=STANDS[i],l=S.lift;if(!l)continue;const m=hand(S);if(m&&m.group)m.group.rotation.y=Math.atan2(l.c.pos.x-m.pos.x,l.c.pos.z-m.pos.z);if((l.t-=dt)<=0||!m)up(S);}
    if((acc+=dt)>=.5){const t=acc;acc=0;second(t);}
  });
  if(C.onAlways)C.onAlways(94.7,()=>{if(g.mode==="city"&&C.city&&C.city.arena)draw();});
  F.tradeAnew=()=>{if(F.data)delete F.data.trade;saved="";L.clear();};
  F.crates={near:list,offer,sell,unload,buy,fill:(i,c)=>{const S=STANDS[i];S.c=c;return buy(S,Math.min(L.room(c,L.place(c)),left(S),Math.floor((g.cash||0)/G[S.id].cost)),c);},harm,shot,blast,stands:STANDS,boards:BOARDS,draw,looks:LOOKS,shape,tail,carBy,shopsBy,second,reads,IM};
})(window.CBZ);

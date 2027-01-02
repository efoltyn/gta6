/* FORT ADAR, THE OTHER ARMY.

   Frontier had one army and nobody against it: a disc of level sand behind the crossing called "the other army's base".
   Now Kesh stands there. The base is laid out by the planner Fort Brandt comes from (world/basekit.js), half as rich:
   one shelter, one hangar, a tower, a headquarters, a barracks, sheds, two bunkers of ammunition, a berm of sand all the
   way round and one gate, in the east, where the road from the highway ends (places.js F.routes).

     WHO IS THERE   four posts of soldiers of the battle core (city/army.js): the gate, the headquarters, the motor pool,
                    the flight line. Out on the road they let you be. A voice at the gate tells you to turn round, twice;
                    whoever is inside the berm is shot at, and so is everybody who came for the Republic (city/frontline.js)
     WHAT STANDS    two jets, two armoured carriers, pickups with guns, a drone launcher, a lorry: machines like the ones at
                    Fort Brandt, for whoever gets that far (city/hardware.js knows who pays)
     THE WAR        has a road here: F.front says where on it, frontline.js does the rest. It begins at the crossing and is
                    fought over the miles between Salt Flats and this gate, never at Westhaven

   It is one job of the streamer (core/citystream.js), in steps, there before the haze lets it be seen.
     F.adar          { center, minX, maxX, minZ, maxZ, gate, plan, posts, state() }
     F.fortAdar      true: their base stands, so a war can march (nation.js armyGate)
     F.front         { from, mid }: Salt Flats, the crossing
   LOAD: after world/basekit.js, city/army.js, src/frontier/places.js                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved)return;
  const at=F.reserved.find(q=>q.id==="base-east");if(!at||!C.basePlan)return;
  const HX=240,HZ=250,X=at.x,Z=at.z,SAND=0xb79a6c,WALL=0xc4a67a,T=()=>window.THREE;
  // half of Fort Brandt: what is left out of the plan is not paved over with something else, it is ground
  const KEEP=/^(has0|hangar0|tower|airops|guardhouse|canopy|gatetower|northwest|southwest|southeast|hq|barracks0|mess|mpshed0|igloo0|igloo1|earth0|earth1|earth2|fuel|radar)$/;
  const P=C.basePlan({hx:HX,hz:HZ,northGate:null,fighters:2,hangars:1});P.build=P.build.filter(b=>KEEP.test(b.id));P.poles=(P.poles||[]).filter((q,i)=>i%2===0);P.boxes=[];
  const gate={x:X+HX,z:Z},toW=(x,z)=>({x:X+x,z:Z+z});
  F.fortAdar=true;F.front={from:{x:2400,z:-700},mid:{x:2650,z:-700}};

  // ---- the ground, the houses, the berm ----------------------------------------------------------------------------
  let BASE=null;
  const solid=(x,z,w,d,y0,y1)=>{const c={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,y0:y0||0,y1:y1==null?0:y1,ref:null};C.colliders.push(c);return c;};
  // a berm: nine metres of sand at its foot, two on top, three and a bit high; nobody drives over it
  function berm(G,x0,z0,x1,z1){
    const THREE=T(),L=Math.hypot(x1-x0,z1-z0),h=3.3,a=4.6,b=1.1,s=new THREE.Shape();s.moveTo(-a,0);s.lineTo(-b,h);s.lineTo(b,h);s.lineTo(a,0);
    const g=new THREE.ExtrudeGeometry(s,{depth:L,bevelEnabled:false,steps:Math.max(1,Math.round(L/9))}),p=g.attributes.position;
    // (pushed up by a machine, not cut: its line wanders a little)
    for(let i=0;i<p.count;i++){const k=C.hash01?C.hash01(Math.round(p.getZ(i)/9),Math.round(x0+z0),77):.5;if(p.getY(i)>1){p.setY(i,p.getY(i)-.7*k);p.setX(i,p.getX(i)+(k-.5)*.9);}}
    g.computeVertexNormals();const m=new THREE.Mesh(g,C.cmat?C.cmat(SAND):new THREE.MeshLambertMaterial({color:SAND}));m.position.set(x0,0,z0);m.rotation.y=Math.atan2(x1-x0,z1-z0);m.receiveShadow=m.castShadow=true;m.name="adar-berm";G.add(m);
    const w=Math.abs(x1-x0),d=Math.abs(z1-z0);solid(X+(x0+x1)/2,Z+(z0+z1)/2,w||5.4,d||5.4,0,h-.4);
  }
  function*raise(){
    const A=C.city&&C.city.arena,THREE=T();if(!A||!A.root||!THREE||!C.baseKit||!C.baseKit.raiseSteps)return;
    BASE=new THREE.Group();BASE.name="fort-adar";BASE.position.set(X,0,Z);BASE.userData.landmark=true;A.root.add(BASE);
    const K=yield*C.baseKit.raiseSteps(P,{root:BASE,y:0,worldY:0,axisAligned:true,ladderRoot:A.root,groundName:"fort-adar-surface",dirt:"#b39768",res:C.deviceClass==="phone"?1024:2048,lodLights:"fort-adar",toWorld:toW,
      solid:(x,z,w,d,y0,y1)=>solid(X+x,Z+z,w,d,y0,y1),
      building:(x,z,w,d,storeys,color,door)=>{if(!C.cityMakeBuilding)return null;try{const b=C.cityMakeBuilding(A.root,X+x,Z+z,w,d,storeys,WALL,door,{facade:"office",dress:{style:"brick",walkup:true,noShop:true,color:WALL},stairs:storeys>1,houseNumber:1});if(b&&b.group)b.group.userData.landmark=true;return b;}catch(e){return null;}}});
    if(K&&K.ground)Object.assign(K.ground.userData,{terrain:true,worldSurface:true,surfaceOwner:"military",unifiedSurface:true});
    yield"merge";
    const o=7,N=-HZ-o,S=HZ+o,W=-HX-o,E=HX+o,g=17;berm(BASE,W,N,E,N);berm(BASE,W,S,E,S);yield"berm";berm(BASE,W,N,W,S);berm(BASE,E,N,E,-g);berm(BASE,E,g,E,S);
    if(C.flags&&C.flags.pole){const f=toW(P.anchors.flag.x,P.anchors.flag.z);C.flags.pole(A.root,{x:f.x,y:0,z:f.z,height:12,base:true,finial:"ball",id:"kesh"});}
    if(C.markCollidersDirty)C.markCollidersDirty();
    (C.fortsWhole=C.fortsWhole||{}).adar=BASE;                       // (its form from afar may go: far_bases.js)
  }
  F.fortAdarBuild=function(){
    const rect={minX:X-HX-12,maxX:X+HX+12,minZ:Z-HZ-12,maxZ:Z+HZ+12},whole=()=>{const it=raise();while(!it.next().done);};
    if(C.sliceAt)C.sliceAt(rect,whole,{name:"fort adar",gen:raise,defer:true});else whole();
  };

  // ---- what stands on it ------------------------------------------------------------------------------------------------
  const you=()=>C.player&&C.player.pos&&!C.player.dead?C.player.pos:null,far=p=>Math.hypot(p.x-X,p.z-Z);
  const stand=(k,r,n)=>P.stands.filter(s=>s.kind===k&&(r==null||s.rank===r)&&!s.shelter)[n||0];
  const PARK=[["f35",stand("fighter",null,0)],["harrier",stand("fighter",null,1)],["stryker_apc",stand("apc","B",0)],["stryker_apc",stand("apc","B",1)],["technical",stand("luv","B",0)],["technical",stand("luv","B",1)],["shahed_launcher",stand("ifv","B",0)],["m35_truck",stand("truck","C",0)]].filter(q=>q[1]);
  const M={recs:[],k:0,wait:0,taken:new Set()};
  function park(dt){
    // (left: what of it does not stand there yet; one he looks at goes to the end of the line)
    if((M.wait-=dt)>0||!C.citySpawnMilitaryUnit)return;M.wait=.8;if(!M.k)M.left=PARK.map((q,i)=>i).filter(i=>!M.taken.has(i));if(!M.left.length)return;M.k=1;
    const i=M.left.shift(),[id,s]=PARK[i],w=toW(s.x,s.z);if(C.unseen&&!C.unseen({x:w.x,z:w.z,r:8,h:5})){M.left.push(i);return;}
    const L=C.milModels&&C.milModels.load?C.milModels.load([id]):null,go=()=>{
      let r=null;try{r=C.citySpawnMilitaryUnit(id,w.x,w.z,s.yaw||0,{hot:true,nation:"kesh",name:null,onReady:v=>{if(v&&!M.recs.some(q=>q.r===v))M.recs.push({r:v,i});}});}catch(e){}if(r&&r.pos&&!M.recs.some(q=>q.r===r))M.recs.push({r,i});};
    if(L&&L.then)L.then(go,()=>{});else go();
  }
  // out of sight again: what he took or wrecked stays his, and does not stand there again today
  function clear(){
    for(const {r,i} of M.recs){const gone=r.destroyed||r.taken||r.pos&&Math.hypot(r.pos.x-(X+PARK[i][1].x),r.pos.z-(Z+PARK[i][1].z))>6;if(gone){M.taken.add(i);continue;}
      r.destroyed=true;if(r.collider&&C.colliderRemove)try{C.colliderRemove(r.collider);}catch(e){}if(r.group){r.group.visible=false;if(r.group.parent)r.group.parent.remove(r.group);}const L=C.cityMilitaryVehicles||[],k=L.indexOf(r);if(k>=0)L.splice(k,1);}
    M.recs=[];M.k=0;
  }

  // ---- who stands on it ---------------------------------------------------------------------------------------------------
  // (local: where, looking where, how many, with what)
  // One of the gate soldiers watches the approach from outside the
  // restricted wire. Visitors can speak to him before crossing it.
  const POSTS=[{id:"sentry",x:249,z:7,fx:267,fz:4,units:["men*1"]},{id:"gate",x:214,z:9,fx:260,fz:4,units:["technical*1","men*5"]},{id:"hq",x:-110,z:-74,fx:-60,fz:-30,units:["men*5"]},{id:"pool",x:112,z:-66,fx:200,fz:0,units:["men*5"]},{id:"line",x:-96,z:84,fx:0,fz:140,units:["men*4"]}];
  F.adarPosts=POSTS.filter(q=>q.id==="gate"||q.id==="hq"||q.id==="pool").map(q=>toW(q.x,q.z));
  const G={F:[],say:0,sayT:0,hot:0,in:0,emptyT:0,lost:0,day:-1};
  const today=()=>C.dayCount?C.dayCount()|0:0;
  function post(){
    if(G.F.length||!C.army||!C.army.spawnForce||G.day===today())return;
    G.F=POSTS.map(q=>{const a=toW(q.x,q.z),f=toW(q.fx,q.fz);try{return C.army.spawnForce({id:"adar:"+q.id,side:"kesh",nation:"kesh",name:"Fort Adar",hostile:G.hot>0?"always":"never",units:q.units,training:"pro",gun:"ak47,ak47,ak47,lmg,ak47,ak47",at:a,face:f,order:{type:"hold",at:a,heading:Math.atan2(f.x-a.x,f.z-a.z)}});}catch(e){return null;}}).filter(Boolean);G.n=0;
  }
  function dismiss(){for(const f of G.F)try{C.army.disband(f);}catch(e){}G.F=[];}
  const inside=p=>p.x>X-HX-6&&p.x<X+HX+4&&p.z>Z-HZ-6&&p.z<Z+HZ+6;
  function voice(s){if(C.speech&&C.speech.say)try{C.speech.say({x:gate.x-6,y:7,z:gate.z-10},s,{force:true,secs:Math.max(3,s.length*.07),ear:230,wall:true,headY:0});}catch(e){}}
  function watch(p,dt){
    const d=Math.hypot(p.x-gate.x,p.z-gate.z),V=C.warVolunteer,war=C.polwar&&C.polwar.activeWarFor&&C.polwar.activeWarFor("kesh"),side=C.warroom?.nation?.()||V?.side?.()||C.factions?.militaryCountry?.(),theirs=!!(war&&side&&side!=="kesh"&&war.sides.includes(side));
    if(side==="kesh")G.in=0;else if(inside(p)&&(p.y||0)<40)G.in+=dt;else G.in=Math.max(0,G.in-dt*2);
    G.sayT-=dt;if(side!=="kesh"&&G.sayT<=0&&!G.hot&&d<130&&!inside(p)){if(G.say===0){G.say=1;G.sayT=9;voice("This is the Kingdom of Kesh. Turn around.");}else if(G.say===1&&d<60){G.say=2;G.sayT=9;voice("Turn around now or we'll shoot.");}}
    if(d>400&&!inside(p))G.say=0;
    const was=G.hot;if(G.in>2.5||theirs)G.hot=75;else if(G.hot>0&&far(p)>420)G.hot=Math.max(0,G.hot-dt);
    if((G.hot>0)!==(was>0)||G.hot>0&&!G.told){G.told=G.hot>0;for(const f of G.F)if(C.army.temper)C.army.temper(f,G.hot>0?"always":"never");}
    // all of them down: nobody new before the next day
    if(G.F.length&&(G.lost-=dt)<=0){G.lost=3;let n=0,ready=0;for(const f of G.F){let s=null;try{s=C.army.status(f);}catch(e){}if(f.gone)continue;if(s&&s.ready){ready++;n+=s.alive;}}if(ready===G.F.length){G.n=Math.max(G.n||0,n);if(!n)G.day=today();}}
  }
  let acc=0;
  if(C.onUpdate)C.onUpdate(38.86,dt=>{
    acc+=dt;if(acc<.5)return;const s=acc;acc=0;if(!C.game||C.game.mode!=="city"||!F.on)return;const p=you();if(!p)return;const d=far(p);
    if(!BASE||!BASE.parent){if(G.F.length)dismiss();if(M.recs.length)clear();return;}
    // (its aeroplanes and cars stand there before it comes out of the haze, and until nobody sees them: they came one by one at six hundred metres)
    const R=Math.max(620,Math.min(1500,(C.sight?C.sight().reach:900)+HX));if(d<R)park(s);
    if(d<620){post();watch(p,s);}else if(d>900){if(G.F.length)dismiss();if((M.recs.length||M.k)&&d>R+280&&!M.recs.some(q=>q.r.group&&!C.unseen({x:q.r.pos.x,z:q.r.pos.z,r:8,h:5})))clear();G.hot=G.in=0;G.say=0;}else watch(p,s);
  });
  F.adar={center:{x:X,z:Z},minX:X-HX,maxX:X+HX,minZ:Z-HZ,maxZ:Z+HZ,gate,plan:P,posts:POSTS,state:()=>({stands:!!(BASE&&BASE.parent),posts:G.F.length,hot:G.hot,said:G.say,inside:+G.in.toFixed(1),parked:M.recs.length,taken:M.taken.size}),_tick:watch};
})(window.CBZ);

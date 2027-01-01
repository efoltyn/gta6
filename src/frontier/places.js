(function(C){
  "use strict";
  const F=C.frontier;
  if(!F)return;
  const store="CBZ_FRONTIER_SURVEY_1";
  let data;
  try{data=JSON.parse(localStorage.getItem(store))}catch(_){}
  if(!data || !Array.isArray(data.names)||!Array.isArray(data.deeds))data={names:[],deeds:[]};
  F.data=data;
  F.save=()=>localStorage.setItem(store,JSON.stringify(data));
  const name=i=>data.names[i]||F.places[i][0];
  F.name=name;
  const box=new THREE.BoxGeometry();
  const mats=new Map();
  function block(parent,x,y,z,w,h,d,color){
    if(!mats.has(color))mats.set(color,new THREE.MeshLambertMaterial({color}));
    const m=new THREE.Mesh(box,mats.get(color));m.position.set(x,y,z);m.scale.set(w,h,d);
    parent.add(m);return m;
  }
  // (one side says it: whoever comes from behind it is going the other way, and sees a plain back)
  const PLATES=new Map();
  function plate(w){
    if(!PLATES.has(w)){const g=new THREE.BoxGeometry(w,w*.3125,.12),{uv,normal}=g.attributes;for(let i=0;i<uv.count;i++)if(normal.getZ(i)<.5)uv.setXY(i,.03,.5);PLATES.set(w,g);}
    return PLATES.get(w);
  }
  function sign(A,x,z,yaw,title,sub,w=6,ground=null){
    const group=new THREE.Group();
    // A level board on two separate footings. The drawn ground lies below
    // walking height, and the verge can drop across the width of the sign.
    const feet=[-.37,.37].map((k,n)=>{
      const dx=k*w,X=x+Math.cos(yaw)*dx,Z=z-Math.sin(yaw)*dx,h=ground?ground[n+1]:F.height(X,Z);
      return {dx,h,base:Math.min(h,F.bedY&&h===0?F.bedY(X,Z):h)-.12};
    });
    const y=Math.max(ground?ground[0]:F.height(x,z),feet[0].h,feet[1].h);
    group.position.set(x,y,z);group.rotation.y=yaw;A.root.add(group);
    // Keep the slender supports while the board is still legible.
    for(const {dx,base} of feet)block(group,dx,(3.14+base-y)/2,0,.105,3.14+y-base,.105,0x738386).userData.packAll=true;
    // (painted when it is first seen: every sign of the country was, seventy-six of them, a third of a megabyte each, before the first step)
    const tex=C.lazyCanvasTexture(512,160,ct=>{
      ct.fillStyle="#094a42";ct.fillRect(0,0,512,160);
      ct.strokeStyle="#f8f6db";ct.lineWidth=4;ct.strokeRect(6,6,500,148);
      ct.textAlign="center";ct.fillStyle="#f5ca70";ct.font="bold 27px Arial";ct.fillText(sub(),256,48,466);
      ct.fillStyle="white";ct.font="bold 62px Arial";ct.fillText(title(),256,122,470);
    },{name:"road sign"});tex.colorSpace=THREE.SRGBColorSpace;let said=sub()+"|"+title();
    const board=new THREE.Mesh(plate(w),new THREE.MeshBasicMaterial({map:tex}));
    board.position.y=2.8;group.add(board);
    F.signs.push(()=>{const w=sub()+"|"+title();if(w===said)return;said=w;tex._cbzRelease();tex.needsUpdate=true;});
  }
  F.sign=sign;
  /* WHERE A SIGN STANDS BY A HIGHWAY: one rule for every board of the country, worked out as data before anything is built, so
     that it is the same whatever has been streamed in. F.signSpot(n, t, way, o): a board for who drives along route n (F.way) in
     the direction `way`, wanted t metres along. On his right, clear of the shoulder; where that is not free it slides back along
     the verge, towards him, a few metres at a time, up to o.max; then the same on his left; and where there is no place it is
     left out (null). Free: board and posts, with a margin, off every road, street, lot, yard, airfield and sound wall, on level
     ground, dry, 45 m from the next sign, with nothing of that between it and the lane it is read from. */
  const LATERAL=12.4,STEP=6,APART=45,inside=(q,x,z,m)=>Math.abs(x-q.x)<q.hx+m&&Math.abs(z-q.z)<q.hz+m;
  let GROUNDS=null;
  function grounds(){
    if(GROUNDS)return GROUNDS;
    const box=[],lanes=[],towns=[],put=(x,z,hx,hz)=>box.push({x,z,hx,hz});
    F.places.forEach((_,i)=>{const L=F.hasLayout?.(i)&&F.layoutOf(i);if(!L)return;
      for(const l of L.lots.concat(L.dead||[]))put(l.cx,l.cz,(l.w||12)/2,(l.d||l.w||12)/2);
      for(const l of L.lanes)for(let k=0;k+1<l.pts.length;k++)lanes.push([...l.pts[k],...l.pts[k+1],l.half]);
      towns.push({kind:"rect",name:name(i),...L.rect});});
    for(const m of F.motels||(F.motels=F.motelSites()))put(m.x,m.z,16,16);
    for(const m of F.crewLots||(F.crewLots=F.crewSites()))put(m.x,m.z,13,13);
    for(const p of F.plots)put(p.x,p.z,25,25);for(const [x,z] of F.houseSites)put(x,z,20,20);
    for(const [x,z] of Object.values(F.government)){put(x,z,90,110);put(x,(z-711)/2,14,Math.abs(z+711)/2);}      // (and the avenue up to each: capital.js)
    return GROUNDS={box,lanes,towns};
  }
  F.signSpot=(n,t,way,o)=>{
    const {box,lanes,towns}=grounds(),W=F.way(n),w=o.w||6,lat=LATERAL+w/2,taken=o.taken||[],
      B=box.filter(q=>W.v?Math.abs(q.x-W.c)<q.hx+230&&Math.abs(q.z-t)<q.hz+450:Math.abs(q.z-W.c)<q.hz+230&&Math.abs(q.x-t)<q.hx+450),
      street=(x,z,m)=>lanes.some(([a,b,c,d,half])=>{const e=half+m;if(x<Math.min(a,c)-e||x>Math.max(a,c)+e||z<Math.min(b,d)-e||z>Math.max(b,d)+e)return false;const u=c-a,v=d-b,k=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v||1)));return Math.hypot(x-a-u*k,z-b-v*k)<e;}),
      other=(x,z)=>F.routes.some((_,k)=>{if(k===n)return false;const q=F.way(k),s=q.v?z:x;return Math.max(Math.abs((q.v?x:z)-q.c-q.off(s)),q.lo-s,s-q.hi)<30;});
    for(const side of [1,-1])for(let back=0;back<=(o.max||150);back+=STEP){
      const s=t-way*back,at=(d,l)=>{const p=F.wayPoint(n,s-way*d);return{x:p.x-p.dz*way*side*l,z:p.z+p.dx*way*side*l,dx:p.dx,dz:p.dz};};
      if(s<W.lo+20||s>W.hi-20)break;
      const p=at(0,lat),far=at(70,0);if(p.dx*far.dx+p.dz*far.dz<.97)continue;
      if(taken.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<APART))continue;
      let ok=true;
      for(const e of [-1,-.5,0,.5,1]){
        const q=at(0,lat+e*(w/2+.8));
        if(F.roadGap(q.x,q.z)<11.4||other(q.x,q.z)||street(q.x,q.z,3.4)||B.some(b=>inside(b,q.x,q.z,1.6))||F.reservedAt(q.x,q.z,1.6)||F.coast(q.x,q.z)<9){ok=false;break;}
      }
      if(!ok)continue;
      if([-8,0,8].some(d=>{const a=at(d,11+C.soundWallLat),m=at(d,0);return C.soundWallNear(towns,a.x,a.z,m.x,m.z);}))continue;
      for(let d=10;d<=90&&ok;d+=5){const q=at(d,lat+(6-lat)*d/90);if(B.some(b=>inside(b,q.x,q.z,.8)))ok=false;}
      if(!ok)continue;
      // (the ground last, under the middle and the two feet, and handed on to who builds it: it is the dear question)
      const m=at(0,0),nx=-p.dx*way,nz=-p.dz*way,ground=[0,-.37,.37].map(k=>F.height(p.x+nz*k*w,p.z-nx*k*w)),lo=Math.min(...ground),hi=Math.max(...ground);
      if(hi-lo>1.2||Math.abs((hi+lo)/2-F.height(m.x,m.z))>1.5)continue;
      return{r:n,t:s,way,x:p.x,z:p.z,yaw:Math.atan2(nx,nz),nx,nz,w,ground};
    }
    return null;
  };
  /* EVERY BOARD ON THE HIGHWAYS, in the order they choose their ground: what a turning needs just before it, the ways to
     places, then the towns' limits. Who wants one says so while the scripts load (F.signWants: capital.js, airports.js):
     { up: the route runs north-south, c: its line, t, way, w, max, title(), sub(spot) }. F.roads builds them from this list;
     trees.js keeps the wood out of the sight along the road to each; city/highways.js its speed limits from behind them. */
  F.roadSigns=()=>{
    if(F._signs)return F._signs;
    const out=F._signs=[],add=(n,q)=>{const s=n<0?null:F.signSpot(n,q.t,q.way,{...q,taken:out});if(s)out.push(Object.assign(s,q.i==null?{}:{i:q.i},{title:q.title,sub:()=>q.sub(s)}));},
      on=q=>F.routes.findIndex((_,k)=>{const W=F.way(k);return W.v===q.up&&W.c===q.c&&q.t>W.lo&&q.t<W.hi;}),
      km=(s,to)=>(Math.abs(to-s.t)/1000).toFixed(1)+" KM";
    for(const q of (F.signWants||[]).flatMap(f=>f()).concat([
      {up:true,c:-2400,t:-2300,way:-1,title:()=>"Fort Brandt",sub:()=>"←   MILITARY ROAD"},
      {up:false,c:1900,t:2760,way:1,title:()=>name(5),sub:s=>"EAST    •    "+km(s,F.places[5][1])},
      {up:true,c:0,t:-1040,way:-1,title:()=>name(2),sub:s=>"NORTH   •   "+km(s,F.places[2][2])},
      {up:true,c:0,t:-400,way:1,title:()=>name(4),sub:s=>"SOUTH   •   "+km(s,F.places[4][2])}]))add(on(q),q);
    F.routes.forEach((_,r)=>{
      const W=F.way(r);
      F.places.forEach(([,cx,cz],i)=>{
        if((W.v?cx:cz)!==W.c)return;
        const at=W.v?cz:cx;if(at<W.lo||at>W.hi)return;
        // (the limit is where the town's own ground ends on that side of it, not a distance from its middle: half of them stood in its streets)
        const L=F.hasLayout?.(i)&&F.layoutOf(i).rect,own=L?(W.v?[L.minZ,L.maxZ]:[L.minX,L.maxX]):[at,at],min=i?0:W.v?111:163,edge=[Math.min(own[0],at-min),Math.max(own[1],at+min)];      // (Juniper's blocks reach past its plan)
        for(const k of [-1,1])add(r,{i,t:edge[k<0?0:1]+k*18,way:-k,max:260,title:()=>name(i),sub:()=>i===5?"OUTER ISLES":"TOWN LIMITS"});
      });
    });
    return out;
  };
  F.limitSigns=()=>F._limits||(F._limits=F.roadSigns().filter(s=>s.i!=null));
  F.roads=A=>{
    const rng=C.seedStream("frontier-asphalt");
    for(const [ri,[x,z,u,v]] of F.routes.entries()){
      const axis=x===u;
      const a=axis?z:x,b=axis?v:u,c=axis?x:z;
      let start=Math.min(a,b),end=Math.max(a,b);
      const pos=t=>axis?{x:c,z:t}:{x:t,z:c};
      const W=F.way(ri);let part=0;
      const run=(s,e)=>{
        if(e<=s)return;
        const o={lanesPerDir:2,width:22,laneW:3.6},deck={owner:"frontier",cityRoads:A.roads,through:true,                       /* (the southern one ended, for whoever asks the way, at the edge of the desert: Lantern Key and half of Mesa Verde hung on nothing) */
          ...o,median:false,markings:true,theme:"asphalt",elevated:!axis&&z===1900&&s>2400,guardrail:!axis&&z===1900&&s>2400,rng};
        const B=W.bends.filter(b=>b[0]>=s-1&&b[1]<=e+1);
        if(!B.length){C.buildHighway(A.root,{path:[pos(s),pos(e)],...deck});return;}
        /* one deck from end to end, on the road's own line (world.js F.way). A car keeps to a lane of a straight piece; over a
           curve it is led along the middle of it (city/highwaynet.js highwayBendFor), and the piece a road map, a columns' way
           or a lorry's picture of the far roads sees there is a chain of short chords, each lying on the asphalt */
        const id="frontier-"+ri+"-"+part++,path=[pos(s)],recs=[],curve=(a,b)=>{const L=[],n=2*Math.ceil((b-a)/14);for(let i=0;i<=n;i++){const p=F.wayPoint(ri,a+(b-a)*i/n);L.push({x:p.x,z:p.z});}return L;};
        const add=r=>{Object.assign(r,{district:"highway",w:22,lanesPerDir:2,laneW:3.6,route:id});A.roads.push(r);recs.push(r);return r;};
        const straight=(a,b)=>{const p=F.wayPoint(ri,(a+b)/2);return add({x:p.x,z:p.z,vertical:axis,len:b-a});};
        let at=s,last=B[0][0]-s>20?straight(s,B[0][0]):null;
        B.forEach(([a,b],k)=>{
          const P=curve(a,b),to=k+1<B.length?B[k+1][0]:e,next=to-b>20?straight(b,to):null;path.push(...P);
          for(let i=0;i+1<P.length;i+=4){const p=P[i],q=P[Math.min(P.length-1,i+4)];add({x:(p.x+q.x)/2,z:(p.z+q.z)/2,vertical:axis,len:Math.abs(axis?q.z-p.z:q.x-p.x),ax:p.x,az:p.z,bx:q.x,bz:q.z,noTraffic:true,chord:true});}
          if(last&&next&&C.highwayAddBend)C.highwayAddBend(last,next,P,Math.sqrt(3.2*200));
          last=next;at=b;
        });
        path.push(pos(e));
        const hw=C.buildHighway(A.root,{path,...deck,registerRoads:false,route:id});if(hw)hw.roads=recs;
        if(C.highwayNetAdd)C.highwayNetAdd({id,pts:path,fillet:1,width:22,name:""});
      };
      const cuts=[];
      F.places.forEach(([,cx,cz],i)=>{
        if((axis?cx:cz)!==c)return;
        const at=axis?cz:cx;
        if(at<start||at>end)return;
        const rad=i?54:axis?111:163;
        // (a town that grows off the road does not stop it: the highway runs on past)
        if(!i||!F.hasLayout?.(i))cuts.push([at-rad,at+rad]);
      });
      for(const [l,r] of cuts.sort((p,q)=>p[0]-q[0])){run(start,l);start=r;}
      run(start,end);
    }
    // The island crossing is a road above open water.
    C.registerCityRegion(A,{name:"Lantern Strait Bridge",kind:"rect",road:true,bridge:true,minX:3400,maxX:4690,minZ:1890,maxZ:1910});
    for(const s of F.roadSigns())sign(A,s.x,s.z,s.yaw,s.title,s.sub,s.w,s.ground);
  };
  function register(i){
    const rec=C.polity?.get(F.townId?F.townId(i):"frontier"+i);
    if(rec)rec.name=name(i);
    return rec;
  }
  F.settlements=C.steps(function*(A){                                                  // (a town at a time: config.js)
    for(const [i,[,x,z,recipe]] of F.places.entries()){
      const town={id:i,x,z,seat:register(i),name:name(i)};
      F.towns.push(town);
      if(!i&&!F.hasLayout?.(0))continue;                                                  // (Juniper: its old middle is city/world.js's, its quarters are a plan like the rest)
      const cfg=Object.assign({},C.CITY_TEMPLATES[recipe||"capeharbor"],{arena:A,cx:x,cz:z,name:name(i),id:"frontier"+i,
        district:"frontier"+i,pattern:"grid",plan:"grid",streetStyle:"town",cols:2,rows:2,
        blockW:34,blockD:34,roadW:14,density:i>7?.62:.84,fringe:i<8,integratedSkyline:false,skyline:{townMax:2},
        // somewhere to sell what you lifted, never more than a town away (the
        // draws gave the whole map one pawnbroker outside Juniper)
        wants:[1,4,5,7,8,10,12,15].includes(i)?["pawn"]:null,
        rng:C.seedStream("frontier-town-"+i),gates:[{x:x+55,z,horiz:true,half:10},{x:x-55,z,horiz:true,half:10},
          {x,z:z+55,horiz:false,half:10},{x,z:z-55,horiz:false,half:10}]});
      const n=A.shopLots.length,lay=F.layoutOf?.(i);
      if(lay){
        lay.ground=!!F.townGround;
        if(F.streetPlan){const st=lay.def.surface?lay.def.surface.street:"dirt";for(const l of lay.lanes)F.streetPlan([l],l.main?st:l.surf||st);}F.streetHeads?.(lay);F.laidTown?.(lay);
        if(lay.def.tall)cfg.skyline={townMax:lay.def.tall};if(lay.def.wealth!=null)cfg.wealth=lay.def.wealth;
        Object.assign(cfg,{layout:lay,palette:lay.def.palette,biome:lay.def.biome,plan:"grid",fringe:false,wants:null});
        town.layout=lay;
      }
      yield;
      town.site=C.buildTown(A.root,cfg);
      yield;
      // (its ground is laid when one comes near it, in pieces: the streets of all
      // fifteen were painted before the first step, a second of the start)
      if(lay&&F.townGround)C.sliceAt({...lay.rect},()=>F.townGround(A.root,lay),{name:"town ground "+i,pure:true,defer:true,gen:()=>F.townGroundSteps(A.root,lay)});
      if(lay)F.townExtras?.(A,town,lay);                                       // (dress.js)
      if(!i)continue;                                                                      // (its shops are found with the old ones: trade.js; its ground has a name already)
      town.shops=A.shopLots.slice(n);
      town.region=C.registerCityRegion(A,{name:name(i),biome:cfg.biome,kind:"rect",...(lay?lay.rect:{minX:x-76,maxX:x+76,minZ:z-76,maxZ:z+76})});
      if(lay&&F.walks&&town.region)town.region.walked=true;
      yield;
    }
  });
  /* GROUND KEPT FOR WHAT COMES NEXT (the board's F2 and D1). Nothing grows, is
     built or is laid on it: the groves (life.js), a town's woods (trees.js) and
     the towns' own check all ask F.reservedAt. Whoever builds one of these reads
     its middle and radius here. A plot stays on the list when something stands on
     it: the list keeps the plants away and the ground level.
     The White House (770, -910), the Capitol (-640, -895) and Fort Brandt
     (-3160, -2350) stand already: F.government, city/island_military.js.
       flat: the ground is exactly y = 0 that far from the middle, and climbs into
     the country over 160 m from there (world.js clearance).
       relief: how much it rolls where nobody levels it. */
  F.reserved=[
    {id:"estate-south",kind:"estate",name:"Renner's",x:-2150,z:2420,r:170,relief:0}         /* the cove: estate_south.js levels it itself */,
    {id:"estate-west",kind:"estate",name:"Vane Rock",x:-3704,z:318,r:100,relief:0}                /* a rock in the bay: estate_west.js */,
    {id:"base-east",kind:"base",name:"The other army's base",x:3150,z:-150,r:370,flat:350},      // beyond the Salt Flats crossing (world/basekit.js: 480 x 500 m, level to its corners; its gate east, at 3390, -150)
    {id:"camp-north",kind:"camp",name:"Militant camp, north",x:1500,z:0,r:140,flat:32},
    {id:"camp-south",kind:"camp",name:"Militant camp, south",x:1500,z:2800,r:140,flat:32},
    {id:"camp-east",kind:"camp",name:"Militant camp, east",x:3200,z:2700,r:140,flat:32},
    ...(F.places[16]?[{id:"airport-dawn",kind:"airport",name:"Port Dawn's airfield",x:6060,z:-1318,r:387,hx:380,hz:72,flat:1}]:[]),      // (north of the city, east to west, 760 m: nothing stands there yet)
    {id:"checkpoint-north",kind:"checkpoint",name:"Desert highway checkpoint, north",x:2400,z:-50,r:60,relief:0,on:"road"},
    {id:"checkpoint-south",kind:"checkpoint",name:"Desert highway checkpoint, south",x:2400,z:1250,r:60,relief:0,on:"road"},
  ];
  F.reservedAt=(x,z,pad)=>F.reserved.find(q=>q.hx?Math.abs(x-q.x)<q.hx+(pad||0)&&Math.abs(z-q.z)<q.hz+(pad||0):Math.hypot(x-q.x,z-q.z)<q.r+(pad||0))||null;      // (hx, hz: a plot that is a long one, town_bases.js)
  // the motels (world.js F.motelSites), each a streamed parcel and a shop like
  // any other from the first minute: a till, a clerk, two rooms that are let
  F.lodgings=A=>{
    for(const m of F.motels||(F.motels=F.motelSites())){
      m.lot=C.cityMotelStand?.(A,{name:m.name,x:m.x,z:m.z,nx:m.nx,nz:m.nz,hw:15,hd:15,reach:11.5,
        district:m.town==null?"frontier-road":"frontier"+m.town,town:m.town==null?null:name(m.town)});
      if(m.town!=null)F.towns[m.town].motel=m.lot;
    }
  };
  // the crew houses (world.js F.crewSites): derelict lots like Gang City's, so
  // every system that seats, arms, raids or robs a crew finds one in each town
  F.crewHouses=A=>{
    const walls=[0x8b5a44,0x6f6a62,0x7b6a50,0x5f6b70];
    for(const c of F.crewLots||(F.crewLots=F.crewSites())){
      const w=14,d=13,side=c.nz<0?0:c.nz>0?1:c.nx<0?2:3,dp=c.nz?d:w;
      const door={x:c.x+c.nx*(dp/2-1.6),z:c.z+c.nz*(dp/2-1.6),nx:-c.nx,nz:-c.nz};
      const bd={name:"Gang Hideout",sign:0x555555,w,d,farWall:walls[c.town%4],side,door,      /* (w, d, farWall: its far copy was a grey box of the whole lot) */
        abandoned:true,gang:null,storeys:1,owner:{type:"gang",id:null,name:null,buyable:false},
        stash:{x:c.x-c.nx*3,z:c.z-c.nz*3,looted:false,cash:450,drugs:2,weapon:null,mesh:null}};
      const lot=c.lot={cx:c.x,cz:c.z,w:20,d:20,kind:"abandoned",district:"frontier"+c.town,town:name(c.town),grid:false,building:bd};
      A.lots.push(lot);A.abandonedLots.push(lot);F.towns[c.town].crewLot=lot;F.crewYard?.(A,c,lot);
      const raise=()=>{
        const keys=Object.keys(bd).filter(k=>!bd._own||bd._own.includes(k)),b=C.cityMakeBuilding(A.root,c.x,c.z,w,d,1,walls[c.town%4],side,{facade:"office",stairs:false,keepPlanes:true,dress:{style:"garage",accent:0x3a3d40}});
        if(!b)return;
        if(!bd._own)Object.defineProperty(bd,"_own",{value:keys});
        const keep={};for(const k of bd._own)keep[k]=bd[k];
        Object.assign(bd,b,keep);
        C.fitoutDeclareBuilding?.(b,"hideout",{door:b.localDoor});
        bd.raiseYard?.();
      };
      if(C.sliceAt)C.sliceAt({minX:c.x-18,maxX:c.x+18,minZ:c.z-18,maxZ:c.z+18},raise,{name:"crew house "+c.name,gen:function*(){if(bd.yardSteps)yield* bd.yardSteps();raise();}});else raise();
    }
  };
  // each in the manner of its country: the design (city/facades), what grows in front of it (seats.js F.greenery). On level ground: tools/buried-check.mjs says when one is not
  F.houseSites=[[-850,-667,"Maple Farm",{style:"chalet",design:"farm"},"apple"],[1170,-732,"Meadow House",{style:"manor",walls:"brick"},"box"],[2432,135,"Dry Creek",{style:"hacienda",design:"pueblo"},"agave"],
      [-2368,-1680,"Alder Lodge",{style:"chalet",design:"lodge"},"fir"],[32,-3025,"Winter Cabin",{style:"chalet",design:"chalet"},"fir"],[4100,1000,"Glass Key",{style:"terracevilla",design:"pavilion"},"palm"],[4600,2700,"Heron Point",{style:"plantation",climate:"island",body:0xd9e2dc},"palm"],
      [-4400,1500,"West Sound",{style:"terracevilla",design:"terraces"},"hydrangea"],[5470,-1040,"Dawn Palace",{style:"romanvilla",design:"palladian"},"cypress"],[5500,300,"Sail House",{style:"grandvictorian",design:"shingle"},"hydrangea"],[-4900,500,"Plover Cottage",{style:"grandvictorian",design:"queenanne",body:0xa9b7a4,upCol:0x7d5a50},"hydrangea"]];
  F.estates=C.steps(function*(A){
    for(const [i,[x,z,title,dress,plant]] of F.houseSites.entries()){
      yield;
      const rich=[1,5,7,8].includes(i),w=rich?22:13,d=rich?18:11,st=rich?2:1;
      const side=z===-667?0:z===-732?1:(x>0?2:3);
      const backDoor=rich && C.cityHouse?.backDoor?.(w,d,st,side,x,z,null,{cx:x,cz:z,wealth:1});
      const b=C.cityMakeBuilding(A.root,x,z,w,d,st,rich?0xe9e3d6:0xb57650,side,
        {facade:"office",house:true,stairs:false,backDoor,fh:rich?3.6:3.4,dress});
      const nx=[0,0,1,-1][side],nz=[1,-1,0,0][side];
      const lot={cx:x,cz:z,i:500+i,j:0,w:w+10,d:d+10,wealth:rich?1:.4,building:b,kind:"home",outskirtsId:"frontier-house-"+i};
      b.name=title;b.side=side;b.door={x:x-nx*(w/2-1.6),z:z-nz*(d/2-1.6),nx,nz};
      b.home={id:lot.outskirtsId,name:title,price:rich?85000:6800,tier:rich?5:2,listed:true,owned:false,
        door:b.door,floorY:0,beds:rich?5:2,sqft:Math.round(w*d*st*10.76),blurb:rich?"Private estate":"Country home"};
      A.homeLots.push(lot);A.lots.push(lot);F.homes.push(lot);
      C.cityHouse?.furnish(b,lot);
      const fx=-nx,fz=-nz,hf=(fx?w:d)/2,hs=(fx?d:w)/2,s={x:x+fx*(hf+1),z:z+fz*(hf+1),nx:fx,nz:fz,ry:Math.atan2(fx,fz)},z0=rich?4.4:2.9,back=-hf*2-7;      // (the front wall is one behind it)
      F.greenery?.(A,s,plant,{b0:rich?5.7:2.9,b1:rich?hs-.4:hs+.2,z0,z1:z0+(rich?1.9:1.3),trees:[-1,1].flatMap(e=>(rich?[-18,-8,3]:[-11,1]).map(q=>[e*(hs+4.5),q])).concat([[-hs*.5,back],[hs*.4,back-1]]),
        solid:(a0,a1,c0,c1,y0,y1)=>{const p=[a0,a1].flatMap(a=>[c0,c1].map(q=>[s.x+a*fz+q*fx,s.z-a*fx+q*fz])),X=p.map(v=>v[0]),Z=p.map(v=>v[1]);C.colliders?.push({minX:Math.min(...X),maxX:Math.max(...X),minZ:Math.min(...Z),maxZ:Math.max(...Z),y0,y1});}});
    }
    yield;F.firstStop?.(A,sign);                                                        // (first_hour.js)
    yield;F.capital?.(A);                                                               // (capital.js)
    yield;F.westEstate?.(A);                                                           // (estate_west.js)
    yield;F.southEstate?.(A);yield;F.sitesStand?.(A);                                                          // (estate_south.js)
    if(C.mansions&&C.mansions.frontier)yield* C.mansions.place(A,C.mansions.frontier); // (mansion_designs.js)
  });
  // Sample separate stretches of each habitat so a lucky valley cannot
  // claim the whole population. One shared herd per band, solitary bears.
  F.wildlife=A=>{
    const rng=C.seedStream("frontier-wildlife");
    const between=(lo,hi)=>lo+(hi-lo)*rng();
    function safe(x,z,shore,grade) {
      const edge=F.coast(x,z);
      if(edge<23 || edge>shore || F.clearance(x,z)<18)return false;
      const y=F.height(x,z);
      return Math.abs(F.height(x+6,z)-y)<grade && Math.abs(F.height(x,z+6)-y)<grade;
    }
    const ranges={};
    function bands(id,n,size,left,right,top,bottom,shore=Infinity,grade=2.2,near){
      const centers=ranges[id]=[];
      const width=(right-left)/n;
      for(let i=0;i<n;i++){
        for(let attempt=0;attempt<80;attempt++){
          // Some prey forage a short chase from a predator. Prefer the
          // margins of routes and clearings where travellers can see them.
          const other=near && ranges[near][Math.floor((i+0.5)*ranges[near].length/n)];
          let x=left+(i+rng())*width,z=between(top,bottom);
          if(other && attempt<32){
            const angle=rng()*Math.PI*2, radius=between(40,63);
            x=other.x+Math.cos(angle)*radius;
            z=other.z+Math.sin(angle)*radius;
          }else if(i%2===0 && attempt<24 && F.clearance(x,z)>130)continue;
          if(!safe(x,z,shore,grade))continue;
          const points=[{x,z}];
          for(let j=0;j<32 && points.length<size;j++){
            const p={x:x+between(-13,13),z:z+between(-13,13)};
            if(safe(p.x,p.z,shore,grade) && points.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>4))points.push(p);
          }
          if(points.length<size)continue;
          centers.push(points[0]);
          C.cityWildlifeSpawnHerd(id,points);
          break;
        }
      }
    }
    C.cityWildlifeStock(A,{populate(){
      bands("polar_bear",7,1,-3500,3500,-4320,-3520,275);
      bands("caribou",3,4,-3300,3300,-3770,-3220,Infinity,2.2,"polar_bear");
      bands("gray_wolf",3,3,-3150,1150,-3240,-2120);
      bands("moose",4,2,-3350,1300,-3350,-2080);
      bands("mountain_goat",3,3,-1850,2450,-2700,-2160,Infinity,4,"gray_wolf");
      bands("elk",3,4,-3300,850,-1950,-850);
      bands("black_bear",3,1,-3330,-520,-1520,2050);
      bands("whitetail_deer",3,4,-3310,-300,-450,2680,Infinity,2.2,"black_bear");
      bands("bison",3,6,-920,1820,-380,2620);
      bands("horse",3,6,-1150,1250,-1250,900);       // wild bands: the grass country...
      bands("horse",3,5,1350,3350,-1500,2500);       // ...and the desert's edge
      bands("coyote",4,2,920,3390,-1630,2620);
    }});
  };
  F.landmarks=A=>{
    const kit=C.townKit;
    if(!kit)return;
    for(const t of F.towns){
      const x=t.x,z=t.z,i=t.id,root=A.root;
      if(t.layout)continue;                       // (a drawn town has its own: F.townExtras)
      const north=z<=-2000;
      const fringe={root,x:x-90,z:z+86,nx:0,nz:-1,w:28,d:35,name:t.name};
      if([1,3,9,11,13].includes(i))kit.waterTower(fringe);
      if([2,6,7,12,15].includes(i))kit.church({...fringe,style:north?"chapel":i===7?"mission":"spire"});
      if([8,10,14].includes(i))kit.school(fringe);
      const list=[];
      for(const sign of [-1,1])for(const side of [-1,1]){
        for(let k=0;k<5;k++){
          const dx=(i?66:175)+k%2*3, dz=(i?65:125)+k%2*4,offset=21+k*9;
          list.push({x:x+dx*sign,z:z+side*offset,s:1.35+k*.1});
          list.push({x:x+sign*offset,z:z+side*dz,s:1.55+k*.12});
        }
      }
      const before=root.children.length;
      kit.trees({root,list,conifer:north});
      for(const m of root.children.slice(before))if(m.isInstancedMesh){
        m.frustumCulled=true;
        m.computeBoundingSphere?.();
      }
    }
  };
  F.finish=A=>{
    // Named facilities win the biome lookup inside their own grounds.
    const broad=A.regions.filter(r=>["Frostback Range","Amber Desert","High Meadow"].includes(r.name));
    for(const region of broad){A.regions.splice(A.regions.indexOf(region),1);A.regions.push(region);}
    if(F.level>=3)F.land?.(A);
    if(F.level>=2)F.life?.(A);
  };
})(window.CBZ);

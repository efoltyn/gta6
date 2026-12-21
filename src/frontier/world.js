/* Frontier uses the city runtime's street, door, vehicle and citizen contracts.
   The geography and parcel survey are independent of the Gang City map. */
(function (C) {
  "use strict";
  if (!C || !C.FRONTIER) return;
  const params = new URLSearchParams(location.search);
  const level = /^[0-7]$/.test(params.get("layer")) ? +params.get("layer") : 7;
  const F = C.frontier = { level, costs: [], towns: [], signs: [], plots: [], homes: [] };
  const {abs, max, min, sin, cos, sqrt, floor} = Math;
  const smooth = n => (n = min(1,max(0,n)), n*n*(3-2*n));
  const mix = (a,b,t) => a+(b-a)*t;
  const seed = (x,z) => {let v=Math.imul(x,1376312589)^Math.imul(z,1013904223);v=Math.imul(v^(v>>>16),2246822519);return ((v^(v>>>13))>>>0)/4294967296;};
  function noise(x,z,s) {
    x/=s; z/=s;
    const i=floor(x), j=floor(z), t=smooth(x-i);
    return mix(mix(seed(i,j),seed(i+1,j),t),mix(seed(i,j+1),seed(i+1,j+1),t),smooth(z-j));
  }
  // The fleet is the stock city/traffic.js keeps round the player (its bubble
  // holds 14 on a phone, 22 on a tablet, 36 on a desktop) plus the far towns'.
  // It was 16 on every device for ~40 km of highway: the empty road the owner
  // photographed. A phone's car past 62 m is a record with no body until it
  // nears (vehicles.js), so the extra stock costs a strided AI tick, not memory.
  // The Pilot's flight begins south of Rivergate, nose north up the main road
  // toward Juniper and the Frostback Range (city/origins.js tryAirborne).
  const fleet={phone:28,tablet:40}[C.deviceClass]||60;
  // trafficIsBubble: this count is the stock round the player, so the phone's
  // streamed boot (core/slice.js sliceTrafficCount) keeps all of it.
  Object.assign(C.CITY,{peds:level>=2?42:0,traffic:level>=2?fleet:0,trafficIsBubble:true,playerSpawn:null,airStart:{x:0,z:1200,heading:Math.PI}});
  C.CONFIG.FACADE_KIT_CITY=false;
  F.places=[
    ["Juniper",0,-700,null],["Salt Flats",2400,-700,"foundry"],
    ["Pinecrest",0,-2900,"pinecrest"],["Westhaven",-2400,-700,"harvestmarket"],
    ["Cape Harbor",0,1900,"capeharbor"],["Lantern Key",5000,1900,"neonreef"],
    ["Coldwater",-2400,-2900,"pinecrest"],["Mesa Verde",2400,1900,"harvestmarket"]
  ];
  F.government={capitol:[-640,-895],execmansion:[770,-910]};
  // Keep the eight-town survey reproducible for an apples-to-apples cost test.
  F.expanded=params.get("towns")!=="8";
  if(F.expanded)F.places.push(
    ["Red Bluff",2400,-2900,"pinecrest"],["Iron Pass",1200,-2900,"foundry"],
    ["Marigold",2400,600,"goldspire"],["Copper Bend",1200,1900,"foundry"],
    ["Southport",-2400,1900,"capeharbor"],["Orchard Row",-2400,600,"harvestmarket"],
    ["Rivergate",0,600,"harvestmarket"],["Timberline",-1200,-2900,"pinecrest"]);
  F.islands=[[5000,1900,560,480],[4100,1000,220,170],[4600,2700,220,260],
    [-4400,1500,420,360],[-4900,500,195,185],[6100,-900,510,460],[5500,300,160,240]];
  F.routes=[[-3520,-700,3440,-700],[0,-3820,0,2810],[-2400,-2900,0,-2900],
    [-2400,-2900,-2400,-700],[2400,-700,2400,1900],[0,1900,5000,1900],
    [-2920,-2350,-2400,-2350],[-240,-700,-240,-1025],[-2400,-2900,-2400,-3620]];
  if(F.expanded)F.routes.push([0,-2900,2400,-2900],[2400,-2900,2400,-700],
    [-2400,-700,-2400,1900],[-2400,1900,0,1900],[-2400,600,2400,600]);
  F.plan=function (cx,cz) {
    const uses=[
      ["hideout","carlot","chop","home:flat","hideout","bar"],
      ["home:studio","hardware","pawn","clothing","food","motel"],
      ["guns","bank","cityhall","realtor","jewelry","pharmacy"],
      ["hideout","hospital","barber","electronics","home:loft","hideout"]
    ];
    const xLines=[-156,-104,-52,0,52,104,156], zLines=[-804,-752,-700,-648,-596];
    const widths=a=>a.map(v=>v===0||v===-700?22:12);
    const xWidths=widths(xLines),zWidths=widths(zLines);
    const streets=(lines,ws,names,c)=>lines.map((v,i)=>({at:v-c,w:ws[i],lanes:ws[i]>12?2:1,cls:ws[i]>12?"main":"street",name:names[i]}));
    const xStreets=streets(xLines,xWidths,["Mill","Cedar","Market","Summit Ave","Birch","Ridge","Grove"],cx);
    const zStreets=streets(zLines,zWidths,["Willow","Depot","Main Street","Orchard","Lake"],cz);
    const lots=[], blocks=[];
    for(let i=0;i<6;i++)for(let j=0;j<4;j++){
      const a=xLines[i]+xWidths[i]/2,b=xLines[i+1]-xWidths[i+1]/2;
      const d=zLines[j]+zWidths[j]/2,e=zLines[j+1]-zWidths[j+1]/2;
      const use=uses[j][i], side=j<2?1:0, district=i<2?0:i<4?1:2;
      const l={cx:(a+b)/2,cz:(d+e)/2,w:b-a-5,d:e-d-5,i,j,bi:i,bj:j,district,
        grid:true,building:null,kind:null,fronts:[0,1,2,3],face:{nx:0,nz:side?1:-1,side},
        address:{num:100+i*20+side,street:zStreets[j+side].name},
        plan:{use,storeys:use.startsWith("home:")?2:1,drive:["carlot","motel","chop"].includes(use),safe:true}};
      lots.push(l); blocks.push({bi:i,bj:j,district,minX:a,maxX:b,minZ:d,maxZ:e,lots:[l]});
    }
    return {cx,cz,footway:2.5,xLines,zLines,xWidths,zWidths,xStreets,zStreets,
      xLanes:xStreets.map(s=>s.lanes),zLanes:zStreets.map(s=>s.lanes),NX:6,NZ:4,lots,blocks,ground:[],
      blockAt:(x,z)=>blocks.find(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ),
      districtIndexAt:x=>x < -52?0:x<52?1:2};
  };
  // Use one survey for visible terrain, wheel support and wildlife.
  const step=20, heights=new Map();
  function coast(x,z) {
    let m=min(3720-abs(x),3600-abs(z+500))+155*sin(x/233+z/365)+85*cos(z/120-x/515);
    if(abs(x)>3650)for(const [a,b,w,h] of F.islands){
      const dx=(x-a)/w,dz=(z-b)/h;
      m=max(m,(1-sqrt(dx*dx+dz*dz))*min(w,h)+13*sin(z/45+x/54));
    }
    return m;
  }
  F.coast=coast;
  function clearance(x,z) {
    let dist=Infinity;
    for(const [u,v,a,b] of F.routes)dist=min(dist,max(min(u,a)-x,x-max(u,a),min(v,b)-z,z-max(v,b)));
    for(const [,u,v] of F.places)dist=min(dist,max(abs(x-u),abs(z-v))-180);
    for(const [u,v] of Object.values(F.government))dist=min(dist,max(abs(x-u)-175,abs(z-v)-190));
    for(const p of F.plots)dist=min(dist,max(abs(x-p.x),abs(z-p.z))-40);
    dist=min(dist,max(abs(x+224)-55,abs(z+1046)-44));
    return min(dist,max(abs(x+3160)-260,abs(z+2350)-270));
  }
  F.clearance=clearance;
  function elevation(x,z) {
    const edge=coast(x,z);
    if(edge<0)return max(-14,edge*.22);
    if(abs(x)>3850)return 0;
    const reach=clearance(x,z);
    const k=smooth((reach-35)/160)*smooth(edge/100);
    if(!k)return 0;
    const ridges=C.mtnRidgeMF?C.mtnRidgeMF(x,z,{cell:560,oct:4,warp:175,sharp:1.45,salt:113}):1-abs(2*noise(x,z,460)-1);
    const line=z+2380+310*sin(x/770)+180*cos(x/350);
    const range=smooth(1-abs(line)/1120)*smooth((x+3170)/1200)*smooth((2780-x)/1220);
    const rock=range*(85+422*ridges+136*noise(x,z,240)+62*noise(x,z,80)+39*noise(x,z,40));
    const dune=4+19*Math.pow(.5+.5*cos(x/47+z/95+2*noise(x,z,190)),2)+14*noise(x,z,320);
    const hills=4+30*noise(x,z,480)+5*noise(x,z,110);
    return k*(smooth((reach-25)/430)*rock+mix(hills,dune,smooth((x-1050)/600)));
  }
  // The survey's land cover, ONE function for the ground mesh (below) and the
  // full map (systems/fullmap.js reads A.mapTerrain.colorAt): forest, meadow,
  // gold grass, dunes, alpine snow, rock and beach, by place, height and noise.
  let LAND=null;
  function landTint(col,x,z,y,n){
    const L=LAND||(LAND={snow:new THREE.Color(0xd3e3ee),rock:new THREE.Color(0x555d66),sand:new THREE.Color(0xeeb459),
      gold:new THREE.Color(0xb36e35),pine:new THREE.Color(0x1d5534),grass:new THREE.Color(0x80ac4b)});
    const alpine=smooth((-z-1730+230*n)/590);
    return col.copy(L.pine).lerp(L.grass,smooth(n)).lerp(L.gold,smooth((x-1150+240*n)/460))
      .lerp(L.sand,smooth((x-1650)/380)*n).lerp(L.snow,alpine)
      .lerp(L.rock,smooth((y-80)/180)).lerp(L.snow,smooth((y-260-120*n)/95))
      .lerp(L.sand,1-smooth(coast(x,z)/70));
  }
  // The map's sample, in sRGB 0..1: the same cover, but its mottle is quieter
  // and turned off the axes. Seen from above at map scale the mesh's 185 m
  // value-noise cells read as a chequerboard; the zones are what a map shows.
  let mapCol=null;const mapRGB={r:0,g:0,b:0};
  F.colorAt=function(x,z,y){
    mapCol||=new THREE.Color();
    const n=.5+(noise(x*.8-z*.6,x*.6+z*.8,300)-.5)*.5+(noise(x*.28+z*.96,z*.28-x*.96,130)-.5)*.2;
    landTint(mapCol,x,z,y==null?F.height(x,z):y,n).getRGB(mapRGB,THREE.SRGBColorSpace);
    return mapRGB;
  };
  function vertex(i,j){
    const key=i+1024*j;
    if(!heights.has(key))heights.set(key,elevation(i*step,j*step));
    return heights.get(key);
  }
  F.height=function(x,z){
    if(abs(x)>7000||abs(z)>4800)return 0;
    x/=step;z/=step;
    const i=floor(x),j=floor(z),u=x-i,v=z-j,a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
    return max(0,u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v));
  };
  function ground(A) {
    A.mapTerrain={shoreAt:coast,heightAt:F.height,colorAt:F.colorAt,bounds:{minX:-5500,maxX:6800,minZ:-4400,maxZ:3500}};
    C.registerCityGroundHeight(F.height);
    const surf=document.createElement("canvas");surf.width=surf.height=256;
    const ctx=surf.getContext("2d"),pix=ctx.createImageData(256,256);
    for(let i=0;i<65536;i++){
      const x=i%256,z=i>>8,t=196+43*seed(x,z)+14*noise(x,z,8);
      pix.data.set([t,t,t,255],i*4);
    }
    ctx.putImageData(pix,0,0);
    const tex=new THREE.CanvasTexture(surf);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    const mat=new THREE.MeshLambertMaterial({vertexColors:true,map:tex,flatShading:false});
    // Shade gullies and dune faces at the survey resolution. No grass meshes.
    const slope=(u,v)=>(vertex(u-1,v)-vertex(u+1,v)+vertex(u,v-1)-vertex(u,v+1))/40;
    const col=new THREE.Color(), snow=new THREE.Color(0xd3e3ee), rock=new THREE.Color(0x555d66);
    const ix=[];
    for(let i=0;i<20;i++)for(let j=0;j<20;j++){const a=21*j+i;ix.push(a,a+21,a+1,a+1,a+21,a+22);}
    for(let bx=-280;bx<340;bx+=20)for(let bz=-220;bz<180;bz+=20){
      if(coast(bx*step+200,bz*step+200)<-480)continue;
      const pos=[], colors=[],uv=[];
      for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
        const u=bx+i,v=bz+j,x=u*step,z=v*step,y=vertex(u,v);
        const n=noise(x,z,185)*.62+noise(x,z,54)*.28+seed(u,v)*.1;
        landTint(col,x,z,y,n).multiplyScalar(.45+.28*n);
        const light=.5+.5*Math.tanh(slope(u,v));
        if(y>85 && C.mtnSnowCover){
          const grade=Math.min(1,Math.hypot(vertex(u-1,v)-vertex(u+1,v),vertex(u,v-1)-vertex(u,v+1))/64);
          C.mtnStrataTint?.(col,x,z,y,grade,light,{rock,salt:113,vegHold:smooth((210-y)/80)});
          col.lerp(snow,C.mtnSnowCover(x,z,y,grade,light,{line:225,band:105,salt:113}));
        }
        col.multiplyScalar(.55+.64*light);
        pos.push(x,y-.045,z);colors.push(col.r,col.g,col.b);uv.push(x/12,z/12);
      }
      const g=new THREE.BufferGeometry();
      for(const [k,p,n] of [["position",pos,3],["color",colors,3],["uv",uv,2]])g.setAttribute(k,new THREE.Float32BufferAttribute(p,n));
      g.setIndex(ix);g.computeVertexNormals();
      const mesh=new THREE.Mesh(g,mat);mesh.receiveShadow=true;mesh.userData.terrain=true;mesh.name="Frontier land";A.root.add(mesh);
    }
    for(const [name,biome,minX,maxX,minZ,maxZ] of [
      ["Frostback Range","snow",-3690,3690,-4050,-2010],["Amber Desert","desert",1400,3690,-2010,3060],
      ["High Meadow","forest",-3690,1400,-2010,3060]])
      C.registerCityRegion(A,{name,biome,minX,maxX,minZ,maxZ});
    for(const [x,z,w,h] of F.islands)C.registerCityRegion(A,{name:"Outer Isles",biome:"beach",kind:"circle",cx:x,cz:z,r:min(w,h)});
  }
  F.prepare=function(A){
    F.arena=A;
    for(const k of ["shopLots","homeLots","abandonedLots","elevatorLots","fireEscapeLots"])A[k] ||= [];
    C._cityGroundHeightProviders.length=0;
    const legacy=C._landmassBuilders.slice();
    C._landmassBuilders.length=0;
    // wraps: the builder this record runs, so a far plan follows a reused builder (city/metro.js builtPlans)
    function add(name,fn){
      C._landmassBuilders.push({order:C._landmassBuilders.length,bootKey:"lm:frontier-"+name+".js",wraps:fn,fn(city){
        const start=performance.now(),cols=C.colliders.length,n=city.root.children.length;
        fn(city);
        F.costs.push({name,ms:Math.round(performance.now()-start),colliders:C.colliders.length-cols,roots:city.root.children.length-n});
      }});
    }
    // Only reuse builders with an explicit role in the new survey.
    function reuse(names){
      for(const b of legacy.filter(b=>b.bootKey && names.includes(b.bootKey.slice(3))).sort((a,b)=>a.order-b.order))
        add(b.bootKey.slice(3),b.fn);
    }
    reuse(["roadrules.js","waterfield.js","highways.js"]);
    add("ground",ground);
    if(level>=1)add("roads",F.roads);
    if(level>=2){
      add("towns",F.settlements);
      for(const b of legacy)if(b.bootKey==="lm:precinct_site.js")add("precinct",b.fn);
    }
    if(level>=3)add("estates",F.estates);
    if(level>=4){
      add("wildlife",F.wildlife);
      for(const b of legacy)if(b.bootKey==="lm:dogs.js")add("dogs",b.fn);
    }
    if(level>=5)for(const b of legacy)if(/^lm:island_military\.js/.test(b.bootKey))add("fort",b.fn);
    if(level>=5)reuse(["strategic.js"]);
    if(level>=6)for(const b of legacy)if(/^lm:govcomplex\.js/.test(b.bootKey))add("government",b.fn);
    if(level>=1) for(const b of legacy)if(b.bootKey==="lm:highways.js#2")add("highway decks",b.fn);
    if(level>=2)add("venues",a=>C.games?._claimAndMount(a));
    if(level>=2)reuse(["approach.js","bank.js","fitout.js","fitout_gang.js","giglife.js","storegoods.js","cityground.js"]);
    if(level>=4)reuse(["wildlife_tame.js"]);
    reuse(["roadrules.js#2","waterfield.js#2"]);
    if(level>=7)add("town landmarks",F.landmarks);
    add("finish",F.finish);
  };
})(window.CBZ);

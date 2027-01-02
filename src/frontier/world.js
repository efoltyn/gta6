/* Frontier uses the city runtime's street, door, vehicle and citizen contracts.
   The geography and parcel survey are independent of the Gang City map. */
(function (C) {
  "use strict";
  if (!C || !C.FRONTIER) return;
  const params = new URLSearchParams(location.search);
  const level = /^[0-7]$/.test(params.get("layer")) ? +params.get("layer") : 7;
  // (on: city/frontline.js, armyhunt.js and basestores.js ask for it, and nobody had ever said it: a war here had Gang City's gates)
  const F = C.frontier = { on: true, level, costs: [], towns: [], signs: [], plots: [], homes: [] };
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
  Object.assign(C.CITY,{peds:level>=2?42:0,traffic:level>=2?fleet:0,trafficIsBubble:true,crewBenchM:260,playerSpawn:null,airStart:{x:0,z:1200,heading:Math.PI}});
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
  // PORT DAWN, a city on an island of its own: no road goes there (towns.js 16; boats and aeroplanes do)
  if(F.expanded)F.places.push(["Port Dawn",6060,-900,"harvestmarket"]);
  F.islands=[[5000,1900,560,480],[4100,1000,220,170],[4600,2700,220,260],
    [-4400,1500,420,360],[-4900,500,195,185],[6060,-900,690,640],[5500,300,160,240]];
  F.routes=[[-3520,-700,3440,-700],[0,-3820,0,2810],[-2400,-2900,0,-2900],
    [-2400,-2900,-2400,-700],[2400,-700,2400,1900],[0,1900,5000,1900],
    [-2920,-2350,-2400,-2350],[-240,-700,-240,-1025],[-2400,-2900,-2400,-3620]];
  if(F.expanded)F.routes.push([0,-2900,2400,-2900],[2400,-2900,2400,-700],
    [-2400,-700,-2400,1900],[-2400,1900,0,1900],[-2400,600,2400,600],
    [3440,-700,3440,-150],[3440,-150,3390,-150]);                                     // (the other army's road: from the end of the highway down to its gate)
  /* A ROAD IS NOT A RULER. F.routes says what joins what, in straight lines, and stays that. Where the road LIES is this: so
     many metres to the side of its line, at every metre along it. Through a town, over a crossing, past a base, a motel or a
     border post it keeps to the line; in the open country between them it swings out in long curves (none tighter than some
     two hundred metres: fifty-five miles an hour), holds for a while, and comes back.
       F.way(n)        a route: v (north to south), c, lo, hi, off(t), bends [[from, to], ...] where it is not straight
       F.wayPoint(n,t) where it is, t metres along
       F.onWay(x,z)    a point of the straight line -> the same one on the road
       F.roadGap(x,z)  how far off the nearest road is
       F.roadLegs()    the roads as short straight pieces [x,z,u,v], wherever F.routes used to be asked where the asphalt is */
  let WAYS=null,wayRoutes=-1,waySites=-1,wayPlots=-1,waysBusy=false;
  const ease=u=>u*u*u*(u*(u*6-15)+10),TIGHT=1150,GRID=4;
  function ways(){
    const sites=F.reserved?.length||0;
    if(WAYS&&wayRoutes===F.routes.length&&waySites===sites&&wayPlots===F.plots.length||waysBusy)return WAYS||(WAYS=F.routes.map(line));
    waysBusy=true;wayRoutes=F.routes.length;waySites=sites;wayPlots=F.plots.length;
    const L=F.routes.map(line),M=F.motels||F.motelSites(),K=[],box=(x,z,hx,hz)=>K.push([x,z,hx,hz==null?hx:hz]);
    F.places.forEach(([,x,z],i)=>{const lay=F.hasLayout?.(i)&&F.layoutOf(i),r=lay&&lay.rect;if(r)box((r.minX+r.maxX)/2,(r.minZ+r.maxZ)/2,(r.maxX-r.minX)/2+20,(r.maxZ-r.minZ)/2+20);if(!i||!r)box(x,z,i?120:185,i?120:135);else box(x,z,135);});
    for(const m of M)box(m.x,m.z,36);{const was=F.motels;F.motels=M;for(const c of F.crewLots||F.crewSites())box(c.x,c.z,30);F.motels=was;}
    for(const p of F.plots)box(p.x,p.z,30);for(const [x,z] of Object.values(F.government))box(x,z,175,190);
    for(const q of F.reserved||[])box(q.x,q.z,q.hx||q.r,q.hz||q.r);for(const m of F.mesaPlan||[])box(m.x,m.z,max(m.a,m.b)+25);
    L.forEach((w,n)=>{
      const at=t=>w.v?[w.c,t]:[t,w.c],S=[[w.lo-1,w.lo+70],[w.hi-70,w.hi+1]];
      for(const [x,z,hx,hz] of K){const o=w.v?abs(x-w.c)-hx:abs(z-w.c)-hz,t=w.v?z:x,h=w.v?hz:hx;if(o<45)S.push([t-h-45,t+h+45]);}
      L.forEach((q,m)=>{if(m!==n&&q.v!==w.v&&q.c>w.lo-60&&q.c<w.hi+60&&w.c>q.lo-60&&w.c<q.hi+60)S.push([q.c-100,q.c+100]);});
      for(let t=w.lo;t<=w.hi;t+=40){const [x,z]=at(t);if(coast(x,z)<75)S.push([t-60,t+60]);}
      S.sort((a,b)=>a[0]-b[0]);let end=w.lo+70;const gaps=[];for(const s of S){s[0]=min(s[0],w.hi-70);if(s[0]-end>=280)gaps.push([end,s[0]]);end=max(end,s[1]);}
      for(const [a,b] of gaps){
        const G=b-a,h=seed(n*31+7,Math.round(a)),side=h<.5?-1:1,j=.42+.16*seed(n+90,Math.round(b)),P=[];               // [from, to, offset it ends at]
        const amp=r=>min(190,r*r/TIGHT);
        if(G<620){const r=G*j;P.push([0,r,1],[r,G,0]);P.A=min(amp(r),amp(G-r));}
        else if(G<1150){const r=G*.38,q=G*(.42+.1*j);P.push([0,r,1],[G-r,G,0]);P.A=amp(r)*(.8+.2*q/G);}
        else{const H=min(260,G*.13),r=(G-2*H)/3.3;P.push([0,r,1],[r+H,r*2.3+H,-.7],[r*2.3+2*H,G,0]);P.A=min(amp(r),amp(r*1.3)/1.7);}
        let ok=null;
        for(const k of [1,.75,.5,.32]){for(const s of [side,-side]){
          const f=t=>{let o=0;for(const [p,q,e] of P){if(t<=p)break;o=t>=q?e:o+(e-o)*ease((t-p)/(q-p));}return o*P.A*k*s;};let good=P.A*k>=9;
          for(let t=30;t<G-20&&good;t+=30){const o=f(t),x=w.v?w.c+o:a+t,z=w.v?a+t:w.c+o;
            good=coast(x,z)>70&&K.every(([X,Z,hx,hz])=>max(abs(X-x)-hx,abs(Z-z)-hz)>42)&&L.every((q,m)=>m===n||max(q.v?abs(q.c-x):max(q.lo-x,x-q.hi),q.v?max(q.lo-z,z-q.hi):abs(q.c-z))>75);}
          if(good){ok=f;break;}}if(ok)break;}
        if(!ok)continue;
        w.d||(w.d=new Float32Array(Math.ceil((w.hi-w.lo)/GRID)+2));
        for(let i=0;i<w.d.length;i++){const t=w.lo+i*GRID-a;if(t>0&&t<G)w.d[i]=ok(t);}
        // (what is not straight: two curves with nothing between them are one)
        for(const [p,q] of P){const z=w.bends[w.bends.length-1];if(z&&a+p-z[1]<70)z[1]=a+q;else w.bends.push([a+p,a+q]);}
      }
    });
    waysBusy=false;legs=null;return WAYS=L;
  }
  function line([x,z,u,v]){
    const up=x===u,w={v:up,c:up?x:z,lo:up?min(z,v):min(x,u),hi:up?max(z,v):max(x,u),d:null,bends:[]};
    w.off=t=>{if(!w.d)return 0;const k=(t-w.lo)/GRID,i=floor(k);return i<0||i>=w.d.length-1?0:w.d[i]+(w.d[i+1]-w.d[i])*(k-i);};
    return w;
  }
  F.way=n=>ways()[n];
  F.wayPoint=(n,t)=>{const w=ways()[n],o=w.off(t),e=w.off(t+2)-w.off(t-2),l=Math.hypot(e,4);return w.v?{x:w.c+o,z:t,dx:e/l,dz:4/l}:{x:t,z:w.c+o,dx:4/l,dz:e/l};};
  F.onWay=(x,z)=>{const L=ways();let b=-1,bd=30;L.forEach((w,n)=>{const d=max(abs((w.v?x:z)-w.c),w.lo-(w.v?z:x),(w.v?z:x)-w.hi);if(d<bd){bd=d;b=n;}});if(b<0)return{x,z,dx:0,dz:0};const w=L[b],t=w.v?z:x,p=F.wayPoint(b,t),o=(w.v?x:z)-w.c;p.x+=(w.v?p.dz:-p.dz)*o;p.z+=(w.v?-p.dx:p.dx)*o;p.n=b;return p;};
  F.roadGap=(x,z)=>{
    let d=Infinity;const L=ways();
    for(let n=0;n<L.length;n++){const w=L[n],t=w.v?z:x,a=(w.v?x:z)-w.c,e=max(w.lo-t,t-w.hi);let o=abs(a);
      if(w.d&&e<0&&o-160<d){const q=w.off(t),s=(w.off(t+4)-w.off(t-4))/8;o=abs(a-q)/sqrt(1+s*s);}
      d=min(d,max(o,e>0?e:-1e9));}
    return d;
  };
  // a route as the points of a line, no further apart than `step` where it bends
  F.wayLine=(n,step)=>{const w=ways()[n],T=[w.lo];for(const [a,b] of w.bends){const m=Math.ceil((b-a)/(step||24));for(let i=0;i<=m;i++)T.push(a+(b-a)*i/m);}T.push(w.hi);return T.map(t=>F.wayPoint(n,t));};
  let legs=null;
  F.roadLegs=()=>{
    const L=ways();if(legs)return legs;legs=[];
    L.forEach((w,n)=>{let t=w.lo;const put=(a,b)=>{if(b-a<.5)return;const p=F.wayPoint(n,a),q=F.wayPoint(n,b);legs.push([p.x,p.z,q.x,q.z]);};
      for(const [a,b] of w.bends){put(t,a);const m=Math.ceil((b-a)/24);for(let i=0;i<m;i++)put(a+(b-a)*i/m,a+(b-a)*(i+1)/m);t=b;}put(t,w.hi);});
    return legs;
  };
  /* The same roads as the records city/highways.js keeps of its own, for whoever puts things beside a highway and asks no
     more of it than this (city/highwayboards.js): points along it, where it is and which way it looks at every metre. */
  F.highways=city=>ways().map((w,n)=>{
    const S=[],at=s=>{const p=F.wayPoint(n,max(w.lo,min(w.hi,w.lo+s)));return{x:p.x,z:p.z,tx:p.dx,tz:p.dz,nx:p.dz,nz:-p.dx};};
    for(let t=w.lo;t<w.hi;t+=24){const p=F.wayPoint(n,t);S.push({x:p.x,z:p.z,s:t-w.lo});}const e=F.wayPoint(n,w.hi);S.push({x:e.x,z:e.z,s:w.hi-w.lo});
    const own=(city&&city.roads||[]).filter(r=>{const t=w.v?r.z:r.x;if(!!r.vertical!==w.v||t<w.lo||t>w.hi||(r.w||0)<18)return false;const p=F.wayPoint(n,t);return Math.hypot(p.x-r.x,p.z-r.z)<4;});
    return{id:"route"+n,stations:S,at,length:w.hi-w.lo,half:11,roads:own,spec:{},bridges:[],yAt:s=>{const p=at(s);return F.height?max(0,F.height(p.x,p.z)):0;}};
  });
  /* A MOTEL IN EVERY TOWN, AND MORE ON THE ROAD (city/motel.js cityMotelStand).
     Owner, 2026-12-21: "I want you to add in the motels from Gang City". There
     was exactly one, on Juniper's grid: the other towns come off recipes that
     have no motel in them. Each stands by the road into its town, just past the
     last street, its court open to the highway: 30 m square, 22 m off the
     centreline to its front. Juniper keeps the one on its own plan. */
  const MOTEL_NAMES=["","Salt Pan Motel","Snowline Motel","Orchard Motor Court","Cape Motel","Reef Motel","Cold Creek Motel","Mesa Motor Lodge",
    "Red Bluff Motel","Pass Motel","Marigold Motor Court","Copper Motel","Southport Motel","Orchard Row Motel","Riverbend Motel","Timberline Motor Lodge"];
  F.motelSites=()=>{
    const out=[], on=(x,z)=>F.routes.find(([a,b,u,v])=>max(min(a,u)-x,x-max(a,u),min(b,v)-z,z-max(b,v))<=0);
    // clear of the survey lots (48 m), the landmarks by the town's corner and the open sea
    const free=(x,z)=>F.plots.every(p=>abs(p.x-x)>41||abs(p.z-z)>41)&&coast(x,z)>45&&out.every(m=>abs(m.x-x)>60||abs(m.z-z)>60);
    F.places.forEach(([name,x,z],i)=>{
      if(!i)return;
      // No highway reaches Port Dawn. Face the north kerb of Market Street,
      // between Dawn Avenue and Pilot Street. towns.js reserves this court
      // before laying out either row of buildings.
      if(i===16){
        if(free(x+90,z-32))out.push({town:i,name:"Market Street Motor Court",x:x+90,z:z-32,nx:0,nz:1,street:"Market Street"});
        return;
      }
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])for(const s of [-1,1]){
        if(out.some(m=>m.town===i)||!on(x+dx*120,z+dz*120)||!on(x+dx*62,z+dz*62))continue;
        // the water tower, church or school stands at (x-90, z+86)
        const mx=x+dx*90+(dz?s*37:0),mz=z+dz*90+(dx?s*37:0);
        if(free(mx,mz)&&!(abs(mx-x+90)<34&&abs(mz-z-86)<37))out.push({town:i,name:MOTEL_NAMES[i],x:mx,z:mz,nx:dz?-s:0,nz:dx?-s:0});
      }
    });
    for(const [name,x,z,nx,nz] of [["Halfway Motel",1240,-663,0,-1],["Long Haul Motel",-1500,-737,0,1],["Winter Road Motel",37,-1900,-1,0],
      ["Desert Rose Motel",1240,637,0,-1],["Valley Motel",-37,1240,1,0],["West Road Motel",-1240,563,0,1]])
      if(on(x-nx*0+nx*37,z+nz*37)&&free(x,z))out.push({town:null,name,x,z,nx,nz});
    return out;
  };
  /* EVERY TOWN HAS A CREW. Only Juniper had any (city/gangs.js seats a crew on
     every derelict lot, and Juniper had the only four), so in fifteen towns
     nobody collected, nobody answered a robbery and there was nobody to take a
     street from. Each has a crew house now: a lot by the road on the side the
     motel is not, 13 m square of plain walls with the count room, the cook
     room and the mattresses inside (city/fitout_gang.js). */
  F.crewSites=()=>{
    const out=[], M=F.motels||(F.motels=F.motelSites()), on=(x,z)=>F.routes.find(([a,b,u,v])=>max(min(a,u)-x,x-max(a,u),min(b,v)-z,z-max(b,v))<=0);
    F.places.forEach(([name,x,z],i)=>{
      if(!i)return;
      // Port Dawn is an island. The crew yard faces Market Street across
      // from the motor court. The town layout reserves both parcels.
      if(i===16){out.push({town:i,name,x:x+61,z:z+26,nx:0,nz:-1});return;}
      for(const at of [84,102])for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]])for(const s of [1,-1]){
        if(out.some(c=>c.town===i)||!on(x+dx*(at+20),z+dz*(at+20))||!on(x+dx*62,z+dz*62))continue;
        const cx=x+dx*at+(dz?s*29:0),cz=z+dz*at+(dx?s*29:0);
        if(F.plots.some(p=>abs(p.x-cx)<37&&abs(p.z-cz)<37)||coast(cx,cz)<35||M.some(m=>abs(m.x-cx)<29&&abs(m.z-cz)<29))continue;
        if(abs(cx-x+90)<28&&abs(cz-z-86)<31)continue;
        out.push({town:i,name,x:cx,z:cz,nx:dz?-s:0,nz:dx?-s:0});
      }
    });
    return out;
  };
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
  const step=20;
  function coast(x,z) {
    let m=min(3720-abs(x),3600-abs(z+500))+155*sin(x/233+z/365)+85*cos(z/120-x/515);
    if(abs(x)>3650)for(let i=0;i<F.islands.length;i++){
      const q=F.islands[i],w=q[2],h=q[3],dx=(x-q[0])/w,dz=(z-q[1])/h;
      m=max(m,(1-sqrt(dx*dx+dz*dz))*min(w,h)+13*sin(z/45+x/54));
    }
    if(F.vaneShore&&abs(x)>3560)m=max(m,F.vaneShore(x,z));                                                         // (the rock in the bay: estate_west.js)
    // (a harbour town brings the sea to its door: towns.js `bay`)
    return F.bayAt?min(m,F.bayAt(x,z)):m;
  }
  F.coast=coast;
  /* THE CLIMATE, ONE function; the ground, what grows on it, the map and the road's own colour all ask it.

     It was two straight lines: snow north of one, desert east of the other, ruled across the country. A country is colder behind
     its mountains and drier in their lee, so that is what decides now. The wind is from the western sea. It rains out over the
     west and on the range; what is left dries as it goes, and the desert lies where the range keeps the rain off: it reaches
     furthest west in the south, and a green tongue runs along the mountains' foot. The snow country begins at the crest and not at
     a latitude. Within some hundred metres of any sea it is milder and wetter.

     { e, s }  WHERE A PLACE WOULD LIE if the lines were still straight: e, how far east it is by its rain (desert from 1650), s, how
               far north by its cold (snow under -2000). Whatever used to ask x or z for the weather asks these.              */
  const CLIM={e:0,s:0};
  F.climate=(x,z,edge=coast(x,z))=>{
    const w=noise(x+3100,z-900,1350)-.5,q=noise(x-700,z+2300,560)-.5,f=noise(x+77,z-41,190)-.5,sea=1-smooth(edge/520);
    CLIM.e=x+(z-560)*.17+760*w+430*q+120*f-260*sea-150*smooth(1-abs(z+1650)/700);
    const crest=z+2380+310*sin(x/770)+180*cos(x/350),in_=smooth((x+3500)/900)*smooth((3300-x)/900);
    CLIM.s=mix(z,crest-2050,in_*.72)+330*q+130*f+190*sea*(z>-3300?1:.2)+520*smooth((CLIM.e-1750)/350)*smooth((-z-900)/500);      // (the driest corner, behind the range's east end: no snow falls there, and the sand goes on to its foot)
    // (a town was drawn for one weather: it keeps it to its last house)
    // The terrain asks at every survey point. Only towns inside this
    // envelope can influence the sample, and their order stays the same.
    for(let i=0;i<F.places.length;i++){
      const p=F.places[i],dx=x-p[1];if(abs(dx)>=760)continue;
      const dz=z-p[2];if(abs(dz)>=760)continue;
      const d=Math.hypot(dx,dz);if(d>=760)continue;
      const k=1-smooth((d-360)/400);CLIM.e=mix(CLIM.e,p[1]+(i===11?700:0),k);CLIM.s=mix(CLIM.s,p[2],k);
    }
    if(x>5000)CLIM.e=mix(CLIM.e,700,F.greenIsle(x,z));                                                       // (the isle off the desert is green)
    return CLIM;
  };
  // (for the card: a picture of it, a point every sixty metres. r: e from 400 to 2600, g: s from -2800 to -1200)
  let CTEX=null;const CB=[-6000,-4800,13200,8400];
  F.climU=sh=>{
    if(!CTEX){const w=220,h=140,D=new Uint8Array(w*h*4);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const c=F.climate(CB[0]+(i+.5)*CB[2]/w,CB[1]+(j+.5)*CB[3]/h),o=(j*w+i)*4;D[o]=255*min(1,max(0,(c.e-400)/2200));D[o+1]=255*min(1,max(0,(c.s+2800)/1600));D[o+3]=255;}
      CTEX=new THREE.DataTexture(D,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);CTEX.magFilter=CTEX.minFilter=THREE.LinearFilter;CTEX.needsUpdate=true;CTEX.name="frontier climate";}
    sh.uniforms.uClim={value:CTEX};
  };
  F.climGLSL="uniform sampler2D uClim;\nvec2 climate(vec2 p){vec2 c=texture2D(uClim,(p-vec2("+CB[0]+".0,"+CB[1]+".0))/vec2("+CB[2]+".0,"+CB[3]+".0)).rg;return vec2(400.0+c.r*2200.0,-2800.0+c.g*1600.0);}\n";
  F.greenIsle=(x,z)=>x<5000||!F.places[16]?0:smooth((x-5000)/250)*smooth((60-z)/200)*.9;
  // Each reserved plot is a rectangle or a circle. Its signed distance can
  // change by at most a metre per metre travelled. A whole cell can ignore
  // anything farther than the nearest site plus one cell diagonal, measured
  // from the centre. Retain the original distance formula at every sample.
  const SITE_SIZE=200;
  let sites=null;
  function siteGap(q,x,z){
    return q.circle?Math.hypot(x-q.x,z-q.z)-q.circle+11:max(abs(x-q.x)-q.hx,abs(z-q.z)-q.hz)-q.rim;
  }
  function makeSites(){
    const group=[],boxes=(list,rim)=>{for(const q of list)group.push({x:q.x,z:q.z,hx:0,hz:0,rim,circle:0});};
    boxes(F.plots,40);
    for(const q of F.reserved||[])if(q.flat)group.push({x:q.x,z:q.z,hx:q.hx,hz:q.hz,rim:13,circle:q.hx?0:q.flat});
    boxes(F.motels||(F.motels=F.motelSites()),30);
    boxes(F.crewLots||(F.crewLots=F.crewSites()),24);
    return {group,cells:new Map(),reserved:F.reserved?.length,plots:F.plots.length,motels:F.motels,crews:F.crewLots};
  }
  function closestSite(x,z,dist){
    if(!sites||sites.reserved!==F.reserved?.length||sites.plots!==F.plots.length||
       sites.motels!==F.motels||sites.crews!==F.crewLots)sites=makeSites();
    const i=floor(x/SITE_SIZE),j=floor(z/SITE_SIZE),key=i*65536+j;
    let near=sites.cells.get(key);
    if(!near){
      const a=(i+.5)*SITE_SIZE,b=(j+.5)*SITE_SIZE;
      let d=Infinity;
      for(const q of sites.group)d=min(d,siteGap(q,a,b));
      near=sites.group.filter(q=>siteGap(q,a,b)<=d+SITE_SIZE*1.415);
      sites.cells.set(key,near);
    }
    for(let k=0;k<near.length;k++)dist=min(dist,siteGap(near[k],x,z));
    return dist;
  }
  function clearance(x,z) {
    let dist=F.roadGap(x,z);
    // (a town with streets of its own keeps the hills at its back doors: towns.js)
    for(let i=0;i<F.places.length;i++){
      const p=F.places[i],gap=max(abs(x-p[1]),abs(z-p[2]));
      if(gap-(F.townSpan?F.townSpan(i):420)>=dist)continue;
      const own=F.hasLayout?.(i);
      if(!i||!own)dist=min(dist,gap-180);
      if(own)dist=min(dist,F.townReach(i,x,z,dist));
    }
    for(const k in F.government){const p=F.government[k];dist=min(dist,max(abs(x-p[0])-175,abs(z-p[1])-190));}
    dist=closestSite(x,z,dist);
    if(F.vaneReach)dist=min(dist,F.vaneReach(x,z));
    if(F.viewReach)dist=min(dist,F.viewReach(x,z));                                                               // (the open meadow before the White House: first_hour.js)
    if(F.rennerReach)dist=min(dist,F.rennerReach(x,z)+6);                                                          // (the cove: estate_south.js)
    dist=min(dist,max(abs(x+224)-55,abs(z+1046)-44));
    return min(dist,max(abs(x+3160)-260,abs(z+2350)-270));
  }
  F.clearance=clearance;
  // how far a point is from anything built: worked out once at every point of the survey, and between them from the four round it
  const HI=360,HJ=246,HW=2*HI+1,FARS=new Float32Array(HW*(2*HJ+1)).fill(NaN);
  function farAt(i,j){
    if(i<-HI||i>HI||j<-HJ||j>HJ)return clearance(i*step,j*step);
    const k=(j+HJ)*HW+i+HI;if(FARS[k]!==FARS[k])FARS[k]=clearance(i*step,j*step);return FARS[k];
  }
  function farOff(x,z){
    x/=step;z/=step;const i=floor(x),j=floor(z),u=x-i,v=z-j;if(!u&&!v)return farAt(i,j);
    return mix(mix(farAt(i,j),farAt(i+1,j),u),mix(farAt(i,j+1),farAt(i+1,j+1),u),v);
  }
  /* A POINT OF THE LAND IS FOUR NUMBERS, E: the ground without its dunes (p), how much of what stands on it is left (q: a mesa or a cut takes it
     away), and how much of the great and of the little dunes there is (big, small: world/dunes.js). Its height is p + q * dune. Between two
     points of the survey the four run straight and the dune does not: that is how a brink can stand between them (THE SAND SEA, below). */
  const E={p:0,q:0,big:0,small:0},D=C.dunes;
  const sum=(e,x,z)=>e.big>0||e.small>0?e.p+e.q*D.height(x,z,e.big,e.small):e.p;
  // what is cut into the ground there, {y, k: how much of it}: a ski run (towns.js), a road (estate_south.js F.cutRoad)
  const cutAt=(x,z)=>{let q=F.pisteAt?F.pisteAt(x,z):null;if(!q&&F.cuts)for(let k=0;k<F.cuts.length&&!q;k++)q=F.cuts[k](x,z);return q;};
  const cutInto=(x,z,h)=>{const q=cutAt(x,z);return q?mix(h,q.y,q.k):h;};
  function point(x,z) {country(x,z);const q=cutAt(x,z);if(q){E.p=mix(E.p,q.y,q.k);E.q*=1-q.k;}return E;}
  const elevation=(x,z)=>sum(point(x,z),x,z);
  F.country=(x,z)=>sum(country(x,z),x,z);
  // (THE BOTTOM OF THE SEA: metres of water at d metres off the coast. One law with city/waterfield.js, city/swim.js and the sea's
  //  own picture of the depths, city/world.js: it lay at fourteen metres everywhere, and a diver swam through it)
  const seaDepth=d=>min(1.1*d,1.1+.075*d,62);
  // (a mesa has a mesh of its own, finer than this survey: the land goes under it. mesas.js; F.bare: as if it were not there)
  function country(x,z) {bare(x,z);if(F.mesaGround){const k=F.mesaSand(x,z);if(k<1){E.p=F.mesaGround(x,z,E.p);E.q*=k;}}return E;}
  F.bare=(x,z)=>sum(bare(x,z),x,z);
  function bare(x,z) {E.q=1;E.big=E.small=0;E.p=land(x,z);return E;}
  // (the dunes: how much sand has lain down there, 0..1. None in the snow or by the range; the great ones stand off the roads, the towns, the shore and the mesas)
  function dunes(e,s,reach,edge,x,z){
    const sand=smooth((e-1500)/350)*(1-smooth((-s-1200)/350))*smooth((hillGap(x,z)-10)/210),gap=F.mesaGap?F.mesaGap(x,z):1e9;
    E.big=sand*smooth((reach-45)/240)*smooth((edge-20)/230)*smooth((gap-15)/240);E.small=sand*smooth((reach-35)/120)*smooth((edge-20)/120)*smooth((gap-22)/90);
    return E.q;
  }
  function land(x,z) {
    const edge=coast(x,z);
    if(edge<0)return -.48-seaDepth(-edge);
    if(abs(x)>3850)return 0;
    return low(x,z,edge)+rise(x,z,edge);
  }
  // the country without its range: meadows, dunes, a town's own hill
  function low(x,z,edge){
    const reach=farOff(x,z);
    const k=smooth((reach-35)/160)*smooth(edge/100),hill=(F.knollAt?F.knollAt(x,z)*smooth((reach-38)/75):0)+(F.rennerRim?F.rennerRim(x,z):0)+(F.vaneRock?F.vaneRock(x,z):0);
    if(!k)return hill;
    const cl=F.climate(x,z,edge),e=cl.e,cold=cl.s;if(D&&e>1500)dunes(e,cold,reach,edge,x,z);
    const hills=4+30*noise(x,z,480)+5*noise(x,z,110),floor_=3+6*noise(x,z,320);          // (floor_: what the dunes stand on, a gravel plain that hardly rolls)
    return hill+k*mix(hills,floor_,smooth((e-1050)/600)*(1-smooth((-cold-1400)/400)));
  }
  /* THE FROSTBACK RANGE, carved (world/mountain_carve.js) out of a block that rises along the range's line and is held down at
     every road, town, lot and shore: those are the mouths of its valleys. What is said here is where it rises and where its rock
     is hard; crests, gullies, bowls and scree follow from that.
       HORNS   [x, z, how much, how wide]  the summits: harder rock, lifted faster
       F.rangeSteps()  works it out (a builder of its own, before the ground); whoever asks sooner has it done at once
       F.range()       the range: .at(x, z, out) -> out.h, .rock, .scree, .flow                                             */
  const RX=-3600,RZ=-4000,RW=6800,RD=3200,HORNS=[[-1500,-1830,1,330],[-1090,-2060,.75,260],[-655,-2255,.95,300],[-700,-1690,.8,280],[-1990,-2330,.7,280],[-1850,-1560,.5,240],
    [520,-2300,.8,260],[900,-1990,.9,300],[1480,-2130,.8,280],[1960,-2290,.85,300],[720,-3330,.5,240],[1330,-3380,.55,240],[1760,-3420,.4,220]];
  const horn=(x,z)=>{
    let m=0;
    for(const h of HORNS){
      const dx=x-h[0],dz=z-h[1],d=(dx*dx+dz*dz)/(h[3]*h[3]);
      if(d<2.5){const v=h[2]*Math.exp(-d*1.6);m+=v-m*v;}
    }
    return m;
  };
  const beds=(x,z)=>x*.21-z*.12+40*C.mtnGrain(x,z,300,9);
  // where the rock is broken: straight lines across the range, some of them through a crest. Water finds them, and they are its gullies
  function broken(x,z){
    let m=0;const w=70*(C.mtnGrain(x,z,260,51)-.5);
    for(const [a,b,gap,s] of [[.966,.259,170,52],[.891,-.454,240,53]]){
      const u=x*a+z*b+w,v=z*a-x*b,i=floor(u/gap),j=floor(v/900+C.mtnGrain(i*7.3,0,1,s)),r=C.mtnGrain(i,j,1,s+4);if(r<.34)continue;
      const d=abs(u-(i+.24+.52*C.mtnGrain(i,j,1,s+8))*gap);m=max(m,r*(1-smooth(d/(14+26*r))));
    }
    return m;
  }
  let RANGE=null;
  F.rangeSteps=function*(){
    if(RANGE||!C.mtnCarve)return RANGE;
    const r=yield* C.mtnCarve({x0:RX,z0:RZ,w:RW,d:RD,salt:31,bake:"frontier-range",of:/\/frontier\/(world|towns|places|mesas|estate_\w+)\.js/,tilt:beds,snow:snowLies,lift(x,z,o){
      const line=z+2380+310*sin(x/770)+180*cos(x/350),env=smooth((1-abs(line)/1150)*1.6)*smooth((x+3170)/700)*smooth((2780-x)/700);
      const reach=env>0&&coast(x,z)>60?farOff(x,z):0,wall=F.valleyAt&&reach>45?F.valleyAt(x,z)-1:0,near=smooth((reach-45)*(1+2*wall)/420),q=horn(x,z);
      o.up=reach>45?env*(.06+.94*near)*(.5+C.mtnGrain(x,z,520,5))*(1.0+1.7*q+wall):0;if(o.up<.004)o.up=0;
      o.hard=(.56+.52*C.mtnGrain(x,z,120,7)+.50*C.mtnGrain(x,z,330,8))*(.90+.36*q)*(1-.5*broken(x,z));o.near=near;o.bed=beds(x,z);
      o.line=190*(C.mtnGrain(x,z,410,6)-.42)-260*wall;                                                       // (behind a valley town the rock begins at its back doors)
    }});
    return RANGE||(RANGE=r);
  };
  F.range=()=>{if(!RANGE){const it=F.rangeSteps();let r=it.next();while(!r.done)r=it.next();}return RANGE;};
  /* WHERE SNOW LIES, 0 none to 1 deep: from a height on that the sun and the winter move, in the gullies lower down and in the lee
     of a crest (the wind goes the way the drifts of the lowland run, land.js), and nowhere that is too steep to hold it. What is
     under deep snow is smooth: the carver lets its ribs and steps go there. COLD: how far north the point is by the climate, 0..1. */
  const LEE=[.94,.34];let COLD=0;
  const northOf=F.coldAt=(x,z)=>smooth((-F.climate(x,z).s-1615)/590);
  // what the place is given, however steep it is
  F.snowGiven=(x,z,h,gx,gz,flow,cold)=>{
    const line=mix(330,-50,cold)+110*(C.mtnGrain(x,z,190,61)-.5)-70*flow;if(h<line-120)return 0;
    const l=Math.hypot(gx,gz)+1e-4,sun=max(0,-gz/l),lee=-(gx*LEE[0]+gz*LEE[1])/l;return smooth((h-line-60*sun*(1-cold*.6)+45*lee+70)/140);
  };
  function snowLies(x,z,h,gx,gz,flow){
    const g=F.snowGiven(x,z,h,gx,gz,flow,COLD);if(!g)return 0;const l=Math.hypot(gx,gz)+1e-4;
    return g*(1-smooth((l-.74-.26*flow+.14*(gx*LEE[0]+gz*LEE[1])/l)/.55));
  }
  const RO={h:0,rock:0,scree:0,flow:0,snow:0};
  function rise(x,z,edge){
    if(x<=RX||z<=RZ||x>=RX+RW||z>=RZ+RD||!C.mtnCarve)return 0;
    const reach=farOff(x,z);if(reach<=35)return 0;const R=F.range();if(!R.high(x,z,12))return 0;
    COLD=northOf(x,z);return R.at(x,z,RO).h*smooth((reach-35)/60)*smooth(edge/100);
  }
  // how much a place on the range is still the plain round it, 0..1 (range_land.js hem)
  F.hemAt=(x,z)=>1-smooth((rise(x,z,coast(x,z))-2)/16);
  /* THE LAND COVER, one function for the ground mesh (below) and the full map (systems/fullmap.js reads A.mapTerrain.colorAt).
       lowland   olive meadow mottled with dark forest, dry grass east, the Amber dunes, and in the north a winter floor: open
                 ground under snow, the conifer stands dark through it
       flanks    forest to a treeline (~150-260 m), bare alpine ground above
       rock      granite strata where the slope is steep enough to scour
       snow      the line drops in the gullies and rises on sunlit faces; steep ground and the ribs shed it
     It takes the relief terms (slope, concavity, landform slope, sun on the face): the mesh reads them off its own grid, the map
     off F.height. The colours are display sRGB values. (The range's own mesh has rock and snow per pixel: range_land.js.) */
  let PAL=null;
  const SUN=(()=>{const l=Math.hypot(-.36,.83,.43);return [-.36/l,.83/l,.43/l];})();
  const _bare={v:0};let WHITE=0;
  function paint(col,x,z,y,n,slope,conc,hold,face,raw){       // raw: no rock and no snow line, the land skin (land.js) puts those on per pixel
    const P=PAL||(PAL={forest:new THREE.Color(0x3a4930),meadow:new THREE.Color(0x60703e),dry:new THREE.Color(0x8b7b53),
      dune:new THREE.Color(0xc99b6b),beach:new THREE.Color(0xc4b08a),conifer:new THREE.Color(0x26332a),
      winter:new THREE.Color(0xd7dde1),winterShade:new THREE.Color(0xb9c5cd),
      granite:new THREE.Color(0x4a4946),graniteDark:new THREE.Color(0x1e2326),alpine:new THREE.Color(0x5a5349),
      scree:new THREE.Color(0x6d6659),snow:new THREE.Color(0xf4f6f8),coldSnow:new THREE.Color(0xd2dde2),
      shadeSnow:new THREE.Color(0xbac9d0),rc:new THREE.Color(),sc:new THREE.Color()});
    const edge=coast(x,z),cl=F.climate(x,z,edge),east=cl.e,north=smooth((-cl.s-1730+230*n)/590);
    // lowland: forest in the hollows of the mottle, meadow on the open ground
    col.copy(P.forest).lerp(P.meadow,smooth((n-.22)/.5));
    const sand=1-F.greenIsle(x,z);                                              // (Port Dawn lies off the desert, and rain falls on it)
    col.lerp(P.dry,smooth((east-1150+240*n)/460)*.85*sand);
    const dry=smooth((east-1650)/380)*sand;col.lerp(P.dune,dry*(.72+.28*n));
    // the winter floor: snow on the open ground, the stands dark through it. (raw: it is put on per pixel, land.js; what is painted is
    // the ground under it, and WHITE says how much of it lies there)
    WHITE=0;
    if(north>0){
      const stand=smooth((.58-n)/.34);
      if(raw){WHITE=north*(1-.45*stand);col.lerp(P.sc.copy(P.dry).lerp(P.conifer,.25+.45*stand),.72*north);}
      else{P.sc.copy(P.winter).lerp(P.winterShade,.35-.35*n).lerp(P.conifer,stand*.72);col.lerp(P.sc,north);}
    }
    // the ground a town has worn round itself (towns.js `earth`: slag). In the snow country it lies under trodden snow, with holes
    const own=F.earthAt?F.earthAt(x,z):null;
    if(own){const k=own.k*(.82+.3*n);col.lerp(P.sc.setHex(own.hex).multiplyScalar(.9+.22*n),k);WHITE*=1-min(1,k)*(1-.7*north);}
    // the mountain: flank, treeline, rock, snow
    const m=smooth((y-18)/50)*(1-dry*(1-north));                                                        // (a dune of sixty metres is no mountain)
    if(m>0){
      const rc=P.rc;
      // forested flanks (the north's carry snow in their clearings) up to a
      // ragged treeline, bare alpine ground above it
      P.sc.copy(P.conifer).lerp(P.forest,smooth((n-.35)/.4)*(1-north*.6));
      if(!raw)P.sc.lerp(P.winter,north*smooth((n-.62)/.2)*.55);
      P.sc.lerp(P.alpine,smooth((y-150-110*n)/110));
      col.lerp(P.sc,m);
      if(!raw){
      let bare=0;
      if(C.mtnStrataTint){
        bare=C.mtnStrataTint(rc,x,z,y,slope,face,{rock:P.granite,rockDark:P.graniteDark,step:22,dip:36,dipCell:920,dipCell2:240,
          slope0:.05,slope1:.28,salt:113,mixOut:_bare,vegHold:1-smooth((y-120)/120),vegSlope:.16});
      }
      const scree=smooth((n-.5)/.3)*smooth((slope-.07)/.14)*(1-smooth((y-330)/140));
      col.lerp(P.scree,scree*.5*m);
      col.lerp(rc,Math.min(.95,bare*(.62+.38*smooth((n-.3)/.4)))*m);
      // snow: the north holds a far lower line than the desert's ridges
      if(C.mtnSnowCover){
        const cover=C.mtnSnowCover(x,z,y,slope,face,{line:360-190*north,band:130,aspect:56,wob:30,shed0:.26,shed1:.74,salt:113,
          concave:conc,gully:140,spine:.42,patch:.3,patchCell:170,slopeHold:hold});
        rc.copy(P.coldSnow).lerp(P.snow,.68+face*.29).lerp(P.shadeSnow,(1-face)*.22);
        col.lerp(rc,cover*m);
      }
      }
    }
    // the beach
    return col.lerp(P.beach,1-smooth(edge/70));
  }
  // relief terms off any height sampler (the map's; the mesh has its own grid)
  function relief(x,z,y,out){
    const e=20,hx=F.height(x+e,z)-F.height(x-e,z),hz=F.height(x,z+e)-F.height(x,z-e);
    const gx=hx/(2*e),gz=hz/(2*e),nl=Math.hypot(gx,1,gz);
    out.slope=1-1/nl;
    out.face=max(0,(-gx*SUN[0]+SUN[1]-gz*SUN[2])/nl);
    out.conc=C.mtnConcavity?C.mtnConcavity(F.height,x,z,40,.055):0;
    out.hold=C.mtnSlopeAt?C.mtnSlopeAt(F.height,x,z,40):out.slope;
    return out;
  }
  // The map's sample, in sRGB 0..1: the same cover, but its mottle is quieter
  // and turned off the axes. Seen from above at map scale the mesh's 185 m
  // value-noise cells read as a chequerboard; the zones are what a map shows.
  let mapCol=null;const mapRGB={r:0,g:0,b:0},mapRel={slope:0,face:.8,conc:0,hold:0};
  F.colorAt=function(x,z,y){
    mapCol||=new THREE.Color();
    if(y==null)y=F.height(x,z);
    const n=.5+(noise(x*.8-z*.6,x*.6+z*.8,300)-.5)*.5+(noise(x*.28+z*.96,z*.28-x*.96,130)-.5)*.2;
    const r=y>18?relief(x,z,y,mapRel):(mapRel.slope=0,mapRel.face=.8,mapRel.conc=0,mapRel.hold=0,mapRel);
    paint(mapCol,x,z,y,n,r.slope,r.conc,r.hold,r.face).getRGB(mapRGB,THREE.SRGBColorSpace);
    return mapRGB;
  };
  // (a survey point is worked out once. They were kept in a Map: a quarter of a
  //  million entries, 12 MB of a phone's memory for 1.4 MB of heights)
  /* THE MOUNTAIN IS SURVEYED EVERY FIVE METRES. Twenty cannot hold an arete or a gully. Where the range stands, in parcels of 400 m,
     there is a field of its own: what one stands on and what is drawn near by (range_land.js) are these same points.
       F.rangeField   { x0, z0, w, d, parcel, fine, nx, nz     the ground it covers, its points
                        h, snow                                a height and the snow lying there (0..255), every point
                        scree, flow                            loose stone, the water that comes down (0..255), every second one
                        rugged(p, r) }                         is parcel p, r a mountain? (surveys it if nobody has)            */
  const PARCEL=400,FINE=5,FN=PARCEL/FINE,PX=RW/PARCEL,PZ=RD/PARCEL,NX=PX*FN+1,NZ=PZ*FN+1,HX=NX+1>>1,HZ=NZ+1>>1,DONE=new Uint8Array(PX*PZ);
  const G5=F.rangeField={x0:RX,z0:RZ,w:RW,d:RD,parcel:PARCEL,fine:FINE,nx:NX,nz:NZ,hx:HX,hz:HZ,px:PX,pz:PZ,h:null,snow:null,scree:null,flow:null,rugged};
  const FLAT=new Uint8Array(PX*PZ),flat=(p,r)=>{                                     // (no mountain in that parcel)
    if(p<0||r<0||p>=PX||r>=PZ||!C.mtnCarve)return true;const n=r*PX+p;return(FLAT[n]||(FLAT[n]=F.range().high(RX+(p+.5)*PARCEL,RZ+(r+.5)*PARCEL,PARCEL/2+45)<.3?1:2))===1;};
  // metres to the nearest parcel with one: no dune runs up to it, its points know of none
  function hillGap(x,z){
    let d=1e9;const a=floor((x-RX)/PARCEL),b=floor((z-RZ)/PARCEL);if(a<-1||b<-1||a>PX||b>PZ)return d;
    for(let r=b-1;r<=b+1;r++)for(let p=a-1;p<=a+1;p++)if(!flat(p,r)){const u=RX+p*PARCEL,v=RZ+r*PARCEL;d=min(d,Math.hypot(max(u-x,0,x-u-PARCEL),max(v-z,0,z-v-PARCEL)));}
    return d;
  }
  // (kept from one visit to the next with the range it was made of: core/bakecache.js)
  let kept=0;const keep=()=>{
    const R=F.range();if(!R)return;if(!R.key){kept=3;return;}      // (no bake cache here: nothing to keep it in)
    if(!kept){kept=1;const q=[R.key];for(const i of F.skiTowns||[]){const S=F.skiRun(i);q.push(C.bakeHash([S.pts,S.y,S.half]));}R.fine=q.join("|");
      const got=C.bakeGet("frontier-survey",R.fine);if(got&&got.h&&got.h.length===NX*NZ&&got.done.length===DONE.length){kept=2;for(const k of ["h","snow","scree","flow"])G5[k]=got[k];DONE.set(got.done);}}
    else if(kept===1&&DONE.every(v=>v)){kept=2;C.bakePut("frontier-survey",R.fine,{h:G5.h,snow:G5.snow,scree:G5.scree,flow:G5.flow,done:DONE});}
  };
  function rugged(p,r){const n=r*PX+p;if(!kept&&C.mtnCarve)keep();if(!DONE[n])DONE[n]=flat(p,r)?1:(survey(p,r),2);return DONE[n]===2;}
  function survey(p,r){
    if(!G5.snow){G5.h=new Float32Array(NX*NZ);G5.snow=new Uint8Array(NX*NZ);G5.scree=new Uint8Array(HX*HZ);G5.flow=new Uint8Array(HX*HZ);}
    const R=F.range(),x0=RX+p*PARCEL,z0=RZ+r*PARCEL,n=PARCEL/step,q=step/FINE,m=n+1,L=new Float32Array(m*m),K=new Float32Array(m*m),N=new Float32Array(m*m),H=G5.h;let cut=false;
    for(let j=-1;j<=m;j++)for(let i=-1;i<=m;i++){                                                             // (a point past its edges: two parcels must agree on a cut that touches one of them)
      const x=x0+i*step,z=z0+j*step;if(!cut)cut=!!(F.pisteAt&&F.pisteAt(x,z))||!!(F.cuts&&F.cuts.some(c=>c(x,z)));
      if(i<0||j<0||i>n||j>n)continue;const edge=coast(x,z),k=j*m+i;if(edge<0){L[k]=-.48-seaDepth(-edge);continue;}
      L[k]=low(x,z,edge);K[k]=smooth((farAt(x/step,z/step)-35)/60)*smooth(edge/100);N[k]=northOf(x,z);
    }
    const k0=r*FN*NX+p*FN,side=[flat(p-1,r),flat(p+1,r),flat(p,r-1),flat(p,r+1)];
    for(let j=0;j<=FN;j++)for(let i=0;i<=FN;i++){
      const u=i/q,v=j/q,c=min(n-1,floor(u)),d=min(n-1,floor(v)),f=u-c,g=v-d,k=d*m+c,o=k0+j*NX+i,x=x0+i*FINE,z=z0+j*FINE,at=A=>mix(mix(A[k],A[k+1],f),mix(A[k+m],A[k+m+1],f),g);
      let h=at(L);const t=at(K);RO.h=RO.scree=RO.flow=RO.snow=0;if(t>0){COLD=at(N);h+=t*R.at(x,z,RO).h;}
      if(F.mesaGround)h=F.mesaGround(x,z,h);if(cut)h=cutInto(x,z,h);
      H[o]=h;G5.snow[o]=255*RO.snow*t;if(!((i|j)&1)){const e=(r*FN+j>>1)*HX+(p*FN+i>>1);G5.scree[e]=255*RO.scree*t;G5.flow[e]=255*RO.flow*t;}
    }
    // (beside a parcel that has no mountain the edge is as straight as its neighbour's)
    const even=(a,by)=>{for(let c=0;c<FN;c+=q)for(let e=1;e<q;e++)H[a+(c+e)*by]=mix(H[a+c*by],H[a+(c+q)*by],e/q);};
    if(side[0])even(k0,NX);if(side[1])even(k0+FN,NX);if(side[2])even(k0,1);if(side[3])even(k0+FN*NX,1);
  }
  // the height on those points, or NaN where the range is not
  function onRange(x,z){
    if(!(x>=RX&&z>=RZ&&x<RX+RW&&z<RZ+RD)||!rugged(floor((x-RX)/PARCEL),floor((z-RZ)/PARCEL)))return NaN;
    const X=(x-RX)/FINE,Z=(z-RZ)/FINE,i=min(NX-2,floor(X)),j=min(NZ-2,floor(Z)),u=X-i,v=Z-j,H=G5.h,k=j*NX+i,a=H[k],b=H[k+1],c=H[k+NX],d=H[k+NX+1];
    return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
  }
  const grid=new Float32Array(HW*(2*HJ+1)).fill(NaN);
  // (a point of the survey. Where great dunes stand it is asked with how they grow round it, as the points between are)
  function exact(i,j){
    const x=i*step,z=j*step;if(!D)return elevation(x,z);rec(i,j);const p=E.p,q=E.q,B=E.big,S=E.small;if(!(B>0))return S>0?p+q*D.height(x,z,0,S):p;
    const g=(a,b)=>rec(a,b).big;return p+q*D.height(x,z,B,S,null,(g(i+1,j)-g(i-1,j))/40,(g(i,j+1)-g(i,j-1))/40);
  }
  function vertex(i,j){
    if(i<-HI||i>HI||j<-HJ||j>HJ)return elevation(i*step,j*step);
    const k=(j+HJ)*HW+i+HI;
    if(grid[k]!==grid[k]){                                                     // (in the range it is the range's own point)
      const x=i*step-RX,z=j*step-RZ;
      grid[k]=x>=0&&z>=0&&x<=RW&&z<=RD&&rugged(min(PX-1,floor(x/PARCEL)),min(PZ-1,floor(z/PARCEL)))?G5.h[z/FINE*NX+x/FINE]:exact(i,j);
    }
    return grid[k];
  }
  // (drawn a finger under where one stands, not four and a half: feet hung over the grass. What lies on the land wins by the land's own
  //  push back in depth, land.js landSkin.
  //  In the sea it keeps the old depth: raised, the shallows would come up through the swell)
  const drawn=y=>y-.01-.035*min(1,max(0,-y/.48));
  /* THE SAND SEA. A brink does not stand on a grid of twenty metres. So a square of the survey with dunes in it is cut finer: in four (ten
     metres) or in sixteen (five), or not at all where the sand lies flat, whichever is within a hand of the dune itself; and of two ways to
     cut a small square across, the one that runs along the higher ground: a crest is a line then and not a saw. On a side shared with a
     coarser neighbour the finer one keeps to the neighbour's line, so nothing gapes.
     The mesh is made of these very triangles and F.height reads the same ones, the same on every machine. Worked out once, when the ground is
     built (or when somebody asks before).
       cut(i,j)     -1: no dunes, the old ground; 0, 1, 2: how often it is halved
       patch(i,j)   its points, row by row, (2^cut + 1) squared */
  const DI0=20,DI1=194,DJ0=-150,DJ1=175,DW=DI1-DI0,DH=DJ1-DJ0,NEAR=.045;
  // (the points of every square in one row, POOL. AT: where a square's begin, times four, and how many they are: 9, 25 or 130; 0: not worked out)
  const CUT=new Int8Array(DW*DH).fill(-2),AT=new Int32Array(DW*DH),SIZES=[0,9,25,130];let POOL=new Float32Array(32768),used=0;
  // (kept while the ground is built, then let go: the four numbers of each point, and the dune itself every five metres)
  let REC=null,RAW=null;
  function rec(i,j){
    if(!REC||i<DI0||i>DI1||j<DJ0||j>DJ1){point(i*step,j*step);return E;}
    const o=((j-DJ0)*(DW+1)+i-DI0)*4;if(REC[o]!==REC[o]){point(i*step,j*step);REC[o]=E.p;REC[o+1]=E.q;REC[o+2]=E.big;REC[o+3]=E.small;}
    E.p=REC[o];E.q=REC[o+1];E.big=REC[o+2];E.small=REC[o+3];return E;
  }
  const K=new Float64Array(24),raw25=new Float32Array(25);                    // (K 16..23: how the great dunes grow or shrink there, a metre to the east, a metre to the south)
  const corners=(i,j)=>{for(let k=0;k<4;k++){rec(i+(k&1),j+(k>>1));K[k*4]=E.p;K[k*4+1]=E.q;K[k*4+2]=E.big;K[k*4+3]=E.small;}
    if(K[2]>0||K[6]>0||K[10]>0||K[14]>0)for(let k=0;k<4;k++){const a=i+(k&1),b=j+(k>>1),g=(x,z)=>rec(x,z).big;K[16+k*2]=(g(a+1,b)-g(a-1,b))/40;K[17+k*2]=(g(a,b+1)-g(a,b-1))/40;}else for(let k=16;k<24;k++)K[k]=0;};
  // the dune at point (a, b), quarters of the square, between its four corners
  function between(i,j,a,b){
    const u=a/4,v=b/4,q=k=>(K[k]*(1-u)+K[4+k]*u)*(1-v)+(K[8+k]*(1-u)+K[12+k]*u)*v,B=q(2),S=q(3);if(!(B>0||S>0))return q(0);
    const w=k=>(K[16+k]*(1-u)+K[18+k]*u)*(1-v)+(K[20+k]*(1-u)+K[22+k]*u)*v;return q(0)+q(1)*D.height((i*4+a)*5,(j*4+b)*5,B,S,null,w(0),w(1));
  }
  const RAWW=DW*4+1;
  function raw(i,j){
    let have=false;const vtx=[vertex(i,j),vertex(i+1,j),vertex(i,j+1),vertex(i+1,j+1)];
    for(let b=0;b<5;b++)for(let a=0;a<5;a++){
      const n=b*5+a,o=RAW?((j-DJ0)*4+b)*RAWW+(i-DI0)*4+a:0;
      if(!(a&3)&&!(b&3)){raw25[n]=vtx[(a>>2)+(b>>2)*2];if(RAW)RAW[o]=raw25[n];continue;}
      if(RAW&&RAW[o]===RAW[o]){raw25[n]=RAW[o];continue;}
      if(!have){corners(i,j);have=true;}raw25[n]=between(i,j,a,b);if(RAW)RAW[o]=raw25[n];
    }
    return raw25;
  }
  // the height in a square of n x n pieces at (u, v), 0..1, from its points q (n + 1 a row); G: which way it falls there
  const X=D&&D.cell,across=X&&X.plain;
  function on(q,s,n,u,v){u*=n;v*=n;const i=min(n-1,floor(u)),j=min(n-1,floor(v)),o=s+j*(n+1)+i;return across(q[o],q[o+1],q[o+n+1],q[o+n+2],u-i,v-j);}
  /* AND ALONG THE BRINK (world/dunes.js cell). A patch that has one is longer: behind its 25 heights stand the 20 sides that run east (four a
     row), then the 20 that run south (five a row): how far along, 0: none; and how high; from 105 on the metres to the brink at the 25. */
  function parts(q,z,i,j){
    const o=z+j*5+i,e=z+25+(j*4+i)*2,s=z+65+(j*5+i)*2,H=X.H;H[0]=q[o];H[1]=q[o+1];H[2]=q[o+5];H[3]=q[o+6];
    X.X[4]=q[e];H[4]=q[e+1];X.X[5]=q[e+8];H[5]=q[e+9];X.Y[6]=q[s];H[6]=q[s+1];X.Y[7]=q[s+2];H[7]=q[s+3];return X.split();
  }
  function onBrink(at,u,v){
    u*=4;v*=4;const q=POOL,z=at>>2,i=min(3,floor(u)),j=min(3,floor(v)),o=z+j*5+i,n=(at&3)===3?parts(q,z,i,j):0;return n?X.on(n,u-i,v-j):across(q[o],q[o+1],q[o+5],q[o+6],u-i,v-j);
  }
  const DB=new Float32Array(25),DC=new Float32Array(25),BR={d:0,c:0,lee:0,nx:0,nz:0,up:0,big:0};
  const away=(i,j,a,b)=>{                                                          // metres from there to the brink, and how high that one is
    const u=a/4,v=b/4,q=k=>(K[k]*(1-u)+K[4+k]*u)*(1-v)+(K[8+k]*(1-u)+K[12+k]*u)*v,B=q(2),S=q(3);BR.d=1e9;BR.c=0;if((B>0||S>0)&&q(1)>.5)D.height((i*4+a)*5,(j*4+b)*5,B,S,BR);};
  const brinkIn=(i,j)=>{corners(i,j);for(let k=0;k<9;k++){away(i,j,k%3*2,(k/3|0)*2);if(abs(BR.d)<14&&BR.c>.3)return true;}return false;};   // (one goes through it, or right by)
  function cutBrink(i,j,h){
    if(!brinkIn(i,j))return null;
    for(let b=0;b<5;b++)for(let a=0;a<5;a++){away(i,j,a,b);DB[b*5+a]=BR.d;DC[b*5+a]=BR.c;}
    let q=null;const side=(o,p,at,a,b,da,db)=>{
      const d=DB[o],e=DB[p];const t=DC[o]<.3||DC[p]<.3?0:X.way(d,e,7);if(!t)return;
      if(!q){q=new Float32Array(130);q.set(h);q.set(DB,105);}q[at]=t;q[at+1]=max(min(h[o],h[p]),between(i,j,a+da*t,b+db*t));};
    const n0=cut(i,j-1)>1,n1=cut(i,j+1)>1,w0=cut(i-1,j)>1,w1=cut(i+1,j)>1;                          // (on a side shared with a coarser square nothing is set)
    for(let b=0;b<5;b++)for(let a=0;a<4;a++){if(!b&&!n0||b===4&&!n1)continue;const o=b*5+a;side(o,o+1,25+(b*4+a)*2,a,b,1,0);}
    for(let b=0;b<4;b++)for(let a=0;a<5;a++){if(!a&&!w0||a===4&&!w1)continue;const o=b*5+a;side(o,o+5,65+o*2,a,b,0,1);}
    return q;
  }
  const flat4=(q,u,v)=>u+v<=1?q[0]+(q[4]-q[0])*u+(q[20]-q[0])*v:q[24]+(q[20]-q[24])*(1-u)+(q[4]-q[24])*(1-v),half=new Float32Array(9);
  function cut(i,j){
    if(i<DI0||i>=DI1||j<DJ0||j>=DJ1)return -1;const o=(j-DJ0)*DW+i-DI0;if(CUT[o]>-2)return CUT[o];
    corners(i,j);let most=0,q=0;for(let k=0;k<4;k++){most=max(most,K[k*4+2],K[k*4+3]);q=max(q,K[k*4+1]);}
    if(!(most>.02&&q>0))return CUT[o]=-1;
    const h=raw(i,j);let e0=0,e1=0;for(let k=0;k<9;k++)half[k]=h[(k/3|0)*10+(k%3)*2];
    for(let b=0;b<5;b++)for(let a=0;a<5;a++){e0=max(e0,abs(h[b*5+a]-flat4(h,a/4,b/4)));e1=max(e1,abs(h[b*5+a]-on(half,0,2,a/4,b/4)));}
    return CUT[o]=e1>=NEAR||brinkIn(i,j)?2:e0<NEAR?0:1;
  }
  function patch(i,j){
    const o=(j-DJ0)*DW+i-DI0;if(AT[o])return AT[o];
    let q;const c=cut(i,j),n=1<<c,s=4>>c,h=raw(i,j).slice();q=new Float32Array((n+1)*(n+1));
    for(const [side,x,z] of [[0,0,-1],[1,0,1],[2,-1,0],[3,1,0]]){
      const m=max(0,cut(i+x,j+z));if(m>=c)continue;const w=4>>m,at=side<2?k=>side*20+k:k=>k*5+(side-2)*4;                         // (that side in the neighbour's steps)
      for(let k=0;k<=4;k++){const a=k-k%w;if(k%w)h[at(k)]=h[at(a)]+(h[at(a+w)]-h[at(a)])*(k%w)/w;}
    }
    for(let b=0;b<=n;b++)for(let a=0;a<=n;a++)q[b*(n+1)+a]=h[b*s*5+a*s];
    if(c>1)q=cutBrink(i,j,q)||q;
    if(used+q.length>POOL.length){const p=new Float32Array(Math.ceil(POOL.length*1.5)+130);p.set(POOL);POOL=p;}
    POOL.set(q,used);AT[o]=used<<2|SIZES.indexOf(q.length);used+=q.length;return AT[o];
  }
  const surface=(x,z,at)=>{                                                  // (at: what the old ground's points are asked through: drawn, below)
    x/=step;z/=step;const i=floor(x),j=floor(z),u=x-i,v=z-j,n=cut(i,j);if(n>0){const q=patch(i,j),y=n>1?onBrink(q,u,v):on(POOL,q>>2,2,u,v);return at===drawn?y-.01:y;}
    const a=at(vertex(i,j)),b=at(vertex(i+1,j)),c=at(vertex(i,j+1)),d=at(vertex(i+1,j+1));return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
  },same=y=>y;
  F.height=function(x,z){
    if(abs(x)>7000||abs(z)>4800)return 0;
    const top=F.mesaHeight?F.mesaHeight(x,z):0,h=onRange(x,z);
    return max(0,top,h===h?h:surface(x,z,same));
  };
  // (the sand as it lies where a mesa stands, as if there were none: mesas.js sets its foot on it. The mesa is nowhere near a brink of the great ones)
  F.bareDrawn=(()=>{const M=new Map(),pt=(i,j)=>{const k=i*4096+j;let q=M.get(k);if(!q){bare(i*step,j*step);q=[E.p,E.q,E.big,E.small];q.push(sum(E,i*step,j*step));M.set(k,q);}return q;};
    return(x,z)=>{x/=step;z/=step;const i=floor(x),j=floor(z),n=cut(i,j),q=[pt(i,j),pt(i+1,j),pt(i,j+1),pt(i+1,j+1)],u=x-i,v=z-j;
      if(n<=0){const [a,b,c,d]=q.map(k=>k[4]);return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);}
      const s=4>>n,A=min(4-s,floor(u*4/s)*s),B=min(4-s,floor(v*4/s)*s),h=(a,b)=>{q.forEach((e,k)=>{K[k*4]=e[0];K[k*4+1]=e[1];K[k*4+2]=e[2];K[k*4+3]=e[3];});K.fill(0,16);return between(i,j,a,b);};
      return across(h(A,B),h(A+s,B),h(A,B+s),h(A+s,B+s),(u*4-A)/s,(v*4-B)/s);};})();
  // (how much of the dunes there is anywhere: city/groundgrip.js, blown sand)
  if(D)D.field=(x,z,o)=>{point(x,z);o.big=E.big*E.q;o.small=E.small*E.q;return o;};
  F.meadowAt=(x,z)=>noise(x,z,64)*.7+noise(x,z,23)*.3;                                                  // (where weed grows: the paint here, the blades city/sea_life.js)
  // the drawn bottom under a point of the sea (F.height is the ground one stands on: never under zero)
  F.bedY=(x,z)=>{const h=onRange(x,z);return h===h?drawn(h):surface(x,z,drawn);};
  /* THE DEEP. The land's own tiles end where the sea is some forty metres deep; past them there was no bottom at all. Squares of
     two hundred metres to the end of the sea, out of sight under the water unless one is in it, and a hem of them three metres
     under the tiles' edge, so that no gap stands open where the two meet. */
  function deep(A,mat,have){
    const S=200,P=[],K=[],U=[],col=new THREE.Color(),Y=(x,z)=>-.525-seaDepth(max(0,-coast(x,z))),fine=(x,z)=>have.has(floor(x/400)+","+floor(z/400));
    for(let x=-7800;x<8600;x+=S)for(let z=-8800;z<7400;z+=S){
      const inside=fine(x+1,z+1);let low=0;
      if(inside){if([[-1,0],[1,0],[0,-1],[0,1]].every(([a,b])=>fine(x+S/2+a*S,z+S/2+b*S)))continue;low=3;}
      const q=[[x,z],[x,z+S],[x+S,z],[x+S,z],[x,z+S],[x+S,z+S]];
      for(const [a,b] of q){const y=Y(a,b)-low;P.push(a,y,b);U.push(a/12,b/12);bedPaint(col.setHex(0xc4b08a),a,b,y);if(C.groundLinear)C.groundLinear(col,col);K.push(col.r,col.g,col.b);}
    }
    const g=new THREE.BufferGeometry();
    for(const [k,p,n] of [["position",P,3],["color",K,3],["uv",U,2]])g.setAttribute(k,new THREE.Float32BufferAttribute(p,n));
    g.computeVertexNormals();
    const m=new THREE.Mesh(g,mat);m.name="Frontier deep";m.visible=false;m.frustumCulled=false;m.userData.terrain=m.userData.underlay=m.userData.seaFloor=m.userData.dynamic=true;A.root.add(m);
    let n=0,by=false;                                                        // (and from the air by the shore: the sheet lets the bed through near the lens)
    C.onAlways?.(99.7,()=>{const c=C.camera&&C.camera.position;if(!(n++%20))by=!!c&&c.y<40&&coast(c.x,c.z)<40;m.visible=!!(m.parent&&(by||C.cityCameraSubmerged&&C.cityCameraSubmerged()));});
  }
  // sand, and what grows on it: meadows of weed in patches where light comes down, rubble, silt further out
  function bedPaint(col,x,z,y){
    const d=-y-.5;if(d<.8)return col;
    P0||={weed:new THREE.Color(0x3d4a2b),rubble:new THREE.Color(0x6a6558),silt:new THREE.Color(0x6c7468)};
    const w=F.meadowAt(x,z),r=noise(x+900,z-400,41);
    col.lerp(P0.weed,smooth((w-.5)/.14)*smooth((d-.8)/2.5)*(1-smooth((d-16)/16))*.78);
    col.lerp(P0.rubble,smooth((r-.62)/.14)*smooth((d-1.5)/4)*.6);
    return col.lerp(P0.silt,smooth((d-8)/34)*.75);
  }
  let P0=null;
  /* THE MESH OF THE SAND in one tile of the survey (20 x 20 squares from bx, bz; K20: the tile's own colours, 21 x 21, sixteen bits): only its squares with dunes.
     Twenty-eight bytes a point: position; normal (of sixteen bits: eight show as facets under a low sun); colour; aHor: how high the land
     stands toward the east and toward the west (tangent, 0..1; world/sand_look.js). A point on a brink is there twice, once with the light of
     the back and once with that of the slip face: an edge as sharp as a fold. */
  const V5=(i,j)=>{                                                                 // the dune at five-metre point (i, j)
    const o=RAW&&i>=DI0*4&&i<=DI1*4&&j>=DJ0*4&&j<=DJ1*4?(j-DJ0*4)*RAWW+i-DI0*4:-1;if(o>=0&&RAW[o]===RAW[o])return RAW[o];
    const y=surface(i*5,j*5,same);if(o>=0)RAW[o]=y;return y;};
  const mid=(a,b)=>{const i=floor(a),j=floor(b),u=a-i,v=b-j;return u?V5(i,j)*(1-u)+V5(i+1,j)*u:v?V5(i,j)*(1-v)+V5(i,j+1)*v:V5(i,j);},slope=(a,b,x,z)=>(mid(a+x,b+z)-mid(a-x,b-z))/10;
  const NOTE={d:0,c:0,lee:0,nx:0,nz:0,up:0,big:0},FAR=[2,4,7,11,16,23,33,47,66];
  // (and the ground beside them, three squares to the east and west: their shadows lie on it, and only this mesh knows of them)
  const sandy=(i,j)=>{for(let k=0;k<4;k++)if(cut(i+k,j)>=0||cut(i-k,j)>=0)return i>=DI0&&i<DI1&&j>=DJ0&&j<DJ1;return false;};
  const points=at=>POOL.subarray(at>>2,(at>>2)+SIZES[at&3]);
  function sandTile(bx,bz,K20,mat,lighting){
    const list=[];for(let j=0;j<20;j++)for(let i=0;i<20;i++)if(sandy(bx+i,bz+j))list.push(i,j);if(!list.length)return null;
    const at=new Map(),P=[],N=[],C4=[],Ho=[],I=[],b1=v=>v<0?0:v>1?255:Math.round(v*255),s2=v=>Math.round(v*32767);
    const point=(a,b,y,drop,lee)=>{                                                       // (a, b: five-metre steps in the tile; a point on a brink stands between two; lee: on its slip face)
      const edge=a%1||b%1,key=edge?1e6+(floor(b)*81+floor(a))*2+(a%1?1:0)+(lee?1e6:0):(b*81+a)*2+(drop?1:0);let n=at.get(key);if(n!==undefined)return n;n=P.length/3;at.set(key,n);
      const I5=bx*4+a,J5=bz*4+b,x=I5*5,z=J5*5;P.push(x,y-.01-(drop?.5:0),z);
      const i=min(19,floor(a/4)),j=min(19,floor(b/4));
      if(!lighting){
      let gx=edge?slope(I5,J5,1,0):(V5(I5+1,J5)-V5(I5-1,J5))/10,gz=edge?slope(I5,J5,0,1):(V5(I5,J5+1)-V5(I5,J5-1))/10,big=0,small=0;
      corners(bx+i,bz+j);{const u=(a-i*4)/4,v=(b-j*4)/4,q=k=>(K[k]*(1-u)+K[4+k]*u)*(1-v)+(K[8+k]*(1-u)+K[12+k]*u)*v;big=q(2);small=q(3);const Q=q(1);
        if((big>0||small>0)&&Q>.5){
          // (across a brink the slope between two points is neither side's: up to it the back's own, behind it that of sand at rest)
          D.height(x,z,big,small,NOTE);const c=NOTE.c*Q,d=edge?0:NOTE.d,slip=edge?lee:d>0;
          D.G.x=gx;D.G.z=gz;D.slope(NOTE,d,c,slip,5);gx=D.G.x;gz=D.G.z;}}
      const l=1/Math.hypot(gx,1,gz);N.push(s2(-gx*l),s2(l),s2(-gz*l),0);
      let e=0,w=0;const V=edge?mid:V5;for(let k=0;k<FAR.length;k++){const f=FAR[k];e=max(e,(V(I5+f,J5)-y)/(f*5));w=max(w,(V(I5-f,J5)-y)/(f*5));}
      Ho.push(b1(e),b1(w),0,0);
      }
      // (the colours of the survey, straight between its points)
      {const u=a/4-i,v=b/4-j,o=(j*21+i)*4;for(let k=0;k<4;k++)C4.push(b1(((K20[o+k]*(1-u)+K20[o+4+k]*u)*(1-v)+(K20[o+84+k]*(1-u)+K20[o+88+k]*u)*v)/65535));}
      return n;
    };
    for(let q=0;q<list.length;q+=2){
      const i=list[q],j=list[q+1],c=max(0,cut(bx+i,bz+j)),n=1<<c,s=4>>c,h=c?points(patch(bx+i,bz+j)):[vertex(bx+i,bz+j),vertex(bx+i+1,bz+j),vertex(bx+i,bz+j+1),vertex(bx+i+1,bz+j+1)],w=n+1,id=[];
      for(let b=0;b<=n;b++)for(let a=0;a<=n;a++)id.push(point(i*4+a*s,j*4+b*s,h[b*w+a]));
      for(let b=0;b<n;b++)for(let a=0;a<n;a++){
        const m=c>1&&h.length>25?parts(h,0,a,b):0;
        if(m){const T=X.T.slice(0,m*3),Y=X.H.slice(),U=X.X.slice(),Z=X.Y.slice(),A=i*4+a,B=j*4+b;
          for(let t=0;t<T.length;t+=3){let lee=false;for(let k=2;k>=0;k--)if(T[t+k]<4)lee=h[105+(b+(T[t+k]>>1))*5+a+(T[t+k]&1)]>0;
            for(let k=0;k<3;k++){const p=T[t+k];I.push(p<4?id[(b+(p>>1))*w+a+(p&1)]:point(p>5?A+(p-6):A+U[p],p>5?B+Z[p]:B+(p-4),Y[p],false,lee));}}
          continue;}
        const o=b*w+a,A=id[o],B=id[o+1],G=id[o+w],H=id[o+w+1];
        if(!c||h[o+1]+h[o+w]>h[o]+h[o+w+1])I.push(A,G,B,B,G,H);else I.push(A,G,H,A,H,B);}
      // (a finer side on a coarser one lies on its line, but not to the last bit: a hem behind it, or the sky shows through in single points)
      if(c)for(const [x,z,p,r] of [[0,-1,0,1],[0,1,2,3],[-1,0,0,2],[1,0,1,3]])if(cut(bx+i+x,bz+j+z)<c){
        const k=k=>[i*4+(k&1)*4,j*4+(k>>1)*4],y=k=>h[(k>>1)*n*w+(k&1)*n],a=k(p),b=k(r),A=point(a[0],a[1],y(p)),B=point(b[0],b[1],y(r)),G=point(a[0],a[1],y(p),1),H=point(b[0],b[1],y(r),1);I.push(A,B,G,B,H,G,A,G,B,B,G,H);}
    }
    const g=new THREE.BufferGeometry(),set=(k,T,L,n,norm)=>g.setAttribute(k,new THREE.BufferAttribute(new T(L),n,norm));
    if(lighting){
      if(lighting.length!==P.length/3*4)return sandTile(bx,bz,K20,mat,null);
      for(let i=0;i<lighting.length;i+=4){
        N.push(lighting[i],lighting[i+1],lighting[i+2],0);
        Ho.push(lighting[i+3]&255,lighting[i+3]>>>8&255,0,0);
      }
    }
    set("position",Float32Array,P,3,false);set("normal",Int16Array,N,4,true);set("color",Uint8Array,C4,4,true);set("aHor",Uint8Array,Ho,4,true);g.setIndex(I);
    const m=new THREE.Mesh(g,mat);m.receiveShadow=true;m.userData.terrain=true;m.name="Frontier land";return m;
  }
  // Frontier's old survey cache covers the mountains only. On the plains
  // a returning player still paid for the coast, climate, ground clearance,
  // albedo and dune seeds at every grid point. Reuse only those exact
  // samples. The split triangles and their lighting are cached separately.
  const LAND_X=-280,LAND_Z=-220,LAND_COLS=31,LAND_ROWS=20,TILE_COLOR=21*21*4;
  function lowlandKey(){
    const key=RANGE?.key;
    if(!key||!C.bakeGet||!C.bakePut||!C.bakeHash||!D||/^(0|off)$/.test(params.get("bake"))||typeof indexedDB==="undefined")return null;
    // RANGE.key already includes seed, terrain code and the mountain inputs.
    // The lowlands also depend on plot reservations, road cuts and shorelines.
    const versions=[];
    for(const t of document.getElementsByTagName("script")){
      const src=t.getAttribute("src")||"";
      if(src.includes("/frontier/")||/\/world\/(dunes|range_land|land_skin)\.js/.test(src))versions.push(src);
    }
    const reserved=F.reserved?.map(q=>[q.x,q.z,q.hx,q.hz,q.r,q.flat]);
    return key+"|lowland1|"+C.bakeHash([versions,!!F.landSkin,!!C.groundLinear,F.expanded,F.routes,F.plots.map(p=>[p.x,p.z]),reserved,F.cuts?.length]);
  }
  function readLowlands(key){
    if(!key)return null;
    const a=C.bakeGet("frontier-lowlands",key);
    if(!(a?.heights instanceof Float32Array&&a.heights.length===grid.length&&
      a.sand instanceof Float32Array&&a.sand.length===(DW+1)*(DH+1)*4&&
      a.paint instanceof Uint16Array&&a.paint.length===TILE_COLOR*LAND_COLS*LAND_ROWS))return null;
    grid.set(a.heights);
    return a;
  }
  // Keep the same split cells for collision and rendering. Only heights
  // and light survive a visit. Faces, positions and colours are rebuilt.
  function readDunes(key){
    const t=C.bakeGet("frontier-dunes",key);
    if(!(t?.cut instanceof Int8Array&&t.cut.length===CUT.length&&t.cells instanceof Uint16Array&&
      t.sizes instanceof Uint8Array&&t.sizes.length===t.cells.length&&t.data instanceof Float32Array))return null;
    let off=0;
    for(let i=0;i<t.sizes.length;i++){
      const n=t.sizes[i];
      if((n!==9&&n!==25&&n!==130)||t.cells[i]>=CUT.length)return null;
      off+=n;
    }
    if(off!==t.data.length)return null;
    CUT.set(t.cut);
    AT.fill(0);POOL=t.data;used=off;off=0;
    for(let i=0;i<t.sizes.length;i++){AT[t.cells[i]]=off<<2|SIZES.indexOf(t.sizes[i]);off+=t.sizes[i];}
    return t;
  }
  function keepDunes(key,t){
    const cells=new Uint16Array(AT.reduce((n,at)=>n+(at?1:0),0));
    for(let o=0,k=0;o<AT.length;o++)if(AT[o])cells[k++]=o;
    cells.sort((a,b)=>AT[a]-AT[b]);
    const sizes=Uint8Array.from(cells,o=>SIZES[AT[o]&3]),data=POOL.slice(0,used);
    C.bakePut("frontier-dunes",key,{...t,sizes,cells,data,cut:CUT.slice()});
  }
  function packLight(g){
    const normal=g.attributes.normal.array,horizon=g.attributes.aHor.array,out=normal.slice();
    for(let k=0;k<out.length;k+=4)out[k+3]=horizon[k]|horizon[k+1]<<8;
    return out;
  }
  const ground=C.steps(function*(A) {                                        // (a strip of land at a time)
    A.mapTerrain={shoreAt:coast,heightAt:F.height,colorAt:F.colorAt,bounds:{minX:-5500,maxX:6800,minZ:-4400,maxZ:3500}};
    C.registerCityGroundHeight(F.height);
    if(F.streetAt){F.streetClear();C.registerCityGroundHeight(F.streetAt,{name:"Frontier streets"});}       // (land.js: a town's own streets, six centimetres high)
    const surf=document.createElement("canvas");surf.width=surf.height=256;
    const ctx=surf.getContext("2d"),pix=ctx.createImageData(256,256);
    for(let i=0;i<65536;i++){
      const x=i%256,z=i>>8,t=196+43*seed(x,z)+14*noise(x,z,8);
      pix.data.set([t,t,t,255],i*4);
    }
    ctx.putImageData(pix,0,0);
    const tex=new THREE.CanvasTexture(surf);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    const mat=F.landSkin?F.landSkin({map:tex}):new THREE.MeshLambertMaterial({vertexColors:true,map:tex}),sandMat=F.landSkin?F.landSkin({},false,true):new THREE.MeshLambertMaterial({vertexColors:true});
    const key=lowlandKey();let cached=readLowlands(key);
    const duneKey=key&&key+"|dunes1",duneCache=duneKey&&readDunes(duneKey),lights=duneKey&&!duneCache?{}:null;
    let paintTiles=cached?.paint||(key?new Uint16Array(TILE_COLOR*LAND_COLS*LAND_ROWS):null);
    REC=cached?.sand||new Float32Array((DW+1)*(DH+1)*4).fill(NaN);
    RAW=duneCache?null:new Float32Array(RAWW*(DH*4+1)).fill(NaN);
    // Shade gullies and dune faces at the survey resolution. No grass meshes.
    const col=new THREE.Color();
    const ix=[],wet=C.waterCausticMaterial?C.waterCausticMaterial(mat):mat,have=new Set();                  // (wet: the same ground with the sun's moving light on it under water)
    for(let i=0;i<20;i++)for(let j=0;j<20;j++){const a=21*j+i;ix.push(a,a+21,a+1,a+1,a+21,a+22);}
    const ranged=!!(F.rangeLand&&C.renderer);
    for(let tx=0;tx<LAND_COLS;tx++){yield;for(let tz=0;tz<LAND_ROWS;tz++){
      const bx=LAND_X+tx*20,bz=LAND_Z+tz*20;
      if(coast(bx*step+200,bz*step+200)<-480)continue;
      yield;have.add(bx/20+","+bz/20);let under=false;
      if(ranged&&bx*step>=RX&&bz*step>=RZ&&bx*step<RX+RW&&bz*step<RZ+RD&&rugged((bx*step-RX)/PARCEL,(bz*step-RZ)/PARCEL))continue;                 // (range_land.js)
      const offset=(tx*LAND_ROWS+tz)*TILE_COLOR;
      const pos=new Float32Array(21*21*3),colors=new Uint16Array(TILE_COLOR),uv=new Float32Array(21*21*2);
      if(cached)colors.set(paintTiles.subarray(offset,offset+TILE_COLOR));
      for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
        const u=bx+i,v=bz+j,x=u*step,z=v*step,y=vertex(u,v),k=j*21+i;
        pos[k*3]=x;pos[k*3+1]=drawn(y);pos[k*3+2]=z;uv[k*2]=x/12;uv[k*2+1]=z/12;
        if(y<-1)under=true;
        if(cached)continue;
        const n=noise(x,z,185)*.62+noise(x,z,54)*.28+seed(u,v)*.1;
        // the relief terms off the survey grid itself (memo reads): slope and
        // sun on the face at one cell, concavity and landform slope at two
        let slope=0,face=.8,conc=0,hold=0;
        if(y>18){
          const gx=(vertex(u+1,v)-vertex(u-1,v))/(2*step),gz=(vertex(u,v+1)-vertex(u,v-1))/(2*step),nl=Math.hypot(gx,1,gz);
          slope=1-1/nl; face=max(0,(-gx*SUN[0]+SUN[1]-gz*SUN[2])/nl);
          const e2=vertex(u+2,v),w2=vertex(u-2,v),s2=vertex(u,v+2),n2=vertex(u,v-2);
          const k=((e2+w2+s2+n2)*.25-y)/(40*.055);
          conc=k/(1+abs(k));
          const g2=Math.hypot(e2-w2,s2-n2)/80;
          hold=1-1/Math.sqrt(1+g2*g2);
        }
        paint(col,x,z,y,n,slope,conc,hold,face,!!F.landSkin);
        // a little relief in the paint for the far view (the real sun lights
        // the rest): the mottle's own value swing, the hollows a shade darker
        col.multiplyScalar(.9+.16*n-.1*max(0,conc));
        // DISPLAY COLOUR -> ALBEDO. ColorManagement is off in this build
        // (tools/three/entry.js), so a display hex handed to the lights is
        // taken as linear reflectance: 0x4a4946 granite reflected 29% and the
        // range rendered pastel. Gang City's ground and the alpine skin decode
        // through the same CBZ.groundLinear; the old paint here darkened by
        // hand instead (x0.45-0.73, x0.55-1.2) and the hues stayed neon.
        if(y<-1){WHITE=0;bedPaint(col,x,z,y);}
        if(C.groundLinear)C.groundLinear(col,col);
        colors[k*4]=65535*min(1,col.r);colors[k*4+1]=65535*min(1,col.g);colors[k*4+2]=65535*min(1,col.b);
        colors[k*4+3]=65535*(1-WHITE);
      }
      if(!cached&&paintTiles)paintTiles.set(colors,offset);
      const g=new THREE.BufferGeometry();
      g.setAttribute("position",new THREE.BufferAttribute(pos,3));g.setAttribute("uv",new THREE.BufferAttribute(uv,2));g.setAttribute("color",new THREE.BufferAttribute(colors,4,true));
      // (what has dunes in it is a mesh of its own, over the same points)
      const id=tx*LAND_ROWS+tz,light=duneCache?.[id];
      const dunes=D?sandTile(bx,bz,colors,sandMat,light instanceof Int16Array?light:null):null;let own=ix;
      if(lights&&dunes)lights[id]=packLight(dunes.geometry);
      if(dunes){A.root.add(dunes);own=[];for(let i=0;i<20;i++)for(let j=0;j<20;j++)if(!sandy(bx+i,bz+j)){const a=21*j+i;own.push(a,a+21,a+1,a+1,a+21,a+22);}yield;}
      if(!own.length)continue;
      g.setIndex(own);
      const edge=duneCache?.["edge"+id];
      if(dunes&&edge instanceof Float32Array&&edge.length===pos.length)g.setAttribute("normal",new THREE.BufferAttribute(edge,3));
      else{
      g.computeVertexNormals();
      if(dunes){                                                               // (and along the line between the two the light is one)
        const nn=g.attributes.normal;for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){const u=bx+i,v=bz+j;if(!(sandy(u,v)||sandy(u-1,v)||sandy(u,v-1)||sandy(u-1,v-1)))continue;
          const gx=(V5(u*4+1,v*4)-V5(u*4-1,v*4))/10,gz=(V5(u*4,v*4+1)-V5(u*4,v*4-1))/10,l=1/Math.hypot(gx,1,gz);nn.setXYZ(j*21+i,-gx*l,l,-gz*l);}
      }
      if(lights&&dunes)lights["edge"+id]=g.attributes.normal.array.slice();
      }
      const mesh=new THREE.Mesh(g,under?wet:mat);mesh.receiveShadow=true;mesh.userData.terrain=true;mesh.name="Frontier land";A.root.add(mesh);
    }}
    if(lights)keepDunes(duneKey,lights);
    if(key&&!cached)C.bakePut("frontier-lowlands",key,{heights:grid.slice(),sand:REC,paint:paintTiles});
    REC=RAW=cached=paintTiles=null;if(used<POOL.length)POOL=POOL.slice(0,used);
    yield;deep(A,wet,have);if(ranged){if(G5.h&&!G5.snow){kept=0;DONE.fill(0);}for(let r=0;r<PZ;r++)for(let p=0;p<PX;p++)rugged(p,r);keep();}
    // (the ground of the range between its trees and under its snow: the lowland's own at the foot, then grass, heath, stony ground)
    G5.lightKey=key&&RANGE.fine?key+"|light2|"+RANGE.fine:null;
    if(ranged)yield* F.rangeLand(A,{map:tex},(c,x,z,y)=>{
      const n=noise(x,z,185)*.62+noise(x,z,54)*.28+seed(floor(x/step),floor(z/step))*.1;paint(c,x,z,min(y,18),n,0,0,0,.8,true);
      const k=smooth((y-16)/46),lies=WHITE*(1-smooth((y-20)/50));if(k>0){PAL.hill||=[0x5d683b,0x6d6547,0x7a7261].map(h=>new THREE.Color(h));c.lerp(PAL.sc.copy(PAL.hill[0]).lerp(PAL.hill[1],smooth((y-95-100*n)/110)).lerp(PAL.hill[2],smooth((y-215-90*n)/130)).lerp(PAL.dry,.35*northOf(x,z)),k);}
      c.multiplyScalar(.9+.16*n);return lies;
    });
    // (its pictures hold the snow, the loose stone and the water now: only the heights are asked for again. Laid a second time, it is surveyed again)
    if(ranged)G5.snow=G5.scree=G5.flow=null;
    if(RANGE)RANGE.done();
    yield;
    // (the ground's own colour under them, so the sand runs up into the rock without a line)
    F.mesas?.(A,{map:tex},(c,x,z,y)=>{const n=noise(x,z,185)*.62+noise(x,z,54)*.28+seed(floor(x/step),floor(z/step))*.1;paint(c,x,z,y,n,0,0,0,.8,true);c.multiplyScalar(.9+.16*n);if(C.groundLinear)C.groundLinear(c,c);});
    for(const [name,biome,minX,maxX,minZ,maxZ] of [
      ["Frostback Range","snow",-3690,3690,-4050,-2010],["Amber Desert","desert",1400,3690,-2010,3060],
      ["High Meadow","forest",-3690,1400,-2010,3060]])
      C.registerCityRegion(A,{name,biome,country:"republic",minX,maxX,minZ,maxZ});
    for(const [x,z,w,h] of F.islands)C.registerCityRegion(A,{name:"Outer Isles",biome:"beach",country:"republic",kind:"circle",cx:x,cz:z,r:min(w,h)});
    F.nationLand?.(A);                                                                    // (behind the crossing: nation.js)
  });
  F.prepare=function(A){
    F.arena=A;if(F.pavements)F.pavements(A);                                                       // (a stroll stays in its town: town_walks.js)
    for(const k of ["shopLots","homeLots","abandonedLots","elevatorLots","fireEscapeLots"])A[k] ||= [];
    // Gang City's landmasses are not here, but THE ROADS are the same builder's, and the deck answers for its own height (highways.js registers it once,
    // when its file loads). It was thrown out with the rest: whoever stood on a highway stood nine centimetres in the asphalt.
    {const L=C._cityGroundHeightProviders,k=L.filter(r=>r&&r.meta&&r.meta.name==="Highway decks");L.length=0;L.push(...k);}
    const legacy=C._landmassBuilders.slice();
    C._landmassBuilders.length=0;
    // wraps: the builder this record runs, so a far plan follows a reused builder (city/metro.js builtPlans)
    function add(name,fn){
      C._landmassBuilders.push({order:C._landmassBuilders.length,bootKey:"lm:frontier-"+name+".js",wraps:fn,fn:C.steps(function*(city,whole){                              // (a build that can stop: config.js)
        const start=performance.now(),cols=C.colliders.length,n=city.root.children.length;
        yield* C.stepped(fn,null,[city,whole]);
        F.costs.push({name,ms:Math.round(performance.now()-start),colliders:C.colliders.length-cols,roots:city.root.children.length-n});
      })});
    }
    // Only reuse builders with an explicit role in the new survey.
    function reuse(names){
      for(const b of legacy.filter(b=>b.bootKey && names.includes(b.bootKey.slice(3))).sort((a,b)=>a.order-b.order))
        add(b.bootKey.slice(3),b.fn);
    }
    reuse(["roadrules.js","waterfield.js","highways.js"]);
    add("range",C.steps(F.rangeSteps));                                                               // (carved before anything is laid on it)
    add("ground",ground);
    if(F.lands)add("lands",C.steps(F.lands.steps));                                                     // (whose ground it is, once there is ground: lands.js)
    if(level>=1)add("roads",F.roads);
    if(level>=2){
      add("towns",F.settlements);
      add("motels",F.lodgings);
      add("crew houses",F.crewHouses);
      if(F.seatsStand)add("seats",F.seatsStand);
      if(F.borderStands)add("borders",F.borderStands);
      for(const b of legacy)if(b.bootKey==="lm:precinct_site.js")add("precinct",b.fn);
    }
    if(level>=2&&F.coursesStand)add("race courses",F.coursesStand);                                         // (racing.js)
    if(level>=2&&F.airfieldsStand)add("airports",F.airfieldsStand);                                      // (airports.js)
    if(level>=3)add("estates",F.estates);
    if(level>=4){
      add("wildlife",F.wildlife);
      for(const b of legacy)if(b.bootKey==="lm:dogs.js")add("dogs",b.fn);
    }
    if(level>=5)for(const b of legacy)if(/^lm:island_military\.js/.test(b.bootKey))add("fort",b.fn);
    if(level>=5&&F.farBases)add("far bases",F.farBases);                                               // (both forts as one sees them from afar: far_bases.js)
    if(level>=5&&F.goldStand)add("houses with no name",F.goldStand);                                  // (one in every country: goldhouse.js)
    if(level>=5&&F.fortAdarBuild)add("fort adar",F.fortAdarBuild);                                    // (the other army's: fort_adar.js)
    if(level>=5)reuse(["strategic.js","militants.js"]);                    // (militants.js: the camps on F.reserved's camp plots)
    if(level>=6)for(const b of legacy)if(/^lm:govcomplex\.js/.test(b.bootKey))add("government",b.fn);
    if(level>=1) for(const b of legacy)if(b.bootKey==="lm:highways.js#2")add("highway decks",b.fn);
    if(level>=2)add("venues",a=>C.games?._claimAndMount(a));
    if(level>=2)reuse(["approach.js","bank.js","fitout.js","fitout_gang.js","giglife.js","storegoods.js","cityground.js"]);
    if(level>=4)reuse(["wildlife_tame.js"]);
    reuse(["roadrules.js#2","waterfield.js#2"]);
    if(level>=2)add("ferry signs",a=>F.boatSigns&&F.boatSigns(a));
    if(level>=7)add("town landmarks",F.landmarks);
    add("finish",F.finish);
    if(level>=2&&F.marinaStand)add("marinas",F.marinaStand);                                           // (its boards need F.sign: finish)
    if(level>=2&&F.planWoodsSteps)add("town woods",C.steps(F.planWoodsSteps));                        // (trees.js: where they will stand)
    // (after everything that stands: a board stands where nothing else does, city/highwayboards.js)
    if(level>=2)for(const b of legacy)if(String(b.bootKey||"").startsWith("lm:highwayboards.js"))add("billboards"+(b.order<0?" away":""),b.fn);
    if(level>=2&&F.farWoodsSteps)add("far woods",C.steps(F.farWoodsSteps));                          // (trees.js: every town's, to the end of the air)
    if(F.farRoadsSteps)add("far roads",C.steps(F.farRoadsSteps));                                       // (when everything that is laid is planned)
  };
})(window.CBZ);

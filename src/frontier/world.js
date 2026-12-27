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
  let WAYS=null,waysKey="",waysBusy=false;
  const ease=u=>u*u*u*(u*(u*6-15)+10),TIGHT=1150,GRID=4;
  function ways(){
    const key=F.routes.length+"|"+(F.reserved||[]).length+"|"+F.plots.length;
    if(WAYS&&waysKey===key||waysBusy)return WAYS||(WAYS=F.routes.map(line));
    waysBusy=true;waysKey=key;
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
    if(abs(x)>3650)for(const [a,b,w,h] of F.islands){
      const dx=(x-a)/w,dz=(z-b)/h;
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
  F.climate=(x,z)=>{
    const w=noise(x+3100,z-900,1350)-.5,q=noise(x-700,z+2300,560)-.5,f=noise(x+77,z-41,190)-.5,sea=1-smooth(coast(x,z)/520);
    CLIM.e=x+(z-560)*.17+760*w+430*q+120*f-260*sea-150*smooth(1-abs(z+1650)/700);
    const crest=z+2380+310*sin(x/770)+180*cos(x/350),in_=smooth((x+3500)/900)*smooth((3300-x)/900);
    CLIM.s=mix(z,crest-2050,in_*.72)+330*q+130*f+190*sea*(z>-3300?1:.2);
    // (a town was drawn for one weather: it keeps it to its last house)
    for(let i=0;i<F.places.length;i++){const p=F.places[i],d=Math.hypot(x-p[1],z-p[2]);if(d<760){const k=1-smooth((d-360)/400);CLIM.e=mix(CLIM.e,p[1]+(i===11?700:i===16?0:0),k);CLIM.s=mix(CLIM.s,p[2],k);}}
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
  function clearance(x,z) {
    let dist=F.roadGap(x,z);
    // (a town with streets of its own keeps the hills at its back doors: towns.js)
    F.places.forEach(([,u,v],i)=>{if(max(abs(x-u),abs(z-v))-(F.townSpan?F.townSpan(i):420)<dist){if(!i||!F.hasLayout?.(i))dist=min(dist,max(abs(x-u),abs(z-v))-180);if(F.hasLayout?.(i))dist=min(dist,F.townReach(i,x,z,dist));}});
    for(const [u,v] of Object.values(F.government))dist=min(dist,max(abs(x-u)-175,abs(z-v)-190));
    for(const p of F.plots)dist=min(dist,max(abs(x-p.x),abs(z-p.z))-40);
    // (ground kept for a camp or a base is level in its middle, the dunes left standing round it: places.js F.reserved)
    for(const q of F.reserved||[])if(q.flat)dist=min(dist,q.hx?max(abs(x-q.x)-q.hx,abs(z-q.z)-q.hz)-13:Math.hypot(x-q.x,z-q.z)-q.flat+11);                      // (24 m past it: the heights between two points of the grid are a slope)
    if(F.vaneReach)dist=min(dist,F.vaneReach(x,z));
    if(F.viewReach)dist=min(dist,F.viewReach(x,z));                                                               // (the open meadow before the White House: first_hour.js)
    if(F.rennerReach)dist=min(dist,F.rennerReach(x,z)+6);                                                          // (the cove: estate_south.js)
    for(const m of F.motels||(F.motels=F.motelSites()))dist=min(dist,max(abs(x-m.x),abs(z-m.z))-30);
    for(const c of F.crewLots||(F.crewLots=F.crewSites()))dist=min(dist,max(abs(x-c.x),abs(z-c.z))-24);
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
  const elevation=(x,z)=>cutInto(x,z,country(x,z));
  function cutInto(x,z,h){
    let q=F.pisteAt?F.pisteAt(x,z):null;                 // (a ski run cut into it: towns.js; a road: estate_south.js F.cutRoad)
    if(!q&&F.cuts)for(let k=0;k<F.cuts.length&&!q;k++)q=F.cuts[k](x,z);return q?mix(h,q.y,q.k):h;
  }
  F.country=(x,z)=>country(x,z);
  // (THE BOTTOM OF THE SEA: metres of water at d metres off the coast. One law with city/waterfield.js, city/swim.js and the sea's
  //  own picture of the depths, city/world.js: it lay at fourteen metres everywhere, and a diver swam through it)
  const seaDepth=d=>min(1.1*d,1.1+.075*d,62);
  // (a mesa has a mesh of its own, finer than this survey: the land goes under it. mesas.js; F.bare: as if it were not there)
  function country(x,z) {const h=bare(x,z);return F.mesaGround?F.mesaGround(x,z,h):h;}
  F.bare=(x,z)=>bare(x,z);
  function bare(x,z) {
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
    const dune=4+19*Math.pow(.5+.5*cos(x/47+z/95+2*noise(x,z,190)),2)+14*noise(x,z,320);
    const hills=4+30*noise(x,z,480)+5*noise(x,z,110);
    return hill+k*mix(hills,dune,smooth((F.climate(x,z).e-1050)/600));
  }
  /* THE FROSTBACK RANGE. It was noise times a hump, a point every 20 m: lumps with creases, no crest that joins two summits, no
     valley that leads out. It is carved now (world/mountain_carve.js) out of a block that rises along the range's line and is
     held down at every road, town, lot and shore: those are the mouths of its valleys. What is said here is where it rises and
     where its rock is hard; crests, gullies, bowls and scree follow from that.
       HORNS   [x, z, how much, how wide]  the summits: harder rock, lifted faster
       F.rangeSteps()  works it out (a builder of its own, before the ground); whoever asks sooner has it done at once
       F.range()       the range: .at(x, z, out) -> out.h, .rock, .scree, .flow                                             */
  const RX=-3600,RZ=-4000,RW=6800,RD=3200,HORNS=[[-1500,-1830,1,330],[-1090,-2060,.75,260],[-655,-2255,.95,300],[-700,-1690,.8,280],[-1990,-2330,.7,280],[-1850,-1560,.5,240],
    [520,-2300,.8,260],[900,-1990,.9,300],[1480,-2130,.8,280],[1960,-2290,.85,300],[720,-3330,.5,240],[1330,-3380,.55,240],[1760,-3420,.4,220]];
  const horn=(x,z)=>{let m=0;for(const [a,b,s,r] of HORNS){const d=((x-a)*(x-a)+(z-b)*(z-b))/(r*r);if(d<2.5){const v=s*Math.exp(-d*1.6);m+=v-m*v;}}return m;};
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
  /* THE LAND COVER, ONE function for the ground mesh (below) and the full map
     (systems/fullmap.js reads A.mapTerrain.colorAt).

     OWNER 2026-12-21: "the mountains look dumb from far away; the mountains
     in the real game have much more realistic colors". They were a white
     blanket: everything north of Juniper lerped to snow, rock was a flat
     blue-grey from 80 m up and full snow from ~280 m, and the strata call
     handed back its rock colour IN PLACE OF the ground (its return value, how
     much rock shows, was dropped), so forest, rock and snow were one mush.
     The palette was neon besides: lime grass, orange dunes.

     Now Gang City's own grammar (city/biome_snow.js, the Greater Mercy Range;
     city/continent.js for the lowland), on the survey's relief:
       lowland   olive meadow mottled with dark forest, dry grass east, the
                 Amber dunes, and in the north a winter floor: open ground
                 under snow, the conifer stands dark through it
       flanks    forest to a treeline (~150-260 m), bare alpine ground above
       rock      granite strata where the slope is steep enough to scour
       snow      a real cover: the line drops in the gullies and rises on sunlit
                 faces, steep ground and the convex ribs shed it, so a summit
                 reads as white couloirs between dark rock, not a plaster cap
     paint() takes the relief terms (slope, concavity, landform slope, sun
     on the face); the mesh reads them off its own vertex grid, the map off
     F.height. Both colours are display sRGB values. */
  let PAL=null;
  const SUN=(()=>{const l=Math.hypot(-.36,.83,.43);return [-.36/l,.83/l,.43/l];})();
  const _bare={v:0};let WHITE=0;
  function paint(col,x,z,y,n,slope,conc,hold,face,raw){       // raw: no rock and no snow line, the land skin (land.js) puts those on per pixel
    const P=PAL||(PAL={forest:new THREE.Color(0x3a4930),meadow:new THREE.Color(0x60703e),dry:new THREE.Color(0x8b7b53),
      dune:new THREE.Color(0xc8a874),beach:new THREE.Color(0xc4b08a),conifer:new THREE.Color(0x26332a),
      winter:new THREE.Color(0xd7dde1),winterShade:new THREE.Color(0xb9c5cd),
      granite:new THREE.Color(0x4a4946),graniteDark:new THREE.Color(0x1e2326),alpine:new THREE.Color(0x5a5349),
      scree:new THREE.Color(0x6d6659),snow:new THREE.Color(0xf4f6f8),coldSnow:new THREE.Color(0xd2dde2),
      shadeSnow:new THREE.Color(0xbac9d0),rc:new THREE.Color(),sc:new THREE.Color()});
    const cl=F.climate(x,z),east=cl.e,north=smooth((-cl.s-1730+230*n)/590);
    // lowland: forest in the hollows of the mottle, meadow on the open ground
    col.copy(P.forest).lerp(P.meadow,smooth((n-.22)/.5));
    const sand=1-F.greenIsle(x,z);                                              // (Port Dawn lies off the desert, and rain falls on it)
    col.lerp(P.dry,smooth((east-1150+240*n)/460)*.85*sand);
    col.lerp(P.dune,smooth((east-1650)/380)*(.55+.45*n)*sand);
    // the winter floor: snow on the open ground, the stands dark through it. (raw: it is put on per pixel, land.js; what is painted is
    // the ground under it, and WHITE says how much of it lies there)
    WHITE=0;
    if(north>0){
      const stand=smooth((.58-n)/.34);
      if(raw){WHITE=north*(1-.45*stand);col.lerp(P.sc.copy(P.dry).lerp(P.conifer,.45+.5*stand),.62*north);}
      else{P.sc.copy(P.winter).lerp(P.winterShade,.35-.35*n).lerp(P.conifer,stand*.72);col.lerp(P.sc,north);}
    }
    // the ground a town has worn round itself (towns.js `earth`: slag, trodden snow)
    const own=F.earthAt?F.earthAt(x,z):null;
    if(own){const k=own.k*(.82+.3*n);col.lerp(P.sc.setHex(own.hex).multiplyScalar(.9+.22*n),k);WHITE*=1-min(1,k);}
    // the mountain: flank, treeline, rock, snow
    const m=smooth((y-18)/50);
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
    return col.lerp(P.beach,1-smooth(coast(x,z)/70));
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
  const grid=new Float32Array(HW*(2*HJ+1)).fill(NaN);
  function vertex(i,j){
    if(i<-HI||i>HI||j<-HJ||j>HJ)return elevation(i*step,j*step);
    const k=(j+HJ)*HW+i+HI;
    if(grid[k]!==grid[k]){
      const x=i*step-RX,z=j*step-RZ;
      grid[k]=x>=0&&z>=0&&x<=RW&&z<=RD&&rugged(min(PX-1,floor(x/PARCEL)),min(PZ-1,floor(z/PARCEL)))?G5.h[z/FINE*NX+x/FINE]:elevation(i*step,j*step);
    }
    return grid[k];
  }
  /* THE MOUNTAIN IS SURVEYED EVERY FIVE METRES. Twenty cannot hold an arete or a gully. Where the range stands, in parcels of 400 m,
     there is a field of its own: what one stands on and what is drawn near by (range_land.js) are these same points.
       F.rangeField   { x0, z0, w, d, parcel, fine, nx, nz     the ground it covers, its points
                        h, snow                                a height and the snow lying there (0..255), every point
                        scree, flow                            loose stone, the water that comes down (0..255), every second one
                        rugged(p, r) }                         is parcel p, r a mountain? (surveys it if nobody has)            */
  const PARCEL=400,FINE=5,FN=PARCEL/FINE,PX=RW/PARCEL,PZ=RD/PARCEL,NX=PX*FN+1,NZ=PZ*FN+1,HX=NX+1>>1,HZ=NZ+1>>1,DONE=new Uint8Array(PX*PZ);
  const G5=F.rangeField={x0:RX,z0:RZ,w:RW,d:RD,parcel:PARCEL,fine:FINE,nx:NX,nz:NZ,hx:HX,hz:HZ,px:PX,pz:PZ,h:null,snow:null,scree:null,flow:null,rugged};
  const plain=(p,r)=>p<0||r<0||p>=PX||r>=PZ||!C.mtnCarve||F.range().high(RX+(p+.5)*PARCEL,RZ+(r+.5)*PARCEL,PARCEL/2+45)<.3;
  // (kept from one visit to the next with the range it was made of: core/bakecache.js)
  let kept=0;const keep=()=>{
    const R=F.range();if(!R||!R.key)return;
    if(!kept){kept=1;const q=[R.key];for(const i of F.skiTowns||[]){const S=F.skiRun(i);q.push(C.bakeHash([S.pts,S.y,S.half]));}R.fine=q.join("|");
      const got=C.bakeGet("frontier-survey",R.fine);if(got&&got.h&&got.h.length===NX*NZ&&got.done.length===DONE.length){kept=2;for(const k of ["h","snow","scree","flow"])G5[k]=got[k];DONE.set(got.done);}}
    else if(kept===1&&DONE.every(v=>v)){kept=2;C.bakePut("frontier-survey",R.fine,{h:G5.h,snow:G5.snow,scree:G5.scree,flow:G5.flow,done:DONE});}
  };
  function rugged(p,r){const n=r*PX+p;if(!kept&&C.mtnCarve)keep();if(!DONE[n])DONE[n]=plain(p,r)?1:(survey(p,r),2);return DONE[n]===2;}
  function survey(p,r){
    if(!G5.h){G5.h=new Float32Array(NX*NZ);G5.snow=new Uint8Array(NX*NZ);G5.scree=new Uint8Array(HX*HZ);G5.flow=new Uint8Array(HX*HZ);}
    const R=F.range(),x0=RX+p*PARCEL,z0=RZ+r*PARCEL,n=PARCEL/step,q=step/FINE,m=n+1,L=new Float32Array(m*m),K=new Float32Array(m*m),N=new Float32Array(m*m),H=G5.h;let cut=false;
    for(let j=-1;j<=m;j++)for(let i=-1;i<=m;i++){                                                             // (a point past its edges: two parcels must agree on a cut that touches one of them)
      const x=x0+i*step,z=z0+j*step;if(!cut)cut=!!(F.pisteAt&&F.pisteAt(x,z))||!!(F.cuts&&F.cuts.some(c=>c(x,z)));
      if(i<0||j<0||i>n||j>n)continue;const edge=coast(x,z),k=j*m+i;if(edge<0){L[k]=-.48-seaDepth(-edge);continue;}
      L[k]=low(x,z,edge);K[k]=smooth((farAt(x/step,z/step)-35)/60)*smooth(edge/100);N[k]=northOf(x,z);
    }
    const k0=r*FN*NX+p*FN,side=[plain(p-1,r),plain(p+1,r),plain(p,r-1),plain(p,r+1)];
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
  F.height=function(x,z){
    if(abs(x)>7000||abs(z)>4800)return 0;
    const top=F.mesaHeight?F.mesaHeight(x,z):0;
    if(x>=RX&&z>=RZ&&x<RX+RW&&z<RZ+RD&&rugged(floor((x-RX)/PARCEL),floor((z-RZ)/PARCEL))){
      const X=(x-RX)/FINE,Z=(z-RZ)/FINE,i=min(NX-2,floor(X)),j=min(NZ-2,floor(Z)),u=X-i,v=Z-j,H=G5.h,k=j*NX+i,a=H[k],b=H[k+1],c=H[k+NX],d=H[k+NX+1];
      return max(0,top,u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v));
    }
    x/=step;z/=step;
    const i=floor(x),j=floor(z),u=x-i,v=z-j,a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
    return max(0,top,u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v));
  };
  F.meadowAt=(x,z)=>noise(x,z,64)*.7+noise(x,z,23)*.3;                                                  // (where weed grows: the paint here, the blades city/sea_life.js)
  // the drawn bottom under a point of the sea (F.height is the ground one stands on: never under zero)
  F.bedY=function(x,z){
    x/=step;z/=step;const i=floor(x),j=floor(z),u=x-i,v=z-j,a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
    return -.045+(u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v));
  };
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
    const mat=F.landSkin?F.landSkin({map:tex}):new THREE.MeshLambertMaterial({vertexColors:true,map:tex});
    // Shade gullies and dune faces at the survey resolution. No grass meshes.
    const col=new THREE.Color();
    const ix=[],wet=C.waterCausticMaterial?C.waterCausticMaterial(mat):mat,have=new Set();                  // (wet: the same ground with the sun's moving light on it under water)
    for(let i=0;i<20;i++)for(let j=0;j<20;j++){const a=21*j+i;ix.push(a,a+21,a+1,a+1,a+21,a+22);}
    const drawn=!!(F.rangeLand&&C.renderer);
    for(let bx=-280;bx<340;bx+=20){yield;for(let bz=-220;bz<180;bz+=20){
      if(coast(bx*step+200,bz*step+200)<-480)continue;
      yield;have.add(bx/20+","+bz/20);let under=false;
      if(drawn&&bx*step>=RX&&bz*step>=RZ&&bx*step<RX+RW&&bz*step<RZ+RD&&rugged((bx*step-RX)/PARCEL,(bz*step-RZ)/PARCEL))continue;                 // (range_land.js)
      const pos=[],colors=new Uint16Array(1764),uv=[];
      for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
        const u=bx+i,v=bz+j,x=u*step,z=v*step,y=vertex(u,v);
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
        if(y<-1){under=true;WHITE=0;bedPaint(col,x,z,y);}
        if(C.groundLinear)C.groundLinear(col,col);
        pos.push(x,y-.045,z);colors.set([65535*min(1,col.r),65535*min(1,col.g),65535*min(1,col.b),65535*(1-WHITE)],(j*21+i)*4);uv.push(x/12,z/12);        // (a fourth: how bare it is of snow)
      }
      const g=new THREE.BufferGeometry();
      for(const [k,p,n] of [["position",pos,3],["uv",uv,2]])g.setAttribute(k,new THREE.Float32BufferAttribute(p,n));g.setAttribute("color",new THREE.BufferAttribute(colors,4,true));
      g.setIndex(ix);g.computeVertexNormals();
      const mesh=new THREE.Mesh(g,under?wet:mat);mesh.receiveShadow=true;mesh.userData.terrain=true;mesh.name="Frontier land";A.root.add(mesh);
    }}
    yield;deep(A,wet,have);if(drawn){for(let r=0;r<PZ;r++)for(let p=0;p<PX;p++)rugged(p,r);keep();}
    // (the ground of the range between its trees and under its snow: the lowland's own at the foot, then grass, heath, stony ground)
    if(drawn)yield* F.rangeLand(A,{map:tex},(c,x,z,y)=>{
      const n=noise(x,z,185)*.62+noise(x,z,54)*.28+seed(floor(x/step),floor(z/step))*.1;paint(c,x,z,min(y,18),n,0,0,0,.8,true);
      const k=smooth((y-16)/46),lies=WHITE*(1-smooth((y-20)/50));if(k>0){PAL.hill||=[0x5d683b,0x6d6547,0x7a7261].map(h=>new THREE.Color(h));c.lerp(PAL.sc.copy(PAL.hill[0]).lerp(PAL.hill[1],smooth((y-95-100*n)/110)).lerp(PAL.hill[2],smooth((y-215-90*n)/130)).lerp(PAL.dry,.35*northOf(x,z)),k);}
      c.multiplyScalar(.9+.16*n);return lies;
    });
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
    if(level>=2&&F.farWoodsSteps)add("far woods",C.steps(F.farWoodsSteps));                          // (trees.js: every town's, to the end of the air)
    if(F.farRoadsSteps)add("far roads",C.steps(F.farRoadsSteps));                                       // (when everything that is laid is planned)
  };
})(window.CBZ);

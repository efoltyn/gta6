/* Frontier's airports: four fields that airliners fly between all day, each in a country of its own.

   JUNIPER, between the capital and Rivergate; COPPER BEND, in the southern desert; SOUTHPORT, by the west road; PORT DAWN, on its
   island, a short field between the sea and the city. Each is a real
   field off city/airport_kit.js (runway, taxiway, stands, lights, tower, a terminal one walks through), raised from the few
   numbers below when somebody comes near, and there from the start as a record: systems/airline.js flies between the records.
   Airliners in rounds of three, stand to stand and round again; stands and hours are worked out by
   tools/airline-timetable.mjs so that nobody meets anybody (run it again when a field or a line is added here).

     F.airports            [{ id, spec, ap, rect }]      F.airportAt(x, z) the one whose ground this is
     F.airportAdd(q)       another one, before the world is made: { id, name, city, code, x, z, yaw, link, wind }
     F.airfieldsStand(A)   world.js calls it once
   The ground is kept level by F.reserved, the road in is one of F.routes, the picture from afar is far_bases.js F.farPlans.
   LOAD: after places.js and town_bases.js, before squares.js.                                                               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved||!F.routes)return;
  // grass: what grows on the land round it (without it: the green of the other world's lawns, a square of it in the sage)
  // yaw: the terminal looks to local +z. PI north, PI/2 east, -PI/2 west. link: where along the kerb the road comes in; road: to where
  const Q=[
    {id:"air-juniper",name:"Juniper International",city:"Juniper",code:"JNP",x:-600,z:-230,yaw:Math.PI,link:-100,road:-700,hub:true,grass:0x4a4c33},
    {id:"air-copper",name:"Copper Bend Airport",city:"Copper Bend",code:"CPB",x:1550,z:2445,yaw:Math.PI,link:0,road:1900,grass:0xa8875a,wind:1},
    {id:"air-southport",name:"Southport Airport",city:"Southport",code:"SPT",x:-1870,z:1338,yaw:-Math.PI/2,link:-48,road:-2400,wind:1,grass:0x4a4c33},
  ];
  const EX={x0:-535,x1:535,z0:-92,z1:322},LIVERY=[0x2d5fb0,0xb33636,0x1f7a4d,0xc78a1f],L=F.airports=[],COUNT=8;
  if(F.places[16])Q.push({id:"air-dawn",name:"Port Dawn Airport",city:"Port Dawn",code:"PDN",x:6075,z:-1385,yaw:0,link:-180,wind:0,short:true});
  const W=(q,lx,lz)=>{const c=Math.cos(q.yaw),s=Math.sin(q.yaw);return{x:q.x+lx*c+lz*s,z:q.z-lx*s+lz*c};};
  // ---------------------------------------------------------------- a field, in its own metres: the runway along x, the terminal at +z
  const spec=q=>({
    id:q.id,name:q.name,subtitle:"Airport",code:q.code,city:q.city,hub:!!q.hub,biome:"airport",x:q.x,z:q.z,yaw:q.yaw,grass:q.grass,
    runway:{len:900,w:45},taxiZ:95,taxiX0:-430,taxiX1:430,conns:[-420,0,420],extent:EX,kerbZ:262,kerbRoad:false,
    terminal:{x0:-90,x1:90,z0:210,z1:250,levels:1,islands:3,canopy:8,name:q.name,gateDoors:[19.6,31.6,43.6,55.6]},
    stands:[-72,-24,24,72].map((lx,i)=>({id:q.code+"-"+(i+1),num:String(i+1),lx})),parked:[],
    jets:[{lx:140,lz:160,heading:-Math.PI/2+.15},{lx:170,lz:172,heading:-Math.PI/2-.2}],
    aprons:[{x0:-130,z0:106.5,x1:195,z1:210}],
    paved:[{x0:-200,z0:106.5,x1:-140,z1:138,color:0x3c3f44},{x0:-290,z0:106.5,x1:-225,z1:140,color:0x8f8d87},{x0:-370,z0:106.5,x1:-310,z1:150,color:0x8f8d87},{x0:-480,z0:200,x1:-90,z1:207,color:0x3c3f44},{x0:-338,z0:181.8,x1:-316,z1:200,color:0x3c3f44},
      {x0:-150,z0:268,x1:150,z1:316,color:0x45484c},{x0:-120,z0:256,x1:120,z1:268,color:0x45484c},{x0:-92,z0:250,x1:92,z1:256,color:0xa9a7a0}],
    tower:{lx:-122,lz:232,H:24},
    fence:{runs:[[-528,-88,528,-88],[-528,-88,-528,200],[528,-88,528,200],[-528,212,-90.3,212],[90.3,212,528,212],[-528,200,-528,212],[528,200,528,212]],center:{x:0,z:60}},
    paint(P){const w=0xe6e9ec,x0=q.link-13,x1=q.link+13,rows=[[-150,x0],[x1,150]];for(let x=-146;x<146;x+=2.6)if(x<x0||x>x1)for(const z of [274,289,297,312])P.rect(x,z,.12,5,w);for(const [a,b] of rows)for(const z of [281.5,304.5])P.line([[a,z],[b,z]],.12,w,[3,3]);P.line([[-120,256.6],[120,256.6]],.15,w);for(let k=0;k<3;k++)P.rect(0,259+k*.9,4,.45,w);},
    dressing:{hangars:[{lx:-258,lz:162,yaw:Math.PI,w:44,d:38,h:15,type:"arch",open:.5,aircraft:"turboprop"}],sheds:[{lx:-340,lz:168,yaw:Math.PI,w:50,d:28,h:9,airside:3,docks:4}],
      fuel:{lx:-440,lz:165,yaw:0,tanks:[[-11,-2,7,10],[11,-2,7,10]],bund:{x0:-21,z0:-12,x1:21,z1:10}},fire:{lx:-170,lz:150,yaw:Math.PI,bays:3},rental:{lx:118,lz:296,w:30,d:12,yaw:Math.PI/2},
      asr:{lx:330,lz:175,h:18},radome:{lx:400,lz:182,h:14},ils:{end:0,locDist:50,gsOffset:40,gsSide:-1},
      masts:[[-102,152],[-34,152],[34,152],[102,152],[-120,292],[-42,292],[42,292],[120,292]],windsocks:[[-250,55,.9],[250,55,.9]]},
  });
  /* THE SAME FIELD FROM AFAR (far_bases.js draws it): the paving, the markings one sees from a thousand feet, the houses. Its middle is
     local (0, 115). */
  const farPlan=q=>{
    const o=115,p=[],b=[],R=(kind,x0,z0,x1,z1)=>p.push({kind,x0,z0:z0-o,x1,z1:z1-o});
    R("runway",-510,-22.5,510,22.5);R("taxi",-430,83.5,430,106.5);for(const c of [-420,0,420])R("taxi",c-11.5,22.5,c+11.5,83.5);R("apron",-130,106.5,195,210);R("road",-480,200,-90,207);R("apron",-290,106.5,-225,140);R("apron",-370,106.5,-310,150);R("road",-200,106.5,-140,138);R("lot",-150,268,150,316);R("lot",-120,256,120,268);R("concrete",-92,250,92,256);R("road",q.link-11,275,q.link+11,322);
    for(let x=-400;x<400;x+=50)R("mark",x,-.45,x+30,.45);for(const s of [-1,1]){for(let i=-4;i<=4;i++)if(i){const a=s*444,c=s*414;R("mark",Math.min(a,c),i*4.4-1.1,Math.max(a,c),i*4.4+1.1);}for(const k of [-1,1]){const a=s*270,c=s*225;R("mark",Math.min(a,c),k*9-3,Math.max(a,c),k*9+3);}}
    b.push({kind:"terminal",x:0,z:230-o,w:186,d:52},{kind:"tower",x:-122,z:232-o,h:24},{kind:"hangarside",x:-258,z:162-o,w:44,d:38,h:15},{kind:"flat",x:-340,z:168-o,w:50,d:28,h:9},{kind:"flat",x:-170,z:150-o,w:26,d:20,h:6});
    return{hx:535,hz:207,taxiway:{z:-207},pave:p,build:b};
  };
  /* THE SHORT FIELD: seven hundred metres of runway along the north shore, the taxiway close by it, stands no deeper than the
     aeroplanes that come, and the terminal west of the President's garden, at the end of the town's Airport Road. */
  const SHORT={x0:-372,x1:372,z0:-32,z1:216},LAWN=[[-372,-32,372,139],[-305,139,-70,216]];
  const shortSpec=q=>({
    id:q.id,name:q.name,subtitle:"Airport",code:q.code,city:q.city,biome:"airport",x:q.x,z:q.z,yaw:q.yaw,size:"narrowbody",ground:LAWN,
    runway:{len:700,w:30},blast:0,strip:30,papi:-1,taxiZ:54,taxiX0:-340,taxiX1:340,conns:[-325,0,325],extent:SHORT,kerbZ:184,kerbRoad:false,
    terminal:{x0:-270,x1:-90,z0:132,z1:172,levels:1,islands:3,canopy:8,name:q.name,gateDoors:[-160.4,-148.4,-136.4,-124.4]},
    stands:[-252,-204,-156,-108].map((lx,i)=>({id:q.code+"-"+(i+1),num:String(i+1),lx})),parked:[],
    jets:[{lx:-5,lz:104,heading:-Math.PI/2+.15},{lx:26,lz:110,heading:-Math.PI/2-.2}],
    aprons:[{x0:-306,z0:65.5,x1:48,z1:132}],paved:[{x0:66,z0:65.5,x1:120,z1:98,color:0x8f8d87},{x0:150,z0:65.5,x1:186,z1:98,color:0x3c3f44},
      {x0:-300,z0:178,x1:-72,z1:190,color:0x45484c},{x0:-272,z0:172,x1:-88,z1:178,color:0xa9a7a0},{x0:-300,z0:190,x1:-72,z1:214,color:0x45484c}],
    tower:{lx:-60,lz:126,H:20},
    fence:{runs:[[-368,-29,368,-29],[-368,-29,-368,136],[368,-29,368,136],[-368,136,-270.3,136],[-89.7,136,368,136]],center:{x:0,z:50}},
    noSpawn:(()=>{const a=W(q,-372,-32),b=W(q,372,130);return[{minX:a.x,maxX:b.x,minZ:a.z,maxZ:b.z,label:q.id+"-airside"}];})(),
    paint(P){const w=0xe6e9ec;for(let x=-297;x<-74;x+=2.6)if(Math.abs(x-q.link)>7)for(const z of [193,211])P.rect(x,z,.12,5,w);P.line([[-298,202],[-74,202]],.12,w,[3,3]);P.line([[-298,178.6],[-74,178.6]],.15,w);for(let k=0;k<3;k++)P.rect(q.link,181+k*.9,4,.45,w);},
    dressing:{hangars:[{lx:93,lz:117,yaw:Math.PI,w:44,d:36,h:14,type:"arch",open:.5,aircraft:"turboprop"}],sheds:[],fuel:{lx:250,lz:112,yaw:0,tanks:[[-11,-2,7,9],[11,-2,7,9]],bund:{x0:-21,z0:-12,x1:21,z1:10}},
      fire:{lx:168,lz:110,yaw:Math.PI,bays:3},masts:[[-282,122],[-180,122],[-78,122],[-290,202],[-80,202]],windsocks:[[-200,30,.9],[200,30,.9]]},
  });
  const farShort=q=>{
    const o=92,p=[],b=[],R=(kind,x0,z0,x1,z1)=>p.push({kind,x0,z0:z0-o,x1,z1:z1-o});
    R("runway",-350,-15,350,15);R("taxi",-340,42.5,340,65.5);for(const c of [-325,0,325])R("taxi",c-11.5,15,c+11.5,42.5);R("apron",-306,65.5,48,132);R("apron",66,65.5,120,98);R("road",150,65.5,186,98);R("concrete",-272,172,-88,178);R("lot",-300,178,-72,214);
    for(let x=-255;x<240;x+=50)R("mark",x,-.45,x+30,.45);for(const s of [-1,1])for(let i=-3;i<=3;i++)if(i){const a=s*344,c=s*314;R("mark",Math.min(a,c),i*3.8-.9,Math.max(a,c),i*3.8+.9);}
    b.push({kind:"terminal",x:-180,z:152-o,w:186,d:52},{kind:"tower",x:-60,z:126-o,h:20},{kind:"hangarside",x:93,z:117-o,w:44,d:36,h:14},{kind:"flat",x:168,z:110-o,w:26,d:20,h:6});
    return{hx:372,hz:124,taxiway:{z:-124},pave:p,build:b,within:LAWN.map(([x0,z0,x1,z1])=>({x0,z0:z0-o,x1,z1:z1-o}))};
  };
  // which way the lines go round, and where each stands (tools/airline-timetable.mjs: SOLVED)
  const AB=()=>L.map(a=>a.id);
  // (the island's rounds are its own: there, and by two of the three back)
  const ISLE=[[3,0,1],[3,2,0],[3,1,2],[3,0,2]];
  const LINES=()=>{const I=AB(),n=Math.min(3,I.length),o=[],m=I.length>3?ISLE.length:0;for(let i=0;i<COUNT+m;i++){const loop=i<COUNT?[]:ISLE[i-COUNT].map(k=>I[k]);for(let k=0;k<n&&i<COUNT;k++)loop.push(I[((i%2?-1:1)*k+i+3*n)%n]);o.push({id:"line"+(i+1),livery:LIVERY[i%4],loop,stands:loop.map((_,k)=>(SOLVED&&SOLVED.stands[i]||[])[k]??(i+k)%4),phase:SOLVED?SOLVED.phase[i]:null});}return o;};
  const SOLVED={"period":1680,"phase":[828,1264,588,308,222,502,1574,922,854,1182,42,338],"stands":[[0,3,3],[1,3,1],[3,0,1],[2,3,0],[3,2,1],[0,3,1],[0,1,1],[2,2,1],[3,3,2],[1,0,3],[0,3,3],[0,2,2]]};/*@SOLVED@*/
  const plan=(q,early)=>{
    if(q.short){
      // (two pieces of level ground: the field, and what lies about the terminal. The road in is the town's own)
      const c=W(q,0,92);for(const [x0,z0,x1,z1] of LAWN){const m=W(q,(x0+x1)/2,(z0+z1)/2),hx=(x1-x0)/2,hz=(z1-z0)/2;F.reserved.push({id:q.id,kind:"airport",name:q.name,x:m.x,z:m.z,r:Math.hypot(hx,hz),hx,hz,flat:1});}
      L.push({id:q.id,q,spec:shortSpec(q),ap:null,rect:{minX:c.x-372,maxX:c.x+372,minZ:c.z-124,maxZ:c.z+124}});
      (F.farPlans||(F.farPlans=[])).push({id:q.id,X:c.x,Z:c.z,yaw:q.yaw,ex:372,ez:124,P:farShort(q),dirt:0x5e6b3a});return;
    }
    const s=spec(q),c=W(q,0,115),turned=Math.abs(Math.sin(q.yaw))>.5,hx=turned?207:535,hz=turned?535:207,k=W(q,q.link,275);
    F.reserved.push({id:q.id,kind:"airport",name:q.name,x:c.x,z:c.z,r:Math.hypot(hx,hz),hx,hz,flat:1});
    F.routes.push(turned?[Math.min(k.x,q.road),k.z,Math.max(k.x,q.road),k.z]:[k.x,Math.min(k.z,q.road),k.x,Math.max(k.z,q.road)]);
    L.push({id:q.id,q,spec:s,ap:null,rect:{minX:c.x-hx,maxX:c.x+hx,minZ:c.z-hz,maxZ:c.z+hz}});
    (F.farPlans||(F.farPlans=[])).push({id:q.id,X:c.x,Z:c.z,yaw:q.yaw,ex:hx,ez:hz,P:farPlan(q),dirt:q.grass||0x5e6b3a});
  };
  F.airportAdd=q=>{plan(q);};
  for(const q of Q)plan(q);
  F.airportAt=(x,z,pad)=>L.find(a=>x>a.rect.minX-(pad||0)&&x<a.rect.maxX+(pad||0)&&z>a.rect.minZ-(pad||0)&&z<a.rect.maxZ+(pad||0))||null;
  // the highest ground within r of there: what a flight has to clear
  const ground=(x,z,r)=>{let h=F.height(x,z);if(r)for(let i=0;i<8;i++){const a=i*Math.PI/4;h=Math.max(h,F.height(x+Math.cos(a)*r*.7,z+Math.sin(a)*r*.7));}return h;};
  F.airlineNet=()=>({lines:LINES(),wind:Object.fromEntries(L.map(a=>[a.id,a.q.wind||0])),ground,closed:(a,b)=>!!F.atWar&&!!F.lands&&F.atWar(F.lands.at(a.x,a.z),F.lands.at(b.x,b.z)),      // (two countries at war: no flights)
    cruise:620,climb:Math.tan(.16),climbMax:Math.tan(.26),gs:Math.tan(.061),gsMax:Math.tan(.1),desc:Math.tan(.09),descMax:Math.tan(.13),fafAlt:170,ifLeg:1700,moc:13,depLeg:1300,cruiseSeg:400,
    vClimb:80,vTerm:84,vCruise:96,vFaf:66,vApp:56,bank:28,ahead:7,taxi:12,stand:190,fare:60,farePerM:.05,period:SOLVED&&SOLVED.period});
  const records=()=>{for(const a of L){a.spec.rec=C.airfieldRecord(a.spec);a.ap=a.spec.rec.ap;a.ap.busy=true;}C.airlineNet=F.airlineNet();};
  F.airportRecords=records;
  F.airfieldsStand=C.steps(function*(A){
    if(!C.airfieldRecord||!C.buildAirfield)return;records();C.airfieldDressAsRaised?.(A);if(C.airline)try{yield* C.airline.bootSteps(A);}catch(e){console.error("[airline]",e);}
    for(const a of L){
      const up=function*(){const ap=yield* C.stepped(C.buildAirfield,C,[A,a.spec]);yield;if(!ap)return;if(C.airsideField)yield* C.stepped(C.airsideField,C,[A,ap]);(C.fortsWhole||(C.fortsWhole={}))[a.id]=ap.group;};
      // (the name says what it is to core/citystream.js: from the air a field is begun at 1800 m, and has its seconds to be made in)
      if(!C.slice)yield* up();else C.sliceAt({...a.rect},()=>{const it=up();while(!it.next().done);},{name:"airfield "+a.id,defer:true,see:false,gen:up});
      if(a.q.short){yield;continue;}
      const t=W(a.q,a.q.link,275),n=a.q.road,h=!(Math.abs(Math.sin(a.q.yaw))>.5);
      // the board at the turning, for both ways along the highway
      if(F.sign)for(const s of [-1,1])h?F.sign(A,t.x+s*60,n+(s>0?-15:15),s>0?Math.PI/2:-Math.PI/2,()=>"Airport",()=>a.q.city.toUpperCase()):F.sign(A,n+(s>0?15:-15),t.z+s*60,s>0?0:Math.PI,()=>"Airport",()=>a.q.city.toUpperCase());
      yield;
    }
  });
})(window.CBZ);

/* Frontier's airports: three fields that airliners fly between all day.

   JUNIPER, between the capital and Rivergate; COPPER BEND, in the southern desert; SOUTHPORT, by the west road. Each is a real
   field off city/airport_kit.js (runway, taxiway, stands, lights, tower, a terminal one walks through), raised from the few
   numbers below when somebody comes near, and there from the start as a record: systems/airline.js flies between the records.
   Ten airliners, three stands-to-stand legs each and round again; stands and hours are worked out by
   tools/airline-timetable.mjs so that nobody meets anybody (run it again when a field or a line is added here).

     F.airports            [{ id, spec, ap, rect }]      F.airportAt(x, z) the one whose ground this is
     F.airportAdd(q)       another one, before the world is made: { id, name, city, code, x, z, yaw, link, wind }
     F.airfieldsStand(A)   world.js calls it once
   The ground is kept level by F.reserved, the road in is one of F.routes, the picture from afar is far_bases.js F.farPlans.
   LOAD: after places.js and town_bases.js, before squares.js.                                                               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved||!F.routes)return;
  // yaw: the terminal looks to local +z. PI north, PI/2 east, -PI/2 west. link: where along the kerb the road comes in; road: to where
  const Q=[
    {id:"air-juniper",name:"Juniper International",city:"Juniper",code:"JNP",x:-600,z:-230,yaw:Math.PI,link:-100,road:-700,hub:true},
    {id:"air-copper",name:"Copper Bend Airport",city:"Copper Bend",code:"CPB",x:1550,z:2445,yaw:Math.PI,link:0,road:1900,grass:0xa8875a,wind:1},
    {id:"air-southport",name:"Southport Airport",city:"Southport",code:"SPT",x:-1870,z:1338,yaw:-Math.PI/2,link:-48,road:-2400,wind:1},
  ];
  const EX={x0:-535,x1:535,z0:-92,z1:322},LIVERY=[0x2d5fb0,0xb33636,0x1f7a4d,0xc78a1f],L=F.airports=[],COUNT=10;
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
  // which way the lines go round, and where each stands (tools/airline-timetable.mjs: SOLVED)
  const AB=()=>L.map(a=>a.id);
  const LINES=()=>{const I=AB(),n=I.length,o=[];for(let i=0;i<COUNT;i++){const loop=[];for(let k=0;k<n;k++)loop.push(I[((i%2?-1:1)*k+i+3*n)%n]);o.push({id:"line"+(i+1),livery:LIVERY[i%4],loop,stands:loop.map((_,k)=>(SOLVED&&SOLVED.stands[i]||[])[k]??(i+k)%4),phase:SOLVED?SOLVED.phase[i]:null});}return o;};
  const SOLVED={"period":1630,"phase":[888,1296,1558,626,480,52,348,202,864,938],"stands":[[0,1,3],[3,3,1],[3,3,3],[0,0,0],[3,3,2],[2,1,0],[0,2,0],[3,1,2],[0,3,1],[3,1,2]]};/*@SOLVED@*/
  const plan=(q,early)=>{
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
  F.airlineNet=()=>({lines:LINES(),wind:Object.fromEntries(L.map(a=>[a.id,a.q.wind||0])),ground,cruise:620,climb:Math.tan(.16),climbMax:Math.tan(.26),gs:Math.tan(.061),gsMax:Math.tan(.1),desc:Math.tan(.09),descMax:Math.tan(.13),fafAlt:170,ifLeg:1700,moc:13,depLeg:1300,cruiseSeg:400,
    vClimb:80,vTerm:84,vCruise:96,vFaf:66,vApp:56,bank:28,ahead:7,taxi:12,stand:190,fare:60,farePerM:.05,period:SOLVED&&SOLVED.period});
  const records=()=>{for(const a of L){a.spec.rec=C.airfieldRecord(a.spec);a.ap=a.spec.rec.ap;a.ap.busy=true;}C.airlineNet=F.airlineNet();};
  F.airportRecords=records;
  F.airfieldsStand=C.steps(function*(A){
    if(!C.airfieldRecord||!C.buildAirfield)return;records();C.airfieldDressAsRaised?.(A);if(C.airline)try{yield* C.airline.bootSteps(A);}catch(e){console.error("[airline]",e);}
    for(const a of L){
      const up=function*(){const ap=yield* C.stepped(C.buildAirfield,C,[A,a.spec]);yield;if(!ap)return;if(C.airsideField)C.airsideField(A,ap);(C.fortsWhole||(C.fortsWhole={}))[a.id]=ap.group;};
      if(!C.slice)yield* up();else C.sliceAt({...a.rect},()=>{const it=up();while(!it.next().done);},{name:"airport "+a.id,defer:true,see:false,gen:up});
      const t=W(a.q,a.q.link,275),n=a.q.road,h=!(Math.abs(Math.sin(a.q.yaw))>.5);
      // the board at the turning, for both ways along the highway
      if(F.sign)for(const s of [-1,1])h?F.sign(A,t.x+s*60,n+(s>0?-15:15),s>0?Math.PI/2:-Math.PI/2,()=>"Airport",()=>a.q.city.toUpperCase()):F.sign(A,n+(s>0?15:-15),t.z+s*60,s>0?0:Math.PI,()=>"Airport",()=>a.q.city.toUpperCase());
      yield;
    }
  });
})(window.CBZ);

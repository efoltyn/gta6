/* A WHITE HOUSE IN EVERY TOWN. Whoever rules a country sits somewhere: a small white house by the highway with a porch and its
   flag; when there is money in it a proper one, two floors behind a railing; in the end one with a colonnade, a basin and lamps
   along the walk. Juniper has the White House itself (capital.js).

   The ground for the largest of the three is kept from the beginning (F.reserved), so nothing has to give way when it grows. How
   big it is, realm.js says (F.realm.size(i, "house")): the parcel asks at the moment it is raised. When that changes, the house is
   built again while nobody looks at it (CBZ.streamAgain); from far away it is what every shell is out there (city/metro.js).

   In all three the same thing is straight ahead: the front door, the hall, one more door, and behind it the desk of whoever rules.
   He puts money into the walls or into the barracks there, and his clerk tells him how the country stands.

     F.seats[i]            { i, x, z, nx, nz, lot, job, desk }   the seat of town i (none for Juniper)
     F.seatFront(i)        { x, z, face } before its porch: where a mayor stands by day (chair.js)
     F.seatsStand(A)       builds them; places.js calls it once                                                              */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||!F.realm)return;
  const HW=30,HD=26,EDGE=6,FRONT=-1,WHITE=0xf1ece1,hyp=Math.hypot,g=C.game||{};                                 // half its ground; from there to the asphalt; the front wall, the same for all three
  const AT=[null,[2443,-782,-1,0],[43,-2960,-1,0],[-2357,-760,-1,0],[60,1943,0,-1],[4862,1857,0,1],[-2357,-2822,-1,0],[2443,1840,-1,0],[2262,-2943,0,1],[1260,-2857,0,-1],[2357,540,1,0],[1068,1943,0,-1],[-2357,1840,-1,0],[-2443,662,1,0],[-98,557,0,1],[-1120,-2857,0,-1],[6060,-1192,0,1]];
  const SIZE=[null,{w:12,d:11,st:1,fh:3.6,pole:8.5},{w:20,d:15,st:2,fh:3.8,pole:11},{w:34,d:17,st:2,fh:4.2,pole:14}];
  // each town builds in its own way, at every size: [style, what the grammar is told (city/facades/), what grows by the door, roof seen from afar]
  const TOWN=[null,
    ["hacienda",{design:"territorial",body:0xcdb48c},"agave","flat"],["chalet",{design:"chalet"},"fir","gable"],["grandvictorian",{design:"shingle"},"hydrangea","hip"],["georgian",{design:"federal",body:0xe4e4de},"hydrangea","hip"],
    ["plantation",{climate:"island",body:0xe6cf8c,shut:0x2f6a70},"palm","hip"],["chalet",{design:"farm"},"fir","gable"],["hacienda",{design:"pueblo"},"agave","flat"],["grandvictorian",{design:"romanesque"},"box","hip"],
    ["grandvictorian",{design:"queenanne",body:0x5f7466,upCol:0x8a4a38,trim:0xdccfae,accent:0x4a2420},"box","hip"],["greekrev",{body:0xd8b04e,wall:0xd8b04e,shut:0x2f4a38},"sunflower","hip"],["georgian",{design:"empire"},"box","hip"],["plantation",{climate:"river",body:0xe3ddcd},"magnolia","hip"],
    ["georgian",{design:"georgian"},"apple","hip"],["georgian",{design:"italianate",body:0xb98d6a},"box","hip"],["chalet",{design:"lodge"},"fir","gable"],["romanvilla",{design:"belvedere",stucco:0xe6dfd0,shut:0x3a6a86,roof:0xb5673f},"cypress","hip"]];
  const S=F.seats=AT.map((q,i)=>q&&F.places[i]?{i,x:q[0],z:q[1],nx:q[2],nz:q[3],ry:Math.atan2(q[2],q[3]),lot:null,job:null,desk:null}:null);
  for(const s of S)if(s&&F.reserved)F.reserved.push({id:"seat-"+s.i,kind:"seat",name:"The house of "+F.realm.short(s.i),x:s.x,z:s.z,r:42,flat:42});
  // the ground each of them has inside its railing: nothing of the town's is set down there (the lot in the plan is the house alone, and
  // Rivergate's fountain stood in the governor's wall)
  F.seatGrounds=()=>S.filter(Boolean).map(s=>({x0:s.x-(s.nx?HD:HW),x1:s.x+(s.nx?HD:HW),z0:s.z-(s.nx?HW:HD),z1:s.z+(s.nx?HW:HD)}));
  // from its own ground (x to the right of whoever comes out, z towards the road) to the world
  const W=(s,x,z)=>{const c=Math.round(Math.cos(s.ry)),n=Math.round(Math.sin(s.ry));return{x:s.x+x*c+z*n,z:s.z-x*n+z*c};};
  F.seatFront=i=>{const s=S[i];return s?Object.assign(W(s,1.9,FRONT+7.6),{face:s.ry}):null;};

  // ================================================================ the rooms (city/house_plan.js lot.ownPlan). d: in from the front wall, t: along it from the door
  const small=(plan,X)=>{
    const f=plan.F,h=X.PW/2,fl=plan.floors[0],D=(c,w,label)=>({c,w:w||X.DOOR_W,h:X.DOOR_H,door:true,hinge:1,side:1,label}),a=X.snap(plan.wins,["lo","hi"],4.3,3.7,5.1,[0]),HALL=1.75;fl.ceil=fl.y+3.05;fl.ceilH=3.05;plan.g={hLo:-HALL,hHi:HALL,fD:a};
    const R=(t,...v)=>X.room(plan,0,t,...v),hall=R("hall",0,a-h,-HALL,HALL),clerk=R("clerk",0,a-h,f.tLo,-HALL-X.PW),wait=R("waiting",0,a-h,HALL+X.PW,f.tHi),desk=R("chairroom",a+h,f.D,f.tLo,f.tHi,{floor:["parquet",0xffffff,1.1]}),m=a*.5;
    hall.doors.push({wall:"back",a:0,w:1.2},{wall:"lo",a:m,w:X.DOOR_W},{wall:"hi",a:m,w:X.DOOR_W});clerk.doors.push({wall:"hi",a:m,w:X.DOOR_W,leaf:true});wait.doors.push({wall:"lo",a:m,w:X.DOOR_W,leaf:true});desk.doors.push({wall:"front",a:0,w:1.2,leaf:true});
    fl.walls.push({across:true,at:a,from:f.tLo,to:f.tHi,gaps:[D(0,1.2,"the office")]},{across:false,at:-HALL-h,from:0,to:a-h,gaps:[D(m,0,"the clerk")]},{across:false,at:HALL+h,from:0,to:a-h,gaps:[D(m,0,"the waiting room")]});return true;
  };
  /* two floors: a band of rooms to the front, a passage, a band to the back, the stair in the hall (as in the house in the cove, estate_south.js) */
  /* keep: where these walls will meet the outer ones, for the grammar to set no window there (city/facades/estate_house.js) */
  const HALL=3.86,big=(cells,fh)=>{
    const ends=b=>[HALL,-HALL].concat(...cells.map(c=>c[b].slice(0,-1).filter(q=>q[0]&&Math.abs(q[1])<16&&Math.abs(q[1]+HALL)>.2).map(q=>[q[1],-q[1]]))),a=(Math.round(fh/.172)-1)*.265+1.15;
    return Object.assign(bands(cells),{keep:{f:ends("front"),b:ends("back").slice(2),side:[a,a+2.05]}});};
  const bands=cells=>(plan,X)=>{
    const f=plan.F,h=X.PW/2,D=f.D;if(plan.st!==2||!F.roomBands)return false;const all=[0,1],n=Math.round((plan.tops[1]-plan.tops[0])/.172),gg=.265,run=(n-1)*gg+.85+h,a=X.snap(plan.wins,["lo","hi"],run,run-.2,run+.6,all),b=X.snap(plan.wins,["lo","hi"],a+1.95,a+1.7,a+2.7,all),c0=a+h,c1=b-h,dT=a-h,lane=[HALL-1.66,HALL];
    plan.floors.forEach(fl=>{const y=Math.min(3.3,plan.tops[1]-plan.tops[0]-.3);fl.ceil=fl.y+y;fl.ceilH=y;});plan.g={hLo:-HALL,hHi:HALL,fD:dT,c0,c1,b0:b+h,lane,dS:dT-(n-1)*gg};if(plan.g.dS<.6)return false;
    for(const k of all){
      const fl=plan.floors[k],fr={d0:0,d1:a-h,door:"back",gaps:[],cells:cells[k].front},bk={d0:b+h,d1:D,door:"front",gaps:[],cells:cells[k].back},i=fr.cells.findIndex(q=>q[0]===null),left=Object.assign({},fr,{cells:fr.cells.slice(0,i),gaps:[]}),right=Object.assign({},fr,{cells:fr.cells.slice(i+1),gaps:[]});
      const half=(R,t0,t1)=>{const o=[f.tLo,f.tHi];f.tLo=t0;f.tHi=t1;F.roomBands(plan,X,k,[R]);f.tLo=o[0];f.tHi=o[1];for(const r of fl.rooms){r.ext.lo=r.t0<f.tLo+.01;r.ext.hi=r.t1>f.tHi-.01;}};
      half(left,f.tLo,-HALL-X.PW);half(right,HALL+X.PW,f.tHi);F.roomBands(plan,X,k,[bk]);
      X.room(plan,k,k?"landing":"hall",0,c1,-HALL,HALL,{cor:{d0:c0,d1:c1,t0:f.tLo,t1:f.tHi},floor:k?null:["marble",0xf4efe6,.6]});
      fl.walls.push({across:true,at:a,from:f.tLo,to:-HALL-X.PW,gaps:left.gaps},{across:true,at:a,from:HALL+X.PW,to:f.tHi,gaps:right.gaps},{across:true,at:b,from:f.tLo,to:f.tHi,gaps:bk.gaps});for(const s of [-1,1])fl.walls.push({across:false,at:s*(HALL+h),from:0,to:a+h,gaps:[]});
    }
    plan.s=-1;plan.stair={lane,inner:lane[0],wall:lane[1],open:-1,dS:dT-(n-1)*gg,dT,g:gg,n,flights:[{k:0,y0:plan.tops[0],y1:plan.tops[1],rise:(plan.tops[1]-plan.tops[0])/n}]};return true;
  };
  small.keep={f:[1.83,-1.83],side:[4.35]};
  const L=(label,o)=>Object.assign({label},o||{}),OFF={label:"the office",w:1.3,r:{floor:["parquet",0xffffff,1.1]}};
  const PLAN=[null,small,
    big([{front:[["clerk",-HALL-.08,L("the clerk")],[null,HALL+.08],["waiting",10,L("the waiting room")]],back:[["cabinet",-4.3,L("the cabinet room")],["chairroom",4.3,OFF],["wc",7,L("the washroom")],["store",10,L("the archive")]]},
      {front:[["bed",-HALL-.08,L("the guest room")],[null,HALL+.08],["bath",10,L("the bathroom")]],back:[["bed",-3.4,L("the room")],["master",10,L("the bedroom")]]}],3.8),
    big([{front:[["staffroom",-10.4,L("the staff")],["clerk",-HALL-.08,L("the clerk")],[null,HALL+.08],["waiting",10.6,L("the waiting room")],["store",17,L("the archive")]],back:[["dining16",-5.1,L("the dining room",{w:1.3})],["chairroom",5.1,OFF],["cabinet",12.6,L("the cabinet room")],["wc",17,L("the washroom")]]},
      {front:[["bed",-10.4,L("the guest room")],["bath",-HALL-.08,L("the bathroom")],[null,HALL+.08],["bed",11.6,L("the guest room")],["bath",17,L("the bathroom")]],back:[["bed",-6.4,L("the room")],["master",4.4,L("the bedroom")],["wardrobe",9.4,L("the dressing room")],["bed",17,L("the room")]]}],4.2)];

  // ================================================================ what stands in them (city/fitout_house.js: only while you are at the house)
  const R=C.houseRooms=C.houseRooms||{},OAK=0x5b3a22,BRASS=0xb08d3c,PAPER=0xece4d2,mid=r=>({d:(r.d0+r.d1)/2,t:(r.t0+r.t1)/2}),furn=(k,n,d,t,dd,dt,o)=>{const p=k.F.P(d,t);return k.B.furn(n,p.x,p.z,k.F.yaw(dd,dt),o||{});},keep=(r,d,t,hd,ht)=>r._keep.push({d0:d-hd,d1:d+hd,t0:t-ht,t1:t+ht}),over=(k,d,t,o)=>{const p=k.F.P(d,t);k.B.light(p.x,p.z,Object.assign({kind:"pendant",drop:.7,r:5.6,i:.66,shade:0x2b2e33},o||{}));},people=(k,r,tag,q)=>{const l=k.plan.lot;if(l&&l.people)l.people(k,r,tag,q);};
  const COL=i=>{const f=F.realm.LAND[i].flag;return parseInt((f?f.colors.find(c=>c!=="#f4f1e8")||f.colors[0]:"#1b2a5a").slice(1),16);};
  R.chairroom=(r,k)=>{
    const c=mid(r),d=r.d1-1.75,W0=Math.min(5.4,r.t1-r.t0-1.4);k.rug(c.d+.2,c.t,Math.min(5,r.d1-r.d0-1),W0,0x1f2f4a);k.rug(c.d+.2,c.t,Math.min(4.6,r.d1-r.d0-1.4),W0-.4,0x7d2f34);
    const p=furn(k,"bossDesk",d,c.t,-1,0,{len:2.3,tone:k.tone}),s=p&&p.seats&&p.seats[0];keep(r,d,c.t,1.6,1.7);const y=k.fy+.78,q=k.F.P(d,c.t);people(k,r,"desk",{x:q.x,z:q.z,face:k.F.yaw(-1,0),seat:s&&s.rec});
    k.hb(d-.1,y+.02,c.t-.6,.3,.045,.42,0x5a1f1c);k.hb(d-.1,y+.05,c.t-.6,.26,.02,.38,PAPER);k.hb(d-.15,y+.012,c.t+.1,.5,.012,.7,0x2f4a3c);{const u=k.F.P(d-.1,c.t+.8);k.B.lamp(u.x,u.z,y+.3,{r:3.4,i:.55});}k.hb(d-.32,y+.03,c.t+.35,.12,.05,.3,BRASS);
    keep(r,d-1.6,c.t,.6,1.3);
    // the sixteen of them on the wall, each in its own colour; the highways between
    let mw="";const hang=w=>{const wn=k.winsOn?k.winsOn(r,w):[],side=w==="lo"||w==="hi",e0=side?r.d0:r.t0,e1=side?r.d1:r.t1,m=(e0+e1)/2;for(const a of [m,e0+1.6,e1-1.6])if(!wn.some(v=>v.a1>a-1.25&&v.a0<a+1.25)&&!(r.doors||[]).some(v=>v.wall===w&&Math.abs(v.a-a)<1.9))return a;return null;};
    for(const w of ["lo","hi","front"]){const a=hang(w);if(a==null)continue;mw=w;const Y=k.fy+1.72,u=v=>(v-1300)/7900*2.3,v=z=>-(z+500)/5200*1.35;k.rw(r,w,a,Y,.02,2.5,1.6,.04,OAK);k.rw(r,w,a,Y,.042,2.36,1.46,.006,0xd9cfae);for(const [x0,z0,x1,z1] of F.routes||[])k.rw(r,w,a+u((x0+x1)/2),Y+v((z0+z1)/2),.046,Math.max(.014,Math.abs(u(x1)-u(x0))),Math.max(.014,Math.abs(v(z1)-v(z0))),.004,0x8a6a4a);
      F.places.forEach((q,i)=>{k.rw(r,w,a+u(q[1]),Y+v(q[2]),.05,.13,.13,.006,0xf4f1e8);k.rw(r,w,a+u(q[1]),Y+v(q[2]),.055,.1,.1,.006,COL(i));});break;}
    let b=null;for(const w of ["front","hi","lo"])if(w!==mw&&(b=k.put(r,w,w==="front"?r.t0+1.3:null,1.7,.34,.5,{noWin:true,tall:2.3})))break;if(b)k.bookcase(r,b,1.7,2.3);over(k,c.d,c.t,{kind:"dome",r:7,i:.62});
  };
  R.clerk=(r,k)=>{const c=mid(r),p=furn(k,"desk",c.d+.3,c.t-.2,-1,0,{len:1.5,tone:k.tone});keep(r,c.d+.3,c.t-.2,1.1,1.1);const q=k.F.P(c.d+.3,c.t-.2);people(k,r,"clerk",{x:q.x,z:q.z,face:k.F.yaw(-1,0),seat:p&&p.seats&&p.seats[0]&&p.seats[0].rec});k.hb(c.d+.2,k.fy+.8,c.t-.5,.3,.08,.22,PAPER);k.hb(c.d+.2,k.fy+.86,c.t+.1,.24,.16,.2,0x2b2e33);for(const w of ["lo","back","hi"]){const s=k.put(r,w,null,1.4,.42,.6,{noWin:true,tall:1.9});if(s){k.kit("locker",s,{n:3});break;}}over(k,c.d,c.t,{drop:.6});};
  R.waiting=(r,k)=>{const c=mid(r);k.rug(c.d,c.t,Math.min(2.6,r.d1-r.d0-.8),Math.min(3,r.t1-r.t0-.8),0x5a3a30);for(const w of ["hi","front","back"]){const s=k.put(r,w,null,1.7,.7,.7);if(!s)continue;const n=w==="hi"?[0,-1]:w==="front"?[1,0]:[-1,0];furn(k,"sofa",s.d,s.t,n[0],n[1],{len:1.7,tone:k.tone});break;}furn(k,"coffee",c.d,c.t,1,0,{len:.9,deep:.5,tone:k.tone});keep(r,c.d,c.t,.6,.6);over(k,c.d,c.t,{drop:.6});};
  R.cabinet=(r,k)=>{const c=mid(r),along=r.t1-r.t0>r.d1-r.d0,l=Math.max(2.2,Math.min(4.4,(along?r.t1-r.t0:r.d1-r.d0)-2.4));k.hb(c.d,k.fy+.74,c.t,along?1.2:l,.06,along?l:1.2,OAK,{mat:"wood"});for(const e of [-1,1])k.hb(c.d+(along?0:e*(l/2-.5)),k.fy+.36,c.t+(along?e*(l/2-.5):0),.5,.7,.5,OAK);{const p=k.F.R(c.d-(along?.6:l/2),c.d+(along?.6:l/2),c.t-(along?l/2:.6),c.t+(along?l/2:.6));k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.78);}keep(r,c.d,c.t,along?1.5:l/2+.8,along?l/2+.8:1.5);
    const n=Math.max(2,Math.floor(l/.95));for(let i=0;i<n;i++)for(const e of [-1,1]){const u=-l/2+(i+.5)*l/n;furn(k,"chair",c.d+(along?e*.95:u),c.t+(along?u:e*.95),along?-e:0,along?0:-e,{tone:k.tone});k.hb(c.d+(along?e*.36:u),k.fy+.775,c.t+(along?u:e*.36),along?.3:.22,.006,along?.22:.3,PAPER);}over(k,c.d,c.t,{drop:.8,r:6});};

  if(!window.THREE)return;
  // ================================================================ the parcel
  /* WHAT GROWS THERE, and what stands round it. tree: F.grow's kind; pier: the gate posts; edge: how the other three sides are closed */
  const PLANT={agave:{tree:"juniper",pier:0xb58e64,edge:"adobe"},fir:{tree:"fir",pier:0x7d776c,edge:"stone"},hydrangea:{tree:"oak",pier:0xd9d4c6,edge:"brick"},palm:{tree:"palm",pier:0xe2dac6,edge:"stucco"},box:{tree:"lime",pier:0x7a4536,edge:"brick"},
    sunflower:{tree:"oakGold",pier:0xe0d6bd,edge:"brick"},magnolia:{tree:"oak",pier:0x7d4a3a,edge:"brick"},apple:{tree:"apple",pier:0x84503f,edge:"brick"},cypress:{tree:"cypress",pier:0xcdb994,edge:"stucco"}};
  function green(A,s,k,K){
    F.greenery(A,s,TOWN[s.i][2],{b0:[0,2.9,3.6,5.4][k],b1:[0,5.8,9.8,16.4][k],z0:FRONT+3.75,z1:FRONT+3.75+(k===1?1.3:1.9),solid:(...q)=>K.solid(...q),round:k>1?[HW-1.6,-HD+1.4,HD-1]:null,
      trees:[-1,1].flatMap(e=>(k===3?[-19,-9,1,11,19]:k===2?[-16,-3,10]:[-9,6]).map(z=>[e*(k===1?13:25),z]))});
  }
  /* a country house's garden (the seats, and places.js F.estates): two beds beside the walk, b0..b1 either way of it and z0..z1 out, what closes
     the ground round (its half width, its back, its front), and the trees. s: where it stands { x, z, nx, nz, ry }, x to the right of
     whoever comes out, z towards the road */
  F.greenery=(A,s,kind,o)=>{
    const EK=C.greatHouse,T=PLANT[kind];if(!EK||!EK.sheet)return;const S=EK.sheet({ground:0}),c=Math.round(Math.cos(s.ry)),n=Math.round(Math.sin(s.ry)),H=(i,q)=>C.hash01?C.hash01(s.x+i*3.1,s.z-i*1.7,q):.5,{b0,b1,z0,z1}=o,pal={hydrangea:[0x7088c8,0xc88aa8],palm:[0xd8603a,0xd8a83a],magnolia:[0xd884a8,0xe8dfe0],apple:[0x7a68a8,0xe6e2da]}[kind];
    S.at(0,0,0,c,-n,s.nx,s.nz,()=>{
      for(const e of [-1,1]){
        const x=u=>e*u,m=Math.max(2,Math.round((b1-b0)/(kind==="sunflower"?.55:1.15))),lo=Math.min(x(b0),x(b1)),hi=Math.max(x(b0),x(b1)),zc=(z0+z1)/2;
        S.box(lo,hi,-.05,.05,z0,z1,kind==="agave"?"gravel":"plain",kind==="agave"?0xc4a578:0x40332a,"b");o.solid(lo,hi,z0,z1,0,.5);
        for(const z of [z0-.12,z1])S.box(lo-.12,hi+.12,-.05,.12,z,z+.12,"ashlar",0xb3aa98,"b");
        for(let i=0;i<m;i++){const a=x(b0+(b1-b0)*(i+.5)/m),z=zc+(i%2?.28:-.28),v=i+e*7+20;
          if(kind==="agave"){if(i%3===2)S.blob(a,.14,z,.46,.32,0x9a8468,v,{rough:.3,lay:"gravel"});else S.rosette(a,z,.03,.75+.2*H(v,61),15,1.05,i%2?0x7f9a8a:0x93a378,v);}
          else if(kind==="sunflower"){const h=1.35+.5*H(v,62),u=a+(H(v,63)-.5)*.3;S.rod([u,0,z],[u,h,z],.022,5,"plain",0x5d7a34);for(let j=0;j<3;j++)S.blob(u+(j-1)*.13,h*(.35+.17*j),z,.17,.05,0x58793a,v+j,{rough:.2});S.turn(u,z,(H(v,64)-.5)*.9,()=>{const P=[];for(let j=0;j<22;j++){const r=j%2?.12:.21,t=j*Math.PI/11;P.push([Math.cos(t)*r,h+.04+Math.sin(t)*r*.95]);}S.panel(P,.06,"plain",0xe2b02c);S.at2(-1,()=>S.panel(P,-.055,"plain",0x7c8a34));S.panel(EK.arc(0,h+.04,.095,0,5.71,10),.075,"plain",0x4a3018);});}
          else if(kind==="box"){S.topiary(a,z,0,i%3===1?1.9:1.15,i%3===1?"cone":"ball",0x3c5a30,v);}
          else if(kind==="cypress"){S.lathe(a,z,.02,[[.2,0],[.34,.2],[.4,.5],[.3,.72],[.22,.8],[.26,.86],[.18,.86]],12,"plain",0xa86844);S.blob(a,1.08,z,.36,.34,0x6b7f55,v,{rough:.35});}
          else if(kind==="fir")S.blob(a,.3,z,.62,.4,i%2?0x4a6040:0x5f7a48,v,{rough:.38});
          else S.bloom(a,.42,z,.6,.5,kind==="palm"?0x3f6b38:0x4a6636,pal[(i+(e>0?1:0))%2],v,kind==="hydrangea"?14:20,kind==="hydrangea"?.135:.085);}
        if(kind!=="agave"&&kind!=="sunflower"&&kind!=="cypress")for(let i=0,w=Math.round((b1-b0)/.45);i<w;i++)S.bloom(x(b0+(b1-b0)*(i+.5)/w),.13,z1-.25,.23,.19,0x4f6b38,pal?pal[i%2]:0xe8e4dc,i+e*31+90,7,.06);
      }
      if(o.round){const [xs,zb,zf]=o.round;
        for(const [a0,a1,c0,c1] of [[-xs-.45,-xs+.45,zb,zf-.4],[xs-.45,xs+.45,zb,zf-.4],[-xs,xs,zb-.45,zb+.45]]){
          const [lay,h,col]={adobe:["adobe",1.7,T.pier],stone:["rubble",1.25,0x8a8478],stucco:["stucco",1.6,T.pier],brick:["brick",1.45,0x8f4f3e]}[T.edge];S.yardWall(a0,a1,c0,c1,0,h,lay,col);
        }}
    });
    const g=S.mesh("estate-grounds");if(g){g.position.set(s.x,0,s.z);g.updateMatrix();A.root.add(g);}
    // and the trees of that country, down both sides
    if(F.grow){const L=[];for(const [i,[x,z]] of o.trees.entries()){const w=W(s,x+(H(i,64)-.5)*1.6,z+(H(i,65)-.5)*2);L.push({x:w.x,z:w.z,y:0,h:({palm:8,cypress:7.5,juniper:4.2,apple:4.4}[T.tree]||8.5)*(.85+.3*H(i,66)),tint:.95});}F.grow(A.root,T.tree,L,{far:false});}
  };
  function yard(A,s,k,q){
    const O=C.outskirts;if(!O||!O.Frame||!O.mats||!F.finishPaint)return;const T=O.mats(),K=new O.Frame(A.root,s.x,0,s.z,s.ry),box=(m,x,y,z,w,h,d,ry)=>K.box(m,x,y,z,w,h,d,ry||0,0,0),M={stone:T.conc(0xb9b2a3),stoneB:T.conc(0x9a9488),iron:T.paint(0x20242a),brick:T.paint(PLANT[TOWN[s.i][2]].pier),cap:T.conc(0xcfc8b8),lamp:T.glow(0xffe6b8,1.2),water:T.paint(0x2f5662),brass:T.paint(0x9a7d3a)};
    const p0=FRONT+3.4,wide=[0,1.5,2.1,3][k],pth=(a,b,h)=>F.patch&&F.patch(A.root,[{path:[[W(s,0,a).x,W(s,0,a).z],[W(s,0,b).x,W(s,0,b).z]],half:h}],"slabs"),post=(x,z,h)=>{K.cyl("iron",x,.2,z,.13,.2,.4,8);K.cyl("iron",x,h/2+.2,z,.045,.07,h-.3,8);K.cyl("lamp",x,h+.2,z,.17,.13,.4,6);K.cyl("iron",x,h+.46,z,.03,.22,.2,6);const w=W(s,x,z);K.solid(x-.18,x+.18,z-.18,z+.18,0,h);if(F.lightAt)F.lightAt(A,w.x,h+.2,w.z,0);};
    pth(HD+EDGE,p0,wide);
    green(A,s,k,K);
    // at every size its flag to the right of the walk
    const fx=k===1?6.2:k===2?8.4:10.5,fz=p0+(k===3?9:6),P=W(s,fx,fz);if(C.flags&&C.flags.pole){C.flags.pole(A.root,{x:P.x,y:0,z:P.z,height:q.pole,base:true,finial:k===3?"eagle":"ball",id:F.realm.id(s.i)});s.pole={x:P.x,z:P.z,h:q.pole};K.solid(fx-.4,fx+.4,fz-.4,fz+.4,0,3);}
    // and on two small poles across the walk the flags of its friends (moves.js: a pact)
    if(C.flags&&C.flags.pole)F.realm.of(s.i).allies.slice(0,2).forEach((a,n)=>{const x=-fx-n*2.6,w=W(s,x,fz);C.flags.pole(A.root,{x:w.x,y:0,z:w.z,height:q.pole*.66,base:true,finial:"ball",id:F.realm.id(a)});K.solid(x-.35,x+.35,fz-.35,fz+.35,0,3);});
    for(let i=0;i<k*2;i++)post((i%2?-1:1)*(wide+1),p0+4+Math.floor(i/2)*(k===3?6.4:9),2.9);
    // its name by the walk, on stone: in front of the railing (it stood two metres behind it, and the bars and the gate pier cut across the board from the road)
    {const x=-(wide+3.6),z=HD-(k>1?.4:.6),w=W(s,x,z+.22);box("stone",x,.75,z,4.2,1.5,.38);box("cap",x,1.56,z,4.5,.12,.56);K.solid(x-2.1,x+2.1,z-.2,z+.2,0,1.6);if(F.board)F.board(A,F.realm.name(s.i).toUpperCase(),3.8,.5,w.x,.86,w.z,s.ry,"#b9b2a3","#23272b");}
    if(k===1)return done();
    // ---- a railing to the road between piers; the other three sides are planted (green)
    const gate=k===3?4:3,zf=HD-1,xs=HW-1.6,zb=-HD+1.4,h=k===3?2.2:1.7,step=k===3?6:7;
    for(const e of [-1,1]){
      const l=xs-gate,cx=e*(gate+l/2);box("brick",cx,.28,zf,l,.56,.36);box("cap",cx,.6,zf,l,.09,.46);for(const y of [.8,h-.12])box("iron",cx,y,zf,l,.05,.05);const n=Math.round(l/.26);for(let i=1;i<n;i++)box("iron",e*(gate+l*i/n),(h+.62)/2+.02,zf,.028,h-.58,.028);
      for(let x=gate;x<=xs+.1;x+=(xs-gate)/Math.round((xs-gate)/step)){const G=x===gate,H0=h+(G?.7:.15),w=G?.75:.5;box("brick",e*x,H0/2,zf,w,H0,w);box("cap",e*x,H0+.07,zf,w+.18,.14,w+.18);if(G){box("iron",e*x,H0+.26,zf,.08,.26,.08);box("lamp",e*x,H0+.52,zf,.26,.3,.26);const q0=W(s,e*x,zf+1);if(F.lightAt)F.lightAt(A,q0.x,H0+.5,q0.z,0);}}
      K.solid(Math.min(e*gate,e*xs)-.3,Math.max(e*gate,e*xs)+.3,zf-.25,zf+.25,0,h);
      K.solid(e*xs-.45,e*xs+.45,zb,zf,0,1.5);}
    K.solid(-xs,xs,zb-.45,zb+.45,0,1.5);
    if(k===3){                                                                                   // the basin in the middle of the walk
      const z=18.2;K.cyl("stoneB",0,.24,z,2.7,2.8,.48,28);K.cyl("water",0,.47,z,2.35,2.35,.05,28);K.cyl("stone",0,.75,z,.28,.4,1,12);K.cyl("cap",0,1.3,z,.95,.4,.18,18);K.solid(-2.3,2.3,z-2.3,z+2.3,0,.5);if(F.patch){const c=W(s,0,z);F.patch(A.root,[{x:c.x,z:c.z,w:11.4,d:11.4}],"slabs");}for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;box("lamp",Math.cos(a)*2.2,.54,z+Math.sin(a)*2.2,.14,.1,.14);}}
    return done();
    function done(){F.finishPaint(K,M,{lamp:false});if(C.markCollidersDirty)C.markCollidersDirty();}
  }
  const shape=(s,bd,k)=>{const q=SIZE[k],zc=FRONT-q.d/2,c=W(s,0,zc),turn=!!s.nx;Object.assign(bd,{x:c.x,z:c.z,w:turn?q.d:q.w,d:turn?q.w:q.d,storeys:q.st,size:k,door:{x:W(s,0,FRONT-1.6).x,z:W(s,0,FRONT-1.6).z,nx:-s.nx,nz:-s.nz},far:{storeys:q.st,fh:q.fh,color:TOWN[s.i][1].body||TOWN[s.i][1].stucco||WHITE,facade:"house",masonry:false,isHouse:true,roof:TOWN[s.i][3],style:TOWN[s.i][0]}});return q;};
  F.seatsStand=A=>{
    for(const s of S){
      if(!s)continue;const side=s.nz<0?0:s.nz>0?1:s.nx<0?2:3,bd={name:"The house of "+F.realm.short(s.i),sign:WHITE,farWall:TOWN[s.i][1].body||TOWN[s.i][1].stucco||WHITE,farWallGraded:true,isHouse:true,roofKind:TOWN[s.i][3],side,seat:s.i,owner:{type:"state",id:F.realm.id(s.i),name:null,buyable:false}},c=shape(s,bd,F.realm.size(s.i,"house"))&&{x:bd.x,z:bd.z};
      const lot=s.lot={cx:c.x,cz:c.z,i:620+s.i,j:0,w:HW*2,d:HD*2,wealth:.8,building:bd,kind:"estate",outskirtsId:"seat-"+s.i,private:true,seat:s.i};if(s.nx){lot.w=HD*2;lot.d=HW*2;}
      lot.people=(k,r,tag,q)=>{if(tag==="clerk")s.clerk={x:q.x+k.B.ox,z:q.z+k.B.oz,y:k.fy};if(tag==="desk")s.desk={x:q.x+k.B.ox,z:q.z+k.B.oz,y:k.fy,face:q.face,seat:q.seat||null,at:C.now||0};};A.lots.push(lot);s.A=A;s.plan=bd;
      const raise=()=>{
        const k=F.realm.size(s.i,"house")||1,q=shape(s,bd,k);
        const b=C.cityMakeBuilding&&C.cityMakeBuilding(A.root,bd.x,bd.z,bd.w,bd.d,q.st,WHITE,side,{facade:"house",stairs:q.st>1,fh:q.fh,dress:Object.assign({style:TOWN[s.i][0],keep:PLAN[k].keep},TOWN[s.i][1])});if(!b)return;
        lot.building=Object.assign(b,bd);lot.cx=bd.x;lot.cz=bd.z;s.built=k;s.key=key(s.i);s.desk=null;lot.ownPlan=PLAN[k];if(C.cityHouse&&C.cityHouse.furnish)C.cityHouse.furnish(b,lot);
        yard(A,s,k,q);
        // two of them behind his desk
        if(C.flags&&C.flags.staff)for(const e of [-1,1]){const w=W(s,e*1.75,FRONT-q.d+.55);C.flags.staff(A.root,{x:w.x,y:.14,z:w.z,flyX:-e*s.nz,flyZ:e*s.nx,id:F.realm.id(s.i)});}
      };
      const a=W(s,-HW,-HD),b=W(s,HW,HD+EDGE);s.job=C.sliceAt?C.sliceAt({minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z)},raise,{name:"seat "+s.i}):(raise(),null);
      // light up its front after dark (the front wall is where it is at every size)
      if(F.wash){const q=SIZE[bd.size],n=Math.max(3,Math.round(q.w/3.6)),wl=[];for(let i=0;i<n;i++){const p=W(s,-q.w/2+(i+.5)*q.w/n,FRONT+.42);wl.push({x:p.x,y:.35,z:p.z,w:q.w/n*1.35,h:q.st*q.fh*.92,nx:s.nx,nz:s.nz,k:.5,c:[1,.82,.58]});}F.wash(A.root,"seat "+s.i,wl,[Object.assign(W(s,0,FRONT+8),{r:6,k:.3})],700);}
    }
  };

  // ================================================================ it has grown, or shrunk: again, when nobody looks. Its far copy as well: he flies over the towns
  const afar=s=>{const b=s.plan,f=b.far;return!!(C.metroBuiltRedo&&C.metroBuiltRedo(s.lot,{x:b.x,z:b.z,y:0,w:b.w,d:b.d,storeys:f.storeys,fh:f.fh,color:f.color,facade:f.facade,masonry:f.masonry,isHouse:true,lived:true,roof:f.roof,style:f.style}));};
  const key=i=>(F.realm.size(i,"house")||1)+"|"+F.realm.of(i).allies.slice(0,2).join();
  const due=new Set();F.realm.onSize.push((i,what)=>{if(what==="house"&&S[i])due.add(i);});
  let acc=0;
  if(C.onUpdate)C.onUpdate(48.32,dt=>{
    if((acc+=dt||0)<1.5)return;acc=0;const p=C.player&&C.player.pos;if(!p||g.mode&&g.mode!=="city")return;
    // (another life, another size: whoever stands there with the wrong one is built again as well)
    for(const s of S)if(s&&s.built&&s.key!==key(s.i))due.add(s.i);
    for(const i of due){const s=S[i];const k=F.realm.size(i,"house")||1;if(!s.built||s.key===key(i)){if(s.lot&&!s.built&&s.plan.size!==k){shape(s,s.plan,k);afar(s);}due.delete(i);continue;}
      if(hyp(p.x-s.x,p.z-s.z)<95||C.leave&&C.leave.unseen&&!(C.leave.unseen({x:s.x,y:4,z:s.z})&&C.leave.unseen({x:s.lot.cx,y:7,z:s.lot.cz})))continue;
      const had=s.built;s.built=0;if(s.plan.size!==k){shape(s,s.plan,k);afar(s);}if(C.streamAgain&&s.job&&C.streamAgain(s.job))due.delete(i);else s.built=had;return;}
  });

  // ================================================================ at the desk
  const near=()=>{const p=C.player&&C.player.pos;if(!p||C.player.dead||C.player.driving)return null;for(const s of S)if(s&&s.desk&&Math.abs(p.x-s.desk.x)<2.6&&Math.abs(p.z-s.desk.z)<2.6&&Math.abs((p.y||0)-(s.desk.y||0))<1.6)return s;const u=F.under&&F.under.desk();return u&&Math.abs(p.x-u.desk.x)<3&&Math.abs(p.z-u.desk.z)<3&&Math.abs((p.y||0)-u.desk.y)<1.6?u:null;};
  const $=n=>"$"+Math.round(n).toLocaleString("en-US"),say=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4.5);},NUM=["nobody","one","two","three","four","five","six"];
  const BASE=["no army base","a small army post","an army camp","an army base with a runway"],HOUSE=["","a porch and a flag","a proper two-story house","a mansion"];
  /* how the country stands, one thing at a time, as a clerk says it */
  F.standing=i=>{
    const Q=F.realm,o=Q.of(i),f=Q.friends(i),m=C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null,L=[];
    L.push(Q.name(i)+". "+$(Q.money(i))+" in the treasury, "+"with "+$(Q.income(i))+" a day coming in and "+$(Q.keep(i))+" a day going out.");
    L.push((m?Math.round(m.soldiers)+" soldiers, "+(m.planes?m.planes+(m.planes===1?" aircraft, ":" aircraft, "):""):"")+BASE[o.base]+(m&&m.warheads?", and "+m.warheads+" nuclear warheads.":"."));
    if(o.over!=null){const v=F.state?F.state.hold(i):Q.GOV[Q.governor(i)],c=Q.calm(i);L.push("We're under "+Q.short(o.over)+"'s control. They take "+$(Q.income(i)*v.share)+" a day.");L.push((c>62?"People have gotten used to it.":c>38?"People aren't happy, but they put up with it.":c>24?"People hate the soldiers here.":"People are close to an uprising.")+" The one in charge here is "+(F.mayors&&F.mayors[i]?F.mayors[i][0]:"somebody")+", "+v.n+".");}
    {const h=Q.holds(i);if(h.length)L.push(h.map(k=>Q.short(k)+" pays us "+$(Q.income(k)*(F.state?F.state.hold(k):Q.GOV[Q.governor(k)]).share)).join(", ")+" a day.");}
    if(f.best&&f.best[1]>=20)L.push(Q.short(f.best[0])+" is a friend. "+(Q.why(i,f.best[0])||""));if(f.worst&&f.worst[1]<=-20)L.push(Q.short(f.worst[0])+" doesn't like us. "+(Q.why(i,f.worst[0])||""));
    if(o.allies.length)L.push("We have a pact with "+o.allies.map(Q.short).join(" and ")+".");return L;
  };
  const NEXT=(i,what)=>{const Q=F.realm,k=Q.size(i,what),n=Q.STEPS[what][k];return n==null?0:Math.max(0,n-Q.of(i).put[what]);};
  /* ONE WORD LEADS TO THE NEXT (city/interactions.js then). What stands on a desk: Report; Treasury, and then what to do with it;
     Countries, and then those that matter today (moves.js). On the desk of a town he has taken: Report, Governor, Free town. */
  let turn=0;const report=i=>({id:"seat-read",label:"Report",fn(){const L=F.standing(i);say(L[turn++%L.length],5.5);}}),desk=s=>({id:"seat-"+s.i,x:s.desk.x,y:(s.desk.y||0)+.9,z:s.desk.z,i:s.i}),after=(s,set,name)=>F.then(desk(s),set,{name,reach:3.4,secs:30});
  const GOVERNOR={doctor:["Name doctor","People will like that, but we won't bring in much money."],soldier:["Name soldier","A soldier will keep order, but people won't like it."],trader:["Name trader","That'll bring in a lot of money, but people will be angry."]};
  // state.js speaks in { line, name, set }: said aloud, and the next words hung on the desk
  function hang(s,r){if(r.line)say(r.line,Math.max(3.2,1.4+r.line.length*.05));if(r.set&&r.set.length)after(s,r.set.map(v=>({id:v.id,label:v.label,fn(){hang(s,v.go()||{});}})),r.name||Q0(s));}
  const Q0=s=>F.realm.short(s.i);
  function held(s){
    const i=s.i,Q=F.realm,T=F.taken;
    return{name:Q.short(i),set:[F.state?{id:"seat-rule",label:"Rule",fn(){hang(s,{name:Q.short(i),set:[{id:"seat-read2",label:"Report",go:()=>{report(i).fn();return{};}}].concat(F.state.menu(i))});}}:report(i)].concat(T&&T.name&&(!F.state||F.state.hold(i).st==="occupied")?[{id:"seat-gov",label:"Governor",fn(){after(s,["doctor","soldier","trader"].map(k=>({id:"gov-"+k,label:GOVERNOR[k][0],fn(){const n=T.name(k,i);if(n)say(n+". "+GOVERNOR[k][1],4.5);}})),Q.short(i));}}]:[],[{id:"seat-free",label:"Free town",fn(){const n=Q.short(i);if(!(C.smallWar&&C.smallWar.free&&C.smallWar.free(i)))Q.free(i);if(F.favor)F.favor(i,40,"He gave us our independence back. Nobody ever does that.","gave");say(n+" is independent again.",4);}}])};
  }
  // what one can take out of a treasury that is one's own to sign for: once a day, and people can count
  const TAKE=i=>Math.min(8e3,Math.floor(F.realm.money(i)*.06/500)*500);
  function treasury(i){
    const Q=F.realm,L=[];for(const [what,word] of [["house","Fund house"],["base","Fund army"]]){const n=NEXT(i,what),sum=Math.min(Q.money(i),n||0,1e5);if(sum>=1000)L.push({id:"seat-"+what,label:word+" "+$(sum),fn(){const x=Q.put(i,what,sum);if(!x)return;if(C.sfx)C.sfx("coin");const left=NEXT(i,what);say(left?"Done. "+$(left)+" more and we can afford "+(what==="house"?HOUSE:BASE)[Q.size(i,what)+1]+".":"Done. They'll start in the morning on "+(what==="house"?HOUSE:BASE)[Q.size(i,what)+1]+".",5);}});}
    const n=i?TAKE(i):0,w=C.cityWorldEnsure?C.cityWorldEnsure():null,r=w&&w.realm&&w.realm.r[i],d=C.dayCount?C.dayCount()|0:0;if(r&&n>=500&&r.tookDay!==d)L.push({id:"seat-take",label:"Take "+$(n),fn(){if(!Q.pay(i,n))return;r.tookDay=d;r.took=(r.took||0)+1;if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(F.favor)F.favor(i,-Math.min(40,Math.round(6*r.took)),"He's stealing from the treasury, and everybody knows it.","took");say("Okay, it's yours. But people are going to notice it's gone.",3.6);}});
    return L;
  }
  function words(){
    const T=C.insiders&&C.insiders.words()||C.takeover&&C.takeover.words();if(T)return T;const s=near();if(!s)return null;const i=s.i,Q=F.realm,his=Q.yours(i),mine=his&&Q.of(i).over==null;if(his&&!mine)return held(s);if(!mine)return{name:F.mayors&&F.mayors[i]?F.mayors[i][0]:Q.ruler(i).name,set:[report(i)]};
    return{name:Q.short(i),set:[F.state?{id:"seat-state",label:"State",fn(){hang(s,{name:Q.name(i),set:[{id:"seat-read2",label:"Report",go:()=>{report(i).fn();return{};}}].concat(F.state.menu(i))});}}:report(i),{id:"seat-money",label:"Treasury",fn(){const L=treasury(i);if(L.length)after(s,L,$(Q.money(i)));else say($(Q.money(i))+" in the treasury. There's nothing to spend it on right now.",4);}}].concat(F.moves?[{id:"seat-lands",label:"Countries",fn(){after(s,F.moves.lands(i,(set,name)=>after(s,set,name)),"");}}]:[])};
  }
  F.deskWords=words;(C.dockWords=C.dockWords||[]).push(()=>C.touchMode===false?null:words());
  const I=C.interactions;if(I&&I.registerFixtures)I.registerFixtures({id:"seat-desk",kind:"seat-desk",prio:12,list:()=>{const s=near();return s?[desk(s)]:null;},reach:()=>2.8,dot:()=>.2,name:()=>{const w=words();return w?w.name:"";},
    verbs:[0,1,2].map(n=>({id:"seat-desk"+n,slot:["e","f","q"][n],prio:12-n,label:()=>{const w=words();return w&&w.set[n]?F.word(w.set[n].label):"";},canShow:()=>{const w=words();return!!(w&&w.set[n]);},onSelect:()=>{const w=words();if(w&&w.set[n])w.set[n].fn();}}))});
})(window.CBZ);

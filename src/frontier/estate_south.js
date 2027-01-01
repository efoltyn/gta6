/* Renner's: the house in the cove.

   South of Southport the plateau stands twenty-eight metres over the harbour
   channel, and in one place it has been dug away down to the water. That is where
   Casimir Renner lives: a white house on a quay, the hill round it on three sides,
   ships going by the terrace. You come over the rise and it lies below you, lit.
   Freight, he says. He lives off every bar and pawnbroker on this coast.

   The land is here first, as numbers (world.js asks): what is level, the hill that
   stands up behind the wall, the drive cut down into it from the highway.

     F.renner            the plan: metres from its middle, x east, z south
     F.rennerReach(x,z)  how far outside the level ground a place is (world.js clearance)
     F.rennerRim(x,z)    the hill behind the wall
     F.rennerCut(x,z)    the drive: {y, k}, as the ski run is cut (towns.js pisteAt)
     F.southEstate(A)    builds it                                                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const P=F.renner={
    x:-2172,z:2420,name:"Renner's",
    level:[-74,60,-60,60],                       // x0,x1,z0,z1: the floor of the cove. The channel's bank is at -74
    wall:{x0:-72,x1:56,z0:-56,z1:56,h:3.1},      // north, east, south; the water side is open
    gate:{z:-30,half:3.6},                       // in the east wall
    service:{x:-20,half:1.1},                    // the steel door in the north wall, for the kitchen
    house:{x:-34,z:-4,w:17,d:36,storeys:2},      // front to the court (east), the long side to the water
    salon:{x:-27,z:29,w:31,d:14},                // the short arm of the L: where he has people in
    garage:{x:20,z:50.2,w:31,d:9},               // five open bays to the court: he likes them seen
    lodge:{x:43,z:12,w:15,d:22},                 // the men: guard room in front, the counting room behind
    gatehouse:{x:50.5,z:-20.5,w:5,d:6},
    kennels:{x:44,z:-46,w:18,d:9},
    court:{x:4,z:2,r:15.5},
    pool:{x:-60,z:-10,w:8,d:20},
    terrace:[-72,-43,-28,40],
    landing:{z:40,len:16},
    // from the highway over the rise and down into the cove
    drive:[[118,-520],[118,-452],[104,-372],[122,-292],[112,-214],[126,-140],[116,-76],[92,-38],[70,-30],[57,-30]],
    grade:.115
  };
  const sm=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  F.rennerReach=(x,z)=>{const [a,b,c,d]=P.level,u=x-P.x,v=z-P.z;return Math.hypot(Math.max(a-u,0,u-b),Math.max(c-v,0,v-d));};
  // steep behind the wall, and handing over to the country's own height by two hundred metres
  F.rennerRim=(x,z)=>{const d=F.rennerReach(x,z);return d<=5||d>200?0:26*sm((d-5)/38)*(1-sm((d-58)/138));};
  /* A ROAD CUT INTO A HILL, for whoever has one (world.js asks every one in F.cuts for the height it wants):
       {x, z, pts, grade, box, still}   points off x, z; never steeper than grade; the box it lies in; `still` 0..1 where it moves nothing
     line() the way in short lengths with its height, at(x, z) {y, k} */
  F.cuts=F.cuts||[];
  F.cutRoad=o=>{
    let way=null;const sm=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
    const line=()=>{
      if(way)return way;const Q=o.pts,n=Q.length,q=k=>Q[Math.max(0,Math.min(n-1,k))],L=[];
      for(let i=0;i+1<n;i++){const [a,b,c,d]=[q(i-1),q(i),q(i+1),q(i+2)],m=Math.max(2,Math.round(Math.hypot(c[0]-b[0],c[1]-b[1])/6));for(let k=0;k<m;k++){const t=k/m,f=u=>.5*(2*b[u]+(c[u]-a[u])*t+(2*a[u]-5*b[u]+4*c[u]-d[u])*t*t+(3*b[u]-a[u]-3*c[u]+d[u])*t*t*t);L.push({x:o.x+f(0),z:o.z+f(1)});}}
      L.push({x:o.x+Q[n-1][0],z:o.z+Q[n-1][1]});
      // never above the land, never steeper than its grade: from the one end up, from the other up, the lower of the two
      const ds=L.map((p,k)=>k?Math.hypot(p.x-L[k-1].x,p.z-L[k-1].z):0),h=L.map(p=>Math.max(0,F.country?F.country(p.x,p.z):0));let y=0;
      L.forEach((p,k)=>{y=Math.min(h[k],y+o.grade*ds[k]);p.y=k?y:0;});y=0;for(let k=L.length-1;k>=0;k--){y=k===L.length-1?0:Math.min(L[k].y,y+o.grade*ds[k+1]);L[k].y=y;}
      // (and no corner in it from one length to the next)
      for(let r=0;r<3;r++)for(let k=1;k<L.length-1;k++)L[k].y=Math.min(h[k],(L[k-1].y+2*L[k].y+L[k+1].y)/4);
      return way=L;
    };
    const at=(x,z)=>{
      const u=x-o.x,v=z-o.z,B=o.box;if(u<B[0]||u>B[1]||v<B[2]||v>B[3])return null;const L=line();let bd=1e9,y=0;
      for(let k=0;k+1<L.length;k++){const a=L[k],b=L[k+1],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1))),d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t);if(d<bd){bd=d;y=a.y+(b.y-a.y)*t;}}
      const k=(1-sm((bd-12)/26))*(o.still?o.still(x,z):1);return k>0?{y,k,d:bd}:null;
    };
    F.cuts.push(at);return{line,at};
  };
  const drive=F.cutRoad({x:P.x,z:P.z,pts:P.drive,grade:P.grade,box:[20,175,-545,10],still:(x,z)=>sm(F.rennerReach(x,z)/12)});             // (it lifts nothing inside the wall)
  F.rennerDrive=drive.line;F.rennerCut=drive.at;
  /* ---- THE ROOMS, by hand (house_plan.js lot.ownPlan). d: metres in from the front wall, t: along it, from the
     door. A band of rooms is [type, t where it ends, what else]; the doors all give on the passage. */
  const bands=(plan,X,k,rows)=>{
    const F=plan.F,fl=plan.floors[k],h=X.PW/2,all=plan.floors.map(f=>f.k);
    for(const R of rows){let t=F.tLo;R.cells.forEach(([type,end,o],i)=>{
      o=o||{};const last=i===R.cells.length-1,e=last?F.tHi+h:X.snap(plan.wins,[R.d0<.1?"front":"back"],end,end-1.1,end+1.1,all),r=X.room(plan,k,type,R.d0,R.d1,t,e-h,o.r),w=o.w||X.DOOR_W,a=o.a!=null?t+o.a:(t+e-h)/2;
      if(!o.open){const wall=R.door,leaf=!o.gap;r.doors.push({wall,a,w,leaf});R.gaps.push({c:a,w,h:leaf?X.DOOR_H:2.4,door:leaf,hinge:o.hinge||1,side:wall==="front"?1:-1,label:o.label||"the door"});}
      if(!last)fl.walls.push({across:false,at:e,from:R.d0,to:R.d1+(R.door==="back"?X.PW:0),gaps:o.next?[{c:(R.d0+R.d1)/2,w:o.next,h:2.4,door:false}]:[]});
      if(!last&&o.next)r.doors.push({wall:"hi",a:(R.d0+R.d1)/2,w:o.next});if(i&&R.cells[i-1][2]&&R.cells[i-1][2].next)r.doors.push({wall:"lo",a:(R.d0+R.d1)/2,w:R.cells[i-1][2].next});
      t=e+h;});}
  };
  F.roomBands=bands;                                                                         // (Vane House is laid out by the same rule: vane_rooms.js)
  const HALL=3.86;
  function houseRooms(plan,X){
    const F=plan.F,h=X.PW/2,D=F.D;if(D<14||F.W<32||plan.st!==2)return false;
    const all=[0,1],a=X.snap(plan.wins,["lo","hi"],6.83,6.3,7.3,all),b=X.snap(plan.wins,["lo","hi"],8.8,8.4,9.6,all),c0=a+h,c1=b-h,n=Math.round((plan.tops[1]-plan.tops[0])/.172),g=.265,dT=a-h,lane=[HALL-1.66,HALL];
    plan.floors.forEach(fl=>{fl.ceil=fl.y+3.3;fl.ceilH=3.3;});
    plan.g={hLo:-HALL,hHi:HALL,fD:dT,c0,c1,b0:b+h,lane,dS:dT-(n-1)*g};
    const front=k=>({d0:0,d1:a-h,door:"back",gaps:[],cells:k?[["bed",-12.2,{label:"the room"}],["bed",-7.3,{label:"the room"}],["bath",-HALL-h,{label:"the bathroom"}],[null,HALL+h],["bed",10.7,{label:"the guest room"}],["bed",18,{label:"the guest room"}]]
      :[["store",-12.4,{label:"the pantry",r:{also:"pantry"}}],["staffroom",-7.2,{label:"the staff room"}],["wc",-HALL-h,{label:"the cloakroom"}],[null,HALL+h],["den",10.7,{label:"the study"}],["cards",18,{label:"the card room"}]]});
    const back=k=>({d0:b+h,d1:D,door:"front",gaps:[],cells:k?[["bed",-9,{label:"the room"}],["bath",-3.4,{label:"the bathroom"}],["master",7.6,{label:"the bedroom"}],["wardrobe",12.4,{label:"the dressing room"}],["bath",18,{label:"the bathroom"}]]
      :[["kitchen",-8.7,{gap:1,w:1.1,a:7.6,r:{also:"island"}}],["dining16",2.6,{gap:1,w:1.8,next:2.2}],["lounge",13,{gap:1,w:2.4}],["guns",18,{label:"the gun room"}]]});
    for(const k of all){const fl=plan.floors[k];
      const fr=front(k),bk=back(k),i=fr.cells.findIndex(q=>q[0]===null);
      // the hall is no room of the band: the two halves of it stand either side
      const left={...fr,cells:fr.cells.slice(0,i)},right={...fr,cells:fr.cells.slice(i+1)},half=(R,t0,t1)=>{const o=[F.tLo,F.tHi];F.tLo=t0;F.tHi=t1;bands(plan,X,k,[R]);F.tLo=o[0];F.tHi=o[1];for(const r of fl.rooms){r.ext.lo=r.t0<F.tLo+.01;r.ext.hi=r.t1>F.tHi-.01;}};
      left.gaps=[];right.gaps=[];half(left,F.tLo,-HALL-X.PW);half(right,HALL+X.PW,F.tHi);bands(plan,X,k,[bk]);
      X.room(plan,k,k?"landing":"hall",0,c1,-HALL,HALL,{cor:{d0:c0,d1:c1,t0:F.tLo,t1:F.tHi},also:k?null:"greathall",floor:k?null:["marble",0xf4efe6,.6]});
      fl.walls.push({across:true,at:a,from:F.tLo,to:-HALL-X.PW,gaps:left.gaps},{across:true,at:a,from:HALL+X.PW,to:F.tHi,gaps:right.gaps},{across:true,at:b,from:F.tLo,to:F.tHi,gaps:bk.gaps});
      for(const s of [-1,1])fl.walls.push({across:false,at:s*(HALL+h),from:0,to:a+h,gaps:[]});
    }
    // the stair up the south side of the hall, wide enough for two
    plan.s=-1;plan.stair={lane,inner:lane[0],wall:lane[1],open:-1,dS:dT-(n-1)*g,dT,g,n,flights:[{k:0,y0:plan.tops[0],y1:plan.tops[1],rise:(plan.tops[1]-plan.tops[0])/n}]};
    const R=(type,k)=>plan.floors[k].rooms.find(r=>r.type===type),den=R("den",0),dress=R("wardrobe",1),guns=R("guns",0);
    plan.spots={safe:{k:0,room:den,d:.42,t:den.t1-.6,fd:-1,ft:0},wardrobe:{k:1,room:dress,d:dress.d1-.33,t:(dress.t0+dress.t1)/2,fd:1,ft:0},rack:{k:0,room:guns,d:guns.d1-.31,t:(guns.t0+guns.t1)/2,fd:1,ft:0}};
    return true;
  }
  // the salon: one room for a hundred people, and what it needs behind the bar
  function salonRooms(plan,X){
    const F=plan.F,h=X.PW/2,fl=plan.floors[0],e=X.snap(plan.wins,["front","back"],9.2,8.2,10.2,[0]);fl.ceil=fl.y+3.7;fl.ceilH=3.7;plan.g={hLo:-1,hHi:1,fD:F.D};
    const q=X.snap(plan.wins,["hi"],5.2,4.6,6.2,[0]),party=X.room(plan,0,"party",0,F.D,F.tLo,e-h,{floor:["parquet",0xffffff,1.2]}),wc=X.room(plan,0,"wc",0,q-h,e+h,F.tHi),bar=X.room(plan,0,"store",q+h,F.D,e+h,F.tHi,{also:"pantry"});
    party.doors.push({wall:"hi",a:3.9,w:X.DOOR_W},{wall:"hi",a:q+1.4,w:X.DOOR_W});wc.doors.push({wall:"lo",a:3.9,w:X.DOOR_W,leaf:true});bar.doors.push({wall:"lo",a:q+1.4,w:X.DOOR_W,leaf:true});
    fl.walls.push({across:false,at:e,from:0,to:F.D,gaps:[{c:3.9,w:X.DOOR_W,h:X.DOOR_H,door:true,hinge:1,side:1,label:"the washroom"},{c:q+1.4,w:X.DOOR_W,h:X.DOOR_H,door:true,hinge:1,side:1,label:"the pantry"}]},{across:true,at:q,from:e+h,to:F.tHi,gaps:[]});return true;
  }
  // the men's house: the screens at the door, bunks beside, and at the back the room where it is counted
  function lodgeRooms(plan,X){
    const F=plan.F,h=X.PW/2,fl=plan.floors[0],a=X.snap(plan.wins,["lo","hi"],8,7.2,8.8,[0]),e=X.snap(plan.wins,["front"],-3.4,-4.2,-1.4,[0]),q=X.snap(plan.wins,["back"],2.4,1.6,3.4,[0]),s=X.snap(plan.wins,["back"],-1,-1.8,.2,[0]),D=(c,w,label,side,hinge)=>({c,w:w||X.DOOR_W,h:X.DOOR_H,door:true,hinge:hinge||1,side:side||1,label});plan.g={hLo:-1,hHi:1,fD:a};
    const room=(t,...v)=>X.room(plan,0,t,...v),g=room("guards",0,a-h,e+h,F.tHi,{floor:["concrete",0xd6d2ca,1.2]}),bunks=room("bunks",0,a-h,F.tLo,e-h),count=room("count",a+h,F.D,q+h,F.tHi,{floor:["concrete",0xc9c6bf,1.2],paint:0xd9d6cc}),wc=room("wc",a+h,F.D,s+h,q-h),st=room("store",a+h,F.D,F.tLo,s-h);
    const dc=F.tHi-2.2,dw=(s+q)/2,ds=e-1.6;g.doors.push({wall:"back",a:dc,w:.98},{wall:"back",a:dw,w:.98},{wall:"lo",a:a-1.5,w:.98});count.doors.push({wall:"front",a:dc,w:.98,leaf:true});wc.doors.push({wall:"front",a:dw,w:.98,leaf:true});st.doors.push({wall:"front",a:ds,w:.98,leaf:true});bunks.doors.push({wall:"hi",a:a-1.5,w:.98,leaf:true},{wall:"back",a:ds,w:.98});
    fl.walls.push({across:true,at:a,from:F.tLo,to:F.tHi,gaps:[D(ds,0,"the store"),D(dw,0,"the washroom"),D(dc,0,"the counting room")]},{across:false,at:e,from:0,to:a-h,gaps:[D(a-1.5,0,"the bunks",-1)]},{across:false,at:q,from:a+h,to:F.D,gaps:[]},{across:false,at:s,from:a+h,to:F.D,gaps:[]});return true;
  }
  P.rooms={house:houseRooms,salon:salonRooms,lodge:lodgeRooms};
  if(!window.THREE)return;
  const THREE=window.THREE,H=(x,z,q)=>C.hash01?C.hash01(x,z,q):.5,WHITE=0xf1ece1,TILE=0xa3603f;
  /* AFTER DARK: warm light up every wall from lamps in the ground, down the gate piers, and up through the
     pool; low lamps along the drive. The washes are one mesh of soft patches laid on the walls, additive,
     brought up with the night (renner.js tick): no light object, one draw. */
  function lights(A,S,way){
    const X=P.x,Z=P.z,W=[],D=[],wash=(x,y,z,w,h,nx,nz,k,c,down)=>W.push({x:X+x,y,z:Z+z,w,h,nx,nz,k,c,down}),row=(q,sides,h,step,off)=>{for(const s of sides){const nx=[0,0,-1,1][s],nz=[-1,1,0,0][s],l=nx?q.d:q.w,n=Math.max(2,Math.round(l/step));for(let i=0;i<n;i++){const t=-l/2+(i+.5)*l/n;wash(q.x+nx*(q.w/2+off)+(nx?0:t),.18,q.z+nz*(q.d/2+off)+(nx?t:0),l/n*1.25,h,nx,nz,.62);}}};
    row(P.house,[2,0,1],7.2,3.9,.3);row(P.house,[3],3,3.9,.3);{const q=P.house;for(let i=0;i<9;i++)wash(q.x+q.w/2+.3,4.15,q.z-q.d/2+(i+.5)*q.d/9,5,3.2,1,0,.5);}
    row(P.salon,[0],3,3.9,.3);row(P.salon,[2,1,3],4,3.9,.3);row(P.lodge,[2,0,1],3,4.4,.3);
    for(const e of [-1,1]){const z=P.gate.z+e*(P.gate.half+.5);wash(P.wall.x1+.6,.1,z,1.5,4.2,1,0,1,null,true);D.push({x:X+P.wall.x1+2.6,z:Z+z,r:5,k:.42});}for(const e of [-14,-9,9,14])wash(P.wall.x1+.25,.1,P.gate.z+e,5,3,1,0,.7);
    {const q=P.garage,w=(q.w-.6)/5;for(let i=0;i<5;i++)wash(q.x-q.w/2+.3+(i+.5)*w,.12,q.z+q.d/2-.33,w,3,0,-1,.9,[1,.82,.6],true);}
    // the pool, lit from under: a sheet of green-blue just over the water
    {const q=P.pool;for(let i=0;i<3;i++)for(const s of [-1,1])D.push({x:X+q.x+s*q.w*.22,z:Z+q.z-q.d/3+i*q.d/3,r:q.w*.27,k:.8,c:[.04,.62,.70]});for(let i=0;i<4;i++)D.push({x:X+q.x,z:Z+q.z-q.d*.36+i*q.d*.24,r:q.w*.46,k:.42,c:[.03,.55,.64]});}
    // the drive: a lamp at knee height every eighteen metres, now left, now right, and what it lights
    const O=C.outskirts,L=O.mats(),K=new O.Frame(A.root,0,0,0,0);let at=0,n=0;for(let i=1;i<way.length;i++){const a=way[i-1],b=way[i],l=Math.hypot(b.x-a.x,b.z-a.z)||1;at+=l;if(at<18||Math.abs(b.z-1900)<24)continue;at=0;const s=n++%2?1:-1,x=b.x-(b.z-a.z)/l*4.5*s,z=b.z+(b.x-a.x)/l*4.5*s,y=F.height(x,z);K.box("iron",x,y+.45,z,.16,.95,.16);K.box("lamp",x,y+.98,z,.24,.2,.24);K.box("iron",x,y+1.11,z,.32,.06,.32);F.lightAt?.(A,x,y+2.6,z,0);D.push({x,z,r:5.4,k:.5});}
    S.wash=F.wash?F.wash(A.root,"Renner's lights",W,D,900):null;
    F.finishPaint(K,{iron:L.paint(0x24272a),lamp:L.glow(0xffe2ae,1.25)},{lamp:false});
  }
  F.southEstate=A=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint||!C.cityMakeBuilding)return;
    const X=P.x,Z=P.z,shells={},S=P.built={A,shells,gate:null,gateCol:null};
    /* ---- THE BUILDINGS: the city's own shells. The house has its rooms from
       city/house_plan.js; the salon, the lodge and the garage get theirs here. */
    const raise=(k,q,storeys,side,opts,rooms)=>{
      const nx=[0,0,1,-1][side],nz=[1,-1,0,0][side],b=C.cityMakeBuilding(A.root,X+q.x,Z+q.z,q.w,q.d,storeys,WHITE,side,opts);if(!b)return null;
      const lot={cx:X+q.x,cz:Z+q.z,i:560,j:0,w:q.w+4,d:q.d+4,wealth:1,building:b,kind:k==="house"?"home":"estate",outskirtsId:"renner-"+k,private:true};
      lot.ownPlan=rooms;b.name="Renner's "+k;b.side=side;b.door={x:lot.cx-nx*(q.w/2-1.6),z:lot.cz-nz*(q.d/2-1.6),nx,nz};A.lots.push(lot);shells[k]=lot;
      if(rooms&&C.cityHouse&&C.cityHouse.furnish)C.cityHouse.furnish(b,lot);
      return b;
    };
    raise("house",P.house,P.house.storeys,3,{facade:"house",stairs:true,fh:3.8,backDoor:{lat:14.6,lat0:16.4,lat1:10.4},dress:{style:"romanvilla",design:"belvedere",stucco:WHITE,roof:TILE,towerSide:1}},houseRooms);
    raise("salon",P.salon,1,0,{facade:"house",stairs:false,fh:4.2,dress:{style:"romanvilla",design:"belvedere",stucco:WHITE,roof:TILE,tower:false,loggia:false}},salonRooms);
    raise("lodge",P.lodge,1,2,{facade:"house",stairs:false,dress:{style:"spanish",stucco:WHITE,roof:TILE}},lodgeRooms);
    // what stands beside them, in their own stucco and tile (city/facades/estate_kit.js): x, z its middle; fn draws in the frame a, b up, c towards the way it looks
    const EK=C.greatHouse,kit=(x,z,nx,nz,fn)=>{if(!EK||!EK.sheet)return;const S=EK.sheet({ground:0});S.at(0,0,0,nz,-nx,nx,nz,()=>fn(S,EK.prof));const g=S.mesh("renner-buildings");g.position.set(X+x,0,Z+z);g.updateMatrix();A.root.add(g);},EAVE={hips:TILE,capLay:"tile",capR:.12,soffit:0x8a6a4a,fascia:0x6e5038,tails:0x6e5038},DRESSED=0xd3c4a4;

    const L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),W=P.wall,G=P.gate,box=(k,x,y,z,w,h,d,ry,rx,rz)=>K.box(k,x,y,z,w,h,d,ry,rx,rz);
    const M={white:L.paint(0xdfd9cc),whiteB:L.paint(0xc9c2b3),cap:L.paint(0x9a6248),stone:L.conc(0xb3ab9b),stoneB:L.conc(0x8e8779),iron:L.paint(0x24272a),steel:L.paint(0x6a7075),wood:L.paint(0x6b4f38),plank:L.paint(0x8a7255),glass:L.paint(0x26343b),tile:L.paint(0x86452f),canvas:L.paint(0xd8cfb8),green:L.paint(0x3f5a40),straw:L.paint(0xb99a55),soil:L.paint(0x4a3a2c),mesh:L.paint(0x868c90),lamp:L.glow(0xffe2ae,1.25),pane:L.glow(0xffd592,.55)};
    // ---- the wall: rendered, a tile coping, a pier every eight metres, a lamp on every other one
    const run=(x0,z0,x1,z1,out)=>{const l=Math.hypot(x1-x0,z1-z0),ax=x0!==x1,mx=(x0+x1)/2,mz=(z0+z1)/2,n=Math.max(1,Math.round(l/8));if(l<.4)return;
      box("white",mx,W.h/2,mz,ax?l:.42,W.h,ax?.42:l);box("whiteB",mx,.3,mz,ax?l:.54,.6,ax?.54:l);box("cap",mx,W.h+.07,mz,ax?l:.66,.14,ax?.66:l);box("cap",mx,W.h+.17,mz,ax?l:.4,.1,ax?.4:l);K.solid(Math.min(x0,x1)-.22,Math.max(x0,x1)+.22,Math.min(z0,z1)-.22,Math.max(z0,z1)+.22,0,W.h+.2);
      for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n;box("whiteB",x,(W.h+.25)/2,z,.7,W.h+.25,.7);box("cap",x,W.h+.32,z,.86,.14,.86);if(i%2===0){box("iron",x,W.h+.55,z,.09,.34,.09);box("lamp",x,W.h+.8,z,.24,.26,.24);box("iron",x,W.h+.96,z,.34,.06,.34);if(i%4===0)F.lightAt?.(A,X+x+(out[0]||0)*-1.6,3,Z+z+(out[1]||0)*-1.6,0);}}
    };
    const sv=P.service;run(W.x0,W.z0,sv.x-sv.half,W.z0,[0,-1]);run(sv.x+sv.half,W.z0,W.x1,W.z0,[0,-1]);run(W.x1,W.z0,W.x1,G.z-G.half,[1,0]);run(W.x1,G.z+G.half,W.x1,W.z1,[1,0]);run(W.x1,W.z1,W.x0,W.z1,[0,1]);
    // the kitchen's own door: steel, a bell, a lamp, two bins inside
    box("whiteB",sv.x,W.h-.35,W.z0,sv.half*2,.7,.42);box("lamp",sv.x,2.62,W.z0-.3,.5,.12,.16);{const k=new O.Frame(new THREE.Group(),0,0,0,0),w=sv.half*2;k.box("steel",w/2,1.2,0,w-.04,2.36,.09);for(const y of [.35,2.05])k.box("iron",w/2,y,-.06,w-.2,.08,.04);k.box("iron",w-.36,1.15,-.1,.06,.3,.06);k.box("iron",w/2,1.62,-.06,.5,.26,.03);const g=F.finishPaint(k,{steel:M.steel,iron:M.iron},{});g.position.set(X+sv.x-sv.half,0,Z+W.z0);g.name="kitchen door";g.userData.dynamic=g.userData.part=true;g.traverse(o=>{o.matrixAutoUpdate=true;});A.root.add(g);const col={minX:X+sv.x-sv.half,maxX:X+sv.x+sv.half,minZ:Z+W.z0-.08,maxZ:Z+W.z0+.08,y0:0,y1:2.4,ref:null};if(C.colliderAdd)C.colliderAdd(col);else C.colliders.push(col);S.svc={g,col};}F.lightAt?.(A,X+sv.x,2.6,Z+W.z0-1.4,0);
    for(const s of [0,1]){box("green",sv.x+3+s*1.1,.6,W.z0+1.1,.8,1.1,.8);box("iron",sv.x+3+s*1.1,1.18,W.z0+1.1,.86,.08,.86);}K.solid(sv.x+2.5,sv.x+4.6,W.z0+.6,W.z0+1.6,0,1.2);
    // ---- the gate: two tall piers, a sheet of steel bars that rolls behind the wall
    for(const s of [-1,1]){const z=G.z+s*(G.half+.5);box("white",W.x1,2.1,z,1.15,4.2,1.15);box("cap",W.x1,4.28,z,1.4,.16,1.4);box("cap",W.x1,4.44,z,.9,.18,.9);box("lamp",W.x1+.64,2.9,z,.12,.5,.24);K.solid(W.x1-.6,W.x1+.6,z-.6,z+.6,0,4.4);F.lightAt?.(A,X+W.x1+2,3.4,Z+z,0);}
    F.board?.(A,"RENNER",1.7,.4,X+W.x1+.24,1.85,Z+G.z-G.half-2.6,Math.PI/2,"#dcd6c8","#2a2c2e");
    {const k=new O.Frame(new THREE.Group(),0,0,0,0),w=G.half*2;k.box("iron",0,.22,0,.09,.14,w);k.box("iron",0,2.9,0,.09,.14,w);k.box("iron",0,1.3,0,.07,.1,w);for(let i=0;i<=26;i++)k.box("iron",0,1.55,-G.half+.06+i*(w-.12)/26,.05,2.7,.05);k.box("steel",0,.75,0,.03,1.0,w-.1);const g=F.finishPaint(k,{iron:M.iron,steel:M.steel},{});g.position.set(X+W.x1,0,Z+G.z);g.name="Renner's gate";g.userData.dynamic=g.userData.part=true;g.traverse(o=>{o.matrixAutoUpdate=true;});A.root.add(g);S.gate=g;S.gateCol={minX:X+W.x1-.12,maxX:X+W.x1+.12,minZ:Z+G.z-G.half,maxZ:Z+G.z+G.half,y0:0,y1:3,ref:null};if(C.colliderAdd)C.colliderAdd(S.gateCol);else C.colliders.push(S.gateCol);}
    // ---- the garage: five bays under one tile roof, open to the court, a lamp in every one
    {const q=P.garage,x0=q.x-q.w/2,z0=q.z-q.d/2,z1=q.z+q.d/2,n=5,w=(q.w-.6)/n,h=3.15;K.solid(x0,x0+q.w,z1-.3,z1,0,h);for(const s of [-1,1]){const x=q.x+s*(q.w/2-.15);K.solid(x-.15,x+.15,z0,z1,0,h);}
      box("stone",q.x,.05,q.z,q.w-.4,.1,q.d+.2);for(let i=0;i<=n;i++)      // (a hand before the piers and the walls all round, not in their plane)
        {const x=x0+.3+i*w;K.solid(x-.3,x+.3,z0,z0+.7,0,h);}for(let i=0;i<n;i++){const x=x0+.3+(i+.5)*w;box("lamp",x,h-.32,q.z+.6,1.2,.06,.18);F.lightAt?.(A,X+x,2.7,Z+q.z+1,0);}
      kit(q.x,q.z,0,-1,(S,PR)=>{
        const a=q.w/2,c=q.d/2,y=h+.42,bays=Array.from({length:n},(_,i)=>{const m=-a+.3+(i+.5)*w;return{t0:m-w/2+.3,t1:m+w/2-.3,y0:-1,y1:h-.05,arch:.72};});
        S.wall(-a,a,0,y,bays,c,"stucco",WHITE,{rev:.7,revCol:WHITE});S.at2(-1,()=>S.wall(-a+.3,a-.3,0,y,bays.map(b=>({...b,noRev:true})),-c+.7,"stucco",WHITE));for(const b of bays)S.surround({...b,y0:0},c,.17,.05,DRESSED,{key:true});
        for(const s of [-1,1]){const x=s*a;S.box(Math.min(x,x-s*.3),Math.max(x,x-s*.3),0,y,-c,c-.001,"stucco",WHITE,"btf");}S.box(-a+.3,a-.3,0,y,-c,-c+.3,"stucco",WHITE,"btlr");
        S.sweep([[-a,-c],[-a,c],[a,c],[a,-c]],y-.24,PR.cornice(.22,.14),"plain",DRESSED,{open:true});S.poly([[-a+.3,h+.2,-c+.3],[a-.3,h+.2,-c+.3],[a-.3,h+.2,c-.7],[-a+.3,h+.2,c-.7]],"boards",0x8a6a4a);
        for(let i=0;i<=n;i++){const m=-a+.3+i*w;S.box(m-.42,m+.42,0,.5,c,c+.06,"plain",DRESSED,"kb");}
        S.hip(-a,a,-c,c,y,[[-.6,0],[c,(c+.6)*.4]],"tile",TILE,EAVE);});K.plat(x0,x0+q.w,z0,z1,h+1.2);
      // what a man needs who looks after five cars: a bench along the back, a drum, a jack
      box("wood",q.x-9,.9,z1-.7,4.4,.08,.7);for(const e of [-2,0,2])box("wood",q.x-9+e,.45,z1-.7,.1,.9,.6);box("iron",q.x-9,1.7,z1-.34,3.8,.9,.05);for(let i=0;i<9;i++)box("steel",q.x-10.6+i*.4,1.7+.1*(i%3),z1-.3,.05,.34+.08*(i%2),.03);for(const e of [0,.7])K.cyl(e?"green":"iron",q.x+14+e*.2,.55,z1-.8-e,.29,.29,.88,12);}
    // the man at the gate has a hut with a window on the drive
    {const q=P.gatehouse,x=q.x,z=q.z;F.hut(K,{x,z,w:q.w,d:q.d,h:2.87,face:"x-",at:.6,dw:1,dh:2.1,wall:"white",leaf:"wood",iron:"iron",floor:"stone",windows:[["left",0,2.6,1.25,2.25]]});
      kit(x,z,1,0,(S,PR)=>{const a=q.d/2,c=q.w/2;S.sweep([[-a,-c],[-a,c],[a,c],[a,-c]],2.68,PR.cornice(.24,.16),"plain",DRESSED,{closed:true});S.hip(-a,a,-c,c,2.92,[[-.5,0],[c,(c+.5)*.45]],"tile",TILE,EAVE);S.finial(0,0,2.9+(c+.5)*.45,.7,DRESSED);S.poly([[-a,2.89,-c],[a,2.89,-c],[a,2.89,c],[-a,2.89,c]],"boards",0x9a7450);});box("lamp",x,2.6,z-q.d/2-.12,1.2,.1,.14);F.lightAt?.(A,X+x,2.7,Z+z-q.d/2-1.4,0);}
    // ---- the court: gravel, a round of stone with an old tree in it
    F.patch?.(A.root,[{path:[[X+57,Z-30],[X+36,Z-30],[X+20,Z-25],[X+10,Z-14]],half:4.4},{x:X+P.court.x,z:Z+P.court.z,w:33,d:33},{path:[[X+12,Z+14],[X+18,Z+28],[X+20,Z+40]],half:6},{x:X+P.garage.x,z:Z+P.garage.z-9.6,w:P.garage.w+3,d:12},{path:[[X+18,Z+4],[X+35,Z+11]],half:1.9},{path:[[X+36,Z-28],[X+44,Z-36],[X+44,Z-41]],half:1.8}],"marl");
    {const q=P.court;K.cyl("stoneB",q.x,.26,q.z,4.1,4.2,.52,28);K.cyl("soil",q.x,.5,q.z,3.7,3.7,.08,28);K.solid(q.x-3.7,q.x+3.7,q.z-3.7,q.z+3.7,0,.52);for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;box("lamp",q.x+Math.cos(a)*3.2,.62,q.z+Math.sin(a)*3.2,.16,.16,.16);}F.lightAt?.(A,X+q.x,2.4,Z+q.z+3,0);}
    // ---- the loggia that joins the two arms of the L: a tile roof from the salon's wall to the house's, on columns past its end, open to the water
    {const x0=-42,x1=-12,z0=P.house.z+P.house.d/2,z1=P.salon.z-P.salon.d/2,zc=(z0+z1)/2,d=z1-z0,E=3.3,posts=[];for(let i=0;i<=5;i++){const x=x0+(x1-x0)*i/5;for(const z of [z0+.5]){if(x<P.house.x+P.house.w/2+.3)continue;posts.push([x,z]);K.solid(x-.24,x+.24,z-.24,z+.24,0,3.2);}}kit(-27,zc,1,0,(S,PR)=>{
        const c=(x1-x0)/2+.4,a=d/2-.1;                                                             // a runs north from the salon's wall to the house's, c east along the roof
        for(const [x,z] of posts)S.column(zc-z,x+27,0,E-.3,.2,DRESSED,{order:"tuscan"});for(const s of [-1,1])S.box(s*a-(s>0?.62:0),s*a+(s>0?0:.3),E-.3,E,-c+.02,c-.02,"plain",WHITE,"t");for(const s of [-1,1])S.box(-a+.3,a-.62,E-.3,E,s>0?c-.42:-c+.02,s>0?c-.02:-c+.42,"plain",WHITE,"t");
        S.gable(-a,a,-c,c,E,a*.34,"tile",TILE,{over:0,verge:.35,vergeB:.35,trim:0x6e5038,soffit:0x8a6a4a,wallLay:"stucco",wallCol:WHITE,wallC:-.02,caps:TILE,capLay:"tile",capR:.12,board:.2});
        // from underneath: its boards, and the two gables' inner faces
        {const t=E+a*.34-.03;for(const s of [-1,1]){const v=[[s*a,E-.03,-c],[0,t,-c],[0,t,c],[s*a,E-.03,c]];S.poly(s<0?v:v.reverse(),"boards",0x9a7450);}const g=[[-a,E-.03],[a,E-.03],[0,t]];S.panel(g,-c+.03,"stucco",WHITE);S.at2(-1,()=>S.panel(g,-c+.03,"stucco",WHITE));}
        for(let i=0,m=9;i<=m;i++){const z=-c+.5+(2*c-1)*i/m;S.beam([-a,E+.02,z],[a,E+.02,z],.16,.2,"wood",0x6e5038);}});for(const x of [-36,-27,-18]){box("lamp",x,3.1,zc,.34,.1,.34);F.lightAt?.(A,X+x,3,Z+zc,0);}F.patch?.(A.root,[{x:X-27,z:Z+zc,w:32,d:d+1}],"terrace");}
    // ---- the terrace on the water. Keep the party guests and the night
    // watch on level ground, with a clear walk from the house to the boat.
    const pots=[];
    {const [x0,x1,z0,z1]=P.terrace;F.patch?.(A.root,[{x:X+(x0+x1)/2,z:Z+(z0+z1)/2,w:x1-x0+1,d:z1-z0},{x:X-58,z:Z-42,w:28,d:26}],"terrace");
      const q=P.pool,hw=q.w/2,hd=q.d/2;
      C.cityPools?.add?.(A.root,"renner",X+q.x,.07,Z+q.z,q.w,q.d,2.2);
      const slab=(x,z,w,d)=>box("stone",x,.035,z,w,.07,d);
      for(const s of [-1,1]){
        // Inlaid coping, an open basin and a dry strip on all four sides.
        box("stone",q.x+s*(hw+.25),.06,q.z,.5,.12,q.d+1);
        box("stone",q.x,.06,q.z+s*(hd+.25),q.w,.12,.5);
        box("glass",q.x+s*(hw+.1),.124,q.z,.06,.008,q.d+.26);
        box("glass",q.x,.124,q.z+s*(hd+.1),q.w+.14,.008,.06);
        slab(q.x+s*(hw+1.5),q.z,2,q.d+1);
        slab(q.x,q.z+s*(hd+1.5),q.w+5,2);
      }
      // Stainless returns flank the south climb-out, leaving the centre free.
      for(const s of [-1,1]){
        const x=q.x+s*.43,z=q.z+hd;
        const arc=[[-.1,.07],[-.1,.9],[.05,1.02],[.43,1.02],[.59,.9],[.59,.07]];
        for(let i=1;i<arc.length;i++){
          const [a,h]=arc[i-1],[b,k]=arc[i];
          K.rod("steel",x,h,z+a,x,k,z+b,.036,7);
        }
      }
      // The timber shade and the parasols use the estate's existing batches.
      // Face west with the garden deck chairs' seat height. Keep the table
      // between the cushions so both stand-up spots stay open.
      function pair(x,z,shade){
        slab(x,z,4.8,5.6);
        for(const s of [-1,1]){
          const v=z+s*1.14;
          for(const a of [-1,1]){
            box("wood",x+.29*a,.22,v,.075,.3,.76);
            box("plank",x,.37,v+a*.36,.86,.1,.075);
          }
          box("canvas",x,.406,v,.84,.088,.68);
          box(shade?"green":"tile",x+.42,.75,v,.12,.72,.78,0,0,-.23);
          box("canvas",x+.408,.97,v,.14,.19,.58,0,0,-.23);
          K.solid(x+.28,x+.55,v-.38,v+.38,.07,1.08);
          C.propRegisterSeat?.(X+x,.07,Z+v,-Math.PI/2,"deck",shells.house,{cushion:.38});
        }
        K.cyl("wood",x,.28,z,.15,.29,.42,8);
        K.cyl("white",x,.52,z,.48,.48,.08,12);
        K.solid(x-.39,x+.39,z-.39,z+.39,.07,.56);
        K.cyl("tile",x-.16,.64,z+.16,.075,.06,.16,8);
        K.cyl("glass",x+.16,.75,z-.16,.062,.075,.38,8);
        if(!shade){
          K.cyl("wood",x,1.71,z,.041,.05,2.3,8);
          K.cyl("canvas",x,2.52,z,.11,2.14,.68,12);
          K.cyl("green",x,2.14,z,2.14,2.14,.08,12);
          K.cyl("tile",x,2.9,z,.07,.11,.09,8);
        }else{
          for(const a of [-1,1]){
            for(const b of [-1,1]){
              const u=x+a*1.94,v=z+b*2.28;
              box("wood",u,1.42,v,.19,2.7,.19);
              K.solid(u-.1,u+.1,v-.1,v+.1,.07,2.77);
            }
            box("plank",x+a*1.94,2.88,z,.19,.22,5.48);
          }
          for(let i=-6;i<=6;i++)box("wood",x,3.06,z+i*.42,4.8,.14,.25);
          box("canvas",x,2.92,z,3.68,.05,4.6);
        }
      }
      pair(q.x+hw+5,q.z-4.9,false);
      pair(q.x+hw+5,q.z+4.9,false);
      pair(-60,18,true);
      // Broad limestone paths meet the first stone step without an exposed
      // strip of dirt. The seaward corners stay open for the quay patrol.
      const l=P.landing.z,walk=(l-1.4-20)/2,length=l-1.4+20;
      slab(-47.2,walk,2.8,length);
      const back=shells.house?.building?.backDoor;
      if(back)slab(-44.15,P.house.z+back.z,3.3,2.6);
      slab(-51.05,q.z,4.9,2.8);
      slab(-53.1,18,9,2.8);
      slab(-58.9,l,26.2,2.8);
      for(const s of [-1,1]){
        box("tile",-47.2+s*1.24,.074,walk,.08,.008,length);
        box("tile",-58.9,.074,l+s*1.24,26.2,.008,.08);
      }
      for(const [x,z] of [[-66,-22],[-53,-22],[-66,2],[-53,2],[-64,14],[-64,22],[-51,14],[-51,22],[-51,34],[-65,36]]){
        K.cyl("cap",x,.55,z,.82,.55,1.1,10);
        K.cyl("tile",x,1.06,z,.87,.87,.18,10);
        K.cyl("soil",x,1.155,z,.75,.75,.02,10);
        K.solid(x-.69,x+.69,z-.69,z+.69,0,1.15);
        pots.push({x:X+x,z:Z+z,y:1.15,h:4.1+H(x,z,37)*1.6,tint:.92});
      }
      // the balustrade along the quay, open at the landing
      const rail=(a,b)=>{const l=b-a,n=Math.round(l/.62);box("stone",-72.6,.95,(a+b)/2,.34,.14,l);box("stone",-72.6,.14,(a+b)/2,.36,.2,l);for(let i=0;i<=n;i++)K.cyl("whiteB",-72.6,.55,a+l*i/n,.075,.1,.66,7);K.solid(-72.8,-72.4,a,b,0,1);};rail(-55,P.landing.z-1.8);rail(P.landing.z+1.8,55);
      for(let i=0;i<6;i++){const z=-46+i*18.4;if(Math.abs(z-P.landing.z)<3)continue;box("whiteB",-72.6,.62,z,.7,1.24,.7);K.cyl("iron",-72.6,2.1,z,.05,.07,1.9,8);box("lamp",-72.6,3.1,z,.3,.34,.3);F.lightAt?.(A,X-71,3,Z+z,0);}
      box("stoneB",-73.6,-1.5,0,.9,3.1,112);
      // the landing: planks out over the water, a ladder, two posts to tie up to
      {
        const {z,len}=P.landing,n=Math.ceil(len/.34),start=-73,xe=start-len;
        // Carry the boards all the way to the last stone step.
        for(let i=0;i<n;i++)box(i%5?"plank":"wood",start-(i+.5)*len/n,.39,z,len/n-.009,.06,3);
        for(const s of [-1,1]){
          box("wood",start-len/2,.26,z+s*1.25,len,.2,.18);
          for(let t=1;t<len;t+=3.6)K.cyl("wood",start-t,-1.78,z+s*1.35,.14,.16,4.2,9);
          K.cyl("wood",xe+.3,-1.4,z+s*1.35,.15,.16,5.2,9);
          K.cyl("white",xe+.3,1.16,z+s*1.35,.16,.16,.14,9);
          for(const a of [-1,1]){
            const x=start-len*.55+a*2.4;
            box("steel",x,.48,z+s*1.32,.1,.14,.1);
            box("steel",x,.57,z+s*1.32,.4,.06,.08);
            K.cyl("whiteB",x,-.06,z+s*1.59,.11,.11,.62,9);
            K.cyl("iron",x,.21,z+s*1.59,.116,.116,.08,9);
          }
          // Stainless grab rails return to the planks behind the ladder.
          K.cyl("steel",xe-.1,-.48,z+s*.33,.038,.038,2.88,9);
          box("steel",xe+.11,.95,z+s*.33,.49,.076,.076);
          box("steel",xe+.33,.68,z+s*.33,.076,.56,.076);
        }
        for(let i=0;i<7;i++)box("wood",xe-.1,.23-i*.29,z,.13,.058,.66);
        K.plat(xe,start,z-1.5,z+1.5,.42);
        box("stone",-72.5,.1,z,1,.2,3.2);
        box("lamp",xe+.3,1.34,z+1.35,.26,.24,.26);
        box("iron",xe+.3,1.49,z+1.35,.34,.06,.34);
        F.lightAt?.(A,X+xe+1,2.4,Z+z,0);
        C.fishSpotRegister?.(X+xe+1.2,Z+z,{name:P.name,face:-Math.PI/2,y:.42,water:{x:X+xe-7,z:Z+z}});
      }
    }
    // ---- the kennels: four runs of mesh, a hut in each, a roof over the back
    {const q=P.kennels,x0=q.x-q.w/2,z0=q.z-q.d/2,n=4,w=q.w/n;F.patch?.(A.root,[{x:X+q.x,z:Z+q.z,w:q.w+2,d:q.d+3}],"slabs");for(let i=0;i<=n;i++){const x=x0+i*w;for(const y of [.1,1.1,2.1])box("mesh",x,y,q.z,.05,.05,q.d);for(let j=0;j<=4;j++)box("mesh",x,1.05,z0+j*q.d/4,.05,2.1,.05);K.solid(x-.05,x+.05,z0,z0+q.d,0,2.1);}S.pens=[];
      for(let i=0;i<n;i++){const k=new O.Frame(new THREE.Group(),0,0,0,0),gw=w-.1;for(const y of [.1,1.1,2.1])k.box("mesh",gw/2,y,0,gw,.05,.05);for(let j=0;j<=11;j++)k.box("mesh",gw*j/11,1.1,0,.022,2,.022);k.box("steel",gw-.14,1.05,.04,.16,.1,.06);const g=F.finishPaint(k,{mesh:M.mesh,steel:M.steel},{});g.position.set(X+x0+i*w+.05,0,Z+z0+q.d);g.name="kennel gate";g.userData.dynamic=g.userData.part=true;g.traverse(o=>{o.matrixAutoUpdate=true;});A.root.add(g);const col={minX:X+x0+i*w,maxX:X+x0+(i+1)*w,minZ:Z+z0+q.d-.05,maxZ:Z+z0+q.d+.05,y0:0,y1:2.1,ref:null};if(C.colliderAdd)C.colliderAdd(col);else C.colliders.push(col);S.pens.push({gate:g,col,live:true,x:X+x0+(i+.5)*w,z:Z+z0+5});}
      for(let i=0;i<n;i++){const x=x0+(i+.5)*w;box("wood",x,.55,z0+1.3,1.7,1.0,1.5);box("tile",x,1.15,z0+1.3,2,.12,1.8,0,.08);box("iron",x,.45,z0+2.07,.6,.7,.04);box("steel",x+1.2,.08,z0+q.d-1,.4,.14,.4);K.solid(x-.85,x+.85,z0+.5,z0+2.1,0,1.2);}box("tile",q.x,2.4,z0+1.4,q.w+.6,.12,3.4,0,-.07);}
    // ---- behind the kennels: old sleepers stacked against the wall outside, straw for the runs inside
    for(let j=0;j<4;j++)for(let i=0;i<4;i++)box(i%2?"wood":"plank",36,.13+j*.26,W.z0-.55-i*.31,2.6-.12*((i+j)%3),.24,.28,((i*7+j*3)%5-2)*.012);K.solid(34.7,37.3,W.z0-1.7,W.z0-.4,0,1.04);K.plat(34.7,37.3,W.z0-1.7,W.z0-.4,1.04);
    for(const [a,b,c] of [[35.2,.28,0],[36.6,.28,0],[35.9,.84,0],[35.2,.28,.95],[36.6,.28,.95]])box("straw",a,b,W.z0+.85+c,1.32,.54,.86);K.solid(34.5,37.3,W.z0+.4,W.z0+1.3,0,1.1);K.plat(34.5,37.3,W.z0+.4,W.z0+1.3,1.1);K.solid(34.5,37.3,W.z0+1.3,W.z0+2.25,0,.56);K.plat(34.5,37.3,W.z0+1.3,W.z0+2.25,.56);
    // ---- beds along the walls and either side of the way from the gate: a dwarf wall of the hill's own stone, earth, what flowers in it
    {const beds=[[-12.5,-16.6,1.1,9],[-7.6,-20.6,9,1.1],[22.4,-9.6,1.1,13],[22.4,15,1.1,9],[-12.5,14.4,1.1,8],[-4,19.4,16,1.1],[-10,-52.6,14,1.4],[24,-52.6,14,1.4],[W.x1-2,-2,1.4,22]];kit(0,0,0,1,S=>{for(const [x,z,w,d] of beds){const a0=x-w/2,a1=x+w/2,c0=z-d/2,c1=z+d/2,L=Math.max(w,d),n=Math.round(L/1.05);S.box(a0,a1,-.1,.44,c0,c1,"rubble",0xb0a48c,"bt");for(const q of [[a0-.03,a1+.03,c0-.03,c0+.2],[a0-.03,a1+.03,c1-.2,c1+.03],[a0-.03,a0+.2,c0+.2,c1-.2],[a1-.2,a1+.03,c0+.2,c1-.2]])S.box(q[0],q[1],.44,.5,q[2],q[3],"flags",0xc4b89e,"b");S.box(a0+.2,a1-.2,.38,.41,c0+.2,c1-.2,"plain",0x4a3a2c,"b");for(let i=0;i<n;i++){const u=(i+.5)/n*(L-.7)+.35-L/2;S.bloom(w>d?x+u:x,.66,w>d?z:z+u,.4,.36,0x5a7344,[0xa03a6a,0xd8d2c4,0x8a6ab0][i%3],i,11,.07);}}});for(const [x,z,w,d] of beds)K.solid(x-w/2,x+w/2,z-d/2,z+d/2,0,.5);}
    F.finishPaint(K,M,{lamp:false,pane:false});
    if(C.markCollidersDirty)C.markCollidersDirty();
    // ---- what grows: cypresses by the drive and the house, a fig in the court, pines and scrub on the hill
    const way=F.rennerDrive(),cy=pots,hill=[],scrub=[],near=(x,z)=>{let d=1e9;for(const p of way)d=Math.min(d,Math.hypot(p.x-x,p.z-z));return d;};
    F.along?.(way.map(p=>[p.x,p.z]),13,6).forEach((p,i)=>{for(const s of [-1,1]){const x=p.x-p.uz*s*6.4,z=p.z+p.ux*s*6.4;if(F.rennerReach(x,z)<6||Math.abs(z-1900)<20||x-X<116&&z-Z>-90)continue;cy.push({x,z,y:F.height(x,z),h:7.5+3*H(x,z,61),tint:.9+.2*H(x,z,62)});}});
    for(const [x,z] of [[-20,-26],[-8.6,12],[30,-21],[22,20],[48,-8],[-47,48],[-8,40],[2,50],[-60,-50],[-40,-50]])cy.push({x:X+x,z:Z+z,y:0,h:8+3*H(x,z,63),tint:.95});
    const step=C.deviceClass==="phone"?15:10.5;for(let x=-90;x<=150;x+=step)for(let z=-150;z<=150;z+=step){const u=X+x+(H(x,z,64)-.5)*step*.8,v=Z+z+(H(z,x,65)-.5)*step*.8,d=F.rennerReach(u,v);if(d<11||d>95||F.coast(u,v)<4||near(u,v)<15||u-X>56&&u-X<128&&v-Z>-84&&v-Z<10)continue;                      // (from the last bend one sees the house whole)
      const h=H(u,v,66);if(h<.52)hill.push({x:u,z:v,y:F.height(u,v),h:6+6*H(u,v,67),tint:.85+.3*H(v,u,68)});else if(h<.86)scrub.push({x:u,z:v,y:F.height(u,v),h:.9+.9*H(u,v,69),tint:.9});}
    F.grow?.(A.root,"cypress",cy);F.grow?.(A.root,"apple",[{x:X+P.court.x,z:Z+P.court.z,y:.45,h:8.2,tint:.8}]);F.grow?.(A.root,"fir",hill);F.grow?.(A.root,"sage",scrub);
    // ---- the drive: one car wide and a bit, over the rise and down
    F.ribbon?.(A.root,[{pts:way.map(p=>[p.x,p.z]),half:3.3,land:1,fade0:2,fade1:3}],"avenue",1);
    {const k=new O.Frame(A.root,0,0,0,0),a=way[3];for(const s of [-1,1]){const x=a.x+s*5,z=a.z+2,y=F.height(x,z);k.box("white",x,y+1.1,z,1,2.2,1);k.box("cap",x,y+2.28,z,1.25,.16,1.25);k.solid(x-.5,x+.5,z-.5,z+.5,y,y+2.3);}F.finishPaint(k,{white:M.white,cap:M.cap},{});F.board?.(A,"PRIVATE",.86,.3,a.x+5,F.height(a.x+5,a.z+2)+1.6,a.z+1.48,Math.PI,"#dcd6c8","#2a2c2e");F.lightAt?.(A,a.x+3,3,a.z,0);}
    // what stands in the bays, nose out; and the men's truck by their door
    if(F.parked){const q=P.garage;[["Vitesse Millenne",0x1c2a3a],["Falcone Tempesta",0x8f1f1c],["Adler Kanzler",0x14161a],["Falcone Lido",0xd8cfae],["Falcone Rondine",0x4e6a5a]].forEach((c,i)=>F.parked.push({x:X+q.x-q.w/2+.3+(i+.5)*(q.w-.6)/5,z:Z+q.z-.2,face:Math.PI,model:c[0],color:c[1],A,car:null,renner:i+1,when:i===2?()=>!P.now().away:null}));F.parked.push({x:X+30.5,z:Z-1,face:0,model:"Voltra Colossus",color:0x1d2022,A,car:null});}
    if(F.parked)F.parked.push({x:X-73-P.landing.len*.55,z:Z+P.landing.z+3.1,face:-Math.PI/2,model:"Speedboat",A,car:null,wet:true});
    lights(A,S,way);
    F.rennerLife?.(S);
    return S;
  };
})(window.CBZ);

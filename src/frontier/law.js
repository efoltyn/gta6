/* The law outside Juniper: every drawn town has its sheriff.

   There was one police station in the world, and everybody who answered a call
   walked there from it: three stars in Red Bluff, and the nearest officer was two
   kilometres off, on foot. Now the call is answered from the office nearest to you
   (towns.js `law`), by as many as a small office has, out of its own door. Two
   deputies stand on its step, their cruiser is at the kerb, and one car goes round
   the town. Juniper keeps its precinct, and with it the chief, the helicopter and
   the armoured truck: those come from the city, and take as long as that takes.

     F.lawPlan(i)              where town i's law stands (checks read it), or null
     F.lawStation(p, stars)    the office that answers for p, as city/police.js
                               spawnCop reads a station; .full when nobody is left
     F.deputize(cop, station)  one of its men
     F.lawRuns()               the cars on their way to a call: far off, or after a
                               man in a car, two of them drive, bar and siren on, and
                               get out where you are (police.js: a cruiser is its crew)
     F.lawBeat(near)           a place on a road in this town for a patrol car to
                               start from, when it has none                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const REACH=900,OUT=[2,2,3,5,7,9],PLANS={},FAR=170,RUNS=[];
  F.lawPlan=i=>{
    if(i in PLANS)return PLANS[i];const L=F.layoutOf(i),l=L&&L.lots.find(l=>l.pick&&l.pick.law);if(!l)return PLANS[i]=null;
    const d=l.door,tx=-d.nz,tz=d.nx,lane=L.lanes.find(s=>s.name===l.street),H=l.laneGap;let ux=tx,uz=tz,bd=1e9;
    if(lane)for(let k=1;k<lane.pts.length;k++){const a=lane.pts[k-1],b=lane.pts[k],m=Math.hypot((a[0]+b[0])/2-l.laneTarget.x,(a[1]+b[1])/2-l.laneTarget.z);if(m<bd){bd=m;const n=Math.hypot(b[0]-a[0],b[1]-a[1])||1;ux=(b[0]-a[0])/n;uz=(b[1]-a[1])/n;}}
    // the cruiser: at the kerb a little way along, on the side the street has room; on a highway, off the road in front of the office
    const park=(L.def.park||[]).map(q=>[F.places[i][1]+q[0],F.places[i][2]+q[1]]),solid=L.lots.concat(L.dead),spot=s=>{const x=l.laneTarget.x+ux*s+d.nx*(lane?1.25:-Math.min(2.4,H*.5)),z=l.laneTarget.z+uz*s+d.nz*(lane?1.25:-Math.min(2.4,H*.5));return{x,z,face:Math.atan2(ux,uz),free:park.every(q=>Math.hypot(q[0]-x,q[1]-z)>5.6)&&!solid.some(o=>Math.abs(o.cx-x)<o.w/2+2.6&&Math.abs(o.cz-z)<o.d/2+2.6)&&(!F.coast||F.coast(x,z)>3)};};
    const car=[6.5,-6.5,9,-9,12,-12].map(spot).find(q=>q.free)||null;
    return PLANS[i]={town:i,name:l.pick.name,lot:l,x:d.x,z:d.z,
      posts:[-1,1].map(s=>({x:d.x+tx*s*2.3+d.nx*1.5,z:d.z+tz*s*2.3+d.nz*1.5,fx:d.nx,fz:d.nz})),
      exits:[[d.x,d.z,d.nx,d.nz],...[-1,1].map(s=>{const w=(d.nx?l.d:l.w)/2;return[l.cx+tx*s*w,l.cz+tz*s*w,tx*s,tz*s];}),[l.cx-d.nx*l.w/2,l.cz-d.nz*l.d/2,-d.nx,-d.nz]]
        .map((q,k)=>({x:q[0],z:q[1],nx:q[2],nz:q[3],rear:k===3})).filter((q,k)=>{const x=q.x+q.nx*1.8,z=q.z+q.nz*1.8;return!k||!solid.some(o=>o!==l&&Math.abs(o.cx-x)<o.w/2+1&&Math.abs(o.cz-z)<o.d/2+1);}).filter((q,k,L)=>!q.rear||L.length<3),car};     // (from behind the house only when no side is free: nobody finds his way round two corners)
  };
  // its place at the kerb is marked out for it: three lines and a sign on the pavement (K: the town's own kit, at x0, z0)
  F.lawBay=(K,A,i,x0,z0)=>{
    const p=F.lawPlan(i),q=p&&p.car;if(!q)return;const d=p.lot.door,s=Math.sin(q.face),c=Math.cos(q.face),o=(d.nx*c-d.nz*s)<0?-1:1,at=(a,b)=>[q.x+s*a+c*o*b,q.z+c*a-s*o*b];      // (a along the kerb, b out into the street)
    const paved=F.layoutOf(i).lanes.some(l=>l.name===p.lot.street);
    if(paved){const line=(a,b,w,l)=>{const [x,z]=at(a,b);K.box("clA",x-x0,.076,z-z0,w,.012,l,q.face);};line(0,1.22,.1,6.1);line(3,.02,2.5,.1);line(-3,.02,2.5,.1);}
    const lay=F.layoutOf(i),far=a=>{const [x,z]=at(a,-1.75);return Math.hypot(x-d.x,z-d.z);},
      // (the pole: at the end of the bay away from the door, as far back as it takes to be off every street and out of every house)
      clear=([x,z])=>F.roadGap(x,z)>11.4&&!lay.lots.concat(lay.dead).some(l=>Math.abs(x-l.cx)<l.w/2&&Math.abs(z-l.cz)<l.d/2)&&!lay.lanes.some(l=>l.pts.some((p,k)=>{if(!k)return false;const a=l.pts[k-1],u=p[0]-a[0],v=p[1]-a[1],m=Math.max(0,Math.min(1,((x-a[0])*u+(z-a[1])*v)/(u*u+v*v||1)));return Math.hypot(x-a[0]-u*m,z-a[1]-v*m)<l.half+.3;})),
      end=far(3.3)>far(-3.3)?3.3:-3.3,pole=[end,-end].flatMap(a=>[1.75,2.1,2.5,3,3.6,4.3].map(b=>at(a,-b))).find(clear),t=/POLICE/i.test(p.name)?"POLICE":"SHERIFF",f=Math.atan2(c*o,-s*o);
    if(pole){const [x,z]=pole;K.cyl("steel",x-x0,1.15,z-z0,.03,.03,2.3,8);K.solid(x-x0-.05,x-x0+.05,z-z0-.05,z-z0+.05,0,2.3);
      F.board&&F.board(A,t+" ONLY",.62,.3,x+c*o*.04,2.08,z-s*o*.04,f,"#f2f0ea","#1d3a7a");}
    // three posts on the kerb line keep a bumper off the pavement
    if(paved&&C.wallFix)for(const a of [-1.9,0,1.9]){const [x,z]=at(a,-1.6);C.wallFix.hang(K.root,"bollard",x,.03,z,c*o,-s*o);K.solid(x-x0-.09,x-x0+.09,z-z0-.09,z-z0+.09,0,1.05);}
  };
  F.lawAt=(x,z)=>{
    // whose ground it is, his police: nobody comes over a border for it (lands.js)
    if(F.lands){const i=F.lands.at(x,z);if(i===0||i===F.lands.KESH)return null;const p=i>0?F.lawPlan(i):null;if(i>0)return p;}
    let best=null,bd=REACH;for(let i=0;i<F.places.length;i++){const [,px,pz]=F.places[i];if(Math.abs(px-x)>REACH+400||Math.abs(pz-z)>REACH+400)continue;const p=F.lawPlan(i);if(!p)continue;const d=Math.hypot(p.x-x,p.z-z);if(d<bd){bd=d;best=p;}}
    const pc=C.cityPrecinct&&C.cityPrecinct();return best&&pc&&Math.hypot(pc.x-x,pc.z-z)<bd?null:best;
  };
  const mine=(p,posted)=>(C.cityCops||[]).filter(c=>!c.dead&&c._office===p.town&&!!c._post===!!posted);
  F.lawStation=(pos,stars)=>{
    if(F.lands&&F.lands.at(pos.x,pos.z)!==0&&!F.lawAt(pos.x,pos.z))return{full:true,x:1e6,z:1e6};                       // (nobody's sheriff: their soldiers)
    const p=F.lawAt(pos.x,pos.z);if(!p)return null;const l=p.lot;
    // where the next man walks out: the front step, or round the side or the back when you are looking at it. (Not from
    // the hall: the front door does not open for an officer, and all five stood behind it.) Nowhere unseen: in a moment
    const w=p.exits.find(q=>!C.npcMintSafe||C.npcMintSafe(q.x+q.nx*1.8,q.z+q.nz*1.8,14));
    return{x:(w||p).x,z:(w||p).z,name:p.name,sheriff:p,full:!w||mine(p,false).length+(RUNS.some(r=>r.p===p&&r.phase==="go")?2:0)>=OUT[Math.max(0,Math.min(5,stars|0))],
      lot:{cx:w?w.x-w.nx:l.cx,cz:w?w.z-w.nz:l.cz,building:{door:{x:p.x,z:p.z,nx:l.door.nx,nz:l.door.nz},h:4.2}}};
  };
  /* EVERY COUNTRY ITS OWN POLICE: the shirt and the trousers of each (the last: Kesh's, on the other side of the fence).
     What they are called is the sign over their door: a sheriff has deputies, everybody else has officers. */
  // (a hex is light here, not paint: it is seen lighter than it is written)
  const FORCE=[[0x2c4268,0x141f33],/*Salt Flats: khaki*/[0x8a7752,0x3a2d1e],/*Pinecrest: forest green*/[0x3d4a34,0x1f2a1e],/*Westhaven: grey blue*/[0x7e94a8,0x1a2333],/*Cape Harbor: navy*/[0x16203a,0x0d1322],/*Lantern Key: white*/[0xb9b6a8,0x1a2740],/*Coldwater: slate*/[0x4a525a,0x1c2024],
    /*Mesa Verde: sand*/[0x9a8358,0x2b1f14],/*Red Bluff: russet*/[0x5c3526,0x241a14],/*Iron Pass: black*/[0x1c1d20,0x101113],/*Marigold: straw*/[0x94743c,0x2a2a2c],/*Copper Bend: brown*/[0x6a4a30,0x241b14],/*Southport: white*/[0xb4b8b4,0x123038],/*Orchard Row: olive*/[0x5a6038,0x2a2a1c],
    /*Rivergate: blue*/[0x1f2c4c,0x12182a],/*Timberline: drab*/[0x3c4428,0x22261a],/*Port Dawn: light blue*/[0x6f8fae,0x142036],/*Kesh*/[0x9a8560,0x6a5838]],UNI=[];
  const rank=i=>{const p=F.places[i]&&F.lawPlan(i),t=p&&C.cityLawOffice&&C.cityLawOffice({kind:"security",name:p.name});return t?t.rank:"Officer";};
  function uniform(i){if(UNI[i])return UNI[i];const K=C.cityOutfitCatalog&&C.cityOutfitCatalog(),b=K&&K.sheriff,f=FORCE[i];if(!b||!f)return null;const [s,d]=f;return UNI[i]=Object.assign({},b,{name:rank(i)+"'s uniform",capColor:d,colors:Object.assign({},b.colors,{torso:s,arms:s,collar:d,legs:d})});}
  // the uniform alone (the one behind the desk: city/peds.js)
  F.lawDress=(c,i)=>{const u=uniform(i);if(!u)return false;c._wornOutfit=u;const f=C.cityRedressSoon||C.cityRedressPed;if(f){try{f(c);}catch(e){}}return true;};
  F.deputize=(c,st)=>{const i=(st.sheriff||st).town;c._office=i;c.job="sheriff's deputy";c._rankWord=rank(i);c.name=C.cityBadgeName?C.cityBadgeName(c):c._rankWord;F.lawDress(c,i);return c;};
  /* THE WAY OVER A TOWN'S STREETS from one place to another: its own lines and the
     highways through it, joined where one runs into the other; the shortest, kept to
     the right. Points {x, z}, or null.                                              */
  const NETS={};
  function net(i){
    if(NETS[i])return NETS[i];const L=F.layoutOf(i),[,cx,cz]=F.places[i],N=[],J=[],E=[],LN=[];
    const line=(pts,id)=>{const a=N.length;let last=null;pts.forEach((q,k)=>{if(last&&k<pts.length-1&&Math.hypot(q[0]-last[0],q[1]-last[1])<7)return;N.push([q[0],q[1],id]);J.push([]);last=q;});E.push(a,N.length-1);LN.push({id,at:Array.from({length:N.length-a},(_,k)=>[k,a+k])});};
    L.lanes.forEach((l,k)=>line(l.pts,k));
    F.routes.forEach(([a,b,u,v],k)=>{const x0=Math.max(Math.min(a,u),cx-1000),x1=Math.min(Math.max(a,u),cx+1000),z0=Math.max(Math.min(b,v),cz-1000),z1=Math.min(Math.max(b,v),cz+1000);if(x1<x0||z1<z0)return;const n=Math.max(1,Math.round(Math.hypot(x1-x0,z1-z0)/18));line(Array.from({length:n+1},(_,q)=>{const p=F.wayPoint(k,a===u?z0+(z1-z0)*q/n:x0+(x1-x0)*q/n);return[p.x,p.z];}),1000+k);});
    const join=(a,b)=>{if(!J[a].includes(b)){J[a].push(b);J[b].push(a);}};
    // a street that ends at another runs in straight across from where it ends (every road that meets there, not the nearest
    // only). It went to the other road's nearest point, as far as nine metres along: over the grass at every corner
    for(const a of E)for(const o of LN)if(o.id!==N[a][2]){
      let bd=27,at=0,fx=0,fz=0;const M=o.at.filter(q=>q[0]===(q[0]|0));
      for(let k=0;k+1<M.length;k++){const p=N[M[k][1]],q=N[M[k+1][1]],dx=q[0]-p[0],dz=q[1]-p[1],u=Math.max(0,Math.min(1,((N[a][0]-p[0])*dx+(N[a][1]-p[1])*dz)/(dx*dx+dz*dz||1))),x=p[0]+dx*u,z=p[1]+dz*u,d=Math.hypot(N[a][0]-x,N[a][1]-z);if(d<bd){bd=d;at=M[k][0]+u;fx=x;fz=z;}}
      if(bd>=27)continue;const have=o.at.find(q=>Math.hypot(N[q[1]][0]-fx,N[q[1]][1]-fz)<2.5);
      if(have){join(a,have[1]);continue;}const n=N.length;N.push([fx,fz,o.id]);J.push([]);o.at.push([at===(at|0)?at+1e-4:at,n]);join(a,n);
    }
    for(const o of LN){o.at.sort((p,q)=>p[0]-q[0]);for(let k=1;k<o.at.length;k++)join(o.at[k-1][1],o.at[k][1]);}
    for(let a=0;a<N.length;a++)for(let b=a+1,x=N[a][0],z=N[a][1];b<N.length;b++)if(Math.abs(x-N[b][0])<9&&Math.abs(z-N[b][1])<9&&N[a][2]!==N[b][2]&&Math.hypot(N[a][0]-N[b][0],N[a][1]-N[b][1])<9)join(a,b);
    return NETS[i]={N,J};
  }
  F.streetNodes=i=>F.layoutOf(i)?net(i).N:[];
  F.streetWay=(i,ax,az,bx,bz)=>{
    if(!F.layoutOf(i))return null;const {N,J}=net(i),near=(x,z)=>{let b=-1,bd=1e9;for(let k=0;k<N.length;k++){const d=Math.hypot(N[k][0]-x,N[k][1]-z);if(d<bd){bd=d;b=k;}}return b;},s=near(ax,az),t=near(bx,bz);if(s<0||t<0)return null;
    const D=new Float64Array(N.length).fill(1e9),V=new Uint8Array(N.length),B=new Int32Array(N.length).fill(-1);D[s]=0;
    for(;;){let k=-1,bd=1e9;for(let q=0;q<N.length;q++)if(!V[q]&&D[q]<bd){bd=D[q];k=q;}if(k<0)return null;if(k===t)break;V[k]=1;for(const q of J[k]){const d=D[k]+Math.hypot(N[k][0]-N[q][0],N[k][1]-N[q][1]);if(d<D[q]){D[q]=d;B[q]=k;}}}
    const W=[];for(let k=t;k>=0;k=B[k])W.unshift(N[k]);
    const O=W.map((q,k)=>{const a=W[Math.max(0,k-1)],b=W[Math.min(W.length-1,k+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,o=k&&k<W.length-1?q[2]>=1000?3.4:1.5:0;return{x:q[0]-(b[1]-a[1])/l*o,z:q[1]+(b[0]-a[0])/l*o};});
    O.unshift({x:ax,z:az});
    // a line a car can hold some speed on: what wavers by less than a metre is straight, a corner stays where it is, and
    // a point every eleven metres. (It took every eleventh metre and drew each toward its neighbours: the corner itself
    // fell out, and he went six metres over the grass)
    const keep=new Uint8Array(O.length);keep[0]=keep[O.length-1]=1;
    const cut=(i,j)=>{let bd=.9,b=-1;const p=O[i],q=O[j],dx=q.x-p.x,dz=q.z-p.z,l2=dx*dx+dz*dz||1;for(let k=i+1;k<j;k++){const u=Math.max(0,Math.min(1,((O[k].x-p.x)*dx+(O[k].z-p.z)*dz)/l2)),d=Math.hypot(O[k].x-p.x-dx*u,O[k].z-p.z-dz*u);if(d>bd){bd=d;b=k;}}if(b>0){keep[b]=1;cut(i,b);cut(b,j);}};cut(0,O.length-1);
    const R=[];O.forEach((q,k)=>{if(!keep[k])return;const l=R[R.length-1];if(l){const d=Math.hypot(q.x-l.x,q.z-l.z),n=Math.ceil(d/11);for(let m=1;m<n;m++)R.push({x:l.x+(q.x-l.x)*m/n,z:l.z+(q.z-l.z)*m/n});}R.push(q);});
    return R;
  };
  // how wide he takes each bend of it: a corner between two streets as tight as a street is, the rest at ease
  const bends=W=>W.map((q,k)=>{const a=W[k-1],b=W[k+1];if(!a||!b)return 0;const t=Math.abs(Math.atan2((q.x-a.x)*(b.z-q.z)-(q.z-a.z)*(b.x-q.x),(q.x-a.x)*(b.x-q.x)+(q.z-a.z)*(b.z-q.z)));return t>.6?7.5:14;});
  if(!window.THREE)return;
  const THREE=window.THREE,g=C.game;
  // a road point in this town nobody is looking at, 130 to 320 m from you: null when a car is on its rounds already
  F.lawBeat=near=>{
    const P=C.player&&C.player.pos,p=P&&F.lawAt(P.x,P.z),A=C.city&&C.city.arena;if(!p||!A||!A.roads||Math.hypot(p.x-P.x,p.z-P.z)>420||near(p.x,p.z,480*480))return null;
    for(const r of A.roads){
      if(Math.abs(r.x-p.x)>700&&!(!r.vertical&&r.len>700)||Math.abs(r.z-p.z)>700&&!(r.vertical&&r.len>700))continue;const h=(r.len||0)/2-8;
      for(const s of [-180,180,-240,240,-140,140,-300,300]){const x=r.vertical?r.x:p.x+s,z=r.vertical?p.z+s:r.z;if(r.vertical?Math.abs(z-r.z)>h||Math.abs(x-p.x)>260:Math.abs(x-r.x)>h||Math.abs(z-p.z)>260)continue;const d=Math.hypot(x-P.x,z-P.z);if(d<130||d>420||(C.npcMintSafe&&!C.npcMintSafe(x,z,40)))continue;return{x,z,vertical:!!r.vertical,beat:true};}
    }
    return null;
  };
  // ---- the two on the step, and their car
  const POSTS=new Map(),visitors=[];let t=0,call=0;
  function stand(p,k,A){
    // at his post when nobody looks, or from round the side of the office when you do: he walks to it (a door you were
    // looking at stayed empty for as long as you looked)
    const q=p.posts[k],safe=(x,z,d)=>!C.npcMintSafe||C.npcMintSafe(x,z,d),e=safe(q.x,q.z,24)?q:p.exits.slice(1).map(e=>({x:e.x+e.nx*(1.4+k*1.1),z:e.z+e.nz*(1.4+k*1.1)})).find(e=>safe(e.x,e.z,10));if(!e)return null;
    if(C.citySpawnCop.ready&&!C.citySpawnCop.ready(false))return null;
    const c=C.citySpawnCop(e.x,e.z,false);if(!c)return null;c.pos.set(e.x,A.groundHeightAt?A.groundHeightAt(e.x,e.z)||0:0,e.z);if(C.bodyTeleported)C.bodyTeleported(c);if(c.group)c.group.rotation.y=Math.atan2(q.fx,q.fz);F.deputize(c,p);
    c._post=C.cityPostStand?C.cityPostStand(c,{x:q.x,z:q.z,fx:q.fx,fz:q.fz,relaxed:true,kind:"watch",tag:"sheriff:"+p.town+":"+k,job:"sheriff's deputy"}):{x:q.x,z:q.z,fx:q.fx,fz:q.fz,mount:null,mountT:0,relaxed:true};return c;
  }
  function cruiser(p,at){                                                                             // (at: somewhere else than its place at the kerb)
    if(!C.cityAddParkedCar||!p.car)return null;const q=at||p.car;let c=null;try{c=C.cityAddParkedCar(q.x,q.z,q.face,{model:C.cityCruiserModel?C.cityCruiserModel():null});}catch(e){}
    if(!c||!c.pos)return null;c._cruiser=true;c.police=true;if(p.town!=null)c._fleetId="police:town:"+p.town;if(C.cityMarkCruiser){try{C.cityMarkCruiser(c);}catch(e){}}
    const dark=q=>{const b=q._rbBar;if(b)for(const k of ["red","blue","mid"])if(b[k])b[k].visible=false;};if(C.cityWhenCarBuilt)C.cityWhenCarBuilt(c,dark);else dark(c);return c;
  }
  F.lawCar=at=>cruiser({car:at},at);                                        // (one of theirs, somewhere else: night_boat.js)
  // you are looking at its place: it comes round the corner like the two men do, and parks there
  function bring(p,S,A,P){
    const N=F.streetNodes(p.town),far=q=>Math.hypot(q[0]-p.car.x,q[1]-p.car.z);let best=null;
    for(const q of N.slice().sort((a,b)=>far(a)-far(b))){
      const d=far(q);if(d<45)continue;if(d>330)break;const you=Math.hypot(q[0]-P.x,q[1]-P.z);if(you<35||you>420||(C.npcMintSafe&&!C.npcMintSafe(q[0],q[1],35)))continue;
      const W=F.streetWay(p.town,q[0],q[1],p.car.x,p.car.z);if(!W||W.length<4)continue;let len=0;for(let k=1;k<W.length;k++)len+=Math.hypot(W[k].x-W[k-1].x,W[k].z-W[k-1].z);if(len>460)continue;
      const b=W[1];if((C.npcMintSafe&&!C.npcMintSafe(b.x,b.z,35))||C.cityCars.some(o=>o&&!o.dead&&Math.hypot(o.pos.x-b.x,o.pos.z-b.z)<9))continue;      // (where it will really stand)
      best={x:b.x,z:b.z,face:Math.atan2(W[2].x-b.x,W[2].z-b.z)};break;
    }
    const c=best&&cruiser(p,best);if(!c)return false;drive(c,p,p.car,12,2);S.coming=c;RUNS.push({c,car:c,town:p.town,p,A,phase:"home",stars:0,what:null,at:{x:p.car.x,z:p.car.z},seen:C.now||0,t:0,ask:1.2,still:0,x:c.pos.x,z:c.pos.z,gx:p.car.x,gz:p.car.z,flash:0});return true;
  }
  function park(r,S){const c=r.c;c._routeDrive=null;c.ai=false;c.v=0;c.vx=0;c.vz=0;c.road=null;c.reckless=false;c._propParked=true;c._persist=true;if(S){S.car=c;S.coming=null;}}
  C.onUpdate&&C.onUpdate(41.7,dt=>{
    if(g.mode!=="city"||C.net?.noSim?.()||(t-=dt)>0)return;
    t=1.4;
    const A=C.city?.arena,host=C.player?.pos;
    if(!A||!host||!C.citySpawnCop||!C.cityCops||!F.lawPlan)return;
    visitors.length=0;
    if(C.net?.isHost?.())C.netRemoteList?.(visitors);
    for(let i=0;i<F.places.length;i++){
      const [,px,pz]=F.places[i];
      let P=host;
      // The sheriff is on duty for every visitor, even if the host
      // is in a different country when somebody robs this town.
      for(const r of visitors)if(r.pos&&!r.dead&&!r.loading&&
        Math.hypot(px-r.pos.x,pz-r.pos.z)<Math.hypot(px-P.x,pz-P.z))P=r.pos;
      if(Math.abs(px-P.x)>1300||Math.abs(pz-P.z)>1300){const S=POSTS.get(i);if(S)leave(S);continue;}
      const p=F.lawPlan(i);if(!p)continue;let S=POSTS.get(i);if(!S||S.A!==A)POSTS.set(i,S={A,men:[null,null],wait:[0,0],car:null,coming:null,cw:0});
      const d=Math.hypot(p.x-P.x,p.z-P.z);if(d>800){leave(S);continue;}if(d>740)continue;                 // (as far as he answers for, so that his car is there to be sent)
      for(let k=0;k<2;k++){const c=S.men[k];if(c&&!c.dead&&!c.culled&&C.cityCops.indexOf(c)>=0)continue;if(c){S.men[k]=null;S.wait[k]=c.dead?240:3;}if((S.wait[k]-=1.4)>0)continue;S.men[k]=stand(p,k,A);}
      if(S.lost || RUNS.some(r=>r.A===A&&r.town===i))continue;
      const c=S.car;if(c&&!c.dead&&!c._exploded&&!c.player&&!c.stolen&&C.cityCars.indexOf(c)>=0)continue;
      if(c){S.car=null;S.lost=true;continue;}
      if(S.coming&&!RUNS.some(q=>q.c===S.coming))S.coming=null;if(S.coming||(S.cw-=1.4)>0||!p.car||C.cityCars.some(o=>o&&!o.dead&&Math.hypot(o.pos.x-p.car.x,o.pos.z-p.car.z)<4.6))continue;
      if(!C.sightMayStand||C.sightMayStand(p.car.x,p.car.z,3,C.npcMintSafe&&C.npcMintSafe(p.car.x,p.car.z,30)?S.seen=(S.seen||0)+1.4:0))S.car=cruiser(p);else if(!bring(p,S,A,P))S.cw=4;
    }
  });
  function leave(S){for(let k=0;k<2;k++){const c=S.men[k];if(c&&!c.dead){if(c._post&&C.cityPostRelease){try{C.cityPostRelease(c,"off");}catch(e){}}if(C.cityDismissCop)C.cityDismissCop(c);}S.men[k]=null;S.wait[k]=0;}const c=S.car;if(c&&(c.player||c.dead||c.stolen||c._exploded))S.lost=true;if(c?._carBomb&&!S.lost)return;if(c&&!c.player&&!c.owned&&!c.stolen&&!c._carBomb&&C.cityScrapCar&&C.cityCars.indexOf(c)>=0)C.cityScrapCar(c);S.car=null;S.cw=0;const k=RUNS.findIndex(r=>r.c===S.coming);S.coming=null;if(k>=0){const o=RUNS[k].c;over(k,"you are gone");if(C.cityScrapCar&&C.cityCars.indexOf(o)>=0)C.cityScrapCar(o);}}
  F.lawPosts=()=>POSTS;
  // ---- they drive when it is far
  // (the streets out here bend, and the city's route finder does not know them for roads: it went across country and stuck
  // between two houses. The way is laid here, in the right-hand lane; its driver follows it)
  const route=(c,p,x,z)=>drive(c,p,{x,z},20,10);
  function drive(c,p,to,top,stop){c._crewIn=true;c.police=true;return F.streetDrive(c,p.town,to,top,stop);}
  // (whoever drives here drives by it: a van too, town_work.js. `to.via`: a point to come past first, so that it pulls in the right way round)
  F.streetDrive=(c,town,to,top,stop)=>{
    {const w=C.cityDispatchCar||C.cityWakeCar;if(w){try{w(c);}catch(e){}}}c._propParked=false;c._parkX=c._parkZ=c._parkH=null;c.ai=true;c.abandoned=false;c.road=null;c.baseV=top;
    const x=to.x,z=to.z,v=to.via,W=F.streetWay(town,c.pos.x,c.pos.z,v?v.x:x,v?v.z:z),G=C.roadGraph,o={mode:"goto",goalX:x,goalZ:z,topV:top,offRoadTopV:top,stopDist:stop,allowOffRoad:true};
    if(W&&stop<5){while(W.length>2&&Math.hypot(W[W.length-1].x-x,W[W.length-1].z-z)<9)W.pop();if(v&&Math.hypot(W[W.length-1].x-v.x,W[W.length-1].z-v.z)>4)W.push({x:v.x,z:v.z});W.push({x,z});}          // (right up to its own place at the kerb)
    if(W&&G&&G.path&&W.length>1){const e=W[W.length-1];o.goalX=e.x;o.goalZ=e.z;try{const P=G.path(W,bends(W),null);o.route={P,capC:P.caps(top,6.2,6,1),kind:"road",tx:e.x,tz:e.z,at:C.now||0,ver:0};o.s=G.projectS(P,c.pos.x,c.pos.z,0,Math.min(P.len,40));o.dirty=false;}catch(err){o.route=null;}}
    c._routeDrive=null;return C.cityRouteDrive(c,o);
  };
  function send(p,S,A,at){
    const c=S.car;if(!c||c.dead||c.player||c._unitResp||!C.cityRouteDrive)return;
    if(C.carBomb?.start(c)){S.lost=true;return;}
    c.reckless=true;c.v=1.5;route(c,p,at.x,at.z);
    S.car=null;S.cw=240;RUNS.push({c,car:c,town:p.town,stars:g.wanted|0,what:g.cityCrimeLabel||null,at:{x:at.x,z:at.z},seen:C.now||0,p,A,phase:"go",t:0,ask:0,still:0,x:c.pos.x,z:c.pos.z,gx:at.x,gz:at.z,flash:0});if(C.sfxAt)C.sfxAt("siren",c.pos.x,c.pos.z);
  }
  // a shop has rung (city/police.js cityPoliceCall): their car goes, if the office is further off than a man runs. The
  // men get out there and the call is theirs. -> true: it is on its way
  F.lawSend=call=>{const A=C.city&&C.city.arena,p=F.lawAt(call.x,call.z),S=p&&POSTS.get(p.town);if(!S||!S.car||S.A!==A||RUNS.some(r=>r.p===p)||Math.hypot(p.x-call.x,p.z-call.z)<FAR)return false;const n=RUNS.length;send(p,S,A,call);if(RUNS.length===n)return false;RUNS[n].call=call;return true;};
  // after a car that was too fast, lights on (beat.js drives it): the run, or null. And home with it
  F.lawFollow=(p,at)=>{const A=C.city&&C.city.arena,S=POSTS.get(p.town);if(!S||!S.car||S.A!==A||RUNS.some(r=>r.p===p))return null;const n=RUNS.length;send(p,S,A,at);if(RUNS.length===n)return null;RUNS[n].phase="stop";RUNS[n].stars=0;return RUNS[n];};
  F.lawBack=r=>{const S=POSTS.get(r.town);if(S)S.coming=r.c;r.phase="home";r.at=r.p.car;r.t=r.ask=r.still=0;r.c.reckless=false;C.emergencyKit?.dark?.(r.c._rbBar);drive(r.c,r.p,r.at,12,2);};
  F.lawRuns=()=>RUNS;
  // why the last ones ended (for whoever looks at it: tools/frontier-law-page.js)
  const LOG=F.lawLog=[];
  function over(i,why){const r=RUNS[i];LOG.push({town:r.town,why,secs:Math.round(r.t),left:C.player?Math.round(Math.hypot(r.c.pos.x-C.player.pos.x,r.c.pos.z-C.player.pos.z)):null});if(LOG.length>6)LOG.shift();RUNS.splice(i,1);}
  /* THEY COME TO WHERE IT HAPPENED, or where you were last seen, and they come all the way. A robbery's two stars fade
     in half a minute when nobody sees you and the drive takes longer: a car that turned round with the stars never got
     anywhere. When they find you still standing there they know you: the keeper described you.                     */
  C.onUpdate&&C.onUpdate(41.69,dt=>{
    if(g.mode!=="city"||C.net?.noSim?.()||!C.cityCars)return;const A=C.city&&C.city.arena,you=C.player,P=you&&you.pos;if(!A||!P)return;const stars=g.wanted|0,last=g.cityLastKnown,now=C.now||0;
    if(stars>0&&!you.dead&&(call-=dt)<=0){
      call=1.5;const at=last&&now-last.t<9e4?last:P,p=F.lawAt(at.x,at.z),S=p&&POSTS.get(p.town);
      if(S&&S.car&&!RUNS.some(r=>r.p===p)&&(Math.hypot(p.x-at.x,p.z-at.z)>FAR||you.driving))send(p,S,A,at);
    }
    for(let i=RUNS.length-1;i>=0;i--){
      const r=RUNS[i],c=r.c;
      if(r.A===A&&(c.player||c.stolen||c.dead||c._exploded)){const S=POSTS.get(r.town);if(S)S.lost=true;}
      if(r.A!==A||c.dead||c._exploded||C.cityCars.indexOf(c)<0){over(i,r.A!==A?"another world":c.dead||c._exploded?"the car is wrecked":"the car is gone");continue;}
      const crew=c._unitResp&&c._unitResp.crew;if(crew)for(const o of crew)if(o&&o._office==null)F.deputize(o,r.p);
      if(c.player){over(i,"you have their car");continue;}
      if(r.phase==="stop"){if(F.beat)F.beat.roll(r,dt);else F.lawBack(r);continue;}
      if(r.phase==="go"&&!r.call&&C.jurisdiction?.mayPursue({_office:r.town})===false&&r.p.car){
        const S=POSTS.get(r.town);
        if(S)S.coming=c;
        r.phase="home";r.at=r.p.car;r.t=r.ask=r.still=0;c.reckless=false;
        C.emergencyKit?.dark?.(c._rbBar);
        drive(c,r.p,r.at,12,2);
      }
      if(r.phase==="home"){                                                                    // on its way to its place, in no hurry
        const S=POSTS.get(r.p.town),d=Math.hypot(c.pos.x-r.at.x,c.pos.z-r.at.z),turning=!!(C.cityRouteTurning&&C.cityRouteTurning(c));r.t+=dt;if((r.ask-=dt)<=0){r.ask=1.2;if(!c._routeDrive&&d>5)drive(c,r.p,r.p.car,12,2);if(Math.hypot(c.pos.x-r.x,c.pos.z-r.z)<1.5&&!turning)r.still+=1.2;else{r.still=0;r.x=c.pos.x;r.z=c.pos.z;}}
        if(d<2.6&&!turning||r.t>90||r.still>6){park(r,S&&S.A===A&&d<12?S:null);if(!(S&&S.car===c)){if(S)S.coming=null;c._patrolCar=true;}over(i,d<12?"parked":"parked on the way");}
        else if(stars>0&&S&&C.jurisdiction?.mayPursue({_office:r.town})!==false){park(r,S);over(i,"called away");}
        continue;
      }
      if(r.phase==="out"){if(!c._unitResp)over(i,r.why||"done");continue;}
      r.t+=dt;r.flash+=dt;if(c._rbBar&&C.emergencyKit&&C.emergencyKit.flash)C.emergencyKit.flash(c._rbBar,r.flash);
      if(!r.call&&stars>0){r.stars=Math.max(r.stars,Math.min(3,stars));if(g.cityCrimeLabel)r.what=g.cityCrimeLabel;if(last&&last.t>r.seen){r.seen=last.t;r.at={x:last.x,z:last.z};}}
      if((r.ask-=dt)<=0){r.ask=1.2;if(Math.hypot(r.at.x-r.gx,r.at.z-r.gz)>12||!c._routeDrive){r.gx=r.at.x;r.gz=r.at.z;route(c,r.p,r.at.x,r.at.z);}if(Math.hypot(c.pos.x-r.x,c.pos.z-r.z)<2.5)r.still+=1.2;else{r.still=0;r.x=c.pos.x;r.z=c.pos.z;}}
      const d=Math.hypot(c.pos.x-P.x,c.pos.z-P.z),to=Math.hypot(c.pos.x-r.at.x,c.pos.z-r.at.z),e=c._routeDrive,end=e&&e.route&&e.route.kind==="road"&&Math.hypot(c.pos.x-e.goalX,c.pos.z-e.goalZ)<13;
      if((!r.call&&(stars>0||d<30)&&d<34)||to<20||end||r.t>100||r.still>7){                                  // there, or as near as the road goes: they get out and come on foot
        r.why=d<34?"there, and so are you":to<34||end?"there":r.t>100?"a hundred seconds on the road":"stuck";r.phase="out";c.reckless=false;c._routeDrive=null;c.road=null;c.ai=false;
        const L=C.cityLaw,knows=!r.call&&stars<1&&!you.dead&&!g.cityMasked&&d<48&&(!L||!L.unitSees||L.unitSees(c,P.x,P.z,60,true));if(knows&&C.cityRaiseStars){C.cityRaiseStars(r.stars,r.what||"Wanted");r.why+=" (they know you)";}
        if(!r.call&&(g.wanted|0)>0&&C.cityPoliceUnitSaw)C.cityPoliceUnitSaw(c);
        else if(r.call&&C.cityPoliceArrive)C.cityPoliceArrive(c,r.call);
        else{c.v=0;if(C.cityClearRouteDrive){c.ai=true;c.baseV=9;C.cityClearRouteDrive(c,true);}c._patrolCar=true;if(c._rbBar&&C.emergencyKit&&C.emergencyKit.dark)C.emergencyKit.dark(c._rbBar);}
      }
    }
  });
})(window.CBZ);

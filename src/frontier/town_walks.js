/* WHERE PEOPLE WALK IN A FRONTIER TOWN. The street crowd (city/streetlife.js) walks round
   blocks; a town out here has none, it has crooked streets. So its pavements are made from
   the streets themselves: both sides of each, joined at the corners, a crossing where a
   street comes in and every so often between, and a path along both sides of the highway,
   which is what the quarters of a town have between them.

     F.walks(i)          {nodes:[[x,z]], edges:[[a,b,kind,ring]], rings:[...], doors:[...], places:[...]}
                         kind 0 a pavement, 1 a crossing; ring says how many and what for
     CBZ.walkTowns       what city/streetlife.js asks when he is near one

   Nothing here is drawn and nobody is made: it is the plan the walkers are given.          */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.layoutOf)return;
  const STEP=3,HIGH=11,made={};
  // does (x,z) lie within `lim` of this line (its pieces are cut to what matters once: [ax, az, dx, dz, 1/len2, mx, mz, reach])
  const segs=P=>{const o=[];for(let i=0;i+1<P.length;i++){const ax=P[i][0],az=P[i][1],dx=P[i+1][0]-ax,dz=P[i+1][1]-az;o.push([ax,az,dx,dz,1/(dx*dx+dz*dz||1),ax+dx/2,az+dz/2,Math.hypot(dx,dz)/2]);}return o;};
  const within=(G,x,z,lim)=>{const l2=lim*lim;for(let i=0;i<G.length;i++){const s=G[i],h=s[7]+lim;if(x-s[5]>h||s[5]-x>h||z-s[6]>h||s[6]-z>h)continue;const u=x-s[0],v=z-s[1],t=Math.max(0,Math.min(1,(u*s[2]+v*s[3])*s[4])),a=u-s[2]*t,b=v-s[3]*t;if(a*a+b*b<l2)return true;}return false;};
  // a line, a place every STEP metres, with the way it runs there
  const along=P=>{const o=[];let left=0;for(let i=0;i+1<P.length;i++){const dx=P[i+1][0]-P[i][0],dz=P[i+1][1]-P[i][1],n=Math.hypot(dx,dz)||1;let t=left;for(;t<=n;t+=STEP)o.push([P[i][0]+dx*t/n,P[i][1]+dz*t/n,dx/n,dz/n]);left=t-n;}return o;};
  // what people have on, by the kind of town and, in the city, by the street (coat: the sleeves are the coat's)
  const WEAR={
    port:{s:[0x2a3a52,0xd0a02c,0x56635a,0xd9d4c6,0x8a3a30,0x3b4148],p:[0x23282f,0x2c3a4c,0x4a4438],coat:.8},
    snow:{s:[0xb63a34,0x2f5f9e,0xd9a23a,0x2b7a5c,0xe8e6e0,0x3d3f45,0x6a3f6e],p:[0x23262b,0x2f3b4d,0x4b4f55],coat:1},
    works:{s:[0x4d4a45,0x6a5a44,0x39434d,0x8a5a2c,0x5b6a72],p:[0x2c2e31,0x3a4350,0x4a4035],coat:.75},
    desert:{s:[0xd9c9a3,0x9a7350,0x6b7b86,0xe6e0d0,0xa5482f,0x7a6a4c],p:[0x36507a,0x5a4a36,0x8a7550],coat:.35},
    farm:{s:[0x8a3b32,0x4f6a45,0x5a6f8a,0xd8cfb4,0x7a5a3a],p:[0x36507a,0x4a4035,0x3d4a3a],coat:.5},
    beach:{s:[0xf0d04b,0x2fb5c4,0xf07a5e,0xffffff,0x7ad08a,0xe8a0b8],p:[0xe6dcc4,0x4f86b8,0x2f6f74,0xf2ede0],coat:.05},
    rags:{s:[0x5a554c,0x4a4640,0x6b5f50,0x3c3f42,0x59493c],p:[0x34312c,0x454038,0x2c2f33],coat:.85},
    hill:{s:[0xf0ece2,0xc9b79a,0x22262e,0x8fa3b5,0x5c2f36],p:[0x22262e,0xd8cdb8,0x3a3f4a],coat:.7},
  },DRESS={port:"port",pinecrest:"snow",foundry:"works",desert:"desert",farmland:"farm",beach:"beach"};
  // what a street is for: its shops, its homes, what is shut
  function use(lay,r){
    const m={o:.04,s:.06,h:.16,n:.03,l:.10,wear:WEAR[r.slum?"rags":r.grand?"hill":/dock|foundry/i.test(r.name)?"works":DRESS[lay.def.biome]]||null};if(r.high)return{mix:m,base:.016,kind:"residential"};
    let shops=0,homes=0;for(const l of lay.lots){if(l.street!==r.name)continue;const k=l.pick.shopKind;if(l.pick.lotKind==="home"){homes++;m.h+=.10;continue;}shops++;if(k==="bar"||k==="casino")m.n+=.16;else if(k==="bank"||k==="hospital"||k==="cityhall"||k==="security")m.o+=.12;else m.s+=k==="food"?.18:.12;}
    const L=along(r.pts).length*STEP/50||1,ps=Math.min(1.3,shops/L),ph=Math.min(1.6,homes/L);
    return{mix:m,base:(.016+.05*ps+.014*ph)*(r.main?1.2:1)*(r.grand?.45:1),kind:ps>.7?"commercial":r.slum?"projects":"residential"};
  }
  /* WHAT IS ON, AND WHEN. A door has its hours, and some have an hour of their own when people stand
     before it; a place in the open is empty but for its hour. busy(h) gives what stands there then:
       kind  QUEUE, CHAT, SMOKE, BROWSE, BUS (city/streetlife.js)    n  how many    kids  how many of them children
       pull  people come here from the other streets                then  "in" or "home" when it is over     */
  const HOURS={food:[6.5,21.5],store:[7,21],bar:[11,2],casino:[16,4],bank:[9,16],clothing:[9,19],electronics:[9,19],jewelry:[10,18],hardware:[7,18],pawn:[9.5,18],guns:[9.5,18],barber:[9,18],pharmacy:[8,20],chop:[7.5,18],carlot:[9,18],realtor:[9,17],eyewear:[9,18],shoes:[9,19],gym:[6,22]};
  const at=L=>h=>{for(const [a,b,kind,n,o] of L)if(h>=a&&h<b)return Object.assign({kind,n,pull:true},o);return null;};
  const BUSY={bank:at([[8.8,9.6,"QUEUE",4],[12,13.3,"QUEUE",4]]),bar:at([[17,19,"CHAT",3],[19,24,"SMOKE",3],[0,1.6,"SMOKE",3]])};
  const OWN={
    "GATE NEWS & TOBACCO":{hours:[7.5,19],busy:at([[7.6,10.4,"QUEUE",4],[12,13.4,"QUEUE",3]])},                              // (the papers, and Nell from ten)
    "THE HIRING HALL":{hours:[12,19],busy:at([[12.4,13.9,"QUEUE",6],[13.9,17,"SMOKE",3]])},                                    // (Holub sits there from one)
  };
  // WHEN A SHOP IS OPEN: [from, till], till past midnight as a small number; null = always. The one table: whoever shuts the doors (city/shopnight.js:
  // CBZ.shopHours(kind,name)) is asked first, so nobody walks to a door that is locked.
  F.hoursOf=(kind,name)=>{let h;try{h=C.shopHours&&C.shopHours(kind,name);}catch(e){}return h!==undefined&&h!==false?h:OWN[name]&&OWN[name].hours||HOURS[kind]||null;};
  F.shopOpen=(kind,name,h)=>{const q=F.hoursOf(kind,name);if(h==null)h=C.citySunHour?C.citySunHour():12;return !q||(q[0]<q[1]?h>=q[0]&&h<q[1]:h>=q[0]||h<q[1]);};
  F.weekday=()=>((C.dayCount?C.dayCount()|0:0)+1)%7;                                                                      // (0 is Monday)
  // a school: the break and noon in its yard, and out through the gate at three to whoever is waiting there
  const schoolDay=f=>h=>F.weekday()<5?f(h):null;
  function school(D,X,Z){
    const q=D.school,ry=Math.atan2(-(q.nx||0),-(q.nz==null?-1:q.nz)),c=Math.cos(ry),s=Math.sin(ry),at2=(a,b)=>[X+q.x+a*c+b*s,Z+q.z-a*s+b*c],W=(a,b)=>{const p=at2(a,b);return{x:p[0],z:p[1]};};
    const yard=schoolDay(at([[10.05,10.9,"CHAT",5,{kids:5,then:"in",pull:false}],[12.2,13.05,"CHAT",5,{kids:4,then:"in",pull:false}],[14.5,15,"CHAT",5,{kids:4,then:"home",pull:false}]])),gate=at2(0,-17.1),inn=at2(0,-4.4),out=[];
    for(const [a,b] of [[-4.4,-11.6],[4.6,-11.4],[10.6,-12.6]])out.push(Object.assign(W(a,b),{gate,inn,busy:yard,name:"the school yard"}));
    const wait=schoolDay(at([[14.4,15,"CHAT",3],[15,15.6,"CHAT",5,{kids:3}]]));for(const a of [-7,6])out.push(Object.assign(W(a,-31),{type:"front",busy:wait,name:"the school gate"}));
    return out;
  }
  F.walks=i=>{
    if(i in made)return made[i];const lay=F.layoutOf(i);if(!lay)return made[i]=null;
    const profile=F.populationOf?.(F.places[i][0]);
    const R=lay.rect,roads=lay.lanes.map(l=>{const d=lay.def.streets.find(s=>s.name===l.name)||{};return{pts:l.pts,half:l.half,name:l.name,main:l.main,grand:!!d.grand,slum:d.wealth!=null&&d.wealth<.15};});
    for(const [a,b,u,v] of F.routes){const x0=Math.max(Math.min(a,u),R.minX-24),x1=Math.min(Math.max(a,u),R.maxX+24),z0=Math.max(Math.min(b,v),R.minZ-24),z1=Math.min(Math.max(b,v),R.maxZ+24);if(x1>=x0&&z1>=z0&&Math.hypot(x1-x0,z1-z0)>40)roads.push({pts:[[x0,z0],[x1,z1]],half:HIGH,high:true,name:"Highway"});}
    const box=lay.lots.concat(lay.dead).map(l=>[l.cx-l.w/2-.35,l.cx+l.w/2+.35,l.cz-l.d/2-.35,l.cz+l.d/2+.35]);
    for(const m of F.motels||[])if(m.town===i)box.push([m.x-15,m.x+15,m.z-15,m.z+15]);
    for(const m of F.crewLots||[])if(m.town===i)box.push([m.x-12,m.x+12,m.z-12,m.z+12]);
    for(const r of roads){r.G=segs(r.pts);const X=r.pts.map(p=>p[0]),Z=r.pts.map(p=>p[1]),h=r.half+.6;r.B=[Math.min(...X)-h,Math.max(...X)+h,Math.min(...Z)-h,Math.max(...Z)+h];}const wet=!!lay.def.bay;
    const free=(x,z)=>{for(const b of box)if(x>b[0]&&x<b[1]&&z>b[2]&&z<b[3])return false;return true;};
    const ok=(x,z)=>{if(!free(x,z))return false;for(const r of roads){const B=r.B;if(x>B[0]&&x<B[1]&&z>B[2]&&z<B[3]&&within(r.G,x,z,r.half+.55))return false;}return !wet||F.coast(x,z)>2;};
    // ---- both sides of every street, in runs that nothing stands in
    const runs=[],links=[],rings=[];                                                        // link: [run, index, run, index, kind]
    for(const r of roads){
      const S=along(r.pts),off=r.half+(r.high?2.6:1.3),u=use(lay,r),side=[];
      // Concentrate the extra walkers at frontages. A highway stays a way through town.
      if(profile){
        u.mix.profile=profile;
        if(!r.high)u.base=Math.min(.26,u.base*(1+(profile.street-1)*(r.main||u.kind==="commercial"?1:.75)));
      }
      for(const sg of [1,-1]){
        const at=new Array(S.length).fill(null);let cur=null,last=null;
        S.forEach(([x,z,ux,uz],k)=>{
          const px=x+uz*sg*off,pz=z-ux*sg*off;
          if(!ok(px,pz)||within(r.G,px,pz,off-.3)){cur=null;return;}
          if(!cur){cur={pts:[],back:sg>0,keep:new Set(),road:r,ring:rings.length};runs.push(cur);rings.push(Object.assign({hw:r.half<3.5?.7:.85,I:1,name:r.name,office:false,lot:null},u));
            // the same side goes on beyond what came in there: over it
            if(last&&Math.hypot(px-last.end[0],pz-last.end[1])<36){const a=last.end,n=Math.ceil(Math.hypot(px-a[0],pz-a[1])/1.5);let clear=true;for(let t=1;t<n;t++)if(!free(a[0]+(px-a[0])*t/n,a[1]+(pz-a[1])*t/n))clear=false;if(clear)links.push([last,last.pts.length-1,cur,0,1]);}
          }
          at[k]=[cur,cur.pts.length];cur.pts.push([px,pz]);cur.end=[px,pz];last=cur;
        });
        side.push(at);
      }
      // from one side to the other: near both ends, and every sixty metres (the highway: ninety)
      // (never before a door: whoever stands there would stand in everybody's way. It moves on to the next free bit of kerb)
      const both=S.map((_,k)=>side[0][k]&&side[1][k]?k:-1).filter(k=>k>=0),ds=lay.lots.filter(l=>r.high||l.street===r.name).map(l=>l.door),room=k=>{let d=99;for(const q of ds)d=Math.min(d,Math.abs((q.x-S[k][0])*S[k][2]+(q.z-S[k][1])*S[k][3])+(Math.hypot(q.x-S[k][0],q.z-S[k][1])>30?99:0));return d;};
      const every=Math.round((r.high?90:60)/STEP);let next=-1;
      for(let j=0;j<both.length;j++){
        let k=both[j];if(k<next&&!(j===both.length-1&&next-k<=8))continue;
        for(let q=j,best=-1;q<both.length&&both[q]-k<7;q++){const m=room(both[q]);if(m>best){best=m;j=q;}if(m>5.5)break;}
        k=both[j];links.push([side[0][k][0],side[0][k][1],side[1][k][0],side[1][k][1],1]);next=k+every;
      }
    }
    // ---- round the corner: the end of a run to the nearest other one, on the same side of everything
    const long=runs.filter(r=>r.pts.length>1);
    // Only runs within 13 metres can join. Keep the original run and point order for ties.
    for(const r of long){
      let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
      for(const [x,z] of r.pts){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);}
      r.bounds=[x0,x1,z0,z1];
    }
    for(const r of long)for(const e of [0,r.pts.length-1]){
      const [x,z]=r.pts[e];let bd=13,b=null;
      for(const q of long){
        const B=q.bounds;
        if(q===r||B[0]-x>=bd||x-B[1]>=bd||B[2]-z>=bd||z-B[3]>=bd)continue;
        point: for(let k=0;k<q.pts.length;k++){
          const dx=q.pts[k][0]-x,dz=q.pts[k][1]-z;
          if(Math.abs(dx)>=bd||Math.abs(dz)>=bd)continue;
          const d=Math.hypot(dx,dz);if(d>=bd)continue;
          const n=Math.ceil(d/.8);
          for(let t=1;t<n;t++)if(!ok(x+dx*t/n,z+dz*t/n))continue point;
          bd=d;b=[q,k];
        }
      }
      if(b)links.push([r,e,b[0],b[1],0]);
    }
    for(const [a,j,b,k] of links){a.keep.add(j);b.keep.add(k);}
    // ---- the graph: a node where something happens, where it bends, and every thirty metres
    const nodes=[],edges=[],id=new Map(),node=(r,k)=>{let m=id.get(r);if(!m)id.set(r,m=new Map());if(!m.has(k)){m.set(k,nodes.length);nodes.push(r.pts[k]);}return m.get(k);};
    for(const r of long){
      const P=r.pts,cut=new Set([0,P.length-1,...r.keep]);
      const bend=(a,b)=>{let w=0,wi=-1;for(let k=a+1;k<b;k++){const dx=P[b][0]-P[a][0],dz=P[b][1]-P[a][1],l=Math.hypot(dx,dz)||1,d=Math.abs((P[k][0]-P[a][0])*dz-(P[k][1]-P[a][1])*dx)/l;if(d>w){w=d;wi=k;}}if(w>.3&&wi>0){cut.add(wi);bend(a,wi);bend(wi,b);}else if(b-a>12){const m=(a+b)>>1;cut.add(m);bend(a,m);bend(m,b);}};
      const K=[...cut].sort((a,b)=>a-b);for(let k=0;k+1<K.length;k++)bend(K[k],K[k+1]);
      const Q=[...cut].sort((a,b)=>a-b);for(let k=0;k+1<Q.length;k++){const a=node(r,Q[k]),b=node(r,Q[k+1]);edges.push(r.back?[b,a,0,r.ring]:[a,b,0,r.ring]);}      // (the street on its left hand, the houses on its right: whoever waits there faces the street)
    }
    const seen=new Set(),ways=[];for(const [a,b] of edges){ways[a]=(ways[a]||0)+1;ways[b]=(ways[b]||0)+1;}
    // (corners before crossings: four ways a node, no more)
    links.sort((a,b)=>a[4]-b[4]);for(const [a,j,b,k,kind] of links){if(!id.has(a)||!id.has(b))continue;const x=node(a,j),y=node(b,k),q=Math.min(x,y)+":"+Math.max(x,y);if(x===y||seen.has(q)||(ways[x]||0)>3||(ways[y]||0)>3)continue;seen.add(q);ways[x]=(ways[x]||0)+1;ways[y]=(ways[y]||0)+1;edges.push([x,y,kind,kind?-1:a.ring]);}
    // ---- a piece nobody can get to or from is no street
    const up=nodes.map((_,k)=>k),root=k=>{while(up[k]!==k)k=up[k]=up[up[k]];return k;},len=new Map();for(const [a,b] of edges)up[root(a)]=root(b);
    for(const [a,b,k] of edges)if(!k){const r=root(a);len.set(r,(len.get(r)||0)+Math.hypot(nodes[a][0]-nodes[b][0],nodes[a][1]-nodes[b][1]));}
    const keep=edges.filter(([a])=>(len.get(root(a))||0)>=70),now=new Map(),N=[],to=k=>{if(!now.has(k)){now.set(k,N.length);N.push(nodes[k]);}return now.get(k);};
    const E=keep.map(([a,b,k,r])=>[to(a),to(b),k,r]);
    const doors=lay.lots.map(l=>Object.assign({x:l.door.x,z:l.door.z,nx:l.door.nx,nz:l.door.nz,kind:l.pick.shopKind||null,home:l.pick.lotKind==="home",name:l.pick.name||"",street:l.street,busy:BUSY[l.pick.shopKind]||null},OWN[l.pick.name],{hours:F.hoursOf(l.pick.shopKind,l.pick.name)}));
    const D=lay.def,[,X,Z]=F.places[i],places=D.school?school(D,X,Z):[];
    for(const [x,z] of D.stops||[])for(const d of [-1.4,1.6])places.push({type:"bus",x:X+x+d,z:Z+z,name:"the coach stop",busy:at([[6,21,"BUS",3]])});
    return made[i]={nodes:N,edges:E,rings,doors,places};
  };
  C.walkTowns=F.places.map((p,i)=>i).filter(i=>F.hasLayout(i)).map(i=>({key:"town:"+i,id:i,name:F.places[i][0],get rect(){return F.layoutOf(i).rect;},walks:()=>F.walks(i)}));
  /* A POINT OF THE PAVEMENT IN THE TOWN HE IS IN. The city's A.randomSidewalkPoint() draws from every lot of the
     country: whoever asked it for somewhere to stroll to was sent to a town a mile off. With a place given it answers for
     the town round that place (nobody walks farther than that), before a door, on the street side. `rich`: only doors of
     houses that have cost something. Null where there is no town, or no such street in it. */
  const DOORS=[];
  F.pavement=(at,r,rich)=>{
    let i=-1,bd=1e9;F.places.forEach((p,k)=>{const L=F.layoutOf(k),R=L?L.rect:{minX:p[1]-160,maxX:p[1]+160,minZ:p[2]-108,maxZ:p[2]+108},d=Math.hypot(Math.max(R.minX-at.x,0,at.x-R.maxX),Math.max(R.minZ-at.z,0,at.z-R.maxZ));if(d<bd){bd=d;i=k;}});
    if(i<0||bd>260)return null;
    let Q=DOORS[i];if(!Q){const L=F.layoutOf(i);if(L)Q=DOORS[i]=L.lots.map(l=>({x:l.door.x,z:l.door.z,nx:l.door.nx,nz:l.door.nz,w:Math.min(18,l.w||10),rich:(l.wealth||0)>=.75}));
      if(!L||!i){const A=C.city&&C.city.arena;if(!A||!A.lots)return null;Q=Q||[];for(const l of A.lots)if(l.grid&&l.plan&&Math.hypot(l.cx-F.places[i][1],l.cz-F.places[i][2])<240)for(const e of l.fronts||[0,1,2,3]){const nx=[0,0,-1,1][e],nz=[-1,1,0,0][e];Q.push({x:l.cx+nx*(l.w/2-.9),z:l.cz+nz*((l.d||l.w)/2-.9),nx,nz,w:(nx?l.d||l.w:l.w)*.92,rich:false});}DOORS[i]=Q;}}
    const L=rich?Q.filter(q=>q.rich):Q;if(!L.length)return null;const q=L[Math.floor(r()*L.length)%L.length],t=(r()-.5)*q.w;
    return{x:q.x+q.nx*1.9-q.nz*t,z:q.z+q.nz*1.9+q.nx*t,nx:q.nx,nz:q.nz};
  };
  F.pavements=A=>{const all=A.randomSidewalkPoint;if(!all||all._towned)return;const r=C.seedStream?C.seedStream("frontier-pavement"):()=>.5,f=at=>at&&F.pavement(at,r)||(at?{x:at.x+(r()-.5)*30,z:at.z+(r()-.5)*30}:all());f._towned=true;A.randomSidewalkPoint=f;};
})(window.CBZ);

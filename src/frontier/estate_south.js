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
    garage:{x:20,z:46,w:32,d:13},                // five doors to the court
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
  let way=null;
  F.rennerDrive=()=>{
    if(way)return way;const Q=P.drive,n=Q.length,q=k=>Q[Math.max(0,Math.min(n-1,k))],L=[];
    for(let i=0;i+1<n;i++){const [a,b,c,d]=[q(i-1),q(i),q(i+1),q(i+2)],m=Math.max(2,Math.round(Math.hypot(c[0]-b[0],c[1]-b[1])/6));for(let k=0;k<m;k++){const t=k/m,f=u=>.5*(2*b[u]+(c[u]-a[u])*t+(2*a[u]-5*b[u]+4*c[u]-d[u])*t*t+(3*b[u]-a[u]-3*c[u]+d[u])*t*t*t);L.push({x:P.x+f(0),z:P.z+f(1)});}}
    L.push({x:P.x+Q[n-1][0],z:P.z+Q[n-1][1]});
    // never above the land, never steeper than its grade: from the highway up, from the gate up, the lower of the two
    const ds=L.map((p,k)=>k?Math.hypot(p.x-L[k-1].x,p.z-L[k-1].z):0),h=L.map(p=>Math.max(0,F.country?F.country(p.x,p.z):0));let y=0;
    L.forEach((p,k)=>{y=Math.min(h[k],y+P.grade*ds[k]);p.y=k?y:0;});y=0;for(let k=L.length-1;k>=0;k--){y=k===L.length-1?0:Math.min(L[k].y,y+P.grade*ds[k+1]);L[k].y=y;}
    // (and no corner in it from one length to the next)
    for(let r=0;r<3;r++)for(let k=1;k<L.length-1;k++)L[k].y=Math.min(h[k],(L[k-1].y+2*L[k].y+L[k+1].y)/4);
    return way=L;
  };
  F.rennerCut=(x,z)=>{
    const u=x-P.x,v=z-P.z;if(u<20||u>175||v<-545||v>10)return null;const L=F.rennerDrive();let bd=1e9,y=0;
    for(let k=0;k+1<L.length;k++){const a=L[k],b=L[k+1],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1))),d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t);if(d<bd){bd=d;y=a.y+(b.y-a.y)*t;}}
    const k=(1-sm((bd-12)/26))*sm(F.rennerReach(x,z)/12);return k>0?{y,k,d:bd}:null;           // (it lifts nothing inside the wall)
  };
  if(!window.THREE)return;
  const THREE=window.THREE,H=(x,z,q)=>C.hash01?C.hash01(x,z,q):.5,WHITE=0xeae4d8;
  F.southEstate=A=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint||!C.cityMakeBuilding)return;
    const X=P.x,Z=P.z,shells={},S=P.built={A,shells,gate:null,gateCol:null};
    /* ---- THE BUILDINGS: the city's own shells. The house has its rooms from
       city/house_plan.js; the salon, the lodge and the garage get theirs here. */
    const raise=(k,q,storeys,side,opts,rooms)=>{
      const nx=[0,0,1,-1][side],nz=[1,-1,0,0][side],b=C.cityMakeBuilding(A.root,X+q.x,Z+q.z,q.w,q.d,storeys,WHITE,side,opts);if(!b)return null;
      const lot={cx:X+q.x,cz:Z+q.z,i:560,j:0,w:q.w+4,d:q.d+4,wealth:1,building:b,kind:k==="house"?"home":"estate",outskirtsId:"renner-"+k,private:true};
      b.name="Renner's "+k;b.side=side;b.door={x:lot.cx-nx*(q.w/2-1.6),z:lot.cz-nz*(q.d/2-1.6),nx,nz};A.lots.push(lot);shells[k]=lot;
      if(rooms){b.home={id:lot.outskirtsId,name:P.name,price:0,tier:5,listed:false,owned:false,door:b.door,floorY:0,beds:5,sqft:Math.round(q.w*q.d*storeys*10.76),blurb:"Private"};if(C.cityHouse&&C.cityHouse.furnish)C.cityHouse.furnish(b,lot);}
      return b;
    };
    raise("house",P.house,P.house.storeys,3,{facade:"house",stairs:true,dress:{style:"romanvilla"}},true);
    raise("salon",P.salon,1,0,{facade:"house",stairs:false,fh:4.2,dress:{style:"romanvilla"}});
    raise("garage",P.garage,1,0,{facade:"office",showroom:true,fh:4.2,dress:{style:"garage",accent:0x4a4e50}});
    raise("lodge",P.lodge,1,2,{facade:"house",stairs:false,dress:{style:"spanish"}});

    const L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),W=P.wall,G=P.gate,box=(k,x,y,z,w,h,d,ry,rx,rz)=>K.box(k,x,y,z,w,h,d,ry,rx,rz);
    const M={white:L.paint(0xdfd9cc),whiteB:L.paint(0xc9c2b3),cap:L.paint(0xa8785a),stone:L.conc(0xb3ab9b),stoneB:L.conc(0x8e8779),iron:L.paint(0x24272a),steel:L.paint(0x6a7075),wood:L.paint(0x6b4f38),plank:L.paint(0x8a7255),glass:L.paint(0x26343b),tile:L.paint(0xa8573a),canvas:L.paint(0xd8cfb8),green:L.paint(0x3f5a40),soil:L.paint(0x4a3a2c),mesh:L.paint(0x868c90),lamp:L.glow(0xffe2ae,1.25),pane:L.glow(0xffd592,.55)};
    // ---- the wall: rendered, a tile coping, a pier every eight metres, a lamp on every other one
    const run=(x0,z0,x1,z1,out)=>{const l=Math.hypot(x1-x0,z1-z0),ax=x0!==x1,mx=(x0+x1)/2,mz=(z0+z1)/2,n=Math.max(1,Math.round(l/8));if(l<.4)return;
      box("white",mx,W.h/2,mz,ax?l:.42,W.h,ax?.42:l);box("whiteB",mx,.3,mz,ax?l:.54,.6,ax?.54:l);box("cap",mx,W.h+.07,mz,ax?l:.66,.14,ax?.66:l);box("cap",mx,W.h+.17,mz,ax?l:.4,.1,ax?.4:l);K.solid(Math.min(x0,x1)-.22,Math.max(x0,x1)+.22,Math.min(z0,z1)-.22,Math.max(z0,z1)+.22,0,W.h+.2);
      for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n;box("whiteB",x,(W.h+.25)/2,z,.7,W.h+.25,.7);box("cap",x,W.h+.32,z,.86,.14,.86);if(i%2===0){box("iron",x,W.h+.55,z,.09,.34,.09);box("lamp",x,W.h+.8,z,.24,.26,.24);box("iron",x,W.h+.96,z,.34,.06,.34);if(i%4===0)F.lightAt?.(A,X+x+(out[0]||0)*-1.6,3,Z+z+(out[1]||0)*-1.6,0);}}
    };
    const sv=P.service;run(W.x0,W.z0,sv.x-sv.half,W.z0,[0,-1]);run(sv.x+sv.half,W.z0,W.x1,W.z0,[0,-1]);run(W.x1,W.z0,W.x1,G.z-G.half,[1,0]);run(W.x1,G.z+G.half,W.x1,W.z1,[1,0]);run(W.x1,W.z1,W.x0,W.z1,[0,1]);
    // the kitchen's own door: steel, a bell, a lamp, two bins inside
    box("whiteB",sv.x,W.h-.35,W.z0,sv.half*2,.7,.42);box("steel",sv.x,1.2,W.z0,sv.half*2,2.4,.09);box("iron",sv.x+.7,1.15,W.z0-.08,.06,.3,.06);box("lamp",sv.x,2.62,W.z0-.3,.5,.12,.16);K.solid(sv.x-sv.half,sv.x+sv.half,W.z0-.1,W.z0+.1,0,2.4);F.lightAt?.(A,X+sv.x,2.6,Z+W.z0-1.4,0);
    for(const s of [0,1]){box("green",sv.x+3+s*1.1,.6,W.z0+1.1,.8,1.1,.8);box("iron",sv.x+3+s*1.1,1.18,W.z0+1.1,.86,.08,.86);}K.solid(sv.x+2.5,sv.x+4.6,W.z0+.6,W.z0+1.6,0,1.2);
    // ---- the gate: two tall piers, a sheet of steel bars that rolls behind the wall
    for(const s of [-1,1]){const z=G.z+s*(G.half+.5);box("white",W.x1,2.1,z,1.15,4.2,1.15);box("cap",W.x1,4.28,z,1.4,.16,1.4);box("cap",W.x1,4.44,z,.9,.18,.9);box("lamp",W.x1+.64,2.9,z,.12,.5,.24);K.solid(W.x1-.6,W.x1+.6,z-.6,z+.6,0,4.4);F.lightAt?.(A,X+W.x1+2,3.4,Z+z,0);}
    F.board?.(A,"RENNER",1.7,.4,X+W.x1+.24,1.85,Z+G.z-G.half-2.6,Math.PI/2,"#dcd6c8","#2a2c2e");
    {const k=new O.Frame(new THREE.Group(),0,0,0,0),w=G.half*2;k.box("iron",0,.22,0,.09,.14,w);k.box("iron",0,2.9,0,.09,.14,w);k.box("iron",0,1.3,0,.07,.1,w);for(let i=0;i<=26;i++)k.box("iron",0,1.55,-G.half+.06+i*(w-.12)/26,.05,2.7,.05);k.box("steel",0,.75,0,.03,1.0,w-.1);const g=F.finishPaint(k,{iron:M.iron,steel:M.steel},{});g.position.set(X+W.x1,0,Z+G.z);g.name="Renner's gate";g.userData.dynamic=true;g.traverse(o=>{o.matrixAutoUpdate=true;});A.root.add(g);S.gate=g;S.gateCol={minX:X+W.x1-.12,maxX:X+W.x1+.12,minZ:Z+G.z-G.half,maxZ:Z+G.z+G.half,y0:0,y1:3,ref:null};if(C.colliderAdd)C.colliderAdd(S.gateCol);else C.colliders.push(S.gateCol);}
    // the man at the gate has a hut with a window on the drive
    {const q=P.gatehouse,x=q.x,z=q.z;box("white",x,1.4,z,q.w,2.8,q.d);box("tile",x,2.95,z,q.w+.9,.16,q.d+.9);box("tile",x,3.15,z,q.w*.6,.26,q.d*.6);box("pane",x,1.75,z-q.d/2-.02,2.6,1.0,.06);box("iron",x,1.2,z-q.d/2-.1,2.8,.08,.3);box("wood",x-q.w/2-.03,1.05,z+.6,.06,2.1,.95);box("lamp",x,2.6,z-q.d/2-.12,1.2,.1,.14);K.solid(x-q.w/2,x+q.w/2,z-q.d/2,z+q.d/2,0,3);F.lightAt?.(A,X+x,2.7,Z+z-q.d/2-1.4,0);}
    // ---- the court: gravel, a round of stone with an old tree in it
    F.patch?.(A.root,[{x:X+4,z:Z+2,w:50,d:76},{path:[[X+30,Z-30],[X+56,Z-30]],half:4.6},{path:[[X+20,Z+22],[X+20,Z+39]],half:13}],"gravel");
    {const q=P.court;K.cyl("stoneB",q.x,.26,q.z,4.1,4.2,.52,28);K.cyl("soil",q.x,.5,q.z,3.7,3.7,.08,28);K.solid(q.x-3.7,q.x+3.7,q.z-3.7,q.z+3.7,0,.52);for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;box("lamp",q.x+Math.cos(a)*3.2,.62,q.z+Math.sin(a)*3.2,.16,.16,.16);}F.lightAt?.(A,X+q.x,2.4,Z+q.z+3,0);}
    // steps up to the front door, two tubs beside them
    {const x=P.house.x+P.house.w/2;for(let i=0;i<2;i++)box("stone",x+1.1+i*.0+(.45*(1-i)),.08+i*.14,P.house.z,1.5+(1-i)*.9,.15,5.4-i*.8);for(const s of [-1,1]){K.cyl("cap",x+1.7,.45,P.house.z+s*3.6,.5,.36,.9,12);}}
    // ---- the loggia that joins the two arms of the L: five arches' worth of posts under one tile roof, open to the water
    {const x0=-42,x1=-12,z0=P.house.z+P.house.d/2,z1=P.salon.z-P.salon.d/2,zc=(z0+z1)/2,d=z1-z0;for(let i=0;i<=5;i++){const x=x0+(x1-x0)*i/5;for(const z of [z0+.5,z1-.5]){if(z<zc&&x<P.house.x+P.house.w/2+.3)continue;K.cyl("white",x,1.6,z,.19,.23,3.2,12);box("whiteB",x,.12,z,.62,.24,.62);box("whiteB",x,3.2,z,.6,.16,.6);K.solid(x-.24,x+.24,z-.24,z+.24,0,3.2);}}box("tile",-27,3.62,zc,x1-x0+1.6,.18,d+.6);box("whiteB",-27,3.42,zc,x1-x0+1.2,.24,d+.2);for(const x of [-36,-27,-18]){box("lamp",x,3.24,zc,.34,.1,.34);F.lightAt?.(A,X+x,3,Z+zc,0);}F.patch?.(A.root,[{x:X-27,z:Z+zc,w:32,d:d+1}],"slabs");}
    // ---- the terrace on the water: stone, a pool along it, chairs nobody sits in before noon
    {const [x0,x1,z0,z1]=P.terrace;F.patch?.(A.root,[{x:X+(x0+x1)/2,z:Z+(z0+z1)/2,w:x1-x0+1,d:z1-z0},{x:X-58,z:Z-42,w:28,d:26}],"slabs");
      const q=P.pool;C.cityPools?.add?.(A.root,"renner",X+q.x,.07,Z+q.z,q.w,q.d,2.2);for(const s of [-1,1]){box("stone",q.x+s*(q.w/2+.25),.06,q.z,.5,.12,q.d+1);box("stone",q.x,.06,q.z+s*(q.d/2+.25),q.w,.12,.5);}
      for(let i=0;i<5;i++){const z=q.z-8+i*4,x=q.x+q.w/2+2.4;box("wood",x,.3,z,1.9,.08,.7);box("canvas",x-.1,.37,z,1.7,.08,.66);box("canvas",x+.95,.62,z,.7,.07,.66,0,0,.8);for(const a of [-.8,.8])for(const b of [-.28,.28])box("wood",x+a,.14,z+b,.07,.28,.07);if(i%2===0){K.cyl("wood",x-.2,1.25,z+2,.035,.035,2.5,8);K.cyl("canvas",x-.2,2.5,z+2,.02,1.5,.5,10);}K.solid(x-1,x+1.3,z-.36,z+.36,0,.4);}
      // the balustrade along the quay, open at the landing
      const rail=(a,b)=>{const l=b-a,n=Math.round(l/.62);box("stone",-72.6,.95,(a+b)/2,.34,.14,l);box("stone",-72.6,.14,(a+b)/2,.36,.2,l);for(let i=0;i<=n;i++)K.cyl("whiteB",-72.6,.55,a+l*i/n,.075,.1,.66,7);K.solid(-72.8,-72.4,a,b,0,1);};rail(-55,P.landing.z-1.8);rail(P.landing.z+1.8,55);
      for(let i=0;i<6;i++){const z=-46+i*18.4;if(Math.abs(z-P.landing.z)<3)continue;box("whiteB",-72.6,.62,z,.7,1.24,.7);K.cyl("iron",-72.6,2.1,z,.05,.07,1.9,8);box("lamp",-72.6,3.1,z,.3,.34,.3);F.lightAt?.(A,X-71,3,Z+z,0);}
      box("stoneB",-73.6,-1.5,0,.9,3.1,112);
      // the landing: planks out over the water, a ladder, two posts to tie up to
      {const z=P.landing.z,n=Math.round(P.landing.len/.34),xe=-73.4-P.landing.len;for(let i=0;i<n;i++)box("plank",-73.6-(i+.5)*.34,.2,z,.31,.06,3);for(const s of [-1,1]){box("wood",(-73.4+xe)/2,.08,z+s*1.25,P.landing.len,.2,.18);for(let t=1;t<P.landing.len;t+=3.6)K.cyl("wood",-73.6-t,-1.5,z+s*1.35,.14,.16,4.4,9);K.cyl("wood",xe+.3,.5,z+s*1.35,.15,.15,1.4,9);}K.plat(xe,-73,z-1.5,z+1.5,.23);box("lamp",xe+.3,1.3,z+1.35,.26,.26,.26);F.lightAt?.(A,X+xe+1,2.4,Z+z,0);}}
    // ---- the kennels: four runs of mesh, a hut in each, a roof over the back
    {const q=P.kennels,x0=q.x-q.w/2,z0=q.z-q.d/2,n=4,w=q.w/n;F.patch?.(A.root,[{x:X+q.x,z:Z+q.z,w:q.w+2,d:q.d+3}],"slabs");for(let i=0;i<=n;i++){const x=x0+i*w;for(const y of [.1,1.1,2.1])box("mesh",x,y,q.z,.05,.05,q.d);for(let j=0;j<=4;j++)box("mesh",x,1.05,z0+j*q.d/4,.05,2.1,.05);K.solid(x-.05,x+.05,z0,z0+q.d,0,2.1);}for(const y of [.1,1.1,2.1])box("mesh",q.x,y,z0+q.d,q.w,.05,.05);for(let i=0;i<46;i++)box("mesh",x0+i*q.w/45,1.1,z0+q.d,.02,2,.02);K.solid(x0,x0+q.w,z0+q.d-.05,z0+q.d+.05,0,2.1);for(let i=0;i<n;i++){const x=x0+(i+.5)*w;box("wood",x,.55,z0+1.3,1.7,1.0,1.5);box("tile",x,1.15,z0+1.3,2,.12,1.8,0,.08);box("iron",x,.45,z0+2.07,.6,.7,.04);box("steel",x+1.2,.08,z0+q.d-1,.4,.14,.4);K.solid(x-.85,x+.85,z0+.5,z0+2.1,0,1.2);}box("tile",q.x,2.4,z0+1.4,q.w+.6,.12,3.4,0,-.07);}
    // ---- beds along the walls, clipped hedges either side of the way from the gate
    for(const [x,z,w,d] of [[14,-24.5,30,1.2],[-10,-52.6,14,1.4],[24,-52.6,14,1.4],[W.x1-2,-2,1.4,22]]){box("green",x,.55,z,w,1.1,d);K.solid(x-w/2,x+w/2,z-d/2,z+d/2,0,1);}
    F.finishPaint(K,M,{lamp:false,pane:false});
    if(C.markCollidersDirty)C.markCollidersDirty();
    // ---- what grows: cypresses by the drive and the house, a fig in the court, pines and scrub on the hill
    const way=F.rennerDrive(),cy=[],hill=[],scrub=[],near=(x,z)=>{let d=1e9;for(const p of way)d=Math.min(d,Math.hypot(p.x-x,p.z-z));return d;};
    F.along?.(way.map(p=>[p.x,p.z]),13,6).forEach((p,i)=>{for(const s of [-1,1]){const x=p.x-p.uz*s*6.4,z=p.z+p.ux*s*6.4;if(F.rennerReach(x,z)<6||Math.abs(z-1900)<20)continue;cy.push({x,z,y:F.height(x,z),h:7.5+3*H(x,z,61),tint:.9+.2*H(x,z,62)});}});
    for(const [x,z] of [[-20,-26],[-20,18],[30,-21],[22,20],[48,-8],[-47,48],[-8,40],[2,50],[-60,-50],[-40,-50]])cy.push({x:X+x,z:Z+z,y:0,h:8+3*H(x,z,63),tint:.95});
    const step=C.deviceClass==="phone"?15:10.5;for(let x=-90;x<=150;x+=step)for(let z=-150;z<=150;z+=step){const u=X+x+(H(x,z,64)-.5)*step*.8,v=Z+z+(H(z,x,65)-.5)*step*.8,d=F.rennerReach(u,v);if(d<11||d>95||F.coast(u,v)<4||near(u,v)<15)continue;const h=H(u,v,66);if(h<.52)hill.push({x:u,z:v,y:F.height(u,v),h:6+6*H(u,v,67),tint:.85+.3*H(v,u,68)});else if(h<.86)scrub.push({x:u,z:v,y:F.height(u,v),h:.9+.9*H(u,v,69),tint:.9});}
    F.grow?.(A.root,"cypress",cy);F.grow?.(A.root,"apple",[{x:X+P.court.x,z:Z+P.court.z,y:.45,h:8.2,tint:.8}]);F.grow?.(A.root,"fir",hill);F.grow?.(A.root,"sage",scrub);
    // ---- the drive: one car wide and a bit, over the rise and down
    F.ribbon?.(A.root,[{pts:way.map(p=>[p.x,p.z]),half:3.3,land:1,fade0:2,fade1:3}],"avenue",1);
    {const k=new O.Frame(A.root,0,0,0,0),a=way[3];for(const s of [-1,1]){const x=a.x+s*5,z=a.z+2,y=F.height(x,z);k.box("white",x,y+1.1,z,1,2.2,1);k.box("cap",x,y+2.28,z,1.25,.16,1.25);k.solid(x-.5,x+.5,z-.5,z+.5,y,y+2.3);}F.finishPaint(k,{white:M.white,cap:M.cap},{});F.board?.(A,"PRIVATE",.86,.3,a.x+5,F.height(a.x+5,a.z+2)+1.6,a.z+1.48,Math.PI,"#dcd6c8","#2a2c2e");F.lightAt?.(A,a.x+3,3,a.z,0);}
    if(F.parked)F.parked.push({x:X-73.4-P.landing.len*.55,z:Z+P.landing.z+3.1,face:Math.PI/2,model:"Speedboat",A,car:null,wet:true});
    return S;
  };
})(window.CBZ);
